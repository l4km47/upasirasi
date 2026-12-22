if (typeof JSON === "undefined") {
  JSON = {};
}
if (typeof JSON.stringify !== "function") {
  JSON.stringify = function (obj) {
    var t = typeof obj;
    if (obj === null) return "null";
    if (t === "number" || t === "boolean") return String(obj);
    if (t === "string") {
      return '"' + obj.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
        .replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t") + '"';
    }
    if (t === "object") {
      if (obj instanceof Array) {
        var arrParts = [];
        for (var i = 0; i < obj.length; i++) arrParts.push(JSON.stringify(obj[i]));
        return "[" + arrParts.join(",") + "]";
      }
      var objParts = [];
      for (var k in obj) {
        if (obj.hasOwnProperty(k)) {
          var v = obj[k];
          if (typeof v === "undefined" || typeof v === "function") continue;
          objParts.push(JSON.stringify(k) + ":" + JSON.stringify(v));
        }
      }
      return "{" + objParts.join(",") + "}";
    }
    return "null";
  };
}
if (typeof JSON.parse !== "function") {
  JSON.parse = function (str) {
    return eval("(" + str + ")");
  };
}

function _res(obj) { return JSON.stringify(obj); }

function _seq() { return (app.project && app.project.activeSequence) ? app.project.activeSequence : null; }

function ppHasActiveSequence() {
  var s = _seq();
  if (!s) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence. Open a timeline and click on it first." });
  var pp = ""; try { pp = app.project.path || ""; } catch (e) {}
  return _res({ ok: true, name: s.name, project: pp });
}

function ppExportAudio(outputPath, presetPath) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var presetFile = new File(presetPath);
    if (!presetFile.exists) {
      return _res({ ok: false, code: "NO_PRESET",
        error: "Audio export preset not found at: " + presetPath +
               "  - create an audio-only .epr and put it in assets/." });
    }

    var ENTIRE_SEQUENCE = 0;
    var ret;
    try {
      ret = seq.exportAsMediaDirect(outputPath, presetPath, ENTIRE_SEQUENCE);
    } catch (ex) {
      return _res({ ok: false, code: "EXPORT_THREW", error: "exportAsMediaDirect threw: " + ex.toString() });
    }

    var out = new File(outputPath);
    if (!out.exists || out.length === 0) {
      return _res({ ok: false, code: "EXPORT_EMPTY",
        error: "Export produced no audio file (return was: " + String(ret) + "). " +
               "Check that the .epr is an AUDIO-ONLY preset and the sequence has audio." });
    }
    return _res({ ok: true, path: outputPath, ret: String(ret) });
  } catch (e) {
    return _res({ ok: false, code: "EXPORT_ERR", error: String(e) });
  }
}

function _findClipByName(item, name) {
  if (!item) return null;
  try {
    if (item.name === name) {
      var t = item.type;
      if (t === undefined || t === 1) return item;
    }
  } catch (e) {}
  if (item.children && item.children.numItems) {
    for (var i = 0; i < item.children.numItems; i++) {
      var f = _findClipByName(item.children[i], name);
      if (f) return f;
    }
  }
  return null;
}

function _createOneCaptionTrack(srtPath, srtName) {
  var seq = _seq();
  if (!seq) return { ok: false, code: "NO_SEQ", error: "No active sequence." };

  var srtFile = new File(srtPath);
  if (!srtFile.exists) {
    return { ok: false, code: "SRT_MISSING", error: "SRT file not found at: " + srtPath };
  }

  var imported;
  try {
    imported = app.project.importFiles([srtPath], true, app.project.rootItem, false);
  } catch (ex) {
    return { ok: false, code: "IMPORT_THREW",
      error: "importFiles threw (often a malformed SRT or bad path/spaces): " + ex.toString() };
  }
  if (!imported) {
    return { ok: false, code: "IMPORT_FALSE",
      error: "Premiere refused the SRT ('generic importer error'). Usually a timing/format issue. " +
             "The panel validates timings; if you still see this, re-run transcription." };
  }

  var srtItem = _findClipByName(app.project.rootItem, srtName);
  if (!srtItem) {
    return { ok: false, code: "ITEM_NOT_FOUND",
      error: "SRT imported but its project item couldn't be located by name (" + srtName + ")." };
  }

  var startAtTime = 0;
  var attempts = [];
  var formats = [];
  try { if (typeof Sequence !== "undefined") {
    if (Sequence.CAPTION_FORMAT_SUBTITLE !== undefined) formats.push(Sequence.CAPTION_FORMAT_SUBTITLE);
    if (Sequence.CAPTION_FORMAT_708 !== undefined) formats.push(Sequence.CAPTION_FORMAT_708);
    if (Sequence.CAPTION_FORMAT_608 !== undefined) formats.push(Sequence.CAPTION_FORMAT_608);
  }} catch (e) {}

  var result = false, lastErr = "";
  for (var f = 0; f < formats.length; f++) {
    try {
      result = seq.createCaptionTrack(srtItem, startAtTime, formats[f]);
      attempts.push("fmt=" + formats[f] + " -> " + result);
      if (result) break;
    } catch (ce) { lastErr = ce.toString(); attempts.push("fmt=" + formats[f] + " threw " + lastErr); }
  }
  if (!result) {
    try {
      result = seq.createCaptionTrack(srtItem, startAtTime);
      attempts.push("no-fmt -> " + result);
    } catch (ce2) { lastErr = ce2.toString(); attempts.push("no-fmt threw " + lastErr); }
  }

  if (!result) {
    return { ok: false, code: "CAPTRACK_FALSE",
      error: "createCaptionTrack failed. " + (lastErr ? ("Last error: " + lastErr + ". ") : "") +
             "Attempts: " + attempts.join(" | ") };
  }
  return { ok: true, attempts: attempts };
}

