/**
 * AI 助教系統 Router
 * - 類科管理（後台）
 * - 書本關聯管理（後台）
 * - 精準搜尋 + 聊天（前台）
 * - 問答記錄（後台）
 */

import { z } from "zod";
import * as fs from "node:fs";
import * as path from "node:path";
import { router, protectedProcedure, publicProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { invokeLLM } from "../_core/llm-providers";

/** 清理 LLM 回傳文字中的非法 JSON 控制字元 */
function sanitizeLLMText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}
import {
  tutorSubjects,
  tutorSubjectBooks,
  tutorSubjectExamSources,
  tutorSubjectVideoCourses,
  tutorChatSessions,
  tutorChatMessages,
  smartBookChapters,
  smartBookChapterQA,
  smartBookUnitQA,
  aiQuestionSources,
  aiGeneratedExams,
  examSubjects,
  learningMaterials,
  knowledgeBasePdfs,
  questionBank,
  practiceWrongBook,
  pageTextCache,
  lessonPoints,
  smartBookProgress,
  smartBookCategories,
  smartBooks as smartBooksTable,
  smartBookEssayQuestions,
  examSourceQuestions,
  examSourceBookLinks,
  examSourceQuestionExcludes,
  smartBookSavedMessages,
} from "../../drizzle/schema";
import { eq, desc, asc, and, like, or, sql, count, notInArray, inArray as inArrayDrizzle, ne, gte, lte, type SQL } from "drizzle-orm";
import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";

// ==================== 類科管理（後台）====================
export const tutorSubjectsAdminRouter = router({
  // 取得所有類科
  getAll: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const subjects = await db
      .select()
      .from(tutorSubjects)
      .orderBy(asc(tutorSubjects.sortOrder), asc(tutorSubjects.id));
    return subjects;
  }),

  // 新增類科
  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100),
        description: z.string().optional(),
        iconEmoji: z.string().optional().default("📚"),
        sortOrder: z.number().optional().default(0),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const now = Date.now();
      await db.insert(tutorSubjects).values({
        name: input.name,
        description: input.description ?? null,
        iconEmoji: input.iconEmoji ?? "📚",
        sortOrder: input.sortOrder ?? 0,
        isEnabled: 1,
        createdAt: now,
        updatedAt: now,
      });
      return { success: true };
    }),

  // 更新類科
  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(100).optional(),
        description: z.string().optional().nullable(),
        iconEmoji: z.string().optional(),
        sortOrder: z.number().optional(),
        isEnabled: z.boolean().optional(),
        subjectFocus: z.string().optional().nullable(), // 專業類科，如「刑法」
        showLinkedBooks: z.boolean().optional(), // 公開關聯書名
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...rest } = input;
      const updateData: Record<string, unknown> = { updatedAt: Date.now() };
      if (rest.name !== undefined) updateData.name = rest.name;
      if (rest.description !== undefined) updateData.description = rest.description;
      if (rest.iconEmoji !== undefined) updateData.iconEmoji = rest.iconEmoji;
      if (rest.sortOrder !== undefined) updateData.sortOrder = rest.sortOrder;
      if (rest.isEnabled !== undefined) updateData.isEnabled = rest.isEnabled ? 1 : 0;
      if (rest.subjectFocus !== undefined) updateData.subjectFocus = rest.subjectFocus;
      if (rest.showLinkedBooks !== undefined) updateData.showLinkedBooks = rest.showLinkedBooks ? 1 : 0;
      await db.update(tutorSubjects).set(updateData).where(eq(tutorSubjects.id, id));
      return { success: true };
    }),

  // 刪除類科
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 先刪除關聯書本
      await db.delete(tutorSubjectBooks).where(eq(tutorSubjectBooks.subjectId, input.id));
      await db.delete(tutorSubjects).where(eq(tutorSubjects.id, input.id));
      return { success: true };
    }),

  // 自動從智能書本的 examType 產生類科（不重複）
  autoGenerate: protectedProcedure.mutation(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const { smartBooks } = await import("../../drizzle/schema");
    // 取得所有不重複的 examType
    const books = await db
      .select({ examType: smartBooks.examType })
      .from(smartBooks)
      .where(sql`${smartBooks.examType} IS NOT NULL AND ${smartBooks.examType} != ''`);
    const uniqueTypes = [...new Set(books.map((b) => b.examType).filter(Boolean))] as string[];
    // 取得已有的類科名稱
    const existing = await db.select({ name: tutorSubjects.name }).from(tutorSubjects);
    const existingNames = new Set(existing.map((e) => e.name));
    let created = 0;
    const now = Date.now();
    for (const type of uniqueTypes) {
      if (!existingNames.has(type)) {
        await db.insert(tutorSubjects).values({
          name: type,
          description: null,
          iconEmoji: "📚",
          sortOrder: 0,
          isEnabled: 1,
          createdAt: now,
          updatedAt: now,
        });
        created++;
      }
    }
    return { created, total: uniqueTypes.length };
  }),
});

// ==================== 類科書本關聯（後台）====================
export const tutorSubjectBooksAdminRouter = router({
  // 取得某類科的關聯書本
  getBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");
      const rows = await db
        .select({
          id: tutorSubjectBooks.id,
          subjectId: tutorSubjectBooks.subjectId,
          smartBookId: tutorSubjectBooks.smartBookId,
          sortOrder: tutorSubjectBooks.sortOrder,
          createdAt: tutorSubjectBooks.createdAt,
          bookTitle: smartBooks.title,
          bookAuthor: smartBooks.author,
          bookCoverUrl: smartBooks.coverImageUrl,
          bookExamType: smartBooks.examType,
        })
        .from(tutorSubjectBooks)
        .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(eq(tutorSubjectBooks.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectBooks.sortOrder));
      return rows;
    }),

  // 新增書本關聯
  addBook: protectedProcedure
    .input(z.object({ subjectId: z.number(), smartBookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 檢查是否已存在
      const existing = await db
        .select()
        .from(tutorSubjectBooks)
        .where(
          and(
            eq(tutorSubjectBooks.subjectId, input.subjectId),
            eq(tutorSubjectBooks.smartBookId, input.smartBookId)
          )
        );
      if (existing.length > 0) return { success: true, message: "已存在" };
      await db.insert(tutorSubjectBooks).values({
        subjectId: input.subjectId,
        smartBookId: input.smartBookId,
        sortOrder: 0,
        createdAt: Date.now(),
      });
      return { success: true };
    }),

  // 批次新增多本書本關聯
  addBooks: protectedProcedure
    .input(z.object({ subjectId: z.number(), smartBookIds: z.array(z.number()) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      let added = 0;
      let skipped = 0;
      const now = Date.now();
      for (const smartBookId of input.smartBookIds) {
        const existing = await db
          .select()
          .from(tutorSubjectBooks)
          .where(
            and(
              eq(tutorSubjectBooks.subjectId, input.subjectId),
              eq(tutorSubjectBooks.smartBookId, smartBookId)
            )
          );
        if (existing.length > 0) { skipped++; continue; }
        await db.insert(tutorSubjectBooks).values({
          subjectId: input.subjectId,
          smartBookId,
          sortOrder: 0,
          createdAt: now,
        });
        added++;
      }
      return { success: true, added, skipped };
    }),

  // 移除書本關聯
  removeBook: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.delete(tutorSubjectBooks).where(eq(tutorSubjectBooks.id, input.id));
      return { success: true };
    }),

  // 更新書本對應類科的排序（sortOrder）
  updateBookSortOrder: protectedProcedure
    .input(z.object({
      subjectId: z.number(),
      // 將書本對應的 tutorSubjectBooks.id 下移或上移
      bookLinkId: z.number(),
      direction: z.enum(['up', 'down']),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 取得該類科所有書本，依 sortOrder 排序
      const allLinks = await db
        .select({ id: tutorSubjectBooks.id, sortOrder: tutorSubjectBooks.sortOrder })
        .from(tutorSubjectBooks)
        .where(eq(tutorSubjectBooks.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectBooks.sortOrder), asc(tutorSubjectBooks.id));
      const idx = allLinks.findIndex(l => l.id === input.bookLinkId);
      if (idx === -1) throw new TRPCError({ code: 'NOT_FOUND' });
      const swapIdx = input.direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= allLinks.length) return { success: true }; // 已在首尾
      // 交換 sortOrder
      const a = allLinks[idx];
      const b = allLinks[swapIdx];
      const newSortA = b.sortOrder;
      const newSortB = a.sortOrder;
      // 若兩者 sortOrder 相同，用 index 區分
      if (newSortA === newSortB) {
        await db.update(tutorSubjectBooks).set({ sortOrder: idx * 10 }).where(eq(tutorSubjectBooks.id, a.id));
        await db.update(tutorSubjectBooks).set({ sortOrder: swapIdx * 10 }).where(eq(tutorSubjectBooks.id, b.id));
      } else {
        await db.update(tutorSubjectBooks).set({ sortOrder: newSortA }).where(eq(tutorSubjectBooks.id, a.id));
        await db.update(tutorSubjectBooks).set({ sortOrder: newSortB }).where(eq(tutorSubjectBooks.id, b.id));
      }
      return { success: true };
    }),

  // 取得所有智能書本（供後台選擇關聯用）
  getAllSmartBooks: protectedProcedure
    .input(z.object({ keyword: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");
      let query = db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          coverImageUrl: smartBooks.coverImageUrl,
          examType: smartBooks.examType,
        })
        .from(smartBooks)
        .$dynamic();
      if (input.keyword && input.keyword.trim()) {
        query = query.where(
          or(
            like(smartBooks.title, `%${input.keyword.trim()}%`),
            like(smartBooks.author, `%${input.keyword.trim()}%`)
          )
        );
      }
      const results = await query.orderBy(asc(smartBooks.title)).limit(50);
      return results;
    }),
});

// ==================== 類科關聯考題來源（後台）====================
export const tutorSubjectExamSourcesAdminRouter = router({
  // 取得某類科的關聯考題來源
  getBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const links = await db.select().from(tutorSubjectExamSources)
        .where(eq(tutorSubjectExamSources.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectExamSources.sortOrder), asc(tutorSubjectExamSources.id));
      const result: any[] = [];
      for (const link of links) {
        if (link.sourceType === 'exam_set') {
          const { learningMaterials } = await import('../../drizzle/schema');
          const [src] = await db.select({ id: learningMaterials.id, title: learningMaterials.title })
            .from(learningMaterials).where(eq(learningMaterials.id, link.sourceId)).limit(1);
          if (src) result.push({ id: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: '老師精選題', questionCount: 0, status: 'published' });
        } else if (link.sourceType === 'real_exam') {
          // 精選模擬題 → aiGeneratedExams
          const [src] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, link.sourceId)).limit(1);
          if (src) result.push({ id: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: '精選模擬題', questionCount: src.totalQuestions ?? 0, status: src.status });
        } else if (link.sourceType === 'ai_exam') {
          const [src] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, link.sourceId)).limit(1);
          if (src) result.push({ id: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: 'AI 題庫', questionCount: src.totalQuestions ?? 0, status: src.status });
        } else if (link.sourceType === 'past_exam') {
          const [src] = await db.select({ id: examSubjects.id, name: examSubjects.name })
            .from(examSubjects).where(eq(examSubjects.id, link.sourceId)).limit(1);
          if (src) result.push({ id: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.name, typeLabel: '歷屆考古題', questionCount: 0, status: 'published' });
        }
      }
      return result;
    }),

  // 搜尋可關聯的考題來源
  searchSources: protectedProcedure
    .input(z.object({
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam', 'past_exam']),
      search: z.string().optional(),
      limit: z.number().default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      if (input.sourceType === 'exam_set') {
        // 老師精選題（learning_materials）
        const { learningMaterials } = await import('../../drizzle/schema');
        let q = db.select({ id: learningMaterials.id, title: learningMaterials.title, isPublic: learningMaterials.isPublic }).from(learningMaterials).$dynamic();
        if (input.search) q = q.where(like(learningMaterials.title, `%${input.search}%`));
        return (await q.limit(input.limit)).map(r => ({ ...r, displayName: r.title, typeLabel: '老師精選題' }));
      } else if (input.sourceType === 'real_exam') {
        // 精選模擬題 → aiGeneratedExams（已發布的 AI 生成題庫）
        let q = db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status }).from(aiGeneratedExams).where(eq(aiGeneratedExams.status, 'published')).$dynamic();
        if (input.search) q = q.where(and(eq(aiGeneratedExams.status, 'published'), like(aiGeneratedExams.title, `%${input.search}%`)));
        return (await q.limit(input.limit)).map(r => ({ ...r, displayName: r.title, typeLabel: '精選模擬題', questionCount: r.totalQuestions ?? 0 }));
      } else if (input.sourceType === 'ai_exam') {
        let q = db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status }).from(aiGeneratedExams).where(eq(aiGeneratedExams.status, 'published')).$dynamic();
        if (input.search) q = q.where(and(eq(aiGeneratedExams.status, 'published'), like(aiGeneratedExams.title, `%${input.search}%`)));
        return (await q.limit(input.limit)).map(r => ({ ...r, displayName: r.title, typeLabel: 'AI 題庫' }));
      } else {
        // 歷屆考古題：同時搜尋 examSubjects 和 learningMaterials（考題管理上傳的 PDF）
        const results: Array<{ id: number; displayName: string; typeLabel: string; source: string }> = [];
        // 1. 從 examSubjects 搜尋
        let q1 = db.select({ id: examSubjects.id, name: examSubjects.name }).from(examSubjects).$dynamic();
        if (input.search) q1 = q1.where(like(examSubjects.name, `%${input.search}%`));
        const examSubjectRows = await q1.limit(input.limit);
        for (const r of examSubjectRows) {
          results.push({ id: r.id, displayName: r.name, typeLabel: '歷屆考古題', source: 'examSubjects' });
        }
        // 2. 從 knowledgeBasePdfs 搜尋（考題管理上傳的 PDF，type='exam'）
        const kbCondition = input.search
          ? and(eq(knowledgeBasePdfs.type, 'exam'), like(knowledgeBasePdfs.title, `%${input.search}%`))
          : eq(knowledgeBasePdfs.type, 'exam');
        const kbRows = await db.select({ id: knowledgeBasePdfs.id, title: knowledgeBasePdfs.title })
          .from(knowledgeBasePdfs)
          .where(kbCondition)
          .limit(input.limit);
        for (const r of kbRows) {
          // 避免重複（用負數 id 區分來源）
          results.push({ id: -(r.id), displayName: `${r.title}（考題管理）`, typeLabel: '歷屆考古題', source: 'knowledgeBasePdfs' });
        }
        return results.slice(0, input.limit);
      }
    }),

  // 新增關聯
  addSource: protectedProcedure
    .input(z.object({
      subjectId: z.number(),
      sourceId: z.number(),
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam', 'past_exam']),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const existing = await db.select({ id: tutorSubjectExamSources.id })
        .from(tutorSubjectExamSources)
        .where(and(
          eq(tutorSubjectExamSources.subjectId, input.subjectId),
          eq(tutorSubjectExamSources.sourceId, input.sourceId),
          eq(tutorSubjectExamSources.sourceType, input.sourceType),
        )).limit(1);
      if (existing.length > 0) return { success: true, id: existing[0].id };
      const [result] = await db.insert(tutorSubjectExamSources).values({
        subjectId: input.subjectId,
        sourceId: input.sourceId,
        sourceType: input.sourceType,
        sortOrder: 0,
        createdBy: ctx.user.id,
      });
      return { success: true, id: (result as any).insertId };
    }),

  // 移除關聯
  removeSource: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(tutorSubjectExamSources).where(eq(tutorSubjectExamSources.id, input.id));
      return { success: true };
    }),
});

// ==================== 類科關聯影音函授課程（後台）====================
export const tutorSubjectVideoCoursesAdminRouter = router({
  // 取得某類科的關聯影音課程
  getBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 直接用 SQL JOIN
      const rows = await db.execute(
        sql`SELECT tsvc.id, tsvc.video_course_id, tsvc.sort_order, vc.title, vc.description, vc.is_published
            FROM tutor_subject_video_courses tsvc
            JOIN video_courses vc ON vc.id = tsvc.video_course_id
            WHERE tsvc.subject_id = ${input.subjectId}
            ORDER BY tsvc.sort_order ASC, tsvc.id ASC`
      );
      return (rows as any[])[0] as Array<{ id: number; video_course_id: number; sort_order: number; title: string; description: string | null; is_published: number }>;
    }),

  // 搜尋可關聯的影音課程
  searchCourses: protectedProcedure
    .input(z.object({ search: z.string().optional(), limit: z.number().default(20) }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const searchWhere = input.search
        ? sql`WHERE title LIKE ${`%${input.search}%`}`
        : sql``;
      const rows = await db.execute(
        sql`SELECT id, title, description, is_published FROM video_courses ${searchWhere} ORDER BY sort_order ASC, id ASC LIMIT ${input.limit}`
      );
      return (rows as any[])[0] as Array<{ id: number; title: string; description: string | null; is_published: number }>;
    }),

  // 新增關聯
  addCourse: protectedProcedure
    .input(z.object({ subjectId: z.number(), videoCourseId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const existing = await db.select({ id: tutorSubjectVideoCourses.id })
        .from(tutorSubjectVideoCourses)
        .where(and(
          eq(tutorSubjectVideoCourses.subjectId, input.subjectId),
          eq(tutorSubjectVideoCourses.videoCourseId, input.videoCourseId),
        )).limit(1);
      if (existing.length > 0) return { success: true, id: existing[0].id };
      const [result] = await db.insert(tutorSubjectVideoCourses).values({
        subjectId: input.subjectId,
        videoCourseId: input.videoCourseId,
        sortOrder: 0,
        createdAt: Date.now(),
      });
      return { success: true, id: (result as any).insertId };
    }),

  // 移除關聯
  removeCourse: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(tutorSubjectVideoCourses).where(eq(tutorSubjectVideoCourses.id, input.id));
      return { success: true };
    }),
});

