const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function launch({ packaged = true, check }) {
  const windows = [];
  const handlers = new Map();
  const app = new EventEmitter();
  app.isPackaged = packaged;
  app.getVersion = () => "1.0.1";
  app.whenReady = () => Promise.resolve();
  app.quit = () => {};
  const updater = new EventEmitter();
  updater.checkForUpdates = check(updater);
  class Window extends EventEmitter {
    constructor() {
      super();
      this.loaded = [];
      this.webContents = new EventEmitter();
      this.webContents.send = () => {};
      windows.push(this);
    }
    loadFile(file) {
      this.loaded.push(path.basename(file));
      queueMicrotask(() => this.webContents.emit("did-finish-load"));
    }
    isDestroyed() { return false; }
    show() {}
  }
  Window.getAllWindows = () => windows;
  const electron = { app, BrowserWindow: Window, dialog: {}, ipcMain: { handle: (name, fn) => handlers.set(name, fn) } };
  const desktopDir = path.resolve(__dirname, "../desktop");
  const source = fs.readFileSync(path.join(desktopDir, "main.cjs"), "utf8");
  vm.runInNewContext(source, {
    require: (id) => id === "electron" ? electron : id === "electron-updater" ? { autoUpdater: updater } : id === "./update-controller.cjs" ? require("../desktop/update-controller.cjs") : require(id),
    __dirname: desktopDir,
    process,
  }, { filename: "main.cjs" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { windows, handlers, updater };
}

(async () => {
  const current = await launch({ check: (updater) => async () => updater.emit("update-not-available") });
  assert.deepEqual(current.windows[0].loaded, ["launch-gate.html", "index.html"], "最新版才應載入工作台");

  const newer = await launch({ check: (updater) => async () => updater.emit("update-available", { version: "1.0.2" }) });
  assert.deepEqual(newer.windows[0].loaded, ["launch-gate.html"], "發現新版時不得載入工作台");
  assert.equal(newer.handlers.get("update:get-state")().phase, "available");

  const offline = await launch({ check: (updater) => async () => { throw new Error("offline"); } });
  assert.deepEqual(offline.windows[0].loaded, ["launch-gate.html"], "離線時不得載入工作台");
  offline.updater.checkForUpdates = async () => offline.updater.emit("update-not-available");
  await offline.handlers.get("update:action")(null, "check");
  assert.deepEqual(offline.windows[0].loaded, ["launch-gate.html", "index.html"], "重試成功後才能進入工作台");

  const development = await launch({ packaged: false, check: () => async () => { throw new Error("development must not check online"); } });
  assert.deepEqual(development.windows[0].loaded, ["launch-gate.html", "index.html"]);
  console.log("desktop startup tests passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
