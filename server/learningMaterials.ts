/**
 * 學習資料管理 API
 * 管理者可以上傳、編輯、刪除 PDF
 * 學生可以查看和學習
 */

import { z } from "zod";
import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import * as dbHelpers from "./db";
import { getDb } from "./db";
import { learningMaterials, learningConversations, qaCache, materialAccess, classVerifications } from "../drizzle/schema";
import { eq, and, desc, sql } from "drizzle-orm";
import { storagePut } from "./storage";
import { invokeLLM } from "./_core/llm-providers";
import { parsePdf } from "./pdfParser";
import { calcDaysSince, formatDaysSince } from "./utils/dateUtils";
import { extractTitleFromFirstPage } from "./pdfTitleExtractor";
import { transcribeAudio } from "./_core/voiceTranscription";
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execFile } from 'child_process';
import { writeFileSync, readFileSync, unlinkSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/** 題型定義 */
export interface ExtractedQuestion {
  index: number;          // 題號（1, 2, 3...）
  type: 'choice' | 'short_answer' | 'drawing'; // 題型
  questionText: string;   // 題目內容（不含答案）
  options?: string[];     // 選擇題選項 ['A. ...', 'B. ...', ...]
  correctAnswer?: string; // 正確答案（如 'C'）
  teacherSolution?: string; // 老師解答全文
  hasImage: boolean;      // 是否含圖片
}

/** 用 AI 解析 Word 文字提取題目清單 */
async function extractQuestionsFromText(fullText: string): Promise<ExtractedQuestion[]> {
  try {
    const prompt = `以下是一份考卷文字，請解析出每一道題目。

規則：
1. 識別題型：有 (A)(B)(C)(D) 選項的是「選擇題」，有「畫出」「繪製」等關鍵字的是「畫圖題」，其他為「簡答題」
2. 題目內容只包含題目說明和選項，不包含答案
3. 老師解答包含答案字母和完整計算過程
4. 如果題目提到「如下圖」「見圖」等，設 hasImage: true
5. 對於選擇題， correctAnswer 只寫答案字母（如 "C"）

考卷文字：
${fullText.substring(0, 8000)}

請輸出 JSON 格式，包含一個 questions 陣列，每個元素包含：
index(題號), type(choice/short_answer/drawing), questionText(題目內容), options(選項陣列或 null), correctAnswer(答案字母或 null), teacherSolution(老師解答全文或 null), hasImage(boolean)`;

    const response = await invokeLLM({
      messages: [
        { role: 'system', content: '你是一個考卷解析專家，擅長從考卷文字中提取結構化題目資料。請回傳有效的 JSON。' },
        { role: 'user', content: prompt }
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'questions_extraction',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              questions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    index: { type: 'integer' },
                    type: { type: 'string', enum: ['choice', 'short_answer', 'drawing'] },
                    questionText: { type: 'string' },
                    options: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
                    correctAnswer: { anyOf: [{ type: 'string' }, { type: 'null' }] },
                    teacherSolution: { anyOf: [{ type: 'string' }, { type: 'null' }] },
                    hasImage: { type: 'boolean' }
                  },
                  required: ['index', 'type', 'questionText', 'options', 'correctAnswer', 'teacherSolution', 'hasImage'],
                  additionalProperties: false
                }
              }
            },
            required: ['questions'],
            additionalProperties: false
          }
        }
      }
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content) return [];
    const parsed = JSON.parse(content);
    return parsed.questions || [];
  } catch (err) {
    console.error('[extractQuestionsFromText] 題目提取失敗:', err);
    return [];
  }
}

/** 將 Word Buffer 用 LibreOffice 轉換為 PDF Buffer */
async function convertWordToPdfBuffer(wordBuffer: Buffer, originalName: string): Promise<Buffer> {
  const tmpDir = tmpdir();
  const baseName = `lm_word2pdf_${Date.now()}`;
  const ext = originalName.split('.').pop()?.toLowerCase() || 'docx';
  const inputPath = join(tmpDir, `${baseName}.${ext}`);
  const outputPath = join(tmpDir, `${baseName}.pdf`);
  try {
    writeFileSync(inputPath, wordBuffer);
    await new Promise<void>((resolve, reject) => {
      execFile(
        'libreoffice',
        ['--headless', '--convert-to', 'pdf', '--outdir', tmpDir, inputPath],
        { timeout: 120_000, maxBuffer: 50 * 1024 * 1024 },
        (err, _stdout, stderr) => {
          if (err) reject(new Error(`LibreOffice 轉換失敗: ${stderr || err.message}`));
          else resolve();
        }
      );
    });
    if (!existsSync(outputPath)) throw new Error('LibreOffice 轉換後找不到 PDF 檔案');
    return readFileSync(outputPath);
  } finally {
    try { unlinkSync(inputPath); } catch {}
    try { if (existsSync(outputPath)) unlinkSync(outputPath); } catch {}
  }
}
// ==================== 學習資料管理 ====================

