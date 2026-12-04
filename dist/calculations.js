export const FORMAT_LIMITS = Object.freeze({
  "01": { voltage: 3, frequency: 2, thd: 5 },
  "02": { voltage: 1, frequency: 1, thd: 2 },
  "03": { difference: 0.5, neutralGround: 4 },
});

export function numberOrNull(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
}

// Match Excel ROUNDUP: always round away from zero, including negative values.
const round4 = (value) => {
  const factor = 10000;
  // The scaled tolerance removes binary tails such as 0.9000000000000057,
  // without changing a genuine value beyond the fourth decimal place.
  return Math.sign(value) * Math.ceil(Math.abs(value) * factor - 1e-9) / factor;
};
const result = (value, limit, extraCheck = () => true) => ({
  value,
  limit,
  status: value === null ? "incomplete" : extraCheck(value) && value < limit ? "pass" : "fail",
});

export function evaluateFormat12(record, format) {
  const limits = FORMAT_LIMITS[format];
  if (!limits || format === "03") throw new Error("不支援的 01／02 格式");
  const vNom = numberOrNull(record.vNom);
  const vMax = numberOrNull(record.vMax);
  const vMin = numberOrNull(record.vMin);
  const fNom = numberOrNull(record.fNom);
  const fMax = numberOrNull(record.fMax);
  const fMin = numberOrNull(record.fMin);
  const thd = numberOrNull(record.thd);
  const safePercent = (numerator, denominator) =>
    numerator === null || denominator === null || denominator === 0 ? null : (numerator / denominator) * 100;
  const percentResult = (numerator, denominator, limit) => {
    const rawValue = safePercent(numerator, denominator);
    return { ...result(rawValue === null ? null : round4(rawValue), limit), displayValue: rawValue };
  };
  const metrics = {
    maxRegVoc: percentResult(vMax === null || vNom === null ? null : vMax - vNom, vNom, limits.voltage),
    minRegVoc: percentResult(vNom === null || vMin === null ? null : vNom - vMin, vNom, limits.voltage),
    maxRegFoc: percentResult(fMax === null || fNom === null ? null : fMax - fNom, fNom, limits.frequency),
    minRegFoc: percentResult(fNom === null || fMin === null ? null : fNom - fMin, fNom, limits.frequency),
    thd: result(thd, limits.thd),
  };
  const statuses = Object.values(metrics).map((metric) => metric.status);
  return { metrics, status: statuses.includes("incomplete") ? "incomplete" : statuses.includes("fail") ? "fail" : "pass" };
}

export function evaluateFormat03(record) {
  const limits = FORMAT_LIMITS["03"];
  const a = numberOrNull(record.a);
  const b = numberOrNull(record.b);
  const neutralGround = numberOrNull(record.neutralGround);
  const difference = a === null || b === null ? null : Math.abs(a - b);
  const metrics = {
    difference: result(difference, limits.difference),
    neutralGround: result(neutralGround, limits.neutralGround),
  };
  const statuses = Object.values(metrics).map((metric) => metric.status);
  return { metrics, status: statuses.includes("incomplete") ? "incomplete" : statuses.includes("fail") ? "fail" : "pass" };
}

export const REASONABLENESS_METRICS = Object.freeze([
  { key: "maxRegVoc", label: "Max Reg Voc" },
  { key: "minRegVoc", label: "Min Reg Voc" },
  { key: "maxRegFoc", label: "Max Reg Foc", allowEqual: true },
  { key: "minRegFoc", label: "Min Reg Foc", allowEqual: true },
  { key: "thd", label: "THDoc" },
]);

export function recordLoadAmps(record) {
  const stored = numberOrNull(record?.loadAmps);
  if (stored !== null) return stored;
  const source = `${record?.powerSource ?? ""} ${record?.sourceFile ?? ""}`;
  if (/\bno[\s_-]*load\b/i.test(source)) return 0;
  const matches = [...source.matchAll(/(?:^|[^\d.])(\d+(?:\.\d+)?)\s*A(?=$|[^A-Za-z])/gi)];
  if (matches.length) return Number(matches[matches.length - 1][1]);
  return record?.section === "Open circuit" ? 0 : null;
}

const reasonStatus = (statuses) => statuses.includes("fail") ? "fail" : statuses.includes("na") ? "na" : statuses.length ? "pass" : "na";

