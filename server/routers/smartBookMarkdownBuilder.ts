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
import * as OpenCC from "opencc-js";
import { execFile } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import * as https from "https";
import * as http from "http";

const execFileAsync = promisify(execFile);

/** 從 URL 下載 PDF 到暫存檔，回傳暫存路徑 */
async function downloadPdfToTemp(pdfUrl: string): Promise<string> {
  const tmpDir = '/tmp';
  const tmpFile = path.join(tmpDir, `smartbook_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
  return new Promise((resolve, reject) => {
    const protocol = pdfUrl.startsWith('https') ? https : http;
    const file = fs.createWriteStream(tmpFile);
    protocol.get(pdfUrl, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close();
        fs.unlink(tmpFile, () => {});
        downloadPdfToTemp(res.headers.location).then(resolve).catch(reject);
        return;
      }
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(tmpFile); });
    }).on('error', (e) => { fs.unlink(tmpFile, () => {}); reject(e); });
  });
}

/** 用 pdftotext 提取 PDF 指定頁的文字 */
async function extractPageFromPdf(pdfUrl: string, page: number): Promise<string> {
  let tmpFile: string | null = null;
  try {
    tmpFile = await downloadPdfToTemp(pdfUrl);
    const { stdout } = await execFileAsync(
      '/usr/bin/pdftotext',
      ['-f', String(page), '-l', String(page), '-layout', '-enc', 'UTF-8', tmpFile, '-'],
      { maxBuffer: 10 * 1024 * 1024 }
    );
    return stdout.trim();
  } finally {
    if (tmpFile) fs.unlink(tmpFile, () => {});
  }
}

const _s2twConverter = OpenCC.Converter({ from: 'cn', to: 'tw' });
function toTraditional(text: string): string {
  if (!text) return text;
  try { return _s2twConverter(text); } catch { return text; }
}

export const PAGE_MARKDOWN_TYPE = "page_markdown";
export const PAGE_RAW_TEXT_TYPE_EARLY = "page_raw_text";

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
        totalPages: smartBooks.totalPages,
        title: smartBooks.title,
      })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));

    if (!book) {
      throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    }

    // 從 page_raw_text cache 讀取原始文字（這是逐頁提取後存入的）
    const [rawCacheRow] = await db2
      .select({ response: pageAiResponseCache.response })
      .from(pageAiResponseCache)
      .where(and(
        eq(pageAiResponseCache.bookId, input.bookId),
        eq(pageAiResponseCache.page, input.page),
        eq(pageAiResponseCache.questionType, PAGE_RAW_TEXT_TYPE_EARLY),
      ))
      .limit(1);

    let rawText: string;
    if (rawCacheRow?.response?.trim()) {
      // 優先用 page_raw_text cache
      rawText = rawCacheRow.response;
    } else if (book.extractedText) {
      // fallback: 從 extractedText 切割
      const pageIndexArr = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
      if (pageIndexArr && pageIndexArr.length > 0) {
        const pageEntry = pageIndexArr.find((p) => p.page === input.page);
        if (!pageEntry) return { skipped: true, reason: "頁碼不存在" };
        rawText = (book.extractedText as string).slice(pageEntry.startChar, pageEntry.endChar);
      } else {
        const totalPages = book.totalPages || 1;
        const fullText = book.extractedText as string;
        const charsPerPage = Math.ceil(fullText.length / totalPages);
        const startChar = (input.page - 1) * charsPerPage;
        const endChar = Math.min(startChar + charsPerPage, fullText.length);
        rawText = fullText.slice(startChar, endChar);
      }
    } else {
      return { skipped: true, reason: "頁面尚未提取原文" };
    }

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
    const raw = response?.choices?.[0]?.message?.content ?? "";
    return { text: toTraditional(raw.trim()) };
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
      .select({ extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex, totalPages: smartBooks.totalPages, title: smartBooks.title, pdfUrl: smartBooks.pdfUrl })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));
    if (!book) {
      throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    }
    let rawText: string;
    if (book.extractedText) {
      // 有 extractedText：從整本書文字切割指定頁
      const pageIndexArr2 = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
      if (pageIndexArr2 && pageIndexArr2.length > 0) {
        const pageEntry = pageIndexArr2.find((p) => p.page === input.page);
        if (!pageEntry) return { skipped: true, reason: "頁碼不存在" };
        rawText = (book.extractedText as string).slice(pageEntry.startChar, pageEntry.endChar);
      } else {
        const totalPages2 = book.totalPages || 1;
        const fullText2 = book.extractedText as string;
        const charsPerPage2 = Math.ceil(fullText2.length / totalPages2);
        const startChar2 = (input.page - 1) * charsPerPage2;
        const endChar2 = Math.min(startChar2 + charsPerPage2, fullText2.length);
        rawText = fullText2.slice(startChar2, endChar2);
      }
    } else if (book.pdfUrl) {
      // 沒有 extractedText：直接從 PDF 用 pdftotext 提取指定頁
      try {
        rawText = await extractPageFromPdf(book.pdfUrl, input.page);
      } catch (e) {
        return { skipped: true, reason: `PDF 提取失敗: ${(e as Error).message}` };
      }
    } else {
      return { skipped: true, reason: "無文字來源（extractedText 和 pdfUrl 均為空）" };
    }
    if (!rawText.trim()) return { skipped: true, reason: "空白頁" };
    const now = Date.now();
    await db2
      .insert(pageAiResponseCache)
      .values({ bookId: input.bookId, page: input.page, questionType: PAGE_RAW_TEXT_TYPE, response: rawText.trim(), hitCount: 0, createdAt: now, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { response: rawText.trim(), updatedAt: now } });
    return { success: true, page: input.page };
  });

/** 辨識圖片中的頁碼數字和節標題文字 */
export const ocrPageNumber = adminProcedure
  .input(z.object({
    base64Image: z.string(), // data:image/...;base64,...
    sectionTitle: z.string().optional(), // 目前節的標題，用於比對驗證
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
              text: `這是一本書的某一頁截圖。請分析這頁內容，回傳 JSON 格式：
{
  "pageNumber": <頁碼數字，找不到則為 0>,
  "sectionTitle": "<這頁的節標題或大標題，通常在頁面頂部或內文開頭>",
  "match": <如果提供了節標題則判斷是否符合，true/false，未提供則為 null>
}${input.sectionTitle ? `
目前節的標題為：「${input.sectionTitle}」，請判斷這頁內容是否屬於這個節。` : ''}
只回傳 JSON，不要加任何其他文字。`,
            },
          ],
        },
      ],
      response_format: { type: "json_object" },
    });
    const text = (response?.choices?.[0]?.message?.content ?? "").trim();
    try {
      const parsed = JSON.parse(text);
      return {
        pageNumber: typeof parsed.pageNumber === 'number' ? parsed.pageNumber : parseInt(String(parsed.pageNumber || '0'), 10),
        sectionTitle: toTraditional(parsed.sectionTitle || ''),
        match: parsed.match ?? null,
      };
    } catch {
      const num = parseInt(text.replace(/[^0-9]/g, ''), 10);
      return { pageNumber: isNaN(num) ? 0 : num, sectionTitle: '', match: null };
    }
  });

/** 辨識目錄截圖中的多個節標題（批次更新用） */
export const ocrSectionTitles = adminProcedure
  .input(z.object({
    base64Image: z.string(), // data:image/...;base64,...
    existingTitles: z.array(z.string()).optional(), // 現有節標題，用於比對對應
  }))
  .mutation(async ({ input }) => {
    const existingHint = input.existingTitles && input.existingTitles.length > 0
      ? `\n目前已有的節標題（依序）：\n${input.existingTitles.map((t, i) => `${i + 1}. ${t}`).join('\n')}\n請將辨識到的標題與現有標題按順序對應，回傳相同數量的 titles。`
      : '';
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
              text: `這是一本解題書的目錄截圖。請辨識圖片中所有的節標題（如「題型1.1 罪刑法定原則」、「題型1.2 刑法上公務員」等），回傳 JSON 格式：
{
  "titles": [
    { "index": 1, "title": "<完整節標題，包含題型編號和名稱>" },
    { "index": 2, "title": "<完整節標題>" }
  ]
}
請忠實辨識所有可見的節標題，包含題型編號和完整名稱。只回傳 JSON，不要加任何其他文字。${existingHint}`,
            },
          ],
        },
      ],
      response_format: { type: "json_object" },
    });
    const text = (response?.choices?.[0]?.message?.content ?? "").trim();
    try {
      const parsed = JSON.parse(text);
      const titles: Array<{ index: number; title: string }> = (parsed.titles || []).map((t: { index: number; title: string }) => ({ ...t, title: toTraditional(t.title) }));
      return { titles, raw: text };
    } catch {
      return { titles: [], raw: text };
    }
  });

// 全書原文批次提取進度記錄（in-memory）
const batchExtractProgressMap = new Map<number, { status: 'running' | 'done' | 'error'; processed: number; total: number; error?: string }>();

/** 批次提取全書原文（背景執行，一次下載 PDF 提取所有頁） */
export const batchExtractRawText = adminProcedure
  .input(z.object({ bookId: z.number() }))
  .mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2
      .select({ extractedText: smartBooks.extractedText, totalPages: smartBooks.totalPages, pdfUrl: smartBooks.pdfUrl })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (!book.pdfUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "書本無 PDF URL" });

    const doneRows = await db2
      .select({ page: pageAiResponseCache.page })
      .from(pageAiResponseCache)
      .where(and(eq(pageAiResponseCache.bookId, input.bookId), eq(pageAiResponseCache.questionType, PAGE_RAW_TEXT_TYPE)));
    const doneSet = new Set(doneRows.map(r => r.page));
    const totalPages = book.totalPages || 0;
    const pendingPages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(p => !doneSet.has(p));
    if (pendingPages.length === 0) {
      batchExtractProgressMap.set(input.bookId, { status: 'done', processed: 0, total: totalPages });
      return { started: true, alreadyDone: true };
    }

    batchExtractProgressMap.set(input.bookId, { status: 'running', processed: 0, total: pendingPages.length });

    // 背景執行
    setImmediate(async () => {
      let tmpFile: string | null = null;
      try {
        console.log(`[batchExtract] bookId=${input.bookId} 開始下載 PDF: ${book.pdfUrl!.substring(0, 60)}...`);
        tmpFile = await downloadPdfToTemp(book.pdfUrl!);
        console.log(`[batchExtract] bookId=${input.bookId} PDF 下載完成: ${tmpFile}`);
        batchExtractProgressMap.set(input.bookId, { status: 'running', processed: -1, total: pendingPages.length }); // -1 表示解析中

        let pages: string[] = [];
        let usedFallback = false;
        try {
          const { stdout } = await execFileAsync(
            '/usr/bin/pdftotext',
            ['-layout', '-enc', 'UTF-8', tmpFile, '-'],
            { maxBuffer: 500 * 1024 * 1024 } // 增加到 500MB
          );
          pages = stdout.split('\f');
          console.log(`[batchExtract] bookId=${input.bookId} pdftotext 完成，共 ${pages.length} 頁，待處理 ${pendingPages.length} 頁`);
        } catch (pdftotextErr) {
          // pdftotext 失敗（可能是 maxBuffer 超出或 PDF 格式問題）
          // 降級策略：逐頁提取
          console.warn(`[batchExtract] bookId=${input.bookId} pdftotext 整體失敗，改用逐頁提取: ${(pdftotextErr as Error).message}`);
          usedFallback = true;
          // 逐頁提取模式：直接在此處理，不需要 pages 陣列
          const now2 = Date.now();
          let processed2 = 0;
          const PAGE_BATCH = 5; // 逐頁模式每次並行 5 頁
          for (let i = 0; i < pendingPages.length; i += PAGE_BATCH) {
            const batch = pendingPages.slice(i, i + PAGE_BATCH);
            const results = await Promise.allSettled(
              batch.map(async (pageNum) => {
                try {
                  const { stdout: pageStdout } = await execFileAsync(
                    '/usr/bin/pdftotext',
                    ['-f', String(pageNum), '-l', String(pageNum), '-layout', '-enc', 'UTF-8', tmpFile!, '-'],
                    { maxBuffer: 10 * 1024 * 1024 }
                  );
                  return { pageNum, text: pageStdout.trim() };
                } catch {
                  return { pageNum, text: '' };
                }
              })
            );
            const db3 = await getDb();
            if (!db3) break;
            const values = results
              .filter(r => r.status === 'fulfilled' && r.value.text)
              .map(r => {
                const { pageNum, text } = (r as PromiseFulfilledResult<{ pageNum: number; text: string }>).value;
                return { bookId: input.bookId, page: pageNum, questionType: PAGE_RAW_TEXT_TYPE, response: toTraditional(text), hitCount: 0, createdAt: now2, updatedAt: now2 };
              });
            if (values.length > 0) {
              await db3.insert(pageAiResponseCache).values(values)
                .onDuplicateKeyUpdate({ set: { response: sql`VALUES(response)`, updatedAt: now2 } });
              processed2 += values.length;
            } else {
              processed2 += batch.length; // 空白頁也算處理完
            }
            batchExtractProgressMap.set(input.bookId, { status: 'running', processed: processed2, total: pendingPages.length });
          }
          batchExtractProgressMap.set(input.bookId, { status: 'done', processed: processed2, total: pendingPages.length });
          console.log(`[batchExtract] bookId=${input.bookId} 逐頁降級提取完成，processed=${processed2}`);
        }

        if (!usedFallback) {
          // 正常批次模式：從 pages 陣列插入
          const now = Date.now();
          let processed = 0;
          const BATCH = 50;
          for (let i = 0; i < pendingPages.length; i += BATCH) {
            const batch = pendingPages.slice(i, i + BATCH);
            const db3 = await getDb();
            if (!db3) break;
            const values = batch
              .map(pageNum => {
                const pageText = (pages[pageNum - 1] || '').trim();
                if (!pageText) return null;
                return { bookId: input.bookId, page: pageNum, questionType: PAGE_RAW_TEXT_TYPE, response: toTraditional(pageText), hitCount: 0, createdAt: now, updatedAt: now };
              })
              .filter(Boolean) as any[];
            if (values.length > 0) {
              await db3.insert(pageAiResponseCache).values(values)
                .onDuplicateKeyUpdate({ set: { response: sql`VALUES(response)`, updatedAt: now } });
              processed += values.length;
            } else {
              processed += batch.length; // 空白頁也算處理完
            }
            batchExtractProgressMap.set(input.bookId, { status: 'running', processed, total: pendingPages.length });
          }
          batchExtractProgressMap.set(input.bookId, { status: 'done', processed, total: pendingPages.length });
        }
      } catch (e) {
        console.error(`[batchExtract] bookId=${input.bookId} 失敗:`, e);
        batchExtractProgressMap.set(input.bookId, { status: 'error', processed: 0, total: pendingPages.length, error: (e as Error).message });
      } finally {
        if (tmpFile) fs.unlink(tmpFile, () => {});
      }
    });

    return { started: true, alreadyDone: false };
  });

/** 查詢全書原文批次提取進度 */
export const getBatchExtractProgress = adminProcedure
  .input(z.object({ bookId: z.number() }))
  .query(({ input }) => {
    const progress = batchExtractProgressMap.get(input.bookId);
    if (!progress) return { status: 'idle' as const, processed: 0, total: 0 };
    return progress;
  });

/** 一鍵建庫 Router */
export const smartBookMarkdownRouter = router({
  getProgress: getMarkdownBuildProgress,
  buildPage: buildPageMarkdown,
  getPageMarkdown: getPageMarkdown,
  ocrImage: ocrImageText,
  ocrPageNumber: ocrPageNumber,
  ocrSectionTitles: ocrSectionTitles,
  getRawTextProgress: getRawTextProgress,
  buildPageRawText: buildPageRawText,
  batchExtractRawText: batchExtractRawText,
  getBatchExtractProgress: getBatchExtractProgress,
});
