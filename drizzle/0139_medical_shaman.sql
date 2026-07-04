ALTER TABLE `smart_book_categories` ADD `parent_id` int;--> statement-breakpoint
ALTER TABLE `smart_book_categories` ADD `is_handout_root` tinyint DEFAULT 0 NOT NULL;