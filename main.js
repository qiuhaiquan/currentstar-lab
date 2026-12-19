"use strict";

/* ===================== DOM 与全局状态 ===================== */
const $ = (id) => document.getElementById(id);
const canvas = $("mainCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  btnProbe: $("btnProbe"),
  btnSound: $("btnSound"),
  btnInstruments: $("btnInstruments"),
  btnCloseDock: $("btnCloseDock"),
  instrumentDock: $("instrumentDock"),
  dockHint: $("dockHint"),
  probeTooltip: $("probeTooltip"),
  tabMultimeter: $("tabMultimeter"),
  tabScope: $("tabScope"),
  tabLogic: $("tabLogic"),
  paneMultimeter: $("paneMultimeter"),
  paneScope: $("paneScope"),
  paneLogic: $("paneLogic"),
  meterValue: $("meterValue"),
  meterUnit: $("meterUnit"),
  meterMeta: $("meterMeta"),
  modeVoltage: $("modeVoltage"),
  modeCurrent: $("modeCurrent"),
  modeResistance: $("modeResistance"),
  modeContinuity: $("modeContinuity"),
  scopeCh1Label: $("scopeCh1Label"),
  scopeCh2Label: $("scopeCh2Label"),
  btnBindCh1: $("btnBindCh1"),
  btnBindCh2: $("btnBindCh2"),
  scopeWindow: $("scopeWindow"),
  btnScopeClear: $("btnScopeClear"),
  scopeCanvas: $("scopeCanvas"),
  btnAddLaProbe: $("btnAddLaProbe"),
  laChannelList: $("laChannelList"),
  btnLaClear: $("btnLaClear"),
  laCanvas: $("laCanvas"),
  btnPause: $("btnPause"),
  btnUndo: $("btnUndo"),
  btnRedo: $("btnRedo"),
  btnSave: $("btnSave"),
  btnLoad: $("btnLoad"),
  btnClear: $("btnClear"),
  btnHelp: $("btnHelp"),
  maskHelp: $("maskHelp"),
  btnCloseHelp: $("btnCloseHelp"),
  btnCopyright: $("btnCopyright"),
  maskCopyright: $("maskCopyright"),
  btnCloseCopyright: $("btnCloseCopyright"),
  selPowerText: $("selPowerText"),
  inpVolt: $("inpVolt"),
  inpImax: $("inpImax"),
  btnApplyPower: $("btnApplyPower"),
  selParamText: $("selParamText"),
  inpPotR: $("inpPotR"),
  outPotR: $("outPotR"),
  builtinCircuit: $("builtinCircuit"),
  probeInfo: $("probeInfo"),
  fileInput: $("fileInput")
};

let canvasW = 0, canvasH = 0;
const CANVAS_MIN_W = 980;
const CANVAS_MIN_H = 480;

let components = [];
let wires = [];
let particles = [];
let uidSeq = 1;

let selectedComp = null;
let selectedPowerComponent = null;
let dragComp = null;
let dragStartStore = null;
let dragOffset = { dx: 0, dy: 0 };
let dragWire = null;
let clickSwitchTarget = null;
let mouse = { x: 0, y: 0 };
let clickStart = { x: 0, y: 0 };
const CLICK_THRESHOLD = 6;

let undoStack = [];
let redoStack = [];
const MAX_STACK = 120;
let interactionSnapshot = null;
let dragStartPositions = null;
let dragMoved = false;

let simDirty = true;
let paused = false;
let layoutVersion = 1;

let soundEnabled = true;
let audioCtx = null;
let buzzerOsc = null;
let buzzerGain = null;
let potEditing = false;
let potBefore = 0;

let probeEnabled = true;
let hoverActive = false;
let hoverMouse = { x: 0, y: 0 };
let bindRequest = null;
let activeProbeTarget = null;
let lastProbeTarget = null;
let dockOpen = false;
let instrumentTab = "multimeter";
let meterMode = "voltage";
let lastSampleTime = 0;
const SAMPLE_MS = 20;
const MAX_SAMPLES = 600;
const scopeChannels = [{ target: null, data: [] }, { target: null, data: [] }];
const laChannels = [];
let laSeq = 1;

/* ===================== 常量 ===================== */
const COMP_TYPE = {
  POWER: "power",
  SWITCH: "switch",
  SPDT: "spdt",
  JUNCTION: "junction",
  LAMP: "lamp",
  RESISTOR: "resistor",
  POT: "pot",
  DIODE: "diode",
  LED: "led",
  BUZZER: "buzzer",
  AMMETER: "ammeter",
  VOLTMETER: "voltmeter",
  NPN: "npn",
  AND: "and",
  OR: "or",
  NOT: "not",
  XOR: "xor",
  NAND: "nand",
  NOR: "nor",
  XNOR: "xnor",
  BUF: "buf",
  IC7400: "ic7400",
  IC7404: "ic7404",
  IC7408: "ic7408",
  IC7432: "ic7432",
  IC7486: "ic7486",
  IC74138: "ic74138",
  IC74161: "ic74161",
  IC74283: "ic74283",
  DFF: "dff",
  JKFF: "jkff",
  SEG7: "seg7",
  CLOCK: "clock"
};

const GATE_LIST = [
  COMP_TYPE.AND, COMP_TYPE.OR, COMP_TYPE.NOT, COMP_TYPE.XOR,
  COMP_TYPE.NAND, COMP_TYPE.NOR, COMP_TYPE.XNOR, COMP_TYPE.BUF
];
const GATE_SET = new Set(GATE_LIST);

const R_WIRE = 0.02;
const R_SWITCH_ON = 0.02;
const R_SWITCH_OFF = 1e7;
const R_LAMP = 80.0;
const LAMP_RATED_V = 5.0;
const DIODE_VF = 0.7;
const DIODE_RON = 5.0;
const DIODE_ROFF = 1e7;
const LED_VF = 1.8;
const LED_RON = 20.0;
const LED_ROFF = 1e7;
const R_BUZZER = 120.0;
const BUZZER_ON_V = 1.5;
const R_AMMETER = 0.05;
const R_VOLTMETER = 1e7;
const NPN_RON = 20.0;
const NPN_ROFF = 1e7;
const DIGITAL_VH = 5.0;
const DIGITAL_THRESHOLD = 2.5;
const LOGIC_ROUT = 10.0;
const R_POWER_INT = 0.01;
const R_PULLDOWN = 1e6;
const G_LEAK = 1e-8;
const CLOCK_DEFAULT_PERIOD = 700;

const SEG_TABLE = [0b0111111, 0b0000110, 0b1011011, 0b1001111, 0b1100110, 0b1101101, 0b1111101, 0b0000111, 0b1111111, 0b1101111, 0b1110111, 0b1111100, 0b0111001, 0b1011110, 0b1111001, 0b1110001];

const TYPE_NAME = {
  power: "电源", switch: "开关", spdt: "单刀双掷开关", junction: "节点", lamp: "灯泡",
  resistor: "电阻", pot: "可变电阻", diode: "二极管", led: "发光二极管",
  buzzer: "蜂鸣器", ammeter: "电流表", voltmeter: "电压表", npn: "三极管",
  and: "与门", or: "或门", not: "非门", xor: "异或门",
  nand: "与非门", nor: "或非门", xnor: "同或门", buf: "缓冲器",
  ic7400: "74HC00", ic7404: "74HC04", ic7408: "74HC08", ic7432: "74HC32",
  ic7486: "74HC86", ic74138: "74HC138", ic74161: "74HC161", ic74283: "74HC283",
  dff: "D 触发器", jkff: "JK 触发器", seg7: "七段数码管", clock: "脉冲时钟"
};

/* ===================== 常见集成电路定义 ===================== */
const IC_SPACING = 26;
const IC_HALF_W = 80;
const IC_PIN_DX = 84;

function makeICDef(title, subtitle, left, right, inputNames) {
  return { title, subtitle, left, right, inputs: new Set(inputNames) };
}

