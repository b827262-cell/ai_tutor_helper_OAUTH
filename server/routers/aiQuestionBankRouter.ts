/**
 * 智能題庫 Router
 * 支援：上傳素材（PDF/Word）、AI 出題（僅選擇題）、題庫管理、學生作答
 */
import { z } from "zod";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import mysql from "mysql2/promise";
import {
  aiQuestionSources,
  aiGeneratedExams,
  aiGeneratedQuestions,
  aiExamAttempts,
  subjectCategories,
  realExamQuestions,
  knowledgeBasePdfs,
  qaCache,
  users,
} from "../../drizzle/schema";
import { eq, and, desc, asc, inArray, sql, like, or, gt, isNull, isNotNull, notInArray, not } from "drizzle-orm";
import { invokeLLM } from "../_core/llm";
import { ENV } from "../_core/env";
import { storagePut } from "../storage";
import { uploadPdfHandler } from "../knowledge-base-upload";
import { saveToCache } from "../qaCacheService";

import { execFile, execFileSync } from "child_process";
import { writeFileSync, readFileSync, unlinkSync, existsSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

/**
 * 將 Word (doc/docx) Buffer 用 LibreOffice headless 轉換為 PDF Buffer
 * 回傳轉換後的 PDF Buffer
 */
async function convertWordToPdf(wordBuffer: Buffer, originalName: string): Promise<Buffer> {
  const tmpDir = tmpdir();
  const baseName = `word2pdf_${Date.now()}`;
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
    if (!existsSync(outputPath)) {
      throw new Error('LibreOffice 轉換後找不到輸出 PDF 檔案');
    }
    return readFileSync(outputPath);
  } finally {
    try { unlinkSync(inputPath); } catch {}
    try { if (existsSync(outputPath)) unlinkSync(outputPath); } catch {}
  }
}

// 出題專用快速 LLM 呼叫（不使用 thinking 模式，限制 max_tokens，速度更快）
async function invokeLLMFast(params: {
  messages: Array<{ role: string; content: string }>;
  response_format?: Record<string, unknown>;
  max_tokens?: number;
}): Promise<any> {
  const apiUrl = ENV.forgeApiUrl
    ? `${ENV.forgeApiUrl.replace(/\/$/, '')}/v1/chat/completions`
    : 'https://api.manus.im/v1/chat/completions';
  const payload: Record<string, unknown> = {
    model: 'gemini-2.0-flash',
    messages: params.messages,
    max_tokens: params.max_tokens ?? 4096,
  };
  if (params.response_format) {
    payload.response_format = params.response_format;
  }
  const maxRetries = 3;
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[invokeLLMFast] 嘗試第 ${attempt} 次，payload 大小: ${JSON.stringify(payload).length} bytes`);
      const startTime = Date.now();
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${ENV.forgeApiKey}`,
        },
        body: JSON.stringify(payload),
      });
      const elapsed = Date.now() - startTime;
      console.log(`[invokeLLMFast] 第 ${attempt} 次回應: ${response.status} (${elapsed}ms)`);
      if (response.ok) {
        return response.json();
      }
      const errorText = await response.text();
      console.error(`[invokeLLMFast] 第 ${attempt} 次失敗: ${response.status} ${response.statusText} – ${errorText.slice(0, 200)}`);
      // 502/503/429 才重試，其他錯誤直接拋出
      if (![502, 503, 429].includes(response.status)) {
        throw new Error(`LLM invoke failed: ${response.status} ${response.statusText} – ${errorText}`);
      }
      lastError = new Error(`LLM invoke failed: ${response.status} ${response.statusText}`);
      if (attempt < maxRetries) {
        const waitMs = attempt * 3000; // 3秒、6秒遞增等待
        console.log(`[invokeLLMFast] 等待 ${waitMs}ms 後重試...`);
        await new Promise(resolve => setTimeout(resolve, waitMs));
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      console.error(`[invokeLLMFast] 第 ${attempt} 次 fetch 異常: ${lastError.message}`);
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, attempt * 3000));
      }
    }
  }
  throw lastError ?? new Error('LLM invoke failed after retries');
}

// ==================== 全域停止解析旗標 ====================
let globalStopParsingFlag = false;
let globalStopParsingAt: number | null = null;

export function isParsingStopRequested(): boolean {
  return globalStopParsingFlag;
}
function requestStopParsing(): void {
  globalStopParsingFlag = true;
  globalStopParsingAt = Date.now();
  console.warn('[StopParsing] 全域停止旗標已設為 true，所有新的 LLM 解析呼叫將被中止');
}
function clearStopParsingFlag(): void {
  globalStopParsingFlag = false;
  globalStopParsingAt = null;
  console.log('[StopParsing] 全域停止旗標已清除');
}

// ==================== 素材管理（管理員） ====================
// In-memory 匯入進度追蹤 Map
const importProgressMap = new Map<string, { current: number; total: number; done: boolean }>();
// 批次解析進度追蹤 Map
const batchParseProgressMap = new Map<string, { current: number; total: number; done: boolean; currentTitle: string }>();

