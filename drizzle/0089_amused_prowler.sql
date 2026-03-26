CREATE TABLE `saved_qa` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`unit_id` int NOT NULL,
	`unit_title` varchar(255),
	`video_time_sec` int NOT NULL,
	`question_text` text NOT NULL,
	`ai_answer` text NOT NULL,
	`screenshot_url` varchar(1024),
	`created_at` timestamp NOT NULL DEFAULT 'CURRENT_TIMESTAMP'
);
--> statement-breakpoint
CREATE INDEX `saved_qa_userId_idx` ON `saved_qa` (`user_id`);--> statement-breakpoint
CREATE INDEX `saved_qa_unitId_idx` ON `saved_qa` (`unit_id`);