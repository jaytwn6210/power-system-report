const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { createUpdateController } = require("../desktop/update-controller.cjs");
const { normalizeDownloadProgress } = require("../desktop/download-progress.cjs");

function fixture(packaged = true) {
  const updater = new EventEmitter();
  const sent = [];
  const app = { isPackaged: packaged, getVersion: () => "1.0.2" };
  const controller = createUpdateController({ app, autoUpdater: updater, windows: () => [{ webContents: { send: (...args) => sent.push(args) } }] });
  return { updater, controller, sent };
}

(async () => {
  const current = fixture();
  current.updater.checkForUpdates = async () => { current.updater.emit("checking-for-update"); current.updater.emit("update-not-available"); };
  await current.controller.action("check");
  assert.equal(current.controller.getState().phase, "current");
  assert.equal(current.controller.canOpenWorkspace(), true);
  assert.equal(current.updater.autoDownload, false);
  assert.equal(current.updater.autoInstallOnAppQuit, false);

  const newer = fixture();
  newer.updater.checkForUpdates = async () => { newer.updater.emit("checking-for-update"); newer.updater.emit("update-available", { version: "1.0.3" }); };
  newer.updater.downloadUpdate = async () => {
    newer.updater.emit("download-progress", { transferred: 512, total: 1024, bytesPerSecond: 128, percent: 99 });
    newer.updater.emit("download-progress", { transferred: 1024, total: 1024, bytesPerSecond: 128, percent: 100 });
    newer.updater.emit("update-downloaded", { version: "1.0.3" });
  };
  let installed = false;
  newer.updater.quitAndInstall = () => { installed = true; };
  await newer.controller.action("check");
  assert.equal(newer.controller.getState().phase, "available");
  assert.equal(newer.controller.canOpenWorkspace(), false);
  await newer.controller.action("download");
  assert.equal(newer.controller.getState().phase, "downloaded");
  assert.ok(newer.sent.some(([, state]) => state.phase === "downloading" && state.progress === null));
  assert.ok(newer.sent.some(([, state]) => state.phase === "downloading" && state.progress?.percent === 50 && state.progress.etaSeconds === 4));
  assert.ok(newer.sent.some(([, state]) => state.phase === "verifying" && state.progress?.percent === 100));
  await newer.controller.action("install");
  assert.equal(installed, true);
  assert.equal(newer.controller.getState().phase, "installing");

  assert.deepEqual(normalizeDownloadProgress({ transferred: 256, total: 1024, bytesPerSecond: 128, percent: 80 }), { percent: 25, transferred: 256, total: 1024, bytesPerSecond: 128, etaSeconds: 6 });
  assert.equal(normalizeDownloadProgress({ transferred: 256, total: 0, bytesPerSecond: 0 }).etaSeconds, null);
  assert.equal(normalizeDownloadProgress({ transferred: null, total: null, bytesPerSecond: null }).percent, null);

  const offline = fixture();
  offline.updater.checkForUpdates = async () => { throw new Error("offline"); };
  await offline.controller.action("check");
  assert.equal(offline.controller.getState().phase, "error");
  assert.equal(offline.controller.canOpenWorkspace(), false);
  assert.match(offline.controller.getState().message, /offline/);

  const failedDownload = fixture();
  failedDownload.updater.checkForUpdates = async () => failedDownload.updater.emit("update-available", { version: "1.0.2" });
  failedDownload.updater.downloadUpdate = async () => { throw new Error("download interrupted"); };
  await failedDownload.controller.action("check");
  await failedDownload.controller.action("download");
  assert.equal(failedDownload.controller.getState().phase, "error");
  assert.equal(failedDownload.controller.canOpenWorkspace(), false);
  failedDownload.updater.downloadUpdate = async () => failedDownload.updater.emit("update-downloaded", { version: "1.0.2" });
  await failedDownload.controller.action("download");
  assert.equal(failedDownload.controller.getState().phase, "downloaded");

  const development = fixture(false);
  assert.equal((await development.controller.action("check")).phase, "unavailable");
  assert.equal(development.controller.canOpenWorkspace(), true);
  console.log("update controller tests passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
