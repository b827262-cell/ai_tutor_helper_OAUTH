CREATE TABLE `smart_book_review_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`question` text NOT NULL,
	`options` json NOT NULL,
	`correct_index` int NOT NULL,
	`hint` text,
	`content_hash` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_review_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbrq_bookId_chapterId_idx` ON `smart_book_review_questions` (`book_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `sbrq_contentHash_idx` ON `smart_book_review_questions` (`content_hash`);