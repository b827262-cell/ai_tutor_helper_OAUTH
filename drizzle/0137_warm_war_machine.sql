ALTER TABLE `import_tokens` ADD `source` enum('book','exam') DEFAULT 'book' NOT NULL;--> statement-breakpoint
ALTER TABLE `question_banks` ADD `source` varchar(20) DEFAULT 'book' NOT NULL;