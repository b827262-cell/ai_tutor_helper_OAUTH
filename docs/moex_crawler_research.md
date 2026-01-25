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

## 下一步

1. 研究考選部資料開放平臺，確認是否有 API
2. 如果沒有 API，選擇方案 1（Puppeteer）實施
3. 設計資料庫 Schema，記錄爬蟲抓取的試題元數據
4. 實施爬蟲邏輯
5. 實施現有考題挑選功能（避免重複下載）
6. 創建前端界面
