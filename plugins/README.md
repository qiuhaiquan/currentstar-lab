# 插件系统

所有功能都通过插件暴露。统一清单位于 [`catalog.json`](catalog.json)，Web / Python / C++ / Android 共用同一份目录。

## 内置插件（13 个，84 种元件）

| 插件 ID | 名称 | 内容 |
| --- | --- | --- |
| `simulation-core` | 仿真核心与瞬态引擎 | 节点电压法、导线寄生电感、RC/RL 瞬态、环境、封装 |
| `passive` | 基础元件与负载 | 电源、开关、电阻、电容、电感、灯泡、电机、蜂鸣器、继电器、舵机等 18 种 |
| `semiconductor` | 分立半导体 | 二极管、稳压管、LED、NPN/PNP、NMOS、晶闸管、光耦、比较器、LM7805 等 12 种 |
| `sensors` | 传感与环境元件 | 光敏、NTC/PTC、太阳能、温控、湿敏 6 种 |
| `digital-logic` | 数字逻辑与时序 | 8 种逻辑门、D/JK 触发器、七段数码管、时钟 |
| `ics` | 74HC 集成电路 | 14 种 74HC / 74 系列芯片 |
| `mcu-pwm` | 可编程单片机与 PWM | D0–D7 MCU、Arduino C++ / MicroPython、真实毫秒 PWM |
| `wireless` | 无线与通信 | 发射/接收天线、Wi-Fi、蓝牙 |
| `industrial` | 工业与高压系统 | 高压电源、断路器、接触器、三相电机、工业负载、特斯拉线圈等 13 种 |
| `maker` | 创客与仿真模块 | PCB、随机发生器、给定积分器、LED 点阵行列屏 |
| `instruments` | 测量仪器 | 探针、万用表、示波器、逻辑分析仪 |
| `ai-assistant` | AI 电路助手 | 本地电路诊断（电源、限流/短路、LED、悬空引脚、PWM）、修复建议、外部 AI Provider 接入 |
| `presets` | 预制电路库 | 14 个分组、229 个电路（`shared/presets.json`） |

## 各语言插件 API

### Web

```js
window.CurrentLabPlugins.registerExternal({
  id: "my-plugin", name: "我的插件",
  activate(api) {
    api.registerCommand("hello", "打招呼", () => "hello");
    api.registerPreset({ id: "myPreset", name: "我的电路", group: "插件扩展", build(cx, cy) { /* addAt/connectPins */ } });
    api.on("simulation:step", payload => {});
  }
});
```

也可直接调用 `window.CurrentLabPlugins.enable("passive", false)` 启用/禁用功能组。右上角「🧩 插件」按钮打开插件管理器。示例：[`examples/sample_plugin.js`](examples/sample_plugin.js)，配套仓库清单：[`examples/currentlab-plugin.json`](examples/currentlab-plugin.json)。

### 第三方 Git 仓库插件与插件市场

插件管理器内置「插件市场」与「通过 Git 仓库添加插件」：

- 在仓库根目录提供 `currentlab-plugin.json`（schema `currentlab.plugin/1`，字段包括 `id`、`name`、`version`、`web` 入口等）。
- 插件可放在子目录，在链接中使用 `/tree/<分支>/<子目录>`，或在市场条目中配置 `path`。
- 支持 GitHub / Gitee / GitLab 仓库地址，或直接粘贴 `currentlab-plugin.json` 地址。
- 市场清单由更新服务器提供：`http://qhq-webside.cc:18765/plugins/marketplace.json`，源码位于 `update-server/plugins/marketplace.json`。
- 第三方插件代码保存在本机 `localStorage`，可在插件面板中重新安装或移除。详细格式见 [`../docs/PLUGIN_API.md`](../docs/PLUGIN_API.md)。

### Python

见 [`examples/sample_plugin.py`](examples/sample_plugin.py)。把文件放到仓库 `plugins/` 目录并定义 `register(manager)` 即可自动加载。

### C++

见 [`examples/sample_plugin.cpp`](examples/sample_plugin.cpp)。通过 `PluginManager::register_external` 注册静态插件，或使用 `PluginManager::register_command/register_instrument` 扩展宿主。

## 清单字段

```json
{
  "id": "plugin-id",
  "name": "显示名称",
  "version": "1.0.0",
  "category": "core|components|tools|content|extension",
  "description": "说明",
  "enabledByDefault": true,
  "features": ["feature-a"],
  "components": ["resistor", "lamp"]
}
```

`components` 中的类型由各语言运行时实现；禁用插件后，该元件会从元件库中隐藏，仿真时不会阻塞已有电路显示。
