import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { watermarkSettings, bookVoucherRecords, smartBooks, users } from "../../drizzle/schema";
import { eq, and, sql } from "drizzle-orm";
import { storagePut } from "../storage";

// ==================== 浮水印管理 Router ====================
export const watermarkAdminRouter = router({
  // 取得浮水印設定（管理員）
  getSettings: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const rows = await db2.select().from(watermarkSettings).limit(1);
    if (rows.length === 0) {
      // 回傳預設值
      return {
        id: 0,
        isEnabled: 1,
        textEnabled: 1,
        textTemplate: "{voucherCode}",
        fontSize: 20,
        fontColor: "#888888",
        imageEnabled: 0,
        imageUrl: null,
        imageKey: null,
        imageWidth: 80,
        imageHeight: 80,
        opacity: 25,
        rotation: -30,
        repeatX: 2,
        repeatY: 3,
        voucherEnabled: 0,
        voucherPrompt: "請輸入您的購書憑證編號以解鎖閱讀",
        updatedAt: Date.now(),
        updatedBy: null,
      };
    }
    return rows[0];
  }),

  // 更新浮水印設定（管理員）
  updateSettings: protectedProcedure
    .input(z.object({
      isEnabled: z.number().min(0).max(1),
      textEnabled: z.number().min(0).max(1),
      textTemplate: z.string().max(300),
      fontSize: z.number().min(8).max(72),
      fontColor: z.string().max(20),
      imageEnabled: z.number().min(0).max(1),
      imageUrl: z.string().max(1000).nullable().optional(),
      imageKey: z.string().max(500).nullable().optional(),
      imageWidth: z.number().min(20).max(400),
      imageHeight: z.number().min(20).max(400),
      opacity: z.number().min(5).max(100),
      rotation: z.number().min(-90).max(90),
      repeatX: z.number().min(1).max(6),
      repeatY: z.number().min(1).max(8),
      voucherEnabled: z.number().min(0).max(1),
      voucherPrompt: z.string().max(300),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const existing = await db2.select().from(watermarkSettings).limit(1);
      const now = Date.now();
      if (existing.length === 0) {
        await db2.insert(watermarkSettings).values({
          ...input,
          updatedAt: now,
          updatedBy: ctx.user.id,
        });
      } else {
        await db2.update(watermarkSettings)
          .set({ ...input, updatedAt: now, updatedBy: ctx.user.id })
          .where(eq(watermarkSettings.id, existing[0].id));
      }
      return { success: true };
    }),

  // 後台查詢學員浮水印碼列表（管理員）
  listStudentWatermarkCodes: protectedProcedure
    .input(z.object({
      page: z.number().min(1).optional().default(1),
      pageSize: z.number().min(1).max(100).optional().default(50),
      search: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const { like, or, isNotNull } = await import('drizzle-orm');
      const offset = (input.page - 1) * input.pageSize;
      const conditions = [isNotNull(users.watermarkCode as any)];
      if (input.search) {
        conditions.push(or(
          like(users.name, `%${input.search}%`),
          like(users.watermarkCode as any, `%${input.search}%`),
          like(users.openId, `%${input.search}%`),
        ) as any);
      }
      const rows = await db2.select({
        id: users.id,
        openId: users.openId,
        name: users.name,
        nickname: users.nickname,
        watermarkCode: users.watermarkCode,
        createdAt: users.createdAt,
      }).from(users)
        .where(and(...conditions))
        .limit(input.pageSize)
        .offset(offset)
        .orderBy(users.createdAt);
      const total = await db2.select({ count: sql`count(*)` }).from(users).where(and(...conditions));
      return {
        rows,
        total: Number((total[0] as any)?.count ?? 0),
        page: input.page,
        pageSize: input.pageSize,
      };
    }),

  // 上傳浮水印圖案（管理員）
  uploadImage: protectedProcedure
    .input(z.object({
      base64: z.string(),
      mimeType: z.string().max(50),
      fileName: z.string().max(200),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const buffer = Buffer.from(input.base64, "base64");
      if (buffer.length > 2 * 1024 * 1024) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "圖案檔案不能超過 2MB" });
      }
      const ext = input.fileName.split(".").pop() || "png";
      const key = `watermark/logo-${Date.now()}.${ext}`;
      const { url } = await storagePut(key, buffer, input.mimeType);
      return { url, key };
    }),
});

