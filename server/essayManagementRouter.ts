import { z } from "zod";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "./db";
import { qaCache } from "../drizzle/schema";
import { eq, and, like, sql, desc, or } from "drizzle-orm";
import { invokeLLM } from "./_core/llm";
import { getAllCache, getCacheById, updateCache, deleteCache, saveToCache } from "./qaCacheService";

/**
 * 申論題管理專用路由
 * 只處理 category = 'exam' 的申論題
 */
export const essayManagementRouter = router({
  /**
   * 獲取申論題列表
   */
  list: protectedProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        pageSize: z.number().min(1).max(100).default(20),
        search: z.string().optional(),
      })
    )
    .query(async ({ input }) => {
      const { page, pageSize, search } = input;
      const offset = (page - 1) * pageSize;

      // 使用 getAllCache 函數獲取申論題
      const allData = await getAllCache({
        category: "exam",
        limit: 1000, // 先獲取所有數據
        offset: 0,
      });

      // 如果有搜尋條件，過濾數據
      let filteredData = allData;
      if (search) {
        filteredData = allData.filter(
          (item) =>
            item.question.includes(search) || item.answer.includes(search)
        );
      }

      // 分頁
      const total = filteredData.length;
      const paginatedData = filteredData.slice(offset, offset + pageSize);

      return {
        data: paginatedData,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      };
    }),

  /**
   * 獲取申論題統計
   */
  getStats: protectedProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "資料庫連線失敗",
      });
    }

    // 總題數
    const [totalResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(qaCache)
      .where(eq(qaCache.category, "exam"));

    // 來源數量
    const [sourceResult] = await db
      .select({ count: sql<number>`count(distinct source)` })
      .from(qaCache)
      .where(eq(qaCache.category, "exam"));

    // 年份數量
    const [yearResult] = await db
      .select({ count: sql<number>`count(distinct year)` })
      .from(qaCache)
      .where(eq(qaCache.category, "exam"));

    return {
      total: Number(totalResult.count),
      sourceCount: Number(sourceResult.count),
      yearCount: Number(yearResult.count),
    };
  }),

  /**
   * 更新申論題
   */
  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        question: z.string(),
        answer: z.string(),
        source: z.enum(["past_exam", "featured", "teacher"]).optional(),
        year: z.string().optional(),
        subject: z.string().optional(),
        standardAnswer: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const { id, question, answer, source, year, subject, standardAnswer } = input;

      // 檢查是否為申論題
      const existing = await getCacheById(id);
      if (!existing || existing.category !== "exam") {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "申論題不存在",
        });
      }

      // 更新
      await updateCache(id, {
        question,
        answer,
        source: source || undefined,
        year: year || undefined,
        subject: subject || undefined,
        standardAnswer: standardAnswer || undefined,
      });

      return { success: true };
    }),

  /**
   * 刪除申論題
   */
  delete: protectedProcedure
    .input(
      z.object({
        id: z.number(),
      })
    )
    .mutation(async ({ input }) => {
      const { id } = input;

      // 檢查是否為申論題
      const existing = await getCacheById(id);
      if (!existing || existing.category !== "exam") {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "申論題不存在",
        });
      }

      // 刪除
      await deleteCache(id);

      return { success: true };
    }),

  /**
   * 設定單題點數
   */
  setPointCost: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        pointCost: z.number().min(0).max(999),
      })
    )
    .mutation(async ({ input }) => {
      const { id, pointCost } = input;
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const existing = await getCacheById(id);
      if (!existing || existing.category !== 'exam') {
        throw new TRPCError({ code: 'NOT_FOUND', message: '申論題不存在' });
      }
      await db.update(qaCache).set({ pointCost }).where(eq(qaCache.id, id));
      return { success: true };
    }),

  /**
   * 批次設定點數
   */
  batchSetPointCost: protectedProcedure
    .input(
      z.object({
        ids: z.array(z.number()),
        pointCost: z.number().min(0).max(999),
      })
    )
    .mutation(async ({ input }) => {
      const { ids, pointCost } = input;
      if (ids.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '請選擇要設定的題目' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      for (const id of ids) {
        await db.update(qaCache).set({ pointCost }).where(eq(qaCache.id, id));
      }
      return { success: true, count: ids.length };
    }),

  /**
   * 批量刪除申論題
   */
  batchDelete: protectedProcedure
    .input(
      z.object({
        ids: z.array(z.number()),
      })
    )
    .mutation(async ({ input }) => {
      const { ids } = input;

      if (ids.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "請選擇要刪除的題目",
        });
      }

      // 刪除所有指定 ID 的申論題
      for (const id of ids) {
        const existing = await getCacheById(id);
        if (existing && existing.category === "exam") {
          await deleteCache(id);
        }
      }

      return { success: true };
    }),

  /**
   * 從純文字抽取申論題
   */
  extractFromText: protectedProcedure
    .input(
      z.object({
        text: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      const { text } = input;

      console.log("[extractFromText] 開始抽取申論題...");

      try {
        // 使用 LLM 抽取申論題
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個專業的申論題抽取助手。請從用戶提供的純文字內容中抽取申論題。

**常見檔案格式：**
- 格式A：題目以「【申論題 1】」、「【申論題 2】」等標記，後接「題目：...」和「參考答案：...」
- 格式B：題目以「一、」、「二、」、「三、」等開頭，後接答案段落
- 格式C：題目以「第1題」、「第2題」等開頭
- 格式D：題目以「(一)」、「(二)」等開頭

**抽取規則：**
1. 識別所有題目標記（【申論題 N】、一、二、三、第N題等）
2. 抽取題目內容時，**必須去掉題號前綴**（如「【申論題 1】」、「題目：」、「一、」、「第1題」等），只保留題目的實際問題文字
3. 抽取答案內容（從「參考答案：」、「答案：」、「解析：」等標記後開始，到下一題之前）
4. 如果沒有明確的答案，則將答案設為空字串
5. 忽略頁首的統計資訊（如「申論題共 N 題」）

**重要：題目欄位只包含問題本身，不包含任何題號或「題目：」等前綴標籤。**

請以 JSON 格式返回抽取結果：
{
  "questions": [
    {
      "question": "題目內容（不含題號）",
      "answer": "答案內容"
    }
  ]
}`,
            },
            {
              role: "user",
              content: text,
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "essay_extraction",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        question: { type: "string" },
                        answer: { type: "string" },
                      },
                      required: ["question", "answer"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["questions"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response.choices[0].message.content;
        const result = JSON.parse(content);

        console.log(`[extractFromText] 成功抽取 ${result.questions.length} 題`);

        return {
          success: true,
          data: result.questions,
        };
      } catch (error) {
        console.error("[extractFromText] 抽取失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "抽取申論題失敗，請檢查檔案格式",
        });
      }
    }),

  /**
   * 批量匯入申論題
   */
  batchImport: protectedProcedure
    .input(
      z.object({
        items: z.array(
          z.object({
            question: z.string(),
            answer: z.string(),
            category: z.enum(["exam", "knowledge", "learning_material", "chapter", "general"]),
            source: z.enum(["past_exam", "featured", "teacher"]).optional(),
            year: z.string().optional(),
            subject: z.string().optional(),
            standardAnswer: z.string().optional(),
          })
        ),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { items } = input;

      console.log(`[batchImport] 開始批量匯入 ${items.length} 題申論題...`);

      let successCount = 0;
      let failureCount = 0;

      for (const item of items) {
        try {
          // 使用 saveToCache 函數插入到資料庫
          await saveToCache(
            item.question,
            item.answer,
            item.category,
            undefined, // contextType
            undefined, // contextId
            3, // qualityScore
            ctx.user.id, // createdBy
            item.source,
            item.year,
            item.subject,
            item.standardAnswer
          );

          successCount++;
        } catch (error) {
          console.error("[batchImport] 匯入失敗:", error);
          failureCount++;
        }
      }

      console.log(`[batchImport] 匯入完成，成功 ${successCount} 題，失敗 ${failureCount} 題`);

      return {
        success: true,
        successCount,
        failureCount,
      };
    }),

  /**
   * 批量編輯申論題（批量修改來源、年份、考科）
   */
  batchUpdate: protectedProcedure
    .input(
      z.object({
        ids: z.array(z.number()),
        updates: z.object({
          source: z.enum(["past_exam", "featured", "teacher"]).optional(),
          year: z.string().optional(),
          subject: z.string().optional(),
        }),
      })
    )
    .mutation(async ({ input }) => {
      const { ids, updates } = input;

      if (ids.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "請選擇要編輯的題目",
        });
      }

      // 批量更新所有指定 ID 的申論題
      let successCount = 0;
      let failureCount = 0;

      for (const id of ids) {
        try {
          const existing = await getCacheById(id);
          if (existing && existing.category === "exam") {
            await updateCache(id, updates);
            successCount++;
          } else {
            failureCount++;
          }
        } catch (error) {
          console.error(`[batchUpdate] 更新 ID ${id} 失敗:`, error);
          failureCount++;
        }
      }

      return {
        success: true,
        successCount,
        failureCount,
      };
    }),

  /**
   * 手動新增申論題
   */
  create: protectedProcedure
    .input(
      z.object({
        question: z.string(),
        answer: z.string(),
        source: z.enum(["past_exam", "featured", "teacher"]).optional(),
        year: z.string().optional(),
        subject: z.string().optional(),
        standardAnswer: z.string().min(1, "標準答案為必填欄位"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const { question, answer, source, year, subject, standardAnswer } = input;

      // 使用 saveToCache 函數插入到資料庫
      const cacheId = await saveToCache(
        question,
        answer,
        "exam",
        undefined, // contextType
        undefined, // contextId
        3, // qualityScore
        ctx.user.id, // createdBy
        source,
        year,
        subject,
        standardAnswer
      );

      if (!cacheId) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "新增申論題失敗",
        });
      }

      return {
        success: true,
        id: typeof cacheId === "number" ? cacheId : undefined,
      };
    }),
});
