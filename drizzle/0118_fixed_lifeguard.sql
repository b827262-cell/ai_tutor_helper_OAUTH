CREATE TABLE `practice_wrong_book` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`source_type` enum('exam_set','real_exam','ai_exam') NOT NULL,
	`book_id` int,
	`question_text` text,
	`correct_answer` varchar(50),
	`user_answer` varchar(50),
	`wrong_count` int NOT NULL DEFAULT 1,
	`tags` json,
	`note` text,
	`is_resolved` tinyint NOT NULL DEFAULT 0,
	`resolved_at` bigint,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `practice_wrong_book_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `pwb_userId_idx` ON `practice_wrong_book` (`user_id`);--> statement-breakpoint
CREATE INDEX `pwb_userId_sourceType_idx` ON `practice_wrong_book` (`user_id`,`source_type`);--> statement-breakpoint
CREATE INDEX `pwb_userId_questionId_sourceType_idx` ON `practice_wrong_book` (`user_id`,`question_id`,`source_type`);