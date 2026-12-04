(function attachXlsxParser(global) {
  const columnIndex = (reference) => {
    const letters = (reference.match(/[A-Z]+/i) || [""])[0].toUpperCase();
    let index = 0;
    for (const letter of letters) index = index * 26 + letter.charCodeAt(0) - 64;
    return Math.max(0, index - 1);
  };
  const xml = (text) => new DOMParser().parseFromString(text, "application/xml");

  global.xlsxToRows = async function xlsxToRows(file) {
    if (!global.JSZip) throw new Error("Excel 解析元件尚未載入");
    const zip = await global.JSZip.loadAsync(await file.arrayBuffer());
    const sharedFile = zip.file("xl/sharedStrings.xml");
    const shared = sharedFile
      ? [...xml(await sharedFile.async("text")).getElementsByTagName("si")].map((item) =>
          [...item.getElementsByTagName("t")].map((node) => node.textContent || "").join(""),
        )
      : [];
    const workbookFile = zip.file("xl/workbook.xml");
    const relationFile = zip.file("xl/_rels/workbook.xml.rels");
    if (!workbookFile || !relationFile) throw new Error("Excel 檔案結構不完整");
    const workbook = xml(await workbookFile.async("text"));
    const firstSheet = workbook.getElementsByTagName("sheet")[0];
    if (!firstSheet) throw new Error("Excel 檔案沒有工作表");
    const relationId = firstSheet.getAttribute("r:id") || firstSheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const relations = xml(await relationFile.async("text"));
    const relation = [...relations.getElementsByTagName("Relationship")].find((item) => item.getAttribute("Id") === relationId);
    const target = (relation?.getAttribute("Target") || "worksheets/sheet1.xml").replace(/^\/+|^\.\//g, "");
    const sheetFile = zip.file(target.startsWith("xl/") ? target : `xl/${target}`);
    if (!sheetFile) throw new Error("找不到第一個 Excel 工作表");
    const sheet = xml(await sheetFile.async("text"));
    const output = [];
    for (const row of sheet.getElementsByTagName("row")) {
      const rowIndex = Math.max(0, Number(row.getAttribute("r") || output.length + 1) - 1);
      const values = [];
      for (const cell of row.getElementsByTagName("c")) {
        const index = columnIndex(cell.getAttribute("r") || "A1");
        const type = cell.getAttribute("t");
        const valueNode = cell.getElementsByTagName("v")[0];
        let value = valueNode?.textContent || "";
        if (type === "s") value = shared[Number(value)] ?? "";
        if (type === "inlineStr") value = [...cell.getElementsByTagName("t")].map((node) => node.textContent || "").join("");
        values[index] = value;
      }
      output[rowIndex] = values.map((value) => value ?? "");
    }
    return output;
  };
})(globalThis);
