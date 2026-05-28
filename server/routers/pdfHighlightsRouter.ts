import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { pdfHighlights } from "../../drizzle/schema";
import { and, eq } from "drizzle-orm";

const HighlightPathSchema = z.object({
  x: z.number(),
  y: z.number(),
  pressure: z.number().optional(),
});

const HighlightMarkSchema = z.object({
  id: z.string(),
  color: z.string(),
  paths: z.array(z.array(HighlightPathSchema)),
});

export const pdfHighlightsRouter = router({
  // 取得某本書的所有螢光筆標記
  getHighlights: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const rows = await db
        .select()
        .from(pdfHighlights)
        .where(
          and(
            eq(pdfHighlights.userId, ctx.user.id),
            eq(pdfHighlights.bookId, input.bookId)
          )
        );
      return rows;
    }),

  // 儲存某頁的螢光筆標記（upsert：先刪除該頁所有標記，再重新插入）
  saveHighlights: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      pageNumber: z.number(),
      marks: z.array(HighlightMarkSchema),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const now = Date.now();

      // 刪除該頁的舊標記
      await db
        .delete(pdfHighlights)
        .where(
          and(
            eq(pdfHighlights.userId, ctx.user.id),
            eq(pdfHighlights.bookId, input.bookId),
            eq(pdfHighlights.pageNumber, input.pageNumber)
          )
        );

      // 插入新標記
      if (input.marks.length > 0) {
        await db.insert(pdfHighlights).values(
          input.marks.map((mark) => ({
            userId: ctx.user.id,
            bookId: input.bookId,
            pageNumber: input.pageNumber,
            color: mark.color,
            paths: mark.paths,
            createdAt: now,
            updatedAt: now,
          }))
        );
      }

      return { success: true };
    }),

  // 清除某頁的所有螢光筆標記
  clearHighlights: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      pageNumber: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      await db
        .delete(pdfHighlights)
        .where(
          and(
            eq(pdfHighlights.userId, ctx.user.id),
            eq(pdfHighlights.bookId, input.bookId),
            eq(pdfHighlights.pageNumber, input.pageNumber)
          )
        );
      return { success: true };
    }),
});