// ==================== 前台：類科和書本列表 ====================
export const tutorPublicRouter = router({
  // 取得所有啟用的類科（含書本數量）
  getSubjects: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const subjects = await db
      .select()
      .from(tutorSubjects)
      .where(eq(tutorSubjects.isEnabled, 1))
      .orderBy(asc(tutorSubjects.sortOrder), asc(tutorSubjects.id));
    return subjects;
  }),

  // 取得某類科的書本列表（前台顯示）
  getBooksBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");
      if (input.subjectId) {
        // 特定類科的書本（只顯示公開書本）
        const rows = await db
          .select({
            id: smartBooks.id,
            title: smartBooks.title,
            author: smartBooks.author,
            coverImageUrl: smartBooks.coverImageUrl,
            examType: smartBooks.examType,
            pdfUrl: smartBooks.pdfUrl,
            subjectId: tutorSubjectBooks.subjectId,
          })
          .from(tutorSubjectBooks)
          .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
          .where(and(eq(tutorSubjectBooks.subjectId, input.subjectId), eq(smartBooks.isPublic, 1)))
          .orderBy(asc(tutorSubjectBooks.sortOrder));
        return rows.filter((r) => r.id !== null);
      } else {
        // 所有公開書本（去重）
        const rows = await db
          .select({
            id: smartBooks.id,
            title: smartBooks.title,
            author: smartBooks.author,
            coverImageUrl: smartBooks.coverImageUrl,
            examType: smartBooks.examType,
            pdfUrl: smartBooks.pdfUrl,
            subjectId: tutorSubjectBooks.subjectId,
          })
          .from(tutorSubjectBooks)
          .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
          .where(eq(smartBooks.isPublic, 1))
          .orderBy(asc(tutorSubjectBooks.sortOrder));
        // 去重（同一本書可能在多個類科）
        const seen = new Set<number>();
        return rows.filter((r) => {
          if (!r.id || seen.has(r.id)) return false;
          seen.add(r.id);
          return true;
        });
      }
    }),

  getBooksByIds: protectedProcedure
    .input(z.object({ bookIds: z.array(z.number()).min(1).max(30) }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const ids = Array.from(new Set(input.bookIds.filter((id) => Number.isFinite(id) && id > 0)));
      if (ids.length === 0) return [];
      const rows = await db
        .select({
          id: smartBooksTable.id,
          title: smartBooksTable.title,
          author: smartBooksTable.author,
          coverImageUrl: smartBooksTable.coverImageUrl,
          examType: smartBooksTable.examType,
          pdfUrl: smartBooksTable.pdfUrl,
          totalPages: smartBooksTable.totalPages,
          subjectId: tutorSubjectBooks.subjectId,
        })
        .from(smartBooksTable)
        .leftJoin(tutorSubjectBooks, eq(tutorSubjectBooks.smartBookId, smartBooksTable.id))
        .where(and(inArrayDrizzle(smartBooksTable.id, ids), eq(smartBooksTable.isPublic, 1)));
      const byId = new Map(rows.filter((r) => r.id !== null).map((r) => [r.id as number, r]));
      return ids.map((id) => byId.get(id)).filter(Boolean);
    }),

  // 搜尋公開教材（書本與講義，依書名、作者、分類、科目文字搜尋）
  searchBooks: protectedProcedure
    .input(z.object({ keyword: z.string() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const categories = await db
        .select()
        .from(smartBookCategories)
        .orderBy(asc(smartBookCategories.sortOrder), asc(smartBookCategories.id));
      const handoutRootIds = new Set(categories.filter((c) => c.isHandoutRoot === 1).map((c) => c.id));
      const handoutCategoryIds = new Set([
        ...handoutRootIds,
        ...categories.filter((c) => c.parentId != null && handoutRootIds.has(c.parentId)).map((c) => c.id),
      ]);
      const rows = await db
        .select({
          id: smartBooksTable.id,
          title: smartBooksTable.title,
          author: smartBooksTable.author,
          coverImageUrl: smartBooksTable.coverImageUrl,
          examType: smartBooksTable.examType,
          subjectId: smartBooksTable.categoryId,
          contentType: smartBooksTable.contentType,
          isPublic: smartBooksTable.isPublic,
          categoryId: smartBooksTable.categoryId,
          categoryName: smartBookCategories.name,
        })
        .from(smartBooksTable)
        .leftJoin(smartBookCategories, eq(smartBooksTable.categoryId, smartBookCategories.id))
        .orderBy(asc(smartBooksTable.sortOrder), asc(smartBooksTable.id));
      const keyword = input.keyword.trim().toLowerCase();
      const seen = new Set<number>();
      return rows.filter((r) => {
        if (!r.id || seen.has(r.id)) return false;
        const isHandout = r.contentType === "handout" || (r.categoryId != null && handoutCategoryIds.has(r.categoryId));
        if (r.isPublic !== 1 && !isHandout) return false;
        if (keyword) {
          const haystack = [
            r.title,
            r.author,
            r.examType,
            r.categoryName,
            isHandout ? "講義 上課講義 handout" : "書本 book",
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(keyword)) return false;
        }
        seen.add(r.id);
        return true;
      }).map(({ categoryName, isPublic, categoryId, ...book }) => ({
        ...book,
        contentType: book.contentType === "handout" || (categoryId != null && handoutCategoryIds.has(categoryId))
          ? "handout"
          : book.contentType,
      }));
    }),

  // 取得某類科的關聯考題來源（前台用）
  getExamSourcesBySubject: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const links = await db.select().from(tutorSubjectExamSources)
        .where(eq(tutorSubjectExamSources.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectExamSources.sortOrder), asc(tutorSubjectExamSources.id));
      const result: any[] = [];
      for (const link of links) {
        if (link.sourceType === 'exam_set') {
          const { learningMaterials } = await import('../../drizzle/schema');
          const [src] = await db.select({ id: learningMaterials.id, title: learningMaterials.title })
            .from(learningMaterials).where(eq(learningMaterials.id, link.sourceId)).limit(1);
          if (src) result.push({ linkId: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: '老師精選題', questionCount: 0, status: 'published' });
        } else if (link.sourceType === 'real_exam') {
          // 精選模擬題 → aiGeneratedExams（已發布的 AI 生成題庫）
          const [src] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, link.sourceId)).limit(1);
          if (src) result.push({ linkId: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: '精選模擬題', questionCount: src.totalQuestions ?? 0, status: src.status });
        } else if (link.sourceType === 'ai_exam') {
          const [src] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, link.sourceId)).limit(1);
          if (src) result.push({ linkId: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.title, typeLabel: 'AI 題庫', questionCount: src.totalQuestions ?? 0, status: src.status });
        } else if (link.sourceType === 'past_exam') {
          const [src] = await db.select({ id: examSubjects.id, name: examSubjects.name })
            .from(examSubjects).where(eq(examSubjects.id, link.sourceId)).limit(1);
          if (src) result.push({ linkId: link.id, sourceType: link.sourceType, sourceId: link.sourceId, displayName: src.name, typeLabel: '歷屆考古題', questionCount: 0, status: 'published' });
        }
      }
      return result;
    }),

  // 取得書本詳細資訊（聊天頁使用）
  getBookDetail: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");
      const [book] = await db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          description: smartBooks.description,
          coverImageUrl: smartBooks.coverImageUrl,
          pdfUrl: smartBooks.pdfUrl,
          pdfKey: smartBooks.pdfKey,
          totalPages: smartBooks.totalPages,
          isPublic: smartBooks.isPublic,
          requireVerification: smartBooks.requireVerification,
          verificationMode: smartBooks.verificationMode,
          purchaseUrl: smartBooks.purchaseUrl,
          verificationValidDays: smartBooks.verificationValidDays,
          pageOffset: smartBooks.pageOffset,
          processingStatus: smartBooks.processingStatus,
          processingStep: smartBooks.processingStep,
          hasPageNumbers: smartBooks.hasPageNumbers,
          examType: smartBooks.examType,
          categoryId: smartBooks.categoryId,
          language: smartBooks.language,
          purchaseGiftCredits: smartBooks.purchaseGiftCredits,
          contentType: smartBooks.contentType,
          memberJoinUrl: smartBooks.memberJoinUrl,
          teacherBio: smartBooks.teacherBio,
          mdSharedSearch: smartBooks.mdSharedSearch,
          useMdText: smartBooks.useMdText,
          sortOrder: smartBooks.sortOrder,
          structureLevel: smartBooks.structureLevel,
          createdBy: smartBooks.createdBy,
          createdAt: smartBooks.createdAt,
          updatedAt: smartBooks.updatedAt,
        })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId));
      if (!book) return null;
      // 查詢書本對應的 subjectId
      let subjectLink: { subjectId: number | null } | undefined;
      try {
        [subjectLink] = await db
          .select({ subjectId: tutorSubjectBooks.subjectId })
          .from(tutorSubjectBooks)
          .where(eq(tutorSubjectBooks.smartBookId, input.bookId))
          .limit(1);
      } catch (error) {
        if (process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin") {
          console.warn("[tutorPublic.getBookDetail] Skipping subject lookup in local development:", error);
        } else {
          throw error;
        }
      }
      return { ...book, subjectId: subjectLink?.subjectId ?? null };
    }),

  // 取得類科下按老師分組的書本（第二層老師選擇）
  getSubjectWithTeachers: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { smartBooks } = await import('../../drizzle/schema');
      const rows = await db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          coverImageUrl: smartBooks.coverImageUrl,
          examType: smartBooks.examType,
          sortOrder: tutorSubjectBooks.sortOrder,
        })
        .from(tutorSubjectBooks)
        .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(eq(tutorSubjectBooks.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectBooks.sortOrder));
      const books = rows.filter((r) => r.id !== null) as Array<{
        id: number; title: string | null; author: string | null;
        coverImageUrl: string | null; examType: string | null; sortOrder: number | null;
      }>;
      // 按老師分組
      const teacherMap = new Map<string, typeof books>();
      for (const book of books) {
        const teacher = book.author?.trim() || '未知老師';
        if (!teacherMap.has(teacher)) teacherMap.set(teacher, []);
        teacherMap.get(teacher)!.push(book);
      }
      const teachers = Array.from(teacherMap.entries()).map(([name, teacherBooks]) => ({
        name,
        books: teacherBooks,
        bookCount: teacherBooks.length,
        coverImageUrl: teacherBooks.find(b => b.coverImageUrl)?.coverImageUrl ?? null,
      }));
      return { teachers, totalBooks: books.length };
    }),

  // 根據書本章節動態生成預設問題（最多 4 題）
  getDynamicSuggestions: protectedProcedure
    .input(z.object({
      bookIds: z.array(z.number()),
      excludeQuestions: z.array(z.string()).optional(), // 本次 session 已顯示過的問題
      chapterId: z.number().optional(), // 當前章節 ID，優先取此章節的 QA
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { smartBookChapters, smartBookUnitQA, smartBookChapterQA, examSetQuestions, examSets, bookSuggestionCache, bookCustomSuggestions, smartBooks } = await import('../../drizzle/schema');
      const excludeSet = new Set(input.excludeQuestions ?? []);

      // 【快取優先】若每本書快取已達 100 個，直接從快取隨機取 4 個
      const bookId0 = input.bookIds[0];
      if (bookId0) {
        const cacheCount = await db
          .select({ cnt: sql<number>`COUNT(*)` })
          .from(bookSuggestionCache)
          .where(eq(bookSuggestionCache.bookId, bookId0));
        const total = Number(cacheCount[0]?.cnt ?? 0);
        if (total >= 100) {
          const cached = await db
            .select({ question: bookSuggestionCache.question })
            .from(bookSuggestionCache)
            .where(and(
              eq(bookSuggestionCache.bookId, bookId0),
              notInArray(bookSuggestionCache.question, input.excludeQuestions?.length ? input.excludeQuestions : ['__none__']),
            ))
            .orderBy(sql`RAND()`)
            .limit(4);
          if (cached.length >= 4) return cached.map(r => r.question);
        }
      }

      // 隨機洗牌函數
      function shuffle<T>(arr: T[]): T[] {
        const a = [...arr];
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
      }

      // 問題文字清理：去除多余空白、過濾太短或含特殊符號的問題
      // 超過 30 字的問題先保留原文，最後批次用 AI 精簡
      function cleanQ(raw: string): string | null {
        // 去除問題前置的 [標籤] 或 (標籤) 標記
        let clean = raw.replace(/^[\[\(][^\]\)]{1,20}[\]\)]\s*/, '').replace(/\s+/g, ' ').trim();
        if (clean.length < 8) return null;
        // 僅過濾含大量程式符號的問題（= + - * / \ ），不過濾中文對話常用的 [] ()
        if ((clean.match(/[\=\+\-\*\/\\]/g) ?? []).length > 5) return null;
        // 過濾不完整的問題：以連接詞/副詞開頭（表示是句子的後半段）
        if (/^[，。、；：！？]/.test(clean)) return null;
        if (/^(但|而|且|又|或|以及|因此|所以|然而|不過|另外|此外|其中|其次|再者|同時|若|如|當|在|對於|關於|依據|根據|按照|由於|基於|為了|雖然|即使|縱使|除非|只要|只有|不論|無論|不管|不論|甲|乙|丙|丁|A|B|C|D)/.test(clean)) return null;
        // 過濾結尾是連接詞或冒號的不完整句子
        if (/[，、；：的地得之以及或與和：]$/.test(clean.replace(/[？?]$/, ''))) return null;
        // 過濾大綱標題格式（如「一、學習重點」「1. 概念」「（一）說明」）
        if (/^[一二三四五六七八九十百千]+[、。]/.test(clean)) return null;
        if (/^[（(][一二三四五六七八九十\d]+[）)]/.test(clean)) return null;
        if (/^\d+[.、]\s*[^？?]{0,20}$/.test(clean)) return null;
        // 過濾含「學習重點」「課程大綱」「章節」等大綱性詞彙的標題
        if (/學習重點|課程大綱|章節目錄|本章重點|本節重點|學習目標|課程目標/.test(clean) && clean.length < 20) return null;
        // 過濾太短（去除問號後少於 8 字）的問題
        if (clean.replace(/[？?]$/, '').length < 8) return null;
        // 過濾含考卷格式說明文字（每小題X分、共X分、請問(...)等）
        if (/每小題|每題|共\d+分|（共|\(共|配分|滿分|請問[：:（(]/.test(clean)) return null;
        // 過濾情境題（超過 50 字的長情境描述，不適合作為建議問題）
        if (clean.replace(/[？?]$/, '').length > 50) return null;
        // 過濾以「某公司」「某機關」「某甲」「某乙」開頭的情境題
        if (/^某[公機甲乙丙丁單組人員]/.test(clean)) return null;
        // 過濾以「下列」「下面」開頭但沒有明確知識點的選項類問題
        if (/^下列.*何者/.test(clean) && clean.length > 40) return null;
        // 問題必須包含至少一個動詞或疑問詞，確保是完整問句
        const hasQuestionWord = /[是什麼哪如何為何為什麼怎麼能否可以有沒有請說明請解釋請問]/.test(clean);
        const hasVerb = /[是有做說明解釋分析比較討論判斷認定構成成立適用]/.test(clean);
        if (!hasQuestionWord && !hasVerb) return null;
        return clean.endsWith('？') || clean.endsWith('?') ? clean : clean + '？';
      }

      // AI 精簡超長問題（批次處理，超過 30 字的才精簡）
      async function shortenLongQuestions(questions: string[]): Promise<string[]> {
        const longOnes = questions.filter(q => q.replace(/[？?]$/, '').length > 30);
        if (longOnes.length === 0) return questions;
        try {
          const res = await invokeLLM({
            messages: [
              {
                role: 'system',
                content: '你是一個教學助手。請將以下每個問題精簡到 20 字以內，保留核心知識點，語意要完整，結尾加「？」。回傳純 JSON 陣列，陣列長度與輸入相同，例如：["精簡後問題1？", "精簡後問題2？"]',
              },
              {
                role: 'user',
                content: JSON.stringify(longOnes),
              },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'shortened_questions',
                strict: true,
                schema: {
                  type: 'object',
                  properties: {
                    questions: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['questions'],
                  additionalProperties: false,
                },
              },
            },
          });
          const parsed = JSON.parse(res.choices[0].message.content as string);
          const shortened: string[] = parsed.questions ?? [];
          // 建立對照表，替換超長問題
          const longMap = new Map(longOnes.map((q, i) => [q, shortened[i] ?? q]));
          return questions.map(q => longMap.get(q) ?? q);
        } catch {
          // AI 精簡失敗，fallback 直接截斷
          return questions.map(q => {
            const bare = q.replace(/[？?]$/, '');
            return bare.length > 30 ? bare.slice(0, 28) + '…？' : q;
          });
        }
      }

      // 各來源的問題池（只保留 QA 和知識點）
      const recommendedQs: string[] = [];  // 老師標記推薦（最優先）
      const chapterQs: string[] = [];      // 章節 QA
      const unitQs: string[] = [];         // 精選考題（知識點）

      for (const bookId of input.bookIds.slice(0, 3)) {
        // 1.【最優先】老師標記為推薦的章節 QA（優先當前章節）
        const recQAWhere = input.chapterId
          ? and(eq(smartBookChapterQA.bookId, bookId), eq(smartBookChapterQA.chapterId, input.chapterId), eq(smartBookChapterQA.isRecommended, 1))
          : and(eq(smartBookChapterQA.bookId, bookId), eq(smartBookChapterQA.isRecommended, 1));
        const recQAs = await db
          .select({ question: smartBookChapterQA.question })
          .from(smartBookChapterQA)
          .where(recQAWhere)
          .orderBy(sql`RAND()`)
          .limit(8);
        for (const q of recQAs) {
          const c = cleanQ(q.question);
          if (c && !excludeSet.has(c)) recommendedQs.push(c);
        }

        // 2.【首選】章節 QA（優先當前章節，不足再補全書）
        const chapterQAWhere = input.chapterId
          ? and(eq(smartBookChapterQA.bookId, bookId), eq(smartBookChapterQA.chapterId, input.chapterId), eq(smartBookChapterQA.isRecommended, 0))
          : and(eq(smartBookChapterQA.bookId, bookId), eq(smartBookChapterQA.isRecommended, 0));
        const chapterQAs = await db
          .select({ question: smartBookChapterQA.question })
          .from(smartBookChapterQA)
          .where(chapterQAWhere)
          .orderBy(sql`RAND()`)
          .limit(8);
        for (const q of chapterQAs) {
          const c = cleanQ(q.question);
          if (c && !excludeSet.has(c)) chapterQs.push(c);
        }
        // 若當前章節不足 4 題，補全書其他章節
        if (input.chapterId && (recommendedQs.length + chapterQs.length) < 4) {
          const fallbackQAs = await db
            .select({ question: smartBookChapterQA.question })
            .from(smartBookChapterQA)
            .where(and(eq(smartBookChapterQA.bookId, bookId), ne(smartBookChapterQA.chapterId, input.chapterId)))
            .orderBy(sql`RAND()`)
            .limit(8);
          for (const q of fallbackQAs) {
            const c = cleanQ(q.question);
            if (c && !excludeSet.has(c)) chapterQs.push(c);
          }
        }

        // 3.【首選】精選考題（優先當前章節）
        const unitQAWhere = input.chapterId
          ? and(eq(smartBookUnitQA.bookId, bookId), eq(smartBookUnitQA.chapterId, input.chapterId), eq(smartBookUnitQA.qaType, 'question'), eq(smartBookUnitQA.isActive, 1))
          : and(eq(smartBookUnitQA.bookId, bookId), eq(smartBookUnitQA.qaType, 'question'), eq(smartBookUnitQA.isActive, 1));
        const unitQAs = await db
          .select({ questionText: smartBookUnitQA.questionText })
          .from(smartBookUnitQA)
          .where(unitQAWhere)
          .orderBy(sql`RAND()`)
          .limit(8);
        for (const q of unitQAs) {
          if (!q.questionText) continue;
          const c = cleanQ(q.questionText);
          if (c && !excludeSet.has(c)) unitQs.push(c);
        }

      }

      // 按優先順序合併：推薦 > 章節QA > 精選考題（知識點）
      const combined = [
        ...shuffle(recommendedQs),
        ...shuffle(chapterQs),
        ...shuffle(unitQs),
      ];
      // 去重（同文字只保留一個）
      const seen = new Set<string>();
      const deduped = combined.filter(q => {
        if (seen.has(q)) return false;
        seen.add(q);
        return true;
      });

      if (deduped.length === 0) {
        // 【先查後台自訂問題】
        if (bookId0) {
          const customQs = await db
            .select({ question: bookCustomSuggestions.question })
            .from(bookCustomSuggestions)
            .where(and(
              eq(bookCustomSuggestions.bookId, bookId0),
              eq(bookCustomSuggestions.isActive, 1),
            ))
            .orderBy(bookCustomSuggestions.sortOrder, bookCustomSuggestions.id)
            .limit(8);
          if (customQs.length >= 4) {
            return customQs.slice(0, 4).map(r => r.question);
          }
        }

        // 【AI 根據書本名稱和章節生成建議問題】
        try {
          // 取書本名稱和章節標題
          let bookTitle = '';
          let chapterTitles: string[] = [];
          let currentChapterTitle = '';
          if (bookId0) {
            const bookRow = await db.select({ title: smartBooks.title }).from(smartBooks).where(eq(smartBooks.id, bookId0)).limit(1);
            bookTitle = bookRow[0]?.title ?? '';
            // 若有當前章節，取當前章節標題
            if (input.chapterId) {
              const curChapter = await db.select({ title: smartBookChapters.title }).from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
              currentChapterTitle = curChapter[0]?.title ?? '';
            }
            // 取前 10 個章節標題作為上下文
            const chapters = await db
              .select({ title: smartBookChapters.title })
              .from(smartBookChapters)
              .where(eq(smartBookChapters.bookId, bookId0))
              .orderBy(smartBookChapters.startPage)
              .limit(10);
            chapterTitles = chapters.map(c => c.title).filter(Boolean);
          }
          const contextHint = currentChapterTitle
            ? `當前章節：${currentChapterTitle}`
            : chapterTitles.length > 0
              ? `書本章節：${chapterTitles.join('、')}`
              : '';
          const aiRes = await invokeLLM({
            messages: [
              { role: 'system', content: `你是一個專業的考試輔導老師。請根據書本名稱和章節資訊，生成 8 個幫助學生理解概念的引導式問題。

問題風格要求：
- 知識點引導型：「什麼是 XX？」「 XX 和 YY 有何差異？」「如何判斷 XX？」
- 應用思考型：「為什麼 XX 會導致 YY？」「 XX 在實務上如何應用？」
- 禁止：計算題、判斷選項題、具體數字題、情境題
- 長度：10-25 字，結尾加「？」

回傳純 JSON 物件。` },
              { role: 'user', content: `書本：${bookTitle}\n${contextHint}\n\n請生成 8 個引導學生思考的知識點問題。` },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'suggestions',
                strict: true,
                schema: {
                  type: 'object',
                  properties: {
                    questions: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['questions'],
                  additionalProperties: false,
                },
              },
            },
          });
          const parsed = JSON.parse(aiRes.choices[0].message.content as string);
          const aiQuestions: string[] = (parsed.questions ?? []).slice(0, 8).filter((q: string) => q && q.length >= 8);
          if (aiQuestions.length >= 4) {
            // 儲存到後台自訂問題表，下次直接用
            if (bookId0) {
              const now = Date.now();
              for (let i = 0; i < aiQuestions.length; i++) {
                await db.execute(
                  sql`INSERT IGNORE INTO book_custom_suggestions (book_id, question, sort_order, is_active, source, created_at, updated_at) VALUES (${bookId0}, ${aiQuestions[i]}, ${i}, 1, 'ai_generated', ${now}, ${now})`
                );
              }
            }
            return aiQuestions.slice(0, 4);
          }
        } catch {
          // AI 生成失敗，使用通用問題
        }
        // 最終 fallback
        return [
          '這本書的重點知識點有哪些？',
          '請整理這本書的核心概念',
          '歷年考試常考哪些主題？',
          '請說明這本書最重要的一個概念',
        ];
      }
      const top4 = deduped.slice(0, 4);
      // 用 AI 精簡超長問題（超過 30 字的）
      const finalQuestions = await shortenLongQuestions(top4);

      // 【存入快取】將本次撈到的所有問題存入快取（最多 100 個，超過後不再新增）
      if (bookId0) {
        try {
          const cacheCountNow = await db
            .select({ cnt: sql<number>`COUNT(*)` })
            .from(bookSuggestionCache)
            .where(eq(bookSuggestionCache.bookId, bookId0));
          const currentTotal = Number(cacheCountNow[0]?.cnt ?? 0);
          if (currentTotal < 100) {
            const remaining = 100 - currentTotal;
            const toInsert = deduped.slice(0, remaining).map(q => ({
              bookId: bookId0,
              question: q,
              createdAt: Date.now(),
            }));
            if (toInsert.length > 0) {
              // INSERT IGNORE 避免重複衝突
              for (const item of toInsert) {
                await db.execute(
                  sql`INSERT IGNORE INTO book_suggestion_cache (book_id, question, created_at) VALUES (${item.bookId}, ${item.question}, ${item.createdAt})`
                );
              }
            }
          }
        } catch {
          // 快取存入失敗不影響正常回傳
        }
      }

      return finalQuestions;
    }),
  // 取得公開書本（含 pdfUrl，給智能書本 Tab 選擇切換用）
  // 若傳入 subjectId 則只回傳該類科的書本
  getAllPublicBooks: protectedProcedure
    .input(z.object({ subjectId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const { smartBooks, tutorSubjectBooks } = await import('../../drizzle/schema');
    const isAdmin = ctx.user.role === 'admin';
    const publicCondition = isAdmin ? undefined : eq(smartBooks.isPublic, 1);
    if (input?.subjectId) {
      // 只取該類科的書本（透過 tutorSubjectBooks JOIN）
      const rows = await db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          coverImageUrl: smartBooks.coverImageUrl,
          pdfUrl: smartBooks.pdfUrl,
          totalPages: smartBooks.totalPages,
          pageOffset: smartBooks.pageOffset,
          examType: smartBooks.examType,
          processingStatus: smartBooks.processingStatus,
          purchaseUrl: smartBooks.purchaseUrl,
          purchaseGiftCredits: smartBooks.purchaseGiftCredits,
          contentType: smartBooks.contentType,
          memberJoinUrl: smartBooks.memberJoinUrl,
          quickButtonConfig: smartBooks.quickButtonConfig,
        })
        .from(tutorSubjectBooks)
        .innerJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(and(
          eq(tutorSubjectBooks.subjectId, input.subjectId),
          publicCondition ?? sql`1=1`,
        ))
        .orderBy(asc(tutorSubjectBooks.sortOrder));
      return rows.filter(b => b.processingStatus === 'ready');
    }
    const books = await db
      .select({
        id: smartBooks.id,
        title: smartBooks.title,
        author: smartBooks.author,
        coverImageUrl: smartBooks.coverImageUrl,
        pdfUrl: smartBooks.pdfUrl,
        totalPages: smartBooks.totalPages,
        pageOffset: smartBooks.pageOffset,
        examType: smartBooks.examType,
        processingStatus: smartBooks.processingStatus,
        purchaseUrl: smartBooks.purchaseUrl,
        purchaseGiftCredits: smartBooks.purchaseGiftCredits,
          contentType: smartBooks.contentType,
          memberJoinUrl: smartBooks.memberJoinUrl,
          quickButtonConfig: smartBooks.quickButtonConfig,
        })
        .from(smartBooks)
        .where(publicCondition)
      .orderBy(asc(smartBooks.createdAt));
    return books.filter(b => b.processingStatus === 'ready');
  }),

  // 擷取書本某頁全文（有快取直接回傳+計數，無快取則用 AI 辨識後存入）
  getPageFullText: protectedProcedure
    .input(z.object({ bookId: z.number(), page: z.number(), force: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");
      const now = Date.now();

      // 1. 先查書本的 useMdText 設定，決定是否使用快取
      const bookMeta = await db
        .select({ useMdText: smartBooks.useMdText })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);
      const useMdTextFlag = (bookMeta[0]?.useMdText ?? 1) === 1;

      // 查快取（force=true 或 useMdText=0 時跳過快取）
      if (!input.force && useMdTextFlag) {
        const cached = await db
          .select()
          .from(pageTextCache)
          .where(and(eq(pageTextCache.bookId, input.bookId), eq(pageTextCache.page, input.page)))
          .limit(1);

        if (cached.length > 0) {
          // 有快取：計數 +1 後直接回傳
          await db
            .update(pageTextCache)
            .set({ fetchCount: cached[0].fetchCount + 1, updatedAt: now })
            .where(eq(pageTextCache.id, cached[0].id));
          return { text: cached[0].text, fromCache: true, fetchCount: cached[0].fetchCount + 1 };
        }
      }

      // 2. 無快取：從 extractedText + pageIndex 擷取
      const book = await db
        .select({ extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex, pdfUrl: smartBooks.pdfUrl, pageOffset: smartBooks.pageOffset, useMdText: smartBooks.useMdText })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);
      if (!book.length) throw new TRPCError({ code: "NOT_FOUND" });

      let pageText = "";

      // 優先策略：
      // - useMdText=1（預設）：先從 extractedText + pageIndex 切割（免費、即時），空才 fallback AI
      // - useMdText=0：直接用 AI 視覺辨識 PDF（適用於 MD 有問題的書本）
      const pageOffset = book[0].pageOffset ?? 0;
      // mdPage = MD 檔案中的頁碼（= PDF顯示頁碼 - pageOffset）
      // 例：PDF 第 31 頁，pageOffset=1，mdPage=30，對應 page_0030.md
      const mdPage = input.page - pageOffset;
      const useMdText = (book[0].useMdText ?? 1) === 1;

      // 嘗試從 MD 全文切割（僅在 useMdText=1 時）
      if (useMdText && book[0].extractedText) {
        const fullText = book[0].extractedText as string;
        const pageIndexArr = book[0].pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
        if (pageIndexArr && pageIndexArr.length > 0) {
          // 用 pageIndex 切割：先嘗試 mdPage（MD 頁碼），再嘗試 input.page（PDF 頁碼）
          const pageEntry = pageIndexArr.find(p => p.page === mdPage)
            ?? pageIndexArr.find(p => p.page === input.page);
          if (pageEntry) {
            pageText = fullText.slice(pageEntry.startChar, pageEntry.endChar).trim();
          }
        }
        if (!pageText) {
          // 沒有 pageIndex 或找不到對應頁：嘗試按 # Page N 標記切割
          // 先嘗試 mdPage（MD 的頁碼），再嘗試 input.page（PDF 頁碼）
          for (const tryPage of [mdPage, input.page]) {
            if (tryPage <= 0) continue;
            const pageMarker = new RegExp(`^#\\s*Page\\s+${tryPage}\\s*$`, 'm');
            const match = pageMarker.exec(fullText);
            if (match) {
              const start = match.index;
              const nextMarker = new RegExp(`^#\\s*Page\\s+\\d+\\s*$`, 'm');
              const rest = fullText.slice(start + match[0].length);
              const nextMatch = nextMarker.exec(rest);
              pageText = (nextMatch ? rest.slice(0, nextMatch.index) : rest).trim();
              break;
            }
          }
        }
      }

      // 若 MD 沒有內容（或 useMdText=0 關閉 MD 模式），fallback 到 AI 視覺辨識 PDF
      if (!pageText && book[0].pdfUrl) {
        let tmpPdfPath: string | null = null;
        try {
          // 下載 PDF 到暫存檔
          const https = await import('https');
          const http = await import('http');
          const fs = await import('fs');
          const os = await import('os');
          const pathMod = await import('path');
          tmpPdfPath = pathMod.join(os.tmpdir(), `page_ocr_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
          await new Promise<void>((resolve, reject) => {
            const protocol = book[0].pdfUrl!.startsWith('https') ? https.default : http.default;
            const file = fs.default.createWriteStream(tmpPdfPath!);
            protocol.get(book[0].pdfUrl!, (res: any) => {
              if (res.statusCode === 301 || res.statusCode === 302) {
                fs.default.unlink(tmpPdfPath!, () => {});
                const redir = book[0].pdfUrl!.startsWith('https') ? https.default : http.default;
                const file2 = fs.default.createWriteStream(tmpPdfPath!);
                redir.get(res.headers.location, (res2: any) => {
                  res2.pipe(file2);
                  file2.on('finish', () => { file2.close(); resolve(); });
                }).on('error', reject);
                return;
              }
              res.pipe(file);
              file.on('finish', () => { file.close(); resolve(); });
            }).on('error', reject);
          });

          // 用 pdf-to-img 把指定頁面轉為圖片
          const { pdf: pdfToImg } = await import('pdf-to-img');
          const pdfDoc = await pdfToImg(tmpPdfPath, { scale: 2 });
          // physicalPage = PDF 實際頁碼（1-based），pdf-to-img 的 getPage 也是 1-based
          const physicalPage = input.page;
          const pageBuffer = await pdfDoc.getPage(physicalPage);
          if (pageBuffer) {
            const base64 = Buffer.from(pageBuffer).toString('base64');
            const aiResp = await invokeLLM({
              messages: [
                { role: 'system', content: '你是一個 OCR 助手，請完整擷取圖片中的所有文字，保留原始格式（包含標題、段落、表格、數字、符號），不要添加任何解說或摘要，只輸出原文。' },
                { role: 'user', content: [
                  { type: 'text', text: `請完整擷取這一頁（印刷頁碼第 ${input.page} 頁）的所有文字內容，保留原始格式。` },
                  { type: 'image_url', image_url: { url: `data:image/png;base64,${base64}`, detail: 'high' } },
                ]},
              ],
            });
            pageText = aiResp?.choices?.[0]?.message?.content ?? '';
          }
        } catch (e) {
          console.error('[getPageFullText] AI 視覺辨識失敗:', e);
          pageText = '';
        } finally {
          if (tmpPdfPath) {
            const fs2 = await import('fs');
            fs2.default.unlink(tmpPdfPath, () => {});
          }
        }
      }

      if (!pageText) pageText = "（此頁無法擷取文字）";

      // 清洗 HTML 標籤：把 <table> 轉成純文字，移除其他 HTML 標籤
      function cleanHtml(text: string): string {
        // 把 <tr> 轉成换行
        let cleaned = text.replace(/<\/tr>/gi, '\n');
        // 把 <td> 和 <th> 轉成空格分隔
        cleaned = cleaned.replace(/<\/(td|th)>/gi, '\t');
        // 把 <br> 轉成换行
        cleaned = cleaned.replace(/<br\s*\/?>/gi, '\n');
        // 移除所有其他 HTML 標籤
        cleaned = cleaned.replace(/<[^>]+>/g, '');
        // 解碼 HTML 實體
        cleaned = cleaned
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&nbsp;/g, ' ')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        // 移除 # Page N 標記（MD 分頁標記，不需要顯示給學生）
        cleaned = cleaned.replace(/^#\s*Page\s*\d+\s*$/gim, '');
        // 清洗 LaTeX 數學公式：移除 $$ ... $$ 區塊中的 LaTeX 指令，保留可讀數字和文字
        // 移除 \begin{...} ... \end{...} 環境
        cleaned = cleaned.replace(/\\begin\{[^}]*\}[\s\S]*?\\end\{[^}]*\}/g, (match) => {
          // 保留數字、中文、基本運算符號和空格
          return match
            .replace(/\\text\{([^}]*)\}/g, '$1')
            .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
            .replace(/\\times/g, '×')
            .replace(/\\div/g, '÷')
            .replace(/\\pm/g, '±')
            .replace(/\\approx/g, '≈')
            .replace(/\\leq/g, '≤')
            .replace(/\\geq/g, '≥')
            .replace(/\\neq/g, '≠')
            .replace(/\\[a-zA-Z]+/g, '')
            .replace(/[{}\\&]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        });
        // 移除 $$ ... $$ 區塊
        cleaned = cleaned.replace(/\$\$[\s\S]*?\$\$/g, (match) => {
          return match
            .replace(/\$\$/g, '')
            .replace(/\\text\{([^}]*)\}/g, '$1')
            .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
            .replace(/\\times/g, '×')
            .replace(/\\div/g, '÷')
            .replace(/\\pm/g, '±')
            .replace(/\\[a-zA-Z]+/g, '')
            .replace(/[{}\\&]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        });
        // 移除行內 $ ... $ 公式（保留內容）
        cleaned = cleaned.replace(/\$([^$\n]+)\$/g, '$1');
        // 清理多餘空白行（超過 2 行空白改成 2 行）
        cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
        // 清理行尾多餘 tab
        cleaned = cleaned.replace(/\t+\n/g, '\n');
        return cleaned.trim();
      }
      pageText = cleanHtml(pageText);

      // 3. 存入快取（force=true 時更新舊快取，否則插入新快取）
      if (input.force) {
        // 先查是否有舊快取
        const existing = await db
          .select()
          .from(pageTextCache)
          .where(and(eq(pageTextCache.bookId, input.bookId), eq(pageTextCache.page, input.page)))
          .limit(1);
        if (existing.length > 0) {
          await db
            .update(pageTextCache)
            .set({ text: pageText, updatedAt: now })
            .where(eq(pageTextCache.id, existing[0].id));
        } else {
          await db.insert(pageTextCache).values({
            bookId: input.bookId,
            page: input.page,
            text: pageText,
            fetchCount: 1,
            createdAt: now,
            updatedAt: now,
          });
        }
      } else {
        await db.insert(pageTextCache).values({
          bookId: input.bookId,
          page: input.page,
          text: pageText,
          fetchCount: 1,
          createdAt: now,
          updatedAt: now,
        });
      }

      return { text: pageText, fromCache: false, fetchCount: 1 };
    }),

  // 取得所有公開書名的助教及其書本（Chat.tsx 首頁顯示）
  getPublicLinkedBooks: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const { smartBooks } = await import('../../drizzle/schema');
    // 取得所有啟用且公開書名的助教
    const subjects = await db
      .select({ id: tutorSubjects.id, name: tutorSubjects.name })
      .from(tutorSubjects)
      .where(and(eq(tutorSubjects.isEnabled, 1), eq(tutorSubjects.showLinkedBooks, 1)))
      .orderBy(asc(tutorSubjects.sortOrder), asc(tutorSubjects.id));
    if (subjects.length === 0) return [];
    // 取得所有關聯書本
    const result = [];
    for (const subject of subjects) {
      const rows = await db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          coverImageUrl: smartBooks.coverImageUrl,
        })
        .from(tutorSubjectBooks)
        .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(and(eq(tutorSubjectBooks.subjectId, subject.id), eq(smartBooks.isPublic, 1)))
        .orderBy(asc(tutorSubjectBooks.sortOrder));
      const books = rows.filter(r => r.id !== null) as Array<{ id: number; title: string; author: string | null; coverImageUrl: string | null }>;
      if (books.length > 0) {
        result.push({ subjectId: subject.id, subjectName: subject.name, books });
      }
    }
    return result;
  }),

  // 取得助教關聯書本（前台首頁顯示，依 showLinkedBooks 開關）
  getSubjectLinkedBooks: publicProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { smartBooks } = await import('../../drizzle/schema');
      // 取得助教設定
      const [subject] = await db
        .select({ showLinkedBooks: tutorSubjects.showLinkedBooks, name: tutorSubjects.name })
        .from(tutorSubjects)
        .where(and(eq(tutorSubjects.id, input.subjectId), eq(tutorSubjects.isEnabled, 1)))
        .limit(1);
      if (!subject || !subject.showLinkedBooks) return { showLinkedBooks: false, books: [] };
      // 取得關聯書本（只顯示公開書本）
      const rows = await db
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          author: smartBooks.author,
          coverImageUrl: smartBooks.coverImageUrl,
        })
        .from(tutorSubjectBooks)
        .leftJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(and(eq(tutorSubjectBooks.subjectId, input.subjectId), eq(smartBooks.isPublic, 1)))
        .orderBy(asc(tutorSubjectBooks.sortOrder));
      return {
        showLinkedBooks: true,
        books: rows.filter(r => r.id !== null) as Array<{ id: number; title: string; author: string | null; coverImageUrl: string | null }>,
      };
    }),

  // 取得按大分類分組的書本列表（前台首頁用）
  getBooksGroupedBySubject: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    // 取得所有分類（按 sortOrder 排序）
    const categories = await db2
      .select()
      .from(smartBookCategories)
      .orderBy(asc(smartBookCategories.sortOrder), asc(smartBookCategories.id));
    // 找出講義頂層分類及其子分類 id
    const handoutRootCats = categories.filter(c => c.isHandoutRoot === 1);
    const handoutRootIds = new Set(handoutRootCats.map(c => c.id));
    const handoutSubCatIds = new Set(categories.filter(c => c.parentId != null && handoutRootIds.has(c.parentId)).map(c => c.id));
    const allHandoutCatIds = new Set([...handoutRootIds, ...handoutSubCatIds]);

    // 取得所有公開書本（含 categoryId）
    const books = await db2
      .select({
        id: smartBooksTable.id,
        title: smartBooksTable.title,
        author: smartBooksTable.author,
        coverImageUrl: smartBooksTable.coverImageUrl,
        examType: smartBooksTable.examType,
        pdfUrl: smartBooksTable.pdfUrl,
        categoryId: smartBooksTable.categoryId,
        sortOrder: smartBooksTable.sortOrder,
        contentType: smartBooksTable.contentType,
      })
      .from(smartBooksTable)
      .where(eq(smartBooksTable.isPublic, 1))
      .orderBy(asc(smartBooksTable.sortOrder), asc(smartBooksTable.id));

    // 分離講義和書本
    const handoutBooks = books.filter(b => b.contentType === 'handout' || (b.categoryId != null && allHandoutCatIds.has(b.categoryId)));
    const regularBooks = books.filter(b => b.contentType !== 'handout' && !(b.categoryId != null && allHandoutCatIds.has(b.categoryId)));

    // 按分類分組（只包含一般書本）
    const categoryMap = new Map<number, typeof regularBooks>();
    for (const book of regularBooks) {
      if (!book.categoryId) continue;
      if (!categoryMap.has(book.categoryId)) categoryMap.set(book.categoryId, []);
      categoryMap.get(book.categoryId)!.push(book);
    }
    // 組合結果（只回傳有書本的頂層分類，排除講義相關分類）
    const result: Array<{
      subjectId: number;
      subjectName: string;
      iconEmoji: string | null;
      sortOrder: number | null;
      books: Array<{ id: number; title: string | null; author: string | null; coverImageUrl: string | null; examType: string | null; pdfUrl: string | null; sortOrder: number; }>;
      isHandoutEntry?: boolean;
      handoutCount?: number;
    }> = [];

    for (const c of categories) {
      // 講義頂層分類：顯示為講義入口卡片
      if (handoutRootIds.has(c.id)) {
        if (handoutBooks.length > 0) {
          result.push({
            subjectId: c.id,
            subjectName: c.name,
            iconEmoji: c.icon,
            sortOrder: c.sortOrder,
            books: [],
            isHandoutEntry: true,
            handoutCount: handoutBooks.length,
            subjectCount: handoutSubCatIds.size,
          });
        }
        continue;
      }
      // 講義子分類：跳過（不在書架顯示）
      if (handoutSubCatIds.has(c.id)) continue;
      // 一般分類
      if (categoryMap.has(c.id) && (categoryMap.get(c.id)?.length ?? 0) > 0) {
        result.push({
          subjectId: c.id,
          subjectName: c.name,
          iconEmoji: c.icon,
          sortOrder: c.sortOrder,
          books: (categoryMap.get(c.id) ?? []).map(b => ({
            id: b.id,
            title: b.title,
            author: b.author,
            coverImageUrl: b.coverImageUrl,
            examType: b.examType,
            pdfUrl: b.pdfUrl,
            sortOrder: b.sortOrder ?? 0,
          })),
        });
      }
    }
    // 未分類的一般書本
    const unclassified = regularBooks.filter(b => !b.categoryId);
    if (unclassified.length > 0) {
      result.push({
        subjectId: -1,
        subjectName: '其他書本',
        iconEmoji: '📚',
        sortOrder: 9999,
        books: unclassified.map(b => ({ ...b, id: b.id, sortOrder: b.sortOrder ?? 0 })),
      });
    }
    return result;
  }),
});

// ==================== 精準搜尋 + 聊天 ====================

/**
 * 從 pageIndex 中找到對應頁碼的文字範圍
 * pageIndex 格式：[{page: 1, startChar: 0, endChar: 500}, ...]
 */
function extractPageContent(
  extractedText: string,
  pageIndex: unknown,
  pageNumbers: number[]
): { content: string; pages: number[] } {
  if (!pageIndex || !Array.isArray(pageIndex) || !extractedText) {
    return { content: "", pages: [] };
  }
  const pages = pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
  const foundPages: number[] = [];
  const contentParts: string[] = [];

  for (const pageNum of pageNumbers) {
    const pageInfo = pages.find((p) => p.page === pageNum);
    if (pageInfo) {
      const text = extractedText.slice(pageInfo.startChar, pageInfo.endChar);
      if (text.trim()) {
        contentParts.push(`[第 ${pageNum} 頁]\n${text}`);
        foundPages.push(pageNum);
      }
    }
  }
  return { content: contentParts.join("\n\n"), pages: foundPages };
}

/**
 * 解析參考頁碼字串，如 "P. 1-10~11" → [10, 11]
 * 支援格式：P.X-Y~Z, P.X-Y, P.X, 第X頁, 第X~Y頁
 */
function parseReferencePages(refPages: string | null | undefined): number[] {
  if (!refPages) return [];
  const pages: number[] = [];
  // 匹配 P. X-Y~Z 格式（如 P. 1-10~11）
  const dashTildeMatch = refPages.match(/P\.\s*\d+-(\d+)~(\d+)/i);
  if (dashTildeMatch) {
    const start = parseInt(dashTildeMatch[1]);
    const end = parseInt(dashTildeMatch[2]);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }
  // 匹配 P. X-Y 格式（如 P. 1-10）
  const dashMatch = refPages.match(/P\.\s*\d+-(\d+)/i);
  if (dashMatch) {
    pages.push(parseInt(dashMatch[1]));
    return pages;
  }
  // 匹配所有數字
  const nums = refPages.match(/\d+/g);
  if (nums) {
    // 取最後1-2個數字（通常是頁碼）
    const lastNums = nums.slice(-2).map(Number);
    return lastNums;
  }
  return pages;
}

const BOOK_ONLY_QA_MAX_CONTEXT_CHARS = 9000;
const LOCAL_BOOK_ONLY_QA_PACKAGE_PATHS = [
  process.env.BOOK_ONLY_QA_PACKAGE_PATH,
  "C:\\Users\\Administrator\\Documents\\iBrain智匯\\ai_tutor_gui\\full_pdf_analysis_outputs\\中級會計學霸_上__p1-943\\smart_book_package\\smart_book_package.json",
].filter(Boolean) as string[];
const LOCAL_BOOK_ONLY_QA_PACKAGE_ROOTS = [
  process.env.BOOK_ONLY_QA_PACKAGE_ROOT,
  "C:\\Users\\Administrator\\Documents\\iBrain智匯\\ai_tutor_gui\\full_pdf_analysis_outputs",
].filter(Boolean) as string[];

type BookQaCandidate = {
  page: number;
  text: string;
  sourceType: "page_markdown" | "extracted_text";
  origin?: "prepared" | "page" | "chapter" | "cache" | "extracted" | "live_ocr";
  boost?: number;
};

type LocalBookPackage = {
  metadata?: {
    title?: string;
    source_pdf?: string;
  };
  pages?: Array<{
    page?: number;
    text?: string;
    markdown?: string;
    md_file?: string;
  }>;
  chapters?: Array<{
    title?: string;
    md_file?: string;
    sections?: Array<{
      title?: string;
      startPage?: number;
      endPage?: number;
      sectionNumber?: number;
      sections?: Array<{
        title?: string;
        startPage?: number;
        endPage?: number;
        sectionNumber?: number;
      }>;
    }>;
  }>;
  preparedLessonPoints?: Array<{
    title?: string;
    chapterTitle?: string;
    sectionTitle?: string | null;
    startPage?: number;
    endPage?: number;
    points?: Array<{
      question?: string;
      explanation?: string;
      hint?: string;
      options?: string[];
    }>;
  }>;
};

type LoadedLocalBookPackage = { packagePath: string; data: LocalBookPackage };

let localBookPackageCache: LoadedLocalBookPackage[] | undefined;

function normalizeBookQaText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeBookQaHtml(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'");
}

function stripBookQaHtml(text: string): string {
  return decodeBookQaHtml(text.replace(/<[^>]+>/g, "").trim());
}

function convertBookQaHtmlTablesToMarkdown(text: string): string {
  return text.replace(/<table[\s\S]*?<\/table>/gi, tableHtml => {
    const rows = Array.from(tableHtml.matchAll(/<tr[\s\S]*?<\/tr>/gi))
      .map(rowMatch => Array.from(rowMatch[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi))
        .map(cellMatch => stripBookQaHtml(cellMatch[1]).replace(/\|/g, "\\|")));

    const nonEmptyRows = rows.filter(row => row.some(cell => cell.trim()));
    if (nonEmptyRows.length === 0) return "";

    const columnCount = Math.max(...nonEmptyRows.map(row => row.length));
    const normalizedRows = nonEmptyRows.map(row => {
      const next = [...row];
      while (next.length < columnCount) next.push("");
      return next;
    });
    const header = normalizedRows[0].map((cell, index) => cell || (index === 0 ? "項目" : `欄位${index + 1}`));
    const body = normalizedRows.slice(1);

    return [
      "",
      `| ${header.join(" | ")} |`,
      `| ${header.map(() => "---").join(" | ")} |`,
      ...body.map(row => `| ${row.join(" | ")} |`),
      "",
    ].join("\n");
  });
}

function formatBookQaContextText(text: string): string {
  return normalizeBookQaText(convertBookQaHtmlTablesToMarkdown(text));
}

function stripGeneratedBookQaPageNotes(text: string): string {
  const markers = [
    /\n\s*(?:[一二三四五六七八九十百千\d]+、)?[^\n]{0,100}\(\s*整理筆記\s*\)[\s\S]*$/,
    /\n\s*#{1,6}\s*[^\n]*整理筆記[^\n]*[\s\S]*$/,
  ];

  let stripped = text;
  for (const marker of markers) {
    const next = stripped.replace(marker, "").trim();
    if (next.length >= 80 && next.length < stripped.length) stripped = next;
  }

  return stripped;
}

function compactBookQaText(text: string): string {
  return normalizeBookQaText(text)
    .toLowerCase()
    .replace(/\s|[\\/_.，。：「」『』（）()、,.:;!?？#\-－]/g, "");
}

function findLocalSmartBookPackageFiles(root: string, depth = 0): string[] {
  if (depth > 5) return [];
  try {
    if (!fs.existsSync(root)) return [];
    const stat = fs.statSync(root);
    if (stat.isFile()) return path.basename(root) === "smart_book_package.json" ? [root] : [];

    const files: string[] = [];
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      const entryPath = path.join(root, entry.name);
      if (entry.isFile() && entry.name === "smart_book_package.json") {
        files.push(entryPath);
      } else if (entry.isDirectory()) {
        files.push(...findLocalSmartBookPackageFiles(entryPath, depth + 1));
      }
    }
    return files;
  } catch {
    return [];
  }
}

function loadLocalBookOnlyQaPackages(): LoadedLocalBookPackage[] {
  if (localBookPackageCache !== undefined) return localBookPackageCache;

  const packagePaths = Array.from(new Set([
    ...LOCAL_BOOK_ONLY_QA_PACKAGE_PATHS,
    ...LOCAL_BOOK_ONLY_QA_PACKAGE_ROOTS.flatMap(root => findLocalSmartBookPackageFiles(root)),
  ]));

  localBookPackageCache = [];
  for (const packagePath of packagePaths) {
    try {
      if (!fs.existsSync(packagePath)) continue;
      const data = JSON.parse(fs.readFileSync(packagePath, "utf8")) as LocalBookPackage;
      localBookPackageCache.push({ packagePath, data });
    } catch {
      // Ignore local package read errors and fall back to database text.
    }
  }

  return localBookPackageCache;
}

function splitLocalPackageMarkdownPages(markdown: string): Array<{ page: number; text: string }> {
  const parts = markdown.split(/^# Page\s+(\d+)\s*$/m);
  const pages: Array<{ page: number; text: string }> = [];

  for (let index = 1; index < parts.length; index += 2) {
    const page = Number(parts[index]);
    const text = normalizeBookQaText(parts[index + 1] || "");
    if (Number.isFinite(page) && text) pages.push({ page, text });
  }

  return pages;
}

function localPackageMatchesBook(bookTitle: string | null | undefined, data: LocalBookPackage): boolean {
  const packageTitle = data.metadata?.title;
  if (!packageTitle || !bookTitle) return false;
  return compactBookQaText(bookTitle).includes(compactBookQaText(packageTitle))
    || compactBookQaText(packageTitle).includes(compactBookQaText(bookTitle));
}

function scoreLocalPackageBookMatch(bookTitle: string | null | undefined, loaded: LoadedLocalBookPackage): number {
  if (!bookTitle) return 0;
  const compactTitle = compactBookQaText(bookTitle);
  const compactPackageTitle = compactBookQaText(loaded.data.metadata?.title || "");
  const compactPackagePath = compactBookQaText(loaded.packagePath);
  let score = 0;

  if (compactPackageTitle === compactTitle) score += 1000;
  if (compactPackageTitle.includes(compactTitle)) score += 500;
  if (compactTitle.includes(compactPackageTitle) && compactPackageTitle.length > 0) score += 250;
  if (compactPackagePath.includes(compactTitle)) score += 120;

  for (let size = Math.min(compactTitle.length, 8); size >= 3; size -= 1) {
    for (let index = 0; index <= compactTitle.length - size; index += 1) {
      const token = compactTitle.slice(index, index + size);
      if (compactPackageTitle.includes(token)) score += size * 4;
      if (compactPackagePath.includes(token)) score += size;
    }
  }

  return score;
}

function loadLocalBookOnlyQaPackage(bookTitle: string | null | undefined): LoadedLocalBookPackage | null {
  const packages = loadLocalBookOnlyQaPackages();
  const ranked = packages
    .map(loaded => ({
      loaded,
      score: scoreLocalPackageBookMatch(bookTitle, loaded),
      pages: loaded.data.pages?.length || 0,
    }))
    .filter(item => item.score > 0 || localPackageMatchesBook(bookTitle, item.loaded.data))
    .sort((a, b) => b.score - a.score || Number(b.pages) - Number(a.pages));

  return ranked[0]?.loaded ?? null;
}

function findLocalPackageStarterQuestions(bookTitle: string | null | undefined, limit = 24): string[] {
  const loaded = loadLocalBookOnlyQaPackage(bookTitle);
  if (!loaded || scoreLocalPackageBookMatch(bookTitle, loaded) < 300) return [];

  const questions: string[] = [];
  const seen = new Set<string>();
  for (const item of loaded.data.preparedLessonPoints ?? []) {
    for (const point of item.points ?? []) {
      const question = normalizeBookQaText(point.question || "");
      const key = compactBookQaText(question);
      if (!question || question.length > 40 || seen.has(key)) continue;
      seen.add(key);
      questions.push(question);
      if (questions.length >= limit) return questions;
    }
  }

  return questions;
}

function trimMatchedLocalSectionText(text: string, sectionTitle: string, question: string): string {
  const compactTitle = compactBookQaText(sectionTitle);
  const compactQuestion = compactBookQaText(question);
  if (!compactQuestion.includes(compactTitle)) return text;

  if (compactTitle.includes("會計基本假設")) {
    return text.split(/^##\s*二、\s*會計基本原則.*$/m)[0]?.trim() || text;
  }

  return text;
}

function collectLocalPackageSections(nodes: Array<{
  title?: string;
  startPage?: number;
  endPage?: number;
  sectionNumber?: number;
  sections?: unknown;
}> | undefined): Array<{ startPage: number; endPage: number; title: string; sectionNumber?: number }> {
  const sections: Array<{ startPage: number; endPage: number; title: string; sectionNumber?: number }> = [];
  for (const node of nodes ?? []) {
    if (node.title && node.startPage) {
      sections.push({
        startPage: node.startPage,
        endPage: node.endPage || node.startPage,
        title: node.title,
        sectionNumber: node.sectionNumber,
      });
    }
    if (Array.isArray(node.sections)) {
      sections.push(...collectLocalPackageSections(node.sections as Array<{
        title?: string;
        startPage?: number;
        endPage?: number;
        sectionNumber?: number;
        sections?: unknown;
      }>));
    }
  }
  return sections;
}

function buildPreparedLessonPointText(item: NonNullable<LocalBookPackage["preparedLessonPoints"]>[number]): string {
  return normalizeBookQaText([
    item.title,
    item.chapterTitle,
    item.sectionTitle || "",
    ...(item.points ?? []).flatMap(point => [
      point.question || "",
      point.explanation || "",
      point.hint ? `提示：${point.hint}` : "",
      point.options?.length ? `選項：${point.options.join("、")}` : "",
    ]),
  ].filter(Boolean).join("\n"));
}

function buildPreparedLessonPointQuestionText(
  item: NonNullable<LocalBookPackage["preparedLessonPoints"]>[number],
  point: NonNullable<NonNullable<LocalBookPackage["preparedLessonPoints"]>[number]["points"]>[number],
): string {
  return normalizeBookQaText([
    item.title,
    item.chapterTitle,
    item.sectionTitle || "",
    point.question || "",
    point.explanation || "",
    point.hint ? `提示：${point.hint}` : "",
    point.options?.length ? `選項：${point.options.join("、")}` : "",
  ].filter(Boolean).join("\n"));
}

function scorePreparedLessonPointMatch(question: string, pointQuestion: string | undefined): number {
  if (!pointQuestion) return 0;

  const compactQuestion = compactBookQaText(question);
  const compactPointQuestion = compactBookQaText(pointQuestion);
  if (!compactQuestion || !compactPointQuestion) return 0;

  if (compactQuestion === compactPointQuestion) return 80000;
  if (compactQuestion.includes(compactPointQuestion) || compactPointQuestion.includes(compactQuestion)) return 50000;

  let overlap = 0;
  for (let size = Math.min(compactQuestion.length, 8); size >= 3; size -= 1) {
    for (let index = 0; index <= compactQuestion.length - size; index += 1) {
      const token = compactQuestion.slice(index, index + size);
      if (compactPointQuestion.includes(token)) overlap += size * 40;
    }
  }

  return overlap;
}

function findLocalPackageBookQaCandidates(bookTitle: string | null | undefined, question: string): BookQaCandidate[] {
  const loaded = loadLocalBookOnlyQaPackage(bookTitle);
  if (!loaded) return [];

  const packageDir = path.dirname(loaded.packagePath);
  const compactQuestion = compactBookQaText(question);
  const matchedSections: Array<{ startPage: number; endPage: number; title: string }> = [];
  const packageSections = collectLocalPackageSections(loaded.data.chapters);

  for (const section of packageSections) {
    const compactTitle = compactBookQaText(section.title);
    const sectionNumber = section.sectionNumber ? compactBookQaText(`第${section.sectionNumber}節`) : "";
    const titleWithoutOrdinal = compactTitle.replace(/^第[一二三四五六七八九十百千\d]+節/, "");
    const isDirectMatch = compactQuestion.includes(compactTitle);
    const isSectionNumberMatch = sectionNumber && compactQuestion.includes(sectionNumber) && titleWithoutOrdinal && compactQuestion.includes(titleWithoutOrdinal);
    if (isDirectMatch || isSectionNumberMatch) {
      matchedSections.push({
        startPage: section.startPage,
        endPage: section.endPage,
        title: section.title,
      });
    }
  }

  const candidates: BookQaCandidate[] = [];
  for (const item of loaded.data.preparedLessonPoints ?? []) {
    const page = Number(item.startPage);
    if (!Number.isFinite(page)) continue;
    const matchedSection = matchedSections.find(section => page >= section.startPage && page <= section.endPage);
    if (matchedSections.length > 0 && !matchedSection) continue;

    for (const point of item.points ?? []) {
      const pointText = buildPreparedLessonPointQuestionText(item, point);
      if (!pointText) continue;
      candidates.push({
        page,
        text: pointText,
        sourceType: "page_markdown",
        origin: "prepared",
        boost: scorePreparedLessonPointMatch(question, point.question)
          + (matchedSection ? 10000 + (page === matchedSection.startPage ? 2000 : 0) : 0),
      });
    }

    const text = buildPreparedLessonPointText(item);
    if (!text) continue;
    candidates.push({
      page,
      text,
      sourceType: "page_markdown",
      origin: "prepared",
      boost: matchedSection ? 10000 + (page === matchedSection.startPage ? 2000 : 0) : 0,
    });
  }

  for (const packagePage of loaded.data.pages ?? []) {
    const page = Number(packagePage.page);
    const matchedSection = matchedSections.find(section => page >= section.startPage && page <= section.endPage);
    if (!Number.isFinite(page)) continue;
    if (matchedSections.length > 0 && !matchedSection) continue;

    const rawText = stripGeneratedBookQaPageNotes(
      normalizeBookQaText([packagePage.markdown, packagePage.text].filter(Boolean).join("\n\n")),
    );
    if (!rawText) continue;

    const text = matchedSection
      ? trimMatchedLocalSectionText(rawText, matchedSection.title, question)
      : rawText;
    candidates.push({
      page,
      text: matchedSection ? `${matchedSection.title}\n\n${text}` : text,
      sourceType: "page_markdown",
      origin: "page",
      boost: matchedSection ? 10000 + (page === matchedSection.startPage ? 2000 : 0) : 0,
    });
  }

  if (candidates.length > 0) return candidates;

  for (const chapter of loaded.data.chapters ?? []) {
    if (!chapter.md_file) continue;
    const mdPath = path.resolve(packageDir, chapter.md_file);
    if (!fs.existsSync(mdPath)) continue;
    const pages = splitLocalPackageMarkdownPages(fs.readFileSync(mdPath, "utf8"));
    for (const page of pages) {
      const matchedSection = matchedSections.find(section => page.page >= section.startPage && page.page <= section.endPage);
      if (matchedSections.length > 0 && !matchedSection) continue;
      const text = matchedSection
        ? trimMatchedLocalSectionText(page.text, matchedSection.title, question)
        : page.text;
      candidates.push({
        page: page.page,
        text: matchedSection ? `${matchedSection.title}\n\n${text}` : text,
        sourceType: "page_markdown",
        origin: "chapter",
        boost: matchedSection ? 10000 + (page.page === matchedSection.startPage ? 2000 : 0) : 0,
      });
    }
  }

  return candidates;
}

function buildBookQaTerms(question: string): string[] {
  const normalized = question.toLowerCase();
  const terms = new Set<string>();

  for (const token of normalized.match(/[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}/g) ?? []) {
    terms.add(token);
    if (/^[\u4e00-\u9fff]+$/.test(token) && token.length > 2) {
      for (let size = 2; size <= Math.min(4, token.length); size++) {
        for (let i = 0; i <= token.length - size; i++) terms.add(token.slice(i, i + size));
      }
    }
  }

  return Array.from(terms).filter(term => term.length >= 2);
}

function buildBookOnlyQaSearchQuestion(question: string, history: Array<{ role: "user" | "assistant"; content: string }>): string {
  const trimmed = question.trim();
  const compactQuestion = compactBookQaText(trimmed);
  const isFollowUp = /^(上面|前面|剛剛|上一|這題|這個|那個)/.test(compactQuestion)
    || /^第\d+題/.test(compactQuestion)
    || /^(舉例|例如|為什麼|怎麼說|再說明|解析|解析一下|可以解析嗎|請解析|幫我解析|差在哪|有哪些|包括哪些|這是什麼|什麼意思|如何|答案|答案是幾|答案是多少|選哪|選什麼|多少|可以嗎|要ABC|為何)$/.test(compactQuestion)
    || /解析|說明原因|為什麼|你算|算法|算錯|算式|答案對/.test(compactQuestion);

  if (!isFollowUp) return trimmed;

  const previous = [...history].reverse();
  const previousUser = previous.find(message => message.role === "user")?.content || "";
  const previousAssistant = previous.find(message => message.role === "assistant")?.content || "";

  return normalizeBookQaText([
    previousUser,
    previousAssistant.slice(0, 1200),
    trimmed,
  ].filter(Boolean).join("\n"));
}

function parseBookQaChineseNumber(value: string): number | null {
  const normalized = value.replace(/[兩〇]/g, match => (match === "兩" ? "二" : "零")).trim();
  if (!normalized) return null;

  const digits: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };

  if (/^[零一二三四五六七八九]+$/.test(normalized)) {
    const digitText = normalized.split("").map(char => digits[char] ?? "").join("");
    const parsed = Number(digitText);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  let total = 0;
  let section = 0;
  for (const char of normalized) {
    if (char in digits) {
      section = digits[char] ?? 0;
      continue;
    }

    if (char === "千" || char === "百" || char === "十") {
      const unit = char === "千" ? 1000 : char === "百" ? 100 : 10;
      total += (section || 1) * unit;
      section = 0;
      continue;
    }

    return null;
  }

  const parsed = total + section;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function extractExplicitBookQaPages(question: string): number[] {
  const pages = new Set<number>();
  const patterns = [
    /\u7b2c\s*(\d{1,4})\s*\u9801/g,
    /p\.?\s*(\d{1,4})/gi,
    /page\s*(\d{1,4})/gi,
  ];

  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(question)) !== null) {
      const page = Number(match[1]);
      if (Number.isFinite(page) && page > 0) pages.add(page);
    }
  }

  const barePagePattern = /(^|[^\d])(\d{1,4})\s*\u9801/g;
  let bareMatch: RegExpExecArray | null;
  while ((bareMatch = barePagePattern.exec(question)) !== null) {
    const page = Number(bareMatch[2]);
    if (Number.isFinite(page) && page > 0) pages.add(page);
  }

  const chinesePagePattern = /\u7b2c\s*([零〇一二兩三四五六七八九十百千]{1,8})\s*\u9801/g;
  let chineseMatch: RegExpExecArray | null;
  while ((chineseMatch = chinesePagePattern.exec(question)) !== null) {
    const page = parseBookQaChineseNumber(chineseMatch[1]);
    if (page && page > 0 && page <= 9999) pages.add(page);
  }

  const bareChinesePagePattern = /(^|[^零〇一二兩三四五六七八九十百千])([零〇一二兩三四五六七八九十百千]{1,8})\s*\u9801/g;
  let bareChineseMatch: RegExpExecArray | null;
  while ((bareChineseMatch = bareChinesePagePattern.exec(question)) !== null) {
    const page = parseBookQaChineseNumber(bareChineseMatch[2]);
    if (page && page > 0 && page <= 9999) pages.add(page);
  }

  return Array.from(pages);
}

function isDirectBookQaPageContentRequest(question: string): boolean {
  const normalized = normalizeBookQaText(question);
  return extractExplicitBookQaPages(question).length > 0
    && /(?:\u539f\u6587|\u9010\u5b57|\u6587\u5b57\u5c64|\u5b8c\u6574\u6587\u5b57|ocr|OCR)/.test(normalized);
}

function isExplicitBookQaPageReadRequest(question: string): boolean {
  if (extractExplicitBookQaPages(question).length === 0) return false;
  const normalized = normalizeBookQaText(question);
  return /(?:\u5167\u5bb9|\u91cd\u9ede|\u6574\u7406|\u6458\u8981|\u8aaa\u660e|\u7e3d\u7d50|\u7cbe\u83ef|\u539f\u6587|\u9010\u5b57|\u6587\u5b57\u5c64|\u5b8c\u6574\u6587\u5b57|ocr|OCR)/.test(normalized);
}

function isImplicitBookQaPageRequest(question: string): boolean {
  const normalized = normalizeBookQaText(question);
  return /這頁|本頁|這一頁|目前頁|當前頁|目前這頁|剛剛那頁/.test(normalized)
    || /整理[\s\S]{0,8}頁/.test(normalized)
    || /整理[\s\S]{0,8}頁[\s\S]{0,8}重點/.test(normalized)
    || /頁[\s\S]{0,8}重點/.test(normalized);
}

function isBookQaPageSummaryRequest(question: string): boolean {
  const normalized = normalizeBookQaText(question);
  return !isDirectBookQaPageContentRequest(question)
    && /內容|重點|整理|摘要|說明|總結|精華/.test(normalized)
    && (extractExplicitBookQaPages(question).length > 0 || isImplicitBookQaPageRequest(question));
}

function isBookQaExplanationFollowUp(question: string): boolean {
  const compact = compactBookQaText(question);
  return /解析|說明原因|為什麼|為何|怎麼算|算法|算式|可以解析嗎|請解析|幫我解析/.test(compact);
}

function isBroadBookQaCandidateRequest(question: string): boolean {
  if (extractExplicitBookQaPages(question).length > 0) return false;
  if (isImplicitBookQaPageRequest(question)) return false;

  const normalized = normalizeBookQaText(question);
  const compact = compactBookQaText(question);
  if (compact.length === 0 || compact.length > 18) return false;

  return /什麼是|甚麼是|何謂|是什麼|要件|構成要件|架構|重點|整理|分類|類型|有哪些|包括哪些|差異|比較|原則|公式|觀念|解題/.test(normalized);
}

function extractBookQaDefinitionTerm(question: string): string | null {
  const normalized = normalizeBookQaText(question);
  const patterns = [
    /(?:什麼是|甚麼是|何謂|何為)\s*([^？?\s，,。；;]+)/,
    /([^？?\s，,。；;]{2,12})\s*(?:是什麼|是甚麼)/,
  ];

  for (const pattern of patterns) {
    const match = normalized.match(pattern);
    const term = match?.[1]?.trim();
    if (term) return term;
  }

  return null;
}

function buildBookQaTitleDefinitionIntro(question: string, bookTitle: string | null | undefined): string | null {
  const term = extractBookQaDefinitionTerm(question);
  if (!term) return null;

  const compactTerm = compactBookQaText(term);
  const title = bookTitle || "";
  if (!compactTerm || !compactBookQaText(title).includes(compactTerm)) return null;

  if (title.includes("刑法") && compactTerm.includes("分則")) {
    return `你問的是書名中的「${term}」。就《${title}》的範圍來看，可以先理解成：刑法分則是相對於總則而言，重點放在各個具體犯罪類型、構成要件、個別爭點與解題架構。下面列出書內可能相關的候選資料：`;
  }

  if (title.includes("刑法") && compactTerm.includes("總則")) {
    return `你問的是書名中的「${term}」。就《${title}》的範圍來看，可以先理解成：刑法總則偏向共同規則與基本概念，像犯罪成立、責任、未遂、共犯等通用判斷架構。下面列出書內可能相關的候選資料：`;
  }

  return `你問的是書名中的「${term}」。就《${title}》的範圍來看，這是本書的核心討論方向之一；下面列出書內可能相關的候選資料：`;
}

function formatDirectBookQaPageContent(text: string, page: number): string {
  return formatBookQaContextText(text)
    .replace(new RegExp(`^#\\s*Page\\s+${page}\\s*`, "i"), "")
    .trim();
}

function buildBookQaCandidateSnippet(text: string, terms: string[]): string {
  const formatted = formatBookQaContextText(text)
    .replace(/^#\s*Page\s+\d+\s*/i, "")
    .replace(/[#>*_`|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!formatted) return "候選頁面內容";

  const lowered = formatted.toLowerCase();
  const firstTermIndex = terms
    .map(term => lowered.indexOf(term.toLowerCase()))
    .filter(index => index >= 0)
    .sort((a, b) => a - b)[0];
  const start = typeof firstTermIndex === "number" && Number.isFinite(firstTermIndex)
    ? Math.max(0, firstTermIndex - 40)
    : 0;
  const snippet = formatted.slice(start, start + 140).trim();

  return snippet.length < formatted.length ? `${snippet}...` : snippet;
}

function buildBroadBookQaCandidateAnswer(candidates: Array<BookQaCandidate & { score: number }>, terms: string[], intro?: string | null): string {
  const rows = candidates.map((chunk, index) => {
    const snippet = buildBookQaCandidateSnippet(chunk.text, terms);
    return `${index + 1}. 第 ${chunk.page} 頁：${snippet}`;
  });

  return [
    intro || "這個問題範圍比較廣，我先列幾個書內可能相關的候選資料：",
    "",
    ...rows,
    "",
    "你可以再指定其中一項，例如「第 18 頁的解題架構」或「恐嚇公眾罪的要件」。",
  ].join("\n");
}

function findLocalBookPdfPath(bookTitle: string | null | undefined): string | null {
  const titleKey = compactBookQaText(bookTitle || "");
  const loaded = loadLocalBookOnlyQaPackage(bookTitle);
  const directCandidates = [
    loaded?.data.metadata?.source_pdf,
    process.env.BOOK_ONLY_QA_PDF_PATH,
  ].filter(Boolean) as string[];

  for (const candidate of directCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const roots = [
    process.env.BOOK_ONLY_QA_PDF_ROOT,
    "C:\\Users\\Administrator\\Documents\\iBrain智匯",
  ].filter(Boolean) as string[];

  let best: { path: string; score: number } | null = null;
  for (const root of roots) {
    try {
      if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".pdf")) continue;
        const fileKey = compactBookQaText(entry.name);
        let score = 0;
        if (titleKey && fileKey.includes(titleKey)) score += 1000;
        if (titleKey.includes("中級會計學霸上") && fileKey.includes("中級會計學霸上")) score += 800;
        if (titleKey.includes("中級會計學霸下") && fileKey.includes("中級會計學霸下")) score += 800;
        if (titleKey.includes("學霸") && fileKey.includes("學霸")) score += 200;
        if (titleKey.includes("中級會計") && fileKey.includes("中級會計")) score += 120;
        if (score > (best?.score || 0)) best = { path: path.join(root, entry.name), score };
      }
    } catch {
      // Best-effort local PDF discovery only.
    }
  }

  return best?.path ?? null;
}

function withBookQaTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then(value => resolve(value))
      .catch(error => reject(error))
      .finally(() => clearTimeout(timer));
  });
}

async function callDotsOcrService(base64Image: string): Promise<string> {
  const ocrUrl = (process.env.DOTS_OCR_URL || process.env.OCR_URL || "http://localhost:8000").replace(/\/+$/, "");
  const prompt = [
    "Please perform precise OCR on this textbook page.",
    "Keep all visible text, question numbers, answer choices, tables, formulas, punctuation, and line breaks.",
    "Return Markdown/plain text only. Do not summarize or explain.",
  ].join("\n");

  const response = await fetch(`${ocrUrl}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.DOTS_OCR_MODEL || "rednote-hilab/dots.ocr",
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:image/png;base64,${base64Image}` } },
            { type: "text", text: prompt },
          ],
        },
      ],
      max_tokens: Number(process.env.DOTS_OCR_MAX_TOKENS || 1600),
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`dots.ocr HTTP ${response.status}${body ? `: ${body.slice(0, 300)}` : ""}`);
  }

  const result = await response.json() as {
    choices?: Array<{ message?: { content?: string | Array<unknown> } }>;
  };
  const content = result.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : JSON.stringify(content ?? "");
  return sanitizeLLMText(text).trim();
}

