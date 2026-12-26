/* CurrentStar Lab Settings & Update Center — injected by scripts/inject_web_plugins.py */
(function () {
  "use strict";
  const APP_VERSION = __APP_VERSION__;
  const DEFAULT_UPDATE_SERVER = __DEFAULT_UPDATE_SERVER__;
  const STORAGE_KEY = "currentlab_settings_v1";
  const ACTIVE_WEB_KEY = "currentlab_active_web_version";

  const PROVIDERS = {
    local: { name: "本地规则引擎（无需 Key）", protocol: "local", baseUrl: "", model: "", needsKey: false },
    openai: { name: "OpenAI", protocol: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", needsKey: true },
    deepseek: { name: "DeepSeek", protocol: "openai", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", needsKey: true },
    qwen: { name: "通义千问 / DashScope", protocol: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", needsKey: true },
    moonshot: { name: "Moonshot / Kimi", protocol: "openai", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", needsKey: true },
    zhipu: { name: "智谱 GLM", protocol: "openai", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash", needsKey: true },
    openrouter: { name: "OpenRouter", protocol: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", needsKey: true },
    anthropic: { name: "Anthropic Claude", protocol: "anthropic", baseUrl: "https://api.anthropic.com/v1", model: "claude-3-5-haiku-latest", needsKey: true },
    gemini: { name: "Google Gemini", protocol: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-1.5-flash", needsKey: true },
    ollama: { name: "Ollama 本地模型", protocol: "openai", baseUrl: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b", needsKey: false },
    custom: { name: "自定义厂商（OpenAI / Anthropic / Gemini 兼容）", protocol: "openai", baseUrl: "", model: "", needsKey: false }
  };

  function defaultSettings() {
    return {
      ai: {
        provider: "local",
        protocol: "openai",
        apiKey: "",
        baseUrl: "",
        model: "",
        temperature: 0.3,
        enabled: true
      },
      update: {
        serverUrl: DEFAULT_UPDATE_SERVER,
        autoCheck: true
      }
    };
  }

  function mergeDeep(base, patch) {
    const out = Object.assign({}, base);
    for (const [k, v] of Object.entries(patch || {})) {
      if (v && typeof v === "object" && !Array.isArray(v) && base[k] && typeof base[k] === "object") {
        out[k] = mergeDeep(base[k], v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  function toast(text) {
    try {
      if (window.CurrentLabPlugins && window.CurrentLabPlugins._toast) {
        window.CurrentLabPlugins._toast(String(text));
        return;
      }
    } catch (_) {}
    let el = document.getElementById("settingsToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "settingsToast";
      Object.assign(el.style, {
        position: "fixed", left: "50%", bottom: "24px", transform: "translateX(-50%)",
        background: "#0f2238", color: "#e2e8f0", border: "1px solid #38bdf8", borderRadius: "8px",
        padding: "9px 15px", font: "13px system-ui, sans-serif", zIndex: 10001,
        boxShadow: "0 8px 28px rgba(0,0,0,.45)", opacity: "0", transition: "opacity .2s",
        pointerEvents: "none", maxWidth: "82vw"
      });
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = "1";
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.style.opacity = "0"; }, 2400);
  }

  class SettingsStore {
    constructor() {
      this.data = this._load();
    }
    _load() {
      const base = defaultSettings();
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return mergeDeep(base, JSON.parse(raw));
      } catch (_) {}
      return base;
    }
    get() { return mergeDeep(defaultSettings(), this.data); }
    save(patch) {
      this.data = mergeDeep(this.get(), patch || {});
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data)); } catch (_) {}
      document.dispatchEvent(new CustomEvent("currentlab-settings-changed", { detail: this.get() }));
      return this.get();
    }
    getAI() { return this.get().ai; }
    getUpdate() { return this.get().update; }
    providerInfo(id) { return PROVIDERS[id] || PROVIDERS.custom; }
    setProvider(providerId, keepCustom) {
      const info = this.providerInfo(providerId);
      const patch = { provider: providerId, protocol: info.protocol };
      if (!keepCustom || providerId !== "custom") {
        patch.baseUrl = info.baseUrl;
        patch.model = info.model;
      }
      if (providerId === "custom" && keepCustom) {
        // keep existing custom endpoint fields
        const cur = this.getAI();
        patch.baseUrl = cur.baseUrl || "";
        patch.model = cur.model || "";
      }
      return this.save({ ai: patch });
    }
    aiReady() {
      const ai = this.getAI();
      if (!ai.enabled || ai.provider === "local") return { ready: false, reason: "当前使用本地规则引擎" };
      const info = this.providerInfo(ai.provider);
      if (!ai.baseUrl || !ai.model) return { ready: false, reason: "请填写 API 地址与模型名称" };
      if ((ai.provider !== "custom" && info.needsKey && !ai.apiKey) && ai.provider !== "ollama") {
        return { ready: false, reason: "请填写 API Key" };
      }
      if (ai.provider === "custom" && info.needsKey && !ai.apiKey && info.protocol !== "openai") {
        return { ready: false, reason: "请填写 API Key" };
      }
      return { ready: true, reason: `已配置 ${info.name}` };
    }
    summarizeState(state) {
      if (!state) return "无电路数据";
      const comps = state.components || [];
      const wires = state.wires || [];
      const lines = [`元件 ${comps.length} 个，导线 ${wires.length} 条，仿真时间 ${(state.simTime || 0).toFixed(2)}s`];
      if (state.pwmActive) lines.push("PWM 高频切换中");
      const counts = {};
      for (const c of comps) counts[c.type] = (counts[c.type] || 0) + 1;
      lines.push("元件构成：" + Object.entries(counts).map(([k, v]) => `${k}×${v}`).join("、"));
      lines.push("元件状态：");
      for (const c of comps.slice(0, 80)) {
        const v = (c.pinVolt && c.pinVolt.length) ? c.pinVolt[0] : 0;
        lines.push(`- ${c.label || c.type} [${c.type}] V=${Number(v).toFixed(2)}V I=${(c.current * 1000).toFixed(2)}mA` +
          (c.mcuError ? ` ERROR=${c.mcuError}` : "") +
          (c.type === "mcu" && c.mcuPwm ? ` PWM=${c.mcuPwm.map((d, i) => d >= 0 ? `D${i}:${d}` : "").filter(Boolean).join(",")}` : ""));
      }
      return lines.join("\n");
    }
    async callAI(prompt, state) {
      const ai = this.getAI();
      if (!ai.enabled) throw new Error("AI 已禁用");
      if (ai.provider === "local") throw new Error("当前为本地规则引擎，未配置云端 AI");
      const info = this.providerInfo(ai.provider);
      const protocol = ai.provider === "custom" ? (ai.protocol || info.protocol || "openai") : (info.protocol || "openai");
      const baseUrl = String(ai.baseUrl || "").replace(/\/+$/, "");
      const model = String(ai.model || "").trim();
      if (!baseUrl || !model) throw new Error("请先在设置页填写 API 地址与模型名称");
      const apiKey = String(ai.apiKey || "").trim();
      if (info.needsKey && !apiKey && ai.provider !== "ollama") throw new Error("请先在设置页填写 API Key");
      const systemPrompt = "你是电流星实验室（CurrentStar Lab）的电子电路教学助手。请使用中文、准确简洁地分析电路，给出检查步骤、原因与改进建议，不要编造测量数据。";
      const context = this.summarizeState(state);
      const userPrompt = `${prompt}\n\n当前电路状态：\n${context}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      try {
        if (protocol === "openai") {
          const endpoint = /\/chat\/completions$/.test(baseUrl) ? baseUrl : `${baseUrl}/chat/completions`;
          const headers = { "Content-Type": "application/json" };
          if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;
          const res = await fetch(endpoint, {
            method: "POST", signal: controller.signal, headers,
            body: JSON.stringify({
              model, temperature: Number(ai.temperature) || 0.3,
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: userPrompt }
              ],
              max_tokens: 1200
            })
          });
          const text = await res.text();
          if (!res.ok) throw new Error(`API 错误 ${res.status}: ${text.slice(0, 300)}`);
          let data; try { data = JSON.parse(text); } catch (_) { throw new Error("API 返回不是 JSON"); }
          const out = data.choices && data.choices[0] && (data.choices[0].message ? data.choices[0].message.content : data.choices[0].text);
          if (!out) throw new Error("API 返回中没有文本内容");
          return String(out).trim();
        }
        if (protocol === "anthropic") {
          const endpoint = /\/messages$/.test(baseUrl) ? baseUrl : `${baseUrl}/messages`;
          const res = await fetch(endpoint, {
            method: "POST", signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              "x-api-key": apiKey,
              "anthropic-version": "2023-06-01",
              "anthropic-dangerous-direct-browser-access": "true"
            },
            body: JSON.stringify({
              model, max_tokens: 1200, temperature: Number(ai.temperature) || 0.3,
              system: systemPrompt,
              messages: [{ role: "user", content: userPrompt }]
            })
          });
          const text = await res.text();
          if (!res.ok) throw new Error(`API 错误 ${res.status}: ${text.slice(0, 300)}`);
          const data = JSON.parse(text);
          const out = (data.content || []).map(x => x.text || "").join("\n");
          if (!out) throw new Error("API 返回中没有文本内容");
          return out.trim();
        }
        if (protocol === "gemini") {
          const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const res = await fetch(endpoint, {
            method: "POST", signal: controller.signal,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              generationConfig: { temperature: Number(ai.temperature) || 0.3, maxOutputTokens: 1200 }
            })
          });
          const text = await res.text();
          if (!res.ok) throw new Error(`API 错误 ${res.status}: ${text.slice(0, 300)}`);
          const data = JSON.parse(text);
          const out = (((data.candidates || [])[0] || {}).content || {}).parts;
          if (!out || !out.length) throw new Error("API 返回中没有文本内容");
          return out.map(p => p.text || "").join("\n").trim();
        }
        throw new Error(`不支持的接口协议: ${protocol}`);
      } catch (err) {
        if (err && err.name === "AbortError") throw new Error("请求超时（45 秒）");
        const msg = err && err.message ? err.message : String(err);
        if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
          throw new Error("网络请求失败：请检查 API 地址、网络，或该厂商是否允许浏览器跨域请求（CORS）。");
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    }
  }

  const store = new SettingsStore();

  class Updater {
    constructor() {
      this.manifest = null;
      this.lastChecked = 0;
      this.error = "";
      this.checking = false;
    }
    serverUrl() {
      return String(store.getUpdate().serverUrl || DEFAULT_UPDATE_SERVER).replace(/\/+$/, "");
    }
    absoluteUrl(path) {
      if (!path) return "";
      if (/^https?:\/\//i.test(path)) return path;
      return `${this.serverUrl()}/${String(path).replace(/^\/+/, "")}`;
    }
    versionValue(v) {
      return String(v || "0").split(/[.-]/).map(x => parseInt(x, 10) || 0);
    }
    compare(a, b) {
      const av = this.versionValue(a), bv = this.versionValue(b);
      for (let i = 0; i < Math.max(av.length, bv.length); i++) {
        const x = av[i] || 0, y = bv[i] || 0;
        if (x !== y) return x > y ? 1 : -1;
      }
      return 0;
    }
    activeVersion() {
      try {
        if (window.CurrentLabAndroid && typeof window.CurrentLabAndroid.getActiveWebVersion === "function") {
          const v = window.CurrentLabAndroid.getActiveWebVersion();
          if (v) return v;
        }
      } catch (_) {}
      try { return sessionStorage.getItem(ACTIVE_WEB_KEY) || APP_VERSION; } catch (_) { return APP_VERSION; }
    }
    async fetchManifest(force) {
      if (this.manifest && !force) return this.manifest;
      this.checking = true;
      this.error = "";
      try {
        const res = await fetch(`${this.serverUrl()}/manifest.json?ts=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data || !Array.isArray(data.versions)) throw new Error("manifest.json 格式无效");
        this.manifest = data;
        this.lastChecked = Date.now();
        return data;
      } catch (err) {
        this.error = err && err.message ? err.message : String(err);
        throw err;
      } finally {
        this.checking = false;
      }
    }
    latest() {
      if (!this.manifest) return null;
      if (this.manifest.latest) {
        const v = this.manifest.versions.find(x => x.version === this.manifest.latest);
        if (v) return v;
      }
      return this.manifest.versions.slice().sort((a, b) => this.compare(b.version, a.version))[0] || null;
    }
    hasUpdate() {
      const l = this.latest();
      return !!(l && this.compare(l.version, this.activeVersion()) > 0);
    }
    async check(force) {
      const data = await this.fetchManifest(!!force);
      const latest = this.latest();
      return { manifest: data, latest, active: this.activeVersion(), hasUpdate: this.hasUpdate() };
    }
    async applyWebVersion(version) {
      const manifest = await this.fetchManifest();
      const info = manifest.versions.find(v => v.version === version);
      if (!info) throw new Error(`未找到版本 ${version}`);
      const plat = info.platforms && info.platforms.web;
      if (!plat || !plat.url) throw new Error("该版本没有 Web 应用包");
      const url = this.absoluteUrl(plat.url);
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}`);
      const html = await res.text();
      if (!html || html.length < 1000 || !/<html/i.test(html)) throw new Error("下载的版本文件不是有效页面");
      if (window.CurrentLabAndroid && typeof window.CurrentLabAndroid.applyWebBundle === "function") {
        const ok = window.CurrentLabAndroid.applyWebBundle(version, html);
        if (!ok) throw new Error("Android 保存版本失败");
        return { applied: true, version, native: true };
      }
      try { sessionStorage.setItem(ACTIVE_WEB_KEY, version); } catch (_) {}
      document.open();
      document.write(html);
      document.close();
      return { applied: true, version, native: false };
    }
    restoreBuiltin() {
      if (window.CurrentLabAndroid && typeof window.CurrentLabAndroid.clearWebBundle === "function") {
        window.CurrentLabAndroid.clearWebBundle();
        return true;
      }
      try { sessionStorage.removeItem(ACTIVE_WEB_KEY); } catch (_) {}
      location.reload();
      return true;
    }
  }

  const updater = new Updater();

  /* ============================ 设置页 UI ============================ */
  const STYLE_ID = "currentlab-settings-style";
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
    #btnSettings{position:relative}
    #btnSettings.hasUpdate::after{content:"";position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:#fbbf24;box-shadow:0 0 8px #fbbf24}
    #currentlabSettingsModal{position:fixed;inset:0;z-index:11000;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,14,.74)}
    #currentlabSettingsModal.open{display:flex}
    .cl-set-box{width:min(860px,96vw);max-height:90vh;overflow:auto;background:#0d1728;border:1px solid #2d4c70;border-radius:14px;color:#e2e8f0;font:13px/1.55 system-ui,sans-serif;box-shadow:0 24px 76px rgba(0,0,0,.7)}
    .cl-set-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px;border-bottom:1px solid #223a58;position:sticky;top:0;background:#0d1728;z-index:3}
    .cl-set-head h3{margin:0;font-size:15px;color:#7dd3fc}
    .cl-set-close{background:#1e3a5f;border:1px solid #38bdf8;color:#e2e8f0;border-radius:999px;padding:6px 12px;cursor:pointer}
    .cl-set-tabs{display:flex;gap:6px;padding:10px 18px 0;border-bottom:1px solid #1c314c;position:sticky;top:49px;background:#0d1728;z-index:2}
    .cl-set-tab{background:#122039;border:1px solid #29415f;color:#bfd4ee;border-radius:8px 8px 0 0;padding:8px 14px;cursor:pointer;font-size:12.5px}
    .cl-set-tab.active{background:#1e3a5f;border-color:#38bdf8;color:#e0f2fe}
    .cl-set-pane{display:none;padding:16px 18px 18px}
    .cl-set-pane.active{display:block}
    .cl-field{display:flex;flex-direction:column;gap:5px;margin-bottom:11px;color:#9fb4cf;font-size:12px}
    .cl-field input,.cl-field select{width:100%;background:#0b1626;border:1px solid #29415f;border-radius:7px;color:#e0f2fe;padding:8px 10px;font:inherit;outline:none}
    .cl-field input:focus,.cl-field select:focus{border-color:#38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,.18)}
    .cl-field small{color:#7f93ad;font-size:11px;line-height:1.5}
    .cl-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .cl-actions{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 4px}
    .cl-btn{background:#1e3a5f;border:1px solid #345273;color:#e2e8f0;border-radius:8px;padding:8px 13px;cursor:pointer;font-size:12.5px}
    .cl-btn:hover{background:#244b76}
    .cl-btn.primary{background:#1d4ed8;border-color:#2563eb;color:#fff}
    .cl-btn.danger{background:#3b1418;border-color:#7f1d1d;color:#fca5a5}
    .cl-btn:disabled{opacity:.55;cursor:not-allowed}
    .cl-status{font-size:12px;color:#8aa2c2;background:#0a1424;border:1px solid #1d334f;border-radius:8px;padding:8px 10px;white-space:pre-wrap;word-break:break-word;min-height:20px}
    .cl-status.ok{color:#86efac;border-color:#166534}
    .cl-status.err{color:#fca5a5;border-color:#7f1d1d}
    .cl-ver{border:1px solid #243f5f;border-radius:10px;padding:10px 12px;margin-bottom:8px;background:#101e33}
    .cl-ver.active{border-color:#38bdf8;background:#10243c}
    .cl-ver-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
    .cl-ver-title{font-weight:700;color:#e0f2fe}
    .cl-ver-tag{font-size:11px;color:#7dd3fc;border:1px solid #2b587e;border-radius:999px;padding:1px 8px;margin-left:6px}
    .cl-ver-notes{color:#8aa2c2;font-size:12px;margin:6px 0;white-space:pre-wrap}
    .cl-ver-platforms{color:#64748b;font-size:11px;display:flex;gap:8px;flex-wrap:wrap;margin-top:4px}
    .cl-ver-actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
    .cl-kv{display:flex;justify-content:space-between;gap:10px;color:#94a3b8;font-size:12px;margin:4px 0}
    .cl-kv strong{color:#e2e8f0}
    @media (max-width:620px){.cl-row{grid-template-columns:1fr}.cl-set-tabs{top:48px}.cl-set-box{max-height:94vh}}
    `;
    document.head.appendChild(style);
  }

  function providerOptionsHtml(selected) {
    return Object.entries(PROVIDERS).map(([id, p]) =>
      `<option value="${id}" ${id === selected ? "selected" : ""}>${p.name}</option>`
    ).join("");
  }

  function buildModal() {
    if (document.getElementById("currentlabSettingsModal")) return;
    injectStyle();
    const modal = document.createElement("div");
    modal.id = "currentlabSettingsModal";
    modal.innerHTML = `<div class="cl-set-box">
      <div class="cl-set-head"><h3>⚙ 设置 · AI 与版本更新</h3><button class="cl-set-close" id="clSetClose" type="button">关闭</button></div>
      <div class="cl-set-tabs">
        <button class="cl-set-tab active" data-cl-tab="ai" type="button">AI 设置</button>
        <button class="cl-set-tab" data-cl-tab="update" type="button">更新与版本</button>
      </div>
      <div class="cl-set-pane active" id="clPaneAi">
        <div class="cl-field">AI 引擎提供商
          <select id="clProvider">${providerOptionsHtml(store.getAI().provider)}</select>
          <small id="clProviderHint"></small>
        </div>
        <div class="cl-row">
          <div class="cl-field">API Key
            <div style="display:flex;gap:6px"><input id="clApiKey" type="password" autocomplete="off" placeholder="sk-... / API Key"><button id="clShowKey" class="cl-btn" type="button">显示</button></div>
            <small>仅保存在本机浏览器/WebView 本地存储，不会上传到更新服务器。</small>
          </div>
          <div class="cl-field">接口协议
            <select id="clProtocol">
              <option value="openai">OpenAI 兼容 /chat/completions</option>
              <option value="anthropic">Anthropic /messages</option>
              <option value="gemini">Google Gemini generateContent</option>
            </select>
          </div>
        </div>
        <div class="cl-row">
          <div class="cl-field">API 地址（Base URL）<input id="clBaseUrl" type="text" placeholder="https://api.openai.com/v1"></div>
          <div class="cl-field">模型名称<input id="clModel" type="text" placeholder="gpt-4o-mini"></div>
        </div>
        <div class="cl-row">
          <div class="cl-field">Temperature（0–1）<input id="clTemp" type="number" min="0" max="1" step="0.1" value="0.3"></div>
          <div class="cl-field">说明<small>常见厂商已内置地址与模型；自定义厂商可任选 OpenAI / Anthropic / Gemini 兼容协议。</small></div>
        </div>
        <div class="cl-actions">
          <button class="cl-btn primary" id="clSaveAi" type="button">保存 AI 设置</button>
          <button class="cl-btn" id="clTestAi" type="button">测试连接</button>
          <button class="cl-btn danger" id="clClearKey" type="button">清除 API Key</button>
        </div>
        <div class="cl-status" id="clAiStatus">加载中…</div>
      </div>
      <div class="cl-set-pane" id="clPaneUpdate">
        <div class="cl-field">更新服务器地址
          <input id="clUpdateServer" type="text" placeholder="http://qhq-webside.cc:18765">
          <small>程序启动时会自动读取该服务器上的 manifest.json 检查新版本。</small>
        </div>
        <div class="cl-field" style="flex-direction:row;align-items:center;gap:8px">
          <input id="clAutoCheck" type="checkbox" style="width:auto"> <span>启动时自动检查更新</span>
        </div>
        <div class="cl-actions">
          <button class="cl-btn primary" id="clSaveUpdate" type="button">保存并检查</button>
          <button class="cl-btn" id="clCheckUpdate" type="button">立即检查更新</button>
          <button class="cl-btn danger" id="clRestoreBuiltin" type="button">恢复内置版本</button>
        </div>
        <div class="cl-kv"><span>当前版本</span><strong id="clCurrentVersion">${APP_VERSION}</strong></div>
        <div class="cl-kv"><span>最新版本</span><strong id="clLatestVersion">未检查</strong></div>
        <div class="cl-status" id="clUpdateStatus">尚未检查更新</div>
        <div id="clVersionList" style="margin-top:12px"></div>
      </div>
    </div>`;
    document.body.appendChild(modal);
    bindModalEvents(modal);
  }

  function setStatus(id, text, kind) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = "cl-status" + (kind ? " " + kind : "");
  }

  function fillAiForm() {
    const ai = store.getAI();
    const provider = PROVIDERS[ai.provider] ? ai.provider : "custom";
    const $id = (x) => document.getElementById(x);
    $id("clProvider").value = provider;
    $id("clApiKey").value = ai.apiKey || "";
    $id("clProtocol").value = ai.protocol || store.providerInfo(provider).protocol || "openai";
    $id("clBaseUrl").value = ai.baseUrl || store.providerInfo(provider).baseUrl || "";
    $id("clModel").value = ai.model || store.providerInfo(provider).model || "";
    $id("clTemp").value = ai.temperature != null ? ai.temperature : 0.3;
    $id("clProviderHint").textContent = provider === "custom"
      ? "自定义厂商：填写兼容 OpenAI / Anthropic / Gemini 的 Base URL、模型名与 Protocol。"
      : (provider === "local" ? "无需 API Key，使用内置本地规则分析（离线可用）。" : (provider === "ollama" ? "本地 Ollama 服务，无需 API Key，默认地址 http://127.0.0.1:11434/v1。" : "支持常见 AI 厂商；API Key 只保存在本机。"));
    const protocolSelect = $id("clProtocol");
    protocolSelect.disabled = provider !== "custom";
    const ready = store.aiReady();
    setStatus("clAiStatus", ready.ready ? `当前：${ready.reason}\n可直接在插件面板中使用「AI 分析当前电路」。` : `当前：${ready.reason}\n本地规则引擎仍可使用。`, ready.ready ? "ok" : "");
  }

  function collectAiForm() {
    const provider = document.getElementById("clProvider").value;
    const info = store.providerInfo(provider);
    return {
      ai: {
        enabled: true,
        provider,
        protocol: provider === "custom" ? document.getElementById("clProtocol").value : (info.protocol || "openai"),
        apiKey: document.getElementById("clApiKey").value.trim(),
        baseUrl: document.getElementById("clBaseUrl").value.trim(),
        model: document.getElementById("clModel").value.trim(),
        temperature: Math.max(0, Math.min(1, parseFloat(document.getElementById("clTemp").value) || 0.3))
      }
    };
  }

  function fillUpdateForm() {
    const u = store.getUpdate();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    document.getElementById("clUpdateServer").value = u.serverUrl || DEFAULT_UPDATE_SERVER;
    document.getElementById("clAutoCheck").checked = u.autoCheck !== false;
    set("clCurrentVersion", updater.activeVersion());
    renderVersions();
  }

  function renderVersions() {
    const wrap = document.getElementById("clVersionList");
    if (!wrap) return;
    const active = updater.activeVersion();
    const manifest = updater.manifest;
    if (!manifest) { wrap.innerHTML = '<div class="cl-status">点击「立即检查更新」获取可用版本列表。</div>'; return; }
    const versions = manifest.versions.slice().sort((a, b) => updater.compare(b.version, a.version));
    const latest = updater.latest();
    document.getElementById("clLatestVersion").textContent = latest ? latest.version : "未知";
    wrap.innerHTML = versions.map(v => {
      const isActive = v.version === active;
      const plats = v.platforms || {};
      const platText = Object.entries(plats).map(([k, p]) => `${k}: ${p.file || p.url || "可用"}`).join(" · ");
      const canApply = !!(plats.web && plats.web.url);
      return `<div class="cl-ver ${isActive ? "active" : ""}" data-ver="${v.version}">
        <div class="cl-ver-head">
          <div><span class="cl-ver-title">v${v.version}</span>${v.channel ? `<span class="cl-ver-tag">${v.channel}</span>` : ""}${isActive ? '<span class="cl-ver-tag">当前</span>' : ""}</div>
          <div style="color:#7f93ad;font-size:11px">${v.releasedAt || v.updatedAt || ""}</div>
        </div>
        <div class="cl-ver-notes">${v.notes || "无更新说明"}</div>
        <div class="cl-ver-platforms">${platText}</div>
        <div class="cl-ver-actions">
          <button class="cl-btn primary" type="button" data-apply-version="${v.version}" ${(!canApply || isActive) ? "disabled" : ""}>${isActive ? "当前版本" : "一键应用此版本"}</button>
        </div>
      </div>`;
    }).join("");
    for (const btn of wrap.querySelectorAll("[data-apply-version]")) {
      btn.onclick = async () => {
        const ver = btn.dataset.applyVersion;
        if (!confirm(`确定切换到 v${ver} 吗？页面将重新加载当前版本。`)) return;
        btn.disabled = true; btn.textContent = "正在下载…";
        try {
          setStatus("clUpdateStatus", `正在下载 v${ver} 的 Web 应用包…`);
          const r = await updater.applyWebVersion(ver);
          if (r && r.native) return;
          setStatus("clUpdateStatus", `已应用 v${ver}`, "ok");
        } catch (err) {
          btn.disabled = false; btn.textContent = "一键应用此版本";
          setStatus("clUpdateStatus", `切换失败：${err.message || err}`, "err");
        }
      };
    }
  }

  async function refreshUpdate(force) {
    const btn = document.getElementById("clCheckUpdate");
    if (btn) btn.disabled = true;
    setStatus("clUpdateStatus", "正在连接更新服务器…");
    try {
      const r = await updater.check(!!force);
      const latest = r.latest;
      setStatus("clUpdateStatus",
        r.hasUpdate
          ? `发现新版本 v${latest.version}（当前 v${r.active}），可一键应用。`
          : `已是最新版本 v${r.active}。`,
        r.hasUpdate ? "" : "ok");
      renderVersions();
      updateBadge(r.hasUpdate);
      return r;
    } catch (err) {
      setStatus("clUpdateStatus", `检查失败：${err.message || err}\n请确认更新服务器地址与网络连接。`, "err");
      renderVersions();
      return null;
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function updateBadge(hasUpdate) {
    const btn = document.getElementById("btnSettings");
    if (btn) btn.classList.toggle("hasUpdate", !!hasUpdate);
    const visible = document.getElementById("currentlabSettingsModal");
    if (visible && visible.classList.contains("open")) {
      document.getElementById("clCurrentVersion").textContent = updater.activeVersion();
    }
  }

  function bindModalEvents(modal) {
    const $id = (x) => document.getElementById(x);
    const close = () => modal.classList.remove("open");
    $id("clSetClose").onclick = close;
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    for (const tab of modal.querySelectorAll(".cl-set-tab")) {
      tab.onclick = () => {
        for (const t of modal.querySelectorAll(".cl-set-tab")) t.classList.toggle("active", t === tab);
        $id("clPaneAi").classList.toggle("active", tab.dataset.clTab === "ai");
        $id("clPaneUpdate").classList.toggle("active", tab.dataset.clTab === "update");
        if (tab.dataset.clTab === "update") fillUpdateForm();
      };
    }
    $id("clProvider").onchange = () => {
      const pid = $id("clProvider").value;
      const info = store.providerInfo(pid);
      if (pid !== "custom") {
        $id("clProtocol").value = info.protocol || "openai";
        $id("clBaseUrl").value = info.baseUrl || "";
        $id("clModel").value = info.model || "";
      } else {
        $id("clBaseUrl").value = "";
        $id("clModel").value = "";
      }
      const fake = { ai: collectAiForm().ai, update: store.getUpdate() };
      const probe = Object.assign(new SettingsStore(), {});
      probe.data = fake;
      const ready = probe.aiReady();
      $id("clProviderHint").textContent = pid === "custom"
        ? "自定义厂商：填写兼容协议的 Base URL、模型名与 Protocol。"
        : (pid === "local" ? "无需 API Key，使用内置本地规则分析。" : (pid === "ollama" ? "本地 Ollama 服务，无需 API Key。" : "API Key 只保存在本机浏览器/WebView 中。"));
      $id("clProtocol").disabled = pid !== "custom";
      setStatus("clAiStatus", ready.ready ? `当前：${ready.reason}` : `当前：${ready.reason}`, ready.ready ? "ok" : "");
    };
    $id("clShowKey").onclick = () => {
      const input = $id("clApiKey");
      input.type = input.type === "password" ? "text" : "password";
      $id("clShowKey").textContent = input.type === "password" ? "显示" : "隐藏";
    };
    $id("clSaveAi").onclick = () => {
      const patch = collectAiForm();
      store.save(patch);
      fillAiForm();
      toast("AI 设置已保存");
    };
    $id("clClearKey").onclick = () => {
      $id("clApiKey").value = "";
      store.save({ ai: { apiKey: "" } });
      fillAiForm();
      toast("已清除 API Key");
    };
    $id("clTestAi").onclick = async () => {
      const patch = collectAiForm();
      store.save(patch);
      const ready = store.aiReady();
      if (!ready.ready) { setStatus("clAiStatus", `无法测试：${ready.reason}`, "err"); return; }
      setStatus("clAiStatus", "正在请求 AI 服务…");
      try {
        const text = await store.callAI("请用一句话确认你已连接，并说明你是什么模型。", { components: [], wires: [], simTime: 0 });
        setStatus("clAiStatus", `连接成功：\n${String(text).slice(0, 500)}`, "ok");
      } catch (err) {
        setStatus("clAiStatus", `连接失败：${err.message || err}`, "err");
      }
    };
    $id("clSaveUpdate").onclick = async () => {
      store.save({
        update: {
          serverUrl: $id("clUpdateServer").value.trim().replace(/\/+$/, ""),
          autoCheck: $id("clAutoCheck").checked
        }
      });
      updater.manifest = null;
      toast("更新设置已保存，正在检查…");
      await refreshUpdate(true);
    };
    $id("clCheckUpdate").onclick = () => refreshUpdate(true);
    $id("clRestoreBuiltin").onclick = () => {
      if (!confirm("确定恢复内置版本吗？将清除当前应用的在线版本。")) return;
      updater.restoreBuiltin();
    };
  }

  function openSettings(tab) {
    buildModal();
    fillAiForm();
    fillUpdateForm();
    const modal = document.getElementById("currentlabSettingsModal");
    modal.classList.add("open");
    if (tab === "update") {
      const t = modal.querySelector('.cl-set-tab[data-cl-tab="update"]');
      if (t) t.click();
    }
    if (tab === "update" || !updater.manifest) {
      // fetch fresh manifest non-blocking
      refreshUpdate(false).catch(() => {});
    }
  }

  function bindToolbar() {
    const btn = document.getElementById("btnSettings");
    if (btn && !btn._clBound) {
      btn._clBound = true;
      btn.onclick = () => openSettings("ai");
    }
    const api = document.getElementById("btnMobilePalette");
    // keep existing handlers; nothing else
  }

  window.CurrentLabSettings = {
    version: APP_VERSION,
    providers: PROVIDERS,
    store,
    updater,
    get: () => store.get(),
    save: (patch) => store.save(patch),
    getAI: () => store.getAI(),
    getUpdate: () => store.getUpdate(),
    aiReady: () => store.aiReady(),
    callAI: (prompt, state) => store.callAI(prompt, state),
    open: (tab) => openSettings(tab || "ai"),
    close: () => { const m = document.getElementById("currentlabSettingsModal"); if (m) m.classList.remove("open"); },
    checkUpdate: (force) => refreshUpdate(force),
    applyVersion: (v) => updater.applyWebVersion(v),
    restoreBuiltin: () => updater.restoreBuiltin(),
    activeVersion: () => updater.activeVersion(),
    toast
  };

  function init() {
    injectStyle();
    buildModal();
    bindToolbar();
    if (document.getElementById("btnSettings")) {
      // no extra
    }
    // Auto-connect/check update shortly after startup (non-blocking).
    if (store.getUpdate().autoCheck !== false) {
      setTimeout(() => {
        refreshUpdate(false).then(r => {
          if (r && r.hasUpdate) toast(`发现新版本 v${r.latest.version}，可在「⚙ 设置 → 更新与版本」中切换`);
        }).catch(() => {});
      }, 900);
    }
    document.dispatchEvent(new CustomEvent("currentlab-settings-ready", { detail: { version: APP_VERSION } }));
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
