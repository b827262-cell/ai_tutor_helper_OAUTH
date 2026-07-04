/**
 * 統計相關的資料庫查詢函數
 */

import { getDb } from "./db";
import { conversations, messages, users } from "../drizzle/schema";
import { eq, and, gte, sql, desc } from "drizzle-orm";

/**
 * 獲取用戶的學習統計
 */
export async function getUserStats(userId: number, startDate?: Date, endDate?: Date) {
  const dateFilter = startDate && endDate
    ? and(
        gte(messages.createdAt, startDate),
        sql`${messages.createdAt} <= ${endDate}`
      )
    : undefined;

  // 獲取對話數量
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const conversationCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .then((rows: any[]) => rows[0]?.count || 0);

  // 獲取訊息數量（只計算用戶發送的）
  const messageCountQuery = db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(
      and(
        eq(conversations.userId, userId),
        eq(messages.role, "user"),
        dateFilter
      )
    );

  const messageCount = await messageCountQuery.then((rows: any[]) => rows[0]?.count || 0); // 獲取科目分布
  const subjectDistribution = await db
    .select({
      subject: conversations.subject,
      count: sql<number>`count(*)`,
    })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .groupBy(conversations.subject)
    .orderBy(desc(sql`count(*)`));

  // 獲取學習時間（以分鐘為單位）
  const studyMinutes = await db
    .select({ total: sql<number>`sum(${conversations.studyMinutes})` })
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .then((rows: any[]) => rows[0]?.count || 0);

  // 獲取每週學習趨勢（最近4週）
  const fourWeeksAgo = new Date();
  fourWeeksAgo.setDate(fourWeeksAgo.getDate() - 28);

  // 查詢所有對話，在應用層處理週分組
  const allUserConversations = await db
    .select({
      createdAt: conversations.createdAt,
      studyMinutes: conversations.studyMinutes,
    })
    .from(conversations)
    .where(
      and(
        eq(conversations.userId, userId),
        gte(conversations.createdAt, fourWeeksAgo)
      )
    );

  // 在應用層按週分組
  const weeklyMap = new Map<string, { count: number; minutes: number }>();
  allUserConversations.forEach((conv: any) => {
    const date = new Date(conv.createdAt);
    // 計算週數（ISO 8601）
    const year = date.getFullYear();
    const onejan = new Date(year, 0, 1);
    const weekNum = Math.ceil((((date.getTime() - onejan.getTime()) / 86400000) + onejan.getDay() + 1) / 7);
    const weekKey = `${year}-${weekNum.toString().padStart(2, '0')}`;
    
    if (!weeklyMap.has(weekKey)) {
      weeklyMap.set(weekKey, { count: 0, minutes: 0 });
    }
    const weekData = weeklyMap.get(weekKey)!;
    weekData.count++;
    weekData.minutes += Number(conv.studyMinutes) || 0;
  });

  const weeklyTrend = Array.from(weeklyMap.entries())
    .map(([week, data]) => ({ week, count: data.count, minutes: data.minutes }))
    .sort((a, b) => a.week.localeCompare(b.week));

  return {
    conversationCount,
    messageCount,
    studyMinutes,
    subjectDistribution: subjectDistribution.map((item: any) => ({
      subject: item.subject || "未分類",
      count: Number(item.count),
    })),
    weeklyTrend: weeklyTrend.map((item: any) => ({
      week: item.week,
      count: Number(item.count),
      minutes: Number(item.minutes),
    })),
  };
}

/**
 * 獲取管理員統計（全體數據）
 */
