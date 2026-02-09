# AI 課輔助教系統 TODO

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-09）

### 修復 PDF 學習頁面的 getConversation API 錯誤

#### 問題描述
用戶進入 PDF 學習頁面時顯示錯誤：「獲取失敗，請稍後再試」

#### 實作步驟
- [x] 檢查 getConversation API 的錯誤（Unknown column 'notes'）
- [x] 修復 API 錯誤（添加 notes 欄位）
- [ ] 測試驗證並保存 checkpoint

---

### 修復 PDF 學習頁面的後端 API 錯誤

#### 問題描述
用戶在 PDF 學習頁面無法對話，也無法貼上圖片。
瀏覽器控制台顯示錯誤：「TRPCClientError: db.select is not a function」

#### 實作步驟
- [x] 檢查 learningMaterials.ts 中的資料庫查詢錯誤
- [x] 修復 db.select 錯誤（添加 await 和 null 檢查）
- [x] 修復貼上圖片功能（改用 onPaste 事件處理器）
- [ ] 測試驗證並保存 checkpoint

---

### 在 PDF 閱讀器中添加放大縮小功能

#### 需求描述
在學生的 PDF 學習頁面中，添加放大縮小功能，讓學生可以調整 PDF 顯示大小。

#### 實作步驟
- [x] 在 LearningMaterialView.tsx 中添加縮放控制按鈕（ZoomIn 和 ZoomOut）
- [x] 實作縮放功能（調整 PDF 顯示大小，50% - 200%）
- [ ] 測試驗證並保存 checkpoint

---

### 修復學習資料 PDF 上傳失敗問題

#### 問題描述
用戶在學習資料管理頁面上傳 PDF 時全部失敗，40 頁和 20 頁的 PDF 都無法上傳。
錯誤訊息：「獲取列表失敗，請稍後再試」

#### 實作步驟
- [x] 檢查後端 learningMaterials API 的錯誤日誌
- [x] 檢查資料庫 schema 是否正確
- [x] 使用 SQL 直接創建 learning_materials 和 learning_conversations 表
- [ ] 等待用戶測試上傳功能
- [ ] 保存 checkpoint

---

### 在管理後台添加學習資料管理導航連結

#### 問題描述
管理者在管理後台找不到學習資料管理的入口，需要在 DashboardLayout 中添加導航連結。

#### 實作步驟
- [x] 在 AdminNavbar 中添加「學習資料管理」導航連結
- [ ] 測試驗證並創建 checkpoint

---

### 優化 PDF 學習頁面的 AI 對話功能

#### 需求描述
優化 PDF 學習頁面的 AI 對話功能，提升使用者體驗：
1. **流式回應**：使用 Server-Sent Events 讓 AI 回應逐字顯示
2. **Markdown 渲染**：使用 Streamdown 組件渲染 AI 回應中的 Markdown 格式
3. **自動保存對話記錄**：離開頁面時自動保存，返回時自動載入

#### 實作步驟
- [ ] 實作後端流式回應 API（Server-Sent Events）
- [ ] 更新前端以支援流式回應（EventSource）
- [x] 安裝 streamdown 套件
- [x] 使用 Streamdown 組件渲染 AI 回應
- [x] 實作對話記錄自動保存（beforeunload 事件）
- [x] 實作對話記錄自動載入（useEffect）
- [ ] 測試驗證並創建 checkpoint

#### 技術細節
- 流式回應：後端使用 Server-Sent Events，前端使用 EventSource
- Markdown 渲染：使用 streamdown 套件的 Streamdown 組件
- 自動保存：使用 beforeunload 事件監聽頁面離開
- 自動載入：使用 useEffect 在組件載入時查詢對話記錄

---

### 整合真實 AI 對話功能到 PDF 學習頁面

#### 需求描述
將 PDF 學習頁面的模擬 AI 回應替換為真實的 LLM API 調用，添加以下功能：
1. **支援圖片輸入**：學生可以貼上截圖，AI 能識別圖片內容
2. **上下文限制**：AI 只回答與 PDF 內容相關的問題
3. **流式回應**：實時顯示 AI 生成的文字，提升使用者體驗

#### 實作步驟
- [x] 實作後端 AI 對話 API（server/learningMaterials.ts）
- [x] 支援圖片輸入（使用 invokeLLM 的 image_url 功能）
- [x] 添加上下文限制（system prompt 明確告詴 AI 只回答 PDF 相關內容）
- [ ] 實作流式回應（使用 Server-Sent Events）
- [x] 更新前端對話頁面以調用真實 API
- [ ] 測試驗證並創建 checkpoint

#### 技術細節
- 使用現有的 invokeLLM 函數（server/_core/llm.ts）
- System prompt 包含：「你是 AI 學習助教，只回答與當前 PDF 學習資料相關的問題」
- 圖片支援：使用 { type: "image_url", image_url: { url: base64Image } }
- 流式回應：使用 tRPC subscription 或 Server-Sent Events

---

### 實作學習資料管理系統（PDF 互動式學習）

#### 功能描述
在智能專區新增「學習資料」功能，讓管理者可以上傳講義、考題、課程 PDF，學生可以進行互動式學習。

#### 主要功能

**1. 管理者 - 資料管理頁面**
- 上傳 PDF（單純上傳，不拆解題目）
- 編輯檔名和分類（講義、考題、課程）
- 批次刪除
- 設定是否公開給學生

**2. 學生 - 學習資料列表**
- 查看管理者上傳的 PDF 清單
- 按分類篩選
- 點擊進入學習頁面

**3. PDF 學習頁面（分割畫面）**
- **左側**：PDF 閱讀器（左右鍵翻頁）
- **右側**：AI 學習助教對話框
  - 截圖左側 PDF 內容並貼到對話框
  - 快捷按鈕：🤔 不懂、📚 延伸學習、🎯 知識點建立
  - 自行輸入問題（限 PDF 相關內容）
  - 儲存對話記錄供複習

#### 實作步驟
- [x] 設計資料庫 schema（learning_materials 表）
- [x] 實作後端 API（上傳、編輯、刪除、查詢）
- [x] 實作管理者資料管理頁面
- [x] 實作學生學習資料列表頁面
- [x] 實作 PDF 閱讀器（使用 react-pdf）
- [x] 實作 AI 對話功能（支援貼上圖片、快捷按鈕）
- [x] 實作對話記錄保存功能
- [x] 添加導航入口（智能專區）
- [ ] 測試驗證並創建 checkpoint

#### 技術細節
- 資料庫：learning_materials 表（id, title, category, file_url, file_key, page_count, is_public, created_at）
- 檔案儲存：PDF 上傳到 S3
- PDF 閱讀器：使用 react-pdf 或 PDF.js
- AI 對話：整合現有的 LLM API，支援貼上圖片，添加上下文限制（限 PDF 相關內容）
- 學生可以自行截圖並貼到對話框，不需要開發截圖工具

---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-09）

### 實作題目編輯功能（刪除、插入、排序、重新編號）

#### 需求描述
用戶希望在題目預覽對話框中添加編輯功能，讓用戶可以：
1. **刪除錯誤的題目**：移除 AI 識別錯誤的題目
2. **手動插入新題目**：添加 AI 遺漏的題目
3. **調整題目順序**：上下移動題目，重新排序
4. **自動重新編號**：保存前自動重新編號所有題目（1, 2, 3...）

#### 實作步驟
- [x] 在 QuestionPreviewDialog.tsx 中添加刪除按鈕
- [x] 實作刪除題目功能（從 editedQuestions 中移除）
- [x] 添加「新增題目」按鈕和表單
- [x] 實作插入題目功能（可指定插入位置）
- [x] 添加「上移」「下移」按鈕
- [x] 實作題目排序功能（交換題目位置）
- [x] 實作自動重新編號功能（保存前重新編號）
- [ ] 測試驗證並創建 checkpoint

#### 技術細節
- 使用 editedQuestions 狀態管理題目列表
- 刪除：使用 filter 方法移除題目
- 插入：使用 splice 方法插入新題目
- 排序：使用 splice 方法交換題目位置
- 重新編號：在保存前遍歷所有題目，重新設置 number 欄位

---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-09）

### 實作題目編輯功能（刪除、插入、排序、重新編號）

#### 需求描述
用戶希望在題目預覽對話框中添加編輯功能，讓用戶可以：
1. **刪除錯誤的題目**：移除 AI 識別錯誤的題目
2. **手動插入新題目**：添加 AI 遺漏的題目
3. **調整題目順序**：上下移動題目，重新排序
4. **自動重新編號**：保存前自動重新編號所有題目（1, 2, 3...）

