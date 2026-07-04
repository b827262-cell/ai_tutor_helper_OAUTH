CREATE TABLE `ollama_region_ip_rules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`region_id` int NOT NULL,
	`ip_cidr` varchar(50) NOT NULL,
	`description` varchar(255),
	`is_enabled` tinyint NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT 'CURRENT_TIMESTAMP',
	CONSTRAINT `ollama_region_ip_rules_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ollama_regions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(100) NOT NULL,
	`description` varchar(255),
	`ollama_endpoint` varchar(500) NOT NULL,
	`ollama_model` varchar(100) DEFAULT 'gemma4:e4b',
	`is_enabled` tinyint NOT NULL DEFAULT 1,
	`priority` int NOT NULL DEFAULT 100,
	`created_at` timestamp NOT NULL DEFAULT 'CURRENT_TIMESTAMP',
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `ollama_regions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `ollama_ip_rules_regionId_idx` ON `ollama_region_ip_rules` (`region_id`);--> statement-breakpoint
CREATE INDEX `ollama_ip_rules_enabled_idx` ON `ollama_region_ip_rules` (`is_enabled`);--> statement-breakpoint
CREATE INDEX `ollama_regions_enabled_idx` ON `ollama_regions` (`is_enabled`);