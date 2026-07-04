ALTER TABLE `smart_book_verifications` ADD `suspended_until` timestamp;--> statement-breakpoint
ALTER TABLE `smart_book_verifications` ADD `locked_until` timestamp;--> statement-breakpoint
ALTER TABLE `smart_book_verifications` ADD `failed_round_count` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_verifications` ADD `round_attempt_count` int DEFAULT 0 NOT NULL;