/**
 * 書本互動學習系統 Router
 * 包含：書本點數、單元QA備課、章節切換驗證、挑戰考題、學習計時
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import crypto from "crypto";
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
  smartBookSavedMessages,
  smartBookChapterCompletions,
  smartBookReviewQuestions,
  pageAiResponseCache,
  users,
  examSourceQuestions,
  pdfAnswerMasks,
} from "../../drizzle/schema";
import { eq, and, desc, asc, sql, inArray } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";
import { getSystemSetting } from "../db";
import { getClientIp, resolveOllamaRegionByIp } from "../ipRegionResolver";

// ===========================
// 一鍵全書出題進度追蹤（模組層級 in-memory Map）
// ===========================
const quizGenProgressMap = new Map<number, {
  jobId: string;
  status: 'running' | 'done' | 'error';
  current: number;
  total: number;
  currentChapterTitle: string;
  totalGenerated: number;
  startedAt: number;
}>();

// ===========================
// 考古題出題報告 Map（jobId → 報告）
// ===========================
type QuizAutoGenReport = {
  done: boolean;
  totalGenerated: number;
  chapterReports: Array<{
    chapterId: number;
    chapterTitle: string;
    examSourceCount: number;
    generated: number;
    skipped: number;
    status: 'done' | 'skipped' | 'error';
  }>;
  completedAt: number;
  error?: string;
};
const quizAutoGenReports = new Map<string, QuizAutoGenReport>();
// ===========================
// 點數輔助函數
// ===========================

const DEFAULT_SMART_BOOK_SETTINGS = {
  initialCredits: 30,
  verifyBonusCredits: 1,
  questionCost: 1,
  challengeEnabled: 1,
  challengeQuestionCount: 5,
  challengeRewardCredits: 3,
  unlockCredits: null,
  unlockValidDays: null,
  chapterVerifyEnabled: 1,
  essayEnabled: 0,
  quizEnabled: 0,
  practiceBookEnabled: 0,
  practiceMockEnabled: 0,
  practiceWrongbookEnabled: 0,
  practiceLinkedExamEnabled: 0,
  noteAskTeacherEnabled: 0,
  enableAnswerMask: 0,
  enableChapterSummaryBtn: 0,
} as const;

function isMissingSmartBookSettingsTable(error: unknown) {
  const candidate = error as any;
  return (
    candidate?.code === "ER_NO_SUCH_TABLE" ||
    candidate?.cause?.code === "ER_NO_SUCH_TABLE" ||
    (typeof candidate?.message === "string" && candidate.message.includes("smart_book_settings")) ||
    (typeof candidate?.cause?.sqlMessage === "string" && candidate.cause.sqlMessage.includes("smart_book_settings"))
  );
}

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
  type: "purchase_verify" | "chapter_verify" | "challenge_reward" | "ask_question" | "admin_grant" | "chapter_complete" | "first_unlock",
  description: string,
  isDailyOnly: boolean = false  // true = 只加到每日點數，不加到永久餘額
) {
  const credit = await getOrCreateCredit(db, bookId, userId);
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  if (isDailyOnly) {
    // 每日點數機制：檢查是否需要歸零
    const needReset = credit.dailyResetAt !== today;
    const currentDaily = needReset ? 0 : (credit.dailyBalance || 0);
    const newDailyBalance = Math.max(0, currentDaily + amount);

    await db
      .update(smartBookCredits)
      .set({ dailyBalance: newDailyBalance, dailyResetAt: today })
      .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)));

    await db.insert(smartBookCreditTransactions).values({
      bookId, userId, amount, type, description,
      balanceAfter: newDailyBalance,
    });

    return newDailyBalance;
  }

  // 永久點數機制
  const newBalance = credit.balance + amount;
  const newTotalEarned = amount > 0 ? credit.totalEarned + amount : credit.totalEarned;
  const newTotalSpent = amount < 0 ? credit.totalSpent + Math.abs(amount) : credit.totalSpent;

  await db
    .update(smartBookCredits)
    .set({ balance: newBalance, totalEarned: newTotalEarned, totalSpent: newTotalSpent })
    .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)));

  await db.insert(smartBookCreditTransactions).values({
    bookId, userId, amount, type, description,
    balanceAfter: newBalance,
  });

  return newBalance;
}

// 取得有效的每日點數（自動歸零處理）
async function getDailyBalance(db: any, bookId: number, userId: number): Promise<number> {
  const credit = await getOrCreateCredit(db, bookId, userId);
  const today = new Date().toISOString().slice(0, 10);
  if (credit.dailyResetAt !== today) {
    // 日期不同，歸零
    await db.update(smartBookCredits)
      .set({ dailyBalance: 0, dailyResetAt: today })
      .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)));
    return 0;
  }
  return credit.dailyBalance || 0;
}

async function getBookSettings(db: any, bookId: number) {
  let settings;
  try {
    [settings] = await db
      .select()
      .from(smartBookSettings)
      .where(eq(smartBookSettings.bookId, bookId))
      .limit(1);
  } catch (error) {
    if (isMissingSmartBookSettingsTable(error)) {
      console.warn("[smartBookLearning.getBookSettings] smart_book_settings 缺表，改用預設設定");
      return {
        id: 0,
        bookId,
        updatedAt: new Date().toISOString(),
        ...DEFAULT_SMART_BOOK_SETTINGS,
      };
    }
    throw error;
  }
  if (settings) return settings;
  // 建立預設設定
  await db.insert(smartBookSettings).values({ bookId, ...DEFAULT_SMART_BOOK_SETTINGS });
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
  getStudentSettings: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const settings = await getBookSettings(db, input.bookId);
      return {
        noteAskTeacherEnabled: settings.noteAskTeacherEnabled !== 0,
        enableAnswerMask: settings.enableAnswerMask !== 0,
        enableChapterSummaryBtn: settings.enableChapterSummaryBtn !== 0,
      };
    }),

  // --- 點數 ---
  getCredits: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
      // 取得帳戶永久點數與每日點數（帳戶層級）
      const [userRow] = await db.select({ permanentCredits: users.permanentCredits, dailyCredits: users.dailyCredits, dailyEarnedCredits: users.dailyEarnedCredits, dailyEarnedDate: users.dailyEarnedDate }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const accountPermanentCredits = userRow?.permanentCredits ?? 0;
      const dailyBalance = userRow?.dailyCredits ?? 0;
      // 計算今日已賺點數（若日期不是今天則歸零）
      const todayStr = new Date().toISOString().slice(0, 10);
      const earnedDate = userRow?.dailyEarnedDate ? String(userRow.dailyEarnedDate).slice(0, 10) : '';
      const todayEarned = earnedDate === todayStr ? (userRow?.dailyEarnedCredits ?? 0) : 0;
      // 檢查書本贈點是否已到期
      let balance = credit.balance;
      const balanceExpiresAt = (credit as any).balanceExpiresAt;
      if (balanceExpiresAt && new Date(balanceExpiresAt) < new Date()) {
        // 贈點已到期，自動歸零
        if (balance > 0) {
          await db.update(smartBookCredits)
            .set({ balance: 0 })
            .where(and(eq(smartBookCredits.bookId, input.bookId), eq(smartBookCredits.userId, ctx.user.id)));
          balance = 0;
        }
      }
      return { balance, totalEarned: credit.totalEarned, totalSpent: credit.totalSpent, dailyBalance, accountPermanentCredits, balanceExpiresAt: balanceExpiresAt || null, todayEarned };
    }),

  getCreditHistory: protectedProcedure
    .input(z.object({ bookId: z.number(), limit: z.number().default(20), page: z.number().default(1), pageSize: z.number().default(30) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const limit = input.pageSize || input.limit;
      const offset = ((input.page || 1) - 1) * limit;

      // 查詢書本專屬賺點記錄（賺點/首次解鎖等）
      const bookTxs = await db
        .select({
          id: smartBookCreditTransactions.id,
          amount: smartBookCreditTransactions.amount,
          type: smartBookCreditTransactions.type,
          description: smartBookCreditTransactions.description,
          createdAt: smartBookCreditTransactions.createdAt,
          source: sql<string>`'book'`,
        })
        .from(smartBookCreditTransactions)
        .where(and(eq(smartBookCreditTransactions.bookId, input.bookId), eq(smartBookCreditTransactions.userId, ctx.user.id)))
        .orderBy(desc(smartBookCreditTransactions.createdAt))
        .limit(50);

      // 查詢全域點數記錄（考題扣點/賺點/簡答查看等）
      const { creditTransactions } = await import("../../drizzle/schema");
      const globalTxs = await db
        .select({
          id: creditTransactions.id,
          amount: creditTransactions.amount,
          type: creditTransactions.type,
          description: creditTransactions.description,
          createdAt: creditTransactions.createdAt,
          source: sql<string>`'global'`,
        })
        .from(creditTransactions)
        .where(and(
          eq(creditTransactions.userId, ctx.user.id),
          inArray(creditTransactions.type, ['qa_view', 'chapter_quiz_deduct', 'mock_exam_deduct', 'quiz_reward'])
        ))
        .orderBy(desc(creditTransactions.createdAt))
        .limit(50);

      // 合並兩個記錄，依時間排序
      const allTxs = [...bookTxs, ...globalTxs].sort((a, b) => {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const transactions = allTxs.slice(offset, offset + limit);
      return { transactions, total: allTxs.length };
    }),

  // 首次進入書本（自動贈點，每本書只送一次）
  enterBook: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 檢查是否已經首次解鎖過（查詢 first_unlock 交易記錄）
      const [existingUnlock] = await db
        .select({ id: smartBookCreditTransactions.id })
        .from(smartBookCreditTransactions)
        .where(
          and(
            eq(smartBookCreditTransactions.bookId, input.bookId),
            eq(smartBookCreditTransactions.userId, ctx.user.id),
            eq(smartBookCreditTransactions.type, 'first_unlock')
          )
        )
        .limit(1);

      if (existingUnlock) {
        // 已經首次解鎖過，不再贈點
        return { granted: false, credits: 0 };
      }

      // 取得贈點數：先看書本設定，再看全域預設
      const settings = await getBookSettings(db, input.bookId);
      let unlockCredits: number;
      if (settings.unlockCredits !== null && settings.unlockCredits !== undefined) {
        // 書本各自設定
        unlockCredits = settings.unlockCredits;
      } else {
        // 全域預設：從 systemSettings 讀取
        const { systemSettings } = await import("../../drizzle/schema");
        const [globalSetting] = await db
          .select({ value: systemSettings.value })
          .from(systemSettings)
          .where(eq(systemSettings.key, 'smart_book_unlock_credits'))
          .limit(1);
        unlockCredits = globalSetting ? parseInt(globalSetting.value) || 50 : 50;
      }

      if (unlockCredits <= 0) {
        return { granted: false, credits: 0 };
      }

      // 計算贈點到期時間
      let balanceExpiresAt: string | null = null;
      const unlockValidDays = (settings as any).unlockValidDays;
      if (unlockValidDays && unlockValidDays > 0) {
        const expiresDate = new Date();
        expiresDate.setDate(expiresDate.getDate() + unlockValidDays);
        balanceExpiresAt = expiresDate.toISOString().slice(0, 19).replace('T', ' ');
      }

      // 贈點
      const newBalance = await addCredits(
        db,
        input.bookId,
        ctx.user.id,
        unlockCredits,
        'first_unlock',
        `首次解鎖「${input.bookId}」書本，贈送 ${unlockCredits} 點${balanceExpiresAt ? `（有效至 ${balanceExpiresAt.slice(0, 10)}）` : ''}`
      );

      // 更新到期時間
      if (balanceExpiresAt) {
        await db.update(smartBookCredits)
          .set({ balanceExpiresAt })
          .where(and(eq(smartBookCredits.bookId, input.bookId), eq(smartBookCredits.userId, ctx.user.id)));
      }

      return { granted: true, credits: unlockCredits, newBalance, expiresAt: balanceExpiresAt };
    }),

  // 提問扣點
  spendCreditForQuestion: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 若目前使用 Ollama 本地模型（gemma4），不扣點直接回傳成功
      const aiModel = await getSystemSetting('ai_model');
      const isLocalModel = !aiModel || aiModel === 'gemma4';
      if (isLocalModel) {
        return { success: true, newBalance: 0, newDailyBalance: 0, newBookBalance: 0, cost: 0, isFree: true };
      }
      // 若 IP 匹配到本地 Ollama 區域，也不扣點
      const clientIp = getClientIp(ctx.req as any);
      const ipRegion = await resolveOllamaRegionByIp(clientIp);
      if (ipRegion) {
        console.log(`[spendCreditForQuestion] IP ${clientIp} → 區域 ${ipRegion.regionName}，免費`);
        return { success: true, newBalance: 0, newDailyBalance: 0, newBookBalance: 0, cost: 0, isFree: true };
      }

      const settings = await getBookSettings(db, input.bookId);
      const cost = settings.questionCost;
      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);

      // 取得書本贈點餘額（balance 字段）
      const bookBalance = credit.balance || 0;

      // 取得帳戶層級點數（與 getCredits 顯示一致）
      const [userRow] = await db.select({
        permanentCredits: users.permanentCredits,
        dailyCredits: users.dailyCredits,
      }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const accountPermanentCredits = userRow?.permanentCredits ?? 0;
      const accountDailyCredits = userRow?.dailyCredits ?? 0;

      // 檢查是否有足夠點數（書本贈點 + 帳戶今日 + 帳戶永久點數）
      const totalAvailable = bookBalance + accountDailyCredits + accountPermanentCredits;
      if (totalAvailable < cost) {
        throw new TRPCError({ code: "FORBIDDEN", message: `點數不足（需要 ${cost} 點，書本贈點 ${bookBalance} 點，今日 ${accountDailyCredits} 點，永久 ${accountPermanentCredits} 點）` });
      }

      // 扣點順序：1. 先扣書本贈點（balance）→ 2. 扣帳戶今日點數 → 3. 扣帳戶永久點數
      let remainingCost = cost;
      let newBookBalance = bookBalance;
      let newAccountDaily = accountDailyCredits;
      let newAccountPermanent = accountPermanentCredits;
      let usedBook = 0, usedDaily = 0, usedPermanent = 0;

      // Step 1: 先扣書本贈點
      if (remainingCost > 0 && newBookBalance > 0) {
        const deduct = Math.min(remainingCost, newBookBalance);
        newBookBalance -= deduct;
        usedBook = deduct;
        remainingCost -= deduct;
      }

      // Step 2: 再扣帳戶今日點數
      if (remainingCost > 0 && newAccountDaily > 0) {
        const deduct = Math.min(remainingCost, newAccountDaily);
        newAccountDaily -= deduct;
        usedDaily = deduct;
        remainingCost -= deduct;
      }

      // Step 3: 最後扣帳戶永久點數
      if (remainingCost > 0) {
        newAccountPermanent -= remainingCost;
        usedPermanent = remainingCost;
        remainingCost = 0;
      }

      // 更新書本贈點餘額（如果有扣到）
      if (newBookBalance !== bookBalance) {
        await db.update(smartBookCredits)
          .set({ balance: newBookBalance, totalSpent: (credit.totalSpent || 0) + usedBook })
          .where(and(eq(smartBookCredits.bookId, input.bookId), eq(smartBookCredits.userId, ctx.user.id)));
      }

      // 更新帳戶今日點數（如果有扣到）
      if (newAccountDaily !== accountDailyCredits) {
        await db.update(users)
          .set({ dailyCredits: newAccountDaily })
          .where(eq(users.id, ctx.user.id));
      }

      // 更新帳戶永久點數（如果有扣到）
      if (newAccountPermanent !== accountPermanentCredits) {
        await db.update(users)
          .set({ permanentCredits: newAccountPermanent })
          .where(eq(users.id, ctx.user.id));
      }

      // 組合描述文字
      const parts: string[] = [];
      if (usedBook > 0) parts.push(`書本贈點 ${usedBook}`);
      if (usedDaily > 0) parts.push(`今日 ${usedDaily}`);
      if (usedPermanent > 0) parts.push(`永久 ${usedPermanent}`);
      const description = `AI 問答扣點（${parts.join(' + ')}）`;

      // 記錄交易
      await db.insert(smartBookCreditTransactions).values({
        bookId: input.bookId, userId: ctx.user.id,
        amount: -cost, type: 'ask_question',
        description,
        balanceAfter: newBookBalance,
      });

      return { success: true, newBalance: newAccountPermanent, newDailyBalance: newAccountDaily, newBookBalance, cost };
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
        // 解析 options JSON 字串（MySQL JSON 欄位有時回傳字串而非物件）
        const parsedOptions = qa.options
          ? (typeof qa.options === 'string' ? JSON.parse(qa.options) : qa.options)
          : null;
        return {
          ...qa,
          options: parsedOptions,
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

      // 驗證成功贈點：給予 5 點加入帳戶永久點數
      const VERIFY_DAILY_BONUS = 5;
      const [userRowV] = await db.select({ permanentCredits: users.permanentCredits }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const newAccountPermanent = (userRowV?.permanentCredits ?? 0) + VERIFY_DAILY_BONUS;
      await db.update(users).set({ permanentCredits: newAccountPermanent }).where(eq(users.id, ctx.user.id));
      // 同時也記錄到書本點數交易記錄
      await addCredits(db, input.bookId, ctx.user.id, VERIFY_DAILY_BONUS, "chapter_verify", `章節驗證通過，獲得 ${VERIFY_DAILY_BONUS} 點永久點數`);

      const credit = await getOrCreateCredit(db, input.bookId, ctx.user.id);
      return { success: true, bonusCredits: VERIFY_DAILY_BONUS, newBalance: newAccountPermanent, newDailyBalance: credit.dailyBalance ?? 0 };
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
        questions: selected.map((q: any) => {
          // MySQL JSON 欄位有時回傳字串，需要做 JSON.parse 防護
          let options = q.options;
          if (typeof options === 'string') {
            try { options = JSON.parse(options); } catch { options = []; }
          }
          if (!Array.isArray(options)) options = [];
          return {
            id: q.id,
            displayText: q.displayText,
            questionText: q.questionText,
            options,
            pageRef: q.pageRef,
            caseLabel: q.caseLabel,
          };
        }),
        rewardCredits: settings.challengeRewardCredits,
        totalQuestions: selected.length,
      };
    }),

  submitChallenge: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(), // 章節完成測驗用，記錄對應章節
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
      // 完成測驗得 2 點；全對額外再得 3 點（共 5 點）
      const completionBonus = 2;
      const perfectBonus = isAllCorrect ? 3 : 0;
      const rewardCredits = completionBonus + perfectBonus;
      const [userRowC] = await db.select({ permanentCredits: users.permanentCredits }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      const newPermanent = (userRowC?.permanentCredits ?? 0) + rewardCredits;
      await db.update(users).set({ permanentCredits: newPermanent }).where(eq(users.id, ctx.user.id));
      const rewardLabel = isAllCorrect
        ? `章節完成測驗全對獎勵（${correctCount}/${input.answers.length} 題，+${rewardCredits} 點）`
        : `章節完成測驗參與獎勵（${correctCount}/${input.answers.length} 題，+${rewardCredits} 點）`;
      await addCredits(db, input.bookId, ctx.user.id, rewardCredits, "challenge_reward", rewardLabel);
      const newBalance = newPermanent;

      // 如果是章節完成測驗，寫入 smartBookChapterCompletions
      if (input.chapterId) {
        try {
          // 檢查是否已有記錄
          const [existing] = await db
            .select()
            .from(smartBookChapterCompletions)
            .where(and(
              eq(smartBookChapterCompletions.bookId, input.bookId),
              eq(smartBookChapterCompletions.chapterId, input.chapterId),
              eq(smartBookChapterCompletions.userId, ctx.user.id)
            ))
            .limit(1);
          if (existing) {
            // 更新已有記錄
            await db.update(smartBookChapterCompletions)
              .set({ quizCompleted: 1, quizScore: correctCount, creditsEarned: rewardCredits })
              .where(eq(smartBookChapterCompletions.id, existing.id));
          } else {
            // 新建記錄
            await db.insert(smartBookChapterCompletions).values({
              bookId: input.bookId,
              chapterId: input.chapterId,
              userId: ctx.user.id,
              summary: '',
              quizCompleted: 1,
              quizScore: correctCount,
              creditsEarned: rewardCredits,
            });
          }
        } catch (e) {
          console.error('[submitChallenge] 寫入 completions 失敗:', e);
        }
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

  /** 查詢學生已完成測驗的章節（複習模式持久化） */
  getChapterReviewStatus: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const completions = await db
        .select({ chapterId: smartBookChapterCompletions.chapterId })
        .from(smartBookChapterCompletions)
        .where(and(
          eq(smartBookChapterCompletions.bookId, input.bookId),
          eq(smartBookChapterCompletions.userId, ctx.user.id),
          eq(smartBookChapterCompletions.quizCompleted, 1)
        ));
      // 回傳已完成測驗的章節 ID 集合
      return { completedChapterIds: completions.map((c: any) => c.chapterId) };
    }),

  /** 取得今日學習歷史：驗證章節 + 點數使用記錄 */
  getTodayLearningHistory: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const today = new Date().toISOString().slice(0, 10);
      const todayVerifications = await db
        .select({
          id: smartBookChapterDailyVerifications.id,
          chapterId: smartBookChapterDailyVerifications.chapterId,
          verifiedAt: smartBookChapterDailyVerifications.verifiedAt,
          chapterTitle: smartBookChapters.title,
        })
        .from(smartBookChapterDailyVerifications)
        .leftJoin(smartBookChapters, eq(smartBookChapterDailyVerifications.chapterId, smartBookChapters.id))
        .where(and(
          eq(smartBookChapterDailyVerifications.bookId, input.bookId),
          eq(smartBookChapterDailyVerifications.userId, ctx.user.id),
          eq(smartBookChapterDailyVerifications.verifiedDate, today)
        ))
        .orderBy(desc(smartBookChapterDailyVerifications.verifiedAt));
      const todayTransactions = await db
        .select()
        .from(smartBookCreditTransactions)
        .where(and(
          eq(smartBookCreditTransactions.bookId, input.bookId),
          eq(smartBookCreditTransactions.userId, ctx.user.id),
          sql`DATE(${smartBookCreditTransactions.createdAt}) = ${today}`
        ))
        .orderBy(desc(smartBookCreditTransactions.createdAt))
        .limit(50);
      const todayEarned = todayTransactions.filter(t => t.amount > 0).reduce((s, t) => s + t.amount, 0);
      const todaySpent = todayTransactions.filter(t => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0);
      return { todayVerifications, todayTransactions, todayEarned, todaySpent, today };
    }),
  // --- 收藏訊息 ---
  saveMessage: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      content: z.string().min(1).max(10000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.insert(smartBookSavedMessages).values({
        bookId: input.bookId,
        chapterId: input.chapterId,
        userId: ctx.user.id,
        content: input.content,
        highlights: '[]',
      });
      const [saved] = await db
        .select()
        .from(smartBookSavedMessages)
        .where(eq(smartBookSavedMessages.userId, ctx.user.id))
        .orderBy(desc(smartBookSavedMessages.id))
        .limit(1);
      return saved;
    }),

  getSavedMessages: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const rows = await db
        .select({
          id: smartBookSavedMessages.id,
          bookId: smartBookSavedMessages.bookId,
          chapterId: smartBookSavedMessages.chapterId,
          content: smartBookSavedMessages.content,
          highlights: smartBookSavedMessages.highlights,
          note: smartBookSavedMessages.note,
          drawingItems: smartBookSavedMessages.drawingItems,
          noteImages: smartBookSavedMessages.noteImages,
          createdAt: smartBookSavedMessages.createdAt,
          chapterTitle: smartBookChapters.title,
        })
        .from(smartBookSavedMessages)
        .leftJoin(smartBookChapters, eq(smartBookSavedMessages.chapterId, smartBookChapters.id))
        .where(and(
          eq(smartBookSavedMessages.bookId, input.bookId),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ))
        .orderBy(desc(smartBookSavedMessages.createdAt));
      return rows;
    }),

  updateSavedNote: protectedProcedure
    .input(z.object({
      id: z.number(),
      note: z.string().max(5000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [existing] = await db
        .select()
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.id, input.id),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此收藏" });
      await db
        .update(smartBookSavedMessages)
        .set({ note: input.note })
        .where(eq(smartBookSavedMessages.id, input.id));
      return { success: true };
    }),

  updateDrawingItems: protectedProcedure
    .input(z.object({
      id: z.number(),
      drawingItems: z.string(), // JSON string of PageData[]
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [existing] = await db
        .select()
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.id, input.id),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此收藏" });
      await db
        .update(smartBookSavedMessages)
        .set({ drawingItems: input.drawingItems })
        .where(eq(smartBookSavedMessages.id, input.id));
      return { success: true };
    }),

  updateHighlights: protectedProcedure
    .input(z.object({
      id: z.number(),
      highlights: z.string(), // JSON string: [{start, end, color}]
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [existing] = await db
        .select()
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.id, input.id),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此收藏" });
      await db
        .update(smartBookSavedMessages)
        .set({ highlights: input.highlights })
        .where(eq(smartBookSavedMessages.id, input.id));
      return { success: true };
    }),

  deleteSavedMessage: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [existing] = await db
        .select()
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.id, input.id),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ))
        .limit(1);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此收藏" });
      await db
        .delete(smartBookSavedMessages)
        .where(eq(smartBookSavedMessages.id, input.id));
      return { success: true };
    }),

  // 批次刪除多筆收藏
  deleteMultipleSavedMessages: protectedProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(200) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db
        .delete(smartBookSavedMessages)
        .where(and(
          inArray(smartBookSavedMessages.id, input.ids),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ));
      return { success: true, count: input.ids.length };
    }),

  // 一鍵清空某本書的所有收藏
  deleteAllSavedMessages: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const result = await db
        .delete(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.bookId, input.bookId),
          eq(smartBookSavedMessages.userId, ctx.user.id)
        ));
      return { success: true };
    }),

  // 一鍵收藏對話中所有 AI 回覆
  saveAllMessages: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
      contents: z.array(z.string()).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得章節標題
      let chapterTitle = '';
      if (input.chapterId) {
        const [ch] = await db.select({ title: smartBookChapters.title }).from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
        chapterTitle = ch?.title || '';
      }
      // 批次插入
      let saved = 0;
      for (const content of input.contents) {
        if (!content.trim()) continue;
        await db.insert(smartBookSavedMessages).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          chapterTitle,
          userId: ctx.user.id,
          content,
          note: '',
          highlights: '[]',
        });
        saved++;
      }
      return { success: true, saved };
    }),

  // ===========================
  // 引導式學習完成後：生成複習測驗（5 題）
  // 題庫 < 100 題：AI 出題並存庫（去重）
  // 題庫 >= 100 題：從題庫隨機抽 5 題
  // ===========================
  generateReviewQuiz: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      // 知識點摘要，用於 AI 出題的上下文
      lessonSummary: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 1. 計算題庫現有題數
      const [countRow] = await db
        .select({ cnt: sql<number>`count(*)` })
        .from(smartBookReviewQuestions)
        .where(and(
          eq(smartBookReviewQuestions.bookId, input.bookId),
          eq(smartBookReviewQuestions.chapterId, input.chapterId),
        ));
      const totalInBank = Number(countRow?.cnt ?? 0);

      // 2. 若題庫 >= 100 題，直接隨機抽 5 題
      if (totalInBank >= 100) {
        const allQuestions = await db
          .select()
          .from(smartBookReviewQuestions)
          .where(and(
            eq(smartBookReviewQuestions.bookId, input.bookId),
            eq(smartBookReviewQuestions.chapterId, input.chapterId),
          ));
        // Fisher-Yates shuffle 取前 5
        const shuffled = [...allQuestions];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        const picked = shuffled.slice(0, 5);
        return {
          source: 'bank' as const,
          questions: picked.map(q => ({
            id: q.id,
            question: q.question,
            options: q.options as string[],
            correctIndex: q.correctIndex,
            hint: q.hint || '',
          })),
          totalInBank,
        };
      }

      // 3. 題庫 < 100 題：用 AI 出 5 題
      // 取得章節標題
      const [chapter] = await db
        .select({ title: smartBookChapters.title })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.id, input.chapterId))
        .limit(1);
      const chapterTitle = chapter?.title || `第 ${input.chapterId} 章`;

      // 取得書本標題
      const [book] = await db
        .select({ title: smartBooks.title })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);
      const bookTitle = book?.title || '本書';

      // 取得現有題庫的題目（用於去重提示）
      const existingQuestions = await db
        .select({ question: smartBookReviewQuestions.question })
        .from(smartBookReviewQuestions)
        .where(and(
          eq(smartBookReviewQuestions.bookId, input.bookId),
          eq(smartBookReviewQuestions.chapterId, input.chapterId),
        ))
        .limit(50);
      const existingQTexts = existingQuestions.map(q => q.question).join('\n');

      const prompt = `你是一位出題老師，請根據以下資訊出 5 道選擇題（四選一）作為本章節的複習測驗。

書名：${bookTitle}
章節：${chapterTitle}
${input.lessonSummary ? `本章知識點摘要：\n${input.lessonSummary}` : ''}

${existingQTexts ? `請避免出與以下已有題目重複或高度相似的題目：\n${existingQTexts}\n` : ''}

要求：
1. 每題必須考察書本的具體知識點，不能出模糊或常識性問題
2. 四個選項中只有一個正確答案
3. 提供簡短的解析說明（hint）
4. 題目難度適中，適合學生複習

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字",
      "options": ["A. 選項一", "B. 選項二", "C. 選項三", "D. 選項四"],
      "correctIndex": 0,
      "hint": "解析說明"
    }
  ]
}`;

      const llmResponse = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位專業的出題老師，只輸出 JSON，不輸出任何其他文字。' },
          { role: 'user', content: prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'review_quiz',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctIndex: { type: 'integer' },
                      hint: { type: 'string' },
                    },
                    required: ['question', 'options', 'correctIndex', 'hint'],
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

      let aiQuestions: Array<{ question: string; options: string[]; correctIndex: number; hint: string }> = [];
      try {
        const raw = llmResponse.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(raw);
        aiQuestions = parsed.questions || [];
      } catch {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 出題解析失敗，請稍後再試' });
      }

      // 4. 去重後存入題庫
      const savedIds: number[] = [];
      for (const q of aiQuestions) {
        // 計算 contentHash（question + options 的 SHA256）
        const hashInput = q.question + JSON.stringify(q.options);
        const contentHash = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 64);

        // 檢查是否已存在
        const [existing] = await db
          .select({ id: smartBookReviewQuestions.id })
          .from(smartBookReviewQuestions)
          .where(and(
            eq(smartBookReviewQuestions.bookId, input.bookId),
            eq(smartBookReviewQuestions.chapterId, input.chapterId),
            eq(smartBookReviewQuestions.contentHash, contentHash),
          ))
          .limit(1);

        if (existing) {
          savedIds.push(existing.id);
          continue;
        }

        // 插入新題目
        const result = await db.insert(smartBookReviewQuestions).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          hint: q.hint,
          contentHash,
        });
        savedIds.push(Number(result[0]?.insertId ?? 0));
      }

      return {
        source: 'ai' as const,
        questions: aiQuestions.map((q, i) => ({
          id: savedIds[i] || 0,
          question: q.question,
          options: q.options,
          correctIndex: q.correctIndex,
          hint: q.hint,
        })),
        totalInBank: totalInBank + aiQuestions.length,
      };
    }),

  // ===========================
  // 一鍵儲存整個對話到收藏（含測驗記錄）
  // ===========================
  saveFullConversation: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      // 整個對話的 JSON 字串（包含所有訊息、測驗題目、答題記錄）
      conversationJson: z.string(),
      // 摘要標題（可選，預設用章節標題）
      title: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得章節標題
      let chapterTitle = '';
      const [ch] = await db.select({ title: smartBookChapters.title }).from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
      chapterTitle = ch?.title || '';

      const title = input.title || `${chapterTitle} - 完整學習對話`;

      // 儲存為一筆收藏訊息（content 為整個對話的 JSON 字串）
      await db.insert(smartBookSavedMessages).values({
        bookId: input.bookId,
        chapterId: input.chapterId,
        chapterTitle,
        userId: ctx.user.id,
        content: `__FULL_CONVERSATION__\n${title}\n${input.conversationJson}`,
        note: '',
        highlights: '[]',
      });

      return { success: true, title };
    }),

  // 取得題庫題數（用於前端判斷是否顯示匯出按鈕）
  getReviewQuizBankCount: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { count: 0 };
      const [row] = await db
        .select({ cnt: sql<number>`count(*)` })
        .from(smartBookReviewQuestions)
        .where(and(
          eq(smartBookReviewQuestions.bookId, input.bookId),
          eq(smartBookReviewQuestions.chapterId, input.chapterId),
        ));
      return { count: Number(row?.cnt ?? 0) };
    }),

  // 學生端：取得書本功能開關設定（essayEnabled / quizEnabled）
  getBookFeatureSettings: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { essayEnabled: false, quizEnabled: false };
      const settings = await getBookSettings(db, input.bookId);
      return {
        essayEnabled: (settings as any).essayEnabled !== 0,
        quizEnabled: (settings as any).quizEnabled !== 0,
      };
    }),

  // ===========================
  // PDF 遮答案遮罩 CRUD（學生端）
  // ===========================
  saveMask: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      page: z.number(),
      masks: z.array(z.object({
        id: z.string(),
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const masksJson = JSON.stringify(input.masks);
      const now = Date.now();
      const [existing] = await db
        .select({ id: pdfAnswerMasks.id })
        .from(pdfAnswerMasks)
        .where(and(
          eq(pdfAnswerMasks.userId, ctx.user.id),
          eq(pdfAnswerMasks.bookId, input.bookId),
          eq(pdfAnswerMasks.page, input.page),
        ))
        .limit(1);
      if (existing) {
        await db.update(pdfAnswerMasks)
          .set({ masks: masksJson, updatedAt: now })
          .where(eq(pdfAnswerMasks.id, existing.id));
      } else {
        await db.insert(pdfAnswerMasks).values({
          userId: ctx.user.id,
          bookId: input.bookId,
          page: input.page,
          masks: masksJson,
          updatedAt: now,
        });
      }
      return { success: true };
    }),

  getBookMasks: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const rows = await db
        .select()
        .from(pdfAnswerMasks)
        .where(and(
          eq(pdfAnswerMasks.userId, ctx.user.id),
          eq(pdfAnswerMasks.bookId, input.bookId),
        ));
      const result: Record<number, Array<{id: string; x: number; y: number; width: number; height: number}>> = {};
      for (const row of rows) {
        try {
          result[row.page] = JSON.parse(row.masks || '[]');
        } catch {
          result[row.page] = [];
        }
      }
      return { masksByPage: result };
    }),

  deleteMask: protectedProcedure
    .input(z.object({ bookId: z.number(), page: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.delete(pdfAnswerMasks)
        .where(and(
          eq(pdfAnswerMasks.userId, ctx.user.id),
          eq(pdfAnswerMasks.bookId, input.bookId),
          eq(pdfAnswerMasks.page, input.page),
        ));
      return { success: true };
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
      unlockCredits: z.number().min(0).max(9999).nullable().optional(), // null = 沖用全域預設
      unlockValidDays: z.number().min(0).max(365).nullable().optional(), // null = 永久有效
      essayEnabled: z.boolean().optional(), // 申論題功能開關
      quizEnabled: z.boolean().optional(), // 智能練題功能開關
      practiceBookEnabled: z.boolean().optional(), // 書本練題子頁簽
      practiceMockEnabled: z.boolean().optional(), // 模擬考子頁簽
      practiceWrongbookEnabled: z.boolean().optional(), // 错題本子頁簽
      practiceLinkedExamEnabled: z.boolean().optional(), // 考古題練習子頁簽
      noteAskTeacherEnabled: z.boolean().optional(), // 還是想問老師
      enableAnswerMask: z.boolean().optional(), // PDF 遮答案功能
      enableChapterSummaryBtn: z.boolean().optional(), // 整理整章重點按鈕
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
      if (input.unlockCredits !== undefined) updates.unlockCredits = input.unlockCredits; // null = 沖用全域預設
      if (input.unlockValidDays !== undefined) updates.unlockValidDays = input.unlockValidDays; // null = 永久有效
      if (input.essayEnabled !== undefined) updates.essayEnabled = input.essayEnabled ? 1 : 0;
      if (input.quizEnabled !== undefined) updates.quizEnabled = input.quizEnabled ? 1 : 0;
      if (input.practiceBookEnabled !== undefined) updates.practiceBookEnabled = input.practiceBookEnabled ? 1 : 0;
      if (input.practiceMockEnabled !== undefined) updates.practiceMockEnabled = input.practiceMockEnabled ? 1 : 0;
      if (input.practiceWrongbookEnabled !== undefined) updates.practiceWrongbookEnabled = input.practiceWrongbookEnabled ? 1 : 0;
      if (input.practiceLinkedExamEnabled !== undefined) updates.practiceLinkedExamEnabled = input.practiceLinkedExamEnabled ? 1 : 0;
      if (input.noteAskTeacherEnabled !== undefined) updates.noteAskTeacherEnabled = input.noteAskTeacherEnabled ? 1 : 0;
      if (input.enableAnswerMask !== undefined) updates.enableAnswerMask = input.enableAnswerMask ? 1 : 0;
      if (input.enableChapterSummaryBtn !== undefined) updates.enableChapterSummaryBtn = input.enableChapterSummaryBtn ? 1 : 0;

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
      const rows = await db
        .select()
        .from(smartBookUnitQA)
        .where(and(...conditions))
        .orderBy(asc(smartBookUnitQA.sortOrder), asc(smartBookUnitQA.id));
      // 解析 options JSON 字串（MySQL JSON 欄位有時回傳字串而非物件）
      return rows.map(row => ({
        ...row,
        options: row.options
          ? (typeof row.options === 'string' ? JSON.parse(row.options) : row.options)
          : null,
      }));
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

  // ===========================
  // AI 自動備課
  // ===========================
  autoGenerateUnitQA: adminProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
      replaceExisting: z.boolean().default(false),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得書本資訊（快速驗證）
      const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
      if (!book.extractedText || !book.pageIndex) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "書本尚未完成文字解析，請先處理書本" });
      }

      // 取得章節列表（快速驗證）
      const allChapters = await db.select().from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder));
      const targetChapters = input.chapterId
        ? allChapters.filter(c => c.id === input.chapterId)
        : allChapters;

      if (targetChapters.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到章節，請先建立章節" });
      }

      // 產生唯一 jobId
      const jobId = `autogen-${input.bookId}-${Date.now()}`;

      // 背景執行 AI 生成（不等待，立即回傳）
      setImmediate(async () => {
        try {
          // page_index 是陣列格式: [{page, text, startChar, endChar}, ...]
          // 轉換為 Map<頁碼, 文字> 以便快速查詢
          const pageIndexArr = book.pageIndex as Array<{page: number, text: string}>;
          const pageMap = new Map<number, string>();
          if (Array.isArray(pageIndexArr)) {
            for (const item of pageIndexArr) {
              if (item && typeof item.page === 'number' && item.text) {
                pageMap.set(item.page, item.text);
              }
            }
          }
          let totalGenerated = 0;

          for (const chapter of targetChapters) {
            if (input.replaceExisting) {
              await db.delete(smartBookUnitQA)
                .where(and(eq(smartBookUnitQA.bookId, input.bookId), eq(smartBookUnitQA.chapterId, chapter.id)));
            }

            const chapterPages: string[] = [];
            for (let p = chapter.startPage; p <= Math.min(chapter.endPage, chapter.startPage + 15); p++) {
              const pageText = pageMap.get(p);
              if (pageText) chapterPages.push(`[第${p}頁]\n${pageText}`);
            }
            if (chapterPages.length === 0) continue;

            const chapterContent = chapterPages.join('\n\n').slice(0, 6000);
            const prompt = `你是一位專業的法律教師，正在為學生設計互動學習腳本。

書本：《${book.title}》
章節：${chapter.title}（第${chapter.startPage}~${chapter.endPage}頁）

以下是該章節的原文內容：
${chapterContent}

請根據以上內容，設計 3~5 個學習互動項目，格式為 JSON 陣列，每個項目包含：

1. **案例說明型**（type: "case_study"）：
   - pageRef: 頁碼（數字）
   - caseLabel: 案例標籤（如「案例一」）
   - displayText: 顯示給學生的提示文字，格式為「請翻到第X頁，閱讀[案例名稱]：[簡短描述，省略關鍵內容]（詳細內容請對照書本）」

2. **互動問答型**（type: "question"）：
   - pageRef: 頁碼（數字）
   - questionText: 問題文字
   - displayText: 同 questionText
   - options: 4個選項陣列，每個選項有 label（A/B/C/D）、text（選項文字）、isCorrect（boolean）
   - correctAnswer: 正確選項的 label（A/B/C/D）
   - explanation: 解析說明（引用書本頁碼）
   
   **重要**：選項設計規則：
   - 選項文字必須是書本原文中的**連續片段**（10~16個字）
   - 4個選項都是同一段原文的**不同亂序排列**
   - 只有一個選項與原文完全一致（正確答案）
   - 其他三個選項是同樣文字的不同排列組合
   - 這樣學生必須翻書對照原文才能選對，無法靠常識猜測

3. **提示說明型**（type: "notice"）：
   - displayText: 學習完成後的引導提示

請直接回傳 JSON 陣列，不要有其他說明文字。格式範例：
[
  {"type":"case_study","pageRef":35,"caseLabel":"案例一","displayText":"請翻到第35頁，閱讀案例一：誠實信用原則的適用（詳細內容請對照書本）"},
  {"type":"question","pageRef":35,"questionText":"案例中，誠實信用原則在債法中的地位為何？請翻到第35頁找出正確答案。","displayText":"案例中，誠實信用原則在債法中的地位為何？請翻到第35頁找出正確答案。","options":[{"label":"A","text":"踐具有非常重要的作用","isCorrect":true},{"label":"B","text":"踐具有非常重要的用作","isCorrect":false},{"label":"C","text":"有踐具非常重要的作用","isCorrect":false},{"label":"D","text":"非有踐具常重要的作用","isCorrect":false}],"correctAnswer":"A","explanation":"詳見第35頁第二段，原文為『踐具有非常重要的作用』。"},
  {"type":"notice","displayText":"本章節學習完畢！你可以針對以上內容提問，或繼續下一章節。"}
]`;

            let generated: any[] = [];
            try {
              const response = await invokeLLM({
                messages: [
                  { role: "system", content: "你是專業教師，請嚴格按照指定 JSON 格式回傳，不要有任何額外說明。" },
                  { role: "user", content: prompt },
                ],
                response_format: { type: "json_object" } as any,
              });
              const content = response.choices?.[0]?.message?.content || "[]";
              let parsed: any;
              try { parsed = JSON.parse(content); } catch {
                const match = content.match(/\[\s*\{[\s\S]*\}\s*\]/);
                parsed = match ? JSON.parse(match[0]) : [];
              }
              generated = Array.isArray(parsed) ? parsed : (parsed.items || parsed.data || []);
            } catch (e) {
              console.error(`[AutoGen] AI 備課生成失敗 (chapter ${chapter.id}):`, e);
              continue;
            }

            for (let i = 0; i < generated.length; i++) {
              const item = generated[i];
              if (!item.type || !item.displayText) continue;
              const qaType = item.type === 'case_study' ? 'case_study'
                : item.type === 'question' ? 'question' : 'notice';
              await db.insert(smartBookUnitQA).values({
                bookId: input.bookId,
                chapterId: chapter.id,
                qaType,
                pageRef: item.pageRef || null,
                caseLabel: item.caseLabel ? String(item.caseLabel).slice(0, 100) : null,
                displayText: item.displayText,
                questionText: item.questionText || null,
                options: item.options ? JSON.stringify(item.options) : null,
                correctAnswer: item.correctAnswer || null,
                explanation: item.explanation || null,
                sortOrder: i,
                createdBy: ctx.user.id,
              });
              totalGenerated++;
            }
          }
          console.log(`[AutoGen] 完成 jobId=${jobId}, 共生成 ${totalGenerated} 個項目`);
        } catch (e) {
          console.error(`[AutoGen] 背景任務失敗 jobId=${jobId}:`, e);
        }
      });

      // 立即回傳，不等待 AI 完成
      return { 
        success: true, 
        jobId,
        chaptersCount: targetChapters.length,
        message: `AI 備課任務已啟動，正在為 ${targetChapters.length} 個章節生成學習腳本，請稍後重新整理頁面查看結果。` 
      };
    }),

  // 查詢 AI 備課進度（透過計算已生成的項目數）
  getAutoGenProgress: adminProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number().optional() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { count: 0 };
      const conditions = [eq(smartBookUnitQA.bookId, input.bookId)];
      if (input.chapterId) conditions.push(eq(smartBookUnitQA.chapterId, input.chapterId));
      const [result] = await db.select({ count: sql<number>`count(*)` })
        .from(smartBookUnitQA).where(and(...conditions));
      return { count: Number(result?.count || 0) };
    }),

  // 查詢全書一鍵出題進度（前端輪詢用）
  getQuizAutoGenProgress: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const progress = quizGenProgressMap.get(input.bookId);
      if (!progress) return { status: 'idle' as const, current: 0, total: 0, currentChapterTitle: '', totalGenerated: 0 };
      return progress;
    }),

  // ===========================
  // 全書一鍵出選擇題（批次為每個章節生成選擇題存入 smartBookReviewQuestions）
  // ===========================
  autoGenerateAllChaptersQuiz: adminProcedure
    .input(z.object({
      bookId: z.number(),
      replaceExisting: z.boolean().default(false),
      questionsPerChapter: z.number().min(1).max(30).default(5), // 每章節出幾題
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      quizMode: z.enum(['variation', 'option_swap', 'both']).default('variation'),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得書本資訊
      const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

      // 取得所有章節
      const allChapters = await db.select().from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder));

      if (allChapters.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到章節，請先建立章節" });
      }

      const jobId = `quiz-autogen-${input.bookId}-${Date.now()}`;
      const BATCH_SIZE = 5; // 每批處理 5 道考古題

      // 初始化進度
      quizGenProgressMap.set(input.bookId, {
        jobId,
        status: 'running',
        current: 0,
        total: allChapters.length,
        currentChapterTitle: '準備中...',
        totalGenerated: 0,
        startedAt: Date.now(),
      });

      // 章節報告（用於完成後回傳）
      type ChapterReport = {
        chapterId: number;
        chapterTitle: string;
        examSourceCount: number; // 考古題數量
        generated: number;       // 新出題數
        skipped: number;         // 重複跳過數
        status: 'done' | 'skipped' | 'error';
      };
      const chapterReports: ChapterReport[] = [];

      // 背景執行，不等待
      setImmediate(async () => {
        try {
          let totalGenerated = 0;
          for (const chapter of allChapters) {
            const report: ChapterReport = {
              chapterId: chapter.id,
              chapterTitle: chapter.title,
              examSourceCount: 0,
              generated: 0,
              skipped: 0,
              status: 'skipped',
            };
            chapterReports.push(report);
            // 更新進度
            quizGenProgressMap.set(input.bookId, {
              jobId,
              status: 'running',
              current: chapterReports.length,
              total: allChapters.length,
              currentChapterTitle: chapter.title,
              totalGenerated,
              startedAt: quizGenProgressMap.get(input.bookId)?.startedAt ?? Date.now(),
            });
            try {
              // 若要替換，先刪除現有題目
              if (input.replaceExisting) {
                await db.delete(smartBookReviewQuestions)
                  .where(and(
                    eq(smartBookReviewQuestions.bookId, input.bookId),
                    eq(smartBookReviewQuestions.chapterId, chapter.id),
                  ));
              }

              // ===== 查詢此章節的考古題（approved 狀態）=====
              const examSourceQs = await db
                .select({
                  id: examSourceQuestions.id,
                  examName: examSourceQuestions.examName,
                  questionNo: examSourceQuestions.questionNo,
                  question: examSourceQuestions.question,
                  options: examSourceQuestions.options,
                  correctIndex: examSourceQuestions.correctIndex,
                  explanation: examSourceQuestions.explanation,
                  sourcePage: examSourceQuestions.sourcePage,
                  sourceLabel: examSourceQuestions.sourceLabel,
                })
                .from(examSourceQuestions)
                .where(and(
                  eq(examSourceQuestions.bookId, input.bookId),
                  eq(examSourceQuestions.chapterId, chapter.id),
                  eq(examSourceQuestions.status, 'approved'),
                ))
                .limit(200); // 支援最多 200 道考古題

              report.examSourceCount = examSourceQs.length;

              // 若此章節無考古題，跳過不出題
              if (examSourceQs.length === 0) {
                console.log(`[QuizAutoGen] 章節 ${chapter.id}(${chapter.title}) 無考古題，跳過`);
                report.status = 'skipped';
                continue;
              }

              // 決定要出哪些模式
              const modesToGenerate: Array<'variation' | 'option_swap'> = input.quizMode === 'both'
                ? ['variation', 'option_swap']
                : [input.quizMode];

              report.status = 'done';

              for (const currentMode of modesToGenerate) {
                const modeDesc = currentMode === 'variation'
                  ? '變化題（根據原題改變數字、情境或條件，出相似但不同的新題目，不能直接複製原題）'
                  : '換選項（保留原題題幹，重新設計 ABCD 選項，讓干擾選項更有迷惑性）';

                // ===== 1 對 1 分批出題：每批 BATCH_SIZE 道考古題 =====
                for (let batchStart = 0; batchStart < examSourceQs.length; batchStart += BATCH_SIZE) {
                  const batch = examSourceQs.slice(batchStart, batchStart + BATCH_SIZE);

                  // 組合本批考古題文字
                  const batchText = batch.map((q, idx) => {
                    let rawOpts: string[];
                    try { rawOpts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options as string[]; } catch { rawOpts = []; }
                    const opts = rawOpts.map((o, i) => `  ${String.fromCharCode(65+i)}. ${o}`).join('\n');
                    const label = q.sourceLabel || `${q.examName} 第${q.questionNo}題`;
                    const pageInfo = q.sourcePage ? `（PDF第${q.sourcePage}頁）` : '';
                    return `【原題 ${idx+1}】來源：${label}${pageInfo}\n題目：${q.question}\n選項：\n${opts}\n正確答案：${String.fromCharCode(65 + q.correctIndex)}\n解析：${q.explanation || ''}\n`;
                  }).join('\n---\n');

                  // 本批來源對照表
                  const batchSourceInfoMap = batch.map(q => {
                    const label = q.sourceLabel || `${q.examName} 第${q.questionNo}題`;
                    return q.sourcePage ? `${label}（PDF第${q.sourcePage}頁）` : label;
                  });

                  const batchCount = batch.length;
                  // 難度分布（按比例）
                  let easyCount: number, mediumCount: number, hardCount: number;
                  if (input.difficulty === 'easy') {
                    easyCount = batchCount; mediumCount = 0; hardCount = 0;
                  } else if (input.difficulty === 'medium') {
                    easyCount = 0; mediumCount = batchCount; hardCount = 0;
                  } else if (input.difficulty === 'hard') {
                    easyCount = 0; mediumCount = 0; hardCount = batchCount;
                  } else {
                    easyCount = Math.max(1, Math.round(batchCount * 0.4));
                    hardCount = Math.max(1, Math.round(batchCount * 0.2));
                    mediumCount = batchCount - easyCount - hardCount;
                  }

                  const prompt = `你是一位出題老師，請根據以下 ${batchCount} 道考古題原題，每道原題各出 1 道對應的選擇題（四選一），共出 ${batchCount} 道題。
書名：${book.title}
章節：${chapter.title}
出題模式：${modeDesc}
難度分布要求：
- 簡單（easy）：${easyCount} 道
- 中度（medium）：${mediumCount} 道
- 困難（hard）：${hardCount} 道

【考古題原題（每道原題各出 1 道對應題）】
${batchText}

要求：
1. 必須出 ${batchCount} 道題，每道新題對應一道原題（1 對 1）
2. sourceRef 填入對應的原題序號（1 到 ${batchCount}）
3. 四個選項中只有一個正確答案
4. 提供簡短的解析說明（hint）
5. 每道題必須標注難度（difficulty）：easy / medium / hard`;

                  const llmResponse = await invokeLLM({
                    messages: [
                      { role: 'system', content: '你是一位專業的出題老師，只輸出 JSON，不輸出任何其他文字。' },
                      { role: 'user', content: prompt },
                    ],
                    response_format: {
                      type: 'json_schema',
                      json_schema: {
                        name: 'review_quiz',
                        strict: true,
                        schema: {
                          type: 'object',
                          properties: {
                            questions: {
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  question: { type: 'string' },
                                  options: { type: 'array', items: { type: 'string' } },
                                  correctIndex: { type: 'integer' },
                                  hint: { type: 'string' },
                                  difficulty: { type: 'string' },
                                  sourceRef: { type: 'integer' },
                                },
                                required: ['question', 'options', 'correctIndex', 'hint', 'difficulty', 'sourceRef'],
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

                  let aiQuestions: Array<{ question: string; options: string[]; correctIndex: number; hint: string; difficulty: string; sourceRef?: number }> = [];
                  try {
                    const raw = llmResponse.choices?.[0]?.message?.content || '{}';
                    const parsed = JSON.parse(raw);
                    aiQuestions = parsed.questions || [];
                  } catch {
                    console.error(`[QuizAutoGen] 章節 ${chapter.id} mode=${currentMode} batch=${batchStart} AI 回傳解析失敗`);
                    continue;
                  }

                  // 去重後存入題庫
                  for (const q of aiQuestions) {
                    const hashInput = q.question + JSON.stringify(q.options);
                    const contentHash = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 64);

                    const [existing] = await db
                      .select({ id: smartBookReviewQuestions.id })
                      .from(smartBookReviewQuestions)
                      .where(and(
                        eq(smartBookReviewQuestions.bookId, input.bookId),
                        eq(smartBookReviewQuestions.chapterId, chapter.id),
                        eq(smartBookReviewQuestions.contentHash, contentHash),
                      ))
                      .limit(1);

                    if (existing) {
                      report.skipped++;
                      continue;
                    }

                    const difficultyVal = (['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : 'medium') as 'easy' | 'medium' | 'hard';
                    // 從 sourceRef 取得來源資訊（1-based index，相對於本批）
                    const srcIdx = (q.sourceRef ?? 1) - 1;
                    const sourceInfo = batchSourceInfoMap[srcIdx] ?? batchSourceInfoMap[0] ?? undefined;
                    await db.insert(smartBookReviewQuestions).values({
                      bookId: input.bookId,
                      chapterId: chapter.id,
                      question: q.question,
                      options: q.options,
                      correctIndex: q.correctIndex,
                      hint: q.hint,
                      difficulty: difficultyVal,
                      quizMode: currentMode,
                      contentHash,
                      sourceInfo,
                    });
                    report.generated++;
                    totalGenerated++;
                  }
                } // end for batchStart
              } // end for modesToGenerate

              console.log(`[QuizAutoGen] 章節 ${chapter.id}(${chapter.title}) 考古題 ${report.examSourceCount} 道，新出 ${report.generated} 題，跳過 ${report.skipped} 題`);
              // 章節完成後即時更新進度（含 totalGenerated）
              quizGenProgressMap.set(input.bookId, {
                jobId,
                status: 'running',
                current: chapterReports.length,
                total: allChapters.length,
                currentChapterTitle: chapter.title,
                totalGenerated,
                startedAt: quizGenProgressMap.get(input.bookId)?.startedAt ?? Date.now(),
              });
            } catch (chapterErr) {
              console.error(`[QuizAutoGen] 章節 ${chapter.id} 生成失敗:`, chapterErr);
              const r = chapterReports.find(r => r.chapterId === chapter.id);
              if (r) r.status = 'error';
            }
          }
          console.log(`[QuizAutoGen] 完成 jobId=${jobId}, 共生成 ${totalGenerated} 題`);
          // 更新進度為完成
          quizGenProgressMap.set(input.bookId, {
            jobId,
            status: 'done',
            current: allChapters.length,
            total: allChapters.length,
            currentChapterTitle: '已完成',
            totalGenerated,
            startedAt: quizGenProgressMap.get(input.bookId)?.startedAt ?? Date.now(),
          });
          // 將報告存入 in-memory map 供前端查詢
          quizAutoGenReports.set(jobId, { done: true, totalGenerated, chapterReports, completedAt: Date.now() });
        } catch (e) {
          console.error(`[QuizAutoGen] 背景任務失敗 jobId=${jobId}:`, e);
          quizAutoGenReports.set(jobId, { done: true, totalGenerated: 0, chapterReports, completedAt: Date.now(), error: String(e) });
        }
      });

      return {
        success: true,
        jobId,
        chaptersCount: allChapters.length,
        message: `AI 出題任務已啟動（1 對 1 模式），正在為 ${allChapters.length} 個章節依考古題逐一出題，請稍後查詢進度。`,
      };
    }),

  // 查詢考古題出題報告（前端輪詢用）
  getQuizAutoGenReport: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(async ({ input }) => {
      const report = quizAutoGenReports.get(input.jobId);
      if (!report) {
        return { done: false, totalGenerated: 0, chapterReports: [], completedAt: 0 };
      }
      return report;
    }),

  // 取得各章節題目數量（用於管理後台顯示）
  getChapterQuizCounts: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { counts: {} };
      const results = await db
        .select({
          chapterId: smartBookUnitQA.chapterId,
          total: sql<number>`count(*)`,
          questions: sql<number>`sum(case when ${smartBookUnitQA.qaType} = 'question' then 1 else 0 end)`,
        })
        .from(smartBookUnitQA)
        .where(eq(smartBookUnitQA.bookId, input.bookId))
        .groupBy(smartBookUnitQA.chapterId);
      const counts: Record<number, { total: number; questions: number }> = {};
      for (const r of results) {
        counts[r.chapterId] = { total: Number(r.total), questions: Number(r.questions || 0) };
      }
      return { counts };
    }),

  // ===========================
  // 一鍵全書出題（從 Markdown 直接出題，不依賴知識點）
  // ===========================

  // in-memory 進度追蹤（bookId → 進度）
  // 注意：這是模組層級的 Map，重啟後會清空

  autoGenerateQuizFromMarkdown: adminProcedure
    .input(z.object({
      bookId: z.number(),
      questionsPerChapter: z.number().min(1).max(30).default(5),
      replaceExisting: z.boolean().default(false),
      quizMode: z.enum(['option_swap', 'variation']).default('variation'), // 換選項 or 變化題
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const [book] = await db.select({ title: smartBooks.title, totalPages: smartBooks.totalPages })
        .from(smartBooks).where(eq(smartBooks.id, input.bookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

      const allChapters = await db.select()
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder));

      if (allChapters.length === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "找不到章節" });
      }

      // 修正 endPage=0 的章節：用下一章節的 startPage-1 或書本 totalPages 作為 fallback
      const totalPages = book.totalPages ?? 9999;
      for (let i = 0; i < allChapters.length; i++) {
        if (!allChapters[i].endPage || allChapters[i].endPage <= 0) {
          // 找下一個同層或父層章節的 startPage
          const nextChapter = allChapters.slice(i + 1).find(c => c.parentChapterId === allChapters[i].parentChapterId || c.parentChapterId === null);
          allChapters[i] = { ...allChapters[i], endPage: nextChapter ? nextChapter.startPage - 1 : totalPages };
        }
      }

      const jobId = `quiz-md-${input.bookId}-${Date.now()}`;
      const qCount = input.questionsPerChapter;
      const quizMode = input.quizMode;
      const difficulty = input.difficulty;
      const difficultyLabel = difficulty === 'easy' ? '簡單（基礎概念，直接考定義或基本原則）' : difficulty === 'hard' ? '困難（需要深度理解、計算或綜合分析）' : '中等（需要理解概念並能應用）';

      // 初始化進度
      quizGenProgressMap.set(input.bookId, {
        jobId,
        status: 'running',
        current: 0,
        total: allChapters.length,
        currentChapterTitle: '',
        totalGenerated: 0,
        startedAt: Date.now(),
      });

      // 背景執行
      setImmediate(async () => {
        let totalGenerated = 0;
        for (let i = 0; i < allChapters.length; i++) {
          const chapter = allChapters[i];
          try {
            quizGenProgressMap.set(input.bookId, {
              jobId,
              status: 'running',
              current: i,
              total: allChapters.length,
              currentChapterTitle: chapter.title,
              totalGenerated,
              startedAt: quizGenProgressMap.get(input.bookId)?.startedAt ?? Date.now(),
            });

            // 若要替換，先刪除現有題目
            if (input.replaceExisting) {
              await db.delete(smartBookReviewQuestions)
                .where(and(
                  eq(smartBookReviewQuestions.bookId, input.bookId),
                  eq(smartBookReviewQuestions.chapterId, chapter.id),
                ));
            }

            // 取得該章節頁碼範圍的 Markdown 內容
            const mdRows = await db
              .select({ response: pageAiResponseCache.response, page: pageAiResponseCache.page })
              .from(pageAiResponseCache)
              .where(and(
                eq(pageAiResponseCache.bookId, input.bookId),
                eq(pageAiResponseCache.questionType, 'page_markdown'),
                sql`${pageAiResponseCache.page} >= ${chapter.startPage} AND ${pageAiResponseCache.page} <= ${chapter.endPage}`,
              ))
              .orderBy(asc(pageAiResponseCache.page));

            // 合併 Markdown 內容（最多取前 8000 字避免 token 過長）
            let markdownContent = mdRows.map(r => r.response).join('\n\n');
            if (markdownContent.length > 8000) markdownContent = markdownContent.slice(0, 8000);

            console.log(`[QuizMdGen] 章節 ${chapter.id}(${chapter.title}) startPage=${chapter.startPage} endPage=${chapter.endPage} mdRows=${mdRows.length} mdLen=${markdownContent.length}`);

            // 若沒有 Markdown 內容，改用原始文字備用
            if (!markdownContent.trim()) {
              console.log(`[QuizMdGen] 章節 ${chapter.id}(${chapter.title}) 無 Markdown，改用原始文字`);
              // 嘗試用 page_raw_text 備用
              const rawRows = await db
                .select({ response: pageAiResponseCache.response, page: pageAiResponseCache.page })
                .from(pageAiResponseCache)
                .where(and(
                  eq(pageAiResponseCache.bookId, input.bookId),
                  eq(pageAiResponseCache.questionType, 'page_raw_text'),
                  sql`${pageAiResponseCache.page} >= ${chapter.startPage} AND ${pageAiResponseCache.page} <= ${chapter.endPage}`,
                ))
                .orderBy(asc(pageAiResponseCache.page));
              markdownContent = rawRows.map(r => r.response).join('\n\n');
              if (markdownContent.length > 8000) markdownContent = markdownContent.slice(0, 8000);
              console.log(`[QuizMdGen] 章節 ${chapter.id} 原始文字 rawRows=${rawRows.length} rawLen=${markdownContent.length}`);
              // 如果連原始文字也沒有，跳過
              if (!markdownContent.trim()) {
                console.log(`[QuizMdGen] 章節 ${chapter.id}(${chapter.title}) 連原始文字也無，跳過`);
                continue;
              }
            }

            // 取得現有題目（去重用）
            const existingQs = await db
              .select({ question: smartBookReviewQuestions.question })
              .from(smartBookReviewQuestions)
              .where(and(
                eq(smartBookReviewQuestions.bookId, input.bookId),
                eq(smartBookReviewQuestions.chapterId, chapter.id),
              ))
              .limit(50);
            const existingQTexts = existingQs.map(q => q.question).join('\n');

            // 根據 quizMode 決定 prompt 策略
            const modeInstruction = quizMode === 'option_swap'
              ? `出題模式：【換選項模式】
- 請根據章節內容出 ${qCount} 道選擇題
- 題目題幹要考察章節中的重要知識點
- 重點要求：四個選項（ABCD）必須全部重新設計，不得使用書中原有的選項文字
- 干擾選項要有迷惑性，讓學生必須真正理解才能選出正確答案
- 難度：${difficultyLabel}`
              : `出題模式：【變化題模式】
- 請根據章節內容出 ${qCount} 道選擇題
- 改變題目中的數字、情境或問法，出相似但不同的新題目
- 核心概念相同，但題目的具體情境、數字或角度要有所變化
- 難度：${difficultyLabel}`;

            const prompt = `你是一位出題老師，請根據以下書本章節的內容出選擇題（四選一）作為複習測驗。

書名：${book.title}
章節：${chapter.title}

${modeInstruction}

章節內容（Markdown 格式）：
${markdownContent}

${existingQTexts ? `請避免出與以下已有題目重複或高度相似的題目：\n${existingQTexts}\n` : ''}
基本要求：
1. 題目必須完全根據上方章節內容出題，不得超出範圍
2. 四個選項中只有一個正確答案
3. 提供簡短的解析說明（hint），說明正確答案的依據

請以 JSON 格式回傳：
{
  "questions": [
    {
      "question": "題目文字",
      "options": ["A. 選項一", "B. 選項二", "C. 選項三", "D. 選項四"],
      "correctIndex": 0,
      "hint": "解析說明"
    }
  ]
}`;

            const llmResponse = await invokeLLM({
              messages: [
                { role: 'system', content: '你是一位專業的出題老師，只輸出 JSON，不輸出任何其他文字。' },
                { role: 'user', content: prompt },
              ],
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: 'review_quiz',
                  strict: true,
                  schema: {
                    type: 'object',
                    properties: {
                      questions: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            question: { type: 'string' },
                            options: { type: 'array', items: { type: 'string' } },
                            correctIndex: { type: 'integer' },
                            hint: { type: 'string' },
                          },
                          required: ['question', 'options', 'correctIndex', 'hint'],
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

            let aiQuestions: Array<{ question: string; options: string[]; correctIndex: number; hint: string }> = [];
            try {
              const raw = llmResponse.choices?.[0]?.message?.content || '{}';
              const parsed = JSON.parse(raw);
              aiQuestions = parsed.questions || [];
            } catch {
              console.error(`[QuizMdGen] 章節 ${chapter.id} AI 回傳解析失敗`);
              continue;
            }

            // 去重後存入題庫
            for (const q of aiQuestions) {
              const hashInput = q.question + JSON.stringify(q.options);
              const contentHash = crypto.createHash('sha256').update(hashInput).digest('hex').slice(0, 64);
              const [existing] = await db
                .select({ id: smartBookReviewQuestions.id })
                .from(smartBookReviewQuestions)
                .where(and(
                  eq(smartBookReviewQuestions.bookId, input.bookId),
                  eq(smartBookReviewQuestions.chapterId, chapter.id),
                  eq(smartBookReviewQuestions.contentHash, contentHash),
                ))
                .limit(1);
              if (existing) continue;
              await db.insert(smartBookReviewQuestions).values({
                bookId: input.bookId,
                chapterId: chapter.id,
                question: q.question,
                options: q.options,
                correctIndex: q.correctIndex,
                hint: q.hint,
                contentHash,
              });
              totalGenerated++;
            }
            console.log(`[QuizMdGen] 章節 ${chapter.id}(${chapter.title}) 生成 ${aiQuestions.length} 題`);
          } catch (err) {
            console.error(`[QuizMdGen] 章節 ${chapter.id} 失敗:`, err);
          }
        }

        // 完成
        quizGenProgressMap.set(input.bookId, {
          jobId,
          status: 'done',
          current: allChapters.length,
          total: allChapters.length,
          currentChapterTitle: '',
          totalGenerated,
          startedAt: quizGenProgressMap.get(input.bookId)?.startedAt ?? Date.now(),
        });
        console.log(`[QuizMdGen] 完成 bookId=${input.bookId}, 共生成 ${totalGenerated} 題`);
      });

      return { success: true, jobId, chaptersCount: allChapters.length };
    }),

  getQuizGenFromMarkdownProgress: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const progress = quizGenProgressMap.get(input.bookId);
      if (!progress) return { status: 'idle' as const, current: 0, total: 0, currentChapterTitle: '', totalGenerated: 0 };
      return progress;
    }),

  // 查詢選擇題題庫數量（含子章節累計），與學生端顯示一致
  getChapterReviewQuizCounts: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { counts: {} };
      // 取得所有選擇題
      const questions = await db
        .select({ chapterId: smartBookReviewQuestions.chapterId })
        .from(smartBookReviewQuestions)
        .where(eq(smartBookReviewQuestions.bookId, input.bookId));
      // 取得所有章節父子關係
      const allChapters = await db
        .select({ id: smartBookChapters.id, parentChapterId: smartBookChapters.parentChapterId })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId));
      const parentMap: Record<number, number | null> = {};
      for (const ch of allChapters) {
        parentMap[ch.id] = ch.parentChapterId ?? null;
      }
      // 計算每章節題目數（含子章節累加到父章節）
      const counts: Record<number, number> = {};
      for (const q of questions) {
        counts[q.chapterId] = (counts[q.chapterId] ?? 0) + 1;
        const parentId = parentMap[q.chapterId];
        if (parentId != null) {
          counts[parentId] = (counts[parentId] ?? 0) + 1;
        }
      }
      return { counts };
    }),

  // 臨時 debug：查詢章節頁碼與 cache 對應關係
  debugChapterPages: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { bookId: input.bookId, chapters: [], cachePages: [], allMdBookIds: [] };
      const chapters = await db
        .select({ id: smartBookChapters.id, title: smartBookChapters.title, startPage: smartBookChapters.startPage, endPage: smartBookChapters.endPage })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder))
        .limit(20);
      const cachePages = await db
        .select({ page: pageAiResponseCache.page, questionType: pageAiResponseCache.questionType })
        .from(pageAiResponseCache)
        .where(eq(pageAiResponseCache.bookId, input.bookId))
        .orderBy(asc(pageAiResponseCache.page))
        .limit(30);
      // 查詢 cache 裡有 page_markdown 的所有 bookId
      const allMdBookIds = await db
        .selectDistinct({ bookId: pageAiResponseCache.bookId })
        .from(pageAiResponseCache)
        .where(eq(pageAiResponseCache.questionType, 'page_markdown'))
        .limit(20);
      return { bookId: input.bookId, chapters, cachePages, allMdBookIds };
    }),
});
