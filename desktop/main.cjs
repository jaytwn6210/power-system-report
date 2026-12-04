const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { autoUpdater } = require("electron-updater");
const { createUpdateController } = require("./update-controller.cjs");
const updates = createUpdateController({ app, autoUpdater, windows: () => BrowserWindow.getAllWindows() });
ipcMain.handle("update:get-state", () => updates.getState());
ipcMain.handle("update:action", async (_event, action) => {
  const state = await updates.action(action);
  if (action === "check" && updates.canOpenWorkspace()) {
    for (const window of BrowserWindow.getAllWindows()) openWorkspace(window);
  }
  return state;
});
ipcMain.handle("app:close", () => app.quit());

const openWorkspace = (window) => {
  if (!window || window.isDestroyed() || !window.awaitingUpdateGate || !updates.canOpenWorkspace()) return;
  window.awaitingUpdateGate = false;
  window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
};

const createWindow = () => {
  const window = new BrowserWindow({
    width: 1500,
    height: 980,
    minWidth: 1100,
    minHeight: 720,
    show: false,
    backgroundColor: "#f4f7f8",
    icon: path.join(__dirname, "assets", "Power_System.ico"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.awaitingUpdateGate = true;
  window.loadFile(path.join(__dirname, "launch-gate.html"));
  window.webContents.once("did-finish-load", async () => {
    if (!app.isPackaged) { openWorkspace(window); return; }
    await updates.action("check");
    openWorkspace(window);
  });
  window.once("ready-to-show", () => window.show());
  return window;
};

ipcMain.handle("project:save", async (_event, { suggestedName, data }) => {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: "儲存電力系統專案檔",
    defaultPath: suggestedName,
    filters: [{ name: "電力系統專案檔", extensions: ["json"] }],
  });
  if (canceled || !filePath) return { canceled: true };
  await fs.writeFile(filePath, data, "utf8");
  return { canceled: false, name: path.basename(filePath) };
});

ipcMain.handle("report:print", async (event) => {
  if (!updates.canOpenWorkspace()) throw new Error("請先完成版本檢查或更新。");
  return new Promise((resolve, reject) => {
    event.sender.print({
      silent: false,
      printBackground: true,
      landscape: true,
      margins: { marginType: "none" },
    }, (success, failureReason) => {
      if (success) resolve({ canceled: false });
      else if (/cancel/i.test(failureReason || "")) resolve({ canceled: true });
      else reject(new Error(failureReason || "列印失敗"));
    });
  });
});

app.whenReady().then(() => {
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
