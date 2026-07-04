import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { checklistSubmissions } from "../../drizzle/schema";
import { desc, eq, gte, count, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

// 檢核項目 schema
const checklistItemSchema = z.object({
  id: z.string(),
  category: z.string(),
  item: z.string(),
  status: z.enum(["pass", "fail", "na", "untested"]),
  note: z.string().optional(),
});

export const checklistRouter = router({
  // 提交檢核表
  submit: protectedProcedure
    .input(z.object({
      testedModule: z.enum(["ai_tutor", "smart_book", "both"]),
      overallRating: z.number().min(1).max(5).optional(),
      overallComment: z.string().optional(),
      checklistItems: z.array(checklistItemSchema),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const now = Date.now();
      const passCount = input.checklistItems.filter(i => i.status === "pass").length;
      const failCount = input.checklistItems.filter(i => i.status === "fail").length;
      const naCount = input.checklistItems.filter(i => i.status === "na").length;

      const [result] = await db.insert(checklistSubmissions).values({
        userId: ctx.user.id,
        userName: ctx.user.name || ctx.user.nickname || "匿名",
        userRole: ctx.user.role,
        testedModule: input.testedModule,
        overallRating: input.overallRating,
        overallComment: input.overallComment,
        checklistItems: JSON.stringify(input.checklistItems),
        passCount,
        failCount,
        naCount,
        status: "submitted",
        createdAt: now,
        updatedAt: now,
      });

      return { success: true, id: (result as any).insertId };
    }),

  // 查詢自己的提交記錄
  mySubmissions: protectedProcedure
    .input(z.object({
      limit: z.number().min(1).max(50).default(10),
      offset: z.number().default(0),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const rows = await db
        .select()
        .from(checklistSubmissions)
        .where(eq(checklistSubmissions.userId, ctx.user.id))
        .orderBy(desc(checklistSubmissions.createdAt))
        .limit(input.limit)
        .offset(input.offset);
      return rows;
    }),

  // 管理員：查詢所有提交記錄
  adminList: protectedProcedure
    .input(z.object({
      limit: z.number().min(1).max(100).default(20),
      offset: z.number().default(0),
      module: z.enum(["ai_tutor", "smart_book", "both", "all"]).default("all"),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "僅管理員可查看" });
      }
      const db = await getDb();

      const whereClause = input.module !== "all"
        ? eq(checklistSubmissions.testedModule, input.module)
        : undefined;

      const rows = await db
        .select()
        .from(checklistSubmissions)
        .where(whereClause)
        .orderBy(desc(checklistSubmissions.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      const [totalRow] = await db
        .select({ total: count() })
        .from(checklistSubmissions)
        .where(whereClause);

      return { rows, total: totalRow?.total ?? 0 };
    }),

  // 管理員：統計摘要
  adminStats: protectedProcedure
    .query(async ({ ctx }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "僅管理員可查看" });
      }
      const db = await getDb();

      const [totals] = await db
        .select({
          totalSubmissions: count(),
          totalPass: sql<number>`SUM(pass_count)`,
          totalFail: sql<number>`SUM(fail_count)`,
          avgRating: sql<number>`AVG(overall_rating)`,
        })
        .from(checklistSubmissions);

      // 最近 7 天提交數
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const [recentRow] = await db
        .select({ recent: count() })
        .from(checklistSubmissions)
        .where(gte(checklistSubmissions.createdAt, sevenDaysAgo));

      return {
        totalSubmissions: totals?.totalSubmissions ?? 0,
        totalPass: totals?.totalPass ?? 0,
        totalFail: totals?.totalFail ?? 0,
        avgRating: totals?.avgRating ? Number(totals.avgRating).toFixed(1) : null,
        recentSubmissions: recentRow?.recent ?? 0,
      };
    }),

  // 管理員：刪除一筆記錄
  adminDelete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "僅管理員可操作" });
      }
      const db = await getDb();
      await db.delete(checklistSubmissions).where(eq(checklistSubmissions.id, input.id));
      return { success: true };
    }),
});
