var SH_KIND_STYLES = {
  question: ["ccBubble", "kickerHook", "twoTone"],
  number: ["bigImpact", "yellowBanner", "headlineBox"],
  claim: ["posterStack", "headlineBox", "blueBoxHook"],
  emotion: ["neonHook", "trendyHook", "mutePoster"],
  punchline: ["stickerHook", "twoTone", "mutePoster"],
  list: ["yellowBanner", "blueBoxHook", "bigImpact"],
  cta: ["trendyHook", "stickerHook", "kickerHook"]
};
var SH_STRONG = /^(හොඳම|නරකම|ලොකුම|අනිවාර්යයෙන්|කවදාවත්|රහස|නොමිලේ|පුදුම|best|worst|never|always|secret|free|crazy|insane|biggest|first|last|only|must)$/i;
var SH_ASK = /(ඇයි|කොහොමද|මොකද|කවුද|කොහෙද|කීයද|මොනවද|කවදද|\?)$|^(why|how|what|who|where|when|which)\b/i;

function shStyleIds() { return HOOK_TEMPLATES.map(function (t) { return t.id; }); }
function shWords(t) { return String(t || "").replace(/\*/g, "").split(/\s+/).filter(Boolean); }
function shNorm(w) { return w.toLowerCase().replace(/[.,!?;:"'()]/g, ""); }

function shOffline(segs) {
  var out = [];
  segs.forEach(function (s, i) {
    var text = String(s.uniText != null ? s.uniText : s.text || ""), w = shWords(text);
    if (w.length < 2 || w.length > 12) return;
    var score = 0, kind = "", kw = -1;
    if (SH_ASK.test(text.trim()) || w.some(function (x) { return SH_ASK.test(x); })) { score += 3; kind = "question"; }
    w.forEach(function (x, k) {
      if (/\d/.test(x)) { score += 2; kind = kind || "number"; if (kw < 0) kw = k; }
      if (SH_STRONG.test(shNorm(x))) { score += 2; kind = kind || "claim"; if (kw < 0) kw = k; }
    });
    if (/!/.test(text)) { score += 1; kind = kind || "emotion"; }
    if (w.length <= 6) score += 1;
    if (s.start < 10) score += 1;
    if (score < 3) return;
    if (kw < 0 && typeof csPickKeyword === "function") kw = csPickKeyword(w);
    out.push({ i: i, kind: kind || "punchline", score: score, text: w.map(function (x, k) { return k === kw ? "*" + x + "*" : x; }).join(" ") });
  });
  return out;
}

function shGemini(apiKey, model, segs, allowTrim, onDone, onError) {
  var styles = HOOK_TEMPLATES.map(function (t) { return t.id + ": " + t.name + " (" + t.note + ")"; }).join("\n");
  var lines = segs.map(function (s, i) { return { i: i, t: Math.round(s.start * 10) / 10, text: String(s.uniText != null ? s.uniText : s.text || "") }; });
  var prompt = "You pick HOOK lines from a video transcript: the lines that would stop a viewer scrolling (questions, bold claims, numbers, punchlines, strong emotion, lists, calls to action).\n\n" +
    "Rules:\n1. Pick only strong lines; most lines are not hooks.\n" +
    "2. For each pick give kind (question, claim, number, punchline, emotion, list, cta) and the best style id from the list below for its mood.\n" +
    "3. text: the hook text in the line's own language and script, never translated. " + (allowTrim ? "You may shorten it, but use ONLY words from that line, in a natural order. " : "Keep every word of the line. ") +
    "Put the punch word where the chosen style makes it big (styles that make the last word huge need it last). Mark one or two keywords with *asterisks*.\n" +
    "4. Return ONLY JSON: { \"hooks\": [ { \"i\": 0, \"kind\": \"question\", \"style\": \"ccBubble\", \"text\": \"...\", \"score\": 1-10 } ] }\n\n" +
    "Styles:\n" + styles + "\n\nLines:\n" + JSON.stringify(lines);
  listModels(apiKey, function (models) {
    var cands = rankCandidates(models, model || "flash");
    if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }
    tryModelsInOrder(cands, apiKey, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.3, responseMimeType: "application/json" }, timeoutMs: 60000
    }, function (text) {
      var p; try { p = parseModelJson(text); } catch (e) { onError(new Error("Gemini's answer couldn't be read.")); return; }
      onDone((Array.isArray(p) ? p : p.hooks) || []);
    }, onError, function () {});
  }, onError);
}

