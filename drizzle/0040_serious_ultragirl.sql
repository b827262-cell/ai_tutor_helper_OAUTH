ALTER TABLE `ai_generated_exams` MODIFY COLUMN `status` enum('generating','ready','published','archived','error') NOT NULL DEFAULT 'generating';--> statement-breakpoint
ALTER TABLE `ai_generated_exams` ADD `exam_group` varchar(50) DEFAULT 'all';--> statement-breakpoint
ALTER TABLE `ai_generated_exams` DROP COLUMN `point_cost_easy`;--> statement-breakpoint
ALTER TABLE `ai_generated_exams` DROP COLUMN `point_cost_medium`;--> statement-breakpoint
ALTER TABLE `ai_generated_exams` DROP COLUMN `point_cost_hard`;