export const learningMaterialsRouter = router({
  // 批次上傳 PDF（管理者專用）
  uploadBatch: protectedProcedure
    .input(
      z.object({
        files: z.array(
          z.object({
            title: z.string(),
            category: z.string(),
            fileData: z.string(), // Base64 編碼的檔案
            fileType: z.enum(['pdf', 'txt', 'word']).default('pdf'), // 檔案類型
            fileName: z.string().optional(), // 原始檔名（用於 Word 轉換判斷）
          })
        ),
        isPublic: z.boolean().default(true),
        pointCost: z.number().min(0).max(9999).default(0),
        accessMode: z.enum(['public', 'class_only', 'private']).default('public'),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理者和教師可以上傳學習資料",
        });
      }

      try {
        const db = await getDb();
        const uploadedMaterials = [];

        // 批次處理每個檔案
        for (const file of input.files) {
          // 解碼 Base64 檔案
          const fileBuffer = Buffer.from(file.fileData, "base64");
          const timestamp = Date.now();
          const randomSuffix = Math.random().toString(36).substring(7);

          // 偵測是否為 Word 檔案
          const originalName = file.fileName || file.title;
          const isWord = originalName.toLowerCase().endsWith('.doc') || originalName.toLowerCase().endsWith('.docx');
          let pdfBuffer = fileBuffer;

          let wordExtractedText: string | null = null;
          if (isWord) {
            console.log(`[uploadBatch] Word 檔案偵測到，開始 LibreOffice 轉換: ${originalName}`);
            try {
              pdfBuffer = await convertWordToPdfBuffer(fileBuffer, originalName);
              console.log(`[uploadBatch] Word 轉 PDF 成功，大小: ${pdfBuffer.length} bytes`);
            } catch (wordErr: any) {
              console.error(`[uploadBatch] Word 轉 PDF 失敗:`, wordErr.message);
              throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `Word 轉 PDF 失敗: ${wordErr.message}` });
            }
            // 用 mammoth 提取 Word 純文字（用於 AI 解析題目）
            try {
              const mammoth = await import('mammoth');
              const result = await mammoth.extractRawText({ buffer: fileBuffer });
              wordExtractedText = result.value;
              console.log(`[uploadBatch] mammoth 提取文字成功，字數: ${wordExtractedText.length}`);
            } catch (mammothErr: any) {
              console.error(`[uploadBatch] mammoth 提取失敗:`, mammothErr.message);
            }
          }

          const fileSize = pdfBuffer.length;

          // 生成檔案 key
          const fileKey = `learning-materials/${ctx.user.id}-${timestamp}-${randomSuffix}.pdf`;

          // 上傳到 S3
          const { url: fileUrl } = await storagePut(fileKey, pdfBuffer, "application/pdf");

          // 解析 PDF 並提取標題
          let extractedTitle = file.title.replace(/\.(docx?|doc)$/i, ''); // 移除 Word 副檔名
          try {
            const parseResult = await parsePdf(pdfBuffer);
            if (parseResult.pages && parseResult.pages.length > 0) {
              const firstPageText = parseResult.pages[0].text;
              const titleResult = await extractTitleFromFirstPage(firstPageText);
              if (titleResult.confidence !== 'low') {
                extractedTitle = titleResult.title;
                console.log(`[uploadBatch] 提取標題: ${extractedTitle} (信心度: ${titleResult.confidence})`);
              }
            }
          } catch (error) {
            console.error('[uploadBatch] 標題提取失敗，使用原檔名:', error);
          }

          // 儲存到資料庫
          const [material] = await db.insert(learningMaterials).values({
            title: extractedTitle,
            category: file.category,
            fileUrl,
            fileKey,
            fileSize,
            isPublic: input.accessMode !== 'private',
            uploadedBy: ctx.user.id,
            pointCost: input.pointCost,
            accessMode: input.accessMode,
          });

          const materialId = material.insertId;

          // 如果是 Word 檔且成功提取文字，非同步觸發題目提取
          if (wordExtractedText && wordExtractedText.length > 100) {
            // 非同步執行，不阻塞上傳回應
            extractQuestionsFromText(wordExtractedText).then(async (questions) => {
              if (questions.length > 0) {
                try {
                  await db.update(learningMaterials)
                    .set({
                      extractedQuestions: questions as any,
                      questionsExtractedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
                    })
                    .where(eq(learningMaterials.id, materialId));
                  console.log(`[uploadBatch] 題目提取完成，共 ${questions.length} 題，資料 ID: ${materialId}`);
                } catch (updateErr) {
                  console.error('[uploadBatch] 更新 extractedQuestions 失敗:', updateErr);
                }
              }
            }).catch(err => {
              console.error('[uploadBatch] 題目提取失敗:', err);
            });
          }

          uploadedMaterials.push({
            id: materialId,
            title: file.title,
          });
        }

        return {
          success: true,
          message: `成功上傳 ${uploadedMaterials.length} 個檔案`,
          materials: uploadedMaterials,
        };
      } catch (error) {
        console.error("批次上傳學習資料失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "上傳失敗，請稍後再試",
        });
      }
    }),

  // 更新學習資料（管理者專用）
  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().optional(),
        category: z.string().optional(),
        isPublic: z.boolean().optional(),
        subjectName: z.string().max(100).optional().nullable(),
        pointCost: z.number().min(0).max(9999).optional(),
        accessMode: z.enum(['public', 'class_only', 'private']).optional(),
        classCode: z.string().max(50).optional().nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理者和教師可以更新學習資料",
        });
      }

      const { id, accessMode, classCode, ...updates } = input;
      if (classCode !== undefined) (updates as any).classCode = classCode;
      // 根據 accessMode 自動設定 isPublic
      if (accessMode !== undefined) {
        (updates as any).isPublic = accessMode !== 'private';
        (updates as any).accessMode = accessMode;
      }

      try {
        const db = await getDb();
        await db.update(learningMaterials).set(updates).where(eq(learningMaterials.id, id));

        return {
          success: true,
          message: "學習資料更新成功",
        };
      } catch (error) {
        console.error("更新學習資料失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新失敗，請稍後再試",
        });
      }
    }),

  // 設定班內生驗證碼（管理者專用）
  setClassCode: protectedProcedure
    .input(z.object({
      id: z.number(),
      classCode: z.string().max(50).nullable(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者和教師可以設定驗證碼' });
      }
      const db = await getDb();
      await db.update(learningMaterials)
        .set({ classCode: input.classCode } as any)
        .where(eq(learningMaterials.id, input.id));
      return { success: true };
    }),

  // 驗證班內生（學員編號 + 密碼），成功後存入 DB，3 天有效
  verifyClassCode: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      studentId: z.string().min(1), // 學員編號
      classCode: z.string().min(1), // 班級密碼
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      const rows = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!rows.length) throw new TRPCError({ code: 'NOT_FOUND', message: '資料不存在' });
      const material = rows[0];
      if (material.accessMode !== 'class_only') return { success: true, verified: true };
      // 管理員永遠通過
      if (ctx.user.role === 'admin') return { success: true, verified: true };
      // 沒有設定密碼：不需要驗證
      if (!material.classCode) return { success: true, verified: true };
      // 比對密碼（不區分大小寫）
      const isMatch = material.classCode.trim().toLowerCase() === input.classCode.trim().toLowerCase();
      if (!isMatch) throw new TRPCError({ code: 'UNAUTHORIZED', message: '密碼錯誤，請重試' });
      // 驗證成功：存入資料庫，3 天有效
      const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
      const expiresAtStr = expiresAt.toISOString().slice(0, 19).replace('T', ' ');
      // 刪除舊的驗證記錄
      await db.delete(classVerifications).where(
        and(eq(classVerifications.userId, ctx.user.id), eq(classVerifications.resourceType, 'material'), eq(classVerifications.resourceId, input.materialId))
      );
      // 插入新的驗證記錄
      await db.insert(classVerifications).values({
        userId: ctx.user.id,
        resourceType: 'material',
        resourceId: input.materialId,
        studentId: input.studentId,
        expiresAt: expiresAtStr,
      });
      return { success: true, verified: true, expiresAt: expiresAtStr };
    }),

  // 檢查學習資料班內生驗證狀態
  checkVerification: protectedProcedure
    .input(z.object({ materialId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { verified: false };
      if (ctx.user.role === 'admin') return { verified: true };
      const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const [record] = await db.select().from(classVerifications)
        .where(and(
          eq(classVerifications.userId, ctx.user.id),
          eq(classVerifications.resourceType, 'material'),
          eq(classVerifications.resourceId, input.materialId),
          sql`expires_at > ${now}`
        ))
        .limit(1);
      return { verified: !!record, expiresAt: record?.expiresAt };
    }),

  // 刪除學習資料（管理者專用）
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理者和教師可以刪除學習資料",
        });
      }

      try {
        const db = await getDb();
        await db.delete(learningMaterials).where(eq(learningMaterials.id, input.id));

        return {
          success: true,
          message: "學習資料刪除成功",
        };
      } catch (error) {
        console.error("刪除學習資料失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "刪除失敗，請稍後再試",
        });
      }
    }),

  // 批次刪除學習資料（管理者專用）
  batchDelete: protectedProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ ctx, input }) => {
      // 檢查權限
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "只有管理者和教師可以刪除學習資料",
        });
      }

      try {
        const db = await getDb();
        for (const id of input.ids) {
          await db.delete(learningMaterials).where(eq(learningMaterials.id, id));
        }

        return {
          success: true,
          message: `成功刪除 ${input.ids.length} 個學習資料`,
        };
      } catch (error) {
        console.error("批次刪除學習資料失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "批次刪除失敗，請稍後再試",
        });
      }
    }),

  // 批次設定附費點數（管理者專用）
  batchUpdatePointCost: protectedProcedure
    .input(z.object({ ids: z.array(z.number()), pointCost: z.number().min(0).max(9999) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({ code: "FORBIDDEN", message: "只有管理者和教師可以設定點數" });
      }
      try {
        const db = await getDb();
        for (const id of input.ids) {
          await db.update(learningMaterials).set({ pointCost: input.pointCost }).where(eq(learningMaterials.id, id));
        }
        return { success: true, message: `已將 ${input.ids.length} 份資料的附費點數設為 ${input.pointCost} 點` };
      } catch (error) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "批次設定點數失敗，請稍後再試" });
      }
    }),

  // 批次設定開放狀態
  batchUpdateAccessMode: protectedProcedure
    .input(z.object({ ids: z.array(z.number()), accessMode: z.enum(['public', 'class_only', 'private']) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者和教師可以設定開放狀態' });
      }
      try {
        const db = await getDb();
        const isPublic = input.accessMode !== 'private';
        for (const id of input.ids) {
          await db.update(learningMaterials).set({ isPublic, accessMode: input.accessMode } as any).where(eq(learningMaterials.id, id));
        }
        const modeLabel = input.accessMode === 'public' ? '公開' : input.accessMode === 'class_only' ? '限班內生' : '不公開';
        return { success: true, message: `已將 ${input.ids.length} 份資料設為「${modeLabel}」` };
      } catch (error) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '批次設定開放狀態失敗' });
      }
    }),

  // 批次更改科目名稱和類別
  batchUpdateSubjectAndCategory: protectedProcedure
    .input(z.object({
      ids: z.array(z.number()),
      subjectName: z.string().optional(),
      category: z.enum(['lecture', 'exam', 'course', 'other']).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者和教師可以批次更改' });
      }
      if (!input.subjectName && !input.category) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '請至少提供科目名稱或類別其中一項' });
      }
      try {
        const db = await getDb();
        const updateData: Record<string, any> = {};
        if (input.subjectName !== undefined) updateData.subjectName = input.subjectName.trim();
        if (input.category !== undefined) updateData.category = input.category;
        for (const id of input.ids) {
          await db.update(learningMaterials).set(updateData).where(eq(learningMaterials.id, id));
        }
        return { success: true, message: `已更新 ${input.ids.length} 份資料` };
      } catch (error) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '批次更新失敗' });
      }
    }),

  // 獲取學習資料列表（管理者看全部，學生只看公開的）
  list: protectedProcedure
    .input(
      z.object({
        category: z.string().optional(), // 支援自訂分類名稱，不限制 enum
      })
    )
    .query(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        if (!db) {
          throw new Error("資料庫連線失敗");
        }

        let query = db.select().from(learningMaterials);

        // 學生只能看公開的資料
        if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
          query = query.where(eq(learningMaterials.isPublic, true)) as any;
        }

        // 按分類篩選
        if (input.category && input.category !== "all") {
          query = query.where(eq(learningMaterials.category, input.category)) as any;
        }

        const materials = await query.orderBy(desc(learningMaterials.createdAt));

        // 管理者額外查詢購課人數
        let purchaseCountMap: Map<number, number> = new Map();
        if (ctx.user.role === 'admin' || ctx.user.role === 'teacher') {
          const counts = await db
            .select({
              materialId: materialAccess.materialId,
              count: sql<number>`COUNT(*)`,
            })
            .from(materialAccess)
            .groupBy(materialAccess.materialId);
          counts.forEach(c => purchaseCountMap.set(c.materialId, c.count));
        }

        return {
          materials: materials.map(m => ({
            ...m,
            accessMode: (m as any).accessMode || 'public',
            purchaseCount: purchaseCountMap.get(m.id) ?? 0,
          })),
        };
      } catch (error) {
        console.error("獲取學習資料列表失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "獲取列表失敗，請稍後再試",
        });
      }
    }),

  // 獲取單個學習資料詳情（公開資料不需登入）
  getById: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        const [material] = await db
          .select()
          .from(learningMaterials)
          .where(eq(learningMaterials.id, input.id));

        if (!material) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "學習資料不存在",
          });
        }

        // 如果沒有登入，只能看公開的資料
        if (!ctx.user && !material.isPublic) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "請登入後查看此學習資料",
          });
        }
        
        // 學生只能看公開的資料
        if (ctx.user && ctx.user.role !== "admin" && ctx.user.role !== "teacher" && !material.isPublic) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "無權查看此學習資料",
          });
        }

        // 把 extractedQuestions 作為獨立欄位回傳，避免 tRPC Superjson 對 json() 欄位的序列化問題
        const questions = Array.isArray(material.extractedQuestions) 
          ? (material.extractedQuestions as any[])
          : (typeof material.extractedQuestions === 'string' ? JSON.parse(material.extractedQuestions) : null);
        return {
          material: {
            ...material,
            extractedQuestions: questions,
          },
          extractedQuestions: questions,
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("獲取學習資料詳情失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "獲取詳情失敗，請稍後再試",
        });
      }
    }),

  // 儲存對話記錄
  saveConversation: protectedProcedure
    .input(
      z.object({
        materialId: z.number(),
        pageNumber: z.number().optional(),
        conversationData: z.any(), // JSON 格式的對話記錄
        notes: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        // 檢查是否已有對話記錄
        const existing = await db
          .select()
          .from(learningConversations)
          .where(
            and(
              eq(learningConversations.materialId, input.materialId),
              eq(learningConversations.userId, ctx.user.id)
            )
          );

        if (existing.length > 0) {
          // 更新現有記錄
          await db
            .update(learningConversations)
            .set({
              pageNumber: input.pageNumber,
              conversationData: input.conversationData,
              notes: input.notes,
            })
            .where(eq(learningConversations.id, existing[0].id));
        } else {
          // 創建新記錄
          await db.insert(learningConversations).values({
            materialId: input.materialId,
            userId: ctx.user.id,
            pageNumber: input.pageNumber,
            conversationData: input.conversationData,
            notes: input.notes,
          });
        }

        return {
          success: true,
          message: "對話記錄已儲存",
        };
      } catch (error) {
        console.error("儲存對話記錄失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "儲存失敗，請稍後再試",
        });
      }
    }),

  // AI 對話 API（支援圖片、上下文限制）
  chat: publicProcedure
    .input(
      z.object({
        materialId: z.number(),
        message: z.string(),
        image: z.string().optional(), // 相容舊格式單張圖片
        images: z.array(z.string()).optional(), // 新格式多張圖片
        conversationHistory: z.array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })
        ).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        // 獲取學習資料詳情
        const db = await getDb();
        if (!db) {
          throw new Error("資料庫連線失敗");
        }
        const material = await db
          .select()
          .from(learningMaterials)
          .where(eq(learningMaterials.id, input.materialId))
          .limit(1);

        if (material.length === 0) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "學習資料不存在",
          });
        }
        
        // 步驟 1：如果有圖片，先進行 OCR 提取
        let extractedText = "";
        if (input.image) {
          try {
            const { extractTextFromImageBuffer } = await import('./fileProcessor');
            const base64Data = input.image.replace(/^data:image\/\w+;base64,/, '');
            const imageBuffer = Buffer.from(base64Data, 'base64');
            extractedText = await extractTextFromImageBuffer(imageBuffer);
            console.log(`[Learning Material] OCR extracted text: ${extractedText.substring(0, 100)}...`);
          } catch (error) {
            console.error('[Learning Material] OCR extraction failed:', error);
            // OCR 失敗不影響正常流程
          }
        }
        
        // 步驟 2：合併用戶輸入和 OCR 提取的文字
        const fullQuestion = extractedText ? `${input.message}\n\n圖片內容：${extractedText}` : input.message;
        
        // 步驟 3：搜尋快取
        let cacheHit: any = null;
        let usedCache = false;
        
        if (fullQuestion.trim()) {
          try {
            const { searchSimilarQuestion } = await import('./qaCacheService');
            cacheHit = await searchSimilarQuestion(
              fullQuestion,
              "learning_material",
              true, // 搜尋所有類別，讓快取可以跨區域共享
              undefined,
              undefined
            );
            
            if (cacheHit) {
              console.log(`[Learning Material] Cache hit! Question: "${fullQuestion.substring(0, 50)}..."`);
              usedCache = true;
              
              // 更新快取命中次數
              await db
                .update(qaCache)
                .set({
                  hitCount: sql`${qaCache.hitCount} + 1`,
                  updatedAt: new Date(),
                })
                .where(eq(qaCache.id, cacheHit.cacheId));
              
              // 生成提示訊息
              let hitCountMessage = '';
              const isSameUser = cacheHit.userId === ctx.user?.id;
              
              if (isSameUser) {
                const daysSince = calcDaysSince(cacheHit.createdAt);
                const timeText = formatDaysSince(daysSince);
                hitCountMessage = `🔄 **您之前在 ${timeText} 問過類似問題，這是之前的答案：**\n\n`;
              } else if (cacheHit.userId === null || cacheHit.hitCount >= 1) {
                const totalAskers = cacheHit.hitCount + 2;
                hitCountMessage = `💡 **這題已有 ${totalAskers} 人問過，是很多同學的共同問題！**\n\n`;
              }
              
              return {
                response: hitCountMessage + cacheHit.answer,
              };
            }
          } catch (error) {
            console.error('[Learning Material] Cache search error:', error);
          }
        }

        // 準備訊息
        // 判斷分類類型，調整 AI 對話策略
        const category = material[0].category || '';
        const isJournalOrPaper = category.includes('期刊') || category.includes('論文') || category.includes('研究');

        const messages: any[] = [
          {
            role: "system",
            content: isJournalOrPaper
              ? `你是 AI 學術助教，正在幫助學生研讀和探討「${material[0].title}」這篇論文/期刊。

**重要原則**：
1. 只回答與當前論文內容相關的問題
2. 如果學生問的問題與論文內容無關，請禮貌地告訴他們：「抱歉，我只能回答與當前論文相關的問題。」
3. 當學生貼上截圖時，請詳細解釋圖片中的內容（圖表、數據、結構等）
4. 引導學生探討論文的核心內容：
   - 研究背景和動機
   - 研究方法和設計
   - 研究結果和發現
   - 結論和應用
   - 限制和未來研究方向
5. 當學生說「不懂」時，請用更簡單的方式說明研究概念
6. 當學生要求「延伸學習」時，請提供相關的學術文獻、研究方法或應用場景
7. 當學生要求「知識點建立」時，請整理論文的核心知識點和理論框架
8. 幫助學生理解論文的學術價值和實踐應用`
              : `你是 AI 學習助教，正在幫助學生學習「${material[0].title}」這份學習資料。

**重要原則**：
1. 只回答與當前 PDF 學習資料相關的問題
2. 如果學生問的問題與 PDF 內容無關，請禮貌地告訴他們：「抱歉，我只能回答與當前學習資料相關的問題。」
3. 當學生貼上截圖時，先判斷題目類型（選擇題/計算題/申論題），再給出精簡答案
4. **用自己的話重新解釋標準答案**：不要直接複製貼上原文，而是消化理解後，用更易懂、更口語化的方式重新說明
5. **正確處理表格內容**：如果截圖中包含表格，請將表格轉換為 Markdown 格式，並在解釋時清楚說明表格的結構和內容
6. **【極重要】「X 項正確」題型的答案判斷規則**：
   - 這類題目問的是「下列敘述有幾項正確？」，選項 (A)(B)(C)(D) 代表「正確敘述的數量」（如 (A)1項、(B)2項、(C)3項、(D)4項）
   - **「正確敘述的數量」和「答案選項代號」是完全不同的兩件事！**
   - 例如：若分析後「只有 1 項正確」，答案是「選項 (A)」（因為 (A) 代表 1 項），**絕對不能說「答案是 (A) 因為只有 1 項正確」然後把 1 項誤寫成選項 (A)**
   - 正確寫法：「分析後共有 X 項敘述正確，因此答案選 (X)（代表 X 項）」
   - 務必先列出每項敘述的對錯，再統計正確數量，最後對應到選項代號
7. **【重要】兩段式回答格式**：
   - 第一段：先給出精簡答案（答案 + 1~2 句核心理由，不超過 100 字）
   - 第二段：在精簡答案結尾加上這行文字（固定格式，不得修改）：
     \n\n---\n📖 **[詳細解說]**
   - 不要在第一段就展開完整詳解，等學生點擊「詳細解說」按鈕才提供
7. 當學生說「不懂」或要求「詳細解說」時，請提供完整詳解：原理、步驟、範例
8. 當學生要求「延伸學習」時，請提供相關的知識點和學習資源
9. 當學生要求「知識點建立」時，請整理重點知識點，建立知識架構`,
          },
        ];

        // 添加對話歷史
        if (input.conversationHistory && input.conversationHistory.length > 0) {
          messages.push(...input.conversationHistory);
        }

        // 添加當前訊息——支援多張圖片
        const allImages: string[] = input.images && input.images.length > 0
          ? input.images
          : input.image ? [input.image] : [];

        if (allImages.length > 0) {
          const contentParts: any[] = [
            { type: "text", text: input.message || "請解釋這些圖片的內容" },
            ...allImages.map((imgUrl) => ({
              type: "image_url",
              image_url: { url: imgUrl },
            })),
          ];
          messages.push({ role: "user", content: contentParts });
        } else {
          messages.push({
            role: "user",
            content: input.message,
          });
        }

        // 調用 LLM API
        const response = await invokeLLM({
          messages,
        });
        
        const aiAnswer = response.choices[0].message.content || "抱歉，我無法回答這個問題。";
        
        // 步驟 4：將問答保存到快取，並進行學習行為分析
        if (!usedCache && fullQuestion.trim() && ctx.user) {
          try {
            const { saveToCache } = await import('./qaCacheService');
            const { analyzeLearningBehavior } = await import('./learningBehaviorService');
            
            // 生成會話ID（使用 materialId + userId 作為 sessionId）
            const sessionId = `learning_material_${input.materialId}_${ctx.user.id}_${Date.now()}`;
            
            // 獲取上一個問題（用於計算相關性）
            const previousQuestion = input.conversationHistory && input.conversationHistory.length > 0
              ? input.conversationHistory[input.conversationHistory.length - 2]?.content
              : undefined;
            
            // 分析學習行為
            const behaviorAnalysis = await analyzeLearningBehavior(
              ctx.user.id,
              fullQuestion,
              sessionId,
              previousQuestion
            );
            
            console.log(`[Learning Material] 學習行為分析: 質量評分=${behaviorAnalysis.qualityScore}, 警告數=${behaviorAnalysis.alerts.length}`);
            
            // 保存到快取（包含截圖、對話串關聯、質量評分）
            await saveToCache(
              fullQuestion,
              aiAnswer,
              "learning_material",
              "learning_material",
              input.materialId.toString(),
              behaviorAnalysis.qualityScore,
              ctx.user.id,
              undefined, // source
              undefined, // year
              undefined, // subject
              undefined, // standardAnswer
              input.image, // 截圖
              undefined, // conversationId
              sessionId, // sessionId
              input.conversationHistory ? input.conversationHistory.length / 2 : 0 // messageIndex
            );
            
            console.log(`[Learning Material] Saved to cache: "${fullQuestion.substring(0, 50)}..."`);
          } catch (error) {
            console.error('[Learning Material] Cache save error:', error);
          }
        }

        return {
          response: aiAnswer,
        };
      } catch (error: any) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `AI 對話失敗：${error.message}`,
        });
      }
    }),

  // AI 對話 API（扣點版，需登入，每次扣 1 點）
  chatWithPoints: protectedProcedure
    .input(
      z.object({
        materialId: z.number(),
        message: z.string(),
        image: z.string().optional(),
        conversationHistory: z.array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })
        ).optional(),
        buttonType: z.enum(["detailed", "extended", "knowledge"]).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        // 扣 1 點
        await dbHelpers.consumePoints(
          ctx.user.id,
          1,
          input.materialId,
          "learning_material_chat",
          input.buttonType === "detailed" ? "詳細說明" :
          input.buttonType === "extended" ? "延伸學習" :
          input.buttonType === "knowledge" ? "知識點建立" : "AI 學習助教"
        );

        // 獲取學習資料詳情
        const dbConn = await getDb();
        if (!dbConn) throw new Error("資料庫連線失敗");

        const material = await dbConn
          .select()
          .from(learningMaterials)
          .where(eq(learningMaterials.id, input.materialId))
          .limit(1);

        if (material.length === 0) {
          throw new TRPCError({ code: "NOT_FOUND", message: "學習資料不存在" });
        }

        // OCR 提取（若有圖片）
        let extractedText = "";
        if (input.image) {
          try {
            const { extractTextFromImageBuffer } = await import('./fileProcessor');
            const base64Data = input.image.replace(/^data:image\/\w+;base64,/, '');
            const imageBuffer = Buffer.from(base64Data, 'base64');
            extractedText = await extractTextFromImageBuffer(imageBuffer);
          } catch (e) { /* OCR 失敗不影響流程 */ }
        }

        const fullQuestion = extractedText
          ? `${input.message}\n\n圖片內容：${extractedText}`
          : input.message;

        // 搜尋快取
        let cacheHit: any = null;
        if (fullQuestion.trim()) {
          try {
            const { searchSimilarQuestion } = await import('./qaCacheService');
            cacheHit = await searchSimilarQuestion(fullQuestion, "learning_material", true);
            if (cacheHit) {
              await dbConn.update(qaCache)
                .set({ hitCount: sql`${qaCache.hitCount} + 1`, updatedAt: new Date() })
                .where(eq(qaCache.id, cacheHit.cacheId));
              return { response: cacheHit.answer, pointsDeducted: 1 };
            }
          } catch (e) { /* 快取錯誤不影響流程 */ }
        }

        // 準備 prompt（根據按鈕類型調整）
        const buttonPromptSuffix =
          input.buttonType === "detailed"
            ? "\n\n請提供詳細、深入的說明，包含原理、步驟、範例，讓學生充分理解。"
            : input.buttonType === "extended"
            ? "\n\n請提供延伸學習資料：相關概念、進階知識、實際應用場景和推薦學習資源。"
            : input.buttonType === "knowledge"
            ? "\n\n請整理這個知識點的學習筆記：核心概念、重點摘要、記憶技巧和常見考點。"
            : "";

        // 如果訊息中包含標準答案（由 QuestionPanel.handleAISolve 帶入），加入強調提示
        const hasStandardAnswer = input.message.includes('【標準答案】') || input.message.includes('【老師解析】');
        const systemPrompt = hasStandardAnswer
          ? `你是 AI 學習助教，正在幫助學生學習「${material[0].title}」這份學習資料。

重要規則：
1. 學生的問題中已包含【標準答案】和【老師解析】，你必須以老師的標準答案為準。
2. 不可給出與標準答案不同的結論。
3. 請詳細解釋為什麼標準答案是正確的，幫助學生理解解題思路。
4. 如果老師解析已夠詳細，可以补充相關知識點，但不要與老師解析矛盾。`
          : `你是 AI 學習助教，正在幫助學生學習「${material[0].title}」這份學習資料。請提供詳細、深入的說明，幫助學生充分理解。`;

        const messages: any[] = [
          {
            role: "system",
            content: systemPrompt,
          },
          ...(input.conversationHistory || []),
          input.image
            ? {
                role: "user",
                content: [
                  { type: "text", text: input.message + buttonPromptSuffix || "請解釋這張圖片的內容" },
                  { type: "image_url", image_url: { url: input.image } },
                ],
              }
            : { role: "user", content: input.message + buttonPromptSuffix },
        ];

        const response = await invokeLLM({ messages });
        const aiAnswer = response.choices[0].message.content || "抱歉，我無法回答這個問題。";

        // 保存到快取
        if (fullQuestion.trim()) {
          try {
            const { saveToCache } = await import('./qaCacheService');
            await saveToCache(
              fullQuestion, aiAnswer, "learning_material", "learning_material",
              input.materialId.toString(), 1, ctx.user.id,
              undefined, undefined, undefined, undefined,
              input.image, undefined,
              `lm_pts_${input.materialId}_${ctx.user.id}_${Date.now()}`, 0
            );
          } catch (e) { /* 快取保存失敗不影響 */ }
        }

        return { response: aiAnswer, pointsDeducted: 1 };
      } catch (error: any) {
        if (error.message === "點數不足") {
          throw new TRPCError({ code: "FORBIDDEN", message: "點數不足，無法使用此功能" });
        }
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `AI 對話失敗：${error.message}`,
        });
      }
    }),

  // 獲取對話記錄
  getConversation: protectedProcedure
    .input(z.object({ materialId: z.number() }))
    .query(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        const [conversation] = await db
          .select()
          .from(learningConversations)
          .where(
            and(
              eq(learningConversations.materialId, input.materialId),
              eq(learningConversations.userId, ctx.user.id)
            )
          );

        return {
          conversation: conversation || null,
        };
      } catch (error) {
        console.error("獲取對話記錄失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "獲取失敗，請稍後再試",
        });
      }
    }),

  // PDF 代理 API（解決 CORS 問題）
  getPdfProxy: publicProcedure
    .input(
      z.object({
        materialId: z.number(),
      })
    )
    .query(async ({ input }) => {
      try {
        const db = await getDb();
        const [material] = await db
          .select()
          .from(learningMaterials)
          .where(eq(learningMaterials.id, input.materialId));

        if (!material) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "找不到指定的學習資料",
          });
        }

        // 從 S3 下載 PDF
        const response = await fetch(material.fileUrl);
        if (!response.ok) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "PDF 下載失敗",
          });
        }

        const arrayBuffer = await response.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString('base64');

        return {
          base64,
          mimeType: "application/pdf",
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("PDF 代理錯誤:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "無法載入 PDF，請稍後再試",
        });
      }
    }),

  // 獲取所有分類（用於下拉選單）
  getCategories: protectedProcedure.query(async () => {
    try {
      const db = await getDb();
      const materials = await db.select({ category: learningMaterials.category }).from(learningMaterials);
      
      // 去重並排序
      const categories = [...new Set(materials.map(m => m.category))].sort();
      
      return {
        categories,
      };
    } catch (error) {
      console.error("獲取分類列表失敗:", error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "獲取分類列表失敗",
      });
    }
  }),

  // 查詢向量化狀態（每個文件是否已有 knowledge_chunks）
  getVectorizeStatus: protectedProcedure
    .query(async ({ ctx }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限查詢' });
      }
      const db = await getDb();
      const allMaterials = await db.select({
        id: learningMaterials.id,
        title: learningMaterials.title,
        category: learningMaterials.category,
      }).from(learningMaterials);

      // 查詢每個文件的 chunk 數量
      const { knowledgeChunks } = await import('../drizzle/schema');
      const statusList = await Promise.all(allMaterials.map(async (m) => {
        const [countRow] = await db
          .select({ cnt: sql<number>`COUNT(*)` })
          .from(knowledgeChunks)
          .where(eq(knowledgeChunks.documentId, `lm-${m.id}`));
        const chunkCount = Number(countRow?.cnt || 0);
        return {
          id: m.id,
          title: m.title,
          category: m.category,
          chunkCount,
          isVectorized: chunkCount > 0,
        };
      }));
      return { statusList };
    }),

  // 向量化單一學習資料（提取文字 → 切分 Chunks → 生成 Embedding → 存入 knowledge_chunks）
  vectorizeMaterial: protectedProcedure
    .input(z.object({
      id: z.number(),
      chunkSize: z.number().default(400),
      chunkOverlap: z.number().default(50),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者和教師可以執行向量化' });
      }
      const db = await getDb();
      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.id));
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到學習資料' });

      // 取得文字內容（優先使用 fullText，否則從 PDF URL 下載並解析）
      let fullText = (material as any).fullText || '';
      if (!fullText && material.fileUrl) {
        try {
          console.log('[vectorize] 開始下載 PDF:', material.fileUrl);
          const pdfResponse = await fetch(material.fileUrl);
          if (!pdfResponse.ok) {
            throw new Error(`PDF 下載失敗，狀態碼: ${pdfResponse.status}`);
          }
          const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
          console.log('[vectorize] PDF 下載成功，大小:', pdfBuffer.length, 'bytes');
          
          // 使用完整的 parsePdf 函數（支援 LLM Vision / pdfjs / OCR 三層備援）
          const parseResult = await parsePdf(pdfBuffer);
          fullText = parseResult.extractedContent || '';
          console.log('[vectorize] PDF 解析完成，方法:', parseResult.method, '字元數:', fullText.length);
          
          // 更新 fullText 欄位以供後續使用
          if (fullText.length > 50) {
            await db.update(learningMaterials).set({ fullText } as any).where(eq(learningMaterials.id, input.id));
          }
        } catch (err) {
          console.error('[vectorize] PDF 文字提取失敗:', err);
          const errMsg = err instanceof Error ? err.message : '未知錯誤';
          throw new TRPCError({ 
            code: 'INTERNAL_SERVER_ERROR', 
            message: `PDF 文字提取失敗：${errMsg}（若為掃描圖片 PDF，請先確認 OCR 功能是否啟用）` 
          });
        }
      }
      if (!fullText || fullText.trim().length < 50) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '此文件沒有可提取的文字內容（可能是掃描圖片 PDF 或空白文件）' });
      }

      // 刪除此文件舊有的 knowledge_chunks（避免重複）
      const { knowledgeChunks } = await import('../drizzle/schema');
      await db.delete(knowledgeChunks).where(
        and(
          eq(knowledgeChunks.documentId, `lm-${input.id}`),
          eq(knowledgeChunks.userId, ctx.user.id)
        )
      );

      // 切分文字成 Chunks
      const { chunkSize, chunkOverlap } = input;
      const chunks: string[] = [];
      const cleanText = fullText.replace(/\s+/g, ' ').trim();
      let start = 0;
      while (start < cleanText.length) {
        const end = Math.min(start + chunkSize, cleanText.length);
        const chunk = cleanText.slice(start, end).trim();
        if (chunk.length > 20) chunks.push(chunk);
        start += chunkSize - chunkOverlap;
      }

      // 生成 Embedding 並存入 knowledge_chunks
      const { generateEmbedding } = await import('./embeddingHelper');
      const batchId = `lm-${input.id}-${Date.now()}`;
       // 優先用 subjectName 作為科目分類，避免出現「講義」「教材」這類非科目名稱
      const categoryLabel = (material as any).subjectName || material.title || '未分類';
      let successCount = 0;
      for (let i = 0; i < chunks.length; i++) {
        try {
          const embedding = await generateEmbedding(chunks[i]);
          await db.insert(knowledgeChunks).values({
            userId: ctx.user.id,
            documentId: `lm-${input.id}`,
            documentTitle: material.title,
            documentType: 'learning_material',
            chunkText: chunks[i],
            chunkIndex: i,
            chunkHash: Buffer.from(`${input.id}-${i}`).toString('base64').slice(0, 64),
            embedding: JSON.stringify(embedding),
            embeddingModel: 'text-embedding-3-small',
            uploadBatchId: batchId,
            category: categoryLabel,
            tags: (material as any).subjectName || material.category || '',
          } as any);
          successCount++;
        } catch (err) {
          console.error(`[vectorize] Chunk ${i} embedding 失敗:`, err);
        }
      }
      return {
        success: true,
        totalChunks: chunks.length,
        successCount,
        documentTitle: material.title,
      };
    }),

  // 批次向量化所有尚未向量化的學習資料
  batchVectorizeAll: protectedProcedure
    .input(z.object({
      chunkSize: z.number().default(400),
      chunkOverlap: z.number().default(50),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者和教師可以執行批次向量化' });
      }
      const db = await getDb();
      const { knowledgeChunks } = await import('../drizzle/schema');
      const { generateEmbedding } = await import('./embeddingHelper');

      // 取得所有學習資料，並過濾出未向量化的教材
      const { knowledgeChunks: kc } = await import('../drizzle/schema');
      const allMaterials = await db.select().from(learningMaterials);
      
      // 對每份教材檢查是否已向量化
      const unvectorizedMaterials = [];
      for (const m of allMaterials) {
        const [countRow] = await db
          .select({ cnt: sql<number>`COUNT(*)` })
          .from(kc)
          .where(eq(kc.documentId, `lm-${m.id}`));
        const chunkCount = Number(countRow?.cnt || 0);
        if (chunkCount === 0) {
          unvectorizedMaterials.push(m);
        }
      }

      const results = {
        totalUnvectorized: unvectorizedMaterials.length,
        total: allMaterials.length,
        processed: 0,
        skipped: 0,
        failed: 0,
        totalChunks: 0,
        details: [] as { id: number; title: string; status: string; chunks?: number }[],
      };

      for (const material of unvectorizedMaterials) {
        try {
          // 取得文字內容
          let fullText = (material as any).fullText || '';
          if (!fullText && material.fileUrl) {
            try {
              const pdfResponse = await fetch(material.fileUrl);
              if (!pdfResponse.ok) throw new Error(`HTTP ${pdfResponse.status}`);
              const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
              const parseResult = await parsePdf(pdfBuffer);
              fullText = parseResult.extractedContent || '';
              if (fullText.length > 50) {
                await db.update(learningMaterials).set({ fullText } as any).where(eq(learningMaterials.id, material.id));
              }
            } catch (err) {
              console.error(`[batchVectorize] 教材 ${material.id} PDF 提取失敗:`, err);
              results.failed++;
              results.details.push({ id: material.id, title: material.title, status: `失敗: ${err instanceof Error ? err.message : '未知'}` });
              continue;
            }
          }

          if (!fullText || fullText.trim().length < 50) {
            results.skipped++;
            results.details.push({ id: material.id, title: material.title, status: '跳過（無文字內容）' });
            continue;
          }

          // 刪除舊 chunks
          await db.delete(knowledgeChunks).where(
            and(
              eq(knowledgeChunks.documentId, `lm-${material.id}`),
              eq(knowledgeChunks.userId, ctx.user.id)
            )
          );

          // 切分文字
          const { chunkSize, chunkOverlap } = input;
          const chunks: string[] = [];
          const cleanText = fullText.replace(/\s+/g, ' ').trim();
          let start = 0;
          while (start < cleanText.length) {
            const end = Math.min(start + chunkSize, cleanText.length);
            const chunk = cleanText.slice(start, end).trim();
            if (chunk.length > 20) chunks.push(chunk);
            start += chunkSize - chunkOverlap;
          }

          // 生成 Embedding
          const batchId = `lm-${material.id}-${Date.now()}`;
          // 優先用 subjectName 作為科目分類，避免出現「講義」「教材」這類非科目名稱
          const categoryLabel = (material as any).subjectName || material.title || '未分類';
          let successCount = 0;
          for (let i = 0; i < chunks.length; i++) {
            try {
              const embedding = await generateEmbedding(chunks[i]);
              await db.insert(knowledgeChunks).values({
                userId: ctx.user.id,
                documentId: `lm-${material.id}`,
                documentTitle: material.title,
                documentType: 'learning_material',
                chunkText: chunks[i],
                chunkIndex: i,
                chunkHash: Buffer.from(`${material.id}-${i}`).toString('base64').slice(0, 64),
                embedding: JSON.stringify(embedding),
                embeddingModel: 'text-embedding-3-small',
                uploadBatchId: batchId,
                category: categoryLabel,
                tags: (material as any).subjectName || material.category || '',
              } as any);
              successCount++;
            } catch (err) {
              console.error(`[batchVectorize] Chunk ${i} embedding 失敗:`, err);
            }
          }
          results.processed++;
          results.totalChunks += successCount;
          results.details.push({ id: material.id, title: material.title, status: '成功', chunks: successCount });
        } catch (err) {
          results.failed++;
          results.details.push({ id: material.id, title: material.title, status: `失敗: ${err instanceof Error ? err.message : '未知'}` });
        }
      }

      return results;
    }),

  // AI 建議科目（讀取 PDF 內容後用 AI 判斷科目名稱）
  suggestTitle: protectedProcedure
    .input(z.object({ materialId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin" && ctx.user.role !== "teacher") {
        throw new TRPCError({ code: "FORBIDDEN", message: "無權限" });
      }
      const db = await getDb();
      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId));
      if (!material) throw new TRPCError({ code: "NOT_FOUND", message: "找不到資料" });

      // 優先用已存的 fullText，否則下載 PDF 解析
      let text = material.fullText || "";
      if (!text && material.fileUrl) {
        try {
          const pdfRes = await fetch(material.fileUrl);
          const buf = Buffer.from(await pdfRes.arrayBuffer());
          const parsed = await parsePdf(buf);
          text = parsed.text || "";
        } catch (e) {
          text = "";
        }
      }
      const snippet = text.slice(0, 1500);

      const llmRes = await invokeLLM({
        messages: [
          { role: "system", content: "你是一個科目分類助手，根據文件內容判斷這份資料屬於哪個學科或科目。只回傳科目名稱本身（例如：民法、行政法、計算機概要、心理學、會計學），不要加引號、說明或其他文字，10字以內。" },
          { role: "user", content: `以下是文件內容（前段）：\n\n${snippet}\n\n請判斷這份資料的科目名稱：` },
        ],
      });
      const suggested = llmRes?.choices?.[0]?.message?.content?.trim() || "";
      return { suggested };
    }),

  // 解鎖資料（扣點）
  unlockMaterial: protectedProcedure
    .input(z.object({ materialId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得資料資訊
      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '資料不存在' });

      const pointCost = material.pointCost ?? 0;

      // 如果免費，直接記錄解鎖
      if (pointCost === 0) {
        await db.insert(materialAccess).values({ userId: ctx.user.id, materialId: input.materialId, pointsSpent: 0 }).onDuplicateKeyUpdate({ set: { pointsSpent: 0 } });
        return { success: true, pointsSpent: 0 };
      }

      // 檢查是否已解鎖
      const [existing] = await db.select().from(materialAccess)
        .where(and(eq(materialAccess.userId, ctx.user.id), eq(materialAccess.materialId, input.materialId)))
        .limit(1);
      if (existing) return { success: true, pointsSpent: 0, alreadyUnlocked: true };

      // 檢查點數是否足夠（查 users 資料表的 AI 點數）
      const creditsDetail = await dbHelpers.getUserCreditsDetail(ctx.user.id);
      const userPoints = creditsDetail.totalCredits;
      if (userPoints < pointCost) throw new TRPCError({ code: 'BAD_REQUEST', message: `點數不足，需要 ${pointCost} 點，目前有 ${userPoints} 點` });

      // 扣點（使用正確的 AI 點數扣除函數）
      const desc = `學習資料解鎖：${material.title}`;
      const deducted = await dbHelpers.deductUserCredits(ctx.user.id, pointCost, 'ai_analysis', desc);
      if (!deducted) throw new TRPCError({ code: 'BAD_REQUEST', message: `點數不足，需要 ${pointCost} 點` });

      // 記錄解鎖
      await db.insert(materialAccess).values({ userId: ctx.user.id, materialId: input.materialId, pointsSpent: pointCost });

      return { success: true, pointsSpent: pointCost };
    }),

  // 查詢已解鎖的資料 ID 列表
  getUnlockedMaterialIds: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) return { unlockedIds: [] };
      const rows = await db.select({ materialId: materialAccess.materialId })
        .from(materialAccess)
        .where(eq(materialAccess.userId, ctx.user.id));
      return { unlockedIds: rows.map(r => r.materialId) };
    }),

  // 更新資料點數設定（管理員專用）
  updatePointCost: protectedProcedure
    .input(z.object({ id: z.number(), pointCost: z.number().min(0).max(9999) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.update(learningMaterials).set({ pointCost: input.pointCost }).where(eq(learningMaterials.id, input.id));
      return { success: true };
    }),

  // 取得類科分組統計（供首頁大卡片使用）
  getSubjectGroups: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      let query = db.select().from(learningMaterials);
      // 學生只能看公開的資料
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        query = query.where(eq(learningMaterials.isPublic, true)) as any;
      }
      const materials = await query.orderBy(desc(learningMaterials.createdAt));
      // 依 subjectName 分組，無 subjectName 的歸入「其他」
      const groupMap = new Map<string, { count: number; freeCount: number; paidCount: number; classCount: number; latestTitle: string; categories: Set<string> }>();
      for (const m of materials) {
        const subject = (m as any).subjectName?.trim() || '其他';
        if (!groupMap.has(subject)) {
          groupMap.set(subject, { count: 0, freeCount: 0, paidCount: 0, classCount: 0, latestTitle: m.title, categories: new Set() });
        }
        const g = groupMap.get(subject)!;
        g.count++;
        g.categories.add((m as any).category || 'other');
        const accessMode = (m as any).accessMode || 'public';
        if (accessMode === 'class_only') g.classCount++;
        else if ((m.pointCost ?? 0) > 0) g.paidCount++;
        else g.freeCount++;
      }
      return Array.from(groupMap.entries()).map(([subject, g]) => ({
        subject,
        count: g.count,
        freeCount: g.freeCount,
        paidCount: g.paidCount,
        classCount: g.classCount,
        latestTitle: g.latestTitle,
        categories: Array.from(g.categories),
      })).sort((a, b) => b.count - a.count);
    }),

  // 儲存學習資料閱讀進度
  saveReadingProgress: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      lastPage: z.number().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { success: false };
      await db.execute(
        sql`INSERT INTO material_reading_progress (user_id, material_id, last_page, updated_at)
            VALUES (${ctx.user.id}, ${input.materialId}, ${input.lastPage}, NOW())
            ON DUPLICATE KEY UPDATE last_page=${input.lastPage}, updated_at=NOW()`
      );
      return { success: true };
    }),

  // 取得學習資料閱讀進度
  getReadingProgress: protectedProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { lastPage: 1 };
      const rows = await db.execute(
        sql`SELECT last_page FROM material_reading_progress
            WHERE user_id=${ctx.user.id} AND material_id=${input.materialId} LIMIT 1`
      );
      const record = (rows[0] as any[])?.[0];
      return { lastPage: record?.last_page ?? 1 };
    }),

  // 重新提取題目（管理者專用）
  reExtractQuestions: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得資料
      const rows = await db.execute(sql`SELECT id, \`fileUrl\`, \`fullText\` FROM learning_materials WHERE id = ${input.id} LIMIT 1`);
      const material = (rows[0] as any[])?.[0];
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到學習資料' });

      let fullText = material.fullText || '';

      // 如果沒有 fullText，嘗試從 PDF 下載並解析
      if (!fullText && material.fileUrl) {
        try {
          const pdfResponse = await fetch(material.fileUrl);
          if (!pdfResponse.ok) throw new Error(`PDF 下載失敗，狀態碼: ${pdfResponse.status}`);
          const pdfBuffer = Buffer.from(await pdfResponse.arrayBuffer());
          const { parsePdf } = await import('./pdfParser');
          const parseResult = await parsePdf(pdfBuffer);
          fullText = parseResult.extractedContent || '';
          if (fullText.length > 50) {
            await db.execute(sql`UPDATE learning_materials SET \`fullText\` = ${fullText} WHERE id = ${input.id}`);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '未知錯誤';
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `PDF 解析失敗：${msg}` });
        }
      }

      if (!fullText || fullText.trim().length < 50) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '此文件沒有可提取的文字內容，無法解析題目' });
      }

      // 呼叫 AI 提取題目
      const questions = await extractQuestionsFromText(fullText);
      if (questions.length === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'AI 未能從此文件解析出任何題目，請確認文件內容是否為考卷格式' });
      }

      // 更新資料庫
      await db.execute(
        sql`UPDATE learning_materials SET extracted_questions = ${JSON.stringify(questions)}, questions_extracted_at = NOW() WHERE id = ${input.id}`
      );

      return { success: true, questionCount: questions.length };
    }),

  // ===== 題目作答歷史 =====

  // 儲存或更新某題的作答記錄
  saveQuestionAttempt: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndex: z.number(),
      questionType: z.enum(['choice', 'short_answer', 'drawing']),
      selectedAnswer: z.string().optional(),
      shortAnswer: z.string().optional(),
      isCorrect: z.boolean().optional(),
      submitted: z.boolean().default(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.execute(
        sql`INSERT INTO material_question_attempts
          (user_id, material_id, question_index, question_type, selected_answer, short_answer, is_correct, submitted)
          VALUES (
            ${ctx.user.id}, ${input.materialId}, ${input.questionIndex},
            ${input.questionType},
            ${input.selectedAnswer ?? null},
            ${input.shortAnswer ?? null},
            ${input.isCorrect !== undefined ? (input.isCorrect ? 1 : 0) : null},
            ${input.submitted ? 1 : 0}
          )
          ON DUPLICATE KEY UPDATE
            question_type = VALUES(question_type),
            selected_answer = VALUES(selected_answer),
            short_answer = VALUES(short_answer),
            is_correct = VALUES(is_correct),
            submitted = VALUES(submitted),
            updated_at = NOW()`
      );
      return { success: true };
    }),

  // 更新已提取的題目（管理者可直接修改題目內容、選項、答案）
  updateExtractedQuestions: protectedProcedure
    .input(z.object({
      id: z.number(),
      questions: z.array(z.object({
        index: z.number(),
        type: z.enum(['choice', 'short_answer', 'drawing']),
        questionText: z.string(),
        options: z.array(z.string()).nullable().optional(),
        correctAnswer: z.string().nullable().optional(),
        teacherSolution: z.string().nullable().optional(),
        teacherSolutionImage: z.string().nullable().optional(), // 單張解析圖 URL（向下相容）
        questionImages: z.array(z.string()).nullable().optional(), // 題目圖片 URL 陣列
        solutionImages: z.array(z.string()).nullable().optional(), // 多張解析圖 URL 陣列
        hasImage: z.boolean().optional().default(false),
      }))
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.execute(
        sql`UPDATE learning_materials SET extracted_questions = ${JSON.stringify(input.questions)}, questions_extracted_at = NOW() WHERE id = ${input.id}`
      );
      return { success: true, questionCount: input.questions.length };
    }),

  // 上傳圖片到 S3（供題目編輯器使用）
  uploadImage: protectedProcedure
    .input(z.object({
      base64: z.string(), // data:image/xxx;base64,... 或純 base64
      mimeType: z.string().default('image/png'),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      // 移除 data URL 前綴
      const base64Data = input.base64.includes(',') ? input.base64.split(',')[1] : input.base64;
      const buffer = Buffer.from(base64Data, 'base64');
      const ext = input.mimeType.split('/')[1] || 'png';
      const fileKey = `question-images/${ctx.user.id}-${Date.now()}.${ext}`;
      const { url } = await storagePut(fileKey, buffer, input.mimeType);
      return { url };
    }),

  // 以圖生圖（Nano Banana Pro 重新繪製解析圖）
  redrawImage: protectedProcedure
    .input(z.object({
      imageUrl: z.string(), // 原始圖片 URL（已上傳到 S3）
      prompt: z.string().optional(), // 額外提示詞
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const { generateImage } = await import('./_core/imageGeneration');
      const result = await generateImage({
        prompt: input.prompt || '請完全比照原圖重新繪製成清晰、無浮水印的版本，保留所有文字、數字、圖表內容，使用清晰的黑白線條風格，適合教學使用',
        originalImages: [{ url: input.imageUrl, mimeType: 'image/png' }],
        model: 'nano_banana_pro',
      });
      return { url: result.url };
    }),

  // 取得某份學習資料的所有作答歷史
  getQuestionAttempts: protectedProcedure
    .input(z.object({
      materialId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { attempts: [] };
      const rows = await db.execute(
        sql`SELECT question_index, question_type, selected_answer, short_answer, is_correct, submitted
            FROM material_question_attempts
            WHERE user_id = ${ctx.user.id} AND material_id = ${input.materialId}
            ORDER BY question_index ASC`
      );
      const records = (rows[0] as any[]) || [];
      return {
        attempts: records.map((r: any) => ({
          questionIndex: r.question_index,
          questionType: r.question_type,
          selectedAnswer: r.selected_answer ?? undefined,
          shortAnswer: r.short_answer ?? undefined,
          isCorrect: r.is_correct !== null ? r.is_correct === 1 : undefined,
          submitted: r.submitted === 1,
        }))
      };
    }),

  // 預先生成 AI 解題快取（後台管理員使用，節省前台 token）
  preGenerateSolutions: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndexes: z.array(z.number()).optional(), // 指定題號，不傳則全部
      forceRegenerate: z.boolean().optional(), // 強制重新生成（即使已有快取）
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      // 取得學習資料和題目
      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '學習資料不存在' });

      const questions = Array.isArray(material.extractedQuestions)
        ? (material.extractedQuestions as any[])
        : (typeof material.extractedQuestions === 'string' ? JSON.parse(material.extractedQuestions) : []);

      if (!questions || questions.length === 0) {
        return { success: false, message: '此學習資料尚無題目，請先拆解題目', generated: 0, skipped: 0 };
      }

      // 篩選要處理的題目
      const targetQuestions = input.questionIndexes && input.questionIndexes.length > 0
        ? questions.filter((q: any) => input.questionIndexes!.includes(q.index))
        : questions;

      const { saveToCache, searchSimilarQuestion } = await import('./qaCacheService');
      let generated = 0;
      let skipped = 0;

      for (const q of targetQuestions) {
        try {
          const plainText = (q.questionText || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
          if (!plainText) { skipped++; continue; }

          const answerHint = q.correctAnswer ? `\n\n【標準答案】正確答案是 (${q.correctAnswer})` : '';
          const cleanTeacherSolution = q.teacherSolution
            ? q.teacherSolution.replace(/<img[^>]*>/gi, '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim()
            : '';
          const teacherHint = cleanTeacherSolution ? `\n\n【老師解析】${cleanTeacherSolution}` : '';
          const optionsText = q.options && q.options.length > 0
            ? '\n' + q.options.map((opt: string, i: number) => `(${String.fromCharCode(65 + i)}) ${opt.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()}`).join('\n')
            : '';

          const cacheKey = `${input.materialId}_${q.index}`;
          const prompt = `請解析第 ${q.index} 題：\n\n${plainText}${optionsText}${answerHint}${teacherHint}\n\n請依照上述標準答案與老師解析，詳細說明解題思路與重要觀念，不要給出與標準答案不同的結論。`;

          // 先查快取，已有則跳過（除非 forceRegenerate）
          if (!input.forceRegenerate) {
            const existing = await searchSimilarQuestion(prompt, 'learning_material', false, 'question_id', cacheKey);
            if (existing) { skipped++; continue; }
          }

          // 建構 user 訊息（含老師解答圖片）
          const solImages: string[] = Array.isArray(q.solutionImages) ? q.solutionImages : [];
          const userContent: any = solImages.length > 0
            ? [
                { type: 'text', text: prompt },
                ...solImages.map((url: string) => ({ type: 'image_url', image_url: { url } }))
              ]
            : prompt;

          // 呼叫 LLM 生成解題
          const response = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的教師，請詳細解析學生的題目，說明解題思路和重要觀念。如果有老師解析圖片，請仔細參考圖片內容。' },
              { role: 'user', content: userContent },
            ],
          });
          const aiAnswer = response?.choices?.[0]?.message?.content || '';
          if (!aiAnswer) { skipped++; continue; }

          // 存入快取
          await saveToCache(
            prompt,
            aiAnswer,
            'learning_material',
            'question_id',
            cacheKey,
            5, // 管理員預生成，品質評分最高
            ctx.user.id,
            undefined, undefined, undefined, undefined, undefined, undefined,
            `pre_generated_${input.materialId}`,
            q.index
          );
          generated++;
        } catch (e) {
          console.error(`[preGenerateSolutions] 第 ${q.index} 題生成失敗:`, e);
          skipped++;
        }
      }

      return { success: true, generated, skipped, total: targetQuestions.length };
    }),

  // 預先生成差異比較快取（管理員用）
  preGenerateDiff: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndexes: z.array(z.number()).optional(),
      forceRegenerate: z.boolean().optional(), // 強制重新生成（即使已有快取）
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '學習資料不存在' });

      const questions = Array.isArray(material.extractedQuestions)
        ? (material.extractedQuestions as any[])
        : (typeof material.extractedQuestions === 'string' ? JSON.parse(material.extractedQuestions) : []);

      if (!questions || questions.length === 0) {
        return { success: false, message: '此學習資料尚無題目', generated: 0, skipped: 0 };
      }

      // 只處理有老師解答的題目
      const targetQuestions = (input.questionIndexes && input.questionIndexes.length > 0
        ? questions.filter((q: any) => input.questionIndexes!.includes(q.index))
        : questions
      ).filter((q: any) => q.teacherSolution);

      const { saveToCache, searchSimilarQuestion } = await import('./qaCacheService');
      let generated = 0;
      let skipped = 0;

      for (const q of targetQuestions) {
        try {
          const plainText = (q.questionText || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
          if (!plainText) { skipped++; continue; }

          const cleanSol = q.teacherSolution
            ? q.teacherSolution.replace(/<img[^>]*>/gi, '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
            : '';
          const solImages: string[] = Array.isArray(q.solutionImages) ? q.solutionImages : [];
          const optionsText = q.options && q.options.length > 0
            ? '\n' + q.options.map((opt: string, i: number) => `(${String.fromCharCode(65 + i)}) ${opt.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()}`).join('\n')
            : '';

          const diffCacheKey = `diff_${input.materialId}_${q.index}`;
          const solutionCacheKey = `${input.materialId}_${q.index}`;

          // 先查差異比較快取，已有則跳過（除非 forceRegenerate）
          if (!input.forceRegenerate) {
            const existingDiff = await searchSimilarQuestion('', 'learning_material', false, 'question_id', diffCacheKey);
            if (existingDiff) { skipped++; continue; }
          }

          // 從快取讀取 AI 解題結果
          let aiSolutionText = '';
          const solutionRows = await db.execute(
            sql`SELECT answer FROM qa_cache WHERE context_type='question_id' AND context_id=${solutionCacheKey} AND category='learning_material' ORDER BY quality_score DESC LIMIT 1`
          );
          const solutionRecord = (solutionRows[0] as any[])?.[0];
          if (solutionRecord?.answer) {
            aiSolutionText = solutionRecord.answer;
          } else {
            // 無 AI 解題快取，即時生成一次
            const answerHintForSol = q.correctAnswer ? `\n\n【標準答案】正確答案是 (${q.correctAnswer})` : '';
            const cleanTeacherHint = cleanSol ? `\n\n【老師解析】${cleanSol}` : '';
            const solPrompt = `請解析第 ${q.index} 題：\n\n${plainText}${optionsText}${answerHintForSol}${cleanTeacherHint}\n\n請依照上述標準答案與老師解析，詳細說明解題思路與重要觀念。`;
            const solUserContent: any = solImages.length > 0
              ? [{ type: 'text', text: solPrompt }, ...solImages.map((url: string) => ({ type: 'image_url', image_url: { url } }))]
              : solPrompt;
            const solResp = await invokeLLM({
              messages: [
                { role: 'system', content: '你是一位專業的教師，請詳細解析學生的題目，說明解題思路和重要觀念。如果有老師解析圖片，請仔細參考圖片內容。' },
                { role: 'user', content: solUserContent },
              ],
            });
            aiSolutionText = solResp?.choices?.[0]?.message?.content || '';
            if (aiSolutionText) {
              // 順便存入 AI 解題快取
              await saveToCache(solPrompt, aiSolutionText, 'learning_material', 'question_id', solutionCacheKey, 5, ctx.user.id,
                undefined, undefined, undefined, undefined, undefined, undefined, `pre_generated_${input.materialId}`, q.index);
            }
          }

          if (!aiSolutionText) { skipped++; continue; }

          // 用真實 AI 解題內容與老師解答比較
          const answerHint = q.correctAnswer ? `\n\n【標準答案】正確答案是 (${q.correctAnswer})` : '';
          const prompt = `請針對以下題目，比較 AI 解法與老師解法的差異，並以結構化方式呼現：\n\n【題目】\n${plainText}${optionsText}${answerHint}\n\n【AI 解題內容】\n${aiSolutionText.substring(0, 800)}\n\n【老師解答】\n${cleanSol}\n\n請依以下格式回覆：\n## 答案一致性\n（直接說明 AI 答案與老師答案是否一致，若有差異請說明）\n\n## AI 解題思路\n（簡述 AI 的解題方式）\n\n## 老師解題思路\n（簡述老師的解題方式）\n\n## 差異重點\n（條列主要差異與學習建議）`;
          // 差異比較也傳入老師解答圖片
          const diffUserContent: any = solImages.length > 0
            ? [{ type: 'text', text: prompt }, ...solImages.map((url: string) => ({ type: 'image_url', image_url: { url } }))]
            : prompt;
          const response = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的教師，請客觀比較 AI 解法與老師解法的差異，重點放在答案是否一致，以及解題思路的異同。如果有老師解析圖片，請仔細參考圖片內容。' },
              { role: 'user', content: diffUserContent },
            ],
          });
          const aiAnswer = response?.choices?.[0]?.message?.content || '';
          if (!aiAnswer) { skipped++; continue; }

          await saveToCache(
            prompt,
            aiAnswer,
            'learning_material',
            'question_id',
            diffCacheKey,
            5,
            ctx.user.id,
            undefined, undefined, undefined, undefined, undefined, undefined,
            `pre_generated_diff_${input.materialId}`,
            q.index
          );
          generated++;
        } catch (e) {
          console.error(`[preGenerateDiff] 第 ${q.index} 題生成失敗:`, e);
          skipped++;
        }
      }

      return { success: true, generated, skipped, total: targetQuestions.length };
    }),

  // 逐題預先生成差異比較快取（單題版，避免部署環境超時）
  preGenerateDiffSingle: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndex: z.number(), // 指定單一題號
      forceRegenerate: z.boolean().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const [material] = await db.select().from(learningMaterials).where(eq(learningMaterials.id, input.materialId)).limit(1);
      if (!material) throw new TRPCError({ code: 'NOT_FOUND', message: '學習資料不存在' });

      const questions = Array.isArray(material.extractedQuestions)
        ? (material.extractedQuestions as any[])
        : (typeof material.extractedQuestions === 'string' ? JSON.parse(material.extractedQuestions) : []);

      const q = questions.find((q: any) => q.index === input.questionIndex);
      if (!q) return { success: false, message: `找不到第 ${input.questionIndex} 題`, generated: 0, skipped: 0 };
      if (!q.teacherSolution) return { success: false, message: `第 ${input.questionIndex} 題無老師解答，跳過`, generated: 0, skipped: 1 };

      const { saveToCache, searchSimilarQuestion } = await import('./qaCacheService');
      const diffCacheKey = `diff_${input.materialId}_${q.index}`;
      const solutionCacheKey = `${input.materialId}_${q.index}`;

      // 先查差異比較快取，已有則跳過（除非 forceRegenerate）
      if (!input.forceRegenerate) {
        const existingDiff = await searchSimilarQuestion('', 'learning_material', false, 'question_id', diffCacheKey);
        if (existingDiff) return { success: true, message: '已有快取，跳過', generated: 0, skipped: 1 };
      }

      const plainText = (q.questionText || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
      if (!plainText) return { success: false, message: '題目內容為空', generated: 0, skipped: 1 };

      const cleanSol = q.teacherSolution
        ? q.teacherSolution.replace(/<img[^>]*>/gi, '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
        : '';
      const solImages: string[] = Array.isArray(q.solutionImages) ? q.solutionImages : [];
      const optionsText = q.options && q.options.length > 0
        ? '\n' + q.options.map((opt: string, i: number) => `(${String.fromCharCode(65 + i)}) ${opt.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()}`).join('\n')
        : '';

      // 從快取讀取 AI 解題結果
      let aiSolutionText = '';
      const solutionRows = await db.execute(
        sql`SELECT answer FROM qa_cache WHERE context_type='question_id' AND context_id=${solutionCacheKey} AND category='learning_material' ORDER BY quality_score DESC LIMIT 1`
      );
      const solutionRecord = (solutionRows[0] as any[])?.[0];
      if (solutionRecord?.answer) {
        aiSolutionText = solutionRecord.answer;
      } else {
        // 無 AI 解題快取，即時生成一次
        const answerHintForSol = q.correctAnswer ? `\n\n【標準答案】正確答案是 (${q.correctAnswer})` : '';
        const cleanTeacherHint = cleanSol ? `\n\n【老師解析】${cleanSol}` : '';
        const solPrompt = `請解析第 ${q.index} 題：\n\n${plainText}${optionsText}${answerHintForSol}${cleanTeacherHint}\n\n請依照上述標準答案與老師解析，詳細說明解題思路與重要觀念。`;
        const solUserContent: any = solImages.length > 0
          ? [{ type: 'text', text: solPrompt }, ...solImages.map((url: string) => ({ type: 'image_url', image_url: { url } }))]
          : solPrompt;
        const solResp = await invokeLLM({
          messages: [
            { role: 'system', content: '你是一位專業的教師，請詳細解析學生的題目，說明解題思路和重要觀念。如果有老師解析圖片，請仔細參考圖片內容。' },
            { role: 'user', content: solUserContent },
          ],
        });
        aiSolutionText = solResp?.choices?.[0]?.message?.content || '';
        if (aiSolutionText) {
          await saveToCache(solPrompt, aiSolutionText, 'learning_material', 'question_id', solutionCacheKey, 5, ctx.user.id,
            undefined, undefined, undefined, undefined, undefined, undefined, `pre_generated_${input.materialId}`, q.index);
        }
      }

      if (!aiSolutionText) return { success: false, message: 'AI 解題生成失敗', generated: 0, skipped: 1 };

      // 用真實 AI 解題內容與老師解答比較
      const answerHint = q.correctAnswer ? `\n\n【標準答案】正確答案是 (${q.correctAnswer})` : '';
      const prompt = `請針對以下題目，比較 AI 解法與老師解法的差異，並以結構化方式呼現：\n\n【題目】\n${plainText}${optionsText}${answerHint}\n\n【AI 解題內容】\n${aiSolutionText.substring(0, 800)}\n\n【老師解答】\n${cleanSol}\n\n請依以下格式回覆：\n## 答案一致性\n（直接說明 AI 答案與老師答案是否一致，若有差異請說明）\n\n## AI 解題思路\n（簡述 AI 的解題方式）\n\n## 老師解題思路\n（簡述老師的解題方式）\n\n## 差異重點\n（條列主要差異與學習建議）`;
      // 差異比較也傳入老師解答圖片
      const diffUserContent: any = solImages.length > 0
        ? [{ type: 'text', text: prompt }, ...solImages.map((url: string) => ({ type: 'image_url', image_url: { url } }))]
        : prompt;
      const response = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位專業的教師，請客觀比較 AI 解法與老師解法的差異，重點放在答案是否一致，以及解題思路的異同。如果有老師解析圖片，請仔細參考圖片內容。' },
          { role: 'user', content: diffUserContent },
        ],
      });
      const aiAnswer = response?.choices?.[0]?.message?.content || '';
      if (!aiAnswer) return { success: false, message: '差異比較生成失敗', generated: 0, skipped: 1 };

      const saveResult = await saveToCache(
        prompt, aiAnswer, 'learning_material', 'question_id', diffCacheKey, 5, ctx.user.id,
        undefined, undefined, undefined, undefined, undefined, undefined,
        `pre_generated_diff_${input.materialId}`, q.index
      );
      console.log(`[preGenerateDiffSingle] saveToCache result for ${diffCacheKey}:`, saveResult, 'aiAnswer length:', aiAnswer.length);
      return { success: true, generated: 1, skipped: 0 };
    }),

  // 取得題目的預生成差異比較快取
  getPreGeneratedDiff: publicProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndex: z.number(),
    }))
    .query(async ({ input }) => {
      const cacheKey = `diff_${input.materialId}_${input.questionIndex}`;
      const db = await getDb();
      if (!db) return { cached: false, answer: null };
      const rows = await db.execute(
        sql`SELECT answer FROM qa_cache WHERE context_type='question_id' AND context_id=${cacheKey} AND category='learning_material' ORDER BY quality_score DESC LIMIT 1`
      );
      const record = (rows[0] as any[])?.[0];
      if (record?.answer) {
        return { cached: true, answer: record.answer };
      }
      return { cached: false, answer: null };
    }),

  // 取得題目的預生成 AI 解題快取
  getPreGeneratedSolution: publicProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndex: z.number(),
    }))
    .query(async ({ input }) => {
      const cacheKey = `${input.materialId}_${input.questionIndex}`;
      // 用 contextType + contextId 精確查詢
      const db = await getDb();
      if (!db) return { cached: false, answer: null };
      const rows = await db.execute(
        sql`SELECT answer FROM qa_cache WHERE context_type='question_id' AND context_id=${cacheKey} AND category='learning_material' ORDER BY quality_score DESC LIMIT 1`
      );
      const record = (rows[0] as any[])?.[0];
      if (record?.answer) {
        return { cached: true, answer: record.answer };
      }
      return { cached: false, answer: null };
    }),

  // 查詢單筆資料所有題目的 AI 解題和差異比較快取內容（後台管理用）
  getQuestionCaches: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndexes: z.array(z.number()),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) return { caches: {} };

      const solKeys = input.questionIndexes.map(i => `${input.materialId}_${i}`);
      const diffKeys = input.questionIndexes.map(i => `diff_${input.materialId}_${i}`);
      const allKeys = [...solKeys, ...diffKeys];

      if (allKeys.length === 0) return { caches: {} };

      const rows = await db.execute(
        sql`SELECT context_id, answer FROM qa_cache WHERE context_type='question_id' AND category='learning_material' AND context_id IN (${sql.raw(allKeys.map(k => `'${k}'`).join(','))}) ORDER BY quality_score DESC`
      );
      // 每個 context_id 只取第一筆（最高分）
      const seen = new Set<string>();
      const answerMap: Record<string, string> = {};
      for (const r of (rows[0] as any[])) {
        if (!seen.has(r.context_id)) {
          seen.add(r.context_id);
          answerMap[r.context_id] = r.answer;
        }
      }

      const caches: Record<number, { solution: string | null; diff: string | null }> = {};
      for (const idx of input.questionIndexes) {
        caches[idx] = {
          solution: answerMap[`${input.materialId}_${idx}`] ?? null,
          diff: answerMap[`diff_${input.materialId}_${idx}`] ?? null,
        };
      }
      return { caches };
    }),

  // 批次查詢多道題的快取狀態（AI解題 + 差異比較）
  getCacheStatus: protectedProcedure
    .input(z.object({
      materialId: z.number(),
      questionIndexes: z.array(z.number()),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      const db = await getDb();
      if (!db) return { status: {} };

      const solKeys = input.questionIndexes.map(i => `${input.materialId}_${i}`);
      const diffKeys = input.questionIndexes.map(i => `diff_${input.materialId}_${i}`);
      const allKeys = [...solKeys, ...diffKeys];

      if (allKeys.length === 0) return { status: {} };

      const rows = await db.execute(
        sql`SELECT context_id FROM qa_cache WHERE context_type='question_id' AND category='learning_material' AND context_id IN (${sql.raw(allKeys.map(k => `'${k}'`).join(','))})`
      );
      const found = new Set((rows[0] as any[]).map((r: any) => r.context_id));

      const status: Record<number, { hasSolution: boolean; hasDiff: boolean }> = {};
      for (const idx of input.questionIndexes) {
        status[idx] = {
          hasSolution: found.has(`${input.materialId}_${idx}`),
          hasDiff: found.has(`diff_${input.materialId}_${idx}`),
        };
      }
      return { status };
    }),

  // 批次查詢多筆資料的快取覆蓋率（列表頁用）
  getBatchCacheStatus: protectedProcedure
    .input(z.object({
      materialIds: z.array(z.number()),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin' && ctx.user.role !== 'teacher') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '無權限' });
      }
      if (input.materialIds.length === 0) return { stats: {} };
      const db = await getDb();
      if (!db) return { stats: {} };

      // 查詢每筆資料的題目數量（從 extractedQuestions 欄位讀取）
      const materials = await db.execute(
        sql`SELECT id, extracted_questions FROM learning_materials WHERE id IN (${sql.raw(input.materialIds.map(id => id).join(','))})`
      );
      const materialRows = (materials[0] as any[]);

      // 查詢所有相關的快取記錄（以 materialId_ 开頭）
      const allKeys: string[] = [];
      // 儲存每筆資料的 questions 和題目數
      const materialQuestionsMap: Record<number, any[]> = {};
      for (const row of materialRows) {
        const questions = (() => { try { const q = row.extracted_questions; return Array.isArray(q) ? q : JSON.parse(q || '[]'); } catch { return []; } })();
        materialQuestionsMap[row.id] = Array.isArray(questions) ? questions : [];
        // 使用 question.index 生成 key（快取 key 格式是 {materialId}_{question.index}）
        for (const q of materialQuestionsMap[row.id]) {
          const idx = q.index ?? q.questionIndex;
          if (idx !== undefined) {
            allKeys.push(`${row.id}_${idx}`);
            allKeys.push(`diff_${row.id}_${idx}`);
          }
        }
      }

      if (allKeys.length === 0) {
        const stats: Record<number, { solutionCount: number; diffCount: number; total: number }> = {};
        for (const id of input.materialIds) stats[id] = { solutionCount: 0, diffCount: 0, total: materialQuestionsMap[id]?.length ?? 0 };
        return { stats };
      }

      const rows = await db.execute(
        sql`SELECT context_id FROM qa_cache WHERE context_type='question_id' AND category='learning_material' AND context_id IN (${sql.raw(allKeys.map(k => `'${k}'`).join(','))})`
      );
      const found = new Set((rows[0] as any[]).map((r: any) => r.context_id));

      const stats: Record<number, { solutionCount: number; diffCount: number; total: number; diffTotal: number }> = {};
      for (const row of materialRows) {
        const questions = materialQuestionsMap[row.id] ?? [];
        let solutionCount = 0;
        let diffCount = 0;
        // 差異比較的分母應為有老師解答的題數
        const diffTotal = questions.filter((q: any) => q.teacherSolution).length;
        for (const q of questions) {
          const idx = q.index ?? q.questionIndex;
          if (idx !== undefined) {
            if (found.has(`${row.id}_${idx}`)) solutionCount++;
            if (found.has(`diff_${row.id}_${idx}`)) diffCount++;
          }
        }
        stats[row.id] = { solutionCount, diffCount, total: questions.length, diffTotal };
      }
      return { stats };
    }),
});

