CREATE TABLE `announcement_reads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`announcementId` int NOT NULL,
	`userId` int NOT NULL,
	`readAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `announcement_reads_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `announcements` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('edm','exam_info','reminder','recommendation') NOT NULL,
	`title` varchar(255) NOT NULL,
	`content` text NOT NULL,
	`link` text,
	`imageUrl` text,
	`priority` enum('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
	`targetAudience` enum('all','specific') NOT NULL DEFAULT 'all',
	`targetUserIds` json,
	`source` enum('manual','ai','crawler') NOT NULL DEFAULT 'manual',
	`resourceId` int,
	`publishedAt` timestamp,
	`expiresAt` timestamp,
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `announcements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `external_resources` (
	`id` int AUTO_INCREMENT NOT NULL,
	`source` enum('ibrain','gaodian','yuanzhao') NOT NULL,
	`type` enum('course','book','article','event') NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`link` text NOT NULL,
	`imageUrl` text,
	`category` varchar(100),
	`tags` json,
	`targetExamTypes` json,
	`targetExamTargets` json,
	`crawledAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `external_resources_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `recommendation_logs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`resourceId` int NOT NULL,
	`reason` text,
	`score` int NOT NULL DEFAULT 0,
	`status` enum('pending','approved','rejected','sent') NOT NULL DEFAULT 'pending',
	`reviewedBy` int,
	`reviewedAt` timestamp,
	`reviewNote` text,
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `recommendation_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `users` ADD `examType` enum('national_exam','professional_license','transfer_exam','graduate_school','in_service_training','other');--> statement-breakpoint
ALTER TABLE `users` ADD `examTarget` varchar(100);--> statement-breakpoint
ALTER TABLE `users` ADD `studentStatus` enum('full_time_student','working_professional','in_school_student','other');--> statement-breakpoint
CREATE INDEX `announcementId_idx` ON `announcement_reads` (`announcementId`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `announcement_reads` (`userId`);--> statement-breakpoint
CREATE INDEX `type_idx` ON `announcements` (`type`);--> statement-breakpoint
CREATE INDEX `publishedAt_idx` ON `announcements` (`publishedAt`);--> statement-breakpoint
CREATE INDEX `source_idx` ON `external_resources` (`source`);--> statement-breakpoint
CREATE INDEX `type_idx` ON `external_resources` (`type`);--> statement-breakpoint
CREATE INDEX `category_idx` ON `external_resources` (`category`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `recommendation_logs` (`userId`);--> statement-breakpoint
CREATE INDEX `resourceId_idx` ON `recommendation_logs` (`resourceId`);--> statement-breakpoint
CREATE INDEX `status_idx` ON `recommendation_logs` (`status`);