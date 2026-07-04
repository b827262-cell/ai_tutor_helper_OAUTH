CREATE TABLE `question_bank` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pdfId` int,
	`question` text NOT NULL,
	`type` enum('multiple_choice','short_answer','essay') NOT NULL,
	`options` json,
	`correctAnswer` text NOT NULL,
	`explanation` text,
	`category` varchar(100),
	`tags` json,
	`difficulty` enum('easy','medium','hard') NOT NULL DEFAULT 'medium',
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `question_bank_id` PRIMARY KEY(`id`)
);
