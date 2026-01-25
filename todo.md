# AI 課輔助教系統 TODO

## 當前優先任務（2026/01/25）

### 0. 緊急：修復重大 Bug
- [x] 修復 PDF 拆解失敗：`python3: not found`（已改用完整路徑 `/usr/bin/python3`）
- [x] 修復對話框輸入框不見的問題（已將輸入框移到條件渲柔之外，始終顯示）
- [x] 修復電腦版左側導航列遮擋問題（已降低桌面版 z-index 為 0）

### 1. 緊急：修復對話功能問題
- [x] 修復串流回應功能（已添加認證中間件）
- [x] 修復 AI 思考動畫顯示（已實現）
- [x] 修復語音辨識功能（已實現 VoiceRecorder 組件）
- [ ] 測試所有修復功能（需要用戶測試）

### 2. 緊急：修復暗稱對話框問題
- [x] 調試 NicknameDialog 組件，確認為什麼沒有彈出（已添加 useEffect 檢查暱稱）
- [x] 檢查 useAuth 和用戶資料的載入時機
- [ ] 測試對話框在不同情況下的顯示邏輯（需要用戶測試）

### 3. 文字輪播 Banner 廣告系統
- [x] 設計 Banner 資料結構（banners 表）
- [x] 實現後端 API（CRUD 操作）
- [x] 實現管理員 Banner 管理介面（新增/編輯/刪除文字訊息、設定連結、啟用/停用）
- [x] 在對話頁面上方顯示文字輪播（約 5 則）
- [x] 點擊文字可導向外部網站
- [x] 支援多個 Banner 的優先級排序

### 4. PDF 來源分類功能（已完成 80%）
- [x] 在 schema 中添加 source 和 sourceCategory 欄位
- [x] 修改上傳 PDF 介面，添加來源選項
- [x] 修改後端 API 支持 source 和 sourceCategory 參數
- [ ] 在知識庫列表中顯示來源資訊
- [ ] 測試上傳功能

## 已完成功能

### 品牌更新
- [x] 更新品牌名稱為「iBrain 智匯」
- [x] 更新副標題和描述文案
- [x] 將「學員後台」改為「智能專區」

### 題目預覽對話框
- [x] 修復批次拆解後題目預覽對話框顯示問題
- [x] 修復對話框內容滾動功能
- [x] 優化對話框佈局

### 單一 PDF 拆解
- [x] 修復 curl 錯誤（改用 fetch API）

### 用戶暱稱功能
- [x] 在 users 表中添加 nickname 欄位
- [x] 創建 updateNickname API
- [x] 創建 NicknameDialog 組件
- [ ] 調試對話框顯示問題（待修復）

## 後續規劃

### 知識庫整合
- [ ] 規劃月旦知識庫爬蟲
- [ ] 規劃月旦裁判庫爬蟲
- [ ] 規劃高等教育知識庫爬蟲

### 智能專區功能
- [ ] 考試行事曆
- [ ] 補充資料儲存
- [ ] 考情新聞展示

### 對話體驗優化
- [ ] 在 AI 回應中使用用戶暱稱
- [ ] 每日考情資訊推送

### 新增問題（2026/01/25）
- [x] 修復管理後台頁面導航列消失的問題（已在所有管理後台頁面添加 Navbar 組件）

### 新增問題（2026/01/25 - 第二輪）
- [x] 修復對話框輸入框仍然不見的問題（已移除 `overflow-hidden`）
- [x] 修復文字 Banner 看不到的問題（已修改 schema 支援文字輪播，已創建 5 個測試 Banner）
- [x] 確認左側側邊欄和右側對話區域的分割顯示是否正常（使用 flex 佈局，已正常分割）

### 新增問題（2026/01/25 - 第三輪）
- [x] 修復管理後台重複導航列問題（已注釋所有管理後台頁面的 Navbar 組件）
- [x] 徹底修復對話框輸入框不見的問題（已改用 position: absolute 固定在底部，並為訊息列表添加 padding-bottom: 180px）
- [ ] 確認預覽窗格和實際網站的輸入框顯示一致（需要用戶測試）

### 新增問題（2026/01/25 - 第四輪：版面跑版）
- [x] 修復對話頁面版面跑版問題：
  * 問題：左側側邊欄被壓縮、輸入框跑到瀏覽器視窗最底部、左右分割邏輯錯誤
  * 根本原因：使用 `position: absolute` 導致輸入框脱離文檔流
  * 解決方案：移除 absolute 定位，恢復正常的 flex 佈局，輸入框使用 `flex-shrink-0`

### 新增問題（2026/01/25 - 第五輪：側邊欄收合功能）
- [x] 實現桌面版側邊欄收合功能：
  * 已將側邊欄改為全平台 `fixed` 定位，點擊漢堡選單按鈕可收合/展開
  * 添加遮罩層，點擊遮罩層可關閉側邊欄
  * 移除漢堡選單按鈕的 `md:hidden`，桌面版也顯示
