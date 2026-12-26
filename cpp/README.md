# CurrentStar Lab · C++ 版

C++17 原生引擎 + Win32 GUI + 插件系统，支持 MinGW-w64 交叉编译 Windows 64 位与 32 位版本。

## 构建

```bash
cd cpp
cmake -S . -B build/linux -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=ON
cmake --build build/linux -j4
./build/linux/currentlab_tests
./build/linux/currentlab_cli plugins
./build/linux/currentlab_cli scenes
./build/linux/currentlab_cli run 9 200
```

Windows 交叉编译：

```bash
cmake -S . -B build/win64 -DCMAKE_TOOLCHAIN_FILE=cmake/toolchain-mingw64.cmake -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build/win64 -j4
cmake -S . -B build/win32 -DCMAKE_TOOLCHAIN_FILE=cmake/toolchain-mingw32.cmake -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build build/win32 -j4
```

产物：`build/win64/CurrentStarLab.exe`、`build/win32/CurrentStarLab.exe`、`currentlab_cli.exe`。

## 特性

- `PluginManager` + 生成的插件目录（12 插件 / 84 元件）。
- Win32 GUI：场景下拉（20 个内置场景）、暂停、适应视图、鼠标选择拖动、实时电流粒子、PWM 波形与 LED 点阵显示。
- 插件管理器窗口：勾选启用/禁用插件，画布顶部显示插件/元件统计。
- 引擎：节点电压法、导线寄生电感、MCU Arduino 子集循环解释、PWM 子周期、逻辑门/触发器、LED 点阵行列。

完整功能（229 预设、完整仪器、双语言 MCU）请使用 Web 版；C++ 内置场景由 `scripts/gen_cpp_scenes.py` 从共享预设生成。
