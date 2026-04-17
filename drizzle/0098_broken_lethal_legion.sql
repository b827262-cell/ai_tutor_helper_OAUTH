CREATE TABLE `smart_book_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`color` varchar(20) NOT NULL DEFAULT '#6366f1',
	`icon` varchar(50) NOT NULL DEFAULT '📚',
	`sort_order` int NOT NULL DEFAULT 0,
	`created_by` int,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `smart_book_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `smart_books` ADD `category_id` int;