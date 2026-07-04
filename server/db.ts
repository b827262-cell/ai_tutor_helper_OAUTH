import { eq, desc, asc, and, or, like, sql, notInArray, gte, lte, isNull, isNotNull, inArray, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import * as cheerio from 'cheerio';
import {
  users,
  User,
  InsertUser,
  conversations,
  Conversation,
  InsertConversation,
  lawArticles,
  LawArticle,
  InsertLawArticle,
  lawBookmarks,
  learningMaterials,
  LearningMaterial,
  InsertLearningMaterial,
  learningConversations,
  LearningConversation,
  InsertLearningConversation,
  messages,
  Message,
  InsertMessage,
  conversationFiles,
  ConversationFile,
  InsertConversationFile,
  tags,
  Tag,
  InsertTag,
  conversationTags,
  InsertConversationTag,
  studySessions,
  InsertStudySession,
  userUsageStats,
  UserUsageStats,
  InsertUserUsageStats,
  questionGroups,
  QuestionGroup,
  InsertQuestionGroup,
  questionImages,
  QuestionImage,
  InsertQuestionImage,
  knowledgeBasePdfs,
  KnowledgeBasePdf,
  InsertKnowledgeBasePdf,
  knowledgeBasePages,
  KnowledgeBasePage,
  InsertKnowledgeBasePage,
  pdfCategories,
  PdfCategory,
  InsertPdfCategory,
  questionBank,
  QuestionBank,
  InsertQuestionBank,
  questionAttempts,
  QuestionAttempt,
  InsertQuestionAttempt,
  questionReferences,
  QuestionReference,
  InsertQuestionReference,
  feedback,
  Feedback,
  graduateSchools,
  GraduateSchool,
  InsertGraduateSchool,
  graduateSchoolFavorites,
  graduateExams,
  GraduateExam,
  InsertGraduateExam,
  InsertFeedback,
  announcements,
  Announcement,
  InsertAnnouncement,
  announcementReads,
  AnnouncementRead,
  InsertAnnouncementRead,
  banners,
  Banner,
  InsertBanner,
  externalResources,
  practiceExams,
  PracticeExam,
  InsertPracticeExam,
  practiceExamQuestions,
  PracticeExamQuestion,
  InsertPracticeExamQuestion,
  practiceRecords,
  PracticeRecord,
  InsertPracticeRecord,
  practiceAnswers,
  PracticeAnswer,
  InsertPracticeAnswer,
  wrongQuestions,
  WrongQuestion,
  InsertWrongQuestion,
  examQuestions,
  examDownloadHistory,
  ExamDownloadHistory,
  InsertExamDownloadHistory,
  graduatePdfLinksCache,
  cloudKnowledgeBaseConfig,
  CloudKnowledgeBaseConfig,
  InsertCloudKnowledgeBaseConfig,
  knowledgeChunks,
  KnowledgeChunk,
  learningProgress,
  LearningProgress,
  InsertLearningProgress,
  learningOutlines,
  LearningOutline,
  InsertLearningOutline,
  quizCache,
  QuizCache,
  InsertQuizCache,
  quizWrongQuestions,
  QuizWrongQuestion,
  InsertQuizWrongQuestion,
  quizHistory,
  QuizHistory,
  InsertQuizHistory,
  knowledgeBaseCategories,
  KnowledgeBaseCategory,
  InsertKnowledgeBaseCategory,
  InsertKnowledgeChunk,
  knowledgeUploadHistory,
  KnowledgeUploadHistory,
  InsertKnowledgeUploadHistory,
  teachers,
  Teacher,
  InsertTeacher,
  books,
  Book,
  InsertBook,
  courses,
  Course,
  InsertCourse,

  questionLearningConversations,
  externalSearchButtons,
  ExternalSearchButton,
  InsertExternalSearchButton,
  knowledgeLearningSessions,
  knowledgeLearningMessages,
  KnowledgeLearningMessage,
  studentQuestions,
  StudentQuestion,
  InsertStudentQuestion,
  faqs,
  FAQ,
  InsertFAQ,
  faqFeedback,
  FAQFeedback,
  InsertFAQFeedback,
  InsertKnowledgeLearningMessage,
  creditTransactions,
  CreditTransaction,
  InsertCreditTransaction,
  subjectCategories,
  SubjectCategory,
  InsertSubjectCategory,
  userPoints,
  UserPoints,
  InsertUserPoints,
  pointTransactions,
  PointTransaction,
  InsertPointTransaction,
  personalQuestions,
  PersonalQuestion,
  InsertPersonalQuestion,
  questionBanks,
  QuestionBank,
  InsertQuestionBank,
  bankQuestions,
  BankQuestion,
  InsertBankQuestion,
  importTokens,
  ImportToken,
  InsertImportToken,
  essayAiAnalyses,
  EssayAiAnalysis,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;
let hasWarnedMissingCreditTransactions = false;

function toMySqlDateTime(date = new Date()) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function normalizeMySqlTimestamp(value: string | Date) {
  if (value instanceof Date) {
    return toMySqlDateTime(value);
  }

  return toMySqlDateTime(new Date(value));
}

function isMissingTableError(error: unknown, tableName: string) {
  const candidate = error as any;
  return (
    candidate?.code === "ER_NO_SUCH_TABLE" ||
    candidate?.cause?.code === "ER_NO_SUCH_TABLE" ||
    (typeof candidate?.message === "string" && candidate.message.includes(tableName)) ||
    (typeof candidate?.cause?.sqlMessage === "string" && candidate.cause.sqlMessage.includes(tableName))
  );
}

export async function canUseCreditTransactions(): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  try {
    await db
      .select({ id: creditTransactions.id })
      .from(creditTransactions)
      .limit(1);
    return true;
  } catch (error) {
    if (isMissingTableError(error, "credit_transactions")) {
      if (!hasWarnedMissingCreditTransactions) {
        console.warn("[Database] credit_transactions 缺表，點數交易功能改用降級模式");
        hasWarnedMissingCreditTransactions = true;
      }
      return false;
    }
    throw error;
  }
}


// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

// ==================== 使用者操作 ====================

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      const normalizedLastSignedIn = normalizeMySqlTimestamp(user.lastSignedIn);
      values.lastSignedIn = normalizedLastSignedIn;
      updateSet.lastSignedIn = normalizedLastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = toMySqlDateTime();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = toMySqlDateTime();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

export async function getUserById(userId: number) {
  const db = await getDb();
  if (!db) {
    return undefined;
  }
  const result = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function updateUser(userId: number, data: Partial<InsertUser>): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.update(users).set(data).where(eq(users.id, userId));
}

// ==================== 對話操作 ====================

export async function createConversation(data: InsertConversation): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.insert(conversations).values(data);
  return Number(result[0].insertId);
}

export async function getConversationById(id: number): Promise<Conversation | undefined> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  return result[0];
}

export async function getConversationsByUserId(
  userId: number,
  limit: number = 50
): Promise<Conversation[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, userId), eq(conversations.isTrialHidden, 0)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(limit);
}

export async function getLastActiveConversation(
  userId: number
): Promise<Conversation | null> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }
  // 查詢 messageCount > 0 的最新對話
  const { gt } = await import("drizzle-orm");
  const result = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, userId), gt(conversations.messageCount, 0), eq(conversations.isTrialHidden, 0)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);
  return result[0] ?? null;
}

// 取得最近一個有訊息的對話的用戶訊息數（用於判斷是否已問滿 5 個問題）
export async function getLastActiveConversationUserMsgCount(
  userId: number
): Promise<{ conversationId: number; userMsgCount: number; title: string } | null> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }
  const { gt } = await import("drizzle-orm");
  // 取得最近一個有訊息的對話
  const lastConv = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, userId), gt(conversations.messageCount, 0)))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);
  if (!lastConv[0]) return null;
  // 計算該對話中 user 角色的訊息數（排除 ABCD 作答訊息）
  const { notLike } = await import("drizzle-orm");
  const countResult = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(and(
      eq(messages.conversationId, lastConv[0].id),
      eq(messages.role, 'user'),
      notLike(messages.content, '我選 (%')
    ));
  return {
    conversationId: lastConv[0].id,
    userMsgCount: Number(countResult[0]?.count ?? 0),
    title: lastConv[0].title || '上一個對話',
  };
}

export async function updateConversation(
  id: number,
  data: Partial<InsertConversation>
): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.update(conversations).set(data).where(eq(conversations.id, id));
}

export async function deleteConversation(id: number): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 刪除相關訊息和檔案
  await db.delete(messages).where(eq(messages.conversationId, id));
  await db.delete(conversationFiles).where(eq(conversationFiles.conversationId, id));
  await db.delete(conversationTags).where(eq(conversationTags.conversationId, id));
  await db.delete(conversations).where(eq(conversations.id, id));
}

export async function searchConversations(
  userId: number,
  query: string,
  limit: number = 20
): Promise<Conversation[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.userId, userId),
        or(
          like(conversations.title, `%${query}%`),
          like(conversations.summary, `%${query}%`),
          like(conversations.subject, `%${query}%`)
        )
      )
    )
    .orderBy(desc(conversations.lastMessageAt))
    .limit(limit);
}

// ==================== 訊息操作 ====================

export async function createMessage(data: InsertMessage): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.insert(messages).values(data);

  // 更新對話的lastMessageAt和messageCount
  await db
    .update(conversations)
    .set({
      lastMessageAt: new Date(),
      messageCount: sql`${conversations.messageCount} + 1`,
    })
    .where(eq(conversations.id, data.conversationId));

  return Number(result[0].insertId);
}

export async function getMessagesByConversationId(conversationId: number): Promise<Message[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.createdAt);
}

export async function getRecentMessages(
  conversationId: number,
  limit: number = 10
): Promise<Message[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(desc(messages.createdAt))
    .limit(limit);

  return result.reverse(); // 返回正序
}

export async function getMessageCountByConversationId(conversationId: number): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .where(eq(messages.conversationId, conversationId));

  return result[0]?.count || 0;
}

// ==================== 檔案操作 ====================

export async function createConversationFile(data: InsertConversationFile): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.insert(conversationFiles).values(data);
  return Number(result[0].insertId);
}

export async function getFilesByConversationId(conversationId: number): Promise<ConversationFile[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(conversationFiles)
    .where(eq(conversationFiles.conversationId, conversationId))
    .orderBy(conversationFiles.uploadedAt);
}

export async function getFileById(id: number): Promise<ConversationFile | undefined> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.select().from(conversationFiles).where(eq(conversationFiles.id, id)).limit(1);
  return result[0];
}

// ==================== 標籤操作 ====================

export async function createTag(data: InsertTag): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.insert(tags).values(data);
  return Number(result[0].insertId);
}

export async function getAllTags(): Promise<Tag[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db.select().from(tags).orderBy(tags.name);
}

export async function addTagToConversation(conversationId: number, tagId: number): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.insert(conversationTags).values({ conversationId, tagId });
}

export async function getTagsByConversationId(conversationId: number): Promise<Tag[]> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db
    .select({
      id: tags.id,
      name: tags.name,
      category: tags.category,
      color: tags.color,
      createdAt: tags.createdAt,
    })
    .from(conversationTags)
    .innerJoin(tags, eq(conversationTags.tagId, tags.id))
    .where(eq(conversationTags.conversationId, conversationId));

  return result;
}

// ==================== 學習會話操作 ====================

export async function createStudySession(data: InsertStudySession): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const result = await db.insert(studySessions).values(data);
  return Number(result[0].insertId);
}

export async function updateStudySession(id: number, data: Partial<InsertStudySession>): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.update(studySessions).set(data).where(eq(studySessions.id, id));
}

export async function updateConversationStudyTime(conversationId: number, minutes: number): Promise<void> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .update(conversations)
    .set({
      studyMinutes: minutes,
    })
    .where(eq(conversations.id, conversationId));
}

// ==================== 用戶使用統計操作 ====================

/**
 * 獲取用戶今日使用統計
 */
export async function getTodayUsageStats(userId: number): Promise<UserUsageStats | null> {
  const db = await getDb();
  if (!db) return null;

  // 獲取今天的開始時間（00:00:00）
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const stats = await db
    .select()
    .from(userUsageStats)
    .where(
      and(
        eq(userUsageStats.userId, userId),
        eq(userUsageStats.date, today)
      )
    )
    .limit(1);

  return stats[0] || null;
}

/**
 * 更新或創建用戶今日使用統計
 */
export async function updateTodayUsageStats(
  userId: number,
  updates: {
    conversationCount?: number;
    messageCount?: number;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    filesUploaded?: number;
  }
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // 獲取今天的開始時間（00:00:00）
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // 嘗試獲取今日統計
  const existing = await getTodayUsageStats(userId);

  if (existing) {
    // 更新現有記錄（累加）
    await db
      .update(userUsageStats)
      .set({
        conversationCount: sql`${userUsageStats.conversationCount} + ${updates.conversationCount || 0}`,
        messageCount: sql`${userUsageStats.messageCount} + ${updates.messageCount || 0}`,
        inputTokens: sql`${userUsageStats.inputTokens} + ${updates.inputTokens || 0}`,
        outputTokens: sql`${userUsageStats.outputTokens} + ${updates.outputTokens || 0}`,
        totalTokens: sql`${userUsageStats.totalTokens} + ${updates.totalTokens || 0}`,
        filesUploaded: sql`${userUsageStats.filesUploaded} + ${updates.filesUploaded || 0}`,
        updatedAt: new Date(),
      })
      .where(eq(userUsageStats.id, existing.id));
  } else {
    // 創建新記錄
    await db.insert(userUsageStats).values({
      userId,
      date: today,
      conversationCount: updates.conversationCount || 0,
      messageCount: updates.messageCount || 0,
      inputTokens: updates.inputTokens || 0,
      outputTokens: updates.outputTokens || 0,
      totalTokens: updates.totalTokens || 0,
      filesUploaded: updates.filesUploaded || 0,
    });
  }
}

/**
 * 獲取用戶的歷史使用統計（最近 N 天）
 */
export async function getUsageStatsHistory(userId: number, days: number = 30): Promise<UserUsageStats[]> {
  const db = await getDb();
  if (!db) return [];

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  startDate.setHours(0, 0, 0, 0);

  const stats = await db
    .select()
    .from(userUsageStats)
    .where(
      and(
        eq(userUsageStats.userId, userId),
        sql`${userUsageStats.date} >= ${startDate}`
      )
    )
    .orderBy(desc(userUsageStats.date));

  return stats;
}

/**
 * 檢查用戶是否達到今日使用限制
 */
export async function checkDailyLimit(userId: number, subscriptionPlan: string): Promise<{
  isLimitReached: boolean;
  currentCount: number;
  limit: number;
  remaining: number;
}> {
  const stats = await getTodayUsageStats(userId);
  const currentCount = stats?.messageCount || 0;

  // 根據訂閱方案設定限制（已解除所有限制）
  let limit: number;
  switch (subscriptionPlan) {
    case "free":
      limit = 999999; // 免費用戶無限制
      break;
    case "standard":
      limit = 999999; // 標準用戶無限制
      break;
    case "premium":
      limit = 999999; // 進階用戶無限制
      break;
    default:
      limit = 999999; // 預設無限制
  }

  return {
    isLimitReached: currentCount >= limit,
    currentCount,
    limit,
    remaining: Math.max(0, limit - currentCount),
  };
}


// ==================== 考試類型操作 ====================

import {
  examCategories,
  ExamCategory,
  InsertExamCategory,
  examSubjects,
  ExamSubject,
  InsertExamSubject,
  ExamQuestion,
  InsertExamQuestion,
  userPracticeHistory,
  UserPracticeHistory,
  InsertUserPracticeHistory,
  userQuestionStats,
  UserQuestionStats,
  InsertUserQuestionStats,
  gaodianExams,
  GaodianExam,
  InsertGaodianExam,
  gaodianPdfLinksCache,
  GaodianPdfLinksCache,
  InsertGaodianPdfLinksCache,
} from "../drizzle/schema";

/**
 * 創建考試類型
 */
export async function createExamCategory(category: InsertExamCategory): Promise<ExamCategory> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(examCategories).values(category);
  const [created] = await db
    .select()
    .from(examCategories)
    .where(eq(examCategories.id, result.insertId));
  return created;
}

/**
 * 獲取所有考試類型
 */
export async function getAllExamCategories(): Promise<ExamCategory[]> {
  const db = await getDb();
  if (!db) return [];

  return await db.select().from(examCategories);
}

/**
 * 創建考試科目
 */
export async function createExamSubject(subject: InsertExamSubject): Promise<ExamSubject> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(examSubjects).values(subject);
  const [created] = await db
    .select()
    .from(examSubjects)
    .where(eq(examSubjects.id, result.insertId));
  return created;
}

/**
 * 獲取指定類型的所有科目
 */
export async function getSubjectsByCategory(categoryId: number): Promise<ExamSubject[]> {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(examSubjects)
    .where(eq(examSubjects.categoryId, categoryId));
}

/**
 * 獲取所有科目
 */
export async function getAllExamSubjects(): Promise<ExamSubject[]> {
  const db = await getDb();
  if (!db) return [];

  return await db.select().from(examSubjects);
}

/**
 * 更新考試類型
 */
export async function updateExamCategory(
  id: number,
  data: Partial<InsertExamCategory>
): Promise<ExamCategory> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(examCategories).set(data).where(eq(examCategories.id, id));
  const [updated] = await db
    .select()
    .from(examCategories)
    .where(eq(examCategories.id, id));
  return updated;
}

/**
 * 刪除考試類型
 */
export async function deleteExamCategory(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 先刪除該類型下的所有科目
  await db.delete(examSubjects).where(eq(examSubjects.categoryId, id));
  // 再刪除類型
  await db.delete(examCategories).where(eq(examCategories.id, id));
}

/**
 * 更新考試科目
 */
export async function updateExamSubject(
  id: number,
  data: Partial<InsertExamSubject>
): Promise<ExamSubject> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(examSubjects).set(data).where(eq(examSubjects.id, id));
  const [updated] = await db
    .select()
    .from(examSubjects)
    .where(eq(examSubjects.id, id));
  return updated;
}

/**
 * 刪除考試科目
 */
export async function deleteExamSubject(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 先刪除該科目下的所有題目
  await db.delete(examQuestions).where(eq(examQuestions.subjectId, id));
  // 再刪除科目
  await db.delete(examSubjects).where(eq(examSubjects.id, id));
}

/**
 * 創建考題
 */
export async function createExamQuestion(question: InsertExamQuestion): Promise<ExamQuestion> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(examQuestions).values(question);
  const [created] = await db
    .select()
    .from(examQuestions)
    .where(eq(examQuestions.id, result.insertId));
  return created;
}

/**
 * 獲取指定科目的題目列表（支援分頁和篩選）
 */
export async function getQuestionsBySubject(
  subjectId: number,
  options?: {
    year?: number;
    difficulty?: "easy" | "medium" | "hard";
    questionType?: "multiple_choice" | "essay";
    limit?: number;
    offset?: number;
  }
): Promise<ExamQuestion[]> {
  const db = await getDb();
  if (!db) return [];

  // 只返回已審核通過的題目
  const conditions = [
    eq(examQuestions.subjectId, subjectId),
    eq(examQuestions.status, "approved")
  ];

  if (options?.year) {
    conditions.push(eq(examQuestions.year, options.year));
  }
  if (options?.difficulty) {
    conditions.push(eq(examQuestions.difficulty, options.difficulty));
  }
  if (options?.questionType) {
    conditions.push(eq(examQuestions.questionType, options.questionType));
  }

  const query = db.select().from(examQuestions).where(and(...conditions));

  const limitValue = options?.limit || 100;
  const offsetValue = options?.offset || 0;

  return await query.limit(limitValue).offset(offsetValue);
}

/**
 * 獲取題目詳情（從 examQuestions 表）
 */
export async function getQuestionById(questionId: number): Promise<ExamQuestion | null> {
  const db = await getDb();
  if (!db) return null;

  const [question] = await db
    .select()
    .from(examQuestions)
    .where(eq(examQuestions.id, questionId));
  return question || null;
}

/**
 * 獲取題目詳情（從 questionBank 表）
 */
export async function getQuestionFromBank(questionId: number) {
  const db = await getDb();
  if (!db) return null;

  const [question] = await db
    .select()
    .from(questionBank)
    .where(eq(questionBank.id, questionId));
  
  if (!question) return null;
  
  // 轉換為與 ExamQuestion 相容的格式
  const options = question.options as Record<string, string> | null;
  
  return {
    id: question.id,
    questionNumber: question.questionNumber || 0,
    questionText: question.question || '',
    stemImage: question.stemImage || null,
    questionType: question.type === 'multiple_choice' ? 'single' : 'multiple',
    optionA: options?.A || null,
    optionB: options?.B || null,
    optionC: options?.C || null,
    optionD: options?.D || null,
    optionE: options?.E || null,
    optionAImage: null,
    optionBImage: null,
    optionCImage: null,
    optionDImage: null,
    optionEImage: null,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    paperId: question.paperId || null,
  };
}

/**
 * 記錄用戶答題
 */
export async function recordPractice(practice: InsertUserPracticeHistory): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(userPracticeHistory).values(practice);

  // 更新用戶答題統計
  await updateUserQuestionStats(practice.userId, practice.questionId, practice.isCorrect === "true");
}

/**
 * 更新用戶答題統計
 */
async function updateUserQuestionStats(
  userId: number,
  questionId: number,
  isCorrect: boolean
): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // 獲取題目的科目
  const question = await getQuestionById(questionId);
  if (!question) return;

  const subjectId = question.subjectId;

  // 查詢現有統計
  const [existingStats] = await db
    .select()
    .from(userQuestionStats)
    .where(
      and(eq(userQuestionStats.userId, userId), eq(userQuestionStats.subjectId, subjectId))
    );

  if (existingStats) {
    // 更新統計
    const newTotalQuestions = existingStats.totalQuestions + 1;
    const newCorrectCount = existingStats.correctCount + (isCorrect ? 1 : 0);
    const newAccuracyRate = Math.round((newCorrectCount / newTotalQuestions) * 100);

    await db
      .update(userQuestionStats)
      .set({
        totalQuestions: newTotalQuestions,
        correctCount: newCorrectCount,
        accuracyRate: newAccuracyRate,
        lastPracticeAt: new Date(),
      })
      .where(eq(userQuestionStats.id, existingStats.id));
  } else {
    // 創建新統計
    await db.insert(userQuestionStats).values({
      userId,
      subjectId,
      totalQuestions: 1,
      correctCount: isCorrect ? 1 : 0,
      accuracyRate: isCorrect ? 100 : 0,
      lastPracticeAt: new Date(),
    });
  }
}

/**
 * 獲取用戶答題統計
 */
export async function getUserQuestionStats(userId: number): Promise<UserQuestionStats[]> {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(userQuestionStats)
    .where(eq(userQuestionStats.userId, userId));
}

/**
 * 獲取用戶在指定科目的統計
 */
export async function getUserSubjectStats(
  userId: number,
  subjectId: number
): Promise<UserQuestionStats | null> {
  const db = await getDb();
  if (!db) return null;

  const [stats] = await db
    .select()
    .from(userQuestionStats)
    .where(
      and(eq(userQuestionStats.userId, userId), eq(userQuestionStats.subjectId, subjectId))
    );
  return stats || null;
}

/**
 * 獲取用戶的錯題記錄
 */
export async function getUserWrongQuestions(
  userId: number,
  limit: number = 20
): Promise<UserPracticeHistory[]> {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(userPracticeHistory)
    .where(and(eq(userPracticeHistory.userId, userId), eq(userPracticeHistory.isCorrect, "false")))
    .orderBy(desc(userPracticeHistory.createdAt))
    .limit(limit);
}

/**
 * AI 智能推薦題目
 * 基於用戶的學習歷史和答題統計，推薦適合的題目
 */
export async function getRecommendedQuestions(
  userId: number,
  limit: number = 10
): Promise<ExamQuestion[]> {
  const db = await getDb();
  if (!db) return [];

  // 1. 獲取用戶答題統計，找出弱點科目（正確率 < 70%）
  const stats = await getUserQuestionStats(userId);
  const weakSubjects = stats
    .filter((s) => s.accuracyRate < 70)
    .sort((a, b) => a.accuracyRate - b.accuracyRate)
    .slice(0, 3)
    .map((s) => s.subjectId);

  // 2. 獲取用戶已答過的題目 ID
  const practiceHistory = await db
    .select({ questionId: userPracticeHistory.questionId })
    .from(userPracticeHistory)
    .where(eq(userPracticeHistory.userId, userId));
  const answeredQuestionIds = practiceHistory.map((p) => p.questionId);

  // 3. 推薦邏輯：
  //    - 優先推薦弱點科目的題目
  //    - 排除已答過的題目
  //    - 難度適中（medium）優先
  let recommendedQuestions: ExamQuestion[] = [];

  if (weakSubjects.length > 0) {
    // 從弱點科目中推薦
    for (const subjectId of weakSubjects) {
      const conditions = [
        eq(examQuestions.subjectId, subjectId),
        eq(examQuestions.difficulty, "medium"),
      ];
      
      if (answeredQuestionIds.length > 0) {
        conditions.push(notInArray(examQuestions.id, answeredQuestionIds));
      }

      const questions = await db
        .select()
        .from(examQuestions)
        .where(and(...conditions))
        .limit(Math.ceil(limit / weakSubjects.length));

      recommendedQuestions.push(...questions);
    }
  } else {
    // 沒有弱點科目，隨機推薦未答過的題目
    if (answeredQuestionIds.length > 0) {
      recommendedQuestions = await db
        .select()
        .from(examQuestions)
        .where(notInArray(examQuestions.id, answeredQuestionIds))
        .limit(limit);
    } else {
      recommendedQuestions = await db
        .select()
        .from(examQuestions)
        .limit(limit);
    }
  }

  return recommendedQuestions.slice(0, limit);
}


// ==================== 系統設定 ====================

import { systemSettings } from "../drizzle/schema";

/**
 * 獲取系統設定
 */
export async function getSystemSetting(key: string): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;

  const [setting] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, key))
    .limit(1);

  return setting?.value || null;
}

/**
 * 設定系統設定
 */
export async function setSystemSetting(key: string, value: string, description?: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db
    .insert(systemSettings)
    .values({ key, value, description })
    .onDuplicateKeyUpdate({
      set: { value, description, updatedAt: new Date() },
    });
}

/**
 * 獲取所有系統設定
 */
export async function getAllSystemSettings(): Promise<Array<{ key: string; value: string; description: string | null }>> {
  const db = await getDb();
  if (!db) return [];

  return db.select().from(systemSettings);
}

// ==================== 問題管理（管理員） ====================

/**
 * 獲取所有學生問題列表（支援篩選和搜尋）
 */
