ALTER TABLE `smart_book_credits` ADD `daily_balance` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `smart_book_credits` ADD `daily_reset_at` varchar(20);