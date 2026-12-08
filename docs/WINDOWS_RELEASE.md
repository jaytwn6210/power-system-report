# Windows 版本與更新發佈

## 版本安排

- 歷史版本 `0.1.0`／`0.2.0`／`0.2.1`／`0.0.1`：保留在 GitHub 發行紀錄。
- 最新已發行版本 `1.0.1`：含啟動時強制版本檢查、更新確認與使用者提供的程式圖示。
- 原始碼版本 `1.0.2`：加入動態下載進度與驗證／安裝階段畫面，尚未發行 Setup。每次發行只修改 `package.json` 的版本，鎖檔同步更新。

Windows Setup 的本機輸出檔名固定為 `Power System-Setup-v<版本>.exe`；後續只變動版本部分。GitHub 會正規化含空格的資產名稱，因此發布流程上傳等值的 `Power-System-Setup-v<版本>.exe`，並保持與 `latest.yml` 的下載名稱一致。

`1.0.1` 的版本號高於既有 Setup 版本；`0.0.1` 安裝版可在啟動時檢查到更新。發行流程將新 Release 明確標為 GitHub Latest。

## 發布流程

1. 確認 `package.json` 的版本與 GitHub 更新來源正確，執行 `npm ci` 和 `npm test`。
2. 在獨立測試位置安裝上一版 Setup，建立一份存放在安裝目錄外的 JSON 專案檔。
3. 建立並推送 `v<版本>` 標籤。GitHub Actions 會驗證標籤、測試、建置並發佈 Setup、blockmap 和 `latest.yml`。
4. 檢查 Release 資產及安裝包的版本與更新來源。從隔離的上一版程式檢查、下載並安裝新版，再重開既有 JSON 專案檔。
5. 在無網路與更新伺服器錯誤時，確認程式禁止進入工作台，畫面提供重試與關閉。

Windows Setup 目前沒有程式碼簽章。若要對外正式散布，應先配置可信任的簽章憑證。不得將憑證、GitHub token、使用者專案檔或原始 Excel 納入儲存庫與安裝包。
