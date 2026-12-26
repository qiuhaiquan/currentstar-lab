// CurrentStar Lab — native Win32 plugin host (x64 / x86, MinGW cross build)
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

#include "currentlab/engine.hpp"
#include "currentlab/plugin.hpp"
#include "currentlab/scenes.hpp"

using namespace currentlab;

namespace {
constexpr int ID_SCENE = 101, ID_PAUSE = 102, ID_PLUGINS = 103, ID_FIT = 104;
constexpr int ID_DLG_BASE = 2000, ID_DLG_CLOSE = 2999;
constexpr int TIMER_SIM = 1;
constexpr int TOOLBAR_H = 44;
constexpr int STATUS_H = 30;

PluginManager g_pm;
Circuit g_circuit(&g_pm);
int g_scene = 0;
bool g_paused = false;
double g_speed = 1.0;
int g_selected = -1;
int g_dragIdx = -1;
double g_dragDx = 0, g_dragDy = 0;
double g_scale = 1.0, g_ox = 0, g_oy = 0;
std::vector<double> g_particles;
HWND g_main = nullptr, g_combo = nullptr, g_pluginDlg = nullptr;
HFONT g_font = nullptr, g_fontSmall = nullptr;
std::vector<std::string> g_dialogPlugins;
double g_lastTick = 0.0;

std::wstring toWide(const std::string& s) {
  if (s.empty()) return L"";
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
  std::wstring w(n, L'\0');
  MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), n);
  return w;
}

RECT canvasRect(HWND hwnd) {
  RECT rc{};
  GetClientRect(hwnd, &rc);
  rc.top += TOOLBAR_H;
  rc.bottom = std::max<LONG>(rc.top + 40, rc.bottom - STATUS_H);
  return rc;
}

void loadScene(int idx) {
  if (idx < 0 || idx >= static_cast<int>(embedded_scenes().size())) return;
  g_scene = idx;
  build_embedded_scene(g_circuit, idx);
  g_circuit.simulate();
  g_selected = -1;
  g_particles.assign(g_circuit.wires.size(), 0.0);
  // fit view
  RECT cr = canvasRect(g_main);
  double cw = std::max(1, static_cast<int>(cr.right - cr.left));
  double ch = std::max(1, static_cast<int>(cr.bottom - cr.top));
  if (g_circuit.components.empty()) { g_scale = 1; g_ox = g_oy = 0; return; }
  double minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const auto& c : g_circuit.components) {
    minx = std::min(minx, c->x); maxx = std::max(maxx, c->x);
    miny = std::min(miny, c->y); maxy = std::max(maxy, c->y);
  }
  double w = std::max(120.0, maxx - minx + 180.0);
  double h = std::max(100.0, maxy - miny + 160.0);
  g_scale = std::max(0.04, std::min({cw / w, ch / h, 1.5}));
  g_ox = (minx + maxx) * 0.5;
  g_oy = (miny + maxy) * 0.5;
}

POINT worldToScreen(double x, double y) {
  RECT cr = canvasRect(g_main);
  double cx = (cr.left + cr.right) * 0.5;
  double cy = (cr.top + cr.bottom) * 0.5;
  return {static_cast<LONG>(cx + (x - g_ox) * g_scale),
          static_cast<LONG>(cy + (y - g_oy) * g_scale)};
}

POINT screenToWorld(int sx, int sy) {
  RECT cr = canvasRect(g_main);
  double cx = (cr.left + cr.right) * 0.5;
  double cy = (cr.top + cr.bottom) * 0.5;
  return {static_cast<LONG>((sx - cx) / g_scale + g_ox),
          static_cast<LONG>((sy - cy) / g_scale + g_oy)};
}

POINT pinScreen(const Component& c, int pin) {
  auto p = c.pinPos(pin);
  return worldToScreen(p.first, p.second);
}

int hitComponent(int sx, int sy) {
  POINT w = screenToWorld(sx, sy);
  for (int i = static_cast<int>(g_circuit.components.size()) - 1; i >= 0; --i) {
    const auto& c = *g_circuit.components[i];
    double hw = std::max(20.0, 34.0), hh = std::max(14.0, 24.0);
    if (std::abs(w.x - c.x) <= hw && std::abs(w.y - c.y) <= hh) return i;
  }
  return -1;
}

