# 計算與 Pass／Fail 判定規則

## 共通規則

- 所有限制皆採嚴格小於 `<`；等於限制值時判定為 Fail。
- 每個判定項目獨立顯示 Pass 或 Fail。
- Fail 的計算結果或量測數據以紅色文字呈現，並同時顯示 `Fail` 文字狀態。
- 缺少必要數據時顯示「資料不完整」，不得判定為 Pass。

## 格式 01、02

### 原始資料共同起點

- 依原始資料列由上而下逐筆檢查。
- 每一候選列均以該列的 `WT1:U-1` 與 `WT1:I-1` 為基準，檢查包含該列在內、向下連續 10 筆資料。
- 電壓與電流各自的相對偏差公式為 `|讀值 - 基準值| / |基準值|`，每筆皆須小於或等於 1%。
- 電壓與電流必須在同一候選列同時符合，該列才是「第一筆有效資料」。
- 當基準電流為 0 時，連續 10 筆電流均須等於 0；出現任何非零值即不符合。
- 所有後續欄位皆以第一筆有效資料作為共同起點。
- 匯入檔名包含 `no load`（不分大小寫，空格可替換為 `-` 或 `_`）時，視同 0 A／Open circuit。
- 一小時統計範圍為 `起始時間 ≤ 資料時間 < 起始時間 + 60 分鐘`；原始檔必須至少延伸到一小時界線。

### 原始欄位擷取

- `V nom`：以第一筆有效資料的 `WT1:U-1`，在 `90、108、115、120、230、240、264 V` 中選取絕對差值最小者。
- `V max`／`V min`：共同起點後一小時內 `WT1:U-1` 的最大值／最小值。
- `F nom`：第一筆有效資料的 `WT1:FreqU-1`，直接捨去小數。
- `F max`／`F min`：共同起點後一小時內 `WT1:FreqU-1` 的最大值／最小值。
- `THDoc`：共同起點後一小時內 `WT1:Uthd-1` 的最大值。
- 日期時間由 `Date`、`Time`、`Millisecond` 三欄組合。

### 計算公式

- Max. Reg Voc = `(Voc,max - Vnom) / Vnom × 100%`
- Min. Reg Voc = `(Vnom - Voc,min) / Vnom × 100%`
- Max. Reg Foc = `(Foc,max - Fnom) / Fnom × 100%`
- Min. Reg Foc = `(Fnom - Foc,min) / Fnom × 100%`

### 顯示精度

- Max Reg Voc、Min Reg Voc、Max Reg Foc、Min Reg Foc 固定顯示小數 4 位，第 5 位四捨五入。
- THDoc 固定顯示小數 3 位，第 4 位四捨五入。
- 顯示格式不改變既有 ROUNDUP 判定值、門檻判定或原始資料。

### 判定

- `Max. Reg Voc < Voltage Limit` 才是 Pass。
- `Min. Reg Voc < Voltage Limit` 才是 Pass。
- `Max. Reg Foc < Frequency Limit` 才是 Pass。
- `Min. Reg Foc < Frequency Limit` 才是 Pass。
- `THDoc < THD Limit` 才是 Pass。

### 獨立合理性判定

- 僅比較相同 `V nom` 的 0 A 與 10 A／20 A，不跨電壓或跨參數。
- 比較項目為 Max Reg Voc、Min Reg Voc、Max Reg Foc、Min Reg Foc、THDoc。
- Max Reg Voc、Min Reg Voc、THDoc 須符合 `|0 A 數值| < |10 A／20 A 數值|`；相等時為 Fail。
- Max Reg Foc、Min Reg Foc 須符合 `|0 A 數值| ≤ |10 A／20 A 數值|`；相等時為 Pass。
- 合理性比較使用未經顯示格式化或四捨五入的原始計算數值。
- 絕對值只用於合理性比較，不修改原始數據、畫面顯示值、計算公式或原有門檻判定。
- 同時存在 10 A 與 20 A 時，分別與 0 A 比較。
- 任一比較失敗則整體為 Fail；無失敗但缺少配對或數值時為 N/A；其餘為 Pass。
- 此結果獨立於原有門檻判定，不改變既有 Pass／Fail。

### 附件現有門檻

- 01：Voltage Limit 3%、Frequency Limit 2%、THD Limit 5%。
- 02：Voltage Limit 1%、Frequency Limit 1%、THD Limit 2%。

## 格式 03

### 計算公式

- Voltage Difference = `|A - B|`：先計算 `A - B`，再取絕對值後與 Limit 比較。

### 判定

- `|A - B| < Limit (V)`：Pass。
- `|A - B| ≥ Limit (V)`：Fail。
- `Measured Neutral to Ground < Limit (V)`：Pass。
- `Measured Neutral to Ground ≥ Limit (V)`：Fail。

### 附件現有門檻

- `(A - B)` Limit：0.5 V。
- Measured Neutral to Ground Limit：4 V。

## 邊界範例

當 `(A-B)` Limit 為 0.5 V：

| 計算結果 | 判定 |
| --- | --- |
| -0.1 V → abs(A-B) = 0.1 V | Pass |
| 0 V | Pass |
| 0.49 V | Pass |
| 0.5 V | Fail |
| 0.6 V | Fail |
