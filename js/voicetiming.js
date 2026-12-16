var VT_SNAP = 0.4;
var VT_TRUST = 0.7;
var VT_GAP = 0.6;
var VT_HOLD = 0.15;
var VT_MIN = 0.4;

function vtCleanSpans(spans, duration) {
  var out = [];
  (spans || []).map(function (r) { return { s: Math.max(0, +r.s), e: duration > 0 ? Math.min(duration, +r.e) : +r.e }; })
    .filter(function (r) { return isFinite(r.s) && isFinite(r.e) && r.e > r.s; })
    .sort(function (a, b) { return a.s - b.s; })
    .forEach(function (r) {
      var last = out[out.length - 1];
      if (last && r.s <= last.e) last.e = Math.max(last.e, r.e); else out.push({ s: r.s, e: r.e });
    });
  return out;
}

function vtWeight(text) {
  var t = String(text || "").replace(/\s+/g, "");
  var marks = (t.match(/[්ා-ෟෲෳ‍ංඃ]/g) || []).length;
  return Math.max(1, t.length - marks * 0.6);
}

function vtInside(a, b, spans) {
  var n = 0;
  spans.forEach(function (r) { var x = Math.max(a, r.s), y = Math.min(b, r.e); if (y > x) n += y - x; });
  return n;
}

function vtTrust(segs, spans) {
  var tot = 0, ins = 0;
  segs.forEach(function (s) { if (s.end > s.start) { tot += s.end - s.start; ins += vtInside(s.start, s.end, spans); } });
  if (!tot) return 0;
  var even = vtLooksEven(segs);
  return even ? Math.min(ins / tot, VT_TRUST - 0.01) : ins / tot;
}

function vtLooksEven(segs) {
  if (segs.length < 4) return false;
  var d = segs.map(function (s) { return s.end - s.start; });
  var mean = d.reduce(function (a, b) { return a + b; }, 0) / d.length;
  if (!(mean > 0)) return false;
  var sd = Math.sqrt(d.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / d.length);
  return sd / mean < 0.06;
}

function vtClock(spans) {
  var acc = 0;
  return spans.map(function (r) { var c = { s: r.s, e: r.e, c0: acc }; acc += r.e - r.s; c.c1 = acc; return c; });
}

function vtToReal(clock, c, side) {
  if (!clock.length) return c;
  for (var i = 0; i < clock.length; i++) {
    var k = clock[i];
    if (c < k.c1 || (c === k.c1 && side === "end")) return k.s + Math.max(0, c - k.c0);
    if (c === k.c1 && side !== "end" && i + 1 < clock.length) return clock[i + 1].s;
  }
  var last = clock[clock.length - 1];
  return last.e;
}

function vtNearestEdge(t, spans, which, within) {
  var best = null, bd = within;
  spans.forEach(function (r) {
    var v = which === "s" ? r.s : r.e, d = Math.abs(v - t);
    if (d <= bd) { bd = d; best = v; }
  });
  return best;
}

function vtSpanAt(t, spans) {
  for (var i = 0; i < spans.length; i++) if (t >= spans[i].s && t <= spans[i].e) return i;
  return -1;
}

function vtSnapSeg(seg, spans) {
  var s = seg.start, e = seg.end;
  var ns = vtNearestEdge(s, spans, "s", VT_SNAP);
  if (ns !== null) s = ns;
  else if (vtSpanAt(s, spans) < 0) {
    var nxt = spans.filter(function (r) { return r.s > s; })[0];
    if (nxt && nxt.s - s < 1 && nxt.s < e) s = nxt.s;
  }
  var ne = vtNearestEdge(e, spans, "e", VT_SNAP);
  if (ne !== null && ne > s) e = ne;
  else if (vtSpanAt(e, spans) < 0) {
    var prv = spans.filter(function (r) { return r.e < e; }).pop();
    if (prv && e - prv.e < 1 && prv.e > s) e = prv.e;
  }
  return { start: s, end: e };
}

function vtGroups(segs) {
  var groups = [];
  segs.forEach(function (s, i) {
    var g = groups[groups.length - 1];
    var overlaps = g && s.start < g.end - 0.05 && g.items.every(function (j) { return (segs[j].speaker || "") !== (s.speaker || ""); });
    if (overlaps) { g.items.push(i); g.end = Math.max(g.end, s.end); g.w = Math.max(g.w, vtWeight(s.text)); }
    else groups.push({ items: [i], end: s.end, w: vtWeight(s.text) });
  });
  return groups;
}

