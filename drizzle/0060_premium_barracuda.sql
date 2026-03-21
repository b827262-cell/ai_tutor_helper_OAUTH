CREATE TABLE `smart_book_chapter_daily_verifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`user_id` int NOT NULL,
	`verified_date` varchar(10) NOT NULL,
	`verified_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_chapter_daily_verifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_credit_transactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`amount` int NOT NULL,
	`type` enum('purchase_verify','chapter_verify','challenge_reward','ask_question','admin_grant') NOT NULL,
	`description` varchar(300),
	`balance_after` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_credit_transactions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_credits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`balance` int NOT NULL DEFAULT 0,
	`total_earned` int NOT NULL DEFAULT 0,
	`total_spent` int NOT NULL DEFAULT 0,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_credits_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_learning_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`started_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`last_active_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`ended_at` timestamp,
	`total_minutes` int NOT NULL DEFAULT 0,
	`reminder_sent_at` timestamp,
	CONSTRAINT `smart_book_learning_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`initial_credits` int NOT NULL DEFAULT 30,
	`verify_bonus_credits` int NOT NULL DEFAULT 1,
	`question_cost` int NOT NULL DEFAULT 1,
	`challenge_enabled` tinyint NOT NULL DEFAULT 1,
	`challenge_question_count` int NOT NULL DEFAULT 5,
	`challenge_reward_credits` int NOT NULL DEFAULT 3,
	`chapter_verify_enabled` tinyint NOT NULL DEFAULT 1,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_settings_id` PRIMARY KEY(`id`),
	CONSTRAINT `smart_book_settings_book_id_unique` UNIQUE(`book_id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_unit_qa` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int,
	`qa_type` enum('case_study','question','notice') NOT NULL DEFAULT 'question',
	`page_ref` int,
	`case_label` varchar(200),
	`display_text` text NOT NULL,
	`question_text` text,
	`options` json,
	`correct_answer` varchar(10),
	`explanation` text,
	`sort_order` int NOT NULL DEFAULT 0,
	`is_active` tinyint NOT NULL DEFAULT 1,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_unit_qa_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_unit_qa_answers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`qa_id` int NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`selected_answer` varchar(10),
	`is_correct` tinyint,
	`answered_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_unit_qa_answers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbcdv_bookId_userId_date_idx` ON `smart_book_chapter_daily_verifications` (`book_id`,`user_id`,`verified_date`);--> statement-breakpoint
CREATE INDEX `sbcdv_chapterId_userId_date_idx` ON `smart_book_chapter_daily_verifications` (`chapter_id`,`user_id`,`verified_date`);--> statement-breakpoint
CREATE INDEX `sbct_bookId_userId_idx` ON `smart_book_credit_transactions` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbct_userId_idx` ON `smart_book_credit_transactions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbct_type_idx` ON `smart_book_credit_transactions` (`type`);--> statement-breakpoint
CREATE INDEX `sbc_bookId_userId_idx` ON `smart_book_credits` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbc_userId_idx` ON `smart_book_credits` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbls_bookId_userId_idx` ON `smart_book_learning_sessions` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbls_userId_idx` ON `smart_book_learning_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbs_bookId_idx` ON `smart_book_settings` (`book_id`);--> statement-breakpoint
CREATE INDEX `sbuqa_bookId_idx` ON `smart_book_unit_qa` (`book_id`);--> statement-breakpoint
CREATE INDEX `sbuqa_chapterId_idx` ON `smart_book_unit_qa` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `sbuqa_bookId_chapterId_idx` ON `smart_book_unit_qa` (`book_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `sbuqaa_qaId_userId_idx` ON `smart_book_unit_qa_answers` (`qa_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbuqaa_bookId_userId_idx` ON `smart_book_unit_qa_answers` (`book_id`,`user_id`);