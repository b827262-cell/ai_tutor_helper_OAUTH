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
