# AI 課輔助教系統 TODO

## ✅ 已完成（2026-06-11）：題庫中心功能增強

- [x] 加入 Suspense 邊界（修復 React.lazy PdfViewer 執行期錯誤）
- [x] 實作題目管理左右分割 PDF 對照編輯（點擊蓝色 Columns 圖示開啟）
- [x] 新增 question_html 欄位儲存富文本 HTML
- [x] 實作批次重新辨識 sourceLabel（AI 重新辨識 PDF 更新 sourceLabel/questionType/hasTable）

---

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

- [x] 後端：新增 /api/chat/stream 路由，支援 SSE 串流輸出 AI 回覆
- [x] 前端：使用 fetch + ReadableStream 接收串流，逐字更新對話框
- [x] 前端：思考動畫加入隨機提示文字輪播（正在搜尋教材…、整理知識點中…等）
- [x] 前端：chatMutation.isPending 或串流進行中時，自動捲動到底部

## 🐛 申論題列表混入 QA 快取資料（2026-02-28）

- [x] 診斷申論題查詢邏輯：申論題 AI 對話快取使用 category='exam'，導致用戶對話問題混入申論題列表
- [x] 修復：將申論題 AI 對話快取的 category 改為 'general'，避免混入申論題列表
- [x] 直接刪除資料庫中 2 筆錯誤的快取記錄

## 🐛 教材學習專區找不到內容時應直接用 LLM 回答（2026-02-28）

- [x] 找到後端 chat 邏輯中「找不到相關內容」的返回處理（lectureMaterialsRouter.ts 第 1107 行）
- [x] 修復：搜尋結果為空時，改用一般知識調用 LLM，AI 先說明「教材中沒有提到這部分，我可以試著為您解答」，再回答問題

## 🐛 教材 Q&A fallback 不應回答無關問題（2026-02-28）

- [x] 修改 fallback 提示詞：LLM 先判斷問題是否與老師教材科目相關，無關者回覆「這個問題超出我的學習輔助範圍」並引導回學習主題

## 🆕 意見回饋後台改善（2026-02-28）

- [x] 首頁頁尾加入 AI 免責聲明（已套用視覺編輯，待 Checkpoint）
- [x] 意見回饋列表可點擊查看完整內容（詳情彈窗）
- [x] 詳情彈窗顯示學生上傳的圖片（可點擊放大）

## 🆕 管理後台功能開關設定（2026-03-01）

- [x] 圖片 URL hash 快取機制（同一張圖片 URL 直接命中快取）
- [x] 管理後台「功能開關設定」頁面（/admin/feature-toggles）
  - [x] 智能專區整體開關（隱藏/顯示 Navbar 的「智能專區」按鈕）
  - [x] 六大功能各自開關（練題系統、學習資料、申論批改、智能課堂、六法全書、教材Q&A）
- [x] 學生端 Navbar 根據開關設定動態顯示/隱藏「智能專區」按鈕
- [x] StudentPortal 六大功能卡片根據開關設定動態顯示/隱藏
- [x] 管理員永遠看得到所有功能（不受開關影響）

## 🐛 緊急修復與新功能需求（2026-03-01）

### Bug 修復
- - [x] 功能開關 Bug：智能專區已設為隱藏，但 Navbar 按鈕仍顯示（已解決）
- [ ] 修正快取時間顯示 -1 天（時區計算錯誤）

### 快取改善
- [ ] 改善文字相似度比對：「民法要怎樣準備」和「要如何準備民法」應命中同一快取

### 教學模式 UI 調整
- [ ] 教學模式預設改為「直接解答」（而非引導式）
- [ ] 隱藏「提示」和「幫助」按鈕
- [ ] 隱藏語音輸入按鈕
- [ ] 只保留「引導」按鈕，點選才開啟引導式教學
- [ ] 新對話後恢復預設直接解答模式

### 對話長度管控
- [ ] 偵測對話長度（token 數或訊息數），達到閾值時提示建議開啟新對話
- [ ] 提示訊息含「開啟新對話」按鈕，點擊後帶入最後一題問答到新對話

### 點數扣除邏輯調整
- [ ] 純文字問題扣 1 點（目前可能未扣點）
- [ ] 圖片問題扣 2 點（含純文字問題視為 2 點）
- [ ] 圖片含多題時：辨識題目數量，告知「偵測到 N 題，將扣除 N×2 點」
- [ ] 回答內容精簡化（避免過長回答）

## 🐛 快取多主題問題 Bug（2026-03-01）

- [x] 修復快取多主題問題：「民法跨刑法要怎樣準備」不應命中單一法科的快取，應跳過快取直接問 LLM

## API Key 管理功能（外部系統整合）（2026-03-02）
- [x] 資料庫新增 apiKeys 資料表（id, name, key, expiresAt, dailyLimit, usageCount, lastUsedAt, isActive）
- [x] 後端 tRPC router：apiKey.list / create / revoke / getStats
- [x] 後端公開 REST 端點：POST /api/external/chat（Bearer Token 驗證）
- [x] 後台管理頁面 AdminApiKeys.tsx（建立/撤銷/查看使用紀錄）
- [x] 加入後台導覽連結

## 🆕 統一 RAG 查詢函數 + 六法法條搜尋整合（2026-03-03）
- [x] 實作 server/lib/unifiedRAG.ts（整合 QA快取 + 考題庫 + 知識庫向量 + 六法法條）
- [x] 法條搜尋：自動偵測問題中的法律名稱和條號關鍵字，查詢 law_articles 表
- [x] 考題庫搜尋：自動偵測問題中的科目關鍵字，查詢 exam_questions 表（選擇題 + 申論題）
- [x] 知識庫向量搜尋：關鍵字匹配 knowledge_chunks 表
- [x] 整合到 streamMessage.ts：對話前自動執行 RAG 查詢，將結果注入 System Prompt
- [x] 前端來源標籤：AI 回答下方顯示「📚 參考：民法第 184 條」等來源

## 🐛 AI 對話主題限制修復（2026-03-04）
- [ ] 修復 AI 對話助教：非學習相關問題（娛樂、明星、閒聊等）應拒絕回答並正常扣點

## 🐛 AI 對話問題修復（2026-03-04）
- [x] 修復 AI 重複用戶問題的問題（回覆時不應複述用戶的問題）
- [x] 修復主題判斷過嚴：含明星名字的法律問題（如「劉德華的法律責任」）應正常回答
- [x] 禁止 AI 偽稱「以上資訊參考自網路搜尋結果」（hallucination 問題）
- [x] 同步更新六個 style prompt 的【核心原則】為「看目的而非看人名」
- [x] 修復取消按鈕：點取消後圖片應從輸入框清除
- [x] 圖片辨識確認對話框加入「重新上傳」按鈕，讓使用者直接替換圖片
- [x] 修改 system prompt 允許英文對話（語言學習需求）
- [x] 修改對話入口：點導覽列「對話」時顯示歷史對話列表，不自動建立新對話
- [ ] 智能課堂知識庫分類加入「是否對學生開放」管理員控制開關（isPublic 欄位），未開放的分類學生看不到

## 🐛 建立向量索引失敗修復（2026-03-05）

- [x] 修改 buildKnowledgeIndex：沒有分頁資料時直接用 extractedContent 全文建立向量索引（方案 A）
- [x] 修復前端：建立索引成功後正確更新向量索引狀態為「已建立」（後端更新 hasVectorIndex=1，前端 refetch 已正確）

## 🐛 向量索引管理頁面只顯示部分文檔（2026-03-05）

- [x] 修復向量索引管理頁面：所有已建立索引的文檔都應顯示，目前只顯示部分（合併 knowledge_upload_history 與 knowledge_base_pdfs 兩個來源）

## 🐛 /student/knowledge-learning 頁面錯誤（2026-03-05）

- [x] 修復 b.lastUpdatedAt.getTime is not a function 錯誤（lastUpdatedAt 是字串而非 Date 物件）

## ✨ 向量索引管理：批次更改分類（2026-03-05）

- [x] 後端新增 batchUpdateDocumentCategory procedure
- [x] 前端 VectorIndexManagement.tsx 加入批次更改分類按鈕與對話框

## 🐛 智能專區分類卡片未同步更新（2026-03-05）

- [ ] 修復：更改文檔分類時，同步更新 knowledge_chunks.category 欄位，讓智能專區分類卡片正確顯示

## 🐛 Whisper 辨識卡住問題修復（2026-03-07）

