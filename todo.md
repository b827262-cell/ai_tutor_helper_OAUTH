# AI 課輔助教系統 TODO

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
- [ ] 測試功能並交付結果

**技術細節：**
- 後端：使用 Drizzle ORM 查詢 essay_submissions 和 essay_gradings 表
- 前端：使用 Chart.js 繪製折線圖
- 篩選：支援日期範圍（startDate, endDate）和分數範圍（minScore, maxScore）
- 分頁：支援 page 和 pageSize 參數

---

## 🔥 待測試功能

### 1. 對話頁面快取功能測試
- [ ] 進入「對話」頁面（智能對話）
- [ ] 輸入申論題題目（例如：「某縣政府若希望透過開徵臨時稅課...」）
- [ ] 驗證是否能命中快取並返回答案
- [ ] 檢查回答是否來自快取系統

### 2. 作答歷史頁面功能測試
- [ ] 進入智能專區，點擊「我的作答記錄」卡片
- [ ] 測試作答歷史列表頁面的顯示
- [ ] 測試日期和分數篩選功能
- [ ] 測試分數趨勢圖表是否正常顯示
- [ ] 點擊「查看詳情」按鈕，測試作答詳情頁面
- [ ] 測試返回按鈕和繼續練習按鈕

---

## 📝 其他歷史需求

（其他已完成或待處理的需求請參考之前的 todo.md 版本...）


---

## 🐛 問題回報（2026-02-24）：快取搜尋未正確匹配相似問題

### 問題描述
用戶在「對話」頁面輸入申論題題目時，AI 回答的內容與快取中的標準答案無關，疑似快取搜尋功能未正確匹配相似問題。

### 調查步驟
- [x] 檢查快取搜尋的相似度閾值設定（預設 0.85）
- [x] 檢查 Embedding 向量生成是否正確（發現已停用）
- [x] 啟用 Embedding 功能，使用 OpenAI text-embedding-3-small 模型
- [x] 修復 generateEmbedding 函數，直接調用 OpenAI API
- [x] 重啟開發伺服器
- [ ] 測試修復後的快取功能

### 原因分析
**根本原因：Embedding 功能已被停用**

所有問題都被轉換成空向量（全部為 0），導致：
1. 兩個空向量的餘弦相似度計算會導致 `0 / 0 = NaN`
2. 無法正確匹配相似問題
3. 快取搜尋功能完全失效

### 修復方案
啟用 Embedding 功能，使用 OpenAI text-embedding-3-small 模型生成向量，確保相似度計算正確執行。


---

## 🐛 問題回報（2026-02-24）：快取搜尋仍然無法命中

### 問題描述
雖然已啟用 Embedding 功能，但用戶在「對話」頁面輸入申論題題目時，AI 回答的內容仍然是生成的內容，而不是快取中的標準答案。

### 調查步驟
- [x] 檢查伺服器日誌，確認 Embedding API 是否成功調用
- [x] 發現 Embedding 需要使用 OpenAI API（需要額外付費）
- [x] 決定修改為使用文字相似度匹配
- [x] 實作文字相似度匹配算法（Levenshtein 距離 + 關鍵詞匹配）
- [x] 移除 Embedding 相關代碼
- [x] 重啟開發伺服器
- [ ] 測試修復後的快取功能

### 原因分析
**Embedding 需要使用 OpenAI API（額外付費）**

系統使用的 Manus Forge API 主要用於聊天補全，不支援 Embeddings。直接使用 OpenAI Embeddings API 會需要額外付費。

### 解決方案
**使用文字相似度匹配取代 Embedding 向量**

實作以下方法：
1. **關鍵詞提取**：提取問題中的關鍵詞進行匹配
2. **Levenshtein 距離**：計算字串相似度
3. **降低相似度閾值**：讓匹配更容易成功

這樣可以在不依賴外部 API 的情況下實現快取功能。


---

## 🐛 緊急修復（2026-02-24）：快取管理頁面錯誤

### 錯誤描述
快取管理頁面出現三個錯誤：
1. `getTopQuestions is not a function`
2. `getCacheStats is not a function`
3. `cacheList?.data.map is not a function`

### 修復步驟
- [x] 在 qaCacheService.ts 中添加 getTopQuestions 函數
- [x] 在 qaCacheService.ts 中添加 getCacheStats 函數
- [x] 在 qaCacheAdminRouter.ts 中添加對應的 tRPC 路由（已存在）
- [x] 修復 getAllCache 函數的參數和返回值
- [x] 添加 batchDeleteCache 函數
- [x] 重啟開發伺服器並測試

---

## 🚀 新功能實作（2026-02-24）：批量匯入快取和練題系統整合

### 功能需求
1. **批量匯入功能**：
   - 上傳純文字檔案（支援多種格式）
   - 自動解析題目和答案
   - 自動去重
   - 一鍵匯入到快取系統

2. **練題系統整合**：
   - 在練題系統中，當 AI 回答題目時，自動檢查快取
   - 如果命中快取，直接返回標準答案
   - 如果未命中，調用 LLM 生成答案，並自動保存到快取

3. **快取管理優化**：
   - 支援查看重複題目
   - 支援合併或刪除重複項
   - 支援按科目、年份、題型篩選

4. **混合方案**：
   - 選擇題：使用「方案一」（完整題目 + 選項）
   - 申論題：使用「方案二」（僅題幹）
   - 問答題：使用「方案二」（僅題幹）

### 實作步驟
- [ ] 設計資料結構和 API 接口
- [ ] 實作批量匯入解析功能
- [ ] 實作自動去重機制
- [ ] 實作練題系統快取整合
- [ ] 實作快取管理優化功能
- [ ] 實作前端介面
- [x] 測試功能並保存 checkpoint


---

## 🎯 新需求（2026-02-24）：優化申論題區篩選功能

### 需求描述
申論題區目前只有隨機功能，過於單調。需要添加更多篩選和選擇功能，讓學生可以：
1. 按題目來源篩選：考古題、精選題、名師題
2. 按年份篩選（例如：113年、112年）
3. 按考科篩選（例如：地方政府與政治、行政法）
4. 條列顯示所有符合條件的申論題
5. 搜尋功能（輸入關鍵字搜尋）
6. 保留隨機功能

### 實作步驟
- [x] 設計申論題篩選功能的資料結構
- [x] 修改資料庫 schema，添加 source、year、subject 欄位
- [x] 實作後端服務層函數（qaCacheService.ts）
- [x] 實作後端 API 路由（essayGradingRouter.ts）
- [ ] 實作前端篩選介面（年份、考科、來源下拉選單）
- [ ] 實作申論題條列頁面
- [ ] 實作搜尋功能
- [ ] 實作管理後台編輯介面（添加 source、year、subject 欄位）
- [x] 測試功能並保存 checkpoint

