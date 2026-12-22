var RV_GUTTER = 64;
var RV_FIRST_COLOR = "#E6E6E6";
var rv = { sel: -1, zoom: 1, peaks: null, dur: 0, history: null, drag: null, stopAt: null, audioPath: "", saveTimer: null };

function rvSegs() { return currentSegments; }
function rvBlock(i) { return document.querySelector('#rvLanes .rv-block[data-i="' + i + '"]'); }

function rvVoices() {
  var order = csSpeakerOrder(rvSegs());
  if (!order.length) order = [""];
  if (rvSegs().some(function (s) { return !s.speaker; }) && order.indexOf("") < 0) order.push("");
  return order;
}

function rvVoiceName(order, spk) {
  if (!spk) return order.length > 1 ? "No voice" : "Lines";
  return "Voice " + (order.indexOf(spk) + 1);
}

function rvColor(order, spk) {
  if (!spk) return "#BDBDBD";
  return csSpeakerColor(order, spk, "#000000") || RV_FIRST_COLOR;
}

function rvDuration() {
  var end = rvSegs().reduce(function (m, s) { return Math.max(m, s.end); }, 0);
  return Math.max(rv.dur || 0, end, 1);
}

function rvWidth() {
  var sc = $("rvScroll");
  var base = Math.max(200, (sc ? sc.clientWidth : 600) - RV_GUTTER - 2);
  return base * rv.zoom;
}

function rvX(t) { return RV_GUTTER + (t / rvDuration()) * rvWidth(); }
function rvT(x) { return Math.max(0, Math.min(rvDuration(), ((x - RV_GUTTER) / rvWidth()) * rvDuration())); }

function rvResetHistory() {
  rv.history = createHistory(60);
  rv.history.push(rvSegs());
  rvUndoState();
}

function rvCommit() {
  if (!rv.history) rvResetHistory(); else rv.history.push(rvSegs());
  rvUndoState();
  clearTimeout(rv.saveTimer);
  $("rvSaved").textContent = "Saving…";
  rv.saveTimer = setTimeout(function () {
    writeAutosave(extensionRoot, rvSegs());
    $("rvSaved").textContent = "Saved " + new Date().toLocaleTimeString();
  }, 700);
  $("segCount").textContent = rvSegs().length;
  try { refreshHookInfo(); } catch (e) {}
  try { updatePlaceSummary(); } catch (e) {}
  try { if (typeof renderVoiceTracks === "function") renderVoiceTracks(); } catch (e) {}
}

function rvUndoState() {
  if (!rv.history) return;
  $("rvUndo").disabled = !rv.history.canUndo();
  $("rvRedo").disabled = !rv.history.canRedo();
}

function rvUndo() {
  var prev = rv.history && rv.history.undo();
  if (!prev) return;
  currentSegments = prev;
  rv.sel = Math.min(rv.sel, currentSegments.length - 1);
  rvRender(); rvUndoState();
}

function rvRedo() {
  var next = rv.history && rv.history.redo();
  if (!next) return;
  currentSegments = next;
  rv.sel = Math.min(rv.sel, currentSegments.length - 1);
  rvRender(); rvUndoState();
}

function rvSort() {
  var cur = rvSegs()[rv.sel];
  currentSegments.sort(function (a, b) { return a.start - b.start; });
  currentSegments.forEach(function (s, i) { s.id = i + 1; });
  rv.sel = cur ? currentSegments.indexOf(cur) : -1;
}

function rvLoadAudio(force) {
  var p = lastTranscribedAudioPath;
  if (!p || !fs.existsSync(p)) { rv.peaks = null; rv.audioPath = ""; return; }
  if (!force && rv.audioPath === p && rv.peaks) return;
  var wf = extractWaveformPeaks(p, 1600);
  if (wf) { rv.peaks = wf.peaks; rv.dur = wf.durationSeconds; }
  try {
    var data = fs.readFileSync(p);
    $("rvAudio").src = URL.createObjectURL(new Blob([data], { type: "audio/wav" }));
    rv.audioPath = p;
  } catch (e) { rv.audioPath = ""; }
}

