var _csfs = cep_node.require("fs");
var _cspath = cep_node.require("path");

var CS_FONTS = {
  heavy:  { stack: ["Montserrat", "Avenir Next", "Arial Black", "Segoe UI Black", "Segoe UI", "Arial"], weight: 900 },
  bold:   { stack: ["Montserrat", "Avenir Next", "Helvetica Neue", "Segoe UI", "Arial"], weight: 800 },
  medium: { stack: ["Inter", "Helvetica Neue", "Segoe UI", "Arial"], weight: 500 },
  dm:     { stack: ["DM Sans", "Avenir Next", "Segoe UI", "Helvetica Neue", "Arial"], weight: 600 },
  script: { stack: ["Playball", "Snell Roundhand", "Segoe Script", "Brush Script MT", "cursive"], weight: 700 },
  impact: { stack: ["Impact", "Haettenschweiler", "Arial Black", "Segoe UI Black", "Arial"], weight: 400 },
  mono:   { stack: ["Courier New", "Menlo", "Consolas", "Courier"], weight: 700 },
  serif:  { stack: ["Georgia", "Times New Roman", "Times", "serif"], weight: 700, italic: true },
  rounded: { stack: ["Arial Rounded MT Bold", "Nunito", "Segoe UI", "Arial"], weight: 700 },
  italicLight: { stack: ["Helvetica Neue", "Inter", "Segoe UI", "Arial"], weight: 400, italic: true },
  italicHeavy: { stack: ["Helvetica Neue", "Inter", "Avenir Next", "Segoe UI", "Arial"], weight: 800, italic: true },
  condensed: { stack: ["Bebas Neue", "Oswald", "Anton", "Impact", "Haettenschweiler", "Arial Narrow", "Arial Black"], weight: 700 },
  didone: { stack: ["Playfair Display", "Didot", "Bodoni 72", "Bodoni MT", "Georgia", "Times New Roman", "serif"], weight: 700 },
  light:  { stack: ["Helvetica Neue", "Inter", "Segoe UI", "Arial"], weight: 400 },
  cfInter: { stack: ["SS Inter", "Inter", "Segoe UI", "Helvetica Neue", "Arial"], weight: 800 },
  cfInterTight: { stack: ["SS Inter Tight", "Inter Tight", "SS Inter", "Segoe UI", "Arial"], weight: 800 },
  cfMont: { stack: ["SS Montserrat", "Montserrat", "Segoe UI", "Arial"], weight: 800 },
  cfMont9: { stack: ["SS Montserrat", "Montserrat", "Segoe UI Black", "Arial Black"], weight: 900 },
  cfPoppins: { stack: ["SS Poppins", "Poppins", "Segoe UI", "Arial"], weight: 800 },
  cfPoppins6: { stack: ["SS Poppins", "Poppins", "Segoe UI", "Arial"], weight: 600 },
  cfJakarta: { stack: ["SS Plus Jakarta Sans", "Plus Jakarta Sans", "Segoe UI", "Arial"], weight: 800 },
  cfBebas: { stack: ["SS Bebas Neue", "Bebas Neue", "Oswald", "Impact", "Arial Narrow"], weight: 400 },
  cfAnton: { stack: ["SS Anton", "Anton", "Impact", "Haettenschweiler", "Arial Black"], weight: 400 },
  cfAntonIt: { stack: ["SS Anton", "Anton", "Impact", "Haettenschweiler", "Arial Black"], weight: 400, italic: true },
  cfArchivo: { stack: ["SS Archivo Black", "Archivo Black", "Arial Black", "Segoe UI Black"], weight: 400 },
  cfCaveat: { stack: ["SS Caveat", "Caveat", "Segoe Print", "Segoe Script", "cursive"], weight: 700 },
  cfPlayfair: { stack: ["SS Playfair Display", "Playfair Display", "Georgia", "Times New Roman", "serif"], weight: 700 },
  cfDmSerif: { stack: ["SS DM Serif Display", "DM Serif Display", "Georgia", "Times New Roman", "serif"], weight: 400 },
  cfBangers: { stack: ["SS Bangers", "Bangers", "Impact", "Arial Black"], weight: 400 },
  cfBarlow: { stack: ["SS Barlow Condensed", "Barlow Condensed", "Bahnschrift", "Arial Narrow", "Impact"], weight: 800 }
};
var CS_SI_SANS = ["SS Noto Sans Sinhala"], CS_SI_SERIF = ["SS Noto Serif Sinhala"], CS_SI_ABHAYA = ["SS Abhaya Libre"];
var CS_SI_SCALE = { "SS Noto Serif Sinhala": 1.05, "SS Abhaya Libre": 1.41 };
var CS_SINHALA = ["Iskoola Pota", "Nirmala UI", "Noto Sans Sinhala", "Sinhala Sangam MN", "Sinhala MN", "Noto Serif Sinhala"];

