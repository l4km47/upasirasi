var _upFs = cep_node.require("fs");
var _upPath = cep_node.require("path");
var _upHttps = cep_node.require("https");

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
    onResult({
      updateAvailable: compareVersions(remoteVersion, localVersion) > 0,
      localVersion: localVersion,
      remoteVersion: remoteVersion,
      notes: (data.name && data.name !== data.tag_name ? data.name : ""),
      url: data.html_url || page
    });
  }, onError);
}