function ppCreateCaptionTrack(srtPath, srtName) {
  try {
    return _res(_createOneCaptionTrack(srtPath, srtName));
  } catch (e) {
    return _res({ ok: false, code: "CAPTRACK_ERR", error: String(e) });
  }
}

function ppGetPlayheadTime() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var t = seq.getPlayerPosition().seconds;
    return _res({ ok: true, time: t });
  } catch (e) {
    return _res({ ok: false, error: String(e) });
  }
}

function ppGetDesktopPath() {
  try { return _res({ ok: true, path: Folder.desktop.fsName }); }
  catch (e) { return _res({ ok: false, error: String(e) }); }
}

function ppListAudioTracks() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var tracks = [];
    var at = seq.audioTracks;
    for (var i = 0; i < at.numTracks; i++) {
      var tr = at[i];
      var clipCount = 0;
      try { clipCount = tr.clips ? tr.clips.numItems : 0; } catch (e) {}
      var nm = "";
      try { nm = tr.name || ""; } catch (e) {}
      tracks.push({ index: i, name: nm || ("Audio " + (i + 1)), clipCount: clipCount });
    }
    return _res({ ok: true, tracks: tracks });
  } catch (e) {
    return _res({ ok: false, code: "TRACKS_ERR", error: String(e) });
  }
}

function ppExportAudioTrack(outputPath, presetPath, trackIndex) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var presetFile = new File(presetPath);
    if (!presetFile.exists) {
      return _res({ ok: false, code: "NO_PRESET", error: "Audio export preset not found at: " + presetPath });
    }

    var restore = [];
    var isolate = (typeof trackIndex === "number" && trackIndex >= 0);
    if (isolate) {
      var at = seq.audioTracks;
      for (var i = 0; i < at.numTracks; i++) {
        var tr = at[i];
        var wasMuted = false;
        try { wasMuted = tr.isMuted(); } catch (e) {}
        restore.push({ tr: tr, wasMuted: wasMuted });
        try { tr.setMute(i === trackIndex ? 0 : 1); } catch (e) {}
      }
    }

    var ret, threw = null;
    try {
      ret = seq.exportAsMediaDirect(outputPath, presetPath, 0);
    } catch (ex) { threw = ex.toString(); }

    if (isolate) {
      for (var j = 0; j < restore.length; j++) {
        try { restore[j].tr.setMute(restore[j].wasMuted ? 1 : 0); } catch (e) {}
      }
    }

    if (threw) return _res({ ok: false, code: "EXPORT_THREW", error: "exportAsMediaDirect threw: " + threw });

    var out = new File(outputPath);
    if (!out.exists || out.length === 0) {
      return _res({ ok: false, code: "EXPORT_EMPTY",
        error: "Export produced no audio (return: " + String(ret) + "). The selected track may be empty or silent." });
    }
    return _res({ ok: true, path: outputPath, ret: String(ret) });
  } catch (e) {
    return _res({ ok: false, code: "EXPORT_ERR", error: String(e) });
  }
}

function ppFindAudioPresets() {
  try {
    var found = [];
    var seen = {};

    function scanFolder(folderPath) {
      var f = new Folder(folderPath);
      if (!f.exists) return;
      var files = f.getFiles(function (x) {
        return (x instanceof File) && /\.epr$/i.test(x.name);
      });
      for (var i = 0; i < files.length; i++) {
        var nm = files[i].name;
        if (/wav|aiff|audio|pcm|waveform/i.test(nm)) {
          var full = files[i].fsName;
          if (!seen[full]) { seen[full] = 1; found.push({ name: nm, path: full }); }
        }
      }
      var subs = f.getFiles(function (x) { return x instanceof Folder; });
      for (var j = 0; j < subs.length; j++) {
        var sf = subs[j].getFiles(function (x) { return (x instanceof File) && /\.epr$/i.test(x.name); });
        for (var k = 0; k < sf.length; k++) {
          var n2 = sf[k].name;
          if (/wav|aiff|audio|pcm|waveform/i.test(n2)) {
            var full2 = sf[k].fsName;
            if (!seen[full2]) { seen[full2] = 1; found.push({ name: n2, path: full2 }); }
          }
        }
      }
    }

    var home = Folder("~").fsName;
    var docs = "";
    try { docs = Folder.myDocuments.fsName; } catch (e) { docs = home + "/Documents"; }

    var versions = ["26.0","25.0","24.0","2026","2025","2024","23.0"];
    var roots = [];
    for (var v = 0; v < versions.length; v++) {
      roots.push(docs + "/Adobe/Adobe Media Encoder/" + versions[v] + "/Presets");
      roots.push(docs + "/Adobe/Premiere Pro/" + versions[v] + "/Presets");
    }
    if (Folder.fs === "Windows") {
      var appdata = Folder("~/AppData/Roaming").fsName;
      for (var w = 0; w < versions.length; w++) {
        roots.push(appdata + "/Adobe/Adobe Media Encoder/" + versions[w] + "/Presets");
        roots.push(appdata + "/Adobe/Common/AME/" + versions[w] + "/Presets");
      }
    } else {
      var lib = home + "/Library";
      for (var mv = 0; mv < versions.length; mv++) {
        roots.push(lib + "/Application Support/Adobe/Adobe Media Encoder/" + versions[mv] + "/Presets");
        roots.push(lib + "/Application Support/Adobe/Common/AME/" + versions[mv] + "/Presets");
        roots.push(lib + "/Preferences/Adobe/Adobe Media Encoder/" + versions[mv] + "/Presets");
      }
    }

    for (var r = 0; r < roots.length; r++) scanFolder(roots[r]);

    return _res({ ok: true, presets: found });
  } catch (e) {
    return _res({ ok: false, error: String(e) });
  }
}

