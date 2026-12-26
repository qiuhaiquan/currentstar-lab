#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <string>

#include "currentlab/engine.hpp"
#include "currentlab/plugin.hpp"
#include "currentlab/scenes.hpp"

using namespace currentlab;

int main(int argc, char** argv) {
  PluginManager pm;
  pm.register_builtin_catalog();
  std::string cmd = argc > 1 ? argv[1] : "plugins";
  if (cmd == "plugins") {
    for (const auto& id : pm.order()) {
      const auto& p = pm.plugins().at(id);
      std::cout << (p.enabled ? "● " : "○ ") << p.id << " v" << p.version << "  " << p.name
                << "  [" << p.components.size() << " 元件]\n";
    }
    std::cout << "共 " << pm.plugins().size() << " 个插件，已启用 " << pm.enabled_plugin_count()
              << "，元件 " << pm.component_count() << "，仪器 " << pm.instruments().size() << "\n";
    return 0;
  }
  if (cmd == "scenes") {
    for (size_t i = 0; i < embedded_scenes().size(); ++i) {
      const auto& s = embedded_scenes()[i];
      std::cout << i << "\t" << s.group << "\t" << s.name << "\t(" << s.id << ")\n";
    }
    return 0;
  }
  if (cmd == "run") {
    int index = argc > 2 ? std::atoi(argv[2]) : 0;
    int steps = argc > 3 ? std::atoi(argv[3]) : 60;
    Circuit c(&pm);
    build_embedded_scene(c, index);
    for (int i = 0; i < steps; ++i) c.step(1.0 / 60.0);
    const auto& s = embedded_scenes()[index];
    std::cout << "场景: " << s.name << " (" << s.id << ")\n";
    std::cout << "元件: " << c.components.size() << " 导线: " << c.wires.size()
              << " simTime=" << std::fixed << std::setprecision(3) << c.simTime << "s\n";
    for (const auto& cp : c.components) {
      const Component& x = *cp;
      std::cout << "  " << typeDisplayName(x.type) << " " << x.label
                << "  V=" << std::fixed << std::setprecision(2)
                << (x.pinVolt.empty() ? 0 : x.pinVolt[0])
                << "V I=" << (x.current * 1000.0) << "mA";
      if (x.type == "lamp") std::cout << (x.lampVoltage > 0.5 ? " [亮]" : " [灭]");
      if (x.type == "led") std::cout << (x.ledOn ? " [ON]" : " [OFF]");
      if (x.type == "mcu" && !x.mcuPwm.empty() && x.mcuPwm[0] >= 0) std::cout << " PWM=" << x.mcuPwm[0];
      std::cout << "\n";
    }
    return 0;
  }
  std::cout << "电流星实验室 C++ 插件版\n用法: currentlab_cli [plugins|scenes|run <scene> <steps>]\n";
  return 0;
}
