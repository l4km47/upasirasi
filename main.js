const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const path = require("path");

let mainWindow = null;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 420,
        height: 820,
        minWidth: 320,
        minHeight: 480,
        useContentSize: true,
        backgroundColor: "#28282e",
        title: "Upasirasi",
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            nodeIntegration: true,
            contextIsolation: false,
            sandbox: false
        }
    });
    mainWindow.setMenu(null);
    mainWindow.on("close", function () { app.quit(); });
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

app.on("ready", createWindow);
app.on("window-all-closed", function () { app.quit(); });
