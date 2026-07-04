import { z } from "zod";
import { router, adminProcedure, TRPCError } from "../_core/trpc";
import * as db from "../db";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";
import { eq, and, or, inArray } from "drizzle-orm";

/**
 * 用戶管理 Router
 * 用於管理老師和助教的新增、編輯、刪除、列表等功能
 * 只有管理員可以訪問
 */
export const userManagementRouter = router({
  // 列出所有老師和助教
  listTeachersAndAssistants: adminProcedure
    .input(z.object({
      role: z.enum(["teacher", "assistant", "all"]).optional().default("all"),
      page: z.number().min(1).optional().default(1),
      pageSize: z.number().min(1).max(100).optional().default(20),
    }))
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      const offset = (input.page - 1) * input.pageSize;

      // 構建查詢條件
      let roleCondition;
      if (input.role === "all") {
        roleCondition = or(eq(users.teachingRole, "teacher"), eq(users.teachingRole, "assistant"));
      } else {
        roleCondition = eq(users.teachingRole, input.role);
      }

      // 查詢用戶列表
      const userList = await database
        .select({
          id: users.id,
          openId: users.openId,
          name: users.name,
          nickname: users.nickname,
          email: users.email,
          role: users.teachingRole,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(roleCondition)
        .limit(input.pageSize)
        .offset(offset)
        .orderBy(users.createdAt);

      // 計算總數
      const totalResult = await database
        .select({ count: users.id })
        .from(users)
        .where(roleCondition);

      return {
        users: userList,
        total: totalResult.length,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(totalResult.length / input.pageSize),
      };
    }),

  // 新增老師或助教
  createTeacherOrAssistant: adminProcedure
    .input(z.object({
      openId: z.string().min(1, "OpenID 不能為空"),
      name: z.string().min(1, "姓名不能為空"),
      email: z.string().email("請輸入有效的電子郵件").optional(),
      role: z.enum(["teacher", "assistant"]),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      // 檢查 OpenID 是否已存在
      const existingUser = await database
        .select()
        .from(users)
        .where(eq(users.openId, input.openId))
        .limit(1);

      if (existingUser.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "此 OpenID 已存在，無法重複新增",
        });
      }

      // 新增用戶
      const result = await database.insert(users).values({
        openId: input.openId,
        name: input.name,
        email: input.email,
        teachingRole: input.role,
        loginMethod: "manual", // 手動新增的用戶
      });

      // 獲取創建的用戶資訊
      const createdUser = await database
        .select()
        .from(users)
        .where(eq(users.openId, input.openId))
        .limit(1);

      if (createdUser.length === 0) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "創建用戶失敗",
        });
      }

      return {
        success: true,
        userId: createdUser[0].id,
        message: `成功新增${input.role === "teacher" ? "老師" : "助教"}`,
      };
    }),

  // 編輯老師或助教資訊
  updateTeacherOrAssistant: adminProcedure
    .input(z.object({
      userId: z.number().min(1),
      name: z.string().min(1, "姓名不能為空").optional(),
      email: z.string().email("請輸入有效的電子郵件").optional(),
      role: z.enum(["teacher", "assistant"]).optional(),
    }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      // 檢查用戶是否存在
      const existingUser = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (existingUser.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "找不到此用戶",
        });
      }

      // 檢查用戶是否為老師或助教
      if (!["teacher", "assistant"].includes(existingUser[0].teachingRole)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "只能編輯老師或助教的資訊",
        });
      }

      // 更新用戶資訊
      const updateData: any = {};
      if (input.name) updateData.name = input.name;
      if (input.email) updateData.email = input.email;
      if (input.role) updateData.teachingRole = input.role;

      await database
        .update(users)
        .set(updateData)
        .where(eq(users.id, input.userId));

      // 獲取更新後的用戶資訊
      const updatedUser = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      return updatedUser[0];
    }),

  // 刪除老師或助教
  deleteTeacherOrAssistant: adminProcedure
    .input(z.object({
      userId: z.number().min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      // 防止刪除自己
      if (input.userId === ctx.user.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "無法刪除自己的帳號",
        });
      }

      // 檢查用戶是否存在
      const existingUser = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (existingUser.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "找不到此用戶",
        });
      }

      // 檢查用戶是否為老師或助教
      if (!["teacher", "assistant"].includes(existingUser[0].teachingRole)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "只能刪除老師或助教",
        });
      }

      // 刪除用戶（注意：這裡只刪除用戶記錄，相關的對話、訊息等資料需要根據業務需求決定是否刪除）
      await database
        .delete(users)
        .where(eq(users.id, input.userId));

      return {
        success: true,
        message: "成功刪除用戶",
      };
    }),

  // 修改用戶角色（將普通用戶升級為老師或助教，或降級為普通用戶）
  changeUserRole: adminProcedure
    .input(z.object({
      userId: z.number().min(1),
      newRole: z.enum(["user", "teacher", "assistant", "admin"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      // 防止修改自己的角色
      if (input.userId === ctx.user.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "無法修改自己的角色",
        });
      }

      // 檢查用戶是否存在
      const existingUser = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (existingUser.length === 0) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "找不到此用戶",
        });
      }

      // 更新用戶角色
      await database
        .update(users)
        .set({ role: input.newRole })
        .where(eq(users.id, input.userId));

      // 獲取更新後的用戶資訊
      const updatedUser = await database
        .select()
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      return updatedUser[0];
    }),

  // 批次刪除老師或助教
  batchDeleteTeachersOrAssistants: adminProcedure
    .input(z.object({
      userIds: z.array(z.number().min(1)).min(1, "至少選擇一個用戶"),
    }))
    .mutation(async ({ input, ctx }) => {
      const database = await getDb();
      if (!database) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "資料庫連線失敗",
        });
      }

      // 防止刪除自己
      if (input.userIds.includes(ctx.user.id)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "無法刪除自己的帳號",
        });
      }

      // 檢查所有用戶是否存在且為老師或助教
      const existingUsers = await database
        .select()
        .from(users)
        .where(inArray(users.id, input.userIds));

      if (existingUsers.length !== input.userIds.length) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "部分用戶不存在",
        });
      }

      // 檢查是否所有用戶都是老師或助教
      const invalidUsers = existingUsers.filter(
        (user) => !["teacher", "assistant"].includes(user.teachingRole)
      );

      if (invalidUsers.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "只能刪除老師或助教",
        });
      }

      // 批次刪除用戶
      await database
        .delete(users)
        .where(inArray(users.id, input.userIds));

      return {
        success: true,
        deletedCount: input.userIds.length,
        message: `成功刪除 ${input.userIds.length} 個用戶`,
      };
    }),
});
