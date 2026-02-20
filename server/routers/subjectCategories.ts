import { z } from "zod";
import { router, adminProcedure, publicProcedure } from "../_core/trpc";
import * as db from "../db";

/**
 * 考科分類管理 Router
 * 管理系統中的考科分類（如法律、商學、理工）
 */
export const subjectCategoriesRouter = router({
  /**
   * 獲取所有考科分類（公開）
   */
  list: publicProcedure
    .input(
      z.object({
        isActive: z.boolean().optional(),
      }).optional()
    )
    .query(async ({ input }) => {
      return await db.listSubjectCategories(input?.isActive);
    }),

  /**
   * 根據 ID 獲取考科分類（公開）
   */
  getById: publicProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .query(async ({ input }) => {
      return await db.getSubjectCategoryById(input.id);
    }),

  /**
   * 創建考科分類（僅管理員）
   */
  create: adminProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        description: z.string().optional(),
        isActive: z.boolean().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const id = await db.createSubjectCategory(input);
      return { id };
    }),

  /**
   * 更新考科分類（僅管理員）
   */
  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(100).optional(),
        description: z.string().optional(),
        isActive: z.boolean().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, ...data } = input;
      await db.updateSubjectCategory(id, data);
      return { success: true };
    }),

  /**
   * 刪除考科分類（僅管理員）
   */
  delete: adminProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .mutation(async ({ input }) => {
      await db.deleteSubjectCategory(input.id);
      return { success: true };
    }),
});
