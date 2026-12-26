package com.currentstarlab.app;

import android.content.Context;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/** Native plugin bridge exposed to the Web plugin manager as window.CurrentLabAndroid. */
public class AndroidPluginBridge {
    private final MainActivity activity;
    private final Context context;
    private int enabledPlugins = 0;
    private int totalPlugins = 0;

    public AndroidPluginBridge(MainActivity activity) {
        this.activity = activity;
        this.context = activity.getApplicationContext();
    }

    @JavascriptInterface
    public String getVersion() {
        return "2.0.0";
    }

    @JavascriptInterface
    public String getDeviceInfo() {
        return "Android " + Build.VERSION.RELEASE + " · " + Build.MANUFACTURER + " " + Build.MODEL;
    }

    @JavascriptInterface
    public String getCatalog() {
        try {
            InputStream is = context.getAssets().open("plugins/catalog.json");
            BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line).append('\n');
            br.close();
            return sb.toString();
        } catch (Exception e) {
            return "{\"plugins\":[]}";
        }
    }

    @JavascriptInterface
    public String getPluginSummary() {
        try {
            JSONObject root = new JSONObject(getCatalog());
            JSONArray arr = root.optJSONArray("plugins");
            int total = arr == null ? 0 : arr.length();
            int enabled = 0;
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject p = arr.optJSONObject(i);
                    if (p != null && p.optBoolean("enabledByDefault", true)) enabled++;
                }
            }
            return "Android 宿主已加载插件目录：" + enabled + "/" + total + " 个默认启用";
        } catch (Exception e) {
            return "Android 插件目录读取失败";
        }
    }

    @JavascriptInterface
    public void onPluginsReady(int enabled, int total) {
        enabledPlugins = enabled;
        totalPlugins = total;
    }

    @JavascriptInterface
    public int getEnabledPluginCount() { return enabledPlugins; }

    @JavascriptInterface
    public int getTotalPluginCount() { return totalPlugins; }

    @JavascriptInterface
    public void toast(String message) {
        if (message == null) return;
        activity.runOnUiThread(() -> Toast.makeText(context, message, Toast.LENGTH_SHORT).show());
    }

    private java.io.File bundleDir() {
        java.io.File dir = new java.io.File(activity.getFilesDir(), "currentstar_bundle");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @JavascriptInterface
    public String getActiveWebVersion() {
        try {
            java.io.File f = new java.io.File(bundleDir(), "version.txt");
            if (!f.exists()) return "";
            java.io.BufferedReader br = new java.io.BufferedReader(new java.io.InputStreamReader(
                    new java.io.FileInputStream(f), StandardCharsets.UTF_8));
            String v = br.readLine();
            br.close();
            return v == null ? "" : v.trim();
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean applyWebBundle(String version, String html) {
        try {
            java.io.File dir = bundleDir();
            java.io.File index = new java.io.File(dir, "index.html");
            java.io.FileOutputStream fos = new java.io.FileOutputStream(index);
            fos.write(html.getBytes(StandardCharsets.UTF_8));
            fos.close();
            java.io.FileOutputStream vf = new java.io.FileOutputStream(new java.io.File(dir, "version.txt"));
            vf.write((version == null ? "" : version).getBytes(StandardCharsets.UTF_8));
            vf.close();
            activity.runOnUiThread(activity::reloadWebBundle);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean clearWebBundle() {
        try {
            java.io.File dir = new java.io.File(activity.getFilesDir(), "currentstar_bundle");
            if (dir.exists()) {
                java.io.File[] files = dir.listFiles();
                if (files != null) for (java.io.File f : files) f.delete();
                dir.delete();
            }
            activity.runOnUiThread(activity::reloadWebBundle);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void setFullscreen(final boolean fullscreen) {
        activity.runOnUiThread(() -> activity.applyFullscreen(fullscreen));
    }

    @JavascriptInterface
    public void keepScreenOn(final boolean on) {
        activity.runOnUiThread(() -> activity.setKeepScreenOnFlag(on));
    }
}
