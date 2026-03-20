DROP INDEX `sbconv_segmentId_idx` ON `smart_book_conversations`;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` MODIFY COLUMN `role` enum('user','assistant') NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` DROP COLUMN `segment_id`;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` DROP COLUMN `is_segment_summary`;