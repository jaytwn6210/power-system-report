function finiteNonnegative(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function normalizeDownloadProgress(input) {
  const transferred = finiteNonnegative(input?.transferred);
  const total = finiteNonnegative(input?.total);
  const speed = finiteNonnegative(input?.bytesPerSecond);
  const reportedPercent = finiteNonnegative(input?.percent);
  const percent = total > 0 && transferred !== null
    ? Math.min(100, (transferred / total) * 100)
    : reportedPercent === null ? null : Math.min(100, reportedPercent);
  const etaSeconds = total > 0 && transferred !== null && speed > 0
    ? Math.max(0, (total - transferred) / speed)
    : null;
  return { percent, transferred, total, bytesPerSecond: speed, etaSeconds };
}

module.exports = { normalizeDownloadProgress };