export const aiSourcesRouter = router({
  // 列出所有素材（支援搜尋、篩選、分頁）
  list: adminProcedure
    .input(z.object({
            sourceType: z.enum(['lecture', 'exam']).optional(),
      category: z.string().optional(),
      status: z.enum(['processing', 'ready', 'error']).optional(),
      fileType: z.enum(['pdf', 'word', 'image', 'txt']).optional(),
      search: z.string().optional(),
      extracted: z.boolean().optional(), // true=已提取, false=未提取
      examGroup: z.string().optional(), // 考試類別：高考/普考/特考
      sourceOrigin: z.enum(['manual_upload', 'goldensun_sync', 'url_import']).optional(), // 來源篩選
      noExam: z.boolean().optional(), // true=尚未出題（沒有對應 aiGeneratedExams）
      questionTypeFilter: z.enum(['multiple_choice', 'essay', 'mixed']).optional(), // 題型篩選：選擇題/申論題/混合
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(5000).default(20),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 };
      const page = input?.page ?? 1;
      const pageSize = input?.pageSize ?? 20;
      const offset = (page - 1) * pageSize;
      const conditions: any[] = [];
      if (input?.sourceType) conditions.push(eq(aiQuestionSources.sourceType, input.sourceType));
      if (input?.category) conditions.push(eq(aiQuestionSources.category, input.category));
      if (input?.status) conditions.push(eq(aiQuestionSources.status, input.status));
      if (input?.fileType) conditions.push(eq(aiQuestionSources.fileType, input.fileType));
      if (input?.sourceOrigin) conditions.push(eq(aiQuestionSources.sourceOrigin, input.sourceOrigin));
      if (input?.examGroup) {
        // 模糊比對考試類別：資料庫儲的是完整字串（如「高考三級-土木工程」）
        const examGroupKeywords: Record<string, string[]> = {
          '高考': ['高考'],
          '普考': ['普考'],
          '特考': ['特考', '初等', '地方'],
        };
        const keywords = examGroupKeywords[input.examGroup];
        if (keywords) {
          conditions.push(or(...keywords.map(kw => like(aiQuestionSources.examGroup, `%${kw}%`))));
        } else {
          conditions.push(like(aiQuestionSources.examGroup, `%${input.examGroup}%`));
        }
      }
      if (input?.search && input.search.trim()) {
        const keyword = `%${input.search.trim()}%`;
        conditions.push(or(
          like(aiQuestionSources.title, keyword),
          like(aiQuestionSources.category, keyword),
          like(aiQuestionSources.teacherName, keyword),
          like(aiQuestionSources.year, keyword),
        ));
      }
      // 尚未出題篩選：透過子查詢判斷是否有對應的 aiGeneratedExams
      // 題型篩選：選擇題（只有選擇題）、申論題（只有申論題）、混合（兩者都有）
      if (input?.questionTypeFilter === 'multiple_choice') {
        conditions.push(gt(aiQuestionSources.detectedMcCount, 0));
        conditions.push(eq(aiQuestionSources.detectedEssayCount, 0));
      } else if (input?.questionTypeFilter === 'essay') {
        conditions.push(gt(aiQuestionSources.detectedEssayCount, 0));
        conditions.push(eq(aiQuestionSources.detectedMcCount, 0));
      } else if (input?.questionTypeFilter === 'mixed') {
        conditions.push(gt(aiQuestionSources.detectedMcCount, 0));
        conditions.push(gt(aiQuestionSources.detectedEssayCount, 0));
      }
      if (input?.noExam === true) {
        const allExamsForFilter = await db
          .select({ id: aiGeneratedExams.id, sourceIds: aiGeneratedExams.sourceIds })
          .from(aiGeneratedExams);
        const sourceIdsWithExam = new Set<number>();
        for (const exam of allExamsForFilter) {
          let sids: number[] = [];
          if (Array.isArray(exam.sourceIds)) sids = exam.sourceIds as number[];
          else if (typeof exam.sourceIds === 'string') { try { sids = JSON.parse(exam.sourceIds as any) || []; } catch { sids = []; } }
          for (const sid of sids) sourceIdsWithExam.add(sid);
        }
        if (sourceIdsWithExam.size > 0) {
          conditions.push(notInArray(aiQuestionSources.id, Array.from(sourceIdsWithExam)));
        }
        // 只顯示 ready 狀態的素材（可以出題的）
        conditions.push(eq(aiQuestionSources.status, 'ready'));
      }
      // 已提取/未提取篩選：透過子查詢判斷是否有對應的 realExamQuestions
      if (input?.extracted === true) {
        // 只顯示已提取（有 realExamQuestions 記錄）的素材
        const extractedSourceIds = await db
          .selectDistinct({ sourceId: realExamQuestions.sourceId })
          .from(realExamQuestions);
        const ids = extractedSourceIds.map(r => r.sourceId);
        if (ids.length === 0) {
          return { items: [], total: 0, page, pageSize, totalPages: 0 };
        }
        conditions.push(inArray(aiQuestionSources.id, ids));
      } else if (input?.extracted === false) {
        // 只顯示未提取（沒有 realExamQuestions 記錄）的素材
        const extractedSourceIds = await db
          .selectDistinct({ sourceId: realExamQuestions.sourceId })
          .from(realExamQuestions);
        const ids = extractedSourceIds.map(r => r.sourceId);
        if (ids.length > 0) {
          conditions.push(notInArray(aiQuestionSources.id, ids));
        }
      }
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const [countResult, items] = await Promise.all([
        db.select({ count: sql<number>`count(*)` }).from(aiQuestionSources)
          .where(whereClause),
        db.select().from(aiQuestionSources)
          .where(whereClause)
          .orderBy(desc(aiQuestionSources.createdAt))
          .limit(pageSize)
          .offset(offset),
      ]);
      const total = Number(countResult[0]?.count ?? 0);
      // 統計每個素材已提取的題目數
      const itemIds = items.map(i => i.id);
      let extractedCountMap: Record<number, number> = {};
      let multipleChoiceCountMap: Record<number, number> = {};
      let examCountMap: Record<number, number> = {};
      if (itemIds.length > 0) {
        const countRows = await db
          .select({
            sourceId: realExamQuestions.sourceId,
            count: sql<number>`count(*)`,
          })
          .from(realExamQuestions)
          .where(inArray(realExamQuestions.sourceId, itemIds))
          .groupBy(realExamQuestions.sourceId);
        for (const row of countRows) {
          extractedCountMap[row.sourceId] = Number(row.count);
        }
        // 統計選擇題題數（questionType = 'multiple_choice'）
        const mcCountRows = await db
          .select({
            sourceId: realExamQuestions.sourceId,
            count: sql<number>`count(*)`,
          })
          .from(realExamQuestions)
          .where(and(
            inArray(realExamQuestions.sourceId, itemIds),
            eq(realExamQuestions.questionType, 'multiple_choice')
          ))
          .groupBy(realExamQuestions.sourceId);
        for (const row of mcCountRows) {
          multipleChoiceCountMap[row.sourceId] = Number(row.count);
        }
        // 統計每個素材對應的題庫數量（透過 JSON 搜尋 sourceIds 包含該 id）
        const allExams = await db
          .select({ id: aiGeneratedExams.id, sourceIds: aiGeneratedExams.sourceIds })
          .from(aiGeneratedExams);
        for (const exam of allExams) {
          let sids: number[] = [];
          if (Array.isArray(exam.sourceIds)) {
            sids = exam.sourceIds as number[];
          } else if (typeof exam.sourceIds === 'string') {
            try { sids = JSON.parse(exam.sourceIds as any) || []; } catch { sids = []; }
          }
          for (const sid of sids) {
            if (itemIds.includes(sid)) {
              examCountMap[sid] = (examCountMap[sid] ?? 0) + 1;
            }
          }
        }
      }
      return {
        items: items.map(item => ({
          ...item,
          extractedText: undefined, // 不回傳全文，改用 hasExtractedText
          hasExtractedText: !!(item.extractedText && item.extractedText.length > 0),
          extractedTextLength: item.extractedText ? item.extractedText.length : 0,
          extractedQuestionsCount: extractedCountMap[item.id] ?? 0,
          multipleChoiceCount: multipleChoiceCountMap[item.id] ?? 0, // 選擇題題數
          examCount: examCountMap[item.id] ?? 0, // 對應題庫數量
          detectedMcCount: item.detectedMcCount ?? 0, // AI 偵測選擇題數
          detectedEssayCount: item.detectedEssayCount ?? 0, // AI 偵測申論題數
          detectedSubject: item.detectedSubject || null, // AI 偵測的科目
        })),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      };
    }),

  // 取得符合篩選條件的所有素材 ID（不分頁，用於全選）
  getAllIds: adminProcedure
    .input(z.object({
      sourceType: z.enum(['lecture', 'exam']).optional(),
      category: z.string().optional(),
      status: z.enum(['processing', 'ready', 'error']).optional(),
      fileType: z.enum(['pdf', 'word', 'image', 'txt']).optional(),
      search: z.string().optional(),
      extracted: z.boolean().optional(),
      examGroup: z.string().optional(),
      sourceOrigin: z.enum(['manual_upload', 'goldensun_sync', 'url_import']).optional(),
      noExam: z.boolean().optional(),
      questionTypeFilter: z.enum(['multiple_choice', 'essay', 'mixed']).optional(),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { ids: [], total: 0 };
      const conditions: any[] = [];
      if (input?.sourceType) conditions.push(eq(aiQuestionSources.sourceType, input.sourceType));
      if (input?.category) conditions.push(eq(aiQuestionSources.category, input.category));
      if (input?.status) conditions.push(eq(aiQuestionSources.status, input.status));
      if (input?.fileType) conditions.push(eq(aiQuestionSources.fileType, input.fileType));
      if (input?.sourceOrigin) conditions.push(eq(aiQuestionSources.sourceOrigin, input.sourceOrigin));
      if (input?.questionTypeFilter === 'multiple_choice') {
        conditions.push(gt(aiQuestionSources.detectedMcCount, 0));
        conditions.push(eq(aiQuestionSources.detectedEssayCount, 0));
      } else if (input?.questionTypeFilter === 'essay') {
        conditions.push(gt(aiQuestionSources.detectedEssayCount, 0));
        conditions.push(eq(aiQuestionSources.detectedMcCount, 0));
      } else if (input?.questionTypeFilter === 'mixed') {
        conditions.push(gt(aiQuestionSources.detectedMcCount, 0));
        conditions.push(gt(aiQuestionSources.detectedEssayCount, 0));
      }
      if (input?.examGroup) {
        const examGroupKeywords: Record<string, string[]> = {
          '高考': ['高考'],
          '普考': ['普考'],
          '特考': ['特考', '初等', '地方'],
        };
        const keywords = examGroupKeywords[input.examGroup];
        if (keywords) {
          conditions.push(or(...keywords.map(kw => like(aiQuestionSources.examGroup, `%${kw}%`))));
        } else {
          conditions.push(like(aiQuestionSources.examGroup, `%${input.examGroup}%`));
        }
      }
      if (input?.search && input.search.trim()) {
        const keyword = `%${input.search.trim()}%`;
        conditions.push(or(
          like(aiQuestionSources.title, keyword),
          like(aiQuestionSources.category, keyword),
          like(aiQuestionSources.teacherName, keyword),
          like(aiQuestionSources.year, keyword),
        ));
      }
      if (input?.extracted === true) {
        const extractedSourceIds = await db
          .selectDistinct({ sourceId: realExamQuestions.sourceId })
          .from(realExamQuestions);
        const ids = extractedSourceIds.map(r => r.sourceId);
        if (ids.length === 0) return { ids: [], total: 0 };
        conditions.push(inArray(aiQuestionSources.id, ids));
      } else if (input?.extracted === false) {
        const extractedSourceIds = await db
          .selectDistinct({ sourceId: realExamQuestions.sourceId })
          .from(realExamQuestions);
        const ids = extractedSourceIds.map(r => r.sourceId);
        if (ids.length > 0) {
          conditions.push(notInArray(aiQuestionSources.id, ids));
        }
      }
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
      const rows = await db
        .select({ id: aiQuestionSources.id })
        .from(aiQuestionSources)
        .where(whereClause);
      return { ids: rows.map(r => r.id), total: rows.length };
    }),

  // 取得單一素材
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'NOT_FOUND' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.id)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      return source;
    }),

  // 新增 URL 素材（PDF URL）
  createFromUrl: adminProcedure
    .input(z.object({
      title: z.string().min(1).max(255),
      sourceType: z.enum(['lecture', 'exam']),
      category: z.string().optional(),
      customCategory: z.string().optional(),
      year: z.string().max(20).optional(),
      fileUrl: z.string().url(),
      fileType: z.enum(['pdf', 'word']),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const result = await db.insert(aiQuestionSources).values({
        title: input.title,
        sourceType: input.sourceType,
        category: input.category || null,
        customCategory: input.customCategory || null,
        year: input.year || null,
        fileUrl: input.fileUrl,
        fileKey: null,
        fileName: input.title,
        fileType: input.fileType,
        extractedText: null,
        chapters: null,
        status: 'processing',
        uploadedBy: ctx.user.id,
      });
      const sourceId = (result[0] as any).insertId;
      // 背景處理：解析 PDF 文字
      processSourceAsync(sourceId, input.fileUrl, input.fileType).catch(console.error);
      return { id: sourceId, success: true };
    }),

  // 更新素材資訊
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(255).optional(),
      sourceType: z.enum(['lecture', 'exam']).optional(),
      category: z.string().optional(),
      customCategory: z.string().optional(),
      year: z.string().max(20).optional().nullable(),
      examGroup: z.string().max(100).optional().nullable(),
      teacherName: z.string().max(100).optional().nullable(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const updateData: any = {};
      if (input.title !== undefined) updateData.title = input.title;
      if (input.sourceType !== undefined) updateData.sourceType = input.sourceType;
      if (input.category !== undefined) updateData.category = input.category;
      if (input.customCategory !== undefined) updateData.customCategory = input.customCategory;
      if (input.year !== undefined) updateData.year = input.year;
      if (input.examGroup !== undefined) updateData.examGroup = input.examGroup;
      if (input.teacherName !== undefined) updateData.teacherName = input.teacherName;
      await db.update(aiQuestionSources).set(updateData).where(eq(aiQuestionSources.id, input.id));
      return { success: true };
    }),

  // 手動設定題型（覆蓋 AI 偵測結果）
  setQuestionType: adminProcedure
    .input(z.object({
      id: z.number(),
      questionType: z.enum(['multiple_choice', 'essay', 'mixed']),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      let mcCount = 0;
      let essayCount = 0;
      if (input.questionType === 'multiple_choice') { mcCount = 1; essayCount = 0; }
      else if (input.questionType === 'essay') { mcCount = 0; essayCount = 1; }
      else if (input.questionType === 'mixed') { mcCount = 1; essayCount = 1; }
      await db.update(aiQuestionSources)
        .set({ detectedMcCount: mcCount, detectedEssayCount: essayCount })
        .where(eq(aiQuestionSources.id, input.id));
      return { success: true };
    }),

  // 刪除素材
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(aiQuestionSources).where(eq(aiQuestionSources.id, input.id));
      return { success: true };
    }),

  // 批次刪除素材
  batchDelete: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(aiQuestionSources).where(inArray(aiQuestionSources.id, input.ids));
      return { success: true, deleted: input.ids.length };
    }),

  // 爬取高上公職考古題頁面
  scrapeGoldensun: adminProcedure
    .input(z.object({
      url: z.string().url(),
    }))
    .mutation(async ({ input }) => {
      // 支援的 URL 格式：
      // https://goldensun.get.com.tw/exam/List.aspx?iPageNo=1
      // https://goldensun.get.com.tw/exam/List.aspx?iPageNo=1&iYear=114&iExamType=...
      const url = input.url;
      if (!url.includes('goldensun.get.com.tw')) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '目前僅支援高上公職考古題頁面（goldensun.get.com.tw）' });
      }
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'zh-TW,zh;q=0.9',
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        // 解析表格資料
        const items: Array<{
          no: number;
          group: string;
          subject: string;
          year: string;
          downloadUrl: string;
          title: string;
        }> = [];
        // 用正則解析 <tr> 行
        const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
        let trMatch;
        let rowIndex = 0;
        while ((trMatch = trRegex.exec(html)) !== null) {
          const rowHtml = trMatch[1];
          const tdMatches = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
          if (tdMatches.length < 5) continue;
          const no = tdMatches[0][1].replace(/<[^>]+>/g, '').trim();
          if (!/^\d+$/.test(no)) continue; // 跳過表頭
          const group = tdMatches[1][1].replace(/<[^>]+>/g, '').trim();
          const subject = tdMatches[2][1].replace(/<[^>]+>/g, '').trim();
          const year = tdMatches[3][1].replace(/<[^>]+>/g, '').trim();
          // 取得下載連結
          const linkMatch = tdMatches[4][1].match(/href=["']([^"']+)["']/i);
          if (!linkMatch) continue;
          let downloadUrl = linkMatch[1];
          if (downloadUrl.startsWith('./')) {
            downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl.slice(2);
          } else if (downloadUrl.startsWith('/')) {
            downloadUrl = 'https://goldensun.get.com.tw' + downloadUrl;
          } else if (!downloadUrl.startsWith('http')) {
            downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl;
          }
          // 取得連結文字作為標題
          const linkText = tdMatches[4][1].replace(/<[^>]+>/g, '').trim();
          items.push({
            no: parseInt(no),
            group,
            subject,
            year,
            downloadUrl,
            title: `${year}_${group}_${linkText || subject}`,
          });
          rowIndex++;
        }
        // 取得總頁數（格式：第 1 頁,共 690 頁, 10349筆資料）
        const totalPagesMatch = html.match(/第\s*\d+\s*頁,共\s*(\d+)\s*頁/);
        const totalItemsMatch = html.match(/([\d,]+)筆資料/);
        return {
          items,
          totalPages: totalPagesMatch ? parseInt(totalPagesMatch[1]) : 1,
          totalItems: totalItemsMatch ? parseInt(totalItemsMatch[1].replace(/,/g, '')) : items.length,
          currentPage: (() => {
            const m = url.match(/iPageNo=(\d+)/);
            return m ? parseInt(m[1]) : 1;
          })(),
        };
      } catch (err: any) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `爬取失敗：${err.message}` });
      }
    }),

  // 批次從外部 URL 匯入素材
  batchImportFromUrl: adminProcedure
    .input(z.object({
      items: z.array(z.object({
        title: z.string().min(1).max(255),
        sourceType: z.enum(['lecture', 'exam']).default('exam'),
        category: z.string().optional(),
        year: z.string().max(20).optional(),
        examGroup: z.string().max(200).optional(),
        downloadUrl: z.string().url(), // 可能是 Download.ashx 或直接 PDF URL
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 先取得所有已存在的 fileUrl，用於重複偵測
      const existingUrls = new Set<string>();
      const existingRows = await db.select({ fileUrl: aiQuestionSources.fileUrl })
        .from(aiQuestionSources).where(sql`file_url IS NOT NULL`);
      for (const row of existingRows) {
        if (row.fileUrl) existingUrls.add(row.fileUrl);
      }
      const results: Array<{ title: string; success: boolean; id?: number; error?: string; skipped?: boolean }> = [];
      let skippedCount = 0;
      // 帶重試的下載函數（支援 429 指數退避）
      const fetchWithRetry = async (url: string, maxRetries = 4): Promise<Response> => {
        const userAgents = [
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0',
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        ];
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
          const ua = userAgents[(attempt - 1) % userAgents.length];
          const res = await fetch(url, {
            redirect: 'follow',
            headers: {
              'User-Agent': ua,
              'Referer': 'https://goldensun.get.com.tw/exam/List.aspx',
              'Accept': 'application/pdf,*/*',
              'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
              'Connection': 'keep-alive',
            },
          });
          if (res.ok) return res;
          if (res.status === 429) {
            // 指數退避：2s, 5s, 12s, 30s
            const waitMs = Math.pow(2.5, attempt) * 1000;
            console.warn(`[fetchWithRetry] 429 限速，第 ${attempt} 次重試，等待 ${Math.round(waitMs / 1000)}秒... URL: ${url}`);
            if (attempt < maxRetries) {
              await new Promise(resolve => setTimeout(resolve, waitMs));
              continue;
            }
          }
          throw new Error(`下載失敗: HTTP ${res.status}`);
        }
        throw new Error('下載失敗: 超過最大重試次數');
      };

      for (let itemIdx = 0; itemIdx < input.items.length; itemIdx++) {
        const item = input.items[itemIdx];
        // 請求間隔延遲：第一個不延遲，後續每個間隔2秒，避免觸發限速
        if (itemIdx > 0) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        try {
          // 下載 PDF（帶重試機制，支援 429 指數退避）
          const downloadRes = await fetchWithRetry(item.downloadUrl);
          if (!downloadRes.ok) throw new Error(`下載失敗: HTTP ${downloadRes.status}`);
          const finalUrl = downloadRes.url || item.downloadUrl;
          // 重複偵測：檢查最終 URL 是否已存在
          if (existingUrls.has(finalUrl) || existingUrls.has(item.downloadUrl)) {
            results.push({ title: item.title, success: false, skipped: true, error: '已存在相同 PDF' });
            skippedCount++;
            continue;
          }
          existingUrls.add(finalUrl);
          // 上傳到 S3
          const pdfBuffer = Buffer.from(await downloadRes.arrayBuffer());
          const safeTitle = item.title.replace(/[^a-zA-Z0-9一-鿿぀-ヿ_-]/g, '_').slice(0, 80);
          const s3Key = `ai-question-sources/${Date.now()}_${safeTitle}.pdf`;
          const { url: s3Url } = await storagePut(s3Key, pdfBuffer, 'application/pdf');
          // 插入資料庫（儲存 S3 URL）
          const result = await db.insert(aiQuestionSources).values({
            title: item.title,
            sourceType: item.sourceType,
            category: item.category || null,
            customCategory: null,
            year: item.year || null,
            examGroup: item.examGroup || null,
            fileUrl: s3Url,
            fileKey: s3Key,
            fileName: item.title + '.pdf',
            fileType: 'pdf',
            extractedText: null,
            chapters: null,
            status: 'processing',
            uploadedBy: ctx.user.id,
          });
          const sourceId = (result[0] as any).insertId;
          // 背景解析（使用 S3 URL）
          processSourceAsync(sourceId, s3Url, 'pdf').catch(console.error);
          results.push({ title: item.title, success: true, id: sourceId });
        } catch (err: any) {
          results.push({ title: item.title, success: false, error: err.message });
        }
      }
      return { results, successCount: results.filter(r => r.success).length, skippedCount };
    }),

  // 取得高上公職篩選選項（年度、考試類組）
  getGoldensunFilters: adminProcedure
    .mutation(async () => {
      try {
        const res = await fetch('https://goldensun.get.com.tw/exam/List.aspx?iPageNo=1', {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'zh-TW,zh;q=0.9',
          },
        });
        const html = await res.text();
        // 解析年度下拉選單
        const yearOptions: Array<{ value: string; label: string }> = [];
        const yearSelectMatch = html.match(/<select[^>]*name=["']iYear["'][^>]*>([\/\s\S]*?)<\/select>/i);
        if (yearSelectMatch) {
          const optionRegex = /<option[^>]*value=["']([^"']*)["'][^>]*>([^<]+)<\/option>/gi;
          let m;
          while ((m = optionRegex.exec(yearSelectMatch[1])) !== null) {
            if (m[1]) yearOptions.push({ value: m[1], label: m[2].trim() });
          }
        }
        // 解析考試類組下拉選單
        const examTypeOptions: Array<{ value: string; label: string }> = [];
        const examTypeSelectMatch = html.match(/<select[^>]*name=["']iExamType["'][^>]*>([\/\s\S]*?)<\/select>/i);
        if (examTypeSelectMatch) {
          const optionRegex = /<option[^>]*value=["']([^"']*)["'][^>]*>([^<]+)<\/option>/gi;
          let m;
          while ((m = optionRegex.exec(examTypeSelectMatch[1])) !== null) {
            if (m[1]) examTypeOptions.push({ value: m[1], label: m[2].trim() });
          }
        }
        // 解析科目下拉選單
        const subjectOptions: Array<{ value: string; label: string }> = [];
        const subjectSelectMatch = html.match(/<select[^>]*name=["']iSubject["'][^>]*>([\/\s\S]*?)<\/select>/i);
        if (subjectSelectMatch) {
          const optionRegex = /<option[^>]*value=["']([^"']*)["'][^>]*>([^<]+)<\/option>/gi;
          let m;
          while ((m = optionRegex.exec(subjectSelectMatch[1])) !== null) {
            if (m[1]) subjectOptions.push({ value: m[1], label: m[2].trim() });
          }
        }
        return { yearOptions, examTypeOptions, subjectOptions };
      } catch (err: any) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `取得篩選選項失敗：${err.message}` });
      }
    }),

  // 多頁批次爬取（爬取第 startPage ~ endPage 頁，回傳所有項目）
  scrapeGoldensunPages: adminProcedure
    .input(z.object({
      baseUrl: z.string().url(), // 基礎 URL（含篩選參數，不含 iPageNo）
      startPage: z.number().int().min(1).default(1),
      endPage: z.number().int().min(1).max(999).default(1), // 支援最多 999 頁
    }))
    .mutation(async ({ input }) => {
      const { baseUrl, startPage, endPage } = input;
      // 移除 iPageNo 參數，重新組合
      const urlObj = new URL(baseUrl);
      urlObj.searchParams.delete('iPageNo');
      const baseWithoutPage = urlObj.toString();
      const allItems: Array<{
        no: number; group: string; subject: string; year: string;
        downloadUrl: string; title: string;
      }> = [];
      let totalPages = 1;
      let totalItems = 0;
      for (let page = startPage; page <= endPage; page++) {
        const pageUrl = `${baseWithoutPage}${baseWithoutPage.includes('?') ? '&' : '?'}iPageNo=${page}`;
        const res = await fetch(pageUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml',
            'Accept-Language': 'zh-TW,zh;q=0.9',
          },
        });
        if (!res.ok) break;
        const html = await res.text();
        // 解析表格
        const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
        let trMatch;
        while ((trMatch = trRegex.exec(html)) !== null) {
          const rowHtml = trMatch[1];
          const tdMatches = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
          if (tdMatches.length < 5) continue;
          const no = tdMatches[0][1].replace(/<[^>]+>/g, '').trim();
          if (!/^\d+$/.test(no)) continue;
          const group = tdMatches[1][1].replace(/<[^>]+>/g, '').trim();
          const subject = tdMatches[2][1].replace(/<[^>]+>/g, '').trim();
          const year = tdMatches[3][1].replace(/<[^>]+>/g, '').trim();
          const linkMatch = tdMatches[4][1].match(/href=["']([^"']+)["']/i);
          if (!linkMatch) continue;
          let downloadUrl = linkMatch[1];
          if (downloadUrl.startsWith('./')) {
            downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl.slice(2);
          } else if (downloadUrl.startsWith('/')) {
            downloadUrl = 'https://goldensun.get.com.tw' + downloadUrl;
          } else if (!downloadUrl.startsWith('http')) {
            downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl;
          }
          const linkText = tdMatches[4][1].replace(/<[^>]+>/g, '').trim();
          allItems.push({
            no: parseInt(no) + (page - 1) * 15,
            group, subject, year, downloadUrl,
            title: `${year}_${group}_${linkText || subject}`,
          });
        }
        // 取得總頁數
        const totalPagesMatch = html.match(/第\s*\d+\s*頁,共\s*(\d+)\s*頁/);
        const totalItemsMatch = html.match(/([\d,]+)筆資料/);
        if (totalPagesMatch) totalPages = parseInt(totalPagesMatch[1]);
        if (totalItemsMatch) totalItems = parseInt(totalItemsMatch[1].replace(/,/g, ''));
        // 避免過快請求
        if (page < endPage) await new Promise(r => setTimeout(r, 300));
      }
      return { items: allItems, totalPages, totalItems, startPage, endPage };
    }),

  // 重新解析素材文字
  reprocess: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.id)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND' });
      if (!source.fileUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '素材沒有檔案 URL' });
      await db.update(aiQuestionSources).set({ status: 'processing', errorMessage: null })
        .where(eq(aiQuestionSources.id, input.id));
      processSourceAsync(input.id, source.fileUrl, source.fileType).catch(console.error);
      return { success: true };
    }),

  // 批次重新解析（未解析的素材）
  batchReprocess: adminProcedure
    .input(z.object({ ids: z.array(z.number()).optional() })) // 空 = 全部未解析
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      let sources;
      if (input.ids && input.ids.length > 0) {
        sources = await db.select().from(aiQuestionSources)
          .where(and(inArray(aiQuestionSources.id, input.ids), isNotNull(aiQuestionSources.fileUrl)));
      } else {
        // 未解析 = ready 且 extractedText 為空
        sources = await db.select().from(aiQuestionSources)
          .where(and(
            eq(aiQuestionSources.status, 'ready'),
            or(isNull(aiQuestionSources.extractedText), eq(aiQuestionSources.extractedText, '')),
            isNotNull(aiQuestionSources.fileUrl)
          ));
      }
      let started = 0;
      for (const source of sources) {
        await db.update(aiQuestionSources).set({ status: 'processing', errorMessage: null })
          .where(eq(aiQuestionSources.id, source.id));
        processSourceAsync(source.id, source.fileUrl!, source.fileType).catch(console.error);
        started++;
      }
      return { success: true, started };
    }),

  // 批次一鍵出題（多選素材）
  batchQuickGenerate: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()),
      questionCount: z.number().min(1).max(100).default(20),
      essayCount: z.number().min(0).max(20).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
      pointCost: z.number().min(0).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const sources = await db.select().from(aiQuestionSources)
        .where(and(inArray(aiQuestionSources.id, input.sourceIds), eq(aiQuestionSources.status, 'ready')));
      if (sources.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '沒有就緒的素材可以出題' });
      const created: number[] = [];
      const hasMultipleChoice = input.questionTypes.includes('multiple_choice');
      const hasEssay = input.questionTypes.includes('essay');
      for (const source of sources) {
        const targetCount = (hasMultipleChoice ? input.questionCount : 0) + (hasEssay ? input.essayCount : 0);
        const result = await db.insert(aiGeneratedExams).values({
          title: source.title,
          description: `一鍵從「${source.title}」生成`,
          category: source.category || null,
          customCategory: null,
          sourceIds: [source.id],
          sourceTypes: [source.sourceType],
          selectedChapters: null,
          questionTypes: input.questionTypes,
          totalQuestions: targetCount, // 設為目標題數，讓前端可顯示進度分母
          difficulty: input.difficulty,
          pointCost: input.pointCost,
          essayPointCost: 0,
          examGroup: source.examGroup || 'all',
          essayIsPublic: 0,
          status: 'generating',
          isPublic: 0,
          generationPrompt: null,
          createdBy: ctx.user.id,
        });
        const examId = (result[0] as any).insertId;
        generateQuestionsAsync(
          examId,
          [source.id],
          hasMultipleChoice ? input.questionCount : 0,
          input.difficulty,
          hasEssay ? input.essayCount : 0
        ).catch(console.error);
        created.push(examId);
      }
      return { success: true, created: created.length, total: input.sourceIds.length };
    }),

  // 一鍵從素材建立題庫並出題
  quickGenerate: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      questionCount: z.number().min(1).max(100).default(20),
      essayCount: z.number().min(0).max(20).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
      pointCost: z.number().min(0).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 取得素材資訊
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      if (source.status !== 'ready') throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未就緒，請先等待解析完成' });
      // 自動使用素材標題作為題庫名稱
      const examTitle = source.title;
      // 建立題庫記錄
      const hasMultipleChoice = input.questionTypes.includes('multiple_choice');
      const hasEssay = input.questionTypes.includes('essay');
      const targetCount = (hasMultipleChoice ? input.questionCount : 0) + (hasEssay ? input.essayCount : 0);
      const result = await db.insert(aiGeneratedExams).values({
        title: examTitle,
        description: `一鍵從「${source.title}」生成`,
        category: source.category || null,
        customCategory: null,
        sourceIds: [input.sourceId],
        sourceTypes: [source.sourceType],
        selectedChapters: null,
        questionTypes: input.questionTypes,
        totalQuestions: targetCount, // 設為目標題數，讓前端可顯示進度分母
        difficulty: input.difficulty,
        pointCost: input.pointCost,
        essayPointCost: 0,
        examGroup: source.examGroup || 'all',
        essayIsPublic: 0,
        status: 'generating',
        isPublic: 0,
        generationPrompt: null,
        createdBy: ctx.user.id,
      });
      const examId = (result[0] as any).insertId;
      // 背景執行 AI 出題
      generateQuestionsAsync(
        examId,
        [input.sourceId],
        hasMultipleChoice ? input.questionCount : 0,
        input.difficulty,
        hasEssay ? input.essayCount : 0
      ).catch(console.error);
      return { id: examId, success: true, title: examTitle };
    }),

  // 測試出題（不儲存到資料庫，僅回傳預覽題目）
  testGenerate: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      questionCount: z.number().min(1).max(20).default(5),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      if (source.status !== 'ready') throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未就緒' });

      // 直接呼叫 AI 出題，不儲存到資料庫
      const result = await testGenerateQuestions(
        source,
        input.questionCount,
        input.difficulty,
        input.questionTypes
      );
      const subjectConstraint = detectSubjectConstraint(source.title);
      return {
        success: true,
        sourceTitle: source.title,
        sourceType: source.sourceType,
        questions: result.questions,
        prompt: result.prompt,
        systemContent: result.systemContent,
        subjectConstraint,
        detectedType: source.extractedText
          ? (source.extractedText.includes('根據上文') || source.extractedText.includes('依上文') ? 'reading_comprehension' : 'knowledge')
          : 'unknown',
      };
    }),

  // ==================== 一鍵同步高上考古題 ====================
  startSync: adminProcedure
    .input(z.object({
      examGroup: z.string().optional(), // iDG 參數，如 '3'=高普考
      filterYear: z.string().optional(), // 民國年，如 '114'
      filterType: z.string().optional(), // sFilterType
    }))
    .mutation(async ({ input }) => {
      if (!process.env.DATABASE_URL) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'DB not available' });
      const conn = await mysql.createConnection(process.env.DATABASE_URL);
      try {
        const now = Date.now();
        const [result] = await conn.execute(
          'INSERT INTO goldensun_sync_jobs (exam_group, filter_year, filter_type, status, current_page, total_pages, total_found, new_imported, skipped, created_at, updated_at) VALUES (?, ?, ?, \'pending\', 0, 0, 0, 0, 0, ?, ?)',
          [input.examGroup || null, input.filterYear || null, input.filterType || null, now, now]
        ) as any;
        const jobId = result.insertId;
        runSyncJobAsync(jobId, input.examGroup, input.filterYear, input.filterType).catch(console.error);
        return { jobId, status: 'pending' };
      } finally {
        await conn.end();
      }
    }),

  getSyncStatus: adminProcedure
    .input(z.object({ jobId: z.number() }))
    .query(async ({ input }) => {
      if (!process.env.DATABASE_URL) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const conn = await mysql.createConnection(process.env.DATABASE_URL);
      try {
        const [rows] = await conn.execute('SELECT * FROM goldensun_sync_jobs WHERE id=? LIMIT 1', [input.jobId]) as any;
        if (!rows || rows.length === 0) throw new TRPCError({ code: 'NOT_FOUND' });
        return rows[0];
      } finally { await conn.end(); }
    }),

  getLatestSync: adminProcedure
    .query(async () => {
      if (!process.env.DATABASE_URL) return null;
      const conn = await mysql.createConnection(process.env.DATABASE_URL);
      try {
        const [rows] = await conn.execute('SELECT * FROM goldensun_sync_jobs ORDER BY created_at DESC LIMIT 1') as any;
        if (!rows || rows.length === 0) return null;
        return rows[0] as {
          id: number; status: string; total_pages: number | null;
          current_page: number; total_found: number; new_imported: number;
          skipped: number; error_message: string | null;
          started_at: number | null; completed_at: number | null;
          exam_group: string | null; filter_year: string | null;
        };
      } finally { await conn.end(); }
    }),

  cancelSync: adminProcedure
    .input(z.object({ jobId: z.number() }))
    .mutation(async ({ input }) => {
      if (!process.env.DATABASE_URL) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const conn = await mysql.createConnection(process.env.DATABASE_URL);
      try {
        await conn.execute("UPDATE goldensun_sync_jobs SET status='cancelled' WHERE id=? AND status IN ('pending', 'running')", [input.jobId]);
        return { success: true };
      } finally { await conn.end(); }
    }),

  // 取得可推送拆解的智能題庫同步素材（source_origin=goldensun_sync, status=ready, 且尚未提取題目）
  getSyncedReadySources: adminProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return { ids: [], total: 0 };
      // 取得已提取的 source IDs
      const extractedRows = await db
        .selectDistinct({ sourceId: realExamQuestions.sourceId })
        .from(realExamQuestions);
      const extractedIds = extractedRows.map(r => r.sourceId);
      // 取得 goldensun_sync 來源、ready 狀態、尚未提取的素材
      const conditions: any[] = [
        eq(aiQuestionSources.sourceOrigin, 'goldensun_sync'),
        eq(aiQuestionSources.status, 'ready'),
      ];
      if (extractedIds.length > 0) {
        conditions.push(notInArray(aiQuestionSources.id, extractedIds));
      }
      const sources = await db
        .select({ id: aiQuestionSources.id })
        .from(aiQuestionSources)
        .where(and(...conditions))
        .orderBy(desc(aiQuestionSources.createdAt))
        .limit(200); // 最多取 200 筆
      return { ids: sources.map(s => s.id), total: sources.length };
    }),
  // 批次解析未處理素材（status=processing 的同步素材）——循序執行
  batchProcessPending: adminProcedure
    .input(z.object({
      jobId: z.string().optional(),
      limit: z.number().min(1).max(500).optional().default(100),
    }).optional())
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 自動清除停止旗標（如果之前有停止，這次按下批次解析就是要重新開始）
      if (globalStopParsingFlag) {
        clearStopParsingFlag();
        console.log('[batchProcessPending] 自動清除停止旗標，重新開始解析');
      }
      const batchLimit = input?.limit ?? 100;
      // 同時查詢 processing 和 error 狀態的素材（包含「已手動停止解析」的）
      const sources = await db.select()
        .from(aiQuestionSources)
        .where(and(
          inArray(aiQuestionSources.status, ['processing', 'error']),
          isNotNull(aiQuestionSources.fileUrl)
        ))
        .orderBy(aiQuestionSources.createdAt)
        .limit(batchLimit);
      // 先將所有 error 素材改回 processing，讓前端狀態顯示正確
      const errorIds = sources.filter(s => s.status === 'error').map(s => s.id);
      if (errorIds.length > 0) {
        await db.update(aiQuestionSources)
          .set({ status: 'processing', errorMessage: null })
          .where(inArray(aiQuestionSources.id, errorIds));
      }
      const total = sources.length;
      if (total === 0) return { success: true, started: 0, jobId: '' };
      const jobId = input?.jobId || `batch-parse-${Date.now()}`;
      batchParseProgressMap.set(jobId, { current: 0, total, done: false, currentTitle: '' });
      // 背景循序執行（不附加 await，立即回傳 jobId 給前端）
      ;(async () => {
        const TIMEOUT_MS = 3 * 60 * 1000; // 每筆逾時 3 分鐘
        for (let i = 0; i < sources.length; i++) {
          const source = sources[i];
          // 檢查停止旗標
          if (globalStopParsingFlag) {
            console.log(`[batchProcessPending] 停止旗標中斷，已處理 ${i}/${total}`);
            break;
          }
          batchParseProgressMap.set(jobId, { current: i, total, done: false, currentTitle: source.title });
          try {
            // 逾時保護：超過 3 分鐘自動跳過並標記 error
            const timeoutPromise = new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error(`解析逾時（超過 3 分鐘），已自動跳過`)), TIMEOUT_MS)
            );
            await Promise.race([processSourceAsync(source.id, source.fileUrl!, source.fileType), timeoutPromise]);
          } catch (err: any) {
            console.error(`[batchProcessPending] 素材 ${source.id} 解析失敗或逾時:`, err.message);
            // 確保逾時的素材被標記為 error
            try {
              const dbInner = await getDb();
              if (dbInner) {
                await dbInner.update(aiQuestionSources)
                  .set({ status: 'error', errorMessage: err.message || '解析失敗' })
                  .where(and(eq(aiQuestionSources.id, source.id), eq(aiQuestionSources.status, 'processing')));
              }
            } catch {}
          }
          // 每筆間隔 500ms 避免連續請求
          if (i < sources.length - 1) await new Promise(r => setTimeout(r, 500));
        }
        batchParseProgressMap.set(jobId, { current: total, total, done: true, currentTitle: '' });
        setTimeout(() => batchParseProgressMap.delete(jobId), 5 * 60 * 1000);
      })().catch(console.error);
      return { success: true, started: total, jobId };
    }),

  // 查詢批次解析進度
  getBatchParseProgress: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(({ input }) => {
      const progress = batchParseProgressMap.get(input.jobId);
      if (!progress) return { current: 0, total: 0, done: true, currentTitle: '', found: false };
      return { ...progress, found: true };
    }),
  // 查詢哪些 aiSource 已匯入到 knowledge_base_pdfs（透過 sourceMetadata 中的 aiSourceId）
  getImportedSourceIds: adminProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return { importedIds: [] as number[] };
      // 查詢所有 sourceMetadata 含有 aiSourceId 的 knowledge_base_pdfs
      const rows = await db
        .select({ sourceMetadata: knowledgeBasePdfs.sourceMetadata })
        .from(knowledgeBasePdfs)
        .where(sql`sourceMetadata LIKE '%aiSourceId%'`);
      const importedIds: number[] = [];
      for (const row of rows) {
        try {
          if (row.sourceMetadata) {
            const meta = JSON.parse(row.sourceMetadata);
            if (meta.aiSourceId) importedIds.push(meta.aiSourceId);
          }
        } catch {}
      }
      return { importedIds };
    }),
  // 從智能題庫匯入 PDF 到考題管理（knowledge_base_pdfs）
  // 查詢匯入進度
  getImportProgress: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(({ input }) => {
      const progress = importProgressMap.get(input.jobId);
      if (!progress) return { current: 0, total: 0, done: false, found: false };
      return { ...progress, found: true };
    }),

  importToExamQuestions: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()).min(1).max(500),
      jobId: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const sources = await db.select().from(aiQuestionSources)
        .where(and(
          inArray(aiQuestionSources.id, input.sourceIds),
          isNotNull(aiQuestionSources.fileUrl)
        ));
      if (sources.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '找不到可匯入的素材（需有 PDF 連結）' });
      const results: { id: number; title: string; success: boolean; error?: string; pdfId?: number }[] = [];
      // 初始化進度記錄
      const jobId = input.jobId || `import-${Date.now()}`;
      importProgressMap.set(jobId, { current: 0, total: sources.length, done: false });
      for (const source of sources) {
        try {
          // 直接使用已有的 fileUrl，不重新下載（避免需要登入的外部 URL 下載失敗）
          const fileName = source.fileName || `${source.title}.pdf`;
          const category = source.category || '考古題';
          const result = await uploadPdfHandler({
            title: source.title,
            pdfType: 'exam',
            hasQuestions: false,
            source: 'exam_gov_crawler',
            sourceCategory: source.examGroup || undefined,
            category,
            subject: source.category || undefined,
            fileName,
            fileUrl: source.fileUrl!,
            fileKey: source.fileKey || '',
            fileSize: 0,
            fileBuffer: '',
            keepOriginalPdf: false,
          }, ctx.user.id);
          // 匯入成功後，將 aiSourceId 存入 sourceMetadata
          if (result.id) {
            try {
              await db.update(knowledgeBasePdfs)
                .set({ sourceMetadata: JSON.stringify({ aiSourceId: source.id, importedAt: new Date().toISOString() }) })
                .where(eq(knowledgeBasePdfs.id, result.id));
            } catch {}
          }
          results.push({ id: source.id, title: source.title, success: true, pdfId: result.id });
        } catch (err: any) {
          results.push({ id: source.id, title: source.title, success: false, error: err.message });
        }
        // 更新進度
        importProgressMap.set(jobId, { current: results.length, total: sources.length, done: false });
      }
      // 標記完成
      importProgressMap.set(jobId, { current: sources.length, total: sources.length, done: true });
      // 5 分鐘後清除進度記錄
      setTimeout(() => importProgressMap.delete(jobId), 5 * 60 * 1000);
      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;
      return { success: true, results, successCount, failCount, jobId };
    }),
  // ==================== 匯入申論題到申論題管理 ====================
  importEssayToManagement: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });

      const sources = await db.select().from(aiQuestionSources)
        .where(and(
          inArray(aiQuestionSources.id, input.sourceIds),
          isNotNull(aiQuestionSources.fileUrl)
        ));
      if (sources.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '找不到可匯入的素材（需有 PDF 連結）' });

      const results: { id: number; title: string; success: boolean; essayCount?: number; error?: string }[] = [];

      for (const source of sources) {
        try {
          // 取得 PDF 文字內容（優先用已提取的，否則重新下載解析）
          let text = source.extractedText || '';
          if (!text || text.length < 100) {
            const res = await fetch(source.fileUrl!);
            if (!res.ok) throw new Error(`下載 PDF 失敗: ${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            const { readFileSync } = await import('fs');
            const tmpFile = join(tmpdir(), `essay_pdf_${Date.now()}.pdf`);
            const txtFile = tmpFile.replace('.pdf', '.txt');
            try {
              writeFileSync(tmpFile, buf);
              await new Promise<void>((resolve, reject) => {
                execFile('pdftotext', ['-enc', 'UTF-8', tmpFile, txtFile], { maxBuffer: 100 * 1024 * 1024 }, (err) => {
                  if (err) reject(err); else resolve();
                });
              });
              text = readFileSync(txtFile, 'utf-8');
            } finally {
              try { unlinkSync(tmpFile); } catch {}
              try { unlinkSync(txtFile); } catch {}
            }
          }

          if (!text || text.length < 50) {
            throw new Error('PDF 文字內容不足，無法拆解申論題');
          }

          const MAX_LEN = 15000;
          const truncatedText = text.length > MAX_LEN ? text.substring(0, MAX_LEN) + '\n...(內容已截斷)' : text;

          // 使用 LLM 拆解申論題
          const response = await invokeLLM({
            messages: [
              {
                role: 'system',
                content: `你是一位專業的考試申論題提取助手。請從考古題 PDF 文字中提取所有申論題（非選擇題）。

判斷規則：
- 申論題：要求論述、說明、分析、比較、評論等，沒有 (A)(B)(C)(D) 固定選項
- 選擇題：有 (A)(B)(C)(D) 或 A.B.C.D 等選項格式，請跳過

提取規則：
1. 只提取申論題，跳過所有選擇題
2. 保留題目的完整文字，包含題號
3. 若 PDF 有提供標準答案或解析，一併提取
4. 按照題目在原文中的順序排列
5. 若沒有任何申論題，回傳空陣列`,
              },
              {
                role: 'user',
                content: `請從以下考古題文字中提取所有申論題：\n\n${truncatedText}`,
              },
            ],
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: 'essay_questions_extraction',
                strict: true,
                schema: {
                  type: 'object',
                  properties: {
                    questions: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          question: { type: 'string', description: '申論題題目文字（含題號）' },
                          standard_answer: { type: 'string', description: '標準答案或解析（若有，否則為空字串）' },
                        },
                        required: ['question', 'standard_answer'],
                        additionalProperties: false,
                      },
                    },
                  },
                  required: ['questions'],
                  additionalProperties: false,
                },
              },
            },
          });

          const content = response.choices?.[0]?.message?.content as string;
          let parsed: { questions: Array<{ question: string; standard_answer: string }> };
          try {
            parsed = typeof content === 'string' ? JSON.parse(content) : content;
          } catch {
            throw new Error('AI 回傳格式錯誤，無法解析申論題');
          }

          const questions = parsed.questions || [];
          if (questions.length === 0) {
            results.push({ id: source.id, title: source.title, success: true, essayCount: 0 });
            continue;
          }

          // 批次存入 qaCache（申論題管理頁面的資料來源）
          let savedCount = 0;
          for (const q of questions) {
            if (!q.question || q.question.trim().length < 5) continue;
            await saveToCache(
              q.question.trim(),
              q.standard_answer || '',
              'exam',
              'ai_source_id',
              String(source.id),
              3,
              ctx.user.id,
              'past_exam',
              source.year || undefined,
              source.category || undefined,
              q.standard_answer || undefined
            );
            savedCount++;
          }

          results.push({ id: source.id, title: source.title, success: true, essayCount: savedCount });
          console.log(`[importEssayToManagement] 素材 ${source.id} (${source.title}) 匯入 ${savedCount} 題申論題`);
        } catch (err: any) {
          console.error(`[importEssayToManagement] 素材 ${source.id} 失敗:`, err.message);
          results.push({ id: source.id, title: source.title, success: false, error: err.message });
        }
      }

      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;
      const totalEssays = results.reduce((sum, r) => sum + (r.essayCount || 0), 0);
      return { success: true, results, successCount, failCount, totalEssays };
    }),

  // 取得 processing 狀態的素材數量
  getPendingCount: adminProcedure
    .query(async () => {
      const db = await getDb();
      if (!db) return { count: 0 };
      // 同時計算 processing 和 error 狀態（包含「已手動停止」的）
      const rows = await db.select({ id: aiQuestionSources.id })
        .from(aiQuestionSources)
        .where(and(
          inArray(aiQuestionSources.status, ['processing', 'error']),
          isNotNull(aiQuestionSources.fileUrl)
        ));
      return { count: rows.length };
    }),

  // 一鍵停止所有解析
  stopAllParsing: adminProcedure
    .mutation(async () => {
      requestStopParsing();
      // 將所有 processing 狀態的素材標記為 error（說明已手動停止）
      const db = await getDb();
      let stoppedCount = 0;
      if (db) {
        const [result] = await db.execute(
          sql`UPDATE ai_question_sources SET status='error', error_message='已手動停止解析' WHERE status='processing'`
        ) as any;
        stoppedCount = result?.affectedRows ?? 0;
      }
      return { success: true, stoppedCount };
    }),

  // 查詢停止旗標狀態
  getStopParsingStatus: adminProcedure
    .query(() => ({
      isStopped: globalStopParsingFlag,
      stoppedAt: globalStopParsingAt,
    })),

  // 清除停止旗標（允許重新開始解析）
  clearStopParsing: adminProcedure
    .mutation(() => {
      clearStopParsingFlag();
      return { success: true };
    }),
  // 重新偵測單一素材的科目
  detectSubject: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.id)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      if (!source.extractedText) throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未解析，請先解析文件' });
      await detectAndSaveSubject(input.id, source.extractedText);
      const [updated] = await db.select({ detectedSubject: aiQuestionSources.detectedSubject })
        .from(aiQuestionSources).where(eq(aiQuestionSources.id, input.id)).limit(1);
      return { success: true, detectedSubject: updated?.detectedSubject || null };
    }),
  // 手動修正科目（管理者覆蓋 AI 偵測結果）
  updateSubject: adminProcedure
    .input(z.object({
      id: z.number(),
      detectedSubject: z.string().max(20).nullable(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select({ id: aiQuestionSources.id })
        .from(aiQuestionSources).where(eq(aiQuestionSources.id, input.id)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      // 如果有新科目，一併更新 expertRole
      let detectedSubjectExpertRole: string | null = null;
      if (input.detectedSubject) {
        detectedSubjectExpertRole = buildSubjectConstraintFromDetected(input.detectedSubject) || null;
      }
      await db.update(aiQuestionSources).set({
        detectedSubject: input.detectedSubject,
        detectedSubjectExpertRole,
      }).where(eq(aiQuestionSources.id, input.id));
      return { success: true, detectedSubject: input.detectedSubject, detectedSubjectExpertRole };
    }),
  // 批次偵測科目（對沒有 detectedSubject 的素材）
  batchDetectSubject: adminProcedure
    .input(z.object({ ids: z.array(z.number()).optional() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      let sources;
      if (input.ids && input.ids.length > 0) {
        sources = await db.select({ id: aiQuestionSources.id, extractedText: aiQuestionSources.extractedText })
          .from(aiQuestionSources)
          .where(and(inArray(aiQuestionSources.id, input.ids), isNotNull(aiQuestionSources.extractedText)));
      } else {
        // 對沒有 detectedSubject 且已解析的素材進行批次偵測
        sources = await db.select({ id: aiQuestionSources.id, extractedText: aiQuestionSources.extractedText })
          .from(aiQuestionSources)
          .where(and(
            eq(aiQuestionSources.status, 'ready'),
            isNotNull(aiQuestionSources.extractedText),
            isNull(aiQuestionSources.detectedSubject)
          ));
      }
      if (sources.length === 0) return { success: true, processed: 0, message: '沒有需要偵測的素材' };
      // 非同步對所有素材進行偵測（不阻塞回應）
      const total = sources.length;
      Promise.all(
        sources.map(s => detectAndSaveSubject(s.id, s.extractedText!).catch(err =>
          console.warn(`[batchDetectSubject] 素材 ${s.id} 失敗:`, err.message)
        ))
      ).then(() => console.log(`[batchDetectSubject] 完成 ${total} 個素材的科目偵測`));
      return { success: true, processed: total, message: `已啟動 ${total} 個素材的科目偵測（背景執行）` };
    }),
});

// ==================== 背景同步任務 ====================
async function runSyncJobAsync(
  jobId: number,
  examGroup?: string,
  filterYear?: string,
  filterType?: string
) {
  if (!process.env.DATABASE_URL) return;
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  const db = await getDb();
  if (!db) { await conn.end(); return; }
  try {
    const startedAt = Date.now();
    await conn.execute('UPDATE goldensun_sync_jobs SET status=?, started_at=?, updated_at=? WHERE id=?', ['running', startedAt, startedAt, jobId]);
    let baseUrl = 'https://goldensun.get.com.tw/exam/List.aspx';
    const params: string[] = [];
    if (examGroup) params.push(`iDG=${examGroup}`);
    if (filterYear) {
      const westernYear = parseInt(filterYear) + 1911;
      params.push(`sFilterDate=${westernYear}`);
    }
    if (filterType && filterType !== '0') params.push(`sFilterType=${filterType}`);
    if (params.length > 0) baseUrl += '?' + params.join('&');
    const firstPageUrl = baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'iPageNo=1';
    const firstRes = await fetch(firstPageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'zh-TW,zh;q=0.9' },
    });
    if (!firstRes.ok) throw new Error(`HTTP ${firstRes.status}`);
    const firstHtml = await firstRes.text();
    const totalPagesMatch = firstHtml.match(/共\s*(\d+)\s*頁/);
    const totalItemsMatch = firstHtml.match(/全部\s*([\d,]+)\s*筆/);
    const totalPages = totalPagesMatch ? parseInt(totalPagesMatch[1]) : 1;
    const totalFound = totalItemsMatch ? parseInt(totalItemsMatch[1].replace(/,/g, '')) : 0;
    await conn.execute('UPDATE goldensun_sync_jobs SET total_pages=?, total_found=?, updated_at=? WHERE id=?', [totalPages, totalFound, Date.now(), jobId]);
    let newImported = 0;
    let skipped = 0;
    for (let page = 1; page <= totalPages; page++) {
      // 每頁開始前檢查是否被取消
      const [statusRows] = await conn.execute('SELECT status FROM goldensun_sync_jobs WHERE id=? LIMIT 1', [jobId]) as any;
      if (!statusRows || statusRows.length === 0 || statusRows[0].status === 'cancelled') {
        return; // 已被取消，靜默退出
      }
      const pageUrl = baseUrl + (baseUrl.includes('?') ? '&' : '?') + `iPageNo=${page}`;
      let html: string;
      if (page === 1) {
        html = firstHtml;
      } else {
        const res = await fetch(pageUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36', 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'zh-TW,zh;q=0.9' },
        });
        if (!res.ok) { await new Promise(r => setTimeout(r, 1000)); continue; }
        html = await res.text();
      }
      const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch;
      while ((trMatch = trRegex.exec(html)) !== null) {
        const rowHtml = trMatch[1];
        const tdMatches = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)];
        if (tdMatches.length < 5) continue;
        const no = tdMatches[0][1].replace(/<[^>]+>/g, '').trim();
        if (!/^\d+$/.test(no)) continue;
        const group = tdMatches[1][1].replace(/<[^>]+>/g, '').trim();
        const subject = tdMatches[2][1].replace(/<[^>]+>/g, '').trim();
        const year = tdMatches[3][1].replace(/<[^>]+>/g, '').trim();
        const linkMatch = tdMatches[4][1].match(/href=["']([^"']+)["']/i);
        if (!linkMatch) continue;
        let downloadUrl = linkMatch[1];
        if (downloadUrl.startsWith('./')) downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl.slice(2);
        else if (downloadUrl.startsWith('/')) downloadUrl = 'https://goldensun.get.com.tw' + downloadUrl;
        else if (!downloadUrl.startsWith('http')) downloadUrl = 'https://goldensun.get.com.tw/exam/' + downloadUrl;
        const linkText = tdMatches[4][1].replace(/<[^>]+>/g, '').trim();
        const title = `${year}_${group}_${linkText || subject}`;
        const existingRows = await db.select({ id: aiQuestionSources.id })
          .from(aiQuestionSources)
          .where(eq(aiQuestionSources.fileUrl, downloadUrl))
          .limit(1);
        if (existingRows.length > 0) { skipped++; continue; }
        // 年度轉換：高上網站的年度格式如 "114年" 或 "114"
        const yearNum = year.replace(/年.*$/, '').trim();
        await conn.execute(
          "INSERT INTO ai_question_sources (title, file_url, file_type, status, source_type, source_origin, category, year, exam_group, uploaded_by) VALUES (?, ?, 'pdf', 'processing', 'exam', 'goldensun_sync', ?, ?, ?, 1)",
          [title, downloadUrl, subject || null, yearNum || null, group || null]
        );
        newImported++;
      }
      await conn.execute('UPDATE goldensun_sync_jobs SET current_page=?, new_imported=?, skipped=?, updated_at=? WHERE id=?', [page, newImported, skipped, Date.now(), jobId]);
      if (page < totalPages) await new Promise(r => setTimeout(r, 300));
    }
    const completedAt = Date.now();
    await conn.execute('UPDATE goldensun_sync_jobs SET status=?, completed_at=?, updated_at=? WHERE id=?', ['completed', completedAt, completedAt, jobId]);
    // 同步完成後，自動觸發批次解析（循序執行，一次一筆）
    if (newImported > 0) {
      console.log(`[runSyncJobAsync] 同步完成，共新導入 ${newImported} 筆素材，開始循序解析...`);
      const dbInst = await getDb();
      if (dbInst) {
        const pendingSources = await dbInst.select()
          .from(aiQuestionSources)
          .where(and(
            eq(aiQuestionSources.status, 'processing'),
            isNotNull(aiQuestionSources.fileUrl)
          ))
          .limit(200);
        const syncJobId2 = `sync-parse-${jobId}-${Date.now()}`;
        batchParseProgressMap.set(syncJobId2, { current: 0, total: pendingSources.length, done: false, currentTitle: '' });
        for (let i = 0; i < pendingSources.length; i++) {
          const src = pendingSources[i];
          if (globalStopParsingFlag) {
            console.log(`[runSyncJobAsync] 停止旗標中斷自動解析，已處理 ${i}/${pendingSources.length}`);
            break;
          }
          batchParseProgressMap.set(syncJobId2, { current: i, total: pendingSources.length, done: false, currentTitle: src.title });
          await processSourceAsync(src.id, src.fileUrl!, src.fileType).catch(console.error);
          if (i < pendingSources.length - 1) await new Promise(r => setTimeout(r, 500));
        }
        batchParseProgressMap.set(syncJobId2, { current: pendingSources.length, total: pendingSources.length, done: true, currentTitle: '' });
        setTimeout(() => batchParseProgressMap.delete(syncJobId2), 5 * 60 * 1000);
        console.log(`[runSyncJobAsync] 已完成 ${pendingSources.length} 筆素材的循序解析`);
      }
    }
  } catch (error: any) {
    await conn.execute('UPDATE goldensun_sync_jobs SET status=?, error_message=?, updated_at=? WHERE id=?', ['failed', (error.message || '未知錯誤').substring(0, 500), Date.now(), jobId]);
  } finally {
    await conn.end();
  }
}

// ==================== 題庫管理（管理員） ====================
export const aiExamsRouter = router({
  // 列出所有題庫
  list: adminProcedure
    .input(z.object({
      status: z.enum(['generating', 'ready', 'published', 'archived']).optional(),
      category: z.string().optional(),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      const conditions: any[] = [];
      if (input?.status) conditions.push(eq(aiGeneratedExams.status, input.status));
      if (input?.category) conditions.push(eq(aiGeneratedExams.category, input.category));
      const exams = conditions.length > 0
        ? await db.select().from(aiGeneratedExams).where(and(...conditions)).orderBy(desc(aiGeneratedExams.createdAt))
        : await db.select().from(aiGeneratedExams).orderBy(desc(aiGeneratedExams.createdAt));
      // 取得每個題庫的題目數量
      const examIds = exams.map(e => e.id);
      if (examIds.length === 0) return exams.map(e => ({ ...e, questionCount: 0 }));
      const counts = await db.select({
        examId: aiGeneratedQuestions.examId,
        count: sql<number>`COUNT(*)`,
      }).from(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.examId, examIds))
        .groupBy(aiGeneratedQuestions.examId);
      const countMap = new Map(counts.map(c => [c.examId, c.count]));
      return exams.map(e => ({ ...e, questionCount: countMap.get(e.id) || 0 }));
    }),

  // 取得單一題庫詳情（含題目）
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'NOT_FOUND' });
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(eq(aiGeneratedExams.id, input.id)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
      const questions = await db.select().from(aiGeneratedQuestions)
        .where(eq(aiGeneratedQuestions.examId, input.id))
        .orderBy(asc(aiGeneratedQuestions.sortOrder));
      return { ...exam, questions };
    }),

  // 後台題庫列表（支援搜尋、狀態筛選、分頁）
  adminList: adminProcedure
    .input(z.object({
      search: z.string().optional(),
      status: z.enum(['all', 'generating', 'ready', 'published', 'archived', 'error']).default('all'),
      isPublic: z.enum(['all', 'public', 'private']).default('all'),
      category: z.string().optional(),
      examGroup: z.string().optional(),
      questionTypeFilter: z.enum(['all', 'multiple_choice', 'essay']).default('all'),
      page: z.number().min(1).default(1),
      pageSize: z.number().min(1).max(100).default(20),
    }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { items: [], total: 0 };
      const conditions: any[] = [];
      if (input?.status && input.status !== 'all') conditions.push(eq(aiGeneratedExams.status, input.status as any));
      if (input?.isPublic === 'public') conditions.push(eq(aiGeneratedExams.isPublic, 1));
      if (input?.isPublic === 'private') conditions.push(eq(aiGeneratedExams.isPublic, 0));
      if (input?.category) conditions.push(eq(aiGeneratedExams.category, input.category));
      if (input?.examGroup) conditions.push(eq(aiGeneratedExams.examGroup, input.examGroup));
      if (input?.search) {
        const keyword = `%${input.search}%`;
        conditions.push(or(like(aiGeneratedExams.title, keyword), like(aiGeneratedExams.description, keyword)));
      }
      // 題型篩選：根據 questionTypes JSON 欄位篩選
      if (input?.questionTypeFilter && input.questionTypeFilter !== 'all') {
        if (input.questionTypeFilter === 'multiple_choice') {
          // 只含選擇題：questionTypes 包含 'multiple_choice' 且不含 'essay'
          conditions.push(like(aiGeneratedExams.questionTypes as any, '%multiple_choice%'));
          conditions.push(not(like(aiGeneratedExams.questionTypes as any, '%essay%')));
        } else if (input.questionTypeFilter === 'essay') {
          // 只含申論題：questionTypes 包含 'essay'
          conditions.push(like(aiGeneratedExams.questionTypes as any, '%essay%'));
        }
      }
      const page = input?.page ?? 1;
      const pageSize = input?.pageSize ?? 20;
      const offset = (page - 1) * pageSize;
      const [totalRow] = conditions.length > 0
        ? await db.select({ count: sql<number>`COUNT(*)` }).from(aiGeneratedExams).where(and(...conditions))
        : await db.select({ count: sql<number>`COUNT(*)` }).from(aiGeneratedExams);
      const exams = conditions.length > 0
        ? await db.select().from(aiGeneratedExams).where(and(...conditions)).orderBy(desc(aiGeneratedExams.createdAt)).limit(pageSize).offset(offset)
        : await db.select().from(aiGeneratedExams).orderBy(desc(aiGeneratedExams.createdAt)).limit(pageSize).offset(offset);
      const examIds = exams.map(e => e.id);
      let countMap = new Map<number, number>();
      if (examIds.length > 0) {
        const counts = await db.select({
          examId: aiGeneratedQuestions.examId,
          count: sql<number>`COUNT(*)`,
        }).from(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.examId, examIds))
          .groupBy(aiGeneratedQuestions.examId);
        countMap = new Map(counts.map(c => [c.examId, Number(c.count)]));
      }
      return {
        items: exams.map(e => ({ ...e, questionCount: countMap.get(e.id) || 0 })),
        total: Number(totalRow?.count ?? 0),
      };
    }),

  // 批次刪除題庫
  batchDelete: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.examId, input.ids));
      await db.delete(aiGeneratedExams).where(inArray(aiGeneratedExams.id, input.ids));
      return { success: true, deleted: input.ids.length };
    }),

  // 刪除所有符合篩選條件的題庫（不限頁數，用於「全部刪除」功能）
  deleteAllFiltered: adminProcedure
    .input(z.object({
      search: z.string().optional(),
      status: z.enum(['all', 'generating', 'ready', 'published', 'archived', 'error']).default('all'),
      isPublic: z.enum(['all', 'public', 'private']).default('all'),
      examGroup: z.string().optional(),
      questionTypeFilter: z.enum(['all', 'multiple_choice', 'essay']).default('all'),
    }).optional())
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const conditions: any[] = [];
      if (input?.status && input.status !== 'all') conditions.push(eq(aiGeneratedExams.status, input.status as any));
      if (input?.isPublic === 'public') conditions.push(eq(aiGeneratedExams.isPublic, 1));
      if (input?.isPublic === 'private') conditions.push(eq(aiGeneratedExams.isPublic, 0));
      if (input?.examGroup) conditions.push(eq(aiGeneratedExams.examGroup, input.examGroup));
      if (input?.search) {
        const keyword = `%${input.search}%`;
        conditions.push(or(like(aiGeneratedExams.title, keyword), like(aiGeneratedExams.description, keyword)));
      }
      if (input?.questionTypeFilter && input.questionTypeFilter !== 'all') {
        if (input.questionTypeFilter === 'multiple_choice') {
          conditions.push(like(aiGeneratedExams.questionTypes as any, '%multiple_choice%'));
          conditions.push(not(like(aiGeneratedExams.questionTypes as any, '%essay%')));
        } else if (input.questionTypeFilter === 'essay') {
          conditions.push(like(aiGeneratedExams.questionTypes as any, '%essay%'));
        }
      }
      // 先取得所有符合條件的題庫 ID
      const matchedExams = conditions.length > 0
        ? await db.select({ id: aiGeneratedExams.id }).from(aiGeneratedExams).where(and(...conditions))
        : await db.select({ id: aiGeneratedExams.id }).from(aiGeneratedExams);
      const ids = matchedExams.map(e => e.id);
      if (ids.length === 0) return { success: true, deleted: 0 };
      // 分批刪除（避免 SQL IN 過長）
      const CHUNK = 100;
      let deleted = 0;
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        await db.delete(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.examId, chunk));
        await db.delete(aiGeneratedExams).where(inArray(aiGeneratedExams.id, chunk));
        deleted += chunk.length;
      }
      return { success: true, deleted };
    }),

  // 批次設定狀態（審核通過/封存/公開）
  batchSetStatus: adminProcedure
    .input(z.object({
      ids: z.array(z.number()).min(1),
      status: z.enum(['ready', 'published', 'archived']).optional(),
      isPublic: z.boolean().optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const updateData: any = {};
      if (input.status !== undefined) updateData.status = input.status;
      if (input.isPublic !== undefined) updateData.isPublic = input.isPublic ? 1 : 0;
      if (Object.keys(updateData).length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '請提供要更新的狀態' });
      await db.update(aiGeneratedExams).set(updateData).where(inArray(aiGeneratedExams.id, input.ids));
      return { success: true, updated: input.ids.length };
    }),

  // 單題重出：重新生成一題題目，替換指定題目
  regenerateSingleQuestion: adminProcedure
    .input(z.object({
      examId: z.number(),
      questionId: z.number(),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 取得題庫資訊
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(eq(aiGeneratedExams.id, input.examId)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
      // 取得要重出的題目（用於參考原題型）
      const [oldQuestion] = await db.select().from(aiGeneratedQuestions)
        .where(eq(aiGeneratedQuestions.id, input.questionId)).limit(1);
      if (!oldQuestion) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在' });
      // 取得題庫的素材
      const sourceIds = (exam.sourceIds as number[]) || [];
      if (sourceIds.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '題庫沒有素材' });
      const sources = await db.select({
        title: aiQuestionSources.title,
        extractedText: aiQuestionSources.extractedText,
        sourceType: aiQuestionSources.sourceType,
        detectedSubject: aiQuestionSources.detectedSubject,
      }).from(aiQuestionSources)
        .where(and(inArray(aiQuestionSources.id, sourceIds), eq(aiQuestionSources.status, 'ready')));
      if (sources.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '素材不可用' });
      // 取得其他已有題目（用於去重）
      const existingQuestions = await db.select({ question: aiGeneratedQuestions.question })
        .from(aiGeneratedQuestions)
        .where(and(
          eq(aiGeneratedQuestions.examId, input.examId),
          sql`${aiGeneratedQuestions.id} != ${input.questionId}`
        ));
      // 組合素材文字
      const MAX_TEXT_LENGTH = 10000;
      const allTitles = sources.map(s => s.title).join(' ');
      // 優先使用 AI 偵測的科目，若無則回退到標題 Regex 比對
      const detectedSubjectsForReplace = (sources as any[]).map(s => s.detectedSubject).filter(Boolean);
      const subjectConstraint = detectedSubjectsForReplace.length > 0
        ? buildSubjectConstraintFromDetected(detectedSubjectsForReplace[0])
        : detectSubjectConstraint(allTitles);
      let combinedText = sources.map(s =>
        `【${s.sourceType === 'lecture' ? '教材' : '考題'}：${s.title}】\n${s.extractedText || ''}`
      ).join('\n\n---\n\n');
      if (combinedText.length > MAX_TEXT_LENGTH) {
        combinedText = combinedText.substring(0, MAX_TEXT_LENGTH) + '\n...(內容已截斷)';
      }
      const existingQuestionsText = existingQuestions.length > 0
        ? `\n\n【已有題目（請勿重複）】\n${existingQuestions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')}`
        : '';
      const difficultyMap: Record<string, string> = {
        easy: '簡單（基礎概念、直接記憶型）',
        medium: '中等（理解應用型）',
        hard: '困難（分析推理型）',
        mixed: '混合',
      };
      const difficultyDesc = difficultyMap[input.difficulty] || '中等';
      const hasExamSource = sources.some(s => s.sourceType === 'exam');
      const systemContent = hasExamSource
        ? '你是一位專業的考試命題老師。請仔細分析考古題，仿照原卷題型出新題。請嚴格按照 JSON 格式回傳結果。'
        : '你是一位專業的考試命題老師，能根據知識來源出高品質、完全獨立的選擇題。請嚴格按照 JSON 格式回傳結果。';
      const prompt = `你是一位專業的考試命題老師。請重新出 1 道新的選擇題，替換下列不滿意的題目。

【要替換的題目（請出同類型但全新的題目）】
${oldQuestion.question}

【難度要求】${difficultyDesc}
${subjectConstraint ? `
【科目範圍限制（非常重要）】
${subjectConstraint}
` : ''}
【出題規則】
1. 新題目必須與被替換的題目為相同題型（如閱讀測驗型就出閱讀測驗型，字形字音型就出字形字音型）
2. 必須是全新題目，不得與被替換的題目相同或極度相似
3. 必須完全獨立，學生不需要看過原卷也能作答
4. 每題必須有且只有一個正確答案
5. 不得與已有題目相同或極度相似${existingQuestionsText}

【考古題樣本（供參考題型和風格）】
${combinedText}

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字",
      "options": { "A": "選項A", "B": "選項B", "C": "選項C", "D": "選項D" },
      "correct_answer": "A",
      "explanation": "詳細解析",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
      const response = await invokeLLM({
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'questions_output',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                questions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      options: {
                        type: 'object',
                        properties: { A: { type: 'string' }, B: { type: 'string' }, C: { type: 'string' }, D: { type: 'string' } },
                        required: ['A', 'B', 'C', 'D'],
                        additionalProperties: false,
                      },
                      correct_answer: { type: 'string' },
                      explanation: { type: 'string' },
                      difficulty: { type: 'string' },
                    },
                    required: ['question', 'options', 'correct_answer', 'explanation', 'difficulty'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['questions'],
              additionalProperties: false,
            },
          },
        },
      });
      const content = response.choices?.[0]?.message?.content as string;
      let parsed: { questions: any[] };
      try {
        parsed = typeof content === 'string' ? JSON.parse(content) : content;
      } catch {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 回傳格式錯誤' });
      }
      const newQuestions = parsed.questions || [];
      if (newQuestions.length === 0) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 未生成題目' });
      const newQ = newQuestions[0];
      // 更新資料庫中的題目
      await db.update(aiGeneratedQuestions).set({
        question: newQ.question,
        optionA: newQ.options?.A || '',
        optionB: newQ.options?.B || '',
        optionC: newQ.options?.C || '',
        optionD: newQ.options?.D || '',
        correctAnswer: newQ.correct_answer || 'A',
        explanation: newQ.explanation || '',
        difficulty: (newQ.difficulty || input.difficulty) as any,
        updatedAt: Date.now(),
      }).where(eq(aiGeneratedQuestions.id, input.questionId));
      return {
        success: true,
        newQuestion: {
          id: input.questionId,
          question: newQ.question,
          options: newQ.options,
          correct_answer: newQ.correct_answer,
          explanation: newQ.explanation,
          difficulty: newQ.difficulty,
        },
      };
    }),

  // 建立題庫（觸發 AI 出題）
  create: adminProcedure
    .input(z.object({
      title: z.string().min(1).max(255),
      description: z.string().optional(),
      category: z.string().optional(),
      customCategory: z.string().optional(),
      sourceIds: z.array(z.number()).min(1),
      questionCount: z.number().min(1).max(100).default(20),
      essayCount: z.number().min(0).max(20).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      pointCost: z.number().min(0).max(9999).default(0),
      essayPointCost: z.number().min(0).max(9999).default(0),
      examGroup: z.string().optional().nullable(), // 考試類別：3=高普考試, 4=其他特考, 5=初等考試, 6=地方特考, all=綜合
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 建立題庫記錄
      const hasMultipleChoice = input.questionTypes.includes('multiple_choice');
      const hasEssay = input.questionTypes.includes('essay');
      const targetCount = (hasMultipleChoice ? input.questionCount : 0) + (hasEssay ? input.essayCount : 0);
      const result = await db.insert(aiGeneratedExams).values({
        title: input.title,
        description: input.description || null,
        category: input.category || null,
        customCategory: input.customCategory || null,
        sourceIds: input.sourceIds,
        sourceTypes: ['lecture'],
        selectedChapters: null,
        questionTypes: input.questionTypes,
        totalQuestions: targetCount, // 設為目標題數，讓前端可顯示進度分母
        difficulty: input.difficulty,
        pointCost: input.pointCost,
        essayPointCost: input.essayPointCost,
        examGroup: input.examGroup || null,
        essayIsPublic: 0,
        status: 'generating',
        isPublic: 0,
        generationPrompt: null,
        createdBy: ctx.user.id,
      });
      const examId = (result[0] as any).insertId;
      // 背景執行 AI 出題
      generateQuestionsAsync(
        examId,
        input.sourceIds,
        hasMultipleChoice ? input.questionCount : 0,
        input.difficulty,
        hasEssay ? input.essayCount : 0
      ).catch(console.error);
      return { id: examId, success: true };
    }),

  // 更新題庫設定
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).max(255).optional(),
      description: z.string().optional(),
      category: z.string().optional(),
      customCategory: z.string().optional(),
      pointCost: z.number().min(0).max(9999).optional(),
      essayPointCost: z.number().min(0).max(9999).optional(),
      examGroup: z.string().optional().nullable(),
      isPublic: z.boolean().optional(),
      essayIsPublic: z.boolean().optional(),
      status: z.enum(['generating', 'ready', 'published', 'archived']).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const updateData: any = {};
      if (input.title !== undefined) updateData.title = input.title;
      if (input.description !== undefined) updateData.description = input.description;
      if (input.category !== undefined) updateData.category = input.category;
      if (input.customCategory !== undefined) updateData.customCategory = input.customCategory;
      if (input.pointCost !== undefined) updateData.pointCost = input.pointCost;
      if (input.essayPointCost !== undefined) updateData.essayPointCost = input.essayPointCost;
      if (input.examGroup !== undefined) updateData.examGroup = input.examGroup;
      if (input.isPublic !== undefined) updateData.isPublic = input.isPublic ? 1 : 0;
      if (input.essayIsPublic !== undefined) updateData.essayIsPublic = input.essayIsPublic ? 1 : 0;
      if (input.status !== undefined) updateData.status = input.status;
      await db.update(aiGeneratedExams).set(updateData).where(eq(aiGeneratedExams.id, input.id));
      return { success: true };
    }),

  // 刪除題庫
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.examId, input.id));
      await db.delete(aiGeneratedExams).where(eq(aiGeneratedExams.id, input.id));
      return { success: true };
    }),

  // 重新生成題目
  regenerate: adminProcedure
    .input(z.object({
      id: z.number(),
      questionCount: z.number().min(1).max(100).default(20),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(eq(aiGeneratedExams.id, input.id)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND' });
      // 清除舊題目
      await db.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.examId, input.id));
      await db.update(aiGeneratedExams).set({ status: 'generating', totalQuestions: 0 })
        .where(eq(aiGeneratedExams.id, input.id));
      const sourceIds = (exam.sourceIds as number[]) || [];
      generateQuestionsAsync(input.id, sourceIds, input.questionCount, input.difficulty).catch(console.error);
      return { success: true };
    }),

  // 發布/取消發布題庫
  publish: adminProcedure
    .input(z.object({ id: z.number(), isPublic: z.boolean() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.update(aiGeneratedExams).set({
        isPublic: input.isPublic ? 1 : 0,
        status: input.isPublic ? 'published' : 'ready',
      }).where(eq(aiGeneratedExams.id, input.id));
      return { success: true };
    }),

  // 單個同步出題（等待 AI 完成後才回傳）
  generateSingleExamSync: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      questionCount: z.number().min(1).max(100).default(20),
      essayCount: z.number().min(0).max(20).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
      pointCost: z.number().min(0).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      if (source.status !== 'ready') throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未就緒，請先等待解析完成' });
      const hasMultipleChoice = input.questionTypes.includes('multiple_choice');
      const hasEssay = input.questionTypes.includes('essay');
      const targetCount = (hasMultipleChoice ? input.questionCount : 0) + (hasEssay ? input.essayCount : 0);
      const result = await db.insert(aiGeneratedExams).values({
        title: source.title,
        description: `一鍵從「${source.title}」生成`,
        category: source.category || null,
        customCategory: null,
        sourceIds: [input.sourceId],
        sourceTypes: [source.sourceType],
        selectedChapters: null,
        questionTypes: input.questionTypes,
        totalQuestions: targetCount,
        difficulty: input.difficulty,
        pointCost: input.pointCost,
        essayPointCost: 0,
        examGroup: source.examGroup || 'all',
        essayIsPublic: 0,
        status: 'generating',
        isPublic: 0,
        generationPrompt: null,
        createdBy: ctx.user.id,
      });
      const examId = (result[0] as any).insertId;
      await generateQuestionsAsync(
        examId,
        [input.sourceId],
        hasMultipleChoice ? input.questionCount : 0,
        input.difficulty,
        hasEssay ? input.essayCount : 0
      );
      const [exam] = await db.select({
        status: aiGeneratedExams.status,
        totalQuestions: aiGeneratedExams.totalQuestions,
      }).from(aiGeneratedExams).where(eq(aiGeneratedExams.id, examId)).limit(1);
      return {
        id: examId,
        success: exam?.status === 'ready',
        title: source.title,
        status: exam?.status || 'error',
        questionCount: exam?.totalQuestions || 0,
      };
    }),

  // 批次重新出題（針對失敗的題庫，循序執行）
  batchRetryFailedExams: adminProcedure
    .input(z.object({
      examIds: z.array(z.number()).min(1).max(200),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const exams = await db.select().from(aiGeneratedExams)
        .where(and(
          inArray(aiGeneratedExams.id, input.examIds),
          eq(aiGeneratedExams.status, 'error' as any)
        ));
      if (exams.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '沒有失敗的題庫可以重試' });
      let success = 0;
      let failed = 0;
      const results: Array<{ id: number; title: string; status: string; questionCount: number }> = [];
      for (const exam of exams) {
        try {
          await db.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.examId, exam.id));
          await db.update(aiGeneratedExams).set({
            status: 'generating' as any,
            generationPrompt: null,
            questionCount: 0,
          }).where(eq(aiGeneratedExams.id, exam.id));
          const sourceIds: number[] = exam.sourceIds || [];
          if (sourceIds.length === 0) {
            await db.update(aiGeneratedExams).set({
              status: 'error' as any,
              generationPrompt: '找不到關聯素材，無法重新出題',
            }).where(eq(aiGeneratedExams.id, exam.id));
            failed++;
            results.push({ id: exam.id, title: exam.title, status: 'error', questionCount: 0 });
            continue;
          }
          const hasMultipleChoice = (exam.questionTypes || ['multiple_choice']).includes('multiple_choice');
          const hasEssay = (exam.questionTypes || []).includes('essay');
          const mcCount = hasMultipleChoice ? (exam.totalQuestions || 20) : 0;
          const essayCount = hasEssay ? Math.max(0, (exam.totalQuestions || 0) - mcCount) : 0;
          await generateQuestionsAsync(
            exam.id,
            sourceIds,
            mcCount,
            (exam.difficulty as any) || 'mixed',
            essayCount
          );
          const [updated] = await db.select({
            status: aiGeneratedExams.status,
            totalQuestions: aiGeneratedExams.totalQuestions,
          }).from(aiGeneratedExams).where(eq(aiGeneratedExams.id, exam.id)).limit(1);
          if (updated?.status === 'ready') {
            success++;
          } else {
            failed++;
          }
          results.push({ id: exam.id, title: exam.title, status: updated?.status || 'error', questionCount: updated?.totalQuestions || 0 });
        } catch (err: any) {
          failed++;
          const errMsg = (err.message || '重新出題失敗').substring(0, 500);
          await db.update(aiGeneratedExams).set({
            status: 'error' as any,
            generationPrompt: errMsg,
          }).where(eq(aiGeneratedExams.id, exam.id));
          results.push({ id: exam.id, title: exam.title, status: 'error', questionCount: 0 });
        }
      }
      return { success, failed, total: exams.length, results };
    }),

  // 單個題庫同步重試出題（清除舊題目 → 重設狀態 → 等待 AI 出題完成）
  retryExamSync: adminProcedure
    .input(z.object({ examId: z.number() }))
    .mutation(async ({ input }) => {
      try {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(eq(aiGeneratedExams.id, input.examId)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
      console.log(`[retryExamSync] examId=${input.examId}, sourceIds type=${typeof exam.sourceIds}, value=`, JSON.stringify(exam.sourceIds), ', questionTypes=', JSON.stringify(exam.questionTypes));
      // 清除舊題目
      await db.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.examId, exam.id));
      // 重設狀態
      await db.update(aiGeneratedExams).set({
        status: 'generating' as any,
        generationPrompt: null,
        totalQuestions: 0,
      }).where(eq(aiGeneratedExams.id, exam.id));
      // 安全解析 sourceIds（可能是 null、陣列或 JSON 字串）
      let sourceIds: number[] = [];
      if (Array.isArray(exam.sourceIds)) {
        sourceIds = exam.sourceIds as number[];
      } else if (typeof exam.sourceIds === 'string') {
        try { sourceIds = JSON.parse(exam.sourceIds as any) || []; } catch { sourceIds = []; }
      }
      // 安全解析 questionTypes
      let questionTypes: string[] = ['multiple_choice'];
      if (Array.isArray(exam.questionTypes)) {
        questionTypes = exam.questionTypes as string[];
      } else if (typeof exam.questionTypes === 'string') {
        try { questionTypes = JSON.parse(exam.questionTypes as any) || ['multiple_choice']; } catch { questionTypes = ['multiple_choice']; }
      }
      if (sourceIds.length === 0) {
        await db.update(aiGeneratedExams).set({
          status: 'error' as any,
          generationPrompt: '找不到關聯素材，無法重新出題',
        }).where(eq(aiGeneratedExams.id, exam.id));
        return { id: exam.id, title: exam.title, status: 'error', questionCount: 0 };
      }
      const hasMultipleChoice = questionTypes.includes('multiple_choice');
      const hasEssay = questionTypes.includes('essay');
      const mcCount = hasMultipleChoice ? (exam.totalQuestions || 20) : 0;
      const essayCount = hasEssay ? Math.max(0, (exam.totalQuestions || 0) - mcCount) : 0;
      // 同步等待 AI 出題完成
      await generateQuestionsAsync(
        exam.id, sourceIds, mcCount,
        (exam.difficulty as any) || 'mixed', essayCount
      );
      const [updated] = await db.select({
        status: aiGeneratedExams.status,
        totalQuestions: aiGeneratedExams.totalQuestions,
      }).from(aiGeneratedExams).where(eq(aiGeneratedExams.id, exam.id)).limit(1);
      return {
        id: exam.id,
        title: exam.title,
        status: updated?.status || 'error',
        questionCount: updated?.totalQuestions || 0,
      };
      } catch (err: any) {
        console.error('[retryExamSync] 崩潰 stack:', err?.stack || err);
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: err instanceof Error ? err.message : String(err) });
      }
    }),

  // 取消出題（將 generating 狀態強制設為 error）
  cancelExam: adminProcedure
    .input(z.object({ examId: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(eq(aiGeneratedExams.id, input.examId)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在' });
      if (exam.status !== 'generating') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '該題庫不在出題中，無法取消' });
      }
      await db.update(aiGeneratedExams).set({
        status: 'error' as any,
        generationPrompt: '用戶手動取消出題',
      }).where(eq(aiGeneratedExams.id, input.examId));
      console.log(`[cancelExam] examId=${input.examId} 已取消出題`);
      return { id: input.examId, status: 'error', message: '出題已取消' };
    }),
  // 預覽出題 Prompt（不實際呼叫 AI，僅回傳完整 Prompt 內容）
  previewPrompt: adminProcedure
    .input(z.object({
      sourceIds: z.array(z.number()).min(1),
      questionCount: z.number().min(1).max(100).default(20),
      essayCount: z.number().min(0).max(20).default(0),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      questionTypes: z.array(z.enum(['multiple_choice', 'essay'])).default(['multiple_choice']),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const sources = await db.select({
        title: aiQuestionSources.title,
        extractedText: aiQuestionSources.extractedText,
        sourceType: aiQuestionSources.sourceType,
        detectedSubject: aiQuestionSources.detectedSubject,
      }).from(aiQuestionSources)
        .where(and(inArray(aiQuestionSources.id, input.sourceIds), eq(aiQuestionSources.status, 'ready')));
      if (sources.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到就緒的素材' });
      const MAX_TEXT_LENGTH = 8000;
      let combinedText = sources.map(s =>
        `【${s.sourceType === 'lecture' ? '教材' : '考題'}：${s.title}】\n${s.extractedText || ''}`
      ).join('\n\n---\n\n');
      if (combinedText.length > MAX_TEXT_LENGTH) {
        combinedText = combinedText.substring(0, MAX_TEXT_LENGTH) + '\n...(內容已截斷)';
      }
      const difficultyMap: Record<string, string> = {
        easy: '簡單（基礎概念、直接記憶型）',
        medium: '中等（理解應用型）',
        hard: '困難（分析推理型）',
        mixed: '混合（簡單、中等、困難各約三分之一）',
      };
      const difficultyDesc = difficultyMap[input.difficulty] || '混合';
      let difficultyDistribution = '';
      if (input.difficulty === 'mixed') {
        const easy = Math.floor(input.questionCount / 3);
        const hard = Math.floor(input.questionCount / 3);
        const medium = input.questionCount - easy - hard;
        difficultyDistribution = `請生成 ${easy} 題簡單、${medium} 題中等、${hard} 題困難的題目。`;
      } else {
        difficultyDistribution = `請生成 ${input.questionCount} 題${difficultyDesc}的題目。`;
      }
      const allTitles = sources.map(s => s.title).join(' ');
      const detectedSubjects = (sources as any[]).map(s => s.detectedSubject).filter(Boolean);
      const subjectConstraint = detectedSubjects.length > 0
        ? buildSubjectConstraintFromDetected(detectedSubjects[0])
        : detectSubjectConstraint(allTitles);
      const hasExamSource = sources.some(s => s.sourceType === 'exam');
      const hasLectureSource = sources.some(s => s.sourceType === 'lecture');
      const hasMultipleChoice = input.questionTypes.includes('multiple_choice');
      const hasEssay = input.questionTypes.includes('essay');
      // 建構選擇題 Prompt
      let mcPrompt = '';
      if (hasMultipleChoice && input.questionCount > 0) {
        if (hasExamSource && !hasLectureSource) {
          mcPrompt = `你是一位專業的考試命題老師。請仔細分析下方提供的考古題，識別其中包含的所有題型，然後仿照原卷的題型比例，出 ${input.questionCount} 道新的選擇題。

[難度要求]${difficultyDesc}
${difficultyDistribution}
${subjectConstraint ? `
[科目範圍限制（非常重要）]
${subjectConstraint}
` : ''}
[考古題樣本（分析題型組合，仿照比例出新題）]
${combinedText.substring(0, 2000)}${combinedText.length > 2000 ? '\n...(節錄展示兩千字，實際出題時使用完整內容)'  : ''}`;
        } else {
          mcPrompt = `你是一位專業的考試命題老師。請以下方提供的教材知識為基礎，出 ${input.questionCount} 道四選一的選擇題。

[難度要求]${difficultyDesc}
${difficultyDistribution}
${subjectConstraint ? `
[科目範圍限制（非常重要）]
${subjectConstraint}
` : ''}
[知識來源（僅供命題參考，不可直接引用）]
${combinedText.substring(0, 2000)}${combinedText.length > 2000 ? '\n...(節錄展示兩千字，實際出題時使用完整內容)' : ''}`;
        }
      }
      // 建構申論題 Prompt
      let essayPrompt = '';
      if (hasEssay && input.essayCount > 0) {
        essayPrompt = `你是一位專業的考試命題老師。請以下方提供的考古題為基礎，出 ${input.essayCount} 道申論題。

${subjectConstraint ? `[科目範圍限制]
${subjectConstraint}
` : ''}
[考古題樣本]
${combinedText.substring(0, 2000)}${combinedText.length > 2000 ? '\n...(節錄展示兩千字，實際出題時使用完整內容)' : ''}`;
      }
      // 組合預覽資訊
      // 判斷科目來源：AI 偵測 > 標題 Regex 比對 > 完全無法偵測
      let subjectInfo: string;
      if (detectedSubjects.length > 0) {
        subjectInfo = `✅ AI 偵測科目：${detectedSubjects[0]}`;
      } else if (subjectConstraint) {
        // Regex 比對成功（從標題抓到科目關鍵字）
        const regexMatch = allTitles.match(/民法|刑法|行政法|憲法|商事法|民事訴訟法|刑事訴訟法|行政訴訟法|國際法|法學緒論|法學概要|會計學|審計學|成本會計|管理會計|政府會計|財務管理|經濟學|個體經濟|總體經濟|統計學|數學|微積分|線性代數|行政學|公共政策|政治學|社會學|社會政策|社會工作|心理學|教育學|國文|英文|作文|公文|中文|語文|歷史|地理|公民|物理|化學|生物|地球科學|資訊管理|電腦|程式|資料結構|計算機概論|土地法|地政|測量|土地利用|財稅法|稅務|租稅|關稅|財政學|企業管理|管理學|組織行為|人力資源|行銷學|生產管理|國際貿易|貿易實務|海關|勞工法|勞動法|勞工行政|社會保險|衛生行政|公共衛生|護理|醫學|藥學|放射/);
        const matchedSubject = regexMatch ? regexMatch[0] : '（從標題識別）';
        subjectInfo = `✅ 標題識別科目：${matchedSubject}（科目限制已套用）`;
      } else {
        subjectInfo = `⚠️ 無法識別科目（未套用科目限制，AI 將自由出題）`;
      }
      const systemPrompt = hasExamSource && !hasLectureSource
        ? '你是一位專業的考試命題老師。請先分析考古題中包含的題型組合，然後仿照原卷比例出新題。閱讀測驗型必須附引文；字形字音型要提供句子；成語型要提供情境；知識型直接考知識點。所有題目必須完全獨立。請嚴格按照 JSON 格式回傳結果。'
        : '你是一位專業的考試命題老師，能根據知識來源出高品質、完全獨立的選擇題。題目和解析中絕對不能出現「根據教材」、「依據本文」等字眼，學生不需要看過教材也能作答。請嚴格按照 JSON 格式回傳結果。';
      return {
        subjectInfo,
        systemPrompt,
        mcPrompt: mcPrompt || null,
        essayPrompt: essayPrompt || null,
        sourceCount: sources.length,
        sourceTitles: sources.map(s => s.title),
        detectedSubject: detectedSubjects[0] || null,
        subjectConstraint: subjectConstraint || null,
        hasSubjectConstraint: !!subjectConstraint,
      };
    }),

  // 偵測素材標題中的複合科目
  detectSubjectsFromTitle: adminProcedure
    .input(z.object({ sourceId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select({
        title: aiQuestionSources.title,
        detectedSubject: aiQuestionSources.detectedSubject,
      }).from(aiQuestionSources).where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      // 從標題中偵測複合科目
      const title = source.title;
      // 科目對照表（含別名，優先比對較長的字串避免誤判）
      const KNOWN_SUBJECTS = [
        '法學知識與英文','公民與英文','公共行政','行政法','行政學','公共政策','政府會計','財務管理',
        '資訊處理','政治學','經濟學','統計學','會計學','民法','刑法','憲法','廉政','法學知識',
        '國文','法律','英文','化學','物理','公民','政組','放射','統計','經濟','行政',
      ];

      // 策略1：先嘗試從標題的分隔符號直接拆分（最精準）
      // 例如「統計_經濟學」→ ['統計', '經濟學']，「民法、行政法」→ ['民法', '行政法']
      const separatorMatch = title.match(/[\-_、&+／/]/);
      if (separatorMatch) {
        // 找到分隔符，嘗試從分隔後的各段比對科目
        const parts = title.split(/[_、&+／/]/).map(s => s.trim()).filter(Boolean);
        const subjectsFromParts: string[] = [];
        for (const part of parts) {
          // 在每個分段中找科目
          for (const subject of KNOWN_SUBJECTS) {
            if (part.includes(subject) && !subjectsFromParts.includes(subject)) {
              subjectsFromParts.push(subject);
              break; // 每個分段只取一個科目
            }
          }
        }
        // 去除包含關係（如「法學知識與英文」包含「英文」）
        const filteredParts = subjectsFromParts.filter(s => !subjectsFromParts.some(other => other !== s && other.includes(s)));
        if (filteredParts.length > 1) {
          return { subjects: filteredParts, title, isComposite: true };
        }
      }

      // 策略2：從 AI 偵測結果拆分（如果有）
      if (source.detectedSubject) {
        const parts = source.detectedSubject.split(/[_、和&+/]/).map(s => s.trim()).filter(Boolean);
        if (parts.length > 1) return { subjects: parts, title, isComposite: true };
        return { subjects: [source.detectedSubject], title, isComposite: false };
      }

      // 策略3：從標題全文比對已知科目
      const foundSubjects: string[] = [];
      for (const subject of KNOWN_SUBJECTS) {
        if (title.includes(subject)) foundSubjects.push(subject);
      }
      // 去除包含關係（如「法學知識與英文」已包含「英文」）
      const filtered = foundSubjects.filter(s => !foundSubjects.some(other => other !== s && other.includes(s)));
      return {
        subjects: filtered.length > 0 ? filtered : (source.detectedSubject ? [source.detectedSubject] : []),
        title,
        isComposite: filtered.length > 1,
      };
    }),

  // 分科出題（複合科目分別出題再合併）
  splitSubjectGenerate: adminProcedure
    .input(z.object({
      sourceId: z.number(),
      subjectQuestions: z.array(z.object({
        subject: z.string(),
        questionCount: z.number().min(1).max(50),
        essayCount: z.number().min(0).max(10).default(0),
      })).min(1).max(5),
      difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
      pointCost: z.number().min(0).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const [source] = await db.select().from(aiQuestionSources)
        .where(eq(aiQuestionSources.id, input.sourceId)).limit(1);
      if (!source) throw new TRPCError({ code: 'NOT_FOUND', message: '素材不存在' });
      if (source.status !== 'ready') throw new TRPCError({ code: 'BAD_REQUEST', message: '素材尚未就緒' });
      const totalQ = input.subjectQuestions.reduce((sum, s) => sum + s.questionCount, 0);
      const totalE = input.subjectQuestions.reduce((sum, s) => sum + s.essayCount, 0);
      const subjectLabel = input.subjectQuestions.map(s => `${s.subject}(${s.questionCount}題)`).join('、');
      // 建立題庫記錄
      const result = await db.insert(aiGeneratedExams).values({
        title: source.title,
        description: `分科出題：${subjectLabel}`,
        category: source.category || null,
        customCategory: null,
        sourceIds: [input.sourceId],
        sourceTypes: [source.sourceType],
        selectedChapters: null,
        questionTypes: totalE > 0 ? ['multiple_choice', 'essay'] : ['multiple_choice'],
        totalQuestions: totalQ + totalE,
        difficulty: input.difficulty,
        pointCost: input.pointCost,
        essayPointCost: 0,
        examGroup: source.examGroup || 'all',
        essayIsPublic: 0,
        status: 'generating',
        isPublic: 0,
        generationPrompt: null,
        createdBy: ctx.user.id,
      });
      const examId = (result[0] as any).insertId;
      // 分科循序出題（每科各自套用專家角色 Prompt）
      (async () => {
        const db2 = await getDb();
        if (!db2) return;
        try {
          let allQuestions: any[] = [];
          for (const sq of input.subjectQuestions) {
            const subjectConstraint = buildSubjectConstraintFromDetected(sq.subject);
            const extractedText = source.extractedText || '';
            const MAX_TEXT = 8000;
            const text = extractedText.length > MAX_TEXT ? extractedText.substring(0, MAX_TEXT) + '\n...(內容已截斷)' : extractedText;
            const difficultyMap: Record<string, string> = {
              easy: '簡單（基礎概念、直接記憶型）',
              medium: '中等（理解應用型）',
              hard: '困難（分析推理型）',
              mixed: '混合（簡單、中等、困難各約三分之一）',
            };
            const diffLabel = difficultyMap[input.difficulty] || '混合';
            const systemPrompt = `你是一位專業的考試命題老師。請先分析考古題中包含的題型組合，依照原卷的題型比例出新題。閱讀測驗必須附引文；字形字音型要提供句子；成語詞語型要提供語境；知識型直接考知識點。所有題目必須完全獨立。請嚴格按照 JSON 格式回傳結果。`;
            const userPrompt = `你是一位專業的考試命題老師。請仔細分析下方提供的考古題，識別所有題型，然後仿照原卷的題型比例，出 ${sq.questionCount} 道新的選擇題。

[難度要求]${diffLabel}
${sq.questionCount > 3 ? `請生成 ${Math.round(sq.questionCount/3)} 題簡單、${Math.round(sq.questionCount/3)} 題中等、${sq.questionCount - 2*Math.round(sq.questionCount/3)} 題困難的題目。` : ''}

[科目範圍限制（非常重要）]
${subjectConstraint}

[考古題樣本（分析題型組合，仿照比例出新題）]
${text}

請嚴格按照 JSON 格式回傳，格式為：
{
  "questions": [
    {
      "type": "multiple_choice",
      "question": "題目內容",
      "options": ["選項A", "選項B", "選項C", "選項D"],
      "answer": "A",
      "explanation": "詳細解析",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
            const llmRes = await invokeLLM({
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              response_format: { type: 'json_object' },
            });
            const content = llmRes?.choices?.[0]?.message?.content || '{}';
            let parsed: any = {};
            try { parsed = JSON.parse(content); } catch { parsed = {}; }
            const questions: any[] = parsed.questions || [];
            // 給每題加上科目標記
            allQuestions.push(...questions.map((q: any) => ({ ...q, _subject: sq.subject })));
          }
          if (allQuestions.length === 0) {
            await db2.update(aiGeneratedExams).set({ status: 'error' as any, generationPrompt: '出題失敗：AI 未回傳任何題目' }).where(eq(aiGeneratedExams.id, examId));
            return;
          }
          // 寫入題目
          const insertValues = allQuestions.map((q: any, idx: number) => ({
            examId,
            questionType: (q.type === 'essay' ? 'essay' : 'multiple_choice') as any,
            questionText: q.question || '',
            options: q.options || null,
            correctAnswer: q.answer || null,
            explanation: q.explanation || null,
            difficulty: (q.difficulty || input.difficulty) as any,
            orderIndex: idx,
            metadata: q._subject ? JSON.stringify({ subject: q._subject }) : null,
          }));
          await db2.insert(aiGeneratedQuestions).values(insertValues);
          await db2.update(aiGeneratedExams).set({
            status: 'ready' as any,
            totalQuestions: allQuestions.length,
            generationPrompt: `分科出題：${subjectLabel}`,
          }).where(eq(aiGeneratedExams.id, examId));
        } catch (err: any) {
          await db2.update(aiGeneratedExams).set({ status: 'error' as any, generationPrompt: err.message }).where(eq(aiGeneratedExams.id, examId));
        }
      })();
      return {
        id: examId,
        success: true,
        title: source.title,
        subjectLabel,
        totalQuestions: totalQ + totalE,
        message: `分科出題已啟動（${subjectLabel}），共 ${totalQ + totalE} 題，請稍候後檢視結果`,
      };
    }),
  // 取得題庫品質報告（難度分布、科目分布、重複率）
  getQualityReport: adminProcedure
    .input(z.object({ examId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const questions = await db.select({
        question: aiGeneratedQuestions.question,
        difficulty: aiGeneratedQuestions.difficulty,
        questionType: aiGeneratedQuestions.questionType,
      }).from(aiGeneratedQuestions)
        .where(eq(aiGeneratedQuestions.examId, input.examId));
      const total = questions.length;
      if (total === 0) return { total: 0, difficultyDist: {}, typeDist: {}, duplicateCount: 0, duplicateRate: 0, subjectDist: {} };
      const difficultyDist: Record<string, number> = { easy: 0, medium: 0, hard: 0 };
      for (const q of questions) difficultyDist[q.difficulty] = (difficultyDist[q.difficulty] || 0) + 1;
      const typeDist: Record<string, number> = {};
      for (const q of questions) typeDist[q.questionType] = (typeDist[q.questionType] || 0) + 1;
      let duplicateCount = 0;
      const seen = new Set<string>();
      for (const q of questions) {
        const key = q.question.replace(/\s/g, '').slice(0, 30);
        if (seen.has(key)) duplicateCount++;
        else seen.add(key);
      }
      const subjectKeywords: Record<string, RegExp> = {
        '憲法': /憲法|基本權|基本權利|大法官|司法院|民主法治|五權分立|選舉|公民權利/,
        '民法': /民法|民事|債權|物權|所有權|家庭法|婚姻|繼承|法律行為|權利能力|民法第/,
        '刑法': /刑法|刑事|犯罪|刑罰|強盜|詐欺|貪背|殺人|竊盜|刑法第/,
        '行政法': /行政法|行政程序|行政處分|行政訴訟|行政強制|行政罰則|行政機關|行政法第/,
        '國文': /閱讀測驗|成語|字形|字音|注音|文學常識|詩詞|古文|白話文/,
        '英文': /英文|English|grammar|vocabulary|reading comprehension/i,
        '行政學': /行政學|組織理論|公共行政|行政管理|官僚體制/,
      };
      const subjectDist: Record<string, number> = {};
      for (const q of questions) {
        let matched = false;
        for (const [subj, regex] of Object.entries(subjectKeywords)) {
          if (regex.test(q.question)) {
            subjectDist[subj] = (subjectDist[subj] || 0) + 1;
            matched = true;
            break;
          }
        }
        if (!matched) subjectDist['其他'] = (subjectDist['其他'] || 0) + 1;
      }
      return { total, difficultyDist, typeDist, duplicateCount, duplicateRate: Math.round((duplicateCount / total) * 100), subjectDist };
    }),
});

// ==================== 題目管理（管理員） ====================
export const aiQuestionsRouter = router({
  // 取得題庫的所有題目
  listByExam: adminProcedure
    .input(z.object({ examId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return await db.select().from(aiGeneratedQuestions)
        .where(eq(aiGeneratedQuestions.examId, input.examId))
        .orderBy(asc(aiGeneratedQuestions.sortOrder));
    }),

  // 更新單一題目
  update: adminProcedure
    .input(z.object({
      id: z.number(),
      question: z.string().optional(),
      options: z.record(z.string()).optional(),
      correctAnswer: z.string().optional(),
      explanation: z.string().optional(),
      difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      const updateData: any = { isEdited: 1 };
      if (input.question !== undefined) updateData.question = input.question;
      if (input.options !== undefined) updateData.options = input.options;
      if (input.correctAnswer !== undefined) updateData.correctAnswer = input.correctAnswer;
      if (input.explanation !== undefined) updateData.explanation = input.explanation;
      if (input.difficulty !== undefined) updateData.difficulty = input.difficulty;
      await db.update(aiGeneratedQuestions).set(updateData).where(eq(aiGeneratedQuestions.id, input.id));
      return { success: true };
    }),

  // 刪除單一題目
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      await db.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.id, input.id));
      return { success: true };
    }),
});

