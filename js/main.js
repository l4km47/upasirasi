var cs = new CSInterface();
var fs = cep_node.require("fs");
var os = cep_node.require("os");
var path = cep_node.require("path");

var currentSegments = [];

var lastTranscribedAudioPath = null;
var editorNeedsWaveformRefresh = false;
var editorSegments = [];
var editorHistory = null;
var editorWaveformPeaks = null;
var editorAudioDuration = 0;
var editorSelectedBoundary = null;

var currentAudioSource = "-1";
var audioInPoint = null;
var audioOutPoint = null;
var editorAutosaveTimer = null;

var extensionRoot = cs.getSystemPath(SystemPath.EXTENSION);
try {
  var _verEl = document.getElementById("aboutVersion");
  var _ver = JSON.parse(fs.readFileSync(path.join(extensionRoot, "version.json"), "utf8")).version;
  if (_verEl && _ver) _verEl.textContent = "Version " + _ver;
} catch (e) {}
function $(id) { return document.getElementById(id); }

var lineBreakMode = "chars";
function getLineBreakSettings() {
  var mode = lineBreakMode === "words" ? "words" : "chars";
  return {
    mode: mode,
    maxCharsPerLine: parseInt($("segmentLen").value, 10) || 42,
    wordsPerLine: parseInt($("wordsPerLine").value, 10) || 5
  };
}

function selectLineBreakMode(mode) {
  lineBreakMode = (mode === "words") ? "words" : "chars";
  syncGroup($("lineBreakTabs"), lineBreakMode);
  $("segmentLen").style.display = (mode === "words") ? "none" : "block";
  $("wordsPerLine").style.display = (mode === "words") ? "block" : "none";
  if (typeof updateAllLineBreakPreviews === "function") updateAllLineBreakPreviews();
}

function readWavDurationSeconds(filePath) {
  try {
    var buf = fs.readFileSync(filePath);
    if (buf.length < 44) return null;
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;

    var offset = 12;
    var sampleRate = null, channels = null, bitsPerSample = null, dataSize = null;
    while (offset + 8 <= buf.length) {
      var chunkId = buf.toString("ascii", offset, offset + 4);
      var chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === "fmt " && offset + 24 <= buf.length) {
        channels = buf.readUInt16LE(offset + 10);
        sampleRate = buf.readUInt32LE(offset + 12);
        bitsPerSample = buf.readUInt16LE(offset + 22);
      } else if (chunkId === "data") {
        dataSize = buf.length - (offset + 8);
        if (chunkSize > 0 && chunkSize < dataSize) dataSize = chunkSize;
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    if (!sampleRate || !channels || !bitsPerSample || !dataSize) return null;
    var bytesPerSample = bitsPerSample / 8;
    var totalSamples = dataSize / (bytesPerSample * channels);
    var duration = totalSamples / sampleRate;
    return isFinite(duration) && duration > 0 ? duration : null;
  } catch (e) {
    return null;
  }
}

function saveApiKey(k) { try { return secretSet("gemini", k); } catch (e) { return e; } }
function loadApiKey() { try { return secretGet("gemini"); } catch (e) { return ""; } }
function keySavedNote(r) { return r === true ? "Key saved, encrypted with " + secretsBackend() + "." : "Couldn't save the key: " + (r && r.message || r); }

var uiPrefsPath = path.join(cs.getSystemPath(SystemPath.USER_DATA), "sinhala_ui_prefs.json");
var UI_PREF_DEFAULTS = {
  capMixOn: false, capMix: [], capMixMode: "order", hook: null,
  theme: "dark", primaryColor: "mono", compactUi: false, placeMode: "track",
  sttModel: null, ttsModel: null,
  sttModelMode: "auto", ttsModelMode: "auto",
  engine: "gemini",
  modelPreference: "flash",
  sourceLang: "si", targetLang: "same",
  textStyle: null,
  motion: "none", motionEmph: "none", motionOut: "fade",
  capSource: "styled", capTpl: null,
  capOpts: null,
  wordByWord: true,
  welcomeDone: false
};

function loadUiPrefs() {
  try {
    var raw = fs.readFileSync(uiPrefsPath, "utf8");
    var parsed = JSON.parse(raw);
    var out = {};
    for (var k in UI_PREF_DEFAULTS) {
      if (!UI_PREF_DEFAULTS.hasOwnProperty(k)) continue;
      out[k] = (parsed[k] !== undefined && parsed[k] !== null) ? parsed[k] : UI_PREF_DEFAULTS[k];
    }
    out.compactUi = !!out.compactUi;
    return out;
  } catch (e) {
    var d = {}; for (var k2 in UI_PREF_DEFAULTS) { if (UI_PREF_DEFAULTS.hasOwnProperty(k2)) d[k2] = UI_PREF_DEFAULTS[k2]; } return d;
  }
}
function saveUiPrefs(partialPrefs) {
  try {
    var merged = loadUiPrefs();
    for (var k in partialPrefs) { if (partialPrefs.hasOwnProperty(k)) merged[k] = partialPrefs[k]; }
    fs.writeFileSync(uiPrefsPath, JSON.stringify(merged));
  } catch (e) {}
}

var THEMES = {
  dark:    { bg: [30, 30, 30], surface: [37, 37, 37], raised: [44, 44, 44], sel: [54, 54, 54], line: [60, 60, 60], div: [43, 43, 43], text: [214, 214, 214], head: [242, 242, 242], muted: [150, 150, 150], faint: [104, 104, 104], dark: true },
  darkest: { bg: [18, 18, 18], surface: [25, 25, 25], raised: [32, 32, 32], sel: [42, 42, 42], line: [50, 50, 50], div: [31, 31, 31], text: [210, 210, 210], head: [240, 240, 240], muted: [144, 144, 144], faint: [98, 98, 98], dark: true },
  light:   { bg: [236, 236, 236], surface: [246, 246, 246], raised: [226, 226, 226], sel: [214, 214, 214], line: [200, 200, 200], div: [218, 218, 218], text: [34, 34, 34], head: [10, 10, 10], muted: [88, 88, 88], faint: [130, 130, 130], dark: false }
};
var THEME_KEYS = ["dark", "darkest", "light"];
var DEFAULT_PRIMARY_COLOR = "mono";

function clamp255(v) { return Math.max(0, Math.min(255, Math.round(v))); }
function premiereTheme() {
  try {
    var c = cs.getHostEnvironment().appSkinInfo.panelBackgroundColor.color;
    var bg = [clamp255(c.red), clamp255(c.green), clamp255(c.blue)];
    var luma = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2];
    function shift(d) { return bg.map(function (v) { return clamp255(v + d); }); }
    if (luma < 128) return { bg: bg, surface: shift(7), raised: shift(14), sel: shift(20), line: shift(27), div: shift(13), text: [230, 230, 230], head: [245, 245, 245], muted: [160, 160, 160], faint: [107, 107, 107], dark: true };
    return { bg: bg, surface: shift(10), raised: shift(-10), sel: shift(-22), line: shift(-36), div: shift(-18), text: [34, 34, 34], head: [10, 10, 10], muted: [88, 88, 88], faint: [130, 130, 130], dark: false };
  } catch (e) { return THEMES.dark; }
}
var _accentRgb = [228, 228, 228], _themeDark = true, _softTheme = false, _monoAccent = true;
function updateAccentInk() {
  var ink = (_themeDark || _softTheme) ? _accentRgb : _accentRgb.map(function (v) { return Math.round(v * 0.55); });
  document.documentElement.style.setProperty("--c-accent-ink", ink.join(" "));
}
function applyTheme(pref) {
  var t = THEMES[pref] || premiereTheme();
  var st = document.documentElement.style;
  ["bg", "surface", "raised", "sel", "line", "div", "text", "head", "muted", "faint"].forEach(function (k) { st.setProperty("--c-" + k, t[k].join(" ")); });
  st.colorScheme = t.dark ? "dark" : "light";
  _themeDark = !!t.dark;
  _softTheme = !!t.soft;
  if (_monoAccent) applyPrimaryColor("mono"); else updateAccentInk();
}

function hexToRgb(hex) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return null;
  return [parseInt(m[1].substr(0, 2), 16), parseInt(m[1].substr(2, 2), 16), parseInt(m[1].substr(4, 2), 16)];
}
function applyPrimaryColor(hex) {
  _monoAccent = !hexToRgb(hex);
  var rgb = _monoAccent ? (_themeDark ? [228, 228, 228] : [36, 36, 36]) : hexToRgb(hex);
  var luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  var st = document.documentElement.style;
  st.setProperty("--c-accent", rgb.join(" "));
  st.setProperty("--c-on-accent", luma > 150 ? "10 10 10" : "255 255 255");
  _accentRgb = rgb;
  updateAccentInk();
  var norm = _monoAccent ? "MONO" : "#" + rgb.map(function (v) { return ("0" + v.toString(16)).slice(-2); }).join("").toUpperCase();
  var picker = $("primaryColorPicker");
  if (picker && !_monoAccent && picker.value.toUpperCase() !== norm) picker.value = norm.toLowerCase();
  document.querySelectorAll("#swatches .swatch").forEach(function (b) { b.classList.toggle("is-on", b.dataset.color.toUpperCase() === norm); });
  return _monoAccent ? "mono" : norm;
}

function applyCompactUi(on) {
  document.body.classList.toggle("compact-ui", !!on);
}

function syncGroup(groupEl, value) {
  if (!groupEl) return;
  Array.prototype.forEach.call(groupEl.children, function (b) {
    var v = (b.dataset.value !== undefined) ? b.dataset.value : b.dataset.mode;
    b.classList.toggle("is-on", v === String(value));
  });
}

var ERROR_HINTS = {
  NO_SEQ: "Open a sequence and click the timeline so it's active, then try again.",
  NO_PRESET: "Missing audio export preset. Create an audio-only .epr from Premiere's Export panel and drop it into the extension's assets/ folder as audio_wav_48k_16bit.epr.",
  EXPORT_EMPTY: "No audio came out. The selected track may be empty or silent, or the preset isn't audio-only.",
  EXPORT_THREW: "Premiere errored during audio export. Check the preset is valid for this version.",
  IMPORT_FALSE: "Premiere rejected the subtitle file (timing data). The panel auto-cleans timings. Try again, or use Save SRT and drag it onto the timeline.",
  IMPORT_THREW: "Subtitle import crashed. Restart Premiere to clear the media cache, then retry.",
  ITEM_NOT_FOUND: "SRT imported but wasn't exposed to scripting in time. Click the button once more.",
  CAPTRACK_FALSE: "Couldn't build a caption track. Use 'Save SRT' and drag the file onto the timeline (choose Subtitle format).",
  TRACKS_ERR: "Couldn't read audio tracks from the sequence."
};

var jsxLoaded = false;

function jsxFilePath() {
  var p = path.join(extensionRoot, "jsx", "premiere.jsx");
  return p.replace(/\\/g, "/");
}

function loadJsx() {
  if (HOST.isResolve) { jsxLoaded = true; return Promise.resolve(true); }
  return new Promise(function (resolve) {
    var jp = jsxFilePath();
    var esc = jp.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    cs.evalScript("try{$.evalFile('" + esc + "');}catch(e){}; (typeof ppHasActiveSequence==='function')?'LOADED':'NOFUNC'", function (res) {
      jsxLoaded = (res === "LOADED");
      resolve(jsxLoaded);
    });
  });
}

function callJsx(fnCall) {
  if (HOST.isResolve) return window.ResolveHost.call(fnCall);
  return new Promise(function (resolve) {
    function run() {
      cs.evalScript(fnCall, function (res) {
        if (res === "EvalScript error." || res === undefined || res === "" || res === "undefined") {
          if (!jsxLoaded) {
            loadJsx().then(function (ok) {
              if (!ok) {
                resolve({ ok: false, error: "Couldn't load the ExtendScript engine (jsx/premiere.jsx). Check that the whole extension folder, including jsx, was copied, then restart Premiere." });
                return;
              }
              cs.evalScript(fnCall, function (res2) {
                if (res2 === "EvalScript error." || res2 === undefined || res2 === "" || res2 === "undefined") {
                  resolve({ ok: false, error: "ExtendScript ran but returned nothing. Try restarting Premiere; if it persists the .jsx may be blocked by security software." });
                } else {
                  try { resolve(JSON.parse(res2)); } catch (e) { resolve({ ok: false, error: "Unexpected host response: " + res2 }); }
                }
              });
            });
            return;
          }
          resolve({ ok: false, error: "ExtendScript failed to run. Restart Premiere and reopen the panel." });
          return;
        }
        try { resolve(JSON.parse(res)); }
        catch (e) { resolve({ ok: false, error: "Unexpected host response: " + res }); }
      });
    }
    run();
  });
}
function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'"); }

var STEP_PAGES = ["source", "generate", "review", "animate", "place"];
var TOOL_TITLES = { welcome: "Setup guide", editor: "Fine-tune timing", voice: "Text to speech", converter: "Font converter", settings: "Settings", about: "About" };
var _currentPage = "source", _lastStep = "source", _genStage = "input", _placeMode = "track";
function showPage(tabName) {
  if (tabName === "home") tabName = "source";
  var page = $("tab-" + tabName);
  if (!page) return;
  var isStep = STEP_PAGES.indexOf(tabName) !== -1;
  if (tabName === "source") { try { refreshSetupChecklist(); } catch (e) {} }
  document.querySelectorAll(".tab-page").forEach(function (p) { p.classList.remove("active"); });
  page.classList.add("active");
  _currentPage = tabName;
  if (isStep) _lastStep = tabName;
  $("stepper").hidden = !isStep;
  $("toolHead").hidden = isStep;
  if (!isStep) $("toolTitle").textContent = TOOL_TITLES[tabName] || "";
  var anyBar = false;
  document.querySelectorAll("#actionBar .ab").forEach(function (g) {
    var on = g.getAttribute("data-ab") === tabName;
    g.classList.toggle("is-on", on);
    if (on) anyBar = true;
  });
  $("actionBar").classList.toggle("is-empty", !anyBar);
  updateStepper();
  closeMoreMenu();
  closeToolsMenu();
  try { window.scrollTo(0, 0); } catch (e) {}
  if (tabName === "converter") { try { refreshTemplateStatus(); } catch (e) {} }
  if (tabName === "animate") { try { refreshAnimationLibrary(); updateAnimWordSplitUI(); } catch (e) {} }
  if (tabName === "generate") { try { refreshSttModelList(); } catch (e) {} }
  if (tabName === "review") updateReviewEmpty();
  if (tabName === "place") { applyPlaceMode(); if (_placeMode === "styled") { try { refreshVideoTracks(true); } catch (e) {} } }
  if (tabName === "voice") { try { refreshTtsModelList(); } catch (e) {} }
  if (tabName === "editor") { try { openEditorTab(); } catch (e) {} }
  if (tabName === "welcome") { try { openWelcome(); } catch (e) {} }
  updateStatusBar();
}

function updateStepper() {
  var cur = STEP_PAGES.indexOf(_currentPage);
  var has = currentSegments.length > 0;
  var done = [has || cur > 0, has, has && cur > 2, has && cur > 3, _genStage === "applied"];
  document.querySelectorAll("#stepper .st").forEach(function (b, i) {
    b.classList.toggle("is-on", i === cur);
    b.classList.toggle("done", i !== cur && !!done[i]);
    if (i === cur) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
  });
}

function updateReviewEmpty() {
  var el = $("reviewEmpty");
  if (el) el.style.display = currentSegments.length ? "none" : "";
  if ($("exportSrtBtn")) $("exportSrtBtn").disabled = !currentSegments.length;
}

function updateStatusBar(text, tone) {
  var dot = $("sbDot"), t = $("sbText");
  if (!dot || !t) return;
  if (text == null) {
    var n = currentSegments.length;
    text = n ? n + " line" + (n === 1 ? "" : "s") + (_genStage === "applied" ? " · on the timeline" : " · ready") : "Ready";
    tone = "";
  }
  t.textContent = text;
  dot.className = "sb-dot" + (tone ? " " + tone : "");
}

