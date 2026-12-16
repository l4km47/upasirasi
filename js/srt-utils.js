function secondsToSrtTime(totalSeconds) {
  if (!isFinite(totalSeconds) || totalSeconds < 0) totalSeconds = 0;
  var totalMs = Math.floor(totalSeconds * 1000);
  var h = Math.floor(totalMs / 3600000);
  var m = Math.floor((totalMs % 3600000) / 60000);
  var s = Math.floor((totalMs % 60000) / 1000);
  var ms = totalMs % 1000;
  function pad(n, l) { l = l || 2; n = String(n); while (n.length < l) n = "0" + n; return n; }
  return pad(h) + ":" + pad(m) + ":" + pad(s) + "," + pad(ms, 3);
}

function wrapSinhalaText(text, maxCharsPerLine) {
  maxCharsPerLine = maxCharsPerLine || 42;
  var words = text.split(/\s+/);
  var out = [];
  for (var i = 0; i < words.length; i++) if (words[i]) out.push(words[i]);
  words = out;
  var lines = [];
  var current = "";
  for (var j = 0; j < words.length; j++) {
    var word = words[j];
    var candidate = current ? current + " " + word : word;
    if (candidate.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  if (lines.length > 2) return [lines[0], lines.slice(1).join(" ")].join("\n");
  return lines.join("\n");
}

function wrapByWordCount(text, wordsPerLine) {
  wordsPerLine = Math.max(1, wordsPerLine || 5);
  var words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return "";

  var lines = [];
  for (var i = 0; i < words.length; i += wordsPerLine) {
    lines.push(words.slice(i, i + wordsPerLine).join(" "));
  }
  if (lines.length > 2) return [lines[0], lines.slice(1).join(" ")].join("\n");
  return lines.join("\n");
}

function splitSegmentsForWordsPerLine(segments, wordsPerLine, maxLinesPerCue) {
  wordsPerLine = Math.max(1, wordsPerLine || 5);
  maxLinesPerCue = maxLinesPerCue || 2;
  var maxWordsPerCue = wordsPerLine * maxLinesPerCue;
  var out = [];

  for (var s = 0; s < segments.length; s++) {
    var seg = segments[s];
    var words = String(seg.text || "").split(/\s+/).filter(Boolean);

    if (words.length <= maxWordsPerCue) {
      out.push(seg);
      continue;
    }

    var totalWords = words.length;
    var dur = seg.end - seg.start;
    var wordIdx = 0, elapsedWords = 0;

    while (wordIdx < words.length) {
      var chunk = words.slice(wordIdx, wordIdx + maxWordsPerCue);
      var startFrac = elapsedWords / totalWords;
      var endFrac = (elapsedWords + chunk.length) / totalWords;
      out.push({
        id: seg.id,
        start: seg.start + dur * startFrac,
        end: seg.start + dur * endFrac,
        text: chunk.join(" ")
      });
      wordIdx += chunk.length;
      elapsedWords += chunk.length;
    }
  }
  return out;
}

function rescaleSegmentsToDuration(segments, actualDurationSeconds) {
  if (!segments.length || !actualDurationSeconds || !isFinite(actualDurationSeconds) || actualDurationSeconds <= 0) {
    return { segments: segments, rescaled: false };
  }
  var lastEnd = segments[segments.length - 1].end;
  if (!isFinite(lastEnd) || lastEnd <= 0) return { segments: segments, rescaled: false };

  var diff = Math.abs(actualDurationSeconds - lastEnd);
  var relDiff = diff / actualDurationSeconds;
  var GROSS_ABS = 2.0, GROSS_REL = 0.08;

  if (diff < GROSS_ABS || relDiff < GROSS_REL) {
    var lastIdx = segments.length - 1;
    if (segments[lastIdx].end > actualDurationSeconds) {
      segments = segments.slice();
      segments[lastIdx] = { id: segments[lastIdx].id, start: segments[lastIdx].start, end: actualDurationSeconds, text: segments[lastIdx].text };
    }
    return { segments: segments, rescaled: false };
  }

  var scale = actualDurationSeconds / lastEnd;
  var scaled = segments.map(function (s) {
    return {
      id: s.id,
      start: s.start * scale,
      end: Math.min(s.end * scale, actualDurationSeconds),
      text: s.text
    };
  });
  return { segments: scaled, rescaled: true, scale: scale, before: lastEnd, after: actualDurationSeconds };
}

function sanitizeSegments(raw) {
  var warnings = [];
  var MIN_DUR = 0.3;
  var GAP = 0.02;

  var cleaned = [];
  for (var i = 0; i < raw.length; i++) {
    var seg = raw[i];
    var text = (seg.text == null ? "" : String(seg.text)).replace(/\s+/g, " ").trim();
    if (!text) { warnings.push("Dropped empty-text segment #" + (i + 1)); continue; }

    var start = Number(seg.start);
    var end = Number(seg.end);
    if (!isFinite(start)) start = 0;
    if (!isFinite(end)) end = start + MIN_DUR;
    if (start < 0) start = 0;
    if (end <= start) { end = start + MIN_DUR; warnings.push("Fixed zero/negative duration at segment #" + (i + 1)); }

    cleaned.push({ start: start, end: end, text: text });
  }

  cleaned.sort(function (a, b) { return a.start - b.start; });

  for (var k = 1; k < cleaned.length; k++) {
    var prev = cleaned[k - 1];
    var cur = cleaned[k];
    if (cur.start < prev.end + GAP) {
      var shift = prev.end + GAP;
      var dur = cur.end - cur.start;
      cur.start = shift;
      cur.end = shift + Math.max(dur, MIN_DUR);
      warnings.push("Resolved overlap at segment #" + (k + 1));
    }
    if (cur.end - cur.start < MIN_DUR) cur.end = cur.start + MIN_DUR;
  }

  return { segments: cleaned, warnings: warnings };
}

function segmentsToSrt(segments, opts) {
  var mode = "chars", maxCharsPerLine = 42, wordsPerLine = 5;
  if (typeof opts === "number") {
    maxCharsPerLine = opts || 42;
  } else if (opts && typeof opts === "object") {
    mode = opts.mode === "words" ? "words" : "chars";
    maxCharsPerLine = opts.maxCharsPerLine || 42;
    wordsPerLine = opts.wordsPerLine || 5;
  }

  var res = sanitizeSegments(segments);
  var segs = res.segments;
  var warnings = res.warnings;

  if (mode === "words") {
    var expanded = splitSegmentsForWordsPerLine(segs, wordsPerLine, 2);
    if (expanded.length > segs.length) {
      warnings = warnings.concat(["Split " + (expanded.length - segs.length) + " long segment(s) into multiple cues to honor " + wordsPerLine + " words/line."]);
    }
    var res2 = sanitizeSegments(expanded);
    segs = res2.segments;
    warnings = warnings.concat(res2.warnings);
  }

  var out = [];
  for (var i = 0; i < segs.length; i++) {
    out.push(String(i + 1));
    out.push(secondsToSrtTime(segs[i].start) + " --> " + secondsToSrtTime(segs[i].end));
    var wrapped = (mode === "words")
      ? wrapByWordCount(segs[i].text, wordsPerLine)
      : wrapSinhalaText(segs[i].text, maxCharsPerLine);
    out.push(wrapped);
    out.push("");
  }
  return { srt: out.join("\n") + "\n", warnings: warnings, count: segs.length };
}

function parseSrt(text) {
  var src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  var blocks = src.split(/\n\s*\n/), out = [];
  var T = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
  var toSec = function (m) { return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] + "00").slice(0, 3)) / 1000; };
  blocks.forEach(function (b) {
    var lines = b.split("\n").filter(function (l) { return l.trim() !== ""; });
    var ti = -1;
    for (var i = 0; i < lines.length; i++) if (lines[i].indexOf("-->") >= 0) { ti = i; break; }
    if (ti < 0) return;
    var parts = lines[ti].split("-->");
    var a = T.exec(parts[0]), z = T.exec(parts[1] || "");
    if (!a || !z) return;
    var body = lines.slice(ti + 1).join(" ")
      .replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "")
      .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ").trim();
    if (body) out.push({ start: toSec(a), end: toSec(z), text: body });
  });
  return out;
}
