# CurrentStar Lab · Android 版

Android 原生 WebView 宿主 + 插件桥接，资产内置完整 Web 版单文件、插件目录与 229 个共享预设。

## 构建（无需 Gradle）

```bash
./scripts/build_android.sh
```

产物：`android/CurrentStarLab-android.apk`（debug 签名，可直接安装测试）。

需要环境变量 `ANDROID_HOME`（或默认 `~/Android/Sdk`），安装：

- `platforms;android-36`
- `build-tools;36.1.0`
- JDK 11+（脚本默认 `JAVA_RELEASE=11`）

脚本流程：`aapt2 compile/link` 打包资源与 assets → `javac` → `d8` → `zip` → `zipalign` → `apksigner`。

## Android Studio / Gradle

`android/settings.gradle`、`build.gradle`、`app/build.gradle` 提供标准 Gradle 工程结构，可直接用现代 Android Studio 打开（AGP 8.7.3，compileSdk 36）。

## 插件桥接

- `AndroidPluginBridge` 被注入为 `window.CurrentLabAndroid`：
  - `getVersion()` / `getDeviceInfo()` / `getCatalog()` / `getPluginSummary()`
  - `toast(msg)` / `setFullscreen(bool)` / `onPluginsReady(enabled,total)`
- `assets/android_bridge.js` 在页面加载完成后注册 `android-shell` 原生插件，添加设备信息、目录检测、全屏命令到插件管理器。
- Web 插件管理器在 Android 上同样可用：右下角「🧩 插件」。所有开关保存于 WebView localStorage。
- 内置 `ai-assistant` 插件：可在插件面板中运行「AI 分析当前电路」，检查电源、限流、LED、悬空引脚与 PWM 状态。
- 已启用 `WebView.setWebContentsDebuggingEnabled(true)`，可通过 `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>` 使用 Chrome DevTools 调试页面。
