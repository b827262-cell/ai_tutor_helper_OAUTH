ALTER TABLE `smart_book_saved_messages` MODIFY COLUMN `chapter_id` int;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `title` varchar(255);--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `question` text;--> statement-breakpoint
ALTER TABLE `smart_book_saved_messages` ADD `subject_name` varchar(100);