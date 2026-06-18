import { z } from "zod";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import { videoCorses, videoUnits, videoKnowledgePoints, videoProgress, savedQa, videoUnitQuestions, tutorSubjectBooks, smartBooks, tutorSubjectVideoCourses } from "../../drizzle/schema";
import { eq, asc, and, desc, sql, inArray } from "drizzle-orm";
import { invokeLLM } from "../_core/llm-providers";

// ==================== 工具函數 ====================

/** 解析 SRT 字幕檔，回傳 { index, startSec, endSec, text } 陣列 */
function parseSRT(srtContent: string) {
  const blocks = srtContent.trim().replace(/\r\n/g, "\n").split(/\n\n+/);
  const entries: { index: number; startSec: number; endSec: number; text: string }[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 3) continue;
    const timeLine = lines[1];
    const match = timeLine.match(
      /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!match) continue;
    const startSec =
      parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]);
    const endSec =
      parseInt(match[5]) * 3600 + parseInt(match[6]) * 60 + parseInt(match[7]);
    const text = lines.slice(2).join(" ").trim();
    entries.push({ index: parseInt(lines[0]), startSec, endSec, text });
  }
  return entries;
}

/** 將秒數轉換為 SRT 時間格式 */
function secToSrtTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},000`;
}

/** 從 SRT 字幕中提取老師說話風格樣本（取中段 5-8 句，避免開場白）*/
function extractTeacherStyleSamples(srtContent: string, maxSamples = 6): string {
  const entries = parseSRT(srtContent);
  if (entries.length === 0) return "";
  // 取中段（跳過前 20% 和後 10%，避免開場白和結尾）
  const start = Math.floor(entries.length * 0.2);
  const end = Math.floor(entries.length * 0.9);
  const midEntries = entries.slice(start, end);
  // 每隔一段取一句，確保多樣性
  const step = Math.max(1, Math.floor(midEntries.length / maxSamples));
  const samples: string[] = [];
  for (let i = 0; i < midEntries.length && samples.length < maxSamples; i += step) {
    const text = midEntries[i].text.trim();
    // 過濾太短的句子（少於 10 字）
    if (text.length >= 10) samples.push(text);
  }
  return samples.join('\n');
}

/** 從 YouTube URL 提取 video ID */
function extractYouTubeId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

// ==================== 管理員 Router ====================

export const videoCourseAdminRouter = router({
  // 取得所有課程列表
  listCourses: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    const courses = await db2
      .select()
      .from(videoCorses)
      .orderBy(asc(videoCorses.sortOrder), asc(videoCorses.id));
    return courses;
  }),

  // 建立課程
  createCourse: adminProcedure
    .input(z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      subjectId: z.number().nullable().optional(),
      smartBookId: z.number().nullable().optional(),
      teacherName: z.string().optional(),
      teacherBio: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const now = Date.now();
      const [result] = await db2.insert(videoCorses).values({
        title: input.title,
        description: input.description ?? null,
        subjectId: input.subjectId ?? null,
        smartBookId: input.smartBookId ?? null,
        teacherName: input.teacherName ?? null,
        teacherBio: input.teacherBio ?? null,
        sortOrder: 0,
        isPublished: 0,
        createdAt: now,
        updatedAt: now,
      });
      return { id: (result as any).insertId };
    }),

  // 更新課程
  updateCourse: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).optional(),
      description: z.string().optional(),
      isPublished: z.number().optional(),
      subjectId: z.number().nullable().optional(),
      smartBookId: z.number().nullable().optional(),
      teacherName: z.string().nullable().optional(),
      teacherBio: z.string().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...rest } = input;
      await db2.update(videoCorses).set({ ...rest, updatedAt: Date.now() }).where(eq(videoCorses.id, id));
      return { success: true };
    }),

  // 刪除課程
  deleteCourse: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 刪除課程下的知識點和單元
      const units = await db2.select({ id: videoUnits.id }).from(videoUnits).where(eq(videoUnits.courseId, input.id));
      for (const unit of units) {
        await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.unitId, unit.id));
      }
      await db2.delete(videoUnits).where(eq(videoUnits.courseId, input.id));
      await db2.delete(videoCorses).where(eq(videoCorses.id, input.id));
      return { success: true };
    }),

  // 取得課程下的所有單元
  listUnits: adminProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const units = await db2
        .select()
        .from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder), asc(videoUnits.id));
      // 取得每個單元的知識點數量與題目統計
      const result = await Promise.all(units.map(async (unit) => {
        const points = await db2.select({ id: videoKnowledgePoints.id })
          .from(videoKnowledgePoints)
          .where(eq(videoKnowledgePoints.unitId, unit.id));
        const questions = await db2.select({ id: videoUnitQuestions.id, questionType: videoUnitQuestions.questionType })
          .from(videoUnitQuestions)
          .where(eq(videoUnitQuestions.unitId, unit.id));
        const choiceCount = questions.filter(q => q.questionType === 'choice').length;
        const essayCount = questions.filter(q => q.questionType === 'essay').length;
        // 不回傳完整 SRT 內容（可能很大），改用布林值
        const { srtContent, correctedSrt, ...unitWithoutSrt } = unit;
        return {
          ...unitWithoutSrt,
          hasSrt: !!srtContent,
          hasCorrectedSrt: !!correctedSrt,
          pointsCount: points.length,
          choiceCount,
          essayCount,
        };
      }));
      return result;
    }),

  // 建立單元（貼連結 + 上傳 SRT）
  createUnit: adminProcedure
    .input(z.object({
      courseId: z.number(),
      title: z.string().min(1),
      videoUrl: z.string().optional(),
      srtContent: z.string().optional(),
      videoStartSec: z.number().default(0),
      videoEndSec: z.number().default(0),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 計算排序
      const existing = await db2.select({ sortOrder: videoUnits.sortOrder })
        .from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder));
      const maxSort = existing.length > 0 ? Math.max(...existing.map(u => u.sortOrder)) + 1 : 0;
      const now = Date.now();
      const [result] = await db2.insert(videoUnits).values({
        courseId: input.courseId,
        title: input.title,
        videoUrl: input.videoUrl ?? null,
        srtContent: input.srtContent ?? null,
        videoStartSec: input.videoStartSec,
        videoEndSec: input.videoEndSec,
        aiStatus: input.srtContent ? "pending" : "none",
        sortOrder: maxSort,
        createdAt: now,
        updatedAt: now,
      });
      return { id: (result as any).insertId };
    }),

  // 更新單元
  updateUnit: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().optional(),
      videoUrl: z.string().optional(),
      srtContent: z.string().optional(),
      videoStartSec: z.number().optional(),
      videoEndSec: z.number().optional(),
      sortOrder: z.number().optional(),
      subtitlesEnabled: z.number().optional(), // 1=顯示, 0=隱藏
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...rest } = input;
      const updateData: any = { ...rest, updatedAt: Date.now() };
      if (rest.srtContent !== undefined) {
        updateData.aiStatus = "pending";
        updateData.correctedSrt = null;
      }
      await db2.update(videoUnits).set(updateData).where(eq(videoUnits.id, id));
      return { success: true };
    }),

  // 批次更新字幕開關
  batchToggleSubtitles: adminProcedure
    .input(z.object({
      unitIds: z.array(z.number()),
      subtitlesEnabled: z.number(), // 1=開啟, 0=關閉
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      for (const unitId of input.unitIds) {
        await db2.update(videoUnits)
          .set({ subtitlesEnabled: input.subtitlesEnabled, updatedAt: Date.now() })
          .where(eq(videoUnits.id, unitId));
      }
      return { success: true, count: input.unitIds.length };
    }),

  // 刪除單元
  deleteUnit: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.unitId, input.id));
      await db2.delete(videoUnits).where(eq(videoUnits.id, input.id));
      return { success: true };
    }),

  // 重新排序單元
  reorderUnits: adminProcedure
    .input(z.object({
      courseId: z.number(),
      unitIds: z.array(z.number()),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      for (let i = 0; i < input.unitIds.length; i++) {
        await db2.update(videoUnits)
          .set({ sortOrder: i, updatedAt: Date.now() })
          .where(and(eq(videoUnits.id, input.unitIds[i]), eq(videoUnits.courseId, input.courseId)));
      }
      return { success: true };
    }),

  // 取得單元詳情（含知識點）
  getUnit: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [unit] = await db2.select().from(videoUnits).where(eq(videoUnits.id, input.id));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND" });
      const points = await db2.select().from(videoKnowledgePoints)
        .where(eq(videoKnowledgePoints.unitId, input.id))
        .orderBy(asc(videoKnowledgePoints.sortOrder));
      return { ...unit, knowledgePoints: points };
    }),

  // AI 一鍵處理：校正字幕 + 生成知識點
  processUnit: adminProcedure
    .input(z.object({ unitId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [unit] = await db2.select().from(videoUnits).where(eq(videoUnits.id, input.unitId));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND" });
      if (!unit.srtContent) throw new TRPCError({ code: "BAD_REQUEST", message: "尚未上傳 SRT 字幕檔" });

      // 標記為處理中
      await db2.update(videoUnits).set({ aiStatus: "processing", updatedAt: Date.now() }).where(eq(videoUnits.id, input.unitId));

      try {
        const entries = parseSRT(unit.srtContent);
        console.log(`[processUnit] unitId=${input.unitId}, total entries=${entries.length}`);

        // Step 1: AI 校正字幕（分批處理，每批最多 150 條）
        const BATCH_SIZE = 150;
        let correctedSrt = unit.srtContent;
        try {
          const batches: typeof entries[] = [];
          for (let i = 0; i < entries.length; i += BATCH_SIZE) {
            batches.push(entries.slice(i, i + BATCH_SIZE));
          }
          console.log(`[processUnit] correction batches: ${batches.length}`);

          const correctedBatches: string[] = [];
          for (let bi = 0; bi < batches.length; bi++) {
            const batchSrt = batches[bi].map(e =>
              `${e.index}\n${secToSrtTime(e.startSec)} --> ${secToSrtTime(e.endSec)}\n${e.text}`
            ).join("\n\n");
            console.log(`[processUnit] correcting batch ${bi + 1}/${batches.length}`);
            const corrResp = await invokeLLM({
              messages: [
                {
                  role: "system",
                  content: `你是一位專業的字幕校正助手。請校正以下語音辨識字幕中的錯誤，包含：