function rvDrawWave() {
  var cv = $("rvWave");
  var w = RV_GUTTER + rvWidth(), h = 40;
  cv.width = w; cv.height = h; cv.style.width = w + "px";
  var ctx = cv.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  var css = getComputedStyle(document.documentElement);
  var line = "rgb(" + (css.getPropertyValue("--c-line").trim() || "80,80,80") + ")";
  var ink = "rgb(" + (css.getPropertyValue("--c-muted").trim() || "150,150,150") + ")";
  ctx.fillStyle = line;
  var dur = rvDuration(), step = dur > 120 ? 30 : dur > 40 ? 10 : 5;
  ctx.font = "9px sans-serif";
  for (var t = 0; t <= dur; t += step) { var x = rvX(t); ctx.fillRect(x, 0, 1, h); ctx.fillText(fmtTime(t), x + 2, 9); }
  if (!rv.peaks) return;
  ctx.fillStyle = ink;
  var span = rv.dur || dur, n = rv.peaks.length;
  for (var i = 0; i < n; i++) {
    var x0 = rvX(i / n * span), x1 = rvX((i + 1) / n * span);
    var bh = Math.max(1, rv.peaks[i] * (h - 14));
    ctx.fillRect(x0, 12 + (h - 12 - bh) / 2, Math.max(1, x1 - x0 - 0.3), bh);
  }
}

function rvRender() {
  var ws = $("rvWorkspace");
  if (!ws) return;
  if (!rvSegs().length) { ws.style.display = "none"; return; }
  ws.style.display = "";
  var order = rvVoices();
  var inner = $("rvInner"), lanes = $("rvLanes");
  inner.style.width = (RV_GUTTER + rvWidth() + 2) + "px";
  rvDrawWave();
  lanes.innerHTML = "";
  order.forEach(function (spk) {
    var lane = document.createElement("div");
    lane.className = "rv-lane";
    lane.dataset.spk = spk;
    var lbl = document.createElement("div");
    lbl.className = "rv-lane-label";
    var chip = document.createElement("span"); chip.className = "rv-chip"; chip.style.background = rvColor(order, spk);
    var nm = document.createElement("span"); nm.textContent = rvVoiceName(order, spk);
    lbl.appendChild(chip); lbl.appendChild(nm);
    lane.appendChild(lbl);
    lanes.appendChild(lane);
  });
  rvSegs().forEach(function (s, i) {
    var lane = lanes.querySelector('.rv-lane[data-spk="' + (s.speaker || "") + '"]') || lanes.firstChild;
    var b = document.createElement("div");
    b.className = "rv-block" + (i === rv.sel ? " is-sel" : "") + (s.hook ? " is-hook" : "") +
      (s.hc && s.hc.mode === "black" ? " is-hc-black" : "") +
      (s.hc && s.hc.mode === "arc" ? " is-hc-arc" : "") +
      (s.hc && s.hc.broll ? " is-hc-broll" : "");
    b.dataset.i = i;
    var x0 = rvX(s.start), x1 = rvX(s.end);
    b.style.left = x0 + "px";
    b.style.width = Math.max(6, x1 - x0) + "px";
    b.style.background = rvColor(order, s.speaker);
    b.title = s.start.toFixed(2) + " - " + s.end.toFixed(2) + "  " + s.text;
    var tx = document.createElement("span"); tx.className = "rv-block-text"; tx.textContent = s.text;
    if (s.isFM) tx.style.fontFamily = "'FMAbhaya','FM Abhaya',monospace";
    var hl = document.createElement("i"); hl.className = "rv-h rv-hl";
    var hr = document.createElement("i"); hr.className = "rv-h rv-hr";
    b.appendChild(tx); b.appendChild(hl); b.appendChild(hr);
    b.addEventListener("mousedown", function (e) { rvStartDrag(e, i, e.target === hl ? "left" : e.target === hr ? "right" : "move"); });
    b.addEventListener("dblclick", function () { rvPlayLine(i); });
    lane.appendChild(b);
  });
  rvRenderSel();
  rvPlayhead();
}

