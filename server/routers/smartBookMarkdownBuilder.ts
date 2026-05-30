/**
 * 智能書本「一鍵建庫」功能
 * 逐頁呼叫 AI 將書本文字解析成結構化 Markdown，存入 page_ai_response_cache
 * 智能問答優先讀取 MD，避免幻覺
 */
import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { pageAiResponseCache, smartBooks } from "../../drizzle/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";

export const PAGE_MARKDOWN_TYPE = "page_markdown";

/** 查詢一鍵建庫進度 */
export const getMarkdownBuildProgress = adminProcedure
  .input(z.object({ bookId: z.number() }))
  .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2
      .select({ totalPages: smartBooks.totalPages, title: smartBooks.title })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    const doneRows = await db2
      .select({ page: pageAiResponseCache.page })
      .from(pageAiResponseCache)
      .where(
        and(
          eq(pageAiResponseCache.bookId, input.bookId),
          eq(pageAiResponseCache.questionType, PAGE_MARKDOWN_TYPE)
        )
      );

    // 去重：因為 unique constraint 可能未生效，用 Set 確保每頁只計算一次
    const donePageSet = [...new Set(doneRows.map((r) => r.page))];

    return {
      totalPages: book.totalPages,
      donePages: donePageSet.length,
      donePageSet,
      title: book.title,
    };
  });

/** 解析單頁 Markdown（一鍵建庫逐頁呼叫） */
export const buildPageMarkdown = adminProcedure
  .input(z.object({ bookId: z.number(), page: z.number() }))
  .mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得書本資料
    const [book] = await db2
      .select({
        extractedText: smartBooks.extractedText,
        pageIndex: smartBooks.pageIndex,
        title: smartBooks.title,
      })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));

    if (!book || !book.extractedText || !book.pageIndex) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "書本尚未建立頁面索引" });
    }

    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
    const pageEntry = pageIndex.find((p) => p.page === input.page);
    if (!pageEntry) {
      return { skipped: true, reason: "頁碼不存在" };
    }

    const rawText = (book.extractedText as string).slice(pageEntry.startChar, pageEntry.endChar);
    if (!rawText.trim()) {
      return { skipped: true, reason: "空白頁" };
    }

    // 呼叫 AI 解析成結構化 Markdown
    const response = await invokeLLM({
      messages: [
        {
          role: "system",
          content: `你是一個教育內容整理專家。請將以下書本頁面的原始文字，整理成清晰的 Markdown 格式。
要求：
1. 保留所有內容，不得刪除任何資訊
2. 識別標題、段落、題目、選項、答案、解析
3. 題目用 **第X題** 標示，選項用 (A)(B)(C)(D) 格式
4. 答案用 > 答案：X 格式
5. 重要概念用 **粗體** 標示
6. 使用繁體中文回覆`,
        },
        {
          role: "user",
          content: `書名：《${book.title}》第${input.page}頁\n\n原始文字：\n${rawText}`,
        },
      ],
    });

    const markdown = response?.choices?.[0]?.message?.content ?? rawText;
    const now = Date.now();

    await db2
      .insert(pageAiResponseCache)
      .values({
        bookId: input.bookId,
        page: input.page,
        questionType: PAGE_MARKDOWN_TYPE,
        response: markdown,
        hitCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({ set: { response: markdown, updatedAt: now } });

    return { success: true, page: input.page };
  });

/** 查詢單頁 Markdown 內容 */
export const getPageMarkdown = adminProcedure
  .input(z.object({ bookId: z.number(), page: z.number() }))
  .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [row] = await db2
      .select({ response: pageAiResponseCache.response, updatedAt: pageAiResponseCache.updatedAt })
      .from(pageAiResponseCache)
      .where(
        and(
          eq(pageAiResponseCache.bookId, input.bookId),
          eq(pageAiResponseCache.page, input.page),
          eq(pageAiResponseCache.questionType, PAGE_MARKDOWN_TYPE)
        )
      );

    if (!row) return null;
    return { markdown: row.response, updatedAt: row.updatedAt };
  });

/** OCR 圖片辨識文字 */
export const ocrImageText = adminProcedure
  .input(z.object({
    base64Image: z.string(), // data:image/...;base64,...
  }))
  .mutation(async ({ input }) => {
    const response = await invokeLLM({
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image_url",
              image_url: { url: input.base64Image, detail: "high" },
            },
            {
              type: "text",
              text: "請直接輸出圖片中的文字內容，不要加任何解釋或格式化，只輸出原始文字。",
            },
          ],
        },
      ],
    });
    const text = response?.choices?.[0]?.message?.content ?? "";
    return { text: text.trim() };
  });

export const PAGE_RAW_TEXT_TYPE = "page_raw_text";

/** 查詢原文提取進度 */
export const getRawTextProgress = adminProcedure
  .input(z.object({ bookId: z.number() }))
  .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2
      .select({ totalPages: smartBooks.totalPages, title: smartBooks.title })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    const doneRows = await db2
      .select({ page: pageAiResponseCache.page })
      .from(pageAiResponseCache)
      .where(and(
        eq(pageAiResponseCache.bookId, input.bookId),
        eq(pageAiResponseCache.questionType, PAGE_RAW_TEXT_TYPE)
      ));
    const donePageSet = [...new Set(doneRows.map((r) => r.page))];
    return { totalPages: book.totalPages, donePages: donePageSet.length, donePageSet, title: book.title };
  });

/** 提取單頁原文（直接從 extractedText 切割，不呼叫 AI） */
export const buildPageRawText = adminProcedure
  .input(z.object({ bookId: z.number(), page: z.number() }))
  .mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2
      .select({ extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex, title: smartBooks.title })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));
    if (!book || !book.extractedText || !book.pageIndex) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "書本尚未建立頁面索引" });
    }
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
    const pageEntry = pageIndex.find((p) => p.page === input.page);
    if (!pageEntry) return { skipped: true, reason: "頁碼不存在" };
    const rawText = (book.extractedText as string).slice(pageEntry.startChar, pageEntry.endChar);
    if (!rawText.trim()) return { skipped: true, reason: "空白頁" };
    const now = Date.now();
    await db2
      .insert(pageAiResponseCache)
      .values({ bookId: input.bookId, page: input.page, questionType: PAGE_RAW_TEXT_TYPE, response: rawText.trim(), hitCount: 0, createdAt: now, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { response: rawText.trim(), updatedAt: now } });
    return { success: true, page: input.page };
  });

/** 一鍵建庫 Router */
export const smartBookMarkdownRouter = router({
  getProgress: getMarkdownBuildProgress,
  buildPage: buildPageMarkdown,
  getPageMarkdown: getPageMarkdown,
  ocrImage: ocrImageText,
  getRawTextProgress: getRawTextProgress,
  buildPageRawText: buildPageRawText,
});
