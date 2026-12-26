#pragma once
#include <functional>
#include <map>
#include <memory>
#include <string>
#include <vector>

#include "currentlab/plugin.hpp"

namespace currentlab {

constexpr double kDigitalVH = 5.0;
constexpr double kDigitalThreshold = 2.5;

struct Component {
  int uid = 0;
  std::string type;
  double x = 0, y = 0;
  std::string label;
  std::map<std::string, double> num;
  std::map<std::string, std::string> str;

  std::vector<std::string> pins;
  std::vector<double> pinVolt;
  double current = 0.0;
  double voltage = 0.0;

  bool closed = false;
  bool diodeOn = false;
  bool ledOn = false;
  bool npnOn = false, pnpOn = false, mosOn = false;
  bool relayOn = false, regOn = false, servoOn = false;
  bool motorOn = false, buzzerOn = false;
  bool scrOn = false, optoDiodeOn = false, optoOn = false;
  double inputCurrent = 0.0;
  int zenerMode = 0;
  int logicOut = 0;
  int Q = 0, Qn = 1, clkPrev = -1;
  int icState = 0;
  int hexVal = 0;
  double lampVoltage = 0.0, lampLevel = 0.0;
  double ledLevel = 0.0, motorLevel = 0.0, buzzerLevel = 0.0;
  double servoSignal = 0.0, servoAngle = 0.0;
  bool servoSignalInit = false;
  double clockPeriod = 500.0, nextToggle = 0.0;
  int clockState = 0;
  double randomPeriod = 200.0;
  int randomState = 0;
  double integratorOut = 0.0, integratorRate = 1.0;
  bool integratorActive = false;
  bool visited = false;
  bool visInit = false;

  // transient companion state
  double indG = 0.0, indIeq = 0.0, indCurrent = 0.0;
  double capG = 0.0, capIeq = 0.0;

  // MCU
  std::vector<std::string> mcuModes = std::vector<std::string>(8, "INPUT");
  std::vector<int> mcuOut = std::vector<int>(8, 0);
  std::vector<int> mcuPwm = std::vector<int>(8, -1);  // -1 = not PWM
  double mcuPwmPeriod = 0.01;
  std::string mcuError;
  std::vector<std::pair<std::string, double>> mcuTape;
  size_t mcuIndex = 0;
  double mcuNextRun = 0.0;
  int mcuDelayPin = -1;

  double resistance() const;
  std::pair<double, double> pinPos(int idx) const;
};

struct Wire {
  Component* c1 = nullptr;
  Component* c2 = nullptr;
  int p1 = 0, p2 = 0;
  double current = 0.0, avgCurrent = 0.0, voltage = 0.0;
  bool powered = false;
  double inductanceOverride = -1.0;  // <0 means auto
  double inductance = -1.0;
  double indG = 0.0, indIeq = 0.0;
  bool visInit = false;
  double getInductance();
  double length() const;
};

class Circuit {
 public:
  explicit Circuit(PluginManager* pm = nullptr);

  Component* add(const std::string& type, double x = 0, double y = 0,
                 const std::string& label = "",
                 std::map<std::string, double> nums = {},
                 std::map<std::string, std::string> strs = {});
  Wire* connect(Component* a, int pa, Component* b, int pb);
  void clear();

  void simulate();
  void step(double dt);
  void prepareDynamic(double dt);
  void updateTimed(double dt);
  void updateMcus(double dt);
  bool updateStates();

  double pwmHigh(const Component& c, int pin) const;
  bool mcuPwmActive() const;
  bool ledMatrixPixel(const Component& c, int row, int col) const;
  int pinHigh(const Component& c, int idx) const;

  std::vector<std::unique_ptr<Component>> components;
  std::vector<std::unique_ptr<Wire>> wires;
  double simTime = 0.0;
  double lastStepDt = 1.0 / 60.0;
  double tempC = 25.0, humidity = 50.0, light = 1000.0;
  PluginManager* plugins = nullptr;

 private:
  int nextUid_ = 1;
  int getNode(Component* c, int pin, std::map<std::pair<int, int>, int>& nodes) const;
  void solve();
  void updateVisuals(double dt);
};

const char* typeDisplayName(const std::string& type);

}  // namespace currentlab
