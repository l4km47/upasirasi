(function () {
  "use strict";
  if (!window.__SS_RESOLVE__) return;
  var _fs = require("fs");
  var _path = require("path");
  var _os = require("os");

  function arr(x) {

    if (!x) return [];
    if (Array.isArray(x)) return x;
    if (typeof x === "object") return Object.keys(x).sort(function (a, b) { return a - b; }).map(function (k) { return x[k]; });
    return [];
  }
  function fail(code, error) { return { ok: false, code: code, error: error }; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var _resolve = null;
  function resolveObj() {
    if (!_resolve) _resolve = (typeof window.ssGetResolve === "function") ? window.ssGetResolve() : null;
    return _resolve;
  }
  function project() {
    var r = resolveObj();
    if (!r) return null;
    try { return r.GetProjectManager().GetCurrentProject(); } catch (e) { return null; }
  }
  function ctx() {
    var r = resolveObj();
    if (!r) return { err: fail("NO_RESOLVE", "Couldn't connect to DaVinci Resolve. Workflow Integration plugins need DaVinci Resolve Studio; close this window and open it again from Workspace > Workflow Integrations.") };
    var p = project();
    if (!p) return { err: fail("NO_PROJECT", "No project is open in DaVinci Resolve.") };
    var tl = null;
    try { tl = p.GetCurrentTimeline(); } catch (e) {}
    if (!tl) return { err: fail("NO_SEQ", "No timeline open. Open a timeline on the Edit page first.") };
    return { r: r, p: p, tl: tl, mp: p.GetMediaPool() };
  }

  function settings(c) {
    var s = {};
    try { s = c.tl.GetSettings() || {}; } catch (e) {}
    var keys = ["timelineFrameRate", "timelineResolutionWidth", "timelineResolutionHeight", "timelineDropFrameTimecode"];
    keys.forEach(function (k) {
      if (s[k] !== undefined && s[k] !== "") return;
      try { s[k] = c.tl.GetSetting(k); } catch (e) {
        try { s[k] = c.p.GetSetting(k); } catch (e2) {}
      }
    });
    return s;
  }
  function fpsOf(c) {
    var f = parseFloat(settings(c).timelineFrameRate);
    return f > 0 ? f : 24;
  }
  function isDropFrame(c) {
    var d = settings(c).timelineDropFrameTimecode;
    return d === "1" || d === 1 || d === true;
  }

  function tcToFrames(tc, fps, drop) {
    var m = String(tc || "").match(/(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)/);
    if (!m) return 0;
    var h = +m[1], mi = +m[2], s = +m[3], f = +m[4], nom = Math.round(fps);
    var frames = ((h * 3600 + mi * 60 + s) * nom) + f;
    if (drop) {
      var dropN = Math.round(fps * 0.066666);
      var totalMin = 60 * h + mi;
      frames -= dropN * (totalMin - Math.floor(totalMin / 10));
    }
    return frames;
  }
  function framesToTc(frames, fps, drop) {
    var nom = Math.round(fps);
    if (drop) {
      var dropN = Math.round(fps * 0.066666), per10 = nom * 600 - dropN * 9, perMin = nom * 60 - dropN;
      var d = Math.floor(frames / per10), m = frames % per10;
      frames += dropN * 9 * d + (m > dropN ? dropN * Math.floor((m - dropN) / perMin) : 0);
    }
    var f = frames % nom, s = Math.floor(frames / nom) % 60, mi = Math.floor(frames / (nom * 60)) % 60, h = Math.floor(frames / (nom * 3600));
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return p(h) + ":" + p(mi) + ":" + p(s) + (drop ? ";" : ":") + p(f);
  }
  function startFrame(c) {
    try { var sf = c.tl.GetStartFrame(); if (typeof sf === "number") return sf; } catch (e) {}
    return tcToFrames(c.tl.GetStartTimecode(), fpsOf(c), isDropFrame(c));
  }

  function tlFrame(c, sec) { return startFrame(c) + Math.round(sec * fpsOf(c)); }

  function tlSec(c, frame) { return (frame - startFrame(c)) / fpsOf(c); }
  function playheadSec(c) {
    var fps = fpsOf(c), drop = isDropFrame(c);
    var cur = tcToFrames(c.tl.GetCurrentTimecode(), fps, drop);
    var st = tcToFrames(c.tl.GetStartTimecode(), fps, drop);
    return (cur - st) / fps;
  }
  function seekTo(c, sec) {
    var fps = fpsOf(c), drop = isDropFrame(c);
    var st = tcToFrames(c.tl.GetStartTimecode(), fps, drop);
    try { return c.tl.SetCurrentTimecode(framesToTc(st + Math.round(sec * fps), fps, drop)); } catch (e) { return false; }
  }

  function binFolder(c, name) {
    var root = c.mp.GetRootFolder();
    var subs = arr(root.GetSubFolderList());
    for (var i = 0; i < subs.length; i++) if (subs[i].GetName() === name) return subs[i];
    return c.mp.AddSubFolder(root, name);
  }

  function importInto(c, folder, paths) {
    var prev = null;
    try { prev = c.mp.GetCurrentFolder(); } catch (e) {}
    if (folder) c.mp.SetCurrentFolder(folder);
    var items = [];
    try { items = arr(c.mp.ImportMedia(paths)); } catch (e) {}
    if (!items.length) {
      try { items = arr(c.mp.ImportMedia(paths.map(function (p) { return { FilePath: p }; }))); } catch (e) {}
    }
    if (prev) { try { c.mp.SetCurrentFolder(prev); } catch (e) {} }
    return items;
  }
  function trackItems(c, type, idx0) {
    try { return arr(c.tl.GetItemListInTrack(type, idx0 + 1)); } catch (e) { return []; }
  }
  function trackCount(c, type) {
    try { return c.tl.GetTrackCount(type) || 0; } catch (e) { return 0; }
  }

  function dictPairs(d) {
    var out = [];
    try { Object.keys(d || {}).forEach(function (k) { out.push([String(k), String(d[k])]); }); } catch (e) {}
    return out;
  }

  function uniq(list) {
    var seen = {};
    return list.filter(function (x) { if (!x || seen[x]) return false; seen[x] = true; return true; });
  }

  function isWav(fc) {
    return !!fc && /^(wav|wave)$/i.test(String(fc.format || "")) && /pcm/i.test(String(fc.codec || "LinearPCM"));
  }

  function currentFormat(p) {
    try { return p.GetCurrentRenderFormatAndCodec() || null; } catch (e) { return null; }
  }

  function callDict(fn) {
    try { return dictPairs(fn()); } catch (e) { return []; }
  }

  function tryWavPairs(p) {
    var formats = callDict(function () { return p.GetRenderFormats(); });
    var wavFormats = uniq(formats.filter(function (f) { return /wav/i.test(f[0] + " " + f[1]); })
      .reduce(function (a, f) { return a.concat([f[1], f[0]]); }, []).concat(["wav", "Wave"]));
    for (var i = 0; i < wavFormats.length; i++) {
      var fmt = wavFormats[i];
      var codecs = callDict(function () { return p.GetRenderCodecs(fmt); })
        .concat(callDict(function () { return p.GetAudioRenderCodecs(fmt); }));
      var names = uniq(codecs.filter(function (c) { return /pcm/i.test(c[0] + " " + c[1]); })
        .reduce(function (a, c) { return a.concat([c[1], c[0]]); }, [])
        .concat(codecs.map(function (c) { return c[1]; }), ["LinearPCM", "lpcm"]));
      names.push("");
      for (var j = 0; j < names.length; j++) {
        var ok = false;
        try { ok = p.SetCurrentRenderFormatAndCodec(fmt, names[j]); } catch (e) {}
        if (ok || isWav(currentFormat(p))) return true;
      }
    }
    return false;
  }

  function tryAudioFormatSetting(p) {
    var codecs = callDict(function () { return p.GetAudioRenderCodecs("wav"); });
    var names = uniq(codecs.map(function (c) { return c[1]; }).concat(["lpcm", "LinearPCM"]));
    for (var i = 0; i < names.length; i++) {
      try { p.SetRenderSettings({ AudioFormat: "wav", AudioCodec: names[i] }); } catch (e) {}
      if (isWav(currentFormat(p))) return true;
    }
    return false;
  }

  function tryAudioPreset(p) {
    var list = [];
    try { list = arr(p.GetRenderPresetList()); } catch (e) {}
    var names = uniq(["Audio Only"].concat(list.filter(function (n) { return /audio|udio|аудио|音频|オーディオ/i.test(String(n)); })));
    for (var i = 0; i < names.length; i++) {
      var ok = false;
      try { ok = p.LoadRenderPreset(names[i]); } catch (e) {}
      if (ok) return true;
    }
    return false;
  }

  function ensureAudioContainer(p) {
    var cur = currentFormat(p) || {};
    if (/^(wav|wave|mov|mp4|mxf|mkv|avi)$/i.test(String(cur.format || ""))) return;
    var codecs = callDict(function () { return p.GetRenderCodecs("mov"); });
    var names = uniq(codecs.map(function (c) { return c[1]; }).concat(["H264", "ProRes422"]));
    for (var i = 0; i < names.length; i++) {
      var ok = false;
      try { ok = p.SetCurrentRenderFormatAndCodec("mov", names[i]); } catch (e) {}
      if (ok) return;
    }
  }

  function audioOnly(p) {
    try { p.SetRenderSettings({ ExportVideo: false, ExportAudio: true }); } catch (e) {}
  }

  function prepareAudioRender(p) {
    audioOnly(p);
    if (tryWavPairs(p)) return true;
    if (tryAudioFormatSetting(p)) return true;
    if (tryAudioPreset(p)) {
      audioOnly(p);
      if (isWav(currentFormat(p)) || tryAudioFormatSetting(p)) return true;
    }
    ensureAudioContainer(p);
    audioOnly(p);
    return isWav(currentFormat(p));
  }

  function findRendered(dir, base) {
    try {
      return _fs.readdirSync(dir)
        .filter(function (f) { return f.indexOf(base) === 0 && !/\.(part|tmp)$/i.test(f); })
        .map(function (f) { return _path.join(dir, f); })
        .filter(function (f) { try { return _fs.statSync(f).isFile() && _fs.statSync(f).size > 44; } catch (e) { return false; } })
        .sort(function (a, b) { return _fs.statSync(b).mtimeMs - _fs.statSync(a).mtimeMs; })[0] || null;
    } catch (e) { return null; }
  }

  async function convertToWav(src, dest) {
    var data = _fs.readFileSync(src);
    var ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) throw new Error("this window can't decode audio");
    var rate = 16000;
    var audio = await new Ctx(1, 1, rate).decodeAudioData(ab);
    var n = audio.length, ch = audio.numberOfChannels, chans = [];
    for (var c = 0; c < ch; c++) chans.push(audio.getChannelData(c));
    var out = Buffer.alloc(44 + n * 2);
    out.write("RIFF", 0); out.writeUInt32LE(36 + n * 2, 4); out.write("WAVE", 8);
    out.write("fmt ", 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
    out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
    out.write("data", 36); out.writeUInt32LE(n * 2, 40);
    for (var i = 0; i < n; i++) {
      var v = 0;
      for (var k = 0; k < ch; k++) v += chans[k][i];
      v = Math.max(-1, Math.min(1, v / ch));
      out.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
    }
    _fs.writeFileSync(dest, out);
  }

  function isWavFile(f) {
    try {
      var fd = _fs.openSync(f, "r"), b = Buffer.alloc(12);
      _fs.readSync(fd, b, 0, 12, 0); _fs.closeSync(fd);
      return b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WAVE";
    } catch (e) { return false; }
  }

  async function renderAudio(outputPath, trackIndex, startSec, endSec) {
    var c = ctx(); if (c.err) return c.err;
    var p = c.p, tl = c.tl;
    try { if (p.IsRenderingInProgress()) return fail("RENDER_BUSY", "Resolve is already rendering. Wait for it to finish, then try again."); } catch (e) {}

    var dir = _path.dirname(outputPath);
    var base = _path.basename(outputPath).replace(/\.wav$/i, "");
    var ranged = typeof startSec === "number" && typeof endSec === "number" && endSec > startSec;

    try { p.SetCurrentRenderMode(1); } catch (e) {}
    var before = currentFormat(p);
    prepareAudioRender(p);
    try {
      _fs.readdirSync(dir).filter(function (f) { return f.indexOf(base) === 0; })
        .forEach(function (f) { try { _fs.unlinkSync(_path.join(dir, f)); } catch (e) {} });
    } catch (e) {}

    var rs = {
      SelectAllFrames: !ranged, TargetDir: dir, CustomName: base, UseUniqueFilenames: false,
      ExportVideo: false, ExportAudio: true, AudioSampleRate: 48000, AudioBitDepth: 16
    };
    if (ranged) { rs.MarkIn = tlFrame(c, startSec); rs.MarkOut = Math.max(rs.MarkIn, tlFrame(c, endSec) - 1); }
    var setOk = false;
    try { setOk = p.SetRenderSettings(rs); } catch (e) {}
    if (!setOk) {
      delete rs.AudioSampleRate; delete rs.AudioBitDepth;
      try { setOk = p.SetRenderSettings(rs); } catch (e) {}
    }
    if (!setOk) return fail("RENDER_SETTINGS", "Resolve refused the render settings for the audio export.");

    var restore = [];
    if (typeof trackIndex === "number" && trackIndex >= 0) {
      var n = trackCount(c, "audio");
      if (trackIndex >= n) return fail("BAD_TRACK", "Audio track A" + (trackIndex + 1) + " doesn't exist on this timeline.");
      for (var i = 1; i <= n; i++) {
        var was = true;
        try { was = tl.GetIsTrackEnabled("audio", i); } catch (e) {}
        restore.push({ i: i, was: was });
        try { tl.SetTrackEnable("audio", i, i === trackIndex + 1); } catch (e) {}
      }
    }

    var jobId = null, result = null;
    try {
      jobId = p.AddRenderJob();
      if (!jobId) { result = fail("RENDER_JOB", "Resolve couldn't add the audio render job."); }
      else {
        var started = false;
        try { started = p.StartRendering([jobId], false); } catch (e) { try { started = p.StartRendering(jobId); } catch (e2) {} }
        if (!started) { result = fail("RENDER_START", "Resolve didn't start the audio render."); }
        else {
          var deadline = Date.now() + 60 * 60 * 1000, st = {};
          while (Date.now() < deadline) {
            await sleep(400);
            try { st = p.GetRenderJobStatus(jobId) || {}; } catch (e) { st = {}; }
            if (/complete|failed|cancel/i.test(st.JobStatus || "")) break;
            var busy = true; try { busy = p.IsRenderingInProgress(); } catch (e) {}
            if (!busy && st.JobStatus && !/render/i.test(st.JobStatus)) break;
          }
          if (!/complete/i.test(st.JobStatus || "")) {
            result = fail("EXPORT_EMPTY", "The audio render didn't finish (" + (st.JobStatus || "timed out") + (st.Error ? ": " + st.Error : "") + ").");
          }
        }
      }
    } catch (e) {
      result = fail("EXPORT_THREW", "Audio render failed: " + e);
    } finally {
      restore.forEach(function (t) { try { tl.SetTrackEnable("audio", t.i, t.was); } catch (e) {} });
      if (jobId) { try { p.DeleteRenderJob(jobId); } catch (e) {} }
      if (before && before.format && !isWav(before)) {
        try { p.SetCurrentRenderFormatAndCodec(before.format, before.codec); } catch (e) {}
        try { p.SetRenderSettings({ ExportVideo: true, ExportAudio: true }); } catch (e) {}
      }
    }
    if (result) return result;

    var found = findRendered(dir, base);
    if (!found) return fail("EXPORT_EMPTY", "The render finished but produced no audio. Check that the timeline has audio on an enabled track.");
    if (!isWavFile(found)) {
      try { await convertToWav(found, outputPath); }
      catch (e) { return fail("EXPORT_CONVERT", "Resolve rendered " + _path.extname(found) + " audio and it couldn't be converted to WAV (" + (e && e.message || e) + "). The file is at " + found); }
      try { _fs.unlinkSync(found); } catch (e) {}
      return { ok: true, path: outputPath, usedInOut: ranged };
    }
    if (_path.resolve(found) !== _path.resolve(outputPath)) { try { _fs.renameSync(found, outputPath); } catch (e) { outputPath = found; } }
    return { ok: true, path: outputPath, usedInOut: ranged };
  }

  var api = {};

  api.ppHasActiveSequence = function () {
    var c = ctx(); if (c.err) return c.err;
    var pn = ""; try { pn = c.p.GetName(); } catch (e) {}
    return { ok: true, name: c.tl.GetName(), project: pn };
  };

  api.ppExportAudio = function (outputPath) { return renderAudio(outputPath, -1); };
  api.ppExportAudioTrack = function (outputPath, presetPath, trackIndex) { return renderAudio(outputPath, trackIndex); };
  api.ppExportAudioRange = function (outputPath, presetPath, trackIndex, startSec, endSec) { return renderAudio(outputPath, trackIndex, startSec, endSec); };

  api.ppFindAudioPresets = function () { return { ok: true, presets: [] }; };
  api.ppInstallPreset = function (src, dest) { return { ok: true, path: dest }; };

  api.ppGetPlayheadTime = function () {
    var c = ctx(); if (c.err) return c.err;
    return { ok: true, time: playheadSec(c) };
  };

  api.ppGetDesktopPath = function () { return { ok: true, path: _path.join(_os.homedir(), "Desktop") }; };

  api.ppOpenFolder = function (folderPath) {
    try {
      _fs.mkdirSync(folderPath, { recursive: true });
      require("electron").shell.openPath(folderPath);
      return { ok: true };
    } catch (e) { return fail("OPEN_ERR", String(e)); }
  };

  api.ppListAudioTracks = function () {
    var c = ctx(); if (c.err) return c.err;
    var out = [];
    for (var i = 0; i < trackCount(c, "audio"); i++) {
      var nm = ""; try { nm = c.tl.GetTrackName("audio", i + 1); } catch (e) {}
      out.push({ index: i, name: nm || ("Audio " + (i + 1)), clipCount: trackItems(c, "audio", i).length });
    }
    return { ok: true, tracks: out };
  };

  api.ppListVideoTracks = function () {
    var c = ctx(); if (c.err) return c.err;
    var out = [];
    for (var i = 0; i < trackCount(c, "video"); i++) {
      var nm = ""; try { nm = c.tl.GetTrackName("video", i + 1); } catch (e) {}
      out.push({ index: i, name: nm, clips: trackItems(c, "video", i).length });
    }
    return { ok: true, tracks: out };
  };

  api.ppAddVideoTrack = function () {
    var c = ctx(); if (c.err) return c.err;
    var before = trackCount(c, "video");
    try { c.tl.AddTrack("video"); } catch (e) {}
    var after = trackCount(c, "video");
    if (after <= before) return fail("ADD_TRACK", "Resolve didn't add the track.");
    return { ok: true, index: after - 1 };
  };

  api.ppGetSelectionRange = function () {
    var c = ctx(); if (c.err) return c.err;
    var sel = [];
    try { sel = arr(c.tl.GetSelectedClips()); } catch (e) {}
    if (!sel.length) { try { var cur = c.tl.GetCurrentVideoItem(); if (cur) sel = [cur]; } catch (e) {} }
    if (!sel.length) return { ok: true, hasSelection: false };
    var s = Infinity, e = -Infinity, name = "";
    sel.forEach(function (it) {
      try { s = Math.min(s, it.GetStart()); e = Math.max(e, it.GetEnd()); if (!name) name = it.GetName(); } catch (x) {}
    });
    if (!isFinite(s)) return { ok: true, hasSelection: false };
    return { ok: true, hasSelection: true, start: tlSec(c, s), end: tlSec(c, e), name: name, count: sel.length };
  };

  api.ppGetFrameInfo = function () {
    var c = ctx(); if (c.err) return c.err;
    var s = settings(c), dur = 0;
    try { dur = Math.max(0, (c.tl.GetEndFrame() - startFrame(c)) / fpsOf(c)) || 0; } catch (e) {}
    return {
      ok: true,
      duration: dur,
      w: parseInt(s.timelineResolutionWidth, 10) || 1920,
      h: parseInt(s.timelineResolutionHeight, 10) || 1080,
      fps: fpsOf(c),
      projectPath: ""
    };
  };

  api.ppGrabFrame = function (filePath) {
    var c = ctx(); if (c.err) return c.err;
    var ok = false;
    try { ok = !!c.p.ExportCurrentFrameAsStill(filePath); } catch (e) {}
    if (!ok) return fail("GRAB", "Resolve couldn't export the current frame.");
    var s = settings(c);
    return { ok: true, path: filePath, w: parseInt(s.timelineResolutionWidth, 10) || 1920, h: parseInt(s.timelineResolutionHeight, 10) || 1080 };
  };

  api.ppCaptionTrackBusy = function (vTrack, fromSec, toSec) {
    var c = ctx(); if (c.err) return c.err;
    if (vTrack < 0 || vTrack >= trackCount(c, "video")) {
      return fail("BAD_TRACK", "Video track V" + (vTrack + 1) + " doesn't exist on this timeline. Add it first (right-click the track header > Add Track).");
    }
    var a = tlFrame(c, fromSec), b = tlFrame(c, toSec), n = 0;
    trackItems(c, "video", vTrack).forEach(function (it) {
      try { if (it.GetStart() < b && it.GetEnd() > a) n++; } catch (e) {}
    });
    return { ok: true, busy: n };
  };

  api.ppCreateCaptionTrack = function (srtPath, srtName) {
    var c = ctx(); if (c.err) return c.err;
    if (!_fs.existsSync(srtPath)) return fail("SRT_MISSING", "SRT file not found at: " + srtPath);
    var items = importInto(c, binFolder(c, "Upasirasi"), [srtPath]);
    if (!items.length) return fail("IMPORT_FALSE", "Resolve couldn't import the subtitle file. It's saved at " + srtPath + ".");
    if (!trackCount(c, "subtitle")) { try { c.tl.AddTrack("subtitle"); } catch (e) {} }
    return { ok: true, mediaPool: true, attempts: ["resolve: media pool"] };
  };

  api.ppCaptionImport = function (pathsJson, binName) {
    var c = ctx(); if (c.err) return c.err;
    var paths = JSON.parse(pathsJson);
    if (!paths || !paths.length) return fail("IMPORT_FALSE", "No caption images to import.");
    var folder = binFolder(c, binName);
    if (!folder) return fail("IMPORT_FALSE", "Couldn't create the bin “" + binName + "”.");
    var byName = capBin(c, binName), have = {};
    if (paths.some(function (p) { return !/^(SS|HC)_/.test(_path.basename(p)); })) {
      arr(folder.GetClipList()).forEach(function (it) {
        try { var fp = it.GetClipProperty("File Path"); if (fp) have[pathKey(fp)] = it; } catch (e) {}
      });
    }
    var fresh = paths.filter(function (p) {
      var old = have[pathKey(p)];
      if (old) byName[_path.basename(p)] = old;
      return !old;
    });
    var items = fresh.length ? importInto(c, folder, fresh) : [];
    if (fresh.length && !items.length) return fail("IMPORT_FALSE", "Resolve couldn't import the files.");
    items.forEach(function (it) { try { byName[it.GetName()] = it; } catch (e) {} });
    if (items.length === 1 && fresh.length === 1) byName[_path.basename(fresh[0])] = items[0];
    return { ok: true, count: items.length, reused: paths.length - fresh.length };
  };

  var _capBins = {};
  function pathKey(p) {
    var k = String(p).replace(/\\/g, "/");
    return process.platform === "win32" ? k.toLowerCase() : k;
  }
  function capBin(c, binName) {
    var id = "";
    try { id = c.p.GetUniqueId(); } catch (e) { try { id = c.p.GetName(); } catch (e2) {} }
    var key = id + "|" + binName;
    return _capBins[key] || (_capBins[key] = {});
  }
  function capClips(c, binName, names) {
    var byName = capBin(c, binName);
    if (names.some(function (n) { return !byName[n]; })) {
      arr(binFolder(c, binName).GetClipList()).forEach(function (it) { try { var n = it.GetName(); if (!byName[n]) byName[n] = it; } catch (e) {} });
    }
    return byName;
  }

  api.ppCaptionPlace = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson);
    if (job.vTrack < 0 || job.vTrack >= trackCount(c, "video")) return fail("BAD_TRACK", "Video track V" + (job.vTrack + 1) + " doesn't exist.");
    var byName = capClips(c, job.binName, job.items.map(function (it) { return it.name; }));

    var fps = fpsOf(c), placed = 0, failed = [], short = 0, todo = [];
    job.items.forEach(function (it) {
      var mpi = byName[it.name];
      if (!mpi) { failed.push(it.name + ": not in bin"); return; }
      var len = Math.max(1, Math.round((it.end - it.start) * fps)), marked = false;
      try { marked = mpi.SetMarkInOut(0, len - 1) === true; } catch (e) {}
      var info = { mediaPoolItem: mpi, mediaType: 1, trackIndex: job.vTrack + 1, recordFrame: tlFrame(c, it.start) };
      if (!marked) { info.startFrame = 0; info.endFrame = len - 1; }
      todo.push({ it: it, info: info, len: len });
    });
    var res = [];
    if (todo.length) {
      try { res = arr(c.mp.AppendToTimeline(todo.map(function (t) { return t.info; }))); } catch (e) { res = []; }
    }
    var at = {};
    res.forEach(function (r) { try { at[r.GetStart()] = r; } catch (e) {} });
    todo.forEach(function (t, k) {
      var got = res.length === todo.length ? res[k] : at[t.info.recordFrame];
      if (!got) {
        var one = [];
        try { one = arr(c.mp.AppendToTimeline([t.info])); } catch (e) { failed.push(t.it.name + ": " + e); return; }
        if (!one.length) { failed.push(t.it.name + ": Resolve didn't place it"); return; }
        got = one[0];
      }
      if (k === 0 || short) { try { if (got.GetDuration() < t.len) short++; } catch (e) {} }
      placed++;
    });
    var warn = [];
    if (job.motionOn && job.items.some(function (i) { return i.motion; })) warn.push("Resolve's scripting API can't add keyframes, so the captions are placed without motion");
    if (short) warn.push(short + " caption" + (short === 1 ? " is" : "s are") + " shorter than planned; Resolve limits stills to the Standard still duration in Preferences > User > Editing");
    return { ok: placed > 0 || !job.items.length, placed: placed, failed: failed, motionWarn: warn.join("; ") };
  };

  function timelineById(p, id) {
    for (var i = 1; i <= p.GetTimelineCount(); i++) { var t = p.GetTimelineByIndex(i); if (t && t.GetUniqueId() === id) return t; }
    return null;
  }

  api.ppHopecoreSource = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson), src = (job.shorts || {})[c.tl.GetUniqueId()], spoken = tlSec(c, c.tl.GetEndFrame());
    if (src && src.id) { spoken = src.sec; src = src.id; }
    if (!src || job.lastEnd <= spoken + 0.5) return { ok: true, moved: false };
    var t = timelineById(c.p, src);
    if (!t) return fail("NO_SOURCE", "This is a Hopecore short and its original timeline is gone. Open the timeline this transcript belongs to.");
    if (!c.p.SetCurrentTimeline(t)) return fail("NO_SOURCE", "Open the original timeline " + t.GetName() + " first.");
    return { ok: true, moved: true, name: t.GetName() };
  };

  function markText(it) {
    try {
      var names = arr(it.GetFusionCompNameList());
      it.RenameFusionCompByName(names[names.length - 1], TEXT_COMP);
    } catch (e) {}
  }

  function ownOverlay(it) {
    try { if (arr(it.GetFusionCompNameList()).indexOf(TEXT_COMP) >= 0) return true; } catch (e) {}
    try {
      var m = it.GetMediaPoolItem(), n = m ? m.GetName() : it.GetName();
      return /^(SS|HC)_.*\.png$/i.test(n) || n === TEXT_CLIP;
    } catch (e) { return false; }
  }

  api.ppHopecoreShort = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson), src = c.tl, srcId = src.GetUniqueId(), s = settings(c), made = null, clean = null;
    var undo = function (code, msg) {
      try { c.p.SetCurrentTimeline(src); } catch (e) {}
      try { var gone = [made, clean].filter(Boolean); if (gone.length) c.mp.DeleteTimelines(gone); } catch (e) {}
      return fail(code, msg);
    };
    try {
      var names = {}, base = src.GetName(), n = c.p.GetTimelineCount();
      for (var i = 1; i <= n; i++) names[c.p.GetTimelineByIndex(i).GetName()] = true;
      var free = function (want) { var x = want, k = 2; while (names[x]) x = want + " " + k++; names[x] = true; return x; };

      var broll = {};
      arr(c.mp.GetRootFolder().GetSubFolderList()).forEach(function (f) {
        if (f.GetName() === "Upasirasi B-Roll") arr(f.GetClipList()).forEach(function (m) { broll[m.GetUniqueId()] = true; });
      });
      var overlays = function (cc) {
        var out = [];
        for (var v = 0; v < trackCount(cc, "video"); v++) trackItems(cc, "video", v).forEach(function (it) {
          var m = null;
          try { m = it.GetMediaPoolItem(); } catch (e) {}
          if (ownOverlay(it) || (m && broll[m.GetUniqueId()])) out.push(it);
        });
        return out;
      };
      var from = src;
      if (overlays(c).length) {
        clean = src.DuplicateTimeline(free(base + " without captions"));
        if (!clean) return undo("SHORT_COPY", "Resolve couldn't copy the timeline to leave out the captions already on it.");
        c.p.SetCurrentTimeline(clean);
        var cc = { r: c.r, p: c.p, mp: c.mp, tl: clean }, old = overlays(cc);
        if (old.length) clean.DeleteClips(old, false);
        if (overlays(cc).length) return undo("SHORT_CLEAN", "Resolve couldn't remove the captions already on this timeline. Unlock its video tracks and try again.");
        from = clean;
      }

      var item = from.GetMediaPoolItem ? from.GetMediaPoolItem() : null;
      if (!item) return undo("SHORT_NEST", "This version of Resolve can't place a timeline inside another one. Update DaVinci Resolve, or build at full length.");

      made = c.mp.CreateEmptyTimeline(free(base + job.suffix));
      if (!made) return undo("SHORT_NEW", "Resolve couldn't create the short timeline.");
      c.p.SetCurrentTimeline(made);
      var d = { r: c.r, p: c.p, mp: c.mp, tl: made };
      var put = function (k, v) {
        if (v === undefined || v === null || v === "") return;
        var o = {}; o[k] = String(v);
        try { if (made.SetSettings && made.SetSettings(o)) return; } catch (e) {}
        try { made.SetSetting(k, String(v)); } catch (e) {}
      };
      var now = settings(d);
      if (fpsOf(d) !== fpsOf(c) || String(now.timelineResolutionWidth) !== String(s.timelineResolutionWidth) || String(now.timelineResolutionHeight) !== String(s.timelineResolutionHeight)) {
        put("useCustomSettings", "1");
        put("timelineFrameRate", s.timelineFrameRate);
        put("timelineResolutionWidth", s.timelineResolutionWidth);
        put("timelineResolutionHeight", s.timelineResolutionHeight);
        now = settings(d);
      }
      if (Math.abs(fpsOf(d) - fpsOf(c)) > 0.01 || String(now.timelineResolutionWidth) !== String(s.timelineResolutionWidth) || String(now.timelineResolutionHeight) !== String(s.timelineResolutionHeight)) {
        return undo("SHORT_SETTINGS", "Resolve didn't give the short timeline the same size and frame rate as the original.");
      }

      var zero = startFrame(d), at = 0, pieces = [];
      for (var k = 0; k < job.ranges.length; k++) {
        var r = job.ranges[k];
        var got = arr(c.mp.AppendToTimeline([{ mediaPoolItem: item, startFrame: r.startFrame, endFrame: r.startFrame + r.frames - 1, recordFrame: zero + at }])).filter(Boolean);
        if (!got.length) return undo("SHORT_PLACE", "Resolve didn't place part " + (k + 1) + " of the short.");
        var len = r.frames, pos = zero + at;
        try { len = got[0].GetDuration() || len; pos = got[0].GetStart(); } catch (e) {}
        if (pos !== zero + at || Math.abs(len - r.frames) > 2) return undo("SHORT_PLACE", "Resolve placed part " + (k + 1) + " of the short at the wrong length or position.");
        if (r.zoom > 1.001) got.forEach(function (it) { try { it.SetProperty("ZoomX", r.zoom); it.SetProperty("ZoomY", r.zoom); } catch (e) {} });
        pieces.push({ at: at, frames: len });
        at += len;
      }
      return { ok: true, id: made.GetUniqueId(), sourceId: srcId, name: made.GetName(), pieces: pieces, frames: at, warning: clean ? "The original already had captions, so the short uses a copy called " + clean.GetName() + ". Keep that copy" : "" };
    } catch (e) { return undo("SHORT_ERR", "Couldn't make the short timeline: " + (e && e.message || e)); }
  };

  api.ppPlaceSpanImage = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson);
    if (job.vTrack < 0 || job.vTrack >= trackCount(c, "video")) return fail("BAD_TRACK", "Video track V" + (job.vTrack + 1) + " doesn't exist.");
    var byName = capClips(c, job.binName, [job.name]);
    var mpi = byName[job.name];
    if (!mpi) return fail("NOT_IN_BIN", job.name + ": not in bin");
    var fps = fpsOf(c);
    var startF = tlFrame(c, job.start), endF = tlFrame(c, job.end);
    if (endF <= startF) endF = startF + 1;
    var cur = startF, placed = 0, guard = 0;
    while (cur < endF && guard < 3000) {
      guard++;
      var need = endF - cur;
      var marked = false;
      try { marked = mpi.SetMarkInOut(0, need - 1) === true; } catch (e) {}
      var info = { mediaPoolItem: mpi, mediaType: 1, trackIndex: job.vTrack + 1, recordFrame: cur };
      if (!marked) { info.startFrame = 0; info.endFrame = need - 1; }
      var res = [];
      try { res = arr(c.mp.AppendToTimeline([info])); } catch (e) { return fail("SPAN_ERR", String(e)); }
      if (!res.length) return fail("SPAN_ERR", "Resolve didn't place the frame overlay.");
      var gotDur = need;
      try { var d = res[0].GetDuration(); if (d > 0) gotDur = d; } catch (e) {}
      placed++;
      if (gotDur <= 0) break;
      cur += gotDur;
    }
    return { ok: placed > 0, placed: placed, endFrame: cur };
  };

  api.ppPlaceBroll = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson);
    if (job.vTrack < 0 || job.vTrack >= trackCount(c, "video")) return fail("BAD_TRACK", "Video track V" + (job.vTrack + 1) + " doesn't exist.");
    var byName = capClips(c, job.binName, job.items.map(function (it) { return it.name; }));
    var fps = fpsOf(c), s = settings(c);
    var W = parseInt(s.timelineResolutionWidth, 10) || 1080;
    var H = parseInt(s.timelineResolutionHeight, 10) || 1920;
    var cardW = W * (job.cardWFrac || 0.9), cardH = job.cardHFrac ? H * job.cardHFrac : Math.min(H * 0.86, cardW * 0.94);
    var placed = 0, failed = [], last = null;
    job.items.forEach(function (it) {
      var mpi = byName[it.name];
      if (!mpi) { failed.push(it.name + ": not in bin"); return; }
      var clipFps = fps;
      try { var cf = parseFloat(mpi.GetClipProperty("FPS")); if (cf > 0) clipFps = cf; } catch (e) {}
      var clipFrames = 0;
      try { clipFrames = parseInt(mpi.GetClipProperty("Frames"), 10) || 0; } catch (e) {}
      var zoom = 1;
      try {
        var rm = /(\d+)\s*x\s*(\d+)/i.exec(String(mpi.GetClipProperty("Resolution") || ""));
        if (rm) {
          var sw = +rm[1], sh = +rm[2];
          if (sw > 0 && sh > 0) {
            var fitW = Math.min(W, H * sw / sh), fitH = Math.min(H, W * sh / sw);
            zoom = Math.max(1, cardW / fitW, cardH / fitH);
          }
        }
      } catch (e) {}
      var startF = tlFrame(c, it.start), endF = tlFrame(c, it.end);
      if (last !== null) startF = endF - startF > 6 ? Math.max(startF, last) : startF;
      if (endF <= startF) return;
      var inF = Math.max(0, Math.round((it.inSec || 0) * clipFps));
      if (clipFrames > 0 && inF >= clipFrames - 2) inF = 0;
      var cur = startF, guard = 0;
      while (cur < endF && guard < 60) {
        if (guard && endF - cur <= 3) break;
        guard++;
        var need = endF - cur;
        var sF = guard === 1 ? inF : 0;
        var srcNeed = Math.max(1, Math.ceil(need * clipFps / fps - 0.01));
        var eF = clipFrames > 0 ? Math.min(clipFrames - 1, sF + srcNeed - 1) : (sF + srcNeed - 1);
        var info = { mediaPoolItem: mpi, mediaType: 1, trackIndex: job.vTrack + 1, recordFrame: cur, startFrame: sF, endFrame: eF };
        var res = [];
        try { res = arr(c.mp.AppendToTimeline([info])); } catch (e) { failed.push(it.name + ": " + e); break; }
        if (!res.length) { failed.push(it.name + ": Resolve didn't place it"); break; }
        if (zoom > 1.02) {
          try { res[0].SetProperty("ZoomX", zoom); res[0].SetProperty("ZoomY", zoom); } catch (e) {}
        }
        var gotDur = need;
        try { var d = res[0].GetDuration(); if (d > 0) gotDur = d; } catch (e) {}
        placed++;
        if (gotDur <= 0) break;
        cur += gotDur;
        last = cur;
      }
    });
    return { ok: placed > 0 || !job.items.length, placed: placed, failed: failed, endFrame: last === null ? 0 : last - startFrame(c) };
  };

  var TP_EM = 0.5926;
  var TEXT_BIN = "Upasirasi Text";
  var TEXT_CLIP = "Upasirasi Text+";
  var TEXT_COMP = "Upasirasi text";
  var _pluginRoot = _path.dirname(require("url").fileURLToPath(window.location.href));

  function findFolder(folder, name, depth) {
    var subs = arr(folder.GetSubFolderList());
    for (var i = 0; i < subs.length; i++) if (subs[i].GetName() === name) return subs[i];
    if (depth > 0) for (var j = 0; j < subs.length; j++) { var f = findFolder(subs[j], name, depth - 1); if (f) return f; }
    return null;
  }
  function isTitleClip(mpi) {
    var t = "";
    try { t = String(mpi.GetClipProperty("Type") || ""); } catch (e) {}
    return /fusion|title|generator/i.test(t);
  }
  function findTextTemplate(c) {
    var f = findFolder(c.mp.GetRootFolder(), TEXT_BIN, 2);
    if (!f) return null;
    var clips = arr(f.GetClipList()), pick = null;
    clips.forEach(function (it) {
      var n = "";
      try { n = it.GetName(); } catch (e) {}
      if (!pick && n === TEXT_CLIP) pick = it;
    });
    if (!pick) clips.forEach(function (it) { if (!pick && isTitleClip(it)) pick = it; });
    return pick;
  }
  function ensureTextTemplate(c) {
    var t = findTextTemplate(c);
    if (t) return t;
    var drb = _path.join(_pluginRoot, "assets", "resolve", "upasirasi-text.drb");
    if (_fs.existsSync(drb)) {
      var prev = null;
      try { prev = c.mp.GetCurrentFolder(); } catch (e) {}
      try { c.mp.SetCurrentFolder(c.mp.GetRootFolder()); } catch (e) {}
      try { c.mp.ImportFolderFromFile(drb); } catch (e) {}
      if (prev) { try { c.mp.SetCurrentFolder(prev); } catch (e) {} }
      t = findTextTemplate(c);
    }
    return t;
  }

  function luaStr(s) {
    return "\"" + String(s).replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/\r/g, "").replace(/\n/g, "\\n") + "\"";
  }
  function num(v) { return String(Math.round((+v || 0) * 1e5) / 1e5); }
  function sameColor(a, b) { return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) + Math.abs(a.a - b.a) < 0.004; }
  function spline(name, keys) {
    var kf = keys.map(function (k) { return "[" + k[0] + "] = { " + num(k[1]) + ", Flags = { Linear = true } }"; });
    return "\t\t" + name + " = BezierSpline {\n\t\t\tKeyFrames = {\n\t\t\t\t" + kf.join(",\n\t\t\t\t") + "\n\t\t\t}\n\t\t},\n";
  }
  function motionKeys(list, fps, toValue) {
    var seen = {}, out = [];
    list.forEach(function (k) {
      var f = Math.max(0, Math.round(k[0] * fps));
      if (seen[f]) return;
      seen[f] = true;
      out.push([f, toValue(k[1])]);
    });
    return out;
  }

  function textComp(spec, frames, fps, motion) {
    var W = spec.W, H = spec.H, text = "", ranges = [];
    spec.lines.forEach(function (line, li) {
      if (li) text += "\n";
      line.forEach(function (w, wi) {
        if (wi) text += " ";
        var s = text.length;
        text += w.text;
        ranges.push({ w: w, s: s, e: text.length - 1 });
      });
    });
    var base = ranges[0].w;
    var hollow = !!(spec.stroke && spec.stroke.hollow);
    var fillOf = function (w) { return hollow && !w.boxed && sameColor(w.color, base.color) ? { r: 0, g: 0, b: 0, a: 0 } : w.color; };
    var cls = [];
    var rgba = function (s, e, col, ix) {
      var tag = ix ? ", Index = " + ix : "";
      [2401, 2402, 2403, 2404].forEach(function (id, k) {
        var v = k === 3 ? col.a : [col.r, col.g, col.b][k] * col.a;
        cls.push("{ " + id + ", " + s + ", " + e + tag + ", Value = " + num(v) + " }");
      });
    };
    var clear = { r: 0, g: 0, b: 0, a: 0 };
    ranges.forEach(function (r) {
      var w = r.w, s = r.s, e = r.e;
      if (w.family !== base.family) cls.push("{ 100, " + s + ", " + e + ", String = " + luaStr(w.family) + " }");
      if (w.style !== base.style || w.family !== base.family) cls.push("{ 109, " + s + ", " + e + ", String = " + luaStr(w.style) + " }");
      if (Math.abs(w.size - base.size) > 0.5) cls.push("{ 102, " + s + ", " + e + ", Value = " + num(w.size / (W * TP_EM)) + " }");
      if (w.hidden) {
        [0, 1, 2, 3].forEach(function (ix) { rgba(s, e, clear, ix); });
        return;
      }
      if (!sameColor(fillOf(w), fillOf(base))) rgba(s, e, fillOf(w), 0);
    });

    var inp = [];
    var add = function (k, v) { inp.push("\t\t\t\t" + k + " = Input { Value = " + v + ", },"); };
    add("GlobalOut", Math.max(0, frames - 1));
    add("Width", W); add("Height", H);
    add("UseFrameFormatSettings", 1);
    inp.push("\t\t\t\tStyledText = Input { SourceOp = \"Upasirasi\", Source = \"StyledText\", },");
    add("Font", luaStr(base.family)); add("Style", luaStr(base.style));
    add("Size", num(base.size / (W * TP_EM)));
    var pm = function (n, col) { add("Red" + n, num(col.r * col.a)); add("Green" + n, num(col.g * col.a)); add("Blue" + n, num(col.b * col.a)); add("Alpha" + n, num(col.a)); };
    pm(1, fillOf(base));
    add("VerticalJustificationNew", 3);
    add("HorizontalJustificationNew", spec.align === "left" ? 0 : 3);
    if (spec.align === "left") add("HorizontalLeftCenterRight", -1);
    add("Center", "{ " + num(spec.cx / W) + ", " + num(1 - spec.cy / H) + " }");
    if (spec.stroke) {
      add("Enabled2", 1);
      add("Thickness2", num(spec.stroke.px / base.size));
      add("OutsideOnly2", 1);
      add("JoinStyle2", 2);
      pm(2, spec.stroke.color);
    }
    if (spec.shadow) {
      add("Enabled3", 1);
      pm(3, spec.shadow.color);
      add("Softness3", num(1 + spec.shadow.blur / 4));
      add("Offset3", "{ " + num(spec.shadow.dx / W) + ", " + num(-spec.shadow.dy / H) + " }");
    }
    if (spec.box && spec.box.level !== "word") {
      add("Enabled4", 1);
      add("Level4", spec.box.level === "line" ? 1 : 0);
      add("ExtendHorizontal4", num(spec.box.padX / base.size));
      add("ExtendVertical4", num(spec.box.padY / base.size));
      add("Round4", num(spec.box.round));
      pm(4, spec.box.color);
    }

    var extra = "", xf = [];
    var pivot = "{ " + num(spec.cx / W) + ", " + num(1 - spec.cy / H) + " }";
    xf.push("\t\t\t\tPivot = Input { Value = " + pivot + ", },");
    var m = motion || {};
    var pills = "", top = "Template", np = 0;
    if (spec.box && spec.box.level === "word") {
      var bc = spec.box.color, T = "\t\t\t\t";
      spec.lines.forEach(function (ln) {
        ln.forEach(function (w) {
          if (!w.boxed || w.hidden || w.x == null) return;
          np++;
          var pi = [], pa = function (k, v) { pi.push(T + k + " = Input { Value = " + v + ", },"); };
          pa("GlobalOut", Math.max(0, frames - 1)); pa("Width", W); pa("Height", H);
          pa("StyledText", luaStr(w.text)); pa("Font", luaStr(w.family)); pa("Style", luaStr(w.style));
          pa("Size", num(w.size / (W * TP_EM)));
          pa("Red1", 0); pa("Green1", 0); pa("Blue1", 0); pa("Alpha1", 0);
          pa("VerticalJustificationNew", 3); pa("HorizontalJustificationNew", 3);
          pa("Center", "{ " + num((w.x + w.w / 2) / W) + ", " + num(1 - w.cy / H) + " }");
          pa("Enabled4", 1); pa("Level4", 1);
          pa("ExtendHorizontal4", num(spec.box.padX / w.size * 0.4 - 0.21)); pa("ExtendVertical4", num(spec.box.padY / w.size * 0.6));
          pa("Round4", num(spec.box.round * 0.6));
          pa("Red4", num(bc.r * bc.a)); pa("Green4", num(bc.g * bc.a)); pa("Blue4", num(bc.b * bc.a)); pa("Alpha4", num(bc.a));
          if (m.opacity && m.opacity.length) pi.push(T + "Opacity4 = Input { SourceOp = \"UpasirasiOpacity\", Source = \"Value\", },");
          pills += "\t\tUpasirasiPill" + np + " = TextPlus {\n\t\t\tInputs = {\n" + pi.join("\n") + "\n\t\t\t},\n\t\t},\n" +
            "\t\tUpasirasiPillMerge" + np + " = Merge {\n\t\t\tInputs = {\n" +
            T + "Background = Input { SourceOp = \"UpasirasiPill" + np + "\", Source = \"Output\", },\n" +
            T + "Foreground = Input { SourceOp = \"" + top + "\", Source = \"Output\", },\n" +
            T + "PerformDepthMerge = Input { Value = 0, },\n\t\t\t},\n\t\t},\n";
          top = "UpasirasiPillMerge" + np;
        });
      });
    }
    xf.push("\t\t\t\tInput = Input { SourceOp = \"" + top + "\", Source = \"Output\", },");
    if (m.position && m.position.length) {
      extra += spline("UpasirasiX", motionKeys(m.position, fps, function (d) { return 0.5 + d[0]; }));
      extra += spline("UpasirasiY", motionKeys(m.position, fps, function (d) { return 0.5 - d[1]; }));
      extra += "\t\tUpasirasiPath = XYPath {\n\t\t\tInputs = {\n\t\t\t\tX = Input { SourceOp = \"UpasirasiX\", Source = \"Value\", },\n\t\t\t\tY = Input { SourceOp = \"UpasirasiY\", Source = \"Value\", },\n\t\t\t},\n\t\t},\n";
      xf.push("\t\t\t\tCenter = Input { SourceOp = \"UpasirasiPath\", Source = \"Value\", },");
    }
    if (m.scale && m.scale.length) {
      extra += spline("UpasirasiSize", motionKeys(m.scale, fps, function (v) { return v / 100; }));
      xf.push("\t\t\t\tSize = Input { SourceOp = \"UpasirasiSize\", Source = \"Value\", },");
    }
    if (m.rotation && m.rotation.length) {
      extra += spline("UpasirasiAngle", motionKeys(m.rotation, fps, function (v) { return -v - spec.tilt; }));
      xf.push("\t\t\t\tAngle = Input { SourceOp = \"UpasirasiAngle\", Source = \"Value\", },");
    } else if (spec.tilt) {
      xf.push("\t\t\t\tAngle = Input { Value = " + num(-spec.tilt) + ", },");
    }
    if (m.opacity && m.opacity.length) {
      extra += spline("UpasirasiOpacity", motionKeys(m.opacity, fps, function (v) { return v / 100; }));
      [1, 2, 3, 4].forEach(function (n) { inp.push("\t\t\t\tOpacity" + n + " = Input { SourceOp = \"UpasirasiOpacity\", Source = \"Value\", },"); });
    }

    return "Composition {\n\tTools = {\n" +
      "\t\tTemplate = TextPlus {\n\t\t\tInputs = {\n" + inp.join("\n") + "\n\t\t\t},\n\t\t},\n" +
      "\t\tUpasirasi = StyledTextCLS {\n\t\t\tInputs = {\n\t\t\t\tText = Input { Value = " + luaStr(text) + ", },\n" +
      "\t\t\t\tCharacterLevelStyling = Input {\n\t\t\t\t\tValue = StyledText {\n\t\t\t\t\t\tArray = {\n\t\t\t\t\t\t\t" + cls.join(",\n\t\t\t\t\t\t\t") +
      "\n\t\t\t\t\t\t},\n\t\t\t\t\t\tValue = \"\"\n\t\t\t\t\t},\n\t\t\t\t},\n\t\t\t},\n\t\t},\n" +
      extra + pills +
      "\t\tUpasirasiMove = Transform {\n\t\t\tInputs = {\n" + xf.join("\n") + "\n\t\t\t},\n\t\t},\n" +
      "\t\tMediaOut1 = Saver {\n\t\t\tInputs = {\n\t\t\t\tIndex = Input { Value = \"0\", },\n\t\t\t\tInput = Input { SourceOp = \"UpasirasiMove\", Source = \"Output\", },\n\t\t\t},\n\t\t},\n" +
      "\t},\n}\n";
  }

  function piecesComp(spec, frames, fps) {
    var sizeOf = function (r) { return num(r.size * r.height / (spec.W * 0.8)); };
    var W = spec.W, H = spec.H, T = "\t\t\t\t", tools = "", names = [];
    var tool = function (name, type, rows) { return "\t\t" + name + " = " + type + " {\n\t\t\tInputs = {\n" + rows.join("\n") + "\n\t\t\t},\n\t\t},\n"; };
    var val = function (k, v) { return T + k + " = Input { Value = " + v + ", },"; };
    var link = function (k, op, src) { return T + k + " = Input { SourceOp = \"" + op + "\", Source = \"" + src + "\", },"; };
    spec.pieces.forEach(function (p, pi) {
      var n = pi ? pi + 1 : "", name = "Template" + n, text = "", runs = [];
      p.lines.forEach(function (line, li) {
        if (li) text += "\n";
        line.forEach(function (r, ri) {
          if (ri) text += " ";
          runs.push({ r: r, s: text.length, e: text.length + r.text.length - 1 });
          text += r.text;
        });
      });
      var base = runs[0].r, cls = [];
      runs.forEach(function (x) {
        var r = x.r, at = ", " + x.s + ", " + x.e + ", ";
        if (r.family !== base.family) cls.push("{ 100" + at + "String = " + luaStr(r.family) + " }");
        if (r.style !== base.style || r.family !== base.family) cls.push("{ 109" + at + "String = " + luaStr(r.style) + " }");
        if (sizeOf(r) !== sizeOf(base)) cls.push("{ 102" + at + "Value = " + sizeOf(r) + " }");
        if (r.underline) cls.push("{ 105" + at + "Value = 1 }");
        if (!sameColor(r.color, base.color)) [r.color.r, r.color.g, r.color.b, r.color.a].forEach(function (v, k) { cls.push("{ " + (2401 + k) + at + "Value = " + num(v) + " }"); });
      });
      var shownChars = function (count) {
        var end = 0;
        runs.forEach(function (x) {
          if (x.r.last < count) end = x.e + 1;
          else if (x.r.first < count) end = x.s + x.r.text.split(" ").slice(0, count - x.r.first).join(" ").length;
        });
        return end;
      };
      var keys = [], total = text.length;
      spec.reveal.forEach(function (k) {
        var f = Math.max(0, Math.round(k[0] * fps)), v = shownChars(k[1]) / total;
        if (keys.length && keys[keys.length - 1][0] === f) keys[keys.length - 1][1] = v;
        else if (!keys.length || keys[keys.length - 1][1] !== v) keys.push([f, v]);
      });
      var rows = [
        val("GlobalOut", Math.max(0, frames - 1)), val("Width", W), val("Height", H), val("UseFrameFormatSettings", 1),
        link("StyledText", "Upasirasi" + n, "StyledText"), val("Font", luaStr(base.family)), val("Style", luaStr(base.style)), val("Size", sizeOf(base)),
        val("Red1", num(base.color.r)), val("Green1", num(base.color.g)), val("Blue1", num(base.color.b)), val("Alpha1", num(base.color.a)),
        val("VerticalJustificationNew", 3), val("HorizontalJustificationNew", 3),
        val("Enabled2", 1), val("Thickness2", 0.045), val("OutsideOnly2", 1), val("JoinStyle2", 2), val("Red2", 0), val("Green2", 0), val("Blue2", 0), val("Alpha2", 0.88),
        val("Enabled3", 1), val("Red3", 0), val("Green3", 0), val("Blue3", 0), val("Alpha3", 0.94), val("Softness3", num(1 + base.size * 0.14 / 4)),
        val("Offset3", "{ " + num(base.size * 0.028 / W) + ", " + num(-base.size * 0.055 / H) + " }")
      ];
      if (p.arc) {
        rows.push(val("LayoutType", 2), val("LayoutRotation", 1), val("LayoutWidth", num(2 * p.arc.radius / W)), val("LayoutHeight", num(2 * p.arc.radius / W)),
          val("Center", "{ " + num(p.arc.cx / W) + ", " + num(1 - (p.arc.top + p.arc.radius) / H) + " }"));
      } else {
        rows.push(val("Center", "{ " + num(p.cx / W) + ", " + num(1 - p.cy / H) + " }"));
        if (p.tilt) rows.push(val("LayoutRotation", 1), val("AngleZ", num(p.tilt)));
      }
      if (keys.length > 1) {
        rows.push(link("End", "UpasirasiReveal" + n, "Value"));
        tools += "\t\tUpasirasiReveal" + n + " = BezierSpline {\n\t\t\tKeyFrames = {\n" + keys.map(function (k) { return T + "[" + k[0] + "] = { " + num(k[1]) + ", Flags = { StepIn = true } }"; }).join(",\n") + "\n\t\t\t}\n\t\t},\n";
      }
      tools += tool(name, "TextPlus", rows);
      tools += tool("Upasirasi" + n, "StyledTextCLS", [val("Text", luaStr(text)), T + "CharacterLevelStyling = Input { Value = StyledText { Array = {\n" + T + cls.join(",\n" + T) + "\n" + T + "}, Value = \"\" }, },"]);
      names.push(name);
    });
    var top = names[0];
    if (spec.black || names.length > 1) {
      top = "UpasirasiBack";
      tools += tool(top, "Background", [val("GlobalOut", Math.max(0, frames - 1)), val("Width", W), val("Height", H), val("UseFrameFormatSettings", 1), val("TopLeftRed", 0), val("TopLeftGreen", 0), val("TopLeftBlue", 0), val("TopLeftAlpha", spec.black ? 1 : 0)]);
      names.forEach(function (name, i) {
        var m = "UpasirasiMerge" + (i + 1);
        tools += tool(m, "Merge", [link("Background", top, "Output"), link("Foreground", name, "Output"), val("PerformDepthMerge", 0)]);
        top = m;
      });
    }
    return "Composition {\n\tTools = {\n" + tools + tool("MediaOut1", "Saver", [val("Index", "\"0\""), link("Input", top, "Output")]) + "\t},\n}\n";
  }

  api.ppTextTemplateReady = function () {
    var c = ctx(); if (c.err) return c.err;
    var t = ensureTextTemplate(c);
    if (!t) return fail("NO_TEXT_TEMPLATE", "Couldn't find the Text+ template. In the Effects library open Titles, drag a Text+ onto the timeline, then drag that clip into the Media Pool bin “" + TEXT_BIN + "” and try again.");
    return { ok: true };
  };

  api.ppTextPlace = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson);
    if (job.vTrack < 0 || job.vTrack >= trackCount(c, "video")) return fail("BAD_TRACK", "Video track V" + (job.vTrack + 1) + " doesn't exist.");
    var tpl = ensureTextTemplate(c);
    if (!tpl) return api.ppTextTemplateReady();
    var fps = fpsOf(c), placed = 0, failed = [];
    var dir = job.dir || _path.join(_os.tmpdir(), "upasirasi-text");
    try { _fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    job.items.forEach(function (it, i) {
      var len = Math.max(1, Math.round((it.end - it.start) * fps));
      var res = [];
      try {
        res = arr(c.mp.AppendToTimeline([{ mediaPoolItem: tpl, startFrame: 0, endFrame: len - 1, mediaType: 1, trackIndex: job.vTrack + 1, recordFrame: tlFrame(c, it.start) }]));
      } catch (e) { failed.push((it.spec.text || "") + ": " + e); return; }
      if (!res.length) { failed.push((it.spec.text || "") + ": Resolve didn't place it"); return; }
      var file = _path.join(dir, (job.prefix || "text") + "_" + i + ".comp");
      var ok = false;
      try {
        _fs.writeFileSync(file, it.spec.pieces ? piecesComp(it.spec, len, fps) : textComp(it.spec, len, fps, it.motion), "utf8");
        ok = !!res[0].ImportFusionComp(file);
        if (ok) markText(res[0]);
      } catch (e) {}
      try { res[0].SetName(String(it.spec.text || "Caption").slice(0, 60)); } catch (e) {}
      try { _fs.unlinkSync(file); } catch (e) {}
      if (!ok) {
        try { c.tl.DeleteClips([res[0]]); } catch (e) {}
        failed.push((it.spec.text || "") + ": the text couldn't be set");
        return;
      }
      placed++;
    });
    return { ok: placed > 0 || !job.items.length, placed: placed, failed: failed };
  };

  api.ppAddAudioToTimeline = function (audioPath, trackIndex, timeSec) {
    var c = ctx(); if (c.err) return c.err;
    if (!_fs.existsSync(audioPath)) return fail("AUDIO_MISSING", "Audio file not found: " + audioPath);
    if (trackIndex < 0 || trackIndex >= trackCount(c, "audio")) return fail("BAD_TRACK", "Audio track " + (trackIndex + 1) + " doesn't exist on this timeline.");
    var items = importInto(c, null, [audioPath]);
    if (!items.length) return fail("IMPORT_FALSE", "Resolve couldn't import the generated audio file.");
    var at = (typeof timeSec === "number" && timeSec >= 0) ? timeSec : playheadSec(c);
    var res = [];
    try { res = arr(c.mp.AppendToTimeline([{ mediaPoolItem: items[0], mediaType: 2, trackIndex: trackIndex + 1, recordFrame: tlFrame(c, at) }])); } catch (e) {}
    if (!res.length) return fail("INSERT_FAILED", "Couldn't place the audio clip on track A" + (trackIndex + 1) + ". It's in the Media Pool; drag it onto the timeline.");
    return { ok: true, track: trackIndex, time: at };
  };

  api.ppAddGraphicText = function (mogrtPath, text, vTrack, timeSec, durSec) {
    var c = ctx(); if (c.err) return c.err;
    if (typeof timeSec === "number" && timeSec >= 0) seekTo(c, timeSec);
    var item = null;
    try { item = c.tl.InsertFusionTitleIntoTimeline("Text+"); } catch (e) {}
    if (!item) return fail("GFX_ERR", "Resolve couldn't insert a Text+ title. Click the timeline on the Edit page, then try again.");
    var set = false;
    try {
      var comp = item.GetFusionCompByIndex(1);
      var tools = arr(comp.GetToolList(false, "TextPlus"));
      if (tools.length) { tools[0].SetInput("StyledText", text); set = true; }
    } catch (e) {}
    var note = "Text+ title added at the playhead (Resolve picks the track and the default title length; drag its end to change the length).";
    if (!set) return { ok: true, warn: true, error: note + " Its text couldn't be set automatically, so paste the FM text into the title's Inspector." };
    return { ok: true, warn: true, error: "" + note + " Make sure the FM Abhaya font is installed so it renders correctly." };
  };

  var MOGRT_NOTE = "Animated .mogrt templates only work in Premiere Pro. In DaVinci Resolve, use the styled captions on this tab instead: the panel draws them itself, so they work in both editors.";
  api.ppListAnimationTemplates = function () { return fail("NOT_IN_RESOLVE", MOGRT_NOTE); };
  api.ppAddAnimatedSubtitles = function () { return fail("NOT_IN_RESOLVE", MOGRT_NOTE); };

  function paint() {
    return new Promise(function (resolve) {
      var done = false;
      var go = function () { if (done) return; done = true; setTimeout(resolve, 0); };
      try { requestAnimationFrame(go); } catch (e) {}
      setTimeout(go, 60);
    });
  }

  function call(fnCall) {
    var m = /^\s*(pp\w+)\s*\(([\s\S]*)\)\s*;?\s*$/.exec(fnCall || "");
    if (!m || typeof api[m[1]] !== "function") {
      return Promise.resolve(fail("NOT_IN_RESOLVE", "This action isn't available in DaVinci Resolve (" + (m ? m[1] : fnCall) + ")."));
    }
    var args;

    try { args = new Function("return [" + m[2] + "];")(); }
    catch (e) { return Promise.resolve(fail("BAD_CALL", "Couldn't read the call arguments: " + e)); }
    return paint()
      .then(function () { return api[m[1]].apply(null, args); })
      .catch(function (e) { return fail("RESOLVE_ERR", String(e && e.message || e)); });
  }

  window.ResolveHost = {
    call: call,
    api: api,
    util: {
      arr: arr, resolveObj: resolveObj, project: project, ctx: ctx, settings: settings, fpsOf: fpsOf, isDropFrame: isDropFrame,
      tcToFrames: tcToFrames, framesToTc: framesToTc, startFrame: startFrame, tlFrame: tlFrame, tlSec: tlSec, playheadSec: playheadSec,
      seekTo: seekTo, binFolder: binFolder, importInto: importInto, trackCount: trackCount, trackItems: trackItems, paint: paint
    }
  };
})();
