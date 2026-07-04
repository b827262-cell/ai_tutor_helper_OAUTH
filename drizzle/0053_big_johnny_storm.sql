ALTER TABLE `smart_book_conversations` MODIFY COLUMN `role` enum('user','assistant','summary') NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` ADD `segment_id` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` ADD `is_segment_summary` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `sbconv_segmentId_idx` ON `smart_book_conversations` (`segment_id`);