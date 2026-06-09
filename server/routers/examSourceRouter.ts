import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { examSourceQuestions, pageAiResponseCache, examPracticeRecords, previewJobs } from "../../drizzle/schema";
import { eq, and, inArray, asc, sql } from "drizzle-orm";
import { invokeLLM } from "../_core/llm";
import crypto from "crypto";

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
                questionNo: q.questionNo, question: q.question,
                options: q.options, correctIndex: q.correctIndex,
                explanation: q.explanation, sourcePage: q.sourcePage,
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
            question: q.question,
            options: q.options,
            correctIndex: q.correctIndex,
            explanation: q.explanation,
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
});
