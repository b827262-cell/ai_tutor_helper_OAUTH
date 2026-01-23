ALTER TABLE `knowledge_base_pdfs` ADD `extractedQuestionCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `knowledge_base_pdfs` ADD `lastExtractedAt` timestamp;