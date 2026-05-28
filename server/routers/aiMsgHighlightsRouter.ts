import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { aiMsgHighlights } from "../../drizzle/schema";
import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

const HighlightItemSchema = z.object({
  start: z.number(),
  end: z.number(),
  color: z.string(),
  text: z.string(),
});

export const aiMsgHighlightsRouter = router({
  // 取得某 session 所有訊息的螢光筆標記
  getBySession: protectedProcedure
    .input(z.object({ sessionId: z.string() }))
    .query(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db2
        .select()
        .from(aiMsgHighlights)
        .where(
          and(
            eq(aiMsgHighlights.userId, ctx.user.id),
            eq(aiMsgHighlights.sessionId, input.sessionId)
          )
        );
      // 轉成 { [msgIndex]: HighlightItem[] }
      const result: Record<number, z.infer<typeof HighlightItemSchema>[]> = {};
      for (const row of rows) {
        result[row.msgIndex] = row.highlights as z.infer<typeof HighlightItemSchema>[];
      }
      return result;
    }),

  // 儲存某訊息的螢光筆標記（upsert）
  save: protectedProcedure
    .input(z.object({
      sessionId: z.string(),
      msgIndex: z.number(),
      highlights: z.array(HighlightItemSchema),
    }))
    .mutation(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const now = Date.now();
      // 查詢是否已存在
      const existing = await db2
        .select({ id: aiMsgHighlights.id })
        .from(aiMsgHighlights)
        .where(
          and(
            eq(aiMsgHighlights.userId, ctx.user.id),
            eq(aiMsgHighlights.sessionId, input.sessionId),
            eq(aiMsgHighlights.msgIndex, input.msgIndex)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        await db2
          .update(aiMsgHighlights)
          .set({ highlights: input.highlights, updatedAt: now })
          .where(eq(aiMsgHighlights.id, existing[0].id));
      } else {
        await db2.insert(aiMsgHighlights).values({
          userId: ctx.user.id,
          sessionId: input.sessionId,
          msgIndex: input.msgIndex,
          highlights: input.highlights,
          createdAt: now,
          updatedAt: now,
        });
      }
      return { ok: true };
    }),

  // 清除某 session 所有標記
  clearSession: protectedProcedure
    .input(z.object({ sessionId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db2
        .delete(aiMsgHighlights)
        .where(
          and(
            eq(aiMsgHighlights.userId, ctx.user.id),
            eq(aiMsgHighlights.sessionId, input.sessionId)
          )
        );
      return { ok: true };
    }),
});