var CS_PLAIN_TEMPLATE = { id: "plainSub", name: "Plain subtitles", note: "White subtitle text with a black outline",
  chunk: 0, lines: 2, widthFrac: 0.86, x: 0.5, y: 0.88, align: "center", size: 0.048, font: "medium", caps: false,
  color: "#FFFFFF", accent: "#FFFFFF", keyword: null,
  stroke: { w: 0.14, color: "#000000" }, shadow: { blur: 0.06, y: 0.03, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "none" };

var CAPTION_TEMPLATES = [
  { id: "boldPop", name: "Bold Pop", note: "Hormozi style: heavy caps, one keyword in colour",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.075, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#F7D917", keyword: "color",
    stroke: { w: 0.13, color: "#000000" }, shadow: { blur: 0.1, y: 0.06, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "pop" },
  { id: "wordBox", name: "Word Box", note: "Active word on a coloured box, word by word",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.066, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#2F6BFF", keyword: null,
    stroke: { w: 0.08, color: "#000000" }, shadow: { blur: 0.08, y: 0.05, color: "rgba(0,0,0,0.5)" },
    perWord: "box", box: { r: 0.2, px: 0.16, py: 0.06 }, anim: "zoomIn" },
  { id: "karaokePastel", name: "Pastel Karaoke", note: "STYLE 01: navy words darken as they're spoken",
    chunk: 7, lines: 1, widthFrac: 0.86, x: 0.5, y: 0.88, align: "center", size: 0.05, font: "medium", caps: false,
    color: "#151727", accent: "#A47CED", upcoming: "#A8A3B8", keyword: null,
    stroke: null, shadow: null, perWord: "karaoke", anim: "fadeUp" },
  { id: "karaokeBright", name: "Bright Karaoke", note: "White words light up as they're spoken",
    chunk: 6, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.82, align: "center", size: 0.06, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#F7D917", upcoming: "rgba(255,255,255,0.42)", keyword: null,
    stroke: { w: 0.06, color: "rgba(0,0,0,0.85)" }, shadow: { blur: 0.12, y: 0.04, color: "rgba(0,0,0,0.55)" }, perWord: "karaoke", anim: "fadeUp" },
  { id: "scriptAccent", name: "Script Accent", note: "STYLE 03: clean white sans + one orange script word",
    chunk: 6, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.72, align: "center", size: 0.048, font: "medium", caps: false,
    color: "#FFFFFF", accent: "#F28C38", keyword: "script", kwScale: 1.45,
    stroke: null, shadow: { blur: 0.12, y: 0.03, color: "rgba(0,0,0,0.45)" }, perWord: "none", anim: "fadeUp" },
  { id: "yellowKeyword", name: "Yellow Keyword", note: "STYLE 02: left-aligned, one keyword in yellow",
    chunk: 10, lines: 4, widthFrac: 0.4, x: 0.54, y: 0.5, align: "left", size: 0.052, font: "dm", caps: false,
    color: "#EDEAE6", accent: "#F7C71E", keyword: "color",
    stroke: null, shadow: { blur: 0.1, y: 0.03, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "fadeUp" },
  { id: "mixedSize", name: "Mixed Size", note: "Editorial: small words, one huge keyword",
    chunk: 5, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.64, align: "center", size: 0.05, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: "big", kwScale: 2.1,
    stroke: null, shadow: { blur: 0.14, y: 0.05, color: "rgba(0,0,0,0.55)" }, perWord: "none", anim: "zoomIn" },
  { id: "marker", name: "Marker", note: "STYLE 03: keyword on a yellow highlight swipe",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.064, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#F7D917", keyword: "marker",
    stroke: null, shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.55)" }, perWord: "none", anim: "slideUp" },
  { id: "darkPill", name: "Dark Pill", note: "STYLE 01: white bold on a dark rounded chip",
    chunk: 5, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.8, align: "center", size: 0.05, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#A885E8", keyword: "color",
    stroke: null, shadow: null, pill: { fill: "#151727", r: 0.32, px: 0.42, py: 0.2, shadow: "rgba(0,0,0,0.35)" }, perWord: "none", anim: "pop" },
  { id: "gradientPill", name: "Gradient Pill", note: "STYLE 01: white text on the blue-violet-pink pill",
    chunk: 5, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.8, align: "center", size: 0.05, font: "heavy", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null,
    stroke: null, shadow: null, pill: { fill: ["#7FA0F5", "#A47CED", "#E98BC0"], r: 0.5, px: 0.5, py: 0.22, shadow: "rgba(164,124,237,0.45)" }, perWord: "none", anim: "pop" },
  { id: "cleanSub", name: "Clean Subtitle", note: "Classic film subtitle, soft shadow",
    chunk: 0, lines: 2, widthFrac: 0.78, x: 0.5, y: 0.9, align: "center", size: 0.042, font: "medium", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null,
    stroke: { w: 0.04, color: "rgba(0,0,0,0.6)" }, shadow: { blur: 0.12, y: 0.03, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "fade" },
  { id: "neonGlow", name: "Neon Glow", note: "White letters with a cyan neon glow",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.062, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#35F2FF", keyword: "color",
    stroke: null, shadow: { blur: 0.45, y: 0, color: "#00D9FF" }, glow: true, perWord: "none", anim: "fade" },
  { id: "hollowOutline", name: "Outline", note: "Hollow outlined caps, keyword filled in yellow",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.08, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#F7D917", keyword: "color", hollow: { w: 0.045 },
    stroke: null, shadow: { blur: 0.08, y: 0.04, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "zoomIn" },
  { id: "retroShadow", name: "Retro Shadow", note: "Yellow caps with a hard red drop shadow",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.075, font: "heavy", caps: true,
    color: "#FFE14D", accent: "#FFFFFF", keyword: "color",
    stroke: { w: 0.06, color: "#111111" }, shadow: { blur: 0, x: 0.07, y: 0.07, color: "#E63946" }, perWord: "none", anim: "pop" },
  { id: "newsBox", name: "News Box", note: "White caps on a red box, keyword in yellow",
    chunk: 4, lines: 2, widthFrac: 0.82, x: 0.5, y: 0.8, align: "center", size: 0.052, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#FFE600", keyword: "color",
    stroke: null, shadow: null, pill: { fill: "#E5262B", r: 0.1, px: 0.35, py: 0.16, shadow: "rgba(0,0,0,0.35)" }, perWord: "none", anim: "slideIn" },
  { id: "comicImpact", name: "Comic", note: "Tilted yellow Impact caps, thick black outline",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.085, font: "impact", caps: true,
    color: "#FFE600", accent: "#FFFFFF", keyword: "color", tilt: -3,
    stroke: { w: 0.16, color: "#000000" }, shadow: { blur: 0, x: 0.05, y: 0.07, color: "#000000" }, perWord: "none", anim: "bounce" },
  { id: "sunsetGradient", name: "Sunset Gradient", note: "Caps filled with a gold-to-pink gradient",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.075, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, gradient: ["#FFE29F", "#FF719A"],
    stroke: null, shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.55)" }, perWord: "none", anim: "zoomIn" },
  { id: "typewriter", name: "Typewriter", note: "Mono letters on black bars, like a terminal",
    chunk: 6, lines: 2, widthFrac: 0.82, x: 0.5, y: 0.85, align: "center", size: 0.042, font: "mono", caps: false,
    color: "#FFFFFF", accent: "#FFD400", keyword: "color",
    stroke: null, shadow: null, pill: { fill: "#000000", r: 0.05, px: 0.3, py: 0.14 }, perWord: "none", anim: "fade" },
  { id: "limeKaraoke", name: "Lime Karaoke", note: "Caps light up lime green as they're spoken",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.066, font: "heavy", caps: true,
    color: "#B6FF3B", accent: "#B6FF3B", upcoming: "#FFFFFF", keyword: null,
    stroke: { w: 0.08, color: "#000000" }, shadow: { blur: 0.08, y: 0.05, color: "rgba(0,0,0,0.5)" }, perWord: "karaoke", anim: "pop" },
  { id: "serifElegant", name: "Elegant Serif", note: "Cream italic serif, keyword in gold",
    chunk: 6, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.8, align: "center", size: 0.054, font: "serif", caps: false,
    color: "#F5EBDD", accent: "#E9C46A", keyword: "color",
    stroke: null, shadow: { blur: 0.14, y: 0.04, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "fadeUp" },
  { id: "sticker", name: "Sticker", note: "Dark text on a tilted white sticker",
    chunk: 4, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.75, align: "center", size: 0.054, font: "heavy", caps: false,
    color: "#111111", accent: "#2F6BFF", keyword: "color", tilt: -2,
    stroke: null, shadow: null, pill: { fill: "#FFFFFF", r: 0.3, px: 0.4, py: 0.18, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "bounce" },
  { id: "purpleBox", name: "Purple Box", note: "Rounded letters, active word on a purple box",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.066, font: "rounded", caps: false,
    color: "#FFFFFF", accent: "#8B5CF6", keyword: null,
    stroke: { w: 0.07, color: "rgba(0,0,0,0.8)" }, shadow: { blur: 0.08, y: 0.05, color: "rgba(0,0,0,0.5)" },
    perWord: "box", box: { r: 0.28, px: 0.16, py: 0.06 }, anim: "pop" },
  { id: "italicKicker", name: "Italic Kicker", note: "Small italic lead-in, last word huge bold italic (\"In the UAE\")",
    chunk: 3, lines: 3, widthFrac: 0.8, x: 0.5, y: 0.55, align: "centerLeft", size: 0.045, font: "italicLight", kwFont: "italicHeavy",
    caps: false, kwCaps: true, color: "#FFFFFF", accent: "#FFFFFF", keyword: "big", kwPick: "last", kwScale: 2.3, gap: 1.05, bigGap: 0.92,
    stroke: null, shadow: { blur: 0.25, y: 0.04, color: "rgba(0,0,0,0.45)" }, perWord: "none", anim: "fadeUp" },
  { id: "bigLastWord", name: "Big Last Word", note: "Small words, the last one big and bold (\"coincidence\")",
    chunk: 4, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.62, align: "center", size: 0.045, font: "medium", kwFont: "heavy",
    caps: false, kwCaps: false, color: "#FFFFFF", accent: "#FFFFFF", keyword: "big", kwPick: "last", kwScale: 2.0, gap: 1.1, bigGap: 0.95,
    stroke: null, shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "zoomIn" },
  { id: "serifStack", name: "Serif Stack", note: "Tiny caps around a stack of big serif words (\"know your numbers\")",
    chunk: 6, lines: 6, widthFrac: 0.7, x: 0.5, y: 0.6, align: "center", size: 0.03, font: "bold", kwFont: "didone",
    caps: true, kwCaps: false, color: "#F3E9DC", accent: "#F3E9DC", keyword: "big", kwPick: "auto", bigRun: 3, kwScale: 3.4, gap: 1.25, bigGap: 0.8,
    stroke: null, shadow: { blur: 0.2, y: 0.03, color: "rgba(0,0,0,0.4)" }, perWord: "none", anim: "fadeUp" },
  { id: "bracketText", name: "Bracket", note: "Light text in square brackets (\"[ here is how ]\")",
    chunk: 4, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.3, align: "center", size: 0.048, font: "light", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, wrap: ["[ ", " ]"],
    stroke: null, shadow: { blur: 0.2, y: 0.03, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "fade" },
  { id: "capsBigEnd", name: "Caps + Big End", note: "Small bold caps, last two words big (\"IN 2026\")",
    chunk: 6, lines: 4, widthFrac: 0.7, x: 0.5, y: 0.6, align: "centerLeft", size: 0.034, font: "bold", kwFont: "heavy",
    caps: true, color: "#FFFFFF", accent: "#FFFFFF", keyword: "big", kwPick: "last", bigRun: 2, bigTogether: true, kwScale: 2.4, gap: 1.15, bigGap: 0.95,
    stroke: null, shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "fadeUp" },
  { id: "blackBar", name: "Black Bar", note: "Yellow caps on a black lower-third bar",
    chunk: 5, lines: 2, widthFrac: 0.82, x: 0.5, y: 0.82, align: "center", size: 0.042, font: "heavy", caps: true,
    color: "#F5C518", accent: "#FFFFFF", keyword: null,
    stroke: null, shadow: null, pill: { fill: "#111111", r: 0.14, px: 0.45, py: 0.22, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "slideUp" },
  { id: "limeGlow", name: "Lime Glow", note: "Bold italic lime letters with a lime glow (\"Sliding Text\")",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.068, font: "italicHeavy", caps: false,
    color: "#B8FF3C", accent: "#FFFFFF", keyword: "color",
    stroke: null, shadow: { blur: 0.5, y: 0, color: "rgba(150,255,40,0.8)" }, glow: true, perWord: "none", anim: "slideIn" },
  { id: "trendyDuo", name: "Trendy Duo", note: "White first line, orange second line (\"Super Trendy\")",
    chunk: 5, lines: 2, minLines: 2, widthFrac: 0.84, x: 0.5, y: 0.74, align: "center", size: 0.058, font: "bold", caps: false,
    color: "#F4F4F4", accent: "#FF8A1F", keyword: null, lineColors: ["#F4F4F4", "#FF8A1F"], gap: 1.12,
    stroke: null, shadow: { blur: 0.35, y: 0, color: "rgba(255,140,40,0.45)" }, perWord: "none", anim: "fadeUp" },
  { id: "steelBlue", name: "Steel & Blue", note: "Heavy caps: silver line over a blue gradient line",
    chunk: 4, lines: 2, minLines: 2, widthFrac: 0.84, x: 0.5, y: 0.74, align: "center", size: 0.064, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, lineColors: [["#FFFFFF", "#A9B2BF"], ["#7FDBFF", "#1E6BFF"]], gap: 1.05,
    stroke: null, shadow: { blur: 0.3, y: 0.03, color: "rgba(30,107,255,0.5)" }, perWord: "none", anim: "slideUp" },
  { id: "pinkCondensed", name: "Pink Condensed", note: "Tall condensed caps in hot pink, soft glow (\"Smooth Fade\")",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.088, font: "condensed", caps: true,
    color: "#FF3D7F", accent: "#FFFFFF", keyword: "color",
    stroke: null, shadow: { blur: 0.4, y: 0, color: "rgba(255,61,127,0.6)" }, perWord: "none", anim: "fade" },
  { id: "heroItalic", name: "Hero Italic", note: "Bold italic serif, purple gradient and glow (\"Hero Text\")",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.07, font: "serif", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, gradient: ["#E7A0FF", "#7B2CFF"],
    stroke: null, shadow: { blur: 0.45, y: 0, color: "rgba(150,60,255,0.75)" }, perWord: "none", anim: "zoomIn" },
  { id: "shinyBlue", name: "Shiny Blue", note: "Bold letters in a light-to-deep blue gradient (\"Shiny Text\")",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.064, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, gradient: ["#9BEEFF", "#1296F3"],
    stroke: null, shadow: { blur: 0.35, y: 0, color: "rgba(18,150,243,0.6)" }, perWord: "none", anim: "pop" },
  { id: "yellowGlow", name: "Yellow Glow", note: "Heavy yellow letters with a warm glow, keyword in white",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.075, font: "heavy", caps: false,
    color: "#FFE81A", accent: "#FFFFFF", keyword: "color",
    stroke: null, shadow: { blur: 0.5, y: 0, color: "rgba(255,215,0,0.7)" }, glow: true, perWord: "none", anim: "pop" },
  { id: "appleClean", name: "Clean Apple", note: "Clean white semibold lines with a soft white glow",
    chunk: 6, lines: 2, widthFrac: 0.8, x: 0.5, y: 0.8, align: "center", size: 0.052, font: "dm", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, gap: 1.15,
    stroke: null, shadow: { blur: 0.4, y: 0, color: "rgba(255,255,255,0.35)" }, perWord: "none", anim: "fadeUp" },
  { id: "accentLine", name: "Accent Line", note: "Pink lead-in, one huge white word, purple tail",
    chunk: 4, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.62, align: "center", size: 0.042, font: "bold", kwFont: "heavy",
    caps: false, kwCaps: false, color: "#F06A9B", accent: "#FFFFFF", keyword: "big", kwPick: "middle", kwScale: 2.4,
    lineColors: ["#F06A9B", "#FFFFFF", "#A78BFA"], gap: 1.15, bigGap: 0.95,
    stroke: null, shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "zoomIn" },
  { id: "cascade", name: "Cascade", note: "Lines step left to right: pink, big orange, white",
    chunk: 4, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.62, align: "center", size: 0.042, font: "bold", kwFont: "heavy",
    caps: false, kwCaps: false, color: "#F06A9B", accent: "#FF8A3D", keyword: "big", kwPick: "middle", kwScale: 2.4,
    lineColors: ["#F06A9B", "#FF8A3D", "#FFFFFF"], lineDx: [-2.6, 0, 2.6], gap: 1.15, bigGap: 0.95,
    stroke: null, shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.5)" }, perWord: "none", anim: "slideIn" },
  { id: "blueBoxWord", name: "Blue Box Word", note: "Heavy white words, keyword on a blue box (\"Today's Brands\")",
    chunk: 4, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.064, font: "heavy", caps: false,
    color: "#FFFFFF", accent: "#3D5AFE", keyword: "boxed", kwText: "#FFFFFF",
    stroke: null, shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.55)" }, perWord: "none", anim: "pop" },
  { id: "pillPop", name: "Pill Pop", note: "Small lead words, keyword big on a tilted yellow pill, burst + swoosh",
    chunk: 3, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.05, font: "italicHeavy", kwFont: "italicHeavy",
    caps: false, kwCaps: false, color: "#FFFFFF", accent: "#FFC61A", keyword: "boxed", kwLine: true, kwScale: 1.7, kwText: "#141414",
    kwBoxR: 0.18, kwBoxPx: 0.3, kwBoxShadow: "rgba(0,0,0,0.3)", gap: 1.2, bigGap: 1.2, tilt: -4, swoosh: "#FFC61A", burst: "#FFC61A",
    stroke: null, shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "pop" },
  { id: "bluePop", name: "Blue Pop", note: "Small lead words, keyword big in a blue gradient with a swoosh",
    chunk: 3, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.05, font: "italicHeavy", kwFont: "italicHeavy",
    caps: false, kwCaps: false, color: "#FFFFFF", accent: "#2E8BFF", kwGrad: ["#6FD8FF", "#1460FF"], keyword: "big", kwScale: 1.8,
    gap: 1.15, bigGap: 1.0, tilt: -3, swoosh: "#2E8BFF",
    stroke: null, shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "zoomIn" },
  { id: "speedWord", name: "Speed Word", note: "Keyword big in a purple gradient with speed lines and a swoosh",
    chunk: 3, lines: 3, widthFrac: 0.84, x: 0.5, y: 0.7, align: "center", size: 0.05, font: "italicHeavy", kwFont: "italicHeavy",
    caps: false, kwCaps: false, color: "#FFFFFF", accent: "#A040FF", kwGrad: ["#EE9BFF", "#8A2BE2"], keyword: "big", kwScale: 1.8,
    kwSpeed: "#C77DFF", gap: 1.15, bigGap: 1.0, tilt: -3, swoosh: "#A040FF",
    stroke: null, shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "slideIn" },
  { id: "stickerDuo", name: "Sticker Duo", note: "Two tilted stickers: white line, then a blue line; burst + swoosh",
    chunk: 4, lines: 2, minLines: 2, widthFrac: 0.8, x: 0.5, y: 0.7, align: "center", size: 0.055, font: "heavy", caps: false,
    color: "#FFFFFF", accent: "#FFC61A", keyword: null, lineColors: ["#141414", "#FFFFFF"], tilt: -3, gap: 1.6,
    pill: { fill: "#FFFFFF", lines: ["#FFFFFF", "#1E7BFF"], r: 0.22, px: 0.4, py: 0.14, shadow: "rgba(0,0,0,0.35)" },
    burst: "#FFC61A", swoosh: "#FFC61A", swooshY: 0.95, stroke: null, shadow: null, perWord: "none", anim: "pop" },
  { id: "brushBanner", name: "Brush Banner", note: "White italic caps, keyword on a yellow brush stroke",
    chunk: 3, lines: 2, widthFrac: 0.84, x: 0.5, y: 0.72, align: "center", size: 0.062, font: "italicHeavy", kwFont: "italicHeavy",
    caps: true, color: "#FFFFFF", accent: "#FFC400", keyword: "boxed", kwBrush: true, kwText: "#141414", tilt: -4,
    stroke: { w: 0.05, color: "#000000" }, shadow: { blur: 0.15, y: 0.06, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "pop" }
];

var CS_CATEGORIES = [
  { id: "all", name: "All" }, { id: "classic", name: "Classic" }, { id: "clean", name: "Clean" }, { id: "bold", name: "Bold" },
  { id: "motion", name: "Motion" }, { id: "cinematic", name: "Cinematic" }, { id: "glow", name: "Glow" },
  { id: "social", name: "Social" }, { id: "trending", name: "Trending" }
];

function _cfLook(id, name, cat, note, o) {
  var t = { id: id, name: name, cat: cat, note: note,
    chunk: 5, lines: 2, widthFrac: 0.74, x: 0.5, y: 0.7, align: "center", size: 0.058, font: "cfInter", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, stroke: null,
    shadow: { blur: 0.1, y: 0.03, color: "rgba(0,0,0,0.75)" }, perWord: "none", anim: "fade", emph: "none", wbw: false,
    siFont: CS_SI_SANS };
  for (var k in o) t[k] = o[k];
  if (t.wbw && o.chunk == null) t.chunk = 4;
  if (!t.pill && t.gap == null) t.gap = 1.3;
  return t;
}
function _cfHero(o) {
  var t = { keyword: "big", kwPick: "middle", kwFit: 0.78, kwFont: "cfAnton", kwSiFont: CS_SI_ABHAYA, kwCaps: false,
    accent: "#FFD15C", kwMetal: "gold", kwGlow: "rgba(255,209,92,0.45)",
    chunk: 6, lines: 3, widthFrac: 0.92, y: 0.78, gap: 1.44, anim: "zoomIn" };
  for (var k in o) t[k] = o[k];
  return t;
}
var _CF_SILVER = ["#FFFFFF", "#9AA0AE"];
function _cfTrend(colour, anim, o) {
  var t = _cfHero({ font: "cfMont", kwFont: "cfMont", kwSiFont: CS_SI_SANS, accent: colour, kwMetal: null,
    kwGlow: _csRgba(colour, 0.7), kwFit: 0.82, gradient: _CF_SILVER, size: 0.06, gap: 1.3, anim: anim,
    shadow: { blur: 0.45, y: 0.07, color: "rgba(0,0,0,0.88)" } });
  for (var k in o) t[k] = o[k];
  return t;
}
var _CF_STEP = [-0.9, 0, 0.9];

[
  _cfLook("cfPeachPill", "Peach Word Pill", "clean", "Soft peach pill behind the spoken word",
    { perWord: "box", accent: "#FFB38A", box: { r: 0.28, px: 0.14, py: 0.04, text: "#1A0F0A" } }),
  _cfLook("cfHighlighter", "Yellow Highlighter", "clean", "Bold white words; the spoken one gets a yellow highlighter",
    { perWord: "box", accent: "#FFE14D", box: { r: 0.08, px: 0.1, py: 0.02, text: "#111111" },
      stroke: { w: 0.1, color: "#000000" }, shadow: { blur: 0, y: 0.04, color: "#000000" } }),
  _cfLook("cfNewsBar", "News Red Bar", "clean", "Breaking-news style: white words on a red bar",
    { anim: "fadeUp", caps: true, font: "cfBebas", pill: { fill: "#D7263D", r: 0.06, px: 0.32, py: 0.12 },
      shadow: { blur: 0.15, y: 0.06, color: "rgba(0,0,0,0.5)" } }),
  _cfLook("cfCreamSerif", "Cream Serif Fade", "clean", "Elegant cream serif lines that fade in",
    { font: "cfDmSerif", siFont: CS_SI_SERIF, color: "#FFF4E0", accent: "#FFF4E0",
      shadow: { blur: 0.18, y: 0.03, color: "rgba(0,0,0,0.8)" } }),
  _cfLook("cfMintUnderline", "Mint Underline", "clean", "A thick mint underline grows under the spoken word",
    { perWord: "underline", accent: "#3DF0B4", stroke: { w: 0.06, color: "rgba(0,0,0,0.6)" } }),
  _cfLook("cfTiltedSticker", "Tilted Sticker", "bold", "A tilted white sticker label that pops in",
    { wbw: true, anim: "pop", perWord: "color", color: "#111111", accent: "#7C3AED", shadow: null, tilt: -4,
      pill: { fill: "#FFFFFF", r: 0.22, px: 0.28, py: 0.12, shadow: "rgba(0,0,0,0.45)" } }),
  _cfLook("cfOneWordZoom", "One Word Zoom", "bold", "One huge word at a time, zooming in hard",
    { chunk: 1, anim: "zoomIn", size: 0.085, y: 0.6, font: "cfAnton", stroke: { w: 0.12, color: "#000000" } }),
  _cfLook("cfImpactSlam", "Impact Slam", "bold", "Each word slams onto the screen, one after another",
    { wbw: true, anim: "pop", perWord: "color", caps: true, font: "cfAnton", size: 0.072, accent: "#FFE14D",
      stroke: { w: 0.13, color: "#000000" }, shadow: { blur: 0.18, y: 0.08, color: "rgba(0,0,0,0.85)" } }),
  _cfLook("cfComicGrow", "Comic Grow", "bold", "Comic-book letters; the spoken word turns yellow and grows",
    { wbw: true, anim: "pop", perWord: "scale", font: "cfBangers", size: 0.066, accent: "#FFE14D",
      stroke: { w: 0.14, color: "#000000" }, shadow: { blur: 0, x: 0.03, y: 0.05, color: "#000000" } }),
  _cfLook("cfVioletBox", "Sliding Violet Box", "bold", "A violet box glides from word to word",
    { perWord: "box", accent: "#7C5CFF", box: { r: 0.22, px: 0.16, py: 0.06, text: "#FFFFFF" } }),
  _cfLook("cfCoralBounce", "Coral Bounce", "bold", "Words bounce in; the spoken one turns coral",
    { wbw: true, anim: "bounce", perWord: "color", accent: "#FF6B6B", font: "cfMont",
      stroke: { w: 0.12, color: "#000000" }, shadow: { blur: 0, y: 0.05, color: "#000000" } }),
  _cfLook("cfPeachFill", "Peach Fill-up", "motion", "Words fill with warm peach as they are said",
    { perWord: "karaoke", color: "#FFB38A", accent: "#FFB38A", upcoming: "rgba(255,255,255,0.6)",
      stroke: { w: 0.06, color: "rgba(0,0,0,0.55)" } }),
  _cfLook("cfTerminal", "Green Terminal Type", "motion", "Typed out on a dark terminal box with a green glow",
    { wbw: true, anim: "none", font: "cfInterTight", color: "#B6FFC8", accent: "#B6FFC8", glow: true,
      shadow: { blur: 0.3, y: 0, color: "#39FF88" }, pill: { fill: "rgba(8,14,10,0.82)", r: 0.14, px: 0.32, py: 0.14 } }),
  _cfLook("cfSkyRise", "Sky Blue Rise", "motion", "Each word rises in, white fading to sky blue",
    { wbw: true, anim: "fadeUp", font: "cfJakarta", size: 0.064, gradient: ["#FFFFFF", "#8EC5FF"] }),
  _cfLook("cfLavenderFloat", "Lavender Blur Float", "motion", "Dreamy lavender serif that floats in",
    { emph: "float", font: "cfPlayfair", siFont: CS_SI_SERIF, stroke: { w: 0.035, color: "rgba(60,30,120,0.7)" },
      shadow: { blur: 0.16, y: 0.03, color: "rgba(40,10,90,0.85)" } }),
  _cfLook("cfColourCycle", "Colour Cycle Swell", "motion", "Colours cycle; the spoken word swells",
    { perWord: "scale", wordColors: ["#FF5C7A", "#FFB13D", "#FFE14D", "#4DFF9A", "#3DC8FF", "#9B7CFF"],
      stroke: { w: 0.08, color: "#000000" } }),
  _cfLook("cfWarmGold", "Warm Gold Rise", "cinematic", "Warm gold lines that rise in",
    { anim: "fadeUp", font: "cfPoppins", siFont: CS_SI_ABHAYA, gradient: ["#FFE29A", "#E8963C"], accent: "#FFE29A",
      shadow: { blur: 0.12, y: 0.035, color: "rgba(120,50,0,0.6)" } }),
  _cfLook("cfGoldKeyWord", "Gold Key Word", "cinematic", "A big gold key word settles in, small lines around it",
    _cfHero({})),
  _cfLook("cfSteppedKeyWord", "Stepped Key Word", "cinematic", "Stepped lines with a peach-to-pink hero word",
    _cfHero({ anim: "fadeUp", kwMetal: null, kwGrad: ["#FFD3A8", "#FF5F8F"], accent: "#FF8FA0", kwSiFont: CS_SI_SANS,
      kwGlow: "rgba(255,95,143,0.4)", lineDx: _CF_STEP })),
  _cfLook("cfRedMarker", "Red Marker Swipe", "cinematic", "A red marker swipes behind the key word",
    _cfHero({ keyword: "marker", kwLine: true, anim: "fade", accent: "#E5262E", kwText: "#FFFFFF", kwMetal: null,
      kwGlow: null, kwSiFont: CS_SI_SANS, kwFit: 0.66 })),
  _cfLook("cfChromeTilt", "Chrome Tilt Up", "cinematic", "A chrome key word tilts up into place",
    _cfHero({ anim: "swing", kwMetal: "chrome", accent: "#E6EAF0", kwGlow: null, kwFont: "cfDmSerif",
      kwSiFont: CS_SI_SANS, shine: true })),
  _cfLook("cfGold3D", "Gold 3D Headline", "cinematic", "A huge slanted gold word with a 3D edge, small lines above and below",
    _cfHero({ size: 0.06, shadow: { blur: 0.08, y: 0.05, color: "rgba(0,0,0,0.9)" }, kwFit: 0.86, kwFont: "cfAntonIt",
      kwGlow: null, kwStroke: { w: 0.07, color: "#3A1C02" }, shine: true, gap: 1.38,
      kwDepth: { layers: 9, dx: 0.008, dy: 0.018, side: "#5A2E06" } })),
  _cfLook("cfChromeShine", "Chrome Shine", "cinematic", "Polished chrome letters with a shine",
    { metal: "chrome", shine: true, size: 0.064, stroke: { w: 0.04, color: "#151A24" },
      shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.85)" } }),
  _cfLook("cf3DGoldLean", "3D Gold Lean", "cinematic", "Thick 3D gold letters leaning into the scene",
    { anim: "zoomIn", emph: "float", metal: "gold", font: "cfAnton", size: 0.066, tilt: -3,
      depth: { layers: 7, dx: 0.008, dy: 0.016, side: "#7A4508" }, stroke: { w: 0.045, color: "#2A1600" },
      shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.85)" } }),
  _cfLook("cf3DSilver", "3D Silver Rise", "cinematic", "Carved 3D silver letters that rise up",
    { anim: "fadeUp", metal: "silver", font: "cfAnton", size: 0.064,
      depth: { layers: 6, dx: 0, dy: 0.016, side: "#3E4656" }, stroke: { w: 0.045, color: "#1B2230" },
      shadow: { blur: 0.12, y: 0.05, color: "rgba(0,0,0,0.85)" } }),
  _cfLook("cfIceGlow", "Ice Blue Glow", "glow", "Ice-blue text with an electric glow",
    { perWord: "scale", font: "cfMont", color: "#CFF8FF", accent: "#FFFFFF", glow: true,
      shadow: { blur: 0.32, y: 0, color: "#21C8FF" } }),
  _cfLook("cfPinkNeon", "Pink Neon Tube", "glow", "Pink neon-tube letters",
    { perWord: "color", color: "#FFD6F4", accent: "#FF3DCB", glow: true, shadow: { blur: 0.38, y: 0, color: "#FF3DCB" } }),
  _cfLook("cfOrangeBreath", "Orange Breathing Glow", "glow", "Warm orange glow that breathes",
    { emph: "breathe", color: "#FFE7CC", accent: "#FFE7CC", glow: true, shadow: { blur: 0.2, y: 0, color: "#FF8A3D" } }),
  _cfLook("cfColourSplit", "Colour Split Crackle", "glow", "Heavy capitals with a colour split",
    { font: "cfArchivo", caps: true, size: 0.064, split: { dx: 0.05, a: "#00F0FF", b: "#FF2E63" } }),
  _cfLook("cfOneWordFocus", "One Word Focus", "social", "One big word at a time",
    { chunk: 1, anim: "pop", size: 0.075, y: 0.62, stroke: { w: 0.1, color: "#000000" } }),
  _cfLook("cfSubtitleStrip", "Subtitle Strip", "social", "Classic subtitle strip at the bottom",
    { chunk: 0, anim: "none", shadow: null, size: 0.038, y: 0.84, widthFrac: 0.8,
      pill: { fill: "rgba(0,0,0,0.72)", r: 0.12, px: 0.3, py: 0.12 } }),
  _cfLook("cfSpeechBubble", "Speech Bubble Pop", "social", "Black text in a white speech bubble that pops",
    { anim: "pop", perWord: "color", color: "#111111", accent: "#7C5CFF", shadow: null,
      panel: { fill: "#FFFFFF", r: 0.5, px: 0.4, py: 0.16, tail: true, shadow: "rgba(0,0,0,0.3)" } }),
  _cfLook("cfBlueCursor", "Blue Cursor Reveal", "glow", "Words slide in one by one behind a glowing blue cursor",
    { wbw: true, anim: "slideIn", font: "cfMont",
      cursor: { color: "#8FF6FF", color2: "#2F6BFF", at: "end", w: 0.16, glow: 0.7 } }),
  _cfLook("cfElectricZoom", "Electric Blue Zoom", "glow", "Each word zooms in; the spoken one glows electric blue",
    { wbw: true, anim: "zoomIn", perWord: "color", font: "cfMont9", accent: "#4FB3FF", activeGlow: true }),
  _cfLook("cfPinkFall", "Pink Fall Bounce", "motion", "Words fall in and bounce; the spoken one turns pink",
    { wbw: true, anim: "drop", perWord: "color", font: "cfPoppins", accent: "#FF8FB1",
      shadow: { blur: 0.05, y: 0.05, color: "rgba(0,0,0,0.8)" } }),
  _cfLook("cfLimeStar", "Lime Star Pop", "glow", "Words pop in with a lime star twinkling at the end",
    { wbw: true, anim: "pop", perWord: "color", font: "cfPoppins", accent: "#D2FF4D", sparkle: "#C6FF3D" }),
  _cfLook("cfGradientType", "Gradient Type Box", "motion", "A pink-to-violet box and a white cursor follow each word as it is typed in",
    { wbw: true, anim: "none", perWord: "box", font: "cfMont", accent: "#C13DFF",
      box: { r: 0.1, px: 0.1, py: 0.03, text: "#FFFFFF", grad: ["#FF3DA5", "#7C4DFF"] },
      cursor: { color: "#FFFFFF", at: "active", w: 0.07, glow: 0.35 } }),
  _cfLook("cfHotType", "Hot Letter Type", "motion", "Typed out; each new word glows orange, then cools to white",
    { wbw: true, anim: "none", perWord: "color", font: "cfInterTight", accent: "#FF5A1F", activeGlow: true }),
  _cfLook("cfLimeBlueBox", "Lime Blue Box", "bold", "The spoken word springs into a lime-to-blue box",
    { perWord: "box", font: "cfPoppins", accent: "#B6FF3D",
      box: { r: 0.18, px: 0.12, py: 0.04, text: "#0B1020", grad: ["#C6FF3D", "#3DB8FF"] } }),
  _cfLook("cfGlassPill", "Blue Glass Pill", "social", "Pops in on a blue glass pill with a bright rim",
    { anim: "pop", font: "cfPoppins6", shadow: null,
      pill: { fill: "rgba(38,86,190,0.6)", r: 0.62, px: 0.42, py: 0.14, stroke: { color: "rgba(205,226,255,0.9)", w: 0.05 } } }),
  _cfLook("cfCyanBlock", "Cyan Block Word", "bold", "One word at a time in cyan capitals on a black block",
    { chunk: 1, anim: "pop", caps: true, font: "cfBarlow", size: 0.07, color: "#3DF5FF", accent: "#3DF5FF", glow: true,
      shadow: { blur: 0.22, y: 0, color: "rgba(61,245,255,0.7)" }, pill: { fill: "#04070A", r: 0.04, px: 0.24, py: 0.08 } }),
  _cfLook("cfWarmGlow", "Warm Colour Glow", "glow", "One big word at a time, glowing through warm colours",
    { chunk: 1, anim: "pop", font: "cfMont9", size: 0.074, wordColors: ["#FFD15C", "#FF9A3D", "#FF5A1F", "#FF3D6E"],
      glow: true, shadow: { blur: 0.35, y: 0, color: "rgba(255,120,40,0.75)" } }),
  _cfLook("cfHandwritten", "Handwritten Key Word", "cinematic", "The key word is written by hand in yellow between two bold lines",
    _cfHero({ anim: "fadeUp", font: "cfMont9", size: 0.06, shadow: { blur: 0.08, y: 0.04, color: "rgba(0,0,0,0.85)" },
      kwFont: "cfCaveat", kwSiFont: CS_SI_SANS, accent: "#FFD84D", kwMetal: null, kwGlow: null, kwFit: 0.6, gap: 1.4 })),
  _cfLook("cfFrosted", "Frosted Glass Line", "social", "White text on a frosted glass pill",
    { perWord: "color", accent: "#FFD15C", shadow: null, pill: { fill: "rgba(255,255,255,0.18)", r: 0.5, px: 0.4, py: 0.14 } }),
  _cfLook("cfPremium", "Premium Glow", "trending", "A huge violet key word with a soft matching glow; small silver lines stepped around it",
    _cfTrend("#8B3DFF", "zoomIn", { kwFit: 0.8, lineDx: _CF_STEP, shadow: { blur: 0.4, y: 0.07, color: "rgba(0,0,0,0.85)" } })),
  _cfLook("cfOverlayShine", "Overlay Shine", "cinematic", "Huge soft white letters with a raised gloss",
    _cfTrend("#FFFFFF", "zoomIn", { font: "cfPoppins", kwFont: "cfPoppins", kwFit: 0.86, gap: 1.26, color: "rgba(255,255,255,0.88)",
      gradient: null, kwGlow: "rgba(255,255,255,0.35)", shadow: { blur: 0.3, y: 0, color: "rgba(255,255,255,0.22)" } })),
  _cfLook("cfGlowStack", "Glow Stack", "trending", "Heavy silver lines stacked tight with deep shadows; a magenta key word glows",
    _cfTrend("#FF2BD6", "zoomIn", { font: "cfPoppins", kwFont: "cfPoppins", kwFit: 0.84, gap: 1.18,
      shadow: { blur: 0.5, y: 0.09, color: "rgba(0,0,0,0.92)" } })),
  _cfLook("cfCyanRise", "Cyan Rise", "trending", "A cyan key word glows and rises into place; silver lines above and below",
    _cfTrend("#1FCBFF", "fadeUp", {})),
  _cfLook("cfEmberWipe", "Ember Wipe", "trending", "An orange key word wipes in from the left; silver lines stepped around it",
    _cfTrend("#FF6B1A", "slideIn", { lineDx: _CF_STEP, gap: 1.32 })),
  _cfLook("cfLimeBurst", "Lime Burst", "trending", "A lime key word opens out from the middle with a bright glow",
    _cfTrend("#A6FF2E", "zoomIn", { kwFit: 0.86 })),
  _cfLook("cfRubyTilt", "Ruby Tilt", "trending", "A red key word swings up at an angle and lands straight; tight silver lines",
    _cfTrend("#FF2E5B", "swing", { gap: 1.24 })),
  _cfLook("cfOceanLift", "Ocean Lift", "trending", "A blue key word grows out of its line",
    _cfTrend("#2F7BFF", "slideUp", { lineDx: _CF_STEP })),
  _cfLook("cfGoldGlow", "Gold Glow", "trending", "A warm gold key word fades in softly",
    _cfTrend("#FFC21A", "fade", { kwFit: 0.78 }))
].forEach(function (t) { CAPTION_TEMPLATES.push(t); });

function csCategoryOf(tpl) { return tpl.cat || "classic"; }

function csLoadFonts(cb) {
  if (!document.fonts || !document.fonts.load) { if (cb) cb(); return; }
  var fams = [];
  Object.keys(CS_FONTS).forEach(function (k) {
    var r = CS_FONTS[k];
    if (/^SS /.test(r.stack[0])) fams.push((r.italic ? "italic " : "") + r.weight + " 40px \"" + r.stack[0] + "\"");
  });
  [CS_SI_SANS, CS_SI_SERIF, CS_SI_ABHAYA].forEach(function (s) { fams.push("700 40px \"" + s[0] + "\""); });
  var left = fams.length, done = false;
  var fin = function () { if (!done && --left <= 0) { done = true; if (cb) cb(); } };
  fams.forEach(function (f) {
    var txt = /Sinhala|Abhaya/.test(f) ? "අක" : "Ag";
    try { document.fonts.load(f, txt).then(fin, fin); } catch (e) { fin(); }
  });
  setTimeout(function () { if (!done) { done = true; if (cb) cb(); } }, 4000);
}

var HOOK_TEMPLATES = [
  { id: "posterStack", name: "Poster Stack", note: "Circled word, big serif, yellow banner, huge gradient last word",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.125, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 1, font: "condensed", size: 0.55, color: "#E8E8EC", caps: true, deco: "circle", decoColor: "#E8559A", dx: 1.6, lh: 1.25 },
      { take: 1, keep: 4, font: "didone", size: 1.35, color: "#F4F1EA", caps: false, title: true, lh: 0.95 },
      { take: "rest", font: "condensed", size: 0.42, color: "#141414", caps: true, deco: "banner", decoColor: "#FFD21F", tilt: -4, lh: 1.4, shadow: false },
      { take: 1, keep: 2, font: "condensed", size: 0.85, color: "#FFFFFF", caps: true, lh: 1.0 },
      { take: 1, keep: 5, font: "condensed", size: 1.75, gradient: ["#FFF34A", "#FFB000"], caps: true, deco: "underline", decoColor: "#D46CF0", lh: 1.15 }
    ] },
  { id: "mutePoster", name: "Mute Poster", note: "Cream card: huge yellow first word, black heavy caps",
    chunk: 0, lines: 6, widthFrac: 0.72, x: 0.5, y: 0.45, align: "center", size: 0.105, keyword: null, shadow: null, anim: "pop",
    panel: { fill: "#FAF6EE", r: 0.35, px: 0.9, py: 0.6, shadow: "rgba(0,0,0,0.35)" },
    tiers: [
      { take: 1, keep: 3, font: "heavy", size: 1.7, color: "#F5B800", caps: true, deco: "sparks", decoColor: "#111111", lh: 1.05 },
      { take: "rest", font: "heavy", size: 0.8, color: "#111111", caps: true, lh: 1.05 },
      { take: 1, keep: 2, font: "heavy", size: 1.2, color: "#111111", caps: true, lh: 1.05 }
    ] },
  { id: "ccBubble", name: "CC Bubble", note: "Dark speech bubble with a CC badge, white + yellow lines",
    chunk: 0, lines: 2, minLines: 2, widthFrac: 0.7, x: 0.5, y: 0.45, align: "centerLeft", size: 0.07, font: "bold", caps: true,
    color: "#FFFFFF", accent: "#F5C518", keyword: null, lineColors: ["#FFFFFF", "#F5C518"], gap: 1.15,
    stroke: null, shadow: null, panel: { fill: "#1C1C1C", r: 0.3, px: 0.55, py: 0.45, tail: true, shadow: "rgba(0,0,0,0.35)" },
    badge: { text: "CC", color: "#F5C518" }, perWord: "none", anim: "pop" },
  { id: "kickerHook", name: "Italic Kicker", note: "Small italic lead-in, last word huge bold italic",
    chunk: 0, lines: 3, widthFrac: 0.8, x: 0.5, y: 0.45, align: "centerLeft", size: 0.075, font: "italicLight", kwFont: "italicHeavy",
    caps: false, kwCaps: true, color: "#FFFFFF", accent: "#FFFFFF", keyword: "big", kwPick: "last", kwScale: 2.4, gap: 1.05, bigGap: 0.92,
    stroke: null, shadow: { blur: 0.25, y: 0.04, color: "rgba(0,0,0,0.45)" }, perWord: "none", anim: "zoomIn" },
  { id: "headlineBox", name: "Headline Box", note: "Black caps on a white card, keyword in red",
    chunk: 0, lines: 3, widthFrac: 0.66, x: 0.5, y: 0.2, align: "center", size: 0.078, font: "heavy", caps: true,
    color: "#111111", accent: "#E63946", keyword: "color",
    stroke: null, shadow: null, panel: { fill: "#FFFFFF", r: 0.25, px: 0.55, py: 0.4, shadow: "rgba(0,0,0,0.35)" }, perWord: "none", anim: "pop" },
  { id: "yellowBanner", name: "Yellow Banner", note: "Black caps on yellow bars",
    chunk: 0, lines: 3, widthFrac: 0.7, x: 0.5, y: 0.2, align: "center", size: 0.075, font: "heavy", caps: true,
    color: "#111111", accent: "#D62828", keyword: "color",
    stroke: null, shadow: null, pill: { fill: "#FFD400", r: 0.12, px: 0.35, py: 0.16, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "slideIn" },
  { id: "bigImpact", name: "Big Impact", note: "Huge white Impact caps, keyword in yellow",
    chunk: 0, lines: 3, widthFrac: 0.8, x: 0.5, y: 0.2, align: "center", size: 0.115, font: "impact", caps: true,
    color: "#FFFFFF", accent: "#FFE600", keyword: "color",
    stroke: { w: 0.12, color: "#000000" }, shadow: { blur: 0.1, y: 0.06, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "zoomIn" },
  { id: "twoTone", name: "Two-Tone", note: "White line, yellow line, black outline",
    chunk: 0, lines: 3, widthFrac: 0.74, x: 0.5, y: 0.2, align: "center", size: 0.09, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#FFD400", keyword: null, lineColors: ["#FFFFFF", "#FFD400"],
    stroke: { w: 0.1, color: "#000000" }, shadow: { blur: 0.1, y: 0.05, color: "rgba(0,0,0,0.6)" }, perWord: "none", anim: "drop" },
  { id: "neonHook", name: "Neon", note: "White letters with a pink neon glow",
    chunk: 0, lines: 3, widthFrac: 0.7, x: 0.5, y: 0.2, align: "center", size: 0.09, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#FF3CAC", keyword: "color",
    stroke: null, shadow: { blur: 0.5, y: 0, color: "#FF3CAC" }, glow: true, perWord: "none", anim: "fade" },
  { id: "redAlert", name: "Red Alert", note: "Tilted white caps on red, keyword marked yellow",
    chunk: 0, lines: 3, widthFrac: 0.7, x: 0.5, y: 0.2, align: "center", size: 0.075, font: "heavy", caps: true,
    color: "#FFFFFF", accent: "#FFE600", keyword: "marker", tilt: -3,
    stroke: null, shadow: null, pill: { fill: "#E5262B", r: 0.1, px: 0.35, py: 0.16, shadow: "rgba(0,0,0,0.35)" }, perWord: "none", anim: "pop" },
  { id: "darkCard", name: "Dark Card", note: "Clean white text on a dark glass card",
    chunk: 0, lines: 3, widthFrac: 0.62, x: 0.5, y: 0.2, align: "center", size: 0.072, font: "dm", caps: false,
    color: "#FFFFFF", accent: "#7CF29C", keyword: "color",
    stroke: null, shadow: null, panel: { fill: "rgba(17,17,24,0.86)", r: 0.3, px: 0.6, py: 0.45, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "fadeUp" },
  { id: "stickerHook", name: "Sticker", note: "Tilted white sticker, keyword in blue",
    chunk: 0, lines: 3, widthFrac: 0.68, x: 0.5, y: 0.2, align: "center", size: 0.075, font: "heavy", caps: false,
    color: "#111111", accent: "#2F6BFF", keyword: "color", tilt: 2,
    stroke: null, shadow: null, pill: { fill: "#FFFFFF", r: 0.3, px: 0.4, py: 0.18, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "bounce" },
  { id: "bigNo", name: "Big NO", note: "Huge first word, yellow tag on it, red banner, circled tail",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 5, font: "condensed", size: 2.6, gradient: ["#FFFFFF", "#BDBDC4"], caps: true, lh: 0.92 },
      { take: 1, keep: 2, font: "italicHeavy", size: 0.42, color: "#141414", caps: false, title: true, deco: "banner", decoColor: "#E9F52A", tilt: -8, float: true, dy: -0.4, dx: 1.4, shadow: false },
      { take: "rest", font: "condensed", size: 0.75, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#E3262B", lh: 1.4, shadow: false },
      { take: 1, keep: 1, font: "italicHeavy", size: 0.36, color: "#FFFFFF", caps: true, deco: "circle", decoColor: "#E3262B", lh: 1.5 }
    ] },
  { id: "limeNumber", name: "Lime Number", note: "Small kicker, big white word with a tag, huge glowing lime last word",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "condensed", size: 0.55, color: "#FFFFFF", caps: true, lh: 1.1 },
      { take: 1, keep: 4, font: "condensed", size: 1.45, gradient: ["#FFFFFF", "#C9C9CF"], caps: true, lh: 0.95 },
      { take: 1, keep: 1, font: "italicHeavy", size: 0.34, color: "#141414", caps: true, deco: "banner", decoColor: "#E9F52A", tilt: -6, float: true, dy: -0.3, dx: 0.4, shadow: false },
      { take: "rest", font: "condensed", size: 0.55, color: "#FFFFFF", caps: true, lh: 1.15 },
      { take: 1, keep: 5, font: "condensed", size: 2.1, gradient: ["#EEFF66", "#7BD21E"], caps: true, lh: 1.0, glow: "rgba(160,255,40,0.5)" }
    ] },
  { id: "focusArrow", name: "Focus Arrow", note: "Small caps, italic serif lines, last word on a yellow bar with a hand arrow",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.42, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "bold", size: 0.42, color: "#FFFFFF", caps: true, lh: 1.25 },
      { take: "rest", font: "serif", size: 0.95, color: "#F4F1EA", caps: true, lh: 1.05 },
      { take: 1, keep: 3, font: "serif", size: 1.0, color: "#151515", caps: true, deco: "banner", decoColor: "#E9F52A", lh: 1.5, shadow: false, arrow: "#E9F52A" }
    ] },
  { id: "scrollStopper", name: "Scroll Stopper", note: "Underlined italic lead-in, huge lime + white words, lime button",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 2, keep: 2, font: "italicHeavy", size: 0.5, color: "#FFFFFF", caps: true, deco: "underline", decoColor: "#E9F52A", lh: 1.4 },
      { take: "rest", font: "condensed", size: 1.5, caps: true, lineColors: ["#E9F52A", "#FFFFFF"], perLine: 1, lh: 0.95 },
      { take: 2, keep: 1, font: "heavy", size: 0.36, color: "#141414", caps: true, deco: "banner", decoColor: "#E9F52A", lh: 1.8, shadow: false }
    ] },
  { id: "ruleCard", name: "Rule Card", note: "Circled label, neon script word, white + red boxes",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 2, keep: 3, font: "rounded", size: 0.5, color: "#FFFFFF", caps: false, deco: "circle", decoColor: "#E3262B", lh: 1.7 },
      { take: 1, keep: 1, font: "script", size: 1.3, color: "#E9FBFF", glow: "#28C8FF", tilt: -12, float: true, dy: 0.8, dx: -2.4, shadow: false },
      { take: 1, keep: 4, font: "heavy", size: 1.05, color: "#E3262B", caps: true, deco: "banner", decoColor: "#FFFFFF", decoR: 0.12, lh: 1.45, shadow: false },
      { take: "rest", font: "heavy", size: 0.8, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#E3262B", decoR: 0.12, tilt: -3, lh: 1.45, shadow: false }
    ] },
  { id: "slashBlock", name: "Slash Block", note: "Black heavy stack over a tilted lime slab on a light card",
    chunk: 0, lines: 6, widthFrac: 0.6, x: 0.5, y: 0.45, align: "center", size: 0.13, keyword: null, shadow: null, anim: "pop",
    panel: { fill: "#F5F5F2", r: 0.15, px: 0.5, py: 0.5, shadow: "rgba(0,0,0,0.3)" },
    slab: { color: "#D4FF3A", tilt: 22, w: 0.5, h: 1.6, dx: -0.6 },
    tiers: [
      { take: 1, keep: 3, font: "heavy", size: 1.5, color: "#111111", caps: true, lh: 0.95 },
      { take: "rest", font: "heavy", size: 0.95, color: "#111111", caps: true, perLine: 1, lh: 0.95 }
    ] },
  { id: "knowWhen", name: "Know When", note: "Lime tag, heavy dark caps, last word on a purple box",
    chunk: 0, lines: 6, widthFrac: 0.74, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null, shadow: null, anim: "pop",
    panel: { fill: "#F3F3EF", r: 0.2, px: 0.8, py: 0.6, shadow: "rgba(0,0,0,0.3)" },
    tiers: [
      { take: 3, keep: 3, font: "dm", size: 0.48, color: "#141414", caps: false, deco: "banner", decoColor: "#C8F53A", decoR: 0.06, lh: 1.7 },
      { take: "rest", font: "heavy", size: 0.95, color: "#1A1A1A", caps: true, lh: 1.1 },
      { take: 1, keep: 2, font: "heavy", size: 0.95, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#6B5BFF", decoR: 0.05, lh: 1.35 }
    ] },
  { id: "pillLabel", name: "Pill Label", note: "Lime pill label over rounded white text, last word big",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.45)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "rounded", size: 0.45, color: "#141414", caps: false, title: true, deco: "banner", decoColor: "#D4FF3A", decoR: 0.5, lh: 1.8, shadow: false },
      { take: "rest", font: "rounded", size: 0.7, color: "#FFFFFF", caps: false, lh: 1.1 },
      { take: 1, keep: 2, font: "rounded", size: 1.35, color: "#FFFFFF", caps: false, lh: 1.0 }
    ] },
  { id: "glowSerif", name: "Glow Serif", note: "One huge glowing italic serif word, small white + pink lines",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.135, keyword: null,
    shadow: { blur: 0.2, y: 0.04, color: "rgba(0,0,0,0.45)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "serif", size: 1.9, color: "#FFFFFF", glow: "rgba(255,255,255,0.6)", lh: 1.05, shadow: false },
      { take: "rest", font: "bold", size: 0.45, color: "#FFFFFF", lh: 1.2 },
      { take: 1, keep: 1, font: "bold", size: 0.45, color: "#F06A9B", lh: 1.2 }
    ] },
  { id: "blueBoxHook", name: "Blue Box Headline", note: "Heavy dark words on a white card, keywords on blue boxes",
    chunk: 0, lines: 3, widthFrac: 0.7, x: 0.5, y: 0.45, align: "centerLeft", size: 0.08, font: "heavy", caps: false,
    color: "#111111", accent: "#3D5AFE", keyword: "boxed", kwText: "#FFFFFF", bigRun: 2, gap: 1.2,
    stroke: null, shadow: null, panel: { fill: "#FFFFFF", r: 0.15, px: 0.55, py: 0.45, shadow: "rgba(0,0,0,0.3)" }, perWord: "none", anim: "pop" },
  { id: "trendyHook", name: "Trendy Glow", note: "White line over an orange gradient line, warm glow",
    chunk: 0, lines: 2, minLines: 2, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.085, font: "bold", caps: false,
    color: "#FFFFFF", accent: "#FFFFFF", keyword: null, lineColors: ["#F4F4F4", ["#FFB347", "#FF6A00"]], gap: 1.1,
    stroke: null, shadow: { blur: 0.4, y: 0, color: "rgba(255,140,40,0.5)" }, perWord: "none", anim: "fadeUp" },
  { id: "stopScroll", name: "Stop Scrolling", note: "Big italic word, the rest on a tilted yellow pill, burst + swoosh",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "italicHeavy", size: 1.5, color: "#FFFFFF", caps: true, burst: "#FFB020", lh: 0.95 },
      { take: "rest", font: "italicHeavy", size: 0.85, color: "#141414", caps: true, deco: "banner", decoGrad: ["#FFD84A", "#FFA81F"], decoR: 0.35, tilt: -4, swoosh: "#FFB020", lh: 1.5, shadow: false }
    ] },
  { id: "watchNow", name: "Watch Now", note: "Big italic word, the rest on a white pill with a red play button",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "italicHeavy", size: 1.5, color: "#FFFFFF", caps: true, burst: "#FF4D5E", lh: 0.95 },
      { take: "rest", font: "italicHeavy", size: 0.7, color: "#141414", caps: true, deco: "banner", decoColor: "#FFFFFF", decoR: 0.45, icon: { type: "play", color: "#F0283C", size: 1.7, dy: -0.35 }, lh: 1.5, shadow: false }
    ] },
  { id: "secretRevealed", name: "Secret Revealed", note: "White italic lead-in, last word on a purple pill, burst + swoosh",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "italicHeavy", size: 0.8, color: "#FFFFFF", caps: true, burst: "#A55BFF", lh: 1.05 },
      { take: 1, keep: 3, font: "italicHeavy", size: 1.05, color: "#FFFFFF", caps: true, deco: "banner", decoGrad: ["#B26BFF", "#7A3CF0"], decoR: 0.3, tilt: -3, swoosh: "#9B5CFF", lh: 1.5, shadow: false }
    ] },
  { id: "changesAll", name: "Changes Everything", note: "Word, then a purple pill word on the same line, the rest below",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "italicHeavy", size: 1.0, color: "#FFFFFF", caps: true, lh: 1.45 },
      { take: 1, keep: 3, join: true, font: "italicHeavy", size: 1.0, color: "#FFFFFF", caps: true, deco: "banner", decoGrad: ["#B26BFF", "#7A3CF0"], decoR: 0.3, burst: "#A55BFF", burstSide: "r", lh: 1.45, shadow: false },
      { take: "rest", font: "italicHeavy", size: 1.0, color: "#FFFFFF", caps: true, swoosh: "#9B5CFF", lh: 1.05 }
    ] },
  { id: "needToSee", name: "Need To See", note: "Lead words, then a blue pill and the last word on one line",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 2, keep: 2, font: "italicHeavy", size: 0.9, color: "#FFFFFF", caps: true, lh: 1.1 },
      { take: "rest", font: "italicHeavy", size: 0.95, color: "#FFFFFF", caps: true, deco: "banner", decoGrad: ["#3AA0FF", "#1565F0"], decoR: 0.45, swoosh: "#2E8BFF", lh: 1.5, shadow: false },
      { take: 1, keep: 3, join: true, font: "italicHeavy", size: 0.95, color: "#FFFFFF", caps: true, burst: "#2E8BFF", burstSide: "r", lh: 1.5 }
    ] },
  { id: "thinkBigger", name: "Think Bigger", note: "Big italic word, the rest on a yellow box with a light bulb",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "italicHeavy", size: 1.25, color: "#FFFFFF", caps: true, lh: 1.0 },
      { take: "rest", font: "italicHeavy", size: 1.05, color: "#141414", caps: true, deco: "banner", decoGrad: ["#FFD84A", "#FFA81F"], decoR: 0.2, tilt: -3, icon: { type: "bulb", color: "#FFD43B", size: 1.3, dy: -0.3 }, lh: 1.5, shadow: false }
    ] },
  { id: "unlockIt", name: "Unlock", note: "Huge italic word, small line on a grey pill, purple padlock",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "italicHeavy", size: 1.5, color: "#FFFFFF", caps: true, icon: { type: "lock", color: "#8C4DFF", size: 0.9, dy: 0.3 }, lh: 1.0 },
      { take: "rest", font: "bold", size: 0.5, color: "#2A2A33", caps: true, deco: "banner", decoColor: "#E4E4EA", decoR: 0.5, burst: "#8C4DFF", burstSide: "r", lh: 1.6, shadow: false }
    ] },
  { id: "nextLevel", name: "Next Level", note: "Small italic word, the rest on a blue pill with up chevrons",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.06, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "italicHeavy", size: 0.75, color: "#FFFFFF", caps: true, lh: 1.15 },
      { take: "rest", font: "italicHeavy", size: 1.0, color: "#FFFFFF", caps: true, deco: "banner", decoGrad: ["#3AA0FF", "#1565F0"], decoR: 0.4, icon: { type: "chevrons", color: "#2E8BFF", size: 1.1, dy: -0.75 }, swoosh: "#2E8BFF", lh: 1.5, shadow: false }
    ] },
  { id: "brushStop", name: "Brush Stop", note: "Yellow and red brush strokes, tilted, burst",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.06, color: "rgba(0,0,0,0.6)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "italicHeavy", size: 1.15, color: "#141414", caps: true, deco: "banner", brush: true, decoColor: "#FFC400", tilt: -5, burst: "#FFC400", lh: 1.3, shadow: false },
      { take: "rest", font: "italicHeavy", size: 0.95, color: "#FFFFFF", caps: true, deco: "banner", brush: true, decoColor: "#E3262B", tilt: -5, swoosh: "#FFC400", lh: 1.35, shadow: false }
    ] },
  { id: "goldChanges", name: "Gold Glow", note: "Words on black slanted boxes, middle word in glowing gold",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null, tilt: -4,
    shadow: { blur: 0.2, y: 0.06, color: "rgba(0,0,0,0.6)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "heavy", size: 0.8, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#111111", skew: 0.18, lh: 1.3, shadow: false },
      { take: 1, keep: 4, font: "heavy", size: 1.35, gradient: ["#FFE36A", "#FF9F0A"], caps: true, glow: "rgba(255,170,30,0.55)", lh: 1.0 },
      { take: "rest", font: "heavy", size: 0.8, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#111111", skew: 0.18, swoosh: "#FFB020", lh: 1.4, shadow: false }
    ] },
  { id: "crownBigger", name: "Crown Box", note: "White word on a black box with a crown, the rest on a yellow brush",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.06, color: "rgba(0,0,0,0.6)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 2, font: "heavy", size: 1.1, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#111111", skew: 0.15, icon: { type: "crown", color: "#FFD21F", size: 1.0, dy: -0.75, dx: -0.4 }, lh: 1.35, shadow: false },
      { take: "rest", font: "heavy", size: 1.2, color: "#141414", caps: true, deco: "banner", brush: true, decoColor: "#FFC400", tilt: -3, swoosh: "#FFC400", lh: 1.45, shadow: false }
    ] },
  { id: "redPlay", name: "Red Play", note: "White word on a black box, the rest on red with a play button",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null, tilt: -4,
    shadow: { blur: 0.2, y: 0.06, color: "rgba(0,0,0,0.6)" }, anim: "pop",
    tiers: [
      { take: 1, keep: 3, font: "heavy", size: 1.2, color: "#FFFFFF", caps: true, deco: "banner", decoColor: "#111111", skew: 0.15, lh: 1.3, shadow: false },
      { take: "rest", font: "heavy", size: 0.9, color: "#111111", caps: true, deco: "banner", decoColor: "#E3262B", skew: 0.15, icon: { type: "play", color: "#E3262B", size: 1.8, dy: -0.4 }, lh: 1.35, shadow: false }
    ] },
  { id: "stickerBlue", name: "Sticker Blue", note: "White sticker, then a big blue sticker; burst + swoosh",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 0.85, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.3, tilt: -3, dx: -0.4, burst: "#FFC61A", lh: 1.3, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.45, color: "#FFFFFF", deco: "banner", decoGrad: ["#36A2FF", "#1560F0"], decoR: 0.25, tilt: -3, swoosh: "#FFC61A", lh: 1.55, shadow: false }
    ] },
  { id: "stickerRed", name: "Sticker Play", note: "White sticker, then a big red sticker with a play button",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 0.85, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.3, tilt: -3, dx: -0.4, burst: "#FF3B4E", burstSide: "r", lh: 1.3, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.45, color: "#FFFFFF", deco: "banner", decoGrad: ["#FF4B4B", "#D81B2B"], decoR: 0.25, tilt: -3, icon: { type: "play", color: "#FF2D3D", size: 1.1 }, swoosh: "#FF3B4E", lh: 1.55, shadow: false }
    ] },
  { id: "stickerGreen", name: "Sticker Up", note: "White sticker, then a big green sticker with an up arrow",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 0.85, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.3, tilt: -3, dx: -0.4, lh: 1.3, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.4, color: "#FFFFFF", deco: "banner", decoGrad: ["#3CC85A", "#16952F"], decoR: 0.25, tilt: -3, icon: { type: "up", color: "#2ECC40", size: 1.0, dy: -0.45 }, swoosh: "#2ECC40", lh: 1.55, shadow: false }
    ] },
  { id: "stickerPink", name: "Sticker Lock", note: "White sticker, then a big pink sticker with a padlock",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 0.85, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.3, tilt: -3, dx: -0.4, burst: "#FF3B7F", burstSide: "r", lh: 1.3, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.45, color: "#FFFFFF", deco: "banner", decoGrad: ["#FF5C97", "#E8175D"], decoR: 0.25, tilt: -3, icon: { type: "lock", color: "#FF3B7F", size: 1.0 }, swoosh: "#FF3B7F", lh: 1.55, shadow: false }
    ] },
  { id: "stickerYellow", name: "Sticker Wait", note: "White sticker, then a big yellow sticker with an hourglass",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 0.85, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.3, tilt: -3, dx: -0.4, lh: 1.3, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.45, color: "#141414", deco: "banner", decoGrad: ["#FFD84A", "#FFB01F"], decoR: 0.25, tilt: -3, icon: { type: "hourglass", color: "#FFB01F", size: 1.0, dy: -0.4 }, swoosh: "#2A2A2A", lh: 1.55, shadow: false }
    ] },
  { id: "stickerPurple", name: "Sticker Secret", note: "Purple sticker, then a big white sticker; purple burst",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.2, y: 0.05, color: "rgba(0,0,0,0.5)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "heavy", size: 1.0, color: "#FFFFFF", deco: "banner", decoGrad: ["#9D5CFF", "#7A3CF0"], decoR: 0.25, tilt: -3, dx: -0.3, burst: "#9D5CFF", burstSide: "r", lh: 1.35, shadow: false },
      { take: 1, keep: 3, font: "heavy", size: 1.45, color: "#141414", deco: "banner", decoColor: "#FFFFFF", decoR: 0.25, tilt: -2, swoosh: "#9D5CFF", lh: 1.55, shadow: false }
    ] },
  { id: "leadPill", name: "Lead + Pill", note: "Small lead words, big last word on a tilted yellow pill",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "italicHeavy", size: 0.75, color: "#FFFFFF", dx: -0.6, lh: 1.15 },
      { take: 1, keep: 3, font: "italicHeavy", size: 1.15, color: "#141414", deco: "banner", decoGrad: ["#FFD84A", "#FFB01F"], decoR: 0.3, tilt: -4, burst: "#FFB020", burstSide: "r", swoosh: "#FFB020", lh: 1.55, shadow: false }
    ] },
  { id: "leadBlue", name: "Lead + Blue Word", note: "Small lead words, big last word in a blue gradient, swoosh",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "italicHeavy", size: 0.75, color: "#FFFFFF", lh: 1.1 },
      { take: 1, keep: 3, font: "italicHeavy", size: 1.4, gradient: ["#6FD8FF", "#1460FF"], swoosh: "#2E8BFF", tilt: -3, lh: 1.25 }
    ] },
  { id: "leadSpeed", name: "Lead + Speed Word", note: "Small lead words, big purple gradient word with speed lines",
    chunk: 0, lines: 6, widthFrac: 0.8, x: 0.5, y: 0.45, align: "center", size: 0.12, keyword: null,
    shadow: { blur: 0.25, y: 0.05, color: "rgba(0,0,0,0.55)" }, anim: "pop",
    tiers: [
      { take: "rest", font: "italicHeavy", size: 0.75, color: "#FFFFFF", lh: 1.1 },
      { take: 1, keep: 3, font: "italicHeavy", size: 1.4, gradient: ["#EE9BFF", "#8A2BE2"], speed: "#C77DFF", swoosh: "#A040FF", tilt: -3, lh: 1.25 }
    ] }
];
function csHookById(id) { for (var i = 0; i < HOOK_TEMPLATES.length; i++) if (HOOK_TEMPLATES[i].id === id) return HOOK_TEMPLATES[i]; return null; }

