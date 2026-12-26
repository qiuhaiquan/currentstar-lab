# 插件 API 参考

## 清单文件

`plugins/catalog.json`：

```json
{
  "schema": "currentlab.plugins/1",
  "version": "2.1.0",
  "plugins": [
    {
      "id": "my-plugin",
      "name": "我的插件",
      "version": "1.0.0",
      "category": "extension",
      "description": "说明",
      "enabledByDefault": true,
      "features": ["my-feature"],
      "components": ["resistor"]
    }
  ]
}
```

`components` 列出的类型属于该插件；在 Web 与 Python 中禁用插件后，对应元件从元件库隐藏。

## 外部插件仓库格式（currentlab.plugin/1）

第三方插件可放在任意 GitHub / Gitee / GitLab 仓库中，在仓库根目录（或子目录，通过 `path` 指定）提供 `currentlab-plugin.json`：

```json
{
  "schema": "currentlab.plugin/1",
  "id": "example-web-plugin",
  "name": "示例外部插件（Web）",
  "version": "1.0.0",
  "description": "插件说明",
  "author": "作者",
  "category": "extension",
  "license": "MIT",
  "homepage": "https://github.com/作者/仓库",
  "web": "sample_plugin.js",
  "features": ["example"],
  "components": [],
  "minAppVersion": "2.1.0"
}
```

`web` 是相对于清单文件的入口 JS（也兼容 `entry` / `main`）。入口 JS 需要调用 `window.CurrentLabPlugins.registerExternal` 注册与清单 `id` 相同的插件：

```js
(function () {
  window.CurrentLabPlugins.registerExternal({
    id: "example-web-plugin",
    name: "示例外部插件（Web）",
    version: "1.0.0",
    activate(api) {
      api.registerCommand("hello", "示例插件命令", () => api.toast("hello"));
    }
  });
})();
```

Web / Android 的「🧩 插件」面板可直接粘贴仓库地址安装，支持：

- `https://github.com/用户/仓库`、`https://gitee.com/用户/仓库`、`https://gitlab.com/用户/仓库`
- 带子目录的链接，如 `https://github.com/用户/仓库/tree/main/plugins/my-plugin`
- 直接填写 `currentlab-plugin.json` / raw 清单地址

安装后的插件代码与元数据会保存在本地 `localStorage`，重启后自动恢复；可在插件面板中移除或重新安装。客户端通过更新服务器的 `/api/plugins/fetch` 代理绕过跨域问题（仅允许常见 Git 托管域名）。第三方插件会在页面上下文中执行，请只安装可信仓库的插件。

## 插件市场

更新服务器提供网页版插件市场、开发者文档与上传接口：

- `GET http://qhq-webside.cc:18765/plugins/` → 网页版插件市场（浏览、搜索、上传插件）
- `GET http://qhq-webside.cc:18765/plugins/developer.html` → 插件开发者 API 文档
- `GET http://qhq-webside.cc:18765/plugins/marketplace.json` → 市场清单 JSON
- `GET http://qhq-webside.cc:18765/plugins/packages/<id>/...` → 服务器托管的已上传插件文件
- `POST http://qhq-webside.cc:18765/api/plugins/upload` → 上传接口，支持 `type: zip`（base64 ZIP）、`type: files`（清单 + 入口 JS）、`type: repo`（Git 仓库元数据）；上传后自动写入 `plugins/packages/<id>/` 并更新 `marketplace.json`
- 条目字段：`id`、`name`、`version`、`description`、`author`、`category`、`repo`、`path`、`branch`、`manifestUrl`、`source`、`features`、`homepage`、`license`、`verified`、`uploadedAt`
- 客户端打开插件管理器时自动加载，点击「安装」即可从服务器托管或 Git 仓库解析并安装；插件面板提供「🌐 插件市场网页 / 上传」与「📘 开发者 API 文档」入口。

## Web API

