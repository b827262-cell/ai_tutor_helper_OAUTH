CREATE TABLE `calendar_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`event_date` varchar(20) NOT NULL,
	`start_time` varchar(10),
	`end_time` varchar(10),
	`event_type` enum('exam','class','personal','reminder','edm') NOT NULL DEFAULT 'personal',
	`visibility` enum('all','personal') NOT NULL DEFAULT 'personal',
	`subject_id` int,
	`external_url` text,
	`color` varchar(20) DEFAULT 'blue',
	`created_by` int NOT NULL,
	`is_pinned` tinyint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `calendar_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `ce_eventDate_idx` ON `calendar_events` (`event_date`);--> statement-breakpoint
CREATE INDEX `ce_eventType_idx` ON `calendar_events` (`event_type`);--> statement-breakpoint
CREATE INDEX `ce_createdBy_idx` ON `calendar_events` (`created_by`);--> statement-breakpoint
CREATE INDEX `ce_visibility_idx` ON `calendar_events` (`visibility`);