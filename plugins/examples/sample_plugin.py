"""Example external Python plugin for CurrentStar Lab.

Copy this file to ``plugins/my_plugin.py`` (repository root) and restart the
Python edition.  ``register(manager)`` is called automatically.
"""
from currentlab.plugin_api import Plugin


def activate(ctx):
    def hello(circuit=None):
        if circuit is None:
            return "Hello from CurrentStar Lab plugin!"
        return f"插件命令运行中：{len(circuit.components)} 个元件，{len(circuit.wires)} 条导线"

    ctx.register_command("example.hello", "示例插件命令", hello)

    def on_step(payload):
        # Called after each simulation step.  Keep hooks lightweight!
        pass

    ctx.on("simulation:step", on_step)


EXAMPLE_PLUGIN = Plugin(
    id="example-plugin",
    name="示例外部插件（Python）",
    version="1.0.0",
    category="extension",
    description="演示外部插件的命令注册与仿真事件监听。",
    features=["example"],
    components=[],
    activate=activate,
)


def register(manager):
    manager.register_external(EXAMPLE_PLUGIN)