// ==================== 學生端 ====================
export const aiStudentRouter = router({
  // 取得已發布的題庫列表
  listPublished: protectedProcedure
    .input(z.object({
      category: z.string().optional(),
      examGroup: z.string().optional(), // 考試類別篩選
      search: z.string().optional(),
      difficulty: z.string().optional(),
      freeOnly: z.boolean().optional(), // 免費題庫篩選
    }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return [];
      const conditions: any[] = [eq(aiGeneratedExams.isPublic, 1), eq(aiGeneratedExams.status, 'published')];
      if (input?.category) conditions.push(eq(aiGeneratedExams.category, input.category));
      // examGroup 篩選：數字代碼對應文字模糊比對
      if (input?.examGroup && input.examGroup !== 'all') {
        if (input.examGroup === 'all_explicit') {
          // 選擇「綜合」：只顯示 examGroup='all' 的題庫
          conditions.push(eq(aiGeneratedExams.examGroup, 'all'));
        } else if (input.examGroup === '3') {
          // 高普考試：含「高考」或「普考」
          conditions.push(or(
            like(aiGeneratedExams.examGroup, '%高考%'),
            like(aiGeneratedExams.examGroup, '%普考%')
          ));
        } else if (input.examGroup === '5') {
          // 初等考試：含「初等」
          conditions.push(like(aiGeneratedExams.examGroup, '%初等%'));
        } else if (input.examGroup === '6') {
          // 地方特考：含「地方特考」
          conditions.push(like(aiGeneratedExams.examGroup, '%地方特考%'));
        } else if (input.examGroup === '4') {
          // 其他特考：含「特考」但不含「地方特考」
          conditions.push(and(
            like(aiGeneratedExams.examGroup, '%特考%'),
            not(like(aiGeneratedExams.examGroup, '%地方特考%'))
          ));
        } else {
          // 直接比對（向下相容）
          conditions.push(eq(aiGeneratedExams.examGroup, input.examGroup));
        }
      }
      // 免費篩選：只顯示 pointCost=0 的題庫
      if (input?.freeOnly) conditions.push(eq(aiGeneratedExams.pointCost, 0));
      if (input?.difficulty && input.difficulty !== 'all') conditions.push(eq(aiGeneratedExams.difficulty, input.difficulty as any));
      if (input?.search) {
        const keyword = `%${input.search}%`;
        conditions.push(or(like(aiGeneratedExams.title, keyword), like(aiGeneratedExams.category, keyword)));
      }
      const exams = await db.select().from(aiGeneratedExams)
        .where(and(...conditions))
        .orderBy(desc(aiGeneratedExams.createdAt));
      // 取得每個題庫的題目數量
      const examIds = exams.map(e => e.id);
      if (examIds.length === 0) return [];
      const counts = await db.select({
        examId: aiGeneratedQuestions.examId,
        count: sql<number>`COUNT(*)`,
      }).from(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.examId, examIds))
        .groupBy(aiGeneratedQuestions.examId);
      const countMap = new Map(counts.map(c => [c.examId, c.count]));
      // 取得當前用戶對每個題庫的練習次數和已購買狀態
      const practiceStats = await db.select({
        examId: aiExamAttempts.examId,
        practiceCount: sql<number>`COUNT(*)`,
        // hasPaid 判斷：有任何完成紀錄即視為已購買（與 startPractice 的 alreadyPaid 邏輯一致）
        hasPaid: sql<number>`CASE WHEN COUNT(*) > 0 THEN 1 ELSE 0 END`,
      }).from(aiExamAttempts)
        .where(and(
          eq(aiExamAttempts.userId, ctx.user.id),
          eq(aiExamAttempts.status, 'completed'),
          inArray(aiExamAttempts.examId, examIds),
        ))
        .groupBy(aiExamAttempts.examId);
      const statsMap = new Map(practiceStats.map(s => [s.examId, s]));
      return exams.map(e => ({
        ...e,
        questionCount: countMap.get(e.id) || 0,
        practiceCount: statsMap.get(e.id)?.practiceCount || 0,
        hasPaid: (statsMap.get(e.id)?.hasPaid || 0) > 0,
      }));
    }),

  // 開始練習（取得題目，扣點）
  startPractice: protectedProcedure
    .input(z.object({
      examId: z.number(),
      questionCount: z.number().min(1).max(100).optional(), // undefined = 全部
      difficulty: z.enum(['easy', 'medium', 'hard', 'all']).default('all'),
      retryWrongOnly: z.boolean().optional(), // 只練錯題模式
      wrongQuestionIds: z.array(z.number()).optional(), // 指定錯題 ID
      practiceType: z.enum(['multiple_choice', 'essay']).optional(), // 題型篩選
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 取得題庫資訊
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(and(eq(aiGeneratedExams.id, input.examId), eq(aiGeneratedExams.isPublic, 1))).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在或未發布' });

      // 依難度計算點數
      let pointsRequired = 0;
      if (input.difficulty === 'easy') {
        pointsRequired = exam.pointCostEasy || exam.pointCost || 0;
      } else if (input.difficulty === 'medium') {
        pointsRequired = exam.pointCostMedium || exam.pointCost || 0;
      } else if (input.difficulty === 'hard') {
        pointsRequired = exam.pointCostHard || exam.pointCost || 0;
      } else {
        // 'all' 全部難度：取最高點數（保護性）
        pointsRequired = Math.max(exam.pointCostEasy || 0, exam.pointCostMedium || 0, exam.pointCostHard || 0, exam.pointCost || 0);
      }
      // 檢查是否已有付費紀錄（已付費則無限練習）
      let alreadyPaid = false;
      if (pointsRequired > 0) {
        const [prevAttempt] = await db.select({ id: aiExamAttempts.id })
          .from(aiExamAttempts)
          .where(and(
            eq(aiExamAttempts.userId, ctx.user.id),
            eq(aiExamAttempts.examId, input.examId),
            eq(aiExamAttempts.status, 'completed'),
          )).limit(1);
        alreadyPaid = !!prevAttempt;
      }

      // 取得題目
      let questions;
      if (input.retryWrongOnly && input.wrongQuestionIds && input.wrongQuestionIds.length > 0) {
        // 只練指定錯題
        questions = await db.select().from(aiGeneratedQuestions)
          .where(inArray(aiGeneratedQuestions.id, input.wrongQuestionIds))
          .orderBy(asc(aiGeneratedQuestions.sortOrder));
      } else {
        // 按難度、題型篩選
        const qConditions: any[] = [eq(aiGeneratedQuestions.examId, input.examId)];
        if (input.difficulty !== 'all') {
          qConditions.push(eq(aiGeneratedQuestions.difficulty, input.difficulty));
        }
        if (input.practiceType) {
          qConditions.push(eq(aiGeneratedQuestions.questionType, input.practiceType));
        } else {
          // 預設只取選擇題（後端相容）
          qConditions.push(eq(aiGeneratedQuestions.questionType, 'multiple_choice'));
        }
        questions = await db.select().from(aiGeneratedQuestions)
          .where(and(...qConditions))
          .orderBy(asc(aiGeneratedQuestions.sortOrder));
      }
      if (questions.length === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '沒有符合條件的題目' });
      }
      // 隨機取指定數量
      if (input.questionCount && input.questionCount < questions.length) {
        questions = shuffleArray(questions).slice(0, input.questionCount);
      }

      // 扣點（只在首次付費，且使用正確的 deductUserCredits 函數）
      let pointsSpent = 0;
      if (pointsRequired > 0 && !alreadyPaid) {
        const { deductUserCredits } = await import('../db');
        const success = await deductUserCredits(ctx.user.id, pointsRequired, 'extra_service', `智能題庫練習：${exam.title}`);
        if (!success) {
          throw new TRPCError({ code: 'FORBIDDEN', message: `點數不足，需要 ${pointsRequired} 點` });
        }
        pointsSpent = pointsRequired;
      }

      // 建立作答記錄
      const attemptResult = await db.insert(aiExamAttempts).values({
        userId: ctx.user.id,
        examId: input.examId,
        pointsSpent,
        totalQuestions: questions.length,
        correctCount: 0,
        score: 0,
        totalScore: questions.length,
        status: 'in_progress',
        answers: [],
      });
      const attemptId = (attemptResult[0] as any).insertId;
      // 回傳題目（隱藏正確答案）
      const questionsForStudent = questions.map(q => ({
        id: q.id,
        sortOrder: q.sortOrder,
        question: q.question,
        options: q.options as Record<string, string>,
        difficulty: q.difficulty,
      }));
      return {
        attemptId,
        examTitle: exam.title,
        questions: questionsForStudent,
        pointsSpent,
        alreadyPaid,
        practiceType: input.practiceType || 'multiple_choice',
      };
    }),

  // 提交答案
  submitAnswers: protectedProcedure
    .input(z.object({
      attemptId: z.number(),
      answers: z.array(z.object({
        questionId: z.number(),
        userAnswer: z.string(), // A/B/C/D
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 取得作答記錄
      const [attempt] = await db.select().from(aiExamAttempts)
        .where(and(eq(aiExamAttempts.id, input.attemptId), eq(aiExamAttempts.userId, ctx.user.id))).limit(1);
      if (!attempt) throw new TRPCError({ code: 'NOT_FOUND', message: '作答記錄不存在' });
      if (attempt.status !== 'in_progress') throw new TRPCError({ code: 'BAD_REQUEST', message: '此次練習已結束' });
      // 取得所有題目的正確答案
      const questionIds = input.answers.map(a => a.questionId);
      const questions = await db.select({
        id: aiGeneratedQuestions.id,
        correctAnswer: aiGeneratedQuestions.correctAnswer,
        explanation: aiGeneratedQuestions.explanation,
        question: aiGeneratedQuestions.question,
        options: aiGeneratedQuestions.options,
        difficulty: aiGeneratedQuestions.difficulty,
      }).from(aiGeneratedQuestions).where(inArray(aiGeneratedQuestions.id, questionIds));
      const questionMap = new Map(questions.map(q => [q.id, q]));
      // 計算分數
      let correctCount = 0;
      const detailedAnswers = input.answers.map(a => {
        const q = questionMap.get(a.questionId);
        const isCorrect = q ? q.correctAnswer?.toUpperCase() === a.userAnswer.toUpperCase() : false;
        if (isCorrect) correctCount++;
        return {
          questionId: a.questionId,
          userAnswer: a.userAnswer,
          correctAnswer: q?.correctAnswer || '',
          isCorrect,
          explanation: q?.explanation || '',
          question: q?.question || '',
          options: q?.options || {},
        };
      });
      const score = correctCount;
      const totalScore = input.answers.length;
      // 更新作答記錄
      await db.update(aiExamAttempts).set({
        status: 'completed',
        submittedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        correctCount,
        score,
        totalScore,
        answers: detailedAnswers,
      }).where(eq(aiExamAttempts.id, input.attemptId));
      return {
        attemptId: input.attemptId,
        correctCount,
        totalQuestions: totalScore,
        score,
        totalScore,
        percentage: Math.round((correctCount / totalScore) * 100),
        answers: detailedAnswers,
      };
    }),

  // 取得作答歷史
  getHistory: protectedProcedure
    .input(z.object({
      examId: z.number().optional(),
      limit: z.number().min(1).max(50).default(20),
      offset: z.number().min(0).default(0),
    }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { attempts: [], total: 0 };
      const conditions: any[] = [
        eq(aiExamAttempts.userId, ctx.user.id),
        eq(aiExamAttempts.status, 'completed'),
      ];
      if (input?.examId) conditions.push(eq(aiExamAttempts.examId, input.examId));
      const attempts = await db.select({
        id: aiExamAttempts.id,
        examId: aiExamAttempts.examId,
        pointsSpent: aiExamAttempts.pointsSpent,
        startedAt: aiExamAttempts.startedAt,
        submittedAt: aiExamAttempts.submittedAt,
        totalQuestions: aiExamAttempts.totalQuestions,
        correctCount: aiExamAttempts.correctCount,
        score: aiExamAttempts.score,
        totalScore: aiExamAttempts.totalScore,
        status: aiExamAttempts.status,
        examTitle: aiGeneratedExams.title,
        examCategory: aiGeneratedExams.category,
      }).from(aiExamAttempts)
        .leftJoin(aiGeneratedExams, eq(aiExamAttempts.examId, aiGeneratedExams.id))
        .where(and(...conditions))
        .orderBy(desc(aiExamAttempts.startedAt))
        .limit(input?.limit || 20)
        .offset(input?.offset || 0);
      return { attempts, total: attempts.length };
    }),

  // 取得單次作答詳情
  getAttemptDetail: protectedProcedure
    .input(z.object({ attemptId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'NOT_FOUND' });
      const [attempt] = await db.select().from(aiExamAttempts)
        .where(and(eq(aiExamAttempts.id, input.attemptId), eq(aiExamAttempts.userId, ctx.user.id))).limit(1);
      if (!attempt) throw new TRPCError({ code: 'NOT_FOUND' });
      const [exam] = await db.select({ title: aiGeneratedExams.title, category: aiGeneratedExams.category })
        .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, attempt.examId)).limit(1);
      return { ...attempt, examTitle: exam?.title || '', examCategory: exam?.category || '' };
    }),

  // 批次刪除練習記錄
  deleteAttempts: protectedProcedure
    .input(z.object({
      attemptIds: z.array(z.number()).min(1).max(100),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 只能刪除自己的記錄
      await db.delete(aiExamAttempts)
        .where(and(
          inArray(aiExamAttempts.id, input.attemptIds),
          eq(aiExamAttempts.userId, ctx.user.id),
        ));
      return { success: true, deletedCount: input.attemptIds.length };
    }),

  // 以題目為單位取得作答統計（用於題目歷史紀錄頁）
  getQuestionStats: protectedProcedure
    .input(z.object({ examId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { questions: [], examTitle: '' };
      // 取得題庫資訊
      const [exam] = await db.select({ title: aiGeneratedExams.title, category: aiGeneratedExams.category })
        .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, input.examId)).limit(1);
      if (!exam) return { questions: [], examTitle: '' };
      // 取得此題庫所有已完成的作答記錄（選擇題：totalQuestions > 1）
      const attempts = await db.select({
        id: aiExamAttempts.id,
        answers: aiExamAttempts.answers,
        submittedAt: aiExamAttempts.submittedAt,
      }).from(aiExamAttempts)
        .where(and(
          eq(aiExamAttempts.userId, ctx.user.id),
          eq(aiExamAttempts.examId, input.examId),
          eq(aiExamAttempts.status, 'completed'),
        ))
        .orderBy(desc(aiExamAttempts.startedAt));
      // 取得題庫所有題目
      const questions = await db.select({
        id: aiGeneratedQuestions.id,
        question: aiGeneratedQuestions.question,
        options: aiGeneratedQuestions.options,
        correctAnswer: aiGeneratedQuestions.correctAnswer,
        explanation: aiGeneratedQuestions.explanation,
        difficulty: aiGeneratedQuestions.difficulty,
        sortOrder: aiGeneratedQuestions.sortOrder,
      }).from(aiGeneratedQuestions)
        .where(and(
          eq(aiGeneratedQuestions.examId, input.examId),
          eq(aiGeneratedQuestions.questionType, 'multiple_choice'),
        ))
        .orderBy(aiGeneratedQuestions.sortOrder);
      // 以題目 ID 為 key，統計每題的作答歷史
      const statsMap = new Map<number, {
        questionId: number;
        correctCount: number;
        wrongCount: number;
        lastAnsweredAt: string | null;
        lastIsCorrect: boolean | null;
        history: { isCorrect: boolean; userAnswer: string; submittedAt: string }[];
      }>();
      for (const q of questions) {
        statsMap.set(q.id, { questionId: q.id, correctCount: 0, wrongCount: 0, lastAnsweredAt: null, lastIsCorrect: null, history: [] });
      }
      // 從所有 attempt 的 answers 中統計
      for (const attempt of attempts) {
        const answers = Array.isArray(attempt.answers) ? attempt.answers as any[] : [];
        for (const ans of answers) {
          if (!statsMap.has(ans.questionId)) continue;
          const stat = statsMap.get(ans.questionId)!;
          if (ans.isCorrect) stat.correctCount++; else stat.wrongCount++;
          stat.history.push({ isCorrect: ans.isCorrect, userAnswer: ans.userAnswer, submittedAt: attempt.submittedAt || '' });
          if (!stat.lastAnsweredAt || (attempt.submittedAt && attempt.submittedAt > stat.lastAnsweredAt)) {
            stat.lastAnsweredAt = attempt.submittedAt || null;
            stat.lastIsCorrect = ans.isCorrect;
          }
        }
      }
      return {
        examTitle: exam.title,
        examCategory: exam.category,
        questions: questions.map(q => ({
          ...q,
          options: (q.options && typeof q.options === 'object') ? q.options : { A: '', B: '', C: '', D: '' },
          stats: statsMap.get(q.id) || { questionId: q.id, correctCount: 0, wrongCount: 0, lastAnsweredAt: null, lastIsCorrect: null, history: [] },
        })),
      };
    }),

  // 取得題庫申論題列表（學生端）
  listEssayQuestions: protectedProcedure
    .input(z.object({
      examId: z.number(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 確認題庫已發布
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(and(eq(aiGeneratedExams.id, input.examId), eq(aiGeneratedExams.isPublic, 1))).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在或未發布' });
      // 取得所有申論題
      const questions = await db.select({
        id: aiGeneratedQuestions.id,
        question: aiGeneratedQuestions.question,
        difficulty: aiGeneratedQuestions.difficulty,
        sortOrder: aiGeneratedQuestions.sortOrder,
      }).from(aiGeneratedQuestions)
        .where(and(
          eq(aiGeneratedQuestions.examId, input.examId),
          eq(aiGeneratedQuestions.questionType, 'essay'),
        ))
        .orderBy(asc(aiGeneratedQuestions.sortOrder));
      // 查詢已完成的作答記錄（取得 answers 和分數）
      const completedAttempts = await db.select({
        id: aiExamAttempts.id,
        answers: aiExamAttempts.answers,
        score: aiExamAttempts.score,
        submittedAt: aiExamAttempts.submittedAt,
      })
        .from(aiExamAttempts)
        .where(and(
          eq(aiExamAttempts.userId, ctx.user.id),
          eq(aiExamAttempts.examId, input.examId),
          eq(aiExamAttempts.status, 'completed'),
        ))
        .orderBy(desc(aiExamAttempts.submittedAt));
      // 查詢進行中且已扣點的記錄（已付費但尚未完成作答）
      const inProgressPaid = await db.select({ id: aiExamAttempts.id })
        .from(aiExamAttempts)
        .where(and(
          eq(aiExamAttempts.userId, ctx.user.id),
          eq(aiExamAttempts.examId, input.examId),
          eq(aiExamAttempts.status, 'in_progress'),
          sql`${aiExamAttempts.pointsSpent} > 0`,
        ));
      // 將已完成的作答建立每題的最新一次記錄 Map
      const questionResultMap = new Map<number, {
        score: number;
        feedback: string;
        userAnswer: string;
        modelAnswer: string;
        gradedAt: string;
      }>();
      for (const attempt of completedAttempts) {
        const answers = Array.isArray(attempt.answers) ? attempt.answers as any[] : [];
        for (const ans of answers) {
          if (ans.questionId && !questionResultMap.has(ans.questionId)) {
            // 第一筆即是最新的（已由 submittedAt desc 排序）
            questionResultMap.set(ans.questionId, {
              score: ans.score ?? 0,
              feedback: ans.feedback ?? '',
              userAnswer: ans.userAnswer ?? '',
              modelAnswer: ans.modelAnswer ?? '',
              gradedAt: ans.gradedAt ?? attempt.submittedAt ?? '',
            });
          }
        }
      }
      // 將已付費的 questionId 對映為 Set
      const paidQuestionIds = new Set(questionResultMap.keys());
      // 若有 in_progress 且已扣點，視為所有題已付費（因為對應單一 attempt）
      const hasInProgressPaid = inProgressPaid.length > 0;
      // 回傳題目列表，包含已付費狀態、點數資訊和作答結果
      return {
        examId: exam.id,
        examTitle: exam.title,
        essayPointCost: exam.essayPointCost || 0,
        questions: questions.map(q => ({
          ...q,
          hasPaid: paidQuestionIds.has(q.id) || hasInProgressPaid,
          pointCost: exam.essayPointCost || 0,
          lastResult: questionResultMap.get(q.id) || null,
        })),
      };
    }),

  // 開始單題申論練習（單題扣點）
  startEssayQuestion: protectedProcedure
    .input(z.object({
      examId: z.number(),
      questionId: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 確認題庫已發布
      const [exam] = await db.select().from(aiGeneratedExams)
        .where(and(eq(aiGeneratedExams.id, input.examId), eq(aiGeneratedExams.isPublic, 1))).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '題庫不存在或未發布' });
      // 確認題目存在
      const [question] = await db.select().from(aiGeneratedQuestions)
        .where(and(
          eq(aiGeneratedQuestions.id, input.questionId),
          eq(aiGeneratedQuestions.examId, input.examId),
          eq(aiGeneratedQuestions.questionType, 'essay'),
        )).limit(1);
      if (!question) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在' });
      // 計算點數
      const pointsRequired = exam.essayPointCost || 0;
      // 檢查是否已對此題付費
      // 判斷邏輯：
      // 1. 有 completed 且 answers 包含此 questionId → 已完成付費
      // 2. 有 in_progress 且 pointsSpent > 0 → 已扣點但尚未完成作答，不重複扣
      let alreadyPaid = false;
      if (pointsRequired > 0) {
        // 檢查已完成的作答記錄
        const completedAttempts = await db.select({ id: aiExamAttempts.id, answers: aiExamAttempts.answers })
          .from(aiExamAttempts)
          .where(and(
            eq(aiExamAttempts.userId, ctx.user.id),
            eq(aiExamAttempts.examId, input.examId),
            eq(aiExamAttempts.status, 'completed'),
          ));
        const paidInCompleted = completedAttempts.some(a => {
          const answers = Array.isArray(a.answers) ? a.answers : [];
          return answers.some((ans: any) => ans.questionId === input.questionId);
        });
        // 檢查進行中的作答記錄（已扣點但尚未完成）
        const inProgressAttempts = await db.select({ id: aiExamAttempts.id, pointsSpent: aiExamAttempts.pointsSpent })
          .from(aiExamAttempts)
          .where(and(
            eq(aiExamAttempts.userId, ctx.user.id),
            eq(aiExamAttempts.examId, input.examId),
            eq(aiExamAttempts.status, 'in_progress'),
            sql`${aiExamAttempts.pointsSpent} > 0`,
          ));
        alreadyPaid = paidInCompleted || inProgressAttempts.length > 0;
      }
      // 扣點（只在首次付費）
      let pointsSpent = 0;
      if (pointsRequired > 0 && !alreadyPaid) {
        const { deductUserCredits } = await import('../db');
        const success = await deductUserCredits(ctx.user.id, pointsRequired, 'extra_service', `申論題練習：${exam.title} - 第${question.sortOrder || 1}題`);
        if (!success) {
          throw new TRPCError({ code: 'FORBIDDEN', message: `點數不足，需要 ${pointsRequired} 點` });
        }
        pointsSpent = pointsRequired;
      }
      // 建立作答記錄（單題）
      const attemptResult = await db.insert(aiExamAttempts).values({
        userId: ctx.user.id,
        examId: input.examId,
        pointsSpent,
        totalQuestions: 1,
        correctCount: 0,
        score: 0,
        totalScore: 10,
        status: 'in_progress',
        answers: [],
      });
      const attemptId = (attemptResult[0] as any).insertId;
      // 查詢上次已完成的批改結果
      let lastResult: { score: number; feedback: string; modelAnswer: string; userAnswer: string; gradedAt: string } | null = null;
      const completedWithAnswer = await db.select({ id: aiExamAttempts.id, answers: aiExamAttempts.answers })
        .from(aiExamAttempts)
        .where(and(
          eq(aiExamAttempts.userId, ctx.user.id),
          eq(aiExamAttempts.examId, input.examId),
          eq(aiExamAttempts.status, 'completed'),
        ))
        .orderBy(sql`${aiExamAttempts.id} DESC`)
        .limit(10);
      for (const a of completedWithAnswer) {
        const answers = Array.isArray(a.answers) ? a.answers as any[] : [];
        const found = answers.find((ans: any) => ans.questionId === input.questionId);
        if (found) {
          lastResult = {
            score: found.score,
            feedback: found.feedback,
            modelAnswer: found.modelAnswer,
            userAnswer: found.userAnswer || '',
            gradedAt: found.gradedAt || '',
          };
          break;
        }
      }
      return {
        attemptId,
        examTitle: exam.title,
        question: {
          id: question.id,
          question: question.question,
          difficulty: question.difficulty,
          sortOrder: question.sortOrder,
        },
        pointsSpent,
        alreadyPaid,
        lastResult,
      };
    }),

  // AI 批改申論題
  gradeEssay: protectedProcedure
    .input(z.object({
      attemptId: z.number(),
      questionId: z.number(),
      userAnswer: z.string().max(5000).default(''),
      imageUrls: z.array(z.string().url()).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR' });
      // 驗證作答記錄屬於該用戶
      const [attempt] = await db.select().from(aiExamAttempts)
        .where(and(eq(aiExamAttempts.id, input.attemptId), eq(aiExamAttempts.userId, ctx.user.id))).limit(1);
      if (!attempt) throw new TRPCError({ code: 'NOT_FOUND', message: '作答記錄不存在' });
      // 驗證至少有文字或圖片
      if (!input.userAnswer.trim() && (!input.imageUrls || input.imageUrls.length === 0)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '請輸入作答文字或上傳手寫圖片' });
      }
      // 取得題目
      const [question] = await db.select().from(aiGeneratedQuestions)
        .where(eq(aiGeneratedQuestions.id, input.questionId)).limit(1);
      if (!question) throw new TRPCError({ code: 'NOT_FOUND', message: '題目不存在' });
      if (question.questionType !== 'essay') throw new TRPCError({ code: 'BAD_REQUEST', message: '此題不是申論題' });
      // 建立 user message content（支援圖片）
      const hasImages = input.imageUrls && input.imageUrls.length > 0;
      const baseInstruction = `題目：${question.question}

${question.explanation ? `出題註解（批改參考）：${question.explanation}\n\n` : ''}請根據上述題目和學生作答進行嚴格批改。請輸出 JSON：{ "score": <0-10整數>, "feedback": "<詳細批改意見，包括得分要點和失分原因>", "modelAnswer": "<完整參考答案>" }`;
      const userContent: any = hasImages
        ? [
            { type: 'text', text: `${baseInstruction}

學生作答（文字）：${input.userAnswer || '（無文字，請辨識下方手寫圖片中的內容作為作答進行批改）'}

學生手寫圖片（請仔細辨識圖片中的全部文字）：` },
            ...input.imageUrls!.map(url => ({ type: 'image_url', image_url: { url, detail: 'high' } })),
          ]
        : `${baseInstruction}

學生作答：${input.userAnswer}`;
      // 呼叫 LLM 批改
      const response = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: `你是一位国家考試專業批改老師，專門批改台灣公務員、律師、社工、考試等總合考試的申論題。

批改原則：
1. 「嚴格、公正」是最高原則。學生作答錯誤就是錯誤，不能因為「小錯」或「大致正確」而給高分。
2. 學生作答内容不完整、漏提要點、概念混淡、論述不清晰，均應具體指出並扣分。
3. 學生作答內容完全錯誤或與題目無關，應給不及格分（不足 6 分）。
4. 满分（8-10）應有完整正確的法条引用、正確的法律概念、清晰的論述結構。
5. 中等分（6-7）為正確提到主要概念但論述不完整或漏掉少數要點。
6. 低分（2-5）為主要概念錯誤、論述混亂、內容少且不準確。
7. 不及格（0-1）為完全空白、內容完全與題目無關、或僅有無意義內容。

圖片辨識要求：
- 若學生提供手寫圖片，請仔細辨識圖片中的全部文字內容，包括手寫字跡、圖表、公式等，再進行批改。
- 若圖片不清晰無法辨識，請在 feedback 中說明。

輸出格式：必須輸出有效 JSON，不得添加其他文字。`,
          },
          {
            role: 'user',
            content: userContent,
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'essay_grading',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                score: { type: 'integer', description: '分數 0-10' },
                feedback: { type: 'string', description: '批改意見' },
                modelAnswer: { type: 'string', description: '參考答案' },
              },
              required: ['score', 'feedback', 'modelAnswer'],
              additionalProperties: false,
            },
          },
        },
      });
      const content = response.choices[0]?.message?.content;
      let result: { score: number; feedback: string; modelAnswer: string };
      try {
        result = typeof content === 'string' ? JSON.parse(content) : content;
      } catch {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 批改失敗，請稍後再試' });
      }
      // 儲存批改結果到 attempt（answers 欄位），並標記為 completed
      const existingAnswers = Array.isArray(attempt.answers) ? attempt.answers as any[] : [];
      // 移除同一題的舊記錄（若有重複批改）
      const filteredAnswers = existingAnswers.filter((a: any) => a.questionId !== input.questionId);
      const newAnswer = {
        questionId: input.questionId,
        questionText: question.question,
        userAnswer: input.userAnswer,
        score: result.score,
        feedback: result.feedback,
        modelAnswer: result.modelAnswer,
        gradedAt: new Date().toISOString(),
      };
      await db.update(aiExamAttempts)
        .set({
          answers: [...filteredAnswers, newAnswer],
          status: 'completed',
          submittedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
          score: result.score,
          totalScore: 10,
          correctCount: result.score >= 6 ? 1 : 0,
        })
        .where(eq(aiExamAttempts.id, input.attemptId));
      return {
        questionId: input.questionId,
        score: result.score,
        feedback: result.feedback,
        modelAnswer: result.modelAnswer,
      };
    }),

  // 取得申論題歷史紀錄
  getEssayHistory: protectedProcedure
    .input(z.object({
      examId: z.number().optional(),
      limit: z.number().min(1).max(50).default(20),
      offset: z.number().min(0).default(0),
    }).optional())
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { attempts: [], total: 0 };
      const conditions: any[] = [
        eq(aiExamAttempts.userId, ctx.user.id),
        eq(aiExamAttempts.status, 'completed'),
        eq(aiExamAttempts.totalQuestions, 1), // 申論題是單題作答
      ];
      if (input?.examId) conditions.push(eq(aiExamAttempts.examId, input.examId));
      const attempts = await db.select({
        id: aiExamAttempts.id,
        examId: aiExamAttempts.examId,
        pointsSpent: aiExamAttempts.pointsSpent,
        startedAt: aiExamAttempts.startedAt,
        submittedAt: aiExamAttempts.submittedAt,
        score: aiExamAttempts.score,
        totalScore: aiExamAttempts.totalScore,
        answers: aiExamAttempts.answers,
        examTitle: aiGeneratedExams.title,
        examCategory: aiGeneratedExams.category,
      }).from(aiExamAttempts)
        .leftJoin(aiGeneratedExams, eq(aiExamAttempts.examId, aiGeneratedExams.id))
        .where(and(...conditions))
        .orderBy(desc(aiExamAttempts.startedAt))
        .limit(input?.limit || 20)
        .offset(input?.offset || 0);
      // 過濾：只回傳 answers 中有 feedback 欄位的（確認是申論題批改記錄）
      const essayAttempts = attempts.filter(a => {
        const ans = Array.isArray(a.answers) ? a.answers as any[] : [];
        return ans.length > 0 && ans[0]?.feedback;
      });
      return { attempts: essayAttempts, total: essayAttempts.length };
    }),

  // 從智能題庫將申論題匯入到申論題管理
  importEssayToManagement: adminProcedure
    .input(z.object({
      examId: z.number(), // 智能題庫 ID
    }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連接失敗' });

      // 取得題庫資訊
      const [exam] = await db.select().from(aiGeneratedExams).where(eq(aiGeneratedExams.id, input.examId)).limit(1);
      if (!exam) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到題庫' });

      // 取得該題庫中所有申論題（questionType='essay'）
      const essayQuestions = await db.select()
        .from(aiGeneratedQuestions)
        .where(and(
          eq(aiGeneratedQuestions.examId, input.examId),
          eq(aiGeneratedQuestions.questionType, 'essay'),
        ))
        .orderBy(asc(aiGeneratedQuestions.sortOrder));

      if (essayQuestions.length === 0) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: '該題庫中沒有申論題' });
      }

      // 將申論題存入 qaCache（申論題管理頁面的資料來源）
      let importedCount = 0;
      let skippedCount = 0;

      for (const q of essayQuestions) {
        const questionText = q.question?.trim();
        const answerText = (q.explanation?.trim() || q.correctAnswer?.trim() || '（尚未提供解答）');

        if (!questionText) { skippedCount++; continue; }

        try {
          // 先檢查是否已存在
          const existing = await db.select({ id: qaCache.id }).from(qaCache)
            .where(and(eq(qaCache.question, questionText), eq(qaCache.category, 'exam')))
            .limit(1);
          if (existing.length > 0) { skippedCount++; continue; }

          // 直接 insert 確保欄位正確
          await db.insert(qaCache).values({
            question: questionText,
            answer: answerText,
            category: 'exam' as any,
            source: 'featured' as any,
            subject: exam.category || null,
            qualityScore: 3,
            hitCount: 0,
            tokensSaved: 0,
          });
          importedCount++;
        } catch (e: any) {
          console.error('[importEssayToManagement] insert 失敗:', e.message);
          skippedCount++;
        }
      }

      return {
        success: true,
        importedCount,
        skippedCount,
        message: `成功匯入 ${importedCount} 題申論題到申論題管理`,
      };
    }),

  // ── 針對特定題目進行 AI 追問 ──────────────────────────────────────────
  chatAboutQuestion: protectedProcedure
    .input(z.object({
      // 題目上下文
      question: z.string(),
      options: z.record(z.string()).optional().nullable(),
      correctAnswer: z.string().optional().nullable(),
      explanation: z.string().optional().nullable(),
      userAnswer: z.string().optional().nullable(),
      isCorrect: z.boolean().optional().nullable(),
      // 對話歷史（前幾輪）
      messages: z.array(z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })),
      // 本次用戶提問
      userMessage: z.string().min(1).max(1000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連接失敗' });
      // 扣點（1點）
      const [userRow] = await db.select({ credits: users.credits }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
      if (!userRow || (userRow.credits ?? 0) < 1) {
        throw new TRPCError({ code: 'FORBIDDEN', message: '點數不足，請先儲值' });
      }
      await db.update(users).set({ credits: (userRow.credits ?? 0) - 1 }).where(eq(users.id, ctx.user.id));

      // 組建題目上下文
      const optionsText = input.options
        ? Object.entries(input.options).sort(([a], [b]) => a.localeCompare(b))
            .map(([k, v]) => `  ${k}. ${v}`).join('\n')
        : '';
      const contextLines: string[] = [`【題目】${input.question}`];
      if (optionsText) contextLines.push(`【選項】\n${optionsText}`);
      if (input.correctAnswer) contextLines.push(`【正確答案】${input.correctAnswer}`);
      if (input.userAnswer) contextLines.push(`【學生作答】${input.userAnswer}（${input.isCorrect ? '答對' : '答錯'}）`);
      if (input.explanation) contextLines.push(`【官方解析】${input.explanation}`);
      const questionContext = contextLines.join('\n');

      const systemPrompt = `你是一位專業的考試輔導老師，正在幫助學生理解以下考題。
請根據題目內容、選項和解析，清楚回答學生的問題。
回答要有條理，適時舉例說明，幫助學生真正理解。

${questionContext}`;

      const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
        { role: 'system', content: systemPrompt },
        ...input.messages.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
        { role: 'user', content: input.userMessage },
      ];

      const response = await invokeLLM({ messages });
      const answer = response.choices?.[0]?.message?.content || '抱歉，無法取得回答，請稍後再試。';
      return { answer };
    }),
});
// ==================== 輔助函數 =====================

