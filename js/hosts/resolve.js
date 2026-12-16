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
  function itemKey(it) {
    try { var id = it.GetUniqueId(); if (id) return String(id); } catch (e) {}
    try { return it.GetStart() + ":" + it.GetEnd() + ":" + it.GetName(); } catch (e) { return String(Math.random()); }
  }
  function srtFirstCueSec(p) {
    try {
      var m = String(_fs.readFileSync(p, "utf8")).match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->/);
      if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / Math.pow(10, m[4].length);
    } catch (e) {}
    return null;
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
    return { ok: true, name: c.tl.GetName() };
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
    var s = settings(c);
    return {
      ok: true,
      w: parseInt(s.timelineResolutionWidth, 10) || 1920,
      h: parseInt(s.timelineResolutionHeight, 10) || 1080,
      fps: fpsOf(c),
      projectPath: ""
    };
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
    var before = {};
    trackItems(c, "subtitle", 0).forEach(function (it) { before[itemKey(it)] = true; });
    var placed = [];
    try { placed = arr(c.mp.AppendToTimeline([{ mediaPoolItem: items[0], recordFrame: startFrame(c), trackIndex: 1 }])); } catch (e) {}
    var added = trackItems(c, "subtitle", 0).filter(function (it) { return !before[itemKey(it)]; });
    var onSub = placed.some(function (it) {
      try { return String(arr(it.GetTrackTypeAndIndex())[0]).toLowerCase() === "subtitle"; } catch (e) { return false; }
    });
    var drag = " Drag “" + srtName + "” from the Media Pool (bin “Upasirasi”) onto the subtitle track, dropping it at the very start of the timeline, and the subtitles line up with the video.";
    if (!onSub || !added.length) {
      if (placed.length) { try { c.tl.DeleteClips(placed); } catch (e) {} }
      return fail("CAPTRACK_FALSE", "Resolve's API couldn't put the subtitles on a subtitle track." + drag);
    }
    var first = srtFirstCueSec(srtPath), got = Infinity;
    added.forEach(function (it) { try { got = Math.min(got, it.GetStart()); } catch (e) {} });
    if (first !== null && isFinite(got) && Math.abs(got - tlFrame(c, first)) > 2) {
      try { c.tl.DeleteClips(added); } catch (e) {}
      return fail("SUB_POSITION", "Resolve's scripting API always adds subtitle files after the last clip on the timeline, so Upasirasi took them back out." + drag + " Styled captions are placed at the right times automatically.");
    }
    return { ok: true, attempts: ["resolve: subtitle track"] };
  };

  api.ppCaptionImport = function (pathsJson, binName) {
    var c = ctx(); if (c.err) return c.err;
    var paths = JSON.parse(pathsJson);
    if (!paths || !paths.length) return fail("IMPORT_FALSE", "No caption images to import.");
    var folder = binFolder(c, binName);
    if (!folder) return fail("IMPORT_FALSE", "Couldn't create the bin “" + binName + "”.");
    var items = importInto(c, folder, paths);
    if (!items.length) return fail("IMPORT_FALSE", "Resolve couldn't import the caption images.");
    return { ok: true, count: arr(folder.GetClipList()).length };
  };

  api.ppCaptionPlace = function (jobJson) {
    var c = ctx(); if (c.err) return c.err;
    var job = JSON.parse(jobJson);
    if (job.vTrack < 0 || job.vTrack >= trackCount(c, "video")) return fail("BAD_TRACK", "Video track V" + (job.vTrack + 1) + " doesn't exist.");
    var byName = {};
    arr(binFolder(c, job.binName).GetClipList()).forEach(function (it) { try { byName[it.GetName()] = it; } catch (e) {} });

    var fps = fpsOf(c), placed = 0, failed = [], short = 0;
    job.items.forEach(function (it) {
      var mpi = byName[it.name];
      if (!mpi) { failed.push(it.name + ": not in bin"); return; }
      var len = Math.max(1, Math.round((it.end - it.start) * fps));
      var res = [], marked = false;
      try { marked = mpi.SetMarkInOut(0, len - 1) === true; } catch (e) {}
      var info = { mediaPoolItem: mpi, mediaType: 1, trackIndex: job.vTrack + 1, recordFrame: tlFrame(c, it.start) };
      if (!marked) { info.startFrame = 0; info.endFrame = len - 1; }
      try {
        res = arr(c.mp.AppendToTimeline([info]));
      } catch (e) { failed.push(it.name + ": " + e); return; }
      if (!res.length) { failed.push(it.name + ": Resolve didn't place it"); return; }
      try { if (res[0].GetDuration() < len) short++; } catch (e) {}
      placed++;
    });
    var warn = [];
    if (job.motionOn && job.items.some(function (i) { return i.motion; })) warn.push("Resolve's scripting API can't add keyframes, so the captions are placed without motion");
    if (short) warn.push(short + " caption" + (short === 1 ? " is" : "s are") + " shorter than planned; Resolve limits stills to the Standard still duration in Preferences > User > Editing");
    return { ok: placed > 0 || !job.items.length, placed: placed, failed: failed, motionWarn: warn.join("; ") };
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

  function call(fnCall) {
    var m = /^\s*(pp\w+)\s*\(([\s\S]*)\)\s*;?\s*$/.exec(fnCall || "");
    if (!m || typeof api[m[1]] !== "function") {
      return Promise.resolve(fail("NOT_IN_RESOLVE", "This action isn't available in DaVinci Resolve (" + (m ? m[1] : fnCall) + ")."));
    }
    var args;

    try { args = new Function("return [" + m[2] + "];")(); }
    catch (e) { return Promise.resolve(fail("BAD_CALL", "Couldn't read the call arguments: " + e)); }
    return Promise.resolve()
      .then(function () { return api[m[1]].apply(null, args); })
      .catch(function (e) { return fail("RESOLVE_ERR", String(e && e.message || e)); });
  }

  window.ResolveHost = { call: call, api: api };
})();
