var _elfs = cep_node.require("fs");
var _elpath = cep_node.require("path");
var _elos = cep_node.require("os");
var _elhttps = cep_node.require("https");
var _elcrypto = cep_node.require("crypto");

var ELEVEN_HOST = "api.elevenlabs.io";
var ELEVEN_MODELS = ["scribe_v3", "scribe_v2"];
var ELEVEN_KEY_FILE = "sinhala_elevenlabs_key.txt";

function _elKeyPath() {
  var cs = new CSInterface();
  return _elpath.join(cs.getSystemPath(SystemPath.USER_DATA), ELEVEN_KEY_FILE);
}
function elevenSaveKey(k) { try { _elfs.writeFileSync(_elKeyPath(), String(k || "").trim(), "utf8"); } catch (e) {} }
function elevenLoadKey() { try { return _elfs.readFileSync(_elKeyPath(), "utf8").trim(); } catch (e) { return ""; } }
function elevenRemoveKey() { try { _elfs.unlinkSync(_elKeyPath()); } catch (e) {} }

function _elErrorText(status, body) {
  var d = null;
  try { d = JSON.parse(body).detail; } catch (e) {}
  var code = d && (d.status || d.code) || "";
  var msg = d && (d.message || (typeof d === "string" ? d : "")) || "";
  if (status === 401 && /missing_permissions/.test(code + msg)) return "This ElevenLabs key isn't allowed to use Speech to Text. In ElevenLabs > API keys, edit the key and enable “Speech to Text”.";
  if (status === 401) return "ElevenLabs didn't accept the API key. Check it in Settings > ElevenLabs API key.";
  if (status === 402 || /quota|credits|payment/i.test(code + msg)) return "Your ElevenLabs account is out of credits for Speech to Text (" + (msg || "quota exceeded") + ").";
  if (status === 429) return "ElevenLabs is busy or your plan's limit was reached. Wait a minute and try again.";
  if (status === 413) return "The audio is too large for ElevenLabs. Transcribe a shorter range (In/Out).";
  return "ElevenLabs error " + status + (msg ? ": " + msg : "") + ".";
}

function _elRequest(method, pathName, key, headers, body, cb, onUpload) {
  var h = { "xi-api-key": key, "Accept": "application/json" };
  for (var k in headers) if (headers.hasOwnProperty(k)) h[k] = headers[k];
  var done = false;
  var finish = function (e, s, b) { if (done) return; done = true; cb(e, s, b); };
  var req = _elhttps.request({ host: ELEVEN_HOST, path: pathName, method: method, headers: h, timeout: 30 * 60 * 1000 }, function (res) {
    var chunks = [];
    res.on("data", function (c) { chunks.push(c); });
    res.on("end", function () { finish(null, res.statusCode, Buffer.concat(chunks).toString("utf8")); });
    res.on("error", function (e) { finish(e); });
  });
  req.on("timeout", function () { req.destroy(new Error("ElevenLabs didn't answer in time.")); });
  req.on("error", function (e) { finish(new Error("Couldn't reach ElevenLabs: " + e.message)); });
  if (!body) { req.end(); return; }
  if (Buffer.isBuffer(body)) { req.end(body); return; }
  var sent = 0, i = 0;
  (function next() {
    if (i >= body.parts.length) { req.end(); return; }
    var p = body.parts[i++];
    if (Buffer.isBuffer(p)) { sent += p.length; req.write(p); next(); return; }
    var rs = _elfs.createReadStream(p.file);
    rs.on("data", function (c) { sent += c.length; if (!req.write(c)) { rs.pause(); req.once("drain", function () { rs.resume(); }); } if (onUpload) onUpload(sent, body.length); });
    rs.on("end", next);
    rs.on("error", function (e) { req.destroy(); finish(e); });
  })();
}

function elevenTestKey(key, cb) {
  key = String(key || "").trim();
  if (!key) { cb(new Error("Paste an ElevenLabs API key first.")); return; }
  _elRequest("GET", "/v1/user", key, {}, null, function (err, status, body) {
    if (err) { cb(err); return; }
    if (status === 200) { cb(null, "ok"); return; }
    if (status === 401 && /missing_permissions/.test(body)) { cb(null, "restricted"); return; }
    cb(new Error(_elErrorText(status, body)));
  });
}