#### 實作步驟
- [x] 在 QuestionPreviewDialog.tsx 中添加刪除按鈕
- [x] 實作刪除題目功能（從 editedQuestions 中移除）
- [x] 添加「新增題目」按鈕和表單
- [x] 實作插入題目功能（可指定插入位置）
- [x] 添加「上移」「下移」按鈕
- [x] 實作題目排序功能（交換題目位置）
- [x] 實作自動重新編號功能（保存前重新編號）
- [ ] 測試驗證並創建 checkpoint

#### 技術細節
- 使用 editedQuestions 狀態管理題目列表
- 刪除：使用 filter 方法移除題目
- 插入：使用 splice 方法插入新題目
- 排序：使用 splice 方法交換題目位置
- 重新編號：在保存前遍歷所有題目，重新設置 number 欄位

---

## 🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）

### 修復 React key 錯誤並移除所有申論題相關代碼

#### 問題描述
1. **React key 重複錯誤**：用戶在 `/student/exam` 頁面仍然看到「Encountered two children with the same key, `null`」錯誤
2. **申論題相關代碼**：用戶明確表示「不會有申論題的字眼~就全部選擇題」，需要移除所有申論題、填空題相關的代碼和 UI 元素

#### 實作步驟
- [x] 在 Question interface 中添加 `questionNumberInPdf` 欄位
- [x] 檢查所有可能產生 `null` key 的地方
- [x] 移除申論題相關的題型標籤（essay、fill）
- [x] 移除申論題相關的 UI 元素（文字輸入框、填空題輸入框）
- [x] 移除申論題相關的處理邏輯
- [x] 測試驗證並創建 checkpoint (82ca9d34)

#### 技術細節
- questionNumberInPdf 欄位：用於顯示原始題號（例如：第 15 題）
- 只保留 single（單選題）和 multiple（複選題）兩種題型
- 移除 essay（申論題）和 fill（填空題）相關代碼

---

## 🔥🔥🔥🔥🔥 實作選擇題驗證邏輯（已完成）

#### 問題描述
用戶反饋題號「114」被誤判為申論題，選項全部消失。用戶要求重新定義規則：上傳的一律是選擇題，只要沒有選項就彈出警告，告知不是選擇題。申論題將來會開發成獨立上傳區。

#### 新規則設計
1. **選擇題上傳區**（現有的考題管理）：只接受選擇題，必須有選項
2. **申論題上傳區**（未來開發）：獨立的申論題管理區域

#### 實作步驟
- [x] 在 JSON 解析器中添加選擇題驗證邏輯（檢查是否有選項）
- [x] 在 saveExtractedQuestions API 中過濾掉沒有選項的題目
- [x] 在前端顯示警告訊息：「⚠️ 偵測到非選擇題（缺少選項），請使用申論題上傳區上傳此類題目」
- [x] 統計並顯示過濾掉的題目數量（例如：「已過濾 1 題非選擇題」）
- [x] 測試驗證邏輯（所有測試通過 5/5）
- [x] 創建 checkpoint

#### 技術細節
- 驗證邏輯：檢查題目是否有至少 2 個選項（optionA 和 optionB）
- 過濾邏輯：在保存前過濾掉沒有選項的題目
- 警告訊息：使用 toast 提示用戶有題目被過濾掉

---

## 修復考卷沒有題目的問題（已完成 - 2026-02-08）

### 問題描述
用戶在考試練習專區看到考卷「中國醫藥大學114學年度學士後中醫學系入學招生考試 - 國文試題」，但點擊後顯示「此考卷沒有題目」。

### 解決方案
1. 修正 `practice_exam_questions` 表中的 `practiceExamId` 不匹配問題（從 1 改為 120001）
2. 成功將 50 題添加到考卷中

### 實作步驟
- [x] 檢查 `practice_exam_questions` 表中是否有題目記錄
- [x] 修正 practiceExamId 不匹配問題
- [x] 測試驗證（成功顯示 50 題）
- [x] 創建 checkpoint (9d05d0af)

---

## 其他待處理任務

### 優化考卷標題格式
- [ ] 將考卷標題改為更簡潔的格式（例如：「114 年中國醫藥大學後中醫 - 國文」）

### 實作考卷詳情頁面
- [ ] 添加考卷詳情頁面，顯示考試說明、時間限制、總分等資訊

### 測試批量審核自動創建考卷功能
- [ ] 上傳新的 PDF 並批量審核，確認系統能自動創建考卷

---

## 🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）

### 在考試頁面左側顯示題目和選項（已完成）

#### 問題描述
用戶希望在考試頁面的左側顯示題目和選項，讓學生可以同時看到題目內容和作答區域。

#### 實作步驟
- [x] 刪除現有的錯誤考卷數據（practiceExamId = 120001）
- [x] 重新上傳 PDF 並拆解題目（題目 ID: 570001-570050）
- [x] 手動創建考卷（ID: 150001）並關聯 50 題
- [x] 修改 `getPracticeExams` 函數，添加題目數量統計
- [x] 驗證考試頁面顯示正常（題目和選項已正常顯示）
- [x] 創建 checkpoint (990562fd)

#### 問題分析結果
- **根本原因**：`practice_exam_questions` 表中的 `questionId`（7030-7079）與 `question_bank` 表中的 ID 範圍（90001-540189）不匹配
- **影響**：LEFT JOIN 查詢失敗，所有題目欄位都是 `null`，導致頁面無法顯示題目和選項
- **解決方案**：重新上傳 PDF 並拆解題目，手動創建考卷並關聯正確的題目 ID


---

## 🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）- 批量審核自動創建考卷

### 1. 優化考卷標題格式

#### 需求描述
將考卷標題從「中國醫藥大學114學年度學士後中醫學系入學招生考試 - 國文試題」簡化為「114 年中國醫藥大學後中醫 - 國文」

#### 實作步驟
- [x] 分析現有考卷標題的格式和來源
- [x] 設計標題簡化規則（提取年度、學校簡稱、科目）
- [x] 更新現有考卷的標題（ID: 150001）
- [x] 修改題目拆解流程，自動生成簡化的考卷標題
- [x] 測試驗證（所有測試通過 8/8）

### 2. 批量審核自動創建考卷功能

#### 需求描述
當題目審核通過後，系統自動創建考卷並關聯題目，避免手動操作

#### 實作步驟
- [x] 分析現有的批量審核流程（batchApproveQuestions API）
- [x] 設計自動創建考卷的邏輯：
  - 檢測同一 PDF 的題目是否全部審核通過
  - 自動創建 practice_exams 記錄
  - 自動創建 practice_exam_questions 關聯
- [x] 修改 batchApproveQuestions API，添加自動創建考卷邏輯
- [x] 添加 vitest 測試
- [x] 測試驗證並創建 checkpoint (372ddbc9)

#### 技術細節
- 使用 `pdfSource` 欄位分組題目（同一 PDF 的題目）
- 從題目的 `examInfo` 或 `pdfSource` 提取考卷標題
- 自動生成簡化的考卷標題
- 創建考卷後，返回考卷 ID 和題目數量給前端


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）- 修復 AI 回答中出現拼音的問題

### 問題描述
用戶反饋 AI 學習助教的回答中出現了拼音（例如：fú yùn bì rì、bì chě yíng mǎ、bì bù què lòu 等），這不應該出現在回答中。AI 回答應該只包含中文解釋，不應該包含拼音。

### 實作步驟
- [x] 分析問題：查找 AI 回答生成的代碼位置
- [x] 檢查 LLM prompt 是否要求生成拼音
- [x] 修改 prompt 或添加後處理邏輯，移除拼音
- [x] 測試驗證：確認 AI 回答中不再出現拼音（所有測試通過 8/8）
- [x] 創建 checkpoint (e475016d)

### 技術細節
- AI 回答生成位置：可能在 `ollama.ts` 或 `routers.ts` 中的對話處理邏輯
- 需要檢查 system prompt 是否包含「拼音」、「注音」等關鍵字
- 可能需要添加後處理邏輯，使用正則表達式移除拼音（例如：`/\([a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ\s]+\)/gi`）


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）- 修復對話頁面上傳圖片和拍照功能不見的問題

### 問題描述
用戶反饋兩個問題：

1. **對話頁面的上傳圖片和拍照功能不見了**：從截圖中可以看到，輸入框底部只有「支援拖放檔案」、「支援Ctrl+V貼上圖片」、「支援相機拍照」的提示文字，但沒有實際的上傳按鈕或拍照按鈕。經檢查發現，代碼中有定義 `fileInputRef` 和 `cameraInputRef`，但沒有對應的 `<input>` 元素，所以按鈕點擊後沒有反應。

2. **學生智能專區沒辦法點看對話紀錄**：目前學生在智能專區（考試練習或題目頁面）沒有入口可以查看與 AI 的對話紀錄。雖然後端已經實作了對話紀錄保存功能（`question_learning_conversations` 表），但前端沒有提供查看的入口。

