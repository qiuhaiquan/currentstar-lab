# 电流星实验室 · CurrentStar Lab

一个跨 **Web / Windows (x64 + x86) / Android / Python** 的插件化互动电路与逻辑仿真教具。
所有功能组都由统一插件目录 [`plugins/catalog.json`](plugins/catalog.json) 提供：13 个内置插件（含 AI 电路助手）、84 种元件、229 个共享预制电路。

![展示图](展示图/01-主界面与实时电路仿真.png)

## 版本与产物

| 版本 | 入口 | 说明 |
| --- | --- | --- |
| **Web 版（完整功能）** | [`web/index.html`](web/index.html) / [`电流星实验室.html`](电流星实验室.html) | 单文件 HTML，内置 Web 插件系统（右下角「🧩 插件」），支持 229 例预制电路、MCU 双语言、示波器/逻辑分析仪、无线、工业系统、LED 点阵、真实 PWM 与导线电感 |
| **Windows 64 位** | [`release/CurrentStarLab-win64.exe`](release/CurrentStarLab-win64.exe) | MinGW-w64 交叉编译的原生 Win32 GUI（C++17） |
| **Windows 32 位** | [`release/CurrentStarLab-win32.exe`](release/CurrentStarLab-win32.exe) | MinGW-w64 i686 交叉编译 |
| **Android** | [`release/CurrentStarLab-android.apk`](release/CurrentStarLab-android.apk) | WebView 宿主 + 原生插件桥接，内置完整 Web 版与插件清单；支持应用内版本切换 |
| **Python 版** | [`python/`](python/) | 纯 Python 3.10+ / Tkinter 桌面版，插件管理器、原生求解器、共享 229 例预设；带 AI 设置页与版本更新器 |

当前版本：**2.3.0**。Web / Android / Python 均带「⚙ 设置」页，可配置 AI 厂商与 API Key、自动连接更新服务器并在应用内切换版本；Windows C++ GUI 目前保持本地完整仿真与插件管理（暂未提供设置页）。

## 快速开始

### Web

直接用浏览器打开 `web/index.html`（或根目录 `电流星实验室.html`）。右下角「🧩 插件」可以启用/禁用功能组。

### Python

```bash
cd python
PYTHONPATH=. python3 -m currentlab              # Tkinter 图形界面
PYTHONPATH=. python3 -m currentlab plugins      # 查看 13 个插件与 84 种元件
PYTHONPATH=. python3 -m currentlab presets      # 查看 229 个共享预制电路
PYTHONPATH=. python3 -m unittest discover -s tests -v
```

### C++ / Windows

```bash
cd cpp
cmake -S . -B build/linux -DCMAKE_BUILD_TYPE=Release && cmake --build build/linux -j4
./build/linux/currentlab_tests

# Windows 交叉编译（需要 mingw-w64）
cmake -S . -B build/win64 -DCMAKE_TOOLCHAIN_FILE=cmake/toolchain-mingw64.cmake -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build/win64 -j4
cmake -S . -B build/win32 -DCMAKE_TOOLCHAIN_FILE=cmake/toolchain-mingw32.cmake -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build/win32 -j4
```

也可以运行 `scripts/build_windows.sh` 一键构建并复制到 `release/`。

### Android

```bash
./scripts/build_android.sh
```

无需 Gradle 即可用 Android SDK 的 `aapt2 + javac + d8 + apksigner` 生成 `android/CurrentStarLab-android.apk`（需要 `$ANDROID_HOME`、`platforms;android-36`、`build-tools;36.1.0`）。也提供标准 Gradle 工程文件，可用 Android Studio 打开 `android/`。

### AI 设置与版本更新

点击 Web / Android 右上角或 Python 工具栏的「⚙ 设置」：

- **AI 设置**：内置 OpenAI、DeepSeek、通义千问 / DashScope、Moonshot / Kimi、智谱 GLM、OpenRouter、Anthropic Claude、Google Gemini、Ollama 与自定义厂商（可选 OpenAI / Anthropic / Gemini 兼容协议）。API Key 只保存在本机浏览器/WebView `localStorage` 或 `~/.config/currentstar-lab/settings.json`，不会上传到更新服务器。AI 电路助手会优先调用云端模型，失败时回退到本地规则引擎。
- **更新与版本**：默认更新服务器为 `http://qhq-webside.cc:18765`（端口 18765，与站内现有服务不冲突），启动时自动读取 `/manifest.json` 检查更新；版本列表中可「一键应用此版本」。Web 版重新加载下载的单文件包，Android 把选中版本写入应用私有目录并切换 WebView 加载，Python 下载 wheel 解包到 `~/.local/share/currentstar-lab/versions/<版本>/app` 后启动；随时可「恢复内置版本」。
- 更新服务器源码位于 [`update-server/`](update-server/)，部署脚本 `scripts/deploy_update_server.sh`，发布脚本 `scripts/publish_update.py`。发布 2.0.0 / 2.1.0 均内置设置页，保证切回旧版本后仍可继续切换。
- `release/` 同时提供 2.0.0 与 2.1.0 Python wheel，便于验证版本切换。

## 插件化架构

