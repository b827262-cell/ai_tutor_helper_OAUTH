CREATE TABLE `knowledge_learning_topics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`category_id` int NOT NULL,
	`topic` varchar(500) NOT NULL,
	`learned_at` timestamp NOT NULL DEFAULT 'CURRENT_TIMESTAMP',
	CONSTRAINT `knowledge_learning_topics_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `klt_userId_categoryId_idx` ON `knowledge_learning_topics` (`user_id`,`category_id`);--> statement-breakpoint
CREATE INDEX `klt_userId_topic_idx` ON `knowledge_learning_topics` (`user_id`,`topic`);