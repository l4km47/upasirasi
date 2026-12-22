(function () {
  "use strict";
  if (!window.HOST || !window.HOST.isResolve || !window.UpasirasiMcpServer) return;

  var fs = cep_node.require("fs");
  var os = cep_node.require("os");
  var path = cep_node.require("path");
  var S = window.UpasirasiMcpServer;
  var H = window.ResolveHost, U = H.util, arr = U.arr;

  var STR = { type: "string" }, NUM = { type: "number" }, INT = { type: "integer" }, BOOL = { type: "boolean" };
  var MAP = { type: "object", additionalProperties: true };
  function str(d) { return { type: "string", description: d }; }
  function num(d) { return { type: "number", description: d }; }
  function int(d, min) { var o = { type: "integer", description: d }; if (min != null) o.minimum = min; return o; }
  function bool(d) { return { type: "boolean", description: d }; }
  function list(items, d) { return { type: "array", items: items, description: d }; }
  function pick(values, d) { return { type: "string", enum: values, description: d }; }
  function map(d) { return { type: "object", description: d, additionalProperties: true }; }
  function join() {
    var o = {};
    for (var i = 0; i < arguments.length; i++) for (var k in arguments[i]) o[k] = arguments[i][k];
    return o;
  }

  function attempt(fn, def) { try { var v = fn(); return v === undefined ? def : v; } catch (e) { return def; } }
  function must(v, msg) { if (!v) throw new Error(msg); return v; }
  function need(a, k) { if (a[k] === undefined || a[k] === null || a[k] === "") throw new Error(k + " is required for this action."); return a[k]; }
  function has(o, name) { try { return typeof o[name] === "function"; } catch (e) { return false; } }
  function call(o, name) {
    if (!has(o, name)) throw new Error("This version of Resolve has no " + name + ".");
    return o[name].apply(o, Array.prototype.slice.call(arguments, 2));
  }

  function root() { return must(U.resolveObj(), "Couldn't connect to DaVinci Resolve. Workflow Integrations need DaVinci Resolve Studio."); }
  function manager() { return root().GetProjectManager(); }
  function project() { return must(manager().GetCurrentProject(), "No project is open in DaVinci Resolve."); }
  function pool() { return project().GetMediaPool(); }
  function ctx() { var c = U.ctx(); if (c.err) throw new Error(c.err.error); return c; }
  function constant(name) {
    var v = attempt(function () { return root()[name]; });
    if (v === undefined || v === null) throw new Error("This version of Resolve has no " + name + ".");
    return v;
  }
  function hostResult(r) {
    if (!r || !r.ok) throw new Error(r && (r.error || (r.failed && r.failed[0])) || "Resolve refused the request.");
    return r;
  }

  function define(name, description, props, actions, hints) {
    var names = Object.keys(actions);
    S.registerTool({
      name: name,
      description: description + " Actions: " + names.map(function (n) { return n + " (" + actions[n][0] + ")"; }).join(", ") + ".",
      inputSchema: {
        type: "object",
        properties: join({ action: { type: "string", enum: names, description: "What to do" } }, props),
        required: ["action"],
        additionalProperties: false
      },
      annotations: hints || { readOnlyHint: false, destructiveHint: true },
      run: function (a) { return actions[a.action][1](a); }
    });
  }

  function idOf(o) { return attempt(function () { return o.GetUniqueId(); }, ""); }
  function nameOf(o) { return attempt(function () { return o.GetName(); }, ""); }
  function round(n) { return Math.round(n * 1000) / 1000; }

  var WHEN = {
    frame: num("Frames from the start of the timeline"),
    seconds: num("Seconds from the start of the timeline"),
    timecode: str("HH:MM:SS:FF. A timecode before the timeline's start timecode counts from the start of the timeline")
  };
  function frameAt(c, a, fallback) {
    var fps = U.fpsOf(c), drop = U.isDropFrame(c), f;
    if (a.frame != null) f = Math.round(a.frame);
    else if (a.seconds != null) f = Math.round(a.seconds * fps);
    else if (a.timecode) {
      if (!/^\d+[:;.]\d+[:;.]\d+[:;.]\d+$/.test(a.timecode)) throw new Error("timecode must look like 01:00:05:00.");
      var tc = U.tcToFrames(a.timecode, fps, drop);
      f = tc - U.tcToFrames(c.tl.GetStartTimecode(), fps, drop);
      if (f < 0) f = tc;
    } else if (typeof fallback === "function") f = fallback();
    else throw new Error("Give frame, seconds or timecode.");
    if (f < 0) throw new Error("The position is before the start of the timeline.");
    return f;
  }
  function playheadFrame(c) { return Math.round(U.playheadSec(c) * U.fpsOf(c)); }
  function movePlayhead(c, frame) {
    var fps = U.fpsOf(c), drop = U.isDropFrame(c);
    var tc = U.framesToTc(U.tcToFrames(c.tl.GetStartTimecode(), fps, drop) + frame, fps, drop);
    must(c.tl.SetCurrentTimecode(tc), "Resolve didn't move the playhead to " + tc + ". Open the Cut, Edit, Color, Fairlight or Deliver page first.");
    return tc;
  }

  var TRACK_TYPES = ["video", "audio", "subtitle"];
  var CLIP_REF = {
    clip_ids: list(STR, "Clip ids from resolve_clips"),
    track_type: pick(TRACK_TYPES, "Track type, used with track_index"),
    track_index: int("Track number, starting at 1", 1),
    item_index: int("Clip number on the track, starting at 1", 1)
  };
  function eachItem(c, types, fn) {
    types.forEach(function (t) {
      for (var i = 1; i <= U.trackCount(c, t); i++) {
        var items = U.trackItems(c, t, i - 1);
        for (var k = 0; k < items.length; k++) fn(items[k], t, i, k + 1);
      }
    });
  }
  function describeClip(c, it, where, props) {
    var st = attempt(function () { return it.GetStart(); }), en = attempt(function () { return it.GetEnd(); });
    var mpi = attempt(function () { return it.GetMediaPoolItem(); }, null);
    var o = { id: idOf(it), name: nameOf(it) };
    if (!where) {
      var ti = arr(attempt(function () { return it.GetTrackTypeAndIndex(); }, []));
      where = ti.length > 1 ? { type: ti[0], track: ti[1] } : {};
    }
    if (where.type) { o.trackType = where.type; o.trackIndex = where.track; }
    if (where.index) o.itemIndex = where.index;
    if (typeof st === "number") {
      var sf = U.startFrame(c), fps = U.fpsOf(c);
      o.startFrame = st - sf; o.endFrame = en - sf; o.durationFrames = en - st;
      o.startSec = round((st - sf) / fps); o.endSec = round((en - sf) / fps);
    }
    o.mediaName = mpi ? nameOf(mpi) : null;
    if (mpi) o.mediaId = idOf(mpi);
    o.color = attempt(function () { return it.GetClipColor(); }, "") || "";
    o.enabled = attempt(function () { return it.GetClipEnabled(); }, null);
    if (props) o.properties = getProps(it);
    return o;
  }
  function getProps(it) {
    return attempt(function () { return it.GetProperties(); }) || attempt(function () { return it.GetProperty(); }, {}) || {};
  }
  function setProps(it, values) {
    if (has(it, "SetProperties")) return !!it.SetProperties(values);
    return Object.keys(values).every(function (k) { return !!it.SetProperty(k, values[k]); });
  }
  function clipsFrom(c, a, useCurrent) {
    if (a.clip_ids && a.clip_ids.length) {
      var found = {};
      eachItem(c, TRACK_TYPES, function (it) { var id = idOf(it); if (a.clip_ids.indexOf(id) >= 0) found[id] = it; });
      return a.clip_ids.map(function (id) { return must(found[id], "No clip with id " + id + " on this timeline."); });
    }
    if (a.track_type || a.track_index || a.item_index) {
      var type = a.track_type || "video", n = need(a, "track_index");
      if (n > U.trackCount(c, type)) throw new Error("There is no " + type + " track " + n + ".");
      var items = U.trackItems(c, type, n - 1), at = need(a, "item_index");
      return [must(items[at - 1], "Track " + n + " has " + items.length + " clips, so clip " + at + " doesn't exist.")];
    }
    if (useCurrent) return [must(c.tl.GetCurrentVideoItem(), "There is no video clip under the playhead. Give clip_ids, or track_type, track_index and item_index.")];
    throw new Error("Give clip_ids, or track_type, track_index and item_index.");
  }

  var MEDIA_REF = {
    media_ids: list(STR, "Media Pool ids from resolve_media_pool list_clips"),
    media_names: list(STR, "Media Pool clip names. A name used by more than one clip is refused"),
    bin: str("Bin path such as Footage/Day 1. Leave empty for the root bin")
  };
  function binParts(p) { return String(p || "").split("/").map(function (x) { return x.trim(); }).filter(Boolean); }
  function findBin(p, create) {
    var mp = pool(), f = mp.GetRootFolder(), done = [], parts = binParts(p);
    if (parts.length && parts[0] === nameOf(f) && !arr(f.GetSubFolderList()).some(function (s) { return s.GetName() === parts[0]; })) parts.shift();
    parts.forEach(function (part) {
      var next = arr(f.GetSubFolderList()).filter(function (s) { return s.GetName() === part; })[0];
      if (!next && create) next = mp.AddSubFolder(f, part);
      done.push(part);
      f = must(next, "Bin not found: " + done.join("/"));
    });
    return f;
  }
  function parentPath(p) { return binParts(p).slice(0, -1).join("/"); }
  function walkBins(folder, at, fn) {
    fn(folder, at);
    arr(folder.GetSubFolderList()).forEach(function (s) { walkBins(s, at ? at + "/" + s.GetName() : s.GetName(), fn); });
  }
  function binPathOf(folder) {
    var id = idOf(folder), out = null;
    walkBins(pool().GetRootFolder(), "", function (f, at) { if (out === null && (f === folder || (id && idOf(f) === id))) out = at; });
    return out;
  }
  function mediaFrom(a, optional) {
    var ids = a.media_ids || [], names = a.media_names || [];
    if (!ids.length && !names.length) {
      if (optional) return [];
      throw new Error("Give media_ids or media_names.");
    }
    var byId = {}, byName = {};
    walkBins(names.length && a.bin ? findBin(a.bin) : pool().GetRootFolder(), "", function (f) {
      arr(f.GetClipList()).forEach(function (m) {
        if (ids.length) byId[idOf(m)] = m;
        if (names.length) { var n = nameOf(m); (byName[n] || (byName[n] = [])).push(m); }
      });
    });
    return ids.map(function (id) { return must(byId[id], "No Media Pool clip with id " + id + "."); }).concat(names.map(function (n) {
      var hit = byName[n];
      if (!hit) throw new Error("No Media Pool clip called " + n + ".");
      if (hit.length > 1) throw new Error(hit.length + " Media Pool clips are called " + n + ". Use media_ids: " + hit.map(idOf).join(", "));
      return hit[0];
    }));
  }
  function describeMedia(m, bin) {
    var o = { id: idOf(m), name: nameOf(m) };
    if (bin != null) o.bin = bin;
    var p = attempt(function () { return m.GetClipProperty(); }, {}) || {};
    [["type", "Type"], ["duration", "Duration"], ["frames", "Frames"], ["fps", "FPS"], ["resolution", "Resolution"], ["path", "File Path"]].forEach(function (k) {
      if (p[k[1]] !== undefined && p[k[1]] !== "") o[k[0]] = p[k[1]];
    });
    return o;
  }

  function timelines() {
    var p = project(), out = [];
    for (var i = 1; i <= p.GetTimelineCount(); i++) out.push(p.GetTimelineByIndex(i));
    return out.filter(Boolean);
  }
  function findTimeline(a) {
    var all = timelines();
    if (a.timeline_id) return must(all.filter(function (t) { return idOf(t) === a.timeline_id; })[0], "No timeline with id " + a.timeline_id + ".");
    if (a.name) {
      var hit = all.filter(function (t) { return t.GetName() === a.name; });
      if (hit.length > 1) throw new Error("More than one timeline is called " + a.name + ". Use timeline_id.");
      return must(hit[0], "No timeline called " + a.name + ". Timelines: " + (all.map(nameOf).join(", ") || "none") + ".");
    }
    if (a.index) return must(all[a.index - 1], "There are " + all.length + " timelines, so number " + a.index + " doesn't exist.");
    throw new Error("Give name, timeline_id or index.");
  }
  function describeTimeline(t) {
    var c = { r: root(), p: project(), tl: t }, s = U.settings(c), fps = U.fpsOf(c), sf = U.startFrame(c);
    var end = attempt(function () { return t.GetEndFrame(); }, sf);
    return {
      id: idOf(t), name: nameOf(t),
      width: parseInt(s.timelineResolutionWidth, 10) || null, height: parseInt(s.timelineResolutionHeight, 10) || null,
      fps: fps, dropFrame: U.isDropFrame(c), startTimecode: attempt(function () { return t.GetStartTimecode(); }, ""),
      durationFrames: end - sf, durationSec: round((end - sf) / fps), endTimecode: U.framesToTc(end, fps, U.isDropFrame(c)),
      tracks: { video: U.trackCount(c, "video"), audio: U.trackCount(c, "audio"), subtitle: U.trackCount(c, "subtitle") }
    };
  }

  function statusSnapshot() {
    var r = root(), o = {
      product: attempt(function () { return r.GetProductName(); }, ""),
      version: attempt(function () { return r.GetVersionString(); }, ""),
      page: attempt(function () { return r.GetCurrentPage(); }, "") || null,
      project: null, timeline: null
    };
    var p = attempt(function () { return manager().GetCurrentProject(); }, null);
    if (!p) return o;
    o.project = {
      id: idOf(p), name: nameOf(p),
      projectFolder: attempt(function () { return manager().GetCurrentFolder(); }, "") || "",
      timelineCount: attempt(function () { return p.GetTimelineCount(); }, 0),
      currentBin: attempt(function () { return binPathOf(p.GetMediaPool().GetCurrentFolder()) || "/"; }, null)
    };
    o.rendering = !!attempt(function () { return p.IsRenderingInProgress(); }, false);
    var t = attempt(function () { return p.GetCurrentTimeline(); }, null);
    if (t) {
      var c = ctx();
      o.timeline = describeTimeline(t);
      o.timeline.playhead = { timecode: attempt(function () { return t.GetCurrentTimecode(); }, ""), frame: attempt(function () { return playheadFrame(c); }, null) };
    }
    return o;
  }
  function trackList(c) {
    var out = [];
    TRACK_TYPES.forEach(function (t) {
      for (var i = 1; i <= U.trackCount(c, t); i++) {
        out.push({
          type: t, index: i, name: attempt(function () { return c.tl.GetTrackName(t, i); }, ""),
          clips: U.trackItems(c, t, i - 1).length,
          enabled: attempt(function () { return c.tl.GetIsTrackEnabled(t, i); }, null),
          locked: attempt(function () { return c.tl.GetIsTrackLocked(t, i); }, null)
        });
        if (t === "audio") out[out.length - 1].format = attempt(function () { return c.tl.GetTrackSubType(t, i); }, "");
      }
    });
    return out;
  }
  function clipDump(c, types, trackIndex, props) {
    var out = [];
    eachItem(c, types, function (it, t, i, k) {
      if (trackIndex && i !== trackIndex) return;
      out.push(function () { return describeClip(c, it, { type: t, track: i, index: k }, props); });
    });
    return out;
  }

  S.registerTool({
    name: "resolve_status",
    description: "DaVinci Resolve version, open page, current project and bin, and the current timeline with its size, frame rate, track counts, playhead and render state.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: statusSnapshot
  });

  define("resolve_page", "Reads or changes the open Resolve page.", {
    page: pick(["media", "cut", "edit", "fusion", "color", "fairlight", "deliver"], "Page to open")
  }, {
    get: ["the open page", function () { return { page: root().GetCurrentPage() || null }; }],
    open: ["open page", function (a) { must(root().OpenPage(need(a, "page")), "Resolve didn't open the " + a.page + " page."); return { page: a.page }; }]
  }, { readOnlyHint: false, destructiveHint: false });

  function imagePreview(file, maxW) {
    if (typeof document === "undefined" || typeof Image === "undefined") return Promise.resolve(null);
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var k = Math.min(1, maxW / img.width), cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
          cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
          resolve(cv.toDataURL("image/jpeg", 0.85).split(",")[1] || null);
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = "data:image/png;base64," + fs.readFileSync(file).toString("base64");
    });
  }

  define("resolve_playback", "Playhead, frame grabs and keyframe mode for the current timeline.", join(WHEN, {
    path: str("Where to save the frame, as an absolute .png path. Leave out for a temporary file"),
    preview: bool("Return a small preview image with the frame. Default true"),
    max_width: int("Preview width limit in pixels. Default 960", 64),
    keyframe_mode: pick(["all", "color", "sizing"], "Keyframe mode for set_keyframe_mode")
  }), {
    get_timecode: ["playhead position", function () {
      var c = ctx(), f = playheadFrame(c);
      return { timecode: c.tl.GetCurrentTimecode(), frame: f, seconds: round(f / U.fpsOf(c)) };
    }],
    set_timecode: ["move the playhead to timecode", function (a) {
      var c = ctx(); need(a, "timecode");
      var f = frameAt(c, { timecode: a.timecode });
      return { timecode: movePlayhead(c, f), frame: f };
    }],
    set_frame: ["move the playhead to frame or seconds", function (a) {
      var c = ctx(), f = frameAt(c, a);
      return { timecode: movePlayhead(c, f), frame: f };
    }],
    grab_frame: ["save the frame under the playhead, or at a given position, as PNG", async function (a) {
      var c = ctx();
      if (a.frame != null || a.seconds != null || a.timecode) movePlayhead(c, frameAt(c, a));
      var file = a.path || path.join(os.tmpdir(), "upasirasi_frame_" + Date.now() + ".png");
      if (!path.isAbsolute(file)) throw new Error("path must be absolute.");
      if (!/\.png$/i.test(file)) file += ".png";
      fs.mkdirSync(path.dirname(file), { recursive: true });
      must(c.p.ExportCurrentFrameAsStill(file) && fs.existsSync(file), "Resolve couldn't export the frame. Open the Edit or Color page and check that there is a clip at this position.");
      var info = { path: file, timecode: c.tl.GetCurrentTimecode() };
      var img = a.preview === false ? null : await imagePreview(file, a.max_width || 960);
      if (!img) return info;
      return { __content: [{ type: "text", text: JSON.stringify(info) }, { type: "image", data: img, mimeType: "image/jpeg" }], summary: JSON.stringify(info) };
    }],
    get_keyframe_mode: ["current keyframe mode", function () {
      var m = root().GetKeyframeMode();
      return { mode: ["all", "color", "sizing"][m] || m };
    }],
    set_keyframe_mode: ["change keyframe mode", function (a) {
      must(root().SetKeyframeMode(constant("KEYFRAME_MODE_" + need(a, "keyframe_mode").toUpperCase())), "Resolve didn't change the keyframe mode.");
      return { mode: a.keyframe_mode };
    }]
  }, { readOnlyHint: false, destructiveHint: false });

  define("resolve_projects", "Projects and project folders in the project manager. Save first: open and close can drop unsaved changes.", {
    name: str("Project or folder name"),
    path: str("Absolute path of the .drp or .dra file"),
    include_stills_and_luts: bool("Export stills and LUTs with the project. Default true"),
    include_media: bool("Archive source media. Default true"),
    include_render_cache: bool("Archive the render cache. Default true"),
    include_proxy: bool("Archive proxy media. Default false")
  }, {
    list: ["projects and folders in the current project folder", function () {
      var m = manager();
      return { folder: m.GetCurrentFolder() || "", projects: arr(m.GetProjectListInCurrentFolder()), folders: arr(m.GetFolderListInCurrentFolder()) };
    }],
    current: ["the open project", function () { var p = project(); return { id: idOf(p), name: p.GetName(), timelines: p.GetTimelineCount() }; }],
    create: ["new project called name", function (a) { return { name: nameOf(must(manager().CreateProject(need(a, "name")), "Resolve didn't create the project. The name may be in use.")) }; }],
    open: ["open project name", function (a) { return { name: nameOf(must(manager().LoadProject(need(a, "name")), "Resolve couldn't open " + a.name + ".")) }; }],
    save: ["save the open project", function () { must(manager().SaveProject(), "Resolve didn't save the project."); return { saved: project().GetName() }; }],
    close: ["close the open project without saving", function () { var p = project(), n = p.GetName(); must(manager().CloseProject(p), "Resolve didn't close the project."); return { closed: n }; }],
    "delete": ["delete project name for good", function (a) { must(manager().DeleteProject(need(a, "name")), "Resolve didn't delete " + a.name + ". Close it first if it's open."); return { deleted: a.name }; }],
    "export": ["export a project to path as .drp", function (a) {
      var n = a.name || project().GetName();
      must(manager().ExportProject(n, need(a, "path"), a.include_stills_and_luts !== false), "Resolve didn't export " + n + ".");
      return { exported: n, path: a.path };
    }],
    "import": ["import a .drp from path", function (a) {
      var file = need(a, "path");
      if (!fs.existsSync(file)) throw new Error("File not found: " + file);
      must(a.name ? manager().ImportProject(file, a.name) : manager().ImportProject(file), "Resolve didn't import the project. A project with that name may exist.");
      return { imported: file };
    }],
    archive: ["archive a project to path as .dra", function (a) {
      var n = a.name || project().GetName();
      must(manager().ArchiveProject(n, need(a, "path"), a.include_media !== false, a.include_render_cache !== false, a.include_proxy === true), "Resolve didn't archive " + n + ".");
      return { archived: n, path: a.path };
    }],
    folder_create: ["new project folder", function (a) { must(manager().CreateFolder(need(a, "name")), "Resolve didn't create the folder."); return { created: a.name }; }],
    folder_open: ["go into a project folder", function (a) { must(manager().OpenFolder(need(a, "name")), "Resolve couldn't open the folder."); return { folder: manager().GetCurrentFolder() }; }],
    folder_parent: ["go up one project folder", function () { must(manager().GotoParentFolder(), "Already at the top project folder."); return { folder: manager().GetCurrentFolder() }; }],
    folder_root: ["go to the top project folder", function () { must(manager().GotoRootFolder(), "Resolve didn't change the folder."); return { folder: manager().GetCurrentFolder() }; }],
    folder_delete: ["delete a project folder and everything in it", function (a) { must(manager().DeleteFolder(need(a, "name")), "Resolve didn't delete the folder."); return { deleted: a.name }; }]
  });

  function readSettings(o) { return attempt(function () { return o.GetSettings(); }) || attempt(function () { return o.GetSetting(""); }) || attempt(function () { return o.GetSetting(); }, {}) || {}; }
  function writeSettings(o, values) {
    var res = { set: {}, failed: [] };
    Object.keys(values).forEach(function (k) {
      var v = typeof values[k] === "boolean" ? (values[k] ? "1" : "0") : String(values[k]), ok = false;
      if (has(o, "SetSettings")) ok = attempt(function () { var m = {}; m[k] = v; return o.SetSettings(m); }, false);
      if (!ok) ok = attempt(function () { return o.SetSetting(k, v); }, false);
      if (ok) res.set[k] = v; else res.failed.push(k);
    });
    if (res.failed.length && !Object.keys(res.set).length) throw new Error("Resolve refused: " + res.failed.join(", ") + ". Some settings are locked once a timeline has clips.");
    return res;
  }
  function settingValues(a) {
    var v = join(a.settings || {});
    if (a.key) v[a.key] = need(a, "value");
    if (!Object.keys(v).length) throw new Error("Give settings, or key and value.");
    return v;
  }
  function readOne(o, key) {
    var s = readSettings(o);
    if (!key) return s;
    if (s[key] !== undefined) return s[key];
    return attempt(function () { return o.GetSetting(key); }, null);
  }

  define("resolve_project_settings", "Settings of the open project, by Resolve's own setting names such as timelineFrameRate.", {
    key: str("Setting name"), value: { type: ["string", "number", "boolean"], description: "New value for key" },
    settings: map("Several settings at once, name to value"), preset: str("Preset name")
  }, {
    get: ["all settings, or one by key", function (a) { var v = readOne(project(), a.key); return a.key ? { key: a.key, value: v } : v; }],
    set: ["change settings", function (a) { return writeSettings(project(), settingValues(a)); }],
    list_presets: ["project settings presets", function () {
      var p = project();
      return { presets: arr(has(p, "GetProjectSettingsPresetList") ? p.GetProjectSettingsPresetList() : p.GetPresetList()) };
    }],
    set_preset: ["apply a preset", function (a) {
      var p = project(), n = need(a, "preset");
      must(has(p, "SetProjectSettingsPreset") ? p.SetProjectSettingsPreset(n) : p.SetPreset(n), "Resolve didn't apply the preset " + n + ".");
      return { preset: n };
    }],
    refresh_lut_list: ["scan the LUT folders again", function () { must(project().RefreshLUTList(), "Resolve didn't refresh the LUT list."); return { refreshed: true }; }]
  });

  function storage() { return root().GetMediaStorage(); }
  define("resolve_media_storage", "Drives and folders as Resolve's Media page sees them.", {
    path: str("Absolute folder or file path"), paths: list(STR, "Absolute file or folder paths"), bin: str("Bin path to import into. Made if missing")
  }, {
    volumes: ["mounted volumes", function () { return { volumes: arr(storage().GetMountedVolumeList()) }; }],
    subfolders: ["folders in path", function (a) { return { folders: arr(storage().GetSubFolderList(need(a, "path"))) }; }],
    files: ["files in path", function (a) { return { files: arr(storage().GetFileList(need(a, "path"))) }; }],
    add_to_media_pool: ["add paths to the Media Pool", function (a) { return importMedia(a); }],
    reveal: ["show path in Media Storage", function (a) { must(storage().RevealInStorage(need(a, "path")), "Resolve couldn't show that path."); return { path: a.path }; }]
  }, { readOnlyHint: false, destructiveHint: false });

  function importMedia(a) {
    var paths = (a.paths || []).concat(a.path ? [a.path] : []);
    if (!paths.length) throw new Error("Give paths.");
    paths.forEach(function (p) { if (!/%0?\d*d/.test(p) && !fs.existsSync(p)) throw new Error("File not found: " + p); });
    var c = { mp: pool() }, bin = a.bin ? findBin(a.bin, true) : c.mp.GetCurrentFolder();
    var items = U.importInto(c, bin, paths);
    if (!items.length) throw new Error("Resolve didn't import anything. The files may already be in this bin or be in an unsupported format.");
    return { imported: items.map(function (m) { return describeMedia(m); }) };
  }

  function binTree(f, at) {
    return { name: f.GetName(), path: at, clips: arr(f.GetClipList()).length, bins: arr(f.GetSubFolderList()).map(function (s) { return binTree(s, at ? at + "/" + s.GetName() : s.GetName()); }) };
  }
  function notRoot(p) { if (!binParts(p).length) throw new Error("The root bin can't be changed."); return p; }
  define("resolve_bins", "Media Pool bins, addressed by path such as Footage/Day 1.", {
    path: str("Bin path"), name: str("New name for rename"), file: str("Absolute path of the .drb file"),
    source_clips_path: str("Folder to look for source clips in when importing a .drb")
  }, {
    list: ["the whole bin tree, or from path", function (a) { return binTree(findBin(a.path), binParts(a.path).join("/")); }],
    current: ["the open bin", function () { var f = pool().GetCurrentFolder(); return { name: f.GetName(), path: binPathOf(f) || "", clips: arr(f.GetClipList()).length }; }],
    set_current: ["open a bin", function (a) { must(pool().SetCurrentFolder(findBin(a.path)), "Resolve didn't open the bin."); return { path: a.path || "" }; }],
    create: ["make a bin and any missing parents", function (a) { findBin(notRoot(a.path), true); return { path: a.path }; }],
    rename: ["rename a bin. Resolve has no rename call, so its contents move to a new bin and the old one is removed", function (a) {
      var mp = pool(), old = findBin(notRoot(a.path)), up = findBin(parentPath(a.path)), name = need(a, "name");
      if (/\//.test(name)) throw new Error("name can't contain a slash.");
      if (arr(up.GetSubFolderList()).some(function (s) { return s.GetName() === name; })) throw new Error("There is already a bin called " + name + " here.");
      var dest = must(mp.AddSubFolder(up, name), "Resolve didn't create the bin.");
      var clips = arr(old.GetClipList()), subs = arr(old.GetSubFolderList());
      if (clips.length) must(mp.MoveClips(clips, dest), "Resolve couldn't move the clips. Both bins were kept.");
      if (subs.length) must(mp.MoveFolders(subs, dest), "Resolve couldn't move the sub-bins. Both bins were kept.");
      if (arr(old.GetClipList()).length || arr(old.GetSubFolderList()).length) throw new Error("Some items didn't move, so both bins were kept.");
      must(mp.DeleteFolders([old]), "The contents moved to " + name + ", but Resolve didn't remove the old bin.");
      return { path: (parentPath(a.path) ? parentPath(a.path) + "/" : "") + name };
    }],
    "delete": ["delete a bin and everything in it", function (a) { must(pool().DeleteFolders([findBin(notRoot(a.path))]), "Resolve didn't delete the bin."); return { deleted: a.path }; }],
    export_drb: ["save a bin to file as .drb", function (a) { must(call(findBin(a.path), "Export", need(a, "file")), "Resolve didn't export the bin."); return { file: a.file }; }],
    import_drb: ["load a .drb file into the open bin, or into path", function (a) {
      var mp = pool(), prev = mp.GetCurrentFolder();
      if (!fs.existsSync(need(a, "file"))) throw new Error("File not found: " + a.file);
      if (a.path) mp.SetCurrentFolder(findBin(a.path, true));
      var ok = a.source_clips_path ? mp.ImportFolderFromFile(a.file, a.source_clips_path) : mp.ImportFolderFromFile(a.file);
      if (a.path) mp.SetCurrentFolder(prev);
      must(ok, "Resolve didn't import the bin.");
      return { imported: a.file };
    }],
    clear_empty: ["delete bins that hold no clips, below path", function (a) {
      var mp = pool(), gone = [];
      var sweep = function (f, at) {
        arr(f.GetSubFolderList()).forEach(function (s) {
          var p = at ? at + "/" + s.GetName() : s.GetName();
          sweep(s, p);
          if (!arr(s.GetClipList()).length && !arr(s.GetSubFolderList()).length && mp.DeleteFolders([s])) gone.push(p);
        });
      };
      sweep(findBin(a.path), binParts(a.path).join("/"));
      return { deleted: gone };
    }]
  });

  function each(items, fn, msg) {
    var bad = items.filter(function (m) { return !attempt(function () { return fn(m); }, false); });
    if (bad.length) throw new Error(msg + ": " + bad.map(nameOf).join(", "));
    return { ok: true, count: items.length };
  }
  define("resolve_media_pool", "Clips in the Media Pool.", join(MEDIA_REF, {
    recursive: bool("list_clips: include sub-bins. Default true"), search: str("list_clips: only names containing this text"),
    limit: int("list_clips: most clips to return. Default 200", 1), offset: int("list_clips: clips to skip", 0),
    paths: list(STR, "import_media: absolute file paths"), target_bin: str("move_clips: bin path. Made if missing"),
    key: str("Property or metadata name"), value: { type: ["string", "number"], description: "New value for key" },
    metadata: map("set_clip_metadata: several values at once"), folder: str("relink_clips: folder with the source files"),
    speaker_detection: bool("transcribe_audio: tell speakers apart"),
    sync_mode: pick(["waveform", "timecode", "in", "out", "marker"], "auto_sync_audio: how to match. Default timecode"),
    retain_embedded_audio: bool("auto_sync_audio: keep the camera audio"), retain_video_metadata: bool("auto_sync_audio: keep video metadata")
  }), {
    list_clips: ["clips in bin, or everywhere", function (a) {
      var out = [], q = (a.search || "").toLowerCase();
      var start = findBin(a.bin), base = binParts(a.bin).join("/");
      var take = function (f, at) { arr(f.GetClipList()).forEach(function (m) { if (!q || nameOf(m).toLowerCase().indexOf(q) >= 0) out.push([m, at]); }); };
      if (a.recursive === false) take(start, base); else walkBins(start, base, take);
      var from = a.offset || 0;
      return { total: out.length, offset: from, clips: out.slice(from, from + (a.limit || 200)).map(function (x) { return describeMedia(x[0], x[1]); }) };
    }],
    import_media: ["import paths into bin", function (a) { return importMedia(a); }],
    delete_clips: ["delete clips from the Media Pool", function (a) { var m = mediaFrom(a); must(pool().DeleteClips(m), "Resolve didn't delete the clips."); return { deleted: m.length }; }],
    move_clips: ["move clips to target_bin", function (a) { var m = mediaFrom(a); must(pool().MoveClips(m, findBin(a.target_bin, true)), "Resolve didn't move the clips."); return { moved: m.length, bin: a.target_bin || "" }; }],
    get_clip_properties: ["all properties of each clip", function (a) {
      return { clips: mediaFrom(a).map(function (m) { var p = attempt(function () { return m.GetClipProperty(); }, {}); return { id: idOf(m), name: nameOf(m), properties: a.key ? p[a.key] : p }; }) };
    }],
    set_clip_property: ["set key to value", function (a) { need(a, "key"); need(a, "value"); return each(mediaFrom(a), function (m) { return m.SetClipProperty(a.key, String(a.value)); }, "Resolve refused " + a.key + " on"); }],
    relink_clips: ["relink clips to files in folder", function (a) { var m = mediaFrom(a); must(pool().RelinkClips(m, need(a, "folder")), "Resolve didn't relink the clips."); return { relinked: m.length }; }],
    unlink_clips: ["unlink clips from their files", function (a) { var m = mediaFrom(a); must(pool().UnlinkClips(m), "Resolve didn't unlink the clips."); return { unlinked: m.length }; }],
    transcribe_audio: ["transcribe with Resolve's own engine", function (a) {
      return each(mediaFrom(a), function (m) { return a.speaker_detection == null ? m.TranscribeAudio() : m.TranscribeAudio(a.speaker_detection); }, "Resolve didn't transcribe");
    }],
    get_transcription: ["read Resolve's transcription", function (a) { return { clips: mediaFrom(a).map(function (m) { return { id: idOf(m), name: nameOf(m), transcription: call(m, "GetTranscription") }; }) }; }],
    clear_transcription: ["remove Resolve's transcription", function (a) { return each(mediaFrom(a), function (m) { return m.ClearTranscription(); }, "Resolve didn't clear"); }],
    get_clip_metadata: ["metadata of each clip", function (a) {
      return { clips: mediaFrom(a).map(function (m) { var v = attempt(function () { return m.GetMetadata(); }, {}) || {}; return { id: idOf(m), name: nameOf(m), metadata: a.key ? v[a.key] : v }; }) };
    }],
    set_clip_metadata: ["set metadata, or key to value", function (a) {
      var v = join(a.metadata || {});
      if (a.key) v[a.key] = String(need(a, "value"));
      if (!Object.keys(v).length) throw new Error("Give metadata, or key and value.");
      return each(mediaFrom(a), function (m) { return m.SetMetadata(v); }, "Resolve refused the metadata on");
    }],
    auto_sync_audio: ["sync audio and video clips", function (a) {
      var m = mediaFrom(a), o = {};
      if (m.length < 2) throw new Error("Give at least one video and one audio clip.");
      o[constant("AUDIO_SYNC_MODE")] = constant("AUDIO_SYNC_" + (a.sync_mode || "timecode").toUpperCase());
      if (a.retain_embedded_audio != null) o[constant("AUDIO_SYNC_RETAIN_EMBEDDED_AUDIO")] = a.retain_embedded_audio;
      if (a.retain_video_metadata != null) o[constant("AUDIO_SYNC_RETAIN_VIDEO_METADATA")] = a.retain_video_metadata;
      must(pool().AutoSyncAudio(m, o), "Resolve couldn't sync these clips.");
      return { synced: m.length };
    }]
  });

  var EXPORTS = {
    aaf: ["EXPORT_AAF", "EXPORT_AAF_NEW"], drt: ["EXPORT_DRT"], edl: ["EXPORT_EDL"], edl_cdl: ["EXPORT_EDL", "EXPORT_CDL"], edl_sdl: ["EXPORT_EDL", "EXPORT_SDL"],
    edl_missing_clips: ["EXPORT_EDL", "EXPORT_MISSING_CLIPS"], xml: ["EXPORT_FCP_7_XML"], fcpxml: ["EXPORT_FCPXML_1_10"], fcpxml_1_8: ["EXPORT_FCPXML_1_8"],
    fcpxml_1_9: ["EXPORT_FCPXML_1_9"], otio: ["EXPORT_OTIO"], csv: ["EXPORT_TEXT_CSV"], tab: ["EXPORT_TEXT_TAB"], ale: ["EXPORT_ALE"], ale_cdl: ["EXPORT_ALE_CDL"], srt: []
  };
  function exportSrt(t, file) {
    var c = { r: root(), p: project(), tl: t }, segs = [];
    eachItem(c, ["subtitle"], function (it) { segs.push({ start: U.tlSec(c, it.GetStart()), end: U.tlSec(c, it.GetEnd()), text: nameOf(it) }); });
    if (!segs.length) throw new Error("This timeline has no subtitle clips. For the Upasirasi transcript use upasirasi_segments export_srt.");
    segs.sort(function (a, b) { return a.start - b.start; });
    fs.writeFileSync(file, segs.map(function (s, i) { return (i + 1) + "\n" + secondsToSrtTime(s.start) + " --> " + secondsToSrtTime(s.end) + "\n" + s.text + "\n"; }).join("\n"), "utf8");
    return segs.length;
  }
  define("resolve_timelines", "Timelines in the open project.", join(MEDIA_REF, {
    name: str("Timeline name"), timeline_id: str("Timeline id from list"), index: int("Timeline number from list", 1),
    new_name: str("duplicate: name of the copy"), file: str("Absolute path to import from or export to"),
    format: pick(Object.keys(EXPORTS), "export: file format"),
    import_source_clips: bool("import_file: import the source clips too. Default true"), source_clips_path: str("import_file: folder to look for source clips in"),
    language: str("create_subtitles_from_audio: auto, english, tamil, hindi and so on. Resolve has no Sinhala; use upasirasi_transcribe for that"),
    chars_per_line: { type: "integer", minimum: 1, maximum: 60, description: "create_subtitles_from_audio: longest line" },
    double_line: bool("create_subtitles_from_audio: allow two lines"),
    gap_frames: { type: "integer", minimum: 0, maximum: 10, description: "create_subtitles_from_audio: gap between subtitles" }
  }), {
    list: ["all timelines", function () {
      var cur = attempt(function () { return idOf(project().GetCurrentTimeline()); }, "");
      return { timelines: timelines().map(function (t, i) { var o = describeTimeline(t); o.index = i + 1; o.current = !!cur && o.id === cur; return o; }) };
    }],
    current: ["the open timeline", function () { return describeTimeline(ctx().tl); }],
    "switch": ["open a timeline", function (a) { var t = findTimeline(a); must(project().SetCurrentTimeline(t), "Resolve didn't open the timeline."); return describeTimeline(t); }],
    create_empty: ["new empty timeline called name", function (a) { return describeTimeline(must(pool().CreateEmptyTimeline(need(a, "name")), "Resolve didn't create the timeline. The name may be in use.")); }],
    create_from_clips: ["new timeline called name from Media Pool clips", function (a) {
      var m = mediaFrom(a), infos = m.map(function (x) { return { mediaPoolItem: x }; }), n = need(a, "name");
      return describeTimeline(must(attempt(function () { return pool().CreateTimelineFromClips(n, infos); }) || attempt(function () { return pool().CreateTimelineFromClips(n, m); }), "Resolve didn't create the timeline."));
    }],
    append_clips: ["add Media Pool clips to the end of the open timeline", function (a) {
      var c = ctx(), got = arr(c.mp.AppendToTimeline(mediaFrom(a).map(function (x) { return { mediaPoolItem: x }; }))).filter(Boolean);
      must(got.length, "Resolve didn't add the clips.");
      return { added: got.map(function (it) { return describeClip(c, it); }) };
    }],
    duplicate: ["copy a timeline as new_name", function (a) {
      var t = a.name || a.timeline_id || a.index ? findTimeline(a) : ctx().tl;
      return describeTimeline(must(t.DuplicateTimeline(need(a, "new_name")), "Resolve didn't duplicate the timeline."));
    }],
    "delete": ["delete a timeline", function (a) { var t = findTimeline(a), n = t.GetName(); must(pool().DeleteTimelines([t]), "Resolve didn't delete the timeline."); return { deleted: n }; }],
    import_file: ["import AAF, XML, FCPXML, EDL, OTIO or DRT", function (a) {
      if (!fs.existsSync(need(a, "file"))) throw new Error("File not found: " + a.file);
      var o = {};
      if (a.name) o.timelineName = a.name;
      if (a.import_source_clips != null) o.importSourceClips = a.import_source_clips;
      if (a.source_clips_path) o.sourceClipsPath = a.source_clips_path;
      return describeTimeline(must(Object.keys(o).length ? pool().ImportTimelineFromFile(a.file, o) : pool().ImportTimelineFromFile(a.file), "Resolve couldn't import the timeline."));
    }],
    "export": ["export to file in format", function (a) {
      var t = a.name || a.timeline_id || a.index ? findTimeline(a) : ctx().tl, f = need(a, "format"), file = need(a, "file");
      if (!path.isAbsolute(file)) throw new Error("file must be an absolute path.");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if (f === "srt") return { file: file, subtitles: exportSrt(t, file) };
      var type = constant(EXPORTS[f][0]), sub = EXPORTS[f][1] ? constant(EXPORTS[f][1]) : constant("EXPORT_NONE");
      must(t.Export(file, type, sub), "Resolve didn't export the timeline.");
      return { file: file, format: f };
    }],
    detect_scene_cuts: ["cut the open timeline at scene changes", function () { must(ctx().tl.DetectSceneCuts(), "Resolve found no scene cuts or couldn't run."); return { ok: true }; }],
    create_subtitles_from_audio: ["make a subtitle track with Resolve's own engine", function (a) {
      var r = root(), o = {}, key = function (n, plain) { var v = attempt(function () { return r[n]; }); return v === undefined || v === null ? plain : v; };
      if (a.language) o[key("SUBTITLE_LANGUAGE", "language")] = constant("AUTO_CAPTION_" + a.language.trim().toUpperCase().replace(/[\s-]+/g, "_"));
      if (a.chars_per_line != null) o[key("SUBTITLE_CHARS_PER_LINE", "charsPerLine")] = a.chars_per_line;
      if (a.double_line != null) o[key("SUBTITLE_LINE_BREAK", "lineBreak")] = constant(a.double_line ? "AUTO_CAPTION_LINE_DOUBLE" : "AUTO_CAPTION_LINE_SINGLE");
      if (a.gap_frames != null) o[key("SUBTITLE_GAP", "gap")] = a.gap_frames;
      var t = ctx().tl;
      must(Object.keys(o).length ? t.CreateSubtitlesFromAudio(o) : t.CreateSubtitlesFromAudio(), "Resolve didn't create subtitles.");
      return { ok: true };
    }]
  });

  define("resolve_timeline_settings", "Settings of the open timeline. Changing size, rate or scaling turns on custom settings for it.", {
    width: int("Width in pixels", 16), height: int("Height in pixels", 16), frame_rate: num("Frame rate. Locked once the timeline has clips"),
    drop_frame: bool("Drop-frame timecode"), start_timecode: str("Start timecode, HH:MM:SS:FF"),
    scaling: pick(["scaleToCrop", "scaleToFit", "stretch", "centerCrop"], "How clips of another size are fitted"),
    name: str("Rename the timeline"), key: str("get: one setting by Resolve's name"), settings: map("Other settings by Resolve's own names")
  }, {
    get: ["all settings, or one by key", function (a) {
      var c = ctx();
      if (a.key) return { key: a.key, value: readOne(c.tl, a.key) };
      return { summary: describeTimeline(c.tl), settings: readSettings(c.tl) };
    }],
    set: ["change settings", function (a) {
      var c = ctx(), v = {}, done = { set: {}, failed: [] };
      if (a.width != null) v.timelineResolutionWidth = a.width;
      if (a.height != null) v.timelineResolutionHeight = a.height;
      if (a.frame_rate != null) v.timelineFrameRate = a.frame_rate;
      if (a.drop_frame != null) v.timelineDropFrameTimecode = a.drop_frame;
      if (a.scaling) v.timelineInputResMismatchBehavior = a.scaling;
      v = join(v, a.settings || {});
      if (Object.keys(v).length) {
        if (v.useCustomSettings === undefined) attempt(function () { return writeSettings(c.tl, { useCustomSettings: "1" }); });
        done = writeSettings(c.tl, v);
      }
      if (a.start_timecode) { if (c.tl.SetStartTimecode(a.start_timecode)) done.set.startTimecode = a.start_timecode; else done.failed.push("start_timecode"); }
      if (a.name) { if (c.tl.SetName(a.name)) done.set.name = a.name; else done.failed.push("name"); }
      if (!Object.keys(done.set).length) throw new Error(done.failed.length ? "Resolve refused: " + done.failed.join(", ") : "Nothing to change.");
      return done;
    }]
  });

  function trackRef(c, a) {
    var t = need(a, "type"), i = need(a, "index");
    if (i > U.trackCount(c, t)) throw new Error("There is no " + t + " track " + i + ".");
    return [t, i];
  }
  define("resolve_tracks", "Tracks of the open timeline.", {
    type: pick(TRACK_TYPES, "Track type"), index: int("Track number, starting at 1", 1), name: str("Track name"),
    audio_format: str("add: mono, stereo, 5.1, 7.1 and so on. Default stereo"), enabled: BOOL, locked: BOOL
  }, {
    list: ["all tracks", function () { return { tracks: trackList(ctx()) }; }],
    add: ["add a track on top", function (a) {
      var c = ctx(), t = need(a, "type"), before = U.trackCount(c, t);
      if (t === "audio") c.tl.AddTrack(t, a.audio_format || "stereo"); else c.tl.AddTrack(t);
      var n = U.trackCount(c, t);
      must(n > before, "Resolve didn't add the track.");
      if (a.name) c.tl.SetTrackName(t, n, a.name);
      return { type: t, index: n, name: attempt(function () { return c.tl.GetTrackName(t, n); }, "") };
    }],
    "delete": ["delete a track and its clips", function (a) { var c = ctx(), r = trackRef(c, a); must(c.tl.DeleteTrack(r[0], r[1]), "Resolve didn't delete the track."); return { deleted: r }; }],
    set_name: ["rename a track", function (a) { var c = ctx(), r = trackRef(c, a); must(c.tl.SetTrackName(r[0], r[1], need(a, "name")), "Resolve didn't rename the track."); return { type: r[0], index: r[1], name: a.name }; }],
    set_enabled: ["turn a track on or off", function (a) { var c = ctx(), r = trackRef(c, a); must(c.tl.SetTrackEnable(r[0], r[1], need(a, "enabled")), "Resolve didn't change the track."); return { type: r[0], index: r[1], enabled: a.enabled }; }],
    set_locked: ["lock or unlock a track", function (a) { var c = ctx(), r = trackRef(c, a); must(c.tl.SetTrackLock(r[0], r[1], need(a, "locked")), "Resolve didn't change the track."); return { type: r[0], index: r[1], locked: a.locked }; }]
  });

  define("resolve_clips", "Clips on the open timeline. Without a clip reference, reading and changing use the clip under the playhead; delete and link need an explicit one.", join(CLIP_REF, {
    include_properties: bool("list: add transform, crop and audio properties"), limit: int("list: most clips to return. Default 200", 1), offset: int("list: clips to skip", 0),
    properties: map("set_property: names and values, such as ZoomX, ZoomY, Pan, Tilt, RotationAngle, AnchorPointX, Pitch, Yaw, FlipX, CropLeft, CropSoftness, Opacity, CompositeMode, DynamicZoomEase, RetimeProcess, MotionEstimation"),
    enabled: BOOL, linked: BOOL, ripple: bool("delete: close the gap"), color: str("Clip colour such as Orange, Teal or Pink. Empty to clear"),
    take_index: int("select_take: take number", 1), start_frame: int("add_take: first source frame", 0), end_frame: int("add_take: last source frame", 0)
  }, { media_ids: MEDIA_REF.media_ids, media_names: MEDIA_REF.media_names, bin: MEDIA_REF.bin }), {
    list: ["clips on all tracks, or on track_type and track_index", function (a) {
      var c = ctx(), all = clipDump(c, a.track_type ? [a.track_type] : TRACK_TYPES, a.track_index, a.include_properties), from = a.offset || 0;
      return { total: all.length, offset: from, clips: all.slice(from, from + (a.limit || 200)).map(function (f) { return f(); }) };
    }],
    current: ["the clip under the playhead", function () { var c = ctx(); return describeClip(c, clipsFrom(c, {}, true)[0], null, true); }],
    get_properties: ["properties of clips", function (a) { var c = ctx(); return { clips: clipsFrom(c, a, true).map(function (it) { return describeClip(c, it, null, true); }) }; }],
    set_property: ["set properties on clips", function (a) {
      var v = need(a, "properties");
      if (!Object.keys(v).length) throw new Error("properties is empty.");
      return each(clipsFrom(ctx(), a, true), function (it) { return setProps(it, v); }, "Resolve refused " + Object.keys(v).join(", ") + " on");
    }],
    set_enabled: ["turn clips on or off", function (a) { need(a, "enabled"); return each(clipsFrom(ctx(), a, true), function (it) { return it.SetClipEnabled(a.enabled); }, "Resolve didn't change"); }],
    set_clip_color: ["set or clear the clip colour", function (a) {
      return each(clipsFrom(ctx(), a, true), function (it) { return a.color ? it.SetClipColor(a.color) : it.ClearClipColor(); }, "Resolve refused the colour on");
    }],
    "delete": ["delete clips from the timeline", function (a) { var c = ctx(), it = clipsFrom(c, a); must(c.tl.DeleteClips(it, a.ripple === true), "Resolve didn't delete the clips."); return { deleted: it.length }; }],
    set_linked: ["link or unlink clips", function (a) { need(a, "linked"); var c = ctx(), it = clipsFrom(c, a); must(c.tl.SetClipsLinked(it, a.linked), "Resolve didn't change the link."); return { clips: it.length, linked: a.linked }; }],
    add_take: ["add a Media Pool clip as a take", function (a) {
      var it = clipsFrom(ctx(), a, true)[0], m = mediaFrom(a)[0];
      must(a.start_frame != null && a.end_frame != null ? it.AddTake(m, a.start_frame, a.end_frame) : it.AddTake(m), "Resolve didn't add the take.");
      return { takes: it.GetTakesCount(), selected: it.GetSelectedTakeIndex() };
    }],
    select_take: ["use take take_index", function (a) { var it = clipsFrom(ctx(), a, true)[0]; must(it.SelectTakeByIndex(need(a, "take_index")), "Resolve didn't select the take."); return { selected: a.take_index }; }]
  });

  function targetVideoTrack(c, n) {
    if (n) {
      if (n > U.trackCount(c, "video")) throw new Error("There is no video track " + n + ". Leave track_index out for a new track.");
      return n - 1;
    }
    return hostResult(H.api.ppAddVideoTrack()).index;
  }
  var MCP_BIN = "Upasirasi Media";
  function atPlayhead(a, fn, what) {
    var c = ctx();
    if (a.frame != null || a.seconds != null || a.timecode) movePlayhead(c, frameAt(c, a));
    return describeClip(c, must(fn(c.tl), "Resolve didn't insert the " + what + ". Check the name and open the Edit page."));
  }
  define("resolve_edit", "Adds and combines clips on the open timeline. Insert actions work at the playhead, which moves first if a position is given.", join(WHEN, CLIP_REF, {
    clips: list({
      type: "object",
      properties: join(WHEN, {
        media_id: STR, media_name: STR, bin: STR, start_frame: int("First source frame", 0), end_frame: int("Last source frame", 0),
        track_index: int("Track to place on", 1), media_type: pick(["video", "audio", "both"], "Default both")
      }),
      additionalProperties: false
    }, "append_to_timeline: clips to place. Without a position they go to the end"),
    name: str("Name of the generator, title or new clip"), path: str("Absolute path of the image or video"),
    end_seconds: num("End position in seconds"), source_start_seconds: num("place_broll: where to start in the source file")
  }), {
    append_to_timeline: ["place Media Pool clips", function (a) {
      var c = ctx(), infos = need(a, "clips").map(function (x) {
        var ref = x.media_id ? { media_ids: [x.media_id] } : { media_names: [need(x, "media_name")], bin: x.bin };
        var o = { mediaPoolItem: mediaFrom(ref)[0] };
        if ((x.start_frame == null) !== (x.end_frame == null)) throw new Error("Give start_frame and end_frame together.");
        if (x.start_frame != null) { o.startFrame = x.start_frame; o.endFrame = x.end_frame; }
        if (x.frame != null || x.seconds != null || x.timecode) o.recordFrame = U.startFrame(c) + frameAt(c, x);
        if (x.track_index) {
          var t = x.media_type === "audio" ? "audio" : "video";
          if (x.track_index > U.trackCount(c, t)) throw new Error("There is no " + t + " track " + x.track_index + ". Add it with resolve_tracks first.");
          o.trackIndex = x.track_index;
        }
        if (x.media_type === "video") o.mediaType = 1;
        if (x.media_type === "audio") o.mediaType = 2;
        return o;
      });
      var got = arr(c.mp.AppendToTimeline(infos)).filter(Boolean);
      must(got.length, "Resolve didn't place the clips. Check that the position on the track is free.");
      return { placed: got.map(function (it) { return describeClip(c, it); }) };
    }],
    insert_generator: ["insert generator name", function (a) { return atPlayhead(a, function (t) { return t.InsertGeneratorIntoTimeline(need(a, "name")); }, "generator"); }],
    insert_title: ["insert title name", function (a) { return atPlayhead(a, function (t) { return t.InsertTitleIntoTimeline(need(a, "name")); }, "title"); }],
    insert_fusion_generator: ["insert Fusion generator name", function (a) { return atPlayhead(a, function (t) { return t.InsertFusionGeneratorIntoTimeline(need(a, "name")); }, "Fusion generator"); }],
    insert_fusion_title: ["insert Fusion title name, such as Text+", function (a) { return atPlayhead(a, function (t) { return t.InsertFusionTitleIntoTimeline(need(a, "name")); }, "Fusion title"); }],
    insert_fusion_composition: ["insert an empty Fusion composition", function (a) { return atPlayhead(a, function (t) { return t.InsertFusionCompositionIntoTimeline(); }, "Fusion composition"); }],
    insert_ofx_generator: ["insert OFX generator name", function (a) { return atPlayhead(a, function (t) { return t.InsertOFXGeneratorIntoTimeline(need(a, "name")); }, "OFX generator"); }],
    create_compound_clip: ["join clips into a compound clip", function (a) {
      var c = ctx(), it = clipsFrom(c, a);
      return describeClip(c, must(a.name ? c.tl.CreateCompoundClip(it, { name: a.name }) : c.tl.CreateCompoundClip(it), "Resolve didn't create the compound clip."));
    }],
    create_fusion_clip: ["join clips into a Fusion clip", function (a) { var c = ctx(); return describeClip(c, must(c.tl.CreateFusionClip(clipsFrom(c, a)), "Resolve didn't create the Fusion clip.")); }],
    place_span_image: ["show the image at path from the position to end_seconds, repeated past Resolve's still length limit", function (a) {
      var c = ctx(), file = need(a, "path"), start = frameAt(c, a) / U.fpsOf(c), end = need(a, "end_seconds");
      if (!fs.existsSync(file)) throw new Error("File not found: " + file);
      if (end <= start) throw new Error("end_seconds must be after the start.");
      hostResult(H.api.ppCaptionImport(JSON.stringify([file]), MCP_BIN));
      var tr = targetVideoTrack(c, a.track_index);
      var r = hostResult(H.api.ppPlaceSpanImage(JSON.stringify({ binName: MCP_BIN, name: path.basename(file), vTrack: tr, start: start, end: end })));
      return { trackIndex: tr + 1, pieces: r.placed };
    }],
    place_broll: ["place the video at path without audio, zoomed to fill the frame, from the position to end_seconds", function (a) {
      var c = ctx(), file = need(a, "path"), start = frameAt(c, a) / U.fpsOf(c), end = need(a, "end_seconds");
      if (!fs.existsSync(file)) throw new Error("File not found: " + file);
      if (end <= start) throw new Error("end_seconds must be after the start.");
      hostResult(H.api.ppCaptionImport(JSON.stringify([file]), MCP_BIN));
      var tr = targetVideoTrack(c, a.track_index);
      var r = hostResult(H.api.ppPlaceBroll(JSON.stringify({ binName: MCP_BIN, vTrack: tr, cardWFrac: 1, cardHFrac: 1, items: [{ name: path.basename(file), start: start, end: end, inSec: a.source_start_seconds || 0 }] })));
      return { trackIndex: tr + 1, pieces: r.placed, failed: r.failed };
    }]
  });

  var TARGET = { target: pick(["timeline", "timeline_item", "media_pool_item"], "What to work on") };
  function annotated(a) {
    var t = a.target || "timeline";
    if (t === "timeline") return [ctx().tl];
    return t === "timeline_item" ? clipsFrom(ctx(), a, true) : mediaFrom(a);
  }
  function markerFrame(a) {
    if ((a.target || "timeline") === "timeline") return frameAt(ctx(), a);
    if (a.frame == null) throw new Error("Give frame. Clip markers use the clip's own source frames.");
    return Math.round(a.frame);
  }
  define("resolve_markers", "Markers on the timeline, on timeline clips or on Media Pool clips. Timeline markers use frames from the start of the timeline; clip markers use the clip's own source frames. The default target is the timeline.", join(TARGET, WHEN, CLIP_REF, MEDIA_REF, {
    color: str("Blue, Cyan, Green, Yellow, Red, Pink, Purple, Fuchsia, Rose, Lavender, Sky, Mint, Lemon, Sand, Cocoa or Cream. delete_by_color also takes All"),
    name: str("Marker name"), note: str("Marker note"), duration: int("Length in frames. Default 1", 1), custom_data: str("Hidden text stored with the marker")
  }), {
    list: ["all markers", function (a) {
      var tl = (a.target || "timeline") === "timeline", c = tl ? ctx() : null;
      return { items: annotated(a).map(function (o) {
        var m = o.GetMarkers() || {};
        return { id: idOf(o), name: nameOf(o), markers: Object.keys(m).map(Number).sort(function (x, y) { return x - y; }).map(function (f) {
          var r = join({ frame: f }, m[f]);
          if (tl) r.seconds = round(f / U.fpsOf(c));
          return r;
        }) };
      }) };
    }],
    add: ["add a marker", function (a) {
      var f = markerFrame(a), col = a.color || "Blue";
      each(annotated(a), function (o) { return o.AddMarker(f, col, a.name || "", a.note || "", a.duration || 1, a.custom_data || ""); }, "Resolve didn't add the marker. There may be one at frame " + f + " already, or the colour is unknown, on");
      return { frame: f, color: col, name: a.name || "" };
    }],
    delete_by_color: ["delete markers of a colour", function (a) { need(a, "color"); return each(annotated(a), function (o) { return o.DeleteMarkersByColor(a.color); }, "Resolve found no " + a.color + " markers on"); }],
    delete_at_frame: ["delete the marker at a position", function (a) { var f = markerFrame(a); each(annotated(a), function (o) { return o.DeleteMarkerAtFrame(f); }, "There is no marker at frame " + f + " on"); return { deleted: f }; }],
    update_custom_data: ["change custom_data of the marker at a position", function (a) { var f = markerFrame(a); need(a, "custom_data"); each(annotated(a), function (o) { return o.UpdateMarkerCustomData(f, a.custom_data); }, "There is no marker at frame " + f + " on"); return { frame: f }; }]
  });

  define("resolve_flags", "Flags on timeline clips or Media Pool clips. The default target is timeline_item.", join({ target: pick(["timeline_item", "media_pool_item"], "What to work on") }, CLIP_REF, MEDIA_REF, {
    color: str("Flag colour such as Blue, Green or Red. clear also takes All")
  }), {
    list: ["flags on each clip", function (a) { return { items: annotated(join({ target: "timeline_item" }, a)).map(function (o) { return { id: idOf(o), name: nameOf(o), flags: arr(o.GetFlagList()) }; }) }; }],
    add: ["add a flag", function (a) { need(a, "color"); return each(annotated(join({ target: "timeline_item" }, a)), function (o) { return o.AddFlag(a.color); }, "Resolve refused the flag on"); }],
    clear: ["remove flags of a colour, or all", function (a) { return each(annotated(join({ target: "timeline_item" }, a)), function (o) { return o.ClearFlags(a.color || "All"); }, "Resolve didn't clear flags on"); }]
  });

  function graphOf(it) { return attempt(function () { return it.GetNodeGraph(); }) || it; }
  function triple(v, k) {
    if (v == null) return undefined;
    if (v.length !== 3) throw new Error(k + " needs three numbers: red, green, blue.");
    return v.join(" ");
  }
  define("resolve_color", "Grades, nodes, LUTs and versions of timeline clips. Uses the clip under the playhead unless a clip is given.", join(CLIP_REF, {
    node_index: int("Node number. Default 1", 1), path: str("LUT or .drx path"), enabled: BOOL,
    slope: list(NUM, "Red, green, blue"), offset: list(NUM, "Red, green, blue"), power: list(NUM, "Red, green, blue"), saturation: NUM,
    target_clip_ids: list(STR, "copy_grade: clips that receive the grade"),
    grade_mode: { type: "integer", enum: [0, 1, 2], description: "0 no keyframes, 1 source timecode aligned, 2 start frames aligned" },
    lut_size: pick(["17", "33", "65", "panasonic"], "export_lut: size. Default 33"),
    version_action: pick(["list", "current", "add", "load", "delete", "rename"], "versions: what to do. Default list"),
    version_name: STR, new_name: STR, remote: bool("Use remote versions. Default local")
  }), {
    get_node_count: ["number of nodes", function (a) { return { nodes: graphOf(clipsFrom(ctx(), a, true)[0]).GetNumNodes() }; }],
    get_node_label: ["label and tools of a node", function (a) { var g = graphOf(clipsFrom(ctx(), a, true)[0]), n = a.node_index || 1; return { node: n, label: g.GetNodeLabel(n), tools: arr(attempt(function () { return g.GetToolsInNode(n); }, [])) }; }],
    get_lut: ["LUT on a node", function (a) { var n = a.node_index || 1; return { node: n, lut: graphOf(clipsFrom(ctx(), a, true)[0]).GetLUT(n) || "" }; }],
    set_lut: ["put the LUT at path on a node", function (a) { var n = a.node_index || 1; need(a, "path"); return each(clipsFrom(ctx(), a, true), function (it) { return graphOf(it).SetLUT(n, a.path); }, "Resolve refused the LUT. Run resolve_project_settings refresh_lut_list if it is new. On"); }],
    set_cdl: ["set slope, offset, power and saturation on a node", function (a) {
      var n = a.node_index || 1, v = { NodeIndex: n };
      [["Slope", a.slope], ["Offset", a.offset], ["Power", a.power]].forEach(function (k) { var t = triple(k[1], k[0].toLowerCase()); if (t) v[k[0]] = t; });
      if (a.saturation != null) v.Saturation = a.saturation;
      if (Object.keys(v).length < 2) throw new Error("Give slope, offset, power or saturation.");
      var asText = {}; Object.keys(v).forEach(function (k) { asText[k] = String(v[k]); });
      return each(clipsFrom(ctx(), a, true), function (it) { return attempt(function () { return it.SetCDL(v); }) || it.SetCDL(asText); }, "Resolve refused the CDL on");
    }],
    reset_grades: ["remove all grades from clips", function (a) { return each(clipsFrom(ctx(), a), function (it) { return call(graphOf(it), "ResetAllGrades"); }, "Resolve didn't reset"); }],
    copy_grade: ["copy the grade to target_clip_ids", function (a) {
      var c = ctx(), src = clipsFrom(c, a, true)[0], to = clipsFrom(c, { clip_ids: need(a, "target_clip_ids") });
      must(src.CopyGrades(to), "Resolve didn't copy the grade.");
      return { copiedTo: to.length };
    }],
    apply_grade_from_drx: ["apply the .drx still at path", function (a) {
      if (!fs.existsSync(need(a, "path"))) throw new Error("File not found: " + a.path);
      return each(clipsFrom(ctx(), a, true), function (it) { return graphOf(it).ApplyGradeFromDRX(a.path, a.grade_mode || 0); }, "Resolve didn't apply the grade to");
    }],
    export_lut: ["save the clip's grade as a LUT at path", function (a) {
      var size = a.lut_size || "33";
      must(clipsFrom(ctx(), a, true)[0].ExportLUT(constant(size === "panasonic" ? "EXPORT_LUT_PANASONICVLUT" : "EXPORT_LUT_" + size + "PTCUBE"), need(a, "path")), "Resolve didn't export the LUT.");
      return { path: a.path };
    }],
    versions: ["work with grade versions", function (a) {
      var it = clipsFrom(ctx(), a, true)[0], t = a.remote ? 1 : 0, v = a.version_action || "list";
      if (v === "list") return { versions: arr(it.GetVersionNameList(t)) };
      if (v === "current") return it.GetCurrentVersion();
      var n = need(a, "version_name");
      must(v === "add" ? it.AddVersion(n, t) : v === "load" ? it.LoadVersionByName(n, t) : v === "delete" ? it.DeleteVersionByName(n, t) : it.RenameVersionByName(n, need(a, "new_name"), t), "Resolve didn't " + v + " the version.");
      return { versions: arr(it.GetVersionNameList(t)) };
    }],
    stabilize: ["stabilize clips", function (a) { return each(clipsFrom(ctx(), a, true), function (it) { return it.Stabilize(); }, "Resolve didn't stabilize"); }],
    smart_reframe: ["reframe clips for the timeline shape", function (a) { return each(clipsFrom(ctx(), a, true), function (it) { return it.SmartReframe(); }, "Resolve didn't reframe"); }],
    node_enabled: ["turn a node on or off", function (a) { need(a, "enabled"); var n = a.node_index || 1; return each(clipsFrom(ctx(), a, true), function (it) { return graphOf(it).SetNodeEnabled(n, a.enabled); }, "Resolve didn't change the node on"); }]
  });

  function gallery() { return project().GetGallery(); }
  function albums() {
    var g = gallery();
    return arr(g.GetGalleryStillAlbums()).map(function (x) { return { album: x, name: g.GetAlbumName(x), kind: "stills" }; })
      .concat(arr(attempt(function () { return g.GetGalleryPowerGradeAlbums(); }, [])).map(function (x) { return { album: x, name: g.GetAlbumName(x), kind: "powergrade" }; }));
  }
  function albumOf(a) {
    if (!a.album) return must(gallery().GetCurrentStillAlbum(), "No gallery album is open.");
    return must(albums().filter(function (x) { return x.name === a.album; })[0], "No gallery album called " + a.album + ".").album;
  }
  function stillsOf(a, all) {
    var s = arr(albumOf(a).GetStills());
    if (!a.still_indexes || !a.still_indexes.length) { if (all) return s; throw new Error("Give still_indexes."); }
    return a.still_indexes.map(function (i) { return must(s[i - 1], "The album has " + s.length + " stills, so number " + i + " doesn't exist."); });
  }
  define("resolve_gallery", "Gallery albums and stills. Uses the open album unless album is given.", join(CLIP_REF, {
    album: str("Album name"), still_indexes: list({ type: "integer", minimum: 1 }, "Still numbers in the album, starting at 1"),
    folder: str("export_stills: absolute folder"), prefix: str("export_stills: file name prefix. Default still"),
    format: pick(["dpx", "cin", "tif", "jpg", "png", "ppm", "bmp", "xpm", "drx"], "export_stills: format. Default png"),
    paths: list(STR, "import_stills: absolute file paths"), source: pick(["first", "middle"], "grab_all_stills: frame to use. Default middle"),
    grade_mode: { type: "integer", enum: [0, 1, 2], description: "apply_still: 0 no keyframes, 1 source timecode aligned, 2 start frames aligned" }
  }), {
    list_albums: ["all albums", function () { return { albums: albums().map(function (x) { return { name: x.name, kind: x.kind, stills: arr(x.album.GetStills()).length }; }) }; }],
    current_album: ["the open album", function () { var g = gallery(); return { name: g.GetAlbumName(albumOf({})) }; }],
    set_current_album: ["open an album", function (a) { need(a, "album"); must(gallery().SetCurrentStillAlbum(albumOf(a)), "Resolve didn't open the album."); return { name: a.album }; }],
    grab_still: ["grab a still of the clip under the playhead", function () { must(ctx().tl.GrabStill(), "Resolve didn't grab a still. Open the Color page first."); return { stills: arr(albumOf({}).GetStills()).length }; }],
    grab_all_stills: ["grab a still of every clip", function (a) { return { grabbed: must(arr(ctx().tl.GrabAllStills(a.source === "first" ? 1 : 2)).length, "Resolve didn't grab any stills. Open the Color page first.") }; }],
    list_stills: ["stills in the album", function (a) { var al = albumOf(a); return { stills: arr(al.GetStills()).map(function (s, i) { return { index: i + 1, label: attempt(function () { return al.GetLabel(s); }, "") || "" }; }) }; }],
    export_stills: ["save stills to folder", function (a) {
      var s = stillsOf(a, true), dir = need(a, "folder");
      if (!s.length) throw new Error("The album is empty.");
      fs.mkdirSync(dir, { recursive: true });
      must(albumOf(a).ExportStills(s, dir, a.prefix || "still", a.format || "png"), "Resolve didn't export the stills. Open the Color page with the gallery showing.");
      return { exported: s.length, folder: dir };
    }],
    import_stills: ["load stills from paths", function (a) { must(albumOf(a).ImportStills(need(a, "paths")), "Resolve didn't import the stills."); return { imported: a.paths.length }; }],
    delete_stills: ["delete stills", function (a) { var s = stillsOf(a); must(albumOf(a).DeleteStills(s), "Resolve didn't delete the stills."); return { deleted: s.length }; }],
    apply_still: ["apply a still's grade to clips", function (a) {
      var s = stillsOf(a).slice(0, 1), its = clipsFrom(ctx(), a, true), dir = fs.mkdtempSync(path.join(os.tmpdir(), "upasirasi-still-"));
      try {
        must(albumOf(a).ExportStills(s, dir, "still", "drx"), "Resolve couldn't read the still's grade. Open the Color page with the gallery showing.");
        var drx = must(fs.readdirSync(dir).filter(function (f) { return /\.drx$/i.test(f); })[0], "Resolve didn't write the still's grade.");
        return each(its, function (it) { return graphOf(it).ApplyGradeFromDRX(path.join(dir, drx), a.grade_mode || 0); }, "Resolve didn't apply the still to");
      } finally {
        attempt(function () { fs.readdirSync(dir).forEach(function (f) { fs.unlinkSync(path.join(dir, f)); }); fs.rmdirSync(dir); });
      }
    }]
  });

  function compOf(a) {
    var it = clipsFrom(ctx(), a, true)[0];
    var n = it.GetFusionCompCount();
    if (!n) throw new Error("This clip has no Fusion composition. Use add_comp first.");
    return must(a.comp_name ? it.GetFusionCompByName(a.comp_name) : it.GetFusionCompByIndex(a.comp_index || 1), "Fusion composition not found.");
  }
  function toolInfo(t) {
    var at = attempt(function () { return t.GetAttrs(); }, {}) || {};
    return { name: at.TOOLS_Name || attempt(function () { return t.Name; }, "") || "", type: at.TOOLS_RegID || attempt(function () { return t.ID; }, "") || "" };
  }
  function toolOf(a) {
    var comp = compOf(a), n = need(a, "tool");
    var t = attempt(function () { return comp.FindTool(n); }) || arr(comp.GetToolList(false)).filter(function (x) { return toolInfo(x).name === n; })[0];
    return must(t, "No Fusion tool called " + n + ".");
  }
  define("resolve_fusion", "Fusion compositions on timeline clips, and Text+ captions. Uses the clip under the playhead unless a clip is given.", join(CLIP_REF, {
    comp_name: STR, comp_index: int("Composition number. Default 1", 1), path: str("Absolute .comp path"),
    tool: str("Fusion tool name, such as Template"), tool_type: str("list_tools: only this type, such as TextPlus"),
    input: str("Input id, such as StyledText"), value: { type: ["string", "number", "boolean", "array", "object"], description: "New input value" },
    time: num("Composition frame for the value"), filter: str("get_tool_inputs: only ids or names containing this text"),
    items: list({ type: "object", properties: { text: STR, start: num("Seconds"), end: num("Seconds"), speaker: STR }, required: ["text", "start", "end"], additionalProperties: false }, "place_text_plus: texts with times in seconds"),
    style: str("place_text_plus: caption style id from upasirasi_captions list_styles"), scale: num("place_text_plus: text size in percent. Default 100"),
    y: num("place_text_plus: height in percent from the top"), color: str("place_text_plus: text colour, #RRGGBB"),
    accent: str("place_text_plus: highlight colour, #RRGGBB")
  }), {
    list_comps: ["compositions on the clip", function (a) { var it = clipsFrom(ctx(), a, true)[0]; return { count: it.GetFusionCompCount(), names: arr(it.GetFusionCompNameList()) }; }],
    add_comp: ["add a composition", function (a) { var it = clipsFrom(ctx(), a, true)[0]; must(it.AddFusionComp(), "Resolve didn't add a composition."); return { names: arr(it.GetFusionCompNameList()) }; }],
    delete_comp: ["delete comp_name", function (a) { must(clipsFrom(ctx(), a, true)[0].DeleteFusionCompByName(need(a, "comp_name")), "Resolve didn't delete the composition."); return { deleted: a.comp_name }; }],
    load_comp: ["make comp_name active", function (a) { must(clipsFrom(ctx(), a, true)[0].LoadFusionCompByName(need(a, "comp_name")), "Resolve didn't load the composition."); return { loaded: a.comp_name }; }],
    import_comp: ["load a .comp file from path", function (a) {
      if (!fs.existsSync(need(a, "path"))) throw new Error("File not found: " + a.path);
      var it = clipsFrom(ctx(), a, true)[0];
      must(it.ImportFusionComp(a.path), "Resolve didn't import the composition.");
      return { names: arr(it.GetFusionCompNameList()) };
    }],
    export_comp: ["save a composition to path", function (a) { must(clipsFrom(ctx(), a, true)[0].ExportFusionComp(need(a, "path"), a.comp_index || 1), "Resolve didn't export the composition."); return { path: a.path }; }],
    list_tools: ["tools in a composition", function (a) { var comp = compOf(a); return { tools: arr(a.tool_type ? comp.GetToolList(false, a.tool_type) : comp.GetToolList(false)).map(toolInfo) }; }],
    get_tool_inputs: ["input ids and values of a tool", function (a) {
      var t = toolOf(a), q = (a.filter || "").toLowerCase(), out = [];
      if (a.input) return { input: a.input, value: serialize(a.time == null ? t.GetInput(a.input) : t.GetInput(a.input, a.time)) };
      arr(t.GetInputList()).forEach(function (i) {
        var at = attempt(function () { return i.GetAttrs(); }, {}) || {}, id = at.INPS_ID || attempt(function () { return i.ID; }, "");
        if (!id || (q && (id + " " + (at.INPS_Name || "")).toLowerCase().indexOf(q) < 0)) return;
        out.push({ id: id, name: at.INPS_Name || "", type: at.INPS_DataType || "", value: serialize(attempt(function () { return t.GetInput(id); }, null)) });
      });
      return { total: out.length, inputs: out.slice(0, 300) };
    }],
    set_tool_input: ["set an input of a tool", function (a) {
      var t = toolOf(a); need(a, "input");
      if (a.value === undefined) throw new Error("value is required for this action.");
      if (a.time == null) t.SetInput(a.input, a.value); else t.SetInput(a.input, a.value, a.time);
      return { input: a.input, value: serialize(attempt(function () { return a.time == null ? t.GetInput(a.input) : t.GetInput(a.input, a.time); }, null)) };
    }],
    place_text_plus: ["place items as editable Text+ clips in an Upasirasi caption style", async function (a) {
      need(a, "items");
      return await window.upasirasiMcpPlaceText(a, function () { return targetVideoTrack(ctx(), a.track_index); });
    }]
  });

  function jobs() { return arr(project().GetRenderJobList()); }
  define("resolve_render", "Deliver page: formats, presets, the render queue and rendering.", {
    preset: str("Render preset name"), format: str("File extension from list_formats, such as mp4"), codec: str("Codec name from list_codecs, such as H264"),
    mode: pick(["individual", "single"], "One file per clip, or one file"),
    settings: map("Render settings by Resolve's names, such as TargetDir, CustomName, SelectAllFrames, MarkIn, MarkOut, FormatWidth, FormatHeight, FrameRate, ExportVideo, ExportAudio, ExportSubtitle"),
    job_id: str("Render job id"), job_ids: list(STR, "Render job ids. Leave out to render every job")
  }, {
    list_presets: ["render presets", function () { return { presets: arr(project().GetRenderPresetList()) }; }],
    load_preset: ["use a preset", function (a) { must(project().LoadRenderPreset(need(a, "preset")), "Resolve didn't load the preset."); return { preset: a.preset }; }],
    save_preset: ["save the current settings as a preset", function (a) { must(project().SaveAsNewRenderPreset(need(a, "preset")), "Resolve didn't save the preset. The name may be in use."); return { preset: a.preset }; }],
    delete_preset: ["delete a preset", function (a) { must(project().DeleteRenderPreset(need(a, "preset")), "Resolve didn't delete the preset."); return { deleted: a.preset }; }],
    list_formats: ["file formats, name to extension", function () { return { formats: project().GetRenderFormats() }; }],
    list_codecs: ["codecs for a format, description to name", function (a) { return { format: need(a, "format"), codecs: project().GetRenderCodecs(a.format) }; }],
    get_settings: ["current format, codec and mode. Resolve can't read back the other settings; list_jobs shows them per job", function () {
      var p = project();
      return { formatAndCodec: p.GetCurrentRenderFormatAndCodec(), mode: p.GetCurrentRenderMode() === 1 ? "single" : "individual" };
    }],
    set_settings: ["set format and codec, mode or settings", function (a) {
      var p = project(), done = [];
      if (a.format || a.codec) { must(p.SetCurrentRenderFormatAndCodec(need(a, "format"), need(a, "codec")), "Resolve refused " + a.format + " with " + a.codec + "."); done.push("format", "codec"); }
      if (a.mode) { must(p.SetCurrentRenderMode(a.mode === "single" ? 1 : 0), "Resolve refused the render mode."); done.push("mode"); }
      if (a.settings) { must(p.SetRenderSettings(a.settings), "Resolve refused the render settings."); done = done.concat(Object.keys(a.settings)); }
      if (!done.length) throw new Error("Nothing to change.");
      return { set: done };
    }],
    add_job: ["add the open timeline to the render queue. Set TargetDir with set_settings first", function () { return { jobId: must(project().AddRenderJob(), "Resolve didn't add the job. Set TargetDir with set_settings first.") }; }],
    list_jobs: ["jobs with their state", function () { return { jobs: jobs().map(function (j) { return join(j, { status: attempt(function () { return project().GetRenderJobStatus(j.JobId); }, null) }); }) }; }],
    delete_job: ["remove a job", function (a) { must(project().DeleteRenderJob(need(a, "job_id")), "Resolve didn't remove the job."); return { deleted: a.job_id }; }],
    delete_all_jobs: ["empty the render queue", function () { must(project().DeleteAllRenderJobs(), "Resolve didn't empty the queue."); return { deleted: "all" }; }],
    start: ["render job_ids, or every job, and return at once", function (a) {
      var ids = a.job_ids && a.job_ids.length ? a.job_ids : jobs().map(function (j) { return j.JobId; });
      if (!ids.length) throw new Error("The render queue is empty. Use add_job first.");
      must(project().StartRendering(ids, false), "Resolve didn't start rendering.");
      return { started: ids };
    }],
    stop: ["stop rendering", function () { project().StopRendering(); return { rendering: !!project().IsRenderingInProgress() }; }],
    status: ["state of a job", function (a) { return project().GetRenderJobStatus(need(a, "job_id")); }],
    is_rendering: ["whether Resolve is rendering", function () { return { rendering: !!project().IsRenderingInProgress() }; }]
  });

  var handles = {}, handleOrder = [], handleNext = 1;
  function keep(o) {
    var ref = "h" + handleNext++;
    handles[ref] = o;
    handleOrder.push(ref);
    if (handleOrder.length > 500) delete handles[handleOrder.shift()];
    return ref;
  }
  function memberNames(o) {
    var out = [];
    try { for (var k in o) if (typeof o[k] === "function") out.push(k); } catch (e) {}
    if (!out.length) attempt(function () {
      for (var p = o; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
        Object.getOwnPropertyNames(p).forEach(function (k) { if (/^[A-Z]/.test(k) && out.indexOf(k) < 0) out.push(k); });
      }
    });
    return out;
  }
  function serialize(v, depth) {
    depth = depth || 0;
    if (v === undefined || v === null) return null;
    if (typeof v === "function") return "[function]";
    if (typeof v === "bigint") return String(v);
    if (typeof v !== "object") return v;
    if (depth > 8) return "[nested too deep]";
    if (v instanceof Array) return v.map(function (x) { return serialize(x, depth + 1); });
    var keys = attempt(function () { return Object.keys(v); }, []);
    var methods = memberNames(v);
    if (methods.length || !keys.length) {
      var o = { $ref: keep(v) }, n = nameOf(v), id = idOf(v);
      if (n) o.name = n;
      if (id) o.id = id;
      if (methods.length && depth < 2) o.methods = methods.slice(0, 200);
      return o;
    }
    var m = {};
    keys.forEach(function (k) { m[k] = serialize(attempt(function () { return v[k]; }, null), depth + 1); });
    return m;
  }
  var ROOTS = {
    resolve: root, projectManager: manager, project: project, mediaStorage: storage, mediaPool: pool,
    currentFolder: function () { return pool().GetCurrentFolder(); },
    timeline: function () { return ctx().tl; },
    gallery: gallery,
    fusion: function () { return root().Fusion(); },
    currentVideoItem: function () { return must(ctx().tl.GetCurrentVideoItem(), "There is no video clip under the playhead."); },
    currentAudioItem: function () {
      var c = ctx(), at = U.startFrame(c) + playheadFrame(c), hit = null;
      eachItem(c, ["audio"], function (it) { if (!hit && it.GetStart() <= at && it.GetEnd() > at) hit = it; });
      return must(hit, "There is no audio clip under the playhead.");
    }
  };
  function rootObject(name) {
    if (Object.prototype.hasOwnProperty.call(ROOTS, name)) return must(ROOTS[name](), "Resolve has no " + name + " right now.");
    if (Object.prototype.hasOwnProperty.call(handles, name)) return handles[name];
    throw new Error("Unknown root " + name + ". Use one of " + Object.keys(ROOTS).join(", ") + ", or a $ref from an earlier result.");
  }
  function argument(v) {
    if (!v || typeof v !== "object") return v;
    if (v instanceof Array) return v.map(argument);
    var k = Object.keys(v);
    if (k.length === 1) {
      if (k[0] === "$ref" || k[0] === "$root") return rootObject(v[k[0]]);
      if (k[0] === "$const") return constant(v.$const);
      if (k[0] === "$clip") return clipsFrom(ctx(), { clip_ids: [v.$clip] })[0];
      if (k[0] === "$media") return mediaFrom({ media_ids: [v.$media] })[0];
    }
    var o = {};
    k.forEach(function (x) { o[x] = argument(v[x]); });
    return o;
  }
  var STEP = { type: "object", properties: { method: STR, args: { type: "array", items: {} } }, required: ["method"], additionalProperties: false };
  S.registerTool({
    name: "resolve_call",
    description: "Calls any Resolve scripting API method, or a chain of them, for work the other tools don't cover. Starts at root and calls each step on the result of the one before. " +
      "A number as method picks that item from a list result, starting at 0. Objects come back as {$ref}, which can be used later as root or inside args. " +
      "Args also take {$root: name}, {$const: \"EXPORT_AAF\"}, {$clip: clip id} and {$media: media id}. Frames here are Resolve's own, so timeline positions include the start timecode.",
    inputSchema: {
      type: "object",
      properties: {
        root: str("Start object: " + Object.keys(ROOTS).join(", ") + ", or a $ref. Default resolve"),
        method: str("Method for a single call"), args: { type: "array", items: {}, description: "Arguments for the single call" },
        steps: list(STEP, "Chain of calls")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
    run: async function (a) {
      var steps = a.steps && a.steps.length ? a.steps : a.method ? [{ method: a.method, args: a.args }] : [];
      var o = rootObject(a.root || "resolve");
      if (!steps.length) return { result: serialize(o) };
      for (var i = 0; i < steps.length; i++) {
        var st = steps[i], at = "Step " + (i + 1) + " (" + st.method + ")";
        if (o === null || o === undefined || typeof o !== "object") throw new Error(at + ": the step before returned " + JSON.stringify(o === undefined ? null : o) + ", so there is nothing to call.");
        if (/^\d+$/.test(st.method)) { o = arr(o)[+st.method]; continue; }
        if (!/^[A-Z]\w*$/.test(st.method)) throw new Error(at + ": method names start with a capital letter.");
        if (!has(o, st.method)) throw new Error(at + ": no such method. Available: " + memberNames(o).join(", "));
        try { o = await o[st.method].apply(o, argument(st.args || [])); }
        catch (e) { throw new Error(at + ": " + (e && e.message || e)); }
      }
      return { result: serialize(o) };
    }
  });

  S.registerResource({ uri: "resolve://state", name: "Resolve state", description: "Open project, timeline, page, playhead and tracks", read: function () {
    var s = statusSnapshot();
    if (s.timeline) s.timeline.trackList = trackList(ctx());
    return s;
  } });
  S.registerResource({ uri: "resolve://timeline/clips", name: "Timeline clips", description: "Every track and clip on the open timeline", read: function () {
    var c = ctx();
    return { timeline: describeTimeline(c.tl), tracks: trackList(c), clips: clipDump(c, TRACK_TYPES).map(function (f) { return f(); }) };
  } });
})();
