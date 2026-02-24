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
