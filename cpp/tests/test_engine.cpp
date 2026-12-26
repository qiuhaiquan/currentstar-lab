#include <cassert>
#include <cmath>
#include <iostream>
#include <string>

#include "currentlab/engine.hpp"
#include "currentlab/plugin.hpp"

using namespace currentlab;

static int failures = 0;
#define CHECK(cond) do { if (!(cond)) { std::cerr << "FAIL " << __LINE__ << ": " #cond "\n"; ++failures; } } while (0)

int main() {
  PluginManager pm;
  pm.register_builtin_catalog();
  CHECK(pm.plugins().size() >= 12);
  CHECK(static_cast<int>(pm.enabled_components().size()) == 84);
  CHECK(pm.enable("passive", false));
  CHECK(!pm.component_enabled("resistor"));
  CHECK(pm.component_enabled("led"));
  pm.enable("passive", true);

  {
    Circuit c(&pm);
    auto* p = c.add("power", 0, 0, "P", {{"volt", 5}, {"currentMax", 1}});
    auto* r1 = c.add("resistor", 0, 0, "R1", {{"resistance", 100}});
    auto* r2 = c.add("resistor", 0, 0, "R2", {{"resistance", 100}});
    auto* g = c.add("gnd", 0, 0, "G");
    c.connect(p, 0, r1, 0); c.connect(r1, 1, r2, 0); c.connect(r2, 1, g, 0);
    c.simulate();
    CHECK(std::abs(r2->pinVolt[0] - 2.5) < 0.03);
  }

  {
    Circuit c(&pm);
    auto* p = c.add("power", 0, 0, "P", {{"volt", 5}, {"currentMax", 1}});
    auto* r = c.add("resistor", 0, 0, "R", {{"resistance", 220}});
    auto* led = c.add("led", 0, 0, "LED");
    auto* g = c.add("gnd", 0, 0, "G");
    c.connect(p, 0, r, 0); c.connect(r, 1, led, 0); c.connect(led, 1, g, 0);
    c.simulate();
    CHECK(led->ledOn);
    CHECK(led->current > 0.01);
  }

  {
    Circuit c(&pm);
    auto* p = c.add("power", 0, 0, "P", {{"volt", 5}, {"currentMax", 1}});
    auto* lamp = c.add("lamp", 0, 0, "L");
    auto* q = c.add("npn", 0, 0, "Q");
    auto* rb = c.add("resistor", 0, 0, "RB", {{"resistance", 1000}});
    auto* sw = c.add("switch", 0, 0, "S", {{"closed", 1}});
    auto* g = c.add("gnd", 0, 0, "G");
    c.connect(p, 0, lamp, 0); c.connect(lamp, 1, q, 1); c.connect(q, 2, g, 0);
    c.connect(p, 0, sw, 0); c.connect(sw, 1, rb, 1); c.connect(rb, 0, q, 0);
    c.simulate();
    CHECK(q->npnOn);
    CHECK(lamp->lampVoltage > 3.0);
    sw->closed = false;
    c.simulate();
    CHECK(!q->npnOn);
    CHECK(lamp->lampVoltage < 0.1);
  }

  {
    Circuit c(&pm);
    auto* mcu = c.add("mcu", 0, 0, "MCU", {}, {{"code", "void setup(){pinMode(0,OUTPUT);} void loop(){analogWrite(0,128);delay(20);}"}});
    auto* lamp = c.add("lamp", 200, 0, "L");
    auto* g = c.add("gnd", 200, 100, "G");
    c.connect(mcu, 0, lamp, 0); c.connect(lamp, 1, g, 0);
    for (auto& w : c.wires) w->inductanceOverride = 0.0;
    double vmax = 0, vmin = 10;
    for (int i = 0; i < 80; ++i) {
      c.step(0.0005);
      vmax = std::max(vmax, lamp->pinVolt[0]);
      vmin = std::min(vmin, lamp->pinVolt[0]);
    }
    CHECK(vmax > 4.0);
    CHECK(vmin < 1.0);
    CHECK(c.mcuPwmActive());
    c.wires[0]->inductanceOverride = 0.02;
    CHECK(c.wires[0]->getInductance() >= 0.019);
  }

  {
    Circuit c(&pm);
    auto* m = c.add("ledmatrix", 0, 0, "MX");
    CHECK(m->pins.size() == 16);
    auto* p = c.add("power", 0, 0, "P", {{"volt", 5}, {"currentMax", 1}});
    auto* swr = c.add("switch", 0, 0, "R", {{"closed", 1}});
    auto* swc = c.add("switch", 0, 0, "C", {{"closed", 1}});
    c.connect(p, 0, swr, 0); c.connect(swr, 1, m, 0);
    c.connect(p, 0, swc, 0); c.connect(swc, 1, m, 8);
    c.simulate();
    CHECK(c.pinHigh(*m, 0) == 1);
    CHECK(c.pinHigh(*m, 8) == 1);
    CHECK(!c.ledMatrixPixel(*m, 0, 0));
    CHECK(c.ledMatrixPixel(*m, 0, 1));
  }

  if (failures == 0) std::cout << "All C++ tests passed\n";
  return failures == 0 ? 0 : 1;
}
