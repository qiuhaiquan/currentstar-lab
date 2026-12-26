#include "currentlab/plugin.hpp"

#include <algorithm>

#include "currentlab/catalog_data.hpp"

namespace currentlab {

PluginManager::PluginManager() = default;

void PluginManager::index_components(const Plugin& p) {
  if (!p.enabled) return;
  for (const auto& c : p.components) component_owner_[c] = p.id;
}

void PluginManager::unindex_components(const Plugin& p) {
  for (auto it = component_owner_.begin(); it != component_owner_.end();) {
    if (it->second == p.id) it = component_owner_.erase(it);
    else ++it;
  }
}

void PluginManager::register_builtin_catalog() {
  for (const auto& item : catalog_plugins()) {
    Plugin p;
    p.id = item.id;
    p.name = item.name;
    p.version = item.version;
    p.category = item.category;
    p.description = item.description;
    p.enabled = item.enabledByDefault;
    for (const char* c : item.components) p.components.emplace_back(c);
    for (const char* f : item.features) p.features.emplace_back(f);
    plugins_[p.id] = p;
    order_.push_back(p.id);
    index_components(p);
  }
  // Built-in plugin commands (instruments / PCB / LED matrix / wire inductance).
  if (plugins_.count("instruments")) {
    register_instrument("probe");
    register_instrument("multimeter");
    register_instrument("oscilloscope");
    register_instrument("logic-analyzer");
    register_command("instruments.summary", "仪器插件状态",
                     [] { return std::string("探针 / 万用表 / 示波器 / 逻辑分析仪已由 instruments 插件提供"); },
                     "instruments");
  }
  if (plugins_.count("maker")) {
    register_command("maker.ledmatrix", "LED 点阵行列说明",
                     [] { return std::string("R0-R7 高有效，C0-C7 低有效，行列同时选中点亮像素"); },
                     "maker");
  }
  if (plugins_.count("simulation-core")) {
    register_command("core.wire", "导线寄生电感说明",
                     [] { return std::string("默认 0.12 mH/px，随线长变化，可覆盖为 0 关闭"); },
                     "simulation-core");
  }
  if (plugins_.count("ai-assistant")) {
    register_command("ai.analyze", "AI 电路助手",
                     [] { return std::string("AI 电路助手已启用：检查电源、限流/短路、LED、悬空引脚与 PWM 状态"); },
                     "ai-assistant");
  }
}

void PluginManager::register_external(const Plugin& plugin) {
  if (plugin.id.empty()) return;
  auto it = plugins_.find(plugin.id);
  if (it != plugins_.end()) unindex_components(it->second);
  plugins_[plugin.id] = plugin;
  if (std::find(order_.begin(), order_.end(), plugin.id) == order_.end()) order_.push_back(plugin.id);
  if (plugin.enabled) {
    index_components(plugin);
    if (plugin.activate) plugin.activate();
  }
}

bool PluginManager::enable(const std::string& id, bool enabled) {
  auto it = plugins_.find(id);
  if (it == plugins_.end()) return false;
  if (it->second.enabled == enabled) return true;
  it->second.enabled = enabled;
  if (enabled) {
    index_components(it->second);
    if (it->second.activate) it->second.activate();
  } else {
    unindex_components(it->second);
  }
  return true;
}

bool PluginManager::toggle(const std::string& id) {
  auto it = plugins_.find(id);
  if (it == plugins_.end()) return false;
  return enable(id, !it->second.enabled);
}

bool PluginManager::is_enabled(const std::string& id) const {
  auto it = plugins_.find(id);
  return it != plugins_.end() && it->second.enabled;
}

bool PluginManager::component_enabled(const std::string& type) const {
  auto it = component_owner_.find(type);
  if (it == component_owner_.end()) return false;
  auto pit = plugins_.find(it->second);
  return pit != plugins_.end() && pit->second.enabled;
}

std::vector<std::string> PluginManager::enabled_components() const {
  std::vector<std::string> out;
  for (const auto& kv : component_owner_) {
    if (component_enabled(kv.first)) out.push_back(kv.first);
  }
  std::sort(out.begin(), out.end());
  return out;
}

void PluginManager::register_command(const std::string& id, const std::string& title,
                                     std::function<std::string()> callback,
                                     const std::string& plugin) {
  commands_[id] = CommandInfo{id, title, plugin, std::move(callback)};
}

void PluginManager::register_instrument(const std::string& name) {
  if (std::find(instruments_.begin(), instruments_.end(), name) == instruments_.end())
    instruments_.push_back(name);
}

int PluginManager::enabled_plugin_count() const {
  int n = 0;
  for (const auto& kv : plugins_) if (kv.second.enabled) ++n;
  return n;
}

}  // namespace currentlab