- [x] 修復文字 Banner 沒有置中的問題（已添加 `text-center` 和 `justify-center`）
-- [x] 修復 PDF 拆解 Python 路徑錯誤：在 Dockerfile 中添加 Python 3 和pdf2image 安裝指令
- [x] 改用 Node.js 的 PDF 處理庫（無需 Python 3）：
  * 已安裝 pdfjs-dist 和canvas 庫
  * 已重寫 pdfToImage.ts 使用 Node.js 實現
  * 優點：純 JavaScript 實現，無需 Python 3 和外部依賴
- [x] 修復 canvas 庫的系統依賴問題（失敗）：
  * 嘗試在 Dockerfile 中添加系統依賴，但仍然無法編譯
  * canvas 庫的系統依賴問題過於複雜
- [x] 改用 poppler-utils 的 pdftoppm 命令（無需 canvas）：
  * 已移除 canvas 依賴，保留 pdfjs-dist 用於文字提取
  * 已重寫 pdfToImage.ts 使用 pdftoppm 命令
  * 已更新 Dockerfile 添加 poppler-utils
  * 優點：無需編譯，直接使用系統工具，最可靠的方案

### 新增問題（2026/01/25 - 部署環境缺少 poppler-utils）
- [x] 實現智能降級方案（當前和未來都能用）：
  * 已安裝 Puppeteer 作為降級方案
  * 已重寫 pdfToImage.ts 實現智能降級邏輯
  * 邏輯：
    1. 優先使用 pdftoppm（如果可用）：高效能、高質量
    2. 降級使用 Puppeteer + PDF.js 渲染：無需系統依賴
  * 優點：當前環境使用 Puppeteer，重新發布後自動切換到 pdftoppm

### 新增問題（2026/01/25 - Puppeteer 找不到 Chrome 瀏覽器）
- [x] 修復 Puppeteer 找不到 Chrome 瀏覽器的問題：
  * 已在沙盒環境安裝 Chrome 瀏覽器
  * 已更新 Dockerfile 添加 Chromium 和相關依賴
  * 設定 PUPPETEER_EXECUTABLE_PATH 使用系統 Chromium

### 新增需求（2026/01/25 - 單一拆解改用批次拆解邏輯）
- [x] 修改單一拆解功能使用批次拆解的邏輯：
  * 發現：批次拆解功能成功識別出 50 道題目，使用文字提取 + LLM 解析
  * 問題：單一拆解使用 PDF 轉圖片 + Vision API，但 Puppeteer 方案過於複雜且不穩定
  * 解決方案：讓單一拆解也使用文字提取 + LLM 解析，無需 PDF 轉圖片
  * 優點：簡單、穩定、無需額外依賴
  * 實現細節：移除 PDF 轉圖片邏輯，直接從 pdf.extractedContent 獲取文字內容，使用 LLM 結構化輸出識別題目，使用 questionValidator 驗證題目完整性

### 新增問題（2026/01/25 - PDF 拆解題號和選項錯誤）
- [x] 修復 PDF 拆解題號錯誤和選項為空的問題：
  * 問題 1：題號錯誤（顯示 27、50、49、48，實際應該是 1、2、3、4...）
  * 問題 2：選項 A、B、C、D 都是空的
  * 問題 3：題目數量錯誤（PDF 明確寫「本試題共 10 題」，但拆解結果不對）
  * 可能原因：LLM 在解析 PDF 文字時識別錯誤
  * 解決方案：優化 LLM 提示詞，改善題號和選項的識別準確率
  * 實施細節：明確指示題號格式（"1."、"2."、"3."），強調選項必須完整提取，提供具體的輸入輸出範例，同時更新單一拆解和批次拆解的 LLM 提示詞

### 新增問題（2026/01/25 - 題目保存和顯示問題）
- [x] 修復題目保存和顯示問題：拆解 50 題但只保存/顯示 4 題
  * 現象：預覽對話框顯示「共 50 題」，但題目編輯頁面只顯示 4 題（48、49、50、1）
  * 問題 1：題目順序錯誤（不是 1、2、3...50 的順序）
  * 問題 2：只保存/顯示了 4 題，其他 46 題丟失
  * 根本原因：QuestionPreviewDialog 組件的 selectedQuestions 狀態只在組件首次渲染時初始化，如果 previewQuestions 在組件渲染後才更新， selectedQuestions 不會自動更新
  * 解決方案：添加 useEffect 監聽 previewQuestions 的變化，當它更新時重新初始化 selectedQuestions 和 editedQuestions
  * 實施細節：在 QuestionPreviewDialog.tsx 中添加 useEffect hook，監聽 previewQuestions 變化，確保所有題目都被預設選中