function ppInstallPreset(sourcePath, destPath) {
  try {
    var src = new File(sourcePath);
    if (!src.exists) return _res({ ok: false, error: "Source preset not found: " + sourcePath });
    var dest = new File(destPath);
    var destFolder = dest.parent;
    if (!destFolder.exists) destFolder.create();
    if (src.copy(destPath)) return _res({ ok: true, path: destPath });
    return _res({ ok: false, error: "Copy failed (permissions?)." });
  } catch (e) {
    return _res({ ok: false, error: String(e) });
  }
}

function ppOpenFolder(folderPath) {
  try {
    var f = new Folder(folderPath);
    if (!f.exists) f.create();
    f.execute();
    return _res({ ok: true });
  } catch (e) {
    return _res({ ok: false, error: String(e) });
  }
}

function ppGetSelectionRange() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var earliest = null, latest = null, name = "", count = 0;

    function scanTracks(tracks) {
      for (var i = 0; i < tracks.numTracks; i++) {
        var clips = tracks[i].clips;
        for (var j = 0; j < clips.numItems; j++) {
          var clip = clips[j];
          var selected = false;
          try { selected = clip.isSelected(); } catch (e) {}
          if (selected) {
            count++;
            var s = clip.start.seconds;
            var e = clip.end.seconds;
            if (earliest === null || s < earliest) earliest = s;
            if (latest === null || e > latest) latest = e;
            if (!name) { try { name = clip.name; } catch (x) {} }
          }
        }
      }
    }
    scanTracks(seq.audioTracks);
    scanTracks(seq.videoTracks);

    if (count === 0) return _res({ ok: true, hasSelection: false });
    return _res({ ok: true, hasSelection: true, start: earliest, end: latest, name: name, count: count });
  } catch (e) {
    return _res({ ok: false, code: "SEL_ERR", error: String(e) });
  }
}

function ppExportAudioRange(outputPath, presetPath, trackIndex, startSec, endSec) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var presetFile = new File(presetPath);
    if (!presetFile.exists) return _res({ ok: false, code: "NO_PRESET", error: "Preset not found: " + presetPath });

    var hadInOut = false, origIn = null, origOut = null;
    try { origIn = seq.getInPointAsTime().seconds; origOut = seq.getOutPointAsTime().seconds; hadInOut = true; } catch (e) {}

    var setInOut = false;
    try {
      seq.setInPoint(startSec);
      seq.setOutPoint(endSec);
      setInOut = true;
    } catch (e) {
    }

    var restore = [];
    var isolate = (typeof trackIndex === "number" && trackIndex >= 0);
    if (isolate) {
      var at = seq.audioTracks;
      for (var i = 0; i < at.numTracks; i++) {
        var tr = at[i]; var wasMuted = false;
        try { wasMuted = tr.isMuted(); } catch (e) {}
        restore.push({ tr: tr, wasMuted: wasMuted });
        try { tr.setMute(i === trackIndex ? 0 : 1); } catch (e) {}
      }
    }

    var workArea = setInOut ? 1 : 0;
    var ret, threw = null;
    try { ret = seq.exportAsMediaDirect(outputPath, presetPath, workArea); }
    catch (ex) { threw = ex.toString(); }

    if (isolate) for (var j = 0; j < restore.length; j++) { try { restore[j].tr.setMute(restore[j].wasMuted ? 1 : 0); } catch (e) {} }
    if (setInOut && hadInOut) { try { seq.setInPoint(origIn); seq.setOutPoint(origOut); } catch (e) {} }

    if (threw) return _res({ ok: false, code: "EXPORT_THREW", error: "exportAsMediaDirect threw: " + threw });
    var out = new File(outputPath);
    if (!out.exists || out.length === 0) {
      return _res({ ok: false, code: "EXPORT_EMPTY", error: "Export produced no audio (return: " + String(ret) + ")." });
    }
    return _res({ ok: true, path: outputPath, usedInOut: setInOut, ret: String(ret) });
  } catch (e) {
    return _res({ ok: false, code: "EXPORT_ERR", error: String(e) });
  }
}