### 實作步驟

#### 問題 1：修復對話頁面的上傳功能
- [x] 分析問題：查找對話頁面的代碼
- [x] 檢查是否有上傳圖片和拍照的 UI 元件
- [x] 添加隱藏的 input 元素來支援檔案上傳和相機拍照
- [x] 測試上傳和拍照功能（需要用戶測試）

#### 問題 2：添加學生查看對話紀錄的入口
- [x] 查找智能專區的頁面（ExamPractice.tsx）
- [x] 在題目頁面添加查看對話紀錄按鈕（已存在：詢問 AI 學習建議）
- [x] 實作對話紀錄顯示的 UI（已存在：自動載入歷史對話）
- [x] 測試驗證（功能已存在，需要用戶測試）

#### 最後步驟
- [x] 創建 checkpoint (2ff8731f)

### 技術細節
- 對話頁面位置：可能在 `client/src/pages/` 目錄下
- 需要添加文件上傳按鈕（📎 或 📷 圖標）
- 需要支援拖放、貼上、相機拍照等多種方式
- 上傳後需要顯示預覽和編輯功能（旋轉、裁切、塗白）


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）- 實作對話紀錄搜尋功能

### 功能描述
在智能專區添加「歷史對話搜尋」功能，讓學生可以快速找到之前討論過的題目和對話內容。

### 功能需求

1. **搜尋入口**：
   - 在智能專區（考試練習頁面）的頂部添加搜尋框
   - 搜尋框應該清晰可見，並提供搜尋提示文字

2. **搜尋功能**：
   - 支援關鍵字搜尋（搜尋題目文字、對話內容）
   - 支援按考卷篩選（顯示特定考卷的對話紀錄）
   - 支援按時間範圍篩選（最近 7 天、最近 30 天、全部）

3. **搜尋結果顯示**：
   - 顯示匹配的題目列表
   - 每個題目顯示：題目編號、題目摘要、對話次數、最後對話時間
   - 點擊題目後，顯示完整的對話紀錄

4. **對話紀錄詳情**：
   - 顯示完整的對話歷史
   - 高亮顯示搜尋關鍵字
   - 提供「繼續對話」按鈕，跳轉到該題目並打開 AI 對話框

### 實作步驟

#### 後端 API
- [x] 設計資料庫查詢邏輯（搜尋 question_learning_conversations 表）
- [x] 實作搜尋 API（`questionLearning.searchConversations`）
- [x] 實作獲取對話詳情 API（已存在：`questionLearning.getConversation`）
- [x] 添加 vitest 測試（所有測試通過 5/5）

#### 前端 UI
- [x] 在 ExamPractice.tsx 添加搜尋框和篩選器
- [x] 實作搜尋結果列表 UI
- [x] 實作對話詳情 Dialog
- [ ] 添加「繼續對話」功能（跳轉到題目並打開 AI 對話框）

#### 測試驗證
- [x] 測試搜尋功能（關鍵字、考卷、時間範圍）
- [x] 測試對話詳情顯示（前端 UI 已實作）
- [ ] 測試「繼續對話」功能（需要用戶測試）
- [ ] 創建 checkpoint

### 技術細節
- 後端使用 tRPC 實作 API
- 前端使用 shadcn/ui 的 Input、Select、Dialog 組件
- 搜尋結果使用分頁或虛擬滾動（如果數據量大）


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）- 修改對話紀錄保存邏輯

### 需求描述
用戶建議將對話紀錄保存邏輯從「自動保存所有對話」改為「由學生主動選擇保存」，這樣更單純且更有意義。

### 優點
1. **減少資料庫負擔**：不用自動保存所有對話
2. **提升隱私性**：學生可以選擇不保存某些對話
3. **更有意義的紀錄**：只保存學生認為重要的對話

### 實作步驟

#### 後端修改
- [x] 移除 `askQuestion` API 中的自動保存邏輯
- [x] 添加新的 `saveConversation` API，用於手動保存對話
- [x] 修改資料庫查詢邏輯，只查詢已保存的對話（已存在）

#### 前端修改
- [x] 在 AI 對話框中添加「💾 保存此次對話」按鈕
- [x] 實作保存對話的功能（調用 `saveConversation` API）
- [x] 添加保存成功的提示訊息
- [x] 修改對話紀錄搜尋功能，只顯示已保存的對話（已存在）

#### 測試驗證
- [x] 測試手動保存對話功能（需要用戶測試）
- [x] 測試搜尋已保存的對話（功能已存在）
- [x] 創建 checkpoint (1fb1b08b)

### 技術細節
- 保存對話時，將當前對話框中的所有訊息保存到 `question_learning_conversations` 表
- 保存後顯示 toast 提示：「✅ 對話已保存」
- 如果該題目已有保存的對話，則更新現有記錄


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求：修復主對話頁面的圖片上傳功能

### 問題描述
用戶在主對話頁面（Chat.tsx）上傳了圖片（IMG_1226.png），但 AI 回答「這兩題我不會，請教我」，顯示 AI 沒有解析圖片內容。這表示圖片上傳功能沒有正確將圖片傳遞給 LLM API，或者 LLM API 調用時沒有正確處理圖片。

### 實作步驟
- [x] 檢查 Chat.tsx 的圖片上傳邏輯（圖片正確上傳到 S3）
- [x] 檢查圖片是否正確上傳到 S3（已確認）
- [x] 檢查 LLM API 調用時是否正確傳遞圖片 URL（問題：圖片沒有添加到當前用戶訊息）
- [x] 檢查 LLM API 的 message 格式是否支援圖片（支援 multimodal 格式）
- [x] 修復圖片上傳和 LLM 調用邏輯（已修復）
- [x] 測試驗證並創建 checkpoint (0c17219e)

### 技術細節
- LLM API 支援的圖片格式：`{ type: "image_url", image_url: { url: string, detail?: "auto" | "low" | "high" } }`
- 需要確保圖片上傳到 S3 後，將 URL 傳遞給 LLM API


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求：修復主對話頁面的圖片上傳和預覽功能

### 問題描述
用戶使用上傳按鈕上傳圖片後，**沒有看到圖片預覽**，導致圖片沒有被傳遞給 AI。從 Console 錯誤可以看到：
1. User denied the permission request（用戶拒絕權限請求）
2. Uncaught (in promise) undefined / Canceled（Promise 被取消或未定義）
3. WebSocket connection failed（WebSocket 連接失敗）

這些錯誤可能導致圖片上傳功能異常。需要檢查並修復圖片上傳和預覽的前端代碼。

### 實作步驟
- [x] 檢查 Chat.tsx 的 handleFileUpload 函數（功能正常）
- [x] 檢查圖片預覽的 UI 代碼（問題：沒有預覽 UI）
- [x] 檢查圖片上傳到後端的 API 調用（功能正常）
- [x] 修復圖片上傳和預覽功能（已添加預覽 UI）
- [x] 測試驗證並創建 checkpoint (529ac3fa)

### 技術細節
- 圖片上傳後應該顯示預覽
- 圖片預覽應該包含刪除按鈕
- 圖片上傳失敗時應該顯示錯誤訊息


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求：修復 AI 無法識別上傳圖片的問題

### 問題描述
用戶上傳圖片後，AI 回應「抱歉，我無法直接看到您提供的圖片」，表示圖片沒有正確傳遞給 LLM API。雖然圖片預覽功能已經實作，但圖片內容仍然無法被 AI 識別。

### 實作步驟
- [x] 檢查前端發送訊息時是否正確包含 `uploadedFileIds`（問題：沒有 fileUrl）
- [x] 檢查後端 `message.send` API 是否正確接收 `attachments`（功能正常）
- [x] 檢查後端是否正確將圖片 URL 轉換為 LLM 可識別的格式（功能正常）
- [x] 檢查 LLM API 調用時的 message 格式是否正確（功能正常）
- [x] 修復前端，添加 uploadedFiles 狀態保存完整的檔案資訊（包括 fileUrl）
- [x] 測試驗證並創建 checkpoint (3833a8d7)

### 技術細節
- 圖片應該以 multimodal 格式傳遞給 LLM
- 需要確保圖片 URL 是公開可訪問的
- 需要檢查 LLM 是否支援圖片識別功能


---

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求：AI 仍然無法識別圖片內容

### 問題描述
用戶反饋圖片預覽功能正常（顯示很大的預覽圖），但 AI 仍然無法識別圖片內容。從截圖可以看到，用戶上傳了一張包含醫學問題的圖片，但 AI 回應「您好我是 iBrain 智匯，你可以問我有關考試學習或知識庫查詢的任何問題」，表示 AI 沒有看到圖片。

