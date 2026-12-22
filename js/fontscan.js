var _fsfs = cep_node.require("fs");
var _fspath = cep_node.require("path");
var _fsos = cep_node.require("os");
var _fsproc = (typeof process !== "undefined" && process && process.env) ? process
  : { platform: _fsos.platform(), env: (cep_node.process && cep_node.process.env) || {} };

var FONT_CACHE_FILE = "sinhala_fonts_cache.json";
var _fontScanBusy = null;

function _fontDirs() {
  var home = _fsos.homedir(), dirs = [];
  if (_fsproc.platform === "darwin") {
    dirs.push({ dir: "/System/Library/Fonts", depth: 2 }, { dir: "/Library/Fonts", depth: 2 },
      { dir: _fspath.join(home, "Library/Fonts"), depth: 2 },
      { dir: _fspath.join(home, "Library/Application Support/Adobe/CoreSync/plugins/livetype/.r"), depth: 1 });
    try {
      _fsfs.readdirSync("/System/Library/AssetsV2").forEach(function (n) {
        if (/^com_apple_MobileAsset_Font/.test(n)) dirs.push({ dir: _fspath.join("/System/Library/AssetsV2", n), depth: 3 });
      });
    } catch (e) {}
  } else {
    var win = _fsproc.env.WINDIR || "C:\\Windows";
    dirs.push({ dir: _fspath.join(win, "Fonts"), depth: 1 });
    if (_fsproc.env.LOCALAPPDATA) dirs.push({ dir: _fspath.join(_fsproc.env.LOCALAPPDATA, "Microsoft\\Windows\\Fonts"), depth: 1 });
    if (_fsproc.env.APPDATA) dirs.push({ dir: _fspath.join(_fsproc.env.APPDATA, "Adobe\\CoreSync\\plugins\\livetype\\.r"), depth: 1 });
  }
  return dirs;
}

function _fontRegistryFiles() {
  if (_fsproc.platform === "darwin") return [];
  var cp, out = [], win = _fsproc.env.WINDIR || "C:\\Windows";
  try { cp = cep_node.require("child_process"); } catch (e) { return out; }
  ["HKLM", "HKCU"].forEach(function (hive) {
    var text = "";
    try {
      text = cp.execFileSync("reg", ["query", hive + "\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts"],
        { encoding: "utf8", windowsHide: true, timeout: 8000 });
    } catch (e) { return; }
    text.split(/\r?\n/).forEach(function (line) {
      var m = line.match(/^\s+.+?\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/);
      if (!m) return;
      var f = m[1].replace(/%([^%]+)%/g, function (a, k) { return _fsproc.env[k] || a; });
      out.push(/^[a-z]:[\\\/]|^\\\\/i.test(f) ? f : _fspath.join(win, "Fonts", f));
    });
  });
  return out;
}

function _fontFiles() {
  var out = [], seen = {};
  var add = function (p, st) {
    var k = p.toLowerCase();
    if (seen[k] || !/\.(ttf|otf|ttc|otc)$/i.test(p) || st.size <= 1000) return;
    seen[k] = true;
    out.push({ path: p, size: st.size, mtime: st.mtimeMs });
  };
  var walk = function (dir, depth) {
    var names;
    try { names = _fsfs.readdirSync(dir); } catch (e) { return; }
    names.forEach(function (n) {
      var p = _fspath.join(dir, n), st;
      try { st = _fsfs.statSync(p); } catch (e) { return; }
      if (st.isDirectory()) { if (depth > 0) walk(p, depth - 1); return; }
      add(p, st);
    });
  };
  _fontDirs().forEach(function (d) { walk(d.dir, d.depth); });
  _fontRegistryFiles().forEach(function (p) {
    try { var st = _fsfs.statSync(p); if (st.isFile()) add(p, st); } catch (e) {}
  });
  return out;
}

function _rd(fd, pos, len) {
  var b = Buffer.alloc(len);
  var n = _fsfs.readSync(fd, b, 0, len, pos);
  return n < len ? b.subarray(0, n) : b;
}

function _fontTables(fd, base) {
  var h = _rd(fd, base, 12);
  var num = h.readUInt16BE(4), dir = _rd(fd, base + 12, num * 16), t = {};
  for (var i = 0; i < num; i++) {
    t[dir.toString("latin1", i * 16, i * 16 + 4)] = { off: dir.readUInt32BE(i * 16 + 8), len: dir.readUInt32BE(i * 16 + 12) };
  }
  return t;
}