const IC_DEFS = {
  [COMP_TYPE.IC7400]: makeICDef("74HC00", "四路2输入与非门",
    ["1A", "1B", "1Y", "2A", "2B", "2Y"],
    ["3A", "3B", "3Y", "4A", "4B", "4Y"],
    ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B"]),
  [COMP_TYPE.IC7404]: makeICDef("74HC04", "六路反相器",
    ["1A", "2A", "3A", "4A", "5A", "6A"],
    ["1Y", "2Y", "3Y", "4Y", "5Y", "6Y"],
    ["1A", "2A", "3A", "4A", "5A", "6A"]),
  [COMP_TYPE.IC7408]: makeICDef("74HC08", "四路2输入与门",
    ["1A", "1B", "1Y", "2A", "2B", "2Y"],
    ["3A", "3B", "3Y", "4A", "4B", "4Y"],
    ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B"]),
  [COMP_TYPE.IC7432]: makeICDef("74HC32", "四路2输入或门",
    ["1A", "1B", "1Y", "2A", "2B", "2Y"],
    ["3A", "3B", "3Y", "4A", "4B", "4Y"],
    ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B"]),
  [COMP_TYPE.IC7486]: makeICDef("74HC86", "四路2输入异或门",
    ["1A", "1B", "1Y", "2A", "2B", "2Y"],
    ["3A", "3B", "3Y", "4A", "4B", "4Y"],
    ["1A", "1B", "2A", "2B", "3A", "3B", "4A", "4B"]),
  [COMP_TYPE.IC74138]: makeICDef("74HC138", "3-8译码器(低有效)",
    ["A", "B", "C", "G1", "G2A", "G2B"],
    ["Y0", "Y1", "Y2", "Y3", "Y4", "Y5", "Y6", "Y7"],
    ["A", "B", "C", "G1", "G2A", "G2B"]),
  [COMP_TYPE.IC74161]: makeICDef("74HC161", "4位二进制计数器",
    ["CLK", "RST", "LOAD", "D0", "D1", "D2", "D3"],
    ["Q0", "Q1", "Q2", "Q3", "RCO"],
    ["CLK", "RST", "LOAD", "D0", "D1", "D2", "D3"]),
  [COMP_TYPE.IC74283]: makeICDef("74HC283", "4位二进制全加器",
    ["A1", "B1", "A2", "B2", "A3", "B3", "A4", "B4", "C0"],
    ["S1", "S2", "S3", "S4", "C4"],
    ["A1", "B1", "A2", "B2", "A3", "B3", "A4", "B4", "C0"])
};

const IC_SET = new Set(Object.keys(IC_DEFS));

const IC_GATE_FUNCS = {
  [COMP_TYPE.IC7400]: (a, b) => (a && b) ? 0 : 1,
  [COMP_TYPE.IC7408]: (a, b) => (a && b) ? 1 : 0,
  [COMP_TYPE.IC7432]: (a, b) => (a || b) ? 1 : 0,
  [COMP_TYPE.IC7486]: (a, b) => a !== b ? 1 : 0
};

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function formatCurrent(amps) {
  const a = Math.abs(amps);
  if (a >= 1) return a.toFixed(2) + " A";
  if (a >= 0.001) return (a * 1000).toFixed(1) + " mA";
  if (a >= 1e-6) return (a * 1e6).toFixed(1) + " µA";
  return "0 mA";
}

/* ===================== 蜂鸣器声音 ===================== */
function ensureAudioContext() {
  if (audioCtx) return audioCtx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { audioCtx = new AC(); } catch (_) { audioCtx = null; }
  return audioCtx;
}

function updateBuzzerAudio() {
  const anyOn = !paused && soundEnabled && components.some(c => c.type === COMP_TYPE.BUZZER && c.buzzerOn);
  if (anyOn) {
    const ac = ensureAudioContext();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume().catch(() => {});
    if (!buzzerOsc) {
      buzzerOsc = ac.createOscillator();
      buzzerGain = ac.createGain();
      buzzerOsc.type = "square";
      buzzerOsc.frequency.value = 880;
      buzzerGain.gain.value = 0.035;
      buzzerOsc.connect(buzzerGain);
      buzzerGain.connect(ac.destination);
      buzzerOsc.start();
    }
  } else if (buzzerOsc) {
    try { buzzerOsc.stop(); } catch (_) { /* ignore */ }
    try { buzzerOsc.disconnect(); } catch (_) { /* ignore */ }
    try { buzzerGain.disconnect(); } catch (_) { /* ignore */ }
    buzzerOsc = null;
    buzzerGain = null;
  }
}

/* ===================== 元件模型 ===================== */
class Component {
  constructor(type, x, y, opts = {}) {
    this.uid = "c" + (uidSeq++);
    this.type = type;
    this.x = x;
    this.y = y;
    this.label = opts.label || "";
    this.value = 0;
    this.closed = false;
    this.volt = opts.volt ?? 5.0;
    this.currentMax = opts.currentMax ?? 0.1;
    this.resistance = opts.resistance ?? 100;
    this.Q = 0;
    this.Qn = 1;
    this.clkPrev = -1;
    this.hexVal = 0;
    this.logicOut = 0;
    this.diodeOn = false;
    this.ledOn = false;
    this.throwPos = 0;
    this.buzzerOn = false;
    this.npnOn = false;
    this.lampVoltage = 0;
    this.current = 0;
    this.terminalVolt = 0;
    this.powerCurrent = 0;
    this.limited = false;
    this.clockState = 0;
    this.clockPeriod = opts.clockPeriod || CLOCK_DEFAULT_PERIOD;
    this.nextToggle = 0;
    this.pinVolt = [];
    this.pinCurrent = [];
    this.icState = 0;
    this.icOut = [];
    this.icInfo = "";
    this.pinIndex = null;
    this.icHalfH = 0;
    this.buildPins();
    this.resetPinState();
  }

  resetPinState() {
    this.pinVolt = new Array(this.pins.length).fill(0);
    this.pinCurrent = new Array(this.pins.length).fill(0);
  }

  buildICPins(t) {
    const def = IC_DEFS[t];
    const pins = [];
    const pinIndex = {};
    const addSide = (names, dx) => {
      const startY = -(names.length - 1) * IC_SPACING / 2;
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        pinIndex[name] = pins.length;
        pins.push({
          name, dx, dy: startY + i * IC_SPACING,
          isInput: def.inputs.has(name) ? true : false
        });
      }
    };
    addSide(def.left, -IC_PIN_DX);
    addSide(def.right, IC_PIN_DX);
    const maxRows = Math.max(def.left.length, def.right.length);
    this.pins = pins;
    this.pinIndex = pinIndex;
    this.icHalfH = maxRows * IC_SPACING / 2 + 16;
    this.icOut = new Array(pins.length).fill(0);
  }

  buildPins() {
    const t = this.type;
    if (IC_DEFS[t]) {
      this.buildICPins(t);
      return;
    }
    if (t === COMP_TYPE.POWER) {
      this.pins = [
        { name: "VCC+", dx: 50, dy: 0, isInput: false },
        { name: "GND-", dx: -50, dy: 0, isInput: false }
      ];
    } else if (t === COMP_TYPE.SWITCH) {
      this.pins = [
        { name: "L", dx: -44, dy: 0, isInput: null },
        { name: "R", dx: 44, dy: 0, isInput: null }
      ];
    } else if (t === COMP_TYPE.SPDT) {
      this.pins = [
        { name: "COM", dx: -44, dy: 0, isInput: null },
        { name: "L", dx: 44, dy: -20, isInput: null },
        { name: "R", dx: 44, dy: 20, isInput: null }
      ];
    } else if (t === COMP_TYPE.JUNCTION) {
      this.pins = [{ name: "•", dx: 0, dy: 0, isInput: null }];
    } else if (t === COMP_TYPE.LAMP) {
      this.pins = [
        { name: "+", dx: -40, dy: 0, isInput: null },
        { name: "-", dx: 40, dy: 0, isInput: null }
      ];
    } else if (t === COMP_TYPE.RESISTOR || t === COMP_TYPE.POT) {
      this.pins = [
        { name: "A", dx: -42, dy: 0, isInput: null },
        { name: "B", dx: 42, dy: 0, isInput: null }
      ];
    } else if (t === COMP_TYPE.DIODE || t === COMP_TYPE.LED) {
      this.pins = [
        { name: "A(+)", dx: -44, dy: 0, isInput: null },
        { name: "K(-)", dx: 44, dy: 0, isInput: null }
      ];
    } else if (t === COMP_TYPE.BUZZER || t === COMP_TYPE.AMMETER || t === COMP_TYPE.VOLTMETER) {
      this.pins = [
        { name: "+", dx: -44, dy: 0, isInput: null },
        { name: "−", dx: 44, dy: 0, isInput: null }
      ];
    } else if (t === COMP_TYPE.NPN) {
      this.pins = [
        { name: "B", dx: -46, dy: -28, isInput: true },
        { name: "C", dx: 46, dy: -14, isInput: null },
        { name: "E", dx: 46, dy: 22, isInput: null }
      ];
    } else if (t === COMP_TYPE.AND || t === COMP_TYPE.OR || t === COMP_TYPE.XOR ||
      t === COMP_TYPE.NAND || t === COMP_TYPE.NOR || t === COMP_TYPE.XNOR) {
      this.pins = [
        { name: "A", dx: -42, dy: -22, isInput: true },
        { name: "B", dx: -42, dy: 22, isInput: true },
        { name: "out", dx: 48, dy: 0, isInput: false }
      ];
    } else if (t === COMP_TYPE.NOT || t === COMP_TYPE.BUF) {
      this.pins = [
        { name: "in", dx: -42, dy: 0, isInput: true },
        { name: "out", dx: 48, dy: 0, isInput: false }
      ];
    } else if (t === COMP_TYPE.DFF) {
      this.pins = [
        { name: "D", dx: -46, dy: -32, isInput: true },
        { name: "CLK", dx: -46, dy: -8, isInput: true },
        { name: "SET", dx: -46, dy: 16, isInput: true },
        { name: "RST", dx: -46, dy: 40, isInput: true },
        { name: "Q", dx: 46, dy: -12, isInput: false },
        { name: "Qn", dx: 46, dy: 24, isInput: false }
      ];
    } else if (t === COMP_TYPE.JKFF) {
      this.pins = [
        { name: "J", dx: -46, dy: -36, isInput: true },
        { name: "K", dx: -46, dy: -12, isInput: true },
        { name: "CLK", dx: -46, dy: 12, isInput: true },
        { name: "SET", dx: -46, dy: 36, isInput: true },
        { name: "RST", dx: -46, dy: 60, isInput: true },
        { name: "Q", dx: 46, dy: -16, isInput: false },
        { name: "Qn", dx: 46, dy: 28, isInput: false }
      ];
    } else if (t === COMP_TYPE.SEG7) {
      this.pins = [
        { name: "D0", dx: -48, dy: -30, isInput: true },
        { name: "D1", dx: -48, dy: -10, isInput: true },
        { name: "D2", dx: -48, dy: 10, isInput: true },
        { name: "D3", dx: -48, dy: 30, isInput: true }
      ];
    } else if (t === COMP_TYPE.CLOCK) {
      this.pins = [{ name: "CLK", dx: 44, dy: 0, isInput: false }];
    } else {
      this.pins = [
        { name: "in", dx: -44, dy: 0, isInput: null },
        { name: "out", dx: 44, dy: 0, isInput: null }
      ];
    }
  }

  getPinGlobal(pinIdx) {
    const p = this.pins[pinIdx];
    return { x: this.x + p.dx, y: this.y + p.dy };
  }

  getPinOutward(pinIdx) {
    const p = this.pins[pinIdx];
    if (Math.abs(p.dx) >= Math.abs(p.dy) && Math.abs(p.dx) > 4) {
      return { x: Math.sign(p.dx) || 1, y: 0 };
    }
    if (Math.abs(p.dy) > 4) return { x: 0, y: Math.sign(p.dy) || 1 };
    return { x: Math.sign(p.dx) || 1, y: 0 };
  }

  getBounds() {
    const t = this.type;
    if (IC_DEFS[t]) {
      return { x: this.x - 90, y: this.y - (this.icHalfH + 6), w: 180, h: (this.icHalfH + 6) * 2 };
    }
    if (t === COMP_TYPE.JUNCTION) return { x: this.x - 18, y: this.y - 18, w: 36, h: 36 };
    if (t === COMP_TYPE.DFF) return { x: this.x - 50, y: this.y - 56, w: 100, h: 112 };
    if (t === COMP_TYPE.JKFF) return { x: this.x - 50, y: this.y - 70, w: 100, h: 140 };
    if (t === COMP_TYPE.SEG7) return { x: this.x - 42, y: this.y - 52, w: 84, h: 108 };
    if (t === COMP_TYPE.LAMP) return { x: this.x - 46, y: this.y - 36, w: 92, h: 72 };
    if (t === COMP_TYPE.POWER) return { x: this.x - 44, y: this.y - 36, w: 88, h: 72 };
    return { x: this.x - 48, y: this.y - 42, w: 96, h: 84 };
  }

  hitTestPin(mx, my) {
    for (let i = 0; i < this.pins.length; i++) {
      const p = this.getPinGlobal(i);
      if (Math.hypot(mx - p.x, my - p.y) < 11) return i;
    }
    return -1;
  }

  hitTestBody(mx, my) {
    const b = this.getBounds();
    return mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h;
  }

  toggleSwitch() {
    if (this.type === COMP_TYPE.SWITCH) this.closed = !this.closed;
    else if (this.type === COMP_TYPE.SPDT) this.throwPos = this.throwPos ? 0 : 1;
  }
}

/* ===================== 导线布线与粒子 ===================== */
function inflateRect(r, pad) {
  return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
}

function segmentHitsRect(x1, y1, x2, y2, rect) {
  if (Math.abs(y1 - y2) < 1e-6) {
    const y = y1;
    if (y <= rect.y || y >= rect.y + rect.h) return false;
    const a = Math.min(x1, x2), b = Math.max(x1, x2);
    return b > rect.x && a < rect.x + rect.w;
  }
  if (Math.abs(x1 - x2) < 1e-6) {
    const x = x1;
    if (x <= rect.x || x >= rect.x + rect.w) return false;
    const a = Math.min(y1, y2), b = Math.max(y1, y2);
    return b > rect.y && a < rect.y + rect.h;
  }
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
    if (px > rect.x && px < rect.x + rect.w && py > rect.y && py < rect.y + rect.h) return true;
  }
  return false;
}

function simplifyPath(pts) {
  const clean = [];
  for (const p of pts) {
    if (!clean.length || Math.hypot(p.x - clean[clean.length - 1].x, p.y - clean[clean.length - 1].y) > 0.5) {
      clean.push({ x: p.x, y: p.y });
    }
  }
  let changed = true;
  while (changed && clean.length > 2) {
    changed = false;
    for (let i = 1; i < clean.length - 1; i++) {
      const a = clean[i - 1], b = clean[i], c = clean[i + 1];
      const collinearH = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      const collinearV = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      if (collinearH || collinearV) {
        clean.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return clean;
}

function routeWire(wire) {
  const start = wire.c1.getPinGlobal(wire.pin1);
  const end = wire.c2.getPinGlobal(wire.pin2);
  const out1 = wire.c1.getPinOutward(wire.pin1);
  const out2 = wire.c2.getPinOutward(wire.pin2);
  const STUB = 20;
  const s1 = { x: start.x + out1.x * STUB, y: start.y + out1.y * STUB };
  const e1 = { x: end.x + out2.x * STUB, y: end.y + out2.y * STUB };

  const obstacles = components.map(c => inflateRect(c.getBounds(), 8));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const o of obstacles) {
    minX = Math.min(minX, o.x); minY = Math.min(minY, o.y);
    maxX = Math.max(maxX, o.x + o.w); maxY = Math.max(maxY, o.y + o.h);
  }
  if (!isFinite(minX)) { minX = Math.min(s1.x, e1.x) - 40; maxX = Math.max(s1.x, e1.x) + 40; minY = Math.min(s1.y, e1.y) - 40; maxY = Math.max(s1.y, e1.y) + 40; }

  const topY = minY - 30, bottomY = maxY + 30;
  const leftX = minX - 30, rightX = maxX + 30;
  const midX = (s1.x + e1.x) / 2, midY = (s1.y + e1.y) / 2;
  const xs = [midX, s1.x, e1.x, midX - 70, midX + 70, leftX, rightX];
  const ys = [midY, s1.y, e1.y, midY - 55, midY + 55, topY, bottomY];

  const candidates = [];
  const consider = (raw) => {
    let score = 0;
    for (let i = 0; i < raw.length - 1; i++) {
      const a = raw[i], b = raw[i + 1];
      score += Math.hypot(b.x - a.x, b.y - a.y) * 0.01;
      if (i === 0 || i === raw.length - 2) continue;
      for (const o of obstacles) {
        if (segmentHitsRect(a.x, a.y, b.x, b.y, o)) score += 1000;
      }
    }
    const pts = simplifyPath(raw);
    candidates.push({ pts, score });
  };

  if (Math.abs(s1.x - e1.x) < 1 || Math.abs(s1.y - e1.y) < 1) {
    consider([start, s1, e1, end]);
  }
  for (const x of xs) consider([start, s1, { x, y: s1.y }, { x, y: e1.y }, e1, end]);
  for (const y of ys) consider([start, s1, { x: s1.x, y }, { x: e1.x, y }, e1, end]);

  candidates.sort((a, b) => a.score - b.score);
  return candidates.length ? candidates[0].pts.map(p => [p.x, p.y]) : [[start.x, start.y], [end.x, end.y]];
}

class Wire {
  constructor(c1, p1, c2, p2) {
    this.c1 = c1; this.pin1 = p1;
    this.c2 = c2; this.pin2 = p2;
    this.current = 0;
    this.powered = false;
    this.voltage = 0;
    this._cache = null;
    this._cacheVersion = -1;
  }
  getPts() {
    if (!this._cache || this._cacheVersion !== layoutVersion) {
      this._cache = routeWire(this);
      this._cacheVersion = layoutVersion;
    }
    return this._cache;
  }
  draw() {
    const pts = this.getPts();
    if (!pts.length) return;
    const mag = Math.abs(this.current || 0);
    const glow = this.powered ? clamp(mag / 0.07, 0.25, 1) : 0;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = this.powered ? 2.6 + glow * 1.1 : 2.4;
    ctx.strokeStyle = this.powered ? "#22d3ee" : "#43536d";
    if (this.powered) {
      ctx.shadowColor = "rgba(34,211,238,0.85)";
      ctx.shadowBlur = 8 + glow * 8;
    } else {
      ctx.shadowBlur = 0;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  hitTest(mx, my) {
    const pts = this.getPts();
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const A = mx - x0, B = my - y0, C = x1 - x0, D = y1 - y0;
      const dot = A * C + B * D, lenSq = C * C + D * D;
      if (lenSq === 0) continue;
      const t = dot / lenSq;
      if (t < 0 || t > 1) continue;
      if (Math.hypot(mx - (x0 + t * C), my - (y0 + t * D)) < 9) return true;
    }
    return false;
  }
}

class Particle {
  constructor(wire, progress) {
    this.wire = wire;
    this.progress = progress;
    this.radius = 2.4 + Math.random() * 1.3;
    this.speedJitter = 0.82 + Math.random() * 0.36;
  }
  update(dt) {
    const current = this.wire.current || 0;
    const mag = Math.abs(current);
    if (mag < 1e-5) return;
    const dir = current >= 0 ? 1 : -1;
    const speed = (0.10 + 0.48 * Math.min(1, mag / 0.06)) * this.speedJitter;
    this.progress += dir * speed * dt;
    this.progress = ((this.progress % 1) + 1) % 1;
  }
  getPos() {
    const pts = this.wire.getPts();
    if (!pts.length) return [0, 0];
    let total = 0;
    const lens = [];
    for (let i = 1; i < pts.length; i++) {
      const len = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      lens.push(len);
      total += len;
    }
    if (total < 1e-6) return pts[0];
    const target = clamp(this.progress, 0, 1) * total;
    let acc = 0;
    for (let i = 0; i < lens.length; i++) {
      if (target <= acc + lens[i]) {
        const f = lens[i] < 1e-9 ? 0 : (target - acc) / lens[i];
        return [
          pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f,
          pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f
        ];
      }
      acc += lens[i];
    }
    return pts[pts.length - 1];
  }
}

/* ===================== 电路求解（节点电压法） ===================== */
function solveLinear(A, b, n) {
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(A[r][col]);
      if (v > best) { best = v; pivot = r; }
    }
    if (pivot !== col) {
      const tmp = A[pivot]; A[pivot] = A[col]; A[col] = tmp;
      const tb = b[pivot]; b[pivot] = b[col]; b[col] = tb;
    }
    const pv = Math.abs(A[col][col]) < 1e-15 ? (A[col][col] = 1e-15) : A[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = A[r][col] / pv;
      if (Math.abs(factor) < 1e-18) continue;
      A[r][col] = 0;
      for (let c = col + 1; c < n; c++) A[r][c] -= factor * A[col][c];
      b[r] -= factor * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = b[i];
    for (let j = i + 1; j < n; j++) sum -= A[i][j] * x[j];
    const diag = Math.abs(A[i][i]) < 1e-15 ? 1e-15 : A[i][i];
    x[i] = sum / diag;
  }
  return x;
}

function buildAndSolve(getNode, n, scales) {
  const size = n;
  if (size === 0) return [0];
  const A = Array.from({ length: size }, () => new Float64Array(size));
  const rhs = new Float64Array(size);

  const addCond = (a, b, g) => {
    if (a === b || !isFinite(g) || g <= 0) return;
    if (a > 0) { A[a - 1][a - 1] += g; if (b > 0) A[a - 1][b - 1] -= g; }
    if (b > 0) { A[b - 1][b - 1] += g; if (a > 0) A[b - 1][a - 1] -= g; }
  };
  const addInj = (a, b, i) => {
    if (!isFinite(i)) return;
    if (a > 0) rhs[a - 1] += i;
    if (b > 0) rhs[b - 1] -= i;
  };
  const addThevenin = (node, vth, r) => {
    const g = 1 / r;
    addCond(node, 0, g);
    addInj(node, 0, g * vth);
  };

  for (let i = 0; i < size; i++) A[i][i] += G_LEAK;

  for (const c of components) {
    const t = c.type;
    if (t === COMP_TYPE.POWER) {
      const pn = getNode(c, 0);
      const vth = c.volt * (scales.get(c) ?? 1);
      addCond(pn, 0, 1 / R_POWER_INT);
      addInj(pn, 0, vth / R_POWER_INT);
    } else if (t === COMP_TYPE.SWITCH) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / (c.closed ? R_SWITCH_ON : R_SWITCH_OFF));
    } else if (t === COMP_TYPE.SPDT) {
      const sel = c.throwPos === 0 ? 1 : 2;
      addCond(getNode(c, 0), getNode(c, sel), 1 / R_SWITCH_ON);
    } else if (t === COMP_TYPE.RESISTOR || t === COMP_TYPE.POT) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / Math.max(0.01, c.resistance));
    } else if (t === COMP_TYPE.LAMP) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / R_LAMP);
    } else if (t === COMP_TYPE.DIODE) {
      const a = getNode(c, 0), k = getNode(c, 1);
      if (c.diodeOn) {
        const g = 1 / DIODE_RON;
        addCond(a, k, g);
        addInj(a, k, g * DIODE_VF);
      } else {
        addCond(a, k, 1 / DIODE_ROFF);
      }
    } else if (t === COMP_TYPE.LED) {
      const a = getNode(c, 0), k = getNode(c, 1);
      if (c.ledOn) {
        const g = 1 / LED_RON;
        addCond(a, k, g);
        addInj(a, k, g * LED_VF);
      } else {
        addCond(a, k, 1 / LED_ROFF);
      }
    } else if (t === COMP_TYPE.BUZZER) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / R_BUZZER);
    } else if (t === COMP_TYPE.AMMETER) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / R_AMMETER);
    } else if (t === COMP_TYPE.VOLTMETER) {
      addCond(getNode(c, 0), getNode(c, 1), 1 / R_VOLTMETER);
    } else if (t === COMP_TYPE.NPN) {
      const b = getNode(c, 0), col = getNode(c, 1), e = getNode(c, 2);
      addCond(b, 0, 1 / R_PULLDOWN);
      addCond(col, e, 1 / (c.npnOn ? NPN_RON : NPN_ROFF));
    } else if (GATE_SET.has(t)) {
      for (let i = 0; i < c.pins.length; i++) {
        if (c.pins[i].isInput === true) addCond(getNode(c, i), 0, 1 / R_PULLDOWN);
        else if (c.pins[i].isInput === false) addThevenin(getNode(c, i), c.logicOut ? DIGITAL_VH : 0, LOGIC_ROUT);
      }
    } else if (IC_SET.has(t)) {
      for (let i = 0; i < c.pins.length; i++) {
        if (c.pins[i].isInput === true) addCond(getNode(c, i), 0, 1 / R_PULLDOWN);
        else addThevenin(getNode(c, i), (c.icOut && c.icOut[i]) ? DIGITAL_VH : 0, LOGIC_ROUT);
      }
    } else if (t === COMP_TYPE.DFF || t === COMP_TYPE.JKFF) {
      for (let i = 0; i < c.pins.length; i++) {
        if (c.pins[i].isInput === true) addCond(getNode(c, i), 0, 1 / R_PULLDOWN);
        else if (c.pins[i].isInput === false) {
          const v = c.pins[i].name === "Q" ? (c.Q ? DIGITAL_VH : 0) : (c.Qn ? DIGITAL_VH : 0);
          addThevenin(getNode(c, i), v, LOGIC_ROUT);
        }
      }
    } else if (t === COMP_TYPE.SEG7) {
      for (let i = 0; i < c.pins.length; i++) addCond(getNode(c, i), 0, 1 / R_PULLDOWN);
    } else if (t === COMP_TYPE.CLOCK) {
      addThevenin(getNode(c, 0), c.clockState ? DIGITAL_VH : 0, LOGIC_ROUT);
    }
  }

  for (const w of wires) {
    addCond(getNode(w.c1, w.pin1), getNode(w.c2, w.pin2), 1 / R_WIRE);
  }

  const sol = solveLinear(A, rhs, size);
  const out = new Array(size + 1).fill(0);
  for (let i = 1; i <= size; i++) out[i] = sol[i - 1] || 0;
  return out;
}

function solveNetwork() {
  const powerSources = components.filter(c => c.type === COMP_TYPE.POWER);
  const nodeMap = new Map();
  let nextNode = 1;
  const getNode = (c, pi) => {
    if (c.type === COMP_TYPE.POWER && pi === 1) return 0;
    const key = c.uid + ":" + pi;
    let idx = nodeMap.get(key);
    if (idx === undefined) { idx = nextNode++; nodeMap.set(key, idx); }
    return idx;
  };
  for (const c of components) {
    for (let i = 0; i < c.pins.length; i++) getNode(c, i);
  }
  const n = nextNode - 1;
  const scales = new Map();
  for (const p of powerSources) scales.set(p, 1);
  let nodeVolts = new Array(nextNode).fill(0);

  for (let attempt = 0; attempt < 8; attempt++) {
    nodeVolts = buildAndSolve(getNode, n, scales);
    let adjusted = false;
    for (const p of powerSources) {
      const pn = getNode(p, 0);
      const vth = p.volt * (scales.get(p) ?? 1);
      const vp = nodeVolts[pn] || 0;
      const I = (vth - vp) / R_POWER_INT;
      const limit = Math.abs(p.currentMax);
      if (limit > 0 && Math.abs(I) > limit * 1.0005) {
        scales.set(p, (scales.get(p) ?? 1) * (limit / Math.abs(I)));
        adjusted = true;
      }
    }
    if (!adjusted) break;
  }

  for (const c of components) {
    for (let i = 0; i < c.pins.length; i++) {
      c.pinVolt[i] = nodeVolts[getNode(c, i)] || 0;
    }
  }

  for (const p of powerSources) {
    const pn = getNode(p, 0);
    const scale = scales.get(p) ?? 1;
    const vth = p.volt * scale;
    const vp = nodeVolts[pn] || 0;
    p.terminalVolt = vp;
    p.powerCurrent = (vth - vp) / R_POWER_INT;
    p.limited = scale < 0.999;
  }

  for (const c of components) {
    if (c.type === COMP_TYPE.RESISTOR || c.type === COMP_TYPE.POT) {
      c.current = (c.pinVolt[0] - c.pinVolt[1]) / Math.max(0.01, c.resistance);
    } else if (c.type === COMP_TYPE.LAMP) {
      const dv = c.pinVolt[0] - c.pinVolt[1];
      c.current = dv / R_LAMP;
      c.lampVoltage = Math.abs(dv);
    } else if (c.type === COMP_TYPE.DIODE) {
      c.current = c.diodeOn ? Math.max(0, (c.pinVolt[0] - c.pinVolt[1] - DIODE_VF) / DIODE_RON) : 0;
    } else if (c.type === COMP_TYPE.LED) {
      c.current = c.ledOn ? Math.max(0, (c.pinVolt[0] - c.pinVolt[1] - LED_VF) / LED_RON) : 0;
    } else if (c.type === COMP_TYPE.BUZZER) {
      const dv = c.pinVolt[0] - c.pinVolt[1];
      c.current = dv / R_BUZZER;
      c.buzzerOn = Math.abs(dv) > BUZZER_ON_V;
    } else if (c.type === COMP_TYPE.AMMETER) {
      c.current = (c.pinVolt[0] - c.pinVolt[1]) / R_AMMETER;
    } else if (c.type === COMP_TYPE.VOLTMETER) {
      c.current = 0;
    } else if (c.type === COMP_TYPE.SWITCH) {
      c.current = c.closed ? (c.pinVolt[0] - c.pinVolt[1]) / R_SWITCH_ON : 0;
    } else if (c.type === COMP_TYPE.SPDT) {
      const sel = c.throwPos === 0 ? 1 : 2;
      c.current = (c.pinVolt[0] - c.pinVolt[sel]) / R_SWITCH_ON;
    } else if (c.type === COMP_TYPE.NPN) {
      c.current = c.npnOn ? Math.max(0, (c.pinVolt[1] - c.pinVolt[2]) / NPN_RON) : 0;
    }
  }

  for (const w of wires) {
    const a = getNode(w.c1, w.pin1), b = getNode(w.c2, w.pin2);
    const va = nodeVolts[a] || 0, vb = nodeVolts[b] || 0;
    w.current = (va - vb) / R_WIRE;
    w.voltage = (va + vb) / 2;
    w.powered = Math.abs(w.current) > 0.001;
  }
}

