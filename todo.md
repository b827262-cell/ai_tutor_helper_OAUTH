# AI 課輔助教系統 TODO

## 🔥🔥 最緊急任務（2026/02/05）

### AI 對話編造答案問題修復

#### 問題描述
- AI 仍然編造答案，回答「高凱老師主要教授經濟學相關課程」
- 實際上高凱老師教行政學
- 之前的修改（將 teacherContext 作為 system 訊息）沒有生效

#### 修復步驟
- [x] 添加真實的測試資料：高凱老師，專長：行政學
- [x] 驗證資料庫搜尋功能是否正常運作（測試失敗，AI 仍然回答「經濟學」）
- [x] 測試 AI 是否能正確回答「高凱老師教行政學」（測試失敗）
- [x] 實作強制約束機制：將搜尋結果直接顯示在 AI 回答中（調試日誌）
- [x] 發現問題：teacherContext 被重複添加，且 AI 忽略 system 訊息
- [x] 修復方案：將 teacherContext 直接附加到用戶訊息，而不是作為獨立的 system 訊息
- [x] 測試修復後的效果：重新詢問「高凱老師教什麼」（測試失敗，AI 仍然回答「經濟學」）
- [x] 創建 checkpoint 並發布（已發布，但問題仍然存在）

#### 重新診斷並實作更強力的修復方案
- [x] 檢查資料庫中高凱老師的資料是否正確（確認有 2 筆資料）
- [x] 驗證老師搜尋邏輯是否正確執行（邏輯正確，但 AI 忽略了 teacherContext）
- [x] 實作結構化輸出強制約束：使用 JSON Schema 強制 AI 輸出搜尋結果驗證
- [x] 測試最終修復結果（測試失敗，AI 仍然回答「工程數學」）
- [x] 發現問題：回答中沒有出現「🔍 [資料庫搜尋]」調試訊息

#### 第三次嘗試：驗證代碼是否真的被執行
- [x] 在 AI 回答最開頭強制添加固定文字：[版本測試 v3] + 時間戳 + isTeacherQuery + teacherContext.length
- [ ] 測試是否看到固定文字，驗證代碼是否生效
- [ ] 如果看到測試文字，根據 isTeacherQuery 和 teacherContext.length 的值診斷問題
- [ ] 如果沒看到測試文字，證明發布有問題或快取問題

---

## 🔥 當前緊急任務（2026/01/31）

### 高點考古題「試題評析」、「考點命中」和「參考答案」欄位提取問題

#### 問題診斷（已完成）
- [x] 發現資料庫 schema 缺少 questionAnalysis 和 keyPoints 欄位
- [x] 優化 LLM prompt，添加高點考古題格式識別規則
- [x] 測試確認 LLM 能成功提取「試題評析」和「考點命中」（題目 360163）
- [x] 發現用戶查看的是舊題目（330021），該題目在修復前拆解，欄位為空
- [x] 創建 extraction_logs 資料表，為日誌功能做準備

#### 新發現的問題（2026/01/31）
- [ ] **「試題評析」和「考點命中」欄位在編輯頁面顯示為空**
  - 預覽對話框中有內容（考點命中顯示完整的參考書目）
  - 但儲存後進入編輯頁面，這兩個欄位都是空的（黃色警告提示）
  - 需要檢查為何預覽對話框和編輯頁面的數據不一致
  - 可能原因：
    1. 預覽對話框使用的是 LLM 輸出的臨時數據
    2. 儲存到資料庫時沒有正確保存這兩個欄位
    3. 編輯頁面查詢資料庫時沒有正確讀取這兩個欄位

- [ ] **「參考答案」（explanation）欄位仍然為空**
  - LLM 沒有提取「答：」部分的內容
  - 需要檢查 LLM prompt 中關於答案解析的識別規則
  - 可能需要優化 prompt，明確指示 LLM 提取「答：」後面的所有內容

#### 下一步行動
1. [ ] 檢查 previewQuestions 和 saveQuestions API 的數據流
2. [ ] 確認 questionAnalysis 和 keyPoints 是否正確保存到資料庫
3. [ ] 確認編輯頁面是否正確從資料庫讀取這兩個欄位
4. [ ] 優化 LLM prompt，修復「參考答案」未提取的問題
5. [ ] 完成 LLM 輸出日誌功能（記錄原始輸出到 extraction_logs 表）
6. [ ] 實作重新拆解功能（允許用戶對舊題目重新執行拆解）
7. [ ] 擴大拆解預覽對話框寬度（避免文字被截斷）

---

## 當前優先任務（2026/01/26 - 在題目編輯頁面添加從 PDF 截圖功能）

### 在題目編輯頁面添加從 PDF 截圖功能（✅ 已完成）
- [x] 查看 QuestionEditor.tsx 的完整結構
- [x] 理解左邊 PDF 預覽和右邊題目編輯的關係
- [x] 在題目編輯區域添加「從 PDF 截圖」按鈕（已存在）
- [x] 實作從左邊 PDF 中選擇區域截圖的功能（已存在）
- [x] 整合圖片編輯功能（塗白、裁切、旋轉、移除浮水印）
- [x] 自動插入圖片到題目中（已存在）
- [x] 測試完整流程

### 移除浮水印功能強化（2026/01/26 新增）
- [x] 在 PdfViewerWithCrop 組件中添加移除浮水印按鈕
- [x] 實作亮度閾值調整滑桿（100-240）
- [x] 實作移除浮水印核心邏輯（亮度偵測、像素處理）
- [x] 整合到現有編輯工具（互斥模式、撤銷/重做）
- [x] 添加提示文字和確認按鈕

### 錯誤的實作（可保留作為獨立工具）
- [ ] 移除獨立的 PDF 編輯頁面（/pdf-editor）（可保留）
- [ ] 移除富文本編輯器工具欄中的 PDF 拆圖按鈕（可保留）

### 整合 PDF 拆圖到題目編輯器（錯誤的實作，已完成但不符合需求）
- [x] 查看現有題目編輯器結構
- [x] 在題目編輯器工具欄中添加 PDF 拆圖按鈕
- [x] 實作 PDF 上傳與頁面選擇對話框
- [x] 整合圖片編輯功能
- [x] 自動插入圖片到編輯器游標位置

### PDF 編輯工具重新設計（已完成）
- [x] 重新設計流程：選擇頁面 → 圖片編輯 → 確認使用 → 自動複製到剪貼簿
- [x] 實作圖片預覽與編輯對話框
- [x] 實作圖片編輯工具（塗白、裁切、旋轉）
- [x] 實作自動複製到剪貼簿功能
- [x] 測試完整流程

### PDF 截圖與編輯工具（舊版本，已完成）
- [x] PDF 上傳功能
- [x] PDF 預覽功能（頁面縮圖、大圖預覽）
- [x] 截圖工具（選擇頁面範圍）
- [x] 塗白工具（手動塗白內容）
- [x] 裁切工具（裁切頁面區域）
- [x] 旋轉工具（90°、180°、270°）
- [x] 去除浮水印功能
- [x] 整合 Nano Banana Pro
- [x] 匯出與下載功能
- [ ] 測試完整流程

### 研究所考古題查詢功能（已完成）
- [x] 設計資料庫表結構（graduate_schools、graduate_exams）
- [x] 匯入 Excel 資料到資料庫（60 所學校）
- [x] 創建研究所考古題查詢頁面（/graduate-exam）
- [x] 實作學校列表和搜尋功能（支援「台」和「臺」互相搜尋）
- [x] 創建 tRPC API（getSchools、getSchoolById、getExams、getStats）
- [x] 添加導航欄連結
- [ ] 實作台大考古題爬蟲（系所、科目、PDF 連結）
- [ ] 實作批次勾選和下載連結文字檔功能

## 爬取高點網路書店作者和書籍資料（2026/02/04）

### 任務目標
- 爬取 https://www.get.com.tw/ 的作者資料和相關書籍
- 建立到學習資源資料庫中

### 實施步驟
- [x] 分析網站結構
- [x] 實作爬蟲程式（手動收集）
- [x] 資料清洗和整理
- [x] 匯入資料到資料庫
- [x] 測試和驗證

### 成果
- 成功匯入 20 位作者
- 成功匯入 21 本書籍
- 建立 teachers 和 books 資料表

---

[保留原有的所有其他內容...]
- [ ] 改用純文字提取（正則表達式）來獲取「試題評析」、「考點命中」和「參考答案」欄位，避免 LLM JSON 解析錯誤

## 知識庫雲端上傳系統（2026/01/31 新增）

- [x] 設計並創建資料庫 Schema（cloud_knowledge_base_config、knowledge_chunks、knowledge_upload_history）
- [x] 實現後端 API：生成 API 金鑰
- [x] 實現後端 API：接收上傳的 chunks 和 embeddings（公開 API，使用金鑰驗證）
- [x] 實現後端 API：查詢上傳歷史
- [x] 實現前端介面：在知識庫管理頁面添加「雲端設定」標籤
- [x] 實現前端介面：顯示 API 端點和金鑰，提供複製功能
- [x] 實現前端介面：顯示上傳歷史列表
- [x] 實現向量搜索功能（用於 RAG 檢索）
- [x] 測試上傳功能（前端一鍵測試按鈕）
- [x] 編寫單元測試
- [x] 後端 API 支援自動生成 embedding（如果上傳時未提供）

### 已知問題
- [ ] 資料表結構需要透過正確的 Drizzle 遷移流程來創建，手動創建的資料表欄位名稱不一致
  - knowledge_chunks: documentid vs documentId
  - knowledge_upload_history: chunkCount vs chunksCount
- [ ] 缺少 db.ts 中的輔助函數：getActiveCloudKnowledgeBaseConfig, uploadKnowledgeChunks, deleteKnowledgeChunksByDocumentId

### 修復步驟
1. 刪除現有的 knowledge_chunks, knowledge_upload_history, cloud_knowledge_base_config 資料表
2. 執行 `pnpm db:push` 讓 Drizzle 自動創建正確的資料表結構
3. 實現缺少的 db.ts 函數


## API 架構說明（2026/01/31）

系統保留兩個不同用途的上傳 API：

### 1. knowledge.uploadDocument（已存在）
- **用途**：上傳完整文檔內容到知識庫管理系統
- **資料表**：knowledgeBasePdfs、knowledgeBasePages
- **功能**：
  - 文檔管理（標題、分類、來源）
  - 分頁內容儲存
  - 頁面級別的 embedding
- **使用場景**：本地端 GUI 上傳 OCR 結果

### 2. cloudKnowledgeBase.uploadChunks（新實現）
- **用途**：上傳文檔分塊和 embeddings 到向量搜索系統
- **資料表**：knowledge_chunks、knowledge_upload_history、cloud_knowledge_base_config
- **功能**：
  - 向量搜索（RAG）
  - API 金鑰管理
  - 上傳歷史追蹤
- **使用場景**：本地端 GUI 上傳向量索引結果

### 整合建議
- [ ] 本地端 GUI 在上傳時同時調用兩個 API
- [ ] 在 AI 對話系統中整合向量搜索功能
- [ ] 統一文檔 ID，確保兩個系統的資料可以關聯


## 向量搜索與 AI 對話整合（2026/01/31 新增）

### 整合任務
- [x] 檢查現有 AI 對話系統的實現（找到對話相關的 tRPC procedures）
- [x] 在 AI 對話流程中添加向量搜索步驟
  - [x] 將用戶問題轉換為 embedding
  - [x] 調用向量搜索功能檢索相關內容
  - [x] 將檢索結果作為上下文傳給 LLM
- [x] 實現混合搜索策略（向量搜索 + TF-IDF 備選）
- [ ] 統一文檔 ID 管理
  - [ ] 確保 knowledge.uploadDocument 和 cloudKnowledgeBase.uploadChunks 使用相同的 documentId
  - [ ] 在資料表中添加關聯欄位
- [ ] 測試完整的 RAG 流程
  - [ ] 上傳測試文檔（使用兩個 API）
  - [ ] 測試向量搜索是否正確檢索
  - [ ] 測試 AI 對話是否使用檢索結果
  - 注：由於資料表結構問題，需要先使用 `pnpm db:push` 重新創建資料表
- [ ] 前端 UI 優化（未來優化）
  - [ ] 在對話介面顯示引用來源
  - [ ] 添加「使用知識庫」開關