- [x] 加入「取消辨識 / 重置狀態」API：將 transcriptStatus 從 processing 重置為 none，讓管理員可重新上傳
- [x] 前端辨識中狀態旁加入「取消辨識」按鈕，點擊後重置狀態並解除鎖定

## 🆕 通用影片播放器（2026-03-07）

- [x] 學習區播放器自動偵測 URL 類型：YouTube 連結用 IFrame API，其他（MP4/HLS）用 HTML5 video
- [x] HTML5 video 播放器支援字幕同步（ontimeupdate 事件）
- [x] 管理後台影片連結輸入欄位提示文字更新，說明支援 YouTube 和 MP4 直連

## 🐛 課程分配講義清單篩選修復（2026-03-07）

- [ ] 分配講義 Dialog 只顯示與課程同一老師且同一類科的講義，排除其他老師的講義

## 🐛 修復項目（2026-03-07）

- [ ] 音檔上傳 413：增加伺服器 body size 限制至 250MB
- [ ] 課程分配講義清單：只顯示與課程同一老師且同一類科的講義

## 🆕 音檔辨識進度顯示（2026-03-07）

- [ ] 確認音檔辨識是否有切割邏輯，後端更新 transcriptProgress 欄位
- [ ] 前端輪詢顯示「辨識中 X/Y...」進度，讓管理員知道目前辨識到第幾段

## 🐛 音檔辨識 ffprobe 錯誤修復（2026-03-07）

- [ ] 修復 ffprobe 無法讀取音訊長度的錯誤（Command failed: ffprobe -v error -show_entries format=duration）
- [ ] 加入「清空字幕」按鈕，讓管理員可以快速清除舊字幕

## 🆕 試聽館新功能（2026-03-08）

- [ ] 試聽館：儲存後自動重新抓取 YouTube 縮圖（updatePlaylist 時若 URL 更新則重新抓取）
- [ ] 試聽館管理後台：拖拉排序功能（@dnd-kit）
- [ ] 試聽館：播放進度記錄（資料庫 auditory_progress 表），下次進入自動繼續播放

## 🐛 字幕審核送審後未顯示（2026-03-08）

- [ ] 調查字幕審核資料流程：學生點「確認提交」後，資料沒有出現在管理後台字幕審核列表
- [ ] 確認資料庫 subtitle_corrections 表是否有資料
- [ ] 確認前端送審 API 呼叫是否成功
- [ ] 確認管理後台字幕審核查詢邏輯是否正確
- [ ] 修復後測試驗證

## 🐛 試聽館字幕送審未顯示（2026-03-08）

- [ ] 建立獨立資料表 auditory_transcript_corrections（與教材字幕審核完全分開）
- [ ] 後端新增 auditoryHall.submitCorrectionRequest / getMyEdits / getCorrectionStatus / adminGetRequests / adminApprove / adminReject API
- [ ] 試聽館前端送審改用新 API（auditoryHall.submitCorrectionRequest）
- [ ] 試聽館管理後台（AdminAuditoryHall）加入「字幕審核」tab
- [ ] 審核通過後覆蓋 auditory_playlists.transcript_text 對應行

## 🐛 教材字幕審核送審後未顯示（2026-03-08）

- [ ] 查明教材學習區送審後資料未出現在管理後台的根本原因
- [ ] 修復 submitCorrectionRequest 的 conflict 檢查邏輯（existing 判斷可能有誤）
- [ ] 修復 adminGetRequests 的查詢邏輯（JOIN teacher_materials 可能過濾掉部分記錄）

## 🐛 試聽館字幕送審中應鎖定並顯示校正文字（2026-03-08）

- [x] 後端新增 API：查詢指定 playlist 所有 pending 行的送審資料（lineIndex + correctedText）
- [x] 前端：載入字幕時同時查詢 pending 送審記錄
- [x] 前端：有 pending 記錄的字幕行顯示校正文字（而非原始字幕），並加上「審核中」標籤
- [x] 前端：有 pending 記錄的字幕行鎖定，不顯示編輯按鈕，不允許再次送審

## 字幕審核管理者編輯功能（2026-03-08）

- [x] 管理後台字幕審核列表：點「審核」按鈕時預填學生校正版文字，可直接修改後送出
- [x] 後端 adminApprove API：已支援 correctedText 參數，審核通過時用修改後的文字覆蓋字幕
- [x] 前端字幕顯示：審核通過的字幕行顯示「已訂正」標籤（綠色），教材區和試聽館都支援

## 試聽館管理後台字幕審核可編輯 Dialog（2026-03-08）

- [x] AdminAuditoryHall 字幕審核 tab：點「審核」按鈕後開啟 Dialog，預填學生校正版文字，管理者可修改後再送出
- [x] 後端 adminApproveSubtitle 新增 finalText 參數支援，審核通過時用管理者修改版覆蓋字幕

## 字幕審核管理者直接覆蓋功能（2026-03-08）

- [ ] 試聽館管理後台字幕審核：通過按鈕改為「審核」，點擊後開啟可編輯 Dialog
- [ ] 前台管理者身份判斷：試聽區和教材區，管理者訂正字幕時直接覆蓋，不需送審流程

## 字幕審核管理者直接覆蓋功能（2026-03-08）

- [ ] 後端新增管理者直接覆蓋字幕 API：試聽區 adminOverwriteSubtitleLine、教材區 adminOverwriteTranscriptLine
- [ ] 前台試聽區：管理者身份時，訂正字幕改為直接覆蓋（不走送審流程），顯示「直接覆蓋」按鈕
- [ ] 前台教材區：管理者身份時，訂正字幕改為直接覆蓋（不走送審流程），顯示「直接覆蓋」按鈕
- [ ] 試聽館管理後台字幕審核：通過按鈕改為「審核」，點擊後開啟可編輯 Dialog（預填學生校正版）

## 試聽館播放進度記錄（2026-03-08）

- [x] 後端：建立 auditory_watch_progress 資料表（userId, playlistId, lastPosition 秒）
- [x] 後端：新增 saveWatchProgress / getWatchProgress tRPC API
- [x] 前端：播放時每 10 秒自動儲存時間點
- [x] 前端：進入播放清單時，自動跳轉到上次觀看位置

## 字幕校正審核通過贈點（2026-03-08）

- [x] 後端：教材字幕審核通過（adminApproveCorrection）時，自動贈送送審學生 1 點積分
- [x] 後端：試聽館字幕審核通過（adminApproveSubtitle）時，自動贈送送審學生 1 點積分

## 批次審核贈點 + 積分明細記錄（2026-03-08）

- [x] 資料庫：建立 user_points_log 資料表（userId, delta, reason, createdAt）
- [x] 後端：重構 grantPointForCorrection 函數，同時寫入 user_points_log
- [x] 後端：試聽館批次審核（adminBatchApproveSubtitle）補上贈點邏輯
- [x] 後端：教材批次審核（adminBatchApprove）補上贈點邏輯
- [x] 後端：新增 getMyPointsLog / getUserPointsLog API
- [x] 前端：在 CreditsHistory.tsx 加入「積分明細」分頁，顯示每筆異動（時間、原因、增減點數、累計點數）
- [x] 前端：貢獻積分卡片顯示累計積分，並附加分頁功能

## Bug 修復（2026-03-08）

- [x] 修復 /credits-history 路由 404 問題（App.tsx 缺少路由定義，已新增學生用路由）

## Bug 修復（2026-03-08 #2）

- [x] 修復教材學習專區 transcript_text 查詢錯誤（adminOverwriteLine 欄位名錯誤，transcript_text 改為正確的 transcript）

## 功能新增（2026-03-08 #5）

- [x] 教材學習專區左側面板比例記憶（localStorage 儲存上次選擇的比例，下次進入自動恢復）

## 功能新增（2026-03-08 #6）

- [x] 試聽館版面比例記憶（localStorage 儲存上次選擇的比例，下次進入自動恢復）

## 功能新增（2026-03-08 #7）

- [x] 試聽館字幕更正按鈕旁加上「過審送 1點」黃色說明文字
- [x] 教材區字幕更正按鈕旁加上「過審送 1點」黃色說明文字

## UI 調整（2026-03-08 #8）

- [x] 放大試聽館和教材區字幕更正按鈕旁的「過審送 1 點」說明文字，加上★圖示、加粗、黃色更顯眼

## UI 調整（2026-03-08 #9）

