var _secfs = cep_node.require("fs");
var _secpath = cep_node.require("path");
var _secos = cep_node.require("os");
var _seccp = cep_node.require("child_process");

var SECRETS_FILE = "upasirasi_secrets.dat";
var SECRETS_SERVICE = "io.github.l4km47.upasirasi";
var _SEC_LEGACY = { gemini: "sinhala_gemini_key.txt", eleven: "sinhala_elevenlabs_key.txt" };
var _secCache = null;

function _secDir() { return new CSInterface().getSystemPath(SystemPath.USER_DATA); }
function _secPath() { return _secpath.join(_secDir(), SECRETS_FILE); }

function _secPs(script, input) {
  var exe = _secpath.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return _seccp.execFileSync(exe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    { input: input, windowsHide: true, timeout: 20000, maxBuffer: 1 << 20 }).toString("utf8").trim();
}

var _SEC_PS_PROTECT = "Add-Type -AssemblyName System.Security;" +
  "$t=[Console]::In.ReadToEnd();" +
  "$b=[Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($t),[Text.Encoding]::UTF8.GetBytes('" + SECRETS_SERVICE + "'),'CurrentUser');" +
  "[Console]::Out.Write([Convert]::ToBase64String($b))";
var _SEC_PS_UNPROTECT = "Add-Type -AssemblyName System.Security;" +
  "$t=[Console]::In.ReadToEnd().Trim();" +
  "$b=[Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($t),[Text.Encoding]::UTF8.GetBytes('" + SECRETS_SERVICE + "'),'CurrentUser');" +
  "[Console]::Out.Write([Text.Encoding]::UTF8.GetString($b))";

function _secMacSet(json) {
  var hex = Buffer.from(json, "utf8").toString("hex");
  _seccp.execFileSync("/usr/bin/security", ["-i"], {
    input: "add-generic-password -U -s " + SECRETS_SERVICE + " -a keys -X " + hex + "\n", timeout: 20000
  });
}
function _secMacGet() {
  try {
    var hex = _seccp.execFileSync("/usr/bin/security", ["find-generic-password", "-s", SECRETS_SERVICE, "-a", "keys", "-w"],
      { timeout: 20000, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8").trim();
    if (/^[0-9a-f]+$/i.test(hex) && hex.length % 2 === 0) return Buffer.from(hex, "hex").toString("utf8");
    return hex;
  } catch (e) { return ""; }
}

function _secWrite(obj) {
  var json = JSON.stringify(obj);
  var plat = _secos.platform();
  if (plat === "win32") {
    var enc = _secPs(_SEC_PS_PROTECT, json);
    if (!/^[A-Za-z0-9+\/=]+$/.test(enc)) throw new Error("Windows couldn't encrypt the key.");
    _secfs.writeFileSync(_secPath(), "dpapi:" + enc, "utf8");
  } else if (plat === "darwin") {
    _secMacSet(json);
    _secfs.writeFileSync(_secPath(), "keychain:", "utf8");
  } else {
    throw new Error("Saving keys isn't supported on this system.");
  }
}

function _secRead() {
  var raw = "";
  try { raw = _secfs.readFileSync(_secPath(), "utf8").trim(); } catch (e) { return {}; }
  try {
    if (raw.indexOf("dpapi:") === 0) return JSON.parse(_secPs(_SEC_PS_UNPROTECT, raw.slice(6)) || "{}");
    if (raw.indexOf("keychain:") === 0) return JSON.parse(_secMacGet() || "{}");
  } catch (e) {}
  return {};
}

function _secWipe(p) {
  try {
    var n = _secfs.statSync(p).size;
    _secfs.writeFileSync(p, Buffer.alloc(Math.max(n, 64)));
    _secfs.unlinkSync(p);
  } catch (e) {}
}

function _secMigrate(obj) {
  var changed = false;
  Object.keys(_SEC_LEGACY).forEach(function (k) {
    var p = _secpath.join(_secDir(), _SEC_LEGACY[k]);
    var v = "";
    try { v = _secfs.readFileSync(p, "utf8").trim(); } catch (e) { return; }
    if (v && !obj[k]) { obj[k] = v; changed = true; }
  });
  if (changed) {
    try { _secWrite(obj); } catch (e) { return; }
  }
  Object.keys(_SEC_LEGACY).forEach(function (k) {
    var p = _secpath.join(_secDir(), _SEC_LEGACY[k]);
    if (_secfs.existsSync(p) && (obj[k] || !changed)) _secWipe(p);
  });
}

function secretsAll() {
  if (_secCache) return _secCache;
  var obj = _secRead();
  _secMigrate(obj);
  _secCache = obj;
  return obj;
}

function secretGet(name) { return String(secretsAll()[name] || ""); }

function secretSet(name, value) {
  var obj = {};
  var cur = secretsAll();
  Object.keys(cur).forEach(function (k) { obj[k] = cur[k]; });
  value = String(value || "").trim();
  if (value) obj[name] = value; else delete obj[name];
  _secWrite(obj);
  _secCache = obj;
  return true;
}

function secretsBackend() {
  var p = _secos.platform();
  return p === "win32" ? "Windows DPAPI" : p === "darwin" ? "the macOS Keychain" : "";
}
