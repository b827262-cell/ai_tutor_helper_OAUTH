CREATE TABLE `exam_categories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `exam_categories_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_questions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`subjectId` int NOT NULL,
	`year` int NOT NULL,
	`questionType` enum('multiple_choice','essay') NOT NULL,
	`difficulty` enum('easy','medium','hard') NOT NULL,
	`questionText` text NOT NULL,
	`optionA` text,
	`optionB` text,
	`optionC` text,
	`optionD` text,
	`correctAnswer` varchar(10),
	`explanation` text,
	`sourceUrl` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `exam_questions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `exam_subjects` (
	`id` int AUTO_INCREMENT NOT NULL,
	`categoryId` int NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `exam_subjects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_practice_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`questionId` int NOT NULL,
	`userAnswer` varchar(10),
	`isCorrect` enum('true','false'),
	`timeSpent` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `user_practice_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user_question_stats` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`subjectId` int NOT NULL,
	`totalQuestions` int NOT NULL DEFAULT 0,
	`correctCount` int NOT NULL DEFAULT 0,
	`accuracyRate` int NOT NULL DEFAULT 0,
	`lastPracticeAt` timestamp,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `user_question_stats_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `subjectId_idx` ON `exam_questions` (`subjectId`);--> statement-breakpoint
CREATE INDEX `year_idx` ON `exam_questions` (`year`);--> statement-breakpoint
CREATE INDEX `difficulty_idx` ON `exam_questions` (`difficulty`);--> statement-breakpoint
CREATE INDEX `categoryId_idx` ON `exam_subjects` (`categoryId`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `user_practice_history` (`userId`);--> statement-breakpoint
CREATE INDEX `questionId_idx` ON `user_practice_history` (`questionId`);--> statement-breakpoint
CREATE INDEX `createdAt_idx` ON `user_practice_history` (`createdAt`);--> statement-breakpoint
CREATE INDEX `userId_idx` ON `user_question_stats` (`userId`);--> statement-breakpoint
CREATE INDEX `subjectId_idx` ON `user_question_stats` (`subjectId`);--> statement-breakpoint
CREATE INDEX `user_subject_idx` ON `user_question_stats` (`userId`,`subjectId`);