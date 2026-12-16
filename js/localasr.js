var _lafs = cep_node.require("fs");
var _lapath = cep_node.require("path");
var _laos = cep_node.require("os");
var _lacp = cep_node.require("child_process");
var _lahttps = cep_node.require("https");
var _lahttp = cep_node.require("http");
var _lacrypto = cep_node.require("crypto");
var _lazlib = cep_node.require("zlib");

var LOCAL_AI_MANIFEST_URL = "https://github.com/l4km47/upasirasi/releases/download/local-ai/manifest.json";
var LOCAL_AI_SETTINGS_FILE = "sinhala_local_ai.json";
var LOCAL_AI_SPACE_MARGIN = 64 * 1024 * 1024;
var LOCAL_AI_BATCH = 80;

function _laDataDir() {
  try { return new CSInterface().getSystemPath(SystemPath.USER_DATA); } catch (e) { return _laos.homedir(); }
}
function _laSettingsPath() { return _lapath.join(_laDataDir(), LOCAL_AI_SETTINGS_FILE); }
function localAiSettings() {
  try { var s = JSON.parse(_lafs.readFileSync(_laSettingsPath(), "utf8")); return s && typeof s === "object" ? s : {}; } catch (e) { return {}; }
}
function _laSaveSettings(patch) {
  var s = localAiSettings();
  for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) s[k] = patch[k];
  try { _lafs.writeFileSync(_laSettingsPath(), JSON.stringify(s, null, 2)); } catch (e) {}
  return s;
}

function localAiDefaultDir() {
  if (_laos.platform() === "win32") {
    var base = process.env.LOCALAPPDATA || _lapath.join(_laos.homedir(), "AppData", "Local");
    return _lapath.join(base, "Upasirasi", "LocalAI");
  }
  return _lapath.join(_laos.homedir(), "Library", "Application Support", "Upasirasi", "LocalAI");
}
function localAiDir() { return localAiSettings().dir || ""; }

function localAiFolderFor(picked) {
  var p = String(picked || "");
  return /Upasirasi[\\\/]?LocalAI[\\\/]?$/i.test(p) || _lapath.basename(p) === "Upasirasi-LocalAI"
    ? p : _lapath.join(p, "Upasirasi-LocalAI");
}

function localAiPlatformKey() {
  var p = _laos.platform();
  return p === "darwin" ? "mac" : (p === "win32" ? "win" : "");
}

function _laExistingParent(p) {
  var cur = _lapath.resolve(p);
  for (var i = 0; i < 40; i++) {
    if (_lafs.existsSync(cur)) return cur;
    var up = _lapath.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return cur;
}

function localAiFreeSpace(dir, cb) {
  var target = _laExistingParent(dir);
  try {
    if (typeof _lafs.statfs === "function") {
      _lafs.statfs(target, function (err, st) {
        if (!err && st) { cb(st.bavail * st.bsize); return; }
        _laFreeSpaceShell(target, cb);
      });
      return;
    }
  } catch (e) {}
  _laFreeSpaceShell(target, cb);
}
function _laFreeSpaceShell(target, cb) {
  if (_laos.platform() === "win32") {
    var drive = (target.match(/^[A-Za-z]:/) || [""])[0].toUpperCase();
    localAiListDrives(function (drives) {
      var d = drives.filter(function (x) { return x.path.toUpperCase().indexOf(drive) === 0; })[0];
      cb(d ? d.free : null);
    });
    return;
  }
  _lacp.execFile("/bin/df", ["-k", target], { timeout: 8000 }, function (err, out) {
    if (err) { cb(null); return; }
    var line = String(out).trim().split("\n").pop().trim().split(/\s+/);
    var avail = parseInt(line[3], 10);
    cb(isFinite(avail) ? avail * 1024 : null);
  });
}

function localAiListDrives(cb) {
  if (_laos.platform() === "win32") {
    var ps = "Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -eq 2 -or $_.DriveType -eq 3 } | " +
      "Select-Object DeviceID,VolumeName,FreeSpace,Size | ConvertTo-Json -Compress";
    _lacp.execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { timeout: 15000, windowsHide: true }, function (err, out) {
      var list = [];
      if (!err) {
        try {
          var j = JSON.parse(String(out).trim() || "[]");
          if (!Array.isArray(j)) j = [j];
          list = j.map(function (d) {
            return { path: d.DeviceID + "\\", label: (d.VolumeName ? d.VolumeName + " " : "") + "(" + d.DeviceID + ")", free: +d.FreeSpace || 0, total: +d.Size || 0, system: /^C:/i.test(d.DeviceID) };
          });
        } catch (e) {}
      }
      if (list.length) { cb(list); return; }
      _lacp.execFile("wmic", ["logicaldisk", "where", "drivetype=2 or drivetype=3", "get", "caption,freespace,size,volumename", "/format:csv"], { timeout: 15000, windowsHide: true }, function (err2, out2) {
        var rows = String(out2 || "").trim().split(/\r?\n/).slice(1).filter(Boolean).map(function (l) { return l.split(","); });
        cb(rows.filter(function (r) { return r.length >= 5; }).map(function (r) {
          return { path: r[1] + "\\", label: (r[4] ? r[4] + " " : "") + "(" + r[1] + ")", free: +r[2] || 0, total: +r[3] || 0, system: /^C:/i.test(r[1]) };
        }));
      });
    });
    return;
  }
  _lacp.execFile("/bin/df", ["-k"], { timeout: 8000 }, function (err, out) {
    var list = [];
    String(out || "").trim().split("\n").slice(1).forEach(function (l) {
      var m = l.match(/^(\S+)\s+(\d+)\s+(\d+)\s+(\d+)\s+\S+\s+(?:\d+\s+\d+\s+\S+\s+)?(\/.*)$/);
      if (!m) return;
      var mount = m[5];
      if (!/^\/dev\//.test(m[1])) return;
      if (mount !== "/" && mount.indexOf("/Volumes/") !== 0) return;
      if (/^\/Volumes\/(Recovery|Preboot|VM|Update)/.test(mount)) return;
      list.push({ path: mount === "/" ? _laos.homedir() : mount, label: mount === "/" ? "Startup disk" : _lapath.basename(mount), free: (+m[4]) * 1024, total: (+m[2]) * 1024, system: mount === "/" });
    });
    cb(list);
  });
}

function localAiFormatBytes(n) {
  if (!(n >= 0)) return "?";
  if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1) + " GB";
  if (n >= 1e6) return Math.round(n / 1e6) + " MB";
  return Math.max(1, Math.round(n / 1e3)) + " KB";
}

var _laManifest = null;

function _laGet(url, opts, onRes, onErr, depth) {
  depth = depth || 0;
  if (depth > 6) { onErr(new Error("Too many redirects")); return; }
  var u;
  try { u = new URL(url); } catch (e) { onErr(e); return; }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && /^(127\.0\.0\.1|localhost)$/.test(u.hostname))) { onErr(new Error("Refusing non-HTTPS download: " + url)); return; }
  var lib = u.protocol === "https:" ? _lahttps : _lahttp;
  var req = lib.request({ hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, method: "GET", headers: Object.assign({ "User-Agent": "Upasirasi-LocalAI/1" }, opts.headers || {}) }, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      _laGet(new URL(res.headers.location, url).toString(), opts, onRes, onErr, depth + 1);
      return;
    }
    onRes(res, req);
  });
  req.on("error", onErr);
  req.setTimeout(opts.timeout || 30000, function () { req.destroy(new Error("Timed out")); });
  req.end();
  return req;
}

