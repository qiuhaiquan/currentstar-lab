"""Command line interface for the Python plugin edition."""
from __future__ import annotations

import argparse
import json
import sys
from typing import Optional

from .engine import Circuit, DIGITAL_VH, pin_high
from .plugin_api import find_project_root
from .plugins import create_manager
from .presets import all_presets, preset_by_id


TYPE_NAMES = {
    "power": "电源", "gnd": "接地", "switch": "开关", "lamp": "灯泡", "led": "LED",
    "resistor": "电阻", "cap": "电容", "inductor": "电感", "diode": "二极管",
    "npn": "NPN", "pnp": "PNP", "nmos": "NMOS", "mcu": "单片机",
    "and": "与门", "or": "或门", "not": "非门", "xor": "异或门",
    "ledmatrix": "LED 点阵", "servo": "舵机", "relay": "继电器",
    "reg7805": "LM7805", "buzzer": "蜂鸣器", "motor": "电机",
}


def _cmd_plugins(args: argparse.Namespace) -> int:
    pm = create_manager()
    if args.json:
        print(json.dumps(pm.list_plugins(), ensure_ascii=False, indent=2))
    else:
        for p in pm.list_plugins():
            mark = "●" if p["enabled"] else "○"
            print(f"{mark} {p['id']:18} v{p['version']}  {p['name']}  [{len(p['components'])} 元件]")
        s = pm.summary()
        print(f"\n共 {s['plugins']} 个插件，已启用 {s['enabled']}，元件 {s['components']}，仪器 {', '.join(s['instruments'])}")
    return 0


def _cmd_presets(args: argparse.Namespace) -> int:
    pm = create_manager()
    presets = all_presets(pm)
    if args.group:
        presets = [p for p in presets if p.get("group") == args.group]
    for p in presets:
        print(f"{p['id']:32} {p.get('group',''):18} {p['name']}")
    print(f"共 {len(presets)} 个预制电路")
    return 0


def _cmd_run(args: argparse.Namespace) -> int:
    pm = create_manager()
    c = Circuit(pm)
    if args.preset:
        p = preset_by_id(pm, args.preset)
        if not p:
            print(f"未找到预制电路: {args.preset}", file=sys.stderr)
            return 2
        c.load_preset(p)
    elif args.json_file:
        data = json.loads(open(args.json_file, encoding="utf-8").read())
        c.load_preset(data.get("preset", data))
    else:
        p = c.add("power", 0, 0, "5V", volt=5, currentMax=1)
        s = c.add("switch", 100, 0, "S", closed=True)
        l = c.add("lamp", 200, 0, "L")
        g = c.add("gnd", 300, 100, "GND")
        c.connect(p, 0, s, 0); c.connect(s, 1, l, 0); c.connect(l, 1, g, 0)
    for _ in range(args.steps):
        c.step(args.dt)
    result = {
        "components": [
            {"type": x.type, "label": x.label, "voltage": round(x.pin_volt[0] if x.pin_volt else 0, 4),
             "current": round(x.current, 6), "on": x.led_on or x.lamp_voltage > 0.5 or x.buzzer_on}
            for x in c.components
        ],
        "wires": [{"current": round(w.current, 6), "inductance": round(w.get_inductance(), 6)} for w in c.wires],
        "sim_time": round(c.sim_time, 4),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="currentlab", description="电流星实验室 Python 插件版")
    sub = ap.add_subparsers(dest="cmd")
    p = sub.add_parser("plugins", help="列出/检查插件")
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=_cmd_plugins)
    p = sub.add_parser("presets", help="列出共享预制电路（229 例）")
    p.add_argument("--group")
    p.set_defaults(func=_cmd_presets)
    p = sub.add_parser("run", help="无界面运行电路并输出结果")
    p.add_argument("--preset")
    p.add_argument("--json-file")
    p.add_argument("--steps", type=int, default=30)
    p.add_argument("--dt", type=float, default=1 / 60)
    p.set_defaults(func=_cmd_run)
    return ap


def main(argv: Optional[list[str]] = None) -> int:
    ap = build_parser()
    args = ap.parse_args(argv)
    if not getattr(args, "func", None):
        try:
            from .ui import launch
            return launch()
        except Exception as exc:  # headless environment fallback
            print(f"无法启动图形界面: {exc}", file=sys.stderr)
            print("可改用: python -m currentlab plugins | presets | run", file=sys.stderr)
            return 1
    return int(args.func(args))
