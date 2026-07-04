ALTER TABLE `smart_book_chapters` ADD `parent_chapter_id` int;--> statement-breakpoint
ALTER TABLE `smart_book_chapters` ADD `split_status` varchar(20) DEFAULT 'none';--> statement-breakpoint
CREATE INDEX `sbc_parentChapterId_idx` ON `smart_book_chapters` (`parent_chapter_id`);