/**
 * 後台「學生內容總覽」Router
 * 整合四大資料來源：對話紀錄、錯題本、智能筆記、智能手稿
 * 支援全文搜尋、篩選學生/書本/章節，並附統計排行
 */
import { z } from "zod";
import { adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import {
  smartBookConversations,
  smartBookWrongAnswers,
  smartBookSavedMessages,
  pdfImageNotes,
  smartBooks,
  smartBookChapters,
  users,
  smartBookProgress,
} from "../../drizzle/schema";
import { eq, desc, like, or, and, sql, count, asc } from "drizzle-orm";

const PAGE_SIZE = 20;

// ==================== 對話紀錄 ====================
export const adminContentConversationsRouter = {
  /** 取得所有書本對話紀錄（含學生姓名、書名、章節） */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（對話內容）
        userSearch: z.string().optional(), // 學生姓名/email
        bookId: z.number().optional(),
        chapterId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * PAGE_SIZE;

      const conditions = [];
      if (input.search) {
        conditions.push(like(smartBookConversations.content, `%${input.search}%`));
      }
      if (input.userSearch) {
        conditions.push(
          or(
            like(users.name, `%${input.userSearch}%`),
            like(users.nickname, `%${input.userSearch}%`),
            like(users.email, `%${input.userSearch}%`)
          )
        );
      }
      if (input.bookId) {
        conditions.push(eq(smartBookConversations.bookId, input.bookId));
      }
      if (input.chapterId) {
        conditions.push(eq(smartBookConversations.chapterId, input.chapterId));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: smartBookConversations.id,
            role: smartBookConversations.role,
            content: smartBookConversations.content,
            createdAt: smartBookConversations.createdAt,
            userId: smartBookConversations.userId,
            bookId: smartBookConversations.bookId,
            chapterId: smartBookConversations.chapterId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
            chapterTitle: smartBookChapters.title,
          })
          .from(smartBookConversations)
          .leftJoin(users, eq(users.id, smartBookConversations.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookConversations.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookConversations.chapterId))
          .where(whereClause)
          .orderBy(desc(smartBookConversations.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(smartBookConversations)
          .leftJoin(users, eq(users.id, smartBookConversations.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookConversations.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookConversations.chapterId))
          .where(whereClause),
      ]);

      return {
        items: rows,
        total: totalRows[0]?.cnt ?? 0,
        page: input.page,
        pageSize: PAGE_SIZE,
      };
    }),
};

// ==================== 錯題本 ====================
export const adminContentWrongAnswersRouter = {
  /** 取得所有學生錯題本 */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（題目內容）
        userSearch: z.string().optional(), // 學生姓名/email
        bookId: z.number().optional(),
        chapterId: z.number().optional(),
        isLearned: z.boolean().optional(), // 是否已學會
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * PAGE_SIZE;

      const conditions = [];
      if (input.search) {
        conditions.push(like(smartBookWrongAnswers.question, `%${input.search}%`));
      }
      if (input.userSearch) {
        conditions.push(
          or(
            like(users.name, `%${input.userSearch}%`),
            like(users.nickname, `%${input.userSearch}%`),
            like(users.email, `%${input.userSearch}%`)
          )
        );
      }
      if (input.bookId) {
        conditions.push(eq(smartBookWrongAnswers.bookId, input.bookId));
      }
      if (input.chapterId) {
        conditions.push(eq(smartBookWrongAnswers.chapterId, input.chapterId));
      }
      if (input.isLearned !== undefined) {
        conditions.push(eq(smartBookWrongAnswers.isLearned, input.isLearned ? 1 : 0));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: smartBookWrongAnswers.id,
            question: smartBookWrongAnswers.question,
            options: smartBookWrongAnswers.options,
            correctIndex: smartBookWrongAnswers.correctIndex,
            userAnswer: smartBookWrongAnswers.userAnswer,
            hint: smartBookWrongAnswers.hint,
            isLearned: smartBookWrongAnswers.isLearned,
            learnedAt: smartBookWrongAnswers.learnedAt,
            createdAt: smartBookWrongAnswers.createdAt,
            userId: smartBookWrongAnswers.userId,
            bookId: smartBookWrongAnswers.bookId,
            chapterId: smartBookWrongAnswers.chapterId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
            chapterTitle: smartBookChapters.title,
          })
          .from(smartBookWrongAnswers)
          .leftJoin(users, eq(users.id, smartBookWrongAnswers.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookWrongAnswers.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookWrongAnswers.chapterId))
          .where(whereClause)
          .orderBy(desc(smartBookWrongAnswers.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(smartBookWrongAnswers)
          .leftJoin(users, eq(users.id, smartBookWrongAnswers.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookWrongAnswers.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookWrongAnswers.chapterId))
          .where(whereClause),
      ]);

      return {
        items: rows,
        total: totalRows[0]?.cnt ?? 0,
        page: input.page,
        pageSize: PAGE_SIZE,
      };
    }),
};

