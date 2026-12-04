const RAW_HEADERS = Object.freeze({
  date: "Date",
  time: "Time",
  millisecond: "Millisecond",
  voltage: "WT1:U-1",
  current: "WT1:I-1",
  frequency: "WT1:FreqU-1",
  thd: "WT1:Uthd-1",
});

export const NOMINAL_VOLTAGES = Object.freeze([90, 108, 115, 120, 230, 240, 264]);

const rawNumber = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : null;
};

export function nearestNominalVoltage(value) {
  const numeric = rawNumber(value);
  if (numeric === null) return null;
  return NOMINAL_VOLTAGES.reduce((nearest, candidate) =>
    Math.abs(candidate - numeric) < Math.abs(nearest - numeric) ? candidate : nearest,
  NOMINAL_VOLTAGES[0]);
}

const normalizedHeader = (value) => String(value ?? "").trim().toLowerCase();

export function findRawPowerHeaders(rows) {
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const columns = {};
    for (const [key, header] of Object.entries(RAW_HEADERS)) {
      columns[key] = row.findIndex((value) => normalizedHeader(value) === normalizedHeader(header));
    }
    if (Object.values(columns).every((index) => index >= 0)) return { rowIndex, columns };
  }
  return null;
}

function parseClock(value) {
  const numeric = rawNumber(value);
  if (numeric !== null && numeric >= 0 && numeric < 1) return numeric * 86400000;
  const match = String(value ?? "").trim().match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/);
  if (!match) return null;
  return (Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0)) * 1000;
}

export function parseRawTimestamp(dateValue, timeValue, millisecondValue) {
  const dateNumeric = rawNumber(dateValue);
  const timeMs = parseClock(timeValue);
  if (timeMs === null) return null;
  let dayStart;
  if (dateNumeric !== null) dayStart = (Math.floor(dateNumeric) - 25569) * 86400000;
  else {
    const match = String(dateValue ?? "").trim().match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
    if (!match) return null;
    dayStart = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const milliseconds = rawNumber(millisecondValue) ?? 0;
  return dayStart + timeMs + milliseconds;
}

export function relativeWindowStable(values, startIndex, key, count = 10, tolerance = 0.01) {
  const base = values[startIndex]?.[key];
  if (!Number.isFinite(base) || startIndex + count > values.length) return false;
  for (let offset = 0; offset < count; offset += 1) {
    const value = values[startIndex + offset]?.[key];
    if (!Number.isFinite(value)) return false;
    if (base === 0 ? value !== 0 : Math.abs(value - base) / Math.abs(base) > tolerance + 1e-12) return false;
  }
  return true;
}

export function analyzeRawPowerData(rows, fileName = "") {
  const header = findRawPowerHeaders(rows);
  if (!header) return null;
  const { rowIndex: headerRowIndex, columns } = header;
  const samples = rows.slice(headerRowIndex + 1).map((row, offset) => ({
    rowNumber: headerRowIndex + offset + 2,
    timestamp: parseRawTimestamp(row?.[columns.date], row?.[columns.time], row?.[columns.millisecond]),
    voltage: rawNumber(row?.[columns.voltage]),
    current: rawNumber(row?.[columns.current]),
    frequency: rawNumber(row?.[columns.frequency]),
    thd: rawNumber(row?.[columns.thd]),
  }));
  let startIndex = -1;
  for (let index = 0; index <= samples.length - 10; index += 1) {
    if (relativeWindowStable(samples, index, "voltage") && relativeWindowStable(samples, index, "current")) { startIndex = index; break; }
  }
  if (startIndex < 0) throw new Error("找不到電壓與電流同時連續 10 筆、相對偏差不超過 1% 的有效起始資料。");
  const start = samples[startIndex];
  if (!Number.isFinite(start.timestamp)) throw new Error(`第 ${start.rowNumber} 列的日期或時間無法辨識。`);
  const endExclusive = start.timestamp + 60 * 60 * 1000;
  const laterTimestamps = samples.slice(startIndex).map((sample) => sample.timestamp).filter(Number.isFinite);
  if (!laterTimestamps.some((timestamp) => timestamp >= endExclusive)) throw new Error("第一筆有效資料之後不足完整一小時，無法計算最大值與最小值。");
  const hourSamples = samples.slice(startIndex).filter((sample) => sample.timestamp >= start.timestamp && sample.timestamp < endExclusive);
  if (!hourSamples.length || hourSamples.some((sample) => ![sample.voltage, sample.frequency, sample.thd].every(Number.isFinite))) {
    throw new Error("一小時範圍內含有缺漏或非數值的電壓、頻率或 THD 資料。");
  }
  const values = (key) => hourSamples.map((sample) => sample[key]);
  return {
    sourceFile: fileName,
    section: /\bno[\s_-]*load\b/i.test(fileName) || /(?:^|\s)0(?:\.0+)?\s*A(?:\s|\.|$)/i.test(fileName) ? "Open circuit" : "Current loaded",
    validStartRow: start.rowNumber,
    validStartTimestamp: new Date(start.timestamp).toISOString(),
    sampleCount: hourSamples.length,
    vNom: nearestNominalVoltage(start.voltage),
    vMax: Math.max(...values("voltage")),
    vMin: Math.min(...values("voltage")),
    fNom: Math.trunc(start.frequency),
    fMax: Math.max(...values("frequency")),
    fMin: Math.min(...values("frequency")),
    thd: Math.max(...values("thd")),
  };
}