- [x] 學生後台：「六法全書」和「知識達試聽館」卡片位置對調（試聽館移到第5位，六法全書移到第7位）

## Bug + 功能修正（2026-03-08 #10）

- [x] 管理者後台學習資料編輯表單加入「付費點數」設定欄位（同時在後端 update procedure 支援 pointCost）
- [x] 修正 AI 助教 system prompt，加入第 9 條科目準確性規則，禁止把一個科目的問題導向另一個科目

## 功能新增（2026-03-08 #11）

- [ ] 上傳學習資料時直接設定付費點數（upload 表單加入點數欄位，後端 upload procedure 支援 pointCost）
- [ ] 管理者後台批次選取多份資料，統一設定相同付費點數（新增 batchUpdatePointCost API + 前端批次操作 UI）

## 智能題庫功能（2026-03-12，僅選擇題）
- [ ] 建立 aiQuestionBankRouter.ts（上傳素材、AI 出題、題庫 CRUD、學生作答 API）
- [ ] 在 server/routers.ts 中整合 aiQuestionBankRouter
- [ ] 後台管理頁面：AdminAiQuestionBank.tsx（素材管理 + AI 出題 + 題庫管理）
- [ ] 前台學生頁面：AiQuestionBankStudent.tsx（題庫列表 + 練習設定 + 作答 + 結果）
- [ ] 在 App.tsx 加入路由 /admin/ai-question-bank 和 /ai-question-bank
- [ ] 在後台 DashboardLayout 導覽選單加入「智能題庫」入口
- [ ] 在學生智能專區加入「智能題庫」按鈕
- [ ] 在 featureTogglesRouter 加入智能題庫功能開關

## Bug 修正（2026-03-12）
- [x] 修正 PDF 上傳中文檔名亂碼問題（server 端 multer latin1→UTF-8 轉換）

## 智能題庫後台審核管理強化（2026-03-12）
- [x] 後端：新增 aiExams.adminList（支援搜尋、狀態筛選、分頁）
- [x] 後端：新增 aiExams.batchDelete（批次刪除）
- [x] 後端：新增 aiExams.batchSetStatus（批次審核：通過/封存/公開）
- [x] 後端： aiExams.publish 已支援單筆公開/取消公開
- [x] 前端：重構 AdminAiQuestionBank 題庫管理分頁，加入搜尋欄、狀態筛選
- [x] 前端：題庫列表加入 checkbox 批次選取
- [x] 前端：批次操作工具列（批次刪除、批次公開發布、批次封存）
- [x] 前端：每筆題庫加入 Switch 公開控制（前台可見切換）
- [x] 前端：公開狀態 badge（已公開/未公開）及分頁控制

## Bug 修正（2026-03-12 下午）
- [x] 修正智能題庫素材上傳 500 錯誤（pdf-parse v2 API 不相容，改用 pdfjs-dist legacy build 解析 PDF buffer）

## Bug 修正（2026-03-12 下午2）
- [x] 修正素材上傳後解析一直轉圈圈（改用系統內建 pdftotext 命令列工具解析 PDF，完全相容 tsx/ESM 環境）

## Bug 修正（2026-03-12 下午3）
- [ ] 修正 AI 出題失敗問題（題庫管理顯示 0 個題庫，出題後沒有題目）

## Bug 修正（2026-03-13）
- [x] 修正題庫管理列表 checkbox 無法勾選問題（將 stopPropagation 移至 Checkbox 的 onClick）

## Bug 修正（2026-03-13 上午）
- [ ] 修正前台練習頁面 /ai-question-practice NaN children 屬性錯誤

## Bug 修正（2026-03-13 上午）
- [ ] 修正前台練習頁面 /ai-question-practice NaN children 屬性錯誤
- [ ] 修正前台練習頁面詳細解析沒有顯示的問題

## 真實考古題練習功能（2026-03-13）
- [x] Schema：新增 realExamQuestions 表（sourceId, questionType, question, options, correctAnswer, explanation, year, subject, examGroup）
- [x] Schema：新增 realExamAttempts 表（userId, sourceId, questionIds, totalQuestions, correctCount, answers）
- [x] 後端：realExamAdminRouter（listSources, extractQuestions, listQuestions, updateQuestion, deleteQuestions）
- [x] 後端：realExamStudentRouter（listAvailable, listYears, listCategories, startPractice, submitAnswers, gradeEssay, getHistory）
- [x] 後端：AI 自動判斷題型（選擇題/申論題），從考古題素材提取真實題目
- [x] 前端：管理後台素材卡片加入「提取題目」按鈕（考題類型且 ready 狀態才顯示）
- [x] 前端：練題系統 TypeSelectPage 加入「真實考古題」入口（第三個選項）
- [x] 前端：RealExamList 元件（關鍵字/年度/科目/題型篩選，卡片顯示選擇題/申論題數量）
- [x] 前端：RealExamPracticeSession 元件（選擇題逐題作答 + 申論題 AI 批改）
- [x] 前端：RealExamResult 元件（選擇題成績統計 + 申論題批改結果）
- [x] 前端：建立題庫表單滿版（移除 max-w-2xl 限制）

## 批次提取考古題題目（2026-03-13）
- [x] 後端：新增 realExamAdmin.batchExtractQuestions API（接受 sourceIds 陣列，逐一觸發提取）
- [x] 前端：素材管理頁面加入考題素材的 checkbox 批次選取
- [x] 前端：批次操作工具列顯示「批次提取題目」按鈕（只對 sourceType=exam 且 status=ready 的素材有效）
- [x] 前端：提取進行中顯示進度提示（已送出 N 筆，正在背景處理）

## 申論題拍照上傳手寫解答（2026-03-13）
- [x] 後端：更新 realExamStudent.gradeEssay API 支援 imageUrls 參數，AI 辨識手寫圖片後一起批改
- [x] 前端：真實考古題申論題作答區加入相機上傳按鈕
- [x] 前端：整合 ImageCropDialog（裁切+旋轉+涂白），裁切後上傳 S3
- [x] 前端：圖片預覽列表（綠點=已上傳，可刪除）
- [x] 前端：批改按鈕顯示圖片張數

## 修正題庫列表按鈕顯示邏輯（2026-03-13）
- [x] 沒有作答紀錄：只顯示「開始練習」按鈕，不顯示「作答紀錄」
- [x] 有作答紀錄：顯示「重新作題」+「作答紀錄」，並顯示練習次數

## 真實考古題庫作答紀錄功能（2026-03-13）
- [x] 後端：新增 realExamStudent.getSourceHistory API（取得某考古題素材的作答紀錄列表）
- [x] 前端：真實考古題卡片：沒練習過顯示「開始練習」，有紀錄顯示「重新作題」+「作答紀錄」+練習次數
- [x] 前端：作答紀錄頁面顯示每次練習的分數、日期、題型

## 素材管理頁面改善（2026-03-14）
- [x] 後端：listSources API 加入 extractedCount（已提取題數）欄位
- [x] 後端：支援 extractStatus 篩選（未提取/已提取）
- [x] 前端：素材卡片顯示「已提取 N 題」或「未提取」標籤
- [x] 前端：全選改為只選當前頁可見的素材
- [x] 前端：狀態篩選加入「未提取題目」選項

## 考古題爬取加入年度不分類選項（2026-03-14）
- [ ] 分析現有爬取 API 的年度/類型篩選邏輯
- [ ] 後端：爬取 API 加入「年度不分類」選項（sFilterType=0 代表全類型）
- [ ] 前端：爬取設定 UI 加入年度選擇，類型可選「不分類（全部）」

## 申論題偵測警告（2026-03-15）
- [x] 後端：在 extractQuestions 中加入申論題偵測邏輯（分析 extractedContent 選擇題比例）
- [x] 後端：回傳 warning: 'essay_dominated' 和 warningMessage
- [x] 前端：拆解前若偵測到申論題，顯示警告對話框
- [x] 前端：警告對話框提供「取消」和「仍要繼續拆解」選項

## 智能題庫匹入選擇題題數顯示（2026-03-15）
- [x] 後端：在智能題庫匹入列表 API 中，加入每筆素材的選擇題題數（multipleChoiceCount）
- [x] 前端：匹入列表每筆素材旁顯示「選擇題 X 題」（藍色）、「申論題 X 題」（橙色）或「尚未拆解」（灰色）

## 申論題偵測格式修復（2026-03-15）
- [x] 修正選擇題選項格式偵測：加入「單選題」、「複選題」關鍵字優先判斷，避免誤判選擇題為申論題

