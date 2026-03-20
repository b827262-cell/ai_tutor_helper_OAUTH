CREATE TABLE `smart_book_chapter_qa` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`question` text NOT NULL,
	`answer` text NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_chapter_qa_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbqa_bookId_chapterId_idx` ON `smart_book_chapter_qa` (`book_id`,`chapter_id`);