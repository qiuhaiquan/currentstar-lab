(function(){
  try {
    if (!window.CurrentLabPlugins) return;
    window.CurrentLabPlugins.registerExternal({
      id: 'android-shell',
      name: 'Android 原生宿主插件',
      version: '2.0.0',
      category: 'platform',
      description: 'Android WebView 宿主桥接：设备信息、原生 Toast、全屏与插件目录检测。',
      features: ['android-bridge'],
      components: [],
      activate(api) {
        api.registerCommand('deviceInfo', 'Android 设备信息', function(){
          var info = window.CurrentLabAndroid ? window.CurrentLabAndroid.getDeviceInfo() : 'Android';
          api.toast(info);
          return info;
        });
        api.registerCommand('catalog', 'Android 插件目录检测', function(){
          var msg = window.CurrentLabAndroid ? window.CurrentLabAndroid.getPluginSummary() : '无桥接';
          api.toast(msg);
          return msg;
        });
        api.registerCommand('fullscreen', '切换全屏', function(){
          if (window.CurrentLabAndroid && window.CurrentLabAndroid.setFullscreen) {
            window.__clFullscreen = !window.__clFullscreen;
            window.CurrentLabAndroid.setFullscreen(!!window.__clFullscreen);
          }
          return '已切换全屏';
        });
        api.registerCommand('settings', '打开设置（AI / 更新）', function(){
          if (window.CurrentLabSettings && window.CurrentLabSettings.open) window.CurrentLabSettings.open('ai');
        });
        api.toast('电流星实验室 Android 版已就绪');
      }
    });
  } catch (e) { console.warn('android plugin inject failed', e); }
})();