function pinHigh(c, idx) {
  return (c.pinVolt[idx] || 0) > DIGITAL_THRESHOLD;
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return len;
}

function syncParticles() {
  const active = new Set(wires);
  const grouped = new Map();
  for (const p of particles) {
    if (!active.has(p.wire)) continue;
    if (!grouped.has(p.wire)) grouped.set(p.wire, []);
    grouped.get(p.wire).push(p);
  }
  const next = [];
  for (const w of wires) {
    const existing = grouped.get(w) || [];
    const len = polylineLength(w.getPts());
    const desired = w.powered ? clamp(Math.round(len / 55), 2, 8) : 0;
    const keep = existing.slice(0, desired);
    for (let i = keep.length; i < desired; i++) {
      keep.push(new Particle(w, (i + 0.35 + Math.random() * 0.3) / desired));
    }
    for (const p of keep) next.push(p);
  }
  particles = next;
}

function simulate() {
  for (let round = 0; round < 16; round++) {
    solveNetwork();
    let changed = false;

    for (const c of components) {
      if (!GATE_SET.has(c.type)) continue;
      const a = pinHigh(c, 0) ? 1 : 0;
      const t = c.type;
      let out = 0;
      if (t === COMP_TYPE.NOT) out = a ? 0 : 1;
      else if (t === COMP_TYPE.BUF) out = a;
      else {
        const b = pinHigh(c, 1) ? 1 : 0;
        if (t === COMP_TYPE.AND) out = (a && b) ? 1 : 0;
        else if (t === COMP_TYPE.OR) out = (a || b) ? 1 : 0;
        else if (t === COMP_TYPE.XOR) out = a !== b ? 1 : 0;
        else if (t === COMP_TYPE.NAND) out = (a && b) ? 0 : 1;
        else if (t === COMP_TYPE.NOR) out = (a || b) ? 0 : 1;
        else if (t === COMP_TYPE.XNOR) out = a === b ? 1 : 0;
      }
      if (out !== c.logicOut) { c.logicOut = out; changed = true; }
    }

    for (const c of components) {
      if (!IC_SET.has(c.type)) continue;
      const idx = c.pinIndex;
      if (!idx) continue;
      if (!c.icOut || c.icOut.length !== c.pins.length) c.icOut = new Array(c.pins.length).fill(0);
      const P = (name) => pinHigh(c, idx[name]) ? 1 : 0;
      const setOut = (name, v) => {
        const i = idx[name];
        const b = v ? 1 : 0;
        if (c.icOut[i] !== b) { c.icOut[i] = b; changed = true; }
      };
      const gateFn = IC_GATE_FUNCS[c.type];
      if (gateFn) {
        for (let g = 1; g <= 4; g++) setOut(g + "Y", gateFn(P(g + "A"), P(g + "B")));
      } else if (c.type === COMP_TYPE.IC7404) {
        for (let n = 1; n <= 6; n++) setOut(n + "Y", P(n + "A") ? 0 : 1);
      } else if (c.type === COMP_TYPE.IC74138) {
        const en = P("G1") && !P("G2A") && !P("G2B");
        const sel = (P("C") << 2) | (P("B") << 1) | P("A");
        for (let i = 0; i < 8; i++) setOut("Y" + i, en ? (i === sel ? 0 : 1) : 1);
        c.icInfo = en ? `Y${sel} 有效` : "禁止 (Y=1)";
      } else if (c.type === COMP_TYPE.IC74161) {
        const CLK = P("CLK"), RST = P("RST"), LOAD = P("LOAD");
        const firstClock = c.clkPrev === -1;
        const rising = !firstClock && c.clkPrev === 0 && CLK === 1;
        if (RST) {
          if (c.icState !== 0) { c.icState = 0; changed = true; }
        } else if (rising) {
          let next;
          if (LOAD) {
            next = 0;
            for (let i = 0; i < 4; i++) if (P("D" + i)) next |= (1 << i);
          } else {
            next = (c.icState + 1) & 0xF;
          }
          if (next !== c.icState) { c.icState = next; changed = true; }
        }
        c.clkPrev = CLK;
        for (let i = 0; i < 4; i++) setOut("Q" + i, (c.icState >> i) & 1);
        setOut("RCO", c.icState === 15 ? 1 : 0);
        c.icInfo = `Q=${c.icState} (${c.icState.toString(16).toUpperCase()})`;
      } else if (c.type === COMP_TYPE.IC74283) {
        let A = 0, B = 0;
        for (let i = 0; i < 4; i++) {
          if (P("A" + (i + 1))) A |= (1 << i);
          if (P("B" + (i + 1))) B |= (1 << i);
        }
        const sum = A + B + P("C0");
        for (let i = 0; i < 4; i++) setOut("S" + (i + 1), (sum >> i) & 1);
        setOut("C4", (sum >> 4) & 1);
        c.icInfo = `${A}+${B}+${P("C0")}=${sum}`;
      }
    }

    for (const c of components) {
      if (c.type === COMP_TYPE.DFF) {
        const D = pinHigh(c, 0) ? 1 : 0;
        const CLK = pinHigh(c, 1) ? 1 : 0;
        const SET = pinHigh(c, 2) ? 1 : 0;
        const RST = pinHigh(c, 3) ? 1 : 0;
        const firstClock = c.clkPrev === -1;
        const rising = !firstClock && c.clkPrev === 0 && CLK === 1;
        const oldQ = c.Q, oldQn = c.Qn;
        if (RST) { c.Q = 0; c.Qn = 1; }
        else if (SET) { c.Q = 1; c.Qn = 0; }
        else if (rising) { c.Q = D; c.Qn = D ? 0 : 1; }
        c.clkPrev = CLK;
        if (c.Q !== oldQ || c.Qn !== oldQn) changed = true;
      } else if (c.type === COMP_TYPE.JKFF) {
        const J = pinHigh(c, 0) ? 1 : 0;
        const K = pinHigh(c, 1) ? 1 : 0;
        const CLK = pinHigh(c, 2) ? 1 : 0;
        const SET = pinHigh(c, 3) ? 1 : 0;
        const RST = pinHigh(c, 4) ? 1 : 0;
        const firstClock = c.clkPrev === -1;
        const rising = !firstClock && c.clkPrev === 0 && CLK === 1;
        const oldQ = c.Q, oldQn = c.Qn;
        if (RST) { c.Q = 0; c.Qn = 1; }
        else if (SET) { c.Q = 1; c.Qn = 0; }
        else if (rising) {
          if (J === 1 && K === 0) c.Q = 1;
          else if (J === 0 && K === 1) c.Q = 0;
          else if (J === 1 && K === 1) c.Q = c.Q ? 0 : 1;
          c.Qn = c.Q ? 0 : 1;
        }
        c.clkPrev = CLK;
        if (c.Q !== oldQ || c.Qn !== oldQn) changed = true;
      }
    }

    for (const c of components) {
      if (c.type === COMP_TYPE.DIODE) {
        const dv = (c.pinVolt[0] || 0) - (c.pinVolt[1] || 0);
        if (!c.diodeOn && dv > DIODE_VF) { c.diodeOn = true; changed = true; }
        else if (c.diodeOn && dv < DIODE_VF - 0.2) { c.diodeOn = false; changed = true; }
      } else if (c.type === COMP_TYPE.LED) {
        const dv = (c.pinVolt[0] || 0) - (c.pinVolt[1] || 0);
        if (!c.ledOn && dv > LED_VF) { c.ledOn = true; changed = true; }
        else if (c.ledOn && dv < LED_VF - 0.2) { c.ledOn = false; changed = true; }
      } else if (c.type === COMP_TYPE.NPN) {
        const want = ((c.pinVolt[0] || 0) - (c.pinVolt[2] || 0)) > 0.65;
        if (want !== c.npnOn) { c.npnOn = want; changed = true; }
      }
    }

    if (!changed) break;
  }

  solveNetwork();

  for (const c of components) {
    if (c.type !== COMP_TYPE.SEG7) continue;
    const d0 = pinHigh(c, 0) ? 1 : 0;
    const d1 = pinHigh(c, 1) ? 2 : 0;
    const d2 = pinHigh(c, 2) ? 4 : 0;
    const d3 = pinHigh(c, 3) ? 8 : 0;
    c.hexVal = d3 | d2 | d1 | d0;
  }

  syncParticles();
  simDirty = false;
  updateProbe();
  updateBuzzerAudio();
}

function simulateNow() {
  simulate();
}

