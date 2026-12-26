#pragma once
#include <string>
#include <vector>

namespace currentlab {
class Circuit;
struct EmbeddedScene {
  const char* id;
  const char* name;
  const char* group;
};
const std::vector<EmbeddedScene>& embedded_scenes();
void build_embedded_scene(Circuit& c, int index);
}  // namespace currentlab