function _elBuildLines(words, lineMode, maxChars, wordsPerLine) {
  var lines = [], cur = [];
  var text = function (l) { return l.map(function (w) { return w.text; }).join(" "); };
  var flush = function () { if (cur.length) lines.push(cur); cur = []; };
  words.forEach(function (w, i) {
    if (cur.length) {
      var prev = cur[cur.length - 1];
      var tooLong = lineMode === "words" ? cur.length >= wordsPerLine : (text(cur) + " " + w.text).length > maxChars;
      if (w.start - prev.end >= 0.6 || tooLong) flush();
    }
    cur.push(w);
    if (/[.!?।]$/.test(w.text) && lineMode !== "words") flush();
  });
  flush();
  for (var k = lines.length - 1; k > 0; k--) {
    var l = lines[k], p = lines[k - 1];
    if (l.length === 1 && l[0].start - p[p.length - 1].end < 0.3 &&
        (lineMode === "words" ? p.length < wordsPerLine + 2 : (text(p) + " " + l[0].text).length <= maxChars + 14)) {
      lines[k - 1] = p.concat(l); lines.splice(k, 1);
    }
  }
  var out = [];
  lines.forEach(function (l, k) {
    var start = l[0].start, end = l[l.length - 1].end;
    var next = lines[k + 1];
    if (next && next[0].start - end < 0.5) end = next[0].start;
    else end = end + 0.25;
    if (end - start < 0.5) end = next ? Math.min(start + 0.5, next[0].start) : start + 0.5;
    out.push({ id: k + 1, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text: text(l) });
  });
  return out;
}

function elevenTranscribe(opts, onOk, onErr) {
  var key = String(opts.apiKey || "").trim();
  if (!key) { onErr(new Error("Add your ElevenLabs API key in Settings first.")); return; }
  var phase = function (p) { try { opts.onPhase && opts.onPhase(p); } catch (e) {} };
  var progress = function (m) { try { opts.onProgress && opts.onProgress(m); } catch (e) {} };

  var wav16 = _elpath.join(_elos.tmpdir(), "sinhala_el_" + Date.now() + ".wav");
  var cleanup = function () { try { _elfs.unlinkSync(wav16); } catch (e) {} };
  var upload = opts.audioFilePath;
  try {
    if (typeof _laConvertTo16k === "function") { _laConvertTo16k(opts.audioFilePath, wav16); upload = wav16; }
  } catch (e) { upload = opts.audioFilePath; }

  phase("uploading");
  var models = ELEVEN_MODELS.slice();
  (function tryModel() {
    var model = models.shift();
    var boundary = "----sinhalasubs" + _elcrypto.randomBytes(12).toString("hex");
    var field = function (name, value) {
      return Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n", "utf8");
    };
    var head = [field("model_id", model), field("timestamps_granularity", "word"), field("tag_audio_events", "false"), field("diarize", "false")];
    if (opts.languageCode) head.push(field("language_code", opts.languageCode));
    head.push(Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n", "utf8"));
    var tail = Buffer.from("\r\n--" + boundary + "--\r\n", "utf8");
    var size;
    try { size = _elfs.statSync(upload).size; } catch (e) { cleanup(); onErr(e); return; }
    var length = head.reduce(function (a, b) { return a + b.length; }, 0) + size + tail.length;
    var parts = head.concat([{ file: upload }, tail]);
    var lastPct = -1;

    _elRequest("POST", "/v1/speech-to-text", key, { "Content-Type": "multipart/form-data; boundary=" + boundary, "Content-Length": length },
      { parts: parts, length: length },
      function (err, status, body) {
        if (err) { cleanup(); onErr(err); return; }
        if (status !== 200) {
          if ((status === 400 || status === 422) && models.length && /model/i.test(body)) { tryModel(); return; }
          cleanup(); onErr(new Error(_elErrorText(status, body))); return;
        }
        cleanup();
        phase("parsing");
        var data;
        try { data = JSON.parse(body); } catch (e) { onErr(new Error("ElevenLabs sent a reply this panel couldn't read.")); return; }
        var words = (data.words || []).filter(function (w) {
          return w && w.type === "word" && String(w.text || "").trim() && isFinite(w.start) && isFinite(w.end);
        }).map(function (w) { return { text: String(w.text).trim(), start: +w.start, end: Math.max(+w.end, +w.start) }; });
        if (!words.length) { onErr(new Error("ElevenLabs didn't find any speech in this audio.")); return; }
        var segs = _elBuildLines(words, opts.lineMode === "words" ? "words" : "chars",
          Math.max(12, opts.maxCharsPerLine || 42), Math.max(1, opts.wordsPerLine || 5));
        onOk(segs, { language: _elLangName(data.language_code), engine: "elevenlabs" });
      },
      function (sent, total) {
        var pct = Math.floor(100 * sent / total);
        if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; progress(pct < 100 ? "Uploading to ElevenLabs… " + pct + "%" : "ElevenLabs is transcribing…"); }
      });
  })();
}

function _elLangName(code) {
  var map = { sin: "Sinhala", si: "Sinhala", eng: "English", en: "English", tam: "Tamil", ta: "Tamil", hin: "Hindi", hi: "Hindi" };
  return map[String(code || "").toLowerCase()] || code || "";
}
