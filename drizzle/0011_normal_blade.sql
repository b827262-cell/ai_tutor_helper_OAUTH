CREATE TABLE `question_groups` (
	`id` int AUTO_INCREMENT NOT NULL,
	`categoryId` int NOT NULL,
	`subjectId` int NOT NULL,
	`year` int,
	`stemContent` text NOT NULL,
	`stemImages` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `question_groups_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `question_images` (
	`id` int AUTO_INCREMENT NOT NULL,
	`questionId` int,
	`groupId` int,
	`imageUrl` text NOT NULL,
	`imageKey` text NOT NULL,
	`cropInfo` json,
	`displayOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `question_images_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `exam_questions` ADD `groupId` int;--> statement-breakpoint
ALTER TABLE `exam_questions` ADD `subQuestionNumber` int;--> statement-breakpoint
CREATE INDEX `categoryId_idx` ON `question_groups` (`categoryId`);--> statement-breakpoint
CREATE INDEX `subjectId_idx` ON `question_groups` (`subjectId`);--> statement-breakpoint
CREATE INDEX `year_idx` ON `question_groups` (`year`);--> statement-breakpoint
CREATE INDEX `questionId_idx` ON `question_images` (`questionId`);--> statement-breakpoint
CREATE INDEX `groupId_idx` ON `question_images` (`groupId`);