function _applyTextStyle(obj, text, style) {
  obj.textEditValue = text;
  if (!style || !style.runs || !style.runs.length) { obj.fontTextRunLength = [text.length]; return; }
  var n = style.runs.length;
  var first = function (key, dflt) { var v = obj[key]; return (v && v.length) ? v[0] : dflt; };
  var fill = function (v) { var a = []; for (var i = 0; i < n; i++) a.push(v); return a; };
  var lens = [], fonts = [];
  for (var i = 0; i < n; i++) { lens.push(style.runs[i].len); fonts.push(style.runs[i].font || first("fontEditValue", "")); }
  obj.fontTextRunLength = lens;
  obj.capPropTextRunCount = n;
  obj.fontEditValue = fonts;
  obj.fontSizeEditValue = fill(style.size > 0 ? style.size : first("fontSizeEditValue", 60));
  obj.fontFSBoldValue = fill(style.bold === undefined ? first("fontFSBoldValue", false) : !!style.bold);
  obj.fontFSItalicValue = fill(style.italic === undefined ? first("fontFSItalicValue", false) : !!style.italic);
  obj.fontFSAllCapsValue = fill(style.caps === undefined ? first("fontFSAllCapsValue", false) : !!style.caps);
  obj.fontFSSmallCapsValue = fill(first("fontFSSmallCapsValue", false));
}

function _applyColor(comp, rgb, dbg) {
  if (!comp || !comp.properties || !rgb) return;
  var count = 0;
  try { count = comp.properties.numItems; } catch (e) {}
  for (var i = 0; i < count; i++) {
    var prop = comp.properties[i], dn = "";
    try { dn = prop.displayName; } catch (e) {}
    if (!/colou?r|fill/i.test(dn) || /stroke|shadow|background|bg/i.test(dn)) continue;
    try { prop.setColorValue(255, rgb[0], rgb[1], rgb[2], true); return; } catch (e) { dbg.push("color-fail:" + e); }
  }
}

function _findComponent(clip, matchName, displayNames) {
  var n = 0;
  try { n = clip.components.numItems; } catch (e) { return null; }
  for (var i = 0; i < n; i++) {
    var c = clip.components[i], mn = "", dn = "";
    try { mn = c.matchName; } catch (e) {}
    try { dn = c.displayName; } catch (e) {}
    if (mn === matchName) return c;
    for (var j = 0; j < displayNames.length; j++) if (dn === displayNames[j]) return c;
  }
  return null;
}
function _findParam(comp, index, displayNames) {
  if (!comp) return null;
  var n = 0;
  try { n = comp.properties.numItems; } catch (e) { return null; }
  for (var i = 0; i < n; i++) {
    var dn = "";
    try { dn = comp.properties[i].displayName; } catch (e) {}
    for (var j = 0; j < displayNames.length; j++) if (dn === displayNames[j]) return comp.properties[i];
  }
  return index < n ? comp.properties[index] : null;
}
function _keyParam(param, base, keys, toValue, dbg, label) {
  if (!param || !keys || !keys.length) return;
  try { param.setTimeVarying(true, false); } catch (e) { try { param.setTimeVarying(true); } catch (e2) { dbg.push(label + ":no-keys " + e2); return; } }
  for (var k = 0; k < keys.length; k++) {
    var secs = base + keys[k][0], v = toValue(keys[k][1]);
    var t = new Time(); t.seconds = secs;
    try { param.addKey(t); param.setValueAtKey(t, v, false); }
    catch (e) {
      try { param.addKey(secs); param.setValueAtKey(secs, v, false); } catch (e2) { dbg.push(label + ":" + e2); return; }
    }
  }
}
function _applyMotion(seq, clip, motion, dbg) {
  if (!motion) return;
  var base = 0;
  try { base = clip.inPoint.seconds; } catch (e) {}
  var mo = _findComponent(clip, "AE.ADBE Motion", ["Motion"]);
  var op = _findComponent(clip, "AE.ADBE Opacity", ["Opacity"]);
  if (!mo && !op) { dbg.push("no Motion/Opacity on clip"); return; }

  var pos = _findParam(mo, 0, ["Position"]);
  var scale = _findParam(mo, 1, ["Scale"]);
  var rot = _findParam(mo, 4, ["Rotation"]);
  var opa = _findParam(op, 0, ["Opacity"]);

  if (motion.position && pos) {
    var p0 = [0.5, 0.5];
    try { var pv = pos.getValue(); if (pv && pv.length >= 2) p0 = [Number(pv[0]), Number(pv[1])]; } catch (e) {}
    var fx = 1, fy = 1;
    if (p0[0] > 2 || p0[1] > 2) { try { fx = seq.frameSizeHorizontal; fy = seq.frameSizeVertical; } catch (e) { fx = 1920; fy = 1080; } }
    _keyParam(pos, base, motion.position, function (d) { return [p0[0] + d[0] * fx, p0[1] + d[1] * fy]; }, dbg, "position");
  }
  if (motion.scale && scale) {
    var s0 = 100;
    try { s0 = Number(scale.getValue()) || 100; } catch (e) {}
    _keyParam(scale, base, motion.scale, function (v) { return s0 * v / 100; }, dbg, "scale");
  }
  if (motion.rotation && rot) _keyParam(rot, base, motion.rotation, function (v) { return v; }, dbg, "rotation");
  if (motion.opacity && opa) _keyParam(opa, base, motion.opacity, function (v) { return v; }, dbg, "opacity");
}

