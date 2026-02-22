import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, json, index, tinyint, bigint, boolean } from "drizzle-orm/mysql-core";

/**
 * iBrain 智匯 - 資料庫Schema
 * 核心概念：conversations (對話會話) -> messages (訊息) -> files (附件)
 */

// ==================== 法律條文表 ====================
export const lawArticles = mysqlTable("law_articles", {
  id: int("id").autoincrement().primaryKey(),
  lawName: varchar("lawName", { length: 100 }).notNull(), // 法律名稱（例如：民法、刑法）
  book: varchar("book", { length: 100 }), // 編（例如：第一編 總則）
  chapter: varchar("chapter", { length: 100 }), // 章（例如：第一章 法例）
  section: varchar("section", { length: 100 }), // 節
  articleNo: varchar("articleNo", { length: 50 }).notNull(), // 條號（例如：第 1 條）
  content: text("content").notNull(), // 法條內容
  createdAt: timestamp("createdAt").defaultNow(),
}, (table) => ({
  lawNameIdx: index("lawName_idx").on(table.lawName),
  articleNoIdx: index("articleNo_idx").on(table.articleNo),
}));

export type LawArticle = typeof lawArticles.$inferSelect;
export type InsertLawArticle = typeof lawArticles.$inferInsert;

// ====================六法全書學習歷程表 ====================
export const lawLearningHistory = mysqlTable("law_learning_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 用戶 ID
  lawName: varchar("lawName", { length: 100 }).notNull(), // 法律名稱（例如：民法、刑法）
  conversationData: json("conversationData").notNull(), // 對話記錄（JSON 格式）
  queryCount: int("queryCount").default(1).notNull(), // 查詢次數
  totalTime: int("totalTime").default(0).notNull(), // 學習時間（秒）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  lawNameIdx: index("lawName_idx").on(table.lawName),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
  uniqueUserLaw: index("unique_user_law").on(table.userId, table.lawName),
}));

export type LawLearningHistory = typeof lawLearningHistory.$inferSelect;
export type InsertLawLearningHistory = typeof lawLearningHistory.$inferInsert;

// ==================== 法條收藏表 ====================
export const lawBookmarks = mysqlTable("law_bookmarks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 用戶 ID
  lawName: varchar("lawName", { length: 100 }).notNull(), // 法律名稱（例如：民法、刑法）
  articleNo: varchar("articleNo", { length: 50 }).notNull(), // 條號（例如：第 1 條）
  content: text("content").notNull(), // 法條內容
  notes: text("notes"), // 個人筆記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  lawNameIdx: index("lawName_idx").on(table.lawName),
  uniqueUserArticle: index("unique_user_article").on(table.userId, table.lawName, table.articleNo),
}));

export type LawBookmark = typeof lawBookmarks.$inferSelect;
export type InsertLawBookmark = typeof lawBookmarks.$inferInsert;

// ==================== 六法全書錯題本表 ====================
export const lawQuizMistakes = mysqlTable("law_quiz_mistakes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 用戶 ID
  lawName: varchar("lawName", { length: 100 }).notNull(), // 法律名稱
  difficulty: mysqlEnum("difficulty", ["basic", "advanced", "comprehensive"]).notNull(), // 難度：基礎、進階、綜合應用
  question: text("question").notNull(), // 題目內容
  options: json("options").notNull(), // 選項（JSON 陣列）
  correctAnswer: varchar("correctAnswer", { length: 10 }).notNull(), // 正確答案（A/B/C/D）
  userAnswer: varchar("userAnswer", { length: 10 }).notNull(), // 使用者答案
  explanation: text("explanation"), // 解析
  relatedArticles: json("relatedArticles"), // 相關法條（JSON 陣列）
  mistakeCount: int("mistakeCount").default(1).notNull(), // 答錯次數
  isLearned: boolean("isLearned").default(false).notNull(), // 是否已學會
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  lawNameIdx: index("lawName_idx").on(table.lawName),
  difficultyIdx: index("difficulty_idx").on(table.difficulty),
  isLearnedIdx: index("isLearned_idx").on(table.isLearned),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type LawQuizMistake = typeof lawQuizMistakes.$inferSelect;
export type InsertLawQuizMistake = typeof lawQuizMistakes.$inferInsert;

// ==================== 學習資料表 ====================
export const learningMaterials = mysqlTable("learning_materials", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 500 }).notNull(), // 檔案名稱
  category: varchar("category", { length: 100 }).default("其他").notNull(), // 分類（支援自訂分類）
  fileUrl: varchar("fileUrl", { length: 1000 }).notNull(), // S3 檔案 URL
  fileKey: varchar("fileKey", { length: 500 }).notNull(), // S3 檔案 key
  pageCount: int("pageCount").default(0), // PDF 頁數
  fileSize: int("fileSize"), // 檔案大小（bytes）
  isPublic: boolean("isPublic").default(true).notNull(), // 是否公開給學生
  uploadedBy: int("uploadedBy").notNull(), // 上傳者 ID
  // 論文相關欄位
  summary: text("summary"), // 論文摘要（JSON 格式：{background, method, result, conclusion}）
  keywords: varchar("keywords", { length: 500 }), // 關鍵字（逗號分隔）
  fullText: text("fullText"), // PDF 全文內容（用於搜尋）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdx: index("category_idx").on(table.category),
  isPublicIdx: index("isPublic_idx").on(table.isPublic),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
  // 全文搜尋索引（MySQL FULLTEXT）
  fullTextIdx: index("fullText_idx").on(table.fullText),
}));

export type LearningMaterial = typeof learningMaterials.$inferSelect;
export type InsertLearningMaterial = typeof learningMaterials.$inferInsert;

// ==================== 學習資料對話記錄表 ====================
export const learningConversations = mysqlTable("learning_conversations", {
  id: int("id").autoincrement().primaryKey(),
  materialId: int("materialId").notNull(), // 關聯的學習資料 ID
  userId: int("userId").notNull(), // 學生 ID
  title: varchar("title", { length: 200 }), // 對話標題（用於列表顯示）
  pageNumber: int("pageNumber"), // 當時正在查看的頁碼
  conversationData: json("conversationData").notNull(), // 對話記錄（JSON 格式）
  notes: text("notes"), // 學生筆記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  materialIdIdx: index("materialId_idx").on(table.materialId),
  userIdIdx: index("userId_idx").on(table.userId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type LearningConversation = typeof learningConversations.$inferSelect;
export type InsertLearningConversation = typeof learningConversations.$inferInsert;

// ==================== AI 智能課堂學習進度表 ====================
export const learningProgress = mysqlTable("learning_progress", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 學生 ID
  categoryId: int("categoryId").notNull(), // 分類 ID
  chapterIndex: int("chapterIndex").notNull(), // 章節索引
  chapterTitle: varchar("chapterTitle", { length: 200 }).notNull(), // 章節標題
  status: mysqlEnum("status", ["not_started", "in_progress", "completed"]).default("not_started").notNull(), // 學習狀態
  conversationData: json("conversationData"), // 對話記錄（JSON 格式）
  quizScore: int("quizScore"), // 練習題分數（0-100）
  quizAttempts: int("quizAttempts").default(0), // 練習次數
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  statusIdx: index("status_idx").on(table.status),
  uniqueUserChapter: index("unique_user_chapter").on(table.userId, table.categoryId, table.chapterIndex),
}));

export type LearningProgress = typeof learningProgress.$inferSelect;
export type InsertLearningProgress = typeof learningProgress.$inferInsert;

// ==================== AI 智能課堂學習大綱表 ====================
export const learningOutlines = mysqlTable("learning_outlines", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 學生 ID
  categoryId: int("categoryId").notNull(), // 分類 ID
  outlineData: json("outlineData").notNull(), // 學習大綱數據（JSON 格式）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  uniqueUserCategory: index("unique_user_category").on(table.userId, table.categoryId),
}));

export type LearningOutline = typeof learningOutlines.$inferSelect;
export type InsertLearningOutline = typeof learningOutlines.$inferInsert;

// ==================== AI 智能課堂練習題緩存表 ====================
export const quizCache = mysqlTable("quiz_cache", {
  id: int("id").autoincrement().primaryKey(),
  categoryId: int("categoryId").notNull(), // 分類 ID
  chapterIndex: int("chapterIndex").notNull(), // 章節索引
  chapterTitle: varchar("chapterTitle", { length: 200 }).notNull(), // 章節標題
  quizData: json("quizData").notNull(), // 練習題數據（JSON 格式）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  uniqueChapter: index("unique_chapter").on(table.categoryId, table.chapterIndex),
}));

export type QuizCache = typeof quizCache.$inferSelect;
export type InsertQuizCache = typeof quizCache.$inferInsert;

// ==================== AI 智能課堂錯題集表 ====================
export const quizWrongQuestions = mysqlTable("quiz_wrong_questions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 學生 ID
  categoryId: int("categoryId").notNull(), // 分類 ID
  chapterIndex: int("chapterIndex").notNull(), // 章節索引
  chapterTitle: varchar("chapterTitle", { length: 200 }).notNull(), // 章節標題
  questionData: json("questionData").notNull(), // 題目完整資訊（JSON 格式：題目、選項、解析）
  userAnswer: int("userAnswer").notNull(), // 學生答案（選項索引：0, 1, 2, 3）
  correctAnswer: varchar("correctAnswer", { length: 10 }).notNull(), // 正確答案（選項鍵：A, B, C, D）
  isMastered: boolean("isMastered").default(false).notNull(), // 是否已學會
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  isMasteredIdx: index("isMastered_idx").on(table.isMastered),
}));

export type QuizWrongQuestion = typeof quizWrongQuestions.$inferSelect;
export type InsertQuizWrongQuestion = typeof quizWrongQuestions.$inferInsert;

