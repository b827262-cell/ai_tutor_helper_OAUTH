import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import * as db from "../db";
import { getDb } from "../db";
import { sql } from "drizzle-orm";

/**
 * 點數管理 Router
 * 管理用戶點數的充值、消費、退款和查詢
 */
export const pointsRouter = router({
  /**
   * 獲取當前用戶點數
   */
  getMyPoints: protectedProcedure.query(async ({ ctx }) => {
    const points = await db.getUserPoints(ctx.user.id);
    return { points };
  }),

  /**
   * 獲取點數交易記錄
   */
  getMyTransactions: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(100).optional().default(50),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const transactions = await db.getPointTransactions(ctx.user.id, input?.limit);
      return transactions;
    }),

  /**
   * 充值點數（僅管理員）
   */
  charge: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        amount: z.number().min(1),
        description: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const newBalance = await db.chargePoints(
        input.userId,
        input.amount,
        input.description
      );
      return { success: true, newBalance };
    }),

  /**
   * 退款點數（僅管理員）
   */
  refund: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        amount: z.number().min(1),
        relatedId: z.number().optional(),
        relatedType: z.string().optional(),
        description: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const newBalance = await db.refundPoints(
        input.userId,
        input.amount,
        input.relatedId,
        input.relatedType,
        input.description
      );
      return { success: true, newBalance };
    }),

  /**
   * 查詢指定用戶的點數（僅管理員）
   */
  getUserPoints: adminProcedure
    .input(
      z.object({
        userId: z.number(),
      })
    )
    .query(async ({ input }) => {
      const points = await db.getUserPoints(input.userId);
      return { points };
    }),

  /**
   * 查詢指定用戶的交易記錄（僅管理員）
   */
  getUserTransactions: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        limit: z.number().min(1).max(100).optional().default(50),
      })
    )
    .query(async ({ input }) => {
      const transactions = await db.getPointTransactions(input.userId, input.limit);
      return transactions;
    }),

  /**
   * 獲取當前用戶的積分明細記錄（來自 user_points_log）
   */
  getMyPointsLog: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(100).optional().default(50),
        offset: z.number().min(0).optional().default(0),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const drizzleDb = await getDb();
      if (!drizzleDb) return { logs: [], total: 0 };
      const limit = input?.limit ?? 50;
      const offset = input?.offset ?? 0;
      const rows = await drizzleDb.execute(
        sql`SELECT id, delta, balance, reason, ref_type, ref_id, created_at
            FROM user_points_log
            WHERE user_id = ${ctx.user.id}
            ORDER BY created_at DESC
            LIMIT ${limit} OFFSET ${offset}`
      );
      const countRows = await drizzleDb.execute(
        sql`SELECT COUNT(*) as total FROM user_points_log WHERE user_id = ${ctx.user.id}`
      );
      const total = Number((countRows[0] as any[])?.[0]?.total ?? 0);
      const logs = (rows[0] as any[]).map((r: any) => ({
        id: r.id,
        delta: r.delta,
        balance: r.balance,
        reason: r.reason,
        refType: r.ref_type,
        refId: r.ref_id,
        createdAt: r.created_at,
      }));
      return { logs, total };
    }),

  /**
   * 管理者：查詢指定用戶的積分明細記錄
   */
  getUserPointsLog: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        limit: z.number().min(1).max(100).optional().default(50),
        offset: z.number().min(0).optional().default(0),
      })
    )
    .query(async ({ input }) => {
      const drizzleDb = await getDb();
      if (!drizzleDb) return { logs: [], total: 0 };
      const rows = await drizzleDb.execute(
        sql`SELECT id, delta, balance, reason, ref_type, ref_id, created_at
            FROM user_points_log
            WHERE user_id = ${input.userId}
            ORDER BY created_at DESC
            LIMIT ${input.limit} OFFSET ${input.offset}`
      );
      const countRows = await drizzleDb.execute(
        sql`SELECT COUNT(*) as total FROM user_points_log WHERE user_id = ${input.userId}`
      );
      const total = Number((countRows[0] as any[])?.[0]?.total ?? 0);
      const logs = (rows[0] as any[]).map((r: any) => ({
        id: r.id,
        delta: r.delta,
        balance: r.balance,
        reason: r.reason,
        refType: r.ref_type,
        refId: r.ref_id,
        createdAt: r.created_at,
      }));
      return { logs, total };
    }),
});