## 匯入列表申論題隱藏（2026-03-15）
- [x] 申論題項目預設隱藏，加入「顯示申論題」勾選開關

## 批次出題循序執行（2026-03-16）
- [x] 後端：新增 generateSingleExamSync API（同步等待 AI 出題完成後才回傳）
- [x] 前端：批次一鍵出題改為 for 迴圈循序呼叫 generateSingleExamSync，顯示「批次出題中... X/Y 正在處理：[素材名稱]」進度


## 修復 AI 自動出題素材清單只顯示 5 個（2026-03-16）
- [x] 後端：aiSources.list 的 pageSize 上限從 100 改為 5000
- [x] 前端：CreateExamTab 改為 pageSize: 5000 並直接傳 status: 'ready' 篩選，一次載入所有就緒素材

## 題庫管理加入「出題失敗」篩選（2026-03-16）
- [x] 後端：adminList status 枚舉加入 error
- [x] 前端：題庫管理狀態篩選器加入「出題失敗」選項（排在最前面方便快速找到）

## 題庫出題失敗三功能（2026-03-16）
- [x] 後端：新增 batchRetryFailedExams API（循序執行，清除舊題目後重新出題）
- [x] 後端：generateQuestionsAsync 加入自動重試一次機制（isRetry 參數防無限遞迴，失敗原因存入 generationPrompt）
- [x] 前端：失敗題庫卡片顯示失敗原因（generationPrompt 欄位，紅色小字帶 AlertCircle icon）
- [x] 前端：篩選「出題失敗」後批次勾選可顯示「批次重新出題」按鈕（橘色邊框，循序執行）

## 修復出題失敗（AI 回傳格式錯誤）（2026-03-16）
- [x] response_format 從 json_object 改為 json_schema（強制 questions/options/correct_answer/explanation/difficulty 結構）
- [x] JSON 解析加入 fallback：失敗時嘗試用正規表達式擷取 {...} 區塊，並記錄 log

## 🆕 智能書本 AI 家教學習介面（2026-03-20）
- [ ] 學生驗證通過後進入「左PDF右AI」分割學習介面
- [ ] PDF 用 canvas 渲染防下載，禁右鍵/工具列下載按鈕
- [ ] AI 進入章節後主動逐段講課（每段講完問學生懂了嗎）
- [ ] 快速互動按鈕：「✅ 懂了，繼續」「❓ 不懂，再說一次」「💡 舉個例子」「📝 出題考我」
- [ ] 學生可選取 PDF 文字，自動帶入右側對話框提問
- [ ] AI 感知學生目前在看哪一頁，自動提供該頁相關說明
- [ ] 章節結束後 AI 給出整章重點摘要

## 🆕 智能書本功能改進（2026-03-21）

- [ ] 管理後台驗證記錄：查看暫停/鎖書學生列表，手動解鎖功能
- [ ] 換一題限制：每輪驗證最多換 2 次題目
- [ ] 驗證通過後學習進度條：書本詳情頁顯示已完成 X 節 / 共 Y 節
- [ ] Q&A 改為原文填空題：從書本原文截取片段挖空，選項為亂序排列，學生必須翻書對照才能答對

## 書本互動學習系統（新功能 2026-03-21）

- [ ] DB: smart_book_unit_qa 表（後台備課QA：案例隱藏、選項按鈕、頁碼提示）
- [ ] DB: smart_book_credits 表（書本專屬點數：餘額、贈送記錄）
- [ ] DB: smart_book_learning_sessions 表（學習計時，超時提醒）
- [ ] DB: smart_book_chapter_verifications 表（每日章節切換驗證記錄）
- [ ] DB: smart_book_challenge_config 表（挑戰考題設定：題數、獎勵點數）
- [ ] 後端: 書本點數設定（後台設定每本書贈送點數）
- [ ] 後端: 購書驗證成功後自動贈點 + 驗證成功再送1點
- [ ] 後端: 書本專屬點數查詢/扣點/贈點 API
- [ ] 後端: 單元QA管理（後台備課：新增/編輯/刪除/排序）
- [ ] 後端: 學生學習QA互動（取得QA、提交答案、解鎖輸入框）
- [ ] 後端: 章節切換驗證（每日第一次切換需驗證，題目以該章節內容為主）
- [ ] 後端: 學習計時 API（開始/結束/查詢，超過1小時觸發提醒）
- [ ] 後端: 挑戰考題設定（後台設定題數、獎勵點數）
- [ ] 後端: 挑戰考題出題/提交/全對贈點
- [ ] 前端(後台): 書本設定頁新增書本點數設定欄位
- [ ] 前端(後台): 單元QA備課介面（案例隱藏編輯器、選項設計、頁碼提示）
- [ ] 前端(後台): 挑戰考題設定介面
- [ ] 前端(學生): 書本學習頁顯示書本點數餘額
- [ ] 前端(學生): 單元QA互動按鈕（手機友善，學習時鎖住輸入框）
- [ ] 前端(學生): 單元結束後解鎖輸入框（每問扣1點）
- [ ] 前端(學生): 章節切換驗證流程（每日第一次）
- [ ] 前端(學生): 學習超時提醒（1小時後提醒休息5分鐘）
- [ ] 前端(學生): 挑戰考題介面（全對贈點動畫）

## 引導式學習完成後流程（2026-03-22）

- [ ] 新增 smart_book_review_questions 題庫表（bookId, chapterId, question, options, correctIndex, hint, contentHash 去重）
- [ ] 後端：AI 出 5 題複習測驗 tRPC procedure（題庫 < 100 題用 AI 出題並存庫，≥ 100 題從題庫隨機抽 5 題，去重避免重複）
- [ ] 後端：一鍵儲存整個對話到收藏（含測驗題目、選項、答題記錄，存入 smart_book_saved_messages）
- [ ] 前端：引導式學習全部完成後顯示「總結複習測驗」（5 題，附加在最後一條 AI 訊息下方）
- [ ] 前端：測驗完成後顯示結果（答對 X/5），開啟自由對話輸入框（含圖片上傳按鈕）
- [ ] 前端：輸入框在引導式學習期間鎖住，完成測驗後才開放
- [ ] 前端：一鍵儲存整個對話按鈕（出現在測驗完成後）

## 引導式學習（SmartBook）正確邏輯記錄（2026-03-23 已驗證）

### 問題根源（已全部修復）
1. 資料庫 `options` 欄位是雙重 JSON 編碼字串
2. `getPublished` API 沒有解析雙重編碼，導致前端傳給後端的 options 是雙重編碼字串
3. 後端 `JSON.parse(lp.options)` 只解析一次，得到字串而非陣列，強制覆蓋邏輯失效
4. AI 沒有被強制要求使用備課設定的 `question` 欄位，自行出了不相關的問題
5. AI 在學生答對後，看到對話歷史自行決定「重新出上一題」

### 已修復的檔案
- `server/routers/lessonPointsRouter.ts`：`getPublished` API 加入雙重 JSON 解析容錯
- `server/routers/smartBookRouter.ts`：
  - `lessonPointPrompt` 加入「【必須使用的指定問題】」強制規則
  - 加入「【絕對禁止】不得自行出題、不得重新出上一題」規則
  - 強制覆蓋邏輯加入雙重解析容錯（`if (typeof opts === 'string') opts = JSON.parse(opts)`）

### 正確的資料流程
1. 資料庫 `options`：雙重 JSON 編碼字串
2. `getPublished` API：雙重解析後回傳標準 JSON 字串
3. 前端 `lessonPointsList[i].options`：標準 JSON 字串
4. 前端傳給後端：`lessonPoint.options`（標準 JSON 字串）、`question`、`hint`、`correctIndex`
5. 後端強制覆蓋：`JSON.parse(lp.options)` → 陣列 → 覆蓋 AI 輸出
6. AI 使用備課設定的 `question` 出題，選項完全匹配備課設定

### 前端答題邏輯
- 答對（`oIdx === filteredCorrectIdx`）→ 記錄進度 + 觸發 AI（傳入下一個知識點）
- 答錯（`oIdx !== filteredCorrectIdx`）→ 設定 `chatWrongIdx` + 顯示 hint + **不觸發 AI**
- hint 顯示條件：`!isAnswered && wrongIdx >= 0`（空 hint 有預設文字「再回到書中找找看...」）