// ==================== AI 智能課堂測驗歷史表 ====================
export const quizHistory = mysqlTable("quiz_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 學生 ID
  categoryId: int("categoryId").notNull(), // 分類 ID
  chapterIndex: int("chapterIndex").notNull(), // 章節索引
  chapterTitle: varchar("chapterTitle", { length: 200 }).notNull(), // 章節標題
  score: int("score").notNull(), // 分數（0-100）
  totalQuestions: int("totalQuestions").notNull(), // 總題數
  correctCount: int("correctCount").notNull(), // 答對題數
  quizData: json("quizData").notNull(), // 測驗完整資訊（JSON 格式：題目、選項、學生答案、正確答案）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type QuizHistory = typeof quizHistory.$inferSelect;
export type InsertQuizHistory = typeof quizHistory.$inferInsert;

// ==================== 拆解日誌表 ====================
export const extractionLogs = mysqlTable("extraction_logs", {
  id: int("id").autoincrement().primaryKey(),
  pdfId: int("pdfId").notNull(), // 關聯的 PDF ID
  pdfTitle: varchar("pdfTitle", { length: 500 }), // PDF 標題（快速查詢）
  
  // LLM 輸出資訊
  llmRawOutput: text("llmRawOutput"), // LLM 原始 JSON 輸出
  questionsExtracted: int("questionsExtracted").default(0), // 提取的題目數量
  
  // 執行狀態
  status: mysqlEnum("status", ["success", "partial", "failed"]).default("success").notNull(),
  errorMessage: text("errorMessage"), // 錯誤訊息（如果有）
  
  // 時間記錄
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  executionTime: int("executionTime"), // 執行時間（毫秒）
}, (table) => ({
  pdfIdIdx: index("pdfId_idx").on(table.pdfId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type ExtractionLog = typeof extractionLogs.$inferSelect;
export type InsertExtractionLog = typeof extractionLogs.$inferInsert;

// ==================== 使用者表 ====================
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  nickname: varchar("nickname", { length: 50 }), // 用戶暱稱（首次對話時詢問）
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "assistant", "teacher", "academic_affairs", "editor"]).default("user").notNull(),
  
  // 學員身份和考試目標
  examType: mysqlEnum("examType", ["national_exam", "professional_license", "transfer_exam", "graduate_school", "in_service_training", "other"]), // 考試類型
  examTarget: varchar("examTarget", { length: 100 }), // 考試目標（律師、會計師、轉學考等）
  studentStatus: mysqlEnum("studentStatus", ["full_time_student", "working_professional", "in_school_student", "other"]), // 學員身份
  
  // 訂閱狀態（用於付費牆功能）
  subscriptionPlan: mysqlEnum("subscriptionPlan", ["free", "standard", "premium"]).default("free").notNull(),
  subscriptionExpiresAt: timestamp("subscriptionExpiresAt"),
  
   // 點數系統
  credits: int("credits").default(0).notNull(), // 點數餘額（舊版，保留以便相容）
  permanentCredits: int("permanent_credits").default(0).notNull(), // 永久點數（首次贈點 + 管理者加點）
  dailyCredits: int("daily_credits").default(10).notNull(), // 每日點數（每天凌晨 12:00 重置為 10）
  
  // 教師後台系統（多層級權限）
  subjectCategory: varchar("subject_category", { length: 100 }), // 考科分類（如「法律」、「商學」、「理工」）
  teacherId: int("teacher_id"), // 所屬老師 ID
  studentType: mysqlEnum("student_type", ["general", "class_member"]).default("general"), // 學生類型（一般生/班內生）
  teachingRole: mysqlEnum("teaching_role", ["teacher", "assistant"]), // 教學角色（老師/助教）每u65e5點u6578（每u5929凌u6668 12:00 重u7f6e為 10）
  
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
  
  // 內容標記（管理員用於標記問題內容）
  contentFlag: mysqlEnum("contentFlag", ["normal", "inappropriate", "offtopic", "spam"]).default("normal"),
  flaggedBy: int("flaggedBy"), // 標記人 ID
  flaggedAt: timestamp("flaggedAt"), // 標記時間
  flagNote: text("flagNote"), // 標記說明
  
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

// ==================== 考試類型表 ====================
export const examCategories = mysqlTable("exam_categories", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ExamCategory = typeof examCategories.$inferSelect;
export type InsertExamCategory = typeof examCategories.$inferInsert;

// ==================== 考試科目表 ====================
export const examSubjects = mysqlTable("exam_subjects", {
  id: int("id").autoincrement().primaryKey(),
  categoryId: int("categoryId").notNull(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
}));

export type ExamSubject = typeof examSubjects.$inferSelect;
export type InsertExamSubject = typeof examSubjects.$inferInsert;

// ==================== 考題表 ====================
export const examQuestions = mysqlTable("exam_questions", {
  id: int("id").autoincrement().primaryKey(),
  subjectId: int("subjectId").notNull(),
  year: int("year").notNull(), // 考試年度
  questionType: mysqlEnum("questionType", ["multiple_choice", "essay"]).notNull(),
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]).notNull(),
  
  // 題組關聯（用於題組型題目）
  groupId: int("groupId"), // 題組 ID（可為 NULL，表示不屬於題組）
  subQuestionNumber: int("subQuestionNumber"), // 小題編號（1, 2, 3...）
  
  // 題目內容
  questionNumberInPdf: varchar("questionNumberInPdf", { length: 20 }), // 在 PDF 中的題號（例如："1"、"2"、"(1)"、"一"等）
  questionText: text("questionText").notNull(),
  
  // 選擇題選項（申論題為空）
  optionA: text("optionA"),
  optionB: text("optionB"),
  optionC: text("optionC"),
  optionD: text("optionD"),
  
  // 正確答案（選擇題：A/B/C/D，申論題為空）
  correctAnswer: varchar("correctAnswer", { length: 10 }),
  
  // 解析
  explanation: text("explanation"),
  
  // 高點考古題專用欄位
  questionAnalysis: text("questionAnalysis"), // 試題評析（高點考古題的「試題評析」）
  detailedAnswer: text("detailedAnswer"), // 詳細答案（高點考古題的「試題詳析」）
  examPointReference: text("examPointReference"), // 考點命中（高點考古題的「考點命中」）
  
  // 來源資訊
  pdfId: int("pdfId"), // PDF 來源 ID（關聯到 pdfs 表）
  source: mysqlEnum("source", ["public", "private"]).default("public").notNull(), // 資料來源：public=公開考古題, private=私有資料
  sourceUrl: text("sourceUrl"),
  gaodianExamId: int("gaodianExamId"), // 高點考古題 ID（如果來自高點）
  sourceHash: varchar("sourceHash", { length: 64 }), // 來源 hash（用於去重，SHA-256）
  
  // 存取權限控制（僅用於 source="private"）
  accessControl: json("accessControl").$type<{
    type: "public" | "restricted" | "private";
    allowedUsers?: string[]; // 允許存取的用戶 Email 列表
    allowedGroups?: string[]; // 允許存取的群組列表
    expiresAt?: string; // 權限過期時間（ISO 8601 格式）
  }>(), // 存取權限設定
  
  // 審核狀態
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  reviewedBy: int("reviewedBy"), // 審核者 ID
  reviewedAt: timestamp("reviewedAt"), // 審核時間
  reviewNote: text("reviewNote"), // 審核註記
  
  // 訪問控制（扣點功能）
  accessType: mysqlEnum("accessType", ["free", "paid", "class_only"]).default("free").notNull(), // 訪問類型：免費/付費/班內生專用
  requiredCredits: int("requiredCredits").default(0).notNull(), // 所需點數
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  subjectIdIdx: index("subjectId_idx").on(table.subjectId),
  yearIdx: index("year_idx").on(table.year),
  difficultyIdx: index("difficulty_idx").on(table.difficulty),
}));

export type ExamQuestion = typeof examQuestions.$inferSelect;
export type InsertExamQuestion = typeof examQuestions.$inferInsert;

// ==================== 題組資料表 ====================
export const questionGroups = mysqlTable("question_groups", {
  id: int("id").autoincrement().primaryKey(),
  categoryId: int("categoryId").notNull(),
  subjectId: int("subjectId").notNull(),
  year: int("year"), // 考試年度（可選）
  
  // 題幹內容（富文本 HTML）
  stemContent: text("stemContent").notNull(),
  
  // 題幹圖片 URL（JSON 陣列）
  stemImages: json("stemImages").$type<string[]>(),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  subjectIdIdx: index("subjectId_idx").on(table.subjectId),
  yearIdx: index("year_idx").on(table.year),
}));

export type QuestionGroup = typeof questionGroups.$inferSelect;
export type InsertQuestionGroup = typeof questionGroups.$inferInsert;

// ==================== 圖片資料表 ====================
export const questionImages = mysqlTable("question_images", {
  id: int("id").autoincrement().primaryKey(),
  questionId: int("questionId"), // 題目 ID（可為 NULL，表示屬於題組）
  groupId: int("groupId"), // 題組 ID（可為 NULL，表示屬於題目）
  questionBankId: int("questionBankId"), // 題庫 ID（可為 NULL，表示屬於 questionBank）
  
  // 圖片資訊
  imageUrl: text("imageUrl").notNull(), // 圖片 URL（S3 路徑）
  imageKey: text("imageKey").notNull(), // S3 儲存 key
  fileName: varchar("fileName", { length: 255 }), // 原始檔名
  fileSize: int("fileSize"), // 檔案大小（bytes）
  mimeType: varchar("mimeType", { length: 100 }), // MIME 類型
  
  // 裁切資訊（JSON: {x, y, width, height}）
  cropInfo: json("cropInfo").$type<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>(),
  
  // 旋轉角度（0, 90, 180, 270）
  rotation: int("rotation").default(0).notNull(),
  
  // 顯示順序
  displayOrder: int("displayOrder").default(0).notNull(),
  
  // 上傳者
  uploadedBy: int("uploadedBy"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  questionIdIdx: index("questionId_idx").on(table.questionId),
  groupIdIdx: index("groupId_idx").on(table.groupId),
  questionBankIdIdx: index("questionBankId_idx").on(table.questionBankId),
}));

export type QuestionImage = typeof questionImages.$inferSelect;
export type InsertQuestionImage = typeof questionImages.$inferInsert;

// ==================== 考題引用記錄表 ====================
// 用於追蹤 AI 在對話中引用了哪些考題
export const questionReferences = mysqlTable("question_references", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  conversationId: int("conversationId").notNull(), // 對話 ID
  messageId: int("messageId").notNull(), // 訊息 ID（AI 回應）
  questionBankId: int("questionBankId").notNull(), // 考題 ID
  
  // 引用類型
  referenceType: mysqlEnum("referenceType", ["suggested", "answered"]).default("suggested").notNull(),
  // suggested: AI 建議學生做這題
  // answered: 學生已經作答
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  conversationIdIdx: index("conversationId_idx").on(table.conversationId),
  messageIdIdx: index("messageId_idx").on(table.messageId),
  questionBankIdIdx: index("questionBankId_idx").on(table.questionBankId),
}));

export type QuestionReference = typeof questionReferences.$inferSelect;
export type InsertQuestionReference = typeof questionReferences.$inferInsert;

// ==================== 用戶練習記錄表 ====================
export const userPracticeHistory = mysqlTable("user_practice_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  questionId: int("questionId").notNull(),
  
  // 用戶答案
  userAnswer: varchar("userAnswer", { length: 10 }),
  
  // 是否正確
  isCorrect: mysqlEnum("isCorrect", ["true", "false"]),
  
  // 答題時間（秒）
  timeSpent: int("timeSpent"),
  
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  questionIdIdx: index("questionId_idx").on(table.questionId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type UserPracticeHistory = typeof userPracticeHistory.$inferSelect;
export type InsertUserPracticeHistory = typeof userPracticeHistory.$inferInsert;

// ==================== 用戶答題統計表 ====================
export const userQuestionStats = mysqlTable("user_question_stats", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  subjectId: int("subjectId").notNull(),
  
  // 統計資料
  totalQuestions: int("totalQuestions").default(0).notNull(),
  correctCount: int("correctCount").default(0).notNull(),
  accuracyRate: int("accuracyRate").default(0).notNull(), // 百分比 0-100
  
  // 最後練習時間
  lastPracticeAt: timestamp("lastPracticeAt"),
  
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  subjectIdIdx: index("subjectId_idx").on(table.subjectId),
  userSubjectIdx: index("user_subject_idx").on(table.userId, table.subjectId),
}));

export type UserQuestionStats = typeof userQuestionStats.$inferSelect;
export type InsertUserQuestionStats = typeof userQuestionStats.$inferInsert;

