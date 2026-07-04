CREATE TABLE `knowledge_base_pages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pdfId` int NOT NULL,
	`pageNumber` int NOT NULL,
	`pageContent` text,
	`pageImageUrl` text,
	`characterCount` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `knowledge_base_pages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `pdf_id_idx` ON `knowledge_base_pages` (`pdfId`);--> statement-breakpoint
CREATE INDEX `page_number_idx` ON `knowledge_base_pages` (`pageNumber`);--> statement-breakpoint
CREATE INDEX `pdf_page_idx` ON `knowledge_base_pages` (`pdfId`,`pageNumber`);