import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { calendarEvents } from "../../drizzle/schema";
import { and, eq, or, gte, lte, desc, asc } from "drizzle-orm";

/**
 * 智能考情（行事曆）路由
 * - 個人事件：僅建立者可見
 * - 班級/考試/EDM 事件：管理員建立，依科目篩選顯示給學員
 */
export const calendarRouter = router({
  /**
   * 取得事件列表（依月份 + 科目篩選）
   */
  getEvents: protectedProcedure
    .input(
      z.object({
        yearMonth: z.string(), // YYYY-MM
        subjectId: z.number().optional(),
        bookId: z.number().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const userId = ctx.user.id;
      const isAdmin = ctx.user.role === "admin";

      const startDate = `${input.yearMonth}-01`;
      const endDate = `${input.yearMonth}-31`;

      // 取得個人事件（自己建立的）
      const personalEvents = await db
        .select()
        .from(calendarEvents)
        .where(
          and(
            eq(calendarEvents.createdBy, userId),
            eq(calendarEvents.visibility, "personal"),
            gte(calendarEvents.eventDate, startDate),
            lte(calendarEvents.eventDate, endDate)
          )
        )
        .orderBy(asc(calendarEvents.eventDate));

      // 取得公開事件（全班 visibility=all）
      // 依科目篩選：subjectId 為 null 表示全站公告，或符合指定科目
      let publicQuery = db
        .select()
        .from(calendarEvents)
        .where(
          and(
            eq(calendarEvents.visibility, "all"),
            gte(calendarEvents.eventDate, startDate),
            lte(calendarEvents.eventDate, endDate)
          )
        );

      const publicEvents = await publicQuery.orderBy(
        desc(calendarEvents.isPinned),
        asc(calendarEvents.eventDate)
      );

      // 篩選符合科目的公開事件
      const filteredPublic = publicEvents.filter((ev) => {
        // 沒有指定科目的事件（全站公告）
        if (!ev.subjectId && !ev.bookId) return true;
        // 符合指定科目
        if (input.subjectId && ev.subjectId === input.subjectId) return true;
        // 符合指定書本
        if (input.bookId && ev.bookId === input.bookId) return true;
        return false;
      });

      return [...filteredPublic, ...personalEvents].sort((a, b) =>
        a.eventDate.localeCompare(b.eventDate)
      );
    }),

  /**
   * 新增事件
   * - 一般學員只能新增個人事件
   * - 管理員可新增班級/考試/EDM 事件
   */
  createEvent: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1, "標題不能為空").max(255),
        description: z.string().optional(),
        eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "日期格式需為 YYYY-MM-DD"),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        eventType: z.enum(["exam", "class", "personal", "reminder", "edm"]).default("personal"),
        visibility: z.enum(["all", "personal"]).default("personal"),
        subjectId: z.number().optional(),
        bookId: z.number().optional(),
        externalUrl: z.string().url().optional().or(z.literal("")),
        color: z.string().default("blue"),
        isPinned: z.boolean().default(false),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const isAdmin = ctx.user.role === "admin";

      // 非管理員只能建立個人事件
      if (!isAdmin && (input.visibility === "all" || input.eventType !== "personal")) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理員可以建立班級公告或考試資訊",
        });
      }

      const now = Date.now();
      await db.insert(calendarEvents).values({
        title: input.title,
        description: input.description || null,
        eventDate: input.eventDate,
        startTime: input.startTime || null,
        endTime: input.endTime || null,
        eventType: input.eventType,
        visibility: input.visibility,
        subjectId: input.subjectId || null,
        bookId: input.bookId || null,
        externalUrl: input.externalUrl || null,
        color: input.color,
        createdBy: ctx.user.id,
        isPinned: input.isPinned ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });

      return { success: true };
    }),

  /**
   * 更新事件
   */
  updateEvent: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        color: z.string().optional(),
        isPinned: z.boolean().optional(),
        externalUrl: z.string().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const isAdmin = ctx.user.role === "admin";

      // 確認事件存在且有權限
      const [event] = await db
        .select()
        .from(calendarEvents)
        .where(eq(calendarEvents.id, input.id))
        .limit(1);

      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "事件不存在" });
      }

      if (!isAdmin && event.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "無權限修改此事件" });
      }

      const updates: Partial<typeof event> = { updatedAt: Date.now() };
      if (input.title !== undefined) updates.title = input.title;
      if (input.description !== undefined) updates.description = input.description;
      if (input.eventDate !== undefined) updates.eventDate = input.eventDate;
      if (input.startTime !== undefined) updates.startTime = input.startTime;
      if (input.endTime !== undefined) updates.endTime = input.endTime;
      if (input.color !== undefined) updates.color = input.color;
      if (input.isPinned !== undefined) updates.isPinned = input.isPinned ? 1 : 0;
      if (input.externalUrl !== undefined) updates.externalUrl = input.externalUrl;

      await db.update(calendarEvents).set(updates).where(eq(calendarEvents.id, input.id));

      return { success: true };
    }),

  /**
   * 刪除事件
   */
  deleteEvent: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const isAdmin = ctx.user.role === "admin";

      const [event] = await db
        .select()
        .from(calendarEvents)
        .where(eq(calendarEvents.id, input.id))
        .limit(1);

      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "事件不存在" });
      }

      if (!isAdmin && event.createdBy !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "無權限刪除此事件" });
      }

      await db.delete(calendarEvents).where(eq(calendarEvents.id, input.id));

      return { success: true };
    }),

  /**
   * 產生 .ics 檔案內容（單一事件）
   */
  generateIcs: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = getDb();

      const [event] = await db
        .select()
        .from(calendarEvents)
        .where(eq(calendarEvents.id, input.id))
        .limit(1);

      if (!event) {
        throw new TRPCError({ code: "NOT_FOUND", message: "事件不存在" });
      }

      // 產生 .ics 格式
      const dateStr = event.eventDate.replace(/-/g, "");
      const startDateTime = event.startTime
        ? `${dateStr}T${event.startTime.replace(":", "")}00`
        : dateStr;
      const endDateTime = event.endTime
        ? `${dateStr}T${event.endTime.replace(":", "")}00`
        : event.startTime
        ? `${dateStr}T${event.startTime.replace(":", "")}00`
        : dateStr;

      const isAllDay = !event.startTime;
      const dtStart = isAllDay ? `DTSTART;VALUE=DATE:${dateStr}` : `DTSTART:${startDateTime}`;
      const dtEnd = isAllDay ? `DTEND;VALUE=DATE:${dateStr}` : `DTEND:${endDateTime}`;

      const icsContent = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//iBrain 智匯//智能考情//ZH",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "BEGIN:VEVENT",
        `UID:ibrain-cal-${event.id}-${Date.now()}@ibrain.ai`,
        `SUMMARY:${event.title}`,
        dtStart,
        dtEnd,
        event.description ? `DESCRIPTION:${event.description.replace(/\n/g, "\\n")}` : "",
        `CREATED:${new Date(event.createdAt).toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
        "END:VEVENT",
        "END:VCALENDAR",
      ]
        .filter(Boolean)
        .join("\r\n");

      return { icsContent, filename: `${event.title}.ics` };
    }),

  /**
   * 取得近期重要事件（倒數計時用）
   */
  getUpcomingEvents: protectedProcedure
    .input(
      z.object({
        subjectId: z.number().optional(),
        bookId: z.number().optional(),
        limit: z.number().default(5),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const userId = ctx.user.id;
      const today = new Date().toISOString().split("T")[0];

      const events = await db
        .select()
        .from(calendarEvents)
        .where(
          and(
            gte(calendarEvents.eventDate, today),
            or(
              eq(calendarEvents.createdBy, userId),
              eq(calendarEvents.visibility, "all")
            )
          )
        )
        .orderBy(asc(calendarEvents.eventDate))
        .limit(50);

      // 篩選科目
      const filtered = events.filter((ev) => {
        if (ev.visibility === "personal") return ev.createdBy === userId;
        if (!ev.subjectId && !ev.bookId) return true;
        if (input.subjectId && ev.subjectId === input.subjectId) return true;
        if (input.bookId && ev.bookId === input.bookId) return true;
        return false;
      });

      return filtered.slice(0, input.limit);
    }),
});