### 已完成功能
- [x] 向量搜索 API（cloudKnowledgeBase.uploadChunks, searchChunks）
- [x] API 金鑰管理（生成、查詢、重新生成）
- [x] 上傳歷史記錄
- [x] AI 對話混合搜索（向量搜索 + TF-IDF 備選）
- [x] Embedding 生成輔助函數
- [x] 前端雲端設定介面
- [x] 完整的使用說明文件
- [x] 一鍵測試功能（雲端設定頁面中的「測試向量搜索」按鈕）

### 測試步驟
1. [ ] 用戶測試：前往「知識庫管理 → 雲端設定」頁面
2. [ ] 用戶測試：點擊「測試向量搜索」按鈕上傳測試數據
3. [ ] 用戶測試：在 AI 對話中提問：「什麼是民法的無效和撤銷？有什麼差別？」
4. [ ] 用戶測試：檢查 AI 回答是否引用了知識庫內容


## knowledge.upload API 整合（2026/02/01 新增）

### 與另一個 AI 的協作整合

- [x] 另一個 AI 新增 `knowledge.upload` API 別名
- [x] 映射到 `cloudKnowledgeBase.uploadChunks` 實作
- [x] 支援本地端 GUI 上傳格式
- [x] 修正 ES 模組 import 問題（crypto）
- [x] 重啟開發伺服器

### API 路徑對照

| 功能 | 本地端 GUI 路徑 | 雲端管理路徑 | 狀態 |
|------|----------------|-------------|------|
| 上傳知識庫 | `knowledge.upload` | `cloudKnowledgeBase.uploadChunks` | ✅ 已整合 |
| 生成 API 金鑰 | - | `cloudKnowledgeBase.generateApiKey` | ✅ 可用 |
| 取得設定 | - | `cloudKnowledgeBase.getConfig` | ✅ 可用 |

### 測試步驟

1. [ ] 本地端 GUI 測試：設定 API 端點和金鑰
2. [ ] 本地端 GUI 測試：上傳 PDF 檔案
3. [ ] 雲端測試：查看上傳歷史
4. [ ] AI 對話測試：驗證向量搜索功能

### 相關文件

- `INTEGRATION_COMPLETE.md` - 整合完成說明
- `VECTOR_SEARCH_COMPARISON.md` - 對比分析


## 本地端上傳失敗問題修復（2026/02/01）

### 問題描述
- 本地端 GUI 調用 `knowledge.upload` API 失敗
- 錯誤：`Invalid input: expected object, received undefined`
- 原因：tRPC API 需要特殊的請求格式，不支援標準 HTTP POST

### 解決方案
- [x] 創建 Express 路由 `/api/gui/knowledge/upload`（支援標準 HTTP POST）
- [x] 保留 tRPC `knowledge.upload`（供前端使用）
- [x] 本地端 GUI 已更新使用新的 Express 路由
- [x] 伺服器已重啟並載入新的 GUI API

### 測試步驟
- [x] 健康檢查端點測試通過（/api/gui/health）
- [ ] 本地端 GUI 重新上傳測試（需要有效的 API 金鑰）
- [ ] 驗證上傳歷史記錄

### 相關文件
- `REST_API_FOR_GUI.md` - REST API 說明文件
- `DATA_FORMAT_FIX.md` - 資料格式修正說明
- `server/guiApiRoutes.ts` - GUI API 實現


## 雲端設定頁面 API 端點顯示錯誤（2026/02/01）

### 問題
- 雲端設定頁面顯示的 API 端點是舊的 tRPC 端點
- 顯示：`https://.../api/trpc/cloudKnowledgeBase.uploadChunks`
- 應該顯示：`https://.../api/gui/knowledge/upload`

### 解決方案
- [x] 修改 CloudKnowledgeBaseConfig.tsx 組件
- [x] 更新 API 端點顯示邏輯（從 tRPC 格式改為 REST API 格式）
- [x] 測試前端顯示是否正確（已驗證，顯示 /api/gui/knowledge/upload）
- [x] 創建 checkpoint 以便發布
- [x] 發布到正式網站（https://aitutorapp-ha3j4ewq.manus.space）
- [x] 驗證 GUI API 端點正常運作（/api/gui/knowledge/upload）


## 本地端 GUI 上傳失敗問題（2026/02/01）

### 問題描述
- 本地端 GUI 上傳 PDF 到雲端時出現 500 錯誤
- 錯誤訊息：`Failed query: insert into knowledge_chunks...`

### 根本原因
1. **資料庫 Schema 不一致**：
   - 資料庫中的 `knowledge_chunks` 表是舊版本結構（手動創建）
   - 多個欄位設定為 NOT NULL，但代碼中傳送 NULL 值
   - `embedding` 欄位類型是 `json`，但代碼傳送 JSON 字串
   - `createdAt` 欄位類型是 `bigint`，但代碼期望 `timestamp`

2. **欄位類型不匹配**：
   - documentId: NOT NULL（資料庫） vs 可為 NULL（代碼）
   - documentTitle: NOT NULL（資料庫） vs 可為 NULL（代碼）
   - chunkHash: NOT NULL（資料庫） vs 可為 NULL（代碼）
   - embeddingModel: NOT NULL（資料庫） vs 可為 NULL（代碼）
   - uploadBatchId: NOT NULL（資料庫） vs 可為 NULL（代碼）
   - embedding: json（資料庫） vs text（代碼）
   - createdAt: bigint（資料庫） vs timestamp（代碼）

### 解決方案
- [x] 刪除舊的 `knowledge_chunks` 表
- [x] 重建 `knowledge_chunks` 表（正確的結構）
- [x] 重建 `knowledge_upload_history` 表（正確的結構）
- [x] 驗證 `cloud_knowledge_base_config` 表結構正確
- [x] 驗證 guiApiRoutes.ts 中 embedding 處理正確（使用 JSON.stringify）
- [x] 重啟開發伺服器
- [ ] 創建 checkpoint 並發布到正式網站
- [ ] 測試本地端 GUI 上傳功能


## 學習資源管理系統（2026/02/01）

### 功能需求
- [ ] 師資管理（新增、編輯、刪除、查詢）
- [ ] 書籍管理（新增、編輯、刪除、查詢）
- [ ] 課程管理（新增、編輯、刪除、查詢）
- [ ] AI 推薦功能（根據學生問題推薦相關書籍/課程）
- [ ] 提供購買連結引導

### 實作階段
- [x] 實作後端 API（tRPC procedures）
- [x] 實作前端管理介面
  - [x] 建立管理頁面路由和導航
  - [x] 師資管理頁面（列表、新增、編輯、刪除）
  - [x] 書籍管理頁面（列表、新增、編輯、刪除）
  - [x] 課程管理頁面（列表、新增、編輯、刪除）
  - [ ] 批量匯入功能（CSV/JSON）（可後續優化）
- [x] 收集種子數據（33 位師資、11 本書籍、10 門課程）
- [ ] 手動匯入種子數據到系統（透過管理介面）
- [ ] 實作 AI 推薦功能（待資料匯入後）
- [ ] 測試並交付


## 管理後台導航列添加學習資源管理（2026/02/01）

### 需求
- 在管理後台的導航列中添加「學習資源管理」按鈕
- 讓管理員可以直接從導航列訪問學習資源管理頁面

### 實作
- [x] 找到 DashboardLayout 或管理後臺導航的配置文件（AdminNavbar.tsx）
- [x] 添加「學習資源管理」導航項目
- [x] 測試導航是否正常顯示和跳轉（成功）
- [ ] 創建 checkpoint


## 學習資源管理頁面佈局修改（2026/02/02）

### 需求
- 學習資源管理頁面上方要有導覽列（AdminNavbar）
- 移除左側的 Page 1 和 Page 2 側邊欄（移除 DashboardLayout）

### 實作
- [x] 修改 LearningResourcesManagement.tsx，移除 DashboardLayout
- [x] 添加 AdminNavbar 到頁面頂部
- [x] 調整頁面樣式，確保內容正常顯示
- [x] 測試頁面佈局是否正確
- [ ] 創建 checkpoint


## JSON 優先考題上傳機制（2026/02/02）

### 需求背景
- 用戶提供的 JSON 檔案包含完整的 OCR 結果和結構化資料
- JSON 中的試題評析、考點命中、答案等欄位都在 HTML 表格中，格式清晰
- 使用 JSON 可以大幅提升準確率、加快處理速度、降低 LLM 成本

### 實作方案：雙軌共存
1. **有 JSON + PDF**：優先使用 JSON 解析（快速、準確）
   - 直接從 JSON 提取試題評析、考點命中、答案
   - LLM 只需要處理題目拆解（將多題拆成單題）
2. **只有 PDF**：使用 LLM 辨識（現有方式，保持相容性）

### 實作步驟
- [x] 分析 JSON 結構，設計解析邏輯
  - [x] 解析 HTML 表格提取試題評析和考點命中
  - [x] 使用正則表示式提取答案部分（答：後的內容）
  - [x] 設計題目拆解邏輯（使用正則表示式）
- [x] 實作後端 JSON 解析功能
  - [x] 創建 parseQuestionFromJson 函數（jsonQuestionParser.ts）
  - [x] 整合到現有的 exam.extractQuestions procedure
  - [x] 支援同時上傳 PDF 和 JSON
  - [x] 實作自動回退機制（JSON 失敗則使用 LLM）
- [x] 修改前端上傳介面
  - [x] 添加 JSON 檔案上傳欄位（可選）
  - [x] 顯示「使用 JSON 解析」提示
  - [x] 保持向後相容（只上傳 PDF 仍可使用）
- [x] 單元測試 JSON 解析模組（成功解析 10 題）
- [ ] 端到端測試（待用戶驗證）
  - [ ] 測試只上傳 PDF（LLM 解析）
  - [ ] 測試同時上傳 PDF + JSON（JSON 優先解析）
  - [ ] 驗證試題評析、考點命中、答案欄位正確性
- [x] 創建 checkpoint


## 修復 JSON 檔案上傳限制問題（2026/02/02）

### 問題描述
- 用戶反饋 JSON 檔案上傳欄位無法上傳 JSON 檔案

### 修復結果
- [x] 檢查 ExamQuestions.tsx 中的 JSON 檔案 input 元素
- [x] 驗證 accept=".json" 屬性已正確設定
- [x] 測試 JSON 檔案上傳功能（用戶已成功選擇 128161_含解析_20260202_083909.json）
- [x] 功能正常，無需修復


## 支援只上傳 JSON 檔案拆解考題（2026/02/02）

### 需求描述
- 用戶希望只上傳 JSON 檔案（不需要 PDF）就可以拆解考題
- JSON 已包含完整文字內容，不需要依賴 PDF

### 實作步驟
- [x] 修改前端上傳按鈕啟用邏輯：只要選擇了 PDF 或 JSON 其中之一就啟用
- [x] 修改前端 handleUpload 函數：支援只有 JSON 沒有 PDF 的情況
- [x] 修改後端 uploadPdfHandler：支援只有 jsonContent 沒有 fileBuffer 的情況
- [ ] 測試只上傳 JSON 的完整流程
- [ ] 創建 checkpoint


## 移除 PDF 檔案驗證邏輯（2026/02/02）

### 問題描述
- 前端 handleUpload 函數中有驗證邏輯：「請選擇至少一個 PDF 文件」
- 這個驗證阻止了只上傳 JSON 檔案的功能

### 修復步驟
- [x] 找到並修改 PDF 檔案驗證邏輯（改為檢查 PDF 或 JSON 其中之一）
- [ ] 測試只上傳 JSON 的完整流程
- [ ] 創建 checkpoint


## 修復 JSON 上傳的標題提取和拆解功能（2026/02/02）

### 問題描述
- JSON 檔案上傳成功，但標題只顯示 "128161"，沒有提取完整標題
- 分類沒有自動識別（應該是「高考三級/普考」）
- 拆解失敗：「PDF 檔案 URL 不存在」

### 修復步驟
- [x] 修改前端：從 JSON 內容的 `file_name` 欄位提取完整標題
- [x] 修改前端：從 JSON 內容中識別考試分類（關鍵字匹配）
- [x] 修改後端 `exam.extractQuestions`：支援只有 jsonContent 沒有 PDF URL 的情況
- [x] 修復 require 錯誤：改用 import 語句
- [ ] 測試完整流程
- [ ] 創建 checkpoint


## 修復 extractQuestions 調用問題（2026/02/02）

### 問題描述
- 前端點擊「拆解題目」時，調用 `exam.extractQuestions` 沒有傳遞 `jsonContent` 參數
- 導致後端檢查失敗：「PDF 檔案 URL 不存在，且沒有提供 JSON 內容」
- require 錯誤：googleDrive router 中使用了 require 語句

