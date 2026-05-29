/**
 * pdfImageNotesRouter — PDF 頁面圖片筆記 CRUD
 * 每個筆記對應一個書本的某一頁，儲存截圖+繪圖板合併圖（S3 URL）和向量資料（JSON）
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { pdfImageNotes } from "../../drizzle/schema";
import { and, eq, desc } from "drizzle-orm";
import { storagePut } from "../storage";
import { TRPCError } from "@trpc/server";

function randomSuffix() {
  return Math.random().toString(36).slice(2, 10);
}

export const pdfImageNotesRouter = router({
  // 取得某書本某頁的所有圖片筆記
  getByPage: protectedProcedure
    .input(z.object({ bookId: z.number(), pageNumber: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      const notes = await db
        .select()
        .from(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.userId, ctx.user.id),
            eq(pdfImageNotes.bookId, input.bookId),
            eq(pdfImageNotes.pageNumber, input.pageNumber)
          )
        )
        .orderBy(desc(pdfImageNotes.sortOrder), desc(pdfImageNotes.createdAt));
      return notes;
    }),

  // 取得某書本所有有筆記的頁碼列表
  getPagesWithNotes: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      const rows = await db
        .selectDistinct({ pageNumber: pdfImageNotes.pageNumber })
        .from(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.userId, ctx.user.id),
            eq(pdfImageNotes.bookId, input.bookId)
          )
        );
      return rows.map((r) => r.pageNumber);
    }),

  // 新增或覆蓋圖片筆記
  save: protectedProcedure
    .input(
      z.object({
        bookId: z.number(),
        pageNumber: z.number(),
        imageDataUrl: z.string(), // base64 data URL
        drawingJson: z.string().optional(), // DrawItem[] JSON
        title: z.string().optional(),
        overwriteId: z.number().optional(), // 若有則覆蓋，否則新增
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      const now = Date.now();

      // 上傳圖片到 S3
      const base64 = input.imageDataUrl.replace(/^data:image\/\w+;base64,/, "");
      const buffer = Buffer.from(base64, "base64");
      const fileKey = `pdf-image-notes/${ctx.user.id}/${input.bookId}/page${input.pageNumber}-${randomSuffix()}.png`;
      const { url: imageUrl } = await storagePut(fileKey, buffer, "image/png");

      // 計算現有筆記數量（用於標題）
      const existingCount = await db
        .select({ id: pdfImageNotes.id })
        .from(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.userId, ctx.user.id),
            eq(pdfImageNotes.bookId, input.bookId),
            eq(pdfImageNotes.pageNumber, input.pageNumber)
          )
        );
      const title = input.title || `第 ${input.pageNumber} 頁 筆記 ${existingCount.length + 1}`;

      if (input.overwriteId) {
        // 覆蓋現有筆記
        await db
          .update(pdfImageNotes)
          .set({
            imageUrl,
            drawingJson: input.drawingJson ?? null,
            title,
            updatedAt: now,
          })
          .where(
            and(
              eq(pdfImageNotes.id, input.overwriteId),
              eq(pdfImageNotes.userId, ctx.user.id)
            )
          );
        return { id: input.overwriteId, imageUrl };
      } else {
        // 新增筆記
        const [result] = await db.insert(pdfImageNotes).values({
          userId: ctx.user.id,
          bookId: input.bookId,
          pageNumber: input.pageNumber,
          title,
          imageUrl,
          drawingJson: input.drawingJson ?? null,
          sortOrder: existingCount.length,
          createdAt: now,
          updatedAt: now,
        });
        return { id: (result as any).insertId as number, imageUrl };
      }
    }),

  // 刪除圖片筆記
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
      await db
        .delete(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.id, input.id),
            eq(pdfImageNotes.userId, ctx.user.id)
          )
        );
      return { success: true };
    }),
});
