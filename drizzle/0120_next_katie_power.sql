ALTER TABLE `tutor_chat_sessions` ADD `is_hidden_by_user` tinyint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `tcs_isHiddenByUser_idx` ON `tutor_chat_sessions` (`is_hidden_by_user`);