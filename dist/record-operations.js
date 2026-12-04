export const recordBatchKey = (record) => record.importBatchId || `legacy-${record.id}`;

export function groupImportBatches(records) {
  const groups = new Map();
  for (const record of records) {
    const id = recordBatchKey(record);
    if (!groups.has(id)) groups.set(id, { id, sourceFile: record.sourceFile || "", importedAt: record.importedAt || "", count: 0 });
    groups.get(id).count += 1;
  }
  return [...groups.values()];
}

export const deleteRecord = (records, recordId) => records.filter((record) => record.id !== recordId);
export const deleteBatch = (records, batchId) => records.filter((record) => recordBatchKey(record) !== batchId);

export function replaceImportedSource(existing, sourceFile, replacement) {
  const key = String(sourceFile).toLocaleLowerCase("zh-Hant");
  return [...existing.filter((record) => String(record.sourceFile || "").toLocaleLowerCase("zh-Hant") !== key), ...replacement];
}

const fileNameCollator = new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" });
export const compareFileNames = (left, right) => fileNameCollator.compare(String(left?.name ?? left), String(right?.name ?? right));
