ALTER TABLE `users` ADD `daily_earned_credits` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `daily_earned_date` varchar(10);