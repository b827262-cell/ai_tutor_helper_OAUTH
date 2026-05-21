CREATE TABLE `tutor_subject_exam_sources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject_id` int NOT NULL,
	`source_id` int NOT NULL,
	`source_type` enum('real_exam','ai_exam','past_exam') NOT NULL DEFAULT 'real_exam',
	`sort_order` int NOT NULL DEFAULT 0,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tutor_subject_exam_sources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `smart_book_category_exam_sources` ADD `source_type` enum('real_exam','ai_exam','past_exam') DEFAULT 'real_exam' NOT NULL;--> statement-breakpoint
CREATE INDEX `tses_subjectId_idx` ON `tutor_subject_exam_sources` (`subject_id`);--> statement-breakpoint
CREATE INDEX `tses_sourceId_idx` ON `tutor_subject_exam_sources` (`source_id`);--> statement-breakpoint
CREATE INDEX `tses_subjectId_sourceId_idx` ON `tutor_subject_exam_sources` (`subject_id`,`source_id`);