export async function getStudentQuestions(filters: {
  userId?: number;
  subject?: string;
  keyword?: string;
  contentFlag?: string;
  limit?: number;
  offset?: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  let query = db
    .select({
      id: messages.id,
      conversationId: messages.conversationId,
      userId: conversations.userId,
      userName: users.name,
      subject: conversations.subject,
      content: messages.content,
      contentFlag: messages.contentFlag,
      flaggedBy: messages.flaggedBy,
      flaggedAt: messages.flaggedAt,
      flagNote: messages.flagNote,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .innerJoin(users, eq(conversations.userId, users.id))
    .where(eq(messages.role, "user"))
    .$dynamic();

  // 應用篩選條件
  const conditions = [eq(messages.role, "user")];
  if (filters.userId) {
    conditions.push(eq(conversations.userId, filters.userId));
  }
  if (filters.subject) {
    conditions.push(eq(conversations.subject, filters.subject));
  }
  if (filters.contentFlag) {
    conditions.push(eq(messages.contentFlag, filters.contentFlag as any));
  }
  if (filters.keyword) {
    conditions.push(like(messages.content, `%${filters.keyword}%`));
  }

  if (conditions.length > 1) {
    query = query.where(and(...conditions));
  }

  // 排序和分頁
  query = query.orderBy(desc(messages.createdAt));
  if (filters.limit) {
    query = query.limit(filters.limit);
  }
  if (filters.offset) {
    query = query.offset(filters.offset);
  }

  return query;
}

/**
 * 標記問題內容
 */
export async function flagMessage(params: {
  messageId: number;
  contentFlag: "normal" | "inappropriate" | "offtopic" | "spam";
  flaggedBy: number;
  flagNote?: string;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .update(messages)
    .set({
      contentFlag: params.contentFlag,
      flaggedBy: params.flaggedBy,
      flaggedAt: new Date(),
      flagNote: params.flagNote,
    })
    .where(eq(messages.id, params.messageId));

  return { success: true };
}

/**
 * 批量標記問題
 */
export async function batchFlagMessages(params: {
  messageIds: number[];
  contentFlag: "normal" | "inappropriate" | "offtopic" | "spam";
  flaggedBy: number;
  flagNote?: string;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 使用 IN 子句批量更新
  for (const messageId of params.messageIds) {
    await db
      .update(messages)
      .set({
        contentFlag: params.contentFlag,
        flaggedBy: params.flaggedBy,
        flaggedAt: new Date(),
        flagNote: params.flagNote,
      })
      .where(eq(messages.id, messageId));
  }

  return { success: true };
}

/**
 * 獲取問題統計
 */
export async function getQuestionStats(userId?: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  let query = db
    .select({
      userId: conversations.userId,
      userName: users.name,
      totalQuestions: sql<number>`count(${messages.id})`,
      flaggedQuestions: sql<number>`sum(case when ${messages.contentFlag} != 'normal' then 1 else 0 end)`,
      subjects: sql<string>`group_concat(distinct ${conversations.subject})`,
    })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .innerJoin(users, eq(conversations.userId, users.id))
    .where(eq(messages.role, "user"))
    .groupBy(conversations.userId, users.name)
    .$dynamic();

  if (userId) {
    query = query.where(and(eq(messages.role, "user"), eq(conversations.userId, userId)));
  }

  return query;
}

// ==================== 題組操作 ====================

/**
 * 創建題組
 */
export async function insertQuestionGroup(group: InsertQuestionGroup): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(questionGroups).values(group);
  return result[0].insertId;
}

/**
 * 根據 ID 取得題組
 */
export async function getQuestionGroupById(id: number): Promise<QuestionGroup | null> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.select().from(questionGroups).where(eq(questionGroups.id, id)).limit(1);
  return result[0] || null;
}

/**
 * 取得題組的所有小題
 */
export async function getQuestionsByGroupId(groupId: number): Promise<ExamQuestion[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(examQuestions).where(eq(examQuestions.groupId, groupId)).orderBy(asc(examQuestions.subQuestionNumber));
}

/**
 * 更新題組
 */
export async function updateQuestionGroup(id: number, data: Partial<InsertQuestionGroup>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(questionGroups).set(data).where(eq(questionGroups.id, id));
}

/**
 * 刪除題組（會級聯刪除相關的小題和圖片）
 */
export async function deleteQuestionGroup(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  // 刪除題組的圖片
  await db.delete(questionImages).where(eq(questionImages.groupId, id));
  
  // 刪除題組的小題
  await db.delete(examQuestions).where(eq(examQuestions.groupId, id));
  
  // 刪除題組
  await db.delete(questionGroups).where(eq(questionGroups.id, id));
}

// ==================== 圖片操作 ====================

/**
 * 添加圖片
 */
export async function insertQuestionImage(image: InsertQuestionImage): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  const result = await db.insert(questionImages).values(image);
  return result[0].insertId;
}

/**
 * 根據題目 ID 取得圖片
 */
export async function getImagesByQuestionId(questionId: number): Promise<QuestionImage[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(questionImages).where(eq(questionImages.questionId, questionId)).orderBy(asc(questionImages.displayOrder));
}

/**
 * 根據題組 ID 取得圖片
 */
export async function getImagesByGroupId(groupId: number): Promise<QuestionImage[]> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  return db.select().from(questionImages).where(eq(questionImages.groupId, groupId)).orderBy(asc(questionImages.displayOrder));
}

/**
 * 更新圖片
 */
export async function updateQuestionImage(id: number, data: Partial<InsertQuestionImage>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.update(questionImages).set(data).where(eq(questionImages.id, id));
}

/**
 * 刪除圖片
 */
export async function deleteQuestionImage(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  
  await db.delete(questionImages).where(eq(questionImages.id, id));
}


/**
 * 隨機抽取含圖片的題目（用於 AI 出題）
 * @param subjectId 科目 ID（可選）
 * @param count 抽取數量
 * @returns 題目列表（包含圖片資訊）
 */
export async function getRandomQuestionsWithImages(
  subjectId?: number,
  count: number = 1
): Promise<Array<ExamQuestion & { images: Array<{ imageUrl: string; displayOrder: number }> }>> {
  const db = await getDb();
  if (!db) return [];

  // 先找出所有有圖片的題目 ID
  const questionsWithImages = await db
    .select({ questionId: questionImages.questionId })
    .from(questionImages)
    .where(sql`${questionImages.questionId} IS NOT NULL`)
    .groupBy(questionImages.questionId);

  if (questionsWithImages.length === 0) {
    return [];
  }

  const questionIds = questionsWithImages.map((q) => q.questionId!);

  // 構建查詢條件
  let whereConditions = [sql`${examQuestions.id} IN (${sql.join(questionIds.map((id) => sql`${id}`), sql`, `)})`];

  if (subjectId) {
    whereConditions.push(eq(examQuestions.subjectId, subjectId));
  }

  // 隨機排序並限制數量
  const questions = await db
    .select()
    .from(examQuestions)
    .where(sql`${sql.join(whereConditions, sql` AND `)}`)
    .orderBy(sql`RAND()`)
    .limit(count);

  // 為每個題目獲取圖片
  const result = [];
  for (const question of questions) {
    const images = await db
      .select({
        imageUrl: questionImages.imageUrl,
        displayOrder: questionImages.displayOrder,
      })
      .from(questionImages)
      .where(eq(questionImages.questionId, question.id))
      .orderBy(asc(questionImages.displayOrder));

    result.push({
      ...question,
      images,
    });
  }

  return result;
}

/**
 * 隨機抽取題組（含圖片和子題目）
 * @param subjectId 科目 ID（可選）
 * @param count 抽取數量
 * @returns 題組列表（包含圖片和子題目）
 */
export async function getRandomQuestionGroupsWithImages(
  subjectId?: number,
  count: number = 1
): Promise<Array<QuestionGroup & { 
  images: Array<{ imageUrl: string; displayOrder: number }>;
  subQuestions: Array<ExamQuestion>;
}>> {
  const db = await getDb();
  if (!db) return [];

  // 構建查詢條件
  let groups;
  if (subjectId) {
    groups = await db
      .select()
      .from(questionGroups)
      .where(eq(questionGroups.subjectId, subjectId))
      .orderBy(sql`RAND()`)
      .limit(count);
  } else {
    groups = await db
      .select()
      .from(questionGroups)
      .orderBy(sql`RAND()`)
      .limit(count);
  }

  // 為每個題組獲取圖片和子題目
  const result = [];
  for (const group of groups) {
    // 獲取題組圖片
    const images = await db
      .select({
        imageUrl: questionImages.imageUrl,
        displayOrder: questionImages.displayOrder,
      })
      .from(questionImages)
      .where(eq(questionImages.groupId, group.id))
      .orderBy(asc(questionImages.displayOrder));

    // 獲取子題目
    const subQuestions = await db
      .select()
      .from(examQuestions)
      .where(eq(examQuestions.groupId, group.id))
      .orderBy(asc(examQuestions.subQuestionNumber));

    result.push({
      ...group,
      images,
      subQuestions,
    });
  }

  return result;
}

// ==================== PDF 知識庫操作 ====================

/**
 * 創建 PDF 知識庫記錄
 */
export async function createKnowledgeBasePdf(data: InsertKnowledgeBasePdf) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(knowledgeBasePdfs).values(data);
  return result;
}

/**
 * 更新 PDF 知識庫記錄
 */
export async function updateKnowledgeBasePdf(
  id: number,
  data: Partial<InsertKnowledgeBasePdf>
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(knowledgeBasePdfs)
    .set(data)
    .where(eq(knowledgeBasePdfs.id, id));
}

/**
 * 獲取所有 PDF 知識庫記錄（支援類型和分類篩選）
 */
export async function getKnowledgeBasePdfs(params?: { type?: "exam" | "knowledge", category?: string, relatedExamPdfId?: number }) {
  const db = await getDb();
  if (!db) return [];

  // 構建查詢條件
  const conditions = [];
  if (params?.type) {
    conditions.push(eq(knowledgeBasePdfs.type, params.type));
  }
  if (params?.category) {
    conditions.push(eq(knowledgeBasePdfs.category, params.category));
  }
  if (params?.relatedExamPdfId !== undefined) {
    conditions.push(eq(knowledgeBasePdfs.relatedExamPdfId, params.relatedExamPdfId));
  }

  // 執行查詢
  let pdfs;
  if (conditions.length > 0) {
    pdfs = await db
      .select()
      .from(knowledgeBasePdfs)
      .where(and(...conditions))
      .orderBy(desc(knowledgeBasePdfs.createdAt));
  } else {
    pdfs = await db
      .select()
      .from(knowledgeBasePdfs)
      .orderBy(desc(knowledgeBasePdfs.createdAt));
  }

  // 為每個 PDF 添加審核狀態統計
  const pdfsWithStats = await Promise.all(pdfs.map(async (pdf) => {
    // 根據 PDF 分類決定查詢哪個表
    let statusStats;
    if (pdf.category === 'exam') {
      // JSON 導入的題目，查詢 examQuestions 表
      statusStats = await db
        .select({
          status: examQuestions.status,
          count: sql<number>`count(*)`
        })
        .from(examQuestions)
        .where(eq(examQuestions.pdfId, pdf.id))
        .groupBy(examQuestions.status);
    } else {
      // PDF 拆解的題目，查詢 questionBank 表
      statusStats = await db
        .select({
          status: questionBank.status,
          count: sql<number>`count(*)`
        })
        .from(questionBank)
        .where(eq(questionBank.pdfId, pdf.id))
        .groupBy(questionBank.status);
    }

    // 轉換為物件格式
    const reviewStats = {
      pending: 0,
      approved: 0,
      rejected: 0
    };
    statusStats.forEach(stat => {
      reviewStats[stat.status as keyof typeof reviewStats] = Number(stat.count);
    });

    return {
      ...pdf,
      reviewStats,
      extractedContentLength: pdf.extractedContent ? pdf.extractedContent.length : 0,
      extractedContent: undefined, // 不回傳內容以減少傳輸量
    };
  }));

  return pdfsWithStats;
}

/**
 * 根據 ID 獲取 PDF 知識庫記錄
 */
export async function getKnowledgeBasePdfById(id: number) {
  const db = await getDb();
  if (!db) return null;

  const [result] = await db
    .select()
    .from(knowledgeBasePdfs)
    .where(eq(knowledgeBasePdfs.id, id))
    .limit(1);

  return result || null;
}

/**
 * 刪除 PDF 知識庫記錄
 */
export async function deleteKnowledgeBasePdf(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(knowledgeBasePdfs).where(eq(knowledgeBasePdfs.id, id));
}

/**
 * 搜尋 PDF 知識庫（根據標題或內容）
 */
export async function searchKnowledgeBasePdfs(keyword: string) {
  const db = await getDb();
  if (!db) return [];

  const results = await db
    .select()
    .from(knowledgeBasePdfs)
    .where(
      or(
        sql`${knowledgeBasePdfs.title} LIKE ${`%${keyword}%`}`,
        sql`${knowledgeBasePdfs.extractedContent} LIKE ${`%${keyword}%`}`
      )
    )
    .orderBy(desc(knowledgeBasePdfs.createdAt));

  // 為每個結果生成段落摘錄
  return results.map(pdf => {
    const snippets: string[] = [];
    
    if (pdf.extractedContent) {
      // 將內容分割成句子
      const sentences = pdf.extractedContent.split(/[\n.!?。！？]+/).filter(s => s.trim());
      
      // 找到包含關鍵字的句子，最多 3 個
      for (const sentence of sentences) {
        if (sentence.toLowerCase().includes(keyword.toLowerCase())) {
          // 截取關鍵字前後各 50 個字元
          const index = sentence.toLowerCase().indexOf(keyword.toLowerCase());
          const start = Math.max(0, index - 50);
          const end = Math.min(sentence.length, index + keyword.length + 50);
          let snippet = sentence.substring(start, end);
          
          if (start > 0) snippet = '...' + snippet;
          if (end < sentence.length) snippet = snippet + '...';
          
          snippets.push(snippet);
          
          if (snippets.length >= 3) break;
        }
      }
    }
    
    return {
      ...pdf,
      snippets,
    };
  });
}

// ==================== PDF 分頁內容操作 ====================

/**
 * 創建 PDF 分頁記錄
 */
export async function createKnowledgeBasePage(data: InsertKnowledgeBasePage) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(knowledgeBasePages).values(data);
  return result.insertId;
}

/**
 * 批次創建 PDF 分頁記錄
 */
export async function createKnowledgeBasePages(pages: InsertKnowledgeBasePage[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  if (pages.length === 0) return [];

  await db.insert(knowledgeBasePages).values(pages);
  return pages;
}

/**
 * 獲取指定 PDF 的所有分頁
 */
export async function getKnowledgeBasePagesByPdfId(pdfId: number) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(knowledgeBasePages)
    .where(eq(knowledgeBasePages.pdfId, pdfId))
    .orderBy(knowledgeBasePages.pageNumber);
}

/**
 * 獲取指定 PDF 的特定頁
 */
export async function getKnowledgeBasePage(pdfId: number, pageNumber: number) {
  const db = await getDb();
  if (!db) return null;

  const [result] = await db
    .select()
    .from(knowledgeBasePages)
    .where(
      and(
        eq(knowledgeBasePages.pdfId, pdfId),
        eq(knowledgeBasePages.pageNumber, pageNumber)
      )
    )
    .limit(1);

  return result || null;
}

/**
 * 更新分頁內容
 */
export async function updateKnowledgeBasePage(
  id: number,
  data: Partial<typeof knowledgeBasePages.$inferInsert>
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(knowledgeBasePages)
    .set(data)
    .where(eq(knowledgeBasePages.id, id));
}

/**
 * 刪除指定 PDF 的所有分頁
 */
export async function deleteKnowledgeBasePagesByPdfId(pdfId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(knowledgeBasePages).where(eq(knowledgeBasePages.pdfId, pdfId));
}

/**
 * 獲取所有 PDF 分頁（用於 TF-IDF 搜索）
 */
export async function getAllKnowledgeBasePages() {
  const db = await getDb();
  if (!db) return [];

  const pages = await db
    .select({
      id: knowledgeBasePages.id,
      pdfId: knowledgeBasePages.pdfId,
      pageNumber: knowledgeBasePages.pageNumber,
      pageContent: knowledgeBasePages.pageContent,
      characterCount: knowledgeBasePages.characterCount,
      pdfTitle: knowledgeBasePdfs.title,
      pdfCategory: knowledgeBasePdfs.category,
      pdfSubject: knowledgeBasePdfs.subject,
    })
    .from(knowledgeBasePages)
    .innerJoin(knowledgeBasePdfs, eq(knowledgeBasePages.pdfId, knowledgeBasePdfs.id))
    .where(eq(knowledgeBasePdfs.status, "completed"));

  return pages;
}

/**
 * 搜尋 PDF 分頁內容（根據關鍵字）
 * 返回匹配的分頁，包含 PDF 資訊和頁碼
 */
export async function searchKnowledgeBasePages(keyword: string, limit: number = 5) {
  const db = await getDb();
  if (!db) return [];

  // 搜尋包含關鍵字的分頁
  const pages = await db
    .select({
      pageId: knowledgeBasePages.id,
      pdfId: knowledgeBasePages.pdfId,
      pageNumber: knowledgeBasePages.pageNumber,
      pageContent: knowledgeBasePages.pageContent,
      characterCount: knowledgeBasePages.characterCount,
      pdfTitle: knowledgeBasePdfs.title,
      pdfCategory: knowledgeBasePdfs.category,
      pdfSubject: knowledgeBasePdfs.subject,
    })
    .from(knowledgeBasePages)
    .innerJoin(knowledgeBasePdfs, eq(knowledgeBasePages.pdfId, knowledgeBasePdfs.id))
    .where(
      and(
        sql`${knowledgeBasePages.pageContent} LIKE ${`%${keyword}%`}`,
        eq(knowledgeBasePdfs.status, "completed")
      )
    )
    .orderBy(desc(knowledgeBasePdfs.createdAt))
    .limit(limit);

  // 為每個分頁生成摘錄
  return pages.map(page => {
    let snippet = "";
    
    if (page.pageContent) {
      // 找到關鍵字在內容中的位置
      const lowerContent = page.pageContent.toLowerCase();
      const lowerKeyword = keyword.toLowerCase();
      const index = lowerContent.indexOf(lowerKeyword);
      
      if (index !== -1) {
        // 截取關鍵字前後各 100 個字元
        const start = Math.max(0, index - 100);
        const end = Math.min(page.pageContent.length, index + keyword.length + 100);
        snippet = page.pageContent.substring(start, end);
        
        if (start > 0) snippet = '...' + snippet;
        if (end < page.pageContent.length) snippet = snippet + '...';
      } else {
        // 如果找不到（可能是大小寫問題），取前 200 字
        snippet = page.pageContent.substring(0, 200) + '...';
      }
    }
    
    return {
      ...page,
      snippet,
    };
  });
}

// ==================== PDF 類科管理操作 ====================

/**
 * 創建 PDF 類科
 */
export async function createPdfCategory(data: InsertPdfCategory): Promise<PdfCategory> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(pdfCategories).values(data);
  const [created] = await db
    .select()
    .from(pdfCategories)
    .where(eq(pdfCategories.id, result.insertId))
    .limit(1);

  if (!created) throw new Error("Failed to create PDF category");
  return created;
}

/**
 * 獲取所有 PDF 類科（包含已停用的）
 */
export async function getAllPdfCategories(): Promise<PdfCategory[]> {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(pdfCategories)
    .orderBy(asc(pdfCategories.displayOrder), asc(pdfCategories.id));
}

/**
 * 獲取所有啟用的 PDF 類科
 */
export async function getActivePdfCategories(): Promise<PdfCategory[]> {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(pdfCategories)
    .where(eq(pdfCategories.isActive, "true"))
    .orderBy(asc(pdfCategories.displayOrder), asc(pdfCategories.id));
}

/**
 * 根據 ID 獲取 PDF 類科
 */
export async function getPdfCategoryById(id: number): Promise<PdfCategory | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  const [result] = await db
    .select()
    .from(pdfCategories)
    .where(eq(pdfCategories.id, id))
    .limit(1);

  return result;
}

/**
 * 根據名稱獲取 PDF 類科
 */
export async function getPdfCategoryByName(name: string): Promise<PdfCategory | undefined> {
  const db = await getDb();
  if (!db) return undefined;

  const [result] = await db
    .select()
    .from(pdfCategories)
    .where(eq(pdfCategories.name, name))
    .limit(1);

  return result;
}

/**
 * 更新 PDF 類科
 */
export async function updatePdfCategory(id: number, data: Partial<InsertPdfCategory>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(pdfCategories)
    .set(data)
    .where(eq(pdfCategories.id, id));
}

/**
 * 刪除 PDF 類科
 */
export async function deletePdfCategory(id: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(pdfCategories).where(eq(pdfCategories.id, id));
}

/**
 * 初始化預設的 PDF 類科
 */
export async function initializeDefaultPdfCategories(): Promise<void> {
  const db = await getDb();
  if (!db) return;

  // 檢查是否已經有類科
  const existing = await getAllPdfCategories();
  if (existing.length > 0) return;

  // 創建預設類科
  const defaultCategories: InsertPdfCategory[] = [
    {
      name: "law",
      displayName: "法律",
      description: "法律相關教材",
      color: "#3b82f6",
      displayOrder: 1,
      isActive: "true",
    },
    {
      name: "accounting",
      displayName: "會計",
      description: "會計相關教材",
      color: "#10b981",
      displayOrder: 2,
      isActive: "true",
    },
    {
      name: "math",
      displayName: "數理",
      description: "數學和理科相關教材",
      color: "#f59e0b",
      displayOrder: 3,
      isActive: "true",
    },
    {
      name: "medical",
      displayName: "醫護",
      description: "醫學和護理相關教材",
      color: "#ef4444",
      displayOrder: 4,
      isActive: "true",
    },
    {
      name: "other",
      displayName: "其他",
      description: "其他類型教材",
      color: "#6b7280",
      displayOrder: 5,
      isActive: "true",
    },
  ];

  for (const category of defaultCategories) {
    await db.insert(pdfCategories).values(category);
  }

  console.log("[Database] Initialized default PDF categories");
}


// ==================== 題目庫操作 ====================

/**
 * 儲存題目到題目庫
 */
export async function saveQuestionToBank(data: InsertQuestionBank) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionBank).values(data);
  return result.insertId;
}

/**
 * 獲取題目列表（支援篩選）
 */
export async function listQuestionsFromBank(filters?: {
  category?: string;
  difficulty?: "easy" | "medium" | "hard";
  type?: "multiple_choice" | "short_answer" | "essay";
  pdfId?: number;
  createdBy?: number;
  status?: "pending" | "approved" | "rejected";
}) {
  const db = await getDb();
  if (!db) return [];

  // 如果有 pdfId，先查詢 PDF 的分類
  if (filters?.pdfId) {
    const pdf = await getKnowledgeBasePdfById(filters.pdfId);
    if (pdf && pdf.category === 'exam') {
      // JSON 導入的題目，查詢 examQuestions 表
      let query = db.select().from(examQuestions);
      const conditions = [];
      conditions.push(eq(examQuestions.pdfId, filters.pdfId));
      if (filters?.status) {
        conditions.push(eq(examQuestions.status, filters.status));
      }
      if (conditions.length > 0) {
        query = query.where(and(...conditions)) as any;
      }
      const results = await query;
      // examQuestions 表的題目已經按順序排列，轉換欄位名稱以保持一致性
      return results.map(q => ({
        ...q,
        question: q.questionText, // 將 questionText 轉換為 question
        options: {
          A: q.optionA,
          B: q.optionB,
          C: q.optionC,
          D: q.optionD,
        }, // 將獨立欄位轉換為 options JSON
        type: q.questionType, // 保持 type 欄位
        questionNumberInPdf: q.questionNumberInPdf || q.id.toString(), // 優先使用 questionNumberInPdf，否則使用 id
      }));
    }
  }

  // PDF 拆解的題目，查詢 questionBank 表
  let query = db.select().from(questionBank);

  // 應用篩選條件
  const conditions = [];
  if (filters?.category) {
    conditions.push(eq(questionBank.category, filters.category));
  }
  if (filters?.difficulty) {
    conditions.push(eq(questionBank.difficulty, filters.difficulty));
  }
  if (filters?.type) {
    conditions.push(eq(questionBank.type, filters.type));
  }
  if (filters?.pdfId) {
    conditions.push(eq(questionBank.pdfId, filters.pdfId));
  }
  if (filters?.createdBy) {
    conditions.push(eq(questionBank.createdBy, filters.createdBy));
  }
  if (filters?.status) {
    conditions.push(eq(questionBank.status, filters.status));
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  // 先查詢所有題目，然後在 JavaScript 中排序
  const results = await query;
  
  // 將字串題號轉換為數字進行排序
  return results.sort((a, b) => {
    // 嘗試將 questionNumberInPdf 轉換為數字
    const numA = a.questionNumberInPdf ? parseInt(a.questionNumberInPdf, 10) : 999999;
    const numB = b.questionNumberInPdf ? parseInt(b.questionNumberInPdf, 10) : 999999;
    
    // 如果題號相同或都無效，則按頁碼排序
    if (numA === numB) {
      const pageA = a.pdfPageNumber || 999999;
      const pageB = b.pdfPageNumber || 999999;
      
      // 如果頁碼也相同，則按創建時間排序
      if (pageA === pageB) {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      
      return pageA - pageB;
    }
    
    return numA - numB;
  });
}

/**
 * 根據題目內容查找是否已存在
 */
export async function findQuestionByContent(content: string) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(questionBank)
    .where(eq(questionBank.question, content))
    .limit(1);

  return results[0] || null;
}

/**
 * 根據題目內容查找 examQuestions 表中是否已存在
 */
export async function findExamQuestionByContent(content: string, pdfId?: number) {
  const db = await getDb();
  if (!db) return null;

  // 使用 and() 組合多個條件，而不是覆蓋
  const conditions = [eq(examQuestions.questionText, content)];
  if (pdfId) {
    conditions.push(eq(examQuestions.pdfId, pdfId));
  }
  
  const results = await db
    .select()
    .from(examQuestions)
    .where(and(...conditions))
    .limit(1);
  
  return results[0] || null;
}

/**
 * 根據 ID 獲取題目庫題目詳情
 */
export async function getQuestionBankById(id: number) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(questionBank)
    .where(eq(questionBank.id, id))
    .limit(1);

  return results[0] || null;
}

/**
 * 更新題目庫題目
 */
export async function updateQuestionBank(id: number, data: Partial<InsertQuestionBank>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(questionBank)
    .set(data)
    .where(eq(questionBank.id, id));

  return true;
}

/**
 * 更新 examQuestions 表中的題目
 */
export async function updateExamQuestion(id: number, data: Partial<InsertExamQuestion>) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(examQuestions)
    .set(data)
    .where(eq(examQuestions.id, id));

  return true;
}

/**
 * 刪除題目庫題目
 */
export async function deleteQuestionBank(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .delete(questionBank)
    .where(eq(questionBank.id, id));

  return true;
}

/**
 * 刪除 examQuestions 表中的題目
 */
export async function deleteExamQuestion(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .delete(examQuestions)
    .where(eq(examQuestions.id, id));

  return true;
}

/**
 * 搜索題目（根據題目內容或標籤）
 * 只檢索「已通過」的題目，確保題庫質量
 */
export async function searchQuestionsInBank(keyword: string) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.status, "approved"),
        or(
          sql`${questionBank.question} LIKE ${`%${keyword}%`}`,
          sql`${questionBank.correctAnswer} LIKE ${`%${keyword}%`}`,
          sql`${questionBank.explanation} LIKE ${`%${keyword}%`}`
        )
      )
    )
    .orderBy(desc(questionBank.createdAt));
}

/**
 * 批量儲存題目
 */
export async function batchSaveQuestions(questions: InsertQuestionBank[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  if (questions.length === 0) return [];

  const result = await db.insert(questionBank).values(questions);
  return result;
}


// ==================== 題目練習操作 ====================

/**
 * 獲取可用考科列表（含題目數量）
 */
export async function getAvailableCategories() {
  const db = await getDb();
  if (!db) return [];

  // 查詢所有已審核通過的題目，按類別分組並計數
  const results = await db
    .select({
      category: questionBank.category,
      count: sql<number>`count(*)`
    })
    .from(questionBank)
    .where(eq(questionBank.status, "approved"))
    .groupBy(questionBank.category)
    .orderBy(sql`count(*) DESC`);

  return results.map(r => ({
    category: r.category || "未分類",
    count: Number(r.count)
  }));
}

/**
 * 隨機抽取題目
 */
export async function getRandomQuestions(filters: {
  category?: string;
  difficulty?: "easy" | "medium" | "hard";
  type?: "multiple_choice" | "short_answer" | "essay";
  count: number;
}) {
  const db = await getDb();
  if (!db) return [];

  let query = db.select().from(questionBank);

  // 應用篩選條件（只返回已審核通過的題目）
  const conditions = [eq(questionBank.status, "approved")];
  if (filters.category) {
    conditions.push(eq(questionBank.category, filters.category));
  }
  if (filters.difficulty) {
    conditions.push(eq(questionBank.difficulty, filters.difficulty));
  }
  if (filters.type) {
    conditions.push(eq(questionBank.type, filters.type));
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  // 隨機排序並限制數量，同時 JOIN knowledge_base_pdfs 取得 pdf_title
  const results = await db
    .select({
      id: questionBank.id,
      question: questionBank.question,
      type: questionBank.type,
      options: questionBank.options,
      correctAnswer: questionBank.correctAnswer,
      explanation: questionBank.explanation,
      category: questionBank.category,
      difficulty: questionBank.difficulty,
      examYear: questionBank.examYear,
      examSchool: questionBank.examSchool,
      examDepartment: questionBank.examDepartment,
      pdfId: questionBank.pdfId,
      pdfTitle: knowledgeBasePdfs.title,
      hasImages: questionBank.hasImages,
      groupStem: questionBank.groupStem,
    })
    .from(questionBank)
    .leftJoin(knowledgeBasePdfs, eq(questionBank.pdfId, knowledgeBasePdfs.id))
    .where(and(...conditions))
    .orderBy(sql`RAND()`)
    .limit(filters.count);
  return results;
}

/**
 * 記錄作答
 */
export async function recordQuestionAttempt(data: InsertQuestionAttempt) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionAttempts).values(data);
  return result.insertId;
}

/**
 * 獲取用戶的作答記錄（題目庫）
 */
export async function getQuestionBankAttempts(userId: number, limit: number = 50) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(questionAttempts)
    .where(eq(questionAttempts.userId, userId))
    .orderBy(desc(questionAttempts.createdAt))
    .limit(limit);
}

/**
 * 獲取用戶的錯題記錄（題目庫）
 */
export async function getQuestionBankWrongQuestions(userId: number, limit: number = 20) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(questionAttempts)
    .where(and(
      eq(questionAttempts.userId, userId),
      eq(questionAttempts.isCorrect, 0)
    ))
    .orderBy(desc(questionAttempts.createdAt))
    .limit(limit);
}

/**
 * 獲取單一題目的統計資訊（正確率、作答次數等）
 */
export async function getSingleQuestionStats(questionId: number) {
  const db = await getDb();
  if (!db) return null;

  const attempts = await db
    .select()
    .from(questionAttempts)
    .where(eq(questionAttempts.questionId, questionId));

  const totalAttempts = attempts.length;
  const correctAttempts = attempts.filter(a => a.isCorrect === 1).length;
  const correctRate = totalAttempts > 0 ? (correctAttempts / totalAttempts) * 100 : 0;

  return {
    totalAttempts,
    correctAttempts,
    correctRate,
  };
}

/**
 * 智能推薦題目（根據錯題記錄和難度）
 */
export async function getSmartRecommendedQuestions(userId: number, count: number = 5) {
  const db = await getDb();
  if (!db) return [];

  // 獲取用戶的錯題類科和類型
  const wrongAttempts = await getQuestionBankWrongQuestions(userId, 50);
  
  if (wrongAttempts.length === 0) {
    // 如果沒有錯題記錄，隨機推薦中等難度的題目
    return await getRandomQuestions({
      difficulty: "medium",
      count,
    });
  }

  // 統計錯題的類科和類型
  const questionIds = wrongAttempts.map(a => a.questionId);
  const wrongQuestions = await db
    .select()
    .from(questionBank)
    .where(sql`${questionBank.id} IN (${sql.join(questionIds, sql`, `)})`);

  // 找出最常錯的類科
  const categoryCount: Record<string, number> = {};
  wrongQuestions.forEach(q => {
    if (q.category) {
      categoryCount[q.category] = (categoryCount[q.category] || 0) + 1;
    }
  });

  const mostWrongCategory = Object.keys(categoryCount).reduce((a, b) => 
    categoryCount[a] > categoryCount[b] ? a : b
  , "");

  // 推薦相同類科但難度較低的題目
  return await db
    .select()
    .from(questionBank)
    .where(and(
      eq(questionBank.category, mostWrongCategory),
      or(
        eq(questionBank.difficulty, "easy"),
        eq(questionBank.difficulty, "medium")
      )
    ))
    .orderBy(sql`RAND()`)
    .limit(count);
}


// ==================== 考題圖片操作 ====================

/**
 * 為考題添加圖片
 */
export async function addQuestionBankImage(data: InsertQuestionImage) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionImages).values(data);
  return result.insertId;
}

/**
 * 獲取考題的所有圖片
 */
export async function getQuestionBankImages(questionBankId: number) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(questionImages)
    .where(eq(questionImages.questionBankId, questionBankId))
    .orderBy(questionImages.displayOrder);
}

/**
 * 刪除考題圖片
 */
export async function deleteQuestionBankImage(imageId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .delete(questionImages)
    .where(eq(questionImages.id, imageId));

  return true;
}

/**
 * 更新圖片旋轉角度
 */
export async function updateQuestionImageRotation(imageId: number, rotation: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(questionImages)
    .set({ rotation })
    .where(eq(questionImages.id, imageId));

  return true;
}

// ==================== 考題引用操作 ====================

/**
 * 記錄 AI 引用考題
 */
export async function createQuestionReference(data: InsertQuestionReference) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionReferences).values(data);
  return result.insertId;
}

