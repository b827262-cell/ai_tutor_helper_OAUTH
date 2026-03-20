CREATE TABLE `smart_book_chapters` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_number` int NOT NULL,
	`title` varchar(500) NOT NULL,
	`start_page` int NOT NULL,
	`end_page` int NOT NULL,
	`summary` text,
	`guide_questions` json,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_chapters_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_conversations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int,
	`user_id` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` text NOT NULL,
	`page_reference` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`progress_percent` int NOT NULL DEFAULT 0,
	`last_page` int,
	`completed_at` timestamp,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_progress_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_verifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`user_id` int NOT NULL,
	`status` enum('pending','passed','failed') NOT NULL DEFAULT 'pending',
	`question_asked` text,
	`correct_answer` text,
	`page_referenced` int,
	`attempt_count` int NOT NULL DEFAULT 0,
	`passed_at` timestamp,
	`expired_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_verifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_books` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(300) NOT NULL,
	`author` varchar(200),
	`description` text,
	`cover_image_url` varchar(1000),
	`pdf_url` varchar(1000) NOT NULL,
	`pdf_key` varchar(500) NOT NULL,
	`total_pages` int NOT NULL DEFAULT 0,
	`is_public` tinyint NOT NULL DEFAULT 0,
	`require_verification` tinyint NOT NULL DEFAULT 1,
	`verification_mode` enum('ai_quiz','purchase_link','both') NOT NULL DEFAULT 'both',
	`purchase_url` varchar(1000),
	`verification_valid_days` int NOT NULL DEFAULT 30,
	`processing_status` enum('pending','processing','ready','failed') NOT NULL DEFAULT 'pending',
	`processing_step` varchar(500),
	`extracted_text` longtext,
	`page_index` json,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_books_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbc_bookId_idx` ON `smart_book_chapters` (`book_id`);--> statement-breakpoint
CREATE INDEX `sbc_bookId_chapterNumber_idx` ON `smart_book_chapters` (`book_id`,`chapter_number`);--> statement-breakpoint
CREATE INDEX `sbconv_bookId_userId_idx` ON `smart_book_conversations` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbconv_chapterId_idx` ON `smart_book_conversations` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `sbconv_userId_idx` ON `smart_book_conversations` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbp_bookId_userId_idx` ON `smart_book_progress` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbp_userId_idx` ON `smart_book_progress` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbv_bookId_userId_idx` ON `smart_book_verifications` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbv_userId_idx` ON `smart_book_verifications` (`user_id`);--> statement-breakpoint
CREATE INDEX `sbv_status_idx` ON `smart_book_verifications` (`status`);--> statement-breakpoint
CREATE INDEX `sb_isPublic_idx` ON `smart_books` (`is_public`);--> statement-breakpoint
CREATE INDEX `sb_processingStatus_idx` ON `smart_books` (`processing_status`);--> statement-breakpoint
CREATE INDEX `sb_createdBy_idx` ON `smart_books` (`created_by`);