var _laSpeed = 0;
function localAiSpeedProbe(cb) {
  if (_laSpeed) { cb(_laSpeed); return; }
  localAiFetchManifest(function (err, m) {
    if (err) { cb(0); return; }
    var big = localAiModels(m).map(function (x) { return x.file; }).sort(function (a, b) { return b.size - a.size; })[0];
    if (!big) { cb(0); return; }
    var url, want = 3 * 1024 * 1024, got = 0, t0 = 0, done = false;
    try { url = new URL(big.urls[0], LOCAL_AI_MANIFEST_URL).toString(); } catch (e) { cb(0); return; }
    function end() {
      if (done) return; done = true;
      var secs = (Date.now() - t0) / 1000;
      _laSpeed = got > 256 * 1024 && secs > 0 ? got / secs : 0;
      cb(_laSpeed);
    }
    var req = _laGet(url, { headers: { Range: "bytes=0-" + (want - 1) }, timeout: 20000 }, function (res) {
      if (res.statusCode !== 200 && res.statusCode !== 206) { res.resume(); done = true; cb(0); return; }
      t0 = Date.now();
      res.on("data", function (c) { got += c.length; if (got >= want || Date.now() - t0 > 12000) { try { res.destroy(); } catch (e) {} end(); } });
      res.on("end", end);
      res.on("close", end);
    }, function () { if (!done) { done = true; cb(0); } });
  });
}
function localAiEta(bytes, speed) {
  if (!(bytes > 0)) return "";
  if (!(speed > 0)) return "";
  var s = bytes / speed;
  if (s < 60) return "under a minute";
  if (s < 3600) return "about " + Math.round(s / 60) + " min";
  var h = Math.floor(s / 3600), mi = Math.round((s % 3600) / 60);
  return "about " + h + " h" + (mi ? " " + mi + " min" : "");
}

function localAiFetchManifest(cb) {
  if (_laManifest) { cb(null, _laManifest); return; }
  _laGet(LOCAL_AI_MANIFEST_URL + "?t=" + Date.now(), { timeout: 20000 }, function (res) {
    if (res.statusCode !== 200) { res.resume(); cb(new Error("Couldn't get the download list (HTTP " + res.statusCode + ").")); return; }
    var chunks = [], size = 0;
    res.on("data", function (c) { size += c.length; if (size < 262144) chunks.push(c); });
    res.on("end", function () {
      try {
        var m = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!m || !m.version || !m.files) throw new Error("bad manifest");
        _laManifest = m; cb(null, m);
      } catch (e) { cb(new Error("The download list is damaged. Please try again later.")); }
    });
  }, function (e) { cb(new Error("Couldn't reach the download server: " + e.message)); });
}

function _laValidFile(f) {
  return !!(f && /^[A-Za-z0-9._-]+$/.test(f.name) && f.size > 0 && /^[0-9a-f]{64}$/.test(f.sha256) && Array.isArray(f.urls) && f.urls.length);
}
var _LA_V1_MODEL = "ggml-si-small-q8_0.bin";

function localAiModels(m) {
  if (Array.isArray(m.models) && m.models.length) {
    return m.models.filter(function (x) { return x && /^[a-z0-9_-]+$/.test(x.id) && _laValidFile(x.file); });
  }
  var v1 = (m.files.common || []).filter(function (f) { return f && f.name === _LA_V1_MODEL; })[0];
  return v1 ? [{ id: "standard", label: "Standard", note: "", file: v1 }] : [];
}
function _laModelById(m, id) {
  var list = localAiModels(m);
  return list.filter(function (x) { return x.id === id; })[0] || list[0] || null;
}

function _laFilesFor(m, modelId) {
  var key = localAiPlatformKey(), model = _laModelById(m, modelId);
  var list = (m.files.common || []).filter(function (f) { return f && f.name !== _LA_V1_MODEL; }).concat(m.files[key] || []);
  if (model) list = list.concat([model.file]);
  return list.filter(_laValidFile).map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256, urls: f.urls, exec: !!f.exec }; });
}
function localAiDownloadSize(m, modelId) { return _laFilesFor(m, modelId).reduce(function (a, f) { return a + f.size; }, 0); }

function localAiStatus() {
  var s = localAiSettings();
  var dir = s.dir || "";
  var files = s.files || [];
  var model = s.model && s.model.file ? s.model : { id: "standard", label: "Standard", file: _LA_V1_MODEL };
  if (!dir || !files.length) return { installed: false, dir: dir, version: "", missing: [], model: null };
  var missing = files.filter(function (f) {
    try { return _lafs.statSync(_lapath.join(dir, f.name)).size !== f.size; } catch (e) { return true; }
  }).map(function (f) { return f.name; });
  return { installed: missing.length === 0, dir: dir, version: s.version || "", missing: missing, model: model,
    bytes: files.reduce(function (a, f) { return a + f.size; }, 0) };
}

function _laSha256File(p, cb) {
  var h = _lacrypto.createHash("sha256");
  var st = _lafs.createReadStream(p);
  st.on("data", function (c) { h.update(c); });
  st.on("error", function (e) { cb(e); });
  st.on("end", function () { cb(null, h.digest("hex")); });
}

function _laMkdirp(d) {
  if (_lafs.existsSync(d)) return;
  _laMkdirp(_lapath.dirname(d));
  _lafs.mkdirSync(d);
}

var _laDownload = null;

function localAiInstall(pickedDir, opts, done) {
  opts = opts || {};
  if (_laDownload) { done(new Error("A download is already running.")); return; }
  if (!localAiPlatformKey()) { done(new Error("Offline transcription works on macOS and Windows only.")); return; }
  var dir = localAiFolderFor(pickedDir);
  var state = _laDownload = { cancelled: false, req: null };
  function finish(err, st) { _laDownload = null; done(err, st); }

  localAiFetchManifest(function (err, m) {
    if (err) { finish(err); return; }
    var model = _laModelById(m, opts.modelId);
    if (!model) { finish(new Error("The download list has no speech model.")); return; }
    var files = _laFilesFor(m, model.id);
    var prev = localAiSettings();
    if (!files.length) { finish(new Error("Offline transcription isn't available for this computer yet.")); return; }
    try { _laMkdirp(dir); } catch (e) { finish(new Error("Can't create the folder " + dir + " (" + e.message + "). Choose another folder.")); return; }
    try { var probe = _lapath.join(dir, ".write-test"); _lafs.writeFileSync(probe, "x"); _lafs.unlinkSync(probe); }
    catch (e2) { finish(new Error("This folder can't be written to. Choose another folder or drive.")); return; }

    var total = 0, have = 0;
    files.forEach(function (f) {
      total += f.size;
      var full = _lapath.join(dir, f.name);
      try { if (_lafs.statSync(full).size === f.size) { have += f.size; f._done = true; return; } } catch (e) {}
      try { have += Math.min(f.size, _lafs.statSync(full + ".part").size); } catch (e) {}
    });
    localAiFreeSpace(dir, function (free) {
      var need = total - have;
      if (free !== null && free < need + LOCAL_AI_SPACE_MARGIN) {
        var e = new Error("Not enough free space on this drive: " + localAiFormatBytes(need) + " needed, " + localAiFormatBytes(free) + " free. Choose a folder on another drive.");
        e.code = "no_space"; finish(e); return;
      }
      var doneBytes = have, t0 = Date.now(), startBytes = have;
      function report(name) {
        var secs = (Date.now() - t0) / 1000;
        if (opts.onProgress) opts.onProgress({ done: doneBytes, total: total, file: name, speed: secs > 1 ? (doneBytes - startBytes) / secs : 0 });
      }
      var i = -1;
      (function next() {
        if (state.cancelled) { finish(Object.assign(new Error("Download cancelled."), { code: "cancelled" })); return; }
        i++;
        if (i >= files.length) {
          _laSaveSettings({ dir: dir, version: m.version, files: files.map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256, exec: !!f.exec }; }),
            model: { id: model.id, label: model.label, file: model.file.name, languages: model.languages || "si", dtw: model.dtw || "small" }, installedAt: Date.now() });
          if (prev.dir === dir && prev.model && prev.model.file && prev.model.file !== model.file.name) {
            try { _lafs.unlinkSync(_lapath.join(dir, prev.model.file)); } catch (e) {}
          } else if (prev.dir === dir && !prev.model && model.file.name !== _LA_V1_MODEL) {
            try { _lafs.unlinkSync(_lapath.join(dir, _LA_V1_MODEL)); } catch (e) {}
          }
          finish(null, localAiStatus());
          return;
        }
        var f = files[i];
        if (f._done) { next(); return; }
        _laFetchFile(f, dir, state, function (delta) { doneBytes += delta; report(f.name); }, function (err2) {
          if (err2) { finish(err2); return; }
          next();
        });
      })();
    });
  });
}

