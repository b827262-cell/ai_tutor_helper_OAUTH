import { z } from "zod";
import { router, teacherProcedure } from "../_core/trpc";
import * as db from "../db";

/**
 * 老師考題管理 Router
 * 讓老師可以創建、編輯、刪除自己的考題，並設定訪問權限和所需點數
 */
export const teacherQuestionsRouter = router({
  /**
   * 創建老師專屬考題
   */
  create: teacherProcedure
    .input(
      z.object({
        question: z.string().min(1),
        type: z.enum(["multiple_choice", "short_answer", "essay"]),
        options: z.any().optional(),
        correctAnswer: z.string().optional(),
        explanation: z.string().optional(),
        category: z.string().optional(),
        tags: z.any().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
        accessType: z.enum(["free", "paid", "class_only"]).optional().default("free"),
        pointsRequired: z.number().min(0).optional().default(0),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const questionId = await db.createTeacherQuestion({
        teacherId: ctx.user.id,
        ...input,
      });
      return { success: true, questionId };
    }),

  /**
   * 更新老師專屬考題
   */
  update: teacherProcedure
    .input(
      z.object({
        questionId: z.number(),
        question: z.string().min(1).optional(),
        type: z.enum(["multiple_choice", "short_answer", "essay"]).optional(),
        options: z.any().optional(),
        correctAnswer: z.string().optional(),
        explanation: z.string().optional(),
        category: z.string().optional(),
        tags: z.any().optional(),
        difficulty: z.enum(["easy", "medium", "hard"]).optional(),
        accessType: z.enum(["free", "paid", "class_only"]).optional(),
        pointsRequired: z.number().min(0).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { questionId, ...data } = input;
      await db.updateTeacherQuestion(questionId, ctx.user.id, data);
      return { success: true };
    }),

  /**
   * 刪除老師專屬考題
   */
  delete: teacherProcedure
    .input(
      z.object({
        questionId: z.number(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await db.deleteTeacherQuestion(input.questionId, ctx.user.id);
      return { success: true };
    }),

  /**
   * 獲取老師的考題列表
   */
  list: teacherProcedure
    .input(
      z.object({
        category: z.string().optional(),
        accessType: z.enum(["free", "paid", "class_only"]).optional(),
        page: z.number().min(1).optional().default(1),
        pageSize: z.number().min(1).max(100).optional().default(20),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const questions = await db.listTeacherQuestions(ctx.user.id, input);
      return questions;
    }),

  /**
   * 獲取老師考題的統計資訊
   */
  getStats: teacherProcedure.query(async ({ ctx }) => {
    const stats = await db.getTeacherQuestionStats(ctx.user.id);
    return stats;
  }),
});