/**
 * 獲取對話中引用的考題
 */
export async function getQuestionReferencesByConversation(conversationId: number) {
  const db = await getDb();
  if (!db) return [];

  return await db
    .select()
    .from(questionReferences)
    .where(eq(questionReferences.conversationId, conversationId))
    .orderBy(desc(questionReferences.createdAt));
}

/**
 * 更新考題引用狀態（從 suggested 改為 answered）
 */
export async function updateQuestionReferenceStatus(
  referenceId: number,
  referenceType: "suggested" | "answered"
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(questionReferences)
    .set({ referenceType })
    .where(eq(questionReferences.id, referenceId));

  return true;
}

// ==================== 問題意見回饋操作 ====================

/**
 * 創建回饋
 */
export async function createFeedback(data: InsertFeedback) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(feedback).values(data);
  return result.insertId;
}

/**
 * 獲取所有回饋（支援篩選）
 */
export async function listFeedback(filters?: {
  status?: "pending" | "in_progress" | "completed" | "ignored";
  type?: "bug" | "feature_request" | "ui_ux" | "other";
  userId?: number;
}) {
  const db = await getDb();
  if (!db) return [];

  let query = db.select().from(feedback);

  if (filters?.status) {
    query = query.where(eq(feedback.status, filters.status)) as any;
  }
  if (filters?.type) {
    query = query.where(eq(feedback.type, filters.type)) as any;
  }
  if (filters?.userId) {
    query = query.where(eq(feedback.userId, filters.userId)) as any;
  }

  return await query.orderBy(desc(feedback.createdAt));
}

/**
 * 獲取單個回饋
 */
export async function getFeedbackById(id: number) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(feedback)
    .where(eq(feedback.id, id))
    .limit(1);

  return results[0] || null;
}

/**
 * 更新回饋狀態
 */
export async function updateFeedbackStatus(
  id: number,
  status: "pending" | "in_progress" | "completed" | "ignored"
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(feedback)
    .set({ status })
    .where(eq(feedback.id, id));

  return true;
}

/**
 * 更新回饋（包含管理員回覆）
 */
export async function updateFeedback(
  id: number,
  data: {
    status?: "pending" | "in_progress" | "completed" | "ignored";
    adminReply?: string;
    repliedBy?: number;
    repliedAt?: Date;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(feedback)
    .set(data)
    .where(eq(feedback.id, id));

  return true;
}

/**
 * 刪除回饋
 */
export async function deleteFeedback(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.delete(feedback).where(eq(feedback.id, id));

  return true;
}

/**
 * 批次刪除回饋
 */
export async function batchDeleteFeedback(ids: number[]) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  for (const id of ids) {
    await db.delete(feedback).where(eq(feedback.id, id));
  }

  return true;
}

/**
 * 獲取回饋統計
 */
export async function getFeedbackStats() {
  const db = await getDb();
  if (!db) return { total: 0, pending: 0, inProgress: 0, completed: 0, ignored: 0 };

  const all = await db.select().from(feedback);

  return {
    total: all.length,
    pending: all.filter((f) => f.status === "pending").length,
    inProgress: all.filter((f) => f.status === "in_progress").length,
    completed: all.filter((f) => f.status === "completed").length,
    ignored: all.filter((f) => f.status === "ignored").length,
  };
}

// ==================== 公告欄系統 ====================

/**
 * 創建公告
 */
export async function createAnnouncement(params: {
  type: "edm" | "exam_info" | "reminder" | "recommendation";
  title: string;
  content: string;
  targetAudience: "all" | "specific";
  targetUserIds: number[] | null;
  source: "manual" | "ai" | "crawler";
  expiresAt: number | null;
  createdBy: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db
    .insert(announcements)
    .values({
      type: params.type,
      title: params.title,
      content: params.content,
      targetAudience: params.targetAudience,
      targetUserIds: params.targetUserIds,
      source: params.source,
      expiresAt: params.expiresAt ? new Date(params.expiresAt) : null,
      createdBy: params.createdBy,
    });

  // 獲取創建的公告 ID
  const announcementId = result.insertId;

  // 查詢創建的公告
  const [announcement] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);

  return announcement;
}

/**
 * 獲取公告列表（學員端）
 */
export async function getAnnouncementsForUser(params: {
  userId: number;
  type?: "edm" | "exam_info" | "reminder" | "recommendation";
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 構建查詢條件
  const conditions = [];

  // 過濾公告類型
  if (params.type) {
    conditions.push(eq(announcements.type, params.type));
  }

  // 過濾目標受眾（簡化處理，只檢查 targetAudience = 'all'）
  conditions.push(eq(announcements.targetAudience, "all"));

  // 過濾過期公告（簡化處理，使用 SQL 直接比較）
  const now = Date.now();
  conditions.push(
    or(
      isNull(announcements.expiresAt),
      sql`${announcements.expiresAt} > ${now}`
    )
  );

  // 查詢公告
  const announcementList = await db
    .select()
    .from(announcements)
    .where(and(...conditions))
    .orderBy(desc(announcements.createdAt))
    .limit(params.limit)
    .offset(params.offset);

  // 查詢已讀狀態
  const announcementIds = announcementList.map((a) => a.id);
  if (announcementIds.length === 0) {
    return [];
  }

  const readRecords = await db
    .select()
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.userId, params.userId),
        inArray(announcementReads.announcementId, announcementIds)
      )
    );

  const readSet = new Set(readRecords.map((r) => r.announcementId));

  // 組合結果
  return announcementList.map((announcement) => ({
    ...announcement,
    isRead: readSet.has(announcement.id),
  }));
}

/**
 * 獲取公告詳情
 */
export async function getAnnouncementById(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [announcement] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, id))
    .limit(1);

  return announcement || null;
}

/**
 * 檢查公告是否已讀
 */
export async function isAnnouncementRead(params: {
  announcementId: number;
  userId: number;
}): Promise<boolean> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [record] = await db
    .select()
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.announcementId, params.announcementId),
        eq(announcementReads.userId, params.userId)
      )
    )
    .limit(1);

  return !!record;
}

/**
 * 標記公告為已讀
 */
export async function markAnnouncementAsRead(params: {
  announcementId: number;
  userId: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 檢查是否已經標記為已讀
  const existing = await db
    .select()
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.announcementId, params.announcementId),
        eq(announcementReads.userId, params.userId)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    return; // 已經標記為已讀
  }

  // 插入已讀記錄
  await db.insert(announcementReads).values({
    announcementId: params.announcementId,
    userId: params.userId,
    readAt: new Date(),
  });
}

/**
 * 獲取未讀公告數量
 */
export async function getUnreadAnnouncementCount(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取所有目標受眾包含當前用戶的公告（簡化處理）
  const allAnnouncements = await db
    .select({ id: announcements.id })
    .from(announcements)
    .where(eq(announcements.targetAudience, "all"));

  const announcementIds = allAnnouncements.map((a) => a.id);

  if (announcementIds.length === 0) {
    return 0;
  }

  // 獲取已讀記錄
  const readRecords = await db
    .select()
    .from(announcementReads)
    .where(
      and(
        eq(announcementReads.userId, userId),
        inArray(announcementReads.announcementId, announcementIds)
      )
    );

  return announcementIds.length - readRecords.length;
}

/**
 * 更新公告
 */
export async function updateAnnouncement(
  id: number,
  updates: {
    type?: "edm" | "exam_info" | "reminder" | "recommendation";
    title?: string;
    content?: string;
    targetAudience?: "all" | "specific";
    targetUserIds?: number[] | null;
    expiresAt?: number | null;
  }
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 準備更新數據，只更新提供的欄位
  const updateData: any = {};
  
  if (updates.type !== undefined) updateData.type = updates.type;
  if (updates.title !== undefined) updateData.title = updates.title;
  if (updates.content !== undefined) updateData.content = updates.content;
  if (updates.targetAudience !== undefined) updateData.targetAudience = updates.targetAudience;
  if (updates.targetUserIds !== undefined) updateData.targetUserIds = updates.targetUserIds;
  if (updates.expiresAt !== undefined) {
    updateData.expiresAt = updates.expiresAt ? new Date(updates.expiresAt) : null;
  }

  // 更新公告
  await db
    .update(announcements)
    .set(updateData)
    .where(eq(announcements.id, id));

  // 返回更新後的公告
  const updatedAnnouncement = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, id))
    .limit(1);

  return updatedAnnouncement[0];
}

/**
 * 刪除公告
 */
export async function deleteAnnouncement(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 刪除公告
  await db.delete(announcements).where(eq(announcements.id, id));

  // 刪除相關的已讀記錄
  await db
    .delete(announcementReads)
    .where(eq(announcementReads.announcementId, id));
}

/**
 * 獲取所有公告（管理員專用）
 */
export async function getAllAnnouncements(params: {
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(announcements)
    .orderBy(desc(announcements.createdAt))
    .limit(params.limit)
    .offset(params.offset);
}

// ==================== 外部資源爬蟲系統 ====================

/**
 * 保存爬取的外部資源
 */
export async function saveExternalResource(resource: {
  source: "ibrain" | "gaodian" | "yuanzhao" | "betamedia";
  type: "course" | "book" | "article" | "event";
  title: string;
  description: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  tags: string[] | null;
  targetExamTypes: string[] | null;
  targetExamTargets: string[] | null;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 檢查是否已存在相同的資源（根據 link）
  const existing = await db
    .select()
    .from(externalResources)
    .where(eq(externalResources.link, resource.link))
    .limit(1);

  if (existing.length > 0) {
    // 更新現有資源
    await db
      .update(externalResources)
      .set({
        title: resource.title,
        description: resource.description,
        imageUrl: resource.imageUrl,
        category: resource.category,
        tags: resource.tags,
        targetExamTypes: resource.targetExamTypes,
        targetExamTargets: resource.targetExamTargets,
        crawledAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(externalResources.id, existing[0].id));

    return existing[0];
  }

  // 插入新資源
  const [result] = await db.insert(externalResources).values({
    source: resource.source,
    type: resource.type,
    title: resource.title,
    description: resource.description,
    link: resource.link,
    imageUrl: resource.imageUrl,
    category: resource.category,
    tags: resource.tags,
    targetExamTypes: resource.targetExamTypes,
    targetExamTargets: resource.targetExamTargets,
    crawledAt: new Date(),
  });

  const [newResource] = await db
    .select()
    .from(externalResources)
    .where(eq(externalResources.id, result.insertId))
    .limit(1);

  return newResource;
}

/**
 * 批量保存爬取的外部資源
 */
export async function saveExternalResources(resources: Array<{
  source: "ibrain" | "gaodian" | "yuanzhao" | "betamedia";
  type: "course" | "book" | "article" | "event";
  title: string;
  description: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  tags: string[] | null;
  targetExamTypes: string[] | null;
  targetExamTargets: string[] | null;
}>) {
  const savedResources = [];

  for (const resource of resources) {
    try {
      const saved = await saveExternalResource(resource);
      savedResources.push(saved);
    } catch (error: any) {
      console.error(`Failed to save resource: ${resource.title}`, error.message);
    }
  }

  return savedResources;
}

/**
 * 獲取外部資源列表
 */
export async function getExternalResources(params: {
  source?: "ibrain" | "gaodian" | "yuanzhao" | "betamedia";
  type?: "course" | "book" | "article" | "event";
  category?: string;
  limit: number;
  offset: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const conditions = [];

  if (params.source) {
    conditions.push(eq(externalResources.source, params.source));
  }

  if (params.type) {
    conditions.push(eq(externalResources.type, params.type));
  }

  if (params.category) {
    conditions.push(eq(externalResources.category, params.category));
  }

  let query = db.select().from(externalResources);

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  return query
    .orderBy(desc(externalResources.crawledAt))
    .limit(params.limit)
    .offset(params.offset);
}

/**
 * 獲取外部資源詳情
 */
export async function getExternalResourceById(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [resource] = await db
    .select()
    .from(externalResources)
    .where(eq(externalResources.id, id))
    .limit(1);

  return resource || null;
}

/**
 * 刪除外部資源
 */
export async function deleteExternalResource(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.delete(externalResources).where(eq(externalResources.id, id));
}

/**
 * 獲取外部資源統計
 */
export async function getExternalResourceStats() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const allResources = await db.select().from(externalResources);

  const stats = {
    total: allResources.length,
    bySource: {
      ibrain: allResources.filter((r) => r.source === "ibrain").length,
      gaodian: allResources.filter((r) => r.source === "gaodian").length,
      yuanzhao: allResources.filter((r) => r.source === "yuanzhao").length,
      betamedia: allResources.filter((r) => r.source === "betamedia").length,
    },
    byType: {
      course: allResources.filter((r) => r.type === "course").length,
      book: allResources.filter((r) => r.type === "book").length,
      article: allResources.filter((r) => r.type === "article").length,
      event: allResources.filter((r) => r.type === "event").length,
    },
  };

  return stats;
}

/**
 * 置頂/取消置頂公告
 */
export async function toggleAnnouncementPin(announcementId: number, isPinned: boolean) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .update(announcements)
    .set({ isPinned: isPinned ? 1 : 0 })
    .where(eq(announcements.id, announcementId));

  const [updated] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);

  return updated;
}

/**
 * 獲取公告統計（閱讀率）
 */
export async function getAnnouncementStatistics(announcementId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取公告詳情
  const [announcement] = await db
    .select()
    .from(announcements)
    .where(eq(announcements.id, announcementId))
    .limit(1);

  if (!announcement) {
    return null;
  }

  // 計算閱讀數
  const reads = await db
    .select()
    .from(announcementReads)
    .where(eq(announcementReads.announcementId, announcementId));

  // 計算目標受眾數量
  let targetCount = 0;
  if (announcement.targetAudience === "all") {
    const allUsers = await db.select().from(users);
    targetCount = allUsers.length;
  } else if (announcement.targetUserIds) {
    targetCount = announcement.targetUserIds.length;
  }

  // 計算閱讀率
  const readCount = reads.length;
  const readRate = targetCount > 0 ? (readCount / targetCount) * 100 : 0;

  return {
    announcementId,
    title: announcement.title,
    type: announcement.type,
    targetCount,
    readCount,
    readRate: Math.round(readRate * 100) / 100, // 保留兩位小數
    createdAt: announcement.createdAt,
  };
}

/**
 * 獲取所有公告的統計摘要
 */
export async function getAllAnnouncementsStatistics() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const allAnnouncements = await db.select().from(announcements);

  const stats = await Promise.all(
    allAnnouncements.map(async (announcement) => {
      return await getAnnouncementStatistics(announcement.id);
    })
  );

  return stats.filter((s) => s !== null);
}

// ==================== AI 智能推薦系統 ====================

/**
 * 保存推薦記錄
 */
export async function saveRecommendation(data: {
  userId: number;
  resourceId: number;
  reason: string;
  score: number;
  status: "pending" | "approved" | "rejected" | "sent";
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const { recommendationLogs } = await import("../drizzle/schema");

  const [result] = await db.insert(recommendationLogs).values({
    userId: data.userId,
    resourceId: data.resourceId,
    reason: data.reason,
    score: data.score,
    status: data.status,
  });

  const [newRecommendation] = await db
    .select()
    .from(recommendationLogs)
    .where(eq(recommendationLogs.id, result.insertId))
    .limit(1);

  return newRecommendation;
}

/**
 * 獲取待發送的推薦（status = "approved"）
 */
export async function getPendingRecommendations() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const { recommendationLogs } = await import("../drizzle/schema");

  return db
    .select()
    .from(recommendationLogs)
    .where(eq(recommendationLogs.status, "approved"));
}

/**
 * 更新推薦狀態
 */
export async function updateRecommendationStatus(
  recommendationId: number,
  status: "pending" | "approved" | "rejected" | "sent"
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const { recommendationLogs } = await import("../drizzle/schema");

  await db
    .update(recommendationLogs)
    .set({ status, sentAt: status === "sent" ? new Date() : null })
    .where(eq(recommendationLogs.id, recommendationId));
}

/**
 * 獲取所有用戶
 */
export async function getAllUsers() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db.select().from(users);
}

/**
 * 獲取用戶的學習記錄
 */
export async function getStudySessionsByUserId(userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(studySessions)
    .where(eq(studySessions.userId, userId));
}

// ==================== Banner 廣告系統 ====================

/**
 * 創建 Banner
 */
export async function createBanner(params: {
  title: string;
  description?: string;
  imageUrl?: string; // 可選，支援文字輪播
  imageKey?: string; // 可選，支援文字輪播
  linkUrl?: string;
  displayOrder?: number;
  isActive?: boolean;
  targetAudience?: "all" | "student" | "admin";
  createdBy: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db
    .insert(banners)
    .values({
      title: params.title,
      description: params.description || null,
      imageUrl: params.imageUrl,
      imageKey: params.imageKey,
      linkUrl: params.linkUrl || null,
      displayOrder: params.displayOrder || 0,
      isActive: params.isActive !== undefined ? (params.isActive ? 1 : 0) : 1,
      targetAudience: params.targetAudience || "all",
      createdBy: params.createdBy,
    });

  const [banner] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, result.insertId))
    .limit(1);

  return banner;
}

/**
 * 獲取所有 Banner（管理員專用）
 */
export async function getAllBanners() {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  return db
    .select()
    .from(banners)
    .orderBy(banners.displayOrder, banners.createdAt);
}

/**
 * 獲取啟用的 Banner（學生端）
 */
export async function getActiveBanners(targetAudience: "all" | "student" | "admin" = "all") {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const conditions = [
    eq(banners.isActive, 1),
  ];

  // 如果指定了目標受眾，則過濾
  if (targetAudience !== "all") {
    conditions.push(
      or(
        eq(banners.targetAudience, "all"),
        eq(banners.targetAudience, targetAudience)
      )!
    );
  }

  return db
    .select()
    .from(banners)
    .where(and(...conditions))
    .orderBy(banners.displayOrder, banners.createdAt)
    .limit(10); // 最多返回 10 個 Banner
}

/**
 * 更新 Banner
 */
export async function updateBanner(
  id: number,
  updates: {
    title?: string;
    description?: string;
    imageUrl?: string;
    imageKey?: string;
    linkUrl?: string;
    displayOrder?: number;
    isActive?: boolean;
    targetAudience?: "all" | "student" | "admin";
  }
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 準備更新數據，只更新提供的欄位
  const updateData: any = {};
  
  if (updates.title !== undefined) updateData.title = updates.title;
  if (updates.description !== undefined) updateData.description = updates.description;
  if (updates.imageUrl !== undefined) updateData.imageUrl = updates.imageUrl;
  if (updates.imageKey !== undefined) updateData.imageKey = updates.imageKey;
  if (updates.linkUrl !== undefined) updateData.linkUrl = updates.linkUrl;
  if (updates.displayOrder !== undefined) updateData.displayOrder = updates.displayOrder;
  if (updates.isActive !== undefined) updateData.isActive = updates.isActive ? 1 : 0;
  if (updates.targetAudience !== undefined) updateData.targetAudience = updates.targetAudience;

  await db
    .update(banners)
    .set(updateData)
    .where(eq(banners.id, id));

  const [banner] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, id))
    .limit(1);

  return banner;
}

/**
 * 刪除 Banner
 */
export async function deleteBanner(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.delete(banners).where(eq(banners.id, id));
}

/**
 * 切換 Banner 啟用狀態
 */
export async function toggleBannerStatus(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取當前狀態
  const [banner] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, id))
    .limit(1);

  if (!banner) {
    throw new Error("Banner not found");
  }

  // 切換狀態
  const newStatus = banner.isActive === 1 ? 0 : 1;
  
  await db
    .update(banners)
    .set({ isActive: newStatus })
    .where(eq(banners.id, id));

  const [updated] = await db
    .select()
    .from(banners)
    .where(eq(banners.id, id))
    .limit(1);

  return updated;
}


// ==================== 練習考試系統 ====================

/**
 * 獲取練習考卷列表
 */