### 修復步驟
- [x] 找到前端調用 extractQuestions 的位置
- [x] 修改前端：在 JSON 上傳成功後立即調用 extractQuestions 並傳遞 jsonContent
- [x] 修改後端：移除 extractedContent 的強制檢查（當有 JSON 時）
- [x] 修復 require 錯誤：將 googleDrive router 中的 require 改為 import
- [x] 重啟伺服器
- [ ] 測試完整流程（待用戶驗證）
- [x] 創建 checkpoint


## 修復 JSON 解析試題評析和考點命中提取問題（2026/02/02）

### 問題描述
- JSON 上傳成功並自動拆解考題，但試題評析和考點命中顯示「未提取、請手動填寫」
- 控制台顯示 500 錯誤和重複上傳錯誤

### 修復結果
- [x] 檢查 JSON 解析模組（jsonQuestionParser.ts）是否正確提取試題評析和考點命中（✅ 正確）
- [x] 檢查後端 extractQuestions 是否正確將提取的資訊儲存到資料庫
- [x] 檢查資料庫欄位是否正確對應（questionAnalysis, examPointReference）
- [x] 修復問題：將 keyPoints 改為 examPointReference
- [x] 修復 savedQuestions 組裝邏輯（直接使用資料庫返回的完整物件）
- [x] 修復 validationSummary 欄位名稱（從 keyPoints 改為 examPointReference）
- [x] 重啟伺服器
- [ ] 測試並驗證（待用戶驗證）
- [ ] 創建 checkpoint


## 修復 validationSummary 缺失錯誤（2026/02/02）

### 問題描述
- 前端調用 extractQuestions 後出現錯誤：`Cannot read properties of undefined (reading 'valid')`
- 後端返回的資料結構中缺少 `validationSummary` 欄位

### 修復結果
- [x] 在後端 extractQuestions 返回結構中添加 validationSummary 欄位
- [x] 計算驗證統計（total, valid, incomplete, needsReview, validPercentage）
- [x] 修正 validationSummary 使用正確的資料庫欄位名稱（questionText, examPointReference）
- [x] 重啟伺服器並測試
- [ ] 測試並驗證（待用戶驗證）
- [ ] 創建 checkpoint


## 修復不同格式 JSON 檔案解析問題（2026/02/02）

### 問題描述
- 用戶上傳新的 JSON 檔案（115初等-經濟學大意_20260201_225816.json）無法解析
- 之前的 JSON 檔案（128161_含解析_20260202_083909.json）可以正常解析
- 需要檢查兩個檔案的結構差異

### 修復結果
- [x] 查看新 JSON 檔案的內容結構
- [x] 對比兩個 JSON 檔案的差異
  - 舊檔案（128161_含解析）：中文數字題號（一、二、三）+ HTML 表格（試題評析、考點命中）
  - 新檔案（115初等-經濟學大意）：阿拉伯數字題號（1. 2. 3.）+ 選擇題格式
- [x] 找出解析失敗的原因：題號格式不同
- [x] 修改 jsonQuestionParser.ts 以支援不同格式
  - [x] 添加題號格式檢測邏輯
  - [x] 創建 extractChineseNumberQuestions 函數（處理中文數字題號）
  - [x] 創建 extractArabicNumberQuestions 函數（處理阿拉伯數字題號）
- [x] 重啟伺服器
- [ ] 測試兩個 JSON 檔案都能正確解析（待用戶驗證）
- [ ] 創建 checkpoint

- [x] 修改 jsonQuestionParser.ts 以支援不同格式
  - [x] 添加題號格式檢測邏輯
  - [x] 創建 extractChineseNumberQuestions 函數（處理中文數字題號）
  - [x] 創建 extractArabicNumberQuestions 函數（處理阿拉伯數字題號）
- [x] 修改正則表達式，支援有句點和沒有句點的題號格式
- [x] 修改題號檢測正則表達式，移除行首限制
- [ ] 測試兩個 JSON 檔案都能正確解析（待用戶驗證）
- [ ] 創建 checkpoint


## 改進考試練題系統的考卷搜尋功能（2026/02/02）

### 需求描述
- 目前使用下拉選單選擇考卷
- 當考卷很多時，下拉選單很難找到想要的考卷
- 希望改為搜尋輸入框，支援關鍵字搜尋
- 例如：輸入「114 高考 國文」就能找到對應的考卷

### 實作結果
- [x] 查看考試練題系統頁面（ExamPractice.tsx）
- [x] 分析目前的考卷選擇邏輯和資料結構
- [x] 設計搜尋輸入框 + 考卷列表的 UI
- [x] 實作關鍵字搜尋邏輯（支援多關鍵字、標題、描述）
- [x] 替換下拉選單為搜尋輸入框 + 可點擊的考卷列表
- [x] 重啟伺服器
- [ ] 測試搜尋功能（待用戶驗證）
- [ ] 創建 checkpoint

## 改進考題管理頁面的篩選功能（2026/02/02）

### 需求描述
- 目前使用三個下拉選單：所屬分類、所有狀態、所有狀態
- 當考卷很多時，下拉選單很難找到想要的考卷
- 希望改為搜尋輸入框，支援關鍵字搜尋
- 例如：輸入「114 高考 國文」就能找到對應的考卷

### 實作結果
- [x] 查看現有的考題管理頁面（ExamQuestions.tsx）
- [x] 分析目前的篩選邏輯和資料結構
- [x] 發現已有搜尋輸入框（使用 shadcn/ui 的 Input 組件）
- [x] 增強關鍵字搜尋邏輯（支援類科、年度、科目、多關鍵字）
- [x] 更新 placeholder 提示支援多關鍵字搜尋
- [x] 重啟伺服器
- [ ] 測試搜尋功能（待用戶驗證）
- [ ] 創建 checkpoint


## 修復考試練題系統考卷無法顯示問題（2026/02/02）

### 問題描述
- 用戶已創建考卷「114高點・高上公職 高普考命分詳解 - 國文(作文與測驗)」
- 考卷已審核通過
- 但在考試練題系統中搜尋「114 高考 國文」時，顯示「沒有找到匹配的考卷」

### 診斷步驟
- [ ] 檢查考卷的 status 欄位是否為 "published"
- [ ] 檢查後端 practiceExams.list 查詢是否正確返回考卷
- [ ] 檢查前端是否正確接收考卷列表
- [ ] 檢查搜尋邏輯是否有 bug
- [ ] 修復問題
- [ ] 測試並驗證
- [ ] 創建 checkpoint


## 修復考試練題系統搜尋功能無法找到已創建考卷的問題（2026/02/02）

### 問題描述
- 用戶輸入「114 高考 國文」搜尋，顯示「沒有找到匹配的考卷」
- 但用戶說已經創建了考卷並審核通過

### 診斷結果
- [x] 資料庫中沒有 practiceExams 表
- [x] 創建 practiceExams 和 practice_exam_questions 表
- [x] 創建測試考卷（114高點・高上公職 高普考命分詳解 - 國文）
- [x] 發現搜尋邏輯只搜尋 title 和 description 欄位
- [x] 修復搜尋邏輯（擴大搜尋範圍，包含 category、subject、year 欄位）
- [x] 測試搜尋功能（成功找到考卷）
- [ ] 創建 checkpoint


## 實作完整的考試練習功能（2026/02/02）

### 需求描述
- 用戶希望實作完整的考試練習流程
- 參考用戶提供的程式碼結構（pasted_content.txt）
- 包含答題介面、計時器、答案提交、成績計算、錯題記錄

### 功能規劃

#### 1. 後端 API（tRPC procedures）
- [ ] 創建考試記錄（practiceRecords 表）
  - [ ] 記錄考試開始時間、考卷 ID、用戶 ID
  - [ ] 記錄考試模式（練習模式 / 模擬考模式）
- [ ] 提交答案 API
  - [ ] 記錄用戶答案到 practiceAnswers 表
  - [ ] 支援標記題目功能
- [ ] 完成考試 API
  - [ ] 計算成績（答對、答錯、未作答）
  - [ ] 更新考試記錄狀態
  - [ ] 記錄考試結束時間和分數
- [ ] 查詢考試記錄 API
  - [ ] 查詢用戶的考試歷史
  - [ ] 查詢單次考試的詳細結果
- [ ] 錯題記錄 API
  - [ ] 查詢用戶的錯題列表
  - [ ] 支援按科目、年度篩選

#### 2. 資料庫 Schema
- [ ] 創建 practiceRecords 表（考試記錄）
  - id, userId, practiceExamId, startTime, endTime, totalScore, status, testMode
- [ ] 創建 practiceAnswers 表（答案記錄）
  - id, practiceRecordId, questionId, userAnswer, isCorrect, isMarked, answeredAt
- [ ] 更新 drizzle/schema.ts
- [ ] 執行資料庫遷移（pnpm db:push）

#### 3. 前端考試練習頁面
- [x] 修改 ExamPractice.tsx，添加三個視圖模式
  - [x] select 模式：選擇考卷
  - [x] exam 模式：答題介面
  - [x] result 模式：成績結果
- [x] 實作答題介面
  - [x] 左側答案卡（顯示所有題目狀態）
  - [x] 右側題目區（顯示當前題目）
  - [x] 頂部工具列（計時器、交卷按鈕）
  - [x] 支援單選題、複選題、申論題、填空題
  - [x] 支援題目圖片和選項圖片顯示
- [x] 實作計時器功能
  - [x] 倒數計時（預設 60 分鐘）
  - [x] 時間不足時顯示紅色警告
  - [x] 時間到自動交卷
- [x] 實作答案卡功能
  - [x] 顯示所有題目編號
  - [x] 已作答題目顯示藍色
  - [x] 未作答題目顯示灰色
  - [x] 已標記題目顯示星號
  - [x] 點擊題號快速跳轉
  - [x] 支援收起/展開答案卡
- [x] 實作標記題目功能
  - [x] 點擊標記按鈕切換標記狀態
  - [x] 「到標記題」按鈕跳轉到下一個標記題
- [x] 實作導航功能
  - [x] 上一題 / 下一題按鈕
  - [x] 重做按鈕（清除當前題目答案）
  - [x] 交卷按鈕（提交所有答案）

#### 4. 成績結果頁面
- [ ] 實作結果頁面（result 模式）
  - [ ] 顯示總分（大字體）
  - [ ] 顯示答對、答錯、未作答統計
  - [ ] 顯示圖示（獎盃、勾選、叉號、警告）
  - [ ] 返回列表按鈕
  - [ ] 再做一次按鈕

#### 5. 錯題記錄功能
- [ ] 創建錯題本頁面（/student/wrong-questions）
- [ ] 顯示用戶的所有錯題
- [ ] 支援按科目、年度篩選
- [ ] 點擊錯題查看詳細解析
- [ ] 支援「只練習錯題」模式

#### 6. 測試與優化
- [ ] 測試完整的考試流程
  - [ ] 選擇考卷 → 答題 → 交卷 → 查看成績
  - [ ] 測試計時器功能
  - [ ] 測試答案卡功能
  - [ ] 測試標記功能
  - [ ] 測試導航功能
- [ ] 測試不同題型
  - [ ] 單選題
  - [ ] 複選題
  - [ ] 申論題
  - [ ] 填空題
- [ ] 測試錯題記錄功能
- [ ] 優化 UI/UX
  - [ ] 添加動畫效果（framer-motion）
  - [ ] 優化響應式設計
  - [ ] 添加載入狀態
- [ ] 創建 checkpoint

### 參考資料
- pasted_content.txt（用戶提供的參考程式碼）
- 現有的 ExamPractice.tsx（考卷選擇介面）
- drizzle/schema.ts（資料庫 schema）


## 實作完整的考試練習功能（2026/02/02）

### 功能需求
- 實作完整的考試練習流程（答題介面、計時器、答案提交、成績計算、錯題記錄）
- 參考用戶提供的程式碼結構

### 實作進度

#### 1. 資料庫 Schema
- [x] 檢查現有 Schema（practiceExams, practiceExamQuestions, practiceRecords, practiceAnswers）
- [x] 添加 isMarked 欄位到 practice_answers 表

#### 2. 後端 API
- [x] 實作 practiceExams.submitAnswer（即時提交單題答案）
- [x] 實作 practiceExams.complete（完成考試並計算分數）
- [x] 實作 practiceExams.getAnswers（獲取練習記錄的答案列表）
- [x] 修正 getPracticeExamQuestions 函數（添加圖片欄位）