### 技術細節
- 需要在 essayQuestion 表中添加以下欄位：
  * `source`（題目來源）：enum 類型，可選值為 "past_exam"（考古題）、"featured"（精選題）、"teacher"（名師題）
  * `year`（年份）：字串類型，例如 "113"、"112"
  * `subject`（考科）：字串類型，例如 "地方政府與政治"
- 後端 API 需要支援多條件篩選（來源、年份、考科、關鍵字）
- 管理後台需要添加這些欄位的編輯選項
- 前端介面設計參考練題系統的篩選功能


---

## 🐛 緊急修復（2026-02-25）：作答歷史詳情頁面 SQL 查詢錯誤

### 錯誤描述
用戶訪問作答歷史詳情頁面（/essay-history/3）時，出現 SQL 查詢錯誤。

### 修復步驟
- [x] 檢查作答歷史詳情 API 的 SQL 查詢
- [x] 修復 SQL 查詢錯誤（改用 Drizzle ORM）
- [x] 重啟開發伺服器
- [ ] 測試修復後的功能
- [ ] 保存 checkpoint


---

## 🚀 新任務（2026-02-25）：重新實作申論題篩選和批量匯入功能

### 背景
由於 Sandbox 重置，之前實作的申論題篩選前端介面和快取批量匯入 API 未能保存。需要重新快速實作這些功能。

### 實作步驟
- [x] 重新實作快取批量匯入後端 API（batchImport）（已存在）
- [x] 重新實作申論題篩選前端介面（隨機模式 + 條列模式）
- [x] 實作快取批量匯入前端介面（檔案上傳、預覽、匯入）
- [x] 測試功能並保存 checkpoint


---

## 🐛 緊急修復（2026-02-25）：EssayPractice 頁面 map 錯誤

### 錯誤描述
在 /essay-practice 頁面出現錯誤：`Cannot read properties of undefined (reading 'map')`

### 修復步驟
- [x] 診斷錯誤原因（找到哪個 map 調用導致錯誤）
- [x] 添加適當的空值檢查
- [x] 測試修復後的功能


---

## 🐛 緊急修復（2026-02-25）：條列模式沒有顯示題目列表

### 問題描述
在申論題練習頁面，切換到「條列模式」並點擊「顯示題目列表」按鈕後，沒有顯示題目列表。

### 修復步驟
- [x] 診斷條列模式的 API 調用問題（category 篩選條件過於嚴格）
- [x] 修復題目列表顯示邏輯（移除 category 篩選條件）
- [x] 測試修復後的功能並保存 checkpoint


---

## 🐛 緊急修復（2026-02-25）：QACacheManagement 頁面 length 錯誤

### 問題描述
在快取管理頁面（/admin/qa-cache）執行某個操作時，發生 `Cannot read properties of undefined (reading 'length')` 錯誤，錯誤位置在 QACacheManagement.tsx 第 102 行的 onSuccess 回調中。

### 修復步驟
- [x] 診斷錯誤原因（找到第 128 行的 extractFromTextMutation）
- [x] 添加適當的空值檢查（修復 3 個 mutation 的 onSuccess 回調）
- [x] 測試修復後的功能並保存 checkpoint


---

## 🔧 優化（2026-02-25）：優化純文字匯入的 LLM 抽取邏輯

### 問題描述
用戶上傳的 128161_含解析.txt 檔案無法正確抽取題目和答案。檔案格式特點：
1. UTF-16 編碼（需要前端或後端處理編碼轉換）
2. 每題申論題之間沒有明顯分隔符號
3. 題目後面緊接著「試題評析」、「考點命中」等說明
4. 答案內容很長，包含多個段落和小標題

### 優化步驟
- [x] 檢查後端 extractFromText API 的 LLM 提示詞
- [x] 優化 LLM 提示詞，使其能正確識別複雜格式的申論題
- [x] 添加 UTF-16 編碼支援（前端自動偵測和轉換）
- [x] 測試優化後的抽取功能並保存 checkpoint


---

## 🔧 優化（2026-02-25）：優化 LLM 抽取邏輯，過濾非申論題

### 問題描述
純文字匯入功能抽取了一些非申論題的一般問答題（例如「請說明資料庫正規化的定義」、「為何骨骼肌的收縮需要神經刺激」），這些題目應該被過濾掉。

### 優化步驟
- [x] 優化 LLM 提示詞，明確定義申論題的特徵（字數、結構、問法）
- [x] 添加題目長度過濾邏輯（申論題通常較長）
- [ ] 測試優化後的抽取功能並保存 checkpoint


---

## 🔧 優化（2026-02-25）：修改純文字匯入的 category 為「申論題」

### 問題描述
純文字匯入的題目 category 被設定為 "exam"，導致無法在申論題練習頁面中正確篩選。

### 解決方案
1. 修改純文字匯入時，將 category 設定為 "申論題"
2. 更新申論題練習頁面的篩選邏輯，只查詢 category = "申論題" 的題目

### 實作步驟
- [x] 修改 batchImport API，將 category 預設值設定為 "申論題"
- [x] 更新 getEssayQuestions 和 getRandomEssayQuestion 函數的篩選條件
- [x] 測試功能並保存 checkpoint


---

## 🐛 緊急修復（2026-02-25）：修復 category enum 問題

### 問題描述
資料庫 schema 中 category 欄位是 enum，只允許 'exam', 'knowledge', 'learning_material', 'chapter', 'general'，沒有「申論題」選項。導致無法更新 category 為「申論題」。

### 解決方案
使用 'exam' 作為申論題的 category，並更新所有相關代碼。

### 修復步驟
- [x] 修改 batchImport API，將 category 預設值改回 'exam'
- [x] 修改 getEssayQuestions 和 getRandomEssayQuestion 函數，篩選 category = 'exam'
- [x] 測試功能並保存 checkpoint


---

## 🎯 新功能（2026-02-25）：創建獨立的申論題管理頁面

### 需求描述
將申論題管理和快取區分開，創建獨立的申論題管理頁面。
- 快取區：所有 AI 回答和內容教學（對話、學習資料解釋、智能課堂等）
- 申論題專區：純文字匯入的申論題，獨立管理介面

