var _ttsFs = cep_node.require("fs");
var _ttsHttps = cep_node.require("https");
var HOST_TTS = "generativelanguage.googleapis.com";

var TTS_VOICES = [
  "Kore", "Puck", "Zephyr", "Charon", "Fenrir", "Aoede",
  "Leda", "Orus", "Callirrhoe", "Autonoe", "Enceladus", "Umbriel",
  "Sulafat", "Achird", "Algieba", "Vindemiatrix", "Gacrux", "Sadaltager"
];

function _ttsHttpPost(path, payload, onOk, onErr) {
  var kp = geminiKeyToHeader(path);
  var req = _ttsHttps.request({
    hostname: HOST_TTS, port: 443, path: kp.path, method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), "x-goog-api-key": kp.key }
  }, function (res) {
    var chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("end", function () {
      var body = Buffer.concat(chunks).toString("utf8");
      if (res.statusCode >= 200 && res.statusCode < 300) onOk(body);
      else onErr(new Error("HTTP " + res.statusCode + ": " + body.slice(0, 300)), res.statusCode, body);
    });
  });
  req.on("error", function (e) { onErr(new Error("Network error: " + e.message)); });
  req.setTimeout(60000, function () { req.destroy(new Error("TTS request timed out.")); });
  req.write(payload); req.end();
}

function _ttsListModels(apiKey, onOk, onErr) {
  var req = _ttsHttps.request({ hostname: HOST_TTS, port: 443, path: "/v1beta/models?pageSize=200", method: "GET", headers: { "x-goog-api-key": apiKey } },
    function (res) {
      var body = ""; res.on("data", function (c) { body += c; });
      res.on("end", function () {
        if (res.statusCode < 200 || res.statusCode >= 300) { onErr(new Error("HTTP " + res.statusCode)); return; }
        try {
          var data = JSON.parse(body);
          var models = (data.models || [])
            .filter(function (m) { return m.supportedGenerationMethods && m.supportedGenerationMethods.indexOf("generateContent") !== -1; })
            .map(function (m) { return String(m.name).replace(/^models\//, ""); })
            .filter(function (id) { return /tts/i.test(id); });
          onOk(models);
        } catch (e) { onErr(new Error("Couldn't parse model list: " + e.message)); }
      });
    });
  req.on("error", function (e) { onErr(new Error("Network error: " + e.message)); });
  req.end();
}

var _ttsBad = {};
function _ttsMarkBad(id, ms) { _ttsBad[id] = Date.now() + ms; }
function _ttsIsBad(id) { return !!_ttsBad[id] && _ttsBad[id] > Date.now(); }

function _rankTts(models) {
  function score(id) {
    var s = 0;
    if (/pro/i.test(id)) s += 30;
    else if (/flash/i.test(id)) s += 20;
    if (/lite|mini/i.test(id)) s -= 40;
    var versionMatch = id.match(/gemini-(\d+)\.(\d+)/);
    if (versionMatch) s += parseInt(versionMatch[1], 10) * 10 + parseInt(versionMatch[2], 10);
    if (/-latest$/i.test(id)) s += 5;
    if (/preview/i.test(id)) s -= 1;
    if (_ttsIsBad(id)) s -= 500;
    return s;
  }
  return models.slice().sort(function (a, b) { return score(b) - score(a); });
}

function _friendlyTtsName(id) {
  var m = id.match(/gemini-(\d+\.\d+)-(flash|pro)/i);
  if (m) {
    var kind = m[2].charAt(0).toUpperCase() + m[2].slice(1);
    var lite = /-lite/i.test(id) ? "-Lite" : "";
    var preview = /preview/i.test(id) ? " (Preview)" : "";
    return m[1] + " " + kind + lite + preview;
  }
  if (/-latest/i.test(id)) return "Latest";
  return id;
}

function buildFriendlyTtsList(models) {
  var ranked = _rankTts(models);
  return ranked.map(function (id, i) {
    var tag = i === 0 ? "recommended" : "";
    return { id: id, label: _friendlyTtsName(id), tag: tag };
  });
}

function _pcmToWav(pcmBuffer, sampleRate, channels) {
  sampleRate = sampleRate || 24000; channels = channels || 1;
  var bitsPerSample = 16;
  var byteRate = sampleRate * channels * (bitsPerSample / 8);
  var blockAlign = channels * (bitsPerSample / 8);
  var dataLen = pcmBuffer.length;
  var buf = Buffer.alloc(44 + dataLen);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + dataLen, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22); buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28); buf.writeUInt16LE(blockAlign, 32); buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36); buf.writeUInt32LE(dataLen, 40);
  pcmBuffer.copy(buf, 44);
  return buf;
}

function _hasMixedScript(text) {
  var hasSinhala = false, hasLatin = false;
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c >= 0x0D80 && c <= 0x0DFF) hasSinhala = true;
    else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) hasLatin = true;
    if (hasSinhala && hasLatin) return true;
  }
  return false;
}

function _containsSinhala(text) {
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c >= 0x0D80 && c <= 0x0DFF) return true;
  }
  return false;
}