function rvSelect(i, scroll) {
  rv.sel = i;
  document.querySelectorAll("#rvLanes .rv-block").forEach(function (b) { b.classList.toggle("is-sel", +b.dataset.i === i); });
  rvRenderSel();
  if (scroll && i >= 0) {
    var sc = $("rvScroll"), s = rvSegs()[i];
    var x = rvX(s.start);
    if (x < sc.scrollLeft + RV_GUTTER || x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = Math.max(0, x - RV_GUTTER - 40);
  }
}

function rvRenderSel() {
  var box = $("rvSel"), s = rvSegs()[rv.sel];
  if (!s) { box.style.display = "none"; return; }
  box.style.display = "";
  var order = rvVoices();
  $("rvSelPos").textContent = "Line " + (rv.sel + 1) + " of " + rvSegs().length;
  $("rvStart").value = s.start.toFixed(2);
  $("rvEnd").value = s.end.toFixed(2);
  var vs = $("rvVoice");
  vs.innerHTML = "";
  order.forEach(function (spk) {
    if (!spk && order.length > 1) return;
    var o = document.createElement("option"); o.value = spk; o.textContent = rvVoiceName(order, spk); vs.appendChild(o);
  });
  var nw = document.createElement("option"); nw.value = "__new"; nw.textContent = "New voice"; vs.appendChild(nw);
  vs.value = s.speaker || (order[0] || "");
  $("rvVoiceChip").style.background = rvColor(order, s.speaker);
  var ta = $("rvText");
  if (document.activeElement !== ta) ta.value = s.text;
  ta.style.fontFamily = s.isFM ? "'FMAbhaya','FM Abhaya',monospace" : "";
  $("rvHook").checked = !!s.hook;
  $("rvMerge").disabled = !rvNextSame(rv.sel);
  if ($("rvHcMode")) {
    var hc = s.hc || {};
    $("rvHcMode").value = (hc.mode === "black" || hc.mode === "arc") ? hc.mode : "normal";
    $("rvHcBroll").checked = !!hc.broll;
    $("rvHcBroll").disabled = hc.mode === "black";
  }
  rvBreakPreview();
}

function rvBreakPreview() {
  var el = $("rvBreak"), s = rvSegs()[rv.sel];
  if (!el || !s) return;
  var st = getLineBreakSettings();
  var lines = st.mode === "words" ? wrapByWordCount(s.text, st.wordsPerLine) : wrapSinhalaText(s.text, st.maxCharsPerLine);
  el.innerHTML = String(lines).split("\n").map(function (l) { return '<div class="line-preview-line">' + escapeHtml(l) + "</div>"; }).join("");
}

function rvNextSame(i) {
  var s = rvSegs()[i];
  if (!s) return -1;
  for (var j = i + 1; j < rvSegs().length; j++) if ((rvSegs()[j].speaker || "") === (s.speaker || "")) return j;
  return -1;
}

function rvSetText(text) {
  var s = rvSegs()[rv.sel];
  if (!s) return;
  var words = String(text).split(/\s+/).filter(Boolean);
  if (s.words && s.words.length === words.length) s.words.forEach(function (w, k) { w.text = words[k]; });
  else { delete s.words; ensureWords(s); }
  s.text = text;
  if (s.uniText != null && !s.isFM) s.uniText = text;
  var b = rvBlock(rv.sel);
  if (b) { b.querySelector(".rv-block-text").textContent = text; b.title = s.start.toFixed(2) + " - " + s.end.toFixed(2) + "  " + text; }
  rvBreakPreview();
}

function rvSetTimes(start, end) {
  var s = rvSegs()[rv.sel];
  if (!s) return;
  var dur = rvDuration();
  start = Math.max(0, Math.min(dur - 0.1, start));
  end = Math.max(start + 0.1, Math.min(dur, end));
  rescaleWordsToSpan(s, start, end);
  rvSort();
  rvRender();
  rvCommit();
}

function rvSetVoice(v) {
  var s = rvSegs()[rv.sel];
  if (!s) return;
  if (v === "__new") {
    var n = 1;
    while (rvSegs().some(function (x) { return x.speaker === "S" + n; })) n++;
    v = "S" + n;
  }
  s.speaker = v;
  rvRender();
  rvCommit();
}

function rvSplit() {
  var s = rvSegs()[rv.sel];
  if (!s) return;
  ensureWords(s);
  var ta = $("rvText"), pos = ta.selectionStart || 0;
  var before = ta.value.slice(0, pos).split(/\s+/).filter(Boolean).length;
  if (pos > 0 && /\S$/.test(ta.value.slice(0, pos)) && /^\S/.test(ta.value.slice(pos))) before = Math.max(1, before);
  var at = before > 0 && before < s.words.length ? before : Math.ceil(s.words.length / 2);
  var halves = splitSegmentAtWord(s, at);
  if (!halves) return;
  halves.forEach(function (h) { if (s.isFM) h.isFM = true; });
  currentSegments.splice(rv.sel, 1, halves[0], halves[1]);
  rvSort();
  rvRender();
  rvCommit();
}

function rvMerge() {
  var j = rvNextSame(rv.sel);
  if (j < 0) return;
  var a = rvSegs()[rv.sel], m = mergeSegments(a, rvSegs()[j]);
  if (a.isFM) m.isFM = true;
  currentSegments.splice(j, 1);
  currentSegments.splice(rv.sel, 1, m);
  rvSort();
  rvRender();
  rvCommit();
}

function rvDelete() {
  if (rv.sel < 0) return;
  currentSegments.splice(rv.sel, 1);
  rv.sel = Math.min(rv.sel, currentSegments.length - 1);
  rvRender();
  rvCommit();
}

function rvStartDrag(e, i, mode) {
  if (e.button !== 0) return;
  e.preventDefault();
  if (rv.sel !== i) rvSelect(i, false);
  var s = rvSegs()[i];
  rv.drag = { i: i, mode: mode, x: e.clientX, y: e.clientY, s0: s.start, e0: s.end, moved: false, spk: s.speaker || "" };
  document.addEventListener("mousemove", rvDragMove);
  document.addEventListener("mouseup", rvDragEnd);
}

function rvLaneAt(y) {
  var hit = null;
  document.querySelectorAll("#rvLanes .rv-lane").forEach(function (l) {
    var r = l.getBoundingClientRect();
    if (y >= r.top && y < r.bottom) hit = l;
  });
  return hit;
}

function rvDragMove(e) {
  var d = rv.drag;
  if (!d) return;
  var dx = e.clientX - d.x;
  if (!d.moved && Math.abs(dx) < 3 && Math.abs(e.clientY - d.y) < 3) return;
  d.moved = true;
  var dt = dx / rvWidth() * rvDuration(), dur = rvDuration();
  var s = rvSegs()[d.i], b = rvBlock(d.i);
  if (d.mode === "move") {
    var len = d.e0 - d.s0, ns = Math.max(0, Math.min(dur - len, d.s0 + dt));
    s.start = ns; s.end = ns + len;
    var lane = rvLaneAt(e.clientY);
    if (lane && b && b.parentNode !== lane) lane.appendChild(b);
    d.spk = lane ? lane.dataset.spk : d.spk;
  } else if (d.mode === "left") {
    s.start = Math.max(0, Math.min(d.e0 - 0.1, d.s0 + dt));
  } else {
    s.end = Math.min(dur, Math.max(d.s0 + 0.1, d.e0 + dt));
  }
  if (b) { var x0 = rvX(s.start); b.style.left = x0 + "px"; b.style.width = Math.max(6, rvX(s.end) - x0) + "px"; }
  $("rvStart").value = s.start.toFixed(2);
  $("rvEnd").value = s.end.toFixed(2);
}

function rvDragEnd() {
  var d = rv.drag;
  rv.drag = null;
  document.removeEventListener("mousemove", rvDragMove);
  document.removeEventListener("mouseup", rvDragEnd);
  if (!d || !d.moved) return;
  var s = rvSegs()[d.i];
  var ns = s.start, ne = s.end;
  s.start = d.s0; s.end = d.e0;
  if (s.words && s.words.length) rescaleWordsToSpan(s, ns, ne); else { s.start = ns; s.end = ne; ensureWords(s); }
  if (d.mode === "move" && d.spk !== (s.speaker || "")) s.speaker = d.spk;
  rvSort();
  rvRender();
  rvCommit();
}

function rvPlayhead() {
  var a = $("rvAudio"), t = a && a.src ? a.currentTime : 0;
  $("rvPlayhead").style.left = rvX(t) + "px";
  $("rvTime").textContent = fmtTime(t) + " / " + fmtTime(rvDuration());
}

function rvPlayPause() {
  var a = $("rvAudio");
  if (!a.src) return;
  rv.stopAt = null;
  if (a.paused) a.play(); else a.pause();
}

function rvPlayLine(i) {
  var a = $("rvAudio"), s = rvSegs()[i];
  if (!a.src || !s) return;
  rvSelect(i, false);
  a.currentTime = Math.max(0, s.start - 0.05);
  rv.stopAt = s.end + 0.05;
  a.play();
}

function rvZoom(z) {
  var sc = $("rvScroll"), center = rvT(sc.scrollLeft + sc.clientWidth / 2);
  rv.zoom = z;
  document.querySelectorAll("#rvZoom .seg-btn").forEach(function (b) { b.classList.toggle("is-on", +b.dataset.zoom === z); });
  rvRender();
  sc.scrollLeft = Math.max(0, rvX(center) - sc.clientWidth / 2);
}

function rvReplaceAll() {
  var find = $("rvFind").value, rep = $("rvReplace").value;
  if (!find) return;
  var r = findReplaceAll(rvSegs(), find, rep);
  currentSegments = r.segments.map(function (s, k) {
    var old = rvSegs()[k];
    if (s !== old) { if (old.isFM) s.isFM = true; ensureWords(s); }
    return s;
  });
  $("rvFindHint").textContent = "Replaced " + r.count + " time" + (r.count === 1 ? "" : "s") + ".";
  rvRender();
  rvCommit();
}

function rvKey(e) {
  var page = $("tab-review");
  if (!page || !page.classList.contains("active") || !rvSegs().length) return;
  var tag = e.target && e.target.tagName;
  var mod = e.ctrlKey || e.metaKey, k = String(e.key).toLowerCase();
  var undo = mod && k === "z" && !e.shiftKey, redo = mod && (k === "y" || (k === "z" && e.shiftKey));
  if (undo) { e.preventDefault(); rvUndo(); return; }
  if (redo) { e.preventDefault(); rvRedo(); return; }
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    if (e.key === "Tab" && e.target.id === "rvText") { e.preventDefault(); rvSelect(Math.max(0, Math.min(rvSegs().length - 1, rv.sel + (e.shiftKey ? -1 : 1))), true); $("rvText").focus(); }
    return;
  }
  if (e.key === " ") { e.preventDefault(); rvPlayPause(); }
  else if (e.key === "Tab" || e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    var back = e.shiftKey || e.key === "ArrowLeft";
    rvSelect(Math.max(0, Math.min(rvSegs().length - 1, (rv.sel < 0 ? 0 : rv.sel + (back ? -1 : 1)))), true);
  }
  else if (e.key === "Enter" && rv.sel >= 0) { e.preventDefault(); rvPlayLine(rv.sel); }
  else if ((e.key === "Delete") && rv.sel >= 0) { e.preventDefault(); rvDelete(); }
}

