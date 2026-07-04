CREATE TABLE `smart_book_reading_events` (
  `id` int AUTO_INCREMENT NOT NULL,
  `book_id` int NOT NULL,
  `user_id` int NOT NULL,
  `content_type` enum('book','handout') NOT NULL DEFAULT 'book',
  `event_type` enum('open','page_view') NOT NULL,
  `page_number` int,
  `duration_seconds` int NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `smart_book_reading_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `sbre_book_user_time_idx` ON `smart_book_reading_events` (`book_id`,`user_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `sbre_book_page_idx` ON `smart_book_reading_events` (`book_id`,`page_number`);
--> statement-breakpoint
CREATE INDEX `sbre_event_time_idx` ON `smart_book_reading_events` (`event_type`,`created_at`);
--> statement-breakpoint
CREATE INDEX `sbre_content_time_idx` ON `smart_book_reading_events` (`content_type`,`created_at`);
