// `window.desktop` bridge — Tauri edition (Phase 46 migration).
//
// In the Electron shell, electron/preload.js exposed `window.desktop` via
// contextBridge (18 members). The Tauri shell serves this file instead:
// it implements the IDENTICAL API surface on top of the Tauri global
// (window.__TAURI__, injected via withGlobalTauri), so the renderer code
// is completely untouched. Skipped when a preload already provided the API.
(function () {
  if (window.desktop || !window.__TAURI__) return;
  var inv = window.__TAURI__.core.invoke;
  var listen = window.__TAURI__.event.listen;
  window.desktop = {
    // config
    getConfig: function () { return inv('config_get'); },
    updateConfig: function (patch) { return inv('config_update', { patch: patch }); },
    // window
    moveWindowBy: function (dx, dy) { return inv('window_move_by', { dx: dx, dy: dy }); },
    setIgnoreMouse: function (ignore) { return inv('window_set_ignore_mouse', { ignore: !!ignore }); },
    applyWindowPos: function (x, y) { return inv('window_apply_pos', { x: x, y: y }); },
    getWindowInfo: function () { return inv('window_info'); },
    showWindow: function () { return inv('window_show'); },
    // screen awareness (P38)
    captureScreen: function () { return inv('screen_capture'); },
    // lifecycle
    setHeartMode: function (showHeart) { return inv('set_heart_mode', { showHeart: showHeart }); },
    setLaunchAtStartup: function (enabled) { return inv('set_launch_at_startup', { enabled: enabled }); },
    quitApp: function () { return inv('quit_app'); },
    openDevTools: function () { return inv('open_devtools'); },
    // events from the shell (payload shapes identical to Electron's)
    onGlobalMouse: function (cb) { listen('global-mouse', function (e) { cb(e.payload); }); },
    onShortcutToggle: function (cb) { listen('shortcut-toggle', function (e) { cb(e.payload); }); },
    onAwaken: function (cb) { listen('app:awaken', function () { cb(); }); },
    onTrayAction: function (cb) { listen('tray:action', function (e) { cb(e.payload); }); },
    // heart window side (heart.html)
    summon: function () { return inv('heart_summon'); },
    setHeartHover: function (hovering) { return inv('heart_set_hover', { hovering: hovering }); },
  };

  // Electron's main process forwarded renderer console messages to stdout
  // ([renderer] ...). Pipe the same three levels to the Rust shell so the
  // boot-log debugging workflow (and the launcher console) keeps working.
  var nativeLog = window.__TAURI__.core.invoke.bind(null, 'console_log');
  ['log', 'warn', 'error'].forEach(function (level) {
    var orig = console[level] ? console[level].bind(console) : null;
    console[level] = function () {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) {
        var a = arguments[i];
        try {
          parts.push(typeof a === 'string' ? a : JSON.stringify(a));
        } catch (e) { parts.push(String(a)); }
      }
      var line = parts.join(' ');
      if (line.length > 500) line = line.slice(0, 500) + '…';
      try { nativeLog({ level: level, msg: line }).catch(function () {}); } catch (e) {}
      if (orig) orig.apply(null, arguments);
    };
  });

  // Electron opened target=_blank links in the default browser; hook
  // window.open onto the same behavior in Tauri (DOM <a target=_blank>
  // clicks are handled shell-side via on_new_window)
  var rawOpen = window.open ? window.open.bind(window) : null;
  window.open = function (url, name, features) {
    if (url && /^https?:\/\//i.test(String(url))) {
      inv('open_external', { url: String(url) }).catch(function () {});
      return null;
    }
    return rawOpen ? rawOpen(url, name, features) : null;
  };
})();