function vtRebuild(segs, spans) {
  var clock = vtClock(spans), total = clock.length ? clock[clock.length - 1].c1 : 0;
  var groups = vtGroups(segs);
  var W = groups.reduce(function (a, g) { return a + g.w; }, 0) || 1;
  var cuts = [0], acc = 0;
  groups.forEach(function (g) { acc += g.w; cuts.push(total * acc / W); });
  var gaps = [];
  for (var i = 0; i + 1 < clock.length; i++) if (clock[i + 1].s - clock[i].e > VT_GAP) gaps.push(clock[i].c1);
  for (var k = 1; k < cuts.length - 1; k++) {
    var room = Math.min(cuts[k] - cuts[k - 1], cuts[k + 1] - cuts[k]) * 0.45;
    var best = null, bd = Math.min(room, 1.5);
    gaps.forEach(function (gc) { var d = Math.abs(gc - cuts[k]); if (d <= bd && gc > cuts[k - 1] + 0.2 && gc < cuts[k + 1] - 0.2) { bd = d; best = gc; } });
    if (best !== null) cuts[k] = best;
  }
  var out = segs.map(function (s) { return { start: s.start, end: s.end }; });
  groups.forEach(function (g, gi) {
    var a = vtToReal(clock, cuts[gi], "start"), b = vtToReal(clock, cuts[gi + 1], "end");
    if (b <= a) b = a + VT_MIN;
    g.items.forEach(function (j) { out[j] = { start: a, end: b }; });
  });
  return out;
}

function vtWordTimes(text, start, end, spans) {
  var words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length || !(end > start)) return [];
  var parts = [];
  spans.forEach(function (r) { var a = Math.max(start, r.s), b = Math.min(end, r.e); if (b - a > 0.02) parts.push({ s: a, e: b }); });
  if (!parts.length) parts = [{ s: start, e: end }];
  var clock = vtClock(parts), total = clock[clock.length - 1].c1;
  var weights = words.map(function (w) { return vtWeight(w) + 0.8; });
  var W = weights.reduce(function (a, b) { return a + b; }, 0), acc = 0, out = [];
  words.forEach(function (w, i) {
    var c0 = total * acc / W; acc += weights[i];
    var c1 = total * acc / W;
    var a = i === 0 ? start : vtToReal(clock, c0, "start");
    var b = i === words.length - 1 ? end : vtToReal(clock, c1, "end");
    out.push({ text: w, start: a, end: Math.max(a + 0.04, b) });
  });
  return out;
}

function alignToSpeech(segs, spans, duration) {
  spans = vtCleanSpans(spans, duration);
  if (!segs.length || !spans.length) return { segments: segs, mode: "none", trust: 0 };
  var ordered = segs.slice().sort(function (a, b) { return a.start - b.start; });
  var trust = vtTrust(ordered, spans);
  var times = trust >= VT_TRUST ? ordered.map(function (s) { return vtSnapSeg(s, spans); }) : vtRebuild(ordered, spans);
  var out = ordered.map(function (s, i) {
    var o = {};
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k];
    o.start = times[i].start; o.end = times[i].end;
    return o;
  });
  out.forEach(function (o, i) {
    var next = null;
    for (var j = i + 1; j < out.length; j++) if ((out[j].speaker || "") === (o.speaker || "")) { next = out[j]; break; }
    var cap = next ? next.start - 0.02 : (duration > 0 ? duration : o.end + VT_HOLD);
    var want = Math.max(o.end + VT_HOLD, o.start + VT_MIN);
    o.end = Math.max(o.end, Math.min(want, cap));
    if (duration > 0) o.end = Math.min(o.end, duration);
    o.words = vtWordTimes(o.text, o.start, times[i].end > o.start ? Math.min(o.end, times[i].end) : o.end, spans);
    if (o.words.length) o.words[o.words.length - 1].end = o.end;
  });
  return { segments: out, mode: trust >= VT_TRUST ? "snap" : "rebuild", trust: trust };
}

function vtWordsFor(seg, text) {
  var t = String(text == null ? seg.text : text).split(/\s+/).filter(Boolean);
  var w = seg.words;
  if (!w || w.length !== t.length) return null;
  for (var i = 0; i < t.length; i++) if (w[i].text !== t[i] || !(w[i].end >= w[i].start)) return null;
  return w;
}

