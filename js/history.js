var HIST_KEEP = 30;
var _hist = { key: "", label: "", cur: "" };

function _histRoot() {
  var os = cep_node.require("os"), path = cep_node.require("path");
  var base = os.platform() === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : path.join(os.homedir(), "AppData", "Roaming");
  return path.join(base, "Upasirasi", "history");
}
function _histHash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
function _histDir() {
  var path = cep_node.require("path"), fs = cep_node.require("fs");
  var d = path.join(_histRoot(), (_hist.label.replace(/[^\w\- ]+/g, "_").slice(0, 40) || "project") + "_" + _histHash(_hist.key));
  try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
  return d;
}

async function histRefreshKey() {
  var r = await callJsx("ppHasActiveSequence()");
  if (!r || !r.ok) return false;
  _hist.key = (r.project || "") + "|" + (r.name || "");
  _hist.label = (r.project ? String(r.project).split(/[\\/]/).pop().replace(/\.prproj$/i, "") + " " : "") + (r.name || "");
  return true;
}

function histList() {
  if (!_hist.key) return [];
  var fs = cep_node.require("fs"), path = cep_node.require("path"), d = _histDir(), out = [];
  try {
    fs.readdirSync(d).forEach(function (f) {
      if (!/\.json$/.test(f)) return;
      try { var e = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); e.id = f.replace(/\.json$/, ""); delete e.segments; out.push(e); } catch (x) {}
    });
  } catch (e) {}
  return out.sort(function (a, b) { return b.created - a.created; });
}

function _histWrite(id, e) {
  var fs = cep_node.require("fs"), path = cep_node.require("path");
  try { fs.writeFileSync(path.join(_histDir(), id + ".json"), JSON.stringify(e)); } catch (x) {}
}
function _histRead(id) {
  var fs = cep_node.require("fs"), path = cep_node.require("path");
  try { return JSON.parse(fs.readFileSync(path.join(_histDir(), id + ".json"), "utf8")); } catch (x) { return null; }
}

async function histNew(segs, meta) {
  if (!(await histRefreshKey())) return;
  var id = Date.now().toString(36);
  _histWrite(id, { created: Date.now(), saved: Date.now(), name: "", meta: meta || {}, lines: segs.length, first: (segs[0] && segs[0].text || "").slice(0, 60), segments: segs.map(copySegment) });
  _hist.cur = id;
  var fs = cep_node.require("fs"), path = cep_node.require("path");
  histList().slice(HIST_KEEP).forEach(function (e) { if (!e.pinned) { try { fs.unlinkSync(path.join(_histDir(), e.id + ".json")); } catch (x) {} } });
  histRender();
}

function histAutosave(segs) {
  if (!_hist.key || !_hist.cur) return;
  var e = _histRead(_hist.cur);
  if (!e) return;
  e.segments = segs.map(copySegment); e.saved = Date.now(); e.lines = segs.length; e.first = (segs[0] && segs[0].text || "").slice(0, 60);
  _histWrite(_hist.cur, e);
}

function histOpen(id) {
  var e = _histRead(id);
  if (!e || !e.segments) return;
  _hist.cur = id;
  currentSegments = e.segments.map(function (s) { ensureWords(s); return s; });
  $("segCount").textContent = currentSegments.length;
  $("previewSection").style.display = "";
  $("reviewEmpty").style.display = "none";
  reviewShow(true);
  histRender();
}

function histDelete(id) {
  var fs = cep_node.require("fs"), path = cep_node.require("path");
  try { fs.unlinkSync(path.join(_histDir(), id + ".json")); } catch (x) {}
  if (_hist.cur === id) _hist.cur = "";
  histRender();
}

function _histText(e) {
  var d = new Date(e.created), src = e.meta && e.meta.source ? e.meta.source + ", " : "";
  return (e.name || (d.toLocaleDateString() + " " + d.toLocaleTimeString().replace(/:\d\d(\s|$)/, "$1"))) + " · " + src + e.lines + " lines · " + (e.first || "");
}

function histRender() {
  var sel = $("histSelect"); if (!sel) return;
  var list = histList();
  $("histRow").style.display = list.length ? "" : "none";
  sel.innerHTML = "";
  list.forEach(function (e) {
    var o = document.createElement("option");
    o.value = e.id; o.textContent = (e.id === _hist.cur ? "Open: " : "") + _histText(e);
    if (e.id === _hist.cur) o.selected = true;
    sel.appendChild(o);
  });
}

async function initHistory() {
  if (!$("histSelect")) return;
  $("histOpenBtn").addEventListener("click", function () { if ($("histSelect").value) histOpen($("histSelect").value); });
  $("histDelBtn").addEventListener("click", function () { var id = $("histSelect").value; if (id && confirm("Delete this saved transcript?")) histDelete(id); });
  if (await histRefreshKey()) histRender();
}
