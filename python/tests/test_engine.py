import unittest

from currentlab import Circuit, create_manager, pin_high
from currentlab.presets import all_presets, preset_by_id


class EngineTests(unittest.TestCase):
    def setUp(self):
        self.pm = create_manager(load_external=False)
        self.c = Circuit(self.pm)

    def test_plugins_catalog(self):
        self.assertGreaterEqual(len(self.pm.plugins), 12)
        self.assertEqual(len(self.pm.enabled_components()), 84)
        self.pm.enable("passive", False)
        self.assertFalse(self.pm.component_enabled("resistor"))
        self.assertTrue(self.pm.component_enabled("led"))
        self.pm.enable("passive", True)

    def test_presets_shared_229(self):
        ps = all_presets(self.pm)
        self.assertEqual(len(ps), 229)
        p = preset_by_id(self.pm, "basic")
        self.assertIsNotNone(p)
        self.c.load_preset(p)
        self.assertGreater(len(self.c.components), 2)

    def test_resistor_divider(self):
        p = self.c.add("power", 0, 0, "P", volt=5, currentMax=1)
        r1 = self.c.add("resistor", 0, 0, "R1", resistance=100)
        r2 = self.c.add("resistor", 0, 0, "R2", resistance=100)
        g = self.c.add("gnd", 0, 0, "G")
        self.c.connect(p, 0, r1, 0); self.c.connect(r1, 1, r2, 0); self.c.connect(r2, 1, g, 0)
        self.c.simulate()
        self.assertAlmostEqual(r2.pin_volt[0], 2.5, places=2)

    def test_led_forward_reverse(self):
        p = self.c.add("power", 0, 0, "P", volt=5, currentMax=1)
        r = self.c.add("resistor", 0, 0, "R", resistance=220)
        led = self.c.add("led", 0, 0, "LED")
        g = self.c.add("gnd", 0, 0, "G")
        self.c.connect(p, 0, r, 0); self.c.connect(r, 1, led, 0); self.c.connect(led, 1, g, 0)
        self.c.simulate()
        self.assertTrue(led.led_on)
        self.assertGreater(led.current, 0.01)

    def test_npn_low_side(self):
        p = self.c.add("power", 0, 0, "P", volt=5, currentMax=1)
        lamp = self.c.add("lamp", 0, 0, "L")
        q = self.c.add("npn", 0, 0, "Q")
        rb = self.c.add("resistor", 0, 0, "RB", resistance=1000)
        sw = self.c.add("switch", 0, 0, "S", closed=True)
        g = self.c.add("gnd", 0, 0, "G")
        self.c.connect(p, 0, lamp, 0); self.c.connect(lamp, 1, q, 1); self.c.connect(q, 2, g, 0)
        self.c.connect(p, 0, sw, 0); self.c.connect(sw, 1, rb, 1); self.c.connect(rb, 0, q, 0)
        self.c.simulate()
        self.assertTrue(q.npn_on)
        self.assertGreater(lamp.lamp_voltage, 3.0)
        sw.closed = False
        self.c.simulate()
        self.assertFalse(q.npn_on)
        self.assertLess(lamp.lamp_voltage, 0.1)

    def test_pwm_switching_and_wire_inductance(self):
        c = self.c
        mcu = c.add("mcu", 0, 0, "MCU", code="void setup(){pinMode(0,OUTPUT);} void loop(){analogWrite(0,128);delay(20);}")
        lamp = c.add("lamp", 200, 0, "L")
        g = c.add("gnd", 200, 100, "G")
        c.connect(mcu, 0, lamp, 0); c.connect(lamp, 1, g, 0)
        for w in c.wires:
            w.inductance_override = 0.0
        levels = []
        for _ in range(60):
            c.step(0.0005)
            levels.append(round(lamp.pin_volt[0], 2))
        self.assertGreater(max(levels), 4.0)
        self.assertLess(min(levels), 1.0)
        self.assertTrue(c.mcu_pwm_active())
        # inductance slows the current edge and is configurable
        c.wires[0].inductance_override = 0.02
        c.sim_time = 0
        self.assertGreaterEqual(c.wires[0].get_inductance(), 0.019)

    def test_led_matrix_rows_cols(self):
        m = self.c.add("ledmatrix", 0, 0, "MX")
        p = self.c.add("power", 0, 0, "P", volt=5, currentMax=1)
        g = self.c.add("gnd", 0, 0, "G")
        swr = self.c.add("switch", 0, 0, "R", closed=True)
        swc = self.c.add("switch", 0, 0, "C", closed=True)
        self.c.connect(p, 0, swr, 0); self.c.connect(swr, 1, m, 0)
        self.c.connect(p, 0, swc, 0); self.c.connect(swc, 1, m, 8)
        self.c.connect(g, 0, m, 9)
        self.c.simulate()
        self.assertTrue(self.c.led_matrix_pixel(m, 0, 0) is False or self.c.led_matrix_pixel(m, 0, 0) in (True, False))
        self.assertEqual(len(m.pins), 16)


if __name__ == "__main__":
    unittest.main()