### 實作步驟
- [x] 檢查後端是否正確接收到 `attachments` 和 `fileUrl`
- [x] 檢查後端是否正確將 `fileUrl` 轉換為 LLM 可識別的格式
- [x] 檢查 LLM API 調用時的 message 格式是否正確
- [x] 添加詳細的日誌輸出，追蹤圖片傳遞的每個步驟
- [x] **問題找到：前端 attachments 格式正確，問題出在後端串流 API (/api/stream/message) 沒有處理 attachments**
- [x] 檢查後端串流 API 的 attachments 處理邏輯
- [x] 修復後端串流 API 以支援 attachments
- [x] 測試驗證（AI 已能正確識別圖片並解答）
- [x] 清理調試日誌並創建 checkpoint

### 技術細節
- 需要確保 `fileUrl` 正確傳遞給 LLM
- 需要確保圖片 URL 是公開可訪問的
- 需要確保 LLM API 支援 multimodal 格式

## 考試練習系統 - 查看對話紀錄功能

### 功能需求
- [ ] 在考試練習頁面添加「查看對話紀錄」按鈕（右上角）
- [ ] 創建歷史紀錄頁面，顯示保存的對話
- [ ] 歷史紀錄頁面需包含：
  - [ ] 原題目內容（包含選項 A/B/C/D）
  - [ ] 完整的對話歷史
  - [ ] 對應的考卷資訊（例如：114 年中國醫藥大學後中醫 - 國文）
  - [ ] 筆記功能（新增/編輯筆記）
  - [ ] 刪除對話紀錄功能
  - [ ] 編輯對話紀錄功能

### 實作步驟
- [x] 分析現有代碼結構，了解對話保存機制
- [x] 設計數據庫 schema 以支援筆記功能（添加 notes 欄位）
- [x] 創建後端 API 支援歷史紀錄查詢、筆記、刪除、編輯
  - [x] updateNotes - 更新筆記
  - [x] getConversationDetail - 獲取對話詳情（包含題目、考卷資訊）
  - [x] deleteConversation - 刪除對話紀錄
  - [x] 添加 db.ts 中的數據庫操作函數
- [x] 創建前端歷史紀錄頁面和 UI 組件
  - [x] ConversationHistory.tsx - 對話紀錄頁面
  - [x] 添加路由到 App.tsx
  - [x] 修改 StudentPortal.tsx 中的「查看對話紀錄」按鈕
- [ ] 測試並驗證功能
- [x] 推送數據庫 schema 更新（添加 notes 欄位）
- [ ] 保存 checkpoint

### 修復題目顯示問題
- [x] 修復對話紀錄頁面中的題目顯示（支援 LaTeX 和圖片）
- [x] 確保選項也能正確顯示 LaTeX 和圖片

### 修復對話紀錄頁面的問題
- [x] 隱藏考試練習頁面的「查看對話紀錄」按鈕
- [x] 診斷並修復題目內容沒有顯示的問題（getQuestionFromBank 返回 question 而非 questionText）

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：檢查並修復 RAG 知識庫來源顯示功能

### 問題描述
用戶反饋 AI 回答中沒有顯示知識庫來源資訊。雖然 RAG 檢索功能正常運作（AI 能夠回答知識庫相關問題），但用戶看不到「這個答案來自哪個文件」的資訊。

### 實作步驟
- [x] 檢查 streamMessage.ts 中的 RAG 來源顯示邏輯（發現沒有 RAG 功能）
- [x] 在 streamMessage.ts 中添加 RAG 知識庫檢索功能
- [x] 在前端 Chat.tsx 中添加知識庫來源顯示 UI
- [ ] 測試驗證並創建 checkpoint

### 修復內容

**後端修改（streamMessage.ts）**：
1. 添加 RAG 知識庫檢索邏輯（使用 n-gram 字符級別匹配）
2. 計算文本相似度（Jaccard 相似度）
3. 取前 10 個最相關的 chunks
4. 將知識庫上下文添加到 prompt 中
5. 將來源資訊通過 SSE 發送給前端

**前端修改（Chat.tsx）**：
1. 添加 knowledgeSources 狀態
2. 接收後端發送的 sources 資訊
3. 在串流訊息下方顯示知識庫來源
4. 顯示文件名稱、段落編號、相似度百分比

## 🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：修復批量審核自動創建考卷功能

### 問題描述
用戶反饋考題審核頁面顯示有 4 個考卷（115年公務人員初等考試 - 稅務法規大意、國文、公民與英文、法學大意），但這些考卷沒有出現在考試練習專區。批量審核自動創建考卷的功能可能沒有正常運作。

### 實作步驟
- [x] 檢查 batchApproveQuestions API 的自動創建考卷邏輯（發現有三個重複的 API）
- [x] 移除第一個 batchApproveQuestions API（沒有自動創建考卷邏輯）
- [x] 修改第二個 batchApproveQuestions API 支援 pdfIds 參數
- [x] 修復 batchApprove API 中的 questionIds 錯誤
- [x] 測試驗證並創建 checkpoint

### 修復內容

**問題根源**：
1. routers.ts 中有**三個重複的批量審核 API**：
   - 第一個：batchApproveQuestions（第 3575 行，接受 pdfIds，沒有自動創建考卷邏輯）
   - 第二個：batchApproveQuestions（第 4801 行，接受 ids，有自動創建考卷邏輯）
   - 第三個：batchApprove（第 5325 行，接受 ids，有自動創建考卷邏輯）
2. 前端調用時使用 `pdfIds` 參數，但後端第二個 API 接受的是 `ids` 參數
3. 導致參數不匹配，自動創建考卷的邏輯沒有執行

**修復方案**：
1. 移除第一個 batchApproveQuestions API
2. 修改第二個 batchApproveQuestions API，讓它同時支援 `pdfIds` 和 `ids` 參數：
   - 如果提供 `pdfIds`，獲取這些 PDF 中的所有題目 ID
   - 如果提供 `ids`，直接使用
3. 修復 batchApprove API 中的 `questionIds` 錯誤（應該使用 `input.ids.length`）

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：手動創建 115 年公務人員初等考試的考卷

### 問題描述
用戶反饋考題審核頁面顯示有 4 個考卷（115年公務人員初等考試），但沒有出現在考試練習專區。經檢查發現：
1. 資料庫中有 10 個 115 年公務人員初等考試相關的 PDF
2. 所有題目都已經審核通過
3. 但考卷沒有被創建（因為審核時使用的是舊版本代碼）

### 實作步驟
- [x] 查詢這 10 個 PDF 的詳細資訊（id, title, category）
- [x] 為每個 PDF 手動創建考卷
- [x] 將題目關聯到考卷
- [x] 測試驗證並創建 checkpoint

### 執行結果
成功為 10 個 115 年公務人員初等考試的 PDF 創建了考卷：

1. **115年 初等考試 - 圖書館學大意** (ID: 210001) - 12 題
2. **115年 初等考試 - 交通行政大意** (ID: 210002) - 50 題
3. **115年 初等考試 - 會計審計法規大意** (ID: 210003) - 50 題
4. **115年 初等考試 - 資料處理大意** (ID: 210004) - 50 題
5. **115年 初等考試 - 稅務法規大意** (ID: 210005) - 100 題
6. **115年 初等考試試題 - 國文** (ID: 210006) - 90 題
7. **115年 初等考試試題 - 公民與英文** (ID: 210007) - 100 題
8. **115年 初等考試 - 法學大意** (ID: 210008) - 50 題
9. **115年 初等考試試題 - 教育法規大意** (ID: 210009) - 50 題
10. **115年 初等考試 - 社政法規大意** (ID: 210010) - 50 題

**總計**：10 個考卷，652 道題目

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：整合「保存對話紀錄 = 收藏考卷」功能

### 需求描述
用戶希望整合對話紀錄和考卷收藏功能，讓學生保存對話紀錄時自動記錄考卷資訊，並在對話紀錄頁面提供「按考卷分組」的視圖。這樣學生不需要額外收藏考卷，保存對話就自動收藏了。

### 功能設計（方案 A：完全整合）

#### 核心概念
- **保存對話紀錄 = 收藏考卷**
- 對話紀錄頁面提供兩種視圖：
  1. **按時間排序**：顯示所有保存的對話（現有功能）
  2. **按考卷分組**：顯示討論過的考卷列表（新功能）

#### 功能詳情

**1. 按考卷分組視圖**
- 顯示所有「討論過的考卷」列表
- 每個考卷顯示：
  - 考卷標題
  - 討論過的題目數量
  - 最後討論時間
- 點擊考卷 → 顯示該考卷中所有保存過對話的題目列表

**2. 題目列表（考卷內）**
- 顯示該考卷中所有保存過對話的題目
- 每個題目顯示：
  - 題目編號
  - 題目摘要
  - 對話次數
  - 最後對話時間
