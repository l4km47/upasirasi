(function () {
  var isResolve = !!window.__SS_RESOLVE__;
  window.HOST = {
    isResolve: isResolve,
    isPremiere: !isResolve,
    name: isResolve ? "DaVinci Resolve" : "Premiere Pro"
  };
  if (!isResolve) return;

  var nodeRequire = window.require;
  var path = nodeRequire("path");
  var os = nodeRequire("os");
  var url = nodeRequire("url");
  var electron = nodeRequire("electron");

  window.cep_node = { require: nodeRequire, process: window.process, Buffer: window.Buffer };

  var pluginRoot = path.dirname(url.fileURLToPath(window.location.href));

  var userData = process.platform === "win32"
    ? (process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"))
    : path.join(os.homedir(), "Library", "Application Support");

  window.SystemPath = window.SystemPath || {
    USER_DATA: "userData", COMMON_FILES: "commonFiles", MY_DOCUMENTS: "myDocuments",
    APPLICATION: "application", EXTENSION: "extension", HOST_APPLICATION: "hostApplication"
  };

  function ResolveCSInterface() {}
  ResolveCSInterface.THEME_COLOR_CHANGED_EVENT = "com.adobe.csxs.events.ThemeColorChanged";
  ResolveCSInterface.prototype.getSystemPath = function (type) {
    switch (type) {
      case SystemPath.EXTENSION: return pluginRoot;
      case SystemPath.USER_DATA: return userData;
      case SystemPath.MY_DOCUMENTS: return path.join(os.homedir(), "Documents");
      default: return pluginRoot;
    }
  };
  ResolveCSInterface.prototype.openURLInDefaultBrowser = function (u) {
    try { var p = electron.shell.openExternal(u); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  };
  ResolveCSInterface.prototype.getHostEnvironment = function () {

    return { appSkinInfo: { panelBackgroundColor: { color: { red: 40, green: 40, blue: 46, alpha: 255 } } }, appName: "RSLV" };
  };
  ResolveCSInterface.prototype.addEventListener = function () {};
  ResolveCSInterface.prototype.evalScript = function (script, cb) {

    if (cb) setTimeout(function () { cb("EvalScript error."); }, 0);
  };
  window.CSInterface = ResolveCSInterface;

  function openDialog(multi, folders, title, initialPath, fileTypes) {
    var paths = electron.ipcRenderer.sendSync("ss-open-dialog", {
      multi: !!multi, folders: !!folders, title: title || "", initialPath: initialPath || "", fileTypes: fileTypes || []
    }) || [];
    return { err: 0, data: paths };
  }
  window.cep = window.cep || {};
  window.cep.fs = window.cep.fs || {};
  window.cep.fs.showOpenDialog = openDialog;
  window.cep.fs.showOpenDialogEx = openDialog;

  document.addEventListener("DOMContentLoaded", function () {
    document.documentElement.classList.add("host-resolve");
    var sub = document.querySelector("header .lbl");
    if (sub && /premiere/i.test(sub.textContent)) sub.textContent = "Gemini AI for DaVinci Resolve";

    var ps = document.getElementById("presetState");
    var panel = ps && ps.closest(".panel");
    if (panel) panel.style.display = "none";
    var row = document.getElementById("setupPreset");
    if (row) row.style.display = "none";
    var auto = document.querySelector('#themeSelect option[value="auto"]');
    if (auto) auto.textContent = "Match DaVinci Resolve (dark)";
    var hint = document.getElementById("themeSelect");
    hint = hint && hint.closest(".select-wrap") && hint.closest(".select-wrap").nextElementSibling;
    if (hint && /Premiere/.test(hint.textContent)) hint.textContent = "“Match DaVinci Resolve” uses Resolve's dark grey.";
  });
})();
