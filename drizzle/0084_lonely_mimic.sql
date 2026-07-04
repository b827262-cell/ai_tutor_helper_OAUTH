CREATE TABLE `smart_book_question_shown` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`question_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`shown_count` int NOT NULL DEFAULT 0,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_question_shown_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbqsh_userId_questionId_idx` ON `smart_book_question_shown` (`user_id`,`question_id`);--> statement-breakpoint
CREATE INDEX `sbqsh_userId_chapterId_idx` ON `smart_book_question_shown` (`user_id`,`chapter_id`);