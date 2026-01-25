CREATE TABLE `banners` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`imageUrl` text NOT NULL,
	`imageKey` text NOT NULL,
	`linkUrl` text,
	`displayOrder` int NOT NULL DEFAULT 0,
	`isActive` tinyint NOT NULL DEFAULT 1,
	`targetAudience` enum('all','student','admin') NOT NULL DEFAULT 'all',
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `banners_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `displayOrder_idx` ON `banners` (`displayOrder`);--> statement-breakpoint
CREATE INDEX `isActive_idx` ON `banners` (`isActive`);