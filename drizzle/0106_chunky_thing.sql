CREATE TABLE `checklist_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`user_name` varchar(100),
	`user_role` varchar(20),
	`tested_module` varchar(50) NOT NULL,
	`overall_rating` int,
	`overall_comment` text,
	`checklist_items` json NOT NULL,
	`pass_count` int DEFAULT 0,
	`fail_count` int DEFAULT 0,
	`na_count` int DEFAULT 0,
	`status` enum('draft','submitted') NOT NULL DEFAULT 'submitted',
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `checklist_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `cs_userId_idx` ON `checklist_submissions` (`user_id`);--> statement-breakpoint
CREATE INDEX `cs_module_idx` ON `checklist_submissions` (`tested_module`);--> statement-breakpoint
CREATE INDEX `cs_status_idx` ON `checklist_submissions` (`status`);--> statement-breakpoint
CREATE INDEX `cs_createdAt_idx` ON `checklist_submissions` (`created_at`);