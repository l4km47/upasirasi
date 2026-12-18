var fs = cep_node.require("fs");
var https = cep_node.require("https");
var GEMINI_HOST = "generativelanguage.googleapis.com";

function buildTranscribePrompt(o) {
  var sinhala = o.sinhala, smart = o.smart, rules = [], n = 0;
  function rule(t) { rules.push((++n) + ". " + t); }
  var head = smart
    ? "You are transcribing spoken audio for video subtitles, producing a CLEAN, READABLE transcript the way an experienced human captioner would, with every line precisely time-synced to the voice that says it."
    : "You are transcribing spoken audio for video subtitles that must be PRECISELY time-synced to the audio, this is the most important requirement.";
  if (sinhala && !o.auto) {
    rule("The speech is Sinhala, often mixed with English. Write Sinhala speech in Sinhala Unicode script. Keep English words and phrases (names, brands, game terms) in Latin letters exactly as spoken. Never romanize Sinhala and never translate anything.");
  } else if (o.auto) {
    rule("First identify the language that is mainly spoken, then write the transcript in that language, in its normal native script. If it is Sinhala, write Sinhala in Sinhala Unicode script and keep English words and phrases (names, brands, game terms) in Latin letters exactly as spoken. Never romanize and never translate.");
  } else {
    rule("The speech is in " + o.sourceLanguage + ". Write the transcript in " + o.sourceLanguage + ", in its normal native script. Keep words from other languages as spoken in their usual spelling. Never romanize and never translate.");
  }
  rule("The audio may be gameplay, a stream or a group conversation with several people, sometimes talking at the same time, over game sounds and music. Ignore game sounds, music and in-game voice lines unless a person repeats them. Tell the voices apart and give each person a stable speaker id: \"S1\" for the first voice heard, \"S2\" for the next new voice, and so on. Keep the same id for the same voice through the whole clip.");
  rule("Write each person's words as their own segments. Never merge two people into one segment. Segments from different speakers may overlap in time when they talk over each other.");
  if (smart) {
    rule("Remove filler and hesitation sounds (um, ah, false starts, stutters) so the captions read cleanly, but never remove or change real content.");
    rule("Add natural punctuation based on sentence structure and intonation.");
  }
  rule("Split into SHORT segments, one clause or breath-group each (roughly 2-7 words). Shorter segments give finer timing. " + o.lineBreakRule + " Break at natural pauses, never mid-word" + (sinhala ? ", never inside a Sinhala conjunct cluster" : "") + ".");
  rule("For every segment, start_time is the moment that person starts saying its first word and end_time is when they finish its last word, in seconds with two decimals. Measure each segment against what you hear. Never space segments evenly and never assume a constant speaking pace.");
  if (o.spans && o.spans.length) {
    rule("A voice detector found speech only in these time ranges (seconds): " + o.spans.map(function (r) { return r.s.toFixed(2) + "-" + r.e.toFixed(2); }).join(", ") + ". Every segment must lie inside these ranges. Outside them there is no speech.");
  }
  if (o.turns && o.turns.length) {
    var ids = {};
    o.turns.forEach(function (r) { ids[r.spk] = true; });
    var nv = Object.keys(ids).length;
    rule("A speaker detector heard " + nv + " different voice" + (nv === 1 ? "" : "s") + " and found who speaks when (seconds, voice): " + o.turns.slice(0, 400).map(function (r) { return r.s.toFixed(2) + "-" + r.e.toFixed(2) + " " + r.spk; }).join(", ") + ". Use these voice ids as the speaker ids. Start a new segment wherever the voice changes, and give each segment the id of the voice speaking it. Where two ranges overlap, two people talk at once: write both people's words as separate overlapping segments.");
  }
  rule("Do not include silences, and never invent words you can't hear. If a word is unclear, write your best guess of what was said.");
  rule("Return ONLY valid JSON, no markdown fences, no commentary. \"language\" is the English name of the main spoken language:");
  return head + "\n\nRules:\n" + rules.join("\n") + "\n" +
    '{ "language": "Sinhala", "segments": [ { "start_time": 0.42, "end_time": 2.10, "speaker": "S1", "text": "..." } ] }';
}

var DEFAULT_TIMEOUT_MS = 90000;
var STREAM_SILENCE_MS = 20000;

