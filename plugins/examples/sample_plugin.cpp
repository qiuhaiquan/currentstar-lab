// Example static C++ plugin for CurrentStar Lab.
// Add this file to cpp/CMakeLists.txt (currentlab_core) and call register_sample_plugin(pm).
#include "currentlab/plugin.hpp"

namespace currentlab {

void register_sample_plugin(PluginManager& pm) {
  Plugin p;
  p.id = "example-cpp-plugin";
  p.name = "示例外部插件（C++）";
  p.version = "1.0.0";
  p.category = "extension";
  p.description = "演示 C++ 插件注册命令。";
  p.features = {"example"};
  p.enabled = true;
  p.activate = [&pm]() {
    pm.register_command("example.hello", "示例 C++ 插件命令",
                        [] { return std::string("Hello from C++ plugin!"); },
                        "example-cpp-plugin");
  };
  pm.register_external(p);
}

}  // namespace currentlab
