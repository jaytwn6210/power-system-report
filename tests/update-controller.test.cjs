const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createUpdateController } = require("../desktop/update-controller.cjs");

function fixture(packaged = true) {
  const updater = new EventEmitter();
  const sent = [];
  const app = { isPackaged: packaged, getVersion: () => "0.2.0" };
  const controller = createUpdateController({ app, autoUpdater: updater, windows: () => [{ webContents: { send: (...args) => sent.push(args) } }] });
  return { updater, controller, sent };
}

(async () => {
  const current = fixture();
  current.updater.checkForUpdates = async () => { current.updater.emit("checking-for-update"); current.updater.emit("update-not-available"); };
  await current.controller.action("check");
  assert.equal(current.controller.getState().phase, "current");
  assert.equal(current.updater.autoDownload, false);
  assert.equal(current.updater.autoInstallOnAppQuit, false);

  const newer = fixture();
  newer.updater.checkForUpdates = async () => { newer.updater.emit("checking-for-update"); newer.updater.emit("update-available", { version: "0.3.0" }); };
  newer.updater.downloadUpdate = async () => { newer.updater.emit("download-progress", { percent: 48.8 }); newer.updater.emit("update-downloaded", { version: "0.3.0" }); };
  let installed = false;
  newer.updater.quitAndInstall = () => { installed = true; };
  await newer.controller.action("check");
  assert.equal(newer.controller.getState().phase, "available");
  await newer.controller.action("download");
  assert.equal(newer.controller.getState().phase, "downloaded");
  await newer.controller.action("install");
  assert.equal(installed, true);
  assert.ok(newer.sent.some(([, state]) => state.message.includes("48%")));

  const offline = fixture();
  offline.updater.checkForUpdates = async () => { throw new Error("offline"); };
  await offline.controller.action("check");
  assert.equal(offline.controller.getState().phase, "error");
  assert.match(offline.controller.getState().message, /offline/);

  const failedDownload = fixture();
  failedDownload.updater.checkForUpdates = async () => failedDownload.updater.emit("update-available", { version: "0.3.0" });
  failedDownload.updater.downloadUpdate = async () => { throw new Error("download interrupted"); };
  await failedDownload.controller.action("check");
  await failedDownload.controller.action("download");
  assert.equal(failedDownload.controller.getState().phase, "error");

  const development = fixture(false);
  assert.equal((await development.controller.action("check")).phase, "unavailable");
  console.log("update controller tests passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
