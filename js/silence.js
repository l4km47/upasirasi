var SIL_WIN = 0.02;
var SIL_FLOOR = 0.0035;
var SIL_GAP = 3;
var SIL_PAD = 0.6;
var SIL_MIN_SAVE = 2;

function silWavInfo(buf) {
  if (!buf || buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return null;
  var off = 12, fmt = null;
  while (off + 8 <= buf.length) {
    var id = buf.toString("ascii", off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === "fmt " && off + 24 <= buf.length) {
      fmt = { format: buf.readUInt16LE(off + 8), channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
      if (fmt.format === 0xFFFE && size >= 26 && off + 34 <= buf.length) fmt.format = buf.readUInt16LE(off + 32);
    } else if (id === "data") {
      if (!fmt || !fmt.channels || !fmt.rate || !fmt.bits) return null;
      var len = buf.length - (off + 8);
      if (size > 0 && size < len) len = size;
      fmt.dataOff = off + 8;
      fmt.frameBytes = fmt.bits / 8 * fmt.channels;
      fmt.frames = Math.floor(len / fmt.frameBytes);
      return fmt;
    }
    off += 8 + size + (size % 2);
  }
  return null;
}

function _silReader(buf, f) {
  if (f.format === 1 && f.bits === 16) return function (p) { return buf.readInt16LE(p) / 32768; };
  if (f.format === 1 && f.bits === 24) return function (p) { return buf.readIntLE(p, 3) / 8388608; };
  if (f.format === 1 && f.bits === 32) return function (p) { return buf.readInt32LE(p) / 2147483648; };
  if (f.format === 3 && f.bits === 32) return function (p) { return buf.readFloatLE(p); };
  return null;
}

function silenceMap(buf) {
  var f = silWavInfo(buf);
  if (!f) return null;
  var read = _silReader(buf, f);
  if (!read) return null;
  var dur = f.frames / f.rate, win = Math.max(1, Math.round(f.rate * SIL_WIN)), step = Math.max(1, Math.floor(win / 8));
  var bps = f.bits / 8, loud = [];
  for (var w = 0; w * win < f.frames; w++) {
    var a = w * win, b = Math.min(f.frames, a + win), sum = 0, n = 0;
    for (var fr = a; fr < b; fr += step) {
      var p = f.dataOff + fr * f.frameBytes, v = 0;
      for (var c = 0; c < f.channels; c++) v += read(p + c * bps);
      v /= f.channels; sum += v * v; n++;
    }
    loud.push(n && Math.sqrt(sum / n) > SIL_FLOOR);
  }
  var sound = [];
  loud.forEach(function (on, i) {
    if (!on) return;
    var s = i * SIL_WIN, e = Math.min(dur, (i + 1) * SIL_WIN), last = sound[sound.length - 1];
    if (last && s - last.e < SIL_GAP) last.e = e; else sound.push({ s: s, e: e });
  });
  if (!sound.length) return null;
  var keep = [];
  sound.forEach(function (r) {
    var s = Math.max(0, r.s - SIL_PAD), e = Math.min(dur, r.e + SIL_PAD), last = keep[keep.length - 1];
    if (last && s <= last.e) last.e = Math.max(last.e, e); else keep.push({ s: s, e: e });
  });
  var o = 0;
  var map = keep.map(function (r) { var m = { s: r.s, e: r.e, o: o }; o += r.e - r.s; return m; });
  if (dur - o < SIL_MIN_SAVE) return null;
  return { map: map, duration: o, original: dur, removed: dur - o };
}

function silenceCompact(buf, sm) {
  var f = silWavInfo(buf);
  var parts = sm.map.map(function (m) {
    var a = Math.max(0, Math.min(f.frames, Math.round(m.s * f.rate))), b = Math.max(a, Math.min(f.frames, Math.round(m.e * f.rate)));
    return buf.slice(f.dataOff + a * f.frameBytes, f.dataOff + b * f.frameBytes);
  });
  var pcm = Buffer.concat(parts), h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(f.format, 20); h.writeUInt16LE(f.channels, 22);
  h.writeUInt32LE(f.rate, 24); h.writeUInt32LE(f.rate * f.frameBytes, 28); h.writeUInt16LE(f.frameBytes, 32); h.writeUInt16LE(f.bits, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

function silenceToReal(map, t, side) {
  if (!map.length || !isFinite(t)) return t;
  if (t <= 0) return map[0].s;
  for (var i = 0; i < map.length; i++) {
    var m = map[i], len = m.e - m.s;
    if (t < m.o + len || (side === "end" && t <= m.o + len + 1e-6)) return m.s + Math.max(0, t - m.o);
  }
  var last = map[map.length - 1];
  return last.e + (t - last.o - (last.e - last.s));
}

function silenceRestore(segs, map) {
  return segs.map(function (s) {
    var o = {};
    for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k];
    o.start = silenceToReal(map, s.start, "start");
    o.end = Math.max(o.start + 0.05, silenceToReal(map, s.end, "end"));
    if (s.words && s.words.length) {
      o.words = s.words.map(function (w) {
        var a = silenceToReal(map, w.start, "start");
        return { text: w.text, start: a, end: Math.max(a, silenceToReal(map, w.end, "end")) };
      });
    }
    return o;
  });
}
