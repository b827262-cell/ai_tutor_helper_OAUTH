ALTER TABLE `video_unit_questions` MODIFY COLUMN `option_a` text;--> statement-breakpoint
ALTER TABLE `video_unit_questions` MODIFY COLUMN `option_b` text;--> statement-breakpoint
ALTER TABLE `video_unit_questions` MODIFY COLUMN `option_c` text;--> statement-breakpoint
ALTER TABLE `video_unit_questions` MODIFY COLUMN `option_d` text;--> statement-breakpoint
ALTER TABLE `video_unit_questions` MODIFY COLUMN `correct_answer` varchar(10);--> statement-breakpoint
ALTER TABLE `video_unit_questions` ADD `question_type` varchar(20) DEFAULT 'choice' NOT NULL;--> statement-breakpoint
ALTER TABLE `video_unit_questions` ADD `reference_answer` text;