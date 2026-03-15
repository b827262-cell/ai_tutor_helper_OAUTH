/**
 * realExamRouter.ts
 * 真實考古題：從考古題素材（sourceType='exam'）自動提取原始題目，供學生練習
 * 支援自動判斷題型（選擇題/申論題）
 */
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { eq, and, inArray, desc, asc, sql, like, or } from 'drizzle-orm';
import { router, protectedProcedure, adminProcedure } from '../_core/trpc';
import { getDb } from '../db';
import {
  aiQuestionSources,
  realExamQuestions,
  realExamAttempts,
} from '../../drizzle/schema';
import { invokeLLM } from '../_core/llm';
import { notifyOwner } from '../_core/notification';
import { execFile } from 'child_process';
import { writeFileSync, unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// ==================== 管理員端 ====================
export const realExamAdminRouter = router({
  // 取得考古題素材清單（sourceType='exam'）
  listSources: adminProcedure
    .input(z.object({
      keyword: z.string().optional(),
      year: z.string().optional(),
      category: z.string().optional(),
      status: z.string().optional(),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { sources: [], total: 0 };
      const conditions: any[] = [eq(aiQuestionSources.sourceType, 'exam')];
      if (input?.keyword) {
        conditions.push(or(
          like(aiQuestionSources.title, `%${input.keyword}%`),
          like(aiQuestionSources.examGroup, `%${input.keyword}%`),
        ));
      }
      if (input?.year) conditions.push(eq(aiQuestionSources.year, input.year));
      if (input?.category) conditions.push(eq(aiQuestionSources.category, input.category));
      if (input?.status) conditions.push(eq(aiQuestionSources.status, input.status as any));

      const sources = await db.select({
        id: aiQuestionSources.id,
        title: aiQuestionSources.title,
        category: aiQuestionSources.category,
        year: aiQuestionSources.year,
        examGroup: aiQuestionSources.examGroup,
        fileUrl: aiQuestionSources.fileUrl,
        fileType: aiQuestionSources.fileType,
        status: aiQuestionSources.status,
        isPublished: aiQuestionSources.isPublished,
        createdAt: aiQuestionSources.createdAt,
      }).from(aiQuestionSources)
        .where(and(...conditions))
        .orderBy(desc(aiQuestionSources.createdAt))
        .limit(input?.limit || 50)
        .offset(input?.offset || 0);

      // 取得每個素材已提取的題目數量
      const sourceIds = sources.map(s => s.id);
      let countMap = new Map<number, { mc: number; essay: number }>();
      if (sourceIds.length > 0) {
        const counts = await db.select({
          sourceId: realExamQuestions.sourceId,
          questionType: realExamQuestions.questionType,
          count: sql<number>`COUNT(*)`,
        }).from(realExamQuestions)
          .where(inArray(realExamQuestions.sourceId, sourceIds))
          .groupBy(realExamQuestions.sourceId, realExamQuestions.questionType);
        for (const c of counts) {
          if (!countMap.has(c.sourceId)) countMap.set(c.sourceId, { mc: 0, essay: 0 });
          const entry = countMap.get(c.sourceId)!;
          if (c.questionType === 'multiple_choice') entry.mc = c.count;
          else entry.essay = c.count;
        }
      }

      return {
        sources: sources.map(s => ({
          ...s,
          mcCount: countMap.get(s.id)?.mc || 0,
          essayCount: countMap.get(s.id)?.essay || 0,
          totalExtracted: (countMap.get(s.id)?.mc || 0) + (countMap.get(s.id)?.essay || 0),
        })),
        total: sources.length,
      };
    }),

  // 觸發 AI 提取考古題題目
  extractQuestions: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      forceRe: z.boolean().optional(), // 強制重新提取（清除舊題目）
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(and(eq(aiQuestionSources.id, input.sourceId), eq(aiQuestionSources.sourceType, 'exam'))).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在或非考題類型' });
      if (source.status !== 'ready') throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未解析完成' });

      // 若強制重新提取，先刪除舊題目
      if (input.forceRe) {
        await db.delete(realExamQuestions).where(eq(realExamQuestions.sourceId, input.sourceId));
      }

      // 背景執行提取
      extractQuestionsAsync(input.sourceId, source).catch(console.error);
      return { success: true, message: '已開始提取，請稍後刷新查看結果' };
    }),

  // 批次提取題目
  batchExtractQuestions: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()).min(1).max(500),
      forceRe: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 查詢所有指定的考題素材
      const sources = await db.select().from(aiQuestionSources)
        .where(and(
          inArray(aiQuestionSources.id, input.sourceIds),
          eq(aiQuestionSources.sourceType, 'exam'),
          eq(aiQuestionSources.status, 'ready'),
        ));
      if (sources.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '沒有可提取的考題素材（需為考題類型且已解析完成）' });
      // 對每筆素材背景執行提取
      for (const source of sources) {
        if (input.forceRe) {
          await db.delete(realExamQuestions).where(eq(realExamQuestions.sourceId, source.id));
        }
        extractQuestionsAsync(source.id, source).catch(console.error);
      }
      return { success: true, count: sources.length, message: `已開始批次提取 ${sources.length} 筆素材的題目，請稍後刷新查看結果` };
    }),

  // 取得某素材的所有提取題目（管理員審核用）
  listExtracted: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      questionType: z.enum(['multiple_choice', 'essay', 'all']).default('all'),
      limit: z.number().min(1).max(200).default(100),
      offset: z.number().min(0).default(0),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { questions: [], total: 0 };
      const conditions: any[] = [eq(realExamQuestions.sourceId, input.sourceId)];
      if (input.questionType !== 'all') conditions.push(eq(realExamQuestions.questionType, input.questionType));
      const questions = await db.select().from(realExamQuestions)
        .where(and(...conditions))
        .orderBy(asc(realExamQuestions.sortOrder))
        .limit(input.limit)
        .offset(input.offset);
      const [{ total }] = await db.select({ total: sql<number>`COUNT(*)` })
        .from(realExamQuestions).where(and(...conditions));
      return { questions, total };
    }),

  // 刪除提取的題目
  deleteExtracted: adminProcedure
    .input(z.object({ sourceId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(realExamQuestions).where(eq(realExamQuestions.sourceId, input.sourceId));
      return { success: true };
    }),

  // 取得單一素材資訊（校對編輯器用）
  getSource: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources).where(eq(aiQuestionSources.id, input.id));
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      return source;
    }),

  // 取得 PDF 代理資料（解決 CORS 問題）
  getPdfProxy: adminProcedure
    .input(z.object({ sourceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select({ fileUrl: aiQuestionSources.fileUrl, fileType: aiQuestionSources.fileType })
        .from(aiQuestionSources).where(eq(aiQuestionSources.id, input.sourceId));
      if (!source?.fileUrl) return { base64: null, mimeType: null };
      try {
        const response = await fetch(source.fileUrl);
        if (!response.ok) return { base64: null, mimeType: null };
        const buffer = await response.arrayBuffer();
        const base64 = Buffer.from(buffer).toString('base64');
        const mimeType = source.fileType === 'pdf' ? 'application/pdf' : 'application/octet-stream';
        return { base64, mimeType };
      } catch {
        return { base64: null, mimeType: null };
      }
    }),

  // 更新单一題目（校對編輯器用）
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      question: z.string().optional(),
      options: z.record(z.string()).optional(),
      correctAnswer: z.string().optional(),
      explanation: z.string().optional(),
      isVerified: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { id, ...updates } = input;
      await db.update(realExamQuestions).set(updates as any).where(eq(realExamQuestions.id, id));
      return { success: true };
    }),

  // 刪除單一題目
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(realExamQuestions).where(eq(realExamQuestions.id, input.id));
      return { success: true };
    }),

  // 切換題庫開放/關閉狀態
  togglePublish: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      isPublished: z.boolean(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.update(aiQuestionSources)
        .set({ isPublished: input.isPublished ? 1 : 0 } as any)
        .where(eq(aiQuestionSources.id, input.sourceId));
      return { success: true, isPublished: input.isPublished };
    }),

  // 批次切換多個題庫開放/關閉
  batchTogglePublish: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()),
      isPublished: z.boolean(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      if (input.sourceIds.length === 0) return { success: true, count: 0 };
      await db.update(aiQuestionSources)
        .set({ isPublished: input.isPublished ? 1 : 0 } as any)
        .where(inArray(aiQuestionSources.id, input.sourceIds));
      return { success: true, count: input.sourceIds.length };
    }),
});

