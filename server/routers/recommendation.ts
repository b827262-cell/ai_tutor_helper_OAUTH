import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import * as recommendationService from "../recommendation";

/**
 * AI 智能推薦系統路由
 * 提供推薦生成、推薦審核、推薦發送等功能
 */
export const recommendationRouter = router({
  /**
   * 為當前用戶生成推薦
   */
  generateForMe: protectedProcedure.mutation(async ({ ctx }) => {
    const recommendations = await recommendationService.generateRecommendationsForUser(ctx.user.id);

    return {
      success: true,
      recommendationCount: recommendations.length,
      recommendations,
    };
  }),

  /**
   * 為所有用戶生成推薦（管理員專用）
   */
  generateForAll: protectedProcedure.mutation(async ({ ctx }) => {
    // 檢查是否為管理員
    if (ctx.user.role !== "admin") {
      throw new Error("Only admin can generate recommendations for all users");
    }

    const results = await recommendationService.generateRecommendationsForAllUsers();

    return {
      success: true,
      results,
    };
  }),

  /**
   * 發送推薦公告（管理員專用）
   */
  sendAnnouncements: protectedProcedure.mutation(async ({ ctx }) => {
    // 檢查是否為管理員
    if (ctx.user.role !== "admin") {
      throw new Error("Only admin can send recommendation announcements");
    }

    const results = await recommendationService.sendRecommendationAnnouncements();

    return {
      success: true,
      results,
    };
  }),
});
