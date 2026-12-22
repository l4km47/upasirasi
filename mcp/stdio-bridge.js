#!/usr/bin/env node
"use strict";

const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const DEFAULT_PORT = 47832;
const NOT_RUNNING = "Upasirasi MCP server is not running. Open Upasirasi in DaVinci Resolve > Workspace > Workflow Integrations and start MCP server.";

function validPort(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : 0;
}

function flagPort() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const m = /^--port(?:=(.*))?$/.exec(args[i]);
    if (!m) continue;
    const p = validPort(m[1] !== undefined ? m[1] : args[i + 1]);
    if (!p) {
      process.stderr.write("--port needs a number from 1 to 65535\n");
      process.exit(2);
    }
    return p;
  }
  return 0;
}

const FLAG_PORT = flagPort();

function userDataDir() {
  return process.platform === "win32"
    ? process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming")
    : path.join(os.homedir(), "Library", "Application Support");
}

function targetPort() {
  if (FLAG_PORT) return FLAG_PORT;
  const env = validPort(process.env.UPASIRASI_MCP_PORT);
  if (env) return env;
  try {
    const p = validPort(JSON.parse(fs.readFileSync(path.join(userDataDir(), "upasirasi-mcp.json"), "utf8")).port);
    if (p) return p;
  } catch (e) {}
  return DEFAULT_PORT;
}

let sessionId = "";

function write(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function requestIds(msg) {
  return (Array.isArray(msg) ? msg : [msg])
    .filter((m) => m && typeof m === "object" && m.method && m.id !== undefined && m.id !== null)
    .map((m) => m.id);
}

function replyError(ids, message) {
  process.stderr.write(message + "\n");
  ids.forEach((id) => write({ jsonrpc: "2.0", id, error: { code: -32000, message } }));
}

function forward(line, msg) {
  return new Promise((resolve) => {
    const ids = requestIds(msg);
    const body = Buffer.from(line, "utf8");
    const headers = {
      "Content-Type": "application/json",
      "Content-Length": body.length,
      Accept: "application/json, text/event-stream"
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      if (error) replyError(ids, error);
      resolve();
    };
    const req = http.request({ host: "127.0.0.1", port: targetPort(), path: "/mcp", method: "POST", headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("error", (e) => finish("Lost the connection to Upasirasi: " + e.message));
      res.on("aborted", () => finish("Lost the connection to Upasirasi before it answered."));
      res.on("end", () => {
        const sid = res.headers["mcp-session-id"];
        if (sid) sessionId = String(sid);
        const text = Buffer.concat(chunks).toString("utf8");
        if (res.statusCode === 202 || !text.trim()) return finish();
        let data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          return finish("Upasirasi sent an answer that isn't JSON (HTTP " + res.statusCode + ").");
        }
        if (res.statusCode >= 400) return finish((data.error && data.error.message) || "HTTP " + res.statusCode);
        if (Array.isArray(data)) data.forEach(write);
        else write(data);
        finish();
      });
    });
    req.on("error", (e) => {
      const down = e.code === "ECONNREFUSED" || e.code === "ENOTFOUND";
      finish(down ? NOT_RUNNING : "Couldn't reach Upasirasi: " + e.message);
    });
    req.end(body);
  });
}

let handshake = Promise.resolve();

function onLine(line) {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch (e) {
    write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  const run = handshake.then(() => forward(line, msg));
  if (!Array.isArray(msg) && msg && msg.method === "initialize") handshake = run;
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let at;
  while ((at = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, at).replace(/\r$/, "");
    buffer = buffer.slice(at + 1);
    onLine(line);
  }
});
process.stdin.on("end", () => {
  if (buffer.trim()) onLine(buffer);
  buffer = "";
});
process.stdout.on("error", () => process.exit(0));
