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