export async function getPracticeExams(filters?: {
  status?: "draft" | "published" | "archived";
  category?: string;
  subject?: string;
  year?: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 應用篩選條件
  const conditions = [];
  if (filters?.status) {
    conditions.push(eq(practiceExams.status, filters.status));
  }
  if (filters?.category) {
    conditions.push(eq(practiceExams.category, filters.category));
  }
  if (filters?.subject) {
    conditions.push(eq(practiceExams.subject, filters.subject));
  }
  if (filters?.year) {
    conditions.push(eq(practiceExams.year, filters.year));
  }

  let query = db.select().from(practiceExams);
  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  const exams = await query.orderBy(desc(practiceExams.createdAt));
  
  // 為每個考卷計算題目數量
  const examsWithQuestionCount = await Promise.all(
    exams.map(async (exam) => {
      const [countResult] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(practiceExamQuestions)
        .where(eq(practiceExamQuestions.practiceExamId, exam.id));
      
      return {
        ...exam,
        totalQuestions: countResult?.count || 0,
      };
    })
  );
  
  return examsWithQuestionCount;
}

/**
 * 根據 ID 獲取練習考卷詳情
 */
export async function getPracticeExamById(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [exam] = await db
    .select()
    .from(practiceExams)
    .where(eq(practiceExams.id, id))
    .limit(1);

  return exam;
}

/**
 * 創建練習考卷
 */
export async function createPracticeExam(data: {
  title: string;
  description?: string;
  category?: string;
  subject?: string;
  year?: number;
  difficulty?: "easy" | "medium" | "hard";
  timeLimit?: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db.insert(practiceExams).values(data);
  return result.insertId;
}

/**
 * 更新練習考卷
 */
export async function updatePracticeExam(
  id: number,
  data: {
    title?: string;
    description?: string;
    category?: string;
    subject?: string;
    year?: number;
    difficulty?: "easy" | "medium" | "hard";
    timeLimit?: number;
    status?: "draft" | "published" | "archived";
  }
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.update(practiceExams).set(data).where(eq(practiceExams.id, id));

  return getPracticeExamById(id);
}

/**
 * 刪除練習考卷
 */
export async function deletePracticeExam(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 刪除考卷相關的題目關聯
  await db
    .delete(practiceExamQuestions)
    .where(eq(practiceExamQuestions.practiceExamId, id));

  // 刪除考卷
  await db.delete(practiceExams).where(eq(practiceExams.id, id));
}

/**
 * 發布練習考卷
 */
export async function publishPracticeExam(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .update(practiceExams)
    .set({ status: "published" })
    .where(eq(practiceExams.id, id));

  return getPracticeExamById(id);
}

/**
 * 獲取練習考卷的題目列表
 */
export async function getPracticeExamQuestions(practiceExamId: number) {
  console.log("[getPracticeExamQuestions] practiceExamId:", practiceExamId);
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 使用 Drizzle ORM 的正確方式查詢（從 questionBank 表）
  try {
    const questions = await db
      .select({
        id: questionBank.id,
        practiceExamId: practiceExamQuestions.practiceExamId,
        questionNumber: practiceExamQuestions.questionNumber,
        questionNumberInPdf: questionBank.questionNumberInPdf,
        score: practiceExamQuestions.score,
        questionText: questionBank.question,
        questionType: questionBank.type,
        options: questionBank.options,
        correctAnswer: questionBank.correctAnswer,
        explanation: questionBank.explanation,
        questionAnalysis: questionBank.questionAnalysis,
        keyPoints: questionBank.keyPoints,
      })
      .from(practiceExamQuestions)
      .leftJoin(
        questionBank,
        eq(practiceExamQuestions.questionId, questionBank.id)
      )
      .where(eq(practiceExamQuestions.practiceExamId, practiceExamId))
      .orderBy(asc(practiceExamQuestions.questionNumber));

    console.log("[getPracticeExamQuestions] Raw questions.length:", questions.length);
    if (questions.length > 0) {
      console.log("[getPracticeExamQuestions] First raw question:", JSON.stringify(questions[0], null, 2));
    }
    
    // 將 options JSON 拆解為 optionA, optionB 等欄位（前端相容）
    const formattedQuestions = questions
      .map(q => {
        const options = q.options as Record<string, string> | null;
        
        // 根據 options 是否為空來判斷題型（修復資料庫中 type 欄位不準確的問題）
        let questionType: 'single' | 'multiple' | 'essay' | 'fill';
        if (options && Object.keys(options).length > 0) {
          // 有選項 → 單選題（預設）
          questionType = 'single';
        } else if (q.questionType === 'short_answer') {
          questionType = 'fill';
        } else {
          // 沒有選項 → 申論題
          questionType = 'essay';
        }
        
        return {
          ...q,
          optionA: options?.A || null,
          optionB: options?.B || null,
          optionC: options?.C || null,
          optionD: options?.D || null,
          optionE: options?.E || null,
          questionType,
        };
      });
    
    if (formattedQuestions.length > 0) {
      console.log("[getPracticeExamQuestions] first question:", JSON.stringify(formattedQuestions[0], null, 2));
    }
    return formattedQuestions;
  } catch (error) {
    console.error("[getPracticeExamQuestions] Error:", error);
    throw error;
  }
}

/**
 * 添加題目到練習考卷
 */
export async function addQuestionToPracticeExam(data: {
  practiceExamId: number;
  questionId: number;
  questionNumber: number;
  score?: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db.insert(practiceExamQuestions).values(data);
  return result.insertId;
}

/**
 * 批量添加題目到練習考卷
 */
export async function batchAddQuestionsToPracticeExam(
  practiceExamId: number,
  questionIds: number[]
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 創建批量插入數據
  const values = questionIds.map((questionId, index) => ({
    practiceExamId,
    questionId,
    questionNumber: index + 1,
    score: 1,
  }));

  await db.insert(practiceExamQuestions).values(values);

  // 更新考卷的總題數和總分
  await db
    .update(practiceExams)
    .set({
      totalQuestions: questionIds.length,
      totalScore: questionIds.length,
    })
    .where(eq(practiceExams.id, practiceExamId));
}

/**
 * 從練習考卷中移除題目
 */
export async function removeQuestionFromPracticeExam(id: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db.delete(practiceExamQuestions).where(eq(practiceExamQuestions.id, id));
}

/**
 * 開始練習（創建練習記錄）
 */
export async function startPracticeRecord(data: {
  userId: number;
  practiceExamId: number;
  totalScore: number;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db.insert(practiceRecords).values({
    ...data,
    startTime: new Date(),
    status: "in_progress",
  });

  return result.insertId;
}

/**
 * 提交練習（計算分數）
 */
export async function submitPracticeRecord(
  recordId: number,
  answers: Array<{
    questionId: number;
    userAnswer: string;
    timeSpent?: number;
  }>
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取練習記錄
  const [record] = await db
    .select()
    .from(practiceRecords)
    .where(eq(practiceRecords.id, recordId))
    .limit(1);

  if (!record) {
    throw new Error("Practice record not found");
  }

  // 獲取考卷的所有題目
  const questions = await getPracticeExamQuestions(record.practiceExamId);

  // 計算分數
  let totalScore = 0;
  const answerRecords = [];

  for (const answer of answers) {
    const question = questions.find((q) => q.questionId === answer.questionId);
    if (!question) continue;

    const isCorrect =
      answer.userAnswer.trim().toUpperCase() ===
      question.correctAnswer?.trim().toUpperCase();
    const score = isCorrect ? question.score : 0;
    totalScore += score;

    answerRecords.push({
      practiceRecordId: recordId,
      questionId: answer.questionId,
      userAnswer: answer.userAnswer,
      isCorrect: isCorrect ? 1 : 0,
      score,
      timeSpent: answer.timeSpent,
    });
  }

  // 保存作答記錄
  if (answerRecords.length > 0) {
    await db.insert(practiceAnswers).values(answerRecords);
  }

  // 更新練習記錄
  await db
    .update(practiceRecords)
    .set({
      endTime: new Date(),
      userScore: totalScore,
      status: "completed",
    })
    .where(eq(practiceRecords.id, recordId));

  return {
    recordId,
    totalScore: record.totalScore,
    userScore: totalScore,
    correctCount: answerRecords.filter((a) => a.isCorrect === 1).length,
    totalCount: answerRecords.length,
  };
}

/**
 * 獲取用戶的練習記錄列表
 */
export async function getUserPracticeRecords(userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const records = await db
    .select({
      id: practiceRecords.id,
      practiceExamId: practiceRecords.practiceExamId,
      startTime: practiceRecords.startTime,
      endTime: practiceRecords.endTime,
      totalScore: practiceRecords.totalScore,
      userScore: practiceRecords.userScore,
      status: practiceRecords.status,
      createdAt: practiceRecords.createdAt,
      // 考卷信息
      examTitle: practiceExams.title,
      examCategory: practiceExams.category,
      examSubject: practiceExams.subject,
    })
    .from(practiceRecords)
    .leftJoin(
      practiceExams,
      eq(practiceRecords.practiceExamId, practiceExams.id)
    )
    .where(eq(practiceRecords.userId, userId))
    .orderBy(desc(practiceRecords.createdAt));

  return records;
}

/**
 * 獲取練習記錄詳情
 */
export async function getPracticeRecordById(recordId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [record] = await db
    .select()
    .from(practiceRecords)
    .where(eq(practiceRecords.id, recordId))
    .limit(1);

  if (!record) {
    return null;
  }

  // 獲取作答記錄
  const answers = await db
    .select()
    .from(practiceAnswers)
    .where(eq(practiceAnswers.practiceRecordId, recordId));

  return {
    ...record,
    answers,
  };
}

/**
 * 獲取練習統計數據
 */
export async function getPracticeStatistics(userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取所有已完成的練習記錄
  const records = await db
    .select()
    .from(practiceRecords)
    .where(
      and(
        eq(practiceRecords.userId, userId),
        eq(practiceRecords.status, "completed")
      )
    );

  const totalPractices = records.length;
  const totalScore = records.reduce((sum, r) => sum + r.userScore, 0);
  const averageScore =
    totalPractices > 0 ? Math.round(totalScore / totalPractices) : 0;

  return {
    totalPractices,
    averageScore,
    totalScore,
  };
}

// ==================== 考古題下載歷史記錄 ====================

/**
 * 創建下載歷史記錄
 */
export async function createExamDownloadHistory(history: InsertExamDownloadHistory): Promise<ExamDownloadHistory> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(examDownloadHistory).values(history);
  const [created] = await db
    .select()
    .from(examDownloadHistory)
    .where(eq(examDownloadHistory.id, result.insertId));
  return created;
}

/**
 * 獲取下載歷史記錄列表
 */
export async function getExamDownloadHistory(options?: {
  year?: number;
  exam_code?: string;
  limit?: number;
  offset?: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  let query = db.select().from(examDownloadHistory);

  const conditions = [];
  if (options?.year) {
    conditions.push(eq(examDownloadHistory.year, options.year));
  }
  if (options?.exam_code) {
    conditions.push(eq(examDownloadHistory.exam_code, options.exam_code));
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  query = query.orderBy(desc(examDownloadHistory.createdAt)) as any;

  if (options?.limit) {
    query = query.limit(options.limit) as any;
  }
  if (options?.offset) {
    query = query.offset(options.offset) as any;
  }

  return await query;
}

/**
 * 檢查是否已下載過某個科目
 */
export async function checkExamDownloaded(
  year: number,
  exam_code: string,
  category_code: string,
  subject_code: string
): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [record] = await db
    .select()
    .from(examDownloadHistory)
    .where(
      and(
        eq(examDownloadHistory.year, year),
        eq(examDownloadHistory.exam_code, exam_code),
        eq(examDownloadHistory.category_code, category_code),
        eq(examDownloadHistory.subject_code, subject_code)
      )
    )
    .limit(1);

  return !!record;
}

/**
 * 獲取下載統計數據
 */
export async function getExamDownloadStatistics() {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const records = await db.select().from(examDownloadHistory);

  const totalDownloads = records.length;
  const totalFiles = records.reduce((sum, r) => sum + r.file_count, 0);
  const totalSuccess = records.reduce((sum, r) => sum + r.success_count, 0);
  const totalFailed = records.reduce((sum, r) => sum + r.failed_count, 0);

  return {
    totalDownloads,
    totalFiles,
    totalSuccess,
    totalFailed,
    successRate: totalFiles > 0 ? Math.round((totalSuccess / totalFiles) * 100) : 0,
  };
}

// ==================== 研究所考古題相關函數 ====================

/**
 * 獲取研究所學校列表
 */
export async function getGraduateSchools(filters?: {
  examType?: "master" | "transfer";
  searchKeyword?: string;
  limit?: number;
  offset?: number;
}): Promise<GraduateSchool[]> {
  const db = await getDb();
  if (!db) {
    console.error('getGraduateSchools: 資料庫連接失敗');
    return [];
  }

  const { examType, searchKeyword, limit = 100, offset = 0 } = filters || {};
  console.log('getGraduateSchools 查詢參數:', { examType, searchKeyword, limit, offset });

  let query = db.select().from(graduateSchools);

  // 篩選考試類型
  if (examType) {
    query = query.where(eq(graduateSchools.examType, examType)) as any;
  }

  // 搜尋學校名稱（支援「台」和「臺」互相搜尋）
  if (searchKeyword) {
    // 將搜尋關鍵字中的「台」和「臺」都轉換為模糊搜尋模式
    const normalizedKeyword = searchKeyword.replace(/[台臺]/g, '[台臺]');
    query = query.where(sql`${graduateSchools.schoolName} REGEXP ${normalizedKeyword}`) as any;
  }

  // 排序和分頁
  query = query.orderBy(graduateSchools.schoolName).limit(limit).offset(offset) as any;

  const results = await query;
  console.log(`getGraduateSchools 查詢結果：找到 ${results.length} 所學校`);
  return results;
}

/**
 * 根據 ID 獲取學校資訊
 */
export async function getGraduateSchoolById(id: number): Promise<GraduateSchool | null> {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(graduateSchools)
    .where(eq(graduateSchools.id, id))
    .limit(1);

  return results[0] || null;
}

/**
 * 獲取研究所考古題列表
 */
export async function getGraduateExams(filters?: {
  schoolId?: number;
  year?: number;
  department?: string;
  subject?: string;
  limit?: number;
  offset?: number;
}): Promise<GraduateExam[]> {
  const db = await getDb();
  if (!db) return [];

  const { schoolId, year, department, subject, limit = 100, offset = 0 } = filters || {};

  let query = db.select().from(graduateExams);

  // 篩選學校
  if (schoolId) {
    query = query.where(eq(graduateExams.schoolId, schoolId)) as any;
  }

  // 篩選年度
  if (year) {
    query = query.where(eq(graduateExams.year, year)) as any;
  }

  // 篩選系所
  if (department) {
    query = query.where(like(graduateExams.department, `%${department}%`)) as any;
  }

  // 篩選科目
  if (subject) {
    query = query.where(like(graduateExams.subject, `%${subject}%`)) as any;
  }

  // 排序和分頁
  query = query.orderBy(desc(graduateExams.year), graduateExams.department, graduateExams.subject).limit(limit).offset(offset) as any;

  return await query;
}

/**
 * 創建研究所考古題記錄
 */
export async function createGraduateExam(data: InsertGraduateExam): Promise<GraduateExam> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const result = await db.insert(graduateExams).values(data);
  const insertedId = Number(result[0].insertId);

  const inserted = await db
    .select()
    .from(graduateExams)
    .where(eq(graduateExams.id, insertedId))
    .limit(1);

  return inserted[0];
}

/**
 * 批量創建研究所考古題記錄
 */
export async function batchCreateGraduateExams(exams: InsertGraduateExam[]): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  if (exams.length === 0) return;

  await db.insert(graduateExams).values(exams);
}

/**
 * 更新研究所考古題記錄
 */
export async function updateGraduateExam(id: number, data: Partial<InsertGraduateExam>): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.update(graduateExams).set(data).where(eq(graduateExams.id, id));
}

/**
 * 獲取研究所考古題統計資訊
 */
export async function getGraduateExamStats(): Promise<{
  totalSchools: number;
  masterSchools: number;
  transferSchools: number;
  totalExams: number;
}> {
  const db = await getDb();
  if (!db) return { totalSchools: 0, masterSchools: 0, transferSchools: 0, totalExams: 0 };

  const [totalSchoolsResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(graduateSchools);

  const [masterSchoolsResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(graduateSchools)
    .where(eq(graduateSchools.examType, "master"));

  const [transferSchoolsResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(graduateSchools)
    .where(eq(graduateSchools.examType, "transfer"));

  const [totalExamsResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(graduateExams);

  return {
    totalSchools: Number(totalSchoolsResult?.count || 0),
    masterSchools: Number(masterSchoolsResult?.count || 0),
    transferSchools: Number(transferSchoolsResult?.count || 0),
    totalExams: Number(totalExamsResult?.count || 0),
  };
}

/**
 * 導入台大考古題數據
 */
export async function importNTUExams(exams: {
  year: string;
  department: string;
  subject: string;
  pdfUrl: string | null;
}[]): Promise<{
  success: boolean;
  inserted: number;
  skipped: number;
  errors: number;
}> {
  const db = await getDb();
  if (!db) return { success: false, inserted: 0, skipped: 0, errors: 0 };

  // 獲取台大的 schoolId
  const ntuSchool = await db
    .select()
    .from(graduateSchools)
    .where(
      and(
        like(graduateSchools.schoolName, "%臺灣大學%"),
        eq(graduateSchools.examType, "master")
      )
    )
    .limit(1);

  if (ntuSchool.length === 0) {
    throw new Error("找不到台大學校記錄");
  }

  const schoolId = ntuSchool[0].id;
  let inserted = 0;
  let skipped = 0;
  let errors = 0;

  for (const exam of exams) {
    try {
      // 檢查是否已存在
      const existing = await db
        .select()
        .from(graduateExams)
        .where(
          and(
            eq(graduateExams.schoolId, schoolId),
            eq(graduateExams.year, parseInt(exam.year)),
            eq(graduateExams.department, exam.department),
            eq(graduateExams.subject, exam.subject)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        skipped++;
        continue;
      }

      // 插入新記錄
      await db.insert(graduateExams).values({
        schoolId,
        year: parseInt(exam.year), // 轉換為數字
        department: exam.department,
        subject: exam.subject,
        questionUrl: exam.pdfUrl, // 使用 questionUrl 欄位
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      inserted++;
    } catch (error) {
      console.error(`導入失敗：${exam.year} - ${exam.department} - ${exam.subject}`, error);
      errors++;
    }
  }

  return {
    success: true,
    inserted,
    skipped,
    errors,
  };
}



/**
 * 獲取快取的 PDF 連結
 */
export async function getCachedPdfLinks(schoolId: number): Promise<{
  success: boolean;
  links: Array<{ title: string; url: string }>;
  total: number;
  cachedAt?: string;
  isManuallyEdited?: boolean;
} | null> {
  const db = await getDb();
  if (!db) return null;

  try {
    const cache = await db
      .select()
      .from(graduatePdfLinksCache)
      .where(eq(graduatePdfLinksCache.schoolId, schoolId))
      .limit(1);

    if (cache.length === 0) {
      return null;
    }

    const cacheData = cache[0];
    return {
      success: true,
      links: cacheData.links as Array<{ title: string; url: string }>,
      total: cacheData.total,
      cachedAt: cacheData.crawledAt.toISOString(),
      isManuallyEdited: cacheData.isManuallyEdited === 1,
    };
  } catch (error) {
    console.error('獲取快取失敗:', error);
    return null;
  }
}

/**
 * 儲存 PDF 連結到快取
 */
export async function savePdfLinksCache(
  schoolId: number,
  links: Array<{ title: string; url: string }>,
  isManuallyEdited: boolean = false
): Promise<{ success: boolean; error?: string }> {
  const db = await getDb();
  if (!db) {
    return { success: false, error: '資料庫連線失敗' };
  }

  try {
    // 檢查是否已存在
    const existing = await db
      .select()
      .from(graduatePdfLinksCache)
      .where(eq(graduatePdfLinksCache.schoolId, schoolId))
      .limit(1);

    if (existing.length > 0) {
      // 更新現有快取
      await db
        .update(graduatePdfLinksCache)
        .set({
          links: links as any,
          total: links.length,
          success: 1, // 成功
          isManuallyEdited: isManuallyEdited ? 1 : 0,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 天後過期
        })
        .where(eq(graduatePdfLinksCache.schoolId, schoolId));
    } else {
      // 創建新快取
      await db.insert(graduatePdfLinksCache).values({
        schoolId: schoolId,
        links: links as any,
        total: links.length,
        success: 1, // 成功
        isManuallyEdited: isManuallyEdited ? 1 : 0,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 天後過期
      });
    }

    return { success: true };
  } catch (error) {
    console.error('儲存快取失敗:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : '未知錯誤',
    };
  }
}

/**
 * 爬取學校考古題網站的 PDF 連結(帶快取)
 */
export async function fetchPdfLinksFromUrl(url: string, schoolName: string): Promise<{
  success: boolean;
  links: Array<{ title: string; url: string }>;
  total: number;
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return {
      success: false,
      links: [],
      total: 0,
      error: 'Database not available',
    };
  }

  // 先嘗試從快取中獲取
  const [school] = await db
    .select()
    .from(graduateSchools)
    .where(eq(graduateSchools.schoolName, schoolName))
    .limit(1);

  try {
    if (school) {
      // 查詢快取
      const [cache] = await db
        .select()
        .from(graduatePdfLinksCache)
        .where(
          and(
            eq(graduatePdfLinksCache.schoolId, school.id),
            gt(graduatePdfLinksCache.expiresAt, new Date()) // 未過期
          )
        )
        .orderBy(desc(graduatePdfLinksCache.crawledAt))
        .limit(1);

      if (cache) {
        console.log(`使用快取：${schoolName}`);
        return {
          success: cache.success === 1,
          links: cache.links as Array<{ title: string; url: string }>,
          total: cache.total,
          error: cache.error || undefined,
        };
      }
    }

    console.log(`爬取網站：${schoolName}`);
    // 使用 fetch 獲取網頁內容，添加 User-Agent 避免被阻擋
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      // 30 秒 timeout
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) {
      const errorMsg = `無法訪問網站：HTTP ${response.status}`;
      
      // 儲存失敗結果到快取
      if (school) {
        try {
          const expiresAt = new Date();
          expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

          await db.insert(graduatePdfLinksCache).values({
            schoolId: school.id,
            links: [] as any,
            total: 0,
            success: 0,
            error: errorMsg,
            crawledAt: new Date(),
            expiresAt,
          });
        } catch (cacheError) {
          console.error('儲存失敗結果到快取失敗:', cacheError);
        }
      }
      
      return {
        success: false,
        links: [],
        total: 0,
        error: errorMsg,
      };
    }

    const html = await response.text();
    console.log(`網頁內容長度：${html.length} 字元`);

    // 使用 cheerio 解析 HTML
    const $ = cheerio.load(html);
    const links: Array<{ title: string; url: string }> = [];
    const baseUrl = new URL(url);

    // 查找所有包含 .pdf 的 <a> 標籤
    $('a[href*=".pdf"]').each((_, element) => {
      const $link = $(element);
      let pdfUrl = $link.attr('href');
      
      if (!pdfUrl) return;

      // 處理相對路徑
      if (!pdfUrl.startsWith('http')) {
        if (pdfUrl.startsWith('/')) {
          pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${pdfUrl}`;
        } else {
          pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${baseUrl.pathname.replace(/[^/]*$/, '')}${pdfUrl}`;
        }
      }

      // 提取標題：優先使用 title 屬性，其次使用連結文字
      const title = $link.attr('title') || $link.text().trim() || '未命名';

      links.push({
        title: title,
        url: pdfUrl,
      });
    });

    console.log(`爬取完成：找到 ${links.length} 個 PDF 連結`);
    if (links.length > 0) {
      console.log('第一個連結：', links[0]);
    }

    // 儲存到快取
    if (school) {
      try {
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 7); // 7 天後過期

        await db.insert(graduatePdfLinksCache).values({
          schoolId: school.id,
          links: links as any,
          total: links.length,
          success: 1,
          crawledAt: new Date(),
          expiresAt,
        });
      } catch (cacheError) {
        console.error('儲存成功結果到快取失敗:', cacheError);
      }
    }

    return {
      success: true,
      links,
      total: links.length,
    };
  } catch (error: any) {
    // 儲存失敗結果到快取
    if (school) {
      try {
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

        await db.insert(graduatePdfLinksCache).values({
          schoolId: school.id,
          links: [] as any,
          total: 0,
          success: 0,
          error: error.message || '未知錯誤',
          crawledAt: new Date(),
          expiresAt,
        });
      } catch (cacheError) {
        console.error('儲存失敗結果到快取失敗:', cacheError);
      }
    }
    
    console.error('爬取 PDF 連結失敗:', error);
    return {
      success: false,
      links: [],
      total: 0,
      error: error.message || '未知錯誤',
    };
  }
}

// ==================== 研究所學校收藏功能 ====================

/**
 * 添加收藏學校
 */
export async function addGraduateSchoolFavorite(userId: number, schoolId: number) {
  const db = await getDb();
  if (!db) throw new Error('資料庫連線失敗');
  
  try {
    await db.insert(graduateSchoolFavorites).values({
      userId,
      schoolId,
    });
    
    return { success: true };
  } catch (error: any) {
    // 如果是重複收藏錯誤（唯一約束衝突），返回成功
    if (error.code === 'ER_DUP_ENTRY') {
      return { success: true, message: '已經收藏過此學校' };
    }
    throw error;
  }
}

/**
 * 移除收藏學校
 */
export async function removeGraduateSchoolFavorite(userId: number, schoolId: number) {
  const db = await getDb();
  if (!db) throw new Error('資料庫連線失敗');
  
  await db
    .delete(graduateSchoolFavorites)
    .where(
      and(
        eq(graduateSchoolFavorites.userId, userId),
        eq(graduateSchoolFavorites.schoolId, schoolId)
      )
    );
  
  return { success: true };
}

/**
 * 獲取用戶的收藏學校列表
 */
export async function getGraduateSchoolFavorites(userId: number) {
  const db = await getDb();
  if (!db) throw new Error('資料庫連線失敗');
  
  const favorites = await db
    .select({
      id: graduateSchoolFavorites.id,
      schoolId: graduateSchoolFavorites.schoolId,
      schoolName: graduateSchools.schoolName,
      examType: graduateSchools.examType,
      websiteUrl: graduateSchools.websiteUrl,
      createdAt: graduateSchoolFavorites.createdAt,
    })
    .from(graduateSchoolFavorites)
    .innerJoin(graduateSchools, eq(graduateSchoolFavorites.schoolId, graduateSchools.id))
    .where(eq(graduateSchoolFavorites.userId, userId))
    .orderBy(desc(graduateSchoolFavorites.createdAt));
  
  return favorites;
}


// ==================== 高點考古題相關函數 ====================

/**
 * 爬取高點考古題列表（公職考試）- 使用 Puppeteer
 */
export async function fetchGaodianPublicExams(params: {
  year?: number;
  page?: number;
  keyword?: string;
}): Promise<{
  success: boolean;
  exams: Array<{
    examCategory: string;
    subjectName: string;
    year: number;
    pdfUrl: string;
  }>;
  total: number;
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return {
      success: false,
      exams: [],
      total: 0,
      error: 'Database not available',
    };
  }

  const { year, page = 1, keyword } = params;
  const cacheKey = `public_service_${year || 'all'}_${page}_${keyword || 'none'}`;

  try {
    // 先嘗試從快取中獲取
    const [cache] = await db
      .select()
      .from(gaodianPdfLinksCache)
      .where(
        and(
          eq(gaodianPdfLinksCache.cacheKey, cacheKey),
          gt(gaodianPdfLinksCache.expiresAt, new Date()) // 未過期
        )
      )
      .limit(1);

    if (cache) {
      console.log(`使用快取：${cacheKey}`);
      return {
        success: cache.success === 1,
        exams: cache.links as any,
        total: cache.total,
        error: cache.error || undefined,
      };
    }

    console.log(`爬取高點公職考古題：${cacheKey}`);
    
    // 構建 URL
    let url = 'https://goldensun.get.com.tw/exam/List.aspx';
    const urlParams = new URLSearchParams();
    if (year) urlParams.append('year', year.toString());
    if (page > 1) urlParams.append('page', page.toString());
    if (keyword) urlParams.append('keyword', keyword);
    
    if (urlParams.toString()) {
      url += '?' + urlParams.toString();
    }

    // 使用 fetch 獲取網頁內容
    const response = await fetch(url);
    if (!response.ok) {
      const errorMsg = `無法訪問網站：HTTP ${response.status}`;
      
      // 儲存失敗結果到快取
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

      await db.insert(gaodianPdfLinksCache).values({
        cacheKey,
        examType: 'public_service',
        year: year || null,
        page,
        keyword: keyword || null,
        links: [] as any,
        total: 0,
        success: 0,
        error: errorMsg,
        crawledAt: new Date(),
        expiresAt,
      });
      
      return {
        success: false,
        exams: [],
        total: 0,
        error: errorMsg,
      };
    }

    const html = await response.text();
    console.log(`網頁內容長度：${html.length} 字元`);

    // 使用正則表達式提取表格內容
    // 匹配表格行：<tr>...</tr>
    const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/gi;
    const rows = html.match(rowRegex) || [];
    
    const exams: Array<{
      examCategory: string;
      subjectName: string;
      year: number;
      pdfUrl: string;
    }> = [];

    for (const row of rows) {
      // 跳過表頭
      if (row.includes('<th') || row.includes('編號') || row.includes('考試類組')) {
        continue;
      }

      // 提取表格單元格
      const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
      const cells: string[] = [];
      let cellMatch;
      
      while ((cellMatch = cellRegex.exec(row)) !== null) {
        // 移除 HTML 標籤，保留文字內容
        const cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
        cells.push(cellText);
      }

      // 表格結構：編號 | 考試類組 | 考試科目 | 年度 | 下載
      if (cells.length >= 5) {
        const examCategory = cells[1];
        const subjectName = cells[2];
        const yearStr = cells[3];
        
        // 提取 PDF 連結
        const linkMatch = row.match(/href=["']([^"']*\.pdf[^"']*)["']/i);
        if (linkMatch) {
          let pdfUrl = linkMatch[1];
          
          // 處理相對路徑
          if (!pdfUrl.startsWith('http')) {
            const baseUrl = new URL(url);
            if (pdfUrl.startsWith('/')) {
              pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${pdfUrl}`;
            } else {
              pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${baseUrl.pathname.replace(/[^/]*$/, '')}${pdfUrl}`;
            }
          }

          exams.push({
            examCategory,
            subjectName,
            year: parseInt(yearStr) || year || new Date().getFullYear(),
            pdfUrl,
          });
        }
      }
    }

    console.log(`爬取完成：找到 ${exams.length} 筆考古題`);
    if (exams.length > 0) {
      console.log('第一筆考古題：', exams[0]);
    }

    // 儲存到快取
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 天後過期

    await db.insert(gaodianPdfLinksCache).values({
      cacheKey,
      examType: 'public_service',
      year: year || null,
      page,
      keyword: keyword || null,
      links: exams as any,
      total: exams.length,
      success: 1,
      crawledAt: new Date(),
      expiresAt,
    });

    return {
      success: true,
      exams,
      total: exams.length,
    };
  } catch (error: any) {
    // 儲存失敗結果到快取
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

    await db.insert(gaodianPdfLinksCache).values({
      cacheKey,
      examType: 'public_service',
      year: year || null,
      page,
      keyword: keyword || null,
      links: [] as any,
      total: 0,
      success: 0,
      error: error.message || '未知錯誤',
      crawledAt: new Date(),
      expiresAt,
    });
    
    console.error('爬取高點公職考古題失敗:', error);
    return {
      success: false,
      exams: [],
      total: 0,
      error: error.message || '未知錯誤',
    };
  }
}

/**
 * 爬取高點研究所考古題列表
 */
export async function fetchGaodianGraduateExams(params: {
  year?: number;
  page?: number;
  keyword?: string;
}): Promise<{
  success: boolean;
  exams: Array<{
    schoolName: string;
    departmentName: string;
    subjectName: string;
    year: number;
    pdfUrl: string;
  }>;
  total: number;
  error?: string;
}> {
  const db = await getDb();
  if (!db) {
    return {
      success: false,
      exams: [],
      total: 0,
      error: 'Database not available',
    };
  }

  const { year, page = 1, keyword } = params;
  const cacheKey = `graduate_school_${year || 'all'}_${page}_${keyword || 'none'}`;

  try {
    // 先嘗試從快取中獲取
    const [cache] = await db
      .select()
      .from(gaodianPdfLinksCache)
      .where(
        and(
          eq(gaodianPdfLinksCache.cacheKey, cacheKey),
          gt(gaodianPdfLinksCache.expiresAt, new Date()) // 未過期
        )
      )
      .limit(1);

    if (cache) {
      console.log(`使用快取：${cacheKey}`);
      return {
        success: cache.success === 1,
        exams: cache.links as any,
        total: cache.total,
        error: cache.error || undefined,
      };
    }

    console.log(`爬取高點研究所考古題：${cacheKey}`);
    
    // 構建 URL
    let url = 'https://master.get.com.tw/exam/List.aspx';
    const urlParams = new URLSearchParams();
    if (year) urlParams.append('year', year.toString());
    if (page > 1) urlParams.append('page', page.toString());
    if (keyword) urlParams.append('keyword', keyword);
    
    if (urlParams.toString()) {
      url += '?' + urlParams.toString();
    }

    // 使用 fetch 獲取網頁內容
    const response = await fetch(url);
    if (!response.ok) {
      const errorMsg = `無法訪問網站：HTTP ${response.status}`;
      
      // 儲存失敗結果到快取
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

      await db.insert(gaodianPdfLinksCache).values({
        cacheKey,
        examType: 'graduate_school',
        year: year || null,
        page,
        keyword: keyword || null,
        links: [] as any,
        total: 0,
        success: 0,
        error: errorMsg,
        crawledAt: new Date(),
        expiresAt,
      });
      
      return {
        success: false,
        exams: [],
        total: 0,
        error: errorMsg,
      };
    }

    const html = await response.text();
    console.log(`網頁內容長度：${html.length} 字元`);

    // 使用正則表達式提取表格內容
    const rowRegex = /<tr[^>]*>[\s\S]*?<\/tr>/gi;
    const rows = html.match(rowRegex) || [];
    
    const exams: Array<{
      schoolName: string;
      departmentName: string;
      subjectName: string;
      year: number;
      pdfUrl: string;
    }> = [];

    for (const row of rows) {
      // 跳過表頭
      if (row.includes('<th') || row.includes('編號') || row.includes('學校系所')) {
        continue;
      }

      // 提取表格單元格
      const cellRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
      const cells: string[] = [];
      let cellMatch;
      
      while ((cellMatch = cellRegex.exec(row)) !== null) {
        const cellText = cellMatch[1].replace(/<[^>]*>/g, '').trim();
        cells.push(cellText);
      }

      // 表格結構：編號 | 學校系所 | 考試科目 | 年度 | 下載
      if (cells.length >= 5) {
        const schoolDept = cells[1]; // 例如：「私立長庚大學-資訊管理學系碩士班」
        const subjectName = cells[2];
        const yearStr = cells[3];
        
        // 分離學校名稱和系所名稱
        const parts = schoolDept.split('-');
        const schoolName = parts[0] || schoolDept;
        const departmentName = parts[1] || '';
        
        // 提取 PDF 連結
        const linkMatch = row.match(/href=["']([^"']*\.pdf[^"']*)["']/i);
        if (linkMatch) {
          let pdfUrl = linkMatch[1];
          
          // 處理相對路徑
          if (!pdfUrl.startsWith('http')) {
            const baseUrl = new URL(url);
            if (pdfUrl.startsWith('/')) {
              pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${pdfUrl}`;
            } else {
              pdfUrl = `${baseUrl.protocol}//${baseUrl.host}${baseUrl.pathname.replace(/[^/]*$/, '')}${pdfUrl}`;
            }
          }

          exams.push({
            schoolName,
            departmentName,
            subjectName,
            year: parseInt(yearStr) || year || new Date().getFullYear(),
            pdfUrl,
          });
        }
      }
    }

    console.log(`爬取完成：找到 ${exams.length} 筆考古題`);
    if (exams.length > 0) {
      console.log('第一筆考古題：', exams[0]);
    }

    // 儲存到快取
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 天後過期

    await db.insert(gaodianPdfLinksCache).values({
      cacheKey,
      examType: 'graduate_school',
      year: year || null,
      page,
      keyword: keyword || null,
      links: exams as any,
      total: exams.length,
      success: 1,
      crawledAt: new Date(),
      expiresAt,
    });

    return {
      success: true,
      exams,
      total: exams.length,
    };
  } catch (error: any) {
    // 儲存失敗結果到快取
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 1); // 失敗結果 1 天後過期

    await db.insert(gaodianPdfLinksCache).values({
      cacheKey,
      examType: 'graduate_school',
      year: year || null,
      page,
      keyword: keyword || null,
      links: [] as any,
      total: 0,
      success: 0,
      error: error.message || '未知錯誤',
      crawledAt: new Date(),
      expiresAt,
    });
    
    console.error('爬取高點研究所考古題失敗:', error);
    return {
      success: false,
      exams: [],
      total: 0,
      error: error.message || '未知錯誤',
    };
  }
}

// ==================== 知識庫雲端上傳系統 ====================

/**
 * 創建雲端知識庫 API 金鑰設定
 */
export async function createCloudKnowledgeBaseConfig(data: InsertCloudKnowledgeBaseConfig) {
  const db = await getDb();
  const result = await db.insert(cloudKnowledgeBaseConfig).values(data);
  return result[0].insertId;
}

/**
 * 獲取用戶的雲端知識庫設定
 */
export async function getCloudKnowledgeBaseConfig(userId: number): Promise<CloudKnowledgeBaseConfig | null> {
  const db = await getDb();
  const results = await db
    .select()
    .from(cloudKnowledgeBaseConfig)
    .where(eq(cloudKnowledgeBaseConfig.userId, userId))
    .where(eq(cloudKnowledgeBaseConfig.isActive, 1))
    .limit(1);
  return results[0] || null;
}

/**
 * 根據 API 金鑰獲取設定
 */
export async function getCloudKnowledgeBaseConfigByApiKey(apiKey: string): Promise<CloudKnowledgeBaseConfig | null> {
  const db = await getDb();
  const results = await db
    .select()
    .from(cloudKnowledgeBaseConfig)
    .where(eq(cloudKnowledgeBaseConfig.apiKey, apiKey))
    .limit(1);
  return results[0] || null;
}

/**
 * 更新雲端知識庫設定
 */
export async function updateCloudKnowledgeBaseConfig(id: number, data: Partial<InsertCloudKnowledgeBaseConfig>) {
  const db = await getDb();
  await db
    .update(cloudKnowledgeBaseConfig)
    .set(data)
    .where(eq(cloudKnowledgeBaseConfig.id, id));
}

/**
 * 創建知識庫 chunk
 */
export async function createKnowledgeChunk(data: InsertKnowledgeChunk) {
  const db = await getDb();
  const result = await db.insert(knowledgeChunks).values(data);
  return result[0].insertId;
}

/**
 * 獲取所有知識庫 chunks（用於向量搜索）
 */
export async function getAllKnowledgeChunks(userId: number, documentId?: string): Promise<KnowledgeChunk[]> {
  const db = await getDb();
  let query = db
    .select()
    .from(knowledgeChunks)
    .where(eq(knowledgeChunks.userId, userId));
  
  if (documentId) {
    query = query.where(eq(knowledgeChunks.documentId, documentId)) as any;
  }
  
  return await query;
}

/**
 * 計算指定 documentId 的 chunks 數量（輕量級，不回傳 embedding 內容）
 */
export async function countKnowledgeChunksByDocumentId(userId: number, documentId: string): Promise<number> {
  const db = await getDb();
  const result = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(knowledgeChunks)
    .where(and(eq(knowledgeChunks.userId, userId), eq(knowledgeChunks.documentId, documentId)));
  return Number(result[0]?.count ?? 0);
}

/**
 * 創建知識庫上傳歷史記錄
 */
export async function createKnowledgeUploadHistory(data: InsertKnowledgeUploadHistory) {
  const db = await getDb();
  const result = await db.insert(knowledgeUploadHistory).values(data);
  return result[0].insertId;
}

/**
 * 獲取知識庫上傳歷史
 */
export async function getKnowledgeUploadHistory(userId: number, limit: number, offset: number): Promise<KnowledgeUploadHistory[]> {
  const db = await getDb();
  return await db
    .select()
    .from(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.userId, userId))
    .orderBy(desc(knowledgeUploadHistory.createdAt))
    .limit(limit)
    .offset(offset);
}

/**
 * 獲取使用者的所有知識庫上傳歷史（支援分類篩選）
 */
export async function getKnowledgeUploadHistoryByUserId(
  userId: number,
  categoryId?: number
): Promise<KnowledgeUploadHistory[]> {
  const db = await getDb();
  let query = db
    .select()
    .from(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.userId, userId));
  
  if (categoryId !== undefined) {
    query = query.where(eq(knowledgeUploadHistory.categoryId, categoryId));
  }
  
  return await query.orderBy(desc(knowledgeUploadHistory.createdAt));
}

/**
 * 更新所有該 uploadBatchId 的 chunks
 */
export async function updateKnowledgeChunksByBatchId(
  uploadBatchId: string,
  data: Partial<Pick<KnowledgeChunk, 'documentTitle' | 'category' | 'tags'>>
): Promise<void> {
  const db = await getDb();
  await db
    .update(knowledgeChunks)
    .set(data)
    .where(eq(knowledgeChunks.uploadBatchId, uploadBatchId));
}

export async function updateKnowledgeChunksByDocumentId(
  documentId: string,
  data: Partial<Pick<KnowledgeChunk, 'documentTitle' | 'category' | 'tags'>>
): Promise<void> {
  const db = await getDb();
  await db
    .update(knowledgeChunks)
    .set(data)
    .where(eq(knowledgeChunks.documentId, documentId));
}

/**
 * 更新上傳歷史
 */
export async function updateKnowledgeUploadHistoryByBatchId(
  uploadBatchId: string,
  data: Partial<Pick<KnowledgeUploadHistory, 'documentTitle'>>
): Promise<void> {
  const db = await getDb();
  await db
    .update(knowledgeUploadHistory)
    .set(data)
    .where(eq(knowledgeUploadHistory.uploadBatchId, uploadBatchId));
}

/**
 * 刪除所有該 uploadBatchId 的 chunks
 */
export async function deleteKnowledgeChunksByBatchId(uploadBatchId: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(knowledgeChunks)
    .where(eq(knowledgeChunks.uploadBatchId, uploadBatchId));
}

/**
 * 刪除上傳歷史
 */
export async function deleteKnowledgeUploadHistoryByBatchId(uploadBatchId: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.uploadBatchId, uploadBatchId));
}

// ==================== 學習資源管理 ====================

/**
 * 創建師資
 */
export async function createTeacher(data: {
  name: string;
  aliases?: string;
  education?: string;
  experience?: string;
  specialties?: string;
  categories?: string;
  introduction?: string;
  photoUrl?: string;
  sourceUrl?: string;
}): Promise<Teacher> {
  const db = await getDb();
  const [result] = await db.insert(teachers).values(data).returning();
  return result;
}

/**
 * 更新師資
 */
export async function updateTeacher(
  id: string,
  data: Partial<Omit<Teacher, "id" | "createdAt" | "updatedAt">>
): Promise<Teacher> {
  const db = await getDb();
  const [result] = await db
    .update(teachers)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(teachers.id, id))
    .returning();
  
  if (!result) {
    throw new Error("師資不存在");
  }
  
  return result;
}

