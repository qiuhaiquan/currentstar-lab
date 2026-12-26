#!/usr/bin/env python3
"""CurrentStar Lab update server (stdlib only).

Serves:
  GET /health          health check JSON
  GET /manifest.json   version manifest (no-store)
  GET /files/...       release artifacts

Run:
  python3 server.py --host 0.0.0.0 --port 18765 --root .
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import posixpath
import re
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PLUGIN_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$")
PLUGIN_FILE_RE = re.compile(r"^[a-zA-Z0-9._/-]+$")

PLUGIN_PROXY_HOSTS = {
    "raw.githubusercontent.com",
    "github.com",
    "gitee.com",
    "gitlab.com",
    "cdn.jsdelivr.net",
    "raw.gitmirror.com",
}


class UpdateHandler(SimpleHTTPRequestHandler):
    server_version = "CurrentStarUpdate/1.0"

    def __init__(self, *args, root: Path, **kwargs):
        self._root = root
        super().__init__(*args, directory=str(root), **kwargs)

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS, POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range, Cache-Control, X-Upload-Token")
        self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range")
        self.send_header("X-Content-Type-Options", "nosniff")

    def end_headers(self) -> None:
        self._cors()
        super().end_headers()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _safe_path(self, url_path: str) -> Path | None:
        parsed = urllib.parse.urlparse(url_path).path
        clean = posixpath.normpath(parsed).lstrip("/")
        if clean.startswith("..") or "/../" in clean:
            return None
        target = (self._root / clean).resolve()
        try:
            target.relative_to(self._root.resolve())
        except ValueError:
            return None
        return target

    def do_HEAD(self) -> None:  # noqa: N802
        self._handle_get(head=True)

    def do_GET(self) -> None:  # noqa: N802
        self._handle_get(head=False)

    def _serve_json_file(self, target: Path, head: bool, missing_error: str = "file not found") -> None:
        if not target.exists():
            self._json({"error": missing_error}, 404)
            return
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.end_headers()
        if not head:
            self.wfile.write(body)

    def _serve_static_file(self, target: Path, head: bool, content_type: str, missing_error: str = "file not found") -> None:
        if not target.exists() or not target.is_file():
            self._json({"error": missing_error}, 404)
            return
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if not head:
            self.wfile.write(body)

    # ---------------- plugin upload API ----------------
    def _read_json_body(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            raise ValueError("请求体为空")
        if length > 12 * 1024 * 1024:
            raise ValueError("上传内容超过 12MB 限制")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"请求体不是有效 JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ValueError("请求 JSON 必须是对象")
        return data

    @staticmethod
    def _safe_rel_path(name: str) -> str:
        rel = str(name or "").replace("\\", "/").strip()
        while rel.startswith("./"):
            rel = rel[2:]
        if not rel or rel.startswith("/") or ".." in rel.split("/") or not PLUGIN_FILE_RE.match(rel):
            raise ValueError(f"非法文件路径：{name}")
        return rel

    def _normalize_manifest(self, manifest, fallback_id: str = "") -> dict:
        if not isinstance(manifest, dict):
            raise ValueError("插件清单 currentlab-plugin.json 必须是 JSON 对象")
        out = dict(manifest)
        pid = str(out.get("id") or fallback_id or "").strip()
        if not PLUGIN_ID_RE.match(pid):
            raise ValueError("插件 id 仅允许字母数字及 . _ -，长度 2-64")
        out["id"] = pid
        out["name"] = str(out.get("name") or pid).strip()
        out["version"] = str(out.get("version") or "1.0.0").strip()
        out.setdefault("schema", "currentlab.plugin/1")
        out.setdefault("category", "extension")
        out.setdefault("description", "")
        if not isinstance(out.get("features"), list):
            out["features"] = []
        if not isinstance(out.get("components"), list):
            out["components"] = []
        return out

    def _entry_path(self, manifest: dict) -> str:
        entry = manifest.get("web") or manifest.get("entry") or manifest.get("main") or "plugin.js"
        if isinstance(entry, dict):
            entry = entry.get("web") or entry.get("js") or entry.get("main") or "plugin.js"
        return self._safe_rel_path(str(entry))

    def _upsert_marketplace(self, entry: dict) -> dict:
        mpath = self._root / "plugins" / "marketplace.json"
        if mpath.exists():
            try:
                market = json.loads(mpath.read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                market = {}
        else:
            market = {}
        market.setdefault("schema", "currentlab.marketplace/1")
        market.setdefault("name", "电流星实验室插件市场")
        market.setdefault("plugins", [])
        plugins = [p for p in market.get("plugins", []) if isinstance(p, dict) and p.get("id") != entry["id"]]
        plugins.append(entry)
        plugins.sort(key=lambda p: str(p.get("name") or p.get("id") or ""))
        market["plugins"] = plugins
        market["updatedAt"] = time.strftime("%Y-%m-%d")
        mpath.parent.mkdir(parents=True, exist_ok=True)
        mpath.write_text(json.dumps(market, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return market

    def _marketplace_entry(self, manifest: dict, meta: dict, local: bool) -> dict:
        pid = manifest["id"]
        entry = {
            "id": pid,
            "name": manifest.get("name", pid),
            "version": manifest.get("version", "1.0.0"),
            "description": manifest.get("description", ""),
            "author": manifest.get("author", ""),
            "category": manifest.get("category", "extension"),
            "features": manifest.get("features", []),
            "homepage": manifest.get("homepage") or meta.get("repo") or "",
            "license": manifest.get("license", ""),
            "repo": str(meta.get("repo") or "").strip(),
            "path": str(meta.get("path") or "").strip(),
            "branch": str(meta.get("branch") or "").strip(),
            "verified": bool(meta.get("verified", False)),
            "uploadedAt": time.strftime("%Y-%m-%d"),
        }
        if local:
            entry["manifestUrl"] = f"/plugins/packages/{pid}/currentlab-plugin.json"
            entry["source"] = "upload"
        else:
            entry["source"] = "git"
        return entry

    def _save_plugin_package(self, manifest: dict, files_data: dict, meta: dict) -> dict:
        if len(files_data) > 100:
            raise ValueError("插件包内文件过多（最多 100 个）")
        entry_rel = self._entry_path(manifest)
        if entry_rel not in files_data:
            raise ValueError(f"缺少插件入口文件：{entry_rel}")
        pid = manifest["id"]
        pkg_dir = (self._root / "plugins" / "packages" / pid).resolve()
        packages_root = (self._root / "plugins" / "packages").resolve()
        try:
            pkg_dir.relative_to(packages_root)
        except ValueError as exc:
            raise ValueError("非法插件 id") from exc
        if pkg_dir.exists():
            shutil.rmtree(pkg_dir)
        pkg_dir.mkdir(parents=True, exist_ok=True)
        total = 0
        for rel, content in files_data.items():
            rel = self._safe_rel_path(rel)
            data = content.encode("utf-8") if isinstance(content, str) else bytes(content)
            total += len(data)
            if total > 8 * 1024 * 1024:
                raise ValueError("插件包文件总大小超过 8MB")
            target = (pkg_dir / rel).resolve()
            try:
                target.relative_to(pkg_dir)
            except ValueError as exc:
                raise ValueError(f"非法文件路径：{rel}") from exc
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        # Ensure canonical manifest file is present at root
        (pkg_dir / "currentlab-plugin.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        entry = self._marketplace_entry(manifest, meta, local=True)
        self._upsert_marketplace(entry)
        return entry

    def _handle_plugin_upload(self) -> None:
        try:
            data = self._read_json_body()
            upload_type = str(data.get("type") or "files").strip().lower()
            meta = data.get("meta") if isinstance(data.get("meta"), dict) else {}
            if upload_type == "repo":
                raw_manifest = data.get("manifest")
                if isinstance(raw_manifest, str):
                    raw_manifest = json.loads(raw_manifest)
                if not isinstance(raw_manifest, dict):
                    raw_manifest = {k: data.get(k) for k in ("id", "name", "version", "description", "author", "category", "license", "homepage", "features", "components") if data.get(k) is not None}
                manifest = self._normalize_manifest(raw_manifest, str(data.get("id") or ""))
                repo = str(meta.get("repo") or data.get("repo") or manifest.get("homepage") or "").strip()
                if not repo.startswith(("http://", "https://")):
                    raise ValueError("请填写有效的 Git 仓库地址（http/https）")
                meta = dict(meta)
                meta["repo"] = repo
                entry = self._marketplace_entry(manifest, meta, local=False)
                market = self._upsert_marketplace(entry)
                self._json({"ok": True, "plugin": entry, "marketplace": {"count": len(market.get("plugins", [])), "updatedAt": market.get("updatedAt")}})
                return
            if upload_type == "zip":
                b64 = str(data.get("dataBase64") or "").strip()
                if not b64:
                    raise ValueError("缺少 ZIP 文件数据")
                try:
                    raw = base64.b64decode(b64, validate=True)
                except Exception as exc:  # noqa: BLE001
                    raise ValueError(f"ZIP base64 解码失败: {exc}") from exc
                if len(raw) > 8 * 1024 * 1024:
                    raise ValueError("ZIP 文件超过 8MB 限制")
                with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                    names = [n for n in zf.namelist() if not n.endswith("/") and not n.startswith("__MACOSX/")]
                    manifest_names = [n for n in names if posixpath.basename(n) in ("currentlab-plugin.json", "plugin.json")]
                    if not manifest_names:
                        raise ValueError("ZIP 中未找到 currentlab-plugin.json")
                    manifest_names.sort(key=lambda n: (n.count("/"), posixpath.basename(n) != "currentlab-plugin.json"))
                    manifest_path = manifest_names[0]
                    base_dir = manifest_path.rsplit("/", 1)[0] + "/" if "/" in manifest_path else ""
                    manifest = self._normalize_manifest(json.loads(zf.read(manifest_path).decode("utf-8-sig")))
                    files_data = {}
                    for n in names[:120]:
                        if base_dir and not n.startswith(base_dir):
                            continue
                        rel = self._safe_rel_path(n[len(base_dir):] if base_dir else n)
                        info = zf.getinfo(n)
                        if info.file_size > 4 * 1024 * 1024:
                            raise ValueError(f"文件过大：{rel}")
                        files_data[rel] = zf.read(n)
                entry = self._save_plugin_package(manifest, files_data, meta)
                market = self._upsert_marketplace(entry)
                self._json({"ok": True, "plugin": entry, "marketplace": {"count": len(market.get("plugins", [])), "updatedAt": market.get("updatedAt")}})
                return
            if upload_type == "files":
                raw_manifest = data.get("manifest")
                if isinstance(raw_manifest, str):
                    try:
                        raw_manifest = json.loads(raw_manifest)
                    except Exception as exc:  # noqa: BLE001
                        raise ValueError(f"插件清单 JSON 格式错误: {exc}") from exc
                manifest = self._normalize_manifest(raw_manifest)
                files_data = {}
                raw_files = data.get("files") if isinstance(data.get("files"), dict) else {}
                for name, content in raw_files.items():
                    rel = self._safe_rel_path(name)
                    if isinstance(content, str):
                        files_data[rel] = content.encode("utf-8")
                    elif isinstance(content, (bytes, bytearray)):
                        files_data[rel] = bytes(content)
                entry_name = str(data.get("entryName") or "").strip()
                entry_code = data.get("entryCode")
                if entry_name and isinstance(entry_code, str):
                    rel = self._safe_rel_path(entry_name)
                    files_data[rel] = entry_code.encode("utf-8")
                entry = self._save_plugin_package(manifest, files_data, meta)
                market = self._upsert_marketplace(entry)
                self._json({"ok": True, "plugin": entry, "marketplace": {"count": len(market.get("plugins", [])), "updatedAt": market.get("updatedAt")}})
                return
            raise ValueError("不支持的 type，应为 zip / files / repo")
        except ValueError as exc:
            self._json({"error": str(exc)}, 400)
        except Exception as exc:  # noqa: BLE001
            self._json({"error": f"上传失败：{exc}"}, 500)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/plugins/upload":
            self._handle_plugin_upload()
            return
        self._json({"error": "not found", "path": parsed.path}, 404)

    def _serve_plugin_proxy(self, parsed: urllib.parse.ParseResult, head: bool) -> None:
        qs = urllib.parse.parse_qs(parsed.query)
        url = (qs.get("url") or [""])[0].strip()
        if not url:
            self._json({"error": "missing url parameter"}, 400)
            return
        u = urllib.parse.urlparse(url)
        host = (u.hostname or "").lower()
        if u.scheme not in ("https", "http") or host not in PLUGIN_PROXY_HOSTS:
            self._json({"error": "host not allowed", "host": host}, 403)
            return
        data = None
        ctype = "application/octet-stream"
        try:
            if host == "raw.githubusercontent.com":
                # Some networks reset raw.githubusercontent.com; use GitHub Contents API instead.
                parts = [p for p in urllib.parse.unquote(u.path).split("/") if p]
                if len(parts) >= 4:
                    owner, repo, branch = parts[0], parts[1], parts[2]
                    rel_path = "/".join(parts[3:])
                    api_url = (
                        f"https://api.github.com/repos/{owner}/{repo}/contents/{urllib.parse.quote(rel_path)}?ref="
                        f"{urllib.parse.quote(branch)}"
                    )
                    api_req = urllib.request.Request(api_url, headers={
                        "User-Agent": "CurrentStarLab-PluginMarket/1.0",
                        "Accept": "application/vnd.github+json",
                    })
                    with urllib.request.urlopen(api_req, timeout=15) as resp:
                        info = json.loads(resp.read().decode("utf-8"))
                    if isinstance(info, dict) and isinstance(info.get("content"), str):
                        data = base64.b64decode(info["content"])
                        low = rel_path.lower()
                        if low.endswith(".json"):
                            ctype = "application/json; charset=utf-8"
                        elif low.endswith((".js", ".mjs", ".cjs")):
                            ctype = "application/javascript; charset=utf-8"
                        elif low.endswith(".md"):
                            ctype = "text/markdown; charset=utf-8"
                        else:
                            ctype = "text/plain; charset=utf-8"
                    else:
                        self._json({"error": "GitHub API returned no content", "url": url}, 502)
                        return
            if data is None:
                req = urllib.request.Request(url, headers={
                    "User-Agent": "CurrentStarLab-PluginMarket/1.0",
                    "Accept": "application/json, text/plain, */*",
                })
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = resp.read(2 * 1024 * 1024 + 1)
                    if len(data) > 2 * 1024 * 1024:
                        self._json({"error": "remote file too large"}, 413)
                        return
                    ctype = resp.headers.get("Content-Type", "application/octet-stream")
            if len(data) > 2 * 1024 * 1024:
                self._json({"error": "remote file too large"}, 413)
                return
        except urllib.error.HTTPError as exc:
            self._json({"error": f"remote HTTP {exc.code}", "url": url}, 502)
            return
        except Exception as exc:  # noqa: BLE001
            self._json({"error": f"remote fetch failed: {exc}", "url": url}, 502)
            return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if not head:
            self.wfile.write(data)
    def _handle_get(self, head: bool) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        if path == "/health":
            self._json({"ok": True, "service": "currentstar-update", "time": int(time.time())})
            return
        if path == "/api/plugins/fetch":
            self._serve_plugin_proxy(parsed, head)
            return
        if path == "/plugins/marketplace.json":
            self._serve_json_file(self._root / "plugins" / "marketplace.json", head, "marketplace.json not found")
            return
        if path in ("/plugins", "/plugins/"):
            self._serve_static_file(self._root / "plugins" / "index.html", head, "text/html; charset=utf-8", "marketplace page not found")
            return
        if path == "/plugins/developer.html":
            self._serve_static_file(self._root / "plugins" / "developer.html", head, "text/html; charset=utf-8", "developer docs not found")
            return
        if path in ("/manifest.json", "/"):
            self._serve_json_file(self._root / "manifest.json", head, "manifest.json not found")
            return
        target = self._safe_path(self.path)
        if target is None or not target.exists() or not target.is_file():
            self._json({"error": "not found", "path": path}, 404)
            return
        if target.name == "manifest.json":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
        else:
            ctype = self.guess_type(str(target))
            # APK/exe/zip misc types for WebView / browsers
            if target.suffix.lower() == ".apk":
                ctype = "application/vnd.android.package-archive"
            elif target.suffix.lower() == ".exe":
                ctype = "application/vnd.microsoft.portable-executable"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "public, max-age=300")
        self.send_header("Content-Length", str(target.stat().st_size))
        self.send_header("Last-Modified", self.date_time_string(target.stat().st_mtime))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        if head:
            return
        range_header = self.headers.get("Range")
        if range_header and range_header.startswith("bytes="):
            # basic single range support for resumable artifact downloads
            try:
                spec = range_header[6:].split("-")[0]
                start = int(spec) if spec else 0
                end = target.stat().st_size - 1
                if "-" in range_header[6:]:
                    a, b = range_header[6:].split("-", 1)
                    start = int(a) if a else 0
                    end = int(b) if b else end
                start = max(0, min(start, end))
                end = max(start, min(end, target.stat().st_size - 1))
                length = end - start + 1
                self.send_response(206)
                self._cors()
                self.send_header("Content-Range", f"bytes {start}-{end}/{target.stat().st_size}")
                self.send_header("Content-Length", str(length))
                with target.open("rb") as fh:
                    fh.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = fh.read(min(65536, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
                return
            except Exception:  # fall through to full body on malformed range
                pass
        with target.open("rb") as fh:
            while True:
                chunk = fh.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def log_message(self, fmt: str, *args) -> None:  # noqa: A003
        print(f"[{self.log_date_time_string()}] {self.address_string()} {fmt % args}", flush=True)


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser(description="CurrentStar Lab update server")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=18765)
    ap.add_argument("--root", default=str(Path(__file__).resolve().parent))
    return ap.parse_args()


def main() -> None:
    args = parse_args()
    root = Path(args.root).resolve()
    if not root.exists():
        raise SystemExit(f"root does not exist: {root}")
    ThreadingHTTPServer.allow_reuse_address = True
    httpd = ThreadingHTTPServer((args.host, args.port), lambda *a, **kw: UpdateHandler(*a, root=root, **kw))
    print(f"CurrentStar update server: http://{args.host}:{args.port}/  root={root}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