function applyPlaceMode() {
  var styled = _placeMode === "styled";
  document.querySelectorAll("#placeMode .opt").forEach(function (b) {
    var on = b.getAttribute("data-place") === _placeMode;
    b.classList.toggle("is-on", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  $("trackPop").style.display = styled ? "" : "none";
  $("applyBtn").style.display = styled ? "none" : "";
  $("addAnimBtn").style.display = styled ? "" : "none";
  updatePlaceSummary();
}

function updatePlaceSummary() {
  if (!$("sumLines")) return;
  var n = currentSegments.length;
  $("sumLines").textContent = n ? String(n) : "None yet";
  var lang = "–";
  try { if (n) lang = subtitleLangByCode(currentSubtitleLang).name; } catch (e) {}
  $("sumLang").textContent = lang;
  $("sumTarget").textContent = _placeMode === "styled"
    ? "Video track " + $("trackBtnLabel").textContent
    : (HOST.isResolve ? "Subtitle track" : "Caption track");
}

function clearNotices() {
  ["successBanner", "errorBanner", "applyBanner", "animSuccessBanner", "animStopBanner", "animErrorBanner"].forEach(function (id) {
    var el = $(id); if (el) el.style.display = "none";
  });
}

function closeToolsMenu() {
  var m = $("toolsMenu"), b = $("toolsMenuBtn");
  if (m) m.classList.remove("is-open");
  if (b) b.setAttribute("aria-expanded", "false");
}
function initToolsMenu() {
  var btn = $("toolsMenuBtn"), menu = $("toolsMenu");
  btn.addEventListener("click", function (e) {
    e.stopPropagation();
    var open = !menu.classList.contains("is-open");
    closeMoreMenu();
    menu.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  document.addEventListener("click", closeToolsMenu);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeToolsMenu(); });
}

function closeMoreMenu() {
  var m = $("moreMenu"), b = $("moreActionsMenu");
  if (m) m.classList.remove("is-open");
  if (b) b.setAttribute("aria-expanded", "false");
}
function initMoreMenu() {
  var btn = $("moreActionsMenu"), menu = $("moreMenu");
  if (!btn || !menu) return;
  btn.addEventListener("click", function (e) {
    e.stopPropagation();
    var open = !menu.classList.contains("is-open");
    menu.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
  menu.addEventListener("click", function (e) { if (e.target.closest && e.target.closest(".menu-item")) closeMoreMenu(); });
  document.addEventListener("click", closeMoreMenu);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMoreMenu(); });
}

function initTabs() {
  document.querySelectorAll("[data-tab]").forEach(function (t) {
    t.addEventListener("click", function () { clearNotices(); showPage(t.getAttribute("data-tab")); });
  });
  $("toolBackBtn").addEventListener("click", function () { showPage(_lastStep); });
  document.querySelectorAll("#placeMode .opt").forEach(function (b) {
    b.addEventListener("click", function () {
      _placeMode = b.getAttribute("data-place") === "styled" ? "styled" : "track";
      saveUiPrefs({ placeMode: _placeMode });
      applyPlaceMode();
      if (_placeMode === "styled") { try { refreshVideoTracks(true); } catch (e) {} }
    });
  });
  $("reviewImportBtn").addEventListener("click", function () { handleImportSrt(false); });
  $("sbHost").textContent = HOST.name;
  if (HOST.isResolve) $("placeTrackDesc").textContent = "Plain text captions on a subtitle track. You can edit the text later; set the font in the Inspector.";
  _placeMode = loadUiPrefs().placeMode === "styled" ? "styled" : "track";
  initToolsMenu();
  setTimeout(function () { showPage(_lastStep); }, 0);
}

var SOURCE_AUTO = { code: "auto", name: "Auto-detect" };
var TARGET_SAME = { code: "same", name: "Same as video" };
var SUBTITLE_LANG_POPULAR = ["si", "en", "ta", "hi", "zh-CN", "es", "ar", "fr", "pt", "ru", "de", "ja", "ko", "id", "ms", "bn", "ur", "th", "vi", "tr", "it"];
var SUBTITLE_LANGUAGES = [
  ["af", "Afrikaans"], ["sq", "Albanian"], ["am", "Amharic"], ["ar", "Arabic"], ["hy", "Armenian"],
  ["as", "Assamese"], ["ay", "Aymara"], ["az", "Azerbaijani"], ["bm", "Bambara"], ["eu", "Basque"],
  ["be", "Belarusian"], ["bn", "Bengali"], ["bho", "Bhojpuri"], ["bs", "Bosnian"], ["bg", "Bulgarian"],
  ["ca", "Catalan"], ["ceb", "Cebuano"], ["zh-CN", "Chinese (Simplified)"], ["zh-TW", "Chinese (Traditional)"],
  ["co", "Corsican"], ["hr", "Croatian"], ["cs", "Czech"], ["da", "Danish"], ["dv", "Dhivehi"],
  ["doi", "Dogri"], ["nl", "Dutch"], ["en", "English"], ["eo", "Esperanto"], ["et", "Estonian"],
  ["ee", "Ewe"], ["fil", "Filipino (Tagalog)"], ["fi", "Finnish"], ["fr", "French"], ["fy", "Frisian"],
  ["gl", "Galician"], ["ka", "Georgian"], ["de", "German"], ["el", "Greek"], ["gn", "Guarani"],
  ["gu", "Gujarati"], ["ht", "Haitian Creole"], ["ha", "Hausa"], ["haw", "Hawaiian"], ["he", "Hebrew"],
  ["hi", "Hindi"], ["hmn", "Hmong"], ["hu", "Hungarian"], ["is", "Icelandic"], ["ig", "Igbo"],
  ["ilo", "Ilocano"], ["id", "Indonesian"], ["ga", "Irish"], ["it", "Italian"], ["ja", "Japanese"],
  ["jv", "Javanese"], ["kn", "Kannada"], ["kk", "Kazakh"], ["km", "Khmer"], ["rw", "Kinyarwanda"],
  ["gom", "Konkani"], ["ko", "Korean"], ["kri", "Krio"], ["ku", "Kurdish (Kurmanji)"], ["ckb", "Kurdish (Sorani)"],
  ["ky", "Kyrgyz"], ["lo", "Lao"], ["la", "Latin"], ["lv", "Latvian"], ["ln", "Lingala"],
  ["lt", "Lithuanian"], ["lg", "Luganda"], ["lb", "Luxembourgish"], ["mk", "Macedonian"], ["mai", "Maithili"],
  ["mg", "Malagasy"], ["ms", "Malay"], ["ml", "Malayalam"], ["mt", "Maltese"], ["mi", "Maori"],
  ["mr", "Marathi"], ["mni-Mtei", "Meiteilon (Manipuri)"], ["lus", "Mizo"], ["mn", "Mongolian"], ["my", "Myanmar (Burmese)"],
  ["ne", "Nepali"], ["no", "Norwegian"], ["ny", "Nyanja (Chichewa)"], ["or", "Odia (Oriya)"], ["om", "Oromo"],
  ["ps", "Pashto"], ["fa", "Persian"], ["pl", "Polish"], ["pt", "Portuguese"], ["pa", "Punjabi"],
  ["qu", "Quechua"], ["ro", "Romanian"], ["ru", "Russian"], ["sm", "Samoan"], ["sa", "Sanskrit"],
  ["gd", "Scots Gaelic"], ["nso", "Sepedi"], ["sr", "Serbian"], ["st", "Sesotho"], ["sn", "Shona"],
  ["sd", "Sindhi"], ["si", "Sinhala"], ["sk", "Slovak"], ["sl", "Slovenian"], ["so", "Somali"], ["es", "Spanish"],
  ["su", "Sundanese"], ["sw", "Swahili"], ["sv", "Swedish"], ["tg", "Tajik"], ["ta", "Tamil"],
  ["tt", "Tatar"], ["te", "Telugu"], ["th", "Thai"], ["ti", "Tigrinya"], ["ts", "Tsonga"],
  ["tr", "Turkish"], ["tk", "Turkmen"], ["ak", "Twi"], ["uk", "Ukrainian"], ["ur", "Urdu"],
  ["ug", "Uyghur"], ["uz", "Uzbek"], ["vi", "Vietnamese"], ["cy", "Welsh"], ["xh", "Xhosa"],
  ["yi", "Yiddish"], ["yo", "Yoruba"], ["zu", "Zulu"]
];

var sourceSegments = [];
var sourceLang = { code: "si", name: "Sinhala" };
var currentSubtitleLang = "si";

function subtitleLangByCode(code) {
  for (var i = 0; i < SUBTITLE_LANGUAGES.length; i++) {
    if (SUBTITLE_LANGUAGES[i][0] === code) return { code: code, name: SUBTITLE_LANGUAGES[i][1] };
  }
  return { code: "si", name: "Sinhala" };
}
function subtitleLangByName(name) {
  var n = String(name || "").trim().toLowerCase();
  if (!n) return null;
  for (var i = 0; i < SUBTITLE_LANGUAGES.length; i++) {
    var listName = SUBTITLE_LANGUAGES[i][1].toLowerCase();
    if (listName === n || listName.split(" (")[0] === n) return { code: SUBTITLE_LANGUAGES[i][0], name: SUBTITLE_LANGUAGES[i][1] };
  }
  return null;
}
function selectedSourceLang() {
  var sel = $("sourceLangSelect");
  var code = sel ? sel.value : "si";
  return code === SOURCE_AUTO.code ? SOURCE_AUTO : subtitleLangByCode(code);
}
function selectedTargetLang() {
  var sel = $("targetLangSelect");
  var code = sel ? sel.value : TARGET_SAME.code;
  return code === TARGET_SAME.code ? TARGET_SAME : subtitleLangByCode(code);
}
function needsTranslation(source, target) {
  return target.code !== TARGET_SAME.code && target.code !== source.code;
}

function populateLanguageSelects(prefs) {
  function opt(parent, code, label) {
    var o = document.createElement("option");
    o.value = code; o.textContent = label;
    parent.appendChild(o);
  }
  function group(sel, label, codes, skip) {
    var g = document.createElement("optgroup"); g.label = label;
    codes.forEach(function (c) { if (c !== skip) opt(g, c, subtitleLangByCode(c).name); });
    sel.appendChild(g);
  }
    var allCodes = SUBTITLE_LANGUAGES.map(function (l) { return l[0]; });

  var src = $("sourceLangSelect");
  if (src) {
    src.innerHTML = "";
    opt(src, "si", "Sinhala");
    opt(src, SOURCE_AUTO.code, "Auto-detect language");
    group(src, "All languages (A–Z)", allCodes, "si");
    var savedSrc = prefs.sourceLang;
    src.value = (savedSrc === SOURCE_AUTO.code || allCodes.indexOf(savedSrc) !== -1) ? savedSrc : "si";
  }
  var tgt = $("targetLangSelect");
  if (tgt) {
    tgt.innerHTML = "";
    opt(tgt, TARGET_SAME.code, "Same as video language (no translation)");
    group(tgt, "Popular", SUBTITLE_LANG_POPULAR);
    group(tgt, "All languages (A–Z)", allCodes);
    var savedTgt = prefs.targetLang;
    tgt.value = (allCodes.indexOf(savedTgt) !== -1) ? savedTgt : TARGET_SAME.code;
  }
  updateSubtitleLangHint();
}
function updateSubtitleLangHint() {
  var el = $("targetLangHint");
  var src = selectedSourceLang(), tgt = selectedTargetLang();
  var translating = needsTranslation(src, tgt);

  var sum = $("langSummary");
  if (sum) {
    sum.innerHTML = "";
    function span(cls, text) { var e = document.createElement("span"); if (cls) e.className = cls; e.textContent = text; sum.appendChild(e); }
    span("", src.code === SOURCE_AUTO.code ? "Auto-detect" : src.name);
    if (translating) { span("arrow", "to"); span("to", tgt.name); }
    else span("arrow", "(as spoken)");
  }

  if (!el) return;
  var again = sourceSegments.length ? " Changing the subtitle language translates the subtitles above." : "";
  if (!translating) {
    el.textContent = ((src.code === SOURCE_AUTO.code)
      ? "The spoken language is detected automatically and subtitles are written in it, exactly as spoken."
      : "Subtitles will be written in " + src.name + ", exactly as spoken.") + again;
  } else {
    el.textContent = (src.code === SOURCE_AUTO.code ? "The spoken language is detected automatically" : "The voice is transcribed in " + src.name) +
      " first (for accurate timing), then translated into " + tgt.name + ". Quality is best for widely spoken languages." + again;
  }
}

function _srtPickFile(cb) {
  var cs = window.cep && window.cep.fs;
  if (cs && (cs.showOpenDialogEx || cs.showOpenDialog)) {
    var r = null, start = path.join(os.homedir(), "Desktop");
    try {
      r = cs.showOpenDialogEx
        ? cs.showOpenDialogEx(false, false, "Choose a subtitle file (.srt or .vtt)", start, ["srt", "vtt", "txt"])
        : cs.showOpenDialog(false, false, "Choose a subtitle file (.srt or .vtt)", start, ["srt", "vtt", "txt"]);
    } catch (e) {}
    if (r && !r.err && r.data && r.data[0]) {
      try { cb(null, _srtReadText(r.data[0]), path.basename(r.data[0])); } catch (e) { cb(e); }
    }
    return;
  }
  var inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".srt,.vtt,.txt";
  inp.addEventListener("change", function () {
    var f = inp.files && inp.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { cb(null, String(rd.result), f.name); };
    rd.onerror = function () { cb(new Error("Couldn't read the file.")); };
    rd.readAsText(f);
  });
  inp.click();
}
function _srtReadText(p) {
  var buf = fs.readFileSync(p);
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) return buf.toString("utf16le");
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) { var sw = Buffer.alloc(buf.length); for (var i = 0; i + 1 < buf.length; i += 2) { sw[i] = buf[i + 1]; sw[i + 1] = buf[i]; } return sw.toString("utf16le"); }
  return buf.toString("utf8");
}
function handleImportSrt(fromAnim) {
  _srtPickFile(function (err, text, name) {
    var fail = function (m) { if (fromAnim) animShowError(m); else showErrorBanner({ error: m }); };
    if (err) { fail("Couldn't open the subtitle file: " + err.message); return; }
    var parsed = parseSrt(text);
    if (!parsed.length) { fail("No subtitles found in " + name + ". Check that it's an .srt or .vtt file with timecodes."); return; }
    var clean = sanitizeSegments(parsed).segments;
    var segs = clean.map(function (s, i) { return { id: i + 1, start: s.start, end: s.end, text: s.text }; });
    var si = segs.some(function (s) { return /[\u0D80-\u0DFF]/.test(s.text); });
    var lang = si ? { code: "si", name: "Sinhala" } : { code: "en", name: "English" };
    sourceSegments = segs.map(function (s) { return { id: s.id, start: s.start, end: s.end, text: s.text }; });
    sourceLang = lang;
    currentSegments = segs;
    currentSubtitleLang = lang.code;
    editorNeedsWaveformRefresh = true;
    editorSegments = []; editorHistory = null;
    try { clearAutosave(extensionRoot); } catch (e) {}
    $("revertAllUniBtn").style.display = "none";
    $("convAllHint").textContent = "";
    $("translateHint").textContent = "";
    renderSegmentPreview(segs);
    $("segCount").textContent = segs.length;
    $("previewSection").style.display = "";
    setGenerateStage("results");
    try { updateAnimWordSplitUI(); refreshHookInfo(); } catch (e) {}
    var last = segs[segs.length - 1].end;
    var info = segs.length + " lines from " + name + " (" + Math.floor(last / 60) + ":" + ("0" + Math.floor(last % 60)).slice(-2) + " long).";
    if (fromAnim) {
      try { if (_capSource === "styled") renderCapGallery(); } catch (e) {}
      animShowSuccess(info + " Pick a style and press Add to timeline.", "Subtitles imported");
    } else showSuccess("Subtitles imported", info + " Fine-tune them, style them in Animated captions, or press Add to timeline.");
  });
}

function setGenerateStage(stage) {
  _genStage = stage;
  var results = (stage === "results" || stage === "applied");
  if ($("genAgainBtn")) $("genAgainBtn").style.display = results ? "" : "none";
  var g = $("generateBtn");
  g.classList.toggle("btn-primary", !results);
  g.classList.toggle("btn-outline", results);
  if (g.firstChild && g.firstChild.nodeType === 3) g.firstChild.nodeValue = results ? "Transcribe again" : "Transcribe";
  if (stage === "results" && (_currentPage === "generate" || _currentPage === "source")) { showPage("review"); return; }
  if (stage === "input" && STEP_PAGES.indexOf(_currentPage) > 1) { showPage("source"); return; }
  updateStepper();
  updateReviewEmpty();
  updatePlaceSummary();
  updateStatusBar();
}

function setBadge(id, ok, okText, todoText) {
  var b = $(id);
  if (!b) return;
  b.classList.toggle("badge-ok", ok);
  b.classList.toggle("badge-warn", !ok);
  b.textContent = ok ? okText : todoText;
}
function elevenKeyReady() { try { return typeof elevenLoadKey === "function" && !!elevenLoadKey(); } catch (e) { return false; } }
function localAiReady() { try { return typeof localAiStatus === "function" && localAiStatus().installed; } catch (e) { return false; } }
function refreshSetupChecklist() {
  var hasKeyOnly = !!loadApiKey();
  var hasKey = hasKeyOnly || localAiReady() || elevenKeyReady();
  var hasPreset = presetExists();
  function row(id, ok) {
    var el = $(id); if (!el) return;
    var todo = el.querySelector('[data-state="todo"]'), done = el.querySelector('[data-state="done"]');
    if (todo) todo.style.display = ok ? "none" : "";
    if (done) done.style.display = ok ? "" : "none";
    var title = el.querySelector(".setup-title");
    if (title) title.textContent = ok ? title.getAttribute("data-done") : title.getAttribute("data-todo");
    var sub = el.querySelector(".setup-sub"); if (sub) sub.style.display = ok ? "none" : "";
    var btn = el.querySelector("button"); if (btn) btn.style.display = ok ? "none" : "";
  }
  row("setupKey", hasKey); row("setupPreset", hasPreset);
  var doneCount = (hasKey ? 1 : 0) + (hasPreset ? 1 : 0);
  $("setupCount").textContent = doneCount + " of 2";
  var all = doneCount === 2;
  $("setupCard").style.display = all ? "none" : "";
  $("setupDone").style.display = all ? "flex" : "none";
  setBadge("keyBadge", hasKey, hasKeyOnly ? "Saved" : "Optional", "Required");
  setBadge("presetBadge", hasPreset, "Ready", "Required");
}

var STEP_ORDER = ["export", "upload", "parse", "translate"];
function setProgress(pct, label) {
  var p = Math.max(0, Math.min(100, Math.round(pct)));
  $("progressFill").style.width = p + "%";
  $("progressPct").textContent = p + "%";
  if (label) $("progressLabel").textContent = label;
  updateStatusBar($("progressLabel").textContent + " · " + p + "%", "busy");
}
function markStep(name, state) {
  var el = document.querySelector('.step[data-step="' + name + '"]');
  if (!el) return;
  el.classList.remove("active", "done");
  if (state) el.classList.add(state);
}
function resetProgressUI() {
  $("progressWrap").style.display = "";
  $("successBanner").style.display = "none";
  $("errorBanner").style.display = "none";
  setProgress(0, "Starting…");
  STEP_ORDER.forEach(function (s) { markStep(s, null); });
  var tStep = document.querySelector('.step[data-step="translate"]');
  if (tStep) tStep.style.display = needsTranslation(selectedSourceLang(), selectedTargetLang()) ? "" : "none";
}
function showSuccess(title, msg) {
  $("progressWrap").style.display = "none";
  $("successTitle").textContent = title;
  $("successMsg").textContent = msg || "";
  $("successBanner").style.display = "flex";
  $("errorBanner").style.display = "none";
  updateStatusBar();
  try { $("successBanner").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {}
}
function showErrorBanner(result) {
  $("progressWrap").style.display = "none";
  var msg = result.error || "Unknown error.";
  if (result.code && ERROR_HINTS[result.code]) msg += "  " + ERROR_HINTS[result.code];
  $("errorMsg").textContent = msg;
  $("errorBanner").style.display = "flex";
  $("successBanner").style.display = "none";
  updateStatusBar("Something went wrong", "err");
  try { $("errorBanner").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {}
}

async function refreshAudioTracks() {
  var container = $("audioSourceTabs");
  var r = await callJsx("ppListAudioTracks()");

  container.innerHTML = "";
  var fixed = [
    { value: "-1", label: "Whole timeline" }
  ];
  fixed.forEach(function (t) { container.appendChild(makeSegTab(t.value, t.label, selectAudioSource)); });

  if (r.ok) {
    r.tracks.forEach(function (t) {
      var label = t.name + " (" + t.clipCount + ")";
      container.appendChild(makeSegTab(String(t.index), label, selectAudioSource));
    });
  }

  container.appendChild(makeSegTab("selection", "Selected clip", selectAudioSource));
  container.appendChild(makeSegTab("inout", "In/Out range", selectAudioSource));

  if (!r.ok) {
    $("trackHint").textContent = "No active sequence. Open a timeline, then hit refresh.";
  } else {
    $("trackHint").textContent = "Found " + r.tracks.length + " audio track(s). Pick a track, the whole mix, a selected clip, or set In/Out points.";
  }
  applyAudioSourceSelection();
}

function makeSegTab(value, label, onClick) {
  var btn = document.createElement("button");
  btn.type = "button";
  btn.className = "seg-btn";
  btn.textContent = label;
  btn.dataset.value = value;
  btn.addEventListener("click", function () { onClick(value); });
  return btn;
}

function selectAudioSource(value) {
  currentAudioSource = value;
  applyAudioSourceSelection();
}

function applyAudioSourceSelection() {
  syncGroup($("audioSourceTabs"), currentAudioSource);
  $("inOutRow").style.display = (currentAudioSource === "inout") ? "block" : "none";
}

var selectedSttModel = null;
var selectedTtsModel = null;
var sttModelMode = "auto";
var ttsModelMode = "auto";

function initModelModeTabs(prefix, getMode, setMode, onChange) {
  var wrap = $(prefix + "ModeTabs");
  if (!wrap) return;
  syncGroup(wrap, getMode());
  wrap.querySelectorAll(".seg-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var mode = btn.dataset.mode === "manual" ? "manual" : "auto";
      setMode(mode);
      syncGroup(wrap, mode);
      onChange(mode);
    });
  });
}

function renderAutoModelHint(containerEl, list) {
  containerEl.innerHTML = "";
  var hint = document.createElement("div");
  hint.className = "hint";
  hint.style.margin = "0";
  var best = list && list[0];
  hint.textContent = best
    ? ("Auto: starts with " + best.label + ", then tries the other free models in order if one is busy.")
    : "Auto: tries the available free models in order until one responds.";
  containerEl.appendChild(hint);
}

function renderModelList(containerEl, list, selectedId, onSelect) {
  containerEl.innerHTML = "";
  if (!list.length) {
    var empty = document.createElement("div");
    empty.className = "hint";
    empty.textContent = "No models found on this account.";
    containerEl.appendChild(empty);
    return;
  }
  list.forEach(function (m) {
    var row = document.createElement("button");
    row.type = "button";
    row.className = "model-row" + (m.id === selectedId ? " is-on" : "");
    var label = document.createElement("span");
    label.textContent = m.label;
    row.appendChild(label);
    if (m.tag) {
      var tag = document.createElement("span");
      tag.className = "model-row-tag";
      tag.textContent = m.tag;
      row.appendChild(tag);
    }
    row.addEventListener("click", function () { onSelect(m.id); });
    containerEl.appendChild(row);
  });
}

async function refreshSttModelList() {
  var container = $("sttModelList");
  var apiKey = loadApiKey();
  if (!apiKey) {
    container.innerHTML = '<div class="hint" style="margin:0;">Add your Gemini API key in Settings first.</div>';
    return;
  }
  container.innerHTML = '<div class="hint" style="margin:0;">Loading models…</div>';
  listModels(apiKey, function (models) {
    var preference = $("modelSelect") ? $("modelSelect").value : "flash";
    var list = buildFriendlyModelList(models, preference);
    if (sttModelMode !== "manual") { renderAutoModelHint(container, list); return; }
    if (!selectedSttModel || !list.some(function (m) { return m.id === selectedSttModel; })) {
      var saved = loadUiPrefs().sttModel;
      selectedSttModel = (saved && list.some(function (m) { return m.id === saved; })) ? saved : (list[0] ? list[0].id : null);
    }
    function onPick(id) {
      selectedSttModel = id;
      saveUiPrefs({ sttModel: id });
      renderModelList(container, list, id, onPick);
    }
    renderModelList(container, list, selectedSttModel, onPick);
  }, function (err) {
    container.innerHTML = '<div class="hint error" style="margin:0;">Couldn\'t load models: ' + err.message + '</div>';
  });
}

async function refreshTtsModelList() {
  var container = $("ttsModelList");
  var apiKey = loadApiKey();
  if (!apiKey) {
    container.innerHTML = '<div class="hint" style="margin:0;">Add your Gemini API key in Settings first.</div>';
    return;
  }
  container.innerHTML = '<div class="hint" style="margin:0;">Loading models…</div>';
  _ttsListModels(apiKey, function (models) {
    var list = buildFriendlyTtsList(models);
    if (ttsModelMode !== "manual") { renderAutoModelHint(container, list); return; }
    if (!selectedTtsModel || !list.some(function (m) { return m.id === selectedTtsModel; })) {
      var saved = loadUiPrefs().ttsModel;
      selectedTtsModel = (saved && list.some(function (m) { return m.id === saved; })) ? saved : (list[0] ? list[0].id : null);
    }
    function onPick(id) {
      selectedTtsModel = id;
      saveUiPrefs({ ttsModel: id });
      renderModelList(container, list, id, onPick);
    }
    renderModelList(container, list, selectedTtsModel, onPick);
  }, function (err) {
    container.innerHTML = '<div class="hint error" style="margin:0;">Couldn\'t load models: ' + err.message + '</div>';
  });
}

async function handleSetInPoint() {
  var r = await callJsx("ppGetPlayheadTime()");
  if (!r.ok) { $("inOutHint").textContent = "Couldn't read the playhead: " + (r.error || "unknown error."); return; }
  audioInPoint = r.time;
  $("inPointDisplay").value = fmtTime(audioInPoint);
  $("inOutHint").textContent = "In point set at " + fmtTime(audioInPoint) + ". Now move the playhead to the end and click Set on Out point.";
}
async function handleSetOutPoint() {
  var r = await callJsx("ppGetPlayheadTime()");
  if (!r.ok) { $("inOutHint").textContent = "Couldn't read the playhead: " + (r.error || "unknown error."); return; }
  audioOutPoint = r.time;
  $("outPointDisplay").value = fmtTime(audioOutPoint);
  if (audioInPoint !== null && audioOutPoint <= audioInPoint) {
    $("inOutHint").textContent = "Out point must be after In point. Move the playhead further and click Set again.";
  } else {
    $("inOutHint").textContent = "Range set: " + fmtTime(audioInPoint) + " to " + fmtTime(audioOutPoint) + " (" + fmtTime(audioOutPoint - audioInPoint) + ").";
  }
}

function fmtTime(sec) {
  sec = Math.max(0, sec || 0);
  var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ":" + (s < 10 ? "0" : "") + s;
}

function initEditorSegments() {
  editorSegments = currentSegments.map(function (s) {
    var copy = { id: s.id, start: s.start, end: s.end, text: s.text, speaker: s.speaker || "", hook: !!s.hook };
    ensureWords(copy);
    return copy;
  });
  editorHistory = createHistory(50);
  editorHistory.push(editorSegments);
  editorSelectedBoundary = null;
}

function pushEditorHistory() {
  editorHistory.push(editorSegments);
  scheduleAutosave();
  updateUndoRedoButtons();
}

function updateUndoRedoButtons() {
  $("editorUndoBtn").disabled = !editorHistory.canUndo();
  $("editorRedoBtn").disabled = !editorHistory.canRedo();
}

function scheduleAutosave() {
  var dot = $("editorAutosaveDot");
  var label = $("editorAutosaveLabel");
  dot.classList.remove("saved");
  label.textContent = "Saving…";
  clearTimeout(editorAutosaveTimer);
  editorAutosaveTimer = setTimeout(function () {
    writeAutosave(extensionRoot, editorSegments);
    dot.classList.add("saved");
    label.textContent = "Saved " + new Date().toLocaleTimeString();
  }, 800);
}

async function openEditorTab() {
  if (!currentSegments.length) {
    $("editorEmptyState").style.display = "";
    $("editorWorkspace").style.display = "none";
    return;
  }
  $("editorEmptyState").style.display = "none";
  $("editorWorkspace").style.display = "";

  if (!editorSegments.length) {
    var draft = readAutosave(extensionRoot);
    if (draft && draft.segments && draft.segments.length) {
      $("editorRestoreBanner").style.display = "flex";
      $("editorRestoreMsg").textContent = "A previous editing session (" + draft.segments.length +
        " segments, saved " + new Date(draft.savedAt).toLocaleString() + ") was found. Restore it, or start fresh from the latest transcription.";
    }
    initEditorSegments();
  }

  if (editorNeedsWaveformRefresh || !editorWaveformPeaks) {
    await loadEditorAudio();
    editorNeedsWaveformRefresh = false;
  }

  renderEditorSegList();
  updateUndoRedoButtons();
}

async function loadEditorAudio() {
  var audioEl = $("editorAudioEl");
  if (!lastTranscribedAudioPath || !fs.existsSync(lastTranscribedAudioPath)) {
    $("editorKeyHint").textContent = "No audio available for playback (transcribe again to enable it). Editing still works without it.";
    editorWaveformPeaks = null;
    drawWaveform();
    return;
  }
  var wf = extractWaveformPeaks(lastTranscribedAudioPath, 600);
  if (wf) { editorWaveformPeaks = wf.peaks; editorAudioDuration = wf.durationSeconds; }
  try {
    var data = fs.readFileSync(lastTranscribedAudioPath);
    var blob = new Blob([data], { type: "audio/wav" });
    audioEl.src = URL.createObjectURL(blob);
  } catch (e) {
    $("editorKeyHint").textContent = "Couldn't load audio for playback: " + e.message;
  }
  drawWaveform();
}

function drawWaveform() {
  var canvas = $("editorWaveform");
  var ctx = canvas.getContext("2d");
  var w = canvas.width = canvas.clientWidth || 640;
  var h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!editorWaveformPeaks) return;

  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#1473e6";
  var barWidth = w / editorWaveformPeaks.length;
  editorWaveformPeaks.forEach(function (peak, i) {
    var barHeight = Math.max(1, peak * (h - 4));
    var x = i * barWidth;
    var y = (h - barHeight) / 2;
    ctx.fillRect(x, y, Math.max(1, barWidth - 0.5), barHeight);
  });
}

function seekAudioTo(t) {
  var audioEl = $("editorAudioEl");
  if (audioEl.src) audioEl.currentTime = Math.max(0, t);
  updatePlayheadVisual(t);
}

function updatePlayheadVisual(t) {
  var canvas = $("editorWaveform");
  var wrapWidth = canvas.clientWidth || 640;
  var dur = editorAudioDuration || 1;
  var x = Math.min(1, t / dur) * wrapWidth;
  $("editorPlayhead").style.left = x + "px";
  $("editorTimeDisplay").textContent = fmtTime(t) + " / " + fmtTime(dur);
}

var timelineDragState = null;

function renderTimelineTrack() {
  var track = $("editorTimelineTrack");
  if (!track) return;
  track.innerHTML = "";
  var dur = editorAudioDuration || 1;

  editorSegments.forEach(function (seg, idx) {
    var block = document.createElement("div");
    block.className = "timeline-block";
    var leftPct = Math.max(0, (seg.start / dur) * 100);
    var widthPct = Math.max(0.4, ((seg.end - seg.start) / dur) * 100);
    block.style.left = leftPct + "%";
    block.style.width = widthPct + "%";
    block.dataset.segIdx = idx;
    block.title = seg.start.toFixed(2) + "s – " + seg.end.toFixed(2) + "s";

    var label = document.createElement("div");
    label.className = "timeline-block-label";
    label.textContent = seg.text;
    block.appendChild(label);

    var leftHandle = document.createElement("div");
    leftHandle.className = "timeline-handle left";
    var rightHandle = document.createElement("div");
    rightHandle.className = "timeline-handle right";
    block.appendChild(leftHandle);
    block.appendChild(rightHandle);

    leftHandle.addEventListener("mousedown", function (e) { startTimelineDrag(e, idx, "resize-left"); });
    rightHandle.addEventListener("mousedown", function (e) { startTimelineDrag(e, idx, "resize-right"); });
    block.addEventListener("mousedown", function (e) {
      if (e.target === leftHandle || e.target === rightHandle) return;
      startTimelineDrag(e, idx, "move");
    });

    track.appendChild(block);
  });
}

function startTimelineDrag(e, segIdx, mode) {
  e.preventDefault();
  var track = $("editorTimelineTrack");
  timelineDragState = {
    segIdx: segIdx, mode: mode,
    startMouseX: e.clientX,
    origStart: editorSegments[segIdx].start,
    origEnd: editorSegments[segIdx].end,
    trackWidth: track.clientWidth || 640,
    duration: editorAudioDuration || 1
  };
  document.addEventListener("mousemove", handleTimelineDragMove);
  document.addEventListener("mouseup", handleTimelineDragEnd);
}