/**
 * 刪除師資
 */
export async function deleteTeacher(id: string): Promise<void> {
  const db = await getDb();
  
  // 先刪除關聯
  // await db.delete(teacherBooks).where(eq(teacherBooks.teacherId, id));
  // await db.delete(teacherCourses).where(eq(teacherCourses.teacherId, id));
  
  // 再刪除師資
  await db.delete(teachers).where(eq(teachers.id, id));
}

/**
 * 創建書籍
 */
export async function createBook(
  data: {
    title: string;
    author?: string;
    category?: string;
    examType?: string;
    description?: string;
    tableOfContents?: string;
    coverImage?: string;
    productUrl?: string;
    sourceWebsite?: string;
  },
  teacherIds?: string[]
): Promise<Book> {
  const db = await getDb();
  const [result] = await db.insert(books).values(data).returning();
  
  // 建立師資關聯
  // if (teacherIds && teacherIds.length > 0) {
  //   await db.insert(teacherBooks).values(
  //     teacherIds.map((teacherId) => ({
  //       teacherId,
  //       bookId: result.id,
  //     }))
  //   );
  // }
  
  return result;
}

/**
 * 更新書籍
 */
export async function updateBook(
  id: string,
  data: Partial<Omit<Book, "id" | "createdAt" | "updatedAt">>,
  teacherIds?: string[]
): Promise<Book> {
  const db = await getDb();
  const [result] = await db
    .update(books)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(books.id, id))
    .returning();
  
  if (!result) {
    throw new Error("書籍不存在");
  }
  
  // 更新師資關聯
  // if (teacherIds !== undefined) {
  //   await db.delete(teacherBooks).where(eq(teacherBooks.bookId, id));
  //   if (teacherIds.length > 0) {
  //     await db.insert(teacherBooks).values(
  //       teacherIds.map((teacherId) => ({
  //         teacherId,
  //         bookId: id,
  //       }))
  //     );
  //   }
  // }
  
  return result;
}

/**
 * 刪除書籍
 */
export async function deleteBook(id: string): Promise<void> {
  const db = await getDb();
  
  // 先刪除關聯
  // await db.delete(teacherBooks).where(eq(teacherBooks.bookId, id));
  
  // 再刪除書籍
  await db.delete(books).where(eq(books.id, id));
}

/**
 * 創建課程
 */
export async function createCourse(
  data: {
    title: string;
    instructor?: string;
    courseType?: "video" | "audio" | "live" | "recording";
    category?: string;
    examType?: string;
    targetAudience?: string;
    syllabus?: string;
    duration?: string;
    previewUrl?: string;
    productUrl?: string;
    sourceWebsite?: string;
  },
  teacherIds?: string[]
): Promise<Course> {
  const db = await getDb();
  const [result] = await db.insert(courses).values(data).returning();
  
  // 建立師資關聯
  // if (teacherIds && teacherIds.length > 0) {
  //   await db.insert(teacherCourses).values(
  //     teacherIds.map((teacherId) => ({
  //       teacherId,
  //       courseId: result.id,
  //     }))
  //   );
  // }
  
  return result;
}

/**
 * 更新課程
 */
export async function updateCourse(
  id: string,
  data: Partial<Omit<Course, "id" | "createdAt" | "updatedAt">>,
  teacherIds?: string[]
): Promise<Course> {
  const db = await getDb();
  const [result] = await db
    .update(courses)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(courses.id, id))
    .returning();
  
  if (!result) {
    throw new Error("課程不存在");
  }
  
  // 更新師資關聯
  // if (teacherIds !== undefined) {
  //   await db.delete(teacherCourses).where(eq(teacherCourses.courseId, id));
  //   if (teacherIds.length > 0) {
  //     await db.insert(teacherCourses).values(
  //       teacherIds.map((teacherId) => ({
  //         teacherId,
  //         courseId: id,
  //       }))
  //     );
  //   }
  // }
  
  return result;
}

/**
 * 刪除課程
 */
export async function deleteCourse(id: string): Promise<void> {
  const db = await getDb();
  
  // 先刪除關聯
  // await db.delete(teacherCourses).where(eq(teacherCourses.courseId, id));
  
  // 再刪除課程
  await db.delete(courses).where(eq(courses.id, id));
}

/**
 * 即時提交單題答案（支援標記功能）
 */
export async function submitPracticeAnswer(data: {
  practiceRecordId: number;
  questionId: number;
  userAnswer: string;
  isMarked: boolean;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 檢查是否已有該題的答案記錄
  const [existing] = await db
    .select()
    .from(practiceAnswers)
    .where(
      and(
        eq(practiceAnswers.practiceRecordId, data.practiceRecordId),
        eq(practiceAnswers.questionId, data.questionId)
      )
    )
    .limit(1);

  if (existing) {
    // 更新現有記錄
    await db
      .update(practiceAnswers)
      .set({
        userAnswer: data.userAnswer,
        isMarked: data.isMarked ? 1 : 0,
      })
      .where(eq(practiceAnswers.id, existing.id));
    
    return existing.id;
  } else {
    // 創建新記錄
    const [result] = await db.insert(practiceAnswers).values({
      practiceRecordId: data.practiceRecordId,
      questionId: data.questionId,
      userAnswer: data.userAnswer,
      isMarked: data.isMarked ? 1 : 0,
      isCorrect: 0, // 暫時設為 0，完成考試時再計算
      score: 0,
    });
    
    return result.insertId;
  }
}

/**
 * 完成考試（計算分數）
 */
export async function completePracticeRecord(recordId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 獲取練習記錄
  const [record] = await db
    .select()
    .from(practiceRecords)
    .where(eq(practiceRecords.id, recordId))
    .limit(1);

  if (!record) {
    throw new Error("Practice record not found");
  }

  // 獲取考卷的所有題目
  const questions = await getPracticeExamQuestions(record.practiceExamId);

  // 獲取所有答案記錄
  const answers = await db
    .select()
    .from(practiceAnswers)
    .where(eq(practiceAnswers.practiceRecordId, recordId));

  // 計算作答統計（不計算分數，因為沒有正確答案）
  const answeredCount = answers.length;
  const unansweredCount = questions.length - answers.length;

  // 不再計算答對/答錯，因為考題沒有提供答案
  // 只記錄作答統計

  // 更新練習記錄
  await db
    .update(practiceRecords)
    .set({
      endTime: new Date(),
      userScore: 0, // 不計算分數
      status: "completed",
    })
    .where(eq(practiceRecords.id, recordId));

  return {
    recordId,
    answeredCount,
    unansweredCount,
    totalQuestions: questions.length,
  };
}

/**
 * 獲取練習記錄的答案列表
 */
export async function getPracticeAnswers(recordId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const answers = await db
    .select()
    .from(practiceAnswers)
    .where(eq(practiceAnswers.practiceRecordId, recordId));

  return answers;
}


/**
 * 獲取所有考題（不限制 subjectId，用於考卷題目選擇器）
 */
export async function getAllExamQuestions(options: {
  status?: "pending" | "approved" | "rejected";
  subject?: string;
  year?: number;
  questionType?: "single_choice" | "multiple_choice" | "essay" | "fill_blank";
  searchKeyword?: string;
  limit?: number;
  offset?: number;
}) {
  try {
    const db = await getDb();
    if (!db) {
      throw new Error("Database not available");
    }

    console.log("[getAllExamQuestions] Starting query with options:", options);

    // 簡化版：直接返回所有考題，不篩選
    const results = await db
      .select()
      .from(examQuestions)
      .orderBy(desc(examQuestions.createdAt))
      .limit(options.limit || 100)
      .offset(options.offset || 0);

    console.log("[getAllExamQuestions] Query successful, returned", results.length, "questions");
    return results;
  } catch (error) {
    console.error("[getAllExamQuestions] Error:", error);
    throw error;
  }
}


/**
 * 根據 ID 列表獲取題目（用於批次審核後檢查）
 */
export async function getQuestionsByIds(ids: number[]) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const results = await db
    .select()
    .from(questionBank)
    .where(sql`${questionBank.id} IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)})`);

  return results;
}

/**
 * 根據 PDF ID 獲取所有題目
 */
export async function getQuestionsByPdfId(pdfId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 先查詢 PDF 的分類
  const pdf = await getKnowledgeBasePdfById(pdfId);
  if (!pdf) {
    throw new Error("PDF not found");
  }

  // 根據分類查詢不同的表
  if (pdf.category === 'exam') {
    // JSON 導入的題目，查詢 examQuestions 表
    const results = await db
      .select()
      .from(examQuestions)
      .where(eq(examQuestions.pdfId, pdfId));
    return results;
  } else {
    // PDF 拆解的題目，查詢 questionBank 表
    const results = await db
      .select()
      .from(questionBank)
      .where(eq(questionBank.pdfId, pdfId));
    return results;
  }
}

/**
 * 根據 ID 獲取 PDF 資訊
 */
export async function getPdfById(pdfId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const [result] = await db
    .select()
    .from(knowledgeBasePdfs)
    .where(eq(knowledgeBasePdfs.id, pdfId));

  return result;
}

/**
 * 根據 PDF ID 獲取考卷（檢查是否已創建）
 */
export async function getPracticeExamByPdfId(pdfId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 使用 title 或 description 來匹配（因為沒有直接的 pdfId 欄位）
  // 這裡假設考卷的 title 與 PDF 的 title 相同
  const pdf = await getPdfById(pdfId);
  if (!pdf) return null;

  const [result] = await db
    .select()
    .from(practiceExams)
    .where(eq(practiceExams.title, pdf.title));

  return result;
}

// ==================== 錯題本操作 ====================

/**
 * 記錄錯題（如果已存在則增加錯誤次數）
 */
export async function recordWrongQuestion(data: {
  userId: number;
  questionId: number;
  practiceRecordId?: number;
  userAnswer: string;
  correctAnswer: string;
}) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 檢查是否已存在該錯題（active 狀態）
  const [existing] = await db
    .select()
    .from(wrongQuestions)
    .where(
      and(
        eq(wrongQuestions.userId, data.userId),
        eq(wrongQuestions.questionId, data.questionId),
        eq(wrongQuestions.status, "active")
      )
    )
    .limit(1);

  if (existing) {
    // 已存在，增加錯誤次數
    await db
      .update(wrongQuestions)
      .set({
        wrongCount: existing.wrongCount + 1,
        userAnswer: data.userAnswer, // 更新最新的錯誤答案
        updatedAt: new Date(),
      })
      .where(eq(wrongQuestions.id, existing.id));
    
    return existing.id;
  } else {
    // 不存在，新增錯題記錄
    const [result] = await db
      .insert(wrongQuestions)
      .values({
        userId: data.userId,
        questionId: data.questionId,
        practiceRecordId: data.practiceRecordId,
        userAnswer: data.userAnswer,
        correctAnswer: data.correctAnswer,
        wrongCount: 1,
        status: "active",
      });
    
    return result.insertId;
  }
}

/**
 * 查詢用戶的錯題列表
 */
export async function getWrongQuestions(
  userId: number,
  status?: "active" | "archived"
) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  const conditions = [eq(wrongQuestions.userId, userId)];
  if (status) {
    conditions.push(eq(wrongQuestions.status, status));
  }

  // 查詢錯題並關聯題目詳情
  const results = await db
    .select({
      id: wrongQuestions.id,
      questionId: wrongQuestions.questionId,
      practiceRecordId: wrongQuestions.practiceRecordId,
      userAnswer: wrongQuestions.userAnswer,
      correctAnswer: wrongQuestions.correctAnswer,
      wrongCount: wrongQuestions.wrongCount,
      status: wrongQuestions.status,
      createdAt: wrongQuestions.createdAt,
      updatedAt: wrongQuestions.updatedAt,
      // 題目詳情
      question: questionBank.question,
      questionType: questionBank.type,
      options: questionBank.options,
      explanation: questionBank.explanation,
      questionAnalysis: questionBank.questionAnalysis,
      keyPoints: questionBank.keyPoints,
      category: questionBank.category,
      subject: questionBank.subject,
    })
    .from(wrongQuestions)
    .leftJoin(questionBank, eq(wrongQuestions.questionId, questionBank.id))
    .where(and(...conditions))
    .orderBy(desc(wrongQuestions.updatedAt));

  return results;
}

/**
 * 標記錯題為已學會（移到封存區）
 */
export async function markWrongQuestionAsLearned(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .update(wrongQuestions)
    .set({
      status: "archived",
      updatedAt: new Date(),
    })
    .where(and(eq(wrongQuestions.id, id), eq(wrongQuestions.userId, userId)));
}

/**
 * 刪除錯題
 */
export async function deleteWrongQuestion(id: number, userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  await db
    .delete(wrongQuestions)
    .where(and(eq(wrongQuestions.id, id), eq(wrongQuestions.userId, userId)));
}

/**
 * 批次刪除錯題
 */
export async function batchDeleteWrongQuestions(ids: number[], userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  if (ids.length === 0) return;
  await db
    .delete(wrongQuestions)
    .where(and(inArray(wrongQuestions.id, ids), eq(wrongQuestions.userId, userId)));
}

/**
 * 清除所有錯題
 */
export async function clearAllWrongQuestions(userId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .delete(wrongQuestions)
    .where(eq(wrongQuestions.userId, userId));
}

/**
 * 獲取錯題統計
 */
export async function getWrongQuestionStats(userId: number) {
  const db = await getDb();
  if (!db) {
    throw new Error("Database not available");
  }

  // 活躍錯題數量
  const [activeResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(wrongQuestions)
    .where(
      and(eq(wrongQuestions.userId, userId), eq(wrongQuestions.status, "active"))
    );

  // 封存錯題數量
  const [archivedResult] = await db
    .select({ count: sql<number>`count(*)` })
    .from(wrongQuestions)
    .where(
      and(
        eq(wrongQuestions.userId, userId),
        eq(wrongQuestions.status, "archived")
      )
    );

  // 總錯誤次數
  const [totalWrongCountResult] = await db
    .select({ total: sql<number>`sum(${wrongQuestions.wrongCount})` })
    .from(wrongQuestions)
    .where(eq(wrongQuestions.userId, userId));

  return {
    activeCount: activeResult?.count || 0,
    archivedCount: archivedResult?.count || 0,
    totalWrongCount: totalWrongCountResult?.total || 0,
  };
}


// ==================== 題組操作 ====================

/**
 * 創建題組
 */
export async function createQuestionGroup(data: {
  categoryId: number;
  subjectId: number;
  year?: number;
  stemContent: string;
  stemImages?: string[];
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionGroups).values({
    categoryId: data.categoryId,
    subjectId: data.subjectId,
    year: data.year,
    stemContent: data.stemContent,
    stemImages: data.stemImages || [],
  });

  return result.insertId;
}

/**
 * 根據共同內容查找題組（避免重複創建）
 */
export async function findQuestionGroupByStemContent(stemContent: string) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(questionGroups)
    .where(eq(questionGroups.stemContent, stemContent))
    .limit(1);

  return results[0] || null;
}

/**
 * 獲取題組詳情（包含所有子題目）
 */
export async function getQuestionGroupWithQuestions(groupId: number) {
  const db = await getDb();
  if (!db) return null;

  // 獲取題組資訊
  const group = await db
    .select()
    .from(questionGroups)
    .where(eq(questionGroups.id, groupId))
    .limit(1);

  if (!group[0]) return null;

  // 獲取子題目
  const questions = await db
    .select()
    .from(questionBank)
    .where(eq(questionBank.groupId, groupId))
    .orderBy(asc(questionBank.subQuestionNumber));

  return {
    ...group[0],
    questions,
  };
}

/**
 * 儲存題目到題目庫（支援題組）
 */
export async function saveQuestionToBankWithGroup(data: {
  question: string;
  type: "multiple_choice" | "short_answer" | "essay";
  options: { A: string; B: string; C: string; D: string; E: string };
  correctAnswer: string;
  explanation: string;
  category: string;
  tags: string[];
  difficulty: "easy" | "medium" | "hard";
  createdBy: number;
  groupId?: number; // 題組 ID（可選）
  subQuestionNumber?: number; // 小題編號（可選）
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionBank).values({
    question: data.question,
    type: data.type,
    optionA: data.options.A,
    optionB: data.options.B,
    optionC: data.options.C,
    optionD: data.options.D,
    optionE: data.options.E,
    correctAnswer: data.correctAnswer,
    explanation: data.explanation,
    category: data.category,
    tags: data.tags,
    difficulty: data.difficulty,
    createdBy: data.createdBy,
    status: "pending",
    groupId: data.groupId,
    subQuestionNumber: data.subQuestionNumber,
  });

  return result.insertId;
}


// ==================== 題目學習對話記錄 ====================

/**
 * 創建或獲取學習對話記錄
 */
export async function getOrCreateLearningConversation(userId: number, questionId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 先查找是否已存在
  const existing = await db
    .select()
    .from(questionLearningConversations)
    .where(
      and(
        eq(questionLearningConversations.userId, userId),
        eq(questionLearningConversations.questionId, questionId)
      )
    )
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  // 不存在則創建新的
  const [result] = await db.insert(questionLearningConversations).values({
    userId,
    questionId,
    messages: [],
  });

  return {
    id: result.insertId,
    userId,
    questionId,
    messages: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

/**
 * 添加訊息到學習對話
 */
export async function addMessageToLearningConversation(
  conversationId: number,
  message: { role: "user" | "assistant"; content: string }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 獲取當前對話
  const conversation = await db
    .select()
    .from(questionLearningConversations)
    .where(eq(questionLearningConversations.id, conversationId))
    .limit(1);

  if (!conversation[0]) {
    throw new Error("Conversation not found");
  }

  // 添加新訊息
  const messages = conversation[0].messages || [];
  messages.push({
    ...message,
    timestamp: Date.now(),
  });

  // 更新資料庫
  await db
    .update(questionLearningConversations)
    .set({ messages })
    .where(eq(questionLearningConversations.id, conversationId));

  return messages;
}

/**
 * 獲取學習對話記錄
 */
export async function getLearningConversation(userId: number, questionId: number) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(questionLearningConversations)
    .where(
      and(
        eq(questionLearningConversations.userId, userId),
        eq(questionLearningConversations.questionId, questionId)
      )
    )
    .limit(1);

  return results[0] || null;
}

/**
 * 刪除學習對話記錄
 */
export async function deleteLearningConversation(userId: number, questionId: number) {
  const db = await getDb();
  if (!db) return;

  await db
    .delete(questionLearningConversations)
    .where(
      and(
        eq(questionLearningConversations.userId, userId),
        eq(questionLearningConversations.questionId, questionId)
      )
    );
}

/**
 * 搜尋學習對話記錄
 */
export async function searchLearningConversations(
  userId: number,
  keyword?: string,
  paperId?: number,
  timeRange?: "7days" | "30days" | "all",
  limit: number = 20,
  offset: number = 0
) {
  const db = await getDb();
  if (!db) return [];

  // 計算時間範圍
  let timeFilter;
  if (timeRange === "7days") {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    timeFilter = gte(questionLearningConversations.updatedAt, sevenDaysAgo);
  } else if (timeRange === "30days") {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    timeFilter = gte(questionLearningConversations.updatedAt, thirtyDaysAgo);
  }

  // 構建查詢條件
  const conditions = [eq(questionLearningConversations.userId, userId)];
  if (timeFilter) {
    conditions.push(timeFilter);
  }

  // 查詢對話記錄（關聯 questionBank 表）
  let query = db
    .select({
      id: questionLearningConversations.id,
      questionId: questionLearningConversations.questionId,
      messages: questionLearningConversations.messages,
      createdAt: questionLearningConversations.createdAt,
      updatedAt: questionLearningConversations.updatedAt,
      // 關聯題目資訊（從 questionBank 表）
      questionText: questionBank.question,
      questionNumberInPdf: questionBank.questionNumberInPdf,
      pdfId: questionBank.pdfId,
    })
    .from(questionLearningConversations)
    .leftJoin(
      questionBank,
      eq(questionLearningConversations.questionId, questionBank.id)
    )
    .where(and(...conditions))
    .orderBy(desc(questionLearningConversations.updatedAt))
    .limit(limit)
    .offset(offset);

  const results = await query;

  // 如果有關鍵字或考卷篩選，進行過濾
  let filteredResults = results;

  // 按考卷篩選
  if (paperId !== undefined) {
    filteredResults = filteredResults.filter((r) => r.pdfId === paperId);
  }

  // 按關鍵字搜尋（搜尋題目文字和對話內容）
  if (keyword) {
    const lowerKeyword = keyword.toLowerCase();
    filteredResults = filteredResults.filter((r) => {
      // 搜尋題目文字
      if (r.questionText && r.questionText.toLowerCase().includes(lowerKeyword)) {
        return true;
      }
      // 搜尋對話內容
      if (r.messages && Array.isArray(r.messages)) {
        return r.messages.some((msg: any) =>
          msg.content && msg.content.toLowerCase().includes(lowerKeyword)
        );
      }
      return false;
    });
  }

  // 計算對話次數並格式化結果
  return filteredResults.map((r) => ({
    id: r.id,
    questionId: r.questionId,
    questionText: r.questionText || "（題目已刪除）",
    questionNumber: r.questionNumberInPdf || "?",
    messageCount: Array.isArray(r.messages) ? r.messages.length : 0,
    lastMessageTime: r.updatedAt,
    createdAt: r.createdAt,
    pdfId: r.pdfId,
  }));
}

/**
 * 獲取討論過的考卷列表（按考卷分組）
 */
export async function getDiscussedExams(userId: number) {
  const db = await getDb();
  if (!db) return [];

  // 查詢所有對話記錄，關聯題目和考卷
  const results = await db
    .select({
      conversationId: questionLearningConversations.id,
      questionId: questionLearningConversations.questionId,
      updatedAt: questionLearningConversations.updatedAt,
      // 題目資訊
      questionText: questionBank.question,
      // 考卷資訊（通過 practice_exam_questions 關聯）
      practiceExamId: practiceExamQuestions.practiceExamId,
    })
    .from(questionLearningConversations)
    .leftJoin(
      questionBank,
      eq(questionLearningConversations.questionId, questionBank.id)
    )
    .leftJoin(
      practiceExamQuestions,
      eq(questionBank.id, practiceExamQuestions.questionId)
    )
    .where(eq(questionLearningConversations.userId, userId))
    .orderBy(desc(questionLearningConversations.updatedAt));

  // 按考卷分組
  const examMap = new Map<number, {
    examId: number;
    questionCount: number;
    lastDiscussedAt: Date;
    conversationIds: number[];
  }>();

  for (const row of results) {
    if (!row.practiceExamId) continue; // 跳過沒有考卷的題目

    const existing = examMap.get(row.practiceExamId);
    if (existing) {
      existing.questionCount++;
      existing.conversationIds.push(row.conversationId);
      if (row.updatedAt > existing.lastDiscussedAt) {
        existing.lastDiscussedAt = row.updatedAt;
      }
    } else {
      examMap.set(row.practiceExamId, {
        examId: row.practiceExamId,
        questionCount: 1,
        lastDiscussedAt: row.updatedAt,
        conversationIds: [row.conversationId],
      });
    }
  }

  // 獲取考卷詳細資訊
  const examIds = Array.from(examMap.keys());
  if (examIds.length === 0) return [];

  const exams = await db
    .select()
    .from(practiceExams)
    .where(inArray(practiceExams.id, examIds));

  // 組合結果
  return exams.map((exam) => {
    const stats = examMap.get(exam.id)!;
    return {
      examId: exam.id,
      examTitle: exam.title,
      examSubject: exam.subject,
      examYear: exam.year,
      questionCount: stats.questionCount,
      lastDiscussedAt: stats.lastDiscussedAt,
    };
  }).sort((a, b) => b.lastDiscussedAt.getTime() - a.lastDiscussedAt.getTime());
}

/**
 * 獲取特定考卷的對話列表
 */
export async function getExamConversations(
  userId: number,
  examId: number
) {
  const db = await getDb();
  if (!db) return [];

  // 查詢該考卷的所有題目 ID
  const examQuestions = await db
    .select({ questionId: practiceExamQuestions.questionId })
    .from(practiceExamQuestions)
    .where(eq(practiceExamQuestions.practiceExamId, examId));

  const questionIds = examQuestions.map((q) => q.questionId);
  if (questionIds.length === 0) return [];

  // 查詢這些題目的對話記錄
  const conversations = await db
    .select({
      id: questionLearningConversations.id,
      questionId: questionLearningConversations.questionId,
      messages: questionLearningConversations.messages,
      notes: questionLearningConversations.notes,
      label: questionLearningConversations.label,
      createdAt: questionLearningConversations.createdAt,
      updatedAt: questionLearningConversations.updatedAt,
      // 題目資訊
      questionText: questionBank.question,
      questionNumber: questionBank.questionNumberInPdf,
    })
    .from(questionLearningConversations)
    .leftJoin(
      questionBank,
      eq(questionLearningConversations.questionId, questionBank.id)
    )
    .where(
      and(
        eq(questionLearningConversations.userId, userId),
        inArray(questionLearningConversations.questionId, questionIds)
      )
    )
    .orderBy(desc(questionLearningConversations.updatedAt));

  // 格式化結果
  return conversations.map((c) => ({
    id: c.id,
    questionId: c.questionId,
    questionText: c.questionText || "（題目已刪除）",
    questionNumber: c.questionNumber || "?",
    messageCount: Array.isArray(c.messages) ? c.messages.length : 0,
    hasNotes: !!c.notes,
    label: c.label || "none",
    lastMessageTime: c.updatedAt,
    createdAt: c.createdAt,
  }));
}

/**
 * 更新學習對話記錄的訊息（替換所有訊息）
 */
export async function updateLearningConversationMessages(
  conversationId: number,
  messages: Array<{ role: string; content: string }>
) {
  const db = await getDb();
  if (!db) return null;

  const updated = await db
    .update(questionLearningConversations)
    .set({
      messages: messages as any,
      updatedAt: new Date(),
    })
    .where(eq(questionLearningConversations.id, conversationId));

  return updated;
}

/**
 * 根據 ID 獲取學習對話記錄
 */
export async function getLearningConversationById(conversationId: number) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(questionLearningConversations)
    .where(eq(questionLearningConversations.id, conversationId))
    .limit(1);

  return results[0] || null;
}

/**
 * 更新學習對話的筆記
 */
export async function updateLearningConversationNotes(
  conversationId: number,
  notes: string | null
) {
  const db = await getDb();
  if (!db) return null;

  const updated = await db
    .update(questionLearningConversations)
    .set({
      notes,
      updatedAt: new Date(),
    })
    .where(eq(questionLearningConversations.id, conversationId));

  return updated;
}

/**
 * 更新學習對話的標籤
 */
export async function updateLearningConversationLabel(
  conversationId: number,
  label: "none" | "understood" | "review" | "important"
) {
  const db = await getDb();
  if (!db) return null;

  const updated = await db
    .update(questionLearningConversations)
    .set({
      label,
      updatedAt: new Date(),
    })
    .where(eq(questionLearningConversations.id, conversationId));

  return updated;
}

/**
 * 根據 ID 刪除學習對話記錄
 */
export async function deleteLearningConversationById(conversationId: number) {
  const db = await getDb();
  if (!db) return;

  await db
    .delete(questionLearningConversations)
    .where(eq(questionLearningConversations.id, conversationId));
}


// ==================== 外部資源搜尋按鈕操作 ====================

/**
 * 獲取所有啟用的外部搜尋按鈕（按排序順序）
 */
export async function getActiveExternalSearchButtons() {
  const db = await getDb();
  if (!db) return [];

  const results = await db
    .select()
    .from(externalSearchButtons)
    .where(eq(externalSearchButtons.isActive, "true"))
    .orderBy(asc(externalSearchButtons.order));

  return results;
}

