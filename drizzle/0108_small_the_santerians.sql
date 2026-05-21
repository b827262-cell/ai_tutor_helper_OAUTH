CREATE TABLE `tutor_chat_messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`session_id` int NOT NULL,
	`user_id` int NOT NULL,
	`role` enum('user','assistant') NOT NULL,
	`content` longtext NOT NULL,
	`sources` json,
	`teacher_note` longtext,
	`teacher_images` json,
	`teacher_note_at` bigint,
	`ai_accuracy` enum('correct','incorrect','partial'),
	`ai_accuracy_note` text,
	`created_at` bigint NOT NULL,
	CONSTRAINT `tutor_chat_messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tutor_chat_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`subject_id` int,
	`smart_book_id` int NOT NULL,
	`title` varchar(200),
	`message_count` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `tutor_chat_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tutor_subject_books` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject_id` int NOT NULL,
	`smart_book_id` int NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	CONSTRAINT `tutor_subject_books_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tutor_subjects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` text,
	`icon_emoji` varchar(10) DEFAULT '📚',
	`sort_order` int NOT NULL DEFAULT 0,
	`is_enabled` tinyint NOT NULL DEFAULT 1,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `tutor_subjects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `tcm_sessionId_idx` ON `tutor_chat_messages` (`session_id`);--> statement-breakpoint
CREATE INDEX `tcm_userId_idx` ON `tutor_chat_messages` (`user_id`);--> statement-breakpoint
CREATE INDEX `tcm_role_idx` ON `tutor_chat_messages` (`role`);--> statement-breakpoint
CREATE INDEX `tcm_createdAt_idx` ON `tutor_chat_messages` (`created_at`);--> statement-breakpoint
CREATE INDEX `tcs_userId_idx` ON `tutor_chat_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `tcs_smartBookId_idx` ON `tutor_chat_sessions` (`smart_book_id`);--> statement-breakpoint
CREATE INDEX `tcs_subjectId_idx` ON `tutor_chat_sessions` (`subject_id`);--> statement-breakpoint
CREATE INDEX `tcs_createdAt_idx` ON `tutor_chat_sessions` (`created_at`);--> statement-breakpoint
CREATE INDEX `tsb_subjectId_idx` ON `tutor_subject_books` (`subject_id`);--> statement-breakpoint
CREATE INDEX `tsb_smartBookId_idx` ON `tutor_subject_books` (`smart_book_id`);--> statement-breakpoint
CREATE INDEX `ts_isEnabled_idx` ON `tutor_subjects` (`is_enabled`);--> statement-breakpoint
CREATE INDEX `ts_sortOrder_idx` ON `tutor_subjects` (`sort_order`);