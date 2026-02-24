# 申論題批改及解析功能 TODO

## 目標
在智能專區實作申論題批改及解析功能，從快取系統抓取申論題，讓學生作答後使用 AI 進行多維度評分和詳細分析。

## 任務清單

### Phase 1: 設計資料庫 schema 和後端 API
- [ ] 設計 `essay_submissions` 表（作答記錄）
- [ ] 設計 `essay_gradings` 表（批改結果）
- [ ] 實作 `getRandomEssayQuestion` API（從快取隨機抓取申論題）
- [ ] 實作 `submitEssayAnswer` API（提交學生答案）
- [ ] 實作 `gradeEssayAnswer` API（AI 批改和評分）
- [ ] 實作 `getEssaySubmissions` API（查詢學生作答記錄）

### Phase 2: 實作申論題練習頁面
- [ ] 創建申論題練習頁面（`/intelligent-zone/essay-practice`）
- [ ] 實作題目顯示區域
- [ ] 實作學生作答文字框（支援長文本）
- [ ] 實作「送出批改」按鈕
- [ ] 實作「換一題」按鈕

### Phase 3: 實作 AI 批改和多維度評分功能
- [ ] 設計 AI prompt（多維度評分）
- [ ] 實作內容完整度評分（40 分）
- [ ] 實作正確性評分（30 分）
- [ ] 實作邏輯性評分（15 分）
- [ ] 實作表達能力評分（15 分）
- [ ] 實作關鍵要點檢核
- [ ] 實作詳細評語生成

### Phase 4: 實作批改結果呈現和作答記錄
- [ ] 設計批改結果對話框
- [ ] 顯示總分和等級（A/B/C/D/E）
- [ ] 顯示各維度得分
- [ ] 顯示關鍵要點檢核結果
- [ ] 顯示詳細評語
- [ ] 顯示標準答案參考
- [ ] 實作「重新作答」功能
- [ ] 實作作答記錄查詢頁面

### Phase 5: 測試申論題批改功能
- [ ] 測試隨機抓取題目
- [ ] 測試學生作答和提交
- [ ] 測試 AI 批改和評分
- [ ] 測試批改結果顯示
- [ ] 測試作答記錄儲存

### Phase 6: 保存 checkpoint 並交付結果
- [ ] 標記所有已完成任務
- [ ] 保存 checkpoint
- [ ] 交付結果給用戶

## 資料庫 Schema 設計

### essay_submissions（作答記錄表）
```sql
CREATE TABLE essay_submissions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  cache_id INT NOT NULL,  -- 關聯到 qa_cache 表
  question TEXT NOT NULL,
  standard_answer TEXT NOT NULL,
  student_answer TEXT NOT NULL,
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (cache_id) REFERENCES qa_cache(id)
);
```

### essay_gradings（批改結果表）
```sql
CREATE TABLE essay_gradings (
  id INT PRIMARY KEY AUTO_INCREMENT,
  submission_id INT NOT NULL,
  total_score INT NOT NULL,  -- 總分（0-100）
  grade VARCHAR(1) NOT NULL,  -- 等級（A/B/C/D/E）
  content_score INT NOT NULL,  -- 內容完整度（0-40）
  correctness_score INT NOT NULL,  -- 正確性（0-30）
  logic_score INT NOT NULL,  -- 邏輯性（0-15）
  expression_score INT NOT NULL,  -- 表達能力（0-15）
  key_points_covered TEXT,  -- 已答到的關鍵要點（JSON）
  key_points_missed TEXT,  -- 未答到的關鍵要點（JSON）
  detailed_feedback TEXT NOT NULL,  -- 詳細評語
  graded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (submission_id) REFERENCES essay_submissions(id)
);
```

## 多維度評分標準

### 1. 內容完整度（40 分）
- 答案是否涵蓋標準答案的關鍵要點
- 是否有遺漏重要內容

### 2. 正確性（30 分）
- 答案內容是否正確
- 有無錯誤觀念或事實錯誤

### 3. 邏輯性（15 分）
- 論述是否有條理
- 邏輯是否清晰
- 前後是否一致

### 4. 表達能力（15 分）
- 文字表達是否流暢
- 用詞是否恰當
- 語句是否通順

### 等級對應
- A（90-100 分）：優秀，完全掌握
- B（80-89 分）：良好，大致掌握
- C（70-79 分）：尚可，部分掌握
- D（60-69 分）：待加強，理解不足
- E（0-59 分）：不及格，需重新學習

## AI Prompt 設計

```
你是一位專業的申論題批改老師。請根據以下標準答案和學生答案，進行多維度評分和詳細分析。

【題目】
{question}

【標準答案】
{standard_answer}

【學生答案】
{student_answer}

請按照以下維度進行評分（總分 100 分）：
1. 內容完整度（40 分）：答案是否涵蓋標準答案的關鍵要點
2. 正確性（30 分）：答案內容是否正確，有無錯誤觀念
3. 邏輯性（15 分）：論述是否有條理、邏輯清晰
4. 表達能力（15 分）：文字表達是否流暢、用詞是否恰當

請以 JSON 格式返回評分結果：
{
  "content_score": 35,
  "correctness_score": 28,
  "logic_score": 12,
  "expression_score": 10,
  "total_score": 85,
  "grade": "B",
  "key_points_covered": ["要點1", "要點2", "要點4"],
  "key_points_missed": ["要點3", "要點5"],
  "detailed_feedback": "詳細評語和改進建議"
}
```

## 頁面路由

- `/intelligent-zone/essay-practice`：申論題練習頁面
- `/intelligent-zone/essay-history`：作答記錄查詢頁面

## 智能專區入口

在智能專區主頁添加「申論題批改」卡片，點擊後進入申論題練習頁面。