// ==================== 系統設定表 ====================
export const systemSettings = mysqlTable("system_settings", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: text("value").notNull(),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SystemSetting = typeof systemSettings.$inferSelect;
export type InsertSystemSetting = typeof systemSettings.$inferInsert;

// ==================== PDF 知識庫表（公司內部管理）====================
export const knowledgeBasePdfs = mysqlTable("knowledge_base_pdfs", {
  id: int("id").autoincrement().primaryKey(),
  
  // PDF 資訊
  title: varchar("title", { length: 255 }).notNull(), // PDF 標題
  
  // 類型區分：考題 vs 知識庫
  type: mysqlEnum("type", ["exam", "knowledge"]).default("exam").notNull(), // 類型：exam=考題, knowledge=知識庫
  
  // PDF 類型：試卷 vs 答案（僅用於 type="exam"）
  pdfType: mysqlEnum("pdfType", ["exam", "answer"]).default("exam").notNull(), // PDF 類型：exam=試卷, answer=答案
  
  // 關聯的試卷 ID（僅當 pdfType="answer" 時使用）
  relatedExamPdfId: int("relatedExamPdfId"), // 關聯的試卷 PDF ID
  
  // 來源區分
  source: mysqlEnum("source", [
    // 考題來源
    "manual_upload_exam",      // 手動上傳考題
    "exam_gov_crawler",        // 考選部爬蟲
    "school_crawler",          // 學校爬蟲
    // 知識庫來源
    "manual_upload_knowledge", // 手動上傳知識庫
    "mocat_knowledge",         // 月旦知識庫
    "mocat_judgment",          // 月旦裁判庫
    "higher_edu",              // 高等教育
    "ebook",                   // 電子書
    "lecture_notes"            // 電子講義
  ]).default("manual_upload_exam").notNull(),
  
  // 來源元數據（爬蟲抓取時使用）
  sourceUrl: text("sourceUrl"), // 原始來源 URL
  sourceMetadata: text("sourceMetadata"), // JSON 格式的元數據（例如：案號、文章編號、關鍵字等）
  
  // 內容完整性狀態
  contentStatus: mysqlEnum("contentStatus", [
    "full",           // 完整內容（有 PDF 檔案）
    "index_only",     // 僅索引（只有標題、摘要、關鍵字）
    "pending_upload"  // 等待上傳（爬蟲抓取了索引，但需要手動上傳完整 PDF）
  ]).default("full").notNull(),
  
  // 索引信息（即使沒有完整內容，也可以保存）
  abstract: text("abstract"), // 摘要
  keywords: text("keywords"), // 關鍵字（以逗號分隔）
  tags: text("tags"), // 標籤（JSON 格式，例如：["\u6c11\u6cd5", "\u5211\u6cd5"]）
  
  sourceCategory: varchar("sourceCategory", { length: 100 }), // 來源分類（裁判資料、期刊、月旦知識庫等）
  
  category: varchar("category", { length: 100 }).notNull(), // 分類（民法、刑法、會計等）
  subject: varchar("subject", { length: 100 }), // 細分科目
  description: text("description"), // 描述（可以儲存 JSON 格式的考試資訊）
  
  // 檔案資訊
  fileName: varchar("fileName", { length: 255 }).notNull(), // 原始檔名
  fileUrl: text("fileUrl").notNull(), // PDF 檔案 URL (S3) - 提取後的文字版本
  fileKey: text("fileKey").notNull(), // S3 key
  originalPdfUrl: text("originalPdfUrl"), // 原始 PDF URL (S3) - 保留原始檔案
  originalPdfKey: text("originalPdfKey"), // 原始 PDF S3 key
  fileSize: int("fileSize"), // bytes
  pageCount: int("pageCount"), // 總頁數
  
  // 提取的內容（用於 AI 引用）
  extractedContent: text("extractedContent"), // 全文內容
  
  // 狀態
  status: mysqlEnum("status", ["pending", "processing", "completed", "failed"]).default("pending").notNull(),
  
  // 考題拆解狀態
  extractedQuestionCount: int("extractedQuestionCount").default(0).notNull(), // 已拆解的考題數量
  lastExtractedAt: timestamp("lastExtractedAt"), // 最後一次拆解時間
  
  // 分頁提取狀態
  pagesExtracted: int("pagesExtracted").default(0).notNull(), // 已提取的分頁數量
  
  // 上傳者（admin）
  uploadedBy: int("uploadedBy").notNull(), // 上傳者 user ID
  
  // 本地端上傳支援欄位
  uploadSource: mysqlEnum("uploadSource", ["web", "local_gui", "api"]).default("web").notNull(), // 上傳來源
  uploadMetadata: text("uploadMetadata"), // JSON 格式的上傳元數據（客戶端版本、OCR 引擎等）
  hasVectorIndex: int("hasVectorIndex").default(0).notNull(), // 是否已建立向量索引
  vectorIndexMetadata: text("vectorIndexMetadata"), // JSON 格式的向量索引元數據
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdx: index("category_idx").on(table.category),
  statusIdx: index("status_idx").on(table.status),
}));

export type KnowledgeBasePdf = typeof knowledgeBasePdfs.$inferSelect;
export type InsertKnowledgeBasePdf = typeof knowledgeBasePdfs.$inferInsert;

// ==================== PDF 分頁內容表（用於 RAG 精確定位）====================
export const knowledgeBasePages = mysqlTable("knowledge_base_pages", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯到 PDF
  pdfId: int("pdfId").notNull(), // 關聯到 knowledge_base_pdfs.id
  
  // 頁碼資訊
  pageNumber: int("pageNumber").notNull(), // 頁碼（從 1 開始）
  
  // 頁面內容
  pageContent: text("pageContent"), // 該頁的文字內容
  pageImageUrl: text("pageImageUrl"), // 該頁的圖片 URL（可選，用於顯示）
  
  // 內容統計
  characterCount: int("characterCount").default(0).notNull(), // 字數
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  pdfIdIdx: index("pdf_id_idx").on(table.pdfId),
  pageNumberIdx: index("page_number_idx").on(table.pageNumber),
  // 複合索引：用於快速查詢特定 PDF 的特定頁
  pdfPageIdx: index("pdf_page_idx").on(table.pdfId, table.pageNumber),
}));

export type KnowledgeBasePage = typeof knowledgeBasePages.$inferSelect;
export type InsertKnowledgeBasePage = typeof knowledgeBasePages.$inferInsert;

// ==================== PDF 類科管理表 ====================
export const pdfCategories = mysqlTable("pdf_categories", {
  id: int("id").autoincrement().primaryKey(),
  
  // 類科資訊
  name: varchar("name", { length: 100 }).notNull().unique(), // 類科名稱（如：法律、會計、數理等）
  displayName: varchar("displayName", { length: 100 }).notNull(), // 顯示名稱（繁體中文）
  description: text("description"), // 描述
  color: varchar("color", { length: 20 }), // 顏色代碼（用於 UI 顯示）
  icon: varchar("icon", { length: 50 }), // 圖示（可選）
  
  // 顯示順序
  displayOrder: int("displayOrder").default(0).notNull(),
  
  // 狀態
  isActive: mysqlEnum("isActive", ["true", "false"]).default("true").notNull(),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PdfCategory = typeof pdfCategories.$inferSelect;
export type InsertPdfCategory = typeof pdfCategories.$inferInsert;

// ==================== 題目庫表 ====================
export const questionBank = mysqlTable("question_bank", {
  id: int("id").autoincrement().primaryKey(),
  
  // 來源 PDF（可選）
  pdfId: int("pdfId"),
  pdfPageNumber: int("pdfPageNumber"), // PDF 頁碼
  questionNumberInPdf: varchar("questionNumberInPdf", { length: 50 }), // 在 PDF 中的題號（例如："1", "2-1", "A"）
  
  // 題目內容
  question: text("question").notNull(), // 題目內容
  type: mysqlEnum("type", ["multiple_choice", "short_answer", "essay"]).notNull(), // 題目類型
  options: json("options"), // 選項（JSON 格式，僅多選題需要）
  correctAnswer: text("correctAnswer"), // 正確答案（選填）
  explanation: text("explanation"), // 解析
  questionAnalysis: text("questionAnalysis"), // 試題評析（高點考古題專用）
  keyPoints: text("keyPoints"), // 考點命中（高點考古題專用）
  
  // 分類和標籤
  category: varchar("category", { length: 100 }), // 類科（法律、會計等）
  tags: json("tags"), // 標籤（JSON 格式）
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]).default("medium").notNull(), // 難度
  
  // 來源資訊（從《年份 學校 系所》標記中提取）
  examYear: varchar("examYear", { length: 10 }), // 考試年份（例如：103、106、107）
  examSchool: varchar("examSchool", { length: 100 }), // 學校（例如：中央、中興、淡江）
  examDepartment: varchar("examDepartment", { length: 100 }), // 系所（例如：財金、統計）
  
  // 審核狀態
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(), // 審核狀態
  validationStatus: mysqlEnum("validationStatus", ["valid", "incomplete", "needs_review"]).default("needs_review").notNull(), // 驗證狀態
  validationIssues: json("validationIssues"), // 驗證問題列表（JSON 格式）
  validationWarnings: json("validationWarnings"), // 驗證警告列表（JSON 格式）
  hasImages: tinyint("hasImages").default(0).notNull(), // 是否有圖片 (0=無, 1=有)
  needsImageUpload: tinyint("needsImageUpload").default(0).notNull(), // 是否需要上傳圖片 (0=不需要, 1=需要)
  imageDescription: text("imageDescription"), // 圖片描述（AI 識別）
  
  // 題組支援
  isGroupQuestion: tinyint("isGroupQuestion").default(0).notNull(), // 是否為題組 (0=否, 1=是)
  groupStem: text("groupStem"), // 題組共用題幹
  
  // 老師專屬考題（多層級權限）
  ownerType: mysqlEnum("owner_type", ["public", "teacher"]).default("public").notNull(), // 擁有者類型（公開/老師專屬）
  ownerId: int("owner_id"), // 擁有者 ID（老師 ID）
  accessType: mysqlEnum("access_type", ["free", "paid", "class_only"]).default("free").notNull(), // 訪問類型（免費/付費/班內生專用）
  pointsRequired: int("points_required").default(0).notNull(), // 所需點數
  
  // 創建者和審核者
  createdBy: int("createdBy").notNull(),
  reviewedBy: int("reviewedBy"), // 審核者 ID
  reviewedAt: timestamp("reviewedAt"), // 審核時間
  reviewNote: text("reviewNote"), // 審核註記
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  pdfIdIdx: index("pdfId_idx").on(table.pdfId),
  statusIdx: index("status_idx").on(table.status),
  categoryIdx: index("category_idx").on(table.category),
}));


export type QuestionBank = typeof questionBank.$inferSelect;
export type InsertQuestionBank = typeof questionBank.$inferInsert;

// ==================== 題目版本歷史表 ====================
export const questionBankHistory = mysqlTable("question_bank_history", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯的題目 ID
  questionId: int("question_id").notNull(),
  
  // 版本資訊
  version: int("version").notNull(), // 版本號（從 1 開始）
  changeType: mysqlEnum("change_type", ["created", "updated", "deleted"]).notNull(), // 變更類型
  changeDescription: text("change_description"), // 變更說明
  
  // 快照資料（儲存當時的完整題目資料）
  question: text("question").notNull(),
  type: mysqlEnum("type", ["multiple_choice", "short_answer", "essay"]).notNull(),
  options: json("options"),
  correctAnswer: text("correct_answer"),
  explanation: text("explanation"),
  questionAnalysis: text("question_analysis"),
  keyPoints: text("key_points"),
  category: varchar("category", { length: 100 }),
  tags: json("tags"),
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]).notNull(),
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).notNull(),
  
  // 操作者資訊
  changedBy: int("changed_by").notNull(), // 操作者 ID
  changedByName: varchar("changed_by_name", { length: 100 }), // 操作者名稱（快照）
  
  // 時間戳記
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  questionIdIdx: index("question_id_idx").on(table.questionId),
  versionIdx: index("version_idx").on(table.version),
  createdAtIdx: index("created_at_idx").on(table.createdAt),
}));

export type QuestionBankHistory = typeof questionBankHistory.$inferSelect;
export type InsertQuestionBankHistory = typeof questionBankHistory.$inferInsert;


