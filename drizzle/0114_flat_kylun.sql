ALTER TABLE `smart_book_chapter_qa` ADD `is_recommended` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `sbqa_isRecommended_idx` ON `smart_book_chapter_qa` (`is_recommended`);