export async function getAdminStats(startDate?: Date, endDate?: Date) {
  const dateFilter = startDate && endDate
    ? and(
        gte(conversations.createdAt, startDate),
        sql`${conversations.createdAt} <= ${endDate}`
      )
    : undefined;

  // 總用戶數
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const totalUsers = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .then((rows: any[]) => rows[0]?.count || 0);

  // 總對話數
  const totalConversations = await db
    .select({ count: sql<number>`count(*)` })
    .from(conversations)
    .where(dateFilter)
    .then((rows: any[]) => rows[0]?.count || 0);

  // 總訊息數
  const totalMessages = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .then((rows: any[]) => rows[0]?.count || 0);

  // 科目分布
  const subjectDistribution = await db
    .select({
      subject: conversations.subject,
      count: sql<number>`count(*)`,
    })
    .from(conversations)
    .where(dateFilter)
    .groupBy(conversations.subject)
    .orderBy(desc(sql`count(*)`))
    .limit(10);

  // 活躍用戶（最近7天有對話的用戶）
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const activeUsers = await db
    .select({ count: sql<number>`count(distinct ${conversations.userId})` })
    .from(conversations)
    .where(gte(conversations.lastMessageAt, sevenDaysAgo))
    .then((rows: any[]) => rows[0]?.count || 0);

  // 每日對話趨勢（最近30天）
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // 查詢所有對話，在應用層處理日期分組
  const allConversations = await db
    .select({
      createdAt: conversations.createdAt,
    })
    .from(conversations)
    .where(gte(conversations.createdAt, thirtyDaysAgo));

  // 在應用層按日期分組
  const dailyMap = new Map<string, number>();
  allConversations.forEach((conv: any) => {
    const date = new Date(conv.createdAt).toISOString().split('T')[0];
    dailyMap.set(date, (dailyMap.get(date) || 0) + 1);
  });

  const dailyTrend = Array.from(dailyMap.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Token 統計（只統計有 token 數據的記錄）
  const messageDateFilter = startDate && endDate
    ? and(
        gte(messages.createdAt, startDate),
        sql`${messages.createdAt} <= ${endDate}`
      )
    : undefined;

  const tokenStatsFilter = messageDateFilter
    ? and(eq(messages.role, "assistant"), messageDateFilter, sql`${messages.totalTokens} > 0`)
    : and(eq(messages.role, "assistant"), sql`${messages.totalTokens} > 0`);

  const tokenStats = await db
    .select({
      totalTokens: sql<number>`COALESCE(sum(${messages.totalTokens}), 0)`,
      inputTokens: sql<number>`COALESCE(sum(${messages.inputTokens}), 0)`,
      outputTokens: sql<number>`COALESCE(sum(${messages.outputTokens}), 0)`,
    })
    .from(messages)
    .where(tokenStatsFilter)
    .then((rows: any[]) => rows[0] || { totalTokens: 0, inputTokens: 0, outputTokens: 0 });

  // 計算 OpenAI 直接使用費用（使用 GPT-4o-mini 價格）
  // GPT-4o-mini: $0.150/1M input tokens, $0.600/1M output tokens
  const openaiCost = (Number(tokenStats.inputTokens || 0) / 1000000 * 0.15) + (Number(tokenStats.outputTokens || 0) / 1000000 * 0.60);
  
  // Manus 內建 API 費用（目前免費）
  const manusCost = 0;
  
  // 節省費用
  const savedCost = openaiCost - manusCost;
  
  // 節省百分比
  const savedPercentage = openaiCost > 0 ? (savedCost / openaiCost) * 100 : 0;

  return {
    totalUsers: Number(totalUsers),
    totalConversations: Number(totalConversations),
    totalMessages: Number(totalMessages),
    activeUsers: Number(activeUsers),
    subjectDistribution: subjectDistribution.map((item: any) => ({
      subject: item.subject || "未分類",
      count: Number(item.count),
    })),
    dailyTrend: dailyTrend.map((item: any) => ({
      date: item.date,
      count: Number(item.count),
    })),
    tokenStats: {
      totalTokens: Number(tokenStats.totalTokens || 0),
      inputTokens: Number(tokenStats.inputTokens || 0),
      outputTokens: Number(tokenStats.outputTokens || 0),
      openaiCost: Number(openaiCost.toFixed(4)),
      manusCost: Number(manusCost.toFixed(4)),
      savedCost: Number(savedCost.toFixed(4)),
      savedPercentage: Number(savedPercentage.toFixed(2)),
    },
  };
}

/**
 * 獲取所有學生的問題列表（管理員用）
 */
export async function getAllQuestions(params: {
  limit?: number;
  offset?: number;
  startDate?: Date;
  endDate?: Date;
  subject?: string;
}) {
  const { limit = 100, offset = 0, startDate, endDate, subject } = params;

  const dateFilter = startDate && endDate
    ? and(
        gte(messages.createdAt, startDate),
        sql`${messages.createdAt} <= ${endDate}`
      )
    : undefined;

  const subjectFilter = subject ? eq(conversations.subject, subject) : undefined;

  const filters = [
    eq(messages.role, "user"),
    dateFilter,
    subjectFilter,
  ].filter(Boolean);

  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const questions = await db
    .select({
      id: messages.id,
      content: messages.content,
      createdAt: messages.createdAt,
      conversationId: conversations.id,
      subject: conversations.subject,
      userId: users.id,
      userName: users.name,
    })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .innerJoin(users, eq(conversations.userId, users.id))
    .where(and(...filters))
    .orderBy(desc(messages.createdAt))
    .limit(limit)
    .offset(offset);

  // 獲取總數
  const totalCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(and(...filters))
    .then((rows: any[]) => rows[0]?.count || 0);

  return {
    questions,
    total: Number(totalCount),
    limit,
    offset,
  };
}

/**
 * 獲取常見問題關鍵字（簡單版本，基於內容長度和頻率）
 */
export async function getCommonKeywords(limit: number = 20) {
  // 獲取最近的用戶訊息
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const recentMessages = await db
    .select({
      content: messages.content,
      subject: conversations.subject,
    })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(eq(messages.role, "user"))
    .orderBy(desc(messages.createdAt))
    .limit(1000);

  // 簡單的關鍵字提取（這裡可以後續優化使用 NLP）
  const keywords: Record<string, { count: number; subjects: Set<string> }> = {};

  recentMessages.forEach((msg: any) => {
    // 提取較短的問題（可能是關鍵概念）
    const words = msg.content
      .split(/[\s,，。！？、；：]+/)
      .filter((w: string) => w.length >= 2 && w.length <= 10);

    words.forEach((word: string) => {
      if (!keywords[word]) {
        keywords[word] = { count: 0, subjects: new Set() };
      }
      keywords[word].count++;
      if (msg.subject) {
        keywords[word].subjects.add(msg.subject);
      }
    });
  });

  // 排序並返回前N個
  const sortedKeywords = Object.entries(keywords)
    .map(([keyword, data]) => ({
      keyword,
      count: data.count,
      subjects: Array.from(data.subjects),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);

  return sortedKeywords;
}