// ==================== 作答記錄表 ====================
export const questionAttempts = mysqlTable("question_attempts", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 作答學生
  questionId: int("questionId").notNull(), // 題目 ID（來自 questionBank 或 examQuestions）
  conversationId: int("conversationId"), // 對話 ID（如果是在對話中作答）
  
  // 作答內容
  userAnswer: text("userAnswer").notNull(), // 學生的答案
  isCorrect: tinyint("isCorrect").notNull(), // 是否正確 (0=錯誤, 1=正確)
  
  // 評分和回饋
  score: int("score"), // 分數（申論題可能需要）
  feedback: text("feedback"), // AI 給的回饋
  
  // 時間記錄
  timeSpent: int("timeSpent"), // 作答時間（秒）
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type QuestionAttempt = typeof questionAttempts.$inferSelect;
export type InsertQuestionAttempt = typeof questionAttempts.$inferInsert;


// ==================== 考古題資料表 ====================
export const pastExamPapers = mysqlTable("past_exam_papers", {
  id: int("id").autoincrement().primaryKey(),
  
  // 基本資訊
  title: varchar("title", { length: 255 }).notNull(), // 標題
  school: varchar("school", { length: 100 }).notNull(), // 學校名稱
  year: int("year").notNull(), // 年份
  semester: mysqlEnum("semester", ["上學期", "下學期", "暑期", "全年"]), // 學期
  examType: mysqlEnum("examType", ["碩士班", "轉學考", "研究所", "博士班", "其他"]).notNull(), // 考試類型
  subject: varchar("subject", { length: 100 }).notNull(), // 科目
  department: varchar("department", { length: 100 }), // 系所
  
  // 檔案資訊
  fileUrl: text("fileUrl").notNull(), // 檔案 URL
  fileKey: text("fileKey").notNull(), // S3 檔案 key
  fileName: varchar("fileName", { length: 255 }).notNull(), // 原始檔名
  fileSize: int("fileSize"), // 檔案大小（bytes）
  mimeType: varchar("mimeType", { length: 100 }), // MIME 類型
  
  // PDF 內容（用於搜索）
  extractedContent: text("extractedContent"), // 提取的文字內容
  pageCount: int("pageCount"), // 頁數
  
  // 分類和標籤
  category: varchar("category", { length: 50 }), // 類科（法律、會計、數理等）
  tags: text("tags"), // 標籤（JSON 格式）
  
  // 元數據
  description: text("description"), // 描述
  difficulty: mysqlEnum("difficulty", ["簡單", "中等", "困難"]), // 難度
  downloadCount: int("downloadCount").default(0), // 下載次數
  viewCount: int("viewCount").default(0), // 查看次數
  
  // 來源資訊
  sourceUrl: text("sourceUrl"), // 原始下載連結
  uploadedBy: int("uploadedBy").notNull(), // 上傳者 ID
  
  // 狀態
  status: mysqlEnum("status", ["active", "archived", "deleted"]).default("active").notNull(),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PastExamPaper = typeof pastExamPapers.$inferSelect;
export type InsertPastExamPaper = typeof pastExamPapers.$inferInsert;

// ==================== 問題意見回饋資料表 ====================
export const feedback = mysqlTable("feedback", {
  id: int("id").autoincrement().primaryKey(),
  
  // 用戶資訊
  userId: int("userId").notNull(), // 提交者 ID
  
  // 回饋類型
  type: mysqlEnum("type", ["bug", "feature_request", "ui_ux", "other"]).notNull(), // 問題類型
  
  // 回饋內容
  title: varchar("title", { length: 255 }).notNull(), // 標題
  description: text("description").notNull(), // 詳細描述
  
  // 截圖
  screenshotUrl: text("screenshotUrl"), // 截圖 URL
  screenshotKey: text("screenshotKey"), // S3 檔案 key
  
  // 上下文資訊
  pageUrl: text("pageUrl"), // 當前頁面 URL
  browserInfo: text("browserInfo"), // 瀏覽器資訊（JSON 格式）
  
  // 狀態
  status: mysqlEnum("status", ["pending", "in_progress", "completed", "ignored"]).default("pending").notNull(),
  
  // 管理員回覆
  adminReply: text("adminReply"), // 管理員回覆內容
  repliedBy: int("repliedBy"), // 回覆者 ID
  repliedAt: timestamp("repliedAt"), // 回覆時間
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Feedback = typeof feedback.$inferSelect;
export type InsertFeedback = typeof feedback.$inferInsert;

// ==================== 公告表 ====================
export const announcements = mysqlTable("announcements", {
  id: int("id").autoincrement().primaryKey(),
  
  // 公告類型
  type: mysqlEnum("type", ["edm", "exam_info", "reminder", "recommendation"]).notNull(), // 類型：EDM、考情、提醒、推薦
  
  // 公告內容
  title: varchar("title", { length: 255 }).notNull(), // 標題
  content: text("content").notNull(), // 內容
  link: text("link"), // 連結（可選）
  imageUrl: text("imageUrl"), // 圖片 URL（可選）
  
  // 優先級和目標受眾
  priority: mysqlEnum("priority", ["low", "medium", "high", "urgent"]).default("medium").notNull(), // 優先級
  isPinned: tinyint("isPinned").default(0).notNull(), // 是否置頂（0=否，1=是）
  targetAudience: mysqlEnum("targetAudience", ["all", "specific"]).default("all").notNull(), // 目標受眾
  targetUserIds: json("targetUserIds").$type<number[]>(), // 特定用戶 ID 列表
  
  // 來源
  source: mysqlEnum("source", ["manual", "ai", "crawler"]).default("manual").notNull(), // 來源：手動、AI、爬蟲
  resourceId: int("resourceId"), // 關聯的外部資源 ID（可選）
  
  // 發佈時間和過期時間
  publishedAt: timestamp("publishedAt"), // 發佈時間
  expiresAt: timestamp("expiresAt"), // 過期時間
  
  // 創建者
  createdBy: int("createdBy").notNull(), // 創建者 ID
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  typeIdx: index("type_idx").on(table.type),
  publishedAtIdx: index("publishedAt_idx").on(table.publishedAt),
}));

export type Announcement = typeof announcements.$inferSelect;
export type InsertAnnouncement = typeof announcements.$inferInsert;

// ==================== 公告已讀記錄表 ====================
export const announcementReads = mysqlTable("announcement_reads", {
  id: int("id").autoincrement().primaryKey(),
  
  announcementId: int("announcementId").notNull(), // 公告 ID
  userId: int("userId").notNull(), // 用戶 ID
  
  readAt: timestamp("readAt").defaultNow().notNull(), // 閱讀時間
}, (table) => ({
  announcementIdIdx: index("announcementId_idx").on(table.announcementId),
  userIdIdx: index("userId_idx").on(table.userId),
}));

export type AnnouncementRead = typeof announcementReads.$inferSelect;
export type InsertAnnouncementRead = typeof announcementReads.$inferInsert;

// ==================== Banner 廣告表 ====================
export const banners = mysqlTable("banners", {
  id: int("id").autoincrement().primaryKey(),
  
  // Banner 基本資訊
  title: varchar("title", { length: 255 }).notNull(), // Banner 標題
  description: text("description"), // 描述
  
  // 圖片資訊（可選，支援文字輪播）
  imageUrl: text("imageUrl"), // Banner 圖片 URL（可選）
  imageKey: text("imageKey"), // S3 儲存鍵（可選）
  
  // 連結
  linkUrl: text("linkUrl"), // 點擊連結（可選）
  
  // 顯示設定
  displayOrder: int("displayOrder").default(0).notNull(), // 顯示順序（數字越小越前面）
  isActive: tinyint("isActive").default(1).notNull(), // 是否啟用（0=否，1=是）
  
  // 目標受眾
  targetAudience: mysqlEnum("targetAudience", ["all", "student", "admin"]).default("all").notNull(), // 目標受眾
  
  // 創建者
  createdBy: int("createdBy").notNull(), // 創建者 ID
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  displayOrderIdx: index("displayOrder_idx").on(table.displayOrder),
  isActiveIdx: index("isActive_idx").on(table.isActive),
}));

export type Banner = typeof banners.$inferSelect;
export type InsertBanner = typeof banners.$inferInsert;

// ==================== 外部資源表 ====================
export const externalResources = mysqlTable("external_resources", {
  id: int("id").autoincrement().primaryKey(),
  
  // 來源
  source: mysqlEnum("source", ["ibrain", "gaodian", "yuanzhao", "betamedia"]).notNull(), // 來源：知識達、高點、元照、Beta多媒體
  type: mysqlEnum("type", ["course", "book", "article", "event"]).notNull(), // 類型：課程、書籍、文章、活動
  
  // 資源內容
  title: varchar("title", { length: 255 }).notNull(), // 標題
  description: text("description"), // 描述
  link: text("link").notNull(), // 連結
  imageUrl: text("imageUrl"), // 圖片 URL
  
  // 分類和標籤
  category: varchar("category", { length: 100 }), // 類科（法律、會計等）
  tags: json("tags").$type<string[]>(), // 標籤列表
  
  // 考試類型匹配（用於智能推薦）
  targetExamTypes: json("targetExamTypes").$type<string[]>(), // 目標考試類型列表
  targetExamTargets: json("targetExamTargets").$type<string[]>(), // 目標考試目標列表（律師、會計師等）
  
  // 爬取時間
  crawledAt: timestamp("crawledAt").defaultNow().notNull(), // 爬取時間
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  sourceIdx: index("source_idx").on(table.source),
  typeIdx: index("type_idx").on(table.type),
  categoryIdx: index("category_idx").on(table.category),
}));

export type ExternalResource = typeof externalResources.$inferSelect;
export type InsertExternalResource = typeof externalResources.$inferInsert;

// ==================== 推薦記錄表 ====================
export const recommendationLogs = mysqlTable("recommendation_logs", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 目標用戶 ID
  resourceId: int("resourceId").notNull(), // 外部資源 ID
  
  // 推薦理由和分數
  reason: text("reason"), // 推薦理由（AI 生成）
  score: int("score").default(0).notNull(), // 匹配分數（0-100）
  
  // 審核狀態
  status: mysqlEnum("status", ["pending", "approved", "rejected", "sent"]).default("pending").notNull(), // 狀態
  reviewedBy: int("reviewedBy"), // 審核者 ID
  reviewedAt: timestamp("reviewedAt"), // 審核時間
  reviewNote: text("reviewNote"), // 審核註記
  
  // 發送時間
  sentAt: timestamp("sentAt"), // 發送時間
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  resourceIdIdx: index("resourceId_idx").on(table.resourceId),
  statusIdx: index("status_idx").on(table.status),
}));

export type RecommendationLog = typeof recommendationLogs.$inferSelect;
export type InsertRecommendationLog = typeof recommendationLogs.$inferInsert;


// ==================== 考試練題系統 ====================

// 練習考卷表（組織題目成考卷）
export const practiceExams = mysqlTable("practice_exams", {
  id: int("id").autoincrement().primaryKey(),
  
  // 基本信息
  title: varchar("title", { length: 255 }).notNull(), // 考卷標題（例如：114記帳士-會計學概要）
  description: text("description"), // 考卷描述
  category: varchar("category", { length: 100 }), // 類別（例如：記帳士、會計師）
  subject: varchar("subject", { length: 100 }), // 科目（例如：會計學概要、民法）
  year: int("year"), // 年度（例如：114）
  
  // 考試設置
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]).default("medium"), // 難度
  totalQuestions: int("totalQuestions").default(0).notNull(), // 總題數
  totalScore: int("totalScore").default(100).notNull(), // 總分
  timeLimit: int("timeLimit"), // 時間限制（分鐘）
  
  // 狀態
  status: mysqlEnum("status", ["draft", "published", "archived"]).default("draft").notNull(), // 狀態
  
  // 訪問控制（扣點功能）
  accessType: mysqlEnum("accessType", ["free", "paid", "class_only"]).default("free").notNull(), // 訪問類型：免費/付費/班內生專用
  requiredCredits: int("requiredCredits").default(0).notNull(), // 所需點數（accessType 為 paid 時生效）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdx: index("category_idx").on(table.category),
  subjectIdx: index("subject_idx").on(table.subject),
  statusIdx: index("status_idx").on(table.status),
  yearIdx: index("year_idx").on(table.year),
}));

