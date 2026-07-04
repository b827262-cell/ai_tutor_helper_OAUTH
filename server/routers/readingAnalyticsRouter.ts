import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { smartBookReadingEvents, smartBooks, users } from "../../drizzle/schema";

const contentTypeSchema = z.enum(["book", "handout"]);
const eventTypeSchema = z.enum(["open", "page_view"]);

function sinceDate(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

export const readingAnalyticsRouter = router({
  record: protectedProcedure
    .input(z.object({
      bookId: z.number().int().positive(),
      eventType: eventTypeSchema,
      pageNumber: z.number().int().positive().optional(),
      durationSeconds: z.number().int().min(0).max(86400).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫尚未連線" });

      const [book] = await db
        .select({ id: smartBooks.id, contentType: smartBooks.contentType })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);

      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到指定書本或講義" });

      if (input.eventType === "page_view" && !input.pageNumber) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "頁面瀏覽事件需要頁碼" });
      }

      if (input.eventType === "page_view") {
        const [recent] = await db
          .select({ id: smartBookReadingEvents.id })
          .from(smartBookReadingEvents)
          .where(and(
            eq(smartBookReadingEvents.bookId, input.bookId),
            eq(smartBookReadingEvents.userId, ctx.user.id),
            eq(smartBookReadingEvents.eventType, "page_view"),
            eq(smartBookReadingEvents.pageNumber, input.pageNumber ?? 0),
            sql`${smartBookReadingEvents.createdAt} >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)`,
          ))
          .limit(1);
        if (recent) return { success: true, skipped: true };
      }

      await db.insert(smartBookReadingEvents).values({
        bookId: input.bookId,
        userId: ctx.user.id,
        contentType: book.contentType === "handout" ? "handout" : "book",
        eventType: input.eventType,
        pageNumber: input.eventType === "page_view" ? input.pageNumber : undefined,
        durationSeconds: input.durationSeconds,
      });

      return { success: true, skipped: false };
    }),
});

