CREATE TABLE `material_question_attempts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`material_id` int NOT NULL,
	`question_index` int NOT NULL,
	`question_type` varchar(20) NOT NULL,
	`selected_answer` varchar(10),
	`short_answer` text,
	`is_correct` tinyint,
	`submitted` tinyint NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT 'CURRENT_TIMESTAMP',
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `material_question_attempts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `mqa_userId_idx` ON `material_question_attempts` (`user_id`);--> statement-breakpoint
CREATE INDEX `mqa_materialId_idx` ON `material_question_attempts` (`material_id`);--> statement-breakpoint
CREATE INDEX `mqa_unique_user_material_question` ON `material_question_attempts` (`user_id`,`material_id`,`question_index`);