function _placeMogrtClip(seq, mogrtPath, text, vTrack, atTime, durSec, style, motion) {
  var clip;
  try {
    clip = seq.importMGT(mogrtPath, atTime, vTrack, 0);
  } catch (ex) {
    return { ok: false, code: "MOGRT_IMPORT", error: "importMGT failed: " + ex.toString() };
  }
  if (!clip) return { ok: false, code: "MOGRT_NULL", error: "MOGRT import returned nothing." };

  try {
    if (durSec && durSec > 0) clip.end = atTime + durSec;
  } catch (e) {}

  var setOK = false, dbg = [], comp = null;
  try { comp = clip.getMGTComponent(); } catch (e) { dbg.push("no-MGTComponent:" + e); }

  function setTextParam(prop) {
    try {
      var cur = prop.getValue();
      if (typeof cur === "string" && cur.charAt(0) === "{") {
        var obj = eval("(" + cur + ")");
        _applyTextStyle(obj, text, style);
        prop.setValue(JSON.stringify(obj), true);
      } else {
        prop.setValue(text, true);
      }
      return true;
    } catch (e) { dbg.push("set-fail:" + e); return false; }
  }

  if (comp) {
    var names = ["Source Text", "Text", "Title", "Caption", "SRT Data", "Subtitle", "Subtitle Text", "Caption Text", "Line 1", "Main Text"];
    if (comp.properties && comp.properties.getParamForDisplayName) {
      for (var n = 0; n < names.length && !setOK; n++) {
        try {
          var p = comp.properties.getParamForDisplayName(names[n]);
          if (p) setOK = setTextParam(p);
        } catch (e) {}
      }
    }
    if (!setOK && comp.properties) {
      var count = 0;
      try { count = comp.properties.numItems; } catch (e) {}
      for (var i = 0; i < count && !setOK; i++) {
        var prop = comp.properties[i];
        var dn = "";
        try { dn = prop.displayName; } catch (e) {}
        dbg.push(dn);
        if (/text|source|title|caption/i.test(dn)) setOK = setTextParam(prop);
      }
    }
  }

  if (style && style.color) _applyColor(comp, style.color, dbg);
  var motionDbg = [];
  try { _applyMotion(seq, clip, motion, motionDbg); } catch (e) { motionDbg.push(String(e)); }

  if (!setOK) {
    return { ok: true, warn: true, motionWarn: motionDbg.join("; "),
      error: "Placed, but couldn't auto-set text. Fields seen: " + (dbg.join(", ") || "none") };
  }
  return { ok: true, motionWarn: motionDbg.join("; ") };
}

function ppAddGraphicText(mogrtPath, text, vTrack, timeSec, durSec) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var mf = new File(mogrtPath);
    if (!mf.exists) {
      return _res({ ok: false, code: "NO_MOGRT",
        error: "Text template not found. Put a text .mogrt at assets/text_template.mogrt (create one in After Effects or export a Premiere text graphic as .mogrt)." });
    }

    var atTime = (typeof timeSec === "number" && timeSec >= 0) ? timeSec : seq.getPlayerPosition().seconds;
    var result = _placeMogrtClip(seq, mogrtPath, text, vTrack, atTime, durSec);
    return _res(result);
  } catch (e) {
    return _res({ ok: false, code: "GFX_ERR", error: String(e) });
  }
}

function ppListAnimationTemplates(extensionRootPath) {
  try {
    var found = [];
    if (!extensionRootPath) return _res({ ok: false, error: "No extension root path provided." });
    var animFolder = new Folder(extensionRootPath + "/assets/animations");
    if (!animFolder.exists) return _res({ ok: true, templates: [] });

    var files = animFolder.getFiles(function (f) { return (f instanceof File) && /\.mogrt$/i.test(f.name); });
    for (var i = 0; i < files.length; i++) {
      found.push({ name: files[i].name.replace(/\.mogrt$/i, ""), path: files[i].fsName });
    }
    return _res({ ok: true, templates: found });
  } catch (e) {
    return _res({ ok: false, error: String(e) });
  }
}

