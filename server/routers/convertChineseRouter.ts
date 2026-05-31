import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  smartBooks,
  smartBookChapters,
  teacherMaterials,
  materialContents,
  learningMaterials,
} from "../../drizzle/schema";
import { eq } from "drizzle-orm";

// opencc-js 使用 dynamic import（ESM 套件）
let _converter: ((text: string) => string) | null = null;
async function getConverter(): Promise<(text: string) => string> {
  if (_converter) return _converter;
  const OpenCC = await import("opencc-js");
  _converter = OpenCC.Converter({ from: "cn", to: "twp" });
  return _converter!;
}

/** 安全轉換：若輸入為 null/undefined 則回傳原值 */
async function toTW(text: string | null | undefined): Promise<string | null | undefined> {
  if (!text) return text;
  const conv = await getConverter();
  return conv(text);
}

export const convertChineseRouter = router({
  /** 將指定智能書本的所有文字欄位從簡體轉為繁體 */
  convertBookToTraditional: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 1. 取得書本
      const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到書本" });

      // 2. 轉換書本主要欄位
      const newTitle = await toTW(book.title) ?? book.title;
      const newDesc = await toTW(book.description);
      const newText = book.extractedText ? await toTW(book.extractedText) : book.extractedText;
      await db.update(smartBooks)
        .set({ title: newTitle, description: newDesc, extractedText: newText })
        .where(eq(smartBooks.id, input.bookId));

      // 3. 取得所有章節並逐一轉換
      const chapters = await db.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));
      let chaptersConverted = 0;
      for (const chapter of chapters) {
        const cTitle = await toTW(chapter.title) ?? chapter.title;
        const cSummary = await toTW(chapter.summary);
        await db.update(smartBookChapters)
          .set({ title: cTitle, summary: cSummary })
          .where(eq(smartBookChapters.id, chapter.id));
        chaptersConverted++;
      }

      return {
        success: true,
        message: `書本「${newTitle}」已完成簡繁轉換，共轉換 ${chaptersConverted} 個章節。`,
        chaptersConverted,
      };
    }),

  /** 將指定智能學堂教材的所有文字欄位從簡體轉為繁體 */
  convertMaterialToTraditional: adminProcedure
    .input(z.object({ materialId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 1. 取得教材
      const [material] = await db.select().from(teacherMaterials).where(eq(teacherMaterials.id, input.materialId)).limit(1);
      if (!material) throw new TRPCError({ code: "NOT_FOUND", message: "找不到教材" });

      // 2. 轉換教材主要欄位
      const newTitle = await toTW(material.title) ?? material.title;
      const newDesc = await toTW(material.description);
      await db.update(teacherMaterials)
        .set({ title: newTitle, description: newDesc })
        .where(eq(teacherMaterials.id, input.materialId));

      // 3. 取得所有內容分段並逐一轉換
      const contents = await db.select().from(materialContents).where(eq(materialContents.materialId, input.materialId));
      let chunksConverted = 0;
      for (const chunk of contents) {
        const newContent = await toTW(chunk.content) ?? chunk.content;
        const newChapterTitle = await toTW(chunk.chapterTitle);
        await db.update(materialContents)
          .set({ content: newContent, chapterTitle: newChapterTitle })
          .where(eq(materialContents.id, chunk.id));
        chunksConverted++;
      }

      return {
        success: true,
        message: `教材「${newTitle}」已完成簡繁轉換，共轉換 ${chunksConverted} 個段落。`,
        chunksConverted,
      };
    }),

  /** 將指定智能題庫（learningMaterials）的文字欄位從簡體轉為繁體 */
  convertLearningMaterialToTraditional: adminProcedure
    .input(z.object({ materialId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const [lm] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!lm) throw new TRPCError({ code: "NOT_FOUND", message: "找不到智能題庫" });

      const newTitle = await toTW(lm.title) ?? lm.title;
      const newSummary = await toTW(lm.summary);
      const newKeywords = await toTW(lm.keywords);
      const newFullText = lm.fullText ? await toTW(lm.fullText) : lm.fullText;

      await db.update(learningMaterials)
        .set({ title: newTitle, summary: newSummary, keywords: newKeywords, fullText: newFullText })
        .where(eq(learningMaterials.id, input.materialId));

      return {
        success: true,
        message: `智能題庫「${newTitle}」已完成簡繁轉換。`,
      };
    }),
});
