CREATE TABLE `smart_book_quiz_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int,
	`mode` enum('chapter','mock') NOT NULL DEFAULT 'chapter',
	`total_questions` int NOT NULL,
	`correct_count` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_quiz_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `smart_book_wrong_answers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`question_id` int NOT NULL,
	`question` text NOT NULL,
	`options` json NOT NULL,
	`correct_index` int NOT NULL,
	`user_answer` int NOT NULL,
	`hint` text,
	`is_learned` tinyint NOT NULL DEFAULT 0,
	`learned_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_wrong_answers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbqs_userId_bookId_idx` ON `smart_book_quiz_sessions` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `sbwa_userId_bookId_idx` ON `smart_book_wrong_answers` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `sbwa_userId_isLearned_idx` ON `smart_book_wrong_answers` (`user_id`,`is_learned`);