ALTER TABLE `smart_book_verifications` ADD `change_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_verifications` ADD `unlocked_by_admin` tinyint DEFAULT 0 NOT NULL;