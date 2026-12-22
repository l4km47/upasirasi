(function () {
  "use strict";
  if (!window.HOST || !window.HOST.isResolve || !window.UpasirasiMcpServer) return;

  var path = cep_node.require("path");
  var S = window.UpasirasiMcpServer;
  var prefs = { autoStart: false, port: S.DEFAULT_PORT };
  var busy = false, noteTimer = null, lastLog = -1;

  function validPort(v) { var n = Number(v); return Math.floor(n) === n && n >= 1024 && n <= 65535; }
  function save() { saveUiPrefs({ mcp: { autoStart: prefs.autoStart, port: prefs.port } }); }
  function port() { var st = S.status(); return st.running ? st.port : prefs.port; }
  function httpConfig() { return JSON.stringify({ mcpServers: { "upasirasi-resolve": { url: "http://127.0.0.1:" + port() + "/mcp" } } }, null, 2); }
  function stdioConfig() { return JSON.stringify({ mcpServers: { "upasirasi-resolve": { command: "node", args: [path.join(extensionRoot, "mcp", "stdio-bridge.js").replace(/\\/g, "/")] } } }, null, 2); }

  function copy(text, what) {
    var done = function (ok) {
      $("mcpCopyNote").textContent = ok ? what + " config copied" : "Couldn't copy. Select the text above instead.";
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () { $("mcpCopyNote").textContent = ""; }, 2500);
    };
    $("mcpConfig").textContent = text;
    var ta = document.createElement("textarea"), ok = false;
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
    done(ok);
  }

  function renderLog() {
    var log = S.getLog(), newest = log.length ? log[log.length - 1].id : 0;
    if (newest === lastLog) return;
    lastLog = newest;
    var box = $("mcpLog");
    box.innerHTML = "";
    if (!log.length) {
      var p = document.createElement("p");
      p.className = "hint"; p.textContent = "No calls yet.";
      box.appendChild(p);
      return;
    }
    log.slice().reverse().forEach(function (e) {
      var row = document.createElement("div");
      row.className = "mcp-row" + (e.ok ? "" : " is-err");
      row.title = e.argsPreview + "\n" + e.summary;
      [["span", "", new Date(e.time).toTimeString().slice(0, 8)], ["b", "", e.tool], ["span", "mcp-ms", e.durationMs + " ms"], ["span", "mcp-res", e.ok ? "OK" : "ERR"]].forEach(function (c) {
        var el = document.createElement(c[0]);
        if (c[1]) el.className = c[1];
        el.textContent = c[2];
        row.appendChild(el);
      });
      row.children[1].style.overflow = "hidden";
      row.children[1].style.textOverflow = "ellipsis";
      box.appendChild(row);
    });
  }

  function refresh() {
    var st = S.status();
    $("mcpStatus").textContent = st.running ? "Running on 127.0.0.1:" + st.port : "Stopped";
    $("mcpStatus").classList.toggle("badge-ok", st.running);
    $("mcpToggleBtn").textContent = st.running ? "Stop" : "Start";
    $("mcpToggleBtn").classList.toggle("btn-primary", !st.running);
    $("mcpToggleBtn").classList.toggle("btn-outline", st.running);
    $("mcpToggleBtn").disabled = busy;
    $("mcpPort").disabled = st.running || busy;
    $("mcpError").textContent = st.error || "";
    $("mcpCounts").textContent = st.tools + " tools, " + st.resources + " resources";
    renderLog();
  }

  async function startServer() {
    busy = true; refresh();
    try { await S.start(prefs.port); } catch (e) {}
    busy = false; refresh();
    $("mcpConfig").textContent = httpConfig();
  }
  async function toggle() {
    if (busy) return;
    if (!S.status().running) { await startServer(); return; }
    busy = true; refresh();
    try { await S.stop(); } catch (e) {}
    busy = false; refresh();
  }

  window.refreshMcpPanel = refresh;
  window.initResolveMcp = function () {
    var saved = loadUiPrefs().mcp;
    if (saved && typeof saved === "object") {
      prefs.autoStart = !!saved.autoStart;
      if (validPort(saved.port)) prefs.port = saved.port;
    }
    $("toolsMcpItem").hidden = false;
    $("mcpAutoStart").checked = prefs.autoStart;
    $("mcpPort").value = prefs.port;
    $("mcpConfig").textContent = httpConfig();
    $("mcpToggleBtn").addEventListener("click", toggle);
    $("mcpAutoStart").addEventListener("change", function () { prefs.autoStart = this.checked; save(); });
    $("mcpPort").addEventListener("change", function () {
      if (validPort(this.value)) { prefs.port = Number(this.value); save(); $("mcpError").textContent = ""; }
      else { this.value = prefs.port; $("mcpError").textContent = "The port must be a number from 1024 to 65535."; }
      $("mcpConfig").textContent = httpConfig();
    });
    $("mcpCopyHttp").addEventListener("click", function () { copy(httpConfig(), "HTTP"); });
    $("mcpCopyStdio").addEventListener("click", function () { copy(stdioConfig(), "Stdio"); });
    $("mcpClearLog").addEventListener("click", function () { S.clearLog(); lastLog = -1; renderLog(); });
    S.subscribe(function () { refresh(); });
    refresh();
    if (prefs.autoStart) startServer();
  };
})();