// 打亂陣列
function shuffleArray<T>(arr: T[]): T[] {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// 帶重試的 LLM 呼叫（指數退避）
async function invokeLLMWithRetry(
  params: Parameters<typeof invokeLLM>[0],
  maxRetries = 3,
  baseDelayMs = 2000
): Promise<ReturnType<typeof invokeLLM> extends Promise<infer T> ? T : never> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await invokeLLM(params) as any;
    } catch (err: any) {
      lastError = err;
      const isRetryable = err?.message?.includes('500') || err?.message?.includes('upstream') ||
        err?.message?.includes('503') || err?.message?.includes('timeout') ||
        err?.message?.includes('rate limit') || err?.message?.includes('429');
      if (!isRetryable || attempt >= maxRetries) throw err;
      const delay = baseDelayMs * Math.pow(2, attempt); // 2s, 4s, 8s
      console.warn(`[LLM] 呼叫失敗（第 ${attempt + 1} 次），${delay}ms 後重試...`, err?.message);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastError;
}

// 背景處理素材（解析文字）
// 使用 pdftotext 本地解析 PDF（支援分段解析，防止超大 PDF 記憶體溢位）
async function extractPdfWithPdftotext(
  fileUrl: string,
  onProgress?: (step: string) => Promise<void>
): Promise<string> {
  const tmpFile = join(tmpdir(), `pdf_${Date.now()}_${Math.random().toString(36).slice(2)}.pdf`);
  try {
    // 下載 PDF
    if (onProgress) await onProgress('下載 PDF 文件...');
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error(`下載 PDF 失敗: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(tmpFile, buf);

    // 取得 PDF 總頁數
    const totalPages = await new Promise<number>((resolve) => {
      execFile('pdfinfo', [tmpFile], { maxBuffer: 1024 * 1024 }, (err, stdout) => {
        if (err) { resolve(0); return; }
        const match = stdout.match(/Pages:\s*(\d+)/);
        resolve(match ? parseInt(match[1], 10) : 0);
      });
    });

    const PAGES_PER_CHUNK = 50; // 每段 50 頁，避免記憶體問題
    const chunks: string[] = [];
    const { readFileSync } = await import('fs');

    if (totalPages > PAGES_PER_CHUNK) {
      // 大型 PDF：分段解析
      const totalChunks = Math.ceil(totalPages / PAGES_PER_CHUNK);
      if (onProgress) await onProgress(`PDF 共 ${totalPages} 頁，分 ${totalChunks} 段解析...`);
      for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
        const firstPage = chunkIdx * PAGES_PER_CHUNK + 1;
        const lastPage = Math.min((chunkIdx + 1) * PAGES_PER_CHUNK, totalPages);
        const chunkTxtFile = tmpFile.replace('.pdf', `_chunk${chunkIdx}.txt`);
        if (onProgress) await onProgress(`解析第 ${chunkIdx + 1}/${totalChunks} 段（第 ${firstPage}-${lastPage} 頁）...`);
        try {
          await new Promise<void>((resolve, reject) => {
            execFile(
              'pdftotext',
              ['-enc', 'UTF-8', '-f', String(firstPage), '-l', String(lastPage), tmpFile, chunkTxtFile],
              { maxBuffer: 100 * 1024 * 1024 },
              (err) => { if (err) reject(err); else resolve(); }
            );
          });
          chunks.push(readFileSync(chunkTxtFile, 'utf-8'));
        } finally {
          try { unlinkSync(chunkTxtFile); } catch {}
        }
      }
    } else {
      // 小型 PDF：一次解析
      const txtFile = tmpFile.replace('.pdf', '.txt');
      if (onProgress) await onProgress('提取 PDF 文字中...');
      try {
        await new Promise<void>((resolve, reject) => {
          execFile('pdftotext', ['-enc', 'UTF-8', tmpFile, txtFile], { maxBuffer: 100 * 1024 * 1024 }, (err) => {
            if (err) reject(err); else resolve();
          });
        });
        chunks.push(readFileSync(txtFile, 'utf-8'));
      } finally {
        try { unlinkSync(txtFile); } catch {}
      }
    }

    return chunks.join('\n\n');
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

async function processSourceAsync(sourceId: number, fileUrl: string, fileType: string) {
  // 檢查全域停止旗標
  if (globalStopParsingFlag) {
    console.log(`[processSourceAsync] 素材 ${sourceId} 被停止旗標中斷，跳過`);
    return;
  }
  const db = await getDb();
  if (!db) return;

  // 輔助函數：更新解析進度
  const updateStep = async (step: string) => {
    try {
      await db.update(aiQuestionSources).set({ processingStep: step }).where(eq(aiQuestionSources.id, sourceId));
    } catch (e) { /* 進度更新失敗不影響主流程 */ }
  };

  try {
    // 記錄解析開始時間
    await db.update(aiQuestionSources).set({
      processingStep: '下載文件中...',
      processingStartedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
    }).where(eq(aiQuestionSources.id, sourceId));

    let extractedText = '';
    if (fileType === 'pdf') {
      // 優先用 pdftotext 本地解析（支援任意頁數）
      try {
        console.log(`[processSourceAsync] 素材 ${sourceId} 使用 pdftotext 解析...`);
        await updateStep('提取 PDF 文字中...');
        extractedText = await extractPdfWithPdftotext(fileUrl, updateStep);
        console.log(`[processSourceAsync] 素材 ${sourceId} pdftotext 解析完成，字數: ${extractedText.length}`);
      } catch (pdfErr: any) {
        // pdftotext 失敗（如揃揃型 PDF），改用 LLM file_url 作為備援
        console.warn(`[processSourceAsync] 素材 ${sourceId} pdftotext 失敗，改用 LLM 解析:`, pdfErr.message);
        // 再次檢查旗標（pdftotext 已耗時，防止在等待期間已停止）
        if (globalStopParsingFlag) {
          console.log(`[processSourceAsync] 素材 ${sourceId} 在 pdftotext 失敗後被停止旗標中斷`);
          return;
        }
        // 揃揃型 PDF：先嘗試取得頁數，再分段送 LLM
        await updateStep('AI 辨識揃揃型 PDF...');
        // 嘗試下載 PDF 以取得頁數
        let scanTotalPages = 0;
        try {
          const scanTmpFile = join(tmpdir(), `scan_${Date.now()}.pdf`);
          try {
            const scanRes = await fetch(fileUrl);
            if (scanRes.ok) {
              writeFileSync(scanTmpFile, Buffer.from(await scanRes.arrayBuffer()));
              scanTotalPages = await new Promise<number>((resolve) => {
                execFile('pdfinfo', [scanTmpFile], { maxBuffer: 1024 * 1024 }, (err, stdout) => {
                  const match = stdout?.match(/Pages:\s*(\d+)/);
                  resolve(match ? parseInt(match[1], 10) : 0);
                });
              });
            }
          } finally {
            try { unlinkSync(scanTmpFile); } catch {}
          }
        } catch { /* 頁數取得失敗，繼續不分段 */ }

        const SCAN_PAGES_PER_CHUNK = 30; // 揃揃型 PDF 每段 30 頁（圖片轉文字 token 較多）
        if (scanTotalPages > SCAN_PAGES_PER_CHUNK) {
          // 大型揃揃型 PDF：分段送 LLM
          const totalChunks = Math.ceil(scanTotalPages / SCAN_PAGES_PER_CHUNK);
          await updateStep(`揃揃型 PDF 共 ${scanTotalPages} 頁，分 ${totalChunks} 段 AI 辨識...`);
          const scanChunks: string[] = [];
          for (let ci = 0; ci < totalChunks; ci++) {
            if (globalStopParsingFlag) break;
            const fp = ci * SCAN_PAGES_PER_CHUNK + 1;
            const lp = Math.min((ci + 1) * SCAN_PAGES_PER_CHUNK, scanTotalPages);
            await updateStep(`AI 辨識第 ${ci + 1}/${totalChunks} 段（第 ${fp}-${lp} 頁）...`);
            try {
              const chunkResp = await invokeLLMWithRetry({
                messages: [
                  {
                    role: 'user',
                    content: [
                      {
                        type: 'file_url',
                        file_url: { url: `${fileUrl}#page=${fp}-${lp}`, mime_type: 'application/pdf' },
                      },
                      {
                        type: 'text',
                        text: `請將這份 PDF 第 ${fp} 頁到第 ${lp} 頁的所有文字內容完整提取出來，保持原始格式，不要添加任何解釋或評論。`,
                      },
                    ],
                  },
                ],
              });
              scanChunks.push(chunkResp.choices?.[0]?.message?.content as string || '');
            } catch (chunkErr: any) {
              console.warn(`[processSourceAsync] 第 ${ci + 1} 段揃揃型解析失敗:`, chunkErr.message);
              scanChunks.push(`[第 ${fp}-${lp} 頁解析失敗]`);
            }
          }
          extractedText = scanChunks.join('\n\n');
        } else {
          // 小型揃揃型 PDF：一次送 LLM
          const response = await invokeLLMWithRetry({
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'file_url',
                    file_url: { url: fileUrl, mime_type: 'application/pdf' },
                  },
                  {
                    type: 'text',
                    text: '請將這份 PDF 文件的所有文字內容完整提取出來，保持原始格式，不要添加任何解釋或評論。',
                  },
                ],
              },
            ],
          });
          extractedText = response.choices?.[0]?.message?.content as string || '';
        }
      }
    } else if (fileType === 'word') {
      // Word 文件：先用 LibreOffice 轉成 PDF，再走 PDF 解析流程
      try {
        await updateStep('下載 Word 文件中...');
        const wordRes = await fetch(fileUrl);
        if (!wordRes.ok) throw new Error(`下載 Word 失敗: ${wordRes.status}`);
        const wordBuffer = Buffer.from(await wordRes.arrayBuffer());
        const fileName = fileUrl.split('/').pop() || 'document.docx';
        await updateStep('Word 轉換 PDF 中（LibreOffice）...');
        const pdfBuffer = await convertWordToPdf(wordBuffer, fileName);
        console.log(`[processSourceAsync] 素材 ${sourceId} Word 轉 PDF 成功，PDF 大小: ${pdfBuffer.length} bytes`);
        // 將轉換後的 PDF 也上傳到 S3（方便後續預覽）
        const pdfKey = `ai-question-sources/${sourceId}_converted_${Date.now()}.pdf`;
        const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, 'application/pdf');
        await db.update(aiQuestionSources).set({ 
          fileUrl: pdfUrl, 
          fileKey: pdfKey,
          fileType: 'pdf',
        }).where(eq(aiQuestionSources.id, sourceId));
        // 用 pdftotext 解析轉換後的 PDF
        await updateStep('提取 PDF 文字中（Word 轉換版）...');
        try {
          extractedText = await extractPdfWithPdftotext(pdfUrl, updateStep);
        } catch (pdfErr: any) {
          console.warn(`[processSourceAsync] 素材 ${sourceId} Word 轉 PDF 後 pdftotext 失敗，改用 LLM:`, pdfErr.message);
          await updateStep('AI 辨識 Word 轉換 PDF...');
          const response = await invokeLLMWithRetry({
            messages: [{
              role: 'user',
              content: [{
                type: 'file_url',
                file_url: { url: pdfUrl, mime_type: 'application/pdf' },
              }, {
                type: 'text',
                text: '請將這份文件的所有文字內容完整提取出來，保持原始格式，不要添加任何解釋或評論。',
              }],
            }],
          });
          extractedText = response.choices?.[0]?.message?.content as string || '';
        }
      } catch (wordErr: any) {
        // LibreOffice 轉換失敗，備援：用 mammoth 直接提取文字
        console.warn(`[processSourceAsync] 素材 ${sourceId} LibreOffice 轉換失敗，改用 mammoth:`, wordErr.message);
        await updateStep('備援：mammoth 提取 Word 文字...');
        const wordRes2 = await fetch(fileUrl);
        const wordBuffer2 = Buffer.from(await wordRes2.arrayBuffer());
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer: wordBuffer2 });
        extractedText = result.value || '';
      }
    } else {
      extractedText = '';
    }
    // 過濾补習班廣告頁文字（高點/高上/函授課程廣告）
    await updateStep('過濾廣告內容...');
    extractedText = filterAdContent(extractedText);
    // 識別章節
    await updateStep('識別章節結構...');
    const chapters = extractChapters(extractedText);
    // 偵測題型組成：選擇題 vs 申論題
    await updateStep('偵測題型組成...');
    const { mcCount, essayCount } = detectQuestionTypes(extractedText);
    await db.update(aiQuestionSources).set({
      extractedText,
      chapters: chapters.length > 0 ? chapters : null,
      status: 'ready',
      processingStep: null,
      detectedMcCount: mcCount,
      detectedEssayCount: essayCount,
    }).where(eq(aiQuestionSources.id, sourceId));
    // 非同步進行 AI 科目偵測（不阻塞主流程，讓素材可以立即使用）
    detectAndSaveSubject(sourceId, extractedText).catch(err =>
      console.warn(`[detectAndSaveSubject] 素材 ${sourceId} 科目偵測失敗:`, err.message)
    );
  } catch (error: any) {
    console.error(`[processSourceAsync] 素材 ${sourceId} 解析失敗:`, error);
    await db.update(aiQuestionSources).set({
      status: 'error',
      errorMessage: error.message || '解析失敗',
    }).where(eq(aiQuestionSources.id, sourceId));
  }
}

