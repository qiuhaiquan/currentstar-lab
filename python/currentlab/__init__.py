"""CurrentStar Lab — 电流星实验室（Python 插件版）."""
from .plugin_api import Plugin, PluginContext, PluginManager, find_project_root
from .plugins import create_manager
from .engine import Circuit, Component, Wire, pin_high

__all__ = [
    "Plugin", "PluginContext", "PluginManager", "find_project_root",
    "create_manager", "Circuit", "Component", "Wire", "pin_high",
]
__version__ = "2.1.0"