export function evaluateReasonableness(records, format) {
  if (!FORMAT_LIMITS[format] || format === "03") throw new Error("合理性判定僅適用格式 01／02");
  const relevant = (records || []).map((record) => ({ record, vNom: numberOrNull(record.vNom), load: recordLoadAmps(record), evaluation: evaluateFormat12(record, format) }));
  const recordResults = new Map(relevant.map(({ record }) => [record.id, { status: "na", details: ["缺少可比對資料"] }]));
  const comparisons = [];
  const missing = [];
  for (const item of relevant.filter((entry) => entry.vNom === null)) missing.push({ recordId: item.record.id, message: "V nom 資料不完整，無法分組比對" });
  const voltages = [...new Set(relevant.map(({ vNom }) => vNom).filter((value) => value !== null))].sort((a, b) => a - b);

  for (const voltage of voltages) {
    const group = relevant.filter((item) => item.vNom === voltage);
    const opens = group.filter((item) => item.load === 0);
    const loaded = group.filter((item) => item.load === 10 || item.load === 20);
    const unknown = group.filter((item) => item.load !== 0 && item.load !== 10 && item.load !== 20);
    for (const item of unknown) missing.push({ recordId: item.record.id, message: `${voltage} V：無法辨識負載（僅支援 0 A、10 A、20 A）` });
    if (!opens.length) for (const item of loaded) missing.push({ recordId: item.record.id, message: `${voltage} V、${item.load} A：缺少 0 A 對應資料` });
    if (opens.length && !loaded.length) for (const item of opens) missing.push({ recordId: item.record.id, message: `${voltage} V、0 A：缺少 10 A 或 20 A 對應資料` });
    for (const open of opens) for (const load of loaded) {
      const items = REASONABLENESS_METRICS.map(({ key, label, allowEqual = false }) => {
        const openMetric = open.evaluation.metrics[key]; const loadedMetric = load.evaluation.metrics[key];
        const openValue = openMetric.displayValue ?? openMetric.value;
        const loadedValue = loadedMetric.displayValue ?? loadedMetric.value;
        const openComparedValue = openValue === null ? null : Math.abs(openValue);
        const loadedComparedValue = loadedValue === null ? null : Math.abs(loadedValue);
        const passes = openComparedValue !== null && loadedComparedValue !== null && (allowEqual ? openComparedValue <= loadedComparedValue : openComparedValue < loadedComparedValue);
        const status = openComparedValue === null || loadedComparedValue === null ? "na" : passes ? "pass" : "fail";
        return { key, label, allowEqual, openValue, loadedValue, openComparedValue, loadedComparedValue, status };
      });
      comparisons.push({ voltage, load: load.load, openRecordId: open.record.id, loadedRecordId: load.record.id, items, status: reasonStatus(items.map((item) => item.status)) });
    }
  }

  for (const item of relevant) {
    const related = comparisons.filter((comparison) => comparison.openRecordId === item.record.id || comparison.loadedRecordId === item.record.id);
    const relatedMissing = missing.filter((entry) => entry.recordId === item.record.id).map((entry) => entry.message);
    const failed = related.flatMap((comparison) => comparison.items.filter((metric) => metric.status === "fail").map((metric) => `${comparison.voltage} V、${comparison.load} A：${metric.label}`));
    const incomplete = related.flatMap((comparison) => comparison.items.filter((metric) => metric.status === "na").map((metric) => `${comparison.voltage} V、${comparison.load} A：${metric.label} 資料不完整`));
    recordResults.set(item.record.id, { status: failed.length ? "fail" : relatedMissing.length || incomplete.length || !related.length ? "na" : "pass", details: [...failed, ...relatedMissing, ...incomplete] });
  }

  const failedDetails = comparisons.flatMap((comparison) => comparison.items.filter((item) => item.status === "fail").map((item) => ({ voltage: comparison.voltage, load: comparison.load, parameter: item.label, operator: item.allowEqual ? ">" : "≥", openValue: item.openValue, loadedValue: item.loadedValue, openComparedValue: item.openComparedValue, loadedComparedValue: item.loadedComparedValue })));
  const incompleteDetails = [
    ...missing.map((entry) => entry.message),
    ...comparisons.flatMap((comparison) => comparison.items.filter((item) => item.status === "na").map((item) => `${comparison.voltage} V、${comparison.load} A：${item.label} 資料不完整`)),
  ];
  const status = failedDetails.length ? "fail" : incompleteDetails.length || !comparisons.length ? "na" : "pass";
  return { status, comparisons, recordResults, failedDetails, incompleteDetails };
}

export function displayNumber(value, digits = 4) {
  return value === null || value === undefined ? "—" : Number(value).toFixed(digits).replace(/\.?0+$/, "");
}

export function displayFixed(value, digits) {
  if (value === null || value === undefined) return "—";
  const factor = 10 ** digits;
  const rounded = Math.sign(value) * Math.round((Math.abs(Number(value)) + Number.EPSILON) * factor) / factor;
  return rounded.toFixed(digits);
}
