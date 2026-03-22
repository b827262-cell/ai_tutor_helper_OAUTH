CREATE TABLE `lesson_points` (
	`id` int AUTO_INCREMENT NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`explanation` text NOT NULL,
	`question` text NOT NULL,
	`options` json NOT NULL,
	`correct_index` int NOT NULL,
	`image_url` varchar(1000),
	`image_hint` varchar(500),
	`needs_image` tinyint DEFAULT 0,
	`is_published` tinyint NOT NULL DEFAULT 0,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `lesson_points_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lesson_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`book_id` int NOT NULL,
	`chapter_id` int NOT NULL,
	`lesson_point_id` int NOT NULL,
	`completed` tinyint NOT NULL DEFAULT 0,
	`attempts` int NOT NULL DEFAULT 0,
	`completed_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `lesson_progress_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `lp_bookId_chapterId_idx` ON `lesson_points` (`book_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `lp_chapterId_sortOrder_idx` ON `lesson_points` (`chapter_id`,`sort_order`);--> statement-breakpoint
CREATE INDEX `lprog_userId_chapterId_idx` ON `lesson_progress` (`user_id`,`chapter_id`);--> statement-breakpoint
CREATE INDEX `lprog_userId_lessonPointId_idx` ON `lesson_progress` (`user_id`,`lesson_point_id`);