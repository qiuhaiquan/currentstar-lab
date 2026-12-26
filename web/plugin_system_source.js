/* CurrentStar Lab Web Plugin System — injected by scripts/inject_web_plugins.py */
(function () {
  "use strict";
  const CATALOG = __CATALOG_JSON__;
  const STORAGE_KEY = "currentlab_plugins_v2";

  class PluginEventBus {
    constructor() { this.listeners = new Map(); }
    on(event, cb) {
      if (!this.listeners.has(event)) this.listeners.set(event, []);
      this.listeners.get(event).push(cb);
      return () => this.off(event, cb);
    }
    off(event, cb) {
      const arr = this.listeners.get(event);
      if (!arr) return;
      const i = arr.indexOf(cb);
      if (i >= 0) arr.splice(i, 1);
    }
    emit(event, payload) {
      for (const cb of (this.listeners.get(event) || []).slice()) {
        try { cb(payload || {}); } catch (err) { console.warn("[plugin]", event, err); }
      }
    }
  }

  class WebPluginManager {
    constructor(catalog) {
      this.catalog = catalog;
      this.plugins = new Map();
      this.componentOwner = new Map();
      this.knownComponents = new Set();
      this.commands = new Map();
      this.bus = new PluginEventBus();
      this.version = catalog.version || "2.0.0";
      this._loadCatalog();
      this._loadState();
      this._activateEnabled();
      this._injectStyle();
      this._buildLauncher();
      this._applyState();
    }

    _loadCatalog() {
      for (const item of (this.catalog.plugins || [])) {
        const plugin = Object.assign({
          enabled: item.enabledByDefault !== false,
          features: [],
          components: [],
          hooks: [],
          api: null
        }, item);
        this.plugins.set(plugin.id, plugin);
        for (const type of plugin.components) this.knownComponents.add(type);
        if (plugin.enabled) this._indexPlugin(plugin);
      }
    }

    _loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const state = JSON.parse(raw);
        for (const [id, enabled] of Object.entries(state)) {
          if (this.plugins.has(id)) this.plugins.get(id).enabled = !!enabled;
        }
      } catch (_) { /* ignore */ }
      for (const p of this.plugins.values()) {
        if (p.enabled) this._indexPlugin(p); else this._unindexPlugin(p);
      }
    }

    _saveState() {
      try {
        const state = {};
        for (const [id, p] of this.plugins) state[id] = p.enabled;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (_) { /* ignore */ }
    }

    _indexPlugin(plugin) {
      for (const type of plugin.components) this.componentOwner.set(type, plugin.id);
    }

    _unindexPlugin(plugin) {
      for (const [type, owner] of [...this.componentOwner]) {
        if (owner === plugin.id) this.componentOwner.delete(type);
      }
    }

    _createApi(plugin) {
      const manager = this;
      return {
        plugin,
        manager,
        on: (event, cb) => manager.bus.on(event, cb),
        off: (event, cb) => manager.bus.off(event, cb),
        emit: (event, payload) => manager.bus.emit(event, payload),
        registerPreset(def) {
          if (!def || !def.id || typeof def.build !== "function") return false;
          try {
            if (typeof PRESET_BUILDERS !== "undefined" && !PRESET_BUILDERS[def.id]) {
              PRESET_BUILDERS[def.id] = def.build;
              if (typeof addPreset === "function") addPreset(def.id, def.name || def.id, def.group || "插件扩展", def.build);
              else if (typeof PRESET_CATALOG !== "undefined") PRESET_CATALOG.push({ id: def.id, name: def.name || def.id, group: def.group || "插件扩展", build: def.build });
              if (typeof populatePresetSelect === "function") populatePresetSelect();
            }
            return true;
          } catch (err) {
            console.warn("[plugin] registerPreset failed", err);
            return false;
          }
        },
        registerCommand(id, title, fn) {
          manager.commands.set(plugin.id + "." + id, { id: plugin.id + "." + id, title, run: fn, plugin: plugin.id });
          manager._renderPanel();
        },
        registerInstrument(name, info) {
          manager.bus.emit("instrument:registered", { name, info: info || {}, plugin: plugin.id });
        },
        getSnapshot() {
          try { return typeof snapshot === "function" ? snapshot() : null; } catch (_) { return null; }
        },
        toast(text) { manager._toast(String(text)); },
        getCircuitSummary() {
          try { return { components: components.length, wires: wires.length, simTime }; }
          catch (_) { return { components: 0, wires: 0, simTime: 0 }; }
        }
      };
    }

    _activateEnabled() {
      for (const plugin of this.plugins.values()) {
        if (plugin.enabled) this._activate(plugin);
      }
      this.bus.emit("plugins:ready", { count: this.plugins.size });
      if (window.CurrentLabAndroid && typeof window.CurrentLabAndroid.onPluginsReady === "function") {
        try { window.CurrentLabAndroid.onPluginsReady(this.enabledPlugins().length, this.plugins.size); } catch (_) {}
      }
    }

    _activate(plugin) {
      if (plugin.api) return;
      plugin.api = this._createApi(plugin);
      if (typeof plugin.activate === "function") {
        try { plugin.activate(plugin.api); } catch (err) { console.warn("[plugin] activate failed:", plugin.id, err); }
      }
      this.bus.emit("plugin:activated", { id: plugin.id });
    }

    enable(id, enabled) {
      const plugin = this.plugins.get(id);
      if (!plugin) return false;
      if (plugin.enabled === enabled) return true;
      if (enabled) { this._indexPlugin(plugin); this._activate(plugin); }
      else { this._unindexPlugin(plugin); this.bus.emit("plugin:deactivated", { id }); }
      plugin.enabled = enabled;
      this._saveState();
      this._applyState();
      this._renderPanel();
      this.bus.emit("plugin:toggled", { id, enabled });
      return true;
    }

    toggle(id) {
      const p = this.plugins.get(id);
      return p ? this.enable(id, !p.enabled) : false;
    }

    isEnabled(id) { const p = this.plugins.get(id); return !!(p && p.enabled); }
    isComponentEnabled(type) {
      if (!type) return true;
      const owner = this.componentOwner.get(type);
      if (!owner) return !this.knownComponents.has(type); // disabled built-in vs unknown extension type
      const p = this.plugins.get(owner);
      return !!(p && p.enabled);
    }
    isFeatureEnabled(feature) {
      for (const p of this.plugins.values()) if (p.enabled && (p.features || []).includes(feature)) return true;
      return false;
    }
    enabledPlugins() { return [...this.plugins.values()].filter(p => p.enabled); }
    enabledComponents() {
      const out = [];
      for (const [type, owner] of this.componentOwner) if (this.isEnabled(owner)) out.push(type);
      return out;
    }
    registerExternal(def) {
      if (!def || !def.id) throw new Error("plugin.id is required");
      const plugin = Object.assign({ version: "1.0.0", category: "extension", description: "", enabled: true, features: [], components: [] }, def);
      this.plugins.set(plugin.id, plugin);
      this._indexPlugin(plugin);
      this._activate(plugin);
      this._saveState();
      this._applyState();
      this._renderPanel();
      this.bus.emit("plugin:registered", { id: plugin.id });
      return plugin.api;
    }
    list() {
      return [...this.plugins.values()].map(p => ({
        id: p.id, name: p.name, version: p.version, category: p.category,
        description: p.description, enabled: p.enabled, components: p.components,
        features: p.features
      }));
    }
    summary() {
      return { plugins: this.plugins.size, enabled: this.enabledPlugins().length, components: this.enabledComponents().length, commands: this.commands.size };
    }
    on(event, cb) { return this.bus.on(event, cb); }
    emit(event, payload) { this.bus.emit(event, payload); }

    _applyState() {
      try { if (typeof applyPaletteFilter === "function") applyPaletteFilter(); } catch (_) {}
      const sel = document.getElementById("builtinCircuit");
      if (sel) {
        sel.disabled = !this.isFeatureEnabled("presets");
        sel.title = sel.disabled ? "presets 插件已禁用" : "";
      }
      const mcuButton = document.getElementById("btnMcuEditor");
      this.bus.emit("plugins:state", this.summary());
    }

    _toast(text) {
      let el = document.getElementById("pluginToast");
      if (!el) {
        el = document.createElement("div");
        el.id = "pluginToast";
        Object.assign(el.style, {
          position: "fixed", left: "50%", bottom: "26px", transform: "translateX(-50%)",
          background: "#0f2238", color: "#e2e8f0", border: "1px solid #38bdf8", borderRadius: "8px",
          padding: "9px 16px", font: "13px system-ui, sans-serif", zIndex: 99999, boxShadow: "0 8px 28px rgba(0,0,0,.45)",
          opacity: "0", transition: "opacity .2s", pointerEvents: "none", maxWidth: "80vw"
        });
        document.body.appendChild(el);
      }
      el.textContent = text;
      el.style.opacity = "1";
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { el.style.opacity = "0"; }, 2400);
    }

    _injectStyle() {
      if (document.getElementById("pluginSystemStyle")) return;
      const style = document.createElement("style");
      style.id = "pluginSystemStyle";
      style.textContent = `
      #pluginFab{position:fixed;right:16px;bottom:16px;z-index:9000;background:#16233c;color:#e2e8f0;border:1px solid #38bdf8;border-radius:999px;padding:10px 16px;font:13px system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.45)}
      #pluginFab:hover{background:#1e3a5f}
      #pluginPanel{position:fixed;inset:0;background:rgba(2,6,14,.72);z-index:9500;display:none;align-items:center;justify-content:center;padding:20px}
      #pluginPanel.open{display:flex}
      .pl-box{width:min(860px,96vw);max-height:88vh;overflow:auto;background:#0d1728;border:1px solid #2b4768;border-radius:14px;color:#e2e8f0;font:13px system-ui,sans-serif;box-shadow:0 24px 70px rgba(0,0,0,.65)}
      .pl-head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #223a58;position:sticky;top:0;background:#0d1728;z-index:2}
      .pl-head h3{margin:0;font-size:15px;color:#7dd3fc}
      .pl-close{background:#1e3a5f;color:#e2e8f0;border:0;border-radius:7px;padding:6px 12px;cursor:pointer}
      .pl-summary{padding:10px 18px;color:#8aa2c2;font-size:12px}
      .pl-item{display:grid;grid-template-columns:26px 1fr auto;gap:10px;padding:12px 18px;border-top:1px solid #182b43;align-items:start}
      .pl-item input{margin-top:3px}
      .pl-name{font-weight:600;color:#e2e8f0}
      .pl-id{color:#7dd3fc;font-size:11px;margin-left:6px}
      .pl-desc{color:#8aa2c2;font-size:12px;margin-top:4px;line-height:1.45}
      .pl-meta{color:#64748b;font-size:11px;text-align:right;white-space:nowrap}
      .pl-cmds{padding:10px 18px 16px;border-top:1px solid #223a58;display:flex;flex-wrap:wrap;gap:8px}
      .pl-cmd{background:#16233c;color:#e2e8f0;border:1px solid #345273;border-radius:7px;padding:7px 12px;cursor:pointer}
      .pl-cmd:hover{background:#1e3a5f}
      `;
      document.head.appendChild(style);
    }

    _buildLauncher() {
      if (document.getElementById("pluginFab")) return;
      const fab = document.createElement("button");
      fab.id = "pluginFab";
      fab.type = "button";
      fab.textContent = "🧩 插件";
      fab.onclick = () => this._openPanel();
      document.body.appendChild(fab);
      const panel = document.createElement("div");
      panel.id = "pluginPanel";
      panel.innerHTML = `<div class="pl-box"><div class="pl-head"><h3>插件管理器 · 所有功能均由插件提供</h3><button class="pl-close" type="button">关闭</button></div><div id="pluginPanelBody"></div></div>`;
      panel.addEventListener("click", (e) => { if (e.target === panel) this._closePanel(); });
      panel.querySelector(".pl-close").onclick = () => this._closePanel();
      document.body.appendChild(panel);
      this._panel = panel;
      this._renderPanel();
    }
    _openPanel() {
      if (!this._panel) this._buildLauncher();
      this._renderPanel();
      this._panel.classList.add("open");
    }
    _closePanel() { if (this._panel) this._panel.classList.remove("open"); }
    _renderPanel() {
      const body = document.getElementById("pluginPanelBody");
      if (!body) return;
      const s = this.summary();
      body.innerHTML = `<div class="pl-summary">插件 ${s.enabled}/${s.plugins} 已启用 · 可用元件 ${s.components} · 扩展命令 ${s.commands}</div>` +
        [...this.plugins.values()].map(p => `<div class="pl-item">
          <input type="checkbox" data-plugin-toggle="${p.id}" ${p.enabled ? "checked" : ""}>
          <div><div class="pl-name">${p.name}<span class="pl-id">${p.id} · v${p.version}</span></div>
          <div class="pl-desc">${p.description || ""}</div></div>
          <div class="pl-meta">${(p.components || []).length} 元件<br>${(p.features || []).join(" · ")}</div>
        </div>`).join("") +
        (this.commands.size ? `<div class="pl-cmds">${[...this.commands.values()].map(c => `<button class="pl-cmd" type="button" data-plugin-cmd="${c.id}">${c.title}</button>`).join("")}</div>` : "");
      for (const cb of body.querySelectorAll("[data-plugin-toggle]")) {
        cb.onchange = () => this.enable(cb.dataset.pluginToggle, cb.checked);
      }
      for (const btn of body.querySelectorAll("[data-plugin-cmd]")) {
        btn.onclick = () => {
          const c = this.commands.get(btn.dataset.pluginCmd);
          if (!c) return;
          try {
            const r = c.run(this);
            if (r !== undefined) this._toast(String(r));
          } catch (err) { this._toast("命令错误: " + (err.message || err)); }
        };
      }
    }
  }

  const manager = new WebPluginManager(CATALOG);
  window.CurrentLabPlugins = manager;
  window.CurrentLabPluginSystem = {
    version: manager.version,
    registerExternal: (def) => manager.registerExternal(def),
    list: () => manager.list(),
    summary: () => manager.summary()
  };
  document.dispatchEvent(new CustomEvent("currentlab-plugins-ready", { detail: manager.summary() }));
})();