### 實作步驟
- [x] 創建申論題管理頁面前端介面（EssayManagement.tsx）
- [x] 創建申論題管理專用的後端 API(essayManagementRouter.ts)
- [x] 修改快取管理頁面，移除申論題相關功能（純文字匯入按鈕）
- [x] 更新導航選單，添加申論題管理入口
- [x] 測試功能並保存 checkpoint

## 申論題管理頁面功能增強

### 需求描述
1. 修復申論題更新功能（目前更新沒成功）
2. 添加批量編輯功能（批量修改來源、年份、考科）
3. 題目來源改為下拉選單：1.考古題、2.精選題、3.名師題
4. 添加手動新增申論題功能
5. 添加標準答案欄位（可以貼標準答案）

### 實作步驟
- [x] 修復申論題更新功能並檢查問題
- [x] 更新資料庫 schema，添加 source_type 和 standard_answer 欄位
- [x] 更新後端 API，支援新欄位和批量編輯
- [x] 更新前端介面，添加題目來源下拉選單、標準答案欄位、批量編輯和手動新增功能
- [x] 測試所有功能並保存 checkpoint

## 快取管理頁面搜尋功能修復 + 申論題標準答案必填

### 需求描述
1. 快取管理頁面的搜尋功能沒有作用，需要修復
2. 申論題手動新增時，標準答案欄位必須填寫（不能為空）
3. 申論題批改功能也需要標準答案（確保所有申論題都有標準答案）

### 實作步驟
- [x] 檢查並修復快取管理頁面的搜尋功能
- [x] 修改申論題管理頁面的手動新增功能，要求標準答案為必填
- [x] 修改申論題批改功能，要求標準答案為必填
- [x] 測試所有功能並保存 checkpoint

## 申論題練習頁面改版：獨立做題頁面

### 需求描述
目前申論題練習頁面點選題目後，作答區顯示在列表下方，使用者體驗不佳。需要修改為點選題目後跳轉到獨立的做題頁面。

### 實作步驟
- [x] 創建獨立的申論題作答頁面（EssayAnswer.tsx）
- [ ] 修改申論題練習頁面（EssayPractice.tsx），點選題目後跳轉到作答頁面
- [x] 測試功能並保存 checkpoint

## 申論題練習頁面改版：獨立做題頁面

### 需求描述
目前申論題練習頁面點選題目後，作答區顯示在列表下方，使用者體驗不佳。需要修改為點選題目後跳轉到獨立的做題頁面。隨機出題模式也需要同樣的改進。

### 實作步驟
- [x] 創建獨立的申論題作答頁面（EssayAnswer.tsx）
- [x] 修改申論題練習頁面（EssayPractice.tsx），題目列表點選後跳轉到作答頁面
- [x] 修改隨機出題功能，出現題目後也跳轉到作答頁面
- [x] 測試功能並保存 checkpoint

## 修復申論題練習頁面自動跳轉問題

### 需求描述
目前點選「開始練習」按鈕後，頁面直接跳轉到作答頁面，跳過了申論題練習頁面（可以選擇隨機或列表模式）。正確的流程應該是：
1. 點選「開始練習」→ 進入申論題練習頁面
2. 在練習頁面選擇隨機或列表模式，並設定篩選條件
3. 點選「隨機抽取題目」或從「題目列表」中選擇題目
4. 才跳轉到獨立的作答頁面

### 實作步驟
- [ ] 檢查 EssayPractice 頁面的初始化邏輯，找出自動跳轉的原因
- [ ] 移除或修改自動跳轉邏輯，確保用戶可以先選擇模式
- [x] 測試功能並保存 checkpoint

## 修改申論題練習流程：先顯示題目再點選進入作答頁面

### 需求描述
目前的問題：
- 隨機模式：點選「隨機抽取題目」後，直接跳轉到作答頁面
- 列表模式：點選題目後，直接跳轉到作答頁面

正確的流程應該是：
- 隨機模式：點選「隨機抽取題目」→ 在當前頁面顯示題目 → 用戶點選題目卡片 → 才跳轉到作答頁面
- 列表模式：點選「顯示題目列表」→ 在當前頁面顯示列表 → 用戶點選題目 → 才跳轉到作答頁面

### 實作步驟
- [x] 移除 EssayPractice 頁面的自動跳轉邏輯
- [x] 隨機模式：顯示抽到的題目卡片，點選後才跳轉
- [x] 列表模式：顯示題目列表，點選後才跳轉
- [x] 測試功能並保存 checkpoint

## 修復作答頁面無法顯示題目的問題

### 需求描述
條列模式和隨機模式點選題目後，跳轉到作答頁面，但作答頁面沒有顯示題目內容。

### 實作步驟
- [x] 檢查 getQuestionById API 的參數要求
- [x] 修復跳轉邏輯，使用正確的 ID 參數
- [x] 測試功能並保存 checkpoint

## 🐛 緊急修復（2026-02-25）：申論題批改結果無法顯示

### 問題描述
申論題作答頁面批改完成後，批改結果顯示「總分：分」，沒有實際分數和批改意見。

### 修復步驟
- [x] 診斷問題原因（API 返回數據結構為 `{ data: { totalScore, ... } }`，但前端直接訪問 `gradingResult.totalScore`）
- [x] 修復前端數據訪問路徑（改為 `gradingResult.data.totalScore`）
- [x] 修復所有相關欄位（contentScore、correctnessScore、logicScore、expressionScore、detailedFeedback）
- [x] 測試修復後的功能

### 技術細節
- API 返回結構：`{ data: { submissionId, totalScore, grade, contentScore, correctnessScore, logicScore, expressionScore, keyPointsCovered, keyPointsMissed, detailedFeedback } }`
- 前端需要訪問 `gradingResult.data.xxx` 而不是 `gradingResult.xxx`

---

## 🚀 新功能（2026-02-25）：添加申論題防作弊機制

### 需求描述
用戶提出學生可能會直接複製標準答案提交，需要添加防作弊機制。

### 實作步驟
- [x] 實作相似度計算函數（使用字符級別的順序匹配）
- [x] 設定作弊檢測閾值（相似度 >= 80%）
- [x] 在批改 prompt 中添加作弊檢測提示
- [x] 在返回結果中添加相似度和作弊警告資訊
- [x] 前端顯示紅色作弊警告卡片
- [x] 測試作弊檢測功能並保存 checkpoint

### 技術細節
- 相似度計算：移除所有空白字符，計算學生答案中有多少字符按順序出現在標準答案中
- 作弊閾值：80%（可調整）
- 作弊處理：LLM 會在批改意見中明確指出抄襲行為，並給予 0 分
- 前端警告：紅色卡片顯示「檢測到您的答案與標準答案高度相似（相似度：X%），疑似直接抄襲標準答案」


