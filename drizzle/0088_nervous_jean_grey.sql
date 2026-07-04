CREATE TABLE `video_courses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`cover_image` text,
	`sort_order` int NOT NULL DEFAULT 0,
	`is_published` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `video_courses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `video_knowledge_points` (
	`id` int AUTO_INCREMENT NOT NULL,
	`unit_id` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`summary` text,
	`start_sec` int NOT NULL DEFAULT 0,
	`end_sec` int NOT NULL DEFAULT 0,
	`sort_order` int NOT NULL DEFAULT 0,
	CONSTRAINT `video_knowledge_points_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `video_progress` (
	`id` int AUTO_INCREMENT NOT NULL,
	`user_id` int NOT NULL,
	`unit_id` int NOT NULL,
	`last_position_sec` int NOT NULL DEFAULT 0,
	`completed_point_ids` text,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `video_progress_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `video_units` (
	`id` int AUTO_INCREMENT NOT NULL,
	`course_id` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`video_url` text,
	`video_start_sec` int NOT NULL DEFAULT 0,
	`video_end_sec` int NOT NULL DEFAULT 0,
	`srt_content` mediumtext,
	`corrected_srt` mediumtext,
	`ai_status` varchar(50) DEFAULT 'pending',
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `video_units_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `vkp_unitId_idx` ON `video_knowledge_points` (`unit_id`);--> statement-breakpoint
CREATE INDEX `vp_userId_unitId_idx` ON `video_progress` (`user_id`,`unit_id`);