function _laFetchFile(f, dir, state, onBytes, cbOnce) {
  var full = _lapath.join(dir, f.name), part = full + ".part";
  var u = 0, called = false;
  function cb(err) { if (called) return; called = true; cbOnce(err); }
  function cancelled() { return Object.assign(new Error("Download cancelled."), { code: "cancelled" }); }
  (function attempt(lastErr) {
    if (called) return;
    if (state.cancelled) { cb(Object.assign(new Error("Download cancelled."), { code: "cancelled" })); return; }
    if (u >= f.urls.length) { cb(lastErr || new Error("Download failed.")); return; }
    var url;
    try { url = new URL(f.urls[u++], LOCAL_AI_MANIFEST_URL).toString(); } catch (e) { attempt(e); return; }
    var already = 0;
    try { already = _lafs.statSync(part).size; } catch (e) {}
    if (already > f.size) { try { _lafs.unlinkSync(part); } catch (e) {} already = 0; }
    if (already === f.size) { verify(); return; }
    if (state.cancelled) { cb(cancelled()); return; }
    var headers = already > 0 ? { Range: "bytes=" + already + "-" } : {};
    var settled = false;
    function retry(e) { if (settled) return; settled = true; if (state.cancelled) cb(cancelled()); else attempt(e); }
    state.req = _laGet(url, { headers: headers, timeout: 60000 }, function (res) {
      var resume = res.statusCode === 206;
      if (res.statusCode !== 200 && !resume) { res.resume(); retry(new Error("Download failed (HTTP " + res.statusCode + ")")); return; }
      if (!resume && already > 0) { onBytes(-already); already = 0; }
      var out = _lafs.createWriteStream(part, { flags: resume ? "a" : "w" });
      var failed = false, ended = false;
      res.on("data", function (c) {
        if (state.cancelled) { if (!failed) { failed = true; res.unpipe(out); out.end(); res.destroy(); } return; }
        onBytes(c.length);
      });
      res.on("end", function () { ended = true; });
      function broken() { if (ended) return; failed = true; try { res.unpipe(out); } catch (x) {} out.end(); }
      res.on("aborted", broken);
      res.on("error", broken);
      res.on("close", broken);
      out.on("error", function (e) {
        if (settled) return;
        try { res.destroy(); } catch (x) {}
        if (failed || state.cancelled) { retry(e); return; }
        settled = true; failed = true;
        cb(new Error("Couldn't write to the disk: " + e.message));
      });
      out.on("close", function () {
        if (settled) return;
        if (failed || !ended) { retry(new Error("The connection dropped.")); return; }
        settled = true;
        verify();
      });
      res.pipe(out);
    }, function (e) { retry(e); });

    function verify() {
      _laSha256File(part, function (err, hex) {
        if (err || hex !== f.sha256) {
          var sz = 0; try { sz = _lafs.statSync(part).size; } catch (e) {}
          try { _lafs.unlinkSync(part); } catch (e) {}
          onBytes(-sz);
          attempt(new Error("The downloaded file " + f.name + " was damaged. Trying again\u2026"));
          return;
        }
        try {
          if (_lafs.existsSync(full)) _lafs.unlinkSync(full);
          _lafs.renameSync(part, full);
          if (f.exec) _lafs.chmodSync(full, 493);
        } catch (e) { cb(e); return; }
        cb(null);
      });
    }
  })(null);
}

var LOCAL_AI_GPU_DIR = "cuda";
var LOCAL_AI_GPU_MIN_DRIVER = 528.33;
var _laGpuInfo = null, _laGpuLast = null;

function localAiGpuDetect(cb) {
  if (_laGpuInfo) { cb(_laGpuInfo); return; }
  var info = { nvidia: false, name: "", driver: 0, vramMB: 0, driverOk: false, supported: _laos.platform() === "win32" };
  if (!info.supported) { _laGpuInfo = info; cb(info); return; }
  var sys32 = _lapath.join(process.env.SystemRoot || "C:\\Windows", "System32");
  info.nvidia = _lafs.existsSync(_lapath.join(sys32, "nvcuda.dll"));
  if (!info.nvidia) { _laGpuInfo = info; cb(info); return; }
  var smi = _lapath.join(sys32, "nvidia-smi.exe");
  if (!_lafs.existsSync(smi)) smi = "nvidia-smi";
  _lacp.execFile(smi, ["--query-gpu=name,driver_version,memory.total", "--format=csv,noheader,nounits"], { windowsHide: true, timeout: 15000 }, function (err, out) {
    if (!err) {
      var row = String(out).split(/\r?\n/)[0].split(",").map(function (x) { return x.trim(); });
      info.name = row[0] || ""; info.driver = parseFloat(row[1]) || 0; info.vramMB = parseInt(row[2], 10) || 0;
    }
    info.driverOk = !info.driver || info.driver >= LOCAL_AI_GPU_MIN_DRIVER;
    _laGpuInfo = info; cb(info);
  });
}

function _laGzFiles(list) {
  return (list || []).filter(function (f) {
    return _laValidFile(f) && f.gz && f.gz.size > 0 && /^[0-9a-f]{64}$/.test(f.gz.sha256);
  });
}
function localAiGpuFiles(m) { return _laGzFiles(m && m.files && m.files.win_cuda); }
function localAiGpuDownloadSize(m) { return localAiGpuFiles(m).reduce(function (a, f) { return a + f.gz.size; }, 0); }
function localAiGpuDiskSize(m) { return localAiGpuFiles(m).reduce(function (a, f) { return a + f.size; }, 0); }

