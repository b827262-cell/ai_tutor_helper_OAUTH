import { z } from "zod";
import { publicProcedure, protectedProcedure, teacherProcedure, router } from "../_core/trpc";
import * as db from "../db";
import { invokeLLM } from "../_core/llm";

/**
 * 學生問題收集系統 Router
 * 
 * 功能：
 * 1. 學生可以標記考題或提交問題
 * 2. AI 自動分類問題
 * 3. 老師/助教可以查看和回覆問題
 * 4. 問題可以轉換為 FAQ
 */

export const studentQuestionsRouter = router({
  /**
   * 收集學生問題（從考題標記或對話記錄）
   */
  collectQuestion: protectedProcedure
    .input(
      z.object({
        sourceType: z.enum(["exam_question", "conversation", "manual"]),
        questionId: z.number().optional(),
        conversationId: z.number().optional(),
        questionTitle: z.string().optional(),
        questionContent: z.string(),
        studentAnswer: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const userId = ctx.user.id;

      // 如果沒有提供標題，使用 AI 自動生成
      let questionTitle = input.questionTitle;
      if (!questionTitle) {
        const titleResponse = await invokeLLM({
          messages: [
            {
              role: "system",
              content: "你是一個教育分析專家。請為以下學生問題生成一個簡短的標題（不超過 50 字）。",
            },
            {
              role: "user",
              content: `問題內容：${input.questionContent}`,
            },
          ],
        });
        questionTitle = titleResponse.choices[0].message.content.trim();
      }

      // 使用 AI 自動分類問題
      const classificationResponse = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一個教育分析專家，請分析以下學生問題並提取資訊。

請以 JSON 格式返回：
{
  "category": "學科分類（例如：微積分、線性代數、機率統計）",
  "topic": "主題（例如：極限、導數、積分）",
  "difficulty": "easy/medium/hard",
  "keywords": ["關鍵字1", "關鍵字2", "關鍵字3"]
}`,
          },
          {
            role: "user",
            content: `問題內容：${input.questionContent}`,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "question_classification",
            strict: true,
            schema: {
              type: "object",
              properties: {
                category: { type: "string", description: "學科分類" },
                topic: { type: "string", description: "主題" },
                difficulty: { type: "string", enum: ["easy", "medium", "hard"], description: "難度" },
                keywords: { type: "array", items: { type: "string" }, description: "關鍵字列表" },
              },
              required: ["category", "topic", "difficulty", "keywords"],
              additionalProperties: false,
            },
          },
        },
      });

      const classification = JSON.parse(classificationResponse.choices[0].message.content);

      // 創建學生問題記錄
      const questionId = await db.createStudentQuestion({
        userId,
        sourceType: input.sourceType,
        questionId: input.questionId,
        conversationId: input.conversationId,
        questionTitle,
        questionContent: input.questionContent,
        studentAnswer: input.studentAnswer,
        category: classification.category,
        topic: classification.topic,
        difficulty: classification.difficulty,
        keywords: JSON.stringify(classification.keywords),
        status: "pending",
        priority: "medium",
      });

      return {
        success: true,
        questionId,
        classification,
      };
    }),

  /**
   * 獲取學生問題列表（老師/助教專用）
   */
  listQuestions: teacherProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
        status: z.enum(["pending", "reviewing", "answered", "resolved", "archived"]).optional(),
        category: z.string().optional(),
        priority: z.enum(["low", "medium", "high"]).optional(),
      })
    )
    .query(async ({ input }) => {
      return await db.listStudentQuestions(input);
    }),

  /**
   * 獲取學生問題詳情
   */
  getQuestionDetail: teacherProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const question = await db.getStudentQuestionById(input.id);
      
      // 增加查看次數
      await db.incrementQuestionViewCount(input.id);
      
      return question;
    }),

  /**
   * 老師回覆學生問題
   */
  replyToQuestion: teacherProcedure
    .input(
      z.object({
        id: z.number(),
        reply: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await db.replyToStudentQuestion(input.id, input.reply, ctx.user.id);
      
      return { success: true };
    }),

  /**
   * 更新問題狀態
   */
  updateQuestionStatus: teacherProcedure
    .input(
      z.object({
        id: z.number(),
        status: z.enum(["pending", "reviewing", "answered", "resolved", "archived"]),
      })
    )
    .mutation(async ({ input }) => {
      await db.updateStudentQuestion(input.id, { status: input.status });
      
      return { success: true };
    }),

  /**
   * 更新問題優先級
   */
  updateQuestionPriority: teacherProcedure
    .input(
      z.object({
        id: z.number(),
        priority: z.enum(["low", "medium", "high"]),
      })
    )
    .mutation(async ({ input }) => {
      await db.updateStudentQuestion(input.id, { priority: input.priority });
      
      return { success: true };
    }),

  /**
   * 刪除學生問題
   */
  deleteQuestion: teacherProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteStudentQuestion(input.id);
      
      return { success: true };
    }),

  /**
   * 將學生問題轉換為 FAQ
   */
  convertToFAQ: teacherProcedure
    .input(
      z.object({
        questionId: z.number(),
        answer: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 獲取問題詳情
      const question = await db.getStudentQuestionById(input.questionId);
      
      if (!question) {
        throw new Error("問題不存在");
      }

      // 創建 FAQ
      const faqId = await db.createFAQ({
        question: question.questionContent,
        answer: input.answer,
        category: question.category || "其他",
        topic: question.topic || undefined,
        tags: question.keywords || undefined,
        createdBy: ctx.user.id,
        status: "published",
      });

      // 更新學生問題，關聯到 FAQ
      await db.updateStudentQuestion(input.questionId, {
        faqId,
        status: "answered",
      });

      return {
        success: true,
        faqId,
      };
    }),

  /**
   * 獲取問題統計資訊
   */
  getQuestionStats: teacherProcedure.query(async () => {
    // TODO: 實作統計邏輯
    // 統計各狀態的問題數量、各分類的問題數量、各優先級的問題數量
    return {
      totalQuestions: 0,
      pendingQuestions: 0,
      answeredQuestions: 0,
      categoryStats: [],
      priorityStats: [],
    };
  }),
});
