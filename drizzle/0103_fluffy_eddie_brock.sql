ALTER TABLE `lesson_points` ADD `script_intro` text;--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `script_correct` text;--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `script_wrong` text;--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `script_status` varchar(20) DEFAULT 'none';--> statement-breakpoint
ALTER TABLE `lesson_points` ADD `script_generated_at` timestamp;