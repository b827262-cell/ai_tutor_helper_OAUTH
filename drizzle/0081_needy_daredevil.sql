ALTER TABLE `smart_book_conversations` ADD `chat_answered` tinyint DEFAULT 0;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` ADD `chat_selected_idx` int;--> statement-breakpoint
ALTER TABLE `smart_book_conversations` ADD `chat_wrong_idx` int;