async function extractPdfPageTextLayer(pdfPath: string, page: number): Promise<string> {
  try {
    if (!fs.existsSync(pdfPath)) return "";

    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const pdfBuffer = await fs.promises.readFile(pdfPath);
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    const pdfDocument = await loadingTask.promise;
    if (page < 1 || page > pdfDocument.numPages) return "";

    const pdfPage = await pdfDocument.getPage(page);
    const textContent = await pdfPage.getTextContent();
    const text = (textContent.items || [])
      .map((item: any) => {
        const value = typeof item.str === "string" ? item.str : "";
        return item.hasEOL ? `${value}\n` : value;
      })
      .join(" ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text ? `# Page ${page}\n\n${text}` : "";
  } catch (error) {
    console.warn("[BookOnlyQA] PDF text layer extraction failed:", error);
    return "";
  }
}

async function ocrPdfPageToMarkdown(pdfUrl: string, page: number): Promise<string> {
  let tmpPdfPath: string | null = null;

  try {
    const https = await import("https");
    const http = await import("http");
    const os = await import("os");
    const pathMod = await import("path");

    tmpPdfPath = pathMod.join(os.tmpdir(), `book_qa_page_ocr_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);

    await new Promise<void>((resolve, reject) => {
      const download = (url: string, redirectCount = 0) => {
        if (redirectCount > 4) {
          reject(new Error("PDF 下載重新導向次數過多"));
          return;
        }

        const protocol = url.startsWith("https") ? https.default : http.default;
        const file = fs.createWriteStream(tmpPdfPath!);
        const request = protocol.get(url, response => {
          if ([301, 302, 303, 307, 308].includes(response.statusCode || 0) && response.headers.location) {
            file.close();
            fs.unlink(tmpPdfPath!, () => {});
            const redirectedUrl = new URL(response.headers.location, url).toString();
            download(redirectedUrl, redirectCount + 1);
            return;
          }

          if ((response.statusCode || 0) >= 400) {
            file.close();
            fs.unlink(tmpPdfPath!, () => {});
            reject(new Error(`PDF 下載失敗：HTTP ${response.statusCode}`));
            return;
          }

          response.pipe(file);
          file.on("finish", () => {
            file.close();
            resolve();
          });
        });

        request.on("error", error => {
          file.close();
          fs.unlink(tmpPdfPath!, () => {});
          reject(error);
        });
        request.setTimeout(20000, () => {
          request.destroy(new Error("PDF 下載超過 20 秒"));
        });
      };

      download(pdfUrl);
    });

    const textLayer = await extractPdfPageTextLayer(tmpPdfPath, page);
    if (textLayer.length >= 80) return textLayer;

    const { pdf: pdfToImg } = await import("pdf-to-img");
    const pdfDoc = await pdfToImg(tmpPdfPath, { scale: 2 });
    const pageBuffer = await pdfDoc.getPage(page);
    if (!pageBuffer) return "";

    const base64 = Buffer.from(pageBuffer).toString("base64");
    try {
      const dotsOcrText = await callDotsOcrService(base64);
      if (dotsOcrText) return dotsOcrText;
    } catch (error) {
      if (process.env.BOOK_QA_DISABLE_VISION_OCR_FALLBACK === "1") throw error;
    }

    const ocrResponse = await invokeLLM({
      maxTokens: 2500,
      messages: [
        {
          role: "system",
          content: "你是精準 OCR 文字辨識助手。請完整辨識圖片中的所有文字，保持原始段落、題號、選項、表格、數字和符號。只輸出辨識出的 Markdown 原文，不要摘要、不要解說。",
        },
        {
          role: "user",
          content: [
            { type: "text", text: `請 OCR 辨識這張 PDF 第 ${page} 頁圖片，完整保留原文。` },
            { type: "image_url", image_url: { url: `data:image/png;base64,${base64}`, detail: "high" } },
          ],
        },
      ],
    });

    return sanitizeLLMText(String(ocrResponse.choices?.[0]?.message?.content ?? "")).trim();
  } finally {
    if (tmpPdfPath) fs.unlink(tmpPdfPath, () => {});
  }
}

async function ocrLocalPdfPageToMarkdown(pdfPath: string, page: number): Promise<string> {
  const textLayer = await extractPdfPageTextLayer(pdfPath, page);
  if (textLayer.length >= 80) return textLayer;

  const { pdf: pdfToImg } = await import("pdf-to-img");
  const pdfDoc = await pdfToImg(pdfPath, { scale: 2 });
  const pageBuffer = await pdfDoc.getPage(page);
  if (!pageBuffer) return "";

  const base64 = Buffer.from(pageBuffer).toString("base64");
  try {
    const dotsOcrText = await callDotsOcrService(base64);
    if (dotsOcrText) return dotsOcrText;
  } catch (error) {
    if (process.env.BOOK_QA_DISABLE_VISION_OCR_FALLBACK === "1") throw error;
  }

  const ocrResponse = await invokeLLM({
    maxTokens: 2500,
    messages: [
      {
        role: "system",
        content: "You are a precise OCR assistant. Extract all visible text from the page image. Keep original paragraphs, question numbers, choices, tables, numbers, and symbols. Return only OCR Markdown/plain text; do not summarize.",
      },
      {
        role: "user",
        content: [
          { type: "text", text: `OCR this PDF page ${page}. Keep the original text.` },
          { type: "image_url", image_url: { url: `data:image/png;base64,${base64}`, detail: "high" } },
        ],
      },
    ],
  });

  return sanitizeLLMText(String(ocrResponse.choices?.[0]?.message?.content ?? "")).trim();
}

function formatBookQaOcrError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();

  if (lower.includes("multimodal") || lower.includes("image") || lower.includes("vision")) {
    return "目前本機 AI 模型不支援圖片 OCR；正式環境需改用支援 Vision/OCR 的模型或 OCR 服務。";
  }

  if (lower.includes("timed out") || message.includes("超過")) {
    return "即時 OCR 等待超過 90 秒，已停止等待。";
  }

  if (message.includes("PDF 下載")) {
    return message;
  }

  return "即時 OCR 目前無法完成，請確認 OCR 或 Vision AI 設定。";
}

function scoreBookQaChunk(text: string, terms: string[], question = ""): number {
  const haystack = text.toLowerCase();
  let score = terms.reduce((currentScore, term) => {
    let count = 0;
    let index = haystack.indexOf(term);
    while (index !== -1 && count < 8) {
      count += 1;
      index = haystack.indexOf(term, index + term.length);
    }
    return currentScore + count * Math.min(term.length, 8);
  }, 0);

  const compact = compactBookQaText(text);
  const compactQuestion = compactBookQaText(question);
  const citationTerms = Array.from(new Set((question.match(/[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}/gi) ?? [])
    .map(term => compactBookQaText(term))
    .filter(term => term.length >= 2)));

  if (compactQuestion.length >= 4 && compact.includes(compactQuestion)) {
    score += compactQuestion.length >= 12 ? 50000 : 80000;
  }

  if (citationTerms.length >= 2) {
    const matchedTerms = citationTerms.filter(term => compact.includes(term));
    score += matchedTerms.reduce((total, term) => total + Math.min(term.length, 8) * 12000, 0);

    if (matchedTerms.length >= 2) {
      score += matchedTerms.length * 25000;
      const firstPositions = matchedTerms
        .map(term => compact.indexOf(term))
        .filter(position => position >= 0)
        .sort((a, b) => a - b);
      const span = firstPositions[firstPositions.length - 1] - firstPositions[0];
      if (span >= 0 && span <= 120) score += 90000;
    }
  }

  if (compactQuestion.includes("上") && compact.includes("上")) score += 8000;
  if (compactQuestion.includes("下") && compact.includes("下")) score += 8000;

  if (compactQuestion.length >= 12) {
    if (compact.includes(compactQuestion)) {
      score += 50000;
    } else {
      const shingleSize = Math.min(16, Math.max(8, Math.floor(compactQuestion.length / 8)));
      const step = Math.max(4, Math.floor(shingleSize / 2));
      let total = 0;
      let hits = 0;

      for (let i = 0; i <= compactQuestion.length - shingleSize; i += step) {
        const shingle = compactQuestion.slice(i, i + shingleSize);
        if (!shingle) continue;
        total += 1;
        if (compact.includes(shingle)) hits += 1;
      }

      if (total > 0 && hits > 0) {
        const ratio = hits / total;
        score += Math.round(40000 * ratio) + hits * 250;
      }
    }
  }

  if (terms.includes("會計") && terms.includes("定義")) {
    if (compact.includes("會計定義")) score += 600;
    if (compact.includes("會計之意義")) score += 500;
    if (compact.includes("會計對經濟資料")) score += 500;
    if (haystack.includes("會計：") || haystack.includes("會計:")) score += 300;
  }

  return score;
}

function tidyBookOnlyQaAnswer(answer: string): string {
  return answer
    .replace(/\r\n/g, "\n")
    .replace(/(^|\n)(\d+)\.\s*\n{2,}(?=\S)/g, "$1$2. ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitBookQaText(text: string, totalPages: number | null | undefined) {
  const normalized = normalizeBookQaText(text);
  const paragraphs = normalized.split(/\n{2,}/).filter(Boolean);
  const chunks: Array<{ page: number; text: string; sourceType: "extracted_text"; origin: "extracted" }> = [];
  let buffer = "";
  let cursor = 0;
  const pageCount = Math.max(1, Number(totalPages || 1));

  const pushChunk = () => {
    const content = buffer.trim();
    if (!content) return;
    const progress = normalized.length > 0 ? Math.min(0.999, cursor / normalized.length) : 0;
    chunks.push({
      page: Math.max(1, Math.min(pageCount, Math.round(progress * pageCount) || 1)),
      text: content,
      sourceType: "extracted_text",
      origin: "extracted",
    });
    buffer = "";
  };

  for (const paragraph of paragraphs.length ? paragraphs : [normalized]) {
    if ((buffer + "\n\n" + paragraph).length > 1800) pushChunk();
    buffer = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    cursor += paragraph.length + 2;
  }
  pushChunk();

  return chunks;
}

export const tutorChatRouter = router({
  listBookOnlyQaBooks: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    const mdCounts = new Map<number, number>();
    try {
      const { pageAiResponseCache } = await import("../../drizzle/schema");
      const rows = await db
        .select({
          bookId: pageAiResponseCache.bookId,
          pages: count(),
        })
        .from(pageAiResponseCache)
        .where(eq(pageAiResponseCache.questionType, "page_markdown"))
        .groupBy(pageAiResponseCache.bookId);
      for (const row of rows) mdCounts.set(row.bookId, Number(row.pages || 0));
    } catch {
      // Local staging databases may not have the markdown cache table yet.
    }

    const textLen = sql<number>`char_length(${smartBooksTable.extractedText})`;
    const books = await db
      .select({
        id: smartBooksTable.id,
        title: smartBooksTable.title,
        author: smartBooksTable.author,
        totalPages: smartBooksTable.totalPages,
        contentType: smartBooksTable.contentType,
        textLength: textLen,
      })
      .from(smartBooksTable)
      .orderBy(desc(textLen), asc(smartBooksTable.title))
      .limit(200);

    return books.map(book => ({
      ...book,
      mdPages: mdCounts.get(book.id) || 0,
      textLength: Number(book.textLength || 0),
      starterQuestions: findLocalPackageStarterQuestions(book.title),
    }));
  }),

  askBookOnlyQa: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      question: z.string().min(2).max(1000),
      limit: z.number().min(2).max(8).default(5),
      history: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(3000),
      })).max(8).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      const [book] = await db
        .select({
          id: smartBooksTable.id,
          title: smartBooksTable.title,
          author: smartBooksTable.author,
          totalPages: smartBooksTable.totalPages,
          extractedText: smartBooksTable.extractedText,
          pdfUrl: smartBooksTable.pdfUrl,
        })
        .from(smartBooksTable)
        .where(eq(smartBooksTable.id, input.bookId))
        .limit(1);

      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到書本" });

      const isImplicitPageRequest = isImplicitBookQaPageRequest(input.question);
      const isExplanationFollowUp = isBookQaExplanationFollowUp(input.question);
      const rawRecentHistory = (input.history ?? []).slice(-6);
      const shouldAnswerAsFreshQuestion = !isImplicitPageRequest && (
        extractBookQaDefinitionTerm(input.question) !== null
        || isBroadBookQaCandidateRequest(input.question)
      );
      const recentHistory = shouldAnswerAsFreshQuestion ? [] : rawRecentHistory;
      const searchQuestion = shouldAnswerAsFreshQuestion
        ? input.question.trim()
        : buildBookOnlyQaSearchQuestion(input.question, recentHistory);
      const inputExplicitPages = extractExplicitBookQaPages(input.question);
      const historyExplicitPages = inputExplicitPages.length === 0 ? extractExplicitBookQaPages(searchQuestion) : [];
      const isContextPageFollowUp = inputExplicitPages.length === 0
        && historyExplicitPages.length > 0
        && (isImplicitPageRequest || isExplanationFollowUp || /上面|前面|剛剛|上一|這題|第\s*\d+\s*題|答案|選哪|多少/.test(normalizeBookQaText(input.question)));
      const explicitPages = inputExplicitPages.length > 0
        ? inputExplicitPages
        : (isContextPageFollowUp ? historyExplicitPages.slice(-2) : []);
      const isPageSummaryRequest = isBookQaPageSummaryRequest(input.question);
      if (isImplicitPageRequest && inputExplicitPages.length === 0 && historyExplicitPages.length === 0) {
        return {
          answer: "我目前無法判斷你說的「這頁」是哪一頁。請告訴我頁碼，例如：「第 100 頁重點」或「整理第 100 頁」。",
          sources: [],
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }
      const terms = buildBookQaTerms(searchQuestion);
      const candidates: BookQaCandidate[] = [];
      candidates.push(...findLocalPackageBookQaCandidates(book.title, searchQuestion));

      if (candidates.length === 0) {
        try {
          const { pageAiResponseCache } = await import("../../drizzle/schema");
          const mdRows = await db
            .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
            .from(pageAiResponseCache)
            .where(and(
              eq(pageAiResponseCache.bookId, input.bookId),
              eq(pageAiResponseCache.questionType, "page_markdown"),
            ))
            .orderBy(asc(pageAiResponseCache.page));

          for (const row of mdRows) {
            const text = normalizeBookQaText(row.response || "");
            if (text) candidates.push({ page: row.page, text, sourceType: "page_markdown", origin: "cache" });
          }
        } catch {
          // Local staging databases may not have the markdown cache table yet.
        }
      }

      if (candidates.length === 0 && book.extractedText) {
        candidates.push(...splitBookQaText(book.extractedText, book.totalPages));
      }

      if (isContextPageFollowUp && explicitPages.length > 0) {
        const localPdfPath = findLocalBookPdfPath(book.title);
        if (localPdfPath) {
          const existingPages = new Set(candidates.map(candidate => candidate.page));
          for (const page of explicitPages) {
            if (existingPages.has(page)) continue;
            const textLayer = normalizeBookQaText(await extractPdfPageTextLayer(localPdfPath, page));
            if (textLayer) {
              candidates.push({
                page,
                text: textLayer,
                sourceType: "page_markdown",
                origin: "live_ocr",
                boost: 10000,
              });
              existingPages.add(page);
            }
          }
        }
      }

      let candidatePool = explicitPages.length > 0
        ? candidates.filter(candidate => explicitPages.includes(candidate.page))
        : candidates;

      if (candidatePool.length === 0 && explicitPages.length > 0 && (isExplicitBookQaPageReadRequest(input.question) || isImplicitPageRequest)) {
        const liveOcrChunks: Array<BookQaCandidate & { score: number }> = [];
        let liveOcrError = "";
        const resolvedPdfUrl = book.pdfUrl
          ? (book.pdfUrl.startsWith("http") ? book.pdfUrl : `http://localhost:3000${book.pdfUrl.startsWith("/") ? "" : "/"}${book.pdfUrl}`)
          : "";
        const localPdfPath = findLocalBookPdfPath(book.title);

        for (const page of explicitPages) {
          let cachedRows: Array<{ id: number; text: string | null }> = [];
          let canWritePageTextCache = true;

          try {
            cachedRows = await db
              .select({ id: pageTextCache.id, text: pageTextCache.text })
              .from(pageTextCache)
              .where(and(eq(pageTextCache.bookId, input.bookId), eq(pageTextCache.page, page)))
              .limit(1);
          } catch {
            // Some local staging databases do not have this cache table yet.
            canWritePageTextCache = false;
          }

          const cachedText = normalizeBookQaText(cachedRows[0]?.text || "");
          if (cachedText) {
            liveOcrChunks.push({ page, text: cachedText, sourceType: "page_markdown", origin: "live_ocr", score: 1 });
            continue;
          }

          if (!resolvedPdfUrl && !localPdfPath) continue;

          try {
            const ocrText = normalizeBookQaText(await withBookQaTimeout(
              localPdfPath
                ? ocrLocalPdfPageToMarkdown(localPdfPath, page)
                : ocrPdfPageToMarkdown(resolvedPdfUrl, page),
              90000,
              "Live OCR timed out after 90 seconds",
            ));
            if (!ocrText) continue;

            liveOcrChunks.push({ page, text: ocrText, sourceType: "page_markdown", origin: "live_ocr", score: 1 });

            if (canWritePageTextCache) {
              try {
                const now = Date.now();
                if (cachedRows.length > 0) {
                  await db
                    .update(pageTextCache)
                    .set({ text: ocrText, updatedAt: now })
                    .where(eq(pageTextCache.id, cachedRows[0].id));
                } else {
                  await db.insert(pageTextCache).values({
                    bookId: input.bookId,
                    page,
                    text: ocrText,
                    fetchCount: 1,
                    createdAt: now,
                    updatedAt: now,
                  });
                }
              } catch {
                // OCR still succeeded; caching is best-effort only.
              }
            }
          } catch (error) {
            liveOcrError = formatBookQaOcrError(error);
          }
        }

        if (liveOcrChunks.length > 0 && isDirectBookQaPageContentRequest(input.question) && !isPageSummaryRequest) {
          const answer = liveOcrChunks
            .map(chunk => formatDirectBookQaPageContent(chunk.text, chunk.page))
            .filter(Boolean)
            .join("\n\n---\n\n")
            .slice(0, 6000);

          return {
            answer,
            sources: liveOcrChunks.map((chunk, index) => ({
              index: index + 1,
              relevance: index === 0 ? "primary" as const : "related" as const,
              page: chunk.page,
              score: 1,
              sourceType: chunk.sourceType,
              snippet: "",
            })),
            book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
          };
        }

        if (liveOcrChunks.length > 0) {
          candidates.push(...liveOcrChunks.map(chunk => ({
            page: chunk.page,
            text: chunk.text,
            sourceType: chunk.sourceType,
            origin: chunk.origin,
            boost: 100000,
          } satisfies BookQaCandidate)));
          candidatePool = candidates.filter(candidate => explicitPages.includes(candidate.page));
        }

        if (liveOcrChunks.length === 0) {
          const availablePages = Array.from(new Set(candidates.map(candidate => candidate.page)))
            .filter(page => Number.isFinite(page))
            .sort((a, b) => a - b);
          const nearbyPages = availablePages
            .filter(page => explicitPages.some(explicitPage => Math.abs(page - explicitPage) <= 3))
            .slice(0, 8);
          const nearbyText = nearbyPages.length > 0
            ? `目前附近有文字的頁碼：第 ${nearbyPages.join("、")} 頁。`
            : "目前附近沒有可用頁面文字。";

          return {
            answer: `目前資料包裡沒有第 ${explicitPages.join("、")} 頁的 OCR/MD 文字，我也嘗試改從 PDF 第 ${explicitPages.join("、")} 頁即時 OCR，但目前沒有成功。${nearbyText}\n\n${liveOcrError ? `OCR 失敗原因：${liveOcrError}\n\n` : ""}建議確認本機/正式環境的 OCR 或 Vision AI 是否可用；若不想即時 OCR，也可以重新拆解或補匯入包含第 ${explicitPages.join("、")} 頁的 smart_book_package.json。`,
            sources: [],
            book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
          };
        }
      }

      if (candidates.length === 0) {
        return {
          answer: "這本書目前沒有可搜尋的文字內容。請先匯入 MD 或建立頁面文字快取後再測試。",
          sources: [],
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }

      if (candidatePool.length === 0 && explicitPages.length > 0) {
        return {
          answer: `我在這本書目前可搜尋內容中找不到第 ${explicitPages.join("、")} 頁的文字，因此不能根據書本內容回答這題。`,
          sources: [],
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }

      const scored = candidatePool
        .map(chunk => ({
          ...chunk,
          score: scoreBookQaChunk(chunk.text, terms, searchQuestion)
            + (chunk.boost || 0)
            + (explicitPages.includes(chunk.page) ? 100000 : 0)
            + (explicitPages.includes(chunk.page) && chunk.origin === "page" ? 70000 : 0)
            - (explicitPages.includes(chunk.page) && chunk.origin === "prepared" ? 25000 : 0),
        }))
        .filter(chunk => chunk.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, input.limit);

      const titleDefinitionIntro = buildBookQaTitleDefinitionIntro(input.question, book.title);

      if (scored.length === 0) {
        if (titleDefinitionIntro) {
          const fallbackCandidates = Array.from(
            candidatePool.reduce((map, chunk) => {
              if (!map.has(chunk.page)) map.set(chunk.page, { ...chunk, score: chunk.boost || 0 });
              return map;
            }, new Map<number, BookQaCandidate & { score: number }>()).values(),
          ).slice(0, Math.min(6, input.limit));

          return {
            answer: buildBroadBookQaCandidateAnswer(fallbackCandidates, terms, titleDefinitionIntro),
            sources: fallbackCandidates.map((chunk, index) => ({
              index: index + 1,
              relevance: index === 0 ? "primary" as const : "related" as const,
              page: chunk.page,
              score: chunk.score,
              sourceType: chunk.sourceType,
              snippet: "",
            })),
            book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
          };
        }

        return {
          answer: "我在這本書的可搜尋內容中找不到足夠相關的段落，因此不能根據書本內容回答這題。",
          sources: [],
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }

      if (isBroadBookQaCandidateRequest(input.question)) {
        const uniquePageCandidates = Array.from(
          scored.reduce((map, chunk) => {
            if (!map.has(chunk.page)) map.set(chunk.page, chunk);
            return map;
          }, new Map<number, BookQaCandidate & { score: number }>()).values(),
        ).slice(0, Math.min(6, input.limit));

        return {
          answer: buildBroadBookQaCandidateAnswer(uniquePageCandidates, terms, titleDefinitionIntro),
          sources: uniquePageCandidates.map((chunk, index) => ({
            index: index + 1,
            relevance: index === 0 ? "primary" as const : "related" as const,
            page: chunk.page,
            score: chunk.score,
            sourceType: chunk.sourceType,
            snippet: "",
          })),
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }

      if (explicitPages.length > 0 && isDirectBookQaPageContentRequest(input.question)) {
        const directChunks = scored.filter(chunk => chunk.origin && chunk.origin !== "prepared");
        const pageChunks = directChunks.length > 0 ? directChunks : scored;
        const answer = pageChunks
          .map(chunk => formatDirectBookQaPageContent(chunk.text, chunk.page))
          .filter(Boolean)
          .join("\n\n---\n\n")
          .slice(0, 6000);

        return {
          answer,
          sources: pageChunks.map((chunk, index) => ({
            index: index + 1,
            relevance: index === 0 ? "primary" as const : "related" as const,
            page: chunk.page,
            score: chunk.score,
            sourceType: chunk.sourceType,
            snippet: "",
          })),
          book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
        };
      }

      let contextLength = 0;
      const sources = scored
        .map((chunk, index) => {
          const remaining = Math.max(700, BOOK_ONLY_QA_MAX_CONTEXT_CHARS - contextLength);
          const snippet = formatBookQaContextText(chunk.text).slice(0, Math.min(2400, remaining));
          contextLength += snippet.length;
          return {
            index: index + 1,
            relevance: (chunk.boost && chunk.boost >= 10000) || index === 0 ? "primary" as const : "related" as const,
            page: chunk.page,
            score: chunk.score,
            sourceType: chunk.sourceType,
            snippet,
          };
        })
        .filter(source => source.snippet.trim().length > 0);

      const primaryContext = sources
        .filter(source => source.relevance === "primary")
        .map(source => `【第 ${source.page} 頁】\n${source.snippet}`)
        .join("\n\n---\n\n");
      const previousAssistantForExplanation = isExplanationFollowUp
        ? [...recentHistory].reverse().find(message => message.role === "assistant")?.content?.trim()
        : "";
      const explanationContext = previousAssistantForExplanation
        ? `【上一則已找到的題目與答案】\n${previousAssistantForExplanation.slice(0, 1800)}`
        : "";
      const mergedPrimaryContext = [primaryContext, explanationContext].filter(Boolean).join("\n\n---\n\n");
      const conversationContext = recentHistory.length > 0
        ? recentHistory
            .map(message => `${message.role === "user" ? "學生" : "AI"}：${message.content}`)
            .join("\n")
        : "無";

      let answer = "";
      try {
        const aiResp = await invokeLLM({
          maxTokens: 1200,
          messages: [
            {
              role: "system",
              content: [
                "你是一個書本限定的學習問答助手。",
                "只能根據使用者提供的書本片段回答。",
                "如果片段不足以回答，必須明確說「書本片段中沒有足夠依據」，不可使用外部知識、不可猜測、不可杜撰人名或出處。",
                "可以參考對話紀錄理解追問脈絡，但答案的事實依據只能來自本次提供的書本片段。",
                "若學生最新問題是「什麼是 X」、「甚麼是 X」、「何謂 X」這類新概念定義題，請把它視為新的獨立問題，不要承接最近對話中的出題、測驗或選擇題要求。",
                "請只根據「主要依據」回答核心問題，不要加入相關補充段落。",
                "如果學生最新問題只是章節或小節標題，請直接整理該章節的重點與考試容易考的觀念，不要反問學生要問什麼。",
                "若學生只是問章節或小節標題，請只整理該標題直接相關的概念；不要主動解例題、範例或題目，除非學生明確要求。",
                "若學生明確指定第 N 頁、p.N 或 page N，請只整理該頁主要內容；不可改用其他頁回答。",
                "若學生問「第 N 頁內容」或「整理第 N 頁」，請整理成重點摘要與必要條列；除非學生明確要求原文、逐字、OCR 或完整文字，否則不要整段照抄原文。",
                "若學生要求出題、考我、測驗、選擇題、ABC、不要先公布答案，請根據主要依據出一題選擇題，選項至少 A/B/C，能合理設計時用 A/B/C/D；不要公布正確答案或解析，只請學生回覆選項。",
                "若最近對話中 AI 已出過選擇題，而學生最新問題只是 A、B、C、D、或明顯是在作答，請批改該答案，公布正確選項，並用主要依據簡短說明原因。",
                "若學生問「上面第 N 題答案」、「第 N 題答案是多少」、「第 N 題選哪個」等題號追問，請直接從最近對話或主要依據中的第 N 題題幹、選項、解答標記或計算過程判斷，回覆正確選項與答案；若主要依據已明示答案，不可說沒有足夠依據。",
                "若學生追問「可以解析嗎」、「請解析」、「為什麼」且主要依據或最近對話已有題幹與答案，請根據題幹、答案與書本內容做合理解題解析；可以說明這是依題幹與答案整理出的解析，不要只因書中沒有現成詳解就拒答。",
                "遇到計算題時，若主要依據或最近對話已經出現解答標記（例如 (A)(B)(C)(D)、【解答】、計算過程），答案必須以書本解答為準；不要自行重算後改成其他選項，也不要出現算式結果與選項答案互相矛盾的回答。",
                "若學生指出「你算法有錯」或「算錯了」，請先承認前一則可能有誤，再回到主要依據中的書本解答與計算過程重新整理；不要硬凹前一則推導。",
                "若學生要求「要有 ABC」或「改成選擇題」，請把上一題重寫成 A/B/C/D 選項格式，不要換題，也不要公布答案。",
                "若主要依據含有表格或 Markdown table，回答時必須保留表格結構，優先輸出 Markdown 表格，不要改寫成條列，也不要加 ```markdown、``` 或單獨的 markdown 字樣。",
                "回答請使用自然對話語氣、繁體中文，像老師在回答學生問題。",
                "若需要條列，請用 Markdown 的「- **標題**：說明」格式；不要讓 1.、2. 這種編號單獨成行。",
                "不要在正文中寫資料來源、頁碼或註腳；頁碼會由系統另行顯示。",
                "不要出現「片段」、「抽取文字」、「MD」、「相關補充」等檢索技術字樣。",
                "不要在回答最後加「資料來源」。",
              ].join("\n"),
            },
            {
              role: "user",
              content: `書名：${book.title}\n作者：${book.author || "未提供"}\n\n最近對話：\n${conversationContext}\n\n學生最新問題：${input.question}\n\n主要依據：\n${mergedPrimaryContext}`,
            },
          ],
        });
        answer = tidyBookOnlyQaAnswer(String(aiResp.choices?.[0]?.message?.content ?? "").trim() || "AI 沒有回傳內容。");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        answer = [
          "已找到可引用的書本片段，但本機 AI 尚未設定，暫時無法產生完整回答。",
          "",
          `原因：${message}`,
          "",
          "正式環境設定 AI API key 後，會只根據下方片段回答；目前你可以先檢查片段是否找對。",
        ].join("\n");
      }

      const shouldHideSources = /沒有足夠|找不到足夠|找不到|沒有提到|沒有明確|不足以回答|不能根據書本內容回答|不能回答|無法根據|無法回答/.test(answer);

      return {
        answer,
        sources: shouldHideSources ? [] : sources
          .filter(source => source.relevance === "primary")
          .map(source => ({
            ...source,
            snippet: "",
          })),
        book: { id: book.id, title: book.title, author: book.author, totalPages: book.totalPages },
      };
    }),

  // 精準搜尋 + AI 回答（核心功能）
  ask: protectedProcedure
    .input(
      z.object({
        bookId: z.number(),
        question: z.string().min(1).max(2000),
        sessionId: z.number().optional(),
        subjectId: z.number().optional(),
        imageUrls: z.array(z.string()).max(2).optional(),
        history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).max(10).optional(),
        chapterId: z.number().optional(),
        isFollowUp: z.boolean().default(false), // 是否為預先生成的延伸問題按鈕點擊
        currentPage: z.number().optional(), // 目前 PDF 顯示的頁碼
        quickType: z.string().optional(), // 快捷按鈕類型：'summary' | 'exam_points' | 'example' | 'explain'
        customBtnId: z.number().optional(), // 自訂按鈕 ID（enableCache=1 時用於快取）
        chapterLabel: z.string().optional(), // 章節標籤（自訂按鈕快取用）
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks, examSetQuestions, examSets, pageAiResponseCache } = await import("../../drizzle/schema");

      // 0a. 自訂按鈕快取查詢（customBtnId 存在時）
      if (input.customBtnId && input.currentPage && input.currentPage > 0) {
        try {
          const { smartBookAiCache, smartBookQuickButtons } = await import("../../drizzle/schema");
          // 先確認此按鈕是否開啟快取
          const [btnInfo] = await db.select({ enableCache: smartBookQuickButtons.enableCache })
            .from(smartBookQuickButtons).where(eq(smartBookQuickButtons.id, input.customBtnId)).limit(1);
          if (btnInfo?.enableCache === 1) {
            const cacheType = `custom_btn_${input.customBtnId}`;
            const [cached] = await db.select({ id: smartBookAiCache.id, content: smartBookAiCache.content })
              .from(smartBookAiCache)
              .where(and(
                eq(smartBookAiCache.bookId, input.bookId),
                eq(smartBookAiCache.pageNum, input.currentPage),
                eq(smartBookAiCache.cacheType, cacheType),
              ))
              .limit(1);
            if (cached) {
              // 命中快取，建立 session 並回傳
              const now = Date.now();
              const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
              if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
              let sessionId = input.sessionId;
              if (!sessionId) {
                const [newSession] = await db.insert(tutorChatSessions).values({
                  userId: ctx.user.id, subjectId: input.subjectId ?? null, smartBookId: input.bookId,
                  title: input.question.slice(0, 100), messageCount: 0, createdAt: now, updatedAt: now,
                }).$returningId();
                sessionId = newSession.id;
              }
              await db.insert(tutorChatMessages).values({ sessionId, userId: ctx.user.id, role: "user", content: input.question, sources: null, imageUrls: null, createdAt: now });
              await db.insert(tutorChatMessages).values({ sessionId, userId: ctx.user.id, role: "assistant", content: cached.content, sources: null, createdAt: now + 1 });
              return { answer: cached.content, sources: [], sessionId, fromCache: true };
            }
          }
        } catch { /* 快取查詢失敗不影響主要回答 */ }
      }

      // 0b. 如果是快捷按鈕問題，先查詢 AI 回覆快取
      // solve_question 每題不同，不使用快取；其他 quickType 才查快取
      if (input.quickType && input.quickType !== 'solve_question' && input.currentPage && input.currentPage > 0) {
        try {
          const [cached] = await db
            .select({ response: pageAiResponseCache.response, hitCount: pageAiResponseCache.hitCount, id: pageAiResponseCache.id })
            .from(pageAiResponseCache)
            .where(and(
              eq(pageAiResponseCache.bookId, input.bookId),
              eq(pageAiResponseCache.page, input.currentPage),
              eq(pageAiResponseCache.questionType, input.quickType),
            ))
            .limit(1);
          if (cached) {
            // 更新 hitCount
            await db.update(pageAiResponseCache)
              .set({ hitCount: cached.hitCount + 1, updatedAt: Date.now() })
              .where(eq(pageAiResponseCache.id, cached.id));
            // 建立 session 和儲存訊息
            const now = Date.now();
            const [book] = await db.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
            if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
            let sessionId = input.sessionId;
            if (!sessionId) {
              const [newSession] = await db.insert(tutorChatSessions).values({
                userId: ctx.user.id, subjectId: input.subjectId ?? null, smartBookId: input.bookId,
                title: input.question.slice(0, 100), messageCount: 0, createdAt: now, updatedAt: now,
              }).$returningId();
              sessionId = newSession.id;
            }
            await db.insert(tutorChatMessages).values({ sessionId, userId: ctx.user.id, role: "user", content: input.question, sources: null, imageUrls: null, createdAt: now });
            await db.insert(tutorChatMessages).values({ sessionId, userId: ctx.user.id, role: "assistant", content: cached.response, sources: null, createdAt: now + 1 });
            return { answer: cached.response, sources: [], sessionId, fromCache: true };
          }
        } catch { /* 快取查詢失敗不影響主要回答 */ }
      }

      // 1. 取得書本資訊
      const [book] = await db
        .select()
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

      const now = Date.now();

      // 2. 建立或取得 session
      let sessionId = input.sessionId;
      if (!sessionId) {
        const [newSession] = await db
          .insert(tutorChatSessions)
          .values({
            userId: ctx.user.id,
            subjectId: input.subjectId ?? null,
            smartBookId: input.bookId,
            title: input.question.slice(0, 100),
            messageCount: 0,
            createdAt: now,
            updatedAt: now,
          })
          .$returningId();
        sessionId = newSession.id;
      }

      // 3. 將 base64 data URL 上傳到 S3，取得公開 URL（Manus API 不接受 data URL）
      let normalizedImageUrls: string[] | null = null;
      if (input.imageUrls && input.imageUrls.length > 0) {
        const { storagePut } = await import("../storage.js");
        normalizedImageUrls = await Promise.all(
          input.imageUrls.map(async (url: string, idx: number) => {
            if (url.startsWith("data:")) {
              const base64Data = url.replace(/^data:[^;]+;base64,/, "");
              const mimeType = url.match(/data:([^;]+);/)?.[1] || "image/png";
              const ext = mimeType.split("/")[1] || "png";
              const buffer = Buffer.from(base64Data, "base64");
              const key = `chat-images/${ctx.user.id}/${now}-${idx}.${ext}`;
              const { url: s3Url } = await storagePut(key, buffer, mimeType);
              return s3Url;
            }
            return url; // 已是 https:// URL，直接使用
          })
        );
      }

      // 3. 儲存使用者訊息
      await db.insert(tutorChatMessages).values({
        sessionId,
        userId: ctx.user.id,
        role: "user",
        content: input.question,
        sources: null,
        imageUrls: normalizedImageUrls ?? null,
        createdAt: now,
      });

      // 4. 判斷是否為日常問候（跨過書本搜尋）
      const casualPatterns = [
        /^(老師|你好|您好|hi|hello|哈囉|嗨|早安|午安|晚安|謝謝|感謝|再見|掰掰|bye)/i,
        /^(老師好|你好嗎|最近好嗎|辛苦了|謝謝你|謝謝老師|感謝老師)/,
        /^[\u4e00-\u9fa5a-zA-Z]{1,6}[好嗎啊呢吧！!？?。.]*$/,
      ];
      const isCasual = casualPatterns.some((p) => p.test(input.question.trim()));

      // 4. 精準搜尋：從 pageIndex 找相關頁面
      let bookContent = "";
      const foundSources: Array<{
        bookId: number;
        bookTitle: string;
        page: number;
        snippet: string;
        type: "book" | "exam" | "chapter" | "unitqa" | "chapterqa";
        // 精選考題完整資料（unitqa 用）
        questionText?: string;
        options?: Array<{ label: string; text: string; isCorrect?: boolean }>;
        correctAnswer?: string;
        explanation?: string;
        // 精選簡答完整資料（chapterqa 用）
        answer?: string;
      }> = [];

      if (!isCasual && book.extractedText && book.pageIndex) {
        const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
        const extractedText = book.extractedText;

        // Step 1: 本地斷詞提取關鍵字（省掉 LLM 呼叫，大幅縮短回應時間）
        const q = input.question;
        // 中文數字轉阿拉伯數字輔助函數
        const cnNumMap: Record<string, number> = { '零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'十一':11,'十二':12,'十三':13,'十四':14,'十五':15,'十六':16,'十七':17,'十八':18,'十九':19,'二十':20,'二十一':21,'二十二':22,'二十三':23,'二十四':24,'二十五':25,'二十六':26,'二十七':27,'二十八':28,'二十九':29,'三十':30 };
        const convertCnNum = (s: string): number | null => {
          if (/^\d+$/.test(s)) return parseInt(s);
          if (cnNumMap[s] !== undefined) return cnNumMap[s];
          // 處理「十X」格式
          const tenMatch = s.match(/^十([一二三四五六七八九])?$/);
          if (tenMatch) return 10 + (tenMatch[1] ? cnNumMap[tenMatch[1]] : 0);
          const tensMatch = s.match(/^([二三四五六七八九])十([一二三四五六七八九])?$/);
          if (tensMatch) return cnNumMap[tensMatch[1]] * 10 + (tensMatch[2] ? cnNumMap[tensMatch[2]] : 0);
          return null;
        };
        // 從問題中提取頁碼提示（如「第10頁」「第五頁」「p.10」）
        const pageHintMatches = q.match(/第\s*([\d一二三四五六七八九十百]+)\s*頁|p\.?\s*(\d+)/gi) || [];
        const pageHints: number[] = pageHintMatches
          .map(m => {
            const numPart = m.replace(/第|頁|p\.?\s*/gi, '').trim();
            return convertCnNum(numPart);
          })
          .filter((n): n is number => n !== null && n > 0);
        // 如果問題沒有頁碼提示，但前端傳了目前頁碼，自動將其加入提示
        if (pageHints.length === 0 && input.currentPage && input.currentPage > 0) {
          pageHints.push(input.currentPage);
        }
        // 本地斷詞：按標點/空格切詞，取長度 2-10 的詞
        const rawTokens = q.split(/[\s，。？！、：；,\.?!;\(\)（）「」【】]/).filter(k => k.length >= 2 && k.length <= 10);
        // 去重並取前 6 個
        const keywords: string[] = [...new Set(rawTokens)].slice(0, 6);

        // Step 2: 如果有頁碼提示，直接提取對應頁面
        if (pageHints.length > 0) {
          const { content, pages } = extractPageContent(extractedText, pageIndex, pageHints);
          if (content) {
            bookContent += content;
            for (const p of pages) {
              foundSources.push({
                bookId: book.id,
                bookTitle: book.title,
                page: p,
                snippet: extractedText
                  .slice(
                    pageIndex.find((pi) => pi.page === p)?.startChar ?? 0,
                    Math.min(
                      (pageIndex.find((pi) => pi.page === p)?.startChar ?? 0) + 200,
                      pageIndex.find((pi) => pi.page === p)?.endChar ?? 0
                    )
                  )
                  .trim(),
                type: "book",
              });
            }
          }
        }

        // Step 3: 關鍵字搜尋（掃描每頁文字）
        if (keywords.length > 0 && pageIndex.length > 0) {
          const matchedPages: Array<{ page: number; score: number; snippet: string }> = [];
          for (const pageInfo of pageIndex) {
            const pageText = extractedText.slice(pageInfo.startChar, pageInfo.endChar);
            let score = 0;
            for (const kw of keywords) {
              if (pageText.includes(kw)) score++;
            }
            if (score > 0) {
              matchedPages.push({
                page: pageInfo.page,
                score,
                snippet: pageText.slice(0, 300).trim(),
              });
            }
          }
          // 取分數最高的前 3 頁
          matchedPages.sort((a, b) => b.score - a.score);
          const topPages = matchedPages.slice(0, 3);
          for (const mp of topPages) {
            if (!foundSources.find((s) => s.page === mp.page && s.type === "book")) {
              const { content } = extractPageContent(extractedText, pageIndex, [mp.page]);
              if (content) {
                bookContent += "\n\n" + content;
                foundSources.push({
                  bookId: book.id,
                  bookTitle: book.title,
                  page: mp.page,
                  snippet: mp.snippet,
                  type: "book",
                });
              }
            }
          }
        }
      }

      // 4b. 搜尋相關章節（章節標題/摘要比對）
      let chapterContent = "";
      if (!isCasual) try {
        const { smartBooks: _sb, examSetQuestions: _esq, examSets: _es } = await import("../../drizzle/schema");
        // 取書本所有章節
        const chapters = await db
          .select({
            id: smartBookChapters.id,
            title: smartBookChapters.title,
            summary: smartBookChapters.summary,
            startPage: smartBookChapters.startPage,
            endPage: smartBookChapters.endPage,
            chapterNumber: smartBookChapters.chapterNumber,
          })
          .from(smartBookChapters)
          .where(and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1)))
          .orderBy(asc(smartBookChapters.sortOrder));

        // 關鍵字比對章節標題和摘要（如有 chapterId 限制則只取該章節）
        const kw = input.question.slice(0, 50);
        const matchedChapters = input.chapterId
          ? chapters.filter(ch => ch.id === input.chapterId)
          : chapters.filter(ch => {
              const text = (ch.title + " " + (ch.summary ?? "")).toLowerCase();
              return kw.split(/[\s，。？！、]/).some(k => k.length >= 2 && text.includes(k));
            }).slice(0, 3);

        if (matchedChapters.length > 0) {
          chapterContent = "\n\n【相關章節】\n";
          for (const ch of matchedChapters) {
            chapterContent += `\n📚 第${ch.chapterNumber}章「${ch.title}」（第${ch.startPage}-${ch.endPage}頁）`;
            if (ch.summary) chapterContent += `\n   摘要：${ch.summary.slice(0, 200)}`;
            chapterContent += "\n";
            foundSources.push({
              bookId: input.bookId,
              bookTitle: `第${ch.chapterNumber}章「${ch.title}」`,
              page: ch.startPage,
              snippet: ch.summary?.slice(0, 100) ?? "",
              type: "chapter",
            });
          }
        }
      } catch { /* 章節搜尋失敗不影響主要回答 */ }

      // 4c. 搜尋精選簡答（chapter_qa 知識點）
      let chapterQAContent = "";
      if (!isCasual) try {
        const kw = input.question.slice(0, 50);
        const relatedQA = await db
          .select({
            question: smartBookChapterQA.question,
            answer: smartBookChapterQA.answer,
          })
          .from(smartBookChapterQA)
          .where(
            and(
              eq(smartBookChapterQA.bookId, input.bookId),
              ...(input.chapterId ? [eq(smartBookChapterQA.chapterId, input.chapterId)] : []),
              or(
                like(smartBookChapterQA.question, `%${kw.slice(0, 20)}%`),
                like(smartBookChapterQA.answer, `%${kw.slice(0, 20)}%`)
              )
            )
          )
          .limit(3);

        if (relatedQA.length > 0) {
          chapterQAContent = "\n\n【精選簡答知識點】\n";
          for (const qa of relatedQA) {
            chapterQAContent += `\n❓ ${qa.question}\n💡 ${qa.answer.slice(0, 400)}\n`;
            foundSources.push({
              bookId: input.bookId,
              bookTitle: "精選簡答",
              page: 0,
              snippet: qa.question.slice(0, 100),
              type: "chapterqa",
              questionText: qa.question,
              answer: qa.answer,
            });
          }
        }
      } catch { /* 精選簡答搜尋失敗不影響主要回答 */ }

      // 4d. 搜尋精選考題（unit_qa question 類型）
      let unitQAContent = "";
      if (!isCasual) try {
        const kw = input.question.slice(0, 50);
        const relatedUnitQA = await db
          .select({
            questionText: smartBookUnitQA.questionText,
            correctAnswer: smartBookUnitQA.correctAnswer,
            explanation: smartBookUnitQA.explanation,
            pageRef: smartBookUnitQA.pageRef,
          })
          .from(smartBookUnitQA)
          .where(
            and(
              eq(smartBookUnitQA.bookId, input.bookId),
              eq(smartBookUnitQA.qaType, "question"),
              eq(smartBookUnitQA.isActive, 1),
              ...(input.chapterId ? [eq(smartBookUnitQA.chapterId, input.chapterId)] : []),
              like(smartBookUnitQA.questionText, `%${kw.slice(0, 20)}%`)
            )
          )
          .limit(3);

        if (relatedUnitQA.length > 0) {
          unitQAContent = "\n\n【精選考題】\n";
          for (const q of relatedUnitQA) {
            unitQAContent += `\n📝 ${q.questionText?.slice(0, 300) ?? ""}`;
            if (q.correctAnswer) unitQAContent += `\n   正確答案：${q.correctAnswer}`;
            if (q.explanation) unitQAContent += `\n   解析：${q.explanation.slice(0, 300)}`;
            if (q.pageRef) unitQAContent += `\n   參考頁碼：第${q.pageRef}頁`;
            unitQAContent += "\n";
            foundSources.push({
              bookId: input.bookId,
              bookTitle: "精選考題",
              page: q.pageRef ?? 0,
              snippet: q.questionText?.slice(0, 100) ?? "",
              type: "unitqa",
              questionText: q.questionText ?? "",
              options: (q.options as Array<{ label: string; text: string; isCorrect?: boolean }>) ?? [],
              correctAnswer: q.correctAnswer ?? "",
              explanation: q.explanation ?? "",
            });
          }
        }
      } catch { /* 精選考題搜尋失敗不影響主要回答 */ }

      // 5. 搜尋相關考古題
      let examContent = "";
      if (!isCasual) try {
        // 找該書本關聯的考古題集
        const relatedExamSets = await db
          .select({ id: examSets.id, title: examSets.title })
          .from(examSets)
          .where(eq(examSets.smartBookId, input.bookId));

        if (relatedExamSets.length > 0) {
          const examSetIds = relatedExamSets.map((e) => e.id);
          // 關鍵字搜尋考古題
          const kw = input.question.slice(0, 50);
          const relatedQuestions = await db
            .select({
              id: examSetQuestions.id,
              questionText: examSetQuestions.questionText,
              answerText: examSetQuestions.answerText,
              referencePages: examSetQuestions.referencePages,
              examYear: examSetQuestions.examYear,
              examSetId: examSetQuestions.examSetId,
            })
            .from(examSetQuestions)
            .where(
              and(
                sql`${examSetQuestions.examSetId} IN (${examSetIds.join(",")})`,
                like(examSetQuestions.questionText, `%${kw.slice(0, 20)}%`)
              )
            )
            .limit(3);

          if (relatedQuestions.length > 0) {
            examContent = "\n\n【相關考古題】\n";
            for (const q of relatedQuestions) {
              examContent += `\n📝 ${q.examYear ?? ""}年考題：${q.questionText?.slice(0, 200) ?? ""}\n`;
              if (q.answerText) {
                examContent += `   標準答案：${q.answerText.slice(0, 300)}\n`;
              }
              if (q.referencePages) {
                examContent += `   參考頁碼：${q.referencePages}\n`;
              }
              foundSources.push({
                bookId: input.bookId,
                bookTitle: `考古題（${q.examYear ?? ""}年）`,
                page: 0,
                snippet: q.questionText?.slice(0, 150) ?? "",
                type: "exam",
              });
            }
          }
        }
       } catch {
        // 考古題搜尋失敗不影響主要回答
      }

      // 5b. 圖片相關性檢查（有圖片時先判斷是否與書本主題相關）
      if (normalizedImageUrls && normalizedImageUrls.length > 0 && !isCasual) {
        try {
          const relevanceCheck = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一個嚴格的學習助教。書本主題：「${book.title}」（類科：${book.examType ?? "未知"}）。
請判斷學生提供的圖片和問題是否與本書主題相關。
回傳 JSON：{"isRelevant": true/false, "reason": "說明"}`,
              },
              {
                role: "user",
                content: [
                  { type: "text" as const, text: `問題：${input.question}\n請判斷此圖片是否與「${book.title}」相關` },
                  ...normalizedImageUrls.map(url => ({ type: "image_url" as const, image_url: { url, detail: "low" as const } })),
                ],
              },
            ],
            response_format: {
              type: "json_schema" as const,
              json_schema: {
                name: "relevance", strict: true,
                schema: { type: "object", properties: { isRelevant: { type: "boolean" }, reason: { type: "string" } }, required: ["isRelevant", "reason"], additionalProperties: false },
              },
            },
          });
          const rel = JSON.parse(relevanceCheck.choices[0].message.content as string);
          if (!rel.isRelevant) {
            const rejectMsg = `⚠️ 抱歉，您提供的圖片內容與本書「${book.title}」的學科範疇不符。\n\n**原因**：${rel.reason}\n\n請提供與本書相關的問題，我才能為您精準解答。`;
            const rejectNow = Date.now();
            await db.insert(tutorChatMessages).values({ sessionId, userId: ctx.user.id, role: "assistant", content: rejectMsg, sources: null, createdAt: rejectNow });
            await db.update(tutorChatSessions).set({ messageCount: sql`message_count + 2`, updatedAt: rejectNow }).where(eq(tutorChatSessions.id, sessionId));
            return { sessionId, answer: rejectMsg, sources: [] };
          }
        } catch { /* 解析失敗繼續正常回答 */ }
      }

      // 5b-2. 搜尋學員個人筆記（RAG）
      let notesContent = "";
      if (!isCasual) try {
        // 取該學員在此書本的所有筆記（使用正確的 schema 表格名稱）
        const userNotes = await db
          .select({
            title: smartBookSavedMessages.title,
            question: smartBookSavedMessages.question,
            content: smartBookSavedMessages.content,
            note: smartBookSavedMessages.note,
            folderName: smartBookSavedMessages.folderName,
          })
          .from(smartBookSavedMessages)
          .where(and(
            eq(smartBookSavedMessages.userId, ctx.user.id),
            eq(smartBookSavedMessages.bookId, input.bookId),
            // 排除資料夾占位符
            sql`${smartBookSavedMessages.content} != '__folder_placeholder__'`,
          ))
          .limit(200);
        if (userNotes.length > 0) {
          const kwTokens = input.question
            .split(/[\s，。？！、：；,\.?!;(（）「」【】]/)  
            .filter(k => k.length >= 2 && k.length <= 10);
          // 比對所有欄位：title + question + content + note
          const matchedNotes = userNotes
            .map(n => {
              const searchText = [
                n.title ?? '',
                n.question ?? '',
                n.content ?? '',
                n.note ?? '',
              ].join(' ');
              const score = kwTokens.filter(k => searchText.includes(k)).length;
              return { ...n, score };
            })
            .filter(n => n.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
          if (matchedNotes.length > 0) {
            notesContent = "\n\n【📚 你的個人筆記（與此問題相關）】\n以下是你先前儲存的相關筆記，可作為回答參考：\n";
            for (const n of matchedNotes) {
              notesContent += `\n📝 **${n.title ?? '（無標題）'}**\n`;
              if (n.question) notesContent += `   問題：${n.question.slice(0, 150)}\n`;
              if (n.content) notesContent += `   AI 解釋：${n.content.slice(0, 500)}\n`;
              if (n.note) notesContent += `   個人筆記：${n.note.slice(0, 300)}\n`;
            }
            notesContent += `\n（以上為你的個人筆記，回答時請標示「📚 來自你的筆記」）\n`;
          }
        }
      } catch (e) { console.error('[Notes RAG] 筆記搜尋失敗:', e); /* 筆記 RAG 搜尋失敗不影響主要回答 */ }

      // 5b-3. 擷取全文快取 context（當前頁 ± 1 頁，支援跨頁內容）
      let cachedPageContent = "";
      if (!isCasual && input.currentPage && input.currentPage > 0) try {
        const pagesToFetch = [
          input.currentPage - 1,
          input.currentPage,
          input.currentPage + 1,
        ].filter(p => p > 0);
        const cachedPages = await db
          .select({ page: pageTextCache.page, text: pageTextCache.text })
          .from(pageTextCache)
          .where(and(
            eq(pageTextCache.bookId, input.bookId),
            sql`${pageTextCache.page} IN (${sql.join(pagesToFetch.map(p => sql`${p}`), sql`, `)})`
          ))
          .orderBy(asc(pageTextCache.page));
        if (cachedPages.length > 0) {
          const parts: string[] = [];
          for (const cp of cachedPages) {
            const alreadyHas = foundSources.some(s => s.page === cp.page && s.type === 'book');
            if (!alreadyHas && cp.text) {
              const label = cp.page === input.currentPage ? `第 ${cp.page} 頁（目前頁）` :
                cp.page === input.currentPage - 1 ? `第 ${cp.page} 頁（上一頁）` : `第 ${cp.page} 頁（下一頁）`;
              parts.push(`【${label}完整原文】\n${cp.text.slice(0, 1500)}`);
            }
          }
          if (parts.length > 0) {
            cachedPageContent = `\n\n` + parts.join(`\n\n---\n\n`);
          }
        }
      } catch { /* 快取查詢失敗不影響主要回答 */ }

      // 5c. isFollowUp：從書本知識點（lessonPoints）搜尋相關內容，確保能回答
      let lessonPointContent = "";
      if (!isCasual && input.isFollowUp) {
        try {
          const { lessonPoints: lpTable } = await import("../../drizzle/schema");
          // 取該書本所有知識點的 explanation，做關鍵字比對
          const allLPs = await db
            .select({ explanation: lpTable.explanation, chapterId: lpTable.chapterId })
            .from(lpTable)
            .where(eq(lpTable.bookId, input.bookId))
            .limit(200);
          const qKw = input.question.slice(0, 60);
          const kwTokens = qKw.split(/[\s，。？！、：；]/).filter(k => k.length >= 2);
          const matched = allLPs.filter(lp =>
            lp.explanation && kwTokens.some(k => lp.explanation!.includes(k))
          ).slice(0, 5);
          if (matched.length > 0) {
            lessonPointContent = "\n\n【書本知識點內容（延伸問題來源）】\n";
            for (const lp of matched) {
              lessonPointContent += `\n📌 ${lp.explanation.slice(0, 400)}\n`;
            }
          } else if (allLPs.length > 0) {
            // 若關鍵字沒比對到，取前 5 個知識點作為背景知識
            lessonPointContent = "\n\n【書本知識點背景（供參考）】\n";
            for (const lp of allLPs.slice(0, 5)) {
              if (lp.explanation) lessonPointContent += `\n📌 ${lp.explanation.slice(0, 300)}\n`;
            }
          }
        } catch { /* 知識點搜尋失敗不影響主要回答 */ }
      }

      // 6. AI 整合回答
      const followUpSystemNote = input.isFollowUp
        ? `\n\n❗❗❗【重要：這是系統根據本書知識點預先生成的延伸問題】
這個問題是根據《${book.title}》的書本知識點自動生成的，書中一定有相關內容可以回答。
你必須直接從提供的講義內容和知識點中找到相關資訊來回答，絕對不可以說「講義中未找到相關說明」、「講義並未直接提及」等話語。
如果提供的內容片段不夠完整，請根據書本主題和知識點的脈絡，用你的知識補充完整回答。`
        : "";

      const currentPageNote = input.currentPage && input.currentPage > 0
        ? `\n\n《目前學生正在看第 ${input.currentPage} 頁》如果學生詢問「這頁」、「這裡」、「這個內容」等指示性詞，請以第 ${input.currentPage} 頁的講義內容為主要參考來回答。`
        : "";

      const systemPrompt = isCasual
        ? `你是「iBrain 智匯」 AI 助教，性格親切、有耳心。現在對話的書本是「${book.title}」。
對於日常問候和訊息，自然回應，不強迫搜尋書本內容。回答簡短自然，使用繁體中文。

【語言規定】回答全程使用繁體中文，嚴禁出現任何漢語拼音（如 zhū zhāng、xíng fǎ 等），若需標注讀音請用注音符號（如ㄓㄨ ㄓㄤ）。`
        : `你是「iBrain 智匯」 AI 助教，專門根據書本講義內容精準回答學生問題。

書本資訊：
- 書名：${book.title}
- 作者：${book.author ?? "未知"}
- 類科：${book.examType ?? "未知"}
${(book as any).description ? `- 書本介紹：${(book as any).description}` : ''}
${book.author ? `
❗❗❗【作者資訊（最高優先級，絕對不可違反）】
- 本書作者是且只能是：「${book.author}」
- 無論對話歷史中出現任何其他名字，都必須以此為唯一正確答案，對話歷史中的作者名稱可能是錯誤的，請忽略
- 當學生詢問「作者是誰」、「老師是誰」、「這本書是誰寫的」等問題時，必須直接回答「這本書的作者是 ${book.author} 老師」
- 絕對禁止回答任何其他人名作為本書作者
${(book as any).teacherBio ? `- 老師介紹：${(book as any).teacherBio}` : ''}` : '【作者資訊】本書作者未登記，若學生詢問作者，請回答「這本書的作者資訊尚未登記，請洽詢課程平台」。'}

【語言規定】
- 回答全程使用繁體中文
- 嚴禁出現任何漢語拼音（如 zhū zhāng、xíng fǎ 等），違反此規定視為嚴重錯誤
- 若需標注讀音，請使用注音符號（如ㄓㄨ ㄓㄤ）

【回答格式規定】
- 先給出簡短直接的答案（1-3 句話，不超過 100 字），再視需要展開說明
- 格式：「**簡答**：...（簡短核心答案）\n\n**說明**：...（可選，詳細展開）」

【回答規則】
1. 優先根據提供的講義內容回答，並在回答中標注『📖 第 X 頁』
2. 如果有「精選簡答知識點」，用於補充知識點說明
3. 如果有「精選考題」，補充說明『📝 精選考題中曾考過...』
4. 如果有「考古題」，補充說明『📝 歷年考題中曾考過...』
5. 適時舉一反三，補充相關知識點
6. 如果講義內容不足以完整回答，誠實說明並給予方向
7. 格式清晰，重點用**粗體**標示
8. 結尾可以提示學生「可以進一步問...」來引導深入學習
9. 嚴格限制：只回答與本書主題相關的問題，若問題完全無關請明確說明
10. 【圖片處理規則】若學生上傳了圖片，請優先仔細閱讀圖片中的所有文字和內容。若圖片中包含題目，請直接解答，不要反問學生「你想問什麼」。若學生附上「請解答」、「幫我解這題」等簡短文字，代表要解答圖片中的題目，請直接解題。${followUpSystemNote}${currentPageNote}`;
      // 組合歷史對話訊息（對話記憶）
      const historyMessages = (input.history ?? []).map(h => ({ role: h.role as "user" | "assistant", content: h.content }));

      // 組合使用者訊息（可能含圖片）
      // 作者資訊強制提示（在 user message 層級注入，避免 AI 忽視 system prompt）
      const authorNote = book.author ? `\n\n❗「${book.title}」的作者是「${book.author}」老師，不是其他人。` : "";

      const baseUserText = isCasual
        ? input.question
        : `學生問題：${input.question}${authorNote}\n\n${
            bookContent ? `\n【相關講義內容】\n${bookContent.slice(0, 3000)}` : (input.isFollowUp ? "（講義頁面未精確匹配，請根據下方知識點內容和書本主題回答）" : "（未找到直接相關的講義頁面，請根據書本主題盡力回答）")
          }${chapterContent}${chapterQAContent}${unitQAContent}${examContent}${lessonPointContent}${cachedPageContent}${notesContent}`;

      // 當有圖片時，在文字前加入圖片解題提示，讓 AI 優先識別圖片中的題目
      const hasImages = normalizedImageUrls && normalizedImageUrls.length > 0;
      const imageHint = hasImages
        ? `【圖片說明】學生上傳了 ${normalizedImageUrls!.length} 張圖片。請仔細閱讀圖片中的所有內容（可能包含題目、選項、計算過程等），並直接針對圖片內容進行解答。若學生的文字問題是「請解答」、「幫我解這題」等簡短指令，代表要解答圖片中的題目，請直接解題，不要反問學生問題是什麼。\n\n`
        : '';

      const baseUserTextWithImageHint = isCasual
        ? input.question
        : `${imageHint}學生問題：${input.question}${authorNote}\n\n${
            bookContent ? `\n【相關講義內容】\n${bookContent.slice(0, 3000)}` : (input.isFollowUp ? "（講義頁面未精確匹配，請根據下方知識點內容和書本主題回答）" : "（未找到直接相關的講義頁面，請根據書本主題盡力回答）")
          }${chapterContent}${chapterQAContent}${unitQAContent}${examContent}${lessonPointContent}${cachedPageContent}${notesContent}`;

      const userMsgContent: string | Array<{type: string; text?: string; image_url?: {url: string; detail: string}}> =
        (hasImages && !isCasual)
          ? [
              { type: "text", text: baseUserTextWithImageHint },
              ...normalizedImageUrls!.map(url => ({ type: "image_url", image_url: { url, detail: "high" } })),
            ]
          : baseUserTextWithImageHint;

      const aiResponse = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          ...historyMessages,
          { role: "user", content: userMsgContent as string },
        ],
      });

      const aiAnswer = sanitizeLLMText(aiResponse.choices[0].message.content as string);

      // 7. 儲存 AI 回答
      const aiNow = Date.now();
      await db.insert(tutorChatMessages).values({
        sessionId,
        userId: ctx.user.id,
        role: "assistant",
        content: aiAnswer,
        sources: foundSources.length > 0 ? foundSources : null,
        createdAt: aiNow,
      });

      // 8. 更新 session 訊息數
      await db
        .update(tutorChatSessions)
        .set({ messageCount: sql`message_count + 2`, updatedAt: aiNow })
        .where(eq(tutorChatSessions.id, sessionId));

      // 9. 從 AI 回答中提取「進一步思考」問題（結構化，供前端顯示可點擊按鈕）
      let followUpQuestions: string[] = [];
      if (!isCasual) {
        try {
          const followUpRes = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一個教學助手。請從以下 AI 回答中，提取或生成 2-3 個適合學生進一步追問的問題。
要求：
1. 問題要精簡（15字以內），直接點出知識點
2. 問題要與回答內容直接相關，學生點了一定能得到有用的回答
3. 問題要有深度，引導學生深入思考
4. 回傳純 JSON 陣列格式，例如：["問題1", "問題2", "問題3"]
5. 不要包含任何其他文字，只回傳 JSON 陣列`,
              },
              {
                role: "user",
                content: `AI 回答內容：
${aiAnswer.slice(0, 1500)}

學生原問題：${input.question}`,
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "follow_up_questions",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    questions: {
                      type: "array",
                      items: { type: "string" },
                      description: "2-3 個進一步思考的問題",
                    },
                  },
                  required: ["questions"],
                  additionalProperties: false,
                },
              },
            },
          });
          const parsed = JSON.parse(followUpRes.choices[0].message.content as string);
          followUpQuestions = (parsed.questions ?? []).slice(0, 3);
        } catch {
          // 提取失敗不影響主要回答
        }
      }

      // 9b-1. 自訂按鈕快取儲存（customBtnId 存在且 enableCache=1）
      if (input.customBtnId && input.currentPage && input.currentPage > 0 && !isCasual) {
        try {
          const { smartBookAiCache, smartBookQuickButtons } = await import("../../drizzle/schema");
          const [btnInfo] = await db.select({ enableCache: smartBookQuickButtons.enableCache })
            .from(smartBookQuickButtons).where(eq(smartBookQuickButtons.id, input.customBtnId)).limit(1);
          if (btnInfo?.enableCache === 1) {
            const cacheType = `custom_btn_${input.customBtnId}`;
            const now2 = Date.now();
            await db.insert(smartBookAiCache).values({
              bookId: input.bookId,
              pageNum: input.currentPage,
              chapterLabel: input.chapterLabel ?? null,
              cacheType,
              customBtnId: input.customBtnId,
              content: aiAnswer,
            }).onDuplicateKeyUpdate({ set: { content: aiAnswer, updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') } });
          }
        } catch { /* 存入快取失敗不影響回答 */ }
      }

      // 9b. 如果是快捷按鈕問題，將 AI 回覆存入快取
      if (input.quickType && input.currentPage && input.currentPage > 0 && !isCasual) {
        try {
          const { pageAiResponseCache: parcTable } = await import("../../drizzle/schema");
          const now2 = Date.now();
          await db.insert(parcTable).values({
            bookId: input.bookId,
            page: input.currentPage,
            questionType: input.quickType,
            response: aiAnswer,
            hitCount: 1,
            createdAt: now2,
            updatedAt: now2,
          }).onDuplicateKeyUpdate({ set: { response: aiAnswer, updatedAt: now2, hitCount: sql`hit_count + 1` } });
        } catch { /* 存入快取失敗不影響回答 */ }
      }

      return {
        sessionId,
        answer: aiAnswer,
        sources: isCasual ? [] : foundSources,
        followUpQuestions,
      };
    }),

  // 取得對話歷史
  getHistory: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const messages = await db
        .select()
        .from(tutorChatMessages)
        .where(eq(tutorChatMessages.sessionId, input.sessionId))
        .orderBy(asc(tutorChatMessages.createdAt));
      return messages;
    }),

  // 取得使用者的對話 session 列表（含搜尋）
  getSessions: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      keyword: z.string().optional(),
      folderId: z.number().nullable().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions: ReturnType<typeof eq>[] = [
        eq(tutorChatSessions.userId, ctx.user.id),
        eq(tutorChatSessions.isHiddenByUser, 0), // 只顯示未隱藏的對話
      ];
      if (input.bookId) conditions.push(eq(tutorChatSessions.smartBookId, input.bookId));
      if (input.keyword) conditions.push(like(tutorChatSessions.title, `%${input.keyword}%`));
      if (input.folderId !== undefined) {
        if (input.folderId === null) {
          conditions.push(sql`${tutorChatSessions.folderId} IS NULL`);
        } else {
          conditions.push(eq(tutorChatSessions.folderId, input.folderId));
        }
      }
      const sessions = await db.select().from(tutorChatSessions).where(and(...conditions)).orderBy(desc(tutorChatSessions.updatedAt)).limit(50);
      return sessions;
    }),

  // OCR：辨識圖片文字
  ocrImage: protectedProcedure
    .input(z.object({ imageBase64: z.string(), bookTitle: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 將 base64 data URL 上傳到 S3，取得公開 URL（Manus API 不接受 data URL）
      let imageUrl = input.imageBase64;
      if (input.imageBase64.startsWith("data:")) {
        const { storagePut } = await import("../storage.js");
        const base64Data = input.imageBase64.replace(/^data:[^;]+;base64,/, "");
        const mimeType = input.imageBase64.match(/data:([^;]+);/)?.[1] || "image/png";
        const ext = mimeType.split("/")[1] || "png";
        const buffer = Buffer.from(base64Data, "base64");
        const key = `ocr-images/${ctx.user.id}/${Date.now()}.${ext}`;
        const { url: s3Url } = await storagePut(key, buffer, mimeType);
        imageUrl = s3Url;
      }
      const ocrResponse = await invokeLLM({
        messages: [
          { role: "system", content: `你是精準的 OCR 文字辨識助手。請完整辨識圖片中的所有文字，保持原始排版和格式。如果是題目，請完整保留題號、題幹、選項。只回傳辨識出的文字，不要加任何說明。` },
          { role: "user", content: [
            { type: "text" as const, text: "請辨識這張圖片中的所有文字：" },
            { type: "image_url" as const, image_url: { url: imageUrl, detail: "high" as const } },
          ]},
        ],
      });
      return { text: sanitizeLLMText(ocrResponse.choices[0].message.content as string) };
    }),

  // 移動 session 到資料夾
  moveToFolder: protectedProcedure
    .input(z.object({ sessionId: z.number(), folderId: z.number().nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(tutorChatSessions).set({ folderId: input.folderId }).where(and(eq(tutorChatSessions.id, input.sessionId), eq(tutorChatSessions.userId, ctx.user.id)));
      return { success: true };
    }),

  // 刪除 session（soft delete：學生層面隱藏，後台仍可查看）
  deleteSession: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(tutorChatSessions)
        .set({ isHiddenByUser: 1 })
        .where(and(eq(tutorChatSessions.id, input.sessionId), eq(tutorChatSessions.userId, ctx.user.id)));
      return { success: true };
    }),

  // 批次刪除多個 session
  batchDeleteSessions: protectedProcedure
    .input(z.object({ sessionIds: z.array(z.number()) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      if (input.sessionIds.length === 0) return { success: true, count: 0 };
      await db.update(tutorChatSessions)
        .set({ isHiddenByUser: 1 })
        .where(and(
          inArrayDrizzle(tutorChatSessions.id, input.sessionIds),
          eq(tutorChatSessions.userId, ctx.user.id)
        ));
      return { success: true, count: input.sessionIds.length };
    }),

  // 一鍵清空所有 session（對當前書本或全部）
  clearAllSessions: protectedProcedure
    .input(z.object({ bookId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = [
        eq(tutorChatSessions.userId, ctx.user.id),
        eq(tutorChatSessions.isHiddenByUser, 0),
      ];
      if (input.bookId) conditions.push(eq(tutorChatSessions.smartBookId, input.bookId));
      await db.update(tutorChatSessions)
        .set({ isHiddenByUser: 1 })
        .where(and(...conditions));
      return { success: true };
    }),

  // 資料夾管理
  getFolders: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const { tutorChatFolders } = await import("../../drizzle/schema");
    return db.select().from(tutorChatFolders).where(eq(tutorChatFolders.userId, ctx.user.id)).orderBy(asc(tutorChatFolders.sortOrder));
  }),
  createFolder: protectedProcedure
    .input(z.object({ name: z.string().min(1).max(100), color: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatFolders } = await import("../../drizzle/schema");
      const now = Date.now();
      const [r] = await db.insert(tutorChatFolders).values({ userId: ctx.user.id, name: input.name, color: input.color ?? null, sortOrder: 0, createdAt: now, updatedAt: now }).$returningId();
      return { id: r.id };
    }),
  updateFolder: protectedProcedure
    .input(z.object({ id: z.number(), name: z.string().min(1).max(100), color: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatFolders } = await import("../../drizzle/schema");
      await db.update(tutorChatFolders).set({ name: input.name, color: input.color ?? null, updatedAt: Date.now() }).where(and(eq(tutorChatFolders.id, input.id), eq(tutorChatFolders.userId, ctx.user.id)));
      return { success: true };
    }),
  deleteFolder: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatFolders } = await import("../../drizzle/schema");
      await db.update(tutorChatSessions).set({ folderId: null }).where(eq(tutorChatSessions.folderId, input.id));
      await db.delete(tutorChatFolders).where(and(eq(tutorChatFolders.id, input.id), eq(tutorChatFolders.userId, ctx.user.id)));
      return { success: true };
    }),

  // 標籤管理
  getLabels: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const { tutorChatLabels } = await import("../../drizzle/schema");
    return db.select().from(tutorChatLabels).where(eq(tutorChatLabels.userId, ctx.user.id));
  }),
  createLabel: protectedProcedure
    .input(z.object({ name: z.string().min(1).max(50), color: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatLabels } = await import("../../drizzle/schema");
      const [r] = await db.insert(tutorChatLabels).values({ userId: ctx.user.id, name: input.name, color: input.color ?? null, createdAt: Date.now() }).$returningId();
      return { id: r.id };
    }),
  deleteLabel: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatLabels, tutorChatSessionLabels } = await import("../../drizzle/schema");
      await db.delete(tutorChatSessionLabels).where(eq(tutorChatSessionLabels.labelId, input.id));
      await db.delete(tutorChatLabels).where(and(eq(tutorChatLabels.id, input.id), eq(tutorChatLabels.userId, ctx.user.id)));
      return { success: true };
    }),
  getSessionLabels: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatSessionLabels, tutorChatLabels } = await import("../../drizzle/schema");
      return db.select({ id: tutorChatLabels.id, name: tutorChatLabels.name, color: tutorChatLabels.color })
        .from(tutorChatSessionLabels)
        .innerJoin(tutorChatLabels, eq(tutorChatSessionLabels.labelId, tutorChatLabels.id))
        .where(eq(tutorChatSessionLabels.sessionId, input.sessionId));
    }),
  addSessionLabel: protectedProcedure
    .input(z.object({ sessionId: z.number(), labelId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatSessionLabels } = await import("../../drizzle/schema");
      try { await db.insert(tutorChatSessionLabels).values({ sessionId: input.sessionId, labelId: input.labelId, createdAt: Date.now() }); } catch { /* 重複插入忽略 */ }
      return { success: true };
    }),
  removeSessionLabel: protectedProcedure
    .input(z.object({ sessionId: z.number(), labelId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { tutorChatSessionLabels } = await import("../../drizzle/schema");
      await db.delete(tutorChatSessionLabels).where(and(eq(tutorChatSessionLabels.sessionId, input.sessionId), eq(tutorChatSessionLabels.labelId, input.labelId)));
      return { success: true };
    }),

  // ==================== 章節瀏覽 ====================
  getChapters: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { userChapterUnlocks } = await import('../../drizzle/schema');
      const chapters = await db
        .select({
          id: smartBookChapters.id,
          chapterNumber: smartBookChapters.chapterNumber,
          title: smartBookChapters.title,
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
          summary: smartBookChapters.summary,
          guideQuestions: smartBookChapters.guideQuestions,
          parentChapterId: smartBookChapters.parentChapterId,
          sortOrder: smartBookChapters.sortOrder,
          accessType: smartBookChapters.accessType,
          pointsRequired: smartBookChapters.pointsRequired,
        })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage), asc(smartBookChapters.id));

      // 取得用戶已解鎖的章節 ID
      let unlocks: Array<{ chapterId: number }> = [];
      try {
        unlocks = await db.select({ chapterId: userChapterUnlocks.chapterId })
          .from(userChapterUnlocks)
          .where(and(eq(userChapterUnlocks.userId, ctx.user.id), eq(userChapterUnlocks.bookId, input.bookId)));
      } catch (error) {
        if (process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin") {
          console.warn("[tutorChat.getChapters] Skipping unlock lookup in local development:", error);
        } else {
          throw error;
        }
      }
      const unlockedIds = new Set(unlocks.map(u => u.chapterId));
      const chapterById = new Map(chapters.map(ch => [ch.id, ch]));
      const topChapterById = new Map<number, typeof chapters[number]>();
      const getTopChapter = (chapter: typeof chapters[number]) => {
        const cached = topChapterById.get(chapter.id);
        if (cached) return cached;
        let current = chapter;
        const seen = new Set<number>();
        while (current.parentChapterId && !seen.has(current.id)) {
          seen.add(current.id);
          const parent = chapterById.get(current.parentChapterId);
          if (!parent) break;
          current = parent;
        }
        topChapterById.set(chapter.id, current);
        return current;
      };
      const isChapterUnlocked = (chapter: typeof chapters[number]) => {
        if (chapter.accessType === 'free' || unlockedIds.has(chapter.id)) return true;
        const topChapter = getTopChapter(chapter);
        return topChapter.accessType === 'free' || unlockedIds.has(topChapter.id);
      };

      return chapters.map(ch => ({
        ...ch,
        isUnlocked: isChapterUnlocked(ch),
      }));
    }),

  // 取得章節完整文字內容（供同學忍帶書時復習）
  getChapterContent: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

      // 取得章節的頁碼範圍
      const [chapter] = await db
        .select({
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
          title: smartBookChapters.title,
        })
        .from(smartBookChapters)
        .where(and(
          eq(smartBookChapters.id, input.chapterId),
          eq(smartBookChapters.bookId, input.bookId),
        ))
        .limit(1);

      if (!chapter) throw new TRPCError({ code: 'NOT_FOUND' });

      // 取得書本的 page_index（只取 page_index 欄位，不取 extracted_text）
      const { smartBooks } = await import('../../drizzle/schema');
      const [book] = await db
        .select({ pageIndex: smartBooks.pageIndex })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);

      if (!book?.pageIndex) {
        return { title: chapter.title, pages: [], text: '' };
      }

      // page_index 格式： [{page, startChar, endChar, text}, ...]
      type PageEntry = { page: number; startChar: number; endChar: number; text: string };
      const pageIndex = book.pageIndex as PageEntry[];

      // 筛選章節頁碼範圍內的頁面
      const startPage = chapter.startPage ?? 1;
      const endPage = chapter.endPage ?? startPage;
      const pages = pageIndex
        .filter(p => p.page >= startPage && p.page <= endPage)
        .sort((a, b) => a.page - b.page);

      // 合併頁面文字
      const text = pages.map(p => p.text).join('\n');

      return {
        title: chapter.title,
        startPage,
        endPage,
        pageCount: pages.length,
        text,
      };
    }),

  // ==================== 練習題 ====================
  getPracticeQuestions: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
      type: z.enum(["all", "unitqa", "chapterqa", "exam", "review"]).default("all"),
      page: z.number().default(1),
      pageSize: z.number().default(10),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const offset = (input.page - 1) * input.pageSize;

      // 從 exam_source_questions 讀取已審核通過的考古題
      const conditions: SQL[] = [
        eq(examSourceQuestions.bookId, input.bookId),
        eq(examSourceQuestions.status, 'approved'),
      ];
      if (input.chapterId) {
        // 若指定章節，同時查詢子章節
        const allChapters = await db.select({ id: smartBookChapters.id, parentChapterId: smartBookChapters.parentChapterId })
          .from(smartBookChapters)
          .where(eq(smartBookChapters.bookId, input.bookId));
        const childIds = allChapters.filter(c => c.parentChapterId === input.chapterId).map(c => c.id);
        const chapterIds = [input.chapterId, ...childIds];
        conditions.push(inArrayDrizzle(examSourceQuestions.chapterId, chapterIds));
      }

      const countResult = await db.select({ count: count() }).from(examSourceQuestions).where(and(...conditions));
      const total = Number(countResult[0]?.count ?? 0);

      const rows = await db
        .select({
          id: examSourceQuestions.id,
          chapterId: examSourceQuestions.chapterId,
          question: examSourceQuestions.question,
          options: examSourceQuestions.options,
          correctIndex: examSourceQuestions.correctIndex,
          explanation: examSourceQuestions.explanation,
          sourcePage: examSourceQuestions.sourcePage,
          sourceLabel: examSourceQuestions.sourceLabel,
          examName: examSourceQuestions.examName,
        })
        .from(examSourceQuestions)
        .where(and(...conditions))
        .orderBy(asc(examSourceQuestions.examName), asc(examSourceQuestions.questionNo))
        .limit(input.pageSize)
        .offset(offset);

      const results = rows.map(r => {
        let opts: string[] = [];
        try { opts = typeof r.options === 'string' ? JSON.parse(r.options) : (r.options as string[]); } catch {}
        const parsedOptions = opts.map((text, idx) => ({
          label: String.fromCharCode(65 + idx),
          text,
          isCorrect: idx === r.correctIndex,
        }));
        const correctLabel = String.fromCharCode(65 + r.correctIndex);
        return {
          id: r.id,
          type: "exam" as const,
          chapterId: r.chapterId,
          questionText: r.question,
          options: parsedOptions,
          correctAnswer: correctLabel,
          explanation: r.explanation ?? null,
          pageRef: r.sourcePage ?? null,
          examSetName: r.sourceLabel ?? r.examName,
        };
      });

      return { items: results, total };
    }),

  // AI 解題：對一道練習題生成詳細解題步驟
  solveQuestion: protectedProcedure
    .input(z.object({
      questionText: z.string(),
      options: z.array(z.object({
        label: z.string(),
        text: z.string(),
      })).optional(),
      correctAnswer: z.string().optional().nullable(),
      explanation: z.string().optional().nullable(),
      bookTitle: z.string().optional(),
      subjectName: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // 組合題目內容
      let questionBlock = `題目：${input.questionText}`;
      if (input.options && input.options.length > 0) {
        questionBlock += '\n\n選項：\n' + input.options.map(o => `(${o.label}) ${o.text}`).join('\n');
      }
      if (input.correctAnswer) {
        questionBlock += `\n\n正確答案：(${input.correctAnswer})`;
      }

      const systemPrompt = [
        `你是一位專業的考試輔導老師${input.subjectName ? `，專長科目：${input.subjectName}` : ''}${input.bookTitle ? `，目前教材：${input.bookTitle}` : ''}`,
        '請针對以下題目提供詳細的 AI 解題，格式要求：',
        '1. **解題思路**：逐步分析題目考驗的知識點',
        '2. **選項分析**：逐一說明每個選項為何對或錯（如有選項）',
        '3. **正確答案**：指出正確答案並說明原因',
        '4. **考點整理**：整理這道題目相關的重要考點，方便記憑',
        '請用繁體中文回答，內容詳細且清晰。',
        '【語言規定】回答全程使用繁體中文，嚴禁出現任何漢語拼音（如 zhū zhāng、xíng fǎ 等），若需標注讀音請用注音符號。',
      ].join('\n');

      const res = await invokeLLM({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: questionBlock },
        ],
      });

      const aiExplanation = res.choices[0]?.message?.content ?? '無法生成解題，請稍後再試。';
      return { explanation: aiExplanation };
    }),

  // 取得書本關聯的智能考卷列表
  getExamSets: protectedProcedure
    .input(z.object({
      bookId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { examSets } = await import('../../drizzle/schema');
      const rows = await db
        .select({
          id: examSets.id,
          title: examSets.title,
          description: examSets.description,
          yearRange: examSets.yearRange,
          sortOrder: examSets.sortOrder,
        })
        .from(examSets)
        .where(eq(examSets.smartBookId, input.bookId))
        .orderBy(asc(examSets.sortOrder));
      return rows;
    }),

  // 取得書本所屬類科的關聯考題來源列表（智能題庫 + 老師精選考題）
  getSubjectExamSourceList: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      sourceType: z.enum(['exam_set', 'ai_exam', 'real_exam', 'past_exam', 'kb_exam']).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { tutorSubjectBooks, tutorSubjectExamSources, aiGeneratedExams, aiQuestionSources, examSubjects } = await import('../../drizzle/schema');

      // 1. 透過 bookId 找到 subjectId
      const bookLinks = await db
        .select({ subjectId: tutorSubjectBooks.subjectId })
        .from(tutorSubjectBooks)
        .where(eq(tutorSubjectBooks.smartBookId, input.bookId));
      if (bookLinks.length === 0) return [];
      const subjectIds = bookLinks.map(b => b.subjectId);

      // 2. kb_exam：依類科名稱（category）查詢 knowledgeBasePdfs（type='exam'，已完成拆解）
      if (input.sourceType === 'kb_exam') {
        // 查詢 tags.linkedBookIds 包含此 bookId 的解題書
        // 使用 JSON_CONTAINS 或 LIKE 查詢（MySQL JSON 格式）
        const bookIdStr = String(input.bookId);
        const kbPdfs = await db
          .select({ id: knowledgeBasePdfs.id, title: knowledgeBasePdfs.title, extractedQuestionCount: knowledgeBasePdfs.extractedQuestionCount, tags: knowledgeBasePdfs.tags })
          .from(knowledgeBasePdfs)
          .where(and(
            eq(knowledgeBasePdfs.type, 'exam'),
            sql`${knowledgeBasePdfs.extractedQuestionCount} > 0`,
            sql`JSON_CONTAINS(JSON_EXTRACT(${knowledgeBasePdfs.tags}, '$.linkedBookIds'), CAST(${bookIdStr} AS JSON))`,
          ))
          .orderBy(asc(knowledgeBasePdfs.id));
        return kbPdfs.map(p => ({ id: p.id, sourceId: p.id, sourceType: 'kb_exam', title: p.title, totalQuestions: p.extractedQuestionCount ?? 0 }));
      }

      // 3. 取得類科關聯的考題來源（非 kb_exam）
      const conditions: any[] = [sql`${tutorSubjectExamSources.subjectId} IN (${subjectIds.join(',')})`];
      if (input.sourceType) conditions.push(eq(tutorSubjectExamSources.sourceType, input.sourceType));

      const sources = await db
        .select()
        .from(tutorSubjectExamSources)
        .where(and(...conditions))
        .orderBy(asc(tutorSubjectExamSources.sortOrder));

      // 4. 根據 sourceType 取得標題
      const result: Array<{ id: number; sourceId: number; sourceType: string; title: string; description?: string | null; totalQuestions?: number }> = [];
      for (const src of sources) {
        if (src.sourceType === 'exam_set') {
          const { learningMaterials } = await import('../../drizzle/schema');
          const [mat] = await db.select({ id: learningMaterials.id, title: learningMaterials.title })
            .from(learningMaterials).where(eq(learningMaterials.id, src.sourceId)).limit(1);
          if (mat) result.push({ id: src.id, sourceId: src.sourceId, sourceType: 'exam_set', title: mat.title });
        } else if (src.sourceType === 'ai_exam') {
          const [exam] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, description: aiGeneratedExams.description, totalQuestions: aiGeneratedExams.totalQuestions })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, src.sourceId)).limit(1);
          if (exam) result.push({ id: src.id, sourceId: src.sourceId, sourceType: 'ai_exam', title: exam.title, description: exam.description, totalQuestions: exam.totalQuestions });
        } else if (src.sourceType === 'real_exam') {
          // 精選模擬題 → aiGeneratedExams
          const [exam] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, description: aiGeneratedExams.description, totalQuestions: aiGeneratedExams.totalQuestions })
            .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, src.sourceId)).limit(1);
          if (exam) result.push({ id: src.id, sourceId: src.sourceId, sourceType: 'real_exam', title: exam.title, description: exam.description, totalQuestions: exam.totalQuestions });
        } else if (src.sourceType === 'past_exam') {
          const [subject] = await db.select({ id: examSubjects.id, name: examSubjects.name })
            .from(examSubjects).where(eq(examSubjects.id, src.sourceId)).limit(1);
          if (subject) result.push({ id: src.id, sourceId: src.sourceId, sourceType: 'past_exam', title: subject.name });
        }
      }
      return result;
    }),

  // 取得某考題來源的題目（智能題庫 / 老師精選考題）
  getSubjectExamSourceQuestions: protectedProcedure
    .input(z.object({
      sourceId: z.number(),
      sourceType: z.enum(['exam_set', 'ai_exam', 'real_exam', 'past_exam', 'kb_exam']),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { aiGeneratedExams, aiGeneratedQuestions, aiQuestionSources, realExamQuestions } = await import('../../drizzle/schema');
      const offset = (input.page - 1) * input.pageSize;

      if (input.sourceType === 'kb_exam') {
        // 老師精選題（knowledgeBasePdfs type=exam → questionBank）
        const [pdfInfo] = await db.select({ id: knowledgeBasePdfs.id, title: knowledgeBasePdfs.title, extractedQuestionCount: knowledgeBasePdfs.extractedQuestionCount })
          .from(knowledgeBasePdfs).where(eq(knowledgeBasePdfs.id, input.sourceId)).limit(1);
        if (!pdfInfo) throw new TRPCError({ code: 'NOT_FOUND', message: '資料不存在' });

        const [totalRow] = await db.select({ count: sql<number>`COUNT(*)` })
          .from(questionBank)
          .where(and(
            eq(questionBank.pdfId, input.sourceId),
            eq(questionBank.type, 'multiple_choice'),
            sql`${questionBank.status} != 'rejected'`,
          ));
        const total = Number(totalRow?.count ?? 0);

        const rows = await db.select()
          .from(questionBank)
          .where(and(
            eq(questionBank.pdfId, input.sourceId),
            eq(questionBank.type, 'multiple_choice'),
            sql`${questionBank.status} != 'rejected'`,
          ))
          .orderBy(asc(questionBank.id))
          .limit(input.pageSize).offset(offset);

        const questions = rows.map(r => {
          let parsedOptions: Array<{ label: string; text: string }> | null = null;
          try {
            const raw = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
              parsedOptions = Object.entries(raw).map(([k, v]) => ({ label: k, text: String(v) }));
            } else if (Array.isArray(raw)) {
              parsedOptions = (raw as any[]).map((o: any, i: number) => {
                if (typeof o === 'string') return { label: String.fromCharCode(65 + i), text: o };
                return { label: o.label ?? o.key ?? String.fromCharCode(65 + i), text: o.text ?? o.content ?? String(o) };
              });
            }
          } catch {}
          return {
            id: r.id,
            questionText: r.question,
            options: parsedOptions,
            correctAnswer: r.correctAnswer ?? null,
            explanation: r.explanation ?? r.questionAnalysis ?? null,
          };
        });
        return { title: pdfInfo.title, total, page: input.page, pageSize: input.pageSize, questions };

      } else if (input.sourceType === 'exam_set') {
        // 老師精選題（learning_materials.extractedQuestions JSON）
        const { learningMaterials } = await import('../../drizzle/schema');
        const [mat] = await db.select({ id: learningMaterials.id, title: learningMaterials.title, extractedQuestions: learningMaterials.extractedQuestions })
          .from(learningMaterials).where(eq(learningMaterials.id, input.sourceId)).limit(1);
        if (!mat) throw new TRPCError({ code: 'NOT_FOUND', message: '資料不存在' });

        let allQuestions: any[] = [];
        try {
          const raw = typeof mat.extractedQuestions === 'string' ? JSON.parse(mat.extractedQuestions) : mat.extractedQuestions;
          if (Array.isArray(raw)) allQuestions = raw;
        } catch {}

        const total = allQuestions.length;
        const sliced = allQuestions.slice(offset, offset + input.pageSize);
        const questions = sliced.map((q: any, idx: number) => {
          let parsedOptions: Array<{ label: string; text: string }> | null = null;
          if (q.options) {
            if (Array.isArray(q.options)) {
              // 純文字陣列（如 ["$120,000", "$102,000", ...]）自動加 A/B/C/D
              parsedOptions = q.options.map((o: any, i: number) => {
                if (typeof o === 'string') {
                  return { label: String.fromCharCode(65 + i), text: o };
                }
                return {
                  label: o.label ?? o.key ?? String.fromCharCode(65 + i),
                  text: o.text ?? o.content ?? String(o),
                };
              });
            } else if (typeof q.options === 'object') {
              parsedOptions = Object.entries(q.options).map(([k, v]) => ({ label: k, text: String(v) }));
            }
          }
          return {
            id: offset + idx + 1,
            questionText: q.question ?? q.questionText ?? q.stem ?? '',
            options: parsedOptions,
            correctAnswer: q.answer ?? q.correctAnswer ?? q.correct ?? null,
            // teacherSolution 優先作為解析，其次 explanation/analysis
            explanation: q.teacherSolution ?? q.explanation ?? q.analysis ?? null,
          };
        });
        return { title: mat.title, total, page: input.page, pageSize: input.pageSize, questions };

      } else if (input.sourceType === 'ai_exam') {
        // 智能題庫：aiGeneratedQuestions
        const [examInfo] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title })
          .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, input.sourceId)).limit(1);
        if (!examInfo) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });

        const [totalRow] = await db.select({ count: sql<number>`COUNT(*)` })
          .from(aiGeneratedQuestions)
          .where(and(eq(aiGeneratedQuestions.examId, input.sourceId), eq(aiGeneratedQuestions.questionType, 'multiple_choice')));
        const total = Number(totalRow?.count ?? 0);

        const rows = await db.select()
          .from(aiGeneratedQuestions)
          .where(and(eq(aiGeneratedQuestions.examId, input.sourceId), eq(aiGeneratedQuestions.questionType, 'multiple_choice')))
          .orderBy(asc(aiGeneratedQuestions.sortOrder))
          .limit(input.pageSize).offset(offset);

        const questions = rows.map(r => {
          let parsedOptions: Array<{ label: string; text: string }> | null = null;
          try {
            const raw = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
              parsedOptions = Object.entries(raw).map(([k, v]) => ({ label: k, text: String(v) }));
            } else if (Array.isArray(raw)) {
              parsedOptions = raw.map((o: any) => ({ label: o.label ?? o.key ?? '', text: o.text ?? '' }));
            }
          } catch {}
          return { id: r.id, questionText: r.question, options: parsedOptions, correctAnswer: r.correctAnswer, explanation: r.explanation };
        });
        return { title: examInfo.title, total, page: input.page, pageSize: input.pageSize, questions };

      } else if (input.sourceType === 'real_exam') {
        // 精選模擬題 → aiGeneratedExams / aiGeneratedQuestions
        const [examInfo] = await db.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title })
          .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, input.sourceId)).limit(1);
        if (!examInfo) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });

        const [totalRow] = await db.select({ count: sql<number>`COUNT(*)` })
          .from(aiGeneratedQuestions)
          .where(and(eq(aiGeneratedQuestions.examId, input.sourceId), eq(aiGeneratedQuestions.questionType, 'multiple_choice')));
        const total = Number(totalRow?.count ?? 0);

        const rows = await db.select()
          .from(aiGeneratedQuestions)
          .where(and(eq(aiGeneratedQuestions.examId, input.sourceId), eq(aiGeneratedQuestions.questionType, 'multiple_choice')))
          .orderBy(asc(aiGeneratedQuestions.sortOrder))
          .limit(input.pageSize).offset(offset);

        const questions = rows.map(r => {
          let parsedOptions: Array<{ label: string; text: string }> | null = null;
          try {
            const raw = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
              parsedOptions = Object.entries(raw).map(([k, v]) => ({ label: k, text: String(v) }));
            } else if (Array.isArray(raw)) {
              parsedOptions = raw.map((o: any) => ({ label: o.label ?? o.key ?? '', text: o.text ?? '' }));
            }
          } catch {}
          return { id: r.id, questionText: r.question, options: parsedOptions, correctAnswer: r.correctAnswer, explanation: r.explanation };
        });
        return { title: examInfo.title, total, page: input.page, pageSize: input.pageSize, questions };

      } else if (input.sourceType === 'past_exam') {
        // 歷屆考古題：examSubjects + examQuestions
        const { examSubjects, examQuestions } = await import('../../drizzle/schema');
        const [subjectInfo] = await db.select({ id: examSubjects.id, name: examSubjects.name })
          .from(examSubjects).where(eq(examSubjects.id, input.sourceId)).limit(1);
        if (!subjectInfo) throw new TRPCError({ code: 'NOT_FOUND', message: '考古題科目不存在' });

        const [totalRow] = await db.select({ count: sql<number>`COUNT(*)` })
          .from(examQuestions)
          .where(and(eq(examQuestions.subjectId, input.sourceId), sql`${examQuestions.status} = 'approved'`));
        const total = Number(totalRow?.count ?? 0);

        const rows = await db.select()
          .from(examQuestions)
          .where(and(eq(examQuestions.subjectId, input.sourceId), sql`${examQuestions.status} = 'approved'`))
          .orderBy(asc(examQuestions.year), asc(examQuestions.id))
          .limit(input.pageSize).offset(offset);

        const questions = rows.map(r => {
          let parsedOptions: Array<{ label: string; text: string }> | null = null;
          if (r.questionType === 'multiple_choice') {
            const opts: Array<{ label: string; text: string }> = [];
            if (r.optionA) opts.push({ label: 'A', text: r.optionA });
            if (r.optionB) opts.push({ label: 'B', text: r.optionB });
            if (r.optionC) opts.push({ label: 'C', text: r.optionC });
            if (r.optionD) opts.push({ label: 'D', text: r.optionD });
            if (opts.length > 0) parsedOptions = opts;
          }
          return {
            id: r.id,
            questionText: r.questionText,
            questionType: r.questionType, // 'multiple_choice' | 'essay'
            options: parsedOptions,
            correctAnswer: r.correctAnswer ?? null,
            explanation: r.explanation ?? r.questionAnalysis ?? null,
            year: r.year ?? null,
          };
        });
        return { title: subjectInfo.name, total, page: input.page, pageSize: input.pageSize, questions };
      }

      throw new TRPCError({ code: 'BAD_REQUEST', message: '不支援的來源類型' });
    }),

  // 取得某考卷的題目（含老師解答）
  getExamSetQuestions: protectedProcedure
    .input(z.object({
      examSetId: z.number(),
      page: z.number().default(1),
      pageSize: z.number().default(20),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const { examSetQuestions, examSets } = await import('../../drizzle/schema');
      const offset = (input.page - 1) * input.pageSize;

      // 確認考卷存在
      const [setInfo] = await db
        .select({ id: examSets.id, title: examSets.title, smartBookId: examSets.smartBookId })
        .from(examSets)
        .where(eq(examSets.id, input.examSetId))
        .limit(1);
      if (!setInfo) throw new TRPCError({ code: 'NOT_FOUND', message: '考卷不存在' });

      const [totalRow] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(examSetQuestions)
        .where(and(
          eq(examSetQuestions.examSetId, input.examSetId),
          eq(examSetQuestions.questionType, 'choice'),
        ));
      const total = Number(totalRow?.count ?? 0);

      const rows = await db
        .select({
          id: examSetQuestions.id,
          questionNo: examSetQuestions.questionNo,
          questionText: examSetQuestions.questionText,
          options: examSetQuestions.options,
          answerText: examSetQuestions.answerText,
          explanation: examSetQuestions.explanation,
          sourceYear: examSetQuestions.sourceYear,
          sourceExam: examSetQuestions.sourceExam,
          hasAnswer: examSetQuestions.hasAnswer,
        })
        .from(examSetQuestions)
        .where(and(
          eq(examSetQuestions.examSetId, input.examSetId),
          eq(examSetQuestions.questionType, 'choice'),
        ))
        .orderBy(asc(examSetQuestions.sortOrder))
        .limit(input.pageSize)
        .offset(offset);

      const questions = rows.map(r => {
        let parsedOptions: Array<{ label: string; text: string }> | null = null;
        try {
          const raw = typeof r.options === 'string' ? JSON.parse(r.options) : r.options;
          if (Array.isArray(raw)) {
            parsedOptions = raw.map((o: any) => ({
              label: o.label ?? o.key ?? '',
              text: o.text ?? '',
            }));
          }
        } catch {}
        return {
          id: r.id,
          questionNo: r.questionNo,
          questionText: r.questionText,
          options: parsedOptions,
          answerText: r.answerText,   // 老師解答（正確答案）
          explanation: r.explanation, // 老師詳解
          sourceYear: r.sourceYear,
          sourceExam: r.sourceExam,
          hasAnswer: r.hasAnswer,
        };
      });

      return {
        examSetTitle: setInfo.title,
        total,
        page: input.page,
        pageSize: input.pageSize,
        questions,
      };
    }),

  /** 隨機取得 4 個知識點作為首頁推薦問題（直接展示知識點內容，不需 AI） */
  getRandomLessonPoints: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const { lessonPoints: lpTable, smartBookChapters: sbChapters } = await import("../../drizzle/schema");
      const all = await db
        .select({ id: lpTable.id, question: lpTable.question, explanation: lpTable.explanation, chapterId: lpTable.chapterId })
        .from(lpTable)
        .innerJoin(sbChapters, eq(lpTable.chapterId, sbChapters.id))
        .where(and(eq(lpTable.bookId, input.bookId), eq(lpTable.isPublished, 1)))
        .limit(100);
      if (all.length === 0) return [];
      const shuffled = [...all].sort(() => Math.random() - 0.5);
      return shuffled.slice(0, 4).map(lp => ({
        id: lp.id,
        question: lp.question,
        explanation: lp.explanation,
        chapterId: lp.chapterId,
      }));
    }),

  /** 取得單一知識點內容 */
  getLessonPointById: protectedProcedure
    .input(z.object({ lessonPointId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { lessonPoints: lpTable } = await import('../../drizzle/schema');
      const [lp] = await db
        .select({ id: lpTable.id, question: lpTable.question, explanation: lpTable.explanation, hint: lpTable.hint, sourcePage: lpTable.sourcePage })
        .from(lpTable)
        .where(eq(lpTable.id, input.lessonPointId));
      if (!lp) throw new TRPCError({ code: 'NOT_FOUND' });
      return lp;
    }),

  /** 取得書本全部知識點，按章節分組 */
  getLessonPointsByBook: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const { lessonPoints: lpTable, smartBookChapters } = await import('../../drizzle/schema');
      const rows = await db
        .select({
          id: lpTable.id,
          question: lpTable.question,
          explanation: lpTable.explanation,
          hint: lpTable.hint,
          sourcePage: lpTable.sourcePage,
          chapterId: lpTable.chapterId,
          chapterTitle: smartBookChapters.title,
          chapterSortOrder: smartBookChapters.sortOrder,
          parentChapterId: smartBookChapters.parentChapterId,
          sortOrder: lpTable.sortOrder,
        })
        .from(lpTable)
        .innerJoin(smartBookChapters, eq(lpTable.chapterId, smartBookChapters.id))
        .where(and(eq(lpTable.bookId, input.bookId), eq(lpTable.isPublished, 1), eq(lpTable.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder), asc(lpTable.sortOrder));

      // 按章節分組（innerJoin 已自動過濾孤兒知識點）
      const grouped: Record<string, { chapterId: number | null; chapterTitle: string; parentChapterId: number | null; chapterSortOrder: number | null; points: typeof rows }> = {};
      for (const row of rows) {
        const key = row.chapterId != null ? String(row.chapterId) : '__no_chapter__';
        if (!grouped[key]) {
          grouped[key] = { chapterId: row.chapterId, chapterTitle: row.chapterTitle ?? '其他知識點', parentChapterId: row.parentChapterId ?? null, chapterSortOrder: row.chapterSortOrder ?? null, points: [] };
        }
        grouped[key].points.push(row);
      }
      return Object.values(grouped);
    }),

  // ─── 通用練習題錯題本 ───────────────────────────────────────────────────────
  /** 加入錯題本（手動加入，不需答題） */
  addToWrongBook: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam']),
      bookId: z.number().optional(),
      questionText: z.string().optional(),
      chapterName: z.string().optional(),
      correctAnswer: z.string().optional(),
      userAnswer: z.string().optional(),
      options: z.array(z.object({ label: z.string(), text: z.string() })).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const now = Date.now();
      const [existing] = await db.select().from(practiceWrongBook)
        .where(and(
          eq(practiceWrongBook.userId, ctx.user.id),
          eq(practiceWrongBook.questionId, input.questionId),
          eq(practiceWrongBook.sourceType, input.sourceType),
        ));
      if (existing) {
        if (existing.isResolved) {
          // 已掌握的重新加回
          await db.update(practiceWrongBook)
            .set({
              isResolved: 0, resolvedAt: null,
              wrongCount: existing.wrongCount + 1,
              userAnswer: input.userAnswer ?? existing.userAnswer,
              options: input.options ? JSON.stringify(input.options) : existing.options,
              updatedAt: now,
            })
            .where(eq(practiceWrongBook.id, existing.id));
        } else {
          // 已存在且未掌握，更新作答和選項
          await db.update(practiceWrongBook)
            .set({
              wrongCount: existing.wrongCount + 1,
              userAnswer: input.userAnswer ?? existing.userAnswer,
              options: input.options ? JSON.stringify(input.options) : existing.options,
              updatedAt: now,
            })
            .where(eq(practiceWrongBook.id, existing.id));
        }
        return { success: true, alreadyExists: true };
      }
      await db.insert(practiceWrongBook).values({
        userId: ctx.user.id,
        questionId: input.questionId,
        sourceType: input.sourceType,
        bookId: input.bookId ?? null,
        questionText: input.questionText ?? null,
        chapterName: input.chapterName ?? null,
        correctAnswer: input.correctAnswer ?? null,
        userAnswer: input.userAnswer ?? null,
        options: input.options ? JSON.stringify(input.options) : null,
        wrongCount: 1,
        isResolved: 0,
        createdAt: now,
        updatedAt: now,
      });
      return { success: true, alreadyExists: false };
    }),

  /** 取得我的錯題本 */
  getMyWrongBook: protectedProcedure
    .input(z.object({
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam', 'all']).default('all'),
      includeResolved: z.boolean().default(false),
      bookId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions: any[] = [eq(practiceWrongBook.userId, ctx.user.id)];
      if (!input.includeResolved) conditions.push(eq(practiceWrongBook.isResolved, 0));
      if (input.sourceType !== 'all') conditions.push(eq(practiceWrongBook.sourceType, input.sourceType));
      if (input.bookId) conditions.push(eq(practiceWrongBook.bookId, input.bookId));
      return db.select().from(practiceWrongBook)
        .where(and(...conditions))
        .orderBy(desc(practiceWrongBook.updatedAt));
    }),

  /** 標記為已掌握 */
  resolveWrongBook: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam']),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(practiceWrongBook)
        .set({ isResolved: 1, resolvedAt: Date.now(), updatedAt: Date.now() })
        .where(and(
          eq(practiceWrongBook.userId, ctx.user.id),
          eq(practiceWrongBook.questionId, input.questionId),
          eq(practiceWrongBook.sourceType, input.sourceType),
        ));
      return { success: true };
    }),

  /** 更新錯題本筆記 */
  updateWrongBookNote: protectedProcedure
    .input(z.object({
      id: z.number(),
      note: z.string().max(2000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(practiceWrongBook)
        .set({ note: input.note, updatedAt: Date.now() })
        .where(and(
          eq(practiceWrongBook.id, input.id),
          eq(practiceWrongBook.userId, ctx.user.id),
        ));
      return { success: true };
    }),

  /** 檢查某題是否在錯題本中 */
  checkWrongBook: protectedProcedure
    .input(z.object({
      questionIds: z.array(z.number()),
      sourceType: z.enum(['exam_set', 'real_exam', 'ai_exam']),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const records = await db.select({ questionId: practiceWrongBook.questionId, isResolved: practiceWrongBook.isResolved })
        .from(practiceWrongBook)
        .where(and(
          eq(practiceWrongBook.userId, ctx.user.id),
          inArrayDrizzle(practiceWrongBook.questionId, input.questionIds),
          eq(practiceWrongBook.sourceType, input.sourceType),
        ));
      return records;
    }),

  /** 模擬考試：隨機取題（支援章節篩選、指定題數） */
  getMockExamQuestions: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(), // null = 全部章節
      count: z.number().min(1).max(100).default(10),
      sourceBookId: z.number().optional(), // 指定考古題書本 ID（不傳則用書本本身）
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

      // 從 exam_source_questions 讀取已審核通過的考古題，隨機抄題
      // sourceBookId 傳入時：從考古題書本抄題（需檢查關聯表 + 排除表）
      // sourceBookId 未傳入：從書本本身的考古題抄題
      let targetBookId: number;
      let excludedQuestionIds: number[] = [];

      if (input.sourceBookId) {
        // 檢查關聯是否存在
        const link = await db
          .select({ id: examSourceBookLinks.id })
          .from(examSourceBookLinks)
          .where(and(
            eq(examSourceBookLinks.sourceBookId, input.sourceBookId),
            eq(examSourceBookLinks.targetBookId, input.bookId),
          ))
          .limit(1);
        if (link.length === 0) return { questions: [], total: 0 };

        // 檢查排除的題目
        const excludes = await db
          .select({ questionId: examSourceQuestionExcludes.questionId })
          .from(examSourceQuestionExcludes)
          .where(eq(examSourceQuestionExcludes.linkId, link[0].id));
        excludedQuestionIds = excludes.map(e => e.questionId);
        targetBookId = input.sourceBookId;
      } else {
        targetBookId = input.bookId;
      }

      const conditions: SQL[] = [
        eq(examSourceQuestions.bookId, targetBookId),
        eq(examSourceQuestions.status, 'approved'),
      ];
      if (input.chapterId && !input.sourceBookId) {
        // 考古題書本不支援章節範圍限制
        conditions.push(eq(examSourceQuestions.chapterId, input.chapterId));
      }
      if (excludedQuestionIds.length > 0) {
        conditions.push(notInArray(examSourceQuestions.id, excludedQuestionIds));
      }

      const allRows = await db
        .select({
          id: examSourceQuestions.id,
          chapterId: examSourceQuestions.chapterId,
          question: examSourceQuestions.question,
          options: examSourceQuestions.options,
          correctIndex: examSourceQuestions.correctIndex,
          explanation: examSourceQuestions.explanation,
          sourceLabel: examSourceQuestions.sourceLabel,
          examName: examSourceQuestions.examName,
        })
        .from(examSourceQuestions)
        .where(and(...conditions));

      if (allRows.length === 0) return { questions: [], total: 0 };

      // 隨機打亂並取指定題數
      const shuffled = [...allRows].sort(() => Math.random() - 0.5);
      const selected = shuffled.slice(0, Math.min(input.count, shuffled.length));

      const questions = selected.map(r => {
        let opts: string[] = [];
        try { opts = typeof r.options === 'string' ? JSON.parse(r.options) : (r.options as string[]); } catch {}
        const parsedOptions = opts.map((text, idx) => ({
          label: String.fromCharCode(65 + idx),
          text,
        }));
        const correctLabel = String.fromCharCode(65 + r.correctIndex);
        return {
          id: r.id,
          chapterId: r.chapterId,
          chapterTitle: r.sourceLabel ?? r.examName ?? '考古題',
          question: r.question,
          options: parsedOptions,
          correctAnswer: correctLabel,
          correctIndex: r.correctIndex,
          hint: r.explanation ?? null,
          difficulty: 'medium',
        };
      });

      return { questions, total: allRows.length };
    }),

  // 儲存書本最後閱讀頁數
  saveLastPage: protectedProcedure
    .input(z.object({ bookId: z.number(), page: z.number().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const existing = await db.select({ id: smartBookProgress.id })
        .from(smartBookProgress)
        .where(and(
          eq(smartBookProgress.bookId, input.bookId),
          eq(smartBookProgress.userId, ctx.user.id),
          eq(smartBookProgress.chapterId, 0)
        ))
        .limit(1);
      if (existing.length > 0) {
        await db.update(smartBookProgress)
          .set({ lastPage: input.page })
          .where(eq(smartBookProgress.id, existing[0].id));
      } else {
        await db.insert(smartBookProgress).values({
          bookId: input.bookId,
          userId: ctx.user.id,
          chapterId: 0,
          progressPercent: 0,
          lastPage: input.page,
        });
      }
      return { success: true };
    }),

  // 取得書本最後閱讀頁數
  getLastPage: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { lastPage: 1 };
      const rows = await db.select({ lastPage: smartBookProgress.lastPage })
        .from(smartBookProgress)
        .where(and(
          eq(smartBookProgress.bookId, input.bookId),
          eq(smartBookProgress.userId, ctx.user.id),
          eq(smartBookProgress.chapterId, 0)
        ))
        .limit(1);
      return { lastPage: rows[0]?.lastPage ?? 1 };
    }),
  /** 取得章節申論題（學生端） */
  getChapterEssayQuestions: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = input.chapterId
        ? and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId))
        : eq(smartBookEssayQuestions.bookId, input.bookId);
      const questions = await db
        .select()
        .from(smartBookEssayQuestions)
        .where(conditions)
        .orderBy(asc(smartBookEssayQuestions.chapterId), asc(smartBookEssayQuestions.id));
      return questions;
    }),
  /** AI 答案比較分析 */
  compareAiAnswers: protectedProcedure
    .input(z.object({
      answers: z.string(),
      standardAnswer: z.string().optional(), // 標準答案（選擇題選項或申論題文字）
      questionText: z.string().optional(),   // 題目文字（截圖 OCR 辨識結果）
    }))
    .mutation(async ({ ctx, input }) => {
      const { invokeLLM } = await import('../_core/llm');
      const hasStandardAnswer = !!(input.standardAnswer && /^[ABCDE]$/.test(input.standardAnswer.trim()));
      const standardAnswerLetter = hasStandardAnswer ? input.standardAnswer!.trim().toUpperCase() : null;

      // 組合 prompt
      let userPrompt = `以下是同一個問題，來自不同 AI 的回答：\n\n${input.answers}`;
      if (input.questionText) {
        userPrompt = `【題目（含選項）】\n${input.questionText}\n\n${userPrompt}`;
      }
      if (hasStandardAnswer) {
        userPrompt += `\n\n【標準答案】：${standardAnswerLetter}`;
      }

      // 根據是否有標準答案切換不同的分析模式
      const systemPrompt = hasStandardAnswer
        ? `請用繁體中文簡潔回覆，直接輸出分析內容，不要有開頭宣告語，不要重複題目內容。

選擇題分析格式（對照標準答案）：
對每個 AI 分別列出：
【AI名稱】
1. 答案：（說明該 AI 給出的選項是哪個）
2. 正確性：✅ 正確 / ❌ 錯誤（對照標準答案 ${standardAnswerLetter} 判斷）
3. 補充說明：（若有重要補充則列出，否則寫「無」）

**結論：**標準答案是 ${standardAnswerLetter}，一句話總結哪些 AI 答對、哪些答錯。`
        : `請用繁體中文簡潔回覆，直接輸出分析內容，不要有開頭宣告語，不要重複題目內容。

分析格式：
對每個 AI 分別列出：
【AI名稱】
1. 回答完整性：（是否涵蓋重點）
2. 與其他 AI 的一致性：（說明與其他 AI 的回答是否一致，若有矛盾請指出）
3. 表達清晰度：（說明是否清晰易應）

**結論：**一句話總結哪家 AI 的回答最完整，如有矛盾請指出应注意的差異。`;

      const response = await invokeLLM({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });
      const content = response?.choices?.[0]?.message?.content ?? '無法取得分析結果';
      return content;
    }),
});
// ==================== 後台問答記錄 ====================
export const tutorAdminRecordsRouter = router({
  // 取得所有問答記錄
  getAll: protectedProcedure
    .input(
      z.object({
        page: z.number().default(1),
        pageSize: z.number().default(20),
        bookId: z.number().optional(),
        subjectId: z.number().optional(),
        search: z.string().optional(), // email 或暱稱
        bookSearch: z.string().optional(), // 書本名稱
        dateFrom: z.number().optional(), // Unix ms
        dateTo: z.number().optional(), // Unix ms
      })
    )
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { users, smartBooks } = await import("../../drizzle/schema");
      const offset = (input.page - 1) * input.pageSize;

      const conditions = [eq(tutorChatMessages.role, "user")];
      if (input.bookId) {
        conditions.push(
          sql`${tutorChatMessages.sessionId} IN (
            SELECT id FROM tutor_chat_sessions WHERE smart_book_id = ${input.bookId}
          )`
        );
      }
      if (input.search && input.search.trim()) {
        const keyword = `%${input.search.trim()}%`;
        conditions.push(
          sql`(${users.name} LIKE ${keyword} OR ${users.email} LIKE ${keyword})`
        );
      }
      if (input.bookSearch && input.bookSearch.trim()) {
        const bookKeyword = `%${input.bookSearch.trim()}%`;
        conditions.push(sql`${smartBooks.title} LIKE ${bookKeyword}`);
      }
      if (input.dateFrom) {
        conditions.push(sql`${tutorChatMessages.createdAt} >= ${input.dateFrom}`);
      }
      if (input.dateTo) {
        conditions.push(sql`${tutorChatMessages.createdAt} <= ${input.dateTo}`);
      }

      const rows = await db
        .select({
          messageId: tutorChatMessages.id,
          sessionId: tutorChatMessages.sessionId,
          question: tutorChatMessages.content,
          createdAt: tutorChatMessages.createdAt,
          userId: tutorChatMessages.userId,
          userName: users.name,
          userEmail: users.email,
          bookId: tutorChatSessions.smartBookId,
          bookTitle: smartBooks.title,
          isHidden: tutorChatSessions.isHiddenByUser, // 學生是否已隱藏
        })
        .from(tutorChatMessages)
        .leftJoin(tutorChatSessions, eq(tutorChatMessages.sessionId, tutorChatSessions.id))
        .leftJoin(smartBooks, eq(tutorChatSessions.smartBookId, smartBooks.id))
        .leftJoin(users, eq(tutorChatMessages.userId, users.id))
        .where(and(...conditions))
        .orderBy(desc(tutorChatMessages.createdAt))
        .limit(input.pageSize)
        .offset(offset);

      return rows;
    }),

  // 取得某個 session 的完整對話
  getSessionDetail: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { users, smartBooks } = await import("../../drizzle/schema");

      const [session] = await db
        .select({
          id: tutorChatSessions.id,
          title: tutorChatSessions.title,
          userId: tutorChatSessions.userId,
          userName: users.name,
          bookTitle: smartBooks.title,
          isHiddenByUser: tutorChatSessions.isHiddenByUser,
          createdAt: tutorChatSessions.createdAt,
        })
        .from(tutorChatSessions)
        .leftJoin(users, eq(tutorChatSessions.userId, users.id))
        .leftJoin(smartBooks, eq(tutorChatSessions.smartBookId, smartBooks.id))
        .where(eq(tutorChatSessions.id, input.sessionId))
        .limit(1);

      if (!session) throw new TRPCError({ code: "NOT_FOUND" });

      const messages = await db
        .select()
        .from(tutorChatMessages)
        .where(eq(tutorChatMessages.sessionId, input.sessionId))
        .orderBy(asc(tutorChatMessages.createdAt));

      return { ...session, messages };
    }),

  // 取得某個問題的 AI 回答
  getAnswer: protectedProcedure
    .input(z.object({ sessionId: z.number(), questionCreatedAt: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 找問題之後的第一個 AI 回答
      const [answer] = await db
        .select()
        .from(tutorChatMessages)
        .where(
          and(
            eq(tutorChatMessages.sessionId, input.sessionId),
            eq(tutorChatMessages.role, "assistant"),
            sql`${tutorChatMessages.createdAt} > ${input.questionCreatedAt}`
          )
        )
        .orderBy(asc(tutorChatMessages.createdAt))
        .limit(1);
      return answer ?? null;
    }),

  // 老師補充答案
  addTeacherNote: protectedProcedure
    .input(
      z.object({
        messageId: z.number(),
        teacherNote: z.string().optional(),
        teacherImages: z.array(z.string()).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(tutorChatMessages)
        .set({
          teacherNote: input.teacherNote ?? null,
          teacherImages: input.teacherImages ?? null,
          teacherNoteAt: Date.now(),
        })
        .where(eq(tutorChatMessages.id, input.messageId));
      return { success: true };
    }),

  // 標記 AI 正確率
  markAccuracy: protectedProcedure
    .input(
      z.object({
        messageId: z.number(),
        accuracy: z.enum(["correct", "incorrect", "partial"]),
        note: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(tutorChatMessages)
        .set({
          aiAccuracy: input.accuracy,
          aiAccuracyNote: input.note ?? null,
        })
        .where(eq(tutorChatMessages.id, input.messageId));
      return { success: true };
    }),

  // AI 問題分類統計
  getQuestionStats: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      search: z.string().optional(),
      bookSearch: z.string().optional(),
      sampleSize: z.number().default(200),
      dateFrom: z.number().optional(),
      dateTo: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { users, smartBooks } = await import("../../drizzle/schema");
      const { invokeLLM } = await import("../_core/llm");

      // 取得最近的問題樣本
      const conditions: any[] = [eq(tutorChatMessages.role, "user")];
      if (input.bookId) {
        conditions.push(sql`${tutorChatMessages.sessionId} IN (SELECT id FROM tutor_chat_sessions WHERE smart_book_id = ${input.bookId})`);
      }
      if (input.search?.trim()) {
        const kw = `%${input.search.trim()}%`;
        conditions.push(sql`(${users.name} LIKE ${kw} OR ${users.email} LIKE ${kw})`);
      }
      if (input.bookSearch?.trim()) {
        const bkw = `%${input.bookSearch.trim()}%`;
        conditions.push(sql`${smartBooks.title} LIKE ${bkw}`);
      }
      if (input.dateFrom) {
        conditions.push(sql`${tutorChatMessages.createdAt} >= ${input.dateFrom}`);
      }
      if (input.dateTo) {
        conditions.push(sql`${tutorChatMessages.createdAt} <= ${input.dateTo}`);
      }

      const rows = await db
        .select({ question: tutorChatMessages.content, bookTitle: smartBooks.title })
        .from(tutorChatMessages)
        .leftJoin(tutorChatSessions, eq(tutorChatMessages.sessionId, tutorChatSessions.id))
        .leftJoin(smartBooks, eq(tutorChatSessions.smartBookId, smartBooks.id))
        .leftJoin(users, eq(tutorChatMessages.userId, users.id))
        .where(and(...conditions))
        .orderBy(desc(tutorChatMessages.createdAt))
        .limit(input.sampleSize);

      if (rows.length === 0) return { categories: [], total: 0 };

      const questionList = rows.map((r, i) => `${i + 1}. ${(r.question ?? "").slice(0, 100)}`).join("\n");

      const response = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一個教育數據分析師。請將以下學生提問分類成 5-8 個有意義的主題類別（例如：概念理解、解題技巧、考試準備、記憶方法、實務應用等）。
請以 JSON 格式回傳，格式為：{"categories": [{"name": "類別名稱", "count": 數量, "examples": ["例題1", "例題2"]}]}
只回傳 JSON，不要其他說明。`,
          },
          {
            role: "user",
            content: `以下是 ${rows.length} 筆學生提問，請分析並分類：\n\n${questionList}`,
          },
        ],
        response_format: { type: "json_object" },
      });

      try {
        const content = response.choices[0]?.message?.content ?? "{}";
        const parsed = JSON.parse(content);
        return { categories: parsed.categories ?? [], total: rows.length };
      } catch {
        return { categories: [], total: rows.length };
      }
    }),

  // 全量匯出（依篩選條件，最多 5000 筆）
  exportAll: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      search: z.string().optional(),
      bookSearch: z.string().optional(),
      dateFrom: z.number().optional(),
      dateTo: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { users, smartBooks } = await import("../../drizzle/schema");

      const conditions: any[] = [eq(tutorChatMessages.role, "user")];
      if (input.bookId) {
        conditions.push(sql`${tutorChatMessages.sessionId} IN (SELECT id FROM tutor_chat_sessions WHERE smart_book_id = ${input.bookId})`);
      }
      if (input.search?.trim()) {
        const kw = `%${input.search.trim()}%`;
        conditions.push(sql`(${users.name} LIKE ${kw} OR ${users.email} LIKE ${kw})`);
      }
      if (input.bookSearch?.trim()) {
        const bkw = `%${input.bookSearch.trim()}%`;
        conditions.push(sql`${smartBooks.title} LIKE ${bkw}`);
      }
      if (input.dateFrom) {
        conditions.push(sql`${tutorChatMessages.createdAt} >= ${input.dateFrom}`);
      }
      if (input.dateTo) {
        conditions.push(sql`${tutorChatMessages.createdAt} <= ${input.dateTo}`);
      }

      return db
        .select({
          messageId: tutorChatMessages.id,
          sessionId: tutorChatMessages.sessionId,
          question: tutorChatMessages.content,
          createdAt: tutorChatMessages.createdAt,
          userName: users.name,
          userEmail: users.email,
          bookTitle: smartBooks.title,
          isHidden: tutorChatSessions.isHiddenByUser,
        })
        .from(tutorChatMessages)
        .leftJoin(tutorChatSessions, eq(tutorChatMessages.sessionId, tutorChatSessions.id))
        .leftJoin(smartBooks, eq(tutorChatSessions.smartBookId, smartBooks.id))
        .leftJoin(users, eq(tutorChatMessages.userId, users.id))
        .where(and(...conditions))
        .orderBy(desc(tutorChatMessages.createdAt))
        .limit(5000);
    }),

  // 個人學生提問統計
  getUserStats: protectedProcedure
    .input(z.object({
      userId: z.number(),
      dateFrom: z.number().optional(),
      dateTo: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { users, smartBooks } = await import("../../drizzle/schema");
      const { invokeLLM } = await import("../_core/llm");

      const conditions: any[] = [
        eq(tutorChatMessages.role, "user"),
        eq(tutorChatMessages.userId, input.userId),
      ];
      if (input.dateFrom) conditions.push(sql`${tutorChatMessages.createdAt} >= ${input.dateFrom}`);
      if (input.dateTo) conditions.push(sql`${tutorChatMessages.createdAt} <= ${input.dateTo}`);

      const [userInfo] = await db.select({ name: users.name, email: users.email })
        .from(users).where(eq(users.id, input.userId)).limit(1);

      const allQuestions = await db
        .select({
          question: tutorChatMessages.content,
          createdAt: tutorChatMessages.createdAt,
          bookTitle: smartBooks.title,
        })
        .from(tutorChatMessages)
        .leftJoin(tutorChatSessions, eq(tutorChatMessages.sessionId, tutorChatSessions.id))
        .leftJoin(smartBooks, eq(tutorChatSessions.smartBookId, smartBooks.id))
        .where(and(...conditions))
        .orderBy(desc(tutorChatMessages.createdAt))
        .limit(300);

      if (allQuestions.length === 0) {
        return { userInfo, totalQuestions: 0, recentActiveAt: null, bookStats: [], categories: [] };
      }

      // 最近活躍時間
      const recentActiveAt = allQuestions[0]?.createdAt ?? null;

      // 書本使用統計
      const bookMap = new Map<string, number>();
      for (const q of allQuestions) {
        const title = q.bookTitle ?? "未知書本";
        bookMap.set(title, (bookMap.get(title) ?? 0) + 1);
      }
      const bookStats = Array.from(bookMap.entries())
        .map(([title, count]) => ({ title, count }))
        .sort((a, b) => b.count - a.count);

      // AI 分類（取前 100 筆）
      const sample = allQuestions.slice(0, 100);
      const questionList = sample.map((r, i) => `${i + 1}. ${(r.question ?? "").slice(0, 80)}`).join("\n");
      let categories: { name: string; count: number }[] = [];
      try {
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是教育分析師。請將以下學生提問分類成 3-6 個主題類別。
回傳 JSON：{"categories": [{"name": "類別", "count": 數量}]}。只回傳 JSON。`,
            },
            { role: "user", content: `以下是 ${sample.length} 筆提問：\n\n${questionList}` },
          ],
          response_format: { type: "json_object" },
        });
        const parsed = JSON.parse(response.choices[0]?.message?.content ?? "{}");
        categories = parsed.categories ?? [];
      } catch { /* ignore */ }

      return {
        userInfo,
        totalQuestions: allQuestions.length,
        recentActiveAt,
        bookStats,
        categories,
      };
    }),
});