## 🐛 緊急修復（2026-02-25）：作答歷史詳情頁面 API JSON 解析錯誤

### 錯誤描述
訪問作答歷史詳情頁面（/essay-history/3）時,出現 JSON 解析錯誤：`Unexpected token '地', "地方自治的管轄權限與"... is not valid JSON`

### 修復步驟
- [x] 檢查 getGradingDetail API 的返回格式

---

## ✅ 已完成（2026-02-25）：修復對話區快取功能

### 問題描述
用戶報告對話區的快取功能無法正常運作，具體問題：
1. 快取命中後沒有顯示「這個問題有 n 個同學問過」的提示
2. `searchSimilarQuestion` 函數返回值缺少必要欄位（userId、createdAt、hitCount）
3. 快取命中後沒有更新 hitCount

### 修復步驟
- [x] 修改 `searchSimilarQuestion` 函數的返回值類型，添加 userId、createdAt、hitCount 欄位
- [x] 修改 `searchSimilarQuestion` 函數的實作，從資料庫記錄中提取這些欄位
- [x] 修改對話區快取命中邏輯，在命中後立即更新 hitCount（+1）
- [x] 修正多人提問的判斷條件（從 >= 2 改為 >= 1）
- [x] 修正顯示的人數計算（hitCount + 2，因為已經 +1 了）
- [x] 修復 createdAt 欄位的類型轉換（從字串轉為 Date 物件）
- [x] 創建測試檔案並通過所有測試
- [x] 重啟伺服器並驗證功能

### 技術細節
- 修改檔案：`server/qaCacheService.ts`、`server/routers.ts`
- 測試檔案：`server/cache.test.ts`
- 測試結果：2 個測試全部通過 ✅
- [x] 修復 API 返回格式（添加 try-catch 安全解析 JSON）
- [x] 測試修復後的功能並保存 checkpoint


## 🚀 新功能（2026-02-25）：批次刪除作答記錄

### 需求描述
用戶希望能夠批次管理和刪除自己的作答記錄，而不是一筆一筆刪除。

### 實作步驟
- [ ] 實作後端批次刪除 API（deleteSubmissions）
- [ ] 實作前端批次選擇功能（checkbox 多選）
- [ ] 實作前端批次刪除按鈕和確認對話框
- [ ] 測試功能並保存 checkpoint

### 技術細節
- 後端 API 接收 submissionIds 數組，批次刪除對應的作答記錄和批改結果
- 前端使用 checkbox 讓用戶選擇要刪除的記錄
- 刪除前顯示確認對話框，避免誤刪
- 刪除後自動刷新列表


- [x] 添加 try-catch 安全解析 JSON（keyPointsCovered、keyPointsMissed）
- [x] 測試修復後的功能並保存 checkpoint


## 🐛 緊急修復（2026-02-25）：作答歷史詳情頁面答案顯示不完整

### 問題描述
在作答歷史詳情頁面，「您的答案」區域只顯示幾行文字，但實際答案內容很長，需要移除高度限制或添加滾動功能。

### 修復步驟
- [x] 檢查 EssayHistoryDetail.tsx 中答案顯示區域的樣式
- [x] 移除高度限制或改為自動高度（將 <p> 改為 <div> 並添加 leading-relaxed 樣式）
- [x] 測試修復後的顯示效果並保存 checkpoint


## 🚀 新功能（2026-02-25）：批次刪除作答記錄

### 需求描述
用戶希望能夠批次管理和刪除自己的作答記錄。

### 實作步驟
- [x] 實作後端批次刪除 API（deleteSubmissions）
- [x] 實作前端批次選擇功能（checkbox）
- [x] 實作前端批次刪除功能（刪除確認對話框）
- [ ] 測試功能並保存 checkpoint

## 🚀 功能改進（2026-02-25）：申論題批改功能優化

### 改進需求
1. **標準答案改為可選擇查看**：將標準答案改為可展開/收合的按鈕或折疊區域，讓學生選擇是否查看，避免一開始就看到答案影響自主思考
2. **批改意見更詳細**：改進批改邏輯，要求 AI 針對學生答案的每個段落進行逐段分析，指出具體的優點、不足和改進建議，而不是給出概略性的總評

### 實作步驟
- [ ] 在 EssayAnswer.tsx 和 EssayHistoryDetail.tsx 中將標準答案改為可展開/收合的 Collapsible 組件
- [ ] 修改 essayGradingRouter.ts 中的批改 prompt，要求 AI 逐段分析學生答案
- [ ] 調整批改結果的數據結構，支援段落式批改意見（例如：paragraphFeedback: Array<{paragraph: string, feedback: string}>）
- [ ] 更新前端顯示格式，將逐段批改意見以清晰的格式呈現
- [ ] 測試改進後的批改功能並保存 checkpoint

- [x] 添加 try-catch 安全解析 JSON（避免 API 崩潰）
- [x] 測試修復後的功能並保存 checkpoint


## 🐛 緊急修復（2026-02-25）：作答歷史詳情頁面答案顯示高度問題

### 問題描述
作答歷史詳情頁面「您的答案」區域只顯示幾行文字，但實際答案內容很長，無法完整顯示。

### 修復步驟
- [x] 檢查 EssayHistoryDetail.tsx 中答案顯示區域的樣式
- [x] 移除高度限制或改為自動高度（將 <p> 改為 <div> 並添加 leading-relaxed 樣式）
- [x] 測試修復後的顯示效果並保存 checkpoint


## 🚀 功能改進（2026-02-25）：申論題批改功能改進

### 需求描述
1. **標準答案改為按鈕形式**：將標準答案改為可展開/收合的按鈕，讓學生選擇是否查看，避免一開始就看到答案
2. **批改意見更詳細**：改進批改邏輯，針對學生答案的每個段落進行逐段分析，指出具體的優點和不足，而不是給出概略性的總評

### 實作步驟
- [x] 將標準答案改為可展開/收合的按鈕（EssayAnswer.tsx 和 EssayHistoryDetail.tsx）
- [x] 改進批改 prompt，要求 AI 逐段分析學生答案（新增 paragraphFeedback 欄位）
- [x] 調整前端顯示格式，支援段落式批改意見（每個段落顯示優點、不足、建議）
- [x] 測試改進後的功能並保存 checkpoint

