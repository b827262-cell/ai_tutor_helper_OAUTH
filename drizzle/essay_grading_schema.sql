-- 申論題作答記錄表
CREATE TABLE IF NOT EXISTS essay_submissions (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  cache_id INT NOT NULL,  -- 關聯到 qa_cache 表
  question TEXT NOT NULL,
  standard_answer TEXT NOT NULL,
  student_answer TEXT NOT NULL,
  submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX user_id_idx (user_id),
  INDEX cache_id_idx (cache_id),
  INDEX submitted_at_idx (submitted_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (cache_id) REFERENCES qa_cache(id) ON DELETE CASCADE
);

-- 申論題批改結果表
CREATE TABLE IF NOT EXISTS essay_gradings (
  id INT PRIMARY KEY AUTO_INCREMENT,
  submission_id INT NOT NULL,
  total_score INT NOT NULL,  -- 總分（0-100）
  grade VARCHAR(1) NOT NULL,  -- 等級（A/B/C/D/E）
  content_score INT NOT NULL,  -- 內容完整度（0-40）
  correctness_score INT NOT NULL,  -- 正確性（0-30）
  logic_score INT NOT NULL,  -- 邏輯性（0-15）
  expression_score INT NOT NULL,  -- 表達能力（0-15）
  key_points_covered JSON,  -- 已答到的關鍵要點
  key_points_missed JSON,  -- 未答到的關鍵要點
  detailed_feedback TEXT NOT NULL,  -- 詳細評語
  graded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX submission_id_idx (submission_id),
  INDEX total_score_idx (total_score),
  INDEX graded_at_idx (graded_at),
  FOREIGN KEY (submission_id) REFERENCES essay_submissions(id) ON DELETE CASCADE
);
