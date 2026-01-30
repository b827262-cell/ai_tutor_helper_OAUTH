-- 添加本地端上傳支援欄位到 knowledge_base_pdfs 表
-- 執行時間: 2025-01-30

-- 添加上傳來源欄位（區分 web、local_gui、api）
ALTER TABLE `knowledge_base_pdfs` 
ADD COLUMN `uploadSource` ENUM('web', 'local_gui', 'api') DEFAULT 'web' NOT NULL AFTER `uploadedBy`;

-- 添加上傳元數據欄位（JSON 格式，儲存客戶端版本、OCR 引擎等資訊）
ALTER TABLE `knowledge_base_pdfs` 
ADD COLUMN `uploadMetadata` TEXT AFTER `uploadSource`;

-- 添加向量索引標記欄位
ALTER TABLE `knowledge_base_pdfs` 
ADD COLUMN `hasVectorIndex` TINYINT(1) DEFAULT 0 NOT NULL AFTER `uploadMetadata`;

-- 添加向量索引元數據欄位（JSON 格式，儲存 chunk 數量、embedding 模型等）
ALTER TABLE `knowledge_base_pdfs` 
ADD COLUMN `vectorIndexMetadata` TEXT AFTER `hasVectorIndex`;

-- 建立索引以提升查詢效能
CREATE INDEX `uploadSource_idx` ON `knowledge_base_pdfs` (`uploadSource`);
CREATE INDEX `hasVectorIndex_idx` ON `knowledge_base_pdfs` (`hasVectorIndex`);

-- 添加註解
ALTER TABLE `knowledge_base_pdfs` 
MODIFY COLUMN `uploadSource` ENUM('web', 'local_gui', 'api') DEFAULT 'web' NOT NULL 
COMMENT '上傳來源：web=網頁上傳, local_gui=本地端GUI, api=API上傳';

ALTER TABLE `knowledge_base_pdfs` 
MODIFY COLUMN `uploadMetadata` TEXT 
COMMENT 'JSON格式的上傳元數據，包含客戶端版本、OCR引擎、處理時間等';

ALTER TABLE `knowledge_base_pdfs` 
MODIFY COLUMN `hasVectorIndex` TINYINT(1) DEFAULT 0 NOT NULL 
COMMENT '是否已建立向量索引：0=否, 1=是';

ALTER TABLE `knowledge_base_pdfs` 
MODIFY COLUMN `vectorIndexMetadata` TEXT 
COMMENT 'JSON格式的向量索引元數據，包含chunk數量、embedding模型、索引時間等';