function ppAddAnimatedSubtitles(mogrtPath, segmentsJson, vTrack, styleJson, motionJson) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var mf = new File(mogrtPath);
    if (!mf.exists) return _res({ ok: false, code: "NO_MOGRT", error: "Animation template not found: " + mogrtPath });

    var segments;
    try { segments = JSON.parse(segmentsJson); }
    catch (e) { return _res({ ok: false, code: "BAD_SEGMENTS", error: "Couldn't read segment data: " + e }); }
    if (!segments || !segments.length) return _res({ ok: false, code: "NO_SEGMENTS", error: "No segments to place." });
    var baseStyle = null;
    try { if (styleJson) baseStyle = JSON.parse(styleJson); } catch (e) {}
    var motionOn = false;
    try { motionOn = !!(motionJson && JSON.parse(motionJson).on); } catch (e) {}
    var motionWarn = "";

    var placed = 0, textFailed = 0, failed = [], textDebug = [];
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      var start = Number(seg.start), end = Number(seg.end);
      if (!isFinite(start) || !isFinite(end) || end <= start || !seg.text) {
        failed.push({ index: i, error: "Skipped. Invalid timing or empty text." });
        continue;
      }
      var segStyle = null;
      if (baseStyle) {
        segStyle = { size: baseStyle.size, bold: baseStyle.bold, italic: baseStyle.italic, caps: baseStyle.caps, color: baseStyle.color, runs: seg.runs };
      }
      var r = _placeMogrtClip(seq, mogrtPath, String(seg.text), vTrack, start, end - start, segStyle, motionOn ? seg.motion : null);
      if (r.motionWarn && !motionWarn) motionWarn = r.motionWarn;
      if (r.ok && !r.warn) {
        placed++;
      } else if (r.ok && r.warn) {
        placed++;
        textFailed++;
        if (textDebug.length < 1) textDebug.push(r.error);
      } else {
        failed.push({ index: i, error: r.error });
      }
    }

    return _res({
      ok: placed > 0,
      placed: placed,
      total: segments.length,
      textFailed: textFailed,
      textDebug: textDebug,
      failed: failed,
      motionWarn: motionWarn
    });
  } catch (e) {
    return _res({ ok: false, code: "ANIM_BATCH_ERR", error: String(e) });
  }
}

function ppGetFrameInfo() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var w = 1920, h = 1080, fps = 30, proj = "", dur = 0;
    try { w = Number(seq.frameSizeHorizontal) || w; h = Number(seq.frameSizeVertical) || h; } catch (e) {}
    try { var tb = Number(seq.timebase); if (tb > 0) fps = 254016000000 / tb; } catch (e) {}
    try { proj = app.project.path || ""; } catch (e) {}
    try { dur = Number(seq.end) / 254016000000 || 0; } catch (e) {}
    return _res({ ok: true, w: w, h: h, fps: fps, duration: dur, projectPath: proj });
  } catch (e) { return _res({ ok: false, error: String(e) }); }
}

function ppGrabFrame(filePath) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    app.enableQE();
    var qs = qe.project.getActiveSequence();
    if (!qs) return _res({ ok: false, error: "Couldn't reach the sequence." });
    var tc = seq.CTI.timecode;
    qs.exportFramePNG(tc, filePath);
    var w = 1920, h = 1080;
    try { w = Number(seq.frameSizeHorizontal) || w; h = Number(seq.frameSizeVertical) || h; } catch (e) {}
    return _res({ ok: true, path: filePath, w: w, h: h });
  } catch (e) { return _res({ ok: false, error: String(e) }); }
}

function ppListVideoTracks() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var out = [];
    for (var i = 0; i < seq.videoTracks.numTracks; i++) {
      var t = seq.videoTracks[i], n = 0, nm = "";
      try { n = t.clips.numItems; } catch (e) {}
      try { nm = t.name; } catch (e) {}
      out.push({ index: i, name: nm, clips: n });
    }
    return _res({ ok: true, tracks: out });
  } catch (e) { return _res({ ok: false, error: String(e) }); }
}

function ppCaptionTrackBusy(vTrack, fromSec, toSec) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    if (vTrack < 0 || vTrack >= seq.videoTracks.numTracks) return _res({ ok: false, code: "BAD_TRACK", error: "Video track V" + (vTrack + 1) + " doesn't exist on this sequence. Add it first (Sequence > Add Tracks)." });
    var t = seq.videoTracks[vTrack], n = 0;
    for (var i = 0; i < t.clips.numItems; i++) {
      var c = t.clips[i];
      if (c.start.seconds < toSec - 0.001 && c.end.seconds > fromSec + 0.001) n++;
    }
    return _res({ ok: true, busy: n });
  } catch (e) { return _res({ ok: false, error: String(e) }); }
}

function ppAddVideoTrack() {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var before = seq.videoTracks.numTracks;
    app.enableQE();
    var qs = qe.project.getActiveSequence();
    if (!qs) return _res({ ok: false, error: "Couldn't reach the sequence to add a track." });
    qs.addTracks(1, before, 0);
    var after = _seq().videoTracks.numTracks;
    if (after <= before) return _res({ ok: false, error: "Premiere didn't add the track." });
    return _res({ ok: true, index: after - 1 });
  } catch (e) { return _res({ ok: false, error: String(e) }); }
}

function _captionBin(binName) {
  var root = app.project.rootItem;
  for (var i = 0; i < root.children.numItems; i++) {
    var c = root.children[i];
    if (c.type === ProjectItemType.BIN && c.name === binName) return c;
  }
  return root.createBin(binName);
}