function localAiGpuStatus() {
  var s = localAiSettings(), g = s.gpu || {};
  var dir = s.dir ? _lapath.join(s.dir, LOCAL_AI_GPU_DIR) : "";
  var files = g.files || [];
  if (!dir || !files.length) return { installed: false, dir: dir, enabled: g.enabled !== false, last: _laGpuLast };
  var missing = files.filter(function (f) {
    try { return _lafs.statSync(_lapath.join(dir, f.name)).size !== f.size; } catch (e) { return true; }
  });
  return { installed: !missing.length, dir: dir, enabled: g.enabled !== false, last: _laGpuLast,
    bytes: files.reduce(function (a, f) { return a + f.size; }, 0) };
}
function localAiGpuReady() { var g = localAiGpuStatus(); return g.installed && g.enabled; }
function localAiGpuSetEnabled(on) {
  var g = localAiSettings().gpu || {};
  _laSaveSettings({ gpu: { files: g.files || [], version: g.version || "", enabled: !!on } });
}

function _laGunzip(src, dst, f, cb) {
  var h = _lacrypto.createHash("sha256"), size = 0, done = false;
  function end(err) { if (done) return; done = true; cb(err); }
  var input = _lafs.createReadStream(src), gz = _lazlib.createGunzip(), out = _lafs.createWriteStream(dst + ".part");
  gz.on("data", function (c) { h.update(c); size += c.length; });
  [input, gz, out].forEach(function (s) { s.on("error", end); });
  out.on("close", function () {
    if (done) return;
    if (size !== f.size || h.digest("hex") !== f.sha256) {
      try { _lafs.unlinkSync(dst + ".part"); } catch (e) {}
      end(new Error("The unpacked file " + f.name + " doesn't match. Try again."));
      return;
    }
    try {
      if (_lafs.existsSync(dst)) _lafs.unlinkSync(dst);
      _lafs.renameSync(dst + ".part", dst);
      _lafs.unlinkSync(src);
    } catch (e) { end(e); return; }
    end(null);
  });
  input.pipe(gz).pipe(out);
}

function localAiInstallGpu(opts, done) {
  opts = opts || {};
  if (_laDownload) { done(new Error("A download is already running.")); return; }
  var st = localAiStatus();
  if (!st.installed) { done(new Error("Download offline transcription first, then the GPU speed-up.")); return; }
  var dir = _lapath.join(st.dir, LOCAL_AI_GPU_DIR);
  var state = _laDownload = { cancelled: false, req: null };
  function finish(err, r) { _laDownload = null; done(err, r); }
  localAiFetchManifest(function (err, m) {
    if (err) { finish(err); return; }
    var files = localAiGpuFiles(m);
    if (!files.length) { finish(new Error("The GPU speed-up isn't available yet.")); return; }
    try { _laMkdirp(dir); } catch (e) { finish(e); return; }
    _laFetchGzGroup(files, dir, state, opts.onProgress, function (err2) {
      if (err2) { finish(err2); return; }
      var prev = localAiSettings().gpu || {};
      _laSaveSettings({ gpu: { files: files.map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256 }; }),
        version: m.version, enabled: prev.enabled !== false } });
      _laGpuLast = null;
      finish(null, localAiGpuStatus());
    });
  });
}

function _laFetchGzGroup(files, dir, state, onProgress, cb) {
  var total = files.reduce(function (a, f) { return a + f.gz.size; }, 0);
  var unpacked = files.reduce(function (a, f) { return a + f.size; }, 0);
  var doneBytes = 0, t0 = Date.now(), startBytes = 0;
  files.forEach(function (f) {
    var full = _lapath.join(dir, f.name);
    f._done = false;
    try { if (_lafs.statSync(full).size === f.size) { f._done = true; doneBytes += f.gz.size; return; } } catch (e) {}
    try { doneBytes += Math.min(f.gz.size, _lafs.statSync(full + ".gz.part").size); } catch (e) {}
  });
  startBytes = doneBytes;
  localAiFreeSpace(dir, function (free) {
    var need = unpacked + total - doneBytes;
    if (free !== null && free < need + LOCAL_AI_SPACE_MARGIN) {
      cb(Object.assign(new Error("Not enough free space: " + localAiFormatBytes(need) + " needed, " + localAiFormatBytes(free) + " free."), { code: "no_space" }));
      return;
    }
    function report(name) {
      var secs = (Date.now() - t0) / 1000;
      if (onProgress) onProgress({ done: doneBytes, total: total, file: name, speed: secs > 1 ? (doneBytes - startBytes) / secs : 0 });
    }
    var i = -1;
    (function next() {
      if (state.cancelled) { cb(Object.assign(new Error("Download cancelled."), { code: "cancelled" })); return; }
      i++;
      if (i >= files.length) { cb(null); return; }
      var f = files[i];
      if (f._done) { next(); return; }
      var gzf = { name: f.name + ".gz", size: f.gz.size, sha256: f.gz.sha256, urls: f.urls, exec: false };
      _laFetchFile(gzf, dir, state, function (delta) { doneBytes += delta; report(f.name); }, function (err2) {
        if (err2) { cb(err2); return; }
        report(f.name);
        _laGunzip(_lapath.join(dir, gzf.name), _lapath.join(dir, f.name), f, function (err3) {
          if (err3) { cb(err3); return; }
          next();
        });
      });
    })();
  });
}

function localAiRemoveGpu() {
  var s = localAiSettings(), g = s.gpu || {};
  if (s.dir) {
    var dir = _lapath.join(s.dir, LOCAL_AI_GPU_DIR);
    (g.files || []).forEach(function (f) {
      ["", ".part", ".gz", ".gz.part"].forEach(function (ext) { try { _lafs.unlinkSync(_lapath.join(dir, f.name + ext)); } catch (e) {} });
    });
    try { if (!_lafs.readdirSync(dir).length) _lafs.rmdirSync(dir); } catch (e) {}
  }
  _laSaveSettings({ gpu: { files: [], version: "", enabled: g.enabled !== false } });
  _laGpuLast = null;
}

function localAiCancelDownload() {
  if (!_laDownload) return;
  _laDownload.cancelled = true;
  try { if (_laDownload.req) _laDownload.req.destroy(); } catch (e) {}
}
function localAiIsDownloading() { return !!_laDownload; }

function localAiRemove() {
  var s = localAiSettings();
  var keep = {};
  if (s.vt && s.vt.dir === s.dir) (s.vt.files || []).forEach(function (f) { keep[f.name] = true; });
  if (s.dir) {
    (s.files || []).forEach(function (f) {
      if (keep[f.name]) return;
      ["", ".part"].forEach(function (ext) { try { _lafs.unlinkSync(_lapath.join(s.dir, f.name + ext)); } catch (e) {} });
    });
    try { if (!_lafs.readdirSync(s.dir).length) _lafs.rmdirSync(s.dir); } catch (e) {}
  }
  try { localAiRemoveGpu(); } catch (e) {}
  _laSaveSettings({ dir: "", files: [], version: "", model: null, gpu: null });
}

function _laVtFiles(m) {
  var key = localAiPlatformKey();
  return (m.files.common || []).filter(function (f) { return f && f.name !== _LA_V1_MODEL; }).concat(m.files[key] || [])
    .filter(_laValidFile).map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256, urls: f.urls, exec: !!f.exec }; });
}

function _laFilesPresent(dir, files) {
  return !!dir && !!(files && files.length) && files.every(function (f) {
    try { return _lafs.statSync(_lapath.join(dir, f.name)).size === f.size; } catch (e) { return false; }
  });
}

