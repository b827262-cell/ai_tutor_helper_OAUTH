CREATE TABLE `smart_book_chapter_completions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`user_id` int NOT NULL,
	`summary` text NOT NULL,
	`key_points` text,
	`completed_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`credits_earned` int NOT NULL DEFAULT 0,
	`quiz_score` int,
	`quiz_completed` tinyint NOT NULL DEFAULT 0,
	CONSTRAINT `smart_book_chapter_completions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_chapter_quizzes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`completion_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`user_id` int NOT NULL,
	`questions` text NOT NULL,
	`answers` text,
	`score` int NOT NULL DEFAULT 0,
	`total_questions` int NOT NULL DEFAULT 3,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_chapter_quizzes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbcc_bookId_userId_idx` ON `smart_book_chapter_completions` (`book_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbcc_chapterId_userId_idx` ON `smart_book_chapter_completions` (`chapter_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `sbcq_userId_chapterId_idx` ON `smart_book_chapter_quizzes` (`user_id`,`chapter_id`);