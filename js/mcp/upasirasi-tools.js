(function () {
  "use strict";
  if (!window.HOST || !window.HOST.isResolve || !window.UpasirasiMcpServer) return;

  var fs = cep_node.require("fs");
  var os = cep_node.require("os");
  var path = cep_node.require("path");
  var S = window.UpasirasiMcpServer;

  var STR = { type: "string" }, NUM = { type: "number" }, BOOL = { type: "boolean" };
  function str(d) { return { type: "string", description: d }; }
  function num(d, lo, hi) { var o = { type: "number", description: d }; if (lo != null) o.minimum = lo; if (hi != null) o.maximum = hi; return o; }
  function int(d, lo, hi) { var o = num(d, lo, hi); o.type = "integer"; return o; }
  function bool(d) { return { type: "boolean", description: d }; }
  function pick(v, d) { return { type: "string", enum: v, description: d }; }
  function need(a, k) { if (a[k] === undefined || a[k] === null || a[k] === "") throw new Error(k + " is required for this action."); return a[k]; }
  function needLines() { if (!currentSegments.length) throw new Error("There is no transcript yet. Use upasirasi_transcribe, or upasirasi_segments import_srt or set_all."); }
  function define(name, description, props, actions, hints) {
    var names = Object.keys(actions), all = { action: { type: "string", enum: names, description: "What to do" } };
    Object.keys(props).forEach(function (k) { all[k] = props[k]; });
    S.registerTool({
      name: name,
      description: description + " Actions: " + names.map(function (n) { return n + " (" + actions[n][0] + ")"; }).join(", ") + ".",
      inputSchema: { type: "object", properties: all, required: ["action"], additionalProperties: false },
      annotations: hints || { readOnlyHint: false, destructiveHint: false },
      run: function (a) { return actions[a.action][1](a); }
    });
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function shown(id) { var e = $(id); return !!e && e.style.display !== "none" && e.style.display !== ""; }
  function round(n) { return Math.round(n * 1000) / 1000; }

  function plainText(s) { return String(s.uniText != null ? s.uniText : s.text || ""); }
  function describeLine(s, i, words) {
    var o = { index: i + 1, start: round(s.start), end: round(s.end), text: plainText(s) };
    if (s.speaker) o.speaker = s.speaker;
    if (s.isFM) o.fmText = s.text;
    if (s.hook) o.hook = true;
    if (s.hookStyle) o.hookStyle = s.hookStyle;
    if (s.hookText) o.hookText = s.hookText;
    if (s.hc) o.hopecore = { mode: s.hc.mode, broll: !!s.hc.broll, by: s.hc.by || "", keep: !!s.hc.cut, zoom: !!s.hc.zoom };
    if (words) {
      if (s.words) o.words = s.words.map(function (w, k) { return { index: k + 1, text: w.text, start: round(w.start), end: round(w.end) }; });
      if (s.hc && s.hc.words) o.hopecore.words = s.hc.words;
    }
    return o;
  }
  function describeAll(words) { return currentSegments.map(function (s, i) { return describeLine(s, i, words); }); }

  function commitLines() {
    rvSort();
    rvRender();
    rvCommit();
    try { hcRenderLines(); } catch (e) {}
    try { updateReviewEmpty(); updateStatusBar(); } catch (e) {}
  }
  function lineAt(i) {
    needLines();
    var s = currentSegments[i - 1];
    if (!s) throw new Error("There are " + currentSegments.length + " lines, so line " + i + " doesn't exist.");
    return s;
  }
  function setText(s, text) {
    text = String(text).replace(/\s+/g, " ").trim();
    if (!text) throw new Error("text is empty. Use delete to remove a line.");
    if (s.isFM) { s.uniText = text; s.text = unicodeToFM(text); }
    else { s.text = text; if (s.uniText != null) s.uniText = text; }
    var parts = s.text.split(/\s+/).filter(Boolean);
    if (s.words && s.words.length === parts.length) s.words.forEach(function (w, k) { w.text = parts[k]; });
    else { delete s.words; ensureWords(s); }
  }
  function checkTimes(start, end, where) {
    if (start < 0) throw new Error(where + ": start can't be negative.");
    if (end - start < 0.1) throw new Error(where + ": end must be at least 0.1 seconds after start.");
  }
  function checkHook(p) {
    if (p.hook_style && !csHookById(p.hook_style)) throw new Error("Unknown hook_style " + p.hook_style + ". Use one of: " + shStyleIds().join(", ") + ".");
  }
  function applyFields(s, p) {
    checkHook(p);
    if (p.speaker != null) s.speaker = p.speaker;
    if (p.hook != null) { s.hook = p.hook; delete s.hookBy; if (!p.hook) { delete s.hookStyle; delete s.hookText; } }
    if (p.hook_style != null) { if (p.hook_style) s.hookStyle = p.hook_style; else delete s.hookStyle; }
    if (p.hook_text != null) { if (p.hook_text) s.hookText = p.hook_text; else delete s.hookText; }
  }
  function changeLine(s, p) {
    var a = p.start != null ? p.start : s.start, b = p.end != null ? p.end : s.end;
    if (p.start != null || p.end != null) { checkTimes(a, b, "Line " + p.index); rescaleWordsToSpan(s, a, b); }
    if (p.text != null) setText(s, p.text);
    applyFields(s, p);
    if (p.hopecore) hcUpdateLine(currentSegments.indexOf(s), p.hopecore);
  }
  function atomically(fn) {
    var before = currentSegments.map(copyFull);
    try { return fn(); } catch (e) { currentSegments = before; rvRender(); throw e; }
  }
  function copyFull(s) { return JSON.parse(JSON.stringify(s)); }

  function loadTranscript(segs, langCode) {
    var had = currentSegments.length > 0;
    var si = segs.some(function (s) { return /[\u0D80-\u0DFF]/.test(s.text); });
    var code = langCode || (si ? "si" : "en");
    var known = subtitleLangByCode(code);
    if (known.code !== code) throw new Error("Unknown language code " + code + ".");
    segs.sort(function (x, y) { return x.start - y.start; });
    segs.forEach(function (s, i) { s.id = i + 1; });
    sourceLang = { code: code, name: known.name };
    sourceSegments = segs.map(copySegment);
    currentSegments = segs;
    currentSubtitleLang = code;
    currentSegments.forEach(ensureWords);
    if (!had) { try { clearAutosave(extensionRoot); } catch (e) {} }
    $("revertAllUniBtn").style.display = "none";
    $("convAllHint").textContent = "";
    $("translateHint").textContent = "";
    rv.sel = 0;
    renderSegmentPreview(segs, had);
    $("previewSection").style.display = "";
    _genStage = "results";
    try { updateStepper(); updateReviewEmpty(); updatePlaceSummary(); updateStatusBar(); } catch (e) {}
    try { updateAnimWordSplitUI(); refreshHookInfo(); hcRenderLines(); } catch (e) {}
    return { lines: segs.length, language: sourceLang.name, durationSec: round(segs.reduce(function (m, s) { return Math.max(m, s.end); }, 0)) };
  }

  S.registerTool({
    name: "upasirasi_state",
    description: "What the Upasirasi panel has loaded: open page, transcript size and language, engine, caption style, hooks, Hopecore settings and which API keys are set. Keys are never returned.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: function () {
      return {
        page: _currentPage, lines: currentSegments.length, language: currentSubtitleLang,
        durationSec: round(currentSegments.reduce(function (m, s) { return Math.max(m, s.end); }, 0)),
        speakers: speakerList(currentSegments), hooks: currentSegments.filter(function (s) { return s.hook; }).length,
        fmAbhaya: currentSegments.some(function (s) { return s.isFM; }),
        engine: currentEngine, audioSource: currentAudioSource,
        ready: { gemini: !!loadApiKey(), elevenlabs: elevenKeyReady(), offline: !!localAiReady() },
        captions: { style: _capTplId, scale: _capOpts.scale || 100, wordByWord: _capWordByWord, textPlus: _capAsText },
        hookStyle: _hook.tpl, hopecore: hcGetConfig(), placing: !!_animRun
      };
    }
  });

  var LINE = {
    text: STR, start: num("Seconds from the start of the timeline", 0), end: num("Seconds", 0), speaker: str("Voice id such as S1"),
    hook: BOOL, hook_style: str("Hook style id from upasirasi_captions list_styles"), hook_text: str("Shorter text for the hook. *word* marks the keyword")
  };
  var HC_LINE = {
    type: "object",
    description: "Hopecore styling",
    properties: {
      mode: pick(["normal", "black", "arc"], "Line layout"), broll: BOOL, keep: bool("Keep this line in the short video. Neighbouring kept lines play as one scene"), zoom: bool("Zoom in on this line in the short video"),
      words: {
        type: "array",
        items: {
          type: "object",
          properties: { index: int("Word number, starting at 1", 1), color: STR, big: BOOL, italic: BOOL, underline: BOOL, tilt: BOOL },
          required: ["index"], additionalProperties: false
        }
      }
    },
    additionalProperties: false
  };
  function lineProps(extra) { var o = {}; Object.keys(LINE).forEach(function (k) { o[k] = LINE[k]; }); Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; }); return o; }

  define("upasirasi_segments", "The transcript lines in the Upasirasi panel. Times are seconds from the start of the timeline. Changes can be undone in the panel's Review page.", {
    lines: { type: "array", description: "set_all and add: new lines", items: { type: "object", properties: lineProps(), required: ["text", "start", "end"], additionalProperties: false } },
    updates: { type: "array", description: "update: changes by line index", items: { type: "object", properties: lineProps({ index: int("Line number, starting at 1", 1), hopecore: HC_LINE }), required: ["index"], additionalProperties: false } },
    indexes: { type: "array", items: { type: "integer", minimum: 1 }, description: "delete: line numbers" },
    from: int("list: first line. Default 1", 1), limit: int("list: most lines. Default 500", 1), include_words: bool("list: add word timings"),
    path: str("Absolute path of the .srt file"), language: str("set_all and import_srt: language code such as si or en. Found from the text if left out"),
    convert: pick(["to_fm", "to_unicode"], "convert_fm: direction. Default to_fm"), history_id: str("open_history: id from list_history")
  }, {
    list: ["read lines", function (a) {
      var from = (a.from || 1) - 1, all = describeAll(a.include_words);
      return { total: all.length, language: currentSubtitleLang, lines: all.slice(from, from + (a.limit || 500)) };
    }],
    set_all: ["replace the whole transcript with lines", function (a) {
      var src = need(a, "lines");
      if (!src.length) throw new Error("lines is empty.");
      var segs = src.map(function (l, i) {
        checkTimes(l.start, l.end, "Line " + (i + 1));
        var s = { start: l.start, end: l.end, text: String(l.text).replace(/\s+/g, " ").trim(), isFM: false };
        if (!s.text) throw new Error("Line " + (i + 1) + " has no text.");
        applyFields(s, l);
        return s;
      }).sort(function (x, y) { return x.start - y.start; });
      return loadTranscript(segs, a.language);
    }],
    update: ["change lines", function (a) {
      var ups = need(a, "updates");
      return atomically(function () {
        var refs = ups.map(function (u) { return lineAt(u.index); });
        ups.forEach(function (u, i) { changeLine(refs[i], u); });
        commitLines();
        return { updated: refs.map(function (s) { return describeLine(s, currentSegments.indexOf(s)); }) };
      });
    }],
    add: ["insert lines by time", function (a) {
      var src = need(a, "lines");
      if (!currentSegments.length) return loadTranscript(src.map(function (l, i) {
        checkTimes(l.start, l.end, "Line " + (i + 1));
        var s = { start: l.start, end: l.end, text: String(l.text).trim(), isFM: false };
        applyFields(s, l);
        return s;
      }), a.language);
      var fm = currentSegments.every(function (s) { return s.isFM; });
      return atomically(function () {
        var made = src.map(function (l, i) {
          checkTimes(l.start, l.end, "Line " + (i + 1));
          var s = { id: 0, start: l.start, end: l.end, text: "", isFM: fm };
          setText(s, l.text);
          applyFields(s, l);
          return s;
        });
        currentSegments = currentSegments.concat(made);
        commitLines();
        return { added: made.map(function (s) { return describeLine(s, currentSegments.indexOf(s)); }) };
      });
    }],
    "delete": ["remove lines", function (a) {
      var gone = need(a, "indexes").map(lineAt);
      currentSegments = currentSegments.filter(function (s) { return gone.indexOf(s) < 0; });
      rv.sel = Math.min(rv.sel, currentSegments.length - 1);
      commitLines();
      return { deleted: gone.length, lines: currentSegments.length };
    }],
    import_srt: ["load an .srt or .vtt from path", function (a) {
      var file = need(a, "path");
      if (!fs.existsSync(file)) throw new Error("File not found: " + file);
      var parsed = parseSrt(_srtReadText(file));
      if (!parsed.length) throw new Error("No subtitles found in " + file + ".");
      return loadTranscript(sanitizeSegments(parsed).segments.map(function (s) { return { start: s.start, end: s.end, text: s.text }; }), a.language);
    }],
    export_srt: ["save the transcript as .srt, to path or the desktop", function (a) {
      needLines();
      var file = a.path || path.join(os.homedir(), "Desktop", srtFileName());
      if (!path.isAbsolute(file)) throw new Error("path must be absolute.");
      if (!/\.srt$/i.test(file)) file += ".srt";
      fs.mkdirSync(path.dirname(file), { recursive: true });
      return { path: file, cues: writeSrt(file).count };
    }],
    convert_fm: ["switch Sinhala lines between Unicode and FM Abhaya", function (a) {
      needLines();
      if (a.convert === "to_unicode") handleRevertAllUni();
      else {
        if (currentSubtitleLang !== "si") throw new Error("FM Abhaya only works with Sinhala lines.");
        handleConvertAllFm();
      }
      try { hcRenderLines(); } catch (e) {}
      return { lines: currentSegments.length, fmAbhaya: currentSegments.some(function (s) { return s.isFM; }) };
    }],
    list_history: ["saved transcripts for this timeline", async function () {
      await histRefreshKey();
      return { transcripts: histList() };
    }],
    open_history: ["load a saved transcript", function (a) {
      var id = need(a, "history_id");
      if (!histList().some(function (e) { return e.id === id; })) throw new Error("No saved transcript with id " + id + ". Use list_history first.");
      histOpen(id);
      try { hcRenderLines(); updateStepper(); updateReviewEmpty(); } catch (e) {}
      return { lines: currentSegments.length };
    }]
  }, { readOnlyHint: false, destructiveHint: true });

  S.registerTool({
    name: "upasirasi_transcribe",
    description: "Transcribes the timeline's audio into the panel, the same as its Transcribe button, and waits for the result. Replaces the lines in the panel. Settings left out keep the panel's current choice. Long timelines take minutes.",
    inputSchema: {
      type: "object",
      properties: {
        engine: pick(["gemini", "local", "elevenlabs"], "gemini, local (free offline) or elevenlabs"),
        source: pick(["timeline", "track", "selection", "range"], "Which audio to use"),
        track_index: int("Audio track for source track, starting at 1", 1),
        start: num("Seconds, for source range", 0), end: num("Seconds, for source range", 0),
        spoken_language: str("Language code such as si, or auto"), subtitle_language: str("Language code to translate into, or same")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    run: async function (a) {
      if ($("generateBtn").disabled) throw new Error("A transcription is already running.");
      var src = $("sourceLangSelect"), tgt = $("targetLangSelect");
      var keep = { engine: currentEngine, source: currentAudioSource, a: audioInPoint, b: audioOutPoint, src: src.value, tgt: tgt.value };
      var setLang = function (sel, code, what) {
        if (!Array.prototype.some.call(sel.options, function (o) { return o.value === code; })) throw new Error("Unknown " + what + ": " + code + ".");
        sel.value = code;
      };
      try {
        if (a.spoken_language) setLang(src, a.spoken_language, "spoken_language");
        if (a.subtitle_language) setLang(tgt, a.subtitle_language === "same" ? TARGET_SAME.code : a.subtitle_language, "subtitle_language");
        if (a.engine) currentEngine = a.engine;
        if (a.source === "timeline") currentAudioSource = "-1";
        if (a.source === "track") currentAudioSource = String(need(a, "track_index") - 1);
        if (a.source === "selection") currentAudioSource = "selection";
        if (a.source === "range") { audioInPoint = need(a, "start"); audioOutPoint = need(a, "end"); currentAudioSource = "inout"; }
        $("errorBanner").style.display = "none";
        $("successBanner").style.display = "none";
        await handleGenerate();
        for (var i = 0; i < 40 && !shown("errorBanner") && !shown("successBanner"); i++) await wait(50);
        if (shown("errorBanner")) throw new Error($("errorMsg").textContent);
        if (!shown("successBanner")) throw new Error("Transcription ended without a result. Check the panel.");
        return { lines: currentSegments.length, language: currentSubtitleLang, speakers: speakerList(currentSegments), message: $("successMsg").textContent };
      } finally {
        currentEngine = keep.engine; currentAudioSource = keep.source; audioInPoint = keep.a; audioOutPoint = keep.b;
        src.value = keep.src; tgt.value = keep.tgt;
      }
    }
  });

  function capValues(a) {
    var o = {};
    if (a.scale != null) o.scale = a.scale;
    if (a.y != null) o.y = a.y;
    ["color", "accent"].forEach(function (k) {
      if (!a[k]) return;
      if (!/^#[0-9a-f]{6}$/i.test(a[k])) throw new Error(k + " must look like #FFD21F.");
      o[k] = a[k];
    });
    return o;
  }
  function styleFor(id) {
    if (!csTemplateById(id)) throw new Error("Unknown style " + id + ". Use upasirasi_captions list_styles.");
    return id;
  }
  async function withCaptionSettings(a, fn) {
    var tog = $("animWordSplitToggle"), wpc = $("animWordsPerClip");
    var keep = { id: _capTplId, opts: _capOpts, mix: _capMixOn, wbw: _capWordByWord, text: _capAsText, tog: tog.checked, wpc: wpc.value, picked: _trackUserPicked, track: _pickedTrack(), voices: _voiceTracks };
    var values = capValues(a);
    if (a.style) styleFor(a.style);
    try {
      _capOpts = Object.assign({}, _capOpts, values);
      if (a.style) { _capTplId = a.style; _capMixOn = false; }
      if (a.word_by_word != null) _capWordByWord = a.word_by_word;
      if (a.words_per_clip != null) { tog.checked = a.words_per_clip > 0; if (a.words_per_clip > 0) wpc.value = String(a.words_per_clip); }
      return await fn();
    } finally {
      _capTplId = keep.id; _capOpts = keep.opts; _capMixOn = keep.mix; _capWordByWord = keep.wbw; _capAsText = keep.text;
      tog.checked = keep.tog; wpc.value = keep.wpc;
      _voiceTracks = keep.voices; _trackUserPicked = keep.picked;
      _setTrack(keep.track);
    }
  }

  define("upasirasi_captions", "Draws the panel's transcript as styled captions and places them on the timeline.", {
    mode: pick(["image", "text_plus", "plain"], "image: styled PNG clips. text_plus: editable Text+ clips. plain: simple white subtitles. Default image"),
    style: str("Caption style id from list_styles. Default is the panel's current style"),
    scale: num("Text size in percent. Default 100", 30, 300), y: num("Height in percent from the top", 0, 100),
    color: str("Text colour, #RRGGBB"), accent: str("Highlight colour, #RRGGBB"),
    word_by_word: bool("Show words as they are spoken"), words_per_clip: int("Words shown at once. 0 keeps whole lines", 0, 20),
    track_index: int("Video track to place on, starting at 1. Leave out for a new track", 1)
  }, {
    list_styles: ["caption and hook styles", function () {
      var f = function (t) { return { id: t.id, name: t.name, note: t.note }; };
      return { current: _capTplId, captions: CAPTION_TEMPLATES.map(f), hooks: HOOK_TEMPLATES.map(f) };
    }],
    place: ["place captions for every line. Lines marked as hooks use their hook style", async function (a) {
      needLines();
      if (_animRun) throw new Error("The panel is already placing captions.");
      await refreshVideoTracks(false);
      if (a.track_index && a.track_index > _videoTracks.length) throw new Error("There is no video track " + a.track_index + ". Leave track_index out for a new track.");
      return withCaptionSettings(a, async function () {
        var tr = a.track_index ? a.track_index - 1 : -1;
        _voiceTracks = {};
        if (tr >= 0) csSpeakerOrder(currentSegments).forEach(function (v) { _voiceTracks[v] = tr; });
        _trackUserPicked = tr >= 0;
        _setTrack(tr);
        _capAsText = a.mode === "text_plus";
        ["animErrorBanner", "animSuccessBanner", "animStopBanner"].forEach(function (id) { $(id).style.display = "none"; });
        await handleAddStyledCaptions({ plain: a.mode === "plain" });
        if (shown("animErrorBanner")) throw new Error($("animErrorMsg").textContent);
        if (shown("animStopBanner")) throw new Error($("animStopMsg").textContent);
        if (!shown("animSuccessBanner")) throw new Error("Placing ended without a result. Check the panel.");
        return { message: $("animSuccessMsg").textContent };
      });
    }],
    srt_to_media_pool: ["put the transcript in the Media Pool as a subtitle file", async function () {
      needLines();
      var file = path.join(os.tmpdir(), srtFileName()), built = writeSrt(file);
      var r = await callJsx("ppCreateCaptionTrack('" + esc(file) + "','" + esc(path.basename(file)) + "')");
      if (!r.ok) throw new Error(r.error || "Couldn't add the subtitle file to the Media Pool.");
      return { cues: built.count, name: path.basename(file), note: "Resolve's scripting can't place subtitle files. Drag it to the start of the subtitle track." };
    }]
  });

  window.upasirasiMcpPlaceText = async function (a, newTrack) {
    var info = await callJsx("ppGetFrameInfo()");
    if (!info.ok) throw new Error(info.error || "Open a timeline first.");
    var segs = a.items.map(function (x, i) {
      checkTimes(x.start, x.end, "Item " + (i + 1));
      if (!x.text.trim()) throw new Error("Item " + (i + 1) + " has no text.");
      return { start: x.start, end: x.end, text: x.text, speaker: x.speaker || "" };
    });
    var ready = await callJsx("ppTextTemplateReady()");
    if (!ready.ok) throw new Error(ready.error || "Couldn't find the Text+ template.");
    if (!_fontFamilies.length) {
      _fontFamilies = await new Promise(function (res) { listInstalledFonts(false, function (err, r) { res(!err && r && r.families || []); }); });
    }
    var tpl = Object.assign({}, csTemplateById(styleFor(a.style || _capTplId))), v = capValues(a), fo = _capFontOpt();
    tpl.chunk = 0;
    if (v.y != null) tpl.y = v.y / 100;
    var items = csTextJob(Object.assign({}, fo, {
      segments: segs, tpl: tpl, W: info.w, H: info.h, colors: { color: v.color || "", accent: v.accent || "" }, scale: (v.scale || 100) / 100,
      speakerOrder: csSpeakerOrder(segs), fps: info.fps > 0 ? info.fps : 30, wordReveal: false, motionFor: null, families: _fontFamilies
    }));
    if (!items.length) throw new Error("There is nothing to place.");
    items.sort(function (x, y) { return x.start - y.start; });
    var lanes = [], ends = [];
    items.forEach(function (it) {
      var l = 0;
      while (l < ends.length && ends[l] > it.start + 1e-4) l++;
      ends[l] = it.end;
      (lanes[l] || (lanes[l] = [])).push({ start: it.start, end: it.end, spec: it.spec, motion: null });
    });
    if (a.track_index) {
      if (lanes.length > 1) throw new Error("Some items overlap, so they can't share one track. Leave track_index out.");
      var busy = await callJsx("ppCaptionTrackBusy(" + (a.track_index - 1) + "," + items[0].start + "," + ends[0] + ")");
      if (!busy.ok) throw new Error(busy.error);
      if (busy.busy > 0) throw new Error("Video track " + a.track_index + " already has clips there. Leave track_index out for a new track.");
    }
    var out = { placed: 0, tracks: [], failed: [] }, prefix = "SS_" + Date.now().toString(36);
    for (var l = 0; l < lanes.length; l++) {
      var tr = newTrack();
      out.tracks.push(tr + 1);
      for (var i = 0; i < lanes[l].length; i += 20) {
        var r = await callJsx("ppTextPlace('" + esc(JSON.stringify({ vTrack: tr, prefix: prefix + "_" + l, items: lanes[l].slice(i, i + 20) })) + "')");
        if (!r.ok && !r.placed) throw new Error(r.error || r.failed && r.failed[0] || "Couldn't place the text.");
        out.placed += r.placed || 0;
        out.failed = out.failed.concat(r.failed || []);
      }
    }
    return out;
  };

  define("upasirasi_smart_hooks", "Finds the lines most likely to stop a viewer scrolling and marks them as hooks.", {
    engine: pick(["auto", "gemini", "offline"], "auto uses Gemini if a key is set, else offline rules. Default auto"),
    min_gap: num("Seconds between hooks. Default is the panel's setting", 0), mix_styles: bool("Give hooks different styles. Default true"),
    allow_trim: bool("Let Gemini shorten the hook text. Default true")
  }, {
    find: ["pick and mark hook lines. Replaces earlier automatic picks and keeps hooks marked by hand", async function (a) {
      needLines();
      if ($("shFindBtn").disabled) throw new Error("The panel is already looking for hooks.");
      var segs = currentSegments, before = JSON.stringify(segs.map(plainText)), engine = a.engine || "auto", key = engine === "offline" ? "" : loadApiKey(), by = "offline rules", picks = null;
      if (engine === "gemini" && !key) throw new Error("Add a Gemini API key in the panel's Settings first.");
      var o = { gap: a.min_gap != null ? a.min_gap : +$("shGap").value, mix: a.mix_styles !== false, trim: a.allow_trim !== false };
      if (key) {
        try {
          picks = await new Promise(function (res, rej) { shGemini(key, $("modelSelect").value, segs, o.trim, res, rej); });
          by = "Gemini";
        } catch (e) {
          if (engine === "gemini") throw e;
          by = "offline rules (Gemini failed: " + (e && e.message || e) + ")";
        }
        if (JSON.stringify(currentSegments.map(plainText)) !== before) throw new Error("The transcript changed while Gemini was working. Try again.");
      }
      var n = shApply(currentSegments, picks || shOffline(currentSegments), o);
      commitLines();
      refreshHookInfo(); renderHookGallery();
      $("shStatus").textContent = n ? "Marked " + n + " hook" + (n === 1 ? "" : "s") + " with " + by + ". Check them in Review." : "No strong hook lines found.";
      return { marked: n, by: by, hooks: describeAll().filter(function (l) { return l.hook; }) };
    }],
    clear: ["remove automatic hooks", function () {
      currentSegments.forEach(function (s) { if (s.hookBy === "ai") { s.hook = false; delete s.hookBy; delete s.hookStyle; delete s.hookText; } });
      commitLines();
      refreshHookInfo(); renderHookGallery();
      return { hooks: describeAll().filter(function (l) { return l.hook; }) };
    }]
  });

  define("upasirasi_hopecore", "Hopecore video builder: big styled words, black beats, arched lines and B-roll.", {
    config: {
      type: "object", description: "set_config: settings to change",
      properties: {
        frameOn: BOOL, cardWidth: NUM, cardAspect: NUM, cardRadius: NUM, watermark: STR, wmOpacity: NUM, additive: BOOL,
        wordsPerGroup: { type: "integer" }, fontId: STR, textScale: NUM, textLayers: bool("Place captions as editable Text+ clips instead of images"), brollOn: BOOL, brollDir: str("Folder with B-roll videos"), brollLead: NUM,
        outroOn: bool("Play the closing lines of a short video over B-roll"),
        length: { type: "integer", enum: [0, -1, 15, 30], description: "0 keeps the full length, -1 lets the AI choose the length, 15 and 30 are rough targets. Changing it clears the kept lines" }
      },
      additionalProperties: false
    },
    engine: pick(["auto", "gemini", "offline"], "auto_direct and pick_lines: auto uses Gemini if a key is set. Default auto"),
    replace_edited: bool("auto_direct: also redo lines edited by hand"),
    index: int("update_line: line number, starting at 1", 1), line: HC_LINE
  }, {
    get_config: ["current settings, B-roll clip count and fonts", function () { return hcGetConfig(); }],
    set_config: ["change settings", function (a) { return hcSetConfig(need(a, "config")); }],
    auto_direct: ["choose layouts, big words and B-roll for the lines", async function (a) {
      needLines();
      var r = await hcRunDirector(a.engine || "auto", a.replace_edited === true);
      if (!r.ok) throw new Error(r.error);
      return r;
    }],
    update_line: ["style one line by hand", function (a) {
      lineAt(need(a, "index"));
      atomically(function () { hcUpdateLine(a.index - 1, need(a, "line")); });
      commitLines();
      return describeLine(currentSegments[a.index - 1], a.index - 1, true);
    }],
    pick_lines: ["plan a short video: whole funny exchanges, zooms and the ending. Needs length -1, 15 or 30", async function (a) {
      needLines();
      var r = await hcPickLines(a.engine || "auto");
      if (!r.ok) throw new Error(r.error);
      return r;
    }],
    build_timeline: ["render everything onto new tracks. With length -1, 15 or 30 it makes a new short timeline from the kept lines, planning the cut first if needed", async function () {
      needLines();
      var r = await hcBuildTimeline();
      if (!r.ok) throw new Error(r.error);
      return r;
    }]
  });

  define("upasirasi_tts", "Text to speech with Gemini. Needs a Gemini API key in the panel.", {
    text: str("Text to speak"), voice: str("Voice name. Default Kore"), path: str("Absolute .wav path. Default is a new file on the desktop"),
    place: bool("Put the speech on the timeline. Default true"), track_index: int("Audio track, starting at 1. Default 1", 1),
    seconds: num("Position in seconds. Default is the playhead", 0)
  }, {
    list_voices: ["voice names", function () { return { voices: TTS_VOICES }; }],
    speak: ["make speech from text", async function (a) {
      var text = need(a, "text"), voice = a.voice || "Kore", key = loadApiKey();
      if (!key) throw new Error("Add a Gemini API key in the panel's Settings first.");
      if (TTS_VOICES.indexOf(voice) < 0) throw new Error("Unknown voice. Use one of: " + TTS_VOICES.join(", ") + ".");
      var file = a.path || path.join(os.homedir(), "Desktop", "upasirasi_tts_" + Date.now() + ".wav");
      if (!path.isAbsolute(file)) throw new Error("path must be absolute.");
      if (!/\.wav$/i.test(file)) file += ".wav";
      fs.mkdirSync(path.dirname(file), { recursive: true });
      var made = await new Promise(function (res, rej) {
        generateSpeech({ apiKey: key, text: text, voice: voice, exactModel: ttsModelMode === "manual" ? selectedTtsModel : null, outPath: file }, res, rej);
      });
      var out = { path: file, voice: voice, model: made.model };
      if (a.place === false) return out;
      var r = await callJsx("ppAddAudioToTimeline('" + esc(file) + "'," + ((a.track_index || 1) - 1) + "," + (a.seconds != null ? a.seconds : -1) + ")");
      if (!r.ok) throw new Error((r.error || "Couldn't place the audio.") + " The speech is saved at " + file + ".");
      out.trackIndex = r.track + 1;
      out.seconds = round(r.time);
      return out;
    }]
  }, { readOnlyHint: false, destructiveHint: false, openWorldHint: true });

  S.registerResource({ uri: "upasirasi://segments", name: "Transcript", description: "Every transcript line in the panel, with word timings", read: function () {
    return { language: currentSubtitleLang, lines: describeAll(true) };
  } });
})();