function csTemplateById(id) { for (var i = 0; i < CAPTION_TEMPLATES.length; i++) if (CAPTION_TEMPLATES[i].id === id) return CAPTION_TEMPLATES[i]; return null; }

var _CS_SI = /[඀-෿]/;
var _CS_STOP = /^(the|a|an|and|or|but|to|of|in|on|at|for|is|it|its|this|that|with|as|be|are|was|i|you|we|he|she|they|my|your|our|so|if|do|not|can|just|me|im|i'm|it's|from|by|up|out|all|get|got|have|has|had|will|would)$/i;

function csPickKeyword(words) {
  if (words.length < 2) return -1;
  var best = -1, bestLen = 0;
  for (var i = 0; i < words.length; i++) {
    var bare = words[i].replace(/[^\w඀-෿']/g, "");
    if (bare.length < 3 || _CS_STOP.test(bare)) continue;
    if (bare.length >= bestLen) { best = i; bestLen = bare.length; }
  }
  return best;
}

function csKeywordsFor(words, tpl) {
  if (!tpl.keyword || !words.length) return -1;
  var run = Math.max(1, Math.min(tpl.bigRun || 1, words.length - 1 || 1));
  if (tpl.kwPick === "last") {
    if (words.length < 2) return tpl.bigRun ? [0] : -1;
    var out = []; for (var i = words.length - run; i < words.length; i++) out.push(i); return out;
  }
  var k = csPickKeyword(words);
  if (tpl.kwPick === "middle" && words.length >= 3) {
    var mk = csPickKeyword(words.slice(1, -1));
    k = mk >= 0 ? mk + 1 : Math.floor(words.length / 2);
  }
  if (k < 0) return -1;
  if (run === 1) return k;
  var st = Math.max(0, Math.min(k - run + 1, words.length - run)), list = [];
  for (var j = st; j < st + run; j++) list.push(j);
  return list;
}

function _csQuote(stack) { return stack.map(function (f) { return /^(cursive|serif|sans-serif)$/.test(f) ? f : "\"" + f + "\""; }).join(", "); }

function _csFontFor(word, role, tpl, opt) {
  var kwRole = role !== "normal" && role !== "script" && tpl.kwFont;
  var r = CS_FONTS[role === "script" ? "script" : kwRole ? tpl.kwFont : tpl.font] || CS_FONTS.medium;
  if (_CS_SI.test(word)) {
    if ((kwRole || role === "accent") && opt.siKwFonts && opt.siKwFonts.length)
      return { stack: opt.siKwFonts, weight: Math.min(r.weight, 700), si: true, legacy: !!opt.siKwLegacy };
    var tSi = role !== "normal" && tpl.kwSiFont ? tpl.kwSiFont : tpl.siFont;
    if (tSi && !opt.siLegacy && opt.siFonts && opt.siFonts[0] === CS_SINHALA[0])
      return { stack: tSi.concat(opt.siFonts), weight: Math.min(r.weight, 700), si: true, legacy: false, scale: CS_SI_SCALE[tSi[0]] || 1 };
    return { stack: opt.siFonts, weight: Math.min(r.weight, 700), si: true, legacy: !!opt.siLegacy };
  }
  var stack = r.stack;
  var own = role === "script" || kwRole;
  if (opt.enFamily && !own) stack = [opt.enFamily].concat(stack);
  return { stack: stack, weight: r.weight, si: false, italic: !!r.italic && (own || !opt.enFamily) };
}

function csLayout(ctx, words, kw, tpl, W, H, opt) {
  var base = Math.min(W, H) * tpl.size * (opt.scale || 1);
  var maxW = W * tpl.widthFrac;
  var shrink = 1, lay = null;
  for (var attempt = 0; attempt < 8; attempt++) {
    lay = _csTryLayout(ctx, words, kw, tpl, W, H, opt, base * shrink, maxW);
    var nk = kw instanceof Array ? kw.length : (kw >= 0 ? 1 : 0);
    var limit = (tpl.keyword === "big" || tpl.kwLine) && nk ? Math.max(tpl.lines, nk + 2) : tpl.lines;
    if (lay.lineCount <= limit && lay.maxLine <= maxW) break;
    shrink *= 0.9;
  }
  return lay;
}

function _csKw1(kw) { return kw instanceof Array ? (kw.length ? kw[0] : -1) : kw; }
function _csIsKw(kw, i) { return kw instanceof Array ? kw.indexOf(i) >= 0 : i === kw; }
function _csTryLayout(ctx, words, kw, tpl, W, H, opt, base, maxW) {
  var items = words.map(function (t, i) {
    var role = _csIsKw(kw, i) ? (tpl.keyword || "normal") : "normal";
    var size = base * ((role === "script" || role === "big" || (role === "boxed" && tpl.kwLine)) ? (tpl.kwScale || 1) : 1);
    var f = _csFontFor(t, role, tpl, opt);
    if (f.scale) size *= f.scale;
    var capsHere = role !== "normal" && tpl.kwCaps != null ? tpl.kwCaps : tpl.caps;
    var shown = (capsHere && !f.si) ? t.toUpperCase() : t;
    if (f.si && f.legacy && typeof unicodeToFM === "function") shown = unicodeToFM(shown);
    if (tpl.wrap) { if (i === 0) shown = tpl.wrap[0] + shown; if (i === words.length - 1) shown += tpl.wrap[1]; }
    var font = (role === "script" || f.italic ? "italic " : "") + f.weight + " " + Math.round(size) + "px " + _csQuote(f.stack);
    ctx.font = font;
    var mw = ctx.measureText(shown).width;
    if (tpl.kwFit && role !== "normal" && mw > 0) {
      var fit = Math.min(W, H) * tpl.kwFit * (opt.scale || 1);
      size = Math.min(base * (tpl.kwMax || 4.5), size * fit / mw);
      font = (role === "script" || f.italic ? "italic " : "") + f.weight + " " + Math.round(size) + "px " + _csQuote(f.stack);
      ctx.font = font;
      mw = ctx.measureText(shown).width;
    }
    return { idx: i, text: shown, font: font, size: size, w: mw, role: role };
  });
  var space = base * (tpl.perWord === "scale" ? 0.3 + ((tpl.actScale || 1.18) - 1) * 2.2 : 0.3);
  var groups = [];
  if ((tpl.keyword === "big" || tpl.kwLine) && _csKw1(kw) >= 0) {
    var cur0 = [];
    items.forEach(function (it, i) {
      if (_csIsKw(kw, i)) {
        if (cur0.length) groups.push(cur0); cur0 = [];
        var lastG = groups[groups.length - 1];
        if (tpl.bigTogether && i > 0 && _csIsKw(kw, i - 1) && lastG) lastG.push(it); else groups.push([it]);
      }
      else cur0.push(it);
    });
    if (cur0.length) groups.push(cur0);
  } else groups.push(items);
  var lines = [];
  groups.forEach(function (g) {
    var cur = [], width = 0;
    g.forEach(function (it) {
      var add = (cur.length ? space : 0) + it.w;
      if (cur.length && width + add > maxW) { lines.push(cur); cur = [it]; width = it.w; }
      else { cur.push(it); width += add; }
    });
    if (cur.length) lines.push(cur);
  });
  if (tpl.minLines === 2 && lines.length === 1 && lines[0].length >= 2) lines = [lines[0].slice(0, 1), lines[0].slice(1)];
  if (lines.length === 2 && tpl.keyword !== "big" && !tpl.kwLine) {
    var all = lines[0].concat(lines[1]), bestCut = lines[0].length, bestDiff = 1e9;
    for (var c = 1; c < all.length; c++) {
      var a = _csLineW(all.slice(0, c), space), b = _csLineW(all.slice(c), space);
      if (a <= maxW && b <= maxW && Math.abs(a - b) < bestDiff) { bestDiff = Math.abs(a - b); bestCut = c; }
    }
    lines = [all.slice(0, bestCut), all.slice(bestCut)];
  }
  var gap = tpl.gap || (tpl.pill ? 1.55 : 1.2);
  var lineInfo = lines.map(function (l) {
    var hMax = 0, big = false; l.forEach(function (it) { hMax = Math.max(hMax, it.size); if (it.role === "big" || (tpl.kwLine && it.role !== "normal")) big = true; });
    return { items: l, w: _csLineW(l, space), h: hMax * (big && tpl.bigGap ? tpl.bigGap : gap) };
  });
  var blockH = lineInfo.reduce(function (s, l) { return s + l.h; }, 0);
  var top = H * tpl.y - blockH / 2;
  if (blockH < H * 0.92) top = Math.max(H * 0.04, Math.min(top, H * 0.96 - blockH));
  var out = [], maxLine = 0, blockW = 0;
  lineInfo.forEach(function (l) { blockW = Math.max(blockW, l.w); });
  var badgeW = tpl.badge ? base * 1.9 : 0;
  lineInfo.forEach(function (l, li) {
    maxLine = Math.max(maxLine, l.w);
    var x = tpl.align === "left" ? W * tpl.x
      : tpl.align === "centerLeft" ? W * tpl.x - blockW / 2 + badgeW / 2
      : W * tpl.x - l.w / 2;
    if (tpl.lineDx) x += (tpl.lineDx[Math.min(li, tpl.lineDx.length - 1)] || 0) * base;
    var cy = top + l.h / 2;
    l.x = x; l.cy = cy;
    l.items.forEach(function (it) { it.line = li; it.x = x; it.cy = cy; x += it.w + space; out.push(it); });
    top += l.h;
  });
  out.sort(function (p, q) { return p.idx - q.idx; });
  return { words: out, lines: lineInfo, lineCount: lines.length, maxLine: maxLine + badgeW, base: base, badgeW: badgeW };
}
function _csLineW(l, space) { var w = 0; l.forEach(function (it, i) { w += (i ? space : 0) + it.w; }); return w; }

function _csRound(ctx, x, y, w, h, r) {
  r = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

var _CS_METALS = {
  gold: [[0, "#FFF6CC"], [0.42, "#FFD45C"], [0.5, "#E9A93A"], [0.72, "#C27A1E"], [1, "#FFE08A"]],
  chrome: [[0, "#FFFFFF"], [0.44, "#DDE2EA"], [0.5, "#6F7888"], [0.62, "#B9C1CE"], [1, "#F5F7FA"]],
  silver: [[0, "#FAFBFC"], [0.48, "#C9CED6"], [0.52, "#9AA1AD"], [1, "#E6E9EE"]]
};
function _csMetal(ctx, cy, s, kind) {
  var g = ctx.createLinearGradient(0, cy - s * 0.5, 0, cy + s * 0.5);
  (_CS_METALS[kind] || _CS_METALS.gold).forEach(function (st) { g.addColorStop(st[0], st[1]); });
  return g;
}
function _csShine(ctx, it, s) {
  var x0 = it.x + it.w * 0.15, g = ctx.createLinearGradient(x0, it.cy - s * 0.5, x0 + s * 0.9, it.cy + s * 0.5);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.45, "rgba(255,255,255,0)");
  g.addColorStop(0.5, "rgba(255,255,255,0.95)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,0)");
  return g;
}

function _csRgba(c, a) {
  var m = /^#([0-9a-f]{6})$/i.exec(c || "");
  if (!m) return c;
  var n = parseInt(m[1], 16);
  return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
}
function _csBurst(ctx, x, y, s, side, color, p) {
  if (p <= 0) return;
  var e = _csE.outCubic(p);
  ctx.save();
  ctx.strokeStyle = color; ctx.lineCap = "round"; ctx.lineWidth = s * 0.085;
  ctx.globalAlpha *= Math.min(1, p * 2.5);
  [[-172, 0.36], [-130, 0.46], [-88, 0.36]].forEach(function (k) {
    var a = (side > 0 ? -180 - k[0] : k[0]) * Math.PI / 180, r0 = s * 0.32, r1 = r0 + s * k[1] * e;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); ctx.stroke();
  });
  ctx.restore();
}
function _csSwoosh(ctx, x0, x1, y, s, color, p) {
  if (p <= 0 || x1 <= x0) return;
  var w = x1 - x0, m = x0 + w * 0.55;
  ctx.save();
  ctx.beginPath(); ctx.rect(x0 - s, y - s, (w + s * 2) * _csE.outCubic(p), s * 2); ctx.clip();
  var g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, _csRgba(color, 0)); g.addColorStop(0.35, color); g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0, y + s * 0.14);
  ctx.quadraticCurveTo(m, y - s * 0.1, x1, y - s * 0.1);
  ctx.quadraticCurveTo(m, y + s * 0.13, x0, y + s * 0.14);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function _csSpeed(ctx, x, y, s, color, p) {
  if (p <= 0) return;
  var e = _csE.outCubic(p);
  ctx.save(); ctx.lineCap = "round";
  [[-0.3, 1.7, 0.09], [-0.05, 2.4, 0.11], [0.2, 1.9, 0.09], [0.42, 1.2, 0.07]].forEach(function (k) {
    var yy = y + k[0] * s, x1 = x - s * 0.1, x0 = x1 - k[1] * s * e;
    var g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, _csRgba(color, 0)); g.addColorStop(1, _csRgba(color, 0.85));
    ctx.strokeStyle = g; ctx.lineWidth = s * k[2];
    ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy); ctx.stroke();
  });
  ctx.restore();
}
function _csBrushPath(ctx, x, y, w, h) {
  var n = 7, i, j = function (k) { return Math.sin(k * 12.9898 + w * 0.01) * 0.5 + 0.5; };
  ctx.beginPath();
  ctx.moveTo(x + h * 0.15, y + h * 0.04);
  ctx.lineTo(x + w * 0.5, y - h * 0.03);
  ctx.lineTo(x + w - h * 0.12, y + h * 0.02);
  for (i = 0; i <= n; i++) ctx.lineTo(x + w - h * (0.05 + 0.25 * j(i)) + (i % 2 ? h * 0.12 : 0), y + h * (i / n));
  ctx.lineTo(x + w * 0.5, y + h * 1.02);
  ctx.lineTo(x + h * 0.1, y + h * 0.97);
  for (i = n; i >= 0; i--) ctx.lineTo(x + h * (0.05 + 0.25 * j(i + 9)) - (i % 2 ? h * 0.14 : 0), y + h * (i / n));
  ctx.closePath();
}
function _csSkewPath(ctx, x, y, w, h, skew) {
  var k = h * skew;
  ctx.beginPath(); ctx.moveTo(x + k, y); ctx.lineTo(x + w + k, y); ctx.lineTo(x + w - k, y + h); ctx.lineTo(x - k, y + h); ctx.closePath();
}
function _csIcon(ctx, type, cx, cy, sz, color, p) {
  if (p <= 0) return;
  var sc = 0.2 + 0.8 * _csE.outBack(Math.min(1, p)), r = sz / 2;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, p * 2.5);
  ctx.translate(cx, cy); ctx.scale(sc, sc);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = sz * 0.2; ctx.shadowOffsetY = sz * 0.06;
  var c = color || "#FFFFFF";
  if (type === "play") {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = "transparent"; ctx.fillStyle = "#FFFFFF";
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.45); ctx.lineTo(r * 0.5, 0); ctx.lineTo(-r * 0.3, r * 0.45); ctx.closePath(); ctx.fill();
  } else if (type === "lock") {
    ctx.strokeStyle = c; ctx.lineWidth = r * 0.26;
    ctx.beginPath(); ctx.arc(r * 0.12, -r * 0.2, r * 0.42, Math.PI * 1.02, Math.PI * 1.95); ctx.stroke();
    ctx.fillStyle = c; _csRound(ctx, -r * 0.7, -r * 0.2, r * 1.4, r * 1.15, r * 0.22); ctx.fill();
    ctx.shadowColor = "transparent"; ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.arc(0, r * 0.25, r * 0.15, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-r * 0.06, r * 0.28, r * 0.12, r * 0.3);
  } else if (type === "bulb") {
    ctx.fillStyle = c; ctx.strokeStyle = "#222222"; ctx.lineWidth = r * 0.09;
    ctx.beginPath(); ctx.arc(0, -r * 0.15, r * 0.5, Math.PI * 0.8, Math.PI * 2.2); ctx.lineTo(r * 0.2, r * 0.45); ctx.lineTo(-r * 0.2, r * 0.45); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowColor = "transparent"; ctx.fillStyle = "#555555";
    _csRound(ctx, -r * 0.22, r * 0.5, r * 0.44, r * 0.3, r * 0.08); ctx.fill();
    ctx.strokeStyle = c; ctx.lineWidth = r * 0.1;
    [-150, -110, -70, -30, -190].forEach(function (d) {
      var a = d * Math.PI / 180; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.72, -r * 0.15 + Math.sin(a) * r * 0.72); ctx.lineTo(Math.cos(a) * r * 0.98, -r * 0.15 + Math.sin(a) * r * 0.98); ctx.stroke();
    });
  } else if (type === "up") {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = r * 0.3;
    ctx.beginPath(); ctx.moveTo(-r * 0.9, r * 0.6); ctx.quadraticCurveTo(r * 0.2, r * 0.55, r * 0.35, -r * 0.25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * 0.0, -r * 0.2); ctx.lineTo(r * 0.45, -r * 0.95); ctx.lineTo(r * 0.85, -r * 0.1); ctx.closePath(); ctx.fill();
  } else if (type === "chevrons") {
    ctx.strokeStyle = c; ctx.lineWidth = r * 0.3; ctx.lineCap = "butt"; ctx.lineJoin = "miter";
    [r * 0.15, -r * 0.45].forEach(function (yy) { ctx.beginPath(); ctx.moveTo(-r * 0.75, yy + r * 0.45); ctx.lineTo(0, yy - r * 0.2); ctx.lineTo(r * 0.75, yy + r * 0.45); ctx.stroke(); });
  } else if (type === "crown") {
    ctx.strokeStyle = c; ctx.lineWidth = r * 0.12;
    ctx.beginPath(); ctx.moveTo(-r * 0.8, r * 0.4); ctx.lineTo(-r * 0.9, -r * 0.4); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(0, -r * 0.6); ctx.lineTo(r * 0.4, 0); ctx.lineTo(r * 0.9, -r * 0.4); ctx.lineTo(r * 0.8, r * 0.4); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = c; [[-0.9, -0.4], [0, -0.6], [0.9, -0.4]].forEach(function (k) { ctx.beginPath(); ctx.arc(k[0] * r, k[1] * r - r * 0.14, r * 0.1, 0, Math.PI * 2); ctx.fill(); });
  } else if (type === "star") {
    ctx.fillStyle = c; ctx.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
  } else if (type === "hourglass") {
    ctx.fillStyle = "#3A2A1A"; ctx.fillRect(-r * 0.6, -r * 0.85, r * 1.2, r * 0.16); ctx.fillRect(-r * 0.6, r * 0.69, r * 1.2, r * 0.16);
    ctx.strokeStyle = "#3A2A1A"; ctx.lineWidth = r * 0.08;
    ctx.beginPath(); ctx.moveTo(-r * 0.45, -r * 0.7); ctx.lineTo(r * 0.45, -r * 0.7); ctx.lineTo(-r * 0.45, r * 0.7); ctx.lineTo(r * 0.45, r * 0.7); ctx.closePath(); ctx.stroke();
    ctx.shadowColor = "transparent"; ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(-r * 0.3, -r * 0.45); ctx.lineTo(r * 0.3, -r * 0.45); ctx.lineTo(0, -r * 0.05); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * 0.38, r * 0.66); ctx.lineTo(r * 0.38, r * 0.66); ctx.lineTo(0, r * 0.3); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function csDraw(ctx, lay, tpl, active, colors, reveal) {
  var color = colors.color || tpl.color, accent = colors.accent || tpl.accent;
  var shownUpTo = reveal ? reveal.upTo : 1e9;
  var pAt = reveal && reveal.pAt ? reveal.pAt : null;
  var shown = function (idx) { return pAt ? pAt(idx) > 0 : idx <= shownUpTo; };
  var bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
  lay.lines.forEach(function (l) {
    bx0 = Math.min(bx0, l.x); bx1 = Math.max(bx1, l.x + l.w);
    by0 = Math.min(by0, l.cy - l.h / 2); by1 = Math.max(by1, l.cy + l.h / 2);
  });
  ctx.save();
  if (tpl.tilt && lay.lines.length) {
    ctx.translate((bx0 + bx1) / 2, (by0 + by1) / 2);
    ctx.rotate(tpl.tilt * Math.PI / 180);
    ctx.translate(-(bx0 + bx1) / 2, -(by0 + by1) / 2);
  }
  if (lay.badgeW) bx0 -= lay.badgeW;
  var boxP = pAt ? Math.min(1, pAt(0) * 1.8) : 1;
  ctx.save();
  if (boxP < 1) {
    var bcx0 = (bx0 + bx1) / 2, bcy0 = (by0 + by1) / 2, bsc = 0.6 + 0.4 * _csE.outBack(Math.max(0, boxP));
    ctx.globalAlpha = Math.max(0, boxP);
    ctx.translate(bcx0, bcy0); ctx.scale(bsc, bsc); ctx.translate(-bcx0, -bcy0);
  }
  if (boxP > 0 && tpl.panel && lay.lines.length) {
    var ps = lay.base, ppx = ps * tpl.panel.px, ppy = ps * tpl.panel.py;
    var px0 = bx0 - ppx, py0 = by0 - ppy, pw = bx1 - bx0 + 2 * ppx, ph = by1 - by0 + 2 * ppy;
    ctx.save();
    if (tpl.panel.shadow) { ctx.shadowColor = tpl.panel.shadow; ctx.shadowBlur = ps * 0.6; ctx.shadowOffsetY = ps * 0.15; }
    ctx.fillStyle = colors.pill || tpl.panel.fill;
    _csRound(ctx, px0, py0, pw, ph, ps * tpl.panel.r * 2);
    ctx.fill();
    if (tpl.panel.tail) {
      var tx = px0 + pw / 2, tw = ps * 0.55;
      ctx.beginPath(); ctx.moveTo(tx - tw, py0 + ph - 1); ctx.lineTo(tx + tw, py0 + ph - 1); ctx.lineTo(tx, py0 + ph + tw * 0.95); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  if (boxP > 0 && lay.badgeW && lay.lines.length) {
    var bs = lay.base * 1.35, bcx = bx0 + bs / 2, bcy = (by0 + by1) / 2;
    ctx.save();
    ctx.strokeStyle = tpl.badge.color; ctx.lineWidth = lay.base * 0.09;
    _csRound(ctx, bcx - bs / 2, bcy - bs / 2, bs, bs, bs * 0.18); ctx.stroke();
    ctx.fillStyle = tpl.badge.color; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "800 " + Math.round(bs * 0.46) + "px " + _csQuote(CS_FONTS.heavy.stack);
    ctx.fillText(tpl.badge.text, bcx, bcy + bs * 0.03);
    ctx.restore();
  }
  ctx.restore();
  if (tpl.pill) {
    lay.lines.forEach(function (l, li) {
      var vis = l.items.filter(function (it) { return shown(it.idx); });
      if (!vis.length) return;
      var lw = vis[vis.length - 1].x + vis[vis.length - 1].w - l.x;
      var s = l.h / 1.55, px = s * tpl.pill.px, py = s * tpl.pill.py;
      var x = l.x - px, y = l.cy - s / 2 - py, w = lw + 2 * px, h = s + 2 * py;
      ctx.save();
      if (tpl.pill.shadow) { ctx.shadowColor = tpl.pill.shadow; ctx.shadowBlur = s * 0.6; ctx.shadowOffsetY = s * 0.15; }
      var fill = tpl.pill.fill;
      if (fill instanceof Array) {
        var g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, fill[0]); g.addColorStop(0.5, fill[1]); g.addColorStop(1, fill[2]);
        ctx.fillStyle = g;
      } else ctx.fillStyle = tpl.pill.lines ? tpl.pill.lines[li % tpl.pill.lines.length] : (colors.pill || fill);
      _csRound(ctx, x, y, w, h, s * tpl.pill.r * 2);
      ctx.fill();
      if (tpl.pill.stroke) {
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = tpl.pill.stroke.color; ctx.lineWidth = s * tpl.pill.stroke.w;
        ctx.stroke();
      }
      ctx.restore();
    });
  }
  lay.words.forEach(function (it) {
    if (!shown(it.idx)) return;
    var s = it.size;
    ctx.save();
    if (pAt) { var wp = pAt(it.idx); if (wp < 1) _csEnter(ctx, it, reveal.fx, wp); }
    else if (reveal && it.idx === shownUpTo && reveal.p < 1) _csEnter(ctx, it, reveal.fx, reveal.p);
    var isAct = it.idx === active, kwHere = it.role !== "normal";
    if (isAct && tpl.perWord === "scale") {
      var asc = tpl.actScale || 1.18;
      ctx.translate(it.x + it.w / 2, it.cy); ctx.scale(asc, asc); ctx.translate(-(it.x + it.w / 2), -it.cy);
    }
    var behind = null;
    if (tpl.perWord === "box" && isAct) behind = { c: accent, grad: !colors.accent && tpl.box.grad, px: tpl.box.px, py: tpl.box.py, r: tpl.box.r, rot: 0 };
    if (it.role === "marker") behind = { c: accent, px: 0.14, py: 0.02, r: 0.08, rot: -0.025 };
    if (it.role === "boxed") behind = { c: accent, px: tpl.kwBrush ? 0.35 : (tpl.kwBoxPx || 0.16), py: 0.04, r: tpl.kwBoxR != null ? tpl.kwBoxR : 0.06, rot: 0 };
    if (behind) {
      ctx.save();
      ctx.translate(it.x + it.w / 2, it.cy);
      ctx.rotate(behind.rot);
      var bw = it.w + 2 * s * behind.px, bh = s * (1.12 + 2 * behind.py);
      if (behind.grad) {
        var bg2 = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
        bg2.addColorStop(0, behind.grad[0]); bg2.addColorStop(1, behind.grad[1]);
        ctx.fillStyle = bg2;
      } else ctx.fillStyle = behind.c;
      if (it.role === "boxed" && tpl.kwBoxShadow) { ctx.shadowColor = tpl.kwBoxShadow; ctx.shadowBlur = s * 0.35; ctx.shadowOffsetY = s * 0.08; }
      if (it.role === "boxed" && tpl.kwBrush) _csBrushPath(ctx, -bw / 2, -bh / 2, bw, bh);
      else _csRound(ctx, -bw / 2, -bh / 2, bw, bh, s * behind.r * 2);
      ctx.fill();
      ctx.restore();
    }
    if (tpl.kwSpeed && it.role !== "normal") _csSpeed(ctx, it.x - s * 0.1, it.cy, s, tpl.kwSpeed === true ? accent : tpl.kwSpeed, 1);
    var fill = color, plain = true;
    if (tpl.lineColors && !colors.color) {
      fill = tpl.lineColors[it.line % tpl.lineColors.length];
      if (fill instanceof Array) {
        var lg = ctx.createLinearGradient(0, it.cy - s * 0.5, 0, it.cy + s * 0.5);
        lg.addColorStop(0, fill[0]); lg.addColorStop(1, fill[1]); fill = lg;
      }
    }
    if (tpl.wordColors && !colors.color) fill = tpl.wordColors[it.idx % tpl.wordColors.length];
    if (tpl.perWord === "karaoke") { fill = it.idx <= active ? color : (tpl.upcoming || "rgba(255,255,255,0.45)"); plain = it.idx <= active; }
    if (isAct && (tpl.perWord === "color" || tpl.perWord === "scale" || tpl.perWord === "underline")) { fill = accent; plain = false; }
    if (isAct && tpl.perWord === "box" && tpl.box.text) { fill = tpl.box.text; plain = false; }
    if (it.role === "color" || it.role === "script" || it.role === "big") { fill = accent; plain = false; }
    if (it.role === "marker") { fill = tpl.kwText || "#111111"; plain = false; }
    if (it.role === "boxed") { fill = tpl.kwText || "#FFFFFF"; plain = false; }
    if (tpl.kwGrad && !colors.accent && (it.role === "color" || it.role === "big")) {
      var kg = ctx.createLinearGradient(0, it.cy - s * 0.5, 0, it.cy + s * 0.5);
      kg.addColorStop(0, tpl.kwGrad[0]); kg.addColorStop(1, tpl.kwGrad[1]); fill = kg;
    }
    if (tpl.gradient && plain && !colors.color) {
      var gr = ctx.createLinearGradient(0, it.cy - s * 0.5, 0, it.cy + s * 0.5);
      gr.addColorStop(0, tpl.gradient[0]); gr.addColorStop(1, tpl.gradient[1]);
      fill = gr;
    }
    var metal = kwHere && tpl.kwMetal ? (colors.accent ? null : tpl.kwMetal) : (plain && !colors.color ? tpl.metal : null);
    if (metal) fill = _csMetal(ctx, it.cy, s, metal);
    ctx.font = it.font;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    var y = it.cy + s * 0.04;
    var noFx = it.role === "marker" || it.role === "boxed";
    var sh = tpl.shadow, glowTwice = !!(tpl.glow && tpl.shadow);
    if (kwHere && tpl.kwGlow) { sh = { blur: 0.5, y: 0, color: tpl.kwGlow }; glowTwice = true; noFx = false; }
    if (isAct && tpl.activeGlow) { sh = { blur: 0.55, y: 0, color: _csRgba(accent, 0.85) }; glowTwice = true; }
    var stk = kwHere && tpl.kwStroke ? tpl.kwStroke : tpl.stroke;
    if (isAct && tpl.perWord === "box" && tpl.box.text) { stk = null; sh = null; }
    var dp = kwHere && tpl.kwDepth ? tpl.kwDepth : (kwHere && tpl.kwFit ? null : tpl.depth);
    ctx.save();
    if (sh && !noFx) {
      ctx.shadowColor = sh.color; ctx.shadowBlur = s * sh.blur; ctx.shadowOffsetY = s * sh.y;
      ctx.shadowOffsetX = s * (sh.x || 0);
    }
    if (dp && !noFx) {
      for (var di = dp.layers; di >= 1; di--) {
        ctx.fillStyle = dp.side;
        ctx.fillText(it.text, it.x + dp.dx * s * di, y + dp.dy * s * di);
        if (di === dp.layers) ctx.shadowColor = "transparent";
      }
    }
    if (tpl.split && !noFx) {
      ctx.save();
      ctx.shadowColor = "transparent"; ctx.globalAlpha *= 0.9;
      ctx.fillStyle = tpl.split.a; ctx.fillText(it.text, it.x - s * tpl.split.dx, y);
      ctx.fillStyle = tpl.split.b; ctx.fillText(it.text, it.x + s * tpl.split.dx, y);
      ctx.restore();
    }
    if (stk && !noFx) {
      ctx.lineJoin = "round"; ctx.miterLimit = 2;
      ctx.strokeStyle = stk.color; ctx.lineWidth = s * stk.w * 2;
      ctx.strokeText(it.text, it.x, y);
      if (sh === tpl.shadow) ctx.shadowColor = "transparent";
    }
    if (tpl.hollow && it.role === "normal") {
      ctx.lineJoin = "round"; ctx.strokeStyle = fill; ctx.lineWidth = s * tpl.hollow.w * 2;
      ctx.strokeText(it.text, it.x, y);
    } else {
      ctx.fillStyle = fill;
      ctx.fillText(it.text, it.x, y);
      if (glowTwice) ctx.fillText(it.text, it.x, y);
    }
    if (metal && tpl.shine) {
      ctx.shadowColor = "transparent";
      ctx.globalAlpha *= 0.55;
      ctx.fillStyle = _csShine(ctx, it, s);
      ctx.fillText(it.text, it.x, y);
    }
    ctx.restore();
    if (isAct && tpl.perWord === "underline") {
      ctx.fillStyle = accent;
      _csRound(ctx, it.x, it.cy + s * 0.5, it.w, s * 0.11, s * 0.05);
      ctx.fill();
    }
    ctx.restore();
  });
  var lastShown = null, actItem = null;
  lay.words.forEach(function (it) { if (shown(it.idx)) lastShown = it; if (it.idx === active) actItem = it; });
  if (tpl.cursor && lastShown) {
    var ci = tpl.cursor.at === "active" && actItem ? actItem : lastShown, cs = ci.size, cw = cs * tpl.cursor.w * 0.6;
    var cx = ci.x + ci.w + cs * 0.12;
    ctx.save();
    if (tpl.cursor.glow) { ctx.shadowColor = tpl.cursor.color; ctx.shadowBlur = cs * tpl.cursor.glow; }
    if (tpl.cursor.color2) {
      var cg = ctx.createLinearGradient(0, ci.cy - cs * 0.55, 0, ci.cy + cs * 0.55);
      cg.addColorStop(0, tpl.cursor.color); cg.addColorStop(1, tpl.cursor.color2); ctx.fillStyle = cg;
    } else ctx.fillStyle = tpl.cursor.color;
    _csRound(ctx, cx, ci.cy - cs * 0.55, cw, cs * 1.1, cw / 2);
    ctx.fill();
    ctx.restore();
  }
  if (tpl.sparkle && lastShown) {
    var ss = lastShown.size;
    _csIcon(ctx, "star", lastShown.x + lastShown.w + ss * 0.42, lastShown.cy - ss * 0.42, ss * 0.5, tpl.sparkle, 1);
    _csIcon(ctx, "star", lastShown.x + lastShown.w + ss * 0.78, lastShown.cy - ss * 0.05, ss * 0.26, tpl.sparkle, 1);
  }
  if ((tpl.burst || tpl.swoosh) && lay.words.length && lay.lines.length) {
    var w0 = lay.words[0].idx, wN = lay.words[lay.words.length - 1].idx;
    var pOf = function (idx) { return pAt ? pAt(idx) : reveal ? (shownUpTo > idx ? 1 : shownUpTo === idx ? reveal.p : 0) : 1; };
    var lsz = function (l) { var m = 0; l.items.forEach(function (it) { m = Math.max(m, it.size); }); return m; };
    if (tpl.burst) {
      var l0 = lay.lines[0], s0 = lsz(l0), right = tpl.burstSide === "r";
      _csBurst(ctx, right ? l0.x + l0.w + s0 * 0.2 : l0.x - s0 * 0.2, l0.cy - s0 * 0.4, s0, right ? 1 : -1, tpl.burst, pOf(w0));
    }
    if (tpl.swoosh) {
      var lN = lay.lines[lay.lines.length - 1], sN = lsz(lN);
      _csSwoosh(ctx, lN.x - sN * 0.3, lN.x + lN.w + sN * 0.15, lN.cy + sN * (tpl.swooshY || 0.78), sN, tpl.swoosh === true ? accent : tpl.swoosh, pOf(wN));
    }
  }
  ctx.restore();
}

var _csE = {
  outCubic: function (u) { return 1 - Math.pow(1 - u, 3); },
  outBack: function (u) { var c = 2.2; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); },
  outBounce: function (u) {
    var n = 7.5625, d = 2.75;
    if (u < 1 / d) return n * u * u;
    if (u < 2 / d) { u -= 1.5 / d; return n * u * u + 0.75; }
    if (u < 2.5 / d) { u -= 2.25 / d; return n * u * u + 0.9375; }
    u -= 2.625 / d; return n * u * u + 0.984375;
  }
};
function _csEnter(ctx, it, fx, p) {
  var s = it.size, cx = it.x + it.w / 2, cy = it.cy, e = _csE.outCubic(p);
  var alpha = 1, sc = 1, dx = 0, dy = 0;
  switch (fx) {
    case "pop": sc = 0.3 + 0.7 * _csE.outBack(p); alpha = Math.min(1, p * 2.5); break;
    case "zoom": sc = 0.6 + 0.4 * e; alpha = Math.min(1, p * 2); break;
    case "up": dy = (1 - e) * s * 0.45; alpha = e; break;
    case "drop": dy = -(1 - _csE.outBounce(p)) * s * 0.7; alpha = Math.min(1, p * 3); break;
    case "left": dx = -(1 - e) * s * 0.6; alpha = e; break;
    default: alpha = e;
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(cx + dx, cy + dy);
  ctx.scale(Math.max(0.01, sc), Math.max(0.01, sc));
  ctx.translate(-cx, -cy);
}

function csRevealFx(motionId) {
  var map = { none: "cut", fade: "fade", fadeUp: "up", slideUp: "up", slideIn: "left", zoomIn: "zoom",
    pop: "pop", bounce: "pop", pulse: "pop", shake: "pop", swing: "pop", drop: "drop" };
  return map[motionId] || "pop";
}

var CS_SPEAKER_COLORS = ["#FFD23F", "#3FD0FF", "#FF6FB5", "#6BE37A", "#FF9F43", "#B48CFF"];

function csSpeakerOrder(segments) {
  var seen = [];
  (segments || []).forEach(function (s) { var k = s.speaker || ""; if (k && seen.indexOf(k) < 0) seen.push(k); });
  return seen;
}

function _csHexRgb(c) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(c || "").trim());
  if (!m) return null;
  var n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function csSpeakerColor(order, speaker, baseColor) {
  var i = order.indexOf(speaker || "");
  if (i <= 0 || order.length < 2) return null;
  var base = _csHexRgb(baseColor);
  var pal = CS_SPEAKER_COLORS.filter(function (c) {
    var r = _csHexRgb(c);
    return !base || Math.abs(r[0] - base[0]) + Math.abs(r[1] - base[1]) + Math.abs(r[2] - base[2]) > 150;
  });
  if (!pal.length) pal = CS_SPEAKER_COLORS;
  return pal[(i - 1) % pal.length];
}

