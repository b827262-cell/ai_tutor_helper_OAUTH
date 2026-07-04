import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { examSourceQuestions, pageAiResponseCache, examPracticeRecords, previewJobs, examSourceBookLinks, examSourceQuestionExcludes, smartBooks, smartBookChapters } from "../../drizzle/schema";
import { eq, and, inArray, notInArray, asc, desc, sql, ne } from "drizzle-orm";
import { invokeLLM } from "../_core/llm";
import crypto from "crypto";
import { cleanMarkdown, cleanMarkdownOption } from "../../shared/cleanMarkdown";

// ============================
// 解析 Markdown 中的考古題
// ============================

interface ParsedQuestion {
  examName: string;
  examYear: number | null;
  questionNo: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  sourcePage: number;
  sourceLabel: string;
}

/**
 * 用 AI 從一頁 Markdown 中解析出所有選擇題
 */
async function parseQuestionsFromMarkdown(
  markdown: string,
  page: number
): Promise<ParsedQuestion[]> {
  const prompt = `你是一位考古題解析助手。請從以下書本頁面的 Markdown 內容中，找出所有選擇題（有 (A)(B)(C)(D) 選項的題目），並以 JSON 格式輸出。

規則：
1. 只解析選擇題（有四個選項的），跳過申論題或計算題
2. 考試名稱從頁面標題或題目前的說明中提取（如「114年初等考試」）
3. 題號從「第X題」中提取
4. 選項文字去掉 (A)(B)(C)(D) 前綴，只保留內容
5. 正確答案從「答案：X」或「> 答案：X」中提取，轉換為 0-based 索引（A=0, B=1, C=2, D=3）
6. 解析從「解析：...」或「> 解析：...」中提取
7. sourceLabel 格式：「[考試名稱] 第[題號]題」
8. 「重要」：所有文字內容（題干、選項、解析）必須完全照抄原文，不得對數字、貨幣符號、數學運算符號（×，÷，＋，−，＝，$，％）做任何轉換或編碼處理，直接複製原始字符串

輸出格式（JSON array）：
[
  {
    "examName": "114年初等考試",
    "examYear": 114,
    "questionNo": 1,
    "question": "題幹文字",
    "options": ["選項A內容", "選項B內容", "選項C內容", "選項D內容"],
    "correctIndex": 0,
    "explanation": "解析文字（可為null）",
    "sourceLabel": "114年初等考試 第1題"
  }
]

如果頁面沒有選擇題，回傳空陣列 []。

以下是頁面內容（第${page}頁）：
${markdown}`;

  const result = await invokeLLM({
    messages: [{ role: "user", content: prompt }],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "parsed_questions",
        strict: true,
        schema: {
          type: "object",
          properties: {
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  examName: { type: "string" },
                  examYear: { type: ["integer", "null"] },
                  questionNo: { type: "integer" },
                  question: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctIndex: { type: "integer" },
                  explanation: { type: ["string", "null"] },
                  sourceLabel: { type: "string" },
                },
                required: ["examName", "examYear", "questionNo", "question", "options", "correctIndex", "explanation", "sourceLabel"],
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

  const content = result.choices[0]?.message?.content;
  if (!content) return [];

  try {
    const parsed = JSON.parse(content);
    return (parsed.questions || []).map((q: any) => ({
      ...q,
      sourcePage: page,
    }));
  } catch {
    return [];
  }
}

// ============================
// Router
// ============================

export const examSourceAdminRouter = router({
  /**
   * 開始解析考古題（非同步 job 模式）
   */
  startParseJob: adminProcedure
    .input(z.object({
      bookId: z.number(),
      pageStart: z.number().optional(),
      pageEnd: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const jobId = `exam-parse-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await db.insert(previewJobs).values({
        id: jobId,
        status: 'pending',
        inputJson: JSON.stringify(input),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      return { jobId };
    }),

  /**
   * 查詢解析進度（輪詢時執行實際工作）
   */
  getParseJobStatus: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const rows = await db.select().from(previewJobs).where(eq(previewJobs.id, input.jobId)).limit(1);
      const job = rows[0];
      if (!job) return { status: 'error' as const, error: '找不到任務' };
      if (job.status === 'done') {
        const result = job.resultJson ? JSON.parse(job.resultJson) : null;
        return { status: 'done' as const, result, progress: job.progress || '' };
      }
      if (job.status === 'error') return { status: 'error' as const, error: job.errorMsg || '未知錯誤' };

      // pending/running 時在這個 request 裡執行工作
      if ((job.status === 'pending' || job.status === 'running') && job.inputJson) {
        let jobInput: any;
        try { jobInput = JSON.parse(job.inputJson); } catch { return { status: 'running' as const, progress: '解析中...' }; }

        // 防止 race condition：只有 pending 狀態才切換為 running
        if (job.status === 'pending') {
          const updateResult = await db.update(previewJobs)
            .set({ status: 'running', progress: '正在準備...', updatedAt: Date.now() })
            .where(and(eq(previewJobs.id, input.jobId), eq(previewJobs.status, 'pending')));
          const affected = (updateResult as any)?.[0]?.affectedRows ?? 1;
          if (affected === 0) return { status: 'running' as const, progress: '正在準備...' };
        } else {
          // running 狀態：回傳目前進度
          return { status: 'running' as const, progress: job.progress || '解析中...' };
        }

        // 執行實際解析
        try {
          const { bookId, pageStart, pageEnd } = jobInput;
          const pages = await db
            .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
            .from(pageAiResponseCache)
            .where(and(
              eq(pageAiResponseCache.bookId, bookId),
              eq(pageAiResponseCache.questionType, "page_markdown"),
            ))
            .orderBy(asc(pageAiResponseCache.page));

          const filteredPages = pages.filter((p: any) => {
            if (pageStart && p.page < pageStart) return false;
            if (pageEnd && p.page > pageEnd) return false;
            return true;
          });

          const totalPages = filteredPages.length;
          let totalParsed = 0;
          let totalInserted = 0;
          let totalDuplicate = 0;

          for (let i = 0; i < filteredPages.length; i++) {
            const pageData = filteredPages[i];
            await db.update(previewJobs)
              .set({ progress: `解析中：${i + 1} / ${totalPages} 頁`, updatedAt: Date.now() })
              .where(eq(previewJobs.id, input.jobId));

            const questions = await parseQuestionsFromMarkdown(pageData.response, pageData.page);

            for (const q of questions) {
              const hashInput = `${bookId}:${q.question}:${q.options.join("|")}`;
              const contentHash = crypto.createHash("sha256").update(hashInput).digest("hex");
              const existing = await db
                .select({ id: examSourceQuestions.id })
                .from(examSourceQuestions)
                .where(eq(examSourceQuestions.contentHash, contentHash))
                .limit(1);
              if (existing.length > 0) { totalDuplicate++; continue; }
              await db.insert(examSourceQuestions).values({
                bookId, examName: q.examName, examYear: q.examYear,
                questionNo: q.questionNo,
                question: cleanMarkdown(q.question),
                options: (q.options as string[]).map(opt => cleanMarkdownOption(opt)),
                correctIndex: q.correctIndex,
                explanation: q.explanation ? cleanMarkdown(q.explanation) : null,
                sourcePage: q.sourcePage,
                sourceLabel: q.sourceLabel, status: "pending", contentHash,
              });
              totalInserted++;
            }
            totalParsed += questions.length;
          }

          const result = { pagesProcessed: filteredPages.length, totalParsed, totalInserted, totalDuplicate };
          await db.update(previewJobs)
            .set({ status: 'done', progress: `完成！處理 ${filteredPages.length} 頁，新增 ${totalInserted} 題`, resultJson: JSON.stringify(result), updatedAt: Date.now() })
            .where(eq(previewJobs.id, input.jobId));
          return { status: 'done' as const, result, progress: `完成！處理 ${filteredPages.length} 頁，新增 ${totalInserted} 題` };
        } catch (err: any) {
          await db.update(previewJobs)
            .set({ status: 'error', errorMsg: err.message || '未知錯誤', updatedAt: Date.now() })
            .where(eq(previewJobs.id, input.jobId));
          return { status: 'error' as const, error: err.message || '未知錯誤' };
        }
      }
      return { status: 'running' as const, progress: job.progress || '解析中...' };
    }),

  /**
   * 解析書本某頁範圍的 Markdown，提取考古題（舊版，保留相容）
   */
  parseFromMarkdown: adminProcedure
    .input(z.object({
      bookId: z.number(),
      pageStart: z.number().optional(),
      pageEnd: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const { bookId, pageStart, pageEnd } = input;
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      const pages = await db
        .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
        .from(pageAiResponseCache)
        .where(and(
          eq(pageAiResponseCache.bookId, bookId),
          eq(pageAiResponseCache.questionType, "page_markdown"),
        ))
        .orderBy(asc(pageAiResponseCache.page));

      const filteredPages = pages.filter(p => {
        if (pageStart && p.page < pageStart) return false;
        if (pageEnd && p.page > pageEnd) return false;
        return true;
      });

      let totalParsed = 0;
      let totalInserted = 0;
      let totalDuplicate = 0;

      for (const pageData of filteredPages) {
        const questions = await parseQuestionsFromMarkdown(pageData.response, pageData.page);

        for (const q of questions) {
          const hashInput = `${bookId}:${q.question}:${q.options.join("|")}`;
          const contentHash = crypto.createHash("sha256").update(hashInput).digest("hex");

          const existing = await db
            .select({ id: examSourceQuestions.id })
            .from(examSourceQuestions)
            .where(eq(examSourceQuestions.contentHash, contentHash))
            .limit(1);

          if (existing.length > 0) {
            totalDuplicate++;
            continue;
          }

          await db.insert(examSourceQuestions).values({
            bookId,
            examName: q.examName,
            examYear: q.examYear,
            questionNo: q.questionNo,
            question: cleanMarkdown(q.question),
            options: (q.options as string[]).map(opt => cleanMarkdownOption(opt)),
            correctIndex: q.correctIndex,
            explanation: q.explanation ? cleanMarkdown(q.explanation) : null,
            sourcePage: q.sourcePage,
            sourceLabel: q.sourceLabel,
            status: "pending",
            contentHash,
          });

          totalInserted++;
        }
        totalParsed += questions.length;
      }

      return {
        pagesProcessed: filteredPages.length,
        totalParsed,
        totalInserted,
        totalDuplicate,
      };
    }),

  /**
   * 取得書本的考古題類別列表（用於篩選下拉）
   */
  getExamNames: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const rows = await db
        .selectDistinct({ examName: examSourceQuestions.examName })
        .from(examSourceQuestions)
        .where(eq(examSourceQuestions.bookId, input.bookId))
        .orderBy(asc(examSourceQuestions.examName));
      return rows.map(r => r.examName).filter(Boolean);
    }),

  /**
   * 取得書本的考古題列表（含分頁和篩選）
   */
  listQuestions: adminProcedure
    .input(z.object({
      bookId: z.number(),
      status: z.enum(["pending", "approved", "rejected", "all"]).default("all"),
      page: z.number().default(1),
      pageSize: z.number().default(20),
      examName: z.string().optional(), // 考試類別篩選
    }))
    .query(async ({ input }) => {
      const { bookId, status, page, pageSize, examName } = input;
      const offset = (page - 1) * pageSize;
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      const conditions = [eq(examSourceQuestions.bookId, bookId)];
      if (status !== "all") {
        conditions.push(eq(examSourceQuestions.status, status));
      }
      if (examName) {
        conditions.push(eq(examSourceQuestions.examName, examName));
      }

      const [questions, countResult] = await Promise.all([
        db
          .select()
          .from(examSourceQuestions)
          .where(and(...conditions))
          .orderBy(asc(examSourceQuestions.examName), asc(examSourceQuestions.sourcePage), asc(examSourceQuestions.questionNo))
          .limit(pageSize)
          .offset(offset),
        db
          .select({ count: sql<number>`COUNT(*)` })
          .from(examSourceQuestions)
          .where(and(...conditions)),
      ]);

      return {
        questions,
        total: Number(countResult[0]?.count ?? 0),
        page,
        pageSize,
      };
    }),

  /**
   * 審核單題（通過/拒絕）
   */
  reviewQuestion: adminProcedure
    .input(z.object({
      questionId: z.number(),
      status: z.enum(["approved", "rejected"]),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      await db
        .update(examSourceQuestions)
        .set({
          status: input.status,
          reviewNote: input.reviewNote,
          reviewedBy: ctx.user.id,
          reviewedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        })
        .where(eq(examSourceQuestions.id, input.questionId));
      return { success: true };
    }),

  /**
   * 批次審核（通過/拒絕）
   */
  batchReview: adminProcedure
    .input(z.object({
      questionIds: z.array(z.number()),
      status: z.enum(["approved", "rejected"]),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      await db
        .update(examSourceQuestions)
        .set({
          status: input.status,
          reviewNote: input.reviewNote,
          reviewedBy: ctx.user.id,
          reviewedAt: new Date().toISOString().slice(0, 19).replace("T", " "),
        })
        .where(inArray(examSourceQuestions.id, input.questionIds));
      return { success: true, count: input.questionIds.length };
    }),

  /**
   * 編輯題目（修正解析錯誤）
   */
  updateQuestion: adminProcedure
    .input(z.object({
      questionId: z.number(),
      question: z.string().optional(),
      options: z.array(z.string()).optional(),
      correctIndex: z.number().optional(),
      explanation: z.string().optional(),
      examName: z.string().optional(),
      sourceLabel: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const { questionId, ...updates } = input;
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const updateData: any = {};
      if (updates.question !== undefined) updateData.question = updates.question;
      if (updates.options !== undefined) updateData.options = updates.options;
      if (updates.correctIndex !== undefined) updateData.correctIndex = updates.correctIndex;
      if (updates.explanation !== undefined) updateData.explanation = updates.explanation;
      if (updates.examName !== undefined) updateData.examName = updates.examName;
      if (updates.sourceLabel !== undefined) updateData.sourceLabel = updates.sourceLabel;

      await db
        .update(examSourceQuestions)
        .set(updateData)
        .where(eq(examSourceQuestions.id, questionId));
      return { success: true };
    }),

  /**
   * 刪除題目
   */
  deleteQuestion: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      await db
        .delete(examSourceQuestions)
        .where(eq(examSourceQuestions.id, input.questionId));
      return { success: true };
    }),

  /**
   * 批次刪除題目
   */
  batchDelete: adminProcedure
    .input(z.object({ questionIds: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      await db
        .delete(examSourceQuestions)
        .where(inArray(examSourceQuestions.id, input.questionIds));
      return { success: true, count: input.questionIds.length };
    }),

  /**
   * 全部刪除（依筛選條件）
   */
  deleteAllByFilter: adminProcedure
    .input(z.object({
      bookId: z.number(),
      status: z.enum(["pending", "approved", "rejected", "all"]).default("all"),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const conditions = [eq(examSourceQuestions.bookId, input.bookId)];
      if (input.status !== "all") {
        conditions.push(eq(examSourceQuestions.status, input.status));
      }
      await db.delete(examSourceQuestions).where(and(...conditions));
      return { success: true };
    }),

  /**
   * 一口氣通過所有符合篩選條件的題目
   */
  approveAllByFilter: adminProcedure
    .input(z.object({
      bookId: z.number(),
      status: z.enum(["pending", "approved", "rejected", "all"]).default("pending"),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const conditions = [eq(examSourceQuestions.bookId, input.bookId)];
      if (input.status !== "all") {
        conditions.push(eq(examSourceQuestions.status, input.status));
      }
      await db.update(examSourceQuestions)
        .set({ status: "approved" })
        .where(and(...conditions));
      return { success: true };
    }),

  /**
   * 取得書本考古題統計
   */
  getStats: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const stats = await db
        .select({
          status: examSourceQuestions.status,
          count: sql<number>`COUNT(*)`,
        })
        .from(examSourceQuestions)
        .where(eq(examSourceQuestions.bookId, input.bookId))
        .groupBy(examSourceQuestions.status);

      const result = { pending: 0, approved: 0, rejected: 0, total: 0 };
      for (const row of stats) {
        const cnt = Number(row.count);
        result[row.status as keyof typeof result] = cnt;
        result.total += cnt;
      }
      return result;
    }),

  /**
   * 取得書本的跨書關聯設定（sourceBookId → [targetBookIds]）
   */
  getBookLinks: adminProcedure
    .input(z.object({ sourceBookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const links = await db
        .select()
        .from(examSourceBookLinks)
        .where(eq(examSourceBookLinks.sourceBookId, input.sourceBookId))
        .orderBy(asc(examSourceBookLinks.id));
      return links; // [{id, sourceBookId, targetBookId, createdAt}]
    }),

  /**
   * 設定書本的跨書關聯（覆蓋式：先刪後插）
   * 同時清除被移除關聯的排除記錄
   */
  setBookLinks: adminProcedure
    .input(z.object({
      sourceBookId: z.number(),
      targetBookIds: z.array(z.number()), // 新的關聯目標書本 IDs
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const { sourceBookId, targetBookIds } = input;

      // 取得現有關聯
      const existing = await db
        .select()
        .from(examSourceBookLinks)
        .where(eq(examSourceBookLinks.sourceBookId, sourceBookId));

      const existingTargetIds = existing.map(l => l.targetBookId);
      const toAdd = targetBookIds.filter(id => !existingTargetIds.includes(id));
      const toRemove = existing.filter(l => !targetBookIds.includes(l.targetBookId));

      // 刪除被移除的關聯（及其排除記錄）
      for (const link of toRemove) {
        await db.delete(examSourceQuestionExcludes).where(eq(examSourceQuestionExcludes.linkId, link.id));
        await db.delete(examSourceBookLinks).where(eq(examSourceBookLinks.id, link.id));
      }

      // 新增新的關聯
      for (const targetBookId of toAdd) {
        await db.insert(examSourceBookLinks).values({
          sourceBookId,
          targetBookId,
          createdAt: Date.now(),
        });
      }

      return { success: true, added: toAdd.length, removed: toRemove.length };
    }),

  /**
   * 取得某個關聯中被排除的題目 IDs
   */
  getQuestionExcludes: adminProcedure
    .input(z.object({ linkId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const rows = await db
        .select({ questionId: examSourceQuestionExcludes.questionId })
        .from(examSourceQuestionExcludes)
        .where(eq(examSourceQuestionExcludes.linkId, input.linkId));
      return rows.map(r => r.questionId);
    }),

  /**
   * 設定某個關聯中排除的題目（覆蓋式）
   */
  setQuestionExcludes: adminProcedure
    .input(z.object({
      linkId: z.number(),
      excludedQuestionIds: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const { linkId, excludedQuestionIds } = input;

      // 先清除現有排除記錄
      await db.delete(examSourceQuestionExcludes).where(eq(examSourceQuestionExcludes.linkId, linkId));

      // 重新插入
      if (excludedQuestionIds.length > 0) {
        await db.insert(examSourceQuestionExcludes).values(
          excludedQuestionIds.map(questionId => ({
            linkId,
            questionId,
            createdAt: Date.now(),
          }))
        );
      }

      return { success: true, count: excludedQuestionIds.length };
    }),
  // ===== 預覽 MD 清洗效果（前 N 題）=====
  previewClean: adminProcedure
    .input(z.object({ bookId: z.number(), limit: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error('DB connection failed');
      const { bookId, limit = 20 } = input;
      const questions = await db
        .select({
          id: examSourceQuestions.id,
          question: examSourceQuestions.question,
          options: examSourceQuestions.options,
          explanation: examSourceQuestions.explanation,
          examName: examSourceQuestions.examName,
          questionNo: examSourceQuestions.questionNo,
        })
        .from(examSourceQuestions)
        .where(eq(examSourceQuestions.bookId, bookId))
        .orderBy(asc(examSourceQuestions.examName), asc(examSourceQuestions.questionNo))
        .limit(limit);
      // 另外查詢總題數
      const [totalRow] = await db
        .select({ count: sql<number>`count(*)` })
        .from(examSourceQuestions)
        .where(eq(examSourceQuestions.bookId, bookId));
      const total = Number(totalRow?.count ?? 0);
      const items = questions.map(q => {
        let opts: string[];
        try {
          opts = typeof q.options === 'string' ? JSON.parse(q.options) : (q.options as string[]) ?? [];
        } catch { opts = []; }
        const cleanedOpts = opts.map(o => cleanMarkdownOption(o));
        const cleanedQ = cleanMarkdown(q.question ?? '');
        const cleanedExp = cleanMarkdown(q.explanation ?? '');
        return {
          id: q.id,
          examName: q.examName,
          questionNo: q.questionNo,
          original: { question: q.question ?? '', options: opts, explanation: q.explanation ?? '' },
          cleaned: { question: cleanedQ, options: cleanedOpts, explanation: cleanedExp },
          hasChanges:
            cleanedQ !== (q.question ?? '') ||
            cleanedOpts.some((o, i) => o !== opts[i]) ||
            cleanedExp !== (q.explanation ?? ''),
        };
      });
      return { total, items };
    }),
  // ===== 套用 MD 清洗到資料庫 =====
  applyClean: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error('DB connection failed');
      const questions = await db
        .select({
          id: examSourceQuestions.id,
          question: examSourceQuestions.question,
          options: examSourceQuestions.options,
          explanation: examSourceQuestions.explanation,
        })
        .from(examSourceQuestions)
        .where(eq(examSourceQuestions.bookId, input.bookId));
      let updatedCount = 0;
      for (const q of questions) {
        let opts: string[];
        try {
          opts = typeof q.options === 'string' ? JSON.parse(q.options) : (q.options as string[]) ?? [];
        } catch { opts = []; }
        const cleanedQ = cleanMarkdown(q.question ?? '');
        const cleanedOpts = opts.map(o => cleanMarkdownOption(o));
        const cleanedExp = cleanMarkdown(q.explanation ?? '');
        const changed =
          cleanedQ !== (q.question ?? '') ||
          cleanedOpts.some((o, i) => o !== opts[i]) ||
          cleanedExp !== (q.explanation ?? '');
        if (changed) {
          await db.update(examSourceQuestions)
            .set({ question: cleanedQ, options: JSON.stringify(cleanedOpts), explanation: cleanedExp || null })
            .where(eq(examSourceQuestions.id, q.id));
          updatedCount++;
        }
      }
            return { total: questions.length, updated: updatedCount };
    }),

  /**
   * AI 自動關聯章節
   * 根據考古題內容，自動判斷最適合的書本章節，批次更新 chapterId
   */
  autoAssignChapters: adminProcedure
    .input(z.object({
      bookId: z.number(),
      batchSize: z.number().default(20),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      const unassigned = await db
        .select({
          id: examSourceQuestions.id,
          question: examSourceQuestions.question,
          examName: examSourceQuestions.examName,
          questionNo: examSourceQuestions.questionNo,
          sourceLabel: examSourceQuestions.sourceLabel,
        })
        .from(examSourceQuestions)
        .where(and(
          eq(examSourceQuestions.bookId, input.bookId),
          eq(examSourceQuestions.status, 'approved'),
          sql`${examSourceQuestions.chapterId} IS NULL`,
        ))
        .limit(500);

      if (unassigned.length === 0) {
        return { assigned: 0, total: 0, message: '所有考古題已經關聯章節' };
      }

      const chapters = await db
        .select({
          id: smartBookChapters.id,
          title: smartBookChapters.title,
          chapterNumber: smartBookChapters.chapterNumber,
        })
        .from(smartBookChapters)
        .where(and(
          eq(smartBookChapters.bookId, input.bookId),
          eq(smartBookChapters.isEnabled, 1),
          sql`${smartBookChapters.parentChapterId} IS NULL`,
        ))
        .orderBy(asc(smartBookChapters.sortOrder));

      if (chapters.length === 0) {
        return { assigned: 0, total: unassigned.length, message: '書本無章節資料' };
      }

      const chapterList = chapters.map(c => `${c.id}: ${c.title}`).join('\n');
      let assigned = 0;
      const batchSize = Math.min(input.batchSize, 30);

      for (let i = 0; i < unassigned.length; i += batchSize) {
        const batch = unassigned.slice(i, i + batchSize);
        const questionList = batch.map((q, idx) =>
          `[${idx}] ${q.sourceLabel || q.examName} - ${q.question.substring(0, 100)}`
        ).join('\n');

        const prompt = `以下是一本會計學書的章節列表：\n${chapterList}\n\n請將以下考古題分配到最適合的章節。根據題目內容判斷考的是哪個章節的知識點。\n考古題：\n${questionList}\n\n請回傳 JSON 格式：\n{\n  "assignments": [\n    { "index": 0, "chapterId": 123 },\n    { "index": 1, "chapterId": 456 }\n  ]\n}\n只回傳 JSON，不要其他文字。`;

        try {
          const resp = await invokeLLM({
            messages: [
              { role: 'system', content: '你是會計學考試專家，會將考古題正確分配到對應章節。' },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
          });

          const content = resp.choices[0]?.message?.content ?? '{}';
          const parsed = JSON.parse(content) as { assignments: Array<{ index: number; chapterId: number }> };

          for (const assignment of parsed.assignments ?? []) {
            const q = batch[assignment.index];
            if (!q) continue;
            const chapter = chapters.find(c => c.id === assignment.chapterId);
            if (!chapter) continue;
            await db
              .update(examSourceQuestions)
              .set({ chapterId: assignment.chapterId })
              .where(eq(examSourceQuestions.id, q.id));
            assigned++;
          }
        } catch (err) {
          console.error('[autoAssignChapters] batch error:', err);
        }
      }

      return { assigned, total: unassigned.length, message: `已將 ${assigned}/${unassigned.length} 道考古題關聯章節` };
    }),

  /**
   * 取得 AI 自動關聯章節的進度
   */
  getAutoAssignProgress: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      const [totalRow] = await db
        .select({ count: sql<number>`count(*)` })
        .from(examSourceQuestions)
        .where(and(
          eq(examSourceQuestions.bookId, input.bookId),
          eq(examSourceQuestions.status, 'approved'),
        ));

      const [assignedRow] = await db
        .select({ count: sql<number>`count(*)` })
        .from(examSourceQuestions)
        .where(and(
          eq(examSourceQuestions.bookId, input.bookId),
          eq(examSourceQuestions.status, 'approved'),
          sql`${examSourceQuestions.chapterId} IS NOT NULL`,
        ));

      return {
        total: Number(totalRow?.count ?? 0),
        assigned: Number(assignedRow?.count ?? 0),
      };
    }),

});
// 學生端 router
export const examSourceStudentRouter = router({
  /**
   * 取得書本已審核通過的考古題（用於活題練習）
   */
  getApprovedQuestions: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
      limit: z.number().default(10),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      const conditions: any[] = [
        eq(examSourceQuestions.bookId, input.bookId),
        eq(examSourceQuestions.status, "approved"),
      ];
      if (input.chapterId) {
        conditions.push(eq(examSourceQuestions.chapterId, input.chapterId));
      }

      const questions = await db
        .select()
        .from(examSourceQuestions)
        .where(and(...conditions))
        .orderBy(sql`RAND()`)
        .limit(input.limit);

      return questions;
    }),

  /**
   * 取得已審核通過的考古題（全部，選項已在後端打亂）
   */
  listApproved: protectedProcedure
    .input(z.object({
      bookId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      const questions = await db
        .select()
        .from(examSourceQuestions)
        .where(and(
          eq(examSourceQuestions.bookId, input.bookId),
          eq(examSourceQuestions.status, "approved"),
        ))
        .orderBy(examSourceQuestions.id);

      // 對每題的選項進行 Fisher-Yates shuffle，同時更新 correctIndex
      const shuffled = questions.map((q) => {
        let opts: string[];
        try {
          opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options as string[];
        } catch { return q; }
        if (!Array.isArray(opts) || opts.length === 0) return q;
        const correctAnswer = opts[q.correctIndex ?? 0];
        const arr = [...opts];
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        const newCorrectIndex = arr.indexOf(correctAnswer);
        return { ...q, options: arr, correctIndex: newCorrectIndex };
      });

      return { questions: shuffled, total: shuffled.length };
    }),

  /**
   * 記錄答題紀錄
   */
  recordPractice: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      selectedIndex: z.number(),
      isCorrect: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");
      await db.insert(examPracticeRecords).values({
        userId: ctx.user.id,
        questionId: input.questionId,
        selectedIndex: input.selectedIndex,
        isCorrect: input.isCorrect ? 1 : 0,
        createdAt: Date.now(),
      });
      return { ok: true };
    }),

  /**
   * 取得某本書關聯的所有考古題來源書本（用於前台挑書）
   * targetBookId → [關聯的考古題來源書本]
   */
  listLinkedBooks: protectedProcedure
    .input(z.object({ targetBookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      // 找出所有關聯到此書的考古題來源書本
      const links = await db
        .select({
          linkId: examSourceBookLinks.id,
          sourceBookId: examSourceBookLinks.sourceBookId,
        })
        .from(examSourceBookLinks)
        .where(eq(examSourceBookLinks.targetBookId, input.targetBookId));

      if (links.length === 0) return [];

      // 取得來源書本資訊
      const sourceBookIds = links.map(l => l.sourceBookId);
      const books = await db
        .select({ id: smartBooks.id, title: smartBooks.title, coverImageUrl: smartBooks.coverImageUrl })
        .from(smartBooks)
        .where(inArray(smartBooks.id, sourceBookIds));

      // 計算每本書的可用題數（已審核通過 - 排除的題目）
      const result = await Promise.all(links.map(async (link) => {
        const book = books.find(b => b.id === link.sourceBookId);
        if (!book) return null;

        // 取得排除的題目數
        const excludeCount = await db
          .select({ count: sql<number>`COUNT(*)` })
          .from(examSourceQuestionExcludes)
          .where(eq(examSourceQuestionExcludes.linkId, link.linkId));

        // 取得該來源書本的已審核題目數
        const totalCount = await db
          .select({ count: sql<number>`COUNT(*)` })
          .from(examSourceQuestions)
          .where(and(
            eq(examSourceQuestions.bookId, link.sourceBookId),
            eq(examSourceQuestions.status, "approved"),
          ));

        const total = Number(totalCount[0]?.count ?? 0);
        const excluded = Number(excludeCount[0]?.count ?? 0);

        return {
          linkId: link.linkId,
          sourceBookId: link.sourceBookId,
          sourceBookTitle: book.title,
          sourceBookCover: book.coverImageUrl,
          availableCount: total - excluded,
          totalCount: total,
          excludedCount: excluded,
        };
      }));

      return result.filter(Boolean);
    }),

  /**
   * 取得某本書關聯的所有已審核考古題（排除被排除的題目）
   * 選項已在後端打亂
   */
  listLinkedApproved: protectedProcedure
    .input(z.object({
      targetBookId: z.number(),
      sourceBookId: z.number(), // 指定考古題來源書本
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("DB connection failed");

      // 找到關聯記錄
      const links = await db
        .select()
        .from(examSourceBookLinks)
        .where(and(
          eq(examSourceBookLinks.sourceBookId, input.sourceBookId),
          eq(examSourceBookLinks.targetBookId, input.targetBookId),
        ))
        .limit(1);

      if (links.length === 0) return { questions: [], total: 0 };
      const link = links[0];

      // 取得排除的題目 IDs
      const excludeRows = await db
        .select({ questionId: examSourceQuestionExcludes.questionId })
        .from(examSourceQuestionExcludes)
        .where(eq(examSourceQuestionExcludes.linkId, link.id));
      const excludedIds = excludeRows.map(r => r.questionId);

      // 取得已審核的題目（排除被排除的）
      let conditions: any[] = [
        eq(examSourceQuestions.bookId, input.sourceBookId),
        eq(examSourceQuestions.status, "approved"),
      ];
      if (excludedIds.length > 0) {
        conditions.push(notInArray(examSourceQuestions.id, excludedIds));
      }

      const questions = await db
        .select()
        .from(examSourceQuestions)
        .where(and(...conditions))
        .orderBy(asc(examSourceQuestions.examName), asc(examSourceQuestions.questionNo));

      // 選項打亂
      const shuffled = questions.map((q) => {
        let opts: string[];
        try {
          opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options as string[];
        } catch { return q; }
        if (!Array.isArray(opts) || opts.length === 0) return q;
        const correctAnswer = opts[q.correctIndex ?? 0];
        const arr = [...opts];
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        const newCorrectIndex = arr.indexOf(correctAnswer);
        return { ...q, options: arr, correctIndex: newCorrectIndex };
      });

      // 取得來源書本標題
      const sourceBook = await db
        .select({ title: smartBooks.title })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.sourceBookId))
        .limit(1);
      return { questions: shuffled, total: shuffled.length, sourceTitle: sourceBook[0]?.title ?? '' };
    }),

  // ============================
  // 隨機出考古題變化題（AI 對話用）
  // ============================
  generateExamVariation: protectedProcedure.input(z.object({
    bookId: z.number(), // 目前閱讀的書本 ID（targetBook）
    excludeQuestionIds: z.array(z.number()).optional(), // 排除已出過的題目 ID
  })).mutation(async ({ input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 1. 找出以此書為 targetBookId 的關聯考古題書本
    const bookLinks = await db
      .select({ sourceBookId: examSourceBookLinks.sourceBookId })
      .from(examSourceBookLinks)
      .where(eq(examSourceBookLinks.targetBookId, input.bookId));

    let sourceBookIds = bookLinks.map(l => l.sourceBookId);
    // 若無關聯書本，嘗試直接用此書自身的考古題
    if (sourceBookIds.length === 0) {
      sourceBookIds = [input.bookId];
    }

    // 2. 從關聯書本中隨機抽取 1 道 approved 考古題
    let conditions: any[] = [
      inArray(examSourceQuestions.bookId, sourceBookIds),
      eq(examSourceQuestions.status, "approved"),
    ];
    if (input.excludeQuestionIds && input.excludeQuestionIds.length > 0) {
      conditions.push(notInArray(examSourceQuestions.id, input.excludeQuestionIds));
    }

    const allQuestions = await db
      .select()
      .from(examSourceQuestions)
      .where(and(...conditions));

    if (allQuestions.length === 0) {
      throw new TRPCError({ code: "NOT_FOUND", message: "找不到可用的考古題，請先匯入並審核考古題" });
    }

    // 隨機抽 1 道
    const randomIdx = Math.floor(Math.random() * allQuestions.length);
    const sourceQ = allQuestions[randomIdx];

    // 3. 解析選項
    let sourceOptions: string[];
    try {
      sourceOptions = typeof sourceQ.options === 'string' ? JSON.parse(sourceQ.options) : sourceQ.options as string[];
    } catch {
      sourceOptions = [];
    }
    const correctAnswer = sourceOptions[sourceQ.correctIndex ?? 0];

    // 4. AI 即時生成變化題
    const optionLines = sourceOptions.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('\n');
    const prompt = `你是一位專業的會計學命題老師。請根據以下原題，出一道「變化題」（改變數字、情境或問法，但考查相同知識點）。

【原題】
題目：${sourceQ.question}
選項：
${optionLines}
正確答案：${String.fromCharCode(65 + (sourceQ.correctIndex ?? 0))}. ${correctAnswer}
解析：${sourceQ.explanation || '（無解析）'}

請輸出 JSON 格式（不要有其他文字）：
{
  "question": "變化題題幹",
  "options": ["A選項內容", "B選項內容", "C選項內容", "D選項內容"],
  "correctIndex": 0,
  "explanation": "詳細解析（說明解題步驟和關鍵概念）"
}`;

    const response = await invokeLLM({
      messages: [
        { role: "system", content: "你是專業的會計學命題老師，只輸出 JSON，不要有其他文字。" },
        { role: "user", content: prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "exam_variation",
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

    const content = response?.choices?.[0]?.message?.content;
    if (!content) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 生成失敗" });

    let variation: { question: string; options: string[]; correctIndex: number; explanation: string };
    try {
      variation = JSON.parse(content);
    } catch {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 回傳格式錯誤" });
    }

    return {
      sourceQuestionId: sourceQ.id,
      sourceLabel: sourceQ.sourceLabel ?? `${sourceQ.examName} 第${sourceQ.questionNo}題`,
      question: variation.question,
      options: variation.options,
      correctIndex: variation.correctIndex,
      explanation: variation.explanation,
    };
  }),

});
