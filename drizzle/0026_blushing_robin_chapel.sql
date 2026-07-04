CREATE TABLE `feedback` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`type` enum('bug','feature_request','ui_ux','other') NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text NOT NULL,
	`screenshotUrl` text,
	`screenshotKey` text,
	`pageUrl` text,
	`browserInfo` text,
	`status` enum('pending','in_progress','completed','ignored') NOT NULL DEFAULT 'pending',
	`adminReply` text,
	`repliedBy` int,
	`repliedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `feedback_id` PRIMARY KEY(`id`)
);
