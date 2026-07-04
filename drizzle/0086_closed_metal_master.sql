CREATE TABLE `smart_book_qa_viewed` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`qa_id` int NOT NULL,
	`book_id` int NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_qa_viewed_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `credit_transactions` MODIFY COLUMN `type` enum('initial_grant','admin_add','image_upload','ai_analysis','learning_screenshot','classroom_upload','purchase','daily_grant','points_purchase','chat_message','web_search','regenerate_outline','regenerate_quiz','chapter_image_upload','extra_service','new_conversation','quiz_reward','qa_view','chapter_quiz_deduct','mock_exam_deduct') NOT NULL;--> statement-breakpoint
CREATE INDEX `sbqav_userId_qaId_idx` ON `smart_book_qa_viewed` (`user_id`,`qa_id`);--> statement-breakpoint
CREATE INDEX `sbqav_userId_bookId_idx` ON `smart_book_qa_viewed` (`user_id`,`book_id`);