- [x] 引導式學習選項和問題完全匹配備課設定（2026-03-23 已驗證）
- [ ] 測試答錯後 hint 顯示（不觸發 AI）
- [ ] 測試完成所有知識點後的結果頁
- [ ] 清理資料庫雙重 JSON 編碼（執行 SQL 更新所有 options 欄位）

## 🆕 知識點生成邏輯改善（2026-03-23）

- [x] 修改知識點生成 prompt：讓 AI 依章節重點自行決定題數（3~12 題），而非依頁數計算

## 🐛 SmartBooks 聊天頁面 Bug（2026-03-23）

- [ ] 修復進度顯示錯誤（舊進度 20 vs 新知識點 4，顯示 500%）
- [ ] 修復無法滑到頂部的問題（聊天頁面滑動被鎖住）
- [ ] 加入「清空重新學習」按鈕（讓學生可重置進度）

## 🔐 智能書本/智能函授外部訪客密碼保護（2026-03-29）
- [ ] 後端：新增 getFeaturePassword / setFeaturePassword tRPC procedure
- [ ] 前端：智能書本/智能函授入口加入密碼彈窗驗證（外部使用者）
- [ ] 前端：後台設定頁加入密碼管理介面（管理員可自行設定密碼）

## 🔧 停用網路搜尋、AI 一律用 LLM 回答（2026-04-01）
- [x] 移除 RAG 無結果時詢問搜尋的邏輯，直接用 LLM 知識回答
- [x] 移除人名查詢觸發「建議搜尋」的邏輯
- [x] System prompt 新增禁止建議上網搜尋的指令

## 🆕 智能題庫詳細解析「繼續問 AI」功能（2026-04-01）
- [x] 詳細解析頁面每題下方新增「繼續問 AI」按鈕
- [x] 點擊後開啟對話框，自動帶入題目+選項+正確答案+解析作為上下文
- [x] 支援多輪追問，AI 針對該題目回答
- [x] 對話框可關閉並切換到其他題目繼續問


## 學習資料管理修復（2026-04-15）
- [x] 搜尋擴大到科目名稱、內容關鍵字（不只標題）
- [x] 題目儲存後再進來，圖片和題目內容消失 → 修復 updateExtractedQuestions 儲存邏輯
- [x] Nano Banana 生成的圖片無法預覽 → 修復（圖片 hover 顯示重繪按鈕，S3 URL 直接預覽）
- [x] 支援題目/解答多張圖片（MultiImageUploader 元件，支援多張上傳/重繪）

## 🆕 三大功能（2026-04-15）
- [ ] AI 解析帶入標準答案（correctAnswer + teacherSolution + 解析圖片）
- [ ] 題目/選項欄支援多圖（questionImages / optionImages）
- [ ] 學習資料列表頁加入批次以圖生圖按鈕

## 書本大分類功能（2026-04-17）
- [ ] 後端：新增 smartBookCategories 資料表（id, name, color, icon, sortOrder）
- [ ] 後端：smartBooks 加入 categoryId 欄位
- [ ] 後端：分類 CRUD API（建立、讀取、更新、刪除）
- [ ] 後端：書本列表 API 回傳分類資訊
- [ ] 前端：管理端分類管理介面（新增/編輯/刪除分類）
- [ ] 前端：書本編輯頁加入分類選擇下拉選單
- [ ] 前端：學生端書本列表依分類分組顯示（含「全部」tab）

<<<<<<< Updated upstream
## 🆕 智能課堂 PDF 大綱三大新功能（2026-05-03）

### 功能一：上傳 PDF 後先預覽大綱再確認建立
- [ ] Server: 新增 `smartBookAdmin.previewOutline` procedure — 接收 PDF base64，提取文字+書籤，回傳章節大綱預覽（不寫入DB）
- [ ] Server: 新增 `smartBookAdmin.uploadWithOutline` procedure — 接收 PDF base64 + 已確認的章節列表，建立書本並直接寫入章節（跳過自動偵測）
- [ ] 前端: 修改 `UploadBookDialog` — 加入「預覽大綱」步驟（Step 1: 填資料+選檔案 → Step 2: 確認/編輯章節大綱 → Step 3: 確認建立）

### 功能二：合併多個 PDF 成一本書（每個 PDF = 一章）
- [ ] Server: 新增 `smartBookAdmin.mergePdfsUpload` procedure — 接收多個 PDF base64（含各自章節名稱），合併後建立書本，每個PDF自動成為一章
- [ ] 前端: 新增 `MergePdfsDialog` — 支援多 PDF 上傳，每個 PDF 可設定章節名稱，預覽合併大綱後確認建立

### 功能三：從現有書本選取章節組合新書
- [ ] Server: 新增 `smartBookAdmin.composeFromChapters` procedure — 從現有書本中選取章節 ID 列表，組合成新書本（複製章節資料和 PDF 頁碼範圍）
- [ ] 前端: 新增 `ComposeFromChaptersDialog` — 選擇來源書本、勾選章節、設定新書名稱，組合成新智能課堂

### 入口整合
- [ ] 前端: 在 AdminSmartBooks 主頁加入「合併多個 PDF」和「從章節組合新書」兩個入口按鈕
=======
## 🆕 知識庫引導學習流程改造（2026-05-03）
- [x] 移除 KnowledgeLearning.tsx 卡片上的「已有大綱」/「待生成大綱」標籤
- [x] KnowledgeLearning.tsx「開始引導學習」直接跳到 KnowledgeLearningChat（/student/knowledge-learning/:categoryId），跳過 GuidedLearning
- [ ] 儲存 checkpoint
>>>>>>> Stashed changes

## 🆕 AI 引導知識點功能（2026-05-03）
- [x] chat procedure：AI 回答時自動附帶 2-3 個「建議下一步」選項（JSON 格式附在回答末尾）
- [x] getOrCreateSession：首次進入時 AI 自動生成開場白 + 推薦學習起點按鈕
- [x] KnowledgeLearningChat.tsx：顯示建議按鈕 UI，點擊後直接送出為下一個問題

## 🆕 知識庫學習三大增強功能（2026-05-03）
- [ ] 功能一：上傳 PDF 後自動觸發向量化（上傳完成後自動呼叫 buildIndex）
- [ ] 功能二：學習進度標記 DB schema（knowledge_learning_topics 表）
- [ ] 功能二：學習進度標記 API（markTopicLearned / getLearnedTopics）
- [ ] 功能二：KnowledgeLearningChat.tsx 建議按鈕顯示已學/未學狀態（打勾）
- [ ] 功能三：AI 建議個人化 - chat procedure 傳入已學主題，AI 優先推薦未學主題

## 🆕 小節式互動教學改造（2026-05-03）
- [ ] 修改 chat System Prompt：每次只教一個小概念（3-5句），教完立刻問確認問題
- [ ] 建議按鈕配合互動：「我懂了，繼續下一節」、「我還不太懂，再解釋一次」、「考考我」
- [ ] 限制每次回答長度，避免一次輸出太多內容

## 🐛 互動按鈕誤觸快取問題 + 學習歷程頁面（2026-05-03）

- [ ] 互動按鈕（✅我懂了/😕再解釋/📝出題）跳過快取邏輯，不觸發 hitCountMessage
- [ ] 建立後端 API：老師端查所有學生學習記錄、學生端查自己的學習歷程
- [ ] 建立老師端學習歷程頁面 /admin/student-learning-history
- [ ] 建立學生端學習歷程頁面 /student/learning-history

## 🐛 學習資料 AI 解答修復（2026-05-03）

- [x] 隱藏 AI 解題 prompt 最後一句（「請依照上述標準答案...」）不顯示給學生：加入 displayContent 欄位，顯示「🤖 AI 解題」
- [x] 確認「詳細解說」按鈕是 AI 兩段式回答設計（第一次精簡答案，點按後才展開詳解），不需要預存

## 🆆 智能書本三層對話結束機制（2026-05-03）

- [x] 後端 smartBookRouter：System Prompt 加入 [LESSON_COMPLETE] 標記指令
- [x] 後端 smartBookRouter：10 輪靜默清空上下文（不影響學生體驗）
- [x] 後端 smartBookRouter：30 輪強制鎖定（回傳特殊標記）
- [x] 前端智能書本對話頁面：偵測 [LESSON_COMPLETE] 標記，鎖定輸入框並顯示「繼續下一個知識點」按鈕
- [x] 前端智能書本對話頁面：30 輪強制鎖定 UI

## 🐛 差異比較快取 + 批次預生成按鈕（2026-05-03）

