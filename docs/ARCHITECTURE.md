# 架构说明

## 1. 插件优先

统一插件清单 `plugins/catalog.json`（schema `currentlab.plugins/1`）描述 13 个插件：

- `simulation-core`：求解器、瞬态、导线电感、环境、封装
- `passive` / `semiconductor` / `sensors` / `digital-logic` / `ics` / `mcu-pwm` / `wireless` / `industrial` / `maker`：84 种元件
- `instruments`：探针、万用表、示波器、逻辑分析仪
- `ai-assistant`：AI 电路助手（本地规则分析 + `window.CurrentLabAIProvider` 外部模型钩子；Web/Android/Python 通过设置页配置云厂商，失败时自动回退本地规则）
- `presets`：14 个分组、229 个预制电路

各语言运行时共享同一份清单，并可独立扩展（参见 `plugins/examples/`）。

## 2. Web 版

- `电流星实验室.html` 为单文件完整版；`scripts/inject_web_plugins.py` 将 `web/plugin_system_source.js` 与最新目录内联注入，并同步到 `web/index.html`。
- `WebPluginManager` 提供：启用/禁用插件、持久化（localStorage）、元件库过滤、预制电路下拉禁用、插件管理器面板、外部插件 API（`registerExternal` / `registerCommand` / `registerPreset` / 事件总线）。
- 元件按钮带 `data-comp-type`，`applyPaletteFilter()` 会按插件状态隐藏已禁用元件。
- `web/settings_source.js` 注入「⚙ 设置」面板：11 种内置 AI 厂商 + 自定义厂商，支持 OpenAI `/chat/completions`、Anthropic `/messages`、Gemini `generateContent` 三种协议；API Key 保存于 `localStorage`。`window.CurrentLabSettings` 暴露 `get/save/getAI/getUpdate/callAI/checkUpdate/applyVersion/restoreBuiltin` 等接口。更新器默认连接 `http://qhq-webside.cc:18765`，可一键下载并重新加载任意已发布的单文件 Web 版本；Android 上改走原生桥接写入应用私有目录。
- Web 插件管理器增加插件市场与 Git 仓库安装：从更新服务器加载 `/plugins/marketplace.json`，解析 GitHub / Gitee / GitLab 仓库中的 `currentlab-plugin.json` 与 JS 入口；跨域失败时经服务器 `/api/plugins/fetch` 代理；已安装第三方插件保存在 `localStorage` 并在启动时自动恢复。
- 画布使用 Pointer Events，`#mainCanvas` 设置 `touch-action:none` 并在触摸拖动时阻止默认滚动，保证 Android / HarmonyOS WebView 中可拖动元件与平移画布。
- `web/pcb3d_source.js` 注入 PCB / 3D / 电路图模块：根据元件与导线自动生成板框、焊盘、铜箔走线、丝印、飞线与 DRC；PCB 编辑器可拖拽元件/焊盘，逐焊盘修改位置/直径/钻孔/形状，调整默认加工参数、手动板框和飞线模式，PCB 设计数据随工程快照保存并支持撤销重做；支持 PCB SVG、Gerber ZIP（含 Excellon 钻孔与 BOM）导出；3D 预览为带透视/光照/精细元件模型的 Canvas 投影并实时联动仿真状态；电路图基于并查集网表自动布局并支持 SVG / PNG 导出。
- 自动布线在 `dragComp || dragPackage` 期间采用 `buildDragRoute` 稳定简化路径，松手后触发完整避障布线，避免拖动时每帧重算导致抽搐。

## 3. Python 版