function csChunks(segments, tpl) {
  var out = [];
  segments.forEach(function (seg) {
    var words = String(seg.text || "").split(/\s+/).filter(Boolean);
    if (!words.length || !(seg.end > seg.start)) return;
    if (seg.hook) { out.push({ start: seg.start, end: seg.end, words: seg.hookText ? String(seg.hookText).split(/\s+/).filter(Boolean) : words, hook: true, hookTpl: seg.hookStyle && csHookById(seg.hookStyle) || null }); return; }
    var wt = seg.words && seg.words.length === words.length && seg.words.every(function (w, k) { return w.text === words[k] && w.end >= w.start; }) ? seg.words : null;
    var n = tpl.chunk > 0 ? Math.ceil(words.length / tpl.chunk) : 1;
    var per = Math.ceil(words.length / n);
    var total = words.join(" ").length, at = 0;
    for (var i = 0; i < words.length; i += per) {
      var part = words.slice(i, i + per), len = part.join(" ").length + (i + per < words.length ? 1 : 0);
      var last = i + per >= words.length;
      var s, e, times = null;
      if (wt) {
        times = wt.slice(i, i + per).map(function (w) { return w.start; });
        s = i === 0 ? seg.start : times[0];
        e = last ? seg.end : wt[i + per].start;
        times[0] = s;
      } else {
        s = seg.start + (seg.end - seg.start) * at / total;
        e = last ? seg.end : seg.start + (seg.end - seg.start) * Math.min(1, (at + len) / total);
      }
      out.push({ start: s, end: e, words: part, times: times, speaker: seg.speaker || "" });
      at += len;
    }
  });
  var laneEnds = [];
  out.slice().sort(function (a, b) { return a.start - b.start; }).forEach(function (c) {
    if (c.hook) { c.lane = 0; return; }
    var l = 0;
    while (l < laneEnds.length && laneEnds[l] > c.start + 0.001) l++;
    laneEnds[l] = c.end;
    c.lane = l;
  });
  return out;
}

