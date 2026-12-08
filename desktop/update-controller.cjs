const { normalizeDownloadProgress } = require("./download-progress.cjs");

function createUpdateController({ app, autoUpdater, windows }) {
  let state = { phase: "idle", version: app.getVersion(), message: "可檢查更新。" };
  let busy = false;
  const publish = (patch) => {
    state = { ...state, ...patch };
    for (const window of windows()) window.webContents.send("update:state", state);
  };

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on("checking-for-update", () => publish({ phase: "checking", availableVersion: null, progress: null, message: "正在檢查更新…" }));
  autoUpdater.on("update-available", (info) => publish({ phase: "available", availableVersion: info.version, progress: null, message: `有新版本 ${info.version}，可下載更新。` }));
  autoUpdater.on("update-not-available", () => publish({ phase: "current", availableVersion: null, progress: null, message: "目前已是最新版本。" }));
  autoUpdater.on("download-progress", (event) => {
    const progress = normalizeDownloadProgress(event);
    const completed = progress.percent !== null && progress.percent >= 100;
    publish({
      phase: completed ? "verifying" : "downloading",
      progress,
      message: completed ? "下載完成，正在驗證安裝檔…" : "正在下載更新…",
    });
  });
  autoUpdater.on("update-downloaded", (info) => publish({ phase: "downloaded", availableVersion: info.version, message: `版本 ${info.version} 已完成驗證，準備安裝。` }));
  autoUpdater.on("error", (error) => publish({ phase: "error", message: `更新失敗：${error.message}` }));

  return {
    getState: () => state,
    canOpenWorkspace: () => !app.isPackaged || state.phase === "current",
    async action(action) {
      if (!app.isPackaged) return { ...state, phase: "unavailable", message: "開發模式不提供更新；請安裝 Setup 版。" };
      if (action === "install" && state.phase === "downloaded") {
        publish({ phase: "installing", message: "正在啟動安裝，程式即將重新啟動…" });
        try { autoUpdater.quitAndInstall(false, true); }
        catch (error) { publish({ phase: "error", message: `安裝更新失敗：${error.message}` }); }
        return state;
      }
      if (busy) return state;
      if (action === "check") {
        busy = true;
        publish({ phase: "checking", availableVersion: null, progress: null, message: "正在檢查更新…" });
        try {
          await autoUpdater.checkForUpdates();
          if (state.phase === "checking") publish({ phase: "error", message: "無法確認版本，請重試。" });
        }
        catch (error) { publish({ phase: "error", message: `檢查更新失敗：${error.message}` }); }
        finally { busy = false; }
      } else if (action === "download" && (state.phase === "available" || (state.phase === "error" && state.availableVersion))) {
        busy = true;
        publish({ phase: "downloading", progress: null, message: "正在準備下載更新…" });
        try { await autoUpdater.downloadUpdate(); }
        catch (error) { publish({ phase: "error", message: `下載更新失敗：${error.message}` }); }
        finally { busy = false; }
      }
      return state;
    },
  };
}

module.exports = { createUpdateController };