function _buildTtsPrompt(text) {
  return text;
}

var TTS_TRANSIENT_RETRY_DELAYS_MS = [1500];

function _tryTtsModels(cands, apiKey, text, voice, idx, onOk, onErr, onProgress, triedModels, _retryCount, _noLang) {
  triedModels = triedModels || [];
  _retryCount = _retryCount || 0;
  if (idx >= cands.length) {
    onErr(new Error("None of the available TTS models accepted the request. Tried: " + triedModels.join(", ")));
    return;
  }
  var model = cands[idx];
  if (_retryCount === 0) triedModels.push(model);
  if (onProgress) onProgress("Generating speech with " + model + "…");

  var spokenPrompt = _buildTtsPrompt(text);
  var speechConfig = { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } };
  if (!_noLang && _containsSinhala(text)) speechConfig.languageCode = "si-LK";

  var payload = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: spokenPrompt }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: speechConfig }
  });

  _ttsHttpPost("/v1beta/models/" + model + ":generateContent?key=" + apiKey, payload,
    function (body) {
      try {
        var result = JSON.parse(body);
        var parts = (result.candidates && result.candidates[0] && result.candidates[0].content && result.candidates[0].content.parts) || [];
        var audioPart = null;
        for (var i = 0; i < parts.length; i++) { if (parts[i].inlineData && parts[i].inlineData.data) { audioPart = parts[i].inlineData; break; } }
        if (!audioPart) {
          _tryTtsModels(cands, apiKey, text, voice, idx + 1, onOk, onErr, onProgress, triedModels, 0, _noLang);
          return;
        }
        var pcm = Buffer.from(audioPart.data, "base64");
        var wav = _pcmToWav(pcm, 24000, 1);
        onOk(wav, model);
      } catch (e) { onErr(new Error("Failed to parse TTS response from " + model + ": " + e.message)); }
    },
    function (err, status, rawBody) {
      if (status === 400 && !_noLang && _containsSinhala(text) && /language|locale|si-LK/i.test(rawBody || "")) {
        _tryTtsModels(cands, apiKey, text, voice, idx, onOk, onErr, onProgress, triedModels, 0, true);
        return;
      }
      var notFound = status === 404 || (rawBody && /not found|NOT_FOUND/i.test(rawBody));
      var invalidArg = status === 400;
      if (notFound || invalidArg) {
        _ttsMarkBad(model, 30 * 60 * 1000);
        _tryTtsModels(cands, apiKey, text, voice, idx + 1, onOk, onErr, onProgress, triedModels, 0, _noLang);
        return;
      }

      if (status === 429 || (status && status >= 500)) {
        var quotaGone = status === 429 && /RESOURCE_EXHAUSTED|quota|limit: 0|per day|PerDay/i.test(rawBody || "");
        if (!quotaGone && _retryCount < TTS_TRANSIENT_RETRY_DELAYS_MS.length) {
          if (onProgress) onProgress(model + " is busy (HTTP " + status + "). Retrying…");
          setTimeout(function () {
            _tryTtsModels(cands, apiKey, text, voice, idx, onOk, onErr, onProgress, triedModels, _retryCount + 1, _noLang);
          }, TTS_TRANSIENT_RETRY_DELAYS_MS[_retryCount]);
        } else {
          _ttsMarkBad(model, quotaGone ? 10 * 60 * 1000 : 60 * 1000);
          if (onProgress) onProgress(model + " unavailable. Trying next model\u2026");
          _tryTtsModels(cands, apiKey, text, voice, idx + 1, onOk, onErr, onProgress, triedModels, 0, _noLang);
        }
        return;
      }

      onErr(new Error("TTS error " + (status || "?") + " on " + model + ": " + (rawBody || err.message).slice(0, 300)));
    });
}

function generateSpeech(opts, onDone, onError) {
  var apiKey = opts.apiKey;
  var text = String(opts.text || "").trim();
  var voice = opts.voice || "Kore";
  var outPath = opts.outPath;
  var onProgress = opts.onProgress || function () {};

  if (!apiKey) { onError(new Error("Missing Gemini API key.")); return; }
  if (!text) { onError(new Error("Enter some text to speak.")); return; }
  if (!outPath) { onError(new Error("No output path given.")); return; }

  onProgress("Finding a text-to-speech model…");
  _ttsListModels(apiKey, function (models) {
    if (!models.length) { onError(new Error("No TTS-capable model is available on this account.")); return; }
    var ranked = _rankTts(models);
    var cands = opts.exactModel
      ? [opts.exactModel].concat(ranked.filter(function (id) { return id !== opts.exactModel; }))
      : ranked;
    _tryTtsModels(cands, apiKey, text, voice, 0,
      function (wavBuffer, usedModel) {
        try {
          _ttsFs.writeFileSync(outPath, wavBuffer);
          onProgress("Speech generated with " + usedModel);
          onDone({ path: outPath, model: usedModel });
        } catch (e) { onError(new Error("Couldn't save audio file: " + e.message)); }
      },
      function (err) { onError(err); },
      onProgress);
  }, function (err) { onError(new Error("Couldn't list TTS models: " + err.message)); });
}