/**
 * 獲取所有外部搜尋按鈕（管理員用）
 */
export async function getAllExternalSearchButtons() {
  const db = await getDb();
  if (!db) return [];

  const results = await db
    .select()
    .from(externalSearchButtons)
    .orderBy(asc(externalSearchButtons.order));

  return results;
}

/**
 * 創建外部搜尋按鈕
 */
export async function createExternalSearchButton(
  button: InsertExternalSearchButton
) {
  const db = await getDb();
  if (!db) return null;

  const result = await db.insert(externalSearchButtons).values(button);

  return result;
}

/**
 * 更新外部搜尋按鈕
 */
export async function updateExternalSearchButton(
  id: number,
  updates: Partial<InsertExternalSearchButton>
) {
  const db = await getDb();
  if (!db) return null;

  const result = await db
    .update(externalSearchButtons)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(eq(externalSearchButtons.id, id));

  return result;
}

/**
 * 刪除外部搜尋按鈕
 */
export async function deleteExternalSearchButton(id: number) {
  const db = await getDb();
  if (!db) return;

  await db.delete(externalSearchButtons).where(eq(externalSearchButtons.id, id));
}

/**
 * 批量更新按鈕排序
 */
export async function updateButtonsOrder(
  updates: Array<{ id: number; order: number }>
) {
  const db = await getDb();
  if (!db) return;

  // 使用事務批量更新
  for (const update of updates) {
    await db
      .update(externalSearchButtons)
      .set({ order: update.order, updatedAt: new Date() })
      .where(eq(externalSearchButtons.id, update.id));
  }
}

/**
 * 根據 ID 獲取外部搜尋按鈕
 */
export async function getExternalSearchButtonById(id: number) {
  const db = await getDb();
  if (!db) return null;

  const results = await db
    .select()
    .from(externalSearchButtons)
    .where(eq(externalSearchButtons.id, id))
    .limit(1);

  return results[0] || null;
}


/**
 * 獲取所有知識庫標籤（從 knowledge_base_pdfs 表中提取）
 */
export async function getAllKnowledgeBaseTags(): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];

  const pdfs = await db
    .select({ tags: knowledgeBasePdfs.tags })
    .from(knowledgeBasePdfs)
    .where(eq(knowledgeBasePdfs.type, "knowledge")); // 只查詢知識庫類型的 PDF

  // 提取所有標籤並去重
  const allTags = new Set<string>();
  for (const pdf of pdfs) {
    if (pdf.tags) {
      try {
        const tags = JSON.parse(pdf.tags) as string[];
        tags.forEach(tag => allTags.add(tag));
      } catch (error) {
        console.error("Failed to parse tags:", error);
      }
    }
  }

  return Array.from(allTags).sort(); // 排序後返回
}


// ==================== 知識庫分類管理 ====================

/**
 * 創建知識庫分類
 */
export async function createKnowledgeBaseCategory(data: InsertKnowledgeBaseCategory) {
  const db = await getDb();
  const result = await db.insert(knowledgeBaseCategories).values(data);
  return result[0].insertId;
}

/**
 * 獲取用戶的所有知識庫分類
 */
export async function getKnowledgeBaseCategoriesByUserId(userId: number): Promise<KnowledgeBaseCategory[]> {
  const db = await getDb();
  return await db
    .select()
    .from(knowledgeBaseCategories)
    .where(eq(knowledgeBaseCategories.userId, userId))
    .orderBy(desc(knowledgeBaseCategories.createdAt));
}

/**
 * 根據 ID 獲取知識庫分類
 */
export async function getKnowledgeBaseCategoryById(id: number): Promise<KnowledgeBaseCategory | null> {
  const db = await getDb();
  const results = await db
    .select()
    .from(knowledgeBaseCategories)
    .where(eq(knowledgeBaseCategories.id, id))
    .limit(1);
  return results[0] || null;
}

/**
 * 更新知識庫分類
 */
export async function updateKnowledgeBaseCategory(id: number, data: Partial<InsertKnowledgeBaseCategory>) {
  const db = await getDb();
  await db
    .update(knowledgeBaseCategories)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(knowledgeBaseCategories.id, id));
}

/**
 * 刪除知識庫分類
 */
export async function deleteKnowledgeBaseCategory(id: number) {
  const db = await getDb();
  await db
    .delete(knowledgeBaseCategories)
    .where(eq(knowledgeBaseCategories.id, id));
}



/**
 * 獲取知識庫上傳歷史（根據 ID）
 */
export async function getKnowledgeUploadHistoryById(id: number): Promise<KnowledgeUploadHistory | undefined> {
  const db = await getDb();
  const [history] = await db
    .select()
    .from(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.id, id))
    .limit(1);
  return history;
}

/**
 * 更新知識庫上傳歷史
 */
export async function updateKnowledgeUploadHistory(id: number, data: Partial<InsertKnowledgeUploadHistory>) {
  const db = await getDb();
  await db
    .update(knowledgeUploadHistory)
    .set(data)
    .where(eq(knowledgeUploadHistory.id, id));
}

/**
 * 刪除知識庫上傳歷史（同時刪除相關的 chunks）
 */
export async function deleteKnowledgeUploadHistory(id: number) {
  const db = await getDb();
  
  // 先獲取 uploadBatchId
  const history = await db
    .select()
    .from(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.id, id))
    .limit(1);
  
  if (history.length === 0) {
    return;
  }
  
  const uploadBatchId = history[0].uploadBatchId;
  
  // 刪除相關的 chunks
  await db
    .delete(knowledgeChunks)
    .where(eq(knowledgeChunks.uploadBatchId, uploadBatchId));
  
  // 刪除上傳歷史記錄
  await db
    .delete(knowledgeUploadHistory)
    .where(eq(knowledgeUploadHistory.id, id));
}

/**
 * 獲取分類下的所有文檔片段
 */
/**
 * 獲取分類下的所有文檔片段（根據分類名稱）
 */
export async function getKnowledgeChunksByCategory(
  categoryName: string
): Promise<KnowledgeChunk[]> {
  const db = await getDb();
  
  // 直接查詢 knowledgeChunks 表中 category 欄位等於 categoryName 的所有 chunks
  const chunks = await db
    .select()
    .from(knowledgeChunks)
    .where(eq(knowledgeChunks.category, categoryName))
    .orderBy(desc(knowledgeChunks.createdAt));
  
  return chunks;
}

/**
 * 取得指定分類下所有不重複的文件（documentId + documentTitle）
 * 用於生成學習大綱時依照實際文件章節
 */
export async function getDistinctDocumentsByCategory(
  categoryName: string
): Promise<{ documentId: string; documentTitle: string }[]> {
  const db = await getDb();
  
  const results = await db
    .selectDistinct({
      documentId: knowledgeChunks.documentId,
      documentTitle: knowledgeChunks.documentTitle,
    })
    .from(knowledgeChunks)
    .where(
      and(
        eq(knowledgeChunks.category, categoryName),
        isNotNull(knowledgeChunks.documentId),
        isNotNull(knowledgeChunks.documentTitle)
      )
    )
    .orderBy(asc(knowledgeChunks.documentId));
  
  // 過濾測試文件（documentId 以 'test-' 開頭）並去除重複標題
  const filtered = results.filter(r => r.documentId && r.documentTitle && !r.documentId.startsWith('test-'));
  
  // 去除重複標題（保留第一個出現的）
  const seenTitles = new Set<string>();
  const deduplicated = filtered.filter(r => {
    const cleanedTitle = (r.documentTitle || '').replace(/^\d+_講義_/, '').replace(/^\d+_/, '').trim();
    if (seenTitles.has(cleanedTitle)) return false;
    seenTitles.add(cleanedTitle);
    return true;
  });
  
  return deduplicated as { documentId: string; documentTitle: string }[];
}

export async function getKnowledgeChunksByCategoryId(
  userId: number,
  categoryId: number
): Promise<KnowledgeChunk[]> {
  const db = await getDb();
  
  // 先獲取該分類下的所有上傳記錄
  const histories = await db
    .select()
    .from(knowledgeUploadHistory)
    .where(
      and(
        eq(knowledgeUploadHistory.userId, userId),
        eq(knowledgeUploadHistory.categoryId, categoryId)
      )
    );
  
  if (histories.length === 0) {
    return [];
  }
  
  // 獲取所有 uploadBatchId
  const uploadBatchIds = histories.map(h => h.uploadBatchId);
  
  // 查詢所有相關的 chunks
  const chunks = await db
    .select()
    .from(knowledgeChunks)
    .where(
      and(
        eq(knowledgeChunks.userId, userId),
        inArray(knowledgeChunks.uploadBatchId, uploadBatchIds)
      )
    )
    .orderBy(desc(knowledgeChunks.createdAt));
  
  return chunks;
}


// ==================== 知識庫學習系統 ====================

/**
 * 獲取所有有文檔的分類（用於類科列表）
 * 直接從 knowledgeChunks 表中獲取所有不同的 category 值
 * 優先顯示管理員（owner）上傳的知識庫，若當前用戶不是管理員則合併顯示
 */
export async function getKnowledgeCategoriesWithDocuments(userId: number, excludeLearningMaterial: boolean = false) {
  const database = await getDb();
  
  // 獲取所有分類資料（從 pdfCategories 表）——用 Drizzle sql template 執行原始查詢避免 ENUM 解析問題
  let allCategories: Array<{id: number, name: string, displayName: string, description: string|null, color: string|null, isActive: string, isPublic: string}> = [];
  try {
    const rows = await database.execute(sql`SELECT id, name, displayName, description, color, isActive, isPublic FROM pdf_categories WHERE isActive = 'true'`);
    allCategories = (rows[0] as any[]) as typeof allCategories;
    console.log('[getKnowledgeCategoriesWithDocuments] raw SQL ok, categories:', allCategories.map(c => ({name: c.displayName, isPublic: c.isPublic})));
  } catch (e) {
    console.error('[getKnowledgeCategoriesWithDocuments] raw SQL error:', e);
    // fallback: try Drizzle ORM
    const fallback = await database.select().from(pdfCategories).where(eq(pdfCategories.isActive, 'true')).catch(() => []);
    allCategories = fallback.map(c => ({ id: c.id, name: c.name, displayName: c.displayName, description: c.description ?? null, color: c.color ?? null, isActive: String(c.isActive), isPublic: String(c.isPublic) }));
  }
  
  // 建立分類名稱到分類資料的映射
  const categoryDataMap = new Map<string, typeof allCategories[0]>();
  for (const cat of allCategories) {
    categoryDataMap.set(cat.displayName, cat);
  }
  
  // 取得所有管理員的 userId（多重 fallback 策略）
  let adminUserIds: number[] = [];
  try {
    // 策略1：用 OWNER_OPEN_ID 查詢
    if (ENV.ownerOpenId) {
      const ownerRows = await database.execute(sql`SELECT id FROM users WHERE openId = ${ENV.ownerOpenId} LIMIT 1`);
      const ownerArr = (ownerRows[0] as any[]) as Array<{id: number}>;
      if (ownerArr.length > 0) {
        adminUserIds.push(ownerArr[0].id);
      }
      console.log('[getKnowledgeCategoriesWithDocuments] ownerOpenId:', ENV.ownerOpenId, '=> found:', adminUserIds);
    }
    // 策略2：查詢所有 role='admin' 的用戶（確保正式環境也能找到管理員）
    const adminRows = await database.execute(sql`SELECT id FROM users WHERE role = 'admin'`);
    const adminArr = (adminRows[0] as any[]) as Array<{id: number}>;
    for (const row of adminArr) {
      if (!adminUserIds.includes(row.id)) adminUserIds.push(row.id);
    }
    console.log('[getKnowledgeCategoriesWithDocuments] adminUserIds (combined):', adminUserIds);
  } catch (e) {
    console.error('[getKnowledgeCategoriesWithDocuments] adminUserIds query error:', e);
    // fallback: Drizzle ORM
    try {
      const adminUsers = await database.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      adminUserIds = adminUsers.map(u => u.id);
    } catch {}
  }
  const ownerUserId = adminUserIds.length > 0 ? adminUserIds[0] : null;
  
  // 决定要查詢哪些 userId：管理員上傳的資料對所有人可見
  // 若當前用戶就是管理員，只查一次；否則合並所有管理員和當前用戶的資料
  const queryUserIds: number[] = [userId];
  for (const adminId of adminUserIds) {
    if (!queryUserIds.includes(adminId)) {
      queryUserIds.push(adminId);
    }
  }
  console.log('[getKnowledgeCategoriesWithDocuments] final queryUserIds:', queryUserIds);
  
  // 獲取所有不同的 category 値（從 knowledgeChunks 表）——用 Drizzle sql template 避免 inArray 問題
  let chunks: Array<{category: string|null, uploadBatchId: string|null, createdAt: Date}> = [];
  try {
    const idList = queryUserIds.join(',');
    const excludeClause = excludeLearningMaterial ? ` AND (documentType IS NULL OR documentType != 'learning_material')` : '';
    const chunkRows = await database.execute(sql.raw(`SELECT category, uploadBatchId, createdAt FROM knowledge_chunks WHERE userId IN (${idList})${excludeClause} ORDER BY createdAt DESC`));
    chunks = (chunkRows[0] as any[]) as typeof chunks;
    console.log('[getKnowledgeCategoriesWithDocuments] chunks found:', chunks.length);
  } catch (e) {
    console.error('[getKnowledgeCategoriesWithDocuments] chunks query error:', e);
    // fallback: Drizzle ORM
    chunks = await database
      .select({ category: knowledgeChunks.category, uploadBatchId: knowledgeChunks.uploadBatchId, createdAt: knowledgeChunks.createdAt })
      .from(knowledgeChunks)
      .where(inArray(knowledgeChunks.userId, queryUserIds))
      .orderBy(desc(knowledgeChunks.createdAt))
      .catch(() => []);
  }
  
  // 按 category 分組統計
  const categoryMap = new Map<string, {
    name: string;
    documentCount: number;
    lastUpdatedAt: Date;
    uploadBatchIds: Set<string>;
  }>();
  
  for (const chunk of chunks) {
    const category = chunk.category || "未分類";
    // 將 createdAt 轉為 Date 物件（資料庫回傳可能是字串）
    const chunkDate = chunk.createdAt instanceof Date ? chunk.createdAt : new Date(chunk.createdAt as any);
    
    if (!categoryMap.has(category)) {
      categoryMap.set(category, {
        name: category,
        documentCount: 0,
        lastUpdatedAt: chunkDate,
        uploadBatchIds: new Set(),
      });
    }
    
    const categoryData = categoryMap.get(category)!;
    if (chunk.uploadBatchId) {
      categoryData.uploadBatchIds.add(chunk.uploadBatchId);
    }
    
    // 更新最後更新時間
    if (chunkDate > categoryData.lastUpdatedAt) {
      categoryData.lastUpdatedAt = chunkDate;
    }
  }
  
  // 轉換為陣列並計算文檔數量
  const categories = Array.from(categoryMap.values()).map((cat) => {
    // 從 pdfCategories 表中獲取分類資料
    const categoryData = categoryDataMap.get(cat.name);
    
    // 對沒有 pdfCategories 記錄的科目，用名稱 hash 計算 id（與 getOrCreateKnowledgeLearningSession 一致）
    const nameHashId = cat.name.split('').reduce((hash: number, char: string) => {
      return ((hash << 5) - hash) + char.charCodeAt(0) | 0;
    }, 0);
    return {
      id: categoryData?.id || nameHashId, // 使用真實的 ID，如果沒有則使用名稱 hash（確保唯一性）
      name: categoryData?.name || cat.name,
      displayName: categoryData?.displayName || cat.name,
      originalCategory: cat.name, // knowledge_chunks.category 原始値，用於隱藏科目比對
      description: categoryData?.description || `${cat.name}相關知識庫`,
      color: categoryData?.color || getColorForCategory(cat.name),
      isPublic: categoryData?.isPublic || 'false', // 公開狀態
      documentCount: cat.uploadBatchIds.size, // 使用 uploadBatchId 的數量作為文檔數
      lastUpdatedAt: cat.lastUpdatedAt,
    };
  });
  
  // 按最後更新時間排序
  return categories.sort((a, b) => 
    b.lastUpdatedAt.getTime() - a.lastUpdatedAt.getTime()
  );
}

/**
 * 為不同的分類返回不同的顏色
 */
function getColorForCategory(category: string): string {
  const colors: Record<string, string> = {
    "管理學": "#3b82f6", // 藍色
    "會計": "#10b981", // 綠色
    "法律": "#f59e0b", // 橙色
    "統計": "#8b5cf6", // 紫色
    "經濟": "#ef4444", // 紅色
    "金融": "#06b6d4", // 青色
    "行銷": "#ec4899", // 粉紅色
    "資訊": "#6366f1", // 靈藍色
  };
  
  return colors[category] || "#6b7280"; // 預設灰色
}

/**
 * 獲取或創建學習會話
 */
export async function getOrCreateKnowledgeLearningSession(userId: number, category: string) {
  // 將分類名稱轉換為 hash 值作為 categoryId
  const categoryId = category.split('').reduce((hash, char) => {
    return ((hash << 5) - hash) + char.charCodeAt(0) | 0;
  }, 0);
  const db = await getDb();
  
  // 查找現有的活躍會話
  const [existingSession] = await db
    .select()
    .from(knowledgeLearningSessions)
    .where(
      and(
        eq(knowledgeLearningSessions.userId, userId),
        eq(knowledgeLearningSessions.categoryId, categoryId),
        eq(knowledgeLearningSessions.status, "active")
      )
    )
    .limit(1);
  
  const todayDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  
  if (existingSession) {
    // 如果日期不是今天，重置今日已用字元數
    if (existingSession.dailyDate !== todayDate) {
      await db
        .update(knowledgeLearningSessions)
        .set({ dailyCharsUsed: 0, dailyDate: todayDate, updatedAt: new Date() })
        .where(eq(knowledgeLearningSessions.id, existingSession.id));
      return { ...existingSession, dailyCharsUsed: 0, dailyDate: todayDate };
    }
    return existingSession;
  }
  
  // 創建新會話
  const [newSession] = await db
    .insert(knowledgeLearningSessions)
    .values({
      userId,
      categoryId,
      status: "active",
      messageCount: 0,
      totalChars: 0,
      segmentIndex: 1,
      dailyCharsUsed: 0,
      dailyDate: todayDate,
    })
    .$returningId();
  
  // 返回新創建的會話
  const [session] = await db
    .select()
    .from(knowledgeLearningSessions)
    .where(eq(knowledgeLearningSessions.id, newSession.id))
    .limit(1);
  
  return session;
}

/**
 * 用真實 categoryId（數字）查詢或建立知識庫學習會話（避免 hash 衝突）
 */
export async function getOrCreateKnowledgeLearningSessionById(userId: number, categoryId: number) {
  const db = await getDb();
  const todayDate = new Date().toISOString().slice(0, 10);

  const [existingSession] = await db
    .select()
    .from(knowledgeLearningSessions)
    .where(
      and(
        eq(knowledgeLearningSessions.userId, userId),
        eq(knowledgeLearningSessions.categoryId, categoryId),
        eq(knowledgeLearningSessions.status, "active")
      )
    )
    .limit(1);

  if (existingSession) {
    if (existingSession.dailyDate !== todayDate) {
      await db
        .update(knowledgeLearningSessions)
        .set({ dailyCharsUsed: 0, dailyDate: todayDate, updatedAt: new Date() })
        .where(eq(knowledgeLearningSessions.id, existingSession.id));
      return { ...existingSession, dailyCharsUsed: 0, dailyDate: todayDate };
    }
    return existingSession;
  }

  const [newSession] = await db
    .insert(knowledgeLearningSessions)
    .values({
      userId,
      categoryId,
      status: "active",
      messageCount: 0,
      totalChars: 0,
      segmentIndex: 1,
      dailyCharsUsed: 0,
      dailyDate: todayDate,
    })
    .$returningId();

  const [session] = await db
    .select()
    .from(knowledgeLearningSessions)
    .where(eq(knowledgeLearningSessions.id, newSession.id))
    .limit(1);

  return session;
}

/**
 * 添加學習訊息
 */
export async function addKnowledgeLearningMessage(
  sessionId: number,
  role: "user" | "assistant" | "system",
  content: string,
  sources?: Array<{
    documentId: string;
    documentTitle: string;
    chunkIndex: number;
    chunkText: string;
    similarity: number;
  }>
) {
  const db = await getDb();
  
  // 插入訊息
  await db.insert(knowledgeLearningMessages).values({
    sessionId,
    role,
    content,
    sources: sources ? JSON.stringify(sources) : null,
  });
  
  // 計算字元數
  const charCount = content.length;
  
  // 更新會話的訊息數量、最後訊息、累計字元數
  await db
    .update(knowledgeLearningSessions)
    .set({
      messageCount: sql`${knowledgeLearningSessions.messageCount} + 1`,
      lastMessage: role === "assistant" ? content.substring(0, 200) : undefined,
      totalChars: sql`${knowledgeLearningSessions.totalChars} + ${charCount}`,
      dailyCharsUsed: sql`${knowledgeLearningSessions.dailyCharsUsed} + ${charCount}`,
      updatedAt: new Date(),
    })
    .where(eq(knowledgeLearningSessions.id, sessionId));
}

/**
 * 獲取會話的所有訊息
 */
export async function getKnowledgeLearningMessages(sessionId: number) {
  const db = await getDb();
  
  return await db
    .select()
    .from(knowledgeLearningMessages)
    .where(eq(knowledgeLearningMessages.sessionId, sessionId))
    .orderBy(knowledgeLearningMessages.createdAt);
}

/**
 * 清除會話（刪除所有訊息並重置會話）
 */
export async function clearKnowledgeLearningSession(sessionId: number) {
  const db = await getDb();
  
  // 刪除所有訊息
  await db
    .delete(knowledgeLearningMessages)
    .where(eq(knowledgeLearningMessages.sessionId, sessionId));
  
  // 重置會話
  await db
    .update(knowledgeLearningSessions)
    .set({
      messageCount: 0,
      lastMessage: null,
      updatedAt: new Date(),
    })
    .where(eq(knowledgeLearningSessions.id, sessionId));
}

/**
 * 歸檔會話
 */
export async function archiveKnowledgeLearningSession(sessionId: number) {
  const db = await getDb();
  
  await db
    .update(knowledgeLearningSessions)
    .set({
      status: "archived",
      updatedAt: new Date(),
    })
    .where(eq(knowledgeLearningSessions.id, sessionId));
}


/**
 * RAG 向量搜尋：根據分類名稱搜尋最相關的知識庫 chunks
 */
export async function searchKnowledgeByCategory(
  userId: number,
  category: string,
  query: string,
  topK: number = 5
): Promise<Array<{
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  chunkText: string;
  similarity: number;
}>> {
  const db = await getDb();
  
  console.log("\n========== RAG 向量搜尋開始 ==========");
  console.log(`[搜尋參數] 用戶 ID: ${userId}, 分類: "${category}", 查詢: "${query}"`);
  
  // 取得管理員（owner）的 userId
  let ownerUserId: number | null = null;
  try {
    const ownerUserResult = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.openId, ENV.ownerOpenId))
      .limit(1);
    if (ownerUserResult.length > 0) {
      ownerUserId = ownerUserResult[0].id;
    }
  } catch (e) {
    // fallback
  }
  
  // 合併管理員和當前用戶的知識庫
  const queryUserIds: number[] = [userId];
  if (ownerUserId !== null && ownerUserId !== userId) {
    queryUserIds.push(ownerUserId);
  }
  
  // 獲取該分類下的所有 chunks
  const chunks = await db
    .select()
    .from(knowledgeChunks)
    .where(
      and(
        inArray(knowledgeChunks.userId, queryUserIds),
        eq(knowledgeChunks.category, category)
      )
    );
  
  console.log(`[資料庫狀態] 找到 ${chunks.length} 個知識片段`);
  
  if (chunks.length === 0) {
    console.log("[搜尋結果] 沒有找到任何知識片段");
    console.log("========================================\n");
    return [];
  }
  
  // 簡單的文字相似度計算（基於關鍵字匹配）
  // 在生產環境中，應該使用向量嵌入和餘弦相似度
  const queryLower = query.toLowerCase();
  
  // 改進的分詞邏輯：支援中文
  // 移除所有標點符號和問號，然後提取 2-4 字的子字串
  const cleanQuery = queryLower.replace(/[\s\?\!\。\,\，\？\！\、\；\：\「\」\『\』\（\）\(\)]/g, '');
  const queryKeywords = new Set<string>();
  
  // 提取 2-4 字的子字串作為關鍵字
  for (let len = 2; len <= Math.min(4, cleanQuery.length); len++) {
    for (let i = 0; i <= cleanQuery.length - len; i++) {
      const substring = cleanQuery.substring(i, i + len);
      queryKeywords.add(substring);
    }
  }
  
  const keywordsArray = Array.from(queryKeywords);
  console.log(`[關鍵字提取] 從查詢「${query}」中提取了 ${keywordsArray.length} 個關鍵字:`, keywordsArray.slice(0, 20));
  
  const chunksWithSimilarity = chunks.map(chunk => {
    const textLower = chunk.chunkText.toLowerCase();
    
    // 計算關鍵字匹配數量
    let matchCount = 0;
    for (const keyword of keywordsArray) {
      if (textLower.includes(keyword)) {
        matchCount++;
      }
    }
    
    // 計算相似度分數（0-1）
    const similarity = keywordsArray.length > 0 
      ? matchCount / keywordsArray.length 
      : 0;
    
    return {
      documentId: chunk.documentId || "",
      documentTitle: chunk.documentTitle || "未命名文檔",
      chunkIndex: chunk.chunkIndex,
      chunkText: chunk.chunkText,
      similarity,
    };
  });
  
  // 按相似度排序並返回前 topK 個
  // 設置最低相似度門檻，過濾掉相似度過低的片段
  const SIMILARITY_THRESHOLD = 0.3; // 30%
  const results = chunksWithSimilarity
    .filter(c => c.similarity >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);
  
  console.log(`[搜尋結果] 找到 ${results.length} 個相關片段（Top ${topK}）`);
  results.forEach((result, index) => {
    console.log(`\n  [${index + 1}] 相似度: ${(result.similarity * 100).toFixed(1)}%`);
    console.log(`      文檔: ${result.documentTitle}`);
    console.log(`      片段索引: ${result.chunkIndex}`);
    console.log(`      內容預覽: ${result.chunkText.substring(0, 100)}...`);
  });
  console.log("========================================\n");
  
  return results;
}

// ==================== AI 智能課堂學習進度管理 ====================

/**
 * 獲取用戶在某個分類下的所有學習進度
 */
export async function getLearningProgressByCategory(
  userId: number,
  categoryId: number
): Promise<LearningProgress[]> {
  const db = await getDb();
  return db
    .select()
    .from(learningProgress)
    .where(
      and(
        eq(learningProgress.userId, userId),
        eq(learningProgress.categoryId, categoryId)
      )
    )
    .orderBy(learningProgress.chapterIndex);
}

/**
 * 獲取或創建某個章節的學習進度記錄
 */
export async function getOrCreateChapterProgress(
  userId: number,
  categoryId: number,
  chapterIndex: number,
  chapterTitle: string
): Promise<LearningProgress> {
  const db = await getDb();
  
  // 先嘗試查詢現有記錄
  const existing = await db
    .select()
    .from(learningProgress)
    .where(
      and(
        eq(learningProgress.userId, userId),
        eq(learningProgress.categoryId, categoryId),
        eq(learningProgress.chapterIndex, chapterIndex)
      )
    )
    .limit(1);
  
  if (existing.length > 0) {
    return existing[0];
  }
  
  // 如果不存在，創建新記錄
  const [newProgress] = await db
    .insert(learningProgress)
    .values({
      userId,
      categoryId,
      chapterIndex,
      chapterTitle,
      status: "not_started",
      conversationData: null,
      quizScore: null,
      quizAttempts: 0,
    });
  
  // 返回新創建的記錄
  const [created] = await db
    .select()
    .from(learningProgress)
    .where(eq(learningProgress.id, newProgress.insertId));
  
  return created;
}

/**
 * 更新章節學習進度（對話記錄、狀態）
 */
export async function updateChapterProgress(
  progressId: number,
  updates: {
    status?: "not_started" | "in_progress" | "completed";
    conversationData?: any;
    quizScore?: number;
    quizAttempts?: number;
  }
): Promise<void> {
  const db = await getDb();
  await db
    .update(learningProgress)
    .set(updates)
    .where(eq(learningProgress.id, progressId));
}

/**
 * 刪除單筆學習進度
 */
export async function deleteLearningProgress(progressId: number, userId: number): Promise<void> {
  const db = await getDb();
  await db
    .delete(learningProgress)
    .where(
      and(
        eq(learningProgress.id, progressId),
        eq(learningProgress.userId, userId)
      )
    );
}

/**
 * 批次刪除學習進度
 */
export async function deleteLearningProgressBatch(progressIds: number[], userId: number): Promise<void> {
  const db = await getDb();
  for (const progressId of progressIds) {
    await db
      .delete(learningProgress)
      .where(
        and(
          eq(learningProgress.id, progressId),
          eq(learningProgress.userId, userId)
        )
      );
  }
}

/**
 * 清除某分類的所有學習進度
 */
export async function clearLearningProgressByCategory(userId: number, categoryId: number): Promise<void> {
  const db = await getDb();
  await db
    .delete(learningProgress)
    .where(
      and(
        eq(learningProgress.userId, userId),
        eq(learningProgress.categoryId, categoryId)
      )
    );
}

/**
 * 獲取用戶的整體學習統計
 */
export async function getUserLearningStats(userId: number): Promise<{
  totalChaptersCompleted: number;
  totalQuizzesTaken: number;
  averageQuizScore: number;
  totalStudyTimeMinutes: number;
}> {
  const db = await getDb();
  
  const allProgress = await db
    .select()
    .from(learningProgress)
    .where(eq(learningProgress.userId, userId));
  
  const totalChaptersCompleted = allProgress.filter(p => p.status === "completed").length;
  
  // 計算總測驗次數
  const totalQuizzesTaken = allProgress.reduce((sum, p) => sum + (p.quizAttempts || 0), 0);
  
  // 計算平均測驗分數（只計算有分數的章節）
  const chaptersWithScore = allProgress.filter(p => p.quizScore !== null);
  const averageQuizScore = chaptersWithScore.length > 0
    ? chaptersWithScore.reduce((sum, p) => sum + (p.quizScore || 0), 0) / chaptersWithScore.length
    : 0;
  
  // 計算總學習時長（目前使用 conversationData 長度作為估計）
  const totalStudyTimeMinutes = allProgress.reduce((sum, p) => {
    const conversationData = (p.conversationData as any) || [];
    return sum + Math.max(1, conversationData.length * 2); // 每輪對話估計 2 分鐘
  }, 0);
  
  return {
    totalChaptersCompleted,
    totalQuizzesTaken,
    averageQuizScore: Math.round(averageQuizScore),
    totalStudyTimeMinutes,
  };
}

