import { mysqlTable, int, varchar, text, timestamp, mysqlEnum, datetime } from "drizzle-orm/mysql-core";

/**
 * Google Drive 同步設定表
 * 儲存用戶的 Google Drive 連接資訊和同步設定
 */
export const googleDriveSync = mysqlTable("google_drive_sync", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // Google Drive 資料夾資訊
  folderId: varchar("folderId", { length: 255 }).notNull(),
  folderName: varchar("folderName", { length: 255 }),
  
  // OAuth Token（加密儲存）
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  tokenExpiresAt: timestamp("tokenExpiresAt"),
  
  // 同步狀態
  status: mysqlEnum("status", ["active", "paused", "error"]).default("active").notNull(),
  lastSyncAt: timestamp("lastSyncAt"),
  lastError: text("lastError"),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type GoogleDriveSync = typeof googleDriveSync.$inferSelect;
export type InsertGoogleDriveSync = typeof googleDriveSync.$inferInsert;

/**
 * 自動同步任務表
 * 管理排程同步任務
 */
export const autoSyncJobs = mysqlTable("auto_sync_jobs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  syncId: int("syncId").notNull(), // 關聯到 google_drive_sync
  
  // 排程設定
  scheduleType: mysqlEnum("scheduleType", ["once", "daily", "weekly"]).default("daily").notNull(),
  scheduleTime: varchar("scheduleTime", { length: 10 }), // 格式：HH:mm
  
  // 任務狀態
  status: mysqlEnum("status", ["pending", "running", "completed", "failed"]).default("pending").notNull(),
  lastRunAt: timestamp("lastRunAt"),
  nextRunAt: timestamp("nextRunAt"),
  
  // 統計資訊
  totalFiles: int("totalFiles").default(0),
  processedFiles: int("processedFiles").default(0),
  successFiles: int("successFiles").default(0),
  failedFiles: int("failedFiles").default(0),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AutoSyncJob = typeof autoSyncJobs.$inferSelect;
export type InsertAutoSyncJob = typeof autoSyncJobs.$inferInsert;

/**
 * 同步日誌表
 * 記錄每個檔案的處理結果
 */
export const autoSyncLogs = mysqlTable("auto_sync_logs", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(), // 關聯到 auto_sync_jobs
  
  // 檔案資訊
  fileName: varchar("fileName", { length: 255 }),
  fileId: varchar("fileId", { length: 255 }), // Google Drive File ID
  fileSize: int("fileSize"),
  
  // 處理狀態
  status: mysqlEnum("status", ["success", "failed", "skipped"]).notNull(),
  errorMessage: text("errorMessage"),
  
  // 提取的考試資訊（JSON 格式）
  extractedInfo: text("extractedInfo"),
  
  // 關聯的 PDF ID（knowledge_base_pdfs 表）
  pdfId: int("pdfId"),
  
  // 時間戳記
  processedAt: timestamp("processedAt").defaultNow().notNull(),
});

export type AutoSyncLog = typeof autoSyncLogs.$inferSelect;
export type InsertAutoSyncLog = typeof autoSyncLogs.$inferInsert;