function handleTimelineDragMove(e) {
  if (!timelineDragState) return;
  var st = timelineDragState;
  var deltaPx = e.clientX - st.startMouseX;
  var deltaTime = (deltaPx / st.trackWidth) * st.duration;
  var seg = editorSegments[st.segIdx];

  if (st.mode === "move") {
    var dur = st.origEnd - st.origStart;
    var newStart = Math.max(0, st.origStart + deltaTime);
    var newEnd = newStart + dur;
    if (newEnd > st.duration) { newEnd = st.duration; newStart = newEnd - dur; }
    seg.start = newStart; seg.end = newEnd;
  } else if (st.mode === "resize-left") {
    seg.start = Math.max(0, Math.min(st.origEnd - 0.1, st.origStart + deltaTime));
  } else if (st.mode === "resize-right") {
    seg.end = Math.min(st.duration, Math.max(st.origStart + 0.1, st.origEnd + deltaTime));
  }
  renderTimelineTrack();
}

function handleTimelineDragEnd() {
  if (!timelineDragState) return;
  var seg = editorSegments[timelineDragState.segIdx];
  rescaleWordsToSpan(seg, seg.start, seg.end);
  timelineDragState = null;
  document.removeEventListener("mousemove", handleTimelineDragMove);
  document.removeEventListener("mouseup", handleTimelineDragEnd);
  renderTimelineTrack();
  renderEditorSegList();
  pushEditorHistory();
}

function rescaleWordsToSpan(seg, newStart, newEnd) {
  if (!seg.words || !seg.words.length) { seg.start = newStart; seg.end = newEnd; ensureWords(seg); return; }
  var oldStart = seg.words[0].start;
  var oldEnd = seg.words[seg.words.length - 1].end;
  var oldDur = (oldEnd - oldStart) || 1;
  var newDur = newEnd - newStart;
  seg.words = seg.words.map(function (w) {
    var relStart = (w.start - oldStart) / oldDur;
    var relEnd = (w.end - oldStart) / oldDur;
    return { text: w.text, start: newStart + relStart * newDur, end: newStart + relEnd * newDur };
  });
  seg.start = newStart;
  seg.end = newEnd;
}

function renderEditorSegList() {
  var list = $("editorSegList");
  list.innerHTML = "";

  editorSegments.forEach(function (seg, segIdx) {
    ensureWords(seg);
    var card = document.createElement("div");
    card.className = "editor-seg-card";
    card.dataset.segIdx = segIdx;

    var head = document.createElement("div");
    head.className = "editor-seg-head";

    var time = document.createElement("span");
    time.className = "editor-seg-time";
    time.textContent = seg.start.toFixed(2) + "s – " + seg.end.toFixed(2) + "s";

    var speaker = document.createElement("input");
    speaker.className = "editor-seg-speaker";
    speaker.placeholder = "Speaker (optional)";
    speaker.value = seg.speaker || "";
    speaker.addEventListener("change", function () {
      seg.speaker = speaker.value;
      pushEditorHistory();
    });

    var actions = document.createElement("div");
    actions.className = "editor-seg-actions";

    var mergeBtn = document.createElement("button");
    mergeBtn.type = "button";
    mergeBtn.className = "btn btn-outline btn-xs";
    mergeBtn.textContent = "Merge up";
    mergeBtn.title = "Merge with previous segment";
    mergeBtn.disabled = segIdx === 0;
    mergeBtn.addEventListener("click", function () { mergeWithPrevious(segIdx); });

    actions.appendChild(mergeBtn);

    var hookLbl = document.createElement("label");
    hookLbl.className = "editor-hook" + (seg.hook ? " is-on" : "");
    hookLbl.title = "Mark as a hook: Animated captions draws this line in the hook style";
    var hookCb = document.createElement("input");
    hookCb.type = "checkbox"; hookCb.checked = !!seg.hook;
    hookCb.addEventListener("change", function () {
      seg.hook = hookCb.checked;
      hookLbl.classList.toggle("is-on", seg.hook);
      card.classList.toggle("is-hook", seg.hook);
      var cs = currentSegments[segIdx];
      if (cs && Math.abs(cs.start - seg.start) < 0.01 && Math.abs(cs.end - seg.end) < 0.01) cs.hook = seg.hook;
      pushEditorHistory();
      try { refreshHookInfo(); } catch (e) {}
    });
    var hookTxt = document.createElement("span"); hookTxt.textContent = "Hook";
    hookLbl.appendChild(hookCb); hookLbl.appendChild(hookTxt);
    if (seg.hook) card.classList.add("is-hook");

    head.appendChild(time); head.appendChild(speaker); head.appendChild(hookLbl); head.appendChild(actions);
    card.appendChild(head);

    var wordsRow = document.createElement("div");
    wordsRow.className = "editor-words";

    seg.words.forEach(function (word, wIdx) {
      var chip = document.createElement("span");
      chip.className = "editor-word";
      if (editorSelectedBoundary && editorSelectedBoundary.segIndex === segIdx && editorSelectedBoundary.wordIndex === wIdx) {
        chip.classList.add("selected");
      }

      var input = document.createElement("input");
      input.value = word.text;
      input.size = Math.max(3, String(word.text || "").length + 1);
      input.addEventListener("input", function () { input.size = Math.max(3, input.value.length + 1); });
      input.addEventListener("change", function () {
        word.text = input.value;
        syncSegmentFromWords(seg);
        pushEditorHistory();
      });
      input.addEventListener("focus", function () { editorSelectedBoundary = { segIndex: segIdx, wordIndex: wIdx }; });

      var timeLabel = document.createElement("span");
      timeLabel.className = "editor-word-time";
      timeLabel.textContent = word.start.toFixed(2);

      chip.appendChild(input); chip.appendChild(timeLabel);
      wordsRow.appendChild(chip);

      if (wIdx < seg.words.length - 1) {
        var nudge = document.createElement("div");
        nudge.className = "editor-boundary-nudge";
        var up = document.createElement("button"); up.textContent = "+"; up.title = "Move boundary later (+0.05s)";
        var down = document.createElement("button"); down.textContent = "\u2212"; down.title = "Move boundary earlier (-0.05s)";
        up.addEventListener("click", function () { nudgeWordBoundary(segIdx, wIdx, 0.05); });
        down.addEventListener("click", function () { nudgeWordBoundary(segIdx, wIdx, -0.05); });
        nudge.appendChild(up); nudge.appendChild(down);
        wordsRow.appendChild(nudge);

        var splitBtn = document.createElement("button");
        splitBtn.type = "button";
        splitBtn.className = "btn btn-outline btn-xs";
        splitBtn.innerHTML = '<svg class="i"><use href="#i-scissors"/></svg>'; splitBtn.setAttribute("aria-label", "Split segment here");
        splitBtn.title = "Split segment here";
        splitBtn.addEventListener("click", function () { splitAt(segIdx, wIdx + 1); });
        wordsRow.appendChild(splitBtn);
      }
    });

    card.appendChild(wordsRow);
    list.appendChild(card);
  });

  renderTimelineTrack();
}

function nudgeWordBoundary(segIdx, wordIdx, delta) {
  var seg = editorSegments[segIdx];
  var w1 = seg.words[wordIdx], w2 = seg.words[wordIdx + 1];
  var newT = w1.end + delta;
  var minT = w1.start + 0.05, maxT = w2.end - 0.05;
  newT = Math.max(minT, Math.min(maxT, newT));
  w1.end = newT; w2.start = newT;
  syncSegmentFromWords(seg);
  renderEditorSegList();
  pushEditorHistory();
}

function splitAt(segIdx, wordSplitIndex) {
  var seg = editorSegments[segIdx];
  var halves = splitSegmentAtWord(seg, wordSplitIndex);
  if (!halves) return;
  editorSegments.splice(segIdx, 1, halves[0], halves[1]);
  renderEditorSegList();
  pushEditorHistory();
}

function mergeWithPrevious(segIdx) {
  if (segIdx === 0) return;
  var merged = mergeSegments(editorSegments[segIdx - 1], editorSegments[segIdx]);
  editorSegments.splice(segIdx - 1, 2, merged);
  renderEditorSegList();
  pushEditorHistory();
}

function handleEditorReplaceAll() {
  var find = $("editorFindInput").value;
  var replace = $("editorReplaceInput").value;
  if (!find) return;
  var result = findReplaceAll(editorSegments, find, replace);
  editorSegments = result.segments.map(function (s) { ensureWords(s); return s; });
  renderEditorSegList();
  pushEditorHistory();
  $("editorApplyHint").textContent = "Replaced " + result.count + " occurrence(s).";
}

function handleEditorUndo() {
  var prev = editorHistory.undo();
  if (!prev) return;
  editorSegments = prev;
  renderEditorSegList();
  updateUndoRedoButtons();
}
function handleEditorRedo() {
  var next = editorHistory.redo();
  if (!next) return;
  editorSegments = next;
  renderEditorSegList();
  updateUndoRedoButtons();
}

function handleEditorPlayPause() {
  var audioEl = $("editorAudioEl");
  if (!audioEl.src) return;
  if (audioEl.paused) { audioEl.play(); } else { audioEl.pause(); }
}

function handleEditorApply() {
  currentSegments = editorSegments.map(function (s) {
    return { id: s.id, start: s.start, end: s.end, text: s.text, speaker: s.speaker, hook: !!s.hook };
  });
  renderSegmentPreview(currentSegments);
  $("segCount").textContent = currentSegments.length;
  clearAutosave(extensionRoot);
  try { refreshHookInfo(); } catch (e) {}
  $("editorApplyHint").textContent = "Applied " + currentSegments.length + " segments. Export and placement now use the edited version.";
}

function handleEditorRestoreDraft() {
  var draft = readAutosave(extensionRoot);
  if (!draft) return;
  editorSegments = draft.segments.map(function (s) { ensureWords(s); return s; });
  editorHistory = createHistory(50);
  editorHistory.push(editorSegments);
  $("editorRestoreBanner").style.display = "none";
  renderEditorSegList();
  updateUndoRedoButtons();
}
function handleEditorDiscardDraft() {
  clearAutosave(extensionRoot);
  $("editorRestoreBanner").style.display = "none";
}

function editorKeydownHandler(e) {
  if (!$("tab-editor").classList.contains("active")) return;
  var tag = e.target && e.target.tagName;
  var mod = e.ctrlKey || e.metaKey, k = String(e.key).toLowerCase();
  var wantUndo = mod && k === "z" && !e.shiftKey, wantRedo = mod && (k === "y" || (k === "z" && e.shiftKey));
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    if (wantUndo) { e.preventDefault(); handleEditorUndo(); }
    else if (wantRedo) { e.preventDefault(); handleEditorRedo(); }
    return;
  }
  if (e.key === " ") { e.preventDefault(); handleEditorPlayPause(); }
  else if (wantUndo) { e.preventDefault(); handleEditorUndo(); }
  else if (wantRedo) { e.preventDefault(); handleEditorRedo(); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    if (!editorSelectedBoundary) return;
    e.preventDefault();
    nudgeWordBoundary(editorSelectedBoundary.segIndex, editorSelectedBoundary.wordIndex, e.key === "ArrowLeft" ? -0.05 : 0.05);
  }
  else if (e.key === "Enter") {
    if (!editorSelectedBoundary) return;
    e.preventDefault();
    splitAt(editorSelectedBoundary.segIndex, editorSelectedBoundary.wordIndex + 1);
  }
  else if (e.key === "Backspace" && editorSelectedBoundary) {
    e.preventDefault();
    mergeWithPrevious(editorSelectedBoundary.segIndex);
  }
}

function handleReset() {
  currentSegments = [];
  sourceSegments = [];
  sourceLang = { code: "si", name: "Sinhala" };
  currentSubtitleLang = "si";
  $("segmentList").innerHTML = "";
  $("segCount").textContent = "0";
  $("previewSection").style.display = "none";
  setGenerateStage("input");
  $("progressWrap").style.display = "none";
  $("successBanner").style.display = "none";
  $("errorBanner").style.display = "none";
  $("applyBanner").style.display = "none";
  $("revertAllUniBtn").style.display = "none";
  $("convAllHint").textContent = "";
  $("translateHint").textContent = "";
  updateSubtitleLangHint();
  try { window.scrollTo(0, 0); } catch (e) {}
  setProgress(0, "Starting…");
  STEP_ORDER.forEach(function (s) { markStep(s, null); });
  $("generateBtn").disabled = false;
  updateAnimWordSplitUI();
  editorSegments = [];
  editorHistory = null;
  editorSelectedBoundary = null;
  $("editorEmptyState").style.display = "";
  $("editorWorkspace").style.display = "none";
  $("editorRestoreBanner").style.display = "none";
}

