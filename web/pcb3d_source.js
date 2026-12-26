/* CurrentStar Lab PCB / 3D / Schematic module — injected by scripts/inject_web_plugins.py */
(function () {
  "use strict";
  if (window.__currentlabPcb3d) return;
  window.__currentlabPcb3d = true;
  if (!window.COMP_TYPE && typeof COMP_TYPE !== "undefined") window.COMP_TYPE = COMP_TYPE;
  if (!window.TYPE_NAME && typeof TYPE_NAME !== "undefined") window.TYPE_NAME = TYPE_NAME;

  const MM_PER_PX = 0.1;
  const BOARD_THICKNESS = 1.6;
  const PAD_DIA = 1.5;
  const PAD_DRILL = 0.8;
  const PCB_DESIGN_KEY = "currentlab_pcb_design_v2";
  const pcbDesign = {
    padDia: PAD_DIA, drillDia: PAD_DRILL,
    traceWidth: 0.35, powerTraceWidth: 0.8,
    margin: 24, grid: 5,
    ratsnestMode: "all", ratsnestOpacity: 0.45,
    board: null, padOverrides: {},
    selectedPad: null, selectedComp: null
  };
  function normalizePcbDesign(raw) {
    if (!raw || typeof raw !== "object") return;
    const num = (v, fallback, min, max) => Number.isFinite(Number(v)) ? clampNum(Number(v), min, max) : fallback;
    pcbDesign.padDia = num(raw.padDia, pcbDesign.padDia, 0.6, 8);
    pcbDesign.drillDia = num(raw.drillDia, pcbDesign.drillDia, 0.2, 6);
    if (pcbDesign.drillDia >= pcbDesign.padDia) pcbDesign.drillDia = Math.max(0.2, pcbDesign.padDia * 0.55);
    pcbDesign.traceWidth = num(raw.traceWidth, pcbDesign.traceWidth, 0.15, 5);
    pcbDesign.powerTraceWidth = num(raw.powerTraceWidth, pcbDesign.powerTraceWidth, 0.15, 8);
    pcbDesign.margin = num(raw.margin, pcbDesign.margin, 0, 400);
    pcbDesign.grid = num(raw.grid, pcbDesign.grid, 1, 50);
    pcbDesign.ratsnestMode = ["all", "selected", "off"].includes(raw.ratsnestMode) ? raw.ratsnestMode : "all";
    pcbDesign.ratsnestOpacity = num(raw.ratsnestOpacity, pcbDesign.ratsnestOpacity, 0.05, 1);
    pcbDesign.board = raw.board && raw.board.w > 0 && raw.board.h > 0
      ? { w: clampNum(Number(raw.board.w), 10, 2000), h: clampNum(Number(raw.board.h), 10, 2000) } : null;
    pcbDesign.padOverrides = {};
    if (raw.padOverrides && typeof raw.padOverrides === "object") {
      for (const [k, v] of Object.entries(raw.padOverrides)) {
        if (!v || typeof v !== "object") continue;
        const ov = {};
        if (Number.isFinite(Number(v.dx))) ov.dx = Number(v.dx);
        if (Number.isFinite(Number(v.dy))) ov.dy = Number(v.dy);
        if (Number.isFinite(Number(v.dia))) ov.dia = clampNum(Number(v.dia), 0.4, 10);
        if (Number.isFinite(Number(v.drill))) ov.drill = clampNum(Number(v.drill), 0.1, 8);
        if (v.shape === "square" || v.shape === "circle") ov.shape = v.shape;
        if (Object.keys(ov).length) pcbDesign.padOverrides[k] = ov;
      }
    }
  }
  function loadPcbDesign() {
    try {
      const raw = localStorage.getItem(PCB_DESIGN_KEY);
      if (raw) normalizePcbDesign(JSON.parse(raw));
    } catch (_) {}
  }
  function savePcbDesign() {
    try {
      localStorage.setItem(PCB_DESIGN_KEY, JSON.stringify({
        padDia: pcbDesign.padDia, drillDia: pcbDesign.drillDia,
        traceWidth: pcbDesign.traceWidth, powerTraceWidth: pcbDesign.powerTraceWidth,
        margin: pcbDesign.margin, grid: pcbDesign.grid,
        ratsnestMode: pcbDesign.ratsnestMode, ratsnestOpacity: pcbDesign.ratsnestOpacity,
        board: pcbDesign.board, padOverrides: pcbDesign.padOverrides
      }));
    } catch (_) {}
  }
  function exportPcbProjectState() {
    return {
      padDia: pcbDesign.padDia, drillDia: pcbDesign.drillDia,
      traceWidth: pcbDesign.traceWidth, powerTraceWidth: pcbDesign.powerTraceWidth,
      margin: pcbDesign.margin, grid: pcbDesign.grid,
      ratsnestMode: pcbDesign.ratsnestMode, ratsnestOpacity: pcbDesign.ratsnestOpacity,
      board: pcbDesign.board ? { w: pcbDesign.board.w, h: pcbDesign.board.h } : null,
      padOverrides: JSON.parse(JSON.stringify(pcbDesign.padOverrides || {}))
    };
  }
  function importPcbProjectState(raw) {
    normalizePcbDesign(raw);
    savePcbDesign();
    if (pcbModalState && pcbModalState.refresh) pcbModalState.refresh();
  }
  loadPcbDesign();

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[ch]));

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function downloadText(filename, text, mime) {
    downloadBlob(filename, new Blob([text], { type: mime || "text/plain;charset=utf-8" }));
  }
  function stamp() {
    const d = new Date(), p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  }
  function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ===================== Generic 2D scene (Canvas + SVG) ===================== */
  function newScene(w, h, bg) {
    const scene = { w, h, bg: bg || "#07111f", shapes: [] };
    scene.rect = (x, y, ww, hh, opts) => { scene.shapes.push(Object.assign({ k: "rect", x, y, w: ww, h: hh }, opts || {})); return scene; };
    scene.line = (x1, y1, x2, y2, opts) => { scene.shapes.push(Object.assign({ k: "line", x1, y1, x2, y2 }, opts || {})); return scene; };
    scene.circle = (cx, cy, r, opts) => { scene.shapes.push(Object.assign({ k: "circle", cx, cy, r }, opts || {})); return scene; };
    scene.poly = (pts, opts) => { scene.shapes.push(Object.assign({ k: "poly", pts }, opts || {})); return scene; };
    scene.text = (x, y, text, opts) => { scene.shapes.push(Object.assign({ k: "text", x, y, text: String(text == null ? "" : text) }, opts || {})); return scene; };
    return scene;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawSceneShape(ctx, s) {
    ctx.save();
    if (s.opacity != null) ctx.globalAlpha = s.opacity;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (s.k === "rect") {
      if (s.r) roundRectPath(ctx, s.x, s.y, s.w, s.h, s.r); else { ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); }
      if (s.fill) { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.lw || 1; ctx.setLineDash(s.dash || []); ctx.stroke(); }
    } else if (s.k === "line") {
      ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2);
      ctx.strokeStyle = s.stroke || "#fff"; ctx.lineWidth = s.lw || 1; ctx.setLineDash(s.dash || []); ctx.stroke();
    } else if (s.k === "circle") {
      ctx.beginPath(); ctx.arc(s.cx, s.cy, Math.max(0.01, s.r), 0, Math.PI * 2);
      if (s.fill) { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.lw || 1; ctx.setLineDash(s.dash || []); ctx.stroke(); }
    } else if (s.k === "poly") {
      if (!s.pts || !s.pts.length) { ctx.restore(); return; }
      ctx.beginPath(); ctx.moveTo(s.pts[0][0], s.pts[0][1]);
      for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1]);
      if (s.closed !== false) ctx.closePath();
      if (s.fill) { ctx.fillStyle = s.fill; ctx.fill(); }
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.lineWidth = s.lw || 1; ctx.setLineDash(s.dash || []); ctx.stroke(); }
    } else if (s.k === "text") {
      ctx.fillStyle = s.fill || "#e2e8f0";
      ctx.font = s.font || "11px system-ui, sans-serif";
      ctx.textAlign = s.align || "left";
      ctx.textBaseline = s.baseline || "middle";
      ctx.fillText(s.text, s.x, s.y);
    }
    ctx.restore();
  }

  function renderScene(canvas, scene, view) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(10, Math.floor(rect.width)), ch = Math.max(10, Math.floor(rect.height));
    if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
      canvas.width = Math.floor(cw * dpr); canvas.height = Math.floor(ch * dpr);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#060c17"; ctx.fillRect(0, 0, cw, ch);
    const v = view || { zoom: 1, panX: 0, panY: 0 };
    const scale = Math.min(cw / scene.w, ch / scene.h) * (v.zoom || 1);
    const ox = (cw - scene.w * scale) / 2 + (v.panX || 0);
    const oy = (ch - scene.h * scale) / 2 + (v.panY || 0);
    ctx.save();
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    ctx.fillStyle = scene.bg || "#07111f"; ctx.fillRect(0, 0, scene.w, scene.h);
    for (const s of scene.shapes) drawSceneShape(ctx, s);
    ctx.restore();
  }

  function sceneToSvg(scene, opts) {
    const o = opts || {};
    const unit = o.unit || "";
    const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${scene.w}${unit}" height="${scene.h}${unit}" viewBox="0 0 ${scene.w} ${scene.h}">`];
    parts.push(`<rect x="0" y="0" width="${scene.w}" height="${scene.h}" fill="${esc(scene.bg || "#07111f")}"/>`);
    const attr = (k, v) => v == null || v === "" ? "" : ` ${k}="${esc(v)}"`;
    for (const s of scene.shapes) {
      const opacity = s.opacity != null ? ` opacity="${s.opacity}"` : "";
      const fill = s.fill ? ` fill="${esc(s.fill)}"` : ' fill="none"';
      const stroke = s.stroke ? ` stroke="${esc(s.stroke)}" stroke-width="${s.lw || 1}" stroke-linejoin="round" stroke-linecap="round"` : "";
      const dash = s.dash && s.dash.length ? ` stroke-dasharray="${s.dash.join(" ")}"` : "";
      if (s.k === "rect") {
        parts.push(`<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}"${s.r ? ` rx="${s.r}" ry="${s.r}"` : ""}${fill}${stroke}${dash}${opacity}/>`);
      } else if (s.k === "line") {
        parts.push(`<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="${esc(s.stroke || "#fff")}" stroke-width="${s.lw || 1}" stroke-linecap="round"${dash}${opacity}/>`);
      } else if (s.k === "circle") {
        parts.push(`<circle cx="${s.cx}" cy="${s.cy}" r="${s.r}"${fill}${stroke}${dash}${opacity}/>`);
      } else if (s.k === "poly") {
        parts.push(`<polygon points="${s.pts.map((p) => `${p[0]},${p[1]}`).join(" ")}"${fill}${stroke}${dash}${opacity}/>`);
      } else if (s.k === "text") {
        let anchor = "start";
        if (s.align === "center") anchor = "middle"; else if (s.align === "right") anchor = "end";
        const baseline = s.baseline === "top" ? "hanging" : (s.baseline === "bottom" ? "text-after-edge" : "central");
        parts.push(`<text x="${s.x}" y="${s.y}" fill="${esc(s.fill || "#e2e8f0")}"${attr("font-family", "system-ui, sans-serif")}${attr("font-size", s.sizePx || 11)} text-anchor="${anchor}" dominant-baseline="${baseline}"${opacity}>${esc(s.text)}</text>`);
      }
    }
    parts.push("</svg>");
    return parts.join("\n");
  }

  /* ===================== ZIP (store) for Gerber ===================== */
  let crcTable = null;
  function crc32(bytes) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function makeZip(entries) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const d = new Date();
    const dosTime = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() / 2) & 31);
    const dosDate = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const data = typeof entry.data === "string" ? enc.encode(entry.data) : entry.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
      lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true); lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);
      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);
      offset += local.length + data.length;
    }
    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, end], { type: "application/zip" });
  }

  /* ===================== Shared circuit data helpers ===================== */
  function refPrefix(type) {
    const T = window.COMP_TYPE || {};
    if (type === T.POWER || type === T.HV_POWER) return "BT";
    if (type === T.RESISTOR || type === T.POT || type === T.LDR || type === T.NTC || type === T.PTC || type === T.HUMID) return "R";
    if (type === T.CAP) return "C";
    if (type === T.INDUCTOR) return "L";
    if (type === T.FUSE) return "F";
    if (type === T.DIODE || type === T.LED || type === T.SCHOTTKY || type === T.ZENER) return "D";
    if (type === T.NPN || type === T.PNP || type === T.NMOS || type === T.SCR) return "Q";
    if (type === T.IC7400 || type === T.IC7402 || type === T.IC7404 || type === T.IC7408 || type === T.IC7432 || type === T.IC7486 || type === T.IC7410 || type === T.IC7411 || type === T.IC74138 || type === T.IC74151 || type === T.IC74161 || type === T.IC74283 || type === T.IC74573 || type === T.IC74595 || type === T.MCU || type === T.CMP || type === T.REG7805) return "U";
    if (type === T.SWITCH || type === T.PUSHBUTTON || type === T.SPDT || type === T.RELAY || type === T.REED || type === T.HV_BREAKER || type === T.HV_ISOLATOR || type === T.CONTACTOR) return "SW";
    if (type === T.BUZZER) return "BZ";
    if (type === T.MOTOR || type === T.FACTORY_FAN || type === T.WATER_PUMP || type === T.CONVEYOR || type === T.SERVO || type === T.INDUCTION_MOTOR) return "M";
    if (type === T.TX_ANTENNA || type === T.RX_ANTENNA) return "ANT";
    if (type === T.WIFI_MODULE || type === T.BT_MODULE) return "MOD";
    if (type === T.LAMP || type === T.LED_MATRIX) return "LP";
    if (type === T.CLOCK) return "Y";
    if (type === T.SEG7) return "DS";
    return "U";
  }

  function assignReferences(parts) {
    const counts = {};
    const refs = new Map();
    for (const c of parts) {
      const p = refPrefix(c.type);
      counts[p] = (counts[p] || 0) + 1;
      refs.set(c, `${p}${counts[p]}`);
    }
    return refs;
  }

  function formatOhm(v) {
    const n = Number(v) || 0;
    if (n >= 1e6) return `${(n / 1e6).toFixed(2)}MΩ`;
    if (n >= 1000) return `${(n / 1000).toFixed(1)}kΩ`;
    return `${n.toFixed(n < 10 ? 1 : 0)}Ω`;
  }
  function componentValue(c) {
    const T = window.COMP_TYPE || {};
    if (c.type === T.POWER || c.type === T.HV_POWER) return `${c.volt}V`;
    if (c.type === T.RESISTOR || c.type === T.POT || c.type === T.LDR || c.type === T.NTC || c.type === T.PTC || c.type === T.HUMID) return formatOhm(c.resistance);
    if (c.type === T.CAP) return `${(Number(c.capacitance) * 1e6).toFixed(1)}µF`;
    if (c.type === T.INDUCTOR) return `${(Number(c.inductance) * 1000).toFixed(1)}mH`;
    if (c.type === T.FUSE) return `${c.fuseRating}A`;
    if (c.label) return c.label;
    return (window.TYPE_NAME && window.TYPE_NAME[c.type]) || c.type;
  }

  function buildNetlist() {
    const T = window.COMP_TYPE || {};
    const parts = components.filter((c) => c.type !== T.PCB);
    const idx = new Map(parts.map((c, i) => [c, i]));
    const parent = new Map();
    const keyOf = (c, p) => `${idx.get(c)}:${p}`;
    const add = (k) => { if (!parent.has(k)) parent.set(k, k); };
    const find = (k) => {
      let r = k;
      while (parent.get(r) !== r) r = parent.get(r);
      while (parent.get(k) !== k) { const n = parent.get(k); parent.set(k, r); k = n; }
      return r;
    };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };
    for (const c of parts) for (let i = 0; i < c.pins.length; i++) add(keyOf(c, i));
    for (const w of wires) {
      if (!idx.has(w.c1) || !idx.has(w.c2)) continue;
      const k1 = keyOf(w.c1, w.pin1), k2 = keyOf(w.c2, w.pin2);
      if (parent.has(k1) && parent.has(k2)) union(k1, k2);
    }
    const groups = new Map();
    for (const c of parts) {
      for (let i = 0; i < c.pins.length; i++) {
        const k = keyOf(c, i), r = find(k);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r).push({ comp: c, pin: i, pinName: c.pins[i].name, pos: c.getPinGlobal(i) });
      }
    }
    const nets = [];
    let n = 0;
    const pinNet = new Map();
    for (const pins of groups.values()) {
      if (pins.length < 2) continue;
      let name = "";
      const isGndPin = (p) => p.comp.type === T.GND || /^(GND|GND-|GND-?|VSS|V-)$/i.test(String(p.pinName || "").trim());
      const isVccPin = (p) => p.comp.type === T.POWER || p.comp.type === T.HV_POWER || /^(VCC\+?|VDD|V\+|VIN|5V|3V3)$/i.test(String(p.pinName || "").trim());
      if (pins.some(isGndPin)) name = "GND";
      else if (pins.some(isVccPin)) name = "VCC";
      if (!name) name = "N" + (++n);
      const net = { id: nets.length + 1, name, pins };
      nets.push(net);
      for (const p of pins) pinNet.set(keyOf(p.comp, p.pin), net);
    }
    return { parts, nets, pinNet, refs: assignReferences(parts) };
  }

  function getPcbLayout() {
    const T = window.COMP_TYPE || {};
    const parts = components.filter((c) => c.type !== T.PCB);
    const pcbs = components.filter((c) => c.type === T.PCB);
    let natMinX = Infinity, natMinY = Infinity, natMaxX = -Infinity, natMaxY = -Infinity;
    for (const p of pcbs) {
      const b = p.getBounds();
      natMinX = Math.min(natMinX, b.x); natMinY = Math.min(natMinY, b.y);
      natMaxX = Math.max(natMaxX, b.x + b.w); natMaxY = Math.max(natMaxY, b.y + b.h);
    }
    for (const c of parts) {
      const b = c.getBounds();
      natMinX = Math.min(natMinX, b.x - 12); natMinY = Math.min(natMinY, b.y - 12);
      natMaxX = Math.max(natMaxX, b.x + b.w + 12); natMaxY = Math.max(natMaxY, b.y + b.h + 12);
    }
    if (!isFinite(natMinX)) { natMinX = -500; natMinY = -350; natMaxX = 500; natMaxY = 350; }
    let board;
    if (pcbDesign.board && pcbDesign.board.w > 0 && pcbDesign.board.h > 0) {
      const cx = (natMinX + natMaxX) / 2, cy = (natMinY + natMaxY) / 2;
      const bw = pcbDesign.board.w / MM_PER_PX, bh = pcbDesign.board.h / MM_PER_PX;
      board = { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, W: pcbDesign.board.w, H: pcbDesign.board.h, auto: false };
    } else {
      const margin = pcbDesign.margin;
      const bx = natMinX - margin, by = natMinY - margin;
      const bw = Math.max(120, natMaxX - natMinX + margin * 2), bh = Math.max(80, natMaxY - natMinY + margin * 2);
      board = { x: bx, y: by, w: bw, h: bh, W: bw * MM_PER_PX, H: bh * MM_PER_PX, auto: true };
    }
    const toMm = (x, y) => ({ x: (x - board.x) * MM_PER_PX, y: (y - board.y) * MM_PER_PX });
    const netlist = buildNetlist();
    const refs = assignReferences(parts);
    const connected = new Set();
    for (const w of wires) {
      connected.add(`${w.c1.uid}:${w.pin1}`);
      connected.add(`${w.c2.uid}:${w.pin2}`);
    }
    const pads = [];
    const footprints = [];
    for (const c of parts) {
      const ref = refs.get(c) || c.uid;
      const b = c.getBounds();
      const p1 = toMm(b.x, b.y);
      footprints.push({
        comp: c, ref, value: componentValue(c),
        x: p1.x, y: p1.y, w: b.w * MM_PER_PX, h: b.h * MM_PER_PX,
        centerX: (b.x + b.w / 2 - board.x) * MM_PER_PX,
        centerY: (b.y + b.h / 2 - board.y) * MM_PER_PX
      });
      for (let i = 0; i < c.pins.length; i++) {
        const gp = c.getPinGlobal(i);
        const base = toMm(gp.x, gp.y);
        const key = `${c.uid}:${i}`;
        const ov = pcbDesign.padOverrides[key] || {};
        const x = base.x + (Number(ov.dx) || 0), y = base.y + (Number(ov.dy) || 0);
        let dia = Number(ov.dia) || pcbDesign.padDia;
        let drill = Number(ov.drill) || pcbDesign.drillDia;
        if (drill >= dia) drill = Math.max(0.15, dia * 0.55);
        pads.push({
          comp: c, ref, pin: i, pinName: c.pins[i].name, x, y,
          baseX: base.x, baseY: base.y, dx: Number(ov.dx) || 0, dy: Number(ov.dy) || 0,
          dia, drill, shape: ov.shape || "circle", key, override: !!pcbDesign.padOverrides[key],
          connected: connected.has(key)
        });
      }
    }
    const traces = [];
    for (const w of wires) {
      let pts = [];
      try { pts = (w.getPts() || []).map(([x, y]) => toMm(x, y)); } catch (_) { pts = []; }
      if (!pts.length) {
        const a = w.c1.getPinGlobal(w.pin1), b = w.c2.getPinGlobal(w.pin2);
        pts = [toMm(a.x, a.y), toMm(b.x, b.y)];
      }
      const high = [w.c1.type, w.c2.type].some((t) => t === T.POWER || t === T.HV_POWER || t === T.GND) || Math.abs(w.current || 0) > 0.5;
      traces.push({ wire: w, pts, width: high ? pcbDesign.powerTraceWidth : pcbDesign.traceWidth });
    }
    const padByKey = new Map(pads.map((p) => [p.key, p]));
    const netPoints = netlist.nets.map((net) => ({
      name: net.name, id: net.id,
      points: net.pins.map((p) => {
        const pad = padByKey.get(`${p.comp.uid}:${p.pin}`);
        return pad ? { x: pad.x, y: pad.y, key: pad.key } : null;
      }).filter(Boolean),
      comps: Array.from(new Set(net.pins.map((p) => p.comp)))
    }));
    // 未连接引脚生成到最近同元件引脚的提示飞线（便于观察）
    const airwires = [];
    for (const net of netPoints) {
      if (net.points.length < 2) continue;
      const base = net.points[0];
      for (let i = 1; i < net.points.length; i++) {
        airwires.push({ x1: base.x, y1: base.y, x2: net.points[i].x, y2: net.points[i].y, net: net.name, comps: net.comps, keys: [base.key, net.points[i].key] });
      }
    }
    return { board, parts, refs, nets: netlist.nets, pinNet: netlist.pinNet, pads, footprints, traces, connected, netPoints, airwires };
  }

  function pcbDrc(layout) {
    const issues = [];
    const unconnected = layout.pads.filter((p) => !p.connected);
    if (unconnected.length) {
      issues.push(`${unconnected.length} 个引脚未连接（${unconnected.slice(0, 8).map((p) => `${p.ref}.${p.pinName}`).join("、")}${unconnected.length > 8 ? "…" : ""}）`);
    }
    let overlaps = 0;
    for (let i = 0; i < layout.pads.length; i++) {
      for (let j = i + 1; j < layout.pads.length; j++) {
        const a = layout.pads[i], b = layout.pads[j];
        if (a.comp === b.comp) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < (a.dia + b.dia) / 2 * 0.92) overlaps++;
      }
    }
    if (overlaps) issues.push(`${overlaps} 处焊盘间距过近，可能发生短路`);
    let outside = 0;
    for (const f of layout.footprints) {
      if (f.x < -0.1 || f.y < -0.1 || f.x + f.w > layout.board.W + 0.1 || f.y + f.h > layout.board.H + 0.1) outside++;
    }
    if (outside) issues.push(`${outside} 个元件超出板框`);
    const openNets = layout.nets.filter((net) => net.pins.some((p) => !layout.connected.has(`${p.comp.uid}:${p.pin}`)));
    if (openNets.length) issues.push(`${openNets.length} 个网络存在未连接引脚`);
    return { issues, ok: issues.length === 0, unconnected: unconnected.length, overlaps };
  }

  /* ===================== PCB scene & exports ===================== */
  function buildPcbScene(layout, opts) {
    const o = Object.assign({ showTop: true, showSilk: true, showRatsnest: true, showDrills: true }, opts || {});
    const W = layout.board.W, H = layout.board.H;
    const scene = newScene(W, H, "#07130f");
    const selectedPadKey = o.selectedPad != null ? o.selectedPad : pcbDesign.selectedPad;
    const selectedComp = o.selectedComp || pcbDesign.selectedComp;
    // board substrate
    scene.rect(0, 0, W, H, { fill: "#0b3a2d", stroke: "#2dd4bf", lw: 0.25, r: 1.2 });
    scene.rect(0.8, 0.8, W - 1.6, H - 1.6, { stroke: "rgba(45,212,191,.28)", lw: 0.12, r: 0.8 });
    // grid
    const grid = pcbDesign.grid || 5;
    for (let x = grid; x < W; x += grid) scene.line(x, 0, x, H, { stroke: "rgba(45,212,191,.10)", lw: 0.07 });
    for (let y = grid; y < H; y += grid) scene.line(0, y, W, y, { stroke: "rgba(45,212,191,.10)", lw: 0.07 });
    // mounting holes
    if (W > 20 && H > 20) {
      for (const [hx, hy] of [[4, 4], [W - 4, 4], [4, H - 4], [W - 4, H - 4]]) {
        scene.circle(hx, hy, 1.4, { fill: "#07110f", stroke: "#94a3b8", lw: 0.18 });
      }
    }
    // ratsnest / airwires
    const rmode = o.ratsnestMode || (o.showRatsnest === false ? "off" : pcbDesign.ratsnestMode);
    const rop = pcbDesign.ratsnestOpacity != null ? pcbDesign.ratsnestOpacity : 0.45;
    let airCount = 0;
    if (rmode !== "off") {
      for (const aw of layout.airwires || []) {
        if (rmode === "selected") {
          if (!selectedPadKey && !selectedComp) continue;
          if (selectedPadKey && !aw.keys.includes(selectedPadKey)) continue;
          if (!selectedPadKey && selectedComp && !aw.comps.includes(selectedComp)) continue;
        }
        scene.line(aw.x1, aw.y1, aw.x2, aw.y2, { stroke: `rgba(125,211,252,${Math.min(1, rop)})`, lw: 0.12, dash: [1.2, 1.1] });
        airCount++;
      }
    }
    // copper traces
    if (o.showTop) {
      for (const tr of layout.traces) {
        if (!tr.pts.length) continue;
        scene.poly(tr.pts, { stroke: "#d99a2b", lw: tr.width, closed: false, opacity: 0.95 });
        scene.poly(tr.pts, { stroke: "#ffc65c", lw: Math.max(0.1, tr.width * 0.35), closed: false, opacity: 0.55 });
      }
    }
    // pads
    for (const p of layout.pads) {
      const selected = selectedPadKey === p.key;
      if (p.shape === "square") {
        scene.rect(p.x - p.dia / 2, p.y - p.dia / 2, p.dia, p.dia, { fill: "#fbbf24", stroke: selected ? "#38bdf8" : "#7c4a06", lw: selected ? 0.22 : 0.12 });
      } else {
        scene.circle(p.x, p.y, p.dia / 2, { fill: "#fbbf24", stroke: selected ? "#38bdf8" : "#7c4a06", lw: selected ? 0.22 : 0.12 });
      }
      if (o.showDrills) scene.circle(p.x, p.y, p.drill / 2, { fill: "#07110f" });
      if (selected) {
        scene.circle(p.x, p.y, p.dia / 2 + 0.45, { stroke: "#38bdf8", lw: 0.16 });
      }
    }
    // footprints silkscreen
    if (o.showSilk) {
      for (const f of layout.footprints) {
        const selected = selectedComp === f.comp;
        scene.rect(f.x, f.y, f.w, f.h, { stroke: selected ? "#fbbf24" : "rgba(226,232,240,.78)", lw: selected ? 0.22 : 0.16, r: 0.4, dash: selected ? [] : [0.7, 0.5] });
        scene.text(f.x + 0.4, f.y - 0.55, `${f.ref} ${f.value}`.slice(0, 26), { fill: selected ? "#fde68a" : "#e2e8f0", font: "1.05px system-ui, sans-serif", sizePx: 1.05 });
      }
    }
    return scene;
  }

  function buildBomCsv(layout) {
    const rows = [["Reference", "Type", "Name", "Value", "X(mm)", "Y(mm)", "Rotation", "Pins"]];
    for (const f of layout.footprints) {
      rows.push([
        f.ref, f.comp.type, (window.TYPE_NAME && window.TYPE_NAME[f.comp.type]) || f.comp.type,
        f.value, (f.centerX).toFixed(2), (f.centerY).toFixed(2), "0", f.comp.pins.length
      ]);
    }
    return rows.map((r) => r.map((v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`).join(",")).join("\r\n") + "\r\n";
  }

  function gerberNumber(v) { return Math.round(v * 1e6); }
  function gerberHeader(app) {
    return `%FSLAX46Y46*%\n%MOMM*%\n%TF.GenerationSoftware,CurrentStarLab,PCB,1.0*%\n%TF.FileFunction,${app}*%\n%LPD*%\nG01*\n`;
  }
  function apertureDefs(widths) {
    const uniq = Array.from(new Set(widths.map((w) => Number(w.toFixed(3))))).sort((a, b) => a - b);
    return uniq.map((w, i) => `%ADD${10 + i}C,${w.toFixed(3)}*%`).join("\n") + "\n";
  }
  function flashCmd(x, y) {
    return `X${gerberNumber(x)}Y${gerberNumber(y)}D03*`;
  }
  function moveCmd(x, y) { return `X${gerberNumber(x)}Y${gerberNumber(y)}D02*`; }
  function drawCmd(x, y) { return `X${gerberNumber(x)}Y${gerberNumber(y)}D01*`; }

  function buildGerberFiles(layout) {
    const W = layout.board.W, H = layout.board.H;
    const gy = (y) => H - y;
    const files = [];
    // Edge cuts
    let s = gerberHeader("Profile,NP") + apertureDefs([0.15]);
    s += "D10*\n" + moveCmd(0, 0) + drawCmd(W, 0) + "\n" + drawCmd(W, H) + "\n" + drawCmd(0, H) + "\n" + drawCmd(0, 0) + "\nM02*\n";
    files.push({ name: "currentstar-Edge_Cuts.gbr", data: s });
    // F_Cu traces + pads (respect edited pad shapes/diameters and trace widths)
    const apList = [], apMap = new Map();
    const apCode = (kind, w, h) => {
      const key = `${kind}:${Number(w).toFixed(3)}:${Number(h || w).toFixed(3)}`;
      if (!apMap.has(key)) { apMap.set(key, 10 + apList.length); apList.push({ kind, w: Number(w), h: Number(h || w) }); }
      return apMap.get(key);
    };
    for (const tr of layout.traces) apCode("C", tr.width, tr.width);
    for (const p of layout.pads) apCode(p.shape === "square" ? "R" : "C", p.dia, p.dia);
    const apDefs = apList.map((a, i) => a.kind === "R"
      ? `%ADD${10 + i}R,${a.w.toFixed(3)}X${a.h.toFixed(3)}*%`
      : `%ADD${10 + i}C,${a.w.toFixed(3)}*%`).join("\n") + "\n";
    s = gerberHeader("Copper,L1,Top") + apDefs;
    for (const tr of layout.traces) {
      if (!tr.pts.length) continue;
      s += `D${apCode("C", tr.width, tr.width)}*\n`;
      const p0 = tr.pts[0];
      s += moveCmd(p0.x, gy(p0.y)) + "\n";
      for (let i = 1; i < tr.pts.length; i++) {
        const p = tr.pts[i]; s += drawCmd(p.x, gy(p.y)) + "\n";
      }
    }
    for (const p of layout.pads) {
      s += `D${apCode(p.shape === "square" ? "R" : "C", p.dia, p.dia)}*\n`;
      s += flashCmd(p.x, gy(p.y)) + "\n";
    }
    s += "M02*\n";
    files.push({ name: "currentstar-F_Cu.gbr", data: s });
    // B_Cu (bare placeholder layer)
    files.push({ name: "currentstar-B_Cu.gbr", data: gerberHeader("Copper,L2,Bot") + "%ADD10C,0.200000*%\nD10*\nM02*\n" });
    // Silkscreen outlines
    s = gerberHeader("Legend,Top") + apertureDefs([0.15]);
    for (const f of layout.footprints) {
      const x1 = f.x, y1 = gy(f.y), x2 = f.x + f.w, y2 = gy(f.y + f.h);
      s += "D10*\n" + moveCmd(x1, y1) + drawCmd(x2, y1) + "\n" + drawCmd(x2, y2) + "\n" + drawCmd(x1, y2) + "\n" + drawCmd(x1, y1) + "\n";
    }
    s += "M02*\n";
    files.push({ name: "currentstar-F_Silkscreen.gbr", data: s });
    // Excellon drill: group by individual drill diameter
    const drillGroups = new Map();
    for (const p of layout.pads) {
      const key = Number(p.drill).toFixed(3);
      if (!drillGroups.has(key)) drillGroups.set(key, []);
      drillGroups.get(key).push(p);
    }
    const drillSizes = Array.from(drillGroups.keys()).sort((a, b) => Number(a) - Number(b));
    let drill = "M48\nFMAT,2\nMETRIC,TZ\n";
    drillSizes.forEach((d, i) => { drill += `T${i + 1}C${d}\n`; });
    drill += "%\n";
    drillSizes.forEach((d, i) => {
      drill += `T${i + 1}\n`;
      for (const p of drillGroups.get(d)) drill += `X${p.x.toFixed(3)}Y${p.y.toFixed(3)}\n`;
    });
    drill += "M30\n";
    files.push({ name: "currentstar.drl", data: drill });
    // BOM + readme
    files.push({ name: "currentstar-BOM.csv", data: buildBomCsv(layout) });
    files.push({
      name: "README.txt",
      data: `CurrentStar Lab PCB Export\n==========================\nBoard: ${W.toFixed(2)} x ${H.toFixed(2)} mm\nComponents: ${layout.footprints.length}\nPads: ${layout.pads.length}\nTraces: ${layout.traces.length}\nNets: ${layout.nets.length}\n\nFiles:\n- currentstar-Edge_Cuts.gbr : board outline\n- currentstar-F_Cu.gbr : top copper traces & pads\n- currentstar-B_Cu.gbr : bottom copper placeholder\n- currentstar-F_Silkscreen.gbr : component outlines\n- currentstar.drl : through-hole drill file (Excellon)\n- currentstar-BOM.csv : bill of materials\n`
    });
    return files;
  }

  /* ===================== Modal infrastructure ===================== */
  function ensureStyle() {
    if (document.getElementById("pcb3dStyle")) return;
    const st = document.createElement("style");
    st.id = "pcb3dStyle";
    st.textContent = `
      .cs-modal{position:fixed;inset:0;z-index:9800;background:rgba(2,6,14,.82);display:none;align-items:center;justify-content:center;padding:14px}
      .cs-modal.open{display:flex}
      .cs-box{width:min(1280px,97vw);height:min(900px,94vh);background:#0b1424;border:1px solid #2b4768;border-radius:14px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 28px 80px rgba(0,0,0,.7);color:#e2e8f0;font:13px system-ui,sans-serif}
      .cs-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-bottom:1px solid #223a58;background:#0d1728;flex-wrap:wrap}
      .cs-head h3{margin:0;color:#7dd3fc;font-size:15px}
      .cs-actions{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
      .cs-btn{background:#16233c;color:#e2e8f0;border:1px solid #345273;border-radius:7px;padding:6px 10px;font-size:12px;cursor:pointer}
      .cs-btn:hover{background:#1e3a5f}
      .cs-btn.primary{border-color:#38bdf8;background:#123a5a}
      .cs-btn.danger{border-color:#7f1d1d;background:#3a1a22}
      .cs-body{flex:1;min-height:0;display:flex;overflow:hidden}
      .cs-stage{flex:1;min-width:0;min-height:0;position:relative;background:#060c17}
      .cs-stage canvas{width:100%;height:100%;display:block;touch-action:none;user-select:none;-webkit-user-select:none}
      .cs-side{flex:0 0 300px;min-height:0;overflow:auto;border-left:1px solid #223a58;padding:12px;background:#0a1220;font-size:12px;line-height:1.55}
      .cs-side h4{margin:10px 0 6px;color:#93c5fd;font-size:12px}
      .cs-side label{display:flex;align-items:center;gap:6px;margin:5px 0;color:#cbd5e1;cursor:pointer;flex-wrap:wrap}
      .cs-side .cs-row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
      .cs-side .cs-field{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0;color:#cbd5e1}
      .cs-side .cs-field input[type="number"],.cs-side .cs-field select,.cs-side input[type="number"]{width:86px;background:#07111f;border:1px solid #2f4a6b;border-radius:5px;color:#dbeafe;padding:3px 5px;font-size:11px;outline:none}
      .cs-side .cs-field input[type="range"]{width:120px;accent-color:#38bdf8}
      .cs-side .cs-field input:focus,.cs-side .cs-field select:focus{border-color:#38bdf8}
      .cs-side .cs-field input:disabled{opacity:.45}
      .cs-side .cs-stat{color:#8aa2c2;font-size:11.5px;margin:3px 0}
      .cs-side .cs-ok{color:#86efac}.cs-side .cs-warn{color:#fca5a5}
      .cs-side ul{margin:4px 0 0;padding-left:16px;color:#fca5a5}
      .cs-side li{margin:3px 0}
      .cs-hint{position:absolute;left:10px;bottom:8px;background:rgba(8,17,31,.78);border:1px solid #223a58;border-radius:7px;padding:4px 8px;color:#8aa2c2;font-size:11px;pointer-events:none}
      @media (max-width:860px){
        .cs-box{height:96vh;width:98vw}
        .cs-body{flex-direction:column}
        .cs-side{flex:0 0 auto;max-height:38%;border-left:0;border-top:1px solid #223a58}
      }
    `;
    document.head.appendChild(st);
  }

  function getModal(id, title) {
    let el = document.getElementById(id);
    if (el) return el;
    ensureStyle();
    el = document.createElement("div");
    el.id = id;
    el.className = "cs-modal";
    el.innerHTML = `<div class="cs-box"><div class="cs-head"><h3>${esc(title)}</h3><div class="cs-actions"></div></div><div class="cs-body"></div></div>`;
    el.addEventListener("pointerdown", (e) => { if (e.target === el) closeModal(el); });
    document.body.appendChild(el);
    return el;
  }
  function closeModal(el) {
    el.classList.remove("open");
    if (el._onClose) { try { el._onClose(); } catch (_) {} }
  }
  function openModal(el) { el.classList.add("open"); }

  function attachPanZoom(canvas, view, redraw) {
    let drag = false, lx = 0, ly = 0;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      drag = true; lx = e.clientX; ly = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (e.cancelable) e.preventDefault();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      view.panX += e.clientX - lx; view.panY += e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      redraw();
    });
    const end = (e) => { drag = false; try { canvas.releasePointerCapture(e.pointerId); } catch (_) {} };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      view.zoom = clampNum((view.zoom || 1) * f, 0.3, 8);
      redraw();
    }, { passive: false });
  }

  /* ===================== PCB modal ===================== */
  let pcbModalState = null;
  function openPcbModal() {
    const el = getModal("pcbModal", "PCB 板图 · 可编辑设计与导出");
    el.querySelector(".cs-head h3").textContent = "PCB 板图 · 可编辑设计与导出";
    const actions = el.querySelector(".cs-actions");
    const body = el.querySelector(".cs-body");
    body.innerHTML = `<div class="cs-stage"><canvas id="pcbCanvas"></canvas><div class="cs-hint">拖动焊盘/元件编辑 · 拖动空白平移 · 滚轮缩放</div></div>
      <aside class="cs-side">
        <h4>显示图层</h4>
        <label><input type="checkbox" id="pcbShowTop" checked> 顶层铜箔与走线</label>
        <label><input type="checkbox" id="pcbShowSilk" checked> 丝印与元件框</label>
        <label><input type="checkbox" id="pcbShowDrills" checked> 钻孔</label>
        <h4>飞线设置</h4>
        <div class="cs-field"><span>飞线模式</span><select id="pcbRatsnestMode"><option value="all">全部网络</option><option value="selected">仅选中对象</option><option value="off">隐藏飞线</option></select></div>
        <div class="cs-field"><span>透明度</span><input type="range" id="pcbRatsnestOpacity" min="0.1" max="1" step="0.05"></div>
        <h4>默认加工参数</h4>
        <div class="cs-field"><span>焊盘直径 mm</span><input type="number" id="pcbPadDia" min="0.6" max="8" step="0.1"></div>
        <div class="cs-field"><span>钻孔直径 mm</span><input type="number" id="pcbDrillDia" min="0.2" max="6" step="0.1"></div>
        <div class="cs-field"><span>信号线宽 mm</span><input type="number" id="pcbTraceW" min="0.15" max="5" step="0.05"></div>
        <div class="cs-field"><span>电源线宽 mm</span><input type="number" id="pcbPowerTraceW" min="0.15" max="8" step="0.05"></div>
        <div class="cs-field"><span>网格 mm</span><input type="number" id="pcbGridSize" min="1" max="50" step="1"></div>
        <h4>板框尺寸</h4>
        <label><input type="checkbox" id="pcbAutoBoard"> 自动适配电路（边距 mm：<input type="number" id="pcbMargin" min="0" max="400" step="2" style="width:56px">）</label>
        <div class="cs-field"><span>板宽 mm</span><input type="number" id="pcbBoardW" min="10" max="2000" step="1"></div>
        <div class="cs-field"><span>板高 mm</span><input type="number" id="pcbBoardH" min="10" max="2000" step="1"></div>
        <h4>选中对象</h4>
        <div id="pcbInspector"></div>
        <h4>导出</h4>
        <div class="cs-row">
          <button class="cs-btn primary" id="pcbExportSvg" type="button">导出 SVG</button>
          <button class="cs-btn primary" id="pcbExportGerber" type="button">导出 Gerber ZIP</button>
        </div>
        <div class="cs-row">
          <button class="cs-btn" id="pcbExportBom" type="button">导出 BOM CSV</button>
          <button class="cs-btn" id="pcbZoomReset" type="button">复位视图</button>
        </div>
        <div class="cs-row">
          <button class="cs-btn danger" id="pcbResetDesign" type="button">重置 PCB 参数</button>
        </div>
        <h4>设计规则检查（DRC）</h4>
        <div id="pcbStats"></div>
        <div id="pcbDrc"></div>
        <h4>说明</h4>
        <div class="cs-stat">10 px = 1 mm。可拖动元件改变位置，拖动焊盘调整焊盘位置；选中后在「选中对象」中精确修改焊盘/钻孔。参数会随工程保存并参与 SVG/Gerber/BOM 导出。</div>
      </aside>`;
    actions.innerHTML = `<button class="cs-btn danger" id="pcbClose" type="button">关闭</button>`;
    el.querySelector("#pcbClose").onclick = () => closeModal(el);
    const view = { zoom: 1, panX: 0, panY: 0 };
    const canvas = el.querySelector("#pcbCanvas");
    let layout = getPcbLayout();
    let selectedPadKey = pcbDesign.selectedPad;
    let selectedComp = pcbDesign.selectedComp;
    let drag = null;

    const getTransform = () => {
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(10, rect.width), ch = Math.max(10, rect.height);
      const W = layout.board.W, H = layout.board.H;
      const scale = Math.min(cw / W, ch / H) * view.zoom;
      const ox = (cw - W * scale) / 2 + view.panX;
      const oy = (ch - H * scale) / 2 + view.panY;
      return { rect, scale, ox, oy };
    };
    const clientToPcb = (clientX, clientY, t) => {
      const tr = t || getTransform();
      return { x: (clientX - tr.rect.left - tr.ox) / tr.scale, y: (clientY - tr.rect.top - tr.oy) / tr.scale };
    };

    const setInputValue = (id, v) => { const inp = el.querySelector(id); if (inp && document.activeElement !== inp) inp.value = v; };
    const syncSettingsInputs = () => {
      setInputValue("#pcbPadDia", pcbDesign.padDia);
      setInputValue("#pcbDrillDia", pcbDesign.drillDia);
      setInputValue("#pcbTraceW", pcbDesign.traceWidth);
      setInputValue("#pcbPowerTraceW", pcbDesign.powerTraceWidth);
      setInputValue("#pcbGridSize", pcbDesign.grid);
      setInputValue("#pcbMargin", pcbDesign.margin);
      setInputValue("#pcbRatsnestOpacity", pcbDesign.ratsnestOpacity);
      const mode = el.querySelector("#pcbRatsnestMode"); if (mode) mode.value = pcbDesign.ratsnestMode;
      const auto = el.querySelector("#pcbAutoBoard");
      if (auto) auto.checked = !pcbDesign.board;
      const bw = el.querySelector("#pcbBoardW"), bh = el.querySelector("#pcbBoardH");
      if (bw && document.activeElement !== bw) { bw.disabled = !pcbDesign.board; bw.value = layout.board.W.toFixed(1); }
      if (bh && document.activeElement !== bh) { bh.disabled = !pcbDesign.board; bh.value = layout.board.H.toFixed(1); }
      const mg = el.querySelector("#pcbMargin"); if (mg) mg.disabled = !!pcbDesign.board;
    };

    const updateStatsAndDrc = () => {
      const drc = pcbDrc(layout);
      el.querySelector("#pcbStats").innerHTML = `<div class="cs-stat">板框：${layout.board.W.toFixed(1)} × ${layout.board.H.toFixed(1)} mm${layout.board.auto ? "（自动）" : "（手动）"}</div>
        <div class="cs-stat">元件：${layout.footprints.length} · 焊盘：${layout.pads.length} · 走线：${layout.traces.length} · 网络：${layout.nets.length}</div>`;
      el.querySelector("#pcbDrc").innerHTML = drc.ok
        ? `<div class="cs-stat cs-ok">✓ DRC 检查通过</div>`
        : `<div class="cs-stat cs-warn">发现 ${drc.issues.length} 项提示：</div><ul>${drc.issues.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    };

    const renderInspector = () => {
      const box = el.querySelector("#pcbInspector");
      if (!box) return;
      const pad = selectedPadKey ? layout.pads.find((p) => p.key === selectedPadKey) : null;
      const foot = selectedComp ? layout.footprints.find((f) => f.comp === selectedComp) : null;
      if (pad) {
        box.innerHTML = `<div class="cs-stat"><b>焊盘：${esc(pad.ref)}.${esc(pad.pinName)}</b></div>
          <div class="cs-field"><span>X mm</span><input type="number" id="pcbPadX" step="0.1" value="${pad.x.toFixed(2)}"></div>
          <div class="cs-field"><span>Y mm</span><input type="number" id="pcbPadY" step="0.1" value="${pad.y.toFixed(2)}"></div>
          <div class="cs-field"><span>焊盘直径 mm</span><input type="number" id="pcbPadDiaSel" step="0.1" min="0.4" max="10" value="${pad.dia.toFixed(2)}"></div>
          <div class="cs-field"><span>钻孔直径 mm</span><input type="number" id="pcbPadDrillSel" step="0.1" min="0.1" max="8" value="${pad.drill.toFixed(2)}"></div>
          <div class="cs-field"><span>形状</span><select id="pcbPadShape"><option value="circle"${pad.shape === "circle" ? " selected" : ""}>圆形</option><option value="square"${pad.shape === "square" ? " selected" : ""}>方形</option></select></div>
          <div class="cs-row"><button class="cs-btn" id="pcbPadReset" type="button">恢复此焊盘默认</button></div>`;
        const ov = () => { if (!pcbDesign.padOverrides[pad.key]) pcbDesign.padOverrides[pad.key] = {}; return pcbDesign.padOverrides[pad.key]; };
        const commitPad = (fn) => { fn(ov()); savePcbDesign(); layoutVersion++; redraw(false); };
        box.querySelector("#pcbPadX").onchange = (ev) => { const v = Number(ev.target.value); if (Number.isFinite(v)) commitPad((o) => { o.dx = v - pad.baseX; }); };
        box.querySelector("#pcbPadY").onchange = (ev) => { const v = Number(ev.target.value); if (Number.isFinite(v)) commitPad((o) => { o.dy = v - pad.baseY; }); };
        box.querySelector("#pcbPadDiaSel").onchange = (ev) => { const v = clampNum(Number(ev.target.value) || pcbDesign.padDia, 0.4, 10); commitPad((o) => { o.dia = v; if ((o.drill || pcbDesign.drillDia) >= v) o.drill = Math.max(0.1, v * 0.55); }); renderInspector(); };
        box.querySelector("#pcbPadDrillSel").onchange = (ev) => { const v = clampNum(Number(ev.target.value) || pcbDesign.drillDia, 0.1, 8); commitPad((o) => { o.drill = Math.min(v, (o.dia || pcbDesign.padDia) - 0.05); }); renderInspector(); };
        box.querySelector("#pcbPadShape").onchange = (ev) => { commitPad((o) => { o.shape = ev.target.value; }); renderInspector(); };
        box.querySelector("#pcbPadReset").onclick = () => { delete pcbDesign.padOverrides[pad.key]; savePcbDesign(); layoutVersion++; redraw(true); };
        return;
      }
      if (foot) {
        box.innerHTML = `<div class="cs-stat"><b>元件：${esc(foot.ref)} · ${esc(foot.value)}</b></div>
          <div class="cs-field"><span>X mm</span><input type="number" id="pcbCompX" step="0.5" value="${((foot.comp.x - layout.board.x) * MM_PER_PX).toFixed(2)}"></div>
          <div class="cs-field"><span>Y mm</span><input type="number" id="pcbCompY" step="0.5" value="${((foot.comp.y - layout.board.y) * MM_PER_PX).toFixed(2)}"></div>
          <div class="cs-stat">可直接在板图上拖动元件，焊盘和走线会跟随更新。</div>`;
        box.querySelector("#pcbCompX").onchange = (ev) => { const v = Number(ev.target.value); if (!Number.isFinite(v)) return; saveUndo(); foot.comp.x = layout.board.x + v / MM_PER_PX; layoutVersion++; if (typeof autoRouteWires === "function") autoRouteWires(); redraw(true); };
        box.querySelector("#pcbCompY").onchange = (ev) => { const v = Number(ev.target.value); if (!Number.isFinite(v)) return; saveUndo(); foot.comp.y = layout.board.y + v / MM_PER_PX; layoutVersion++; if (typeof autoRouteWires === "function") autoRouteWires(); redraw(true); };
        return;
      }
      box.innerHTML = `<div class="cs-stat">点击板图上的焊盘或元件以编辑位置、焊盘直径、钻孔与形状。</div>`;
    };

    const redraw = (updateInspector) => {
      layout = getPcbLayout();
      if (selectedPadKey && !layout.pads.some((p) => p.key === selectedPadKey)) selectedPadKey = null;
      if (selectedComp && !layout.footprints.some((f) => f.comp === selectedComp)) selectedComp = null;
      const scene = buildPcbScene(layout, {
        showTop: el.querySelector("#pcbShowTop").checked,
        showSilk: el.querySelector("#pcbShowSilk").checked,
        showDrills: el.querySelector("#pcbShowDrills").checked,
        ratsnestMode: pcbDesign.ratsnestMode,
        selectedPad: selectedPadKey, selectedComp
      });
      renderScene(canvas, scene, view);
      updateStatsAndDrc();
      syncSettingsInputs();
      if (updateInspector) renderInspector();
    };

    // ---- editing controls ----
    const bindNumber = (id, apply) => {
      const inp = el.querySelector(id); if (!inp) return;
      inp.onchange = () => { const v = Number(inp.value); if (!Number.isFinite(v)) return; apply(v); savePcbDesign(); layoutVersion++; redraw(true); };
    };
    bindNumber("#pcbPadDia", (v) => { pcbDesign.padDia = clampNum(v, 0.6, 8); if (pcbDesign.drillDia >= pcbDesign.padDia) pcbDesign.drillDia = Math.max(0.2, pcbDesign.padDia * 0.55); });
    bindNumber("#pcbDrillDia", (v) => { pcbDesign.drillDia = Math.min(clampNum(v, 0.2, 6), pcbDesign.padDia - 0.05); });
    bindNumber("#pcbTraceW", (v) => { pcbDesign.traceWidth = clampNum(v, 0.15, 5); });
    bindNumber("#pcbPowerTraceW", (v) => { pcbDesign.powerTraceWidth = clampNum(v, 0.15, 8); });
    bindNumber("#pcbGridSize", (v) => { pcbDesign.grid = clampNum(v, 1, 50); });
    bindNumber("#pcbMargin", (v) => { pcbDesign.margin = clampNum(v, 0, 400); });
    bindNumber("#pcbBoardW", (v) => { if (pcbDesign.board) { pcbDesign.board.w = clampNum(v, 10, 2000); } else { pcbDesign.board = { w: clampNum(v, 10, 2000), h: layout.board.H }; } });
    bindNumber("#pcbBoardH", (v) => { if (pcbDesign.board) { pcbDesign.board.h = clampNum(v, 10, 2000); } else { pcbDesign.board = { w: layout.board.W, h: clampNum(v, 10, 2000) }; } });
    el.querySelector("#pcbAutoBoard").onchange = (ev) => { pcbDesign.board = ev.target.checked ? null : { w: layout.board.W, h: layout.board.H }; savePcbDesign(); redraw(true); };
    el.querySelector("#pcbRatsnestMode").onchange = (ev) => { pcbDesign.ratsnestMode = ev.target.value; savePcbDesign(); redraw(false); };
    const rop = el.querySelector("#pcbRatsnestOpacity");
    rop.oninput = () => { pcbDesign.ratsnestOpacity = clampNum(Number(rop.value) || 0.45, 0.05, 1); savePcbDesign(); redraw(false); };
    el.querySelector("#pcbShowTop").onchange = () => redraw(false);
    el.querySelector("#pcbShowSilk").onchange = () => redraw(false);
    el.querySelector("#pcbShowDrills").onchange = () => redraw(false);
    el.querySelector("#pcbZoomReset").onclick = () => { view.zoom = 1; view.panX = 0; view.panY = 0; redraw(false); };
    el.querySelector("#pcbResetDesign").onclick = () => {
      if (!window.confirm("确定重置所有 PCB 焊盘/钻孔/板框/飞线设置为默认吗？")) return;
      normalizePcbDesign({ padDia: PAD_DIA, drillDia: PAD_DRILL, traceWidth: 0.35, powerTraceWidth: 0.8, margin: 24, grid: 5, ratsnestMode: "all", ratsnestOpacity: 0.45, board: null, padOverrides: {} });
      selectedPadKey = null; selectedComp = null; pcbDesign.selectedPad = null; pcbDesign.selectedComp = null;
      savePcbDesign(); layoutVersion++; redraw(true);
    };
    el.querySelector("#pcbExportSvg").onclick = () => {
      const lay = getPcbLayout();
      const scene = buildPcbScene(lay, { showTop: true, showSilk: true, showDrills: true, ratsnestMode: "off", selectedPad: null, selectedComp: null });
      downloadText(`PCB_${stamp()}.svg`, sceneToSvg(scene, { unit: "mm" }), "image/svg+xml;charset=utf-8");
    };
    el.querySelector("#pcbExportGerber").onclick = () => {
      const lay = getPcbLayout();
      downloadBlob(`PCB_Gerber_${stamp()}.zip`, makeZip(buildGerberFiles(lay)));
    };
    el.querySelector("#pcbExportBom").onclick = () => {
      const lay = getPcbLayout();
      downloadText(`PCB_BOM_${stamp()}.csv`, "\ufeff" + buildBomCsv(lay), "text/csv;charset=utf-8");
    };

    // ---- canvas editing: select/drag pads and components, pan elsewhere ----
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const t = getTransform();
      const pt = clientToPcb(e.clientX, e.clientY, t);
      const tol = 9 / t.scale;
      let hitPad = null;
      for (let i = layout.pads.length - 1; i >= 0; i--) {
        const p = layout.pads[i];
        if (Math.hypot(pt.x - p.x, pt.y - p.y) <= Math.max(p.dia / 2, 0.8) + tol) { hitPad = p; break; }
      }
      if (hitPad) {
        selectedPadKey = hitPad.key; selectedComp = hitPad.comp;
        pcbDesign.selectedPad = selectedPadKey; pcbDesign.selectedComp = selectedComp;
        drag = { type: "pad", key: hitPad.key, lastX: pt.x, lastY: pt.y, t, moved: false, undo: false };
      } else {
        let hitFoot = null;
        for (let i = layout.footprints.length - 1; i >= 0; i--) {
          const f = layout.footprints[i];
          if (pt.x >= f.x && pt.x <= f.x + f.w && pt.y >= f.y && pt.y <= f.y + f.h) { hitFoot = f; break; }
        }
        if (hitFoot) {
          selectedComp = hitFoot.comp; selectedPadKey = null;
          pcbDesign.selectedComp = selectedComp; pcbDesign.selectedPad = null;
          drag = { type: "comp", comp: hitFoot.comp, lastX: pt.x, lastY: pt.y, t, moved: false, undo: false };
        } else {
          selectedPadKey = null; selectedComp = null; pcbDesign.selectedPad = null; pcbDesign.selectedComp = null;
          drag = { type: "pan", lastClientX: e.clientX, lastClientY: e.clientY };
        }
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (e.cancelable) e.preventDefault();
      redraw(true);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drag) return;
      if (drag.type === "pan") {
        view.panX += e.clientX - drag.lastClientX; view.panY += e.clientY - drag.lastClientY;
        drag.lastClientX = e.clientX; drag.lastClientY = e.clientY;
        redraw(false);
        return;
      }
      const pt = clientToPcb(e.clientX, e.clientY, drag.t);
      const dx = pt.x - drag.lastX, dy = pt.y - drag.lastY;
      if (!drag.moved && Math.hypot(dx, dy) < 0.08) return;
      if (!drag.undo) { try { saveUndo(); } catch (_) {} drag.undo = true; }
      drag.moved = true;
      if (drag.type === "pad") {
        const ov = pcbDesign.padOverrides[drag.key] || (pcbDesign.padOverrides[drag.key] = {});
        ov.dx = (Number(ov.dx) || 0) + dx; ov.dy = (Number(ov.dy) || 0) + dy;
        drag.lastX = pt.x; drag.lastY = pt.y;
        savePcbDesign(); layoutVersion++;
        redraw(false);
      } else if (drag.type === "comp") {
        drag.comp.x += dx / MM_PER_PX; drag.comp.y += dy / MM_PER_PX;
        drag.lastX = pt.x; drag.lastY = pt.y;
        layoutVersion++;
        redraw(false);
      }
    });
    const endDrag = (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
      if (d.type === "comp" && d.moved) {
        if (typeof autoRouteWires === "function") autoRouteWires(); else if (typeof render === "function") render();
      }
      savePcbDesign();
      redraw(true);
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      view.zoom = clampNum(view.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.3, 8);
      redraw(false);
    }, { passive: false });

    el._onClose = null;
    openModal(el);
    syncSettingsInputs();
    requestAnimationFrame(() => { redraw(true); });
    pcbModalState = { el, redraw, refresh: () => { if (el.classList.contains("open")) redraw(true); } };
  }

  /* ===================== 3D simulation modal ===================== */
  let view3d = { open: false, rotZ: 0.65, elev: 0.78, zoom: 1, auto: true, raf: 0, drag: false, lx: 0, ly: 0 };
  function resize3dCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(10, Math.floor(rect.width)), h = Math.max(10, Math.floor(rect.height));
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
    }
    return { w, h, dpr };
  }
  function compHeight(c) {
    const T = window.COMP_TYPE || {};
    if (c.type === T.IC7400 || c.type === T.IC7402 || c.type === T.IC7404 || c.type === T.IC7408 || c.type === T.IC7432 || c.type === T.IC7486 || c.type === T.IC7410 || c.type === T.IC7411 || c.type === T.IC74138 || c.type === T.IC74151 || c.type === T.IC74161 || c.type === T.IC74283 || c.type === T.IC74573 || c.type === T.IC74595) return 1.6;
    if (c.type === T.MCU) return 2.0;
    if (c.type === T.CAP) return Math.max(0.9, Math.min(2.4, 0.7 + Math.sqrt(Math.max(0.01, c.capacitance || 0.001)) * 2));
    if (c.type === T.INDUCTOR) return 1.6;
    if (c.type === T.LAMP) return 2.0;
    if (c.type === T.LED) return 0.8;
    if (c.type === T.MOTOR || c.type === T.FACTORY_FAN || c.type === T.WATER_PUMP) return 2.2;
    if (c.type === T.POWER || c.type === T.HV_POWER) return 1.4;
    if (c.type === T.BUZZER) return 1.4;
    if (c.type === T.SWITCH || c.type === T.PUSHBUTTON || c.type === T.SPDT) return 0.8;
    return 1.0;
  }
  function compColor(c) {
    const T = window.COMP_TYPE || {};
    if (c.type === T.POWER || c.type === T.HV_POWER) return "#ef4444";
    if (c.type === T.GND) return "#475569";
    if (c.type === T.RESISTOR || c.type === T.POT || c.type === T.LDR || c.type === T.NTC || c.type === T.PTC || c.type === T.HUMID) return "#c8a56e";
    if (c.type === T.CAP) return "#3b82f6";
    if (c.type === T.INDUCTOR) return "#8b5cf6";
    if (c.type === T.LED || c.type === T.LAMP) return c.ledOn || c.lampLevel > 0.05 ? "#fde047" : "#94a3b8";
    if (c.type === T.DIODE || c.type === T.SCHOTTKY || c.type === T.ZENER) return "#1f2937";
    if (c.type === T.NPN || c.type === T.PNP || c.type === T.NMOS) return "#334155";
    if (c.type === T.IC7400 || c.type === T.IC7402 || c.type === T.IC7404 || c.type === T.IC7408 || c.type === T.IC7432 || c.type === T.IC7486 || c.type === T.MCU) return "#1e293b";
    if (c.type === T.MOTOR || c.type === T.SERVO) return "#f97316";
    if (c.type === T.SWITCH || c.type === T.PUSHBUTTON || c.type === T.SPDT) return "#22c55e";
    if (c.type === T.BUZZER) return "#a855f7";
    return "#64748b";
  }
  function face3(p3, pts3, fill, stroke, lw) {
    const pts = pts3.map((v) => p3(v[0], v[1], v[2]));
    const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
    return { pts, depth, fill, stroke: stroke === undefined ? "rgba(0,0,0,.22)" : stroke, lw: lw || 0.6 };
  }
  function drawFaces3(ctx, faces) {
    faces.sort((a, b) => a.depth - b.depth);
    for (const f of faces) {
      if (!f.pts || !f.pts.length) continue;
      ctx.beginPath();
      ctx.moveTo(f.pts[0].x, f.pts[0].y);
      for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
      ctx.closePath();
      if (f.fill) { ctx.fillStyle = f.fill; ctx.fill(); }
      if (f.stroke) { ctx.strokeStyle = f.stroke; ctx.lineWidth = f.lw || 0.6; ctx.stroke(); }
    }
  }
  function draw3DFrustum(ctx, p3, x1, y1, x2, y2, z0, z1, color, inset) {
    const ins = Math.min(inset == null ? Math.min(0.32, (x2 - x1) * 0.08, (y2 - y1) * 0.08) : inset, (x2 - x1) / 4, (y2 - y1) / 4);
    const tx1 = x1 + ins, ty1 = y1 + ins, tx2 = x2 - ins, ty2 = y2 - ins;
    const faces = [
      face3(p3, [[tx1, ty1, z1], [tx2, ty1, z1], [tx2, ty2, z1], [tx1, ty2, z1]], shadeColor(color, 26), "rgba(255,255,255,.25)", 0.7),
      face3(p3, [[x1, y1, z0], [x2, y1, z0], [tx2, ty1, z1], [tx1, ty1, z1]], shadeColor(color, -18)),
      face3(p3, [[x2, y1, z0], [x2, y2, z0], [tx2, ty2, z1], [tx2, ty1, z1]], shadeColor(color, -34)),
      face3(p3, [[x2, y2, z0], [x1, y2, z0], [tx1, ty2, z1], [tx2, ty2, z1]], shadeColor(color, -18)),
      face3(p3, [[x1, y2, z0], [x1, y1, z0], [tx1, ty1, z1], [tx1, ty2, z1]], shadeColor(color, -28))
    ];
    drawFaces3(ctx, faces);
  }
  function draw3DCylVertical(ctx, p3, cx, cy, r, z0, z1, side, top, seg) {
    const n = seg || 18, faces = [];
    for (let i = 0; i < n; i++) {
      const a1 = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
      const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r;
      const x2 = cx + Math.cos(a2) * r, y2 = cy + Math.sin(a2) * r;
      const shade = -22 + 28 * Math.cos((a1 + a2) / 2 + 0.8);
      faces.push(face3(p3, [[x1, y1, z0], [x2, y2, z0], [x2, y2, z1], [x1, y1, z1]], shadeColor(side, shade), "rgba(0,0,0,.16)", 0.5));
    }
    const topPts = [];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; topPts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, z1]); }
    faces.push(face3(p3, topPts, top || shadeColor(side, 30), "rgba(255,255,255,.28)", 0.7));
    drawFaces3(ctx, faces);
  }
  function draw3DCylX(ctx, p3, cx, cy, len, r, zc, color, capColor, seg) {
    const half = len / 2, n = seg || 16, faces = [];
    for (let i = 0; i < n; i++) {
      const a1 = i / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2;
      const y1 = cy + Math.cos(a1) * r, z1 = zc + Math.sin(a1) * r;
      const y2 = cy + Math.cos(a2) * r, z2 = zc + Math.sin(a2) * r;
      const shade = -22 + 26 * Math.cos((a1 + a2) / 2 + 0.7);
      faces.push(face3(p3, [[cx - half, y1, z1], [cx + half, y1, z1], [cx + half, y2, z2], [cx - half, y2, z2]], shadeColor(color, shade), "rgba(0,0,0,.16)", 0.5));
    }
    for (const end of [-half, half]) {
      const cap = [];
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cap.push([cx + end, cy + Math.cos(a) * r, zc + Math.sin(a) * r]); }
      faces.push(face3(p3, cap, shadeColor(capColor || color, end < 0 ? -12 : 8), "rgba(255,255,255,.22)", 0.6));
    }
    drawFaces3(ctx, faces);
  }
  function draw3DComponent(ctx, p3, layout, f, scale) {
    const T = window.COMP_TYPE || {};
    const c = f.comp, col = compColor(c), h = compHeight(c);
    const x1 = f.x, y1 = f.y, x2 = f.x + f.w, y2 = f.y + f.h;
    const cx = f.centerX, cy = f.centerY;
    const isIC = c.type === T.MCU || /^ic/.test(c.type) || c.type === T.CMP || c.type === T.REG7805;
    const isRes = [T.RESISTOR, T.POT, T.LDR, T.NTC, T.PTC, T.HUMID, T.DIODE, T.SCHOTTKY, T.ZENER, T.FUSE].includes(c.type);
    const isCap = c.type === T.CAP;
    const isInd = c.type === T.INDUCTOR;
    const isLED = c.type === T.LED;
    const isLamp = c.type === T.LAMP;
    const isSwitch = [T.SWITCH, T.PUSHBUTTON, T.SPDT, T.RELAY, T.REED, T.HV_BREAKER, T.HV_ISOLATOR, T.CONTACTOR].includes(c.type);
    const isPower = c.type === T.POWER || c.type === T.HV_POWER;
    const isCylindrical = [T.BUZZER, T.MOTOR, T.FACTORY_FAN, T.WATER_PUMP, T.SERVO, T.ELECTROMAGNET, T.TESLA, T.INDUCTION_MOTOR].includes(c.type);
    const pads = layout.pads.filter((p) => p.comp === c);
    if (isIC) {
      const inset = Math.min(1.0, f.w * 0.08, f.h * 0.1);
      draw3DFrustum(ctx, p3, x1 + inset, y1 + inset, x2 - inset, y2 - inset, 0.12, h, "#1f2937", 0.32);
      for (const p of pads) {
        draw3DFrustum(ctx, p3, p.x - 0.26, p.y - 0.26, p.x + 0.26, p.y + 0.26, 0.05, 0.62, "#cbd5e1", 0.04);
      }
      draw3DCylVertical(ctx, p3, x1 + inset + 1.0, y1 + inset + 1.0, 0.45, h + 0.01, h + 0.03, "#0b1220", "#0b1220", 10);
    } else if (isRes) {
      const horiz = f.w >= f.h;
      const len = (horiz ? f.w : f.h) * 0.78;
      const r = Math.min(1.1, Math.max(0.55, (horiz ? f.h : f.w) * 0.27));
      const zc = Math.max(0.55, h * 0.58);
      if (horiz) {
        draw3DCylX(ctx, p3, cx, cy, len, r, zc, col);
        const bandColors = ["#111827", "#dc2626", "#f59e0b", "#fbbf24", "#e5e7eb"];
        if (c.type === T.RESISTOR || c.type === T.POT || c.type === T.LDR || c.type === T.NTC || c.type === T.PTC || c.type === T.HUMID) {
          for (let i = 0; i < 4; i++) {
            const bx = cx + (i - 1.5) * len * 0.16;
            draw3DCylX(ctx, p3, bx, cy, len * 0.085, r * 1.035, zc, bandColors[i + 1], bandColors[i + 1], 12);
          }
        } else if (c.type === T.DIODE || c.type === T.SCHOTTKY || c.type === T.ZENER) {
          draw3DCylX(ctx, p3, cx + len * 0.28, cy, len * 0.1, r * 1.04, zc, "#d1d5db", "#d1d5db", 12);
        } else if (c.type === T.FUSE) {
          draw3DCylX(ctx, p3, cx, cy, len * 0.35, r * 1.04, zc, "#e5e7eb", "#e5e7eb", 12);
        }
      } else {
        draw3DFrustum(ctx, p3, x1 + 0.3, y1 + 0.3, x2 - 0.3, y2 - 0.3, 0.1, h, col, 0.25);
      }
      for (const p of pads) draw3DCylVertical(ctx, p3, p.x, p.y, Math.min(r * 0.45, 0.4), 0, 0.25, "#cbd5e1", "#e2e8f0", 8);
    } else if (isCap) {
      const r = Math.min(f.w, f.h) * 0.32;
      draw3DCylVertical(ctx, p3, cx, cy, r, 0.12, h, "#2563eb", "#cbd5e1", 20);
      draw3DFrustum(ctx, p3, cx - r * 0.42, cy - r * 0.52, cx + r * 0.3, cy - r * 0.32, h + 0.01, h + 0.06, "#93c5fd", 0.02);
      draw3DFrustum(ctx, p3, cx - r * 1.01, cy + r * 0.25, cx - r * 0.82, cy + r * 0.72, 0.2, h * 0.96, "#e0f2fe", 0.01);
    } else if (isInd) {
      const r = Math.min(f.w, f.h) * 0.32;
      draw3DCylVertical(ctx, p3, cx, cy, r, 0.12, h * 0.7, "#3f3f46", "#27272a", 16);
      for (let i = 0; i < 5; i++) {
        const z = 0.25 + i * (h * 0.55 / 4);
        draw3DCylVertical(ctx, p3, cx, cy, r * 1.07, z, z + 0.14, "#d97706", "#f59e0b", 16);
      }
      draw3DCylVertical(ctx, p3, cx, cy, r * 0.55, h * 0.68, h * 0.78, "#52525b", "#71717a", 12);
    } else if (isLED) {
      const r = Math.min(f.w, f.h) * 0.28;
      draw3DCylVertical(ctx, p3, cx, cy, r * 0.9, 0.12, h * 0.55, "#94a3b8", "#cbd5e1", 12);
      const on = !!c.ledOn;
      const q = p3(cx, cy, h * 0.75);
      const rad = Math.max(5, r * scale * q.persp * 1.15);
      const g = ctx.createRadialGradient(q.x - rad * 0.35, q.y - rad * 0.45, rad * 0.1, q.x, q.y, rad);
      if (on) { g.addColorStop(0, "#fff7bf"); g.addColorStop(0.35, "#fde047"); g.addColorStop(0.8, "#f97316"); g.addColorStop(1, "#7c2d12"); }
      else { g.addColorStop(0, "#fca5a5"); g.addColorStop(0.45, "#ef4444"); g.addColorStop(1, "#7f1d1d"); }
      ctx.beginPath(); ctx.arc(q.x, q.y, rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(q.x - rad * 0.3, q.y - rad * 0.38, rad * 0.28, rad * 0.18, -0.5, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.fill();
    } else if (isLamp) {
      const r = Math.min(f.w, f.h) * 0.3;
      draw3DCylVertical(ctx, p3, cx, cy, r * 0.85, 0.12, h * 0.35, "#94a3b8", "#cbd5e1", 12);
      const on = (c.lampLevel || 0) > 0.05 || c.ledOn;
      const q = p3(cx, cy, h * 0.7);
      const rad = Math.max(7, r * scale * q.persp * 1.5);
      const g = ctx.createRadialGradient(q.x - rad * 0.35, q.y - rad * 0.4, rad * 0.15, q.x, q.y, rad);
      if (on) { g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#fef08a"); g.addColorStop(0.8, "#f59e0b"); g.addColorStop(1, "rgba(180,83,9,.75)"); }
      else { g.addColorStop(0, "rgba(226,232,240,.85)"); g.addColorStop(0.6, "rgba(148,163,184,.55)"); g.addColorStop(1, "rgba(71,85,105,.45)"); }
      ctx.beginPath(); ctx.arc(q.x, q.y, rad, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 0.8; ctx.stroke();
    } else if (isSwitch) {
      draw3DFrustum(ctx, p3, x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 0.1, h * 0.55, col, 0.25);
      if (c.type === T.PUSHBUTTON) {
        draw3DCylVertical(ctx, p3, cx, cy, Math.min(f.w, f.h) * 0.22, h * 0.55, h + 0.35, c.closed ? "#ef4444" : "#f87171", "#fecaca", 16);
      } else {
        const closed = !!c.closed;
        const z = h + (closed ? 0.16 : 0.42);
        draw3DBoxLine(ctx, p3, [[x1 + f.w * 0.2, cy - f.h * 0.12, z], [x2 - f.w * 0.2, cy + (closed ? f.h * 0.1 : -f.h * 0.1), z]], "#e2e8f0", Math.max(2, Math.min(f.w, f.h) * 0.12 * scale));
        draw3DCylVertical(ctx, p3, x1 + f.w * 0.22, cy - f.h * 0.12, 0.3, h * 0.5, z + 0.1, "#cbd5e1", "#f1f5f9", 10);
        draw3DCylVertical(ctx, p3, x2 - f.w * 0.22, cy + (closed ? f.h * 0.1 : -f.h * 0.1), 0.3, h * 0.5, z + 0.1, "#cbd5e1", "#f1f5f9", 10);
      }
    } else if (isPower) {
      draw3DFrustum(ctx, p3, x1 + 0.35, y1 + 0.35, x2 - 0.35, y2 - 0.35, 0.1, h, col, 0.4);
      draw3DFrustum(ctx, p3, x1 + 0.4, y1 + 0.4, x1 + f.w * 0.35, y2 - 0.4, h + 0.01, h + 0.08, "#fca5a5", 0.05);
      for (const p of pads) draw3DCylVertical(ctx, p3, p.x, p.y, 0.55, 0.08, 0.55, "#d4d4d8", "#f4f4f5", 12);
    } else if (isCylindrical) {
      const r = Math.min(f.w, f.h) * 0.3;
      if (c.type === T.BUZZER) {
        draw3DCylVertical(ctx, p3, cx, cy, r, 0.12, h, "#1f2937", "#111827", 18);
        draw3DCylVertical(ctx, p3, cx, cy, r * 0.35, h + 0.01, h + 0.03, "#020617", "#020617", 12);
      } else if (c.type === T.TESLA) {
        draw3DCylVertical(ctx, p3, cx, cy, r, 0.12, h * 0.3, "#475569", "#64748b", 16);
        draw3DCylVertical(ctx, p3, cx, cy, r * 0.28, h * 0.3, h * 1.25, "#b45309", "#f59e0b", 14);
        draw3DCylVertical(ctx, p3, cx, cy, r * 0.55, h * 1.25, h * 1.42, "#cbd5e1", "#e2e8f0", 14);
      } else {
        draw3DCylX(ctx, p3, cx, cy, f.w * 0.72, Math.min(f.h * 0.32, 2.2), h * 0.55, col);
        const spin = (c.motorOn ? simTime * 8 : 0);
        draw3DBoxLine(ctx, p3, [[cx, cy, h * 0.55], [cx + Math.cos(spin) * f.w * 0.22, cy + Math.sin(spin) * f.w * 0.22, h * 0.72]], "#e2e8f0", 2.2);
      }
    } else {
      draw3DFrustum(ctx, p3, x1 + 0.2, y1 + 0.2, x2 - 0.2, y2 - 0.2, 0.1, h, col, 0.32);
      for (const p of pads) draw3DCylVertical(ctx, p3, p.x, p.y, 0.3, 0.08, 0.3, "#cbd5e1", "#e2e8f0", 8);
    }
    // component label pill
    if (scale > 1.6) {
      const lp = p3(cx, cy, h + 0.35);
      const txt = f.ref;
      ctx.font = "bold 10px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const tw = ctx.measureText(txt).width + 8;
      ctx.fillStyle = "rgba(4,10,20,.72)"; roundRectPath(ctx, lp.x - tw / 2, lp.y - 8, tw, 16, 5); ctx.fill();
      ctx.strokeStyle = "rgba(125,211,252,.35)"; ctx.lineWidth = 0.7; ctx.stroke();
      ctx.fillStyle = "#e2e8f0"; ctx.fillText(txt, lp.x, lp.y + 0.5);
    }
  }
  function draw3DBoxLine(ctx, p3, pts3, color, width) {
    ctx.beginPath();
    const p0 = p3(pts3[0][0], pts3[0][1], pts3[0][2]);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < pts3.length; i++) { const q = p3(pts3[i][0], pts3[i][1], pts3[i][2]); ctx.lineTo(q.x, q.y); }
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.2, width || 2); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
  }
  function draw3DFrame() {
    const modal = document.getElementById("view3DModal");
    if (!view3d.open || !modal) return;
    const canvas = modal.querySelector("#view3DCanvas");
    if (!canvas) return;
    const { w, h, dpr } = resize3dCanvas(canvas);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.38, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    bg.addColorStop(0, "#0e203a"); bg.addColorStop(0.55, "#071426"); bg.addColorStop(1, "#02060d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // subtle floor grid
    ctx.strokeStyle = "rgba(56,189,248,.05)"; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 42) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 42) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    const layout = getPcbLayout();
    if (!layout.footprints.length) {
      ctx.fillStyle = "#8aa2c2"; ctx.font = "15px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("画布为空 · 先放置元件后再查看 3D 仿真", w / 2, h / 2);
      view3d.raf = requestAnimationFrame(draw3DFrame);
      return;
    }
    if (view3d.auto && !view3d.drag) view3d.rotZ -= 0.0045;
    const W = layout.board.W, H = layout.board.H, maxDim = Math.max(W, H);
    const baseScale = Math.min(w / (maxDim * 1.65 + 36), h / (maxDim * 1.25 + 36)) * view3d.zoom * 1.68;
    const cx = w * 0.5, cy = h * 0.56;
    const caz = Math.cos(view3d.rotZ), saz = Math.sin(view3d.rotZ);
    const ce = Math.cos(view3d.elev), se = Math.sin(view3d.elev);
    const camDist = maxDim * 2.7 + 90;
    const p3 = (x, y, z) => {
      const rx0 = x - W / 2, ry0 = y - H / 2;
      const rx = rx0 * caz - ry0 * saz;
      const ry = rx0 * saz + ry0 * caz;
      const sy0 = ry * ce - (z || 0) * se;
      const depth = ry * se + (z || 0) * ce;
      const persp = camDist / Math.max(80, camDist - depth);
      return { x: cx + rx * baseScale * persp, y: cy + sy0 * baseScale * persp, depth, persp };
    };
    // soft shadow under board
    const shadowPts = [[0, 0, -BOARD_THICKNESS - 0.4], [W, 0, -BOARD_THICKNESS - 0.4], [W, H, -BOARD_THICKNESS - 0.4], [0, H, -BOARD_THICKNESS - 0.4]].map((v) => p3(v[0], v[1], v[2]));
    ctx.save(); ctx.filter = "blur(10px)"; ctx.fillStyle = "rgba(0,0,0,.55)";
    ctx.beginPath(); ctx.moveTo(shadowPts[0].x, shadowPts[0].y + 18);
    for (let i = 1; i < 4; i++) ctx.lineTo(shadowPts[i].x, shadowPts[i].y + 18);
    ctx.closePath(); ctx.fill(); ctx.restore();
    // board slab
    const zt = 0, zb = -BOARD_THICKNESS;
    const top = [p3(0, 0, zt), p3(W, 0, zt), p3(W, H, zt), p3(0, H, zt)];
    const bot = [p3(0, 0, zb), p3(W, 0, zb), p3(W, H, zb), p3(0, H, zb)];
    const boardFaces = [];
    for (const [i, j, shade] of [[0, 1, -26], [1, 2, -38], [2, 3, -26], [3, 0, -32]]) {
      boardFaces.push(face3(p3, [[top[i].x, top[i].y, 0], [top[j].x, top[j].y, 0], [bot[j].x, bot[j].y, zb], [bot[i].x, bot[i].y, zb]], shadeColor("#0a3a2b", shade), "rgba(0,0,0,.25)", 0.6));
    }
    drawFaces3(ctx, boardFaces);
    ctx.beginPath(); ctx.moveTo(top[0].x, top[0].y); for (let i = 1; i < 4; i++) ctx.lineTo(top[i].x, top[i].y); ctx.closePath();
    const boardGrad = ctx.createLinearGradient(top[0].x, top[0].y, top[2].x, top[2].y);
    boardGrad.addColorStop(0, "#0f4b38"); boardGrad.addColorStop(0.5, "#0a3527"); boardGrad.addColorStop(1, "#082b20");
    ctx.fillStyle = boardGrad; ctx.fill(); ctx.strokeStyle = "rgba(52,211,153,.75)"; ctx.lineWidth = 1.1; ctx.stroke();
    // inner board border silkscreen
    ctx.beginPath();
    const b0 = p3(1.2, 1.2, 0.02), b1 = p3(W - 1.2, 1.2, 0.02), b2 = p3(W - 1.2, H - 1.2, 0.02), b3 = p3(1.2, H - 1.2, 0.02);
    ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.lineTo(b3.x, b3.y); ctx.closePath();
    ctx.strokeStyle = "rgba(226,232,240,.22)"; ctx.lineWidth = 0.8; ctx.stroke();
    // mounting holes
    if (W > 20 && H > 20) {
      for (const [hx, hy] of [[4, 4], [W - 4, 4], [4, H - 4], [W - 4, H - 4]]) {
        const q = p3(hx, hy, 0.03);
        ctx.beginPath(); ctx.ellipse(q.x, q.y, Math.max(4, 1.8 * baseScale * q.persp), Math.max(2.4, 1.8 * baseScale * q.persp * 0.38), 0, 0, Math.PI * 2);
        ctx.fillStyle = "#cbd5e1"; ctx.fill(); ctx.strokeStyle = "#475569"; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(q.x, q.y, Math.max(2.2, 0.95 * baseScale * q.persp), Math.max(1.4, 0.95 * baseScale * q.persp * 0.38), 0, 0, Math.PI * 2);
        ctx.fillStyle = "#04100c"; ctx.fill();
      }
    }
    // copper traces on top
    for (const tr of layout.traces) {
      if (!tr.pts.length) continue;
      ctx.beginPath();
      const p0 = p3(tr.pts[0].x, tr.pts[0].y, 0.06);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < tr.pts.length; i++) { const p = p3(tr.pts[i].x, tr.pts[i].y, 0.06); ctx.lineTo(p.x, p.y); }
      ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = Math.max(1.6, tr.width * baseScale * 1.15); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
      ctx.strokeStyle = "#e2a43c"; ctx.lineWidth = Math.max(1.2, tr.width * baseScale * 0.9); ctx.stroke();
      ctx.strokeStyle = "rgba(255,228,128,.78)"; ctx.lineWidth = Math.max(0.6, tr.width * baseScale * 0.32); ctx.stroke();
    }
    // pads
    for (const p of layout.pads) {
      const q = p3(p.x, p.y, 0.10);
      const rx = Math.max(2.2, p.dia / 2 * baseScale * q.persp);
      const ry = Math.max(1.2, p.dia / 2 * baseScale * q.persp * Math.max(0.25, ce));
      ctx.beginPath(); ctx.ellipse(q.x, q.y + 1.2, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fill();
      ctx.beginPath(); ctx.ellipse(q.x, q.y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = "#f6c453"; ctx.fill(); ctx.strokeStyle = "#8a5a0c"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(q.x, q.y, Math.max(1.1, p.drill / 2 * baseScale * q.persp), Math.max(0.7, p.drill / 2 * baseScale * q.persp * Math.max(0.25, ce)), 0, 0, Math.PI * 2); ctx.fillStyle = "#04100c"; ctx.fill();
    }
    // current particles on board before components
    for (const tr of layout.traces) {
      const wobj = tr.wire;
      const amp = Math.abs(wobj.avgCurrent != null ? wobj.avgCurrent : (wobj.current || 0));
      if (amp < 0.0005 || tr.pts.length < 2) continue;
      const count = amp > 0.02 ? 4 : 2;
      for (let k = 0; k < count; k++) {
        const t = ((simTime * 0.35 + k / count) % 1 + 1) % 1;
        const pos = samplePolyline(tr.pts, t);
        const q = p3(pos.x, pos.y, 0.22);
        const rad = Math.max(2.2, 0.28 * baseScale * q.persp);
        ctx.beginPath(); ctx.arc(q.x, q.y, rad * 2.4, 0, Math.PI * 2); ctx.fillStyle = "rgba(56,189,248,.22)"; ctx.fill();
        ctx.beginPath(); ctx.arc(q.x, q.y, rad, 0, Math.PI * 2); ctx.fillStyle = "#7dd3fc"; ctx.fill();
      }
    }
    // components far -> near
    const comps = layout.footprints.map((f) => ({ f, depth: p3(f.centerX, f.centerY, compHeight(f.comp) / 2).depth }));
    comps.sort((a, b) => a.depth - b.depth);
    for (const it of comps) {
      const c = it.f.comp;
      draw3DComponent(ctx, p3, layout, it.f, baseScale);
      // emissive glow for LED / lamp
      if ((c.type === (window.COMP_TYPE || {}).LED && c.ledOn) || (c.type === (window.COMP_TYPE || {}).LAMP && c.lampLevel > 0.05)) {
        const gp = p3(it.f.centerX, it.f.centerY, compHeight(c) + 0.15);
        const rad = Math.max(18, 3.0 * baseScale * gp.persp);
        const g = ctx.createRadialGradient(gp.x, gp.y, 0, gp.x, gp.y, rad);
        g.addColorStop(0, "rgba(255,251,196,.95)"); g.addColorStop(0.28, "rgba(253,224,71,.58)"); g.addColorStop(1, "rgba(250,204,21,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(gp.x, gp.y, rad, 0, Math.PI * 2); ctx.fill();
      }
    }
    // orientation gizmo
    const gx = 46, gy = h - 46;
    ctx.save(); ctx.strokeStyle = "#f87171"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + 28 * caz, gy + 28 * saz * ce); ctx.stroke();
    ctx.strokeStyle = "#4ade80"; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 28 * saz, gy + 28 * caz * ce); ctx.stroke();
    ctx.fillStyle = "#f87171"; ctx.font = "10px system-ui"; ctx.fillText("X", gx + 30 * caz + 2, gy + 30 * saz * ce);
    ctx.fillStyle = "#4ade80"; ctx.fillText("Y", gx - 30 * saz + 2, gy + 30 * caz * ce);
    ctx.restore();
    ctx.fillStyle = "rgba(138,162,194,.85)"; ctx.font = "11px system-ui, sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText("拖动旋转 · 滚轮缩放 · 实时联动元件状态与电流粒子", 10, h - 10);
    view3d.raf = requestAnimationFrame(draw3DFrame);
  }
  function shadeColor(hex, amt) {
    const h = String(hex || "#64748b").replace("#", "");
    const n = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
    const num = parseInt(n, 16);
    let r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
    r = clampNum(r + amt, 0, 255); g = clampNum(g + amt, 0, 255); b = clampNum(b + amt, 0, 255);
    return `rgb(${r},${g},${b})`;
  }
  function samplePolyline(pts, t) {
    if (pts.length === 1) return pts[0];
    let total = 0; const lens = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); lens.push(l); total += l; }
    if (total <= 0) return pts[0];
    let d = t * total;
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i]) {
        const a = pts[i], b = pts[i + 1], f = lens[i] ? d / lens[i] : 0;
        return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      }
      d -= lens[i];
    }
    return pts[pts.length - 1];
  }
  function open3DModal() {
    const el = getModal("view3DModal", "3D 仿真预览");
    el.querySelector(".cs-head h3").textContent = "3D 仿真预览 · 电路板与元件状态";
    const actions = el.querySelector(".cs-actions");
    actions.innerHTML = `<button class="cs-btn" id="v3dAuto" type="button">自动旋转：开</button>
      <button class="cs-btn" id="v3dReset" type="button">重置视角</button>
      <button class="cs-btn primary" id="v3dExport" type="button">导出 PNG</button>
      <button class="cs-btn danger" id="v3dClose" type="button">关闭</button>`;
    const body = el.querySelector(".cs-body");
    body.innerHTML = `<div class="cs-stage"><canvas id="view3DCanvas"></canvas></div>`;
    el.querySelector("#v3dClose").onclick = () => closeModal(el);
    el.querySelector("#v3dAuto").onclick = (e) => { view3d.auto = !view3d.auto; e.target.textContent = "自动旋转：" + (view3d.auto ? "开" : "关"); };
    el.querySelector("#v3dReset").onclick = () => { view3d.rotZ = 0.65; view3d.elev = 0.78; view3d.zoom = 1; };
    el.querySelector("#v3dExport").onclick = () => {
      const canvas = el.querySelector("#view3DCanvas");
      canvas.toBlob((blob) => { if (blob) downloadBlob(`3D_${stamp()}.png`, blob); }, "image/png");
    };
    const canvas = el.querySelector("#view3DCanvas");
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      view3d.drag = true; view3d.lx = e.clientX; view3d.ly = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (e.cancelable) e.preventDefault();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!view3d.drag) return;
      view3d.rotZ -= (e.clientX - view3d.lx) * 0.009;
      view3d.elev = clampNum(view3d.elev - (e.clientY - view3d.ly) * 0.008, 0.18, 1.48);
      view3d.lx = e.clientX; view3d.ly = e.clientY;
    });
    const end = (e) => { view3d.drag = false; try { canvas.releasePointerCapture(e.pointerId); } catch (_) {} };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); view3d.zoom = clampNum(view3d.zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.45, 3.5); }, { passive: false });
    el._onClose = () => { view3d.open = false; if (view3d.raf) cancelAnimationFrame(view3d.raf); view3d.raf = 0; };
    openModal(el);
    view3d.open = true;
    if (view3d.raf) cancelAnimationFrame(view3d.raf);
    view3d.raf = requestAnimationFrame(draw3DFrame);
  }

  /* ===================== Schematic modal ===================== */
  function buildSchematicScene() {
    const T = window.COMP_TYPE || {};
    const parts = components.filter((c) => c.type !== T.PCB);
    const netlist = buildNetlist();
    const refs = netlist.refs;
    const n = parts.length;
    const cols = n <= 2 ? 2 : (n <= 6 ? 3 : (n <= 12 ? 4 : 5));
    const cellW = 240, cellH = 190, marginX = 70, marginY = 80;
    const rows = Math.max(1, Math.ceil(n / cols));
    const width = Math.max(640, marginX * 2 + cols * cellW);
    const height = Math.max(440, marginY * 2 + rows * cellH + 50);
    const scene = newScene(width, height, "#f8fafc");
    // title and border
    scene.rect(8, 8, width - 16, height - 16, { stroke: "#1e293b", lw: 1.5 });
    scene.text(marginX, 34, "电流星实验室 · 电路原理图", { fill: "#0f172a", font: "bold 20px system-ui, sans-serif", sizePx: 20 });
    scene.text(width - 20, 34, `元件 ${n} · 网络 ${netlist.nets.length}`, { fill: "#475569", font: "12px system-ui, sans-serif", sizePx: 12, align: "right" });
    scene.line(8, 54, width - 8, 54, { stroke: "#cbd5e1", lw: 1 });
    if (!n) {
      scene.text(width / 2, height / 2, "画布为空：先放置元件后再生成电路图", { fill: "#64748b", font: "16px system-ui, sans-serif", sizePx: 16, align: "center" });
      return { scene, width, height };
    }
    // order components by original position to keep familiar grouping
    const order = parts.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const pinPoints = new Map(); // comp -> [{x,y,side}]
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      const col = i % cols, row = Math.floor(i / cols);
      const cx = marginX + col * cellW + cellW / 2;
      const cy = marginY + row * cellH + cellH / 2;
      const ref = refs.get(c) || c.uid;
      const sides = { left: [], right: [], top: [], bottom: [] };
      for (let p = 0; p < c.pins.length; p++) {
        const pin = c.pins[p];
        if (pin.dx <= -4) sides.left.push(p);
        else if (pin.dx >= 4) sides.right.push(p);
        else if (pin.dy < 0) sides.top.push(p);
        else sides.bottom.push(p);
      }
      const maxLR = Math.max(sides.left.length, sides.right.length, 1);
      const maxTB = Math.max(sides.top.length, sides.bottom.length, 1);
      const w = Math.max(96, sides.top.length || sides.bottom.length ? maxTB * 26 + 56 : 110);
      const h = Math.max(52, maxLR * 22 + 20);
      const x = cx - w / 2, y = cy - h / 2;
      const pts = new Array(c.pins.length).fill(null).map(() => ({ x: 0, y: 0 }));
      const stub = 22;
      sides.left.forEach((p, idx) => { const py = y + h / 2 + (idx - (sides.left.length - 1) / 2) * 22; pts[p] = { x: x - stub, y: py }; });
      sides.right.forEach((p, idx) => { const py = y + h / 2 + (idx - (sides.right.length - 1) / 2) * 22; pts[p] = { x: x + w + stub, y: py }; });
      sides.top.forEach((p, idx) => { const px = x + w / 2 + (idx - (sides.top.length - 1) / 2) * 26; pts[p] = { x: px, y: y - stub }; });
      sides.bottom.forEach((p, idx) => { const px = x + w / 2 + (idx - (sides.bottom.length - 1) / 2) * 26; pts[p] = { x: px, y: y + h + stub }; });
      pinPoints.set(c, pts);
      // symbol body
      drawSchematicSymbol(scene, c, x, y, w, h, sides, ref, componentValue(c));
      // pin stubs + names
      for (let p = 0; p < c.pins.length; p++) {
        const pt = pts[p];
        if (!pt) continue;
        const pin = c.pins[p];
        let ex = pt.x, ey = pt.y;
        if (pin.dx <= -4) ex = x; else if (pin.dx >= 4) ex = x + w; else if (pin.dy < 0) ey = y; else ey = y + h;
        scene.line(pt.x, pt.y, ex, ey, { stroke: "#334155", lw: 1.2 });
        scene.circle(pt.x, pt.y, 2.2, { fill: "#0f172a" });
        if (c.pins.length > 2) {
          const tx = pin.dx <= -4 ? ex + 4 : (pin.dx >= 4 ? ex - 4 : pt.x);
          const ty = pin.dy < 0 ? ey + 6 : (pin.dy > 0 ? ey - 6 : pt.y - 5);
          const align = pin.dx <= -4 ? "left" : (pin.dx >= 4 ? "right" : "center");
          scene.text(tx, ty, pin.name, { fill: "#475569", font: "8px system-ui, sans-serif", sizePx: 8, align });
        }
      }
    }
    // net wires: pins of each net
    let lane = 0;
    for (const net of netlist.nets) {
      const pts = [];
      for (const p of net.pins) {
        const arr = pinPoints.get(p.comp);
        if (arr && arr[p.pin]) pts.push(arr[p.pin]);
      }
      if (pts.length < 2) continue;
      const color = net.name === "GND" ? "#2563eb" : (net.name === "VCC" ? "#dc2626" : "#0f766e");
      if (pts.length === 2) {
        const a = pts[0], b = pts[1];
        const mx = (a.x + b.x) / 2;
        scene.poly([[a.x, a.y], [mx, a.y], [mx, b.y], [b.x, b.y]], { stroke: color, lw: 1.5, closed: false });
      } else {
        const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
        const maxY = Math.max(...pts.map((p) => p.y));
        const trunkY = maxY + 24 + (lane % 5) * 9;
        lane++;
        for (const p of pts) scene.line(p.x, p.y, p.x, trunkY, { stroke: color, lw: 1.3 });
        scene.line(minX, trunkY, maxX, trunkY, { stroke: color, lw: 1.7 });
        for (const p of pts) scene.circle(p.x, trunkY, 2.8, { fill: color });
      }
      const lp = pts[0];
      scene.text(lp.x + 3, lp.y - 7, net.name, { fill: color, font: "bold 9px system-ui, sans-serif", sizePx: 9 });
    }
    return { scene, width, height };
  }

  function drawSchematicSymbol(scene, c, x, y, w, h, sides, ref, value) {
    const T = window.COMP_TYPE || {};
    const cx = x + w / 2, cy = y + h / 2;
    const isPassive = [T.RESISTOR, T.POT, T.LDR, T.NTC, T.PTC, T.HUMID].includes(c.type);
    const isCap = c.type === T.CAP;
    const isInd = c.type === T.INDUCTOR || c.type === T.ELECTROMAGNET;
    const isDiode = [T.DIODE, T.LED, T.SCHOTTKY, T.ZENER].includes(c.type);
    if (isPassive && sides.left.length === 1 && sides.right.length === 1) {
      const x1 = x + 12, x2 = x + w - 12;
      scene.poly([[x1, cy], [x1 + (x2 - x1) * 0.15, cy], [x1 + (x2 - x1) * 0.22, cy - 9], [x1 + (x2 - x1) * 0.36, cy + 9], [x1 + (x2 - x1) * 0.5, cy - 9], [x1 + (x2 - x1) * 0.64, cy + 9], [x1 + (x2 - x1) * 0.78, cy - 9], [x1 + (x2 - x1) * 0.85, cy], [x2, cy]], { stroke: "#0f172a", lw: 1.8, closed: false });
      scene.text(cx, cy - 18, ref, { fill: "#0f172a", font: "bold 10px system-ui, sans-serif", sizePx: 10, align: "center" });
      scene.text(cx, cy + 20, value, { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (isCap && sides.left.length === 1 && sides.right.length === 1) {
      const x1 = cx - 6, x2 = cx + 6;
      scene.line(x1, cy - 14, x1, cy + 14, { stroke: "#0f172a", lw: 2.4 });
      scene.line(x2, cy - 14, x2, cy + 14, { stroke: "#0f172a", lw: 2.4 });
      scene.line(x + 12, cy, x1, cy, { stroke: "#0f172a", lw: 1.4 });
      scene.line(x2, cy, x + w - 12, cy, { stroke: "#0f172a", lw: 1.4 });
      scene.text(cx, cy - 24, ref, { fill: "#0f172a", font: "bold 10px system-ui, sans-serif", sizePx: 10, align: "center" });
      scene.text(cx, cy + 25, value, { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (isInd && sides.left.length === 1 && sides.right.length === 1) {
      const x1 = x + 16, loops = 4, lw = (w - 32) / loops;
      for (let i = 0; i < loops; i++) {
        const lx = x1 + i * lw;
        scene.poly([[lx, cy], [lx + lw * 0.15, cy - 10], [lx + lw * 0.55, cy - 10], [lx + lw * 0.7, cy], [lx + lw, cy]], { stroke: "#0f172a", lw: 1.7, closed: false });
      }
      scene.text(cx, cy - 24, ref, { fill: "#0f172a", font: "bold 10px system-ui, sans-serif", sizePx: 10, align: "center" });
      scene.text(cx, cy + 22, value, { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (isDiode && sides.left.length === 1 && sides.right.length === 1) {
      const a = x + w * 0.38, b = x + w * 0.62;
      scene.poly([[a, cy - 11], [a, cy + 11], [b, cy]], { fill: "#0f172a", stroke: "#0f172a", lw: 1.2 });
      scene.line(b, cy - 12, b, cy + 12, { stroke: "#0f172a", lw: 2 });
      scene.line(x + 12, cy, a, cy, { stroke: "#0f172a", lw: 1.4 });
      scene.line(b, cy, x + w - 12, cy, { stroke: "#0f172a", lw: 1.4 });
      if (c.type === T.LED) { scene.line(b + 8, cy - 14, b + 16, cy - 22, { stroke: "#dc2626", lw: 1.2 }); scene.poly([[b + 16, cy - 22], [b + 11, cy - 20], [b + 15, cy - 16]], { fill: "#dc2626" }); }
      scene.text(cx, cy - 24, ref, { fill: "#0f172a", font: "bold 10px system-ui, sans-serif", sizePx: 10, align: "center" });
      scene.text(cx, cy + 24, value, { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (c.type === T.GND) {
      scene.line(cx, y, cx, cy - 2, { stroke: "#0f172a", lw: 1.6 });
      scene.line(cx - 14, cy - 2, cx + 14, cy - 2, { stroke: "#0f172a", lw: 2 });
      scene.line(cx - 9, cy + 5, cx + 9, cy + 5, { stroke: "#0f172a", lw: 1.6 });
      scene.line(cx - 4, cy + 12, cx + 4, cy + 12, { stroke: "#0f172a", lw: 1.4 });
      scene.text(cx, cy + 24, "GND", { fill: "#2563eb", font: "bold 9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (c.type === T.LAMP) {
      scene.circle(cx, cy, 16, { fill: "none", stroke: "#0f172a", lw: 1.8 });
      scene.line(cx - 11, cy - 11, cx + 11, cy + 11, { stroke: "#0f172a", lw: 1.4 });
      scene.line(cx + 11, cy - 11, cx - 11, cy + 11, { stroke: "#0f172a", lw: 1.4 });
      scene.text(cx, cy + 26, `${ref} ${value}`.slice(0, 18), { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    if (c.type === T.POWER || c.type === T.HV_POWER) {
      scene.circle(cx, cy, 16, { fill: "none", stroke: "#dc2626", lw: 1.8 });
      scene.text(cx, cy, "+", { fill: "#dc2626", font: "bold 20px system-ui, sans-serif", sizePx: 20, align: "center" });
      scene.text(cx, cy + 26, `${ref} ${value}`, { fill: "#334155", font: "9px system-ui, sans-serif", sizePx: 9, align: "center" });
      return;
    }
    // generic box for IC / logic / modules
    scene.rect(x, y, w, h, { fill: "#eef6ff", stroke: "#1e3a5f", lw: 1.8, r: 4 });
    const label = (window.TYPE_NAME && window.TYPE_NAME[c.type]) || c.type;
    if (c.type === T.AND || c.type === T.OR || c.type === T.NOT || c.type === T.NAND || c.type === T.NOR || c.type === T.XOR || c.type === T.XNOR || c.type === T.BUF) {
      scene.text(cx, cy, c.type === T.NOT || c.type === T.BUF ? (c.type === T.NOT ? "1" : "▷") : (c.type === T.AND || c.type === T.NAND ? "&" : c.type === T.OR || c.type === T.NOR ? "≥1" : c.type === T.XOR || c.type === T.XNOR ? "=1" : label), { fill: "#0f172a", font: "bold 16px system-ui, sans-serif", sizePx: 16, align: "center" });
    } else {
      scene.text(cx, cy - 5, c.type === T.MCU || /^ic/.test(c.type) ? (window.TYPE_NAME[c.type] || label) : label, { fill: "#0f172a", font: "bold 10px system-ui, sans-serif", sizePx: 10, align: "center" });
      if (c.type !== T.MCU && !/^ic/.test(c.type)) scene.text(cx, cy + 9, value.slice(0, 16), { fill: "#475569", font: "8px system-ui, sans-serif", sizePx: 8, align: "center" });
    }
    scene.text(x + 4, y + 11, ref, { fill: "#2563eb", font: "bold 9px system-ui, sans-serif", sizePx: 9 });
  }

  function openSchematicModal() {
    const el = getModal("schematicModal", "电路图 / 原理图");
    el.querySelector(".cs-head h3").textContent = "电路图 / 原理图 · 自动布局";
    const actions = el.querySelector(".cs-actions");
    actions.innerHTML = `<button class="cs-btn" id="schZoomIn" type="button">放大</button>
      <button class="cs-btn" id="schZoomOut" type="button">缩小</button>
      <button class="cs-btn" id="schReset" type="button">复位视图</button>
      <button class="cs-btn primary" id="schExportSvg" type="button">导出 SVG</button>
      <button class="cs-btn primary" id="schExportPng" type="button">导出 PNG</button>
      <button class="cs-btn danger" id="schClose" type="button">关闭</button>`;
    const body = el.querySelector(".cs-body");
    body.innerHTML = `<div class="cs-stage"><canvas id="schCanvas"></canvas><div class="cs-hint">拖动平移 · 滚轮缩放 · 导出矢量 SVG</div></div>`;
    el.querySelector("#schClose").onclick = () => closeModal(el);
    const view = { zoom: 1, panX: 0, panY: 0 };
    const canvas = el.querySelector("#schCanvas");
    let last = null;
    const redraw = () => {
      last = buildSchematicScene();
      renderScene(canvas, last.scene, view);
    };
    el.querySelector("#schZoomIn").onclick = () => { view.zoom = clampNum(view.zoom * 1.2, 0.3, 5); redraw(); };
    el.querySelector("#schZoomOut").onclick = () => { view.zoom = clampNum(view.zoom / 1.2, 0.3, 5); redraw(); };
    el.querySelector("#schReset").onclick = () => { view.zoom = 1; view.panX = 0; view.panY = 0; redraw(); };
    el.querySelector("#schExportSvg").onclick = () => {
      const data = buildSchematicScene();
      downloadText(`电路图_${stamp()}.svg`, sceneToSvg(data.scene), "image/svg+xml;charset=utf-8");
    };
    el.querySelector("#schExportPng").onclick = () => {
      const data = buildSchematicScene();
      const off = document.createElement("canvas");
      const scale = 2;
      off.width = Math.round(data.scene.w * scale); off.height = Math.round(data.scene.h * scale);
      const octx = off.getContext("2d");
      octx.fillStyle = data.scene.bg; octx.fillRect(0, 0, off.width, off.height);
      octx.scale(scale, scale);
      for (const s of data.scene.shapes) drawSceneShape(octx, s);
      off.toBlob((blob) => { if (blob) downloadBlob(`电路图_${stamp()}.png`, blob); }, "image/png");
    };
    attachPanZoom(canvas, view, redraw);
    openModal(el);
    requestAnimationFrame(redraw);
  }

  /* ===================== Init buttons ===================== */
  function init() {
    ensureStyle();
    const bind = (id, fn) => {
      const btn = document.getElementById(id);
      if (btn) btn.onclick = fn;
    };
    bind("btnPcbView", openPcbModal);
    bind("btn3DView", open3DModal);
    bind("btnSchematicView", openSchematicModal);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  // Expose for testing / external integration
  window.CurrentLabPcb3D = {
    getPcbLayout,
    buildPcbScene,
    buildGerberFiles,
    buildBomCsv,
    buildSchematicScene,
    pcbDrc,
    makeZip,
    sceneToSvg,
    openPcbModal,
    open3DModal,
    openSchematicModal,
    exportProjectState: exportPcbProjectState,
    importProjectState: importPcbProjectState,
    design: pcbDesign
  };
})();
