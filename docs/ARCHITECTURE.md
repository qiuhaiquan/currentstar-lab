# 架构说明

## 1. 插件优先

统一插件清单 `plugins/catalog.json`（schema `currentlab.plugins/1`）描述 13 个插件：

- `simulation-core`：求解器、瞬态、导线电感、环境、封装
- `passive` / `semiconductor` / `sensors` / `digital-logic` / `ics` / `mcu-pwm` / `wireless` / `industrial` / `maker`：84 种元件
- `instruments`：探针、万用表、示波器、逻辑分析仪
- `ai-assistant`：AI 电路助手（本地规则分析 + `window.CurrentLabAIProvider` 外部模型钩子）
- `presets`：14 个分组、229 个预制电路

各语言运行时共享同一份清单，并可独立扩展（参见 `plugins/examples/`）。

## 2. Web 版

- `电流星实验室.html` 为单文件完整版；`scripts/inject_web_plugins.py` 将 `web/plugin_system_source.js` 与最新目录内联注入，并同步到 `web/index.html`。
- `WebPluginManager` 提供：启用/禁用插件、持久化（localStorage）、元件库过滤、预制电路下拉禁用、插件管理器面板、外部插件 API（`registerExternal` / `registerCommand` / `registerPreset` / 事件总线）。
- 元件按钮带 `data-comp-type`，`applyPaletteFilter()` 会按插件状态隐藏已禁用元件。

## 3. Python 版

- `currentlab/plugin_api.py`：`Plugin`、`PluginContext`、`PluginManager`，支持外部 `plugins/*.py`。
- `currentlab/engine.py`：`Circuit`、`Component`、`Wire`，节点电压法 + 迭代状态收敛，含 MCU 的 Arduino 子集解释器与 PWM 子周期。
- `currentlab/ui.py`：Tkinter 画布、插件驱动元件库、共享预设下拉、探针状态栏、插件管理器窗口。
- `currentlab/cli.py`：`plugins` / `presets` / `run` 命令，便于自动化测试与课堂批处理。

## 4. C++ 版

- `include/currentlab/plugin.hpp` + `src/plugin.cpp`：`PluginManager`，由 `scripts/gen_cpp_catalog.py` 生成的 `catalog_data.hpp` 提供内置插件与元件归属。
- `include/currentlab/engine.hpp` + `src/engine.cpp`：C++17 引擎，包含 MCU Arduino 子集循环编译（支持 `for`）、PWM 子周期、导线电感、逻辑门、触发器、LED 点阵等。
- `src/embedded_scenes.cpp`：由 `scripts/gen_cpp_scenes.py` 从 `shared/presets.json` 生成 20 个代表性场景。
- `src/main_win32.cpp`：纯 Win32/GDI 界面，支持场景下拉、暂停、适应视图、鼠标选择/拖动、插件管理器勾选面板、PWM 与 LED 点阵实时绘制。
- 工具链文件位于 `cpp/cmake/`，支持 `x86_64-w64-mingw32` 与 `i686-w64-mingw32`，`-municode -mwindows` 生成 Windows GUI 程序。

## 5. Android 版

- `MainActivity` 使用原生 `WebView` 加载 `assets/index.html`（完整 Web 版），启用 DOM Storage / JS / 硬件加速。
- `AndroidPluginBridge` 通过 `@JavascriptInterface` 暴露 `getVersion`、`getDeviceInfo`、`getCatalog`、`getPluginSummary`、`toast`、`setFullscreen`、`onPluginsReady`。
- `assets/android_bridge.js` 在页面加载完成后注册原生 `android-shell` 插件，向插件管理器添加设备信息 / 插件目录 / 全屏命令。
- `scripts/build_android.sh` 使用 aapt2 + javac + d8 + zipalign + apksigner 手工构建，不依赖 Gradle 版本；同时提供标准 Gradle 工程配置。

## 6. 插件兼容性说明

- Web 版是完整功能参考实现（229 个预设、全部 84 种元件、双语言 MCU 解析器、完整仪器面板）。
- Python / C++ 原生版实现同一插件目录与求解器核心，覆盖常用教学电路、PWM、逻辑门与 LED 点阵；Python 可直接加载全部 229 个共享预设，C++ 内置 20 个代表场景。
- 所有版本共用 `shared/presets.json` 数据格式，便于后续扩展。
