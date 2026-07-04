CREATE TABLE `law_learning_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`lawName` varchar(100) NOT NULL,
	`conversationData` json,
	`queryCount` int NOT NULL DEFAULT 0,
	`totalTime` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updatedAt` timestamp NOT NULL ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `law_learning_history_id` PRIMARY KEY(`id`)
);

CREATE INDEX `userId_lawName_idx` ON `law_learning_history` (`userId`,`lawName`);
