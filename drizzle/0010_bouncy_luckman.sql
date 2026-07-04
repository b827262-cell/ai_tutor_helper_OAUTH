ALTER TABLE `messages` ADD `contentFlag` enum('normal','inappropriate','offtopic','spam') DEFAULT 'normal';--> statement-breakpoint
ALTER TABLE `messages` ADD `flaggedBy` int;--> statement-breakpoint
ALTER TABLE `messages` ADD `flaggedAt` timestamp;--> statement-breakpoint
ALTER TABLE `messages` ADD `flagNote` text;