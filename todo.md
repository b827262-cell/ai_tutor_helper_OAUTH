# AI 課輔助教系統 - 待辦事項

## 系統架構完整規劃（v4.0）

### Phase 1: 設計資料庫 schema
- [ ] 設計 exam_papers 表（試卷表）
  - id, title, description, categoryId, subjectId, questionCount, timeLimit, difficulty, createdBy, createdAt
- [ ] 設計 exam_paper_questions 表（試卷題目關聯表）
  - id, paperId, questionId, orderIndex
- [ ] 設計 announcements 表（公告表）
  - id, type (edm/exam_info/reminder), title, content, priority, targetAudience, publishedAt, expiresAt, createdBy
- [ ] 設計 student_exam_records 表（學員考試記錄表）
  - id, userId, paperId, score, correctRate, timeSpent, startedAt, completedAt
- [ ] 設計 student_answers 表（學員答案表）
  - id, examRecordId, questionId, answer, isCorrect, timeSpent
- [ ] 設計 wrong_questions 表（錯題本表）
  - id, userId, questionId, examRecordId, wrongCount, lastReviewedAt, createdAt
- [ ] 執行資料庫遷移（pnpm db:push）

### Phase 2: 實現公告欄系統
- [ ] 創建後端 API：announcements.list（查詢公告列表）
- [ ] 創建後端 API：announcements.create（管理員創建公告）
- [ ] 創建後端 API：announcements.markAsRead（標記已讀）
- [ ] 創建 AnnouncementList.tsx 組件（公告列表）
- [ ] 在 StudentPortal 頁面添加公告欄區域
- [ ] 實現公告類型圖標和顏色區分（EDM/考情/提醒）
- [ ] 實現 AI 智能提醒邏輯：
  - 檢測學員 3 天未登入 → 發送學習提醒
  - 檢測錯題本有 10+ 題 → 發送複習提醒
  - 檢測考試成績下降 → 發送鼓勵訊息
- [ ] 創建管理員公告管理頁面（AdminAnnouncements.tsx）
- [ ] 測試公告發布和顯示功能

### Phase 3: 實現試卷管理系統
- [ ] 創建後端 API：examPapers.list（查詢試卷列表）
- [ ] 創建後端 API：examPapers.create（管理員創建試卷）
- [ ] 創建後端 API：examPapers.addQuestions（添加題目到試卷）
- [ ] 創建後端 API：examPapers.getById（查詢試卷詳情）
- [ ] 創建 ExamPaperList.tsx 組件（試卷列表）
- [ ] 創建 ExamPaperDetail.tsx 組件（試卷詳情）
- [ ] 創建管理員試卷管理頁面（AdminExamPapers.tsx）
- [ ] 實現組卷功能：
  - 選擇科目/類科
  - 從題目庫中選擇題目
  - 設定試卷名稱、時間限制、難度
- [ ] 測試試卷創建和查詢功能

### Phase 4: 實現考試功能
- [ ] 創建後端 API：exam.start（開始考試，創建考試記錄）
- [ ] 創建後端 API：exam.submitAnswer（提交單題答案）
- [ ] 創建後端 API：exam.submit（提交整份試卷）
- [ ] 創建後端 API：exam.grade（批改試卷）
- [ ] 創建 ExamPage.tsx 組件（考試頁面）
  - 顯示題目（單選、多選、填空、申論）
  - 答案選擇/輸入
  - 計時器（考試模式）
  - 進度條
  - 上一題/下一題按鈕
  - 交卷按鈕
- [ ] 創建 ExamResultPage.tsx 組件（成績頁面）
  - 顯示總分、正確率、用時
  - 顯示每題的正確/錯誤狀態
  - 顯示錯題解析
  - 「加入錯題本」按鈕
- [ ] 實現錯題自動收集功能
- [ ] 實現錯題本頁面（WrongQuestionsPage.tsx）
  - 顯示錯題列表
  - 按科目/類科篩選
  - 「重新練習」按鈕
  - 「移除」按鈕
- [ ] 測試完整考試流程

### Phase 5: 測試完整流程並創建 checkpoint
- [ ] 測試公告發布和 AI 智能提醒
- [ ] 測試試卷創建和發布
- [ ] 測試學員考試流程（選擇試卷 → 答題 → 交卷 → 查看成績 → 錯題收集）
- [ ] 測試錯題本功能
- [ ] 測試學習統計數據更新
- [ ] 創建 checkpoint（v4.0）

## 已完成功能（v3.5）
- [x] 重新設計導覽列（只保留首頁、對話、學員後台）
- [x] 創建學員後台入口頁面
- [x] 設計三大功能卡片（考試練題、學習統計、錯題本）
- [x] 顯示快速統計數據
