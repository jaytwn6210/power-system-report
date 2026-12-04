import assert from "node:assert/strict";
import { displayFixed, displayNumber, evaluateFormat03, evaluateFormat12, evaluateReasonableness, recordLoadAmps } from "../dist/calculations.js";
import { analyzeRawPowerData, nearestNominalVoltage, relativeWindowStable } from "../dist/raw-data.js";
import { compareFileNames, deleteBatch, deleteRecord, groupImportBatches, replaceImportedSource } from "../dist/record-operations.js";

const format01Pass = evaluateFormat12({vNom:100,vMax:102,vMin:98,fNom:60,fMax:61,fMin:59,thd:4.9},"01");
assert.deepEqual(replaceImportedSource([{sourceFile:"same.xlsx",id:"old"},{sourceFile:"other.xlsx",id:"keep"}],"SAME.xlsx",[{sourceFile:"SAME.xlsx",id:"new"}]).map((record)=>record.id),["keep","new"],"同一匯入位置應取代，其他來源應保留");
assert.equal(format01Pass.status,"pass");
assert.equal(evaluateFormat12({vNom:100,vMax:103,vMin:98,fNom:60,fMax:61,fMin:59,thd:4.9},"01").status,"fail","等於限制值必須 Fail");
assert.equal(evaluateFormat12({vNom:100,vMax:"",vMin:98,fNom:60,fMax:61,fMin:59,thd:4.9},"01").status,"incomplete");
assert.equal(evaluateFormat12({vNom:100,vMax:99.99999,vMin:98,fNom:60,fMax:61,fMin:59,thd:4.9},"01").metrics.maxRegVoc.value,-0.0001,"負值 ROUNDUP 必須遠離零");
const format02Pass = evaluateFormat12({vNom:100,vMax:100.9,vMin:99.1,fNom:60,fMax:60.5,fMin:59.5,thd:1.9},"02");
assert.equal(format02Pass.status,"pass");
assert.equal(format02Pass.metrics.maxRegVoc.value,0.9,"浮點尾差不可讓 0.9% 變成 0.9001%");
assert.equal(evaluateFormat12({vNom:100,vMax:101,vMin:99.1,fNom:60,fMax:60.5,fMin:59.5,thd:1.9},"02").status,"fail","格式 02 等於 1% 必須 Fail");
assert.equal(evaluateFormat03({a:120.4,b:120,neutralGround:3.9}).status,"pass");
assert.equal(displayNumber(evaluateFormat03({a:120.4,b:120,neutralGround:3.9}).metrics.difference.value),"0.4");
assert.equal(evaluateFormat03({a:119.9,b:120,neutralGround:3.9}).status,"pass","A-B 需先取絕對值再判定");
assert.equal(displayNumber(evaluateFormat03({a:119.9,b:120,neutralGround:3.9}).metrics.difference.value),"0.1");
assert.equal(evaluateFormat03({a:120.5,b:120,neutralGround:3.9}).status,"fail","A-B 等於限制值必須 Fail");
assert.equal(evaluateFormat03({a:120.4,b:120,neutralGround:4}).status,"fail","Neutral-to-Ground 等於限制值必須 Fail");
const displayPrecision = evaluateFormat12({vNom:100,vMax:100.123441,vMin:99,fNom:60,fMax:60,fMin:59,thd:0.1235},"01");
assert.equal(displayPrecision.metrics.maxRegVoc.value,0.1235,"既有 ROUNDUP 判定值不可改變");
assert.equal(displayFixed(displayPrecision.metrics.maxRegVoc.displayValue,4),"0.1234","Reg 顯示值須在第 5 位四捨五入");
assert.equal(displayFixed(1.23455,4),"1.2346");
assert.equal(displayFixed(displayPrecision.metrics.thd.value,3),"0.124","THDo 顯示值須在第 4 位四捨五入");
assert.equal(displayFixed(0.5,3),"0.500","顯示需保留固定位數");
assert.equal(nearestNominalVoltage(89.5),90);
assert.equal(nearestNominalVoltage(109.2),108);
assert.equal(nearestNominalVoltage(114.6),115,"V nom 必須支援 115 V");
assert.equal(nearestNominalVoltage(119.8),120);
assert.equal(nearestNominalVoltage(231.5),230);
assert.equal(nearestNominalVoltage(239.6),240);
assert.equal(nearestNominalVoltage(263.2),264);