function _fontInstanceIds(fd, tbl) {
  if (!tbl) return [];
  var b = _rd(fd, tbl.off, Math.min(tbl.len, 64 * 1024)), ids = [];
  var at = b.readUInt16BE(4) + b.readUInt16BE(8) * b.readUInt16BE(10), n = b.readUInt16BE(12), size = b.readUInt16BE(14);
  for (var i = 0; i < n && at + i * size + 2 <= b.length; i++) ids.push(b.readUInt16BE(at + i * size));
  return ids;
}

function _fontNames(fd, tbl, more) {
  more = more || [];
  var b = _rd(fd, tbl.off, Math.min(tbl.len, 256 * 1024));
  var count = b.readUInt16BE(2), strOff = b.readUInt16BE(4), best = {};
  for (var i = 0; i < count; i++) {
    var r = 6 + i * 12;
    if (r + 12 > b.length) break;
    var plat = b.readUInt16BE(r), enc = b.readUInt16BE(r + 2), lang = b.readUInt16BE(r + 4), id = b.readUInt16BE(r + 6);
    var len = b.readUInt16BE(r + 8), off = strOff + b.readUInt16BE(r + 10);
    if (([1, 2, 4, 6, 16, 17].indexOf(id) < 0 && more.indexOf(id) < 0) || off + len > b.length) continue;
    var score, s;
    if (plat === 3 || plat === 0) {
      score = (plat === 3 && lang === 0x409) ? 3 : 2;
      var u = Buffer.from(b.subarray(off, off + len)); u.swap16 && (len % 2 === 0) && u.swap16();
      s = u.toString("utf16le");
    } else if (plat === 1 && enc === 0) { score = lang === 0 ? 1 : 0; s = b.toString("latin1", off, off + len); }
    else continue;
    if (!best[id] || best[id].score < score) best[id] = { score: score, s: s.replace(/\0/g, "").trim() };
  }
  var g = function (id) { return best[id] ? best[id].s : ""; };
  return { family: g(16) || g(1), style: g(17) || g(2) || "Regular", full: g(4), ps: g(6), named: more.map(g).filter(Boolean) };
}

function _fontCovers(fd, tbl, cps) {
  var b = _rd(fd, tbl.off, Math.min(tbl.len, 4 * 1024 * 1024));
  var n = b.readUInt16BE(2), pick = null, rank = -1;
  for (var i = 0; i < n; i++) {
    var p = b.readUInt16BE(4 + i * 8), e = b.readUInt16BE(6 + i * 8), off = b.readUInt32BE(8 + i * 8);
    if (off + 4 > b.length) continue;
    var fmt = b.readUInt16BE(off);
    var r = (fmt === 12 && (p === 3 || p === 0)) ? 3 : (fmt === 4 && (p === 0 || (p === 3 && e === 1))) ? 2 : (fmt === 4 && p === 3 && e === 0) ? 1 : -1;
    if (r > rank) { rank = r; pick = { off: off, fmt: fmt, symbol: p === 3 && e === 0 }; }
  }
  var res = {};
  cps.forEach(function (c) { res[c] = false; });
  if (!pick) return res;
  var o = pick.off;
  if (pick.fmt === 12) {
    var groups = b.readUInt32BE(o + 12);
    for (var k = 0; k < groups && o + 16 + k * 12 + 12 <= b.length; k++) {
      var s = b.readUInt32BE(o + 16 + k * 12), en = b.readUInt32BE(o + 20 + k * 12), g0 = b.readUInt32BE(o + 24 + k * 12);
      cps.forEach(function (c) { if (c >= s && c <= en && g0 + (c - s) > 0) res[c] = true; });
    }
  } else {
    var segX2 = b.readUInt16BE(o + 6), seg = segX2 / 2;
    var endA = o + 14, startA = endA + segX2 + 2, deltaA = startA + segX2, rangeA = deltaA + segX2;
    cps.forEach(function (c) {
      var cc = pick.symbol && c < 0x100 ? 0xF000 + c : c;
      for (var j = 0; j < seg; j++) {
        if (rangeA + j * 2 + 2 > b.length) break;
        var endC = b.readUInt16BE(endA + j * 2);
        if (cc > endC) continue;
        var startC = b.readUInt16BE(startA + j * 2);
        if (cc < startC) break;
        var delta = b.readUInt16BE(deltaA + j * 2), ro = b.readUInt16BE(rangeA + j * 2), gid;
        if (ro === 0) gid = (cc + delta) & 0xFFFF;
        else {
          var at = rangeA + j * 2 + ro + 2 * (cc - startC);
          gid = at + 2 <= b.length ? b.readUInt16BE(at) : 0;
          if (gid) gid = (gid + delta) & 0xFFFF;
        }
        res[c] = gid !== 0;
        break;
      }
    });
  }
  return res;
}