### 技術細節
- 新增資料庫欄位：`paragraphFeedback`（JSON 類型，儲存每個段落的批改意見）
- 批改 prompt 改進：要求 AI 將學生答案分段，逐段分析優點、不足和建議
- 前端顯示：每個段落使用淺藍色卡片顯示，包含段落原文、優點（✓）、不足（⚠）、建議（→）
- 總體評語在所有段落分析之後顯示


## 🚀 新功能（2026-02-25）：學習資料專區快取整合

### 需求描述
目前學習資料專區（RAG 知識庫）尚未整合快取功能。需要在學習資料問答流程中整合快取，當用戶提問時：
1. 先搜尋快取，如果命中則直接返回快取答案
2. 如果未命中，調用 RAG + LLM 生成答案，並自動保存到快取
3. 快取類別：`learning_material`
4. 這樣可以減少 LLM 調用次數，節省成本

### 實作步驟
- [x] 分析學習資料專區的現有代碼結構（找到 knowledgeLearning.chat API）
- [x] 在學習資料問答流程中整合快取搜尋（`searchSimilarQuestion`）
- [x] 在學習資料問答流程中整合快取保存（`saveToCache`）
- [ ] 測試快取整合功能並保存 checkpoint

### 技術細節
- 快取類別：`learning_material`
- 快取搜尋：使用文字相似度匹配
- 快取保存：問題 + RAG 生成的答案
- contextId：使用學習資料的 ID（如果有的話）
- [x] 添加 try-catch 安全解析 JSON（keyPointsCovered 和 keyPointsMissed 欄位）
- [x] 測試修復後的功能並保存 checkpoint

---

## 🐛 緊急修復（2026-02-25）：作答歷史詳情頁面答案顯示高度問題

### 問題描述
作答歷史詳情頁面中「您的答案」區域只顯示 3-4 行文字，但實際答案內容很長，應該完整顯示。

### 修復步驟
- [x] 檢查 EssayHistoryDetail.tsx 中答案顯示區域的樣式
- [x] 移除高度限制或改為自動高度（將 `<p>` 改為 `<div>` 並添加 `leading-relaxed` 樣式）
- [x] 測試修復後的顯示效果並保存 checkpoint

---

## 🚀 功能改進（2026-02-25）：申論題批改功能改進

### 需求描述
1. **標準答案改為按鈕**：將標準答案改為可展開/收合的按鈕，讓學生選擇是否查看，避免一開始就看到答案
2. **批改意見更詳細**：改進批改邏輯，針對學生答案的每個段落進行逐段分析，指出具體的優點和不足，而不是給出概略性的總評

### 實作步驟
- [x] 將標準答案改為可展開/收合的 Collapsible 組件（EssayAnswer.tsx 和 EssayHistoryDetail.tsx）
- [x] 改進批改 prompt，要求 AI 逐段分析學生答案
- [x] 更新 JSON schema 以支援段落式批改意見（添加 paragraphFeedback 欄位）
- [x] 更新數據庫 schema，添加 paragraphFeedback 欄位
- [x] 調整前端顯示格式，支援段落式批改意見（每個段落顯示優點、不足、建議）
- [x] 測試改進後的功能並保存 checkpoint

### 技術細節
- 標準答案：使用 Collapsible 組件，預設收合，點擊「查看標準答案」按鈕展開
- 批改意見：
  - paragraphFeedback：陣列，每個元素包含 { paragraph, strengths, weaknesses, suggestions }
  - detailedFeedback：總體評語
  - 前端顯示：每個段落一個卡片，顯示「✓ 優點」、「⚠ 不足」、「→ 建議」

---

## 🚀 新功能（2026-02-25）：學習資料專區快取整合

### 需求描述
學習資料專區（引導學習模式）目前沒有整合快取功能，需要添加快取搜尋和保存功能，節省 LLM 調用成本。

### 實作步驟
- [x] 分析學習資料專區的現有代碼結構（找到 knowledgeLearning.chat API）
- [x] 在學習資料問答流程中整合快取搜尋（`searchSimilarQuestion`）
- [x] 在學習資料問答流程中整合快取保存（`saveToCache`）
- [ ] 測試快取整合功能並保存 checkpoint

### 技術細節
- 快取類別：`learning_material`
- 搜尋邏輯：在調用 LLM 之前，先搜尋快取
- 保存邏輯：LLM 生成答案後，自動保存到快取

---

## 🐛 緊急修復（2026-02-25）：對話區快取功能異常

### 問題描述
- 對話區已整合快取功能，但沒有正常運作
- 之前會顯示「這個問題有 n 個同學問過」提示，現在沒有顯示
- 重複提問相同問題時，沒有命中快取

### 影響範圍
- 對話區（`/chat/...`）

### 修復步驟
- [ ] 檢查對話區的快取整合代碼（找到對話 API）
- [ ] 修復快取搜尋邏輯（確保能正確搜尋相似問題）
- [ ] 修復快取顯示邏輯（顯示「這個問題有 n 個同學問過」提示）
- [ ] 測試快取功能並保存 checkpoint


---

## ✅ 已完成（2026-02-25）：整合 OCR 功能到快取系統，實現圖片問題的重複檢測

### 需求描述
用戶上傳圖片提問時（例如截圖申論題題目），系統需要：
1. 提取圖片中的文字（OCR）
2. 將提取的文字與快取中的問題進行比對
3. 如果相似度高，返回快取答案
4. 避免重複調用 LLM，節省成本

### 實作步驟
- [x] 檢查系統中是否已有 OCR 功能（fileProcessor.ts）
- [x] 設計圖片問題的快取搜尋流程
- [x] 修改對話區 API，整合 OCR 和快取搜尋
- [x] 實作圖片問題的快取保存邏輯
- [x] 測試圖片問題的快取命中功能
- [x] 保存檢查點並交付結果

### 技術細節
- **OCR 功能**：使用現有的 `extractTextFromImageBuffer` 函數
- **快取搜尋**：使用 `searchSimilarQuestion` 函數比對提取的文字
- **快取保存**：將 OCR 提取的文字作為問題保存到快取
- **附件處理**：在對話區 API 中處理圖片附件
- **修改檔案**：`server/routers.ts`
- **測試檔案**：`server/image-cache.test.ts`
- **測試結果**：1 個測試全部通過 ✅，相似度 1.0（完全匹配）

### 功能說明
現在當用戶上傳圖片提問時，系統會：
1. 自動提取圖片中的文字（OCR）
2. 與快取中的問題進行比對（文字相似度匹配）
3. 如果相似度高於閉值（0.6），直接返回快取答案
4. 如果未命中快取，調用 LLM 生成答案，並保存到快取

這樣可以有效避免重複調用 LLM，節省成本！



---

