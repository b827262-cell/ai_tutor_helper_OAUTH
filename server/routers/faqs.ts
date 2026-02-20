import { z } from "zod";
import { publicProcedure, protectedProcedure, teacherProcedure, router } from "../_core/trpc";
import * as db from "../db";

/**
 * FAQ 管理系統 Router
 * 
 * 功能：
 * 1. 老師/助教可以創建、編輯、刪除 FAQ
 * 2. 學生可以瀏覽 FAQ
 * 3. 學生可以對 FAQ 提供回饋（是否有幫助）
 */

export const faqsRouter = router({
  /**
   * 創建 FAQ（老師/助教專用）
   */
  createFAQ: teacherProcedure
    .input(
      z.object({
        question: z.string(),
        answer: z.string(),
        category: z.string(),
        topic: z.string().optional(),
        tags: z.array(z.string()).optional(),
        status: z.enum(["draft", "published", "archived"]).default("draft"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const faqId = await db.createFAQ({
        question: input.question,
        answer: input.answer,
        category: input.category,
        topic: input.topic,
        tags: input.tags ? JSON.stringify(input.tags) : undefined,
        createdBy: ctx.user.id,
        status: input.status,
      });

      return {
        success: true,
        faqId,
      };
    }),

  /**
   * 更新 FAQ（老師/助教專用）
   */
  updateFAQ: teacherProcedure
    .input(
      z.object({
        id: z.number(),
        question: z.string().optional(),
        answer: z.string().optional(),
        category: z.string().optional(),
        topic: z.string().optional(),
        tags: z.array(z.string()).optional(),
        status: z.enum(["draft", "published", "archived"]).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, tags, ...rest } = input;
      
      await db.updateFAQ(id, {
        ...rest,
        tags: tags ? JSON.stringify(tags) : undefined,
      });

      return { success: true };
    }),

  /**
   * 刪除 FAQ（老師/助教專用）
   */
  deleteFAQ: teacherProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await db.deleteFAQ(input.id);
      
      return { success: true };
    }),

  /**
   * 獲取 FAQ 列表（學生可見）
   */
  listFAQs: publicProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
        status: z.enum(["draft", "published", "archived"]).optional(),
        category: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      // 如果不是老師/助教，只顯示已發布的 FAQ
      const status = ctx.user?.role === "teacher" || ctx.user?.role === "assistant" || ctx.user?.role === "admin"
        ? input.status
        : "published";

      return await db.listFAQs({
        ...input,
        status,
      });
    }),

  /**
   * 獲取 FAQ 詳情
   */
  getFAQDetail: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const faq = await db.getFAQById(input.id);
      
      // 增加查看次數
      await db.incrementFAQViewCount(input.id);
      
      return faq;
    }),

  /**
   * 提交 FAQ 回饋（學生專用）
   */
  submitFeedback: protectedProcedure
    .input(
      z.object({
        faqId: z.number(),
        isHelpful: z.boolean(),
        comment: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const feedbackId = await db.submitFAQFeedback({
        faqId: input.faqId,
        userId: ctx.user.id,
        isHelpful: input.isHelpful,
        comment: input.comment,
      });

      return {
        success: true,
        feedbackId,
      };
    }),

  /**
   * 獲取 FAQ 回饋列表（老師/助教專用）
   */
  listFeedback: teacherProcedure
    .input(z.object({ faqId: z.number() }))
    .query(async ({ input }) => {
      return await db.listFAQFeedback(input.faqId);
    }),

  /**
   * 搜尋 FAQ（根據關鍵字）
   */
  searchFAQs: publicProcedure
    .input(
      z.object({
        keyword: z.string(),
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
      })
    )
    .query(async ({ input, ctx }) => {
      // 簡單的搜尋實作：只搜尋已發布的 FAQ
      const result = await db.listFAQs({
        page: input.page,
        pageSize: input.pageSize,
        status: "published",
      });

      // TODO: 實作更精確的搜尋邏輯（使用 MySQL FULLTEXT 或向量搜尋）
      // 目前只返回所有已發布的 FAQ
      return result;
    }),

  /**
   * 獲取熱門 FAQ（根據查看次數和有幫助次數）
   */
  getPopularFAQs: publicProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(50).default(10),
      })
    )
    .query(async ({ input }) => {
      // TODO: 實作熱門 FAQ 邏輯（根據 viewCount 和 helpfulCount 排序）
      const result = await db.listFAQs({
        page: 1,
        pageSize: input.limit,
        status: "published",
      });

      return result.data;
    }),
});