function vtCleanTurns(turns, duration) {
  return (turns || []).filter(function (r) { return r && isFinite(r.s) && isFinite(r.e) && r.e > r.s && r.spk; })
    .map(function (r) { return { s: Math.max(0, r.s), e: duration > 0 ? Math.min(duration, r.e) : r.e, spk: String(r.spk) }; })
    .filter(function (r) { return r.e > r.s; })
    .sort(function (a, b) { return a.s - b.s; });
}

function vtShares(a, b, turns) {
  var m = {};
  turns.forEach(function (r) { var x = Math.max(a, r.s), y = Math.min(b, r.e); if (y > x) m[r.spk] = (m[r.spk] || 0) + (y - x); });
  return m;
}

function vtTop(m, skip) {
  var best = null, bv = 0;
  for (var k in m) if (m.hasOwnProperty(k) && k !== skip && m[k] > bv) { bv = m[k]; best = k; }
  return best;
}

function vtNearestTurn(t, turns) {
  var best = null, bd = Infinity;
  turns.forEach(function (r) { var d = t < r.s ? r.s - t : t > r.e ? t - r.e : 0; if (d < bd) { bd = d; best = r; } });
  return best;
}

function vtSpeakerAt(t, turns, hint) {
  var act = turns.filter(function (r) { return t >= r.s && t < r.e; });
  if (!act.length) return null;
  if (act.length === 1) return act[0].spk;
  for (var i = 0; i < act.length; i++) if (act[i].spk === hint) return hint;
  act.sort(function (x, y) { return y.s - x.s; });
  return act[0].spk;
}

function vtRuns(a, b, turns, hint) {
  var runs = [], step = 0.05;
  for (var t = a; t < b; t += step) {
    var spk = vtSpeakerAt(t + step / 2, turns, hint);
    if (!spk) continue;
    var last = runs[runs.length - 1];
    if (last && last.spk === spk && t - last.e < 0.4) last.e = t + step;
    else runs.push({ spk: spk, s: t, e: t + step });
  }
  var changed = true;
  while (changed && runs.length > 1) {
    changed = false;
    for (var i = 0; i < runs.length; i++) {
      var r = runs[i];
      if (r.e - r.s >= 0.5) continue;
      var p = runs[i - 1], n = runs[i + 1];
      var into = !p ? n : !n ? p : (p.spk === r.spk ? p : n.spk === r.spk ? n : (p.e - p.s >= n.e - n.s ? p : n));
      into.s = Math.min(into.s, r.s); into.e = Math.max(into.e, r.e);
      runs.splice(i, 1);
      changed = true;
      break;
    }
    for (var j = runs.length - 1; j > 0; j--) {
      if (runs[j].spk === runs[j - 1].spk) { runs[j - 1].e = Math.max(runs[j - 1].e, runs[j].e); runs.splice(j, 1); changed = true; }
    }
  }
  return runs;
}

function vtCopy(s) {
  var o = {};
  for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k];
  return o;
}

