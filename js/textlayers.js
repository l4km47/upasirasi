var TL_SI_FALLBACK = ["Iskoola Pota", "Nirmala UI", "Noto Sans Sinhala", "Noto Serif Sinhala", "Sinhala Sangam MN", "Sinhala MN"];
var TL_EN_FALLBACK = ["Arial", "Segoe UI", "Helvetica Neue", "Helvetica"];
var _TL_WEIGHTS = [
  [/thin|hairline/, 100], [/extra ?light|ultra ?light/, 200], [/semi ?light/, 350], [/light/, 300],
  [/medium/, 500], [/semi ?bold|demi ?bold/, 600], [/extra ?bold|ultra ?bold/, 800], [/black|heavy/, 900], [/bold/, 700]
];

function _tlWeightOf(style) {
  var s = String(style || "").toLowerCase();
  for (var i = 0; i < _TL_WEIGHTS.length; i++) if (_TL_WEIGHTS[i][0].test(s)) return _TL_WEIGHTS[i][1];
  return 400;
}

function _tlFindFamily(names, fams, needSi) {
  for (var i = 0; i < names.length; i++) {
    var n = String(names[i] || "").replace(/^SS /, "").toLowerCase();
    if (!n || /^(cursive|serif|sans-serif)$/.test(n)) continue;
    for (var j = 0; j < fams.length; j++) {
      var f = fams[j];
      if (f.family.toLowerCase() === n && (!needSi || f.sinhala || f.legacy)) return f;
    }
  }
  return null;
}

function _tlPickStyle(fam, weight, italic) {
  if (!fam || !fam.styles || !fam.styles.length) return weight >= 700 ? (italic ? "Bold Italic" : "Bold") : (italic ? "Italic" : "Regular");
  var best = null, bestScore = 1e9;
  fam.styles.concat((fam.named || []).map(function (n) { return { style: n }; })).forEach(function (s) {
    var it = /italic|oblique/i.test(s.style);
    var score = Math.abs(_tlWeightOf(s.style) - weight) + (it !== !!italic ? 1000 : 0) + s.style.length * 0.01;
    if (score < bestScore) { bestScore = score; best = s.style; }
  });
  return best;
}

function tlFont(stack, weight, italic, si, fams) {
  fams = fams || [];
  var fam = _tlFindFamily(stack, fams, si) || _tlFindFamily(si ? TL_SI_FALLBACK : TL_EN_FALLBACK, fams, si);
  if (!fam) {
    var name = String(stack[0] || "").replace(/^SS /, "");
    if (!name || /^(cursive|serif|sans-serif)$/.test(name)) name = si ? "Nirmala UI" : "Arial";
    return { family: name, style: _tlPickStyle(null, weight, italic) };
  }
  return { family: fam.family, style: _tlPickStyle(fam, weight, italic) };
}

function tlColor(c) {
  if (c instanceof Array) c = c[Math.floor(c.length / 2)] || c[0];
  var s = String(c || "").trim();
  var m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (m) { var n = parseInt(m[1], 16); return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 }; }
  m = /^#?([0-9a-f]{3})$/i.exec(s);
  if (m) { var h = m[1]; return { r: parseInt(h[0] + h[0], 16) / 255, g: parseInt(h[1] + h[1], 16) / 255, b: parseInt(h[2] + h[2], 16) / 255, a: 1 }; }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a: m[4] != null ? +m[4] : 1 };
  return { r: 1, g: 1, b: 1, a: 1 };
}

function _tlWordFill(it, tpl, active, color, accent, colors) {
  var fill = color;
  if (tpl.lineColors && !colors.color) fill = tpl.lineColors[it.line % tpl.lineColors.length];
  if (tpl.wordColors && !colors.color) fill = tpl.wordColors[it.idx % tpl.wordColors.length];
  if (tpl.gradient && !colors.color) fill = tpl.gradient[0];
  var isAct = it.idx === active;
  if (tpl.perWord === "karaoke") fill = it.idx <= active ? color : (tpl.upcoming || "rgba(255,255,255,0.45)");
  if (isAct && (tpl.perWord === "color" || tpl.perWord === "scale" || tpl.perWord === "underline")) fill = accent;
  if (isAct && tpl.perWord === "box" && tpl.box && tpl.box.text) fill = tpl.box.text;
  if (it.role === "color" || it.role === "script" || it.role === "big") fill = (tpl.kwGrad && !colors.accent) ? tpl.kwGrad[0] : accent;
  if (it.role === "marker") fill = tpl.kwText || "#111111";
  if (it.role === "boxed") fill = tpl.kwText || "#FFFFFF";
  return tlColor(fill);
}