async function handleGenerate() {
  var btn = $("generateBtn");
  btn.disabled = true;
  resetProgressUI();
  try { $("progressWrap").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {}
  try {
    var apiKey = loadApiKey() || $("apiKey").value.trim();
    var useLocal = currentEngine === "local";
    var useEleven = currentEngine === "elevenlabs";
    var elevenKey = useEleven ? elevenLoadKey() : "";
    if (useEleven) {
      if (!elevenKey) {
        showErrorBanner({ error: "Add your ElevenLabs API key in Settings > ElevenLabs API key first. Or switch “Transcribe with” to Gemini or Free offline." });
        btn.disabled = false; return;
      }
    } else if (useLocal) {
      if (!localAiReady()) {
        showErrorBanner({ error: "Free offline transcription isn't downloaded yet. Open Settings > Free offline transcription and press Download (one time, about 280 MB)." });
        btn.disabled = false; return;
      }
      var srcPick = selectedSourceLang();
      if (!localAiModelKnows(localAiInstalledModel(), srcPick.code)) {
        showErrorBanner({ error: "The installed offline model understands Sinhala only. In Settings > Free offline transcription, switch to an \u201cAny language\u201d model, or use Gemini." });
        btn.disabled = false; return;
      }
    } else if (!apiKey) { showErrorBanner({ error: "Add your Gemini API key in the Settings tab first. Or switch \u201cTranscribe with\u201d to Free offline." }); btn.disabled = false; return; }

    var check = await callJsx("ppHasActiveSequence()");
    if (!check.ok) { showErrorBanner(check); btn.disabled = false; return; }

    var presetPath = presetDestPath();
    if (!presetExists()) {
      showErrorBanner({ error: "No audio export preset. Open Settings and run Find under Audio preset." });
      btn.disabled = false; return;
    }

    markStep("export", "active");
    setProgress(10, "Exporting audio from timeline…");
    var sourceVal = currentAudioSource;
    var audioPath = path.join(os.tmpdir(), "sinhala_audio_" + Date.now() + ".wav");
    var timelineOffset = 0;
    var exp;

    if (sourceVal === "selection") {
      var sel = await callJsx("ppGetSelectionRange()");
      if (!sel.ok || !sel.hasSelection) {
        markStep("export", null);
        showErrorBanner({ error: "No clip is selected on the timeline. Click a clip first, or choose 'Entire Sequence'." });
        btn.disabled = false; return;
      }
      timelineOffset = sel.start;
      setProgress(15, "Exporting selected clip (" + (sel.end - sel.start).toFixed(1) + "s)…");
      exp = await callJsx("ppExportAudioRange('" + esc(audioPath) + "','" + esc(presetPath) + "',-1," + sel.start + "," + sel.end + ")");
    } else if (sourceVal === "inout") {
      if (audioInPoint === null || audioOutPoint === null || audioOutPoint <= audioInPoint) {
        markStep("export", null);
        showErrorBanner({ error: "Set both a valid In point and Out point first (Out must come after In)." });
        btn.disabled = false; return;
      }
      timelineOffset = audioInPoint;
      setProgress(15, "Exporting In/Out range (" + (audioOutPoint - audioInPoint).toFixed(1) + "s)…");
      exp = await callJsx("ppExportAudioRange('" + esc(audioPath) + "','" + esc(presetPath) + "',-1," + audioInPoint + "," + audioOutPoint + ")");
    } else {
      var trackIndex = parseInt(sourceVal, 10);
      exp = await callJsx("ppExportAudioTrack('" + esc(audioPath) + "','" + esc(presetPath) + "'," + trackIndex + ")");
    }
    if (!exp.ok) { markStep("export", null); showErrorBanner(exp); btn.disabled = false; return; }
    markStep("export", "done");
    setProgress(35, "Audio exported.");

    var actualAudioDuration = readWavDurationSeconds(audioPath);

    markStep("upload", "active");
    var engineLabel = useLocal ? "free offline engine" : useEleven ? "ElevenLabs" : "Gemini";
    setProgress(45, useLocal ? "Transcribing on this computer…" : "Sending audio to " + engineLabel + "…");
    var lineSettings = getLineBreakSettings();
    var model = $("modelSelect").value;
    var smartMode = $("smartTranscribeToggle").checked;
    var chosenSource = selectedSourceLang();
    var chosenTarget = selectedTargetLang();

    if (useLocal || useEleven) smartMode = false;
    await new Promise(function (resolve) {
      var engineOpts = { apiKey: apiKey, model: model, sourceLanguage: (chosenSource.code === SOURCE_AUTO.code ? "auto" : chosenSource.name), exactModel: (sttModelMode === "manual" ? selectedSttModel : null), audioFilePath: audioPath, mimeType: "audio/wav",
          maxCharsPerLine: lineSettings.maxCharsPerLine, lineMode: lineSettings.mode, wordsPerLine: lineSettings.wordsPerLine,
          smart: smartMode,
          onPhase: function (phase) {
            if (phase === "uploading") { setProgress(55, useLocal ? "Transcribing on this computer…" : useEleven ? "Uploading to ElevenLabs…" : (smartMode ? "Transcribing (smart mode) with Gemini…" : "Transcribing with Gemini…")); }
            if (phase === "parsing") { markStep("upload", "done"); markStep("parse", "active"); setProgress(85, "Building subtitle segments…"); }
          },
          onProgress: function (m) {
            $("progressLabel").textContent = m;
            var pm = (useLocal || useEleven) && /(\d+)%\s*$/.exec(m);
            if (pm) { var pc = 55 + Math.round(30 * (+pm[1]) / 100); $("progressFill").style.width = pc + "%"; $("progressPct").textContent = pc + "%"; }
          }
        };
      var onSegs = function (segs, info) {
          markStep("parse", "done");

          var heard = (chosenSource.code === SOURCE_AUTO.code)
            ? (subtitleLangByName(info && info.language) || { code: "und", name: (info && info.language) || "the spoken language" })
            : chosenSource;
          sourceLang = heard;
          var targetLang = (chosenTarget.code === TARGET_SAME.code) ? heard : chosenTarget;

          var rescaleInfo = { rescaled: false };
          if (actualAudioDuration && !useLocal && !useEleven) {
            var rr = rescaleSegmentsToDuration(segs, actualAudioDuration);
            segs = rr.segments;
            rescaleInfo = rr;
          }

          if (timelineOffset > 0) {
            segs = segs.map(function (s) {
              return { id: s.id, start: s.start + timelineOffset, end: s.end + timelineOffset, text: s.text };
            });
          }

          sourceSegments = segs.map(function (s) { return { id: s.id, start: s.start, end: s.end, text: s.text }; });

          try {
            var stableAudioPath = path.join(os.tmpdir(), "sinhala_editor_audio.wav");
            fs.copyFileSync(audioPath, stableAudioPath);
            fs.unlinkSync(audioPath);
            lastTranscribedAudioPath = stableAudioPath;
            editorNeedsWaveformRefresh = true;
            editorSegments = [];
            editorHistory = null;
            clearAutosave(extensionRoot);
          } catch (e) { try { fs.unlinkSync(audioPath); } catch (e2) {} }

          function finish(finalSegs, lang, translateError) {
            setProgress(100, "Done");
            currentSegments = finalSegs;
            currentSubtitleLang = lang.code;
            $("revertAllUniBtn").style.display = "none";
            $("convAllHint").textContent = "";
            $("translateHint").textContent = "";
            renderSegmentPreview(finalSegs);
            $("segCount").textContent = finalSegs.length;
            $("previewSection").style.display = "";
            setGenerateStage("results");
            refreshAnimationLibrary();
            updateAnimWordSplitUI();
            setTimeout(function () {
              if (translateError) {
                showErrorBanner({ error: "Transcription finished, but translating to " + targetLang.name + " failed: " + translateError.message +
                  " The " + heard.name + " subtitles are loaded below. Pick the language and click \"Translate to selected language\" to retry." });
                return;
              }
              var lineDesc = lineSettings.mode === "words" ? (lineSettings.wordsPerLine + " words/line") : (lineSettings.maxCharsPerLine + " chars/line");
              var syncNote = rescaleInfo.rescaled
                ? (" Timing was auto-corrected to match the real audio length (Gemini's own estimate was off by " + Math.abs(Math.round((1 - 1 / rescaleInfo.scale) * 100)) + "%).")
                : "";
              var translated = (lang.code !== heard.code);
              var langNote = translated
                ? (" Translated from " + heard.name + " to " + lang.name + ". Set a caption font that supports " + lang.name + " in Window > Captions.")
                : (lang.code === "si" ? "" : (" Language: " + lang.name + ". Set a caption font that supports it in Window > Captions."));
              showSuccess(translated ? "Subtitles ready in " + lang.name : "Transcription complete",
                finalSegs.length + " subtitle segments ready (" + (useLocal || useEleven ? engineLabel : (smartMode ? "smart mode" : "literal mode")) + ", " + lineDesc + ")." + langNote + syncNote + " Review the text, then add it to the timeline.");
            }, 400);
            resolve();
          }

          if (targetLang.code === heard.code) { finish(segs, heard, null); return; }
          if (!apiKey) { finish(segs, heard, new Error("translation uses Gemini, so it needs a Gemini API key (Settings)")); return; }

          markStep("translate", "active");
          setProgress(90, "Translating to " + targetLang.name + "…");
          translateSegments(
            { apiKey: apiKey, model: model, exactModel: (sttModelMode === "manual" ? selectedSttModel : null),
              segments: segs, fromLanguage: heard.name, toLanguage: targetLang.name, toCode: targetLang.code,
              onProgress: function (m) { $("progressLabel").textContent = m; } },
            function (translations) {
              markStep("translate", "done");
              finish(segs.map(function (s, i) { return { id: s.id, start: s.start, end: s.end, text: translations[i], isFM: false }; }), targetLang, null);
            },
            function (err) {
              markStep("translate", null);
              finish(segs, heard, err);
            }
          );
        };
      var onErr = function (err) { showErrorBanner({ error: err.message }); resolve(); };
      if (useEleven) {
        engineOpts.apiKey = elevenKey;
        engineOpts.languageCode = chosenSource.code === SOURCE_AUTO.code ? "" : chosenSource.code;
        elevenTranscribe(engineOpts, onSegs, onErr);
      } else if (useLocal) {
        engineOpts.languageCode = chosenSource.code === SOURCE_AUTO.code ? "" : chosenSource.code;
        localTranscribe(engineOpts, onSegs, onErr);
      }
      else transcribeAudio(engineOpts, onSegs, onErr);
    });
  } catch (err) {
    showErrorBanner({ error: err.message });
  } finally {
    btn.disabled = false;
  }
}

function renderSegmentPreview(segments) {
  var list = $("segmentList");
  list.innerHTML = "";
  segments.forEach(function (seg, idx) {
    var row = document.createElement("div"); row.className = "segment-row";
    var time = document.createElement("div"); time.className = "time";
    time.textContent = seg.start.toFixed(1) + "s\n" + seg.end.toFixed(1) + "s";
    var col = document.createElement("div"); col.className = "segment-col";
    var ta = document.createElement("textarea"); ta.value = seg.text; ta.rows = 2;
    if (seg.isFM) ta.style.fontFamily = "'FMAbhaya','FM Abhaya',monospace";
    ta.addEventListener("input", function (e) { currentSegments[idx].text = e.target.value; updateLineBreakPreviewFor(idx); });
    var wrapPreview = document.createElement("div");
    wrapPreview.className = "line-preview";
    wrapPreview.id = "linePreview_" + idx;
    col.appendChild(ta); col.appendChild(wrapPreview);
    row.appendChild(time); row.appendChild(col); list.appendChild(row);
  });
  updateAllLineBreakPreviews();
}

function updateLineBreakPreviewFor(idx) {
  var el = $("linePreview_" + idx);
  if (!el || !currentSegments[idx]) return;
  var seg = currentSegments[idx];
  var s = getLineBreakSettings();

  if (!seg.text || !seg.text.trim()) { el.innerHTML = ""; return; }

  if (s.mode === "words") {
    var wordCount = seg.text.trim().split(/\s+/).filter(Boolean).length;
    var maxPerCue = s.wordsPerLine * 2;
    if (wordCount > maxPerCue) {
      var cueCount = Math.ceil(wordCount / maxPerCue);
      el.innerHTML = '<span class="line-preview-label">Will become ' + cueCount + ' cues, ' + s.wordsPerLine + ' words/line:</span>';
      var firstChunk = seg.text.trim().split(/\s+/).slice(0, maxPerCue).join(" ");
      el.innerHTML += wrapByWordCount(firstChunk, s.wordsPerLine).split("\n").map(function (l) {
        return '<div class="line-preview-line">' + escapeHtml(l) + '</div>';
      }).join("") + '<span class="line-preview-label">…and more</span>';
    } else {
      el.innerHTML = wrapByWordCount(seg.text, s.wordsPerLine).split("\n").map(function (l) {
        return '<div class="line-preview-line">' + escapeHtml(l) + '</div>';
      }).join("");
    }
  } else {
    el.innerHTML = wrapSinhalaText(seg.text, s.maxCharsPerLine).split("\n").map(function (l) {
      return '<div class="line-preview-line">' + escapeHtml(l) + '</div>';
    }).join("");
  }
}

function updateAllLineBreakPreviews() {
  currentSegments.forEach(function (s, i) { updateLineBreakPreviewFor(i); });
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function handleConvertAllFm() {
  if (!currentSegments.length) return;
  if (currentSubtitleLang !== "si") {
    $("convAllHint").textContent = "FM Abhaya is a Sinhala font. Switch the subtitles back to Sinhala first.";
    return;
  }
  currentSegments = currentSegments.map(function (s) {
    var uni = (s.uniText != null) ? s.uniText : s.text;
    return {
      id: s.id, start: s.start, end: s.end,
      uniText: uni,
      text: unicodeToFM(uni),
      isFM: true, hook: !!s.hook
    };
  });
  renderSegmentPreview(currentSegments);
  $("revertAllUniBtn").style.display = "";
  $("convAllHint").textContent = "All " + currentSegments.length + " segments converted to FM Abhaya. Install the FM Abhaya font so captions render correctly.";
}

function handleRevertAllUni() {
  if (!currentSegments.length) return;
  currentSegments = currentSegments.map(function (s) {
    return {
      id: s.id, start: s.start, end: s.end,
      text: (s.uniText != null) ? s.uniText : s.text,
      isFM: false, hook: !!s.hook
    };
  });
  renderSegmentPreview(currentSegments);
  $("revertAllUniBtn").style.display = "none";
  $("convAllHint").textContent = "Segments restored to Sinhala Unicode.";
}

function handleTranslateToTarget() {
  var hint = $("translateHint");
  hint.classList.remove("error");
  if (!sourceSegments.length) { hint.textContent = "Transcribe the audio first."; hint.classList.add("error"); return; }
  var apiKey = loadApiKey();
  if (!apiKey) { hint.textContent = "Add your Gemini API key in the Settings tab first."; hint.classList.add("error"); return; }

  if (currentSubtitleLang === sourceLang.code && !currentSegments.some(function (s) { return s.isFM; })) {
    sourceSegments = currentSegments.map(function (s) { return { id: s.id, start: s.start, end: s.end, text: s.text }; });
  }

  var picked = selectedTargetLang();
  var lang = (picked.code === TARGET_SAME.code) ? sourceLang : picked;
  function show(segs, code) {
    currentSegments = segs;
    currentSubtitleLang = code;
    $("revertAllUniBtn").style.display = "none";
    $("convAllHint").textContent = "";
    renderSegmentPreview(currentSegments);
    $("segCount").textContent = currentSegments.length;
  }

  if (lang.code === sourceLang.code) {
    show(sourceSegments.map(function (s) { return { id: s.id, start: s.start, end: s.end, text: s.text, isFM: false }; }), sourceLang.code);
    hint.textContent = "Showing the original " + sourceLang.name + " subtitles.";
    return;
  }

  var btn = $("translateTargetBtn");
  btn.disabled = true;
  var origLabel = btn.textContent;
  btn.textContent = "Translating…";
  hint.textContent = "";

  translateSegments(
    { apiKey: apiKey, model: $("modelSelect").value, exactModel: (sttModelMode === "manual" ? selectedSttModel : null),
      segments: sourceSegments, fromLanguage: sourceLang.name, toLanguage: lang.name, toCode: lang.code,
      onProgress: function (m) { hint.textContent = m; } },
    function (translations) {
      show(sourceSegments.map(function (s, i) { return { id: s.id, start: s.start, end: s.end, text: translations[i], isFM: false }; }), lang.code);
      hint.textContent = "Translated " + translations.length + " segments to " + lang.name + ". Set a caption font that supports " + lang.name + " in Window > Captions.";
      btn.disabled = false; btn.textContent = origLabel;
    },
    function (err) {
      hint.textContent = "Error: " + err.message;
      hint.classList.add("error");
      btn.disabled = false; btn.textContent = origLabel;
    }
  );
}

function srtFileName() {
  var tag = (currentSubtitleLang === "si") ? "sinhala" : currentSubtitleLang.replace(/[^A-Za-z0-9-]/g, "");
  return tag + "_subtitles_" + Date.now() + ".srt";
}
function writeSrt(destPath) {
  var lineSettings = getLineBreakSettings();
  var built = segmentsToSrt(currentSegments, lineSettings);
  fs.writeFileSync(destPath, Buffer.from(built.srt, "utf8"));
  return built;
}
function showApply(msg, isError) {
  $("applyBanner").style.display = "";
  $("applyMsg").textContent = msg;
  $("applyBanner").className = "notice " + (isError ? "notice-negative" : "notice-info");
}

async function handleApply() {
  try {
    if (!currentSegments.length) { showApply("Nothing to apply yet.", true); return; }
    var srtName = srtFileName();
    var srtPath = path.join(os.tmpdir(), srtName);
    showApply("Validating & writing SRT…", false);
    var built = writeSrt(srtPath);
    var r = await callJsx("ppCreateCaptionTrack('" + esc(srtPath) + "','" + esc(srtName) + "')");
    if (!r.ok) {
      var m = r.error || "Failed."; if (r.code && ERROR_HINTS[r.code]) m += "  " + ERROR_HINTS[r.code];
      showApply(m, true); return;
    }
    var warn = built.warnings.length ? (" (auto-fixed " + built.warnings.length + " timing issue" + (built.warnings.length === 1 ? "" : "s") + ")") : "";
    setGenerateStage("applied");
    showApply("Caption track added with " + built.count + " cues" + warn + ". Set the caption font " + (HOST.isResolve ? "in the Inspector with the subtitle track selected" : "in Window > Captions") + " (" + (currentSubtitleLang === "si" ? "use a Sinhala Unicode font like Noto Sans Sinhala" : "use a font that supports " + subtitleLangByCode(currentSubtitleLang).name) + ").", false);
  } catch (err) { showApply("Error: " + err.message, true); }
}

async function handleExportSrt() {
  try {
    if (!currentSegments.length) { showApply("Nothing to export yet.", true); return; }
    var d = await callJsx("ppGetDesktopPath()");
    var dir = d.ok ? d.path : os.homedir();
    var dest = path.join(dir, srtFileName());
    var built = writeSrt(dest);
    showApply("Saved " + built.count + " cues to: " + dest, false);
  } catch (err) { showApply("Error: " + err.message, true); }
}

function presetDestPath() {
  return path.join(extensionRoot, "assets", "audio_wav_48k_16bit.epr");
}
function presetExists() { return HOST.isResolve || fs.existsSync(presetDestPath()); }

function refreshPresetState() {
  try { refreshSetupChecklist(); } catch (e) {}
  var el = $("presetState");
  if (presetExists()) {
    el.textContent = "Audio preset ready.";
    el.style.color = "rgb(var(--c-ok))";
  } else {
    el.textContent = "No audio preset yet. Run Find under Audio preset.";
    el.style.color = "rgb(var(--c-warn))";
  }
}

async function handleFindPreset() {
  var el = $("presetState");
  el.style.color = "rgb(var(--c-muted))";
  el.textContent = "Scanning your Premiere / Media Encoder presets…";
  var r = await callJsx("ppFindAudioPresets()");
  if (!r.ok) { el.textContent = "Scan failed: " + r.error; el.style.color = "rgb(var(--c-err))"; return; }

  if (!r.presets.length) {
    el.textContent = "No audio presets found. Create one in the Export panel (Waveform Audio, no video), then click Find again.";
    el.style.color = "rgb(var(--c-warn))";
    $("presetPickWrap").style.display = "none";
    $("usePresetBtn").style.display = "none";
    return;
  }

  if (r.presets.length === 1) {
    await installPreset(r.presets[0].path, r.presets[0].name);
    return;
  }
  var sel = $("presetPick");
  sel.innerHTML = "";
  r.presets.forEach(function (p) {
    var o = document.createElement("option");
    o.value = p.path; o.textContent = p.name;
    sel.appendChild(o);
  });
  $("presetPickWrap").style.display = "";
  $("usePresetBtn").style.display = "";
  el.textContent = "Found " + r.presets.length + " audio preset(s). Pick one below.";
  el.style.color = "rgb(var(--c-muted))";
}

async function installPreset(srcPath, srcName) {
  var el = $("presetState");
  el.textContent = "Installing " + (srcName || "preset") + "…";
  var r = await callJsx("ppInstallPreset('" + esc(srcPath) + "','" + esc(presetDestPath()) + "')");
  if (r.ok) { refreshPresetState(); el.textContent = "Installed: " + (srcName || "") + ". Ready to transcribe."; el.style.color = "rgb(var(--c-ok))"; }
  else { el.textContent = "Install failed: " + r.error; el.style.color = "rgb(var(--c-err))"; }
}

async function handleUseSelectedPreset() {
  var sel = $("presetPick");
  if (!sel.value) return;
  var name = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : "";
  await installPreset(sel.value, name);
}

async function handleOpenAssets() {
  var assetsPath = path.join(extensionRoot, "assets");
  await callJsx("ppOpenFolder('" + esc(assetsPath) + "')");
}

async function handleTestKey() {
  var key = $("apiKey").value.trim() || loadApiKey();
  if (!key) { $("keyStatus").textContent = "Enter a key first."; return; }
  $("keyStatus").textContent = "Testing key & finding a working model…";
  testGeminiKey(key, $("modelSelect").value,
    function (chosen) { $("keyStatus").textContent = "Key works. Model: " + chosen; },
    function (err) { $("keyStatus").textContent = err.message; });
}

function handleDiagnose() {
  var key = $("apiKey").value.trim() || loadApiKey();
  var out = $("diagOut");
  out.style.display = "";
  if (!key) { out.textContent = "Enter a key first."; return; }
  out.textContent = "Querying your account's models…";
  diagnoseModels(key, $("modelSelect").value,
    function (info) {
      var txt = "Models your key can use for generateContent (" + info.all.length + "):\n" +
        info.all.join("\n") +
        "\n\nOrder the plugin will try:\n" + info.candidates.slice(0, 8).join(" > ") +
        "\n\n(Busy, out-of-quota and slow models are skipped automatically and avoided for a while; the last model that worked is tried first.)";
      out.textContent = txt;
    },
    function (err) { out.textContent = err.message; });
}

function handleConvert() {
  var input = $("uniInput").value;
  $("fmOutput").value = unicodeToFM(input);
}
function handleCopyFm() {
  var text = $("fmOutput").value || "";
  if (!text) return;
  try { require("uxp"); } catch (e) {}
  var ta = $("fmOutput");
  ta.removeAttribute("readonly");
  ta.select();
  try { document.execCommand("copy"); } catch (e) {}
  ta.setAttribute("readonly", "readonly");
  var b = $("copyFmBtn"); var old = b.textContent;
  b.textContent = "Copied"; setTimeout(function () { b.textContent = old; }, 900);
}
function handleClearConv() {
  $("uniInput").value = ""; $("fmOutput").value = "";
  $("gfxBanner").style.display = "none";
}
function showGfx(msg, isError) {
  $("gfxBanner").style.display = "";
  $("gfxMsg").textContent = msg;
  $("gfxBanner").className = "notice " + (isError ? "notice-negative" : "notice-info");
}
function templateMogrtPath() {
  return path.join(extensionRoot, "assets", "text_template.mogrt");
}
function refreshTemplateStatus() {
  var el = $("tmplStatus");
  if (!el) return;
  if (fs.existsSync(templateMogrtPath())) {
    el.textContent = "Text template found.";
    el.className = "tmpl-status ok";
  } else {
    el.textContent = "No text template. Add assets/text_template.mogrt; until then the button copies the FM text.";
    el.className = "tmpl-status miss";
  }
}
async function handleOpenAssets2() {
  var assetsPath = path.join(extensionRoot, "assets");
  await callJsx("ppOpenFolder('" + esc(assetsPath) + "')");
}
function handleGetTemplate() {
  cs.openURLInDefaultBrowser("https://mixkit.co/free-premiere-pro-templates/title/");
  showGfx("Opened Mixkit's free title templates. Download a simple text/title .mogrt, rename it to 'text_template.mogrt', and drop it in the assets folder (button above). Then click 'Add Text Object' again.", false);
}

async function handleAddGraphic() {
  var text = $("fmOutput").value || "";
  var vTrack = parseInt($("gfxTrack").value, 10) || 0;
  var dur = parseInt($("gfxDuration").value, 10) || 4;
  var mogrtPath = templateMogrtPath();
  if (!HOST.isResolve && !fs.existsSync(mogrtPath)) {
    try {
      var ta = $("fmOutput"); ta.removeAttribute("readonly"); ta.select();
      document.execCommand("copy"); ta.setAttribute("readonly", "readonly");
    } catch (e) {}
    showGfx("No text template found. The FM text was copied to the clipboard: paste it with the Type Tool (T), or add assets/text_template.mogrt to insert titles directly.", true);
    return;
  }
  showGfx("Adding text object to timeline…", false);
  var r = await callJsx("ppAddGraphicText('" + esc(mogrtPath) + "','" + esc(text) + "'," + vTrack + ",-1," + dur + ")");
  if (!r.ok) { showGfx(r.error || "Failed to add text object.", true); return; }
  if (r.warn) { showGfx(r.error, false); return; }
  showGfx("Text object added to V" + (vTrack + 1) + " at the playhead. Make sure the FM Abhaya font is installed so it renders correctly.", false);
}

var animTemplates = [];
var selectedAnimIndex = null;

function guessAnimIcon(name) {
  var n = name.toLowerCase();
  if (/pop|bounce|scale/.test(n)) return _animSvg("pop");
  if (/slide|swipe|push/.test(n)) return _animSvg("right");
  if (/fade|dissolve/.test(n)) return _animSvg("fade");
  if (/karaoke|word|highlight/.test(n)) return _animSvg("words");
  if (/type|write|typewriter/.test(n)) return _animSvg("type");
  if (/glitch|shake/.test(n)) return _animSvg("shake");
  if (/spin|rotate/.test(n)) return _animSvg("swing");
  if (/zoom/.test(n)) return _animSvg("zoomIn");
  return _animSvg("clip");
}

var _ANIM_PATHS = {
  none: "M4 9h10",
  cut: "M5 4l8 10M13 4L5 14",
  fade: "M3 4h2v10H3zM8 4h2v10H8M13 4h2v10",
  up: "M9 15V3M4 8l5-5 5 5",
  down: "M9 3v12M4 10l5 5 5-5",
  right: "M3 9h12M10 4l5 5-5 5",
  zoomIn: "M2 6V2h4M12 2h4v4M16 12v4h-4M6 16H2v-4M6 6h6v6H6z",
  zoomOut: "M2 2h14v14H2zM7 7h4v4H7z",
  pop: "M9 1v4M9 13v4M1 9h4M13 9h4M3.5 3.5l2.5 2.5M12 12l2.5 2.5M14.5 3.5L12 6M6 12l-2.5 2.5",
  bounce: "M2 16h14M2.5 15C3.5 3 7.5 3 8.5 15M8.5 15c.8-7 3.7-7 4.5 0M13 15c.4-3 1.6-3 2 0",
  swing: "M14 9a5 5 0 1 1-1.5-3.5M13 2v4H9",
  pulse: "M1 9h4l2-5 4 10 2-5h4",
  breathe: "M9 5a4 4 0 1 1 0 8 4 4 0 1 1 0-8M9 1.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 1 1 0-15",
  float: "M2 13c2.3-2 4.7 2 7 0s4.7-2 7 0M9 10V3M6 6l3-3 3 3",
  wiggle: "M1 9c2-5 3-5 4 0s2 5 4 0 2-5 4 0 2 5 4 0",
  shake: "M2 9l3-5 3 10 3-10 3 10 2-5",
  words: "M2 6h14M2 12h8",
  type: "M3 14h12M5 4h8M9 4v8",
  clip: "M2 3h14v12H2zM2 6h14M2 12h14M6 3v3M12 3v3M6 12v3M12 12v3"
};
function _animSvg(kind) {
  return '<svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" stroke-linejoin="miter"><path d="' + (_ANIM_PATHS[kind] || _ANIM_PATHS.clip) + '"/></svg>';
}

async function refreshAnimationLibrary() {
  var gallery = $("animGallery");
  var hint = $("animLibHint");
  var r = await callJsx("ppListAnimationTemplates('" + esc(extensionRoot) + "')");
  if (!r.ok) {
    hint.textContent = "Couldn't scan the animation library: " + (r.error || "unknown error.");
    hint.classList.add("error");
    return;
  }
  animTemplates = r.templates || [];
  selectedAnimIndex = animTemplates.length ? 0 : null;
  renderAnimGallery();
  _updateMogrtStage();

  if (!animTemplates.length) {
    hint.textContent = "No animation templates yet. Drop your animated .mogrt files into the extension's assets/animations folder, then click ⟳.";
    hint.classList.remove("error");
    return;
  }
  hint.textContent = "Found " + animTemplates.length + " animation" + (animTemplates.length === 1 ? "" : "s") + ". Tap one to select it.";
  hint.classList.remove("error");
}

function renderAnimGallery() {
  var gallery = $("animGallery");
  gallery.innerHTML = "";

  if (!animTemplates.length) {
    var empty = document.createElement("div");
    empty.className = "anim-gallery-empty";
    empty.textContent = "No animations found. Add .mogrt files to assets/animations, then rescan.";
    gallery.appendChild(empty);
    return;
  }

  animTemplates.forEach(function (t, i) {
    var card = document.createElement("button");
    card.type = "button";
    card.className = "anim-card" + (i === selectedAnimIndex ? " selected" : "");
    card.innerHTML =
      '<div class="anim-card-ico">' + guessAnimIcon(t.name) + '</div>' +
      '<div class="anim-card-name">' + t.name.replace(/&/g, "&amp;").replace(/</g, "&lt;") + '</div>';
    card.addEventListener("click", function () {
      selectedAnimIndex = i;
      renderAnimGallery();
      _updateMogrtStage();
    });
    gallery.appendChild(card);
  });
}

function updateAnimWordSplitUI() {
  var on = $("animWordSplitToggle").checked;
  $("animWordsPerClipRow").style.display = on ? "block" : "none";
  var preview = $("animWordSplitPreview");
  var noSegHint = $("animNoSegmentsHint");
  if (noSegHint) noSegHint.style.display = currentSegments.length ? "none" : "block";
  try { if (typeof renderStylePreview === "function" && $("stylePreview")) renderStylePreview(); } catch (e) {}
  if (!on || !currentSegments.length) { preview.textContent = ""; return; }

  var wordsPerClip = parseInt($("animWordsPerClip").value, 10) || 4;
  var result = splitSegmentsForWordsPerLine(currentSegments, wordsPerClip, 1);
  preview.textContent = currentSegments.length + " segments, " + result.length + " animated clips at " + wordsPerClip + " words each.";
}

function _animStatusIntoView() { try { $("animStatus").scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) {} }
function animShowError(msg) {
  setTimeout(_animStatusIntoView, 0);
  $("animProgressWrap").style.display = "none";
  $("animErrorBanner").style.display = "flex";
  $("animErrorMsg").textContent = msg;
  $("animSuccessBanner").style.display = "none";
  $("animStopBanner").style.display = "none";
}
function animShowStopped(msg) {
  setTimeout(_animStatusIntoView, 0);
  $("animProgressWrap").style.display = "none";
  $("animStopBanner").style.display = "flex";
  $("animStopMsg").textContent = msg;
  $("animErrorBanner").style.display = "none";
  $("animSuccessBanner").style.display = "none";
}
function animShowSuccess(msg, title) {
  setTimeout(_animStatusIntoView, 0);
  if ($("animSuccessTitle")) $("animSuccessTitle").textContent = title || "Animated captions added";
  $("animProgressWrap").style.display = "none";
  $("animSuccessBanner").style.display = "flex";
  $("animSuccessMsg").textContent = msg;
  $("animErrorBanner").style.display = "none";
  $("animStopBanner").style.display = "none";
}

var _animRun = null;
function _animBegin() {
  _animRun = { cancel: false };
  var b = $("addAnimBtn");
  b.classList.add("is-stop");
  if (b.firstChild && b.firstChild.nodeType === 3) b.firstChild.nodeValue = "Stop";
  b.title = "Stop placing captions (the ones already placed stay on the timeline)";
  return _animRun;
}
function _animEnd() {
  _animRun = null;
  var b = $("addAnimBtn");
  b.classList.remove("is-stop"); b.disabled = false; b.title = "";
  if (b.firstChild && b.firstChild.nodeType === 3) b.firstChild.nodeValue = "Add to timeline";
}
function _animStopClicked() {
  if (!_animRun) return;
  _animRun.cancel = true;
  var b = $("addAnimBtn");
  if (b.firstChild && b.firstChild.nodeType === 3) b.firstChild.nodeValue = "Stopping…";
  b.disabled = true;
  $("animProgressLabel").textContent = "Stopping after the current step…";
}
function _animStoppedMsg(placed, total, vTrack, what) {
  return (placed
    ? "Placed " + placed + " of " + total + " " + what + " on V" + (vTrack + 1) + ". The rest weren't added. To remove them, select those clips on V" + (vTrack + 1) + " and press Delete."
    : "Nothing was placed on the timeline.");
}

async function handleAddAnimatedSubtitles() {
  if (!currentSegments.length) { animShowError("Transcribe something first. No segments to place."); return; }
  if (_capSource === "styled") { await handleAddStyledCaptions(); return; }
  if (selectedAnimIndex === null || !animTemplates[selectedAnimIndex]) { animShowError("Pick an animation from the gallery first."); return; }
  var template = animTemplates[selectedAnimIndex];
  var vTrack = parseInt($("animTrack").value, 10) || 0;
  var btn = $("addAnimBtn");

  var style = currentTextStyle();
  var mogrtHooks = typeof csHookById === "function" ? currentSegments.filter(function (s) { return s.hook; }) : [];
  var srcSegs = mogrtHooks.length ? currentSegments.filter(function (s) { return !s.hook; }) : currentSegments;
  var baseSegments = style ? srcSegs.map(function (s) { return { id: s.id, start: s.start, end: s.end, text: (s.uniText != null ? s.uniText : s.text) }; }) : srcSegs;
  var clipSegments = baseSegments;
  if ($("animWordSplitToggle").checked) {
    var wordsPerClip = parseInt($("animWordsPerClip").value, 10) || 4;
    clipSegments = splitSegmentsForWordsPerLine(baseSegments, wordsPerClip, 1);
  }

  $("animErrorBanner").style.display = "none";
  $("animSuccessBanner").style.display = "none";
  $("animProgressWrap").style.display = ""; $("animStopBanner").style.display = "none";
  $("animProgressLabel").textContent = "Placing " + clipSegments.length + " animated clips (" + template.name + ")…";
  _animStatusIntoView();

  var motionOn = animAnyOn();
  var segmentsPayload = clipSegments.map(function (s) {
    var o = { start: s.start, end: s.end, text: s.text };
    if (style) { var st = styledText(s.text, style); o.text = st.text; o.runs = st.runs; }
    if (motionOn) o.motion = currentMotion(s.end - s.start, false);
    return o;
  });
  var styleJson = style ? JSON.stringify({ size: style.size || 0, bold: style.bold, italic: style.italic, caps: style.caps, color: style.color || null }) : "";

  var run = _animBegin();
  var r = { ok: false, placed: 0, total: segmentsPayload.length, textFailed: 0, textDebug: [], failed: [], motionWarn: "" };
  try {
    for (var bi = 0; bi < segmentsPayload.length; bi += 8) {
      if (run.cancel) break;
      $("animProgressLabel").textContent = "Placing animated clips (" + template.name + ")… " + Math.min(bi + 8, segmentsPayload.length) + " / " + segmentsPayload.length;
      var part = segmentsPayload.slice(bi, bi + 8);
      var rb = await callJsx("ppAddAnimatedSubtitles('" + esc(template.path) + "','" + esc(JSON.stringify(part)) + "'," + vTrack + ",'" + esc(styleJson) + "','" + esc(JSON.stringify({ on: motionOn })) + "')");
      if (!rb.ok && !rb.placed && !r.placed) { r.error = rb.error; break; }
      r.placed += rb.placed || 0;
      r.textFailed += rb.textFailed || 0;
      if (rb.textDebug && rb.textDebug.length && !r.textDebug.length) r.textDebug = rb.textDebug;
      (rb.failed || []).forEach(function (f) { r.failed.push({ index: f.index + bi, error: f.error }); });
      if (rb.motionWarn && !r.motionWarn) r.motionWarn = rb.motionWarn;
    }
  } finally { _animEnd(); }
  r.ok = r.placed > 0;
  if (run.cancel) { animShowStopped(_animStoppedMsg(r.placed, r.total, vTrack, "clips")); return; }

  if (!r.ok && (!r.placed || r.placed === 0) && !(mogrtHooks.length && !segmentsPayload.length)) {
    animShowError(r.error || "Failed to place any animated clips.");
    return;
  }

  if (r.textFailed && r.textFailed > 0) {
    var allFailed = r.textFailed === r.placed;
    var sample = (r.textDebug && r.textDebug[0]) ? r.textDebug[0] : "";
    var warnMsg = allFailed
      ? ("Placed " + r.placed + " clips on V" + (vTrack + 1) + ", but the subtitle text couldn't be set on " +
         (r.textFailed === 1 ? "it" : "any of them") + ". They're showing '" + template.name + "'s default placeholder text instead. " +
         "This means the template's text layer has a name this plugin didn't recognize.")
      : ("Placed " + r.placed + " clips, but text couldn't be set on " + r.textFailed + " of them (the rest are correct).");
    warnMsg += sample ? (" Detail: " + sample) : "";
    warnMsg += " Open the .mogrt in After Effects (or the clip's Essential Graphics panel in Premiere) and rename its text layer to 'Source Text' or 'Text', then try again.";
    animShowError(warnMsg);
    return;
  }

  var msg = "Placed " + r.placed + " of " + r.total + " clips on V" + (vTrack + 1) + " using '" + template.name + "', text set correctly on all of them.";
  if (r.failed && r.failed.length) {
    msg += " " + r.failed.length + " segment(s) were skipped (usually invalid timing). Check the timeline near those spots.";
  }
  if (motionOn) {
    msg += r.motionWarn
      ? " The animation (" + animComboName() + ") couldn't be added to every clip (" + r.motionWarn + ")."
      : " Animation: " + animComboName() + ".";
  }
  msg += " Make sure the required font is installed for the animation to render correctly.";
  if (mogrtHooks.length) {
    try {
      var hp = await _placeHookLines(mogrtHooks, vTrack);
      msg += " " + hp + " hook line" + (hp === 1 ? "" : "s") + " in the \u201c" + _hookTpl().name + "\u201d hook style.";
    } catch (he) { msg += " The hook lines couldn't be added: " + (he && he.message || he); }
  }
  animShowSuccess(msg);
}

function ttsShowProgress(msg) {
  $("ttsProgressWrap").style.display = "";
  $("ttsProgressLabel").textContent = msg;
  $("ttsSuccessBanner").style.display = "none";
  $("ttsErrorBanner").style.display = "none";
}
function ttsShowSuccess(msg) {
  $("ttsProgressWrap").style.display = "none";
  $("ttsSuccessMsg").textContent = msg;
  $("ttsSuccessBanner").style.display = "flex";
  $("ttsErrorBanner").style.display = "none";
}
function ttsShowError(msg) {
  $("ttsProgressWrap").style.display = "none";
  $("ttsErrorMsg").textContent = msg;
  $("ttsErrorBanner").style.display = "flex";
  $("ttsSuccessBanner").style.display = "none";
}

async function handleTtsGenerate() {
  var text = $("ttsInput").value.trim();
  if (!text) { ttsShowError("Type some text to speak first."); return; }
  var apiKey = loadApiKey();
  if (!apiKey) { ttsShowError("Add your Gemini API key in the Settings tab first."); return; }

  var voice = $("ttsVoice").value;
  var trackIndex = parseInt($("ttsTrack").value, 10) || 0;
  var btn = $("ttsGenerateBtn");
  btn.disabled = true;
  ttsShowProgress("Preparing…");

  var outPath = path.join(os.tmpdir(), "sinhala_tts_" + Date.now() + ".wav");

  await new Promise(function (resolve) {
    generateSpeech(
      { apiKey: apiKey, text: text, voice: voice, exactModel: (ttsModelMode === "manual" ? selectedTtsModel : null), outPath: outPath, onProgress: ttsShowProgress },
      async function (result) {
        ttsShowProgress("Adding to timeline…");
        var seqCheck = await callJsx("ppHasActiveSequence()");
        if (!seqCheck.ok) {
          ttsShowError("Speech generated, but there's no active sequence to add it to. Open a timeline, then use 'Save audio file only' and drag it in manually. File: " + outPath);
          btn.disabled = false; resolve(); return;
        }
        var r = await callJsx("ppAddAudioToTimeline('" + esc(outPath) + "'," + trackIndex + ",-1)");
        btn.disabled = false;
        if (!r.ok) {
          ttsShowError((r.error || "Failed to place audio on the timeline.") + " The generated file is saved at: " + outPath);
          resolve(); return;
        }
        ttsShowSuccess("Speech added to A" + (trackIndex + 1) + " at the playhead, using the " + voice + " voice (" + result.model + ").");
        resolve();
      },
      function (err) {
        btn.disabled = false;
        ttsShowError(err.message);
        resolve();
      }
    );
  });
}

async function handleTtsSaveOnly() {
  var text = $("ttsInput").value.trim();
  if (!text) { ttsShowError("Type some text to speak first."); return; }
  var apiKey = loadApiKey();
  if (!apiKey) { ttsShowError("Add your Gemini API key in the Settings tab first."); return; }
  var voice = $("ttsVoice").value;
  var btn = $("ttsSaveOnlyBtn");
  btn.disabled = true;
  ttsShowProgress("Preparing…");

  var d = await callJsx("ppGetDesktopPath()");
  var dir = d.ok ? d.path : os.homedir();
  var outPath = path.join(dir, "sinhala_tts_" + Date.now() + ".wav");

  generateSpeech(
    { apiKey: apiKey, text: text, voice: voice, exactModel: (ttsModelMode === "manual" ? selectedTtsModel : null), outPath: outPath, onProgress: ttsShowProgress },
    function (result) {
      btn.disabled = false;
      ttsShowSuccess("Saved: " + outPath + " (voice: " + voice + ", model: " + result.model + ")");
    },
    function (err) { btn.disabled = false; ttsShowError(err.message); }
  );
}

var currentEngine = "gemini";

function selectEngine(engine) {
  currentEngine = (engine === "local" || engine === "elevenlabs") ? engine : "gemini";
  var btns = document.querySelectorAll("#engineTabs .seg-btn");
  for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("is-on", btns[i].getAttribute("data-engine") === currentEngine);
  saveUiPrefs({ engine: currentEngine });
  updateEngineHint();
}
function updateEngineHint() {
  var el = $("engineHint"); if (!el) return;
  if (currentEngine === "elevenlabs") {
    el.textContent = elevenKeyReady()
      ? "Uses your ElevenLabs API key (Scribe). Measured word timing; Sinhala and English. Exact wording (no clean-up)."
      : "Add your ElevenLabs API key first. Settings > ElevenLabs API key.";
  } else if (currentEngine === "local") {
    el.textContent = localAiReady()
      ? "Runs on this computer: free, no API key, works offline. " +
        (localAiModelLangs(localAiInstalledModel()) === "*" ? "Any language" : "Sinhala speech only") + "; exact wording (no clean-up)."
      : "Not downloaded yet. Open Settings > Free offline transcription (one time, about 280 MB).";
  } else {
    el.textContent = "Uses your Gemini API key. Best quality, works for many languages.";
  }
  var more = $("moreOptions"); if (more) more.style.display = currentEngine === "gemini" ? "" : "none";
}

var _localPicked = "";
var _localNeed = 0;
var _localDrives = [];
var _localManifest = null;
var _localModel = "";

function localNeedNow() {
  if (!_localManifest) return 0;
  var st = localAiStatus();
  if (st.installed) {
    var m = localAiModels(_localManifest).filter(function (x) { return x.id === _localModel; })[0];
    return m && (!st.model || st.model.id !== m.id) ? m.file.size : 0;
  }
  return localAiDownloadSize(_localManifest, _localModel);
}

function renderLocalModels() {
  var box = $("localModelList"); if (!box) return;
  if (!_localManifest) return;
  var models = localAiModels(_localManifest), st = localAiStatus(), busy = localAiIsDownloading();
  if (!_localModel) _localModel = (st.installed && st.model) ? st.model.id : (models[0] && models[0].id) || "";
  box.innerHTML = "";
  models.forEach(function (m) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "model-row" + (m.id === _localModel ? " is-on" : "");
    b.disabled = busy;
    var name = document.createElement("span"); name.textContent = m.label;
    var tag = document.createElement("span"); tag.className = "model-row-tag";
    var current = st.installed && st.model && st.model.id === m.id;
    tag.textContent = localAiFormatBytes(m.file.size) + (current ? " \u00b7 installed" : "");
    b.appendChild(name); b.appendChild(tag);
    b.addEventListener("click", function () { _localModel = m.id; showLocalError(""); refreshLocalAiCard(); });
    box.appendChild(b);
  });
  var sel = models.filter(function (x) { return x.id === _localModel; })[0];
  $("localModelNote").textContent = sel && sel.note ? sel.note : "";
}

function showLocalError(msg) {
  $("localErrorMsg").textContent = msg || "";
  $("localError").style.display = msg ? "flex" : "none";
}

function refreshLocalAiCard() {
  if (typeof localAiStatus !== "function") return;
  var st = localAiStatus(), busy = localAiIsDownloading();
  setBadge("localBadge", st.installed, "Installed", busy ? "Downloading" : "Not installed");
  if (!_localModel && _localManifest) {
    var ms = localAiModels(_localManifest);
    _localModel = (st.installed && st.model) ? st.model.id : (ms[0] ? ms[0].id : "");
  }
  if (st.installed) {
    $("localStatus").textContent = (st.model ? st.model.label + " model ready" : "Ready") + " in " + st.dir + " (" + localAiFormatBytes(st.bytes) + "). Choose \u201cFree offline\u201d under Transcribe with.";
  } else if (st.dir && st.missing && st.missing.length) {
    $("localStatus").textContent = "Some files are missing from " + st.dir + ". Press Download to repair.";
  } else {
    $("localStatus").textContent = "";
  }
  var switching = st.installed && st.model && _localModel && st.model.id !== _localModel;
  _localNeed = localNeedNow();
  var selModel = _localManifest ? localAiModels(_localManifest).filter(function (x) { return x.id === _localModel; })[0] : null;
  $("localPickField").style.display = st.installed || busy ? "none" : "";
  $("localDownloadBtn").style.display = busy || (st.installed && !switching) ? "none" : "";
  $("localDownloadBtn").textContent = switching
    ? "Switch to " + (selModel ? selModel.label : "this model") + " (" + localAiFormatBytes(_localNeed) + ")"
    : "Download" + (_localNeed ? " (" + localAiFormatBytes(_localNeed) + ")" : "");
  if (st.installed && st.model) $("localStatus").textContent += switching ? " Switching downloads only the model; the current one is deleted after." : "";
  if (_localManifest) $("localSizeLabel").textContent = localAiFormatBytes(localAiDownloadSize(_localManifest, _localModel));
  renderLocalModels();
  if (!st.installed) { try { renderLocalDrives(); updateLocalDirLine(); } catch (e) {} }
  $("localCancelBtn").style.display = busy ? "" : "none";
  $("localRevealBtn").style.display = st.installed ? "" : "none";
  $("localRemoveBtn").style.display = st.installed && !busy ? "" : "none";
  try { refreshLocalGpuLine(); } catch (e) {}
  updateEngineHint();
  try { refreshSetupChecklist(); } catch (e) {}
}

function renderLocalDrives() {
  var box = $("localDriveList");
  box.innerHTML = "";
  if (!_localDrives.length) { box.innerHTML = '<p class="hint">No drives found. Use \u201cChoose another folder\u201d.</p>'; return; }
  _localDrives.forEach(function (d) {
    var b = document.createElement("button");
    b.type = "button";
    var enough = !_localNeed || d.free >= _localNeed + 64 * 1024 * 1024;
    var isOn = _localPicked && (_localPicked === d.path || _localPicked.indexOf(d.path === "/" ? "/" : d.path) === 0);
    b.className = "model-row" + (isOn ? " is-on" : "");
    b.disabled = !enough;
    b.title = d.path;
    var name = document.createElement("span"); name.textContent = d.label + (d.system ? " \u00b7 system drive" : "");
    var tag = document.createElement("span"); tag.className = "model-row-tag"; tag.textContent = localAiFormatBytes(d.free) + " free" + (enough ? "" : " \u00b7 too full");
    b.appendChild(name); b.appendChild(tag);
    b.addEventListener("click", function () {
      _localPicked = d.system ? localAiDefaultDir() : d.path;
      updateLocalDirLine(); renderLocalDrives();
    });
    box.appendChild(b);
  });
}

function updateLocalDirLine() {
  $("localDirLine").textContent = _localPicked
    ? "Files will go to: " + localAiFolderFor(_localPicked) + (_localNeed ? "  (" + localAiFormatBytes(_localNeed) + ")" : "")
    : "Pick a drive with enough free space.";
}

function initLocalAiCard() {
  if (typeof localAiStatus !== "function") { var p = $("panelLocalAi"); if (p) p.style.display = "none"; return; }
  if (!localAiPlatformKey()) { $("localStatus").textContent = "Offline transcription works on macOS and Windows only."; $("localDownloadBtn").disabled = true; }
  var st = localAiStatus();
  _localPicked = st.dir ? _lapathDirOf(st.dir) : "";
  localAiListDrives(function (drives) {
    _localDrives = drives;
    if (!_localPicked) {
      var sys = drives.filter(function (d) { return d.system; })[0];
      var roomy = drives.slice().sort(function (a, b) { return b.free - a.free; })[0];
      var need = 400 * 1024 * 1024;
      if (sys && sys.free > need) _localPicked = localAiDefaultDir();
      else if (roomy) _localPicked = roomy.path;
    }
    renderLocalDrives(); updateLocalDirLine();
  });
  localAiFetchManifest(function (err, m) {
    if (err) { $("localDirLine").textContent = err.message; $("localModelList").innerHTML = ""; return; }
    _localManifest = m;
    refreshLocalAiCard();
  });

  $("localChooseBtn").addEventListener("click", function () {
    var start = _localPicked || os.homedir();
    var r = null;
    try {
      r = window.cep.fs.showOpenDialogEx
        ? window.cep.fs.showOpenDialogEx(false, true, "Choose where to save the offline transcription files", start)
        : window.cep.fs.showOpenDialog(false, true, "Choose where to save the offline transcription files", start);
    } catch (e) {}
    if (r && !r.err && r.data && r.data[0]) {
      _localPicked = r.data[0];
      showLocalError("");
      localAiFreeSpace(_localPicked, function (free) {
        if (free !== null && _localNeed && free < _localNeed + 64 * 1024 * 1024) {
          showLocalError("That drive has only " + localAiFormatBytes(free) + " free; " + localAiFormatBytes(_localNeed) + " is needed. Choose a folder on another drive.");
        }
      });
      updateLocalDirLine(); renderLocalDrives();
    }
  });

  $("localDownloadBtn").addEventListener("click", function () {
    var cur = localAiStatus();
    if (cur.installed) _localPicked = _lapathDirOf(cur.dir);
    if (!_localPicked) { showLocalError("Pick a drive or folder first."); return; }
    showLocalError("");
    $("localProgWrap").style.display = "";
    $("localProgLabel").textContent = "Starting\u2026";
    var t0 = Date.now();
    localAiInstall(_localPicked, {
      modelId: _localModel,
      onProgress: function (p) {
        var pct = p.total ? Math.floor(100 * p.done / p.total) : 0;
        $("localProgFill").style.width = pct + "%";
        $("localProgPct").textContent = pct + "%";
        var left = p.speed > 0 ? Math.max(0, (p.total - p.done) / p.speed) : 0;
        $("localProgLabel").textContent = localAiFormatBytes(p.done) + " of " + localAiFormatBytes(p.total) +
          (p.speed > 0 ? " \u00b7 " + localAiFormatBytes(p.speed) + "/s" : "") +
          (left > 5 && Date.now() - t0 > 3000 ? " \u00b7 about " + (left > 90 ? Math.round(left / 60) + " min" : Math.round(left) + " s") + " left" : "");
      }
    }, function (err) {
      $("localProgWrap").style.display = "none";
      if (err) showLocalError(err.code === "cancelled" ? "Download paused. Press Download to continue where it stopped." : err.message);
      refreshLocalAiCard();
      if (!err) selectEngine("local");
    });
    refreshLocalAiCard();
  });
  $("localCancelBtn").addEventListener("click", function () { localAiCancelDownload(); });
  $("localRevealBtn").addEventListener("click", function () { var d = localAiStatus().dir; if (d) callJsx("ppOpenFolder('" + esc(d) + "')"); });
  var removeArmed = null;
  $("localRemoveBtn").addEventListener("click", function () {
    var b = $("localRemoveBtn");
    if (!removeArmed) {
      b.textContent = "Click again to delete the files";
      removeArmed = setTimeout(function () { removeArmed = null; b.textContent = "Remove"; }, 4000);
      return;
    }
    clearTimeout(removeArmed); removeArmed = null; b.textContent = "Remove";
    localAiRemove();
    if (currentEngine === "local") selectEngine("gemini");
    refreshLocalAiCard(); renderLocalDrives();
  });
  refreshLocalAiCard();
}
function _lapathDirOf(dir) { return path.basename(dir) === "Upasirasi-LocalAI" ? path.dirname(dir) : dir; }

var _ease = {
  outCubic: function (u) { return 1 - Math.pow(1 - u, 3); },
  inCubic: function (u) { return u * u * u; },
  outBack: function (u) { var c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
  outBounce: function (u) {
    var n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) { u -= 1.5 / d; return n * u * u + 0.75; }
    if (u < 2.5 / d) { u -= 2.25 / d; return n * u * u + 0.9375; }
    u -= 2.625 / d; return n * u * u + 0.984375;
  },
  outElastic: function (u) { return u === 0 || u === 1 ? u : Math.pow(2, -9 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI / 3)) + 1; }
};
function _r(v) { return Math.round(v * 10000) / 10000; }
function _bake(ease, t0, t1, a, b, n) {
  var out = [];
  for (var i = 0; i <= n; i++) {
    var u = i / n, e = ease(u), t = _r(t0 + (t1 - t0) * u);
    out.push([t, a instanceof Array ? [_r(a[0] + (b[0] - a[0]) * e), _r(a[1] + (b[1] - a[1]) * e)] : _r(a + (b - a) * e)]);
  }
  return out;
}

