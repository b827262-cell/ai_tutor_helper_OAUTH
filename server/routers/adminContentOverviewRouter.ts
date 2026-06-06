/**
 * 後台「學生內容總覽」Router
 * 整合四大資料來源：對話紀錄、錯題本、智能筆記、智能手稿
 * 支援全文搜尋、篩選學生/書本/章節，並附統計排行
 */
import { z } from "zod";
import { adminProcedure } from "../_core/trpc";
import { getDb } from "../db";
import {
  smartBookWrongAnswers,
  practiceWrongBook,
  smartBookSavedMessages,
  pdfImageNotes,
  smartBooks,
  smartBookChapters,
  users,
  tutorChatMessages,
  tutorChatSessions,
  aiGeneratedQuestions,
  realExamQuestions,
  examSetQuestions,
} from "../../drizzle/schema";
import { eq, desc, like, or, and, sql, count, asc } from "drizzle-orm";

const PAGE_SIZE = 20;

// ==================== 對話紀錄 ====================
export const adminContentConversationsRouter = {
  /** 取得所有書本對話紀錄（來自 tutor_chat_messages + tutor_chat_sessions） */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（對話內容）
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
        conditions.push(like(tutorChatMessages.content, `%${input.search}%`));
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
        conditions.push(eq(tutorChatSessions.smartBookId, input.bookId));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: tutorChatMessages.id,
            role: tutorChatMessages.role,
            content: tutorChatMessages.content,
            createdAt: tutorChatMessages.createdAt,
            sessionId: tutorChatMessages.sessionId,
            userId: tutorChatMessages.userId,
            sessionTitle: tutorChatSessions.title,
            bookId: tutorChatSessions.smartBookId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
          })
          .from(tutorChatMessages)
          .innerJoin(tutorChatSessions, eq(tutorChatSessions.id, tutorChatMessages.sessionId))
          .leftJoin(users, eq(users.id, tutorChatMessages.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, tutorChatSessions.smartBookId))
          .where(whereClause)
          .orderBy(desc(tutorChatMessages.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(tutorChatMessages)
          .innerJoin(tutorChatSessions, eq(tutorChatSessions.id, tutorChatMessages.sessionId))
          .leftJoin(users, eq(users.id, tutorChatMessages.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, tutorChatSessions.smartBookId))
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
  /** 取得所有學生錯題本（來自 practice_wrong_book） */
  list: adminProcedure
    .input(
      z.object({
        page: z.number().default(1),
        search: z.string().optional(),    // 關鍵字（題目內容）
        userSearch: z.string().optional(), // 學生姓名/email
        bookId: z.number().optional(),
        isResolved: z.boolean().optional(), // 是否已掌握
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("資料庫連接失敗");

      const offset = (input.page - 1) * PAGE_SIZE;

      const conditions = [];
      if (input.search) {
        conditions.push(like(practiceWrongBook.questionText, `%${input.search}%`));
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
        conditions.push(eq(practiceWrongBook.bookId, input.bookId));
      }
      if (input.isResolved !== undefined) {
        conditions.push(eq(practiceWrongBook.isResolved, input.isResolved ? 1 : 0));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const [rows, totalRows] = await Promise.all([
        db
          .select({
            id: practiceWrongBook.id,
            question: practiceWrongBook.questionText,
            options: practiceWrongBook.options,
            correctAnswer: practiceWrongBook.correctAnswer,
            userAnswer: practiceWrongBook.userAnswer,
            chapterName: practiceWrongBook.chapterName,
            sourceType: practiceWrongBook.sourceType,
            wrongCount: practiceWrongBook.wrongCount,
            note: practiceWrongBook.note,
            isResolved: practiceWrongBook.isResolved,
            resolvedAt: practiceWrongBook.resolvedAt,
            createdAt: practiceWrongBook.createdAt,
            userId: practiceWrongBook.userId,
            bookId: practiceWrongBook.bookId,
            userName: users.name,
            userNickname: users.nickname,
            userEmail: users.email,
            bookTitle: smartBooks.title,
          })
          .from(practiceWrongBook)
          .leftJoin(users, eq(users.id, practiceWrongBook.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, practiceWrongBook.bookId))
          .where(whereClause)
          .orderBy(desc(practiceWrongBook.createdAt))
          .limit(PAGE_SIZE)
          .offset(offset),
        db
          .select({ cnt: count() })
          .from(practiceWrongBook)
          .leftJoin(users, eq(users.id, practiceWrongBook.userId))
          .leftJoin(smartBooks, eq(smartBooks.id, practiceWrongBook.bookId))
          .where(whereClause),
      ]);

      // 批次撈各來源的解析
      const aiExamIds = rows.filter(r => r.sourceType === 'ai_exam').map(r => r.questionId as number);
      const realExamIds = rows.filter(r => r.sourceType === 'real_exam').map(r => r.questionId as number);
      const examSetIds = rows.filter(r => r.sourceType === 'exam_set').map(r => r.questionId as number);

      const [aiExplanations, realExplanations, examSetExplanations] = await Promise.all([
        aiExamIds.length > 0
          ? db.select({ id: aiGeneratedQuestions.id, explanation: aiGeneratedQuestions.explanation })
              .from(aiGeneratedQuestions)
              .where(sql`${aiGeneratedQuestions.id} IN (${sql.join(aiExamIds.map(id => sql`${id}`), sql`, `)})`)
          : Promise.resolve([]),
        realExamIds.length > 0
          ? db.select({ id: realExamQuestions.id, explanation: realExamQuestions.explanation })
              .from(realExamQuestions)
              .where(sql`${realExamQuestions.id} IN (${sql.join(realExamIds.map(id => sql`${id}`), sql`, `)})`)
          : Promise.resolve([]),
        examSetIds.length > 0
          ? db.select({ id: examSetQuestions.id, explanation: examSetQuestions.explanation })
              .from(examSetQuestions)
              .where(sql`${examSetQuestions.id} IN (${sql.join(examSetIds.map(id => sql`${id}`), sql`, `)})`)
          : Promise.resolve([]),
      ]);

      const explanationMap = new Map<string, string | null>();
      for (const r of aiExplanations) explanationMap.set(`ai_exam_${r.id}`, r.explanation ?? null);
      for (const r of realExplanations) explanationMap.set(`real_exam_${r.id}`, r.explanation ?? null);
      for (const r of examSetExplanations) explanationMap.set(`exam_set_${r.id}`, r.explanation ?? null);

      const itemsWithExplanation = rows.map(r => ({
        ...r,
        explanation: explanationMap.get(`${r.sourceType}_${r.questionId}`) ?? null,
      }));

      return {
        items: itemsWithExplanation,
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
      db.select({ cnt: count() }).from(tutorChatMessages),
      db.select({ cnt: count() }).from(practiceWrongBook),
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

  /** 被閱讀最多的書本 Top 10（依對話訊息數量） */
  topChapters: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const rows = await db
      .select({
        bookId: tutorChatSessions.smartBookId,
        bookTitle: smartBooks.title,
        chapterTitle: sql<string>`NULL`.as("chapterTitle"),
        msgCount: count(),
      })
      .from(tutorChatMessages)
      .innerJoin(tutorChatSessions, eq(tutorChatSessions.id, tutorChatMessages.sessionId))
      .leftJoin(smartBooks, eq(smartBooks.id, tutorChatSessions.smartBookId))
      .where(sql`${tutorChatSessions.smartBookId} IS NOT NULL`)
      .groupBy(tutorChatSessions.smartBookId, smartBooks.title)
      .orderBy(desc(count()))
      .limit(10);

    return rows.map(r => ({
      ...r,
      chapterTitle: r.bookTitle,
    }));
  }),

  /** 近期熱門書本 Top 10（依最近 30 天對話數） */
  hotBooks: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new Error("資料庫連接失敗");

    const thirtyDaysAgo = Date.now() - 30 * 86400000;

    const rows = await db
      .select({
        bookId: tutorChatSessions.smartBookId,
        bookTitle: smartBooks.title,
        msgCount: count(),
      })
      .from(tutorChatMessages)
      .innerJoin(tutorChatSessions, eq(tutorChatSessions.id, tutorChatMessages.sessionId))
      .leftJoin(smartBooks, eq(smartBooks.id, tutorChatSessions.smartBookId))
      .where(
        and(
          sql`${tutorChatSessions.smartBookId} IS NOT NULL`,
          sql`${tutorChatMessages.createdAt} >= ${thirtyDaysAgo}`
        )
      )
      .groupBy(tutorChatSessions.smartBookId, smartBooks.title)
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
