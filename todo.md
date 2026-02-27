# AI 課輔助教系統 TODO

## 🔧 待修復問題（2026-02-27）

### UI 文字修正
- [x] 修正學習專區標題：改為「管理學(蘇威泰) - 學習專區」
- [x] 修正左側導航：顯示「常見問題」項目

---

## ✅ 已完成（2026-02-27）：創建 30 則基於講義的常見問題

### 需求描述
創建 30 則高品質的常見問題，這些問題必須：
1. 完全基於蘇威泰老師的管理學講義內容
2. 回答要模仿蘇威泰老師的教學風格
3. 大量引用管理大師（Peter Drucker、Robbins、Katz 等）
4. 使用專業術語並附上英文

### 實作步驟
- [x] 讀取講義內容（115第一回）
- [x] 分析蘇老師的教學風格
- [x] 創建 30 則問題（管理概論 10 題、規劃 10 題、環境與利害關係人 10 題）
- [x] 插入到 qa_cache 資料庫
- [x] 測試顯示功能

---

## ✅ 已完成需求（2026-02-24）：修改對話頁面的快取搜尋邏輯和實作作答歷史頁面

### 1. 修改對話頁面的快取搜尋邏輯

**需求描述：**
用戶希望在「對話」頁面（智能對話）中，當用戶輸入申論題題目時，也能從快取系統中搜尋答案，而且要搜尋**所有類別**的快取，不限於「申論題」（exam）類別。

**實作步驟：**
- [x] 檢查對話頁面的快取搜尋邏輯（routers.ts）
- [x] 修改 qaCacheService.ts 中的 searchSimilarQuestion 函數，添加 searchAllCategories 參數
- [x] 修改 routers.ts 中的快取搜尋邏輯，對於 general 類型設置 searchAllCategories = true
- [x] 修復 useNavigate 錯誤（改用 useLocation）
- [x] 修復 EssayHistory.tsx 和 EssayHistoryDetail.tsx
- [x] 重啟開發伺服器

**技術細節：**
- 修改 `qaCacheService.ts` 中的 `searchSimilarQuestion` 函數，添加 `searchAllCategories` 參數
- 修改 `routers.ts` 中的快取搜尋邏輯，對於 `general` 類型設置 `searchAllCategories = true`
- 修復 `wouter` 的 `useNavigate` 錯誤，改用 `useLocation` hook

---

### 2. 實作作答歷史頁面

**功能描述：**
在智能專區添加「我的作答記錄」功能，展示學生的申論題作答歷史、批改結果和分數趨勢圖表，支援按日期、分數篩選。

**實作步驟：**
- [x] 設計作答歷史頁面的功能和介面布局
- [x] 實作後端 API 查詢作答歷史記錄（添加篩選參數）
- [x] 實作前端作答歷史頁面和篩選功能
- [x] 實作分數趨勢圖表（Chart.js）
- [x] 在智能專區添加「我的作答記錄」入口
- [x] 修復 useNavigate 錯誤（改用 useLocation）
- [x] 安裝 react-chartjs-2 套件
- [x] 測試功能並交付結果

**技術細節：**
- 後端：使用 Drizzle ORM 查詢 essay_submissions 和 essay_gradings 表
- 前端：使用 Chart.js 繪製折線圖
- 篩選：支援日期範圍（startDate, endDate）和分數範圍（minScore, maxScore）
- 分頁：支援 page 和 pageSize 參數

---

## 🔥 待測試功能

### 1. 對話頁面快取功能測試
- [x] 進入「對話」頁面（智能對話）
- [x] 輸入申論題題目（例如：「某縣政府若希望透過開徵臨時稅課...」）
- [x] 驗證是否能命中快取並返回答案
- [x] 檢查回答是否來自快取系統

### 2. 作答歷史頁面功能測試
- [x] 進入智能專區，點擊「我的作答記錄」卡片
- [x] 測試作答歷史列表頁面的顯示
- [x] 測試日期和分數篩選功能
- [x] 測試分數趨勢圖表是否正常顯示
- [x] 點擊「查看詳情」按鈕，測試作答詳情頁面
- [x] 測試返回按鈕和繼續練習按鈕

---

## 📝 其他歷史需求

（其他已完成或待處理的需求請參考之前的 todo.md 版本...）

- [x] 修復學習專區右側對話框消失的問題（加上 h-0 修復 flex 高度問題）

- [x] 修復 /material-conversation-management 路由 404 錯誤（加上缺少的路由）

## 🆕 新功能需求（2026-02-27）

### 自動生成教材常見問題

**需求描述**：
當新增一個教材時，自動生成 30 則基於該教材內容的常見問題，並存入資料庫。

**實作步驟**：
- [x] 創建 LLM 問題生成函數（讀取教材內容，生成 30 則問答）
- [x] 在教材處理完成後自動調用生成函數
- [x] 將生成的問題存入 qa_cache 資料庫
- [x] 添加手動觸發 API 端點（teacherMaterials.generateFAQs）
- [x] 在管理後台添加生成按鈕（講義管理頁面）
- [ ] 測試功能是否正常運作（需要用戶手動測試）


