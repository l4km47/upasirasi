var _edFs = cep_node.require("fs");

function deriveWordTimings(segment) {
  var words = String(segment.text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  var totalChars = words.reduce(function (sum, w) { return sum + w.length; }, 0) || 1;
  var dur = segment.end - segment.start;
  var t = segment.start;
  return words.map(function (w) {
    var share = w.length / totalChars;
    var wDur = dur * share;
    var wStart = t;
    var wEnd = t + wDur;
    t = wEnd;
    return { text: w, start: wStart, end: wEnd };
  });
}

function ensureWords(segment) {
  if (segment.words && segment.words.length) return segment;
  segment.words = deriveWordTimings(segment);
  return segment;
}

function syncSegmentFromWords(segment) {
  if (!segment.words || !segment.words.length) return segment;
  segment.text = segment.words.map(function (w) { return w.text; }).join(" ");
  segment.start = segment.words[0].start;
  segment.end = segment.words[segment.words.length - 1].end;
  return segment;
}

function splitSegmentAtWord(segment, splitIndex) {
  ensureWords(segment);
  var words = segment.words;
  if (splitIndex <= 0 || splitIndex >= words.length) return null;

  var firstWords = words.slice(0, splitIndex);
  var secondWords = words.slice(splitIndex);

  var first = { id: segment.id, start: firstWords[0].start, end: firstWords[firstWords.length - 1].end,
    text: firstWords.map(function (w) { return w.text; }).join(" "), words: firstWords, speaker: segment.speaker, hook: !!segment.hook };
  var second = { id: segment.id + 0.5, start: secondWords[0].start, end: secondWords[secondWords.length - 1].end,
    text: secondWords.map(function (w) { return w.text; }).join(" "), words: secondWords, speaker: segment.speaker, hook: !!segment.hook };

  if (segment.hc && typeof hcCloneMeta === "function") {
    first.hc = hcCloneMeta(segment.hc);
    second.hc = hcCloneMeta(segment.hc);
    second.hc.words = second.hc.words.slice(splitIndex);
    first.hc.words = first.hc.words.slice(0, splitIndex);
  }

  return [first, second];
}

function mergeSegments(segA, segB) {
  ensureWords(segA); ensureWords(segB);
  var words = segA.words.concat(segB.words);
  var hc = null;
  if ((segA.hc || segB.hc) && typeof hcCloneMeta === "function") {
    var pad = function (seg) {
      var c = hcCloneMeta(seg.hc) || { by: "", mode: "normal", broll: false, words: [] };
      while (c.words.length < seg.words.length) c.words.push({ color: "white", big: false, italic: false, underline: false, tilt: false });
      c.words = c.words.slice(0, seg.words.length);
      return c;
    };
    var ha = pad(segA), hb = pad(segB);
    hc = { by: ha.by || hb.by, mode: ha.mode, broll: ha.mode !== "black" && (ha.broll || hb.broll), cut: !!(ha.cut || hb.cut), zoom: !!(ha.zoom || hb.zoom), words: ha.words.concat(hb.words) };
  }
  var merged = {
    id: segA.id,
    start: Math.min(segA.start, segB.start),
    end: Math.max(segA.end, segB.end),
    text: words.map(function (w) { return w.text; }).join(" "),
    words: words,
    speaker: segA.speaker || segB.speaker,
    hook: !!(segA.hook || segB.hook)
  };
  if (hc) merged.hc = hc;
  return merged;
}

function findReplaceAll(segments, findText, replaceText) {
  if (!findText) return { segments: segments, count: 0 };
  var re = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  var count = 0;
  var out = segments.map(function (seg) {
    var newText = seg.text.replace(re, function (m) { count++; return replaceText; });
    if (newText === seg.text) return seg;
    var updated = { id: seg.id, start: seg.start, end: seg.end, text: newText, speaker: seg.speaker, hook: !!seg.hook };
    if (seg.hc && typeof hcCloneMeta === "function") updated.hc = hcCloneMeta(seg.hc);
    return updated;
  });
  return { segments: out, count: count };
}

function createHistory(maxSize) {
  maxSize = maxSize || 50;
  var stack = [];
  var pointer = -1;

  function clone(segments) { return JSON.parse(JSON.stringify(segments)); }

  return {
    push: function (segments) {
      stack = stack.slice(0, pointer + 1);
      stack.push(clone(segments));
      if (stack.length > maxSize) stack.shift();
      pointer = stack.length - 1;
    },
    undo: function () {
      if (pointer <= 0) return null;
      pointer--;
      return clone(stack[pointer]);
    },
    redo: function () {
      if (pointer >= stack.length - 1) return null;
      pointer++;
      return clone(stack[pointer]);
    },
    canUndo: function () { return pointer > 0; },
    canRedo: function () { return pointer < stack.length - 1; },
    size: function () { return stack.length; }
  };
}

function autosavePath(extensionRoot) {
  var path = cep_node.require("path");
  return path.join(extensionRoot, "editor_autosave.json");
}

function writeAutosave(extensionRoot, segments) {
  try {
    _edFs.writeFileSync(autosavePath(extensionRoot), JSON.stringify({ savedAt: Date.now(), segments: segments }));
    if (typeof histAutosave === "function") histAutosave(segments);
    return true;
  } catch (e) { return false; }
}

function readAutosave(extensionRoot) {
  try {
    var raw = _edFs.readFileSync(autosavePath(extensionRoot), "utf8");
    return JSON.parse(raw);
  } catch (e) { return null; }
}

function clearAutosave(extensionRoot) {
  try { _edFs.unlinkSync(autosavePath(extensionRoot)); } catch (e) {}
}

function extractWaveformPeaks(wavPath, numPeaks) {
  numPeaks = numPeaks || 800;
  try {
    var buf = _edFs.readFileSync(wavPath);
    if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") return null;

    var offset = 12, sampleRate = null, channels = null, bitsPerSample = null, dataOffset = null, dataSize = null;
    while (offset + 8 <= buf.length) {
      var chunkId = buf.toString("ascii", offset, offset + 4);
      var chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === "fmt ") {
        channels = buf.readUInt16LE(offset + 10);
        sampleRate = buf.readUInt32LE(offset + 12);
        bitsPerSample = buf.readUInt16LE(offset + 22);
      } else if (chunkId === "data") {
        dataOffset = offset + 8;
        dataSize = chunkSize;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (!sampleRate || !channels || !bitsPerSample || dataOffset == null) return null;

    var bytesPerSample = bitsPerSample / 8;
    var totalSamples = Math.floor(dataSize / (bytesPerSample * channels));
    var samplesPerPeak = Math.max(1, Math.floor(totalSamples / numPeaks));
    var peaks = [];

    for (var p = 0; p < numPeaks; p++) {
      var startSample = p * samplesPerPeak;
      var endSample = Math.min(startSample + samplesPerPeak, totalSamples);
      var maxAbs = 0;
      for (var s = startSample; s < endSample; s++) {
        var byteOffset = dataOffset + s * bytesPerSample * channels;
        if (byteOffset + 2 > buf.length) break;
        var sampleVal = buf.readInt16LE(byteOffset);
        var absVal = Math.abs(sampleVal) / 32768;
        if (absVal > maxAbs) maxAbs = absVal;
      }
      peaks.push(maxAbs);
    }
    return { peaks: peaks, durationSeconds: totalSamples / sampleRate };
  } catch (e) {
    return null;
  }
}