void paint(HWND hwnd, HDC hdc) {
  RECT client{};
  GetClientRect(hwnd, &client);
  int W = client.right - client.left, H = client.bottom - client.top;
  HDC mem = CreateCompatibleDC(hdc);
  HBITMAP bmp = CreateCompatibleBitmap(hdc, W, H);
  HGDIOBJ oldBmp = SelectObject(mem, bmp);
  HBRUSH bg = CreateSolidBrush(RGB(8, 16, 29));
  FillRect(mem, &client, bg);
  DeleteObject(bg);

  RECT cr = canvasRect(hwnd);
  // grid
  HPEN gridPen = CreatePen(PS_SOLID, 1, RGB(18, 32, 52));
  HGDIOBJ oldPen = SelectObject(mem, gridPen);
  for (int x = cr.left; x < cr.right; x += 40) {
    MoveToEx(mem, x, cr.top, nullptr); LineTo(mem, x, cr.bottom);
  }
  for (int y = cr.top; y < cr.bottom; y += 40) {
    MoveToEx(mem, cr.left, y, nullptr); LineTo(mem, cr.right, y);
  }
  SelectObject(mem, oldPen);
  DeleteObject(gridPen);

  SelectObject(mem, g_fontSmall);
  SetBkMode(mem, TRANSPARENT);

  // wires
  for (size_t i = 0; i < g_circuit.wires.size(); ++i) {
    const Wire& w = *g_circuit.wires[i];
    POINT a = pinScreen(*w.c1, w.p1), b = pinScreen(*w.c2, w.p2);
    double cur = w.visInit ? w.avgCurrent : w.current;
    bool active = std::abs(cur) > 0.0005;
    HPEN pen = CreatePen(PS_SOLID, active ? 3 : 2, active ? RGB(34, 211, 238) : RGB(59, 75, 98));
    SelectObject(mem, pen);
    MoveToEx(mem, a.x, a.y, nullptr); LineTo(mem, b.x, b.y);
    DeleteObject(pen);
    if (active && i < g_particles.size()) {
      double t = g_particles[i];
      int px = static_cast<int>(a.x + (b.x - a.x) * t);
      int py = static_cast<int>(a.y + (b.y - a.y) * t);
      HBRUSH pb = CreateSolidBrush(RGB(103, 232, 249));
      HGDIOBJ ob = SelectObject(mem, pb);
      Ellipse(mem, px - 3, py - 3, px + 3, py + 3);
      SelectObject(mem, ob); DeleteObject(pb);
    }
  }

  // components
  SelectObject(mem, g_font);
  for (int i = static_cast<int>(g_circuit.components.size()) - 1; i >= 0; --i) {
    Component& c = *g_circuit.components[i];
    POINT s = worldToScreen(c.x, c.y);
    int bw = std::max(18, static_cast<int>(76 * g_scale));
    int bh = std::max(12, static_cast<int>(44 * g_scale));
    bw = std::min(bw, 150); bh = std::min(bh, 86);
    COLORREF fill = RGB(22, 35, 60);
    if (c.type == "lamp" && (c.visInit ? c.lampLevel : c.lampVoltage) > 1.2) fill = RGB(245, 158, 11);
    else if (c.type == "led" && (c.visInit ? c.ledLevel > 0.05 : c.ledOn)) fill = RGB(239, 68, 68);
    else if (c.type == "buzzer" && (c.visInit ? c.buzzerLevel > 0.2 : c.buzzerOn)) fill = RGB(168, 85, 247);
    else if (c.type == "motor" && (c.visInit ? c.motorLevel > 0.05 : c.motorOn)) fill = RGB(34, 197, 94);
    else if (c.type == "relay" && c.relayOn) fill = RGB(15, 81, 50);
    else if (c.type == "mcu") fill = RGB(43, 29, 74);
    else if (c.type == "power" || c.type == "hvpower") fill = RGB(20, 36, 59);
    HBRUSH brush = CreateSolidBrush(fill);
    HPEN pen = CreatePen(PS_SOLID, i == g_selected ? 2 : 1,
                         i == g_selected ? RGB(251, 191, 36) : RGB(79, 111, 150));
    HGDIOBJ ob = SelectObject(mem, brush), op = SelectObject(mem, pen);
    RoundRect(mem, s.x - bw / 2, s.y - bh / 2, s.x + bw / 2, s.y + bh / 2, 8, 8);
    SelectObject(mem, ob); SelectObject(mem, op);
    DeleteObject(brush); DeleteObject(pen);

    if (g_scale > 0.22) {
      SetTextColor(mem, RGB(226, 232, 240));
      std::wstring name = toWide(typeDisplayName(c.type));
      RECT tr{s.x - bw / 2 + 2, s.y - bh / 2 + 2, s.x + bw / 2 - 2, s.y + bh / 2 - 2};
      DrawTextW(mem, name.c_str(), -1, &tr, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
      if (!c.label.empty() && bw > 46) {
        SelectObject(mem, g_fontSmall);
        SetTextColor(mem, RGB(138, 162, 194));
        RECT lr{s.x - bw / 2 + 2, s.y + bh / 2 - 14, s.x + bw / 2 - 2, s.y + bh / 2 - 1};
        DrawTextW(mem, toWide(c.label).c_str(), -1, &lr, DT_CENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX);
        SelectObject(mem, g_font);
      }
    }
    // pins
    for (int p = 0; p < static_cast<int>(c.pins.size()); ++p) {
      POINT pp = pinScreen(c, p);
      HBRUSH pb = CreateSolidBrush(g_circuit.pinHigh(c, p) ? RGB(248, 113, 113) : RGB(100, 116, 139));
      HGDIOBJ op2 = SelectObject(mem, pb);
      Ellipse(mem, pp.x - 3, pp.y - 3, pp.x + 3, pp.y + 3);
      SelectObject(mem, op2); DeleteObject(pb);
    }
    // LED matrix pixels
    if (c.type == "ledmatrix" && g_scale > 0.12) {
      int cell = std::max(4, std::min(12, static_cast<int>(16 * g_scale)));
      for (int r = 0; r < 8; ++r) {
        for (int col = 0; col < 8; ++col) {
          bool on = g_circuit.ledMatrixPixel(c, r, col);
          HBRUSH db = CreateSolidBrush(on ? RGB(255, 77, 61) : RGB(36, 42, 53));
          HGDIOBJ od = SelectObject(mem, db);
          int px = s.x - 4 * cell + col * cell, py = s.y - 4 * cell + r * cell;
          Ellipse(mem, px - cell / 3, py - cell / 3, px + cell / 3, py + cell / 3);
          SelectObject(mem, od); DeleteObject(db);
        }
      }
    }
    // MCU PWM indicator
    if (c.type == "mcu" && g_scale > 0.2) {
      for (int p = 0; p < 8; ++p) {
        if (p >= static_cast<int>(c.mcuModes.size()) || c.mcuModes[p] != "OUTPUT") continue;
        bool on = p < static_cast<int>(c.mcuPwm.size()) && c.mcuPwm[p] >= 0 ? g_circuit.pwmHigh(c, p) > 0.5
                                                                            : c.mcuOut[p] != 0;
        if (!on) continue;
        POINT pp = pinScreen(c, p);
        HBRUSH mb = CreateSolidBrush(RGB(251, 191, 36));
        HGDIOBJ om = SelectObject(mem, mb);
        Ellipse(mem, pp.x - 4, pp.y - 4, pp.x + 4, pp.y + 4);
        SelectObject(mem, om); DeleteObject(mb);
      }
    }
  }

  // top summary inside canvas
  std::string summary = "插件 " + std::to_string(g_pm.enabled_plugin_count()) + "/" +
                        std::to_string(g_pm.plugins().size()) + " · 元件 " +
                        std::to_string(g_pm.component_count()) + " · 场景 " +
                        embedded_scenes()[g_scene].name;
  SetTextColor(mem, RGB(138, 162, 194));
  TextOutW(mem, cr.left + 10, cr.top + 8, toWide(summary).c_str(), static_cast<int>(toWide(summary).size()));

  // bottom status
  RECT sr{0, H - STATUS_H, W, H};
  HBRUSH sb = CreateSolidBrush(RGB(17, 28, 47));
  FillRect(mem, &sr, sb); DeleteObject(sb);
  std::string status;
  if (g_selected >= 0 && g_selected < static_cast<int>(g_circuit.components.size())) {
    Component& c = *g_circuit.components[g_selected];
    char buf[512];
    std::snprintf(buf, sizeof(buf), "%s「%s」  V=%.2fV  I=%.2fmA  引脚=%d",
                  typeDisplayName(c.type), c.label.c_str(), c.pinVolt.empty() ? 0 : c.pinVolt[0],
                  c.current * 1000.0, static_cast<int>(c.pins.size()));
    status = buf;
    if (c.type == "mcu") {
      char b2[256];
      std::snprintf(b2, sizeof(b2), "  PWM: D%d duty=%d 周期=%.0fms", 0,
                    c.mcuPwm.empty() ? -1 : c.mcuPwm[0], c.mcuPwmPeriod * 1000.0);
      status += b2;
    } else if (c.type == "ledmatrix") {
      int rows = 0, cols = 0;
      for (int r = 0; r < 8; ++r) rows += g_circuit.pinHigh(c, r);
      for (int k = 0; k < 8; ++k) cols += !g_circuit.pinHigh(c, 8 + k);
      char b2[128];
      std::snprintf(b2, sizeof(b2), "  %d行×%d列=%d像素", rows, cols, rows * cols);
      status += b2;
    }
  } else {
    status = "左键选择/拖动元件 · 场景下拉切换 · 插件管理器可启用/禁用功能插件 · 空格暂停";
  }
  SelectObject(mem, g_fontSmall);
  SetTextColor(mem, RGB(226, 232, 240));
  RECT tr{10, H - STATUS_H + 5, W - 10, H - 4};
  DrawTextW(mem, toWide(status).c_str(), -1, &tr, DT_LEFT | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS | DT_NOPREFIX);

  BitBlt(hdc, 0, 0, W, H, mem, 0, 0, SRCCOPY);
  SelectObject(mem, oldBmp);
  DeleteObject(bmp);
  DeleteDC(mem);
}

LRESULT CALLBACK pluginDlgProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_COMMAND: {
      int id = LOWORD(wp);
      if (id == ID_DLG_CLOSE) { DestroyWindow(hwnd); return 0; }
      if (id >= ID_DLG_BASE && id < ID_DLG_BASE + static_cast<int>(g_dialogPlugins.size())) {
        int idx = id - ID_DLG_BASE;
        HWND cb = GetDlgItem(hwnd, id);
        bool on = SendMessageW(cb, BM_GETCHECK, 0, 0) == BST_CHECKED;
        g_pm.enable(g_dialogPlugins[idx], on);
        if (g_main) InvalidateRect(g_main, nullptr, FALSE);
      }
      return 0;
    }
    case WM_CLOSE:
      DestroyWindow(hwnd);
      return 0;
    case WM_DESTROY:
      g_pluginDlg = nullptr;
      return 0;
    default:
      return DefWindowProcW(hwnd, msg, wp, lp);
  }
}