```js
const pm = window.CurrentLabPlugins;
pm.enable("passive", false);           // 禁用基础元件插件
pm.toggle("presets");                  // 切换预制电路插件
pm.isComponentEnabled("resistor");     // -> false
pm.list();                             // 插件元数据数组
pm.summary();                          // {plugins, enabled, components, commands}
pm.on("simulation:step", payload => {});
pm.emit("my-event", { hello: 1 });

const api = pm.registerExternal({
  id: "my-plugin", name: "我的插件", version: "1.0.0",
  activate(api) {
    api.registerCommand("hello", "示例命令", () => "hello");
    api.registerPreset({ id: "myPreset", name: "我的电路", group: "插件扩展", build(cx, cy) {
      const p = addAt(COMP_TYPE.POWER, cx - 150, cy, { volt: 5 });
      const l = addAt(COMP_TYPE.LAMP, cx + 120, cy, {});
      addAt(COMP_TYPE.GND, cx + 120, cy + 100, {});
      connectPins(p, 0, l, 0);
      connectPins(l, 1, components[components.length - 1], 0);
    }});
  }
});
```

`api` 可用方法：`on/off/emit`、`registerPreset`、`registerCommand`、`registerInstrument`、`getSnapshot`、`getCircuitSummary`、`getCircuitState`、`showReport`、`toast`。

### AI 电路助手插件

`ai-assistant` 内置两个命令：`AI 分析当前电路` 与 `AI 元件清单与状态`。本地分析会检查电源缺失、限流/短路、开关断开、LED 过流/反接、MCU 程序错误、悬空引脚、PWM 与 LED 点阵状态。

接入外部模型（可选）：

```js
window.CurrentLabAIProvider = async function (prompt, circuitState) {
  // circuitState = { components, wires, simTime, pwmActive }
  return "模型返回的分析文本";
};
```

当提供器返回 `Promise` 时，AI 插件会等待结果并在报告弹窗中展示；未提供时使用本地规则引擎。Web/Android 的设置页通过 `window.CurrentLabSettings` 提供 11 种常见 AI 厂商 + 自定义厂商（OpenAI / Anthropic / Gemini 兼容协议），已配置时 AI 插件会优先调用云端模型并自动回退本地规则；Python 版对应命令为 `ai.analyze` / `ai.explain`，并在 `currentlab/settings.py` 中提供同等厂商配置与更新检查能力；C++ 版提供 `ai.analyze` 命令。

## Python API

```python
from currentlab.plugin_api import Plugin

def activate(ctx):
    ctx.register_command("hello", "示例命令", lambda circuit=None: "hello")
    ctx.on("simulation:step", lambda payload: None)
    ctx.register_instrument("my-meter", {"description": "自定义仪器"})
    ctx.register_preset_loader(lambda: [{"id": "p", "name": "我的电路", "group": "插件扩展", "compData": [], "wireData": []}])

PLUGIN = Plugin(id="my-plugin", name="我的插件", version="1.0.0",
                features=["my-feature"], components=[], activate=activate)

def register(manager):
    manager.register_external(PLUGIN)
```

将文件放到仓库根目录 `plugins/` 下，Python 版启动时会自动导入（`register(manager)`）。也可通过 `create_manager().register_external(...)` 动态注册。

## C++ API

```cpp
Plugin p;
p.id = "my-plugin";
p.name = "我的插件";
p.version = "1.0.0";
p.enabled = true;
p.components = {"resistor"};      // 归属元件（用于 component_enabled 检查）
p.features = {"my-feature"};
p.activate = [&pm]() {
  pm.register_command("my.command", "示例命令", [] { return std::string("hello"); }, "my-plugin");
};
pm.register_external(p);
```

`PluginManager` 方法：`register_builtin_catalog`、`register_external`、`enable`、`toggle`、`is_enabled`、`component_enabled`、`enabled_components`、`register_command`、`register_instrument`、`plugins`、`commands`、`instruments`、`enabled_plugin_count`。

## Android 原生桥接

页面中可直接访问：

```js
window.CurrentLabAndroid.getVersion();
window.CurrentLabAndroid.getDeviceInfo();
window.CurrentLabAndroid.getCatalog();
window.CurrentLabAndroid.getPluginSummary();
window.CurrentLabAndroid.toast("hello");
window.CurrentLabAndroid.setFullscreen(true);
```

`assets/android_bridge.js` 会在 `CurrentLabPlugins` 就绪后注册 `android-shell` 插件，提供设备信息、插件目录检测与全屏命令。
