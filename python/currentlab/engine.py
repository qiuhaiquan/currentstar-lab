"""Pure Python circuit simulation engine for CurrentStar Lab.

The engine is intentionally framework independent.  GUI, CLI and plugins use
the same ``Circuit`` API.  It implements the same nodal-analysis core as the
Web edition (DC operating point, companion models for C/L/wire inductance,
logic gates, 74HC IC subset, PWM MCU and LED matrix row/column scanning).
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Tuple

# ----------------------------------------------------------------- constants
DIGITAL_VH = 5.0
DIGITAL_THRESHOLD = 2.5
G_LEAK = 1e-12
R_WIRE = 0.02
R_POWER_INT = 0.01
R_SWITCH_ON = 0.02
R_SWITCH_OFF = 1e7
R_LAMP = 80.0
LAMP_RATED_V = 5.0
DIODE_VF = 0.7
DIODE_RON = 5.0
DIODE_ROFF = 1e7
LED_VF = 1.8
LED_RON = 20.0
LED_ROFF = 1e7
ZENER_VZ = 5.1
ZENER_RON = 5.0
SCHOTTKY_VF = 0.3
R_BUZZER = 120.0
BUZZER_ON_V = 1.5
R_AMMETER = 0.05
R_VOLTMETER = 1e7
NPN_RON = 20.0
PNP_RON = 20.0
NPN_ROFF = 1e7
MOS_RON = 8.0
MOS_ROFF = 1e7
MOS_VTH = 2.0
R_SERVO_ON = 120.0
R_SERVO_OFF = 1e7
SERVO_VMIN = 2.5
R_MOTOR = 30.0
R_RELAY_COIL = 120.0
R_CONTACTOR_COIL = 100.0
R_FUSE = 0.05
R_SOLAR = 20.0
R_TESLA = 140.0
R_ELECTROMAGNET = 60.0
R_INDUCTION_WINDING = 30.0
R_FACTORY = 60.0
REG_OUT_V = 5.0
OPTO_LED_VF = 1.2
OPTO_LED_RON = 20.0
OPTO_LED_ROFF = 1e7
OPTO_OUT_RON = 20.0
OPTO_OUT_ROFF = 1e7
OPTO_TRIGGER_I = 0.0005
SCR_RON = 5.0
SCR_ROFF = 1e7
SCR_VGT = 0.8
SCR_IH = 0.015
LOGIC_ROUT = 10.0
R_PULLDOWN = 100000.0
R_INDUCTOR = 0.1
DEFAULT_TRANSIENT_DT = 1.0 / 60.0
DEFAULT_INDUCTANCE = 2.0
DEFAULT_CAPACITANCE = 0.001
MCU_PWM_PERIOD = 0.01
PWM_SUBSTEP_DT = 0.0005
WIRE_IND_PER_PX = 1.2e-4
WIRE_IND_MIN = 0.0005
WIRE_IND_MAX = 0.1

GATE_TYPES = {"and", "or", "not", "xor", "nand", "nor", "xnor", "buf"}
IC_GATES = {
    "ic7400": ("nand", 4), "ic7402": ("nor", 4), "ic7404": ("not", 6),
    "ic7408": ("and", 4), "ic7432": ("or", 4), "ic7486": ("xor", 4),
    "ic7410": ("nand3", 3), "ic7411": ("and3", 3),
}
TWO_PIN_TYPES = {
    "power", "gnd", "switch", "pushbutton", "thermostat", "hvbreaker",
    "hvisolator", "reed", "spdt", "resistor", "pot", "ldr", "ntc", "ptc",
    "humid", "cap", "inductor", "fuse", "lamp", "motor", "solar", "tesla",
    "electromagnet", "txantenna", "rxantenna", "factoryfan", "waterpump",
    "conveyor", "welder", "diode", "schottky", "zener", "led", "buzzer",
    "ammeter", "voltmeter", "dff", "jkff", "seg7", "clock", "random",
    "integrator", "ledmatrix", "magnet", "pcb",
}

PIN_LAYOUTS: Dict[str, List[str]] = {
    "power": ["+", "-"], "gnd": ["GND"], "switch": ["in", "out"],
    "pushbutton": ["in", "out"], "spdt": ["COM", "L", "R"],
    "resistor": ["1", "2"], "pot": ["1", "2"], "cap": ["+", "-"],
    "inductor": ["1", "2"], "fuse": ["1", "2"], "lamp": ["1", "2"],
    "motor": ["1", "2"], "buzzer": ["+", "-"], "diode": ["A", "K"],
    "schottky": ["A", "K"], "zener": ["A", "K"], "led": ["A", "K"],
    "npn": ["B", "C", "E"], "pnp": ["B", "C", "E"], "nmos": ["G", "D", "S"],
    "scr": ["A", "K", "G"], "opto": ["A", "K", "C", "E"], "vtube": ["G", "P", "K"],
    "relay": ["COIL+", "COIL-", "COM", "NO"],
    "contactor": ["COIL+", "COIL-", "COM", "NO"],
    "cmp": ["+", "-", "OUT"], "reg7805": ["IN", "GND", "OUT"],
    "servo": ["V+", "GND", "SIG"], "and": ["A", "B", "out"],
    "or": ["A", "B", "out"], "xor": ["A", "B", "out"],
    "nand": ["A", "B", "out"], "nor": ["A", "B", "out"],
    "xnor": ["A", "B", "out"], "not": ["A", "out"], "buf": ["A", "out"],
    "dff": ["D", "CLK", "SET", "RST", "Q", "Qn"],
    "jkff": ["J", "K", "CLK", "SET", "RST", "Q", "Qn"],
    "seg7": ["D0", "D1", "D2", "D3"], "clock": ["CLK"],
    "random": ["OUT"], "integrator": ["IN", "GND", "OUT"],
    "txantenna": ["SIG", "GND"], "rxantenna": ["SIG", "GND"],
    "wifimodule": ["VCC", "GND", "TX", "RX"],
    "btmodule": ["VCC", "GND", "TX", "RX"],
    "hvpower": ["+", "-"], "hvbreaker": ["in", "out"], "hvisolator": ["in", "out"],
    "inductionmotor": ["U", "V", "W", "N"],
    "thermostat": ["1", "2"], "humid": ["1", "2"], "ldr": ["1", "2"],
    "ntc": ["1", "2"], "ptc": ["1", "2"], "solar": ["+", "-"],
    "ammeter": ["1", "2"], "voltmeter": ["1", "2"], "tesla": ["1", "2"],
    "electromagnet": ["1", "2"], "reed": ["1", "2"], "magnet": [],
    "factoryfan": ["1", "2"], "waterpump": ["1", "2"], "conveyor": ["1", "2"],
    "welder": ["1", "2"], "pcb": [], "mcu": [f"D{i}" for i in range(8)],
    "ledmatrix": [f"R{i}" for i in range(8)] + [f"C{i}" for i in range(8)],
    "ic7400": [], "ic7402": [], "ic7404": [], "ic7408": [], "ic7432": [],
    "ic7486": [], "ic7410": [], "ic7411": [], "ic74138": [],
    "ic74151": [], "ic74161": [], "ic74283": [], "ic74573": [], "ic74595": [],
}


def pin_names(comp_type: str) -> List[str]:
    if comp_type in PIN_LAYOUTS:
        return list(PIN_LAYOUTS[comp_type])
    if comp_type in IC_GATES:
        gate, n = IC_GATES[comp_type]
        names: List[str] = ["GND"]
        if gate == "not":
            for i in range(1, n + 1):
                names += [f"{i}A", f"{i}Y"]
        elif gate.endswith("3"):
            base = gate[:-1]
            for i in range(1, n + 1):
                names += [f"{i}A", f"{i}B", f"{i}C", f"{i}Y"]
        else:
            for i in range(1, n + 1):
                names += [f"{i}A", f"{i}B", f"{i}Y"]
        names.append("VCC")
        return names
    if comp_type == "ic74138":
        return ["A", "B", "C", "G1", "G2A", "G2B"] + [f"Y{i}" for i in range(8)] + ["GND", "VCC"]
    if comp_type == "ic74151":
        return ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "B", "C", "G", "Y", "W", "GND", "VCC"]
    if comp_type == "ic74161":
        return ["CLK", "RST", "LOAD", "D0", "D1", "D2", "D3", "Q0", "Q1", "Q2", "Q3", "RCO", "GND", "VCC"]
    if comp_type == "ic74283":
        return ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C0", "S1", "S2", "S3", "S4", "C4", "GND", "VCC"]
    if comp_type == "ic74573":
        return ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "LE", "OE"] + [f"Q{i}" for i in range(8)] + ["GND", "VCC"]
    if comp_type == "ic74595":
        return ["SER", "SRCLK", "RCLK", "OE", "SRCLR", "QH"] + [f"Q{i}" for i in range(8)] + ["GND", "VCC"]
    return ["1", "2"]


class Wire:
    def __init__(self, c1: "Component", p1: int, c2: "Component", p2: int):
        self.c1, self.p1, self.c2, self.p2 = c1, p1, c2, p2
        self.current = 0.0
        self.avg_current = 0.0
        self.voltage = 0.0
        self.powered = False
        self.inductance_override: Optional[float] = None
        self.inductance: Optional[float] = None
        self._ind_g: Optional[float] = None
        self._ind_ieq = 0.0
        self._vis_init = False

    def resistance(self, circuit: "Circuit") -> float:
        return R_WIRE * (1 + 0.00393 * (circuit.env.get("tempC", 25) - 25))

    def length(self) -> float:
        a = self.c1.pin_pos(self.p1)
        b = self.c2.pin_pos(self.p2)
        return math.hypot(b[0] - a[0], b[1] - a[1])

    def get_inductance(self) -> float:
        if self.inductance_override is not None:
            return max(0.0, float(self.inductance_override))
        if self.inductance is None:
            self.inductance = max(WIRE_IND_MIN, min(WIRE_IND_MAX, self.length() * WIRE_IND_PER_PX))
        return self.inductance


@dataclass
class Component:
    type: str
    x: float = 0.0
    y: float = 0.0
    label: str = ""
    opts: Dict[str, Any] = field(default_factory=dict)
    uid: int = 0
    pins: List[str] = field(init=False)
    pin_volt: List[float] = field(init=False)
    current: float = 0.0
    power_current: float = 0.0
    terminal_volt: float = 0.0
    limited: bool = False
    lamp_voltage: float = 0.0
    lamp_level: float = 0.0
    led_on: bool = False
    led_level: float = 0.0
    diode_on: bool = False
    zener_mode: int = 0
    npn_on: bool = False
    pnp_on: bool = False
    mos_on: bool = False
    scr_on: bool = False
    opto_diode_on: bool = False
    opto_on: bool = False
    input_current: float = 0.0
    logic_out: int = 0
    Q: int = 0
    Qn: int = 1
    clk_prev: int = -1
    relay_on: bool = False
    reg_on: bool = False
    servo_on: bool = False
    servo_signal: Optional[float] = None
    servo_angle: float = 0.0
    motor_on: bool = False
    motor_level: float = 0.0
    buzzer_on: bool = False
    buzzer_level: float = 0.0
    clock_state: int = 0
    clock_period: float = 500.0
    next_toggle: float = 0.0
    random_state: int = 0
    random_period: float = 200.0
    random_next: float = 0.0
    integrator_out: float = 0.0
    integrator_target: float = 0.0
    integrator_rate: float = 1.0
    integrator_active: bool = False
    ic_out: List[int] = field(default_factory=list)
    ic_state: int = 0
    hex_val: int = 0
    wireless_sending: bool = False
    wireless_receiving: bool = False
    wireless_powered: bool = False
    wireless_peer: Optional["Component"] = None
    fan_on: bool = False
    pump_on: bool = False
    conveyor_on: bool = False
    welder_on: bool = False
    motor3_on: bool = False
    tesla_on: bool = False
    magnet_on: bool = False
    reed_closed: bool = False
    closed: bool = False
    _ind_g: Optional[float] = None
    _ind_ieq: float = 0.0
    _ind_current: float = 0.0
    _cap_g: Optional[float] = None
    _cap_ieq: float = 0.0
    _vis_init: bool = False
    # MCU
    mcu_modes: List[str] = field(default_factory=lambda: ["INPUT"] * 8)
    mcu_out: List[int] = field(default_factory=lambda: [0] * 8)
    mcu_pwm: List[Optional[int]] = field(default_factory=lambda: [None] * 8)
    mcu_pwm_period: float = MCU_PWM_PERIOD
    mcu_error: str = ""
    mcu_tape: List[Tuple[str, Any]] = field(default_factory=list)
    mcu_tape_index: int = 0
    mcu_next_run: float = 0.0
    mcu_serial: str = ""

    def __post_init__(self) -> None:
        self.pins = pin_names(self.type)
        self.pin_volt = [0.0] * max(1, len(self.pins))
        self.closed = bool(self.opts.get("closed", self.closed))
        self.clock_period = float(self.opts.get("clockPeriod", self.clock_period))
        self.random_period = float(self.opts.get("randomPeriod", self.random_period))
        self.integrator_rate = float(self.opts.get("integratorRate", self.integrator_rate))
        self.mcu_pwm_period = float(self.opts.get("mcuPwmPeriod", MCU_PWM_PERIOD))
        self.wireless_channel = int(self.opts.get("wirelessChannel", 1))
        self.wireless_range = int(self.opts.get("wirelessRange", 300))
        self.pcb_w = float(self.opts.get("pcbW", 480))
        self.pcb_h = float(self.opts.get("pcbH", 300))
        self._prepare_ic()

    @property
    def resistance(self) -> float:
        t = self.type
        if t == "ldr":
            return max(100.0, 100000.0 * (1000.0 / max(10.0, float(self.opts.get("light", 1000)))))
        if t == "ntc":
            return max(100.0, 10000.0 * math.exp(-0.04 * (float(self.opts.get("tempC", 25)) - 25)))
        if t == "ptc":
            return max(100.0, 1000.0 * (1 + 0.06 * max(0.0, float(self.opts.get("tempC", 25)) - 25)))
        if t == "humid":
            return max(1000.0, 200000.0 / max(1.0, float(self.opts.get("humidity", 50))))
        return max(0.01, float(self.opts.get("resistance", 100.0)))

    def pin_pos(self, idx: int) -> Tuple[float, float]:
        # simple layout used for wire inductance length and GUI drawing
        n = max(1, len(self.pins))
        if self.type in ("power", "gnd", "resistor", "lamp", "diode", "led", "cap", "inductor", "switch"):
            return (self.x + (-40 if idx == 0 else 40), self.y)
        return (self.x, self.y - 20 + (40 * idx / max(1, n - 1)) if n > 1 else self.y)

    def _prepare_ic(self) -> None:
        if self.type in IC_GATES or self.type in {"ic74138", "ic74151", "ic74161", "ic74283", "ic74573", "ic74595"}:
            n = max(1, len(self.pins))
            idx = {name: i for i, name in enumerate(self.pins)}
            self.pin_index = idx  # type: ignore[attr-defined]
            if not self.ic_out or len(self.ic_out) != n:
                self.ic_out = [0] * n
        else:
            self.pin_index = {name: i for i, name in enumerate(self.pins)}  # type: ignore[attr-defined]


def pin_high(comp: Component, idx: int) -> bool:
    return idx < len(comp.pin_volt) and comp.pin_volt[idx] > DIGITAL_THRESHOLD


def _solve_linear(A: List[List[float]], b: List[float]) -> List[float]:
    n = len(b)
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(A[r][col]))
        if pivot != col:
            A[col], A[pivot] = A[pivot], A[col]
            b[col], b[pivot] = b[pivot], b[col]
        pv = A[col][col]
        if abs(pv) < 1e-15:
            pv = A[col][col] = 1e-15
        for r in range(col + 1, n):
            factor = A[r][col] / pv
            if abs(factor) < 1e-18:
                continue
            A[r][col] = 0.0
            for c in range(col + 1, n):
                A[r][c] -= factor * A[col][c]
            b[r] -= factor * b[col]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = b[i]
        for j in range(i + 1, n):
            s -= A[i][j] * x[j]
        x[i] = s / (A[i][i] if abs(A[i][i]) > 1e-15 else 1e-15)
    return x


class MiniArduino:
    """Small Arduino C++ subset compiler used by the native MCU plugin."""

    CALLS = {"pinMode", "digitalWrite", "analogWrite", "delay", "delayMicroseconds", "tone", "noTone"}

    def __init__(self, code: str):
        self.code = re.sub(r"//.*?$|/\*.*?\*/", "", code or "", flags=re.S | re.M)
        self.vars: Dict[str, float] = {}

    def _function_body(self, name: str) -> str:
        m = re.search(rf"\bvoid\s+{name}\s*\([^)]*\)\s*\{{", self.code)
        if not m:
            return ""
        i = m.end() - 1
        depth = 0
        for j in range(i, len(self.code)):
            if self.code[j] == "{":
                depth += 1
            elif self.code[j] == "}":
                depth -= 1
                if depth == 0:
                    return self.code[i + 1:j]
        return ""

    def _eval(self, expr: str) -> float:
        expr = expr.strip().replace("true", "1").replace("false", "0")
        expr = expr.replace("HIGH", "1").replace("LOW", "0")
        for name in sorted(self.vars, key=len, reverse=True):
            expr = re.sub(rf"\b{re.escape(name)}\b", str(self.vars[name]), expr)
        if not re.fullmatch(r"[0-9eE+\-*/().\s]+", expr):
            raise ValueError(expr)
        return float(eval(expr, {"__builtins__": {}}, {}))

    def _split_statements(self, body: str) -> List[Tuple[str, str]]:
        """Return (kind, text) statements. Handles ``for (...) { ... }``."""
        out: List[Tuple[str, str]] = []
        i = 0
        n = len(body)
        while i < n:
            while i < n and body[i].isspace():
                i += 1
            if i >= n:
                break
            if body.startswith("for", i) and (i + 3 >= n or not body[i + 3].isalnum()):
                p = body.find("(", i)
                q = body.find(")", p) if p >= 0 else -1
                if p < 0 or q < 0:
                    break
                header = body[p + 1:q]
                j = q + 1
                while j < n and body[j].isspace():
                    j += 1
                if j < n and body[j] == "{":
                    depth = 0
                    k = j
                    while k < n:
                        if body[k] == "{":
                            depth += 1
                        elif body[k] == "}":
                            depth -= 1
                            if depth == 0:
                                break
                        k += 1
                    inner = body[j + 1:k]
                    out.append(("for", header + "\x00" + inner))
                    i = k + 1
                else:
                    k = body.find(";", j)
                    if k < 0:
                        k = n
                    out.append(("for", header + "\x00" + body[j:k + 1]))
                    i = k + 1
                continue
            if body[i] == "{":
                depth = 0
                k = i
                while k < n:
                    if body[k] == "{":
                        depth += 1
                    elif body[k] == "}":
                        depth -= 1
                        if depth == 0:
                            break
                    k += 1
                out.extend(self._split_statements(body[i + 1:k]))
                i = k + 1
                continue
            k = body.find(";", i)
            if k < 0:
                break
            out.append(("stmt", body[i:k].strip()))
            i = k + 1
        return out

    def _exec(self, body: str, tape: List[Tuple[str, Any]], budget: List[int]) -> None:
        for kind, text in self._split_statements(body):
            if budget[0] <= 0:
                return
            if kind == "for":
                header, inner = text.split("\x00", 1)
                parts = [p.strip() for p in header.split(";")]
                if len(parts) < 3:
                    continue
                init = re.sub(r"^(int|float|long|byte)\s+", "", parts[0])
                if "=" in init:
                    name, val = init.split("=", 1)
                    self.vars[name.strip()] = self._eval(val)
                    var = name.strip()
                else:
                    var = init.split()[0]
                cond = parts[1]
                step = parts[2]
                step_match = re.match(r"(\w+)\s*(\+=|-=|\*=|/=|=)\s*(.+)", step)
                if not step_match:
                    continue
                sv, sop, sval = step_match.group(1), step_match.group(2), self._eval(step_match.group(3))
                guard = 0
                while guard < 2000 and budget[0] > 0:
                    guard += 1
                    cm = re.match(r"(.+?)\s*(<=|>=|<|>|==|!=)\s*(.+)", cond)
                    if not cm:
                        break
                    lhs = self._eval(cm.group(1)); rhs = self._eval(cm.group(3)); op = cm.group(2)
                    ok = {"<=": lhs <= rhs, ">=": lhs >= rhs, "<": lhs < rhs, ">": lhs > rhs,
                          "==": lhs == rhs, "!=": lhs != rhs}[op]
                    if not ok:
                        break
                    self._exec(inner, tape, budget)
                    cur = self.vars.get(sv, 0.0)
                    if sop == "+=": cur += sval
                    elif sop == "-=": cur -= sval
                    elif sop == "*=": cur *= sval
                    elif sop == "/=": cur /= (sval or 1.0)
                    else: cur = sval
                    self.vars[sv] = cur
            else:
                stmt = text.strip()
                if "=" in stmt and not re.match(r"^(if|while|for|return)\b", stmt):
                    name, val = stmt.split("=", 1)
                    try:
                        self.vars[name.strip().split()[-1]] = self._eval(val)
                        continue
                    except Exception:
                        pass
                m = re.match(r"(\w+)\s*\((.*)\)$", stmt)
                if not m:
                    continue
                call, argstr = m.group(1), m.group(2)
                args = [a.strip() for a in argstr.split(",")] if argstr.strip() else []
                try:
                    vals = [self._eval(a) for a in args]
                except Exception:
                    continue
                if call == "pinMode" and len(vals) >= 2:
                    tape.append(("pinMode", (int(vals[0]), "OUTPUT" if vals[1] else "INPUT")))
                elif call == "digitalWrite" and len(vals) >= 2:
                    tape.append(("digitalWrite", (int(vals[0]), 1 if vals[1] else 0)))
                elif call == "analogWrite" and len(vals) >= 2:
                    tape.append(("analogWrite", (int(vals[0]), int(max(0, min(255, vals[1]))))))
                elif call == "delay" and vals:
                    tape.append(("delay", max(0.0, vals[0])))
                elif call == "tone" and vals:
                    tape.append(("digitalWrite", (int(vals[0]), 1)))
                elif call == "noTone" and vals:
                    tape.append(("digitalWrite", (int(vals[0]), 0)))
                budget[0] -= 1

    def compile(self) -> List[Tuple[str, Any]]:
        tape: List[Tuple[str, Any]] = []
        budget = [20000]
        setup = self._function_body("setup")
        loop = self._function_body("loop")
        if setup:
            self._exec(setup, tape, budget)
        loop_start = len(tape)
        if loop:
            self._exec(loop, tape, budget)
        if not loop:
            loop_start = len(tape)
        tape.append(("loop", loop_start))
        return tape


class Circuit:
    def __init__(self, plugin_manager: Any = None):
        self.pm = plugin_manager
        self.components: List[Component] = []
        self.wires: List[Wire] = []
        self.sim_time = 0.0
        self.env: Dict[str, Any] = {"tempC": 25.0, "humidity": 50.0, "light": 1000.0, "altitude": 0.0}
        self._next_uid = 1
        self.last_step_dt = DEFAULT_TRANSIENT_DT
        self._last_wire_current: Dict[int, float] = {}
        self._last_solved_current: Dict[int, float] = {}

    # -------------------------------------------------------------- topology
    def add(self, comp_type: str, x: float = 0.0, y: float = 0.0, label: str = "", **opts: Any) -> Component:
        if self.pm is not None and self.pm.components and not self.pm.component_enabled(comp_type):
            # component belongs to a disabled plugin: still create a passive placeholder
            opts.setdefault("_disabled_plugin", True)
        c = Component(type=comp_type, x=x, y=y, label=label, opts=opts)
        c.uid = self._next_uid
        self._next_uid += 1
        self.components.append(c)
        self.pm and self.pm.emit("component:added", {"type": comp_type, "uid": c.uid})
        return c

    def connect(self, c1: Component, p1: int, c2: Component, p2: int) -> Wire:
        if p1 >= len(c1.pins) or p2 >= len(c2.pins):
            raise ValueError("pin index out of range")
        w = Wire(c1, p1, c2, p2)
        self.wires.append(w)
        return w

    def load_preset(self, preset: Dict[str, Any]) -> None:
        self.components.clear(); self.wires.clear(); self.sim_time = 0.0
        for cd in preset.get("compData", []):
            opts = {k: v for k, v in cd.items() if k not in ("type", "x", "y", "label")}
            self.add(cd["type"], float(cd.get("x", 0)), float(cd.get("y", 0)), cd.get("label", ""), **opts)
        for wd in preset.get("wireData", []):
            try:
                self.connect(self.components[wd["c1"]], int(wd["p1"]), self.components[wd["c2"]], int(wd["p2"]))
            except Exception:
                pass

    # ---------------------------------------------------------------- solver
    def _get_node(self, c: Component, pin: int, nodes: Dict[Tuple[int, int], int]) -> int:
        if c.type in ("power", "hvpower") and pin == 1:
            return 0
        if c.type == "gnd" and pin == 0:
            return 0
        key = (c.uid, pin)
        if key not in nodes:
            nodes[key] = len(nodes) + 1
        return nodes[key]

    def _prepare_dynamic(self, dt: float) -> None:
        for c in self.components:
            if c.type == "inductor":
                L = max(1e-5, float(c.opts.get("inductance", DEFAULT_INDUCTANCE)))
                r = R_INDUCTOR
                g = 1.0 / (r + L / dt)
                c._ind_g = g
                c._ind_ieq = g * (L / dt) * c._ind_current
            elif c.type == "cap":
                C = max(1e-9, float(c.opts.get("capacitance", DEFAULT_CAPACITANCE)))
                g = C / dt
                c._cap_g = g
                c._cap_ieq = -g * float(c.opts.get("capVoltage", 0.0))
        for w in self.wires:
            L = w.get_inductance()
            r = w.resistance(self)
            g = 1.0 / (r + L / dt) if (r + L / dt) > 1e-12 else 1e12
            w._ind_g = g
            w._ind_ieq = g * (L / dt) * w.current

    def solve(self) -> None:
        nodes: Dict[Tuple[int, int], int] = {}
        for c in self.components:
            for i in range(len(c.pins)):
                self._get_node(c, i, nodes)
        n = len(nodes)
        if n == 0:
            return
        A = [[0.0] * n for _ in range(n)]
        rhs = [0.0] * n

        def add_cond(a: int, b: int, g: float) -> None:
            if a == b or not math.isfinite(g) or g <= 0:
                return
            if a > 0: A[a - 1][a - 1] += g
            if b > 0: A[b - 1][b - 1] += g
            if a > 0 and b > 0:
                A[a - 1][b - 1] -= g; A[b - 1][a - 1] -= g

        def add_inj(a: int, b: int, i: float) -> None:
            if not math.isfinite(i):
                return
            if a > 0: rhs[a - 1] += i
            if b > 0: rhs[b - 1] -= i

        def thevenin(node: int, vth: float, r: float) -> None:
            g = 1.0 / r
            add_cond(node, 0, g); add_inj(node, 0, g * vth)

        def thevenin_between(a: int, b: int, vth: float, r: float) -> None:
            g = 1.0 / r
            add_cond(a, b, g); add_inj(a, b, g * vth)

        for i in range(n):
            A[i][i] += G_LEAK
        for c in self.components:
            t = c.type
            N = lambda pin: self._get_node(c, pin, nodes)
            if t in ("power", "hvpower"):
                pn = N(0)
                add_cond(pn, 0, 1 / R_POWER_INT)
                add_inj(pn, 0, float(c.opts.get("volt", 5.0)) / R_POWER_INT)
            elif t == "gnd":
                pass
            elif t in ("switch", "pushbutton", "thermostat", "hvbreaker", "hvisolator"):
                add_cond(N(0), N(1), 1 / (R_SWITCH_ON if c.closed else R_SWITCH_OFF))
            elif t == "reed":
                add_cond(N(0), N(1), 1 / (R_SWITCH_ON if c.reed_closed else R_SWITCH_OFF))
            elif t == "spdt":
                sel = 1 if int(c.opts.get("throwPos", 0)) == 0 else 2
                add_cond(N(0), N(sel), 1 / R_SWITCH_ON)
            elif t in ("resistor", "pot", "ldr", "ntc", "ptc", "humid"):
                add_cond(N(0), N(1), 1 / c.resistance)
            elif t == "cap":
                g = c._cap_g if c._cap_g is not None else float(c.opts.get("capacitance", 0.001)) / DEFAULT_TRANSIENT_DT
                add_cond(N(0), N(1), max(g, 1e-12))
                if c._cap_ieq: add_inj(N(1), N(0), c._cap_ieq)
            elif t == "inductor":
                g = c._ind_g if c._ind_g is not None else 1 / (R_INDUCTOR + float(c.opts.get("inductance", 2.0)) / DEFAULT_TRANSIENT_DT)
                add_cond(N(0), N(1), max(g, 1e-12))
                if c._ind_ieq: add_inj(N(1), N(0), c._ind_ieq)
            elif t == "fuse":
                add_cond(N(0), N(1), 1 / (1e7 if c.opts.get("blown") else R_FUSE))
            elif t == "lamp":
                add_cond(N(0), N(1), 1 / R_LAMP)
            elif t == "motor":
                add_cond(N(0), N(1), 1 / R_MOTOR)
            elif t == "buzzer":
                add_cond(N(0), N(1), 1 / R_BUZZER)
            elif t == "ammeter":
                add_cond(N(0), N(1), 1 / R_AMMETER)
            elif t == "voltmeter":
                add_cond(N(0), N(1), 1 / R_VOLTMETER)
            elif t == "solar":
                v = max(0.0, 5.0 * min(1.0, float(c.opts.get("light", 1000)) / 1000.0))
                thevenin_between(N(0), N(1), v, R_SOLAR)
            elif t in ("tesla",):
                add_cond(N(0), N(1), 1 / R_TESLA)
            elif t in ("electromagnet",):
                add_cond(N(0), N(1), 1 / R_ELECTROMAGNET)
            elif t in ("factoryfan", "waterpump", "conveyor", "welder"):
                add_cond(N(0), N(1), 1 / R_FACTORY)
            elif t == "inductionmotor":
                for pin in (0, 1, 2):
                    add_cond(N(pin), N(3), 1 / R_INDUCTION_WINDING)
            elif t == "relay" or t == "contactor":
                add_cond(N(0), N(1), 1 / R_RELAY_COIL)
                add_cond(N(2), N(3), 1 / (R_SWITCH_ON if c.relay_on else R_SWITCH_OFF))
            elif t == "txantenna":
                add_cond(N(0), N(1), 1e-6)
            elif t == "rxantenna":
                if c.wireless_receiving: thevenin_between(N(0), N(1), DIGITAL_VH, LOGIC_ROUT)
                else: add_cond(N(0), N(1), 1e-6)
            elif t in ("wifimodule", "btmodule"):
                add_cond(N(0), N(1), 1 / 2200.0)
                add_cond(N(2), N(1), 1e-6)
                if c.wireless_receiving and c.wireless_powered: thevenin_between(N(3), N(1), DIGITAL_VH, LOGIC_ROUT)
                else: add_cond(N(3), N(1), 1e-6)
            elif t in ("diode", "schottky"):
                a, k = N(0), N(1)
                vf = SCHOTTKY_VF if t == "schottky" else DIODE_VF
                if c.diode_on:
                    g = 1 / DIODE_RON; add_cond(a, k, g); add_inj(a, k, g * vf)
                else: add_cond(a, k, 1 / DIODE_ROFF)
            elif t == "zener":
                a, k = N(0), N(1)
                if c.zener_mode == 1:
                    g = 1 / DIODE_RON; add_cond(a, k, g); add_inj(a, k, g * DIODE_VF)
                elif c.zener_mode == 2:
                    g = 1 / ZENER_RON; add_cond(a, k, g); add_inj(k, a, g * ZENER_VZ)
                else: add_cond(a, k, 1 / DIODE_ROFF)
            elif t == "led":
                a, k = N(0), N(1)
                if c.led_on:
                    g = 1 / LED_RON; add_cond(a, k, g); add_inj(a, k, g * LED_VF)
                else: add_cond(a, k, 1 / LED_ROFF)
            elif t == "npn":
                b, col, e = N(0), N(1), N(2)
                add_cond(b, e, 1 / R_PULLDOWN)
                add_cond(col, e, 1 / (NPN_RON if c.npn_on else NPN_ROFF))
            elif t == "pnp":
                b, col, e = N(0), N(1), N(2)
                add_cond(b, e, 1 / R_PULLDOWN)
                add_cond(col, e, 1 / (PNP_RON if c.pnp_on else NPN_ROFF))
            elif t == "nmos":
                g, d, s = N(0), N(1), N(2)
                add_cond(g, s, 1 / R_PULLDOWN)
                add_cond(d, s, 1 / (MOS_RON if c.mos_on else MOS_ROFF))
            elif t == "scr":
                a, k, g = N(0), N(1), N(2)
                add_cond(g, k, 1 / R_PULLDOWN)
                add_cond(a, k, 1 / (SCR_RON if c.scr_on else SCR_ROFF))
            elif t == "opto":
                a, k, col, em = N(0), N(1), N(2), N(3)
                if c.opto_diode_on:
                    g = 1 / OPTO_LED_RON; add_cond(a, k, g); add_inj(a, k, g * OPTO_LED_VF)
                else: add_cond(a, k, 1 / OPTO_LED_ROFF)
                add_cond(col, em, 1 / (OPTO_OUT_RON if c.opto_on else OPTO_OUT_ROFF))
            elif t == "vtube":
                g, p, k = N(0), N(1), N(2)
                add_cond(g, k, 1 / R_PULLDOWN)
                add_cond(p, k, 1 / (5.0 if c.opts.get("vtOn") else 1e7))
            elif t == "servo":
                vp, gnd, sig = N(0), N(1), N(2)
                add_cond(sig, gnd, 1 / R_PULLDOWN)
                add_cond(vp, gnd, 1 / (R_SERVO_ON if c.servo_on else R_SERVO_OFF))
            elif t == "reg7805":
                vin, gnd, vout = N(0), N(1), N(2)
                add_cond(vin, gnd, 1 / R_PULLDOWN)
                add_cond(gnd, 0, 1 / R_PULLDOWN)
                thevenin_between(vout, gnd, REG_OUT_V if c.reg_on else 0.0, 0.5 if c.reg_on else 1e6)
            elif t in GATE_TYPES or t == "cmp":
                for i, pname in enumerate(c.pins):
                    if t == "cmp":
                        is_input = pname in ("+", "-")
                    elif t == "not":
                        is_input = pname == "A"
                    else:
                        is_input = pname in ("A", "B")
                    if is_input:
                        add_cond(N(i), 0, 1 / R_PULLDOWN)
                    else:
                        thevenin(N(i), DIGITAL_VH if c.logic_out else 0.0, LOGIC_ROUT)
            elif t in IC_GATES or t in {"ic74138", "ic74151", "ic74161", "ic74283", "ic74573", "ic74595"}:
                for i, pname in enumerate(c.pins):
                    if pname in ("VCC", "GND"):
                        continue
                    if pname.endswith("Y") or pname in ("Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "S1", "S2", "S3", "S4", "C4"):
                        thevenin(N(i), DIGITAL_VH if (i < len(c.ic_out) and c.ic_out[i]) else 0.0, LOGIC_ROUT)
                    else:
                        add_cond(N(i), 0, 1 / R_PULLDOWN)
            elif t in ("dff", "jkff"):
                for i, pname in enumerate(c.pins):
                    if pname in ("Q", "Qn"):
                        v = DIGITAL_VH if ((pname == "Q" and c.Q) or (pname == "Qn" and c.Qn)) else 0.0
                        thevenin(N(i), v, LOGIC_ROUT)
                    else:
                        add_cond(N(i), 0, 1 / R_PULLDOWN)
            elif t == "mcu":
                for i in range(8):
                    mode = c.mcu_modes[i] if i < len(c.mcu_modes) else "INPUT"
                    if mode == "OUTPUT":
                        if i < len(c.mcu_pwm) and c.mcu_pwm[i] is not None:
                            vout = DIGITAL_VH if self._pwm_high(c, i) else 0.0
                        else:
                            vout = DIGITAL_VH if c.mcu_out[i] else 0.0
                        thevenin(N(i), vout, LOGIC_ROUT)
                    elif mode == "INPUT_PULLUP":
                        thevenin(N(i), DIGITAL_VH, 30000.0)
                    else:
                        add_cond(N(i), 0, 1 / R_PULLDOWN)
            elif t == "seg7":
                for i in range(len(c.pins)):
                    add_cond(N(i), 0, 1 / R_PULLDOWN)
            elif t == "clock":
                thevenin(N(0), DIGITAL_VH if c.clock_state else 0.0, LOGIC_ROUT)
            elif t == "random":
                thevenin(N(0), DIGITAL_VH if c.random_state else 0.0, LOGIC_ROUT)
            elif t == "integrator":
                add_cond(N(0), N(1), 1e-6)
                thevenin_between(N(2), N(1), max(0.0, min(DIGITAL_VH, c.integrator_out)), LOGIC_ROUT)
            elif t == "ledmatrix":
                for i in range(len(c.pins)):
                    add_cond(N(i), 0, 1 / R_PULLDOWN)
            elif t == "junction":
                pass
            elif t == "magnet" or t == "pcb":
                pass
            else:
                # graceful fallback for exotic industrial/maker types
                if len(c.pins) >= 2:
                    add_cond(N(0), N(1), 1 / 1000.0)

        for w in self.wires:
            a = self._get_node(w.c1, w.p1, nodes)
            b = self._get_node(w.c2, w.p2, nodes)
            g = w._ind_g if w._ind_g is not None else 1 / w.resistance(self)
            add_cond(a, b, max(g, 1e-12))
            if w._ind_ieq:
                add_inj(b, a, w._ind_ieq)

        sol = _solve_linear(A, rhs)
        node_v = [0.0] + sol
        for c in self.components:
            for i in range(len(c.pins)):
                c.pin_volt[i] = node_v[self._get_node(c, i, nodes)] if i < len(c.pin_volt) else 0.0

        # power bookkeeping
        for c in self.components:
            if c.type in ("power", "hvpower"):
                pn = self._get_node(c, 0, nodes)
                vp = node_v[pn]
                c.terminal_volt = vp
                expected = float(c.opts.get("volt", 5.0))
                c.power_current = (expected - vp) / R_POWER_INT
                c.limited = abs(c.power_current) > abs(float(c.opts.get("currentMax", 0.1))) * 1.01

        # per-component current/state
        for c in self.components:
            dv = (c.pin_volt[0] if len(c.pin_volt) > 0 else 0.0) - (c.pin_volt[1] if len(c.pin_volt) > 1 else 0.0)
            t = c.type
            if t in ("resistor", "pot", "ldr", "ntc", "ptc", "humid"):
                c.current = dv / c.resistance
            elif t == "cap":
                g = c._cap_g if c._cap_g is not None else float(c.opts.get("capacitance", 0.001)) / DEFAULT_TRANSIENT_DT
                c.current = g * dv + c._cap_ieq
                c.opts["capVoltage"] = dv
            elif t == "inductor":
                g = c._ind_g if c._ind_g is not None else 1 / (R_INDUCTOR + float(c.opts.get("inductance", 2.0)) / DEFAULT_TRANSIENT_DT)
                c.current = g * dv + c._ind_ieq
                c._ind_current = c.current
            elif t == "lamp":
                c.current = dv / R_LAMP; c.lamp_voltage = abs(dv)
            elif t == "motor":
                c.current = dv / R_MOTOR; c.motor_on = abs(dv) > 1.0
            elif t == "buzzer":
                c.current = dv / R_BUZZER; c.buzzer_on = abs(dv) > BUZZER_ON_V
            elif t in ("diode",):
                c.current = max(0.0, (dv - DIODE_VF) / DIODE_RON) if c.diode_on else 0.0
            elif t == "schottky":
                c.current = max(0.0, (dv - SCHOTTKY_VF) / DIODE_RON) if c.diode_on else 0.0
            elif t == "zener":
                c.current = max(0.0, (dv - DIODE_VF) / DIODE_RON) if c.zener_mode == 1 else (max(0.0, (-dv - ZENER_VZ) / ZENER_RON) if c.zener_mode == 2 else 0.0)
            elif t == "led":
                c.current = max(0.0, (dv - LED_VF) / LED_RON) if c.led_on else 0.0
            elif t == "npn":
                c.current = max(0.0, ((c.pin_volt[1] - c.pin_volt[2]) / NPN_RON)) if c.npn_on else 0.0
            elif t == "pnp":
                c.current = max(0.0, ((c.pin_volt[2] - c.pin_volt[1]) / PNP_RON)) if c.pnp_on else 0.0
            elif t == "nmos":
                c.current = max(0.0, ((c.pin_volt[1] - c.pin_volt[2]) / MOS_RON)) if c.mos_on else 0.0
            elif t == "relay" or t == "contactor":
                c.current = ((c.pin_volt[0] - c.pin_volt[1]) / R_RELAY_COIL)
            elif t == "scr":
                c.current = max(0.0, dv / SCR_RON) if c.scr_on else 0.0
            elif t == "opto":
                c.input_current = max(0.0, (dv - OPTO_LED_VF) / OPTO_LED_RON) if c.opto_diode_on else 0.0
                odv = c.pin_volt[2] - c.pin_volt[3]
                c.current = max(0.0, odv / OPTO_OUT_RON) if c.opto_on else 0.0
            elif t == "reg7805":
                c.current = 0.0
            elif t == "servo":
                c.current = max(0.0, dv / R_SERVO_ON) if c.servo_on else 0.0
            elif t == "mcu":
                c.current = 0.0
            elif t in ("ammeter",):
                c.current = dv / R_AMMETER
            elif t == "fuse":
                c.current = 0.0 if c.opts.get("blown") else dv / R_FUSE
            elif t == "solar":
                v = max(0.0, 5.0 * min(1.0, float(c.opts.get("light", 1000)) / 1000.0))
                c.current = (v - dv) / R_SOLAR
            elif t in ("factoryfan", "waterpump", "conveyor", "welder"):
                c.current = dv / R_FACTORY
                if t == "factoryfan": c.fan_on = abs(dv) > 1.5
                elif t == "waterpump": c.pump_on = abs(dv) > 1.5
                elif t == "conveyor": c.conveyor_on = abs(dv) > 1.5
                elif t == "welder": c.welder_on = abs(dv) > 1.5
            elif t == "inductionmotor":
                vn = c.pin_volt[3]
                dus = [abs(c.pin_volt[i] - vn) for i in range(3)]
                c.current = sum(dus) / (3 * R_INDUCTION_WINDING)
                c.motor3_on = max(dus) > 1.5
            elif t == "tesla":
                c.current = dv / R_TESLA; c.tesla_on = abs(dv) > 1.5
            elif t == "electromagnet":
                c.current = dv / R_ELECTROMAGNET; c.magnet_on = abs(dv) > 1.2
            elif t == "txantenna":
                c.current = 0.0
            elif t == "rxantenna":
                c.current = (DIGITAL_VH - dv) / LOGIC_ROUT if c.wireless_receiving else 0.0
            elif t in ("wifimodule", "btmodule"):
                vdd = c.pin_volt[0] - c.pin_volt[1]
                c.current = vdd / 2200.0 if c.wireless_powered else 0.0
            elif t == "integrator":
                out = max(0.0, min(DIGITAL_VH, c.integrator_out))
                c.current = (out - (c.pin_volt[2] - c.pin_volt[1])) / LOGIC_ROUT
            elif t in ("clock", "random", "seg7", "ledmatrix", "junction", "magnet", "pcb"):
                c.current = 0.0

        for w in self.wires:
            a = self._get_node(w.c1, w.p1, nodes)
            b = self._get_node(w.c2, w.p2, nodes)
            va, vb = node_v[a], node_v[b]
            g = w._ind_g if w._ind_g is not None else 1 / w.resistance(self)
            w.current = g * (va - vb) + w._ind_ieq
            w.voltage = (va + vb) * 0.5
            w.powered = abs(w.current) > 0.0005

    # --------------------------------------------------------------- timers
    def _pwm_high(self, c: Component, pin: int) -> bool:
        duty = c.mcu_pwm[pin] if pin < len(c.mcu_pwm) else None
        if duty is None:
            return False
        if duty <= 0: return False
        if duty >= 255: return True
        period = max(0.0005, c.mcu_pwm_period)
        phase = ((self.sim_time % period) + period) % period
        return phase < (duty / 255.0) * period

    def _compile_mcu(self, c: Component) -> None:
        try:
            tape = MiniArduino(str(c.opts.get("code", ""))).compile()
            c.mcu_tape = tape; c.mcu_tape_index = 0; c.mcu_next_run = self.sim_time; c.mcu_error = ""
        except Exception as exc:
            c.mcu_error = str(exc); c.mcu_tape = [("loop", 0)]; c.mcu_tape_index = 0

    def _update_mcus(self, dt: float) -> bool:
        changed = False
        for c in self.components:
            if c.type != "mcu":
                continue
            if not c.mcu_tape:
                self._compile_mcu(c)
            guard = 0
            while guard < 64 and c.mcu_next_run <= self.sim_time + 1e-12 and c.mcu_tape:
                guard += 1
                if c.mcu_tape_index >= len(c.mcu_tape):
                    c.mcu_tape_index = 0
                kind, payload = c.mcu_tape[c.mcu_tape_index]
                c.mcu_tape_index += 1
                if kind == "loop":
                    c.mcu_tape_index = int(payload)
                    if c.mcu_tape_index >= len(c.mcu_tape):
                        c.mcu_tape_index = 0
                elif kind == "pinMode":
                    pin, mode = payload
                    if 0 <= pin < 8 and c.mcu_modes[pin] != mode: c.mcu_modes[pin] = mode; changed = True
                elif kind == "digitalWrite":
                    pin, val = payload
                    if 0 <= pin < 8:
                        if c.mcu_pwm[pin] is not None: c.mcu_pwm[pin] = None; changed = True
                        if c.mcu_out[pin] != val: c.mcu_out[pin] = val; changed = True
                elif kind == "analogWrite":
                    pin, duty = payload
                    if 0 <= pin < 8:
                        if c.mcu_modes[pin] != "OUTPUT": c.mcu_modes[pin] = "OUTPUT"; changed = True
                        if c.mcu_pwm[pin] != duty: c.mcu_pwm[pin] = duty; c.mcu_out[pin] = 1 if duty >= 128 else 0; changed = True
                elif kind == "delay":
                    c.mcu_next_run = self.sim_time + max(0.0, payload) / 1000.0
                    break
        return changed

    def _update_timed(self, dt: float) -> bool:
        changed = False
        now = self.sim_time * 1000.0
        for c in self.components:
            if c.type == "clock":
                if c.next_toggle <= 0: c.next_toggle = now + c.clock_period
                while now >= c.next_toggle:
                    c.clock_state ^= 1; c.next_toggle += max(10.0, c.clock_period); changed = True
            elif c.type == "random":
                if c.random_next <= 0 or c.random_next < now - c.random_period * 3:
                    c.random_next = now + c.random_period
                    c.random_state = 1 if __import__("random").random() * 100 < float(c.opts.get("randomProb", 50)) else 0
                    changed = True
                elif now >= c.random_next:
                    c.random_state = 1 if __import__("random").random() * 100 < float(c.opts.get("randomProb", 50)) else 0
                    c.random_next = now + c.random_period
                    changed = True
            elif c.type == "integrator":
                target = max(0.0, min(DIGITAL_VH, c.pin_volt[0] - c.pin_volt[1]))
                rate = max(0.1, c.integrator_rate)
                before = c.integrator_out
                if c.integrator_out < target: c.integrator_out = min(target, c.integrator_out + rate * dt)
                elif c.integrator_out > target: c.integrator_out = max(target, c.integrator_out - rate * dt)
                if abs(c.integrator_out - before) > 1e-9: changed = True
            elif c.type == "servo":
                target = max(0.0, min(DIGITAL_VH, c.pin_volt[2] - c.pin_volt[1]))
                if c.servo_signal is None: c.servo_signal = target
                else: c.servo_signal += (target - c.servo_signal) * (1 - math.exp(-max(0.0, dt) / 0.02))
        return changed

    def _update_states(self) -> bool:
        changed = False
        for c in self.components:
            t = c.type
            pv = c.pin_volt
            if t in ("diode", "schottky"):
                vf = SCHOTTKY_VF if t == "schottky" else DIODE_VF
                dv = pv[0] - pv[1]
                if not c.diode_on and dv > vf: c.diode_on = True; changed = True
                elif c.diode_on and dv < vf - 0.2: c.diode_on = False; changed = True
            elif t == "zener":
                dv = pv[0] - pv[1]
                want = c.zener_mode
                if c.zener_mode == 0:
                    if dv > DIODE_VF: want = 1
                    elif -dv > ZENER_VZ: want = 2
                elif c.zener_mode == 1:
                    if dv < DIODE_VF - 0.2: want = 2 if -dv > ZENER_VZ else 0
                else:
                    if -dv < ZENER_VZ - 0.3: want = 1 if dv > DIODE_VF else 0
                if want != c.zener_mode: c.zener_mode = want; changed = True
            elif t == "led":
                dv = pv[0] - pv[1]
                if not c.led_on and dv > LED_VF: c.led_on = True; changed = True
                elif c.led_on and (dv < LED_VF - 0.1 or c.current < 0.0002): c.led_on = False; changed = True
            elif t == "opto":
                din = pv[0] - pv[1]
                if not c.opto_diode_on and din > OPTO_LED_VF: c.opto_diode_on = True; changed = True
                elif c.opto_diode_on and (din < OPTO_LED_VF - 0.2 or c.input_current < 0.0002):
                    c.opto_diode_on = False; changed = True
                want = c.opto_diode_on and c.input_current > OPTO_TRIGGER_I
                if want != c.opto_on: c.opto_on = want; changed = True
            elif t == "scr":
                va, vk, vg = pv[0], pv[1], pv[2]
                want = (c.scr_on and va - vk > 0.01 and c.current > SCR_IH) or ((not c.scr_on) and va - vk > 0.5 and vg - vk > SCR_VGT)
                if want != c.scr_on: c.scr_on = want; changed = True
            elif t == "npn":
                want = (pv[0] - pv[2]) > 0.65
                if want != c.npn_on: c.npn_on = want; changed = True
            elif t == "pnp":
                want = (pv[2] - pv[0]) > 0.65
                if want != c.pnp_on: c.pnp_on = want; changed = True
            elif t == "nmos":
                want = (pv[0] - pv[2]) > MOS_VTH
                if want != c.mos_on: c.mos_on = want; changed = True
            elif t in ("relay", "contactor"):
                dv = abs(pv[0] - pv[1])
                release = 1.6
                want = dv > (release if c.relay_on else 2.5)
                if want != c.relay_on: c.relay_on = want; changed = True
            elif t == "reg7805":
                vin = pv[0] - pv[1]
                want = vin > 6.5
                if want != c.reg_on: c.reg_on = want; changed = True
            elif t == "servo":
                want = (pv[0] - pv[1]) > SERVO_VMIN
                if want != c.servo_on: c.servo_on = want; changed = True
                sig = c.servo_signal if c.servo_signal is not None else (pv[2] - pv[1])
                c.servo_angle = max(0.0, min(180.0, sig / DIGITAL_VH * 180.0)) if c.servo_on else 0.0
            elif t == "thermostat":
                want = float(c.opts.get("tempC", 25)) >= 50.0
                if c.closed != want: c.closed = want; changed = True
            elif t == "reed":
                magnetic = False
                for o in self.components:
                    if o is c: continue
                    d = math.hypot(o.x - c.x, o.y - c.y)
                    if o.type == "magnet" and d <= 110: magnetic = True; break
                    if o.type == "electromagnet" and o.magnet_on and d <= 90: magnetic = True; break
                if c.reed_closed != magnetic: c.reed_closed = magnetic; changed = True
            elif t == "hvbreaker":
                if c.closed and abs(c.current) > float(c.opts.get("breakerRating", 0.5)):
                    c.closed = False; changed = True
            elif t == "fuse":
                if not c.opts.get("blown") and abs(c.current) > float(c.opts.get("fuseRating", 0.15)):
                    c.opts["blown"] = True; changed = True
            elif t == "cmp":
                want = 1 if pv[0] > pv[1] + 0.01 else 0
                if c.logic_out != want: c.logic_out = want; changed = True
            elif t in GATE_TYPES:
                a = pin_high(c, 0)
                b = pin_high(c, 1) if len(pv) > 1 else False
                if t == "not": out = not a
                elif t == "buf": out = a
                elif t == "and": out = a and b
                elif t == "or": out = a or b
                elif t == "xor": out = a != b
                elif t == "nand": out = not (a and b)
                elif t == "nor": out = not (a or b)
                else: out = a == b
                val = 1 if out else 0
                if c.logic_out != val: c.logic_out = val; changed = True
            elif t in IC_GATES:
                idx = c.pin_index  # type: ignore[attr-defined]
                gate, count = IC_GATES[t]
                for g in range(1, count + 1):
                    if gate == "not":
                        a = pin_high(c, idx[f"{g}A"])
                        val = 0 if a else 1
                        yi = idx[f"{g}Y"]
                    else:
                        a = pin_high(c, idx[f"{g}A"]); b = pin_high(c, idx[f"{g}B"])
                        third = pin_high(c, idx[f"{g}C"]) if gate.endswith("3") else True
                        name = gate[:-1] if gate.endswith("3") else gate
                        val = int({
                            "and": a and b and third, "or": a or b or third,
                            "xor": (a != b) if not gate.endswith("3") else ((a + b + third) % 2 == 1),
                            "nand": not (a and b and third), "nor": not (a or b or third),
                        }[name])
                        yi = idx[f"{g}Y"]
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74138":
                idx = c.pin_index  # type: ignore[attr-defined]
                en = pin_high(c, idx["G1"]) and not pin_high(c, idx["G2A"]) and not pin_high(c, idx["G2B"])
                sel = (int(pin_high(c, idx["C"])) << 2) | (int(pin_high(c, idx["B"])) << 1) | int(pin_high(c, idx["A"]))
                for i in range(8):
                    val = 0 if (en and i == sel) else 1
                    yi = idx[f"Y{i}"]
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74151":
                idx = c.pin_index  # type: ignore[attr-defined]
                sel = (int(pin_high(c, idx["C"])) << 2) | (int(pin_high(c, idx["B"])) << 1) | int(pin_high(c, idx["A"]))
                y = 1 if (not pin_high(c, idx["G"]) and pin_high(c, idx[f"D{sel}"])) else 0
                for name, val in (("Y", y), ("W", 1 - y)):
                    yi = idx[name]
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74161":
                idx = c.pin_index  # type: ignore[attr-defined]
                CLK = int(pin_high(c, idx["CLK"])); RST = int(pin_high(c, idx["RST"])); LOAD = int(pin_high(c, idx["LOAD"]))
                rising = c.clk_prev == 0 and CLK == 1
                if RST: new = 0
                elif rising:
                    if LOAD:
                        new = 0
                        for i in range(4):
                            if pin_high(c, idx[f"D{i}"]): new |= 1 << i
                    else: new = (c.ic_state + 1) & 0xF
                else: new = c.ic_state
                if new != c.ic_state: c.ic_state = new; changed = True
                c.clk_prev = CLK
                for i in range(4):
                    yi = idx[f"Q{i}"]; val = (c.ic_state >> i) & 1
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74283":
                idx = c.pin_index  # type: ignore[attr-defined]
                A = sum((1 << i) for i in range(4) if pin_high(c, idx[f"A{i+1}"]))
                B = sum((1 << i) for i in range(4) if pin_high(c, idx[f"B{i+1}"]))
                total = A + B + int(pin_high(c, idx["C0"]))
                for i in range(4):
                    yi = idx[f"S{i+1}"]; val = (total >> i) & 1
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
                yi = idx["C4"]; val = (total >> 4) & 1
                if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74573":
                idx = c.pin_index  # type: ignore[attr-defined]
                LE = pin_high(c, idx["LE"]); OE = pin_high(c, idx["OE"])
                d = sum((1 << i) for i in range(8) if pin_high(c, idx[f"D{i}"]))
                if LE and c.ic_state != d: c.ic_state = d; changed = True
                for i in range(8):
                    yi = idx[f"Q{i}"]; val = 0 if OE else (c.ic_state >> i) & 1
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t == "ic74595":
                idx = c.pin_index  # type: ignore[attr-defined]
                SER = pin_high(c, idx["SER"]); SRCLK = int(pin_high(c, idx["SRCLK"])); RCLK = int(pin_high(c, idx["RCLK"])); OE = pin_high(c, idx["OE"]); SRCLR = pin_high(c, idx["SRCLR"])
                sr_rising = c.clk_prev == 0 and SRCLK == 1
                r_rising = getattr(c, "_rclk_prev", -1) == 0 and RCLK == 1
                if not SRCLR: c.ic_state = 0
                elif sr_rising: c.ic_state = (c.ic_state << 1 | int(SER)) & 0xFF
                if r_rising: getattr(c, "ic_latched", 0)
                c.clk_prev = SRCLK; setattr(c, "_rclk_prev", RCLK)
                latch = getattr(c, "ic_latched", 0)
                for i in range(8):
                    yi = idx[f"Q{i}"]; val = 0 if OE else (latch >> i) & 1
                    if yi < len(c.ic_out) and c.ic_out[yi] != val: c.ic_out[yi] = val; changed = True
            elif t in ("dff", "jkff"):
                if t == "dff":
                    D, CLK, SET, RST = [int(pin_high(c, i)) for i in range(4)]
                    rising = c.clk_prev == 0 and CLK == 1
                    old = (c.Q, c.Qn)
                    if RST: c.Q, c.Qn = 0, 1
                    elif SET: c.Q, c.Qn = 1, 0
                    elif rising: c.Q, c.Qn = D, 1 - D
                    c.clk_prev = CLK
                else:
                    J, K, CLK, SET, RST = [int(pin_high(c, i)) for i in range(5)]
                    rising = c.clk_prev == 0 and CLK == 1
                    old = (c.Q, c.Qn)
                    if RST: c.Q, c.Qn = 0, 1
                    elif SET: c.Q, c.Qn = 1, 0
                    elif rising:
                        if J == 1 and K == 0: c.Q = 1
                        elif J == 0 and K == 1: c.Q = 0
                        elif J == 1 and K == 1: c.Q ^= 1
                        c.Qn = 1 - c.Q
                    c.clk_prev = CLK
                if (c.Q, c.Qn) != old: changed = True
            elif t == "seg7":
                val = sum((1 << i) for i in range(4) if pin_high(c, i))
                if c.hex_val != val: c.hex_val = val; changed = True
        # wireless pairing
        txs = [c for c in self.components if c.type == "txantenna" and pin_high(c, 0)]
        rxs = [c for c in self.components if c.type == "rxantenna"]
        for rx in rxs:
            peer = None
            for tx in txs:
                if math.hypot(tx.x - rx.x, tx.y - rx.y) <= float(tx.opts.get("wirelessRange", 300)):
                    peer = tx; break
            if rx.wireless_peer is not peer or rx.wireless_receiving != (peer is not None):
                rx.wireless_peer = peer; rx.wireless_receiving = peer is not None; changed = True
        # LED matrix uses row/column pins; no stored state needed
        return changed

    def step(self, dt: float = 1.0 / 60.0) -> None:
        if dt <= 0:
            return
        self.last_step_dt = dt
        self.sim_time += dt
        self._prepare_dynamic(dt)
        self._update_timed(dt)
        self._update_mcus(dt)
        changed = True
        for _ in range(16):
            self.solve()
            ch = self._update_states()
            if not ch:
                break
        self._update_visuals(dt)
        self.pm and self.pm.emit("simulation:step", {"time": self.sim_time})

    def simulate(self) -> None:
        for _ in range(16):
            self.solve()
            if not self._update_states():
                break

    def _update_visuals(self, dt: float) -> None:
        pwm = any(c.type == "mcu" and c.mcu_pwm and any(c.mcu_modes[i] == "OUTPUT" and c.mcu_pwm[i] not in (None, 0, 255) for i in range(8)) for c in self.components)
        if not pwm:
            for w in self.wires:
                w.avg_current = w.current; w._vis_init = False
            for c in self.components:
                c._vis_init = False
                if c.type == "buzzer": c.buzzer_level = 1.0 if c.buzzer_on else 0.0
            return
        alpha = lambda tau: 1 - math.exp(-max(0.0001, dt) / tau)
        for w in self.wires:
            if not w._vis_init:
                w.avg_current = w.current; w._vis_init = True
            else:
                w.avg_current += (w.current - w.avg_current) * alpha(0.02)
        for c in self.components:
            if c.type == "lamp":
                if not c._vis_init: c.lamp_level = c.lamp_voltage; c._vis_init = True
                else: c.lamp_level += (c.lamp_voltage - c.lamp_level) * alpha(0.03)
            elif c.type == "led":
                target = max(0.0, min(1.0, abs(c.current) / 0.03)) if c.led_on else 0.0
                if not c._vis_init: c.led_level = target; c._vis_init = True
                else: c.led_level += (target - c.led_level) * alpha(0.02)
            elif c.type == "motor":
                target = max(0.0, min(1.0, abs(c.current) / 0.16)) if c.motor_on else 0.0
                if not c._vis_init: c.motor_level = target; c._vis_init = True
                else: c.motor_level += (target - c.motor_level) * alpha(0.06)
            elif c.type == "buzzer":
                target = 1.0 if c.buzzer_on else 0.0
                if not c._vis_init: c.buzzer_level = target; c._vis_init = True
                else: c.buzzer_level += (target - c.buzzer_level) * alpha(0.025)

    # --------------------------------------------------------------- helpers
    def led_matrix_pixel(self, c: Component, row: int, col: int) -> bool:
        return pin_high(c, row) and not pin_high(c, 8 + col)

    def mcu_pwm_active(self) -> bool:
        return any(
            c.type == "mcu" and c.mcu_pwm and
            any(c.mcu_modes[i] == "OUTPUT" and c.mcu_pwm[i] not in (None, 0, 255) for i in range(8))
            for c in self.components
        )

    def probe_component(self, c: Component) -> Dict[str, Any]:
        info: Dict[str, Any] = {
            "type": c.type, "label": c.label, "voltage": (c.pin_volt[0] if c.pin_volt else 0.0),
            "current": c.current, "on": False,
        }
        if c.type == "lamp": info.update(on=c.lamp_voltage > 0.5, voltage=c.lamp_voltage)
        elif c.type == "led": info.update(on=c.led_on)
        elif c.type == "buzzer": info.update(on=c.buzzer_on)
        elif c.type == "motor": info.update(on=c.motor_on)
        elif c.type == "relay": info.update(on=c.relay_on)
        elif c.type == "reg7805": info.update(on=c.reg_on, voltage=c.pin_volt[2] - c.pin_volt[1])
        elif c.type == "servo": info.update(on=c.servo_on, angle=c.servo_angle)
        elif c.type == "mcu":
            pwm = {f"D{i}": c.mcu_pwm[i] for i in range(8) if c.mcu_pwm[i] is not None}
            info.update(pwm=pwm, error=c.mcu_error)
        elif c.type == "ledmatrix":
            rows = sum(1 for i in range(8) if pin_high(c, i))
            cols = sum(1 for i in range(8) if not pin_high(c, 8 + i))
            info.update(rows=rows, cols=cols, pixels=rows * cols)
        return info
