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
import json
import os
import posixpath
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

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
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range, Cache-Control")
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
        if path in ("/plugins/marketplace.json", "/plugins/"):
            self._serve_json_file(self._root / "plugins" / "marketplace.json", head, "marketplace.json not found")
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
