import { eq, desc, and, or, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  users,
  InsertUser,
  conversations,
  Conversation,
  InsertConversation,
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
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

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
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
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
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.lastMessageAt))
    .limit(limit);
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

  // 根據訂閱方案設定限制
  let limit: number;
  switch (subscriptionPlan) {
    case "free":
      limit = 20; // 免費用戶每日 20 次對話
      break;
    case "standard":
      limit = 100; // 標準用戶每日 100 次對話
      break;
    case "premium":
      limit = 999999; // 進階用戶無限制（設定一個很大的數字）
      break;
    default:
      limit = 20;
  }

  return {
    isLimitReached: currentCount >= limit,
    currentCount,
    limit,
    remaining: Math.max(0, limit - currentCount),
  };
}