// 偵測題型組成：統計選擇題與申論題數量
function detectQuestionTypes(text: string): { mcCount: number; essayCount: number } {
  if (!text || text.length < 50) return { mcCount: 0, essayCount: 0 };

  // 偵測選擇題：具有 (A)(B)(C)(D) 或 A. B. C. D. 樣式的題目
  // 模式：題號 + 題目文字 + 選項
  const mcPatterns = [
    /\(A\)[\s\S]{1,200}\(B\)[\s\S]{1,200}\(C\)[\s\S]{1,200}\(D\)/g,  // (A)(B)(C)(D) 格式
    /[\uff08(]A[\uff09)][\s\S]{1,200}[\uff08(]B[\uff09)][\s\S]{1,200}[\uff08(]C[\uff09)]/g, // 全形括號
    /^\s*[A-D]\.\s+.+$/gm, // A. B. C. D. 列表式
  ];

  // 偵測申論題：具有「請說明」「請論述」「請分析」「請問」等申論題特徵
  const essayPatterns = [
    /請[說論分析評述請問討論說明說明說明說明]/g,
    /請說明/g,
    /請論述/g,
    /請分析/g,
    /請問答/g,
    /請討論/g,
    /請評述/g,
    /申論題/g,
    /問答題/g,
  ];

  // 計算選擇題數：以第一個 pattern 為主
  let mcCount = 0;
  const mcMatches = text.match(/\(A\)[\s\S]{1,300}?\(B\)[\s\S]{1,300}?\(C\)[\s\S]{1,300}?\(D\)/g);
  if (mcMatches) mcCount = mcMatches.length;
  // 如果沒有全形括號，嘗試其他格式
  if (mcCount === 0) {
    const mcMatches2 = text.match(/[\uff08(]A[\uff09)][\s\S]{1,300}?[\uff08(]B[\uff09)][\s\S]{1,300}?[\uff08(]C[\uff09)]/g);
    if (mcMatches2) mcCount = mcMatches2.length;
  }

  // 計算申論題數：每個申論特徵詞出現一次計一題
  let essayCount = 0;
  const essayText = text.match(/請說明|請論述|請分析|請問答|請討論|請評述|申論題|問答題/g);
  if (essayText) essayCount = essayText.length;

  return { mcCount, essayCount };
}

