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
        elif pid == "simulation-core":
            ctx.register_command("core.wire_inductance", "导线电感说明", lambda circuit=None: "默认 0.12 mH/px，右键导线可覆盖")
        # every plugin can publish a status line
        ctx.emit("plugin:ready", {"id": pid, "components": len(item.get("components", []))})

    return handler


def _instrument_summary(circuit: Any) -> str:
    if circuit is None:
        return "未绑定电路"
    return f"元件 {len(circuit.components)} · 导线 {len(circuit.wires)} · 仿真时间 {circuit.sim_time:.3f}s"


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
