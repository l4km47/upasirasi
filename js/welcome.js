var _wc = { speed: -1, manifest: null, gpu: null, model: "", inited: false, chainGpu: false };
var WC_GEMINI_URL = "https://aistudio.google.com/apikey";
var WC_RECOMMENDED = "standard";

function _wcBadge(id, state, text) {
  var b = $(id); if (!b) return;
  b.textContent = text;
  b.className = "badge ml-auto " + (state === "ok" ? "badge-ok" : state === "warn" ? "badge-warn" : "badge-info");
}

function _wcEta(bytes) {
  if (_wc.speed < 0) return "";
  var e = localAiEta(bytes, _wc.speed);
  return e ? ", " + e : "";
}

function _wcInstallDir() {
  var st = localAiStatus();
  if (st.installed && st.dir) return _lapathDirOf(st.dir);
  return (typeof _localPicked === "string" && _localPicked) || localAiDefaultDir();
}

function _wcProgress(prefix, p, t0) {
  var pct = p.total ? Math.floor(100 * p.done / p.total) : 0;
  $(prefix + "ProgFill").style.width = pct + "%";
  $(prefix + "ProgPct").textContent = pct + "%";
  var left = p.speed > 0 ? Math.max(0, (p.total - p.done) / p.speed) : 0;
  $(prefix + "ProgLabel").textContent = localAiFormatBytes(p.done) + " of " + localAiFormatBytes(p.total) +
    (p.speed > 0 ? " · " + localAiFormatBytes(p.speed) + "/s" : "") +
    (left > 5 && Date.now() - t0 > 3000 ? " · " + localAiEta(p.total - p.done, p.speed) + " left" : "");
}

function _wcRenderKeys() {
  var g = !!loadApiKey(), e = elevenKeyReady();
  _wcBadge("wcGeminiBadge", g ? "ok" : "info", g ? "Saved" : "Recommended");
  $("wcGeminiKey").placeholder = g ? "Saved. Paste a new key to replace it." : "Paste your Gemini API key";
  _wcBadge("wcElevenBadge", e ? "ok" : "info", e ? "Saved" : "Optional");
  $("wcElevenKey").placeholder = e ? "Saved. Paste a new key to replace it." : "Paste your ElevenLabs API key";
  var how = secretsBackend();
  $("wcKeysNote").textContent = how
    ? "API keys are saved encrypted with " + how + ", so only your user account on this computer can read them. They are sent only to Google or ElevenLabs, over HTTPS."
    : "";
}

function _wcRenderPreset() {
  var box = $("wcPreset");
  if (HOST.isResolve) { box.style.display = "none"; return; }
  var ok = presetExists();
  _wcBadge("wcPresetBadge", ok ? "ok" : "warn", ok ? "Ready" : "Required");
  $("wcPresetBtn").style.display = ok ? "none" : "";
}

function _wcModels() { return _wc.manifest ? localAiModels(_wc.manifest) : []; }

function _wcRenderOffline() {
  var st = localAiStatus(), busy = localAiIsDownloading(), models = _wcModels();
  var cur = st.installed && st.model ? st.model.id : "";
  if (!_wc.model) _wc.model = cur || (models.filter(function (m) { return m.id === WC_RECOMMENDED; })[0] ? WC_RECOMMENDED : (models[0] && models[0].id) || "");
  _wcBadge("wcOfflineBadge", st.installed ? "ok" : "info", st.installed ? "Installed" : "Optional");

  var list = $("wcModelList");
  if (!_wc.manifest) {
    list.innerHTML = "";
    var p = document.createElement("p"); p.className = "hint";
    p.textContent = _wc.manifestErr || "Loading the list…";
    list.appendChild(p);
    $("wcOfflineBtn").style.display = "none";
    return;
  }
  list.innerHTML = "";
  models.forEach(function (m) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "model-row" + (m.id === _wc.model ? " is-on" : "");
    b.disabled = busy;
    var name = document.createElement("span");
    name.textContent = m.label + (m.id === WC_RECOMMENDED ? " (recommended)" : "");
    var tag = document.createElement("span"); tag.className = "model-row-tag";
    tag.textContent = m.id === cur ? "installed" : localAiFormatBytes(m.file.size) + _wcEta(m.file.size);
    b.appendChild(name); b.appendChild(tag);
    b.addEventListener("click", function () { _wc.model = m.id; _wcRenderOffline(); });
    list.appendChild(b);
  });
  var sel = models.filter(function (m) { return m.id === _wc.model; })[0];
  $("wcModelNote").textContent = sel && sel.note ? sel.note : "";

  var need = st.installed ? (sel && sel.id !== cur ? sel.file.size : 0) : localAiDownloadSize(_wc.manifest, _wc.model);
  var btn = $("wcOfflineBtn");
  btn.style.display = busy || !need ? "none" : "";
  btn.textContent = (st.installed ? "Switch to " + (sel ? sel.label : "this model") : "Download") +
    " (" + localAiFormatBytes(need) + _wcEta(need) + ")";
  $("wcOfflineCancel").style.display = busy && _wc.busy === "offline" ? "" : "none";
  $("wcOfflineWhere").textContent = st.installed
    ? "Installed in " + st.dir + "."
    : "Saves to " + localAiFolderFor(_wcInstallDir()) + ". To use another drive, open Settings > Free offline transcription.";
}