- **统一目录**：`plugins/catalog.json` 由 Web / Python / C++ / Android 共同读取。每个功能组（仿真核心、无源元件、半导体、传感器、数字逻辑、74HC、MCU/PWM、无线、工业、创客、仪器、预设库）都是插件。
- **Web**：`window.CurrentLabPlugins` 支持启用/禁用插件、插件管理器 UI、注册外部插件、扩展命令与预制电路（`registerExternal` / `registerCommand` / `registerPreset`）。
- **Python**：`PluginManager` + `PluginContext`，内置插件与第三方 `plugins/*.py` 共用同一 API。
- **C++**：`PluginManager`（`include/currentlab/plugin.hpp`）由生成的 `catalog_data.hpp` 加载 12 个插件；支持 `register_external` 静态扩展；Win32 GUI 带「插件管理器」勾选面板。
- **Android**：`AndroidPluginBridge`（`@JavascriptInterface`）向 Web 插件管理器暴露设备信息、Toast、全屏与插件目录检测；页面加载后自动注册原生 `android-shell` 插件。
- **共享预设**：`shared/presets.json` 保存全部 229 个预制电路，Python 直接读取；C++ 内置 20 个代表性场景（其余可在 Web 版加载）。

详细说明：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)、[`docs/PLUGIN_API.md`](docs/PLUGIN_API.md)、[`plugins/README.md`](plugins/README.md)。

## 功能特性

- 节点电压法电路求解，导线寄生电感、RC/RL 瞬态、环境参数联动。
- 逻辑门、74HC 集成电路、D/JK 触发器、七段数码管、时钟。
- Arduino C++ / MicroPython 单片机，真实毫秒级 PWM 切换（默认 10 ms，周期 1–100 ms）。
- 示波器毫秒时基、双通道波形、8 通道逻辑分析仪、鼠标探针、万用表。
- 无线通信、工业高压系统、PCB/随机发生器/给定积分器、8×8 LED 点阵行列扫描。
- 229 个预制电路（14 个分组），含 100 个大型综合电路与 10 个大型实用系统。
- 设置页：11 种 AI 厂商 / 自定义厂商、API Key 本地保存、连接测试、更新服务器配置与版本一键切换。
- 插件市场：插件管理器内置服务器插件市场，支持从 GitHub / Gitee / GitLab 仓库及服务器上传插件安装；服务器提供网页版插件市场 [http://qhq-webside.cc:18765/plugins/](http://qhq-webside.cc:18765/plugins/) 与开发者 API 文档 `/plugins/developer.html`，网页端支持 ZIP、清单+JS、Git 仓库三种方式上传插件。
- 安卓 / 鸿蒙触摸优化：画布与元件均支持触摸拖动、平移和元件库拖拽。
- PCB / 导出：自动从电路生成 PCB 板图（板框、焊盘、铜箔走线、丝印、飞线、DRC 检查），支持拖动元件/焊盘，单独调整焊盘位置、直径、钻孔与形状，调整默认加工参数、手动板框及飞线显示，并可导出 SVG、Gerber ZIP（Gerber 铜箔/边框/丝印 + Excellon 钻孔 + BOM）与 BOM CSV。
- 3D 仿真：带透视与光照的精细 3D 电路板与元件模型（电阻/电容/电感/LED/三极管/IC 引脚/开关/Power/电池等），支持旋转缩放、自动旋转、实时联动元件状态与电流粒子，可导出 PNG。
- 电路图：自动生成带符号、引脚名与网络标号的原理图，支持平移缩放与导出 SVG / PNG。
- 自动布线稳定性：拖动元件时使用稳定简化走线，松手后再执行完整避障布线，避免路径持续抽搐。

## 测试

- Web：浏览器自动化验证 229 个预设无异常、PWM 波形、插件启用/禁用、外部插件注册；验证设置页、OpenAI/Anthropic/Gemini 协议适配、远程 manifest 检查及 2.1.0 ↔ 2.0.0 切换。
- Python：`unittest` 7 项通过（插件清单、共享预设、电阻分压、LED、NPN、PWM/导线电感、LED 点阵）；验证远程版本检查与 2.0.0 wheel 下载解包切换。
- C++：`ctest` / `currentlab_tests` 6 项通过；Win64/Win32 交叉编译产物已验证为 PE32+/PE32 GUI。
- Android：`apksigner verify` 通过（v2/v3 签名），APK 内含 Web 版、插件目录与共享预设；模拟器验证设置页、远程检查及原生 WebView 版本切换 / 恢复内置版本。

## 目录结构

```
.
├── 电流星实验室.html          单文件 Web 完整版（含插件系统）
├── web/                      Web 版、插件系统源码与静态资源
├── plugins/                  统一插件目录 + 三语言外部插件示例
├── shared/presets.json       229 个跨语言共享预制电路
├── python/                   Python 插件版（Tkinter GUI + 引擎 + 测试）
├── cpp/                      C++17 引擎、Win32 GUI、交叉编译工具链与测试
├── android/                  Android 工程、原生插件桥接与 APK
├── update-server/            更新服务器（stdlib HTTP + manifest）
├── release/                  已构建的 Windows x64/x86、Android、Web 与 Python 产物
├── scripts/                  构建、注入、代码生成脚本
├── docs/                     架构 / 插件 API / 上传说明
└── .github/workflows/        自动构建 Python / C++ / Android 的 CI
```

## GitHub 仓库

已上传至 GitHub：

**https://github.com/qiuhaiquan/currentstar-lab**

推送 `main` 分支会自动触发 `.github/workflows/build.yml`，构建 Python 测试、C++ Linux 测试、Windows x64/x86 可执行文件、Android APK 与 Web 单文件产物。

## 许可证

MIT