// ==================== 學生端 ====================
export const realExamStudentRouter = router({
  // 取得可練習的考古題素材清單（已提取題目的）
  listAvailable: protectedProcedure
    .input(z.object({
      keyword: z.string().optional(),
      year: z.string().optional(),
      category: z.string().optional(),
      questionType: z.enum(['multiple_choice', 'essay', 'all']).default('all'),
      limit: z.number().min(1).max(100).default(50),
      offset: z.number().min(0).default(0),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { sources: [], total: 0 };

      // 取得有提取題目的素材 ID
      const typeConditions: any[] = [];
      if (input?.questionType && input.questionType !== 'all') {
        typeConditions.push(eq(realExamQuestions.questionType, input.questionType));
      }
      const extractedSourceIds = await db.selectDistinct({ sourceId: realExamQuestions.sourceId })
        .from(realExamQuestions)
        .where(typeConditions.length > 0 ? and(...typeConditions) : undefined);
      const ids = extractedSourceIds.map(r => r.sourceId);
      if (ids.length === 0) return { sources: [], total: 0 };

      const conditions: any[] = [
        eq(aiQuestionSources.sourceType, 'exam'),
        inArray(aiQuestionSources.id, ids),
        eq(aiQuestionSources.isPublished, 1), // 只顯示管理員已開放的題庫
      ];
      if (input?.keyword) {
        conditions.push(or(
          like(aiQuestionSources.title, `%${input.keyword}%`),
          like(aiQuestionSources.examGroup, `%${input.keyword}%`),
        ));
      }
      if (input?.year) conditions.push(eq(aiQuestionSources.year, input.year));
      if (input?.category) conditions.push(eq(aiQuestionSources.category, input.category));

      const sources = await db.select({
        id: aiQuestionSources.id,
        title: aiQuestionSources.title,
        category: aiQuestionSources.category,
        year: aiQuestionSources.year,
        examGroup: aiQuestionSources.examGroup,
      }).from(aiQuestionSources)
        .where(and(...conditions))
        .orderBy(desc(aiQuestionSources.createdAt))
        .limit(input?.limit || 50)
        .offset(input?.offset || 0);

      // 取得每個素材的題目數量
      const sourceIds = sources.map(s => s.id);
      let countMap = new Map<number, { mc: number; essay: number }>();
      if (sourceIds.length > 0) {
        const counts = await db.select({
          sourceId: realExamQuestions.sourceId,
          questionType: realExamQuestions.questionType,
          count: sql<number>`COUNT(*)`,
        }).from(realExamQuestions)
          .where(inArray(realExamQuestions.sourceId, sourceIds))
          .groupBy(realExamQuestions.sourceId, realExamQuestions.questionType);
        for (const c of counts) {
          if (!countMap.has(c.sourceId)) countMap.set(c.sourceId, { mc: 0, essay: 0 });
          const entry = countMap.get(c.sourceId)!;
          if (c.questionType === 'multiple_choice') entry.mc = c.count;
          else entry.essay = c.count;
        }
      }

      return {
        sources: sources.map(s => ({
          ...s,
          mcCount: countMap.get(s.id)?.mc || 0,
          essayCount: countMap.get(s.id)?.essay || 0,
        })),
        total: sources.length,
      };
    }),

  // 取得可用的年度清單
  listYears: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.selectDistinct({ year: aiQuestionSources.year })
      .from(aiQuestionSources)
      .where(and(
        eq(aiQuestionSources.sourceType, 'exam'),
        sql`${aiQuestionSources.year} IS NOT NULL`,
      ))
      .orderBy(desc(aiQuestionSources.year));
    return rows.map(r => r.year).filter(Boolean) as string[];
  }),

  // 取得可用的科目清單
  listCategories: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.selectDistinct({ category: aiQuestionSources.category })
      .from(aiQuestionSources)
      .where(and(
        eq(aiQuestionSources.sourceType, 'exam'),
        sql`${aiQuestionSources.category} IS NOT NULL`,
      ))
      .orderBy(asc(aiQuestionSources.category));
    return rows.map(r => r.category).filter(Boolean) as string[];
  }),

  // 開始練習考古題（選擇題）
  startPractice: protectedProcedure
    .input(z.object({
      sourceId: z.number(),
      questionCount: z.number().min(1).max(100).optional(),
      questionType: z.enum(['multiple_choice', 'essay']).default('multiple_choice'),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

      const [source] = await db.select({
        id: aiQuestionSources.id,
        title: aiQuestionSources.title,
        year: aiQuestionSources.year,
        examGroup: aiQuestionSources.examGroup,
        category: aiQuestionSources.category,
      }).from(aiQuestionSources).where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });

      // 取得題目
      let questions = await db.select().from(realExamQuestions)
        .where(and(
          eq(realExamQuestions.sourceId, input.sourceId),
          eq(realExamQuestions.questionType, input.questionType),
        ))
        .orderBy(asc(realExamQuestions.sortOrder));

      if (questions.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '此素材沒有符合條件的題目' });

      // 隨機取指定數量
      if (input.questionCount && input.questionCount < questions.length) {
        questions = shuffleArray(questions).slice(0, input.questionCount);
      }

      // 建立作答記錄
      const attemptResult = await db.insert(realExamAttempts).values({
        userId: ctx.user.id,
        sourceId: input.sourceId,
        questionIds: questions.map(q => q.id),
        totalQuestions: questions.length,
        correctCount: 0,
        score: 0,
        totalScore: questions.length,
        status: 'in_progress',
        answers: [],
      });
      const attemptId = (attemptResult[0] as any).insertId;

      // 回傳題目（選擇題隱藏正確答案）
      const questionsForStudent = questions.map(q => ({
        id: q.id,
        sortOrder: q.sortOrder,
        question: q.question,
        options: input.questionType === 'multiple_choice' ? (q.options as Record<string, string>) : undefined,
        difficulty: q.difficulty,
        questionType: q.questionType,
      }));

      return {
        attemptId,
        sourceTitle: source.title,
        year: source.year,
        examGroup: source.examGroup,
        questions: questionsForStudent,
        questionType: input.questionType,
      };
    }),

  // 提交選擇題答案
  submitAnswers: protectedProcedure
    .input(z.object({
      attemptId: z.number(),
      answers: z.array(z.object({
        questionId: z.number(),
        userAnswer: z.string(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [attempt] = await db.select().from(realExamAttempts)
        .where(and(eq(realExamAttempts.id, input.attemptId), eq(realExamAttempts.userId, ctx.user.id))).limit(1);
      if (!attempt) throw new TRPCError({ code: 'NOT_FOUND' });
      if (attempt.status !== 'in_progress') throw new TRPCError({ code: 'BAD_REQUEST', message: '此次練習已結束' });

      const questionIds = input.answers.map(a => a.questionId);
      const questions = await db.select({
        id: realExamQuestions.id,
        correctAnswer: realExamQuestions.correctAnswer,
        explanation: realExamQuestions.explanation,
        question: realExamQuestions.question,
        options: realExamQuestions.options,
        difficulty: realExamQuestions.difficulty,
      }).from(realExamQuestions).where(inArray(realExamQuestions.id, questionIds));
      const questionMap = new Map(questions.map(q => [q.id, q]));

      let correctCount = 0;
      const detailedAnswers = input.answers.map(a => {
        const q = questionMap.get(a.questionId);
        const isCorrect = q ? q.correctAnswer?.toUpperCase() === a.userAnswer.toUpperCase() : false;
        if (isCorrect) correctCount++;
        return {
          questionId: a.questionId,
          userAnswer: a.userAnswer,
          correctAnswer: q?.correctAnswer || '',
          isCorrect,
          explanation: q?.explanation || '',
          question: q?.question || '',
          options: q?.options || {},
        };
      });

      await db.update(realExamAttempts).set({
        status: 'completed',
        submittedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        correctCount,
        score: correctCount,
        totalScore: input.answers.length,
        answers: detailedAnswers,
      }).where(eq(realExamAttempts.id, input.attemptId));

      return {
        attemptId: input.attemptId,
        correctCount,
        totalQuestions: input.answers.length,
        score: correctCount,
        totalScore: input.answers.length,
        percentage: Math.round((correctCount / input.answers.length) * 100),
        answers: detailedAnswers,
      };
    }),

  // AI 批改申論題
  gradeEssay: protectedProcedure
    .input(z.object({
      attemptId: z.number(),
      questionId: z.number(),
      userAnswer: z.string().max(5000).default(''),
      imageUrls: z.array(z.string().url()).max(5).optional(), // 手寫解答圖片 URL
    }))
    .mutation(async ({ ctx, input }) => {
      if (!input.userAnswer && (!input.imageUrls || input.imageUrls.length === 0)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '請輸入作答或上傳手寫圖片' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [attempt] = await db.select().from(realExamAttempts)
        .where(and(eq(realExamAttempts.id, input.attemptId), eq(realExamAttempts.userId, ctx.user.id))).limit(1);
      if (!attempt) throw new TRPCError({ code: 'NOT_FOUND' });

      const [question] = await db.select().from(realExamQuestions)
        .where(eq(realExamQuestions.id, input.questionId)).limit(1);
      if (!question) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在' });

      // 建構用戶訊息內容（支援文字 + 圖片）
      const userContentParts: any[] = [];
      const textPart = [
        `題目：${question.question}`,
        input.userAnswer ? `學生文字作答：${input.userAnswer}` : '',
        question.correctAnswer ? `參考答案：${question.correctAnswer}` : '',
        input.imageUrls && input.imageUrls.length > 0 ? `（學生另上傳了 ${input.imageUrls.length} 張手寫作答圖片，請一並辨識圖片中的手寫內容進行批改）` : '',
      ].filter(Boolean).join('\n\n');
      userContentParts.push({ type: 'text', text: textPart });
      if (input.imageUrls) {
        for (const url of input.imageUrls) {
          userContentParts.push({ type: 'image_url', image_url: { url, detail: 'high' } });
        }
      }

      const response = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: `你是一位專業的國家考試批改老師。請根據題目和學生的作答（包含文字和手寫圖片）進行批改，輸出 JSON 格式的批改結果。
評分標準（滿分 10 分）：
- 正確性（4分）：論述是否正確
- 完整性（3分）：是否涵蓋所有要點
- 論述清晰度（3分）：邏輯是否清橚
feedback 要用繁體中文，具體說明失分原因和改進方向
modelAnswer 要提供參考答案（繁體中文，符合國考格式）`,
          },
          {
            role: 'user',
            content: userContentParts.length === 1 ? userContentParts[0].text : userContentParts,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'essay_grading',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                score: { type: 'integer', description: '分數 0-10' },
                feedback: { type: 'string', description: '批改意見' },
                modelAnswer: { type: 'string', description: '參考答案' },
              },
              required: ['score', 'feedback', 'modelAnswer'],
              additionalProperties: false,
            },
          },
        },
      });

      const content = response.choices[0]?.message?.content;
      let result: { score: number; feedback: string; modelAnswer: string };
      try {
        result = typeof content === 'string' ? JSON.parse(content) : content;
      } catch {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 批改失敗' });
      }

      // 更新作答記錄
      const existingAnswers = Array.isArray(attempt.answers) ? attempt.answers as any[] : [];
      const filteredAnswers = existingAnswers.filter((a: any) => a.questionId !== input.questionId);
      await db.update(realExamAttempts).set({
        answers: [...filteredAnswers, {
          questionId: input.questionId,
          questionText: question.question,
          userAnswer: input.userAnswer,
          score: result.score,
          feedback: result.feedback,
          modelAnswer: result.modelAnswer,
          gradedAt: new Date().toISOString(),
        }],
        status: 'completed',
        submittedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        score: result.score,
        totalScore: 10,
        correctCount: result.score >= 6 ? 1 : 0,
      }).where(eq(realExamAttempts.id, input.attemptId));

      return { questionId: input.questionId, score: result.score, feedback: result.feedback, modelAnswer: result.modelAnswer };
    }),

  // 取得練習歷史
  // 取得特定考古題素材的作答紀錄（用於卡片顯示練習次數）
  getSourceHistory: protectedProcedure
    .input(z.object({ sourceId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { attempts: [], count: 0 };
      const attempts = await db.select({
        id: realExamAttempts.id,
        score: realExamAttempts.score,
        totalScore: realExamAttempts.totalScore,
        correctCount: realExamAttempts.correctCount,
        totalQuestions: realExamAttempts.totalQuestions,
        questionType: realExamAttempts.questionType,
        status: realExamAttempts.status,
        startedAt: realExamAttempts.startedAt,
        submittedAt: realExamAttempts.submittedAt,
      }).from(realExamAttempts)
        .where(and(
          eq(realExamAttempts.userId, ctx.user.id),
          eq(realExamAttempts.sourceId, input.sourceId),
          eq(realExamAttempts.status, 'completed'),
        ))
        .orderBy(desc(realExamAttempts.startedAt))
        .limit(20);
      return { attempts, count: attempts.length };
    }),

  getHistory: protectedProcedure
    .input(z.object({
      limit: z.number().min(1).max(50).default(20),
      offset: z.number().min(0).default(0),
    }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { attempts: [], total: 0 };
      const attempts = await db.select({
        id: realExamAttempts.id,
        sourceId: realExamAttempts.sourceId,
        totalQuestions: realExamAttempts.totalQuestions,
        correctCount: realExamAttempts.correctCount,
        score: realExamAttempts.score,
        totalScore: realExamAttempts.totalScore,
        status: realExamAttempts.status,
        startedAt: realExamAttempts.startedAt,
        submittedAt: realExamAttempts.submittedAt,
        sourceTitle: aiQuestionSources.title,
        sourceYear: aiQuestionSources.year,
        sourceCategory: aiQuestionSources.category,
      }).from(realExamAttempts)
        .leftJoin(aiQuestionSources, eq(realExamAttempts.sourceId, aiQuestionSources.id))
        .where(and(
          eq(realExamAttempts.userId, ctx.user.id),
          eq(realExamAttempts.status, 'completed'),
        ))
        .orderBy(desc(realExamAttempts.startedAt))
        .limit(input?.limit || 20)
        .offset(input?.offset || 0);
      return { attempts, total: attempts.length };
    }),
});

