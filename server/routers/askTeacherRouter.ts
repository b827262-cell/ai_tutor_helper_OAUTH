import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { askTeacherQuestions } from "../../drizzle/schema";
import { eq, desc, and, sql, inArray } from "drizzle-orm";
import { storagePut } from "../storage";
import { TRPCError } from "@trpc/server";

function randomSuffix() {
  return Math.random().toString(36).slice(2, 8);
}

export const askTeacherStudentRouter = router({
  // 學生提問
  ask: protectedProcedure
    .input(z.object({
      noteId: z.number().optional(),
      noteType: z.string().optional().default("note"),
      noteContent: z.string().optional(),
      questionText: z.string().min(1).max(2000),
      teacherId: z.number().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const now = Date.now();
      await db.insert(askTeacherQuestions).values({
        studentId: ctx.user.id,
        teacherId: input.teacherId ?? null,
        noteId: input.noteId ?? null,
        noteType: input.noteType ?? "note",
        noteContent: input.noteContent ?? null,
        questionText: input.questionText,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      });
      return { success: true };
    }),

  // 學生查詢自己的提問
  listMine: protectedProcedure
    .input(z.object({
      noteId: z.number().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const conditions: any[] = [eq(askTeacherQuestions.studentId, ctx.user.id)];
      if (input.noteId !== undefined) {
        conditions.push(eq(askTeacherQuestions.noteId, input.noteId));
      }
      const rows = await db
        .select()
        .from(askTeacherQuestions)
        .where(and(...conditions))
        .orderBy(desc(askTeacherQuestions.createdAt));
      return rows;
    }),

  // 查詢多個筆記的提問狀態（用於顯示標記）
  getNoteStatus: protectedProcedure
    .input(z.object({ noteIds: z.array(z.number()) }))
    .query(async ({ ctx, input }) => {
      if (!input.noteIds.length) return {} as Record<number, { status: string; repliedCount: number; pendingCount: number }>;
      const db = await getDb();
      const rows = await db
        .select({
          noteId: askTeacherQuestions.noteId,
          status: askTeacherQuestions.status,
        })
        .from(askTeacherQuestions)
        .where(
          and(
            eq(askTeacherQuestions.studentId, ctx.user.id),
            inArray(askTeacherQuestions.noteId, input.noteIds)
          )
        );
      const result: Record<number, { status: string; repliedCount: number; pendingCount: number }> = {};
      for (const row of rows) {
        if (row.noteId !== null && row.noteId !== undefined) {
          if (!result[row.noteId]) result[row.noteId] = { status: row.status, repliedCount: 0, pendingCount: 0 };
          if (row.status === 'replied') {
            result[row.noteId].repliedCount++;
            result[row.noteId].status = 'replied';
          } else {
            result[row.noteId].pendingCount++;
            if (result[row.noteId].status !== 'replied') result[row.noteId].status = 'pending';
          }
        }
      }
      return result;
    }),
});

export const askTeacherAdminRouter = router({
  // 老師查詢所有提問
  list: protectedProcedure
    .input(z.object({
      teacherId: z.number().optional(),
      status: z.enum(["pending", "replied", "all"]).optional().default("all"),
      page: z.number().optional().default(1),
      pageSize: z.number().optional().default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      const conditions: any[] = [];
      if (input.teacherId) conditions.push(eq(askTeacherQuestions.teacherId, input.teacherId));
      if (input.status !== "all") conditions.push(eq(askTeacherQuestions.status, input.status as "pending" | "replied"));

      const offset = (input.page - 1) * input.pageSize;
      const rows = await db
        .select()
        .from(askTeacherQuestions)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(askTeacherQuestions.createdAt))
        .limit(input.pageSize)
        .offset(offset);

      const [{ count }] = await db
        .select({ count: sql<number>`count(*)` })
        .from(askTeacherQuestions)
        .where(conditions.length ? and(...conditions) : undefined);

      return { rows, total: count };
    }),

  // 查詢單一提問詳情
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      const [row] = await db
        .select()
        .from(askTeacherQuestions)
        .where(eq(askTeacherQuestions.id, input.id));
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
      return row;
    }),

  // 老師回覆（文字 + 可選截圖）
  reply: protectedProcedure
    .input(z.object({
      id: z.number(),
      replyText: z.string().min(1).max(5000),
      replyImageBase64: z.string().optional(),
      replyImageMime: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      let replyImageUrl: string | null = null;
      if (input.replyImageBase64 && input.replyImageMime) {
        const buf = Buffer.from(input.replyImageBase64, "base64");
        const ext = input.replyImageMime.split("/")[1] || "jpg";
        const key = `ask-teacher-replies/${input.id}-${randomSuffix()}.${ext}`;
        const { url } = await storagePut(key, buf, input.replyImageMime);
        replyImageUrl = url;
      }
      const now = Date.now();
      await db
        .update(askTeacherQuestions)
        .set({
          replyText: input.replyText,
          ...(replyImageUrl ? { replyImageUrl } : {}),
          status: "replied",
          repliedAt: now,
          updatedAt: now,
        })
        .where(eq(askTeacherQuestions.id, input.id));
      return { success: true };
    }),

  // 刪除提問
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const db = await getDb();
      await db.delete(askTeacherQuestions).where(eq(askTeacherQuestions.id, input.id));
      return { success: true };
    }),
});