- [x] 差異比較快取命中時同步顯示到對話框（onAskAI 快取命中路徑）
- [x] 學習資料管理後台：加入「批次預生成 AI 解題」按鈕（橘色，支援取消）
- [x] 學習資料管理後台：加入「批次預生成差異比較」按鈕（青綠色，支援取消）
- [x] 兩個批次按鈕各自顯示進度條（目前處理中的資料標題 + 百分比）

## 預生成引導學習腳本功能（方案 A）
- [x] DB schema：在 lessonPoints 加入 scriptIntro/scriptCorrect/scriptWrong/scriptStatus/scriptGeneratedAt 欄位
- [x] API：後台 generateLessonScripts（批次呼叫 AI，存入 DB）和 getLessonScriptProgress
- [x] 後台 UI： AdminSmartBookUnitQA 加入「預生成對話腳本」按鈕、進度顯示、Dialog
- [x] 前端： SmartBooks 傳入 lessonPointId，優先讀取預生成腳本，無腳本才 fallback 到即時 AI

## 修正預生成腳本使用時機（2026-05-13）
- [x] DB 新增 scriptIntroAfterCorrect 欄位（答對後的過渡語）
- [x] generateLessonScripts prompt 修改：scriptIntro 不提上一題，新增 scriptIntroAfterCorrect
- [x] sendMessage server 端：答對後使用 scriptIntroAfterCorrect 而非 scriptIntro

## 後台腳本查看功能（2026-05-14）
- [x] 知識點卡片加入腳本狀態 badge（已生成/生成中/未生成）
- [x] 點擊「腳本已生成 ▼」可展開查看四段腳本內容（開場白/答對後過渡語/答對鼓勵/答錯提示）
- [x] 更新預生成 Dialog 說明文字，反映新的四段腳本格式

## 腳本編輯與篩選功能（2026-05-14）
- [x] 後端：確認 updateLessonScript API 存在（支援更新四段腳本欄位）
- [x] 前端：加入「編輯腳本」按鈕，彈出 Dialog 含四段腳本 textarea
- [x] 前端：加入「篩選未生成腳本」切換按鈕

## 考古題專區功能（2026-05-20）
- [x] DB Schema：新增 exam_sets、exam_questions、exam_sub_questions、exam_wrong_book、exam_notes 五張表
- [x] 後端 API：examSetAdminRouter + examSetStudentRouter（PDF 解析、題目 CRUD、作答、錯題本、筆記）
- [x] 後台 UI：AdminSmartBooks 加入「考古題」按鈕，新增 AdminSmartBookExamSets 頁面（PDF 上傳解析、題目列表編輯）
- [x] 學生端 UI：SmartBooks 書本頁加入「考古題」tab（精選筆答後方），含練習、AI 分析反饋
- [x] 錯題本 UI：錯題列表、筆記編輯（內嵌在考古題 tab 中）

## 🆕 新功能需求（2026-05-21）

- [x] 圖片上傳功能：聊天輸入列加入拍照/上傳/貼圖按鈕，最多兩張，含 ImageEditorModal（裁切+旋轉）
- [x] 後台類科書本多選：AdminTutorSubjects 書本選擇改為 checkbox 多選 UI（addBooks API 已完成）
- [x] 對話記憶：ask API 加入歷史訊息傳給 LLM，TutorChat 前端傳遞對話歷史

## 🗺️ 關鍵架構知識（必讀，避免重複犯錯）

### 函授課程（VideoCourse）資料庫關聯鏈

**URL 參數 `subjectId`** 對應的是 `tutor_subjects.id`（科目 ID），**不是** `video_courses.id`。

正確的關聯鏈：
```
tutor_subjects.id (subjectId, e.g. 30001)
  → tutor_subject_video_courses.subject_id = 30001
  → tutor_subject_video_courses.video_course_id = 30001 (video_courses.id)
  → video_units.course_id = 30001
  → saved_qa.unit_id = video_units.id
```

**注意**：`video_courses.subject_id` 欄位**全部是 NULL**，不能用來做 JOIN！
必須透過 `tutor_subject_video_courses` 中間表來關聯 `tutor_subjects` 和 `video_courses`。

### 函授收藏（saved_qa）查詢方式

正確查詢方式（已修正於 `videoCourseRouter.ts` 的 `listSavedQA`）：
```sql
SELECT saved_qa.*
FROM saved_qa
JOIN video_units ON saved_qa.unit_id = video_units.id
JOIN video_courses ON video_units.course_id = video_courses.id
JOIN tutor_subject_video_courses ON video_courses.id = tutor_subject_video_courses.video_course_id
WHERE tutor_subject_video_courses.subject_id = :subjectId
  AND saved_qa.user_id = :userId
```

### 截圖收藏（saved_qa.screenshot_url）

- 截圖必須在**後端 `saveQA` procedure** 中上傳到 S3，不能存 base64 dataUrl
- base64 dataUrl 雖然 `mediumtext` 能存，但 `window.open` 無法正確顯示
- 已修正：後端 saveQA 偵測到 `data:image/` 前綴時自動上傳到 S3

### 智能書本 vs 智能課堂（AI 助教）

- **舊智能書本**（`/admin/smart-book-unit-qa`）：預先生成的「引導式知識點」，存在資料庫，有選擇題、暗示、備課腳本
- **新智能課堂 AI 助教**（`/admin/ai-classroom`）：真實讀取書本內容，動態生成知識點給學生
- 兩套系統獨立，不要混淆

### 建議問題快取（book_suggestion_cache）

- 過濾邏輯在 `tutorRouter.ts` 的 `cleanQ` 函數
- 必須過濾：大綱標題格式（「一、」「二、」等）、結尾冒號、括號殘缺
- 已加入後台管理頁面：`/admin/suggestion-questions`

## 🆕 智能解題功能（2026-05-27）

### Phase 1：資料庫 schema + 後端 API
- [ ] 新增 examPdfSessions 表（考試場次：id, examPdfId, title, examType, startPage, endPage, sortOrder）
- [ ] 新增 examSolveRecords 表（解題記錄：id, userId, questionId, userAnswer, isCorrect, aiGrading, createdAt）
- [ ] 後端 API：getExamSessions（取得某本書的考試場次列表）
- [ ] 後端 API：getSessionQuestions（取得某場次的題目，選擇題/簡答題分開）
- [ ] 後端 API：submitAnswer（提交答案，選擇題自動批改，簡答題呼叫 AI 比對）
- [ ] 後端 API：aiGradeEssay（AI 批改簡答題，對照標準答案做差異比較）
- [ ] 後端 API：getExamSolveHistory（取得解題歷史記錄）
- [ ] 執行 pnpm db:push

### Phase 2：智能解題主頁面（解題模式）
- [ ] 新建 SmartSolve.tsx 頁面（/smart-solve/:bookId）
- [ ] 左側 PDF 預覽（預設收起，可展開，自動跳頁到對應題目）
- [ ] 右側上方：下拉選單選擇考試場次
- [ ] 右側下方：逐題作答介面
  - [ ] 選擇題：A/B/C/D 選項，答完顯示答案 + 解析
  - [ ] 簡答題：文字輸入框，提交後 AI 批改並顯示差異比較
  - [ ] 每題下方可直接問 AI
  - [ ] 加入智能筆記按鈕（資料夾：智能解題）
  - [ ] 上一題/下一題導航
- [ ] 在智能專區加入「智能解題」入口卡片

### Phase 3：模擬考模式 + 錯題本 + 智能筆記
- [ ] 模擬考設定頁面（考試範圍：單一場次/全系列隨機、題數、每題思考時間）
- [ ] 模擬考作答頁面（與智能練題相同介面）
- [ ] 模擬考結果頁（正確率、錯題列表、解析）
- [ ] 錯題本整合（答錯的題目加入錯題本）
- [ ] 智能筆記新增「智能解題」資料夾

### Phase 4：路由整合與收尾
- [ ] 在 App.tsx 加入 /smart-solve 路由
- [ ] 在智能專區（TutorHome）加入「智能解題」入口
- [ ] 管理後台：考試場次管理（可手動新增/編輯場次標題）
- [ ] 儲存 checkpoint

## 🆕 智能解題功能詳細規格（2026-05-27 確認）

### 導覽層級
- 書本詳情頁 → 新增「智能解題」Tab（放在「智能練題」後面）
- Tab 內：列出關聯的解題書（可多本，如 114年/113年解題全攻略）
- 點進解題書 → 場次列表（初等考試、高考二級等）
- 點進場次 → 解題模式（左 PDF 預設收起 + 右逐題作答）

