CREATE TABLE `page_ai_response_cache` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`page` int NOT NULL,
	`question_type` varchar(100) NOT NULL,
	`response` longtext NOT NULL,
	`hit_count` int NOT NULL DEFAULT 1,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `page_ai_response_cache_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `parc_bookId_page_type_idx` ON `page_ai_response_cache` (`book_id`,`page`,`question_type`);