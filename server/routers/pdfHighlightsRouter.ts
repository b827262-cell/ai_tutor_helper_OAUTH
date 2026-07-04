import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { pdfHighlights } from "../../drizzle/schema";
import { and, eq } from "drizzle-orm";

// 新版線段格式（對應 PdfViewer.tsx 的 HighlightMark 介面）
const HighlightMarkSchema = z.object({
  x0: z.number(),
  y0: z.number(),
  x1: z.number(),
  y1: z.number(),
  color: z.string(),
  lineWidth: z.number(),
  type: z.enum(["highlighter", "pen", "eraser", "line", "rect", "ellipse", "sticky"]).optional(),
  text: z.string().optional(),
  bgColor: z.string().optional(),
  collapsed: z.boolean().optional(),
  strokeId: z.string().optional(),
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

      // 插入新標記（每個 mark 一筆，color 欄位取第一個 mark 的顏色作為代表）
      if (input.marks.length > 0) {
        // 按 strokeId 分組，每個筆劃存一筆（paths 欄位存整個筆劃的所有線段）
        const strokeGroups = new Map<string, typeof input.marks>();
        for (const mark of input.marks) {
          const sid = mark.strokeId ?? `single_${mark.x0}_${mark.y0}`;
          if (!strokeGroups.has(sid)) strokeGroups.set(sid, []);
          strokeGroups.get(sid)!.push(mark);
        }

        await db.insert(pdfHighlights).values(
          Array.from(strokeGroups.entries()).map(([, marks]) => ({
            userId: ctx.user.id,
            bookId: input.bookId,
            pageNumber: input.pageNumber,
            color: marks[0].color,
            paths: marks, // 儲存整個筆劃的所有線段（新版格式）
            createdAt: now,
            updatedAt: now,
          }))
        );
      }

      return { success: true };
    }),

  // 清除某本書所有頁的所有標記（用於清除舊版格式資料）
  clearAllHighlights: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      await db
        .delete(pdfHighlights)
        .where(
          and(
            eq(pdfHighlights.userId, ctx.user.id),
            eq(pdfHighlights.bookId, input.bookId)
          )
        );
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
