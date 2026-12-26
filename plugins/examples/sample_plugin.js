/*
 * Example external Web plugin for CurrentStar Lab.
 * Load this file AFTER the page (e.g. append <script src="../plugins/examples/sample_plugin.js"></script>).
 * For file:// teaching setups, paste its content into a <script> block at the end of web/index.html.
 */
(function () {
  if (!window.CurrentLabPlugins) {
    console.warn("CurrentLabPlugins is not ready");
    return;
  }
  window.CurrentLabPlugins.registerExternal({
    id: "example-web-plugin",
    name: "示例外部插件（Web）",
    version: "1.0.0",
    category: "extension",
    description: "演示外部插件注册扩展预设与命令。",
    features: ["example"],
    components: [],
    activate(api) {
      api.registerCommand("hello", "示例插件命令", function () {
        const s = api.getCircuitSummary();
        const msg = "插件命令运行中：元件 " + s.components + " · 导线 " + s.wires;
        api.toast(msg);
        return msg;
      });

      api.registerPreset({
        id: "pluginLampDemo",
        name: "插件扩展：电源 + 开关 + 灯泡",
        group: "插件扩展",
        build(cx, cy) {
          const p = addAt(COMP_TYPE.POWER, cx - 220, cy, { label: "电源", volt: 5, currentMax: 0.5 });
          const sw = addAt(COMP_TYPE.SWITCH, cx - 20, cy, { label: "开关" });
          sw.closed = true;
          const lamp = addAt(COMP_TYPE.LAMP, cx + 180, cy, { label: "插件灯泡" });
          addAt(COMP_TYPE.GND, cx + 180, cy + 120, { label: "GND" });
          connectPins(p, 0, sw, 0);
          connectPins(sw, 1, lamp, 0);
          connectPins(lamp, 1, components[components.length - 1], 0);
        }
      });

      api.on("simulation:step", function (payload) {
        // 可在此读取 api.getCircuitSummary() / api.getSnapshot()
      });
    }
  });
})();
