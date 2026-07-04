ALTER TABLE `knowledge_base_categories` ADD `dailyPointsLimit` int DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE `knowledge_learning_sessions` ADD `totalChars` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `knowledge_learning_sessions` ADD `segmentIndex` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `knowledge_learning_sessions` ADD `dailyCharsUsed` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `knowledge_learning_sessions` ADD `dailyDate` varchar(10);