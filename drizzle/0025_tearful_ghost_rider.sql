ALTER TABLE `question_bank` ADD `validationStatus` enum('valid','incomplete','needs_review') DEFAULT 'needs_review' NOT NULL;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `validationIssues` json;--> statement-breakpoint
ALTER TABLE `question_bank` ADD `validationWarnings` json;