function _csShiftLay(lay, dy) {
  if (!dy) return lay;
  lay.lines.forEach(function (l) { l.cy += dy; });
  lay.words.forEach(function (w) { w.cy += dy; });
  return lay;
}

function _csLaneLift(lay) {
  var h = 0;
  lay.lines.forEach(function (l) { h += l.h; });
  return h + lay.base * 0.35;
}

function _csValueAt(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (var i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      var a = keys[i - 1], b = keys[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return a[1] instanceof Array ? [a[1][0] + (b[1][0] - a[1][0]) * u, a[1][1] + (b[1][1] - a[1][1]) * u] : a[1] + (b[1] - a[1]) * u;
    }
  }
  return keys[keys.length - 1][1];
}
function csSliceMotion(motion, off, dur) {
  if (!motion) return null;
  var out = {}, any = false;
  Object.keys(motion).forEach(function (p) {
    var keys = motion[p]; if (!keys || !keys.length) return;
    var r = function (v) { return v instanceof Array ? [Math.round(v[0] * 1e4) / 1e4, Math.round(v[1] * 1e4) / 1e4] : Math.round(v * 1e3) / 1e3; };
    var list = [[0, r(_csValueAt(keys, off))]];
    keys.forEach(function (k) { if (k[0] > off + 1e-4 && k[0] < off + dur - 1e-4) list.push([Math.round((k[0] - off) * 1e4) / 1e4, k[1]]); });
    list.push([Math.round(dur * 1e4) / 1e4, r(_csValueAt(keys, off + dur))]);
    var first = JSON.stringify(list[0][1]);
    if (list.every(function (k) { return JSON.stringify(k[1]) === first; })) return;
    out[p] = list; any = true;
  });
  return any ? out : null;
}