function localAiVoiceTimingDir() {
  var s = localAiSettings();
  var full = localAiStatus();
  if (full.installed && _lafs.existsSync(_lapath.join(full.dir, "ggml-silero-v5.1.2.bin")) && _lafs.existsSync(_laBin(full.dir, "whisper-vad-speech-segments"))) return full.dir;
  if (s.vt && _laFilesPresent(s.vt.dir, s.vt.files) && _lafs.existsSync(_laBin(s.vt.dir, "whisper-vad-speech-segments"))) return s.vt.dir;
  return "";
}
function localAiVoiceTimingReady() { return !!localAiVoiceTimingDir(); }

var LOCAL_AI_SPK_DIR = "speakers";
var LOCAL_AI_SPK_EXE = "sherpa-onnx-offline-speaker-diarization";
var LOCAL_AI_SPK_SEG = "pyannote-segmentation-3.0.int8.onnx";
var LOCAL_AI_SPK_EMB = "3dspeaker-campplus-zh-en-advanced.onnx";

function localAiSpeakerFiles(m) {
  if (_laos.platform() !== "win32") return [];
  return _laGzFiles(m && m.files && m.files.win_diar);
}
function localAiSpeakersDir() {
  var s = localAiSettings();
  if (!s.spk || !_laFilesPresent(s.spk.dir, s.spk.files)) return "";
  return _lafs.existsSync(_laBin(s.spk.dir, LOCAL_AI_SPK_EXE)) ? s.spk.dir : "";
}
function localAiSpeakersReady() { return !!localAiSpeakersDir(); }
function localAiSpeakersSupported() { return _laos.platform() === "win32"; }
function localAiVoiceDetectionReady() {
  return localAiVoiceTimingReady() && (!localAiSpeakersSupported() || localAiSpeakersReady());
}
function _laVoiceNeeds(m) {
  var vt = localAiVoiceTimingReady() ? [] : _laVtFiles(m);
  var spk = localAiSpeakersReady() ? [] : localAiSpeakerFiles(m);
  return { vt: vt, spk: spk, size: vt.reduce(function (a, f) { return a + f.size; }, 0) + spk.reduce(function (a, f) { return a + f.gz.size; }, 0) };
}
function localAiVoiceTimingSize(m) { return _laVoiceNeeds(m).size; }

function localAiInstallVoiceTiming(opts, done) {
  opts = opts || {};
  if (_laDownload) { done(new Error("A download is already running.")); return; }
  if (!localAiPlatformKey()) { done(new Error("Voice detection works on macOS and Windows only.")); return; }
  var cur = localAiSettings();
  var dir = cur.dir || (cur.vt && cur.vt.dir) || localAiFolderFor(opts.dir || localAiDefaultDir());
  var state = _laDownload = { cancelled: false, req: null };
  function finish(err, st) { _laDownload = null; done(err, st); }
  localAiFetchManifest(function (err, m) {
    if (err) { finish(err); return; }
    var need = _laVoiceNeeds(m), files = need.vt;
    if (files.length && !files.some(function (f) { return /^whisper-vad-speech-segments/.test(f.name); })) { finish(new Error("Voice detection isn't available for this computer yet.")); return; }
    try { _laMkdirp(dir); } catch (e) { finish(new Error("Can't create the folder " + dir + " (" + e.message + ").")); return; }
    var total = need.size, doneBytes = 0;
    files.forEach(function (f) {
      try { if (_lafs.statSync(_lapath.join(dir, f.name)).size === f.size) { doneBytes += f.size; f._done = true; } } catch (e) {}
    });
    var i = -1, t0 = Date.now(), startBytes = doneBytes;
    function progress(name) {
      var secs = (Date.now() - t0) / 1000;
      if (opts.onProgress) opts.onProgress({ done: doneBytes, total: total, file: name, speed: secs > 1 ? (doneBytes - startBytes) / secs : 0 });
    }
    function speakers() {
      if (!need.spk.length) { finish(null, { dir: dir }); return; }
      var sdir = _lapath.join(dir, LOCAL_AI_SPK_DIR), base = doneBytes;
      try { _laMkdirp(sdir); } catch (e) { finish(e); return; }
      _laFetchGzGroup(need.spk, sdir, state, function (p) { doneBytes = base + p.done; progress(p.file); }, function (err3) {
        if (err3) { finish(err3); return; }
        _laSaveSettings({ spk: { dir: sdir, version: m.version, files: need.spk.map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256 }; }) } });
        finish(null, { dir: dir });
      });
    }
    (function next() {
      if (state.cancelled) { finish(Object.assign(new Error("Download cancelled."), { code: "cancelled" })); return; }
      i++;
      if (i >= files.length) {
        if (files.length) _laSaveSettings({ vt: { dir: dir, version: m.version, files: files.map(function (f) { return { name: f.name, size: f.size, sha256: f.sha256, exec: !!f.exec }; }), installedAt: Date.now() } });
        speakers();
        return;
      }
      var f = files[i];
      if (f._done) { next(); return; }
      _laFetchFile(f, dir, state, function (delta) { doneBytes += delta; progress(f.name); }, function (err2) { if (err2) { finish(err2); return; } next(); });
    })();
  });
}

function localAiRemoveVoiceTiming() {
  var s = localAiSettings();
  if (s.spk && s.spk.dir) {
    (s.spk.files || []).forEach(function (f) {
      ["", ".part", ".gz", ".gz.part"].forEach(function (ext) { try { _lafs.unlinkSync(_lapath.join(s.spk.dir, f.name + ext)); } catch (e) {} });
    });
    try { if (!_lafs.readdirSync(s.spk.dir).length) _lafs.rmdirSync(s.spk.dir); } catch (e) {}
    _laSaveSettings({ spk: null });
  }
  if (!s.vt) return;
  var keep = {};
  if (s.dir === s.vt.dir) (s.files || []).forEach(function (f) { keep[f.name] = true; });
  (s.vt.files || []).forEach(function (f) {
    if (keep[f.name]) return;
    ["", ".part"].forEach(function (ext) { try { _lafs.unlinkSync(_lapath.join(s.vt.dir, f.name + ext)); } catch (e) {} });
  });
  try { if (!_lafs.readdirSync(s.vt.dir).length) _lafs.rmdirSync(s.vt.dir); } catch (e) {}
  _laSaveSettings({ vt: null });
}

function _laSpeakers(dir, wav, cb) {
  var threads = Math.max(1, Math.min(4, (_laos.cpus() || []).length || 1));
  var args = ["--segmentation.pyannote-model=" + _lapath.join(dir, LOCAL_AI_SPK_SEG), "--embedding.model=" + _lapath.join(dir, LOCAL_AI_SPK_EMB),
    "--clustering.cluster-threshold=0.5", "--min-duration-on=0.2", "--min-duration-off=0.3", "--segmentation.num-threads=" + threads, "--embedding.num-threads=" + threads, wav];
  _laRun(_laBin(dir, LOCAL_AI_SPK_EXE), args, dir, null, function (err, out, se) {
    if (err) { cb(err); return; }
    var turns = [], ids = {}, n = 0, m, re = /^\s*([\d.]+)\s+--\s+([\d.]+)\s+(speaker_\d+)\s*$/gm, all = String(out) + "\n" + String(se);
    while ((m = re.exec(all))) {
      if (!ids[m[3]]) ids[m[3]] = "S" + (++n);
      var s0 = +m[1], e0 = +m[2];
      if (e0 > s0) turns.push({ s: s0, e: e0, spk: ids[m[3]] });
    }
    turns.sort(function (a, b) { return a.s - b.s; });
    cb(null, turns);
  });
}

