import { z } from "zod";
import { router, protectedProcedure, publicProcedure, adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { personaBookBindings, smartBooks, personaSettings, systemSettings } from "../../drizzle/schema";
import { eq, and } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

const VALID_CHAT_STYLES = [
  'brother_kind', 'brother_strict', 'brother_funny',
  'sister_kind', 'sister_strict', 'sister_funny',
] as const;

// 管理員：取得所有助教角色的書本綁定
const getBindings = protectedProcedure.query(async ({ ctx }) => {
  if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
  const db2 = await getDb();
  if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
  const bindings = await db2
    .select({
      id: personaBookBindings.id,
      chatStyle: personaBookBindings.chatStyle,
      bookId: personaBookBindings.bookId,
      isActive: personaBookBindings.isActive,
      bookTitle: smartBooks.title,
    })
    .from(personaBookBindings)
    .leftJoin(smartBooks, eq(personaBookBindings.bookId, smartBooks.id));
  return bindings;
});

// 管理員：設定某助教角色的書本綁定（傳入 bookIds 陣列，全量更新）
const setBindings = protectedProcedure
  .input(z.object({
    chatStyle: z.enum(VALID_CHAT_STYLES),
    bookIds: z.array(z.number()),
  }))
  .mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const now = Date.now();
    // 刪除該角色的舊綁定
    await db2.delete(personaBookBindings)
      .where(eq(personaBookBindings.chatStyle, input.chatStyle));
    // 插入新綁定
    if (input.bookIds.length > 0) {
      await db2.insert(personaBookBindings).values(
        input.bookIds.map(bookId => ({
          chatStyle: input.chatStyle,
          bookId,
          isActive: 1 as const,
          createdAt: now,
          updatedAt: now,
        }))
      );
    }
    return { success: true };
  });

// 公開：取得某助教角色綁定的書本 IDs（供串流使用）
const getBookIdsByChatStyle = protectedProcedure
  .input(z.object({ chatStyle: z.string() }))
  .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return [];
    const bindings = await db2
      .select({ bookId: personaBookBindings.bookId })
      .from(personaBookBindings)
      .where(
        and(
          eq(personaBookBindings.chatStyle, input.chatStyle),
          eq(personaBookBindings.isActive, 1)
        )
      );
    return bindings.map(b => b.bookId);
  });

// 管理員：取得所有書本（供勾選用）
const getAvailableBooks = protectedProcedure.query(async ({ ctx }) => {
  if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
  const db2 = await getDb();
  if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
  const books = await db2
    .select({ id: smartBooks.id, title: smartBooks.title })
    .from(smartBooks)
    .orderBy(smartBooks.title);
  return books;
});

// 管理員：取得所有助教角色的設定（抬頭、擅長科目）
const getPersonaSettings = protectedProcedure.query(async ({ ctx }) => {
  if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
  const db2 = await getDb();
  if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
  const settings = await db2.select().from(personaSettings);
  return settings;
});

// 管理員：儲存某助教角色的設定
const setPersonaSetting = protectedProcedure
  .input(z.object({
    chatStyle: z.enum(['brother_kind', 'brother_strict', 'brother_funny', 'sister_kind', 'sister_strict', 'sister_funny']),
    title: z.string().max(100).optional(),
    specialty: z.string().max(500).optional(),
    showLinkedBooks: z.boolean().optional(),
  }))
  .mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const now = Date.now();
    const showLinkedBooksVal = input.showLinkedBooks !== undefined ? (input.showLinkedBooks ? 1 : 0) : 0;
    await db2.insert(personaSettings).values({
      chatStyle: input.chatStyle,
      title: input.title ?? null,
      specialty: input.specialty ?? null,
      showLinkedBooks: showLinkedBooksVal,
      createdAt: now,
      updatedAt: now,
    }).onDuplicateKeyUpdate({
      set: {
        title: input.title ?? null,
        specialty: input.specialty ?? null,
        ...(input.showLinkedBooks !== undefined ? { showLinkedBooks: showLinkedBooksVal } : {}),
        updatedAt: now,
      }
    });
    return { success: true };
  });

// 管理員：僅更新某助教的 showLinkedBooks 開關
const setPersonaShowLinkedBooks = protectedProcedure
  .input(z.object({
    chatStyle: z.enum(['brother_kind', 'brother_strict', 'brother_funny', 'sister_kind', 'sister_strict', 'sister_funny']),
    showLinkedBooks: z.boolean(),
  }))
  .mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const now = Date.now();
    const val = input.showLinkedBooks ? 1 : 0;
    const existing = await db2.select({ id: personaSettings.id }).from(personaSettings).where(eq(personaSettings.chatStyle, input.chatStyle));
    if (existing.length > 0) {
      await db2.update(personaSettings).set({ showLinkedBooks: val, updatedAt: now }).where(eq(personaSettings.chatStyle, input.chatStyle));
    } else {
      await db2.insert(personaSettings).values({ chatStyle: input.chatStyle, showLinkedBooks: val, createdAt: now, updatedAt: now });
    }
    return { success: true };
  });

