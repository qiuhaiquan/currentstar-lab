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
| **Android** | [`release/CurrentStarLab-android.apk`](release/CurrentStarLab-android.apk) | WebView 宿主 + 原生插件桥接，内置完整 Web 版与插件清单 |
| **Python 版** | [`python/`](python/) | 纯 Python 3.10+ / Tkinter 桌面版，插件管理器、原生求解器、共享 229 例预设 |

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

## 测试

- Web：浏览器自动化验证 229 个预设无异常、PWM 波形、插件启用/禁用、外部插件注册。
- Python：`unittest` 7 项通过（插件清单、共享预设、电阻分压、LED、NPN、PWM/导线电感、LED 点阵）。
- C++：`ctest` / `currentlab_tests` 6 项通过；Win64/Win32 交叉编译产物已验证为 PE32+/PE32 GUI。
- Android：`apksigner verify` 通过（v2/v3 签名），APK 内含 Web 版、插件目录与共享预设。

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
├── release/                  已构建的 Windows x64/x86 与 Android 产物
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