// 過濾补習班廣告內容
function filterAdContent(text: string): string {
  // 廣告頁特徵關鍵字（高點、高上补習班的廣告標誌）
  const adPageMarkers = [
    '高點文化',
    '高上公職',
    '函授課程',
    '知識達課輔戰隊',
    '課輔戰隊',
    '公務員考試課程',
    '課程訊息',
    '免費試讀',
    '立即訂謭',
    '專屬課程',
  ];
  
  // 將文字以「分頁符」（\f）分割成頁
  const pages = text.split('\f');
  
  const filteredPages = pages.filter(page => {
    const pageText = page.trim();
    if (!pageText) return false;
    // 如果該頁包含廣告關鍵字，且廣告關鍵字密度高（超過 2 個），則過濾掉
    const adCount = adPageMarkers.filter(marker => pageText.includes(marker)).length;
    return adCount < 2;
  });
  
  return filteredPages.join('\f');
}

// 識別章節標題
function extractChapters(text: string): Array<{ title: string; content: string }> {
  const chapters: Array<{ title: string; content: string }> = [];
  const lines = text.split('\n');
  let currentChapter = '';
  let currentContent: string[] = [];
  const chapterPattern = /^(第[一二三四五六七八九十百\d]+章|Chapter\s+\d+|CHAPTER\s+\d+|\d+\.\s+[A-Z\u4e00-\u9fff])/;
  for (const line of lines) {
    if (chapterPattern.test(line.trim())) {
      if (currentChapter) {
        chapters.push({ title: currentChapter, content: currentContent.join('\n').trim() });
      }
      currentChapter = line.trim();
      currentContent = [];
    } else {
      currentContent.push(line);
    }
  }
  if (currentChapter) {
    chapters.push({ title: currentChapter, content: currentContent.join('\n').trim() });
  }
  return chapters;
}