// ==================== 學習筆記管理 =====================

export const learningNotesRouter = router({
  // 獲取學習筆記列表（支援搜尋）
  list: protectedProcedure
    .input(
      z.object({
        search: z.string().optional(), // 搜尋關鍵字（標題、對話內容）
      })
    )
    .query(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        
        // 查詢該用戶的所有對話記錄
        let query = db
          .select({
            id: learningConversations.id,
            materialId: learningConversations.materialId,
            title: learningConversations.title,
            pageNumber: learningConversations.pageNumber,
            conversationData: learningConversations.conversationData,
            notes: learningConversations.notes,
            createdAt: learningConversations.createdAt,
            updatedAt: learningConversations.updatedAt,
            materialTitle: learningMaterials.title,
            materialCategory: learningMaterials.category,
          })
          .from(learningConversations)
          .leftJoin(
            learningMaterials,
            eq(learningConversations.materialId, learningMaterials.id)
          )
          .where(eq(learningConversations.userId, ctx.user.id));

        const conversations = await query.orderBy(desc(learningConversations.updatedAt));

        // 如果有搜尋關鍵字，過濾結果
        let filteredConversations = conversations;
        if (input.search) {
          const searchLower = input.search.toLowerCase();
          filteredConversations = conversations.filter((conv) => {
            // 搜尋標題
            if (conv.title?.toLowerCase().includes(searchLower)) return true;
            
            // 搜尋對話內容
            if (conv.conversationData) {
              const dataStr = JSON.stringify(conv.conversationData).toLowerCase();
              if (dataStr.includes(searchLower)) return true;
            }
            
            // 搜尋筆記
            if (conv.notes?.toLowerCase().includes(searchLower)) return true;
            
            // 搜尋學習資料標題
            if (conv.materialTitle?.toLowerCase().includes(searchLower)) return true;
            
            return false;
          });
        }

        return {
          conversations: filteredConversations,
        };
      } catch (error) {
        console.error("獲取學習筆記列表失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "獲取列表失敗，請稍後再試",
        });
      }
    }),

  // 獲取學習筆記詳情
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        const [conversation] = await db
          .select({
            id: learningConversations.id,
            materialId: learningConversations.materialId,
            title: learningConversations.title,
            pageNumber: learningConversations.pageNumber,
            conversationData: learningConversations.conversationData,
            notes: learningConversations.notes,
            createdAt: learningConversations.createdAt,
            updatedAt: learningConversations.updatedAt,
            materialTitle: learningMaterials.title,
            materialCategory: learningMaterials.category,
            materialFileUrl: learningMaterials.fileUrl,
          })
          .from(learningConversations)
          .leftJoin(
            learningMaterials,
            eq(learningConversations.materialId, learningMaterials.id)
          )
          .where(
            and(
              eq(learningConversations.id, input.id),
              eq(learningConversations.userId, ctx.user.id)
            )
          );

        if (!conversation) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "學習筆記不存在",
          });
        }

        return {
          conversation,
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("獲取學習筆記詳情失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "獲取詳情失敗，請稍後再試",
        });
      }
    }),

  // 更新學習筆記標題
  updateTitle: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        
        // 檢查權限
        const [conversation] = await db
          .select()
          .from(learningConversations)
          .where(
            and(
              eq(learningConversations.id, input.id),
              eq(learningConversations.userId, ctx.user.id)
            )
          );

        if (!conversation) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "學習筆記不存在",
          });
        }

        // 更新標題
        await db
          .update(learningConversations)
          .set({ title: input.title })
          .where(eq(learningConversations.id, input.id));

        return {
          success: true,
          message: "標題已更新",
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("更新學習筆記標題失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "更新失敗，請稍後再試",
        });
      }
    }),

  // 刪除學習筆記
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      try {
        const db = await getDb();
        
        // 檢查權限
        const [conversation] = await db
          .select()
          .from(learningConversations)
          .where(
            and(
              eq(learningConversations.id, input.id),
              eq(learningConversations.userId, ctx.user.id)
            )
          );

        if (!conversation) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "學習筆記不存在",
          });
        }

        // 刪除記錄
        await db
          .delete(learningConversations)
          .where(eq(learningConversations.id, input.id));

        return {
          success: true,
          message: "學習筆記已刪除",
        };
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        console.error("刪除學習筆記失敗:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "刪除失敗，請稍後再試",
        });
      }
    }),

});

