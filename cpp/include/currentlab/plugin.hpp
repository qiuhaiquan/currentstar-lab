#pragma once
#include <functional>
#include <map>
#include <string>
#include <vector>

namespace currentlab {

struct Plugin {
  std::string id;
  std::string name;
  std::string version = "1.0.0";
  std::string category = "extension";
  std::string description;
  bool enabled = true;
  std::vector<std::string> components;
  std::vector<std::string> features;
  std::function<void()> activate;
};

struct CommandInfo {
  std::string id;
  std::string title;
  std::string plugin;
  std::function<std::string()> callback;
};

class PluginManager {
 public:
  PluginManager();

  void register_builtin_catalog();
  void register_external(const Plugin& plugin);

  bool enable(const std::string& id, bool enabled);
  bool toggle(const std::string& id);
  bool is_enabled(const std::string& id) const;

  bool component_enabled(const std::string& type) const;
  std::vector<std::string> enabled_components() const;

  const std::map<std::string, Plugin>& plugins() const { return plugins_; }
  const std::vector<std::string>& order() const { return order_; }
  const std::map<std::string, CommandInfo>& commands() const { return commands_; }
  const std::vector<std::string>& instruments() const { return instruments_; }

  void register_command(const std::string& id, const std::string& title,
                        std::function<std::string()> callback,
                        const std::string& plugin = "");
  void register_instrument(const std::string& name);

  int enabled_plugin_count() const;
  int component_count() const { return static_cast<int>(component_owner_.size()); }

 private:
  std::map<std::string, Plugin> plugins_;
  std::vector<std::string> order_;
  std::map<std::string, std::string> component_owner_;
  std::map<std::string, CommandInfo> commands_;
  std::vector<std::string> instruments_;
  void index_components(const Plugin& p);
  void unindex_components(const Plugin& p);
};

}  // namespace currentlab