// ==================== 學習筆記本（收藏 AI 回覆）====================
export const savedNotesRouter = router({
  // 收藏一則 AI 回覆
  save: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      chapterId: z.number().nullable().optional(),
      title: z.string().max(255).optional(),
      question: z.string().optional(),
      content: z.string(),
      subjectName: z.string().max(100).optional(),
      folderName: z.string().max(100).optional(),
      aiSource: z.enum(['chatgpt', 'google_ai', 'gemini', 'claude', 'perplexity', 'grok', 'deepseek', 'kimi', 'doubao', 'meta', 'google_search', 'copilot', 'other']).nullable().optional(),
      pdfPage: z.number().optional(),
      groupId: z.string().max(64).optional(),
      groupName: z.string().max(200).optional(),
      noteType: z.enum(['ai_answer', 'compare']).optional(),
      questionText: z.string().optional(),
      standardAnswer: z.string().max(50).optional(),
      compareResult: z.string().optional(),
      examTag: z.string().max(100).optional(), // 考古題分類標籤
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 自動標題：取問題前 30 字
      const autoTitle = input.title || (input.question ? input.question.slice(0, 30) : "筆記");
      // 若指定了資料夾，自動建立佔位記錄（若不存在）
      if (input.folderName) {
        const [existing] = await db.select({ id: smartBookSavedMessages.id })
          .from(smartBookSavedMessages)
          .where(and(
            eq(smartBookSavedMessages.userId, ctx.user.id),
            eq(smartBookSavedMessages.folderName, input.folderName),
            eq(smartBookSavedMessages.content, '__folder_placeholder__'),
          ))
          .limit(1);
        if (!existing) {
          await db.insert(smartBookSavedMessages).values({
            bookId: input.bookId,
            userId: ctx.user.id,
            title: `「${input.folderName}」資料夾`,
            question: null,
            content: '__folder_placeholder__',
            subjectName: null,
            folderName: input.folderName,
          } as any);
        }
      }
      const [insertResult] = await db.insert(smartBookSavedMessages).values({
        userId: ctx.user.id,
        bookId: input.bookId ?? null,
        chapterId: input.chapterId ?? null,
        title: autoTitle,
        question: input.question ?? null,
        content: input.content,
        subjectName: input.subjectName ?? null,
        folderName: input.folderName ?? null,
        aiSource: input.aiSource ?? null,
        pdfPage: input.pdfPage ?? null,
        groupId: input.groupId ?? null,
        groupName: input.groupName ?? null,
        noteType: input.noteType ?? null,
        questionText: input.questionText ?? null,
        standardAnswer: input.standardAnswer ?? null,
        compareResult: input.compareResult ?? null,
        examTag: input.examTag ?? null,
      } as any);
      return { success: true, insertId: (insertResult as any)?.insertId };
    }),

  // 儲存前偵測是否有相同內容的筆記（標題不同但 content 相同）
  checkDuplicate: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      content: z.string(),
      folderName: z.string().max(100).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 比對 content 前 500 字（避免超長文字比對慢）
      const contentSnippet = input.content.slice(0, 500);
      const conditions = [
        eq(smartBookSavedMessages.userId, ctx.user.id),
        eq(smartBookSavedMessages.bookId, input.bookId),
        sql`LEFT(${smartBookSavedMessages.content}, 500) = ${contentSnippet}`,
        sql`(${smartBookSavedMessages.content} != '__folder_placeholder__')`,
      ];
      if (input.folderName) {
        conditions.push(eq(smartBookSavedMessages.folderName, input.folderName));
      }
      const [existing] = await db.select({
        id: smartBookSavedMessages.id,
        title: smartBookSavedMessages.title,
        createdAt: smartBookSavedMessages.createdAt,
      })
        .from(smartBookSavedMessages)
        .where(and(...conditions))
        .orderBy(desc(smartBookSavedMessages.createdAt))
        .limit(1);
      return existing ? { duplicate: true, existingId: existing.id, existingTitle: existing.title } : { duplicate: false };
    }),

  // 覆蓋既有筆記（更新標題）
  overwrite: protectedProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().max(255),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.update(smartBookSavedMessages)
        .set({ title: input.title })
        .where(and(
          eq(smartBookSavedMessages.id, input.id),
          eq(smartBookSavedMessages.userId, ctx.user.id),
        ));
      return { success: true };
    }),

  // 取得筆記列表（可按書本/關鍵字篩選）
  list: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      keyword: z.string().optional(),
      subjectName: z.string().optional(),
      folderName: z.string().nullable().optional(), // null = 未分類，不傳 = 全部
      examTag: z.string().nullable().optional(), // 考古題標籤篩選
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(50).default(20),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = [eq(smartBookSavedMessages.userId, ctx.user.id)];
      // 排除資料夾佔位記錄
      conditions.push(sql`(${smartBookSavedMessages.content} IS NULL OR ${smartBookSavedMessages.content} != '__folder_placeholder__')`);
      if (input.bookId) conditions.push(eq(smartBookSavedMessages.bookId, input.bookId));
      if (input.subjectName) conditions.push(eq(smartBookSavedMessages.subjectName, input.subjectName));
      if (input.folderName === null) {
        conditions.push(sql`folder_name IS NULL`);
        // 未分類時排除比較分析的 ai_answer 筆記
        conditions.push(sql`(note_type IS NULL OR note_type != 'ai_answer')`);
      } else if (input.folderName !== undefined) {
        conditions.push(sql`folder_name = ${input.folderName}`);
        // 比較分析資料夾：只顯示 compare 類型（作為群組代表），隱藏 ai_answer 個別回答
        if (input.folderName === '比較分析') {
          conditions.push(sql`(note_type = 'compare' OR note_type IS NULL)`);
        } else {
          // 其他資料夾也排除 ai_answer（避免污染其他資料夾）
          conditions.push(sql`(note_type IS NULL OR note_type != 'ai_answer')`);
        }
      } else {
        // 全部：排除 ai_answer（避免污染全部列表）
        conditions.push(sql`(note_type IS NULL OR note_type != 'ai_answer')`);
      }
      // examTag 篩選
      if (input.examTag !== undefined) {
        if (input.examTag === null) {
          conditions.push(sql`exam_tag IS NULL`);
        } else {
          conditions.push(sql`exam_tag = ${input.examTag}`);
        }
      }
      if (input.keyword) {
        const kw = `%${input.keyword}%`;
        conditions.push(
          or(
            like(smartBookSavedMessages.title, kw),
            like(smartBookSavedMessages.question, kw),
            like(smartBookSavedMessages.note, kw),
            like(smartBookSavedMessages.content, kw),
            sql`exam_tag LIKE ${kw}`,
          )!
        );
      }
      const offset = (input.page - 1) * input.pageSize;
      const rows = await db
        .select({
          id: smartBookSavedMessages.id,
          bookId: smartBookSavedMessages.bookId,
          chapterId: smartBookSavedMessages.chapterId,
          title: smartBookSavedMessages.title,
          question: smartBookSavedMessages.question,
          content: smartBookSavedMessages.content,
          note: smartBookSavedMessages.note,
          subjectName: smartBookSavedMessages.subjectName,
          folderName: sql<string | null>`folder_name`,
          aiSource: sql<string | null>`ai_source`,
          pdfPage: sql<number | null>`pdf_page`,
          groupId: sql<string | null>`group_id`,
          groupName: sql<string | null>`group_name`,
          noteType: sql<string | null>`note_type`,
          questionText: sql<string | null>`question_text`,
          standardAnswer: sql<string | null>`standard_answer`,
          compareResult: sql<string | null>`compare_result`,
          examTag: sql<string | null>`exam_tag`,
          createdAt: smartBookSavedMessages.createdAt,
          updatedAt: smartBookSavedMessages.updatedAt,
        })
        .from(smartBookSavedMessages)
        .where(and(...conditions))
        .orderBy(desc(smartBookSavedMessages.createdAt))
        .limit(input.pageSize)
        .offset(offset);
      return rows;
    }),

  // 取得單筆筆記完整內容
  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db
        .select()
        .from(smartBookSavedMessages)
        .where(and(eq(smartBookSavedMessages.id, input.id), eq(smartBookSavedMessages.userId, ctx.user.id)))
        .limit(1);
      if (!rows[0]) throw new TRPCError({ code: "NOT_FOUND" });
      return rows[0];
    }),

  // 更新筆記（標題、個人筆記、螢光筆）
  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().max(255).optional(),
      note: z.string().optional(),
      highlights: z.string().optional(), // JSON string
      noteImages: z.string().optional(), // JSON string of URL array
      folderName: z.string().max(100).nullable().optional(), // 資料夾名稱
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const updateData: Record<string, unknown> = {
        updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
      };
      if (input.title !== undefined) updateData.title = input.title;
      if (input.note !== undefined) updateData.note = input.note;
      if (input.highlights !== undefined) updateData.highlights = input.highlights;
      if (input.noteImages !== undefined) updateData.noteImages = input.noteImages;
      if (input.folderName !== undefined) updateData.folderName = input.folderName;
      await db
        .update(smartBookSavedMessages)
        .set(updateData)
        .where(and(eq(smartBookSavedMessages.id, input.id), eq(smartBookSavedMessages.userId, ctx.user.id)));
      return { success: true };
    }),

  // 快速更新螢光筆標記（只更新 highlights 欄位）
  updateHighlights: protectedProcedure
    .input(z.object({
      id: z.number(),
      highlights: z.string(), // JSON string of highlight array
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(smartBookSavedMessages)
        .set({ highlights: input.highlights, updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) })
        .where(and(eq(smartBookSavedMessages.id, input.id), eq(smartBookSavedMessages.userId, ctx.user.id)));
      return { success: true };
    }),

  // 刪除筆記
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .delete(smartBookSavedMessages)
        .where(and(eq(smartBookSavedMessages.id, input.id), eq(smartBookSavedMessages.userId, ctx.user.id)));
      return { success: true };
    }),

  // 批次刪除（多選）
  batchDelete: protectedProcedure
    .input(z.object({ ids: z.array(z.number()).min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .delete(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          inArrayDrizzle(smartBookSavedMessages.id, input.ids)
        ));
      return { success: true, count: input.ids.length };
    }),

  // 一鍵全刪（可依科目或資料夾篩選）
  deleteAll: protectedProcedure
    .input(z.object({
      subjectName: z.string().optional(), // 不傳則刪除全部
      folderName: z.string().optional(),  // 指定資料夾名稱
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = [eq(smartBookSavedMessages.userId, ctx.user.id)];
      if (input.subjectName) conditions.push(eq(smartBookSavedMessages.subjectName, input.subjectName));
      if (input.folderName) conditions.push(eq(smartBookSavedMessages.folderName, input.folderName));
      await db.delete(smartBookSavedMessages).where(and(...conditions));
      return { success: true };
    }),

  // 取得分類列表（科目 + 各科筆記數）
  getCategories: protectedProcedure
    .input(z.object({ bookId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = [
        eq(smartBookSavedMessages.userId, ctx.user.id),
        sql`(${smartBookSavedMessages.content} IS NULL OR ${smartBookSavedMessages.content} != '__folder_placeholder__')`,
      ];
      if (input?.bookId) conditions.push(eq(smartBookSavedMessages.bookId, input.bookId));
      const rows = await db
        .select({
          subjectName: smartBookSavedMessages.subjectName,
          count: sql<number>`COUNT(*)`,
        })
        .from(smartBookSavedMessages)
        .where(and(...conditions))
        .groupBy(smartBookSavedMessages.subjectName)
        .orderBy(desc(sql`COUNT(*)`));
      return rows;
    }),

  // 取得資料夾列表（科目內的資料夾 + 各資料夾筆記數）
  getFolders: protectedProcedure
    .input(z.object({ subjectName: z.string().optional(), bookId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // 若有指定書本，自動建立六個系統資料夾（若尚未存在）
      const SYSTEM_FOLDERS = ['智能問答', '智能課堂', '智能知識', '智能書本', '智能影音', '智能練題', 'AI 筆記'];
      if (input?.bookId) {
        const existingPlaceholders = await db
          .select({ folderName: sql<string>`folder_name` })
          .from(smartBookSavedMessages)
          .where(and(
            eq(smartBookSavedMessages.userId, ctx.user.id),
            eq(smartBookSavedMessages.bookId, input.bookId),
            sql`${smartBookSavedMessages.content} = '__folder_placeholder__'`,
          ));
        const existingNames = new Set(existingPlaceholders.map(r => r.folderName));
        const missingFolders = SYSTEM_FOLDERS.filter(f => !existingNames.has(f));
        if (missingFolders.length > 0) {
          await db.insert(smartBookSavedMessages).values(
            missingFolders.map(f => ({
              bookId: input.bookId!,
              userId: ctx.user.id,
              title: `「${f}」資料夾`,
              question: null,
              content: '__folder_placeholder__',
              subjectName: null,
              folderName: f,
            } as any))
          );
        }
      }

      // 先取所有資料夾名稱（含佔位記錄，供左側列表顯示）
      // 佔位記錄的 bookId 現在跟著書本走，可以直接用 bookId 過濾
      const folderConditions: SQL[] = [
        eq(smartBookSavedMessages.userId, ctx.user.id),
        sql`folder_name IS NOT NULL`,
      ];
      if (input?.bookId) {
        // 同時包含該書本的資料夾 AND bookId=0 的全域資料夾（如「AI 筆記」）
        folderConditions.push(
          sql`(${smartBookSavedMessages.bookId} = ${input.bookId} OR ${smartBookSavedMessages.bookId} = 0)`
        );
      } else {
        // 沒有 bookId 時，包含所有資料夾（含 bookId=0 的全域資料夾）
        // 不需要額外條件，userId 已經過濾
      }
      const allFolderNames = await db
        .selectDistinct({ folderName: sql<string>`folder_name` })
        .from(smartBookSavedMessages)
        .where(and(...folderConditions));
      // 取真實筆記的資料夾計數（排除佔位記錄，可按科目/書本篩選）
      const countConditions: SQL[] = [
        eq(smartBookSavedMessages.userId, ctx.user.id),
        sql`(${smartBookSavedMessages.content} IS NULL OR ${smartBookSavedMessages.content} != '__folder_placeholder__')`,
        // 排除 ai_answer 類型（比較分析的個別 AI 回答）
        sql`(note_type IS NULL OR note_type != 'ai_answer')`,
      ];
      if (input?.subjectName) countConditions.push(eq(smartBookSavedMessages.subjectName, input.subjectName));
      if (input?.bookId) countConditions.push(eq(smartBookSavedMessages.bookId, input.bookId));
      const rows = await db
        .select({
          folderName: sql<string | null>`folder_name`,
          count: sql<number>`COUNT(*)`,
        })
        .from(smartBookSavedMessages)
        .where(and(...countConditions))
        .groupBy(sql`folder_name`)
        .orderBy(sql`folder_name`);
      // 將不在 rows 裡的資料夾名稱加入（空資料夾）
      const existingFolders = new Set(rows.map(r => r.folderName).filter(Boolean));
      for (const { folderName } of allFolderNames) {
        if (folderName && !existingFolders.has(folderName)) {
          rows.push({ folderName, count: 0 });
        }
      }
      // 無論有無 bookId，確保「AI 筆記」資料夾一定出現（強制寫入資料庫）
      const hasAiNoteInDb = await db
        .select({ id: smartBookSavedMessages.id })
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          sql`folder_name = 'AI 筆記'`,
          sql`${smartBookSavedMessages.content} = '__folder_placeholder__'`,
        ))
        .limit(1);
      if (hasAiNoteInDb.length === 0) {
        // 建立全域「AI 筆記」佔位資料夾（bookId=0 表示全域，繞過 NOT NULL 限制）
        await db.insert(smartBookSavedMessages).values({
          bookId: 0,
          userId: ctx.user.id,
          title: '「AI 筆記」資料夾',
          question: null,
          content: '__folder_placeholder__',
          subjectName: null,
          folderName: 'AI 筆記',
        } as any);
      }
      if (!existingFolders.has('AI 筆記') && !rows.find(r => r.folderName === 'AI 筆記')) {
        rows.push({ folderName: 'AI 筆記', count: 0 });
      }
      // 確保「比較分析」資料夾一定出現
      if (!rows.find(r => r.folderName === '比較分析')) {
        rows.push({ folderName: '比較分析', count: 0 });
      }
      console.log('[getFolders] returning rows:', JSON.stringify(rows.map(r => ({ f: r.folderName, c: r.count }))));
      return rows;
    }),

  // 新增資料夾（在 note_folders 表中建立空資料夾）
  createFolder: protectedProcedure
    .input(z.object({ folderName: z.string().min(1).max(100), bookId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 建立一筆佔位筆記（空內容）來讓資料夾在 getFolders 查詢中出現
      // bookId 跟著書本走，讓查詢時可以直接用 bookId 過濾，不需要特殊處理 book_id=0
      await db.insert(smartBookSavedMessages).values({
        bookId: input.bookId ?? 0,
        userId: ctx.user.id,
        title: `「${input.folderName}」資料夾`,
        question: null,
        content: '__folder_placeholder__',
        subjectName: null,
        folderName: input.folderName,
      } as any);
      return { success: true };
    }),

  // 資料夾更名
  renameFolder: protectedProcedure
    .input(z.object({
      oldName: z.string().min(1).max(100),
      newName: z.string().min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 系統資料夾不可重新命名
      const SYSTEM_FOLDERS_PROTECT = ['智能問答', '智能課堂', '智能知識', '智能書本', '智能影音', '智能練題'];
      if (SYSTEM_FOLDERS_PROTECT.includes(input.oldName)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "系統資料夾不可重新命名" });
      }
      // 把該資料夾下所有筆記（含佔位記錄）的 folderName 更新為新名稱
      await db
        .update(smartBookSavedMessages)
        .set({ folderName: input.newName })
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          eq(smartBookSavedMessages.folderName, input.oldName),
        ));
      return { success: true };
    }),

  // 删除資料夾（筆記移回未分類，並删除佔位記錄）
  deleteFolder: protectedProcedure
    .input(z.object({ folderName: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 系統資料夾不可刪除
      const SYSTEM_FOLDERS_PROTECT = ['智能問答', '智能課堂', '智能知識', '智能書本', '智能影音', '智能練題'];
      if (SYSTEM_FOLDERS_PROTECT.includes(input.folderName)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "系統資料夾不可刪除" });
      }
      // 把該資料夾的真實筆記移回未分類
      await db
        .update(smartBookSavedMessages)
        .set({ folderName: null })
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          eq(smartBookSavedMessages.folderName, input.folderName),
          sql`(${smartBookSavedMessages.content} IS NULL OR ${smartBookSavedMessages.content} != '__folder_placeholder__')`,
        ));
      // 刪除佔位記錄
      await db
        .delete(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          eq(smartBookSavedMessages.folderName, input.folderName),
          eq(smartBookSavedMessages.content, '__folder_placeholder__'),
        ));
      return { success: true };
    }),

  // 批次移動到資料夾（多選後移動）
  batchMoveToFolder: protectedProcedure
    .input(z.object({
      ids: z.array(z.number()).min(1).max(100),
      folderName: z.string().min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 考古題筆記的「資料夾」是用 examTag 欄位分類，批次更新 examTag
      await db
        .update(smartBookSavedMessages)
        .set({ examTag: input.folderName, updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) } as any)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          inArrayDrizzle(smartBookSavedMessages.id, input.ids),
        ));
      return { success: true, count: input.ids.length };
    }),

  // 考古題資料夾改名（更新所有該 examTag 的筆記）
  renameExamFolder: protectedProcedure
    .input(z.object({
      oldName: z.string().min(1).max(100),
      newName: z.string().min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(smartBookSavedMessages)
        .set({ examTag: input.newName } as any)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          sql`exam_tag = ${input.oldName}`,
          sql`folder_name = '高點考古題'`,
        ));
      return { success: true };
    }),

  // 取得指定資料夾的標籤（含筆記數），folderName 預設為「高點考古題」
  getExamTags: protectedProcedure
    .input(z.object({ folderName: z.string().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const folder = input?.folderName ?? '高點考古題';
      const rows = await db
        .select({
          examTag: sql<string>`exam_tag`,
          count: sql<number>`COUNT(*)`,
        })
        .from(smartBookSavedMessages)
        .where(and(
          eq(smartBookSavedMessages.userId, ctx.user.id),
          sql`exam_tag IS NOT NULL`,
          sql`folder_name = ${folder}`,
          sql`(content IS NULL OR content != '__folder_placeholder__')`,
        ))
        .groupBy(sql`exam_tag`)
        .orderBy(desc(sql`COUNT(*)`));
      return rows;
    }),

  // 更新考古題筆記的 examTag
  updateExamTag: protectedProcedure
    .input(z.object({
      id: z.number(),
      examTag: z.string().max(100).nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db
        .update(smartBookSavedMessages)
        .set({ examTag: input.examTag } as any)
        .where(and(eq(smartBookSavedMessages.id, input.id), eq(smartBookSavedMessages.userId, ctx.user.id)));
      return { success: true };
    }),

  // 针對筆記內容呼叫 AI 問答
  askAI: protectedProcedure
    .input(z.object({
      noteId: z.number(),
      question: z.string().max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 取得筆記內容（含 bookId 用於搜尋書本）
      const [note] = await db
        .select({ title: smartBookSavedMessages.title, question: smartBookSavedMessages.question, content: smartBookSavedMessages.content, note: smartBookSavedMessages.note, bookId: smartBookSavedMessages.bookId })
        .from(smartBookSavedMessages)
        .where(and(eq(smartBookSavedMessages.id, input.noteId), eq(smartBookSavedMessages.userId, ctx.user.id)))
        .limit(1);
      if (!note) throw new TRPCError({ code: "NOT_FOUND" });

      // 用關鍵字搜尋書本 pageIndex，找相關頁面內容（與智能問答相同邏輯）
      let bookContent = "";
      if (note.bookId) {
        try {
          const { smartBooks } = await import("../../drizzle/schema");
          const [book] = await db
            .select({ extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex })
            .from(smartBooks)
            .where(eq(smartBooks.id, note.bookId))
            .limit(1);
          if (book?.extractedText && book?.pageIndex) {
            const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
            const extractedText = book.extractedText;
            // 從問題和筆記標題提取關鍵字
            const searchText = `${input.question} ${note.title || ""} ${note.question || ""}`;
            const rawTokens = searchText.split(/[\s，。？！、：；,\.?!;\(\)（）「」【】]/).filter(k => k.length >= 2 && k.length <= 10);
            const keywords: string[] = [...new Set(rawTokens)].slice(0, 8);
            // 搜尋包含關鍵字的頁面
            const matchedPages: Array<{ page: number; score: number }> = [];
            for (const entry of pageIndex) {
              const pageText = extractedText.slice(entry.startChar, entry.endChar);
              let score = 0;
              for (const kw of keywords) {
                if (pageText.includes(kw)) score++;
              }
              if (score > 0) matchedPages.push({ page: entry.page, score });
            }
            // 取分數最高的前 3 頁
            const topPages = matchedPages.sort((a, b) => b.score - a.score).slice(0, 3);
            for (const { page } of topPages) {
              const entry = pageIndex.find(p => p.page === page);
              if (entry) {
                const text = extractedText.slice(entry.startChar, entry.endChar);
                bookContent += `[第 ${page} 頁]\n${text}\n\n`;
              }
            }
          }
        } catch { /* 書本搜尋失敗不影響主要回答 */ }
      }

      const context = `筆記標題：${note.title || "（無標題）"}
原始問題：${note.question || "（無）"}
AI 回覆內容：
${note.content || "（無）"}
個人筆記：${note.note || "（無）"}`;

      const bookSection = bookContent ? `\n\n---\n書本相關頁面內容（請優先根據此內容回答）：\n${bookContent.slice(0, 2000)}` : "";

      const response = await invokeLLM({
        messages: [
          { role: "system", content: "你是一位專業的學習助教，學生正在查看一則筆記，並針對筆記內容提問。請優先根據「書本相關頁面內容」回答，若書本中找不到，再根據筆記內容回答。回答精準清晰（200字以內），使用繁體中文，嚴禁出現漢語拼音。" },
          { role: "user", content: `${context}${bookSection}\n\n學生問：${input.question}` },
        ],
      });
      return { answer: response.choices[0]?.message?.content ?? "" };
    }),

  // 取得筆記總數（不帶 subjectName/folderName 篩選，只帶 bookId）
  totalCount: protectedProcedure
    .input(z.object({ bookId: z.number().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = [
        eq(smartBookSavedMessages.userId, ctx.user.id),
        sql`(${smartBookSavedMessages.content} IS NULL OR ${smartBookSavedMessages.content} != '__folder_placeholder__')`,
      ];
      if (input?.bookId) conditions.push(eq(smartBookSavedMessages.bookId, input.bookId));
      const [result] = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(smartBookSavedMessages)
        .where(and(...conditions));
      return { count: Number(result?.count ?? 0) };
    }),

  // 上傳截圖到 S3
  uploadNoteImage: protectedProcedure
    .input(z.object({
      noteId: z.number(),
      imageBase64: z.string(), // base64 data URL
      mimeType: z.string().default("image/png"),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 驗證筆記所有權
      const notes = await db
        .select({ id: smartBookSavedMessages.id, noteImages: smartBookSavedMessages.noteImages })
        .from(smartBookSavedMessages)
        .where(and(eq(smartBookSavedMessages.id, input.noteId), eq(smartBookSavedMessages.userId, ctx.user.id)))
        .limit(1);
      if (!notes.length) throw new TRPCError({ code: "NOT_FOUND" });
      // 轉換 base64 → Buffer
      const base64Data = input.imageBase64.replace(/^data:[^;]+;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      if (buffer.length > 5 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "圖片不能超過 5MB" });
      // 上傳到 S3
      const { storagePut } = await import("../storage.js");
      const ext = input.mimeType.split("/")[1] || "png";
      const key = `note-images/${ctx.user.id}/${input.noteId}/${Date.now()}.${ext}`;
      const { url } = await storagePut(key, buffer, input.mimeType);
      // 更新筆記的 noteImages 欄位
      const existingImages: string[] = JSON.parse(notes[0].noteImages || "[]");
      const updatedImages = [...existingImages, url];
      await db
        .update(smartBookSavedMessages)
        .set({ noteImages: JSON.stringify(updatedImages), updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19) })
        .where(eq(smartBookSavedMessages.id, input.noteId));
      return { url, images: updatedImages };
    }),

  // 取得同一 groupId 的所有筆記
  getByGroupId: protectedProcedure
    .input(z.object({
      groupId: z.string().optional(),
      noteId: z.number().optional(), // fallback: 用 noteId 查同時間的比較分析群組
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      // 優先用 groupId 查詢
      if (input.groupId) {
        const notes = await db
          .select()
          .from(smartBookSavedMessages)
          .where(
            and(
              eq(smartBookSavedMessages.userId, ctx.user.id),
              eq(smartBookSavedMessages.groupId, input.groupId)
            )
          )
          .orderBy(smartBookSavedMessages.createdAt);
        return notes;
      }
      // fallback: 用 noteId 查詢同時間（±2 分鐘）的比較分析資料夾筆記
      if (input.noteId) {
        const [baseNote] = await db
          .select({ createdAt: smartBookSavedMessages.createdAt, folderName: smartBookSavedMessages.folderName })
          .from(smartBookSavedMessages)
          .where(and(eq(smartBookSavedMessages.id, input.noteId), eq(smartBookSavedMessages.userId, ctx.user.id)))
          .limit(1);
        if (!baseNote || !baseNote.createdAt) return [];
        // 計算 ±2 分鐘的時間範圍
        const baseTime = new Date(baseNote.createdAt).getTime();
        const minTime = new Date(baseTime - 2 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
        const maxTime = new Date(baseTime + 2 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
        const notes = await db
          .select()
          .from(smartBookSavedMessages)
          .where(
            and(
              eq(smartBookSavedMessages.userId, ctx.user.id),
              eq(smartBookSavedMessages.folderName, '比較分析'),
              gte(smartBookSavedMessages.createdAt, minTime),
              lte(smartBookSavedMessages.createdAt, maxTime),
            )
          )
          .orderBy(smartBookSavedMessages.createdAt);
        return notes;
      }
      return [];
    }),
});

// ==================== AI 智能課堂 ====================

// 輔助函數：從題庫隨機抽取一道問答題
async function getRandomQuizQuestion(db: any, bookId: number, chapterId: number) {
  const { smartBookChapterQA } = await import("../../drizzle/schema");
  const chapterQAs = await db
    .select({ id: smartBookChapterQA.id, question: smartBookChapterQA.question, answer: smartBookChapterQA.answer })
    .from(smartBookChapterQA)
    .where(and(eq(smartBookChapterQA.bookId, bookId), eq(smartBookChapterQA.chapterId, chapterId)))
    .limit(20);
  const validQAs = chapterQAs.filter((q: any) => q.question && q.answer);
  if (validQAs.length === 0) return null;
  return validQAs[Math.floor(Math.random() * validQAs.length)];
}

// 輔助函數：用 LLM 生成結構化選擇題（回傳 question, options, correctAnswer）
async function generateStructuredQuiz(
  chapterTitle: string,
  kpTitle: string,
  kpContent: string,
  sourceQ?: { question: string; answer: string } | null
): Promise<{ question: string; options: { label: string; text: string; explanation: string }[]; correctAnswer: string }> {
  let userContent = "";
  if (sourceQ) {
    userContent = `請將以下問答題改成四選一選擇題，要有一個正確答案和三個合理的干擾選項。每個選項都需要附上解釋（正確選項說明為何正確並補充知識，錯誤選項說明為何錯誤）。\n問題：${sourceQ.question}\n答案：${sourceQ.answer}`;
  } else {
    userContent = `章節：${chapterTitle}\n知識點：${kpTitle}\n${kpContent}\n\n請根據以上知識點，出一道四選一選擇題，要有一個正確答案和三個合理的干擾選項。每個選項都需要附上解釋（正確選項說明為何正確並補充知識，錯誤選項說明為何錯誤）。`;
  }

  const response = await invokeLLM({
    messages: [
      {
        role: "system",
        content: "你是一位專業的出題老師，請生成結構化的選擇題，以 JSON 格式回傳。每個選項都必須包含解釋。",
      },
      { role: "user", content: userContent },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "quiz_question",
        strict: true,
        schema: {
          type: "object",
          properties: {
            question: { type: "string", description: "題目文字" },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  label: { type: "string", description: "選項標籤，如 A B C D" },
                  text: { type: "string", description: "選項文字" },
                  explanation: { type: "string", description: "選項解釋：正確選項說明為何正確並補充知識；錯誤選項說明為何錯誤" },
                },
                required: ["label", "text", "explanation"],
                additionalProperties: false,
              },
            },
            correctAnswer: { type: "string", description: "正確答案標籤，如 A" },
          },
          required: ["question", "options", "correctAnswer"],
          additionalProperties: false,
        },
      },
    },
  });

  try {
    const parsed = JSON.parse(response.choices[0]?.message?.content ?? "{}");
    return {
      question: parsed.question ?? "請問以下何者正確？",
      options: parsed.options ?? [
        { label: "A", text: "選項 A", explanation: "" },
        { label: "B", text: "選項 B", explanation: "" },
        { label: "C", text: "選項 C", explanation: "" },
        { label: "D", text: "選項 D", explanation: "" },
      ],
      correctAnswer: parsed.correctAnswer ?? "A",
    };
  } catch {
    return {
      question: "請問以下何者正確？",
      options: [
        { label: "A", text: "選項 A", explanation: "" },
        { label: "B", text: "選項 B", explanation: "" },
        { label: "C", text: "選項 C", explanation: "" },
        { label: "D", text: "選項 D", explanation: "" },
      ],
      correctAnswer: "A",
    };
  }
}

export const aiClassroomRouter = router({
  /**
   * 開始一堂課：從 lesson_points 讀取知識點和 classroomQuiz
   * 若無知識點則 fallback 到 smart_book_chapter_qa，動態生成選擇題
   */
  startLesson: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      forceRegenerate: z.boolean().optional().default(false),
      startFromIndex: z.number().optional().default(1), // 從第幾個知識點開始（1-based）
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { lessonPoints } = await import("../../drizzle/schema");

      // 取得章節資訊
      const [chapter] = await db
        .select({
          id: smartBookChapters.id,
          title: smartBookChapters.title,
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
          summary: smartBookChapters.summary,
        })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.id, input.chapterId), eq(smartBookChapters.bookId, input.bookId)))
        .limit(1);

      if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "找不到章節" });

      // 從 lesson_points 讀取知識點（已發佈且已開啟的，依排序）
      const points = await db
        .select()
        .from(lessonPoints)
        .where(and(
          eq(lessonPoints.bookId, input.bookId),
          eq(lessonPoints.chapterId, input.chapterId),
          eq(lessonPoints.isPublished, 1),
          eq(lessonPoints.isEnabled, 1),  // 後台關閉的知識點不顯示給學生
        ))
        .orderBy(asc(lessonPoints.sortOrder));

      // 若無 lesson_points，fallback 到 smart_book_chapter_qa
      if (points.length === 0) {
        const chapterQAs = await db
          .select({
            id: smartBookChapterQA.id,
            question: smartBookChapterQA.question,
            answer: smartBookChapterQA.answer,
          })
          .from(smartBookChapterQA)
          .where(and(
            eq(smartBookChapterQA.bookId, input.bookId),
            eq(smartBookChapterQA.chapterId, input.chapterId),
          ))
          .orderBy(asc(smartBookChapterQA.sortOrder));

        if (chapterQAs.length === 0) {
          return {
            chapterTitle: chapter.title,
            intro: "",
            knowledgePoint: null,
            quiz: null,
            lessonPhase: "noData" as const,
            knowledgePointIndex: 0,
            totalKnowledgePoints: 0,
            noDataReason: "noLessonPoints" as const,
            qaSource: "chapterQA" as const,
          };
        }

        // 從 chapterQA 取起始知識點
        const startIdx = Math.min(Math.max((input.startFromIndex ?? 1) - 1, 0), chapterQAs.length - 1);
        const startQA = chapterQAs[startIdx];
        const isResume = startIdx > 0;
        const introMsg = isResume
          ? `歡迎回來「${chapter.title}」的課堂！上次學到第 ${startIdx + 1} 個知識點，繼續加油！`
          : `歡迎來到「${chapter.title}」的課堂！我們一起來學習這章節的重點知識。`;

        // 動態生成選擇題
        const quiz = await generateStructuredQuiz(
          chapter.title,
          startQA.question.slice(0, 40),
          `問題：${startQA.question}\n答案：${startQA.answer}`,
          { question: startQA.question, answer: startQA.answer }
        );

        return {
          chapterTitle: chapter.title,
          intro: introMsg,
          knowledgePoint: { title: startQA.question.slice(0, 40), content: `**${startQA.question}**\n\n${startQA.answer}` },
          quiz,
          lessonPhase: "teaching" as const,
          knowledgePointIndex: startIdx + 1,
          totalKnowledgePoints: chapterQAs.length,
          qaSource: "chapterQA" as const,
          isResume,
        };
      }

      // 決定從第幾個知識點開始（startFromIndex 不能超出範圍）
      const startIdx = Math.min(Math.max((input.startFromIndex ?? 1) - 1, 0), points.length - 1);
      const startLP = points[startIdx];
      const quiz = startLP.classroomQuiz as { question: string; options: { label: string; text: string; explanation: string }[]; correctAnswer: string } | null;

      // 若起始知識點無 classroomQuiz，嘗試用 chapterQA fallback 生成
      if (!quiz) {
        // 先嘗試用 chapterQA 生成選擇題
        const fallbackQA = await getRandomQuizQuestion(db, input.bookId, input.chapterId);
        if (fallbackQA) {
          const generatedQuiz = await generateStructuredQuiz(
            chapter.title,
            startLP.explanation.slice(0, 40),
            startLP.explanation,
            fallbackQA
          );
          const isResume = startIdx > 0;
          return {
            chapterTitle: chapter.title,
            intro: isResume
              ? `歡迎回來「${chapter.title}」的課堂！上次學到第 ${startIdx + 1} 個知識點，繼續加油！`
              : `歡迎來到「${chapter.title}」的課堂！我們一起來學習這章節的重點知識。`,
            knowledgePoint: { title: startLP.explanation.slice(0, 40), content: startLP.explanation },
            quiz: generatedQuiz,
            lessonPhase: "teaching" as const,
            knowledgePointIndex: startIdx + 1,
            totalKnowledgePoints: points.length,
            lessonPointId: startLP.id,
            isResume,
          };
        }
        return {
          chapterTitle: chapter.title,
          intro: "",
          knowledgePoint: { title: startLP.explanation.slice(0, 30), content: startLP.explanation },
          quiz: null,
          lessonPhase: "noData" as const,
          knowledgePointIndex: startIdx + 1,
          totalKnowledgePoints: points.length,
          noDataReason: "noQuiz" as const,
        };
      }

      const isResume = startIdx > 0;
      const introMsg = isResume
        ? `歡迎回來「${chapter.title}」的課堂！上次學到第 ${startIdx + 1} 個知識點，繼續加油！`
        : `歡迎來到「${chapter.title}」的課堂！我們一起來學習這章節的重點知識。`;

      // 回傳前面已學過的知識點（含 classroomQuiz）
      const previousKPs = isResume
        ? points.slice(0, startIdx).map((p, idx) => ({
            index: idx + 1,
            title: p.explanation.slice(0, 40),
            content: p.explanation,
            quiz: p.classroomQuiz as { question: string; options: { label: string; text: string; explanation?: string }[]; correctAnswer: string } | null,
          }))
        : [];

      return {
        chapterTitle: chapter.title,
        intro: introMsg,
        knowledgePoint: { title: startLP.explanation.slice(0, 40), content: startLP.explanation },
        quiz,
        lessonPhase: "teaching" as const,
        knowledgePointIndex: startIdx + 1,
        totalKnowledgePoints: points.length,
        lessonPointId: startLP.id,
        isResume,
        previousKPs,
      };
    }),

  /**
   * 學生回答後，AI 評語並回傳下一個知識點和 classroomQuiz
   */
  submitAnswer: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      userAnswer: z.string(),
      correctAnswer: z.string(),
      knowledgePointIndex: z.number().default(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { lessonPoints } = await import("../../drizzle/schema");

      const [chapter] = await db
        .select({ title: smartBookChapters.title })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.id, input.chapterId), eq(smartBookChapters.bookId, input.bookId)))
        .limit(1);

      const isCorrect = input.userAnswer.trim().toUpperCase() === input.correctAnswer.toUpperCase();
      const nextKPIndex = input.knowledgePointIndex + 1;

      // 從 lesson_points 讀取所有已發布知識點
      const points = await db
        .select()
        .from(lessonPoints)
        .where(and(
          eq(lessonPoints.bookId, input.bookId),
          eq(lessonPoints.chapterId, input.chapterId),
          eq(lessonPoints.isPublished, 1),
        ))
        .orderBy(asc(lessonPoints.sortOrder));

      const totalKPs = points.length || 1;
      const nextLP = points[nextKPIndex - 1]; // 先取下一個知識點
      const isLastKP = nextKPIndex > totalKPs || !nextLP; // 超出範圍或找不到知識點都視為結束

      // 生成 AI 評語
      const feedbackResponse = await invokeLLM({
        messages: [
          { role: "system", content: "你是一位親切的補習班老師，請給學生簡短的答題評語（1-2句），鼓勵為主，答錯時溫和糾正。" },
          {
            role: "user",
            content: `章節：${chapter?.title ?? ""}\n學生回答：${input.userAnswer}\n正確答案：${input.correctAnswer}\n結果：${isCorrect ? "答對了！" : "答錯了。"}\n\n請給一句評語。`,
          },
        ],
      });
      const feedback = feedbackResponse.choices[0]?.message?.content ?? (isCorrect ? "答對了！太棒了！" : `答錯了，正確答案是 ${input.correctAnswer}，繼續加油！`);

      if (isLastKP) {
        // 課程結束
        return {
          feedback,
          isCorrect,
          lessonPhase: "summary" as const,
          knowledgePointIndex: nextKPIndex,
          totalKnowledgePoints: totalKPs,
          knowledgePoint: null,
          quiz: null,
          lessonSummary: `恭喜你完成「${chapter?.title ?? ""}」的學習！一共學了 ${totalKPs} 個知識點。`,
        };
      }

      // 繼續下一個知識點
      const nextQuiz = nextLP?.classroomQuiz as { question: string; options: { label: string; text: string; explanation: string }[]; correctAnswer: string } | null;

      return {
        feedback,
        isCorrect,
        lessonPhase: "teaching" as const,
        knowledgePointIndex: nextKPIndex,
        totalKnowledgePoints: totalKPs,
        knowledgePoint: nextLP ? { title: nextLP.explanation.slice(0, 40), content: nextLP.explanation } : null,
        quiz: nextQuiz ?? null,
        lessonSummary: null,
      };
    }),

  /**
   * 記錄課堂學習進度（對話中更新答對數）
   */
  recordProgress: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      isCorrect: z.boolean().nullable(),
      isCompleted: z.boolean().optional().default(false),
      knowledgePointIndex: z.number().optional(), // 目前學到第幾個知識點
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomRecords } = await import("../../drizzle/schema");

      const now = Date.now();
      const [existing] = await db
        .select()
        .from(aiClassroomRecords)
        .where(and(
          eq(aiClassroomRecords.userId, ctx.user.id),
          eq(aiClassroomRecords.bookId, input.bookId),
          eq(aiClassroomRecords.chapterId, input.chapterId),
        ))
        .limit(1);

      if (existing) {
        const updateData: Record<string, unknown> = { updatedAt: now };
        if (input.isCorrect !== null) {
          updateData.totalQuestions = existing.totalQuestions + 1;
          if (input.isCorrect) updateData.correctCount = existing.correctCount + 1;
        }
        if (input.isCompleted) {
          updateData.isCompleted = 1;
          updateData.completedAt = now;
        }
        // 更新上次學到第幾個知識點（只往前更新，不往回記）
        if (input.knowledgePointIndex !== undefined && input.knowledgePointIndex > (existing.lastKnowledgePointIndex ?? 0)) {
          updateData.lastKnowledgePointIndex = input.knowledgePointIndex;
        }
        await db.update(aiClassroomRecords).set(updateData).where(eq(aiClassroomRecords.id, existing.id));
      } else {
        await db.insert(aiClassroomRecords).values({
          userId: ctx.user.id,
          bookId: input.bookId,
          chapterId: input.chapterId,
          totalQuestions: input.isCorrect !== null ? 1 : 0,
          correctCount: input.isCorrect === true ? 1 : 0,
          isCompleted: input.isCompleted ? 1 : 0,
          completedAt: input.isCompleted ? now : null,
          lastKnowledgePointIndex: input.knowledgePointIndex ?? 0,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { success: true };
    }),

  /**
   * 取得學生上次學習進度（用於繼續上次進度）
   */
  getLastProgress: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomRecords } = await import("../../drizzle/schema");
      const [record] = await db
        .select()
        .from(aiClassroomRecords)
        .where(and(
          eq(aiClassroomRecords.userId, ctx.user.id),
          eq(aiClassroomRecords.bookId, input.bookId),
          eq(aiClassroomRecords.chapterId, input.chapterId),
        ))
        .limit(1);
      if (!record) return { lastKnowledgePointIndex: 0, isCompleted: false };
      return {
        lastKnowledgePointIndex: record.lastKnowledgePointIndex ?? 0,
        isCompleted: record.isCompleted === 1,
      };
    }),

  /**
   * 取得學生自己的課堂學習紀錄
   */
  getMyRecords: protectedProcedure
    .input(z.object({ bookId: z.number().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomRecords } = await import("../../drizzle/schema");

      const conditions = [eq(aiClassroomRecords.userId, ctx.user.id)];
      if (input.bookId) conditions.push(eq(aiClassroomRecords.bookId, input.bookId));

      const rows = await db
        .select({
          id: aiClassroomRecords.id,
          bookId: aiClassroomRecords.bookId,
          chapterId: aiClassroomRecords.chapterId,
          totalQuestions: aiClassroomRecords.totalQuestions,
          correctCount: aiClassroomRecords.correctCount,
          isCompleted: aiClassroomRecords.isCompleted,
          completedAt: aiClassroomRecords.completedAt,
          lastKnowledgePointIndex: aiClassroomRecords.lastKnowledgePointIndex,
          chapterTitle: smartBookChapters.title,
        })
        .from(aiClassroomRecords)
        .leftJoin(smartBookChapters, eq(aiClassroomRecords.chapterId, smartBookChapters.id))
        .where(and(...conditions))
        .orderBy(desc(aiClassroomRecords.updatedAt));

      return rows;
    }),

  /**
   * 學生自由提問（課堂中隨時可問）
   */
  askQuestion: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      question: z.string().max(500),
      conversationHistory: z.array(z.object({
        role: z.enum(["teacher", "student"]),
        content: z.string(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks } = await import("../../drizzle/schema");

      const [chapter] = await db
        .select({ title: smartBookChapters.title, startPage: smartBookChapters.startPage, endPage: smartBookChapters.endPage })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.id, input.chapterId))
        .limit(1);

      const [book] = await db
        .select({ pageIndex: smartBooks.pageIndex, author: smartBooks.author, title: smartBooks.title, extractedText: smartBooks.extractedText, description: smartBooks.description, teacherBio: smartBooks.teacherBio })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);

      let chapterText = "";
      if (book?.pageIndex && chapter) {
        type PageEntry = { page: number; startChar: number; endChar: number; text: string };
        const pageIndex = book.pageIndex as PageEntry[];
        const pages = pageIndex
          .filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage)
          .sort((a, b) => a.page - b.page);
        chapterText = pages.map(p => p.text).join("\n").slice(0, 3000);
      }

      const teacherBioInfo = (book as any)?.teacherBio ? `
- 老師介紹：${(book as any).teacherBio}` : "";
      const bookDescInfo = (book as any)?.description ? `
- 書本介紹：${(book as any).description}` : "";
      const authorInfo = book?.author ? `\n\n❗本書「${book.title}」的作者是「${book.author}」老師，不是其他人。若學生詢問作者或老師，必須回答「${book.author}」老師。${teacherBioInfo}` : "";

      const response = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一位專業的補習班老師，正在上課中。學生提出了一個問題。${bookDescInfo}