// ==================== 輔助函數 ====================
function shuffleArray<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// 背景執行：AI 提取考古題題目（自動判斷題型）
export async function extractQuestionsAsync(sourceId: number, source: any) {
  const db = await getDb();
  if (!db) return;
  try {
    let text = source.extractedText || '';

    // 若沒有提取文字，嘗試從 PDF 提取
    if (!text && source.fileUrl && source.fileType === 'pdf') {
      text = await extractPdfText(source.fileUrl);
      await db.update(aiQuestionSources).set({ extractedText: text }).where(eq(aiQuestionSources.id, sourceId));
    }

    if (!text || text.length < 100) {
      console.warn(`[extractQuestionsAsync] 素材 ${sourceId} 文字內容不足`);
      return;
    }

    // 限制文字長度
    const MAX_LEN = 15000;
    const truncatedText = text.length > MAX_LEN ? text.substring(0, MAX_LEN) + '\n...(內容已截斷)' : text;

    // 呼叫 AI 自動判斷題型並提取題目
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content: `你是一位專業的考試題目提取助手。請從考古題 PDF 文字中提取所有題目，自動判斷每題的題型（選擇題或申論題）。

判斷規則：
- 選擇題：有 (A)(B)(C)(D) 或 A.B.C.D 等選項格式
- 申論題：要求論述、說明、分析等，沒有固定選項

提取規則：
1. 保留題目的完整文字，包含題號
2. 選擇題要提取所有選項（A/B/C/D）
3. 若 PDF 有提供答案，一併提取正確答案
4. 若有解析，一併提取
5. 按照題目在原文中的順序排列`,
        },
        {
          role: 'user',
          content: `請從以下考古題文字中提取所有題目：\n\n${truncatedText}`,
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'exam_questions_extraction',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question_type: { type: 'string', description: 'multiple_choice 或 essay' },
                    question: { type: 'string', description: '題目文字（含題號）' },
                    options: {
                      type: 'object',
                      properties: {
                        A: { type: 'string' },
                        B: { type: 'string' },
                        C: { type: 'string' },
                        D: { type: 'string' },
                      },
                      required: ['A', 'B', 'C', 'D'],
                      additionalProperties: false,
                    },
                    correct_answer: { type: 'string', description: '正確答案（選擇題=A/B/C/D，申論題=空字串）' },
                    explanation: { type: 'string', description: '解析（若有）' },
                    difficulty: { type: 'string', description: 'easy/medium/hard' },
                  },
                  required: ['question_type', 'question', 'options', 'correct_answer', 'explanation', 'difficulty'],
                  additionalProperties: false,
                },
              },
            },
            required: ['questions'],
            additionalProperties: false,
          },
        },
      },
    });

    const content = response.choices?.[0]?.message?.content as string;
    let parsed: { questions: any[] };
    try {
      parsed = typeof content === 'string' ? JSON.parse(content) : content;
    } catch {
      console.error(`[extractQuestionsAsync] 素材 ${sourceId} AI 回傳格式錯誤`);
      return;
    }

    const questions = parsed.questions || [];
    if (questions.length === 0) {
      console.warn(`[extractQuestionsAsync] 素材 ${sourceId} 未提取到任何題目`);
      return;
    }

    // 先刪除該素材的舊題目，避免重複插入
    await db.delete(realExamQuestions).where(eq(realExamQuestions.sourceId, sourceId));

    // 批次插入
    const insertValues = questions.map((q: any, idx: number) => {
      const qType = q.question_type === 'essay' ? 'essay' : 'multiple_choice';
      return {
        sourceId,
        sortOrder: idx + 1,
        questionType: qType as 'multiple_choice' | 'essay',
        question: q.question || '',
        options: qType === 'multiple_choice' ? (q.options || {}) : null,
        correctAnswer: q.correct_answer || null,
        explanation: q.explanation || null,
        year: source.year || null,
        subject: source.category || null,
        examGroup: source.examGroup || null,
        difficulty: (['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium') as 'easy' | 'medium' | 'hard',
        isVerified: 0,
      };
    });

    // 分批插入（每次 50 筆）
    const BATCH_SIZE = 50;
    for (let i = 0; i < insertValues.length; i += BATCH_SIZE) {
      const batch = insertValues.slice(i, i + BATCH_SIZE);
      await db.insert(realExamQuestions).values(batch);
    }

    console.log(`[extractQuestionsAsync] 素材 ${sourceId} 成功提取 ${questions.length} 題`);
    // 拆解完成後發送系統通知（僅限智能題庫同步來源）
    if ((source as any)?.sourceOrigin === 'goldensun_sync') {
      notifyOwner({
        title: `考題拆解完成：${(source as any).title ?? '未命名素材'}`,
        content: [
          `素材 ID：${sourceId}`,
          `名稱：${(source as any).title ?? ''}`,
          (source as any).examGroup ? `考試類別：${(source as any).examGroup}` : '',
          (source as any).year ? `年度：${(source as any).year}` : '',
          `成功拆解：${questions.length} 題`,
          `來源：智能題庫同步`,
        ].filter(Boolean).join('\n'),
      }).catch(() => {}); // 通知失敗不影響主流程
    }
  } catch (error: any) {
    console.error(`[extractQuestionsAsync] 素材 ${sourceId} 提取失敗:`, error);
  }
}

async function extractPdfText(fileUrl: string): Promise<string> {
  const tmpFile = join(tmpdir(), `pdf_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
  const txtFile = tmpFile.replace('.pdf', '.txt');
  try {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error(`下載 PDF 失敗: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(tmpFile, buf);
    await new Promise<void>((resolve, reject) => {
      execFile('pdftotext', ['-enc', 'UTF-8', tmpFile, txtFile], { maxBuffer: 100 * 1024 * 1024 }, (err) => {
        if (err) reject(err); else resolve();
      });
    });
    const { readFileSync } = await import('fs');
    return readFileSync(txtFile, 'utf-8');
  } finally {
    try { unlinkSync(tmpFile); } catch {}
    try { unlinkSync(txtFile); } catch {}
  }
}
