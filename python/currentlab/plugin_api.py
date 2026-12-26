"""CurrentStar Lab plugin API.

Every feature group in the simulator is contributed by a plugin. Plugins can be
built-in (shipped with the application) or loaded from the ``plugins`` folder.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, Iterable, List, Optional


def find_project_root() -> Path:
    """Locate the repository / distribution root containing shared/ and plugins/."""
    env = os.environ.get("CURRENTLAB_HOME")
    if env:
        p = Path(env).expanduser().resolve()
        if (p / "plugins" / "catalog.json").exists():
            return p
    here = Path(__file__).resolve()
    for parent in [here.parent, *here.parents]:
        if (parent / "plugins" / "catalog.json").exists():
            return parent
    # fallback: current working directory
    return Path.cwd()


def default_catalog_path() -> Path:
    repo = find_project_root() / "plugins" / "catalog.json"
    if repo.exists():
        return repo
    packaged = Path(__file__).resolve().parent / "data" / "catalog.json"
    return packaged if packaged.exists() else repo


@dataclass
class Plugin:
    id: str
    name: str
    version: str = "1.0.0"
    category: str = "extension"
    description: str = ""
    enabled: bool = True
    features: List[str] = field(default_factory=list)
    components: List[str] = field(default_factory=list)
    activate: Optional[Callable[["PluginContext"], None]] = None
    deactivate: Optional[Callable[["PluginContext"], None]] = None
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "version": self.version,
            "category": self.category,
            "description": self.description,
            "enabled": self.enabled,
            "features": list(self.features),
            "components": list(self.components),
        }


class PluginContext:
    """Registration API passed to plugins during activation."""

    def __init__(self, manager: "PluginManager", plugin: Plugin):
        self.manager = manager
        self.plugin = plugin

    def register_component(self, type_id: str, metadata: Optional[Dict[str, Any]] = None) -> None:
        self.manager.register_component(type_id, metadata or {}, self.plugin.id)

    def register_preset_loader(self, loader: Callable[[], List[Dict[str, Any]]]) -> None:
        self.manager.preset_loaders.append(loader)

    def register_command(self, command_id: str, title: str, callback: Callable[..., Any]) -> None:
        self.manager.commands[command_id] = {"title": title, "callback": callback, "plugin": self.plugin.id}

    def register_instrument(self, name: str, metadata: Optional[Dict[str, Any]] = None) -> None:
        self.manager.instruments[name] = metadata or {}
        self.manager.instruments[name].setdefault("plugin", self.plugin.id)

    def on(self, event: str, callback: Callable[[Dict[str, Any]], Any]) -> None:
        self.manager.on(event, callback)

    def emit(self, event: str, payload: Optional[Dict[str, Any]] = None) -> None:
        self.manager.emit(event, payload or {})


class PluginManager:
    """Discovers, enables/disables and activates plugins."""

    def __init__(self, catalog_path: Optional[Path | str] = None):
        self.catalog_path = Path(catalog_path) if catalog_path else default_catalog_path()
        self.plugins: Dict[str, Plugin] = {}
        self.components: Dict[str, Dict[str, Any]] = {}
        self.instruments: Dict[str, Dict[str, Any]] = {}
        self.preset_loaders: List[Callable[[], List[Dict[str, Any]]]] = []
        self.commands: Dict[str, Dict[str, Any]] = {}
        self.listeners: Dict[str, List[Callable[[Dict[str, Any]], Any]]] = {}
        self._contexts: Dict[str, PluginContext] = {}
        self._load_catalog()

    # ---------------------------------------------------------------- catalog
    def _load_catalog(self) -> None:
        if not self.catalog_path.exists():
            return
        data = json.loads(self.catalog_path.read_text(encoding="utf-8"))
        for item in data.get("plugins", []):
            plugin_id = item["id"]
            plugin = Plugin(
                id=plugin_id,
                name=item.get("name", plugin_id),
                version=item.get("version", "1.0.0"),
                category=item.get("category", "extension"),
                description=item.get("description", ""),
                enabled=bool(item.get("enabledByDefault", True)),
                features=list(item.get("features", [])),
                components=list(item.get("components", [])),
                metadata=item,
            )
            self.plugins[plugin_id] = plugin

    def register_builtin(self, plugin: Plugin, handler: Optional[Callable[[PluginContext], None]] = None) -> None:
        """Register all metadata and bind a built-in activation handler."""
        plugin.activate = handler
        self.plugins[plugin.id] = plugin
        if plugin.enabled:
            self.activate(plugin.id)

    def register_external(self, plugin: Plugin) -> None:
        """Register a plugin supplied by third-party code."""
        if not plugin.id:
            raise ValueError("plugin.id is required")
        self.plugins[plugin.id] = plugin
        if plugin.enabled:
            self.activate(plugin.id)
        self.emit("plugin:registered", {"id": plugin.id})

    # ------------------------------------------------------------ activation
    def activate(self, plugin_id: str) -> None:
        plugin = self.plugins.get(plugin_id)
        if plugin is None:
            raise KeyError(f"unknown plugin: {plugin_id}")
        if plugin_id in self._contexts:
            return
        context = PluginContext(self, plugin)
        self._contexts[plugin_id] = context
        for comp_type in plugin.components:
            self.register_component(comp_type, {}, plugin_id)
        if plugin.activate:
            plugin.activate(context)
        plugin.enabled = True
        self.emit("plugin:activated", {"id": plugin_id})

    def deactivate(self, plugin_id: str) -> None:
        plugin = self.plugins.get(plugin_id)
        if plugin is None:
            return
        context = self._contexts.pop(plugin_id, None)
        if context and plugin.deactivate:
            plugin.deactivate(context)
        for t in list(self.components):
            if self.components[t].get("plugin") == plugin_id:
                del self.components[t]
        plugin.enabled = False
        self.emit("plugin:deactivated", {"id": plugin_id})

    def enable(self, plugin_id: str, enabled: bool) -> None:
        plugin = self.plugins.get(plugin_id)
        if plugin is None:
            raise KeyError(f"unknown plugin: {plugin_id}")
        if enabled:
            plugin.enabled = True
            self.activate(plugin_id)
        else:
            self.deactivate(plugin_id)
        self.emit("plugin:toggled", {"id": plugin_id, "enabled": enabled})

    def toggle(self, plugin_id: str) -> bool:
        plugin = self.plugins[plugin_id]
        self.enable(plugin_id, not plugin.enabled)
        return plugin.enabled

    # -------------------------------------------------------------- registry
    def register_component(self, type_id: str, metadata: Dict[str, Any], plugin_id: str) -> None:
        meta = dict(metadata)
        meta["plugin"] = plugin_id
        self.components[type_id] = meta
        self.emit("component:registered", {"type": type_id, "plugin": plugin_id})

    def component_enabled(self, type_id: str) -> bool:
        if not self.components:
            # catalog-less fallback: everything is allowed
            return True
        info = self.components.get(type_id)
        if not info:
            return False
        plugin = self.plugins.get(info.get("plugin", ""))
        return bool(plugin and plugin.enabled)

    def enabled_components(self) -> List[str]:
        return [t for t in self.components if self.component_enabled(t)]

    def is_feature_enabled(self, feature: str) -> bool:
        for p in self.plugins.values():
            if p.enabled and feature in p.features:
                return True
        return False

    # ----------------------------------------------------------------- events
    def on(self, event: str, callback: Callable[[Dict[str, Any]], Any]) -> None:
        self.listeners.setdefault(event, []).append(callback)

    def emit(self, event: str, payload: Optional[Dict[str, Any]] = None) -> None:
        for cb in list(self.listeners.get(event, [])):
            try:
                cb(payload or {})
            except Exception:  # a faulty plugin must not crash simulation
                pass

    # ---------------------------------------------------------------- presets
    def load_shared_presets(self) -> List[Dict[str, Any]]:
        """Read shared/presets.json (fallback when Python is distributed alone)."""
        path = find_project_root() / "shared" / "presets.json"
        if not path.exists():
            packaged = Path(__file__).resolve().parent / "data" / "presets.json"
            path = packaged if packaged.exists() else path
        if not path.exists():
            return []
        data = json.loads(path.read_text(encoding="utf-8"))
        return data.get("presets", [])

    def list_plugins(self) -> List[Dict[str, Any]]:
        return [p.to_dict() for p in self.plugins.values()]

    def summary(self) -> Dict[str, Any]:
        return {
            "plugins": len(self.plugins),
            "enabled": sum(1 for p in self.plugins.values() if p.enabled),
            "components": len(self.components),
            "instruments": sorted(self.instruments),
            "commands": sorted(self.commands),
        }