function assignSpeakers(segs, turns, duration, spans) {
  turns = vtCleanTurns(turns, duration);
  if (!segs.length || !turns.length) return { segments: segs, voices: 0, split: 0 };
  var cleanSpans = spans ? vtCleanSpans(spans, duration) : null;
  var co = {}, pairs = [];
  segs.forEach(function (s) {
    if (!s.speaker) return;
    var sh = vtShares(s.start, s.end, turns);
    co[s.speaker] = co[s.speaker] || {};
    for (var k in sh) if (sh.hasOwnProperty(k)) co[s.speaker][k] = (co[s.speaker][k] || 0) + sh[k];
  });
  for (var g in co) for (var d in co[g]) pairs.push({ g: g, d: d, v: co[g][d] });
  pairs.sort(function (a, b) { return b.v - a.v; });
  var gmap = {}, usedD = {};
  pairs.forEach(function (p) { if (!gmap[p.g] && !usedD[p.d]) { gmap[p.g] = p.d; usedD[p.d] = true; } });

  var out = [], split = 0;
  segs.forEach(function (seg) {
    var hint = gmap[seg.speaker] || null;
    var runs = vtRuns(seg.start, seg.end, turns, hint);
    var o;
    if (!runs.length) {
      var near = vtNearestTurn((seg.start + seg.end) / 2, turns);
      o = vtCopy(seg); o.speaker = near ? near.spk : (hint || seg.speaker || "S1"); o._g = seg.speaker; out.push(o);
      return;
    }
    var words = seg.words && seg.words.length >= 2 ? seg.words : null;
    if (runs.length === 1 || !words) {
      var dur = {};
      runs.forEach(function (r) { dur[r.spk] = (dur[r.spk] || 0) + (r.e - r.s); });
      o = vtCopy(seg); o.speaker = vtTop(dur); o._g = seg.speaker; out.push(o);
      return;
    }
    var pieces = runs.map(function (r) { return { spk: r.spk, s: r.s, e: r.e, words: [] }; });
    words.forEach(function (w) {
      var m = (w.start + w.end) / 2, idx = -1, bd = Infinity;
      pieces.forEach(function (p, i) { var dd = m < p.s ? p.s - m : m > p.e ? m - p.e : 0; if (dd < bd) { bd = dd; idx = i; } });
      pieces[idx].words.push(w);
    });
    pieces = pieces.filter(function (p) { return p.words.length; });
    var merged = true;
    while (merged && pieces.length > 1) {
      merged = false;
      for (var j = pieces.length - 1; j > 0; j--) {
        if (pieces[j].spk === pieces[j - 1].spk) { pieces[j - 1].words = pieces[j - 1].words.concat(pieces[j].words); pieces[j - 1].e = pieces[j].e; pieces.splice(j, 1); merged = true; }
      }
      for (var k = 0; k < pieces.length && pieces.length > 1; k++) {
        var pc = pieces[k], span = pc.words[pc.words.length - 1].end - pc.words[0].start;
        if (pc.words.length >= 2 && span >= 0.6) continue;
        var to = k > 0 ? pieces[k - 1] : pieces[k + 1];
        if (k > 0) { to.words = to.words.concat(pc.words); to.e = Math.max(to.e, pc.e); }
        else { to.words = pc.words.concat(to.words); to.s = Math.min(to.s, pc.s); }
        pieces.splice(k, 1);
        merged = true;
        break;
      }
    }
    if (pieces.length > 1) split += pieces.length - 1;
    pieces.forEach(function (p, pi) {
      var q = vtCopy(seg);
      q.speaker = p.spk; q._g = seg.speaker;
      q.text = p.words.map(function (w) { return w.text; }).join(" ");
      q.start = pi === 0 ? seg.start : Math.max(seg.start, Math.min(p.s, p.words[0].start));
      q.end = pi === pieces.length - 1 ? seg.end : Math.min(seg.end, Math.max(p.e, p.words[p.words.length - 1].end));
      if (q.end - q.start < VT_MIN) q.end = Math.min(seg.end, q.start + VT_MIN);
      q.words = cleanSpans ? vtWordTimes(q.text, q.start, q.end, cleanSpans) : p.words.map(vtCopy);
      if (!q.words.length) q.words = p.words.map(vtCopy);
      out.push(q);
    });
  });

  out.sort(function (a, b) { return a.start - b.start; });
  for (var i = 0; i < out.length; i++) {
    for (var k2 = i + 1; k2 < out.length && out[k2].start < out[i].end - 0.3; k2++) {
      var A = out[i], B = out[k2];
      if (A.speaker !== B.speaker || !A._g || !B._g || A._g === B._g) continue;
      var sh2 = vtShares(B.start, B.end, turns), alt = vtTop(sh2, B.speaker);
      if (alt && sh2[alt] >= 0.2 * (B.end - B.start)) B.speaker = alt;
    }
  }

  var order = {}, n = 0;
  out.forEach(function (o) { if (!order[o.speaker]) order[o.speaker] = "S" + (++n); });
  out.forEach(function (o, idx) {
    o.speaker = order[o.speaker]; delete o._g;
    var next = null;
    for (var j2 = idx + 1; j2 < out.length; j2++) if (order[out[j2].speaker] === o.speaker) { next = out[j2]; break; }
    if (next && o.end > next.start - 0.02) {
      o.end = Math.max(o.start + 0.2, next.start - 0.02);
      if (o.words && o.words.length) o.words = vtWordTimes(o.text, o.start, o.end, cleanSpans || [{ s: o.start, e: o.end }]);
    }
  });
  return { segments: out, voices: n, split: split };
}

var VT_PIECE_MAX = 12;
var VT_PIECE_GAP = 1.2;
var VT_PIECE_PAD = 0.25;

