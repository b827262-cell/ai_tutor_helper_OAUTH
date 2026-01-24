import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import * as db from "../db";
import { TRPCError } from "@trpc/server";
import { announcements, announcementReads } from "../../drizzle/schema";
import { eq, and, desc, inArray, isNull, or, sql } from "drizzle-orm";

/**
 * 公告欄系統路由
 * 支援管理員創建公告、學員查看公告、標記已讀等功能
 */
export const announcementRouter = router({
  /**
   * 創建公告（管理員專用）
   */
  createAnnouncement: protectedProcedure
    .input(
      z.object({
        type: z.enum(["edm", "exam_info", "reminder", "recommendation"]),
        title: z.string().min(1, "標題不能為空"),
        content: z.string().min(1, "內容不能為空"),
        targetAudience: z.enum(["all", "specific"]),
        targetUserIds: z.array(z.number()).optional(),
        expiresAt: z.number().optional(), // Unix timestamp
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以創建公告",
        });
      }

      // 創建公告
      const announcement = await db.createAnnouncement({
        type: input.type,
        title: input.title,
        content: input.content,
        targetAudience: input.targetAudience,
        targetUserIds: input.targetUserIds || null,
        source: "manual",
        expiresAt: input.expiresAt || null,
        createdBy: ctx.user.id,
      });

      return {
        success: true,
        announcement,
      };
    }),

  /**
   * 獲取公告列表（學員端）
   * 只返回目標受眾包含當前用戶的公告
   */
  getAnnouncements: protectedProcedure
    .input(
      z.object({
        type: z.enum(["edm", "exam_info", "reminder", "recommendation"]).optional(),
        limit: z.number().min(1).max(100).default(20),
        offset: z.number().min(0).default(0),
      })
    )
    .query(async ({ input, ctx }) => {
      const userId = ctx.user.id;

      const announcementList = await db.getAnnouncementsForUser({
        userId,
        type: input.type,
        limit: input.limit,
        offset: input.offset,
      });

      return announcementList;
    }),

  /**
   * 獲取公告詳情
   */
  getAnnouncementById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const announcement = await db.getAnnouncementById(input.id);

      if (!announcement) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "公告不存在",
        });
      }

      // 檢查是否已讀
      const isRead = await db.isAnnouncementRead({
        announcementId: input.id,
        userId: ctx.user.id,
      });

      return {
        ...announcement,
        isRead,
      };
    }),

  /**
   * 標記公告為已讀
   */
  markAsRead: protectedProcedure
    .input(z.object({ announcementId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await db.markAnnouncementAsRead({
        announcementId: input.announcementId,
        userId: ctx.user.id,
      });

      return { success: true, message: "標記為已讀成功" };
    }),

  /**
   * 獲取未讀數量
   */
  getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
    const unreadCount = await db.getUnreadAnnouncementCount(ctx.user.id);
    return { unreadCount };
  }),

  /**
   * 更新公告（管理員專用）
   */
  updateAnnouncement: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        type: z.enum(["edm", "exam_info", "reminder", "recommendation"]).optional(),
        title: z.string().min(1, "標題不能為空").optional(),
        content: z.string().min(1, "內容不能為空").optional(),
        targetAudience: z.enum(["all", "specific"]).optional(),
        targetUserIds: z.array(z.number()).optional(),
        expiresAt: z.number().optional(), // Unix timestamp
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以更新公告",
        });
      }

      const announcement = await db.updateAnnouncement(input.id, {
        type: input.type,
        title: input.title,
        content: input.content,
        targetAudience: input.targetAudience,
        targetUserIds: input.targetUserIds || null,
        expiresAt: input.expiresAt || null,
      });

      return {
        success: true,
        announcement,
      };
    }),

  /**
   * 刪除公告（管理員專用）
   */
  deleteAnnouncement: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以刪除公告",
        });
      }

      await db.deleteAnnouncement(input.id);

      return { success: true, message: "刪除成功" };
    }),

  /**
   * 獲取所有公告（管理員專用）
   */
  getAllAnnouncements: protectedProcedure
    .input(
      z.object({
        limit: z.number().min(1).max(100).default(50),
        offset: z.number().min(0).default(0),
      })
    )
    .query(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以查看所有公告",
        });
      }

      const announcementList = await db.getAllAnnouncements({
        limit: input.limit,
        offset: input.offset,
      });

      return announcementList;
    }),

  /**
   * 置頂/取消置頂公告
   * 只有管理員可以執行
   */
  togglePin: protectedProcedure
    .input(
      z.object({
        announcementId: z.number(),
        isPinned: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // 檢查是否為管理員
      if (ctx.user.role !== "admin") {
        throw new Error("Only admin can pin announcements");
      }

      const announcement = await db.toggleAnnouncementPin(input.announcementId, input.isPinned);

      return {
        success: true,
        announcement,
      };
    }),

  /**
   * 獲取公告統計
   */
  getStatistics: protectedProcedure
    .input(
      z.object({
        announcementId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      if (input.announcementId) {
        // 獲取單個公告的統計
        const stats = await db.getAnnouncementStatistics(input.announcementId);
        return stats;
      } else {
        // 獲取所有公告的統計
        const stats = await db.getAllAnnouncementsStatistics();
        return stats;
      }
    }),
});