function csRenderJob(job, cb) {
  var tpl = job.tpl, W = job.W, H = job.H;
  var canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext("2d");
  var caps = csChunks(job.segments, tpl);
  var states = [];
  var fps = job.fps > 0 ? job.fps : 30;
  var fr = function (t) { return Math.round(t * fps) / fps; };
  if (job.wordReveal) {
    var fx = job.wordReveal, ent = fx === "drop" ? 0.36 : fx === "cut" ? 0 : 0.24;
    caps.forEach(function (c, ci) {
      if (c.hook) { states.push(_csHookState(c, ci, job)); return; }
      var T = job.tplFor ? job.tplFor(ci) : tpl;
      var kw = csKeywordsFor(c.words, T);
      var total = c.words.join(" ").length, at = 0, starts = [];
      if (c.times) starts = c.times.map(fr);
      else c.words.forEach(function (w) { starts.push(fr(c.start + (c.end - c.start) * at / total)); at += w.length + 1; });
      var capEnd = fr(c.end);
      var full = job.motionFor ? job.motionFor(capEnd - starts[0]) : null;
      for (var k = 0; k < c.words.length; k++) {
        var t0 = starts[k], t1 = k + 1 < c.words.length ? starts[k + 1] : capEnd;
        var avail = Math.round((t1 - t0) * fps);
        if (avail < 1) continue;
        var n = Math.max(1, Math.min(avail, Math.round(ent * fps)));
        for (var f = 1; f <= n; f++) {
          var a = t0 + (f - 1) / fps, b = f < n ? a + 1 / fps : t1;
          states.push({ cap: c, ci: ci, kw: kw, tpl: T, active: k, reveal: { upTo: k, p: f / n, fx: fx }, frame: f,
            start: a, end: b, motion: full ? csSliceMotion(full, a - starts[0], b - a) : null });
        }
      }
    });
  }
  if (!job.wordReveal) caps.forEach(function (c, ci) {
    if (c.hook) { states.push(_csHookState(c, ci, job)); return; }
    var full = job.motionFor ? job.motionFor(c.end - c.start) : null;
    var T = job.tplFor ? job.tplFor(ci) : tpl;
    var kw = csKeywordsFor(c.words, T);
    var n = T.perWord === "none" ? 1 : c.words.length;
    var total = c.words.join(" ").length, at = 0;
    for (var k = 0; k < n; k++) {
      var off = n === 1 ? 0 : (c.times ? c.times[k] - c.start : (c.end - c.start) * at / total);
      at += c.words[k].length + 1;
      var next = k + 1 < n ? (c.times ? c.times[k + 1] - c.start : (c.end - c.start) * at / total) : c.end - c.start;
      states.push({ cap: c, ci: ci, kw: kw, tpl: T, active: n === 1 ? -1 : k, off: off, dur: next - off, full: full });
    }
  });
  try { if (!_csfs.existsSync(job.outDir)) _csfs.mkdirSync(job.outDir, { recursive: true }); } catch (e) { cb(e); return; }
  var items = [], i = 0, lastCap = -1, lay = null;
  (function step() {
    if (job.isCancelled && job.isCancelled()) { cb({ stopped: true, message: "Stopped." }); return; }
    var stop = Date.now() + 60;
    try {
      while (i < states.length && Date.now() < stop) {
        var st = states[i];
        if (st.hook) {
          _csRenderHookFrames(ctx, canvas, W, H, st, job, fps).forEach(function (it) { items.push(it); });
          lastCap = -1; i++;
          continue;
        }
        if (st.ci !== lastCap) {
          lay = csLayout(ctx, st.cap.words, st.kw, st.tpl, W, H, job);
          if (st.cap.lane > 0) _csShiftLay(lay, -st.cap.lane * _csLaneLift(lay));
          lastCap = st.ci;
        }
        ctx.clearRect(0, 0, W, H);
        var colors = job.colors || {};
        var spc = job.speakerOrder ? csSpeakerColor(job.speakerOrder, st.cap.speaker, (job.colors && job.colors.color) || st.tpl.color) : null;
        if (spc) { colors = {}; for (var ck in job.colors || {}) colors[ck] = job.colors[ck]; colors.color = spc; }
        csDraw(ctx, lay, st.tpl, st.reveal && st.tpl.perWord === "none" ? -1 : st.active, colors, st.reveal || null);
        var file = _cspath.join(job.outDir, job.prefix + "_" + _csTag(st.ci, 4) + "_" + _csTag(st.active < 0 ? 0 : st.active, 2) +
          (st.reveal ? "_" + _csTag(st.frame, 2) : "") + ".png");
        _csfs.writeFileSync(file, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
        if (st.reveal) {
          items.push({ path: file, start: Math.round(st.start * 1e4) / 1e4, end: Math.round(st.end * 1e4) / 1e4, motion: st.motion, lane: st.cap.lane || 0, speaker: st.cap.speaker || "" });
        } else {
          var start = st.cap.start + st.off;
          items.push({ path: file, start: Math.round(start * 1000) / 1000, end: Math.round((start + st.dur) * 1000) / 1000,
            motion: csSliceMotion(st.full, st.off, st.dur), lane: st.cap.lane || 0, speaker: st.cap.speaker || "" });
        }
        i++;
      }
    } catch (e) { cb(e); return; }
    if (job.onProgress) try { job.onProgress(i, states.length); } catch (e) {}
    if (i < states.length) { setTimeout(step, 0); return; }
    cb(null, items);
  })();
}

function _csTag(n, w) {
  var s = "";
  n = Math.max(0, Math.floor(n));
  do { s = String.fromCharCode(97 + n % 26) + s; n = Math.floor(n / 26); } while (n > 0);
  while (s.length < w) s = "a" + s;
  return s;
}

function _csRenderHookFrames(ctx, canvas, W, H, st, job, fps) {
  var text = st.cap.words.join(" "), dur = Math.max(1 / fps, st.cap.end - st.cap.start);
  var mode = job.hookAnim || "build";
  var base = {}; for (var hk in job) base[hk] = job[hk];
  base.y = job.hookY; base.colors = {};
  var draw = function (t) {
    ctx.clearRect(0, 0, W, H);
    var o = {}; for (var k in base) o[k] = base[k];
    if (t != null) o.anim = { t: t, mode: mode, dur: dur };
    csDrawHook(ctx, W, H, st.tpl, text, o);
  };
  var n = 0, out = [];
  var save = function (a, b) {
    var f = _cspath.join(job.outDir, job.prefix + "_" + _csTag(st.ci, 4) + "_hook_" + _csTag(n++, 3) + ".png");
    _csfs.writeFileSync(f, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
    out.push({ path: f, start: Math.round((st.cap.start + a) * 1e4) / 1e4, end: Math.round((st.cap.start + b) * 1e4) / 1e4,
      motion: st.motion ? csSliceMotion(st.motion, a, b - a) : null, hook: true });
  };
  var info = {};
  if (mode === "build" || mode === "words") {
    var probe = {}; for (var k2 in base) probe[k2] = base[k2];
    probe.anim = { t: 0, mode: mode, dur: dur, info: info };
    ctx.clearRect(0, 0, W, H); csDrawHook(ctx, W, H, st.tpl, text, probe);
  }
  if (!info.windows) { draw(null); save(0, dur); return out; }
  var frames = Math.max(1, Math.round(dur * fps)), hold = false;
  for (var f = 0; f < frames; f++) {
    var a = f / fps, b = f + 1 < frames ? (f + 1) / fps : dur;
    var moving = info.windows.some(function (w) { return a + 1e-6 >= w[0] - 1 / fps && a < w[1]; });
    if (moving) { draw(Math.min(dur, a + 1 / fps)); save(a, b); hold = false; }
    else if (hold) { out[out.length - 1].end = Math.round((st.cap.start + b) * 1e4) / 1e4;
      if (st.motion) out[out.length - 1].motion = csSliceMotion(st.motion, out[out.length - 1].start - st.cap.start, b - (out[out.length - 1].start - st.cap.start)); }
    else { draw(a + 1 / fps); save(a, b); hold = true; }
  }
  return out;
}

function _csHookState(c, ci, job) {
  return { hook: true, cap: c, ci: ci, tpl: c.hookTpl || job.hookTpl || HOOK_TEMPLATES[0],
    motion: job.hookMotionFor ? job.hookMotionFor(c.end - c.start) : null };
}

function _csCover(ctx, img, cw, ch) {
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  var k = Math.max(cw / iw, ch / ih), w = iw * k, h = ih * k;
  ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
}

function csRenderPreview(canvas, tpl, opt) {
  var W = opt.W || 1920, H = opt.H || 1080;
  var ctx = canvas.getContext("2d");
  var cw = canvas.width, ch = canvas.height;
  var bg = ctx.createLinearGradient(0, 0, cw, ch);
  if (tpl.id === "karaokePastel") { bg.addColorStop(0, "#F0E5F5"); bg.addColorStop(1, "#E3E0FA"); }
  else { bg.addColorStop(0, "#3a3f4b"); bg.addColorStop(1, "#14161c"); }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (opt.noBg) ctx.clearRect(0, 0, cw, ch);
  else if (opt.bgImage) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cw, ch); _csCover(ctx, opt.bgImage, cw, ch); }
  else {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    if (tpl.id === "yellowKeyword") { ctx.fillStyle = "#1D1E25"; ctx.fillRect(cw * 0.5, 0, cw * 0.5, ch); }
  }
  if (opt.bgOnly) return;
  var words = (opt.sample || "").split(/\s+/).filter(Boolean);
  if (tpl.chunk > 0) words = words.slice(0, tpl.chunk);
  var kw = csKeywordsFor(words, tpl);
  ctx.save();
  ctx.scale(cw / W, ch / H);
  var p = {}; for (var k in opt) p[k] = opt[k];
  var t2 = {}; for (var k2 in tpl) t2[k2] = tpl[k2];
  var lay = csLayout(ctx, words, kw, t2, W, H, p);
  var act = tpl.perWord === "none" ? -1 : Math.max(0, Math.floor(words.length / 2) - 1);
  if (opt.reveal) act = tpl.perWord === "none" ? -1 : opt.reveal.upTo;
  csDraw(ctx, lay, t2, act, opt.colors || {}, opt.reveal || null);
  ctx.restore();
}