export type PracticeExam = typeof practiceExams.$inferSelect;
export type InsertPracticeExam = typeof practiceExams.$inferInsert;

// 練習考卷題目關聯表（記錄哪些題目屬於哪張考卷）
export const practiceExamQuestions = mysqlTable("practice_exam_questions", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  practiceExamId: int("practiceExamId").notNull(), // 練習考卷 ID
  questionId: int("questionId").notNull(), // 題目 ID（來自 examQuestions 表）
  
  // 題目信息
  questionNumber: int("questionNumber").notNull(), // 題號（1, 2, 3...）
  score: int("score").default(1).notNull(), // 分數
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  practiceExamIdIdx: index("practiceExamId_idx").on(table.practiceExamId),
  questionIdIdx: index("questionId_idx").on(table.questionId),
}));

export type PracticeExamQuestion = typeof practiceExamQuestions.$inferSelect;
export type InsertPracticeExamQuestion = typeof practiceExamQuestions.$inferInsert;

// 練習記錄表
export const practiceRecords = mysqlTable("practice_records", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 用戶 ID
  practiceExamId: int("practiceExamId").notNull(), // 練習考卷 ID
  
  // 測試信息
  startTime: timestamp("startTime").notNull(), // 開始時間
  endTime: timestamp("endTime"), // 結束時間
  totalScore: int("totalScore").notNull(), // 總分
  userScore: int("userScore").default(0).notNull(), // 用戶得分
  
  // 狀態
  status: mysqlEnum("status", ["in_progress", "completed", "abandoned"]).default("in_progress").notNull(), // 狀態
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  practiceExamIdIdx: index("practiceExamId_idx").on(table.practiceExamId),
  statusIdx: index("status_idx").on(table.status),
}));

export type PracticeRecord = typeof practiceRecords.$inferSelect;
export type InsertPracticeRecord = typeof practiceRecords.$inferInsert;

// 練習作答記錄表
export const practiceAnswers = mysqlTable("practice_answers", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  practiceRecordId: int("practiceRecordId").notNull(), // 練習記錄 ID
  questionId: int("questionId").notNull(), // 題目 ID（來自 examQuestions 表）
  
  // 作答信息
  userAnswer: text("userAnswer"), // 用戶答案
  isCorrect: tinyint("isCorrect").default(0).notNull(), // 是否正確（0=錯誤，1=正確）
  isMarked: tinyint("isMarked").default(0).notNull(), // 是否標記（0=未標記，1=已標記）
  score: int("score").default(0).notNull(), // 得分
  timeSpent: int("timeSpent"), // 作答時間（秒）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  practiceRecordIdIdx: index("practiceRecordId_idx").on(table.practiceRecordId),
  questionIdIdx: index("questionId_idx").on(table.questionId),
}));

export type PracticeAnswer = typeof practiceAnswers.$inferSelect;
export type InsertPracticeAnswer = typeof practiceAnswers.$inferInsert;

// 錯題本表
export const wrongQuestions = mysqlTable("wrong_questions", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 用戶 ID
  questionId: int("questionId").notNull(), // 題目 ID
  practiceRecordId: int("practiceRecordId"), // 練習記錄 ID（可選，追蹤錯誤來源）
  
  // 錯誤資訊
  userAnswer: text("userAnswer"), // 用戶答案
  correctAnswer: text("correctAnswer"), // 正確答案
  wrongCount: int("wrongCount").default(1).notNull(), // 錯誤次數
  
  // 狀態
  status: mysqlEnum("status", ["active", "archived"]).default("active").notNull(), // 狀態（active=活躍, archived=封存）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  questionIdIdx: index("questionId_idx").on(table.questionId),
  statusIdx: index("status_idx").on(table.status),
  userQuestionIdx: index("user_question_idx").on(table.userId, table.questionId),
}));

export type WrongQuestion = typeof wrongQuestions.$inferSelect;
export type InsertWrongQuestion = typeof wrongQuestions.$inferInsert;

// ==================== 考古題下載歷史記錄表 ====================
export const examDownloadHistory = mysqlTable("exam_download_history", {
  id: int("id").autoincrement().primaryKey(),
  
  // 下載信息
  year: int("year").notNull(), // 年度（西元年）
  year_roc: int("year_roc").notNull(), // 民國年
  exam_code: varchar("exam_code", { length: 50 }).notNull(), // 考試代碼
  exam_title: text("exam_title").notNull(), // 考試名稱
  category_code: varchar("category_code", { length: 50 }).notNull(), // 類科代碼
  category_title: text("category_title").notNull(), // 類科名稱
  subject_code: varchar("subject_code", { length: 50 }).notNull(), // 科目代碼
  subject_title: text("subject_title").notNull(), // 科目名稱
  
  // 下載結果
  file_count: int("file_count").notNull(), // 下載的文件數量（試題 + 答案）
  success_count: int("success_count").notNull(), // 成功下載的文件數量
  failed_count: int("failed_count").notNull(), // 失敗的文件數量
  
  // 上傳到知識庫的 PDF ID（如果有）
  pdf_id: int("pdf_id"),
  
  // 下載任務 ID
  task_id: varchar("task_id", { length: 100 }).notNull(),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  yearIdx: index("year_idx").on(table.year),
  examCodeIdx: index("exam_code_idx").on(table.exam_code),
  categoryCodeIdx: index("category_code_idx").on(table.category_code),
  subjectCodeIdx: index("subject_code_idx").on(table.subject_code),
  taskIdIdx: index("task_id_idx").on(table.task_id),
}));

export type ExamDownloadHistory = typeof examDownloadHistory.$inferSelect;
export type InsertExamDownloadHistory = typeof examDownloadHistory.$inferInsert;


// ==================== 研究所考古題系統 ====================

// 研究所學校表（存儲 Excel 中的學校資訊）
export const graduateSchools = mysqlTable("graduate_schools", {
  id: int("id").autoincrement().primaryKey(),
  
  // 基本資訊
  examType: mysqlEnum("examType", ["master", "transfer"]).notNull(), // 考試類型：碩士班、轉學考
  schoolName: varchar("schoolName", { length: 100 }).notNull(), // 學校名稱
  websiteUrl: text("websiteUrl").notNull(), // 考古題網站連結
  displayMethod: text("displayMethod"), // 網頁呈現方式
  notes: text("notes"), // 備註
  
  // 爬蟲狀態
  crawlerStatus: mysqlEnum("crawlerStatus", ["not_started", "in_progress", "completed", "failed"]).default("not_started").notNull(),
  lastCrawledAt: timestamp("lastCrawledAt"), // 最後爬取時間
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  examTypeIdx: index("examType_idx").on(table.examType),
  schoolNameIdx: index("schoolName_idx").on(table.schoolName),
}));

export type GraduateSchool = typeof graduateSchools.$inferSelect;
export type InsertGraduateSchool = typeof graduateSchools.$inferInsert;

// 研究所考古題表（存儲爬取的考古題資訊）
export const graduateExams = mysqlTable("graduate_exams", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  schoolId: int("schoolId").notNull(), // 學校 ID
  
  // 考試資訊
  year: int("year").notNull(), // 年度（西元年）
  department: varchar("department", { length: 100 }).notNull(), // 系所名稱
  subject: varchar("subject", { length: 100 }).notNull(), // 科目名稱
  
  // PDF 連結
  questionUrl: text("questionUrl"), // 試題 PDF 連結
  answerUrl: text("answerUrl"), // 答案 PDF 連結
  
  // 檔案資訊（如果已下載）
  questionFileKey: text("questionFileKey"), // 試題 S3 檔案 key
  questionFileUrl: text("questionFileUrl"), // 試題 S3 URL
  answerFileKey: text("answerFileKey"), // 答案 S3 檔案 key
  answerFileUrl: text("answerFileUrl"), // 答案 S3 URL
  
  // 狀態
  status: mysqlEnum("status", ["pending", "downloaded", "failed"]).default("pending").notNull(),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  schoolIdIdx: index("schoolId_idx").on(table.schoolId),
  yearIdx: index("year_idx").on(table.year),
  departmentIdx: index("department_idx").on(table.department),
  subjectIdx: index("subject_idx").on(table.subject),
}));

export type GraduateExam = typeof graduateExams.$inferSelect;
export type InsertGraduateExam = typeof graduateExams.$inferInsert;

// 研究所 PDF 連結快取表（儲存爬取的 PDF 連結列表）
export const graduatePdfLinksCache = mysqlTable("graduate_pdf_links_cache", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  schoolId: int("schoolId").notNull(), // 學校 ID
  
  // 爬取結果
  links: json("links").$type<Array<{ title: string; url: string }>>().notNull(), // PDF 連結列表
  total: int("total").notNull(), // 連結總數
  
  // 爬取狀態
  success: tinyint("success").notNull(), // 爬取是否成功 (0=失敗, 1=成功)
  error: text("error"), // 錯誤訊息（如果失敗）
  isManuallyEdited: tinyint("isManuallyEdited").default(0).notNull(), // 是否手動編輯 (0=爬取, 1=手動)
  
  // 時間戳記
  crawledAt: timestamp("crawledAt").defaultNow().notNull(), // 爬取時間
  expiresAt: timestamp("expiresAt").notNull(), // 過期時間（預設 7 天）
}, (table) => ({
  schoolIdIdx: index("schoolId_idx").on(table.schoolId),
  expiresAtIdx: index("expiresAt_idx").on(table.expiresAt),
}));

export type GraduatePdfLinksCache = typeof graduatePdfLinksCache.$inferSelect;
export type InsertGraduatePdfLinksCache = typeof graduatePdfLinksCache.$inferInsert;

// 研究所學校收藏表（用戶收藏的學校）
export const graduateSchoolFavorites = mysqlTable("graduate_school_favorites", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 用戶 ID
  schoolId: int("schoolId").notNull(), // 學校 ID
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  schoolIdIdx: index("schoolId_idx").on(table.schoolId),
  // 唯一約束：同一用戶不能重複收藏同一學校
  userSchoolUnique: index("user_school_unique").on(table.userId, table.schoolId),
}));

export type GraduateSchoolFavorite = typeof graduateSchoolFavorites.$inferSelect;
export type InsertGraduateSchoolFavorite = typeof graduateSchoolFavorites.$inferInsert;

// 研究所考古題下載記錄表（追蹤用戶下載的 PDF）
export const graduateExamDownloads = mysqlTable("graduate_exam_downloads", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 用戶 ID
  schoolId: int("schoolId").notNull(), // 學校 ID
  
  // PDF 資訊
  pdfUrl: text("pdfUrl").notNull(), // PDF 連結
  pdfTitle: varchar("pdfTitle", { length: 255 }).notNull(), // PDF 標題
  suggestedFilename: varchar("suggestedFilename", { length: 255 }), // 建議檔名
  
  // 下載狀態
  status: mysqlEnum("status", ["pending", "success", "failed"]).default("pending").notNull(),
  fileSize: bigint("fileSize", { mode: "number" }), // 檔案大小（bytes）
  errorMessage: text("errorMessage"), // 錯誤訊息（如果失敗）
  
  // 時間戳記
  downloadedAt: timestamp("downloadedAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  schoolIdIdx: index("schoolId_idx").on(table.schoolId),
  statusIdx: index("status_idx").on(table.status),
  downloadedAtIdx: index("downloadedAt_idx").on(table.downloadedAt),
}));

export type GraduateExamDownload = typeof graduateExamDownloads.$inferSelect;
export type InsertGraduateExamDownload = typeof graduateExamDownloads.$inferInsert;

