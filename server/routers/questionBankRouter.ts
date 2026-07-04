/**
 * 題庫中心路由
 * - 管理員：建立題庫集、AI 視覺辨識 PDF 頁面、審核題目、書本關聯
 * - 學生：取得題目練習、記錄答題、出 AI 變化題
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { invokeLLM } from "../_core/llm";
import { storagePut } from "../storage";
import { renderPdfPageRange } from "../pdfToImage";
import {
  questionBankSets,
  questionBankQuestions,
  questionBankBookLinks,
  questionBankPracticeRecords,
  smartBooks,
  smartSolveBooks,
  smartSolveSessions,
  smartSolveBookRelations,
  smartSolveQuestions,
} from "../../drizzle/schema";
import { eq, and, inArray, desc, asc, sql, ne } from "drizzle-orm";

// =============================================
// 型別定義
// =============================================
interface ParsedBankQuestion {
  questionNo: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  sourceLabel: string;
}

const optionLetters = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

const localQuestionImportSchema = z.object({
  question_number: z.number().optional(),
  questionNo: z.number().optional(),
  question: z.string().optional(),
  options: z.union([z.record(z.string(), z.any()), z.array(z.any())]).optional(),
  answer: z.union([z.string(), z.number()]).nullable().optional(),
  explanation: z.string().nullable().optional(),
  raw_text: z.string().optional(),
  warnings: z.array(z.string()).optional(),
  source_page: z.number().optional(),
  source_page_start: z.number().optional(),
  source_page_end: z.number().optional(),
  sourceLabel: z.string().optional(),
  source_label: z.string().optional(),
  question_type: z.string().optional(),
  questionType: z.string().optional(),
  has_table: z.boolean().optional(),
  hasTable: z.boolean().optional(),
  attachments: z.array(z.object({
    kind: z.string().optional(),
    page: z.number().optional(),
    path: z.string().optional(),
  })).optional(),
}).passthrough();

function normalizeLocalOptions(options: unknown): string[] {
  if (Array.isArray(options)) {
    return options.map((option) => String(option ?? "").trim()).filter(Boolean);
  }
  if (!options || typeof options !== "object") return [];
  const record = options as Record<string, unknown>;
  return optionLetters
    .map((letter) => record[letter] ?? record[letter.toLowerCase()])
    .filter((option) => option !== undefined && option !== null && String(option).trim() !== "")
    .map((option) => String(option).trim());
}

function answerToCorrectIndex(answer: unknown, optionCount: number): number | null {
  if (typeof answer === "number" && Number.isInteger(answer)) {
    if (answer >= 0 && answer < optionCount) return answer;
    if (answer >= 1 && answer <= optionCount) return answer - 1;
    return null;
  }
  const normalized = String(answer ?? "").trim().toUpperCase();
  const letter = normalized.match(/[A-H]/)?.[0];
  if (!letter) return null;
  const index = optionLetters.indexOf(letter as typeof optionLetters[number]);
  return index >= 0 && index < optionCount ? index : null;
}

function normalizeQuestionType(rawType: unknown, options: string[]): "choice" | "essay" | "judgment" | "non_choice" | "unknown" {
  const value = String(rawType ?? "").trim();
  if (["choice", "essay", "judgment", "non_choice", "unknown"].includes(value)) {
    return value as "choice" | "essay" | "judgment" | "non_choice" | "unknown";
  }
  return options.length >= 2 ? "choice" : "non_choice";
}

function inferSourcePage(q: z.infer<typeof localQuestionImportSchema>): number | null {
  if (typeof q.source_page === "number") return q.source_page;
  if (typeof q.source_page_start === "number") return q.source_page_start;
  const attachmentPage = q.attachments?.find((attachment) => typeof attachment.page === "number")?.page;
  return typeof attachmentPage === "number" ? attachmentPage : null;
}

interface RecognizePageResult {
  questions: ParsedBankQuestion[];
  detectedChapterTitle: string | null; // 本頁偵測到的章節大標題（如「114年初等考試」）
}

// =============================================
// AI 視覺辨識：從 PDF 頁面圖片辨識選擇題
// =============================================
async function recognizeQuestionsFromPageImage(
  imageUrl: string,
  page: number,
  examName: string,
  currentExamName?: string // 批次辨識時傳入上一頁偵測到的考試名稱
): Promise<RecognizePageResult> {
  const inheritedExam = currentExamName || examName;
  const prompt = `你是一位考古題辨識助手。我會傳給你一份 PDF 文件，請只辨識第 ${page} 頁的內容，並以 JSON 格式輸出。

【步驟一：偉測章節大標題】
- 仔細檢查本頁頁首、頁尾、或題目上方是否有章節標題文字
- 章節標題格式通常為：「X-Y 第X章 章節名稱」（如「14-2 第十四章 所得稅」、「16-2 第十六章 會計變動及錯誤更正」）
- 也可能是考試名稱（如「114年初等考試」、「114年高考三級」）
- 《重要》：必須讀取本頁實際顯示的章節標題，不可以上一頁的章節名稱來推測本頁的章節
- 如果本頁有章節標題，將完整標題文字填入 detectedChapterTitle（例如「14-2 第十四章 所得稅」）
- 如果本頁沒有章節標題，detectedChapterTitle 填 null

【步驟二：辨識所有題目（含選擇題、申論題、判斷題）】
找出該頁所有題目，規則如下：
1. 辨識所有題目，包含選擇題（有 (A)(B)(C)(D) 選項）、申論題（需計算或文字說明）、判斷題（是非題）
2. 題幹和選項文字必須完整照抄，包含所有符號（✓、□、■、ρ、數學符號等）
3. 選項文字去掉 (A)(B)(C)(D) 前綴，只保留內容
4. 正確答案從題目旁邊的「(A)」「(B)」「(C)」「(D)」標記、或「答案：X」、「Ans: X」中提取，轉換為 0-based 索引（A=0, B=1, C=2, D=3）
5. 如果頁面沒有答案標示，correctIndex 填 0
6. 解析從「解析：...」、「解：...」、「計算過程：...」中提取，沒有則填 null
7. sourceLabel 決定規則（依優先順序）：
   a. 若題目本身有括號來源標記（如「(113年臺灣大學會計研究所)」、「(113年成功大學會計研究所)」），則 sourceLabel = 括號內的文字 + " 第[題號]題"
   b. 若本頁有章節大標題（detectedChapterTitle 不為 null），則 sourceLabel = detectedChapterTitle + " 第[題號]題"
   c. 否則使用繼承的考試名稱：「${inheritedExam} 第[題號]題」
8. questionType 判斷規則：
   - "choice"：有 (A)(B)(C)(D) 四個選項的選擇題
   - "essay"：需要計算過程、文字說明、分錄的申論題（通常有「試問」、「請問」、「計算」、「說明」等字眼，且沒有 ABCD 選項）
   - "judgment"：是非題（選項只有「是/否」、「對/錯」、「○/✗」）
9. hasTable 判斷規則：
   - true：題目中包含表格（有多欄多列的數據表格，如財務報表、存貨表等）
   - false：題目中沒有表格
10. 如果第 ${page} 頁沒有任何題目，questions 回傳空陣列 []

目前繼承的考試名稱（上一頁傳入）：${inheritedExam}
請辨識：第 ${page} 頁

《重要提醒》：
- detectedChapterTitle 必須是本頁實際看到的章節標題，不可以假設或推測
- 如果本頁沒有章節標題，一定要填 null，不要繼承上一頁的章節
- sourceLabel 要使用本頁實際的章節標題，不可用錯誤的章節

請輸出 JSON 格式。`;

  const result = await invokeLLM({
    messages: [
      {
        role: "user",
        content: [
          {
            type: "file_url",
            file_url: { url: imageUrl, mime_type: "application/pdf" },
          },
          { type: "text", text: prompt },
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "bank_questions",
        strict: true,
        schema: {
          type: "object",
          properties: {
            detectedChapterTitle: { type: ["string", "null"] },
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  questionNo: { type: "integer" },
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctIndex: { type: "integer" },
                  explanation: { type: ["string", "null"] },
                  sourceLabel: { type: "string" },
                  questionType: { type: "string", enum: ["choice", "essay", "judgment", "non_choice"] },
                  hasTable: { type: "boolean" },
                },
                required: ["questionNo", "question", "options", "correctIndex", "explanation", "sourceLabel", "questionType", "hasTable"],
                additionalProperties: false,
              },
            },
          },
          required: ["detectedChapterTitle", "questions"],
          additionalProperties: false,
        },
      },
    },
  });

  const content = result.choices[0]?.message?.content;
  if (!content) return { questions: [], detectedChapterTitle: null };
  try {
    const parsed = JSON.parse(content);
    return {
      questions: (parsed.questions || []).map((q: any) => ({
        ...q,
        questionType: q.questionType || 'choice',
        hasTable: q.hasTable || false,
      })),
      detectedChapterTitle: parsed.detectedChapterTitle || null,
    };
  } catch {
    return { questions: [], detectedChapterTitle: null };
  }
}

// =============================================
// 工具函數：讀取 PDF 總頁數（用 pdf-lib）
// =============================================
async function getPdfPageCountFromUrl(pdfUrl: string): Promise<number> {
  try {
    const response = await fetch(pdfUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const arrayBuffer = await response.arrayBuffer();
    const { PDFDocument } = await import('pdf-lib');
    const pdfDoc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
    return pdfDoc.getPageCount();
  } catch (e) {
    console.error('[getPdfPageCount] 失敗:', e);
    return 0;
  }
}

// =============================================
// 管理員路由
// =============================================
export const questionBankAdminRouter = {
  // 建立題庫集
  createSet: adminProcedure
    .input(z.object({
      title: z.string().min(1).max(255),
      subject: z.string().max(100).optional(),
      examYear: z.number().optional(),
      examName: z.string().max(200).optional(),
      pdfUrl: z.string().optional(),
      pdfKey: z.string().optional(),
      totalPages: z.number().default(0),
      description: z.string().optional(),
      bookId: z.number().optional(), // 建立後自動關聯到書本
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const [result] = await db.insert(questionBankSets).values({
        title: input.title,
        subject: input.subject || null,
        examYear: input.examYear || null,
        examName: input.examName || null,
        pdfUrl: input.pdfUrl || null,
        pdfKey: input.pdfKey || null,
        totalPages: input.totalPages,
        description: input.description || null,
        createdBy: ctx.user.id,
        status: 'draft',
      });
      const newId = (result as any).insertId as number;
      // 若指定 bookId，自動建立書本關聯
      if (input.bookId) {
        await db.insert(questionBankBookLinks).values({ bankSetId: newId, bookId: input.bookId });
      }
      return { id: newId };
    }),

  // 取得所有題庫集列表
  listSets: adminProcedure
    .input(z.object({
      status: z.enum(['draft', 'published', 'all']).default('all'),
      bookId: z.number().optional(), // 如果指定 bookId，只回傳關聯到該書本的題庫集
      noBookLink: z.boolean().optional(), // 只回傳沒有關聯書本的題庫集（考古題庫管理用）
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 如果指定 bookId，透過 book_links 筛選
      if (input.bookId) {
        const linkedRows = await db.select({
          id: questionBankSets.id,
          title: questionBankSets.title,
          subject: questionBankSets.subject,
          examYear: questionBankSets.examYear,
          examName: questionBankSets.examName,
          status: questionBankSets.status,
          totalPages: questionBankSets.totalPages,
          pdfUrl: questionBankSets.pdfUrl,
          createdAt: questionBankSets.createdAt,
          questionCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = ${questionBankSets.id} AND status = 'approved')`,
          pendingCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = ${questionBankSets.id} AND status = 'pending')`,
        })
          .from(questionBankSets)
          .innerJoin(questionBankBookLinks, eq(questionBankBookLinks.bankSetId, questionBankSets.id))
          .where(eq(questionBankBookLinks.bookId, input.bookId))
          .orderBy(desc(questionBankSets.createdAt));
        return linkedRows;
      }

      const baseSelect = {
        id: questionBankSets.id,
        title: questionBankSets.title,
        subject: questionBankSets.subject,
        examYear: questionBankSets.examYear,
        examName: questionBankSets.examName,
        status: questionBankSets.status,
        totalPages: questionBankSets.totalPages,
        pdfUrl: questionBankSets.pdfUrl,
        createdAt: questionBankSets.createdAt,
        questionCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = question_bank_sets.id AND status = 'approved')`,
        pendingCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = question_bank_sets.id AND status = 'pending')`,
      };

      let rows;
      if (input.noBookLink) {
        // 只回傳沒有書本關聯的題庫集（考古題）
        rows = await db.select(baseSelect)
          .from(questionBankSets)
          .where(sql`NOT EXISTS (SELECT 1 FROM question_bank_book_links WHERE bank_set_id = ${questionBankSets.id})`)
          .orderBy(desc(questionBankSets.createdAt));
      } else {
        rows = await db.select(baseSelect)
          .from(questionBankSets)
          .orderBy(desc(questionBankSets.createdAt));
      }

      if (input.status !== 'all') {
        return rows.filter(r => r.status === input.status);
      }
      return rows;
    }),

  // 取得單一題庫集詳情
  getSet: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.select().from(questionBankSets).where(eq(questionBankSets.id, input.id)).limit(1);
      if (!rows[0]) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到題庫集' });
      return rows[0];
    }),

  // 更新題庫集
  updateSet: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(255).optional(),
      subject: z.string().max(100).optional(),
      examYear: z.number().optional(),
      examName: z.string().max(200).optional(),
      status: z.enum(['draft', 'published']).optional(),
      description: z.string().optional(),
      pdfUrl: z.string().optional(),
      pdfKey: z.string().optional(),
      totalPages: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const updateData: any = {};
      if (input.title !== undefined) updateData.title = input.title;
      if (input.subject !== undefined) updateData.subject = input.subject;
      if (input.examYear !== undefined) updateData.examYear = input.examYear;
      if (input.examName !== undefined) updateData.examName = input.examName;
      if (input.status !== undefined) updateData.status = input.status;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.pdfUrl !== undefined) updateData.pdfUrl = input.pdfUrl;
      if (input.pdfKey !== undefined) updateData.pdfKey = input.pdfKey;
      if (input.totalPages !== undefined) updateData.totalPages = input.totalPages;
      await db.update(questionBankSets).set(updateData).where(eq(questionBankSets.id, input.id));
      return { success: true };
    }),

  // 刪除題庫集（含所有題目）
  deleteSet: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.delete(questionBankQuestions).where(eq(questionBankQuestions.bankSetId, input.id));
      await db.delete(questionBankBookLinks).where(eq(questionBankBookLinks.bankSetId, input.id));
      await db.delete(questionBankSets).where(eq(questionBankSets.id, input.id));
      return { success: true };
    }),

  // 讀取 PDF 總頁數
  getPdfPageCount: adminProcedure
    .input(z.object({ pdfUrl: z.string() }))
    .query(async ({ input }) => {
      const totalPages = await getPdfPageCountFromUrl(input.pdfUrl);
      return { totalPages };
    }),

  // AI 視覺辨識 PDF 頁面（傳入頁面圖片 URL，回傳辨識結果）
  recognizePage: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      pageImageUrl: z.string(),
      page: z.number(),
      examName: z.string(),
      currentExamName: z.string().optional(), // 批次辨識時傳入上一頁偵測到的考試名稱
    }))
    .mutation(async ({ input }) => {
      const result = await recognizeQuestionsFromPageImage(
        input.pageImageUrl,
        input.page,
        input.examName,
        input.currentExamName
      );
      return {
        questions: result.questions,
        detectedChapterTitle: result.detectedChapterTitle,
        page: input.page,
        count: result.questions.length,
      };
    }),

  // 批次儲存辨識結果到資料庫（pending 狀態）
  saveRecognizedQuestions: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      page: z.number(),
      pageImageUrl: z.string().optional(),
      questions: z.array(z.object({
        questionNo: z.number(),
        question: z.string(),
        options: z.array(z.string()),
        correctIndex: z.number(),
        explanation: z.string().nullable(),
        sourceLabel: z.string(),
        questionType: z.enum(['choice', 'essay', 'judgment', 'non_choice']).optional().default('choice'),
        hasTable: z.boolean().optional().default(false),
      })),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      if (input.questions.length === 0) return { saved: 0 };

      // 防重複：先刪除同一題庫集、同一頁的舊題目
      await db.delete(questionBankQuestions).where(
        and(
          eq(questionBankQuestions.bankSetId, input.bankSetId),
          eq(questionBankQuestions.sourcePage, input.page)
        )
      );

      let saved = 0;
      for (const q of input.questions) {
        await db.insert(questionBankQuestions).values({
          bankSetId: input.bankSetId,
          questionNo: q.questionNo,
          sourcePage: input.page,
          pageImageUrl: input.pageImageUrl || null,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          sourceLabel: q.sourceLabel,
          questionType: q.questionType || 'choice',
          hasTable: q.hasTable ? 1 : 0,
          sortOrder: q.questionNo,
          status: 'pending',
        });
        saved++;
      }
      return { saved };
    }),

  // 取得題庫集的所有題目
  importLocalQuestions: adminProcedure
    .input(z.object({
      bankSetId: z.number().optional(),
      createSet: z.object({
        title: z.string().min(1).max(255),
        subject: z.string().max(100).optional(),
        examYear: z.number().optional(),
        examName: z.string().max(200).optional(),
        totalPages: z.number().optional(),
        description: z.string().optional(),
      }).optional(),
      questions: z.array(localQuestionImportSchema).min(1),
      defaultSourceLabel: z.string().max(300).optional(),
      replaceExisting: z.boolean().optional().default(false),
      dryRun: z.boolean().optional().default(false),
      autoApprove: z.boolean().optional().default(false), // 管理者直接 approved，不需審核
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '鞈?摨恍??憭望?' });
      if (!input.bankSetId && !input.createSet) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'bankSetId or createSet is required' });
      }

      const normalized = input.questions.map((q, index) => {
        const questionNo = q.question_number ?? q.questionNo ?? index + 1;
        const question = (q.question || q.raw_text || "").trim();
        const options = normalizeLocalOptions(q.options);
        const correctIndex = answerToCorrectIndex(q.answer, options.length);
        const sourcePage = inferSourcePage(q);
        const questionType = normalizeQuestionType(q.question_type ?? q.questionType, options);
        const warnings = [...(q.warnings || [])];

        if (!question) warnings.push("missing question");
        if (questionType === "choice" && options.length < 2) warnings.push("missing options");
        if (questionType === "choice" && correctIndex === null) warnings.push("missing answer");

        return {
          questionNo,
          sourcePage,
          question,
          options,
          correctIndex: correctIndex ?? 0,
          explanation: q.explanation?.trim() || null,
          sourceLabel: (q.sourceLabel || q.source_label || input.defaultSourceLabel || input.createSet?.title || "").trim() || null,
          questionType,
          hasTable: Boolean(q.has_table ?? q.hasTable ?? question.includes("<table") ?? q.explanation?.includes("<table")),
          warnings,
          sortOrder: questionNo || index + 1,
        };
      });

      const invalid = normalized
        .map((q, index) => ({ index, questionNo: q.questionNo, warnings: q.warnings }))
        .filter((q) => q.warnings.includes("missing question"));

      if (input.dryRun) {
        return {
          success: true,
          dryRun: true,
          bankSetId: input.bankSetId ?? null,
          total: normalized.length,
          importable: normalized.length - invalid.length,
          invalid,
          warnings: normalized.filter((q) => q.warnings.length > 0).length,
        };
      }

      let bankSetId = input.bankSetId;
      if (!bankSetId && input.createSet) {
        const [result] = await db.insert(questionBankSets).values({
          title: input.createSet.title,
          subject: input.createSet.subject || null,
          examYear: input.createSet.examYear || null,
          examName: input.createSet.examName || null,
          totalPages: input.createSet.totalPages ?? 0,
          description: input.createSet.description || null,
          createdBy: ctx.user.id,
          status: 'draft',
        });
        bankSetId = (result as any).insertId as number;
      }
      if (!bankSetId) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Unable to resolve bank set' });
      }

      const setRows = await db.select().from(questionBankSets).where(eq(questionBankSets.id, bankSetId)).limit(1);
      if (!setRows[0]) throw new TRPCError({ code: 'NOT_FOUND', message: 'Question bank set not found' });

      if (input.replaceExisting) {
        await db.delete(questionBankQuestions).where(eq(questionBankQuestions.bankSetId, bankSetId));
      }

      let imported = 0;
      const skipped: Array<{ index: number; questionNo: number; reason: string }> = [];
      for (const [index, q] of normalized.entries()) {
        if (!q.question) {
          skipped.push({ index, questionNo: q.questionNo, reason: "missing question" });
          continue;
        }
        await db.insert(questionBankQuestions).values({
          bankSetId,
          questionNo: q.questionNo,
          sourcePage: q.sourcePage,
          pageImageUrl: null,
          question: q.question,
          questionHtml: null,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          sourceLabel: q.sourceLabel,
          questionType: q.questionType,
          hasTable: q.hasTable ? 1 : 0,
          sortOrder: q.sortOrder,
          status: input.autoApprove ? 'approved' : 'pending',
          reviewNote: q.warnings.length ? q.warnings.join("; ") : null,
        });
        imported++;
      }

      return {
        success: true,
        dryRun: false,
        bankSetId,
        imported,
        skipped,
        warnings: normalized.filter((q) => q.warnings.length > 0).length,
      };
    }),

  listQuestions: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      status: z.enum(['pending', 'approved', 'rejected', 'all']).default('all'),
      yearFilter: z.string().optional(),       // 年度篩選，如 "114"
      examNameFilter: z.string().optional(),   // 考試分類篩選，如 "114年初等考試"
      nullSourceLabel: z.boolean().optional(), // 只顯示沒有 sourceLabel 的題目
      questionTypeFilter: z.string().optional(), // 題型篩選
      hasTableFilter: z.boolean().optional(),    // 只顯示含表格題目
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const conditions: any[] = [eq(questionBankQuestions.bankSetId, input.bankSetId)];
      if (input.status !== 'all') {
        conditions.push(eq(questionBankQuestions.status, input.status as any));
      }
      if (input.nullSourceLabel) {
        // 只顯示 sourceLabel 為 null 或空字串的題目
        conditions.push(
          sql`(${questionBankQuestions.sourceLabel} IS NULL OR ${questionBankQuestions.sourceLabel} = '')`
        );
      } else if (input.examNameFilter) {
        // 完整考試名稱：sourceLabel LIKE "114年初等考試 %"
        conditions.push(sql`${questionBankQuestions.sourceLabel} LIKE ${input.examNameFilter + ' %'}`);
      } else if (input.yearFilter) {
        // 年度前綴：sourceLabel LIKE "114%"
        conditions.push(sql`${questionBankQuestions.sourceLabel} LIKE ${input.yearFilter + '%'}`);
      }
      // 題型篩選
      if (input.questionTypeFilter) {
        if (input.questionTypeFilter === 'unknown') {
          conditions.push(sql`(${questionBankQuestions.questionType} IS NULL OR ${questionBankQuestions.questionType} = 'unknown')`);
        } else {
          conditions.push(eq(questionBankQuestions.questionType, input.questionTypeFilter as any));
        }
      }
      // 表格題篩選
      if (input.hasTableFilter) {
        conditions.push(eq(questionBankQuestions.hasTable, 1));
      }
      const rows = await db.select().from(questionBankQuestions)
        .where(and(...conditions))
        .orderBy(asc(questionBankQuestions.sortOrder), asc(questionBankQuestions.id));
      return rows.map(r => {
        const opts: string[] = Array.isArray(r.options) ? r.options as string[] : JSON.parse(r.options as any);
        const answerLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
        return {
          ...r,
          options: opts,
          answer: answerLetters[r.correctIndex] || 'A', // 轉換 correctIndex -> A/B/C/D
        };
      });
    }),

  // 審核題目（approve / reject）
  reviewQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(['approved', 'rejected', 'pending']),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.update(questionBankQuestions)
        .set({ status: input.status, reviewNote: input.reviewNote || null })
        .where(eq(questionBankQuestions.id, input.id));
      return { success: true };
    }),

  // 批次審核
  batchReview: adminProcedure
    .input(z.object({
      ids: z.array(z.number()),
      status: z.enum(['approved', 'rejected']),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      if (input.ids.length === 0) return { updated: 0 };
      await db.update(questionBankQuestions)
        .set({ status: input.status })
        .where(inArray(questionBankQuestions.id, input.ids));
      return { updated: input.ids.length };
    }),

  // 更新題目內容
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      question: z.string().optional(),
      questionHtml: z.string().nullable().optional(),
      options: z.array(z.string()).optional(),
      correctIndex: z.number().optional(),
      explanation: z.string().nullable().optional(),
      sourceLabel: z.string().optional(),
      questionType: z.enum(['choice', 'non_choice', 'unknown']).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const updateData: any = {};
      if (input.question !== undefined) updateData.question = input.question;
      if (input.questionHtml !== undefined) updateData.questionHtml = input.questionHtml;
      if (input.options !== undefined) updateData.options = input.options;
      if (input.correctIndex !== undefined) updateData.correctIndex = input.correctIndex;
      if (input.explanation !== undefined) updateData.explanation = input.explanation;
      if (input.sourceLabel !== undefined) updateData.sourceLabel = input.sourceLabel;
      if (input.questionType !== undefined) updateData.questionType = input.questionType;
      await db.update(questionBankQuestions).set(updateData).where(eq(questionBankQuestions.id, input.id));
      return { success: true };
    }),

  // 刪除題目
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.delete(questionBankQuestions).where(eq(questionBankQuestions.id, input.id));
      return { success: true };
    }),

  // 批次自動判斷題型（根據選項長度規則）
  batchClassifyQuestionType: adminProcedure
    .input(z.object({ bankSetId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.select().from(questionBankQuestions)
        .where(eq(questionBankQuestions.bankSetId, input.bankSetId));
      let choiceCount = 0, nonChoiceCount = 0;
      for (const q of rows) {
        const options: string[] = Array.isArray(q.options) ? q.options as string[] : JSON.parse(q.options as any);
        // 判斷規則：
        // 1. 選項數量 >= 2
        // 2. 每個選項長度 <= 120 字
        // 3. 選項不包含「分錄」、「借」、「貸」、「假設」、「請問」等申論關鍵字
        const NON_CHOICE_KEYWORDS = ['分錄', '假設一', '假設二', '請分別', '試作', '試問', '說明', '計算過程', '(8分)', '(7分)', '(10分)', '(15分)'];
        const isChoice = options.length >= 2 &&
          options.every(opt => opt.length <= 120) &&
          !options.some(opt => NON_CHOICE_KEYWORDS.some(kw => opt.includes(kw)));
        const qType = isChoice ? 'choice' : 'non_choice';
        if (qType === 'choice') choiceCount++; else nonChoiceCount++;
        await db.update(questionBankQuestions)
          .set({ questionType: qType })
          .where(eq(questionBankQuestions.id, q.id));
      }
      return { success: true, total: rows.length, choiceCount, nonChoiceCount };
    }),

  // 批次重新辨識 sourceLabel（用 AI 重新辨識每頁的題目，更新 sourceLabel、questionType、hasTable）
  batchReRecognizeSourceLabel: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      pageStart: z.number().optional(),
      pageEnd: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 取得題庫集資訊
      const setRows = await db.select().from(questionBankSets).where(eq(questionBankSets.id, input.bankSetId));
      const setInfo = setRows[0];
      if (!setInfo?.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '該題庫集沒有 PDF' });
      // 取得所有題目
      const conditions: any[] = [eq(questionBankQuestions.bankSetId, input.bankSetId)];
      if (input.pageStart) conditions.push(sql`${questionBankQuestions.sourcePage} >= ${input.pageStart}`);
      if (input.pageEnd) conditions.push(sql`${questionBankQuestions.sourcePage} <= ${input.pageEnd}`);
      const questions = await db.select().from(questionBankQuestions).where(and(...conditions));
      if (questions.length === 0) return { updated: 0, pages: 0 };
      // 按頁編組
      const pageMap = new Map<number, typeof questions>();
      for (const q of questions) {
        const page = q.sourcePage || 1;
        if (!pageMap.has(page)) pageMap.set(page, []);
        pageMap.get(page)!.push(q);
      }
      const examName = setInfo.examName || setInfo.title;
      let updatedCount = 0;
      let currentExamName: string | undefined = undefined;
      const sortedPages = [...pageMap.keys()].sort((a, b) => a - b);
      for (const page of sortedPages) {
        try {
          const result = await recognizeQuestionsFromPageImage(setInfo.pdfUrl, page, examName, currentExamName);
          if (result.detectedChapterTitle) currentExamName = result.detectedChapterTitle;
          const pageQuestions = pageMap.get(page)!;
          // 按題號排序對應
          const sortedPageQs = [...pageQuestions].sort((a, b) => (a.questionNo || 0) - (b.questionNo || 0));
          for (let i = 0; i < sortedPageQs.length; i++) {
            const q = sortedPageQs[i];
            const recognized = result.questions.find(rq => rq.questionNo === q.questionNo)
              || result.questions[i];
            if (recognized) {
              await db.update(questionBankQuestions).set({
                sourceLabel: recognized.sourceLabel || undefined,
                questionType: (recognized.questionType as any) || undefined,
                hasTable: recognized.hasTable ? 1 : 0,
              }).where(eq(questionBankQuestions.id, q.id));
              updatedCount++;
            }
          }
        } catch (e) {
          // 單頁失敗不中斷
          console.error(`重新辨識第 ${page} 頁失敗:`, e);
        }
        await new Promise(r => setTimeout(r, 300));
      }
      return { updated: updatedCount, pages: sortedPages.length };
    }),

  // 清除題庫集所有題目
  clearAllQuestions: adminProcedure
    .input(z.object({ bankSetId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const result = await db.delete(questionBankQuestions).where(eq(questionBankQuestions.bankSetId, input.bankSetId));
      return { success: true, deleted: (result as any).affectedRows ?? 0 };
    }),

  // 設定書本關聯
  setBookLinks: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      bookIds: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 刪除舊關聯
      await db.delete(questionBankBookLinks).where(eq(questionBankBookLinks.bankSetId, input.bankSetId));
      // 新增新關聯
      if (input.bookIds.length > 0) {
        for (const bookId of input.bookIds) {
          await db.insert(questionBankBookLinks).values({ bankSetId: input.bankSetId, bookId });
        }
      }
      return { success: true };
    }),

  // 新增單一書本關聯（不刪除現有關聯）
  addBookLink: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      bookId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 檢查是否已存在
      const existing = await db.select({ id: questionBankBookLinks.id })
        .from(questionBankBookLinks)
        .where(and(eq(questionBankBookLinks.bankSetId, input.bankSetId), eq(questionBankBookLinks.bookId, input.bookId)))
        .limit(1);
      if (existing.length > 0) return { success: true, alreadyExists: true };
      await db.insert(questionBankBookLinks).values({ bankSetId: input.bankSetId, bookId: input.bookId });
      return { success: true, alreadyExists: false };
    }),

  // 取得題庫集的書本關聯
  getBookLinks: adminProcedure
    .input(z.object({ bankSetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.select({
        linkId: questionBankBookLinks.id,
        bookId: questionBankBookLinks.bookId,
        bookTitle: smartBooks.title,
      })
        .from(questionBankBookLinks)
        .leftJoin(smartBooks, eq(questionBankBookLinks.bookId, smartBooks.id))
        .where(eq(questionBankBookLinks.bankSetId, input.bankSetId));
      return rows;
    }),

  // 根據題庫集的 examYear+examName 和題號，找到對應解題書的場次參考
  findSolveBookRef: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      questionNo: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;

      // 1. 取得題庫集的 examYear + examName
      const [bankSet] = await db.select({
        examYear: questionBankSets.examYear,
        examName: questionBankSets.examName,
      }).from(questionBankSets).where(eq(questionBankSets.id, input.bankSetId));
      if (!bankSet?.examYear || !bankSet?.examName) return null;

      // 2. 取得關聯書本的 bookId 清單
      const bookLinks = await db.select({ bookId: questionBankBookLinks.bookId })
        .from(questionBankBookLinks)
        .where(eq(questionBankBookLinks.bankSetId, input.bankSetId));
      if (!bookLinks.length) return null;
      const bookIds = bookLinks.map(l => l.bookId);

      // 3. 找到這些書本關聯的解題書
      const solveBookRels = await db.select({
        solveBookId: smartSolveBookRelations.solveBookId,
        solveBookTitle: smartSolveBooks.title,
      })
        .from(smartSolveBookRelations)
        .leftJoin(smartSolveBooks, eq(smartSolveBookRelations.solveBookId, smartSolveBooks.id))
        .where(inArray(smartSolveBookRelations.smartBookId, bookIds));
      if (!solveBookRels.length) return null;

      // 4. 在這些解題書中找到符合 examYear+examName 的場次
      const solveBookIds = solveBookRels.map(r => r.solveBookId);
      const examTitlePattern = `${bankSet.examYear}年${bankSet.examName}`;
      const sessions = await db.select({
        id: smartSolveSessions.id,
        title: smartSolveSessions.title,
        solveBookId: smartSolveSessions.solveBookId,
      })
        .from(smartSolveSessions)
        .where(and(
          inArray(smartSolveSessions.solveBookId, solveBookIds),
          sql`${smartSolveSessions.title} LIKE ${'%' + examTitlePattern + '%'}`
        ));
      if (!sessions.length) return null;

      // 5. 找到對應的解題書名稱
      const session = sessions[0];
      const solveBook = solveBookRels.find(r => r.solveBookId === session.solveBookId);

      // 6. 查詢對應題號的 pdfPage
      const [solveQ] = await db.select({
        pdfPage: smartSolveQuestions.pdfPage,
      })
        .from(smartSolveQuestions)
        .where(and(
          eq(smartSolveQuestions.sessionId, session.id),
          eq(smartSolveQuestions.questionNumber, input.questionNo)
        ))
        .limit(1);

      return {
        solveBookTitle: solveBook?.solveBookTitle || '解題書',
        sessionTitle: session.title,
        questionNo: input.questionNo,
        pdfPage: solveQ?.pdfPage ?? null,
      };
    }),

  // 批次隱藏 / 取消隱藏題目
  batchHideQuestions: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      // 筛選條件（不傳則對全部題目操作）
      questionType: z.enum(['choice', 'non_choice']).optional(), // 選擇題 / 非選擇題
      hasTable: z.boolean().optional(), // 含表格
      // 操作類型
      action: z.enum(['hide', 'show']), // hide=隱藏, show=取消隱藏
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const conditions: any[] = [eq(questionBankQuestions.bankSetId, input.bankSetId)];
      if (input.questionType !== undefined) {
        conditions.push(eq(questionBankQuestions.questionType, input.questionType));
      }
      if (input.hasTable !== undefined) {
        conditions.push(eq(questionBankQuestions.hasTable, input.hasTable ? 1 : 0));
      }

      const result = await db.update(questionBankQuestions)
        .set({ isHidden: input.action === 'hide' ? 1 : 0 })
        .where(and(...conditions));

      return { success: true, affected: (result as any).affectedRows ?? 0 };
    }),

  // =============================================
  // 以下 procedures 屬於 questionBankAdminRouter（原本誤放在外部）
  // =============================================

  // 批次截圖辨識並直接存入題庫（不需手動上傳 PDF 給 AI）
  batchRecognizeAndSaveByImages: adminProcedure
    .input(z.object({
      bankSetId: z.number(),
      bookId: z.number(),
      pdfUrl: z.string(),
      startPage: z.number().min(1),
      endPage: z.number().min(1),
      examName: z.string().default(''),
      autoApprove: z.boolean().optional().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const results: Array<{ page: number; saved: number; skipped: number; error?: string }> = [];
      let totalSaved = 0;
      let currentExamName = input.examName;

      for (let page = input.startPage; page <= input.endPage; page++) {
        try {
          // 1. 把 PDF 該頁轉成截圖（使用 pdftoppm + S3 快取）
          const imageUrls = await renderPdfPageRange(input.pdfUrl, input.bookId, page, page);
          if (!imageUrls || imageUrls.length === 0) {
            results.push({ page, saved: 0, skipped: 0, error: '截圖失敗' });
            continue;
          }
          const imageUrl = imageUrls[0];

          // 2. 用截圖辨識題目（image/png 模式，不受 PDF 大小限制）
          const inheritedExam = currentExamName || input.examName;
          const prompt = `你是一位考古題辨識助手。我會傳給你一張 PDF 頁面截圖，請辨識第 ${page} 頁的所有選擇題，以 JSON 格式輸出。

【步驟一：偵測章節大標題】
- 仔細檢查頁首、頁尾、或題目上方是否有章節標題文字
- 如果有章節標題，填入 detectedChapterTitle（例如「第十四章 所得稅」）
- 如果沒有章節標題，detectedChapterTitle 填 null

【步驟二：辨識所有選擇題】
1. 只辨識有 (A)(B)(C)(D) 選項的選擇題
2. 題幹和選項文字必須完整照抄
3. 選項文字去掉 (A)(B)(C)(D) 前綴，只保留內容
4. 正確答案從題目旁邊的標記中提取，轉換為 0-based 索引（A=0, B=1, C=2, D=3）
5. 如果沒有答案標示，correctIndex 填 0
6. 解析從「解析：...」、「解：...」中提取，沒有則填 null
7. sourceLabel = 章節標題（或繼承的考試名稱）+ " 第[題號]題"
8. 如果本頁沒有任何選擇題，questions 回傳空陣列 []

目前繼承的考試名稱：${inheritedExam}
請辨識本頁截圖中的所有選擇題。`;

          const llmResult = await invokeLLM({
            messages: [{
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: imageUrl, detail: 'high' } },
                { type: 'text', text: prompt },
              ],
            }],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'page_questions',
                strict: true,
                schema: {
                  type: 'object',
                  properties: {
                    detectedChapterTitle: { type: ['string', 'null'] },
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          questionNo: { type: 'integer' },
                          question: { type: 'string' },
                          options: { type: 'array', items: { type: 'string' } },
                          correctIndex: { type: 'integer' },
                          explanation: { type: ['string', 'null'] },
                          sourceLabel: { type: 'string' },
                          hasTable: { type: 'boolean' },
                        },
                        required: ['questionNo', 'question', 'options', 'correctIndex', 'explanation', 'sourceLabel', 'hasTable'],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ['detectedChapterTitle', 'questions'],
                  additionalProperties: false,
                },
              },
            },
          });

          const content = llmResult.choices[0]?.message?.content;
          if (!content) { results.push({ page, saved: 0, skipped: 0, error: 'AI 無回應' }); continue; }
          const parsed = JSON.parse(content);
          if (parsed.detectedChapterTitle) currentExamName = parsed.detectedChapterTitle;

          const pageQuestions: any[] = parsed.questions || [];
          if (pageQuestions.length === 0) { results.push({ page, saved: 0, skipped: 0 }); continue; }

          // 3. 防重複：刪除同一題庫集同一頁的舊題目
          await db.delete(questionBankQuestions).where(
            and(eq(questionBankQuestions.bankSetId, input.bankSetId), eq(questionBankQuestions.sourcePage, page))
          );

          // 4. 存入資料庫
          let saved = 0;
          let skipped = 0;
          for (const q of pageQuestions) {
            if (!q.question || q.options.length < 2) { skipped++; continue; }
            await db.insert(questionBankQuestions).values({
              bankSetId: input.bankSetId,
              questionNo: q.questionNo,
              sourcePage: page,
              pageImageUrl: imageUrl,
              question: q.question,
              options: q.options,
              correctIndex: q.correctIndex ?? 0,
              explanation: q.explanation || null,
              sourceLabel: q.sourceLabel || currentExamName || '',
              questionType: 'choice',
              hasTable: q.hasTable ? 1 : 0,
              sortOrder: page * 1000 + (q.questionNo || 0), // 跨頁排序：頁碼*1000+題號
              status: input.autoApprove ? 'approved' : 'pending',
            });
            saved++;
          }
          totalSaved += saved;
          results.push({ page, saved, skipped });
        } catch (err: any) {
          results.push({ page, saved: 0, skipped: 0, error: err?.message || '未知錯誤' });
        }
      }

      // 更新題庫集的題目數量
      const countRows = await db.select({ count: sql`COUNT(*)` }).from(questionBankQuestions)
        .where(eq(questionBankQuestions.bankSetId, input.bankSetId));
      const totalCount = Number((countRows[0] as any)?.count ?? 0);
      await db.update(questionBankSets).set({ totalPages: input.endPage }).where(eq(questionBankSets.id, input.bankSetId));

      return { totalSaved, totalCount, results };
    }),

  // AI 出變化題（基於完整原題）
  generateVariation: protectedProcedure
    .input(z.object({
      questionId: z.number(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得原題
      const rows = await db.select().from(questionBankQuestions)
        .where(eq(questionBankQuestions.id, input.questionId)).limit(1);
      if (!rows[0]) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到題目' });

      const q = rows[0];
      const options: string[] = Array.isArray(q.options) ? q.options : JSON.parse(q.options as any);
      const optionLabels = ['A', 'B', 'C', 'D'];
      const optionsText = options.map((o, i) => `(${optionLabels[i]}) ${o}`).join('\n');

      const prompt = `你是一位專業的考試命題老師。請根據以下原題，出一道「變化題」。

【原題】
${q.question}

【選項】
${optionsText}

【正確答案】${optionLabels[q.correctIndex]}

【出題要求】
1. 保持相同的知識點和難度
2. 改變題目的數字、情境、問法或選項順序
3. 確保四個選項都合理，只有一個正確答案
4. 提供詳細解析

請輸出 JSON 格式。`;

      const result = await invokeLLM({
        messages: [{ role: "user", content: prompt }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "variation_question",
            strict: true,
            schema: {
              type: "object",
              properties: {
                question: { type: "string" },
                options: { type: "array", items: { type: "string" } },
                correctIndex: { type: "integer" },
                explanation: { type: "string" },
              },
              required: ["question", "options", "correctIndex", "explanation"],
              additionalProperties: false,
            },
          },
        },
      });

      const content = result.choices[0]?.message?.content;
      if (!content) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 生成失敗' });

      const parsed = JSON.parse(content);
      return {
        question: parsed.question as string,
        options: parsed.options as string[],
        correctIndex: parsed.correctIndex as number,
        explanation: parsed.explanation as string,
        originalQuestion: {
          question: q.question,
          options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        },
      };
    }),
};

// =============================================
// 學生路由
// =============================================
export const questionBankStudentRouter = {
  // 取得所有 published 題庫集（題庫書）清單
  getBooksWithSets: protectedProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.select({
        id: questionBankSets.id,
        title: questionBankSets.title,
        subject: questionBankSets.subject,
        examYear: questionBankSets.examYear,
        questionCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = ${questionBankSets.id} AND status = 'approved')`,
      })
        .from(questionBankSets)
        .where(eq(questionBankSets.status, 'published'))
        .orderBy(questionBankSets.title);
      return rows;
    }),

  // 取得已發布的系統題庫集（學生用）
  // - 不傳 bookId：回傳所有已發布且「未關聯任何書本」的題庫集（考古題庫用）
  // - 傳 bookId：回傳關聯到該書本的已發布題庫集（智能書本用）
  listPublishedSets: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(), // 不傳=考古題庫，傳=書本專屬
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      if (input?.bookId) {
        // 書本專屬：回傳關聯到該書本的已發布題庫集
        const rows = await db.select({
          id: questionBankSets.id,
          title: questionBankSets.title,
          subject: questionBankSets.subject,
          examYear: questionBankSets.examYear,
          examName: questionBankSets.examName,
          description: questionBankSets.description,
          questionCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = question_bank_sets.id AND status = 'approved' AND is_hidden = 0 AND (question_type = 'choice' OR question_type = 'unknown'))`,
        })
          .from(questionBankSets)
          .innerJoin(questionBankBookLinks, eq(questionBankBookLinks.bankSetId, questionBankSets.id))
          .where(and(
            eq(questionBankSets.status, 'published'),
            eq(questionBankBookLinks.bookId, input.bookId)
          ))
          .orderBy(desc(questionBankSets.examYear), questionBankSets.title);
        return rows;
      } else {
        // 考古題庫：回傳所有已發布且「未關聯任何書本」的題庫集
        const linkedSetIds = await db.select({ bankSetId: questionBankBookLinks.bankSetId })
          .from(questionBankBookLinks);
        const linkedIds = linkedSetIds.map(r => r.bankSetId);

        const baseQuery = db.select({
          id: questionBankSets.id,
          title: questionBankSets.title,
          subject: questionBankSets.subject,
          examYear: questionBankSets.examYear,
          examName: questionBankSets.examName,
          description: questionBankSets.description,
          questionCount: sql<number>`(SELECT COUNT(*) FROM question_bank_questions WHERE bank_set_id = question_bank_sets.id AND status = 'approved' AND is_hidden = 0 AND (question_type = 'choice' OR question_type = 'unknown'))`,
        })
          .from(questionBankSets)
          .where(eq(questionBankSets.status, 'published'))
          .orderBy(desc(questionBankSets.examYear), questionBankSets.title);

        const rows = await baseQuery;
        // 過濾掉關聯到書本的題庫集
        return linkedIds.length > 0
          ? rows.filter(r => !linkedIds.includes(r.id))
          : rows;
      }
    }),

  // 取得題庫集內的考試類別（依 sourceLabel 自動分組）
  getExamCategoriesBySet: protectedProcedure
    .input(z.object({ bankSetId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 取得所有 sourceLabel，在 JS 端提取考試名稱（去掉「第N題」後綴）
      const rows = await db.select({
        sourceLabel: questionBankQuestions.sourceLabel,
      })
        .from(questionBankQuestions)
        .where(and(
          eq(questionBankQuestions.bankSetId, input.bankSetId),
          eq(questionBankQuestions.status, 'approved'),
          eq(questionBankQuestions.isHidden, 0) // 排除隱藏題目
        ));
      // 提取考試名稱：去掉「 第N題」後綴，並按年度分組
      // 結構：{ year: string, exams: { examName: string, count: number }[] }
      const examNameMap = new Map<string, number>();
      let totalCount = 0;
      let nullCount = 0; // 沒有 sourceLabel 的題目數
      for (const r of rows) {
        const sl = (r.sourceLabel ?? '').trim();
        if (!sl) {
          nullCount++; // 計入 null 題數
          continue; // 跳過空的 sourceLabel
        }
        totalCount++; // 只計算有 sourceLabel 的題目
        // 去掉「 第N題」後綴，取考試名稱
        const examName = sl.replace(/\s*第\d+題$/, '').trim();
        if (!examName) continue;
        examNameMap.set(examName, (examNameMap.get(examName) ?? 0) + 1);
      }
      // 提取年度並分組
      const yearMap = new Map<string, { examName: string; count: number }[]>();
      for (const [examName, count] of examNameMap.entries()) {
        const yearMatch = examName.match(/^(\d+)/);
        const year = yearMatch ? yearMatch[1] : '其他';
        if (!yearMap.has(year)) yearMap.set(year, []);
        yearMap.get(year)!.push({ examName, count });
      }
      // 年度降序排列，同年度內按考試名稱升序
      const years = Array.from(yearMap.entries()).sort((a, b) => parseInt(b[0]) - parseInt(a[0]));
      for (const [, exams] of years) {
        exams.sort((a, b) => a.examName.localeCompare(b.examName, 'zh-TW'));
      }
      return {
        totalCount,
        nullCount, // 沒有 sourceLabel 的題目數（未分類）
        years: years.map(([year, exams]) => ({
          year,
          totalCount: exams.reduce((s, e) => s + e.count, 0),
          exams,
        })),
      };
    }),

  // 取得題庫集內指定類別的題目（供練習）
  getLinkedSets: protectedProcedure
    .input(z.object({
      bankSetId: z.number(),
      sourceLabel: z.string().nullable().optional(),
      examName: z.string().nullable().optional(), // 考試名稱（去掉第N題後綴）
      limit: z.number().default(999),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const conditions: any[] = [
        eq(questionBankQuestions.bankSetId, input.bankSetId),
        eq(questionBankQuestions.status, 'approved'),
        eq(questionBankQuestions.isHidden, 0), // 排除隱藏題目
      ];
      if (input.examName) {
        // 判斷是年度前綴（純數字）還是完整考試名稱
        const isYearOnly = /^\d+$/.test(input.examName);
        if (isYearOnly) {
          // 年度前綴：sourceLabel LIKE "114%"
          conditions.push(sql`${questionBankQuestions.sourceLabel} LIKE ${input.examName + '%'}`);
        } else {
          // 完整考試名稱：sourceLabel LIKE "114年初等考試 %"
          conditions.push(sql`${questionBankQuestions.sourceLabel} LIKE ${input.examName + ' %'}`);
        }
      } else if (input.sourceLabel !== undefined && input.sourceLabel !== null) {
        conditions.push(eq(questionBankQuestions.sourceLabel, input.sourceLabel));
      } else {
        // 沒有指定篩選時，排除 NULL/空字串 sourceLabel 的題目（避免顯示未分類的題目）
        conditions.push(sql`${questionBankQuestions.sourceLabel} IS NOT NULL AND ${questionBankQuestions.sourceLabel} != ''`);
      }
      // 練習時只顯示選擇題（排除申論題、判斷題），且排除含表格的題目
      conditions.push(
        sql`(${questionBankQuestions.questionType} = 'choice' OR ${questionBankQuestions.questionType} = 'unknown')`
      );
      conditions.push(eq(questionBankQuestions.hasTable, 0));
      const rows = await db.select().from(questionBankQuestions)
        .where(and(...conditions))
        .orderBy(questionBankQuestions.sortOrder, questionBankQuestions.questionNo)
        .limit(input.limit);
      return rows.map(q => {
        const options: string[] = Array.isArray(q.options) ? q.options as string[] : JSON.parse(q.options as any);
        const indexed = options.map((opt, i) => ({ opt, i }));
        for (let k = indexed.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          [indexed[k], indexed[j]] = [indexed[j], indexed[k]];
        }
        const shuffledOptions = indexed.map(x => x.opt);
        const shuffledCorrectIndex = indexed.findIndex(x => x.i === q.correctIndex);
        return {
          id: q.id,
          questionNo: q.questionNo,
          question: q.question,
          shuffledOptions,
          shuffledCorrectIndex,
          explanation: q.explanation,
          sourceLabel: q.sourceLabel,
        };
      });
    }),

  // 取得題庫集的題目（供練習，選項打亂）
  getQuestionsForPractice: protectedProcedure
    .input(z.object({
      bankSetId: z.number(),
      excludeIds: z.array(z.number()).default([]),
      limit: z.number().default(1),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      let query = db.select().from(questionBankQuestions)
        .where(and(
          eq(questionBankQuestions.bankSetId, input.bankSetId),
          eq(questionBankQuestions.status, 'approved'),
          eq(questionBankQuestions.isHidden, 0), // 排除隱藏題目
          input.excludeIds.length > 0
            ? ne(questionBankQuestions.id, input.excludeIds[0])
            : undefined
        ))
        .orderBy(sql`RAND()`)
        .limit(input.limit);

      const rows = await query;
      return rows.map(q => {
        const options: string[] = Array.isArray(q.options) ? q.options : JSON.parse(q.options as any);
        // 打亂選項
        const indexed = options.map((opt, i) => ({ opt, i }));
        for (let k = indexed.length - 1; k > 0; k--) {
          const j = Math.floor(Math.random() * (k + 1));
          [indexed[k], indexed[j]] = [indexed[j], indexed[k]];
        }
        const shuffledOptions = indexed.map(x => x.opt);
        const shuffledCorrectIndex = indexed.findIndex(x => x.i === q.correctIndex);
        return {
          id: q.id,
          questionNo: q.questionNo,
          question: q.question,
          shuffledOptions,
          shuffledCorrectIndex,
          explanation: q.explanation,
          sourceLabel: q.sourceLabel,
          sourcePage: q.sourcePage,
          pageImageUrl: q.pageImageUrl,
        };
      });
    }),

  // 記錄答題
  submitAnswer: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      shuffledOptions: z.array(z.string()),
      shuffledCorrectIndex: z.number(),
      userAnswer: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const isCorrect = input.userAnswer === input.shuffledCorrectIndex ? 1 : 0;
      await db.insert(questionBankPracticeRecords).values({
        userId: ctx.user.id,
        questionId: input.questionId,
        shuffledOptions: input.shuffledOptions,
        shuffledCorrectIndex: input.shuffledCorrectIndex,
        userAnswer: input.userAnswer,
        isCorrect,
        answeredAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      });
      return { isCorrect: isCorrect === 1 };
    }),
};