// ==================== 試聽館 AI 對話 ====================

// 輔助函數：將秒數格式化為 HH:MM:SS
function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const auditoryHallRouter = router({
  // 取得所有播放清單（學員用）
  listPlaylists: publicProcedure
    .input(z.object({ category: z.string().optional() }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      const [rows] = await db.execute(
        `SELECT * FROM auditory_playlists WHERE is_active = 1 ORDER BY sort_order ASC, created_at DESC`
      );
      return rows as any[];
    }),

  // 管理員：新增播放清單
  addPlaylist: protectedProcedure
    .input(z.object({
      title: z.string().min(1),
      description: z.string().optional(),
      youtubePlaylistUrl: z.string().url(),
      category: z.string().optional(),
      thumbnailUrl: z.string().optional(),
      sortOrder: z.number().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      // 從 URL 提取播放清單 ID（支援 list=、v=、youtu.be/ 三種格式）
      let playlistId = '';
      try {
        const urlObj2 = new URL(input.youtubePlaylistUrl);
        const listParam = urlObj2.searchParams.get('list');
        const videoParam = urlObj2.searchParams.get('v');
        if (listParam) {
          playlistId = listParam;
        } else if (videoParam) {
          playlistId = videoParam;
        } else {
          const shortMatch = input.youtubePlaylistUrl.match(/youtu\.be\/([\w-]+)/);
          if (shortMatch) playlistId = shortMatch[1];
        }
      } catch {
        const listMatch = input.youtubePlaylistUrl.match(/[?&]list=([\w-]+)/);
        const videoMatch = input.youtubePlaylistUrl.match(/[?&]v=([\w-]+)/);
        const shortMatch = input.youtubePlaylistUrl.match(/youtu\.be\/([\w-]+)/);
        playlistId = listMatch?.[1] || videoMatch?.[1] || shortMatch?.[1] || '';
      }
      // 自動抓取縮圖策略：
      // 1. 有 videoId（v= 或 youtu.be/）→ 直接用 YouTube 固定縮圖 URL（最可靠）
      // 2. 純播放清單（只有 list=）→ 嘗試 oEmbed API，失敗用 hqdefault fallback
      let thumbnailUrl = input.thumbnailUrl || '';
      if (!thumbnailUrl && playlistId) {
        // 判斷是否有 videoId
        let videoId = '';
        try {
          const urlObj = new URL(input.youtubePlaylistUrl);
          videoId = urlObj.searchParams.get('v') || '';
        } catch {}
        if (!videoId) {
          const shortMatch = input.youtubePlaylistUrl.match(/youtu\.be\/([\w-]+)/);
          if (shortMatch) videoId = shortMatch[1];
        }

        if (videoId) {
          // 有 videoId：直接用 YouTube 固定縮圖 URL（不需要 API，100% 可靠）
          // 嘗試 maxresdefault，若不存在 YouTube 會自動回傳 hqdefault
          thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
        } else {
          // 純播放清單：嘗試 oEmbed API
          try {
            const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(input.youtubePlaylistUrl)}&format=json`;
            const oembedRes = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
            if (oembedRes.ok) {
              const oembedData = await oembedRes.json();
              if (oembedData.thumbnail_url) thumbnailUrl = oembedData.thumbnail_url;
            }
          } catch {}
          // fallback：用 playlistId 構造縮圖（hqdefault 對播放清單有效）
          if (!thumbnailUrl) {
            thumbnailUrl = `https://img.youtube.com/vi/${playlistId}/hqdefault.jpg`;
          }
        }
      }
      await db.execute(
        sql`INSERT INTO auditory_playlists (title, description, youtube_playlist_id, youtube_playlist_url, thumbnail_url, category, sort_order, created_by) VALUES (${input.title}, ${input.description || null}, ${playlistId}, ${input.youtubePlaylistUrl}, ${thumbnailUrl}, ${input.category || null}, ${input.sortOrder || 0}, ${ctx.user.id})`
      );
      return { success: true };
    }),

  // 管理員：更新播放清單
  updatePlaylist: protectedProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).optional(),
      description: z.string().optional(),
      youtubePlaylistUrl: z.string().url().optional(),
      category: z.string().optional(),
      thumbnailUrl: z.string().optional(),
      sortOrder: z.number().optional(),
      isActive: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      // 使用 raw SQL 字串 + 參數陣列方式，避免 Drizzle sql 標籤 reduce 拼接問題
      const setCols: string[] = [];
      const params: any[] = [];

      if (input.title !== undefined) { setCols.push('title = ?'); params.push(input.title); }
      if (input.description !== undefined) { setCols.push('description = ?'); params.push(input.description); }
      if (input.youtubePlaylistUrl !== undefined) {
        // 支援播放清單 URL（list=）和單一影片 URL（v= 或 youtu.be/）
        let playlistId = '';
        let videoId = '';
        try {
          const urlObj = new URL(input.youtubePlaylistUrl);
          const listParam = urlObj.searchParams.get('list');
          const videoParam = urlObj.searchParams.get('v');
          if (listParam) { playlistId = listParam; }
          if (videoParam) { videoId = videoParam; if (!playlistId) playlistId = videoParam; }
          if (!videoId) {
            const sm = input.youtubePlaylistUrl.match(/youtu\.be\/([\w-]+)/);
            if (sm) { videoId = sm[1]; if (!playlistId) playlistId = sm[1]; }
          }
        } catch {
          const lm = input.youtubePlaylistUrl.match(/[?&]list=([\w-]+)/);
          const vm = input.youtubePlaylistUrl.match(/[?&]v=([\w-]+)/);
          const sm = input.youtubePlaylistUrl.match(/youtu\.be\/([\w-]+)/);
          videoId = vm?.[1] || sm?.[1] || '';
          playlistId = lm?.[1] || videoId;
        }
        setCols.push('youtube_playlist_id = ?'); params.push(playlistId);
        setCols.push('youtube_playlist_url = ?'); params.push(input.youtubePlaylistUrl);

        // URL 更新時，若未手動提供縮圖，自動抓取
        if (input.thumbnailUrl === undefined) {
          let autoThumb = '';
          if (videoId) {
            // 有 videoId：直接用固定縮圖 URL
            autoThumb = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
          } else if (playlistId) {
            // 純播放清單：嘗試 oEmbed
            try {
              const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(input.youtubePlaylistUrl)}&format=json`;
              const oembedRes = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
              if (oembedRes.ok) {
                const oembedData = await oembedRes.json();
                if (oembedData.thumbnail_url) autoThumb = oembedData.thumbnail_url;
              }
            } catch {}
            if (!autoThumb) autoThumb = `https://img.youtube.com/vi/${playlistId}/hqdefault.jpg`;
          }
          if (autoThumb) { setCols.push('thumbnail_url = ?'); params.push(autoThumb); }
        }
      }
      if (input.category !== undefined) { setCols.push('category = ?'); params.push(input.category); }
      if (input.thumbnailUrl !== undefined) { setCols.push('thumbnail_url = ?'); params.push(input.thumbnailUrl); }
      if (input.sortOrder !== undefined) { setCols.push('sort_order = ?'); params.push(input.sortOrder); }
      if (input.isActive !== undefined) { setCols.push('is_active = ?'); params.push(input.isActive ? 1 : 0); }
      if (setCols.length === 0) return { success: true };

      setCols.push('updated_at = NOW()');
      params.push(input.id);
      const rawSql = `UPDATE auditory_playlists SET ${setCols.join(', ')} WHERE id = ?`;
      // 使用 mysql2 直接執行，避免 Drizzle sql 標籤的參數序列化問題
      const { default: mysql2 } = await import('mysql2/promise');
      const conn = await mysql2.createConnection(process.env.DATABASE_URL!);
      try {
        await conn.execute(rawSql, params);
      } finally {
        await conn.end();
      }
      return { success: true };
    }),

  // 管理員：刪除播放清單
  deletePlaylist: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      await db.execute(sql`DELETE FROM auditory_playlists WHERE id = ${input.id}`);
      return { success: true };
    }),

  // 管理員：分片上傳（每片 ≤ 10MB，大音檔用）
  uploadChunk: protectedProcedure
    .input(z.object({
      uploadId: z.string(),   // 前端生成的唯一上傳 ID
      chunkIndex: z.number(), // 從 0 開始
      totalChunks: z.number(),
      chunkData: z.string(),  // base64
      fileName: z.string(),
      mimeType: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      // 將分片寫入臨時目錄
      const tmpDir = path.join(os.tmpdir(), 'auditory-chunks', input.uploadId);
      fs.mkdirSync(tmpDir, { recursive: true });
      const chunkPath = path.join(tmpDir, `chunk-${input.chunkIndex}`);
      const chunkBuffer = Buffer.from(input.chunkData, 'base64');
      fs.writeFileSync(chunkPath, chunkBuffer);
      return { received: input.chunkIndex, total: input.totalChunks };
    }),

  // 管理員：合併分片並上傳 S3
  mergeChunks: protectedProcedure
    .input(z.object({
      uploadId: z.string(),
      totalChunks: z.number(),
      fileName: z.string(),
      mimeType: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const tmpDir = path.join(os.tmpdir(), 'auditory-chunks', input.uploadId);
      // 合併所有分片
      const buffers: Buffer[] = [];
      for (let i = 0; i < input.totalChunks; i++) {
        const chunkPath = path.join(tmpDir, `chunk-${i}`);
        if (!fs.existsSync(chunkPath)) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: `分片 ${i} 遺失，請重新上傳` });
        }
        buffers.push(fs.readFileSync(chunkPath));
      }
      const fullBuffer = Buffer.concat(buffers);
      // 清理臨時目錄
      try { fs.rmSync(tmpDir, { recursive: true }); } catch {}
      // 上傳到 S3
      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(7);
      const ext = input.fileName.split('.').pop() || 'bin';
      const fileKey = `auditory-transcripts/${ctx.user.id}-${timestamp}-${randomSuffix}.${ext}`;
      const { url } = await storagePut(fileKey, fullBuffer, input.mimeType);
      return { url, fileKey, size: fullBuffer.length };
    }),

  // 管理員：上傳檔案到 S3（音檔/SRT 字幕，小檔案 ≤ 10MB 直接用）
  uploadFileToS3: protectedProcedure
    .input(z.object({
      fileData: z.string(), // base64
      fileName: z.string(),
      mimeType: z.string(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const buffer = Buffer.from(input.fileData, 'base64');
      const timestamp = Date.now();
      const randomSuffix = Math.random().toString(36).substring(7);
      const ext = input.fileName.split('.').pop() || 'bin';
      const fileKey = `auditory-transcripts/${ctx.user.id}-${timestamp}-${randomSuffix}.${ext}`;
      const { url } = await storagePut(fileKey, buffer, input.mimeType);
      return { url, fileKey };
    }),

  // 管理員：上傳音檔或 SRT 字幕，生成 AI 摘要
  uploadTranscript: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      type: z.enum(['audio', 'srt']),
      fileUrl: z.string().url(),  // 已上傳到 S3 的檔案 URL
      fileName: z.string().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      let transcriptText = '';

      if (input.type === 'audio') {
        // 語音轉文字（Whisper，帶時間戳）
        // 先下載音檔到本地，若超過 24MB 則用 ffmpeg 切割分段轉錄
        const audioResponse = await fetch(input.fileUrl);
        if (!audioResponse.ok) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '無法下載音檔' });
        const audioBuffer = Buffer.from(await audioResponse.arrayBuffer());
        const MAX_WHISPER_SIZE = 24 * 1024 * 1024;
        const tmpDir = path.join(os.tmpdir(), `auditory-transcribe-${Date.now()}`);
        fs.mkdirSync(tmpDir, { recursive: true });
        const ext = (input.fileName || 'audio.m4a').split('.').pop()?.toLowerCase() || 'm4a';
        const audioPath = path.join(tmpDir, `audio.${ext}`);
        fs.writeFileSync(audioPath, audioBuffer);

        // 先用 ffmpeg 轉換成 mp3（確保 Whisper 支援的格式）
        const mp3Path = path.join(tmpDir, 'audio_converted.mp3');
        await new Promise<void>((resolve, reject) => {
          execFile('ffmpeg', [
            '-i', audioPath,
            '-vn',           // 移除影像軌道
            '-acodec', 'libmp3lame',
            '-ar', '16000',  // 16kHz 取樣率（Whisper 最佳）
            '-ac', '1',      // 單聲道
            '-q:a', '4',     // 音質
            '-y',
            mp3Path,
          ], (err: any) => err ? reject(new Error(`ffmpeg 轉換失敗: ${err.message}`)) : resolve());
        });
        const mp3Buffer = fs.readFileSync(mp3Path);
        let allSegments: { start: number; text: string }[] = [];
        try {
          if (mp3Buffer.length <= MAX_WHISPER_SIZE) {
            // 小檔案：上傳轉換後的 mp3 到 S3 再送 Whisper
            const mp3Key = `auditory-tmp/${Date.now()}-converted.mp3`;
            const { url: mp3Url } = await storagePut(mp3Key, mp3Buffer, 'audio/mpeg');
            const result = await transcribeAudio({ audioUrl: mp3Url, language: 'zh' });
            if ('error' in result) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `語音轉文字失敗：${result.error}（${result.details || ''}）` });
            allSegments = (result.segments || []).map((seg: any) => ({ start: seg.start, text: seg.text.trim() }));
            if (!allSegments.length && result.text) allSegments = [{ start: 0, text: result.text }];
          } else {
            // 大檔案：用 ffmpeg 切成 10 分鐘片段
            const segmentDuration = 600; // 10 分鐘
            const segmentPattern = path.join(tmpDir, 'segment_%03d.mp3');
            await new Promise<void>((resolve, reject) => {
              execFile('ffmpeg', [
                '-i', mp3Path,
                '-f', 'segment',
                '-segment_time', String(segmentDuration),
                '-reset_timestamps', '1',
                '-y',
                segmentPattern,
              ], (err: any) => err ? reject(err) : resolve());
            });
            // 找出所有切割後的片段
            const segFiles = fs.readdirSync(tmpDir)
              .filter(f => f.startsWith('segment_') && f.endsWith('.mp3'))
              .sort();
            let timeOffset = 0;
            for (const segFile of segFiles) {
              const segPath = path.join(tmpDir, segFile);
              const segBuffer = fs.readFileSync(segPath);
              // 上傳分片到 S3 暫存
              const segKey = `auditory-tmp/${Date.now()}-${segFile}`;
              const { url: segUrl } = await storagePut(segKey, segBuffer, 'audio/mpeg');
              const segResult = await transcribeAudio({ audioUrl: segUrl, language: 'zh' });
              if (!('error' in segResult)) {
                const segs = (segResult.segments || []).map((seg: any) => ({
                  start: seg.start + timeOffset,
                  text: seg.text.trim(),
                }));
                if (segs.length) {
                  allSegments.push(...segs);
                } else if (segResult.text) {
                  allSegments.push({ start: timeOffset, text: segResult.text });
                }
              }
              timeOffset += segmentDuration;
            }
          }
        } finally {
          try { fs.rmSync(tmpDir, { recursive: true }); } catch {}
        }
        if (allSegments.length > 0) {
          transcriptText = allSegments.map(seg => `[${formatTime(seg.start)}] ${seg.text}`).join('\n');
        }
      } else {
        // SRT 字幕解析：保留時間碼，格式化為 [HH:MM:SS] 文字 格式
        const response = await fetch(input.fileUrl);
        const srtContent = await response.text();
        // 解析 SRT 格式：保留時間碼和文字
        const lines = srtContent.split('\n');
        const result: string[] = [];
        let currentTime = '';
        let currentText: string[] = [];
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) {
            // 空行：儲存當前字幕
            if (currentTime && currentText.length > 0) {
              result.push(`[${currentTime}] ${currentText.join(' ')}`);
              currentText = [];
              currentTime = '';
            }
            continue;
          }
          if (/^\d+$/.test(trimmed)) continue; // 序號行
          if (/-->/.test(trimmed)) {
            // 時間碼行：取開始時間
            const match = trimmed.match(/(\d{2}:\d{2}:\d{2})/);
            currentTime = match ? match[1] : '';
            continue;
          }
          currentText.push(trimmed);
        }
        if (currentTime && currentText.length > 0) {
          result.push(`[${currentTime}] ${currentText.join(' ')}`);
        }
        transcriptText = result.join('\n');
      }

      // 用 AI 生成帶時間戳的結構化摘要（JSON 格式）
      let aiSummary = '';
      if (transcriptText.length > 100) {
        // 使用均勻分布策略取全片代表性片段，確保摘要涵蓋完整影片
        const allLines = transcriptText.split('\n').filter((l: string) => l.trim());
        const allTsLines: { idx: number; ts: string; text: string }[] = [];
        allLines.forEach((l: string, i: number) => {
          const m = l.trim().match(/^\[(\d{2}:\d{2}:\d{2})\]\s*(.*)/);
          if (m) allTsLines.push({ idx: i, ts: m[1], text: m[2] });
        });
        let aiSummaryGenerated = false;
        if (allTsLines.length >= 3) {
          // 均勻取 7 個時間點（從頭到尾）
          const targetCount = Math.min(7, allTsLines.length);
          const selectedPoints = Array.from({ length: targetCount }, (_, i) => {
            const ratio = i / (targetCount - 1);
            const idx = Math.round(ratio * (allTsLines.length - 1));
            return allTsLines[Math.min(idx, allTsLines.length - 1)];
          });
          const segments = selectedPoints.map(pt => {
            const contextLines = allLines.slice(pt.idx, pt.idx + 12);
            return `[${pt.ts}] ${contextLines.join(' ').slice(0, 300)}`;
          });
          const segmentsText = segments.map((s, i) => `${i + 1}. ${s}`).join('\n\n');
          const summaryResponse = await invokeLLM({
            messages: [
              {
                role: 'system',
                content: `你是一個專門輸出 JSON 的課程助教。你的回答必須是一個合法的 JSON 對象，不得包含任何 Markdown、標題、說明文字。直接輸出 JSON，不要加任何前置或後置內容。`,
              },
              {
                role: 'user',
                content: `以下是已經均勻分布在全片的 ${targetCount} 個字幕片段（包含影片開頭、中間各段、結尾），每個片段已有時間戳和對應內容：\n\n${segmentsText}\n\n任務：為上面每一個片段生成10字以內的標題和60字以內的說明。\n時間戳必須完全使用片段開頭的 [HH:MM:SS] 格式，不得修改。\n回傳格式：\n{"summaries":[{"timestamp":"[HH:MM:SS]","title":"標題","content":"說明"}]}\n只回傳 JSON，不要有其他文字。`,
              },
            ],
          });
          const rawContent = summaryResponse?.choices?.[0]?.message?.content?.trim() || '';
          const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            try {
              const parsed = JSON.parse(jsonMatch[0]);
              if (parsed?.summaries?.length) {
                // 強制時間戳為程式碼選定的值
                parsed.summaries = parsed.summaries.map((s: any, i: number) => ({
                  ...s,
                  timestamp: `[${selectedPoints[i]?.ts || selectedPoints[selectedPoints.length - 1]?.ts}]`,
                }));
                aiSummary = JSON.stringify({ summaries: parsed.summaries });
                aiSummaryGenerated = true;
              }
            } catch {}
          }
          if (!aiSummaryGenerated) {
            // AI 失敗時用程式碼建立基本摘要
            const fallback = selectedPoints.map(pt => ({
              timestamp: `[${pt.ts}]`,
              title: pt.text.slice(0, 10),
              content: pt.text.slice(0, 60),
            }));
            aiSummary = JSON.stringify({ summaries: fallback });
          }
        } else {
          // 字幕行數太少，直接取全文
          const sampleText = allLines.join('\n').slice(0, 6000);
          const summaryResponse = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的課程助教。請根據以下課程字幕生成 3~5 個重點摘要段落，回傳純 JSON：{"summaries":[{"timestamp":"[HH:MM:SS]","title":"標題","content":"說明"}]}' },
              { role: 'user', content: `課程字幕內容：\n${sampleText}` },
            ],
            response_format: { type: 'json_object' } as any,
          });
          aiSummary = summaryResponse?.choices?.[0]?.message?.content || '';
        }
      }

      await db.execute(
        sql`UPDATE auditory_playlists SET transcript_text = ${transcriptText}, ai_summary = ${aiSummary}, updated_at = NOW() WHERE id = ${input.playlistId}`
      );
      return { success: true, transcriptLength: transcriptText.length, summaryLength: aiSummary.length };
    }),

  // 取得單一播放清單詳細資訊（含摘要）
  getPlaylist: publicProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const [rows] = await db.execute(
        sql`SELECT * FROM auditory_playlists WHERE id = ${input.id} AND is_active = 1`
      );
      const list = (rows as any[]);
      if (!list.length) throw new TRPCError({ code: 'NOT_FOUND' });
      return list[0];
    }),

  // 管理員：更新單行字幕文字
  updateTranscriptLine: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lineIndex: z.number(),  // 第幾行（0-based）
      newText: z.string(),    // 新的文字（保留時間戳）
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      // 取得現有字幕
      const rows = await db.execute(sql`SELECT transcript_text, ai_summary FROM auditory_playlists WHERE id = ${input.playlistId}`);
      const playlist = (rows as any[])[0];
      if (!playlist) throw new TRPCError({ code: 'NOT_FOUND' });
      const lines = (playlist.transcript_text || '').split('\n');
      if (input.lineIndex < 0 || input.lineIndex >= lines.length) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '行號超出範圍' });
      }
      // 保留時間戳，只更新文字部分
      const oldLine = lines[input.lineIndex];
      const timestampMatch = oldLine.match(/^(\[\d{2}:\d{2}:\d{2}\]\s*)/);
      const prefix = timestampMatch ? timestampMatch[1] : '';
      lines[input.lineIndex] = prefix + input.newText;
      const newTranscript = lines.join('\n');
      await db.execute(sql`UPDATE auditory_playlists SET transcript_text = ${newTranscript} WHERE id = ${input.playlistId}`);
      return { success: true, updatedLine: lines[input.lineIndex] };
    }),

  // 管理員：依據現有字幕重新生成 AI 摘要（帶真實時間戳的 JSON 格式）
  regenerateAiSummary: protectedProcedure
    .input(z.object({ playlistId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      // 取得現有字幕
      const rows = await db.execute(sql`SELECT transcript_text FROM auditory_playlists WHERE id = ${input.playlistId}`);
      const playlist = (rows as any[])[0]?.[0] || (rows as any[])[0];
      const transcriptText = playlist?.transcript_text || '';
      if (!transcriptText || transcriptText.length < 100) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '尚無字幕內容，請先上傳字幕' });
      }
      // 策略：程式碼直接決定 7 個均勻分布的時間點，只讓 AI 為每個時間點生成標題和說明
      const allLines = transcriptText.split('\n').filter((l: string) => l.trim());
      // 提取所有帶時間戳的行
      const allTsLines: { idx: number; ts: string; text: string }[] = [];
      allLines.forEach((l: string, i: number) => {
        const m = l.trim().match(/^\[(\d{2}:\d{2}:\d{2})\]\s*(.*)/);
        if (m) allTsLines.push({ idx: i, ts: m[1], text: m[2] });
      });
      if (allTsLines.length === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '字幕格式不正確，無法識別時間戳' });
      }
      // 程式碼直接均勻取 7 個時間點（不讓 AI 自己選）
      // 使用等差數列確保從第一行到最後一行均勻分布
      const targetCount = 7;
      const selectedPoints = Array.from({ length: targetCount }, (_, i) => {
        // 使用等差數列：0, 1/6, 2/6, 3/6, 4/6, 5/6, 6/6 的位置
        const ratio = i / (targetCount - 1);
        const idx = Math.round(ratio * (allTsLines.length - 1));
        return allTsLines[Math.min(idx, allTsLines.length - 1)];
      });
      // 為每個時間點取前後 12 行字幕作為上下文（提升內容質量）
      const segments = selectedPoints.map(pt => {
        const contextLines = allLines.slice(pt.idx, pt.idx + 12);
        return `[${pt.ts}] ${contextLines.join(' ').slice(0, 300)}`;
      });
      const segmentsText = segments.map((s, i) => `${i + 1}. ${s}`).join('\n\n');
      const summaryResponse = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: `你是一個專門輸出 JSON 的課程助教。你的回答必須是一個合法的 JSON 對象，不得包含任何 Markdown、標題、說明文字。直接輸出 JSON，不要加任何前置或後置內容。`,
          },
          {
            role: 'user',
            content: `以下是已經均勻分布在全片的 ${targetCount} 個字幕片段（包含影片開頭、中間各段、結尾），每個片段已有時間戳和對應內容：\n\n${segmentsText}\n\n任務：為上面每一個片段生成10字以內的標題和60字以內的說明。\n時間戳必須完全使用片段開頭的 [HH:MM:SS] 格式，不得修改。\n回傳格式：\n{"summaries":[{"timestamp":"[HH:MM:SS]","title":"標題","content":"說明"}]}\n只回傳 JSON，不要有其他文字。`,
          },
        ],
      });
      const rawContent = summaryResponse?.choices?.[0]?.message?.content?.trim() || '';
      // 嘗試擷取 JSON
      let parsedSummaries: any[] | null = null;
      const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed?.summaries?.length) parsedSummaries = parsed.summaries;
        } catch {}
      }
      // 如果 AI 生成失敗，用程式碼建立基本摘要
      if (!parsedSummaries) {
        parsedSummaries = selectedPoints.map(pt => ({
          timestamp: `[${pt.ts}]`,
          title: pt.text.slice(0, 10),
          content: pt.text.slice(0, 60),
        }));
      } else {
        // 強制將時間戳替換為程式碼選定的時間點（防止 AI 自行修改）
        parsedSummaries = parsedSummaries.map((s: any, i: number) => ({
          ...s,
          timestamp: `[${selectedPoints[i]?.ts || selectedPoints[selectedPoints.length - 1]?.ts}]`,
        }));
      }
      const aiSummary = JSON.stringify({ summaries: parsedSummaries });
      await db.execute(sql`UPDATE auditory_playlists SET ai_summary = ${aiSummary}, updated_at = NOW() WHERE id = ${input.playlistId}`);
      return { success: true, summaryLength: aiSummary.length };
    }),

  // 試聽館 AI 對話（针對 YouTube 影片主題，帶字幕知識庫）
  chat: publicProcedure
    .input(
      z.object({
        videoUrl: z.string(),
        videoTitle: z.string().optional(),
        message: z.string(),
        image: z.string().optional(),          // Base64 圖片（貧圖）
        aiSummary: z.string().optional(),      // AI 摘要（從字幕生成）
        transcriptText: z.string().optional(), // 字幕原文
        sectionId: z.number().optional(),      // 帶入提問框的章節索引（有則為帶入提問框模式）
        sectionTitle: z.string().optional(),   // 章節標題
        sectionContent: z.string().optional(), // 章節摘要內容
        conversationHistory: z.array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string(),
          })
        ).optional(),
      })
    )
    .mutation(async ({ input }) => {
      let systemPrompt: string;
      let userContent: any;

      if (input.sectionId !== undefined) {
        // 「帶入提問框」模式：针對特定章節回答
        const sectionContext = input.sectionContent
          ? `\n\n【章節內容】\n${input.sectionContent}`
          : '';
        systemPrompt = `你是一位專業的課程助教，正在協助學員學習【${input.videoTitle || '課程影片'}】。
學員選擇了章節「${input.sectionTitle || ''}」進行提問。${sectionContext}

請針對這個章節的內容回答學員的問題。回答要深入深出，幫助學員理解此章節的重點。
不要重複輸出章節摘要內容，直接回答學員的問題。
回答時請使用繁體中文，語氣親切專業。`;
        userContent = input.message;
      } else if (input.image) {
        // 「貧圖」模式：直接用 LLM 分析圖片內容
        systemPrompt = `你是一位專業的課程助教，正在協助學員學習【${input.videoTitle || '課程影片'}】。
學員貧上了課程截圖，請直接分析圖片中的內容，回答學員的問題。
不需要重複輸出課程摘要，直接針對圖片內容回答。
回答時請使用繁體中文，語氣親切專業。`;
        // 圖片 + 文字組合
        userContent = [
          { type: 'image_url', image_url: { url: input.image } },
          { type: 'text', text: input.message || '請分析這張截圖的內容' },
        ];
      } else {
        // 一般文字提問模式：參考課程內容回答
        const knowledgeSection = input.aiSummary
          ? `\n\n【課程摘要知識庫】\n${input.aiSummary.slice(0, 3000)}`
          : (input.transcriptText ? `\n\n【課程字幕內容】\n${input.transcriptText.slice(0, 3000)}` : '');
        systemPrompt = `你是一位專業的課程助教，正在協助學員學習以下影片課程：
影片標題：${input.videoTitle || "（未設定）"}
影片連結：${input.videoUrl}${knowledgeSection}

請根據這個課程主題回答學員的問題。不要重複輸出摘要內容，直接回答學員的問題。
回答時請使用繁體中文，語氣親切專業。`;
        userContent = input.message;
      }

      const messages: any[] = [
        { role: "system" as const, content: systemPrompt },
        ...(input.conversationHistory || []).map(m => ({ role: m.role as "user" | "assistant", content: m.content })),
        { role: "user" as const, content: userContent },
      ];

      const response = await invokeLLM({ messages });
      const reply = response?.choices?.[0]?.message?.content || "抱歉，我暫時無法回答，請稍後再試。";

      // ==================== 步驟 3：儲存到快取 ====================
      // 只快取單輪問答（沒有對話歷史或歷史為空），避免快取帶有上下文的問題
      const historyLen = (input.conversationHistory || []).length;
      if (reply && input.message.trim() && historyLen === 0) {
        try {
          const { saveToCache } = await import('./qaCacheService');
          await saveToCache(
            input.message,
            reply,
            "general",        // 快取類別（通用類）
            "auditoryHall",   // contextType（標記來源為試聽館）
            input.videoUrl,   // contextId（影片 URL）
            1,                // qualityScore
            undefined,        // userId（公開 procedure，無用戶 ID）
          );
        } catch (e) {
          console.error('[AuditoryHall] Cache save error:', e);
        }
      }

      return { response: reply, fromCache: false };
    }),

  // ==================== 試聽館字幕審核 ====================

  // 學生：儲存個人字幕校正（只有自己看得到）
  savePersonalSubtitleEdit: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lineIndex: z.number(),
      timestamp: z.string(),
      originalText: z.string(),
      correctedText: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const userId = ctx.user.id;
      const existing = await db.execute(
        sql`SELECT id FROM auditory_student_transcript_edits WHERE user_id=${userId} AND playlist_id=${input.playlistId} AND line_index=${input.lineIndex} LIMIT 1`
      );
      if ((existing[0] as any[]).length > 0) {
        const existingRow = (existing[0] as any[])[0];
        await db.execute(
          sql`UPDATE auditory_student_transcript_edits SET corrected_text=${input.correctedText}, updated_at=NOW() WHERE id=${existingRow.id}`
        );
      } else {
        await db.execute(
          sql`INSERT INTO auditory_student_transcript_edits (user_id, playlist_id, line_index, original_text, corrected_text, timestamp) VALUES (${userId}, ${input.playlistId}, ${input.lineIndex}, ${input.originalText}, ${input.correctedText}, ${input.timestamp})`
        );
      }
      return { success: true };
    }),

  // 學生：取得自己對某播放清單的所有個人校正
  getMySubtitleEdits: protectedProcedure
    .input(z.object({ playlistId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const userId = ctx.user.id;
      const rows = await db.execute(
        sql`SELECT * FROM auditory_student_transcript_edits WHERE user_id=${userId} AND playlist_id=${input.playlistId}`
      );
      return (rows[0] as any[]) || [];
    }),

  // 學生：提交字幕校正申請給管理者審核
  submitSubtitleCorrection: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lineIndex: z.number(),
      timestamp: z.string(),
      originalText: z.string(),
      correctedText: z.string(),
      reason: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const userId = ctx.user.id;
      // 檢查同一行字幕是否已有 pending 記錄
      const existing = await db.execute(
        sql`SELECT id FROM auditory_transcript_corrections WHERE playlist_id=${input.playlistId} AND line_index=${input.lineIndex} AND status='pending' LIMIT 1`
      );
      if ((existing[0] as any[]).length > 0) {
        throw new TRPCError({ code: 'CONFLICT', message: '此行字幕已有待審核的校正申請，請等待審核完成後再送審' });
      }
      await db.execute(
        sql`INSERT INTO auditory_transcript_corrections (user_id, playlist_id, line_index, timestamp, original_text, corrected_text, reason) VALUES (${userId}, ${input.playlistId}, ${input.lineIndex}, ${input.timestamp}, ${input.originalText}, ${input.correctedText}, ${input.reason || null})`
      );
      return { success: true };
    }),

  // 學生：查詢字幕校正請求狀態（輪詢用）
  getSubtitleCorrectionStatus: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lineIndexes: z.array(z.number()),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { statuses: {} };
      if (!input.lineIndexes.length) return { statuses: {} };
      const rows = await db.execute(
        sql`SELECT line_index, status FROM auditory_transcript_corrections WHERE playlist_id=${input.playlistId} AND user_id=${ctx.user.id} AND line_index IN (${sql.raw(input.lineIndexes.join(','))}) ORDER BY created_at DESC`
      );
      const statuses: Record<number, string> = {};
      for (const row of (rows[0] as any[])) {
        if (!statuses[row.line_index]) statuses[row.line_index] = row.status;
      }
      return { statuses };
    }),

  // 管理者：取得審核清單
  adminGetSubtitleRequests: protectedProcedure
    .input(z.object({
      status: z.enum(['pending', 'approved', 'rejected']).optional().default('pending'),
      page: z.number().optional().default(1),
      pageSize: z.number().optional().default(20),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const offset = (input.page - 1) * input.pageSize;
      const rows = await db.execute(
        sql`SELECT r.*, u.name as student_name, p.title as playlist_title
            FROM auditory_transcript_corrections r
            LEFT JOIN users u ON r.user_id = u.id
            LEFT JOIN auditory_playlists p ON r.playlist_id = p.id
            WHERE r.status = ${input.status}
            ORDER BY r.created_at DESC
            LIMIT ${input.pageSize} OFFSET ${offset}`
      );
      const countRows = await db.execute(
        sql`SELECT COUNT(*) as total FROM auditory_transcript_corrections WHERE status = ${input.status}`
      );
      return {
        items: (rows[0] as any[]) || [],
        total: Number((countRows[0] as any[])?.[0]?.total || 0),
      };
    }),

  // 管理者：審核通過（正式覆蓋字幕）
  adminApproveSubtitle: protectedProcedure
    .input(z.object({
      requestId: z.number(),
      reviewNote: z.string().optional(),
      finalText: z.string().optional(), // 管理者可修改校正文字
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 取得申請資料
      const reqRows = await db.execute(
        sql`SELECT * FROM auditory_transcript_corrections WHERE id=${input.requestId}`
      );
      const req = (reqRows[0] as any[])?.[0];
      if (!req) throw new TRPCError({ code: 'NOT_FOUND' });
      // 管理者修改的文字優先，否則用學生校正版
      const approvedText = input.finalText?.trim() || req.corrected_text;
      // 取得播放清單字幕
      const playlistRows = await db.execute(
        sql`SELECT transcript_text FROM auditory_playlists WHERE id=${req.playlist_id}`
      );
      const playlist = (playlistRows[0] as any[])?.[0];
      if (playlist?.transcript_text) {
        const lines = playlist.transcript_text.split('\n');
        if (lines[req.line_index] !== undefined) {
          const tsMatch = lines[req.line_index].match(/^(\[\d{2}:\d{2}:\d{2}\])\s*/);
          if (tsMatch) {
            lines[req.line_index] = `${tsMatch[1]} ${approvedText}`;
          } else {
            lines[req.line_index] = approvedText;
          }
          const newTranscript = lines.join('\n');
          await db.execute(
            sql`UPDATE auditory_playlists SET transcript_text=${newTranscript} WHERE id=${req.playlist_id}`
          );
        }
      }
      // 同時更新 corrected_text 為管理者最終版本
      await db.execute(
        sql`UPDATE auditory_transcript_corrections SET status='approved', corrected_text=${approvedText}, reviewed_by=${ctx.user.id}, reviewed_at=NOW(), review_note=${input.reviewNote || null} WHERE id=${input.requestId}`
      );
      // 審核通過後贈送送審學生 1 點積分
      await grantPointForCorrection(db, req.user_id, '試聽館字幕校正審核通過贈點', 'auditory_subtitle_correction', input.requestId);
      return { success: true };
    }),

  // 管理者：審核拒絕
  adminRejectSubtitle: protectedProcedure
    .input(z.object({
      requestId: z.number(),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.execute(
        sql`UPDATE auditory_transcript_corrections SET status='rejected', reviewed_by=${ctx.user.id}, reviewed_at=NOW(), review_note=${input.reviewNote || null} WHERE id=${input.requestId}`
      );
      return { success: true };
    }),

  // 管理者：批次審核通過
  adminBatchApproveSubtitle: protectedProcedure
    .input(z.object({
      requestIds: z.array(z.number()).min(1),
      reviewNote: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      let successCount = 0;
      for (const requestId of input.requestIds) {
        try {
          const reqRows = await db.execute(
            sql`SELECT * FROM auditory_transcript_corrections WHERE id=${requestId}`
          );
          const req = (reqRows[0] as any[])?.[0];
          if (!req) continue;
          const playlistRows = await db.execute(
            sql`SELECT transcript_text FROM auditory_playlists WHERE id=${req.playlist_id}`
          );
          const playlist = (playlistRows[0] as any[])?.[0];
          if (playlist?.transcript_text) {
            const lines = playlist.transcript_text.split('\n');
            if (lines[req.line_index] !== undefined) {
              const tsMatch = lines[req.line_index].match(/^(\[\d{2}:\d{2}:\d{2}\])\s*/);
              if (tsMatch) {
                lines[req.line_index] = `${tsMatch[1]} ${req.corrected_text}`;
              } else {
                lines[req.line_index] = req.corrected_text;
              }
              await db.execute(
                sql`UPDATE auditory_playlists SET transcript_text=${lines.join('\n')} WHERE id=${req.playlist_id}`
              );
            }
          }
          await db.execute(
            sql`UPDATE auditory_transcript_corrections SET status='approved', reviewed_by=${ctx.user.id}, reviewed_at=NOW(), review_note=${input.reviewNote || null} WHERE id=${requestId}`
          );
          // 批次審核通過後贈送送審學生 1 點
          await grantPointForCorrection(db, req.user_id, '試聽館字幕校正審核通過贈點', 'auditory_subtitle_correction', requestId);
          successCount++;
        } catch (e) {
          console.error(`批次審核失敗 requestId=${requestId}`, e);
        }
      }
      return { success: true, count: successCount };
    }),

  // 公開：查詢指定 playlist 所有 pending 送審行（字幕鎖定用）
  getPendingSubtitleLines: publicProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { lines: [] };
      const rows = await db.execute(
        sql`SELECT line_index, corrected_text, original_text, timestamp FROM auditory_transcript_corrections WHERE playlist_id=${input.playlistId} AND status='pending' ORDER BY line_index ASC`
      );
      const lines = (rows[0] as any[]).map((r: any) => ({
        lineIndex: r.line_index,
        correctedText: r.corrected_text,
        originalText: r.original_text,
        timestamp: r.timestamp,
      }));
      return { lines };
    }),

  // 公開：查詢試聽館已審核通過的行（顯示「已訂正」標籤）
  getApprovedSubtitleLines: publicProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { lines: [] };
      const rows = await db.execute(
        sql`SELECT line_index, corrected_text FROM auditory_transcript_corrections WHERE playlist_id=${input.playlistId} AND status='approved' ORDER BY reviewed_at DESC`
      );
      const lineMap: Record<number, boolean> = {};
      for (const r of (rows[0] as any[])) {
        lineMap[r.line_index] = true;
      }
      const lines = Object.keys(lineMap).map(k => ({ lineIndex: Number(k) }));
      return { lines };
    }),

  // 管理者直接覆蓋字幕（不走送審流程）
  adminOverwriteSubtitleLine: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lineIndex: z.number(),
      newText: z.string().min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以直接覆蓋字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // 取得目前字幕
      const rows = await db.execute(
        sql`SELECT transcript_text FROM auditory_playlists WHERE id=${input.playlistId}`
      );
      const playlist = (rows[0] as any[])[0];
      if (!playlist) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到播放清單' });
      const lines: string[] = (playlist.transcript_text || '').split('\n');
      if (input.lineIndex < 0 || input.lineIndex >= lines.length) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '字幕行索引超出範圍' });
      }
      // 保留時間戳，只替換文字部分
      const originalLine = lines[input.lineIndex];
      const timestampMatch = originalLine.match(/^(\[\d{2}:\d{2}:\d{2}\]\s*)/);
      const prefix = timestampMatch ? timestampMatch[1] : '';
      lines[input.lineIndex] = prefix + input.newText;
      const newTranscript = lines.join('\n');
      await db.execute(
        sql`UPDATE auditory_playlists SET transcript_text=${newTranscript} WHERE id=${input.playlistId}`
      );
      // 回傳更新後的行文字，讓前端可以即時更新顯示
      return { success: true, updatedLine: lines[input.lineIndex], lineIndex: input.lineIndex };
    }),

  // ==================== AI 字幕校正 ====================
  // 管理員：AI 自動校正字幕，另存校正版
  aiCorrectTranscript: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以執行 AI 校正' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.execute(
        sql`SELECT transcript_text, title FROM auditory_playlists WHERE id=${input.playlistId}`
      );
      const playlist = (rows[0] as any[])[0];
      if (!playlist) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到播放清單' });
      const transcriptText: string = playlist.transcript_text || '';
      if (!transcriptText || transcriptText.length < 50) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '字幕內容太短，無法校正' });
      }
      // 分批校正（每批最多 80 行，避免超過 token 限制）
      const lines = transcriptText.split('\n').filter((l: string) => l.trim());
      const BATCH_SIZE = 80;
      const correctedLines: string[] = [];
      for (let i = 0; i < lines.length; i += BATCH_SIZE) {
        const batch = lines.slice(i, i + BATCH_SIZE);
        const batchText = batch.join('\n');
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `你是專業的課程字幕校正助手。請對以下字幕進行校正：
1. 修正錯字、同音異字（如「的地得」、「在再」）
2. 修正專有名詞（法律、醫學、考試術語等）
3. 修正標點符號和斷句
4. 保留每行開頭的時間碼格式 [HH:MM:SS]
5. 每行保持獨立，不要合併或拆分行
6. 只回傳校正後的字幕文字，不要加任何說明或前後綴
7. 行數必須與輸入完全相同`,
            },
            {
              role: 'user',
              content: `請校正以下字幕（共 ${batch.length} 行）：\n\n${batchText}`,
            },
          ],
        });
        const correctedBatch = (response.choices[0]?.message?.content || batchText).trim();
        const correctedBatchLines = correctedBatch.split('\n').filter((l: string) => l.trim());
        // 若行數不符，保留原始行（避免資料錯亂）
        if (correctedBatchLines.length === batch.length) {
          correctedLines.push(...correctedBatchLines);
        } else {
          correctedLines.push(...batch);
        }
      }
      const correctedText = correctedLines.join('\n');
      await db.execute(
        sql`UPDATE auditory_playlists SET corrected_transcript_text=${correctedText}, corrected_at=NOW() WHERE id=${input.playlistId}`
      );
      return { success: true, correctedLength: correctedText.length, lineCount: correctedLines.length };
    }),
  // 管理員：儲存手動校正後的字幕（覆蓋校正版）
  saveCorrectedTranscript: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      correctedText: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以儲存校正字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      await db.execute(
        sql`UPDATE auditory_playlists SET corrected_transcript_text=${input.correctedText}, corrected_at=NOW() WHERE id=${input.playlistId}`
      );
      return { success: true };
    }),
  // 管理員：將校正版覆蓋原始字幕
  applyCorrectedTranscript: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以套用校正字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.execute(
        sql`SELECT corrected_transcript_text FROM auditory_playlists WHERE id=${input.playlistId}`
      );
      const playlist = (rows[0] as any[])[0];
      if (!playlist?.corrected_transcript_text) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '尚無校正版字幕' });
      }
      await db.execute(
        sql`UPDATE auditory_playlists SET transcript_text=${playlist.corrected_transcript_text}, updated_at=NOW() WHERE id=${input.playlistId}`
      );
      return { success: true };
    }),
  // 取得播放清單的校正版字幕
  getCorrectedTranscript: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== 'admin') {
        throw new TRPCError({ code: 'FORBIDDEN', message: '只有管理者可以查看校正字幕' });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const rows = await db.execute(
        sql`SELECT corrected_transcript_text, corrected_at FROM auditory_playlists WHERE id=${input.playlistId}`
      );
      const playlist = (rows[0] as any[])[0];
      return {
        correctedText: playlist?.corrected_transcript_text || null,
        correctedAt: playlist?.corrected_at || null,
      };
    }),

  // ==================== 播放進度記錄 ====================

  // 儲存播放進度（登入用戶）
  saveWatchProgress: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
      lastPosition: z.number().min(0), // 秒數
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      // UPSERT：有記錄則更新，沒有則新增
      await db.execute(
        sql`INSERT INTO auditory_watch_progress (user_id, playlist_id, last_position, updated_at)
            VALUES (${ctx.user.id}, ${input.playlistId}, ${input.lastPosition}, NOW())
            ON DUPLICATE KEY UPDATE last_position=${input.lastPosition}, updated_at=NOW()`
      );
      return { success: true };
    }),

  // 取得播放進度（登入用戶）
  getWatchProgress: protectedProcedure
    .input(z.object({
      playlistId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { lastPosition: 0 };
      const rows = await db.execute(
        sql`SELECT last_position FROM auditory_watch_progress WHERE user_id=${ctx.user.id} AND playlist_id=${input.playlistId} LIMIT 1`
      );
      const record = (rows[0] as any[])?.[0];
      return { lastPosition: record?.last_position ?? 0 };
    }),
});