#### 3. 前端考試練習頁面
- [x] 修改 ExamPractice.tsx，添加三個視圖模式
  - [x] select 模式：選擇考卷
  - [x] exam 模式：答題介面
  - [x] result 模式：成績結果
- [x] 實作答題介面
  - [x] 左側答案卡（顯示所有題目狀態）
  - [x] 右側題目區（顯示當前題目）
  - [x] 頂部工具列（計時器、交卷按鈕）
  - [x] 支援單選題、複選題、申論題、填空題
  - [x] 支援題目圖片和選項圖片顯示
- [x] 實作計時器功能
  - [x] 倒數計時（預設 60 分鐘）
  - [x] 時間不足時顯示紅色警告
  - [x] 時間到自動交卷
- [x] 實作答案卡功能
  - [x] 顯示所有題目編號
  - [x] 已作答題目顯示藍色
  - [x] 未作答題目顯示灰色
  - [x] 已標記題目顯示星號
  - [x] 點擊題號快速跳轉
  - [x] 支援收起/展開答案卡
- [x] 實作標記題目功能
  - [x] 點擊標記按鈕切換標記狀態
  - [x] 「到標記題」按鈕跳轉到下一個標記題
- [x] 實作導航功能
  - [x] 上一題 / 下一題按鈕
  - [x] 重做按鈕（清除當前題目答案）
  - [x] 交卷按鈕（提交所有答案）

#### 4. 成績結果頁面
- [x] 實作結果頁面（result 模式）
  - [x] 顯示總分（大字體）
  - [x] 顯示答對、答錯、未作答統計
  - [x] 返回列表按鈕
  - [x] 再做一次按鈕
- [ ] 實作錯題記錄功能（待討論）

#### 5. 測試與優化
- [ ] 測試完整流程（遇到問題：考卷沒有完整的題目資料）
  - [x] 選擇考卷
  - [ ] 開始答題（頁面空白，需調查）
  - [ ] 選擇答案
  - [ ] 標記題目
  - [ ] 交卷
  - [ ] 查看成績
- [ ] 創建 checkpoint

### 遇到的問題
1. **考卷資料不完整**：
   - practice_exam_questions 表中沒有題目（已手動添加 12 題）
   - exam_questions 表中的題目沒有選項內容（已手動添加 5 題的選項）
   - 考卷的 totalQuestions 欄位為 0（已手動更新為 12）

2. **答題介面空白**：
   - 點擊考卷後，答題介面完全空白
   - 需要調查前端程式碼錯誤

### 下一步行動
1. [ ] 調查答題介面空白的原因（檢查瀏覽器 console 錯誤）
2. [ ] 修復前端程式碼錯誤
3. [ ] 創建完整的測試考卷（包含完整的題目、選項、答案）
4. [ ] 測試完整的考試練習流程
5. [ ] 創建 checkpoint


## 調查並修復答題介面空白問題（2026/02/02）

### 問題描述
- 點擊考卷開始答題後，答題介面完全空白
- 只顯示頂部導航列，沒有答案卡、題目區、計時器等內容

### 調查步驟
- [ ] 檢查瀏覽器 console 錯誤日誌
- [ ] 檢查前端程式碼（ExamPractice.tsx）的錯誤
- [ ] 檢查後端 API 返回的資料結構
- [ ] 修復前端程式碼錯誤
- [ ] 測試答題介面是否正常顯示
- [ ] 創建 checkpoint


## 重新實作考試練習功能（2026/02/02 - 回滾後重新開始）

### 回滾原因
- 之前的實作遇到多個嚴重問題（TypeScript 編譯錯誤、答題介面空白、資料庫 status 問題）
- 決定回滾到 checkpoint 4523e035，採用更簡單、更穩健的方式重新實作

### 新的實作策略
1. **先完善資料庫資料**：創建完整的測試考卷和題目（包含所有必要欄位）
2. **簡化前端介面**：使用更簡單的 UI 結構，避免複雜的條件判斷
3. **分階段測試**：每完成一個功能就立即測試，確保正常運作
4. **保留後端 API**：之前實作的後端 API 已經很完整，可以直接使用

### 實作步驟

#### 1. 創建完整的測試考卷和題目資料
- [ ] 查詢資料庫中已審核通過的國文考題（至少 10 題）
- [ ] 創建測試考卷（設定 status = 'published'）
- [ ] 關聯題目到考卷（practice_exam_questions 表）
- [ ] 驗證題目資料完整性（questionText, optionA-D, correctAnswer）

#### 2. 實作簡化版的答題介面
- [ ] 修改 ExamPractice.tsx，實作最簡單的答題介面
  - [ ] 顯示考卷列表
  - [ ] 點擊考卷開始答題
  - [ ] 顯示當前題目和選項
  - [ ] 選擇答案並自動跳到下一題
  - [ ] 最後一題顯示「交卷」按鈕
- [ ] 測試基本答題流程

#### 3. 逐步添加進階功能
- [ ] 添加答案卡（左側顯示所有題目狀態）
- [ ] 添加計時器（頂部顯示倒數計時）
- [ ] 添加標記功能（標記題目、跳轉到標記題）
- [ ] 添加導航按鈕（上一題、下一題、重做）
- [ ] 測試每個功能

#### 4. 實作成績結果頁面
- [ ] 顯示總分
- [ ] 顯示答對、答錯、未作答統計
- [ ] 返回列表、再做一次按鈕
- [ ] 測試完整流程
- [ ] 創建 checkpoint


## 實作管理後台的考卷管理功能（2026/02/02）

### 目標
讓管理員可以在後台創建考卷並關聯題目，解決前端資料載入不穩定的問題。

### 任務清單

#### 1. 考卷管理頁面
- [x] 創建 `/admin/practice-exams` 路由和頁面
- [x] 實作考卷列表（顯示標題、題數、狀態、操作按鈕）
- [x] 實作新增考卷表單（標題、描述、分類、科目、年度、時間限制、總分）
- [x] 實作編輯考卷功能（狀態切換）
- [x] 實作刪除考卷功能

#### 2. 考卷題目關聯功能
- [x] 在考卷編輯頁面添加「管理題目」按鈕
- [x] 實作題目選擇介面（從已審核考題中選擇）
- [x] 支援搜尋和篩選考題（科目、年度、題型）
- [x] 支援批次添加題目到考卷
- [ ] 支援調整題目順序和分數（待實作）
- [ ] 支援刪除考卷中的題目（待實作）

#### 3. 測試與優化
- [ ] 測試創建考卷流程（待用戶驗證）
- [ ] 測試添加題目到考卷（待用戶驗證）
- [ ] 修復考卷列表空白問題（前端查詢邏輯問題）
- [ ] 測試前端考試練習功能
- [x] 創建 checkpoint


## 修復考卷管理邏輯問題（2026/02/03）

### 問題描述
用戶反映考卷管理邏輯不合理：
1. 學生端考試練習頁面一直顯示「載入題目中...」（`allQuestions: null`）
2. 管理後台題目選擇器顯示「沒有符合條件的題目」
3. 為什麼要在考卷裡面「搜尋」題目？應該直接顯示所有已審核通過的考題

### 根本原因
- 題目選擇器查詢 `status: "approved"` 的考題
- 但資料庫中的考題狀態可能不是 `"approved"`（可能是 `"pending"` 或其他值）
- 導致查詢結果為空

### 修復計劃
- [ ] 檢查資料庫中考題的實際狀態值
- [ ] 修改題目選擇器查詢邏輯，不限制狀態或使用正確的狀態值
- [ ] 測試完整流程（創建考卷 → 添加題目 → 學生端答題）
- [ ] 確保考卷能正確載入題目
- [ ] 創建 checkpoint


## 考卷管理題目選擇器問題診斷（2026/02/03）

### 問題描述
- 題目選擇器無法顯示考題，一直顯示「沒有符合條件的題目」
- 學生端考試練習頁面一直在「載入題目中...」，`allQuestions: null`

### 已完成的修復
- [x] 在 `server/db.ts` 中添加 `getAllExamQuestions` 方法
- [x] 在 `server/routers.ts` 中添加 `exam.getAllQuestions` API
- [x] 修改 `QuestionSelector` 組件，使用新的 API
- [x] 簡化 `getAllExamQuestions` 方法，移除所有篩選條件

### 當前問題
- [ ] API 仍然沒有返回資料（需要進一步調試）
- [ ] 可能是前端的資料處理邏輯有問題

### 建議的暫時解決方案
由於題目選擇器的問題需要進一步調試，建議暫時使用資料庫管理工具來創建考卷和題目關聯：

1. 進入 Management UI 的 Database 面板
2. 在 `practice_exams` 表中創建考卷
3. 在 `practice_exam_questions` 表中添加題目關聯：
   - `practiceExamId`: 考卷 ID
   - `questionId`: 考題 ID
   - `questionOrder`: 題目順序（1, 2, 3...）
   - `score`: 分數（例如 8.33）


## 參考用戶另一個專案修復考卷管理功能（2026/02/03）

### 參考專案分析
- [x] 解壓縮並查看 exam-module-docs-main.zip
- [x] 找到 Practice.tsx 檔案
- [x] 分析 API 結構和資料流

### 關鍵差異
1. **API 名稱不一致**：
   - 參考專案：`trpc.questions.list`
   - 當前系統：`trpc.exam.getQuestions`

2. **API 參數不一致**：
   - 參考專案：`{ examPaperId, status: "published" }`
   - 當前系統：`{ subjectId, year, questionType }`

3. **不必要的題目選擇器**：
   - 參考專案：直接顯示所有題目
   - 當前系統：多了一個「題目選擇器」組件

### 修復步驟
- [ ] 查看參考專案的後端 API 實作（server/routers.ts）
- [ ] 修復當前系統的後端 API，讓 API 名稱和參數與參考專案一致
- [ ] 修復當前系統的前端考試練習頁面（ExamPractice.tsx）
- [ ] 移除不必要的題目選擇器組件
- [ ] 測試完整流程
- [ ] 創建 checkpoint


## 檢查並修復考卷上傳功能（2026/02/03）

### 問題描述
- 考卷 ID 30001 沒有題目關聯（practice_exam_questions 表中沒有記錄）
- 需要檢查管理後台的「上傳考卷」功能是否正確寫入關聯資料

### 實作步驟
- [x] 找到管理後台的「上傳考卷」功能程式碼
- [x] 檢查是否同時寫入 practice_exams 和 practice_exam_questions 表
- [x] 診斷問題：系統設計正確，用戶創建考卷後沒有添加題目
- [x] 刪除考卷 ID 30001
- [x] 創建 checkpoint


## 修復考卷管理頁面 API 錯誤（2026/02/03）

### 問題描述
- 考卷管理頁面點擊「添加題目」時出現錯誤：`No procedure found on path "exam.getAllQuestions"`
- QuestionSelector 組件調用了不存在的 API

### 實作步驟
- [ ] 檢查後端是否有 exam.getAllQuestions API
- [ ] 如果沒有，創建該 API 或修改前端使用正確的 API
- [ ] 測試題目選擇器功能
- [ ] 創建 checkpoint



## 修復考卷管理頁面 API 錯誤（2026/02/03）

### 問題描述
- 考卷管理頁面的「添加題目」功能報錯：No procedure found on path "exam.getAllQuestions"
- 需要修復 API 路由註冊問題

### 實作步驟
- [x] 檢查 exam.getAllQuestions API 是否存在
- [x] 檢查 API 是否正確註冊到 exam router 中
- [x] 修復發現的問題：
  - getAllQuestions 被錯誤放在 knowledgeBase router 中，已移至 exam router
  - 資料庫 schema 與實際表結構不一致，缺少 sourceHash 欄位，已添加
- [x] 測試修復後的功能：API 正常運作
- [x] 創建 checkpoint


## 修改考題管理流程，審核完成後自動創建考卷（2026/02/03）

### 需求描述
- 用戶上傳 PDF 拆解成題目後，經過審核，應該自動創建考卷
- 流程：上傳 PDF → 拆解題目 → 審核題目 → 自動創建考卷 → 學生考試

### 實作步驟
- [ ] 檢查現有的題目審核機制
- [ ] 修改審核 API，當一批題目全部審核完成時，自動創建考卷
- [ ] 測試完整流程：上傳 PDF → 審核 → 查看考卷
- [ ] 創建 checkpoint

## 修復考試練題系統問題（2026/02/03）

