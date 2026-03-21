import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { invokeLLM } from "../_core/llm-providers";

/**
 * 會計實務助手 Router
 * 功能一：稅務問答（台灣稅法 AI 問答）
 * 功能二：分錄練習（AI 出題 + 批改）
 */
export const accountingRouter = router({
  /**
   * 稅務問答：學生/使用者輸入稅務問題，AI 根據台灣稅法回答
   */
  taxQuery: protectedProcedure
    .input(
      z.object({
        question: z.string().min(1).max(1000),
        conversationHistory: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string(),
            })
          )
          .default([]),
      })
    )
    .mutation(async ({ input }) => {
      const { question, conversationHistory } = input;

      const systemPrompt = `你是一位專精台灣稅務法規的會計師助手，擁有豐富的實務經驗。

你的職責：
1. 根據台灣現行稅法（所得稅法、營業稅法、商業會計法等）回答問題
2. 提供清晰、實用的稅務建議
3. 舉具體例子說明複雜的稅務概念
4. 標注相關法條來源（如：所得稅法第17條）
5. 在回答末尾加上免責聲明

回答風格：
- 使用繁體中文
- 先直接回答問題，再補充說明
- 使用條列式讓內容清晰易讀
- 複雜計算要逐步說明

重要提醒：
- 你的回答僅供參考，實際稅務申報請諮詢專業會計師或稅務機關
- 稅法可能隨時修訂，請以最新公告為準`;

      const messages = [
        { role: "system" as const, content: systemPrompt },
        ...conversationHistory.map((msg) => ({
          role: msg.role as "user" | "assistant",
          content: msg.content,
        })),
        { role: "user" as const, content: question },
      ];

      try {
        const response = await invokeLLM({ messages });
        const answer =
          response.choices?.[0]?.message?.content ?? "抱歉，無法生成回答，請稍後再試。";
        return { answer };
      } catch (error) {
        console.error("[accounting.taxQuery] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "稅務問答服務暫時無法使用，請稍後再試",
        });
      }
    }),

  /**
   * 生成分錄練習題：AI 根據難度和類型生成一道分錄題
   */
  generateJournalPractice: protectedProcedure
    .input(
      z.object({
        difficulty: z.enum(["easy", "medium", "hard"]).default("easy"),
        topic: z
          .enum([
            "basic", // 基本交易
            "asset", // 資產相關
            "depreciation", // 折舊
            "inventory", // 存貨
            "payroll", // 薪資
            "tax", // 稅務
          ])
          .default("basic"),
      })
    )
    .mutation(async ({ input }) => {
      const { difficulty, topic } = input;

      const difficultyMap = {
        easy: "簡單（單一交易，金額整數）",
        medium: "中等（含折舊或稅務，需計算）",
        hard: "困難（多步驟交易或期末調整）",
      };

      const topicMap = {
        basic: "基本買賣交易（現金、應收帳款、應付帳款）",
        asset: "固定資產購置與處分",
        depreciation: "折舊計算（直線法或倍數餘額遞減法）",
        inventory: "存貨進銷存（永續盤存制或定期盤存制）",
        payroll: "薪資費用與代扣所得稅",
        tax: "營業稅（進項稅額、銷項稅額）",
      };

      const systemPrompt = `你是一位會計學教授，專門出分錄練習題。

請生成一道分錄練習題，要求：
- 難度：${difficultyMap[difficulty]}
- 主題：${topicMap[topic]}
- 使用台灣會計科目名稱
- 金額使用新台幣

回傳格式必須是 JSON，結構如下：
{
  "scenario": "交易情境描述（2-3句話，清楚說明交易內容和金額）",
  "hint": "提示（指出需要用到哪些科目，不直接給答案）",
  "correctEntry": [
    { "account": "科目名稱", "debit": 金額或0, "credit": 金額或0 }
  ],
  "explanation": "詳細解析（說明為什麼這樣記帳，借貸邏輯）"
}

注意：correctEntry 中每筆的 debit 和 credit 只能一個有值（另一個為 0）。借方合計必須等於貸方合計。`;

      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: "請出一道練習題" },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "journal_practice",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  scenario: { type: "string" },
                  hint: { type: "string" },
                  correctEntry: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        account: { type: "string" },
                        debit: { type: "number" },
                        credit: { type: "number" },
                      },
                      required: ["account", "debit", "credit"],
                      additionalProperties: false,
                    },
                  },
                  explanation: { type: "string" },
                },
                required: ["scenario", "hint", "correctEntry", "explanation"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices?.[0]?.message?.content;
        if (!content) throw new Error("No content");

        const parsed = JSON.parse(content);
        return parsed as {
          scenario: string;
          hint: string;
          correctEntry: { account: string; debit: number; credit: number }[];
          explanation: string;
        };
      } catch (error) {
        console.error("[accounting.generateJournalPractice] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "生成練習題失敗，請稍後再試",
        });
      }
    }),

  /**
   * 批改分錄：學生提交分錄，AI 批改並給出解析
   */
  gradeJournalEntry: protectedProcedure
    .input(
      z.object({
        scenario: z.string(), // 題目情境
        studentEntry: z.array(
          z.object({
            account: z.string(),
            debit: z.number(),
            credit: z.number(),
          })
        ), // 學生的分錄
        correctEntry: z.array(
          z.object({
            account: z.string(),
            debit: z.number(),
            credit: z.number(),
          })
        ), // 正確答案
        explanation: z.string(), // 題目解析
      })
    )
    .mutation(async ({ input }) => {
      const { scenario, studentEntry, correctEntry, explanation } = input;

      const systemPrompt = `你是一位嚴謹但友善的會計老師，正在批改學生的分錄作業。

請根據題目情境、學生的分錄和正確答案，給出詳細的批改結果。

回傳格式必須是 JSON：
{
  "isCorrect": true/false,
  "score": 0-100的分數,
  "feedback": "整體評語（2-3句話，鼓勵為主）",
  "errors": ["錯誤1說明", "錯誤2說明"],
  "tips": "學習建議（如何避免同類錯誤）"
}

評分標準：
- 科目正確且金額正確：100分
- 科目正確但金額錯誤：60分
- 借貸方向正確但科目名稱略有差異（如「現金」vs「庫存現金」）：85分
- 借貸完全相反：30分
- 完全錯誤：0分`;

      const userMessage = `題目：${scenario}

學生的分錄：
${studentEntry.map((e) => `${e.debit > 0 ? "借" : "貸"} ${e.account} ${e.debit || e.credit}`).join("\n")}

正確答案：
${correctEntry.map((e) => `${e.debit > 0 ? "借" : "貸"} ${e.account} ${e.debit || e.credit}`).join("\n")}

題目解析：${explanation}`;

      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "journal_grade",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  isCorrect: { type: "boolean" },
                  score: { type: "number" },
                  feedback: { type: "string" },
                  errors: { type: "array", items: { type: "string" } },
                  tips: { type: "string" },
                },
                required: ["isCorrect", "score", "feedback", "errors", "tips"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices?.[0]?.message?.content;
        if (!content) throw new Error("No content");

        const parsed = JSON.parse(content);
        return parsed as {
          isCorrect: boolean;
          score: number;
          feedback: string;
          errors: string[];
          tips: string;
        };
      } catch (error) {
        console.error("[accounting.gradeJournalEntry] 錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "批改服務暫時無法使用，請稍後再試",
        });
      }
    }),
});
