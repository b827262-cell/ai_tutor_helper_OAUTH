CREATE TABLE `page_text_cache` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`page` int NOT NULL,
	`text` longtext NOT NULL,
	`fetch_count` int NOT NULL DEFAULT 1,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `page_text_cache_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `ptc_bookId_page_idx` ON `page_text_cache` (`book_id`,`page`);