var MOTION_PRESETS = [
  { id: "none", name: "None", ic: "none" },
  { id: "fade", name: "Fade", ic: "fade" },
  { id: "fadeUp", name: "Fade Up", ic: "up" },
  { id: "slideUp", name: "Slide Up", ic: "up" },
  { id: "slideIn", name: "Slide In", ic: "right" },
  { id: "zoomIn", name: "Zoom In", ic: "zoomIn" },
  { id: "pop", name: "Pop", ic: "pop" },
  { id: "drop", name: "Drop In", ic: "down" },
  { id: "bounce", name: "Bounce", ic: "bounce" },
  { id: "swing", name: "Swing", ic: "swing" }
];
var EMPH_PRESETS = [
  { id: "none", name: "None", ic: "none" },
  { id: "pulse", name: "Pulse", ic: "pulse" },
  { id: "breathe", name: "Breathe", ic: "breathe" },
  { id: "float", name: "Float", ic: "float" },
  { id: "wiggle", name: "Wiggle", ic: "wiggle" },
  { id: "shake", name: "Shake", ic: "shake" }
];
var OUT_PRESETS = [
  { id: "none", name: "Cut", ic: "cut" },
  { id: "fade", name: "Fade", ic: "fade" },
  { id: "fadeDown", name: "Fade Down", ic: "down" },
  { id: "slideDown", name: "Slide Down", ic: "down" },
  { id: "slideOut", name: "Slide Out", ic: "right" },
  { id: "zoomOut", name: "Zoom Out", ic: "zoomOut" },
  { id: "shrink", name: "Shrink", ic: "zoomOut" }
];
var ANIM_SLOTS = { in: MOTION_PRESETS, emph: EMPH_PRESETS, out: OUT_PRESETS };
var _motionId = "none", _emphId = "none", _outId = "fade", _animSlot = "in";
function _presetName(list, id) { var p = list.filter(function (x) { return x.id === id; })[0]; return p ? p.name : id; }
function animComboName() {
  var parts = [];
  if (_motionId !== "none") parts.push(_presetName(MOTION_PRESETS, _motionId) + " in");
  if (_emphId !== "none") parts.push(_presetName(EMPH_PRESETS, _emphId));
  if (_outId !== "none") parts.push(_presetName(OUT_PRESETS, _outId) + " out");
  return parts.join(" + ");
}
function animAnyOn() { return _motionId !== "none" || _emphId !== "none" || _outId !== "none"; }

var _ON = { opacity: 100, scale: 100, position: [0, 0], rotation: 0 };
function _inKeys(id, t1) {
  var q = Math.min(t1, 0.12), m = {};
  var fade = function (t) { return [[0, 0], [_r(t), 100]]; };
  switch (id) {
    case "fade": m.opacity = fade(t1); break;
    case "fadeUp": m.position = _bake(_ease.outCubic, 0, t1, [0, 0.035], [0, 0], 4); m.opacity = fade(t1); break;
    case "slideUp": m.position = _bake(_ease.outCubic, 0, t1, [0, 0.09], [0, 0], 5); m.opacity = fade(q); break;
    case "slideIn": m.position = _bake(_ease.outCubic, 0, t1, [-0.14, 0], [0, 0], 5); m.opacity = fade(q); break;
    case "zoomIn": m.scale = _bake(_ease.outCubic, 0, t1, 65, 100, 4); m.opacity = fade(q); break;
    case "pop": m.scale = _bake(_ease.outBack, 0, t1, 20, 100, 6); m.opacity = fade(Math.min(t1, 0.1)); break;
    case "drop": m.position = _bake(_ease.outBounce, 0, t1, [0, -0.12], [0, 0], 8); m.opacity = fade(q); break;
    case "bounce": m.scale = _bake(_ease.outElastic, 0, t1, 40, 100, 8); m.opacity = fade(Math.min(t1, 0.1)); break;
    case "swing": m.rotation = _bake(_ease.outElastic, 0, t1, -12, 0, 8); m.opacity = fade(q); break;
    default: return null;
  }
  return m;
}
function _emphKeys(id, t0, t1) {
  var m = {}, k = [], t;
  var wave = function (period, step, f) { var out = [[_r(t0), f(0)]]; for (t = t0 + step; t < t1 - 0.02; t += step) out.push([_r(t), f(t - t0)]); out.push([_r(t1), f(0) instanceof Array ? [0, 0] : f(0)]); return out; };
  switch (id) {
    case "pulse":
      k.push([_r(t0), 100]);
      for (t = t0 + 0.15; t < t1 - 0.05; t += 0.5) { k.push([_r(t), 106]); if (t + 0.15 < t1) k.push([_r(t + 0.15), 100]); }
      k.push([_r(t1), 100]); m.scale = k; break;
    case "breathe": m.scale = wave(1.6, 0.2, function (x) { return _r(100 + 4 * Math.sin(Math.PI * 2 * x / 1.6)); }); break;
    case "float": m.position = wave(1.4, 0.2, function (x) { return [0, _r(-0.008 * Math.sin(Math.PI * 2 * x / 1.4))]; }); break;
    case "wiggle": m.rotation = wave(0.5, 0.125, function (x) { return _r(3 * Math.sin(Math.PI * 2 * x / 0.5)); }); break;
    case "shake":
      var amp = [0, 0.012, -0.01, 0.008, -0.006, 0.004, -0.002, 0];
      for (var i = 0; i < amp.length; i++) k.push([_r(t0 + Math.min(0.35, t1 - t0) * i / (amp.length - 1)), [amp[i], 0]]);
      if (k[k.length - 1][0] < t1) k.push([_r(t1), [0, 0]]);
      m.position = k; break;
    default: return null;
  }
  return m;
}
function _outKeys(id, t0, t1) {
  var m = {}, q = Math.max(t0, t1 - 0.12);
  var fade = function (a) { return [[_r(a), 100], [_r(t1), 0]]; };
  switch (id) {
    case "fade": m.opacity = fade(t0); break;
    case "fadeDown": m.position = _bake(_ease.inCubic, t0, t1, [0, 0], [0, 0.035], 4); m.opacity = fade(t0); break;
    case "slideDown": m.position = _bake(_ease.inCubic, t0, t1, [0, 0], [0, 0.09], 5); m.opacity = fade(q); break;
    case "slideOut": m.position = _bake(_ease.inCubic, t0, t1, [0, 0], [0.14, 0], 5); m.opacity = fade(q); break;
    case "zoomOut": m.scale = _bake(_ease.inCubic, t0, t1, 100, 130, 4); m.opacity = fade(t0); break;
    case "shrink": m.scale = _bake(_ease.inCubic, t0, t1, 100, 5, 5); m.opacity = fade(q); break;
    default: return null;
  }
  return m;
}