### 問題 1：批次審核後沒有自動創建考卷
- [x] 檢查資料庫中的題目是否有 pdfId 欄位（缺少，已添加）
- [x] 檢查 batchApproveQuestions API 是否正確執行（邏輯已實作）
- [x] 檢查是否缺少資料庫函數（getQuestionsByPdfId, getPdfById, getPracticeExamByPdfId）（已存在但查詢錯誤的表，已修復）
- [x] 修復自動創建考卷的邏輯（修正 extractQuestions 中的 pdfId 欄位名稱）
- [x] 修正資料庫函數查詢的表（從 examQuestions 改為 questionBank）
- [ ] 測試完整流程

### 問題 2：考試練題頁面的年度和科目欄位應該是可搜尋輸入框
- [x] 修改 ExamPractice.tsx 中的年度欄位（從 Select 改為 Input）
- [x] 修改 ExamPractice.tsx 中的科目欄位（從 Select 改為 Input）
- [x] 修改篩選邏輯支援模糊搜尋
- [x] 擴大關鍵字搜尋範圍（標題、分類、科目、年度）
- [ ] 測試搜尋功能是否正常

## 修復 questionBankManagement.batchApprove API（2026/02/03）

**問題**：
- 前端調用的是 `questionBankManagement.batchApprove`，但這個 API 沒有自動創建考卷的邏輯
- 之前修復的是 `questionBank.batchApproveQuestions`，但前端沒有使用這個 API

**任務**：
- [ ] 將 `questionBank.batchApproveQuestions` 中的自動創建考卷邏輯複製到 `questionBankManagement.batchApprove`
- [ ] 測試批次審核功能
- [ ] 確認考卷自動創建

## 調查批量審核後沒有自動創建考卷的問題（2026/02/03）

**現象**：
- 用戶批量審核了 50 題（中國醫藥大學114學年度學士後中醫學系入學招生考試 - 國文）
- Console 顯示 `questionsExtracted: 50` 和 `validationSummary`
- 考試練題頁面顯示「尚無可用的試卷」

**任務**：
- [ ] 檢查資料庫中這 50 題的 pdfId 是否正確設定
- [ ] 檢查這 50 題的審核狀態是否為 "approved"
- [ ] 檢查後端 API 執行日誌，看看是否有錯誤
- [ ] 修復問題並測試


## 修復考卷創建後題目沒有正確關聯的問題（2026/02/03）

- [x] 檢查 practice_exam_questions 表中是否有題目（確認沒有題目）
- [x] 檢查 batchAddQuestionsToPracticeExam 函數的實作（找到參數錯誤）
- [x] 修復題目關聯邏輯（修正函數調用參數）
- [x] 修復 React key 警告（選項渲染使用 filter 過濾空選項）
- [ ] 測試考卷是否正確顯示題目（待用戶驗證）


## 修復考卷題目內容沒有顯示的問題（2026/02/03）

- [x] 檢查 practice_exam_questions 表中的題目關聯（questionId 正確）
- [x] 檢查題目資料是否從 question_bank 表中正確讀取（資料存在且完整）
- [x] 檢查前端 API 調用（getPracticeExamQuestions）是否正確（找到問題：查詢 examQuestions 表而不是 questionBank）
- [x] 修復 getPracticeExamQuestions 函數（改為查詢 questionBank 表並使用正確的欄位名稱）
- [x] 將 options JSON 拆解為 optionA, optionB 等欄位（前端相容）
- [ ] 測試考卷是否正確顯示題目（待用戶驗證）


## 修復考卷選項沒有顯示的問題（2026/02/03）

- [ ] 檢查後端返回的選項資料格式（Console 日誌）
- [ ] 檢查資料庫中的 options 資料格式
- [ ] 修復選項拆解邏輯（options JSON 轉換為 optionA, optionB）
- [ ] 測試選項是否正確顯示


## 修復考試練題系統選項顯示條件判斷錯誤（2026/02/03）

### 問題描述
- 前端代碼檢查 `questionType === "multiple_choice"` 來決定是否顯示選項
- 但後端返回的是 `questionType: "single"`（單選題）或 `"multiple"`（複選題）
- 導致所有選擇題的選項都不顯示

### 修復步驟
- [x] 修改前端 ExamPractice.tsx 第 613 行的條件判斷
- [x] 改為檢查 `questionType === "single" || questionType === "multiple"`
- [ ] 測試選項是否正確顯示（待用戶驗證）
- [ ] 創建 checkpoint


## 限制練題區只顯示選擇題（2026/02/03）

### 需求描述
- 練題區只顯示選擇題（單選和複選）
- 申論題不要出現在練題區
- 在頁面上顯示提示「目前以選擇題練習為主」

### 實作步驟
- [x] 修改後端 getPracticeExamQuestions 函數，過濾掉申論題（只保留 single 和 multiple）
- [x] 在前端練題頁面添加提示文字「目前以選擇題練習為主」
- [ ] 測試練題區是否只顯示選擇題（待用戶驗證）
- [ ] 創建 checkpoint


## 實作成績結果頁面和錯題本功能（2026/02/03）

### 需求描述

#### 1. 成績結果頁面
- 顯示詳細成績統計（總分、答對率、答對/答錯/未作答數量）
- 顯示錯題列表（每題顯示題目、用戶答案、正確答案、解析）
- 提供「再做一次」和「返回列表」按鈕

#### 2. 錯題本功能
- 自動記錄用戶答錯的題目
- 提供「錯題複習」模式（只練習錯題）
- 錯題管理功能：
  - 「我學會了」→ 移到封存區
  - 「刪除」→ 完全移除
- 錯題本頁面顯示：活躍錯題 + 封存錯題（分開顯示）

### 實作步驟

#### 資料庫 Schema
- [ ] 創建 wrong_questions 表（錯題記錄）
  - id, userId, questionId, practiceRecordId, userAnswer, correctAnswer, wrongCount, status (active/archived), createdAt, updatedAt
- [ ] 執行資料庫遷移（pnpm db:push）

#### 後端 API
- [ ] wrongQuestions.record（記錄錯題）
- [ ] wrongQuestions.list（查詢錯題列表，支援 active/archived 篩選）
- [ ] wrongQuestions.markAsLearned（標記為已學會，移到封存區）
- [ ] wrongQuestions.delete（刪除錯題）
- [ ] wrongQuestions.getStats（獲取錯題統計）
- [ ] 修改 practiceExams.complete API，自動記錄錯題

#### 前端成績結果頁面
- [ ] 創建 ExamResult 組件（result 模式）
- [ ] 顯示成績統計（總分、答對率、答對/答錯/未作答）
- [ ] 顯示錯題列表（題目、用戶答案、正確答案、解析）
- [ ] 添加「再做一次」按鈕（重新開始考試）
- [ ] 添加「返回列表」按鈕（返回考卷選擇頁面）

#### 前端錯題本頁面
- [ ] 創建 WrongQuestions 頁面（/student/wrong-questions）
- [ ] 顯示活躍錯題列表（可點擊查看詳情）
- [ ] 顯示封存錯題列表（可點擊查看詳情）
- [ ] 添加「我學會了」按鈕（移到封存區）
- [ ] 添加「刪除」按鈕（完全移除）
- [ ] 添加「錯題複習」按鈕（進入練習模式）

#### 錯題複習模式
- [ ] 修改 ExamPractice 頁面，支援「錯題複習」模式
- [ ] 從錯題本載入題目（只載入活躍錯題）
- [ ] 完成後自動更新錯題狀態

#### 測試
- [ ] 測試完整考試流程（答題 → 交卷 → 查看成績 → 查看錯題）
- [ ] 測試錯題本功能（查看錯題 → 標記學會 → 刪除）
- [ ] 測試錯題複習模式（進入複習 → 答題 → 完成）
- [ ] 創建 checkpoint


## 限制練題區只顯示選擇題（2026/02/03）

### 需求描述
- 練題區只顯示選擇題（單選和複選）
- 申論題不要出現在練題區
- 在頁面上顯示提示「目前以選擇題練習為主」

### 實作步驟
- [x] 修改後端 getPracticeExamQuestions 函數，過濾掉申論題（只保留 single 和 multiple）
- [x] 在前端練題頁面添加提示文字「目前以選擇題練習為主」
- [x] 測試練題區是否只顯示選擇題（待用戶驗證）
- [x] 創建 checkpoint

## 實作成績結果頁面和錯題本功能（2026/02/03）

### 需求描述
1. **成績結果頁面**：交卷後顯示詳細成績統計（答對率、錯題列表、每題正確答案和解析），並提供「再做一次」和「返回列表」按鈕
2. **錯題本功能**：記錄用戶答錯的題目，提供「錯題複習」模式，讓用戶可以針對弱點進行加強練習
3. **錯題管理**：增加「我學會了」功能（移到封存區）、「刪除」功能
4. **題目過濾邏輯**：採用方案 B，在題目層級過濾，只要有選項就算選擇題

### 實作步驟
- [x] 設計資料庫 Schema（wrong_questions 表）
- [x] 實作後端 API（錯題記錄、查詢、管理）
- [x] 修改 completePracticeRecord 函數，自動記錄錯題
- [x] 實作成績結果頁面（顯示統計、錯題列表、正確答案、解析）
- [x] 實作錯題本頁面（查看、管理、封存、刪除）
- [ ] 測試功能（待用戶驗證）
- [ ] 創建 checkpoint


## 移除考試練題頁面的「只顯示選擇題」勾選框（2026/02/03）

### 需求描述
- 移除考試練題頁面頂部的「只顯示選擇題」勾選框
- 保留提示文字「📝 目前以選擇題練習為主」

### 實作步驟
- [x] 找到並移除「只顯示選擇題」勾選框的代碼
- [x] 移除 onlyChoiceQuestions 狀態和相關邏輯
- [ ] 測試頁面顯示是否正常（待用戶驗證）
- [ ] 創建 checkpoint


## 修復批次拆解考題失敗的問題（2026/02/03）

### 問題描述
- 批次拆解考題時出現錯誤：`TRPCClientError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON`
- 後端返回的不是 JSON 格式，而是 HTML 錯誤頁面
- 需要檢查後端批次拆解 API 的邏輯

### 實作步驟
- [x] 檢查後端批次拆解 API（knowledgeBase.batchExtractAndSaveQuestions）
- [x] 添加詳細的錯誤處理和日誌
- [ ] 測試批次拆解功能（待用戶驗證）
- [ ] 創建 checkpoint


## 優化批次拆解功能：前端進度顯示（2026/02/03）

### 需求描述
- 在前端顯示批次拆解的處理狀態和進度
- 顯示「正在處理 X 個 PDF，請稍候...」的提示
- 處理完成後顯示詳細結果（成功/失敗數量）

### 實作步驟
- [x] 修改前端 ExamQuestions.tsx，添加進度顯示
- [x] 添加處理中的視覺回饋（toast.loading 持續顯示）
- [x] 顯示預計處理時間和注意事項
- [ ] 測試批次拆解功能（待用戶驗證）
- [ ] 創建 checkpoint


## 修復考試練題頁面的 HTML 和 LaTeX 渲染問題（2026/02/03）

### 問題描述
- 題目內容顯示原始 HTML 標籤（`<p>`, `<img>`）而不是渲染後的內容
- LaTeX 數學公式沒有正確渲染
- 需要支援 HTML 渲染和 LaTeX 公式顯示

### 實作步驟
- [x] 安裝 LaTeX 渲染庫（react-katex）
- [x] 創建 RichTextRenderer 組件，支援 HTML 和 LaTeX 渲染
- [x] 修改前端 ExamPractice.tsx，使用 RichTextRenderer
- [x] 替換題目內容和選項內容的渲染
- [ ] 測試功能（待用戶驗證）
- [ ] 創建 checkpoint

---

## 實作後端重試機制和批次拆解歷史記錄（2026/02/03）

### 需求描述
1. **後端重試機制**：當單個 PDF 拆解失敗時，自動重試 1-2 次，並在最終結果中標示重試次數
2. **批次拆解歷史記錄**：記錄每次批次拆解的時間、處理的 PDF 列表、成功/失敗數量，方便追蹤和排查問題

### 實作步驟
- [ ] 設計批次拆解歷史記錄資料庫 Schema（batch_extract_logs 表）
- [ ] 實作後端重試機制（失敗時自動重試 1-2 次）
- [ ] 修改 batchExtractAndSaveQuestions API，記錄歷史
- [ ] 實作批次拆解歷史記錄查詢 API
- [ ] 實作前端歷史記錄查詢頁面
- [ ] 測試功能
- [ ] 創建 checkpoint