// ==================== AI 智能課堂學習大綱操作 ====================

/**
 * 獲取用戶在某個分類下的學習大綱
 */
export async function getOutlineByCategory(userId: number, categoryId: number) {
  const db = await getDb();
  // 優先查詢共用大綱（userId=0 代表管理員生成的共用大綱）
  const [sharedOutline] = await db
    .select()
    .from(learningOutlines)
    .where(
      and(
        eq(learningOutlines.userId, 0),
        eq(learningOutlines.categoryId, categoryId)
      )
    )
    .limit(1);
  if (sharedOutline) return sharedOutline;
  
  // 向下相容：查詢用戶自己的大綱
  const [outline] = await db
    .select()
    .from(learningOutlines)
    .where(
      and(
        eq(learningOutlines.userId, userId),
        eq(learningOutlines.categoryId, categoryId)
      )
    )
    .limit(1);
  if (outline) return outline;

  // 最後備用：查詢該 categoryId 下任意用戶的大綱（取最新的）
  const [anyOutline] = await db
    .select()
    .from(learningOutlines)
    .where(eq(learningOutlines.categoryId, categoryId))
    .orderBy(desc(learningOutlines.updatedAt))
    .limit(1);
  
  return anyOutline;
}

/**
 * 保存或更新學習大綱
 */
export async function saveOutline(userId: number, categoryId: number, outlineData: any) {
  const db = await getDb();
  
  // 管理員生成的大綱儲存為共用大綱（userId=0）
  const saveUserId = 0;
  
  // 檢查是否已存在共用大綱
  const [existing] = await db
    .select()
    .from(learningOutlines)
    .where(
      and(
        eq(learningOutlines.userId, saveUserId),
        eq(learningOutlines.categoryId, categoryId)
      )
    )
    .limit(1);
  
  if (existing) {
    // 更新現有記錄
    await db
      .update(learningOutlines)
      .set({ outlineData, updatedAt: new Date() })
      .where(eq(learningOutlines.id, existing.id));
    
    return getOutlineByCategory(saveUserId, categoryId);
  } else {
    // 創建新記錄
    const [result] = await db
      .insert(learningOutlines)
      .values({
        userId: saveUserId,
        categoryId,
        outlineData,
      });
    
    const [created] = await db
      .select()
      .from(learningOutlines)
      .where(eq(learningOutlines.id, result.insertId));
    
    return created;
  }
}

/**
 * 刪除學習大綱
 */
export async function deleteOutline(userId: number, categoryId: number) {
  const db = await getDb();
  // 刪除共用大綱（userId=0）
  await db
    .delete(learningOutlines)
    .where(
      and(
        eq(learningOutlines.userId, 0),
        eq(learningOutlines.categoryId, categoryId)
      )
    );
  // 也刪除用戶自己的大綱（向下相容）
  await db
    .delete(learningOutlines)
    .where(
      and(
        eq(learningOutlines.userId, userId),
        eq(learningOutlines.categoryId, categoryId)
      )
    );
}

// ==================== AI 智能課堂練習題緩存操作 ====================

/**
 * 獲取某個章節的練習題緩存
 */
export async function getQuizCache(categoryId: number, chapterIndex: number) {
  const db = await getDb();
  const [cache] = await db
    .select()
    .from(quizCache)
    .where(
      and(
        eq(quizCache.categoryId, categoryId),
        eq(quizCache.chapterIndex, chapterIndex)
      )
    )
    .limit(1);
  
  return cache;
}

/**
 * 保存或更新練習題緩存
 */
export async function saveQuizCache(
  categoryId: number,
  chapterIndex: number,
  chapterTitle: string,
  quizData: any
) {
  const db = await getDb();
  
  // 檢查是否已存在
  const existing = await getQuizCache(categoryId, chapterIndex);
  
  if (existing) {
    // 更新現有記錄
    await db
      .update(quizCache)
      .set({ quizData, chapterTitle, updatedAt: new Date() })
      .where(eq(quizCache.id, existing.id));
    
    return getQuizCache(categoryId, chapterIndex);
  } else {
    // 創建新記錄
    const [result] = await db
      .insert(quizCache)
      .values({
        categoryId,
        chapterIndex,
        chapterTitle,
        quizData,
      });
    
    const [created] = await db
      .select()
      .from(quizCache)
      .where(eq(quizCache.id, result.insertId));
    
    return created;
  }
}

/**
 * 刪除某個章節的練習題緩存
 */
export async function deleteQuizCache(categoryId: number, chapterIndex: number) {
  const db = await getDb();
  await db
    .delete(quizCache)
    .where(
      and(
        eq(quizCache.categoryId, categoryId),
        eq(quizCache.chapterIndex, chapterIndex)
      )
    );
}


/**
 * ==================== 錯題集相關函數 ====================
 */

/**
 * 批次添加錯題到錯題集
 */
export async function addQuizWrongQuestions(
  userId: number,
  categoryId: number,
  chapterIndex: number,
  chapterTitle: string,
  wrongQuestions: Array<{
    questionData: any;
    userAnswer: number;
    correctAnswer: string;
  }>
) {
  const db = await getDb();
  
  // 批次插入錯題
  const insertData = wrongQuestions.map(q => ({
    userId,
    categoryId,
    chapterIndex,
    chapterTitle,
    questionData: q.questionData,
    userAnswer: q.userAnswer,
    correctAnswer: q.correctAnswer,
    isMastered: false,
  }));
  
  if (insertData.length > 0) {
    await db.insert(quizWrongQuestions).values(insertData);
  }
}

/**
 * 獲取用戶的錯題列表（支援按類科篩選）
 */
export async function getQuizWrongQuestionsByUser(
  userId: number,
  categoryId?: number
) {
  const db = await getDb();
  
  const conditions = [
    eq(quizWrongQuestions.userId, userId),
    eq(quizWrongQuestions.isMastered, false), // 只顯示未學會的錯題
  ];
  
  if (categoryId) {
    conditions.push(eq(quizWrongQuestions.categoryId, categoryId));
  }
  
  const results = await db
    .select()
    .from(quizWrongQuestions)
    .where(and(...conditions))
    .orderBy(desc(quizWrongQuestions.createdAt));
  
  return results;
}

/**
 * 標記錯題為已學會
 */
export async function markQuizWrongQuestionMastered(
  questionId: number,
  userId: number
) {
  const db = await getDb();
  
  await db
    .update(quizWrongQuestions)
    .set({ isMastered: true, updatedAt: new Date() })
    .where(
      and(
        eq(quizWrongQuestions.id, questionId),
        eq(quizWrongQuestions.userId, userId)
      )
    );
}

/**
 * 刪除錯題
 */
export async function deleteQuizWrongQuestion(
  questionId: number,
  userId: number
) {
  const db = await getDb();
  
  await db
    .delete(quizWrongQuestions)
    .where(
      and(
        eq(quizWrongQuestions.id, questionId),
        eq(quizWrongQuestions.userId, userId)
      )
    );
}

/**
 * 獲取用戶錯題統計
 */
export async function getQuizWrongQuestionsStats(userId: number) {
  const db = await getDb();
  
  const results = await db
    .select()
    .from(quizWrongQuestions)
    .where(
      and(
        eq(quizWrongQuestions.userId, userId),
        eq(quizWrongQuestions.isMastered, false)
      )
    );
  
  // 按類科統計錯題數量
  const statsByCategory: Record<number, number> = {};
  results.forEach(q => {
    statsByCategory[q.categoryId] = (statsByCategory[q.categoryId] || 0) + 1;
  });
  
  return {
    totalWrongQuestions: results.length,
    statsByCategory,
  };
}

/**
 * 添加測驗歷史記錄
 */
export async function addQuizHistory(
  userId: number,
  categoryId: number,
  chapterIndex: number,
  chapterTitle: string,
  score: number,
  totalQuestions: number,
  correctCount: number,
  quizData: any
) {
  const db = await getDb();
  
  await db.insert(quizHistory).values({
    userId,
    categoryId,
    chapterIndex,
    chapterTitle,
    score,
    totalQuestions,
    correctCount,
    quizData,
  });
}

/**
 * 獲取用戶的測驗歷史列表（支援按類科篩選）
 */
export async function getQuizHistoryByUser(
  userId: number,
  categoryId?: number
) {
  const db = await getDb();
  
  const conditions = [eq(quizHistory.userId, userId)];
  
  if (categoryId) {
    conditions.push(eq(quizHistory.categoryId, categoryId));
  }
  
  const results = await db
    .select()
    .from(quizHistory)
    .where(and(...conditions))
    .orderBy(desc(quizHistory.createdAt));
  
  return results;
}

/**
 * 獲取單次測驗的詳細資訊
 */
export async function getQuizHistoryDetail(historyId: number, userId: number) {
  const db = await getDb();
  
  const [result] = await db
    .select()
    .from(quizHistory)
    .where(
      and(
        eq(quizHistory.id, historyId),
        eq(quizHistory.userId, userId)
      )
    )
    .limit(1);
  
  return result;
}

/**
 * 獲取測驗歷史統計
 */
export async function getQuizHistoryStats(userId: number) {
  const db = await getDb();
  
  const results = await db
    .select()
    .from(quizHistory)
    .where(eq(quizHistory.userId, userId));
  
  // 計算統計資料
  const totalTests = results.length;
  const totalQuestions = results.reduce((sum, r) => sum + r.totalQuestions, 0);
  const totalCorrect = results.reduce((sum, r) => sum + r.correctCount, 0);
  const averageScore = totalTests > 0 
    ? Math.round(results.reduce((sum, r) => sum + r.score, 0) / totalTests)
    : 0;
  
  // 按類科分組統計
  const byCategory: Record<number, {
    categoryId: number;
    testCount: number;
    averageScore: number;
  }> = {};
  
  results.forEach(r => {
    if (!byCategory[r.categoryId]) {
      byCategory[r.categoryId] = {
        categoryId: r.categoryId,
        testCount: 0,
        averageScore: 0,
      };
    }
    byCategory[r.categoryId].testCount++;
    byCategory[r.categoryId].averageScore += r.score;
  });
  
  Object.values(byCategory).forEach(cat => {
    cat.averageScore = Math.round(cat.averageScore / cat.testCount);
  });
  
  return {
    totalTests,
    totalQuestions,
    totalCorrect,
    averageScore,
    byCategory: Object.values(byCategory),
  };
}


// ==================== 點數系統相關函數 ====================

/**
 * 獲取用戶點數餘額
 */
export async function getUserCredits(userId: number): Promise<number> {
  const db = await getDb();
  
  const result = await db
    .select({ 
      permanentCredits: users.permanentCredits,
      dailyCredits: users.dailyCredits 
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  
  const permanentCredits = result[0]?.permanentCredits ?? 0;
  const dailyCredits = result[0]?.dailyCredits ?? 0;
  
  return permanentCredits + dailyCredits;
}

/**
 * 扣除用戶點數
 * @returns 扣點成功返回 true，餘額不足返回 false
 */
export async function deductUserCredits(
  userId: number,
  amount: number,
  type: 'image_upload' | 'ai_analysis' | 'learning_screenshot' | 'classroom_upload' | 'chapter_image_upload' | 'regenerate_outline' | 'regenerate_quiz' | 'web_search' | 'extra_service' | 'qa_view' | 'chapter_quiz_deduct' | 'mock_exam_deduct' | 'tutor_chat_detail' | 'tutor_chat_classroom' | 'tutor_chat_book' | 'tutor_chat_lecture' | 'tutor_chat_practice' | 'tutor_chat_notes' | 'tutor_chat_exam' | 'book_voucher_redeem' | 'exam_screenshot',
  description?: string
): Promise<boolean> {
  const db = await getDb();
  
  // 開始事務
  return await db.transaction(async (tx) => {
    // 獲取當前餘額
    const userResult = await tx
      .select({ 
        permanentCredits: users.permanentCredits,
        dailyCredits: users.dailyCredits 
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    
    const permanentCredits = userResult[0]?.permanentCredits ?? 0;
    const dailyCredits = userResult[0]?.dailyCredits ?? 0;
    const totalBalance = permanentCredits + dailyCredits;
    
    // 檢查餘額是否足夠
    if (totalBalance < amount) {
      return false;
    }
    
    // 優先扣除每日點數
    let remainingAmount = amount;
    let newDailyCredits = dailyCredits;
    let newPermanentCredits = permanentCredits;
    
    if (dailyCredits >= remainingAmount) {
      // 每日點數足夠，只扣除每日點數
      newDailyCredits = dailyCredits - remainingAmount;
    } else {
      // 每日點數不足，扣除所有每日點數並扣除永久點數
      remainingAmount -= dailyCredits;
      newDailyCredits = 0;
      newPermanentCredits = permanentCredits - remainingAmount;
    }
    
    // 更新用戶餘額
    await tx
      .update(users)
      .set({ 
        permanentCredits: newPermanentCredits,
        dailyCredits: newDailyCredits 
      })
      .where(eq(users.id, userId));
    
    const newBalance = newPermanentCredits + newDailyCredits;
    
    // 記錄交易
    await tx.insert(creditTransactions).values({
      userId,
      amount: -amount, // 負數表示扣除
      type,
      description: description || `扣除 ${amount} 點`,
      balanceBefore: totalBalance,
      balanceAfter: newBalance,
    });
    
    return true;
  });
}

/**
 * 增加用戶點數
 */
export async function addUserCredits(
  userId: number,
  amount: number,
  type: 'initial_grant' | 'admin_add' | 'purchase' | 'daily_reset' | 'daily_grant' | 'points_purchase' | 'quiz_reward' | 'exam_note_reward',
  description?: string
): Promise<void> {
  const db = await getDb();
  
  // 開始事務
  await db.transaction(async (tx) => {
    // 獲取當前餘額
    const userResult = await tx
      .select({ 
        permanentCredits: users.permanentCredits,
        dailyCredits: users.dailyCredits 
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    
    const permanentCredits = userResult[0]?.permanentCredits ?? 0;
    const dailyCredits = userResult[0]?.dailyCredits ?? 0;
    const currentBalance = permanentCredits + dailyCredits;
    
    // 增加到永久點數
    const newPermanentCredits = permanentCredits + amount;
    const newBalance = newPermanentCredits + dailyCredits;
    
    // 更新用戶餘額
    await tx
      .update(users)
      .set({ permanentCredits: newPermanentCredits })
      .where(eq(users.id, userId));
    
    // 記錄交易
    await tx.insert(creditTransactions).values({
      userId,
      amount, // 正數表示增加
      type,
      description: description || `增加 ${amount} 點`,
      balanceBefore: currentBalance,
      balanceAfter: newBalance,
    });
  });
}

/**
 * 獲取用戶點數交易記錄
 */
export async function getUserCreditTransactions(userId: number, limit: number = 50) {
  const db = await getDb();
  if (!(await canUseCreditTransactions())) {
    return [];
  }
  
  return await db
    .select()
    .from(creditTransactions)
    .where(eq(creditTransactions.userId, userId))
    .orderBy(desc(creditTransactions.createdAt))
    .limit(limit);
}

/**
 * 檢查用戶是否已獲得首次登入贈點
 */
export async function hasReceivedInitialGrant(userId: number): Promise<boolean> {
  const db = await getDb();
  if (!(await canUseCreditTransactions())) {
    return false;
  }
  
  const result = await db
    .select()
    .from(creditTransactions)
    .where(
      and(
        eq(creditTransactions.userId, userId),
        eq(creditTransactions.type, 'initial_grant')
      )
    )
    .limit(1);
  
  return result.length > 0;
}

/**
 * 重置所有用戶的每日點數為 10 點
 */
export async function resetDailyCreditsForAllUsers(): Promise<number> {
  const db = await getDb();
  
  // 更新所有用戶的每u65e5點u6578為 10
  const result = await db
    .update(users)
    .set({ dailyCredits: 10 })
    .execute();
  
  return result[0]?.affectedRows ?? 0;
}


/**
 * 獲取用戶點數明細（永久點數 + 每日點數）
 */
export async function getUserCreditsDetail(userId: number): Promise<{
  permanentCredits: number;
  dailyCredits: number;
  totalCredits: number;
}> {
  const db = await getDb();
  
  const result = await db
    .select({ 
      permanentCredits: users.permanentCredits,
      dailyCredits: users.dailyCredits 
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  
  const permanentCredits = result[0]?.permanentCredits ?? 0;
  const dailyCredits = result[0]?.dailyCredits ?? 0;
  
  return {
    permanentCredits,
    dailyCredits,
    totalCredits: permanentCredits + dailyCredits,
  };
}

/**
 * 獲取點數統計（按功能分類）
 */
export async function getCreditsStatsByType(): Promise<Array<{
  type: string;
  totalAmount: number;
  count: number;
}>> {
  const db = await getDb();
  
  const result = await db
    .select({
      type: creditTransactions.type,
      totalAmount: sql<number>`SUM(ABS(${creditTransactions.amount}))`,
      count: sql<number>`COUNT(*)`,
    })
    .from(creditTransactions)
    .where(sql`${creditTransactions.amount} < 0`) // 只統計扣點記錄
    .groupBy(creditTransactions.type);
  
  return result;
}

/**
 * 獲取點數統計（按日期分類）
 */
export async function getCreditsStatsByDate(days: number = 30): Promise<Array<{
  date: string;
  totalAmount: number;
  count: number;
}>> {
  const db = await getDb();
  
  const result = await db
    .select({
      date: sql<string>`DATE(${creditTransactions.createdAt})`,
      totalAmount: sql<number>`SUM(ABS(${creditTransactions.amount}))`,
      count: sql<number>`COUNT(*)`,
    })
    .from(creditTransactions)
    .where(
      and(
        sql`${creditTransactions.amount} < 0`, // 只統計扣點記錄
        sql`${creditTransactions.createdAt} >= DATE_SUB(NOW(), INTERVAL ${days} DAY)`
      )
    )
    .groupBy(sql`DATE(${creditTransactions.createdAt})`)
    .orderBy(sql`DATE(${creditTransactions.createdAt})`);
  
  return result;
}

/**
 * 獲取用戶活躍度統計
 */
export async function getUserActivityStats(): Promise<{
  totalUsers: number;
  activeUsers: number;
  totalTransactions: number;
}> {
  const db = await getDb();
  
  // 總用戶數
  const totalUsersResult = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(users);
  const totalUsers = totalUsersResult[0]?.count ?? 0;
  
  // 活躍用戶數（過去 7 天有交易記錄）
  const activeUsersResult = await db
    .select({ count: sql<number>`COUNT(DISTINCT ${creditTransactions.userId})` })
    .from(creditTransactions)
    .where(sql`${creditTransactions.createdAt} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`);
  const activeUsers = activeUsersResult[0]?.count ?? 0;
  
  // 總交易數
  const totalTransactionsResult = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(creditTransactions);
  const totalTransactions = totalTransactionsResult[0]?.count ?? 0;
  
  return {
    totalUsers,
    activeUsers,
    totalTransactions,
  };
}


// ==================== 法律條文查詢 ====================

/**
 * 獲取所有法律名稱列表
 */
export async function getAllLawNames() {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get law names: database not available");
    return [];
  }
  
  const results = await db
    .select({ lawName: lawArticles.lawName })
    .from(lawArticles)
    .groupBy(lawArticles.lawName)
    .orderBy(lawArticles.lawName);
  
  return results.map(r => r.lawName);
}

/**
 * 根據關鍵字搜尋法條
 */
export async function searchLawArticles(lawName: string, keyword: string, limit: number = 10) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot search law articles: database not available");
    return [];
  }
  
  const searchAllLaws = !lawName || lawName === '全部法規';
  
  // 標準化關鍵字：處理「第3條」→「3」、「第3-1條」→「3-1」等格式
  const normalizedKeyword = keyword.trim();
  const articleMatch = normalizedKeyword.match(/^第\s*(\d+(?:-\d+)?)\s*條$/);
  const pureNumberMatch = normalizedKeyword.match(/^(\d+(?:-\d+)?)$/);
  const extractedNumber = articleMatch ? articleMatch[1] : (pureNumberMatch ? pureNumberMatch[1] : null);
  // 用於條號模糊匹配的關鍵字（純數字，可匹配「第 3 條」和「第3條」）
  const articleNoKeyword = extractedNumber ?? keyword;
  
  // 當選擇「全部法規」時，直接使用模糊匹配來跨法搜尋
  // 只有在搜尋特定法規時，才使用精確匹配
  if (!searchAllLaws) {
    // 先嘗試精確匹配條文編號
    // 支援多種輸入格式：「第3條」「第 3 條」「3」「3條」
    const searchPatterns: string[] = [];
    if (extractedNumber) {
      searchPatterns.push(
        `第 ${extractedNumber} 條`,   // 資料庫標準格式
        `第${extractedNumber}條`,     // 無空格格式
        `第 ${extractedNumber}條`,    // 混合格式1
        `第${extractedNumber} 條`,    // 混合格式2
      );
    } else {
      searchPatterns.push(
        `第 ${keyword} 條`,
        `第${keyword}條`,
        `${keyword} 條`,
        `${keyword}條`,
      );
    }

    // 先嘗試精確匹配條文編號
    for (const pattern of searchPatterns) {
      const exactResults = await db
        .select()
        .from(lawArticles)
        .where(and(
          eq(lawArticles.lawName, lawName),
          eq(lawArticles.articleNo, pattern)
        ))
        .limit(limit);
      
      if (exactResults.length > 0) {
        return exactResults;
      }
    }
  }

  // 如果沒有精確匹配，則使用模糊匹配
  
  // 當選擇「全部法規」時，使用分組查詢，每個法規返回固定數量的條文
  if (searchAllLaws) {
    const allLaws = await db
      .selectDistinct({ lawName: lawArticles.lawName })
      .from(lawArticles);
    
    const perLawLimit = 5;
    const allResults: LawArticle[] = [];
    
    for (const law of allLaws) {
      const lawResults = await db
        .select()
        .from(lawArticles)
        .where(
          and(
            eq(lawArticles.lawName, law.lawName),
            or(
              like(lawArticles.articleNo, `%${articleNoKeyword}%`),
              like(lawArticles.content, `%${keyword}%`),
              like(lawArticles.chapter, `%${keyword}%`)
            )
          )
        )
        .orderBy(lawArticles.articleNo)
        .limit(perLawLimit);
      
      allResults.push(...lawResults);
    }
    
    allResults.sort((a, b) => {
      if (a.lawName !== b.lawName) return a.lawName.localeCompare(b.lawName);
      return a.articleNo.localeCompare(b.articleNo);
    });
    
    return allResults;
  }
  
  // 搜尋特定法規時，使用模糊匹配（同時匹配有空格和無空格的條號格式）
  const whereConditions = and(
    eq(lawArticles.lawName, lawName),
    or(
      like(lawArticles.articleNo, `%${articleNoKeyword}%`),
      like(lawArticles.content, `%${keyword}%`),
      like(lawArticles.chapter, `%${keyword}%`)
    )
  );
  
  const results = await db
    .select()
    .from(lawArticles)
    .where(whereConditions)
    .orderBy(lawArticles.articleNo)
    .limit(limit);
  
  return results;
}

/**
 * 根據條號獲取特定法條
 */
export async function getLawArticleByNo(lawName: string, articleNo: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get law article: database not available");
    return null;
  }
  
  const result = await db
    .select()
    .from(lawArticles)
    .where(
      and(
        eq(lawArticles.lawName, lawName),
        eq(lawArticles.articleNo, articleNo)
      )
    )
    .limit(1);
  
  return result[0] || null;
}

/**
 * 獲取特定法律的所有法條（分頁）
 */
export async function getLawArticles(lawName: string, page: number = 1, pageSize: number = 50) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get law articles: database not available");
    return [];
  }
  
  const offset = (page - 1) * pageSize;
  
  const results = await db
    .select()
    .from(lawArticles)
    .where(eq(lawArticles.lawName, lawName))
    .limit(pageSize)
    .offset(offset);
  
  return results;
}

/**
 * 獲取法律的章節結構
 */
export async function getLawStructure(lawName: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get law structure: database not available");
    return [];
  }
  
  const results = await db
    .select({
      book: lawArticles.book,
      chapter: lawArticles.chapter,
      section: lawArticles.section,
    })
    .from(lawArticles)
    .where(eq(lawArticles.lawName, lawName))
    .groupBy(lawArticles.book, lawArticles.chapter, lawArticles.section);
  
  return results;
}

/**
 * 批次刪除用戶及其相關數據
 */
export async function batchDeleteUsers(userIds: number[]) {
  const database = await getDb();
  if (!database) {
    throw new Error("資料庫連線失敗");
  }

  // 使用原生SQL刪除用戶，讓資料庫自動處理外鍵約束
  // 這樣可以避免引用不存在的表
  const { sql } = await import("drizzle-orm");
  
  // 先禁用外鍵檢查
  await database.execute(sql`SET FOREIGN_KEY_CHECKS = 0`);
  
  // 刪除用戶
  const userIdsList = userIds.join(',');
  await database.execute(
    sql.raw(`DELETE FROM users WHERE id IN (${userIdsList})`)
  );
  
  // 重新啟用外鍵檢查
  await database.execute(sql`SET FOREIGN_KEY_CHECKS = 1`);

  console.log(`[batchDeleteUsers] 成功刪除 ${userIds.length} 個用戶`);
}

/**
 * 刪除單一用戶
 */
export async function deleteUser(userId: number) {
  return batchDeleteUsers([userId]);
}




// ==================== 學生問題收集系統 ====================

/**
 * 創建學生問題
 */
export async function createStudentQuestion(data: InsertStudentQuestion) {
  const [result] = await db.insert(studentQuestions).values(data);
  return result.insertId;
}

/**
 * 獲取學生問題列表（支援分頁和篩選）
 */
export async function listStudentQuestions(params: {
  page?: number;
  pageSize?: number;
  status?: string;
  category?: string;
  priority?: string;
  userId?: number;
}) {
  const { page = 1, pageSize = 20, status, category, priority, userId } = params;
  const offset = (page - 1) * pageSize;

  let query = db.select().from(studentQuestions);

  // 篩選條件
  const conditions = [];
  if (status) {
    conditions.push(eq(studentQuestions.status, status as any));
  }
  if (category) {
    conditions.push(eq(studentQuestions.category, category));
  }
  if (priority) {
    conditions.push(eq(studentQuestions.priority, priority as any));
  }
  if (userId) {
    conditions.push(eq(studentQuestions.userId, userId));
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  // 排序和分頁
  const results = await query
    .orderBy(desc(studentQuestions.createdAt))
    .limit(pageSize)
    .offset(offset);

  // 獲取總數
  let countQuery = db.select({ count: count() }).from(studentQuestions);
  if (conditions.length > 0) {
    countQuery = countQuery.where(and(...conditions)) as any;
  }
  const [{ count: total }] = await countQuery;

  return {
    data: results,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * 獲取學生問題詳情
 */
export async function getStudentQuestionById(id: number) {
  const [result] = await db
    .select()
    .from(studentQuestions)
    .where(eq(studentQuestions.id, id));
  return result;
}

/**
 * 更新學生問題
 */
export async function updateStudentQuestion(id: number, data: Partial<InsertStudentQuestion>) {
  await db
    .update(studentQuestions)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(studentQuestions.id, id));
}

/**
 * 刪除學生問題
 */
export async function deleteStudentQuestion(id: number) {
  await db.delete(studentQuestions).where(eq(studentQuestions.id, id));
}

/**
 * 老師回覆學生問題
 */
export async function replyToStudentQuestion(id: number, reply: string, repliedBy: number) {
  await db
    .update(studentQuestions)
    .set({
      teacherReply: reply,
      repliedBy,
      repliedAt: new Date(),
      status: "answered",
      updatedAt: new Date(),
    })
    .where(eq(studentQuestions.id, id));
}

/**
 * 增加問題查看次數
 */
export async function incrementQuestionViewCount(id: number) {
  await db
    .update(studentQuestions)
    .set({ viewCount: sql`${studentQuestions.viewCount} + 1` })
    .where(eq(studentQuestions.id, id));
}

// ==================== FAQ 管理 ====================

/**
 * 創建 FAQ
 */
export async function createFAQ(data: InsertFAQ) {
  const [result] = await db.insert(faqs).values(data);
  return result.insertId;
}

/**
 * 獲取 FAQ 列表（支援分頁和篩選）
 */
export async function listFAQs(params: {
  page?: number;
  pageSize?: number;
  status?: string;
  category?: string;
}) {
  const { page = 1, pageSize = 20, status, category } = params;
  const offset = (page - 1) * pageSize;

  let query = db.select().from(faqs);

  // 篩選條件
  const conditions = [];
  if (status) {
    conditions.push(eq(faqs.status, status as any));
  }
  if (category) {
    conditions.push(eq(faqs.category, category));
  }

  if (conditions.length > 0) {
    query = query.where(and(...conditions)) as any;
  }

  // 排序和分頁
  const results = await query
    .orderBy(desc(faqs.createdAt))
    .limit(pageSize)
    .offset(offset);

  // 獲取總數
  let countQuery = db.select({ count: count() }).from(faqs);
  if (conditions.length > 0) {
    countQuery = countQuery.where(and(...conditions)) as any;
  }
  const [{ count: total }] = await countQuery;

  return {
    data: results,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

/**
 * 獲取 FAQ 詳情
 */
export async function getFAQById(id: number) {
  const [result] = await db.select().from(faqs).where(eq(faqs.id, id));
  return result;
}

/**
 * 更新 FAQ
 */
export async function updateFAQ(id: number, data: Partial<InsertFAQ>) {
  await db
    .update(faqs)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(faqs.id, id));
}

/**
 * 刪除 FAQ
 */
export async function deleteFAQ(id: number) {
  await db.delete(faqs).where(eq(faqs.id, id));
}

/**
 * 增加 FAQ 查看次數
 */
export async function incrementFAQViewCount(id: number) {
  await db
    .update(faqs)
    .set({ viewCount: sql`${faqs.viewCount} + 1` })
    .where(eq(faqs.id, id));
}

/**
 * 增加 FAQ 有幫助次數
 */
export async function incrementFAQHelpfulCount(id: number) {
  await db
    .update(faqs)
    .set({ helpfulCount: sql`${faqs.helpfulCount} + 1` })
    .where(eq(faqs.id, id));
}

/**
 * 提交 FAQ 回饋
 */
export async function submitFAQFeedback(data: InsertFAQFeedback) {
  const [result] = await db.insert(faqFeedback).values(data);
  
  // 如果是有幫助的回饋，增加 helpfulCount
  if (data.isHelpful) {
    await incrementFAQHelpfulCount(data.faqId);
  }
  
  return result.insertId;
}

/**
 * 獲取 FAQ 回饋列表
 */
export async function listFAQFeedback(faqId: number) {
  return await db
    .select()
    .from(faqFeedback)
    .where(eq(faqFeedback.faqId, faqId))
    .orderBy(desc(faqFeedback.createdAt));
}


// ==================== 考科分類管理 ====================

/**
 * 獲取所有考科分類
 */
export async function listSubjectCategories(isActive?: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const conditions = [];
  if (isActive !== undefined) {
    conditions.push(eq(subjectCategories.isActive, isActive));
  }

  return await db
    .select()
    .from(subjectCategories)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(subjectCategories.name);
}

/**
 * 根據 ID 獲取考科分類
 */
export async function getSubjectCategoryById(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const results = await db
    .select()
    .from(subjectCategories)
    .where(eq(subjectCategories.id, id))
    .limit(1);

  return results[0] || null;
}

/**
 * 創建考科分類
 */
export async function createSubjectCategory(data: {
  name: string;
  description?: string;
  isActive?: boolean;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db
    .insert(subjectCategories)
    .values(data);

  return result.insertId;
}

/**
 * 更新考科分類
 */
export async function updateSubjectCategory(id: number, data: {
  name?: string;
  description?: string;
  isActive?: boolean;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .update(subjectCategories)
    .set(data)
    .where(eq(subjectCategories.id, id));
}

/**
 * 刪除考科分類
 */
export async function deleteSubjectCategory(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .delete(subjectCategories)
    .where(eq(subjectCategories.id, id));
}


// ==================== 點數管理 ====================

/**
 * 獲取用戶點數
 */
export async function getUserPoints(userId: number): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const results = await db
    .select()
    .from(userPoints)
    .where(eq(userPoints.userId, userId))
    .limit(1);

  return results[0]?.points || 0;
}

/**
 * 初始化用戶點數（如果不存在）
 */
export async function initializeUserPoints(userId: number, initialPoints: number = 100) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db
    .insert(userPoints)
    .values({ userId, points: initialPoints })
    .onDuplicateKeyUpdate({ set: {} }); // 如果已存在則不更新
}

/**
 * 充值點數（管理員操作）
 */
export async function chargePoints(userId: number, amount: number, description?: string) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 更新用戶點數
  await db
    .insert(userPoints)
    .values({ userId, points: amount })
    .onDuplicateKeyUpdate({
      set: { points: sql`${userPoints.points} + ${amount}` },
    });

  // 記錄交易
  await db.insert(pointTransactions).values({
    userId,
    amount,
    type: "charge",
    description: description || "管理員充值",
  });

  return await getUserPoints(userId);
}

/**
 * 消費點數（系統自動）
 */
export async function consumePoints(
  userId: number,
  amount: number,
  relatedId?: number,
  relatedType?: string,
  description?: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 檢查點數是否足夠
  const currentPoints = await getUserPoints(userId);
  if (currentPoints < amount) {
    throw new Error("點數不足");
  }

  // 扣除點數
  await db
    .update(userPoints)
    .set({ points: sql`${userPoints.points} - ${amount}` })
    .where(eq(userPoints.userId, userId));

  // 記錄交易
  await db.insert(pointTransactions).values({
    userId,
    amount: -amount,
    type: "consume",
    description: description || "消費點數",
    relatedId,
    relatedType,
  });

  return await getUserPoints(userId);
}

/**
 * 退款點數
 */
export async function refundPoints(
  userId: number,
  amount: number,
  relatedId?: number,
  relatedType?: string,
  description?: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 退還點數
  await db
    .update(userPoints)
    .set({ points: sql`${userPoints.points} + ${amount}` })
    .where(eq(userPoints.userId, userId));

  // 記錄交易
  await db.insert(pointTransactions).values({
    userId,
    amount,
    type: "refund",
    description: description || "退款",
    relatedId,
    relatedType,
  });

  return await getUserPoints(userId);
}

/**
 * 獲取點數交易記錄
 */
export async function getPointTransactions(userId: number, limit: number = 50) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  return await db
    .select()
    .from(pointTransactions)
    .where(eq(pointTransactions.userId, userId))
    .orderBy(desc(pointTransactions.createdAt))
    .limit(limit);
}


// ==================== 老師考題管理 ====================

/**
 * 創建老師專屬考題
 */
export async function createTeacherQuestion(data: {
  teacherId: number;
  question: string;
  type: "multiple_choice" | "short_answer" | "essay";
  options?: any;
  correctAnswer?: string;
  explanation?: string;
  category?: string;
  tags?: any;
  difficulty?: "easy" | "medium" | "hard";
  accessType?: "free" | "paid" | "class_only";
  pointsRequired?: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const [result] = await db.insert(questionBank).values({
    ...data,
    ownerType: "teacher",
    ownerId: data.teacherId,
    createdBy: data.teacherId,
    status: "approved", // 老師創建的考題直接審核通過
  });

  return result.insertId;
}

/**
 * 更新老師專屬考題
 */
export async function updateTeacherQuestion(
  questionId: number,
  teacherId: number,
  data: {
    question?: string;
    type?: "multiple_choice" | "short_answer" | "essay";
    options?: any;
    correctAnswer?: string;
    explanation?: string;
    category?: string;
    tags?: any;
    difficulty?: "easy" | "medium" | "hard";
    accessType?: "free" | "paid" | "class_only";
    pointsRequired?: number;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 檢查考題是否屬於該老師
  const question = await db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.id, questionId),
        eq(questionBank.ownerType, "teacher"),
        eq(questionBank.ownerId, teacherId)
      )
    )
    .limit(1);

  if (question.length === 0) {
    throw new Error("考題不存在或無權限");
  }

  await db
    .update(questionBank)
    .set(data)
    .where(eq(questionBank.id, questionId));
}

/**
 * 刪除老師專屬考題
 */
export async function deleteTeacherQuestion(questionId: number, teacherId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  // 檢查考題是否屬於該老師
  const question = await db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.id, questionId),
        eq(questionBank.ownerType, "teacher"),
        eq(questionBank.ownerId, teacherId)
      )
    )
    .limit(1);

  if (question.length === 0) {
    throw new Error("考題不存在或無權限");
  }

  await db.delete(questionBank).where(eq(questionBank.id, questionId));
}