重要規則：
1. 請完全根據下方提供的「章節內容」來回答，不要使用課本以外的知識
2. 如果課本內容中找不到相關資訊，請說「這個問題在課本中沒有直接說明，建議參考老師的課堂講解」
3. 回答請簡潔清晰（100-200字），使用繁體中文，嚴禁漢語拼音
4. 回答完畢後請說「好，我們繼續上課！」${authorInfo}`,
          },
          {
            role: "user",
            content: `章節：${chapter?.title ?? ""}
課本內容：${chapterText.slice(0, 1500) || "（無內容）"}

學生問：${input.question}${book?.author ? `\n\n❗「${book.title}」的作者是「${book.author}」老師。` : ""}`,
          },
        ],
      });

            return {
        content: response.choices[0]?.message?.content ?? "",
        lessonPhase: "question" as const,
      };
        }),
});
// ==================== AI 課堂後台管理 ====================
export const aiClassroomAdminRouter = router({
  /**
   * 取得所有書本的課堂內容列表（含章節資訊）
   */
  getLessons: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(50).default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons, smartBooks } = await import("../../drizzle/schema");

      const conditions = [];
      if (input.bookId) conditions.push(eq(aiClassroomLessons.bookId, input.bookId));

      const offset = (input.page - 1) * input.pageSize;
      const rows = await db
        .select({
          id: aiClassroomLessons.id,
          bookId: aiClassroomLessons.bookId,
          chapterId: aiClassroomLessons.chapterId,
          knowledgePoints: aiClassroomLessons.knowledgePoints,
          intro: aiClassroomLessons.intro,
          lessonSummary: aiClassroomLessons.lessonSummary,
          status: aiClassroomLessons.status,
          isEdited: aiClassroomLessons.isEdited,
          createdAt: aiClassroomLessons.createdAt,
          updatedAt: aiClassroomLessons.updatedAt,
          chapterTitle: smartBookChapters.title,
          bookTitle: smartBooks.title,
        })
        .from(aiClassroomLessons)
        .leftJoin(smartBookChapters, eq(aiClassroomLessons.chapterId, smartBookChapters.id))
        .leftJoin(smartBooks, eq(aiClassroomLessons.bookId, smartBooks.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(aiClassroomLessons.updatedAt))
        .limit(input.pageSize)
        .offset(offset);

      const [{ total }] = await db
        .select({ total: count() })
        .from(aiClassroomLessons)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return { rows, total };
    }),

  /**
   * 取得所有書本章節（含是否已有課堂內容）
   */
  getChaptersWithStatus: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons } = await import("../../drizzle/schema");

      const chapters = await db
        .select({
          id: smartBookChapters.id,
          chapterNumber: smartBookChapters.chapterNumber,
          title: smartBookChapters.title,
          parentChapterId: smartBookChapters.parentChapterId,
          sortOrder: smartBookChapters.sortOrder,
        })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder));

      const lessons = await db
        .select({
          chapterId: aiClassroomLessons.chapterId,
          status: aiClassroomLessons.status,
          isEdited: aiClassroomLessons.isEdited,
          updatedAt: aiClassroomLessons.updatedAt,
          knowledgePoints: aiClassroomLessons.knowledgePoints,
          intro: aiClassroomLessons.intro,
          lessonSummary: aiClassroomLessons.lessonSummary,
        })
        .from(aiClassroomLessons)
        .where(eq(aiClassroomLessons.bookId, input.bookId));

      const lessonMap = new Map(lessons.map(l => [l.chapterId, l]));

      return chapters.map(ch => ({
        ...ch,
        lesson: lessonMap.get(ch.id) ?? null,
      }));
    }),

  /**
   * 取得單一章節的課堂內容
   */
  getLesson: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons } = await import("../../drizzle/schema");

      const [lesson] = await db
        .select()
        .from(aiClassroomLessons)
        .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.chapterId, input.chapterId)))
        .limit(1);

      return lesson ?? null;
    }),

  /**
   * 更新課堂內容（管理員手動編輯）
   */
  updateLesson: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number(),
      intro: z.string().optional(),
      knowledgePoints: z.array(z.object({
        title: z.string(),
        content: z.string(),
      })),
      lessonSummary: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons } = await import("../../drizzle/schema");

      const now = Date.now();
      const [existing] = await db
        .select({ id: aiClassroomLessons.id })
        .from(aiClassroomLessons)
        .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.chapterId, input.chapterId)))
        .limit(1);

      if (existing) {
        await db.update(aiClassroomLessons)
          .set({
            intro: input.intro,
            knowledgePoints: input.knowledgePoints,
            lessonSummary: input.lessonSummary,
            status: "ready",
            isEdited: 1,
            updatedAt: now,
          })
          .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.chapterId, input.chapterId)));
      } else {
        await db.insert(aiClassroomLessons).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          intro: input.intro,
          knowledgePoints: input.knowledgePoints,
          lessonSummary: input.lessonSummary ?? "",
          status: "ready",
          isEdited: 1,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { success: true };
    }),

  /**
   * 刪除課堂內容（讓下次上課重新生成）
   */
  deleteLesson: protectedProcedure
    .input(z.object({ bookId: z.number(), chapterId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons } = await import("../../drizzle/schema");

      await db.delete(aiClassroomLessons)
        .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.chapterId, input.chapterId)));
      return { success: true };
    }),

  /**
   * 批次生成指定書本所有章節的課堂內容
   * 僅生成尚未有內容的章節（跳過已有內容的）
   */
  batchGenerate: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      forceAll: z.boolean().optional().default(false), // true = 強制重生成所有章節
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { aiClassroomLessons, smartBooks } = await import("../../drizzle/schema");

      // 取得書本資訊
      const [book] = await db
        .select({ pageIndex: smartBooks.pageIndex, title: smartBooks.title })
        .from(smartBooks)
        .where(eq(smartBooks.id, input.bookId))
        .limit(1);
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到書本" });

      // 取得所有啟用章節
      const chapters = await db
        .select({
          id: smartBookChapters.id,
          title: smartBookChapters.title,
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
          summary: smartBookChapters.summary,
        })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder));

      if (chapters.length === 0) return { success: true, generated: 0, skipped: 0, total: 0 };

      // 取得已有課堂內容的章節 ID
      const existingLessons = await db
        .select({ chapterId: aiClassroomLessons.chapterId })
        .from(aiClassroomLessons)
        .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.status, "ready")));
      const existingIds = new Set(existingLessons.map(l => l.chapterId));

      // 篩選需要生成的章節
      const toGenerate = input.forceAll ? chapters : chapters.filter(ch => !existingIds.has(ch.id));
      const skipped = chapters.length - toGenerate.length;

      let generated = 0;
      for (const chapter of toGenerate) {
        try {
          // 取得章節文字內容
          let chapterText = "";
          if (book.pageIndex) {
            type PageEntry = { page: number; startChar: number; endChar: number; text: string };
            const pageIndex = book.pageIndex as PageEntry[];
            const pages = pageIndex
              .filter(p => p.page >= chapter.startPage && p.page <= Math.min(chapter.endPage, chapter.startPage + 5))
              .sort((a, b) => a.page - b.page);
            chapterText = pages.map(p => p.text).join("\n").slice(0, 3000);
          }

          // AI 生成課堂內容
          const genResponse = await invokeLLM({
            messages: [
              { role: "system", content: "你是一位專業的補習班老師，請根據章節內容生成結構化的課堂教材，以 JSON 格式回傳。" },
              { role: "user", content: `書本：${book.title ?? ""}
