#!/usr/bin/env python3
"""Inject the embedded plugin manager into the single-file Web edition."""
from __future__ import annotations
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROOT_HTML = ROOT / "电流星实验室.html"
WEB_HTML = ROOT / "web" / "index.html"
CATALOG = ROOT / "plugins" / "catalog.json"
SOURCE = ROOT / "web" / "plugin_system_source.js"
SETTINGS_SOURCE = ROOT / "web" / "settings_source.js"
PCB3D_SOURCE = ROOT / "web" / "pcb3d_source.js"
MARK_BEGIN = "<!-- CURRENTLAB_PLUGIN_SYSTEM_BEGIN -->"
MARK_END = "<!-- CURRENTLAB_PLUGIN_SYSTEM_END -->"
SETTINGS_BEGIN = "<!-- CURRENTLAB_SETTINGS_BEGIN -->"
SETTINGS_END = "<!-- CURRENTLAB_SETTINGS_END -->"
PCB3D_BEGIN = "<!-- CURRENTLAB_PCB3D_BEGIN -->"
PCB3D_END = "<!-- CURRENTLAB_PCB3D_END -->"
APP_VERSION = "2.3.0"
DEFAULT_UPDATE_SERVER = "http://qhq-webside.cc:18765"


def build_injection() -> str:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    src = SOURCE.read_text(encoding="utf-8")
    # JSON is valid JS literal; escape closing script tags defensively.
    payload = json.dumps(catalog, ensure_ascii=False).replace("</", "<\\/")
    src = src.replace("__CATALOG_JSON__", payload)
    settings = SETTINGS_SOURCE.read_text(encoding="utf-8")
    settings = settings.replace("__APP_VERSION__", json.dumps(APP_VERSION))
    settings = settings.replace("__DEFAULT_UPDATE_SERVER__", json.dumps(DEFAULT_UPDATE_SERVER))
    pcb3d = PCB3D_SOURCE.read_text(encoding="utf-8") if PCB3D_SOURCE.exists() else ""
    pcb_block = (f"{PCB3D_BEGIN}\n<script id=\"currentlab-pcb3d\">\n{pcb3d}\n</script>\n{PCB3D_END}\n") if pcb3d else ""
    return (f"{SETTINGS_BEGIN}\n<script id=\"currentlab-settings\">\n{settings}\n</script>\n{SETTINGS_END}\n" +
            f"{MARK_BEGIN}\n<script id=\"currentlab-plugin-system\">\n{src}\n</script>\n{MARK_END}\n" + pcb_block)


def strip_blocks(html: str) -> str:
    html = re.sub(re.escape(SETTINGS_BEGIN) + r".*?" + re.escape(SETTINGS_END) + r"\n?", "", html, flags=re.S)
    html = re.sub(re.escape(MARK_BEGIN) + r".*?" + re.escape(MARK_END) + r"\n?", "", html, flags=re.S)
    html = re.sub(re.escape(PCB3D_BEGIN) + r".*?" + re.escape(PCB3D_END) + r"\n?", "", html, flags=re.S)
    return html


def inject(html: str) -> str:
    html = strip_blocks(html)
    block = build_injection()
    if "</body>" in html:
        return html.replace("</body>", block + "</body>", 1)
    return html + block


def main() -> None:
    global APP_VERSION, DEFAULT_UPDATE_SERVER
    ap = argparse.ArgumentParser(description="Inject settings/plugin blocks into Web edition")
    ap.add_argument("--version", default=APP_VERSION, help="app version embedded in settings (e.g. 2.0.0)")
    ap.add_argument("--update-server", default=DEFAULT_UPDATE_SERVER)
    ap.add_argument("--output", default="", help="only write to this path (does not touch root/web)")
    args = ap.parse_args()
    APP_VERSION = args.version
    DEFAULT_UPDATE_SERVER = args.update_server
    base = ROOT_HTML.read_text(encoding="utf-8")
    # The root file is the canonical Web source; strip any previous injection first.
    clean = strip_blocks(base)
    injected = inject(clean)
    if args.output:
        out = Path(args.output)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(injected, encoding="utf-8")
        print(f"injected version {APP_VERSION} -> {out} ({len(injected)} chars)")
        return
    ROOT_HTML.write_text(injected, encoding="utf-8")
    WEB_HTML.parent.mkdir(parents=True, exist_ok=True)
    WEB_HTML.write_text(injected, encoding="utf-8")
    # copy shared assets next to web for static hosting / plugin examples
    (ROOT / "web" / "plugins").mkdir(exist_ok=True)
    (ROOT / "web" / "shared").mkdir(exist_ok=True)
    (ROOT / "web" / "plugins" / "catalog.json").write_text(CATALOG.read_text(encoding="utf-8"), encoding="utf-8")
    (ROOT / "web" / "shared" / "presets.json").write_text((ROOT / "shared" / "presets.json").read_text(encoding="utf-8"), encoding="utf-8")
    print(f"injected plugin system: {ROOT_HTML} and {WEB_HTML} ({len(injected)} chars)")


if __name__ == "__main__":
    main()