// ==================== 智能筆記 ====================
export const adminContentNotesRouter = {
  /** 取得所有學生智能筆記（收藏的 AI 回覆 + 自己打的筆記） */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（標題/問題/筆記內容）
        userSearch: z.string().optional(), // 學生姓名/email
        bookId: z.number().optional(),
        chapterId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * PAGE_SIZE;

      const conditions = [
        // 排除資料夾佔位列
        sql`${smartBookSavedMessages.content} != '__folder_placeholder__'`,
      ];
      if (input.search) {
        conditions.push(
          or(
            like(smartBookSavedMessages.title, `%${input.search}%`),
            like(smartBookSavedMessages.question, `%${input.search}%`),
            like(smartBookSavedMessages.note, `%${input.search}%`),
            like(smartBookSavedMessages.content, `%${input.search}%`)
          )!
        );
      }
      if (input.userSearch) {
        conditions.push(
          or(
            like(users.name, `%${input.userSearch}%`),
            like(users.nickname, `%${input.userSearch}%`),
            like(users.email, `%${input.userSearch}%`)
          )!
        );
      }
      if (input.bookId) {
        conditions.push(eq(smartBookSavedMessages.bookId, input.bookId));
      }
      if (input.chapterId) {
        conditions.push(eq(smartBookSavedMessages.chapterId, input.chapterId));
      }

      const whereClause = and(...conditions);

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: smartBookSavedMessages.id,
            title: smartBookSavedMessages.title,
            question: smartBookSavedMessages.question,
            content: smartBookSavedMessages.content,
            note: smartBookSavedMessages.note,
            folderName: smartBookSavedMessages.folderName,
            subjectName: smartBookSavedMessages.subjectName,
            createdAt: smartBookSavedMessages.createdAt,
            userId: smartBookSavedMessages.userId,
            bookId: smartBookSavedMessages.bookId,
            chapterId: smartBookSavedMessages.chapterId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
            chapterTitle: smartBookChapters.title,
          })
          .from(smartBookSavedMessages)
          .leftJoin(users, eq(users.id, smartBookSavedMessages.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookSavedMessages.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookSavedMessages.chapterId))
          .where(whereClause)
          .orderBy(desc(smartBookSavedMessages.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(smartBookSavedMessages)
          .leftJoin(users, eq(users.id, smartBookSavedMessages.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, smartBookSavedMessages.bookId))
          .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookSavedMessages.chapterId))
          .where(whereClause),
      ]);

      return {
        items: rows,
        total: totalRows[0]?.cnt ?? 0,
        page: input.page,
        pageSize: PAGE_SIZE,
      };
    }),
};

// ==================== 智能手稿 ====================
export const adminContentHandscriptRouter = {
  /** 取得所有學生智能手稿（PDF 截圖 + 繪圖板筆跡） */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（標題）
        userSearch: z.string().optional(), // 學生姓名/email
        bookId: z.number().optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * PAGE_SIZE;

      const conditions = [];
      if (input.search) {
        conditions.push(like(pdfImageNotes.title, `%${input.search}%`));
      }
      if (input.userSearch) {
        conditions.push(
          or(
            like(users.name, `%${input.userSearch}%`),
            like(users.nickname, `%${input.userSearch}%`),
            like(users.email, `%${input.userSearch}%`)
          )
        );
      }
      if (input.bookId) {
        conditions.push(eq(pdfImageNotes.bookId, input.bookId));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: pdfImageNotes.id,
            title: pdfImageNotes.title,
            pageNumber: pdfImageNotes.pageNumber,
            imageUrl: pdfImageNotes.imageUrl,
            source: pdfImageNotes.source,
            createdAt: pdfImageNotes.createdAt,
            userId: pdfImageNotes.userId,
            bookId: pdfImageNotes.bookId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
          })
          .from(pdfImageNotes)
          .leftJoin(users, eq(users.id, pdfImageNotes.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, pdfImageNotes.bookId))
          .where(whereClause)
          .orderBy(desc(pdfImageNotes.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(pdfImageNotes)
          .leftJoin(users, eq(users.id, pdfImageNotes.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, pdfImageNotes.bookId))
          .where(whereClause),
      ]);

      return {
        items: rows,
        total: totalRows[0]?.cnt ?? 0,
        page: input.page,
        pageSize: PAGE_SIZE,
      };
    }),
};

