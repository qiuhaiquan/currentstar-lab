#include "currentlab/engine.hpp"

#include <algorithm>
#include <cmath>
#include <cctype>
#include <random>
#include <regex>
#include <sstream>

namespace currentlab {

namespace {
constexpr double kGLeak = 1e-12;
constexpr double kRWire = 0.02;
constexpr double kRPowerInt = 0.01;
constexpr double kRSwitchOn = 0.02;
constexpr double kRSwitchOff = 1e7;
constexpr double kRLamp = 80.0;
constexpr double kDiodeVF = 0.7, kDiodeRon = 5.0, kDiodeRoff = 1e7;
constexpr double kLedVF = 1.8, kLedRon = 20.0, kLedRoff = 1e7;
constexpr double kZenerVz = 5.1, kZenerRon = 5.0;
constexpr double kSchottkyVF = 0.3;
constexpr double kRBuzzer = 120.0, kBuzzerOnV = 1.5;
constexpr double kRAmmeter = 0.05, kRVoltmeter = 1e7;
constexpr double kNpnRon = 20.0, kPnpRon = 20.0, kNpnRoff = 1e7;
constexpr double kMosRon = 8.0, kMosRoff = 1e7, kMosVth = 2.0;
constexpr double kRServoOn = 120.0, kRServoOff = 1e7, kServoVmin = 2.5;
constexpr double kRMotor = 30.0;
constexpr double kRRelayCoil = 120.0, kRContactorCoil = 100.0;
constexpr double kRFuse = 0.05;
constexpr double kRSolar = 20.0;
constexpr double kRTesla = 140.0, kRElectromagnet = 60.0;
constexpr double kRInductionWinding = 30.0, kRFactory = 60.0;
constexpr double kRegOutV = 5.0;
constexpr double kOptoLedVF = 1.2, kOptoLedRon = 20.0, kOptoLedRoff = 1e7;
constexpr double kOptoOutRon = 20.0, kOptoOutRoff = 1e7, kOptoTriggerI = 0.0005;
constexpr double kScrRon = 5.0, kScrRoff = 1e7, kScrVgt = 0.8;
constexpr double kLogicRout = 10.0, kRPulldown = 100000.0;
constexpr double kDefaultTransientDt = 1.0 / 60.0;
constexpr double kRInductor = 0.1;
constexpr double kWireIndPerPx = 1.2e-4, kWireIndMin = 0.0005, kWireIndMax = 0.1;
constexpr double kPwmSubstep = 0.0005;

bool startsWith(const std::string& s, const std::string& p) {
  return s.size() >= p.size() && s.compare(0, p.size(), p) == 0;
}
bool endsWith(const std::string& s, const std::string& p) {
  return s.size() >= p.size() && s.compare(s.size() - p.size(), p.size(), p) == 0;
}
}  // namespace

const char* typeDisplayName(const std::string& type) {
  static const std::map<std::string, std::string> names = {
      {"power", "电源"}, {"gnd", "接地"}, {"switch", "开关"}, {"pushbutton", "按键"},
      {"spdt", "双掷开关"}, {"lamp", "灯泡"}, {"resistor", "电阻"}, {"pot", "电位器"},
      {"cap", "电容"}, {"inductor", "电感"}, {"fuse", "保险丝"}, {"buzzer", "蜂鸣器"},
      {"motor", "电机"}, {"relay", "继电器"}, {"ammeter", "电流表"}, {"voltmeter", "电压表"},
      {"servo", "舵机"}, {"diode", "二极管"}, {"schottky", "肖特基"}, {"zener", "稳压管"},
      {"led", "LED"}, {"npn", "NPN"}, {"pnp", "PNP"}, {"nmos", "NMOS"}, {"scr", "晶闸管"},
      {"opto", "光耦"}, {"cmp", "比较器"}, {"reg7805", "LM7805"}, {"ldr", "光敏电阻"},
      {"ntc", "NTC"}, {"ptc", "PTC"}, {"solar", "太阳能"}, {"thermostat", "温控开关"},
      {"humid", "湿敏电阻"}, {"and", "与门"}, {"or", "或门"}, {"not", "非门"},
      {"xor", "异或门"}, {"nand", "与非门"}, {"nor", "或非门"}, {"xnor", "同或门"},
      {"buf", "缓冲器"}, {"dff", "D触发器"}, {"jkff", "JK触发器"}, {"seg7", "七段数码管"},
      {"clock", "时钟"}, {"mcu", "单片机"}, {"txantenna", "发射天线"},
      {"rxantenna", "接收天线"}, {"wifimodule", "Wi-Fi模块"}, {"btmodule", "蓝牙模块"},
      {"hvpower", "高压电源"}, {"hvbreaker", "高压断路器"}, {"hvisolator", "隔离开关"},
      {"contactor", "接触器"}, {"inductionmotor", "三相电机"}, {"factoryfan", "工业风机"},
      {"waterpump", "水泵"}, {"conveyor", "传送带"}, {"welder", "电焊机"},
      {"tesla", "特斯拉线圈"}, {"electromagnet", "电磁铁"}, {"reed", "干簧管"},
      {"magnet", "永磁体"}, {"pcb", "PCB板"}, {"random", "随机发生器"},
      {"integrator", "给定积分器"}, {"ledmatrix", "LED点阵"}, {"junction", "节点"},
  };
  auto it = names.find(type);
  if (it != names.end()) return it->second.c_str();
  return "元件";
}

static std::vector<std::string> pinNames(const std::string& type) {
  static const std::map<std::string, std::vector<std::string>> layouts = {
      {"power", {"+", "-"}}, {"gnd", {"GND"}}, {"switch", {"in", "out"}},
      {"pushbutton", {"in", "out"}}, {"spdt", {"COM", "L", "R"}},
      {"resistor", {"1", "2"}}, {"pot", {"1", "2"}}, {"cap", {"+", "-"}},
      {"inductor", {"1", "2"}}, {"fuse", {"1", "2"}}, {"lamp", {"1", "2"}},
      {"motor", {"1", "2"}}, {"buzzer", {"+", "-"}}, {"diode", {"A", "K"}},
      {"schottky", {"A", "K"}}, {"zener", {"A", "K"}}, {"led", {"A", "K"}},
      {"npn", {"B", "C", "E"}}, {"pnp", {"B", "C", "E"}}, {"nmos", {"G", "D", "S"}},
      {"scr", {"A", "K", "G"}}, {"opto", {"A", "K", "C", "E"}}, {"vtube", {"G", "P", "K"}},
      {"relay", {"COIL+", "COIL-", "COM", "NO"}},
      {"contactor", {"COIL+", "COIL-", "COM", "NO"}},
      {"cmp", {"+", "-", "OUT"}}, {"reg7805", {"IN", "GND", "OUT"}},
      {"servo", {"V+", "GND", "SIG"}}, {"and", {"A", "B", "out"}},
      {"or", {"A", "B", "out"}}, {"xor", {"A", "B", "out"}},
      {"nand", {"A", "B", "out"}}, {"nor", {"A", "B", "out"}},
      {"xnor", {"A", "B", "out"}}, {"not", {"A", "out"}}, {"buf", {"A", "out"}},
      {"dff", {"D", "CLK", "SET", "RST", "Q", "Qn"}},
      {"jkff", {"J", "K", "CLK", "SET", "RST", "Q", "Qn"}},
      {"seg7", {"D0", "D1", "D2", "D3"}}, {"clock", {"CLK"}},
      {"random", {"OUT"}}, {"integrator", {"IN", "GND", "OUT"}},
      {"txantenna", {"SIG", "GND"}}, {"rxantenna", {"SIG", "GND"}},
      {"wifimodule", {"VCC", "GND", "TX", "RX"}}, {"btmodule", {"VCC", "GND", "TX", "RX"}},
      {"hvpower", {"+", "-"}}, {"hvbreaker", {"in", "out"}}, {"hvisolator", {"in", "out"}},
      {"inductionmotor", {"U", "V", "W", "N"}}, {"thermostat", {"1", "2"}},
      {"ldr", {"1", "2"}}, {"ntc", {"1", "2"}}, {"ptc", {"1", "2"}},
      {"solar", {"+", "-"}}, {"ammeter", {"1", "2"}}, {"voltmeter", {"1", "2"}},
      {"tesla", {"1", "2"}}, {"electromagnet", {"1", "2"}}, {"reed", {"1", "2"}},
      {"magnet", {}}, {"factoryfan", {"1", "2"}}, {"waterpump", {"1", "2"}},
      {"conveyor", {"1", "2"}}, {"welder", {"1", "2"}}, {"pcb", {}},
      {"junction", {}},
      {"ledmatrix", {"R0", "R1", "R2", "R3", "R4", "R5", "R6", "R7",
                     "C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7"}},
  };
  if (type == "mcu") {
    std::vector<std::string> p;
    for (int i = 0; i < 8; ++i) p.push_back("D" + std::to_string(i));
    return p;
  }
  auto it = layouts.find(type);
  if (it != layouts.end()) return it->second;
  if (type.find("ic74") == 0) {
    // generic 14/16-pin dual-inline IC
    int n = (type == "ic74138" || type == "ic74151" || type == "ic74161" ||
             type == "ic74283" || type == "ic74573" || type == "ic74595") ? 16 : 14;
    std::vector<std::string> p;
    for (int i = 0; i < n; ++i) p.push_back("P" + std::to_string(i + 1));
    return p;
  }
  return {"1", "2"};
}

double Component::resistance() const {
  auto n = [&](const char* k, double d) {
    auto it = num.find(k); return it == num.end() ? d : it->second;
  };
  if (type == "ldr") return std::max(100.0, 100000.0 * (1000.0 / std::max(10.0, n("light", 1000))));
  if (type == "ntc") return std::max(100.0, 10000.0 * std::exp(-0.04 * (n("tempC", 25) - 25)));
  if (type == "ptc") return std::max(100.0, 1000.0 * (1 + 0.06 * std::max(0.0, n("tempC", 25) - 25)));
  if (type == "humid") return std::max(1000.0, 200000.0 / std::max(1.0, n("humidity", 50)));
  return std::max(0.01, n("resistance", 100.0));
}

std::pair<double, double> Component::pinPos(int idx) const {
  if (type == "power" || type == "gnd" || type == "resistor" || type == "lamp" ||
      type == "diode" || type == "led" || type == "cap" || type == "inductor" ||
      type == "switch" || type == "buzzer" || type == "motor" || type == "fuse" ||
      type == "pot" || type == "solar" || type == "ammeter" || type == "voltmeter") {
    return {x + (idx == 0 ? -40.0 : 40.0), y};
  }
  int n = std::max(1, static_cast<int>(pins.size()));
  if (n == 1) return {x, y};
  return {x, y - 20.0 + 40.0 * idx / (n - 1)};
}

double Wire::length() const {
  auto a = c1->pinPos(p1), b = c2->pinPos(p2);
  return std::hypot(b.first - a.first, b.second - a.second);
}

double Wire::getInductance() {
  if (inductanceOverride >= 0) return inductanceOverride;
  if (inductance < 0) {
    inductance = std::max(kWireIndMin, std::min(kWireIndMax, length() * kWireIndPerPx));
  }
  return inductance;
}

Circuit::Circuit(PluginManager* pm) : plugins(pm) {}

Component* Circuit::add(const std::string& type, double x, double y, const std::string& label,
                        std::map<std::string, double> nums,
                        std::map<std::string, std::string> strs) {
  auto c = std::make_unique<Component>();
  c->uid = nextUid_++;
  c->type = type; c->x = x; c->y = y; c->label = label;
  c->num = std::move(nums); c->str = std::move(strs);
  c->pins = pinNames(type);
  c->pinVolt.assign(std::max<size_t>(1, c->pins.size()), 0.0);
  auto nit = c->num.find("closed");
  if (nit != c->num.end()) c->closed = nit->second != 0;
  auto cit = c->num.find("clockPeriod");
  if (cit != c->num.end()) c->clockPeriod = cit->second;
  auto rit = c->num.find("randomPeriod");
  if (rit != c->num.end()) c->randomPeriod = rit->second;
  auto iit = c->num.find("integratorRate");
  if (iit != c->num.end()) c->integratorRate = iit->second;
  auto pit = c->num.find("mcuPwmPeriod");
  if (pit != c->num.end()) c->mcuPwmPeriod = pit->second;
  Component* raw = c.get();
  components.push_back(std::move(c));
  return raw;
}

Wire* Circuit::connect(Component* a, int pa, Component* b, int pb) {
  if (!a || !b || pa < 0 || pa >= static_cast<int>(a->pins.size()) || pb < 0 ||
      pb >= static_cast<int>(b->pins.size()))
    return nullptr;
  auto w = std::make_unique<Wire>();
  w->c1 = a; w->p1 = pa; w->c2 = b; w->p2 = pb;
  Wire* raw = w.get();
  wires.push_back(std::move(w));
  return raw;
}

void Circuit::clear() {
  components.clear();
  wires.clear();
  simTime = 0.0;
}

int Circuit::pinHigh(const Component& c, int idx) const {
  return idx >= 0 && idx < static_cast<int>(c.pinVolt.size()) && c.pinVolt[idx] > kDigitalThreshold;
}

int Circuit::getNode(Component* c, int pin, std::map<std::pair<int, int>, int>& nodes) const {
  if ((c->type == "power" || c->type == "hvpower") && pin == 1) return 0;
  if (c->type == "gnd" && pin == 0) return 0;
  auto key = std::make_pair(c->uid, pin);
  auto it = nodes.find(key);
  if (it != nodes.end()) return it->second;
  int id = static_cast<int>(nodes.size()) + 1;
  nodes[key] = id;
  return id;
}

static std::vector<double> solveLinear(std::vector<std::vector<double>> A, std::vector<double> b) {
  int n = static_cast<int>(b.size());
  for (int col = 0; col < n; ++col) {
    int pivot = col;
    double best = std::abs(A[col][col]);
    for (int r = col + 1; r < n; ++r) {
      if (std::abs(A[r][col]) > best) { best = std::abs(A[r][col]); pivot = r; }
    }
    if (pivot != col) { std::swap(A[pivot], A[col]); std::swap(b[pivot], b[col]); }
    double pv = A[col][col];
    if (std::abs(pv) < 1e-15) pv = A[col][col] = 1e-15;
    for (int r = col + 1; r < n; ++r) {
      double f = A[r][col] / pv;
      if (std::abs(f) < 1e-18) continue;
      A[r][col] = 0;
      for (int c = col + 1; c < n; ++c) A[r][c] -= f * A[col][c];
      b[r] -= f * b[col];
    }
  }
  std::vector<double> x(n, 0.0);
  for (int i = n - 1; i >= 0; --i) {
    double s = b[i];
    for (int j = i + 1; j < n; ++j) s -= A[i][j] * x[j];
    x[i] = s / (std::abs(A[i][i]) > 1e-15 ? A[i][i] : 1e-15);
  }
  return x;
}

static bool isGateType(const std::string& t) {
  return t == "and" || t == "or" || t == "not" || t == "xor" || t == "nand" ||
         t == "nor" || t == "xnor" || t == "buf";
}

void Circuit::solve() {
  std::map<std::pair<int, int>, int> nodes;
  for (auto& cp : components) {
    for (int i = 0; i < static_cast<int>(cp->pins.size()); ++i) getNode(cp.get(), i, nodes);
  }
  int n = static_cast<int>(nodes.size());
  if (n == 0) return;
  std::vector<std::vector<double>> A(n, std::vector<double>(n, 0.0));
  std::vector<double> rhs(n, 0.0);
  auto addCond = [&](int a, int b, double g) {
    if (a == b || !std::isfinite(g) || g <= 0) return;
    if (a > 0) A[a - 1][a - 1] += g;
    if (b > 0) A[b - 1][b - 1] += g;
    if (a > 0 && b > 0) { A[a - 1][b - 1] -= g; A[b - 1][a - 1] -= g; }
  };
  auto addInj = [&](int a, int b, double i) {
    if (!std::isfinite(i)) return;
    if (a > 0) rhs[a - 1] += i;
    if (b > 0) rhs[b - 1] -= i;
  };
  auto thevenin = [&](int node, double vth, double r) {
    double g = 1.0 / r; addCond(node, 0, g); addInj(node, 0, g * vth);
  };
  auto theveninBetween = [&](int a, int b, double vth, double r) {
    double g = 1.0 / r; addCond(a, b, g); addInj(a, b, g * vth);
  };
  for (int i = 0; i < n; ++i) A[i][i] += kGLeak;

  for (auto& cp : components) {
    Component* c = cp.get();
    const std::string& t = c->type;
    auto N = [&](int pin) { return getNode(c, pin, nodes); };
    auto opt = [&](const char* k, double d) {
      auto it = c->num.find(k); return it == c->num.end() ? d : it->second;
    };
    if (t == "power" || t == "hvpower") {
      int pn = N(0);
      addCond(pn, 0, 1 / kRPowerInt);
      addInj(pn, 0, opt("volt", 5.0) / kRPowerInt);
    } else if (t == "gnd" || t == "magnet" || t == "pcb" || t == "junction") {
    } else if (t == "switch" || t == "pushbutton" || t == "thermostat" ||
               t == "hvbreaker" || t == "hvisolator") {
      addCond(N(0), N(1), 1 / (c->closed ? kRSwitchOn : kRSwitchOff));
    } else if (t == "reed") {
      addCond(N(0), N(1), 1 / (c->closed ? kRSwitchOn : kRSwitchOff));
    } else if (t == "spdt") {
      int sel = opt("throwPos", 0) == 0 ? 1 : 2;
      addCond(N(0), N(sel), 1 / kRSwitchOn);
    } else if (t == "resistor" || t == "pot" || t == "ldr" || t == "ntc" ||
               t == "ptc" || t == "humid") {
      addCond(N(0), N(1), 1 / c->resistance());
    } else if (t == "cap") {
      double g = c->capG > 0 ? c->capG : opt("capacitance", 0.001) / kDefaultTransientDt;
      addCond(N(0), N(1), std::max(g, 1e-12));
      if (c->capIeq) addInj(N(1), N(0), c->capIeq);
    } else if (t == "inductor") {
      double g = c->indG > 0 ? c->indG : 1.0 / (kRInductor + opt("inductance", 2.0) / kDefaultTransientDt);
      addCond(N(0), N(1), std::max(g, 1e-12));
      if (c->indIeq) addInj(N(1), N(0), c->indIeq);
    } else if (t == "fuse") {
      addCond(N(0), N(1), 1 / kRFuse);
    } else if (t == "lamp") {
      addCond(N(0), N(1), 1 / kRLamp);
    } else if (t == "motor") {
      addCond(N(0), N(1), 1 / kRMotor);
    } else if (t == "buzzer") {
      addCond(N(0), N(1), 1 / kRBuzzer);
    } else if (t == "ammeter") {
      addCond(N(0), N(1), 1 / kRAmmeter);
    } else if (t == "voltmeter") {
      addCond(N(0), N(1), 1 / kRVoltmeter);
    } else if (t == "solar") {
      double v = std::max(0.0, 5.0 * std::min(1.0, opt("light", 1000) / 1000.0));
      theveninBetween(N(0), N(1), v, kRSolar);
    } else if (t == "tesla") {
      addCond(N(0), N(1), 1 / kRTesla);
    } else if (t == "electromagnet") {
      addCond(N(0), N(1), 1 / kRElectromagnet);
    } else if (t == "factoryfan" || t == "waterpump" || t == "conveyor" || t == "welder") {
      addCond(N(0), N(1), 1 / kRFactory);
    } else if (t == "inductionmotor") {
      for (int p = 0; p < 3; ++p) addCond(N(p), N(3), 1 / kRInductionWinding);
    } else if (t == "relay" || t == "contactor") {
      addCond(N(0), N(1), 1 / (t == "contactor" ? kRContactorCoil : kRRelayCoil));
      addCond(N(2), N(3), 1 / (c->relayOn ? kRSwitchOn : kRSwitchOff));
    } else if (t == "txantenna") {
      addCond(N(0), N(1), 1e-6);
    } else if (t == "rxantenna") {
      addCond(N(0), N(1), 1e-6);
    } else if (t == "wifimodule" || t == "btmodule") {
      addCond(N(0), N(1), 1 / 2200.0);
      addCond(N(2), N(1), 1e-6);
      addCond(N(3), N(1), 1e-6);
    } else if (t == "diode" || t == "schottky") {
      int a = N(0), k = N(1);
      double vf = t == "schottky" ? kSchottkyVF : kDiodeVF;
      if (c->diodeOn) { double g = 1 / kDiodeRon; addCond(a, k, g); addInj(a, k, g * vf); }
      else addCond(a, k, 1 / kDiodeRoff);
    } else if (t == "zener") {
      int a = N(0), k = N(1);
      if (c->zenerMode == 1) { double g = 1 / kDiodeRon; addCond(a, k, g); addInj(a, k, g * kDiodeVF); }
      else if (c->zenerMode == 2) { double g = 1 / kZenerRon; addCond(a, k, g); addInj(k, a, g * kZenerVz); }
      else addCond(a, k, 1 / kDiodeRoff);
    } else if (t == "led") {
      int a = N(0), k = N(1);
      if (c->ledOn) { double g = 1 / kLedRon; addCond(a, k, g); addInj(a, k, g * kLedVF); }
      else addCond(a, k, 1 / kLedRoff);
    } else if (t == "npn" || t == "pnp") {
      int b = N(0), col = N(1), e = N(2);
      addCond(b, e, 1 / kRPulldown);
      addCond(col, e, 1 / ((c->npnOn || c->pnpOn) ? kNpnRon : kNpnRoff));
    } else if (t == "nmos") {
      int g = N(0), d = N(1), s = N(2);
      addCond(g, s, 1 / kRPulldown);
      addCond(d, s, 1 / (c->mosOn ? kMosRon : kMosRoff));
    } else if (t == "scr") {
      int a = N(0), k = N(1), g = N(2);
      addCond(g, k, 1 / kRPulldown);
      addCond(a, k, 1 / (c->scrOn ? kScrRon : kScrRoff));
    } else if (t == "opto") {
      int a = N(0), k = N(1), col = N(2), em = N(3);
      if (c->optoDiodeOn) { double g = 1 / kOptoLedRon; addCond(a, k, g); addInj(a, k, g * kOptoLedVF); }
      else addCond(a, k, 1 / kOptoLedRoff);
      addCond(col, em, 1 / (c->optoOn ? kOptoOutRon : kOptoOutRoff));
    } else if (t == "vtube") {
      addCond(N(0), N(2), 1 / kRPulldown);
      addCond(N(1), N(2), 1 / 1e7);
    } else if (t == "servo") {
      int vp = N(0), gnd = N(1), sig = N(2);
      addCond(sig, gnd, 1 / kRPulldown);
      addCond(vp, gnd, 1 / (c->servoOn ? kRServoOn : kRServoOff));
    } else if (t == "reg7805") {
      int vin = N(0), gnd = N(1), vout = N(2);
      addCond(vin, gnd, 1 / kRPulldown);
      addCond(gnd, 0, 1 / kRPulldown);
      theveninBetween(vout, gnd, c->regOn ? kRegOutV : 0.0, c->regOn ? 0.5 : 1e6);
    } else if (isGateType(t) || t == "cmp") {
      for (int i = 0; i < static_cast<int>(c->pins.size()); ++i) {
        const std::string& pn = c->pins[i];
        bool input = false;
        if (t == "cmp") input = pn == "+" || pn == "-";
        else if (t == "not" || t == "buf") input = pn == "A";
        else input = pn == "A" || pn == "B";
        if (input) addCond(N(i), 0, 1 / kRPulldown);
        else thevenin(N(i), c->logicOut ? kDigitalVH : 0.0, kLogicRout);
      }
    } else if (t == "dff" || t == "jkff") {
      for (int i = 0; i < static_cast<int>(c->pins.size()); ++i) {
        const std::string& pn = c->pins[i];
        if (pn == "Q" || pn == "Qn") {
          double v = (pn == "Q" ? c->Q : c->Qn) ? kDigitalVH : 0.0;
          thevenin(N(i), v, kLogicRout);
        } else addCond(N(i), 0, 1 / kRPulldown);
      }
    } else if (t == "mcu") {
      for (int i = 0; i < 8; ++i) {
        std::string mode = i < static_cast<int>(c->mcuModes.size()) ? c->mcuModes[i] : "INPUT";
        if (mode == "OUTPUT") {
          double vout;
          if (i < static_cast<int>(c->mcuPwm.size()) && c->mcuPwm[i] >= 0)
            vout = pwmHigh(*c, i) ? kDigitalVH : 0.0;
          else vout = (i < static_cast<int>(c->mcuOut.size()) && c->mcuOut[i]) ? kDigitalVH : 0.0;
          thevenin(N(i), vout, kLogicRout);
        } else if (mode == "INPUT_PULLUP") {
          thevenin(N(i), kDigitalVH, 30000.0);
        } else addCond(N(i), 0, 1 / kRPulldown);
      }
    } else if (t == "seg7") {
      for (int i = 0; i < static_cast<int>(c->pins.size()); ++i) addCond(N(i), 0, 1 / kRPulldown);
    } else if (t == "clock") {
      thevenin(N(0), c->clockState ? kDigitalVH : 0.0, kLogicRout);
    } else if (t == "random") {
      thevenin(N(0), c->randomState ? kDigitalVH : 0.0, kLogicRout);
    } else if (t == "integrator") {
      addCond(N(0), N(1), 1e-6);
      theveninBetween(N(2), N(1), std::max(0.0, std::min(kDigitalVH, c->integratorOut)), kLogicRout);
    } else if (t == "ledmatrix") {
      for (int i = 0; i < static_cast<int>(c->pins.size()); ++i) addCond(N(i), 0, 1 / kRPulldown);
    } else if (t.find("ic74") == 0) {
      for (int i = 0; i < static_cast<int>(c->pins.size()); ++i) {
        if (i == static_cast<int>(c->pins.size()) - 1 || i == 0)
          thevenin(N(i), 0.0, kLogicRout);
        else addCond(N(i), 0, 1 / kRPulldown);
      }
    } else if (c->pins.size() >= 2) {
      addCond(N(0), N(1), 1 / 1000.0);
    }
  }
  for (auto& wp : wires) {
    Wire* w = wp.get();
    int a = getNode(w->c1, w->p1, nodes), b = getNode(w->c2, w->p2, nodes);
    double r = kRWire * (1 + 0.00393 * (tempC - 25));
    double g = w->indG > 0 ? w->indG : 1 / r;
    addCond(a, b, std::max(g, 1e-12));
    if (w->indIeq) addInj(b, a, w->indIeq);
  }
  auto sol = solveLinear(A, rhs);
  std::vector<double> nodeV(n + 1, 0.0);
  for (int i = 1; i <= n; ++i) nodeV[i] = sol[i - 1];
  for (auto& cp : components) {
    Component* c = cp.get();
    for (int i = 0; i < static_cast<int>(c->pins.size()); ++i)
      c->pinVolt[i] = nodeV[getNode(c, i, nodes)];
  }
  for (auto& cp : components) {
    Component* c = cp.get();
    const std::string& t = c->type;
    double dv = (c->pinVolt.size() > 0 ? c->pinVolt[0] : 0) -
                (c->pinVolt.size() > 1 ? c->pinVolt[1] : 0);
    auto opt = [&](const char* k, double d) {
      auto it = c->num.find(k); return it == c->num.end() ? d : it->second;
    };
    if (t == "resistor" || t == "pot" || t == "ldr" || t == "ntc" || t == "ptc" || t == "humid")
      c->current = dv / c->resistance();
    else if (t == "lamp") { c->current = dv / kRLamp; c->lampVoltage = std::abs(dv); }
    else if (t == "motor") { c->current = dv / kRMotor; c->motorOn = std::abs(dv) > 1.0; }
    else if (t == "buzzer") { c->current = dv / kRBuzzer; c->buzzerOn = std::abs(dv) > kBuzzerOnV; }
    else if (t == "led") c->current = c->ledOn ? std::max(0.0, (dv - kLedVF) / kLedRon) : 0.0;
    else if (t == "diode") c->current = c->diodeOn ? std::max(0.0, (dv - kDiodeVF) / kDiodeRon) : 0.0;
    else if (t == "schottky") c->current = c->diodeOn ? std::max(0.0, (dv - kSchottkyVF) / kDiodeRon) : 0.0;
    else if (t == "zener") {
      if (c->zenerMode == 1) c->current = std::max(0.0, (dv - kDiodeVF) / kDiodeRon);
      else if (c->zenerMode == 2) c->current = std::max(0.0, (-dv - kZenerVz) / kZenerRon);
      else c->current = 0.0;
    } else if (t == "npn") c->current = c->npnOn ? std::max(0.0, (c->pinVolt[1] - c->pinVolt[2]) / kNpnRon) : 0.0;
    else if (t == "pnp") c->current = c->pnpOn ? std::max(0.0, (c->pinVolt[2] - c->pinVolt[1]) / kPnpRon) : 0.0;
    else if (t == "nmos") c->current = c->mosOn ? std::max(0.0, (c->pinVolt[1] - c->pinVolt[2]) / kMosRon) : 0.0;
    else if (t == "relay" || t == "contactor") c->current = (c->pinVolt[0] - c->pinVolt[1]) / kRRelayCoil;
    else if (t == "opto") {
      c->inputCurrent = c->optoDiodeOn ? std::max(0.0, (dv - kOptoLedVF) / kOptoLedRon) : 0.0;
      double odv = c->pinVolt[2] - c->pinVolt[3];
      c->current = c->optoOn ? std::max(0.0, odv / kOptoOutRon) : 0.0;
    } else if (t == "servo") c->current = c->servoOn ? std::max(0.0, dv / kRServoOn) : 0.0;
    else if (t == "scr") c->current = c->scrOn ? std::max(0.0, dv / kScrRon) : 0.0;
    else if (t == "cap") {
      double g = c->capG > 0 ? c->capG : opt("capacitance", 0.001) / kDefaultTransientDt;
      c->current = g * dv + c->capIeq;
      c->num["capVoltage"] = dv;
    } else if (t == "inductor") {
      double g = c->indG > 0 ? c->indG : 1 / (kRInductor + opt("inductance", 2.0) / kDefaultTransientDt);
      c->current = g * dv + c->indIeq;
      c->indCurrent = c->current;
    } else if (t == "ammeter") c->current = dv / kRAmmeter;
    else if (t == "fuse") c->current = dv / kRFuse;
    else if (t == "solar") {
      double v = std::max(0.0, 5.0 * std::min(1.0, opt("light", 1000) / 1000.0));
      c->current = (v - dv) / kRSolar;
    } else if (t == "factoryfan" || t == "waterpump" || t == "conveyor" || t == "welder") {
      c->current = dv / kRFactory;
    } else if (t == "tesla") { c->current = dv / kRTesla; }
    else if (t == "electromagnet") { c->current = dv / kRElectromagnet; }
    else if (t == "inductionmotor") {
      double vn = c->pinVolt[3];
      double sum = 0;
      for (int i = 0; i < 3; ++i) sum += std::abs(c->pinVolt[i] - vn);
      c->current = sum / (3 * kRInductionWinding);
    } else if (t == "integrator") {
      double out = std::max(0.0, std::min(kDigitalVH, c->integratorOut));
      c->current = (out - (c->pinVolt[2] - c->pinVolt[1])) / kLogicRout;
    } else {
      c->current = 0.0;
    }
  }
  for (auto& wp : wires) {
    Wire* w = wp.get();
    int a = getNode(w->c1, w->p1, nodes), b = getNode(w->c2, w->p2, nodes);
    double r = kRWire * (1 + 0.00393 * (tempC - 25));
    double g = w->indG > 0 ? w->indG : 1 / r;
    w->current = g * (nodeV[a] - nodeV[b]) + w->indIeq;
    w->voltage = (nodeV[a] + nodeV[b]) * 0.5;
    w->powered = std::abs(w->current) > 0.0005;
  }
}

double Circuit::pwmHigh(const Component& c, int pin) const {
  if (pin < 0 || pin >= static_cast<int>(c.mcuPwm.size())) return 0.0;
  int duty = c.mcuPwm[pin];
  if (duty < 0 || duty == 0) return 0.0;
  if (duty >= 255) return 1.0;
  double period = std::max(0.0005, c.mcuPwmPeriod);
  double phase = std::fmod(simTime, period);
  if (phase < 0) phase += period;
  return phase < (duty / 255.0) * period ? 1.0 : 0.0;
}

bool Circuit::mcuPwmActive() const {
  for (const auto& cp : components) {
    const Component& c = *cp;
    if (c.type != "mcu") continue;
    for (int i = 0; i < 8; ++i) {
      if (i < static_cast<int>(c.mcuModes.size()) && c.mcuModes[i] == "OUTPUT" &&
          i < static_cast<int>(c.mcuPwm.size()) && c.mcuPwm[i] > 0 && c.mcuPwm[i] < 255)
        return true;
    }
  }
  return false;
}

bool Circuit::ledMatrixPixel(const Component& c, int row, int col) const {
  return pinHigh(c, row) && !pinHigh(c, 8 + col);
}

void Circuit::prepareDynamic(double dt) {
  for (auto& cp : components) {
    Component* c = cp.get();
    auto opt = [&](const char* k, double d) {
      auto it = c->num.find(k); return it == c->num.end() ? d : it->second;
    };
    if (c->type == "inductor") {
      double L = std::max(1e-5, opt("inductance", 2.0));
      double g = 1.0 / (kRInductor + L / dt);
      c->indG = g;
      c->indIeq = g * (L / dt) * c->indCurrent;
    } else if (c->type == "cap") {
      double C = std::max(1e-9, opt("capacitance", 0.001));
      double g = C / dt;
      c->capG = g;
      c->capIeq = -g * opt("capVoltage", 0.0);
    }
  }
  for (auto& wp : wires) {
    Wire* w = wp.get();
    double L = w->getInductance();
    double r = kRWire * (1 + 0.00393 * (tempC - 25));
    double denom = r + L / dt;
    double g = denom > 1e-12 ? 1.0 / denom : 1e12;
    w->indG = g;
    w->indIeq = g * (L / dt) * w->current;
  }
}

static std::string extractBody(const std::string& code, const std::string& name) {
  std::regex re("void\\s+" + name + "\\s*\\([^)]*\\)\\s*\\{");
  std::smatch m;
  if (!std::regex_search(code, m, re)) return "";
  size_t start = static_cast<size_t>(m.position() + m.length() - 1);
  int depth = 0;
  for (size_t i = start; i < code.size(); ++i) {
    if (code[i] == '{') ++depth;
    else if (code[i] == '}') {
      --depth;
      if (depth == 0) return code.substr(start + 1, i - start - 1);
    }
  }
  return "";
}

static std::string trimStr(const std::string& s) {
  size_t a = 0, b = s.size();
  while (a < b && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
  while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
  return s.substr(a, b - a);
}

class MiniArduino {
 public:
  MiniArduino(const std::string& code, Component& c) : c_(c) {
    std::string clean = std::regex_replace(code, std::regex("//.*"), "");
    clean = std::regex_replace(clean, std::regex("/\\*[^*]*\\*+([^/*][^*]*\\*+)*/"), "");
    setup_ = extractBody(clean, "setup");
    loop_ = extractBody(clean, "loop");
  }

  void compile() {
    c_.mcuTape.clear();
    budget_ = 20000;
    if (!setup_.empty()) execBlock(setup_);
    size_t loopStart = c_.mcuTape.size();
    if (!loop_.empty()) execBlock(loop_);
    c_.mcuTape.push_back({"loop", static_cast<double>(loopStart)});
    c_.mcuIndex = 0;
    c_.mcuNextRun = 0;
  }

 private:
  Component& c_;
  std::string setup_, loop_;
  std::map<std::string, double> vars_;
  int budget_ = 20000;

  double evalExpr(const std::string& s, size_t& pos) {
    auto skip = [&] { while (pos < s.size() && std::isspace(static_cast<unsigned char>(s[pos]))) ++pos; };
    auto parseExpr = [&](auto&& self, size_t& p) -> double {
      double v = self(self, p);
      return v;
    };
    (void)parseExpr;
    // recursive descent implemented with local helper functions below
    std::function<double()> parseAdd, parseMul, parseUnary, parseAtom;
    parseAtom = [&]() -> double {
      skip();
      if (pos >= s.size()) return 0.0;
      char ch = s[pos];
      if (ch == '(') {
        ++pos;
        double v = parseAdd();
        skip();
        if (pos < s.size() && s[pos] == ')') ++pos;
        return v;
      }
      if (ch == '-') { ++pos; return -parseUnary(); }
      if (ch == '+') { ++pos; return parseUnary(); }
      if (std::isdigit(static_cast<unsigned char>(ch)) || ch == '.') {
        size_t start = pos;
        while (pos < s.size() && (std::isdigit(static_cast<unsigned char>(s[pos])) || s[pos] == '.')) ++pos;
        try { return std::stod(s.substr(start, pos - start)); } catch (...) { return 0.0; }
      }
      if (std::isalpha(static_cast<unsigned char>(ch)) || ch == '_') {
        size_t start = pos;
        while (pos < s.size() && (std::isalnum(static_cast<unsigned char>(s[pos])) || s[pos] == '_')) ++pos;
        std::string name = s.substr(start, pos - start);
        if (name == "HIGH" || name == "OUTPUT" || name == "true") return 1.0;
        if (name == "LOW" || name == "INPUT" || name == "false") return 0.0;
        auto it = vars_.find(name);
        return it == vars_.end() ? 0.0 : it->second;
      }
      ++pos;
      return 0.0;
    };
    parseUnary = [&]() -> double {
      skip();
      if (pos < s.size() && s[pos] == '-') { ++pos; return -parseUnary(); }
      if (pos < s.size() && s[pos] == '+') { ++pos; return parseUnary(); }
      return parseAtom();
    };
    parseMul = [&]() -> double {
      double v = parseUnary();
      while (true) {
        skip();
        if (pos >= s.size()) break;
        char op = s[pos];
        if (op != '*' && op != '/' && op != '%') break;
        ++pos;
        double r = parseUnary();
        if (op == '*') v *= r;
        else if (op == '/') v /= (std::abs(r) < 1e-12 ? 1.0 : r);
        else v = std::fmod(v, std::abs(r) < 1e-12 ? 1.0 : r);
      }
      return v;
    };
    parseAdd = [&]() -> double {
      double v = parseMul();
      while (true) {
        skip();
        if (pos >= s.size()) break;
        char op = s[pos];
        if (op != '+' && op != '-') break;
        ++pos;
        double r = parseMul();
        v += (op == '+') ? r : -r;
      }
      return v;
    };
    return parseAdd();
  }

  double eval(const std::string& expr) {
    size_t pos = 0;
    return evalExpr(expr, pos);
  }

  std::string findCallArgs(const std::string& stmt, std::string& name) {
    size_t lp = stmt.find('(');
    if (lp == std::string::npos) return "";
    size_t rp = stmt.rfind(')');
    if (rp == std::string::npos || rp < lp) return "";
    name = trimStr(stmt.substr(0, lp));
    return stmt.substr(lp + 1, rp - lp - 1);
  }

  void execCall(const std::string& stmt) {
    std::string fn;
    std::string args = findCallArgs(stmt, fn);
    std::vector<std::string> parts;
    size_t start = 0;
    for (size_t i = 0; i <= args.size(); ++i) {
      if (i == args.size() || args[i] == ',') {
        parts.push_back(trimStr(args.substr(start, i - start)));
        start = i + 1;
      }
    }
    auto val = [&](size_t i, double def) { return i < parts.size() ? eval(parts[i]) : def; };
    int pin = static_cast<int>(val(0, 0));
    double v = val(1, 0);
    if (fn == "pinMode") c_.mcuTape.push_back({"pinMode:" + std::to_string(pin), v});
    else if (fn == "digitalWrite") c_.mcuTape.push_back({"digitalWrite:" + std::to_string(pin), v});
    else if (fn == "analogWrite") c_.mcuTape.push_back({"analogWrite:" + std::to_string(pin), std::max(0.0, std::min(255.0, v))});
    else if (fn == "delay" || fn == "delayMicroseconds") c_.mcuTape.push_back({"delay", v});
    --budget_;
  }

  void execBlock(const std::string& body) {
    size_t i = 0, n = body.size();
    while (i < n && budget_ > 0) {
      while (i < n && std::isspace(static_cast<unsigned char>(body[i]))) ++i;
      if (i >= n) break;
      // for loop
      if (body.compare(i, 3, "for") == 0 && (i + 3 >= n || !std::isalnum(static_cast<unsigned char>(body[i + 3])))) {
        size_t lp = body.find('(', i);
        size_t rp = lp == std::string::npos ? std::string::npos : body.find(')', lp);
        if (lp == std::string::npos || rp == std::string::npos) { ++i; continue; }
        std::string header = body.substr(lp + 1, rp - lp - 1);
        std::vector<std::string> hs;
        size_t s = 0;
        for (size_t k = 0; k <= header.size(); ++k) {
          if (k == header.size() || header[k] == ';') {
            hs.push_back(trimStr(header.substr(s, k - s))); s = k + 1;
          }
        }
        size_t j = rp + 1;
        while (j < n && std::isspace(static_cast<unsigned char>(body[j]))) ++j;
        std::string inner;
        if (j < n && body[j] == '{') {
          int depth = 0; size_t k = j;
          for (; k < n; ++k) {
            if (body[k] == '{') ++depth;
            else if (body[k] == '}') { --depth; if (depth == 0) break; }
          }
          inner = body.substr(j + 1, k > j ? k - j - 1 : 0);
          i = k + 1;
        } else {
          size_t k = body.find(';', j);
          if (k == std::string::npos) k = n;
          inner = body.substr(j, k - j + 1);
          i = k + 1;
        }
        if (hs.size() < 3) continue;
        std::string init = std::regex_replace(hs[0], std::regex("^(int|long|byte|float)\\s+"), "");
        size_t eq = init.find('=');
        std::string var = trimStr(eq == std::string::npos ? init : init.substr(0, eq));
        if (eq != std::string::npos) vars_[var] = eval(init.substr(eq + 1));
        std::string cond = hs[1], step = hs[2];
        std::regex stepRe("([A-Za-z_]\\w*)\\s*(\\+=|-=|\\*=|/=|=)\\s*(.+)");
        std::smatch sm;
        if (!std::regex_match(step, sm, stepRe)) continue;
        std::string sv = sm[1].str(), sop = sm[2].str();
        double sval = eval(sm[3].str());
        std::regex condRe("(.+?)\\s*(<=|>=|==|!=|<|>)\\s*(.+)");
        int guard = 0;
        while (guard++ < 2000 && budget_ > 0) {
          std::smatch cm;
          if (!std::regex_match(cond, cm, condRe)) break;
          double lhs = eval(cm[1].str()), rhs = eval(cm[3].str());
          std::string op = cm[2].str();
          bool ok = op == "<=" ? lhs <= rhs : op == ">=" ? lhs >= rhs : op == "<" ? lhs < rhs :
                    op == ">" ? lhs > rhs : op == "==" ? std::abs(lhs - rhs) < 1e-9 : std::abs(lhs - rhs) > 1e-9;
          if (!ok) break;
          execBlock(inner);
          double cur = vars_[sv];
          if (sop == "+=") cur += sval; else if (sop == "-=") cur -= sval;
          else if (sop == "*=") cur *= sval; else if (sop == "/=") cur /= (std::abs(sval) < 1e-12 ? 1 : sval);
          else cur = sval;
          vars_[sv] = cur;
        }
        continue;
      }
      if (body[i] == '{') {
        int depth = 0; size_t k = i;
        for (; k < n; ++k) {
          if (body[k] == '{') ++depth;
          else if (body[k] == '}') { --depth; if (depth == 0) break; }
        }
        execBlock(body.substr(i + 1, k > i ? k - i - 1 : 0));
        i = k + 1;
        continue;
      }
      size_t semi = body.find(';', i);
      if (semi == std::string::npos) break;
      std::string stmt = trimStr(body.substr(i, semi - i));
      i = semi + 1;
      if (stmt.empty()) continue;
      if (stmt.find('(') != std::string::npos) {
        execCall(stmt);
      } else {
        size_t eq = stmt.find('=');
        if (eq != std::string::npos) {
          std::string name = trimStr(stmt.substr(0, eq));
          size_t sp = name.find_last_of(" \t");
          if (sp != std::string::npos) name = name.substr(sp + 1);
          vars_[name] = eval(stmt.substr(eq + 1));
        }
      }
    }
  }
};

static void compileSimpleArduino(const std::string& code, Component& c) {
  MiniArduino interp(code, c);
  interp.compile();
}

void Circuit::updateMcus(double dt) {
  (void)dt;
  for (auto& cp : components) {
    Component* c = cp.get();
    if (c->type != "mcu") continue;
    if (c->mcuTape.empty()) {
      auto it = c->str.find("code");
      compileSimpleArduino(it != c->str.end() ? it->second : "", *c);
    }
    int guard = 0;
    while (guard++ < 64 && c->mcuNextRun <= simTime + 1e-12 && !c->mcuTape.empty()) {
      if (c->mcuIndex >= c->mcuTape.size()) c->mcuIndex = 0;
      auto ent = c->mcuTape[c->mcuIndex++];
      if (ent.first == "loop") {
        c->mcuIndex = static_cast<size_t>(std::max(0.0, ent.second));
        if (c->mcuIndex >= c->mcuTape.size()) c->mcuIndex = 0;
        continue;
      }
      if (ent.first == "delay") { c->mcuNextRun = simTime + std::max(0.0, ent.second) / 1000.0; break; }
      size_t colon = ent.first.find(':');
      std::string fn = ent.first.substr(0, colon);
      int pin = colon == std::string::npos ? 0 : std::stoi(ent.first.substr(colon + 1));
      if (pin < 0 || pin >= 8) continue;
      if (fn == "pinMode") {
        c->mcuModes[pin] = ent.second >= 0.5 ? "OUTPUT" : "INPUT";
      } else if (fn == "digitalWrite") {
        c->mcuPwm[pin] = -1;
        c->mcuOut[pin] = ent.second >= 0.5 ? 1 : 0;
      } else if (fn == "analogWrite") {
        c->mcuModes[pin] = "OUTPUT";
        c->mcuPwm[pin] = static_cast<int>(ent.second);
        c->mcuOut[pin] = ent.second >= 128 ? 1 : 0;
      }
    }
  }
}

void Circuit::updateTimed(double dt) {
  double now = simTime * 1000.0;
  static std::mt19937 rng{12345};
  std::uniform_real_distribution<double> dist(0.0, 100.0);
  for (auto& cp : components) {
    Component* c = cp.get();
    if (c->type == "clock") {
      if (c->nextToggle <= 0) c->nextToggle = now + c->clockPeriod;
      while (now >= c->nextToggle) { c->clockState ^= 1; c->nextToggle += std::max(10.0, c->clockPeriod); }
    } else if (c->type == "random") {
      if (c->nextToggle <= 0 || now >= c->nextToggle) {
        c->randomState = dist(rng) < 50.0 ? 1 : 0;
        c->nextToggle = now + std::max(50.0, c->randomPeriod);
      }
    } else if (c->type == "integrator") {
      double target = std::max(0.0, std::min(kDigitalVH, c->pinVolt[0] - c->pinVolt[1]));
      double rate = std::max(0.1, c->integratorRate);
      if (c->integratorOut < target) c->integratorOut = std::min(target, c->integratorOut + rate * dt);
      else if (c->integratorOut > target) c->integratorOut = std::max(target, c->integratorOut - rate * dt);
      c->integratorActive = std::abs(c->integratorOut - target) > 0.002;
    } else if (c->type == "servo") {
      double target = std::max(0.0, std::min(kDigitalVH, c->pinVolt[2] - c->pinVolt[1]));
      if (!c->servoSignalInit) { c->servoSignal = target; c->servoSignalInit = true; }
      else c->servoSignal += (target - c->servoSignal) * (1 - std::exp(-std::max(0.0, dt) / 0.02));
    }
  }
}

bool Circuit::updateStates() {
  bool changed = false;
  for (auto& cp : components) {
    Component* c = cp.get();
    const std::string& t = c->type;
    const auto& pv = c->pinVolt;
    auto opt = [&](const char* k, double d) {
      auto it = c->num.find(k); return it == c->num.end() ? d : it->second;
    };
    if (t == "diode" || t == "schottky") {
      double vf = t == "schottky" ? kSchottkyVF : kDiodeVF;
      double dv = pv[0] - pv[1];
      if (!c->diodeOn && dv > vf) { c->diodeOn = true; changed = true; }
      else if (c->diodeOn && dv < vf - 0.2) { c->diodeOn = false; changed = true; }
    } else if (t == "zener") {
      double dv = pv[0] - pv[1];
      int want = c->zenerMode;
      if (c->zenerMode == 0) {
        if (dv > kDiodeVF) want = 1;
        else if (-dv > kZenerVz) want = 2;
      } else if (c->zenerMode == 1) {
        if (dv < kDiodeVF - 0.2) want = (-dv > kZenerVz) ? 2 : 0;
      } else if (-dv < kZenerVz - 0.3) want = dv > kDiodeVF ? 1 : 0;
      if (want != c->zenerMode) { c->zenerMode = want; changed = true; }
    } else if (t == "led") {
      double dv = pv[0] - pv[1];
      if (!c->ledOn && dv > kLedVF) { c->ledOn = true; changed = true; }
      else if (c->ledOn && (dv < kLedVF - 0.1 || c->current < 0.0002)) { c->ledOn = false; changed = true; }
    } else if (t == "opto") {
      double din = pv[0] - pv[1];
      if (!c->optoDiodeOn && din > kOptoLedVF) { c->optoDiodeOn = true; changed = true; }
      else if (c->optoDiodeOn && (din < kOptoLedVF - 0.2 || c->inputCurrent < 0.0002)) { c->optoDiodeOn = false; changed = true; }
      bool want = c->optoDiodeOn && c->inputCurrent > kOptoTriggerI;
      if (want != c->optoOn) { c->optoOn = want; changed = true; }
    } else if (t == "npn") {
      bool want = (pv[0] - pv[2]) > 0.65;
      if (want != c->npnOn) { c->npnOn = want; changed = true; }
    } else if (t == "pnp") {
      bool want = (pv[2] - pv[0]) > 0.65;
      if (want != c->pnpOn) { c->pnpOn = want; changed = true; }
    } else if (t == "nmos") {
      bool want = (pv[0] - pv[2]) > kMosVth;
      if (want != c->mosOn) { c->mosOn = want; changed = true; }
    } else if (t == "relay" || t == "contactor") {
      double dv = std::abs(pv[0] - pv[1]);
      bool want = dv > (c->relayOn ? 1.6 : 2.5);
      if (want != c->relayOn) { c->relayOn = want; changed = true; }
    } else if (t == "reg7805") {
      bool want = (pv[0] - pv[1]) > 6.5;
      if (want != c->regOn) { c->regOn = want; changed = true; }
    } else if (t == "servo") {
      bool want = (pv[0] - pv[1]) > kServoVmin;
      if (want != c->servoOn) { c->servoOn = want; changed = true; }
      double sig = c->servoSignalInit ? c->servoSignal : (pv[2] - pv[1]);
      c->servoAngle = c->servoOn ? std::max(0.0, std::min(180.0, sig / kDigitalVH * 180.0)) : 0.0;
    } else if (t == "npn_dummy") {
    } else if (t == "thermostat") {
      bool want = opt("tempC", 25) >= 50.0;
      if (c->closed != want) { c->closed = want; changed = true; }
    } else if (t == "fuse") {
      if (std::abs(c->current) > opt("fuseRating", 0.15)) changed = true;
    } else if (t == "cmp") {
      int want = pv[0] > pv[1] + 0.01 ? 1 : 0;
      if (want != c->logicOut) { c->logicOut = want; changed = true; }
    } else if (isGateType(t)) {
      int a = pinHigh(*c, 0);
      int b = pv.size() > 1 ? pinHigh(*c, 1) : 0;
      int out = 0;
      if (t == "not") out = !a;
      else if (t == "buf") out = a;
      else if (t == "and") out = a && b;
      else if (t == "or") out = a || b;
      else if (t == "xor") out = a != b;
      else if (t == "nand") out = !(a && b);
      else if (t == "nor") out = !(a || b);
      else out = a == b;
      if (out != c->logicOut) { c->logicOut = out; changed = true; }
    } else if (t == "dff" || t == "jkff") {
      int oldQ = c->Q, oldQn = c->Qn;
      if (t == "dff") {
        int D = pinHigh(*c, 0), CLK = pinHigh(*c, 1), SET = pinHigh(*c, 2), RST = pinHigh(*c, 3);
        bool rising = c->clkPrev == 0 && CLK == 1;
        if (RST) { c->Q = 0; c->Qn = 1; }
        else if (SET) { c->Q = 1; c->Qn = 0; }
        else if (rising) { c->Q = D; c->Qn = 1 - D; }
        c->clkPrev = CLK;
      } else {
        int J = pinHigh(*c, 0), K = pinHigh(*c, 1), CLK = pinHigh(*c, 2);
        int SET = pinHigh(*c, 3), RST = pinHigh(*c, 4);
        bool rising = c->clkPrev == 0 && CLK == 1;
        if (RST) { c->Q = 0; c->Qn = 1; }
        else if (SET) { c->Q = 1; c->Qn = 0; }
        else if (rising) {
          if (J == 1 && K == 0) c->Q = 1;
          else if (J == 0 && K == 1) c->Q = 0;
          else if (J == 1 && K == 1) c->Q ^= 1;
          c->Qn = 1 - c->Q;
        }
        c->clkPrev = CLK;
      }
      if (c->Q != oldQ || c->Qn != oldQn) changed = true;
    } else if (t == "seg7") {
      int val = 0;
      for (int i = 0; i < 4 && i < static_cast<int>(pv.size()); ++i)
        if (pinHigh(*c, i)) val |= 1 << i;
      if (val != c->hexVal) { c->hexVal = val; changed = true; }
    }
  }
  return changed;
}

void Circuit::updateVisuals(double dt) {
  bool pwm = mcuPwmActive();
  if (!pwm) {
    for (auto& w : wires) { w->avgCurrent = w->current; w->visInit = false; }
    for (auto& c : components) {
      c->visInit = false;
      if (c->type == "buzzer") c->buzzerLevel = c->buzzerOn ? 1.0 : 0.0;
    }
    return;
  }
  auto alpha = [&](double tau) { return 1 - std::exp(-std::max(0.0001, dt) / tau); };
  for (auto& w : wires) {
    if (!w->visInit) { w->avgCurrent = w->current; w->visInit = true; }
    else w->avgCurrent += (w->current - w->avgCurrent) * alpha(0.02);
  }
  for (auto& cp : components) {
    Component& c = *cp;
    if (c.type == "lamp") {
      if (!c.visInit) { c.lampLevel = c.lampVoltage; c.visInit = true; }
      else c.lampLevel += (c.lampVoltage - c.lampLevel) * alpha(0.03);
    } else if (c.type == "led") {
      double target = c.ledOn ? std::max(0.0, std::min(1.0, std::abs(c.current) / 0.03)) : 0.0;
      if (!c.visInit) { c.ledLevel = target; c.visInit = true; }
      else c.ledLevel += (target - c.ledLevel) * alpha(0.02);
    } else if (c.type == "motor") {
      double target = c.motorOn ? std::max(0.0, std::min(1.0, std::abs(c.current) / 0.16)) : 0.0;
      if (!c.visInit) { c.motorLevel = target; c.visInit = true; }
      else c.motorLevel += (target - c.motorLevel) * alpha(0.06);
    } else if (c.type == "buzzer") {
      double target = c.buzzerOn ? 1.0 : 0.0;
      if (!c.visInit) { c.buzzerLevel = target; c.visInit = true; }
      else c.buzzerLevel += (target - c.buzzerLevel) * alpha(0.025);
    }
  }
}

void Circuit::step(double dt) {
  if (dt <= 0) return;
  lastStepDt = dt;
  simTime += dt;
  prepareDynamic(dt);
  updateTimed(dt);
  updateMcus(dt);
  for (int round = 0; round < 16; ++round) {
    solve();
    if (!updateStates()) break;
  }
  updateVisuals(dt);
}

void Circuit::simulate() {
  for (int round = 0; round < 16; ++round) {
    solve();
    if (!updateStates()) break;
  }
}

}  // namespace currentlab
