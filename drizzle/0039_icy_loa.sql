ALTER TABLE `ai_question_sources` ADD `is_published` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `aqs_isPublished_idx` ON `ai_question_sources` (`is_published`);