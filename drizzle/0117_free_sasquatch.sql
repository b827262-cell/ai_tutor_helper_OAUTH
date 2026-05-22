CREATE TABLE `learning_material_exam_sets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`material_id` int NOT NULL,
	`exam_set_id` int NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `learning_material_exam_sets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `exam_sets` MODIFY COLUMN `smart_book_id` int;--> statement-breakpoint
CREATE INDEX `lmes_materialId_idx` ON `learning_material_exam_sets` (`material_id`);--> statement-breakpoint
CREATE INDEX `lmes_examSetId_idx` ON `learning_material_exam_sets` (`exam_set_id`);--> statement-breakpoint
CREATE INDEX `lmes_materialId_examSetId_idx` ON `learning_material_exam_sets` (`material_id`,`exam_set_id`);