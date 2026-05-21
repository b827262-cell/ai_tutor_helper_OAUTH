CREATE TABLE `smart_book_category_exam_sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`category_id` int NOT NULL,
	`source_id` int NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_category_exam_sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbces_categoryId_idx` ON `smart_book_category_exam_sources` (`category_id`);--> statement-breakpoint
CREATE INDEX `sbces_sourceId_idx` ON `smart_book_category_exam_sources` (`source_id`);--> statement-breakpoint
CREATE INDEX `sbces_categoryId_sourceId_idx` ON `smart_book_category_exam_sources` (`category_id`,`source_id`);