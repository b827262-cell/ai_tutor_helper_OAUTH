# 純文字拆解功能 TODO

## 目標
實作簡化的手動輸入介面，讓用戶可以直接貼上 PDF 內容（純文字），系統自動使用 LLM 拆解為問答對並儲存到快取系統。

## 任務清單

- [ ] 實作後端 API `extractFromText`，接收純文字並使用 LLM 拆解
- [ ] 修改前端「手動輸入」對話框，添加「自動拆解」按鈕
- [ ] 測試純文字拆解功能
- [ ] 保存 checkpoint

## 設計細節

### 後端 API
- 端點：`qaCacheAdmin.extractFromText`
- 輸入：`{ text: string }`
- 輸出：`{ data: Array<{ question: string, answer: string }> }`
- 使用 `invokeLLM` 拆解問答對

### 前端介面
- 在「手動輸入」對話框中添加「自動拆解」按鈕
- 用戶貼上內容後，點擊「自動拆解」
- 系統調用 API 並顯示拆解結果
- 用戶可以編輯或刪除錯誤的問答對
- 確認後批次儲存到快取系統
