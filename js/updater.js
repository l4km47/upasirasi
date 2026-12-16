var _upFs = cep_node.require("fs");
var _upPath = cep_node.require("path");
var _upHttps = cep_node.require("https");
var _upOs = cep_node.require("os");
var _upCrypto = cep_node.require("crypto");
var _upChild = cep_node.require("child_process");

function getLocalVersion(extensionRoot) {
  try {
    var parsed = JSON.parse(_upFs.readFileSync(_upPath.join(extensionRoot, "version.json"), "utf8"));
    return parsed.version || "0.0.0";
  } catch (e) {
    return "0.0.0";
  }
}

function compareVersions(a, b) {
  var pa = String(a).split(".").map(function (n) { return parseInt(n, 10) || 0; });
  var pb = String(b).split(".").map(function (n) { return parseInt(n, 10) || 0; });
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
    var da = pa[i] || 0, db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function _fetchJson(url, onOk, onErr, hops) {
  hops = hops || 0;
  var req = _upHttps.get(url, { headers: { "User-Agent": "Upasirasi", "Accept": "application/vnd.github+json" } }, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops < 3) {
      res.resume();
      _fetchJson(res.headers.location, onOk, onErr, hops + 1);
      return;
    }
    var chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("end", function () {
      var text = Buffer.concat(chunks).toString("utf8");
      var data = null;
      try { data = JSON.parse(text); } catch (e) {}
      onOk(res.statusCode, data);
    });
  });
  req.on("error", function (e) { onErr(new Error("Network error: " + e.message)); });
  req.setTimeout(20000, function () { req.destroy(new Error("Timed out")); });
}

function checkForUpdate(repo, extensionRoot, onResult, onError) {
  var localVersion = getLocalVersion(extensionRoot);
  var page = "https://github.com/" + repo + "/releases";
  _fetchJson("https://api.github.com/repos/" + repo + "/releases/latest", function (status, data) {
    if (status === 404) {
      onResult({ updateAvailable: false, localVersion: localVersion, remoteVersion: localVersion, notes: "", url: page });
      return;
    }
    if (status !== 200 || !data || !data.tag_name) {
      onError(new Error("GitHub returned HTTP " + status + "."));
      return;
    }
    var remoteVersion = String(data.tag_name).replace(/^v/i, "");
    var isWin = (cep_node.process || process).platform === "win32";
    onResult({
      updateAvailable: compareVersions(remoteVersion, localVersion) > 0,
      localVersion: localVersion,
      remoteVersion: remoteVersion,
      notes: (data.name && data.name !== data.tag_name ? data.name : ""),
      url: data.html_url || page,
      setup: isWin ? _upAsset(data, /^Upasirasi-Setup-.*\.exe$/i) : null,
      sums: _upAsset(data, /^SHA256SUMS\.txt$/i)
    });
  }, onError);
}

function _upAsset(data, re) {
  var a = (data.assets || []).filter(function (x) { return re.test(x.name || ""); })[0];
  return a && a.browser_download_url ? { name: a.name, url: a.browser_download_url, size: a.size || 0 } : null;
}

function _upOnce(fn) {
  var done = false;
  return function () { if (done) return; done = true; fn.apply(null, arguments); };
}

function _upGet(url, hops, cb) {
  cb = _upOnce(cb);
  var req = _upHttps.get(url, { headers: { "User-Agent": "Upasirasi" } }, function (res) {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      if (hops >= 5) { cb(new Error("Too many redirects.")); return; }
      _upGet(new URL(res.headers.location, url).toString(), hops + 1, cb);
      return;
    }
    if (res.statusCode !== 200) { res.resume(); cb(new Error("GitHub returned HTTP " + res.statusCode + ".")); return; }
    cb(null, res);
  });
  req.on("error", function (e) { cb(new Error("Network error: " + e.message)); });
  req.setTimeout(30000, function () { req.destroy(new Error("Timed out")); });
}

function downloadUpdate(info, onProgress, done) {
  done = _upOnce(done);
  if (!info || !info.setup || !info.sums) { done(new Error("This release has no Windows installer.")); return; }
  var dir;
  try { dir = _upFs.mkdtempSync(_upPath.join(_upOs.tmpdir(), "upasirasi-update-")); } catch (e) { done(e); return; }
  var file = _upPath.join(dir, info.setup.name);
  _upGet(info.sums.url, 0, function (err, res) {
    if (err) { done(err); return; }
    var chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("error", function (e) { done(e); });
    res.on("end", function () {
      var want = "";
      Buffer.concat(chunks).toString("utf8").split(/\r?\n/).forEach(function (l) {
        var m = l.trim().match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
        if (m && m[2].trim() === info.setup.name) want = m[1].toLowerCase();
      });
      if (!want) { done(new Error("The checksum list doesn't include " + info.setup.name + ".")); return; }
      _upGet(info.setup.url, 0, function (err2, res2) {
        if (err2) { done(err2); return; }
        var total = parseInt(res2.headers["content-length"], 10) || info.setup.size || 0, got = 0;
        var hash = _upCrypto.createHash("sha256"), out = _upFs.createWriteStream(file);
        res2.on("data", function (c) { hash.update(c); got += c.length; if (onProgress) onProgress(got, total); });
        res2.on("error", function (e) { out.destroy(); done(e); });
        out.on("error", function (e) { done(e); });
        out.on("finish", function () {
          if (hash.digest("hex") !== want) {
            try { _upFs.unlinkSync(file); } catch (e) {}
            done(new Error("The download doesn't match its checksum, so it wasn't run."));
            return;
          }
          done(null, file);
        });
        res2.pipe(out);
      });
    });
  });
}

function runInstaller(file, cb) {
  cb = _upOnce(cb);
  var p;
  try { p = _upChild.spawn(file, [], { detached: true, stdio: "ignore", cwd: _upPath.dirname(file) }); } catch (e) { cb(e); return; }
  p.on("error", function (e) { cb(e); });
  try { p.unref(); } catch (e) {}
  setTimeout(function () { cb(null); }, 1200);
}