export const readingAnalyticsAdminRouter = router({
  getStats: adminProcedure
    .input(z.object({
      days: z.number().int().min(1).max(365).default(30),
      contentType: contentTypeSchema.optional(),
      bookId: z.number().int().positive().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫尚未連線" });

      const since = sinceDate(input.days);
      const filters = [
        sql`${smartBookReadingEvents.createdAt} >= ${since}`,
        input.contentType ? eq(smartBookReadingEvents.contentType, input.contentType) : undefined,
        input.bookId ? eq(smartBookReadingEvents.bookId, input.bookId) : undefined,
      ].filter(Boolean) as any[];

      const where = and(...filters);

      const [overview] = await db
        .select({
          opens: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'open' THEN 1 ELSE 0 END)`,
          pageViews: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'page_view' THEN 1 ELSE 0 END)`,
          activeUsers: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.userId})`,
          activeItems: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.bookId})`,
        })
        .from(smartBookReadingEvents)
        .where(where);

      const byContentType = await db
        .select({
          contentType: smartBookReadingEvents.contentType,
          opens: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'open' THEN 1 ELSE 0 END)`,
          pageViews: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'page_view' THEN 1 ELSE 0 END)`,
          activeUsers: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.userId})`,
        })
        .from(smartBookReadingEvents)
        .where(where)
        .groupBy(smartBookReadingEvents.contentType);

      const daily = await db
        .select({
          date: sql<string>`DATE(${smartBookReadingEvents.createdAt})`,
          opens: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'open' THEN 1 ELSE 0 END)`,
          pageViews: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'page_view' THEN 1 ELSE 0 END)`,
          activeUsers: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.userId})`,
        })
        .from(smartBookReadingEvents)
        .where(where)
        .groupBy(sql`DATE(${smartBookReadingEvents.createdAt})`)
        .orderBy(sql`DATE(${smartBookReadingEvents.createdAt})`);

      const ranking = await db
        .select({
          bookId: smartBookReadingEvents.bookId,
          title: smartBooks.title,
          contentType: smartBookReadingEvents.contentType,
          opens: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'open' THEN 1 ELSE 0 END)`,
          pageViews: sql<number>`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'page_view' THEN 1 ELSE 0 END)`,
          activeUsers: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.userId})`,
          lastViewedAt: sql<string>`MAX(${smartBookReadingEvents.createdAt})`,
        })
        .from(smartBookReadingEvents)
        .leftJoin(smartBooks, eq(smartBookReadingEvents.bookId, smartBooks.id))
        .where(where)
        .groupBy(smartBookReadingEvents.bookId, smartBookReadingEvents.contentType, smartBooks.title)
        .orderBy(desc(sql`SUM(CASE WHEN ${smartBookReadingEvents.eventType} = 'page_view' THEN 1 ELSE 0 END)`))
        .limit(20);

      const pageHotspots = await db
        .select({
          bookId: smartBookReadingEvents.bookId,
          title: smartBooks.title,
          contentType: smartBookReadingEvents.contentType,
          pageNumber: smartBookReadingEvents.pageNumber,
          pageViews: sql<number>`COUNT(*)`,
          activeUsers: sql<number>`COUNT(DISTINCT ${smartBookReadingEvents.userId})`,
        })
        .from(smartBookReadingEvents)
        .leftJoin(smartBooks, eq(smartBookReadingEvents.bookId, smartBooks.id))
        .where(and(...filters, eq(smartBookReadingEvents.eventType, "page_view")))
        .groupBy(
          smartBookReadingEvents.bookId,
          smartBookReadingEvents.contentType,
          smartBooks.title,
          smartBookReadingEvents.pageNumber,
        )
        .orderBy(desc(sql`COUNT(*)`))
        .limit(input.bookId ? 80 : 30);

      const recentReaders = await db
        .select({
          userId: smartBookReadingEvents.userId,
          userName: users.name,
          userNickname: users.nickname,
          bookId: smartBookReadingEvents.bookId,
          title: smartBooks.title,
          contentType: smartBookReadingEvents.contentType,
          pageNumber: smartBookReadingEvents.pageNumber,
          eventType: smartBookReadingEvents.eventType,
          createdAt: smartBookReadingEvents.createdAt,
        })
        .from(smartBookReadingEvents)
        .leftJoin(users, eq(smartBookReadingEvents.userId, users.id))
        .leftJoin(smartBooks, eq(smartBookReadingEvents.bookId, smartBooks.id))
        .where(where)
        .orderBy(desc(smartBookReadingEvents.createdAt))
        .limit(30);

      return {
        overview: {
          opens: Number(overview?.opens ?? 0),
          pageViews: Number(overview?.pageViews ?? 0),
          activeUsers: Number(overview?.activeUsers ?? 0),
          activeItems: Number(overview?.activeItems ?? 0),
        },
        byContentType: byContentType.map((row) => ({
          contentType: row.contentType,
          opens: Number(row.opens ?? 0),
          pageViews: Number(row.pageViews ?? 0),
          activeUsers: Number(row.activeUsers ?? 0),
        })),
        daily: daily.map((row) => ({
          date: row.date,
          opens: Number(row.opens ?? 0),
          pageViews: Number(row.pageViews ?? 0),
          activeUsers: Number(row.activeUsers ?? 0),
        })),
        ranking: ranking.map((row) => ({
          ...row,
          opens: Number(row.opens ?? 0),
          pageViews: Number(row.pageViews ?? 0),
          activeUsers: Number(row.activeUsers ?? 0),
        })),
        pageHotspots: pageHotspots.map((row) => ({
          ...row,
          pageViews: Number(row.pageViews ?? 0),
          activeUsers: Number(row.activeUsers ?? 0),
        })),
        recentReaders,
      };
    }),
});