function csDrawChunkAt(canvas, tpl, c, t, opt) {
  var W = opt.W || 1920, H = opt.H || 1080;
  var ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(canvas.width / W, canvas.height / H);
  var p = {}; for (var k0 in opt) p[k0] = opt[k0];
  var t2 = {}; for (var k1 in tpl) t2[k1] = tpl[k1];
  var kw = csKeywordsFor(c.words, t2);
  var lay = csLayout(ctx, c.words, kw, t2, W, H, p);
  if (c.lane > 0) _csShiftLay(lay, -c.lane * _csLaneLift(lay));
  var starts = [], total = c.words.join(" ").length, at = 0;
  if (c.times) starts = c.times.slice();
  else c.words.forEach(function (w) { starts.push(c.start + (c.end - c.start) * at / total); at += w.length + 1; });
  var k = 0;
  while (k + 1 < starts.length && starts[k + 1] <= t) k++;
  var colors = opt.colors || {};
  if (opt.speakerOrder) {
    var spc = csSpeakerColor(opt.speakerOrder, c.speaker, colors.color || t2.color);
    if (spc) { var cc = {}; for (var ck in colors) cc[ck] = colors[ck]; cc.color = spc; colors = cc; }
  }
  var act = t2.perWord === "none" || c.words.length < 2 ? -1 : k, reveal = null;
  if (opt.wordReveal) {
    var ent = opt.wordReveal === "drop" ? 0.36 : opt.wordReveal === "cut" ? 0 : 0.24;
    reveal = { upTo: k, p: ent ? Math.max(0, Math.min(1, (t - starts[k]) / ent)) : 1, fx: opt.wordReveal };
    act = t2.perWord === "none" ? -1 : k;
  }
  csDraw(ctx, lay, t2, act, colors, reveal);
  ctx.restore();
}

function csHookParse(text, tpl) {
  var raw = String(text || "").split(/\s+/).filter(Boolean), words = [], kw = [], on = false;
  raw.forEach(function (w) {
    var clean = w.replace(/\*/g, "");
    var opens = w.charAt(0) === "*", closes = w.length > 1 && w.slice(1).indexOf("*") >= 0;
    if (!clean) { if (opens) on = !on; return; }
    if (opens) on = true;
    words.push(clean);
    if (on) kw.push(words.length - 1);
    if (closes) on = false;
  });
  if (!kw.length && tpl.keyword) { var k = csKeywordsFor(words, tpl); kw = k instanceof Array ? k : (k >= 0 ? [k] : []); }
  return { words: words, kw: kw };
}
function _csHookAnim(anim, firstWords, words, ent, gap, decoParts, fx) {
  if (!anim || anim.mode === "pop" || anim.mode === "none") return null;
  var n = firstWords.length, offs = [];
  if (anim.mode === "words") {
    var total = Math.max(1, words.join(" ").length), pos = [], at = 0;
    words.forEach(function (w) { pos.push(at); at += w.length + 1; });
    var usable = Math.max(0.3, (anim.dur || 3) * 0.8 - ent);
    firstWords.forEach(function (fw) { offs.push(usable * pos[fw] / total); });
  } else {
    var g = n > 1 ? Math.min(gap, 1.1 / (n - 1)) : 0;
    for (var i = 0; i < n; i++) offs.push(i * g);
  }
  var deco = 0.45;
  if (anim.info) anim.info.windows = offs.map(function (o, i) { return [o, o + ent + (decoParts && decoParts[i] ? ent * 0.5 + deco : 0)]; });
  var t = anim.t || 0;
  return {
    fx: fx,
    p: function (i) { return fx === "cut" ? (t >= offs[i] ? 1 : 0) : Math.max(0, Math.min(1, (t - offs[i]) / ent)); },
    deco: function (i) { return Math.max(0, Math.min(1, (t - offs[i] - ent * 0.5) / deco)); }
  };
}

