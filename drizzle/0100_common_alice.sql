ALTER TABLE `lesson_points` ADD `question_type` varchar(10) DEFAULT 'zh';--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `example_sentence` text;--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `example_translation` text;