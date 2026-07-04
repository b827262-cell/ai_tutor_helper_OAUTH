ALTER TABLE `question_bank` ADD `imageDescription` text;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `isGroupQuestion` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `groupStem` text;