function csDrawHook(ctx, W, H, tpl, text, opt) {
  var h = csHookParse(text, tpl);
  if (!h.words.length) return;
  var t = tpl;
  if (opt.y != null) { t = {}; for (var k in tpl) t[k] = tpl[k]; t.y = opt.y; }
  if (t.tiers) { _csDrawTiers(ctx, W, H, t, h.words, opt); return; }
  var lay = csLayout(ctx, h.words, h.kw, t, W, H, opt);
  var idx = h.words.map(function (w, i) { return i; });
  var a = _csHookAnim(opt.anim, idx, h.words, 0.3, 0.09, null, csRevealFx(t.anim));
  csDraw(ctx, lay, t, -1, opt.colors || {}, a ? { pAt: a.p, fx: a.fx } : null);
}
function csRenderHookFile(job) {
  var canvas = document.createElement("canvas");
  canvas.width = job.W; canvas.height = job.H;
  var ctx = canvas.getContext("2d");
  csDrawHook(ctx, job.W, job.H, job.tpl, job.text, job);
  if (!_csfs.existsSync(_cspath.dirname(job.outPath))) _csfs.mkdirSync(_cspath.dirname(job.outPath), { recursive: true });
  _csfs.writeFileSync(job.outPath, Buffer.from(canvas.toDataURL("image/png").split(",")[1], "base64"));
  return job.outPath;
}
function csRenderHookPreview(canvas, tpl, opt) {
  var W = 1920, H = 1080, ctx = canvas.getContext("2d"), cw = canvas.width, ch = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  var bg = ctx.createLinearGradient(0, 0, cw, ch);
  bg.addColorStop(0, "#3a3f4b"); bg.addColorStop(1, "#14161c");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
  ctx.save();
  ctx.scale(cw / W, ch / H);
  var o = {}; for (var k in opt) o[k] = opt[k];
  o.y = 0.45;
  csDrawHook(ctx, W, H, tpl, opt.text, o);
  ctx.restore();
}

function _csTierPlan(tiers, n) {
  var act = tiers.slice();
  var singles = function () { return act.reduce(function (a, t) { return a + (t.take === "rest" ? 0 : (t.take || 1)); }, 0); };
  while (singles() > n) {
    var lo = -1;
    act.forEach(function (t, i) { if (t.take !== "rest" && (lo < 0 || (t.keep || 0) < (act[lo].keep || 0))) lo = i; });
    act.splice(lo, 1);
  }
  var rest = n - singles();
  if (rest <= 0) act = act.filter(function (t) { return t.take !== "rest"; });
  else if (!act.some(function (t) { return t.take === "rest"; })) act[act.length - 1] = Object.assign({}, act[act.length - 1], { take: "rest" });
  var plan = [], at = 0;
  act.forEach(function (t) { var k = t.take === "rest" ? Math.max(1, n - singles()) : (t.take || 1); plan.push({ tier: t, from: at, count: k }); at += k; });
  return plan;
}

function _csDrawTiers(ctx, W, H, tpl, words, opt) {
  var base = Math.min(W, H) * tpl.size * (opt.scale || 1), maxW = W * tpl.widthFrac;
  var plan = _csTierPlan(tpl.tiers, words.length);
  var rows = [];
  plan.forEach(function (p) {
    var t = p.tier, ws = words.slice(p.from, p.from + p.count);
    var size = base * t.size;
    var mk = function (sz) {
      return ws.map(function (w) {
        var f = _csFontFor(w, t.size >= 1 ? "accent" : "normal", { font: t.font }, opt);
        var shown = t.caps && !f.si ? w.toUpperCase() : (t.title && !f.si ? w.charAt(0).toUpperCase() + w.slice(1) : w);
        if (f.si && f.legacy && typeof unicodeToFM === "function") shown = unicodeToFM(shown);
        var font = (f.italic ? "italic " : "") + f.weight + " " + Math.round(sz) + "px " + _csQuote(f.stack);
        ctx.font = font;
        return { text: shown, font: font, w: ctx.measureText(shown).width, size: sz };
      });
    };
    var its = mk(size), sp = size * 0.26, tw = _csLineW(its, sp);
    if (tw > maxW && t.take !== "rest") { size *= maxW / tw; its = mk(size); sp = size * 0.26; }
    var lines = [], cur = [], wd = 0;
    its.forEach(function (it) {
      var add = (cur.length ? sp : 0) + it.w;
      if (cur.length && (wd + add > maxW || (t.perLine && cur.length >= t.perLine))) { lines.push(cur); cur = [it]; wd = it.w; } else { cur.push(it); wd += add; }
    });
    if (cur.length) lines.push(cur);
    var wAt = p.from;
    lines.forEach(function (l, li) { rows.push({ tier: t, items: l, from: wAt, size: size, sp: sp, w: _csLineW(l, sp), li: li, first: li === 0, last: li === lines.length - 1 }); wAt += l.length; });
  });
  var A = _csHookAnim(opt.anim, rows.map(function (r) { return r.from; }), words, 0.4, 0.2,
    rows.map(function (r) { var t = r.tier; return (t.deco === "circle" && r.first) || (t.deco === "underline" && r.last) || (t.deco === "sparks" && r.first) || (t.arrow && r.last) ||
      (t.burst && r.first) || (t.swoosh && r.last) || (t.icon && r.last) || (t.speed && r.first); }),
    csRevealFx(tpl.anim));
  rows.forEach(function (r, i) {
    var pr = rows[i - 1];
    if (r.tier.join && r.first && pr && !pr.tier.float) { r.joinTo = pr.joinTo || pr; (r.joinTo.joined = r.joinTo.joined || []).push(r); }
  });
  var lh = function (r) {
    if (r.tier.float || r.joinTo) return 0;
    var h = r.size * (r.tier.lh || 1.02);
    (r.joined || []).forEach(function (j) { h = Math.max(h, j.size * (j.tier.lh || 1.02)); });
    return h;
  };
  var pad = function (r) { return r.tier.deco === "banner" ? r.size * 0.55 : 0; };
  var iconW = function (r) { return r.tier.icon && r.last ? pad(r) + r.size * (0.3 + (r.tier.icon.size || 1.2)) : 0; };
  var totalH = rows.reduce(function (a, r) { return a + lh(r); }, 0);
  var top = H * tpl.y - totalH / 2;
  rows.forEach(function (r) {
    if (r.joinTo) return;
    var grp = [r].concat(r.joined || []), gw = 0;
    grp.forEach(function (m, k) { if (k) gw += base * 0.3 + pad(grp[k - 1]) + pad(m); gw += m.w; });
    gw += iconW(grp[grp.length - 1]);
    var cy = r.tier.float ? top + (r.tier.dy || 0) * base : top + lh(r) / 2;
    var x = W * tpl.x - gw / 2 + (r.tier.dx || 0) * base;
    grp.forEach(function (m, k) { if (k) x += base * 0.3 + pad(grp[k - 1]) + pad(m); m.x = x; m.cy = cy; x += m.w; });
    top += lh(r);
  });
  var panP = A ? Math.min(1, A.p(0) * 1.8) : 1;
  if (tpl.panel && rows.length && panP > 0) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    rows.forEach(function (r) { if (r.tier.float) return; x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x + r.w); y0 = Math.min(y0, r.cy - lh(r) / 2); y1 = Math.max(y1, r.cy + lh(r) / 2); });
    var px = base * tpl.panel.px, py = base * tpl.panel.py;
    ctx.save();
    if (panP < 1) {
      var pcx = (x0 + x1) / 2, pcy = (y0 + y1) / 2, psc = 0.5 + 0.5 * _csE.outBack(panP);
      ctx.globalAlpha = panP; ctx.translate(pcx, pcy); ctx.scale(psc, psc); ctx.translate(-pcx, -pcy);
    }
    if (tpl.panel.shadow) { ctx.shadowColor = tpl.panel.shadow; ctx.shadowBlur = base * 0.6; ctx.shadowOffsetY = base * 0.15; }
    ctx.fillStyle = tpl.panel.fill;
    _csRound(ctx, x0 - px, y0 - py, x1 - x0 + 2 * px, y1 - y0 + 2 * py, base * tpl.panel.r * 2);
    ctx.fill(); ctx.restore();
  }
  if (tpl.slab && rows.length && panP > 0) {
    var sx0 = 1e9, sx1 = -1e9, sy0 = 1e9, sy1 = -1e9;
    rows.forEach(function (r) { if (r.tier.float) return; sx0 = Math.min(sx0, r.x); sx1 = Math.max(sx1, r.x + r.w); sy0 = Math.min(sy0, r.cy - lh(r) / 2); sy1 = Math.max(sy1, r.cy + lh(r) / 2); });
    var scx = (sx0 + sx1) / 2 + (tpl.slab.dx || 0) * base, scy = (sy0 + sy1) / 2;
    var sw = (sx1 - sx0) * (tpl.slab.w || 0.5), sh = (sy1 - sy0) * (tpl.slab.h || 1.4) * _csE.outCubic(panP);
    ctx.save();
    if (tpl.panel) { var cpx = base * tpl.panel.px, cpy = base * tpl.panel.py; _csRound(ctx, sx0 - cpx, sy0 - cpy, sx1 - sx0 + 2 * cpx, sy1 - sy0 + 2 * cpy, base * tpl.panel.r * 2); ctx.clip(); }
    ctx.translate(scx, scy); ctx.rotate((tpl.slab.tilt || 20) * Math.PI / 180);
    ctx.fillStyle = tpl.slab.color; ctx.fillRect(-sw / 2, -sh / 2, sw, sh);
    ctx.restore();
  }
  ctx.save();
  if (tpl.tilt && rows.length) {
    var cy0 = H * tpl.y; ctx.translate(W * tpl.x, cy0); ctx.rotate(tpl.tilt * Math.PI / 180); ctx.translate(-W * tpl.x, -cy0);
  }
  var order = rows.map(function (r, i) { return i; }).filter(function (i) { return !rows[i].tier.float; })
    .concat(rows.map(function (r, i) { return i; }).filter(function (i) { return rows[i].tier.float; }));
  order.forEach(function (ri) {
    var r = rows[ri];
    var t = r.tier, s = r.size, dc = t.decoColor || "#FFFFFF";
    var rp = A ? A.p(ri) : 1, dp = A ? A.deco(ri) : 1;
    if (rp <= 0) return;
    ctx.save();
    var cx = r.x + r.w / 2;
    if (t.tilt) { ctx.translate(cx, r.cy); ctx.rotate(t.tilt * Math.PI / 180); ctx.translate(-cx, -r.cy); }
    if (rp < 1 && t.deco !== "banner") _csEnter(ctx, { x: r.x, w: r.w, cy: r.cy, size: s }, A.fx, rp);
    ctx.save();
    if (t.speed && r.first) _csSpeed(ctx, r.x - pad(r), r.cy, s, t.speed, rp);
    if (t.deco === "banner") {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = s * 0.4; ctx.shadowOffsetY = s * 0.1;
      var bw = (r.w + s * 1.1) * _csE.outCubic(rp), bx = r.x - s * 0.55, by = r.cy - s * 0.68, bh = s * 1.3;
      if (t.decoGrad) { var bg = ctx.createLinearGradient(bx, 0, bx + r.w + s * 1.1, 0); bg.addColorStop(0, t.decoGrad[0]); bg.addColorStop(1, t.decoGrad[1]); ctx.fillStyle = bg; }
      else ctx.fillStyle = dc;
      if (t.brush) { _csBrushPath(ctx, bx, by, bw, bh); ctx.fill(); }
      else if (t.skew) { _csSkewPath(ctx, bx, by, bw, bh, t.skew); ctx.fill(); }
      else if (t.decoR) { _csRound(ctx, bx, by, bw, bh, bh * t.decoR); ctx.fill(); }
      else ctx.fillRect(bx, by, bw, bh);
      ctx.restore();
      if (rp < 1) { ctx.beginPath(); ctx.rect(r.x - s * 0.55, r.cy - s * 2, bw, s * 4); ctx.clip(); }
    }
    var x = r.x;
    r.items.forEach(function (it) {
      ctx.save();
      ctx.font = it.font; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      var y = r.cy + s * 0.04, fill = t.lineColors ? t.lineColors[r.li % t.lineColors.length] : (t.color || "#FFFFFF");
      if (t.gradient) { var g = ctx.createLinearGradient(0, r.cy - s * 0.5, 0, r.cy + s * 0.5); g.addColorStop(0, t.gradient[0]); g.addColorStop(1, t.gradient[1]); fill = g; }
      if (tpl.shadow && t.shadow !== false) { ctx.shadowColor = tpl.shadow.color; ctx.shadowBlur = s * tpl.shadow.blur; ctx.shadowOffsetY = s * tpl.shadow.y; }
      if (t.stroke) { ctx.lineJoin = "round"; ctx.strokeStyle = t.stroke.color; ctx.lineWidth = s * t.stroke.w * 2; ctx.strokeText(it.text, x, y); ctx.shadowColor = "transparent"; }
      if (t.glow) { ctx.shadowColor = t.glow; ctx.shadowBlur = s * 0.45; ctx.shadowOffsetY = 0; }
      ctx.fillStyle = fill; ctx.fillText(it.text, x, y);
      if (t.glow) ctx.fillText(it.text, x, y);
      ctx.restore();
      x += it.w + r.sp;
    });
    ctx.restore();
    ctx.lineCap = "round"; ctx.strokeStyle = dc;
    var de = _csE.outCubic(dp);
    if (t.deco === "circle" && r.first && dp > 0) {
      var rx = r.w / 2 + s * 0.45, ry = s * 0.72, a0 = Math.PI * 0.62, a1 = Math.PI * 2.5;
      ctx.lineWidth = s * 0.075;
      ctx.beginPath(); ctx.ellipse(cx, r.cy, rx, ry, -0.06, a0, a0 + (a1 - a0) * de); ctx.stroke();
      if (dp >= 1) {
        ctx.lineWidth = s * 0.05;
        ctx.beginPath(); ctx.ellipse(cx + s * 0.05, r.cy - s * 0.04, rx * 1.03, ry * 0.95, -0.1, Math.PI * 2.4, Math.PI * 2.75); ctx.stroke();
      }
    }
    if (t.deco === "underline" && r.last && dp > 0) {
      var uy = r.cy + s * 0.62, ux0 = r.x - s * 0.15, ux1 = r.x + r.w + s * 0.05;
      ctx.save();
      ctx.beginPath(); ctx.rect(ux0 - s * 0.4, uy - s * 0.5, (ux1 - ux0 + s * 0.5) * de, s); ctx.clip();
      ctx.lineWidth = s * 0.07;
      ctx.beginPath(); ctx.moveTo(ux0, uy + s * 0.05); ctx.quadraticCurveTo((ux0 + ux1) / 2, uy - s * 0.05, ux1, uy - s * 0.04); ctx.stroke();
      ctx.lineWidth = s * 0.035;
      ctx.beginPath(); ctx.moveTo(ux0 - s * 0.2, uy + s * 0.1); ctx.lineTo(ux0 + s * 0.4, uy + s * 0.06); ctx.stroke();
      ctx.restore();
    }
    if (t.arrow && r.last && dp > 0) {
      ctx.save();
      ctx.strokeStyle = t.arrow; ctx.lineWidth = s * 0.07;
      var ax = cx, ay0 = r.cy + s * 0.85, ay1 = r.cy + s * 2.3;
      ctx.beginPath(); ctx.rect(ax - s * 2, ay1 - (ay1 - ay0 + s * 0.4) * de, s * 4, (ay1 - ay0 + s * 0.6) * de); ctx.clip();
      ctx.beginPath(); ctx.moveTo(ax + s * 0.05, ay0);
      ctx.bezierCurveTo(ax - s * 0.2, ay0 + s * 0.6, ax + s * 0.35, ay0 + s * 0.9, ax + s * 0.1, ay0 + s * 1.15);
      ctx.bezierCurveTo(ax - s * 0.25, ay0 + s * 1.4, ax - s * 0.3, ay1 - s * 0.1, ax - s * 0.05, ay1);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ax - s * 0.28, ay0 + s * 0.32); ctx.lineTo(ax + s * 0.05, ay0); ctx.lineTo(ax + s * 0.3, ay0 + s * 0.36); ctx.stroke();
      ctx.restore();
    }
    if (t.burst && r.first) {
      var bR = t.burstSide === "r", bp = pad(r);
      _csBurst(ctx, bR ? r.x + r.w + bp + s * 0.1 : r.x - bp - s * 0.1, r.cy - s * 0.55, s, bR ? 1 : -1, t.burst, dp);
    }
    if (t.swoosh && r.last) _csSwoosh(ctx, r.x - pad(r) - s * 0.2, r.x + r.w + pad(r) + s * 0.1, r.cy + s * (pad(r) ? 0.95 : 0.72), s, t.swoosh, dp);
    if (t.icon && r.last) {
      var isz = s * (t.icon.size || 1.2);
      _csIcon(ctx, t.icon.type, r.x + r.w + pad(r) + s * 0.3 + isz / 2 + (t.icon.dx || 0) * s, r.cy + (t.icon.dy || 0) * s, isz, t.icon.color, dp);
    }
    if (t.deco === "sparks" && r.first && dp > 0) {
      ctx.globalAlpha = Math.min(1, dp * 2);
      ctx.lineWidth = s * 0.045 * (0.4 + 0.6 * de);
      [[-1, -0.55, -1.35, -0.85], [-1, -0.15, -1.45, -0.2], [-1, 0.25, -1.35, 0.45]].forEach(function (k) {
        ctx.beginPath(); ctx.moveTo(r.x - s * 0.12 + k[0] * s * 0.12, r.cy + k[1] * s * 0.5); ctx.lineTo(r.x + k[2] * s * 0.25, r.cy + k[3] * s * 0.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r.x + r.w + s * 0.12 - k[0] * s * 0.12, r.cy + k[1] * s * 0.5); ctx.lineTo(r.x + r.w - k[2] * s * 0.25, r.cy + k[3] * s * 0.5); ctx.stroke();
      });
    }
    ctx.restore();
  });
  ctx.restore();
}
