CREATE TABLE `conversation_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`conversationId` int NOT NULL,
	`messageId` int,
	`fileName` varchar(255) NOT NULL,
	`fileUrl` text NOT NULL,
	`fileKey` text,
	`mimeType` varchar(100) NOT NULL,
	`fileSize` int,
	`extractedContent` text,
	`uploadedAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `conversation_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `conversation_tags` (
	`id` int AUTO_INCREMENT NOT NULL,
	`conversationId` int NOT NULL,
	`tagId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `conversation_tags_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `conversations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(255),
	`subject` varchar(50),
	`summary` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastMessageAt` timestamp NOT NULL DEFAULT (now()),
	`messageCount` int NOT NULL DEFAULT 0,
	`studyMinutes` int NOT NULL DEFAULT 0,
	CONSTRAINT `conversations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`conversationId` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` text NOT NULL,
	`aiModel` enum('ollama','manus'),
	`modelName` varchar(100),
	`attachments` json,
	`metadata` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`conversationId` int,
	`startTime` timestamp NOT NULL,
	`endTime` timestamp,
	`durationMinutes` int NOT NULL DEFAULT 0,
	`messagesSent` int NOT NULL DEFAULT 0,
	`filesUploaded` int NOT NULL DEFAULT 0,
	CONSTRAINT `study_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
DROP TABLE `questionTags`;--> statement-breakpoint
DROP TABLE `questions`;--> statement-breakpoint
DROP TABLE `solutions`;--> statement-breakpoint
ALTER TABLE `tags` MODIFY COLUMN `name` varchar(50) NOT NULL;--> statement-breakpoint
ALTER TABLE `tags` MODIFY COLUMN `category` varchar(50);--> statement-breakpoint
ALTER TABLE `tags` MODIFY COLUMN `color` varchar(20);--> statement-breakpoint
CREATE INDEX `conversationId_idx` ON `conversation_files` (`conversationId`);--> statement-breakpoint
CREATE INDEX `messageId_idx` ON `conversation_files` (`messageId`);--> statement-breakpoint
CREATE INDEX `conversationId_idx` ON `conversation_tags` (`conversationId`);--> statement-breakpoint
CREATE INDEX `tagId_idx` ON `conversation_tags` (`tagId`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `conversations` (`userId`);--> statement-breakpoint
CREATE INDEX `lastMessageAt_idx` ON `conversations` (`lastMessageAt`);--> statement-breakpoint
CREATE INDEX `conversationId_idx` ON `messages` (`conversationId`);--> statement-breakpoint
CREATE INDEX `createdAt_idx` ON `messages` (`createdAt`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `study_sessions` (`userId`);--> statement-breakpoint
CREATE INDEX `conversationId_idx` ON `study_sessions` (`conversationId`);