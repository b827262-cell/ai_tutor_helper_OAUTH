/**
 * pdfImageNotesRouter — PDF 頁面圖片筆記 CRUD
 * 每個筆記對應一個書本的某一頁，儲存截圖+繪圖板合併圖（S3 URL）和向量資料（JSON）
 */
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { pdfImageNotes } from "../../drizzle/schema";
import { and, eq, desc, sql } from "drizzle-orm";
import { storagePut } from "../storage";
import { TRPCError } from "@trpc/server";

function randomSuffix() {
  return Math.random().toString(36).slice(2, 10);
}

let ensurePdfImageNotesSchemaPromise: Promise<void> | null = null;

function isDuplicateColumnError(error: unknown) {
  const err = error as { code?: string; errno?: number; message?: string };
  return err?.code === "ER_DUP_FIELDNAME" || err?.errno === 1060 || String(err?.message ?? "").includes("Duplicate column name");
}

async function ensurePdfImageNotesSchema(db: Awaited<ReturnType<typeof getDb>>) {
  if (!db) return;
  if (!ensurePdfImageNotesSchemaPromise) {
    ensurePdfImageNotesSchemaPromise = (async () => {
      await db.execute(sql.raw(`
        CREATE TABLE IF NOT EXISTS pdf_image_notes (
          id int AUTO_INCREMENT NOT NULL,
          user_id int NOT NULL,
          book_id int NOT NULL,
          page_number int NOT NULL,
          source varchar(20) NOT NULL DEFAULT 'book',
          title varchar(200),
          image_url varchar(1000) NOT NULL,
          background_image_url varchar(1000),
          drawing_json longtext,
          chapter_name varchar(255),
          sort_order int NOT NULL DEFAULT 0,
          video_time_sec int,
          unit_id int,
          created_at bigint NOT NULL,
          updated_at bigint NOT NULL,
          PRIMARY KEY (id),
          INDEX pin_userId_bookId_idx (user_id, book_id),
          INDEX pin_userId_bookId_page_idx (user_id, book_id, page_number)
        )
      `));

      const rows = await db.execute(sql.raw(`
        SELECT COLUMN_NAME
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'pdf_image_notes'
      `));
      const columnRows = Array.isArray(rows) && Array.isArray((rows as any)[0]) ? (rows as any)[0] : Array.isArray(rows) ? rows : [];
      const columns = new Set(columnRows.map((row: any) => String(row.COLUMN_NAME ?? row.column_name ?? "").toLowerCase()));
      const missingColumns: Array<[string, string]> = [
        ["source", "ALTER TABLE pdf_image_notes ADD COLUMN source varchar(20) NOT NULL DEFAULT 'book' AFTER page_number"],
        ["title", "ALTER TABLE pdf_image_notes ADD COLUMN title varchar(200) AFTER source"],
        ["background_image_url", "ALTER TABLE pdf_image_notes ADD COLUMN background_image_url varchar(1000) AFTER image_url"],
        ["drawing_json", "ALTER TABLE pdf_image_notes ADD COLUMN drawing_json longtext AFTER background_image_url"],
        ["chapter_name", "ALTER TABLE pdf_image_notes ADD COLUMN chapter_name varchar(255) AFTER drawing_json"],
        ["sort_order", "ALTER TABLE pdf_image_notes ADD COLUMN sort_order int NOT NULL DEFAULT 0 AFTER chapter_name"],
        ["video_time_sec", "ALTER TABLE pdf_image_notes ADD COLUMN video_time_sec int AFTER sort_order"],
        ["unit_id", "ALTER TABLE pdf_image_notes ADD COLUMN unit_id int AFTER video_time_sec"],
      ];
      for (const [column, statement] of missingColumns) {
        if (!columns.has(column)) {
          try {
            await db.execute(sql.raw(statement));
          } catch (error) {
            if (!isDuplicateColumnError(error)) throw error;
          }
        }
      }
    })().catch((error) => {
      ensurePdfImageNotesSchemaPromise = null;
      throw error;
    });
  }
  await ensurePdfImageNotesSchemaPromise;
}

async function getReadyDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "DB unavailable" });
  await ensurePdfImageNotesSchema(db);
  return db;
}