## 🐛 緊急錯誤修復（2026-02-27）

- [x] 修復對話功能錯誤：Cannot read properties of undefined (reading 'value') - 修正 Drizzle 插入結果讀取
- [x] 修復 SQL 查詢錯誤：material_conversations GROUP BY 查詢失敗 - 移除不合法的 ORDER BY createdAt


## 🐛 新問題（2026-02-27）

- [x] 修復學習專區標題：應該根據老師的類科動態顯示（例如：民法(陳聪富) - 學習專區）
- [ ] 調查常見問題沒有顯示的原因


## 🎯 常見問題功能改進（2026-02-27）

### 問題修復
- [ ] 調查並修復生成常見問題按鈕無效的問題

### 功能改進
- [x] 在講義管理頁面的教材列表中添加「常見問題狀態」欄位
- [x] 顯示每個教材的問題生成狀態（✅ 已生成 30則 / ⚠️ 未生成）
- [x] 添加 getFAQCount API 端點
- [x] 重新設計常見問題顯示：按教材分組（可收合）
- [x] 每個教材顯示問題數量
- [x] 點擊教材才展開顯示該教材的常見問題
- [x] 上方顯示 4 則全部教材的熱門問題
- [x] 修改資料庫結構：使用 contextType='material_id' 關聯到具體的 material_id


## 🐛 熱門問題歸類錯誤（2026-02-27）

- [x] 修復學習專區熱門問題查詢：應該只顯示該老師的熱門問題，而不是所有老師的問題


## 🎯 熱門問題輪播功能（2026-02-27）

- [x] 將熱門問題改為輪播方式顯示（一次顯示一則）
- [x] 添加左右箭頭切換功能
- [x] 添加頁碼指示器（可點擊切換）
- [x] 美化輪播區塊樣式（游層背景 + 圓角 + 陰影）


## 🐛 對話功能參數錯誤（2026-02-27）

- [x] 修復 chat API 參數不匹配錯誤：前端傳 message，後端期望 question
- [x] 統一參數命名（改為 message）
- [x] 更新所有 input.question 引用為 input.message


## 🎨 學習專區熱門問題優化（2026-02-27）

- [x] 縮小熱門問題區域高度（p-6 → p-4）
- [x] 縮小說明文字字體（text-sm）
- [x] 縮小圖示大小（h-16 → h-12）
- [x] 添加 5 秒自動輪播功能（useEffect + setInterval）
- [x] 添加快捷按鈕：來個小測驗、舉個實例、深入解釋、相關概念
- [x] 優化輪播卡片樣式（縮小 padding 和字體）


## 🎨 學習專區 UI 調整（2026-02-27）

- [x] 移除歡迎畫面的 MessageCircle 圖示
- [x] 放大說明文字（text-sm → text-base）
- [x] 移除熱門問題的淺藍色漸層框（改為簡潔的 border）
- [x] 將快捷按鈕移到輸入框上方（固定顯示，4 個一排）
- [x] 移除快捷按鈕的 emoji 圖示，只保留文字
- [x] 整體往上調整位置（減少 padding）


## 🎨 輸入框位置調整（2026-02-27）

- [x] 將輸入框區域往上調整（移除歡迎畫面的說明文字和熱門問題）
- [x] 將說明文字改為輸入框的 placeholder
- [x] 用戶開始輸入時 placeholder 自動消失（HTML input 預設行為）


## 🎨 學習專區對話框高度調整（2026-02-27）

- [x] 調整右側對話區域的高度（maxHeight: calc(100vh - 280px)）
- [x] 輸入框區域更明顯，不需要滾動就能看到


## 🐛 修復對話 API undefined 錯誤（2026-02-27）

- [x] 診斷 "Cannot read properties of undefined (reading 'value')" 錯誤
- [x] 修復錯誤：將 input.question 改為 input.message（第 1013 行）


## 🐛 繼續修復對話 API undefined 錯誤（2026-02-27）

- [x] 全面檢查所有使用 input.question 的地方
- [x] 檢查前端傳遞的參數是否正確
- [x] 發現根本原因：lectureMaterialsRouter.ts 缺少 Zod import
- [x] 添加 `import { z } from "zod";`
- [x] 修復前端：空陣列改為 undefined（selectedMaterialIds.length > 0 ? selectedMaterialIds : undefined）


## 🐛 根本原因修復：jieba-js 套件 bug（2026-02-27）

- [x] 發現根本原因：jieba-js 套件本身有 bug（core-decorators autobind 錯誤）
- [x] 移除 jieba-js，改用滑動窗口字串切割實現關鍵字提取
- [x] 測試新的關鍵字提取邏輯正常運作
- [x] 伺服器 API 測試通過（返回 401 而非 500）


## 🎯 快捷按鈕與搜尋邏輯改善（2026-02-27）

- [x] 改善快捷按鈕提示詞：動態帶入老師名稱和教材名稱
- [x] 「來個小測驗」→「請根據[teacher.name]的[subjectName]教材出 3 道選擇題（附答案與解析）」
- [x] 「舉個實例」→動態帶入老師名稱和科目
- [x] 「深入解釋」→動態帶入老師名稱和科目
- [x] 「相關概念」→動態帶入老師名稱和科目
- [x] 優化關鍵字搜尋：只保留純中文 2-4 字詞語（過濾標點、英文、數字）
- [x] 擴充停用詞列表（添加請、問、我、你等常見詞）