1. 錯別字（如「字案」→「資安」、「語言老師」→「老師」）
2. 專業術語（如 OSI、TCP/IP、DNS 等）
3. 斷句不自然的地方
4. 口語化的贍詞可適度保留，但明顯的辨識錯誤要修正
請保持原始的時間戳記格式，只修改文字內容，回傳完整的 SRT 格式。`,
                },
                { role: "user", content: batchSrt },
              ],
            });
            const corrBatch = corrResp.choices?.[0]?.message?.content ?? batchSrt;
            correctedBatches.push(corrBatch.trim());
          }
          correctedSrt = correctedBatches.join("\n\n");
          console.log(`[processUnit] correction done, corrected length=${correctedSrt.length}`);
        } catch (corrErr: any) {
          console.error(`[processUnit] correction failed: ${corrErr.message}, using original SRT`);
          correctedSrt = unit.srtContent; // 校正失敗就用原始字幕
        }

        // Step 2: AI 生成知識點（含時間戳記）
        // 使用校正後的字幕來生成知識點
        const correctedEntries = parseSRT(correctedSrt);
        const totalSec = correctedEntries.length > 0 ? correctedEntries[correctedEntries.length - 1].endSec : 0;
        const totalMin = Math.floor(totalSec / 60);

        // 均勻採樣：從字幕中均勻抽取最多 80 個代表性片段
        // 避免字幕條目太多導致 AI 上下文被截斷，無法看到影片後半段
        const MAX_SAMPLES = 80;
        let sampledEntries = correctedEntries;
        if (correctedEntries.length > MAX_SAMPLES) {
          const step = correctedEntries.length / MAX_SAMPLES;
          sampledEntries = Array.from({ length: MAX_SAMPLES }, (_, i) => correctedEntries[Math.floor(i * step)]);
          // 必須包含第一条和最後一条，確保時間範圍完整
          if (sampledEntries[0] !== correctedEntries[0]) sampledEntries.unshift(correctedEntries[0]);
          if (sampledEntries[sampledEntries.length - 1] !== correctedEntries[correctedEntries.length - 1]) {
            sampledEntries.push(correctedEntries[correctedEntries.length - 1]);
          }
        }
        const correctedFullText = sampledEntries.map(e => `[${secToSrtTime(e.startSec)}] ${e.text}`).join("\n");

        console.log(`[processUnit] generating knowledge points, sampled=${sampledEntries.length}, totalSec=${totalSec}`);
        const pointsResp = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一位課程設計助手。請根據以下課程字幕內容，分析並切割出 3-8 個知識點。
每個知識點需包含：
- 標題（簡短、清楚，10字以內）
- 摘要（2-3句話說明此知識點的核心內容）
- 開始時間（startSec，秒數整數）
- 結束時間（endSec，秒數整數）

「時間碼規則」（非常重要）：
1. startSec 和 endSec 必須是字幕中實際出現過的時間戳記轉換而來的秒數。
2. 不得自行發明時間數字，必須從字幕中的 [HH:MM:SS] 戳記提取。
3. 每個知識點的 startSec 必須小於 endSec。
4. 全片字幕總長為 ${totalMin} 分鐘（${totalSec} 秒），所有知識點的時間範圍必須在 0 ~ ${totalSec} 秒之間。
5. 知識點的時間範圍不得重疊。

切割原則：
- 每個知識點 1-5 分鐘
- 依主題轉換切割
- 避免切在句子中間

請以 JSON 格式回傳，格式如下：
{
  "title": "建議的單元標題",
  "points": [
    { "title": "知識點標題", "summary": "摘要內容", "startSec": 0, "endSec": 120 }
  ]
}`,
            },
            { role: "user", content: correctedFullText },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "knowledge_points",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  points: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        title: { type: "string" },
                        summary: { type: "string" },
                        startSec: { type: "integer" },
                        endSec: { type: "integer" },
                      },
                      required: ["title", "summary", "startSec", "endSec"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["title", "points"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = pointsResp.choices?.[0]?.message?.content ?? "{}";
        let parsed: { title?: string; points?: Array<{ title: string; summary: string; startSec: number; endSec: number }> } = {};
        try {
          parsed = JSON.parse(content);
        } catch {
          parsed = { points: [] };
        }

        // 刪除舊知識點
        await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.unitId, input.unitId));

        // 插入新知識點
        const points = parsed.points ?? [];
        for (let i = 0; i < points.length; i++) {
          await db2.insert(videoKnowledgePoints).values({
            unitId: input.unitId,
            title: points[i].title,
            summary: points[i].summary,
            startSec: points[i].startSec,
            endSec: points[i].endSec,
            sortOrder: i,
          });
        }

        // 更新單元：儲存校正字幕、AI 生成的標題、標記完成
        const updateData: any = {
          correctedSrt,
          aiStatus: "done",
          updatedAt: Date.now(),
        };
        if (parsed.title) {
          updateData.title = parsed.title;
        }
        await db2.update(videoUnits).set(updateData).where(eq(videoUnits.id, input.unitId));

        return {
          success: true,
          title: parsed.title ?? unit.title,
          pointsCount: points.length,
        };
      } catch (err: any) {
        console.error(`[processUnit] FAILED unitId=${input.unitId}:`, err.message, err.stack?.slice(0, 500));
        await db2.update(videoUnits).set({ aiStatus: "error", updatedAt: Date.now() }).where(eq(videoUnits.id, input.unitId));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `AI 處理失敗：${err.message}` });
      }
    }),

  // 更新知識點
  updateKnowledgePoint: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().optional(),
      summary: z.string().optional(),
      startSec: z.number().optional(),
      endSec: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const { id, ...rest } = input;
      await db2.update(videoKnowledgePoints).set(rest).where(eq(videoKnowledgePoints.id, id));
      return { success: true };
    }),

  // 刪除知識點
  deleteKnowledgePoint: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.id, input.id));
      return { success: true };
    }),

  // 手動新增知識點（輸入時間範圍，AI 從 SRT 擷取字幕並生成摘要）
  addKnowledgePoint: adminProcedure
    .input(z.object({
      unitId: z.number(),
      title: z.string().min(1),
      startSec: z.number().min(0),
      endSec: z.number().min(0),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // 取得單元的 SRT 字幕
      const [unit] = await db2.select().from(videoUnits).where(eq(videoUnits.id, input.unitId));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND", message: "單元不存在" });

      // 從 SRT 擷取指定時間範圍內的字幕文字
      const srtSource = unit.correctedSrt || unit.srtContent || "";
      let summary = "";
      if (srtSource) {
        const entries = parseSRT(srtSource);
        const segmentTexts = entries
          .filter(e => e.startSec >= input.startSec && e.endSec <= input.endSec + 5)
          .map(e => e.text)
          .join("\n");

        if (segmentTexts.trim()) {
          // 呼叫 AI 根據這段字幕生成摘要
          const resp = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一位課程設計助手。請根據以下課程字幕片段，為知識點「${input.title}」撰寫 2-3 句話的摘要，說明此段的核心內容。請直接輸出摘要文字，不要加任何前綴。`,
              },
              { role: "user", content: segmentTexts },
            ],
          });
          summary = resp.choices?.[0]?.message?.content?.trim() ?? "";
        }
      }

      // 計算 sortOrder（依 startSec 排序）
      const existingPoints = await db2
        .select()
        .from(videoKnowledgePoints)
        .where(eq(videoKnowledgePoints.unitId, input.unitId))
        .orderBy(asc(videoKnowledgePoints.startSec));

      // 插入新知識點
      const [inserted] = await db2.insert(videoKnowledgePoints).values({
        unitId: input.unitId,
        title: input.title,
        summary,
        startSec: input.startSec,
        endSec: input.endSec,
        sortOrder: input.startSec, // 用 startSec 作為 sortOrder，確保排序正確
      });

      // 重新整理所有知識點的 sortOrder（依 startSec 重新編號）
      const allPoints = await db2
        .select()
        .from(videoKnowledgePoints)
        .where(eq(videoKnowledgePoints.unitId, input.unitId))
        .orderBy(asc(videoKnowledgePoints.startSec));

      for (let i = 0; i < allPoints.length; i++) {
        await db2.update(videoKnowledgePoints)
          .set({ sortOrder: i })
          .where(eq(videoKnowledgePoints.id, allPoints[i].id));
      }

      return { success: true, summary };
    }),

  // 更新校正後字幕（手動編輯後覆蓋）
  updateCorrectedSrt: adminProcedure
    .input(z.object({
      unitId: z.number(),
      correctedSrt: z.string(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db2.update(videoUnits)
        .set({ correctedSrt: input.correctedSrt, updatedAt: Date.now() })
        .where(eq(videoUnits.id, input.unitId));
      return { success: true };
    }),

  // ==================== SRT 分段分析 ====================
  analyzeSrtSegments: adminProcedure
    .input(z.object({ srtContent: z.string().min(10) }))
    .mutation(async ({ input }) => {
      const entries = parseSRT(input.srtContent);
      if (entries.length === 0)
        throw new TRPCError({ code: "BAD_REQUEST", message: "無法解析 SRT 內容" });

      const totalSec = entries[entries.length - 1]?.endSec ?? 0;
      const totalMin = Math.floor(totalSec / 60);

      // 均勻採樣：每 30 秒取一條字幕，確保涵蓋全片內容
      const SAMPLE_INTERVAL_SEC = 30;
      const sampledEntries: typeof entries = [];
      let nextSampleSec = 0;
      for (const e of entries) {
        if (e.startSec >= nextSampleSec) {
          sampledEntries.push(e);
          nextSampleSec = e.startSec + SAMPLE_INTERVAL_SEC;
        }
      }
      // 最後一條必須包含
      const lastEntry = entries[entries.length - 1];
      if (lastEntry && sampledEntries[sampledEntries.length - 1]?.index !== lastEntry.index) {
        sampledEntries.push(lastEntry);
      }

      const sample = sampledEntries.map(e => {
        const hh = String(Math.floor(e.startSec / 3600)).padStart(2, "0");
        const mm = String(Math.floor((e.startSec % 3600) / 60)).padStart(2, "0");
        const ss = String(e.startSec % 60).padStart(2, "0");
        return `[${hh}:${mm}:${ss}] ${e.text}`;
      }).join("\n");

      const prompt = `你是一位專業的課程內容分析師。以下是一段教學影片的 SRT 字幕內容（共 ${entries.length} 條，影片總長約 ${totalMin} 分鐘）。
以下字幕為每 30 秒均勻採樣，共 ${sampledEntries.length} 條，涵蓋影片全程。

請仔細分析字幕內容，依據實際的「知識重點變化」來切割影片。

切割原則：
1. 每當講者開始介紹一個新的主題、概念、技術或方法時，就是一個切割點
2. 每段應概念完整、主題明確，不要在同一知識點中間切斷
3. 每段時長建議 4~7 分鐘，超過 8 分鐘的段落必須再拆分
4. 不限制段數，完全依據內容重點來决定（通常 5~10 段）
5. 每段標題要具體說明該段的知識重點（例：「對稱加密原理與 RSA 演算」）
6. 最後一段的結束時間必須是影片結尾（${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}:00）

切割點精確度要求（非常重要）：
- 切割點必須落在一個完整概念結束、下一個概念尚未開始的位置
- 切割點不能落在句子中間，必須是一個完整句子結束後
- 切割點不能落在「好」、「那」、「OK」、「了解」等過渡語上，要等到真正的新主題開始
- start 時間要是新主題第一句話的時間點，end 時間要是該主題最後一句話結束的時間點

字幕內容（每 30 秒均勻採樣，全片涵蓋）：
${sample}

請以 JSON 格式回傳，格式如下：
{
  "total_duration_min": ${totalMin},
  "suggested_segments": [
    {
      "part": 1,
      "label": "具體知識重點名稱（例：對稱加密原理）",
      "start": "HH:MM:SS",
      "end": "HH:MM:SS",
      "reason": "此段對應的知識重點與切割依據"
    }
  ]
}`;

      const resp = await invokeLLM({
        messages: [
          { role: "system", content: "你是課程內容分析師，只回傳 JSON，不加任何說明文字。" },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
      });

      const raw = resp.choices?.[0]?.message?.content ?? "{}";
      let parsed: {
        total_duration_min?: number;
        suggested_segments?: { part: number; label: string; start: string; end: string; reason: string }[];
      };
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 回傳格式錯誤，請重試" });
      }

      // 後處理：修正 AI 可能輸出的錯誤時間格式（把 MM:SS:00 轉為 HH:MM:SS）
      const fixTimeFormat = (t: string): string => {
        if (!t) return t;
        const parts = t.split(":");
        if (parts.length === 3) {
          const a = parseInt(parts[0]);
          const b = parseInt(parts[1]);
          const c = parseInt(parts[2]);
          // 如果解析出的時間（以 HH:MM:SS 解讀）超過影片總長，
          // 且第三部分是 00，嘗試以 MM:SS 重新解讀
          if (c === 0 && (a * 3600 + b * 60) > totalSec && b < 60) {
            const totalSeconds = a * 60 + b;
            const hh = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
            const mm = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
            const ss = String(totalSeconds % 60).padStart(2, "0");
            return `${hh}:${mm}:${ss}`;
          }
        }
        return t;
      };
      const segments = (parsed.suggested_segments ?? []).map(seg => ({
        ...seg,
        start: fixTimeFormat(seg.start),
        end: fixTimeFormat(seg.end),
      }));
      return {
        total_duration_min: parsed.total_duration_min ?? totalMin,
        suggested_segments: segments,
        entry_count: entries.length,
      };
    }),

  // ==================== 批次建立單元 ====================
  batchCreateUnits: adminProcedure
    .input(z.object({
      courseId: z.number(),
      units: z.array(z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        videoUrl: z.string().optional(),
        srtContent: z.string().optional(),
        videoStartSec: z.number().default(0),
        videoEndSec: z.number().default(0),
        // 從 segments.json 直接帶入的知識點（不需 AI）
        knowledgePoints: z.array(z.object({
          title: z.string(),
          summary: z.string().optional(),
          startSec: z.number(),
          endSec: z.number(),
        })).optional(),
      })),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 取得目前最大排序
      const existing = await db2.select({ sortOrder: videoUnits.sortOrder })
        .from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder));
      let maxSort = existing.length > 0 ? Math.max(...existing.map(u => u.sortOrder)) + 1 : 0;
      const now = Date.now();
      const createdIds: number[] = [];
      for (const unit of input.units) {
        const hasKp = unit.knowledgePoints && unit.knowledgePoints.length > 0;
        const [result] = await db2.insert(videoUnits).values({
          courseId: input.courseId,
          title: unit.title,
          videoUrl: unit.videoUrl ?? null,
          description: unit.description ?? null,
          srtContent: unit.srtContent ?? null,
          videoStartSec: unit.videoStartSec,
          videoEndSec: unit.videoEndSec,
          // 若已有知識點則標記 done，否則依 SRT 決定
          aiStatus: hasKp ? "done" : (unit.srtContent ? "pending" : "none"),
          sortOrder: maxSort++,
          createdAt: now,
          updatedAt: now,
        });
        const unitId = (result as any).insertId;
        createdIds.push(unitId);
        // 同步建立知識點
        if (hasKp) {
          for (let i = 0; i < unit.knowledgePoints!.length; i++) {
            const kp = unit.knowledgePoints![i];
            await db2.insert(videoKnowledgePoints).values({
              unitId,
              title: kp.title,
              summary: kp.summary ?? null,
              startSec: kp.startSec,
              endSec: kp.endSec,
              sortOrder: i,
            });
          }
        }
      }
      return { createdCount: createdIds.length, ids: createdIds };
    }),

  // ==================== 批次刪除單元 ====================
  batchDeleteUnits: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1) }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      for (const id of input.ids) {
        await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.unitId, id));
        await db2.delete(videoUnits).where(eq(videoUnits.id, id));
      }
      return { deletedCount: input.ids.length };
    }),

  // ==================== 批次 AI 字幕校正（背景逐一處理） ====================
  batchProcessUnits: adminProcedure
    .input(z.object({ courseId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      // 取得所有有 SRT 但尚未 AI 處理的單元
      const units = await db2.select().from(videoUnits)
        .where(and(eq(videoUnits.courseId, input.courseId)))
        .orderBy(asc(videoUnits.sortOrder));
      const pendingUnits = units.filter(u => u.srtContent && (u.aiStatus === "pending" || u.aiStatus === "none"));
      if (pendingUnits.length === 0) return { processedCount: 0, skippedCount: units.length };

      let processedCount = 0;
      for (const unit of pendingUnits) {
        try {
          await db2.update(videoUnits).set({ aiStatus: "processing", updatedAt: Date.now() }).where(eq(videoUnits.id, unit.id));
          const entries = parseSRT(unit.srtContent!);
          // 字幕校正
          const BATCH_SIZE = 150;
          let correctedSrt = unit.srtContent!;
          try {
            const batches: typeof entries[] = [];
            for (let i = 0; i < entries.length; i += BATCH_SIZE) batches.push(entries.slice(i, i + BATCH_SIZE));
            const correctedBatches: string[] = [];
            for (const batch of batches) {
              const batchSrt = batch.map(e => `${e.index}\n${secToSrtTime(e.startSec)} --> ${secToSrtTime(e.endSec)}\n${e.text}`).join("\n\n");
              const corrResp = await invokeLLM({
                messages: [
                  { role: "system", content: `你是一位專業的字幕校正助手。請校正以下語音辨識字幕中的錯誤，包含：\n1. 錯別字（如「字案」→「資安」）\n2. 專業術語\n3. 斷句不自然的地方\n請保持原始的時間戳記格式，只修改文字內容，回傳完整的 SRT 格式。` },
                  { role: "user", content: batchSrt },
                ],
              });
              correctedBatches.push((corrResp.choices?.[0]?.message?.content ?? batchSrt).trim());
            }
            correctedSrt = correctedBatches.join("\n\n");
          } catch { /* 校正失敗用原始字幕 */ }

          await db2.update(videoUnits).set({ correctedSrt, aiStatus: "done", updatedAt: Date.now() }).where(eq(videoUnits.id, unit.id));
          processedCount++;
        } catch (err: any) {
          console.error(`[batchProcessUnits] unitId=${unit.id} failed:`, err.message);
          await db2.update(videoUnits).set({ aiStatus: "error", updatedAt: Date.now() }).where(eq(videoUnits.id, unit.id));
        }
      }
      return { processedCount, skippedCount: units.length - pendingUnits.length };
    }),

  // ==================== 全部 AI 重新分析知識點（覆蓋現有知識點） ====================
  batchReanalyzeKnowledgePoints: adminProcedure
    .input(z.object({ courseId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const units = await db2.select().from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder));
      const eligible = units.filter(u => u.srtContent || u.correctedSrt);
      if (eligible.length === 0) return { processedCount: 0 };

      let processedCount = 0;
      for (const unit of eligible) {
        try {
          const srtSource = unit.correctedSrt || unit.srtContent!;
          const correctedEntries = parseSRT(srtSource);
          const totalSec = correctedEntries.length > 0 ? correctedEntries[correctedEntries.length - 1].endSec : 0;
          const totalMin = Math.floor(totalSec / 60);
          const MAX_SAMPLES = 80;
          let sampledEntries = correctedEntries;
          if (correctedEntries.length > MAX_SAMPLES) {
            const step = correctedEntries.length / MAX_SAMPLES;
            sampledEntries = Array.from({ length: MAX_SAMPLES }, (_, i) => correctedEntries[Math.floor(i * step)]);
            if (sampledEntries[0] !== correctedEntries[0]) sampledEntries.unshift(correctedEntries[0]);
            if (sampledEntries[sampledEntries.length - 1] !== correctedEntries[correctedEntries.length - 1]) sampledEntries.push(correctedEntries[correctedEntries.length - 1]);
          }
          const fullText = sampledEntries.map(e => `[${secToSrtTime(e.startSec)}] ${e.text}`).join("\n");

          const pointsResp = await invokeLLM({
            messages: [
              { role: "system", content: `你是一位課程設計助手。請根據以下課程字幕內容，分析並切割出 3-8 個知識點。每個知識點需包含：標題（10字以內）、摘要（2-3句話）、startSec（秒數整數）、endSec（秒數整數）。時間碼必須來自字幕中實際出現的時間戳記，全片總長 ${totalSec} 秒。請以 JSON 格式回傳：{"title":"建議標題","points":[{"title":"","summary":"","startSec":0,"endSec":0}]}` },
              { role: "user", content: fullText },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "knowledge_points",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    points: { type: "array", items: { type: "object", properties: { title: { type: "string" }, summary: { type: "string" }, startSec: { type: "integer" }, endSec: { type: "integer" } }, required: ["title", "summary", "startSec", "endSec"], additionalProperties: false } },
                  },
                  required: ["title", "points"],
                  additionalProperties: false,
                },
              },
            },
          });

          const content = pointsResp.choices?.[0]?.message?.content ?? "{}";
          let parsed: { title?: string; points?: Array<{ title: string; summary: string; startSec: number; endSec: number }> } = {};
          try { parsed = JSON.parse(content); } catch { parsed = { points: [] }; }

          // 刪除舊知識點並插入新的
          await db2.delete(videoKnowledgePoints).where(eq(videoKnowledgePoints.unitId, unit.id));
          const points = parsed.points ?? [];
          for (let i = 0; i < points.length; i++) {
            await db2.insert(videoKnowledgePoints).values({
              unitId: unit.id, title: points[i].title, summary: points[i].summary,
              startSec: points[i].startSec, endSec: points[i].endSec, sortOrder: i,
            });
          }
          await db2.update(videoUnits).set({ aiStatus: "done", updatedAt: Date.now() }).where(eq(videoUnits.id, unit.id));
          processedCount++;
        } catch (err: any) {
          console.error(`[batchReanalyzeKP] unitId=${unit.id} failed:`, err.message);
        }
      }
      return { processedCount, totalCount: eligible.length };
    }),

  // 解析影片 URL：自動偵測 ibrain 網頁連結並取得 HLS URL（登入即可，學生也能呼叫）
  resolveVideoUrl: protectedProcedure
    .input(z.object({ url: z.string().url() }))
    .mutation(async ({ input }) => {
      const url = input.url.trim();

      // 如果已是 HLS URL，直接回傳
      if (url.includes(".m3u8")) {
        return { resolvedUrl: url, type: "hls" as const };
      }

      // 如果是 YouTube，直接回傳
      if (url.includes("youtube.com") || url.includes("youtu.be")) {
        return { resolvedUrl: url, type: "youtube" as const };
      }

      // 如果是 ibrain 網頁，解析取得 HLS URL
      if (url.includes("ibrain.com.tw") || url.includes(".aspx")) {
        try {
          const https = await import("https");
          const http = await import("http");

          const fetchPage = (pageUrl: string): Promise<string> => {
            return new Promise((resolve, reject) => {
              const lib = pageUrl.startsWith("https") ? https : http;
              const req = (lib as typeof https).get(
                pageUrl,
                {
                  headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                    "Referer": "https://www.ibrain.com.tw/",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                  },
                },
                (res) => {
                  // 處理重導向
                  if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                    fetchPage(res.headers.location).then(resolve).catch(reject);
                    return;
                  }
                  let data = "";
                  res.setEncoding("utf8");
                  res.on("data", (chunk: string) => { data += chunk; });
                  res.on("end", () => resolve(data));
                }
              );
              req.on("error", reject);
              req.setTimeout(10000, () => { req.destroy(); reject(new Error("Timeout")); });
            });
          };

          const html = await fetchPage(url);

          // 尋找直接的 HLS URL 模式：.m3u8
          const m3u8Match = html.match(/["'](https?:\/\/[^"']*\.m3u8[^"']*)["|']/i);
          if (m3u8Match) {
            return { resolvedUrl: m3u8Match[1], type: "hls" as const };
          }

          // 尋找 BS5.decode() 模式（ibrain 自訂 Base64 解碼）
          // 格式：hls:BS5.decode('BASE64_STRING') 或 hls:BS5.decode("BASE64_STRING")
          const bs5HlsMatch = html.match(/hls\s*:\s*BS5\.decode\(["']([A-Za-z0-9+\/=]+)["']\)/i);
          if (bs5HlsMatch) {
            try {
              const decoded = Buffer.from(bs5HlsMatch[1], "base64").toString("utf8");
              if (decoded.startsWith("http")) {
                return { resolvedUrl: decoded, type: "hls" as const };
              }
            } catch {}
          }

          // 尋找任何 BS5.decode() 並解碼，取得 HLS URL
          const bs5AllMatches = html.matchAll(/BS5\.decode\(["']([A-Za-z0-9+\/=]+)["']\)/gi);
          for (const match of bs5AllMatches) {
            try {
              const decoded = Buffer.from(match[1], "base64").toString("utf8");
              if (decoded.includes(".m3u8")) {
                return { resolvedUrl: decoded.trim(), type: "hls" as const };
              }
            } catch {}
          }

          // 尋找標準 atob() Base64 編碼的 URL
          const base64Matches = html.matchAll(/atob\(["']([A-Za-z0-9+\/=]+)["']\)/g);
          for (const match of base64Matches) {
            try {
              const decoded = Buffer.from(match[1], "base64").toString("utf8");
              if (decoded.includes(".m3u8")) {
                const innerMatch = decoded.match(/(https?:\/\/[^"'\s]*\.m3u8[^"'\s]*)/i);
                if (innerMatch) {
                  return { resolvedUrl: innerMatch[1], type: "hls" as const };
                }
              }
              if (decoded.includes("cloudfront.net")) {
                const cfMatch = decoded.match(/(https?:\/\/[^"'\s]+)/i);
                if (cfMatch) {
                  return { resolvedUrl: cfMatch[1], type: "hls" as const };
                }
              }
            } catch {}
          }

          // 尋找 CloudFront URL（在註解中或其他地方）
          const cfMatch = html.match(/\/\/\s*(https?:\/\/[^\s]+cloudfront[^\s]+\.mp4)/i)
            || html.match(/["'](https?:\/\/[a-z0-9]+\.cloudfront\.net\/[^"']+)["']/i);
          if (cfMatch) {
            const cfUrl = cfMatch[1];
            if (cfUrl.includes(".mp4") && !cfUrl.includes(".m3u8")) {
              return { resolvedUrl: cfUrl + "/playlist.m3u8", type: "hls" as const };
            }
            return { resolvedUrl: cfUrl, type: "hls" as const };
          }

          // 尋找一般 MP4 URL
          const mp4Match = html.match(/["'](https?:\/\/[^"']*\.mp4[^"']*)["|']/i);
          if (mp4Match) {
            return { resolvedUrl: mp4Match[1], type: "mp4" as const };
          }

          throw new TRPCError({
            code: "NOT_FOUND",
            message: "無法從頁面中找到影片連結，請手動輸入 HLS URL",
          });
        } catch (err: any) {
          if (err instanceof TRPCError) throw err;
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: `解析失敗：${err.message}，請手動輸入 HLS URL`,
          });
        }
      }

      // 其他 URL，直接回傳（假設是 MP4）
      return { resolvedUrl: url, type: "mp4" as const };
    }),

  // 匯出課程 JSON（含每個單元的 startTime、知識點、問答題）
  exportCourseJson: adminProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

      // 取得所有單元（依排序）
      const units = await db2
        .select()
        .from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder), asc(videoUnits.id));

      const result = await Promise.all(units.map(async (unit) => {
        // 知識點
        const knowledgePoints = await db2
          .select({ title: videoKnowledgePoints.title, summary: videoKnowledgePoints.summary })
          .from(videoKnowledgePoints)
          .where(eq(videoKnowledgePoints.unitId, unit.id))
          .orderBy(asc(videoKnowledgePoints.sortOrder));

        // 問答題（只取 essay 類型）
        const qaQuestions = await db2
          .select({ question: videoUnitQuestions.questionText, answer: videoUnitQuestions.referenceAnswer })
          .from(videoUnitQuestions)
          .where(and(
            eq(videoUnitQuestions.unitId, unit.id),
            eq(videoUnitQuestions.questionType, 'essay')
          ))
          .orderBy(asc(videoUnitQuestions.sortOrder));

        // 將秒數轉為 mm:ss 格式
        const totalSec = unit.videoStartSec || 0;
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        const startTime = `${mins}:${String(secs).padStart(2, '0')}`;

        return {
          startTime,
          knowledge: knowledgePoints.map(kp => ({
            title: kp.title,
            summary: kp.summary || '',
          })),
          qa: qaQuestions.map(q => ({
            question: q.question,
            answer: q.answer || '',
          })),
        };
      }));

      return result;
    }),
});

// ==================== 學生 Router ====================

export const videoCourseStudentRouter = router({
  // 取得已發布的課程列表（支援按 subjectId 過濾）
  listCourses: protectedProcedure
    .input(z.object({ subjectId: z.number().optional(), bookId: z.number().optional() }).optional())
    .query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    let courses: any[];

    if (input?.bookId) {
      // 有 bookId：查詢方式一：直接關聯該書本的課程（smart_book_id）
      // 查詢方式二：透過書本所屬類科關聯的課程（tutor_subject_video_courses）
      // 兩者合並去重
      const rows = await db2.execute(
        sql`SELECT DISTINCT vc.* FROM video_courses vc
            WHERE vc.is_published = 1 AND (
              vc.smart_book_id = ${input.bookId}
              OR vc.id IN (
                SELECT tsvc.video_course_id FROM tutor_subject_video_courses tsvc
                INNER JOIN tutor_subject_books tsb ON tsb.subject_id = tsvc.subject_id
                WHERE tsb.smart_book_id = ${input.bookId}
              )
            )
            ORDER BY vc.sort_order ASC, vc.id ASC`
      );
      courses = (rows as any[])[0] as any[];
    } else if (input?.subjectId) {
      // 有 subjectId：查詢 tutor_subject_video_courses 關聯表，只顯示管理員已關聯的課程
      const rows = await db2.execute(
        sql`SELECT vc.* FROM video_courses vc
            INNER JOIN tutor_subject_video_courses tsvc ON tsvc.video_course_id = vc.id
            WHERE tsvc.subject_id = ${input.subjectId} AND vc.is_published = 1
            ORDER BY tsvc.sort_order ASC, vc.sort_order ASC, vc.id ASC`
      );
      courses = (rows as any[])[0] as any[];
    } else {
      // 沒有 subjectId 也沒有 bookId：顯示所有已發布課程（/video-course 頁面用）
      courses = await db2
        .select()
        .from(videoCorses)
        .where(eq(videoCorses.isPublished, 1))
        .orderBy(asc(videoCorses.sortOrder), asc(videoCorses.id));
    }

    // 附加每個課程的單元數量
    const coursesWithCount = await Promise.all(courses.map(async (course) => {
      const units = await db2.select({ id: videoUnits.id }).from(videoUnits)
        .where(eq(videoUnits.courseId, course.id));
      return { ...course, unitCount: units.length };
    }));
    return coursesWithCount;
  }),

  // 取得課程下的單元列表（含知識點）
  getCourse: protectedProcedure
    .input(z.object({ courseId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [course] = await db2.select().from(videoCorses)
        .where(and(eq(videoCorses.id, input.courseId), eq(videoCorses.isPublished, 1)));
      if (!course) throw new TRPCError({ code: "NOT_FOUND" });

      const units = await db2.select().from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder), asc(videoUnits.id));

      const unitsWithPoints = await Promise.all(units.map(async (unit) => {
        const points = await db2.select().from(videoKnowledgePoints)
          .where(eq(videoKnowledgePoints.unitId, unit.id))
          .orderBy(asc(videoKnowledgePoints.sortOrder));

        // 取得學習進度
        const [progress] = await db2.select().from(videoProgress)
          .where(and(eq(videoProgress.userId, ctx.user.id), eq(videoProgress.unitId, unit.id)));

        const completedIds: number[] = progress?.completedPointIds
          ? JSON.parse(progress.completedPointIds)
          : [];

        return {
          ...unit,
          srtContent: undefined, // 不回傳原始 SRT
          knowledgePoints: points,
          lastPositionSec: progress?.lastPositionSec ?? 0,
          completedPointIds: completedIds,
        };
      }));

      return { ...course, units: unitsWithPoints };
    }),

  // 取得單元詳情（含校正後字幕）
  getUnit: protectedProcedure
    .input(z.object({ unitId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [unit] = await db2.select().from(videoUnits).where(eq(videoUnits.id, input.unitId));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND" });

      const points = await db2.select().from(videoKnowledgePoints)
        .where(eq(videoKnowledgePoints.unitId, input.unitId))
        .orderBy(asc(videoKnowledgePoints.sortOrder));

      const [progress] = await db2.select().from(videoProgress)
        .where(and(eq(videoProgress.userId, ctx.user.id), eq(videoProgress.unitId, input.unitId)));

      // 取得已審核通過的 QA（簡答題）
      const qaList = await db2.select().from(videoUnitQuestions)
        .where(and(
          eq(videoUnitQuestions.unitId, input.unitId),
          eq(videoUnitQuestions.questionType, "essay"),
          eq(videoUnitQuestions.status, "approved")
        ))
        .orderBy(asc(videoUnitQuestions.sortOrder), asc(videoUnitQuestions.id));

      // 透過 courseId 查詢 subjectId（用於書本選擇）
      const [subjectVideoRow] = await db2.select({ subjectId: tutorSubjectVideoCourses.subjectId })
        .from(tutorSubjectVideoCourses)
        .where(eq(tutorSubjectVideoCourses.videoCourseId, unit.courseId))
        .limit(1);
      const unitSubjectId = subjectVideoRow?.subjectId ?? null;

      return {
        ...unit,
        // 學生端使用 correctedSrt，若無則 fallback 到原始 srtContent
        correctedSrt: unit.correctedSrt || unit.srtContent || null,
        srtContent: undefined,
        knowledgePoints: points,
        qaList,
        lastPositionSec: progress?.lastPositionSec ?? 0,
        completedPointIds: progress?.completedPointIds ? JSON.parse(progress.completedPointIds) : [],
        subjectId: unitSubjectId,
      };
    }),

  // 儲存學習進度
  saveProgress: protectedProcedure
    .input(z.object({
      unitId: z.number(),
      lastPositionSec: z.number(),
      completedPointId: z.number().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [existing] = await db2.select().from(videoProgress)
        .where(and(eq(videoProgress.userId, ctx.user.id), eq(videoProgress.unitId, input.unitId)));

      let completedIds: number[] = existing?.completedPointIds
        ? JSON.parse(existing.completedPointIds)
        : [];

      if (input.completedPointId && !completedIds.includes(input.completedPointId)) {
        completedIds.push(input.completedPointId);
      }

      const now = Date.now();
      if (existing) {
        await db2.update(videoProgress).set({
          lastPositionSec: input.lastPositionSec,
          completedPointIds: JSON.stringify(completedIds),
          updatedAt: now,
        }).where(eq(videoProgress.id, existing.id));
      } else {
        await db2.insert(videoProgress).values({
          userId: ctx.user.id,
          unitId: input.unitId,
          lastPositionSec: input.lastPositionSec,
          completedPointIds: JSON.stringify(completedIds),
          updatedAt: now,
        });
      }
      return { success: true };
    }),

  // AI 針對當前時間點內容回答問題
  askQuestion: protectedProcedure
    .input(z.object({
      unitId: z.number(),
      currentSec: z.number(),
      question: z.string(),
      imageUrl: z.string().optional(),
      // 問講義模式（可選）
      bookId: z.number().optional(),
      bookTitle: z.string().optional(),
      bookPdfUrl: z.string().optional(),
      bookCurrentPage: z.number().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const [unit] = await db2.select().from(videoUnits).where(eq(videoUnits.id, input.unitId));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND" });

      // 取得課程資訊（包含老師姓名和介紹）
      const [course] = await db2.select({ teacherName: videoCorses.teacherName, teacherBio: videoCorses.teacherBio, title: videoCorses.title })
        .from(videoCorses).where(eq(videoCorses.id, unit.courseId));
      const teacherName = course?.teacherName ?? null;
      const teacherBio = course?.teacherBio ?? null;
      const teacherInfo = teacherName
        ? `\n\n【課程老師資訊】這門課程的老師是 ${teacherName}。${teacherBio ? `\n${teacherBio}` : ""}
當同學詢問「這位是哪個老師」或「老師是誰」時，請直接回答「這位是 ${teacherName}」，不要說「這本書的作者是」。`
        : "";

      // 問講義模式：搜尋書本 pageIndex 文字內容 + 作者資訊
      if (input.bookId) {
        const bookTitle = input.bookTitle ?? "書本";
        const pageInfo = input.bookCurrentPage ? `（目前在第 ${input.bookCurrentPage} 頁）` : "";

        // 從資料庫查詢書本的 pageIndex 和作者
        let bookPageContent = "";
        let bookAuthor = "";
        try {
          const [bookData] = await db2.select({ pageIndex: smartBooks.pageIndex, extractedText: smartBooks.extractedText, author: smartBooks.author })
            .from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
          if (bookData) {
            bookAuthor = bookData.author ?? "";
            if (bookData.pageIndex && bookData.extractedText) {
              type PageEntry = { page: number; startChar: number; endChar: number };
              const pageIndex = bookData.pageIndex as PageEntry[];
              const extractedText = bookData.extractedText;
              // 優先搜尋目前頁面
              const targetPages: number[] = [];
              if (input.bookCurrentPage) targetPages.push(input.bookCurrentPage);
              // 關鍵字搜尋相關頁面
              const keywords = input.question.split(/[\s，。？！、：；,.?!;（）「」【】]/).filter((k: string) => k.length >= 2 && k.length <= 10).slice(0, 5);
              if (keywords.length > 0) {
                const scored = pageIndex.map((pi: PageEntry) => {
                  const text = extractedText.slice(pi.startChar, pi.endChar);
                  const score = keywords.filter((k: string) => text.includes(k)).length;
                  return { page: pi.page, score, startChar: pi.startChar, endChar: pi.endChar };
                }).filter((p: any) => p.score > 0).sort((a: any, b: any) => b.score - a.score).slice(0, 3);
                for (const p of scored) {
                  if (!targetPages.includes(p.page)) targetPages.push(p.page);
                }
              }
              // 提取頁面內容
              for (const pg of targetPages.slice(0, 4)) {
                const pi = pageIndex.find((x: PageEntry) => x.page === pg);
                if (pi) {
                  const text = extractedText.slice(pi.startChar, pi.endChar).trim().slice(0, 1000);
                  if (text) bookPageContent += `\n\n【第 ${pg} 頁】\n${text}`;
                }
              }
            }
          }
        } catch { /* 書本搜尋失敗不影響回答 */ }

        const authorNote = bookAuthor ? `\n\n❗本書「${bookTitle}」的作者是「${bookAuthor}」老師，不是其他人。若學生詢問作者，必須回答「${bookAuthor}」老師。` : "";
        const systemContent = `你是一位書本助教，正在協助學生閱讀「${bookTitle}」${pageInfo}。
請根據學生的問題，優先根據下方提供的書本頁面內容回答，結合截圖（如有）給予清楚的解說。
回答要簡潔清楚，適合學生理解。如果書本內容不足，可以補充相關知識，但要說明是額外補充。${authorNote}`;

        const userContent: any[] = [
          { type: "text" as const, text: `${input.question || "請幫我解釋這段內容"}${bookPageContent ? `\n\n【相關書本內容】${bookPageContent.slice(0, 2500)}` : ""}${bookAuthor ? `\n\n❗「${bookTitle}」的作者是「${bookAuthor}」老師。` : ""}` },
        ];
        if (input.imageUrl) {
          userContent.push({ type: "image_url" as const, image_url: { url: input.imageUrl, detail: "high" as const } });
        }
        const resp = await invokeLLM({
          messages: [
            { role: "system", content: systemContent },
            { role: "user", content: userContent },
          ],
        });
        return { answer: resp.choices?.[0]?.message?.content ?? "抱歉，無法回答這個問題。" };
      }

      // 課程模式：取得當前時間點附近的字幕內容（前後 60 秒）
      const srt = unit.correctedSrt ?? unit.srtContent ?? "";
      const entries = parseSRT(srt);
      const contextEntries = entries.filter(
        e => e.startSec >= Math.max(0, input.currentSec - 60) && e.startSec <= input.currentSec + 30
      );
      const contextText = contextEntries.map(e => e.text).join("。");
      const timeStr = `第 ${Math.floor(input.currentSec / 60)} 分 ${input.currentSec % 60} 秒`;
      const hasContext = contextText.trim().length > 0;

      // 從 SRT 提取老師說話風格樣本
      const teacherStyleSamples = srt ? extractTeacherStyleSamples(srt) : "";
      const teacherStyleNote = teacherStyleSamples
        ? `\n\n【老師說話風格樣本】以下是這位老師在課程中的說話方式，請模仿這種口吻和語氣來回答學生（不要直接引用這些句子，只是參考語氣風格）：\n${teacherStyleSamples}`
        : "";

      const systemContent = hasContext
        ? `你是「${unit.title}」課程的 AI 助教，代替老師回答學生的問題。學生正在觀看影片，目前播放到 ${timeStr}。
以下是老師在這段課程中講解的內容：
「${contextText}」

請結合上方課程內容與學生提供的截圖（如有）來回答問題。課程內容是老師的口頭說明，截圖是學生看到的畫面，兩者互補。
回答時若引用老師說過的內容，請自然地說「老師在課程中提到」，不要透露你是從字幕或文字紀錄中取得資訊。
回答要簡潔清楚，適合學生理解。如果問題超出這段內容的範圍，可以補充相關知識，但要說明是額外補充。${teacherStyleNote}${teacherInfo}`
        : `你是「${unit.title}」課程的 AI 助教，代替老師回答學生的問題。學生正在觀看影片，目前播放到 ${timeStr}，並提供了截圖。
請根據截圖內容回答學生的問題，回答要簡潔清楚，適合學生理解。${teacherStyleNote}${teacherInfo}`;

      const resp = await invokeLLM({
        messages: [
          {
            role: "system",
            content: systemContent,
          },
          {
            role: "user",
            content: input.imageUrl
              ? [
                  { type: "text" as const, text: input.question || "請看這張截圖，幫我解釋圖中的內容" },
                  { type: "image_url" as const, image_url: { url: input.imageUrl, detail: "high" as const } },
                ]
              : input.question,
          },
        ],
      });

      return {
        answer: resp.choices?.[0]?.message?.content ?? "抱歉，無法回答這個問題。",
      };
    }),

  // ==================== 收藏問答 ====================
  saveQA: protectedProcedure
    .input((input: unknown) => {
      const i = input as { unitId: number; unitTitle?: string; videoTimeSec: number; questionText: string; aiAnswer: string; screenshotUrl?: string; bookId?: number };
      if (!i.unitId || !i.questionText || !i.aiAnswer) throw new Error("缺少必要欄位");
      return i;
    })
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      // 若 screenshotUrl 是 base64，自動上傳到 S3 取得真正 URL
      let finalScreenshotUrl = input.screenshotUrl ?? null;
      if (finalScreenshotUrl && finalScreenshotUrl.startsWith('data:')) {
        try {
          const { storagePut } = await import('../storage');
          const base64Data = finalScreenshotUrl.replace(/^data:\w+\/\w+;base64,/, '');
          const ext = finalScreenshotUrl.match(/data:image\/(\w+);/)?.[1] || 'jpg';
          const buffer = Buffer.from(base64Data, 'base64');
          const fileKey = `qa-images/${ctx.user.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`;
          const { url } = await storagePut(fileKey, buffer, `image/${ext}`);
          finalScreenshotUrl = url;
        } catch (e) {
          // 上傳失敗就不存截圖 URL
          finalScreenshotUrl = null;
        }
      }
      await db.insert(savedQa).values({
        userId: ctx.user.id,
        unitId: input.unitId,
        unitTitle: input.unitTitle ?? null,
        videoTimeSec: input.videoTimeSec,
        questionText: input.questionText,
        aiAnswer: input.aiAnswer,
        screenshotUrl: finalScreenshotUrl,
      });

      // 同步寫入智能筆記「智能影音」資料夾
      if (input.bookId) {
        try {
          const { smartBookSavedMessages } = await import('../../drizzle/schema');
          const FOLDER = '智能影音';
          // 確保資料夾佔位記錄存在
          const [existing] = await db.select({ id: smartBookSavedMessages.id })
            .from(smartBookSavedMessages)
            .where(and(
              eq(smartBookSavedMessages.userId, ctx.user.id),
              eq(smartBookSavedMessages.folderName, FOLDER),
              eq(smartBookSavedMessages.content, '__folder_placeholder__'),
            ))
            .limit(1);
          if (!existing) {
            await db.insert(smartBookSavedMessages).values({
              bookId: input.bookId,
              userId: ctx.user.id,
              title: `「${FOLDER}」資料夾`,
              question: null,
              content: '__folder_placeholder__',
              subjectName: null,
              folderName: FOLDER,
            } as any);
          }
          // 寫入筆記本體
          const timeSec = input.videoTimeSec;
          const mm = String(Math.floor(timeSec / 60)).padStart(2, '0');
          const ss = String(timeSec % 60).padStart(2, '0');
          const timeLabel = `${mm}:${ss}`;
          const noteTitle = `[${timeLabel}] ${(input.unitTitle ?? '影片問答').slice(0, 40)}`;
          // 若有截圖，附在內容前面（Markdown 圖片語法）
          const screenshotMd = finalScreenshotUrl ? `![截圖](${finalScreenshotUrl})\n\n` : '';
          const noteContent = `${screenshotMd}**問：** ${input.questionText}\n\n**答：** ${input.aiAnswer}`;
          await db.insert(smartBookSavedMessages).values({
            userId: ctx.user.id,
            bookId: input.bookId,
            chapterId: null,
            title: noteTitle,
            question: input.questionText,
            content: noteContent,
            subjectName: null,
            folderName: FOLDER,
          } as any);
        } catch (e) {
          // 同步筆記失敗不影響主要收藏功能
          console.error('[saveQA] 同步智能筆記失敗:', e);
        }
      }

      return { success: true };
    }),

  listSavedQA: protectedProcedure
    .input((input: unknown) => {
      const i = input as { unitId?: number; subjectId?: number; bookId?: number; pageSize?: number } | undefined;
      return { ...(i ?? {}), pageSize: Math.min(Math.max(i?.pageSize ?? 200, 1), 200) };
    })
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      const typedInput = input as { unitId?: number; subjectId?: number; bookId?: number; pageSize: number };
      const { videoUnits, tutorSubjectVideoCourses, tutorSubjectBooks } = await import('../../drizzle/schema');
      // 若有 bookId，先查出對應的 subjectId
      let resolvedSubjectId = typedInput.subjectId;
      if (!resolvedSubjectId && typedInput.bookId) {
        const bookRow = await db.select({ subjectId: tutorSubjectBooks.subjectId })
          .from(tutorSubjectBooks)
          .where(eq(tutorSubjectBooks.smartBookId, typedInput.bookId))
          .limit(1);
        if (bookRow.length > 0) resolvedSubjectId = bookRow[0].subjectId ?? undefined;
      }
      if (resolvedSubjectId) {
        // 有 subjectId：透過 tutor_subject_video_courses 中間表找到對應的 video_course_id，再 JOIN video_units
        const rows = await db
          .select({ savedQa })
          .from(savedQa)
          .innerJoin(videoUnits, eq(savedQa.unitId, videoUnits.id))
          .innerJoin(tutorSubjectVideoCourses, and(
            eq(videoUnits.courseId, tutorSubjectVideoCourses.videoCourseId),
            eq(tutorSubjectVideoCourses.subjectId, resolvedSubjectId)
          ))
          .where(eq(savedQa.userId, ctx.user.id))
          .orderBy(desc(savedQa.createdAt))
          .limit(typedInput.pageSize);
        return rows.map(r => r.savedQa);
      }
      const conditions = [eq(savedQa.userId, ctx.user.id)];
      if (typedInput.unitId) {
        conditions.push(eq(savedQa.unitId, typedInput.unitId));
      }
      const rows = await db.select().from(savedQa).where(and(...conditions)).orderBy(desc(savedQa.createdAt)).limit(typedInput.pageSize);
      return rows;
    }),

  deleteSavedQA: protectedProcedure
    .input((input: unknown) => {
      const i = input as { id: number };
      if (!i.id) throw new Error("缺少 id");
      return i;
    })
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      await db.delete(savedQa).where(and(eq(savedQa.id, input.id), eq(savedQa.userId, ctx.user.id)));
      return { success: true };
    }),

  // 一鍵刪除全部函授收藏
  deleteAllSavedQA: protectedProcedure
    .mutation(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await db.delete(savedQa).where(eq(savedQa.userId, ctx.user.id));
      return { success: true };
    }),

  // 更新收藏的補充資料（螢光筆、補充文字、補充圖片、追問記錄）
  updateSavedQA: protectedProcedure
    .input((input: unknown) => {
      const i = input as { id: number; notes?: string; highlights?: string; extraImages?: string; followUpQa?: string };
      if (!i.id) throw new Error("缺少 id");
      return i;
    })
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const updateData: Record<string, unknown> = {};
      if (input.notes !== undefined) updateData.notes = input.notes;
      if (input.highlights !== undefined) updateData.highlights = input.highlights;
      if (input.extraImages !== undefined) updateData.extraImages = input.extraImages;
      if (input.followUpQa !== undefined) updateData.followUpQa = input.followUpQa;
      await db.update(savedQa).set(updateData).where(and(eq(savedQa.id, input.id), eq(savedQa.userId, ctx.user.id)));
      return { success: true };
    }),

  // 繼續追問 AI（對函授收藏的問答繼續提問）
  followUpSavedQA: protectedProcedure
    .input((input: unknown) => {
      const i = input as { id: number; question: string; screenshotUrl?: string };
      if (!i.id || !i.question) throw new Error("缺少參數");
      return i;
    })
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const rows = await db.select().from(savedQa).where(and(eq(savedQa.id, input.id), eq(savedQa.userId, ctx.user.id))).limit(1);
      if (!rows.length) throw new TRPCError({ code: 'NOT_FOUND' });
      const qa = rows[0];
      // 建立對話上下文
      const messages: { role: 'system' | 'user' | 'assistant'; content: string | Array<{type: string; [key: string]: unknown}> }[] = [
        { role: 'system', content: `你是一位專業的 AI 助教。學生正在觀看影片課程「${qa.unitTitle || '未知單元'}」，在影片 ${Math.floor(qa.videoTimeSec / 60)}分${qa.videoTimeSec % 60}秒處發問。請根據課程內容回答學生的問題。` },
        { role: 'user', content: qa.questionText },
        { role: 'assistant', content: qa.aiAnswer },
      ];
      // 加入歷史追問
      const existingFollowUps: Array<{question: string; answer: string; screenshotUrl?: string}> = qa.followUpQa ? JSON.parse(qa.followUpQa) : [];
      for (const fq of existingFollowUps) {
        messages.push({ role: 'user', content: fq.screenshotUrl ? [{ type: 'text', text: fq.question }, { type: 'image_url', image_url: { url: fq.screenshotUrl } }] : fq.question });
        messages.push({ role: 'assistant', content: fq.answer });
      }
      // 加入新問題
      if (input.screenshotUrl) {
        messages.push({ role: 'user', content: [{ type: 'text', text: input.question }, { type: 'image_url', image_url: { url: input.screenshotUrl } }] });
      } else {
        messages.push({ role: 'user', content: input.question });
      }
      const response = await invokeLLM({ messages });
      const answer = response.choices[0]?.message?.content || '無法取得回答';
      // 儲存追問記錄
      const newFollowUps = [...existingFollowUps, { question: input.question, answer, screenshotUrl: input.screenshotUrl, createdAt: new Date().toISOString() }];
      await db.update(savedQa).set({ followUpQa: JSON.stringify(newFollowUps) }).where(eq(savedQa.id, input.id));
      return { answer, followUpQa: JSON.stringify(newFollowUps) };
    }),

  // 上傳函授收藏的補充圖片（不扣點數）
  uploadQAImage: protectedProcedure
    .input((input: unknown) => {
      const i = input as { filename: string; contentType: string; base64Data: string };
      if (!i.filename || !i.base64Data) throw new Error("缺少參數");
      return i;
    })
    .mutation(async ({ ctx, input }) => {
      const { storagePut } = await import("../storage");
      const base64Data = input.base64Data.replace(/^data:\w+\/\w+;base64,/, "");
      const buffer = Buffer.from(base64Data, "base64");
      const ext = input.filename.split('.').pop() || 'jpg';
      const fileKey = `qa-images/${ctx.user.id}/${Date.now()}-${Math.random().toString(36).substring(7)}.${ext}`;
      const { url } = await storagePut(fileKey, buffer, input.contentType);
      return { url };
    }),

  // 取得單元的考題（前台學生用）
  listUnitQuestions: protectedProcedure
    .input(z.object({
      unitId: z.number(),
      questionType: z.enum(["choice", "essay", "all"]).default("all"),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      const conditions = [
        eq(videoUnitQuestions.unitId, input.unitId),
        eq(videoUnitQuestions.status, "approved"),
      ];
      if (input.questionType !== "all") {
        conditions.push(eq(videoUnitQuestions.questionType, input.questionType));
      }
      const rows = await db.select().from(videoUnitQuestions)
        .where(and(...conditions))
        .orderBy(asc(videoUnitQuestions.sortOrder), asc(videoUnitQuestions.id));
            return rows;
    }),
  // 取得類科關聯書本列表（含 PDF URL）
  getSubjectBooks: protectedProcedure
    .input(z.object({ subjectId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      const rows = await db2
        .select({
          id: smartBooks.id,
          title: smartBooks.title,
          pdfUrl: smartBooks.pdfUrl,
          coverImageUrl: smartBooks.coverImageUrl,
          totalPages: smartBooks.totalPages,
          contentType: smartBooks.contentType,
          sortOrder: tutorSubjectBooks.sortOrder,
        })
        .from(tutorSubjectBooks)
        .innerJoin(smartBooks, eq(tutorSubjectBooks.smartBookId, smartBooks.id))
        .where(eq(tutorSubjectBooks.subjectId, input.subjectId))
        .orderBy(asc(tutorSubjectBooks.sortOrder), asc(tutorSubjectBooks.id));
      return rows;
    }),
});
// ==================== 影片課程考題 Admin Router ====================
export const videoCourseQuestionRouter = router({

  // 取得單元考題列表（後台管理）
  listQuestions: adminProcedure
    .input(z.object({
      unitId: z.number(),
      questionType: z.enum(["choice", "essay", "all"]).default("all"),
      search: z.string().optional(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      const conditions = [eq(videoUnitQuestions.unitId, input.unitId)];
      if (input.questionType !== "all") {
        conditions.push(eq(videoUnitQuestions.questionType, input.questionType));
      }
      const rows = await db.select().from(videoUnitQuestions)
        .where(and(...conditions))
        .orderBy(asc(videoUnitQuestions.sortOrder), asc(videoUnitQuestions.id));
      // 前端搜尋過濾
      if (input.search) {
        const kw = input.search.toLowerCase();
        return rows.filter(r => r.questionText.toLowerCase().includes(kw));
      }
      return rows;
    }),

  // 取得單元考題統計（選擇題幾題、簡答題幾題）
  getQuestionStats: adminProcedure
    .input(z.object({ unitId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db.select().from(videoUnitQuestions)
        .where(eq(videoUnitQuestions.unitId, input.unitId));
      const choiceCount = rows.filter(r => r.questionType === "choice").length;
      const essayCount = rows.filter(r => r.questionType === "essay").length;
      return { total: rows.length, choiceCount, essayCount };
    }),

  // AI 出題（選擇題 + 簡答題，可混合）
  generateQuestions: adminProcedure
    .input(z.object({
      unitId: z.number(),
      choiceCount: z.number().min(0).max(20).default(0),
      essayCount: z.number().min(0).max(10).default(0),
      difficulty: z.enum(["easy", "medium", "hard", "mixed"]).default("mixed"),
      replaceExisting: z.boolean().default(false),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      const [unit] = await db.select().from(videoUnits).where(eq(videoUnits.id, input.unitId));
      if (!unit) throw new TRPCError({ code: "NOT_FOUND", message: "找不到單元" });

      // 取得知識點
      const points = await db.select().from(videoKnowledgePoints)
        .where(eq(videoKnowledgePoints.unitId, input.unitId))
        .orderBy(asc(videoKnowledgePoints.sortOrder));
      if (points.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "此單元尚無知識點，請先 AI 一鍵處理後再出題" });

      const knowledgeContext = points.map((p, i) =>
        `${i + 1}. 【${p.title}】${p.summary ?? ""}`
      ).join("\n");

      const difficultyLabel = {
        easy: "簡單（基礎概念、記憶型）",
        medium: "中等（理解應用）",
        hard: "困難（深度分析）",
        mixed: "混合（簡單、中等、困難均有）",
      }[input.difficulty];

      const now = Date.now();
      let generatedChoice = 0;
      let generatedEssay = 0;

      // 清除舊題目
      if (input.replaceExisting) {
        await db.delete(videoUnitQuestions).where(eq(videoUnitQuestions.unitId, input.unitId));
      }

      // 生成選擇題
      if (input.choiceCount > 0) {
        const choicePrompt = `你是一位專業出題老師。請根據以下知識點，為「${unit.title}」這個單元出 ${input.choiceCount} 道選擇題。

知識點：
${knowledgeContext}

要求：
- 難易度：${difficultyLabel}
- 每題有 A、B、C、D 四個選項，只有一個正確答案
- 提供詳細解析
- 題目要緊扣知識點內容

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "questionText": "題目內容",
      "optionA": "A 選項",
      "optionB": "B 選項",
      "optionC": "C 選項",
      "optionD": "D 選項",
      "correctAnswer": "A",
      "explanation": "解析內容",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;

        const choiceResp = await invokeLLM({
          messages: [
            { role: "system", content: "你是專業出題老師，只回傳 JSON，不要有任何其他文字。" },
            { role: "user", content: choicePrompt },
          ],
          response_format: { type: "json_object" },
        });
        const choiceContent = choiceResp.choices?.[0]?.message?.content ?? "{}";
        let choiceParsed: any = {};
        try { choiceParsed = JSON.parse(choiceContent); } catch { choiceParsed = {}; }
        const choiceQs = Array.isArray(choiceParsed.questions) ? choiceParsed.questions : [];
        for (let i = 0; i < choiceQs.length; i++) {
          const q = choiceQs[i];
          if (!q.questionText) continue;
          await db.insert(videoUnitQuestions).values({
            unitId: input.unitId,
            unitTitle: unit.title,
            questionType: "choice",
            questionText: q.questionText,
            optionA: q.optionA ?? "",
            optionB: q.optionB ?? "",
            optionC: q.optionC ?? "",
            optionD: q.optionD ?? "",
            correctAnswer: q.correctAnswer ?? "A",
            referenceAnswer: null,
            explanation: q.explanation ?? null,
            difficulty: q.difficulty ?? input.difficulty === "mixed" ? "medium" : input.difficulty,
            status: "approved",
            sortOrder: i,
            createdAt: now,
            updatedAt: now,
          });
          generatedChoice++;
        }
      }

      // 生成簡答題
      if (input.essayCount > 0) {
        const essayPrompt = `你是一位專業出題老師。請根據以下知識點，為「${unit.title}」這個單元出 ${input.essayCount} 道簡答題。

知識點：
${knowledgeContext}

要求：
- 難易度：${difficultyLabel}
- 簡答題需要學生用文字回答，不是選擇題
- 提供詳細的參考答案
- 題目要能考驗學生對知識點的理解與應用

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "questionText": "題目內容",
      "referenceAnswer": "參考答案（詳細）",
      "explanation": "評分重點或補充說明（可選）",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;

        const essayResp = await invokeLLM({
          messages: [
            { role: "system", content: "你是專業出題老師，只回傳 JSON，不要有任何其他文字。" },
            { role: "user", content: essayPrompt },
          ],
          response_format: { type: "json_object" },
        });
        const essayContent = essayResp.choices?.[0]?.message?.content ?? "{}";
        let essayParsed: any = {};
        try { essayParsed = JSON.parse(essayContent); } catch { essayParsed = {}; }
        const essayQs = Array.isArray(essayParsed.questions) ? essayParsed.questions : [];
        for (let i = 0; i < essayQs.length; i++) {
          const q = essayQs[i];
          if (!q.questionText) continue;
          await db.insert(videoUnitQuestions).values({
            unitId: input.unitId,
            unitTitle: unit.title,
            questionType: "essay",
            questionText: q.questionText,
            optionA: null,
            optionB: null,
            optionC: null,
            optionD: null,
            correctAnswer: null,
            referenceAnswer: q.referenceAnswer ?? null,
            explanation: q.explanation ?? null,
            difficulty: q.difficulty ?? (input.difficulty === "mixed" ? "medium" : input.difficulty),
            status: "approved",
            sortOrder: 1000 + i,
            createdAt: now,
            updatedAt: now,
          });
          generatedEssay++;
        }
      }

      return { success: true, generatedChoice, generatedEssay };
    }),

  // 更新題目
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      questionText: z.string().optional(),
      optionA: z.string().optional().nullable(),
      optionB: z.string().optional().nullable(),
      optionC: z.string().optional().nullable(),
      optionD: z.string().optional().nullable(),
      correctAnswer: z.string().optional().nullable(),
      referenceAnswer: z.string().optional().nullable(),
      explanation: z.string().optional().nullable(),
      difficulty: z.enum(["easy", "medium", "hard"]).optional(),
      status: z.enum(["approved", "pending", "rejected"]).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      const { id, ...rest } = input;
      await db.update(videoUnitQuestions)
        .set({ ...rest, updatedAt: Date.now() })
        .where(eq(videoUnitQuestions.id, id));
      return { success: true };
    }),

  // 刪除題目
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      await db.delete(videoUnitQuestions).where(eq(videoUnitQuestions.id, input.id));
      return { success: true };
    }),

  // 批次刪除題目
  batchDeleteQuestions: adminProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (input.ids.length === 0) return { success: true };
      await db.delete(videoUnitQuestions).where(inArray(videoUnitQuestions.id, input.ids));
      return { success: true };
    }),

  // 前台學生隨機取選擇題小測驗
  getRandomQuiz: protectedProcedure
    .input(z.object({
      unitId: z.number(),
      count: z.number().min(1).max(20).default(5),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db.select().from(videoUnitQuestions)
        .where(and(
          eq(videoUnitQuestions.unitId, input.unitId),
          eq(videoUnitQuestions.questionType, "choice"),
          eq(videoUnitQuestions.status, "approved"),
        ))
        .orderBy(asc(videoUnitQuestions.id));
      // 隨機洗牌取前 count 題
      const shuffled = [...rows].sort(() => Math.random() - 0.5);
      return shuffled.slice(0, input.count);
    }),

  // 批次出題（對課程下所有有知識點的單元）
  batchGenerateQuestions: adminProcedure
    .input(z.object({
      courseId: z.number(),
      choiceCount: z.number().min(0).max(20).default(5),
      essayCount: z.number().min(0).max(10).default(0),
      difficulty: z.enum(["easy", "medium", "hard", "mixed"]).default("mixed"),
      replaceExisting: z.boolean().default(false),
      onlyWithoutQuestions: z.boolean().default(true), // 只對尚無題目的單元出題
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      // 取得課程下所有單元
      const allUnits = await db.select().from(videoUnits)
        .where(eq(videoUnits.courseId, input.courseId))
        .orderBy(asc(videoUnits.sortOrder));

      let processedCount = 0;
      let skippedCount = 0;
      let totalChoice = 0;
      let totalEssay = 0;
      const errors: string[] = [];

      for (const unit of allUnits) {
        try {
          // 取得知識點
          const points = await db.select().from(videoKnowledgePoints)
            .where(eq(videoKnowledgePoints.unitId, unit.id))
            .orderBy(asc(videoKnowledgePoints.sortOrder));
          if (points.length === 0) { skippedCount++; continue; }

          // 若設定只對尚無題目的單元出題，檢查是否已有題目
          if (input.onlyWithoutQuestions) {
            const existing = await db.select({ id: videoUnitQuestions.id })
              .from(videoUnitQuestions)
              .where(eq(videoUnitQuestions.unitId, unit.id))
              .limit(1);
            if (existing.length > 0) { skippedCount++; continue; }
          }

          if (input.replaceExisting) {
            await db.delete(videoUnitQuestions).where(eq(videoUnitQuestions.unitId, unit.id));
          }

          const knowledgeContext = points.map((p, i) =>
            `${i + 1}. 【${p.title}】${p.summary ?? ""}`
          ).join("\n");

          const difficultyLabel = {
            easy: "簡單（基礎概念、記憶型）",
            medium: "中等（理解應用）",
            hard: "困難（深度分析）",
            mixed: "混合（簡單、中等、困難均有）",
          }[input.difficulty];

          const now = Date.now();

          // 生成選擇題
          if (input.choiceCount > 0) {
            const choicePrompt = `你是一位專業出題老師。請根據以下知識點，為「${unit.title}」這個單元出 ${input.choiceCount} 道選擇題。\n\n知識點：\n${knowledgeContext}\n\n要求：\n- 難易度：${difficultyLabel}\n- 每題有 A、B、C、D 四個選項，只有一個正確答案\n- 提供詳細解析\n\n請以 JSON 格式回傳：{"questions":[{"questionText":"題目","optionA":"A","optionB":"B","optionC":"C","optionD":"D","correctAnswer":"A","explanation":"解析","difficulty":"easy|medium|hard"}]}`;
            const resp = await invokeLLM({
              messages: [
                { role: "system", content: "你是專業出題老師，只回傳 JSON，不要有任何其他文字。" },
                { role: "user", content: choicePrompt },
              ],
              response_format: { type: "json_object" },
            });
            let parsed: any = {};
            try { parsed = JSON.parse(resp.choices?.[0]?.message?.content ?? "{}"); } catch {}
            const qs = Array.isArray(parsed.questions) ? parsed.questions : [];
            for (let i = 0; i < qs.length; i++) {
              const q = qs[i];
              if (!q.questionText) continue;
              await db.insert(videoUnitQuestions).values({
                unitId: unit.id, unitTitle: unit.title,
                questionType: "choice",
                questionText: q.questionText,
                optionA: q.optionA ?? "", optionB: q.optionB ?? "",
                optionC: q.optionC ?? "", optionD: q.optionD ?? "",
                correctAnswer: q.correctAnswer ?? "A",
                referenceAnswer: null, explanation: q.explanation ?? null,
                difficulty: q.difficulty ?? (input.difficulty === "mixed" ? "medium" : input.difficulty),
                status: "approved", sortOrder: i, createdAt: now, updatedAt: now,
              });
              totalChoice++;
            }
          }

          // 生成簡答題
          if (input.essayCount > 0) {
            const essayPrompt = `你是一位專業出題老師。請根據以下知識點，為「${unit.title}」這個單元出 ${input.essayCount} 道簡答題。\n\n知識點：\n${knowledgeContext}\n\n要求：\n- 難易度：${difficultyLabel}\n- 提供詳細參考答案\n\n請以 JSON 格式回傳：{"questions":[{"questionText":"題目","referenceAnswer":"參考答案","explanation":"補充說明","difficulty":"easy|medium|hard"}]}`;
            const resp = await invokeLLM({
              messages: [
                { role: "system", content: "你是專業出題老師，只回傳 JSON，不要有任何其他文字。" },
                { role: "user", content: essayPrompt },
              ],
              response_format: { type: "json_object" },
            });
            let parsed: any = {};
            try { parsed = JSON.parse(resp.choices?.[0]?.message?.content ?? "{}"); } catch {}
            const qs = Array.isArray(parsed.questions) ? parsed.questions : [];
            for (let i = 0; i < qs.length; i++) {
              const q = qs[i];
              if (!q.questionText) continue;
              await db.insert(videoUnitQuestions).values({
                unitId: unit.id, unitTitle: unit.title,
                questionType: "essay",
                questionText: q.questionText,
                optionA: null, optionB: null, optionC: null, optionD: null,
                correctAnswer: null, referenceAnswer: q.referenceAnswer ?? null,
                explanation: q.explanation ?? null,
                difficulty: q.difficulty ?? (input.difficulty === "mixed" ? "medium" : input.difficulty),
                status: "approved", sortOrder: 1000 + i, createdAt: now, updatedAt: now,
              });
              totalEssay++;
            }
          }

          processedCount++;
        } catch (err: any) {
          errors.push(`${unit.title}: ${err.message ?? "未知錯誤"}`);
        }
      }

      return { success: true, processedCount, skippedCount, totalChoice, totalEssay, errors };
    }),

  // 清除單元所有題目
  clearQuestions: adminProcedure
    .input(z.object({ unitId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      await db.delete(videoUnitQuestions).where(eq(videoUnitQuestions.unitId, input.unitId));
      return { success: true };
    }),
});