- `currentlab/plugin_api.py`：`Plugin`、`PluginContext`、`PluginManager`，支持外部 `plugins/*.py`。
- `currentlab/engine.py`：`Circuit`、`Component`、`Wire`，节点电压法 + 迭代状态收敛，含 MCU 的 Arduino 子集解释器与 PWM 子周期。
- `currentlab/ui.py`：Tkinter 画布、插件驱动元件库、共享预设下拉、探针状态栏、插件管理器窗口；「⚙ 设置」窗口提供 AI 厂商/API Key 与更新版本列表。
- `currentlab/settings.py`：AI 厂商表、设置持久化（`~/.config/currentstar-lab/settings.json`）、OpenAI/Anthropic/Gemini 调用、manifest 检查与 Python wheel 版本下载解包；`apply_python_version()` 把 wheel 解压到 `~/.local/share/currentstar-lab/versions/<版本>/app`。
- `currentlab/cli.py`：`plugins` / `presets` / `run` 命令，便于自动化测试与课堂批处理。

## 4. C++ 版

- `include/currentlab/plugin.hpp` + `src/plugin.cpp`：`PluginManager`，由 `scripts/gen_cpp_catalog.py` 生成的 `catalog_data.hpp` 提供内置插件与元件归属。
- `include/currentlab/engine.hpp` + `src/engine.cpp`：C++17 引擎，包含 MCU Arduino 子集循环编译（支持 `for`）、PWM 子周期、导线电感、逻辑门、触发器、LED 点阵等。
- `src/embedded_scenes.cpp`：由 `scripts/gen_cpp_scenes.py` 从 `shared/presets.json` 生成 20 个代表性场景。
- `src/main_win32.cpp`：纯 Win32/GDI 界面，支持场景下拉、暂停、适应视图、鼠标选择/拖动、插件管理器勾选面板、PWM 与 LED 点阵实时绘制。
- 工具链文件位于 `cpp/cmake/`，支持 `x86_64-w64-mingw32` 与 `i686-w64-mingw32`，`-municode -mwindows` 生成 Windows GUI 程序。

## 5. Android 版

- `MainActivity` 使用原生 `WebView` 加载 `assets/index.html`（完整 Web 版），启用 DOM Storage / JS / 硬件加速与 WebView 调试；若应用私有目录存在已下载版本包则优先加载 `files/currentstar_bundle/index.html`。
- `AndroidPluginBridge` 通过 `@JavascriptInterface` 暴露 `getVersion`、`getDeviceInfo`、`getCatalog`、`getPluginSummary`、`toast`、`setFullscreen`、`onPluginsReady`，以及版本切换接口 `bundleDir`、`getActiveWebVersion`、`applyWebBundle(version, html)`、`clearWebBundle`。
- `assets/android_bridge.js` 在页面加载完成后注册原生 `android-shell` 插件，向插件管理器添加设备信息 / 插件目录 / 全屏 / 设置命令。
- `scripts/build_android.sh` 使用 aapt2 + javac + d8 + zipalign + apksigner 手工构建，不依赖 Gradle 版本；同时提供标准 Gradle 工程配置。

## 6. 设置与更新服务

- `update-server/server.py`：纯标准库 `ThreadingHTTPServer`，提供 `/health`、`/manifest.json`（CORS + no-store）与 `/files/<版本>/<平台>/<文件>`（Range、APK/EXE MIME）。
- 部署于 `qhq-webside.cc:18765`（与现有服务端口不冲突），systemd 服务 `currentstar-update.service`；`scripts/deploy_update_server.sh` 可重复部署，`scripts/publish_update.py` 负责计算 SHA256/大小、上传并合并 `manifest.json`。
- Web / Android / Python 启动后自动读取 manifest；版本列表支持一键切换，且 2.0.0 与 2.1.0 均内置设置页与更新器，避免切回旧版后无法再切换。Windows C++ 版暂未集成该设置/更新界面。

## 7. 插件兼容性说明

- Web 版是完整功能参考实现（229 个预设、全部 84 种元件、双语言 MCU 解析器、完整仪器面板）。
- Python / C++ 原生版实现同一插件目录与求解器核心，覆盖常用教学电路、PWM、逻辑门与 LED 点阵；Python 可直接加载全部 229 个共享预设，C++ 内置 20 个代表场景。
- 所有版本共用 `shared/presets.json` 数据格式，便于后续扩展。