## 🆕 新功能需求（2026-02-27）：清除對話 + 收藏回答

- [x] 資料庫添加 savedAnswers 收藏表（userId, teacherId, materialId, question, answer, createdAt）
- [x] 後端 API：saveAnswer（收藏）、unsaveAnswer（取消收藏）、getSavedAnswers（查詢收藏清單）、clearConversation（清除對話）
- [x] 前端：對話框右上角添加「清除對話」垃圾桶按鈕
- [x] 前端：每則 AI 回覆下方添加星星圖示（收藏按鈕）
- [x] 前端：左側欄添加「我的收藏」區域，顯示收藏清單

## 🐛 快捷按鈕無效問題（2026-02-27）

- [x] 診斷快捷按鈕提示詞問題（AI 回應「找不到相關內容」）
- [x] 修復：後端新增快捷指令檢測邏輯，匹配到小測驗/舉例/解釋/相關概念時直接隨機取教材內容出題
- [x] 確保 AI 能根據已載入的教材內容出題

## 🆕 小測驗互動改善（2026-02-27）

- [x] 後端：出題時使用 JSON 格式，只含題目與選項（不含答案），另外儲存正確答案
- [x] 後端：回傳 __QUIZ__ 前綴 JSON，前端解析後渲染互動式測驗（答案隱藏在 fullData）
- [x] 前端：偵測到小測驗訊息時，渲染成互動式選項按鈕（A/B/C/D）
- [x] 前端：學生選完所有題目後出現「提交答案」按鈕
- [x] 前端：提交後顯示每題對錯與詳細解析，並顯示總分

## 🐛 MaterialConversationManagement sources.map 錯誤（2026-02-27）

- [x] 找出 sources 欄位資料格式問題（儲存為 JSON 字串，前端直接 .map() 導致錯誤）
- [x] 修復後端：getById 和 list 查詢對 sources 做 JSON.parse，確保始終回傳陣列
- [x] 前端已有防護（sources && sources.length > 0），主要修復在後端

## 🆕 對話管理頁面「加入快取」功能（2026-02-27）

- [x] 分析 qa_cache 資料表結構與現有快取 API
- [x] 後端：新增 materialConversations.addToCache API（將對話 Q&A 寫入 qa_cache）
- [x] 前端：對話列表每行加入「加入快取」按鈕（已加入者不顯示按鈕）
- [x] 前端：對話詳情彈窗加入「加入快取」按鈕，已加入者顯示綠色打勾標誌
- [x] 加入後同步更新 isAddedToCache 欄位狀態，並刷新列表

## 🆕 教材學習專區「近期學習」功能（2026-02-27）

- [x] 後端：新增 materialConversations.getRecentTeachers API（查詢用戶最近使用的老師，去重、取最新 3 筆）
- [x] 前端：在選擇頁面上方加入「近期學習」卡片區塊（顯示老師名稱、最後學習時間）
- [x] 點擊近期學習卡片直接導向學習專區（不需重新選擇老師）

## 🆕 AI 思考動畫（2026-02-27）

- [x] 分析 TeacherLearningZone 對話框的 isLoading 狀態
- [x] 設計「思考中」動畫：三個跳動圓點（不同深淺藍色）+ 「AI 思考中…」文字
- [x] 整合進對話框，在 chatMutation.isPending 時顯示動畫，回覆到達後自動消失

## 🆕 串流輸出 + 思考動畫優化（2026-02-27）

- [ ] 後端：新增 /api/chat/stream 路由，支援 SSE 串流輸出 AI 回覆
- [ ] 前端：使用 fetch + ReadableStream 接收串流，逐字更新對話框
- [ ] 前端：思考動畫加入隨機提示文字輪播（正在搜尋教材…、整理知識點中…等）
- [ ] 前端：chatMutation.isPending 或串流進行中時，自動捲動到底部

## 🐛 申論題列表混入 QA 快取資料（2026-02-28）

- [x] 診斷申論題查詢邏輯：申論題 AI 對話快取使用 category='exam'，導致用戶對話問題混入申論題列表
- [x] 修復：將申論題 AI 對話快取的 category 改為 'general'，避免混入申論題列表
- [x] 直接刪除資料庫中 2 筆錯誤的快取記錄

## 🐛 教材學習專區找不到內容時應直接用 LLM 回答（2026-02-28）

- [x] 找到後端 chat 邏輯中「找不到相關內容」的返回處理（lectureMaterialsRouter.ts 第 1107 行）
- [x] 修復：搜尋結果為空時，改用一般知識調用 LLM，AI 先說明「教材中沒有提到這部分，我可以試著為您解答」，再回答問題

## 🐛 教材 Q&A fallback 不應回答無關問題（2026-02-28）

- [x] 修改 fallback 提示詞：LLM 先判斷問題是否與老師教材科目相關，無關者回覆「這個問題超出我的學習輔助範圍」並引導回學習主題
