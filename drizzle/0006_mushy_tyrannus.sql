ALTER TABLE `messages` ADD `inputTokens` int DEFAULT 0;--> statement-breakpoint
ALTER TABLE `messages` ADD `outputTokens` int DEFAULT 0;--> statement-breakpoint
ALTER TABLE `messages` ADD `totalTokens` int DEFAULT 0;