function rvAutoZoom() {
  var sc = $("rvScroll");
  var base = Math.max(200, (sc && sc.clientWidth ? sc.clientWidth : 360) - RV_GUTTER - 2);
  var z = [1, 2, 4, 8].filter(function (k) { return base * k / rvDuration() >= 35; })[0] || 8;
  rv.zoom = z;
  document.querySelectorAll("#rvZoom .seg-btn").forEach(function (b) { b.classList.toggle("is-on", +b.dataset.zoom === z); });
}

function reviewShow(newData) {
  if (newData) { rv.sel = currentSegments.length ? 0 : -1; rvResetHistory(); rvLoadAudio(true); $("rvWorkspace").style.display = ""; rvAutoZoom(); }
  else rvLoadAudio(false);
  rvRender();
}

function reviewOfferRestore() {
  var draft = readAutosave(extensionRoot);
  var bar = $("rvRestore");
  if (!bar) return;
  if (!draft || !draft.segments || !draft.segments.length || currentSegments.length) { bar.style.display = "none"; return; }
  bar.style.display = "flex";
  $("rvRestoreMsg").textContent = "Your last edits (" + draft.segments.length + " lines, saved " + new Date(draft.savedAt).toLocaleString() + ") can be restored.";
}

function reviewRestore() {
  var draft = readAutosave(extensionRoot);
  $("rvRestore").style.display = "none";
  if (!draft || !draft.segments) return;
  currentSegments = draft.segments.map(function (s) { ensureWords(s); return s; });
  $("segCount").textContent = currentSegments.length;
  $("previewSection").style.display = "";
  $("reviewEmpty").style.display = "none";
  reviewShow(true);
}

