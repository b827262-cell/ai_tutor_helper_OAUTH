CREATE TABLE `smart_book_saved_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`user_id` int NOT NULL,
	`content` text NOT NULL,
	`note` text,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_saved_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbsm_userId_bookId_idx` ON `smart_book_saved_messages` (`user_id`,`book_id`);--> statement-breakpoint
CREATE INDEX `sbsm_userId_chapterId_idx` ON `smart_book_saved_messages` (`user_id`,`chapter_id`);