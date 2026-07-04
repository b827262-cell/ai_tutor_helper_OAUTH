import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import * as db from "../db";

/**
 * Banner 廣告系統 API
 * 管理員可以創建、編輯、刪除 Banner
 * 學生可以查看啟用的 Banner
 */

export const bannerRouter = router({
  /**
   * 獲取所有 Banner（管理員專用）
   */
  getAllBanners: protectedProcedure.query(async ({ ctx }) => {
    // 檢查是否為管理員
    if (ctx.user.role !== "admin") {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "只有管理員可以查看所有 Banner",
      });
    }

    return await db.getAllBanners();
  }),

  /**
   * 獲取啟用的 Banner（學生端）
   */
  getActiveBanners: publicProcedure
    .input(
      z.object({
        targetAudience: z.enum(["all", "student", "admin"]).optional(),
      }).optional()
    )
    .query(async ({ input }) => {
      return await db.getActiveBanners(input?.targetAudience || "all");
    }),

  /**
   * 創建 Banner（管理員專用）
   */
  createBanner: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1, "標題不能為空"),
        description: z.string().optional(),
        imageUrl: z.string().optional(), // 圖片 URL（可選，支援文字輪播）
        imageKey: z.string().optional(), // 圖片 Key（可選，支援文字輪播）
        linkUrl: z.string().optional(),
        displayOrder: z.number().default(0),
        isActive: z.boolean().default(true),
        targetAudience: z.enum(["all", "student", "admin"]).default("all"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以創建 Banner",
        });
      }

      return await db.createBanner({
        ...input,
        createdBy: ctx.user.id,
      });
    }),

  /**
   * 更新 Banner（管理員專用）
   */
  updateBanner: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1, "標題不能為空").optional(),
        description: z.string().optional(),
        imageUrl: z.string().optional(),
        imageKey: z.string().optional(),
        linkUrl: z.string().optional(),
        displayOrder: z.number().optional(),
        isActive: z.boolean().optional(),
        targetAudience: z.enum(["all", "student", "admin"]).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以更新 Banner",
        });
      }

      const { id, ...updates } = input;
      return await db.updateBanner(id, updates);
    }),

  /**
   * 刪除 Banner（管理員專用）
   */
  deleteBanner: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以刪除 Banner",
        });
      }

      return await db.deleteBanner(input.id);
    }),

  /**
   * 切換 Banner 啟用狀態（管理員專用）
   */
  toggleBannerStatus: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以切換 Banner 狀態",
        });
      }

      return await db.toggleBannerStatus(input.id);
    }),

  /**
   * 批次刪除 Banner（管理員專用）
   */
  batchDelete: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ ctx, input }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以批次刪除 Banner",
        });
      }

      // 刪除所有選中的 Banner
      for (const id of input.ids) {
        await db.deleteBanner(id);
      }

      return { success: true, count: input.ids.length };
    }),
});