function updateProbe() {
  if (!ui.probeInfo) return;
  const lines = [];
  const c = selectedComp;
  if (c) {
    lines.push(`选中：${TYPE_NAME[c.type] || c.type}${c.label ? "（" + c.label + "）" : ""}`);
    if (c.type === COMP_TYPE.POWER) {
      lines.push(`端电压：${c.terminalVolt.toFixed(2)} V`);
      lines.push(`输出电流：${formatCurrent(c.powerCurrent)}`);
      lines.push(c.limited ? "状态：限流保护中" : "状态：正常");
    } else if (c.type === COMP_TYPE.SWITCH) {
      lines.push(`状态：${c.closed ? "闭合 ON" : "断开 OFF"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.SPDT) {
      lines.push(`位置：${c.throwPos === 0 ? "L 路接通" : "R 路接通"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.LAMP) {
      const pct = clamp(c.lampVoltage / LAMP_RATED_V, 0, 1) * 100;
      lines.push(`电压：${c.lampVoltage.toFixed(2)} V`);
      lines.push(`亮度：${pct.toFixed(0)}%`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.RESISTOR || c.type === COMP_TYPE.POT) {
      lines.push(`阻值：${c.resistance} Ω`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.DIODE) {
      lines.push(`状态：${c.diodeOn ? "正向导通" : "截止"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.LED) {
      lines.push(`状态：${c.ledOn ? "导通发光" : "截止"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.BUZZER) {
      lines.push(`状态：${c.buzzerOn ? "发声" : "静音"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.AMMETER) {
      lines.push(`读数：${formatCurrent(c.current)}`);
    } else if (c.type === COMP_TYPE.VOLTMETER) {
      lines.push(`读数：${Math.abs((c.pinVolt[0] || 0) - (c.pinVolt[1] || 0)).toFixed(2)} V`);
    } else if (c.type === COMP_TYPE.NPN) {
      lines.push(`状态：${c.npnOn ? "导通" : "截止"}`);
      lines.push(`电流：${formatCurrent(c.current)}`);
    } else if (GATE_SET.has(c.type)) {
      lines.push(`输出逻辑：${c.logicOut}（${c.logicOut ? "5V 高电平" : "0V 低电平"}）`);
      if (c.pins.length >= 2) lines.push(`输入：${pinHigh(c, 0) ? 1 : 0}${(c.type === COMP_TYPE.NOT || c.type === COMP_TYPE.BUF) ? "" : " / " + (pinHigh(c, 1) ? 1 : 0)}`);
    } else if (IC_SET.has(c.type)) {
      const def = IC_DEFS[c.type];
      lines.push(`型号：${def.title} · ${def.subtitle}`);
      lines.push("供电：逻辑 5V（隐含供电简化模型）");
      if (c.icInfo) lines.push(`状态：${c.icInfo}`);
      const outs = [];
      for (let i = 0; i < c.pins.length; i++) {
        if (c.pins[i].isInput === false) outs.push(`${c.pins[i].name}=${c.icOut[i] ? 1 : 0}`);
      }
      lines.push(`输出：${outs.join(" ")}`);
    } else if (c.type === COMP_TYPE.DFF || c.type === COMP_TYPE.JKFF) {
      lines.push(`Q = ${c.Q}，Qn = ${c.Qn}`);
      lines.push(`时钟：${c.clkPrev ? "高电平" : "低电平"}`);
    } else if (c.type === COMP_TYPE.SEG7) {
      lines.push(`显示：${c.hexVal.toString(16).toUpperCase()}`);
      lines.push(`二进制：${c.hexVal.toString(2).padStart(4, "0")}`);
    } else if (c.type === COMP_TYPE.CLOCK) {
      lines.push(`输出：${c.clockState}（周期 ${c.clockPeriod} ms）`);
    }
  } else {
    const activeWires = wires.filter(w => w.powered).length;
    const litLamps = components.filter(x => x.type === COMP_TYPE.LAMP && x.lampVoltage > 0.25).length;
    lines.push(`元件 ${components.length} · 导线 ${wires.length}`);
    lines.push(`导通导线：${activeWires} / ${wires.length}`);
    lines.push(`粒子：${particles.length} · 点亮灯泡：${litLamps}`);
    lines.push("点击元件查看实时状态");
  }
  ui.probeInfo.textContent = lines.join("\n");
}

/* ===================== 鼠标探针 ===================== */
const LA_COLORS = ["#4ade80", "#facc15", "#22d3ee", "#f472b6", "#a78bfa", "#fb923c", "#34d399", "#e879f9"];

function getCompDisplayName(c) {
  return c.label || TYPE_NAME[c.type] || c.type;
}

function getTargetName(target) {
  if (!target) return "";
  if (target.kind === "pin") {
    const c = target.comp;
    const pn = c.pins[target.pinIdx] ? c.pins[target.pinIdx].name : "?";
    return `${getCompDisplayName(c)} · ${pn}`;
  }
  if (target.kind === "wire") {
    const idx = wires.indexOf(target.wire);
    return idx >= 0 ? `导线 #${idx + 1}` : "导线";
  }
  if (target.kind === "comp") return getCompDisplayName(target.comp);
  return "";
}

function isTargetValid(target) {
  if (!target) return false;
  if (target.kind === "wire") return wires.includes(target.wire);
  return components.includes(target.comp);
}

function findProbeTarget(mx, my) {
  for (let ci = components.length - 1; ci >= 0; ci--) {
    const c = components[ci];
    const pid = c.hitTestPin(mx, my);
    if (pid >= 0) return { kind: "pin", comp: c, pinIdx: pid };
  }
  for (let i = wires.length - 1; i >= 0; i--) {
    if (wires[i].hitTest(mx, my)) return { kind: "wire", wire: wires[i] };
  }
  for (let ci = components.length - 1; ci >= 0; ci--) {
    const c = components[ci];
    if (c.hitTestBody(mx, my)) return { kind: "comp", comp: c };
  }
  return null;
}

function readTargetVoltage(target) {
  if (!target) return 0;
  if (target.kind === "pin") return target.comp.pinVolt[target.pinIdx] || 0;
  if (target.kind === "wire") return target.wire.voltage || 0;
  if (target.kind === "comp") {
    const c = target.comp;
    if (c.pins.length > 1) return (c.pinVolt[0] || 0) - (c.pinVolt[1] || 0);
    return c.pinVolt[0] || 0;
  }
  return 0;
}

function getTargetCurrent(target) {
  if (!target) return null;
  if (target.kind === "wire") return target.wire.current || 0;
  if (target.kind === "pin") {
    const c = target.comp, idx = target.pinIdx;
    let sum = 0;
    for (const w of wires) {
      if (w.c1 === c && w.pin1 === idx) sum += w.current || 0;
      else if (w.c2 === c && w.pin2 === idx) sum -= w.current || 0;
    }
    return sum;
  }
  if (target.kind === "comp") {
    const c = target.comp;
    if (c.type === COMP_TYPE.POWER) return c.powerCurrent || 0;
    if (c.type === COMP_TYPE.JUNCTION) return getTargetCurrent({ kind: "pin", comp: c, pinIdx: 0 });
    if (GATE_SET.has(c.type) || IC_SET.has(c.type)) return null;
    if (c.type === COMP_TYPE.DFF || c.type === COMP_TYPE.JKFF ||
      c.type === COMP_TYPE.SEG7 || c.type === COMP_TYPE.CLOCK) return null;
    return typeof c.current === "number" ? c.current : null;
  }
  return null;
}

function getTargetResistance(target) {
  if (!target) return null;
  if (target.kind === "wire") return { r: R_WIRE, note: "导线等效电阻" };
  const c = target.kind === "comp" ? target.comp : target.comp;
  if (!c) return null;
  if (c.type === COMP_TYPE.RESISTOR) return { r: c.resistance, note: "定值电阻" };
  if (c.type === COMP_TYPE.POT) return { r: c.resistance, note: "可变电阻设定值" };
  if (c.type === COMP_TYPE.LAMP) return { r: R_LAMP, note: "灯泡等效电阻" };
  if (c.type === COMP_TYPE.BUZZER) return { r: R_BUZZER, note: "蜂鸣器等效电阻" };
  if (c.type === COMP_TYPE.AMMETER) return { r: R_AMMETER, note: "电流表内阻" };
  if (c.type === COMP_TYPE.VOLTMETER) return { r: R_VOLTMETER, note: "电压表内阻" };
  if (c.type === COMP_TYPE.SWITCH) return c.closed ? { r: R_SWITCH_ON, note: "开关闭合" } : { r: Infinity, note: "开关断开" };
  if (c.type === COMP_TYPE.SPDT) return { r: R_SWITCH_ON, note: "当前接通支路" };
  if (c.type === COMP_TYPE.LED) return c.ledOn ? { r: LED_RON, note: "LED 正向导通" } : { r: Infinity, note: "LED 截止" };
  if (c.type === COMP_TYPE.DIODE) return c.diodeOn ? { r: DIODE_RON, note: "二极管正向导通" } : { r: Infinity, note: "二极管截止" };
  if (c.type === COMP_TYPE.NPN) return c.npnOn ? { r: NPN_RON, note: "三极管导通" } : { r: Infinity, note: "三极管截止" };
  return null;
}

function getContinuityState(target) {
  if (target && target.kind === "comp" && target.comp.type === COMP_TYPE.POWER) {
    return { ok: false, note: "电源不可做通断测试" };
  }
  const info = getTargetResistance(target);
  if (!info || info.r == null || !isFinite(info.r) || info.r >= 1000) {
    return { ok: false, note: info && info.note ? info.note : "阻值过大或开路" };
  }
  const rp = formatResistanceParts(info.r);
  return { ok: true, note: `${info.note || ""} · ${rp.text} ${rp.unit}` };
}

function formatCurrentParts(amps) {
  const sign = amps < 0 ? "-" : "";
  const a = Math.abs(amps);
  if (a >= 1) return { text: sign + a.toFixed(2), unit: "A" };
  if (a >= 0.001) return { text: sign + (a * 1000).toFixed(1), unit: "mA" };
  if (a >= 1e-6) return { text: sign + (a * 1e6).toFixed(1), unit: "µA" };
  return { text: "0.0", unit: "mA" };
}

function formatResistanceParts(r) {
  if (!isFinite(r)) return { text: "OL", unit: "" };
  if (r >= 1e6) return { text: (r / 1e6).toFixed(2), unit: "MΩ" };
  if (r >= 1000) return { text: (r / 1000).toFixed(2), unit: "kΩ" };
  if (r >= 1) return { text: String(Math.round(r * 100) / 100), unit: "Ω" };
  return { text: r.toFixed(2), unit: "Ω" };
}

function buildProbeTooltip(target) {
  if (!target) return "";
  const lines = [];
  const name = getTargetName(target);
  if (target.kind === "pin") {
    const c = target.comp, idx = target.pinIdx;
    const v = c.pinVolt[idx] || 0;
    lines.push(`探针：${name}`);
    lines.push(`节点电压：${v.toFixed(2)} V`);
    lines.push(`逻辑电平：${v > DIGITAL_THRESHOLD ? "高 H (1)" : "低 L (0)"}`);
    const cur = getTargetCurrent(target);
    if (cur !== null) lines.push(`引脚电流：${formatCurrent(cur)}`);
    if (GATE_SET.has(c.type) && c.pins[idx].isInput === false) lines.push(`门输出：${c.logicOut}`);
    if (IC_SET.has(c.type)) {
      const def = IC_DEFS[c.type];
      lines.push(`芯片：${def.title} · ${def.subtitle}`);
      if (c.icInfo) lines.push(`状态：${c.icInfo}`);
    }
  } else if (target.kind === "wire") {
    const w = target.wire;
    const v = w.voltage || 0;
    lines.push(`探针：${name}`);
    lines.push(`导线电压：${v.toFixed(2)} V`);
    lines.push(`电流：${formatCurrent(w.current)}${Math.abs(w.current) > 1e-4 ? (w.current >= 0 ? "（正向 →）" : "（反向 ←）") : ""}`);
    lines.push(`逻辑电平：${v > DIGITAL_THRESHOLD ? "高 H (1)" : "低 L (0)"}`);
  } else {
    const c = target.comp;
    lines.push(`探针：${name}`);
    lines.push(`类型：${TYPE_NAME[c.type] || c.type}`);
    if (c.pins.length >= 2) {
      const dv = (c.pinVolt[0] || 0) - (c.pinVolt[1] || 0);
      lines.push(`两端电压：${dv.toFixed(2)} V`);
    }
    const cur = getTargetCurrent(target);
    if (cur !== null) lines.push(`电流：${formatCurrent(cur)}`);
    if (c.type === COMP_TYPE.LAMP) {
      lines.push(`亮度：${(clamp(c.lampVoltage / LAMP_RATED_V, 0, 1) * 100).toFixed(0)}%`);
    } else if (GATE_SET.has(c.type)) {
      lines.push(`输出：${c.logicOut}（${c.logicOut ? "5V" : "0V"}）`);
    } else if (IC_SET.has(c.type)) {
      lines.push(`型号：${IC_DEFS[c.type].title} · ${IC_DEFS[c.type].subtitle}`);
      if (c.icInfo) lines.push(`状态：${c.icInfo}`);
    } else if (c.type === COMP_TYPE.DFF || c.type === COMP_TYPE.JKFF) {
      lines.push(`Q=${c.Q} · Qn=${c.Qn}`);
    } else if (c.type === COMP_TYPE.SEG7) {
      lines.push(`显示：${c.hexVal.toString(16).toUpperCase()}`);
    } else if (c.type === COMP_TYPE.CLOCK) {
      lines.push(`时钟输出：${c.clockState}（周期 ${c.clockPeriod} ms）`);
    } else if (c.type === COMP_TYPE.POWER) {
      lines.push(`限流状态：${c.limited ? "限流保护中" : "正常"}`);
    }
  }
  return lines.join("\n");
}

function updateProbeTooltipDom(target) {
  const tip = ui.probeTooltip;
  if (!tip) return;
  if (!target || !hoverActive || dragComp || dragWire) {
    tip.hidden = true;
    return;
  }
  let text = buildProbeTooltip(target);
  if (bindRequest) {
    const dest = bindRequest === "scope1" ? "示波器 CH1" : bindRequest === "scope2" ? "示波器 CH2" : "逻辑分析仪";
    text = `点击绑定到 ${dest}\n` + text;
  }
  tip.textContent = text;
  tip.hidden = false;
  const wrap = $("canvasWrap");
  if (!wrap) return;
  const wrapRect = wrap.getBoundingClientRect();
  const canvasRect = canvas.getBoundingClientRect();
  let left = canvasRect.left - wrapRect.left + hoverMouse.x + 16;
  let top = canvasRect.top - wrapRect.top + hoverMouse.y + 16;
  left = Math.max(8, Math.min(left, wrapRect.width - tip.offsetWidth - 8));
  top = Math.max(8, Math.min(top, wrapRect.height - tip.offsetHeight - 8));
  tip.style.left = left + "px";
  tip.style.top = top + "px";
}

function updateHoverProbeFrame() {
  let target = null;
  if (hoverActive && !dragComp && !dragWire) {
    target = findProbeTarget(hoverMouse.x, hoverMouse.y);
  }
  if (target && isTargetValid(target)) lastProbeTarget = target;
  if (lastProbeTarget && !isTargetValid(lastProbeTarget)) lastProbeTarget = null;
  activeProbeTarget = (probeEnabled || bindRequest) ? target : null;
  updateProbeTooltipDom(activeProbeTarget);
  if (ui.probeTooltip && (!probeEnabled && !bindRequest)) ui.probeTooltip.hidden = true;
}

function drawProbeHighlight(target) {
  if (!target) return;
  ctx.save();
  const color = bindRequest ? "#f472b6" : "#fde047";
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  if (target.kind === "pin") {
    const gp = target.comp.getPinGlobal(target.pinIdx);
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(gp.x, gp.y, 10, 0, Math.PI * 2); ctx.stroke();
  } else if (target.kind === "wire") {
    const pts = target.wire.getPts();
    if (pts.length) {
      ctx.lineWidth = 5;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
  } else if (target.kind === "comp") {
    const b = target.comp.getBounds();
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
  }
  ctx.restore();
}

/* ===================== 仪器面板：万用表 / 示波器 / 逻辑分析仪 ===================== */
function fitInstrumentCanvas(cv) {
  if (!cv) return;
  const w = Math.max(300, Math.floor(cv.clientWidth || 600));
  const h = Math.max(110, Math.floor(cv.clientHeight || 140));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
}

function resizeInstrumentCanvases() {
  fitInstrumentCanvas(ui.scopeCanvas);
  fitInstrumentCanvas(ui.laCanvas);
}

function drawEllipsisText(g, text, x, y, maxW) {
  if (g.measureText(text).width <= maxW) { g.fillText(text, x, y); return; }
  let t = text;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  g.fillText(t + "…", x, y);
}

function updateDockHint() {
  if (!ui.dockHint) return;
  if (bindRequest === "scope1") ui.dockHint.textContent = "请点击画布中的引脚 / 导线 / 元件，将其绑定到示波器 CH1（Esc 取消）";
  else if (bindRequest === "scope2") ui.dockHint.textContent = "请点击画布中的引脚 / 导线 / 元件，将其绑定到示波器 CH2（Esc 取消）";
  else if (bindRequest === "la") ui.dockHint.textContent = "请点击画布中的引脚 / 导线 / 元件，添加为逻辑分析仪探针（Esc 取消）";
  else ui.dockHint.textContent = "鼠标探针：悬停在引脚 / 导线 / 元件上即可测量";
}

function updateBindButtons() {
  if (ui.btnBindCh1) ui.btnBindCh1.classList.toggle("active", bindRequest === "scope1");
  if (ui.btnBindCh2) ui.btnBindCh2.classList.toggle("active", bindRequest === "scope2");
  if (ui.btnAddLaProbe) ui.btnAddLaProbe.classList.toggle("active", bindRequest === "la");
}

function setBindRequest(req) {
  bindRequest = req;
  updateBindButtons();
  updateDockHint();
  render();
}

function updateScopeLabels() {
  const names = scopeChannels.map(ch => ch.target && isTargetValid(ch.target) ? getTargetName(ch.target) : "未绑定探针");
  if (ui.scopeCh1Label) ui.scopeCh1Label.textContent = names[0];
  if (ui.scopeCh2Label) ui.scopeCh2Label.textContent = names[1];
}

function renderLaChannelList() {
  const box = ui.laChannelList;
  if (!box) return;
  box.innerHTML = "";
  laChannels.forEach((ch, idx) => {
    const chip = document.createElement("div");
    chip.className = "la-chip";
    const dot = document.createElement("i");
    dot.className = "dot";
    dot.style.background = LA_COLORS[idx % LA_COLORS.length];
    const span = document.createElement("span");
    span.textContent = `${idx + 1}. ${ch.target && isTargetValid(ch.target) ? getTargetName(ch.target) : "已失效"}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = "移除该探针";
    btn.textContent = "×";
    btn.onclick = () => {
      const i = laChannels.findIndex(x => x.id === ch.id);
      if (i >= 0) laChannels.splice(i, 1);
      renderLaChannelList();
      render();
    };
    chip.appendChild(dot);
    chip.appendChild(span);
    chip.appendChild(btn);
    box.appendChild(chip);
  });
}

function completeBinding(target) {
  if (bindRequest === "scope1") {
    scopeChannels[0].target = target;
    scopeChannels[0].data = [];
    updateScopeLabels();
  } else if (bindRequest === "scope2") {
    scopeChannels[1].target = target;
    scopeChannels[1].data = [];
    updateScopeLabels();
  } else if (bindRequest === "la") {
    if (laChannels.length >= 8) {
      if (ui.dockHint) ui.dockHint.textContent = "逻辑分析仪最多支持 8 个探针通道";
    } else {
      laChannels.push({ id: laSeq++, target, data: [] });
      renderLaChannelList();
    }
  }
  bindRequest = null;
  updateBindButtons();
  updateDockHint();
  render();
}

function sampleInstruments(now) {
  if (paused) return;
  if (now - lastSampleTime < SAMPLE_MS) return;
  lastSampleTime = now;
  let scopeDirty = false;
  for (const ch of scopeChannels) {
    if (ch.target && !isTargetValid(ch.target)) {
      ch.target = null; ch.data = []; scopeDirty = true;
    }
    if (ch.target) {
      ch.data.push({ t: now, v: readTargetVoltage(ch.target) });
      if (ch.data.length > MAX_SAMPLES) ch.data.shift();
    }
  }
  if (scopeDirty) updateScopeLabels();
  let laDirty = false;
  for (let i = laChannels.length - 1; i >= 0; i--) {
    const ch = laChannels[i];
    if (ch.target && !isTargetValid(ch.target)) {
      laChannels.splice(i, 1);
      laDirty = true;
    }
  }
  if (laDirty) renderLaChannelList();
  for (const ch of laChannels) {
    if (!ch.target) continue;
    ch.data.push({ t: now, v: readTargetVoltage(ch.target) });
    if (ch.data.length > MAX_SAMPLES) ch.data.shift();
  }
}

function updateMultimeterUI() {
  if (!ui.meterValue) return;
  let target = activeProbeTarget;
  let source = "鼠标探针";
  if (!target && lastProbeTarget && isTargetValid(lastProbeTarget)) {
    target = lastProbeTarget;
    source = "上次探针";
  }
  if (!target && selectedComp && components.includes(selectedComp)) {
    target = { kind: "comp", comp: selectedComp };
    source = "选中元件";
  }
  if (!target || !isTargetValid(target)) {
    ui.meterValue.textContent = "--";
    ui.meterUnit.textContent = "";
    ui.meterMeta.textContent = "探针目标：未指向任何元件";
    return;
  }
  const name = getTargetName(target);
  let valueText = "--", unit = "";
  let meta = `${source}：${name}`;
  if (meterMode === "voltage") {
    let v;
    if (target.kind === "comp" && target.comp.pins.length > 1) {
      v = (target.comp.pinVolt[0] || 0) - (target.comp.pinVolt[1] || 0);
      meta += `\n两端电压（引脚1−引脚2）；引脚1 对地 ${(target.comp.pinVolt[0] || 0).toFixed(2)} V`;
    } else {
      v = readTargetVoltage(target);
      meta += `\n${target.kind === "comp" && target.comp.pins.length > 1 ? "两端电压" : "对地电压"}`;
    }
    valueText = Math.abs(v) < 0.005 ? "0.00" : v.toFixed(2);
    unit = "V";
    const logicV = target.kind === "comp" ? (target.comp.pinVolt[0] || 0) : v;
    meta += ` · 逻辑 ${logicV > DIGITAL_THRESHOLD ? "H (1)" : "L (0)"}`;
  } else if (meterMode === "current") {
    const cur = getTargetCurrent(target);
    if (cur === null) {
      valueText = "--";
      meta += "\n该对象无电流读数（逻辑门/芯片内部电流未建模）";
    } else {
      const p = formatCurrentParts(cur);
      valueText = p.text;
      unit = p.unit;
      if (target.kind === "wire") meta += `\n电流方向：${cur >= 0 ? "正向 →" : "反向 ←"}`;
    }
  } else if (meterMode === "resistance") {
    const info = getTargetResistance(target);
    if (!info || info.r == null) {
      valueText = "OL";
      meta += "\n该对象不支持电阻测量";
    } else if (!isFinite(info.r)) {
      valueText = "OL";
      unit = "Ω";
      meta += `\n${info.note || "开路"}`;
    } else {
      const p = formatResistanceParts(info.r);
      valueText = p.text;
      unit = p.unit;
      meta += `\n${info.note || ""}`;
    }
  } else if (meterMode === "continuity") {
    const st = getContinuityState(target);
    valueText = st.ok ? "导通" : "断开";
    unit = "";
    meta += `\n${st.note}`;
  }
  ui.meterValue.textContent = valueText;
  ui.meterUnit.textContent = unit;
  ui.meterMeta.textContent = meta;
}

function drawScope(now) {
  const cv = ui.scopeCanvas;
  if (!cv) return;
  fitInstrumentCanvas(cv);
  const g = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#07111f"; g.fillRect(0, 0, W, H);
  const windowMs = clamp(parseInt(ui.scopeWindow ? ui.scopeWindow.value : "5000", 10) || 5000, 500, 60000);
  const tEnd = (paused && lastSampleTime) ? lastSampleTime : now;
  const startT = tEnd - windowMs;
  const padL = 48, padR = 14, padT = 16, padB = 18;
  const plotW = Math.max(60, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);
  const vMin = -0.5, vMax = 5.5;
  const ty = (v) => padT + (vMax - clamp(v, vMin, vMax)) / (vMax - vMin) * plotH;
  const tx = (t) => padL + clamp((t - startT) / windowMs, 0, 1) * plotW;

  g.strokeStyle = "#1c2d46"; g.lineWidth = 1;
  g.font = "9px system-ui, sans-serif"; g.fillStyle = "#6f87a6";
  g.textAlign = "right"; g.textBaseline = "middle";
  for (const v of [0, 2.5, 5]) {
    const yy = ty(v);
    g.beginPath(); g.moveTo(padL, yy); g.lineTo(padL + plotW, yy); g.stroke();
    g.fillText(`${v.toFixed(1)}V`, padL - 6, yy);
  }
  for (let i = 0; i <= 10; i++) {
    const xx = padL + plotW * i / 10;
    g.beginPath(); g.moveTo(xx, padT); g.lineTo(xx, padT + plotH); g.stroke();
  }
  g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#5d7594";
  g.fillText(`-${(windowMs / 1000).toFixed(0)}s`, padL, H - 4);
  g.textAlign = "right";
  g.fillText("现在", padL + plotW, H - 4);

  const colors = ["#facc15", "#22d3ee"];
  let anyBound = false;
  g.save();
  g.beginPath(); g.rect(padL, padT, plotW, plotH); g.clip();
  for (let i = 0; i < 2; i++) {
    const ch = scopeChannels[i];
    if (!ch.target || !isTargetValid(ch.target)) continue;
    anyBound = true;
    const color = colors[i];
    const data = ch.data;
    if (data.length >= 2) {
      g.beginPath();
      let started = false;
      for (const s of data) {
        if (s.t < startT) continue;
        const xx = tx(s.t), yy = ty(s.v);
        if (!started) { g.moveTo(xx, yy); started = true; }
        else g.lineTo(xx, yy);
      }
      if (started) {
        g.strokeStyle = color; g.lineWidth = 1.8;
        g.shadowColor = color; g.shadowBlur = 6;
        g.stroke(); g.shadowBlur = 0;
      }
    }
  }
  g.restore();

  g.font = "10px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "top";
  let labelY = padT + 4;
  for (let i = 0; i < 2; i++) {
    const ch = scopeChannels[i];
    const bound = ch.target && isTargetValid(ch.target);
    const last = ch.data.length && bound ? ch.data[ch.data.length - 1].v : null;
    const text = `CH${i + 1} ${bound ? getTargetName(ch.target) : "未绑定"}${last !== null ? `  ${last.toFixed(2)} V` : ""}`;
    g.font = "10px system-ui, sans-serif";
    const tw = Math.min(plotW - 16, g.measureText(text).width);
    g.fillStyle = "rgba(7,17,31,.72)";
    g.fillRect(padL + 4, labelY - 1, tw + 8, 13);
    g.fillStyle = colors[i];
    g.fillText(text, padL + 8, labelY, plotW - 16);
    labelY += 14;
  }
  if (!anyBound) {
    g.fillStyle = "#6f87a6"; g.font = "12px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("点击「选择探针」并指向画布节点，即可观察电压波形", padL + plotW / 2, padT + plotH / 2);
  } else {
    const anyData = scopeChannels.some(ch => ch.target && ch.data.length);
    if (!anyData) {
      g.fillStyle = "#6f87a6"; g.font = "12px system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("等待采样…", padL + plotW / 2, padT + plotH / 2);
    }
  }
}

function drawLogicAnalyzer(now) {
  const cv = ui.laCanvas;
  if (!cv) return;
  fitInstrumentCanvas(cv);
  const g = cv.getContext("2d");
  const W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#07111f"; g.fillRect(0, 0, W, H);
  const windowMs = 5000;
  const tEnd = (paused && lastSampleTime) ? lastSampleTime : now;
  const startT = tEnd - windowMs;
  const padL = 132, padR = 16, padT = 8, padB = 8;
  const plotW = Math.max(60, W - padL - padR);
  const plotH = Math.max(40, H - padT - padB);

  if (!laChannels.length) {
    g.fillStyle = "#6f87a6"; g.font = "12px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("点击「＋ 添加探针」后在画布上选择引脚 / 导线 / 元件", padL + plotW / 2, padT + plotH / 2);
    return;
  }

  g.strokeStyle = "#1c2d46"; g.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const xx = padL + plotW * i / 10;
    g.beginPath(); g.moveTo(xx, padT); g.lineTo(xx, padT + plotH); g.stroke();
  }

  const n = laChannels.length;
  const rowH = plotH / n;
  g.save();
  g.beginPath(); g.rect(padL, padT, plotW, plotH); g.clip();
  for (let i = 0; i < n; i++) {
    const ch = laChannels[i];
    const y0 = padT + i * rowH;
    const highY = y0 + Math.max(2.5, rowH * 0.22);
    const lowY = y0 + rowH - Math.max(2.5, rowH * 0.22);
    const data = ch.data;
    if (data.length >= 1) {
      const color = LA_COLORS[i % LA_COLORS.length];
      g.beginPath();
      let started = false, prevY = null;
      for (const s of data) {
        if (s.t < startT) continue;
        const xx = padL + clamp((s.t - startT) / windowMs, 0, 1) * plotW;
        const yy = s.v > DIGITAL_THRESHOLD ? highY : lowY;
        if (!started) { g.moveTo(xx, yy); started = true; prevY = yy; continue; }
        if (yy !== prevY) {
          g.lineTo(xx, prevY);
          g.lineTo(xx, yy);
          prevY = yy;
        } else {
          g.lineTo(xx, yy);
        }
      }
      if (started) {
        g.lineTo(padL + plotW, prevY);
        g.strokeStyle = color; g.lineWidth = 1.7;
        g.shadowColor = color; g.shadowBlur = 5;
        g.stroke(); g.shadowBlur = 0;
      }
    }
  }
  g.restore();

  for (let i = 0; i < n; i++) {
    const ch = laChannels[i];
    const y0 = padT + i * rowH;
    const color = LA_COLORS[i % LA_COLORS.length];
    if (i % 2 === 0) {
      g.fillStyle = "rgba(255,255,255,.025)";
      g.fillRect(0, y0, W, rowH);
    }
    if (i > 0) {
      g.strokeStyle = "rgba(148,163,184,.16)"; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, y0); g.lineTo(W, y0); g.stroke();
    }
    const bound = ch.target && isTargetValid(ch.target);
    const level = bound ? (readTargetVoltage(ch.target) > DIGITAL_THRESHOLD ? 1 : 0) : null;
    g.fillStyle = color;
    g.fillRect(6, y0 + rowH / 2 - 3, 6, 6);
    g.font = "10px system-ui, sans-serif";
    g.fillStyle = "#cfe0f5"; g.textAlign = "left"; g.textBaseline = "middle";
    const label = `${i + 1}. ${bound ? getTargetName(ch.target) : "已失效"}${level !== null ? ` [${level}]` : ""}`;
    drawEllipsisText(g, label, 17, y0 + rowH / 2, padL - 24);
  }

  g.fillStyle = "#5d7594"; g.font = "9px system-ui, sans-serif";
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillText(`-${(windowMs / 1000).toFixed(0)}s`, padL, H - 1);
  g.textAlign = "right";
  g.fillText("现在", padL + plotW, H - 1);
}

function renderInstruments(now) {
  if (!dockOpen) return;
  if (instrumentTab === "multimeter") updateMultimeterUI();
  else if (instrumentTab === "scope") drawScope(now);
  else if (instrumentTab === "logic") drawLogicAnalyzer(now);
}

function setInstrumentTab(tab) {
  instrumentTab = tab;
  const tabs = [
    ["multimeter", ui.tabMultimeter, ui.paneMultimeter],
    ["scope", ui.tabScope, ui.paneScope],
    ["logic", ui.tabLogic, ui.paneLogic]
  ];
  for (const [name, btn, pane] of tabs) {
    if (btn) btn.classList.toggle("active", name === tab);
    if (pane) pane.classList.toggle("active", name === tab);
  }
  requestAnimationFrame(() => {
    resizeInstrumentCanvases();
    if (dockOpen) {
      const now = performance.now();
      if (instrumentTab === "scope") drawScope(now);
      else if (instrumentTab === "logic") drawLogicAnalyzer(now);
      else updateMultimeterUI();
    }
  });
}

function setDockOpen(open) {
  dockOpen = !!open;
  if (ui.instrumentDock) ui.instrumentDock.classList.toggle("open", dockOpen);
  if (!dockOpen && bindRequest) setBindRequest(null);
  requestAnimationFrame(() => {
    resizeCanvas();
    resizeInstrumentCanvases();
    if (dockOpen) renderInstruments(performance.now());
    render();
  });
}

/* ===================== 元件绘制 ===================== */
function roundRectPath(c, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rr, y);
  c.lineTo(x + w - rr, y);
  c.quadraticCurveTo(x + w, y, x + w, y + rr);
  c.lineTo(x + w, y + h - rr);
  c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  c.lineTo(x + rr, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - rr);
  c.lineTo(x, y + rr);
  c.quadraticCurveTo(x, y, x + rr, y);
  c.closePath();
}

function drawPinLabels(comp) {
  if (IC_DEFS[comp.type]) {
    ctx.save();
    ctx.font = "7.5px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    for (let i = 0; i < comp.pins.length; i++) {
      const p = comp.pins[i];
      const gp = comp.getPinGlobal(i);
      ctx.fillStyle = p.isInput === true ? "#9ec5f0" : "#86efac";
      if (p.dx < 0) { ctx.textAlign = "left"; ctx.fillText(p.name, gp.x + 8, gp.y); }
      else { ctx.textAlign = "right"; ctx.fillText(p.name, gp.x - 8, gp.y); }
    }
    ctx.restore();
    return;
  }
  const labels = [];
  if (comp.type === COMP_TYPE.POWER) {
    labels.push([0, "+", 1, -12], [1, "−", -1, -12]);
  } else if (comp.type === COMP_TYPE.NPN) {
    labels.push([0, "B", 1, -10], [1, "C", -1, -10], [2, "E", -1, 14]);
  } else if (comp.type === COMP_TYPE.SPDT) {
    labels.push([0, "COM", 1, 4], [1, "L", -1, 4], [2, "R", -1, 4]);
  } else if (comp.type === COMP_TYPE.LED || comp.type === COMP_TYPE.DIODE) {
    labels.push([0, "A", 1, -12], [1, "K", -1, -12]);
  } else if (comp.type === COMP_TYPE.RESISTOR || comp.type === COMP_TYPE.POT) {
    labels.push([0, "A", 1, -12], [1, "B", -1, -12]);
  } else if (comp.type === COMP_TYPE.BUZZER || comp.type === COMP_TYPE.AMMETER || comp.type === COMP_TYPE.VOLTMETER) {
    labels.push([0, "+", 1, -12], [1, "−", -1, -12]);
  } else if (comp.type === COMP_TYPE.AND || comp.type === COMP_TYPE.OR || comp.type === COMP_TYPE.XOR ||
    comp.type === COMP_TYPE.NAND || comp.type === COMP_TYPE.NOR || comp.type === COMP_TYPE.XNOR) {
    labels.push([0, "A", 1, -12], [1, "B", 1, 12], [2, "Y", -1, -12]);
  } else if (comp.type === COMP_TYPE.NOT || comp.type === COMP_TYPE.BUF) {
    labels.push([0, "A", 1, -12], [1, "Y", -1, -12]);
  } else if (comp.type === COMP_TYPE.DFF) {
    labels.push([0, "D", 1, 4], [1, "CLK", 1, 4], [2, "SET", 1, 4], [3, "RST", 1, 4], [4, "Q", -1, -12], [5, "Qn", -1, -12]);
  } else if (comp.type === COMP_TYPE.JKFF) {
    labels.push([0, "J", 1, 4], [1, "K", 1, 4], [2, "CLK", 1, 4], [3, "SET", 1, 4], [4, "RST", 1, 4], [5, "Q", -1, -12], [6, "Qn", -1, -12]);
  } else if (comp.type === COMP_TYPE.SEG7) {
    labels.push([0, "D0", 1, 4], [1, "D1", 1, 4], [2, "D2", 1, 4], [3, "D3", 1, 4]);
  }
  ctx.save();
  ctx.font = "8.5px system-ui, sans-serif";
  ctx.fillStyle = "#8aa2c2";
  ctx.textBaseline = "middle";
  for (const [idx, text, dir, dy] of labels) {
    const p = comp.getPinGlobal(idx);
    if (dir > 0) { ctx.textAlign = "left"; ctx.fillText(text, p.x + 9, p.y + dy); }
    else { ctx.textAlign = "right"; ctx.fillText(text, p.x - 9, p.y + dy); }
  }
  ctx.restore();
}

Component.prototype.draw = function () {
  const c = ctx;
  const x = this.x, y = this.y;
  const t = this.type;
  c.save();
  c.lineWidth = 2;
  c.textBaseline = "middle";

  if (IC_DEFS[t]) {
    const def = IC_DEFS[t];
    const hh = this.icHalfH;
    c.fillStyle = "#14243b";
    c.strokeStyle = "#5b8def";
    c.lineWidth = 2;
    c.shadowColor = "rgba(59,130,246,.25)"; c.shadowBlur = 8;
    roundRectPath(c, x - IC_HALF_W, y - hh, IC_HALF_W * 2, hh * 2, 9);
    c.fill(); c.stroke(); c.shadowBlur = 0;
    c.beginPath(); c.arc(x, y - hh + 7, 3.2, 0, Math.PI * 2);
    c.fillStyle = "#0b1220"; c.fill();
    c.fillStyle = "#cfe8ff"; c.font = "bold 13px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(def.title, x, y - 12);
    c.fillStyle = "#8fa9c8"; c.font = "8.5px system-ui, sans-serif";
    c.fillText(def.subtitle, x, y + 5);
    if (this.icInfo) {
      c.fillStyle = "#fbbf24"; c.font = "bold 9px system-ui, sans-serif";
      c.fillText(this.icInfo, x, y + 22);
    }
  } else if (t === COMP_TYPE.POWER) {
    c.fillStyle = "#102a47";
    c.strokeStyle = selectedPowerComponent === this ? "#fbbf24" : "#38bdf8";
    if (selectedPowerComponent === this) { c.shadowColor = "#fbbf24"; c.shadowBlur = 10; }
    roundRectPath(c, x - 36, y - 28, 72, 56, 9);
    c.fill(); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = "#7dd3fc"; c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(x - 18, y - 13); c.lineTo(x - 18, y + 13); c.stroke();
    c.lineWidth = 2.2;
    c.beginPath(); c.moveTo(x - 10, y - 7); c.lineTo(x - 10, y + 7); c.stroke();
    c.fillStyle = "#e0f2fe"; c.font = "bold 11.5px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(`U ${this.volt.toFixed(1)} V`, x + 9, y - 9);
    c.fillStyle = this.limited ? "#fca5a5" : "#93c5fd"; c.font = "9.5px system-ui, sans-serif";
    c.fillText(this.limited ? "限流保护" : `Imax ${(this.currentMax * 1000).toFixed(0)} mA`, x + 9, y + 8);
    if (this.limited) {
      c.fillStyle = "#fbbf24"; c.font = "bold 9px system-ui, sans-serif";
      c.fillText(`${this.terminalVolt.toFixed(2)} V`, x + 9, y + 21);
    }
  } else if (t === COMP_TYPE.SWITCH) {
    c.fillStyle = this.closed ? "#14532d" : "#283449";
    c.strokeStyle = this.closed ? "#4ade80" : "#94a3b8";
    roundRectPath(c, x - 32, y - 24, 64, 48, 10);
    c.fill(); c.stroke();
    c.strokeStyle = this.closed ? "#86efac" : "#cbd5e1"; c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(x - 18, y + 10);
    if (this.closed) c.lineTo(x + 18, y + 10);
    else c.lineTo(x + 14, y - 9);
    c.stroke();
    c.fillStyle = this.closed ? "#bbf7d0" : "#cbd5e1"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(this.closed ? "ON" : "OFF", x, y - 5);
    if (this.current > 0.001) {
      c.fillStyle = "#22d3ee"; c.font = "9px system-ui, sans-serif";
      c.fillText(formatCurrent(this.current), x, y + 18);
    }
  } else if (t === COMP_TYPE.SPDT) {
    const posL = this.throwPos === 0;
    const selY = y + (posL ? -20 : 20);
    c.fillStyle = "#1b2942"; c.strokeStyle = "#94a3b8"; c.lineWidth = 2;
    roundRectPath(c, x - 32, y - 30, 64, 60, 9); c.fill(); c.stroke();
    c.fillStyle = "#64748b";
    c.beginPath(); c.arc(x + 24, y - 20, 3.2, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(x + 24, y + 20, 3.2, 0, Math.PI * 2); c.fill();
    c.strokeStyle = posL ? "#4ade80" : "#fbbf24"; c.lineWidth = 2.4;
    if (posL) { c.shadowColor = "#22c55e"; } else { c.shadowColor = "#f59e0b"; }
    c.shadowBlur = 7;
    c.beginPath(); c.moveTo(x - 32, y); c.lineTo(x + 24, selY); c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = posL ? "#4ade80" : "#fbbf24";
    c.beginPath(); c.arc(x - 32, y, 3.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = posL ? "#86efac" : "#fde68a"; c.font = "bold 9px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(posL ? "→ L" : "→ R", x - 4, posL ? y + 16 : y - 14);
    if (Math.abs(this.current) > 0.001) {
      c.fillStyle = "#22d3ee"; c.font = "8.5px system-ui, sans-serif";
      c.fillText(formatCurrent(this.current), x, y + 38);
    }
  } else if (t === COMP_TYPE.JUNCTION) {
    c.beginPath(); c.arc(x, y, 8, 0, Math.PI * 2);
    c.fillStyle = "#cbd5e1"; c.shadowColor = "rgba(226,232,240,.5)"; c.shadowBlur = 6;
    c.fill(); c.shadowBlur = 0;
    c.strokeStyle = "#f8fafc"; c.lineWidth = 1.5; c.stroke();
  } else if (t === COMP_TYPE.LAMP) {
    const dv = this.lampVoltage || 0;
    const brightness = clamp(dv / LAMP_RATED_V, 0, 1);
    c.beginPath(); c.arc(x, y, 24, 0, Math.PI * 2);
    if (brightness > 0.03) {
      const rr = 255;
      const gg = Math.round(120 + 115 * brightness);
      const bb = Math.round(30 + 80 * brightness);
      c.fillStyle = `rgb(${rr},${gg},${bb})`;
      c.shadowColor = `rgba(255,${gg},${bb},0.95)`;
      c.shadowBlur = 12 + 28 * brightness;
    } else {
      c.fillStyle = "#2a3446";
      c.shadowBlur = 0;
    }
    c.fill(); c.shadowBlur = 0;
    c.strokeStyle = brightness > 0.03 ? "#fde68a" : "#94a3b8"; c.lineWidth = 2; c.stroke();
    c.strokeStyle = brightness > 0.03 ? "#7c2d12" : "#64748b"; c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(x - 9, y - 9); c.lineTo(x + 9, y + 9);
    c.moveTo(x + 9, y - 9); c.lineTo(x - 9, y + 9);
    c.stroke();
    c.fillStyle = brightness > 0.03 ? "#fff7ed" : "#94a3b8"; c.font = "10px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(`${dv.toFixed(2)} V`, x, y + 38);
  } else if (t === COMP_TYPE.RESISTOR) {
    c.strokeStyle = "#e2e8f0"; c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(x - 42, y);
    const startX = x - 30;
    c.lineTo(startX, y);
    for (let i = 0; i < 6; i++) {
      c.lineTo(startX + 9 + i * 9, y + (i % 2 === 0 ? -11 : 11));
    }
    c.lineTo(x + 42, y);
    c.stroke();
    c.fillStyle = "#94a3b8"; c.font = "10px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(`${this.resistance} Ω`, x, y + 25);
  } else if (t === COMP_TYPE.POT) {
    c.strokeStyle = "#e2e8f0"; c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(x - 42, y);
    const startX = x - 30;
    c.lineTo(startX, y);
    for (let i = 0; i < 6; i++) c.lineTo(startX + 9 + i * 9, y + (i % 2 === 0 ? -11 : 11));
    c.lineTo(x + 42, y);
    c.stroke();
    c.strokeStyle = "#fbbf24"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - 14, y + 25); c.lineTo(x + 20, y - 22); c.stroke();
    c.beginPath();
    c.moveTo(x + 20, y - 22); c.lineTo(x + 9, y - 19);
    c.moveTo(x + 20, y - 22); c.lineTo(x + 18, y - 11);
    c.stroke();
    c.fillStyle = "#fbbf24"; c.font = "10px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(`${this.resistance} Ω`, x, y + 38);
  } else if (t === COMP_TYPE.DIODE) {
    const on = this.diodeOn;
    c.strokeStyle = on ? "#fda4af" : "#94a3b8"; c.lineWidth = 2.4;
    if (on) { c.shadowColor = "#fb7185"; c.shadowBlur = 8; }
    c.beginPath(); c.moveTo(x - 44, y); c.lineTo(x - 16, y); c.stroke();
    c.beginPath();
    c.moveTo(x - 16, y - 15); c.lineTo(x + 2, y); c.lineTo(x - 16, y + 15); c.closePath();
    c.stroke();
    c.beginPath(); c.moveTo(x + 2, y - 15); c.lineTo(x + 2, y + 15); c.stroke();
    c.beginPath(); c.moveTo(x + 2, y); c.lineTo(x + 44, y); c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = on ? "#fecdd3" : "#94a3b8"; c.font = "9px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(on ? "导通" : "截止", x, y + 27);
  } else if (t === COMP_TYPE.LED) {
    const on = this.ledOn;
    const brightness = clamp(Math.abs(this.current || 0) / 0.03, 0, 1);
    c.strokeStyle = on ? "#fca5a5" : "#94a3b8"; c.lineWidth = 2.4;
    if (on) { c.shadowColor = "#f87171"; c.shadowBlur = 8 + brightness * 12; }
    c.beginPath(); c.moveTo(x - 44, y); c.lineTo(x - 16, y); c.stroke();
    c.beginPath();
    c.moveTo(x - 16, y - 15); c.lineTo(x + 2, y); c.lineTo(x - 16, y + 15); c.closePath();
    if (on) {
      c.fillStyle = `rgba(248,113,113,${0.28 + brightness * 0.55})`;
      c.fill();
    }
    c.stroke();
    c.beginPath(); c.moveTo(x + 2, y - 15); c.lineTo(x + 2, y + 15); c.stroke();
    c.beginPath(); c.moveTo(x + 2, y); c.lineTo(x + 44, y); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = on ? "#fca5a5" : "#64748b"; c.lineWidth = 1.8;
    for (let i = 0; i < 2; i++) {
      const ax = x + 4 + i * 11, ay = y - 20;
      c.beginPath();
      c.moveTo(ax, ay); c.lineTo(ax + 9, ay - 10);
      c.moveTo(ax + 9, ay - 10); c.lineTo(ax + 3, ay - 9);
      c.moveTo(ax + 9, ay - 10); c.lineTo(ax + 8, ay - 4);
      c.stroke();
    }
    c.fillStyle = on ? "#fecdd3" : "#94a3b8"; c.font = "9px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(on ? `LED ${formatCurrent(this.current)}` : "LED", x, y + 27);
  } else if (t === COMP_TYPE.BUZZER) {
    const on = this.buzzerOn;
    c.fillStyle = "#1a2b45"; c.strokeStyle = on ? "#fbbf24" : "#94a3b8"; c.lineWidth = 2;
    if (on) { c.shadowColor = "#f59e0b"; c.shadowBlur = 10; }
    roundRectPath(c, x - 32, y - 24, 64, 48, 10); c.fill(); c.stroke(); c.shadowBlur = 0;
    c.fillStyle = on ? "#fde68a" : "#64748b";
    c.beginPath();
    c.moveTo(x - 24, y - 6); c.lineTo(x - 16, y - 6); c.lineTo(x - 6, y - 13);
    c.lineTo(x - 6, y + 13); c.lineTo(x - 16, y + 6); c.lineTo(x - 24, y + 6);
    c.closePath(); c.fill();
    c.strokeStyle = on ? "#fbbf24" : "#475569"; c.lineWidth = 1.8;
    for (let r = 8; r <= 20; r += 6) {
      c.beginPath(); c.arc(x - 4, y, r, -0.72, 0.72); c.stroke();
    }
    c.fillStyle = on ? "#fde68a" : "#94a3b8"; c.font = "bold 8px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(on ? "BEEP" : "BZ", x, y + 20);
  } else if (t === COMP_TYPE.AMMETER) {
    c.fillStyle = "#0f2338"; c.strokeStyle = "#38bdf8"; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, 24, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "#7dd3fc"; c.font = "bold 16px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("A", x, y - 6);
    c.fillStyle = "#e0f2fe"; c.font = "9px system-ui, sans-serif";
    c.fillText(formatCurrent(this.current), x, y + 10);
    c.fillStyle = "#94a3b8"; c.font = "8.5px system-ui, sans-serif";
    c.fillText("电流表", x, y + 36);
  } else if (t === COMP_TYPE.VOLTMETER) {
    const dv = Math.abs((this.pinVolt[0] || 0) - (this.pinVolt[1] || 0));
    c.fillStyle = "#0f2338"; c.strokeStyle = "#38bdf8"; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, 24, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "#7dd3fc"; c.font = "bold 16px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("V", x, y - 6);
    c.fillStyle = "#e0f2fe"; c.font = "9px system-ui, sans-serif";
    c.fillText(`${dv.toFixed(2)} V`, x, y + 10);
    c.fillStyle = "#94a3b8"; c.font = "8.5px system-ui, sans-serif";
    c.fillText("电压表", x, y + 36);
  } else if (t === COMP_TYPE.NPN) {
    const on = this.npnOn;
    c.fillStyle = "#14243b"; c.strokeStyle = on ? "#4ade80" : "#64748b"; c.lineWidth = 2;
    if (on) { c.shadowColor = "#22c55e"; c.shadowBlur = 9; }
    c.beginPath(); c.arc(x, y, 28, 0, Math.PI * 2); c.fill(); c.stroke(); c.shadowBlur = 0;
    c.strokeStyle = on ? "#86efac" : "#94a3b8"; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - 46, y - 28); c.lineTo(x - 46, y + 28); c.lineTo(x - 14, y + 28); c.stroke();
    c.beginPath(); c.moveTo(x - 14, y - 14); c.lineTo(x - 14, y + 14); c.stroke();
    c.beginPath(); c.moveTo(x - 14, y - 8); c.lineTo(x + 46, y - 14); c.lineTo(x + 46, y - 14); c.stroke();
    c.beginPath(); c.moveTo(x - 14, y + 8); c.lineTo(x + 46, y + 22); c.stroke();
    c.fillStyle = on ? "#bbf7d0" : "#86efac"; c.font = "bold 11px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("NPN", x, y + 2);
    c.fillStyle = on ? "#4ade80" : "#64748b"; c.font = "9px system-ui, sans-serif";
    c.fillText(on ? "ON" : "OFF", x, y + 17);
  }
  else if (t === COMP_TYPE.AND) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 36);
    c.lineTo(x + 10, y - 36);
    c.quadraticCurveTo(x + 42, y, x + 10, y + 36);
    c.lineTo(x - 38, y + 36);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 14px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("AND", x - 10, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x + 2, y + 22);
  } else if (t === COMP_TYPE.OR) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 36);
    c.quadraticCurveTo(x - 10, y - 34, x + 14, y);
    c.quadraticCurveTo(x - 10, y + 34, x - 38, y + 36);
    c.quadraticCurveTo(x - 22, y, x - 38, y - 36);
    c.fill(); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 14px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("OR", x - 10, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 2, y + 22);
  } else if (t === COMP_TYPE.NOT) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 32); c.lineTo(x + 14, y); c.lineTo(x - 38, y + 32); c.closePath();
    c.fill(); c.stroke();
    c.beginPath(); c.arc(x + 22, y, 5.5, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(x + 27.5, y); c.lineTo(x + 48, y); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("NOT", x - 12, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 18, y + 21);
  } else if (t === COMP_TYPE.XOR) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 36, y - 36);
    c.quadraticCurveTo(x - 8, y - 34, x + 16, y);
    c.quadraticCurveTo(x - 8, y + 34, x - 36, y + 36);
    c.quadraticCurveTo(x - 20, y, x - 36, y - 36);
    c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(x - 47, y - 32);
    c.quadraticCurveTo(x - 30, y, x - 47, y + 32);
    c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("XOR", x - 8, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x, y + 22);
  } else if (t === COMP_TYPE.NAND) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 36);
    c.lineTo(x + 10, y - 36);
    c.quadraticCurveTo(x + 42, y, x + 10, y + 36);
    c.lineTo(x - 38, y + 36);
    c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.arc(x + 32, y, 5.6, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("NAND", x - 14, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 14, y + 23);
  } else if (t === COMP_TYPE.NOR) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 36);
    c.quadraticCurveTo(x - 10, y - 34, x + 14, y);
    c.quadraticCurveTo(x - 10, y + 34, x - 38, y + 36);
    c.quadraticCurveTo(x - 22, y, x - 38, y - 36);
    c.fill(); c.stroke();
    c.beginPath(); c.arc(x + 21, y, 5.6, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("NOR", x - 12, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 12, y + 23);
  } else if (t === COMP_TYPE.XNOR) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 36, y - 36);
    c.quadraticCurveTo(x - 8, y - 34, x + 16, y);
    c.quadraticCurveTo(x - 8, y + 34, x - 36, y + 36);
    c.quadraticCurveTo(x - 20, y, x - 36, y - 36);
    c.fill(); c.stroke();
    c.beginPath();
    c.moveTo(x - 47, y - 32);
    c.quadraticCurveTo(x - 30, y, x - 47, y + 32);
    c.stroke();
    c.beginPath(); c.arc(x + 23, y, 5.6, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 11px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("XNOR", x - 11, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 11, y + 23);
  } else if (t === COMP_TYPE.BUF) {
    c.fillStyle = "#16233c"; c.strokeStyle = "#60a5fa"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 38, y - 32); c.lineTo(x + 14, y); c.lineTo(x - 38, y + 32); c.closePath();
    c.fill(); c.stroke();
    c.beginPath(); c.moveTo(x + 14, y); c.lineTo(x + 48, y); c.stroke();
    c.fillStyle = "#93c5fd"; c.font = "bold 11px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("BUF", x - 10, y + 1);
    c.fillStyle = this.logicOut ? "#4ade80" : "#64748b"; c.font = "bold 9px system-ui, sans-serif";
    c.fillText(this.logicOut ? "1" : "0", x - 14, y + 21);
  } else if (t === COMP_TYPE.DFF) {
    c.fillStyle = "#182a4a"; c.strokeStyle = "#58a6ff"; c.lineWidth = 2;
    roundRectPath(c, x - 38, y - 48, 76, 96, 8); c.fill(); c.stroke();
    c.fillStyle = "#90caf9"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("D-FF", x, y - 30);
    c.fillStyle = this.Q ? "#4ade80" : "#94a3b8"; c.font = "bold 12px system-ui, sans-serif";
    c.fillText(`Q = ${this.Q}`, x, y + 2);
    c.fillStyle = this.Qn ? "#4ade80" : "#94a3b8"; c.font = "11px system-ui, sans-serif";
    c.fillText(`Qn = ${this.Qn}`, x, y + 30);
  } else if (t === COMP_TYPE.JKFF) {
    c.fillStyle = "#182a4a"; c.strokeStyle = "#58a6ff"; c.lineWidth = 2;
    roundRectPath(c, x - 38, y - 62, 76, 124, 8); c.fill(); c.stroke();
    c.fillStyle = "#90caf9"; c.font = "bold 12px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("JK-FF", x, y - 44);
    c.fillStyle = this.Q ? "#4ade80" : "#94a3b8"; c.font = "bold 12px system-ui, sans-serif";
    c.fillText(`Q = ${this.Q}`, x, y - 8);
    c.fillStyle = this.Qn ? "#4ade80" : "#94a3b8"; c.font = "11px system-ui, sans-serif";
    c.fillText(`Qn = ${this.Qn}`, x, y + 22);
  } else if (t === COMP_TYPE.SEG7) {
    c.fillStyle = "#0d0f14"; c.strokeStyle = "#4b5563"; c.lineWidth = 2;
    roundRectPath(c, x - 35, y - 40, 70, 82, 8); c.fill(); c.stroke();
    const bits = SEG_TABLE[this.hexVal & 0x0f];
    const segs = [
      [x - 17, y - 30, 34, 6],
      [x + 16, y - 27, 6, 27],
      [x + 16, y + 1, 6, 27],
      [x - 17, y + 26, 34, 6],
      [x - 21, y + 1, 6, 27],
      [x - 21, y - 27, 6, 27],
      [x - 17, y - 2, 34, 6]
    ];
    for (let i = 0; i < 7; i++) {
      const [sx, sy, sw, sh] = segs[i];
      const on = Boolean(bits & (1 << i));
      c.fillStyle = on ? "#ff4d3d" : "#242a35";
      if (on) { c.shadowColor = "#ff4d3d"; c.shadowBlur = 10; }
      roundRectPath(c, sx, sy, sw, sh, 2.5); c.fill();
      c.shadowBlur = 0;
    }
    c.fillStyle = "#94a3b8"; c.font = "10px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText("HEX " + this.hexVal.toString(16).toUpperCase(), x, y + 52);
  } else if (t === COMP_TYPE.CLOCK) {
    c.fillStyle = "#1a2b45"; c.strokeStyle = "#fbbf24"; c.lineWidth = 2;
    roundRectPath(c, x - 32, y - 22, 64, 44, 8); c.fill(); c.stroke();
    c.strokeStyle = this.clockState ? "#fde68a" : "#94a3b8"; c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 20, y + 6); c.lineTo(x - 20, y - 6); c.lineTo(x - 6, y - 6);
    c.lineTo(x - 6, y + 6); c.lineTo(x + 8, y + 6); c.lineTo(x + 8, y - 6);
    c.lineTo(x + 20, y - 6); c.lineTo(x + 20, y + 6);
    c.stroke();
    c.fillStyle = this.clockState ? "#fde68a" : "#cbd5e1"; c.font = "bold 9.5px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(`CLK ${this.clockState}`, x, y - 13);
  }

  drawPinLabels(this);

  for (let i = 0; i < this.pins.length; i++) {
    const gp = this.getPinGlobal(i);
    c.beginPath(); c.arc(gp.x, gp.y, 5, 0, Math.PI * 2);
    c.fillStyle = "#0b1220"; c.fill();
    c.strokeStyle = "#94a3b8"; c.lineWidth = 1.4; c.stroke();
    if ((this.pinVolt[i] || 0) > DIGITAL_THRESHOLD) {
      c.beginPath(); c.arc(gp.x, gp.y, 2.4, 0, Math.PI * 2);
      c.fillStyle = "#4ade80"; c.fill();
    }
  }

  if (this.label) {
    const b = this.getBounds();
    c.fillStyle = "#7dd3fc"; c.font = "bold 11px system-ui, sans-serif"; c.textAlign = "center";
    c.fillText(this.label, x, b.y - 8);
  }
  c.restore();
};

function drawParticles() {
  for (const p of particles) {
    const [px, py] = p.getPos();
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#67e8f9";
    ctx.shadowColor = "#22d3ee";
    ctx.shadowBlur = 11;
    ctx.fill();
    ctx.restore();
  }
}

function render() {
  ctx.clearRect(0, 0, canvasW, canvasH);

  for (const w of wires) w.draw();

  if (dragWire) {
    const sx = dragWire.sx, sy = dragWire.sy;
    const mx = (sx + mouse.x) / 2;
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#7dd3fc"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, sy);
    ctx.lineTo(mx, mouse.y);
    ctx.lineTo(mouse.x, mouse.y);
    ctx.stroke();
    ctx.restore();
    for (const c of components) {
      const pid = c.hitTestPin(mouse.x, mouse.y);
      if (pid >= 0) {
        const gp = c.getPinGlobal(pid);
        ctx.save();
        ctx.beginPath(); ctx.arc(gp.x, gp.y, 9, 0, Math.PI * 2);
        ctx.strokeStyle = "#4ade80"; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawParticles();
  for (const c of components) c.draw();

  if (selectedComp) {
    const b = selectedComp.getBounds();
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.6;
    ctx.shadowColor = "rgba(56,189,248,.6)";
    ctx.shadowBlur = 7;
    roundRectPath(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 22, 9);
    ctx.stroke();
    ctx.restore();
  }

  if (activeProbeTarget && (probeEnabled || bindRequest)) {
    drawProbeHighlight(activeProbeTarget);
  }
}

/* ===================== 撤销 / 重做 / 工程数据 ===================== */
function snapshot() {
  return {
    compData: components.map(c => ({
      type: c.type, x: c.x, y: c.y, label: c.label,
      closed: c.closed, volt: c.volt, currentMax: c.currentMax,
      resistance: c.resistance, Q: c.Q, Qn: c.Qn, clkPrev: c.clkPrev,
      logicOut: c.logicOut, diodeOn: c.diodeOn, ledOn: c.ledOn,
      throwPos: c.throwPos, npnOn: c.npnOn,
      icState: c.icState, icOut: c.icOut ? c.icOut.slice() : [],
      hexVal: c.hexVal, clockState: c.clockState, clockPeriod: c.clockPeriod
    })),
    wireData: wires.map(w => ({
      c1: components.indexOf(w.c1), p1: w.pin1,
      c2: components.indexOf(w.c2), p2: w.pin2
    }))
  };
}

function pushUndoSnapshot(snap) {
  redoStack.length = 0;
  undoStack.push(snap);
  if (undoStack.length > MAX_STACK) undoStack.shift();
  updateHistoryButtons();
}

function saveUndo() {
  pushUndoSnapshot(snapshot());
}

function restoreState(snap) {
  components = [];
  wires = [];
  particles = [];
  selectedComp = null;
  selectedPowerComponent = null;
  if (!snap || !Array.isArray(snap.compData)) return;
  for (const cd of snap.compData) {
    const co = new Component(cd.type, cd.x, cd.y, {
      label: cd.label || "",
      volt: cd.volt ?? 5.0,
      currentMax: cd.currentMax ?? 0.1,
      resistance: cd.resistance ?? 100,
      clockPeriod: cd.clockPeriod || CLOCK_DEFAULT_PERIOD
    });
    co.closed = !!cd.closed;
    co.Q = cd.Q ?? 0;
    co.Qn = cd.Qn ?? 1;
    co.clkPrev = cd.clkPrev ?? -1;
    co.logicOut = cd.logicOut ?? 0;
    co.diodeOn = !!cd.diodeOn;
    co.ledOn = !!cd.ledOn;
    co.throwPos = cd.throwPos ? 1 : 0;
    co.npnOn = !!cd.npnOn;
    co.icState = cd.icState ?? 0;
    if (IC_SET.has(co.type)) {
      co.icOut = Array.isArray(cd.icOut) && cd.icOut.length === co.pins.length
        ? cd.icOut.slice() : new Array(co.pins.length).fill(0);
    }
    co.hexVal = cd.hexVal ?? 0;
    co.clockState = cd.clockState ?? 0;
    co.nextToggle = performance.now() + co.clockPeriod;
    components.push(co);
  }
  for (const wd of snap.wireData) {
    const c1 = components[wd.c1], c2 = components[wd.c2];
    if (c1 && c2) wires.push(new Wire(c1, wd.p1, c2, wd.p2));
  }
  layoutVersion++;
  updatePowerPanel();
  updateHistoryButtons();
  simDirty = true;
  simulateNow();
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restoreState(undoStack.pop());
  updateHistoryButtons();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restoreState(redoStack.pop());
  updateHistoryButtons();
}

function updateHistoryButtons() {
  if (ui.btnUndo) ui.btnUndo.disabled = undoStack.length === 0;
  if (ui.btnRedo) ui.btnRedo.disabled = redoStack.length === 0;
}

/* ===================== 电源面板与选中 ===================== */
function updatePowerPanel() {
  if (!ui.selPowerText) return;
  const p = selectedPowerComponent;
  const none = !p;
  if (ui.inpVolt) ui.inpVolt.disabled = none;
  if (ui.inpImax) ui.inpImax.disabled = none;
  if (ui.btnApplyPower) ui.btnApplyPower.disabled = none;
  if (p) {
    ui.selPowerText.textContent = `${p.volt.toFixed(1)} V / ${(p.currentMax * 1000).toFixed(0)} mA`;
    if (ui.inpVolt) ui.inpVolt.value = p.volt;
    if (ui.inpImax) ui.inpImax.value = p.currentMax;
  } else {
    ui.selPowerText.textContent = "未选择";
  }
  updateParamPanel();
}

function updateParamPanel() {
  if (!ui.selParamText) return;
  const c = selectedComp;
  const isPot = c && c.type === COMP_TYPE.POT;
  if (ui.inpPotR) ui.inpPotR.disabled = !isPot;
  if (isPot) {
    ui.selParamText.textContent = "可变电阻";
    const rv = clamp(Math.round(c.resistance), 10, 500);
    if (ui.inpPotR) ui.inpPotR.value = rv;
    if (ui.outPotR) ui.outPotR.textContent = `${rv} Ω`;
  } else {
    ui.selParamText.textContent = c ? (TYPE_NAME[c.type] || c.type) : "未选择";
    if (ui.inpPotR) ui.inpPotR.value = 100;
    if (ui.outPotR) ui.outPotR.textContent = "—";
  }
}

function applyPower() {
  if (!selectedPowerComponent) return;
  const v = clamp(parseFloat(ui.inpVolt.value) || 5, 0.1, 24);
  const im = clamp(parseFloat(ui.inpImax.value) || 0.1, 0.01, 5);
  saveUndo();
  selectedPowerComponent.volt = v;
  selectedPowerComponent.currentMax = im;
  if (ui.inpVolt) ui.inpVolt.value = v;
  if (ui.inpImax) ui.inpImax.value = im;
  updatePowerPanel();
  simDirty = true;
  simulateNow();
}

function getSpawnPos() {
  const cx = canvasW / 2, cy = canvasH / 2;
  const candidates = [];
  for (let ring = 0; ring <= 6; ring++) {
    for (let row = -ring; row <= ring; row++) {
      for (let col = -ring; col <= ring; col++) {
        if (Math.max(Math.abs(row), Math.abs(col)) !== ring) continue;
        candidates.push({ x: cx + col * 135, y: cy + row * 105 });
      }
    }
  }
  for (const pos of candidates) {
    const px = clamp(pos.x, 75, canvasW - 75);
    const py = clamp(pos.y, 75, canvasH - 75);
    let ok = true;
    for (const c of components) {
      if (Math.hypot(px - c.x, py - c.y) < 105) { ok = false; break; }
    }
    if (ok) return { x: px, y: py };
  }
  return { x: clamp(cx + (components.length % 5 - 2) * 120, 75, canvasW - 75), y: clamp(cy, 75, canvasH - 75) };
}

function addComp(type) {
  saveUndo();
  const pos = getSpawnPos();
  const c = new Component(type, pos.x, pos.y);
  if (type === COMP_TYPE.CLOCK) c.nextToggle = performance.now() + c.clockPeriod;
  components.push(c);
  selectedComp = c;
  selectedPowerComponent = type === COMP_TYPE.POWER ? c : null;
  updatePowerPanel();
  layoutVersion++;
  simDirty = true;
  simulateNow();
  updateProbe();
  render();
}

function deleteSelected() {
  if (!selectedComp) return;
  saveUndo();
  const c = selectedComp;
  wires = wires.filter(w => w.c1 !== c && w.c2 !== c);
  components = components.filter(x => x !== c);
  particles = particles.filter(p => p.wire.c1 !== c && p.wire.c2 !== c);
  if (selectedPowerComponent === c) selectedPowerComponent = null;
  selectedComp = null;
  updatePowerPanel();
  layoutVersion++;
  simDirty = true;
  simulateNow();
  render();
}

/* ===================== 弹窗与暂停 ===================== */
function showModal(mask) { if (mask) mask.classList.add("show"); }
function hideModal(mask) { if (mask) mask.classList.remove("show"); }
if (ui.btnHelp) ui.btnHelp.onclick = () => showModal(ui.maskHelp);
if (ui.btnCloseHelp) ui.btnCloseHelp.onclick = () => hideModal(ui.maskHelp);
if (ui.maskHelp) ui.maskHelp.onclick = (e) => { if (e.target === ui.maskHelp) hideModal(ui.maskHelp); };
if (ui.btnCopyright) ui.btnCopyright.onclick = () => showModal(ui.maskCopyright);
if (ui.btnCloseCopyright) ui.btnCloseCopyright.onclick = () => hideModal(ui.maskCopyright);
if (ui.maskCopyright) ui.maskCopyright.onclick = (e) => { if (e.target === ui.maskCopyright) hideModal(ui.maskCopyright); };
if (ui.btnPause) {
  ui.btnPause.onclick = () => {
    paused = !paused;
    ui.btnPause.textContent = paused ? "继续仿真" : "暂停仿真";
    ui.btnPause.classList.toggle("paused", paused);
    updateBuzzerAudio();
  };
}
if (ui.btnSound) {
  ui.btnSound.onclick = () => {
    soundEnabled = !soundEnabled;
    ui.btnSound.textContent = soundEnabled ? "声音：开" : "声音：关";
    ui.btnSound.classList.toggle("muted-off", !soundEnabled);
    updateBuzzerAudio();
  };
}
if (ui.inpPotR) {
  ui.inpPotR.addEventListener("input", () => {
    const c = selectedComp;
    if (!c || c.type !== COMP_TYPE.POT) return;
    if (!potEditing) { potEditing = true; potBefore = c.resistance; }
    c.resistance = clamp(parseFloat(ui.inpPotR.value) || 100, 10, 500);
    if (ui.outPotR) ui.outPotR.textContent = `${Math.round(c.resistance)} Ω`;
    simDirty = true;
    simulateNow();
    render();
  });
  ui.inpPotR.addEventListener("change", () => {
    const c = selectedComp;
    if (!c || c.type !== COMP_TYPE.POT || !potEditing) return;
    const finalV = clamp(parseFloat(ui.inpPotR.value) || 100, 10, 500);
    potEditing = false;
    c.resistance = potBefore;
    saveUndo();
    c.resistance = finalV;
    if (ui.outPotR) ui.outPotR.textContent = `${Math.round(c.resistance)} Ω`;
    simDirty = true;
    simulateNow();
    render();
  });
}
window.addEventListener("pointerdown", () => {
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
}, true);

// 探针与仪器面板控制
if (ui.btnProbe) {
  ui.btnProbe.onclick = () => {
    probeEnabled = !probeEnabled;
    ui.btnProbe.textContent = probeEnabled ? "探针：开" : "探针：关";
    ui.btnProbe.classList.toggle("muted-off", !probeEnabled);
    if (!probeEnabled) {
      activeProbeTarget = null;
      if (ui.probeTooltip) ui.probeTooltip.hidden = true;
    }
    if (dockOpen && instrumentTab === "multimeter") updateMultimeterUI();
    render();
  };
}
if (ui.btnInstruments) ui.btnInstruments.onclick = () => setDockOpen(!dockOpen);
if (ui.btnCloseDock) ui.btnCloseDock.onclick = () => setDockOpen(false);

const DOCK_TAB_BINDINGS = [
  [ui.tabMultimeter, "multimeter"],
  [ui.tabScope, "scope"],
  [ui.tabLogic, "logic"]
];
for (const [btn, name] of DOCK_TAB_BINDINGS) {
  if (btn) btn.onclick = () => setInstrumentTab(name);
}

const METER_MODE_BINDINGS = [
  [ui.modeVoltage, "voltage"],
  [ui.modeCurrent, "current"],
  [ui.modeResistance, "resistance"],
  [ui.modeContinuity, "continuity"]
];
for (const [btn, mode] of METER_MODE_BINDINGS) {
  if (!btn) continue;
  btn.onclick = () => {
    meterMode = mode;
    for (const [b, m] of METER_MODE_BINDINGS) {
      if (b) b.classList.toggle("active", m === mode);
    }
    updateMultimeterUI();
  };
}

if (ui.btnBindCh1) ui.btnBindCh1.onclick = () => setBindRequest(bindRequest === "scope1" ? null : "scope1");
if (ui.btnBindCh2) ui.btnBindCh2.onclick = () => setBindRequest(bindRequest === "scope2" ? null : "scope2");
if (ui.btnAddLaProbe) {
  ui.btnAddLaProbe.onclick = () => {
    if (bindRequest === "la") { setBindRequest(null); return; }
    if (laChannels.length >= 8) {
      if (ui.dockHint) ui.dockHint.textContent = "逻辑分析仪最多支持 8 个探针通道";
      return;
    }
    setBindRequest("la");
  };
}
if (ui.btnScopeClear) {
  ui.btnScopeClear.onclick = () => {
    scopeChannels[0].data = [];
    scopeChannels[1].data = [];
  };
}
if (ui.btnLaClear) {
  ui.btnLaClear.onclick = () => {
    laChannels.length = 0;
    renderLaChannelList();
  };
}
if (ui.btnApplyPower) ui.btnApplyPower.onclick = applyPower;
if (ui.btnUndo) ui.btnUndo.onclick = undo;
if (ui.btnRedo) ui.btnRedo.onclick = redo;

/* ===================== 画布交互 ===================== */
function getCanvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function onPointerDown(e) {
  if (e.button !== undefined && e.button !== 0) return;
  const mp = getCanvasPos(e);
  mouse = mp; clickStart = mp;
  hoverActive = true;
  hoverMouse.x = mp.x; hoverMouse.y = mp.y;
  if (bindRequest) {
    const target = findProbeTarget(mp.x, mp.y);
    if (target) completeBinding(target);
    else if (ui.dockHint) ui.dockHint.textContent = "未命中引脚 / 导线 / 元件，请继续点击目标（Esc 取消）";
    render();
    return;
  }
  dragMoved = false;
  dragComp = null; dragWire = null; clickSwitchTarget = null;
  interactionSnapshot = null; dragStartStore = null;
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }

  for (let ci = components.length - 1; ci >= 0; ci--) {
    const c = components[ci];
    const pid = c.hitTestPin(mp.x, mp.y);
    if (pid >= 0) {
      const gp = c.getPinGlobal(pid);
      dragWire = { comp: c, pin: pid, sx: gp.x, sy: gp.y };
      selectedComp = c;
      selectedPowerComponent = c.type === COMP_TYPE.POWER ? c : null;
      updatePowerPanel();
      updateProbe();
      render();
      return;
    }
  }

  for (let ci = components.length - 1; ci >= 0; ci--) {
    const c = components[ci];
    if (c.hitTestBody(mp.x, mp.y)) {
      selectedComp = c;
      selectedPowerComponent = c.type === COMP_TYPE.POWER ? c : null;
      updatePowerPanel();
      updateProbe();
      if (c.type === COMP_TYPE.SWITCH || c.type === COMP_TYPE.SPDT) clickSwitchTarget = c;
      dragComp = c;
      dragOffset.dx = mp.x - c.x;
      dragOffset.dy = mp.y - c.y;
      interactionSnapshot = snapshot();
      dragStartStore = { uid: c.uid, x: c.x, y: c.y };
      render();
      return;
    }
  }

  selectedComp = null;
  selectedPowerComponent = null;
  updatePowerPanel();
  updateProbe();
  render();
}

function onPointerMove(e) {
  const mp = getCanvasPos(e);
  mouse = mp;
  hoverActive = true;
  hoverMouse.x = mp.x; hoverMouse.y = mp.y;
  if (dragComp) {
    if (!dragMoved && Math.hypot(mp.x - clickStart.x, mp.y - clickStart.y) > 3) dragMoved = true;
    if (dragMoved) {
      const b = dragComp.getBounds();
      const halfW = (b.w + 12) / 2, halfH = (b.h + 12) / 2;
      dragComp.x = clamp(mp.x - dragOffset.dx, halfW + 4, Math.max(halfW + 4, canvasW - halfW - 4));
      dragComp.y = clamp(mp.y - dragOffset.dy, halfH + 18, Math.max(halfH + 18, canvasH - halfH - 4));
      layoutVersion++;
      render();
    }
    return;
  }
  if (dragWire) render();
}

function onPointerUp(e) {
  const mp = getCanvasPos(e);
  mouse = mp;

  if (dragComp && dragComp === clickSwitchTarget && !dragMoved) {
    saveUndo();
    dragComp.toggleSwitch();
    simDirty = true;
    simulateNow();
  } else if (dragComp && dragMoved && interactionSnapshot) {
    pushUndoSnapshot(interactionSnapshot);
  }

  if (dragWire) {
    let hitComp = null, hitPin = -1;
    for (let ci = components.length - 1; ci >= 0; ci--) {
      const c = components[ci];
      const pid = c.hitTestPin(mp.x, mp.y);
      if (pid >= 0) { hitComp = c; hitPin = pid; break; }
    }
    if (hitComp && hitPin >= 0 && !(hitComp === dragWire.comp && hitPin === dragWire.pin)) {
      const exists = wires.some(w =>
        (w.c1 === dragWire.comp && w.pin1 === dragWire.pin && w.c2 === hitComp && w.pin2 === hitPin) ||
        (w.c2 === dragWire.comp && w.pin2 === dragWire.pin && w.c1 === hitComp && w.pin1 === hitPin)
      );
      if (!exists) {
        saveUndo();
        wires.push(new Wire(dragWire.comp, dragWire.pin, hitComp, hitPin));
        simDirty = true;
        simulateNow();
      }
    }
    dragWire = null;
  }

  clickSwitchTarget = null;
  dragComp = null;
  interactionSnapshot = null;
  dragStartStore = null;
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  updateProbe();
  render();
}

canvas.addEventListener("pointerdown", onPointerDown);
canvas.addEventListener("pointermove", onPointerMove);
canvas.addEventListener("pointerleave", () => {
  hoverActive = false;
  activeProbeTarget = null;
  if (ui.probeTooltip) ui.probeTooltip.hidden = true;
  render();
});
canvas.addEventListener("pointerup", onPointerUp);
canvas.addEventListener("pointercancel", () => { dragComp = null; dragWire = null; clickSwitchTarget = null; interactionSnapshot = null; render(); });

canvas.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const mp = getCanvasPos(e);
  for (let i = wires.length - 1; i >= 0; i--) {
    if (wires[i].hitTest(mp.x, mp.y)) {
      saveUndo();
      wires.splice(i, 1);
      simDirty = true;
      simulateNow();
      render();
      return;
    }
  }
  for (let i = components.length - 1; i >= 0; i--) {
    const c = components[i];
    if (c.hitTestBody(mp.x, mp.y)) {
      saveUndo();
      wires = wires.filter(w => w.c1 !== c && w.c2 !== c);
      components.splice(i, 1);
      particles = particles.filter(p => p.wire.c1 !== c && p.wire.c2 !== c);
      if (selectedComp === c) selectedComp = null;
      if (selectedPowerComponent === c) selectedPowerComponent = null;
      updatePowerPanel();
      layoutVersion++;
      simDirty = true;
      simulateNow();
      updateProbe();
      render();
      return;
    }
  }
});

window.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) || "";
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (e.key === "Escape") {
    hideModal(ui.maskHelp);
    hideModal(ui.maskCopyright);
    if (bindRequest) {
      bindRequest = null;
      updateBindButtons();
      updateDockHint();
      if (ui.probeTooltip) ui.probeTooltip.hidden = true;
      render();
    }
    if (dragWire) { dragWire = null; render(); }
    return;
  }
  if (typing) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
  } else if (e.key === "Delete" || e.key === "Backspace") {
    if (selectedComp) { e.preventDefault(); deleteSelected(); }
  }
});

/* ===================== 画布缩放与动画循环 ===================== */
let lastFrameTime = performance.now();

function resizeCanvas() {
  const wrap = $("canvasWrap");
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  const w = Math.max(CANVAS_MIN_W, Math.floor(rect.width));
  const h = Math.max(CANVAS_MIN_H, Math.floor(rect.height));
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  canvasW = w;
  canvasH = h;
  layoutVersion++;
}

function updateClocks(now) {
  if (paused) return;
  for (const c of components) {
    if (c.type !== COMP_TYPE.CLOCK) continue;
    if (!c.nextToggle) c.nextToggle = now + c.clockPeriod;
    if (now >= c.nextToggle) {
      c.clockState = c.clockState ? 0 : 1;
      c.nextToggle += c.clockPeriod;
      if (c.nextToggle < now) c.nextToggle = now + c.clockPeriod;
      simDirty = true;
    }
  }
}

function drawLoop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;
  if (!paused) {
    updateClocks(now);
    if (simDirty) simulateNow();
    for (const p of particles) p.update(dt);
  } else if (simDirty) {
    simulateNow();
  }
  sampleInstruments(now);
  updateHoverProbeFrame();
  if (dockOpen) renderInstruments(now);
  render();
  requestAnimationFrame(drawLoop);
}

window.addEventListener("resize", () => {
  resizeCanvas();
  resizeInstrumentCanvases();
  render();
});

/* ===================== 预制电路 ===================== */
function addAt(type, x, y, opts = {}) {
  const c = new Component(type, x, y, opts);
  components.push(c);
  return c;
}

function connectPins(a, pa, b, pb) {
  if (!a || !b) return;
  if (a === b && pa === pb) return;
  const dup = wires.some(w =>
    (w.c1 === a && w.pin1 === pa && w.c2 === b && w.pin2 === pb) ||
    (w.c2 === a && w.pin2 === pa && w.c1 === b && w.pin1 === pb)
  );
  if (!dup) wires.push(new Wire(a, pa, b, pb));
}

function resetSceneForPreset() {
  components = [];
  wires = [];
  particles = [];
  selectedComp = null;
  selectedPowerComponent = null;
  updatePowerPanel();
  layoutVersion++;
}

function buildBasic(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 260, cy, { label: "电源", volt: 5, currentMax: 0.1 });
  const s = addAt(COMP_TYPE.SWITCH, cx - 40, cy, { label: "开关" });
  s.closed = true;
  const l = addAt(COMP_TYPE.LAMP, cx + 190, cy, { label: "灯泡" });
  connectPins(p, 0, s, 0);
  connectPins(s, 1, l, 0);
  connectPins(l, 1, p, 1);
}

function buildGatePreset(cx, cy, type) {
  const p = addAt(COMP_TYPE.POWER, cx - 350, cy, { label: "电源" });
  const a = addAt(COMP_TYPE.SWITCH, cx - 190, cy - 82, { label: "输入 A" });
  const b = addAt(COMP_TYPE.SWITCH, cx - 190, cy + 82, { label: "输入 B" });
  const g = addAt(type, cx, cy);
  const l = addAt(COMP_TYPE.LAMP, cx + 195, cy, { label: "输出" });
  connectPins(p, 0, a, 0);
  connectPins(p, 0, b, 0);
  connectPins(a, 1, g, 0);
  connectPins(b, 1, g, 1);
  connectPins(g, 2, l, 0);
  connectPins(l, 1, p, 1);
}

function buildNotPreset(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 320, cy, { label: "电源" });
  const a = addAt(COMP_TYPE.SWITCH, cx - 165, cy, { label: "输入 A" });
  const g = addAt(COMP_TYPE.NOT, cx + 10, cy);
  const l = addAt(COMP_TYPE.LAMP, cx + 200, cy, { label: "输出" });
  connectPins(p, 0, a, 0);
  connectPins(a, 1, g, 0);
  connectPins(g, 1, l, 0);
  connectPins(l, 1, p, 1);
}

function buildHalfAdder(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 365, cy, { label: "电源" });
  const swA = addAt(COMP_TYPE.SWITCH, cx - 245, cy - 88, { label: "输入 A" });
  const swB = addAt(COMP_TYPE.SWITCH, cx - 245, cy + 88, { label: "输入 B" });
  const jA = addAt(COMP_TYPE.JUNCTION, cx - 155, cy - 88);
  const jB = addAt(COMP_TYPE.JUNCTION, cx - 155, cy + 88);
  const xor = addAt(COMP_TYPE.XOR, cx - 25, cy - 88);
  const and = addAt(COMP_TYPE.AND, cx - 25, cy + 88);
  const lampS = addAt(COMP_TYPE.LAMP, cx + 175, cy - 88, { label: "本位和 S" });
  const lampCo = addAt(COMP_TYPE.LAMP, cx + 175, cy + 88, { label: "进位 Co" });

  connectPins(p, 0, swA, 0);
  connectPins(p, 0, swB, 0);
  connectPins(swA, 1, jA, 0);
  connectPins(swB, 1, jB, 0);
  connectPins(jA, 0, xor, 0);
  connectPins(jA, 0, and, 0);
  connectPins(jB, 0, xor, 1);
  connectPins(jB, 0, and, 1);
  connectPins(xor, 2, lampS, 0);
  connectPins(and, 2, lampCo, 0);
  connectPins(lampS, 1, p, 1);
  connectPins(lampCo, 1, p, 1);
}

function buildFullAdder(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 425, cy, { label: "电源" });
  const swA = addAt(COMP_TYPE.SWITCH, cx - 320, cy - 118, { label: "输入 A" });
  const swB = addAt(COMP_TYPE.SWITCH, cx - 320, cy - 18, { label: "输入 B" });
  const swCi = addAt(COMP_TYPE.SWITCH, cx - 320, cy + 92, { label: "进位 Cin" });
  const jA = addAt(COMP_TYPE.JUNCTION, cx - 222, cy - 118);
  const jB = addAt(COMP_TYPE.JUNCTION, cx - 222, cy - 18);
  const jCi = addAt(COMP_TYPE.JUNCTION, cx - 222, cy + 92);
  const xor1 = addAt(COMP_TYPE.XOR, cx - 110, cy - 78);
  const xor2 = addAt(COMP_TYPE.XOR, cx + 38, cy - 78);
  const and1 = addAt(COMP_TYPE.AND, cx - 110, cy + 42);
  const and2 = addAt(COMP_TYPE.AND, cx + 38, cy + 42);
  const or1 = addAt(COMP_TYPE.OR, cx + 180, cy + 42);
  const lampS = addAt(COMP_TYPE.LAMP, cx + 305, cy - 78, { label: "和 S" });
  const lampCo = addAt(COMP_TYPE.LAMP, cx + 305, cy + 42, { label: "进位 Co" });

  connectPins(p, 0, swA, 0);
  connectPins(p, 0, swB, 0);
  connectPins(p, 0, swCi, 0);
  connectPins(swA, 1, jA, 0);
  connectPins(swB, 1, jB, 0);
  connectPins(swCi, 1, jCi, 0);

  connectPins(jA, 0, xor1, 0);
  connectPins(jA, 0, and1, 0);
  connectPins(jB, 0, xor1, 1);
  connectPins(jB, 0, and1, 1);
  connectPins(xor1, 2, xor2, 0);
  connectPins(xor1, 2, and2, 0);
  connectPins(jCi, 0, xor2, 1);
  connectPins(jCi, 0, and2, 1);
  connectPins(and1, 2, or1, 0);
  connectPins(and2, 2, or1, 1);
  connectPins(xor2, 2, lampS, 0);
  connectPins(or1, 2, lampCo, 0);
  connectPins(lampS, 1, p, 1);
  connectPins(lampCo, 1, p, 1);
}

function buildDecoder(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 350, cy, { label: "电源" });
  const swA = addAt(COMP_TYPE.SWITCH, cx - 250, cy - 72, { label: "输入 A" });
  const swB = addAt(COMP_TYPE.SWITCH, cx - 250, cy + 72, { label: "输入 B" });
  const jA = addAt(COMP_TYPE.JUNCTION, cx - 160, cy - 72);
  const jB = addAt(COMP_TYPE.JUNCTION, cx - 160, cy + 72);
  const notA = addAt(COMP_TYPE.NOT, cx - 70, cy - 72);
  const notB = addAt(COMP_TYPE.NOT, cx - 70, cy + 72);
  const ys = [cy - 150, cy - 50, cy + 50, cy + 150];
  const ands = ys.map(y => addAt(COMP_TYPE.AND, cx + 85, y));
  const lamps = ys.map((y, i) => addAt(COMP_TYPE.LAMP, cx + 285, y, { label: `Y${i}` }));

  connectPins(p, 0, swA, 0);
  connectPins(p, 0, swB, 0);
  connectPins(swA, 1, jA, 0);
  connectPins(swB, 1, jB, 0);
  connectPins(jA, 0, notA, 0);
  connectPins(jB, 0, notB, 0);
  connectPins(jA, 0, ands[2], 0);
  connectPins(jA, 0, ands[3], 0);
  connectPins(jB, 0, ands[1], 1);
  connectPins(jB, 0, ands[3], 1);
  connectPins(notA, 1, ands[0], 0);
  connectPins(notA, 1, ands[1], 0);
  connectPins(notB, 1, ands[0], 1);
  connectPins(notB, 1, ands[2], 1);
  for (let i = 0; i < 4; i++) {
    connectPins(ands[i], 2, lamps[i], 0);
    connectPins(lamps[i], 1, p, 1);
  }
}

function buildComparator(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 380, cy, { label: "电源" });
  const swA = addAt(COMP_TYPE.SWITCH, cx - 270, cy - 92, { label: "输入 A" });
  const swB = addAt(COMP_TYPE.SWITCH, cx - 270, cy + 92, { label: "输入 B" });
  const jA = addAt(COMP_TYPE.JUNCTION, cx - 180, cy - 92);
  const jB = addAt(COMP_TYPE.JUNCTION, cx - 180, cy + 92);
  const notA = addAt(COMP_TYPE.NOT, cx - 85, cy - 92);
  const notB = addAt(COMP_TYPE.NOT, cx - 85, cy + 92);
  const xorG = addAt(COMP_TYPE.XOR, cx + 40, cy - 120);
  const notXor = addAt(COMP_TYPE.NOT, cx + 160, cy - 120);
  const andGT = addAt(COMP_TYPE.AND, cx + 40, cy);
  const andLT = addAt(COMP_TYPE.AND, cx + 40, cy + 120);
  const lampEQ = addAt(COMP_TYPE.LAMP, cx + 305, cy - 120, { label: "EQ (A=B)" });
  const lampGT = addAt(COMP_TYPE.LAMP, cx + 305, cy, { label: "GT (A>B)" });
  const lampLT = addAt(COMP_TYPE.LAMP, cx + 305, cy + 120, { label: "LT (A<B)" });

  connectPins(p, 0, swA, 0);
  connectPins(p, 0, swB, 0);
  connectPins(swA, 1, jA, 0);
  connectPins(swB, 1, jB, 0);
  connectPins(jA, 0, notA, 0);
  connectPins(jB, 0, notB, 0);
  connectPins(jA, 0, xorG, 0);
  connectPins(jB, 0, xorG, 1);
  connectPins(jA, 0, andGT, 0);
  connectPins(notB, 1, andGT, 1);
  connectPins(notA, 1, andLT, 0);
  connectPins(jB, 0, andLT, 1);
  connectPins(xorG, 2, notXor, 0);
  connectPins(notXor, 1, lampEQ, 0);
  connectPins(andGT, 2, lampGT, 0);
  connectPins(andLT, 2, lampLT, 0);
  connectPins(lampEQ, 1, p, 1);
  connectPins(lampGT, 1, p, 1);
  connectPins(lampLT, 1, p, 1);
}

function buildDFF(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 370, cy, { label: "电源" });
  const swD = addAt(COMP_TYPE.SWITCH, cx - 215, cy - 105, { label: "D" });
  const swClk = addAt(COMP_TYPE.SWITCH, cx - 215, cy, { label: "CLK" });
  const swRst = addAt(COMP_TYPE.SWITCH, cx - 215, cy + 105, { label: "RST" });
  const dff = addAt(COMP_TYPE.DFF, cx - 15, cy);
  const lampQ = addAt(COMP_TYPE.LAMP, cx + 190, cy - 75, { label: "Q" });
  const lampQn = addAt(COMP_TYPE.LAMP, cx + 190, cy + 75, { label: "Qn" });

  connectPins(p, 0, swD, 0);
  connectPins(p, 0, swClk, 0);
  connectPins(p, 0, swRst, 0);
  connectPins(swD, 1, dff, 0);
  connectPins(swClk, 1, dff, 1);
  connectPins(swRst, 1, dff, 3);
  connectPins(dff, 4, lampQ, 0);
  connectPins(dff, 5, lampQn, 0);
  connectPins(lampQ, 1, p, 1);
  connectPins(lampQn, 1, p, 1);
}

function buildJKFF(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 410, cy, { label: "电源" });
  const swJ = addAt(COMP_TYPE.SWITCH, cx - 255, cy - 145, { label: "J" });
  const swK = addAt(COMP_TYPE.SWITCH, cx - 255, cy - 50, { label: "K" });
  const swClk = addAt(COMP_TYPE.SWITCH, cx - 255, cy + 45, { label: "CLK" });
  const swRst = addAt(COMP_TYPE.SWITCH, cx - 255, cy + 140, { label: "RST" });
  const jk = addAt(COMP_TYPE.JKFF, cx - 20, cy + 5);
  const lampQ = addAt(COMP_TYPE.LAMP, cx + 190, cy - 75, { label: "Q" });
  const lampQn = addAt(COMP_TYPE.LAMP, cx + 190, cy + 80, { label: "Qn" });

  connectPins(p, 0, swJ, 0);
  connectPins(p, 0, swK, 0);
  connectPins(p, 0, swClk, 0);
  connectPins(p, 0, swRst, 0);
  connectPins(swJ, 1, jk, 0);
  connectPins(swK, 1, jk, 1);
  connectPins(swClk, 1, jk, 2);
  connectPins(swRst, 1, jk, 4);
  connectPins(jk, 5, lampQ, 0);
  connectPins(jk, 6, lampQn, 0);
  connectPins(lampQ, 1, p, 1);
  connectPins(lampQn, 1, p, 1);
}

function buildCounter4(cx, cy) {
  const clk = addAt(COMP_TYPE.CLOCK, cx - 425, cy - 70, { label: "脉冲时钟", clockPeriod: 650 });
  const xs = [cx - 285, cx - 115, cx + 55, cx + 225];
  const dffs = xs.map((x, i) => addAt(COMP_TYPE.DFF, x, cy - 70, { label: `位 ${i}` }));
  const seg = addAt(COMP_TYPE.SEG7, cx + 395, cy + 50, { label: "十六进制显示" });

  connectPins(clk, 0, dffs[0], 1);
  for (let i = 0; i < 4; i++) {
    connectPins(dffs[i], 5, dffs[i], 0);
    connectPins(dffs[i], 4, seg, i);
    if (i < 3) connectPins(dffs[i], 5, dffs[i + 1], 1);
  }
}

function buildLedPreset(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 300, cy, { label: "电源" });
  const s = addAt(COMP_TYPE.SWITCH, cx - 150, cy, { label: "开关" });
  const r = addAt(COMP_TYPE.RESISTOR, cx + 5, cy, { label: "限流电阻", resistance: 100 });
  const led = addAt(COMP_TYPE.LED, cx + 170, cy, { label: "LED" });
  s.closed = true;
  connectPins(p, 0, s, 0);
  connectPins(s, 1, r, 0);
  connectPins(r, 1, led, 0);
  connectPins(led, 1, p, 1);
}

function buildDimming(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 310, cy, { label: "电源" });
  const s = addAt(COMP_TYPE.SWITCH, cx - 160, cy, { label: "开关" });
  const pot = addAt(COMP_TYPE.POT, cx, cy, { label: "可变电阻", resistance: 100 });
  const lamp = addAt(COMP_TYPE.LAMP, cx + 180, cy, { label: "灯泡" });
  s.closed = true;
  connectPins(p, 0, s, 0);
  connectPins(s, 1, pot, 0);
  connectPins(pot, 1, lamp, 0);
  connectPins(lamp, 1, p, 1);
}

function buildAlarm(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 350, cy, { label: "电源" });
  const swA = addAt(COMP_TYPE.SWITCH, cx - 205, cy - 82, { label: "输入 A" });
  const swB = addAt(COMP_TYPE.SWITCH, cx - 205, cy + 82, { label: "输入 B" });
  const xor = addAt(COMP_TYPE.XOR, cx - 20, cy - 82, { label: "异或门" });
  const jOut = addAt(COMP_TYPE.JUNCTION, cx + 60, cy - 82);
  const buz = addAt(COMP_TYPE.BUZZER, cx + 190, cy - 82, { label: "蜂鸣器" });
  const r = addAt(COMP_TYPE.RESISTOR, cx + 185, cy + 82, { label: "限流电阻", resistance: 100 });
  const led = addAt(COMP_TYPE.LED, cx + 330, cy + 82, { label: "LED" });
  connectPins(p, 0, swA, 0);
  connectPins(p, 0, swB, 0);
  connectPins(swA, 1, xor, 0);
  connectPins(swB, 1, xor, 1);
  connectPins(xor, 2, jOut, 0);
  connectPins(jOut, 0, buz, 0);
  connectPins(jOut, 0, r, 0);
  connectPins(buz, 1, p, 1);
  connectPins(r, 1, led, 0);
  connectPins(led, 1, p, 1);
}

function buildMetering(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 410, cy, { label: "电源" });
  const s = addAt(COMP_TYPE.SWITCH, cx - 275, cy, { label: "开关" });
  const r = addAt(COMP_TYPE.RESISTOR, cx - 135, cy, { label: "定值电阻", resistance: 100 });
  const am = addAt(COMP_TYPE.AMMETER, cx + 10, cy, { label: "电流表" });
  const jL = addAt(COMP_TYPE.JUNCTION, cx + 100, cy);
  const lamp = addAt(COMP_TYPE.LAMP, cx + 190, cy, { label: "灯泡" });
  const jR = addAt(COMP_TYPE.JUNCTION, cx + 280, cy);
  const vm = addAt(COMP_TYPE.VOLTMETER, cx + 190, cy + 130, { label: "电压表" });
  s.closed = true;
  connectPins(p, 0, s, 0);
  connectPins(s, 1, r, 0);
  connectPins(r, 1, am, 0);
  connectPins(am, 1, jL, 0);
  connectPins(jL, 0, lamp, 0);
  connectPins(lamp, 1, jR, 0);
  connectPins(jR, 0, p, 1);
  connectPins(jL, 0, vm, 0);
  connectPins(jR, 0, vm, 1);
}

function buildSpdt(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 300, cy, { label: "电源" });
  const spdt = addAt(COMP_TYPE.SPDT, cx - 110, cy, { label: "单刀双掷" });
  const lamp = addAt(COMP_TYPE.LAMP, cx + 85, cy - 75, { label: "灯泡" });
  const buz = addAt(COMP_TYPE.BUZZER, cx + 85, cy + 75, { label: "蜂鸣器" });
  connectPins(p, 0, spdt, 0);
  connectPins(spdt, 1, lamp, 0);
  connectPins(spdt, 2, buz, 0);
  connectPins(lamp, 1, p, 1);
  connectPins(buz, 1, p, 1);
}

function buildIC7400Demo(cx, cy) {
  const p = addAt(COMP_TYPE.POWER, cx - 330, cy, { label: "电源" });
  const sw = addAt(COMP_TYPE.SWITCH, cx - 180, cy, { label: "输入" });
  const ic = addAt(COMP_TYPE.IC7400, cx + 40, cy, { label: "74HC00" });
  const lamp = addAt(COMP_TYPE.LAMP, cx + 285, cy, { label: "输出" });
  sw.closed = true;
  connectPins(p, 0, sw, 0);
  connectPins(sw, 1, ic, ic.pinIndex["1A"]);
  connectPins(sw, 1, ic, ic.pinIndex["1B"]);
  connectPins(ic, ic.pinIndex["1Y"], lamp, 0);
  connectPins(lamp, 1, p, 1);
}

function buildIC74161Counter(cx, cy) {
  const clk = addAt(COMP_TYPE.CLOCK, cx - 330, cy, { label: "脉冲时钟", clockPeriod: 650 });
  const ic = addAt(COMP_TYPE.IC74161, cx - 80, cy, { label: "74HC161" });
  const seg = addAt(COMP_TYPE.SEG7, cx + 215, cy, { label: "计数显示" });
  connectPins(clk, 0, ic, ic.pinIndex["CLK"]);
  for (let i = 0; i < 4; i++) {
    connectPins(ic, ic.pinIndex["Q" + i], seg, i);
  }
}

const PRESET_BUILDERS = {
  basic: buildBasic,
  ic7400Demo: buildIC7400Demo,
  ic74161Counter: buildIC74161Counter,
  andGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.AND),
  orGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.OR),
  xorGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.XOR),
  nandGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.NAND),
  norGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.NOR),
  xnorGate: (cx, cy) => buildGatePreset(cx, cy, COMP_TYPE.XNOR),
  notGate: buildNotPreset,
  halfAdder: buildHalfAdder,
  fullAdder: buildFullAdder,
  decoder2to4: buildDecoder,
  comparator: buildComparator,
  dff: buildDFF,
  jkff: buildJKFF,
  counter4bit: buildCounter4,
  ledCircuit: buildLedPreset,
  dimming: buildDimming,
  alarm: buildAlarm,
  metering: buildMetering,
  spdt: buildSpdt
};

function centerCanvasView() {
  const scroller = $("canvasScroll");
  if (!scroller) return;
  const maxScroll = Math.max(0, canvasW - scroller.clientWidth);
  if (maxScroll > 0) scroller.scrollLeft = Math.round(maxScroll / 2);
}

function loadPreset(name, opts = {}) {
  const builder = PRESET_BUILDERS[name];
  if (!builder) return;
  if (!opts.skipUndo) saveUndo();
  resetSceneForPreset();
  const cx = canvasW / 2, cy = canvasH / 2;
  builder(cx, cy);
  const now = performance.now();
  for (const c of components) {
    if (c.type === COMP_TYPE.CLOCK) c.nextToggle = now + c.clockPeriod;
  }
  layoutVersion++;
  selectedComp = null;
  selectedPowerComponent = null;
  updatePowerPanel();
  updateHistoryButtons();
  simDirty = true;
  simulateNow();
  updateProbe();
  render();
  centerCanvasView();
  if (ui.builtinCircuit) ui.builtinCircuit.value = "";
}

if (ui.builtinCircuit) {
  ui.builtinCircuit.onchange = () => {
    const v = ui.builtinCircuit.value;
    if (v) loadPreset(v);
    ui.builtinCircuit.value = "";
  };
}

/* ===================== 元件库按钮 ===================== */
const PALETTE_BUTTONS = {
  addPower: COMP_TYPE.POWER,
  addSwitch: COMP_TYPE.SWITCH,
  addSpdt: COMP_TYPE.SPDT,
  addLamp: COMP_TYPE.LAMP,
  addResistor: COMP_TYPE.RESISTOR,
  addPot: COMP_TYPE.POT,
  addDiode: COMP_TYPE.DIODE,
  addLed: COMP_TYPE.LED,
  addBuzzer: COMP_TYPE.BUZZER,
  addAmmeter: COMP_TYPE.AMMETER,
  addVoltmeter: COMP_TYPE.VOLTMETER,
  addNpn: COMP_TYPE.NPN,
  addJunction: COMP_TYPE.JUNCTION,
  addAnd: COMP_TYPE.AND,
  addOr: COMP_TYPE.OR,
  addNot: COMP_TYPE.NOT,
  addXor: COMP_TYPE.XOR,
  addNand: COMP_TYPE.NAND,
  addNor: COMP_TYPE.NOR,
  addXnor: COMP_TYPE.XNOR,
  addBuf: COMP_TYPE.BUF,
  addIC7400: COMP_TYPE.IC7400,
  addIC7404: COMP_TYPE.IC7404,
  addIC7408: COMP_TYPE.IC7408,
  addIC7432: COMP_TYPE.IC7432,
  addIC7486: COMP_TYPE.IC7486,
  addIC74138: COMP_TYPE.IC74138,
  addIC74161: COMP_TYPE.IC74161,
  addIC74283: COMP_TYPE.IC74283,
  addDff: COMP_TYPE.DFF,
  addJkff: COMP_TYPE.JKFF,
  add7seg: COMP_TYPE.SEG7,
  addClock: COMP_TYPE.CLOCK
};
for (const [id, type] of Object.entries(PALETTE_BUTTONS)) {
  const el = $(id);
  if (el) el.onclick = () => addComp(type);
}

/* ===================== 保存 / 加载 / 清空 ===================== */
function saveProject() {
  const data = JSON.stringify(snapshot(), null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  a.href = url;
  a.download = `电路工程_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
if (ui.btnSave) ui.btnSave.onclick = saveProject;
if (ui.btnLoad && ui.fileInput) {
  ui.btnLoad.onclick = () => { ui.fileInput.value = ""; ui.fileInput.click(); };
  ui.fileInput.onchange = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!data || !Array.isArray(data.compData)) throw new Error("invalid");
        saveUndo();
        restoreState(data);
        updateProbe();
        render();
      } catch (_) {
        alert("工程文件解析失败，请选择由本教具保存的 JSON 文件。");
      }
    };
    reader.readAsText(f);
    ui.fileInput.value = "";
  };
}
if (ui.btnClear) {
  ui.btnClear.onclick = () => {
    if (!components.length && !wires.length) return;
    if (!confirm("确定清空整个画布？该操作可以撤销。")) return;
    saveUndo();
    components = [];
    wires = [];
    particles = [];
    selectedComp = null;
    selectedPowerComponent = null;
    updatePowerPanel();
    layoutVersion++;
    simDirty = true;
    simulateNow();
    updateProbe();
    render();
  };
}

/* ===================== 初始化 ===================== */
function init() {
  if (ui.instrumentDock && window.innerHeight >= 760) {
    dockOpen = true;
    ui.instrumentDock.classList.add("open");
  }
  resizeCanvas();
  updatePowerPanel();
  updateHistoryButtons();
  updateScopeLabels();
  renderLaChannelList();
  updateDockHint();
  updateBindButtons();
  setInstrumentTab("multimeter");
  loadPreset("basic", { skipUndo: true });
  lastFrameTime = performance.now();
  lastSampleTime = performance.now();
  requestAnimationFrame(drawLoop);
}

init();