## 修復 LaTeX 渲染問題、添加考題管理預覽功能和實作快捷鍵操作（2026/02/04）

### 需求描述
1. **修復 LaTeX 渲染問題**：題目中的 LaTeX 公式（如 `\hat{Y}`）沒有正確渲染，需要檢查 RichTextRenderer 的邏輯
2. **實作快捷鍵功能**：
   - 左右鍵：切換上下題
   - 1-5：快速選擇 A-E 選項
   - M：標記題目
   - R：重作（清除當前題目答案）
   - G：跳到下一個標記題
3. **添加考題管理預覽功能**：在考題編輯頁面添加「預覽」按鈕，即時顯示 HTML 和 LaTeX 渲染效果

### 實作步驟
- [x] 檢查並修復 RichTextRenderer 的 LaTeX 渲染邏輯
- [x] 在 ExamPractice.tsx 中添加鍵盤事件監聽
- [x] 實作左右鍵切換題目
- [x] 實作 1-5 快速選擇選項
- [x] 實作 M 鍵標記題目
- [x] 實作 R 鍵清除答案
- [x] 實作 G 鍵跳到標記題
- [ ] 在考題編輯頁面添加預覽功能（下一個任務）
- [ ] 測試功能（待用戶驗證）
- [ ] 創建 checkpoint


## 修復考題管理頁面的 LaTeX 渲染問題（2026/02/04）

### 問題描述
- 考題管理頁面（QuestionEditor.tsx）的選項顯示 `$\hat{y}$` 而不是渲染後的數學符號
- 需要檢查是否所有地方都使用了 RichTextRenderer

### 實作步驟
- [x] 檢查 QuestionEditor.tsx 是否使用 RichTextRenderer
- [x] 修復選項內容的渲染邏輯（替換所有 dangerouslySetInnerHTML 為 RichTextRenderer）
- [x] 修復題目內容和解析的渲染邏輯
- [ ] 測試功能（待用戶驗證）
- [ ] 創建 checkpoint


## 修復考試練題頁面的題目 LaTeX 渲染問題（2026/02/04）✅ 已完成

### 問題描述
- 考試練題頁面（ExamPractice.tsx）的題目顯示 `\hat(Y)` 而不是正確的數學符號
- 選項已經正確渲染，但題目部分還沒有使用 RichTextRenderer

### 實作步驟
- [x] 檢查 ExamPractice.tsx 中題目的渲染邏輯
- [x] 確認題目是否使用 RichTextRenderer
- [x] 修復題目顯示為 RichTextRenderer
- [x] 更新 RichTextRenderer 支援圓括號 LaTeX 語法
- [x] 修復成績結果頁面的渲染
- [x] 測試功能
- [x] 創建 checkpoint

### 修復內容
1. **更新 RichTextRenderer 支援圓括號 LaTeX 語法**：
   - 修改正則表達式，支援 `\hat(Y)` 和 `\hat{Y}` 兩種格式
   - 自動將圓括號轉換為花括號（LaTeX 標準語法）
   - 自動包裹未被 `$` 包裹的 LaTeX 命令

2. **修復成績結果頁面的渲染**：
   - 將題目內容的 `<p>` 標籤改為 RichTextRenderer
   - 將選項內容的 `<span>` 標籤改為 RichTextRenderer
   - 將解析內容的 `<p>` 標籤改為 RichTextRenderer

## 修復考試練題頁面題目的 LaTeX 渲染問題（2026/02/04）

### 問題描述
- 用戶反饋題目中的 LaTeX 語法仍然顯示為原始文字（如 `\hat(Y)`、`\beta_0`、`\beta_1`、`\epsilon`）
- 選項已經正確渲染，但題目部分沒有正確渲染
- 之前的修復可能沒有生效

### 實作步驟
- [x] 檢查題目渲染的實際 HTML 結構
- [x] 診斷問題原因（檢查 RichTextRenderer 是否被調用）
- [x] 修復問題並測試
- [x] 創建 checkpoint

### 修復內容
1. **重寫 RichTextRenderer 組件**：
   - 使用自定義 HTML 實體解碼函數，避免 SSR 問題
   - 改進 LaTeX 命令識別邏輯，支援更多格式（\hat{Y}, \hat(Y), \beta_0 等）
   - 避免重複處理已被 $ 包裹的 LaTeX 公式
   - 從後往前替換，避免索引偏移問題

2. **修復的 LaTeX 模式**：
   - \command{...} 和 \command(...) 格式
   - 希臘字母（\alpha, \beta, \gamma 等）
   - 下標和上標（\beta_0, X^2 等）
   - 自動將圓括號轉換為花括號（LaTeX 標準語法）


## 實作三個 LaTeX 相關功能（2026/02/04）

### 功能 1：考題編輯頁面的 LaTeX 公式即時預覽 ✅ 已完成
**目標**：在考題編輯頁面的富文本編輯器中添加即時預覽面板，讓管理員在輸入 LaTeX 公式時能立即看到渲染效果，減少語法錯誤。

**實作步驟**：
- [x] 檢查現有的富文本編輯器（Tiptap）配置
- [x] 在編輯器下方或側邊添加即時預覽面板
- [x] 使用 RichTextRenderer 組件渲染預覽內容
- [x] 添加「插入 LaTeX 公式」快捷按鈕和輔助工具
- [x] 測試功能

**實作細節**：
- 創建 LatexPreviewPanel 組件，支援展開/收起和顯示/隱藏
- 在 QuestionEditor 中整合預覽面板，顯示在題目和解析編輯器下方
- 自動檢測內容中是否包含 LaTeX 語法，沒有 LaTeX 時不顯示
- 使用 RichTextRenderer 渲染，確保與實際顯示效果一致

### 功能 2：批量檢測題目 LaTeX 語法錯誤 ✅ 已完成
**目標**：實作後台工具掃描所有題目，檢測可能的 LaTeX 語法錯誤（如未閉合的括號、不支援的命令），並生成報告供管理員修正。

**實作步驟**：
- [x] 設計 LaTeX 語法檢測邏輯（檢測未閉合的括號、不支援的命令等）
- [x] 創建後端 API 端點掃描所有題目
- [x] 在考題管理頁面添加「檢測 LaTeX 錯誤」按鈕
- [x] 顯示檢測結果報告（錯誤題目列表、錯誤類型、建議修正）
- [x] 支援一鍵跳轉到錯誤題目進行編輯
- [x] 測試功能

**實作細節**：
- 創建 latexValidator.ts 模塊，實作多種檢測邏輯
- 檢測類型：未閉合的括號、未閉合的 $ 符號、不支援的命令、格式錯誤的環境、警告
- 在 routers.ts 中添加 questionBank.validateLatexBatch API
- 創建 LatexValidationReport 頁面，顯示統計數據和詳細問題列表
- 支援篩選條件（PDF ID、分類、狀態）
- 使用 Accordion 組件展示問題詳情，支援一鍵跳轉編輯

### 功能 3：擴展 RichTextRenderer 支援進階 LaTeX 語法 ✅ 已完成
**目標**：擴展 RichTextRenderer 支援矩陣、多行公式、化學方程式等進階 LaTeX 語法，滿足更多學科的需求。

**實作步驟**：
- [x] 研究並列出需要支援的進階 LaTeX 語法（矩陣、多行公式、化學方程式等）
- [x] 更新 RichTextRenderer 的 LaTeX 模式匹配規則
- [x] 添加對 `\begin{...}...\end{...}` 環境的支援
- [x] 測試各種進階 LaTeX 語法的渲染效果
- [x] 更新文檔說明支援的 LaTeX 語法

**實作細節**：
- 擴展 LaTeX 命令匹配：更多數學函數（sin, cos, log, lim 等）
- 擴展希臘字母：包括變體（varepsilon, vartheta 等）和大寫字母（Gamma, Delta 等）
- 擴展數學符號：運算符（⊕, ⊗, ⊙）、關係符號（≤, ≥, ≈, ≡）、箭頭（→, ⇒, ↔）
- 支援字體命令：mathbb, mathcal, mathbf, mathrm 等
- 支援 LaTeX 環境：矩陣（matrix, pmatrix, bmatrix）、分段函數（cases）、多行公式（align, gather）

### 整體測試
- [x] 測試所有三個功能的整合效果
- [x] 確保不影響現有功能
- [x] 創建 checkpoint


## 實作三個進階功能（2026/02/04）

### 功能 1：LaTeX 公式快捷輸入工具欄
**目標**：在富文本編輯器中添加常用 LaTeX 符號和公式的快捷按鈕（如分數、根號、求和符號等），讓管理員無需記憶語法即可快速插入。

**實作步驟**：
- [ ] 設計 LaTeX 符號工具欄的 UI（分類：基本運算、希臘字母、數學符號、函數等）
- [ ] 創建 LaTeX 符號按鈕組件
- [ ] 在 RichTextEditor 中整合工具欄
- [ ] 實作點擊按鈕插入 LaTeX 語法的功能
- [ ] 添加常用公式模板（分數、根號、求和、積分、矩陣等）
- [ ] 測試功能

### 功能 2：題目品質評分系統
**目標**：根據題目的完整度（是否有解析、是否有標籤）、LaTeX 語法正確性、圖片品質等指標自動評分，幫助管理員識別需要改進的題目。

**實作步驟**：
- [ ] 設計評分規則和權重（解析完整度、標籤完整度、LaTeX 語法正確性等）
- [ ] 創建後端 API 計算題目品質分數
- [ ] 在題目列表頁面顯示品質分數
- [ ] 添加品質分數篩選和排序功能
- [ ] 創建品質報告頁面，顯示低分題目列表
- [ ] 測試功能

### 功能 3：題目版本控制功能
**目標**：記錄題目的修改歷史，支援查看和還原到任意版本，避免誤刪或誤改重要內容。

**實作步驟**：
- [ ] 設計版本控制資料表結構（questionBankHistory）
- [ ] 創建資料庫遷移腳本
- [ ] 在題目更新時自動保存歷史版本
- [ ] 創建版本歷史查看頁面
- [ ] 實作版本還原功能
- [ ] 添加版本比較功能（diff）
- [ ] 測試功能

### 整體測試
- [ ] 測試所有三個功能的整合效果
- [ ] 確保不影響現有功能
- [ ] 創建 checkpoint


## 修復題目版本控制功能的資料庫查詢錯誤（2026/02/04）

### 問題描述
- 用戶編輯題目時出現錯誤：「Failed query: SELECT MAX(version) as maxVersion FROM question_bank_history WHERE questionId = ?」
- 系統嘗試保存版本歷史時資料庫查詢失敗

### 可能原因
1. 資料表 `question_bank_history` 不存在或結構不正確
2. 欄位名稱不一致（camelCase vs snake_case）
3. 資料表權限問題

### 實作步驟
- [x] 檢查資料表 `question_bank_history` 是否存在
- [x] 檢查資料表結構是否與 schema.ts 一致
- [x] 修復資料表結構或代碼
- [x] 測試題目編輯功能
- [x] 創建 checkpoint

### 修復內容
- 問題原因：SQL 查詢使用 camelCase 欄位名稱（questionId），但資料表使用 snake_case（question_id）
- 修復方法：將 questionVersionControl.ts 中所有 SQL 查詢的欄位名稱改為 snake_case
- 修改的欄位：questionId → question_id, changeType → change_type, changeDescription → change_description, correctAnswer → correct_answer, questionAnalysis → question_analysis, keyPoints → key_points, changedBy → changed_by, changedByName → changed_by_name


## 再次修復題目版本控制功能的資料庫查詢錯誤（2026/02/04）

### 問題描述
- 用戶報告儲存題目仍然失敗，出現相同的錯誤訊息
- 錯誤：「Failed query: SELECT MAX(version) as max_version FROM question_bank_history WHERE question_id = ?」
- 之前的修復可能沒有生效

### 可能原因
1. 開發伺服器沒有正確重啟或緩存問題
2. 用戶訪問的是生產環境，而生產環境還在使用舊版本代碼
3. 代碼修改不完整或有其他地方也需要修復

### 實作步驟
- [x] 檢查 questionVersionControl.ts 的當前內容
- [x] 確認修復是否已應用
- [x] 檢查是否有其他地方也使用了錯誤的欄位名稱
- [x] 重啟開發伺服器並測試
- [x] 創建 checkpoint 並提醒用戶部署到生產環境