function ppCaptionImport(pathsJson, binName) {
  try {
    var paths = JSON.parse(pathsJson);
    if (!paths || !paths.length) return _res({ ok: false, error: "No caption images to import." });
    var bin = _captionBin(binName);
    if (!bin) return _res({ ok: false, error: "Couldn't create the bin \"" + binName + "\"." });
    var ok = app.project.importFiles(paths, true, bin, false);
    if (!ok) return _res({ ok: false, code: "IMPORT_FALSE", error: "Premiere couldn't import the caption images." });
    return _res({ ok: true, count: bin.children.numItems });
  } catch (e) { return _res({ ok: false, code: "IMPORT_ERR", error: String(e) }); }
}

function ppCaptionPlace(jobJson) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var job = JSON.parse(jobJson);
    var bin = _captionBin(job.binName);
    var byName = {};
    for (var b = 0; b < bin.children.numItems; b++) byName[bin.children[b].name] = bin.children[b];
    var track = seq.videoTracks[job.vTrack];
    if (!track) return _res({ ok: false, code: "BAD_TRACK", error: "Video track V" + (job.vTrack + 1) + " doesn't exist." });

    var placed = 0, failed = [], motionWarn = "";
    for (var i = 0; i < job.items.length; i++) {
      var it = job.items[i];
      var item = byName[it.name];
      if (!item) { failed.push(it.name + ": not in bin"); continue; }
      var t = new Time(); t.seconds = it.start;
      try { track.overwriteClip(item, t); }
      catch (e) { try { track.overwriteClip(item, it.start); } catch (e2) { failed.push(it.name + ": " + e2); continue; } }
      var clip = null;
      for (var k = track.clips.numItems - 1; k >= 0; k--) {
        var c = track.clips[k];
        if (Math.abs(c.start.seconds - it.start) < 0.002) { clip = c; break; }
        if (c.start.seconds < it.start - 1) break;
      }
      if (!clip) { failed.push(it.name + ": placed clip not found"); continue; }
      try { var te = new Time(); te.seconds = it.end; clip.end = te; } catch (e) { try { clip.end = it.end; } catch (e2) {} }
      if (job.motionOn && it.motion) {
        var dbg = [];
        try { _applyMotion(seq, clip, it.motion, dbg); } catch (e) { dbg.push(String(e)); }
        if (dbg.length && !motionWarn) motionWarn = dbg.join("; ");
      }
      placed++;
    }
    return _res({ ok: placed > 0 || !job.items.length, placed: placed, failed: failed, motionWarn: motionWarn });
  } catch (e) { return _res({ ok: false, code: "PLACE_ERR", error: String(e) }); }
}

function ppAddAudioToTimeline(audioPath, trackIndex, timeSec) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });

    var af = new File(audioPath);
    if (!af.exists) return _res({ ok: false, code: "AUDIO_MISSING", error: "Audio file not found: " + audioPath });

    var imported;
    try {
      imported = app.project.importFiles([audioPath], true, app.project.rootItem, false);
    } catch (ex) {
      return _res({ ok: false, code: "IMPORT_THREW", error: "importFiles threw: " + ex.toString() });
    }
    if (!imported) return _res({ ok: false, code: "IMPORT_FALSE", error: "Premiere couldn't import the generated audio file." });

    var itemName = af.name;
    var projItem = _findClipByName(app.project.rootItem, itemName);
    if (!projItem) return _res({ ok: false, code: "ITEM_NOT_FOUND", error: "Imported audio item couldn't be located by name (" + itemName + ")." });

    var at = seq.audioTracks;
    if (trackIndex < 0 || trackIndex >= at.numTracks) {
      return _res({ ok: false, code: "BAD_TRACK", error: "Audio track " + (trackIndex + 1) + " doesn't exist on this sequence." });
    }
    var track = at[trackIndex];

    var atTime = (typeof timeSec === "number" && timeSec >= 0) ? timeSec : seq.getPlayerPosition().seconds;

    var result = false, lastErr = "";
    try {
      result = track.insertClip(projItem, atTime);
    } catch (ex) {
      lastErr = ex.toString();
      try { result = track.overwriteClip(projItem, atTime); } catch (ex2) { lastErr += " | overwrite also failed: " + ex2.toString(); }
    }

    if (!result) return _res({ ok: false, code: "INSERT_FAILED", error: "Couldn't place the audio clip on track A" + (trackIndex + 1) + ". " + lastErr });
    return _res({ ok: true, track: trackIndex, time: atTime });
  } catch (e) {
    return _res({ ok: false, code: "AUDIO_ERR", error: String(e) });
  }
}

function ppPlaceSpanImage(jobJson) {
  try {
    var seq = _seq();
    if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
    var job = JSON.parse(jobJson);
    var bin = _captionBin(job.binName);
    var item = null;
    for (var b = 0; b < bin.children.numItems; b++) {
      if (bin.children[b].name === job.name) { item = bin.children[b]; break; }
    }
    if (!item) return _res({ ok: false, error: job.name + ": not in bin" });
    var track = seq.videoTracks[job.vTrack];
    if (!track) return _res({ ok: false, code: "BAD_TRACK", error: "Video track V" + (job.vTrack + 1) + " doesn't exist." });
    var t = new Time(); t.seconds = job.start;
    try { track.overwriteClip(item, t); }
    catch (e) { track.overwriteClip(item, job.start); }
    var clip = null;
    for (var k = track.clips.numItems - 1; k >= 0; k--) {
      var c = track.clips[k];
      if (Math.abs(c.start.seconds - job.start) < 0.05) { clip = c; break; }
    }
    if (!clip) return _res({ ok: false, error: "Placed overlay clip not found." });
    try { var te = new Time(); te.seconds = job.end; clip.end = te; } catch (e) { try { clip.end = job.end; } catch (e2) {} }
    return _res({ ok: true, placed: 1 });
  } catch (e) { return _res({ ok: false, code: "SPAN_ERR", error: String(e) }); }
}