const reasonOpen = {id:"open-90",sourceFile:"90V 0A.xlsx",section:"Open circuit",vNom:90,vMax:90.1,vMin:89.9,fNom:60,fMax:60.01,fMin:59.99,thd:0.2};
const reason10A = {id:"load-10",sourceFile:"90V 10A.xlsx",section:"Current loaded",vNom:90,vMax:90.2,vMin:89.8,fNom:60,fMax:60.02,fMin:59.98,thd:0.4};
const reason20A = {id:"load-20",sourceFile:"90V 20A.xlsx",section:"Current loaded",vNom:90,vMax:90.3,vMin:89.7,fNom:60,fMax:60.03,fMin:59.97,thd:0.5};
const reasonPass = evaluateReasonableness([reasonOpen,reason10A,reason20A],"01");
assert.equal(reasonPass.status,"pass");
assert.equal(reasonPass.comparisons.length,2,"10 A 與 20 A 必須分別比對");
const equalFrequencyPass = evaluateReasonableness([{...reasonOpen,fMax:60.01,fMin:59.99},{...reason20A,fMax:60.01,fMin:59.99}],"01");
assert.equal(equalFrequencyPass.status,"pass","Max/Min Reg Foc 絕對值相等時必須 PASS");
const reasonAbsoluteFail = evaluateReasonableness([{...reasonOpen,vMax:89.1},{...reason20A,vMax:89.55}],"01");
assert.equal(reasonAbsoluteFail.status,"fail","合理性判定必須先取絕對值再比較");
assert.equal(reasonAbsoluteFail.failedDetails.some((item)=>item.parameter==="Max Reg Voc"),true);
const reasonFail = evaluateReasonableness([reasonOpen,{...reason20A,thd:0.2}],"01");
assert.equal(reasonFail.status,"fail","相等也必須判定合理性 FAIL");
assert.deepEqual(reasonFail.failedDetails.map((item)=>item.parameter),["THDoc"]);
const rawComparisonPass = evaluateReasonableness([
  {...reasonOpen,vMax:90.123441},
  {...reason20A,vMax:90.123449},
],"01");
assert.equal(rawComparisonPass.comparisons[0].items.find((item)=>item.key==="maxRegVoc").status,"pass","合理性必須使用未格式化原始計算值");
assert.equal(evaluateReasonableness([reasonOpen],"01").status,"na","缺少有負載資料必須為 N/A");
assert.equal(evaluateReasonableness([reason20A],"01").status,"na","缺少 0 A 資料必須為 N/A");
assert.equal(recordLoadAmps({sourceFile:"115V no load.xlsx",section:"Current loaded"}),0,"no load 檔名必須辨識為 0 A");
assert.equal(recordLoadAmps({sourceFile:"115V NO-LOAD.xlsx"}),0,"no-load 檔名必須不分大小寫");
const importedRecords = [
  {id:"a",importBatchId:"batch-1",sourceFile:"01.xlsx"},
  {id:"b",importBatchId:"batch-1",sourceFile:"01.xlsx"},
  {id:"c",importBatchId:"batch-2",sourceFile:"next.xlsx"},
];
assert.deepEqual(deleteRecord(importedRecords,"b").map((record)=>record.id),["a","c"],"單筆刪除不可影響其他資料");
assert.deepEqual(deleteBatch(importedRecords,"batch-1").map((record)=>record.id),["c"],"整批刪除需移除同批所有資料");
assert.deepEqual(groupImportBatches(importedRecords).map(({id,count})=>({id,count})),[{id:"batch-1",count:2},{id:"batch-2",count:1}]);
assert.deepEqual(["240V 0A.xlsx","90V 0A.xlsx","120V 0A.xlsx","108V 0A.xlsx"].sort(compareFileNames),["90V 0A.xlsx","108V 0A.xlsx","120V 0A.xlsx","240V 0A.xlsx"],"多檔匯入必須依檔名數字由小到大排序");

const rawRows = [["Store No.","Date","Time","Millisecond","WT1:U-1","WT1:I-1","WT1:FreqU-1","WT1:Uthd-1"]];
for (let index=0; index<183; index+=1) {
  const totalSeconds=index*20; const hour=14+Math.floor(totalSeconds/3600); const minute=Math.floor((totalSeconds%3600)/60); const second=totalSeconds%60;
  const clock=[hour,minute,second].map((value)=>String(value).padStart(2,"0")).join(":");
  const voltage=index===0?80:index===100?90.2:index===110?89.8:90.06;
  const thd=index===120?0.5:0.3;
  rawRows.push([index+1,"2026/1/27",clock,500,voltage,0,60.006,thd]);
}
const rawSummary=analyzeRawPowerData(rawRows,"90V 0A.xlsx");
assert.equal(rawSummary.validStartRow,3,"第一列不穩定時必須從下一列繼續尋找");
assert.equal(rawSummary.sampleCount,180,"20 秒取樣的一小時範圍應包含 180 筆、不含一小時界線");
assert.equal(rawSummary.vNom,90,"V nom 必須選取最接近的額定電壓");
assert.equal(rawSummary.fNom,60,"F nom 必須直接捨去小數");
assert.equal(rawSummary.vMax,90.2); assert.equal(rawSummary.vMin,89.8); assert.equal(rawSummary.thd,0.5);
assert.equal(analyzeRawPowerData(rawRows,"90V no load.xlsx").section,"Open circuit","no load 原始資料必須歸類為 Open circuit");
assert.equal(relativeWindowStable([{current:0},{current:0}],0,"current",2),true,"零電流基準僅接受全部為零");
assert.equal(relativeWindowStable([{current:0},{current:0.01}],0,"current",2),false,"零電流基準不得接受非零讀值");
console.log("calculation tests passed");
