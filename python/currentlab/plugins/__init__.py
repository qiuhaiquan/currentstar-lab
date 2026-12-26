"""Built-in CurrentStar Lab plugins.

Every feature group in ``plugins/catalog.json`` is activated through the same
PluginManager API used by third-party plugins.  Built-ins primarily register
component metadata, instruments and the shared preset loader; the engine
implements their behaviour.
"""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any, Dict, List

from ..plugin_api import Plugin, PluginContext, PluginManager, find_project_root
from ..engine import DIGITAL_VH, pin_high


def _mk_handler(item: Dict[str, Any]):
    pid = item["id"]

    def handler(ctx: PluginContext) -> None:
        if pid == "presets":
            ctx.register_preset_loader(lambda: ctx.manager.load_shared_presets())
        elif pid == "instruments":
            ctx.register_instrument("probe", {"description": "鼠标悬停探针：电压、电流、逻辑电平"})
            ctx.register_instrument("multimeter", {"description": "万用表：电压 / 电流 / 电阻 / 通断"})
            ctx.register_instrument("oscilloscope", {"description": "双通道示波器，支持 50 ms–10 s 时基"})
            ctx.register_instrument("logic-analyzer", {"description": "8 通道逻辑分析仪"})
            ctx.register_command("instruments.summary", "仪器状态", lambda circuit: _instrument_summary(circuit))
        elif pid == "mcu-pwm":
            ctx.register_command("mcu.pwm.period", "PWM 默认周期说明", lambda circuit=None: "默认 10 ms，可在 1–100 ms 调整")
        elif pid == "maker":
            ctx.register_command("maker.ledmatrix.status", "LED 点阵状态", _ledmatrix_status)
        elif pid == "ai-assistant":
            ctx.register_command("ai.analyze", "AI 分析当前电路", _ai_analyze)
            ctx.register_command("ai.explain", "AI 元件清单与状态", _ai_explain)
        elif pid == "simulation-core":
            ctx.register_command("core.wire_inductance", "导线电感说明", lambda circuit=None: "默认 0.12 mH/px，右键导线可覆盖")
        # every plugin can publish a status line
        ctx.emit("plugin:ready", {"id": pid, "components": len(item.get("components", []))})

    return handler


def _instrument_summary(circuit: Any) -> str:
    if circuit is None:
        return "未绑定电路"
    return f"元件 {len(circuit.components)} · 导线 {len(circuit.wires)} · 仿真时间 {circuit.sim_time:.3f}s"