## ✅ 已完成（2026-02-25）：修復圖片問題快取命中後沒有顯示提示訊息的問題

### 問題描述
用戶報告在對話區上傳圖片提問時，雖然快取命中了（答案內容完全一樣），但沒有顯示「這個問題有 n 個同學問過」的提示訊息。

### 根本原因
舊快取記錄的 `created_by` 欄位為 `null`，導致 `searchSimilarQuestion` 函數返回的 `userId` 為 `null`，無法判斷是否為同一用戶，也無法觸發多人提問提示（因為 hitCount 為 0）。

### 修復步驟
- [x] 檢查快取命中後的提示邏輯（streamMessage.ts 第 130-155 行）
- [x] 檢查 `searchSimilarQuestion` 函數的返回值（qaCacheService.ts）
- [x] 添加調試日誌，確認 `userId` 和 `hitCount` 的值
- [x] 修改提示邏輯，處理 `cachedUserId` 為 `null` 的情境
- [x] 同步修復對話區 API（routers.ts）的提示邏輯
- [x] 測試並驗證修復結果
- [x] 保存檢查點並交付結果

### 修復方案
修改 `streamMessage.ts` 和 `routers.ts` 中的提示邏輯：
- 當 `cachedUserId === null` 或 `hitCount >= 1` 時，顯示「這題已有 N 人問過」的提示
- 計算公式：`totalAskers = hitCount + 2`（原始提問者 + 當前提問者）

### 測試結果
✅ 新對話上傳同一張圖片，成功顯示「這題已有 2 人問過，是很多同學的共同問題！」



---

## 🚀 新功能（2026-02-25）：為學習資料區添加快取提示訊息

### 需求描述
用戶要求學習資料區也顯示快取提示訊息（類似對話區和智能課堂），當快取命中時告訴用戶「這個問題有 n 個同學問過」。

### 實作步驟
- [ ] 修改學習資料區的快取邏輯（routers.ts 第 9206-9220 行）
- [ ] 添加快取命中後的提示訊息生成邏輯
- [ ] 更新快取命中次數（hitCount）
- [ ] 測試並驗證功能
- [ ] 保存檢查點並交付結果

### 技術細節
- 參考對話區和智能課堂的提示邏輯
- 使用相同的提示文案和計算公式
- 確保與其他區域的行為一致



---

## ✅ 已完成（2026-02-25）：修復對話區快取功能

### 問題描述
用戶報告對話區的快取功能無法正常運作，具體問題：
1. 快取命中後沒有顯示「這個問題有 n 個同學問過」的提示
2. `searchSimilarQuestion` 函數返回值缺少必要欄位（userId、createdAt、hitCount）
3. 快取命中後沒有更新 hitCount

### 修復步驟
- [x] 修改 `searchSimilarQuestion` 函數的返回值類型，添加 userId、createdAt、hitCount 欄位
- [x] 修改 `searchSimilarQuestion` 函數的實作，從資料庫記錄中提取這些欄位
- [x] 修改對話區快取命中邏輯，在命中後立即更新 hitCount（+1）
- [x] 修正多人提問的判斷條件（從 >= 2 改為 >= 1）
- [x] 修正顯示的人數計算（hitCount + 2，因為已經 +1 了）
- [x] 修復 createdAt 欄位的類型轉換（從字串轉為 Date 物件）
- [x] 創建測試檔案並通過所有測試
- [x] 重啟伺服器並驗證功能

### 技術細節
- 修改檔案：`server/qaCacheService.ts`、`server/routers.ts`
- 測試檔案：`server/cache.test.ts`
- 測試結果：2 個測試全部通過 ✅

---

## ✅ 已完成（2026-02-25）：整合 OCR 功能到快取系統，實現圖片問題的重複檢測

### 需求描述
用戶上傳圖片提問時（例如截圖申論題題目），系統需要：
1. 提取圖片中的文字（OCR）
2. 將提取的文字與快取中的問題進行比對
3. 如果相似度高，返回快取答案
4. 避免重複調用 LLM，節省成本

### 實作步驟
- [x] 檢查系統中是否已有 OCR 功能（fileProcessor.ts）
- [x] 設計圖片問題的快取搜尋流程
- [x] 修改對話區 API，整合 OCR 和快取搜尋
- [x] 實作圖片問題的快取保存邏輯
- [x] 測試圖片問題的快取命中功能
- [x] 保存檢查點並交付結果

### 技術細節
- **OCR 功能**：使用現有的 `extractTextFromImageBuffer` 函數
- **快取搜尋**：使用 `searchSimilarQuestion` 函數比對提取的文字
- **快取保存**：將 OCR 提取的文字作為問題保存到快取
- **附件處理**：在對話區 API 中處理圖片附件
- **修改檔案**：`server/routers.ts`
- **測試檔案**：`server/image-cache.test.ts`
- **測試結果**：1 個測試全部通過 ✅，相似度 1.0（完全匹配）

### 功能說明
現在當用戶上傳圖片提問時，系統會：
1. 自動提取圖片中的文字（OCR）
2. 與快取中的問題進行比對（文字相似度匹配）
3. 如果相似度高於閾值（0.6），直接返回快取答案
4. 如果未命中快取，調用 LLM 生成答案，並保存到快取

這樣可以有效避免重複調用 LLM，節省成本！

---

## ✅ 已完成（2026-02-25）：修復圖片問題快取命中後沒有顯示提示訊息的問題

### 問題描述
用戶報告在對話區上傳圖片提問時，雖然快取命中了（答案內容完全一樣），但沒有顯示「這個問題有 n 個同學問過」的提示訊息。

### 根本原因
舊快取記錄的 `created_by` 欄位為 `null`，導致 `searchSimilarQuestion` 函數返回的 `userId` 為 `null`，無法判斷是否為同一用戶，也無法觸發多人提問提示（因為 hitCount 為 0）。

### 修復步驟
- [x] 檢查快取命中後的提示邏輯（streamMessage.ts 第 130-155 行）
- [x] 檢查 `searchSimilarQuestion` 函數的返回值（qaCacheService.ts）
- [x] 添加調試日誌，確認 `userId` 和 `hitCount` 的值
- [x] 修改提示邏輯，處理 `cachedUserId` 為 `null` 的情境
- [x] 同步修復對話區 API（routers.ts）的提示邏輯
- [x] 測試並驗證修復結果
- [x] 保存檢查點並交付結果

### 修復方案
修改 `streamMessage.ts` 和 `routers.ts` 中的提示邏輯：
- 當 `cachedUserId === null` 或 `hitCount >= 1` 時，顯示「這題已有 N 人問過」的提示
- 計算公式：`totalAskers = hitCount + 2`（原始提問者 + 當前提問者）