function _tlSpec(st, job) {
  var tpl = st.tpl, W = job.W, H = job.H, fams = job.families || [];
  var lay = st.lay;
  var colors = job.colors || {};
  var spc = job.speakerOrder ? csSpeakerColor(job.speakerOrder, st.cap.speaker, colors.color || tpl.color) : null;
  if (spc) { var cc = {}; for (var k in colors) cc[k] = colors[k]; cc.color = spc; colors = cc; }
  var color = colors.color || tpl.color, accent = colors.accent || tpl.accent;
  var active = st.reveal && tpl.perWord === "none" ? -1 : st.active;
  var upTo = st.reveal ? st.reveal.upTo : 1e9;
  var words = lay.words.map(function (it) {
    var role = it.role === "normal" ? "normal" : it.role;
    var f = _csFontFor(st.cap.words[it.idx], role, tpl, job);
    var font = tlFont(f.stack, f.weight, f.italic || role === "script", f.si, fams);
    var size = it.size;
    if (it.idx === active && tpl.perWord === "scale") size *= tpl.actScale || 1.18;
    var boxed = (tpl.perWord === "box" && it.idx === active) || role === "marker" || role === "boxed";
    return {
      text: it.text, line: it.line, family: font.family, style: font.style, size: size,
      color: _tlWordFill(it, tpl, active, color, accent, colors),
      hidden: it.idx > upTo, boxed: boxed, x: it.x, w: it.w, cy: it.cy
    };
  });
  var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  lay.lines.forEach(function (l) {
    x0 = Math.min(x0, l.x); x1 = Math.max(x1, l.x + l.w);
    y0 = Math.min(y0, l.cy - l.h / 2); y1 = Math.max(y1, l.cy + l.h / 2);
  });
  var base = lay.base;
  var stroke = null;
  if (tpl.stroke && tpl.stroke.w > 0) {
    var sc = tlColor(tpl.stroke.color);
    stroke = { px: base * tpl.stroke.w, color: sc };
  }
  if (tpl.hollow) stroke = { px: base * tpl.hollow.w, color: tlColor(color), hollow: true };
  var shadow = null, sh = tpl.shadow || tpl.glow;
  if (sh) {
    shadow = { blur: base * (sh.blur || 0.3), dx: base * (sh.x || 0), dy: base * (sh.y || 0), color: tlColor(sh.color || "rgba(0,0,0,0.6)") };
  }
  var box = null;
  if (words.some(function (w) { return w.boxed; })) {
    var bp = tpl.perWord === "box" && tpl.box ? tpl.box : { px: 0.16, py: 0.04, r: 0.1 };
    box = { level: "word", color: tlColor(accent), padX: base * bp.px, padY: base * bp.py, round: Math.min(1, (bp.r || 0.1) * 2.5) };
  } else if (tpl.pill) {
    box = { level: "line", color: tlColor(tpl.pill.lines ? tpl.pill.lines[0] : (colors.pill || tpl.pill.fill)), padX: base * tpl.pill.px, padY: base * tpl.pill.py, round: Math.min(1, (tpl.pill.r || 0.2) * 2.5) };
  } else if (tpl.panel) {
    box = { level: "text", color: tlColor(colors.pill || tpl.panel.fill), padX: base * tpl.panel.px, padY: base * tpl.panel.py, round: Math.min(1, (tpl.panel.r || 0.2) * 2.5) };
  }
  var lines = [];
  words.forEach(function (w) { (lines[w.line] || (lines[w.line] = [])).push(w); });
  return {
    W: W, H: H, lines: lines.filter(Boolean),
    align: tpl.align === "left" || tpl.align === "centerLeft" ? "left" : "center",
    cx: tpl.align === "left" || tpl.align === "centerLeft" ? x0 : (x0 + x1) / 2, cy: (y0 + y1) / 2,
    tilt: tpl.tilt || 0, stroke: stroke, shadow: shadow, box: box,
    text: st.cap.words.join(" ")
  };
}

function csTextJob(job) {
  var tpl = job.tpl, W = job.W, H = job.H;
  var canvas = document.createElement("canvas");
  canvas.width = 16; canvas.height = 16;
  var ctx = canvas.getContext("2d");
  var caps = csChunks(job.segments, tpl);
  var fps = job.fps > 0 ? job.fps : 30;
  var fr = function (t) { return Math.round(t * fps) / fps; };
  var out = [];
  caps.forEach(function (c, ci) {
    if (c.hook) return;
    var T = job.tplFor ? job.tplFor(ci) : tpl;
    var kw = csKeywordsFor(c.words, T);
    var lay = csLayout(ctx, c.words, kw, T, W, H, job);
    if (c.lane > 0) _csShiftLay(lay, -c.lane * _csLaneLift(lay));
    var total = c.words.join(" ").length, at = 0, starts = [];
    if (c.times) starts = c.times.map(fr);
    else c.words.forEach(function (w) { starts.push(fr(c.start + (c.end - c.start) * at / total)); at += w.length + 1; });
    var capEnd = fr(c.end);
    var steps = [];
    if (job.wordReveal) {
      for (var k = 0; k < c.words.length; k++) steps.push({ active: k, reveal: { upTo: k }, a: starts[k], b: k + 1 < c.words.length ? starts[k + 1] : capEnd });
    } else if (T.perWord === "none") {
      steps.push({ active: -1, reveal: null, a: fr(c.start), b: capEnd });
    } else {
      for (var j = 0; j < c.words.length; j++) steps.push({ active: j, reveal: null, a: j === 0 ? fr(c.start) : starts[j], b: j + 1 < c.words.length ? starts[j + 1] : capEnd });
    }
    var t0 = steps.length ? steps[0].a : c.start;
    var full = job.motionFor ? job.motionFor(capEnd - t0) : null;
    steps.forEach(function (s) {
      if (!(s.b - s.a > 0.5 / fps)) return;
      var st = { cap: c, tpl: T, lay: lay, active: s.active, reveal: s.reveal };
      out.push({
        start: Math.round(s.a * 1e4) / 1e4, end: Math.round(s.b * 1e4) / 1e4, lane: c.lane || 0, speaker: c.speaker || "",
        spec: _tlSpec(st, job), motion: full ? csSliceMotion(full, s.a - t0, s.b - s.a) : null
      });
    });
  });
  return out;
}