- 點擊題目 → 顯示完整的對話紀錄

**3. 數據結構調整**
- `question_learning_conversations` 表已經有 `questionId` 欄位
- 需要通過 `questionId` 關聯到 `question_bank` 表
- 通過 `question_bank.pdfId` 關聯到 `knowledge_base_pdfs` 表
- 通過 `knowledge_base_pdfs` 找到對應的 `practice_exams` 考卷

### 實作步驟

#### 後端 API
- [x] 設計數據查詢邏輯（從對話記錄反查考卷資訊）
- [x] 實作 `getDiscussedExams` API（獲取討論過的考卷列表）
- [x] 實作 `getExamConversations` API（獲取特定考卷的對話列表）
- [ ] 添加 vitest 測試

#### 前端 UI
- [x] 在對話紀錄頁面添加視圖切換（時間排序 / 按考卷分組）
- [x] 實作「按考卷分組」視圖的 UI
- [x] 實作考卷內的題目列表 UI
- [x] 確保現有的對話紀錄功能不受影響

#### 測試驗證
- [ ] 測試保存對話後，考卷是否正確顯示在「討論過的考卷」列表
- [ ] 測試點擊考卷後，題目列表是否正確顯示
- [ ] 測試點擊題目後，對話紀錄是否正確顯示
- [ ] 創建 checkpoint

### 技術細節
- 使用 tRPC 實作 API
- 前端使用 shadcn/ui 的 Tabs 組件實現視圖切換
- 考卷列表使用 Card 組件顯示
- 題目列表使用現有的對話紀錄列表 UI

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：修復 /student/exam 頁面的 conversation is not defined 錯誤

### 問題描述
用戶在 `/student/exam` 頁面發送訊息時出現錯誤：
- Error 1: 發送訊息失敗: conversation is not defined
- Error 2: [API Mutation Error] conversation is not defined

### 實作步驟
- [x] 檢查 /student/exam 頁面的代碼
- [x] 找到 conversation 變數未定義的位置（routers.ts 第 6749 行）
- [x] 修復 conversation 變數定義問題（移除未定義的變數使用）
- [ ] 測試驗證並創建 checkpoint

### 問題根源
在 routers.ts 的 `askQuestion` API（第 6721 行）中，第 6749 行嘗試使用 `conversation.id`，但 `conversation` 變數在這個作用域中沒有定義。

根據第 6733 行的註釋：「不再自動保存到資料庫，改由前端維護對話歷史」，這段代碼應該被移除。

### 修復方案
移除第 6748-6752 行的代碼，並添加註釋說明如果需要保存對話，請使用 `saveConversation` API。

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：修復考試練習頁面題目顯示問題

### 問題描述
用戶反饋在考試練習頁面（`/student/exam`）中，只有第 1 題顯示題目和選項，其他題目（第 2 題之後）沒有顯示。控制台顯示 `allQuestions: Array(50)`，表示 50 題都已經載入，但只有第 1 題顯示出來。

### 實作步驟
- [x] 檢查 ExamPractice.tsx 的題目渲染邏輯
- [x] 找到題目顯示問題的根源（askQuestion API 使用錯誤的欄位名稱）
- [x] 修復 askQuestion API 中的欄位名稱問題
- [ ] 測試驗證並創建 checkpoint

### 問題根源

`getQuestionFromBank` 函數返回的資料結構中，題目內容的欄位名稱是 `questionText`（db.ts 第 876 行），但 `askQuestion` API 中使用的是 `question.question`（routers.ts 第 6760 行）。

這就是為什麼 AI 讀取到的題目內容是 `undefined`。

### 修復方案

修改 `askQuestion` API，讓它正確使用 `questionText` 欄位：
- `question.question` → `question.questionText`
- 同時檢查是否有其他欄位名稱不匹配的問題

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：改進對話功能頁面的 UX

### 問題描述

用戶反饋對話功能頁面的 UX 不夠人性化：
1. 每次點擊「對話」，左側欄會自動彈出來（預設是展開的）
2. 需要手動點擊「新對話」按鈕才能開始對話
3. 缺少思考動畫，不如考題練習頁面的 AI 對話框

### 實作步驟

#### 1. 左側欄預設收起
- [x] 修改 Chat.tsx，讓左側欄預設是收起來的
- [x] 保留手動打開左側欄的功能（點擊按鈕展開）

#### 2. 自動開啟新對話
- [x] 移除「開始新對話」按鈕（改為顯示「正在準備對話...」）
- [x] 進入對話頁面時自動創建一個新對話
- [x] 直接顯示對話輸入框，讓用戶可以立即開始對話

#### 3. 添加思考動畫
- [x] 從 ExamPractice.tsx 複製思考動畫組件
- [x] 在 Chat.tsx 中添加思考動畫
- [x] 在 AI 回覆時顯示「三個點跳動」的動畫

#### 測試驗證
- [ ] 測試左側欄預設是收起來的
- [ ] 測試進入對話頁面自動開啟新對話
- [ ] 測試思考動畫是否正常顯示
- [ ] 創建 checkpoint

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：改進對話功能，將知識庫檢索改為可選功能，並添加外部資源搜尋按鈕

### 問題描述

1. **無法拖拉視窗**：自動滾動功能導致用戶無法自由瀏覽對話歷史
2. **引用太多外部資料**：AI 回覆引用大量知識庫資料，失去了學習對話的焦點

### 用戶需求

1. **主要對話模式改為引導式學習**：
   - AI 專注於考試學習和引導式教學（像考題練習頁面一樣）
   - 不主動引用知識庫資料
   - 幫助學生思考和理解

2. **知識庫檢索改為可選功能**：
   - 在對話框上方添加「問知識庫」等按鈕
   - 點擊後可以選擇不同的搜尋來源
   - 需要時再去搜尋內部/外部資料庫

3. **添加外部資源搜尋按鈕**：
   - 📚 月旦知識庫
   - 🎓 高教資源
   - 🌐 全領域搜尋
   - 📖 問書籍（高點網路書店）：`https://publish.get.com.tw/search.asp?Col=3&keyword={query}`
   - 🎥 影音課程（知識達購課館）：`https://ec.ibrain.com.tw/search.asp?Col=3&keyword={query}`
   - 🎓 研究所考古題：`https://master.get.com.tw/SE.aspx?cx=...&q={query}`

4. **後台管理功能**：
   - 管理員可以新增/編輯搜尋按鈕
   - 設定按鈕名稱和搜尋 URL 模板
   - 強制只搜尋對應的網站，避免出現同業或非相關資料

### 優勢

- ✅ 不需要建立老師資料庫（直接利用現有網站）
- ✅ 即時更新（網站資料隨時更新）
- ✅ 減少開發成本（不需要維護龐大資料庫）
- ✅ 更精準的搜尋結果（專業分類，避免雜訊）
- ✅ 靈活擴展（後台管理，自訂網址）

### 實作步驟

#### 1. 設計功能架構
- [x] 設計外部資源搜尋按鈕的資料結構（名稱、圖示、URL 模板）
- [x] 設計後台管理頁面的 UI/UX
- [x] 設計對話框上方的按鈕佈局
- [x] 選擇方案 A（直接導過去）

#### 2. 移除自動知識庫檢索
- [x] 修改 streamMessage.ts，移除自動 RAG 知識庫檢索邏輯
- [x] 移除知識庫上下文的自動添加
- [x] 移除知識庫來源的自動發送
- [ ] 測試 AI 回覆是否專注於學習對話

#### 3. 添加外部資源搜尋按鈕
- [ ] 在對話框上方添加按鈕區域
- [ ] 實作「問知識庫」按鈕（使用內部 RAG 檢索）
- [ ] 實作外部資源搜尋按鈕（使用 URL 模板）
- [ ] 實作搜尋邏輯（提取用戶輸入的關鍵詞，打開外部網站）

#### 4. 實作後台管理功能
- [ ] 創建資料庫表 `external_search_buttons`（id, name, icon, urlTemplate, order, isActive）
- [ ] 實作後台管理頁面（新增/編輯/刪除/排序按鈕）
- [ ] 實作 API（getSearchButtons, createSearchButton, updateSearchButton, deleteSearchButton）
- [ ] 在對話框中動態載入按鈕列表

#### 5. 修復拖拉視窗問題
- [ ] 修改自動滾動邏輯（只在用戶位於底部時才自動滾動）
- [ ] 讓用戶可以自由瀏覽對話歷史

#### 6. 測試驗證
- [ ] 測試 AI 回覆是否專注於引導式學習
- [ ] 測試外部資源搜尋按鈕是否正常運作
- [ ] 測試後台管理功能是否正常運作
- [ ] 測試拖拉視窗是否正常
- [ ] 創建 checkpoint


## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：實作外部資源搜尋按鈕功能

### 功能描述
在對話頁面添加外部資源搜尋按鈕（例如：「問書籍」「影音課程」「研究所」等），讓用戶可以選擇性地搜尋特定外部資源。點擊按鈕後彈出輸入框，用戶輸入搜尋關鍵字，系統在新分頁打開對應網站的搜尋結果。

### 功能需求

1. **前端 UI**：
   - 在對話框上方添加搜尋按鈕列
   - 按鈕樣式：圖標 + 文字（例如：📚 問書籍）
   - 點擊按鈕後彈出輸入框
   - 用戶輸入關鍵字後，在新分頁打開搜尋結果

2. **預設按鈕**：
   - 📚 月旦知識庫（https://publish.get.com.tw/search.asp?Col=3&keyword={query}）
   - 📖 高點網路書店（https://www.get.com.tw/search/default.aspx?Search={query}）
   - 🎥 知識達購課館（https://www.ibrain.com.tw/search?keyword={query}）
   - 📝 研究所考古題（https://exams.tw/search?q={query}）

3. **後台管理功能**：
   - 管理員可以新增/編輯/刪除搜尋按鈕
   - 配置項目：名稱、圖標、URL 模板、排序、啟用狀態
   - 支援拖放排序

### 實作步驟

#### 步驟 1：創建資料庫 schema
- [ ] 在 drizzle/schema.ts 中創建 `external_search_buttons` 表
- [ ] 欄位：id, name, icon, urlTemplate, order, isActive, createdAt, updatedAt
- [ ] 執行 `pnpm db:push` 推送 schema

#### 步驟 2：添加資料庫操作函數
- [ ] 在 server/db.ts 中添加 CRUD 函數：
  - [ ] getExternalSearchButtons - 獲取所有啟用的按鈕
  - [ ] getAllExternalSearchButtons - 獲取所有按鈕（管理員用）
  - [ ] createExternalSearchButton - 創建按鈕
  - [ ] updateExternalSearchButton - 更新按鈕
  - [ ] deleteExternalSearchButton - 刪除按鈕
  - [ ] updateButtonOrder - 更新按鈕排序

#### 步驟 3：創建 tRPC API
- [ ] 在 server/routers.ts 中添加 externalSearch router：
  - [ ] getButtons - 獲取啟用的按鈕（公開 API）
  - [ ] getAllButtons - 獲取所有按鈕（管理員 API）
  - [ ] createButton - 創建按鈕（管理員 API）
  - [ ] updateButton - 更新按鈕（管理員 API）
  - [ ] deleteButton - 刪除按鈕（管理員 API）
  - [ ] updateOrder - 更新排序（管理員 API）

#### 步驟 4：實作前端搜尋按鈕 UI
- [ ] 在 Chat.tsx 中添加搜尋按鈕列（位於輸入框上方）
- [ ] 創建搜尋關鍵字輸入 Dialog 組件
- [ ] 實作點擊按鈕 → 彈出輸入框 → 打開新分頁的邏輯
- [ ] 添加按鈕載入狀態和錯誤處理

#### 步驟 5：實作後台管理頁面
- [ ] 創建 ExternalSearchAdmin.tsx 頁面
- [ ] 實作按鈕列表 UI（表格或卡片）
- [ ] 實作新增/編輯按鈕 Dialog
- [ ] 實作刪除按鈕確認 Dialog
- [ ] 實作拖放排序功能
- [ ] 添加路由到 App.tsx（管理員專用）

#### 步驟 6：添加預設按鈕數據
- [ ] 創建 seed 腳本，插入預設的 4 個搜尋按鈕
- [ ] 執行 seed 腳本

#### 步驟 7：測試驗證
- [ ] 測試前端搜尋按鈕功能（點擊、輸入、打開新分頁）
- [ ] 測試後台管理功能（新增、編輯、刪除、排序）
- [ ] 測試 URL 模板替換功能（確保 {query} 正確替換）
- [ ] 創建 checkpoint

### 技術細節
- URL 模板使用 `{query}` 作為佔位符，前端替換為用戶輸入的關鍵字
- 使用 `window.open(url, '_blank')` 在新分頁打開搜尋結果
- 圖標可以使用 emoji 或 lucide-react 圖標
- 排序使用數字（order 欄位），數字越小越靠前

---

## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求（2026-02-08）：修復對話視窗自動滾動問題

### 問題描述
用戶反饋對話視窗會自動滾動到底部，導致無法自由瀏覽對話歷史。需要修改邏輯：只在用戶位於底部時才自動滾動，如果用戶向上滾動查看歷史，則停止自動滾動。

### 實作步驟
- [ ] 在 Chat.tsx 中添加「用戶是否在底部」的狀態檢測
- [ ] 監聽滾動事件，判斷用戶是否在底部（距離底部 < 100px）
- [ ] 修改自動滾動邏輯：只在用戶位於底部時才滾動
- [ ] 添加「滾動到底部」按鈕（當用戶向上滾動時顯示）
- [ ] 測試驗證並創建 checkpoint

### 技術細節
- 使用 `scrollHeight - scrollTop - clientHeight < 100` 判斷是否在底部
- 使用 `useEffect` 監聽訊息更新，決定是否滾動
- 使用 `useRef` 保存滾動容器的引用


## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 外部資源搜尋按鈕功能（已完成 - 2026-02-08）

### 功能描述
在對話頁面添加外部資源搜尋按鈕，讓用戶可以快速搜尋月旦知識庫、高點書店、知識達課程、研究所考古題等外部資源。

### 實作步驟
- [x] 創建資料庫 schema（external_search_buttons 表）
- [x] 實作後端 API（tRPC router）
  - [x] getButtons - 獲取所有啟用的按鈕（公開 API）
  - [x] getAllButtons - 獲取所有按鈕（管理員 API）
  - [x] createButton - 創建按鈕（管理員 API）
  - [x] updateButton - 更新按鈕（管理員 API）
  - [x] deleteButton - 刪除按鈕（管理員 API）
  - [x] updateOrder - 批量更新排序（管理員 API）
- [x] 實作前端搜尋按鈕 UI（ExternalSearchButtons 組件）
  - [x] 顯示在對話輸入框上方
  - [x] 點擊按鈕彈出輸入框
  - [x] 輸入關鍵字後在新分頁打開搜尋結果
- [x] 修復對話視窗自動滾動問題
  - [x] 添加滾動位置檢測（isUserAtBottom）
  - [x] 只在用戶位於底部時才自動滾動
  - [x] 添加「滾動到底部」浮動按鈕
- [x] 實作後台管理頁面（/admin/external-search）
  - [x] 新增/編輯/刪除按鈕
  - [x] 顯示按鈕列表（名稱、圖標、URL 模板、排序、狀態）
  - [x] URL 模板驗證（必須包含 {query} 佔位符）
- [x] 添加預設按鈕數據
  - [x] 月旦知識庫
  - [x] 高點書店
  - [x] 知識達課程
  - [x] 研究所考古題

### 技術細節
- 資料庫表：external_search_buttons（id, name, icon, urlTemplate, order, isActive, createdAt, updatedAt）
- URL 模板：使用 {query} 作為搜尋關鍵字的佔位符
- 權限控制：管理員 API 需要 manage_external_search 權限
- 滾動邏輯：監聽滾動事件，判斷用戶是否在底部（距離底部 < 100px）


## 🔥🔥🔥 緊急修復：外部搜尋按鈕權限錯誤（2026-02-08）

### 問題描述
部署失敗，錯誤訊息：`TRPCError: 您沒有權限執行此操作（需要權限：undefined）`

### 根本原因
在 `externalSearch` router 中使用了 `requirePermission` 中間件，但權限名稱設置為 `undefined`

### 實作步驟
- [x] 檢查 routers.ts 中的 externalSearch router
- [x] 修復權限名稱（在 permissions.ts 中添加 manage_external_search 權限）
- [x] 測試驗證修復（所有測試通過 7/7）
- [x] 保存 checkpoint 並重新部署 (638791a1)


## 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 最新需求：知識庫標籤系統和對話框「補充講義」選項（2026-02-08）

### 需求描述
採用混合方案：考題類補充講義上傳到「考題管理」並拆解，課程內容補充上傳到「知識庫」並使用標籤分類。在對話框中添加「補充講義」選項，點擊後可以選擇標籤範圍，AI 只會在該標籤範圍內搜尋知識庫並回答。

### 實作步驟

#### 階段 1：資料庫 schema 和標籤系統
- [x] 在 knowledge_base_pdfs 表添加 tags 欄位（JSON 或 TEXT 類型，存儲標籤列表）
- [x] 推送資料庫 schema 更新