function geminiKeyToHeader(p) {
  var key = "";
  p = String(p).replace(/([?&])key=([^&#]*)(&?)/, function (all, sep, k, amp) { key = decodeURIComponent(k); return amp ? sep : ""; });
  return { path: p, key: key };
}

function apiRequest(o, cb) {
  var done = false;
  function finish(err, status, body, headers) {
    if (done) return;
    done = true;
    cb(err, status, body, headers || {});
  }
  var headers = {};
  for (var h in (o.headers || {})) { if (o.headers.hasOwnProperty(h)) headers[h] = o.headers[h]; }
  if (o.body != null) headers["Content-Length"] = Buffer.byteLength(o.body);
  var kp = geminiKeyToHeader(o.path);
  if (kp.key) headers["x-goog-api-key"] = kp.key;
  var req = https.request({ hostname: GEMINI_HOST, port: 443, path: kp.path, method: o.method || "GET", headers: headers }, function (res) {
    var chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("end", function () { finish(null, res.statusCode, Buffer.concat(chunks).toString("utf8"), res.headers); });
    res.on("aborted", function () { finish(new Error("Connection closed early"), 0, ""); });
  });
  req.on("error", function (e) { finish(e, 0, ""); });
  req.setTimeout(o.timeoutMs || DEFAULT_TIMEOUT_MS, function () {
    var e = new Error("Request timed out");
    e.timedOut = true;
    finish(e, 0, "");
    req.destroy();
  });
  if (o.body != null) req.write(o.body);
  req.end();
}

function httpGet(path, onOk, onErr) {
  apiRequest({ method: "GET", path: path, timeoutMs: 30000 }, function (err, status, body) {
    if (err) { onErr(new Error("Network error: " + err.message)); return; }
    if (status >= 200 && status < 300) onOk(body);
    else onErr(new Error("HTTP " + status + ": " + body), status, body);
  });
}

function parseApiError(rawBody) {
  var info = { status: "", message: "", quotaIds: [], retryMs: 0 };
  try {
    var e = JSON.parse(rawBody).error || {};
    info.status = e.status || "";
    info.message = e.message || "";
    (e.details || []).forEach(function (d) {
      (d.violations || []).forEach(function (v) { if (v.quotaId) info.quotaIds.push(v.quotaId); });
      if (d.retryDelay) info.retryMs = Math.round(parseFloat(d.retryDelay) * 1000) || 0;
    });
  } catch (x) { info.message = String(rawBody || "").slice(0, 300); }
  return info;
}

var _modelCache = null;
var _lastApiError = null;

function diagnoseModels(apiKey, preference, onResult, onErr) {
  _modelCache = null;
  listModels(apiKey, function (models) {
    var cands = rankCandidates(models, preference || "flash");
    onResult({ all: models, candidates: cands });
  }, function (err, status, raw) {
    onErr(new Error("ListModels failed (HTTP " + (status || "?") + "): " + (raw || err.message)));
  });
}

function listModels(apiKey, onOk, onErr) {
  if (_modelCache) { onOk(_modelCache); return; }
  httpGet("/v1beta/models?key=" + apiKey + "&pageSize=200", function (body) {
    try {
      var data = JSON.parse(body);
      var models = (data.models || [])
        .filter(function (m) {
          return m.supportedGenerationMethods &&
                 m.supportedGenerationMethods.indexOf("generateContent") !== -1;
        })
        .map(function (m) { return String(m.name).replace(/^models\//, ""); });
      _modelCache = models;
      onOk(models);
    } catch (e) { onErr(new Error("Couldn't parse model list: " + e.message)); }
  }, onErr);
}

function isExcludedModelType(id) {
  if (!/^gemini-/i.test(id)) return true;
  return /image|imagen|tts|audio-native|native-audio|embedding|aqa|vision-|veo|learnlm|omni|antigravity|computer-use|robotics|transcribe|nano-banana|customtools|live/i.test(id);
}

var MODEL_PICKS = {
  flash: [
    "gemini-4-hydrogen", "gemini-3.8-flash", "gemini-3.7-flash",
    "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3-flash-preview",
    "gemini-flash-latest", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest"
  ],
  fast: [
    "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest",
    "gemini-3.8-flash", "gemini-4-hydrogen", "gemini-3.7-flash",
    "gemini-3.6-flash", "gemini-3.5-flash"
  ],
  pro: [
    "gemini-pro-latest", "gemini-3.1-pro-preview", "gemini-4-carbon",
    "gemini-4-argon", "gemini-4-neon", "gemini-4-hydrogen", "gemini-3.8-flash"
  ]
};

function normalizePreference(preference) {
  if (/fast/i.test(preference || "")) return "fast";
  if (/pro/i.test(preference || "")) return "pro";
  return "flash";
}

function scoreModel(id, preference) {
  var pref = normalizePreference(preference);
  var s = 0;
  var v = id.match(/^gemini-(\d+)(?:\.(\d+))?/);
  if (v) s += parseInt(v[1], 10) * 10 + (v[2] ? parseInt(v[2], 10) : 0);
  if (/flash/i.test(id)) s += 20;
  if (/lite/i.test(id)) s += (pref === "fast" ? 15 : -5);
  if (/pro/i.test(id)) s += (pref === "pro" ? 40 : -40);
  if (/preview|exp/i.test(id)) s -= 8;
  if (/-latest$/i.test(id)) s -= 10;
  if (/^gemini-[12]\./i.test(id)) s -= 30;
  return s;
}

function rankCandidates(models, preference) {
  var pref = normalizePreference(preference);
  var picks = MODEL_PICKS[pref];
  var usable = models.filter(function (id) { return !isExcludedModelType(id); });
  var listed = picks.filter(function (id) { return usable.indexOf(id) !== -1; });
  var bestListedScore = -Infinity;
  listed.forEach(function (id) { bestListedScore = Math.max(bestListedScore, scoreModel(id, pref)); });
  var others = usable
    .filter(function (id) { return picks.indexOf(id) === -1; })
    .map(function (id) { return { id: id, s: scoreModel(id, pref) }; })
    .sort(function (a, b) { return b.s - a.s; });
  var newer = others.filter(function (x) { return x.s > bestListedScore; }).map(function (x) { return x.id; });
  var rest = others.filter(function (x) { return x.s <= bestListedScore; }).map(function (x) { return x.id; });
  return listed.slice(0, 1).concat(newer, listed.slice(1), rest);
}

function applyExactModelOverride(cands, exactModel) {
  if (!exactModel) return cands;
  var rest = cands.filter(function (id) { return id !== exactModel; });
  return [exactModel].concat(rest);
}

function friendlyModelName(id) {
  var m = id.match(/^gemini-(\d+(?:\.\d+)?)-(flash|pro)(-lite)?(-preview)?/i);
  if (m) {
    var kind = m[2].charAt(0).toUpperCase() + m[2].slice(1);
    var lite = m[3] ? "-Lite" : "";
    var preview = m[4] ? " (Preview)" : "";
    return m[1] + " " + kind + lite + preview;
  }
  var named = id.match(/^gemini-(\d+(?:\.\d+)?)-([a-z]+)$/i);
  if (named) return named[1] + " " + named[2].charAt(0).toUpperCase() + named[2].slice(1);
  if (/-latest$/i.test(id)) {
    var kindMatch = id.match(/(flash|pro)/i);
    var kind2 = kindMatch ? (kindMatch[1].charAt(0).toUpperCase() + kindMatch[1].slice(1)) : "Model";
    return kind2 + (/lite/i.test(id) ? "-Lite" : "") + " (Latest)";
  }
  return id;
}

function buildFriendlyModelList(models, preference) {
  var ranked = rankCandidates(models, preference);
  var sawCheap = false;
  return ranked.map(function (id, i) {
    var tag = "";
    var problem = modelProblem(id);
    if (problem === "quota") tag = "no free quota";
    else if (problem === "busy" || problem === "timeout") tag = "busy now";
    else if (problem === "gone") tag = "unavailable";
    else if (i === 0) { tag = "recommended"; if (/lite/i.test(id)) sawCheap = true; }
    else if (/pro/i.test(id) || /^gemini-4-(argon|carbon|neon)$/i.test(id)) tag = "paid keys";
    else if (/lite/i.test(id) && !sawCheap) { tag = "fastest"; sawCheap = true; }
    return { id: id, label: friendlyModelName(id), tag: tag };
  });
}

var _modelHealth = {};
var _lastGoodModel = null;
var _noThinkingConfig = {};

var BUSY_COOLDOWN_MS = 90 * 1000;
var TIMEOUT_COOLDOWN_MS = 3 * 60 * 1000;
var MAX_COOLDOWN_MS = 6 * 60 * 60 * 1000;
var ALL_BUSY_RETRY_DELAY_MS = 4000;

function markModel(id, reason, ms) {
  _modelHealth[id] = { until: Date.now() + ms, reason: reason };
}

function modelProblem(id) {
  var h = _modelHealth[id];
  if (!h) return null;
  if (Date.now() > h.until) { delete _modelHealth[id]; return null; }
  return h.reason;
}

function orderByHealth(cands) {
  var healthy = [], shaky = [], dead = [];
  cands.forEach(function (id) {
    var p = modelProblem(id);
    if (!p) healthy.push(id);
    else if (p === "busy" || p === "timeout") shaky.push(id);
    else dead.push(id);
  });
  if (_lastGoodModel && healthy.indexOf(_lastGoodModel) > 0) {
    healthy.splice(healthy.indexOf(_lastGoodModel), 1);
    healthy.unshift(_lastGoodModel);
  }
  return healthy.concat(shaky, dead);
}

function thinkingConfigFor(model) {
  if (_noThinkingConfig[model]) return null;
  var v = model.match(/^gemini-(\d+)/);
  if ((v && parseInt(v[1], 10) >= 3) || /-latest$/i.test(model)) return { thinkingLevel: "low" };
  return null;
}

function buildRequestBody(contentsJson, generationConfig, model, allowThinking) {
  var gc = {};
  for (var k in (generationConfig || {})) { if (generationConfig.hasOwnProperty(k)) gc[k] = generationConfig[k]; }
  var thinking = allowThinking ? thinkingConfigFor(model) : null;
  if (thinking) gc.thinkingConfig = thinking;
  return { body: '{"contents":' + contentsJson + ',"generationConfig":' + JSON.stringify(gc) + "}", sentThinking: !!thinking };
}

function tinySilenceWavBase64() {
  var sampleRate = 8000, numSamples = 800;
  var dataLen = numSamples * 2;
  var buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + dataLen, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(dataLen, 40);
  return buf.toString("base64");
}

function testGeminiKey(apiKey, preference, onOk, onErr) {
  _modelCache = null;
  listModels(apiKey, function (models) {
    var cands = rankCandidates(models, preference || "flash");
    if (!cands.length) { onErr(new Error("Key works, but no usable models are available on this account.")); return; }
    var request = {
      contents: [{ role: "user", parts: [
        { text: "Reply with the single word: ok" },
        { inline_data: { mime_type: "audio/wav", data: tinySilenceWavBase64() } }
      ]}],
      timeoutMs: 30000
    };
    tryModelsInOrder(cands, apiKey, request,
      function (ok, usedModel) { onOk(usedModel, cands); },
      function (finalErr) { onErr(finalErr); });
  }, function (err, status) {
    if (status === 400 || status === 403) onErr(new Error("Key rejected (" + status + "). Check it's valid and the Generative Language API is enabled at aistudio.google.com."));
    else onErr(err);
  });
}

function tryModelsInOrder(cands, apiKey, request, onOk, onErr, onProgress) {
  onProgress = onProgress || function () {};
  var contentsJson = JSON.stringify(request.contents);
  var queue = orderByHealth(cands);
  if (request.pinned && queue.indexOf(request.pinned) > 0) {
    queue.splice(queue.indexOf(request.pinned), 1);
    queue.unshift(request.pinned);
  }
  var busyAgain = [];
  var secondPass = false;
  var waitedFor = {};
  var tried = [];

  function next() {
    if (!queue.length) {
      if (!secondPass && busyAgain.length) {
        secondPass = true;
        queue = busyAgain;
        busyAgain = [];
        onProgress("All free models are busy right now. Trying again in a few seconds…");
        setTimeout(next, ALL_BUSY_RETRY_DELAY_MS);
        return;
      }
      onErr(new Error("None of your available models accepted the request right now.\nTried: " + tried.slice(0, 8).join(", ") +
        (tried.length > 8 ? ", …" : "") +
        "\n\nLast API response:\n" + (_lastApiError || "(none)") +
        "\n\nFree keys: Google's servers are often busy for a few minutes. Wait a moment and try again."));
      return;
    }
    attempt(queue.shift(), true);
  }

  function attempt(model, allowThinking) {
    if (tried.indexOf(model) === -1) tried.push(model);
    onProgress("Working with " + friendlyModelName(model) + "…");
    var req = buildRequestBody(contentsJson, request.generationConfig, model, allowThinking);
    apiRequest({
      method: "POST",
      path: "/v1beta/models/" + model + ":streamGenerateContent?alt=sse&key=" + apiKey,
      headers: { "Content-Type": "application/json" },
      body: req.body,
      timeoutMs: request.timeoutMs || STREAM_SILENCE_MS
    }, function (err, status, rawBody) {
      if (!err && status >= 200 && status < 300) {
        var streamed = readSseStream(rawBody);
        if (streamed.error) {
          status = streamed.error.code || 503;
          rawBody = JSON.stringify({ error: streamed.error });
        } else if (!streamed.text) {
          _lastApiError = "Empty answer from " + model + (streamed.finishReason ? " (" + streamed.finishReason + ")" : "");
          next();
          return;
        } else if (request.validate && !request.validate(streamed.text)) {
          _lastApiError = "Unreadable answer from " + model + ": " + String(streamed.text).slice(0, 200);
          onProgress(friendlyModelName(model) + " gave an unreadable answer. Switching model…");
          next();
          return;
        } else {
          _lastGoodModel = model;
          delete _modelHealth[model];
          onOk(streamed.text, model);
          return;
        }
      }

      if (err) {
        if (err.timedOut) {
          _lastApiError = "No answer from " + model + " for " + Math.round((request.timeoutMs || STREAM_SILENCE_MS) / 1000) + " s";
          markModel(model, "timeout", TIMEOUT_COOLDOWN_MS);
          onProgress(friendlyModelName(model) + " is too slow right now. Switching model…");
          next();
          return;
        }
        onErr(new Error("Network error: " + err.message + "\nCheck your internet connection and try again."));
        return;
      }

      _lastApiError = "HTTP " + status + " on " + model + ": " + String(rawBody || "").slice(0, 600);
      var info = parseApiError(rawBody);

      if (status === 400 && req.sentThinking) {
        _noThinkingConfig[model] = true;
        attempt(model, false);
        return;
      }

      if (status === 404 || status === 400 || /not found|not supported|NOT_FOUND|only supports|no longer available/i.test(info.message)) {
        if (status === 404) markModel(model, "gone", MAX_COOLDOWN_MS);
        next();
        return;
      }

      if (status === 429) {
        var daily = info.quotaIds.some(function (q) { return /PerDay/i.test(q); });
        if (!daily && info.retryMs > 0 && info.retryMs <= 8000 && !waitedFor[model]) {
          waitedFor[model] = true;
          onProgress(friendlyModelName(model) + " rate limit. Waiting " + Math.ceil(info.retryMs / 1000) + " s…");
          setTimeout(function () { attempt(model, allowThinking); }, info.retryMs);
          return;
        }
        markModel(model, "quota", Math.min(Math.max(info.retryMs, 60000), MAX_COOLDOWN_MS));
        onProgress(friendlyModelName(model) + " has no free quota left. Trying the next model…");
        next();
        return;
      }

      if (status >= 500) {
        markModel(model, "busy", BUSY_COOLDOWN_MS);
        busyAgain.push(model);
        onProgress(friendlyModelName(model) + " is busy. Trying the next model…");
        next();
        return;
      }

      onErr(new Error("API error " + status + " on " + model + ":\n" + (info.message || String(rawBody || "")).slice(0, 400)));
    });
  }

  next();
}

var UPLOAD_SAMPLE_RATE = 16000;

var INLINE_AUDIO_MAX_BYTES = 10 * 1024 * 1024;

function compactWavForUpload(buf) {
  try {
    if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") return { data: buf, seconds: null };
    var off = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (off + 8 <= buf.length) {
      var id = buf.toString("ascii", off, off + 4), size = buf.readUInt32LE(off + 4);
      if (id === "fmt " && off + 24 <= buf.length) {
        fmt = { format: buf.readUInt16LE(off + 8), channels: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
        if (fmt.format === 0xFFFE && size >= 26 && off + 34 <= buf.length) fmt.format = buf.readUInt16LE(off + 32);
      } else if (id === "data") {
        dataOff = off + 8;
        dataLen = Math.min(size, buf.length - dataOff);
        break;
      }
      off += 8 + size + (size % 2);
    }
    if (!fmt || dataOff < 0 || !fmt.channels || !fmt.rate) return { data: buf, seconds: null };

    var bytesPer = fmt.bits / 8, frameBytes = bytesPer * fmt.channels;
    var frames = Math.floor(dataLen / frameBytes);
    var seconds = frames / fmt.rate;

    var read;
    if (fmt.format === 1 && fmt.bits === 16) read = function (p) { return buf.readInt16LE(p) / 32768; };
    else if (fmt.format === 1 && fmt.bits === 24) read = function (p) { return buf.readIntLE(p, 3) / 8388608; };
    else if (fmt.format === 1 && fmt.bits === 32) read = function (p) { return buf.readInt32LE(p) / 2147483648; };
    else if (fmt.format === 3 && fmt.bits === 32) read = function (p) { return buf.readFloatLE(p); };
    else return { data: buf, seconds: seconds };

    if (fmt.format === 1 && fmt.bits === 16 && fmt.channels === 1 && fmt.rate <= UPLOAD_SAMPLE_RATE) return { data: buf, seconds: seconds };

    var outRate = Math.min(UPLOAD_SAMPLE_RATE, fmt.rate);
    var ratio = fmt.rate / outRate;
    var outFrames = Math.floor(frames / ratio);
    var out = Buffer.alloc(44 + outFrames * 2);
    var pcm16 = fmt.format === 1 && fmt.bits === 16;
    for (var i = 0; i < outFrames; i++) {
      var a = Math.floor(i * ratio), b = Math.min(frames, Math.floor((i + 1) * ratio));
      if (b <= a) b = a + 1;
      var sum = 0, n = 0;
      for (var f = a; f < b; f++) {
        var p = dataOff + f * frameBytes;
        if (pcm16) {
          for (var c = 0; c < fmt.channels; c++, p += 2) { sum += ((buf[p] | (buf[p + 1] << 8)) << 16) >> 16; n++; }
        } else {
          for (var c2 = 0; c2 < fmt.channels; c2++) { sum += read(p + c2 * bytesPer); n++; }
        }
      }
      var s = n ? sum / n : 0;
      if (pcm16) s /= 32768;
      if (s > 1) s = 1; else if (s < -1) s = -1;
      out.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
    }
    var dataBytes = outFrames * 2;
    out.write("RIFF", 0); out.writeUInt32LE(36 + dataBytes, 4); out.write("WAVE", 8);
    out.write("fmt ", 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20);
    out.writeUInt16LE(1, 22); out.writeUInt32LE(outRate, 24);
    out.writeUInt32LE(outRate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
    out.write("data", 36); out.writeUInt32LE(dataBytes, 40);
    return { data: out, seconds: seconds };
  } catch (e) {
    return { data: buf, seconds: null };
  }
}

function uploadAudioFile(apiKey, data, mimeType, onOk, onErr) {
  apiRequest({
    method: "POST",
    path: "/upload/v1beta/files?key=" + apiKey,
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(data.length),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ file: { display_name: "subtitle-audio" } }),
    timeoutMs: 30000
  }, function (err, status, body, headers) {
    if (err) { onErr(new Error("Audio upload failed: " + err.message)); return; }
    var uploadUrl = headers["x-goog-upload-url"];
    if (status < 200 || status >= 300 || !uploadUrl) { onErr(new Error("Audio upload failed (HTTP " + status + "): " + String(body).slice(0, 300))); return; }
    var u = uploadUrl.match(/^https:\/\/[^\/]+(\/.*)$/);
    apiRequest({
      method: "POST",
      path: u ? u[1] : uploadUrl,
      headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize", "x-goog-api-key": apiKey },
      body: data,
      timeoutMs: 120000
    }, function (err2, status2, body2) {
      if (err2) { onErr(new Error("Audio upload failed: " + err2.message)); return; }
      var file;
      try { file = JSON.parse(body2).file; } catch (e) { file = null; }
      if (status2 < 200 || status2 >= 300 || !file || !file.uri) { onErr(new Error("Audio upload failed (HTTP " + status2 + "): " + String(body2).slice(0, 300))); return; }
      waitUntilActive(file, 0);
    });
  });

  function waitUntilActive(file, polls) {
    if (!file.state || file.state === "ACTIVE") { onOk({ uri: file.uri, name: file.name }); return; }
    if (file.state === "FAILED" || polls >= 30) { onErr(new Error("Google couldn't process the uploaded audio (state: " + file.state + ").")); return; }
    setTimeout(function () {
      httpGet("/v1beta/" + file.name + "?key=" + apiKey, function (b) {
        var f2; try { f2 = JSON.parse(b); } catch (e) { f2 = file; }
        waitUntilActive(f2, polls + 1);
      }, function () { waitUntilActive(file, polls + 1); });
    }, 2000);
  }
}

function deleteUploadedFile(apiKey, name) {
  if (!name) return;
  apiRequest({ method: "DELETE", path: "/v1beta/" + name + "?key=" + apiKey, timeoutMs: 15000 }, function () {});
}

function readSseStream(body) {
  var out = { text: "", finishReason: "", error: null };
  String(body || "").split(/\r?\n\r?\n/).forEach(function (ev) {
    var data = ev.split(/\r?\n/)
      .filter(function (l) { return l.indexOf("data:") === 0; })
      .map(function (l) { return l.slice(5).trim(); })
      .join("");
    if (!data) return;
    var j;
    try { j = JSON.parse(data); } catch (e) { return; }
    if (j.error) { out.error = j.error; return; }
    var c = j.candidates && j.candidates[0];
    if (!c) return;
    ((c.content && c.content.parts) || []).forEach(function (p) { if (p.text && !p.thought) out.text += p.text; });
    if (c.finishReason) out.finishReason = c.finishReason;
  });
  return out;
}

function parseModelJson(text) {
  try { return JSON.parse(text); }
  catch (e) { return JSON.parse(String(text).replace(/```json|```/g, "").trim()); }
}

function buildPiecePrompt(o) {
  var rules = [], n = 0;
  function rule(t) { rules.push((++n) + ". " + t); }
  var head = "You are transcribing ONE short piece (" + o.dur.toFixed(1) + " s) cut out of a longer video, for subtitles. Getting every word exactly right is the most important requirement.";
  if (o.sinhala && !o.auto) {
    rule("The speech is Sinhala, often mixed with English. Write Sinhala speech in Sinhala Unicode script. Keep English words and phrases (names, brands, game terms) in Latin letters exactly as spoken. Never romanize Sinhala and never translate anything.");
  } else if (o.auto) {
    rule("Write the transcript in the language that is spoken, in its normal native script. If it is Sinhala, write Sinhala in Sinhala Unicode script and keep English words and phrases (names, brands, game terms) in Latin letters exactly as spoken. Never romanize and never translate.");
  } else {
    rule("The speech is in " + o.sourceLanguage + ". Write it in " + o.sourceLanguage + ", in its normal native script. Keep words from other languages in their usual spelling. Never romanize and never translate.");
  }
  if (o.sinhala) rule("This is casual spoken Sinhala between friends, often while gaming: slang, short forms and swearing are normal. Write the words as they are actually pronounced, never replace them with formal or literary Sinhala, and never correct what people say.");
  if (o.voices.length === 1) {
    rule("Only one person speaks in this piece. Use the speaker id \"" + o.voices[0] + "\" for every segment.");
  } else {
    rule("These people speak in this piece (seconds from the start of THIS piece, voice id): " + o.turns.map(function (t) { return t.s.toFixed(2) + "-" + t.e.toFixed(2) + " " + t.spk; }).join(", ") + ". Use exactly these speaker ids. Give each segment the id of the person saying it. Where two ranges overlap, two people talk at once: write each person's words as their own overlapping segment.");
  }
  rule("Write every word that is said, in the order it is said. Do not skip short words, interjections, names or quiet speech, do not summarize and do not add words that are not said. Ignore game sounds, music and in-game voices.");
  if (o.smart) rule("Leave out only pure filler sounds (um, ah) and add natural punctuation. Keep all real words.");
  rule("Split into SHORT segments, one clause or breath-group each (roughly 2-7 words). " + o.lineBreakRule);
  rule("start_time and end_time are seconds from the start of THIS piece, with two decimals: when that person starts the first word and finishes the last word of the segment.");
  rule("If there is no human speech at all, return an empty segments list.");
  rule("Return ONLY valid JSON, no markdown fences, no commentary. \"language\" is the English name of the spoken language:");
  return head + "\n\nRules:\n" + rules.join("\n") + "\n" +
    '{ "language": "Sinhala", "segments": [ { "start_time": 0.30, "end_time": 1.85, "speaker": "' + o.voices[0] + '", "text": "..." } ] }';
}

function _wav16Slice(buf, s, e) {
  var rate = 16000, a = 44 + Math.max(0, Math.floor(s * rate)) * 2, b = Math.min(buf.length, 44 + Math.ceil(e * rate) * 2);
  var pcm = buf.slice(a, Math.max(a, b - ((b - a) % 2)));
  var h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

var PIECE_PARALLEL = 3;

function _pieceSec(v) {
  if (typeof v === "number") return v;
  var t = String(v == null ? "" : v).trim();
  if (/^\d+(\.\d+)?$/.test(t)) return +t;
  var m = /^(?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?)$/.exec(t);
  if (m) return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + parseFloat(m[3].replace(",", "."));
  return NaN;
}

function transcribePieces(opts, onDone, onError) {
  var apiKey = opts.apiKey, pieces = opts.pieces || [];
  var onProgress = opts.onProgress || function () {};
  var sourceLanguage = opts.sourceLanguage || "Sinhala";
  var isAuto = sourceLanguage === "auto", isSinhala = sourceLanguage === "Sinhala";
  var lineBreakRule = opts.lineMode === "words"
    ? ("Aim for about " + (opts.wordsPerLine || 5) + " words per segment.")
    : ("Keep each segment under " + (opts.maxCharsPerLine || 42) + " characters.");
  if (!apiKey) { onError(new Error("Missing Gemini API key.")); return; }
  if (!pieces.length) { onError(new Error("No speech pieces to transcribe.")); return; }
  var buf;
  try { buf = fs.readFileSync(opts.wav16); } catch (e) { onError(new Error("Could not read the audio: " + e.message)); return; }
  onProgress("Checking available models…");
  listModels(apiKey, function (models) {
    var cands = applyExactModelOverride(rankCandidates(models, opts.model || "flash"), opts.exactModel);
    if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }
    var results = new Array(pieces.length), used = {}, langs = {}, failed = 0, retried = 0, nextI = 0, active = 0, finished = 0, lastErr = null;
    function report() { onProgress("Transcribing piece " + Math.min(pieces.length, finished + 1) + " / " + pieces.length + "…"); }
    function launch() {
      while (active < PIECE_PARALLEL && nextI < pieces.length) { active++; one(nextI++, null); }
    }
    function settle() {
      active--; finished++;
      report();
      if (finished < pieces.length) { launch(); return; }
      if (failed > pieces.length / 2) { onError(lastErr || new Error("Most pieces failed to transcribe.")); return; }
      var segs = [];
      results.forEach(function (r) { if (r) segs = segs.concat(r); });
      segs.sort(function (a, b) { return a.start - b.start; });
      segs.forEach(function (x, i) { x.id = i; });
      var top = null;
      for (var m in used) if (used.hasOwnProperty(m) && (!top || used[m] > used[top])) top = m;
      var lang = isSinhala ? "Sinhala" : "";
      if (!lang) {
        var all = segs.map(function (x) { return x.text; }).join(" ");
        var si = (all.match(/[\u0D80-\u0DFF]/g) || []).length, letters = (all.match(/[\u0D80-\u0DFFA-Za-z]/g) || []).length;
        if (si && si >= letters * 0.5) lang = "Sinhala";
        else for (var l in langs) if (langs.hasOwnProperty(l) && (!lang || langs[l] > langs[lang])) lang = l;
      }
      onDone(segs, { language: lang || (isAuto ? "" : sourceLanguage), model: top, modelName: top ? friendlyModelName(top) : "", models: Object.keys(used).map(friendlyModelName), pieces: pieces.length, failed: failed, retried: retried });
    }
    function one(i, avoid) {
      var p = pieces[i];
      var rel = p.turns.map(function (t) { return { s: Math.max(0, t.s - p.s), e: Math.min(p.e - p.s, t.e - p.s), spk: t.spk }; });
      var prompt = buildPiecePrompt({ sinhala: isSinhala || isAuto, auto: isAuto, sourceLanguage: sourceLanguage, smart: !!opts.smart, dur: p.e - p.s, turns: rel, voices: p.voices, lineBreakRule: lineBreakRule });
      var audio = _wav16Slice(buf, p.s, p.e);
      var list = cands;
      if (avoid && cands.length > 1) list = cands.filter(function (c) { return c !== avoid; }).concat([avoid]);
      var request = {
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: "audio/wav", data: audio.toString("base64") } }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
        validate: function (t) { try { var x = parseModelJson(t); return Array.isArray(x) || !!(x && Array.isArray(x.segments)); } catch (e) { return false; } },
        timeoutMs: 60000,
        pinned: avoid ? null : (opts.exactModel || null)
      };
      tryModelsInOrder(list, apiKey, request, function (text, model) {
        var parsed; try { parsed = parseModelJson(text); } catch (e) { parsed = { segments: [] }; }
        var raw = Array.isArray(parsed) ? parsed : (parsed.segments || []);
        if (!raw.length && !avoid && cands.length > 1) { retried++; one(i, model); return; }
        used[model] = (used[model] || 0) + 1;
        var lg = String((parsed && parsed.language) || "").trim();
        if (lg) langs[lg] = (langs[lg] || 0) + 1;
        var dur = p.e - p.s, ts = raw.map(function (r) { return [_pieceSec(r.start_time), _pieceSec(r.end_time)]; });
        var big = ts.filter(function (t) { return t[0] > dur + 1; }).length;
        if (big && big >= ts.length / 2) {
          var abs = ts.every(function (t) { return !isFinite(t[0]) || (t[0] >= p.s - 1 && t[0] <= p.e + 1); });
          var ms = ts.every(function (t) { return !isFinite(t[0]) || t[0] / 1000 <= dur + 1; });
          ts = ts.map(function (t) { return abs ? [t[0] - p.s, t[1] - p.s] : ms ? [t[0] / 1000, t[1] / 1000] : [NaN, NaN]; });
        }
        var bad = ts.map(function (t) { return !isFinite(t[0]) || t[0] < -0.5 || t[0] > dur + 0.5; });
        var weights = raw.map(function (r) { return Math.max(1, String(r.sinhala_text || r.text || "").length); }), wsum = weights.reduce(function (x, y) { return x + y; }, 0), acc = 0;
        var even = raw.map(function (r, k) { var a0 = acc / wsum; acc += weights[k]; return [p.speechStart - p.s + a0 * (p.speechEnd - p.speechStart), p.speechStart - p.s + acc / wsum * (p.speechEnd - p.speechStart)]; });
        if (bad.filter(Boolean).length > raw.length / 2) bad = bad.map(function () { return true; });
        results[i] = raw.map(function (r, k) {
          var t = bad[k] ? even[k] : ts[k];
          var a = p.s + t[0], b = p.s + t[1];
          if (!isFinite(b) || b <= a) b = Math.min(p.e, a + Math.max(0.6, even[k][1] - even[k][0]));
          a = Math.max(p.s, Math.min(p.e - 0.1, a)); b = Math.max(a + 0.1, Math.min(p.e, b));
          var spk = String(r.speaker || "").trim();
          if (p.voices.indexOf(spk) < 0) spk = p.voices.length === 1 ? p.voices[0] : "";
          return { start: a, end: b, text: String(r.sinhala_text || r.text || "").trim(), speaker: spk, piece: i };
        }).filter(function (x) { return x.text; });
        settle();
      }, function (err) { failed++; lastErr = err; results[i] = null; settle(); }, function () {});
    }
    report();
    launch();
  }, onError);
}

function transcribeAudio(opts, onDone, onError) {
  var apiKey = opts.apiKey;
  var preference = opts.model || "flash";
  var audioFilePath = opts.audioFilePath;
  var mimeType = opts.mimeType || "audio/wav";
  var maxCharsPerLine = opts.maxCharsPerLine || 42;
  var lineMode = opts.lineMode === "words" ? "words" : "chars";
  var wordsPerLine = opts.wordsPerLine || 5;
  var smart = !!opts.smart;
  var onProgress = opts.onProgress || function () {};
  var onPhase = opts.onPhase || function () {};

  if (!apiKey) { onError(new Error("Missing Gemini API key.")); return; }

  var audio;
  try { audio = fs.readFileSync(audioFilePath); }
  catch (e) { onError(new Error("Could not read exported audio: " + e.message)); return; }

  var seconds = null;
  if (/wav/i.test(mimeType)) {
    var compact = compactWavForUpload(audio);
    audio = compact.data;
    seconds = compact.seconds;
  }
  var timeoutMs = Math.max(60000, Math.min(180000, 30000 + Math.round((seconds || 0) * 250)));

  var sourceLanguage = opts.sourceLanguage || "Sinhala";
  var isSinhala = sourceLanguage === "Sinhala";
  var isAuto = sourceLanguage === "auto";

  var lineBreakRule = (lineMode === "words")
    ? ("Aim for about " + wordsPerLine + " words per line (a little less or more is fine if it reads more naturally).")
    : ("Keep each line under " + maxCharsPerLine + (isSinhala ? " Sinhala" : "") + " characters.");


  onProgress("Checking available models…");
  listModels(apiKey, function (models) {
    var cands = applyExactModelOverride(rankCandidates(models, preference), opts.exactModel);
    if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }

    var prompt = buildTranscribePrompt({ sinhala: isSinhala || isAuto, auto: isAuto, smart: smart, sourceLanguage: sourceLanguage, lineBreakRule: lineBreakRule, spans: opts.speechSpans || null, turns: opts.speakerTurns || null });

    onPhase("uploading");
    if (audio.length > INLINE_AUDIO_MAX_BYTES) {
      onProgress("Uploading audio (" + (audio.length / 1048576).toFixed(1) + " MB)…");
      uploadAudioFile(apiKey, audio, mimeType, function (file) {
        run({ file_data: { mime_type: mimeType, file_uri: file.uri } }, file.name);
      }, onError);
    } else {
      run({ inline_data: { mime_type: mimeType, data: audio.toString("base64") } }, null);
    }

    function run(audioPart, uploadedName) {
      var request = {
        contents: [{ role: "user", parts: [{ text: prompt }, audioPart] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
        validate: function (t) {
          try { var p = parseModelJson(t), r = Array.isArray(p) ? p : p && p.segments; return !!(r && r.length); } catch (e) { return false; }
        },
        timeoutMs: timeoutMs,
        pinned: opts.exactModel || null
      };
      tryModelsInOrder(cands, apiKey, request,
        function (respText, usedModel) {
          deleteUploadedFile(apiKey, uploadedName);
          onProgress("Transcribed with " + friendlyModelName(usedModel));
          onPhase("parsing");
          try {
            var parsed = parseModelJson(respText);
            var rawSegs = Array.isArray(parsed) ? parsed : parsed.segments;
            if (!rawSegs || !rawSegs.length) {
              onError(new Error("Model " + usedModel + " returned no segments. The audio may be silent or too long. Try a shorter clip.")); return;
            }
            var segs = rawSegs.map(function (s, i) {
              return { id: i, start: Number(s.start_time), end: Number(s.end_time), text: String(s.sinhala_text || s.text || "").trim(), speaker: String(s.speaker || "").trim() };
            });
            var lang = isSinhala ? "Sinhala" : String((parsed && parsed.language) || "").trim();
            if (!lang && isAuto) {
              var all = segs.map(function (x) { return x.text; }).join(" ");
              var si = (all.match(/[\u0D80-\u0DFF]/g) || []).length, letters = (all.match(/[\u0D80-\u0DFFA-Za-z]/g) || []).length;
              if (si && si >= letters * 0.5) lang = "Sinhala";
            }
            onDone(segs, { language: lang || (isAuto ? "" : sourceLanguage), model: usedModel, modelName: friendlyModelName(usedModel), models: [friendlyModelName(usedModel)] });
          } catch (e) { onError(new Error("Failed to parse response from " + usedModel + ": " + e.message)); }
        },
        function (finalErr) { deleteUploadedFile(apiKey, uploadedName); onError(finalErr); },
        onProgress);
    }
  }, function (err) { onError(new Error("Couldn't list models: " + err.message)); });
}

var TRANSLATE_BATCH_SIZE = 60;
var TRANSLATE_BATCH_ATTEMPTS = 3;

function translateSegments(opts, onDone, onError) {
  var apiKey = opts.apiKey;
  var preference = opts.model || "flash";
  var segments = opts.segments || [];
  var onProgress = opts.onProgress || function () {};

  var fromLabel = opts.fromLanguage || (opts.direction === "en-si" ? "English" : "Sinhala");
  var toLabel = opts.toLanguage || (opts.direction === "en-si" ? "Sinhala" : "English");
  var toFull = toLabel + (opts.toCode ? " (language code: " + opts.toCode + ")" : "");

  if (!apiKey) { onError(new Error("Missing Gemini API key.")); return; }
  if (!segments.length) { onError(new Error("No segments to translate.")); return; }

  function buildInstructions(batch) {
    return "You are translating video subtitle segments from " + fromLabel + " to " + toFull + ".\n\n" +
      "Rules:\n" +
      "1. Translate naturally, preserving tone and meaning, not word-for-word. Keep names, brands and numbers correct.\n" +
      "2. Each input item has an \"i\" index. Return EXACTLY " + batch.length + " items, one per input item, each with the SAME \"i\" and its translation in \"t\". Never merge, split, add, or drop items.\n" +
      "3. Keep each translation close in length to a normal subtitle line; don't pad with extra commentary.\n" +
      "4. Write " + toLabel + " in its standard native script, never romanized/transliterated (unless that language is normally written in Latin letters).\n" +
      "5. If an input item is empty, return an empty string for it.\n" +
      "6. Return ONLY valid JSON, no markdown fences, no commentary:\n" +
      '{ "translations": [ { "i": 0, "t": "..." }, ... ] }\n\n' +
      "Input items:\n" +
      JSON.stringify(batch.map(function (s) { return { i: s.i, t: s.text }; }));
  }

  var items = segments.map(function (s, i) { return { i: i, text: s.text || "" }; });
  var batches = [];
  for (var b = 0; b < items.length; b += TRANSLATE_BATCH_SIZE) batches.push(items.slice(b, b + TRANSLATE_BATCH_SIZE));

  var results = new Array(segments.length);

  onProgress("Checking available models…");
  listModels(apiKey, function (models) {
    var cands = applyExactModelOverride(rankCandidates(models, preference), opts.exactModel);
    if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }

    function runBatch(bi, attempt) {
      if (bi >= batches.length) { onDone(results); return; }
      var batch = batches[bi];
      onProgress("Translating to " + toLabel + " (" + (bi + 1) + "/" + batches.length + ")…");

      var request = {
        contents: [{ role: "user", parts: [{ text: buildInstructions(batch) }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
        timeoutMs: STREAM_SILENCE_MS,
        pinned: opts.exactModel || null
      };

      function retryOrFail(msg) {
        if (attempt + 1 < TRANSLATE_BATCH_ATTEMPTS) { runBatch(bi, attempt + 1); }
        else { onError(new Error(msg)); }
      }

      tryModelsInOrder(cands, apiKey, request,
        function (respText, usedModel) {
          var translated;
          try {
            var parsed = parseModelJson(respText);
            translated = Array.isArray(parsed) ? parsed : parsed.translations;
          } catch (e) {
            retryOrFail("Failed to parse translation response from " + usedModel + ": " + e.message); return;
          }
          if (!Array.isArray(translated)) { retryOrFail("Model " + usedModel + " didn't return a translations array."); return; }

          var byIndex = {};
          translated.forEach(function (t) { if (t && t.i != null) byIndex[t.i] = String(t.t == null ? "" : t.t).trim(); });
          var missing = batch.filter(function (it) { return byIndex[it.i] === undefined; });
          if (missing.length) {
            retryOrFail("Translation was incomplete (" + missing.length + " of " + batch.length + " lines missing from " + usedModel + "). Try again.");
            return;
          }
          batch.forEach(function (it) { results[it.i] = byIndex[it.i]; });
          runBatch(bi + 1, 0);
        },
        function (finalErr) { onError(finalErr); },
        onProgress);
    }

    runBatch(0, 0);
  }, function (err) { onError(new Error("Couldn't list models: " + err.message)); });
}
