# 考選部網站結構研究

## 網站基本信息

- **網站名稱**：考畢試題查詢平臺
- **網址**：https://wwwq.moex.gov.tw/
- **查詢頁面**：https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx

## 查詢參數

根據網站截圖和元素分析，考選部試題查詢系統支援以下參數：

### 基本查詢參數

1. **考試年度（起）**：`ctl00_holderContent_wUctlExamYearStart_ddlExamYear`
   - 選項：115, 114, 113, 112, 111...
   - 下拉選單

2. **考試年度（迄）**：`ctl00_holderContent_wUctlExamYearEnd_ddlExamYear`
   - 選項：115, 114, 113, 112, 111...
   - 下拉選單

3. **考試簡稱**：`ctl00_holderContent_ddlExamCode`
   - 選項：所有考試簡稱...、115年公務人員初等考試...
   - 下拉選單

4. **查詢按鈕**：`ctl00_holderContent_btnSearch`
   - 類型：submit

5. **進階查詢按鈕**：`ctl00_holderContent_ibtnFull`
   - 類型：submit

### 進階查詢參數

1. **考試年度（起）**：`ctl00_holderContent_wUctlExamYearStart_ddlExamYear`
   - 同基本查詢

2. **考試年度（迄）**：`ctl00_holderContent_wUctlExamYearEnd_ddlExamYear`
   - 同基本查詢

3. **考試簡稱**：`ctl00_holderContent_ddlExamCode`
   - 同基本查詢

4. **考試名稱**：`ctl00_holderContent_txtExamSetName`
   - 類型：text input
   - 提示：請輸入考試名稱關鍵字...

5. **類科**：`ctl00_holderContent_txtCategoryName`
   - 類型：text input
   - 提示：請輸入類科關鍵字...

6. **科目**：`ctl00_holderContent_txtSubjectName`
   - 類型：text input
   - 提示：請輸入科目關鍵字...

7. **排序方式**：`ctl00_holderContent_ddlExamDisplayMode1`
   - 選項：年度+考試名稱、等級+類科、科目
   - 下拉選單

8. **查詢按鈕**：`ctl00_holderContent_btnQuery`
   - 類型：submit

9. **切換至簡易查詢按鈕**：`ctl00_holderContent_ibtnSimple`
   - 類型：submit

## 技術架構

### 前端技術

- **框架**：ASP.NET WebForms
- **表單 ID**：`aspnetForm`
- **ViewState**：使用 ASP.NET ViewState 機制（需要維護 session）

### 文件格式

- **試題格式**：PDF
- **下載要求**：需要安裝 Adobe Reader

### 更新時間

- 最新考試考畢試題因上載前有相關檢核作業程序，公布時間為當次考試結束之隔日上傳，並於次日上午 10 時前公布

## 爬蟲架構設計

### 方案 1：模擬瀏覽器（Puppeteer）

**優點**：
- 可以完整模擬用戶操作
- 自動處理 ViewState 和 session
- 可以處理動態加載的內容

**缺點**：
- 資源消耗較大（需要啟動 Chrome 瀏覽器）
- 速度較慢
- 部署複雜（需要 Chromium 依賴）

**實施步驟**：
1. 使用 Puppeteer 打開查詢頁面
2. 選擇年度範圍和考試類別
3. 點擊查詢按鈕
4. 解析查詢結果（試題列表）
5. 逐一下載 PDF 文件
6. 上傳到 S3 並保存到資料庫

### 方案 2：HTTP 請求（axios + cheerio）

**優點**：
- 輕量級，速度快
- 資源消耗小
- 部署簡單

**缺點**：
- 需要手動處理 ViewState
- 需要維護 session 和 cookies
- 可能需要逆向工程分析請求參數

**實施步驟**：
1. 發送 GET 請求獲取初始頁面和 ViewState
2. 構造 POST 請求參數（包含 ViewState）
3. 發送 POST 請求查詢試題列表
4. 解析 HTML 響應（使用 cheerio）
5. 提取 PDF 下載連結
6. 下載 PDF 文件
7. 上傳到 S3 並保存到資料庫

### 方案 3：政府資料開放平臺 API（推薦）

根據搜尋結果，考選部可能有提供「資料開放專區」的 API。