### 解題書 schema 補充
- [ ] smartSolveBooks 表：解題書（bookId=關聯教科書, pdfUrl, title, year 等）
- [ ] smartSolveSessions 關聯到 smartSolveBooks（而非直接關聯 smartBooks）
- [ ] 更新 schema 並執行 db:push

### 管理後台
- [ ] 新增「解題書管理」頁面（/admin/smart-solve-books）
- [ ] 上傳解題書 PDF + 選擇關聯教科書
- [ ] AI 自動偵測場次（從目錄/標題識別考試場次）
- [ ] 管理員確認/編輯場次列表
- [ ] AI 拆解每個場次的題目（選擇題 + 簡答題）
- [ ] 快速模式：一鍵批次直接拆解，跳過預覽直接存入資料庫
- [ ] 題目審核頁面

### 學生端
- [ ] 書本詳情頁新增「智能解題」Tab（智能練題後面）
- [ ] Tab 內顯示關聯解題書列表
- [ ] 解題模式：左 PDF（預設收起）+ 右側場次選擇 + 逐題作答
- [ ] 選擇題：答完顯示答案 + 解析
- [ ] 簡答題：輸入答案 → AI 對照標準答案批改 + 差異比較
- [ ] 每題下方可問 AI
- [ ] 加入智能筆記（資料夾：智能解題）
- [ ] 模擬考模式：選場次/全系列隨機、設定題數和時間
- [ ] 錯題本整合

## 🆕 螢光筆功能（2026-05-28）

- [x] 智能筆記螢光筆：書本閱讀頁加入螢光筆工具列（Apple Pencil 標記、5色選擇、清除功能）
- [x] 螢光筆 canvas overlay：PdfViewer.tsx 加入透明 canvas，支援 Apple Pencil（pointerType=pen）繪製，棕櫚拒絕
- [x] 螢光筆資料庫：建立 pdf_highlights 表，儲存用戶/書本/頁碼/顏色/路徑
- [x] 螢光筆後端 API：pdfHighlights router（getHighlights/saveHighlights/clearHighlights）
- [x] 螢光筆持久化：標記自動儲存到資料庫，重新開啟書本時自動載入
- [x] 繪圖板升級：修復線條平滑（Catmull-Rom 插值）
- [x] 繪圖板升級：可調大小橡皮擦（移動時顯示圓圈游標）
- [x] 繪圖板升級：形狀工具（直線、矩形、圓形、橢圓）
- [x] 繪圖板升級：箭頭工具（單箭頭、雙箭頭）
- [x] 繪圖板升級：數學符號面板（∫ ∂ ∑ ∞ √ π ± × ÷ ≤ ≥ ≠ ∈ ∀ ∃ 等）
- [x] 繪圖板升級：文字工具（可輸入、拖曳移動）
- [x] 繪圖板升級：匯入圖片（從相簿/檔案選圖，貼到畫布可拖曳移動）
- [x] 智能筆記：加入「開啟繪圖板」按鈕，繪圖結果自動加入筆記圖片

## 🐛 Bug 修正（2026-05-30）

- [x] TutorChat 章節數量問題：問「共有幾個章節」時 AI 不回答 → 修正 tutorChatStream.ts：加入 isBookMetaQuestion 判斷，書本基本資訊類問題直接使用注入的 bookBasicInfoLines 回答，不觸發「未找到相關資料」免責聲明

## 🐛 Bug 修正 + 功能調整（2026-05-31）

- [x] Home.tsx 確認對話框：優先顯示後台設定的助教名稱（personaSettings.title），不再寫死「親切學長」
- [x] Home.tsx 確認對話框：移除 isLocalModel 判斷，固定顯示「開啟新對話將扣除 1 點」
- [x] 智能課堂（TutorChat）：移除頂部工具列的「螢光筆」按鈕
- [x] 智能手稿（TutorChat）：手寫筆記按鈕改為直接開啟空白畫板（不再強制截圖）
- [x] DrawingCanvas：新增「載入本頁書本」按鈕（onLoadBackground prop），讓用戶可在畫板內重新截取 PDF 背景
- [x] DrawingCanvas：允許無背景圖（pdfDrawingBg 為 null）時也能開啟畫板
- [x] DrawingCanvas：「加頁」按鈕已有空白頁功能（不帶 PDF 背景）
- [x] tutorChatStream.ts：章節數量問題修正（isBookMetaQuestion 判斷）
- [x] tutorChatStream.ts：書本章節顯示格式修正（有序編號格式）
- [x] tutorChatStream.ts：關鍵字搜尋優先使用 MD 快取
- [x] smartBookRouter.ts：readingPage 時優先使用 MD 快取（±3頁）

## 🐛 Bug 修正 + 功能（2026-05-31 智能解題）

- [x] SmartSolveTab：參考答案改用 dangerouslySetInnerHTML 渲染 HTML，加 prose 樣式讓表格/段落格式正確
- [x] schema.ts：smartSolveQuestions 新增 ai_explanation 欄位（已執行 ALTER TABLE）
- [x] smartSolveRouter.ts：solveQuestion 加入 questionId 參數，先查快取再生成，並存入資料庫
- [x] smartSolveRouter.ts：新增 preGenerateExplanations API（批次預生成詳解，僅管理員）
- [x] SmartSolveTab.tsx：呼叫 solveQuestion 時傳入 questionId
- [x] AdminSmartSolve.tsx：場次題目操作區加入「預生成詳解」按鈕（綠色）

## 2026-05-31 手寫筆記改善

- [ ] 點擊「手寫筆記」按鈕時，直接觸發高解析截圖（含螢光筆 overlay 合成）並開啟畫板
- [ ] 新增「空白筆記」按鈕（在畫板工具列），點擊後可選底圖樣式（純白/橫線/方格/點陣）
- [ ] DrawingCanvas 新增 backgroundTemplate prop，用於空白筆記底圖
- [ ] 新增頁面時，若有 PDF 背景則複製同一背景到新頁（而非空白）
- [ ] 提升截圖解析度：合成 PDF canvas + 螢光筆 overlay canvas 再輸出

## 🐛 智能解題庫問題修復（2026-06-03）

### 問題一：申論題被拆解成選擇題 + 修改題型後解析消失
- [x] 分析 AI 拆題 prompt，確認申論題識別邏輯
- [x] 修改 prompt：明確指示題型判斷規則，題型提示為「全部為申論題」時強制識別為 essay
- [x] 修復題型修改後解析消失的問題：切換到申論題時自動將 explanation 複製到 modelAnswer
- [x] 前端：題型切換按鈕修改後保留已有的解析內容

### 問題二：解題書資訊（標題、年份、作者）需可編輯
- [x] 後端：新增 smartSolveBooks.author 欄位（已執行 ALTER TABLE）
- [x] 確認 smartSolveBooks schema 新增 author 欄位
- [x] 後端：updateBook API 支援修改 title, year, author
- [x] 前端：AdminSmartSolve 解題書列表加入「資訊」按鈕，詳情頁加入鱋筆圖示按鈕
- [x] 前端：彈出 Dialog 含標題、年份、作者欄位，可修改後儲存

## 📚 新增「部→主題→題型」書本結構層級（2026-06-03）

- [ ] 後端：新增 structureLevel=5（部→主題→題型），修改 parseTocSections 和 detectChapters 支援此格式
- [ ] 後端：previewOutline / uploadAndAutoProcess / uploadWithOutline API 的 structureLevel 支援 literal(5)
- [ ] 前端：上傳書本 Dialog 新增「部→主題→題型」選項按鈕
- [ ] 前端：大綱確認頁新增「部管理」區塊（類似篇管理），可手動新增/編輯「部」
- [ ] 前端：「部管理」支援貼圖辨識（與篇管理相同的 OCR 流程）

## 🆕 一條龍生成狀態確認對話框 + 書本閱讀頁按鈕升級（進行中）

### 一條龍生成狀態確認對話框
- [x] 後端：新增 getBookGenerationStatus API（查詢各章節知識點/選擇題完成狀況）
- [x] 後端：修改 batchAutoProcess 支援 mode（fill/force）和 stages（qa/quiz）參數
- [x] 前端：完成生成狀態確認對話框 JSX（顯示完成/未完成數量，勾選操作）
- [ ] 儲存 checkpoint

