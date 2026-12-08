import { FORMAT_LIMITS, displayFixed, displayNumber, evaluateFormat03, evaluateFormat12, evaluateReasonableness, numberOrNull } from "./calculations.js";
import { analyzeRawPowerData, nearestNominalVoltage } from "./raw-data.js";
import { compareFileNames, deleteRecord, replaceImportedSource } from "./record-operations.js";

const $ = (id) => document.getElementById(id);
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const today = () => new Date().toISOString().slice(0, 10);
const newReportMetadata = () => ({ name: "", testedBy: "", testedDateStart: today(), testedDateEnd: "", checkedBy: "", checkedDate: "", equipmentUsed: "", calibration: "" });
const newDevice = (format) => ({ id: uid(), format, ...newReportMetadata(), records: [] });
let state = { version: 1, projectName: "電力系統年度檢測", devices: [], format03Records: [], format03Metadata: newReportMetadata() };
let activeFormat = "01";
let activeDeviceId = null;

const formatHelp = {
  "01": "01：每台設備獨立報表。Voltage 3%、Frequency 2%、THD 5%。",
  "02": "02：每台設備獨立報表。Voltage 1%、Frequency 1%、THD 2%。",
  "03": "03：所有設備統整為一份報表。A-B 範圍 0–0.5 V，Neutral-to-Ground 小於 4 V。",
};
const statusText = { pass: "PASS", fail: "FAIL", incomplete: "資料不完整" };
const statusClass = (status) => `status-${status}`;
const activeDevice = () => state.devices.find((device) => device.id === activeDeviceId && device.format === activeFormat) || null;
const currentRecords = () => activeFormat === "03" ? state.format03Records : activeDevice()?.records || [];

function setNotice(message, type = "") { $("notice").textContent = message; $("notice").className = `notice ${type}`.trim(); }
function syncMetadataToState() {
  const device = activeFormat === "03" ? state.format03Metadata : activeDevice(); if (!device) return;
  for (const key of ["deviceName", "testedBy", "testedDateStart", "testedDateEnd", "checkedBy", "checkedDate", "equipmentUsed", "calibration"]) {
    const property = key === "deviceName" ? "name" : key; device[property] = $(key).value.trim();
  }
}
function renderMetadata(metadata) {
  for (const key of ["testedBy", "checkedBy", "checkedDate", "equipmentUsed", "calibration"]) $(key).value = metadata?.[key] || "";
  $("testedDateStart").value = metadata?.testedDateStart || metadata?.testedDate || ""; $("testedDateEnd").value = metadata?.testedDateEnd || "";
  $("deviceName").value = metadata?.name || ""; updateTestedDateRangeValidity();
}

function selectFormat(format) {
  if (!FORMAT_LIMITS[format]) return;
  syncMetadataToState(); activeFormat = format;
  document.querySelectorAll("[data-format]").forEach((button) => button.classList.toggle("active", button.dataset.format === format));
  const candidates = state.devices.filter((device) => device.format === format);
  activeDeviceId = format === "03" ? null : (candidates.find((device) => device.id === activeDeviceId)?.id || candidates[0]?.id || null);
  render();
}

function addDevice() {
  if (activeFormat === "03") return;
  syncMetadataToState(); const device = newDevice(activeFormat); state.devices.push(device); activeDeviceId = device.id; render();
  requestAnimationFrame(() => $("deviceName").focus());
}

function renderDeviceList() {
  const list = $("deviceList"); list.replaceChildren();
  if (activeFormat === "03") {
    const item = document.createElement("button"); item.type = "button"; item.className = "step active";
    item.innerHTML = `<span class="step-no">03</span><span><span class="step-title">所有設備統整</span></span><span class="step-status"></span>`; list.append(item); return;
  }
  state.devices.filter((device) => device.format === activeFormat).forEach((device, index) => {
    const button = document.createElement("button"); button.type = "button"; button.className = `step${device.id === activeDeviceId ? " active" : ""}${device.records.length ? " has-data" : ""}`;
    button.innerHTML = `<span class="step-no">${String(index + 1).padStart(2, "0")}</span><span><span class="step-title">${escapeHtml(device.name || "未命名設備")}</span></span><span class="step-status" aria-hidden="true"></span>`;
    button.addEventListener("click", () => { syncMetadataToState(); activeDeviceId = device.id; render(); }); list.append(button);
  });
}

