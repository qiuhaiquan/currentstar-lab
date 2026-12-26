"""Shared preset helpers."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from .plugin_api import PluginManager


def all_presets(manager: PluginManager) -> List[Dict[str, Any]]:
    presets: List[Dict[str, Any]] = []
    if manager.preset_loaders:
        for loader in manager.preset_loaders:
            try:
                presets.extend(loader() or [])
            except Exception:  # noqa: BLE001
                pass
    if not presets:
        presets = manager.load_shared_presets()
    return presets


def preset_by_id(manager: PluginManager, pid: str) -> Optional[Dict[str, Any]]:
    for p in all_presets(manager):
        if p.get("id") == pid:
            return p
    return None


def groups(manager: PluginManager) -> Dict[str, List[Dict[str, Any]]]:
    result: Dict[str, List[Dict[str, Any]]] = {}
    for p in all_presets(manager):
        result.setdefault(p.get("group", "其他"), []).append(p)
    return result