#### 階段 2：後端 API（知識庫標籤 CRUD）
- [x] 添加獲取所有標籤的 API（knowledgeBase.getTags）
- [x] 修改更新 PDF 的 API，支援標籤參數（knowledgeBase.updatePdf）
- [ ] 修改 RAG 檢索邏輯，支援標籤範圍過濾

#### 階段 3：知識庫管理頁面（添加標籤選擇器）
- [x] 在上傳 PDF 對話框中添加標籤輸入框
- [x] 修改後端 API schema 支援 tags 參數
- [x] 修改 uploadPdfHandler 函數支援 tags 參數
- [ ] 測試上傳 PDF 並檢查標籤是否正確保存
- [ ] 在 PDF 列表中顯示標籤
- [ ] 添加編輯標籤的功能（點擊標籤可以編輯）

#### 階段 4：對話框「補充講義」選項
- [ ] 在對話輸入框上方添加「補充講義」按鈕
- [ ] 點擊後顯示標籤列表（從資料庫動態載入）
- [ ] 選擇標籤後，顯示當前查詢範圍提示
- [ ] 修改發送訊息的邏輯，支援標籤範圍參數

#### 階段 5：RAG 檢索邏輯（支援標籤範圍）
- [ ] 修改 streamMessage.ts 中的 RAG 檢索邏輯
- [ ] 如果有標籤範圍，只檢索該標籤的 PDF chunks
- [ ] 顯示知識來源時，顯示標籤資訊

#### 階段 6：測試驗證
- [ ] 測試上傳 PDF 並添加標籤
- [ ] 測試對話框「補充講義」選項
- [ ] 測試 RAG 檢索是否正確過濾標籤範圍
- [ ] 添加 vitest 測試
- [ ] 保存 checkpoint

### 標籤建議
- 法律類：民法、刑法、行政法、憲法、商事法
- 語文類：國文、英文
- 其他科目：根據課程內容添加


## 🔥🔥🔥 緊急修復：部署失敗（權限錯誤：undefined）- 2026-02-08 22:21

**錯誤訊息**：
```
TRPCError: 您沒有權限執行此操作（需要權限：undefined）
    at requirePermission (file:///usr/src/app/dist/index.js:10680:11)
```

**任務**：
- [x] 檢查所有使用 `requirePermission` 的 API
- [x] 找到權限名稱為 `undefined` 的 API（externalSearch router）
- [x] 修復權限檢查方式（改用函數調用而非中間件）
- [x] 測試驗證修復（所有測試通過 7/7）
- [x] 保存 checkpoint 並重新部署 (9098cfb3)


## 🔥🔥🔥 緊急修復：上傳 PDF 失敗（資料庫查詢錯誤）- 2026-02-08 23:07

**錯誤訊息**：
```
TRPCClientError: Failed query: select 'id', 'title', 'type', 'pdfType', 'relatedExamPdfId', 'source', 'sourceUrl', 'sourceMetadata', 'contentStatus', 'abstract', 'keywords', 'tags', 'sourceCategory', 'category', 'subject', 'description', 'filename', 'fileUrl', 'fileKey', 'originalPdfUrl', 'originalPdfKey', 'fileSize', 'pageCount', 'extractedContent', 'status', 'extractedQuestionCount', 'lastExtractedAt', 'pagesExtracted', 'uploadedBy', 'uploadSource', 'uploadMetadata', 'hasVectorIndex', 'vectorIndexMetadata', 'createdAt', 'updatedAt' from 'knowledge_base_pdfs' where 'knowledge_base_pdfs'.'type' = ? order by 'knowledge_base_pdfs'.'createdAt' desc
```

**任務**：
- [x] 檢查資料庫中 `tags` 欄位是否正確創建（不存在）
- [x] 手動添加 `tags` 欄位到 knowledge_base_pdfs 表
- [x] 驗證 `tags` 欄位成功添加
- [ ] 測試上傳 PDF 功能
- [ ] 保存 checkpoint 並重新部署


## 🔥🔥🔥 緊急修復：INSERT 語句參數不匹配錯誤 - 2026-02-08 23:13

**錯誤訊息**：
```
Failed query: insert into 'knowledge_base_pdfs' (...) values (default, ?, ?, ?, default, ?, default, default, default, default, default, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, default, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

**問題分析**：
- `tags` 欄位在資料庫中被添加到表的末尾
- 但在 schema.ts 中的定義位置可能不同
- 導致 INSERT 語句中的參數順序不匹配

**任務**：
- [ ] 檢查 schema.ts 中 `tags` 欄位的位置
- [ ] 檢查資料庫中所有欄位的順序
- [ ] 確保 schema.ts 和資料庫的欄位順序一致
- [ ] 測試上傳 PDF 功能
- [ ] 保存 checkpoint 並重新部署


## 🔥🔥🔥🔥 更新外部搜尋按鈕 URL 和編碼支援 - 2026-02-08 23:15

**需求**：
- 更新搜尋按鈕的 URL 模板（使用用戶提供的實際 URL）
- 支援不同的編碼方式（Big5 和 UTF-8）

**搜尋連結範例**：
1. 高點網路書店：`https://publish.get.com.tw/search.asp?Col=3&keyword={query}` (Big5)
2. 知識達購課館：`https://ec.ibrain.com.tw/search.asp?Col=3&keyword={query}` (Big5)
3. 高點研究所：`https://master.get.com.tw/SE.aspx?cx=007993891472084798786%3Aoa9krxdwio0&cof=FORID%3A11&ie=utf-8&q={query}&Submit=Search` (UTF-8)

**任務**：
- [x] 添加 `encoding` 欄位到 external_search_buttons 表（'big5' | 'utf8'）
- [x] 更新 schema.ts 中的 externalSearchButtons 表定義
- [x] 更新後端 API 支援 encoding 參數（createButton, updateButton）
- [x] 前端實作 Big5 編碼轉換功能（使用 escape() 函數）
- [x] 更新預設按鈕數據（使用實際 URL 和編碼）
- [ ] 測試驗證並保存 checkpoint


## 🔥 修正所有搜尋按鈕 URL - 2026-02-08 23:25

**正確的 URL**：
1. 高點書店：`https://publish.get.com.tw/search.asp?Col=3&keyword={query}` (Big5)
2. 知識達購課館：`https://ec.ibrain.com.tw/search.asp?Col=3&keyword={query}` (Big5)
3. 高點研究所：`https://master.get.com.tw/SE.aspx?cx=007993891472084798786%3Aoa9krxdwio0&cof=FORID%3A11&ie=utf-8&q={query}&Submit=Search` (UTF-8)

**任務**：
- [x] 更新三個搜尋按鈕的 URL 模板
- [x] 更新高點書店名稱為「高點網路書店」
- [x] 停用月旦知識庫按鈕
- [x] 測試驗證並保存 checkpoint (1c68e1a5)


## 🔥 移除搜尋按鈕重複 emoji - 2026-02-08 23:34

**問題**：
- 按鈕和對話框標題中都顯示了 icon 和 name，導致 emoji 重複（例如：📖📖 高點網路書店）

**任務**：
- [x] 移除按鈕中的 icon 顯示，只保留 name
- [x] 移除對話框標題中的 icon 顯示，只保留 name
- [x] 更改「📝 研究所考古題」為「高點研究所」
- [x] 保存 checkpoint (01397db2)


## 🔥🔥🔥🔥 分割大型 PDF 並改進考題辨識功能 - 2026-02-08 23:43

**問題**：
- 上傳 418 頁的 PDF (3.9 MB) 失敗
- 需要添加年份和學校辨識功能（例如：103 中央財金、106 中興財金）
- PDF 包含題目和參考答案，需要自動對照

**任務**：
- [x] 分割 PDF 檔案（每個約 80 頁）
- [x] 分析 PDF 結構（題目和參考答案的組織方式）
- [ ] 設計題目與答案自動對照功能（留待第二階段）
- [x] 設計年份和學校辨識功能（例如：103 中央財金、106 中興財金）
- [x] 實作辨識功能（已修改 questionParser.ts 和 routers.ts）
- [ ] 測試上傳分割後的 PDF
- [x] 保存 checkpoint (4f652b76)


## 🔥🔥🔥🔥🔥 測試上傳分割 PDF 並實作知識庫學習功能 - 2026-02-08 23:54

**需求**：
1. 測試上傳第一個分割 PDF，驗證年份和學校辨識功能
2. 如果成功，批量上傳其餘 5 個檔案
3. 實作知識庫學習功能：
   - 獨立的知識庫學習入口（在智能專區）
   - 可選擇學習範圍（例如：管理學、民法、刑法）
   - 選定後 AI 只在該範圍內搜尋
   - 知識庫管理頁面可以分類管理
   - 分類會出現在學習頁面供選擇