void openPluginManager(HWND owner) {
  if (g_pluginDlg && IsWindow(g_pluginDlg)) { SetForegroundWindow(g_pluginDlg); return; }
  static bool clsRegistered = false;
  if (!clsRegistered) {
    WNDCLASSW wc{};
    wc.lpfnWndProc = pluginDlgProc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
    wc.hbrBackground = CreateSolidBrush(RGB(11, 18, 32));
    wc.lpszClassName = L"CurrentLabPluginWindow";
    RegisterClassW(&wc);
    clsRegistered = true;
  }
  g_dialogPlugins = g_pm.order();
  int height = 130 + static_cast<int>(g_dialogPlugins.size()) * 34;
  g_pluginDlg = CreateWindowExW(WS_EX_DLGMODALFRAME, L"CurrentLabPluginWindow", L"插件管理器 — 所有功能均由插件提供",
                                WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_VISIBLE,
                                CW_USEDEFAULT, CW_USEDEFAULT, 720, height, owner, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (!g_pluginDlg) return;
  CreateWindowExW(0, L"STATIC", L"勾选/取消即可启用或禁用功能插件（统一目录：plugins/catalog.json）",
                  WS_CHILD | WS_VISIBLE, 18, 14, 670, 24, g_pluginDlg, nullptr, nullptr, nullptr);
  for (size_t i = 0; i < g_dialogPlugins.size(); ++i) {
    const auto& p = g_pm.plugins().at(g_dialogPlugins[i]);
    std::string text = p.name + "  [" + p.id + "]  v" + p.version + "  ·  " +
                       std::to_string(p.components.size()) + " 元件";
    HWND cb = CreateWindowExW(0, L"BUTTON", toWide(text).c_str(),
                              WS_CHILD | WS_VISIBLE | BS_AUTOCHECKBOX,
                              20, 46 + static_cast<int>(i) * 34, 660, 28, g_pluginDlg,
                              reinterpret_cast<HMENU>(static_cast<intptr_t>(ID_DLG_BASE + i)), nullptr, nullptr);
    SendMessageW(cb, BM_SETCHECK, p.enabled ? BST_CHECKED : BST_UNCHECKED, 0);
    SendMessageW(cb, WM_SETFONT, reinterpret_cast<WPARAM>(g_fontSmall), TRUE);
  }
  HWND btn = CreateWindowExW(0, L"BUTTON", L"关闭", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                            300, 54 + static_cast<int>(g_dialogPlugins.size()) * 34, 110, 30,
                            g_pluginDlg, reinterpret_cast<HMENU>(static_cast<intptr_t>(ID_DLG_CLOSE)), nullptr, nullptr);
  SendMessageW(btn, WM_SETFONT, reinterpret_cast<WPARAM>(g_fontSmall), TRUE);
}

void tickSimulation() {
  double dt = 0.016 * g_speed;
  bool pwm = g_circuit.mcuPwmActive();
  if (pwm) {
    double stepDt = 0.0005;
    int maxSteps = 60;
    double total = std::min(maxSteps * stepDt, dt);
    int steps = std::max(1, static_cast<int>(total / stepDt));
    for (int i = 0; i < steps; ++i) g_circuit.step(stepDt);
  } else {
    g_circuit.step(dt);
  }
  for (size_t i = 0; i < g_circuit.wires.size(); ++i) {
    const Wire& w = *g_circuit.wires[i];
    double cur = w.visInit ? w.avgCurrent : w.current;
    if (std::abs(cur) > 1e-4) {
      double v = (0.35 + 0.5 * std::min(1.0, std::abs(cur) / 0.06)) * 0.016 * g_speed * (cur >= 0 ? 1 : -1);
      double t = (i < g_particles.size() ? g_particles[i] : 0.0) + v;
      t -= std::floor(t);
      if (i < g_particles.size()) g_particles[i] = t;
    }
  }
}

LRESULT CALLBACK wndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
  switch (msg) {
    case WM_CREATE: {
      g_main = hwnd;
      g_pm.register_builtin_catalog();
      g_font = CreateFontW(-15, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Microsoft YaHei");
      g_fontSmall = CreateFontW(-13, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Microsoft YaHei");
      CreateWindowExW(0, L"STATIC", L"场景", WS_CHILD | WS_VISIBLE, 10, 12, 42, 22, hwnd, nullptr, nullptr, nullptr);
      g_combo = CreateWindowExW(0, L"COMBOBOX", L"", WS_CHILD | WS_VISIBLE | CBS_DROPDOWNLIST | WS_VSCROLL,
                                54, 8, 440, 420, hwnd, reinterpret_cast<HMENU>(ID_SCENE), nullptr, nullptr);
      for (const auto& sc : embedded_scenes()) {
        std::wstring item = toWide(std::string(sc.group) + " / " + sc.name);
        SendMessageW(g_combo, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(item.c_str()));
      }
      SendMessageW(g_combo, CB_SETCURSEL, 0, 0);
      HWND btnPause = CreateWindowExW(0, L"BUTTON", L"暂停", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                      506, 8, 76, 28, hwnd, reinterpret_cast<HMENU>(ID_PAUSE), nullptr, nullptr);
      HWND btnPlugins = CreateWindowExW(0, L"BUTTON", L"插件管理器", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                        588, 8, 108, 28, hwnd, reinterpret_cast<HMENU>(ID_PLUGINS), nullptr, nullptr);
      HWND btnFit = CreateWindowExW(0, L"BUTTON", L"适应视图", WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                                    702, 8, 90, 28, hwnd, reinterpret_cast<HMENU>(ID_FIT), nullptr, nullptr);
      for (HWND child : {btnPause, btnPlugins, btnFit}) SendMessageW(child, WM_SETFONT, reinterpret_cast<WPARAM>(g_fontSmall), TRUE);
      SendMessageW(g_combo, WM_SETFONT, reinterpret_cast<WPARAM>(g_fontSmall), TRUE);
      loadScene(0);
      SetTimer(hwnd, TIMER_SIM, 16, nullptr);
      return 0;
    }
    case WM_SIZE:
      if (g_combo) {
        // keep toolbar controls; no layout changes needed
      }
      InvalidateRect(hwnd, nullptr, FALSE);
      return 0;
    case WM_TIMER:
      if (wp == TIMER_SIM && !g_paused) {
        tickSimulation();
        InvalidateRect(hwnd, nullptr, FALSE);
      }
      return 0;
    case WM_COMMAND: {
      int id = LOWORD(wp), code = HIWORD(wp);
      if (id == ID_SCENE && code == CBN_SELCHANGE) {
        int sel = static_cast<int>(SendMessageW(g_combo, CB_GETCURSEL, 0, 0));
        if (sel >= 0) loadScene(sel);
        InvalidateRect(hwnd, nullptr, FALSE);
      } else if (id == ID_PAUSE && code == BN_CLICKED) {
        g_paused = !g_paused;
        SetWindowTextW(GetDlgItem(hwnd, ID_PAUSE), g_paused ? L"继续" : L"暂停");
      } else if (id == ID_PLUGINS && code == BN_CLICKED) {
        openPluginManager(hwnd);
      } else if (id == ID_FIT && code == BN_CLICKED) {
        loadScene(g_scene);
        InvalidateRect(hwnd, nullptr, FALSE);
      }
      return 0;
    }
    case WM_LBUTTONDOWN: {
      int sx = static_cast<short>(LOWORD(lp)), sy = static_cast<short>(HIWORD(lp));
      int idx = hitComponent(sx, sy);
      g_selected = idx;
      if (idx >= 0) {
        POINT w = screenToWorld(sx, sy);
        g_dragIdx = idx;
        g_dragDx = g_circuit.components[idx]->x - w.x;
        g_dragDy = g_circuit.components[idx]->y - w.y;
      }
      InvalidateRect(hwnd, nullptr, FALSE);
      return 0;
    }
    case WM_MOUSEMOVE: {
      if (g_dragIdx >= 0 && (wp & MK_LBUTTON) && g_dragIdx < static_cast<int>(g_circuit.components.size())) {
        POINT w = screenToWorld(static_cast<short>(LOWORD(lp)), static_cast<short>(HIWORD(lp)));
        g_circuit.components[g_dragIdx]->x = w.x + g_dragDx;
        g_circuit.components[g_dragIdx]->y = w.y + g_dragDy;
        InvalidateRect(hwnd, nullptr, FALSE);
      }
      return 0;
    }
    case WM_KEYDOWN:
      if (wp == VK_SPACE) {
        g_paused = !g_paused;
        SetWindowTextW(GetDlgItem(hwnd, ID_PAUSE), g_paused ? L"继续" : L"暂停");
      }
      return 0;
    case WM_PAINT: {
      PAINTSTRUCT ps{};
      HDC hdc = BeginPaint(hwnd, &ps);
      paint(hwnd, hdc);
      EndPaint(hwnd, &ps);
      return 0;
    }
    case WM_DESTROY:
      KillTimer(hwnd, TIMER_SIM);
      PostQuitMessage(0);
      return 0;
    default:
      return DefWindowProcW(hwnd, msg, wp, lp);
  }
}

}  // namespace

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, LPWSTR, int show) {
  SetProcessDPIAware();
  WNDCLASSW wc{};
  wc.lpfnWndProc = wndProc;
  wc.hInstance = inst;
  wc.hCursor = LoadCursorW(nullptr, MAKEINTRESOURCEW(32512));
  wc.hbrBackground = CreateSolidBrush(RGB(11, 18, 32));
  wc.lpszClassName = L"CurrentStarLabWin32";
  wc.style = CS_HREDRAW | CS_VREDRAW;
  RegisterClassW(&wc);
  HWND hwnd = CreateWindowExW(0, wc.lpszClassName, L"电流星实验室 · C++ 插件版 (Windows)",
                              WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT, 1320, 860,
                              nullptr, nullptr, inst, nullptr);
  ShowWindow(hwnd, show);
  UpdateWindow(hwnd);
  MSG msg;
  while (GetMessageW(&msg, nullptr, 0, 0)) {
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
  return 0;
}
