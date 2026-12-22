(function () {
  "use strict";
  if (!window.HOST || !window.HOST.isResolve) return;

  var http = cep_node.require("http");
  var fs = cep_node.require("fs");
  var os = cep_node.require("os");
  var path = cep_node.require("path");
  var crypto = cep_node.require("crypto");

  var SERVER_NAME = "upasirasi-davinci-mcp";
  var DEFAULT_PORT = 47832;
  var PROTOCOLS = ["2025-03-26", "2024-11-05"];
  var MAX_BODY = 16 * 1024 * 1024;
  var LOG_MAX = 100;
  var KEEPALIVE_MS = 15000;
  var LOCAL_NAMES = ["127.0.0.1", "localhost", "[::1]", "::1"];
  var INSTRUCTIONS =
    "Controls DaVinci Resolve Studio and the Upasirasi subtitle panel that is open in it. Start with resolve_status or upasirasi_state. " +
    "Track, clip and line indexes start at 1. Frames are counted from the start of the timeline (0 is the first frame) unless a tool says otherwise. " +
    "Clip ids come from resolve_clips and media ids from resolve_media_pool. Calls run one at a time, in order. " +
    "Delete actions happen at once and are not confirmed. Use resolve_call for Resolve API methods that have no tool.";

  var tools = [], toolByName = {};
  var resources = [], resourceByUri = {};
  var listeners = [];
  var log = [], logId = 0;
  var server = null, sockets = [], streams = [];
  var closedSessions = {};
  var state = { running: false, port: 0, error: "" };
  var version = "0.0.0";
  try { version = JSON.parse(fs.readFileSync(path.join(new CSInterface().getSystemPath(SystemPath.EXTENSION), "version.json"), "utf8")).version; } catch (e) {}

  function notify() { listeners.slice().forEach(function (f) { try { f(); } catch (e) {} }); }

  function userDataDir() {
    return process.platform === "win32"
      ? (process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"))
      : path.join(os.homedir(), "Library", "Application Support");
  }
  function discoveryFile() { return path.join(userDataDir(), "upasirasi-mcp.json"); }
  function writeDiscovery(port) {
    try { fs.writeFileSync(discoveryFile(), JSON.stringify({ port: port, pid: process.pid, startedAt: new Date().toISOString() })); } catch (e) {}
  }
  function removeDiscovery() {
    try {
      var d = JSON.parse(fs.readFileSync(discoveryFile(), "utf8"));
      if (d.pid === process.pid) fs.unlinkSync(discoveryFile());
    } catch (e) {}
  }

  function rpcError(code, message) { var e = new Error(message); e.rpc = code; return e; }

  function typeOk(v, t) {
    if (t instanceof Array) return t.some(function (x) { return typeOk(v, x); });
    if (t === "string") return typeof v === "string";
    if (t === "number") return typeof v === "number" && isFinite(v);
    if (t === "integer") return typeof v === "number" && isFinite(v) && Math.floor(v) === v;
    if (t === "boolean") return typeof v === "boolean";
    if (t === "array") return v instanceof Array;
    if (t === "object") return !!v && typeof v === "object" && !(v instanceof Array);
    return true;
  }
  function validate(schema, v, where) {
    if (!schema) return;
    if (schema.type && !typeOk(v, schema.type)) throw new Error(where + " must be " + [].concat(schema.type).join(" or ") + ".");
    if (schema.enum && schema.enum.indexOf(v) < 0) throw new Error(where + " must be one of: " + schema.enum.join(", ") + ".");
    if (typeof v === "number") {
      if (schema.minimum != null && v < schema.minimum) throw new Error(where + " must be " + schema.minimum + " or more.");
      if (schema.maximum != null && v > schema.maximum) throw new Error(where + " must be " + schema.maximum + " or less.");
    }
    if (v instanceof Array && schema.items) v.forEach(function (x, i) { validate(schema.items, x, where + "[" + i + "]"); });
    if (schema.properties && v && typeof v === "object" && !(v instanceof Array)) {
      (schema.required || []).forEach(function (k) { if (v[k] === undefined || v[k] === null) throw new Error((where === "arguments" ? "" : where + ".") + k + " is required."); });
      Object.keys(v).forEach(function (k) {
        var known = Object.prototype.hasOwnProperty.call(schema.properties, k);
        if (!known) {
          if (schema.additionalProperties === false) throw new Error("Unknown argument " + k + ". Use: " + Object.keys(schema.properties).join(", ") + ".");
          return;
        }
        if (v[k] !== undefined && v[k] !== null) validate(schema.properties[k], v[k], where === "arguments" ? k : where + "." + k);
      });
    }
  }

  function registerTool(def) {
    if (toolByName[def.name]) throw new Error("Tool registered twice: " + def.name);
    toolByName[def.name] = def;
    tools.push(def);
  }
  function registerResource(def) {
    if (resourceByUri[def.uri]) throw new Error("Resource registered twice: " + def.uri);
    resourceByUri[def.uri] = def;
    resources.push(def);
  }

  function preview(v, n) {
    var s = "";
    try { s = typeof v === "string" ? v : JSON.stringify(v); } catch (e) { s = String(v); }
    s = String(s === undefined ? "" : s).replace(/\s+/g, " ");
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }
  function addLog(entry) {
    entry.id = ++logId;
    log.push(entry);
    if (log.length > LOG_MAX) log.shift();
    notify();
  }

  var queue = [], active = false;
  function yieldPaint() {
    return new Promise(function (resolve) {
      var done = false;
      var go = function () { if (done) return; done = true; setTimeout(resolve, 0); };
      try { requestAnimationFrame(go); } catch (e) {}
      setTimeout(go, 30);
    });
  }
  function enqueue(job) {
    return new Promise(function (resolve, reject) {
      queue.push({ job: job, resolve: resolve, reject: reject });
      notify();
      pump();
    });
  }
  async function pump() {
    if (active) return;
    active = true;
    while (queue.length) {
      var q = queue.shift();
      await yieldPaint();
      try { q.resolve(await q.job()); } catch (e) { q.reject(e); }
    }
    active = false;
    notify();
  }

  function logged(name, args, session, reqId, run) {
    var key = session + "|" + JSON.stringify(reqId);
    pending[key] = { cancelled: false };
    var mark = pending[key];
    return enqueue(async function () {
      if (mark.cancelled) throw new Error("Cancelled before it started.");
      var t0 = Date.now(), entry = { time: t0, tool: name, argsPreview: preview(args, 160) };
      try {
        var out = await run();
        entry.ok = true;
        entry.summary = preview(out && out.__content ? out.summary || "" : out, 160);
        return out;
      } catch (e) {
        entry.ok = false;
        entry.summary = preview(String(e && e.message || e), 240);
        throw e;
      } finally {
        entry.durationMs = Date.now() - t0;
        addLog(entry);
      }
    }).finally(function () { delete pending[key]; });
  }
  var pending = {};

  function toolList() {
    return tools.map(function (t) {
      var o = { name: t.name, description: t.description, inputSchema: t.inputSchema };
      if (t.annotations) o.annotations = t.annotations;
      return o;
    });
  }

  async function callTool(params, session, id) {
    var name = params && params.name, t = Object.prototype.hasOwnProperty.call(toolByName, name) ? toolByName[name] : null;
    if (!t) throw rpcError(-32602, "Unknown tool: " + name);
    var args = params.arguments == null ? {} : params.arguments;
    try {
      var out = await logged(name, args, session, id, async function () {
        validate(t.inputSchema, args, "arguments");
        return await t.run(args);
      });
      if (out && out.__content) return { content: out.__content, isError: false };
      return { content: [{ type: "text", text: typeof out === "string" ? out : JSON.stringify(out === undefined ? null : out, null, 1) }], isError: false };
    } catch (e) {
      return { content: [{ type: "text", text: String(e && e.message || e) }], isError: true };
    }
  }

  async function readResource(params, session, id) {
    var uri = params && params.uri, r = Object.prototype.hasOwnProperty.call(resourceByUri, uri) ? resourceByUri[uri] : null;
    if (!r) throw rpcError(-32002, "Resource not found: " + uri);
    var data = await logged("read " + uri, {}, session, id, async function () { return await r.read(); });
    return { contents: [{ uri: uri, mimeType: r.mimeType || "application/json", text: typeof data === "string" ? data : JSON.stringify(data, null, 1) }] };
  }

  async function dispatch(method, params, session, id) {
    switch (method) {
      case "initialize":
        var want = params && params.protocolVersion;
        return {
          protocolVersion: PROTOCOLS.indexOf(want) >= 0 ? want : PROTOCOLS[0],
          capabilities: { tools: { listChanged: false }, resources: { listChanged: false, subscribe: false } },
          serverInfo: { name: SERVER_NAME, version: version },
          instructions: INSTRUCTIONS
        };
      case "ping": return {};
      case "tools/list": return { tools: toolList() };
      case "tools/call": return await callTool(params, session, id);
      case "resources/list":
        return { resources: resources.map(function (r) { return { uri: r.uri, name: r.name, description: r.description, mimeType: r.mimeType || "application/json" }; }) };
      case "resources/templates/list": return { resourceTemplates: [] };
      case "resources/read": return await readResource(params, session, id);
      default: throw rpcError(-32601, "Method not found: " + method);
    }
  }

  async function handleMessage(msg, session) {
    if (!msg || typeof msg !== "object" || msg instanceof Array || msg.jsonrpc !== "2.0") {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid JSON-RPC request" } };
    }
    var isNote = msg.id === undefined || msg.id === null;
    if (typeof msg.method !== "string") {
      if (!isNote && (msg.result !== undefined || msg.error !== undefined)) return null;
      return { jsonrpc: "2.0", id: isNote ? null : msg.id, error: { code: -32600, message: "Invalid JSON-RPC request" } };
    }
    if (isNote) {
      if (msg.method === "notifications/cancelled" && msg.params) {
        var p = pending[session + "|" + JSON.stringify(msg.params.requestId)];
        if (p) p.cancelled = true;
      }
      return null;
    }
    try {
      return { jsonrpc: "2.0", id: msg.id, result: await dispatch(msg.method, msg.params || {}, session, msg.id) };
    } catch (e) {
      return { jsonrpc: "2.0", id: msg.id, error: { code: e && e.rpc || -32603, message: String(e && e.message || e) } };
    }
  }

  function hostName(h) {
    var m = /^(\[[^\]]+\]|[^:]+)(?::\d+)?$/.exec(String(h || "").trim().toLowerCase());
    return m ? m[1] : "";
  }
  function allowed(req) {
    if (LOCAL_NAMES.indexOf(hostName(req.headers.host)) < 0) return false;
    var o = req.headers.origin;
    if (o === undefined) return true;
    var m = /^https?:\/\/([^\/]+)$/i.exec(String(o));
    return !!m && LOCAL_NAMES.indexOf(hostName(m[1])) >= 0;
  }

  function send(res, code, body, headers) {
    var h = { "Cache-Control": "no-store" };
    Object.keys(headers || {}).forEach(function (k) { h[k] = headers[k]; });
    var data = null;
    if (body !== null && body !== undefined) {
      data = Buffer.from(JSON.stringify(body), "utf8");
      h["Content-Type"] = "application/json";
      h["Content-Length"] = data.length;
    } else h["Content-Length"] = 0;
    if (res.writableEnded || res.destroyed) return;
    res.writeHead(code, h);
    res.end(data);
  }
  function httpError(res, code, message, rpc) {
    send(res, code, { jsonrpc: "2.0", id: null, error: { code: rpc || -32000, message: message } });
  }

  function readBody(req) {
    return new Promise(function (resolve, reject) {
      var chunks = [], size = 0, over = false;
      req.on("data", function (c) {
        size += c.length;
        if (size > MAX_BODY) { if (!over) { over = true; chunks = []; reject(rpcError(413, "Request body is larger than 16 MB.")); } return; }
        chunks.push(c);
      });
      req.on("end", function () { if (!over) resolve(Buffer.concat(chunks).toString("utf8")); });
      req.on("error", reject);
      req.on("aborted", function () { reject(new Error("Request aborted.")); });
    });
  }

  function sessionOf(req) {
    var s = req.headers["mcp-session-id"];
    return typeof s === "string" && /^[\x21-\x7e]{1,128}$/.test(s) ? s : "";
  }

  async function handlePost(req, res) {
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) { httpError(res, 415, "Content-Type must be application/json."); req.resume(); return; }
    var session = sessionOf(req);
    if (session && closedSessions[session]) { httpError(res, 404, "Session closed. Send initialize again."); req.resume(); return; }
    var text;
    try { text = await readBody(req); }
    catch (e) { httpError(res, e.rpc === 413 ? 413 : 400, e.message); return; }
    var msg;
    try { msg = JSON.parse(text); } catch (e) { httpError(res, 400, "Parse error", -32700); return; }
    var batch = msg instanceof Array;
    var list = batch ? msg : [msg];
    if (!list.length) { httpError(res, 400, "Empty batch", -32600); return; }
    if (list.some(function (m) { return m && m.method === "initialize"; })) session = crypto.randomBytes(16).toString("hex");
    var replies = (await Promise.all(list.map(function (m) { return handleMessage(m, session); }))).filter(Boolean);
    var headers = session ? { "Mcp-Session-Id": session } : {};
    if (!replies.length) { send(res, 202, null, headers); return; }
    send(res, 200, batch ? replies : replies[0], headers);
  }

  function handleStream(req, res) {
    if (!/text\/event-stream/i.test(req.headers.accept || "")) { httpError(res, 406, "GET needs Accept: text/event-stream."); return; }
    var session = sessionOf(req);
    if (session && closedSessions[session]) { httpError(res, 404, "Session closed. Send initialize again."); return; }
    var headers = { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "Connection": "keep-alive" };
    if (session) headers["Mcp-Session-Id"] = session;
    res.writeHead(200, headers);
    res.write(": connected\n\n");
    var s = { res: res, session: session, timer: setInterval(function () { try { res.write(": keep-alive\n\n"); } catch (e) {} }, KEEPALIVE_MS) };
    streams.push(s);
    var drop = function () { clearInterval(s.timer); streams = streams.filter(function (x) { return x !== s; }); };
    res.on("close", drop);
    res.on("error", drop);
  }

  function handleDelete(req, res) {
    var session = sessionOf(req);
    if (!session) { httpError(res, 400, "Mcp-Session-Id header is required."); return; }
    closedSessions[session] = true;
    streams.filter(function (s) { return s.session === session; }).forEach(function (s) { try { s.res.end(); } catch (e) {} });
    send(res, 200, { ok: true });
  }

  function resolveConnected() {
    try { return !!(window.ResolveHost && window.ResolveHost.util.resolveObj()); } catch (e) { return false; }
  }

  function onRequest(req, res) {
    if (!allowed(req)) { httpError(res, 403, "Only local requests are allowed."); req.resume(); return; }
    var url = String(req.url || "/").split("?")[0];
    if (url === "/health" && req.method === "GET") {
      send(res, 200, { ok: true, name: SERVER_NAME, version: version, resolveConnected: resolveConnected(), port: state.port });
      return;
    }
    if (url !== "/mcp") { httpError(res, 404, "Not found. The MCP endpoint is /mcp."); req.resume(); return; }
    if (req.method === "POST") { handlePost(req, res).catch(function (e) { httpError(res, 500, String(e && e.message || e), -32603); }); return; }
    if (req.method === "GET") { handleStream(req, res); return; }
    if (req.method === "DELETE") { handleDelete(req, res); return; }
    send(res, 405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed" } }, { Allow: "GET, POST, DELETE" });
    req.resume();
  }

  function start(port) {
    port = port == null ? DEFAULT_PORT : port;
    if (server) return Promise.resolve(status());
    return new Promise(function (resolve, reject) {
      var srv = http.createServer(onRequest);
      server = srv;
      srv.on("connection", function (s) {
        sockets.push(s);
        s.on("close", function () { sockets = sockets.filter(function (x) { return x !== s; }); });
      });
      var early = function (e) {
        server = null;
        state = { running: false, port: 0, error: e.code === "EADDRINUSE" ? "Port " + port + " is in use. Pick another port." : String(e.message || e) };
        notify();
        reject(new Error(state.error));
      };
      srv.once("error", early);
      srv.listen(port, "127.0.0.1", function () {
        srv.removeListener("error", early);
        srv.on("error", function (e) { state.error = String(e.message || e); notify(); });
        state = { running: true, port: srv.address().port, error: "" };
        writeDiscovery(state.port);
        notify();
        resolve(status());
      });
    });
  }

  function stop() {
    if (!server) return Promise.resolve(status());
    var srv = server;
    server = null;
    streams.slice().forEach(function (s) { clearInterval(s.timer); try { s.res.end(); } catch (e) {} });
    streams = [];
    queue.splice(0).forEach(function (q) { q.reject(new Error("The MCP server was stopped.")); });
    removeDiscovery();
    state = { running: false, port: 0, error: "" };
    return new Promise(function (resolve) {
      srv.close(function () { resolve(status()); });
      sockets.slice().forEach(function (s) { try { s.destroy(); } catch (e) {} });
      notify();
    });
  }

  function status() {
    return {
      running: state.running, port: state.port, error: state.error, version: version,
      tools: tools.length, resources: resources.length, queued: queue.length, busy: active,
      url: state.running ? "http://127.0.0.1:" + state.port + "/mcp" : ""
    };
  }

  window.addEventListener("beforeunload", function () { try { stop(); } catch (e) {} });

  window.UpasirasiMcpServer = {
    DEFAULT_PORT: DEFAULT_PORT,
    registerTool: registerTool,
    registerResource: registerResource,
    start: start,
    stop: stop,
    status: status,
    toolList: toolList,
    getLog: function () { return log.slice(); },
    clearLog: function () { log = []; notify(); },
    subscribe: function (f) { listeners.push(f); return function () { listeners = listeners.filter(function (x) { return x !== f; }); }; },
    discoveryFile: discoveryFile
  };
})();