export const pdfImageNotesRouter = router({
  // 取得某書本所有圖片筆記
  listByBook: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getReadyDb();
      const notes = await db
        .select()
        .from(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.userId, ctx.user.id),
            eq(pdfImageNotes.bookId, input.bookId)
          )
        )
        .orderBy(desc(pdfImageNotes.pageNumber), desc(pdfImageNotes.createdAt));
      return notes;
    }),

  // 取得某書本某頁的所有圖片筆記（支援 source 篩選）
  getByPage: protectedProcedure
    .input(z.object({ bookId: z.number(), pageNumber: z.number(), source: z.enum(["book", "lecture"]).optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getReadyDb();
      const conditions = [
        eq(pdfImageNotes.userId, ctx.user.id),
        eq(pdfImageNotes.bookId, input.bookId),
        eq(pdfImageNotes.pageNumber, input.pageNumber),
        ...(input.source ? [eq(pdfImageNotes.source, input.source)] : []),
      ];
      const notes = await db
        .select()
        .from(pdfImageNotes)
        .where(and(...conditions))
        .orderBy(desc(pdfImageNotes.sortOrder), desc(pdfImageNotes.createdAt));
      return notes;
    }),

  // 取得某書本所有有筆記的頁碼列表（支援 source 篩選）
  getPagesWithNotes: protectedProcedure
    .input(z.object({ bookId: z.number(), source: z.enum(["book", "lecture"]).optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getReadyDb();
      const conditions = [
        eq(pdfImageNotes.userId, ctx.user.id),
        eq(pdfImageNotes.bookId, input.bookId),
        ...(input.source ? [eq(pdfImageNotes.source, input.source)] : []),
      ];
      const rows = await db
        .selectDistinct({ pageNumber: pdfImageNotes.pageNumber })
        .from(pdfImageNotes)
        .where(and(...conditions));
      return rows.map((r) => r.pageNumber);
    }),

  // 新增或覆蓋圖片筆記
  save: protectedProcedure
    .input(
      z.object({
        bookId: z.number(),
        pageNumber: z.number(),
        source: z.enum(["book", "lecture"]).optional(), // 來源
        // 支援兩種輸入方式：
        imageDataUrl: z.string().optional(), // base64 data URL（新截圖）
        imageUrl: z.string().optional(),     // 已有 S3 URL（編輯既有筆記時）
        backgroundImageUrl: z.string().optional(), // 原始 PDF 底圖 URL（已上傳 S3，編輯既有筆記時傳入）
        backgroundImageDataUrl: z.string().optional(), // 原始 PDF 底圖 data URL（新建筆記時傳入，後端自動上傳 S3）
        clearBackgroundImage: z.boolean().optional(), // 純手寫筆記：清除既有 PDF 底圖
        thumbnailUrl: z.string().optional(), // 縮略圖（可選）
        drawingJson: z.string().optional(), // DrawItem[] JSON
        title: z.string().optional(),
        id: z.number().optional(),          // 若有則覆蓋，否則新增
        overwriteId: z.number().optional(), // 對映舊版參數名
        videoTimeSec: z.number().optional(), // 截圖時影片秒數
        unitId: z.number().optional(),       // 課程單元 ID
        chapterName: z.string().max(255).optional(), // 章節名稱快照
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getReadyDb();
      const now = Date.now();

      let imageUrl: string;
      let resolvedBgImageUrl: string | null = null;

      // 處理底圖：若有 data URL 則上傳 S3，若有 URL 則直接使用
      if (input.backgroundImageDataUrl) {
        const bgMimeMatch = input.backgroundImageDataUrl.match(/^data:(image\/\w+);base64,/);
        const bgMimeType = bgMimeMatch ? bgMimeMatch[1] : "image/png";
        const bgExt = bgMimeType === "image/jpeg" ? "jpg" : "png";
        const bgBase64 = input.backgroundImageDataUrl.replace(/^data:image\/\w+;base64,/, "");
        const bgBuffer = Buffer.from(bgBase64, "base64");
        const bgKey = `pdf-image-notes/${ctx.user.id}/${input.bookId}/bg-page${input.pageNumber}-${randomSuffix()}.${bgExt}`;
        const bgResult = await storagePut(bgKey, bgBuffer, bgMimeType);
        resolvedBgImageUrl = bgResult.url;
      } else if (input.backgroundImageUrl) {
        resolvedBgImageUrl = input.backgroundImageUrl;
      }

      if (input.imageUrl) {
        // 編輯既有筆記：保留原有截圖 URL
        imageUrl = input.imageUrl;
      } else if (input.imageDataUrl) {
        // 上傳新截圖到 S3
        // 支援 PNG 和 JPEG 格式
        const mimeMatch = input.imageDataUrl.match(/^data:(image\/\w+);base64,/);
        const mimeType = mimeMatch ? mimeMatch[1] : "image/png";
        const ext = mimeType === "image/jpeg" ? "jpg" : "png";
        const base64 = input.imageDataUrl.replace(/^data:image\/\w+;base64,/, "");
        const buffer = Buffer.from(base64, "base64");
        const fileKey = `pdf-image-notes/${ctx.user.id}/${input.bookId}/page${input.pageNumber}-${randomSuffix()}.${ext}`;
        const result = await storagePut(fileKey, buffer, mimeType);
        imageUrl = result.url;
      } else {
        throw new TRPCError({ code: "BAD_REQUEST", message: "imageDataUrl 或 imageUrl 必須提供其一" });
      }

      // 計算現有筆記數量（用於標題）
      const existingRows = await db
        .select({ id: pdfImageNotes.id })
        .from(pdfImageNotes)
        .where(
          and(
            eq(pdfImageNotes.userId, ctx.user.id),
            eq(pdfImageNotes.bookId, input.bookId),
            eq(pdfImageNotes.pageNumber, input.pageNumber)
          )
        );
      const title = input.title || `第 ${input.pageNumber} 頁 筆記 ${existingRows.length + 1}`;

      const overwriteId = input.id ?? input.overwriteId;
      if (overwriteId) {
        // 覆蓋現有筆記
        await db
          .update(pdfImageNotes)
          .set({
            imageUrl,
            ...(input.clearBackgroundImage ? { backgroundImageUrl: null } : resolvedBgImageUrl !== null ? { backgroundImageUrl: resolvedBgImageUrl } : {}),
            drawingJson: input.drawingJson ?? null,
            chapterName: input.chapterName ?? null,
            title,
            updatedAt: now,
          })
          .where(
            and(
              eq(pdfImageNotes.id, overwriteId),
              eq(pdfImageNotes.userId, ctx.user.id)
            )
          );
        return { id: overwriteId, imageUrl };
      } else {
        // 新增筆記
        const [result] = await db.insert(pdfImageNotes).values({
          userId: ctx.user.id,
          bookId: input.bookId,
          pageNumber: input.pageNumber,
          source: input.source ?? "book",
          title,
          imageUrl,
          backgroundImageUrl: resolvedBgImageUrl,
          drawingJson: input.drawingJson ?? null,
          chapterName: input.chapterName ?? null,
          sortOrder: existingRows.length,
          videoTimeSec: input.videoTimeSec ?? null,
          unitId: input.unitId ?? null,
          createdAt: now,
          updatedAt: now,
        });
        return { id: (result as any).insertId as number, imageUrl };
      }
    }),

  // 取得該使用者所有書本的畫板筆記（含書本標題）
  listAll: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getReadyDb();
      const { smartBooks } = await import("../../drizzle/schema");
      const rows = await db
        .select({
          id: pdfImageNotes.id,
          bookId: pdfImageNotes.bookId,
          pageNumber: pdfImageNotes.pageNumber,
          source: pdfImageNotes.source,
          title: pdfImageNotes.title,
          imageUrl: pdfImageNotes.imageUrl,
          backgroundImageUrl: pdfImageNotes.backgroundImageUrl,
          drawingJson: pdfImageNotes.drawingJson,
          videoTimeSec: pdfImageNotes.videoTimeSec,
          unitId: pdfImageNotes.unitId,
          createdAt: pdfImageNotes.createdAt,
          updatedAt: pdfImageNotes.updatedAt,
          bookTitle: smartBooks.title,
          bookCoverUrl: smartBooks.coverImageUrl,
        })
        .from(pdfImageNotes)
        .leftJoin(smartBooks, eq(smartBooks.id, pdfImageNotes.bookId))
        .where(eq(pdfImageNotes.userId, ctx.user.id))
        .orderBy(desc(pdfImageNotes.updatedAt));
      return rows;
    }),

  // 更新筆記標題
  updateTitle: protectedProcedure
    .input(z.object({ id: z.number(), title: z.string().min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getReadyDb();
      await db
        .update(pdfImageNotes)
        .set({ title: input.title, updatedAt: Date.now() })
        .where(
          and(
            eq(pdfImageNotes.id, input.id),
            eq(pdfImageNotes.userId, ctx.user.id)
          )
        );
      return { success: true };
    }),

  // 删除圖片筆記
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getReadyDb();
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
