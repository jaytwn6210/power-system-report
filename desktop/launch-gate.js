const title = document.getElementById("gateTitle");
const status = document.getElementById("gateStatus");
const version = document.getElementById("gateVersion");
const primary = document.getElementById("gatePrimary");
const close = document.getElementById("gateClose");
const progressPanel = document.querySelector("[data-download-progress]");
let updateState = { phase: "idle" };
let actionBusy = false;

function render(state) {
  updateState = state;
  version.textContent = `目前版本 ${state.version || "—"}${state.availableVersion ? ` · 最新版本 ${state.availableVersion}` : ""}`;
  status.textContent = state.message || "正在檢查程式版本…";
  window.UpdateProgressUI.render(progressPanel, state);
  primary.disabled = actionBusy || ["idle", "checking", "downloading", "verifying", "installing", "current"].includes(state.phase);
  if (state.phase === "available") {
    title.textContent = "需要更新後才能使用";
    primary.textContent = "確認升級";
  } else if (state.phase === "downloaded") {
    title.textContent = "更新已準備完成";
    primary.textContent = "安裝並重新啟動";
  } else if (state.phase === "downloading") {
    title.textContent = "正在下載更新";
    primary.textContent = "正在下載…";
  } else if (state.phase === "verifying") {
    title.textContent = "正在驗證安裝檔";
    primary.textContent = "正在驗證…";
  } else if (state.phase === "installing") {
    title.textContent = "正在啟動安裝";
    primary.textContent = "正在安裝…";
  } else if (state.phase === "error") {
    title.textContent = "目前無法使用工作台";
    status.textContent = `${state.message} 請重試；檢查成功或安裝新版前，工作台無法使用。`;
    primary.textContent = state.availableVersion ? "重試下載" : "重新檢查";
  } else {
    title.textContent = state.phase === "current" ? "版本已確認" : "正在檢查程式版本";
    primary.textContent = "正在檢查…";
  }
}

window.desktopAPI.onUpdateState(render);
window.desktopAPI.getUpdateState().then(render);
primary.addEventListener("click", async () => {
  if (actionBusy) return;
  actionBusy = true;
  primary.disabled = true;
  try {
    const action = updateState.phase === "downloaded" ? "install" : updateState.phase === "available" || updateState.availableVersion ? "download" : "check";
    const result = await window.desktopAPI.updateAction(action);
    render(result);
    if (action === "download" && result.phase === "downloaded") render(await window.desktopAPI.updateAction("install"));
  } catch (error) {
    render({ ...updateState, phase: "error", message: `更新操作失敗：${error?.message || "未知錯誤"}` });
  } finally {
    actionBusy = false;
    render(updateState);
  }
});
close.addEventListener("click", () => window.desktopAPI.closeApp());
