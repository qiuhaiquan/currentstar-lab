# CurrentStar Lab · Web 版

`web/index.html` 是完整功能的单文件 Web 版，与根目录 `电流星实验室.html` 同步。
`plugin_system_source.js` 是插件系统源码，由 `scripts/inject_web_plugins.py` 内联注入到页面末尾（所以单文件仍可离线双击运行）。

## 更新

```bash
python3 scripts/inject_web_plugins.py
```

## 插件系统

- 右下角「🧩 插件」按钮打开插件管理器。
- `window.CurrentLabPlugins`：`enable/toggle/isComponentEnabled/isFeatureEnabled/list/summary/registerExternal/on/emit`。
- 外部插件示例：`plugins/examples/sample_plugin.js`。
- 禁用 `passive` 等元件插件后，左侧元件库对应按钮会立即隐藏；禁用 `presets` 会禁用预制电路选择。