// ==================== 浮水印公開 Router（前台讀取設定）====================
// 產生隨機浮水印碼（格式：2大寫字母 + 符號 + 7位數字）
function generateWatermarkCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // 去掉易混淤的 I O
  const digits = '0123456789';
  const prefix = Array.from({ length: 2 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
  const suffix = Array.from({ length: 7 }, () => digits[Math.floor(Math.random() * digits.length)]).join('');
  return `${prefix}-${suffix}`;
}

export const watermarkPublicRouter = router({
  // 取得浮水印設定（前台用，不需登入）
  getPublicSettings: publicProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) return null;
    const rows = await db2.select().from(watermarkSettings).limit(1);
    if (rows.length === 0) return null;
    const s = rows[0];
    // 只回傳前台需要的欄位
    return {
      isEnabled: s.isEnabled,
      textEnabled: s.textEnabled,
      textTemplate: s.textTemplate,
      fontSize: s.fontSize,
      fontColor: s.fontColor,
      imageEnabled: s.imageEnabled,
      imageUrl: s.imageUrl,
      imageWidth: s.imageWidth,
      imageHeight: s.imageHeight,
      opacity: s.opacity,
      rotation: s.rotation,
      repeatX: s.repeatX,
      repeatY: s.repeatY,
      voucherEnabled: s.voucherEnabled,
      voucherPrompt: s.voucherPrompt,
    };
  }),

  // 取得或自動產生學員唯一浮水印碼（需登入）
  getMyWatermarkCode: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    // 查詢現有碼
    const [userRow] = await db2.select({ watermarkCode: users.watermarkCode }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    if (userRow?.watermarkCode) {
      return { code: userRow.watermarkCode };
    }
    // 產生新碼（確保唯一）
    let newCode = generateWatermarkCode();
    let attempts = 0;
    while (attempts < 10) {
      const [existing] = await db2.select({ id: users.id }).from(users).where(eq(users.watermarkCode as any, newCode)).limit(1);
      if (!existing) break;
      newCode = generateWatermarkCode();
      attempts++;
    }
    // 寫入資料庫
    await db2.update(users).set({ watermarkCode: newCode } as any).where(eq(users.id, ctx.user.id));
    return { code: newCode };
  }),
});

// ==================== 購書憑證 Router ====================
export const bookVoucherRouter = router({
  // 驗證購書憑證並贈點（前台，需登入）
  redeemVoucher: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      voucherCode: z.string().min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 檢查書本是否存在
      const books = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
      if (books.length === 0) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
      const book = books[0];

      // 檢查是否已經兌換過
      const existing = await db2.select().from(bookVoucherRecords)
        .where(and(
          eq(bookVoucherRecords.userId, ctx.user.id),
          eq(bookVoucherRecords.bookId, input.bookId)
        ))
        .limit(1);

      if (existing.length > 0) {
        return {
          success: false,
          alreadyRedeemed: true,
          message: "您已經兌換過這本書的購書憑證",
          creditsGranted: 0,
        };
      }

      // 記錄兌換（不管憑證內容，只要輸入就算兌換成功）
      const creditsToGrant = book.purchaseGiftCredits || 0;
      await db2.insert(bookVoucherRecords).values({
        userId: ctx.user.id,
        bookId: input.bookId,
        voucherCode: input.voucherCode,
        creditsGranted: creditsToGrant,
        createdAt: Date.now(),
      });

      // 如果有贈點，更新用戶點數
      if (creditsToGrant > 0) {
        const { db: dbCore } = await import("../db");
        const { users } = await import("../../drizzle/schema");
        const userRows = await db2.select().from(users).where(eq(users.id, ctx.user.id)).limit(1);
        if (userRows.length > 0) {
          const currentCredits = userRows[0].credits || 0;
          await db2.update(users)
            .set({ credits: currentCredits + creditsToGrant })
            .where(eq(users.id, ctx.user.id));
        }
      }

      return {
        success: true,
        alreadyRedeemed: false,
        message: creditsToGrant > 0
          ? `感謝您購買《${book.title}》！已贈送您 ${creditsToGrant} 點！`
          : `感謝您購買《${book.title}》！`,
        creditsGranted: creditsToGrant,
        bookTitle: book.title,
      };
    }),

  // 檢查是否已兌換過（前台，需登入）
  checkRedeemed: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) return { redeemed: false };
      const existing = await db2.select().from(bookVoucherRecords)
        .where(and(
          eq(bookVoucherRecords.userId, ctx.user.id),
          eq(bookVoucherRecords.bookId, input.bookId)
        ))
        .limit(1);
      return {
        redeemed: existing.length > 0,
        record: existing[0] || null,
      };
    }),

  // 取得所有兌換記錄（管理員）
  getAllRecords: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(100).default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { users } = await import("../../drizzle/schema");
      const offset = (input.page - 1) * input.pageSize;
      // 筆數
      const countRows = await db2.select({ count: sql`count(*)` })
        .from(bookVoucherRecords)
        .where(input.bookId ? eq(bookVoucherRecords.bookId, input.bookId) : undefined);
      const total = Number((countRows[0] as any)?.count ?? 0);

      let baseQuery = db2.select({
        id: bookVoucherRecords.id,
        userId: bookVoucherRecords.userId,
        bookId: bookVoucherRecords.bookId,
        voucherCode: bookVoucherRecords.voucherCode,
        creditsGranted: bookVoucherRecords.creditsGranted,
        createdAt: bookVoucherRecords.createdAt,
        userName: users.name,
        userNickname: users.nickname,
        bookTitle: smartBooks.title,
      })
        .from(bookVoucherRecords)
        .leftJoin(users, eq(bookVoucherRecords.userId, users.id))
        .leftJoin(smartBooks, eq(bookVoucherRecords.bookId, smartBooks.id))
        .orderBy(bookVoucherRecords.createdAt)
        .limit(input.pageSize)
        .offset(offset);
      if (input.bookId) {
        baseQuery = baseQuery.where(eq(bookVoucherRecords.bookId, input.bookId)) as any;
      }
      const rows = await baseQuery;
      return { records: rows, total };
    }),
});
