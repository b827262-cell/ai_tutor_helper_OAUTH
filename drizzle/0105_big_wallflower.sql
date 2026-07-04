CREATE TABLE `exam_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`note_text` longtext NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `exam_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_set_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`exam_set_id` int NOT NULL,
	`question_no` varchar(20),
	`question_type` enum('choice','essay') NOT NULL DEFAULT 'essay',
	`question_text` longtext NOT NULL,
	`source_year` varchar(20),
	`source_exam` varchar(100),
	`has_answer` tinyint NOT NULL DEFAULT 0,
	`answer_text` longtext,
	`reference_pages` varchar(100),
	`explanation` longtext,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `exam_set_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_set_sub_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`question_id` int NOT NULL,
	`sub_no` varchar(10) NOT NULL,
	`question_text` longtext,
	`answer_text` longtext,
	`points` int DEFAULT 0,
	`sort_order` int NOT NULL DEFAULT 0,
	CONSTRAINT `exam_set_sub_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_sets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`smart_book_id` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`pdf_url` text,
	`pdf_key` varchar(500),
	`year_range` varchar(50),
	`is_published` tinyint NOT NULL DEFAULT 0,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `exam_sets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_wrong_book` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`exam_set_id` int NOT NULL,
	`wrong_count` int NOT NULL DEFAULT 1,
	`last_answer` longtext,
	`last_answered_at` bigint NOT NULL,
	`is_resolved` tinyint NOT NULL DEFAULT 0,
	`resolved_at` bigint,
	`created_at` bigint NOT NULL,
	CONSTRAINT `exam_wrong_book_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `en_userId_idx` ON `exam_notes` (`user_id`);--> statement-breakpoint
CREATE INDEX `en_questionId_idx` ON `exam_notes` (`question_id`);--> statement-breakpoint
CREATE INDEX `en_userId_questionId_idx` ON `exam_notes` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `esq_examSetId_idx` ON `exam_set_questions` (`exam_set_id`);--> statement-breakpoint
CREATE INDEX `esq_questionType_idx` ON `exam_set_questions` (`question_type`);--> statement-breakpoint
CREATE INDEX `essq_questionId_idx` ON `exam_set_sub_questions` (`question_id`);--> statement-breakpoint
CREATE INDEX `es_smartBookId_idx` ON `exam_sets` (`smart_book_id`);--> statement-breakpoint
CREATE INDEX `es_isPublished_idx` ON `exam_sets` (`is_published`);--> statement-breakpoint
CREATE INDEX `ewb_userId_idx` ON `exam_wrong_book` (`user_id`);--> statement-breakpoint
CREATE INDEX `ewb_questionId_idx` ON `exam_wrong_book` (`question_id`);--> statement-breakpoint
CREATE INDEX `ewb_userId_questionId_idx` ON `exam_wrong_book` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `ewb_isResolved_idx` ON `exam_wrong_book` (`is_resolved`);