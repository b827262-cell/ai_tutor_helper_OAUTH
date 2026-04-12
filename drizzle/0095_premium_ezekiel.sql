CREATE TABLE `material_reading_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`material_id` int NOT NULL,
	`last_page` int NOT NULL DEFAULT 1,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `material_reading_progress_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `mrp_userId_idx` ON `material_reading_progress` (`user_id`);--> statement-breakpoint
CREATE INDEX `mrp_materialId_idx` ON `material_reading_progress` (`material_id`);--> statement-breakpoint
CREATE INDEX `mrp_unique_user_material` ON `material_reading_progress` (`user_id`,`material_id`);