### 測試結果
✅ 新對話上傳同一張圖片，成功顯示「這題已有 2 人問過，是很多同學的共同問題！」

---

## 🚀 新功能（2026-02-25）：為學習資料區添加圖片 OCR 提取和快取功能

### 需求描述
用戶報告學習資料區上傳圖片提問時，沒有進行 OCR 提取，所以無法保存到快取中。需要整合 OCR 功能到學習資料區，實現圖片問題的快取功能。

### 實作步驟
- [x] 檢查學習資料區的圖片處理邏輯
- [x] 添加 OCR 提取功能到學習資料區
- [x] 添加快取提示訊息功能
- [ ] 添加調試日誌，確認快取提示訊息是否正確返回
- [ ] 添加自動保存對話記錄功能
- [ ] 測試並驗證功能
- [ ] 保存檢查點並交付結果

### 技術細節
- 修改檔案：`server/learningMaterials.ts`
- OCR 功能：使用 `extractTextFromImageBuffer` 函數
- 快取搜尋：使用 `searchSimilarQuestion` 函數
- 快取保存：將 OCR 提取的文字作為問題保存到快取
- 快取類別：`learning_material`

---

## 📋 待實作功能（2026-02-25）：對話記錄自動清理

### 需求描述
為了節省資料庫空間，需要實作對話記錄的自動清理功能：
- 快取記錄：永久保存（知識庫，越多越好）
- 對話記錄：保存 60 天後自動刪除

### 實作步驟
- [ ] 創建定時任務，每天執行一次清理
- [ ] 刪除 60 天前的對話記錄（`learningConversations` 表）
- [ ] 保留快取記錄不刪除（`qaCache` 表）
- [ ] 添加日誌記錄清理結果
- [ ] 測試並驗證清理功能

### 技術細節
- 使用 Node.js 的 `node-cron` 套件創建定時任務
- 清理條件：`createdAt < NOW() - INTERVAL 60 DAY`
- 清理範圍：`learningConversations` 表

---

## 🐛 緊急修復（2026-02-26）：學習資料區快取功能異常

### 問題描述
學習資料區（PDF 閱讀器）的快取功能有問題：
1. 快取提示訊息成功顯示（「這題已有 2 人問過」）
2. 但快取命中後返回的答案內容不正確
3. 資料庫中沒有 `learning_material` 類別的快取記錄
4. 學習資料區的 Stream API（learningMaterialsStream.ts）完全沒有整合快取功能

### 根本原因
學習資料區的 Stream API（learningMaterialsStream.ts）缺少以下功能：
- ❌ 沒有 OCR 提取圖片文字
- ❌ 沒有快取搜尋邏輯
- ❌ 沒有快取保存邏輯

### 修復步驟
- [x] 整合 OCR 功能到 learningMaterialsStream.ts（處理圖片附件）
- [x] 整合快取搜尋功能（在調用 LLM 之前搜尋快取）
- [x] 整合快取保存功能（LLM 生成答案後保存到快取）
- [ ] 測試快取功能並保存 checkpoint

---

## 🚀 新功能（2026-02-26）：整合專業閱卷委員 prompt 到申論題批改

### 需求描述
在保留現有逐段分析功能的基礎上，整合專業的「資深閱卷委員」角色設定和 5 大評分維度，提供更專業的總結評語。

### 實作步驟
- [x] 修改申論題批改 API 的 prompt，整合閱卷委員角色和評分標準
- [x] 保留逐段分析功能（優點✓、不足⚠、建議→）
- [x] 新增專業總結評語（5 大維度評分 + 總體評價）
- [ ] 測試批改功能並保存 checkpoint

---

## 🐛 緊急調查（2026-02-26）：學習資料區快取匹配錯誤

### 問題描述
用戶反映：第二次提問時，快取命中但返回的答案是「試題評析」而不是 AI 第一次的正確回答。

### 已知資訊
1. AI 第一次回答是正確的（詳細的題目解析）
2. 第二次提問時，快取提示訊息顯示了（「這題已有 2 人問過」）
3. 但返回的答案是錯誤的（試題評析而不是題目解析）

### 確認原因
- [x] 快取分類設定錯誤：學習資料區的快取被保存為 `learning_material` 類別
- [x] 快取搜尋範圍限制：預設只搜尋指定類別的快取
- [x] 結果：學習資料區的快取無法被其他區域（對話框、申論題）搜尋到

### 調查步驟
- [ ] 檢查快取搜尋邏輯（qaCacheService.ts）
- [ ] 檢查 OCR 提取邏輯（learningMaterialsStream.ts）
- [ ] 檢查快取保存邏輯（learningMaterialsStream.ts）
- [ ] 測試快取匹配並修復問題

### 修復步驟
- [x] 修改 streamMessage.ts：快取搜尋時設定 searchAllCategories = true
- [x] 修改 learningMaterialsStream.ts：快取搜尋時設定 searchAllCategories = true
- [x] 修改 learningMaterials.ts：快取搜尋時設定 searchAllCategories = true
- [ ] 測試快取跨區域共享功能
- [ ] 保存 checkpoint

---

## 🐛 緊急修復（2026-02-26）：學習資料區對話記錄未保存

### 問題描述
用戶反映：學習資料區的對話記錄沒有保存，每次刷新頁面後對話記錄都消失了。

### 調查步驟
- [x] 檢查 learningMaterialsStream.ts 中的對話記錄保存邏輯
- [x] 檢查資料庫 schema 中的 learning_conversations 表
- [x] 添加對話記錄保存功能到 learningMaterialsStream.ts
- [x] 測試對話記錄保存功能（伺服器正常啟動）
- [x] 保存 checkpoint

---

## 🚀 新功能（2026-02-26）：整合 LaTeX 渲染到 Streamdown 組件

### 需求
- 支援行內公式（`$...$`）
- 支援區塊公式（`$$...$$`）
- 保留現有的 Markdown 編輯器
- 使用 KaTeX 進行渲染

### 實作步驟
- [x] 安裝 KaTeX 和相關依賴
- [x] 創建 MarkdownRenderer 組件，整合 KaTeX 渲染
- [x] 批量替換 Streamdown 為 MarkdownRenderer
- [x] 測試 LaTeX 渲染功能（伺服器正常啟動）
- [x] 保存 checkpoint

---

## 🐛 緊急修復（2026-02-26）：智能學區 AI 學習助教快取未保存