function vtPieces(turns, spans, duration) {
  turns = vtCleanTurns(turns, duration);
  spans = vtCleanSpans(spans || [], duration);
  var units = turns.map(function (r) { return { s: r.s, e: r.e, spk: r.spk }; });
  spans.forEach(function (r) {
    var covered = vtInside(r.s, r.e, turns.map(function (t) { return { s: t.s, e: t.e }; }));
    if (covered < (r.e - r.s) * 0.5) {
      var near = vtNearestTurn((r.s + r.e) / 2, turns);
      units.push({ s: r.s, e: r.e, spk: near ? near.spk : "S1" });
    }
  });
  var cut = [];
  units.forEach(function (u) {
    if (u.e - u.s <= VT_PIECE_MAX * 1.6) { cut.push(u); return; }
    var a = u.s;
    while (u.e - a > VT_PIECE_MAX * 1.6) {
      var target = a + VT_PIECE_MAX, best = target, bd = Infinity;
      spans.forEach(function (r) { if (r.e > a + 3 && r.e < u.e - 3 && Math.abs(r.e - target) < bd) { bd = Math.abs(r.e - target); best = r.e; } });
      cut.push({ s: a, e: best, spk: u.spk });
      a = best;
    }
    cut.push({ s: a, e: u.e, spk: u.spk });
  });
  cut.sort(function (x, y) { return x.s - y.s; });
  var pieces = [];
  cut.forEach(function (u) {
    var p = pieces[pieces.length - 1];
    var overlaps = p && u.s < p.e - 0.05;
    if (p && (overlaps || (u.s - p.e < VT_PIECE_GAP && Math.max(p.e, u.e) - p.s <= VT_PIECE_MAX))) {
      p.e = Math.max(p.e, u.e); p.turns.push(u);
    } else pieces.push({ s: u.s, e: u.e, turns: [u] });
  });
  return pieces.map(function (p, i) {
    var a = Math.max(0, p.s - VT_PIECE_PAD), b = duration > 0 ? Math.min(duration, p.e + VT_PIECE_PAD) : p.e + VT_PIECE_PAD;
    var voices = [];
    p.turns.forEach(function (t) { if (voices.indexOf(t.spk) < 0) voices.push(t.spk); });
    return { index: i, s: a, e: b, speechStart: p.s, speechEnd: p.e, turns: p.turns, voices: voices };
  });
}

function vtFinishPieces(segs, turns, spans, duration) {
  turns = vtCleanTurns(turns, duration);
  spans = vtCleanSpans(spans || [], duration);
  var out = segs.filter(function (s) { return s.text && s.end > s.start; }).map(vtCopy).sort(function (a, b) { return a.start - b.start; });
  out.forEach(function (o) {
    if (!o.speaker || !turns.some(function (t) { return t.spk === o.speaker; })) {
      var top = vtTop(vtShares(o.start, o.end, turns));
      if (!top) { var nr = vtNearestTurn((o.start + o.end) / 2, turns); top = nr ? nr.spk : "S1"; }
      o.speaker = top;
    }
    var mine = turns.filter(function (t) { return t.spk === o.speaker; });
    if (!mine.length) mine = turns;
    var ns = vtNearestEdge(o.start, mine, "s", VT_SNAP);
    if (ns !== null && ns < o.end - 0.2) o.start = ns;
    var ne = vtNearestEdge(o.end, mine, "e", VT_SNAP);
    if (ne !== null && ne > o.start + 0.2) o.end = ne;
    o._speechEnd = o.end;
  });
  out.forEach(function (o, i) {
    var next = null;
    for (var j = i + 1; j < out.length; j++) if (out[j].speaker === o.speaker) { next = out[j]; break; }
    if (next && o.end > next.start - 0.02) o.end = Math.max(o.start + 0.2, next.start - 0.02);
    var cap = next ? next.start - 0.02 : (duration > 0 ? duration : o.end + VT_HOLD);
    o.end = Math.max(o.end, Math.min(Math.max(o.end + VT_HOLD, o.start + VT_MIN), cap));
    if (duration > 0) o.end = Math.min(o.end, duration);
    var mineSpans = turns.filter(function (t) { return t.spk === o.speaker; }).map(function (t) { return { s: t.s, e: t.e }; });
    var voiceSpans = mineSpans.length ? vtCleanSpans(mineSpans, duration) : spans;
    o.words = vtWordTimes(o.text, o.start, Math.min(o.end, Math.max(o._speechEnd, o.start + 0.2)), voiceSpans.length ? voiceSpans : [{ s: o.start, e: o.end }]);
    if (o.words.length) o.words[o.words.length - 1].end = o.end;
    delete o._speechEnd;
  });
  return out;
}
