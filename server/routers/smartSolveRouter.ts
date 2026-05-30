/**
 * 智能解題模組 Router
 * 功能：解題書上傳 → AI 場次偵測 → 題目拆解 → 學生作答 → AI 批改 → 錯題本
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  smartSolveBooks,
  smartSolveSessions,
  smartSolveQuestions,
  smartSolveRecords,
  smartBooks,
  smartSolveBookRelations,
} from "../../drizzle/schema";
import { eq, and, desc, asc, sql, inArray, count } from "drizzle-orm";
import { storagePut, storageGet } from "../storage";
import { invokeLLM } from "../_core/llm-providers";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { createRequire } from "module";
// lazy-loaded pdf-parse（在函數內用 require 載入，避免 ESM import() 觸發 debug 模式 ENOENT bug）
let _pdfParse: any = null;
async function getPdfParse() {
  if (_pdfParse) return _pdfParse;
  try {
    const req = createRequire(import.meta.url);
    _pdfParse = req('pdf-parse');
    return _pdfParse;
  } catch {
    return null;
  }
}

// ===== 輔助函數 =====

/** 解析 LLM JSON 回應 */
function parseLLMJson<T>(rawContent: unknown): T | null {
  try {
    const content = Array.isArray(rawContent)
      ? rawContent.filter((c: { type: string; text?: string }) => c.type === "text").map((c: { type: string; text?: string }) => c.text).join("")
      : (rawContent as string) || "{}";
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

/** 取得 PDF 頁數（使用 pdf-parse） */
async function getPdfPageCount(pdfPath: string): Promise<number> {
  try {
    const { PDFDocument } = await import("pdf-lib");
    const buf = fs.readFileSync(pdfPath);
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return 0;
  }
}

/** 提取 PDF 文字（逐頁） */
async function extractPdfText(pdfPath: string): Promise<{
  fullText: string;
  pageTexts: Array<{ page: number; text: string }>;
}> {
  const pageTexts: Array<{ page: number; text: string }> = [];
  let fullText = "";
  try {
    // 使用 lazy require 載入 pdf-parse（避免 ESM import() 觸發 debug 模式 ENOENT bug）
    const pdfParse = await getPdfParse();
    if (!pdfParse) throw new Error('pdf-parse 載入失敗');
    const buf = fs.readFileSync(pdfPath);
    let collectedPages: string[] = [];
    await pdfParse(buf, {
      pagerender: (pageData: any) => {
        return pageData.getTextContent().then((tc: any) => {
          let lastY: number | null = null;
          let text = "";
          for (const item of tc.items) {
            if (lastY !== null && Math.abs((item as any).transform[5] - lastY) > 5) {
              text += "\n";
            }
            text += (item as any).str;
            lastY = (item as any).transform[5];
          }
          collectedPages.push(text);
          return text;
        });
      },
    });
    for (let i = 0; i < collectedPages.length; i++) {
      const text = collectedPages[i].trim();
      pageTexts.push({ page: i + 1, text });
      fullText += text + "\n";
    }
  } catch (e) {
    console.error("[smartSolve] extractPdfText error:", e);
  }
  return { fullText, pageTexts };
}

/** 下載 PDF 到暫存路徑 */
async function downloadPdf(url: string, suffix: string): Promise<string> {
  const encodedUrl = url.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, "%20");
  const response = await fetch(encodedUrl);
  if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status}`);
  const buf = Buffer.from(await response.arrayBuffer());
  const tmpPath = path.join(os.tmpdir(), `smartsolve-${suffix}-${Date.now()}.pdf`);
  fs.writeFileSync(tmpPath, buf);
  return tmpPath;
}

// ===== 管理後台 Router =====
export const smartSolveAdminRouter = router({
  /** 取得所有解題書列表 */
  list: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const books = await db2
      .select({
        id: smartSolveBooks.id,
        bookId: smartSolveBooks.bookId,
        title: smartSolveBooks.title,
        year: smartSolveBooks.year,
        totalPages: smartSolveBooks.totalPages,
        processingStatus: smartSolveBooks.processingStatus,
        processingStep: smartSolveBooks.processingStep,
        isPublic: smartSolveBooks.isPublic,
        createdAt: smartSolveBooks.createdAt,
        updatedAt: smartSolveBooks.updatedAt,
      })
      .from(smartSolveBooks)
      .orderBy(desc(smartSolveBooks.createdAt));

    // 取得關聯教科書標題
    const bookIds = [...new Set(books.map(b => b.bookId))];
    let smartBookMap: Record<number, string> = {};
    if (bookIds.length > 0) {
      const smartBookRows = await db2
        .select({ id: smartBooks.id, title: smartBooks.title })
        .from(smartBooks)
        .where(inArray(smartBooks.id, bookIds));
      for (const row of smartBookRows) {
        smartBookMap[row.id] = row.title;
      }
    }

    // 取得每本解題書的場次數量
    const sessionCounts = await db2
      .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
      .from(smartSolveSessions)
      .groupBy(smartSolveSessions.solveBookId);
    const sessionCountMap: Record<number, number> = {};
    for (const row of sessionCounts) {
      sessionCountMap[row.solveBookId] = Number(row.cnt);
    }

    return books.map(b => ({
      ...b,
      smartBookTitle: smartBookMap[b.bookId] ?? "（未知教科書）",
      sessionCount: sessionCountMap[b.id] ?? 0,
    }));
  }),

  /** 取得單本解題書詳情（含場次） */
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.id));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 取得關聯教科書
      const [smartBook] = await db2
        .select({ id: smartBooks.id, title: smartBooks.title, pdfUrl: smartBooks.pdfUrl })
        .from(smartBooks)
        .where(eq(smartBooks.id, book.bookId));

      // 取得場次列表（含題目數量）
      const sessions = await db2
        .select()
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.id))
        .orderBy(asc(smartSolveSessions.sortOrder));

      const sessionIds = sessions.map(s => s.id);
      let questionCounts: Record<number, number> = {};
      if (sessionIds.length > 0) {
        const qcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.sessionId, sessionIds))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of qcRows) {
          questionCounts[row.sessionId] = Number(row.cnt);
        }
      }

      // 取得解題書 PDF URL（signed）
      let pdfUrl = book.pdfUrl;
      if (book.pdfKey) {
        try {
          const { url } = await storageGet(book.pdfKey);
          pdfUrl = url;
        } catch {}
      }

      return {
        book: { ...book, pdfUrl },
        smartBook: smartBook ?? null,
        sessions: sessions.map(s => ({ ...s, questionCount: questionCounts[s.id] ?? 0 })),
      };
    }),

  /** 上傳解題書 PDF */
  upload: adminProcedure
    .input(z.object({
      bookId: z.number(),          // 關聯的教科書 ID
      title: z.string().min(1),
      year: z.number().optional(),
      pdfBase64: z.string(),
      fileName: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 確認教科書存在
      const [smartBook] = await db2.select({ id: smartBooks.id }).from(smartBooks).where(eq(smartBooks.id, input.bookId));
      if (!smartBook) throw new TRPCError({ code: "NOT_FOUND", message: "關聯教科書不存在" });

      // 上傳 PDF 到 S3
      const pdfBuffer = Buffer.from(input.pdfBase64, "base64");
      const pdfKey = `smart-solve-books/${Date.now()}-${input.fileName}`;
      const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, "application/pdf");

      // 儲存暫存 PDF
      const tmpPath = path.join(os.tmpdir(), `smartsolve-upload-${Date.now()}.pdf`);
      fs.writeFileSync(tmpPath, pdfBuffer);

      // 取得頁數
      const totalPages = await getPdfPageCount(tmpPath);

      // 建立解題書記錄
      const [result] = await db2.insert(smartSolveBooks).values({
        bookId: input.bookId,
        title: input.title,
        year: input.year,
        pdfUrl,
        pdfKey,
        totalPages,
        processingStatus: "pending",
        processingStep: "等待 AI 場次偵測...",
        createdBy: ctx.user.id,
      });
      const solveBookId = (result as any).insertId;

      // 清除暫存
      try { fs.unlinkSync(tmpPath); } catch {}

      return { success: true, solveBookId };
    }),

  /** AI 自動偵測場次（考試年份/場次分割） */
  detectSessions: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      // 拆解特性設定（偵測完成後套用到所有場次）
      questionTypeHint: z.enum(['multiple_choice_only', 'essay_only', 'mixed', 'auto']).optional().default('auto'),
      hasAnswer: z.boolean().optional().default(true),
      hasExplanation: z.boolean().optional().default(true),
      sourceCategory: z.enum(['university_exam', 'national_exam', 'mixed', 'unknown']).optional().default('unknown'),
      decomposeNotes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 更新狀態
      await db2.update(smartSolveBooks).set({
        processingStatus: "detecting",
        processingStep: "正在下載 PDF...",
      }).where(eq(smartSolveBooks.id, input.solveBookId));

      // 背景逐頁拆解（每 3 頁一組送 AI，結果即時存入 DB）
      setImmediate(async () => {
        let tmpPath: string | null = null;
        try {
          // 先清除舊題目
          await db2.delete(smartSolveQuestions).where(eq(smartSolveQuestions.sessionId, input.sessionId));

          tmpPath = await downloadPdf(book.pdfUrl, `extract-${input.sessionId}`);
          const { pageTexts } = await extractPdfText(tmpPath);

          // 取場次頁面，分組（每 3 頁一組）
          const sessionPages = pageTexts.filter(p => p.page >= (session.startPage ?? 1) && p.page <= (session.endPage ?? 9999));
          const PAGES_PER_CHUNK = 3;
          const chunks: Array<typeof sessionPages> = [];
          for (let i = 0; i < sessionPages.length; i += PAGES_PER_CHUNK) {
            chunks.push(sessionPages.slice(i, i + PAGES_PER_CHUNK));
          }

          // 拆解特性提示
          const typeHint = session.questionTypeHint ?? 'auto';
          const sourceHint = session.sourceCategory ?? 'unknown';
          const hasAnswerHint = session.hasAnswer ? '有答案' : '無答案';
          const hasExplHint = session.hasExplanation ? '有解析' : '無解析';
          const extraNotes = session.decomposeNotes ? `\n額外提示：${session.decomposeNotes}` : '';
          const typeHintText = typeHint === 'multiple_choice_only' ? '全部為選擇題' :
            typeHint === 'essay_only' ? '全部為申論題' :
            typeHint === 'mixed' ? '選擇題和申論題混合' : '自動判斷題型';
          const sourceHintText = sourceHint === 'university_exam' ? '大學考試（研所等）' :
            sourceHint === 'national_exam' ? '國考（初等/高考等）' :
            sourceHint === 'mixed' ? '混合來源' : '來源不明';
          const explLabel = session.decomposeNotes?.includes('計算過程') ? '計算過程' : '解析';

          const systemPrompt = `你是一個考試題目拆解專家。請從考試解題書的文字中逐題提取題目。
本場次特性：題型=${typeHintText}、來源=${sourceHintText}、${hasAnswerHint}、${hasExplHint}${extraNotes}
規則：
1. 逐題識別，不要將多題合併為一題
2. 選擇題識別標準：有 A/B/C/D 選項
3. 提取題號、題目內容、選項、正確答案、解析
4. 解析標籤可能是「${explLabel}」「解析」「詳解」等
5. 若本段沒有題目，回傳空陣列
6. 只回傳 JSON，不要其他文字`;

          let globalSortOrder = 0;
          let totalExtracted = 0;

          for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
            const chunk = chunks[chunkIdx];
            const chunkText = chunk.map(p => `[第${p.page}頁]\n${p.text}`).join("\n\n");
            if (!chunkText.trim()) continue;

            try {
              const response = await invokeLLM({
                messages: [
                  { role: "system", content: systemPrompt },
                  {
                    role: "user",
                    content: `場次：${session.title}\n頁碼範圍：${chunk[0].page}-${chunk[chunk.length-1].page}\n\n文字內容：\n${chunkText}`,
                  },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name: "questions",
                    strict: true,
                    schema: {
                      type: "object",
                      properties: {
                        questions: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              questionNumber: { type: "integer" },
                              questionType: { type: "string" },
                              questionText: { type: "string" },
                              optionA: { type: "string" },
                              optionB: { type: "string" },
                              optionC: { type: "string" },
                              optionD: { type: "string" },
                              correctAnswer: { type: "string" },
                              explanation: { type: "string" },
                              modelAnswer: { type: "string" },
                              pdfPage: { type: "integer" },
                            },
                            required: ["questionNumber", "questionType", "questionText", "optionA", "optionB", "optionC", "optionD", "correctAnswer", "explanation", "modelAnswer", "pdfPage"],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ["questions"],
                      additionalProperties: false,
                    },
                  },
                },
              });

              const rawContent = response?.choices?.[0]?.message?.content;
              const parsed = parseLLMJson<{ questions: any[] }>(rawContent);
              const chunkQuestions = parsed?.questions ?? [];

              // 逐題即時存入 DB
              if (chunkQuestions.length > 0) {
                await db2.insert(smartSolveQuestions).values(
                  chunkQuestions.map((q) => ({
                    sessionId: input.sessionId,
                    bookId: session.bookId,
                    questionNumber: q.questionNumber ?? (globalSortOrder + 1),
                    questionType: (q.questionType === "essay" ? "essay" : "multiple_choice") as "multiple_choice" | "essay",
                    questionText: q.questionText ?? "",
                    optionA: q.optionA || null,
                    optionB: q.optionB || null,
                    optionC: q.optionC || null,
                    optionD: q.optionD || null,
                    correctAnswer: q.correctAnswer || null,
                    explanation: q.explanation || null,
                    modelAnswer: q.modelAnswer || null,
                    pdfPage: q.pdfPage || chunk[0].page,
                    sortOrder: globalSortOrder++,
                  }))
                );
                totalExtracted += chunkQuestions.length;
              }
              console.log(`[smartSolve] chunk ${chunkIdx+1}/${chunks.length} (頁${chunk[0].page}-${chunk[chunk.length-1].page}): ${chunkQuestions.length} 題`);
            } catch (chunkErr: any) {
              console.error(`[smartSolve] chunk ${chunkIdx+1} error:`, chunkErr?.message);
              // 單段失敗不中斷整體流程
            }
          }

          console.log(`[smartSolve] extractQuestions done: session ${input.sessionId}, 共 ${totalExtracted} 題`);
        } catch (e: any) {
          console.error("[smartSolve] extractQuestions error:", e);
        } finally {
          if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
        }
      });

      return { success: true, message: "AI 逐頁拆解已開始，請稍候..." };
    }),

  /** 取得場次題目列表 */
  getSessionQuestions: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId))
        .orderBy(asc(smartSolveQuestions.sortOrder));
      return questions;
    }),

  /** 更新題目 */
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      questionType: z.enum(["multiple_choice", "essay"]).optional(),
      questionText: z.string().optional(),
      optionA: z.string().nullable().optional(),
      optionB: z.string().nullable().optional(),
      optionC: z.string().nullable().optional(),
      optionD: z.string().nullable().optional(),
      correctAnswer: z.string().nullable().optional(),
      explanation: z.string().nullable().optional(),
      modelAnswer: z.string().nullable().optional(),
      pdfPage: z.number().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...fields } = input;
      const updateData: Record<string, any> = {};
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined) updateData[k] = v;
      }
      await db2.update(smartSolveQuestions).set(updateData).where(eq(smartSolveQuestions.id, id));
      return { success: true };
    }),

  /** 刪除題目 */
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.id));
      return { success: true };
    }),

  /** 新增題目 */
  addQuestion: adminProcedure
    .input(z.object({
      sessionId: z.number(),
      questionType: z.enum(["multiple_choice", "essay"]),
      questionText: z.string().min(1),
      optionA: z.string().nullable().optional(),
      optionB: z.string().nullable().optional(),
      optionC: z.string().nullable().optional(),
      optionD: z.string().nullable().optional(),
      correctAnswer: z.string().nullable().optional(),
      explanation: z.string().nullable().optional(),
      modelAnswer: z.string().nullable().optional(),
      pdfPage: z.number().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [session] = await db2.select({ bookId: smartSolveSessions.bookId }).from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
      if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "場次不存在" });

      const [maxOrder] = await db2
        .select({ maxOrder: sql<number>`MAX(sort_order)` })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      const [maxNum] = await db2
        .select({ maxNum: sql<number>`MAX(question_number)` })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      const [result] = await db2.insert(smartSolveQuestions).values({
        sessionId: input.sessionId,
        bookId: session.bookId,
        questionNumber: (maxNum?.maxNum ?? 0) + 1,
        questionType: input.questionType,
        questionText: input.questionText,
        optionA: input.optionA ?? null,
        optionB: input.optionB ?? null,
        optionC: input.optionC ?? null,
        optionD: input.optionD ?? null,
        correctAnswer: input.correctAnswer ?? null,
        explanation: input.explanation ?? null,
        modelAnswer: input.modelAnswer ?? null,
        pdfPage: input.pdfPage ?? null,
        sortOrder: (maxOrder?.maxOrder ?? 0) + 1,
      });
      return { success: true, questionId: (result as any).insertId };
    }),

  /** 更新解題書設定 */
  updateBook: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().optional(),
      year: z.number().nullable().optional(),
      isPublic: z.boolean().optional(),
      bookId: z.number().optional(),  // 更改關聯教科書
      coverUrl: z.string().nullable().optional(),  // 封面圖 URL
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...fields } = input;
      const updateData: Record<string, any> = {};
      if (fields.title !== undefined) updateData.title = fields.title;
      if (fields.year !== undefined) updateData.year = fields.year;
      if (fields.isPublic !== undefined) updateData.isPublic = fields.isPublic ? 1 : 0;
      if (fields.bookId !== undefined) updateData.bookId = fields.bookId;
      if (fields.coverUrl !== undefined) updateData.coverUrl = fields.coverUrl;
      await db2.update(smartSolveBooks).set(updateData).where(eq(smartSolveBooks.id, id));
      return { success: true };
    }),

  /** 刪除解題書（含場次、題目） */
  deleteBook: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得所有場次 ID
      const sessions = await db2
        .select({ id: smartSolveSessions.id })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.id));
      const sessionIds = sessions.map(s => s.id);
      if (sessionIds.length > 0) {
        await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.sessionId, sessionIds));
        await db2.delete(smartSolveSessions).where(eq(smartSolveSessions.solveBookId, input.id));
      }
      await db2.delete(smartSolveBooks).where(eq(smartSolveBooks.id, input.id));
      return { success: true };
    }),

  /** 取得可關聯的教科書列表 */
  listSmartBooks: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const books = await db2
      .select({ id: smartBooks.id, title: smartBooks.title, author: smartBooks.author, processingStatus: smartBooks.processingStatus })
      .from(smartBooks)
      .where(eq(smartBooks.processingStatus, "ready"))
      .orderBy(asc(smartBooks.title));
    return books;
  }),

  /** 取得解題書的多對多教科書關聯 */
  getBookRelations: adminProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const rows = await db2
        .select({ smartBookId: smartSolveBookRelations.smartBookId })
        .from(smartSolveBookRelations)
        .where(eq(smartSolveBookRelations.solveBookId, input.solveBookId));
      return rows.map(r => r.smartBookId);
    }),

  /** 新增解題書關聯教科書 */
  addBookRelation: adminProcedure
    .input(z.object({ solveBookId: z.number(), smartBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 避免重複
      const [existing] = await db2
        .select({ id: smartSolveBookRelations.id })
        .from(smartSolveBookRelations)
        .where(and(
          eq(smartSolveBookRelations.solveBookId, input.solveBookId),
          eq(smartSolveBookRelations.smartBookId, input.smartBookId)
        ));
      if (existing) return { success: true };
      await db2.insert(smartSolveBookRelations).values({
        solveBookId: input.solveBookId,
        smartBookId: input.smartBookId,
        createdAt: Date.now(),
      });
      return { success: true };
    }),

  /** 刪除解題書關聯教科書 */
  removeBookRelation: adminProcedure
    .input(z.object({ solveBookId: z.number(), smartBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveBookRelations).where(and(
        eq(smartSolveBookRelations.solveBookId, input.solveBookId),
        eq(smartSolveBookRelations.smartBookId, input.smartBookId)
      ));
      return { success: true };
    }),

  /** 取得解題書處理狀態（輪詢用） */
  getStatus: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2
        .select({ processingStatus: smartSolveBooks.processingStatus, processingStep: smartSolveBooks.processingStep })
        .from(smartSolveBooks)
        .where(eq(smartSolveBooks.id, input.id));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });
      return book;
    }),

  /** 預覽 PDF 目錄文字（除錯用） */
  getTocPreview: adminProcedure
    .input(z.object({ solveBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      let tmpPath: string | null = null;
      try {
        tmpPath = await downloadPdf(book.pdfUrl, `preview-${input.solveBookId}`);
        const { pageTexts } = await extractPdfText(tmpPath);
        const totalPages = pageTexts.length;
        // 取前 8 頁文字（目錄通常在前幾頁）
        const tocPages = pageTexts.slice(0, 8).map((p, i) => `===== 第${p.page}頁 =====\n${p.text}`).join("\n\n");
        
        // 同時執行 Regex 測試（與 detectSessions 保持一致）
        const tocText = pageTexts.slice(0, 8).map(p => p.text).join("\n");
        const tocLineRegex = /(\d{2,3}年[^\n]+?)\s+(\d{1,4})\s*(?:\n|$)/g;
        const regexMatches: Array<{ title: string; startPage: number }> = [];
        let m: RegExpExecArray | null;
        while ((m = tocLineRegex.exec(tocText)) !== null) {
          const rawTitle = m[1].trim().replace(/[\s\.]{3,}$/, "").trim();
          const page = parseInt(m[2], 10);
          if (rawTitle.includes("年") && page > 0) {
            regexMatches.push({ title: rawTitle, startPage: page });
          }
        }
        
        return {
          totalPages,
          tocText: tocPages.slice(0, 5000), // 取前 5000 字顯示
          regexMatchCount: regexMatches.length,
          regexMatches: regexMatches.slice(0, 30),
        };
      } finally {
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
      }
    }),

  /**
   * AI 視覺辨識：指定頁碼範圍 → PDF 轉圖片 → LLM Vision 辨識題目
   * 回傳辨識結果供老師確認，確認後再存入 question_bank
   */
  visionRecognize: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionId: z.number().optional(),  // 對應的場次 ID（存入用）
      startPage: z.number().min(1),
      endPage: z.number().min(1),
      questionType: z.enum(["multiple_choice", "essay", "auto"]).default("auto"),
      cropImageBase64: z.string().optional(), // 截圖圖片 base64（若有則直接用截圖辨識）
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      const maxPages = Math.min(input.endPage, input.startPage + 9); // 最多 10 頁
      const actualEndPage = maxPages;

      let tmpPath: string | null = null;
      const tmpImgDir = path.join(os.tmpdir(), `vision-${Date.now()}`);
      fs.mkdirSync(tmpImgDir, { recursive: true });
      const imgPaths: string[] = [];

      try {
        let imageContents: Array<{ type: "image_url"; image_url: { url: string } }>;

        // 若有截圖圖片，直接使用截圖辨識（跳過 PDF 轉圖片步驟）
        if (input.cropImageBase64) {
          imageContents = [{
            type: "image_url" as const,
            image_url: { url: `data:image/png;base64,${input.cropImageBase64}` },
          }];
        } else {
          // 1. 下載 PDF
          tmpPath = await downloadPdf(book.pdfUrl, `vision-${input.solveBookId}`);

          // 2. 用 pdftoppm 把指定頁碼範圍轉為圖片（PNG，150 DPI）
          const { execSync } = await import("child_process");
          const imgPrefix = path.join(tmpImgDir, "page");
          execSync(
            `pdftoppm -r 150 -f ${input.startPage} -l ${actualEndPage} -png "${tmpPath}" "${imgPrefix}"`,
            { timeout: 60000 }
          );

          // 3. 收集生成的圖片檔案
          const files = fs.readdirSync(tmpImgDir)
            .filter(f => f.endsWith(".png"))
            .sort()
            .map(f => path.join(tmpImgDir, f));
          imgPaths.push(...files);

          if (imgPaths.length === 0) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PDF 轉圖片失敗，請確認 PDF 檔案正常" });
          }

          // 4. 將圖片轉為 base64 data URL
          imageContents = imgPaths.map(imgPath => {
            const buf = fs.readFileSync(imgPath);
            const b64 = buf.toString("base64");
            return {
              type: "image_url" as const,
              image_url: { url: `data:image/png;base64,${b64}` },
            };
          });
        }

        // 5. 查詢場次特性（若有 sessionId）
        let sessionHints = {
          questionTypeHint: input.questionType === 'multiple_choice' ? 'multiple_choice_only'
            : input.questionType === 'essay' ? 'essay_only' : 'auto',
          hasAnswer: true,
          hasExplanation: true,
          sourceCategory: 'unknown' as string,
          decomposeNotes: '' as string | null,
        };
        if (input.sessionId) {
          const [sess] = await db2.select({
            questionTypeHint: smartSolveSessions.questionTypeHint,
            hasAnswer: smartSolveSessions.hasAnswer,
            hasExplanation: smartSolveSessions.hasExplanation,
            sourceCategory: smartSolveSessions.sourceCategory,
            decomposeNotes: smartSolveSessions.decomposeNotes,
          }).from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
          if (sess) {
            sessionHints = {
              questionTypeHint: sess.questionTypeHint ?? 'auto',
              hasAnswer: (sess.hasAnswer ?? 1) === 1,
              hasExplanation: (sess.hasExplanation ?? 1) === 1,
              sourceCategory: sess.sourceCategory ?? 'unknown',
              decomposeNotes: sess.decomposeNotes ?? '',
            };
          }
        }

        // 6. 組合 LLM Vision 請求
        const typeHintMap: Record<string, string> = {
          multiple_choice_only: '請辨識選擇題（有 A/B/C/D 選項），忽略申論題',
          essay_only: '請辨識申論題/簡答題，忽略選擇題',
          mixed: '請辨識選擇題和申論題',
          auto: '請辨識選擇題和申論題（自動判斷）',
        };
        const typeHint = typeHintMap[sessionHints.questionTypeHint] ?? typeHintMap.auto;
        const sourceCategoryHint = sessionHints.sourceCategory === 'university_exam' ? '題目來源為大學考試（如研究所入學考試）。' :
          sessionHints.sourceCategory === 'national_exam' ? '題目來源為國考考試（如初等、對等、高考、專技等）。' :
          sessionHints.sourceCategory === 'mixed' ? '題目來源混合（包含大學考試和國考）。' : '';
        const answerHint = sessionHints.hasAnswer ? '圖片中有答案，請提取。' : '圖片中可能沒有答案，若沒有答案請留空。';
        const explanationHint = sessionHints.hasExplanation ? '圖片中有解析，請提取到 explanation 欄位。' : '圖片中可能沒有解析，若沒有請留空。';
        const extraNotes = sessionHints.decomposeNotes ? `額外說明：${sessionHints.decomposeNotes}` : '';

        const pageDesc = input.cropImageBase64
          ? `截圖圖片（來自第 ${input.startPage} 頁）`
          : `第 ${input.startPage} 頁到第 ${actualEndPage} 頁`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個考試題目辨識專家。請從以下考試試卷圖片中提取所有題目。
${typeHint}。${sourceCategoryHint}
${answerHint}${explanationHint}${extraNotes}
規則：
1. 提取題號、題目內容、選項（選擇題）、正確答案、解析
2. 選擇題：提取 A/B/C/D 選項內容，正確答案為 A/B/C/D 其中一個
3. 申論題：提取題目內容，若有參考答案也一並提取
4. 若圖片中有解析或詳解，一並提取到 explanation 欄位
5. pdfPage 為該題目出現的頁碼（從第 ${input.startPage} 頁開始）
6. 只回傳 JSON，不要其他文字`,
            },
            {
              role: "user",
              content: [
                {
                  type: "text" as const,
                  text: `以下是${pageDesc}的考試試卷圖片，請提取所有題目：`,
                },
                ...imageContents,
              ],
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "vision_questions",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        questionNumber: { type: "integer" },
                        questionType: { type: "string", description: "multiple_choice 或 essay" },
                        questionText: { type: "string" },
                        optionA: { type: "string" },
                        optionB: { type: "string" },
                        optionC: { type: "string" },
                        optionD: { type: "string" },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                        modelAnswer: { type: "string" },
                        pdfPage: { type: "integer" },
                      },
                      required: ["questionNumber", "questionType", "questionText", "optionA", "optionB", "optionC", "optionD", "correctAnswer", "explanation", "modelAnswer", "pdfPage"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });

        const rawContent = response?.choices?.[0]?.message?.content;
        const parsed = parseLLMJson<{ questions: any[] }>(rawContent);
        const questions = parsed?.questions ?? [];

        return {
          success: true,
          questions,
          pageRange: { start: input.startPage, end: actualEndPage },
          imageCount: imgPaths.length,
        };
      } finally {
        // 清除暫存檔案
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
        for (const p of imgPaths) { try { fs.unlinkSync(p); } catch {} }
        try { fs.rmdirSync(tmpImgDir); } catch {}
      }
    }),

  /** 批次重新分類：將沒有選項的題目自動改為申論題 */
  batchReclassify: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得該書所有場次的 ID
      const sessions = await db2
        .select({ id: smartSolveSessions.id })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.bookId, input.bookId));
      if (sessions.length === 0) return { updated: 0, total: 0 };
      const sessionIds = sessions.map(s => s.id);
      // 找出所有場次中沒有選項的題目（optionA 為 null 或空字串）
      const questions = await db2
        .select({ id: smartSolveQuestions.id, questionType: smartSolveQuestions.questionType, optionA: smartSolveQuestions.optionA })
        .from(smartSolveQuestions)
        .where(inArray(smartSolveQuestions.sessionId, sessionIds));
      const toReclassify = questions.filter(q =>
        q.questionType === "multiple_choice" && (!q.optionA || q.optionA.trim() === "")
      );
      if (toReclassify.length === 0) return { updated: 0, total: questions.length };
      const ids = toReclassify.map(q => q.id);
      await db2.update(smartSolveQuestions)
        .set({ questionType: "essay" })
        .where(inArray(smartSolveQuestions.id, ids));
      return { updated: ids.length, total: questions.length };
    }),

});