function captionMotion(dur, sel) {
  if (!(dur > 0)) return null;
  var inId = sel.inId || "none", emphId = sel.emphId || "none", outId = sel.outId || "none";
  var tin = inId === "none" ? 0 : Math.min(/drop|bounce|swing/.test(inId) ? 0.6 : 0.4, dur * 0.35);
  var tout = outId === "none" ? 0 : Math.min(0.25, dur * 0.25);
  var phases = [];
  if (tin > 0) phases.push({ t0: 0, t1: tin, k: _inKeys(inId, tin) });
  if (emphId !== "none" && dur - tout - tin > 0.3) phases.push({ t0: tin, t1: dur - tout, k: _emphKeys(emphId, tin, dur - tout) });
  if (tout > 0) phases.push({ t0: dur - tout, t1: dur, k: _outKeys(outId, dur - tout, dur) });
  phases = phases.filter(function (p) { return p.k; });
  if (!phases.length) return null;
  var out = {};
  ["opacity", "scale", "position", "rotation"].forEach(function (prop) {
    if (!phases.some(function (p) { return p.k[prop]; })) return;
    var list = [];
    var add = function (key) {
      var t = _r(key[0]);
      if (list.length && Math.abs(list[list.length - 1][0] - t) < 1e-4) list[list.length - 1] = [t, key[1]];
      else if (!list.length || t > list[list.length - 1][0]) list.push([t, key[1]]);
    };
    if (phases[0].t0 > 0) add([0, _ON[prop]]);
    phases.forEach(function (p) { (p.k[prop] || [[p.t0, _ON[prop]], [p.t1, _ON[prop]]]).forEach(add); });
    if (list[list.length - 1][0] < _r(dur)) add([dur, _ON[prop]]);
    out[prop] = list;
  });
  return out;
}
function currentMotion(dur, noIn) { return captionMotion(dur, { inId: noIn ? "none" : _motionId, emphId: _emphId, outId: _outId }); }
function motionKeys(id, dur) { return captionMotion(dur, { inId: id, emphId: "none", outId: "fade" }); }

function renderMotionGallery() {
  var g = $("motionGallery"); if (!g) return;
  g.innerHTML = "";
  var list = ANIM_SLOTS[_animSlot], cur = _animSlot === "in" ? _motionId : _animSlot === "emph" ? _emphId : _outId;
  list.forEach(function (p) {
    var card = document.createElement("button");
    card.type = "button";
    card.className = "anim-card" + (p.id === cur ? " selected" : "");
    card.innerHTML = '<div class="anim-card-ico">' + _animSvg(p.ic) + '</div><div class="anim-card-name">' + p.name + '</div>';
    card.addEventListener("click", function () {
      if (_animSlot === "in") _motionId = p.id; else if (_animSlot === "emph") { _emphId = p.id; _emphFromTpl = false; } else _outId = p.id;
      saveUiPrefs({ motion: _motionId, motionEmph: _emphId, motionOut: _outId });
      renderMotionGallery();
    });
    g.appendChild(card);
  });
  document.querySelectorAll("#animSlots .slot-btn").forEach(function (b) {
    var slot = b.getAttribute("data-slot");
    var id = slot === "in" ? _motionId : slot === "emph" ? _emphId : _outId;
    b.classList.toggle("is-on", slot === _animSlot);
    b.classList.toggle("is-set", id !== "none");
    b.querySelector(".slot-val").textContent = _presetName(ANIM_SLOTS[slot], id);
  });
  var sum = $("animComboSum"); if (sum) sum.textContent = animAnyOn() ? animComboName() : "No animation.";
}
function initMotionGallery(uiPrefs) {
  var has = function (list, id) { return list.some(function (p) { return p.id === id; }); };
  if (uiPrefs.motion === "pulse" || uiPrefs.motion === "shake") { _emphId = uiPrefs.motion; _motionId = "pop"; }
  else _motionId = has(MOTION_PRESETS, uiPrefs.motion) ? uiPrefs.motion : "none";
  if (has(EMPH_PRESETS, uiPrefs.motionEmph)) _emphId = uiPrefs.motionEmph;
  _outId = has(OUT_PRESETS, uiPrefs.motionOut) ? uiPrefs.motionOut : "fade";
  document.querySelectorAll("#animSlots .slot-btn").forEach(function (b) {
    b.addEventListener("click", function () { _animSlot = b.getAttribute("data-slot"); renderMotionGallery(); });
  });
  renderMotionGallery();
}

var _capSource = "styled", _capTplId = "boldPop", _capOpts = {}, _capWordByWord = true;
var CAP_SAMPLE = "අපි අද Facebook live එකක් කරමු";

var _capMixOn = false, _capMix = [], _capMixMode = "order";
var _hook = { tpl: "posterStack", y: 45 };
var _animTab = "style";

function _capTplFor(id) {
  var base = csTemplateById(id) || CAPTION_TEMPLATES[0];
  var t = {}; for (var k in base) t[k] = base[k];
  if (_capOpts.y != null) t.y = _capOpts.y / 100;
  return t;
}
function _capTpl() { return _capTplFor(_capTplId); }
function _capMixIds() {
  var ids = _capMixOn ? _capMix.filter(function (id) { return csTemplateById(id); }) : [];
  return ids.length > 1 ? ids : [_capTplId];
}
function _capMixPicker(ids) {
  if (ids.length < 2) return function () { return ids[0]; };
  if (_capMixMode !== "random") return function (i) { return ids[i % ids.length]; };
  var seq = [], seed = 20261208;
  var rnd = function () { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  return function (i) {
    while (seq.length <= i) {
      var prev = seq[seq.length - 1], pick;
      do { pick = ids[Math.floor(rnd() * ids.length)]; } while (pick === prev);
      seq.push(pick);
    }
    return seq[i];
  };
}
function _capStyleLabel() {
  var ids = _capMixIds();
  if (ids.length < 2) return "the \u201c" + ((csTemplateById(_capTplId) || {}).name || "Caption") + "\u201d style";
  return "a " + (_capMixMode === "random" ? "random " : "") + "mix of " + ids.length + " styles (" +
    ids.map(function (id) { return csTemplateById(id).name; }).join(", ") + ")";
}
function _toggleMixStyle(id) {
  var i = _capMix.indexOf(id);
  if (i >= 0) { if (_capMix.length > 1) _capMix.splice(i, 1); }
  else _capMix.push(id);
  _capTplId = _capMix[0];
  saveUiPrefs({ capMix: _capMix, capTpl: _capTplId });
  _syncCapControls();
  renderCapGallery();
}
function _syncMixUI() {
  $("capMixToggle").checked = _capMixOn;
  $("capMixMode").style.visibility = _capMixOn ? "" : "hidden";
  document.querySelectorAll("#capMixMode .seg-btn").forEach(function (b) { b.classList.toggle("is-on", b.getAttribute("data-mix") === _capMixMode); });
  $("capMixHint").textContent = _capMixOn
    ? (_capMix.length > 1 ? "Tap styles to add or remove them. The numbers show the order the captions use them in."
                         : "Tap more styles to add them to the mix.")
    : "Turn on to use several styles in one video. The captions take turns.";
}

async function _placeHookLines(segs, vTrack) {
  var info = await callJsx("ppGetFrameInfo()");
  if (!info.ok) throw new Error(info.error || "Open a sequence first.");
  var jobId = Date.now().toString(36), outDir = _capOutDir(info.projectPath, jobId), fo = _capFontOpt();
  var fps = info.fps > 0 ? info.fps : 30, q = function (t) { return Math.round(t * fps) / fps; };
  var items = await new Promise(function (resolve, reject) {
    csRenderJob({
      segments: segs.map(function (s) { return { start: s.start, end: s.end, text: _segUni(s), hook: true }; }),
      tpl: CAPTION_TEMPLATES[0], W: info.w, H: info.h, outDir: outDir, prefix: "SS_" + jobId, colors: {}, scale: 1,
      siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy, fps: fps,
      hookTpl: _hookTpl(), hookY: _hook.y / 100, hookMotionFor: _hookMotion, hookAnim: _hook.anim || "build"
    }, function (err, list) { if (err) reject(err); else resolve(list); });
  });
  var list = items.map(function (it) { return { name: path.basename(it.path), path: it.path, start: q(it.start), end: q(it.end), motion: it.motion }; });
  if (!list.length) return 0;
  var bin = "Upasirasi Captions";
  var imp = await callJsx("ppCaptionImport('" + esc(JSON.stringify(list.map(function (p) { return p.path; }))) + "','" + esc(bin) + "')");
  if (!imp.ok) throw new Error(imp.error || "Couldn't import the hook images.");
  var r = await callJsx("ppCaptionPlace('" + esc(JSON.stringify({ binName: bin, vTrack: vTrack, motionOn: true,
    items: list.map(function (p) { return { name: p.name, start: p.start, end: p.end, motion: p.motion }; }) })) + "')");
  if (!r.placed) throw new Error(r.error || (r.failed && r.failed[0]) || "Couldn't place the hook lines.");
  return r.placed;
}
function _hookLines() { return currentSegments.filter(function (s) { return s.hook; }); }
function _segUni(s) { return s.uniText != null ? s.uniText : s.text; }
function _hookText() {
  var h = _hookLines();
  return h.length ? String(_segUni(h[0]) || "").trim() : "Add captions to get more watch time";
}
function _hookTpl() { return (typeof csHookById === "function" && csHookById(_hook.tpl)) || HOOK_TEMPLATES[0]; }
function _saveHook() { saveUiPrefs({ hook: _hook }); }
var HOOK_ANIMS = [
  { id: "build", name: "Build up", hint: "Each part enters in turn; circles and underlines draw on." },
  { id: "words", name: "Word by word", hint: "Parts appear as the words are spoken." },
  { id: "pop", name: "Pop", hint: "The whole hook pops in at once." },
  { id: "none", name: "None", hint: "No animation: the hook just appears." }
];
function _hookMotion(d) {
  var m = _hook.anim || "build";
  if (m === "none") return null;
  return captionMotion(d, { inId: m === "pop" ? (_hookTpl().anim || "pop") : "none", emphId: "none", outId: "fade" });
}
function _hookDrawOn(ctx, cw, ch, t, dur) {
  var fo = _capFontOpt();
  var o = { siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy, y: _hook.y / 100 };
  if (t != null) o.anim = { t: t, mode: _hook.anim || "build", dur: dur || 3 };
  ctx.save();
  ctx.scale(cw / 1920, ch / 1080);
  csDrawHook(ctx, 1920, 1080, _hookTpl(), _hookText(), o);
  ctx.restore();
}
function _syncHookAnimUI() {
  document.querySelectorAll("#hookAnimSeg .seg-btn").forEach(function (b) { b.classList.toggle("is-on", b.getAttribute("data-hanim") === (_hook.anim || "build")); });
  var a = HOOK_ANIMS.filter(function (x) { return x.id === (_hook.anim || "build"); })[0];
  $("hookAnimHint").textContent = a ? a.hint + " Then it fades out." : "";
}
function refreshHookInfo() {
  if (!$("hookCount")) return;
  var h = _hookLines();
  $("hookCount").textContent = h.length ? h.length + " line" + (h.length === 1 ? "" : "s") + " marked as hook" + (h.length === 1 ? "" : "s") : "No lines marked yet.";
  var box = $("hookLines"); box.innerHTML = "";
  h.slice(0, 5).forEach(function (s) {
    var d = document.createElement("div"); d.className = "hook-line";
    var b = document.createElement("b"); b.textContent = s.start.toFixed(1) + "s";
    d.appendChild(b); d.appendChild(document.createTextNode(_segUni(s)));
    box.appendChild(d);
  });
  if (h.length > 5) { var m = document.createElement("p"); m.className = "hint"; m.textContent = "+ " + (h.length - 5) + " more"; box.appendChild(m); }
}
function renderHookGallery() {
  var g = $("hookGallery"); if (!g || typeof HOOK_TEMPLATES === "undefined") return;
  g.innerHTML = "";
  var fo = _capFontOpt(), text = _hookText();
  HOOK_TEMPLATES.forEach(function (tpl) {
    var sel = tpl.id === _hook.tpl;
    var card = document.createElement("button");
    card.type = "button";
    card.className = "cap-card" + (sel ? " selected" : "");
    card.title = tpl.note || tpl.name;
    var cv = document.createElement("canvas"); cv.width = 240; cv.height = 135;
    card.appendChild(cv);
    var nm = document.createElement("div"); nm.className = "cap-card-name"; nm.textContent = tpl.name;
    card.appendChild(nm);
    try { csRenderHookPreview(cv, tpl, { text: text, siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy }); }
    catch (e) { console.error("hook preview:", e); }
    card.addEventListener("click", function () { _hook.tpl = tpl.id; _saveHook(); renderHookGallery(); _capPlayPreview(); });
    g.appendChild(card);
  });
}
function initHook(uiPrefs) {
  if (typeof HOOK_TEMPLATES === "undefined") { var tb = document.querySelector('#animTabs [data-atab="hook"]'); if (tb) tb.style.display = "none"; return; }
  var h = uiPrefs.hook && typeof uiPrefs.hook === "object" ? uiPrefs.hook : {};
  _hook = { tpl: csHookById(h.tpl) ? h.tpl : "posterStack", y: h.y > 0 && h.v === 2 ? h.y : 45, v: 2,
    anim: HOOK_ANIMS.some(function (a) { return a.id === h.anim; }) ? h.anim : "build" };
  _syncHookAnimUI();
  document.querySelectorAll("#hookAnimSeg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () { _hook.anim = b.getAttribute("data-hanim"); _saveHook(); _syncHookAnimUI(); _capPlayPreview(); });
  });
  $("hookY").value = _hook.y; $("hookYVal").textContent = _hook.y + "% from top";
  $("hookY").addEventListener("input", function () { _hook.y = parseInt(this.value, 10); $("hookYVal").textContent = _hook.y + "% from top"; _saveHook(); });
  $("hookOpenEditor").addEventListener("click", function () { showPage("editor"); });
  document.querySelectorAll("#animTabs .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      _animTab = b.getAttribute("data-atab");
      if (_animTab === "hook") { refreshHookInfo(); renderHookGallery(); }
      _capPlayPreview();
    });
  });
  refreshHookInfo();
}
function _textStyleForPreview() {
  var ts = _textStyle;
  if (!_fontHover) return ts;
  var f = _famByName(_fontHover.family);
  if (!f || !f.styles.length) return ts;
  var o = {}; for (var k in (ts || {})) o[k] = ts[k];
  var reg = f.styles.filter(function (x) { return /^(regular|normal|book|roman)$/i.test(x.style); })[0] || f.styles[0];
  o.on = true;
  if (_fontHover.selId === "styleSiFamily") o.siPs = reg.ps;
  else if (_fontHover.selId === "styleSi2Family") {
    var cur = (f.styles.filter(function (x) { var c = _famByPs(o.si2Ps); return c && c.styles.some(function (y) { return y.ps === o.si2Ps && y.style === x.style; }); })[0]) || reg;
    o.si2Ps = cur.ps; o.si2On = true;
  }
  else if (_fontHover.selId === "styleEnFamily") o.enPs = reg.ps;
  return o;
}
function _capColors() { return { color: _capOpts.color || "", accent: _capOpts.accent || "" }; }
var _fontHover = null;
function _fontHoverPreview(selId, family) {
  var same = _fontHover ? (family && _fontHover.selId === selId && _fontHover.family === family) : !family;
  if (same) return;
  _fontHover = family ? { selId: selId, family: family } : null;
  clearTimeout(_fontHoverT);
  _fontHoverT = setTimeout(function () { try { _capPlayPreview(); } catch (e) {} }, 40);
}
var _fontHoverT = null;
function _capFontOpt() {
  var si = CS_SINHALA.slice(), en = "";
  var ts0 = _textStyleForPreview();
  if (ts0 && ts0.on) {
    var sf = _famByPs(ts0.siPs);
    if (sf && sf.family) si = _siIsLegacy(sf) ? [sf.family] : [sf.family].concat(si);
    var ef = _famByPs(ts0.enPs);
    if (ef && ef.family) en = ef.family;
    var fm = typeof unicodeToFM === "function";
    var out = { siFonts: si, enFamily: en, siLegacy: !!(_siIsLegacy(sf) && fm) };
    var kf = ts0.si2On ? _famByPs(ts0.si2Ps) : null;
    if (kf && kf.family && !(_siIsLegacy(kf) && !fm)) {
      out.siKwFonts = _siIsLegacy(kf) ? [kf.family] : [kf.family].concat(CS_SINHALA);
      out.siKwLegacy = _siIsLegacy(kf);
    }
    return out;
  }
  return { siFonts: si, enFamily: en, siLegacy: false };
}
function _capSampleText() {
  for (var i = 0; i < currentSegments.length; i++) {
    var t = currentSegments[i].uniText != null ? currentSegments[i].uniText : currentSegments[i].text;
    if (t && t.split(/\s+/).length >= 3) return t;
  }
  return CAP_SAMPLE;
}

var _capCat = "all", _emphFromTpl = false;
function renderCapCats() {
  var row = $("capCats"); if (!row || typeof CS_CATEGORIES === "undefined") return;
  row.innerHTML = "";
  CS_CATEGORIES.forEach(function (c) {
    var n = c.id === "all" ? CAPTION_TEMPLATES.length : CAPTION_TEMPLATES.filter(function (t) { return csCategoryOf(t) === c.id; }).length;
    if (!n) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (c.id === _capCat ? " is-on" : "");
    b.textContent = c.name;
    b.title = n + (n === 1 ? " style" : " styles");
    b.addEventListener("click", function () { _capCat = c.id; saveUiPrefs({ capCat: _capCat }); renderCapCats(); renderCapGallery(); });
    row.appendChild(b);
  });
}

function renderCapGallery() {
  var g = $("capGallery"); if (!g || typeof CAPTION_TEMPLATES === "undefined") return;
  g.innerHTML = "";
  var fo = _capFontOpt(), sample = _capSampleText();
  var mixing = _capMixOn;
  CAPTION_TEMPLATES.forEach(function (tpl) {
    if (_capCat !== "all" && typeof csCategoryOf === "function" && csCategoryOf(tpl) !== _capCat) return;
    var pos = mixing ? _capMix.indexOf(tpl.id) : -1;
    var sel = mixing ? pos >= 0 : tpl.id === _capTplId;
    var card = document.createElement("button");
    card.type = "button";
    card.className = "cap-card" + (sel ? " selected" : "");
    card.title = tpl.note || tpl.name;
    var cv = document.createElement("canvas");
    cv.width = 240; cv.height = 135;
    card.appendChild(cv);
    var nm = document.createElement("div"); nm.className = "cap-card-name"; nm.textContent = tpl.name;
    card.appendChild(nm);
    if (sel && mixing) { var mn = document.createElement("div"); mn.className = "mix-num"; mn.textContent = String(pos + 1); card.appendChild(mn); }
    try { csRenderPreview(cv, tpl, { sample: sample, siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy, colors: {} }); }
    catch (e) { console.error("caption preview:", e); }
    card.addEventListener("click", function () { if (_capMixOn) _toggleMixStyle(tpl.id); else selectCapTemplate(tpl.id, true); });
    g.appendChild(card);
  });
  var cur = csTemplateById(_capTplId), mixIds = _capMixIds();
  if (mixIds.length > 1) {
    $("capNote").innerHTML = "<b>Mix of " + mixIds.length + "</b> · " + mixIds.map(function (id) { return csTemplateById(id).name; }).join(_capMixMode === "random" ? ", " : " > ") +
      (_capMixMode === "random" ? " (random)" : " (in turn)");
  } else $("capNote").innerHTML = cur ? "<b>" + cur.name + "</b> · " + cur.note.replace(/&/g, "&amp;").replace(/</g, "&lt;") : "";
  _syncMixUI();
  _capPlayPreview();
}

var _capAnim = null, _capOff = null;
function _capPlayPreview() {
  if (_capAnim) { cancelAnimationFrame(_capAnim); _capAnim = null; }
  var cv = $("capHero");
  if (!cv || _capSource !== "styled" || typeof csRenderPreview !== "function") return;
  var fo = _capFontOpt(), sample = _capSampleText(), tpl = _capTpl();
  var mixIds = _capMixIds(), mixPick = _capMixPicker(mixIds), mixTpls = {};
  mixIds.forEach(function (id) { var t = _capTplFor(id); t.chunk = tpl.chunk; mixTpls[id] = t; });
  var n = sample.split(/\s+/).filter(Boolean).length;
  if (tpl.chunk > 0) n = Math.min(n, tpl.chunk);
  var opt = { sample: sample, siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy, colors: _capColors(), scale: (_capOpts.scale || 100) / 100 };
  var fx = csRevealFx(_motionId), ent = fx === "drop" ? 0.36 : fx === "cut" ? 0.001 : 0.24;
  var per = 0.42, capDur = _capWordByWord ? n * per + 1 : 2.4, cycle = capDur + 0.5;
  var keys = currentMotion(capDur, _capWordByWord);
  if (!_capOff) _capOff = document.createElement("canvas");
  _capOff.width = cv.width; _capOff.height = cv.height;
  var ctx = cv.getContext("2d"), cw = cv.width, ch = cv.height;
  var at = function (k, t, d) { return keys && keys[k] ? _csValueAt(keys[k], t) : d; };
  var t0 = performance.now();
  (function frame() {
    if (!cv.isConnected) { _capAnim = null; return; }
    if (cv.offsetParent) {
      var el = (performance.now() - t0) / 1000, t = el % cycle;
      var ct = mixTpls[mixPick(Math.floor(el / cycle))] || tpl;
      try {
        csRenderPreview(cv, ct, { bgOnly: true });
        if (_animTab === "hook" && typeof csDrawHook === "function") {
          var hd = 3, ht = el % (hd + 0.6);
          if (ht < hd) {
            var hk = _hookMotion(hd), hat = function (k, d) { return hk && hk[k] ? _csValueAt(hk[k], ht) : d; };
            var hctx = _capOff.getContext("2d");
            hctx.setTransform(1, 0, 0, 1, 0, 0); hctx.clearRect(0, 0, cw, ch);
            _hookDrawOn(hctx, cw, ch, ht, hd);
            var hsc = hat("scale", 100) / 100;
            ctx.save();
            ctx.globalAlpha = Math.max(0, Math.min(1, hat("opacity", 100) / 100));
            ctx.translate(cw / 2, ch / 2); ctx.scale(hsc, hsc);
            ctx.drawImage(_capOff, -cw / 2, -ch / 2);
            ctx.restore();
          }
        }
        else if (t < capDur) {
          var o = {}; for (var k in opt) o[k] = opt[k];
          o.noBg = true;
          var op = 100, sc = 100, pos = [0, 0], rot = 0;
          if (_capWordByWord) {
            var w = Math.min(n - 1, Math.floor(t / per));
            o.reveal = { upTo: w, p: Math.min(1, (t - w * per) / ent), fx: fx };
          }
          op = at("opacity", t, 100); sc = at("scale", t, 100); pos = at("position", t, [0, 0]); rot = at("rotation", t, 0);
          csRenderPreview(_capOff, ct, o);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, op / 100));
          ctx.translate(cw / 2 + pos[0] * cw, ch / 2 + pos[1] * ch);
          ctx.rotate(rot * Math.PI / 180);
          ctx.scale(sc / 100, sc / 100);
          ctx.drawImage(_capOff, -cw / 2, -ch / 2);
          ctx.restore();
        }
      } catch (e) { console.error("caption hero:", e); _capAnim = null; return; }
    }
    _capAnim = requestAnimationFrame(frame);
  })();
}