function shApply(segs, picks, o) {
  var ids = shStyleIds();
  segs.forEach(function (s) { if (s.hookBy === "ai") { s.hook = false; delete s.hookBy; delete s.hookStyle; delete s.hookText; } });
  var good = picks.filter(function (p) { return p && segs[p.i] && !(segs[p.i].hook && !segs[p.i].hookBy); }).map(function (p) {
    var s = segs[p.i], orig = shWords(s.uniText != null ? s.uniText : s.text).map(shNorm), text = String(p.text || "").trim();
    var tw = shWords(text);
    if (!tw.length || !o.trim && tw.length !== orig.length || tw.some(function (w) { return orig.indexOf(shNorm(w)) < 0; })) text = "";
    var style = ids.indexOf(p.style) >= 0 ? p.style : "";
    return { i: p.i, kind: SH_KIND_STYLES[p.kind] ? p.kind : "punchline", style: style, text: text, score: +p.score || 5 };
  });
  good.sort(function (a, b) { return b.score - a.score; });
  var kept = [];
  good.forEach(function (p) {
    var t = segs[p.i].start;
    if (kept.every(function (k) { return Math.abs(segs[k.i].start - t) >= o.gap; })) kept.push(p);
  });
  kept.sort(function (a, b) { return a.i - b.i; });
  var last = "", used = {};
  kept.forEach(function (p) {
    var s = segs[p.i], style = "";
    if (o.mix) {
      var opts = (p.style ? [p.style] : []).concat(SH_KIND_STYLES[p.kind]).filter(function (id) { return ids.indexOf(id) >= 0 && id !== last; });
      opts.sort(function (a, b) { return (used[a] || 0) - (used[b] || 0); });
      style = p.style && p.style !== last && !(used[p.style] > 1) ? p.style : opts[0] || "";
      used[style] = (used[style] || 0) + 1; last = style;
    }
    s.hook = true; s.hookBy = "ai";
    if (style) s.hookStyle = style;
    if (p.text) s.hookText = p.text;
  });
  return kept.length;
}

function initSmartHooks() {
  if (!$("shFindBtn")) return;
  var gap = $("shGap"), gv = function () { $("shGapVal").textContent = gap.value + " s"; };
  gap.addEventListener("input", gv); gv();
  $("shFindBtn").addEventListener("click", function () {
    var segs = currentSegments, st = $("shStatus");
    if (!segs.length) { st.textContent = "Transcribe something first."; return; }
    var o = { gap: +gap.value, mix: $("shMix").checked, trim: $("shTrim").checked };
    var done = function (picks, by) {
      var n = shApply(segs, picks, o);
      st.textContent = n ? "Marked " + n + " hook" + (n === 1 ? "" : "s") + " with " + by + ". Check them in Review." : "No strong hook lines found.";
      try { rvCommit(); } catch (e) {}
      refreshHookInfo(); renderHookGallery(); $("shFindBtn").disabled = false;
    };
    var key = loadApiKey();
    $("shFindBtn").disabled = true;
    if (!key) { done(shOffline(segs), "offline rules (no Gemini key)"); return; }
    st.textContent = "Asking Gemini…";
    shGemini(key, $("modelSelect").value, segs, o.trim, function (p) { done(p, "Gemini"); }, function (e) {
      done(shOffline(segs), "offline rules (Gemini failed: " + (e && e.message || e) + ")");
    });
  });
  $("shClearBtn").addEventListener("click", function () {
    currentSegments.forEach(function (s) { if (s.hookBy === "ai") { s.hook = false; delete s.hookBy; delete s.hookStyle; delete s.hookText; } });
    $("shStatus").textContent = "AI hooks removed. Hooks you ticked yourself stay.";
    try { rvCommit(); } catch (e) {}
    refreshHookInfo(); renderHookGallery();
  });
}
