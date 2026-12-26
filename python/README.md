# 电流星实验室 · Python 插件版

纯 Python 3.10+ 重构的插件化电路仿真器。GUI 使用标准库 Tkinter，无第三方依赖。

## 运行

```bash
cd python
PYTHONPATH=. python3 -m currentlab              # 启动图形界面
PYTHONPATH=. python3 -m currentlab plugins      # 查看插件
PYTHONPATH=. python3 -m currentlab presets      # 查看 229 个共享预制电路
PYTHONPATH=. python3 -m currentlab run --preset pwmBreathingLed --steps 1000 --dt 0.0005
PYTHONPATH=. python3 -m unittest discover -s tests -v
```

安装为命令行工具：

```bash
pip install -e .
currentlab
```

## 功能

- 统一插件目录 `plugins/catalog.json`，内置 12 个功能插件、84 种元件。
- 节点电压法求解、导线寄生电感、RC/RL 瞬态、PWM 真实毫秒级切换。
- 支持逻辑门、74HC 子集、MCU Arduino 子集、舵机、继电器、光耦、LM7805、LED 点阵行列等。
- 直接读取 `shared/presets.json` 中的 229 个跨语言共享预设。
- 插件管理器可启用/禁用功能组；支持第三方 `plugins/*.py` 插件。
- 外部插件示例：`plugins/examples/sample_plugin.py`。

## Python 插件 API

```python
from currentlab.plugin_api import Plugin

def activate(ctx):
    ctx.register_command("hello", "示例命令", lambda circuit: "hello")
    ctx.on("simulation:step", lambda payload: None)

PLUGIN = Plugin(id="my-plugin", name="我的插件", components=[], activate=activate)
```

把文件放到仓库根目录 `plugins/` 下并定义 `register(manager)` 即可自动加载：

```python
def register(manager):
    manager.register_external(PLUGIN)
```