// 輔助函數：審核通過後贈送送審學生 1 點積分（並寫入 log）
async function grantPointForCorrection(
  db: any,
  userId: number,
  reason: string = '字幕校正審核通過贈點',
  refType: string = 'subtitle_correction',
  refId?: number
): Promise<void> {
  try {
    // UPSERT user_points
    await db.execute(
      sql`INSERT INTO user_points (user_id, points, created_at, updated_at) VALUES (${userId}, 1, NOW(), NOW())
          ON DUPLICATE KEY UPDATE points = points + 1, updated_at = NOW()`
    );
    // 取得更新後的餘額
    const balRows = await db.execute(
      sql`SELECT points FROM user_points WHERE user_id = ${userId} LIMIT 1`
    );
    const balance = (balRows[0] as any[])?.[0]?.points ?? 1;
    // 寫入明細 log
    if (refId !== undefined) {
      await db.execute(
        sql`INSERT INTO user_points_log (user_id, delta, balance, reason, ref_type, ref_id, created_at)
            VALUES (${userId}, 1, ${balance}, ${reason}, ${refType}, ${refId}, NOW())`
      );
    } else {
      await db.execute(
        sql`INSERT INTO user_points_log (user_id, delta, balance, reason, ref_type, created_at)
            VALUES (${userId}, 1, ${balance}, ${reason}, ${refType}, NOW())`
      );
    }
  } catch (e) {
    console.error('[grantPointForCorrection] 贈點失敗', e);
  }
}
