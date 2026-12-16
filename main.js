const { app, BrowserWindow, dialog, ipcMain, screen } = require("electron");
const path = require("path");
const fs = require("fs");

let mainWindow = null;
const APP_ID = "io.github.l4km47.upasirasi";
const ICON = path.join(__dirname, "icons", process.platform === "win32" ? "upasirasi.ico" : "upasirasi.png");

function boundsFile() {
    try { return path.join(app.getPath("userData"), "upasirasi-window.json"); } catch (e) { return null; }
}

function loadBounds() {
    const f = boundsFile();
    if (!f) return null;
    try {
        const b = JSON.parse(fs.readFileSync(f, "utf8"));
        if (!(b.width >= 320 && b.height >= 480)) return null;
        const visible = screen.getAllDisplays().some(function (d) {
            const a = d.workArea;
            return b.x < a.x + a.width - 60 && b.x + b.width > a.x + 60 && b.y >= a.y - 10 && b.y < a.y + a.height - 60;
        });
        return visible ? b : { width: b.width, height: b.height };
    } catch (e) { return null; }
}

function saveBounds() {
    const f = boundsFile();
    if (!f || !mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || mainWindow.isMaximized()) return;
    try { fs.writeFileSync(f, JSON.stringify(mainWindow.getBounds())); } catch (e) {}
}

function createWindow() {
    const saved = loadBounds() || {};
    mainWindow = new BrowserWindow({
        x: saved.x,
        y: saved.y,
        width: saved.width || 420,
        height: saved.height || 820,
        minWidth: 320,
        minHeight: 480,
        backgroundColor: "#28282e",
        title: "Upasirasi",
        icon: ICON,
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            nodeIntegration: true,
            contextIsolation: false,
            sandbox: false
        }
    });
    mainWindow.setMenu(null);
    try { mainWindow.setIcon(ICON); } catch (e) {}
    let timer = null;
    const later = function () { clearTimeout(timer); timer = setTimeout(saveBounds, 400); };
    mainWindow.on("resize", later);
    mainWindow.on("move", later);
    mainWindow.on("close", function () { saveBounds(); app.quit(); });
    mainWindow.loadFile("index.html");
}

ipcMain.on("ss-open-dialog", function (event, opts) {
    const props = [opts.folders ? "openDirectory" : "openFile"];
    if (opts.multi) props.push("multiSelections");
    if (opts.folders) props.push("createDirectory");
    const filters = (opts.fileTypes && opts.fileTypes.length)
        ? [{ name: "Supported files", extensions: opts.fileTypes }, { name: "All files", extensions: ["*"] }]
        : undefined;
    try {
        event.returnValue = dialog.showOpenDialogSync(mainWindow, {
            title: opts.title || undefined,
            defaultPath: opts.initialPath || undefined,
            properties: props,
            filters: filters
        }) || [];
    } catch (e) {
        event.returnValue = [];
    }
});

if (process.platform === "win32") { try { app.setAppUserModelId(APP_ID); } catch (e) {} }
app.on("ready", createWindow);
app.on("window-all-closed", function () { app.quit(); });