function _wcRenderGpu() {
  var box = $("wcGpu"), info = _wc.gpu;
  if (!info) { _wcBadge("wcGpuBadge", "info", "Checking"); return; }
  if (!info.supported) { box.style.display = "none"; return; }
  box.style.display = "";
  var gst = localAiGpuStatus(), off = localAiStatus().installed, busy = localAiIsDownloading();
  var files = _wc.manifest ? localAiGpuFiles(_wc.manifest) : [];
  var dl = _wc.manifest ? localAiGpuDownloadSize(_wc.manifest) : 0, disk = _wc.manifest ? localAiGpuDiskSize(_wc.manifest) : 0;
  var show = function (id, on) { $(id).style.display = on ? "" : "none"; };
  show("wcGpuChainRow", false); show("wcGpuBtn", false); show("wcGpuUseRow", false);
  show("wcGpuCancel", busy && _wc.busy === "gpu");
  $("wcGpuSize").textContent = "";
  $("wcGpuStatus").textContent = "";

  if (!info.nvidia) {
    _wcBadge("wcGpuBadge", "info", "Not found");
    $("wcGpuInfo").textContent = "No NVIDIA graphics card was found. Offline transcription runs on the processor, which works but is slower.";
    return;
  }
  var gb = info.vramMB ? " (" + Math.round(info.vramMB / 1024) + " GB)" : "";
  if (!info.driverOk) {
    _wcBadge("wcGpuBadge", "warn", "Update driver");
    $("wcGpuInfo").textContent = "Found " + (info.name || "an NVIDIA card") + gb + ", but its driver " + info.driver + " is too old. Install NVIDIA driver " + LOCAL_AI_GPU_MIN_DRIVER + " or newer, then open this page again.";
    return;
  }
  $("wcGpuInfo").textContent = "Found " + (info.name || "an NVIDIA card") + gb + ". Offline transcription runs several times faster on it. If the GPU fails, the panel uses the processor instead.";
  if (gst.installed) {
    _wcBadge("wcGpuBadge", "ok", "Installed");
    show("wcGpuUseRow", true);
    $("wcGpuUse").checked = gst.enabled;
    var last = gst.last;
    $("wcGpuStatus").textContent = !last ? "Ready. It is used the next time you transcribe offline."
      : last.ok ? "Last offline run used the " + last.why + "."
      : "Last offline run used the processor: " + last.why + ".";
    return;
  }
  _wcBadge("wcGpuBadge", "info", "Optional");
  if (!_wc.manifest) return;
  if (!files.length) { $("wcGpuSize").textContent = "The GPU files aren't published yet. Check again after the next update."; return; }
  $("wcGpuSize").textContent = localAiFormatBytes(dl) + " download, " + localAiFormatBytes(disk) + " on disk" + _wcEta(dl) + ".";
  if (!off) {
    show("wcGpuChainRow", !busy);
    if (busy && _wc.chainGpu) $("wcGpuStatus").textContent = "Starts after the offline model finishes.";
    return;
  }
  show("wcGpuBtn", !busy);
  $("wcGpuBtn").textContent = "Download (" + localAiFormatBytes(dl) + _wcEta(dl) + ")";
}

function _wcRenderVoice() {
  var box = $("wcVoice");
  if (!localAiPlatformKey()) { box.style.display = "none"; return; }
  var ready = localAiVoiceDetectionReady(), busy = localAiIsDownloading();
  _wcBadge("wcVoiceBadge", ready ? "ok" : "info", ready ? "Installed" : "Recommended");
  $("wcVoiceCancel").style.display = busy && _wc.busy === "voice" ? "" : "none";
  var btn = $("wcVoiceBtn");
  if (ready) {
    btn.style.display = "none";
    $("wcVoiceSize").textContent = "Installed in " + localAiVoiceTimingDir() + ".";
    return;
  }
  if (!_wc.manifest) { btn.style.display = "none"; $("wcVoiceSize").textContent = "Checking the download size…"; return; }
  var dl = localAiVoiceTimingSize(_wc.manifest);
  if (!dl) { btn.style.display = "none"; $("wcVoiceSize").textContent = "Voice detection isn't available for this computer yet."; return; }
  var part = localAiVoiceTimingReady() ? " Speech timing is already installed; this adds telling voices apart." : "";
  $("wcVoiceSize").textContent = localAiFormatBytes(dl) + " download" + _wcEta(dl) + "." + part;
  btn.style.display = busy ? "none" : "";
  btn.textContent = "Download (" + localAiFormatBytes(dl) + _wcEta(dl) + ")";
}