### 書本閱讀頁快速按鈕升級
- [x] 後端：新增 getChapterQuizzes API（查詢本章考題）
- [x] 後端：新增 searchQuizByKeyword API（關鍵字搜尋考題）
- [x] 後端：新增 getChapterLessonPoints API（讀取預生成知識點）
- [x] 前端：「整理這頁重點」按鈕合並考點功能（同時顯示重點+考點，從預生成 lessonPoints 讀取）
- [x] 前端：「本章有考題？」按鈕從智能練題書本練習題庫搜尋本章考題
- [x] 前端：「關鍵字找考題」按鈕從智能練題書本練習題庫搜尋相關考題
- [ ] 儲存 checkpoint 並交付

## 🐛 書本設定對話框儲存問題修復（2026-06-04）

- [x] 快捷按鈕開關和關聯書本儲存後再次打開仍顯示舊設定的問題
- [x] 根本原因：list invalidate 後 books 列表更新，覆蓋了 onSaved 更新的 settingsBook
- [x] 解決方案：加入 optimistic update（onMutate），儲存時直接更新 tRPC cache 中的 books 列表
- [x] 同時修正 useState 和 useEffect 中的解析邏輯，支援陣列/物件和字串兩種格式
- [x] 加入 settingsBookId 追蹤，對話框開著時不從 books 覆蓋 settingsBook

- [x] 安全性強化：將 graduateExam.fetchPdfLinks、savePdfLinksCache、batchFetchAllSchools 從 publicProcedure 改為 adminProcedure（需要 admin 角色才能呼叫）
- [x] 前端 GraduateExamBrowser.tsx 加入 admin 角色保護：批次下載按鈕、自動爬取選項、savePdfLinksCache 呼叫均加入 isAdmin 檢查

- [x] 修復 AI 視覺辨識目錄在 production 環境失敗：改用 S3 兩段式上傳流程（uploadTempPdf + pdfUrl）

## 一鍵全書流程（提取→建庫→出題）

- [ ] 後端：新增 autoGenerateQuizFromMarkdown procedure（從 page_ai_response_cache 的 markdown 內容出題，不依賴知識點）
- [ ] 後端：新增 getQuizGenFromMarkdownProgress procedure（查詢出題進度）
- [ ] 前端：隱藏「④ 備課設計」按鈕
- [ ] 前端：新增「⚡ 一鍵全書流程」按鈕，點擊後開啟進度對話框
- [ ] 前端：進度對話框顯示三步驟（提取/建庫/出題）的即時進度，全部完成後顯示「完成！」
- [ ] 前端：三步驟依序自動執行（提取完→建庫→建庫完→出題），不需要手動觸發下一步

## 考古題跨書關聯功能

- [x] 資料庫：新增 exam_source_book_links 表（考古題書本 → 教科書 關聯）
- [x] 資料庫：新增 exam_source_question_excludes 表（關聯中排除的題目）
- [x] 後端：examSourceAdminRouter 加入 getBookLinks / setBookLinks / getQuestionExcludes / setQuestionExcludes
- [x] 後端：examSourceStudentRouter 加入 listLinkedBooks / listLinkedApproved
- [x] 後台 UI：AdminExamSourceManager 加入「關聯書本設定」Dialog（多選書本 + 排除題目）
- [x] 前台：TutorChat PracticeTab 加入「考古題練習」分頁（挑書 + 題目列表 + 作答）

## 富文本編輯器貼圖 OCR 辨識功能

- [x] 後端：新增 tRPC procedure `storage.ocrImage`，接收圖片 URL，用 Vision LLM 辨識文字
- [x] 前端：RichTextEditor 工具列加入「OCR 辨識」按鈕（ScanText 圖示）
- [x] 前端：OcrImageDialog 對話框，支持貼圖 / 上傳圖片，自動 OCR，可編輯後插入文字

## 🆕 後台題目管理篩選功能（2026-06-11）

- [x] 後端 listQuestions 加入年度（yearFilter）、考試分類（examNameFilter）、NULL sourceLabel（nullSourceLabel）篩選參數
- [x] 前端 AdminQuestionBankCenter 加入年度下拉、考試分類下拉、「⚠️ 未分類題目」篩選按鈕
- [x] 編輯題目 Dialog 加入 sourceLabel 欄位，可直接編輯來源標籤

## 🐛 修復考古題練習 NULL 五題問題（2026-06-11）

- [x] 修復 getLinkedSets：無 examName/sourceLabel 時排除 NULL sourceLabel 題目（避免顯示未分類題目）
- [x] 修復 getExamCategoriesBySet：totalCount 只計算有 sourceLabel 的題目，加入 nullCount 欄位
- [x] 前端 TutorChat 加入 nullCount 提示：有未分類題目時顯示警告訊息

## 🆕 智能題庫前台優化（2026-06-11）

- [x] 智能題庫後台：解題書設定加入「隱藏申論題」開關（hideEssayQuestions 欄位）
- [x] 智能題庫後台：AdminSmartSolve 書本詳情頁顯示 hideEssayQuestions 開關
- [x] 智能題庫前台：題庫集頁面根據 hideEssayQuestions 隱藏申論題數量、申論題 badge
- [x] 智能題庫前台：題庫集頁面根據 hideEssayQuestions 隱藏「只練申論題」按鈕
- [x] 智能題庫前台：選題方式改為下拉選單（全部練習 / 只練選擇題 / 只練申論題）

## ✅ 已完成（2026-06-21）：個人題庫功能

- [x] 資料庫新增 personal_questions 表（userId, title, questionsJson, questionCount, createdAt）
- [x] 後端 tRPC 新增 personalQuestions router（list、add、delete procedures）
- [x] 截圖問 AI 對話框加入「📝 生成測驗 Prompt」綠色按鈕（複製 JSON 格式 Prompt）
- [x] TutorChat 新增「我的題庫」Tab（排在智能考情後）
- [x] MyQuestionBankTab.tsx：空狀態說明建庫步驟、新增題庫表單（含建庫說明）
- [x] QuizPlayer 互動測驗介面（一題一題、選項隨機打亂、答後顯示解析、計分、錯題回顧）
- [x] 題庫列表：預覽展開、開始測驗、刪除功能

## 章節鎖定功能（2026-06-23）

- [x] 資料庫：smart_book_chapters 加入 access_type（free/points/paid）和 points_required 欄位
- [x] 資料庫：建立 user_chapter_unlocks 表（記錄學生已解鎖的章節）
- [x] 後端 API：updateChapter 支援 accessType/pointsRequired 更新
- [x] 後端 API：getChapters 回傳 accessType/pointsRequired 及學生解鎖狀態
- [x] 後端 API：unlockChapter mutation（扣點數並記錄解鎖）
- [x] 後台 UI：AdminSmartBooksChapterEditor 每章加入鎖定設定（免費/點數N點/付費）
- [x] 學生端 UI：ChaptersTab 鎖定章節顯示鎖頭圖示和所需點數
- [x] 學生端 UI：點擊鎖定章節時顯示解鎖對話框（確認扣點數）
- [x] 隱藏智能書本頁面工具列中的「查看筆記／貼圖筆記」按鈕（暫時不開放）
- [x] 修復智能手稿畫板按「關閉」後無法儲存到手稿筆記的問題


## 🔧 修復（2026-06-24）：智能手稿與 PDF 效能

- [x] 移除智能手稿燈箱頂部的橘色「編輯」按鈕
- [x] 修復智能手稿畫板按「關閉」後無法儲存的問題（改為彈出確認對話框）
- [x] 限制每頁最多只能新增一則手稿筆記（每則筆記仍可有最多 5 頁）
- [x] 修復手寫筆記覆蓋舊筆記的問題（ChaptersTab「手寫筆記」按鈕改為始終新增）
- [x] 隱藏智能書本工具列的「查看筆記／貼圖筆記」按鈕（暫不開放）
- [x] 實作 PDF 書本自動拆頁功能（新書上傳後自動拆頁存入 S3）
- [x] 切換 PdfViewer 為 splitPageMode（開啟時只下載當前頁，提升效能）
- [x] 已上傳書本可在管理後台手動觸發補跑拆頁

- [x] 移除 AdminSmartBooksChapterEditor 的「結束頁」欄位與所有相關顯示，只保留「起始頁」操作
- [x] 驗證章節編輯器移除結束頁後的新增、編輯與頁碼套用流程，並確認學生端翻頁鎖定仍只檢查頂層章節