// 公開：前端學生端取得所有公開書名的 persona 及其書本
const getPublicLinkedBooks = publicProcedure.query(async () => {
  const db2 = await getDb();
  if (!db2) return [];
  // 取得所有 showLinkedBooks=1 的 persona
  const settingsRows = await db2
    .select({ chatStyle: personaSettings.chatStyle, showLinkedBooks: personaSettings.showLinkedBooks })
    .from(personaSettings);
  const publicStyles = settingsRows.filter(s => s.showLinkedBooks === 1).map(s => s.chatStyle);
  if (publicStyles.length === 0) return [];
  // 取得這些 persona 的書本
  const result: Array<{ chatStyle: string; books: Array<{ id: number; title: string; author: string | null }> }> = [];
  for (const style of publicStyles) {
    const bookRows = await db2
      .select({ id: smartBooks.id, title: smartBooks.title, author: smartBooks.author })
      .from(personaBookBindings)
      .leftJoin(smartBooks, eq(personaBookBindings.bookId, smartBooks.id))
      .where(and(eq(personaBookBindings.chatStyle, style), eq(personaBookBindings.isActive, 1)));
    const books = bookRows.filter(r => r.id !== null) as Array<{ id: number; title: string; author: string | null }>;
    if (books.length > 0) result.push({ chatStyle: style, books });
  }
  return result;
});

// 公開：取得指定助教角色綁定的書本。一般聊天頁必須精準依助教分流，不能混用其他助教書單。
const getPublicLinkedBooksByStyle = publicProcedure
  .input(z.object({ chatStyle: z.enum(VALID_CHAT_STYLES) }))
  .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return [];
    const bookRows = await db2
      .select({ id: smartBooks.id, title: smartBooks.title, author: smartBooks.author })
      .from(personaBookBindings)
      .leftJoin(smartBooks, eq(personaBookBindings.bookId, smartBooks.id))
      .where(and(eq(personaBookBindings.chatStyle, input.chatStyle), eq(personaBookBindings.isActive, 1)));
    return bookRows.filter((row) => row.id !== null) as Array<{ id: number; title: string; author: string | null }>;
  });

// 公開：前端學生端取得所有助教的設定（抬頭、擅長科目）
const getPublicPersonaSettings = publicProcedure.query(async () => {
  const db2 = await getDb();
  if (!db2) return [];
  const settings = await db2.select().from(personaSettings);
  return settings;
});

const PERSONA_VISIBILITY_KEY = 'persona_visibility';

// 公開查詢：各助教是否顯示（學生端需要）
const getPersonaVisibility = publicProcedure.query(async () => {
  const db2 = await getDb();
  // 預設全部顯示
  const defaultVisibility: Record<string, boolean> = {};
  for (const s of VALID_CHAT_STYLES) defaultVisibility[s] = true;
  if (!db2) return defaultVisibility;
  const rows = await db2.select().from(systemSettings).where(eq(systemSettings.key, PERSONA_VISIBILITY_KEY));
  if (rows.length === 0) return defaultVisibility;
  try {
    const saved = JSON.parse(rows[0].value) as Record<string, boolean>;
    // 合併預設值（確保新增助教也有預設）
    return { ...defaultVisibility, ...saved };
  } catch {
    return defaultVisibility;
  }
});

// 管理員：設定各助教顯示狀態
const setPersonaVisibility = adminProcedure
  .input(z.object({ visibility: z.record(z.string(), z.boolean()) }))
  .mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const value = JSON.stringify(input.visibility);
    const existing = await db2.select().from(systemSettings).where(eq(systemSettings.key, PERSONA_VISIBILITY_KEY));
    if (existing.length > 0) {
      await db2.update(systemSettings).set({ value }).where(eq(systemSettings.key, PERSONA_VISIBILITY_KEY));
    } else {
      await db2.insert(systemSettings).values({ key: PERSONA_VISIBILITY_KEY, value, description: 'AI 助教顯示開關' });
    }
    return { success: true };
  });

export const personaBookBindingRouter = router({
  getBindings,
  setBindings,
  getBookIdsByChatStyle,
  getAvailableBooks,
  getPersonaSettings,
  setPersonaSetting,
  setPersonaShowLinkedBooks,
  getPublicPersonaSettings,
  getPublicLinkedBooks,
  getPublicLinkedBooksByStyle,
  getPersonaVisibility,
  setPersonaVisibility,
});