function localAiVoiceInfo(wav, cb, keepWav) {
  var vdir = localAiVoiceTimingDir(), sdir = localAiSpeakersDir();
  if (!vdir && !sdir) { cb(null, { spans: null, turns: null }); return; }
  var tmp = _lapath.join(_laos.tmpdir(), "upasirasi_vt_" + Date.now() + ".wav");
  try { _laConvertTo16k(wav, tmp); } catch (e) { cb(e); return; }
  _laCancelled = false;
  var info = { spans: null, turns: null, errors: [], wav16: keepWav ? tmp : null };
  function done() { if (!keepWav) { try { _lafs.unlinkSync(tmp); } catch (e) {} } cb(null, info); }
  function spk() {
    if (!sdir) { done(); return; }
    _laSpeakers(sdir, tmp, function (err, turns) {
      if (err) { if (err.code === "cancelled") { try { _lafs.unlinkSync(tmp); } catch (e) {} cb(err); return; } info.errors.push("speakers: " + err.message); }
      else info.turns = turns;
      done();
    });
  }
  if (!vdir) { spk(); return; }
  _laVad(vdir, tmp, function (err, segs) {
    if (err) { if (err.code === "cancelled") { try { _lafs.unlinkSync(tmp); } catch (e) {} cb(err); return; } info.errors.push("timing: " + err.message); }
    else info.spans = segs || [];
    spk();
  }, { vt: 0.5, vsd: 250, vmsd: 100, vp: 30 });
}

function localAiSpeechSpans(wav, cb) {
  localAiVoiceInfo(wav, function (err, info) { cb(err, info ? info.spans : null); });
}

function _laReadWavInfo(fd) {
  var head = Buffer.alloc(12);
  _lafs.readSync(fd, head, 0, 12, 0);
  if (head.toString("ascii", 0, 4) !== "RIFF" || head.toString("ascii", 8, 12) !== "WAVE") throw new Error("The exported audio isn't a WAV file.");
  var pos = 12, fmt = null, dataOff = 0, dataLen = 0, hdr = Buffer.alloc(8);
  for (var guard = 0; guard < 64; guard++) {
    if (_lafs.readSync(fd, hdr, 0, 8, pos) < 8) break;
    var id = hdr.toString("ascii", 0, 4), len = hdr.readUInt32LE(4);
    if (id === "fmt ") {
      var b = Buffer.alloc(Math.min(len, 40));
      _lafs.readSync(fd, b, 0, b.length, pos + 8);
      var tag = b.readUInt16LE(0);
      if (tag === 0xFFFE && b.length >= 26) tag = b.readUInt16LE(24);
      fmt = { tag: tag, channels: b.readUInt16LE(2), rate: b.readUInt32LE(4), bits: b.readUInt16LE(14) };
    } else if (id === "data") {
      dataOff = pos + 8; dataLen = len;
      var rest = _lafs.fstatSync(fd).size - dataOff;
      if (!dataLen || dataLen > rest) dataLen = rest;
      break;
    }
    pos += 8 + len + (len & 1);
  }
  if (!fmt || !dataOff) throw new Error("The exported WAV has no audio data.");
  if (!((fmt.tag === 1 && (fmt.bits === 16 || fmt.bits === 24 || fmt.bits === 32)) || (fmt.tag === 3 && fmt.bits === 32))) {
    throw new Error("Unsupported WAV format (" + fmt.bits + "-bit, type " + fmt.tag + "). Use a 16-bit or 24-bit PCM preset.");
  }
  fmt.dataOff = dataOff; fmt.dataLen = dataLen;
  return fmt;
}

function _laWavHeader(nBytes) {
  var h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + nBytes, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(nBytes, 40);
  return h;
}

function _laConvertTo16k(src, dst) {
  var fd = _lafs.openSync(src, "r");
  try {
    var f = _laReadWavInfo(fd);
    var bps = f.bits / 8, frame = bps * f.channels, inRate = f.rate;
    var ratio = inRate / 16000;
    var taps = 63, half = (taps - 1) / 2, fc = Math.min(0.5, 7200 / inRate), h = new Float64Array(taps), sum = 0;
    for (var t = 0; t < taps; t++) {
      var x = t - half;
      var sinc = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
      var w = 0.42 - 0.5 * Math.cos(2 * Math.PI * t / (taps - 1)) + 0.08 * Math.cos(4 * Math.PI * t / (taps - 1));
      h[t] = sinc * w; sum += h[t];
    }
    for (t = 0; t < taps; t++) h[t] /= sum;
    var useFilter = inRate > 16000;

    var out = _lafs.openSync(dst, "w");
    _lafs.writeSync(out, _laWavHeader(0));
    var framesTotal = Math.floor(f.dataLen / frame);
    var CH = 65536, inBuf = Buffer.alloc(CH * frame);
    var hist = new Float64Array(taps);
    var hpos = 0, inIndex = 0;
    var prevY = 0, curY = 0;
    var nextOut = 0;
    var outCount = 0;
    var outBuf = Buffer.alloc(Math.ceil(CH / ratio + 8) * 2);
    for (var read = 0; read < framesTotal;) {
      var n = Math.min(CH, framesTotal - read);
      var got = _lafs.readSync(fd, inBuf, 0, n * frame, f.dataOff + read * frame);
      n = Math.floor(got / frame);
      if (n <= 0) break;
      var o = 0;
      for (var i = 0; i < n; i++) {
        var base = i * frame, s = 0;
        for (var c = 0; c < f.channels; c++) {
          var p = base + c * bps;
          s += f.tag === 3 ? inBuf.readFloatLE(p)
            : (bps === 2 ? inBuf.readInt16LE(p) / 32768 : (bps === 3 ? inBuf.readIntLE(p, 3) / 8388608 : inBuf.readInt32LE(p) / 2147483648));
        }
        s /= f.channels;
        var y = s;
        if (useFilter) {
          hist[hpos] = s;
          y = 0;
          for (var k = 0, j = hpos; k < taps; k++) { y += h[k] * hist[j]; j = j === 0 ? taps - 1 : j - 1; }
          hpos = hpos === taps - 1 ? 0 : hpos + 1;
        }
        prevY = curY; curY = y; inIndex++;
        while (nextOut <= inIndex - 1) {
          var frac = nextOut - (inIndex - 2);
          var v = inIndex < 2 ? curY : prevY + (curY - prevY) * Math.max(0, Math.min(1, frac));
          v = Math.max(-1, Math.min(1, v * 1.0));
          outBuf.writeInt16LE(Math.round(v * 32767), o); o += 2;
          nextOut += ratio;
          if (o >= outBuf.length - 2) { _lafs.writeSync(out, outBuf, 0, o); outCount += o / 2; o = 0; }
        }
      }
      if (o) { _lafs.writeSync(out, outBuf, 0, o); outCount += o / 2; }
      read += n;
    }
    _lafs.writeSync(out, _laWavHeader(outCount * 2), 0, 44, 0);
    _lafs.closeSync(out);
    return outCount / 16000;
  } finally { _lafs.closeSync(fd); }
}

var _laProc = null, _laCancelled = false;

function localAiCancelTranscription() {
  _laCancelled = true;
  try { if (_laProc) _laProc.kill(); } catch (e) {}
}

function _laBin(dir, name) { return _lapath.join(dir, name + (_laos.platform() === "win32" ? ".exe" : "")); }

