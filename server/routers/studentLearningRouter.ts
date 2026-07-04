import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { qaCache, studentLearningSessions, studentBehaviorAlerts, users } from "../../drizzle/schema";
import { eq, and, desc, gte, lte, sql, or } from "drizzle-orm";

/**
 * 學員學習記錄和異常警告路由
 */
export const studentLearningRouter = router({
  /**
   * 獲取完整對話記錄（根據 conversationId）
   */
  getConversationById: adminProcedure
    .input(z.object({ conversationId: z.number() }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      const messages = await database
        .select()
        .from(qaCache)
        .where(eq(qaCache.conversationId, input.conversationId))
        .orderBy(qaCache.messageIndex, qaCache.createdAt);

      return {
        conversationId: input.conversationId,
        messages: messages.map((msg) => ({
          id: msg.id,
          question: msg.question,
          answer: msg.answer,
          image: msg.image,
          messageIndex: msg.messageIndex,
          createdAt: msg.createdAt,
        })),
      };
    }),

  /**
   * 獲取完整對話記錄（根據 sessionId）
   */
  getConversationBySessionId: adminProcedure
    .input(z.object({ sessionId: z.string() }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      const messages = await database
        .select()
        .from(qaCache)
        .where(eq(qaCache.sessionId, input.sessionId))
        .orderBy(qaCache.messageIndex, qaCache.createdAt);

      return {
        sessionId: input.sessionId,
        messages: messages.map((msg) => ({
          id: msg.id,
          question: msg.question,
          answer: msg.answer,
          image: msg.image,
          messageIndex: msg.messageIndex,
          conversationId: msg.conversationId,
          createdAt: msg.createdAt,
        })),
      };
    }),

  /**
   * 獲取學員學習記錄列表
   */
  getStudentRecords: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        pageSize: z.number().default(20),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      const offset = (input.page - 1) * input.pageSize;

      // 構建查詢條件
      const conditions = [];
      if (input.startDate) {
        conditions.push(gte(qaCache.createdAt, input.startDate));
      }
      if (input.endDate) {
        conditions.push(lte(qaCache.createdAt, input.endDate));
      }

      // 獲取所有學員的統計資訊
      const studentStats = await database
        .select({
          userId: qaCache.createdBy,
          totalQuestions: sql<number>`count(*)`,
          averageQuality: sql<number>`avg(${qaCache.qualityScore})`,
          totalCacheHits: sql<number>`sum(${qaCache.hitCount})`,
          lastActivity: sql<string>`max(${qaCache.createdAt})`,
        })
        .from(qaCache)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .groupBy(qaCache.createdBy)
        .orderBy(desc(sql`max(${qaCache.createdAt})`))
        .limit(input.pageSize)
        .offset(offset);

      // 獲取學員資訊
      const userIds = studentStats.map((stat) => stat.userId).filter((id): id is number => id !== null);
      
      const usersData = userIds.length > 0
        ? await database.select().from(users).where(sql`${users.id} IN (${sql.join(userIds, sql`, `)})`)
        : [];

      const usersMap = new Map(usersData.map((user) => [user.id, user]));

      // 獲取每個學員的警告數
      const alertCounts = await database
        .select({
          userId: studentBehaviorAlerts.userId,
          totalAlerts: sql<number>`count(*)`,
          unresolvedAlerts: sql<number>`sum(case when ${studentBehaviorAlerts.isResolved} = 0 then 1 else 0 end)`,
        })
        .from(studentBehaviorAlerts)
        .where(sql`${studentBehaviorAlerts.userId} IN (${sql.join(userIds, sql`, `)})`)
        .groupBy(studentBehaviorAlerts.userId);

      const alertsMap = new Map(alertCounts.map((alert) => [alert.userId, alert]));

      // 組合結果
      const records = studentStats.map((stat) => {
        const user = usersMap.get(stat.userId!);
        const alerts = alertsMap.get(stat.userId!);

        return {
          userId: stat.userId,
          userName: user?.nickname || user?.name || "未知用戶",
          totalQuestions: Number(stat.totalQuestions),
          averageQuality: Number(stat.averageQuality || 0).toFixed(1),
          totalCacheHits: Number(stat.totalCacheHits || 0),
          lastActivity: stat.lastActivity,
          totalAlerts: Number(alerts?.totalAlerts || 0),
          unresolvedAlerts: Number(alerts?.unresolvedAlerts || 0),
        };
      });

      // 獲取總數
      const totalResult = await database
        .select({ count: sql<number>`count(distinct ${qaCache.createdBy})` })
        .from(qaCache)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      const total = Number(totalResult[0]?.count || 0);

      return {
        records,
        total,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(total / input.pageSize),
      };
    }),

  /**
   * 獲取單個學員的詳細學習記錄
   */
  getStudentDetail: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        page: z.number().default(1),
        pageSize: z.number().default(50),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      const offset = (input.page - 1) * input.pageSize;

      // 構建查詢條件
      const conditions = [eq(qaCache.createdBy, input.userId)];
      if (input.startDate) {
        conditions.push(gte(qaCache.createdAt, input.startDate));
      }
      if (input.endDate) {
        conditions.push(lte(qaCache.createdAt, input.endDate));
      }

      // 獲取學員資訊
      const [user] = await database.select().from(users).where(eq(users.id, input.userId));

      // 獲取學員的統計資訊
      const [stats] = await database
        .select({
          totalQuestions: sql<number>`count(*)`,
          averageQuality: sql<number>`avg(${qaCache.qualityScore})`,
          totalCacheHits: sql<number>`sum(${qaCache.hitCount})`,
          tokensSaved: sql<number>`sum(${qaCache.tokensSaved})`,
        })
        .from(qaCache)
        .where(and(...conditions));

      // 獲取學員的問答記錄
      const questions = await database
        .select()
        .from(qaCache)
        .where(and(...conditions))
        .orderBy(desc(qaCache.createdAt))
        .limit(input.pageSize)
        .offset(offset);

      // 獲取學員的警告記錄
      const alerts = await database
        .select()
        .from(studentBehaviorAlerts)
        .where(eq(studentBehaviorAlerts.userId, input.userId))
        .orderBy(desc(studentBehaviorAlerts.createdAt))
        .limit(10);

      // 獲取總數
      const [totalResult] = await database
        .select({ count: sql<number>`count(*)` })
        .from(qaCache)
        .where(and(...conditions));

      const total = Number(totalResult?.count || 0);

      return {
        user: {
          id: user?.id,
          name: user?.nickname || user?.name || "未知用戶",
          email: user?.email,
        },
        stats: {
          totalQuestions: Number(stats?.totalQuestions || 0),
          averageQuality: Number(stats?.averageQuality || 0).toFixed(1),
          totalCacheHits: Number(stats?.totalCacheHits || 0),
          tokensSaved: Number(stats?.tokensSaved || 0),
        },
        questions: questions.map((q) => ({
          id: q.id,
          question: q.question,
          answer: q.answer,
          image: q.image,
          category: q.category,
          qualityScore: q.qualityScore,
          hitCount: q.hitCount,
          conversationId: q.conversationId,
          sessionId: q.sessionId,
          messageIndex: q.messageIndex,
          createdAt: q.createdAt,
        })),
        alerts: alerts.map((a) => ({
          id: a.id,
          alertType: a.alertType,
          severity: a.severity,
          description: a.description,
          evidence: a.evidence,
          isResolved: a.isResolved,
          createdAt: a.createdAt,
        })),
        total,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(total / input.pageSize),
      };
    }),

  /**
   * 獲取異常警告列表
   */
  getBehaviorAlerts: adminProcedure
    .input(
      z.object({
        severity: z.enum(["low", "medium", "high", "critical"]).optional(),
        alertType: z
          .enum(["low_quality_questions", "repeated_questions", "unrelated_questions", "abnormal_frequency", "suspicious_behavior"])
          .optional(),
        isResolved: z.boolean().optional(),
        page: z.number().default(1),
        pageSize: z.number().default(20),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      const offset = (input.page - 1) * input.pageSize;

      // 構建查詢條件
      const conditions = [];
      if (input.severity) {
        conditions.push(eq(studentBehaviorAlerts.severity, input.severity));
      }
      if (input.alertType) {
        conditions.push(eq(studentBehaviorAlerts.alertType, input.alertType));
      }
      if (input.isResolved !== undefined) {
        conditions.push(eq(studentBehaviorAlerts.isResolved, input.isResolved ? 1 : 0));
      }

      // 獲取警告列表
      const alerts = await database
        .select()
        .from(studentBehaviorAlerts)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(studentBehaviorAlerts.severity), desc(studentBehaviorAlerts.createdAt))
        .limit(input.pageSize)
        .offset(offset);

      // 獲取學員資訊
      const userIds = [...new Set(alerts.map((alert) => alert.userId))];
      const usersData = userIds.length > 0
        ? await database.select().from(users).where(sql`${users.id} IN (${sql.join(userIds, sql`, `)})`)
        : [];

      const usersMap = new Map(usersData.map((user) => [user.id, user]));

      // 組合結果
      const records = alerts.map((alert) => {
        const user = usersMap.get(alert.userId);

        return {
          id: alert.id,
          userId: alert.userId,
          userName: user?.nickname || user?.name || "未知用戶",
          sessionId: alert.sessionId,
          alertType: alert.alertType,
          severity: alert.severity,
          description: alert.description,
          evidence: alert.evidence,
          isResolved: alert.isResolved === 1,
          resolvedBy: alert.resolvedBy,
          resolvedAt: alert.resolvedAt,
          createdAt: alert.createdAt,
        };
      });

      // 獲取總數
      const [totalResult] = await database
        .select({ count: sql<number>`count(*)` })
        .from(studentBehaviorAlerts)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      const total = Number(totalResult?.count || 0);

      return {
        records,
        total,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(total / input.pageSize),
      };
    }),

  /**
   * 標記警告為已處理
   */
  resolveAlert: adminProcedure
    .input(
      z.object({
        alertId: z.number(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連接失敗");
      }

      await database
        .update(studentBehaviorAlerts)
        .set({
          isResolved: 1,
          resolvedBy: ctx.user.id,
          resolvedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        })
        .where(eq(studentBehaviorAlerts.id, input.alertId));

      return { success: true };
    }),

  /**
   * 獲取學習行為分析統計
   */
  getBehaviorStats: adminProcedure.query(async () => {
    const database = await getDb();
    if (!database) {
      throw new Error("資料庫連接失敗");
    }

    // 獲取警告統計
    const alertStats = await database
      .select({
        severity: studentBehaviorAlerts.severity,
        count: sql<number>`count(*)`,
      })
      .from(studentBehaviorAlerts)
      .where(eq(studentBehaviorAlerts.isResolved, 0))
      .groupBy(studentBehaviorAlerts.severity);

    const alertTypeStats = await database
      .select({
        alertType: studentBehaviorAlerts.alertType,
        count: sql<number>`count(*)`,
      })
      .from(studentBehaviorAlerts)
      .where(eq(studentBehaviorAlerts.isResolved, 0))
      .groupBy(studentBehaviorAlerts.alertType);

    // 獲取問題質量統計
    const qualityStats = await database
      .select({
        averageQuality: sql<number>`avg(${qaCache.qualityScore})`,
        totalQuestions: sql<number>`count(*)`,
      })
      .from(qaCache);

    return {
      alertStats: alertStats.map((stat) => ({
        severity: stat.severity,
        count: Number(stat.count),
      })),
      alertTypeStats: alertTypeStats.map((stat) => ({
        alertType: stat.alertType,
        count: Number(stat.count),
      })),
      qualityStats: {
        averageQuality: Number(qualityStats[0]?.averageQuality || 0).toFixed(1),
        totalQuestions: Number(qualityStats[0]?.totalQuestions || 0),
      },
    };
  }),
});