function render() {
  $("projectName").value = state.projectName; $("modeEyebrow").textContent = `FORMAT ${activeFormat}`; $("formatHelp").textContent = formatHelp[activeFormat];
  $("addDeviceBtn").hidden = activeFormat === "03"; $("deviceListLabel").textContent = activeFormat === "03" ? "彙整報表" : "設備"; renderDeviceList();
  const device = activeDevice(); const ready = activeFormat === "03" || Boolean(device);
  $("emptyState").hidden = ready; $("workspaceGrid").hidden = !ready; $("deviceCard").hidden = !ready; $("importCard").hidden = !ready; $("metadataSection").hidden = !ready;
  if (activeFormat === "03") { renderMetadata(state.format03Metadata); $("pageTitle").textContent = "所有設備統整報表"; $("pageDescription").textContent = "匯入格式 03 Excel；同名檔案再次匯入會更新其結果。"; setNotice(state.format03Records.length ? `目前已彙整 ${state.format03Records.length} 筆資料。` : "尚未匯入格式 03 Excel。", state.format03Records.length ? "ok" : ""); }
  else if (device) {
    $("pageTitle").textContent = device.name || "未命名設備"; $("pageDescription").textContent = `格式 ${activeFormat}｜不同檔案會累積，同名檔案會更新結果。`;
    renderMetadata(device);
    setNotice(device.records.length ? `此設備已有 ${device.records.length} 筆累積資料。` : "等待匯入 Excel。", device.records.length ? "ok" : "");
  }
  $("fileHint").textContent = activeFormat === "03" ? "可多選；依檔名數字排序後讀取所有設備" : `可多選；依檔名數字排序後讀取格式 ${activeFormat} 資料`;
  renderTable(); $("printResultsBtn").disabled = currentRecords().length === 0; $("emptyAddBtn").textContent = `新增格式 ${activeFormat} 設備`;
}

function evaluate(record) { return activeFormat === "03" ? evaluateFormat03(record) : evaluateFormat12(record, activeFormat); }
function metricCell(metric, suffix = "", digits = null) { const value=metric.displayValue ?? metric.value; const text=digits === null ? displayNumber(value) : displayFixed(value,digits); return `<td class="${metric.status === "fail" ? "value-fail" : ""}">${text}${metric.value === null ? "" : suffix}</td>`; }
function recordSourceLabel(record) { return `${record.sourceFile}／${record.section}${record.validStartRow ? `／起始第 ${record.validStartRow} 列` : ""}`; }
function renderTable() {
  const records = currentRecords(); const evaluated = records.map((record) => ({ record, evaluation: evaluate(record) }));
  const reasonableness = activeFormat === "03" ? null : evaluateReasonableness(records, activeFormat);
  const head12 = `<tr><th>來源／區段</th><th>V nom</th><th>V max</th><th>V min</th><th>Max Reg Voc</th><th>Min Reg Voc</th><th>F nom</th><th>F max</th><th>F min</th><th>Max Reg Foc</th><th>Min Reg Foc</th><th>THDoc</th><th>判定</th><th>合理性判定</th><th>操作</th></tr>`;
  const head03 = `<tr><th>設備</th><th>規格</th><th>A</th><th>B</th><th>A-B</th><th>Limit</th><th>Neutral-Ground</th><th>Limit</th><th>判定</th><th>操作</th></tr>`;
  $("resultsHead").innerHTML = activeFormat === "03" ? head03 : head12;
  $("resultsBody").innerHTML = evaluated.map(({ record, evaluation }) => activeFormat === "03"
    ? `<tr><td>${escapeHtml(record.deviceName || "—")}</td><td>${escapeHtml(record.nominalSpec || "—")}</td><td>${displayNumber(numberOrNull(record.a))}</td><td>${displayNumber(numberOrNull(record.b))}</td>${metricCell(evaluation.metrics.difference)}<td>${FORMAT_LIMITS["03"].difference} V</td>${metricCell(evaluation.metrics.neutralGround)}<td>${FORMAT_LIMITS["03"].neutralGround} V</td><td class="${statusClass(evaluation.status)}">${statusText[evaluation.status]}</td><td><button class="row-delete" type="button" data-delete-record="${escapeHtml(record.id)}" aria-label="刪除 ${escapeHtml(record.deviceName || "此筆資料")}">刪除</button></td></tr>`
    : (() => { const reason = reasonableness.recordResults.get(record.id) || { status:"na", details:["缺少可比對資料"] }; return `<tr><td>${escapeHtml(recordSourceLabel(record))}</td><td>${displayNumber(numberOrNull(record.vNom))}</td><td>${displayNumber(numberOrNull(record.vMax))}</td><td>${displayNumber(numberOrNull(record.vMin))}</td>${metricCell(evaluation.metrics.maxRegVoc, "%",4)}${metricCell(evaluation.metrics.minRegVoc, "%",4)}<td>${displayNumber(numberOrNull(record.fNom))}</td><td>${displayNumber(numberOrNull(record.fMax))}</td><td>${displayNumber(numberOrNull(record.fMin))}</td>${metricCell(evaluation.metrics.maxRegFoc, "%",4)}${metricCell(evaluation.metrics.minRegFoc, "%",4)}${metricCell(evaluation.metrics.thd, "%",3)}<td class="${statusClass(evaluation.status)}">${statusText[evaluation.status]}</td><td class="reason-status status-${reason.status}" title="${escapeHtml(reason.details.join("；"))}">${reason.status === "na" ? "N/A" : reason.status.toUpperCase()}</td><td><button class="row-delete" type="button" data-delete-record="${escapeHtml(record.id)}" aria-label="刪除此筆 ${escapeHtml(record.section)} 資料">刪除</button></td></tr>`; })()).join("");
  $("noResults").hidden = records.length > 0; $("recordCount").textContent = `${records.length} 筆`; $("passCount").textContent = `${evaluated.filter((x) => x.evaluation.status === "pass").length} Pass`; $("failCount").textContent = `${evaluated.filter((x) => x.evaluation.status === "fail").length} Fail`;
  renderReasonableness(reasonableness, records.length);
}