function _laRun(bin, args, cwd, onLine, cb) {
  var proc;
  try { proc = _lacp.spawn(bin, args, { cwd: cwd, windowsHide: true }); }
  catch (e) { cb(e); return; }
  _laProc = proc;
  var out = "", err = "", lineBuf = "";
  function feed(chunk, isErr) {
    var s = chunk.toString("utf8");
    if (isErr) { err += s; if (err.length > 200000) err = err.slice(-100000); } else out += s;
    if (onLine) { lineBuf += s; var parts = lineBuf.split(/\r?\n/); lineBuf = parts.pop(); parts.forEach(onLine); }
  }
  proc.stdout.on("data", function (c) { feed(c, false); });
  proc.stderr.on("data", function (c) { feed(c, true); });
  proc.on("error", function (e) { _laProc = null; cb(e); });
  proc.on("close", function (code) {
    _laProc = null;
    if (_laCancelled) { cb(Object.assign(new Error("Transcription cancelled."), { code: "cancelled" })); return; }
    if (code !== 0) { var e = new Error("The offline engine stopped (code " + code + "). " + err.split(/\r?\n/).filter(Boolean).slice(-2).join(" ")); e.stderr = err; cb(e); return; }
    cb(null, out, err);
  });
}

function _laVad(dir, wav, cb, tune) {
  tune = tune || {};
  var args = ["-vm", _lapath.join(dir, "ggml-silero-v5.1.2.bin"), "-f", wav,
    "-vt", String(tune.vt || 0.5), "-vsd", String(tune.vsd || 250), "-vmsd", String(tune.vmsd || 6), "-vp", String(tune.vp || 120)];
  _laRun(_laBin(dir, "whisper-vad-speech-segments"), args, dir, null, function (err, out, se) {
    if (err) { cb(err); return; }
    if (/unknown argument|usage:/i.test(String(se)) && !/Speech segment/.test(String(out))) { cb(new Error("The speech detector rejected its options.")); return; }
    var segs = [], m, re = /Speech segment \d+: start = ([\d.]+), end = ([\d.]+)/g, all = String(out) + "\n" + String(se);
    while ((m = re.exec(all))) segs.push({ s: +m[1] / 100, e: +m[2] / 100 });
    if (!segs.length) {
      var re2 = /VAD segment \d+: start = ([\d.]+), end = ([\d.]+)/g;
      while ((m = re2.exec(all))) segs.push({ s: +m[1], e: +m[2] });
    }
    cb(null, segs);
  });
}

var _LA_SINHALA = /[඀-෿]/;
var _LA_LATIN = /[A-Za-z]/;
var _LA_WHISPER_LANGS = ("en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt " +
  "la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi " +
  "lo uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su yue").split(" ");
var _LA_LANG_ALIAS = { "zh-CN": "zh", "zh-TW": "zh", "fil": "tl", "jv": "jw", "iw": "he", "nb": "no" };
var _LA_NO_SPACE = /^(zh|ja|th|lo|my|km|bo|yue)$/;

function localAiWhisperLang(code) {
  code = String(code || "");
  if (!code || code === "auto") return "auto";
  var w = _LA_LANG_ALIAS[code] || code.split("-")[0].toLowerCase();
  return _LA_WHISPER_LANGS.indexOf(w) >= 0 ? w : "auto";
}
function localAiModelLangs(model) { return model && model.languages ? String(model.languages) : "si"; }
function localAiModelKnows(model, code) {
  var l = localAiModelLangs(model);
  if (l === "*") return true;
  var w = localAiWhisperLang(code);
  return w === "auto" || l.split(",").indexOf(w) >= 0;
}
function localAiInstalledModel() { var st = localAiStatus(); return st.installed ? st.model : null; }
function _laLangName(code) {
  try {
    var hit = SUBTITLE_LANGUAGES.filter(function (l) { return l[0] === code; })[0] ||
      SUBTITLE_LANGUAGES.filter(function (l) { return l[0].split("-")[0] === code || _LA_LANG_ALIAS[l[0]] === code; })[0];
    if (hit) return hit[1];
  } catch (e) {}
  return code;
}

function _laReadLang(jsonPath) {
  try { var d = JSON.parse(_lafs.readFileSync(jsonPath).toString("latin1")); return (d.result && d.result.language) || ""; } catch (e) { return ""; }
}

function _laComplete(word) { return !!word && !/\uFFFD$/.test(Buffer.concat(word.bytes).toString("utf8")); }