function initReview() {
  $("rvPlay").addEventListener("click", rvPlayPause);
  $("rvUndo").addEventListener("click", rvUndo);
  $("rvRedo").addEventListener("click", rvRedo);
  document.querySelectorAll("#rvZoom .seg-btn").forEach(function (b) { b.addEventListener("click", function () { rvZoom(+b.dataset.zoom); }); });
  $("rvWave").addEventListener("mousedown", function (e) {
    var a = $("rvAudio"); if (!a.src) return;
    var r = this.getBoundingClientRect();
    a.currentTime = rvT(e.clientX - r.left); rv.stopAt = null; rvPlayhead();
  });
  var a = $("rvAudio");
  a.addEventListener("timeupdate", function () {
    if (rv.stopAt !== null && a.currentTime >= rv.stopAt) { a.pause(); rv.stopAt = null; }
    rvPlayhead();
  });
  a.addEventListener("play", function () { $("rvPlayIcon").style.display = "none"; $("rvPauseIcon").style.display = ""; });
  a.addEventListener("pause", function () { $("rvPlayIcon").style.display = ""; $("rvPauseIcon").style.display = "none"; });
  $("rvLinePlay").addEventListener("click", function () { rvPlayLine(rv.sel); });
  $("rvPrev").addEventListener("click", function () { rvSelect(Math.max(0, rv.sel - 1), true); });
  $("rvNext").addEventListener("click", function () { rvSelect(Math.min(rvSegs().length - 1, rv.sel + 1), true); });
  $("rvText").addEventListener("input", function () { rvSetText(this.value); });
  $("rvText").addEventListener("change", function () { rvCommit(); });
  $("rvStart").addEventListener("change", function () { var s = rvSegs()[rv.sel]; if (s) rvSetTimes(parseFloat(this.value) || 0, s.end); });
  $("rvEnd").addEventListener("change", function () { var s = rvSegs()[rv.sel]; if (s) rvSetTimes(s.start, parseFloat(this.value) || 0); });
  [["rvStartMinus", -0.05, 0], ["rvStartPlus", 0.05, 0], ["rvEndMinus", 0, -0.05], ["rvEndPlus", 0, 0.05]].forEach(function (n) {
    $(n[0]).addEventListener("click", function () { var s = rvSegs()[rv.sel]; if (s) rvSetTimes(s.start + n[1], s.end + n[2]); });
  });
  $("rvVoice").addEventListener("change", function () { rvSetVoice(this.value); });
  $("rvHook").addEventListener("change", function () { var s = rvSegs()[rv.sel]; if (!s) return; s.hook = this.checked; rvRender(); rvCommit(); });
  if ($("rvHcMode")) {
    $("rvHcMode").addEventListener("change", function () {
      var s = rvSegs()[rv.sel]; if (!s) return;
      var hc = typeof hcEnsureMeta === "function" ? hcEnsureMeta(s) : (s.hc || (s.hc = { mode: "normal", broll: false, words: [] }));
      hc.mode = this.value; hc.by = "user";
      if (hc.mode === "black") hc.broll = false;
      rvRender(); rvCommit();
    });
    $("rvHcBroll").addEventListener("change", function () {
      var s = rvSegs()[rv.sel]; if (!s) return;
      var hc = typeof hcEnsureMeta === "function" ? hcEnsureMeta(s) : (s.hc || (s.hc = { mode: "normal", broll: false, words: [] }));
      hc.broll = this.checked; hc.by = "user";
      rvRender(); rvCommit();
    });
    $("rvHcEditBtn").addEventListener("click", function () {
      if (typeof hcOpenForLine === "function") hcOpenForLine(rv.sel);
      else showPage("hopecore");
    });
  }
  $("rvSplit").addEventListener("click", rvSplit);
  $("rvMerge").addEventListener("click", rvMerge);
  $("rvDelete").addEventListener("click", rvDelete);
  $("rvReplaceAll").addEventListener("click", rvReplaceAll);
  $("rvRestoreBtn").addEventListener("click", reviewRestore);
  $("rvDiscardBtn").addEventListener("click", function () { clearAutosave(extensionRoot); $("rvRestore").style.display = "none"; });
  document.addEventListener("keydown", rvKey);
  window.addEventListener("resize", function () { if ($("tab-review").classList.contains("active")) rvRender(); });
  var mod = /Mac/i.test(navigator.platform || "") ? "Cmd" : "Ctrl";
  $("rvKeys").textContent = "Drag a block to move it or onto another voice, drag its edges to trim, double-click to play. Space play/pause, Tab next line, Enter play line, " + mod + "+Z undo.";
}