**優點**：
- 官方 API，穩定可靠
- 無需處理 ViewState 和 session
- 速度快，資源消耗小
- 符合政府開放資料政策

**缺點**：
- 需要確認 API 是否存在
- 可能需要申請 API 金鑰

**實施步驟**：
1. 研究考選部資料開放平臺 API 文件
2. 申請 API 金鑰（如果需要）
3. 調用 API 查詢試題列表
4. 下載 PDF 文件
5. 上傳到 S3 並保存到資料庫

## 推薦方案

**優先順序**：
1. **方案 3**：政府資料開放平臺 API（如果存在）
2. **方案 1**：模擬瀏覽器（Puppeteer）- 最可靠但資源消耗較大
3. **方案 2**：HTTP 請求（axios + cheerio）- 最快但需要逆向工程

## PDF 下載 URL 格式（已確認）

### 試題 PDF
```
https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code={考試代碼}&c={類科代碼}&s={科目代碼}&q=1
```

### 答案 PDF
```
https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code={考試代碼}&c={類科代碼}&s={科目代碼}&q=1
```

### URL 參數說明
- `t`：類型
  - `Q` = Question（試題）
  - `S` = Solution（答案）
- `code`：考試代碼（6 位數字）
  - 格式：`{年度}{考試類別}`
  - 例如：`114010` = 114 年公務人員初等考試
- `c`：類科代碼（3 位數字）
  - 例如：`501` = 一般行政
- `s`：科目代碼（4 位數字）
  - 例如：`0101` = 國文
- `q`：固定參數，值為 `1`

### 實際範例

**114 年公務人員初等考試 - 一般行政 - 國文**
- 試題：https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=114010&c=501&s=0101&q=1
- 答案：https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code=114010&c=501&s=0101&q=1

**114 年公務人員初等考試 - 一般行政 - 公民與英文**
- 試題：https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=Q&code=114010&c=501&s=0102&q=1
- 答案：https://wwwq.moex.gov.tw/exam/wHandExamQandA_File.ashx?t=S&code=114010&c=501&s=0102&q=1

## 年度查詢頁面結構（已確認）

### 查詢結果頁面
- **URL 格式**：https://wwwq.moex.gov.tw/exam/wFrmExamQandASearch.aspx?y={西元年}
- **範例**：`?y=2025` 表示 114 年度（2025 - 1911 = 114）

### 頁面內容
- 共 21 考試 759 類科 4218 科目（114 年度）
- 每個考試包含：
  - 考試名稱（如「114年公務人員初等考試」）
  - 類科列表（如「初等考試_一般行政」）
  - 科目列表（如「國文」、「公民與英文」等）
  - 每個科目的試題和答案連結

### 批量下載功能
- 網站提供「試題打包」功能（element 19）
- 限制：一次最多可打包 8 個科目
- 建議：批量下載時添加延遲（每個請求間隔 1-2 秒）

## 爬蟲實施方案（更新）

### 推薦方案：方案 2（HTTP 請求 + HTML 解析）

**理由**：
- 已經確認 PDF 下載 URL 格式，無需模擬瀏覽器
- 可以直接解析年度查詢頁面的 HTML，提取考試結構
- 輕量級，速度快，資源消耗小

**實施步驟**：
1. 發送 GET 請求到年度查詢頁面（如 `?y=2025`）
2. 使用 BeautifulSoup 解析 HTML
3. 提取考試列表、類科列表、科目列表
4. 根據提取的代碼構建 PDF 下載 URL
5. 批量下載試題和答案 PDF
6. 上傳到 S3 並保存到資料庫

### 目錄結構設計
```
{年度}/{考試名稱}/{類科名稱}/{科目名稱}_試題.pdf
{年度}/{考試名稱}/{類科名稱}/{科目名稱}_答案.pdf
```

範例：
```
114年/公務人員初等考試/一般行政/國文_試題.pdf
114年/公務人員初等考試/一般行政/國文_答案.pdf
```

## 下一步

1. ✅ 研究考選部網站結構（已完成）
2. ✅ 確認 PDF 下載 URL 格式（已完成）
3. 🔄 創建 Python 爬蟲腳本 `moex_crawler.py`
4. 實施考試列表解析功能
5. 實施 PDF 批量下載功能
6. 實施自動上傳到知識庫功能
7. 添加命令行參數支持（年度、考試類別等）