function _laReadWords(jsonPath, noSpace) {
  var d = JSON.parse(_lafs.readFileSync(jsonPath).toString("latin1"));
  var words = [], cur = null;
  (d.transcription || []).forEach(function (seg) {
    (seg.tokens || []).forEach(function (t) {
      var tx = String(t.text || "");
      if (/^\[_|^<\|/.test(tx)) return;
      var b = Buffer.from(tx, "latin1");
      if (!b.length) return;
      if (b[0] === 0x20 || !cur || (noSpace && _laComplete(cur))) { cur = { bytes: [], t: typeof t.t_dtw === "number" && t.t_dtw >= 0 ? t.t_dtw / 100 : -1 }; words.push(cur); }
      cur.bytes.push(b);
    });
  });
  return words.map(function (x) { return { w: Buffer.concat(x.bytes).toString("utf8").replace(/�/g, "").trim(), t: x.t }; })
    .filter(function (x) { return x.w; });
}

function _laCleanWords(words) {
  var out = words.map(function (x) {
    var w = x.w;
    return { w: w.replace(/\s+/g, ""), t: x.t };
  }).filter(function (x) { return x.w; });
  for (var n = 1; n <= 8; n++) {
    for (var i = 0; i + 3 * n <= out.length; i++) {
      var k = i + n, reps = 1;
      while (k + n <= out.length && out.slice(k, k + n).map(function (x) { return x.w; }).join(" ") === out.slice(i, i + n).map(function (x) { return x.w; }).join(" ")) { reps++; k += n; }
      if (reps >= 3) out.splice(i + n, k - (i + n));
    }
  }
  return out;
}

function _laLinesFromWords(words, start, end, lineMode, maxChars, wordsPerLine, sep) {
  if (sep == null) sep = " ";
  var lines = [], cur = [];
  if (lineMode === "words") {
    for (var i = 0; i < words.length; i += wordsPerLine) lines.push(words.slice(i, i + wordsPerLine));
  } else {
    words.forEach(function (x) {
      var len = cur.map(function (y) { return y.w; }).concat(x.w).join(sep).length;
      if (cur.length && len > maxChars) { lines.push(cur); cur = [x]; } else cur.push(x);
    });
    if (cur.length) lines.push(cur);
  }
  var joinLen = function (l) { return l.map(function (y) { return y.w; }).join(sep).length; };
  if (lines.length > 1 && lines[lines.length - 1].length === 1 &&
      (lineMode === "words" || joinLen(lines[lines.length - 2]) + sep.length + joinLen(lines[lines.length - 1]) <= maxChars + 14)) {
    var last = lines.pop(); lines[lines.length - 1] = lines[lines.length - 1].concat(last);
  }
  var span = end - start;
  var starts = lines.map(function (l, k) {
    if (k === 0) return start;
    var t = l[0].t;
    return t >= 0 ? start + t : NaN;
  });
  var ok = starts.every(function (v, k) {
    if (isNaN(v) || v < start || v > end - 0.35) return false;
    return k === 0 || v >= starts[k - 1] + 0.35;
  });
  if (!ok) {
    var weight = lines.map(function (l) { return l.map(function (y) { return y.w; }).join(sep).length + 2; });
    var total = weight.reduce(function (a, b) { return a + b; }, 0), t0 = start;
    starts = weight.map(function (wt) { var v = t0; t0 += span * wt / total; return v; });
  }
  return lines.map(function (l, k) {
    return { start: starts[k], end: k === lines.length - 1 ? end : starts[k + 1], text: l.map(function (y) { return y.w; }).join(sep) };
  });
}

function localTranscribe(opts, onOk, onErr) {
  var st = localAiStatus();
  if (!st.installed) { onErr(new Error("Offline transcription isn't installed yet. Open Settings > Free offline transcription and download it.")); return; }
  var dir = st.dir;
  _laCancelled = false;
  var say = function (m) { try { if (opts.onProgress) opts.onProgress(m); } catch (e) {} };
  var phase = function (p) { try { if (opts.onPhase) opts.onPhase(p); } catch (e) {} };
  var work;
  try { work = _lafs.mkdtempSync(_lapath.join(_laos.tmpdir(), "sisub-")); } catch (e) { onErr(e); return; }
  function cleanup() { try { _lafs.readdirSync(work).forEach(function (n) { try { _lafs.unlinkSync(_lapath.join(work, n)); } catch (e) {} }); _lafs.rmdirSync(work); } catch (e) {} }
  function fail(e) { cleanup(); onErr(e); }

  phase("uploading");
  say("Preparing audio\u2026");
  var wav16 = _lapath.join(work, "audio16k.wav"), duration;
  setTimeout(function () {
    try { duration = _laConvertTo16k(opts.audioFilePath, wav16); } catch (e) { fail(e); return; }
    if (!(duration > 0.3)) { fail(new Error("The exported audio is empty.")); return; }
    say("Finding speech\u2026");
    _laVad(dir, wav16, function (err, segs) {
      if (err) { fail(err); return; }
      segs = segs.filter(function (g) { return g.e - g.s >= 0.3; });
      if (!segs.length) { fail(new Error("No speech was found in this audio.")); return; }

      var fd = _lafs.openSync(wav16, "r"), files = [];
      try {
        segs.forEach(function (g, i) {
          var a = Math.max(0, Math.floor(g.s * 16000)), b = Math.min(Math.floor(duration * 16000), Math.ceil(g.e * 16000));
          var len = Math.max(0, b - a) * 2, buf = Buffer.alloc(len);
          _lafs.readSync(fd, buf, 0, len, 44 + a * 2);
          var name = _lapath.join(work, "s" + ("0000" + i).slice(-5) + ".wav");
          _lafs.writeFileSync(name, Buffer.concat([_laWavHeader(len), buf]));
          files.push(name);
        });
      } catch (e) { _lafs.closeSync(fd); fail(e); return; }
      _lafs.closeSync(fd);
      try { _lafs.unlinkSync(wav16); } catch (e) {}

      var threads = Math.max(1, Math.min(8, (_laos.cpus() || []).length - 1));
      var model = _lapath.join(dir, (st.model && st.model.file) || _LA_V1_MODEL);
      var langs = localAiModelLangs(st.model), want = localAiWhisperLang(opts.languageCode);
      if (langs !== "*") want = langs.split(",")[0];
      var dtw = (st.model && st.model.dtw) || "small";
      var noSpace = _LA_NO_SPACE.test(want), sep = noSpace ? "" : " ", heardCode = want;
      var doneCount = 0, useGpu = localAiGpuReady();
      var gpuDir = _lapath.join(dir, LOCAL_AI_GPU_DIR);
      say("Transcribing on this computer\u2026 0%");

      function runBatch(from) {
        if (from >= files.length) { assemble(); return; }
        var batch = files.slice(from, from + LOCAL_AI_BATCH);
        var args = ["-m", model, "-l", want, "-nt", "-np", "-mc", "0", "-ojf", "-dtw", dtw, "-nfa", "-t", String(threads)];
        if (!useGpu) args.push("-ng");
        var exeDir = useGpu ? gpuDir : dir;
        batch.forEach(function (f) { args.push("-f", f); });
        var seen = {};
        var timer = setInterval(function () {
          var n = 0; batch.forEach(function (f) { if (seen[f] || _lafs.existsSync(f + ".json")) { seen[f] = 1; n++; } });
          say("Transcribing on this computer\u2026 " + Math.min(99, Math.round(100 * (doneCount + n) / files.length)) + "%");
        }, 700);
        _laRun(_laBin(exeDir, "whisper-cli"), args, exeDir, null, function (err2, so, se) {
          clearInterval(timer);
          if (useGpu && from === 0) {
            var log = String((err2 && err2.stderr) || se || "");
            if (err2 && err2.code !== "cancelled") {
              _laGpuLast = { ok: false, why: "the GPU engine stopped (" + (log.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(-1)[0] || err2.message).trim() + ")" };
              say("The GPU didn't work, using the processor instead\u2026");
              useGpu = false; runBatch(from); return;
            }
            if (!/loaded CUDA backend/i.test(log)) {
              _laGpuLast = { ok: false, why: "the NVIDIA libraries didn't load, so it ran on the processor" };
              useGpu = false;
            } else {
              var dev = /Device 0: ([^,\r\n]+)/.exec(log);
              _laGpuLast = { ok: true, why: dev ? dev[1].trim() : "NVIDIA GPU" };
            }
          }
          if (err2) { fail(err2); return; }
          doneCount += batch.length;
          runBatch(from + LOCAL_AI_BATCH);
        });
      }

      function assemble() {
        phase("parsing");
        var out = [], id = 1;
        if (want === "auto") {
          var counts = {};
          files.forEach(function (f) { var c = _laReadLang(f + ".json"); if (c) counts[c] = (counts[c] || 0) + 1; });
          heardCode = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0] || "";
          noSpace = _LA_NO_SPACE.test(heardCode); sep = noSpace ? "" : " ";
        }
        var lineMode = opts.lineMode === "words" ? "words" : "chars";
        var maxChars = Math.max(12, opts.maxCharsPerLine || 42), wpl = Math.max(1, opts.wordsPerLine || 5);
        segs.forEach(function (g, i) {
          var words = [];
          try { words = _laCleanWords(_laReadWords(files[i] + ".json", noSpace)); } catch (e) {}
          if (!words.length) return;
          _laLinesFromWords(words, g.s, g.e, lineMode, maxChars, wpl, sep).forEach(function (l) {
            var prev = out[out.length - 1];
            if (prev && !noSpace && l.text.indexOf(" ") < 0 && l.start - prev.end < 0.3 &&
                (lineMode === "words" ? prev.text.split(" ").length < wpl + 2 : prev.text.length + 1 + l.text.length <= maxChars + 14)) {
              prev.text += " " + l.text; prev.end = Math.round(l.end * 1000) / 1000; return;
            }
            out.push({ id: id++, start: Math.round(l.start * 1000) / 1000, end: Math.round(l.end * 1000) / 1000, text: l.text });
          });
        });
        cleanup();
        if (!out.length) { onErr(new Error("The offline engine didn't recognise any speech.")); return; }
        onOk(out, { language: heardCode ? _laLangName(heardCode) : "", languageCode: heardCode, engine: "local" });
      }

      runBatch(0);
    });
  }, 30);
}