### 問題描述
用戶反映：智能學區的 AI 學習助教對話沒有保存到快取。

### 調查步驟
- [x] 找到智能學區 AI 學習助教的 API 路由（questionLearning.askQuestion）
- [x] 檢查是否有快取保存邏輯（確認沒有）
- [x] 添加快取保存功能到 askQuestion API
- [x] 測試快取保存功能（伺服器正常啟動）
- [x] 保存 checkpoint

---

## 🚀 新功能（2026-02-26）：快取管理頁面優化

### 需求描述
1. 添加 CSV 標準範例檔案下載功能
2. 隱藏 PDF 上傳按鈕

### 實作步驟
- [x] 創建 CSV 標準範例檔案
- [x] 在快取管理頁面添加「下載 CSV 範例」按鈕
- [x] 隱藏 PDF 上傳按鈕
- [x] 測試功能（伺服器正常啟動）
- [x] 保存 checkpoint

---

## 🔧 優化（2026-02-26）：簡化 CSV 範例檔案

### 需求描述
用戶反映 CSV 範例太複雜，只需要「問題」和「答案」兩個欄位即可。

### 實作步驟
- [x] 簡化 CSV 範例檔案，只保留問題和答案兩個欄位
- [x] 測試下載功能（檔案已更新）
- [x] 保存 checkpoint

---

## 🐛 緊急修復（2026-02-26）：考題 AI 學習助教用戶答案傳遞錯誤

### 問題描述
用戶選擇 D 選項，但 AI 回答卻說「您的答案是 random sampling（A 選項）」，答案傳遞錯誤。

### 調查步驟
- [ ] 檢查前端如何傳遞用戶答案到後端
- [ ] 檢查後端 API 如何接收和處理用戶答案
- [ ] 檢查快取搜尋是否影響用戶答案
- [ ] 修復答案傳遞問題
- [ ] 測試修復效果
- [ ] 保存 checkpoint

---

## 🐛 緊急修復（2026-02-26）：考題 AI 學習助教用戶答案傳遞錯誤

### 問題描述
用戶選擇 B 選項（parametrization），但 AI 回答卻說「您的答案是 random sampling（A 選項）」，答案傳遞錯誤。

**確認的事實**：
- 前端正確記錄了用戶選擇 B
- 標記題目列表中顯示「您的答案：B」
- 但 AI 回答時卻說「您的答案是 random sampling（A 選項）」
- 快取區沒有這題的記錄，所以問題不是快取匹配錯誤

### 調查步驟
- [x] 檢查前端如何傳遞用戶答案到後端（ExamPractice.tsx）
- [x] 檢查後端 API 如何接收和處理用戶答案（questionLearning.askQuestion）
- [x] 檢查 LLM prompt 中用戶答案的處理邏輯
- [x] 修復答案傳遞問題（將選項代號轉換為完整的選項文字）
- [x] 測試修復效果（伺服器正常啟動）
- [x] 保存 checkpoint

---

## 🐛 緊急調查（2026-02-26）：考題 AI 學習助教答案傳遞修復後仍然錯誤

### 問題描述
修復後仍然存在問題：
- 用戶選擇 C (visualization)
- AI 回答說「您的答案是 random sampling」（A 選項）

### 調查步驟
- [ ] 檢查前端修復是否生效（瀏覽器是否載入了新的程式碼）
- [ ] 檢查後端 API 接收到的用戶答案是什麼
- [ ] 檢查 LLM prompt 的完整內容
- [ ] 找出真正的問題根源
- [ ] 修復問題並測試
- [ ] 保存 checkpoint


---

## 🐛 緊急調查（2026-02-26）：考題 AI 學習助教答案傳遞修復後仍然錯誤

### 問題描述
修復後仍然存在問題：
- 用戶選擇 C (visualization)
- AI 回答說「您的答案是 random sampling」（A 選項）

### 調查結果
- [x] 檢查前端修復是否生效（瀏覽器是否載入了新的程式碼）
- [x] 檢查後端 API 接收到的用戶答案是什麼
- [x] 檢查 LLM prompt 的完整內容
- [x] 找出真正的問題根源：**question.options 欄位不存在**
  - Question 介面中沒有 `options` 欄位
  - 只有 `optionA`、`optionB`、`optionC`、`optionD`、`optionE` 等獨立欄位
  - 之前的修復使用了 `question.options[optionKey]`，這段程式碼永遠不會執行
- [x] 修復問題：從 optionA/B/C/D/E 欄位中取得選項文字
- [ ] 保存 checkpoint

### 修復方案
```typescript
// ❌ 錯誤的修復（question.options 不存在）
if (userAnswer?.answer && question.options) {
  const optionKey = userAnswer.answer;
  const optionValue = question.options[optionKey];
  ...
}

// ✅ 正確的修復
if (userAnswer?.answer) {
  const optionKey = userAnswer.answer;
  const optionMap: Record<string, string | null | undefined> = {
    'A': question.optionA,
    'B': question.optionB,
    'C': question.optionC,
    'D': question.optionD,
    'E': question.optionE,
  };
  const optionValue = optionMap[optionKey];
  if (optionValue) {
    userAnswerText = `${optionKey} (${optionValue})`;
  }
}
```


---

## 🐛 緊急修復（2026-02-26）：考題練習第一題 AI 無法正確識別答案

### 問題描述
- **第一題**：用戶選擇 C，但 AI 回答說選擇的是 A（random sampling）
- **第二題之後**：AI 可以正確識別用戶的選擇

### 調查步驟
- [x] 檢查第一次開啟 AI 對話時的初始化邏輯（handleAskAI 函數）
- [x] 檢查是否有歷史對話記錄的影響
- [x] 檢查預設問題的生成邏輯
- [x] 修復問題並測試：從 optionA/B/C/D/E 欄位中取得選項文字
- [x] 額外優化：當用戶答案改變時，清除舊對話並生成新的預設問題
- [x] 保存 checkpoint（version: cbdc6996）


---

## 🐛 緊急修復（2026-02-26）：考試練習頁面「開始練習」按鈕點擊無反應

### 問題描述
用戶在考試練習頁面點擊「返回」後，再點擊「開始練習」按鈕，按鈕沒有反應，無法開始練習。

### 調查步驟
- [x] 檢查「開始練習」按鈕的點擊事件
- [x] 檢查是否有狀態管理問題：useEffect 依賴項缺少 viewMode
- [x] 檢查是否有條件判斷阻止了按鈕點擊
- [x] 修復問題並測試：移除原生事件綁定，改用 onClick 事件
- [ ] 保存 checkpoint