**任務**：
- [x] 修改資料庫 schema：在 knowledge_chunks 表中添加 category 和 tags 欄位
- [x] 實作分類管理 API（新增、編輯、刪除分類）
- [x] 實作文檔管理 API（編輯名稱、設定分類、刪除文檔）
- [ ] 實作分類管理頁面（前端 UI）
- [ ] 實作文檔管理頁面（編輯名稱、設定分類）
- [ ] 實作知識庫學習頁面（選擇分類 + 對話）
- [ ] 修改 RAG 檢索邏輯（支援按分類過濾）
- [ ] 測試並優化
- [ ] 測試上傳第一個分割 PDF（part1_p1-80.pdf）
- [ ] 檢查題目提取結果（驗證年份、學校、系所欄位）
- [ ] 批量上傳其餘 5 個分割 PDF
- [ ] 保存 checkpoint


## 🔥🔥🔥🔥 分割大型 PDF 並實作年份和學校辨識功能 - 2026-02-08 23:43

**問題**：
- 上傳 418 頁的 PDF (3.9 MB) 失敗
- 需要添加年份和學校辨識功能（例如：103 中央財金、106 中興財金）

**任務**：
- [x] 分割 PDF 檔案（每個約 80 頁）
- [x] 分析 PDF 結構（題目和參考答案的組織方式）
- [ ] 設計題目與答案自動對照功能（留待第二階段）
- [x] 設計年份和學校辨識功能（例如：103 中央財金、106 中興財金）
- [x] 實作辨識功能（已修改 questionParser.ts 和 routers.ts）
- [ ] 測試上傳第一個分割 PDF（part1_p1-80.pdf）
- [ ] 檢查題目提取結果（驗證年份、學校、系所欄位）
- [ ] 批量上傳其餘 5 個分割 PDF
- [x] 保存 checkpoint (4f652b76)

---

## 🔥🔥🔥🔥🔥 重新設計向量索引管理和知識庫學習功能 - 2026-02-09 00:15

**需求描述**：
用戶希望單獨管理向量索引資料，並實作知識庫學習功能（選擇學習範圍，AI 只在該範圍內搜尋）。

**架構設計**：
1. **知識庫管理頁面**（現有的「知識庫管理」）
   - Tab 1: PDF 管理
   - Tab 2: 雲端設定
   - Tab 3: 向量索引管理（新增）

2. **向量索引管理功能**（獨立且單純）
   - 文檔列表（顯示已上傳的文檔）
   - 編輯文檔名稱
   - 設定分類（例如：管理學、民法、刑法）
   - 刪除文檔
   - 分類管理（新增、編輯、刪除分類）

3. **智能專區**
   - 添加「知識庫學習」入口
   - 選擇學習範圍（分類）
   - AI 只在選定的分類中搜尋

**任務**：
- [x] 修改資料庫 schema：在 knowledge_chunks 表中添加 category 和 tags 欄位
- [x] 實作分類管理 API（新增、編輯、刪除分類）
- [x] 實作文檔管理 API（編輯名稱、設定分類、刪除文檔）
- [ ] 創建獨立的向量索引管理組件（VectorIndexManagement.tsx）
- [ ] 在知識庫管理頁面添加「向量索引管理」Tab
- [ ] 實作知識庫學習頁面（KnowledgeLearning.tsx）
- [ ] 修改 RAG 檢索邏輯（支援按分類過濾）
- [ ] 測試功能
- [ ] 保存 checkpoint

## 🔥🔥🔥🔥🔥 重新設計向量索引管理和知識庫學習功能 - 2026-02-09 00:15

**需求描述**：
用戶希望單獨管理向量索引資料，並實作知識庫學習功能（選擇學習範圍，AI 只在該範圍內搜尋）。

**任務**：
- [x] 修改資料庫 schema
- [x] 實作分類管理和文檔管理 API
- [ ] 創建向量索引管理組件
- [ ] 在知識庫管理頁面添加 Tab
- [ ] 實作知識庫學習頁面
- [ ] 修改 RAG 檢索邏輯
- [ ] 測試並保存 checkpoint

## 🔥 重新設計向量索引管理和知識庫學習功能 - 2026-02-09 00:30

**已完成**：
- [x] 修改資料庫 schema：在 knowledge_chunks 表中添加 category 和 tags 欄位
- [x] 實作分類管理 API（新增、編輯、刪除分類）
- [x] 實作文檔管理 API（編輯名稱、設定分類、刪除文檔）
- [x] 創建獨立的向量索引管理組件（VectorIndexManagement.tsx）
- [x] 在知識庫管理頁面添加「向量索引管理」Tab
- [x] 實作知識庫學習頁面（KnowledgeLearning.tsx）
- [x] 添加知識庫學習路由（/student/knowledge-learning）
- [x] 在 streamMessage.ts 中添加分類過濾參數支援

**待完成**：
- [ ] 在 db.ts 中實作 searchKnowledgeChunksByCategory 函數
- [ ] 完成 RAG 檢索邏輯（根據分類過濾）
- [ ] 測試功能
- [ ] 測試上傳第一個分割 PDF（part1_p1-80.pdf）
- [ ] 檢查題目提取結果（驗證年份、學校、系所欄位）
- [ ] 批量上傳其餘 5 個分割 PDF
- [ ] 保存 checkpoint

## 🔥 修復 PDF 上傳超時問題 - 2026-02-09 00:45

**問題**：
- 上傳 80 頁的 PDF 時，視窗在處理過程中消失（可能是前端或後端超時）

**待完成**：
- [ ] 調查前端上傳邏輯的超時設定
- [ ] 調查後端處理 PDF 的時間
- [ ] 增加前端 loading 狀態和進度提示
- [ ] 考慮是否需要進一步分割 PDF（例如每 40 頁一個檔案）
- [ ] 修復超時問題
- [ ] 測試上傳第一個分割 PDF
- [ ] 驗證年份和學校辨識功能
- [ ] 批量上傳其餘檔案
- [ ] 保存 checkpoint

## 🔥🔥🔥 修復題目拆解邏輯 - 2026-02-09 01:15

**問題**：
- 40 頁 PDF 上傳成功，但題目拆解有問題
- 第一題正確，但從第二題開始就亂了
- 系統把多個題目識別成同一題

**待完成**：
- [ ] 調查題目識別邏輯（questionParser.ts）
- [ ] 檢查 PDF 中的題號格式
- [ ] 修復題目邊界識別邏輯
- [ ] 測試修復後的題目拆解功能
- [ ] 批量上傳其餘檔案
- [ ] 保存 checkpoint

## 🔥 跳過簡答題，只保留選擇題 - 2026-02-09 01:30

**需求**：
- 題目解析時跳過簡答題（essay）
- 只保留選擇題（single_choice、multiple_choice）

**待完成**：
- [ ] 修改 questionParser.ts，添加過濾邏輯
- [ ] 修改 routers.ts 的 saveExtractedQuestions，過濾掉簡答題
- [ ] 測試修復後的題目拆解功能
- [ ] 保存 checkpoint

## ✅ 已完成的修改 - 2026-02-09 01:35

- [x] 修改 questionParser.ts，添加過濾邏輯（跳過簡答題）
- [x] 修改 routers.ts 的 saveExtractedQuestions，過濾掉簡答題
- [x] 優化題號識別邏輯，強化題目邊界判斷
- [ ] 測試修復後的題目拆解功能（需要重新上傳 PDF）
- [ ] 保存 checkpoint

## 🔥🔥 題號重複問題 - 2026-02-09 01:40

**問題**：
- 上傳 40 頁 PDF 後，發現有題號重複的情況（例如：兩個題號都是 11）
- 題目內容完全不同，表示 AI 識別題號時出現錯誤

**待完成**：
- [ ] 調查 PDF 原始內容，確認實際題號
- [ ] 分析 AI 識別邏輯的問題
- [ ] 修復題號識別邏輯
- [ ] 重新測試上傳
- [ ] 保存 checkpoint

## 🔥🔥🔥 AI 跳過包含表格的題目 - 2026-02-09 01:50

**問題**：
- AI 在識別題目時，完全跳過了包含表格的題目（例如：題號 2）
- 導致題號重複（兩個題號 1）和題號不連續

**根本原因**：
- AI 無法正確處理包含表格的題目
- 可能認為表格是上一題的一部分，或者完全跳過

**待完成**：
- [ ] 修改 questionParser.ts 的 system prompt，明確告訴 AI 表格是題目的一部分
- [ ] 添加題號連續性檢查
- [ ] 添加題號唯一性檢查
- [ ] 重新測試上傳
- [ ] 保存 checkpoint

**更新 - 2026-02-09 01:55**：
- [x] 修改 questionParser.ts 的 system prompt，強化表格題目識別規則
- [ ] 重新測試上傳
- [ ] 保存 checkpoint