function _ppClipSize(item) {
  try {
    var meta = item.getProjectMetadata ? item.getProjectMetadata() : "";
    var m = /Column\.Intrinsic\.VideoInfo[^>]*>\s*(\d+)\s*x\s*(\d+)/i.exec(meta);
    if (m) return { w: Number(m[1]), h: Number(m[2]) };
  } catch (e) {}
  return null;
}

function ppPlaceBroll(jobJson) {
  var seq = _seq();
  if (!seq) return _res({ ok: false, code: "NO_SEQ", error: "No active sequence." });
  var job = JSON.parse(jobJson);
  var track = seq.videoTracks[job.vTrack];
  if (!track) return _res({ ok: false, code: "BAD_TRACK", error: "Video track V" + (job.vTrack + 1) + " doesn't exist." });
  var bin = _captionBin(job.binName);
  var byName = {};
  for (var b = 0; b < bin.children.numItems; b++) byName[bin.children[b].name] = bin.children[b];

  var seqW = 1080, seqH = 1920;
  try { seqW = Number(seq.frameSizeHorizontal) || seqW; seqH = Number(seq.frameSizeVertical) || seqH; } catch (e) {}
  var cardW = seqW * (job.cardWFrac || 0.9), cardH = job.cardHFrac ? seqH * job.cardHFrac : Math.min(seqH * 0.86, cardW * 0.94);

  var aLocks = [];
  for (var ai = 0; ai < seq.audioTracks.numTracks; ai++) {
    var was = false;
    try { was = seq.audioTracks[ai].isLocked(); } catch (e) {}
    aLocks.push(was);
    try { seq.audioTracks[ai].setLocked(1); } catch (e) {}
  }

  var placed = 0, failed = [];
  try {
    for (var i = 0; i < job.items.length; i++) {
      var it = job.items[i];
      var item = byName[it.name];
      if (!item) { failed.push(it.name + ": not in bin"); continue; }
      var dur = Math.max(0.1, it.end - it.start);
      var inSec = it.inSec || 0;
      var clipLen = 0;
      try { var ot = item.getOutPoint(1); if (ot && ot.seconds > 0) clipLen = ot.seconds; } catch (e) {}
      if (clipLen > 0 && inSec >= clipLen - 0.15) inSec = 0;
      var cur = it.start;
      var loops = 0;
      while (cur < it.end - 0.04 && loops < 8) {
        loops++;
        var rem = it.end - cur;
        var segIn = loops === 1 ? inSec : 0;
        try {
          var ti = new Time(); ti.seconds = segIn;
          var to = new Time(); to.seconds = segIn + rem;
          item.setInPoint(ti, 1);
          item.setOutPoint(to, 1);
        } catch (e) {}
        var t = new Time(); t.seconds = cur;
        try { track.overwriteClip(item, t); }
        catch (e) {
          try { track.overwriteClip(item, cur); }
          catch (e2) { failed.push(it.name + ": " + e2); break; }
        }
        try { item.clearInPoint(); item.clearOutPoint(); } catch (e) {}
        var clip = null;
        for (var k = track.clips.numItems - 1; k >= 0; k--) {
          var c = track.clips[k];
          if (Math.abs(c.start.seconds - cur) < 0.05) { clip = c; break; }
        }
        if (!clip) { failed.push(it.name + ": placed clip not found"); break; }
        if (clip.end.seconds > it.end + 0.01) {
          try { var te = new Time(); te.seconds = it.end; clip.end = te; } catch (e) { try { clip.end = it.end; } catch (e2) {} }
        }
        try {
          var sz = _ppClipSize(item);
          if (sz && sz.w > 0 && sz.h > 0) {
            var fitScale = Math.max(cardW / sz.w, cardH / sz.h) * 100;
            var mo = _findComponent(clip, "AE.ADBE Motion", ["Motion"]);
            var sc = _findParam(mo, 1, ["Scale"]);
            if (sc && fitScale > 10) sc.setValue(Math.round(fitScale * 10) / 10, true);
          }
        } catch (e) {}
        placed++;
        var actualEnd = cur + rem;
        try { actualEnd = clip.end.seconds; } catch (e) {}
        if (actualEnd <= cur + 0.04) break;
        cur = actualEnd;
      }
    }
  } finally {
    for (var aj = 0; aj < aLocks.length; aj++) {
      try { seq.audioTracks[aj].setLocked(aLocks[aj] ? 1 : 0); } catch (e) {}
    }
  }
  return _res({ ok: placed > 0 || !job.items.length, placed: placed, failed: failed });
}