function _wcStartVoice() {
  var t0 = Date.now();
  _wc.busy = "voice";
  $("wcVoiceStatus").textContent = "";
  $("wcVoiceProg").style.display = "";
  $("wcVoiceProgLabel").textContent = "Starting…";
  localAiInstallVoiceTiming({ dir: _wcInstallDir(), onProgress: function (p) { _wcProgress("wcVoice", p, t0); } }, function (err) {
    _wc.busy = "";
    $("wcVoiceProg").style.display = "none";
    $("wcVoiceStatus").textContent = err ? (err.code === "cancelled" ? "Download paused. Press Download to continue where it stopped." : err.message) : "Voice detection is ready.";
    try { refreshLocalVtLine(); } catch (e) {}
    wcRender();
  });
  wcRender();
}

function refreshLocalVtLine() {
  var line = $("localVtLine"), row = $("localVtRow"), btn = $("localVtBtn");
  if (!line) return;
  if (!localAiPlatformKey()) { row.style.display = "none"; return; }
  var ready = localAiVoiceDetectionReady(), some = localAiVoiceTimingReady() || localAiSpeakersReady();
  line.textContent = ready ? "Voice detection: installed. Each voice gets its own lines, colour and timing."
    : some ? "Voice detection: speech timing only. Install the rest to tell voices apart."
    : "Voice detection: not installed. Voices aren't told apart and Gemini timing is estimated.";
  btn.textContent = ready ? "Remove" : "Install";
}

function wcRender() {
  if (!$("tab-welcome")) return;
  [_wcRenderKeys, _wcRenderPreset, _wcRenderVoice, _wcRenderOffline, _wcRenderGpu].forEach(function (f) { try { f(); } catch (e) {} });
  var sp = $("wcSpeed");
  if (_wc.speed > 0) sp.textContent = "Your connection: about " + localAiFormatBytes(_wc.speed) + "/s. Download times below are estimates.";
  else if (_wc.speed === 0) sp.textContent = "Couldn't measure your connection speed, so download times aren't shown.";
}

function _wcStartGpu() {
  var t0 = Date.now();
  _wc.busy = "gpu";
  $("wcGpuProg").style.display = "";
  $("wcGpuProgLabel").textContent = "Starting…";
  localAiInstallGpu({ onProgress: function (p) { _wcProgress("wcGpu", p, t0); } }, function (err) {
    _wc.busy = "";
    $("wcGpuProg").style.display = "none";
    wcRender();
    if (err) $("wcGpuStatus").textContent = err.code === "cancelled" ? "Download paused. Press Download to continue where it stopped." : err.message;
    try { refreshLocalAiCard(); } catch (e) {}
  });
  wcRender();
}

function _wcStartOffline() {
  var t0 = Date.now();
  _wc.busy = "offline";
  _wc.chainGpu = !!(_wc.gpu && _wc.gpu.nvidia && _wc.gpu.driverOk && $("wcGpuChain").checked && _wc.manifest && localAiGpuFiles(_wc.manifest).length);
  $("wcOfflineStatus").textContent = "";
  $("wcOfflineProg").style.display = "";
  $("wcOfflineProgLabel").textContent = "Starting…";
  localAiInstall(_wcInstallDir(), {
    modelId: _wc.model,
    onProgress: function (p) { _wcProgress("wcOffline", p, t0); }
  }, function (err) {
    _wc.busy = "";
    $("wcOfflineProg").style.display = "none";
    if (err) {
      _wc.chainGpu = false;
      $("wcOfflineStatus").textContent = err.code === "cancelled" ? "Download paused. Press Download to continue where it stopped." : err.message;
    } else {
      $("wcOfflineStatus").textContent = "Offline transcription is ready.";
      if (!loadApiKey()) { try { selectEngine("local"); } catch (e) {} }
    }
    try { refreshLocalAiCard(); refreshSetupChecklist(); } catch (e) {}
    wcRender();
    if (!err && _wc.chainGpu) { _wc.chainGpu = false; _wcStartGpu(); }
  });
  wcRender();
}

