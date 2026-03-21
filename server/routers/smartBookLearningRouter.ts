/**
 * 書本互動學習系統 Router
 * 包含：書本點數、單元QA備課、章節切換驗證、挑戰考題、學習計時
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  smartBookCredits,
  smartBookCreditTransactions,
  smartBookSettings,
  smartBookUnitQA,
  smartBookUnitQAAnswers,
  smartBookLearningSessions,
  smartBookChapterDailyVerifications,
  smartBookChapterQA,
  smartBooks,
  smartBookChapters,
} from "../../drizzle/schema";
import { eq, and, desc, asc, sql, inArray } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";

// ===========================
// 點數輔助函數
// ===========================

async function getOrCreateCredit(db: any, bookId: number, userId: number) {
  const [existing] = await db
    .select()
    .from(smartBookCredits)
    .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)))
    .limit(1);
  if (existing) return existing;
  await db.insert(smartBookCredits).values({ bookId, userId, balance: 0, totalEarned: 0, totalSpent: 0 });
  const [created] = await db
    .select()
    .from(smartBookCredits)
    .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)))
    .limit(1);
  return created;
}

async function addCredits(
  db: any,
  bookId: number,
  userId: number,
  amount: number,
  type: "purchase_verify" | "chapter_verify" | "challenge_reward" | "ask_question" | "admin_grant",
  description: string
) {
  const credit = await getOrCreateCredit(db, bookId, userId);
  const newBalance = credit.balance + amount;
  const newTotalEarned = amount > 0 ? credit.totalEarned + amount : credit.totalEarned;
  const newTotalSpent = amount < 0 ? credit.totalSpent + Math.abs(amount) : credit.totalSpent;

  await db
    .update(smartBookCredits)
    .set({ balance: newBalance, totalEarned: newTotalEarned, totalSpent: newTotalSpent })
    .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)));

  await db.insert(smartBookCreditTransactions).values({
    bookId,
    userId,
    amount,
    type,
    description,
    balanceAfter: newBalance,
  });

  return newBalance;
}

async function getBookSettings(db: any, bookId: number) {
  const [settings] = await db
    .select()
    .from(smartBookSettings)
    .where(eq(smartBookSettings.bookId, bookId))
    .limit(1);
  if (settings) return settings;
  // 建立預設設定
  await db.insert(smartBookSettings).values({ bookId });
  const [created] = await db
    .select()
    .from(smartBookSettings)
    .where(eq(smartBookSettings.bookId, bookId))
    .limit(1);
  return created;
}

// ===========================
// 學生端 Router
// ===========================
export const smartBookLearningRouter = router({
  // --- 點數 ---
  getCredits: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
      return { balance: credit.balance, totalEarned: credit.totalEarned, totalSpent: credit.totalSpent };
    }),

  getCreditHistory: protectedProcedure
    .input(z.object({ bookId: z.number(), limit: z.number().default(20) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const transactions = await db
        .select()
        .from(smartBookCreditTransactions)
        .where(and(eq(smartBookCreditTransactions.bookId, input.bookId), eq(smartBookCreditTransactions.userId, ctx.user.id)))
        .orderBy(desc(smartBookCreditTransactions.createdAt))
        .limit(input.limit);
      return transactions;
    }),

  // 提問扣點
  spendCreditForQuestion: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const settings = await getBookSettings(db, input.bookId);
      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
      if (credit.balance < settings.questionCost) {
        throw new TRPCError({ code: "FORBIDDEN", message: `點數不足（需要 ${settings.questionCost} 點，目前剩餘 ${credit.balance} 點）` });
      }
      const newBalance = await addCredits(db, input.bookId, ctx.user.id, -settings.questionCost, "ask_question", "提問扣點");
      return { success: true, newBalance, cost: settings.questionCost };
    }),

  // --- 單元互動QA（學生端）---
  getUnitQAList: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [
        eq(smartBookUnitQA.bookId, input.bookId),
        eq(smartBookUnitQA.isActive, 1),
      ];
      if (input.chapterId !== undefined) {
        conditions.push(eq(smartBookUnitQA.chapterId, input.chapterId));
      }

      const qaList = await db
        .select()
        .from(smartBookUnitQA)
        .where(and(...conditions))
        .orderBy(asc(smartBookUnitQA.sortOrder), asc(smartBookUnitQA.id));

      // 取得學生作答記錄
      const qaIds = qaList.map((q: any) => q.id);
      let answers: any[] = [];
      if (qaIds.length > 0) {
        answers = await db
          .select()
          .from(smartBookUnitQAAnswers)
          .where(and(
            inArray(smartBookUnitQAAnswers.qaId, qaIds),
            eq(smartBookUnitQAAnswers.userId, ctx.user.id)
          ));
      }

      const answerMap = new Map(answers.map((a: any) => [a.qaId, a]));

      // 隱藏正確答案（只在學生未作答時隱藏）
      return qaList.map((qa: any) => {
        const answer = answerMap.get(qa.id);
        return {
          ...qa,
          correctAnswer: answer ? qa.correctAnswer : undefined, // 作答後才顯示
          explanation: answer ? qa.explanation : undefined,
          studentAnswer: answer?.selectedAnswer || null,
          isCorrect: answer?.isCorrect ?? null,
          isAnswered: !!answer,
        };
      });
    }),

  // 提交QA答案
  submitUnitQAAnswer: protectedProcedure
    .input(z.object({
      qaId: z.number(),
      selectedAnswer: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const [qa] = await db
        .select()
        .from(smartBookUnitQA)
        .where(eq(smartBookUnitQA.id, input.qaId))
        .limit(1);

      if (!qa) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });

      const isCorrect = qa.correctAnswer === input.selectedAnswer ? 1 : 0;

      // 檢查是否已作答
      const [existing] = await db
        .select()
        .from(smartBookUnitQAAnswers)
        .where(and(eq(smartBookUnitQAAnswers.qaId, input.qaId), eq(smartBookUnitQAAnswers.userId, ctx.user.id)))
        .limit(1);

      if (!existing) {
        await db.insert(smartBookUnitQAAnswers).values({
          qaId: input.qaId,
          bookId: qa.bookId,
          userId: ctx.user.id,
          selectedAnswer: input.selectedAnswer,
          isCorrect,
        });
      }

      return {
        isCorrect: isCorrect === 1,
        correctAnswer: qa.correctAnswer,
        explanation: qa.explanation,
      };
    }),

  // 檢查單元QA是否全部完成（用於解鎖輸入框）
  checkUnitQACompletion: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [eq(smartBookUnitQA.bookId, input.bookId), eq(smartBookUnitQA.isActive, 1)];
      if (input.chapterId !== undefined) conditions.push(eq(smartBookUnitQA.chapterId, input.chapterId));

      const allQA = await db.select().from(smartBookUnitQA).where(and(...conditions));
      const questionQA = allQA.filter((q: any) => q.qaType === 'question');

      if (questionQA.length === 0) return { isCompleted: true, total: 0, answered: 0 };

      const qaIds = questionQA.map((q: any) => q.id);
      const answers = await db
        .select()
        .from(smartBookUnitQAAnswers)
        .where(and(inArray(smartBookUnitQAAnswers.qaId, qaIds), eq(smartBookUnitQAAnswers.userId, ctx.user.id)));

      return {
        isCompleted: answers.length >= questionQA.length,
        total: questionQA.length,
        answered: answers.length,
      };
    }),

  // --- 章節切換驗證 ---
  checkChapterVerification: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const settings = await getBookSettings(db, input.bookId);
      if (!settings.chapterVerifyEnabled) return { needsVerification: false };

      const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
      const [record] = await db
        .select()
        .from(smartBookChapterDailyVerifications)
        .where(and(
          eq(smartBookChapterDailyVerifications.bookId, input.bookId),
          eq(smartBookChapterDailyVerifications.chapterId, input.chapterId),
          eq(smartBookChapterDailyVerifications.userId, ctx.user.id),
          eq(smartBookChapterDailyVerifications.verifiedDate, today),
        ))
        .limit(1);

      return { needsVerification: !record };
    }),

  // 完成章節切換驗證（驗證通過後呼叫）
  completeChapterVerification: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const today = new Date().toISOString().slice(0, 10);

      // 防止重複記錄
      const [existing] = await db
        .select()
        .from(smartBookChapterDailyVerifications)
        .where(and(
          eq(smartBookChapterDailyVerifications.bookId, input.bookId),
          eq(smartBookChapterDailyVerifications.chapterId, input.chapterId),
          eq(smartBookChapterDailyVerifications.userId, ctx.user.id),
          eq(smartBookChapterDailyVerifications.verifiedDate, today),
        ))
        .limit(1);

      if (!existing) {
        await db.insert(smartBookChapterDailyVerifications).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          userId: ctx.user.id,
          verifiedDate: today,
        });
      }

      // 驗證成功贈點
      const settings = await getBookSettings(db, input.bookId);
      if (settings.verifyBonusCredits > 0) {
        await addCredits(db, input.bookId, ctx.user.id, settings.verifyBonusCredits, "chapter_verify", "章節切換驗證成功獎勵");
      }

      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
      return { success: true, bonusCredits: settings.verifyBonusCredits, newBalance: credit.balance };
    }),

  // --- 學習計時 ---
  startLearningSession: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 結束舊的未結束 session
      await db
        .update(smartBookLearningSessions)
        .set({ endedAt: sql`NOW()` })
        .where(and(
          eq(smartBookLearningSessions.bookId, input.bookId),
          eq(smartBookLearningSessions.userId, ctx.user.id),
          sql`ended_at IS NULL`,
        ));

      const [result] = await db.insert(smartBookLearningSessions).values({
        bookId: input.bookId,
        userId: ctx.user.id,
      });

      return { sessionId: (result as any).insertId };
    }),

  heartbeat: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 更新最後活躍時間
      await db
        .update(smartBookLearningSessions)
        .set({ lastActiveAt: sql`NOW()` })
        .where(and(
          eq(smartBookLearningSessions.bookId, input.bookId),
          eq(smartBookLearningSessions.userId, ctx.user.id),
          sql`ended_at IS NULL`,
        ));

      // 計算今日學習時間（分鐘）
      const [session] = await db
        .select()
        .from(smartBookLearningSessions)
        .where(and(
          eq(smartBookLearningSessions.bookId, input.bookId),
          eq(smartBookLearningSessions.userId, ctx.user.id),
          sql`ended_at IS NULL`,
        ))
        .orderBy(desc(smartBookLearningSessions.startedAt))
        .limit(1);

      if (!session) return { minutesElapsed: 0, shouldRest: false };

      const startedAt = new Date(session.startedAt).getTime();
      const now = Date.now();
      const minutesElapsed = Math.floor((now - startedAt) / 60000);
      const shouldRest = minutesElapsed >= 60; // 超過 60 分鐘提醒休息

      return { minutesElapsed, shouldRest };
    }),

  endLearningSession: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      await db
        .update(smartBookLearningSessions)
        .set({ endedAt: sql`NOW()` })
        .where(and(
          eq(smartBookLearningSessions.bookId, input.bookId),
          eq(smartBookLearningSessions.userId, ctx.user.id),
          sql`ended_at IS NULL`,
        ));

      return { success: true };
    }),

  // --- 挑戰考題 ---
  getChallengeConfig: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const settings = await getBookSettings(db, input.bookId);
      return {
        enabled: settings.challengeEnabled === 1,
        questionCount: settings.challengeQuestionCount,
        rewardCredits: settings.challengeRewardCredits,
      };
    }),

  startChallenge: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const settings = await getBookSettings(db, input.bookId);
      if (!settings.challengeEnabled) {
        throw new TRPCError({ code: "FORBIDDEN", message: "挑戰考題功能未開啟" });
      }

      // 從 unit QA 中隨機抽取題目
      const conditions = [
        eq(smartBookUnitQA.bookId, input.bookId),
        eq(smartBookUnitQA.isActive, 1),
        eq(smartBookUnitQA.qaType, 'question'),
      ];
      if (input.chapterId) conditions.push(eq(smartBookUnitQA.chapterId, input.chapterId));

      const allQuestions = await db
        .select()
        .from(smartBookUnitQA)
        .where(and(...conditions));

      if (allQuestions.length < 3) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "題目數量不足，無法開始挑戰（至少需要 3 題）" });
      }

      // 隨機抽取
      const shuffled = allQuestions.sort(() => Math.random() - 0.5);
      const selected = shuffled.slice(0, Math.min(settings.challengeQuestionCount, allQuestions.length));

      // 隱藏答案
      return {
        questions: selected.map((q: any) => ({
          id: q.id,
          displayText: q.displayText,
          questionText: q.questionText,
          options: q.options,
          pageRef: q.pageRef,
          caseLabel: q.caseLabel,
        })),
        rewardCredits: settings.challengeRewardCredits,
        totalQuestions: selected.length,
      };
    }),

  submitChallenge: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      answers: z.array(z.object({
        qaId: z.number(),
        selectedAnswer: z.string(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const qaIds = input.answers.map(a => a.qaId);
      const questions = await db
        .select()
        .from(smartBookUnitQA)
        .where(inArray(smartBookUnitQA.id, qaIds));

      const questionMap = new Map(questions.map((q: any) => [q.id, q]));

      let correctCount = 0;
      const results = input.answers.map(a => {
        const q = questionMap.get(a.qaId);
        if (!q) return { qaId: a.qaId, isCorrect: false, correctAnswer: null, explanation: null };
        const isCorrect = q.correctAnswer === a.selectedAnswer;
        if (isCorrect) correctCount++;
        return {
          qaId: a.qaId,
          isCorrect,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          questionText: q.questionText,
          selectedAnswer: a.selectedAnswer,
        };
      });

      const isAllCorrect = correctCount === input.answers.length;
      let rewardCredits = 0;
      let newBalance = 0;

      if (isAllCorrect) {
        const settings = await getBookSettings(db, input.bookId);
        rewardCredits = settings.challengeRewardCredits;
        newBalance = await addCredits(db, input.bookId, ctx.user.id, rewardCredits, "challenge_reward", `挑戰考題全對獎勵（${correctCount}/${input.answers.length} 題）`);
      } else {
        const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
        newBalance = credit.balance;
      }

      return {
        isAllCorrect,
        correctCount,
        totalCount: input.answers.length,
        results,
        rewardCredits,
        newBalance,
      };
    }),
});

// ===========================
// 管理員端 Router
// ===========================
export const smartBookLearningAdminRouter = router({
  // --- 書本設定 ---
  getSettings: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      return getBookSettings(db, input.bookId);
    }),

  updateSettings: adminProcedure
    .input(z.object({
      bookId: z.number(),
      initialCredits: z.number().min(0).max(9999).optional(),
      verifyBonusCredits: z.number().min(0).max(99).optional(),
      questionCost: z.number().min(0).max(99).optional(),
      challengeEnabled: z.boolean().optional(),
      challengeQuestionCount: z.number().min(1).max(50).optional(),
      challengeRewardCredits: z.number().min(0).max(999).optional(),
      chapterVerifyEnabled: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      await getBookSettings(db, input.bookId); // 確保設定存在

      const updates: any = {};
      if (input.initialCredits !== undefined) updates.initialCredits = input.initialCredits;
      if (input.verifyBonusCredits !== undefined) updates.verifyBonusCredits = input.verifyBonusCredits;
      if (input.questionCost !== undefined) updates.questionCost = input.questionCost;
      if (input.challengeEnabled !== undefined) updates.challengeEnabled = input.challengeEnabled ? 1 : 0;
      if (input.challengeQuestionCount !== undefined) updates.challengeQuestionCount = input.challengeQuestionCount;
      if (input.challengeRewardCredits !== undefined) updates.challengeRewardCredits = input.challengeRewardCredits;
      if (input.chapterVerifyEnabled !== undefined) updates.chapterVerifyEnabled = input.chapterVerifyEnabled ? 1 : 0;

      await db.update(smartBookSettings).set(updates).where(eq(smartBookSettings.bookId, input.bookId));
      return { success: true };
    }),

  // 手動贈點給學生
  grantCredits: adminProcedure
    .input(z.object({
      bookId: z.number(),
      userId: z.number(),
      amount: z.number().min(1).max(9999),
      description: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const newBalance = await addCredits(db, input.bookId, input.userId, input.amount, "admin_grant", input.description || "管理員手動贈點");
      return { success: true, newBalance };
    }),

  // 購書驗證成功後贈點（由 smartBookRouter 呼叫）
  grantPurchaseCredits: adminProcedure
    .input(z.object({ bookId: z.number(), userId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const settings = await getBookSettings(db, input.bookId);
      if (settings.initialCredits > 0) {
        const newBalance = await addCredits(db, input.bookId, input.userId, settings.initialCredits, "purchase_verify", `購書驗證成功，贈送 ${settings.initialCredits} 點`);
        return { success: true, creditsGranted: settings.initialCredits, newBalance };
      }
      return { success: true, creditsGranted: 0, newBalance: 0 };
    }),

  // --- 單元QA管理 ---
  listUnitQA: adminProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [eq(smartBookUnitQA.bookId, input.bookId)];
      if (input.chapterId !== undefined) conditions.push(eq(smartBookUnitQA.chapterId, input.chapterId));

      return db
        .select()
        .from(smartBookUnitQA)
        .where(and(...conditions))
        .orderBy(asc(smartBookUnitQA.sortOrder), asc(smartBookUnitQA.id));
    }),

  createUnitQA: adminProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
      qaType: z.enum(['case_study', 'question', 'notice']),
      pageRef: z.number().optional(),
      caseLabel: z.string().optional(),
      displayText: z.string().min(1),
      questionText: z.string().optional(),
      options: z.array(z.object({
        label: z.string(),
        text: z.string(),
        isCorrect: z.boolean(),
      })).optional(),
      correctAnswer: z.string().optional(),
      explanation: z.string().optional(),
      sortOrder: z.number().default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const [result] = await db.insert(smartBookUnitQA).values({
        bookId: input.bookId,
        chapterId: input.chapterId,
        qaType: input.qaType,
        pageRef: input.pageRef,
        caseLabel: input.caseLabel,
        displayText: input.displayText,
        questionText: input.questionText,
        options: input.options ? JSON.stringify(input.options) : null,
        correctAnswer: input.correctAnswer,
        explanation: input.explanation,
        sortOrder: input.sortOrder,
        createdBy: ctx.user.id,
      });

      return { success: true, id: (result as any).insertId };
    }),

  updateUnitQA: adminProcedure
    .input(z.object({
      id: z.number(),
      qaType: z.enum(['case_study', 'question', 'notice']).optional(),
      pageRef: z.number().optional().nullable(),
      caseLabel: z.string().optional().nullable(),
      displayText: z.string().min(1).optional(),
      questionText: z.string().optional().nullable(),
      options: z.array(z.object({
        label: z.string(),
        text: z.string(),
        isCorrect: z.boolean(),
      })).optional().nullable(),
      correctAnswer: z.string().optional().nullable(),
      explanation: z.string().optional().nullable(),
      sortOrder: z.number().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const updates: any = {};
      if (input.qaType !== undefined) updates.qaType = input.qaType;
      if (input.pageRef !== undefined) updates.pageRef = input.pageRef;
      if (input.caseLabel !== undefined) updates.caseLabel = input.caseLabel;
      if (input.displayText !== undefined) updates.displayText = input.displayText;
      if (input.questionText !== undefined) updates.questionText = input.questionText;
      if (input.options !== undefined) updates.options = input.options ? JSON.stringify(input.options) : null;
      if (input.correctAnswer !== undefined) updates.correctAnswer = input.correctAnswer;
      if (input.explanation !== undefined) updates.explanation = input.explanation;
      if (input.sortOrder !== undefined) updates.sortOrder = input.sortOrder;
      if (input.isActive !== undefined) updates.isActive = input.isActive ? 1 : 0;

      await db.update(smartBookUnitQA).set(updates).where(eq(smartBookUnitQA.id, input.id));
      return { success: true };
    }),

  deleteUnitQA: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.delete(smartBookUnitQA).where(eq(smartBookUnitQA.id, input.id));
      return { success: true };
    }),

  reorderUnitQA: adminProcedure
    .input(z.object({
      items: z.array(z.object({ id: z.number(), sortOrder: z.number() })),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      for (const item of input.items) {
        await db.update(smartBookUnitQA).set({ sortOrder: item.sortOrder }).where(eq(smartBookUnitQA.id, item.id));
      }
      return { success: true };
    }),

  // 查看學生點數列表
  listStudentCredits: adminProcedure
    .input(z.object({ bookId: z.number(), limit: z.number().default(50), offset: z.number().default(0) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      return db
        .select()
        .from(smartBookCredits)
        .where(eq(smartBookCredits.bookId, input.bookId))
        .orderBy(desc(smartBookCredits.balance))
        .limit(input.limit)
        .offset(input.offset);
    }),
});
