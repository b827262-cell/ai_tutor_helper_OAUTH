-- 新增高點考古題相關表

-- 1. 新增 gaodian_exams 表
CREATE TABLE IF NOT EXISTS `gaodian_exams` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `examType` ENUM('public_service', 'graduate_school') NOT NULL,
  `year` INT NOT NULL,
  `examCategory` VARCHAR(100),
  `schoolName` VARCHAR(100),
  `departmentName` VARCHAR(100),
  `subjectName` VARCHAR(100) NOT NULL,
  `pdfUrl` TEXT NOT NULL,
  `fileKey` TEXT,
  `fileUrl` TEXT,
  `parseStatus` ENUM('not_started', 'in_progress', 'completed', 'failed') NOT NULL DEFAULT 'not_started',
  `parsedAt` TIMESTAMP NULL,
  `parseError` TEXT,
  `questionCount` INT NOT NULL DEFAULT 0,
  `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `examType_idx` (`examType`),
  INDEX `year_idx` (`year`),
  INDEX `examCategory_idx` (`examCategory`),
  INDEX `schoolName_idx` (`schoolName`),
  INDEX `subjectName_idx` (`subjectName`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. 新增 gaodian_pdf_links_cache 表
CREATE TABLE IF NOT EXISTS `gaodian_pdf_links_cache` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `cacheKey` VARCHAR(255) NOT NULL UNIQUE,
  `examType` ENUM('public_service', 'graduate_school') NOT NULL,
  `year` INT,
  `page` INT,
  `keyword` VARCHAR(100),
  `links` JSON NOT NULL,
  `total` INT NOT NULL,
  `success` TINYINT NOT NULL,
  `error` TEXT,
  `crawledAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expiresAt` TIMESTAMP NOT NULL,
  INDEX `examType_idx` (`examType`),
  INDEX `year_idx` (`year`),
  INDEX `expiresAt_idx` (`expiresAt`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. 在 exam_questions 表中新增欄位
ALTER TABLE `exam_questions` 
ADD COLUMN IF NOT EXISTS `detailedAnswer` TEXT AFTER `explanation`,
ADD COLUMN IF NOT EXISTS `examPointReference` TEXT AFTER `detailedAnswer`,
ADD COLUMN IF NOT EXISTS `gaodianExamId` INT AFTER `sourceUrl`;
