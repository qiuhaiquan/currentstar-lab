"""Tkinter desktop interface for the Python plugin edition.

It is a compact reference GUI: plugin-driven palette, shared 229 preset
catalog, live circuit canvas, probe readout, and plugin enable/disable panel.
"""
from __future__ import annotations

import math
import time
import tkinter as tk
from tkinter import ttk
from typing import Any, Dict, List, Optional, Tuple

from .engine import Circuit, Component, DIGITAL_VH, pin_high
from .plugins import create_manager
from .presets import all_presets

BG = "#0b1220"
PANEL = "#111c2f"
PANEL2 = "#16233c"
FG = "#e2e8f0"
MUTED = "#8aa2c2"
ACCENT = "#38bdf8"
WARN = "#fbbf24"
GOOD = "#4ade80"

TYPE_NAMES: Dict[str, str] = {
    "power": "电源", "gnd": "接地", "switch": "开关", "pushbutton": "按键", "spdt": "双掷开关",
    "junction": "节点", "lamp": "灯泡", "resistor": "电阻", "pot": "电位器", "cap": "电容",
    "inductor": "电感", "fuse": "保险丝", "buzzer": "蜂鸣器", "motor": "电机", "relay": "继电器",
    "ammeter": "电流表", "voltmeter": "电压表", "servo": "舵机", "diode": "二极管",
    "schottky": "肖特基", "zener": "稳压管", "led": "LED", "npn": "NPN", "pnp": "PNP",
    "nmos": "NMOS", "scr": "晶闸管", "opto": "光耦", "vtube": "真空管", "cmp": "比较器",
    "reg7805": "LM7805", "ldr": "光敏电阻", "ntc": "NTC", "ptc": "PTC", "solar": "太阳能",
    "thermostat": "温控开关", "humid": "湿敏电阻", "and": "与门", "or": "或门", "not": "非门",
    "xor": "异或门", "nand": "与非门", "nor": "或非门", "xnor": "同或门", "buf": "缓冲器",
    "dff": "D触发器", "jkff": "JK触发器", "seg7": "七段数码管", "clock": "时钟",
    "mcu": "单片机", "txantenna": "发射天线", "rxantenna": "接收天线",
    "wifimodule": "Wi-Fi模块", "btmodule": "蓝牙模块", "hvpower": "高压电源",
    "hvbreaker": "高压断路器", "hvisolator": "隔离开关", "contactor": "接触器",
    "inductionmotor": "三相电机", "factoryfan": "工业风机", "waterpump": "水泵",
    "conveyor": "传送带", "welder": "电焊机", "tesla": "特斯拉线圈",
    "electromagnet": "电磁铁", "reed": "干簧管", "magnet": "永磁体", "pcb": "PCB板",
    "random": "随机发生器", "integrator": "给定积分器", "ledmatrix": "LED点阵",
}


