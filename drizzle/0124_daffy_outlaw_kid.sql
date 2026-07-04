CREATE TABLE `ai_classroom_lessons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`knowledge_points` json NOT NULL,
	`intro` text,
	`lesson_summary` text,
	`status` varchar(20) NOT NULL DEFAULT 'pending',
	`is_edited` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `ai_classroom_lessons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `acl_bookId_idx` ON `ai_classroom_lessons` (`book_id`);--> statement-breakpoint
CREATE INDEX `acl_chapterId_idx` ON `ai_classroom_lessons` (`chapter_id`);--> statement-breakpoint
CREATE INDEX `acl_bookId_chapterId_idx` ON `ai_classroom_lessons` (`book_id`,`chapter_id`);