// ==================== 統計 ====================
export const adminContentStatsRouter = {
  /** 取得整體統計數據 */
  getSummary: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const [convCount, wrongCount, noteCount, handscriptCount] = await Promise.all([
      db.select({ cnt: count() }).from(smartBookConversations),
      db.select({ cnt: count() }).from(smartBookWrongAnswers),
      db
        .select({ cnt: count() })
        .from(smartBookSavedMessages)
        .where(sql`${smartBookSavedMessages.content} != '__folder_placeholder__'`),
      db.select({ cnt: count() }).from(pdfImageNotes),
    ]);

    return {
      conversations: convCount[0]?.cnt ?? 0,
      wrongAnswers: wrongCount[0]?.cnt ?? 0,
      notes: noteCount[0]?.cnt ?? 0,
      handscripts: handscriptCount[0]?.cnt ?? 0,
    };
  }),

  /** 被閱讀最多的章節 Top 10（依對話紀錄數量） */
  topChapters: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const rows = await db
      .select({
        chapterId: smartBookConversations.chapterId,
        chapterTitle: smartBookChapters.title,
        bookId: smartBookConversations.bookId,
        bookTitle: smartBooks.title,
        msgCount: count(),
      })
      .from(smartBookConversations)
      .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookConversations.chapterId))
      .leftJoin(smartBooks, eq(smartBooks.id, smartBookConversations.bookId))
      .where(sql`${smartBookConversations.chapterId} IS NOT NULL`)
      .groupBy(
        smartBookConversations.chapterId,
        smartBookConversations.bookId,
        smartBookChapters.title,
        smartBooks.title
      )
      .orderBy(desc(count()))
      .limit(10);

    return rows;
  }),

  /** 近期熱門書本 Top 10（依最近 30 天對話數） */
  hotBooks: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");

    const rows = await db
      .select({
        bookId: smartBookConversations.bookId,
        bookTitle: smartBooks.title,
        msgCount: count(),
      })
      .from(smartBookConversations)
      .leftJoin(smartBooks, eq(smartBooks.id, smartBookConversations.bookId))
      .where(sql`${smartBookConversations.createdAt} >= ${thirtyDaysAgo}`)
      .groupBy(smartBookConversations.bookId, smartBooks.title)
      .orderBy(desc(count()))
      .limit(10);

    return rows;
  }),

  /** 錯題最多的章節 Top 10 */
  topWrongChapters: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const rows = await db
      .select({
        chapterId: smartBookWrongAnswers.chapterId,
        chapterTitle: smartBookChapters.title,
        bookId: smartBookWrongAnswers.bookId,
        bookTitle: smartBooks.title,
        wrongCount: count(),
      })
      .from(smartBookWrongAnswers)
      .leftJoin(smartBookChapters, eq(smartBookChapters.id, smartBookWrongAnswers.chapterId))
      .leftJoin(smartBooks, eq(smartBooks.id, smartBookWrongAnswers.bookId))
      .groupBy(
        smartBookWrongAnswers.chapterId,
        smartBookWrongAnswers.bookId,
        smartBookChapters.title,
        smartBooks.title
      )
      .orderBy(desc(count()))
      .limit(10);

    return rows;
  }),

  /** 取得所有書本清單（供篩選用） */
  bookList: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const rows = await db
      .select({ id: smartBooks.id, title: smartBooks.title })
      .from(smartBooks)
      .orderBy(asc(smartBooks.title));

    return rows;
  }),

  /** 取得指定書本的章節清單（供篩選用） */
  chapterList: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const rows = await db
        .select({ id: smartBookChapters.id, title: smartBookChapters.title, sortOrder: smartBookChapters.sortOrder })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder));

      return rows;
    }),
};