// ==================== iBrain 資料包表 ====================
export const ibrainPackages = mysqlTable("ibrain_packages", {
  id: int("id").autoincrement().primaryKey(),
  
  // 上傳者資訊
  userId: int("userId").notNull(), // 上傳者 ID
  
  // 檔案資訊
  fileName: varchar("fileName", { length: 255 }).notNull(), // 原始檔名（例如：112010_2501.ibrain）
  fileUrl: text("fileUrl").notNull(), // S3 檔案 URL
  fileKey: text("fileKey").notNull(), // S3 檔案 key
  fileSize: int("fileSize"), // 檔案大小（bytes）
  
  // 資料包 hash（用於去重）
  packageHash: varchar("packageHash", { length: 64 }).notNull(), // SHA-256 hash
  
  // 資料包元數據（從 .ibrain 檔案中提取）
  metadata: json("metadata").$type<{
    examName?: string; // 考試名稱
    category?: string; // 類科
    subject?: string; // 科目
    year?: number; // 年度
    questionCount?: number; // 題數
    documentType?: string; // 文件類型（exam/lecture/ebook/note/article）
    extractedAt?: string; // 拆解時間
    version?: string; // 資料包版本
  }>(),
  
  // 處理狀態
  status: mysqlEnum("status", ["pending", "processing", "completed", "failed"]).default("pending").notNull(),
  errorMessage: text("errorMessage"), // 錯誤訊息（如果處理失敗）
  
  // 處理結果統計
  totalQuestions: int("totalQuestions").default(0).notNull(), // 總題數
  approvedQuestions: int("approvedQuestions").default(0).notNull(), // 已批准題數
  rejectedQuestions: int("rejectedQuestions").default(0).notNull(), // 已拒絕題數
  pendingQuestions: int("pendingQuestions").default(0).notNull(), // 待審核題數
  
  // 時間戳記
  uploadedAt: timestamp("uploadedAt").defaultNow().notNull(), // 上傳時間
  processedAt: timestamp("processedAt"), // 處理完成時間
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  statusIdx: index("status_idx").on(table.status),
  packageHashIdx: index("packageHash_idx").on(table.packageHash),
}));

export type IbrainPackage = typeof ibrainPackages.$inferSelect;
export type InsertIbrainPackage = typeof ibrainPackages.$inferInsert;

// ==================== iBrain 題目表 ====================
export const ibrainQuestions = mysqlTable("ibrain_questions", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯到資料包
  packageId: int("packageId").notNull(), // 關聯到 ibrain_packages.id
  
  // 題目在資料包中的索引
  questionIndex: int("questionIndex").notNull(), // 題目編號（從 0 開始）
  
  // 題目類型
  questionType: mysqlEnum("questionType", ["multiple_choice", "essay", "short_answer"]).notNull(),
  
  // 題目內容
  questionText: text("questionText").notNull(), // 題目內容
  
  // 選擇題選項（申論題為空）
  optionA: text("optionA"),
  optionB: text("optionB"),
  optionC: text("optionC"),
  optionD: text("optionD"),
  
  // 正確答案
  correctAnswer: varchar("correctAnswer", { length: 10 }), // 選擇題：A/B/C/D，申論題為空
  
  // 解析
  explanation: text("explanation"),
  
  // 原始資料（JSON 格式，保留完整的原始資料）
  rawData: json("rawData").$type<{
    question?: string;
    options?: string[];
    answer?: string;
    explanation?: string;
    metadata?: Record<string, any>;
  }>(),
  
  // 審核狀態
  status: mysqlEnum("status", ["pending", "approved", "rejected"]).default("pending").notNull(),
  reviewedBy: int("reviewedBy"), // 審核者 ID
  reviewedAt: timestamp("reviewedAt"), // 審核時間
  reviewNote: text("reviewNote"), // 審核註記
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  packageIdIdx: index("packageId_idx").on(table.packageId),
  statusIdx: index("status_idx").on(table.status),
  packageQuestionIdx: index("package_question_idx").on(table.packageId, table.questionIndex),
}));

export type IbrainQuestion = typeof ibrainQuestions.$inferSelect;
export type InsertIbrainQuestion = typeof ibrainQuestions.$inferInsert;

// ==================== 高點考古題系統 ====================

// 高點考古題表（存儲高點公職和研究所考古題）
export const gaodianExams = mysqlTable("gaodian_exams", {
  id: int("id").autoincrement().primaryKey(),
  
  // 基本資訊
  examType: mysqlEnum("examType", ["public_service", "graduate_school"]).notNull(), // 考試類型：公職、研究所
  year: int("year").notNull(), // 年度（西元年）
  
  // 公職考試資訊
  examCategory: varchar("examCategory", { length: 100 }), // 考試類組（例如：地方政府特考四等-土木工程）
  
  // 研究所考試資訊
  schoolName: varchar("schoolName", { length: 100 }), // 學校名稱（研究所用）
  departmentName: varchar("departmentName", { length: 100 }), // 系所名稱（研究所用）
  
  // 科目資訊
  subjectName: varchar("subjectName", { length: 100 }).notNull(), // 科目名稱
  
  // PDF 連結
  pdfUrl: text("pdfUrl").notNull(), // 題目 PDF 連結（包含題目+答案+解析）
  
  // 檔案資訊（如果已下載）
  fileKey: text("fileKey"), // S3 檔案 key
  fileUrl: text("fileUrl"), // S3 URL
  
  // 拆解狀態
  parseStatus: mysqlEnum("parseStatus", ["not_started", "in_progress", "completed", "failed"]).default("not_started").notNull(),
  parsedAt: timestamp("parsedAt"), // 拆解時間
  parseError: text("parseError"), // 拆解錯誤訊息
  
  // 統計資訊
  questionCount: int("questionCount").default(0), // 題目數量
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  examTypeIdx: index("examType_idx").on(table.examType),
  yearIdx: index("year_idx").on(table.year),
  examCategoryIdx: index("examCategory_idx").on(table.examCategory),
  schoolNameIdx: index("schoolName_idx").on(table.schoolName),
  subjectNameIdx: index("subjectName_idx").on(table.subjectName),
}));

export type GaodianExam = typeof gaodianExams.$inferSelect;
export type InsertGaodianExam = typeof gaodianExams.$inferInsert;

// 高點 PDF 連結快取表（快取爬取的 PDF 連結列表）
export const gaodianPdfLinksCache = mysqlTable("gaodian_pdf_links_cache", {
  id: int("id").autoincrement().primaryKey(),
  
  // 快取鍵（用於識別不同的查詢）
  cacheKey: varchar("cacheKey", { length: 255 }).notNull().unique(), // 例如：public_service_114_page_1
  
  // 考試類型
  examType: mysqlEnum("examType", ["public_service", "graduate_school"]).notNull(),
  
  // 查詢參數
  year: int("year"), // 年度
  page: int("page"), // 頁碼
  keyword: varchar("keyword", { length: 100 }), // 搜尋關鍵字
  
  // 爬取結果
  links: json("links").$type<Array<{
    examCategory?: string; // 考試類組（公職用）
    schoolName?: string; // 學校名稱（研究所用）
    departmentName?: string; // 系所名稱（研究所用）
    subjectName: string; // 科目名稱
    year: number; // 年度
    pdfUrl: string; // PDF 連結
  }>>().notNull(),
  total: int("total").notNull(), // 總筆數
  
  // 爬取狀態
  success: tinyint("success").notNull(), // 1: 成功, 0: 失敗
  error: text("error"), // 錯誤訊息
  
  // 時間戳記
  crawledAt: timestamp("crawledAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt").notNull(), // 過期時間（7天後）
}, (table) => ({
  examTypeIdx: index("examType_idx").on(table.examType),
  yearIdx: index("year_idx").on(table.year),
  expiresAtIdx: index("expiresAt_idx").on(table.expiresAt),
}));

export type GaodianPdfLinksCache = typeof gaodianPdfLinksCache.$inferSelect;
export type InsertGaodianPdfLinksCache = typeof gaodianPdfLinksCache.$inferInsert;

// ==================== Google Drive 同步功能 ====================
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

export const autoSyncJobs = mysqlTable("auto_sync_jobs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  syncId: int("syncId").notNull(),
  
  // 排程設定
  scheduleType: mysqlEnum("scheduleType", ["once", "daily", "weekly"]).default("daily").notNull(),
  scheduleTime: varchar("scheduleTime", { length: 10 }),
  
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

export const autoSyncLogs = mysqlTable("auto_sync_logs", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  
  // 檔案資訊
  fileName: varchar("fileName", { length: 255 }),
  fileId: varchar("fileId", { length: 255 }),
  fileSize: int("fileSize"),
  
  // 處理狀態
  status: mysqlEnum("status", ["success", "failed", "skipped"]).notNull(),
  errorMessage: text("errorMessage"),
  
  // 提取的考試資訊（JSON 格式）
  extractedInfo: text("extractedInfo"),
  
  // 關聯的 PDF ID
  pdfId: int("pdfId"),
  
  // 時間戳記
  processedAt: timestamp("processedAt").defaultNow().notNull(),
});

export type AutoSyncLog = typeof autoSyncLogs.$inferSelect;
export type InsertAutoSyncLog = typeof autoSyncLogs.$inferInsert;

// ==================== 知識庫雲端上傳系統 ====================

/**
 * 雲端知識庫 API 金鑰設定
 * 每個使用者可以生成一個 API 金鑰，用於從本地端上傳知識庫數據
 */
export const cloudKnowledgeBaseConfig = mysqlTable("cloud_knowledge_base_config", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // API 金鑰（系統生成，用於驗證上傳請求）
  apiKey: varchar("apiKey", { length: 64 }).notNull().unique(),
  
  // 狀態
  isActive: tinyint("isActive").default(1).notNull(), // 1: 啟用, 0: 停用
  
  // 統計資訊
  totalUploads: int("totalUploads").default(0), // 總上傳次數
  totalChunks: int("totalChunks").default(0), // 總 chunk 數量
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  lastUsedAt: timestamp("lastUsedAt"), // 最後使用時間
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  apiKeyIdx: index("apiKey_idx").on(table.apiKey),
}));

export type CloudKnowledgeBaseConfig = typeof cloudKnowledgeBaseConfig.$inferSelect;
export type InsertCloudKnowledgeBaseConfig = typeof cloudKnowledgeBaseConfig.$inferInsert;

/**
 * 知識庫 chunks 和 embeddings
 * 儲存從本地端上傳的文檔分塊和向量嵌入數據
 */
export const knowledgeChunks = mysqlTable("knowledge_chunks", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // 文檔資訊
  documentId: varchar("documentId", { length: 255 }), // 來源文檔 ID（由上傳者提供）
  documentTitle: varchar("documentTitle", { length: 500 }), // 文檔標題
  documentType: varchar("documentType", { length: 50 }), // 文檔類型（講義、電子書等）
  
  // Chunk 資訊
  chunkText: text("chunkText").notNull(), // 分塊文字內容
  chunkIndex: int("chunkIndex").notNull(), // 分塊索引（在文檔中的順序）
  chunkHash: varchar("chunkHash", { length: 64 }), // 內容雜湊值（用於去重）
  
  // 向量嵌入（JSON 格式儲存，例如：[0.1, 0.2, 0.3, ...]）
  embedding: text("embedding").notNull(),
  embeddingModel: varchar("embeddingModel", { length: 100 }), // 使用的嵌入模型（例如：text-embedding-3-small）
  
  // 元數據（JSON 格式，可包含頁碼、章節、標籤等）
  metadata: text("metadata"),
  
  // 分類和標籤
  category: varchar("category", { length: 100 }), // 分類（例如：管理學、民法、刑法）
  tags: json("tags"), // 標籤（JSON 格式）
  
  // 上傳資訊
  uploadBatchId: varchar("uploadBatchId", { length: 64 }), // 上傳批次 ID（同一次上傳的 chunks 共用）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  documentIdIdx: index("documentId_idx").on(table.documentId),
  uploadBatchIdIdx: index("uploadBatchId_idx").on(table.uploadBatchId),
  chunkHashIdx: index("chunkHash_idx").on(table.chunkHash),
}));