class App:
    def __init__(self, root: tk.Tk):
        self.root = root
        root.title("电流星实验室 · Python 插件版")
        root.geometry("1280x820")
        root.configure(bg=BG)
        self.pm = create_manager()
        self.circuit = Circuit(self.pm)
        self.speed = 1.0
        self.paused = False
        self.selected: Optional[Component] = None
        self.wire_start: Optional[Tuple[Component, int]] = None
        self.drag: Optional[Dict[str, Any]] = None
        self.scale = 1.0
        self.ox = 0.0
        self.oy = 0.0
        self.last_time = time.perf_counter()
        self.particles: Dict[int, float] = {}
        self.presets = all_presets(self.pm)
        self.hover: Optional[Any] = None
        self._build_ui()
        self._refresh_palette()
        self._refresh_presets()
        self._load_preset_by_id("basic")
        root.after(16, self._tick)

    # ----------------------------------------------------------------- UI
    def _build_ui(self) -> None:
        top = tk.Frame(self.root, bg=PANEL, height=46)
        top.pack(fill="x", side="top")
        tk.Label(top, text="⚡ 电流星实验室", bg=PANEL, fg=FG, font=("Sans", 13, "bold")).pack(side="left", padx=10)
        tk.Button(top, text="插件管理", command=self._open_plugins, bg=PANEL2, fg=FG, relief="flat", padx=10).pack(side="left", padx=4)
        self.run_btn = tk.Button(top, text="暂停", command=self._toggle_pause, bg="#1e3a5f", fg=FG, relief="flat", padx=10)
        self.run_btn.pack(side="left", padx=4)
        tk.Label(top, text="速度", bg=PANEL, fg=MUTED).pack(side="left", padx=(12, 2))
        self.speed_var = tk.DoubleVar(value=1.0)
        tk.Scale(top, from_=0.1, to=8.0, resolution=0.1, orient="horizontal", variable=self.speed_var,
                 command=lambda v: setattr(self, "speed", float(v)), bg=PANEL, fg=FG, highlightthickness=0,
                 troughcolor=PANEL2, length=140, showvalue=True).pack(side="left")
        tk.Label(top, text="预制电路", bg=PANEL, fg=MUTED).pack(side="left", padx=(12, 2))
        self.preset_var = tk.StringVar()
        self.preset_combo = ttk.Combobox(top, textvariable=self.preset_var, width=42, state="readonly")
        self.preset_combo.pack(side="left", padx=4)
        self.preset_combo.bind("<<ComboboxSelected>>", self._on_preset_selected)
        tk.Button(top, text="适应视图", command=self._fit_view, bg=PANEL2, fg=FG, relief="flat", padx=8).pack(side="left", padx=6)
        self.summary_lbl = tk.Label(top, text="", bg=PANEL, fg=MUTED)
        self.summary_lbl.pack(side="right", padx=10)

        body = tk.Frame(self.root, bg=BG)
        body.pack(fill="both", expand=True)
        left = tk.Frame(body, bg=PANEL, width=210)
        left.pack(fill="y", side="left")
        left.pack_propagate(False)
        tk.Label(left, text="元件库（来自已启用插件）", bg=PANEL, fg=ACCENT, font=("Sans", 10, "bold")).pack(anchor="w", padx=8, pady=(8, 4))
        self.palette_frame = tk.Frame(left, bg=PANEL)
        self.palette_frame.pack(fill="both", expand=True)
        self.palette_canvas = tk.Canvas(self.palette_frame, bg=PANEL, highlightthickness=0)
        sb = tk.Scrollbar(self.palette_frame, orient="vertical", command=self.palette_canvas.yview)
        self.palette_canvas.configure(yscrollcommand=sb.set)
        sb.pack(side="right", fill="y")
        self.palette_canvas.pack(side="left", fill="both", expand=True)
        self.palette_inner = tk.Frame(self.palette_canvas, bg=PANEL)
        self.palette_canvas.create_window((0, 0), window=self.palette_inner, anchor="nw")
        self.palette_inner.bind("<Configure>", lambda e: self.palette_canvas.configure(scrollregion=self.palette_canvas.bbox("all")))

        right = tk.Frame(body, bg=BG)
        right.pack(fill="both", expand=True, side="left")
        self.canvas = tk.Canvas(right, bg="#08101d", highlightthickness=0)
        self.canvas.pack(fill="both", expand=True)
        self.canvas.bind("<ButtonPress-1>", self._on_down)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._on_up)
        self.canvas.bind("<Button-3>", self._on_right)
        self.canvas.bind("<Motion>", self._on_motion)
        self.canvas.bind("<MouseWheel>", self._on_wheel)
        self.canvas.bind("<Button-4>", lambda e: self._zoom(1.1))
        self.canvas.bind("<Button-5>", lambda e: self._zoom(1 / 1.1))

        self.status = tk.Label(self.root, text="就绪", bg=PANEL, fg=FG, anchor="w", padx=10, height=2, justify="left")
        self.status.pack(fill="x", side="bottom")
        self._update_summary()

    def _update_summary(self) -> None:
        s = self.pm.summary()
        self.summary_lbl.config(text=f"插件 {s['enabled']}/{s['plugins']} · 元件 {s['components']} · 预设 {len(self.presets)}")

    def _refresh_palette(self) -> None:
        for w in self.palette_inner.winfo_children():
            w.destroy()
        enabled = set(self.pm.enabled_components())
        for t in sorted(enabled, key=lambda x: TYPE_NAMES.get(x, x)):
            label = TYPE_NAMES.get(t, t)
            b = tk.Button(self.palette_inner, text=label, bg=PANEL2, fg=FG, relief="flat", anchor="w",
                          padx=8, pady=4, command=lambda typ=t: self._add_component(typ))
            b.pack(fill="x", padx=6, pady=1)
            b.bind("<Enter>", lambda e, btn=b: btn.config(bg="#1e3a5f"))
            b.bind("<Leave>", lambda e, btn=b: btn.config(bg=PANEL2))

    def _refresh_presets(self) -> None:
        self.presets = all_presets(self.pm)
        values = [f"{p.get('group','其他')} / {p.get('name', p['id'])}" for p in self.presets]
        self.preset_combo["values"] = values
        if self.preset_var.get() not in values and values:
            self.preset_var.set(values[0])

    def _on_preset_selected(self, _evt=None) -> None:
        idx = self.preset_combo.current()
        if 0 <= idx < len(self.presets):
            self.circuit.load_preset(self.presets[idx])
            self.circuit.simulate()
            self.selected = None; self.wire_start = None
            self._fit_view()
            self.canvas.focus_set()

    def _load_preset_by_id(self, pid: str) -> None:
        for i, p in enumerate(self.presets):
            if p.get("id") == pid:
                self.preset_combo.current(i)
                self.preset_var.set(self.preset_combo["values"][i])
                self.circuit.load_preset(p)
                self.circuit.simulate()
                self._fit_view()
                return

    def _open_plugins(self) -> None:
        win = tk.Toplevel(self.root)
        win.title("插件管理器")
        win.geometry("720x620")
        win.configure(bg=BG)
        tk.Label(win, text="所有功能均由插件提供 · 取消勾选可即时禁用对应元件/内容插件",
                 bg=BG, fg=ACCENT, font=("Sans", 10, "bold")).pack(anchor="w", padx=12, pady=8)
        frame = tk.Frame(win, bg=BG)
        frame.pack(fill="both", expand=True, padx=12)
        for plugin in self.pm.plugins.values():
            row = tk.Frame(frame, bg=PANEL, padx=8, pady=6)
            row.pack(fill="x", pady=3)
            var = tk.BooleanVar(value=plugin.enabled)

            def toggle(pid=plugin.id, v=var):
                self.pm.enable(pid, bool(v.get()))
                self._refresh_palette()
                self._refresh_presets()
                self._update_summary()
                self._set_status(f"插件 {pid} 已{'启用' if v.get() else '禁用'}")

            cb = tk.Checkbutton(row, text="", variable=var, command=toggle, bg=PANEL, activebackground=PANEL,
                                selectcolor=PANEL2, highlightthickness=0)
            cb.pack(side="left")
            tk.Label(row, text=f"{plugin.name}  [{plugin.id}]  v{plugin.version}", bg=PANEL, fg=FG,
                     font=("Sans", 10, "bold")).pack(side="left", padx=6)
            meta = f"{len(plugin.components)} 元件 · {', '.join(plugin.features[:5])}"
            tk.Label(row, text=meta, bg=PANEL, fg=MUTED).pack(side="right")
            tk.Label(row, text=plugin.description, bg=PANEL, fg=MUTED, anchor="w", wraplength=660,
                     justify="left").pack(anchor="w", padx=28)
        cmds = tk.Frame(win, bg=BG)
        cmds.pack(fill="x", padx=12, pady=8)

        def run_command(cid: str):
            info = self.pm.commands.get(cid)
            if not info:
                return
            try:
                result = info["callback"](self.circuit)
            except TypeError:
                result = info["callback"]()
            text = str(result)
            if "\n" in text or len(text) > 90:
                self._show_report(info["title"], text)
            self._set_status(f"插件命令 {cid}: {text.splitlines()[0] if text else ''}")

        for cid, info in self.pm.commands.items():
            tk.Button(cmds, text=info["title"], bg=PANEL2, fg=FG, relief="flat",
                      command=lambda c=cid: run_command(c)).pack(side="left", padx=4)

    def _show_report(self, title: str, text: str) -> None:
        win = tk.Toplevel(self.root)
        win.title(title)
        win.geometry("720x560")
        win.configure(bg=BG)
        tk.Label(win, text=title, bg=BG, fg=ACCENT, font=("Sans", 13, "bold")).pack(anchor="w", padx=14, pady=(12, 6))
        body = tk.Text(win, bg=PANEL, fg=FG, relief="flat", wrap="word", padx=12, pady=10, font=("Sans", 11))
        body.pack(fill="both", expand=True, padx=14, pady=6)
        body.insert("1.0", text)
        body.config(state="disabled")
        tk.Button(win, text="关闭", command=win.destroy, bg=PANEL2, fg=FG, relief="flat", padx=16, pady=6).pack(pady=10)

    # ------------------------------------------------------------ coordinate
    def _world_to_screen(self, x: float, y: float) -> Tuple[float, float]:
        return ((x - self.ox) * self.scale + self.canvas.winfo_width() / 2,
                (y - self.oy) * self.scale + self.canvas.winfo_height() / 2)

    def _screen_to_world(self, sx: float, sy: float) -> Tuple[float, float]:
        return ((sx - self.canvas.winfo_width() / 2) / self.scale + self.ox,
                (sy - self.canvas.winfo_height() / 2) / self.scale + self.oy)

    def _fit_view(self) -> None:
        if not self.circuit.components:
            self.scale = 1.0; self.ox = self.oy = 0.0
            return
        xs = [c.x for c in self.circuit.components]
        ys = [c.y for c in self.circuit.components]
        minx, maxx = min(xs) - 100, max(xs) + 100
        miny, maxy = min(ys) - 100, max(ys) + 100
        w = max(1, self.canvas.winfo_width()); h = max(1, self.canvas.winfo_height())
        self.scale = min(w / max(1, maxx - minx), h / max(1, maxy - miny), 1.4)
        self.scale = max(0.08, self.scale)
        self.ox = (minx + maxx) / 2
        self.oy = (miny + maxy) / 2

    def _zoom(self, factor: float) -> None:
        self.scale = max(0.05, min(6.0, self.scale * factor))

    def _on_wheel(self, evt) -> None:
        self._zoom(1.1 if evt.delta > 0 else 1 / 1.1)

    # ------------------------------------------------------------ hit tests
    def _pin_screen(self, c: Component, idx: int) -> Tuple[float, float]:
        x, y = c.pin_pos(idx)
        return self._world_to_screen(x, y)

    def _hit_pin(self, sx: float, sy: float) -> Optional[Tuple[Component, int]]:
        for c in reversed(self.circuit.components):
            for i in range(len(c.pins)):
                px, py = self._pin_screen(c, i)
                if math.hypot(px - sx, py - sy) <= 8:
                    return (c, i)
        return None

    def _hit_comp(self, sx: float, sy: float) -> Optional[Component]:
        wx, wy = self._screen_to_world(sx, sy)
        for c in reversed(self.circuit.components):
            hw, hh = 46 / max(0.2, self.scale) * 0.6, 28 / max(0.2, self.scale) * 0.6
            if abs(wx - c.x) <= hw and abs(wy - c.y) <= hh:
                return c
        return None

    # -------------------------------------------------------------- actions
    def _add_component(self, typ: str) -> None:
        wx, wy = self._screen_to_world(self.canvas.winfo_width() / 2, self.canvas.winfo_height() / 2)
        # avoid stacking exactly
        for _ in range(20):
            if not any(abs(c.x - wx) < 20 and abs(c.y - wy) < 20 for c in self.circuit.components):
                break
            wx += 24; wy += 18
        c = self.circuit.add(typ, wx, wy, TYPE_NAMES.get(typ, typ))
        self.selected = c
        self.circuit.simulate()
        self._set_status(f"已添加 {TYPE_NAMES.get(typ, typ)}")

    def _wire_at(self, sx: float, sy: float):
        wx, wy = self._screen_to_world(sx, sy)
        for w in reversed(self.circuit.wires):
            a = w.c1.pin_pos(w.p1); b = w.c2.pin_pos(w.p2)
            # distance to segment
            ax, ay = a; bx, by = b
            dx, dy = bx - ax, by - ay
            denom = dx * dx + dy * dy
            t = 0 if denom == 0 else max(0, min(1, ((wx - ax) * dx + (wy - ay) * dy) / denom))
            px, py = ax + t * dx, ay + t * dy
            if math.hypot(wx - px, wy - py) <= 8 / max(0.2, self.scale):
                return w
        return None

    def _on_down(self, evt) -> None:
        self.canvas.focus_set()
        pin = self._hit_pin(evt.x, evt.y)
        if pin:
            if self.wire_start is None:
                self.wire_start = pin
                self._set_status(f"已选择引脚 {pin[0].label}.{pin[0].pins[pin[1]]}，请点击另一个引脚")
            else:
                if self.wire_start != pin:
                    try:
                        self.circuit.connect(self.wire_start[0], self.wire_start[1], pin[0], pin[1])
                        self.circuit.simulate()
                        self._set_status("已连接导线")
                    except Exception as exc:
                        self._set_status(f"连接失败: {exc}")
                self.wire_start = None
            return
        comp = self._hit_comp(evt.x, evt.y)
        if comp:
            self.selected = comp
            wx, wy = self._screen_to_world(evt.x, evt.y)
            self.drag = {"comp": comp, "dx": comp.x - wx, "dy": comp.y - wy}
            self._set_status(self._probe_text(comp))
        else:
            self.selected = None
            self.wire_start = None
            self.drag = {"pan": True, "sx": evt.x, "sy": evt.y, "ox": self.ox, "oy": self.oy}

    def _on_drag(self, evt) -> None:
        if not self.drag:
            return
        if self.drag.get("pan"):
            wx0, wy0 = self._screen_to_world(self.drag["sx"], self.drag["sy"])
            wx1, wy1 = self._screen_to_world(evt.x, evt.y)
            self.ox += wx0 - wx1; self.oy += wy0 - wy1
        else:
            c = self.drag["comp"]
            wx, wy = self._screen_to_world(evt.x, evt.y)
            c.x = wx + self.drag["dx"]; c.y = wy + self.drag["dy"]

    def _on_up(self, _evt) -> None:
        if self.drag and not self.drag.get("pan"):
            self.circuit.simulate()
        self.drag = None

    def _on_right(self, evt) -> None:
        pin = self._hit_pin(evt.x, evt.y)
        if pin:
            c = pin[0]
            self.circuit.wires = [w for w in self.circuit.wires if w.c1 is not c and w.c2 is not c]
            self.circuit.components.remove(c)
            if self.selected is c: self.selected = None
            self.circuit.simulate()
            self._set_status("已删除元件")
            return
        w = self._wire_at(evt.x, evt.y)
        if w:
            self.circuit.wires.remove(w)
            self.circuit.simulate()
            self._set_status("已删除导线")

    def _on_motion(self, evt) -> None:
        comp = self._hit_comp(evt.x, evt.y)
        if comp:
            self._set_status(self._probe_text(comp))

    def _probe_text(self, c: Component) -> str:
        info = self.circuit.probe_component(c)
        parts = [f"{TYPE_NAMES.get(c.type, c.type)}「{c.label or c.type}」",
                 f"V={info.get('voltage', 0):.2f}V", f"I={info.get('current', 0)*1000:.2f}mA"]
        if c.type == "mcu":
            parts.append(f"PWM={info.get('pwm', {})} 周期={c.mcu_pwm_period*1000:.0f}ms")
        elif c.type == "ledmatrix":
            parts.append(f"{info.get('rows')}行×{info.get('cols')}列={info.get('pixels')}像素")
        elif "angle" in info:
            parts.append(f"角度={info['angle']:.0f}°")
        elif "on" in info:
            parts.append("导通/工作" if info["on"] else "截止/停止")
        return " · ".join(parts)

    def _toggle_pause(self) -> None:
        self.paused = not self.paused
        self.run_btn.config(text="继续" if self.paused else "暂停")

    def _set_status(self, text: str) -> None:
        self.status.config(text=text)

    # ---------------------------------------------------------------- frame
    def _tick(self) -> None:
        now = time.perf_counter()
        dt = min(0.05, max(0.0, now - self.last_time))
        self.last_time = now
        if not self.paused and self.circuit.components:
            pwm = self.circuit.mcu_pwm_active()
            step_dt = 0.0005 if pwm else 1 / 60
            max_steps = 80 if pwm else 8
            total = min(max_steps * step_dt, dt * self.speed)
            steps = int(total / step_dt) if step_dt > 0 else 0
            steps = min(max_steps, max(1, steps)) if total > 0 else 0
            for _ in range(steps):
                try:
                    self.circuit.step(step_dt)
                except Exception as exc:  # protect the UI from a plugin error
                    self._set_status(f"仿真错误: {exc}")
                    break
            for i, w in enumerate(self.circuit.wires):
                cur = w.avg_current if w._vis_init else w.current
                if abs(cur) > 1e-4:
                    self.particles[i] = (self.particles.get(i, 0.0) + (0.35 + 0.5 * min(1, abs(cur) / 0.06)) * dt * self.speed * (1 if cur >= 0 else -1)) % 1.0
        self._draw()
        self.root.after(16, self._tick)

    # --------------------------------------------------------------- render
    def _draw(self) -> None:
        cv = self.canvas
        cv.delete("all")
        W, H = cv.winfo_width(), cv.winfo_height()
        # grid
        step = 40 * self.scale
        if step > 12:
            for gx in range(0, W, int(step)):
                cv.create_line(gx, 0, gx, H, fill="#0f1b2d")
            for gy in range(0, H, int(step)):
                cv.create_line(0, gy, W, gy, fill="#0f1b2d")
        # wires
        for wi, w in enumerate(self.circuit.wires):
            ax, ay = self.circuit_pin_screen(w.c1, w.p1)
            bx, by = self.circuit_pin_screen(w.c2, w.p2)
            cur = w.avg_current if w._vis_init else w.current
            active = abs(cur) > 0.0005
            cv.create_line(ax, ay, bx, by, fill="#22d3ee" if active else "#3b4b62", width=2.5 if active else 2)
            if active:
                t = self.particles.get(wi, 0.5)
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                cv.create_oval(px - 3, py - 3, px + 3, py + 3, fill="#67e8f9", outline="")
        # components
        for c in self.circuit.components:
            x, y = self._world_to_screen(c.x, c.y)
            wbox, hbox = 84 * self.scale, 52 * self.scale
            wbox = max(26, min(150, wbox)); hbox = max(18, min(90, hbox))
            selected = c is self.selected
            outline = WARN if selected else "#4f6f96"
            fill = self._comp_fill(c)
            cv.create_rectangle(x - wbox / 2, y - hbox / 2, x + wbox / 2, y + hbox / 2,
                                fill=fill, outline=outline, width=2 if selected else 1.4)
            label = TYPE_NAMES.get(c.type, c.type)
            if self.scale > 0.35:
                cv.create_text(x, y - 4 * math.sqrt(self.scale), text=label, fill=FG,
                               font=("Sans", max(7, min(11, int(10 * self.scale)))))
                if c.label and c.label != label:
                    cv.create_text(x, y + 10 * math.sqrt(self.scale), text=c.label[:14], fill=MUTED,
                                   font=("Sans", max(6, min(9, int(8 * self.scale)))))
            # pins
            for i in range(len(c.pins)):
                px, py = self._pin_screen(c, i)
                start = self.wire_start and self.wire_start[0] is c and self.wire_start[1] == i
                cv.create_oval(px - 4, py - 4, px + 4, py + 4,
                               fill=WARN if start else ("#f87171" if pin_high(c, i) else "#64748b"),
                               outline="#0b1220")
        # current probe overlay
        if self.selected is not None:
            c = self.selected
            if c.type == "ledmatrix" and abs(self.scale) > 0.05:
                x, y = self._world_to_screen(c.x, c.y)
                size = max(20, 36 * self.scale)
                for r in range(8):
                    for col in range(8):
                        px = x + (col - 3.5) * size / 8 * 2
                        py = y + (r - 3.5) * size / 8 * 2
                        on = self.circuit.led_matrix_pixel(c, r, col)
                        cv.create_oval(px - 2, py - 2, px + 2, py + 2, fill=WARN if on else "#334155", outline="")

    def circuit_pin_screen(self, c: Component, idx: int) -> Tuple[float, float]:
        return self._pin_screen(c, idx)

    def _comp_fill(self, c: Component) -> str:
        if c.type == "lamp":
            lv = c.lamp_level if c._vis_init else c.lamp_voltage
            return "#f59e0b" if lv > 1.2 else "#3b2f1a"
        if c.type == "led":
            on = c.led_level > 0.05 if c._vis_init else c.led_on
            return "#ef4444" if on else "#3b2f1a"
        if c.type == "buzzer":
            on = c.buzzer_level > 0.2 if c._vis_init else c.buzzer_on
            return "#a855f7" if on else "#2a2440"
        if c.type == "motor":
            on = c.motor_level > 0.05 if c._vis_init else c.motor_on
            return "#22c55e" if on else "#1f2f2a"
        if c.type == "relay" and c.relay_on:
            return "#0f5132"
        if c.type == "mcu":
            return "#2b1d4a"
        if c.type in ("power", "hvpower"):
            return "#14243b"
        return PANEL2


def launch() -> int:
    root = tk.Tk()
    App(root)
    root.mainloop()
    return 0
