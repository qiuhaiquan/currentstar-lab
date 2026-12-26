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
        },
        getCircuitState() { return manager._circuitState(); },
        showReport(title, text) { manager._showReport(title, text); }
      };
    }

    _circuitState() {
      try {
        const comps = components.map((c, idx) => ({
          index: idx, type: c.type, label: c.label || "", x: c.x, y: c.y,
          pinCount: c.pins ? c.pins.length : 0,
          pinVolt: c.pinVolt ? Array.from(c.pinVolt) : [],
          current: c.current || 0,
          closed: !!c.closed,
          ledOn: !!c.ledOn, lampVoltage: c.lampVoltage || 0,
          motorOn: !!c.motorOn, buzzerOn: !!c.buzzerOn,
          relayOn: !!c.relayOn, regOn: !!c.regOn, servoOn: !!c.servoOn,
          mcuError: c.mcuError || "",
          mcuModes: c.mcuModes ? Array.from(c.mcuModes) : [],
          mcuPwm: c.mcuPwm ? Array.from(c.mcuPwm) : [],
          limited: !!c.limited,
          powerCurrent: c.powerCurrent || 0,
          terminalVolt: c.terminalVolt || 0,
          volt: Number(c.volt != null ? c.volt : (c.opts && c.opts.volt) || 5),
          currentMax: Number(c.currentMax != null ? c.currentMax : (c.opts && c.opts.currentMax) || 0.1),
          opts: c.opts || {}
        }));
        const wdata = wires.map((w, idx) => ({
          index: idx, c1: components.indexOf(w.c1), p1: w.pin1,
          c2: components.indexOf(w.c2), p2: w.pin2,
          current: w.current || 0, avgCurrent: w.avgCurrent || 0, powered: !!w.powered
        }));
        let pwmActive = false;
        try { pwmActive = typeof hasActivePwm === "function" ? hasActivePwm() : false; } catch (_) {}
        return { components: comps, wires: wdata, simTime, pwmActive };
      } catch (err) {
        return { components: [], wires: [], simTime: 0, pwmActive: false, error: String(err) };
      }
    }

    _analyzeCircuit() {
      const state = this._circuitState();
      const comps = state.components || [];
      const wdata = state.wires || [];
      const NAMES = {
        power: "电源", hvpower: "高压电源", gnd: "接地", switch: "开关", pushbutton: "按键",
        lamp: "灯泡", led: "LED", resistor: "电阻", cap: "电容", inductor: "电感",
        diode: "二极管", zener: "稳压管", npn: "NPN", pnp: "PNP", nmos: "NMOS", mcu: "单片机",
        relay: "继电器", reg7805: "LM7805", servo: "舵机", motor: "电机", buzzer: "蜂鸣器",
        ledmatrix: "LED 点阵", and: "与门", or: "或门", not: "非门", xor: "异或门",
        nand: "与非门", nor: "或非门", xnor: "同或门", buf: "缓冲器", dff: "D触发器", jkff: "JK触发器"
      };
      const nm = (c) => NAMES[c.type] || c.type;
      const label = (c) => `${nm(c)}${c.label ? "「" + c.label + "」" : ""}`;
      const issues = [], hints = [], notes = [];
      const powers = comps.filter(c => c.type === "power" || c.type === "hvpower");
      const grounds = comps.filter(c => c.type === "gnd");
      if (!comps.length) return { ok: false, title: "AI 电路分析", report: "画布是空的，先添加电源、开关和灯泡试试吧。", issues: ["电路为空"], hints: ["可以从左侧元件库添加元件，或在预制电路下拉中选择一个示例。"] };
      if (!powers.length) issues.push("未检测到电源，电路没有供电。");
      if (!grounds.length && powers.length) notes.push("未放置接地符号：电源负极已作为 0V 参考；多电源/传感器电路建议添加 GND 统一参考。");
      for (const p of powers) {
        if (p.limited || Math.abs(p.powerCurrent) > p.currentMax * 1.05) {
          issues.push(`${label(p)} 触发限流（${Math.abs(p.powerCurrent).toFixed(2)}A > ${p.currentMax}A），可能存在短路或负载过重。`);
          hints.push("检查电源正负极是否被导线直接短接，或减小并联负载 / 提高电源限流。");
        }
      }
      const connected = new Set();
      for (const w of wdata) {
        if (w.c1 >= 0) connected.add(w.c1 + ":" + w.p1);
        if (w.c2 >= 0) connected.add(w.c2 + ":" + w.p2);
      }
      let floating = 0;
      for (const c of comps) {
        if (["pcb", "magnet", "junction", "gnd"].includes(c.type)) continue;
        for (let i = 0; i < c.pinCount; i++) {
          if (!connected.has(c.index + ":" + i)) floating++;
        }
      }
      if (floating > 0) notes.push(`检测到 ${floating} 个未连接引脚；若电路工作异常，请检查悬空引脚。`);
      const leds = comps.filter(c => c.type === "led");
      for (const led of leds) {
        const dv = (led.pinVolt[0] || 0) - (led.pinVolt[1] || 0);
        if (led.ledOn && led.current > 0.035) {
          issues.push(`${label(led)} 电流 ${(led.current * 1000).toFixed(1)}mA 偏大，可能缺少限流电阻。`);
          hints.push("在 LED 支路中串联 220Ω–1kΩ 限流电阻。");
        } else if (!led.ledOn && dv > 2.2) {
          hints.push(`${label(led)} 两端有 ${dv.toFixed(2)}V 但未点亮，可能反接或缺少限流电阻。`);
        }
      }
      const switches = comps.filter(c => c.type === "switch" || c.type === "pushbutton");
      const openSwitches = switches.filter(c => !c.closed);
      if (openSwitches.length) notes.push(`有 ${openSwitches.length} 个开关处于断开状态。`);
      const mcuErrors = comps.filter(c => c.type === "mcu" && c.mcuError);
      for (const m of mcuErrors) issues.push(`${label(m)} 程序错误：${m.mcuError}`);
      if (state.pwmActive) {
        const pwmInfo = [];
        for (const m of comps.filter(c => c.type === "mcu")) {
          for (let i = 0; i < (m.mcuPwm || []).length; i++) {
            if (m.mcuPwm[i] != null && m.mcuPwm[i] > 0 && m.mcuPwm[i] < 255) pwmInfo.push(`D${i}=${Math.round(m.mcuPwm[i] / 2.55)}%`);
          }
        }
        notes.push(`PWM 实际高频切换中：${pwmInfo.join("、") || "已激活"}`);
      }
      const matrices = comps.filter(c => c.type === "ledmatrix");
      for (const m of matrices) {
        const rows = [0,1,2,3,4,5,6,7].filter(i => (m.pinVolt[i] || 0) > 2.5).length;
        const cols = [8,9,10,11,12,13,14,15].filter(i => (m.pinVolt[i] || 0) <= 2.5).length;
        notes.push(`${label(m)} 当前点亮 ${rows} 行 × ${cols} 列 = ${rows * cols} 像素`);
      }
      const counts = {};
      for (const c of comps) counts[nm(c)] = (counts[nm(c)] || 0) + 1;
      const countText = Object.entries(counts).map(([k, v]) => `${k}×${v}`).join("、");
      const title = issues.length ? "AI 电路分析：发现需要关注的问题" : (hints.length ? "AI 电路分析：可以优化" : "AI 电路分析：电路基本正常");
      const lines = [`元件 ${comps.length} 个 · 导线 ${wdata.length} 条 · 仿真时间 ${state.simTime.toFixed(2)}s`, `元件构成：${countText}`];
      if (issues.length) lines.push("", "发现问题：", ...issues.map(x => "• " + x));
      if (hints.length) lines.push("", "优化建议：", ...hints.map(x => "• " + x));
      if (notes.length) lines.push("", "诊断信息：", ...notes.map(x => "• " + x));
      if (!issues.length && !hints.length) lines.push("", "未发现明显问题。可继续用探针测量、添加到示波器观察波形，或尝试更改电路参数。");
      return { ok: issues.length === 0, title, report: lines.join("\n"), issues, hints, notes };
    }

    _showReport(title, text) {
      let el = document.getElementById("aiReportModal");
      if (!el) {
        el = document.createElement("div");
        el.id = "aiReportModal";
        Object.assign(el.style, {
          position: "fixed", inset: "0", background: "rgba(2,6,14,.72)", zIndex: 10000,
          display: "flex", alignItems: "center", justifyContent: "center", padding: "18px"
        });
        el.innerHTML = `<div class="ai-report-box" style="width:min(760px,96vw);max-height:86vh;overflow:auto;background:#0d1728;border:1px solid #38bdf8;border-radius:14px;padding:16px 18px;color:#e2e8f0;font:13px/1.6 system-ui,sans-serif;box-shadow:0 24px 70px rgba(0,0,0,.65)">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
            <strong id="aiReportTitle" style="color:#7dd3fc;font-size:15px">AI 电路助手</strong>
            <button id="aiReportClose" type="button" style="background:#1e3a5f;color:#e2e8f0;border:1px solid #38bdf8;border-radius:999px;padding:6px 12px;cursor:pointer">关闭</button>
          </div>
          <pre id="aiReportBody" style="white-space:pre-wrap;word-break:break-word;margin:0;font:13px/1.7 system-ui,sans-serif;color:#dbeafe"></pre>
          <div id="aiReportFoot" style="margin-top:12px;color:#8aa2c2;font-size:11.5px"></div>
        </div>`;
        el.addEventListener("click", (e) => { if (e.target === el) el.style.display = "none"; });
        document.body.appendChild(el);
        el.querySelector("#aiReportClose").onclick = () => { el.style.display = "none"; };
      }
      el.style.display = "flex";
      el.querySelector("#aiReportTitle").textContent = title || "AI 电路助手";
      el.querySelector("#aiReportBody").textContent = text || "";
      const aiReady = window.CurrentLabSettings && window.CurrentLabSettings.aiReady ? window.CurrentLabSettings.aiReady() : null;
      el.querySelector("#aiReportFoot").textContent = typeof window.CurrentLabAIProvider === "function"
        ? "外部 AI Provider 已连接 · 可在「⚙ 设置」中切换厂商"
        : (aiReady && aiReady.ready
          ? `云端 AI：${aiReady.reason} · 可在「⚙ 设置」中修改 API Key`
          : `本地规则引擎：${aiReady ? aiReady.reason : "未配置云端 AI"} · 可在「⚙ 设置」中配置 API Key 与常见厂商`);
    }

    _activateAI(plugin) {
      const api = plugin.api || (plugin.api = this._createApi(plugin));
      const runAnalyze = () => {
        const state = this._circuitState();
        if (typeof window.CurrentLabAIProvider === "function") {
          try {
            const result = window.CurrentLabAIProvider("请分析当前电路并给出改进建议", state);
            if (result && typeof result.then === "function") {
              this._showReport("AI 正在分析…", "正在调用外部 AI Provider…");
              return result.then(txt => { this._showReport("AI 电路分析（外部模型）", String(txt || "")); });
            }
            if (result) { this._showReport("AI 电路分析（外部模型）", String(result)); return; }
          } catch (err) { console.warn("[AI provider]", err); }
        }
        const settings = window.CurrentLabSettings;
        const ready = settings && settings.aiReady ? settings.aiReady() : null;
        if (ready && ready.ready && settings.callAI) {
          this._showReport("AI 正在分析…", `正在调用云端 AI：${ready.reason}\n模型响应中，请稍候…`);
          return settings.callAI("请分析当前电路并给出问题、原因和改进建议。", state).then(txt => {
            this._showReport("AI 电路分析（云端模型）", String(txt || "") + "\n\n—— 本地规则引擎补充 ——\n" + this._analyzeCircuit().report);
          }).catch(err => {
            const r = this._analyzeCircuit();
            this._showReport(r.title + "（云端调用失败，已回退本地）", `云端调用失败：${err.message || err}\n\n` + r.report);
          });
        }
        const r = this._analyzeCircuit();
        this._showReport(r.title, r.report);
      };
      api.registerCommand("analyze", "AI 分析当前电路", runAnalyze);
      api.registerCommand("settings", "打开 AI 与更新设置", () => {
        if (window.CurrentLabSettings && window.CurrentLabSettings.open) window.CurrentLabSettings.open("ai");
      });
      api.registerCommand("explain", "AI 元件清单与状态", () => {
        const state = this._circuitState();
        const lines = state.components.map(c => `${c.label || c.type}: ${c.type} · V=${(c.pinVolt[0] || 0).toFixed(2)}V · I=${(c.current * 1000).toFixed(2)}mA`);
        this._showReport("AI 元件清单", lines.join("\n") || "画布为空");
      });
      if (window.CurrentLabSettings && window.CurrentLabSettings.open) {
        // expose quick access from plugin panel as well
        this.bus.emit("ai:settings-ready", { version: window.CurrentLabSettings.version });
      }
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
      if (plugin.id === "ai-assistant" && typeof plugin.activate !== "function") {
        try { this._activateAI(plugin); } catch (err) { console.warn("[plugin] AI activate failed:", err); }
      }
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
      else {
        this._unindexPlugin(plugin);
        for (const [cid, cmd] of [...this.commands]) if (cmd.plugin === id) this.commands.delete(cid);
        plugin.api = null;
        this.bus.emit("plugin:deactivated", { id });
      }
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
