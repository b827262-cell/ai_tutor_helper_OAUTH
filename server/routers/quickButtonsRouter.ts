/**
 * 自訂快捷按鈕 Router
 * 管理員可為每本書設定自訂快捷按鈕，學生按下後可互動填空並送給 AI
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { smartBookQuickButtons } from "../../drizzle/schema";
import { eq, asc } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";

// ===== 管理員 CRUD =====
export const quickButtonsAdminRouter = router({
  // 取得書本的所有自訂快捷按鈕
  list: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      return db
        .select()
        .from(smartBookQuickButtons)
        .where(eq(smartBookQuickButtons.bookId, input.bookId))
        .orderBy(asc(smartBookQuickButtons.sortOrder), asc(smartBookQuickButtons.id));
    }),

  // 新增自訂快捷按鈕
  create: adminProcedure
    .input(z.object({
      bookId: z.number(),
      label: z.string().min(1).max(100),
      inputType: z.enum(['none', 'abcd', 'text']).default('none'),
      promptTemplate: z.string().min(1),
      abcdLabel: z.string().max(200).nullish(),
      textLabel: z.string().max(200).nullish(),
      sortOrder: z.number().default(0),
      enableCache: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const now = Date.now();
      await db.insert(smartBookQuickButtons).values({
        bookId: input.bookId,
        label: input.label,
        inputType: input.inputType,
        promptTemplate: input.promptTemplate,
        abcdLabel: input.abcdLabel ?? null,
        textLabel: input.textLabel ?? null,
        sortOrder: input.sortOrder,
        isEnabled: 1,
        enableCache: input.enableCache ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });
      return { success: true };
    }),

  // 更新自訂快捷按鈕
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      label: z.string().min(1).max(100).optional(),
      inputType: z.enum(['none', 'abcd', 'text']).optional(),
      promptTemplate: z.string().min(1).optional(),
      abcdLabel: z.string().max(200).nullish(),
      textLabel: z.string().max(200).nullish(),
      sortOrder: z.number().optional(),
      isEnabled: z.boolean().optional(),
      enableCache: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, isEnabled, enableCache, ...rest } = input;
      const updateData: Record<string, unknown> = { ...rest, updatedAt: Date.now() };
      if (isEnabled !== undefined) updateData.isEnabled = isEnabled ? 1 : 0;
      if (enableCache !== undefined) updateData.enableCache = enableCache ? 1 : 0;
      // 移除 undefined 值
      Object.keys(updateData).forEach(k => updateData[k] === undefined && delete updateData[k]);
      await db.update(smartBookQuickButtons).set(updateData).where(eq(smartBookQuickButtons.id, id));
      return { success: true };
    }),

  // 刪除自訂快捷按鈕
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.delete(smartBookQuickButtons).where(eq(smartBookQuickButtons.id, input.id));
      return { success: true };
    }),

  // 套用到指定書本：把這本書的自訂按鈕複製到選定的書本
  applyToBooks: adminProcedure
    .input(z.object({ bookId: z.number(), targetBookIds: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 取得來源書本的所有按鈕
      const sourceButtons = await db
        .select()
        .from(smartBookQuickButtons)
        .where(eq(smartBookQuickButtons.bookId, input.bookId))
        .orderBy(asc(smartBookQuickButtons.sortOrder), asc(smartBookQuickButtons.id));
      if (sourceButtons.length === 0) return { success: true, copiedTo: 0 };
      const now = Date.now();
      let totalAdded = 0;
      for (const targetBookId of input.targetBookIds) {
        if (targetBookId === input.bookId) continue;
        // 取得目標書本已有的按鈕名稱
        const existingBtns = await db
          .select({ label: smartBookQuickButtons.label })
          .from(smartBookQuickButtons)
          .where(eq(smartBookQuickButtons.bookId, targetBookId));
        const existingLabels = new Set(existingBtns.map(b => b.label));
        // 只新增目標書本沒有的按鈕（以 label 判斷重複）
        for (const btn of sourceButtons) {
          if (existingLabels.has(btn.label)) continue;
          await db.insert(smartBookQuickButtons).values({
            bookId: targetBookId,
            label: btn.label,
            inputType: btn.inputType,
            promptTemplate: btn.promptTemplate,
            abcdLabel: btn.abcdLabel,
            textLabel: btn.textLabel,
            sortOrder: btn.sortOrder,
            isEnabled: btn.isEnabled,
            createdAt: now,
            updatedAt: now,
          });
          totalAdded++;
        }
      }
      return { success: true, copiedTo: input.targetBookIds.length, totalAdded };
    }),

  // AI 根據按鈕文字自動產生 prompt template
  generatePrompt: adminProcedure
    .input(z.object({
      label: z.string().min(1).max(100),
      inputType: z.enum(['none', 'abcd', 'text']),
    }))
    .mutation(async ({ input }) => {
      const { label, inputType } = input;
      const systemPrompt = `你是一位教育 AI 助手，幫助老師設計智能快捷按鈕的 prompt 模板。
請根據按鈕文字，生成一個適合學生使用的 prompt 模板。
規則：
- 模板要清楚、自然、適合學生使用
- 如果 inputType 是 abcd，模板中需包含 {questionNum}（題號）、{answer}（正確答案）、{wrongOptions}（錯誤選項說明，可能為空字串）
- 如果 inputType 是 text，模板中需包含 {userInput}（學生輸入的文字）
- 如果 inputType 是 none，直接生成完整 prompt，不需要佔位符
- 只回傳 prompt 模板文字，不要加任何說明`;

      let userPrompt = `按鈕文字：「${label}」\n輸入類型：${inputType}`;
      if (inputType === 'abcd') {
        userPrompt += `\n\n範例模板（請根據按鈕文字調整）：
「請問第 {questionNum} 題的正確答案是 {answer}，請幫我解釋為什麼答案是 {answer}？{wrongOptions}」

其中 {wrongOptions} 的內容會是「以及為什麼 {wrongOptions} 是錯的？」或空字串`;
      } else if (inputType === 'text') {
        userPrompt += `\n\n範例模板：「{userInput}」`;
      }

      try {
        const response = await invokeLLM({
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        });
        const content = response?.choices?.[0]?.message?.content ?? '';
        return { promptTemplate: content.trim() };
      } catch (err: any) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `AI 生成失敗: ${err?.message}` });
      }
    }),
});

// ===== 學生端：取得書本的啟用快捷按鈕 =====
export const quickButtonsStudentRouter = router({
  list: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db
        .select()
        .from(smartBookQuickButtons)
        .where(eq(smartBookQuickButtons.bookId, input.bookId))
        .orderBy(asc(smartBookQuickButtons.sortOrder), asc(smartBookQuickButtons.id));
      return rows.filter(r => r.isEnabled === 1);
    }),
});
