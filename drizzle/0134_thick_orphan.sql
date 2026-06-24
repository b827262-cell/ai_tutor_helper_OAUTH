CREATE TABLE `ai_msg_highlights` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`session_id` varchar(100) NOT NULL,
	`msg_index` int NOT NULL,
	`highlights` json NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `ai_msg_highlights_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ask_teacher_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`student_id` int NOT NULL,
	`teacher_id` int,
	`note_id` int,
	`note_type` varchar(20) DEFAULT 'note',
	`note_content` text,
	`question_text` text NOT NULL,
	`status` enum('pending','replied') NOT NULL DEFAULT 'pending',
	`reply_text` text,
	`reply_image_url` varchar(1000),
	`replied_at` bigint,
	`created_at` bigint NOT NULL DEFAULT 0,
	`updated_at` bigint NOT NULL DEFAULT 0,
	CONSTRAINT `ask_teacher_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `bank_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bank_id` int NOT NULL,
	`user_id` int NOT NULL,
	`seq_no` int NOT NULL,
	`question_text` text NOT NULL,
	`options_json` json,
	`answer` varchar(10),
	`explanation` text,
	`reference_answer` text,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `bank_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `book_custom_suggestions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`question` varchar(300) NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`is_active` tinyint NOT NULL DEFAULT 1,
	`source` enum('manual','ai_generated','from_chapter') NOT NULL DEFAULT 'manual',
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	`created_by` int,
	CONSTRAINT `book_custom_suggestions_id` PRIMARY KEY(`id`),
	CONSTRAINT `bcs_book_question_unique` UNIQUE(`book_id`,`question`)
);
--> statement-breakpoint
CREATE TABLE `book_suggestion_cache` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`question` varchar(200) NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `book_suggestion_cache_id` PRIMARY KEY(`id`),
	CONSTRAINT `bsc_bookId_question_uniq` UNIQUE(`book_id`,`question`)
);
--> statement-breakpoint
CREATE TABLE `book_voucher_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`voucher_code` varchar(100) NOT NULL,
	`credits_granted` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	CONSTRAINT `book_voucher_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `essay_ai_analyses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question_id` int NOT NULL,
	`user_id` int NOT NULL,
	`ai_provider` varchar(50) NOT NULL,
	`ai_label` varchar(100) NOT NULL,
	`analysis_text` text NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `essay_ai_analyses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_practice_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`source_question_id` int NOT NULL,
	`shuffled_options` json NOT NULL,
	`shuffled_correct_index` int NOT NULL,
	`user_answer` int,
	`is_correct` tinyint,
	`answered_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `exam_practice_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_source_book_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source_book_id` int NOT NULL,
	`target_book_id` int NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `exam_source_book_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `esbl_unique_idx` UNIQUE(`source_book_id`,`target_book_id`)
);
--> statement-breakpoint
CREATE TABLE `exam_source_question_excludes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`link_id` int NOT NULL,
	`question_id` int NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `exam_source_question_excludes_id` PRIMARY KEY(`id`),
	CONSTRAINT `esqe_unique_idx` UNIQUE(`link_id`,`question_id`)
);
--> statement-breakpoint
CREATE TABLE `exam_source_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int,
	`exam_name` varchar(200) NOT NULL,
	`exam_year` int,
	`question_no` int,
	`question` text NOT NULL,
	`options` json NOT NULL,
	`correct_index` int NOT NULL,
	`explanation` text,
	`source_page` int,
	`source_label` varchar(300),
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`review_note` text,
	`reviewed_by` int,
	`reviewed_at` timestamp,
	`content_hash` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `exam_source_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `import_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token` varchar(64) NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`expires_at` timestamp NOT NULL,
	`used_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `import_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `import_tokens_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `pdf_answer_masks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`page` int NOT NULL,
	`masks` text NOT NULL DEFAULT ('[]'),
	`updated_at` bigint NOT NULL,
	CONSTRAINT `pdf_answer_masks_id` PRIMARY KEY(`id`),
	CONSTRAINT `pam_unique_idx` UNIQUE(`user_id`,`book_id`,`page`)
);
--> statement-breakpoint
CREATE TABLE `pdf_highlights` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`page_number` int NOT NULL,
	`color` varchar(20) NOT NULL DEFAULT '#FFFF00',
	`mark_data` json NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `pdf_highlights_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pdf_image_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`page_number` int NOT NULL,
	`source` varchar(20) NOT NULL DEFAULT 'book',
	`title` varchar(200),
	`image_url` varchar(1000) NOT NULL,
	`background_image_url` varchar(1000),
	`drawing_json` longtext,
	`chapter_name` varchar(255),
	`sort_order` int NOT NULL DEFAULT 0,
	`video_time_sec` int,
	`unit_id` int,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `pdf_image_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `persona_book_bindings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chat_style` varchar(50) NOT NULL,
	`book_id` int NOT NULL,
	`is_active` tinyint NOT NULL DEFAULT 1,
	`created_at` bigint NOT NULL DEFAULT 0,
	`updated_at` bigint NOT NULL DEFAULT 0,
	CONSTRAINT `persona_book_bindings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `persona_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`chat_style` varchar(50) NOT NULL,
	`title` varchar(100),
	`specialty` varchar(500),
	`show_linked_books` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL DEFAULT 0,
	`updated_at` bigint NOT NULL DEFAULT 0,
	CONSTRAINT `persona_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `persona_settings_chat_style_unique` UNIQUE(`chat_style`)
);
--> statement-breakpoint
CREATE TABLE `personal_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`pdf_id` int,
	`page_number` int,
	`chapter_id` int,
	`title` varchar(255),
	`questions_json` json NOT NULL,
	`question_count` int DEFAULT 0,
	`status` enum('private','submitted','approved','rejected') NOT NULL DEFAULT 'private',
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `personal_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `preview_jobs` (
	`id` varchar(64) NOT NULL,
	`status` enum('pending','running','done','error') NOT NULL DEFAULT 'pending',
	`progress` varchar(255),
	`result_json` longtext,
	`error_msg` varchar(500),
	`input_json` text,
	`created_at` bigint NOT NULL DEFAULT 0,
	`updated_at` bigint NOT NULL DEFAULT 0,
	CONSTRAINT `preview_jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_bank_book_links` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bank_set_id` int NOT NULL,
	`book_id` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `question_bank_book_links_id` PRIMARY KEY(`id`),
	CONSTRAINT `qbbl_unique_idx` UNIQUE(`bank_set_id`,`book_id`)
);
--> statement-breakpoint
CREATE TABLE `question_bank_practice_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`shuffled_options` json NOT NULL,
	`shuffled_correct_index` int NOT NULL,
	`user_answer` int,
	`is_correct` tinyint,
	`answered_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `question_bank_practice_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_bank_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`bank_set_id` int NOT NULL,
	`question_no` int,
	`source_page` int,
	`page_image_url` text,
	`question` text NOT NULL,
	`question_html` text,
	`options` json NOT NULL,
	`correct_index` int NOT NULL,
	`explanation` text,
	`source_label` varchar(300),
	`question_type` enum('choice','essay','judgment','non_choice','unknown') NOT NULL DEFAULT 'unknown',
	`has_table` tinyint NOT NULL DEFAULT 0,
	`is_hidden` tinyint NOT NULL DEFAULT 0,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`review_note` text,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `question_bank_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_bank_sets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`subject` varchar(100),
	`exam_year` int,
	`exam_name` varchar(200),
	`pdf_url` text,
	`pdf_key` varchar(500),
	`total_pages` int NOT NULL DEFAULT 0,
	`status` enum('draft','published') NOT NULL DEFAULT 'draft',
	`description` text,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `question_bank_sets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_banks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int,
	`title` varchar(255) NOT NULL,
	`question_type` enum('choice','essay') NOT NULL DEFAULT 'choice',
	`description` text,
	`question_count` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `question_banks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_ai_cache` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`page_num` int,
	`chapter_label` varchar(300),
	`cache_type` varchar(100) NOT NULL,
	`custom_btn_id` int,
	`content` longtext NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_ai_cache_id` PRIMARY KEY(`id`),
	CONSTRAINT `sbac_unique_page_idx` UNIQUE(`book_id`,`page_num`,`cache_type`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_essay_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`question` text NOT NULL,
	`reference_answer` text NOT NULL,
	`difficulty` enum('easy','medium','hard') NOT NULL DEFAULT 'medium',
	`content_hash` varchar(64) NOT NULL,
	`is_hidden` tinyint DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_essay_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_pages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`page_number` int NOT NULL,
	`page_url` varchar(1000) NOT NULL,
	`page_key` varchar(500) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_pages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_quick_buttons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`label` varchar(100) NOT NULL,
	`input_type` enum('none','abcd','text') NOT NULL DEFAULT 'none',
	`prompt_template` text NOT NULL,
	`abcd_label` varchar(200),
	`text_label` varchar(200),
	`sort_order` int NOT NULL DEFAULT 0,
	`is_enabled` tinyint NOT NULL DEFAULT 1,
	`enable_cache` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `smart_book_quick_buttons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_book_relations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`solve_book_id` int NOT NULL,
	`smart_book_id` int NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `smart_solve_book_relations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_books` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`title` varchar(300) NOT NULL,
	`year` int,
	`author` varchar(200),
	`pdf_url` varchar(1000) NOT NULL,
	`pdf_key` varchar(500) NOT NULL,
	`total_pages` int NOT NULL DEFAULT 0,
	`processing_status` enum('pending','detecting','extracting','ready','failed') NOT NULL DEFAULT 'pending',
	`processing_step` varchar(500),
	`cover_url` varchar(1000),
	`book_type` enum('by_session','by_topic') NOT NULL DEFAULT 'by_session',
	`is_public` tinyint NOT NULL DEFAULT 0,
	`hide_essay_questions` tinyint NOT NULL DEFAULT 0,
	`sort_order` int NOT NULL DEFAULT 0,
	`category` varchar(100),
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_solve_books_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_mock_exams` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`session_id` int,
	`total_questions` int NOT NULL,
	`correct_count` int NOT NULL DEFAULT 0,
	`status` enum('in_progress','completed') NOT NULL DEFAULT 'in_progress',
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`completed_at` timestamp,
	CONSTRAINT `smart_solve_mock_exams_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`session_id` int NOT NULL,
	`book_id` int NOT NULL,
	`question_number` int,
	`question_type` enum('multiple_choice','essay') NOT NULL,
	`question_text` mediumtext NOT NULL,
	`option_a` mediumtext,
	`option_b` mediumtext,
	`option_c` mediumtext,
	`option_d` mediumtext,
	`correct_answer` varchar(10),
	`explanation` mediumtext,
	`model_answer` mediumtext,
	`practical_note` mediumtext,
	`pdf_page` int,
	`source_tag` varchar(100),
	`source_year` int,
	`source_school` varchar(100),
	`sort_order` int NOT NULL DEFAULT 0,
	`is_ai_answered` tinyint NOT NULL DEFAULT 0,
	`is_ai_explained` tinyint NOT NULL DEFAULT 0,
	`ai_explanation` mediumtext,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_solve_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`session_id` int NOT NULL,
	`book_id` int NOT NULL,
	`question_type` enum('multiple_choice','essay') NOT NULL,
	`user_answer` text,
	`is_correct` tinyint,
	`ai_grading` text,
	`ai_score` int,
	`is_learned` tinyint NOT NULL DEFAULT 0,
	`added_to_note` tinyint NOT NULL DEFAULT 0,
	`helper_image_url` text,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_solve_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`solve_book_id` int NOT NULL,
	`book_id` int NOT NULL,
	`title` varchar(300) NOT NULL,
	`exam_category` varchar(200),
	`exam_subject` varchar(200),
	`start_page` int,
	`end_page` int,
	`sort_order` int NOT NULL DEFAULT 0,
	`source` enum('ai_detected','manual') NOT NULL DEFAULT 'ai_detected',
	`question_type_hint` enum('multiple_choice_only','essay_only','mixed','auto') NOT NULL DEFAULT 'auto',
	`has_answer` tinyint NOT NULL DEFAULT 1,
	`has_explanation` tinyint NOT NULL DEFAULT 1,
	`source_category` enum('university_exam','national_exam','mixed','unknown') NOT NULL DEFAULT 'unknown',
	`decompose_notes` varchar(500),
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_solve_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_solve_timed_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`solve_book_id` int NOT NULL,
	`session_ids` text NOT NULL,
	`total_minutes` int NOT NULL,
	`limit_count` int,
	`total_questions` int NOT NULL,
	`answered_count` int NOT NULL,
	`correct_count` int NOT NULL,
	`used_seconds` int NOT NULL,
	`is_timeout` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	CONSTRAINT `smart_solve_timed_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_chapter_unlocks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`book_id` int NOT NULL,
	`unlocked_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `user_chapter_unlocks_id` PRIMARY KEY(`id`),
	CONSTRAINT `ucu_user_chapter_uq` UNIQUE(`user_id`,`chapter_id`)
);
--> statement-breakpoint
CREATE TABLE `watermark_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`is_enabled` tinyint NOT NULL DEFAULT 1,
	`text_enabled` tinyint NOT NULL DEFAULT 1,
	`text_template` varchar(300) NOT NULL DEFAULT '{voucherCode}',
	`font_size` int NOT NULL DEFAULT 20,
	`font_color` varchar(20) NOT NULL DEFAULT '#888888',
	`image_enabled` tinyint NOT NULL DEFAULT 0,
	`image_url` varchar(1000),
	`image_key` varchar(500),
	`image_width` int NOT NULL DEFAULT 80,
	`image_height` int NOT NULL DEFAULT 80,
	`opacity` int NOT NULL DEFAULT 25,
	`rotation` int NOT NULL DEFAULT -30,
	`repeat_x` int NOT NULL DEFAULT 2,
	`repeat_y` int NOT NULL DEFAULT 3,
	`voucher_enabled` tinyint NOT NULL DEFAULT 0,
	`voucher_prompt` varchar(300) NOT NULL DEFAULT '請輸入您的購書憑證編號以解鎖閱讀',
	`updated_at` bigint NOT NULL,
	`updated_by` int,
	CONSTRAINT `watermark_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
DROP INDEX `parc_bookId_page_type_idx` ON `page_ai_response_cache`;--> statement-breakpoint
DROP INDEX `tsvc_subjectId_idx` ON `tutor_subject_video_courses`;--> statement-breakpoint
DROP INDEX `tsvc_videoCourseId_idx` ON `tutor_subject_video_courses`;--> statement-breakpoint
DROP INDEX `tsvc_subjectId_videoCourseId_idx` ON `tutor_subject_video_courses`;--> statement-breakpoint
ALTER TABLE `credit_transactions` MODIFY COLUMN `type` enum('initial_grant','admin_add','image_upload','ai_analysis','learning_screenshot','classroom_upload','purchase','daily_grant','points_purchase','chat_message','web_search','regenerate_outline','regenerate_quiz','chapter_image_upload','extra_service','new_conversation','quiz_reward','qa_view','chapter_quiz_deduct','mock_exam_deduct','tutor_chat_detail','tutor_chat_classroom','tutor_chat_book','tutor_chat_lecture','tutor_chat_practice','tutor_chat_notes','tutor_chat_exam','book_voucher_redeem') NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` MODIFY COLUMN `book_id` int;--> statement-breakpoint
ALTER TABLE `tutor_subject_video_courses` MODIFY COLUMN `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP;--> statement-breakpoint
ALTER TABLE `conversations` ADD `is_trial_hidden` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `is_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `access_type` enum('free','points','paid') DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `points_required` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `lesson_points` mediumtext;--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `lesson_points_status` varchar(20) DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `toc_code` varchar(30);--> statement-breakpoint
ALTER TABLE `smart_book_review_questions` ADD `quiz_mode` enum('variation','option_swap') DEFAULT 'variation';--> statement-breakpoint
ALTER TABLE `smart_book_review_questions` ADD `is_hidden` tinyint DEFAULT 0;--> statement-breakpoint
ALTER TABLE `smart_book_review_questions` ADD `source_info` varchar(255);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `drawing_items` longtext;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `ai_source` varchar(50);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `pdf_page` int;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `group_id` varchar(64);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `group_name` varchar(200);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `note_type` varchar(20);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `question_text` text;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `standard_answer` varchar(50);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `compare_result` text;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `essay_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `quiz_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `practice_book_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `practice_mock_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `practice_wrongbook_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `practice_linked_exam_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `note_ask_teacher_enabled` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `enable_answer_mask` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_settings` ADD `enable_chapter_summary_btn` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `batch_page_cache_progress` json;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `purchase_gift_credits` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `content_type` enum('book','handout') DEFAULT 'book' NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `member_join_url` varchar(1000);--> statement-breakpoint
ALTER TABLE `smart_books` ADD `teacher_bio` text;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `md_shared_search` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `related_books` json;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `quick_button_config` json;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `tab_config` json;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `use_md_text` tinyint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `sort_order` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `structure_level` int DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `processing_stats` json;--> statement-breakpoint
ALTER TABLE `smart_books` ADD `toc_code_cache` json;--> statement-breakpoint
ALTER TABLE `tutor_subjects` ADD `subject_focus` text;--> statement-breakpoint
ALTER TABLE `tutor_subjects` ADD `show_linked_books` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `user_preferences` ADD `sidebar_hidden` text;--> statement-breakpoint
ALTER TABLE `users` ADD `identity_type` enum('ibrain','gaodian','book_buyer','trial','unset') DEFAULT 'unset';--> statement-breakpoint
ALTER TABLE `users` ADD `member_account` varchar(255);--> statement-breakpoint
ALTER TABLE `users` ADD `trial_reset_date` varchar(10);--> statement-breakpoint
ALTER TABLE `users` ADD `watermark_code` varchar(20);--> statement-breakpoint
ALTER TABLE `video_courses` ADD `smart_book_id` int;--> statement-breakpoint
ALTER TABLE `video_courses` ADD `teacher_name` varchar(100);--> statement-breakpoint
ALTER TABLE `video_courses` ADD `teacher_bio` text;--> statement-breakpoint
ALTER TABLE `page_ai_response_cache` ADD CONSTRAINT `parc_bookId_page_type_uidx` UNIQUE(`book_id`,`page`,`question_type`);--> statement-breakpoint
CREATE INDEX `amh_userId_session_idx` ON `ai_msg_highlights` (`user_id`,`session_id`);--> statement-breakpoint
CREATE INDEX `amh_session_msg_idx` ON `ai_msg_highlights` (`session_id`,`msg_index`);--> statement-breakpoint
CREATE INDEX `bq_bankId_idx` ON `bank_questions` (`bank_id`);--> statement-breakpoint
CREATE INDEX `bq_userId_idx` ON `bank_questions` (`user_id`);--> statement-breakpoint
CREATE INDEX `bq_seqNo_idx` ON `bank_questions` (`seq_no`);--> statement-breakpoint
CREATE INDEX `bcs_book_idx` ON `book_custom_suggestions` (`book_id`);--> statement-breakpoint
CREATE INDEX `bcs_book_active_idx` ON `book_custom_suggestions` (`book_id`,`is_active`);--> statement-breakpoint
CREATE INDEX `bsc_bookId_idx` ON `book_suggestion_cache` (`book_id`);--> statement-breakpoint
CREATE INDEX `bvr_user_book_idx` ON `book_voucher_records` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `bvr_voucher_idx` ON `book_voucher_records` (`voucher_code`);--> statement-breakpoint
CREATE INDEX `eaa_questionId_idx` ON `essay_ai_analyses` (`question_id`);--> statement-breakpoint
CREATE INDEX `eaa_userId_idx` ON `essay_ai_analyses` (`user_id`);--> statement-breakpoint
CREATE INDEX `epr_userId_bookId_idx` ON `exam_practice_records` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `epr_sourceQuestionId_idx` ON `exam_practice_records` (`source_question_id`);--> statement-breakpoint
CREATE INDEX `esbl_sourceBookId_idx` ON `exam_source_book_links` (`source_book_id`);--> statement-breakpoint
CREATE INDEX `esbl_targetBookId_idx` ON `exam_source_book_links` (`target_book_id`);--> statement-breakpoint
CREATE INDEX `esqe_linkId_idx` ON `exam_source_question_excludes` (`link_id`);--> statement-breakpoint
CREATE INDEX `esq_bookId_idx` ON `exam_source_questions` (`book_id`);--> statement-breakpoint
CREATE INDEX `esq_chapterId_idx` ON `exam_source_questions` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `esq_status_idx` ON `exam_source_questions` (`status`);--> statement-breakpoint
CREATE INDEX `esq_contentHash_idx` ON `exam_source_questions` (`content_hash`);--> statement-breakpoint
CREATE INDEX `esq_bookId_status_idx` ON `exam_source_questions` (`book_id`,`status`);--> statement-breakpoint
CREATE INDEX `it_token_idx` ON `import_tokens` (`token`);--> statement-breakpoint
CREATE INDEX `it_userId_idx` ON `import_tokens` (`user_id`);--> statement-breakpoint
CREATE INDEX `pam_userId_bookId_idx` ON `pdf_answer_masks` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `ph_userId_bookId_idx` ON `pdf_highlights` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `ph_bookId_page_idx` ON `pdf_highlights` (`book_id`,`page_number`);--> statement-breakpoint
CREATE INDEX `pin_userId_bookId_idx` ON `pdf_image_notes` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `pin_userId_bookId_page_idx` ON `pdf_image_notes` (`user_id`,`book_id`,`page_number`);--> statement-breakpoint
CREATE INDEX `pbb_chatStyle_idx` ON `persona_book_bindings` (`chat_style`);--> statement-breakpoint
CREATE INDEX `pbb_bookId_idx` ON `persona_book_bindings` (`book_id`);--> statement-breakpoint
CREATE INDEX `pq_userId_idx` ON `personal_questions` (`user_id`);--> statement-breakpoint
CREATE INDEX `pq_pdfId_idx` ON `personal_questions` (`pdf_id`);--> statement-breakpoint
CREATE INDEX `pq_status_idx` ON `personal_questions` (`status`);--> statement-breakpoint
CREATE INDEX `pq_createdAt_idx` ON `personal_questions` (`created_at`);--> statement-breakpoint
CREATE INDEX `qbbl_bankSetId_idx` ON `question_bank_book_links` (`bank_set_id`);--> statement-breakpoint
CREATE INDEX `qbbl_bookId_idx` ON `question_bank_book_links` (`book_id`);--> statement-breakpoint
CREATE INDEX `qbpr_userId_idx` ON `question_bank_practice_records` (`user_id`);--> statement-breakpoint
CREATE INDEX `qbpr_questionId_idx` ON `question_bank_practice_records` (`question_id`);--> statement-breakpoint
CREATE INDEX `qbq_bankSetId_idx` ON `question_bank_questions` (`bank_set_id`);--> statement-breakpoint
CREATE INDEX `qbq_status_idx` ON `question_bank_questions` (`status`);--> statement-breakpoint
CREATE INDEX `qbq_bankSetId_status_idx` ON `question_bank_questions` (`bank_set_id`,`status`);--> statement-breakpoint
CREATE INDEX `qbs_status_idx` ON `question_bank_sets` (`status`);--> statement-breakpoint
CREATE INDEX `qbs_subject_idx` ON `question_bank_sets` (`subject`);--> statement-breakpoint
CREATE INDEX `qb_userId_idx` ON `question_banks` (`user_id`);--> statement-breakpoint
CREATE INDEX `qb_bookId_idx` ON `question_banks` (`book_id`);--> statement-breakpoint
CREATE INDEX `qb_createdAt_idx` ON `question_banks` (`created_at`);--> statement-breakpoint
CREATE INDEX `sbac_bookId_idx` ON `smart_book_ai_cache` (`book_id`);--> statement-breakpoint
CREATE INDEX `sbac_bookId_pageNum_idx` ON `smart_book_ai_cache` (`book_id`,`page_num`);--> statement-breakpoint
CREATE INDEX `sbac_bookId_cacheType_idx` ON `smart_book_ai_cache` (`book_id`,`cache_type`);--> statement-breakpoint
CREATE INDEX `sbeq_bookId_chapterId_idx` ON `smart_book_essay_questions` (`book_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `sbeq_contentHash_idx` ON `smart_book_essay_questions` (`content_hash`);--> statement-breakpoint
CREATE INDEX `sbeq_difficulty_idx` ON `smart_book_essay_questions` (`difficulty`);--> statement-breakpoint
CREATE INDEX `sbp_bookId_idx` ON `smart_book_pages` (`book_id`);--> statement-breakpoint
CREATE INDEX `sbp_bookId_pageNumber_idx` ON `smart_book_pages` (`book_id`,`page_number`);--> statement-breakpoint
CREATE INDEX `sbqb_bookId_idx` ON `smart_book_quick_buttons` (`book_id`);--> statement-breakpoint
CREATE INDEX `ssbr_solveBookId_idx` ON `smart_solve_book_relations` (`solve_book_id`);--> statement-breakpoint
CREATE INDEX `ssbr_smartBookId_idx` ON `smart_solve_book_relations` (`smart_book_id`);--> statement-breakpoint
CREATE INDEX `ssb_bookId_idx` ON `smart_solve_books` (`book_id`);--> statement-breakpoint
CREATE INDEX `ssb_isPublic_idx` ON `smart_solve_books` (`is_public`);--> statement-breakpoint
CREATE INDEX `ssme_userId_bookId_idx` ON `smart_solve_mock_exams` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `ssq_sessionId_idx` ON `smart_solve_questions` (`session_id`);--> statement-breakpoint
CREATE INDEX `ssq_bookId_idx` ON `smart_solve_questions` (`book_id`);--> statement-breakpoint
CREATE INDEX `ssq_sessionId_sortOrder_idx` ON `smart_solve_questions` (`session_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `ssr_userId_bookId_idx` ON `smart_solve_records` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `ssr_userId_questionId_idx` ON `smart_solve_records` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `ssr_userId_isCorrect_idx` ON `smart_solve_records` (`user_id`,`is_correct`);--> statement-breakpoint
CREATE INDEX `sss_bookId_idx` ON `smart_solve_sessions` (`book_id`);--> statement-breakpoint
CREATE INDEX `sss_bookId_sortOrder_idx` ON `smart_solve_sessions` (`book_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `sstr_userId_idx` ON `smart_solve_timed_records` (`user_id`);--> statement-breakpoint
CREATE INDEX `sstr_solveBookId_idx` ON `smart_solve_timed_records` (`solve_book_id`);--> statement-breakpoint
CREATE INDEX `ucu_userId_chapterId_idx` ON `user_chapter_unlocks` (`user_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `ucu_userId_bookId_idx` ON `user_chapter_unlocks` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `sbrq_quizMode_idx` ON `smart_book_review_questions` (`quiz_mode`);--> statement-breakpoint
CREATE INDEX `sb_sortOrder_idx` ON `smart_books` (`sort_order`);