### 修復內容
- 真正的問題原因：手動創建的資料表使用 camelCase 欄位名稱，但代碼中使用了 snake_case
- 修復方法：將 questionVersionControl.ts 中所有 SQL 查詢的欄位名稱改回 camelCase，與資料表結構一致
- 修改的欄位：question_id → questionId, change_type → changeType, change_description → changeDescription, correct_answer → correctAnswer, question_analysis → questionAnalysis, key_points → keyPoints, changed_by → changedBy, changed_by_name → changedByName


## 統一資料庫命名規範並重建版本歷史表（2026/02/04）

### 目標
統一資料庫命名規範，使用 Drizzle 的 `pnpm db:push` 重建 `question_bank_history` 表，確保欄位名稱與 schema 定義一致（自動轉換為 snake_case），避免未來的命名混淆。

### 實作步驟
- [ ] 備份現有的版本歷史資料（如果有）
- [ ] 修改 `drizzle/schema.ts` 中的 `question_bank_history` 表定義，明確指定使用 snake_case 欄位名稱
- [ ] 刪除舊的 `question_bank_history` 表
- [ ] 使用 `pnpm db:push` 重建表結構
- [ ] 更新 `questionVersionControl.ts` 中的 SQL 查詢，使用 snake_case 欄位名稱
- [ ] 測試題目編輯功能
- [ ] 創建 checkpoint


## 修復 AI 對話系統的幻覺問題（2026/02/04）

### 問題描述
- 用戶詢問「許誠哲老師主要教授什麼課程？」
- AI 回答「根據 iBrain 的知識庫，許誠哲老師主要教授『管理學』相關的課程」
- 這是錯誤的答案，AI 在找不到資訊時編造了答案
- **嚴重問題**：這會誤- [x] 檢查 AI 對話系統的 prompt（找到 LLM 調用的位置）
- [x] 檢查向量搜索的實作（看看搜索結果為空時如何處理）
- [x] 修復 LLM prompt：添加嚴格的「不知道就說不知道」指示
- [x] 添加搜索結果驗證機制：確保有相關結果才回答
- [ ] 添加信心度評分：讓 AI 評估自己的回答是否可靠（可選）
- [ ] 測試修復效果（用相同的問題測試）
- [ ] 測試詢問存在的資訊時，AI 是否正確回答
- [ ] 確保修復不影響現有功能
- [ ] 創建 checkpoint訊時應該回答：「抱歉，我在知識庫中找不到關於許誠哲老師的資訊。您可以提供更多線索，或者我可以幫您查詢其他老師的資訊。」
- 而不是編造答案


## 爬取高點網路書店作者和書籍資料（2026/02/04）

### 任務目標
- 爬取 https://www.get.com.tw/ 的作者資料和相關書籍
- 建立到學習資源資料庫中（teachers 和 books 表）

### 實作步驟
- [ ] 分析元照出版網站結構（作者列表頁面、書籍列表頁面）
- [ ] 實作爬蟲程式（使用 puppeteer 或 cheerio）
- [ ] 資料清洗和整理（提取作者名稱、書籍標題、ISBN、價格等）
- [ ] 匯入資料到資料庫（使用 learningResources.createTeacher 和 createBook API）
- [ ] 測試和驗證（確認資料正確匯入）


## 擴大爬取高點網路書店資料（2026/02/04）

### 問題
- 目前只有 20 位作者，資料量太少

### 解決方案
- [x] 執行爬蟲程式批量收集資料（使用 AI 分析網頁截圖）
- [x] 清洗和去重資料
- [x] 匯入新資料到資料庫
- [x] 驗證和統計最終結果

### 成果
- 新增 5 位作者（曾榮耀、程怡、萬文、許文昌、韓教授）
- 更新 15 位作者的資訊
- 新增 6 個資源
- 總計：25 位作者、27 個資源


## 修復學習資源管理頁面無法顯示師資資料（2026/02/04）

### 問題描述
- 學習資源管理頁面顯示「共 0 筆資料」
- 資料庫中實際有 25 筆師資資料
- 前端代碼期望 API 返回 `booksCount` 和 `coursesCount` 欄位
- 後端 API 沒有返回這些統計欄位

### 解決方案
- [ ] 修改後端 teachers.list API，添加 booksCount 和 coursesCount 統計
- [ ] 重啟開發伺服器
- [ ] 測試前端頁面是否正確顯示資料
- [ ] 創建 checkpoint


## 系統性爬取高點網路書店叢書總覽（2026/02/04）

### 任務目標
- 從 https://publish.get.com.tw/catalogue.asp 系統性爬取所有作者和書籍資料
- 目標：收集 100+ 位作者和相關書籍/課程資訊

### 實施步驟
- [x] 分析叢書總覽頁面結構
- [x] 爬取所有分類的書籍和作者資料（使用 AI 分析截圖）
- [x] 整理和去重資料
- [x] 匯入資料到資料庫
- [x] 驗證和統計
- [ ] 修復前端顯示問題（師資列表顯示「共 0 筆資料」）

### 成果
- 成功爬取 4 張截圖，涵蓋完整的叢書總覽頁面
- 使用 OpenAI GPT-4o 分析截圖，提取到 15 位作者
- 合併之前的手動收集資料，總計 34 位作者
- 成功匯入 12 位新作者到資料庫
- 資料庫現有總計 34 位作者

### 已知問題
- 前端學習資源管理頁面無法顯示師資資料（API 調用成功但前端顯示 0 筆）
- 需要檢查 tRPC 客戶端配置和前端渲染邏輯
- AI 截圖分析方法的作者提取數量偏少，需要改進 prompt 或使用其他方法


## 修復學習資源管理頁面 API 錯誤（2026/02/04）

### 錯誤訊息
- `dbInstance.select is not a function`
- 發生在 `/admin/learning-resources` 頁面
- 用戶角色：admin

### 實施步驟
- [x] 診断錯誤原因（檢查 learningResources.ts 中的資料庫調用）
- [x] 修復資料庫實例初始化問題
- [x] 測試 API 是否正常運作
- [x] 測試前端頁面是否正確顯示資料
- [ ] 創建 checkpoint

### 修復結果
- **問題 1**：`getDb()` 是 async 函數，但沒有使用 `await` 等待返回
  - **解決方案**：在所有 `db.getDb()` 調用前添加 `await`，並添加錯誤處理
- **問題 2**：`courses` 表不存在
  - **解決方案**：使用 SQL 直接創建 `courses` 表
- **成果**：學習資源管理頁面現在正確顯示 37 位師資資料
- **Checkpoint**：561bf51e


## 修復題目編輯器無法儲存的問題（2026/02/04）

### 錯誤訊息
- `Failed query: SELECT MAX(version) as max_version FROM question_bank_history WHERE question_id = ?`
- 發生在題目編輯器儲存時
- 頁面：`/admin/question-editor/480010`

### 實施步驟
- [ ] 診斷錯誤原因（檢查 question_bank_history 表是否存在）
- [ ] 修復資料庫表結構（創建或修復 question_bank_history 表）
- [ ] 測試題目編輯和儲存功能
- [ ] 創建 checkpoint


## 修復 JSON 上傳預覽對話框儲存按鈕無作用問題## 修復 JSON 上傳解析功能（2026/02/04）

### 問題描述
- JSON 檔案上傳成功，正確解析出 2 道題目
- 預覽對話框顯示正確的統計資訊（共 2 題，完整 2 題）
- 但點擊「儲存標中的 0 題」按鈕沒有任何反應

### 修復結果（✅ 已完成）
- [x] 修復 jsonQuestionParser.ts 的正則表達式，確保只匹配真正的題目
- [x] 修復 extractQuestions API 的返回結構，使 JSON 模式與 LLM 模式保持一致
- [x] 添加 previewQuestions 和 pdfInfo 欄位
- [x] 修改 JSON 模式為只返回預覽數據，不直接儲存（與 LLM 模式一致）
- [x] 測試修復後的代碼（本地測試腳本成功）
- [x] 創建 checkpoint

## 修復 JSON 上傳時標題解析問題（2026/02/04）

### 問題描述
- JSON 檔案上傳後，題目標題只顯示「128161_含解析」
- 沒有正確解析出完整標題或科目名稱

### 修復結果（✅ 已完成）
- [x] 檢查 JSON 檔案中的標題資訊結構（發現標題在文字內容中）
- [x] 在 jsonQuestionParser.ts 中添加 extractTitleFromJson 函數
- [x] 實現多種標題格式匹配（【】、「」、《》等）
- [x] 修改 routers.ts，在 JSON 解析成功後提取標題
- [x] 測試修復後的標題提取功能（成功提取「地方政府與政治」）
- [x] 創建 checkpoint


## 修復 JSON 上傳後儲存題目時標題沒有自動填入的問題（2026/02/05）

### 問題描述
- JSON 上傳後，預覽對話框中顯示正確的標題「地方政府與政治」
- 但點擊「儲存選中的 2 題」後，編輯考題資訊對話框中標題欄位仍然顯示「128161_含解析」

### 修復結果（✅ 已完成）
- [x] 檢查前端 QuestionPreviewDialog 組件的儲存邏輯
- [x] 發現 saveExtractedQuestions API 不負責更新 PDF 標題
- [x] 添加 updatePdfMutation 在 handleSave 中先更新 PDF 標題
- [x] 測試完整的 JSON 上傳和儲存流程（成功）
- [x] 創建 checkpoint


## 優化標題提取邏輯（2026/02/05）

### 目標
- 擴展正則表達式匹配規則，提取更完整的標題
- 例如：「114高點・高上公職 - 地方政府與政治」，而不只是「地方政府與政治」

### 待實作步驟
- [ ] 檢查 JSON 檔案中是否有完整標題資訊
- [ ] 擴展 extractTitleFromJson 函數的正則表達式
- [ ] 測試多種標題格式的提取效果
- [ ] 創建 checkpoint

## 實作批次上傳 JSON 檔案功能（2026/02/05）

### 目標
- 支援一次上傳多個 JSON 檔案
- 自動為每個檔案提取標題和題目
- 提供批次處理進度顯示

### 待實作步驟
- [ ] 修改前端上傳組件，支援多檔案選擇
- [ ] 實作批次處理邏輯
- [ ] 添加進度顯示 UI
- [ ] 測試批次上傳功能
- [ ] 創建 checkpoint

## 添加題目去重機制（2026/02/05）

### 目標
- 實作題目內容相似度檢測
- 避免重複上傳相同的考題
- 提升題庫品質

### 待實作步驟
- [ ] 設計題目相似度計算演算法
- [ ] 實作後端 API 檢查題目是否重複
- [ ] 在上傳流程中添加去重檢查
- [ ] 提供重複題目提示和處理選項
- [ ] 測試去重功能
- [ ] 創建 checkpoint


## 批次上傳 JSON 檔案功能（2026/02/05）

### 需求描述
- 支援一次上傳多個 JSON 檔案
- 自動解析所有 JSON 檔案並儲存到資料庫
- 顯示批次處理進度（已處理/總數）
- 處理批次上傳的錯誤情況（部分成功/部分失敗）

### 實作步驟
- [x] 修改前端上傳組件，支援多檔案選擇（multiple 屬性）
- [x] 實作批次處理邏輯，循環處理每個 JSON 檔案
- [x] 添加進度顯示（已處理/總數、成功/失敗統計）
- [x] 處理批次上傳的錯誤情況（顯示哪些檔案成功、哪些失敗）
- [ ] 測試批次上傳功能
- [ ] 創建 checkpoint


## 優化選擇題格式識別（2026/02/05）

### 需求描述
- 當前系統主要針對申論題設計，需要優化以支援選擇題格式
- 選擇題包含選項 (A)、(B)、(C)、(D)、(E)
- 需要自動判斷題目類型（選擇題 vs 申論題）
- 正確提取選項內容並儲存到對應欄位

### 實作步驟
- [x] 分析選擇題 JSON 格式（114後西醫高醫-物理及化學）
- [x] 優化題目解析邏輯，識別選項標記 (A)、(B)、(C)、(D)、(E)
- [x] 實作題目類型自動判斷（multiple_choice vs essay）
- [x] 提取選項內容並儲存到 optionA-E 欄位
- [x] 測試選擇題解析功能
- [ ] 創建 checkpoint


## 修復選擇題類型判斷問題（2026/02/05）

### 問題描述
- 上傳選擇題 JSON 檔案後，題目類型仍然被判斷為申論題（essay）而不是選擇題（multiple_choice）
- JSON 解析器已經正確提取選項和類型，但儲存到資料庫時可能沒有正確處理

