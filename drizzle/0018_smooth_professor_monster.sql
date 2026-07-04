CREATE TABLE `question_references` (
	`id` int AUTO_INCREMENT NOT NULL,
	`conversationId` int NOT NULL,
	`messageId` int NOT NULL,
	`questionBankId` int NOT NULL,
	`referenceType` enum('suggested','answered') NOT NULL DEFAULT 'suggested',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `question_references_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `question_bank` ADD `pdfPageNumber` int;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `questionNumberInPdf` varchar(50);--> statement-breakpoint
ALTER TABLE `question_bank` ADD `reviewStatus` enum('pending','approved','rejected') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `hasImages` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `needsImageUpload` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `reviewedBy` int;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `reviewedAt` timestamp;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `reviewNote` text;--> statement-breakpoint
ALTER TABLE `question_images` ADD `questionBankId` int;--> statement-breakpoint
ALTER TABLE `question_images` ADD `fileName` varchar(255);--> statement-breakpoint
ALTER TABLE `question_images` ADD `fileSize` int;--> statement-breakpoint
ALTER TABLE `question_images` ADD `mimeType` varchar(100);--> statement-breakpoint
ALTER TABLE `question_images` ADD `rotation` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `question_images` ADD `uploadedBy` int;--> statement-breakpoint
CREATE INDEX `conversationId_idx` ON `question_references` (`conversationId`);--> statement-breakpoint
CREATE INDEX `messageId_idx` ON `question_references` (`messageId`);--> statement-breakpoint
CREATE INDEX `questionBankId_idx` ON `question_references` (`questionBankId`);--> statement-breakpoint
CREATE INDEX `pdfId_idx` ON `question_bank` (`pdfId`);--> statement-breakpoint
CREATE INDEX `reviewStatus_idx` ON `question_bank` (`reviewStatus`);--> statement-breakpoint
CREATE INDEX `category_idx` ON `question_bank` (`category`);--> statement-breakpoint
CREATE INDEX `questionBankId_idx` ON `question_images` (`questionBankId`);