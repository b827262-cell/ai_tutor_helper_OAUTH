CREATE TABLE `video_unit_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`unit_id` int NOT NULL,
	`unit_title` varchar(255),
	`question_text` text NOT NULL,
	`option_a` text NOT NULL,
	`option_b` text NOT NULL,
	`option_c` text NOT NULL,
	`option_d` text NOT NULL,
	`correct_answer` varchar(1) NOT NULL,
	`explanation` text,
	`difficulty` varchar(20) NOT NULL DEFAULT 'medium',
	`status` varchar(20) NOT NULL DEFAULT 'approved',
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `video_unit_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `vuq_unitId_idx` ON `video_unit_questions` (`unit_id`);