def _ai_analyze(circuit: Any) -> str:
    if circuit is None:
        return "AI 电路助手：未绑定电路"
    comps = circuit.components
    if not comps:
        return "AI 电路分析\n画布是空的，先添加电源、开关和灯泡试试吧。"
    names = {
        "power": "电源", "hvpower": "高压电源", "gnd": "接地", "switch": "开关",
        "lamp": "灯泡", "led": "LED", "resistor": "电阻", "mcu": "单片机",
        "relay": "继电器", "reg7805": "LM7805", "servo": "舵机", "ledmatrix": "LED 点阵",
    }
    def nm(c):
        return names.get(c.type, c.type)
    def label(c):
        return f"{nm(c)}「{c.label}」" if c.label else nm(c)
    issues, hints, notes = [], [], []
    powers = [c for c in comps if c.type in ("power", "hvpower")]
    if not powers:
        issues.append("未检测到电源，电路没有供电。")
    if not any(c.type == "gnd" for c in comps) and powers:
        notes.append("未放置接地符号：电源负极已作为 0V 参考；多电源/传感器电路建议添加 GND 统一参考。")
    for p in powers:
        cur = abs(getattr(p, "power_current", 0.0))
        lim = abs(float(p.opts.get("currentMax", 0.1)))
        if cur > lim * 1.05:
            issues.append(f"{label(p)} 触发限流（{cur:.2f}A > {lim}A），可能存在短路或负载过重。")
    floating = 0
    connected = set()
    for w in circuit.wires:
        connected.add((w.c1.uid, w.p1)); connected.add((w.c2.uid, w.p2))
    for c in comps:
        if c.type in ("pcb", "magnet", "junction", "gnd"):
            continue
        for i in range(len(c.pins)):
            if (c.uid, i) not in connected: floating += 1
    if floating:
        notes.append(f"检测到 {floating} 个未连接引脚；若电路工作异常，请检查悬空引脚。")
    for led in [c for c in comps if c.type == "led"]:
        dv = led.pin_volt[0] - led.pin_volt[1]
        if led.led_on and led.current > 0.035:
            issues.append(f"{label(led)} 电流 {led.current*1000:.1f}mA 偏大，可能缺少限流电阻。")
            hints.append("在 LED 支路中串联 220Ω–1kΩ 限流电阻。")
        elif not led.led_on and dv > 2.2:
            hints.append(f"{label(led)} 两端有 {dv:.2f}V 但未点亮，可能反接或缺少限流电阻。")
    open_sw = [c for c in comps if c.type in ("switch", "pushbutton") and not c.closed]
    if open_sw:
        notes.append(f"有 {len(open_sw)} 个开关处于断开状态。")
    for m in [c for c in comps if c.type == "mcu"]:
        if m.mcu_error:
            issues.append(f"{label(m)} 程序错误：{m.mcu_error}")
        for i, duty in enumerate(m.mcu_pwm):
            if duty is not None and 0 < duty < 255:
                notes.append(f"PWM 实际高频切换中：D{i}={round(duty/2.55)}%")
        if m.mcu_error == "" and m.mcu_tape and not m.mcu_error:
            pass
    for m in [c for c in comps if c.type == "ledmatrix"]:
        rows = sum(1 for i in range(8) if pin_high(m, i))
        cols = sum(1 for i in range(8) if not pin_high(m, 8 + i))
        notes.append(f"{label(m)} 当前点亮 {rows} 行 × {cols} 列 = {rows*cols} 像素")
    counts: Dict[str, int] = {}
    for c in comps:
        counts[nm(c)] = counts.get(nm(c), 0) + 1
    title = "AI 电路分析：发现需要关注的问题" if issues else ("AI 电路分析：可以优化" if hints else "AI 电路分析：电路基本正常")
    lines = [title, f"元件 {len(comps)} 个 · 导线 {len(circuit.wires)} 条 · 仿真时间 {circuit.sim_time:.2f}s",
             "元件构成：" + "、".join(f"{k}×{v}" for k, v in counts.items())]
    if issues: lines += ["", "发现问题："] + ["• " + x for x in issues]
    if hints: lines += ["", "优化建议："] + ["• " + x for x in hints]
    if notes: lines += ["", "诊断信息："] + ["• " + x for x in notes]
    if not issues and not hints:
        lines += ["", "未发现明显问题，可继续用探针或示波器观察。"]
    return "\n".join(lines)


def _ai_explain(circuit: Any) -> str:
    if circuit is None:
        return "AI 元件清单：未绑定电路"
    lines = ["AI 元件清单", f"共 {len(circuit.components)} 个元件"]
    for c in circuit.components:
        v = c.pin_volt[0] if c.pin_volt else 0.0
        lines.append(f"• {c.label or c.type} [{c.type}]  V={v:.2f}V  I={c.current*1000:.2f}mA")
    return "\n".join(lines)


def _ledmatrix_status(circuit: Any) -> str:
    if circuit is None:
        return "未绑定电路"
    parts = []
    for c in circuit.components:
        if c.type == "ledmatrix":
            rows = sum(1 for i in range(8) if c.pin_volt[i] > 2.5)
            cols = sum(1 for i in range(8) if c.pin_volt[8 + i] <= 2.5)
            parts.append(f"{c.label or 'LED点阵'}: {rows}行×{cols}列={rows*cols}像素")
    return "；".join(parts) if parts else "电路中没有 LED 点阵"


def register_builtin_plugins(manager: PluginManager) -> PluginManager:
    for plugin_id, plugin in list(manager.plugins.items()):
        item = plugin.metadata or {
            "id": plugin.id, "name": plugin.name, "components": plugin.components,
            "features": plugin.features,
        }
        manager.register_builtin(plugin, _mk_handler(item))
    return manager


def load_external_python_plugins(manager: PluginManager, directory: Path | None = None) -> List[str]:
    """Import third-party ``*.py`` plugins from plugins/ (except examples)."""
    folder = directory or (find_project_root() / "plugins")
    loaded: List[str] = []
    if not folder.exists():
        return loaded
    for path in sorted(folder.glob("*.py")):
        try:
            spec = importlib.util.spec_from_file_location(f"currentlab_ext_{path.stem}", path)
            if not spec or not spec.loader:
                continue
            mod = importlib.util.module_from_spec(spec)
            sys.modules[spec.name] = mod
            spec.loader.exec_module(mod)
            if hasattr(mod, "register"):
                mod.register(manager)
                loaded.append(path.stem)
        except Exception as exc:  # noqa: BLE001
            manager.emit("plugin:error", {"file": str(path), "error": str(exc)})
    return loaded


def create_manager(load_external: bool = True) -> PluginManager:
    manager = PluginManager()
    register_builtin_plugins(manager)
    if load_external:
        load_external_python_plugins(manager)
    return manager