export type KnowledgeChunk = typeof knowledgeChunks.$inferSelect;
export type InsertKnowledgeChunk = typeof knowledgeChunks.$inferInsert;

/**
 * 知識庫上傳歷史
 * 記錄每次上傳的詳細資訊
 */
export const knowledgeUploadHistory = mysqlTable("knowledge_upload_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  
  // 上傳資訊
  uploadBatchId: varchar("uploadBatchId", { length: 64 }).notNull().unique(), // 上傳批次 ID
  documentId: varchar("documentId", { length: 255 }), // 文檔 ID
  documentTitle: varchar("documentTitle", { length: 500 }), // 文檔標題
  categoryId: int("categoryId"), // 所屬分類 ID
  
  // 統計資訊
  chunksCount: int("chunksCount").notNull(), // 上傳的 chunk 數量
  totalSize: int("totalSize"), // 總大小（bytes）
  
  // 狀態
  status: mysqlEnum("status", ["success", "partial", "failed"]).default("success").notNull(),
  errorMessage: text("errorMessage"), // 錯誤訊息（如果有）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  uploadBatchIdIdx: index("uploadBatchId_idx").on(table.uploadBatchId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type KnowledgeUploadHistory = typeof knowledgeUploadHistory.$inferSelect;
export type InsertKnowledgeUploadHistory = typeof knowledgeUploadHistory.$inferInsert;

/**
 * 知識庫分類管理
 * 管理知識庫的分類和關鍵字
 */
export const knowledgeBaseCategories = mysqlTable("knowledge_base_categories", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 創建者 ID
  
  // 分類資訊
  name: varchar("name", { length: 200 }).notNull(), // 分類名稱
  description: text("description"), // 分類描述
  keywords: text("keywords"), // 關鍵字（JSON 格式，例如：["management", "管理學"]）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  nameIdx: index("name_idx").on(table.name),
}));

export type KnowledgeBaseCategory = typeof knowledgeBaseCategories.$inferSelect;
export type InsertKnowledgeBaseCategory = typeof knowledgeBaseCategories.$inferInsert;

// ==================== 學習資源管理（師資、書籍、課程） ====================

/**
 * 師資表
 */
export const teachers = mysqlTable("teachers", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  
  // 基本資訊
  name: varchar("name", { length: 100 }).notNull(), // 師資姓名
  aliases: text("aliases"), // 別名（逗號分隔）
  
  // 詳細資訊
  education: text("education"), // 學歷
  experience: text("experience"), // 經歷
  specialties: text("specialties"), // 專長領域（逗號分隔）
  categories: text("categories"), // 分類（例如：律師司法官、會計師、研究所）
  introduction: text("introduction"), // 師資介紹
  
  // 媒體
  photoUrl: varchar("photoUrl", { length: 500 }), // 照片 URL
  
  // 來源資訊
  sourceUrl: varchar("sourceUrl", { length: 500 }), // 來源網址
  sourceWebsite: varchar("sourceWebsite", { length: 100 }), // 來源網站（例如：高點、知識達）
  
  // 統計
  booksCount: int("booksCount").default(0).notNull(), // 相關書籍數量
  coursesCount: int("coursesCount").default(0).notNull(), // 相關課程數量
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  nameIdx: index("name_idx").on(table.name),
  categoriesIdx: index("categories_idx").on(table.categories),
}));

export type Teacher = typeof teachers.$inferSelect;
export type InsertTeacher = typeof teachers.$inferInsert;

/**
 * 書籍表
 */
export const books = mysqlTable("books", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  
  // 基本資訊
  title: varchar("title", { length: 500 }).notNull(), // 書名
  author: varchar("author", { length: 200 }), // 作者
  category: varchar("category", { length: 100 }), // 分類
  examType: varchar("examType", { length: 200 }), // 適用考試類型
  
  // 詳細資訊
  description: text("description"), // 簡介
  tableOfContents: text("tableOfContents"), // 目錄
  
  // 媒體
  coverImage: varchar("coverImage", { length: 500 }), // 封面圖片 URL
  
  // 購買資訊
  productUrl: varchar("productUrl", { length: 500 }), // 商品連結
  
  // 來源資訊
  sourceWebsite: varchar("sourceWebsite", { length: 100 }), // 來源網站（例如：高點網路書店）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  titleIdx: index("title_idx").on(table.title),
  categoryIdx: index("category_idx").on(table.category),
  examTypeIdx: index("examType_idx").on(table.examType),
}));

export type Book = typeof books.$inferSelect;
export type InsertBook = typeof books.$inferInsert;

/**
 * 課程表
 */
export const courses = mysqlTable("courses", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  
  // 基本資訊
  title: varchar("title", { length: 500 }).notNull(), // 課程名稱
  instructor: varchar("instructor", { length: 200 }), // 講師
  courseType: mysqlEnum("courseType", ["video", "audio", "live", "recording"]), // 課程類型
  category: varchar("category", { length: 100 }), // 分類
  examType: varchar("examType", { length: 200 }), // 適用考試類型
  targetAudience: varchar("targetAudience", { length: 200 }), // 目標學員
  
  // 詳細資訊
  syllabus: text("syllabus"), // 課程大綱
  duration: varchar("duration", { length: 100 }), // 課程時數
  
  // 媒體
  previewUrl: varchar("previewUrl", { length: 500 }), // 試聽連結
  
  // 購買資訊
  productUrl: varchar("productUrl", { length: 500 }), // 商品連結
  
  // 來源資訊
  sourceWebsite: varchar("sourceWebsite", { length: 100 }), // 來源網站（例如：知識達購課館）
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  titleIdx: index("title_idx").on(table.title),
  categoryIdx: index("category_idx").on(table.category),
  examTypeIdx: index("examType_idx").on(table.examType),
  courseTypeIdx: index("courseType_idx").on(table.courseType),
}));

export type Course = typeof courses.$inferSelect;
export type InsertCourse = typeof courses.$inferInsert;

/**
 * 師資-書籍關聯表
 */
export const teacherBooks = mysqlTable("teacher_books", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  teacherId: varchar("teacherId", { length: 64 }).notNull().references(() => teachers.id, { onDelete: "cascade" }),
  bookId: varchar("bookId", { length: 64 }).notNull().references(() => books.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  teacherIdIdx: index("teacherId_idx").on(table.teacherId),
  bookIdIdx: index("bookId_idx").on(table.bookId),
  uniquePair: index("unique_teacher_book").on(table.teacherId, table.bookId),
}));

export type TeacherBook = typeof teacherBooks.$inferSelect;
export type InsertTeacherBook = typeof teacherBooks.$inferInsert;

/**
 * 師資-課程關聯表
 */
export const teacherCourses = mysqlTable("teacher_courses", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  teacherId: varchar("teacherId", { length: 64 }).notNull().references(() => teachers.id, { onDelete: "cascade" }),
  courseId: varchar("courseId", { length: 64 }).notNull().references(() => courses.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  teacherIdIdx: index("teacherId_idx").on(table.teacherId),
  courseIdIdx: index("courseId_idx").on(table.courseId),
  uniquePair: index("unique_teacher_course").on(table.teacherId, table.courseId),
}));

export type TeacherCourse = typeof teacherCourses.$inferSelect;
export type InsertTeacherCourse = typeof teacherCourses.$inferInsert;

/**
 * 爬蟲日誌表
 */
export const scrapingLogs = mysqlTable("scraping_logs", {
  id: varchar("id", { length: 64 }).primaryKey().$defaultFn(() => nanoid()),
  
  // 爬蟲資訊
  targetWebsite: varchar("targetWebsite", { length: 100 }).notNull(), // 目標網站
  scrapingType: mysqlEnum("scrapingType", ["teachers", "books", "courses"]).notNull(), // 爬蟲類型
  
  // 結果統計
  itemsAdded: int("itemsAdded").default(0).notNull(), // 新增項目數量
  itemsUpdated: int("itemsUpdated").default(0).notNull(), // 更新項目數量
  itemsFailed: int("itemsFailed").default(0).notNull(), // 失敗項目數量
  
  // 狀態
  status: mysqlEnum("status", ["running", "completed", "failed"]).default("running").notNull(),
  errorMessage: text("errorMessage"), // 錯誤訊息
  
  // 時間戳記
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt"),
}, (table) => ({
  targetWebsiteIdx: index("targetWebsite_idx").on(table.targetWebsite),
  statusIdx: index("status_idx").on(table.status),
  startedAtIdx: index("startedAt_idx").on(table.startedAt),
}));

export type ScrapingLog = typeof scrapingLogs.$inferSelect;
export type InsertScrapingLog = typeof scrapingLogs.$inferInsert;

/**
 * 批次拆解歷史記錄表
 */
export const batchExtractLogs = mysqlTable("batch_extract_logs", {
  id: int("id").autoincrement().primaryKey(),
  
  // 執行者資訊
  userId: int("userId").notNull(), // 執行拆解的用戶 ID
  
  // 處理資訊
  totalPdfs: int("totalPdfs").notNull(), // 總 PDF 數量
  successCount: int("successCount").default(0).notNull(), // 成功數量
  failureCount: int("failureCount").default(0).notNull(), // 失敗數量
  totalQuestionsExtracted: int("totalQuestionsExtracted").default(0).notNull(), // 總題目數
  totalQuestionsSaved: int("totalQuestionsSaved").default(0).notNull(), // 儲存的題目數
  
  // 詳細結果（JSON 格式）
  results: json("results"), // 每個 PDF 的處理結果
  
  // 狀態
  status: mysqlEnum("status", ["success", "partial", "failed"]).default("success").notNull(),
  
  // 時間記錄
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  executionTime: int("executionTime"), // 執行時間（毫秒）
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
  statusIdx: index("status_idx").on(table.status),
}));

export type BatchExtractLog = typeof batchExtractLogs.$inferSelect;
export type InsertBatchExtractLog = typeof batchExtractLogs.$inferInsert;

// ==================== 題目學習對話記錄表 ====================
export const questionLearningConversations = mysqlTable("question_learning_conversations", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  userId: int("userId").notNull(), // 學生 ID
  questionId: int("questionId").notNull(), // 題目 ID（來自 examQuestions 表）
  
  // 對話內容（JSON 陣列，儲存完整的對話記錄）
  // 格式：[{ role: "user" | "assistant", content: string, timestamp: number }, ...]
  messages: json("messages").$type<Array<{
    role: "user" | "assistant";
    content: string;
    timestamp: number;
  }>>().notNull(),
  
  // 筆記（學生可以為這個對話添加筆記）
  notes: text("notes"),
  
  // 標籤（用於分類管理）
  label: mysqlEnum("label", ["none", "understood", "review", "important"]).default("none"),
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  questionIdIdx: index("questionId_idx").on(table.questionId),
  // 複合索引：查詢某個學生對某個題目的所有對話記錄
  userQuestionIdx: index("user_question_idx").on(table.userId, table.questionId),
}));

export type QuestionLearningConversation = typeof questionLearningConversations.$inferSelect;
export type InsertQuestionLearningConversation = typeof questionLearningConversations.$inferInsert;