// ===== 學生端 Router =====
export const smartSolveStudentRouter = router({
  /** 依教科書 ID 取得關聯的解題書列表（同時支援舊單一關聯和新多對多關聯表） */
  getBySmartBookId: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const isAdmin = ctx.user.role === "admin";
      // 方式1：舊的 bookId 直接關聯
      const booksViaBookId = await db2
        .select()
        .from(smartSolveBooks)
        .where(isAdmin
          ? eq(smartSolveBooks.bookId, input.smartBookId)
          : and(eq(smartSolveBooks.bookId, input.smartBookId), eq(smartSolveBooks.isPublic, 1)))
        .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));
      // 方式2：新的多對多關聯表
      const relRows = await db2
        .select({ solveBookId: smartSolveBookRelations.solveBookId })
        .from(smartSolveBookRelations)
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      const relSolveBookIds = relRows.map(r => r.solveBookId);
      let booksViaRelation: typeof booksViaBookId = [];
      if (relSolveBookIds.length > 0) {
        booksViaRelation = await db2
          .select()
          .from(smartSolveBooks)
          .where(isAdmin
            ? inArray(smartSolveBooks.id, relSolveBookIds)
            : and(inArray(smartSolveBooks.id, relSolveBookIds), eq(smartSolveBooks.isPublic, 1)))
          .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));
      }
      // 合併去重
      const seenIds = new Set<number>();
      const books: typeof booksViaBookId = [];
      for (const b of [...booksViaBookId, ...booksViaRelation]) {
        if (!seenIds.has(b.id)) { seenIds.add(b.id); books.push(b); }
      }
      books.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title));
      // 取得場次數量
      const bookIds = books.map(b => b.id);
      let sessionCountMap: Record<number, number> = {};
      if (bookIds.length > 0) {
        const sessionCounts = await db2
          .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
          .from(smartSolveSessions)
          .where(inArray(smartSolveSessions.solveBookId, bookIds))
          .groupBy(smartSolveSessions.solveBookId);
        for (const row of sessionCounts) {
          sessionCountMap[row.solveBookId] = Number(row.cnt);
        }
      }
      return books.map(b => ({
        id: b.id,
        bookId: b.bookId,
        title: b.title,
        year: b.year,
        processingStatus: b.processingStatus,
        sessionCount: sessionCountMap[b.id] ?? 0,
        coverUrl: b.coverUrl ?? null,
      }));
    }),
  /** 取得公開解題書列表（按教科書分組） */
  list: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const isAdmin = ctx.user.role === "admin";
    const books = await db2
      .select()
      .from(smartSolveBooks)
      .where(isAdmin ? undefined : eq(smartSolveBooks.isPublic, 1))
      .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));

    // 取得關聯教科書標題
    const bookIds = [...new Set(books.map(b => b.bookId))];
    let smartBookMap: Record<number, string> = {};
    if (bookIds.length > 0) {
      const smartBookRows = await db2
        .select({ id: smartBooks.id, title: smartBooks.title, coverImageUrl: smartBooks.coverImageUrl })
        .from(smartBooks)
        .where(inArray(smartBooks.id, bookIds));
      for (const row of smartBookRows) {
        smartBookMap[row.id] = row.title;
      }
    }

    // 取得場次數量
    const sessionCounts = await db2
      .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
      .from(smartSolveSessions)
      .groupBy(smartSolveSessions.solveBookId);
    const sessionCountMap: Record<number, number> = {};
    for (const row of sessionCounts) {
      sessionCountMap[row.solveBookId] = Number(row.cnt);
    }

    return books.map(b => ({
      id: b.id,
      bookId: b.bookId,
      title: b.title,
      year: b.year,
      totalPages: b.totalPages,
      processingStatus: b.processingStatus,
      smartBookTitle: smartBookMap[b.bookId] ?? "（未知教科書）",
      sessionCount: sessionCountMap[b.id] ?? 0,
    }));
  }),

  /** 取得解題書詳情（含場次） */
  getDetail: protectedProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const isAdmin = ctx.user.role === "admin";
      const [book] = await db2
        .select()
        .from(smartSolveBooks)
        .where(isAdmin
          ? eq(smartSolveBooks.id, input.solveBookId)
          : and(eq(smartSolveBooks.id, input.solveBookId), eq(smartSolveBooks.isPublic, 1)));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 取得 PDF URL（signed）
      let pdfUrl = book.pdfUrl;
      if (book.pdfKey) {
        try {
          const { url } = await storageGet(book.pdfKey);
          pdfUrl = url;
        } catch {}
      }

      const sessions = await db2
        .select()
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.solveBookId))
        .orderBy(asc(smartSolveSessions.sortOrder));

      // 取得每個場次的題目數量
      const sessionIds = sessions.map(s => s.id);
      let questionCounts: Record<number, number> = {};
      let mcCounts: Record<number, number> = {};
      let essayCounts: Record<number, number> = {};
      if (sessionIds.length > 0) {
        const qcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.sessionId, sessionIds))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of qcRows) {
          questionCounts[row.sessionId] = Number(row.cnt);
        }
        // 選擇題數量
        const mcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(and(inArray(smartSolveQuestions.sessionId, sessionIds), eq(smartSolveQuestions.questionType, "multiple_choice")))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of mcRows) {
          mcCounts[row.sessionId] = Number(row.cnt);
        }
        // 申論題數量
        const essayRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(and(inArray(smartSolveQuestions.sessionId, sessionIds), eq(smartSolveQuestions.questionType, "essay")))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of essayRows) {
          essayCounts[row.sessionId] = Number(row.cnt);
        }
      }

      // 取得學生的作答記錄統計（每個場次）
      let recordStats: Record<number, { total: number; correct: number }> = {};
      if (sessionIds.length > 0) {
        const records = await db2
          .select({ sessionId: smartSolveRecords.sessionId, isCorrect: smartSolveRecords.isCorrect })
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.sessionId, sessionIds),
          ));
        for (const r of records) {
          if (!recordStats[r.sessionId]) recordStats[r.sessionId] = { total: 0, correct: 0 };
          recordStats[r.sessionId].total++;
          if (r.isCorrect === 1) recordStats[r.sessionId].correct++;
        }
      }

      return {
        book: { ...book, pdfUrl },
        sessions: sessions.map(s => ({
          ...s,
          questionCount: questionCounts[s.id] ?? 0,
          mcCount: mcCounts[s.id] ?? 0,
          essayCount: essayCounts[s.id] ?? 0,
          myStats: recordStats[s.id] ?? { total: 0, correct: 0 },
        })),
      };
    }),

  /** 取得場次題目（學生作答用） */
  getSessionQuestions: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId))
        .orderBy(asc(smartSolveQuestions.sortOrder));

      // 取得學生的作答記錄
      const questionIds = questions.map(q => q.id);
      let recordMap: Record<number, { userAnswer: string | null; isCorrect: number | null; aiGrading: string | null; aiScore: number | null; isLearned: number }> = {};
      if (questionIds.length > 0) {
        const records = await db2
          .select()
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.questionId, questionIds),
          ))
          .orderBy(desc(smartSolveRecords.createdAt));
        // 取每題最新一筆
        for (const r of records) {
          if (!recordMap[r.questionId]) {
            recordMap[r.questionId] = {
              userAnswer: r.userAnswer,
              isCorrect: r.isCorrect,
              aiGrading: r.aiGrading,
              aiScore: r.aiScore,
              isLearned: r.isLearned,
            };
          }
        }
      }

      return questions.map(q => ({
        ...q,
        myRecord: recordMap[q.id] ?? null,
      }));
    }),

  /** 取得多個場次的題目（計時練習用） */
  getMultiSessionQuestions: protectedProcedure
    .input(z.object({ sessionIds: z.array(z.number()) }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      if (input.sessionIds.length === 0) return [];
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(inArray(smartSolveQuestions.sessionId, input.sessionIds))
        .orderBy(asc(smartSolveQuestions.sessionId), asc(smartSolveQuestions.sortOrder));

      const questionIds = questions.map(q => q.id);
      let recordMap: Record<number, { userAnswer: string | null; isCorrect: number | null; aiGrading: string | null; aiScore: number | null; isLearned: number }> = {};
      if (questionIds.length > 0) {
        const records = await db2
          .select()
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.questionId, questionIds),
          ))
          .orderBy(desc(smartSolveRecords.createdAt));
        for (const r of records) {
          if (!recordMap[r.questionId]) {
            recordMap[r.questionId] = {
              userAnswer: r.userAnswer,
              isCorrect: r.isCorrect,
              aiGrading: r.aiGrading,
              aiScore: r.aiScore,
              isLearned: r.isLearned,
            };
          }
        }
      }
      return questions.map(q => ({ ...q, myRecord: recordMap[q.id] ?? null }));
    }),

  /** 提交作答（選擇題自動批改，簡答題 AI 批改） */
  submitAnswer: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      userAnswer: z.string(),
      helperImageDataUrl: z.string().optional(), // 輔助圖 base64，後端上傳 S3
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [question] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId));
      if (!question) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      // 取得解題書 ID（經由 session 查詢）
      const [session] = await db2.select({ solveBookId: smartSolveSessions.solveBookId }).from(smartSolveSessions).where(eq(smartSolveSessions.id, question.sessionId));
      const solveBookId = session?.solveBookId ?? question.bookId;

      let isCorrect: number | null = null;
      let aiGrading: string | null = null;
      let aiScore: number | null = null;

      if (question.questionType === "multiple_choice") {
        // 選擇題：自動批改
        isCorrect = input.userAnswer.toUpperCase() === (question.correctAnswer ?? "").toUpperCase() ? 1 : 0;
      } else {
        // 簡答題：AI 批改
        const isImageAnswer = input.userAnswer.startsWith("data:image/");
        // 輔助圖現在由 helperImageDataUrl 單獨傳入，不再從 userAnswer 解析 [IMAGE:...]
        const hasHelperImage = !!input.helperImageDataUrl;
        try {
          // 圖片作答（手寫/拍照）：用視覺模型批改
          let userContent: string | Array<{ type: string; text?: string; image_url?: { url: string; detail: string } }>;
          if (isImageAnswer) {
            userContent = [
              { type: "text" as const, text: `題目：${question.questionText}\n標準答案：${question.modelAnswer ?? "（無標準答案）"}\n請批改學生的手寫作答（圖片）：` },
              { type: "image_url" as const, image_url: { url: input.userAnswer, detail: "high" as const } },
            ];
          } else if (hasHelperImage) {
            // 文字答案 + 輔助圖（學生的手寫草稿）
            userContent = [
              { type: "text" as const, text: `題目：${question.questionText}\n標準答案：${question.modelAnswer ?? "（無標準答案）"}\n學生文字作答：${input.userAnswer || "（無文字）"}\n請一併參考下方學生的輔助手寫圖來批改：` },
              { type: "image_url" as const, image_url: { url: input.helperImageDataUrl!, detail: "high" as const } },
            ];
          } else {
            userContent = `題目：${question.questionText}\n\n標準答案：${question.modelAnswer ?? "（無標準答案）"}\n\n學生答案：${input.userAnswer}`;
          }

          const response = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一個公務員考試閱卷老師。請批改學生的申論題答案。
評分標準：
1. 給予 0-100 分的分數
2. 指出答案的優點和缺點
3. 說明與標準答案的差異
4. 只回傳 JSON，不要其他文字`,
              },
              {
                role: "user",
                content: userContent,
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "grading",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    score: { type: "integer" },
                    feedback: { type: "string" },
                    strengths: { type: "string" },
                    weaknesses: { type: "string" },
                  },
                  required: ["score", "feedback", "strengths", "weaknesses"],
                  additionalProperties: false,
                },
              },
            },
          });
          const rawContent = response?.choices?.[0]?.message?.content;
          const parsed = parseLLMJson<{ score: number; feedback: string; strengths: string; weaknesses: string }>(rawContent);
          if (parsed) {
            aiScore = parsed.score;
            aiGrading = `**評分：${parsed.score}/100**\n\n${parsed.feedback}\n\n**優點：** ${parsed.strengths}\n\n**待改進：** ${parsed.weaknesses}`;
          }
        } catch (e) {
          console.error("[smartSolve] AI grading error:", e);
        }
      }

      // 上傳輔助圖到 S3
      let helperImageUrl: string | null = null;
      if (input.helperImageDataUrl) {
        try {
          const base64Data = input.helperImageDataUrl.replace(/^data:image\/\w+;base64,/, '');
          const buffer = Buffer.from(base64Data, 'base64');
          const ext = input.helperImageDataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
          const fileKey = `helper-images/${ctx.user.id}-${Date.now()}.${ext}`;
          const { storagePut } = await import('../storage.js');
          const { url } = await storagePut(fileKey, buffer, `image/${ext}`);
          helperImageUrl = url;
        } catch (e) {
          console.error('[smartSolve] helper image upload error:', e);
        }
      }

      // 插入作答記錄（bookId 儲存解題書 ID，讓紀錄跟著使用者而非教科書）
      await db2.insert(smartSolveRecords).values({
        userId: ctx.user.id,
        questionId: input.questionId,
        sessionId: question.sessionId,
        bookId: solveBookId,
        questionType: question.questionType,
        userAnswer: input.userAnswer,
        isCorrect,
        aiGrading,
        aiScore,
        isLearned: 0,
        addedToNote: 0,
        helperImageUrl,
      });

      return {
        isCorrect,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation,
        aiGrading,
        aiScore,
        helperImageUrl,
      };
    }),

  /** 取得錯題本 */
  getWrongAnswers: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      solveBookId: z.number().optional(),
      onlyUnlearned: z.boolean().default(false),
    }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [
        eq(smartSolveRecords.userId, ctx.user.id),
        eq(smartSolveRecords.isCorrect, 0),
      ];
      // bookId 字段現在儲存解題書 ID，支援舊教科書 ID 查詢（向下相容）
      if (input.solveBookId) conditions.push(eq(smartSolveRecords.bookId, input.solveBookId));
      else if (input.bookId) conditions.push(eq(smartSolveRecords.bookId, input.bookId));
      if (input.onlyUnlearned) conditions.push(eq(smartSolveRecords.isLearned, 0));

      const records = await db2
        .select()
        .from(smartSolveRecords)
        .where(and(...conditions))
        .orderBy(desc(smartSolveRecords.createdAt))
        .limit(100);

      // 取得題目詳情
      const questionIds = [...new Set(records.map(r => r.questionId))];
      let questionMap: Record<number, any> = {};
      if (questionIds.length > 0) {
        const questions = await db2
          .select()
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.id, questionIds));
        for (const q of questions) {
          questionMap[q.id] = q;
        }
      }

      return records.map(r => ({
        ...r,
        question: questionMap[r.questionId] ?? null,
      }));
    }),

  /** 標記錯題為已學會 */
  markLearned: protectedProcedure
    .input(z.object({ recordId: z.number(), isLearned: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.update(smartSolveRecords)
        .set({ isLearned: input.isLearned ? 1 : 0 })
        .where(and(eq(smartSolveRecords.id, input.recordId), eq(smartSolveRecords.userId, ctx.user.id)));
      return { success: true };
    }),

  /** 取得學習統計 */
  getStats: protectedProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select({ bookId: smartSolveBooks.bookId }).from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      const records = await db2
        .select({ isCorrect: smartSolveRecords.isCorrect, questionType: smartSolveRecords.questionType })
        .from(smartSolveRecords)
        .where(and(
          eq(smartSolveRecords.userId, ctx.user.id),
          eq(smartSolveRecords.bookId, input.solveBookId), // 現在 bookId 儲存解題書 ID
        ));

      const total = records.length;
      const correct = records.filter(r => r.isCorrect === 1).length;
      const mcTotal = records.filter(r => r.questionType === "multiple_choice").length;
      const mcCorrect = records.filter(r => r.questionType === "multiple_choice" && r.isCorrect === 1).length;

      return {
        total,
        correct,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
        mcTotal,
        mcCorrect,
        mcAccuracy: mcTotal > 0 ? Math.round((mcCorrect / mcTotal) * 100) : 0,
      };
    }),

  /** 智能詳解：對單一題目進行 AI 詳細解析 */
  solveQuestion: protectedProcedure
    .input(z.object({
      questionText: z.string().min(1).max(5000),
      options: z.array(z.object({ label: z.string(), text: z.string() })).optional(),
      correctAnswer: z.string().optional(),
      explanation: z.string().optional(),
      bookTitle: z.string().optional(),
      subjectName: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const optionsText = input.options && input.options.length > 0
        ? "\n選項：\n" + input.options.map(o => `${o.label}. ${o.text}`).join("\n")
        : "";
      const answerText = input.correctAnswer ? `\n正確答案：${input.correctAnswer}` : "";
      const explanationText = input.explanation ? `\n原始解析：${input.explanation}` : "";
      const contextParts = [
        input.subjectName && `科目：${input.subjectName}`,
        input.bookTitle && `書目：${input.bookTitle}`,
      ].filter(Boolean);
      const contextText = contextParts.length > 0 ? contextParts.join("、") + "\n" : "";

      const systemPrompt = `你是一位專業的考試輔導老師，擅長用清晰易懂的方式解析考題。
請針對以下題目提供詳細的解題說明，包含：
1. 解題思路與關鍵概念
2. 為何正確答案是對的（若有選項）
3. 常見錯誤或陷阱提醒
4. 相關知識點補充
請用繁體中文回答，語氣親切專業。`;

      const userPrompt = `${contextText}\n題目：${input.questionText}${optionsText}${answerText}${explanationText}\n\n請提供詳細解析：`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

      const explanation = response?.choices?.[0]?.message?.content ?? "AI 解析暫時無法使用，請稍後再試。";
      return { explanation };
    }),

  /** 儲存計時練習記錄 */
  saveTimedRecord: protectedProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionIds: z.array(z.number()),
      totalMinutes: z.number(),
      limitCount: z.number().nullable(),
      totalQuestions: z.number(),
      answeredCount: z.number(),
      correctCount: z.number(),
      usedSeconds: z.number(),
      isTimeout: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { smartSolveTimedRecords } = await import("../../drizzle/schema");
      await db2.insert(smartSolveTimedRecords).values({
        userId: ctx.user.id,
        solveBookId: input.solveBookId,
        sessionIds: JSON.stringify(input.sessionIds),
        totalMinutes: input.totalMinutes,
        limitCount: input.limitCount,
        totalQuestions: input.totalQuestions,
        answeredCount: input.answeredCount,
        correctCount: input.correctCount,
        usedSeconds: input.usedSeconds,
        isTimeout: input.isTimeout ? 1 : 0,
        createdAt: Date.now(),
      });
      return { success: true };
    }),

  /** 取得計時練習歷史記錄 */
  getTimedHistory: protectedProcedure
    .input(z.object({ solveBookId: z.number(), limit: z.number().default(20) }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { smartSolveTimedRecords } = await import("../../drizzle/schema");
      const records = await db2
        .select()
        .from(smartSolveTimedRecords)
        .where(and(
          eq(smartSolveTimedRecords.userId, ctx.user.id),
          eq(smartSolveTimedRecords.solveBookId, input.solveBookId),
        ))
        .orderBy(desc(smartSolveTimedRecords.createdAt))
        .limit(input.limit);
      return records;
    }),
});
