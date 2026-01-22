import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, json, index } from "drizzle-orm/mysql-core";

/**
 * 對話式AI課輔助教系統 - 資料庫Schema
 * 核心概念：conversations (對話會話) -> messages (訊息) -> files (附件)
 */

// ==================== 使用者表 ====================
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  
  // 訂閱狀態（用於付費牆功能）
  subscriptionPlan: mysqlEnum("subscriptionPlan", ["free", "standard", "premium"]).default("free").notNull(),
  subscriptionExpiresAt: timestamp("subscriptionExpiresAt"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ==================== 對話會話表 ====================
export const conversations = mysqlTable("conversations", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // 對話標題（自動生成或用戶編輯）
  title: varchar("title", { length: 255 }),
  
  // 科目分類
  subject: varchar("subject", { length: 50 }),
  
  // 對話摘要（可選，用於搜尋）
  summary: text("summary"),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastMessageAt: timestamp("lastMessageAt").defaultNow().notNull(),
  
  // 統計資訊
  messageCount: int("messageCount").default(0).notNull(),
  
  // 學習時間追蹤（分鐘）
  studyMinutes: int("studyMinutes").default(0).notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  lastMessageAtIdx: index("lastMessageAt_idx").on(table.lastMessageAt),
}));

export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = typeof conversations.$inferInsert;

// ==================== 訊息表 ====================
export const messages = mysqlTable("messages", {
  id: int("id").autoincrement().primaryKey(),
  conversationId: int("conversationId").notNull(),
  
  // 角色：user (學生) 或 assistant (AI)
  role: mysqlEnum("role", ["user", "assistant"]).notNull(),
  
  // 訊息內容
  content: text("content").notNull(),
  
  // AI模型資訊（僅assistant訊息）
  aiModel: mysqlEnum("aiModel", ["manus"]),
  modelName: varchar("modelName", { length: 100 }), // 如 "qwen2.5:14b" 或 "gpt-4o"
  
  // 附件資訊（JSON array）
  // 格式: [{fileId: number, fileName: string, fileUrl: string, mimeType: string}]
  attachments: json("attachments").$type<Array<{
    fileId: number;
    fileName: string;
    fileUrl: string;
    mimeType: string;
  }>>(),
  
  // Token 使用統計（僅 assistant 訊息）
  inputTokens: int("inputTokens").default(0), // 輸入 token 數量
  outputTokens: int("outputTokens").default(0), // 輸出 token 數量
  totalTokens: int("totalTokens").default(0), // 總 token 數量
  
  // 元數據（可選，用於存儲額外資訊）
  metadata: json("metadata").$type<Record<string, any>>(),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  conversationIdIdx: index("conversationId_idx").on(table.conversationId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

// ==================== 對話檔案表 ====================
export const conversationFiles = mysqlTable("conversation_files", {
  id: int("id").autoincrement().primaryKey(),
  conversationId: int("conversationId").notNull(),
  messageId: int("messageId"), // 關聯到哪條訊息（可選）
  
  // 檔案資訊
  fileName: varchar("fileName", { length: 255 }).notNull(),
  fileUrl: text("fileUrl").notNull(),
  fileKey: text("fileKey"), // S3 key
  mimeType: varchar("mimeType", { length: 100 }).notNull(),
  fileSize: int("fileSize"), // bytes
  
  // 提取的內容（用於AI處理）
  extractedContent: text("extractedContent"),
  
  // 時間戳記
  uploadedAt: timestamp("uploadedAt").defaultNow().notNull(),
}, (table) => ({
  conversationIdIdx: index("conversationId_idx").on(table.conversationId),
  messageIdIdx: index("messageId_idx").on(table.messageId),
}));

export type ConversationFile = typeof conversationFiles.$inferSelect;
export type InsertConversationFile = typeof conversationFiles.$inferInsert;

// ==================== 標籤表（保留，用於對話分類）====================
export const tags = mysqlTable("tags", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 50 }).notNull().unique(),
  category: varchar("category", { length: 50 }), // 如：科目、難度、題型
  color: varchar("color", { length: 20 }), // 顏色代碼
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Tag = typeof tags.$inferSelect;
export type InsertTag = typeof tags.$inferInsert;

// ==================== 對話-標籤關聯表 ====================
export const conversationTags = mysqlTable("conversation_tags", {
  id: int("id").autoincrement().primaryKey(),
  conversationId: int("conversationId").notNull(),
  tagId: int("tagId").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  conversationIdIdx: index("conversationId_idx").on(table.conversationId),
  tagIdIdx: index("tagId_idx").on(table.tagId),
}));

export type ConversationTag = typeof conversationTags.$inferSelect;
export type InsertConversationTag = typeof conversationTags.$inferInsert;

// ==================== 學習會話表（可選，用於詳細時間追蹤）====================
export const studySessions = mysqlTable("study_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  conversationId: int("conversationId"),
  
  startTime: timestamp("startTime").notNull(),
  endTime: timestamp("endTime"),
  durationMinutes: int("durationMinutes").default(0).notNull(),
  
  // 活動統計
  messagesSent: int("messagesSent").default(0).notNull(),
  filesUploaded: int("filesUploaded").default(0).notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  conversationIdIdx: index("conversationId_idx").on(table.conversationId),
}));

export type StudySession = typeof studySessions.$inferSelect;
export type InsertStudySession = typeof studySessions.$inferInsert;

// ==================== 用戶使用統計表（用於每日對話次數限制）====================
export const userUsageStats = mysqlTable("user_usage_stats", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  date: timestamp("date").notNull(), // 統計日期（只記錄日期，不記錄時間）
  
  // 對話統計
  conversationCount: int("conversationCount").default(0).notNull(), // 建立的對話數
  messageCount: int("messageCount").default(0).notNull(), // 發送的訊息數
  
  // Token 使用統計
  inputTokens: int("inputTokens").default(0).notNull(),
  outputTokens: int("outputTokens").default(0).notNull(),
  totalTokens: int("totalTokens").default(0).notNull(),
  
  // 檔案上傳統計
  filesUploaded: int("filesUploaded").default(0).notNull(),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdDateIdx: index("userId_date_idx").on(table.userId, table.date),
}));

export type UserUsageStats = typeof userUsageStats.$inferSelect;
export type InsertUserUsageStats = typeof userUsageStats.$inferInsert;