var _FONT_SI = 0x0D85, _FONT_SI2 = 0x0DC3, _FONT_A = 0x41, _FONT_A2 = 0x61;
var _FONT_LEGACY = /^(FM|DL|Kaputa|Thibus|Sarasavi|Wijeya|Ganganee)/i;

function _fontReadFile(file) {
  var fd = _fsfs.openSync(file, "r"), out = [];
  try {
    var tag = _rd(fd, 0, 12).toString("latin1", 0, 4), bases = [0];
    if (tag === "ttcf") {
      var h = _rd(fd, 0, 12), n = Math.min(h.readUInt32BE(8), 64), offs = _rd(fd, 12, n * 4);
      bases = []; for (var i = 0; i < n; i++) bases.push(offs.readUInt32BE(i * 4));
    } else if (["\u0000\u0001\u0000\u0000", "OTTO", "true"].indexOf(tag) < 0) return out;
    bases.forEach(function (base) {
      try {
        var t = _fontTables(fd, base);
        if (!t.name || !t.cmap) return;
        var nm = _fontNames(fd, t.name, _fontInstanceIds(fd, t.fvar));
        if (!nm.family || !nm.ps || nm.family.charAt(0) === ".") return;
        var cov = _fontCovers(fd, t.cmap, [_FONT_SI, _FONT_SI2, _FONT_A, _FONT_A2]);
        var legacy = !cov[_FONT_SI] && _FONT_LEGACY.test(nm.family) && cov[_FONT_A2];
        out.push({ family: nm.family, style: nm.style, ps: nm.ps, named: nm.named,
          sinhala: !!(cov[_FONT_SI] && cov[_FONT_SI2]) || legacy, latin: !!(cov[_FONT_A] && cov[_FONT_A2]) && !legacy, legacy: legacy });
      } catch (e) {}
    });
  } finally { _fsfs.closeSync(fd); }
  return out;
}

function _fontCachePath() {
  var cs = new CSInterface();
  return _fspath.join(cs.getSystemPath(SystemPath.USER_DATA), FONT_CACHE_FILE);
}

function listInstalledFonts(force, cb) {
  if (_fontScanBusy) { _fontScanBusy.push(cb); return; }
  _fontScanBusy = [cb];
  var finish = function (err, res) { var l = _fontScanBusy; _fontScanBusy = null; l.forEach(function (f) { try { f(err, res); } catch (e) {} }); };
  var cache = {};
  if (!force) { try { cache = JSON.parse(_fsfs.readFileSync(_fontCachePath(), "utf8")).files || {}; } catch (e) {} }
  var files;
  try { files = _fontFiles(); } catch (e) { finish(e); return; }
  var next = {}, i = 0;
  (function batch() {
    var stop = Date.now() + 40;
    while (i < files.length && Date.now() < stop) {
      var f = files[i++], k = f.path + "|" + f.size + "|" + Math.round(f.mtime) + "|2";
      if (cache[k]) { next[k] = cache[k]; continue; }
      try { next[k] = _fontReadFile(f.path); } catch (e) { next[k] = []; }
    }
    if (i < files.length) { setTimeout(batch, 0); return; }
    try { _fsfs.writeFileSync(_fontCachePath(), JSON.stringify({ v: 1, files: next })); } catch (e) {}
    var fams = {};
    Object.keys(next).forEach(function (k) {
      next[k].forEach(function (f) {
        var F = fams[f.family] || (fams[f.family] = { family: f.family, sinhala: false, latin: false, legacy: false, styles: [], named: [] });
        F.sinhala = F.sinhala || f.sinhala; F.latin = F.latin || f.latin; F.legacy = F.legacy || f.legacy;
        (f.named || []).forEach(function (n) { if (F.named.indexOf(n) < 0) F.named.push(n); });
        if (!F.styles.some(function (s) { return s.ps === f.ps; })) F.styles.push({ style: f.style, ps: f.ps });
      });
    });
    var order = ["Regular", "Roman", "Book", "Normal", "Medium"];
    var list = Object.keys(fams).map(function (k) { return fams[k]; });
    list.forEach(function (F) {
      F.styles.sort(function (a, b) {
        var ia = order.indexOf(a.style), ib = order.indexOf(b.style);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.style.localeCompare(b.style);
      });
    });
    list.sort(function (a, b) { return a.family.toLowerCase().localeCompare(b.family.toLowerCase()); });
    finish(null, { families: list });
  })();
}
