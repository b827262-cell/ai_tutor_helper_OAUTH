CREATE TABLE `knowledge_base_pdfs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`category` varchar(100) NOT NULL,
	`subject` varchar(100),
	`description` text,
	`fileName` varchar(255) NOT NULL,
	`fileUrl` text NOT NULL,
	`fileKey` text NOT NULL,
	`fileSize` int,
	`pageCount` int,
	`extractedContent` text,
	`status` enum('processing','completed','failed') NOT NULL DEFAULT 'processing',
	`uploadedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `knowledge_base_pdfs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `category_idx` ON `knowledge_base_pdfs` (`category`);--> statement-breakpoint
CREATE INDEX `status_idx` ON `knowledge_base_pdfs` (`status`);