/**
 * 獲取老師的考題列表
 */
export async function listTeacherQuestions(
  teacherId: number,
  options?: {
    category?: string;
    accessType?: "free" | "paid" | "class_only";
    page?: number;
    pageSize?: number;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const page = options?.page || 1;
  const pageSize = options?.pageSize || 20;
  const offset = (page - 1) * pageSize;

  let query = db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.ownerType, "teacher"),
        eq(questionBank.ownerId, teacherId)
      )
    );

  if (options?.category) {
    query = query.where(eq(questionBank.category, options.category));
  }

  if (options?.accessType) {
    query = query.where(eq(questionBank.accessType, options.accessType));
  }

  const results = await query
    .orderBy(desc(questionBank.createdAt))
    .limit(pageSize)
    .offset(offset);

  return results;
}

/**
 * 獲取老師考題的統計資訊
 */
export async function getTeacherQuestionStats(teacherId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const questions = await db
    .select()
    .from(questionBank)
    .where(
      and(
        eq(questionBank.ownerType, "teacher"),
        eq(questionBank.ownerId, teacherId)
      )
    );

  const stats = {
    total: questions.length,
    free: questions.filter((q) => q.accessType === "free").length,
    paid: questions.filter((q) => q.accessType === "paid").length,
    classOnly: questions.filter((q) => q.accessType === "class_only").length,
  };

  return stats;
}

// ==================== 點數系統核心邏輯 ====================

/**
 * 取得點數系統設定（從 systemSettings 讀取，附帶預設值）
 */
export async function getCreditsSystemSettings(): Promise<{
  initialGrantAmount: number;
  dailyGrantAmount: number;
  purchaseEnabled: boolean;
  smartBookUnlockCredits: number;
  ibrainGrantAmount: number;
  gaodianGrantAmount: number;
  bookBuyerGrantAmount: number;
  trialDailyGrantAmount: number;
  ibrainApiUrl: string;
  gaodianApiUrl: string;
}> {
  const [initialGrant, dailyGrant, purchaseEnabled, smartBookUnlock,
    ibrainGrant, gaodianGrant, bookBuyerGrant, trialDailyGrant,
    ibrainApiUrl, gaodianApiUrl] = await Promise.all([
    getSystemSetting('credits_initial_grant_amount'),
    getSystemSetting('credits_daily_grant_amount'),
    getSystemSetting('credits_purchase_enabled'),
    getSystemSetting('smart_book_unlock_credits'),
    getSystemSetting('identity_ibrain_grant_amount'),
    getSystemSetting('identity_gaodian_grant_amount'),
    getSystemSetting('identity_book_buyer_grant_amount'),
    getSystemSetting('identity_trial_daily_grant_amount'),
    getSystemSetting('identity_ibrain_api_url'),
    getSystemSetting('identity_gaodian_api_url'),
  ]);

  return {
    initialGrantAmount: initialGrant ? parseInt(initialGrant, 10) : 100,
    dailyGrantAmount: dailyGrant ? parseInt(dailyGrant, 10) : 10,
    purchaseEnabled: purchaseEnabled === 'true',
    smartBookUnlockCredits: smartBookUnlock ? parseInt(smartBookUnlock, 10) : 50,
    ibrainGrantAmount: ibrainGrant ? parseInt(ibrainGrant, 10) : 300,
    gaodianGrantAmount: gaodianGrant ? parseInt(gaodianGrant, 10) : 300,
    bookBuyerGrantAmount: bookBuyerGrant ? parseInt(bookBuyerGrant, 10) : 300,
    trialDailyGrantAmount: trialDailyGrant ? parseInt(trialDailyGrant, 10) : 10,
    ibrainApiUrl: ibrainApiUrl || '',
    gaodianApiUrl: gaodianApiUrl || '',
  };
}

/**
 * 首次登入贈點（自動，從 systemSettings 讀取數量）
 * 使用 isFirstLogin 欄位判斷，避免重複發放
 */
export async function grantInitialCreditsIfNeeded(userId: number): Promise<{ granted: boolean; amount: number }> {
  const database = await getDb();
  if (!database) return { granted: false, amount: 0 };
  if (!(await canUseCreditTransactions())) return { granted: false, amount: 0 };

  // 檢查 isFirstLogin 旗標
  const [user] = await database
    .select({ isFirstLogin: users.isFirstLogin, permanentCredits: users.permanentCredits, dailyCredits: users.dailyCredits })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user || user.isFirstLogin === 0) return { granted: false, amount: 0 };

  // 讀取設定的贈點數量
  const settings = await getCreditsSystemSettings();
  const amount = settings.initialGrantAmount;

  // 在 transaction 中發放並標記已領取
  await database.transaction(async (tx) => {
    const currentBalance = (user.permanentCredits ?? 0) + (user.dailyCredits ?? 0);
    const newPermanentCredits = (user.permanentCredits ?? 0) + amount;

    await tx.update(users)
      .set({ permanentCredits: newPermanentCredits, isFirstLogin: 0 })
      .where(eq(users.id, userId));

    await tx.insert(creditTransactions).values({
      userId,
      amount,
      type: 'initial_grant',
      description: `首次登入贈送 ${amount} 點`,
      balanceBefore: currentBalance,
      balanceAfter: currentBalance + amount,
    });
  });

  return { granted: true, amount };
}

/**
 * 每日贈點（自動，每天首次登入時發放，用不完歸零）
 * 使用 lastDailyGrantDate 欄位判斷是否已領取今日贈點
 */
export async function grantDailyCreditsIfNeeded(userId: number): Promise<{ granted: boolean; amount: number }> {
  const database = await getDb();
  if (!database) return { granted: false, amount: 0 };
  if (!(await canUseCreditTransactions())) return { granted: false, amount: 0 };

  // 取得今日日期（台灣時區 UTC+8）
  const now = new Date();
  const todayStr = new Date(now.getTime() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10); // YYYY-MM-DD

  // 檢查是否已領取今日贈點
  const [user] = await database
    .select({
      lastDailyGrantDate: users.lastDailyGrantDate,
      permanentCredits: users.permanentCredits,
      dailyCredits: users.dailyCredits,
      identityType: users.identityType,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) return { granted: false, amount: 0 };
  if (user.lastDailyGrantDate === todayStr) return { granted: false, amount: 0 };

  // 讀取設定的每日贈點數量
  const settings = await getCreditsSystemSettings();
  // 試玩訪客使用試玩每日贈點數，其他身分使用一般每日贈點數
  const isTrial = user.identityType === 'trial' || !user.identityType;
  const amount = isTrial ? (settings.trialDailyGrantAmount ?? 10) : settings.dailyGrantAmount;

  // 在 transaction 中：歸零舊的每日點數，發放新的每日點數
  await database.transaction(async (tx) => {
    const permanentCredits = user.permanentCredits ?? 0;
    const oldDailyCredits = user.dailyCredits ?? 0;
    const balanceBefore = permanentCredits + oldDailyCredits;
    const balanceAfter = permanentCredits + amount; // 每日點數歸零後重設

    await tx.update(users)
      .set({
        dailyCredits: amount,         // 歸零後重設為今日贈點
        lastDailyGrantDate: todayStr,
      })
      .where(eq(users.id, userId));

    await tx.insert(creditTransactions).values({
      userId,
      amount,
      type: 'daily_grant',
      description: `每日贈送 ${amount} 點（舊每日點數歸零）`,
      balanceBefore,
      balanceAfter,
    });

    // 試玩訪客：隱藏昨天的對話（前台不顯示，後台仍可查）
    if (isTrial) {
      await tx.update(conversations)
        .set({ isTrialHidden: 1 })
        .where(eq(conversations.userId, userId));
    }
  });

  return { granted: true, amount };
}

/**
 * 更新點數系統設定（管理者專用）
 */
export async function updateCreditsSystemSettings(settings: {
  initialGrantAmount?: number;
  dailyGrantAmount?: number;
  purchaseEnabled?: boolean;
  smartBookUnlockCredits?: number;
  ibrainGrantAmount?: number;
  gaodianGrantAmount?: number;
  bookBuyerGrantAmount?: number;
  trialDailyGrantAmount?: number;
  ibrainApiUrl?: string;
  gaodianApiUrl?: string;
}): Promise<void> {
  const tasks: Promise<void>[] = [];

  if (settings.initialGrantAmount !== undefined) {
    tasks.push(setSystemSetting('credits_initial_grant_amount', String(settings.initialGrantAmount), '首次登入贈點數量'));
  }
  if (settings.dailyGrantAmount !== undefined) {
    tasks.push(setSystemSetting('credits_daily_grant_amount', String(settings.dailyGrantAmount), '每日贈點數量（用不完歸零）'));
  }
  if (settings.purchaseEnabled !== undefined) {
    tasks.push(setSystemSetting('credits_purchase_enabled', settings.purchaseEnabled ? 'true' : 'false', '是否開放購買點數'));
  }
  if (settings.smartBookUnlockCredits !== undefined) {
    tasks.push(setSystemSetting('smart_book_unlock_credits', String(settings.smartBookUnlockCredits), '智能書本首次解鎖贈點全域預設數量'));
  }
  if (settings.ibrainGrantAmount !== undefined) {
    tasks.push(setSystemSetting('identity_ibrain_grant_amount', String(settings.ibrainGrantAmount), '知識達學員首次驗證贈點數量'));
  }
  if (settings.gaodianGrantAmount !== undefined) {
    tasks.push(setSystemSetting('identity_gaodian_grant_amount', String(settings.gaodianGrantAmount), '高點學員首次驗證贈點數量'));
  }
  if (settings.bookBuyerGrantAmount !== undefined) {
    tasks.push(setSystemSetting('identity_book_buyer_grant_amount', String(settings.bookBuyerGrantAmount), '購書者首次驗證贈點數量'));
  }
  if (settings.trialDailyGrantAmount !== undefined) {
    tasks.push(setSystemSetting('identity_trial_daily_grant_amount', String(settings.trialDailyGrantAmount), '試玩訪客每日贈點數量'));
  }
  if (settings.ibrainApiUrl !== undefined) {
    tasks.push(setSystemSetting('identity_ibrain_api_url', settings.ibrainApiUrl, '知識達會員驗證 API 網址'));
  }
  if (settings.gaodianApiUrl !== undefined) {
    tasks.push(setSystemSetting('identity_gaodian_api_url', settings.gaodianApiUrl, '高點會員驗證 API 網址'));
  }

  await Promise.all(tasks);
}


// =============================================
// 個人題庫 (Personal Question Bank) helpers
// =============================================

export async function getPersonalQuestions(userId: number): Promise<PersonalQuestion[]> {
  const db = await getDb();
  if (!db) return [];
  const result = await db.select().from(personalQuestions)
    .where(eq(personalQuestions.userId, userId))
    .orderBy(desc(personalQuestions.createdAt));
  return result;
}

export async function addPersonalQuestions(data: {
  userId: number;
  title?: string;
  questionsJson: any[];
  pdfId?: number;
  pageNumber?: number;
  chapterId?: number;
}): Promise<PersonalQuestion> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  const count = data.questionsJson.length;
  const [result] = await db.insert(personalQuestions).values({
    userId: data.userId,
    title: data.title || null,
    questionsJson: data.questionsJson,
    questionCount: count,
    pdfId: data.pdfId || null,
    pageNumber: data.pageNumber || null,
    chapterId: data.chapterId || null,
    status: 'private',
  });
  const [inserted] = await db.select().from(personalQuestions)
    .where(eq(personalQuestions.id, (result as any).insertId));
  return inserted;
}

export async function deletePersonalQuestion(id: number, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const [result] = await db.delete(personalQuestions)
    .where(and(eq(personalQuestions.id, id), eq(personalQuestions.userId, userId)));
  return (result as any).affectedRows > 0;
}

// ─── 題庫集 CRUD ────────────────────────────────────────────────────────────────

/** 取得使用者的所有題庫（含題數） */
export async function getQuestionBanks(userId: number, bookId?: number, source?: string): Promise<QuestionBank[]> {
  const db = await getDb();
  if (!db) return [];
  const conditions = [eq(questionBanks.userId, userId)];
  if (bookId != null) conditions.push(eq(questionBanks.bookId, bookId));
  if (source != null) {
    // 有 source 過濾時，同時包含錯題本（title='錯題本'），避免錯題本被過濾掉
    conditions.push(or(eq(questionBanks.source, source), eq(questionBanks.title, '錯題本')));
  }
  return db.select().from(questionBanks)
    .where(and(...conditions))
    .orderBy(desc(questionBanks.createdAt));
}

/** 建立新題庫 */
export async function createQuestionBank(data: {
  userId: number;
  bookId?: number;
  title: string;
  questionType: 'choice' | 'essay';
  description?: string;
  source?: string;  // 'book' | 'exam' | 'study'
}): Promise<QuestionBank> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  const [result] = await db.insert(questionBanks).values({
    userId: data.userId,
    bookId: data.bookId ?? null,
    title: data.title,
    questionType: data.questionType,
    description: data.description || null,
    questionCount: 0,
    source: data.source ?? 'book',
  });
  const [inserted] = await db.select().from(questionBanks)
    .where(eq(questionBanks.id, (result as any).insertId));
  return inserted;
}

/** 刪除題庫（同時刪除所有題目） */
export async function deleteMyQuestionBank(id: number, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  // 先確認擁有者
  const [bank] = await db.select().from(questionBanks)
    .where(and(eq(questionBanks.id, id), eq(questionBanks.userId, userId)));
  if (!bank) return false;
  await db.delete(bankQuestions).where(eq(bankQuestions.bankId, id));
  const [result] = await db.delete(questionBanks)
    .where(and(eq(questionBanks.id, id), eq(questionBanks.userId, userId)));
  return (result as any).affectedRows > 0;
}

/** 取得題庫的所有題目（依序號排序） */
export async function getBankQuestions(bankId: number, userId: number): Promise<BankQuestion[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(bankQuestions)
    .where(and(eq(bankQuestions.bankId, bankId), eq(bankQuestions.userId, userId)))
    .orderBy(bankQuestions.seqNo);
}

/** 取得使用者所有選擇題題庫的題目（綜合練習用），可依 bookId 限制書本範圍 */
export async function getAllChoiceQuestions(userId: number, bookId?: number, source?: string): Promise<BankQuestion[]> {
  const db = await getDb();
  if (!db) return [];
  // 先取得屬於此使用者的選擇題題庫 id（若有 bookId 則限制書本範圍，若有 source 則限制來源）
  const conditions = [eq(questionBanks.userId, userId), eq(questionBanks.questionType, 'choice')];
  if (bookId != null) conditions.push(eq(questionBanks.bookId, bookId));
  if (source != null) conditions.push(eq(questionBanks.source, source));
  const bankCondition = and(...conditions);
  const choiceBanks = await db.select({ id: questionBanks.id })
    .from(questionBanks)
    .where(bankCondition);
  if (choiceBanks.length === 0) return [];
  const bankIds = choiceBanks.map(b => b.id);
  // 取得所有題目
  return db.select().from(bankQuestions)
    .where(and(inArray(bankQuestions.bankId, bankIds), eq(bankQuestions.userId, userId)))
    .orderBy(bankQuestions.bankId, bankQuestions.seqNo);
}

/** 追加題目到題庫（選擇題：JSON 陣列；申論題：單題） */
export async function appendQuestionsToBank(data: {
  bankId: number;
  userId: number;
  questions: Array<{
    questionText: string;      // HTML 或純文字
    optionsJson?: string[];    // 選擇題選項（含 HTML）
    answer?: string;           // 選擇題答案字母
    explanation?: string;      // 解析（HTML）
    referenceAnswer?: string;  // 申論參考答案（HTML）
  }>;
}): Promise<{ addedCount: number; newTotal: number }> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  // 確認題庫存在且屬於此使用者
  const [bank] = await db.select().from(questionBanks)
    .where(and(eq(questionBanks.id, data.bankId), eq(questionBanks.userId, data.userId)));
  if (!bank) throw new Error('題庫不存在');
  // 取得目前最大序號
  const existing = await db.select({ seqNo: bankQuestions.seqNo }).from(bankQuestions)
    .where(eq(bankQuestions.bankId, data.bankId))
    .orderBy(desc(bankQuestions.seqNo))
    .limit(1);
  let nextSeq = existing.length > 0 ? existing[0].seqNo + 1 : 1;
  // 取得現有題目文字（用於防重複）
  const existingTexts = await db.select({ questionText: bankQuestions.questionText })
    .from(bankQuestions)
    .where(eq(bankQuestions.bankId, data.bankId));
  const existingSet = new Set(existingTexts.map(r => r.questionText?.trim().slice(0, 100)));
  // 批次插入（跳過重複題目）
  let skippedCount = 0;
  for (const q of data.questions) {
    const key = q.questionText?.trim().slice(0, 100);
    if (existingSet.has(key)) { skippedCount++; continue; }
    existingSet.add(key);
    await db.insert(bankQuestions).values({
      bankId: data.bankId,
      userId: data.userId,
      seqNo: nextSeq++,
      questionText: q.questionText,
      optionsJson: q.optionsJson || null,
      answer: q.answer || null,
      explanation: q.explanation || null,
      referenceAnswer: q.referenceAnswer || null,
    });
  }
  const newTotal = nextSeq - 1;
  // 更新題庫的 questionCount
  await db.update(questionBanks)
    .set({ questionCount: newTotal, updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') })
    .where(eq(questionBanks.id, data.bankId));
  return { addedCount: data.questions.length - skippedCount, skippedCount, newTotal };
}

/** 刪除單題 */
export async function deleteBankQuestion(questionId: number, userId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  // 先取得 bankId
  const [target] = await db.select({ bankId: bankQuestions.bankId })
    .from(bankQuestions)
    .where(and(eq(bankQuestions.id, questionId), eq(bankQuestions.userId, userId)));
  if (!target) return false;
  const { bankId } = target;
  const [result] = await db.delete(bankQuestions)
    .where(and(eq(bankQuestions.id, questionId), eq(bankQuestions.userId, userId)));
  if ((result as any).affectedRows > 0) {
    // 重新編號 seqNo
    const remaining = await db.select({ id: bankQuestions.id })
      .from(bankQuestions)
      .where(and(eq(bankQuestions.bankId, bankId), eq(bankQuestions.userId, userId)))
      .orderBy(bankQuestions.seqNo);
    for (let i = 0; i < remaining.length; i++) {
      await db.update(bankQuestions).set({ seqNo: i + 1 }).where(eq(bankQuestions.id, remaining[i].id));
    }
    // 更新 questionCount
    await db.update(questionBanks).set({ questionCount: remaining.length })
      .where(and(eq(questionBanks.id, bankId), eq(questionBanks.userId, userId)));
    return true;
  }
  return false;
}

/** 更新單題內容 */
export async function updateBankQuestion(data: {
  questionId: number;
  userId: number;
  questionText: string;
  optionsJson?: string[] | null;
  answer?: string | null;
  explanation?: string | null;
  referenceAnswer?: string | null;
}): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const [result] = await db.update(bankQuestions)
    .set({
      questionText: data.questionText,
      optionsJson: data.optionsJson ?? null,
      answer: data.answer ?? null,
      explanation: data.explanation ?? null,
      referenceAnswer: data.referenceAnswer ?? null,
    })
    .where(and(eq(bankQuestions.id, data.questionId), eq(bankQuestions.userId, data.userId)));
  return (result as any).affectedRows > 0;
}

/** 批次刪除多題題目 */
export async function deleteBankQuestions(questionIds: number[], userId: number, bankId: number): Promise<number> {
  const db = await getDb();
  if (!db || questionIds.length === 0) return 0;
  let deleted = 0;
  for (const qid of questionIds) {
    const [r] = await db.delete(bankQuestions)
      .where(and(eq(bankQuestions.id, qid), eq(bankQuestions.userId, userId), eq(bankQuestions.bankId, bankId)));
    if ((r as any).affectedRows > 0) deleted++;
  }
  if (deleted > 0) {
    // 重新編號 seqNo
    const remaining = await db.select({ id: bankQuestions.id })
      .from(bankQuestions)
      .where(and(eq(bankQuestions.bankId, bankId), eq(bankQuestions.userId, userId)))
      .orderBy(bankQuestions.seqNo);
    for (let i = 0; i < remaining.length; i++) {
      await db.update(bankQuestions).set({ seqNo: i + 1 }).where(eq(bankQuestions.id, remaining[i].id));
    }
    await db.update(questionBanks).set({ questionCount: remaining.length })
      .where(and(eq(questionBanks.id, bankId), eq(questionBanks.userId, userId)));
  }
  return deleted;
}

// ─── Import Token helpers（一次性驗證碼） ────────────────────────────────────
import { randomBytes } from "crypto";

/** 產生一次性驗證碼（30分鐘有效，綁定 userId + bookId） */
export async function generateImportToken(userId: number, bookId: number | null, source: 'book' | 'exam' = 'book'): Promise<string> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const token = randomBytes(24).toString("hex"); // 48 hex chars
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 分鐘後
  const expiresAtStr = expiresAt.toISOString().slice(0, 19).replace("T", " ");
  await db.insert(importTokens).values({ token, userId, bookId: bookId ?? undefined, source, expiresAt: expiresAtStr });
  return token;
}

/** 驗證並消耗一次性驗證碼（驗證後立即標記為已用） */
export async function consumeImportToken(
  token: string,
  userId: number,
  bookId: number | null
): Promise<{ valid: boolean; reason?: string }> {
  const db = await getDb();
  if (!db) return { valid: false, reason: "DB not available" };
  const [row] = await db.select().from(importTokens)
    .where(eq(importTokens.token, token));
  if (!row) return { valid: false, reason: "驗證碼無效" };
  if (row.userId !== userId) return { valid: false, reason: "驗證碼不屬於此用戶" };
  // 只有在有 bookId 的情況下才驗證 bookId（考古題庫不需要 bookId）
  if (bookId !== null && row.bookId !== null && row.bookId !== bookId) return { valid: false, reason: "驗證碼與書本不符" };
  if (row.usedAt) return { valid: false, reason: "驗證碼已使用過" };
  const now = new Date();
  const expires = new Date(row.expiresAt);
  if (now > expires) return { valid: false, reason: "驗證碼已過期（超過30分鐘）" };
  // 標記為已用
  const usedAtStr = now.toISOString().slice(0, 19).replace("T", " ");
  await db.update(importTokens).set({ usedAt: usedAtStr }).where(eq(importTokens.id, row.id));
  return { valid: true };
}

// ─── 申論題 AI 解析 ──────────────────────────────────────────────────────────
export async function getEssayAiAnalyses(questionId: number, userId: number): Promise<EssayAiAnalysis[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(essayAiAnalyses)
    .where(and(eq(essayAiAnalyses.questionId, questionId), eq(essayAiAnalyses.userId, userId)))
    .orderBy(essayAiAnalyses.createdAt);
}

export async function saveEssayAiAnalysis(data: {
  questionId: number;
  userId: number;
  aiProvider: string;
  aiLabel: string;
  analysisText: string;
}): Promise<{ id: number }> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  const [result] = await db.insert(essayAiAnalyses).values(data);
  return { id: (result as any).insertId };
}

export async function deleteEssayAiAnalysis(id: number, userId: number): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error('Database not available');
  await db.delete(essayAiAnalyses)
    .where(and(eq(essayAiAnalyses.id, id), eq(essayAiAnalyses.userId, userId)));
}

/** 更新題庫標題 */
export async function updateBankTitle(bankId: number, userId: number, title: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  const [result] = await db.update(questionBanks)
    .set({ title })
    .where(and(eq(questionBanks.id, bankId), eq(questionBanks.userId, userId)));
  return (result as any).affectedRows > 0;
}