function renderReasonableness(result, recordCount) {
  const panel = $("reasonablenessPanel"); panel.hidden = activeFormat === "03";
  if (activeFormat === "03") return;
  const status = result?.status || "na"; $("reasonablenessStatus").textContent = status === "na" ? "N/A" : status.toUpperCase(); $("reasonablenessStatus").className = `reason-status status-${status}`;
  let details = "尚無可比對資料。";
  if (recordCount && status === "pass") details = "所有相同 V nom 的 0 A 與 10 A／20 A 五項參數均符合要求。";
  else if (status === "fail") details = result.failedDetails.map((item) => { const digits=item.parameter === "THDoc" ? 3 : 4; return `${item.voltage} V、${item.load} A：${item.parameter}（|0 A| ${displayFixed(item.openComparedValue,digits)} ${item.operator} |負載| ${displayFixed(item.loadedComparedValue,digits)}）`; }).join("；");
  else if (recordCount) details = [...new Set(result.incompleteDetails)].join("；") || "缺少對應的 0 A、10 A 或 20 A 測試資料。";
  $("reasonablenessDetails").textContent = details;
}

function replaceCurrentRecords(records) { if (activeFormat === "03") state.format03Records = records; else activeDevice().records = records; }
function removeOneRecord(recordId) {
  const records = currentRecords(); const record = records.find((item) => item.id === recordId); if (!record) return;
  if (!confirm("確定刪除這一筆匯入資料？刪除後可重新匯入 Excel，或重新開啟先前儲存的專案檔恢復。")) return;
  replaceCurrentRecords(deleteRecord(records, recordId)); finishDeletion("已刪除 1 筆資料。");
}
function finishDeletion(message) { renderDeviceList(); renderTable(); $("printResultsBtn").disabled = currentRecords().length === 0; setNotice(message, "ok"); }

const cell = (rows, row, column) => rows[row - 1]?.[column] ?? "";
function parseFormat12(rows, fileName) {
  const rawSummary = analyzeRawPowerData(rows, fileName);
  if (rawSummary) return [{ id:uid(), importedAt:new Date().toISOString(), ...rawSummary }];
  const output = [];
  for (const row of [19,20,21,22,30,31,32,33]) {
    const values = { vMax: cell(rows,row,3), vMin: cell(rows,row,4), fMax: cell(rows,row,9), fMin: cell(rows,row,10), thd: cell(rows,row,14) };
    if (!Object.values(values).some((value) => numberOrNull(value) !== null)) continue;
    output.push({ id:uid(), sourceFile:fileName, importedAt:new Date().toISOString(), section:row < 30 ? "Open circuit" : "Current loaded", powerSource:cell(rows,row,1), vNom:nearestNominalVoltage(cell(rows,row,2)), ...values, fNom:cell(rows,row,8) });
  }
  return output;
}
function parseFormat03(rows, fileName) {
  const output = [];
  for (let row = 11; row <= 58; row += 1) {
    const a = cell(rows,row,3), b = cell(rows,row,6), neutralGround = cell(rows,row,14);
    if (![a,b,neutralGround].some((value) => numberOrNull(value) !== null)) continue;
    output.push({ id:uid(), sourceFile:fileName, importedAt:new Date().toISOString(), deviceName:cell(rows,row,1), nominalSpec:cell(rows,row,2), a,b,neutralGround });
  }
  return output;
}

async function importExcelFiles(fileList) {
  const files = [...(fileList || [])].sort(compareFileNames); if (!files.length) return;
  const targetFormat = activeFormat; const targetDevice = activeDevice();
  if (targetFormat !== "03" && !targetDevice) { setNotice("請先建立設備。", "error"); return; }
  const failures = []; let importedFileCount = 0; let importedRecordCount = 0;
  $("excelInput").disabled = true;
  try {
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index]; $("fileState").textContent = `正在匯入第 ${index + 1}／${files.length} 個檔案：${file.name}`; setNotice($("fileState").textContent);
      if (!/\.xlsx$/i.test(file.name)) { failures.push(`${file.name}（非 .xlsx）`); continue; }
      try {
        const rows = await window.xlsxToRows(file); const records = targetFormat === "03" ? parseFormat03(rows,file.name) : parseFormat12(rows,file.name);
        if (!records.length) throw new Error("找不到可匯入的量測數值");
        const importBatchId = uid(); records.forEach((record) => { record.importBatchId = importBatchId; });
        if (targetFormat === "03") state.format03Records = replaceImportedSource(state.format03Records, file.name, records);
        else targetDevice.records = replaceImportedSource(targetDevice.records, file.name, records);
        importedFileCount += 1; importedRecordCount += records.length;
      } catch (error) { failures.push(`${file.name}（${error.message || "匯入失敗"}）`); }
    }
    $("fileBox").classList.toggle("imported", importedFileCount > 0);
    const summary = `已依檔名數字排序完成：${importedFileCount} 個檔案、更新 ${importedRecordCount} 筆資料。`;
    $("fileState").textContent = failures.length ? `${summary} 失敗：${failures.join("、")}` : summary;
    setNotice($("fileState").textContent, failures.length ? "error" : "ok"); renderDeviceList(); renderTable(); $("printResultsBtn").disabled = currentRecords().length === 0;
  } finally { $("excelInput").disabled = false; $("excelInput").value = ""; }
}

