(function () {
  "use strict";

  var _hcfs = cep_node.require("fs");
  var _hcpath = cep_node.require("path");

  var HC_COLORS = {
    white: "#FFFFFF",
    green: "#00C224",
    red: "#E51435",
    blue: "#0A84FF",
    yellow: "#F0C419"
  };
  var HC_COLOR_KEYS = ["white", "green", "red", "blue", "yellow"];

  var HC_FONTS = {
    georgia: {
      name: "Classic Serif (Georgia)",
      en: ["Georgia", "Times New Roman", "SS DM Serif Display", "SS Playfair Display", "serif"],
      si: ["SS Noto Serif Sinhala", "SS Abhaya Libre", "Noto Serif Sinhala", "Iskoola Pota", "Nirmala UI", "serif"],
      weight: 700
    },
    playfair: {
      name: "Editorial Serif (Playfair)",
      en: ["SS Playfair Display", "Playfair Display", "Georgia", "Times New Roman", "serif"],
      si: ["SS Abhaya Libre", "SS Noto Serif Sinhala", "Noto Serif Sinhala", "Iskoola Pota", "serif"],
      weight: 700
    },
    dmserif: {
      name: "Book Serif (DM Serif)",
      en: ["SS DM Serif Display", "DM Serif Display", "Georgia", "Times New Roman", "serif"],
      si: ["SS Noto Serif Sinhala", "SS Abhaya Libre", "Noto Serif Sinhala", "Iskoola Pota", "serif"],
      weight: 400
    }
  };

  var HC_WM_STACK = ["SS Montserrat", "Montserrat", "Segoe UI", "Arial Black", "Helvetica Neue", "sans-serif"];
  var HC_VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi|mpg|mpeg)$/i;
  var HC_SI = /[\u0D80-\u0DFF]/;

  var HC_NEG = /^(not|no|never|none|nothing|nobody|nowhere|neither|nor|don't|dont|doesn't|doesnt|didn't|didnt|can't|cant|cannot|won't|wont|wouldn't|shouldn't|couldn't|isn't|aren't|wasn't|weren't|ain't|without|wrong|stop|quit|fail|failed|broken|lost|නෑ|නැහැ|නැත|නැති|එපා|කවදාවත්|බෑ|බැහැ|වැරදියි)$/i;
  var HC_ASK = /(\?)$|^(how|why|what|what's|whats|who|where|when|which|wait|really|huh|ඇයි|කොහොමද|මොකද|කවුද|කොහෙද|කීයද|මොනවද|කවදද)$/i;
  var HC_TILT_FILLER = /^(u+h+|u+m+|h+m+|e+r+|මේ)$/i;
  var HC_SOFT_FILLER = /^(y'?know|well|like|actually|basically|honestly|literally|maybe|kinda|sorta|wait|ඉතින්|හරි|අනේ)$/i;
  var HC_POS = /^(easy|simple|real|true|truth|hope|love|life|happy|good|great|best|better|free|peace|win|winning|right|yes|yeah|magic|dream|dreams|time|mind|heart|soul|god|money|rich|power|change|everything|always|forever|ලේසියි|ඇත්ත|හොඳයි|හොඳම|සතුට|ආදරේ|ජීවිතේ|ලස්සනයි|දිනන්න|හීන|කාලය|හිත)$/i;
  var HC_FUNNY = /^(lol|lmao|haha+|hehe+|bro|bruh|dude|crazy|insane|weird|stupid|dumb|idiot|genius|obviously|apparently|literally|technically|imagine|magic|alien|aliens|monkey|banana|chicken|toilet|philosophy|විකාර|පිස්සු|පිස්සා|මෝඩ|මෝඩයා|බොරු|හිනා|හිහි+|හහ+|අම්මෝ|අයියෝ|බං|මචං|යකෝ|වඳුරා|කුකුළා|කෙසෙල්)$/i;
  var HC_STOP = /^(the|a|an|and|or|but|to|of|in|on|at|for|is|it|its|it's|this|that|these|those|with|as|be|are|was|were|been|being|i|you|we|he|she|they|my|your|our|his|her|their|so|if|do|does|did|can|just|me|him|us|them|i'm|im|you're|we're|he's|she's|they're|from|by|up|out|all|get|got|have|has|had|will|would|could|should|sometimes|then|than|too|very|into|about|over|after|before|මම|ඔයා|අපි|එයා|මේක|ඒක|සහ|හෝ|නමුත්|වගේ|එක්ක|කියලා|තමයි|එක|එකක්)$/i;

  var HC_LENGTHS = [0, -1, 15, 30];

  var _hcState = {
    frameOn: true,
    cardWidth: 90,
    cardAspect: 94,
    cardRadius: 14,
    watermark: "",
    wmOpacity: 65,
    additive: true,
    wordsPerGroup: 3,
    fontId: "georgia",
    textScale: 100,
    textLayers: false,
    brollOn: true,
    brollDir: "",
    brollLead: 0.3,
    brollFiles: [],
    length: 0,
    outroOn: true,
    shorts: {},
    selLine: 0,
    selWord: -1,
    playing: false,
    playTimer: null,
    playStep: 0,
    bgImage: null,
    busy: false,
    cancel: false
  };

  function hcLoadPrefs() {
    try {
      var p = loadUiPrefs();
      if (p.hc && typeof p.hc === "object") {
        var h = p.hc;
        if (typeof h.frameOn === "boolean") _hcState.frameOn = h.frameOn;
        if (typeof h.cardWidth === "number") _hcState.cardWidth = h.cardWidth;
        if (typeof h.cardAspect === "number") _hcState.cardAspect = h.cardAspect;
        if (typeof h.cardRadius === "number") _hcState.cardRadius = h.cardRadius;
        if (typeof h.watermark === "string") _hcState.watermark = h.watermark;
        if (typeof h.wmOpacity === "number") _hcState.wmOpacity = h.wmOpacity;
        if (typeof h.additive === "boolean") _hcState.additive = h.additive;
        if (typeof h.wordsPerGroup === "number") _hcState.wordsPerGroup = h.wordsPerGroup;
        if (h.fontId && HC_FONTS[h.fontId]) _hcState.fontId = h.fontId;
        if (typeof h.textScale === "number") _hcState.textScale = h.textScale;
        if (typeof h.textLayers === "boolean") _hcState.textLayers = h.textLayers;
        if (typeof h.brollOn === "boolean") _hcState.brollOn = h.brollOn;
        if (typeof h.brollDir === "string") _hcState.brollDir = h.brollDir;
        if (typeof h.brollLead === "number") _hcState.brollLead = h.brollLead;
        if (HC_LENGTHS.indexOf(h.length) >= 0 && HOST.isResolve) _hcState.length = h.length && h.cut !== 2 ? -1 : h.length;
        if (typeof h.outroOn === "boolean") _hcState.outroOn = h.outroOn;
        if (h.shorts && typeof h.shorts === "object") _hcState.shorts = h.shorts;
      }
    } catch (e) {}
  }

  function hcSavePrefs() {
    try {
      saveUiPrefs({
        hc: {
          frameOn: _hcState.frameOn,
          cardWidth: _hcState.cardWidth,
          cardAspect: _hcState.cardAspect,
          cardRadius: _hcState.cardRadius,
          watermark: _hcState.watermark,
          wmOpacity: _hcState.wmOpacity,
          additive: _hcState.additive,
          wordsPerGroup: _hcState.wordsPerGroup,
          fontId: _hcState.fontId,
          textScale: _hcState.textScale,
          textLayers: _hcState.textLayers,
          brollOn: _hcState.brollOn,
          brollDir: _hcState.brollDir,
          brollLead: _hcState.brollLead,
          length: _hcState.length,
          outroOn: _hcState.outroOn,
          cut: 2,
          shorts: _hcState.shorts
        }
      });
    } catch (e) {}
  }

  function hcWordsOf(seg) {
    var txt = String(seg && (seg.uniText != null ? seg.uniText : seg.text) || "");
    return txt.split(/\s+/).filter(Boolean);
  }

  function hcCleanWord(w) {
    return String(w || "").toLowerCase().replace(/[‘’]/g, "'").replace(/^[\s"'“”‘’(\[]+|[\s"'“”‘’)\].,!?;:…]+$/g, "");
  }

  function hcEnsureMeta(seg) {
    if (!seg) return null;
    var words = hcWordsOf(seg);
    if (!seg.hc || typeof seg.hc !== "object") {
      seg.hc = { by: "", mode: "normal", broll: false, words: [] };
    }
    if (!seg.hc.mode || ["normal", "black", "arc"].indexOf(seg.hc.mode) < 0) seg.hc.mode = "normal";
    seg.hc.broll = !!seg.hc.broll;
    if (!Array.isArray(seg.hc.words)) seg.hc.words = [];
    while (seg.hc.words.length < words.length) {
      seg.hc.words.push({ color: "white", big: false, italic: false, underline: false, tilt: false });
    }
    if (seg.hc.words.length > words.length) seg.hc.words = seg.hc.words.slice(0, words.length);
    return seg.hc;
  }

  function hcGroupSize(count, mode, perGroup) {
    if (mode === "black" || mode === "arc") return Math.max(1, count);
    var maxPer = Math.max(1, Math.min(8, perGroup || 3));
    return Math.max(1, Math.ceil(count / Math.max(1, Math.ceil(count / maxPer))));
  }

  function hcCloneMeta(hc) {
    if (!hc || typeof hc !== "object") return null;
    return {
      by: hc.by || "",
      mode: hc.mode || "normal",
      broll: !!hc.broll,
      cut: !!hc.cut,
      zoom: !!hc.zoom,
      words: Array.isArray(hc.words) ? hc.words.map(function (w) {
        return {
          color: HC_COLORS[w && w.color] ? w.color : "white",
          big: !!(w && w.big),
          italic: !!(w && w.italic),
          underline: !!(w && w.underline),
          tilt: !!(w && w.tilt)
        };
      }) : []
    };
  }

  function hcDirectOffline(segs) {
    var lastBlack = -99, lastBroll = -99;
    var totalDur = segs.length ? Math.max(1, segs[segs.length - 1].end - segs[0].start) : 1;
    var picks = [];
    segs.forEach(function (seg, idx) {
      var words = hcWordsOf(seg);
      if (!words.length) return;
      var wStyles = words.map(function () {
        return { color: "white", big: false, italic: false, underline: false, tilt: false };
      });
      var hasNum = false, hasAsk = false, hesitations = 0, hasNeg = false, hasPos = false;
      var colored = 0;

      words.forEach(function (raw, wi) {
        var clean = hcCleanWord(raw);
        var st = wStyles[wi];
        if (/\d/.test(raw) || /^[+\-×÷=]$/.test(raw)) {
          st.color = "green";
          if (/^\d+([.,]\d+)?%?$/.test(clean)) st.big = true;
          hasNum = true; colored++;
          return;
        }
        if (HC_NEG.test(clean)) {
          st.color = "red"; st.italic = true; st.underline = true;
          hasNeg = true; colored++;
          return;
        }
        if (HC_ASK.test(raw) || HC_ASK.test(clean)) {
          st.color = "blue";
          hasAsk = true; colored++;
          return;
        }
        if (HC_TILT_FILLER.test(clean)) {
          st.tilt = true;
          st.color = "white";
          hesitations++;
          return;
        }
        if (HC_SOFT_FILLER.test(clean)) {
          st.color = "yellow";
          hesitations++; colored++;
          return;
        }
        if (HC_POS.test(clean)) {
          st.color = "green";
          hasPos = true; colored++;
        }
      });

      for (var k = 0; k < words.length; k++) {
        if (/^[+\-×÷=]$/.test(words[k]) && k > 0 && k + 1 < words.length && /\d/.test(words[k - 1]) && /\d/.test(words[k + 1])) {
          wStyles[k - 1].big = false; wStyles[k].color = "green"; wStyles[k + 1].big = false;
        }
      }

      if (!colored && words.length >= 2) {
        var best = -1, bestLen = 0;
        words.forEach(function (raw, wi) {
          var c = hcCleanWord(raw);
          if (c.length > bestLen && !HC_STOP.test(c)) { bestLen = c.length; best = wi; }
        });
        if (best >= 0) {
          wStyles[best].color = (idx % 2 === 0) ? "yellow" : "green";
          if (words.length <= 4 && best === words.length - 1 && bestLen >= 5) wStyles[best].big = false;
        }
      }

      var mode = "normal";
      var broll = false;
      var rel = (seg.start - segs[0].start) / totalDur;
      var t = seg.start;
      var isBlackCandidate = hesitations >= 2 || (hesitations >= 1 && hasAsk) || (hesitations >= 1 && !hasNeg && !hasPos && !hasNum);

      if (idx > 0 && idx < segs.length - 1 && rel >= 0.25 && isBlackCandidate && words.length <= 6 && (t - lastBlack) >= 8) {
        mode = "black";
        lastBlack = t;
        if (words.length >= 2) {
          if (wStyles[0].color === "white") wStyles[0].color = "blue";
          if (wStyles[1].color === "white") wStyles[1].color = "yellow";
          if (words.length >= 3 && wStyles[words.length - 1].color === "white") wStyles[words.length - 1].tilt = true;
        }
      } else if (words.length <= 2 && words.join(" ").length >= 5 && words.join(" ").length <= 18 && idx > 0 && !hasNum) {
        mode = "arc";
        wStyles.forEach(function (ws) { ws.color = "yellow"; ws.big = false; ws.tilt = false; });
        if ((t - lastBroll) >= 1.8) { broll = true; lastBroll = t; }
      } else if (rel >= 0.35 && idx < segs.length - 1 && (hasNum || hasPos) && (t - lastBroll) >= 1.8) {
        broll = true;
        lastBroll = t;
      }

      picks.push({ i: idx, mode: mode, broll: broll, words: wStyles });
    });

    if (segs.length >= 4 && !picks.some(function (p) { return p.mode === "black"; })) {
      var mid = Math.floor(segs.length * 0.45);
      var pm = picks.filter(function (p) { return p.i === mid; })[0];
      if (pm && pm.words.length <= 6) {
        pm.mode = "black"; pm.broll = false;
        if (pm.words[0] && pm.words[0].color === "white") pm.words[0].color = "blue";
        if (pm.words[1] && pm.words[1].color === "white") pm.words[1].color = "yellow";
        if (pm.words.length >= 3) pm.words[pm.words.length - 1].tilt = true;
      }
    }
    if (segs.length >= 4 && !picks.some(function (p) { return p.broll; })) {
      var bIdx = Math.min(segs.length - 1, Math.floor(segs.length * 0.68));
      var pb = picks.filter(function (p) { return p.i === bIdx; })[0];
      if (pb && pb.mode !== "black") pb.broll = true;
    }

    return picks;
  }

  function hcDirectGemini(apiKey, model, segs, onDone, onError) {
    var payload = segs.map(function (s, i) {
      return { i: i, t: Math.round(s.start * 10) / 10, words: hcWordsOf(s) };
    });
    var prompt =
      "You are directing a viral #hopecore / #hopelesscore vertical short video (classic serif typography over a rounded-rectangle video card, with black-screen comedic/dramatic beats and aesthetic nature B-roll cutaways).\n\n" +
      "For each transcript line below, assign:\n" +
      "- mode: \"normal\" (default centered serif in card), \"black\" (1-2 dramatic/hesitation/comedic pause lines per 20s where the screen cuts to pure black and words scatter asymmetrically), or \"arc\" (a short 1-2 word profound/ironic single-beat phrase arched upward in golden yellow, e.g. 'Philosophy').\n" +
      "- broll: true on 1-3 emotional, ironic, or profound lines (especially 'arc' lines or climax lines, never when mode='black') where an aesthetic sunset/nature B-roll clip should cut in under the rounded frame.\n" +
      "- words: array matching the EXACT word count of that line (do NOT add, remove, or translate words). Each entry: { \"color\": \"white\"|\"green\"|\"red\"|\"blue\"|\"yellow\", \"big\": bool, \"italic\": bool, \"underline\": bool, \"tilt\": bool }.\n\n" +
      "Color & typography conventions:\n" +
      "- Most words stay \"white\". Only emphasize key words (1-2 per line) so contrast pops.\n" +
      "- \"green\": numbers, answers, punchlines, positive concepts (set big:true on standout punchline numbers or single punch words).\n" +
      "- \"red\": negations/contradictions (not, never, no, නෑ, එපා), pair with italic:true and underline:true.\n" +
      "- \"blue\": questions or confusion (How?.., Why?, ඇයි?).\n" +
      "- \"yellow\": dramatic/profound words, 'arc' lines, or secondary accents (Y'know, Philosophy).\n" +
      "- tilt:true on hesitation/filler words (uhh.., umm..) or playful beat words.\n\n" +
      "Return ONLY JSON: { \"lines\": [ { \"i\": 0, \"mode\": \"normal\", \"broll\": false, \"words\": [ { \"color\": \"white\", \"big\": false, \"italic\": false, \"underline\": false, \"tilt\": false } ] } ] }\n\n" +
      "Lines:\n" + JSON.stringify(payload);

    listModels(apiKey, function (models) {
      var cands = rankCandidates(models, model || "flash");
      if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }
      tryModelsInOrder(cands, apiKey, {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.35, responseMimeType: "application/json" },
        timeoutMs: 60000
      }, function (text) {
        var parsed;
        try { parsed = parseModelJson(text); } catch (e) { onError(new Error("Gemini's answer couldn't be read.")); return; }
        var arr = Array.isArray(parsed) ? parsed : (parsed && parsed.lines);
        if (!Array.isArray(arr)) { onError(new Error("Gemini returned an unexpected format.")); return; }
        onDone(arr);
      }, onError, function () {});
    }, onError);
  }

  function hcApplyDirectives(segs, picks, by, forceAll) {
    var map = {};
    (picks || []).forEach(function (p) { if (p && typeof p.i === "number") map[p.i] = p; });
    var count = 0, planned = segs.some(function (s) { return s.hc && s.hc.cut; });
    segs.forEach(function (seg, idx) {
      if (!forceAll && seg.hc && seg.hc.by === "user") return;
      var words = hcWordsOf(seg);
      var p = map[idx], cut = !!(seg.hc && seg.hc.cut), zoom = !!(seg.hc && seg.hc.zoom);
      if (!p) {
        seg.hc = {
          by: by,
          cut: cut,
          zoom: zoom,
          mode: "normal",
          broll: false,
          words: words.map(function () { return { color: "white", big: false, italic: false, underline: false, tilt: false }; })
        };
        return;
      }
      var mode = (p.mode === "black" || p.mode === "arc") ? p.mode : "normal";
      var broll = mode !== "black" && (planned ? !!(seg.hc && seg.hc.broll) : !!p.broll);
      var srcW = Array.isArray(p.words) ? p.words : [];
      var normW = words.map(function (raw, wi) {
        var w = srcW[wi] || {};
        var col = HC_COLORS[w.color] ? w.color : "white";
        return {
          color: col,
          big: !!w.big,
          italic: !!w.italic,
          underline: !!w.underline,
          tilt: !!w.tilt
        };
      });
      seg.hc = { by: by, mode: mode, broll: broll, cut: cut, zoom: zoom, words: normW };
      count++;
    });
    return count;
  }

  function hcCardRect(W, H, opts) {
    var wf = Math.max(0.65, Math.min(0.98, (opts.cardWidth != null ? opts.cardWidth : _hcState.cardWidth) / 100));
    var af = Math.max(0.55, Math.min(1.45, (opts.cardAspect != null ? opts.cardAspect : _hcState.cardAspect) / 100));
    var rf = Math.max(0, Math.min(0.32, (opts.cardRadius != null ? opts.cardRadius : _hcState.cardRadius) / 100));
    var cw = W * wf;
    var ch = Math.min(H * 0.86, cw * af);
    if (W > H) {
      ch = H * 0.86;
      cw = Math.min(W * wf, ch / af);
    }
    var x = (W - cw) / 2;
    var y = (H - ch) / 2;
    var r = Math.min(cw, ch) * rf;
    return { x: x, y: y, w: cw, h: ch, r: r };
  }

  function hcRoundRectPath(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function hcQuoteStack(stack) {
    return stack.map(function (f) { return /\s/.test(f) ? '"' + f + '"' : f; }).join(", ");
  }

  function hcFontSpec(word, sizePx, italic, opts) {
    var fdef = HC_FONTS[(opts && opts.fontId) || _hcState.fontId] || HC_FONTS.georgia;
    var isSi = HC_SI.test(word);
    var stack = isSi ? fdef.si : fdef.en;
    var weight = isSi ? 700 : fdef.weight;
    var scale = isSi && stack[0] === "SS Abhaya Libre" ? 1.18 : (isSi ? 0.96 : 1);
    var sz = Math.max(12, Math.round(sizePx * scale)), font = null;
    if (opts && opts.families) {
      font = tlFont(stack, weight, italic, isSi, opts.families);
      stack = [font.family].concat(stack);
    }
    return {
      font: font,
      css: (italic ? "italic " : "") + weight + " " + sz + "px " + hcQuoteStack(stack),
      size: sz,
      isSi: isSi
    };
  }

  function hcDrawFrameMatte(ctx, W, H, opts) {
    var rect = hcCardRect(W, H, opts);
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "destination-out";
    hcRoundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.r);
    ctx.fill();
    ctx.restore();

    var wm = String(opts.watermark != null ? opts.watermark : _hcState.watermark || "").trim();
    if (wm) {
      var opa = Math.max(0.1, Math.min(1, (opts.wmOpacity != null ? opts.wmOpacity : _hcState.wmOpacity) / 100));
      var wfs = Math.round(rect.w * 0.088);
      ctx.save();
      ctx.font = "800 " + wfs + "px " + hcQuoteStack(HC_WM_STACK);
      ctx.fillStyle = "rgba(255,255,255," + opa.toFixed(3) + ")";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(wm, rect.x + rect.w / 2, rect.y + rect.h - rect.h * 0.022);
      ctx.restore();
    }
    return rect;
  }

  function hcDrawStyledWord(ctx, text, x, cy, fs, style, opts, tag) {
    var f = hcFontSpec(text, fs, !!(style && style.italic), opts);
    var col = HC_COLORS[style && style.color] || HC_COLORS.white;
    ctx.save();
    ctx.font = f.css;
    var w = ctx.measureText(text).width;
    if (opts.collect) {
      ctx.restore();
      opts.collect.push({ text: text, x: x, w: w, cy: cy, size: f.size, font: f.font, style: style || {}, first: tag.first, last: tag.last, line: tag.line });
      return w;
    }
    var cx = x + w / 2;
    if (style && style.tilt) {
      ctx.translate(cx, cy);
      ctx.rotate(-17 * Math.PI / 180);
      ctx.translate(-cx, -cy);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    ctx.shadowColor = "rgba(0,0,0,0.94)";
    ctx.shadowBlur = Math.max(2, f.size * 0.14);
    ctx.shadowOffsetX = f.size * 0.028;
    ctx.shadowOffsetY = f.size * 0.055;

    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.strokeStyle = "rgba(0,0,0,0.88)";
    ctx.lineWidth = Math.max(1.5, f.size * 0.052);
    ctx.strokeText(text, x, cy);

    ctx.shadowColor = "transparent";
    ctx.fillStyle = col;
    ctx.fillText(text, x, cy);

    if (style && style.underline) {
      var uh = Math.max(3, f.size * 0.085);
      var uy = cy + f.size * 0.44;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = f.size * 0.1;
      ctx.shadowOffsetY = f.size * 0.04;
      ctx.fillStyle = col;
      ctx.fillRect(x, uy, w, uh);
      ctx.restore();
    }
    ctx.restore();
    return w;
  }

  function hcDrawArchedText(ctx, W, H, rect, words, wStyles, shownCount, opts) {
    var text = words.join(" ");
    if (!text) return;
    var scaleMul = ((opts.textScale != null ? opts.textScale : _hcState.textScale) || 100) / 100;
    var baseFs = rect.w * 0.125 * scaleMul;
    var mainStyle = wStyles[0] || { color: "yellow" };
    var col = HC_COLORS[mainStyle.color] || HC_COLORS.yellow;
    var isSi = HC_SI.test(text);
    var f = hcFontSpec(text, baseFs, !!mainStyle.italic, opts);

    ctx.save();
    ctx.font = f.css;
    var maxArcW = rect.w * 0.84;
    var totalW = ctx.measureText(text).width;
    if (totalW > maxArcW) {
      baseFs *= maxArcW / totalW;
      f = hcFontSpec(text, baseFs, !!mainStyle.italic, opts);
      ctx.font = f.css;
      totalW = ctx.measureText(text).width;
    }

    var cx = rect.x + rect.w / 2;
    var topY = rect.y + rect.h * 0.27;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    var pieces = isSi ? words.slice() : Array.from(text);
    var wordAt = 0;
    var owner = pieces.map(function (ch, i) {
      if (isSi) return i;
      if (ch === " ") wordAt++;
      return wordAt;
    });
    var gapW = isSi ? ctx.measureText(" ").width : 0;
    var widths = pieces.map(function (ch) { return ctx.measureText(ch).width; });
    var sumW = widths.reduce(function (a, b) { return a + b; }, 0) + (isSi ? gapW * Math.max(0, pieces.length - 1) : 0);
    var radius = Math.max(rect.w * 0.85, sumW * 1.18);
    if (opts.collect) {
      opts.collect.push({ text: text, arc: { cx: cx, top: topY, radius: radius }, size: f.size, font: f.font, style: mainStyle, first: 0, last: words.length - 1, line: 0 });
      ctx.restore();
      return;
    }
    var totalAngle = Math.min(Math.PI * 0.52, sumW / radius);
    var startAngle = -totalAngle / 2;
    var acc = 0;

    pieces.forEach(function (ch, idx) {
      var cw = widths[idx];
      var mid = acc + cw / 2;
      var frac = sumW > 0 ? mid / sumW : 0.5;
      acc += cw + (isSi ? gapW : 0);
      if (owner[idx] >= shownCount) return;
      var ang = startAngle + frac * totalAngle;
      var px = cx + Math.sin(ang) * radius;
      var py = topY + (radius - Math.cos(ang) * radius);

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      ctx.shadowColor = "rgba(0,0,0,0.95)";
      ctx.shadowBlur = f.size * 0.14;
      ctx.shadowOffsetX = f.size * 0.025;
      ctx.shadowOffsetY = f.size * 0.05;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(0,0,0,0.92)";
      ctx.lineWidth = Math.max(2, f.size * 0.065);
      ctx.strokeText(ch, 0, 0);
      ctx.shadowColor = "transparent";
      ctx.fillStyle = col;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }

  function hcDrawBlackBeat(ctx, W, H, words, wStyles, shownCount, opts) {
    ctx.save();
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);

    var scaleMul = ((opts.textScale != null ? opts.textScale : _hcState.textScale) || 100) / 100;
    var baseFs = Math.min(W, H) * 0.118 * scaleMul;

    var groups = [];
    if (words.length <= 4) {
      words.forEach(function (w, i) { groups.push({ text: w, style: wStyles[i] || {}, endIdx: i }); });
    } else {
      var per = Math.ceil(words.length / 3);
      for (var i = 0; i < words.length; i += per) {
        var slice = words.slice(i, i + per);
        groups.push({ text: slice.join(" "), style: wStyles[i] || {}, endIdx: Math.min(words.length - 1, i + per - 1) });
      }
    }

    var anchors = [
      { fx: 0.30, fy: 0.38 },
      { fx: 0.70, fy: 0.50 },
      { fx: 0.64, fy: 0.63 },
      { fx: 0.34, fy: 0.74 }
    ];
    if (groups.length === 1) anchors = [{ fx: 0.50, fy: 0.50 }];
    else if (groups.length === 2) anchors = [{ fx: 0.35, fy: 0.43 }, { fx: 0.66, fy: 0.57 }];

    groups.forEach(function (g, gi) {
      if (g.endIdx >= shownCount) return;
      var an = anchors[gi % anchors.length];
      var st = g.style || {};
      var fs = baseFs * (st.big ? 1.55 : 1);
      var f = hcFontSpec(g.text, fs, !!st.italic, opts);
      ctx.font = f.css;
      var tw = ctx.measureText(g.text).width;
      var maxW = W * 0.72;
      if (tw > maxW) {
        fs *= maxW / tw;
        f = hcFontSpec(g.text, fs, !!st.italic, opts);
        ctx.font = f.css;
        tw = ctx.measureText(g.text).width;
      }
      var x = an.fx * W - tw / 2;
      x = Math.max(W * 0.08, Math.min(W * 0.92 - tw, x));
      var cy = an.fy * H;
      hcDrawStyledWord(ctx, g.text, x, cy, fs, st, opts, { first: gi ? groups[gi - 1].endIdx + 1 : 0, last: g.endIdx, line: gi });
    });
    ctx.restore();
  }

  function hcDrawNormalCue(ctx, W, H, rect, words, wStyles, shownCount, opts, slot, slots) {
    if (!words.length) return;
    var scaleMul = ((opts.textScale != null ? opts.textScale : _hcState.textScale) || 100) / 100;
    var maxW = rect.w * 0.86;
    var baseFs = rect.w * 0.132 * scaleMul;

    function buildLines(fs) {
      var measured = words.map(function (w, i) {
        var st = wStyles[i] || {};
        var wfs = fs * (st.big ? 1.85 : 1);
        var f = hcFontSpec(w, wfs, !!st.italic, opts);
        ctx.font = f.css;
        return { text: w, idx: i, style: st, fs: wfs, f: f, w: ctx.measureText(w).width, sp: ctx.measureText(" ").width * 0.88 };
      });
      var lines = [];
      var cur = [];
      var curW = 0;

      measured.forEach(function (m, i) {
        var nextW = cur.length ? curW + m.sp + m.w : m.w;
        var forceBreak = false;
        if (cur.length >= 1 && m.style.big && cur.length >= 2) forceBreak = true;
        if (cur.length >= 1 && words.length === 3 && i === 1 && !measured[1].style.big && measured[2].style.big) forceBreak = true;
        if (cur.length >= 1 && words.length === 3 && measured[1].style.italic && measured[1].style.underline && i >= 1) forceBreak = true;
        if (cur.length && (nextW > maxW || forceBreak)) {
          lines.push(cur);
          cur = [m];
          curW = m.w;
        } else {
          cur.push(m);
          curW = nextW;
        }
      });
      if (cur.length) lines.push(cur);

      var widest = 0;
      lines.forEach(function (ln) {
        var w = 0;
        ln.forEach(function (m, j) { w += (j ? m.sp : 0) + m.w; });
        ln.totalW = w;
        ln.maxFs = ln.reduce(function (a, m) { return Math.max(a, m.fs); }, fs);
        widest = Math.max(widest, w);
      });
      return { lines: lines, widest: widest };
    }

    var lay = buildLines(baseFs);
    var tries = 0;
    while (lay.widest > maxW && tries < 6) {
      baseFs *= (maxW / lay.widest) * 0.96;
      lay = buildLines(baseFs);
      tries++;
    }
    var totalH = lay.lines.reduce(function (acc, ln) { return acc + ln.maxFs * 1.06; }, 0);
    var share = slots > 1 ? 0.76 / slots : 0, maxH = rect.h * (share ? share * 0.88 : 0.68);
    if (totalH > maxH) {
      baseFs *= maxH / totalH;
      lay = buildLines(baseFs);
      totalH = lay.lines.reduce(function (acc, ln) { return acc + ln.maxFs * 1.06; }, 0);
    }

    var centerY = rect.y + rect.h * (share ? 0.07 + share * (slot + 0.5) : 0.43);
    var y = centerY - totalH / 2;

    lay.lines.forEach(function (ln, li) {
      var lineH = ln.maxFs * 1.06;
      var cy = y + lineH / 2;
      var x = rect.x + (rect.w - ln.totalW) / 2;
      ln.forEach(function (m, j) {
        if (j) x += m.sp;
        if (m.idx < shownCount) {
          var wy = m.style.big ? cy + (ln.maxFs - baseFs) * 0.08 : cy;
          hcDrawStyledWord(ctx, m.text, x, wy, m.fs, m.style, opts, { first: m.idx, last: m.idx, line: li });
        }
        x += m.w;
      });
      y += lineH;
    });
  }

  function hcDrawCue(ctx, W, H, cue, shownCount, opts) {
    var rect = hcCardRect(W, H, opts);
    if (cue.mode === "black") {
      hcDrawBlackBeat(ctx, W, H, cue.words, cue.wStyles, shownCount, opts);
      return;
    }
    if (cue.mode === "arc") {
      hcDrawArchedText(ctx, W, H, rect, cue.words, cue.wStyles, shownCount, opts);
      return;
    }
    hcDrawNormalCue(ctx, W, H, rect, cue.words, cue.wStyles, shownCount, opts, cue.slot, cue.slots);
  }

  function hcLayers(segs) {
    var items = [], plan = {}, ends = [], home = {}, group = [], until = -1;
    segs.forEach(function (seg, i) {
      var words = hcWordsOf(seg), n = words.length;
      if (!n || !(seg.end > seg.start)) return;
      var text = words.join(" "), timed = seg.words && seg.words.length === n;
      items.push({
        i: i, voice: seg.speaker || "", start: seg.start, end: seg.end,
        last: timed ? seg.words[n - 1].start : seg.start + (seg.end - seg.start) * (text.length - words[n - 1].length) / text.length
      });
    });
    items.sort(function (a, b) { return a.start - b.start || a.i - b.i; });
    items.forEach(function (a, k) {
      for (var j = k + 1; j < items.length && items[j].start < a.end; j++) {
        var b = items[j];
        if (a.end - b.start <= 0.2 && b.end >= a.end && a.last <= b.start - 0.1) a.end = b.start;
      }
    });
    var close = function () {
      var used = [];
      group.forEach(function (x) { if (used.indexOf(x.layer) < 0) used.push(x.layer); });
      used.sort(function (a, b) { return a - b; });
      group.forEach(function (x) { plan[x.i] = { layer: x.layer, slot: used.indexOf(x.layer), slots: used.length, end: x.end }; });
      group = [];
    };
    items.forEach(function (a) {
      var open = function (l) { return !(ends[l] > a.start + 1e-6); };
      var l = home[a.voice];
      if (l == null || !open(l)) { l = 0; while (!open(l)) l++; }
      a.layer = home[a.voice] = l;
      ends[l] = a.end;
      if (a.start >= until - 1e-6) close();
      group.push(a);
      until = Math.max(until, a.end);
    });
    close();
    return plan;
  }

  function hcBuildCues(segs, opts) {
    var cues = [], layers = hcLayers(segs);
    segs.forEach(function (seg, segIdx) {
      var words = hcWordsOf(seg);
      if (!words.length || !(seg.end > seg.start)) return;
      var hc = hcEnsureMeta(seg), lay = layers[segIdx], segEnd = lay.end, mode = lay.slots > 1 ? "normal" : hc.mode;
      var wt = seg.words && seg.words.length === words.length && seg.words.every(function (w, k) { return w.end >= w.start; }) ? seg.words : null;

      var per = hcGroupSize(words.length, mode, opts.wordsPerGroup || _hcState.wordsPerGroup);
      var totalChars = Math.max(1, words.join(" ").length);
      var atChar = 0;

      for (var i = 0; i < words.length; i += per) {
        var part = words.slice(i, i + per);
        var partStyles = hc.words.slice(i, i + per);
        var len = part.join(" ").length + (i + per < words.length ? 1 : 0);
        var isLast = i + per >= words.length;
        var s, e, starts;
        if (wt) {
          starts = wt.slice(i, i + per).map(function (w) { return w.start; });
          s = i === 0 ? seg.start : starts[0];
          e = isLast ? segEnd : wt[i + per].start;
          starts[0] = s;
        } else {
          s = seg.start + (segEnd - seg.start) * atChar / totalChars;
          e = isLast ? segEnd : seg.start + (segEnd - seg.start) * Math.min(1, (atChar + len) / totalChars);
          var subChars = Math.max(1, part.join(" ").length), subAt = 0;
          starts = part.map(function (w) {
            var t = s + (e - s) * subAt / subChars;
            subAt += w.length + 1;
            return t;
          });
        }
        cues.push({
          segIdx: segIdx,
          start: s,
          end: Math.max(s + 0.05, e),
          words: part,
          wStyles: partStyles,
          starts: starts,
          mode: mode,
          layer: lay.layer,
          slot: lay.slot,
          slots: lay.slots,
          broll: hc.broll
        });
        atChar += len;
      }
    });
    return cues;
  }

  function hcFrameSteps(cues, fps, additive) {
    var q = function (t) { return Math.round(t * fps) / fps; };
    var steps = [];
    cues.forEach(function (cue, ci) {
      if (!additive || cue.words.length < 2) {
        steps.push({ cue: cue, ci: ci, step: 0, shown: cue.words.length, start: q(cue.start), end: q(cue.end) });
        return;
      }
      for (var k = 0; k < cue.words.length; k++) {
        steps.push({ cue: cue, ci: ci, step: k, shown: k + 1, start: q(cue.starts[k]), end: q(k + 1 < cue.words.length ? cue.starts[k + 1] : cue.end) });
      }
    });
    var min = 0.5 / fps;
    steps = steps.filter(function (s) { return s.end - s.start >= min; });
    steps.sort(function (a, b) { return a.start - b.start || a.ci - b.ci || a.step - b.step; });
    var next = {};
    for (var i = steps.length - 1; i >= 0; i--) {
      var l = steps[i].cue.layer || 0;
      if (next[l] != null) steps[i].end = Math.min(steps[i].end, next[l]);
      next[l] = steps[i].start;
    }
    return steps.filter(function (s) { return s.end - s.start >= min; });
  }

  function hcFontHeight(ctx, text, r, opts) {
    ctx.save();
    ctx.font = hcFontSpec(text, 1000, !!r.style.italic, opts).css;
    var m = ctx.measureText(text), px = parseFloat(/(\d+)px/.exec(ctx.font)[1]);
    ctx.restore();
    return (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / px || 1.2;
  }

  function hcTextPieces(ctx, W, H, cue, opts) {
    var o = Object.assign({}, opts, { collect: [] });
    hcDrawCue(ctx, W, H, cue, cue.words.length, o);
    var runs = o.collect.map(function (r) {
      return {
        text: r.text, first: r.first, last: r.last, line: r.line, x: r.x, w: r.w, cy: r.cy, size: r.size, height: hcFontHeight(ctx, r.text, r, opts), arc: r.arc || null,
        family: r.font.family, style: r.font.style, color: tlColor(HC_COLORS[r.style.color] || HC_COLORS.white),
        underline: !!r.style.underline && !r.arc, tilt: !!r.style.tilt && !r.arc
      };
    });
    var groups = [];
    if (cue.mode === "black" || cue.mode === "arc") groups = runs.map(function (r) { return [r]; });
    else if (!runs.some(function (r) { return r.tilt; })) groups = [runs];
    else runs.forEach(function (r, i) {
      var p = runs[i - 1];
      if (p && !r.tilt && !p.tilt && p.line === r.line) groups[groups.length - 1].push(r);
      else groups.push([r]);
    });
    return groups.map(function (g) {
      if (g[0].arc) return { lines: [g], arc: g[0].arc, tilt: 0 };
      var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, lines = [];
      g.forEach(function (r) {
        x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w);
        y0 = Math.min(y0, r.cy - r.size / 2); y1 = Math.max(y1, r.cy + r.size / 2);
        var k = r.line - g[0].line;
        (lines[k] || (lines[k] = [])).push(r);
      });
      return { lines: lines, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, tilt: g[0].tilt ? 17 : 0 };
    });
  }

  function hcTextItems(ctx, W, H, steps, opts) {
    var items = [], byCue = {};
    steps.forEach(function (s) {
      var it = byCue[s.ci];
      if (!it) {
        it = byCue[s.ci] = { layer: s.cue.layer || 0, start: s.start, end: s.end, motion: null, spec: { W: W, H: H, black: s.cue.mode === "black", text: s.cue.words.join(" "), reveal: [], pieces: hcTextPieces(ctx, W, H, s.cue, opts) } };
        items.push(it);
      }
      it.end = Math.max(it.end, s.end);
      it.spec.reveal.push([Math.round((s.start - it.start) * 1e4) / 1e4, s.shown]);
    });
    return items;
  }

  function hcBuildBrollPlan(segs, files, leadSec) {
    if (!files || !files.length) return [];
    var plan = [];
    var prevEnd = 0;
    var clipIdx = 0;
    segs.forEach(function (seg) {
      var hc = seg.hc;
      if (!hc || !hc.broll || hc.mode === "black" || !(seg.end > seg.start)) return;
      var s = Math.max(prevEnd, seg.start - Math.max(0, leadSec || 0));
      var e = seg.end;
      if (e - s < 0.15) return;
      var file = files[clipIdx % files.length];
      clipIdx++;
      plan.push({
        path: file,
        name: _hcpath.basename(file),
        start: Math.round(s * 1000) / 1000,
        end: Math.round(e * 1000) / 1000,
        inSec: 0
      });
      prevEnd = e;
    });
    return plan;
  }

  function hcOutroOn() { return HOST.isResolve && _hcState.length !== 0 && _hcState.outroOn; }

  function hcScanBrollDir(dir) {
    if (!dir) return [];
    try {
      if (!_hcfs.existsSync(dir)) return [];
      return _hcfs.readdirSync(dir)
        .filter(function (f) { return HC_VIDEO_EXT.test(f) && f.charAt(0) !== "."; })
        .sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }); })
        .map(function (f) { return _hcpath.join(dir, f); })
        .filter(function (p) { try { return _hcfs.statSync(p).isFile(); } catch (e) { return false; } });
    } catch (e) { return []; }
  }

  function hcRenderPreview(shownOverride) {
    var canvas = $("hcPreview");
    if (!canvas) return;
    var W = 540, H = 960;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var seg = currentSegments[_hcState.selLine];
    var hc = seg ? hcEnsureMeta(seg) : null;
    var cues = seg ? hcBuildCues(currentSegments, _hcState) : [];
    var cue = cues.filter(function (c) { return c.segIdx === _hcState.selLine; })[0];
    var isBlack = cue ? cue.mode === "black" : hc && hc.mode === "black";

    if (!isBlack) {
      if (_hcState.bgImage) {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        if (typeof _csCover === "function") _csCover(ctx, _hcState.bgImage, W, H);
        else ctx.drawImage(_hcState.bgImage, 0, 0, W, H);
      } else {
        var g = ctx.createLinearGradient(0, 0, 0, H);
        if (hc && (hc.broll || hc.mode === "arc")) {
          g.addColorStop(0, "#24193A");
          g.addColorStop(0.42, "#8C4A5E");
          g.addColorStop(0.72, "#E89A54");
          g.addColorStop(1, "#1D1B2A");
        } else {
          g.addColorStop(0, "#4B505A");
          g.addColorStop(0.5, "#2F343D");
          g.addColorStop(1, "#1A1D22");
        }
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }

      if (_hcState.frameOn) {
        var matte = document.createElement("canvas");
        matte.width = W; matte.height = H;
        hcDrawFrameMatte(matte.getContext("2d"), W, H, _hcState);
        ctx.drawImage(matte, 0, 0);
      }
    }

    if (!cue && seg) {
      var words = hcWordsOf(seg);
      var groupLimit = hcGroupSize(words.length, hc.mode, _hcState.wordsPerGroup);
      cue = {
        words: words.slice(0, groupLimit),
        wStyles: hc.words.slice(0, groupLimit),
        mode: hc.mode
      };
    } else if (!cue) {
      cue = {
        words: ["Sometimes", "it’s", "5"],
        wStyles: [
          { color: "white", big: false, italic: false, underline: false, tilt: false },
          { color: "white", big: false, italic: false, underline: false, tilt: false },
          { color: "green", big: true, italic: false, underline: false, tilt: false }
        ],
        mode: "normal"
      };
    }

    var shown = shownOverride != null ? shownOverride : cue.words.length;
    if (cue.slots > 1) {
      var drawn = {};
      cues.forEach(function (c) {
        if (c.layer === cue.layer || drawn[c.layer] || !(c.start < cue.end && c.end > cue.start)) return;
        drawn[c.layer] = true;
        hcDrawCue(ctx, W, H, c, c.words.length, _hcState);
      });
    }
    hcDrawCue(ctx, W, H, cue, shown, _hcState);

    var meta = $("hcPreviewMeta");
    if (meta) {
      if (!seg) meta.textContent = "Sample preview · transcribe a video to preview your lines";
      else {
        var tags = [fmtTime(seg.start) + " - " + fmtTime(seg.end)];
        if (hc.mode === "black") tags.push("Black beat");
        else if (hc.mode === "arc") tags.push("Arched");
        if (hc.broll) tags.push("B-roll");
        if (cue.slots > 1) tags.push("Another voice talks here" + (hc.mode !== "normal" ? ", so it's shown as Card" : ""));
        meta.textContent = "Line " + (_hcState.selLine + 1) + " of " + currentSegments.length + " · " + tags.join(" · ");
      }
    }
  }

  function hcStopPlay() {
    if (_hcState.playTimer) { clearInterval(_hcState.playTimer); _hcState.playTimer = null; }
    _hcState.playing = false;
    var btn = $("hcPlayPreviewBtn");
    if (btn) btn.textContent = "Play pop-in";
  }

  function hcTogglePlay() {
    if (_hcState.playing) { hcStopPlay(); hcRenderPreview(); return; }
    var seg = currentSegments[_hcState.selLine];
    var words = seg ? hcWordsOf(seg) : ["Sometimes", "it’s", "5"];
    var hc = seg ? hcEnsureMeta(seg) : { mode: "normal" };
    var first = seg ? hcBuildCues(currentSegments, _hcState).filter(function (c) { return c.segIdx === _hcState.selLine; })[0] : null;
    var maxW = first ? first.words.length : hcGroupSize(words.length, hc.mode, _hcState.wordsPerGroup);
    if (maxW <= 1) { hcRenderPreview(); return; }
    _hcState.playing = true;
    _hcState.playStep = 1;
    var btn = $("hcPlayPreviewBtn");
    if (btn) btn.textContent = "Stop";
    hcRenderPreview(1);
    _hcState.playTimer = setInterval(function () {
      _hcState.playStep++;
      if (_hcState.playStep > maxW) _hcState.playStep = 1;
      hcRenderPreview(_hcState.playStep);
    }, 520);
  }

  async function hcGrabFrame() {
    var btn = $("hcFrameGrabBtn");
    if (btn) btn.disabled = true;
    try {
      var tmp = _hcpath.join(os.tmpdir(), "upasirasi_hc_frame_" + Date.now() + ".png");
      var r = await callJsx("ppGrabFrame('" + esc(tmp) + "')");
      if (r && r.ok && _hcfs.existsSync(tmp)) {
        var img = new Image();
        img.onload = function () { _hcState.bgImage = img; hcRenderPreview(); };
        img.src = "data:image/png;base64," + _hcfs.readFileSync(tmp).toString("base64");
        try { _hcfs.unlinkSync(tmp); } catch (e) {}
      }
    } catch (e) {}
    if (btn) btn.disabled = false;
  }

  function hcRenderLines() {
    var empty = $("hcNoSegs");
    var body = $("hcEditorWrap");
    if (!empty || !body) return;
    hcSyncLength();
    if (!currentSegments.length) {
      empty.style.display = "";
      body.style.display = "none";
      hcRenderPreview();
      return;
    }
    empty.style.display = "none";
    body.style.display = "";
    if (_hcState.selLine >= currentSegments.length) _hcState.selLine = Math.max(0, currentSegments.length - 1);

    var list = $("hcLineList"), top = list.scrollTop;
    var anyKept = _hcState.length !== 0 && hcKept(currentSegments).length > 0;
    list.innerHTML = "";
    currentSegments.forEach(function (seg, idx) {
      var hc = hcEnsureMeta(seg);
      var row = document.createElement("button");
      row.type = "button";
      row.className = "hc-line-item" + (idx === _hcState.selLine ? " is-on" : "") + (anyKept && !hc.cut ? " is-out" : "");
      var badges = "";
      if (_hcState.length && hc.cut) badges += '<span class="hc-tag">Keep</span>';
      if (_hcState.length && hc.cut && hc.zoom) badges += '<span class="hc-tag">Zoom</span>';
      if (hc.mode === "black") badges += '<span class="hc-tag hc-tag-black">Black</span>';
      else if (hc.mode === "arc") badges += '<span class="hc-tag hc-tag-arc">Arc</span>';
      if (hc.broll) badges += '<span class="hc-tag hc-tag-broll">B-roll</span>';
      row.innerHTML = '<span class="hc-line-time">' + fmtTime(seg.start) + '</span>' +
        '<span class="hc-line-text">' + escapeHtml(hcWordsOf(seg).join(" ")) + '</span>' +
        '<span class="hc-line-tags">' + badges + '</span>';
      row.addEventListener("click", function () {
        hcStopPlay();
        _hcState.selLine = idx;
        _hcState.selWord = -1;
        hcRenderLines();
        hcRenderPreview();
      });
      list.appendChild(row);
    });

    list.scrollTop = top;
    hcSyncLength();
    hcRenderLineInspector();
    hcRenderPreview();
  }

  function hcRenderLineInspector() {
    var seg = currentSegments[_hcState.selLine];
    var box = $("hcLineInspector");
    if (!box || !seg) return;
    var hc = hcEnsureMeta(seg);
    var words = hcWordsOf(seg);

    document.querySelectorAll("#hcModeSeg .seg-btn").forEach(function (b) {
      b.classList.toggle("is-on", b.getAttribute("data-hcmode") === hc.mode);
    });
    var brToggle = $("hcLineBroll");
    if (brToggle) {
      brToggle.checked = !!hc.broll;
      brToggle.disabled = hc.mode === "black";
    }

    $("hcLineKeep").checked = !!hc.cut;
    $("hcLineZoom").checked = !!hc.zoom;

    var chips = $("hcWordChips");
    chips.innerHTML = "";
    if (_hcState.selWord >= words.length) _hcState.selWord = -1;

    words.forEach(function (w, wi) {
      var st = hc.words[wi] || { color: "white" };
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hc-word-chip" + (wi === _hcState.selWord ? " is-sel" : "");
      btn.style.color = HC_COLORS[st.color] || "#FFFFFF";
      if (st.italic) btn.style.fontStyle = "italic";
      if (st.underline) btn.style.textDecoration = "underline";
      if (st.big) btn.style.fontWeight = "800";
      if (st.big) btn.style.fontSize = "15px";
      if (st.tilt) btn.style.transform = "rotate(-6deg)";
      btn.textContent = w;
      btn.addEventListener("click", function () {
        _hcState.selWord = (_hcState.selWord === wi) ? -1 : wi;
        hcRenderLineInspector();
      });
      chips.appendChild(btn);
    });

    var wBar = $("hcWordBar");
    if (_hcState.selWord >= 0 && hc.words[_hcState.selWord]) {
      var cur = hc.words[_hcState.selWord];
      wBar.style.display = "";
      $("hcWordTarget").textContent = "“" + words[_hcState.selWord] + "”";
      document.querySelectorAll("#hcWordColors .hc-dot").forEach(function (d) {
        d.classList.toggle("is-on", d.getAttribute("data-hccol") === cur.color);
      });
      $("hcWordBig").classList.toggle("is-on", !!cur.big);
      $("hcWordItalic").classList.toggle("is-on", !!(cur.italic || cur.underline));
      $("hcWordTilt").classList.toggle("is-on", !!cur.tilt);
    } else {
      wBar.style.display = "none";
    }
  }

  function hcCommitEdit() {
    var seg = currentSegments[_hcState.selLine];
    if (seg && seg.hc) seg.hc.by = "user";
    try { rvRender(); rvCommit(); } catch (e) {}
    hcRenderLines();
  }

  function hcStatus(msg, tone) {
    var prog = $("hcProgressWrap"), lbl = $("hcProgressLabel");
    var okB = $("hcSuccessBanner"), okM = $("hcSuccessMsg");
    var errB = $("hcErrorBanner"), errM = $("hcErrorMsg");
    if (!prog) return;
    prog.style.display = tone === "busy" ? "" : "none";
    okB.style.display = tone === "ok" ? "" : "none";
    errB.style.display = tone === "err" ? "" : "none";
    if (tone === "busy" && lbl) lbl.textContent = msg;
    if (tone === "ok" && okM) okM.textContent = msg;
    if (tone === "err" && errM) errM.textContent = msg;
  }

  function hcSyncBrollSummary() {
    var el = $("hcBrollInfo");
    if (!el) return;
    _hcState.brollFiles = hcScanBrollDir(_hcState.brollDir);
    if (!_hcState.brollDir) {
      el.textContent = "No folder chosen. Pick a folder of sunset, nature, or aesthetic clips (.mp4 / .mov).";
    } else if (!_hcState.brollFiles.length) {
      el.textContent = "No video clips found in " + _hcpath.basename(_hcState.brollDir) + ".";
    } else {
      el.textContent = _hcState.brollFiles.length + " video clip" + (_hcState.brollFiles.length === 1 ? "" : "s") + " ready in " + _hcpath.basename(_hcState.brollDir);
    }
    var openBtn = $("hcBrollOpenBtn");
    if (openBtn) openBtn.style.display = _hcState.brollDir ? "" : "none";
    hcSyncLength();
  }

  function hcKept(segs) {
    var out = [];
    segs.forEach(function (s, i) { if (s.hc && s.hc.cut) out.push(i); });
    return out;
  }

  function hcScoreLine(seg, idx, total) {
    var words = hcWordsOf(seg), text = words.join(" "), n = words.length;
    if (!n) return -99;
    var score = 0, fillers = 0;
    if (HC_ASK.test(text) || HC_ASK.test(hcCleanWord(words[0]))) score += 3;
    if (/!/.test(text)) score += 1;
    if (/\b(welcome|subscribe|goodbye|thanks for watching)\b|සබ්ස්ක්‍රයිබ්|ආයුබෝවන්/i.test(text)) score -= 5;
    words.forEach(function (w) {
      var c = hcCleanWord(w);
      if (HC_FUNNY.test(c)) score += 3;
      else if (HC_NEG.test(c)) score += 1;
      else if (HC_POS.test(c)) score += 0.5;
      if (/\d/.test(c)) score += 1.5;
      if (HC_TILT_FILLER.test(c) || HC_SOFT_FILLER.test(c)) fillers++;
    });
    if (n >= 4 && n <= 14) score += 1.5;
    if (n < 3) score -= 2;
    if (idx < Math.max(1, total * 0.1)) score += 1;
    if (idx >= total - 2) score += 0.5;
    return score + Math.min(2, fillers) * 0.5;
  }

  function hcEnvelope(segs, duration) {
    var file = lastTranscribedAudioPath || _hcpath.join(os.tmpdir(), "sinhala_editor_audio.wav");
    return hctEnvelope(file, duration, segs);
  }

  function hcMapToShort(segs, ranges, fps) {
    var out = [];
    ranges.forEach(function (r) {
      var from = r.startFrame / fps, to = (r.startFrame + r.frames) / fps, shift = r.at / fps - from;
      var heard = segs.map(function (s, i) { return i; }).filter(function (i) {
        var s = segs[i];
        return r.lines.indexOf(i) >= 0 || (s.end > s.start && Math.min(to, s.end) - Math.max(from, s.start) >= 0.6 * (s.end - s.start));
      });
      heard.forEach(function (i) {
        var s = segs[i], a = Math.max(from, s.start), b = Math.min(to, s.end), o = copySegment(s);
        if (b - a < 0.05) return;
        o.start = a + shift; o.end = b + shift;
        if (o.words && o.words.length) {
          var all = o.words, keepN = all.filter(function (w) { return w.start < b - 0.01; }).length;
          if (b < s.end - 0.1 && keepN < all.length && keepN > 0) {
            var texts = hcWordsOf(s);
            if (texts.length === all.length) {
              o.text = texts.slice(0, keepN).join(" ");
              delete o.uniText;
              if (o.hc) o.hc.words = o.hc.words.slice(0, keepN);
              all = all.slice(0, keepN);
            }
          }
          o.words = all.map(function (w) {
            var ws = Math.max(a, Math.min(b, w.start));
            return { text: w.text, start: ws + shift, end: Math.max(ws, Math.min(b, w.end)) + shift };
          });
        }
        if (s.uniText != null && o.text === s.text) o.uniText = s.uniText;
        out.push(o);
      });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  function hcPlanGemini(apiKey, model, segs, length, env, opts, onDone, onError) {
    var prompt = hctPrompt(segs, length, env, opts);
    listModels(apiKey, function (models) {
      var cands = rankCandidates(models, model || "flash");
      if (!cands.length) { onError(new Error("No usable Gemini model available on this account.")); return; }
      tryModelsInOrder(cands, apiKey, {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: "application/json" },
        timeoutMs: 90000
      }, function (text) {
        var p;
        try { p = parseModelJson(text); } catch (e) { onError(new Error("Gemini's answer couldn't be read.")); return; }
        if (!p || !Array.isArray(p.scenes) || !p.scenes.some(function (x) { return x && Number(x.from) >= 0 && Number(x.from) < segs.length; })) { onError(new Error("Gemini didn't plan any scenes.")); return; }
        onDone(p);
      }, onError, function () {});
    }, onError);
  }

  function hcCutSummary() {
    var kept = hcKept(currentSegments);
    if (!kept.length) return null;
    var fps = 30, r = hctRanges(currentSegments, kept, 0, fps, null);
    return { lines: kept.length, scenes: r.length, seconds: r.reduce(function (n, x) { return n + x.frames; }, 0) / fps };
  }

  function hcSyncLength() {
    var panel = $("hcLengthPanel");
    if (!panel) return;
    panel.hidden = !HOST.isResolve;
    document.querySelectorAll("#hcLengthSeg .seg-btn").forEach(function (b) { b.classList.toggle("is-on", +b.getAttribute("data-hclen") === _hcState.length); });
    $("hcPickRow").hidden = !_hcState.length;
    $("hcKeepWrap").hidden = !_hcState.length;
    $("hcZoomWrap").hidden = !_hcState.length;
    $("hcOutroOn").checked = _hcState.outroOn;
    var noClips = hcOutroOn() && !_hcState.brollFiles.length;
    $("hcOutroInfo").textContent = noClips ? "Choose a B-roll folder below. Without clips the ending shows your own footage." : "The closing lines keep their sound and captions over B-roll. Clips change when a new line starts.";
    $("hcOutroInfo").classList.toggle("error", noClips);
    $("hcBrollOpts").style.display = _hcState.brollOn || hcOutroOn() ? "" : "none";
    $("hcBuildBtn").textContent = _hcState.length ? "Build short video" : "Build Hopecore on timeline";
    var sum = _hcState.length ? hcCutSummary() : null;
    $("hcKeepInfo").textContent = sum ? sum.scenes + " scene" + (sum.scenes === 1 ? "" : "s") + ", " + sum.lines + " of " + currentSegments.length + " lines, about " + Math.round(sum.seconds) + " s." : _hcState.length ? "No cut planned yet. Building plans it for you." : "";
  }

  function hcClearKept() { currentSegments.forEach(function (s) { if (s.hc) { s.hc.cut = false; s.hc.zoom = false; } }); }

  function hcSetOutro(on) {
    if (on === _hcState.outroOn) return;
    _hcState.outroOn = on;
    if (hcKept(currentSegments).length) {
      hcClearKept();
      try { rvCommit(); } catch (e) {}
    }
    $("hcPickStatus").textContent = "";
    hcSavePrefs();
    hcRenderLines();
  }

  function hcSetLength(n) {
    if (HC_LENGTHS.indexOf(n) < 0) throw new Error("length must be 0 for full length, -1 for auto, 15 or 30.");
    if (n && !HOST.isResolve) throw new Error("Short videos can only be built in DaVinci Resolve.");
    if (n === _hcState.length) return;
    _hcState.length = n;
    if (hcKept(currentSegments).length) {
      hcClearKept();
      try { rvCommit(); } catch (e) {}
    }
    $("hcPickStatus").textContent = "";
    hcSavePrefs();
    hcRenderLines();
  }

  async function hcPickLines(engine, duration) {
    var st = $("hcPickStatus"), btn = $("hcPickBtn"), length = _hcState.length;
    if (!length) return { ok: false, error: "Choose Auto, 15 or 30 seconds first." };
    if (_hcState.directing) return { ok: false, error: "Gemini is already working on this transcript." };
    if (!currentSegments.length) { st.textContent = "Transcribe a video first."; return { ok: false, error: st.textContent }; }
    _hcState.directing = true;
    btn.disabled = true;
    try {
      var sig = function () { return [length, _hcState.outroOn, _hcState.brollOn].join() + currentSegments.map(function (s) { return s.start + "|" + s.end + "|" + hcWordsOf(s).join(" "); }).join("\n"); };
      var before = sig(), raw = null, by = "offline rules", key = engine === "offline" ? "" : loadApiKey();
      var opts = { ending: hcOutroOn(), cutaways: _hcState.brollOn };
      if (engine === "gemini" && !key) throw new Error("Add a Gemini API key in Settings first.");
      if (!key && engine !== "offline") by = "offline rules (no Gemini key)";
      if (key) {
        st.textContent = "Gemini is reading the whole transcript and planning the cut…";
        try {
          if (!duration) {
            var info = await callJsx("ppGetFrameInfo()");
            duration = info && info.ok ? info.duration : 0;
          }
          var env = duration ? hcEnvelope(currentSegments, duration) : null;
          raw = await new Promise(function (res, rej) { hcPlanGemini(key, $("modelSelect") ? $("modelSelect").value : "flash", currentSegments, length, env, opts, res, rej); });
          by = "Gemini";
        } catch (e) {
          if (engine === "gemini") throw e;
          by = "offline rules (Gemini failed: " + ((e && e.message) || e) + ")";
        }
        if (_hcState.length !== length || sig() !== before) throw new Error("The transcript or settings changed while Gemini was working. Plan the cut again.");
      }
      var plan = hctPlan(currentSegments, raw, length, hcScoreLine, opts);
      if (!plan.keep.length) throw new Error("No usable lines in this transcript.");
      hcClearKept();
      currentSegments.forEach(function (s, i) {
        var hc = hcEnsureMeta(s);
        hc.cut = plan.keep.indexOf(i) >= 0;
        hc.zoom = plan.punch.indexOf(i) >= 0;
        if (hc.by !== "user" || (hc.cut && plan.ending >= 0 && i >= plan.ending)) hc.broll = hc.mode !== "black" && plan.broll.indexOf(i) >= 0;
      });
      _hcState.selLine = plan.keep[0];
      st.textContent = (plan.idea ? "The joke: " + plan.idea.replace(/[.\s]+$/, "") + ". " : "") + "Planned with " + by + ".";
      try { rvRender(); rvCommit(); } catch (e) {}
      hcRenderLines();
      var list = $("hcLineList"), row = list.children[_hcState.selLine];
      if (row) list.scrollTop = row.offsetTop - list.children[0].offsetTop;
      return {
        ok: true, by: by, idea: plan.idea, seconds: Math.round(plan.seconds * 10) / 10,
        scenes: plan.scenes.map(function (x) { return { from: x.from + 1, to: x.to + 1 }; }),
        lines: plan.keep.map(function (i) { return i + 1; }), zoom: plan.punch.map(function (i) { return i + 1; }), ending: plan.ending >= 0 ? plan.ending + 1 : 0
      };
    } catch (e) {
      st.textContent = String((e && e.message) || e);
      return { ok: false, error: st.textContent };
    } finally {
      _hcState.directing = false;
      btn.disabled = false;
    }
  }

  function hcDirected() {
    return currentSegments.some(function (s) { return s.hc && s.hc.by; });
  }

  async function hcBuildTimeline() {
    if (_hcState.busy) return { ok: false, error: "A Hopecore build is already running." };
    if (!currentSegments.length) {
      var none = "Transcribe a video or import an .srt file first.";
      hcStatus(none, "err");
      return { ok: false, error: none };
    }

    _hcState.busy = true;
    _hcState.cancel = false;
    var buildBtn = $("hcBuildBtn"), stopBtn = $("hcStopBtn");
    if (buildBtn) buildBtn.disabled = true;
    if (stopBtn) stopBtn.style.display = "";
    hcStatus("Reading the timeline…", "busy");

    try {
      if (!hcDirected()) {
        hcApplyDirectives(currentSegments, hcDirectOffline(currentSegments), "ai", false);
        try { rvRender(); rvCommit(); } catch (e) {}
        hcRenderLines();
      }

      var target = HOST.isResolve ? _hcState.length : 0, segs = currentSegments, short = null;
      if (HOST.isResolve) {
        var lastEnd = Math.max.apply(null, segs.map(function (s) { return s.end; }));
        var src = await callJsx("ppHopecoreSource('" + esc(JSON.stringify({ shorts: _hcState.shorts, lastEnd: lastEnd })) + "')");
        if (src && src.ok === false) throw new Error(src.error);
      }
      var info = await callJsx("ppGetFrameInfo()");
      if (!info || !info.ok) throw new Error((info && info.error) || "Open a timeline first.");
      if (target && !hcKept(segs).length) {
        hcStatus("Planning the cut…", "busy");
        var pr = await hcPickLines("auto", info.duration);
        if (!pr.ok) throw new Error(pr.error);
        if (_hcState.cancel) throw { stopped: true };
      }
      if (target) {
        var sfps = info.fps > 0 ? info.fps : 30, env = hcEnvelope(segs, info.duration);
        var ranges = hctRanges(segs, hcKept(segs), info.duration, sfps, env);
        if (!ranges.length) throw new Error("The kept lines are outside this timeline.");
        hcStatus("Making the short timeline…", "busy");
        short = await callJsx("ppHopecoreShort('" + esc(JSON.stringify({
          suffix: " Hopecore short",
          ranges: [].concat.apply([], ranges.map(function (r) { return r.pieces; }))
        })) + "')");
        if (!short || !short.ok) throw new Error((short && short.error) || "Couldn't make the short timeline.");
        var nextPiece = 0;
        ranges.forEach(function (r) {
          var got = short.pieces.slice(nextPiece, nextPiece += r.pieces.length);
          r.at = got[0].at;
          r.frames = Math.min(r.frames, got.reduce(function (n, x) { return n + x.frames; }, 0));
        });
        _hcState.shorts[short.id] = { id: short.sourceId, sec: short.frames / sfps };
        var known = Object.keys(_hcState.shorts);
        if (known.length > 50) delete _hcState.shorts[known[0]];
        hcSavePrefs();
        segs = hcMapToShort(segs, ranges, sfps);
        info.duration = short.frames / sfps;
      }
      if (typeof csLoadFonts === "function") await new Promise(function (r) { csLoadFonts(r); setTimeout(r, 4000); });

      var W = info.w || 1080, H = info.h || 1920, fps = info.fps > 0 ? info.fps : 30;
      var jobId = "hc_" + Date.now().toString(36);
      var outDir = _capOutDir(info.projectPath, jobId);
      var q = function (t) { return Math.round(t * fps) / fps; };
      var warnings = short && short.warning ? [short.warning] : [];
      if (!_hcfs.existsSync(outDir)) _hcfs.mkdirSync(outDir, { recursive: true });
      var cues = hcBuildCues(segs, _hcState);
      if (!cues.length) throw new Error("No caption lines to render.");

      var seqStart = 0;
      var seqEnd = Math.max.apply(null, segs.map(function (s) { return s.end; })) + 0.5;
      if (info.duration > 0) seqEnd = Math.max(info.duration, seqEnd - 0.5);
      var wantBroll = _hcState.brollOn || (short && hcOutroOn()), brollPlan = [];
      if (wantBroll) hcSyncBrollSummary();
      if (short && wantBroll) brollPlan = hctBroll(segs, _hcState.brollFiles, _hcState.brollLead, info.duration, !_hcState.brollOn ? "ending" : "").map(function (b) { b.name = _hcpath.basename(b.path); return b; });
      else if (wantBroll) brollPlan = hcBuildBrollPlan(segs, _hcState.brollFiles, _hcState.brollLead);
      if (wantBroll && !brollPlan.length && segs.some(function (s) { return s.hc && s.hc.broll; })) {
        warnings.push("B-roll was skipped because no clips were found in the B-roll folder");
      }

      var canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      var ctx = canvas.getContext("2d");

      var framePath = null;
      if (_hcState.frameOn) {
        hcStatus("Drawing rounded card frame…", "busy");
        hcDrawFrameMatte(ctx, W, H, _hcState);
        framePath = _hcpath.join(outDir, "HC_" + jobId + "_frame.png");
        _hcfs.writeFileSync(framePath, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
      }

      var capItems = [], asText = HOST.isResolve && _hcState.textLayers;
      var frameSteps = hcFrameSteps(cues, fps, _hcState.additive);
      if (!frameSteps.length) throw new Error("The caption lines are too short to place.");

      if (asText) {
        hcStatus("Laying out text layers…", "busy");
        var ready = await callJsx("ppTextTemplateReady()");
        if (!ready || !ready.ok) throw new Error((ready && ready.error) || "Couldn't find the Text+ template.");
        if (!_fontFamilies.length) {
          _fontFamilies = await new Promise(function (resolve) { listInstalledFonts(false, function (err, res) { resolve(!err && res && res.families || []); }); });
        }
        capItems = hcTextItems(ctx, W, H, frameSteps, Object.assign({}, _hcState, { families: _fontFamilies }));
      }
      for (var fi = 0; !asText && fi < frameSteps.length; fi++) {
        if (_hcState.cancel) throw { stopped: true };
        var st = frameSteps[fi];
        ctx.clearRect(0, 0, W, H);
        hcDrawCue(ctx, W, H, st.cue, st.shown, _hcState);
        var fname = "HC_" + jobId + "_" + _csTag(st.ci, 4) + "_" + _csTag(st.step, 2) + ".png";
        var fpath = _hcpath.join(outDir, fname);
        _hcfs.writeFileSync(fpath, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
        capItems.push({ layer: st.cue.layer || 0, name: fname, path: fpath, start: st.start, end: st.end });
        if (fi % 6 === 0 || fi === frameSteps.length - 1) {
          hcStatus("Drawing Hopecore captions… " + (fi + 1) + " / " + frameSteps.length, "busy");
          await new Promise(function (r) { setTimeout(r, 0); });
        }
      }

      var trackSummary = [];
      var brollTrack = -1, frameTrack = -1, capTracks = [];
      if (brollPlan.length) {
        hcStatus("Adding B-roll video track…", "busy");
        brollTrack = await _newVideoTrack();
      }
      if (framePath) {
        hcStatus("Adding card frame video track…", "busy");
        frameTrack = await _newVideoTrack();
      }
      var capLayers = [];
      capItems.forEach(function (c) { if (capLayers.indexOf(c.layer) < 0) capLayers.push(c.layer); });
      capLayers.sort(function (a, b) { return a - b; });
      hcStatus(capLayers.length > 1 ? "Adding " + capLayers.length + " Hopecore caption tracks…" : "Adding Hopecore captions track…", "busy");
      for (var tl = 0; tl < capLayers.length; tl++) capTracks.push(await _newVideoTrack());

      if (brollTrack >= 0) {
        if (_hcState.cancel) throw { stopped: true };
        hcStatus("Importing B-roll clips…", "busy");
        var uniqPaths = [];
        brollPlan.forEach(function (b) { if (uniqPaths.indexOf(b.path) < 0) uniqPaths.push(b.path); });
        var bImp = await callJsx("ppCaptionImport('" + esc(JSON.stringify(uniqPaths)) + "','Upasirasi B-Roll')");
        if (!bImp || !bImp.ok) throw new Error((bImp && bImp.error) || "Couldn't import B-roll clips.");
        var rect = hcCardRect(W, H, _hcState);
        hcStatus("Placing B-roll on V" + (brollTrack + 1) + "…", "busy");
        var bRes = await callJsx("ppPlaceBroll('" + esc(JSON.stringify({
          binName: "Upasirasi B-Roll",
          vTrack: brollTrack,
          cardWFrac: rect.w / W,
          cardHFrac: rect.h / H,
          items: brollPlan.map(function (b) { return { name: b.name, start: b.start, end: b.end, inSec: b.inSec }; })
        })) + "')");
        if (bRes && bRes.placed) trackSummary.push("B-roll (" + bRes.placed + ") on V" + (brollTrack + 1));
        if (bRes && short) seqEnd = Math.max(seqEnd, bRes.endFrame / fps || 0);
        if (!bRes || !bRes.ok) warnings.push("B-roll couldn't be placed (" + ((bRes && (bRes.error || (bRes.failed && bRes.failed[0]))) || "unknown error") + ")");
        else if (bRes.failed && bRes.failed.length) warnings.push(bRes.failed.length + " B-roll clip" + (bRes.failed.length === 1 ? "" : "s") + " couldn't be placed (" + bRes.failed[0] + ")");
      }

      var binName = "Upasirasi Hopecore";
      var imgPaths = (framePath ? [framePath] : []).concat(asText ? [] : capItems.map(function (c) { return c.path; }));
      for (var ii = 0; ii < imgPaths.length; ii += 150) {
        if (_hcState.cancel) throw { stopped: true };
        hcStatus("Importing Hopecore overlays… " + Math.min(ii + 150, imgPaths.length) + " / " + imgPaths.length, "busy");
        var imp = await callJsx("ppCaptionImport('" + esc(JSON.stringify(imgPaths.slice(ii, ii + 150))) + "','" + esc(binName) + "')");
        if (!imp || !imp.ok) throw new Error((imp && imp.error) || "Import failed.");
      }

      if (framePath && frameTrack >= 0) {
        if (_hcState.cancel) throw { stopped: true };
        hcStatus("Placing rounded card frame on V" + (frameTrack + 1) + "…", "busy");
        var frRes = await callJsx("ppPlaceSpanImage('" + esc(JSON.stringify({
          binName: binName,
          name: _hcpath.basename(framePath),
          vTrack: frameTrack,
          start: seqStart,
          end: q(seqEnd)
        })) + "')");
        if (!frRes || !frRes.ok) throw new Error((frRes && frRes.error) || "Couldn't place the rounded card frame.");
        trackSummary.push("Card frame on V" + (frameTrack + 1));
      }

      var placed = 0, capFailed = [], done = [];
      for (var cl = 0; cl < capLayers.length; cl++) {
        var capTrack = capTracks[cl], layerItems = capItems.filter(function (c) { return c.layer === capLayers[cl]; }), before = placed;
        for (var ci2 = 0; ci2 < layerItems.length; ci2 += 20) {
          if (_hcState.cancel) throw { stopped: true };
          var batch = layerItems.slice(ci2, ci2 + 20).map(function (p) { return asText ? p : { name: p.name, start: p.start, end: p.end, motion: null }; });
          hcStatus("Placing Hopecore captions on V" + (capTrack + 1) + "… " + Math.min(layerItems.length, ci2 + batch.length) + " / " + layerItems.length, "busy");
          var pRes = asText ? await callJsx("ppTextPlace('" + esc(JSON.stringify({ vTrack: capTrack, prefix: "HC_" + jobId, items: batch })) + "')") : await callJsx("ppCaptionPlace('" + esc(JSON.stringify({
            binName: binName,
            vTrack: capTrack,
            motionOn: false,
            items: batch
          })) + "')");
          if (!pRes || (!pRes.ok && !pRes.placed)) throw new Error((pRes && (pRes.error || (pRes.failed && pRes.failed[0]))) || "Couldn't place Hopecore captions.");
          placed += pRes.placed || 0;
          capFailed = capFailed.concat(pRes.failed || []);
          if (pRes.motionWarn && warnings.indexOf(pRes.motionWarn) < 0) warnings.push(pRes.motionWarn);
        }
        done.push((asText ? "Text layers (" : "Captions (") + (placed - before) + ") on V" + (capTrack + 1));
      }
      if (capFailed.length) warnings.push(capFailed.length + " caption" + (capFailed.length === 1 ? "" : "s") + " couldn't be placed (" + capFailed[0] + ")");
      trackSummary = trackSummary.concat(done);

      try { refreshVideoTracks(false); } catch (e) {}
      hcStatus((short ? "Built a " + (short.frames / fps).toFixed(1) + " s video with " + ranges.length + " scene" + (ranges.length === 1 ? "" : "s") + " on the new timeline " + short.name + ": " : "Built Hopecore edit: ") + trackSummary.join(" · ") + "." + (warnings.length ? " " + warnings.join(". ") + "." : "") + " Files saved in " + outDir + ".", "ok");
      return { ok: true, timeline: short ? short.name : "", seconds: short ? Math.round(short.frames / fps * 100) / 100 : undefined, scenes: short ? ranges.length : undefined, audioChecked: short ? !!env : undefined, placed: placed, tracks: trackSummary, warnings: warnings, folder: outDir };
    } catch (e) {
      var why = e && e.stopped ? "Stopped building Hopecore edit. Clips already placed stay on the timeline." : String((e && e.message) || e);
      hcStatus(why, "err");
      return { ok: false, error: why };
    } finally {
      _hcState.busy = false;
      if (buildBtn) buildBtn.disabled = false;
      if (stopBtn) stopBtn.style.display = "none";
    }
  }

  function hcSyncControls() {
    if (!$("hcFrameOn")) return;
    $("hcFrameOn").checked = _hcState.frameOn;
    $("hcFrameOpts").style.display = _hcState.frameOn ? "" : "none";
    $("hcCardW").value = _hcState.cardWidth; $("hcCardWVal").textContent = _hcState.cardWidth + "%";
    $("hcCardR").value = _hcState.cardRadius; $("hcCardRVal").textContent = _hcState.cardRadius + "%";
    $("hcWatermark").value = _hcState.watermark;
    $("hcWmOpa").value = _hcState.wmOpacity; $("hcWmOpaVal").textContent = _hcState.wmOpacity + "%";
    $("hcAdditive").checked = _hcState.additive;
    $("hcWordsPer").value = _hcState.wordsPerGroup;
    $("hcFont").value = _hcState.fontId;
    $("hcTextScale").value = _hcState.textScale; $("hcTextScaleVal").textContent = _hcState.textScale + "%";
    $("hcTextLayers").checked = _hcState.textLayers;
    $("hcTextLayersRow").hidden = !HOST.isResolve;
    $("hcBrollOn").checked = _hcState.brollOn;
    $("hcBrollLead").value = _hcState.brollLead; $("hcBrollLeadVal").textContent = _hcState.brollLead.toFixed(2) + " s";
    hcSyncBrollSummary();
  }

  function hcShow() {
    hcSyncControls();
    hcRenderLines();
  }

  function hcCounts() {
    var c = { lines: currentSegments.length, black: 0, arched: 0, broll: 0, edited: 0 };
    currentSegments.forEach(function (s) {
      if (!s.hc) return;
      if (s.hc.mode === "black") c.black++;
      if (s.hc.mode === "arc") c.arched++;
      if (s.hc.broll) c.broll++;
      if (s.hc.by === "user") c.edited++;
    });
    return c;
  }

  async function hcRunDirector(engine, forceAll) {
    var st = $("hcAiStatus"), btns = [$("hcAutoAiBtn"), $("hcAutoOfflineBtn")];
    if (_hcState.directing) return { ok: false, error: "Auto-direct is already running." };
    if (!currentSegments.length) {
      st.textContent = "Transcribe a video first.";
      return { ok: false, error: st.textContent };
    }
    _hcState.directing = true;
    btns.forEach(function (b) { b.disabled = true; });
    try {
      var segs = currentSegments, before = segs.map(function (s) { return hcWordsOf(s).join(" "); }).join("\n");
      var picks = null, by = "offline rules", key = engine === "offline" ? "" : loadApiKey();
      if (engine !== "offline" && !key) {
        if (engine === "gemini") throw new Error("Add a Gemini API key in Settings first.");
        by = "offline rules (no Gemini key)";
      }
      if (key) {
        st.textContent = "Asking Gemini to direct Hopecore beats…";
        try {
          picks = await new Promise(function (resolve, reject) {
            hcDirectGemini(key, $("modelSelect") ? $("modelSelect").value : "flash", segs, resolve, reject);
          });
          by = "Gemini";
        } catch (err) {
          if (engine === "gemini") throw err;
          by = "offline rules (Gemini failed: " + ((err && err.message) || err) + ")";
        }
        var now = currentSegments.map(function (s) { return hcWordsOf(s).join(" "); }).join("\n");
        if (now !== before) throw new Error("The transcript changed while Gemini was working. Run auto-direct again.");
      }
      hcApplyDirectives(currentSegments, picks || hcDirectOffline(currentSegments), "ai", !!forceAll);
      var c = hcCounts();
      st.textContent = "Directed " + (c.lines - c.edited) + " lines with " + by + " (" + c.black + " black beat, " + c.arched + " arched, " + c.broll + " B-roll)." +
        (c.edited ? " Kept " + c.edited + " line" + (c.edited === 1 ? "" : "s") + " you edited." : "");
      try { rvRender(); rvCommit(); } catch (e) {}
      hcRenderLines();
      return { ok: true, by: by, counts: c };
    } catch (e) {
      st.textContent = String((e && e.message) || e);
      return { ok: false, error: st.textContent };
    } finally {
      _hcState.directing = false;
      btns.forEach(function (b) { b.disabled = false; });
    }
  }

  var HC_RANGES = {
    cardWidth: [65, 98], cardAspect: [55, 145], cardRadius: [0, 32], wmOpacity: [10, 100],
    wordsPerGroup: [1, 8], textScale: [50, 200], brollLead: [0, 2]
  };

  function hcGetConfig() {
    return {
      frameOn: _hcState.frameOn, cardWidth: _hcState.cardWidth, cardAspect: _hcState.cardAspect, cardRadius: _hcState.cardRadius,
      watermark: _hcState.watermark, wmOpacity: _hcState.wmOpacity, additive: _hcState.additive, wordsPerGroup: _hcState.wordsPerGroup,
      fontId: _hcState.fontId, textScale: _hcState.textScale, textLayers: _hcState.textLayers, brollOn: _hcState.brollOn, brollDir: _hcState.brollDir, brollLead: _hcState.brollLead, length: _hcState.length, outroOn: _hcState.outroOn,
      brollClips: hcScanBrollDir(_hcState.brollDir).length, fonts: Object.keys(HC_FONTS)
    };
  }

  function hcSetConfig(patch) {
    var next = {};
    Object.keys(patch || {}).forEach(function (k) {
      var v = patch[k];
      if (k === "frameOn" || k === "additive" || k === "brollOn" || k === "outroOn" || k === "textLayers") next[k] = !!v;
      else if (k === "watermark") next[k] = String(v == null ? "" : v);
      else if (k === "fontId") {
        if (!HC_FONTS[v]) throw new Error("Unknown fontId. Use one of: " + Object.keys(HC_FONTS).join(", "));
        next[k] = v;
      } else if (k === "brollDir") {
        v = String(v == null ? "" : v);
        if (v && !_hcfs.existsSync(v)) throw new Error("B-roll folder not found: " + v);
        next[k] = v;
      } else if (k === "length") {
        if (HC_LENGTHS.indexOf(v) < 0) throw new Error("length must be 0 for full length, -1 for auto, 15 or 30.");
      } else if (HC_RANGES[k]) {
        var n = Number(v);
        if (!isFinite(n)) throw new Error(k + " must be a number.");
        n = Math.max(HC_RANGES[k][0], Math.min(HC_RANGES[k][1], n));
        next[k] = k === "wordsPerGroup" ? Math.round(n) : n;
      } else throw new Error("Unknown Hopecore setting: " + k);
    });
    if (next.outroOn != null) { hcSetOutro(next.outroOn); delete next.outroOn; }
    Object.keys(next).forEach(function (k) { _hcState[k] = next[k]; });
    if (patch && patch.length != null) hcSetLength(patch.length);
    hcSavePrefs();
    hcSyncControls();
    hcRenderPreview();
    return hcGetConfig();
  }

  function hcUpdateLine(idx, patch) {
    var seg = currentSegments[idx];
    if (!seg) throw new Error("Line " + (idx + 1) + " doesn't exist.");
    var hc = hcCloneMeta(hcEnsureMeta(seg)), words = hcWordsOf(seg);
    if (patch.mode != null) {
      if (["normal", "black", "arc"].indexOf(patch.mode) < 0) throw new Error("mode must be normal, black or arc.");
      hc.mode = patch.mode;
    }
    if (patch.broll != null) hc.broll = !!patch.broll;
    if (hc.mode === "black") hc.broll = false;
    if (patch.keep != null) hc.cut = !!patch.keep;
    if (patch.zoom != null) hc.zoom = !!patch.zoom;
    (patch.words || []).forEach(function (p) {
      var w = hc.words[p.index - 1];
      if (!w) throw new Error("Line " + (idx + 1) + " has " + words.length + " words, so word " + p.index + " doesn't exist.");
      if (p.color != null) {
        if (!HC_COLORS[p.color]) throw new Error("color must be one of: " + HC_COLOR_KEYS.join(", "));
        w.color = p.color;
      }
      ["big", "italic", "underline", "tilt"].forEach(function (k) { if (p[k] != null) w[k] = !!p[k]; });
    });
    if (patch.mode != null || patch.broll != null || (patch.words || []).length) hc.by = "user";
    seg.hc = hc;
    return hc;
  }

  function initHopecore() {
    if (!$("tab-hopecore")) return;
    hcLoadPrefs();
    hcSyncControls();

    $("hcAutoAiBtn").addEventListener("click", function () { hcRunDirector("auto"); });
    $("hcAutoOfflineBtn").addEventListener("click", function () { hcRunDirector("offline"); });

    document.querySelectorAll("#hcLengthSeg .seg-btn").forEach(function (b) {
      b.addEventListener("click", function () { if (!_hcState.busy && !_hcState.directing) hcSetLength(+b.getAttribute("data-hclen")); });
    });
    $("hcOutroOn").addEventListener("change", function () {
      if (_hcState.busy || _hcState.directing) { this.checked = _hcState.outroOn; return; }
      hcSetOutro(this.checked);
    });
    $("hcPickBtn").addEventListener("click", function () { if (!_hcState.busy) hcPickLines("auto"); });
    $("hcLineKeep").addEventListener("change", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg) return;
      hcEnsureMeta(seg).cut = this.checked;
      try { rvCommit(); } catch (e) {}
      hcRenderLines();
    });
    $("hcLineZoom").addEventListener("change", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg) return;
      hcEnsureMeta(seg).zoom = this.checked;
      try { rvCommit(); } catch (e) {}
      hcRenderLines();
    });

    $("hcClearBtn").addEventListener("click", function () {
      currentSegments.forEach(function (s) { delete s.hc; });
      $("hcAiStatus").textContent = "Cleared Hopecore styling on all lines.";
      try { rvRender(); rvCommit(); } catch (e) {}
      hcRenderLines();
    });

    $("hcPlayPreviewBtn").addEventListener("click", hcTogglePlay);
    $("hcFrameGrabBtn").addEventListener("click", hcGrabFrame);

    $("hcFrameOn").addEventListener("change", function () {
      _hcState.frameOn = this.checked;
      $("hcFrameOpts").style.display = _hcState.frameOn ? "" : "none";
      hcSavePrefs(); hcRenderPreview();
    });
    $("hcCardW").addEventListener("input", function () {
      _hcState.cardWidth = +this.value;
      $("hcCardWVal").textContent = _hcState.cardWidth + "%";
      hcSavePrefs(); hcRenderPreview();
    });
    $("hcCardR").addEventListener("input", function () {
      _hcState.cardRadius = +this.value;
      $("hcCardRVal").textContent = _hcState.cardRadius + "%";
      hcSavePrefs(); hcRenderPreview();
    });
    $("hcWatermark").addEventListener("input", function () {
      _hcState.watermark = this.value;
      hcSavePrefs(); hcRenderPreview();
    });
    $("hcWmOpa").addEventListener("input", function () {
      _hcState.wmOpacity = +this.value;
      $("hcWmOpaVal").textContent = _hcState.wmOpacity + "%";
      hcSavePrefs(); hcRenderPreview();
    });

    $("hcAdditive").addEventListener("change", function () { _hcState.additive = this.checked; hcSavePrefs(); });
    $("hcWordsPer").addEventListener("change", function () {
      _hcState.wordsPerGroup = Math.max(1, Math.min(8, parseInt(this.value, 10) || 3));
      this.value = _hcState.wordsPerGroup;
      hcSavePrefs(); hcRenderPreview();
    });
    $("hcFont").addEventListener("change", function () { _hcState.fontId = this.value; hcSavePrefs(); hcRenderPreview(); });
    $("hcTextScale").addEventListener("input", function () {
      _hcState.textScale = +this.value;
      $("hcTextScaleVal").textContent = _hcState.textScale + "%";
      hcSavePrefs(); hcRenderPreview();
    });

    $("hcTextLayers").addEventListener("change", function () { _hcState.textLayers = this.checked; hcSavePrefs(); });
    $("hcBrollOn").addEventListener("change", function () {
      _hcState.brollOn = this.checked;
      hcSyncLength();
      hcSavePrefs();
    });
    $("hcBrollPickBtn").addEventListener("click", function () {
      var start = _hcState.brollDir || (typeof os !== "undefined" ? os.homedir() : "");
      try {
        var r = window.cep && window.cep.fs && (window.cep.fs.showOpenDialogEx
          ? window.cep.fs.showOpenDialogEx(false, true, "Choose a folder of B-roll video clips", start)
          : window.cep.fs.showOpenDialog(false, true, "Choose a folder of B-roll video clips", start));
        if (r && r.err === 0 && r.data && r.data[0]) {
          _hcState.brollDir = r.data[0];
          hcSavePrefs();
          hcSyncBrollSummary();
        }
      } catch (e) {}
    });
    $("hcBrollOpenBtn").addEventListener("click", function () {
      if (_hcState.brollDir) callJsx("ppOpenFolder('" + esc(_hcState.brollDir) + "')");
    });
    $("hcBrollLead").addEventListener("input", function () {
      _hcState.brollLead = parseFloat(this.value) || 0;
      $("hcBrollLeadVal").textContent = _hcState.brollLead.toFixed(2) + " s";
      hcSavePrefs();
    });

    document.querySelectorAll("#hcModeSeg .seg-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var seg = currentSegments[_hcState.selLine]; if (!seg) return;
        var hc = hcEnsureMeta(seg);
        hc.mode = b.getAttribute("data-hcmode");
        if (hc.mode === "black") hc.broll = false;
        hcCommitEdit();
      });
    });
    $("hcLineBroll").addEventListener("change", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg) return;
      var hc = hcEnsureMeta(seg);
      hc.broll = this.checked;
      hcCommitEdit();
    });
    document.querySelectorAll("#hcWordColors .hc-dot").forEach(function (d) {
      d.addEventListener("click", function () {
        var seg = currentSegments[_hcState.selLine]; if (!seg || _hcState.selWord < 0) return;
        var hc = hcEnsureMeta(seg);
        var w = hc.words[_hcState.selWord]; if (!w) return;
        w.color = d.getAttribute("data-hccol");
        hcCommitEdit();
      });
    });
    $("hcWordBig").addEventListener("click", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg || _hcState.selWord < 0) return;
      var w = hcEnsureMeta(seg).words[_hcState.selWord]; if (!w) return;
      w.big = !w.big;
      hcCommitEdit();
    });
    $("hcWordItalic").addEventListener("click", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg || _hcState.selWord < 0) return;
      var w = hcEnsureMeta(seg).words[_hcState.selWord]; if (!w) return;
      var next = !(w.italic || w.underline);
      w.italic = next; w.underline = next;
      hcCommitEdit();
    });
    $("hcWordTilt").addEventListener("click", function () {
      var seg = currentSegments[_hcState.selLine]; if (!seg || _hcState.selWord < 0) return;
      var w = hcEnsureMeta(seg).words[_hcState.selWord]; if (!w) return;
      w.tilt = !w.tilt;
      hcCommitEdit();
    });

    $("hcBuildBtn").addEventListener("click", hcBuildTimeline);
    $("hcStopBtn").addEventListener("click", function () { _hcState.cancel = true; });
  }

  function hcOpenForLine(idx) {
    if (typeof idx === "number" && idx >= 0 && idx < currentSegments.length) {
      _hcState.selLine = idx;
      _hcState.selWord = -1;
    }
    showPage("hopecore");
  }

  window.hcCloneMeta = hcCloneMeta;
  window.hcGetConfig = hcGetConfig;
  window.hcSetConfig = hcSetConfig;
  window.hcDirectGemini = hcDirectGemini;
  window.hcRunDirector = hcRunDirector;
  window.hcPickLines = hcPickLines;
  window.hcMapToShort = hcMapToShort;
  window.hcUpdateLine = hcUpdateLine;
  window.hcBuildTimeline = hcBuildTimeline;
  window.hcFrameSteps = hcFrameSteps;
  window.hcRenderLines = hcRenderLines;
  window.hcEnsureMeta = hcEnsureMeta;
  window.hcDirectOffline = hcDirectOffline;
  window.hcApplyDirectives = hcApplyDirectives;
  window.hcBuildCues = hcBuildCues;
  window.hcLayers = hcLayers;
  window.hcTextItems = hcTextItems;
  window.hcBuildBrollPlan = hcBuildBrollPlan;
  window.hcCardRect = hcCardRect;
  window.hcDrawFrameMatte = hcDrawFrameMatte;
  window.hcDrawCue = hcDrawCue;
  window.hcShow = hcShow;
  window.hcOpenForLine = hcOpenForLine;
  window.hcStopPlay = hcStopPlay;
  window.initHopecore = initHopecore;
})();
