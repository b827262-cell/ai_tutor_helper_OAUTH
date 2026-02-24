import { z } from "zod";
import { router, adminProcedure } from "../_core/trpc";
import { invokeLLM } from "../_core/llm-providers";
import { saveToCache, searchSimilarQuestion, getCacheById, updateCache, deleteCache, getAllCache } from "../qaCacheService";
import { parsePdf } from "../pdfParser";
import fs from "fs";

/**
 * QA 快取管理 Router
 * 提供快取的 CRUD 操作和 PDF 自動拆解功能
 */
export const qaCacheAdminRouter = router({
  /**
   * 列出所有快取記錄
   */
  list: adminProcedure
    .input(z.object({
      category: z.string().optional(),
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(100).default(20),
      search: z.string().optional(),
      sortBy: z.enum(["hitCount", "createdAt", "updatedAt"]).optional(),
      sortOrder: z.enum(["asc", "desc"]).optional(),
    }))
    .query(async ({ input }) => {
      const { category, page, pageSize } = input;
      const offset = (page - 1) * pageSize;
      
      const caches = await getAllCache({
        category,
        limit: pageSize,
        offset,
      });
      
      const total = caches.length; // TODO: 實作總數查詢
      const totalPages = Math.ceil(total / pageSize);
      
      return {
        data: caches,
        pagination: {
          page,
          pageSize,
          total,
          totalPages,
        },
      };
    }),

  /**
   * 取得單一快取記錄
   */
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const cache = await getCacheById(input.id);
      if (!cache) {
        throw new Error("快取記錄不存在");
      }
      return cache;
    }),

  /**
   * 新增快取記錄
   */
  create: adminProcedure
    .input(z.object({
      question: z.string().min(1),
      answer: z.string().min(1),
      category: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const cacheId = await saveToCache({
        question: input.question,
        answer: input.answer,
        category: input.category || "申論題",
        createdBy: ctx.user.id,
      });
      
      return { success: true, cacheId };
    }),

  /**
   * 更新快取記錄
   */
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      question: z.string().min(1).optional(),
      answer: z.string().min(1).optional(),
      category: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      await updateCache(input.id, {
        question: input.question,
        answer: input.answer,
        category: input.category,
      });
      
      return { success: true };
    }),

  /**
   * 刪除快取記錄
   */
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteCache(input.id);
      return { success: true };
    }),

  /**
   * 從 PDF 自動拆解申論題並匯入快取
   */
  extractFromPdf: adminProcedure
    .input(z.object({
      pdfPath: z.string().optional(),
      pdfBase64: z.string().optional(),
      category: z.string().default("申論題"),
    }))
    .mutation(async ({ input, ctx }) => {
      try {
        console.log("[extractFromPdf] 開始拆解 PDF");
        
        // 1. 讀取 PDF 內容
        let pdfBuffer: Buffer;
        if (input.pdfBase64) {
          console.log("[extractFromPdf] 使用 Base64 轉換 PDF");
          pdfBuffer = Buffer.from(input.pdfBase64, "base64");
        } else if (input.pdfPath) {
          console.log("[extractFromPdf] 從檔案路徑讀取 PDF");
          pdfBuffer = fs.readFileSync(input.pdfPath);
        } else {
          throw new Error("必須提供 pdfPath 或 pdfBase64");
        }
        
        console.log("[extractFromPdf] 解析 PDF 內容");
        const pdfText = await parsePdf(pdfBuffer);
        console.log("[extractFromPdf] PDF 內容長度:", pdfText.length);

      // 2. 使用 LLM 提取題目和答案
      const extractionPrompt = `
你是一個專業的申論題拆解助手。請從以下 PDF 內容中提取所有申論題的題目和答案。

PDF 格式說明：
- 每一題都包含：題目、試題評析、考點命中、答案
- 題目通常以「一、」「二、」「三、」開頭
- 答案部分包含詳細的解答內容

請以 JSON 格式輸出，格式如下：
{
  "questions": [
    {
      "question": "完整的題目內容",
      "answer": "完整的答案內容（不包含試題評析和考點命中）",
      "analysis": "試題評析內容",
      "reference": "考點命中內容"
    }
  ]
}

PDF 內容：
${pdfText}
`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: "你是一個專業的申論題拆解助手，擅長從 PDF 中提取題目和答案。" },
          { role: "user", content: extractionPrompt }
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "question_extraction",
            strict: true,
            schema: {
              type: "object",
              properties: {
                questions: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      question: { type: "string", description: "完整的題目內容" },
                      answer: { type: "string", description: "完整的答案內容" },
                      analysis: { type: "string", description: "試題評析內容" },
                      reference: { type: "string", description: "考點命中內容" }
                    },
                    required: ["question", "answer"],
                    additionalProperties: false
                  }
                }
              },
              required: ["questions"],
              additionalProperties: false
            }
          }
        }
      });

      const content = response.choices[0].message.content;
      if (!content) {
        throw new Error("LLM 未返回內容");
      }

      const extractedData = JSON.parse(content);
      const questions = extractedData.questions || [];

      // 3. 將提取的題目和答案儲存到快取系統
      const savedIds: number[] = [];
      for (const q of questions) {
        const cacheId = await saveToCache(
          q.question,
          q.answer,
          input.category as any, // 類型轉換
          undefined, // contextType
          undefined, // contextId
          3, // qualityScore
          ctx.user.id // createdBy
        );
        savedIds.push(cacheId);
      }

      return {
        success: true,
        count: savedIds.length,
        cacheIds: savedIds,
      };
      } catch (error) {
        console.error("[extractFromPdf] 錯誤:", error);
        throw error;
      }
    }),

  /**
   * 從 CSV 批次匯入快取
   */
  importFromCsv: adminProcedure
    .input(z.object({
      csvContent: z.string(),
      category: z.string().default("申論題"),
    }))
    .mutation(async ({ input, ctx }) => {
      // 解析 CSV 內容
      const lines = input.csvContent.split('\n').filter(line => line.trim());
      if (lines.length < 2) {
        throw new Error("CSV 內容不完整");
      }

      // 跳過標題行
      const dataLines = lines.slice(1);
      const savedIds: number[] = [];

      for (const line of dataLines) {
        // 簡單的 CSV 解析（假設欄位：問題,答案,分類）
        const parts = line.split(',');
        if (parts.length < 2) continue;

        const question = parts[0].trim();
        const answer = parts[1].trim();
        const category = parts[2]?.trim() || input.category;

        if (question && answer) {
          const cacheId = await saveToCache({
            question,
            answer,
            category,
            createdBy: ctx.user.id,
          });
          savedIds.push(cacheId);
        }
      }

      return {
        success: true,
        count: savedIds.length,
        cacheIds: savedIds,
      };
    }),

  /**
   * 獲取快取統計資訊
   */
  getStats: adminProcedure.query(async () => {
    const { getCacheStats } = await import("../qaCacheService");
    const stats = await getCacheStats();
    return { data: stats };
  }),

  /**
   * 獲取高頻問題排行榜
   */
  getTopQuestions: adminProcedure
    .input(z.object({ limit: z.number().default(10) }))
    .query(async ({ input }) => {
      const { getTopQuestions } = await import("../qaCacheService");
      const questions = await getTopQuestions(input.limit);
      return { data: questions };
    }),

  /**
   * 批量導入快取（從 JSON 資料）
   */
  batchImport: adminProcedure
    .input(z.object({
      items: z.array(z.object({
        question: z.string(),
        answer: z.string(),
        category: z.string().optional(),
      })),
    }))
    .mutation(async ({ input, ctx }) => {
      let successCount = 0;
      let failureCount = 0;
      
      for (const item of input.items) {
        try {
          await saveToCache(
            item.question,
            item.answer,
            (item.category as any) || "general",
            undefined,
            undefined,
            3,
            ctx.user.id
          );
          successCount++;
        } catch (error) {
          console.error("Failed to import item:", error);
          failureCount++;
        }
      }
      
      return {
        data: {
          successCount,
          failureCount,
        },
      };
    }),

  /**
   * 批量刪除快取
   */
  batchDelete: adminProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const { batchDeleteCache } = await import("../qaCacheService");
      await batchDeleteCache(input.ids);
      return { success: true, message: `已成功刪除 ${input.ids.length} 筆快取` };
    }),
});