function printMetricCell(metric, digits = null) { const value=metric.displayValue ?? metric.value; return `<td class="${metric.status === "fail" ? "value-fail" : ""}">${metric.value === null ? "" : digits === null ? displayNumber(value) : displayFixed(value,digits)}</td>`; }
function printValue(value) { const number = numberOrNull(value); return number === null ? "" : displayNumber(number); }
function printSource(record) { return escapeHtml(record.powerSource || String(record.sourceFile || "").replace(/\.xlsx$/i, "")); }
function printFormat12Row(record, format) {
  if (!record) return `<tr>${"<td></td>".repeat(15)}</tr>`;
  const result = evaluateFormat12(record, format); const limits = FORMAT_LIMITS[format];
  return `<tr><td>${printSource(record)}</td><td>${printValue(record.vNom)}</td><td>${printValue(record.vMax)}</td><td>${printValue(record.vMin)}</td>${printMetricCell(result.metrics.maxRegVoc,4)}${printMetricCell(result.metrics.minRegVoc,4)}<td class="limit-cell">&plusmn;${limits.voltage}</td><td>${printValue(record.fNom)}</td><td>${printValue(record.fMax)}</td><td>${printValue(record.fMin)}</td>${printMetricCell(result.metrics.maxRegFoc,4)}${printMetricCell(result.metrics.minRegFoc,4)}<td class="limit-cell">&plusmn;${limits.frequency}</td>${printMetricCell(result.metrics.thd,3)}<td class="limit-cell">${limits.thd}</td></tr>`;
}
function printFormat12Rows(records, format) { const output = records.slice(); if (format === "01") while (output.length < 4) output.push(null); return output.map((record) => printFormat12Row(record, format)).join(""); }
function printFormat12Table(records, format, loaded = false) {
  const measuredVoltage = loaded ? "Measured,<br>Loaded voltage (V)" : "Measured, Open circuit<br>Voltage (V)";
  const measuredFrequency = loaded ? "Measured,<br>Loaded frequency (Hz)" : "Measured, Frequency open<br>circuit (Hz)";
  const voltagePrefix = loaded ? "ld" : "oc"; const frequencyPrefix = loaded ? "ld" : "oc";
  return `<table class="reference-table"><colgroup><col><col><col><col><col><col><col class="limit-col"><col><col><col><col><col><col class="limit-col"><col class="thd-col"><col class="limit-col"></colgroup><thead><tr><th rowspan="3">Power source<br>under Test</th><th rowspan="3">Voltage<br>nominal<br>(V nom)</th><th colspan="5">Voltage stability</th><th rowspan="3">Rated frequency<br>(Hz)</th><th colspan="5">Frequency stability</th><th colspan="2">Total harmonic distortion</th></tr><tr><th colspan="2">${measuredVoltage}</th><th colspan="2">Calculated,<br>Voltage stability (%)</th><th rowspan="2" class="limit-cell">Limit,%</th><th colspan="2">${measuredFrequency}</th><th colspan="2">Calculated,<br>Frequency Stability (%)</th><th rowspan="2" class="limit-cell">Limit,%</th><th rowspan="2">Measured,<br>Maximum harmonic distortion ${loaded ? "loaded" : "open circuit"},<br>% (THD<sub>${voltagePrefix}</sub>)</th><th rowspan="2" class="limit-cell">Limit,%</th></tr><tr><th>Max.<br>(V<sub>${voltagePrefix},max</sub>)</th><th>Min.<br>(V<sub>${voltagePrefix},min</sub>)</th><th>Max.<br>(Reg V<sub>${voltagePrefix}</sub>)</th><th>Min.<br>(Reg V<sub>${voltagePrefix}</sub>)</th><th>Max.<br>(F<sub>${frequencyPrefix},max</sub>)</th><th>Min.<br>(F<sub>${frequencyPrefix},min</sub>)</th><th>Max.<br>(Reg F<sub>${frequencyPrefix}</sub>)</th><th>Min<br>(Reg F<sub>${frequencyPrefix}</sub>)</th></tr></thead><tbody>${printFormat12Rows(records, format)}</tbody></table>`;
}
function buildFormat12PrintReport(records, device) {
  const openRecords = records.filter((record) => record.section !== "Current loaded"); const loadedRecords = records.filter((record) => record.section === "Current loaded");
  const testedDateRange = dateRangeText(device.testedDateStart || device.testedDate, device.testedDateEnd);
  return `<article class="report-page reference-form"><header class="reference-header"><img class="reference-logo" src="assets/company-letterhead.png" alt="博翰國際股份有限公司 PerfectLink International Corp."><h1>實驗電源記錄表 Part 1</h1></header><table class="reference-meta"><tr><th>Tested By:</th><td>${escapeHtml(device.testedBy)}</td><th>Tested Date:</th><td>${escapeHtml(testedDateRange)}</td><th>Equipment used:</th><td>${escapeHtml(device.equipmentUsed)}</td></tr><tr><th>Checked By:</th><td>${escapeHtml(device.checkedBy)}</td><th>Checked Data:</th><td>${escapeHtml(device.checkedDate)}</td><th>Last Calibration/Next Calibration:</th><td>${escapeHtml(device.calibration)}</td></tr></table><section class="reference-method"><h2>1&nbsp; <u>Method:</u></h2><ul><li>Power source stability characteristics were measured in accordance with IECEE <b>OD-5010</b> and UL DAP document No. 00-OP-C0036.</li><li>The below requirements are only for UL DAP document No. 00-OP-C0036 and the schedule is planned at specific time within the <b><i>three-year cycle</i></b>.<ul><li>The voltage shall be monitored and recorded throughout a one-hour period and instruments shall be setup to capture rate of 5 minutes or less.</li><li>The voltage record shall be stored as attachment for OD-307.</li></ul></li><li>Consideration may be applied for both 50Hz and 60Hz, if necessary, 47Hz and 63Hz are also be considered.</li></ul></section><section class="reference-test"><h2>2&nbsp; <u>Test Record:</u> (Open circuit conditions / test over a one hour.)</h2>${printFormat12Table(openRecords, activeFormat, false)}<p class="reference-remark">Remark......:</p></section><section class="reference-test"><h2>3&nbsp; <u>Test Record:</u> (see below / test over a one hour.)</h2>${printFormat12Table(loadedRecords, activeFormat, true)}<p class="reference-remark">Remark......:</p></section><section class="reference-notes"><h2>Note: The following key and corresponding comments are used:</h2><div><p>- Voltage nominal, V<sub>nom</sub> = specified test voltage (e.g. 120 V, 230 V, 240 V)</p><p>- MIN Reg V<sub>oc</sub> = (V<sub>nom</sub> - V<sub>oc,min</sub>)/V<sub>nom</sub> x 100%</p><p>- MAX Reg V<sub>oc</sub> = (V<sub>oc,max</sub> - V<sub>nom</sub>)/V<sub>nom</sub> x 100%</p><p>- MIN Reg V<sub>ld</sub> = (V<sub>nom</sub> - V<sub>ld,min</sub>)/V<sub>nom</sub> x 100%</p><p>- MAX Reg V<sub>ld</sub> = (V<sub>ld,max</sub> - V<sub>nom</sub>)/V<sub>nom</sub> x 100%</p><p>- MIN Reg F<sub>oc</sub> = (F<sub>nom</sub> - F<sub>oc,min</sub>)/F<sub>nom</sub> x 100%</p><p>- MAX Reg F<sub>oc</sub> = (F<sub>oc,max</sub> - F<sub>nom</sub>)/F<sub>nom</sub> x 100%</p></div><div><p>- MIN Reg F<sub>ld</sub> = (F<sub>nom</sub> - F<sub>ld,min</sub>)/F<sub>nom</sub> x 100%</p><p>- MAX Reg F<sub>ld</sub> = (F<sub>ld,max</sub> - F<sub>nom</sub>)/F<sub>nom</sub> x 100%</p><p>- Maximum open circuit voltage, V<sub>oc,max</sub></p><p>- Minimum open circuit voltage, V<sub>oc,min</sub></p><p>- Minimum voltage, V<sub>ld,min</sub></p><p>- Maximum voltage loaded, V<sub>ld,max</sub></p><p>- Current loaded, I<sub>ld,max</sub></p></div><div><p>- Maximum frequency open circuit, F<sub>oc,max</sub></p><p>- Minimum frequency open circuit, F<sub>oc,min</sub></p><p>- Maximum frequency loaded, F<sub>ld,max</sub></p><p>- Minimum frequency loaded, F<sub>ld,min</sub></p><p>- Maximum harmonic distortion open circuit, THD<sub>oc</sub></p><p>- Maximum harmonic distortion loaded, THD<sub>ld</sub></p><p class="reference-fail-note">If the color of calculated values in above table is <b>RED</b>, it is mean <b>FAIL</b></p></div></section><footer class="reference-footer"><span>Page 1 of 1</span><span>OD-307A Ver. 1.8 Part 1</span></footer></article>`;
}
function buildFormat03PrintReport(records) {
  const metadata = state.format03Metadata || newReportMetadata(); const testedDateRange = dateRangeText(metadata.testedDateStart || metadata.testedDate, metadata.testedDateEnd);
  const rows = records.map((record) => {
    const result = evaluateFormat03(record);
    return `<tr><td>${escapeHtml(record.deviceName || "")}</td><td>${escapeHtml(record.nominalSpec || "")}</td><td>${printValue(record.a)}</td><td>${printValue(record.b)}</td>${printMetricCell(result.metrics.difference)}<td class="egc-limit">0.5</td>${printMetricCell(result.metrics.neutralGround)}<td class="egc-limit">4</td></tr>`;
  }).join("");
  return `<article class="report-page egc-form"><header class="egc-header"><img class="egc-logo" src="assets/company-letterhead.png" alt="博翰國際股份有限公司 PerfectLink International Corp."><h1>實驗電源記錄表 Part 2</h1></header><table class="egc-meta"><tr><th>Tested By:</th><td>${escapeHtml(metadata.testedBy)}</td><th>Tested Date:</th><td>${escapeHtml(testedDateRange)}</td><th>Equipment used:</th><td>${escapeHtml(metadata.equipmentUsed)}</td></tr><tr><th>Checked By:</th><td>${escapeHtml(metadata.checkedBy)}</td><th>Checked Data:</th><td>${escapeHtml(metadata.checkedDate)}</td><th>Last Calibration/Next Calibration:</th><td>${escapeHtml(metadata.calibration)}</td></tr></table><section class="egc-test"><h2>1&nbsp; Test Record: (Open circuit voltage for Line to Neutral, Lin to Ground and Neutral to Ground, which is only for UL DAP document 00-OP-C0036)</h2><table class="egc-table"><colgroup><col class="egc-source"><col class="egc-nominal"><col class="egc-a"><col class="egc-b"><col class="egc-difference"><col class="egc-difference-limit"><col class="egc-neutral"><col class="egc-neutral-limit"></colgroup><thead><tr><th rowspan="2">Power source<br>under Test</th><th rowspan="2">Voltage<br>nominal<br>(V nom)</th><th colspan="6">Open Circuit Voltage</th></tr><tr><th>Measured<br>Line to Ground (A)</th><th>Measured<br>Line to Neutral (B)</th><th>(A) - (B)</th><th>Limit (V)</th><th>Measured<br>Neutral to Ground</th><th>Limit (V)</th></tr></thead><tbody>${rows}</tbody></table><div class="egc-remarks"><p>Remark......: The power quality analysis (PQA) is to be performed at the point of test connection(s) at aleast every three years.</p><p>If the color of calculated values in above table is <b>RED</b>, it is mean <b>FAIL</b></p></div></section><footer class="reference-footer egc-footer"><span>Page 1 of 1</span><span>OD-307A Ver. 1.8 Part 2</span></footer></article>`;
}
function wrapPrintContentForFit() {
  const page = $("printReport").querySelector(".report-page"); if (!page) return;
  const footer = page.querySelector(":scope > .reference-footer"); const content = document.createElement("div"); content.className = "print-fit-content";
  for (const child of [...page.children]) if (child !== footer) content.append(child);
  page.insertBefore(content, footer || null);
}
const MIN_READABLE_PRINT_SCALE = 0.7;
function fitPrintReportToPage() {
  const page = $("printReport").querySelector(".report-page"); const content = page?.querySelector(":scope > .print-fit-content"); if (!page || !content) return 1;
  const preflightScale = Number(page.dataset.preflightScale);
  if (Number.isFinite(preflightScale) && preflightScale > 0 && preflightScale <= 1) { content.style.setProperty("--print-fit-scale", String(preflightScale)); return preflightScale; }
  content.style.setProperty("--print-fit-scale", "1"); void content.offsetHeight;
  const footer = page.querySelector(":scope > .reference-footer"); const footerHeight = footer?.offsetHeight || 0;
  const availableWidth = page.clientWidth; const availableHeight = Math.max(1, page.clientHeight - footerHeight - 4);
  const scale = Math.min(1, availableWidth / Math.max(1, content.scrollWidth), availableHeight / Math.max(1, content.scrollHeight));
  const safeScale = Math.max(0.001, scale); content.style.setProperty("--print-fit-scale", String(safeScale)); page.dataset.printScale = String(safeScale); return safeScale;
}
function buildPrintReport() { syncMetadataToState(); const records=currentRecords(); $("printReport").innerHTML=activeFormat === "03" ? buildFormat03PrintReport(records) : buildFormat12PrintReport(records,activeDevice()); wrapPrintContentForFit(); }
function printMediaCssText() {
  let output = "";
  for (const sheet of [...document.styleSheets]) {
    try { for (const rule of [...sheet.cssRules]) if (rule.type === CSSRule.MEDIA_RULE && /(^|,)\s*print\s*(,|$)/i.test(rule.conditionText)) output += [...rule.cssRules].map((item) => item.cssText).join("\n"); }
    catch { /* Same-origin styles are readable; ignore browser-managed sheets. */ }
  }
  return output;
}
function fallbackPrintScale() {
  const count = currentRecords().length;
  return activeFormat === "03" ? Math.min(1, 205 / (64 + (Math.max(1, count) * 3.6))) : Math.min(1, 10.5 / Math.max(8, count));
}
function measurePrintScale() {
  const frame = document.createElement("iframe"); frame.setAttribute("aria-hidden", "true"); frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;left:-20000px;top:0;width:1811px;height:1280px;border:0;visibility:hidden;pointer-events:none";
  document.body.append(frame);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => { if (settled) return; settled = true; frame.remove(); resolve(value); };
    const timer = setTimeout(() => finish(fallbackPrintScale()), 2500);
    frame.onload = () => requestAnimationFrame(() => {
      try {
        const page = frame.contentDocument.querySelector(".report-page"); const content = page?.querySelector(":scope > .print-fit-content");
        if (!page || !content) throw new Error("列印內容無法量測");
        content.style.setProperty("--print-fit-scale", "1"); void content.offsetHeight;
        const footerHeight = page.querySelector(":scope > .reference-footer")?.offsetHeight || 0;
        const scale = Math.min(1, page.clientWidth / Math.max(1, content.scrollWidth), Math.max(1, page.clientHeight - footerHeight - 4) / Math.max(1, content.scrollHeight));
        clearTimeout(timer); finish(Math.max(0.001, scale));
      } catch { clearTimeout(timer); finish(fallbackPrintScale()); }
    });
    const base = new URL(".", location.href).href;
    frame.srcdoc = `<!doctype html><html><head><base href="${escapeHtml(base)}"><link rel="stylesheet" href="styles.css"><style>${printMediaCssText()}</style></head><body><section class="print-report">${$("printReport").innerHTML}</section></body></html>`;
  });
}
async function printResults() {
  if (!currentRecords().length) return;
  const button = $("printResultsBtn"); button.disabled = true; buildPrintReport();
  const scale = await measurePrintScale(); button.disabled = false;
  const page = $("printReport").querySelector(".report-page"); const content = page?.querySelector(":scope > .print-fit-content");
  if (page && content) { page.dataset.preflightScale = String(scale); content.style.setProperty("--print-fit-scale", String(scale)); }
  if (scale < MIN_READABLE_PRINT_SCALE) {
    const percent = Math.max(1, Math.round(scale * 100));
    const message = `目前資料量需縮小至約 ${percent}% 才能完整放入單一頁面，紙本文字可能過小。建議減少列印資料後再匯出。是否仍要繼續列印？`;
    setNotice(message, "error");
    if (!confirm(message)) { setNotice("已取消列印；資料仍完整保留。", ""); return; }
  }
  if (window.desktopAPI?.printReport) {
    try {
      const result = await window.desktopAPI.printReport();
      if (result?.canceled) { setNotice("已取消列印，畫面資料仍完整保留。"); return; }
      setNotice("列印工作已送出。", "ok"); return;
    } catch (error) { setNotice(`列印失敗：${error?.message || "無法開啟列印視窗"}`, "error"); return; }
  }
  window.print();
}