// 背景執行 AI 出題
// 測試出題（不儲存到資料庫，僅回傳題目預覽）
async function testGenerateQuestions(
  source: { title: string; extractedText: string | null; sourceType: string; detectedSubject?: string | null },
  questionCount: number,
  difficulty: string,
  questionTypes: string[]
): Promise<any[]> {
  // 縮短 prompt 長度，避免超過 Gateway timeout（60s）
  const MAX_TEXT_LENGTH = 6000;
  let combinedText = `【${source.sourceType === 'lecture' ? '教材' : '考題'}：${source.title}】\n${source.extractedText || ''}`;
  if (combinedText.length > MAX_TEXT_LENGTH) {
    combinedText = combinedText.substring(0, MAX_TEXT_LENGTH) + '\n...(內容已截斷，以上為前段樣本)';
  }
  const difficultyMap: Record<string, string> = {
    easy: '簡單（基礎概念、直接記憶型）',
    medium: '中等（理解應用型）',
    hard: '困難（分析推理型）',
    mixed: '混合（簡單、中等、困難各約三分之一）',
  };
  const difficultyDesc = difficultyMap[difficulty] || '混合';
  let difficultyDistribution = '';
  if (difficulty === 'mixed') {
    const easy = Math.floor(questionCount / 3);
    const hard = Math.floor(questionCount / 3);
    const medium = questionCount - easy - hard;
    difficultyDistribution = `請生成 ${easy} 題簡單、${medium} 題中等、${hard} 題困難的題目。`;
  } else {
    difficultyDistribution = `請生成 ${questionCount} 題${difficultyDesc}的題目。`;
  }
  const hasExamSource = source.sourceType === 'exam';
  // 優先使用 AI 偵測的科目，若無則回退到標題 Regex 比對
  const subjectConstraintTest = source.detectedSubject
    ? buildSubjectConstraintFromDetected(source.detectedSubject)
    : detectSubjectConstraint(source.title);
  let prompt: string;
  if (hasExamSource) {
    prompt = `你是一位專業的考試命題老師。請仔細分析下方提供的考古題，識別其中包含的所有題型，然後仿照原卷的題型比例，出 ${questionCount} 道新的選擇題。

【難度要求】${difficultyDesc}
${difficultyDistribution}
${subjectConstraintTest ? `
【科目範圍限制（非常重要）】
${subjectConstraintTest}
` : ''}
【核心規則（最重要，必須嚴格遵守）】
1. 每一題必須考查「不同的知識點或概念」，嚴禁兩題考查相同的知識點
2. 嚴禁直接複製或改寫原卷題目，必須是全新題目
3. 每題必須有且只有一個正確答案
4. 所有題目必須完全獨立，學生不需要看過原卷也能作答
5. 嚴禁在題目中出現「根據上文」、「依據本文」等字眼（閱讀測驗型除外）

【第一步：分析原卷題型】
請先識別原卷中有哪些題型，例如：
- 閱讀測驗型（附引文段落，問「根據上文」）
- 字形字音型（找錯別字、注音辨別）
- 成語詞語型（成語用法正確/錯誤、詞語填入）
- 字義詞性型（一字多義、詞性辨別）
- 文學常識型（作者、朝代、文體）
- 知識型（法條、原則、定義、公式）
- 計算型（數學計算、統計）
- 英文閱讀型（英文段落理解）
- 英文文法型（文法、字彙）
- 其他（請自行判斷）

【第二步：仿照比例出題規則】
1. 統計各題型在原卷中的比例，按相同比例出新題目
2. 每種題型的新題目必須仿照原卷該題型的格式和難度
3. 閱讀測驗型：必須附上引文，引文後才是問題
4. 字形字音型：提供句子，找出錯誤或選出正確的
5. 成語詞語型：提供句子情境，考成語的正確用法
6. 知識型：直接考知識點，不需要引文
7. 計算型：提供數據，要求計算
8. 干擾選項要合理，不能太明顯錯誤，要讓學生需要真正思考

【考古題樣本（分析題型組合，仿照比例出新題）】
${combinedText}

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（如為閱讀測驗型，引文放首部）",
      "options": {
        "A": "選項A",
        "B": "選項B",
        "C": "選項C",
        "D": "選項D"
      },
      "correct_answer": "A",
      "explanation": "詳細解析，說明為何此答案正確及其他選項錯誤的原因",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
  } else {
    prompt = `你是一位專業的考試命題老師。請以下方提供的教材知識為基礎，出 ${questionCount} 道四選一的選擇題。

【難度要求】${difficultyDesc}
${difficultyDistribution}

【核心規則（最重要，必須嚴格遵守）】
1. 每一題必須考查「不同的知識點或概念」，嚴禁兩題考查相同的知識點
2. 題目必須是完全獨立的，學生不需要看過教材也能作答
3. 嚴禁在題目或選項中出現「根據教材」、「依據本文」等字眼
4. 每題必須有且只有一個正確答案
5. 干擾選項要合理，不能太明顯錯誤，要讓學生需要真正思考
6. 解析要用知識本身來解釋，說明為何此答案正確及其他選項錯誤的原因

【知識來源（僅供命題參考，不可直接引用）】
${combinedText}

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（完全獨立，不依賴教材）",
      "options": {
        "A": "選項A",
        "B": "選項B",
        "C": "選項C",
        "D": "選項D"
      },
      "correct_answer": "A",
      "explanation": "詳細解析，說明為何此答案正確及其他選項錯誤的原因",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
  }
  const systemContent = hasExamSource
    ? '你是一位專業的考試命題老師。核心原則：每一題必須考查不同的知識點，嚴禁兩題考查相同的知識點。請先分析考古題中包含的題型組合，然後仿照原卷比例出新題。閱讀測驗型必須附引文；字形字音型要提供句子；成語型要提供情境；知識型直接考知識點。所有題目必須完全獨立。請嚴格按照 JSON 格式回傳結果。'
    : '你是一位專業的考試命題老師。核心原則：每一題必須考查不同的知識點，嚴禁兩題考查相同的知識點。能根據知識來源出高品質、完全獨立的選擇題。請嚴格按照 JSON 格式回傳結果。';
  // 使用 Promise.race 加入 50 秒 timeout 保護（使用快速模式，不使用 thinking）
  const llmPromise = invokeLLMFast({
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: prompt },
    ],
    max_tokens: 6144,
    response_format: {
      type: 'json_object',
    },
  });
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('AI 出題超時（50秒），請減少題數或稍後再試')), 50000)
  );
  const response = await Promise.race([llmPromise, timeoutPromise]);
  const content = response.choices?.[0]?.message?.content as string;
  if (!content) throw new Error('AI 回傳空內容');
  let parsed: { questions: any[] };
  // 多層容錯 JSON 解析
  const tryParse = (raw: string): { questions: any[] } | null => {
    try { return JSON.parse(raw); } catch {}
    const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
    try { return JSON.parse(stripped); } catch {}
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (objMatch) { try { return JSON.parse(objMatch[0]); } catch {} }
    const arrMatch = raw.match(/\[[\s\S]*\]/);
    if (arrMatch) { try { const arr = JSON.parse(arrMatch[0]); return { questions: arr }; } catch {} }
    return null;
  };
  const parseResult = tryParse(content);
  if (!parseResult) throw new Error('AI 回傳格式錯誤，無法解析 JSON');
  parsed = parseResult;
  let questions = parsed.questions || [];
  if (questions.length > questionCount) questions = questions.slice(0, questionCount);
  return { questions, prompt, systemContent };
}

// 從素材標題識別科目，回傳科目範圍限制說明
function detectSubjectConstraint(titles: string): string {
  const t = titles;
  // 國文科
  if (/國文/.test(t)) {
    return `這是「國文」科目的考卷。所有題目必須屬於「國文」科目範圍，包括：
- 閱讀測驗（中文文章理解）
- 字形字音（注音、辨別字形）
- 成語詞語（成語用法、詞語填入）
- 字義詞性（詞義辨別）
- 文學常識（作者、朝代、文體）
嚴禁出現法律、財務、數學計算、行政學、公共行政等其他科目的題目。`;
  }
  // 法律廉政、刑事訴訟法、公務員法、行政法等法律科目
  if (/廉政|刑事訴訟法|公務員法|行政法|民法|憲法|刑法|民事訴訟法|法律廉政|法規範/.test(t) && !/國文|英文/.test(t)) {
    const matchedSubject = t.match(/廉政|刑事訴訟法|公務員法|行政法|民法|憲法|刑法|民事訴訟法|法律廉政|法規範/)?.[0] || '法律';
    return `這是「${matchedSubject}」相關科目的考卷。所有題目必須屬於法律科目範圍，包括：
- 法律原則、法條文義、法律概念
- 憲法、民法、刑法、行政法等法律知識
- 法律程序、法律責任、法律權利義務
- 廉政法規、公務員行為規範
嚴禁出現國文成語、數學計算、地理、英文文法、會計、經濟學等與法律完全無關的題目。
特別注意：嚴禁出現成語填空、語文理解、字形字音辨別等國文題型。`;
  }
  // 法學大意（憲法、民法、刑法、行政法四大領域）
  if (/法學大意/.test(t)) {
    return `這是「法學大意」科目的考卷。法學大意涵蓋四大領域，出題時必須平均分配：
1. 憲法（約 25%）：憲法基本原則、基本權利、民主法治、山權分立、憲法修正程序
2. 民法（約 25%）：民事法律關係、權利能力、法律行為、物權、債權、家庭法
3. 刑法（約 25%）：刑法基本原則、犯罪構成要件、各罪名詳解、刑罰種類
4. 行政法（約 25%）：行政程序法、行政處分、行政訴訟、行政強制執行、行政罰則
嚴禁將全部題目集中在單一領域（如對行政法出 90% 的題目）。必須平均涉及四大領域。`;
  }
  // 法學知識與英文
  if (/法學知識與英文|法學知識/.test(t)) {
    return `這是「法學知識與英文」科目的考卷。題目必須屬於以下兩大類型：
1. 法學知識：法律原則、憲法、民法、行政法等法條知識
2. 英文：英文閱讀理解、英文文法、字彙
嚴禁出現國文、數學計算、地理、專業科目等不相干的題目。`;
  }
  // 公民與英文
  if (/公民與英文|公民/.test(t)) {
    return `這是「公民與英文」科目的考卷。題目必須屬於：
1. 公民常識：公民權利、民主法治、政治制度等
2. 英文：英文閱讀理解、英文文法、字彙
嚴禁出現國文、數學計算、專業科目等不相干的題目。`;
  }
  // 統計學
  if (/統計學/.test(t)) {
    return `這是「統計學」科目的考卷。所有題目必須屬於統計學範圍，包括：樣本統計、機率分布、假設檢定、迴歸分析、指數等。嚴禁出現其他科目的題目。`;
  }
  // 經濟學
  if (/經濟學/.test(t)) {
    return `這是「經濟學」科目的考卷。所有題目必須屬於經濟學範圍，包括：總體經濟學、總體經濟學、市場結構、消費者理論、生產理論、國際貿易等。嚴禁出現其他科目的題目。`;
  }
  // 英文
  if (/^(?!.*法學).*英文/.test(t)) {
    return `這是「英文」科目的考卷。所有題目必須屬於英文科目範圍，包括：英文閱讀理解、英文文法、字彙、作文等。嚴禁出現中文、法學、數學等不相干的題目。`;
  }
  // 化學
  if (/化學/.test(t)) {
    return `這是「化學」科目的考卷。所有題目必須屬於化學科目範圍，嚴禁出現其他科目的題目。`;
  }
  // 物理
  if (/物理/.test(t)) {
    return `這是「物理」科目的考卷。所有題目必須屬於物理科目範圍，嚴禁出現其他科目的題目。`;
  }
  // 會計學
  if (/會計學/.test(t)) {
    return `這是「會計學」科目的考卷。所有題目必須屬於會計學科目範圍，嚴禁出現其他科目的題目。`;
  }
  // 資料處理
  if (/資料處理/.test(t)) {
    return `這是「資料處理」科目的考卷。所有題目必須屬於資料處理科目範圍，包括：資料結構、演算法、資料庫、程式設計等。嚴禁出現其他科目的題目。`;
  }
  // 放射線
  if (/放射/.test(t)) {
    return `這是「放射線」相關科目的考卷。所有題目必須屬於放射線相關科目範圍，嚴禁出現其他科目的題目。`;
  }
   // 沒有識別到特定科目，加入通用的主題一致性要求
  return `「主題一致性要求（非常重要）」
所有題目的主題必須與素材標題的科目一致。如果素材是法律科目，只出法律題；如果是國文，只出國文題；以此類推。
嚴禁出現與素材主題無關的題目。如果素材內容不足以出題，寵可少出也不要出錯誤主題的題目。`;
}

// ==================== AI 科目偵測與專家角色 Prompt ====================

