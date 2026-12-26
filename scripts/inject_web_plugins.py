#!/usr/bin/env python3
"""Inject the embedded plugin manager into the single-file Web edition."""
from __future__ import annotations
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROOT_HTML = ROOT / "电流星实验室.html"
WEB_HTML = ROOT / "web" / "index.html"
CATALOG = ROOT / "plugins" / "catalog.json"
SOURCE = ROOT / "web" / "plugin_system_source.js"
MARK_BEGIN = "<!-- CURRENTLAB_PLUGIN_SYSTEM_BEGIN -->"
MARK_END = "<!-- CURRENTLAB_PLUGIN_SYSTEM_END -->"


def build_injection() -> str:
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    src = SOURCE.read_text(encoding="utf-8")
    # JSON is valid JS literal; escape closing script tags defensively.
    payload = json.dumps(catalog, ensure_ascii=False).replace("</", "<\\/")
    src = src.replace("__CATALOG_JSON__", payload)
    return f"{MARK_BEGIN}\n<script id=\"currentlab-plugin-system\">\n{src}\n</script>\n{MARK_END}\n"


def inject(html: str) -> str:
    html = re.sub(re.escape(MARK_BEGIN) + r".*?" + re.escape(MARK_END) + r"\n?", "", html, flags=re.S)
    block = build_injection()
    if "</body>" in html:
        return html.replace("</body>", block + "</body>", 1)
    return html + block


def main() -> None:
    base = ROOT_HTML.read_text(encoding="utf-8")
    # The root file is the canonical Web source; strip any previous injection first.
    clean = re.sub(re.escape(MARK_BEGIN) + r".*?" + re.escape(MARK_END) + r"\n?", "", base, flags=re.S)
    injected = inject(clean)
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
