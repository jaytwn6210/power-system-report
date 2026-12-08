(() => {
  const phases = new Set(["downloading", "verifying", "downloaded", "installing"]);
  const labels = { downloading: "正在下載", verifying: "正在驗證檔案", downloaded: "驗證完成", installing: "正在啟動安裝" };
  const formatBytes = (value) => {
    if (!Number.isFinite(value) || value < 0) return "—";
    const units = ["B", "KiB", "MiB", "GiB"];
    let amount = value;
    let index = 0;
    while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index += 1; }
    return `${amount.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  };
  const formatTime = (value) => {
    if (!Number.isFinite(value) || value < 0) return "—";
    const seconds = Math.ceil(value);
    if (seconds < 60) return `${seconds} 秒`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
    return `${Math.floor(seconds / 3600)} 時 ${Math.floor((seconds % 3600) / 60)} 分`;
  };
  const put = (root, selector, value) => { root.querySelector(selector).textContent = value; };
  function render(root, state) {
    if (!root) return;
    const phase = state?.phase;
    root.hidden = !phases.has(phase);
    if (root.hidden) return;
    const progress = state.progress || {};
    const percent = Number.isFinite(progress.percent) ? Math.max(0, Math.min(100, progress.percent)) : null;
    root.dataset.phase = phase;
    put(root, "[data-progress-stage]", labels[phase]);
    put(root, "[data-progress-percent]", percent === null ? "—" : `${percent.toFixed(1)}%`);
    put(root, "[data-progress-transferred]", formatBytes(progress.transferred));
    put(root, "[data-progress-total]", formatBytes(progress.total));
    put(root, "[data-progress-speed]", phase === "downloading" && Number.isFinite(progress.bytesPerSecond) ? `${formatBytes(progress.bytesPerSecond)}/秒` : "—");
    put(root, "[data-progress-eta]", phase === "downloading" ? formatTime(progress.etaSeconds) : "—");
    root.querySelector("[data-progress-fill]").style.width = `${percent ?? 0}%`;
    const track = root.querySelector("[role=progressbar]");
    if (percent === null) {
      track.removeAttribute("aria-valuenow");
      track.setAttribute("aria-valuetext", "等待下載資料");
    } else {
      track.setAttribute("aria-valuenow", String(Math.round(percent)));
      track.setAttribute("aria-valuetext", `${percent.toFixed(1)}%`);
    }
    const active = phase === "downloading" ? "download" : phase === "verifying" || phase === "downloaded" ? "verify" : "install";
    for (const step of root.querySelectorAll("[data-step]")) {
      const order = ["download", "verify", "install"];
      const position = order.indexOf(step.dataset.step) - order.indexOf(active);
      step.dataset.status = position < 0 ? "complete" : position === 0 ? "active" : "pending";
    }
  }
  window.UpdateProgressUI = { render, formatBytes, formatTime };
})();