// 各科目專家角色與出題限制對照表
 const SUBJECT_EXPERT_MAP: Record<string, { expertRole: string; constraint: string }> = {
  // 國文類
  '國文': {
    expertRole: '你是一位資深的國文老師，擅長中文文學、文言文、語文分析。',
    constraint: '所有題目必須屬於「國文」科目範圍，包括：阅讀測驗、字形字音、成語詞語、字義詞性、文學常識。嚴禁出現法律、財務、數學計算、行政學、公共行政等其他科目的題目。',
  },
  // 法律類
  '法律': {
    expertRole: '你是一位法律專家，具備津師資格，擅長民法、刑法、行政法、憲法等各領域法律。',
    constraint: '所有題目必須屬於法律科目範圍，包括：法律原則、法條文義、法律概念、憲法、民法、刑法、行政法等法律知識。嚴禁出現國文成語、數學計算、地理、英文文法、會計、經濟學等與法律完全無關的題目。特別注意：嚴禁出現成語填空、語文理解、字形字音辨別等國文題型。',
  },
  '民法': {
    expertRole: '你是一位民法學者，擅長民事法律關係、物權、債權、家庭法等民法領域。',
    constraint: '所有題目必須屬於「民法」科目範圍，包括民事法律關係、物權、債權、家庭法等。嚴禁出現其他科目的題目。',
  },
  '刑法': {
    expertRole: '你是一位刑事法學專家，擅長刑法各章節、犯罪構成要件、刑罰計算。',
    constraint: '所有題目必須屬於「刑法」科目範圍。嚴禁出現其他科目的題目。',
  },
  '行政法': {
    expertRole: '你是一位行政法學者，擅長行政程序、行政處分、行政訴訟等行政法領域。',
    constraint: '所有題目必須屬於「行政法」科目範圍。嚴禁出現其他科目的題目。',
  },
  '憲法': {
    expertRole: '你是一位憲法學者，擅長憲法基本原則、基本權利、民主法治等憲法領域。',
    constraint: '所有題目必須屬於「憲法」科目範圍。嚴禁出現其他科目的題目。',
  },
  '廉政': {
    expertRole: '你是一位廉政法規專家，擅長公務員行為規範、廉政法規、公務對倫對責等領域。',
    constraint: '所有題目必須屬於廉政相關法規科目範圍，包括：法律原則、法條文義、公務員行為規範、廉政法規。嚴禁出現國文成語、數學計算等與法律完全無關的題目。',
  },
  // 行政類
  '行政學': {
    expertRole: '你是一位行政學專家，擅長公共行政理論、行政組織、行政管理等領域。',
    constraint: '所有題目必須屬於「行政學」科目範圍，包括公共行政理論、行政組織、行政管理等。嚴禁出現其他科目的題目。',
  },
  '公共行政': {
    expertRole: '你是一位公共行政學者，擅長公共政策分析、公共管理等領域。',
    constraint: '所有題目必須屬於「公共行政」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 經濟類
  '經濟學': {
    expertRole: '你是一位經濟學教授，擅長總體經濟學、總體經濟學、市場結構、消費者理論、生產理論、國際貸易等。',
    constraint: '所有題目必須屬於「經濟學」科目範圍，包括總體經濟學、總體經濟學、市場結構、國際貸易等。嚴禁出現其他科目的題目。',
  },
  // 統計類
  '統計學': {
    expertRole: '你是一位統計學教授，擅長樣本統計、機率分布、假設檢定、迴歸分析、指數等統計方法。',
    constraint: '所有題目必須屬於「統計學」科目範圍，包括樣本統計、機率分布、假設檢定、迴歸分析、指數等。嚴禁出現其他科目的題目。',
  },
  // 會計類
  '會計學': {
    expertRole: '你是一位公許會計師（CPA），擅長財務會計、成本會計、會計法規等會計領域。',
    constraint: '所有題目必須屬於「會計學」科目範圍，包括財務會計、成本會計、會計法規等。嚴禁出現其他科目的題目。',
  },
  // 英文類
  '英文': {
    expertRole: '你是一位英文教育專家，擅長英文阅讀理解、英文文法、英文字彙等領域。',
    constraint: '所有題目必須屬於「英文」科目範圍，包括英文阅讀理解、英文文法、字彙、作文等。嚴禁出現中文、法學、數學等不相干的題目。',
  },
  // 資訊類
  '資訊處理': {
    expertRole: '你是一位資訊科技專家，擅長資料結構、演算法、資料庫、程式設計等領域。',
    constraint: '所有題目必須屬於「資訊處理」科目範圍，包括資料結構、演算法、資料庫、程式設計等。嚴禁出現其他科目的題目。',
  },
  // 化學類
  '化學': {
    expertRole: '你是一位化學教授，擅長無機化學、有機化學、分析化學等化學領域。',
    constraint: '所有題目必須屬於「化學」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 物理類
  '物理': {
    expertRole: '你是一位物理學教授，擅長力學、電磁學、量子力學、熱力學等物理領域。',
    constraint: '所有題目必須屬於「物理」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 政治類
  '政治學': {
    expertRole: '你是一位政治學專家，擅長政治理論、比較政治、國際關係等領域。',
    constraint: '所有題目必須屬於「政治學」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 政策類
  '公共政策': {
    expertRole: '你是一位公共政策分析專家，擅長政策制定、政策分析、公共管理等領域。',
    constraint: '所有題目必須屬於「公共政策」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 政府會計類
  '政府會計': {
    expertRole: '你是一位政府會計專家，擅長政府會計法規、預算管理、公務會計等領域。',
    constraint: '所有題目必須屬於「政府會計」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 政組類
  '政組': {
    expertRole: '你是一位政府組織學專家，擅長組織理論、組織設計、人力資源管理等領域。',
    constraint: '所有題目必須屬於「政組」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 財務類
  '財務管理': {
    expertRole: '你是一位財務管理專家，擅長財務分析、資本預算、財務規劃等領域。',
    constraint: '所有題目必須屬於「財務管理」科目範圍。嚴禁出現其他科目的題目。',
  },
  // 醫學類
  '放射': {
    expertRole: '你是一位放射線醫學專家，擅長放射物理、放射生物學、影像診斷等領域。',
    constraint: '所有題目必須屬於放射線相關科目範圍。嚴禁出現其他科目的題目。',
  },
  // 法學大意（涵蓋憲法、民法、刑法、行政法四大領域）
  '法學大意': {
    expertRole: '你是一位法學大意專家，擅長憲法、民法、刑法、行政法四大法律領域，小心系統地涉經各領域。',
    constraint: `這是「法學大意」科目的考卷。法學大意涵蓋四大領域，出題時必須平均分配：
1. 憲法（約 25%）：憲法基本原則、基本權利、民主法治、山權分立、憲法修正程序
2. 民法（約 25%）：民事法律關係、權利能力、法律行為、物權、債權、家庭法
3. 刑法（約 25%）：刑法基本原則、犯罪構成要件、各罪名詳解、刑罰種類
4. 行政法（約 25%）：行政程序法、行政處分、行政訴訟、行政強制執行、行政張罰
嚴禁將全部題目集中在單一領域（如對行政法出 90% 的題目）。必須平均涉及四大領域。`,
  },
  // 法學緒論（法學基本原則、法律概念）
  '法學緒論': {
    expertRole: '你是一位法學緒論專家，擅長法學基本原則、法律概念、法律解釋方法等領域。',
    constraint: '所有題目必須屬於「法學緒論」科目範圍，包括法學基本原則、法律概念、法律解釋方法等。嚴禁出現其他科目的題目。',
  },
};

/**
 * 根據 AI 偵測的科目名稱，建立對應的出題限制 Prompt
 * 優先使用專家角色對照表，若無則回退到標題 Regex 比對
 */
function buildSubjectConstraintFromDetected(detectedSubject: string): string {
  if (!detectedSubject) return '';
  // 直接比對
  if (SUBJECT_EXPERT_MAP[detectedSubject]) {
    const { expertRole, constraint } = SUBJECT_EXPERT_MAP[detectedSubject];
    return `${expertRole}
${constraint}`;
  }
  // 模糊比對：找對對照表中最接近的科目
  for (const [key, val] of Object.entries(SUBJECT_EXPERT_MAP)) {
    if (detectedSubject.includes(key) || key.includes(detectedSubject)) {
      const { expertRole, constraint } = val;
      return `${expertRole}
${constraint}`;
    }
  }
  // 無對應對照表，回退到標題 Regex
  return detectSubjectConstraint(detectedSubject);
}

/**
 * 使用 AI 分析 PDF 文字內容，自動識別科目，並將結果存入資料庫
 */
async function detectAndSaveSubject(sourceId: number, extractedText: string): Promise<void> {
  if (!extractedText || extractedText.length < 100) {
    console.log(`[detectAndSaveSubject] 素材 ${sourceId} 文字過短，跳過科目偵測`);
    return;
  }
  const db = await getDb();
  if (!db) return;
  // 取前 3000 字元供分析（避免超過 token 限制）
  const sampleText = extractedText.substring(0, 3000);
  const subjectList = Object.keys(SUBJECT_EXPERT_MAP).join('、');
  try {
    console.log(`[detectAndSaveSubject] 開始偵測素材 ${sourceId} 的科目...`);
    const response = await invokeLLMFast({
      messages: [
        {
          role: 'system',
          content: `你是一位考試科目識別專家。請分析提供的考古題文字內容，判斷其屬於哪個科目。
常見科目包括：${subjectList}，以及其他科目。
請直接回答科目名稱（一到四個中文字），不要加入任何解釋或標點符號。
如果無法確定，請回答「未知」。`,
        },
        {
          role: 'user',
          content: `請分析以下考古題內容，判斷其科目：

${sampleText}`,
        },
      ],
      max_tokens: 50,
    });
    const rawSubject = (response?.choices?.[0]?.message?.content as string || '').trim();
    // 清理回答：去除引號、標點符號、多餘空白
    const cleanSubject = rawSubject
      .replace(/[「」「」"\'\[\]]/g, '')
      .replace(/\s+/g, '')
      .substring(0, 20);
    if (!cleanSubject || cleanSubject === '未知' || cleanSubject.length === 0) {
      console.log(`[detectAndSaveSubject] 素材 ${sourceId} 科目偵測結果為「未知」，不儲存`);
      return;
    }
    // 尋找對應的專家角色 Prompt
    const expertRolePrompt = buildSubjectConstraintFromDetected(cleanSubject);
    console.log(`[detectAndSaveSubject] 素材 ${sourceId} 偵測科目: ${cleanSubject}`);
    await db.update(aiQuestionSources).set({
      detectedSubject: cleanSubject,
      detectedSubjectExpertRole: expertRolePrompt || null,
    }).where(eq(aiQuestionSources.id, sourceId));
    console.log(`[detectAndSaveSubject] 素材 ${sourceId} 科目已存入資料庫: ${cleanSubject}`);
  } catch (err: any) {
    console.warn(`[detectAndSaveSubject] 素材 ${sourceId} AI 科目偵測失敗:`, err.message);
  }
}

async function generateQuestionsAsync(
  examId: number,
  sourceIds: number[],
  questionCount: number,
  difficulty: string,
  essayCount: number = 0,
  isRetry: boolean = false
) {
  const db = await getDb();
  if (!db) return;
  try {
    // 取得素材文字
    const sources = await db.select({
      title: aiQuestionSources.title,
      extractedText: aiQuestionSources.extractedText,
      sourceType: aiQuestionSources.sourceType,
      detectedSubject: aiQuestionSources.detectedSubject,
    }).from(aiQuestionSources)
      .where(and(inArray(aiQuestionSources.id, sourceIds), eq(aiQuestionSources.status, 'ready')));
    if (sources.length === 0) {
      await db.update(aiGeneratedExams).set({
        status: 'error' as any,
      }).where(eq(aiGeneratedExams.id, examId));
      return;
    }
    // 組合素材文字（限制長度避免超過 token 限制）
    const MAX_TEXT_LENGTH = 8000;
    let combinedText = sources.map(s =>
      `【${s.sourceType === 'lecture' ? '教材' : '考題'}：${s.title}】\n${s.extractedText || ''}`
    ).join('\n\n---\n\n');
    if (combinedText.length > MAX_TEXT_LENGTH) {
      combinedText = combinedText.substring(0, MAX_TEXT_LENGTH) + '\n...(內容已截斷)';
    }
    // 查詢已有題目（用於去重）
    const existingQuestions = await db.select({
      question: aiGeneratedQuestions.question,
    }).from(aiGeneratedQuestions)
      .where(eq(aiGeneratedQuestions.examId, examId));
    const existingQuestionsText = existingQuestions.length > 0
      ? `\n\n【已有題目（請勿重複或出相似題目）】\n${existingQuestions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')}`
      : '';

    // 難度說明
    const difficultyMap: Record<string, string> = {
      easy: '簡單（基礎概念、直接記憶型）',
      medium: '中等（理解應用型）',
      hard: '困難（分析推理型）',
      mixed: '混合（簡單、中等、困難各約三分之一）',
    };
    const difficultyDesc = difficultyMap[difficulty] || '混合';
    // 難度分配（計算函數，分批時可重新計算）
    const calcDifficultyDistribution = (count: number): string => {
      if (difficulty === 'mixed') {
        const easy = Math.floor(count / 3);
        const hard = Math.floor(count / 3);
        const medium = count - easy - hard;
        return `請生成 ${easy} 題簡單、${medium} 題中等、${hard} 題困難的題目。`;
      } else {
        return `請生成 ${count} 題${difficultyDesc}的題目。`;
      }
    };
    const difficultyDistribution = calcDifficultyDistribution(questionCount);
    // 從素材標題識別科目名稱，用於限制出題範圍
    // 優先使用標題 Regex 比對（標題更準確），若標題沒有特定科目就再用 AI 偵測的科目
    const allTitles = sources.map(s => s.title).join(' ');
    const titleConstraint = detectSubjectConstraint(allTitles);
    // 判斷標題是否有特定科目（最後一行是通用訊息）
    const isGenericConstraint = titleConstraint.includes('主題一致性要求');
    let subjectConstraint: string;
    if (!isGenericConstraint) {
      // 標題有特定科目，直接使用標題識別結果（最準確）
      subjectConstraint = titleConstraint;
    } else {
      // 標題沒有特定科目，嘗試用 AI 偵測的科目
      const detectedSubjects = (sources as any[]).map(s => s.detectedSubject).filter(Boolean);
      subjectConstraint = detectedSubjects.length > 0
        ? buildSubjectConstraintFromDetected(detectedSubjects[0])
        : titleConstraint;
    }
    // 識別素材類型
    const hasExamSource = sources.some(s => s.sourceType === 'exam');
    const hasLectureSource = sources.some(s => s.sourceType === 'lecture');

    let prompt: string;
    if (hasExamSource && !hasLectureSource) {
      // 統一使用「分析原卷題型組合，仿照比例出題」的方式，不再用關鍵字判斷題型
      {
        prompt = `你是一位專業的考試命題老師。請仔細分析下方提供的考古題，識別其中包含的所有題型，然後仿照原卷的題型比例，出 ${questionCount} 道新的選擇題。

【難度要求】${difficultyDesc}
${difficultyDistribution}
${subjectConstraint ? `
【科目範圍限制（非常重要）】
${subjectConstraint}
` : ''}
【第一步：分析原卷題型】
請先識別原卷中有哪些題型，例如：
- 閱讀測驗型（附引文段落，問「根據上文」）
- 字形字音型（找錯別字、注音辨別）
- 成語詞語型（成語用法正確/錯誤、詞語填入）
- 字義詞性型（一字多義、詞性辨別）
- 文學常識型（作者、朝代、文體）
- 知識型（法條、原則、定義、公式）
- 計算型（數學計算、統計）
- 英文閱讀型（英文段落理解）
- 英文文法型（文法、字彙）
- 其他（請自行判斷）

【第二步：仿照比例出題規則】
1. 統計各題型在原卷中的比例，按相同比例出新題目
2. 每種題型的新題目必須仿照原卷該題型的格式和難度
3. 閱讀測驗型：必須附上引文，引文後才是問題
4. 字形字音型：提供句子，找出錯誤或選出正確的
5. 成語詞語型：提供句子情境，考成語的正確用法
6. 知識型：直接考知識點，不需要引文
7. 計算型：提供數據，要求計算
8. 所有題目必須完全獨立，學生不需要看過原卷也能作答
9. 嚴禁直接複製原卷題目，必須是同類型的全新題目
10. 每題必須有且只有一個正確答案
11. 每題必須考查不同的知識點，嚴禁出現考查相同或極度相似知識點的題目
12. 正確答案必須有明確的法条依據或學術共識，解析中請說明答案的法律依據${existingQuestionsText ? '\n13. 不得出與已有題目相同或極度相似的題目' : ''}

【考古題樣本（分析題型組合，仿照比例出新題）】
${combinedText}${existingQuestionsText}

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（如為閱讀測驗型，引文放首部）",
      "options": {
        "A": "選項A",
        "B": "選項B", 
        "C": "選項C",
        "D": "選項D"
      },
      "correct_answer": "A",
      "explanation": "詳細解析",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
      }
    } else {
      // 教材類型（或混合）：依據知識點獨立出題
      prompt = `你是一位專業的考試命題老師。請以下方提供的教材知識為基礎，出 ${questionCount} 道四選一的選擇題。

【難度要求】${difficultyDesc}
${difficultyDistribution}

【重要規則】
1. 題目必須是完全獨立的題目，學生不需要看過教材也能作答
2. 嚴禁在題目或選項中出現「根據教材」、「依據本文」、「如教材所述」、「依上文」等字眼
3. 嚴禁在題目中引用教材的頁碼、章節、段落或圖表
4. 題目要直接考驗學生對該知識點的理解，而非考驗學生是否看過教材
5. 每題必須有且只有一個正確答案
6. 干擾選項要合理，不能太明顯錯誤
7. 解析要用知識本身來解釋，不得出現「教材中提到」、「根據教材」等字眼
8. 每題必須考查不同的知識點，嚴禁出現考查相同或極度相似知識點的題目${existingQuestionsText ? '\n9. 不得出與已有題目相同或極度相似的題目' : ''}

【知識來源（僅供命題參考，不可直接引用）】
${combinedText}${existingQuestionsText}

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（完全獨立，不依賴教材）",
      "options": {
        "A": "選項A",
        "B": "選項B", 
        "C": "選項C",
        "D": "選項D"
      },
      "correct_answer": "A",
      "explanation": "詳細解析，用知識本身解釋，不得引用教材",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
    }
    // 出題前檢查停止旗標
    if (globalStopParsingFlag) {
      console.log(`[generateQuestionsAsync] 題庫 ${examId} 被停止旗標中斷，跳過出題`);
      await db.update(aiGeneratedExams).set({ status: 'error' as any })
        .where(eq(aiGeneratedExams.id, examId));
      return;
    }

    // ===== 分批出題邏輯：每批最多 25 題，避免 JSON 超過 max_tokens 被截斷 =====
    const BATCH_SIZE = 25;
    const responseFormat = {
      type: 'json_schema',
      json_schema: {
        name: 'exam_questions',
        strict: false,
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question:       { type: 'string' },
                  options: {
                    type: 'object',
                    properties: {
                      A: { type: 'string' },
                      B: { type: 'string' },
                      C: { type: 'string' },
                      D: { type: 'string' },
                    },
                    required: ['A', 'B', 'C', 'D'],
                    additionalProperties: false,
                  },
                  correct_answer: { type: 'string' },
                  explanation:    { type: 'string' },
                  difficulty:     { type: 'string', enum: ['easy', 'medium', 'hard'] },
                  knowledge_point: { type: 'string' },
                },
                required: ['question', 'options', 'correct_answer', 'explanation', 'difficulty'],
                additionalProperties: false,
              },
            },
          },
          required: ['questions'],
          additionalProperties: false,
        },
      },
    };
    const systemContent = hasExamSource && !hasLectureSource
      ? '你是一位專業的考試命題老師。請先分析考古題中包含的題型組合，然後仿照原卷比例出新題。閱讀測驗型必須附引文；字形字音型要提供句子；成語型要提供情境；知識型直接考知識點。所有題目必須完全獨立。每題必須考查不同的知識點，嚴禁出現考查相同或極度相似知識點的題目。【解析品質要求】解析必須直接給出正確答案的理由，嚴禁出現「重新計算」、「如果題目無誤」、「假設選項為近似值」、「可能是題目筆誤」等自我修正字眼。計算題必須在解析中完整列出計算步驟，並確認正確答案選項與計算結果一致；若計算結果與選項不符，必須重新設計題目數據使其完全吻合。請嚴格按照 JSON 格式回傳結果。'
      : '你是一位專業的考試命題老師，能根據知識來源出高品質、完全獨立的選擇題。題目和解析中絕對不能出現「根據教材」、「依據本文」等字眼，學生不需要看過教材也能作答。每題必須考查不同的知識點，嚴禁出現考查相同或極度相似知識點的題目。【解析品質要求】解析必須直接給出正確答案的理由，嚴禁出現「重新計算」、「如果題目無誤」、「假設選項為近似值」、「可能是題目筆誤」等自我修正字眼。計算題必須在解析中完整列出計算步驟，並確認正確答案選項與計算結果一致；若計算結果與選項不符，必須重新設計題目數據使其完全吻合。請嚴格按照 JSON 格式回傳結果。';

    // 多層容錯 JSON 解析（共用）
    const tryParseJSON = (raw: string): { questions: any[] } | null => {
      // 1. 直接解析
      try { return JSON.parse(raw); } catch {}
      // 2. 清理 markdown code block（```json ... ``` 或 ``` ... ```）
      const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
      try { return JSON.parse(stripped); } catch {}
      // 3. 擷取最大 JSON 物件區塊
      const objMatch = raw.match(/\{[\s\S]*\}/);
      if (objMatch) { try { return JSON.parse(objMatch[0]); } catch {} }
      // 4. 擷取 questions 陣列（AI 有時只回傳陣列）
      const arrMatch = raw.match(/\[[\s\S]*\]/);
      if (arrMatch) { try { const arr = JSON.parse(arrMatch[0]); return { questions: arr }; } catch {} }
      return null;
    };

    // 計算需要幾批
    const numBatches = Math.ceil(questionCount / BATCH_SIZE);
    console.log(`[generateQuestionsAsync] 題庫 ${examId} 共 ${questionCount} 題，分 ${numBatches} 批出題（每批最多 ${BATCH_SIZE} 題）`);

    let allQuestions: any[] = [];
    for (let batchIdx = 0; batchIdx < numBatches; batchIdx++) {
      const batchStart = batchIdx * BATCH_SIZE + 1;
      const batchEnd = Math.min((batchIdx + 1) * BATCH_SIZE, questionCount);
      const batchCount = batchEnd - batchStart + 1;

      // 為每批調整 prompt 中的題數（包含難度分配字串）
      const batchDifficultyDistribution = calcDifficultyDistribution(batchCount);
      let batchPrompt = prompt.replace(
        new RegExp(`出 ${questionCount} 道`, 'g'),
        `出 ${batchCount} 道`
      ).replace(
        new RegExp(`出 ${questionCount} 題`, 'g'),
        `出 ${batchCount} 題`
      ).replace(
        difficultyDistribution,
        batchDifficultyDistribution
      );
      // 若有多批，在 prompt 中加入批次說明
      if (numBatches > 1) {
        batchPrompt += `\n\n【批次說明】這是第 ${batchIdx + 1}/${numBatches} 批，請出第 ${batchStart} 到第 ${batchEnd} 題（共 ${batchCount} 題），題目編號從 ${batchStart} 開始。
【重要】不得少於 ${batchCount} 題，必須準確出 ${batchCount} 題。`;
        if (allQuestions.length > 0) {
          // 傳入前批所有題目的知識點摘要（取前 50 字），讓 AI 知道哪些知識點已用過
          const prevTitles = allQuestions.map((q, i) => `${i + 1}. ${(q.question || '').replace(/\n/g, ' ').slice(0, 50)}`).join('\n');
          batchPrompt += `\n【前批已出題目（嚴禁考查相同知識點，必須出全新題目）】\n${prevTitles}\n\n以上已出題目考查的知識點已用尽，第 ${batchIdx + 1} 批必須考查全新的知識點，不得重複。`;
        }
      }

      console.log(`[generateQuestionsAsync] 題庫 ${examId} 第 ${batchIdx + 1}/${numBatches} 批，出 ${batchCount} 題`);
      const response = await invokeLLMFast({
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: batchPrompt },
        ],
        max_tokens: 16384,
        response_format: responseFormat,
      });
      const content = response.choices?.[0]?.message?.content as string;
      if (!content) {
        console.error(`[generateQuestionsAsync] 題庫 ${examId} 第 ${batchIdx + 1} 批 AI 回傳空內容`);
        throw new Error(`AI 回傳空內容（第 ${batchIdx + 1} 批）`);
      }
      const parseResult = tryParseJSON(content);
      if (!parseResult) {
        console.error(`[generateQuestionsAsync] 題庫 ${examId} 第 ${batchIdx + 1} 批 JSON 解析失敗，原始內容前300字：`, content?.slice(0, 300));
        throw new Error(`AI 回傳格式錯誤，無法解析 JSON（第 ${batchIdx + 1} 批）`);
      }
      const batchQuestions = parseResult.questions || [];
      console.log(`[generateQuestionsAsync] 題庫 ${examId} 第 ${batchIdx + 1} 批解析成功，得到 ${batchQuestions.length} 題`);
      allQuestions = allQuestions.concat(batchQuestions);

      // 批次間稍作等待，避免 API 限速
      if (batchIdx < numBatches - 1) {
        await new Promise(r => setTimeout(r, 1500));
      }
    }

    if (allQuestions.length === 0 && essayCount === 0) throw new Error('AI 未生成任何題目');
    // 強制截斷到指定題數（LLM 有時會多出題目）
    if (allQuestions.length > questionCount) {
      console.log(`[generateQuestionsAsync] LLM 共生成了 ${allQuestions.length} 題，截斷至指定的 ${questionCount} 題`);
      allQuestions = allQuestions.slice(0, questionCount);
    }

    // ===== 計算題自動驗算機制 =====
    // 找出含有數字計算的題目（題目中含有數字且解析中有計算步驟）
    const calcQuestions = allQuestions.filter((q: any) => {
      const questionText = q.question || '';
      const hasNumbers = /\d+[.,]?\d*/.test(questionText);
      const hasCalcKeywords = /計算|求|等於|=|\+|\-|×|÷|%|百分|比率|彈性|乘以|除以|加上|減去/.test(questionText);
      return hasNumbers && hasCalcKeywords;
    });
    if (calcQuestions.length > 0) {
      console.log(`[generateQuestionsAsync] 題庫 ${examId} 發現 ${calcQuestions.length} 道計算題，進行自動驗算...`);
      await db.update(aiGeneratedExams).set({ generationPrompt: `驗算中（共 ${calcQuestions.length} 道計算題）...` }).where(eq(aiGeneratedExams.id, examId));
      try {
        const verifyPrompt = `你是一位嚴格的數學/經濟學驗算員。請逐題驗算以下計算題，確認每題的正確答案選項與計算結果完全一致。

【驗算規則】
1. 對每題重新計算，確認正確答案
2. 若計算結果與標記的正確答案一致：保持原答案不變
3. 若計算結果與標記的正確答案不一致：找出計算結果最接近的選項作為新的正確答案
4. 若所有選項都與計算結果不符（誤差超過10%）：在 needs_redesign 中標記此題
5. 解析必須完整列出計算步驟，不得出現「重新計算」、「假設」、「可能是筆誤」等字眼

【待驗算題目】
${calcQuestions.map((q: any, i: number) => `題目 ${i + 1}:\n問題: ${q.question}\n選項A: ${q.options?.A}\n選項B: ${q.options?.B}\n選項C: ${q.options?.C}\n選項D: ${q.options?.D}\n原標記答案: ${q.correct_answer}\n原解析: ${q.explanation}`).join('\n\n')}

請以 JSON 格式回傳驗算結果：
{
  "results": [
    {
      "index": 0,
      "correct_answer": "A",
      "explanation": "完整計算步驟解析",
      "needs_redesign": false
    }
  ]
}`;
        const verifyResponse = await invokeLLMFast({
          messages: [
            { role: 'system', content: '你是一位嚴格的數學驗算員，只輸出 JSON 格式的驗算結果。' },
            { role: 'user', content: verifyPrompt },
          ],
          max_tokens: 8192,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'verify_results',
              strict: false,
              schema: {
                type: 'object',
                properties: {
                  results: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        index: { type: 'number' },
                        correct_answer: { type: 'string' },
                        explanation: { type: 'string' },
                        needs_redesign: { type: 'boolean' },
                      },
                      required: ['index', 'correct_answer', 'explanation'],
                      additionalProperties: false,
                    },
                  },
                },
                required: ['results'],
                additionalProperties: false,
              },
            },
          },
        });
        const verifyContent = verifyResponse.choices?.[0]?.message?.content as string;
        if (verifyContent) {
          let verifyResult: { results: Array<{ index: number; correct_answer: string; explanation: string; needs_redesign?: boolean }> } | null = null;
          try { verifyResult = JSON.parse(verifyContent); } catch {}
          if (verifyResult?.results) {
            let fixedCount = 0;
            for (const r of verifyResult.results) {
              const origQ = calcQuestions[r.index];
              if (!origQ) continue;
              const origIdx = allQuestions.indexOf(origQ);
              if (origIdx === -1) continue;
              const origAnswer = (origQ.correct_answer || 'A').toUpperCase();
              const newAnswer = (r.correct_answer || origAnswer).toUpperCase();
              if (newAnswer !== origAnswer || r.explanation) {
                allQuestions[origIdx] = {
                  ...allQuestions[origIdx],
                  correct_answer: newAnswer,
                  explanation: r.explanation || allQuestions[origIdx].explanation,
                };
                if (newAnswer !== origAnswer) {
                  fixedCount++;
                  console.log(`[generateQuestionsAsync] 驗算修正第 ${origIdx + 1} 題：${origAnswer} → ${newAnswer}`);
                }
              }
            }
            console.log(`[generateQuestionsAsync] 驗算完成，修正了 ${fixedCount} 道計算題的答案`);
          }
        }
      } catch (verifyErr) {
        console.error(`[generateQuestionsAsync] 計算題驗算失敗（不影響出題）:`, verifyErr);
      }
    }

    let questions = allQuestions;
    // 逐題插入選擇題並即時更新進度
    let totalCount = 0;
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      // 確保 options 一定有 A/B/C/D（防止 null/undefined 導致後續 Object.entries 崩潰）
      const safeOptions: Record<string, string> = {
        A: (q.options?.A ?? '').toString(),
        B: (q.options?.B ?? '').toString(),
        C: (q.options?.C ?? '').toString(),
        D: (q.options?.D ?? '').toString(),
      };
      await db.insert(aiGeneratedQuestions).values({
        examId,
        sortOrder: idx + 1,
        questionType: 'multiple_choice' as const,
        question: q.question || '',
        options: safeOptions,
        correctAnswer: (q.correct_answer || 'A').toUpperCase(),
        explanation: q.explanation || '',
        difficulty: (['easy', 'medium', 'hard'].includes(q.difficulty) ? q.difficulty : 'medium') as 'easy' | 'medium' | 'hard',
        score: 1,
        sourceRef: null,
        isEdited: 0,
      });
      totalCount++;
      // 每插入一題就更新 totalQuestions，讓前端可以即時看到進度
      await db.update(aiGeneratedExams).set({ totalQuestions: totalCount }).where(eq(aiGeneratedExams.id, examId));
    }
    // 生成申論題
    if (essayCount > 0) {
      const essayPrompt = `你是一位專業的國家考試命題老師。請以下方提供的教材知識為基礎，出 ${essayCount} 道申論題，並提供符合國考標準的參考答案。

【重要規則】
1. 題目必須是完全獨立的題目，學生不需要看過教材也能作答
2. 嚴禁在題目中出現「根據教材」、「依據本文」、「如教材所述」等字眼
3. 題目要直接考驗學生對該知識領域的理解、分析和應用能力
4. 題目難度應符合國家考試水準，考驗學生的論述能力
5. 參考答案中不得出現「教材中提到」、「根據教材」等字眼，要用知識本身論述

【參考答案格式規範（國考申論題標準）】
參考答案必須嚴格遵守以下格式：

一、字數要求：
   - 每題參考答案字數：1,500 至 2,500 字（國考高分錄取者平均作答約 2,500 字，上限 5,200 字）
   - 內容要充實完整，不可過於簡短

二、架構要求（三段式）：
   前言（引言）：
   - 點出題目的核心概念、法條背景或當前法律現狀
   - 約 150~300 字
   
   本文（核心論述）：
   - 針對題目提問分點論述，採用「綱舉目張」法
   - 先列標題，後附說明、法條引用或例證
   - 約 1,000~1,800 字
   
   結語（結論）：
   - 總結前述要點，提出個人見解或未來展望
   - 引用相關大法官解釋或重要判例（如有）
   - 約 150~300 字

三、序號層次規範（國考標準格式）：
   第一層：一、（靠左對齊）
   第二層：（一）（縮排兩個全形空格）
   第三層：1.（縮排四個全形空格）
   第四層：(1)（進一步縮排）

四、專業術語要求：
   - 使用精準的法律術語和學術用語
   - 引用具體法條（如：民法第 XX 條、憲法第 XX 條）
   - 引用相關學說（如：通說、少數說）

【教材內容】
${combinedText.substring(0, 8000)}

請以 JSON 格式回傳，格式如下：
{
  "essays": [
    {
      "question": "題目文字（清楚說明作答範圍和要求）",
      "reference_answer": "參考答案（嚴格按照前言/本文/結語三段架構，使用標準序號層次，字數 1,500~2,500 字）",
      "difficulty": "easy|medium|hard"
    }
  ]
}`;
      const essayResponse = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位專業的考試命題老師，能根據知識來源出高品質、完全獨立的申論題。題目和參考答案中絕對不能出現「根據教材」、「依據本文」等字眼，學生不需要看過教材也能作答。請嚴格按照 JSON 格式回傳結果。' },
          { role: 'user', content: essayPrompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'essays_output',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                essays: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      reference_answer: { type: 'string' },
                      difficulty: { type: 'string' },
                    },
                    required: ['question', 'reference_answer', 'difficulty'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['essays'],
              additionalProperties: false,
            },
          },
        },
      });
      const essayContent = essayResponse.choices?.[0]?.message?.content as string;
      let essayParsed: { essays: any[] };
      try {
        essayParsed = typeof essayContent === 'string' ? JSON.parse(essayContent) : essayContent;
      } catch {
        essayParsed = { essays: [] };
      }
      const essays = essayParsed.essays || [];
      if (essays.length > 0) {
        const essayInsertValues = essays.map((e: any, idx: number) => ({
          examId,
          sortOrder: questions.length + idx + 1,
          questionType: 'essay' as const,
          question: e.question || '',
          options: null,
          correctAnswer: e.reference_answer || '',
          explanation: e.reference_answer || '',
          difficulty: (['easy', 'medium', 'hard'].includes(e.difficulty) ? e.difficulty : 'medium') as 'easy' | 'medium' | 'hard',
          score: 10,
          sourceRef: null,
          isEdited: 0,
        }));
        await db.insert(aiGeneratedQuestions).values(essayInsertValues);
        totalCount += essays.length;
      }
    }
    // 更新題庫狀態
    await db.update(aiGeneratedExams).set({
      status: 'ready',
      totalQuestions: totalCount,
      generationPrompt: prompt.substring(0, 1000),
    }).where(eq(aiGeneratedExams.id, examId));
    console.log(`[generateQuestionsAsync] 題庫 ${examId} 成功生成 ${totalCount} 題`);
  } catch (error: any) {
    console.error(`[generateQuestionsAsync] 題庫 ${examId} 出題失敗:`, error);
    // 如果已是重試一次，直接標記為失敗
    if (isRetry) {
      const db2 = await getDb();
      if (db2) {
        const errMsg = `出題失敗（已自動重試）: ${(error.message || '未知錯誤').substring(0, 450)}`;
        await db2.update(aiGeneratedExams).set({
          status: 'error' as any,
          generationPrompt: errMsg,
        }).where(eq(aiGeneratedExams.id, examId));
      }
      return;
    }
    // 自動重試一次（等待3秒後）
    await new Promise(r => setTimeout(r, 3000));
    try {
      console.log(`[generateQuestionsAsync] 題庫 ${examId} 開始自動重試...`);
      // 重設狀態為 generating
      const db3 = await getDb();
      if (db3) {
        await db3.update(aiGeneratedExams).set({ status: 'generating' as any, generationPrompt: null })
          .where(eq(aiGeneratedExams.id, examId));
        // 清除可能部分生成的題目
        await db3.delete(aiGeneratedQuestions).where(eq(aiGeneratedQuestions.examId, examId));
      }
      // 重新執行出題（isRetry=true 避免無限魔迴）
      await generateQuestionsAsync(examId, sourceIds, questionCount, difficulty, essayCount, true);
      console.log(`[generateQuestionsAsync] 題庫 ${examId} 自動重試成功`);
    } catch (retryError: any) {
      console.error(`[generateQuestionsAsync] 題庫 ${examId} 自動重試也失敗:`, retryError);
      const db2 = await getDb();
      if (db2) {
        const errMsg = `出題失敗（已自動重試）: ${(retryError.message || error.message || '未知錯誤').substring(0, 450)}`;
        await db2.update(aiGeneratedExams).set({
          status: 'error' as any,
          generationPrompt: errMsg,
        }).where(eq(aiGeneratedExams.id, examId));
      }
    }
  }
}

// 上傳檔案到 S3 並解析（供 REST API 使用）
export async function uploadAndProcessFile(
  buffer: Buffer,
  originalName: string,
  mimeType: string,
  sourceId: number
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  try {
    const ext = originalName.split('.').pop() || 'pdf';
    const key = `ai-question-sources/${sourceId}_${Date.now()}.${ext}`;
    const { url } = await storagePut(key, buffer, mimeType);
    // 更新 fileUrl
    await db.update(aiQuestionSources).set({ fileUrl: url, fileKey: key }).where(eq(aiQuestionSources.id, sourceId));
    // 解析文字
    let extractedText = '';
    if (mimeType === 'application/pdf' || ext === 'pdf') {
      // 使用系統內建的 pdftotext 命令列工具解析 PDF（完全相容 tsx/ESM 環境）
      const tmpFile = join(tmpdir(), `pdf-${sourceId}-${Date.now()}.pdf`);
      try {
        writeFileSync(tmpFile, buffer);
        extractedText = await new Promise<string>((resolve, reject) => {
          execFile('pdftotext', ['-layout', '-enc', 'UTF-8', tmpFile, '-'], 
            { maxBuffer: 100 * 1024 * 1024 }, // 100MB buffer for large PDFs
            (err, stdout, stderr) => {
              if (err) reject(new Error(`pdftotext failed: ${stderr || err.message}`));
              else resolve(stdout || '');
            }
          );
        });
      } finally {
        try { unlinkSync(tmpFile); } catch {}
      }
    } else if (mimeType.includes('word') || ext === 'docx' || ext === 'doc') {
      // Word 文件：先用 LibreOffice 轉換為 PDF，再用 pdftotext 解析
      try {
        const pdfBuffer = await convertWordToPdf(buffer, originalName);
        // 將轉換後的 PDF 也上傳到 S3
        const pdfKey = `ai-question-sources/${sourceId}_converted_${Date.now()}.pdf`;
        const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, 'application/pdf');
        await db.update(aiQuestionSources).set({ 
          fileUrl: pdfUrl, 
          fileKey: pdfKey,
          fileType: 'pdf',
        }).where(eq(aiQuestionSources.id, sourceId));
        // 用 pdftotext 解析
        const pdfTmpFile = join(tmpdir(), `pdf-${sourceId}-${Date.now()}.pdf`);
        try {
          writeFileSync(pdfTmpFile, pdfBuffer);
          extractedText = await new Promise<string>((resolve, reject) => {
            execFile('pdftotext', ['-layout', '-enc', 'UTF-8', pdfTmpFile, '-'],
              { maxBuffer: 100 * 1024 * 1024 },
              (err, stdout, stderr) => {
                if (err) reject(new Error(`pdftotext failed: ${stderr || err.message}`));
                else resolve(stdout || '');
              }
            );
          });
        } finally {
          try { unlinkSync(pdfTmpFile); } catch {}
        }
      } catch (wordErr: any) {
        // LibreOffice 失敗，備援用 mammoth
        console.warn(`[uploadAndProcessFile] Word 轉 PDF 失敗，改用 mammoth:`, wordErr.message);
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer });
        extractedText = result.value || '';
      }
    }
    const chapters = extractChapters(extractedText);
    await db.update(aiQuestionSources).set({
      extractedText,
      chapters: chapters.length > 0 ? chapters : null,
      status: 'ready',
    }).where(eq(aiQuestionSources.id, sourceId));
  } catch (error: any) {
    await db.update(aiQuestionSources).set({
      status: 'error',
      errorMessage: error.message,
    }).where(eq(aiQuestionSources.id, sourceId));
  }
}
