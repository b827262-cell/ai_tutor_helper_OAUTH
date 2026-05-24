CREATE TABLE `tutor_subject_video_courses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subject_id` int NOT NULL,
	`video_course_id` int NOT NULL,
	`sort_order` int NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	CONSTRAINT `tutor_subject_video_courses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `tsvc_subjectId_idx` ON `tutor_subject_video_courses` (`subject_id`);--> statement-breakpoint
CREATE INDEX `tsvc_videoCourseId_idx` ON `tutor_subject_video_courses` (`video_course_id`);--> statement-breakpoint
CREATE INDEX `tsvc_subjectId_videoCourseId_idx` ON `tutor_subject_video_courses` (`subject_id`,`video_course_id`);