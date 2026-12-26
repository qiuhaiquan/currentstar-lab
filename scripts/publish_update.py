#!/usr/bin/env python3
"""Publish a CurrentStar Lab version to the update server.

Examples:
  python3 scripts/publish_update.py --version 2.0.0 \
      --artifact web=/tmp/cl_v200/index.html \
      --artifact windows-x64=/tmp/cl_v200/CurrentStarLab-win64.exe \
      --artifact windows-x86=/tmp/cl_v200/CurrentStarLab-win32.exe \
      --artifact android=/tmp/cl_v200/CurrentStarLab-android.apk \
      --artifact python=/tmp/cl_v200/currentstar_lab-2.0.0-py3-none-any.whl
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MANIFEST = ROOT / "update-server" / "manifest.json"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def scp(local: Path, remote: str) -> None:
    last = None
    for attempt in range(1, 6):
        try:
            subprocess.run(["scp", "-q", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", str(local), remote], check=True)
            return
        except subprocess.CalledProcessError as exc:
            last = exc
            print(f"scp attempt {attempt} failed: {local} -> {remote}", file=sys.stderr)
            time.sleep(1.5)
    raise last


def ssh(remote_host: str, cmd: str) -> None:
    last = None
    for attempt in range(1, 6):
        try:
            subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", remote_host, cmd], check=True)
            return
        except subprocess.CalledProcessError as exc:
            last = exc
            time.sleep(1.0)
    raise last


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    ap.add_argument("--channel", default="stable")
    ap.add_argument("--notes", default="")
    ap.add_argument("--released-at", default=time.strftime("%Y-%m-%d"))
    ap.add_argument("--artifact", action="append", default=[], metavar="PLATFORM=PATH",
                    help="platform=localpath; platform in web/windows-x64/windows-x86/android/python")
    ap.add_argument("--manifest", default=str(DEFAULT_MANIFEST))
    ap.add_argument("--remote", default="qhq@qhq-webside.cc")
    ap.add_argument("--remote-dir", default="/home/qhq/currentstar-updates")
    ap.add_argument("--no-upload", action="store_true")
    ap.add_argument("--web-bundle-name", default="", help="optional filename for web html (default index.html)")
    args = ap.parse_args()

    manifest_path = Path(args.manifest)
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"schema": "currentstar.update/1", "product": "currentstar-lab", "latest": "", "versions": []}
    manifest.setdefault("versions", [])

    version_entry = {
        "version": args.version,
        "channel": args.channel,
        "releasedAt": args.released_at,
        "notes": args.notes,
        "platforms": {},
    }
    # preserve existing platforms if re-publishing same version
    for old in manifest["versions"]:
        if old.get("version") == args.version:
            version_entry["platforms"] = old.get("platforms", {})
            break

    remote_dir = args.remote_dir.rstrip("/")
    for spec in args.artifact:
        if "=" not in spec:
            raise SystemExit(f"invalid artifact spec: {spec}")
        platform, local_s = spec.split("=", 1)
        local = Path(local_s).expanduser().resolve()
        if not local.exists():
            raise SystemExit(f"artifact not found: {local}")
        if platform == "web":
            name = args.web_bundle_name or "index.html"
        else:
            name = local.name
        rel = f"files/{args.version}/{platform}/{name}"
        remote_path = f"{remote_dir}/{rel}"
        if not args.no_upload:
            ssh(args.remote, f"mkdir -p '{remote_dir}/files/{args.version}/{platform}'")
            # scp on some clients mishandles non-ASCII local paths; stage via /tmp
            import shutil, tempfile
            stage = Path(tempfile.gettempdir()) / ("currentlab_publish_" + name)
            shutil.copy2(local, stage)
            try:
                scp(stage, f"{args.remote}:{remote_path}")
            finally:
                try: stage.unlink()
                except Exception: pass
        version_entry["platforms"][platform] = {
            "file": name,
            "url": f"/{rel}",
            "size": local.stat().st_size,
            "sha256": sha256_file(local),
        }
        print(f"published {platform}: {local.name} -> /{rel} ({local.stat().st_size} bytes)")

    # merge into manifest
    versions = [v for v in manifest["versions"] if v.get("version") != args.version]
    versions.append(version_entry)

    def ver_key(v: dict):
        return [int(x) if x.isdigit() else 0 for x in str(v.get("version", "0")).split(".")]

    versions.sort(key=ver_key, reverse=True)
    manifest["versions"] = versions
    # latest: highest version in stable channel (fallback highest)
    stable = [v["version"] for v in versions if v.get("channel", "stable") == "stable"]
    manifest["latest"] = stable[0] if stable else versions[0]["version"]
    manifest["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"manifest updated: {manifest_path} latest={manifest['latest']}")
    if not args.no_upload:
        scp(manifest_path, f"{args.remote}:{remote_dir}/manifest.json")
        print("manifest uploaded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
