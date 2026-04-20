ALTER TABLE `lesson_points` ADD `word_part_of_speech` varchar(20);--> statement-breakpoint
ALTER TABLE `smart_books` ADD `language` enum('zh','en') DEFAULT 'zh' NOT NULL;