async function saveProject() {
  syncMetadataToState(); state.projectName = $("projectName").value.trim() || "電力系統年度檢測";
  const suggestedName = `${safeName(state.projectName)}.json`;
  const data = JSON.stringify(state,null,2); const blob = new Blob([data],{type:"application/json"});
  try {
    if (window.desktopAPI?.saveProject) {
      const result = await window.desktopAPI.saveProject({ suggestedName, data });
      if (result?.canceled) { setNotice("已取消儲存，畫面資料仍完整保留。"); return false; }
      setNotice(`專案檔已儲存為 ${result?.name || suggestedName}。`, "ok"); return true;
    }
    if (typeof window.showSaveFilePicker === "function") {
      const handle = await window.showSaveFilePicker({
        suggestedName,
        types: [{ description: "電力系統專案檔", accept: { "application/json": [".json"] } }],
      });
      const writable = await handle.createWritable(); await writable.write(blob); await writable.close();
      setNotice(`專案檔已儲存為 ${handle.name}。`, "ok"); return true;
    }
    const link=document.createElement("a"); link.href=URL.createObjectURL(blob); link.download=suggestedName; link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000); setNotice("瀏覽器不支援選擇存放位置，專案檔已下載至預設下載資料夾。", "ok"); return true;
  } catch (error) {
    if (error?.name === "AbortError") { setNotice("已取消儲存，畫面資料仍完整保留。"); return false; }
    setNotice(`儲存失敗：${error?.message || "無法建立專案檔"}`, "error"); return false;
  }
}
function normalizeStoredVNom(devices) { for (const device of devices) for (const record of device.records || []) { const normalized=nearestNominalVoltage(record.vNom); if (normalized !== null) record.vNom=normalized; } }
async function openProject(file) { try { const parsed=JSON.parse(await file.text()); if (!Array.isArray(parsed.devices)||!Array.isArray(parsed.format03Records)) throw new Error("檔案不是有效的電力系統專案檔"); normalizeStoredVNom(parsed.devices); state={version:1,projectName:String(parsed.projectName||"電力系統年度檢測"),devices:parsed.devices,format03Records:parsed.format03Records,format03Metadata:{...newReportMetadata(),...(parsed.format03Metadata||{})}}; activeDeviceId=null; selectFormat("01"); setNotice(`已開啟 ${file.name}。`,"ok"); } catch(error){ setNotice(error.message,"error"); } }
function resetProject() { if ((state.devices.some((device)=>device.records.length)||state.format03Records.length) && !confirm("新增專案會清除目前尚未另存的畫面資料，是否繼續？")) return; state={version:1,projectName:"電力系統年度檢測",devices:[],format03Records:[],format03Metadata:newReportMetadata()}; activeDeviceId=null; selectFormat("01"); }
function escapeHtml(value) { return String(value??"").replace(/[&<>"']/g,(char)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]); }
function safeName(value){return String(value).replace(/[\\/:*?"<>|]/g,"-").trim()||"PowerSystemReport";}
function dateRangeText(start, end) { return start && end ? `${start} ～ ${end}` : start || end || ""; }
function updateTestedDateRangeValidity() { const start=$("testedDateStart").value; const end=$("testedDateEnd"); end.min=start; end.setCustomValidity(start && end.value && end.value < start ? "結束日期不可早於開始日期。" : ""); }

let currentUpdateState = { phase: "current" };
let updateLockActive = false;
let updateProjectSaved = false;
function renderUpdateState(update) {
  currentUpdateState = update;
  $("desktopVersion").textContent = `桌面版 ${update.version}`;
  $("updateStatus").textContent = update.message;
  const button = $("updateActionBtn");
  const locked = !["idle", "current", "unavailable"].includes(update.phase);
  const wasLocked = updateLockActive;
  updateLockActive = locked;
  if (locked && !wasLocked) updateProjectSaved = false;
  button.disabled = locked;
  button.textContent = "檢查更新";
  $("updateRequired").hidden = !locked;
  document.querySelector(".shell").inert = locked;
  window.UpdateProgressUI?.render($("updateRequired").querySelector("[data-download-progress]"), update);
  if (!locked) return;
  const modalAction = $("updateRequiredAction");
  $("updateRequiredTitle").textContent = update.phase === "available" ? "需要更新後才能使用" : update.phase === "downloading" ? "正在下載更新" : update.phase === "verifying" ? "正在驗證安裝檔" : update.phase === "downloaded" ? "更新已準備完成" : update.phase === "installing" ? "正在啟動安裝" : "目前無法使用工作台";
  const saveRequired = Boolean(update.availableVersion) && !updateProjectSaved;
  $("updateRequiredStatus").textContent = `${update.phase === "error" ? `${update.message} 請重試；版本檢查成功或安裝新版前，工作台無法使用。` : update.message}${saveRequired ? " 請先儲存目前專案檔，再確認升級。" : ""}`;
  modalAction.textContent = update.phase === "downloaded" ? "安裝並重新啟動" : update.phase === "error" && !update.availableVersion ? "重新檢查" : update.phase === "downloading" ? "正在下載…" : update.phase === "verifying" ? "正在驗證…" : update.phase === "installing" ? "正在安裝…" : "確認升級";
  modalAction.disabled = ["checking", "downloading", "verifying", "installing"].includes(update.phase) || saveRequired;
  $("updateSaveBtn").disabled = ["downloading", "verifying", "installing"].includes(update.phase);
  if (!wasLocked) (modalAction.disabled ? $("updateCloseBtn") : modalAction).focus();
}
if (window.desktopAPI?.getUpdateState) {
  $("desktopUpdate").hidden = false;
  window.desktopAPI.onUpdateState(renderUpdateState);
  window.desktopAPI.getUpdateState().then(renderUpdateState);
  $("updateActionBtn").addEventListener("click", async () => {
    try { renderUpdateState(await window.desktopAPI.updateAction("check")); }
    catch (error) { $("updateStatus").textContent = `更新操作失敗：${error?.message || "未知錯誤"}`; }
  });
  $("updateSaveBtn").addEventListener("click", async () => {
    const saved = await saveProject();
    updateProjectSaved = saved;
    renderUpdateState(currentUpdateState);
  });
  $("updateRequiredAction").addEventListener("click", async () => {
    const action = currentUpdateState.phase === "downloaded" ? "install" : currentUpdateState.phase === "error" && !currentUpdateState.availableVersion ? "check" : "download";
    try {
      const result = await window.desktopAPI.updateAction(action);
      renderUpdateState(result);
      if (action === "download" && result.phase === "downloaded") renderUpdateState(await window.desktopAPI.updateAction("install"));
    } catch (error) { $("updateRequiredStatus").textContent = `更新操作失敗：${error?.message || "未知錯誤"}`; }
  });
  $("updateCloseBtn").addEventListener("click", () => window.desktopAPI.closeApp());
}

document.querySelectorAll("[data-format]").forEach((button)=>button.addEventListener("click",()=>selectFormat(button.dataset.format)));
$("addDeviceBtn").addEventListener("click",addDevice); $("emptyAddBtn").addEventListener("click",addDevice);
$("excelInput").addEventListener("change",(event)=>importExcelFiles(event.target.files));
$("resultsBody").addEventListener("click",(event)=>{const button=event.target.closest("[data-delete-record]");if(button)removeOneRecord(button.dataset.deleteRecord)});
for (const eventName of ["dragenter","dragover"]) $("fileBox").addEventListener(eventName,(event)=>{event.preventDefault();$("fileBox").classList.add("dragover")});
for (const eventName of ["dragleave","drop"]) $("fileBox").addEventListener(eventName,(event)=>{event.preventDefault();$("fileBox").classList.remove("dragover")});
$("fileBox").addEventListener("drop",(event)=>importExcelFiles(event.dataTransfer?.files));
for (const id of ["deviceName","testedBy","testedDateStart","testedDateEnd","checkedBy","checkedDate","equipmentUsed","calibration"]) $(id).addEventListener("input",()=>{if(id==="testedDateStart"||id==="testedDateEnd")updateTestedDateRangeValidity();syncMetadataToState();renderDeviceList();if(id==="deviceName"&&activeFormat!=="03")$("pageTitle").textContent=$(id).value||"未命名設備"});
$("projectName").addEventListener("input",()=>state.projectName=$("projectName").value); $("saveProjectBtn").addEventListener("click",saveProject); $("openProjectBtn").addEventListener("click",()=>$("projectFileInput").click()); $("projectFileInput").addEventListener("change",(event)=>{if(event.target.files?.[0])openProject(event.target.files[0]);event.target.value=""}); $("newProjectBtn").addEventListener("click",resetProject); $("printResultsBtn").addEventListener("click",printResults);
window.addEventListener("beforeprint",fitPrintReportToPage);
render();