function selectCapTemplate(id, fresh) {
  var tpl = csTemplateById(id) || CAPTION_TEMPLATES[0];
  _capTplId = tpl.id;
  if (fresh) {
    _capOpts = {};
    if (tpl.anim && MOTION_PRESETS.some(function (p) { return p.id === tpl.anim; })) _motionId = tpl.anim;
    if (tpl.emph && EMPH_PRESETS.some(function (p) { return p.id === tpl.emph; })) { _emphId = tpl.emph; _emphFromTpl = tpl.emph !== "none"; }
    else if (_emphFromTpl) { _emphId = "none"; _emphFromTpl = false; }
    if (tpl.wbw != null) { _capWordByWord = !!tpl.wbw; $("wordByWordToggle").checked = _capWordByWord; saveUiPrefs({ wordByWord: _capWordByWord }); }
    renderMotionGallery();
    $("animWordSplitToggle").checked = tpl.chunk > 0;
    if (tpl.chunk > 0) $("animWordsPerClip").value = tpl.chunk;
    updateAnimWordSplitUI();
    saveUiPrefs({ capTpl: tpl.id, capOpts: _capOpts, motion: _motionId, motionEmph: _emphId, motionOut: _outId });
  }
  _syncCapControls();
  renderCapGallery();
}
function _syncCapControls() {
  var tpl = csTemplateById(_capTplId) || CAPTION_TEMPLATES[0];
  var toHex = function (c) { return /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#ffffff"; };
  $("capColor").value = toHex(_capOpts.color || tpl.color);
  $("capAccent").value = toHex(_capOpts.accent || tpl.accent);
  var sc = _capOpts.scale || 100, y = _capOpts.y != null ? _capOpts.y : Math.round(tpl.y * 100);
  $("capScale").value = sc; $("capScaleVal").textContent = sc + "%";
  $("capY").value = y; $("capYVal").textContent = y + "% from top";
}
function selectCapSource(src) {
  _capSource = src === "mogrt" ? "mogrt" : "styled";
  document.querySelectorAll("#capSourceSeg .seg-btn").forEach(function (b) { b.classList.toggle("is-on", b.getAttribute("data-src") === _capSource); });
  $("capStyledBody").classList.toggle("is-hidden", _capSource !== "styled");
  $("capMogrtBody").classList.toggle("is-hidden", _capSource !== "mogrt");
  $("refreshAnimBtn").style.display = _capSource === "mogrt" ? "" : "none";
  var styled = _capSource === "styled";
  $("wordByWordRow").style.display = styled ? "" : "none";
  $("capTweaks").style.display = styled ? "" : "none";
  $("styleLookRow").style.display = styled ? "none" : "";
  $("styleCaptionsNote").style.display = styled ? "none" : "";
  $("stylePreview").style.display = styled ? "none" : "";
  $("capHeroWrap").style.display = styled ? "" : "none";
  $("mogrtStage").style.display = styled ? "none" : "";
  _updateMogrtStage();
  $("styleIntro").textContent = styled
    ? "Off: the style's own fonts. On: your Sinhala and English fonts below."
    : "Off: each clip keeps the template's own font and look. On: your fonts, size and colour below are used for every clip.";
  if (!styled && _capAnim) { cancelAnimationFrame(_capAnim); _capAnim = null; }
  if (_capSource === "styled") renderCapGallery();
}

var _capRedraw = null;
function capRedrawSoon() { clearTimeout(_capRedraw); _capRedraw = setTimeout(function () { if (_capSource === "styled") renderCapGallery(); }, 150); }

function _updateMogrtStage() {
  var t = (selectedAnimIndex !== null && animTemplates[selectedAnimIndex]) ? animTemplates[selectedAnimIndex] : null;
  if ($("mogrtStageName")) $("mogrtStageName").textContent = t ? t.name : "No template chosen";
}
function selectAnimTab(name) {
  document.querySelectorAll("#animTabs .seg-btn").forEach(function (b) {
    var on = b.getAttribute("data-atab") === name;
    b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll("#tab-animate .anim-pane").forEach(function (p) { p.hidden = p.getAttribute("data-apane") !== name; });
  var stage = $("animStage"), pane = document.querySelector('#tab-animate .anim-pane[data-apane="' + name + '"]');
  if (stage && pane) {
    var top = pane.getBoundingClientRect().top + window.scrollY - stage.offsetHeight - 6;
    if (window.scrollY > top) window.scrollTo(0, Math.max(0, top));
  }
}

var _videoTracks = [];
var _trackUserPicked = false;
function _setTrack(i) {
  var sel = $("animTrack");
  sel.innerHTML = "";
  var o = document.createElement("option"); o.value = String(i); o.textContent = "V" + (i + 1); sel.appendChild(o);
  sel.value = String(i);
  $("trackBtnLabel").textContent = "V" + (i + 1);
  renderTrackList();
  updatePlaceSummary();
}
function renderTrackList() {
  var list = $("trackList"); if (!list) return;
  list.innerHTML = "";
  var cur = parseInt($("animTrack").value, 10) || 0;
  if (!_videoTracks.length) {
    var p = document.createElement("p"); p.className = "hint";
    p.textContent = "Open a sequence in Premiere, then press refresh.";
    list.appendChild(p); return;
  }
  _videoTracks.forEach(function (t) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "track-item" + (t.index === cur ? " is-on" : "");
    b.innerHTML = "<b>V" + (t.index + 1) + "</b><span>" + (t.clips ? t.clips + " clip" + (t.clips === 1 ? "" : "s") : "empty") + "</span>";
    b.addEventListener("click", function () { _trackUserPicked = true; _setTrack(t.index); closeTrackPop(); });
    list.appendChild(b);
  });
}
async function refreshVideoTracks(autoPick) {
  var r = await callJsx("ppListVideoTracks()");
  _videoTracks = r && r.ok ? r.tracks : [];
  var cur = parseInt($("animTrack").value, 10);
  if (_videoTracks.length && (autoPick && !_trackUserPicked || !(cur < _videoTracks.length))) {
    var empty = _videoTracks.filter(function (t) { return t.index > 0 && !t.clips; })[0] ||
                _videoTracks.filter(function (t) { return !t.clips; })[0];
    cur = empty ? empty.index : _videoTracks.length - 1;
  }
  _setTrack(isFinite(cur) && cur >= 0 ? cur : 1);
}
function openTrackPop() {
  if (_currentPage !== "place") showPage("place");
  if (_placeMode !== "styled") { _placeMode = "styled"; applyPlaceMode(); }
}
function closeTrackPop() {}

function initAnimLayout() {
  document.querySelectorAll("#animTabs .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () { selectAnimTab(b.getAttribute("data-atab")); });
  });
  $("trackRefreshBtn").addEventListener("click", function () { refreshVideoTracks(false); });
  _setTrack(1);
}

function initCaptionStyles(uiPrefs) {
  try { initAnimLayout(); } catch (e) { console.error("anim layout:", e); }
  if (typeof CAPTION_TEMPLATES === "undefined") { selectCapSource("mogrt"); $("capSourceSeg").style.display = "none"; return; }
  _capOpts = uiPrefs.capOpts && typeof uiPrefs.capOpts === "object" ? uiPrefs.capOpts : {};
  _capTplId = csTemplateById(uiPrefs.capTpl) ? uiPrefs.capTpl : "boldPop";
  _capMix = (uiPrefs.capMix instanceof Array ? uiPrefs.capMix : []).filter(function (id) { return csTemplateById(id); });
  _capMixOn = !!uiPrefs.capMixOn && _capMix.length > 0;
  _capMixMode = uiPrefs.capMixMode === "random" ? "random" : "order";
  if (_capMixOn) _capTplId = _capMix[0];
  $("capMixToggle").addEventListener("change", function () {
    _capMixOn = this.checked;
    if (_capMixOn && _capMix.indexOf(_capTplId) < 0) _capMix = [_capTplId];
    if (_capMixOn) _capTplId = _capMix[0];
    saveUiPrefs({ capMixOn: _capMixOn, capMix: _capMix, capTpl: _capTplId });
    _syncCapControls(); renderCapGallery();
  });
  document.querySelectorAll("#capMixMode .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () { _capMixMode = b.getAttribute("data-mix"); saveUiPrefs({ capMixMode: _capMixMode }); renderCapGallery(); });
  });
  try { initHook(uiPrefs); } catch (e) { console.error("hook:", e); }
  document.querySelectorAll("#capSourceSeg .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () { selectCapSource(b.getAttribute("data-src")); saveUiPrefs({ capSource: _capSource }); });
  });
  var save = function () { saveUiPrefs({ capOpts: _capOpts }); capRedrawSoon(); };
  $("capColor").addEventListener("input", function () { _capOpts.color = this.value; save(); });
  $("capAccent").addEventListener("input", function () { _capOpts.accent = this.value; save(); });
  $("capScale").addEventListener("input", function () { _capOpts.scale = parseInt(this.value, 10); $("capScaleVal").textContent = this.value + "%"; save(); });
  $("capY").addEventListener("input", function () { _capOpts.y = parseInt(this.value, 10); $("capYVal").textContent = this.value + "% from top"; save(); });
  _capWordByWord = uiPrefs.wordByWord !== false;
  $("wordByWordToggle").checked = _capWordByWord;
  $("wordByWordToggle").addEventListener("change", function () { _capWordByWord = this.checked; saveUiPrefs({ wordByWord: _capWordByWord }); renderCapGallery(); });
  $("motionGallery").addEventListener("click", function () { setTimeout(_capPlayPreview, 0); });
  $("capResetColors").addEventListener("click", function () { delete _capOpts.color; delete _capOpts.accent; _syncCapControls(); save(); });
  var ts = $("panelTextStyle");
  if (ts) { ts.addEventListener("change", capRedrawSoon); ts.addEventListener("click", capRedrawSoon); }
  _capCat = typeof CS_CATEGORIES !== "undefined" && CS_CATEGORIES.some(function (c) { return c.id === uiPrefs.capCat; }) ? uiPrefs.capCat : "all";
  renderCapCats();
  if (typeof csLoadFonts === "function") csLoadFonts(function () { if (_capSource === "styled") renderCapGallery(); });
  _syncCapControls();
  selectCapSource(uiPrefs.capSource);
  if (!uiPrefs.capTpl) selectCapTemplate(_capTplId, true);
}

function _capOutDir(projectPath, jobId) {
  var base = "";
  if (projectPath && /\.prproj$/i.test(projectPath)) base = path.dirname(projectPath);
  if (!base) base = path.join(os.homedir(), "Documents");
  return path.join(base, "Upasirasi Captions", jobId);
}

async function handleAddStyledCaptions() {
  var vTrack = parseInt($("animTrack").value, 10) || 0;
  var btn = $("addAnimBtn");
  var tpl = _capTpl();
  tpl.chunk = $("animWordSplitToggle").checked ? Math.max(1, parseInt($("animWordsPerClip").value, 10) || tpl.chunk || 4) : 0;

  var info = await callJsx("ppGetFrameInfo()");
  if (!info.ok) { animShowError(info.error || "Open a sequence first."); return; }
  var segs = currentSegments.map(function (s) { return { start: s.start, end: s.end, text: s.uniText != null ? s.uniText : s.text, hook: !!s.hook }; });
  var hookCount = segs.filter(function (s) { return s.hook; }).length;
  var first = segs[0].start, last = segs[segs.length - 1].end;
  var busy = await callJsx("ppCaptionTrackBusy(" + vTrack + "," + first + "," + last + ")");
  if (!busy.ok) { animShowError(busy.error); return; }
  if (busy.busy > 0) {
    animShowError("V" + (vTrack + 1) + " already has " + busy.busy + " clip" + (busy.busy === 1 ? "" : "s") + " where the captions go. Pick an empty track under Video track (or add one with Sequence > Add Tracks), so nothing of yours is covered.");
    refreshVideoTracks(false); openTrackPop();
    return;
  }

  var run = _animBegin();
  $("animErrorBanner").style.display = "none";
  $("animSuccessBanner").style.display = "none";
  $("animProgressWrap").style.display = ""; $("animStopBanner").style.display = "none";
  var label = $("animProgressLabel");
  label.textContent = "Drawing captions…";
  _animStatusIntoView();

  var jobId = Date.now().toString(36);
  var outDir = _capOutDir(info.projectPath, jobId);
  var fo = _capFontOpt();
  var motionOn = animAnyOn();
  var fps = info.fps > 0 ? info.fps : 30;
  var placed = 0, total = 0;
  var q = function (t) { return Math.round(t * fps) / fps; };
  var mixIds = _capMixIds(), mixPick = _capMixPicker(mixIds), mixTpls = {};
  mixIds.forEach(function (id) { var t = _capTplFor(id); t.chunk = tpl.chunk; mixTpls[id] = t; });
  var mixFor = mixIds.length > 1 ? function (ci) { return mixTpls[mixPick(ci)]; } : null;
  try {
    var items = await new Promise(function (resolve, reject) {
      csRenderJob({
        segments: segs, tpl: tpl, W: info.w, H: info.h, outDir: outDir, prefix: "SS_" + jobId,
        colors: _capColors(), scale: (_capOpts.scale || 100) / 100, siFonts: fo.siFonts, siLegacy: fo.siLegacy, enFamily: fo.enFamily, siKwFonts: fo.siKwFonts, siKwLegacy: fo.siKwLegacy,
        tplFor: mixFor,
        hookTpl: _hookTpl(), hookY: _hook.y / 100, hookMotionFor: _hookMotion, hookAnim: _hook.anim || "build",
        fps: fps, wordReveal: _capWordByWord ? csRevealFx(_motionId) : null,
        motionFor: motionOn ? function (d) { return currentMotion(d, _capWordByWord); } : null,
        isCancelled: function () { return run.cancel; },
        onProgress: function (d, n) { if (!run.cancel) label.textContent = "Drawing captions… " + d + " / " + n; }
      }, function (err, list) { if (err) reject(err); else resolve(list); });
    });
    var placeList = [];
    items.forEach(function (it) {
      var s = q(it.start), e = q(it.end);
      if (e - s < 0.5 / fps) return;
      placeList.push({ name: path.basename(it.path), path: it.path, start: s, end: e, motion: it.motion });
    });
    if (!placeList.length) throw new Error("No captions to place.");
    total = placeList.length;
    if (run.cancel) throw { stopped: true };

    var binName = "Upasirasi Captions";
    label.textContent = "Importing " + placeList.length + " caption images…";
    var imp = await callJsx("ppCaptionImport('" + esc(JSON.stringify(placeList.map(function (p) { return p.path; }))) + "','" + esc(binName) + "')");
    if (!imp.ok) throw new Error(imp.error || "Import failed.");

    var failed = [], motionWarn = "";
    for (var i = 0; i < placeList.length; i += 20) {
      if (run.cancel) throw { stopped: true };
      label.textContent = "Placing captions on V" + (vTrack + 1) + "… " + Math.min(i + 20, placeList.length) + " / " + placeList.length;
      var batch = placeList.slice(i, i + 20).map(function (p) { return { name: p.name, start: p.start, end: p.end, motion: p.motion }; });
      var r = await callJsx("ppCaptionPlace('" + esc(JSON.stringify({ binName: binName, vTrack: vTrack, motionOn: motionOn || hookCount > 0, items: batch })) + "')");
      if (!r.ok && !r.placed) throw new Error(r.error || (r.failed && r.failed[0]) || "Couldn't place the captions.");
      placed += r.placed || 0;
      failed = failed.concat(r.failed || []);
      if (r.motionWarn && !motionWarn) motionWarn = r.motionWarn;
    }
    _animEnd();
    var msg = "Placed " + placed + " caption clip" + (placed === 1 ? "" : "s") + " on V" + (vTrack + 1) + " in " + _capStyleLabel();
    if (_capWordByWord) msg += ", word by word";
    if (motionOn) msg += ", " + animComboName();
    msg += motionWarn ? ". Some keyframes couldn't be added (" + motionWarn + ")." : ".";
    if (failed.length) msg += " " + failed.length + " couldn't be placed (" + failed[0] + ").";
    if (hookCount) msg += " " + hookCount + " hook line" + (hookCount === 1 ? "" : "s") + " in the \u201c" + _hookTpl().name + "\u201d hook style.";
    msg += " The images are in the project bin “" + binName + "” and on disk in " + outDir + ".";
    animShowSuccess(msg);
  } catch (e) {
    _animEnd();
    if (e && e.stopped) {
      if (!placed) { try { fs.readdirSync(outDir).forEach(function (f) { try { fs.unlinkSync(path.join(outDir, f)); } catch (x) {} }); fs.rmdirSync(outDir); } catch (x) {} }
      animShowStopped(_animStoppedMsg(placed, total, vTrack, "caption clips"));
      return;
    }
    animShowError(String(e && e.message || e));
  }
}

function refreshElevenKeyCard() {
  var has = elevenKeyReady();
  var b = $("elKeyBadge");
  if (b) { b.textContent = has ? "Saved" : "Optional"; b.classList.toggle("badge-ok", has); b.classList.toggle("badge-info", !has); }
  $("elRemoveKeyBtn").style.display = has ? "" : "none";
  updateEngineHint();
  try { refreshSetupChecklist(); } catch (e) {}
}
function initElevenKeyCard() {
  var saved = elevenLoadKey();
  if (saved) { $("elKey").value = saved; $("elKeyStatus").textContent = "Key loaded from this machine."; }
  $("elToggleKeyBtn").addEventListener("click", function () { var i = $("elKey"); i.type = i.type === "password" ? "text" : "password"; });
  $("elSaveKeyBtn").addEventListener("click", function () {
    var k = $("elKey").value.trim();
    if (!k) { $("elKeyStatus").textContent = "Paste a key first."; return; }
    var r = elevenSaveKey(k);
    $("elKeyStatus").textContent = r === true ? keySavedNote(r) + " Select ElevenLabs under Transcribe with to use it." : keySavedNote(r);
    refreshElevenKeyCard();
  });
  $("elTestKeyBtn").addEventListener("click", function () {
    var k = $("elKey").value.trim() || elevenLoadKey();
    $("elKeyStatus").textContent = "Checking the key…";
    elevenTestKey(k, function (err, kind) {
      if (err) { $("elKeyStatus").textContent = err.message; return; }
      $("elKeyStatus").textContent = kind === "restricted"
        ? "Key is valid but restricted. Make sure Speech to Text is enabled for it."
        : "Key works.";
    });
  });
  $("elRemoveKeyBtn").addEventListener("click", function () {
    elevenRemoveKey(); $("elKey").value = "";
    $("elKeyStatus").textContent = "Key removed from this computer.";
    if (currentEngine === "elevenlabs") selectEngine("gemini");
    refreshElevenKeyCard();
  });
  refreshElevenKeyCard();
}

var _fontFamilies = [];
var _textStyle = null;
var SI_FONT_PREFS = ["Iskoola Pota", "Noto Sans Sinhala", "Sinhala Sangam MN", "Noto Serif Sinhala", "Sinhala MN", "Nirmala UI"];
var EN_FONT_PREFS = ["Montserrat", "Arial", "Helvetica Neue", "Helvetica", "Segoe UI", "Roboto"];

function _siIsLegacy(f) { return !!f && (f.legacy || !f.sinhala); }
function _famByName(name) { for (var i = 0; i < _fontFamilies.length; i++) if (_fontFamilies[i].family === name) return _fontFamilies[i]; return null; }
function _famByPs(ps) {
  for (var i = 0; i < _fontFamilies.length; i++) for (var j = 0; j < _fontFamilies[i].styles.length; j++) if (_fontFamilies[i].styles[j].ps === ps) return _fontFamilies[i];
  return null;
}

function _fillFamilies(sel, kind, currentFamily, prefs) {
  var list = _fontFamilies.filter(function (f) { return kind === "si" ? f.sinhala : f.latin; });
  sel.innerHTML = "";
  if (!list.length && (kind !== "si" || !_fontFamilies.some(function (f) { return f.latin; }))) {
    var o = document.createElement("option"); o.value = ""; o.textContent = kind === "si" ? "No Sinhala fonts found" : "No fonts found"; sel.appendChild(o);
    return;
  }
  var addGroup = function (label, items) {
    if (!items.length) return;
    var g = document.createElement("optgroup"); g.label = label;
    items.forEach(function (f) { var o = document.createElement("option"); o.value = f.family; o.textContent = f.family; g.appendChild(o); });
    sel.appendChild(g);
  };
  if (kind === "si") {
    addGroup("Unicode Sinhala fonts", list.filter(function (f) { return !f.legacy; }));
    addGroup("FM fonts (legacy, auto-converted)", list.filter(function (f) { return f.legacy; }));
    addGroup("Other installed fonts", _fontFamilies.filter(function (f) { return !f.sinhala && f.latin; }));
  } else addGroup("Installed fonts", list);
  var pick = currentFamily && _famByName(currentFamily) && (kind !== "si" || _famByName(currentFamily).sinhala || _famByName(currentFamily).latin) ? currentFamily : null;
  for (var i = 0; !pick && i < prefs.length; i++) if (list.some(function (f) { return f.family === prefs[i]; })) pick = prefs[i];
  sel.value = pick || (list[0] ? list[0].family : sel.querySelector("option").value);
}
function _fillStyles(sel, family, currentPs) {
  var f = _famByName(family);
  sel.innerHTML = "";
  (f ? f.styles : []).forEach(function (s) { var o = document.createElement("option"); o.value = s.ps; o.textContent = s.style; sel.appendChild(o); });
  if (currentPs && f && f.styles.some(function (s) { return s.ps === currentPs; })) sel.value = currentPs;
  sel.disabled = !f || f.styles.length < 2;
}

function _readStyleUi() {
  var flags = {};
  document.querySelectorAll("#styleFlags .seg-btn").forEach(function (b) { flags[b.getAttribute("data-flag")] = b.classList.contains("is-on"); });
  var size = parseInt($("styleSize").value, 10);
  return {
    on: $("styleEnable").checked,
    siFamily: $("styleSiFamily").value, siPs: $("styleSiStyle").value,
    enFamily: $("styleEnFamily").value, enPs: $("styleEnStyle").value,
    si2On: $("styleSi2On").checked, si2Family: $("styleSi2Family").value, si2Ps: $("styleSi2Style").value,
    size: isFinite(size) && size >= 10 ? Math.min(400, size) : 0,
    bold: !!flags.bold, italic: !!flags.italic, caps: !!flags.caps,
    colorOn: $("styleColorOn").checked, color: $("styleColor").value
  };
}

function _hexToRgb(h) { var m = /^#?([0-9a-f]{6})$/i.exec(h || ""); if (!m) return null; var n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function currentTextStyle() {
  if (!_textStyle || !_textStyle.on || !_fontFamilies.length) return null;
  var si = _famByPs(_textStyle.siPs), en = _famByPs(_textStyle.enPs);
  if (!si && !en) return null;
  return {
    siFont: si ? _textStyle.siPs : "", siLegacy: _siIsLegacy(si), enFont: en ? _textStyle.enPs : "",
    size: _textStyle.size, bold: _textStyle.bold, italic: _textStyle.italic, caps: _textStyle.caps,
    color: _textStyle.colorOn ? _hexToRgb(_textStyle.color) : null
  };
}

function styledText(text, style) {
  var parts = [];
  var isSi = function (ch) { var c = ch.charCodeAt(0); return (c >= 0x0D80 && c <= 0x0DFF) || c === 0x200D || c === 0x200C; };
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    var kind = /\s/.test(ch) ? null : (isSi(ch) ? "si" : "en");
    var last = parts[parts.length - 1];
    if (!kind) { if (last) last.t += ch; else parts.push({ k: null, t: ch }); continue; }
    if (last && (last.k === kind || last.k === null)) { last.k = kind; last.t += ch; }
    else parts.push({ k: kind, t: ch });
  }
  var out = "", runs = [];
  parts.forEach(function (p) {
    var k = p.k || "en";
    var t = (k === "si" && style.siLegacy && typeof unicodeToFM === "function") ? unicodeToFM(p.t) : p.t;
    var font = k === "si" ? (style.siFont || style.enFont) : (style.enFont || style.siFont);
    var prev = runs[runs.length - 1];
    if (prev && prev.font === font) prev.len += t.length; else runs.push({ len: t.length, font: font });
    out += t;
  });
  return { text: out, runs: runs };
}

