-- 智能題庫系統資料表
-- 建立時間: 2026-03-12

-- 上傳來源檔案（講義/考題）
CREATE TABLE IF NOT EXISTS `ai_question_sources` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `title` varchar(255) NOT NULL,
  `source_type` enum('lecture','exam') NOT NULL COMMENT 'lecture=講義/書本, exam=考題',
  `category` varchar(100) COMMENT '科目分類（沿用知識庫分類）',
  `custom_category` varchar(100) COMMENT '自訂分類',
  `file_url` varchar(1000) COMMENT 'S3 檔案 URL',
  `file_key` varchar(500) COMMENT 'S3 檔案 key',
  `file_name` varchar(255) COMMENT '原始檔名',
  `file_type` enum('pdf','word') NOT NULL COMMENT '檔案類型',
  `extracted_text` longtext COMMENT '解析後的文字內容',
  `chapters` json COMMENT '識別出的章節列表',
  `status` enum('uploading','processing','ready','error') NOT NULL DEFAULT 'uploading',
  `error_message` text,
  `uploaded_by` int NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `aqs_sourceType_idx` (`source_type`),
  INDEX `aqs_category_idx` (`category`),
  INDEX `aqs_status_idx` (`status`),
  INDEX `aqs_uploadedBy_idx` (`uploaded_by`)
);

-- AI 出題設定與生成的題庫
CREATE TABLE IF NOT EXISTS `ai_generated_exams` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `title` varchar(255) NOT NULL,
  `description` text,
  `category` varchar(100) COMMENT '科目分類',
  `custom_category` varchar(100) COMMENT '自訂分類',
  `source_ids` json COMMENT '使用的來源 ID 陣列',
  `source_types` json COMMENT '使用的來源類型',
  `selected_chapters` json COMMENT '選擇的章節',
  `question_types` json COMMENT '題型陣列',
  `total_questions` int NOT NULL DEFAULT 0,
  `difficulty` enum('easy','medium','hard','mixed') NOT NULL DEFAULT 'mixed',
  `point_cost` int NOT NULL DEFAULT 0 COMMENT '作答消耗點數（0=免費）',
  `status` enum('generating','ready','published','archived') NOT NULL DEFAULT 'generating',
  `is_public` tinyint NOT NULL DEFAULT 0 COMMENT '是否對學生公開',
  `generation_prompt` text COMMENT '生成時使用的 prompt',
  `created_by` int NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `age_category_idx` (`category`),
  INDEX `age_status_idx` (`status`),
  INDEX `age_isPublic_idx` (`is_public`),
  INDEX `age_createdBy_idx` (`created_by`)
);

-- AI 生成的單一題目
CREATE TABLE IF NOT EXISTS `ai_generated_questions` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `exam_id` int NOT NULL,
  `sort_order` int NOT NULL DEFAULT 0,
  `question_type` enum('multiple_choice','fill_blank','essay') NOT NULL,
  `question` text NOT NULL,
  `options` json COMMENT '選擇題選項 {A, B, C, D}',
  `correct_answer` text COMMENT '正確答案',
  `explanation` text COMMENT '解析',
  `difficulty` enum('easy','medium','hard') NOT NULL DEFAULT 'medium',
  `score` int NOT NULL DEFAULT 1 COMMENT '此題分數',
  `source_ref` text COMMENT '來源參考（章節/頁碼）',
  `is_edited` tinyint NOT NULL DEFAULT 0 COMMENT '是否被手動編輯過',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `agq_examId_idx` (`exam_id`),
  INDEX `agq_questionType_idx` (`question_type`),
  INDEX `agq_sortOrder_idx` (`sort_order`)
);

-- 學生作答記錄（每次練習）
CREATE TABLE IF NOT EXISTS `ai_exam_attempts` (
  `id` int AUTO_INCREMENT PRIMARY KEY,
  `user_id` int NOT NULL,
  `exam_id` int NOT NULL,
  `points_spent` int NOT NULL DEFAULT 0 COMMENT '消耗點數',
  `started_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `submitted_at` timestamp NULL COMMENT '提交時間',
  `total_questions` int NOT NULL DEFAULT 0,
  `correct_count` int NOT NULL DEFAULT 0,
  `score` int NOT NULL DEFAULT 0 COMMENT '得分',
  `total_score` int NOT NULL DEFAULT 0 COMMENT '滿分',
  `status` enum('in_progress','completed','abandoned') NOT NULL DEFAULT 'in_progress',
  `answers` json COMMENT '所有答案詳情',
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX `aea_userId_idx` (`user_id`),
  INDEX `aea_examId_idx` (`exam_id`),
  INDEX `aea_status_idx` (`status`),
  INDEX `aea_userId_examId_idx` (`user_id`, `exam_id`)
);
