CREATE TABLE `tutor_chat_folders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`color` varchar(20),
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `tutor_chat_folders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tutor_chat_labels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`name` varchar(50) NOT NULL,
	`color` varchar(20),
	`created_at` bigint NOT NULL,
	CONSTRAINT `tutor_chat_labels_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tutor_chat_session_labels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`session_id` int NOT NULL,
	`label_id` int NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `tutor_chat_session_labels_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `tutor_chat_messages` ADD `image_urls` json;--> statement-breakpoint
ALTER TABLE `tutor_chat_sessions` ADD `folder_id` int;--> statement-breakpoint
CREATE INDEX `tcf_userId_idx` ON `tutor_chat_folders` (`user_id`);--> statement-breakpoint
CREATE INDEX `tcl_userId_idx` ON `tutor_chat_labels` (`user_id`);--> statement-breakpoint
CREATE INDEX `tcsl_sessionId_idx` ON `tutor_chat_session_labels` (`session_id`);--> statement-breakpoint
CREATE INDEX `tcsl_labelId_idx` ON `tutor_chat_session_labels` (`label_id`);--> statement-breakpoint
CREATE INDEX `tcs_folderId_idx` ON `tutor_chat_sessions` (`folder_id`);