章節：${chapter.title}
章節摘要：${chapter.summary ?? "（無摘要）"}
章節內容（節錄）：
${chapterText || "（無文字內容）"}

請生成：
1. intro：2-3句開場白
2. knowledgePoints：3個知識點陣列，每個包含 title 和 content（100-150字）
3. lessonSummary：課程結束時的總結（條列式3-5點重點）

回傳純 JSON：
{"intro":"","knowledgePoints":[{"title":"","content":""}],"lessonSummary":""}` },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "classroom_lesson",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    intro: { type: "string" },
                    knowledgePoints: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: { title: { type: "string" }, content: { type: "string" } },
                        required: ["title", "content"],
                        additionalProperties: false,
                      },
                    },
                    lessonSummary: { type: "string" },
                  },
                  required: ["intro", "knowledgePoints", "lessonSummary"],
                  additionalProperties: false,
                },
              },
            },
          });

          let lessonData: { intro: string; knowledgePoints: Array<{ title: string; content: string }>; lessonSummary: string };
          try {
            lessonData = JSON.parse(genResponse.choices[0]?.message?.content ?? "{}");
          } catch {
            continue; // 解析失敗跳過
          }

          const now = Date.now();
          const [existing] = await db.select({ id: aiClassroomLessons.id })
            .from(aiClassroomLessons)
            .where(and(eq(aiClassroomLessons.bookId, input.bookId), eq(aiClassroomLessons.chapterId, chapter.id)))
            .limit(1);

          if (existing) {
            await db.update(aiClassroomLessons)
              .set({ intro: lessonData.intro, knowledgePoints: lessonData.knowledgePoints, lessonSummary: lessonData.lessonSummary, status: "ready", isEdited: 0, updatedAt: now })
              .where(eq(aiClassroomLessons.id, existing.id));
          } else {
            await db.insert(aiClassroomLessons).values({
              bookId: input.bookId,
              chapterId: chapter.id,
              intro: lessonData.intro,
              knowledgePoints: lessonData.knowledgePoints,
              lessonSummary: lessonData.lessonSummary,
              status: "ready",
              isEdited: 0,
              createdAt: now,
              updatedAt: now,
            });
          }
          generated++;
        } catch {
          // 單一章節生成失敗不影響其他章節
        }
      }

      return { success: true, generated, skipped, total: chapters.length };
    }),

  // ==================== 建議問題快取管理 ====================

  /**
   * 取得建議問題快取列表
   */
  getSuggestionCache: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(100).default(50),
      search: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks, bookSuggestionCache } = await import("../../drizzle/schema");

      const conditions: SQL[] = [];
      if (input.bookId) conditions.push(eq(bookSuggestionCache.bookId, input.bookId));
      if (input.search) conditions.push(like(bookSuggestionCache.question, `%${input.search}%`));

      const offset = (input.page - 1) * input.pageSize;
      const rows = await db
        .select({
          id: bookSuggestionCache.id,
          bookId: bookSuggestionCache.bookId,
          question: bookSuggestionCache.question,
          createdAt: bookSuggestionCache.createdAt,
          bookTitle: smartBooks.title,
        })
        .from(bookSuggestionCache)
        .leftJoin(smartBooks, eq(bookSuggestionCache.bookId, smartBooks.id))
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(bookSuggestionCache.createdAt))
        .limit(input.pageSize)
        .offset(offset);

      const [{ total }] = await db
        .select({ total: count() })
        .from(bookSuggestionCache)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      // 取得所有書本的建議問題數量
      const bookStats = await db
        .select({
          bookId: bookSuggestionCache.bookId,
          bookTitle: smartBooks.title,
          cnt: count(),
        })
        .from(bookSuggestionCache)
        .leftJoin(smartBooks, eq(bookSuggestionCache.bookId, smartBooks.id))
        .groupBy(bookSuggestionCache.bookId, smartBooks.title);

      return { rows, total, bookStats };
    }),

  /**
   * 刪除指定建議問題
   */
  deleteSuggestion: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { bookSuggestionCache } = await import("../../drizzle/schema");
      await db.delete(bookSuggestionCache).where(eq(bookSuggestionCache.id, input.id));
      return { success: true };
    }),

  /**
   * 批次刪除建議問題
   */
  deleteSuggestionBatch: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { bookSuggestionCache } = await import("../../drizzle/schema");
      if (input.ids.length === 0) return { success: true, deleted: 0 };
      await db.delete(bookSuggestionCache).where(inArrayDrizzle(bookSuggestionCache.id, input.ids));
      return { success: true, deleted: input.ids.length };
    }),

  /**
   * 清除指定書本的建議問題快取（重新生成）
   */
  clearSuggestionCache: protectedProcedure
    .input(z.object({ bookId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { bookSuggestionCache } = await import("../../drizzle/schema");
      if (input.bookId) {
        await db.delete(bookSuggestionCache).where(eq(bookSuggestionCache.bookId, input.bookId));
      } else {
        await db.delete(bookSuggestionCache);
      }
      return { success: true };
    }),

  // 強制 AI 重新生成某本書的建議問題（存入 book_custom_suggestions）
  generateSuggestions: protectedProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { smartBooks, smartBookChapters, bookCustomSuggestions } = await import('../../drizzle/schema');

      // 取書本名稱
      const bookRow = await db.select({ title: smartBooks.title }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
      const bookTitle = bookRow[0]?.title ?? '';

      // 取前 10 個章節標題
      const chapters = await db
        .select({ title: smartBookChapters.title })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(smartBookChapters.startPage)
        .limit(10);
      const chapterTitles = chapters.map((c: any) => c.title).filter(Boolean);
      const contextHint = chapterTitles.length > 0 ? `書本章節：${chapterTitles.join('、')}` : '';

      // 呼叫 AI 生成
      const aiRes = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一個專業的考試輔導老師。請根據書本名稱和章節資訊，生成 8 個學生最常問、最有學習價值的問題。問題要具體、有針對性，長度 10-25 字，結尾加「？」。回傳純 JSON 物件。' },
          { role: 'user', content: `書本：${bookTitle}\n${contextHint}\n\n請生成 8 個建議問題。` },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'suggestions',
            strict: true,
            schema: {
              type: 'object',
              properties: { questions: { type: 'array', items: { type: 'string' } } },
              required: ['questions'],
              additionalProperties: false,
            },
          },
        },
      });
      const parsed = JSON.parse(aiRes.choices[0].message.content as string);
      const aiQuestions: string[] = (parsed.questions ?? []).slice(0, 8).filter((q: string) => q && q.length >= 8);
      if (aiQuestions.length === 0) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 未能生成問題，請稍後再試' });

      // 累積生成：取得目前最大 sort_order，新問題接在後面；用 INSERT IGNORE 避免重複
      const [maxOrderRow] = await db.execute(
        sql`SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM book_custom_suggestions WHERE book_id = ${input.bookId}`
      ) as any;
      const baseOrder = (maxOrderRow?.[0]?.maxOrder ?? -1) + 1;
      const now = Date.now();
      let inserted = 0;
      for (let i = 0; i < aiQuestions.length; i++) {
        const result = await db.execute(
          sql`INSERT IGNORE INTO book_custom_suggestions (book_id, question, sort_order, is_active, source, created_at, updated_at) VALUES (${input.bookId}, ${aiQuestions[i]}, ${baseOrder + i}, 1, 'ai_generated', ${now}, ${now})`
        ) as any;
        if (result?.[0]?.affectedRows > 0) inserted++;
      }
      return { success: true, count: inserted, questions: aiQuestions };
    }),

  /** 取得章節申論題（學生端） */
  getChapterEssayQuestions: protectedProcedure
    .input(z.object({
      bookId: z.number(),
      chapterId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const conditions = input.chapterId
        ? and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId))
        : eq(smartBookEssayQuestions.bookId, input.bookId);
      const questions = await db
        .select()
        .from(smartBookEssayQuestions)
        .where(conditions)
        .orderBy(asc(smartBookEssayQuestions.chapterId), asc(smartBookEssayQuestions.id));
      return questions;
    }),

  /** AI 答案比較分析 */
  compareAiAnswers: protectedProcedure
    .input(z.object({
      answers: z.string(), // 多家 AI 的回答，已格式化為文字
    }))
    .mutation(async ({ ctx, input }) => {
      const { invokeLLM } = await import('../_core/llm');
      const response = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: `請用繁體中文簡潔回覆，直接輸出分析內容，不要有開頭宣告語。
對每個 AI 分別列出：
**【AI名稱】**
1. 答案正確性：正確 / 错誤（一句話說明）
2. 重點補充：（若有重要補充則列出，否則寫「無」）

**結論：**一句話總結正確答案。`,
          },
          {
            role: 'user',
            content: `以下是同一個問題，來自不同 AI 的回答，請分析答案正確性：

${input.answers}`,
          },
        ],
      });
      const content = response?.choices?.[0]?.message?.content ?? '無法取得分析結果';
      return content;
    }),
});