function renderStylePreview() {
  var box = $("stylePreview"); if (!box) return;
  var ui = _readStyleUi();
  var sample = "";
  for (var i = 0; i < currentSegments.length && !sample; i++) {
    var t = currentSegments[i].uniText != null ? currentSegments[i].uniText : currentSegments[i].text;
    if (/[඀-෿]/.test(t)) sample = t;
  }
  if (!sample) sample = "අපි අද Facebook live එකක් කරමු 2026";
  var siF = _famByPs(ui.siPs), enF = _famByPs(ui.enPs);
  var st = styledText(sample, { siFont: "si", enFont: "en", siLegacy: _siIsLegacy(siF) });
  var styleOf = function (fam, ps) {
    var s = fam ? fam.styles.filter(function (x) { return x.ps === ps; })[0] : null;
    var name = s ? s.style : "";
    return "font-family:'" + (fam ? fam.family.replace(/'/g, "") : "inherit") + "';" +
      "font-weight:" + (ui.bold || /bold|black|heavy/i.test(name) ? 700 : /light|thin/i.test(name) ? 300 : 400) + ";" +
      "font-style:" + (ui.italic || /italic|oblique/i.test(name) ? "italic" : "normal") + ";";
  };
  box.innerHTML = "";
  var pos = 0;
  st.runs.forEach(function (r) {
    var span = document.createElement("span");
    span.textContent = st.text.substr(pos, r.len); pos += r.len;
    span.setAttribute("style", r.font === "si" ? styleOf(siF, ui.siPs) : styleOf(enF, ui.enPs) + (ui.caps ? "text-transform:uppercase;" : ""));
    if (r.font === "en") span.className = "run-en";
    box.appendChild(span);
  });
  box.style.color = ui.colorOn ? ui.color : "#fff";
  box.style.fontSize = ui.size ? Math.max(14, Math.min(40, Math.round(ui.size / 4))) + "px" : "";
  $("styleBody").classList.toggle("is-off", !ui.on);
  $("styleSi2Field").classList.toggle("is-dim", !ui.si2On);
  $("styleSiHint").textContent = !siF ? ""
    : siF.legacy ? "FM font: Sinhala is converted to FM automatically when the clips are placed."
    : !siF.sinhala ? "This font has no Unicode Sinhala letters, so Sinhala is converted to FM encoding for it. Use it only if the sample shows Sinhala."
    : "Unicode font: Sinhala is placed as normal Unicode text.";
}

function _saveTextStyle() {
  _textStyle = _readStyleUi();
  saveUiPrefs({ textStyle: _textStyle });
  renderStylePreview();
  try { capRedrawSoon(); _capPlayPreview(); } catch (e) {}
}

var _fontPickers = {};
var FONT_SAMPLE_SI = "අපි අද කතා කරමු", FONT_SAMPLE_EN = "The quick brown fox 123";
function _fpEsc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
function initFontPicker(selId, kind) {
  var sel = $(selId); if (!sel) return;
  var wrap = sel.closest(".select-wrap"), field = sel.closest(".field");
  wrap.style.display = "none";
  var btn = document.createElement("button");
  btn.type = "button"; btn.className = "font-btn"; btn.setAttribute("aria-haspopup", "listbox");
  wrap.parentNode.insertBefore(btn, wrap);
  var pop = document.createElement("div");
  pop.className = "font-pop"; pop.hidden = true;
  pop.innerHTML = '<input type="search" class="input font-search" placeholder="Search fonts…" aria-label="Search fonts" /><div class="font-list" role="listbox"></div>';
  field.appendChild(pop);
  var search = pop.querySelector(".font-search"), list = pop.querySelector(".font-list");
  var sampleFor = function (legacy) {
    if (kind !== "si") return FONT_SAMPLE_EN;
    return legacy && typeof unicodeToFM === "function" ? unicodeToFM(FONT_SAMPLE_SI) : FONT_SAMPLE_SI;
  };
  var isLegacy = function (name) { return kind === "si" && _siIsLegacy(_famByName(name)); };
  var syncBtn = function () {
    var v = sel.value, has = !!v && sel.options.length && sel.options[0].value !== "";
    btn.innerHTML = has
      ? '<span class="font-btn-name">' + _fpEsc(v) + (isLegacy(v) ? ' <i class="font-tag">FM</i>' : "") + '</span><span class="font-btn-sample" style="font-family:&quot;' + _fpEsc(v) + '&quot;">' + _fpEsc(sampleFor(isLegacy(v))) + '</span><svg class="i"><use href="#i-chevron-down"/></svg>'
      : '<span class="font-btn-name">' + _fpEsc(sel.options[0] ? sel.options[0].textContent : "No fonts") + '</span>';
    btn.disabled = !has;
  };
  var render = function () {
    var q = search.value.trim().toLowerCase();
    list.innerHTML = "";
    var groups = sel.querySelectorAll("optgroup");
    var sets = groups.length ? Array.prototype.map.call(groups, function (g) { return { label: g.label, opts: g.querySelectorAll("option") }; })
                             : [{ label: "", opts: sel.querySelectorAll("option") }];
    var shown = 0;
    sets.forEach(function (set) {
      var items = Array.prototype.filter.call(set.opts, function (o) { return o.value && (!q || o.value.toLowerCase().indexOf(q) !== -1); });
      if (!items.length) return;
      if (set.label) {
        var h = document.createElement("div"); h.className = "font-group";
        h.innerHTML = "<span>" + _fpEsc(set.label) + "</span><span>" + items.length + "</span>";
        list.appendChild(h);
      }
      items.forEach(function (o) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "font-row" + (o.value === sel.value ? " is-on" : ""); b.setAttribute("role", "option");
        b.innerHTML = '<span class="font-row-name">' + _fpEsc(o.value) + '</span><span class="font-row-sample" style="font-family:&quot;' + _fpEsc(o.value) + '&quot;">' + _fpEsc(sampleFor(isLegacy(o.value))) + '</span>';
        b.addEventListener("mouseenter", function () { _fontHoverPreview(selId, o.value); });
        b.addEventListener("focus", function () { _fontHoverPreview(selId, o.value); });
        b.addEventListener("click", function () {
          _fontHover = null;
          sel.value = o.value;
          sel.dispatchEvent(new Event("change", { bubbles: true }));
          close(); syncBtn();
        });
        list.appendChild(b); shown++;
      });
    });
    if (!shown) { var e = document.createElement("p"); e.className = "hint"; e.textContent = "No font matches “" + search.value + "”."; list.appendChild(e); }
  };
  var open = function () {
    Object.keys(_fontPickers).forEach(function (k) { if (_fontPickers[k] && k !== selId) _fontPickers[k].close(); });
    pop.hidden = false; search.value = ""; render();
    var cur = list.querySelector(".font-row.is-on"); if (cur) cur.scrollIntoView({ block: "nearest" });
    try { pop.scrollIntoView({ block: "nearest" }); } catch (e) {}
    setTimeout(function () { try { search.focus(); } catch (e) {} }, 0);
  };
  var close = function () { pop.hidden = true; if (_fontHover && _fontHover.selId === selId) _fontHoverPreview(selId, null); };
  list.addEventListener("mouseleave", function () { if (_fontHover && _fontHover.selId === selId) _fontHoverPreview(selId, null); });
  btn.addEventListener("click", function (e) { e.stopPropagation(); if (pop.hidden) open(); else close(); });
  pop.addEventListener("click", function (e) { e.stopPropagation(); });
  search.addEventListener("input", render);
  search.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { close(); btn.focus(); }
    if (e.key === "Enter") { var f = list.querySelector(".font-row"); if (f) f.click(); }
  });
  document.addEventListener("click", function () { if (!pop.hidden) close(); });
  _fontPickers[selId] = { sync: syncBtn, close: close };
  syncBtn();
}
function syncFontPickers() { Object.keys(_fontPickers).forEach(function (k) { _fontPickers[k].sync(); }); }

function loadFontLists(force) {
  var status = $("styleStatus");
  status.textContent = "Reading installed fonts…";
  listInstalledFonts(!!force, function (err, res) {
    if (err) { status.textContent = "Couldn't read the installed fonts: " + err.message; return; }
    _fontFamilies = res.families || [];
    var saved = _textStyle || {};
    var siSaved = _famByPs(saved.siPs), enSaved = _famByPs(saved.enPs);
    _fillFamilies($("styleSiFamily"), "si", siSaved ? siSaved.family : saved.siFamily, SI_FONT_PREFS);
    _fillStyles($("styleSiStyle"), $("styleSiFamily").value, saved.siPs);
    var si2Saved = _famByPs(saved.si2Ps);
    var si2Prefs = SI_FONT_PREFS.filter(function (n) { return n !== $("styleSiFamily").value; });
    _fillFamilies($("styleSi2Family"), "si", si2Saved ? si2Saved.family : saved.si2Family, si2Prefs);
    _fillStyles($("styleSi2Style"), $("styleSi2Family").value, saved.si2Ps);
    _fillFamilies($("styleEnFamily"), "en", enSaved ? enSaved.family : saved.enFamily, EN_FONT_PREFS);
    _fillStyles($("styleEnStyle"), $("styleEnFamily").value, saved.enPs);
    var nSi = _fontFamilies.filter(function (f) { return f.sinhala; }).length;
    status.textContent = _fontFamilies.length + " font families on this computer (" + nSi + " with Sinhala). New font installed? Press ⟳.";
    if (_textStyle) _textStyle = _readStyleUi();
    syncFontPickers();
    renderStylePreview();
    try { capRedrawSoon(); } catch (e) {}
  });
}

function initTextStyle(uiPrefs) {
  _textStyle = uiPrefs.textStyle || null;
  var s = _textStyle || {};
  $("styleEnable").checked = !!s.on;
  $("styleSize").value = s.size ? s.size : "";
  $("styleColorOn").checked = !!s.colorOn;
  if (s.color) $("styleColor").value = s.color;
  document.querySelectorAll("#styleFlags .seg-btn").forEach(function (b) {
    b.classList.toggle("is-on", !!s[b.getAttribute("data-flag")]);
    b.addEventListener("click", function () { b.classList.toggle("is-on"); _saveTextStyle(); });
  });
  var fontsOn = function () { if (!$("styleEnable").checked) $("styleEnable").checked = true; };
  $("styleSiFamily").addEventListener("change", function () { fontsOn(); _fillStyles($("styleSiStyle"), $("styleSiFamily").value, null); _saveTextStyle(); });
  $("styleSi2On").checked = !!s.si2On;
  $("styleSi2Family").addEventListener("change", function () { fontsOn(); $("styleSi2On").checked = true; _fillStyles($("styleSi2Style"), $("styleSi2Family").value, null); _saveTextStyle(); });
  $("styleSi2Style").addEventListener("change", function () { fontsOn(); $("styleSi2On").checked = true; _saveTextStyle(); });
  $("styleSi2On").addEventListener("change", function () { if ($("styleSi2On").checked) fontsOn(); _saveTextStyle(); });
  $("styleEnFamily").addEventListener("change", function () { fontsOn(); _fillStyles($("styleEnStyle"), $("styleEnFamily").value, null); _saveTextStyle(); });
  ["styleSiStyle", "styleEnStyle"].forEach(function (id) { $(id).addEventListener("change", fontsOn); });
  ["styleSiStyle", "styleEnStyle", "styleEnable", "styleColorOn"].forEach(function (id) { $(id).addEventListener("change", _saveTextStyle); });
  ["styleSize", "styleColor"].forEach(function (id) { $(id).addEventListener("input", _saveTextStyle); });
  $("styleRefreshFontsBtn").addEventListener("click", function () { loadFontLists(true); });
  try { initFontPicker("styleSiFamily", "si"); initFontPicker("styleSi2Family", "si"); initFontPicker("styleEnFamily", "en"); } catch (e) { console.error("font picker:", e); }
  loadFontLists(false);
}

var UPDATE_REPO = "l4km47/upasirasi";
var _lastUpdateCheck = null;

function checkUpdateSilently() {
  checkForUpdate(UPDATE_REPO, extensionRoot,
    function (res) { _lastUpdateCheck = res; renderUpdateStatus(res); },
    function () { var el = $("updateStatus"); if (el) el.textContent = "Couldn't check for updates."; }
  );
}

function renderUpdateStatus(res) {
  var statusEl = $("updateStatus");
  if (!statusEl) return;
  var on = res.updateAvailable;
  statusEl.textContent = on ? "You're on v" + res.localVersion + "." : "You're up to date (v" + res.localVersion + ").";
  $("updateAvailableBanner").style.display = on ? "flex" : "none";
  $("updateVersionLabel").textContent = "Update available: v" + res.remoteVersion;
  $("updateNotes").textContent = res.notes || "";
  var dl = $("downloadUpdateBtn");
  dl.style.display = on ? "" : "none";
  dl.disabled = false;
  dl.textContent = res.setup && res.sums ? "Download and install" : "Open download page";
  if (on && res.setup && res.setup.size) $("updateVersionLabel").textContent += " (" + (res.setup.size / 1048576).toFixed(1) + " MB)";
  ["homeUpdateDot", "settingsUpdateDot"].forEach(function (id) { var d = $(id); if (d) d.style.display = on ? "" : "none"; });
}

function handleCheckUpdate() {
  var btn = $("checkUpdateBtn");
  btn.disabled = true;
  $("updateStatus").textContent = "Checking…";
  $("updateErrorBanner").style.display = "none";
  checkForUpdate(UPDATE_REPO, extensionRoot,
    function (res) { btn.disabled = false; _lastUpdateCheck = res; renderUpdateStatus(res); },
    function (err) {
      btn.disabled = false;
      $("updateStatus").textContent = "Couldn't reach GitHub.";
      showUpdateError("Update check failed", err.message);
    }
  );
}

function showUpdateError(title, msg) {
  $("updateErrorTitle").textContent = title;
  $("updateErrorMsg").textContent = msg;
  $("updateErrorBanner").style.display = "flex";
}

function handleDownloadUpdate() {
  var res = _lastUpdateCheck, btn = $("downloadUpdateBtn"), st = $("updateStatus");
  var page = (res && res.url) || "https://github.com/" + UPDATE_REPO + "/releases";
  $("updateErrorBanner").style.display = "none";
  if (!res || !res.setup || !res.sums) {
    try { cs.openURLInDefaultBrowser(page); } catch (e) {}
    st.textContent = "Opened the download page in your browser: " + page;
    return;
  }
  btn.disabled = true;
  var label = "Downloading v" + res.remoteVersion + "… ";
  st.textContent = label;
  downloadUpdate(res, function (got, total) {
    st.textContent = label + (total ? Math.min(100, Math.floor(got * 100 / total)) + "%" : (got / 1048576).toFixed(1) + " MB");
  }, function (err, file) {
    if (err) {
      btn.disabled = false;
      st.textContent = "The update didn't download.";
      showUpdateError("Download failed", err.message + " You can also download it from " + page);
      return;
    }
    st.textContent = "Checksum OK. Starting the installer…";
    runInstaller(file, function (e2) {
      btn.disabled = false;
      if (e2) {
        st.textContent = "The installer didn't start.";
        showUpdateError("Install failed", "Couldn't start the installer (" + e2.message + "). It's saved at " + file + ". Run it from there.");
        return;
      }
      st.textContent = "The installer is open. When it finishes, " + (HOST.isResolve
        ? "close this window and open Upasirasi again from Workspace > Workflow Integrations."
        : "close and reopen Premiere Pro.");
    });
  });
}

var IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || "");

function applyPlatformShortcuts() {
  var undo = IS_MAC ? "Cmd+Z" : "Ctrl+Z", redo = IS_MAC ? "Cmd+Shift+Z" : "Ctrl+Y";
  var u = $("editorUndoBtn"), r = $("editorRedoBtn"), h = $("editorKeyHint");
  if (u) u.title = "Undo (" + undo + ")";
  if (r) r.title = "Redo (" + redo + ")";
  if (h) h.textContent = "Drag a block to move it, drag an edge to trim. Space: play/pause. " + undo + " / " + redo + ": undo / redo.";
}

function wireUpdateButtons() {
  var checkBtn = $("checkUpdateBtn");
  if (checkBtn) checkBtn.addEventListener("click", handleCheckUpdate);
  var dlBtn = $("downloadUpdateBtn");
  if (dlBtn) dlBtn.addEventListener("click", handleDownloadUpdate);
}

document.addEventListener("DOMContentLoaded", function () {
  loadJsx();

  wireUpdateButtons();
  try { applyPlatformShortcuts(); } catch (e) {}
  try { checkUpdateSilently(); } catch (e) {}

  initTabs();

  document.querySelectorAll('#lineBreakTabs .seg-btn').forEach(function (btn) {
    btn.addEventListener("click", function () { selectLineBreakMode(btn.dataset.mode); });
  });
  ["input", "change"].forEach(function (evt) {
    $("segmentLen").addEventListener(evt, function () { if (typeof updateAllLineBreakPreviews === "function") updateAllLineBreakPreviews(); });
    $("wordsPerLine").addEventListener(evt, function () { if (typeof updateAllLineBreakPreviews === "function") updateAllLineBreakPreviews(); });
  });

  $("setInBtn").addEventListener("click", handleSetInPoint);
  $("setOutBtn").addEventListener("click", handleSetOutPoint);

  $("openEditorFromSegBtn").addEventListener("click", function () {
    showPage("editor");
  });

  var saved = loadApiKey();
  if (saved) { $("apiKey").value = saved; $("keyStatus").textContent = "Key loaded from this machine."; }

  var uiPrefs = loadUiPrefs();

  document.querySelectorAll("#engineTabs .seg-btn").forEach(function (b) {
    b.addEventListener("click", function () { selectEngine(b.getAttribute("data-engine")); });
  });
  try { initLocalAiCard(); } catch (e) { console.error("local AI card:", e); }
  selectEngine(uiPrefs.engine);
  try { initElevenKeyCard(); } catch (e) { console.error("ElevenLabs card:", e); }
  try { initTextStyle(uiPrefs); } catch (e) { console.error("text style:", e); }
  try { initMotionGallery(uiPrefs); } catch (e) { console.error("motion gallery:", e); }
  try { initCaptionStyles(uiPrefs); } catch (e) { console.error("caption styles:", e); }
  var themePref = (uiPrefs.theme === "auto" || THEME_KEYS.indexOf(uiPrefs.theme) !== -1) ? uiPrefs.theme : "dark";
  applyTheme(themePref);
  applyPrimaryColor(/^#(2563EB|E5654B)$/i.test(uiPrefs.primaryColor || "") ? DEFAULT_PRIMARY_COLOR : uiPrefs.primaryColor);
  applyCompactUi(uiPrefs.compactUi);
  try { cs.addEventListener(CSInterface.THEME_COLOR_CHANGED_EVENT, function () { if (loadUiPrefs().theme === "auto") applyTheme("auto"); }); } catch (e) {}
  populateLanguageSelects(uiPrefs);
  $("sourceLangSelect").addEventListener("change", function () {
    saveUiPrefs({ sourceLang: $("sourceLangSelect").value });
    updateSubtitleLangHint();
  });
  $("targetLangSelect").addEventListener("change", function () {
    saveUiPrefs({ targetLang: $("targetLangSelect").value });
    updateSubtitleLangHint();
    if (sourceSegments.length) handleTranslateToTarget();
  });
  var modelPref = uiPrefs.modelPreference;
  $("modelSelect").value = (modelPref === "fast" || modelPref === "pro") ? modelPref : "flash";
  $("modelSelect").addEventListener("change", function () {
    saveUiPrefs({ modelPreference: $("modelSelect").value });
    try { refreshSttModelList(); } catch (e) {}
  });
  $("themeSelect").value = themePref;
  $("compactUiToggle").checked = uiPrefs.compactUi;
  $("themeSelect").addEventListener("change", function () {
    var v = $("themeSelect").value;
    applyTheme(v);
    saveUiPrefs({ theme: v });
  });
  $("compactUiToggle").addEventListener("change", function () {
    var on = $("compactUiToggle").checked;
    applyCompactUi(on);
    saveUiPrefs({ compactUi: on });
  });
  document.querySelectorAll("#swatches .swatch").forEach(function (b) {
    b.addEventListener("click", function () { saveUiPrefs({ primaryColor: applyPrimaryColor(b.dataset.color) }); });
  });
  $("primaryColorPicker").addEventListener("input", function () { saveUiPrefs({ primaryColor: applyPrimaryColor($("primaryColorPicker").value) }); });
  $("resetPrimaryColorBtn").addEventListener("click", function () {
    saveUiPrefs({ primaryColor: applyPrimaryColor(DEFAULT_PRIMARY_COLOR) });
    $("primaryColorHint").textContent = "Reset to the default colour.";
  });
  initMoreMenu();

  sttModelMode = uiPrefs.sttModelMode === "manual" ? "manual" : "auto";
  ttsModelMode = uiPrefs.ttsModelMode === "manual" ? "manual" : "auto";
  initModelModeTabs("sttModel", function () { return sttModelMode; }, function (m) { sttModelMode = m; saveUiPrefs({ sttModelMode: m }); }, function () { refreshSttModelList(); });
  initModelModeTabs("ttsModel", function () { return ttsModelMode; }, function (m) { ttsModelMode = m; saveUiPrefs({ ttsModelMode: m }); }, function () { refreshTtsModelList(); });

  $("saveKeyBtn").addEventListener("click", function () {
    var k = $("apiKey").value.trim(); if (!k) return;
    $("keyStatus").textContent = keySavedNote(saveApiKey(k));
    refreshSetupChecklist();
  });
  $("testKeyBtn").addEventListener("click", handleTestKey);
  $("diagBtn").addEventListener("click", handleDiagnose);
  $("toggleKeyBtn").addEventListener("click", function () {
    var i = $("apiKey"); i.type = i.type === "password" ? "text" : "password";
  });

  $("findPresetBtn").addEventListener("click", handleFindPreset);
  $("setupKeyBtn").addEventListener("click", function () {
    showPage("settings");
    setTimeout(function () { try { $("panelApiKey").scrollIntoView({ block: "start", behavior: "smooth" }); $("apiKey").focus(); } catch (e) {} }, 60);
  });
  $("setupPresetBtn").addEventListener("click", function () {
    showPage("settings");
    setTimeout(function () { try { $("panelPreset").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) {} }, 60);
    handleFindPreset();
  });
  $("usePresetBtn").addEventListener("click", handleUseSelectedPreset);
  refreshPresetState();

  $("refreshTracksBtn").addEventListener("click", refreshAudioTracks);
  $("refreshSttModelsBtn").addEventListener("click", refreshSttModelList);
  $("generateBtn").addEventListener("click", handleGenerate);
  $("importSrtBtn").addEventListener("click", function () { handleImportSrt(false); });
  $("animImportSrtBtn").addEventListener("click", function () { handleImportSrt(true); });
  $("resetBtn").addEventListener("click", handleReset);
  $("applyBtn").addEventListener("click", handleApply);
  $("exportSrtBtn").addEventListener("click", handleExportSrt);
  $("convertAllFmBtn").addEventListener("click", handleConvertAllFm);
  $("revertAllUniBtn").addEventListener("click", handleRevertAllUni);
  $("translateTargetBtn").addEventListener("click", handleTranslateToTarget);
  $("ttsGenerateBtn").addEventListener("click", handleTtsGenerate);
  $("ttsSaveOnlyBtn").addEventListener("click", handleTtsSaveOnly);
  $("refreshTtsModelsBtn").addEventListener("click", refreshTtsModelList);

  $("uniInput").addEventListener("input", handleConvert);
  $("copyFmBtn").addEventListener("click", handleCopyFm);
  $("clearConvBtn").addEventListener("click", handleClearConv);
  $("addGfxBtn").addEventListener("click", handleAddGraphic);
  $("openAssetsBtn2").addEventListener("click", handleOpenAssets2);
  $("getTemplateBtn").addEventListener("click", handleGetTemplate);
  refreshTemplateStatus();

  $("refreshAnimBtn").addEventListener("click", refreshAnimationLibrary);
  $("addAnimBtn").addEventListener("click", function () { if (_animRun) _animStopClicked(); else handleAddAnimatedSubtitles(); });
  $("genAgainBtn").addEventListener("click", function () { clearNotices(); showPage("generate"); });
  $("nextEditorBtn").addEventListener("click", function () { $("openEditorFromSegBtn").click(); });
  $("animWordSplitToggle").addEventListener("change", updateAnimWordSplitUI);
  $("animWordsPerClip").addEventListener("input", updateAnimWordSplitUI);
  $("animWordsPerClip").addEventListener("change", updateAnimWordSplitUI);
  updateAnimWordSplitUI();

  $("editorPlayBtn").addEventListener("click", handleEditorPlayPause);
  $("editorUndoBtn").addEventListener("click", handleEditorUndo);
  $("editorRedoBtn").addEventListener("click", handleEditorRedo);
  $("editorReplaceAllBtn").addEventListener("click", handleEditorReplaceAll);
  $("editorApplyBtn").addEventListener("click", handleEditorApply);
  $("editorRestoreBtn").addEventListener("click", handleEditorRestoreDraft);
  $("editorDiscardDraftBtn").addEventListener("click", handleEditorDiscardDraft);
  $("editorWaveform").addEventListener("click", function (e) {
    var rect = e.target.getBoundingClientRect();
    var frac = (e.clientX - rect.left) / rect.width;
    seekAudioTo(frac * (editorAudioDuration || 0));
  });
  var editorAudioEl = $("editorAudioEl");
  editorAudioEl.addEventListener("timeupdate", function () { updatePlayheadVisual(editorAudioEl.currentTime); });
  function setEditorPlayIcon(playing) {
    $("editorPlayIconPlay").style.display = playing ? "none" : "";
    $("editorPlayIconPause").style.display = playing ? "" : "none";
  }
  editorAudioEl.addEventListener("play", function () { setEditorPlayIcon(true); });
  editorAudioEl.addEventListener("pause", function () { setEditorPlayIcon(false); });
  document.addEventListener("keydown", editorKeydownHandler);
  window.addEventListener("resize", function () { if ($("tab-editor").classList.contains("active")) { drawWaveform(); renderTimelineTrack(); } });

  $("repoLink").addEventListener("click", function (e) {
    e.preventDefault();
    cs.openURLInDefaultBrowser("https://github.com/" + UPDATE_REPO);
  });

  refreshAudioTracks();
});