// ==================== 外部資源搜尋按鈕表 ====================
export const externalSearchButtons = mysqlTable("external_search_buttons", {
  id: int("id").autoincrement().primaryKey(),
  
  // 按鈕資訊
  name: varchar("name", { length: 50 }).notNull(), // 按鈕名稱（例如：「月旦知識庫」）
  icon: varchar("icon", { length: 50 }).notNull(), // 圖標（emoji 或 lucide-react 圖標名稱）
  
  // URL 模板（使用 {query} 作為佔位符）
  urlTemplate: varchar("urlTemplate", { length: 500 }).notNull(),
  
  // 編碼類型（Big5 或 UTF-8）
  encoding: mysqlEnum("encoding", ["big5", "utf8"]).default("utf8").notNull(),
  
  // 排序和狀態
  order: int("order").default(0).notNull(), // 排序（數字越小越靠前）
  isActive: mysqlEnum("isActive", ["true", "false"]).default("true").notNull(), // 是否啟用
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  orderIdx: index("order_idx").on(table.order),
  isActiveIdx: index("isActive_idx").on(table.isActive),
}));

export type ExternalSearchButton = typeof externalSearchButtons.$inferSelect;
export type InsertExternalSearchButton = typeof externalSearchButtons.$inferInsert;


// ==================== 知識庫學習系統 ====================

/**
 * 知識庫學習會話表
 * 記錄學生在每個類科的學習會話
 */
export const knowledgeLearningSession = mysqlTable("knowledge_learning_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 學生 ID
  categoryId: int("categoryId").notNull(), // 類科 ID（關聯到 knowledge_base_categories）
  
  // 會話狀態
  status: mysqlEnum("status", ["active", "completed", "archived"]).default("active").notNull(),
  
  // 學習進度
  lastMessage: text("lastMessage"), // 最後一條訊息（用於顯示「上次學到...」）
  messageCount: int("messageCount").default(0).notNull(), // 對話訊息數量
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  categoryIdIdx: index("categoryId_idx").on(table.categoryId),
  // 複合索引：查詢某個學生在某個類科的會話
  userCategoryIdx: index("user_category_idx").on(table.userId, table.categoryId),
  statusIdx: index("status_idx").on(table.status),
}));

export type KnowledgeLearningSession = typeof knowledgeLearningSession.$inferSelect;
export type InsertKnowledgeLearningSession = typeof knowledgeLearningSession.$inferInsert;

/**
 * 知識庫學習訊息表
 * 記錄學習會話中的所有對話訊息
 */
export const knowledgeLearningMessages = mysqlTable("knowledge_learning_messages", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(), // 關聯到 knowledge_learning_sessions
  
  // 訊息內容
  role: mysqlEnum("role", ["user", "assistant", "system"]).notNull(), // 訊息角色
  content: text("content").notNull(), // 訊息內容
  
  // RAG 來源標註（僅 assistant 訊息有）
  sources: json("sources").$type<Array<{
    documentId: string;
    documentTitle: string;
    chunkIndex: number;
    chunkText: string;
    similarity: number;
  }>>(), // 引用的知識庫來源
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  sessionIdIdx: index("sessionId_idx").on(table.sessionId),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type KnowledgeLearningMessage = typeof knowledgeLearningMessages.$inferSelect;
export type InsertKnowledgeLearningMessage = typeof knowledgeLearningMessages.$inferInsert;

// ==================== 點數交易記錄表 ====================
/**
 * 點數交易記錄表
 * 記錄所有點數的增加和扣除
 */
export const creditTransactions = mysqlTable("credit_transactions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(), // 用戶 ID
  
  // 交易資訊
  amount: int("amount").notNull(), // 點數變動量（正數為增加，負數為扣除）
  type: mysqlEnum("type", [
    "initial_grant", // 首次登入贈送
    "admin_add", // 管理者手動加點
    "image_upload", // 上傳圖片問問題
    "ai_analysis", // AI 解析
    "learning_screenshot", // 資料學習截圖
    "classroom_upload", // 智能課堂上傳圖片
    "chapter_image_upload", // 智能課堂章節圖片上傳
    "regenerate_outline", // 重新生成學習大綱
    "regenerate_quiz", // 重新生成考題
    "purchase", // 購買點數（未來功能）
  ]).notNull(),
  description: varchar("description", { length: 500 }), // 交易描述
  
  // 餘額快照
  balanceBefore: int("balanceBefore").notNull(), // 交易前餘額
  balanceAfter: int("balanceAfter").notNull(), // 交易後餘額
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  typeIdx: index("type_idx").on(table.type),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type CreditTransaction = typeof creditTransactions.$inferSelect;
export type InsertCreditTransaction = typeof creditTransactions.$inferInsert;

// ==================== 學生問題收集系統 ====================

/**
 * 學生問題收集表
 * 收集學生在學習過程中遇到的問題，供老師查看和分析
 */
export const studentQuestions = mysqlTable("student_questions", {
  id: int("id").autoincrement().primaryKey(),
  
  // 學生資訊
  userId: int("userId").notNull(), // 學生 ID
  
  // 問題來源
  sourceType: mysqlEnum("sourceType", ["exam_question", "conversation", "manual"]).notNull(),
  // exam_question: 來自考題標記
  // conversation: 來自對話記錄
  // manual: 學生手動提交
  
  // 關聯資訊
  questionId: int("questionId"), // 考題 ID（如果來源是 exam_question）
  conversationId: int("conversationId"), // 對話 ID（如果來源是 conversation）
  
  // 問題內容
  questionTitle: varchar("questionTitle", { length: 500 }).notNull(), // 問題標題（AI 自動生成或學生輸入）
  questionContent: text("questionContent").notNull(), // 問題內容
  studentAnswer: text("studentAnswer"), // 學生的回答或想法
  
  // AI 分類
  category: varchar("category", { length: 100 }), // 學科分類（例如：微積分、線性代數）
  topic: varchar("topic", { length: 200 }), // 主題（例如：極限、導數）
  difficulty: mysqlEnum("difficulty", ["easy", "medium", "hard"]), // 難度
  keywords: text("keywords"), // 關鍵字（JSON 格式）
  
  // 問題狀態
  status: mysqlEnum("status", ["pending", "reviewing", "answered", "resolved", "archived"]).default("pending").notNull(),
  // pending: 待處理
  // reviewing: 老師正在查看
  // answered: 已回答（FAQ 或老師回覆）
  // resolved: 已解決
  // archived: 已封存
  
  // 優先級
  priority: mysqlEnum("priority", ["low", "medium", "high"]).default("medium").notNull(),
  
  // 老師回覆
  teacherReply: text("teacherReply"), // 老師的回覆
  repliedBy: int("repliedBy"), // 回覆者 ID（老師或助教）
  repliedAt: timestamp("repliedAt"), // 回覆時間
  
  // FAQ 關聯
  faqId: int("faqId"), // 如果這個問題被加入 FAQ，記錄 FAQ ID
  
  // 統計資訊
  viewCount: int("viewCount").default(0).notNull(), // 查看次數
  similarQuestionCount: int("similarQuestionCount").default(0).notNull(), // 類似問題數量
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("userId_idx").on(table.userId),
  sourceTypeIdx: index("sourceType_idx").on(table.sourceType),
  categoryIdx: index("category_idx").on(table.category),
  statusIdx: index("status_idx").on(table.status),
  priorityIdx: index("priority_idx").on(table.priority),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type StudentQuestion = typeof studentQuestions.$inferSelect;
export type InsertStudentQuestion = typeof studentQuestions.$inferInsert;

/**
 * FAQ 表
 * 儲存老師建立的常見問題解答
 */
export const faqs = mysqlTable("faqs", {
  id: int("id").autoincrement().primaryKey(),
  
  // FAQ 內容
  question: text("question").notNull(), // 問題
  answer: text("answer").notNull(), // 答案
  
  // 分類
  category: varchar("category", { length: 100 }).notNull(), // 學科分類
  topic: varchar("topic", { length: 200 }), // 主題
  tags: text("tags"), // 標籤（JSON 格式）
  
  // 創建者
  createdBy: int("createdBy").notNull(), // 創建者 ID（老師或助教）
  
  // 狀態
  status: mysqlEnum("status", ["draft", "published", "archived"]).default("draft").notNull(),
  
  // 統計資訊
  viewCount: int("viewCount").default(0).notNull(), // 查看次數
  helpfulCount: int("helpfulCount").default(0).notNull(), // 有幫助的次數
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  categoryIdx: index("category_idx").on(table.category),
  statusIdx: index("status_idx").on(table.status),
  createdAtIdx: index("createdAt_idx").on(table.createdAt),
}));

export type FAQ = typeof faqs.$inferSelect;
export type InsertFAQ = typeof faqs.$inferInsert;

/**
 * FAQ 回饋表
 * 學生對 FAQ 的回饋（是否有幫助、評論）
 */
export const faqFeedback = mysqlTable("faq_feedback", {
  id: int("id").autoincrement().primaryKey(),
  
  // 關聯
  faqId: int("faqId").notNull(), // FAQ ID
  userId: int("userId").notNull(), // 學生 ID
  
  // 回饋
  isHelpful: boolean("isHelpful").notNull(), // 是否有幫助
  comment: text("comment"), // 評論
  
  // 時間戳記
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, (table) => ({
  faqIdIdx: index("faqId_idx").on(table.faqId),
  userIdIdx: index("userId_idx").on(table.userId),
}));

export type FAQFeedback = typeof faqFeedback.$inferSelect;
export type InsertFAQFeedback = typeof faqFeedback.$inferInsert;

/**
 * 考科分類管理表
 * 管理系統中的考科分類（如法律、商學、理工）
 */
export const subjectCategories = mysqlTable("subject_categories", {
  id: int("id").autoincrement().primaryKey(),
  
  // 考科資訊
  name: varchar("name", { length: 100 }).notNull(), // 考科名稱（如「法律」、「商學」、「理工」）
  description: text("description"), // 考科描述
  
  // 狀態
  isActive: boolean("is_active").default(true).notNull(), // 是否啟用
  
  // 時間戳記
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  nameIdx: index("name_idx").on(table.name),
}));

export type SubjectCategory = typeof subjectCategories.$inferSelect;
export type InsertSubjectCategory = typeof subjectCategories.$inferInsert;

/**
 * 用戶點數表
 * 記錄每個用戶的點數餘額
 */
export const userPoints = mysqlTable("user_points", {
  id: int("id").autoincrement().primaryKey(),
  
  // 用戶資訊
  userId: int("user_id").notNull().unique(), // 用戶 ID
  points: int("points").default(0).notNull(), // 點數餘額
  
  // 時間戳記
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  userIdIdx: index("user_id_idx").on(table.userId),
}));

export type UserPoints = typeof userPoints.$inferSelect;
export type InsertUserPoints = typeof userPoints.$inferInsert;

/**
 * 點數交易記錄表
 * 記錄所有點數的充值、消費、退款記錄
 */
export const pointTransactions = mysqlTable("point_transactions", {
  id: int("id").autoincrement().primaryKey(),
  
  // 用戶資訊
  userId: int("user_id").notNull(), // 用戶 ID
  
  // 交易資訊
  amount: int("amount").notNull(), // 點數數量（正數為充值，負數為消費）
  type: mysqlEnum("type", ["charge", "consume", "refund"]).notNull(), // 交易類型
  description: text("description"), // 交易描述
  
  // 關聯資訊
  relatedId: int("related_id"), // 關聯 ID（如考題 ID、學習資料 ID）
  relatedType: varchar("related_type", { length: 50 }), // 關聯類型（如 question、material）
  
  // 時間戳記
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  userIdIdx: index("user_id_idx").on(table.userId),
  createdAtIdx: index("created_at_idx").on(table.createdAt),
}));

export type PointTransaction = typeof pointTransactions.$inferSelect;
export type InsertPointTransaction = typeof pointTransactions.$inferInsert;
