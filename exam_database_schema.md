# 考題資料庫 Schema 設計

## 資料表結構

### 1. exam_categories（考試類型）

| 欄位名稱 | 類型 | 說明 | 約束 |
|---------|------|------|------|
| id | INTEGER | 主鍵 | PRIMARY KEY, AUTO_INCREMENT |
| name | VARCHAR(100) | 考試類型名稱 | NOT NULL |
| description | TEXT | 描述 | |
| created_at | TIMESTAMP | 建立時間 | DEFAULT CURRENT_TIMESTAMP |

**範例資料**：
- 公務人員高等考試三級考試
- 公務人員普通考試
- 公務人員初等考試
- 專門職業及技術人員高等考試

### 2. exam_subjects（科目）

| 欄位名稱 | 類型 | 說明 | 約束 |
|---------|------|------|------|
| id | INTEGER | 主鍵 | PRIMARY KEY, AUTO_INCREMENT |
| category_id | INTEGER | 考試類型 ID | FOREIGN KEY |
| name | VARCHAR(100) | 科目名稱 | NOT NULL |
| description | TEXT | 描述 | |
| created_at | TIMESTAMP | 建立時間 | DEFAULT CURRENT_TIMESTAMP |

**範例資料**：
- 民法
- 行政法
- 憲法
- 刑法
- 會計學
- 審計學
- 稅務法規
- 資料結構

### 3. exam_questions（題目）

| 欄位名稱 | 類型 | 說明 | 約束 |
|---------|------|------|------|
| id | INTEGER | 主鍵 | PRIMARY KEY, AUTO_INCREMENT |
| subject_id | INTEGER | 科目 ID | FOREIGN KEY |
| year | INTEGER | 考試年度 | NOT NULL |
| question_type | ENUM | 題型 | 'multiple_choice', 'essay' |
| difficulty | ENUM | 難度 | 'easy', 'medium', 'hard' |
| question_text | TEXT | 題目內容 | NOT NULL |
| option_a | TEXT | 選項 A | |
| option_b | TEXT | 選項 B | |
| option_c | TEXT | 選項 C | |
| option_d | TEXT | 選項 D | |
| correct_answer | VARCHAR(10) | 正確答案 | |
| explanation | TEXT | 解析 | |
| source_url | TEXT | 來源 URL | |
| created_at | TIMESTAMP | 建立時間 | DEFAULT CURRENT_TIMESTAMP |
| updated_at | TIMESTAMP | 更新時間 | DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP |

**說明**：
- `question_type`：選擇題（multiple_choice）或申論題（essay）
- `difficulty`：簡單（easy）、中等（medium）、困難（hard）
- 申論題的 `option_*` 欄位為空，`correct_answer` 為空
- `explanation` 包含詳細解析和參考資料

### 4. user_practice_history（用戶練習記錄）

| 欄位名稱 | 類型 | 說明 | 約束 |
|---------|------|------|------|
| id | INTEGER | 主鍵 | PRIMARY KEY, AUTO_INCREMENT |
| user_id | INTEGER | 用戶 ID | FOREIGN KEY |
| question_id | INTEGER | 題目 ID | FOREIGN KEY |
| user_answer | VARCHAR(10) | 用戶答案 | |
| is_correct | BOOLEAN | 是否正確 | |
| time_spent | INTEGER | 答題時間（秒） | |
| created_at | TIMESTAMP | 答題時間 | DEFAULT CURRENT_TIMESTAMP |

### 5. user_question_stats（用戶答題統計）

| 欄位名稱 | 類型 | 說明 | 約束 |
|---------|------|------|------|
| id | INTEGER | 主鍵 | PRIMARY KEY, AUTO_INCREMENT |
| user_id | INTEGER | 用戶 ID | FOREIGN KEY |
| subject_id | INTEGER | 科目 ID | FOREIGN KEY |
| total_questions | INTEGER | 總題數 | DEFAULT 0 |
| correct_count | INTEGER | 答對題數 | DEFAULT 0 |
| accuracy_rate | DECIMAL(5,2) | 正確率 | |
| last_practice_at | TIMESTAMP | 最後練習時間 | |
| updated_at | TIMESTAMP | 更新時間 | DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP |

**說明**：
- `accuracy_rate` = (correct_count / total_questions) * 100
- 每次答題後更新統計資料

## 索引設計

```sql
-- exam_subjects 表
CREATE INDEX idx_subject_category ON exam_subjects(category_id);

-- exam_questions 表
CREATE INDEX idx_question_subject ON exam_questions(subject_id);
CREATE INDEX idx_question_year ON exam_questions(year);
CREATE INDEX idx_question_difficulty ON exam_questions(difficulty);

-- user_practice_history 表
CREATE INDEX idx_practice_user ON user_practice_history(user_id);
CREATE INDEX idx_practice_question ON user_practice_history(question_id);
CREATE INDEX idx_practice_created ON user_practice_history(created_at);

-- user_question_stats 表
CREATE INDEX idx_stats_user ON user_question_stats(user_id);
CREATE INDEX idx_stats_subject ON user_question_stats(subject_id);
CREATE UNIQUE INDEX idx_stats_user_subject ON user_question_stats(user_id, subject_id);
```

## AI 推薦演算法設計

### 推薦邏輯

1. **基於錯題**：優先推薦用戶答錯過的題目類型
2. **基於科目弱點**：推薦正確率較低的科目
3. **基於難度**：根據用戶程度推薦適當難度的題目
4. **基於學習進度**：推薦尚未練習過的題目

### 推薦權重

```
推薦分數 = 錯題權重 * 0.4 + 科目弱點權重 * 0.3 + 難度適配權重 * 0.2 + 新題權重 * 0.1
```

### 推薦流程

1. 獲取用戶答題統計（各科目正確率）
2. 識別弱點科目（正確率 < 70%）
3. 獲取用戶錯題記錄
4. 計算每個題目的推薦分數
5. 返回推薦分數最高的 N 題

## 種子資料範例

### 考試類型

```sql
INSERT INTO exam_categories (name, description) VALUES
('公務人員高等考試三級考試', '高考三級，相當於大學畢業程度'),
('公務人員普通考試', '普考，相當於高中職畢業程度'),
('公務人員初等考試', '初等考試，不限學歷'),
('專門職業及技術人員高等考試', '專技高考，如會計師、律師等');
```

### 科目

```sql
INSERT INTO exam_subjects (category_id, name, description) VALUES
(1, '民法', '民法總則、債編、物權、親屬、繼承'),
(1, '行政法', '行政法總論、行政程序法、行政訴訟法'),
(1, '憲法', '憲法本文、增修條文、大法官解釋'),
(1, '會計學', '中級會計學、財務報表分析'),
(1, '審計學', '審計準則、查核程序');
```

### 題目範例

```sql
INSERT INTO exam_questions (subject_id, year, question_type, difficulty, question_text, option_a, option_b, option_c, option_d, correct_answer, explanation) VALUES
(1, 114, 'multiple_choice', 'medium', 
'下列何者為民法上的自然人？', 
'(A) 公司', 
'(B) 政府機關', 
'(C) 未成年人', 
'(D) 財團法人',
'C',
'民法上的自然人是指有生命的個人，包括未成年人。公司、政府機關、財團法人都是法人，不是自然人。');
```

## 下一步

1. 在 `drizzle/schema.ts` 中定義資料表結構
2. 執行資料庫遷移（`pnpm db:push`）
3. 實作試題管理 API
4. 實作 AI 推薦邏輯
5. 開發前端練習介面