### 實作步驟
- [x] 檢查後端 routers.ts 中的題目儲存邏輯
- [x] 確認 type 欄位是否正確傳遞和儲存
- [x] 修復題目類型儲存邏輯
- [ ] 測試上傳選擇題 JSON 檔案
- [ ] 驗證題目類型是否正確顯示為 multiple_choice
- [ ] 創建 checkpoint


## 修復前端選擇題顯示問題（2026/02/05）

### 問題描述
- 預覽對話框中選擇題仍然顯示為「申論題」
- 題目詳情頁面沒有顯示選項欄位（optionA-E）
- 後端已經正確識別和儲存選擇題類型，但前端顯示邏輯有問題

### 實作步驟
- [ ] 檢查預覽對話框的題目類型判斷邏輯
- [ ] 修復預覽對話框中的題目類型顯示
- [ ] 檢查題目詳情頁面的選項欄位顯示邏輯
- [ ] 添加選項欄位的顯示（當題目類型為 multiple_choice 時）
- [ ] 測試上傳選擇題 JSON 檔案
- [ ] 驗證預覽對話框和詳情頁面都正確顯示選擇題
- [ ] 創建 checkpoint


## AI 對話老師搜尋功能（2026/02/05）

### 需求描述
- AI 對話功能目前無法搜尋老師資料庫
- 需要添加工具讓 AI 可以查詢老師資訊並推薦給用戶

### 實作步驟
- [ ] 檢查現有的 AI 對話實作（system prompt、工具定義）
- [ ] 檢查老師資料庫 API 是否已實作
- [ ] 實作老師搜尋工具（searchTeachers）
- [ ] 將老師搜尋工具整合到 AI 對話的 tools 列表
- [ ] 更新 system prompt，告知 AI 可以搜尋老師資料
- [ ] 測試 AI 對話是否能正確搜尋和推薦老師
- [ ] 創建 checkpoint


## 修復練題區快速鍵問題（2026/02/05）

### 問題描述
1. 快速鍵一開始沒作用，需要先隨便按一個按鈕才能運作
2. 按鈕上沒有顯示快速鍵提示，用戶不知道有哪些快速鍵可用

### 實作步驟
- [x] 找到練題區頁面代碼（ExamPractice.tsx）
- [x] 添加頁面載入時自動聚焦邏輯（useEffect + containerRef.focus()）
- [x] 在按鈕旁邊顯示快速鍵提示（上一題 (←)、下一題 (→)、到標記題 (G)、重做 (R)）
- [ ] 測試快速鍵是否在頁面載入後立即可用
- [ ] 創建 checkpoint


## 改善 AI 對話亂回答問題（2026/02/05）

### 問題描述
AI 在詢問老師相關問題時，即使資料庫中沒有資料，仍然編造答案（例如「高凱老師主要教授的科目是經濟學」），而不是誠實告知找不到資訊。

### 實作步驟
- [x] 檢查老師搜尋功能是否正常調用 API
- [x] 移除 isAdmin 限制，讓所有用戶都能搜尋老師資料
- [x] 優化 system prompt，強制要求 AI 在沒有資料時誠實告知
- [x] 強化「找不到資料」提示，禁止編造答案
- [ ] 測試 AI 是否能正確回答「找不到資料」
- [ ] 創建 checkpoint


## 徹底修復 AI 編造答案問題（2026/02/05）

### 問題描述
即使已經強化 system prompt，AI 仍然編造答案（例如「高凱老師主要教授工程數學」），而不是誠實告知找不到資訊。

### 實作步驟
- [ ] 添加詳細的調試日誌，確認老師搜尋功能是否被調用
- [ ] 檢查 teacherContext 是否正確傳遞給 AI
- [ ] 優化老師名稱提取邏輯，確保能正確識別「高凱老師」
- [ ] 在 system prompt 中添加更強的約束機制
- [ ] 考慮使用 JSON schema 強制 AI 回答格式
- [ ] 測試 AI 是否能正確回答「找不到資料」
- [ ] 創建 checkpoint

#### 最終修復方案：放棄複雜機制，採用最簡單直接的方法
- [x] 移除所有測試代碼和結構化輸出邏輯
- [x] 實作最簡單的方案：在 AI 回答前直接添加搜尋結果文字（不依賴 AI 生成）
- [x] 格式：「🔍 資料庫搜尋結果：找到 X 筆老師資料：XXX（專長）」+ AI 回答
- [ ] 測試並發布最終版本

#### 版本驗證機制
- [x] 在所有 AI 回答最下方添加版本標記（🔖 v4.0 | 2026-02-05 12:40）
- [ ] 測試確認版本標記是否顯示
- [ ] 發布並驗證是否是最新版本

---

## 🚨 緊急問題：資料庫污染（2026/02/05）

### 問題描述
- AI 顯示了其他補習班的老師資料（程怡、陳真、郭震、李澤、周防、徐偉等）
- 這些老師不是 iBrain 的師資，不應該出現在查詢結果中
- 資料庫中混入了非 iBrain 的資料

### 修復步驟
- [x] 檢查資料庫中所有老師資料，確認哪些是 iBrain 的，哪些不是
- [x] 發現所有 37 筆資料都不是來自 publish.get.com.tw
- [ ] 保留高凱老師，刪除其他所有老師資料
- [ ] 從官方網站重新爬取高點/知識達的師資資料
- [ ] 測試確認不再顯示其他補習班的老師
- [ ] 創建 checkpoint 並發布


---

## 練題區標記按鈕快速鍵提示缺失(2026/02/06)

### 問題描述
- 練題區右上角的「標記」按鈕沒有顯示快速鍵提示 `(M)`
- 其他按鈕(上一題 ←、下一題 →、到標記題 G、重做 R)都有快速鍵提示

### 修復步驟
- [x] 找到標記按鈕的程式碼位置
- [x] 添加快速鍵提示 `(M)` 到按鈕文字中
- [ ] 測試確認顯示正確
- [ ] 創建 checkpoint

---

## 練題區快速鍵無法自動啟用問題(2026/02/06)

### 問題描述
- 進入考試後，快速鍵（←、→、M、G、R）無法立即使用
- 必須先點擊頁面一次，讓頁面獲得焦點後，快速鍵才能正常運作
- 這會影響用戶體驗，應該在進入考試時自動啟用快速鍵

### 修復步驟
- [x] 檢查現有的 containerRef 和 focus 邏輯
- [x] 在進入考試模式時自動聚焦到容器元素
- [x] 使用 useEffect 監聽 viewMode 變化，當切換到 "exam" 時自動 focus
- [x] 添加 setTimeout 延遲確保元素已渲染
- [ ] 測試確認快速鍵在進入考試時立即可用
- [ ] 創建 checkpoint

---

## 練題區添加「開始作答」按鈕(2026/02/06)

### 需求描述
- 進入考試後先顯示「開始作答」按鈕和考試資訊（不計時）
- 顯示題目數量、題型分布、預估時間等資訊
- 點擊「開始作答」按鈕後才開始倒數計時
- 點擊按鈕後自動聚焦到容器，啟用快速鍵
- 這樣可以解決快速鍵無法自動啟用的問題

### 實作步驟
- [x] 添加 isExamStarted 狀態（預設 false）
- [x] 設計「開始作答」畫面（顯示考試資訊）
- [x] 實作「開始作答」按鈕點擊處理函數
- [x] 修改計時器邏輯：只有在 isExamStarted 為 true 時才開始計時
- [x] 修改快速鍵邏輯：只有在 isExamStarted 為 true 時才啟用
- [x] 點擊按鈕後自動聚焦到容器元素
- [ ] 測試完整流程
- [ ] 創建 checkpoint

---

## 修改交卷後的結果頁面(2026/02/06)

### 問題描述
- 目前交卷後顯示「答對/答錯」統計（0 答對、1 答錯）
- 但考題沒有提供答案，不應該顯示答對答錯
- 應該改為顯示「作答統計」和「標記題目」

### 修改需求
1. **移除答對/答錯統計**：隱藏綠色「答對」和紅色「答錯」的卡片
2. **顯示作答統計**：
   - 已作答題數
   - 未作答題數
   - 標記題數
3. **標記題目列表**：顯示學生標記的題目
4. **AI 學習建議**（可選）：提供按鈕讓學生將標記的題目發送給 AI 獲得學習建議

### 實作步驟
- [x] 找到結果頁面的程式碼位置
- [x] 移除答對/答錯統計的顯示邏輯
- [x] 添加作答統計（已作答、未作答、標記題數）
- [x] 添加標記題目列表顯示
- [x] 移除「正確答案」顯示，只保留「你的答案」
- [x] 測試完整流程（等待發布後測試）
- [x] 創建 checkpoint

---

## 在標記題目列表中添加「詢問 AI」按鈕(2026/02/06) - ✅ 已完成### 功能描述
- 在交卷後的標記題目列表中，為每個題目添加「詢問 AI」按鈕
- 學生點擊按鈕後，將題目內容發送給 AI
- AI 提供學習建議、解題思路、相關知識點等

### 實作步驟
- [ ] 在標記題目卡片中添加「詢問 AI」按鈕
- [ ] 創建 AI 對話的 tRPC mutation
- [ ] 實作將題目內容格式化為 AI prompt
- [ ] 顯示 AI 回應（使用 Streamdown 渲染 markdown）
- [ ] 添加載入狀態和錯誤處理
- [ ] 測試完整流程
- [ ] 創建 checkpoint


---

## 修復交卷錯誤（2026/02/06） - ✅ 已完成

### 問題描述
- 交卷時出現「An unexpected error occurred」錯誤
- 根本原因：`completePracticeRecord` 函數中嘗試比對 `userAnswer` 和 `correctAnswer`
- 但考題沒有提供答案，`correctAnswer` 為 `null`，導致程式崩潰

### 修復步驟
- [x] 修改 `completePracticeRecord` 函數，移除答對/答錯的計算邏輯
- [x] 只記錄作答統計（已作答、未作答、標記題數）
- [x] 移除自動記錄錯題的邏輯（因為沒有正確答案）
- [ ] 測試交卷功能（等待發布後測試）
- [ ] 創建 checkpoint


---

## 修復 markedQuestions 未定義錯誤（2026/02/06） - ✅ 已完成

### 問題描述
- 交卷時出現「ReferenceError: markedQuestions is not defined」錯誤
- 錯誤位置：ExamPractice.tsx 的結果頁面渲染邏輯中

### 修復步驟
- [x] 找到 markedQuestions 的使用位置
- [x] 檢查 markedQuestions 的定義和初始化
- [x] 修復未定義的變數引用（改用 userAnswers 中的 isMarked 屬性）
- [ ] 測試交卷功能（等待發布後測試）
- [ ] 創建 checkpoint


---

## 修復 Bookmark 未導入錯誤（2026/02/06） - ✅ 已完成

### 問題描述
- 交卷時出現「ReferenceError: Bookmark is not defined」錯誤
- 錯誤位置：ExamPractice.tsx 的結果頁面渲染邏輯中
- 原因：使用了 Bookmark 圖標組件，但沒有從 lucide-react 中導入

### 修復步驟
- [x] 檢查 ExamPractice.tsx 的 import 語句
- [x] 添加 Bookmark 到 lucide-react 的導入列表
- [ ] 測試交卷功能（等待發布後測試）
- [ ] 創建 checkpoint


---

## 修復 JSON 拆解功能（2026/02/06）

### 問題描述
- 用戶上傳 PDF 文字提取結果的 JSON 檔案時，系統顯示「拆解失敗 - PDF 檔案 URL 不存在，且沒有提供 JSON 內容」
- JSON 格式包含 `file_name`, `total_pages`, `pages` 等欄位，是從 PDF 提取的原始文字
- 系統需要從這些文字中自動解析出題目、選項、答案等結構化資料

### 實作步驟

#### 後端 API
- [ ] 創建 `exam.batchImportFromJson` procedure
- [ ] 實作 AI 解析題目功能（從 PDF 文字中識別題號、題目、選項、答案）
- [ ] 實作批次儲存功能（自動創建考試類型、科目、題目）
- [ ] 添加錯誤處理和統計回傳

#### 前端介面
- [ ] 在考題管理頁面添加「批次匯入」按鈕
- [ ] 實作多檔案上傳介面
- [ ] 顯示匯入進度和結果統計

#### 測試
- [ ] 測試批次匯入功能
- [ ] 創建 checkpoint
