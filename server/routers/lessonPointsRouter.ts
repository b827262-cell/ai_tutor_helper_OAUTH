import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { eq, and, asc, inArray } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { lessonPoints, lessonProgress, smartBookChapters, smartBooks } from "../../drizzle/schema";
import { invokeLLM } from "../_core/llm";
import { storagePut } from "../storage";

// ===== 管理員 API =====
export const lessonPointsAdminRouter = router({

  /** 取得單一知識點（編輯用） */
  getById: protectedProcedure.input(z.object({
    id: z.number(),
  })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const [point] = await db2.select().from(lessonPoints).where(eq(lessonPoints.id, input.id)).limit(1);
    if (!point) throw new TRPCError({ code: 'NOT_FOUND', message: '知識點不存在' });
    return {
      ...point,
      options: (() => { try { return JSON.parse(point.options as string); } catch { return []; } })(),
    };
  }),

  /** 取得章節的所有知識點 */
  getByChapter: protectedProcedure.input(z.object({
    chapterId: z.number(),
  })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const points = await db2.select().from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder));
    return { points };
  }),

  /** 列出知識點（支援按 bookId 或 chapterId 篩選） */
  list: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
  })).query(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    // chapterId=-1 代表查詢孤兒知識點（chapterId 指向已刪除章節的知識點）
    let points;
    if (input.chapterId === -1) {
      // 查詢 chapterId 不存在於 smartBookChapters 的知識點
      const allPoints = await db2.select().from(lessonPoints)
        .where(eq(lessonPoints.bookId, input.bookId))
        .orderBy(asc(lessonPoints.chapterId), asc(lessonPoints.sortOrder));
      const validChapters = await db2.select({ id: smartBookChapters.id }).from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId));
      const validIds = new Set(validChapters.map(c => c.id));
      points = allPoints.filter(p => p.chapterId == null || !validIds.has(p.chapterId));
    } else {
      const conditions = [eq(lessonPoints.bookId, input.bookId)];
      if (input.chapterId) conditions.push(eq(lessonPoints.chapterId, input.chapterId));
      points = await db2.select().from(lessonPoints)
        .where(and(...conditions))
        .orderBy(asc(lessonPoints.chapterId), asc(lessonPoints.sortOrder));
    }
    return { lessonPoints: points.map(p => ({
      ...p,
      options: (() => { try { return JSON.parse(p.options as string); } catch { return []; } })(),
      classroomQuiz: p.classroomQuiz ?? null,
    })) };
  }),

  /** 一鍵 AI 生成知識點（從章節 PDF 文字提取） */
  generateByAI: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    count: z.number().min(1).max(30).default(8), // 生成知識點數量
    autoCount: z.boolean().default(false), // 自動依頁數計算數量（每頁 7 個）
    imageUrl: z.string().optional(),   // 管理員上傳的圖片（選填）
    imageHint: z.string().optional(),  // 圖片說明（選填）
    replaceExisting: z.boolean().default(false), // 是否取代現有知識點
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    // 取得書本和章節資訊
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId));
    if (!chapter) throw new TRPCError({ code: 'NOT_FOUND', message: '章節不存在' });

    // 自動依頁數計算知識點數量（每頁 2~3 個，避免過多重複）
    // 若選擇「自動判斷」，讓 AI 依章節重點自行決定題數（3~12 題）
    const useAiAutoCount = input.autoCount;
    let finalCount = input.count; // 手動模式使用指定數量

    // 取得章節文字
    let chapterText = "";
    if (book.extractedText && book.pageIndex) {
      const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
      const startEntry = pageIndex.find(p => p.page === chapter.startPage);
      const endEntry = pageIndex.find(p => p.page === chapter.endPage);
      if (startEntry && endEntry) {
        chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000)
          // 移除頁碼標記，避免 AI 在對話中引用頁碼
          .replace(/（第\d+頁）/g, '')
          .replace(/（第\d+頁）/g, '')
          .replace(/第\d+頁/g, '')
          .replace(/\(第\d+頁\)/g, '')
          .replace(/p\.\s*\d+/gi, '')
          .replace(/\[第\d+頁\]/g, '');
      }
    }

    // 組合 AI 提示
    const messages: any[] = [
      {
        role: "system",
        content: `你是一位專業的課程設計師，擅長將教科書內容轉化為引導式學習知識點。
你的任務是從提供的章節內容中，嚴格篩選出最重要的核心知識點。

${useAiAutoCount ? `【題數由你決定】
請根據章節內容的豐富程度，自行決定要出幾題（最少 3 題，最多 12 題）。
- 如果章節重點多、概念豐富 → 可以出到 8~12 題
- 如果章節重點少、內容精簡 → 只出 3~5 題就好
- 寧可少而精，不要多而雜` : `請生成 ${finalCount} 個知識點（這是指定數量，請盡量達到，但內容不足時可以少一些）`}

【知識點篩選標準 - 最重要】
1. 只選「真正重要」的概念：章節核心定義、關鍵理論、重要分類、必考概念
2. 嚴格去重：同一個概念只出問一次，不要把同一個知識點拆成多個相似問題
3. 不同知識點之間要有明顯差異，不能大同小異
4. 優先選擇：章節標題直接相關的核心概念 > 重要分類或定義 > 具體應用案例
5. 跳過：過於細節的數字、次要的舉例、重複的說明

每個知識點包含：
1. 正式簡潔的概念說明（2～3句，學術語氣，說明概念定義與重要性，不使用口語或家教語氣）
2. 精準的測驗問題（直接問概念、定義或應用，使用「下列何者...」、「根據...，何者正確」等正式問法）
3. 3個選項（其中1個正確，干擾選項要合理但明顯錯誤）
4. 正確答案索引（0-based）
5. 是否需要圖片（如果概念需要圖表才能理解，設為true）

重要規則：
- 絕對不要在講解或提問中提及任何頁碼、書本頁數、「第X頁」、「(第X頁)」等頁碼資訊
- 問題語氣要正式、學術，不使用「那你想想看」、「你覺得」、「書中提到」等口語或引導語
- 知識點要按照課本的邏輯順序排列
- 寧可少不要多：${useAiAutoCount ? '12 題是上限，依章節重點決定實際題數' : `${finalCount} 個是上限，如果章節內容不足，可以生成更少`}

【知識點類型規範 - 最重要規則】
知識點必須是「概念理解型」，幫助學生理解核心概念，嚴禁出計算題：
- 問「什麼是XXX？」、「XXX的定義是？」、「XXX與YYY的差異是？」、「XXX的特性包含哪些？」
- 問「下列何者符合XXX的定義？」、「關於XXX，下列何者正確？」
- 嚴禁出現任何需要計算的題目（如金額計算、數字推導、財務報表計算等）
- 嚴禁以「水星公司」、「金星公司」、「地球公司」等虛構公司為情境出計算題
- 選項要測驗學生對概念的理解，而非數字計算能力

請以 JSON 格式回覆，格式如下：
{
  "points": [
    {
      "explanation": "正式學術語氣的概念說明（2~3句，直接陳述定義與重要性）",
      "question": "正式學術問法（如：下列何者正確？/ 根據...，何者符合？）",
      "options": ["選項A", "選項B", "選項C"],
      "correctIndex": 0,
      "needsImage": false
    }
  ]
}`
      }
    ];

    // 如果有圖片，加入視覺分析
    if (input.imageUrl) {
      messages.push({
        role: "user",
        content: [
          {
            type: "image_url",
            image_url: { url: input.imageUrl }
          },
          {
            type: "text",
            text: `請根據這張圖片${input.imageHint ? `（${input.imageHint}）` : ''}，生成對應的知識點。章節標題：${chapter.title}${chapterText ? `\n\n章節文字內容（供參考）：\n${chapterText.slice(0, 3000)}` : ''}`
          }
        ]
      });
    } else {
      messages.push({
        role: "user",
        content: `請根據以下章節內容，生成引導式學習知識點。
章節標題：${chapter.title}
章節內容：
${chapterText || '（無文字內容，請根據章節標題生成通用知識點）'}`
      });
    }

    const response = await invokeLLM({
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "lesson_points",
          strict: true,
          schema: {
            type: "object",
            properties: {
              points: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    explanation: { type: "string" },
                    question: { type: "string" },
                    options: { type: "array", items: { type: "string" } },
                    correctIndex: { type: "integer" },
                    hint: { type: "string" },
                    needsImage: { type: "boolean" }
                  },
                  required: ["explanation", "question", "options", "correctIndex", "hint", "needsImage"],
                  additionalProperties: false
                }
              }
            },
            required: ["points"],
            additionalProperties: false
          }
        }
      }
    });

    const content = response.choices[0]?.message?.content;
    if (!content) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 生成失敗' });

    let parsed: { points: Array<{ explanation: string; question: string; options: string[]; correctIndex: number; hint: string; needsImage: boolean }> };
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 回覆格式錯誤' });
    }

    // 如果取代現有，先刪除
    if (input.replaceExisting) {
      await db2.delete(lessonPoints).where(eq(lessonPoints.chapterId, input.chapterId));
    }

    // 取得現有最大 sortOrder
    const existing = await db2.select().from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder));
    const maxSort = existing.length > 0 ? Math.max(...existing.map(p => p.sortOrder)) + 1 : 0;

    // 批次插入知識點
    const toInsert = parsed.points.map((p, i) => ({
      bookId: input.bookId,
      chapterId: input.chapterId,
      sortOrder: maxSort + i,
      explanation: p.explanation,
      question: p.question,
      options: JSON.stringify(p.options), // 選項不包含「不太懂」
      correctIndex: p.correctIndex,
      hint: p.hint || null,
      imageUrl: input.imageUrl || null,
      imageHint: input.imageHint || null,
      needsImage: p.needsImage ? 1 : 0,
      isPublished: 1,
      publishedAt: new Date().toISOString().slice(0, 19).replace('T', ' '), // 自動記錄發布時間
    }));

    for (const item of toInsert) {
      await db2.insert(lessonPoints).values(item);
    }

    const newPoints = await db2.select().from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder));

    return { points: newPoints, generated: toInsert.length };
  }),

  /** 手動新增知識點 */
  create: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    explanation: z.string(),
    question: z.string(),
    options: z.array(z.string()).min(2),
    correctIndex: z.number(),
    hint: z.string().optional(),
    imageUrl: z.string().optional(),
    imageHint: z.string().optional(),
    needsImage: z.boolean().default(false),
    sourcePage: z.number().optional(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    const existing = await db2.select().from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder));
    const maxSort = existing.length > 0 ? Math.max(...existing.map(p => p.sortOrder)) + 1 : 0;

     await db2.insert(lessonPoints).values({
      bookId: input.bookId,
      chapterId: input.chapterId,
      sortOrder: maxSort,
      explanation: input.explanation,
      question: input.question,
      options: JSON.stringify(input.options), // 選項不包含「不太懂」
      correctIndex: input.correctIndex,
      hint: input.hint || null,
      sourcePage: input.sourcePage || null,
      imageUrl: input.imageUrl || null,
      imageHint: input.imageHint || null,
      needsImage: input.needsImage ? 1 : 0,
      isPublished: 1,
    });

    const newPoints = await db2.select().from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder));
    return { points: newPoints };
  }),

  /** 更新知識點 */
  update: protectedProcedure.input(z.object({
    id: z.number(),
    explanation: z.string().optional(),
    question: z.string().optional(),
    options: z.array(z.string()).optional(),
    correctIndex: z.number().optional(),
    imageUrl: z.string().nullable().optional(),
    imageHint: z.string().nullable().optional(),
    needsImage: z.boolean().optional(),
    isPublished: z.boolean().optional(),
    isEnabled: z.boolean().optional(),
    sortOrder: z.number().optional(),
    hint: z.string().nullable().optional(),
    sourcePage: z.number().nullable().optional(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    const updateData: any = {};
    if (input.explanation !== undefined) updateData.explanation = input.explanation;
    if (input.question !== undefined) updateData.question = input.question;
    if (input.options !== undefined) {
      updateData.options = JSON.stringify(input.options); // 選項不包含「不太懂」
    }
    if (input.correctIndex !== undefined) updateData.correctIndex = input.correctIndex;
    if (input.imageUrl !== undefined) updateData.imageUrl = input.imageUrl;
    if (input.imageHint !== undefined) updateData.imageHint = input.imageHint;
    if (input.needsImage !== undefined) updateData.needsImage = input.needsImage ? 1 : 0;
    if (input.isPublished !== undefined) updateData.isPublished = input.isPublished ? 1 : 0;
    if (input.isEnabled !== undefined) updateData.isEnabled = input.isEnabled ? 1 : 0;
    if (input.sortOrder !== undefined) updateData.sortOrder = input.sortOrder;
    if (input.hint !== undefined) updateData.hint = input.hint;
    if (input.sourcePage !== undefined) updateData.sourcePage = input.sourcePage;

    await db2.update(lessonPoints).set(updateData).where(eq(lessonPoints.id, input.id));
    return { success: true };
  }),

  /** 刪除知識點 */
  delete: protectedProcedure.input(z.object({
    id: z.number(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    await db2.delete(lessonPoints).where(eq(lessonPoints.id, input.id));
    return { success: true };
  }),

  /** 清除書本所有知識點（批次刪除） */
  clearAllByBook: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(), // 若有指定章節，只清除該章節
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    if (input.chapterId) {
      await db2.delete(lessonPoints).where(
        and(eq(lessonPoints.bookId, input.bookId), eq(lessonPoints.chapterId, input.chapterId))
      );
    } else {
      await db2.delete(lessonPoints).where(eq(lessonPoints.bookId, input.bookId));
    }
    return { success: true };
  }),

  /** 匯入知識點 JSON（依 chapterNumber 或 title 對應章節） */
  importLessonPoints: protectedProcedure.input(z.object({
    bookId: z.number(),
    replaceExisting: z.boolean().default(false), // true=先清空再匯入，false=追加
    items: z.array(z.object({
      chapterNumber: z.number().optional().nullable(),
      title: z.string().optional().nullable(),
      startPage: z.number().optional().nullable(),
      points: z.array(z.object({
        explanation: z.string(),
        question: z.string(),
        options: z.array(z.string()).min(2),
        correctIndex: z.number(),
        hint: z.string().optional().nullable(),
        needsImage: z.boolean().optional().default(false),
        imageUrl: z.string().optional().nullable(),
        imageHint: z.string().optional().nullable(),
        sourcePage: z.number().optional().nullable(),
      })),
    })),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    // 取得書本所有章節（含 parentChapterId 以支援章/節層次）
    const allChapters = await db2.select({
      id: smartBookChapters.id,
      chapterNumber: smartBookChapters.chapterNumber,
      title: smartBookChapters.title,
      startPage: smartBookChapters.startPage,
      parentChapterId: smartBookChapters.parentChapterId,
    }).from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));

    // 優先用 startPage 精確匹配（JSON 的 startPage 是最可靠的識別碼）
    // 若有多個章節同 startPage，優先選子節（parentChapterId !== null）
    const byStartPage = new Map<number, typeof allChapters[0]>();
    for (const ch of allChapters) {
      if (ch.startPage == null) continue;
      const existing = byStartPage.get(ch.startPage);
      if (!existing) {
        byStartPage.set(ch.startPage, ch);
      } else {
        // 若新的是子節，優先選子節
        if (ch.parentChapterId !== null && existing.parentChapterId === null) {
          byStartPage.set(ch.startPage, ch);
        }
      }
    }
    // title 精確匹配（作為備用）
    const byTitle = new Map(allChapters.map(ch => [(ch.title || '').trim(), ch]));
    // title 模糊匹配（去除前綴如「第X節」後匹配）
    const byTitleNormalized = new Map(
      allChapters.map(ch => [
        (ch.title || '').trim().replace(/^第[零一二三四五六七八九十百千\d]+[章節篇]\s*/, '').trim(),
        ch
      ])
    );

    let imported = 0;
    let skipped = 0;
    const notFound: string[] = [];
    const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');

    for (const item of input.items) {
      // 匹配策略：
      // 1. startPage 精確匹配（最可靠，JSON 的 startPage 對應書本頁碼）
      // 2. title 精確匹配
      // 3. title 去除前綴後模糊匹配
      const normalizedTitle = (item.title || '').trim().replace(/^第[零一二三四五六七八九十百千\d]+[章節篇]\s*/, '').trim();
      const matched = (item.startPage ? byStartPage.get(item.startPage) : undefined)
        ?? (item.title ? byTitle.get(item.title.trim()) : undefined)
        ?? (normalizedTitle ? byTitleNormalized.get(normalizedTitle) : undefined);

      if (!matched) {
        notFound.push(item.title ?? `chapterNumber=${item.chapterNumber}`);
        skipped += item.points.length;
        continue;
      }

      // 若 replaceExisting，先刪除該章節知識點
      if (input.replaceExisting) {
        await db2.delete(lessonPoints).where(
          and(eq(lessonPoints.bookId, input.bookId), eq(lessonPoints.chapterId, matched.id))
        );
      }

      // 取得現有最大 sortOrder
      const existing = await db2.select({ sortOrder: lessonPoints.sortOrder })
        .from(lessonPoints)
        .where(eq(lessonPoints.chapterId, matched.id))
        .orderBy(asc(lessonPoints.sortOrder));
      const maxSort = existing.length > 0 ? Math.max(...existing.map(p => p.sortOrder)) + 1 : 0;

      // 批次插入
      for (let i = 0; i < item.points.length; i++) {
        const p = item.points[i];
        await db2.insert(lessonPoints).values({
          bookId: input.bookId,
          chapterId: matched.id,
          sortOrder: maxSort + i,
          explanation: p.explanation,
          question: p.question,
          options: JSON.stringify(p.options),
          correctIndex: p.correctIndex,
          hint: p.hint ?? null,
          imageUrl: p.imageUrl ?? null,
          imageHint: p.imageHint ?? null,
          needsImage: p.needsImage ? 1 : 0,
          sourcePage: p.sourcePage ?? null,
          isPublished: 0, // 預設未發布，讓管理員確認後再發布
        });
        imported++;
      }
    }

    return { success: true, imported, skipped, notFound };
  }),

  /** 一鍵發布/取消發布章節所有知識點 */
  publishChapter: protectedProcedure.input(z.object({
    chapterId: z.number(),
    publish: z.boolean(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db2.update(lessonPoints)
      .set({ isPublished: input.publish ? 1 : 0, publishedAt: input.publish ? nowUtc : null })
      .where(eq(lessonPoints.chapterId, input.chapterId));
    return { success: true };
  }),

  /** 全書一鍵發布所有知識點 */
  publishAllChapters: protectedProcedure.input(z.object({
    bookId: z.number(),
    publish: z.boolean().default(true),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    // 先查詢筆數
    const allPoints = await db2.select({ id: lessonPoints.id })
      .from(lessonPoints)
      .where(eq(lessonPoints.bookId, input.bookId));
    const total = allPoints.length;
    // 一次更新整本書所有知識點的發布狀態
    const nowUtc2 = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db2.update(lessonPoints)
      .set({ isPublished: input.publish ? 1 : 0, publishedAt: input.publish ? nowUtc2 : null })
      .where(eq(lessonPoints.bookId, input.bookId));
    return { success: true, total };
  }),

  /** 上傳圖片到 S3 */
  uploadImage: protectedProcedure.input(z.object({
    base64: z.string(),
    mimeType: z.string().default('image/jpeg'),
    lessonPointId: z.number().optional(), // 若已有知識點，直接更新
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });

    const buffer = Buffer.from(input.base64, 'base64');
    const ext = input.mimeType.includes('png') ? 'png' : 'jpg';
    const key = `lesson-images/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { url } = await storagePut(key, buffer, input.mimeType);

    // 若有知識點 ID，直接更新圖片
    if (input.lessonPointId) {
      const db2 = await getDb();
      if (db2) {
        await db2.update(lessonPoints).set({ imageUrl: url }).where(eq(lessonPoints.id, input.lessonPointId));
      }
    }

    return { url };
  }),

  /** 清空自己的學習進度（測試用） */
  resetMyProgress: protectedProcedure.input(z.object({
    bookId: z.number().optional(), // 若不指定，清空所有書本
    chapterId: z.number().optional(), // 若不指定，清空整本書
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const conditions: any[] = [eq(lessonProgress.userId, ctx.user.id)];
    if (input.bookId) conditions.push(eq(lessonProgress.bookId, input.bookId));
    if (input.chapterId) conditions.push(eq(lessonProgress.chapterId, input.chapterId));
    const existing = await db2.select({ id: lessonProgress.id }).from(lessonProgress).where(and(...conditions));
    if (existing.length > 0) {
      await db2.delete(lessonProgress).where(and(...conditions));
    }
    return { success: true, cleared: existing.length };
  }),

  /** 批次重新整理知識點格式（去口語化，改為正式學術問答） */
  reformatQuestions: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(), // 若不指定，整本書重新整理
    dryRun: z.boolean().default(false), // 測試模式，只回傳預覽不寫入
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    // 取得需要整理的知識點
    const conditions: any[] = [eq(lessonPoints.bookId, input.bookId)];
    if (input.chapterId) conditions.push(eq(lessonPoints.chapterId, input.chapterId));
    const points = await db2.select().from(lessonPoints)
      .where(and(...conditions))
      .orderBy(asc(lessonPoints.chapterId), asc(lessonPoints.sortOrder));

    if (!points.length) return { success: true, updated: 0, total: 0, skipped: 0, processed: 0, previews: [] };

    // 口語化關鍵字清單，用於判斷是否需要改寫
    const COLLOQUIAL_PATTERNS = [
      // 中文口語引導詞
      '你覺得', '那你', '你想想', '你知道嗎', '想想看', '試想',
      '請問你', '你說說看', '你認為', '你能', '你可以',
      '你有沒有', '你是否', '你有想過', '你有沒有想過',
      '你有沒有考慮', '你認得出', '你能說說', '你能否',
      '你希望', '你對了嗎', '你明白嗎', '你应該',
      // 書中參照式口語
      '書中提到', '書中建議', '書中說', '書中指出', '書中強調',
      '書中提到了', '書中誎到', '書中提示', '書中請問',
      '書中對於', '書中對此', '書中對...', '書中對這',
      // 引導式口語
      '回顧看看', '回到書中', '回想一下', '請回對',
      '請問一下', '請問問', '請問請問', '請問各位',
      '我們來看', '我們來想想', '一起來看', '一起想想',
      '就是說', '也就是說', '就像', '就好像',
      // 對話式結尾
      '對吧', '對呀', '對不對', '對不對呢', '對對對',
      '對呀？', '對吧？', '對不對？',
      '對嗎', '對嗎？', '是呀', '是呀？', '是對呀',
      '對呢', '對呢？', '對對？', '對嗎！',
      // 口語化引導句型
      '那就是', '那就表示', '那表示', '這表示',
      '那請問', '那請問問', '那就請問',
      '這時候', '這時', '這種情況', '這種狀況',
      '如果你', '假設你', '想像一下',
      // 家教式語氣
      '同學們', '小朗友們', '大家一起', '大家來',
      '同學你們', '小朋友們',
      // 引導式問句
      '請問下列', '請問下面', '請問以下',
      '請問各項', '請問哪項', '請問下列哪項',
    ];

    const isColloquial = (q: string) => COLLOQUIAL_PATTERNS.some(p => q.includes(p));

    const REFORMAT_PROMPT = `你是一位專業的課程編輯，負責將口語化的測驗問題改寫為正式學術格式。

改寫規則：
1. 只改寫 question（測驗問題），改為正式問法
2. 使用「下列何者正確？」、「根據...，何者符合？」、「...的定義為何？」等正式句型
3. 去掉「你覺得...呢？」、「那你想想看...」、「書中建議...」等口語開頭
4. 保持問題的核心考點不變，只改語氣和格式
5. 問題長度盡量簡潔，不超過 50 字

請以 JSON 格式回覆：
{
  "question": "改寫後的測驗問題"
}`;

    const results: Array<{ id: number; oldQuestion: string; newQuestion: string; updated: boolean }> = [];
    let updatedCount = 0;
    let skippedCount = 0;

    // 批次處理（每次最多 20 個，避免超時）
    const BATCH_SIZE = 20;
    // 只取需要改寫的（口語化的），跳過已正式的
    const needReformat = points.filter(p => isColloquial(p.question));
    const batch = needReformat.slice(0, BATCH_SIZE);
    skippedCount = points.length - needReformat.length;

    for (const point of batch) {
      try {
        const response = await invokeLLM({
          messages: [
            { role: 'system', content: REFORMAT_PROMPT },
            { role: 'user', content: `原始 question：${point.question}` }
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'reformat_result',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  question: { type: 'string' }
                },
                required: ['question'],
                additionalProperties: false
              }
            }
          }
        });
        const content = response.choices[0]?.message?.content;
        if (!content) continue;
        const parsed = JSON.parse(content) as { question: string };
        results.push({
          id: point.id,
          oldQuestion: point.question,
          newQuestion: parsed.question,
          updated: true
        });
        if (!input.dryRun) {
          await db2.update(lessonPoints)
            .set({ question: parsed.question }) // 只更新 question，不動 explanation
            .where(eq(lessonPoints.id, point.id));
          updatedCount++;
        }
      } catch {
        results.push({ id: point.id, oldQuestion: point.question, newQuestion: point.question, updated: false });
      }
    }

    return {
      success: true,
      updated: input.dryRun ? 0 : updatedCount,
      total: needReformat.length, // 需要整理的數量
      skipped: skippedCount,      // 已是正式語氣，跳過的數量
      processed: batch.length,
      previews: results.slice(0, 5),
      note: needReformat.length > BATCH_SIZE ? `共 ${needReformat.length} 個口語化知識點，本次處理前 ${BATCH_SIZE} 個，請多次執行以完成全部整理` : undefined
    };
  }),

  /** 重新排序知識點 */
  reorder: protectedProcedure.input(z.object({
    chapterId: z.number(),
    orderedIds: z.array(z.number()), // 按新順序排列的 ID 陣列
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    for (let i = 0; i < input.orderedIds.length; i++) {
      await db2.update(lessonPoints)
        .set({ sortOrder: i })
        .where(and(eq(lessonPoints.id, input.orderedIds[i]), eq(lessonPoints.chapterId, input.chapterId)));
    }
    return { success: true };
  }),

  /** 全書批次生成知識點（逐章節生成） */
  batchGenerateByBook: protectedProcedure.input(z.object({
    bookId: z.number(),
    count: z.number().min(1).max(30).default(8), // 每章節生成數量
    autoCount: z.boolean().default(false), // 自動依頁數計算數量（每頁 7 個）
    replaceExisting: z.boolean().default(false), // 是否取代現有知識點
    skipExisting: z.boolean().default(true),     // 跳過已有知識點的章節
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    // 取得書本和所有章節
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    const chapters = await db2.select().from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.chapterNumber));
    if (!chapters.length) throw new TRPCError({ code: 'NOT_FOUND', message: '此書本沒有章節' });

    const results: Array<{ chapterId: number; chapterTitle: string; generated: number; skipped: boolean; error?: string }> = [];

    for (const chapter of chapters) {
      try {
        // 檢查是否跳過
        if (input.skipExisting && !input.replaceExisting) {
          const existing = await db2.select().from(lessonPoints)
            .where(eq(lessonPoints.chapterId, chapter.id));
          if (existing.length > 0) {
            results.push({ chapterId: chapter.id, chapterTitle: chapter.title, generated: 0, skipped: true });
            continue;
          }
        }
            // 自動依頁數計算知識點數量
        let chapterCount = input.count;
        if (input.autoCount && chapter.startPage && chapter.endPage) {
          const pageCount = Math.max(1, chapter.endPage - chapter.startPage + 1);
          chapterCount = Math.min(30, Math.max(5, pageCount * 7)); // 每頁 7 個，最少 5 個，最多 30 個
        }
        // 取得章節文字
        let chapterText = "";
        if (book.extractedText && book.pageIndex) {
          const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
          const startEntry = pageIndex.find(p => p.page === chapter.startPage);
          const endEntry = pageIndex.find(p => p.page === chapter.endPage);
          if (startEntry && endEntry) {
            chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000)
              // 移除頁碼標記，避免 AI 在對話中引用頁碼
              .replace(/（第\d+頁）/g, '')
              .replace(/（第\d+頁）/g, '')
              .replace(/第\d+頁/g, '')
              .replace(/\(第\d+頁\)/g, '')
              .replace(/p\.\s*\d+/gi, '')
              .replace(/\[第\d+頁\]/g, '');
          }
        }
        // 組合 AI 提示
        const messages: any[] = [
          {
            role: "system",
content: `你是一位專業的課程設計師，擅長將教科書內容轉化為引導式學習知識點。
你的任務是從提供的章節內容中，提取 ${chapterCount} 個核心知識點，每個知識點包含：
1. 正式簡潔的概念說明（2～3句，學術語氣，說明概念定義與重要性，不使用口語或家教語氣）
2. 精準的測驗問題（直接問概念、定義或應用，使用「下列何者...」、「根據...，何者正確」等正式問法）
3. 3個選項（其中1個正確）
4. 正確答案索引（0-based）
5. 提示（hint）：當學生答錯時提供引導，說明正確方向但不直接給出答案（例：「折舊是資產價值的減少，非增加」）
6. 是否需要圖片（如果概念需要圖表才能理解，設為true）
重要規則：
- 絕對不要在講解或提問中提及任何頁碼、書本頁數、「第X頁」、「(第X頁)」等頁碼資訊
- 問題語氣要正式、學術，不使用「那你想想看」、「你覺得」、「書中提到」等口語或引導語
- 選項要有一定干擾性，讓學生真的需要思考
- hint 要簡潔說明正確方向，不能直接說出答案
- 知識點要按照課本的邏輯順序排列

【知識點類型規範 - 最重要規則】
知識點必須是「概念理解型」，幫助學生理解核心概念，嚴禁出計算題：
- 問「什麼是XXX？」、「XXX的定義是？」、「XXX與YYY的差異是？」、「XXX的特性包含哪些？」
- 問「下列何者符合XXX的定義？」、「關於XXX，下列何者正確？」
- 嚴禁出現任何需要計算的題目（如金額計算、數字推導、財務報表計算等）
- 嚴禁以「水星公司」、「金星公司」、「地球公司」等虛構公司為情境出計算題
- 選項要測驗學生對概念的理解，而非數字計算能力
請以 JSON 格式回覆，格式如下：
{
  "points": [
    {
      "explanation": "正式學術語氣的概念說明（2~3句，直接陳述定義與重要性）",
      "question": "正式學術問法（如：下列何者正確？/ 根據...，何者符合？）",
      "options": ["選項A", "選項B", "選項C"],
      "correctIndex": 0,
      "hint": "簡潔說明正確方向，不直接說出答案",
      "needsImage": false
    }
  ]
}`
          }
        ];
        messages.push({
          role: "user",
          content: `請根據以下章節內容，生成引導式學習知識點。
章節標題：${chapter.title}
章節內容：
${chapterText || '（無文字內容，請根據章節標題生成通用知識點）'}`
        });
        const response = await invokeLLM({
          messages,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "lesson_points",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  points: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        explanation: { type: "string" },
                        question: { type: "string" },
                        options: { type: "array", items: { type: "string" } },
                        correctIndex: { type: "integer" },
                        hint: { type: "string" },
                        needsImage: { type: "boolean" }
                      },
                      required: ["explanation", "question", "options", "correctIndex", "hint", "needsImage"],
                      additionalProperties: false
                    }
                  }
                },
                required: ["points"],
                additionalProperties: false
              }
            }
          }
        });
        const content = response.choices[0]?.message?.content;
        if (!content) throw new Error('AI 生成失敗');
        const parsed = JSON.parse(content) as { points: Array<{ explanation: string; question: string; options: string[]; correctIndex: number; hint: string; needsImage: boolean }> };
        // 如果取代現有，先刪除
        if (input.replaceExisting) {
          await db2.delete(lessonPoints).where(eq(lessonPoints.chapterId, chapter.id));
        }
        // 取得現有最大 sortOrder
        const existingPts = await db2.select().from(lessonPoints)
          .where(eq(lessonPoints.chapterId, chapter.id))
          .orderBy(asc(lessonPoints.sortOrder));
        const maxSort = existingPts.length > 0 ? Math.max(...existingPts.map(p => p.sortOrder)) + 1 : 0;
        // 批次插入
        const toInsert = parsed.points.map((p, i) => ({
          bookId: input.bookId,
          chapterId: chapter.id,
          sortOrder: maxSort + i,
          explanation: p.explanation,
          question: p.question,
          options: JSON.stringify(p.options), // 選項不包含「不太懂」
          correctIndex: p.correctIndex,
          hint: p.hint || null,
          imageUrl: null,
          imageHint: null,
          needsImage: p.needsImage ? 1 : 0,
          isPublished: 1,
          publishedAt: new Date().toISOString().slice(0, 19).replace('T', ' '), // 自動記錄發布時間
        }));
        for (const item of toInsert) {
          await db2.insert(lessonPoints).values(item);
        }
        results.push({ chapterId: chapter.id, chapterTitle: chapter.title, generated: toInsert.length, skipped: false });
      } catch (err: any) {
        results.push({ chapterId: chapter.id, chapterTitle: chapter.title, generated: 0, skipped: false, error: err.message || '未知錯誤' });
      }
    }
    const totalGenerated = results.reduce((sum, r) => sum + r.generated, 0);
    const totalSkipped = results.filter(r => r.skipped).length;
    const totalErrors = results.filter(r => r.error).length;
    return { results, totalGenerated, totalSkipped, totalErrors, totalChapters: chapters.length };
  }),

  /** 為單一知識點 AI 生成選擇題（存入 classroom_quiz 欄位） */
  generateClassroomQuiz: protectedProcedure.input(z.object({
    id: z.number(), // lessonPoint id
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    const [lp] = await db2.select().from(lessonPoints).where(eq(lessonPoints.id, input.id)).limit(1);
    if (!lp) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到知識點' });

    const [chapter] = await db2.select({ title: smartBookChapters.title })
      .from(smartBookChapters).where(eq(smartBookChapters.id, lp.chapterId)).limit(1);

    const response = await invokeLLM({
      messages: [
        { role: 'system', content: '你是一位專業的出題老師，請根據知識點內容生成結構化的四選一選擇題，以 JSON 格式回傳。每個選項都必須包含解釋。' },
        { role: 'user', content: `章節：${chapter?.title ?? ''}\n知識點標題：${lp.explanation?.slice(0, 50) ?? ''}\n知識點內容：${lp.explanation ?? ''}\n問題：${lp.question ?? ''}\n\n請根據以上知識點，出一道四選一選擇題，要有一個正確答案和三個合理的干擾選項。每個選項都需要附上解釋（正確選項說明為何正確並補充知識，錯誤選項說明為何錯誤）。` },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'classroom_quiz',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              question: { type: 'string', description: '題目文字' },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string', description: '選項標籤 A B C D' },
                    text: { type: 'string', description: '選項文字' },
                    explanation: { type: 'string', description: '選項解釋' },
                  },
                  required: ['label', 'text', 'explanation'],
                  additionalProperties: false,
                },
              },
              correctAnswer: { type: 'string', description: '正確答案標籤 A/B/C/D' },
            },
            required: ['question', 'options', 'correctAnswer'],
            additionalProperties: false,
          },
        },
      },
    });

    let quiz: { question: string; options: { label: string; text: string; explanation: string }[]; correctAnswer: string };
    try {
      quiz = JSON.parse(response.choices[0]?.message?.content ?? '{}');
    } catch {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 生成選擇題失敗' });
    }

    const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db2.update(lessonPoints)
      .set({ classroomQuiz: quiz, classroomQuizGeneratedAt: nowUtc } as any)
      .where(eq(lessonPoints.id, input.id));

    return { success: true, quiz };
  }),

  /** 批次為章節所有知識點 AI 生成選擇題 */
  batchGenerateClassroomQuiz: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(), // 若不指定，整本書
    overwrite: z.boolean().default(false), // 是否覆蓋已有選擇題
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    const conditions: any[] = [eq(lessonPoints.bookId, input.bookId)];
    if (input.chapterId) conditions.push(eq(lessonPoints.chapterId, input.chapterId));
    const points = await db2.select().from(lessonPoints).where(and(...conditions)).orderBy(asc(lessonPoints.sortOrder));

    const toGenerate = input.overwrite ? points : points.filter(p => !(p as any).classroomQuiz);
    let generated = 0;
    let skipped = 0;

    for (const lp of toGenerate) {
      try {
        const [chapter] = await db2.select({ title: smartBookChapters.title })
          .from(smartBookChapters).where(eq(smartBookChapters.id, lp.chapterId)).limit(1);

        const response = await invokeLLM({
          messages: [
            { role: 'system', content: '你是一位專業的出題老師，請根據知識點內容生成結構化的四選一選擇題，以 JSON 格式回傳。每個選項都必須包含解釋。' },
            { role: 'user', content: `章節：${chapter?.title ?? ''}\n知識點：${lp.explanation ?? ''}\n問題：${lp.question ?? ''}\n\n請根據以上知識點，出一道四選一選擇題，要有一個正確答案和三個合理的干擾選項。每個選項都需要附上解釋。` },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'classroom_quiz',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, text: { type: 'string' }, explanation: { type: 'string' } }, required: ['label', 'text', 'explanation'], additionalProperties: false } },
                  correctAnswer: { type: 'string' },
                },
                required: ['question', 'options', 'correctAnswer'],
                additionalProperties: false,
              },
            },
          },
        });

        const quiz = JSON.parse(response.choices[0]?.message?.content ?? '{}');
        const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
        await db2.update(lessonPoints)
          .set({ classroomQuiz: quiz, classroomQuizGeneratedAt: nowUtc } as any)
          .where(eq(lessonPoints.id, lp.id));
        generated++;
      } catch {
        skipped++;
      }
    }

    return { success: true, generated, skipped, total: toGenerate.length };
  }),

  /** 手動儲存/更新選擇題 */
  saveClassroomQuiz: protectedProcedure.input(z.object({
    id: z.number(),
    quiz: z.object({
      question: z.string(),
      options: z.array(z.object({
        label: z.string(),
        text: z.string(),
        explanation: z.string(),
      })),
      correctAnswer: z.string(),
    }),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await db2.update(lessonPoints)
      .set({ classroomQuiz: input.quiz, classroomQuizGeneratedAt: nowUtc } as any)
      .where(eq(lessonPoints.id, input.id));
    return { success: true };
  }),
});

// ===== 學生端 API =====
export const lessonPointsStudentRouter = router({

  /** 取得章節已發布的知識點 */
  getPublished: protectedProcedure.input(z.object({
    chapterId: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
    const points = await db2.select().from(lessonPoints)
      .where(and(
        eq(lessonPoints.chapterId, input.chapterId),
        eq(lessonPoints.isPublished, 1),
        eq(lessonPoints.isEnabled, 1)  // 後台關閉的知識點不顯示給學生
      ))
      .orderBy(asc(lessonPoints.sortOrder));
    // 解析 options JSON 字串，避免雙重編碼問題
    const parsedPoints = points.map(p => ({
      ...p,
      options: (() => {
        try {
          let parsed = JSON.parse(p.options as string);
          // 處理雙重 JSON 編碼（例如資料庫存的是 JSON 字串的 JSON 字串）
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          return Array.isArray(parsed) ? JSON.stringify(parsed) : p.options;
        } catch { return p.options; }
      })(),
    }));
    return { points: parsedPoints, hasLessonPoints: points.length > 0 };
  }),

  /** 取得學生在此章節的學習進度 */
  getProgress: protectedProcedure.input(z.object({
    chapterId: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    const progress = await db2.select().from(lessonProgress)
      .where(and(
        eq(lessonProgress.userId, ctx.user.id),
        eq(lessonProgress.chapterId, input.chapterId)
      ));

    const completedIds = new Set(progress.filter(p => p.completed).map(p => p.lessonPointId));
    return { progress, completedIds: Array.from(completedIds) };
  }),

  /** 記錄學生回答（答對/答錯） */
  recordAnswer: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    lessonPointId: z.number(),
    correct: z.boolean(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

    // 查是否已有記錄
    const [existing] = await db2.select().from(lessonProgress)
      .where(and(
        eq(lessonProgress.userId, ctx.user.id),
        eq(lessonProgress.lessonPointId, input.lessonPointId)
      ));

    if (existing) {
      await db2.update(lessonProgress)
        .set({
          attempts: existing.attempts + 1,
          completed: input.correct ? 1 : existing.completed,
          completedAt: input.correct && !existing.completed ? new Date().toISOString().slice(0, 19).replace('T', ' ') : existing.completedAt,
        })
        .where(eq(lessonProgress.id, existing.id));
    } else {
      await db2.insert(lessonProgress).values({
        userId: ctx.user.id,
        bookId: input.bookId,
        chapterId: input.chapterId,
        lessonPointId: input.lessonPointId,
        completed: input.correct ? 1 : 0,
        attempts: 1,
        completedAt: input.correct ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
      });
    }

    // 如果答對，檢查是否所有知識點已完成
    let allCompleted = false;
    if (input.correct) {
      // 取得本章節所有已發布的知識點（前端只顯示已發布的，所以 allCompleted 也只計算已發布的）
      const allPoints = await db2.select({ id: lessonPoints.id })
        .from(lessonPoints)
        .where(and(
          eq(lessonPoints.bookId, input.bookId),
          eq(lessonPoints.chapterId, input.chapterId),
          eq(lessonPoints.isPublished, 1) // 只計算已發布的知識點
        ));
      if (allPoints.length > 0) {
        // 取得已完成的知識點
        const completedPoints = await db2.select({ lessonPointId: lessonProgress.lessonPointId })
          .from(lessonProgress)
          .where(and(
            eq(lessonProgress.userId, ctx.user.id),
            eq(lessonProgress.bookId, input.bookId),
            eq(lessonProgress.chapterId, input.chapterId),
            eq(lessonProgress.completed, 1)
          ));
        const completedIds = new Set(completedPoints.map(p => p.lessonPointId));
        allCompleted = allPoints.every(p => completedIds.has(p.id));
      }
    }

    return { success: true, allCompleted };
  }),
});
