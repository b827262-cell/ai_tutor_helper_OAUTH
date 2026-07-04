CREATE TABLE `ai_classroom_records` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`total_questions` int NOT NULL DEFAULT 0,
	`correct_count` int NOT NULL DEFAULT 0,
	`is_completed` tinyint NOT NULL DEFAULT 0,
	`completed_at` bigint,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `ai_classroom_records_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `acr_userId_idx` ON `ai_classroom_records` (`user_id`);--> statement-breakpoint
CREATE INDEX `acr_bookId_idx` ON `ai_classroom_records` (`book_id`);--> statement-breakpoint
CREATE INDEX `acr_userId_bookId_idx` ON `ai_classroom_records` (`user_id`,`book_id`);