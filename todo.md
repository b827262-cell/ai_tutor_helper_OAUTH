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
- [ ] 測試功能並保存 checkpoint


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
- [ ] 測試功能並保存 checkpoint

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
- [ ] 測試功能並保存 checkpoint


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
