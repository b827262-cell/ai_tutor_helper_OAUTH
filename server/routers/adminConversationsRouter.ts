import { z } from "zod";
import { adminProcedure, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { conversations, messages, users, userWarnings } from "../../drizzle/schema";
import { eq, desc, like, or, sql, and, inArray } from "drizzle-orm";

/**
 * 管理員查看所有學員與助教的完整對話記錄
 */
export const adminConversationsRouter = {
  /**
   * 取得所有對話列表（含學員姓名、email、對話標題、助教風格、訊息數）
   */
  listAllConversations: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        pageSize: z.number().default(20),
        search: z.string().optional(), // 搜尋學員姓名或 email
        chatStyle: z.string().optional(), // 篩選助教風格
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * input.pageSize;

      // 取得對話列表，JOIN users 取得學員資訊
      const rows = await database
        .select({
          id: conversations.id,
          title: conversations.title,
          subject: conversations.subject,
          chatStyle: conversations.chatStyle,
          messageCount: conversations.messageCount,
          createdAt: conversations.createdAt,
          lastMessageAt: conversations.lastMessageAt,
          userId: conversations.userId,
          userName: users.name,
          userNickname: users.nickname,
          userEmail: users.email,
          isBanned: users.isBanned,
        })
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.userId))
        .where(
          input.search
            ? or(
                like(users.name, `%${input.search}%`),
                like(users.nickname, `%${input.search}%`),
                like(users.email, `%${input.search}%`),
                like(conversations.title, `%${input.search}%`)
              )
            : undefined
        )
        .orderBy(desc(conversations.lastMessageAt))
        .limit(input.pageSize)
        .offset(offset);

      // 取得總數
      const [countRow] = await database
        .select({ count: sql<number>`count(*)` })
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.userId))
        .where(
          input.search
            ? or(
                like(users.name, `%${input.search}%`),
                like(users.nickname, `%${input.search}%`),
                like(users.email, `%${input.search}%`),
                like(conversations.title, `%${input.search}%`)
              )
            : undefined
        );

      const total = Number(countRow?.count || 0);

      return {
        conversations: rows.map((r) => ({
          id: r.id,
          title: r.title || "未命名對話",
          subject: r.subject,
          chatStyle: r.chatStyle,
          messageCount: r.messageCount || 0,
          createdAt: r.createdAt,
          lastMessageAt: r.lastMessageAt,
          userId: r.userId,
          userName: r.userNickname || r.userName || "未知用戶",
          userEmail: r.userEmail || "",
          isBanned: r.isBanned === 1,
        })),
        total,
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(total / input.pageSize),
      };
    }),

  /**
   * 取得單筆對話的完整訊息（含附件/截圖）
   */
  getConversationDetail: adminProcedure
    .input(
      z.object({
        conversationId: z.number(),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      // 取得對話基本資訊
      const [conv] = await database
        .select({
          id: conversations.id,
          title: conversations.title,
          subject: conversations.subject,
          chatStyle: conversations.chatStyle,
          messageCount: conversations.messageCount,
          createdAt: conversations.createdAt,
          lastMessageAt: conversations.lastMessageAt,
          userId: conversations.userId,
          userName: users.name,
          userNickname: users.nickname,
          userEmail: users.email,
          isBanned: users.isBanned,
        })
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.userId))
        .where(eq(conversations.id, input.conversationId));

      if (!conv) throw new Error("對話不存在");

      // 取得所有訊息
      const msgs = await database
        .select()
        .from(messages)
        .where(eq(messages.conversationId, input.conversationId))
        .orderBy(messages.createdAt);

      return {
        conversation: {
          id: conv.id,
          title: conv.title || "未命名對話",
          subject: conv.subject,
          chatStyle: conv.chatStyle,
          messageCount: conv.messageCount || 0,
          createdAt: conv.createdAt,
          lastMessageAt: conv.lastMessageAt,
          userId: conv.userId,
          userName: conv.userNickname || conv.userName || "未知用戶",
          userEmail: conv.userEmail || "",
        },
        messages: msgs.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          attachments: m.attachments as Array<{
            fileId?: number;
            fileName?: string;
            fileUrl?: string;
            mimeType?: string;
          }> | null,
          createdAt: m.createdAt,
          inputTokens: m.inputTokens,
          outputTokens: m.outputTokens,
          totalTokens: m.totalTokens,
        })),
      };
    }),

  /**
   * 封鎖 / 解封學員帳號
   */
  banUser: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        isBanned: z.boolean(),
        banReason: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      await database
        .update(users)
        .set({
          isBanned: input.isBanned ? 1 : 0,
          banReason: input.isBanned ? (input.banReason || "管理員封鎖") : null,
          bannedAt: input.isBanned ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        } as any)
        .where(eq(users.id, input.userId));

      return { success: true, isBanned: input.isBanned };
    }),

  /**
   * 批次刪除對話（包含訊息）
   */
  deleteConversations: adminProcedure
    .input(
      z.object({
        conversationIds: z.array(z.number()).min(1),
      })
    )
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      // 先刪除訊息
      await database
        .delete(messages)
        .where(inArray(messages.conversationId, input.conversationIds));

      // 再刪除對話
      await database
        .delete(conversations)
        .where(inArray(conversations.id, input.conversationIds));

      return { success: true, deleted: input.conversationIds.length };
    }),

  /**
   * 取得對話完整資料用於匯出 Word（可多筆）
   */
  getConversationsForExport: adminProcedure
    .input(
      z.object({
        conversationIds: z.array(z.number()).min(1),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      const results = [];

      for (const convId of input.conversationIds) {
        const [conv] = await database
          .select({
            id: conversations.id,
            title: conversations.title,
            subject: conversations.subject,
            chatStyle: conversations.chatStyle,
            createdAt: conversations.createdAt,
            lastMessageAt: conversations.lastMessageAt,
            userId: conversations.userId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
          })
          .from(conversations)
          .leftJoin(users, eq(users.id, conversations.userId))
          .where(eq(conversations.id, convId));

        if (!conv) continue;

        const msgs = await database
          .select()
          .from(messages)
          .where(eq(messages.conversationId, convId))
          .orderBy(messages.createdAt);

        results.push({
          conversation: {
            id: conv.id,
            title: conv.title || "未命名對話",
            subject: conv.subject,
            chatStyle: conv.chatStyle,
            createdAt: conv.createdAt,
            lastMessageAt: conv.lastMessageAt,
            userId: conv.userId,
            userName: conv.userNickname || conv.userName || "未知用戶",
            userEmail: conv.userEmail || "",
          },
          messages: msgs.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            attachments: m.attachments as Array<{
              fileId?: number;
              fileName?: string;
              fileUrl?: string;
              mimeType?: string;
            }> | null,
            createdAt: m.createdAt,
            totalTokens: m.totalTokens,
          })),
        });
      }

      return { conversations: results };
    }),

  /**
   * 查詢所有封鎖中的學員列表
   */
  getBannedUsers: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(50).default(20),
        search: z.string().optional(),
      })
    )
    .query(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * input.pageSize;

      const conditions = [sql`${users.isBanned} = 1`] as any[];
      if (input.search) {
        conditions.push(
          or(
            like(users.name, `%${input.search}%`),
            like(users.nickname, `%${input.search}%`),
            like(users.email, `%${input.search}%`)
          )
        );
      }

      const whereClause = conditions.length > 1 ? and(...conditions) : conditions[0];

      const [{ total }] = await database
        .select({ total: sql<number>`count(*)` })
        .from(users)
        .where(whereClause);

      const bannedUsers = await database
        .select({
          id: users.id,
          name: users.name,
          nickname: users.nickname,
          email: users.email,
          isBanned: users.isBanned,
          banReason: users.banReason,
          bannedAt: users.bannedAt,
          lastSignedIn: users.lastSignedIn,
        })
        .from(users)
        .where(whereClause)
        .orderBy(desc(users.bannedAt))
        .limit(input.pageSize)
        .offset(offset);

      return {
        users: bannedUsers.map((u) => ({
          id: u.id,
          name: u.nickname || u.name || "未知用戶",
          email: u.email || "",
          banReason: (u as any).banReason || "",
          bannedAt: (u as any).bannedAt || null,
          lastSignedIn: u.lastSignedIn || null,
        })),
        total: Number(total),
        page: input.page,
        pageSize: input.pageSize,
        totalPages: Math.ceil(Number(total) / input.pageSize),
      };
    }),

    /**
   * 解封學員帳號
   */
  unbanUser: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");
      await database
        .update(users)
        .set({
          isBanned: 0,
          banReason: null,
          bannedAt: null,
        } as any)
        .where(eq(users.id, input.userId));
      return { success: true };
    }),

  /**
   * 發送警告給學員
   */
  sendWarning: adminProcedure
    .input(z.object({
      userId: z.number(),
      message: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");
      await database.insert(userWarnings).values({
        userId: input.userId,
        adminId: ctx.user.id,
        message: input.message,
        isRead: 0,
      } as any);
      return { success: true };
    }),

  /**
   * 取得學員未讀警告（學員自己查詢）
   */
  getMyWarnings: protectedProcedure
    .query(async ({ ctx }) => {
      const database = await getDb();
      if (!database) return [];
      const warnings = await database
        .select()
        .from(userWarnings)
        .where(and(eq(userWarnings.userId, ctx.user.id), eq(userWarnings.isRead, 0)))
        .orderBy(desc(userWarnings.createdAt));
      return warnings;
    }),

  /**
   * 標記警告為已讀（學員自己操作）
   */
  markWarningRead: protectedProcedure
    .input(z.object({ warningId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const database = await getDb();
      if (!database) throw new Error("資料庫連接失敗");
      await database
        .update(userWarnings)
        .set({ isRead: 1, readAt: new Date().toISOString().slice(0, 19).replace('T', ' ') })
        .where(and(eq(userWarnings.id, input.warningId), eq(userWarnings.userId, ctx.user.id)));
      return { success: true };
    }),
};