function _wcInit() {
  if (_wc.inited) return;
  _wc.inited = true;
  $("wcGeminiGet").addEventListener("click", function () { cs.openURLInDefaultBrowser(WC_GEMINI_URL); });
  $("wcGeminiSave").addEventListener("click", function () {
    var k = $("wcGeminiKey").value.trim();
    if (!k) { $("wcGeminiStatus").textContent = "Paste a key first."; return; }
    var r = saveApiKey(k);
    $("wcGeminiStatus").textContent = keySavedNote(r);
    if (r === true) {
      $("wcGeminiKey").value = "";
      try { $("apiKey").value = k; $("keyStatus").textContent = "Key loaded from this machine."; refreshSetupChecklist(); } catch (e) {}
    }
    wcRender();
  });
  $("wcElevenSave").addEventListener("click", function () {
    var k = $("wcElevenKey").value.trim();
    if (!k) { $("wcElevenStatus").textContent = "Paste a key first."; return; }
    var r = elevenSaveKey(k);
    $("wcElevenStatus").textContent = keySavedNote(r);
    if (r === true) {
      $("wcElevenKey").value = "";
      try { $("elKey").value = k; refreshElevenKeyCard(); refreshSetupChecklist(); } catch (e) {}
    }
    wcRender();
  });
  $("wcPresetBtn").addEventListener("click", function () {
    $("wcPresetStatus").textContent = "Looking for a WAV preset…";
    Promise.resolve(handleFindPreset()).then(function () {
      $("wcPresetStatus").textContent = presetExists() ? "Audio export is ready." : "No preset was found. Open Settings > Audio export for options.";
      try { refreshSetupChecklist(); } catch (e) {}
      wcRender();
    }, function (e) { $("wcPresetStatus").textContent = e && e.message || String(e); });
  });
  $("wcOfflineBtn").addEventListener("click", _wcStartOffline);
  $("wcOfflineCancel").addEventListener("click", function () { _wc.chainGpu = false; localAiCancelDownload(); });
  $("wcGpuBtn").addEventListener("click", _wcStartGpu);
  $("wcVoiceBtn").addEventListener("click", _wcStartVoice);
  $("wcVoiceCancel").addEventListener("click", function () { localAiCancelDownload(); });
  $("wcGpuCancel").addEventListener("click", function () { localAiCancelDownload(); });
  $("wcGpuUse").addEventListener("change", function () { localAiGpuSetEnabled($("wcGpuUse").checked); wcRender(); try { refreshLocalAiCard(); } catch (e) {} });
  function finish() { saveUiPrefs({ welcomeDone: true }); showPage("source"); }
  $("wcDoneBtn").addEventListener("click", finish);
  $("wcSkipBtn").addEventListener("click", finish);
}

function openWelcome() {
  _wcInit();
  wcRender();
  localAiFetchManifest(function (err, m) {
    if (err) _wc.manifestErr = err.message; else { _wc.manifest = m; _wc.manifestErr = ""; }
    wcRender();
    if (!err && _wc.speed < 0) localAiSpeedProbe(function (bps) { _wc.speed = bps || 0; wcRender(); });
    else if (err) { _wc.speed = 0; wcRender(); }
  });
  localAiGpuDetect(function (info) { _wc.gpu = info; wcRender(); try { refreshLocalGpuLine(); } catch (e) {} });
}

function refreshLocalGpuLine() {
  var line = $("localGpuLine"), row = $("localGpuRow");
  if (!line) return;
  var info = _wc.gpu;
  if (!info) { localAiGpuDetect(function (i) { _wc.gpu = i; refreshLocalGpuLine(); }); return; }
  if (!info.supported) { row.style.display = "none"; return; }
  row.style.display = "";
  var g = localAiGpuStatus();
  line.textContent = !info.nvidia ? "NVIDIA GPU speed-up: no NVIDIA card found."
    : g.installed ? "NVIDIA GPU speed-up: installed, " + (g.enabled ? "on" : "off") + (g.last ? (g.last.ok ? ", last run used the GPU." : ", last run used the processor.") : ".")
    : "NVIDIA GPU speed-up: available for " + (info.name || "your card") + ".";
}

document.addEventListener("DOMContentLoaded", function () {
  try {
    $("localGpuBtn").addEventListener("click", function () {
      showPage("welcome");
      setTimeout(function () { try { $("wcGpu").scrollIntoView({ block: "start" }); } catch (e) {} }, 60);
    });
    refreshLocalGpuLine();
    refreshLocalVtLine();
    $("localVtBtn").addEventListener("click", function () {
      if (localAiVoiceDetectionReady()) {
        localAiRemoveVoiceTiming(); refreshLocalVtLine();
        if (localAiVoiceTimingReady()) $("localVtLine").textContent = "Voice detection removed. Speech timing stays, it's part of the offline engine.";
        return;
      }
      showPage("welcome");
      setTimeout(function () { try { $("wcVoice").scrollIntoView({ block: "start" }); } catch (e) {} }, 60);
    });
    var prefs = loadUiPrefs();
    var configured = !!loadApiKey() || localAiReady() || elevenKeyReady();
    if (!prefs.welcomeDone && !configured) showPage("welcome");
  } catch (e) {}
});
