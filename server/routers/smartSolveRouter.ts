/**
 * 智能題庫模組 Router
 * 功能：解題書上傳 → AI 場次偵測 → 題目拆解 → 學生作答 → AI 批改 → 錯題本
 */
import { z } from "zod";
import { router, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb } from "../db";
import {
  smartSolveBooks,
  smartSolveSessions,
  smartSolveQuestions,
  smartSolveRecords,
  smartBooks,
  smartSolveBookRelations,
  smartBookChapters,
} from "../../drizzle/schema";
import { eq, and, desc, asc, sql, inArray, count, lte, gte, like, or } from "drizzle-orm";
import { storagePut, storageGet } from "../storage";
import { invokeLLM } from "../_core/llm-providers";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { createRequire } from "module";
// lazy-loaded pdf-parse（在函數內用 require 載入，避免 ESM import() 觸發 debug 模式 ENOENT bug）
let _pdfParse: any = null;
async function getPdfParse() {
  if (_pdfParse) return _pdfParse;
  try {
    const req = createRequire(import.meta.url);
    _pdfParse = req('pdf-parse');
    return _pdfParse;
  } catch {
    return null;
  }
}

// ===== 輔助函數 =====

/** 清理 LLM 回傳文字中的非法 JSON 控制字元（避免 JSON parse 錯誤）
 * 保留 \n（換行）、\r（回車）、\t（tab），移除其他 U+0000-U+001F 控制字元
 */
function sanitizeLLMText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

/** 解析 LLM JSON 回應 */
function parseLLMJson<T>(rawContent: unknown): T | null {
  try {
    const rawStr = Array.isArray(rawContent)
      ? rawContent.filter((c: { type: string; text?: string }) => c.type === "text").map((c: { type: string; text?: string }) => c.text).join("")
      : (rawContent as string) || "{}";
    const content = sanitizeLLMText(rawStr);
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

/** 取得 PDF 頁數（使用 pdf-parse） */
async function getPdfPageCount(pdfPath: string): Promise<number> {
  try {
    const { PDFDocument } = await import("pdf-lib");
    const buf = fs.readFileSync(pdfPath);
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
    return doc.getPageCount();
  } catch {
    return 0;
  }
}

/** 提取 PDF 文字（逐頁） */
async function extractPdfText(pdfPath: string): Promise<{
  fullText: string;
  pageTexts: Array<{ page: number; text: string }>;
}> {
  const pageTexts: Array<{ page: number; text: string }> = [];
  let fullText = "";
  try {
    // 使用 lazy require 載入 pdf-parse（避免 ESM import() 觸發 debug 模式 ENOENT bug）
    const pdfParse = await getPdfParse();
    if (!pdfParse) throw new Error('pdf-parse 載入失敗');
    const buf = fs.readFileSync(pdfPath);
    let collectedPages: string[] = [];
    await pdfParse(buf, {
      pagerender: (pageData: any) => {
        return pageData.getTextContent().then((tc: any) => {
          let lastY: number | null = null;
          let text = "";
          for (const item of tc.items) {
            if (lastY !== null && Math.abs((item as any).transform[5] - lastY) > 5) {
              text += "\n";
            }
            text += (item as any).str;
            lastY = (item as any).transform[5];
          }
          collectedPages.push(text);
          return text;
        });
      },
    });
    for (let i = 0; i < collectedPages.length; i++) {
      const text = collectedPages[i].trim();
      pageTexts.push({ page: i + 1, text });
      fullText += text + "\n";
    }
  } catch (e) {
    console.error("[smartSolve] extractPdfText error:", e);
  }
  return { fullText, pageTexts };
}

/** 下載 PDF 到暫存路徑 */
async function downloadPdf(url: string, suffix: string): Promise<string> {
  const encodedUrl = url.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, "%20");
  const response = await fetch(encodedUrl);
  if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status}`);
  const buf = Buffer.from(await response.arrayBuffer());
  const tmpPath = path.join(os.tmpdir(), `smartsolve-${suffix}-${Date.now()}.pdf`);
  fs.writeFileSync(tmpPath, buf);
  return tmpPath;
}

// ===== 管理後台 Router =====
export const smartSolveAdminRouter = router({
  /** 取得所有解題書列表 */
  list: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const books = await db2
      .select({
        id: smartSolveBooks.id,
        bookId: smartSolveBooks.bookId,
        title: smartSolveBooks.title,
        year: smartSolveBooks.year,
        author: smartSolveBooks.author,
        totalPages: smartSolveBooks.totalPages,
        processingStatus: smartSolveBooks.processingStatus,
        processingStep: smartSolveBooks.processingStep,
        isPublic: smartSolveBooks.isPublic,
        sortOrder: smartSolveBooks.sortOrder,
        category: smartSolveBooks.category,
        createdAt: smartSolveBooks.createdAt,
        updatedAt: smartSolveBooks.updatedAt,
      })
      .from(smartSolveBooks)
      .orderBy(asc(smartSolveBooks.sortOrder), desc(smartSolveBooks.createdAt));

    // 取得關聯教科書標題
    const bookIds = [...new Set(books.map(b => b.bookId))];
    let smartBookMap: Record<number, string> = {};
    if (bookIds.length > 0) {
      const smartBookRows = await db2
        .select({ id: smartBooks.id, title: smartBooks.title })
        .from(smartBooks)
        .where(inArray(smartBooks.id, bookIds));
      for (const row of smartBookRows) {
        smartBookMap[row.id] = row.title;
      }
    }

    // 取得每本解題書的場次數量
    const sessionCounts = await db2
      .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
      .from(smartSolveSessions)
      .groupBy(smartSolveSessions.solveBookId);
    const sessionCountMap: Record<number, number> = {};
    for (const row of sessionCounts) {
      sessionCountMap[row.solveBookId] = Number(row.cnt);
    }

    return books.map(b => ({
      ...b,
      smartBookTitle: smartBookMap[b.bookId] ?? "（未知教科書）",
      sessionCount: sessionCountMap[b.id] ?? 0,
    }));
  }),

  /** 取得單本解題書詳情（含場次） */
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.id));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 取得關聯教科書
      const [smartBook] = await db2
        .select({ id: smartBooks.id, title: smartBooks.title, pdfUrl: smartBooks.pdfUrl })
        .from(smartBooks)
        .where(eq(smartBooks.id, book.bookId));

      // 取得場次列表（含題目數量）
      const sessions = await db2
        .select()
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.id))
        .orderBy(asc(smartSolveSessions.sortOrder));

      const sessionIds = sessions.map(s => s.id);
      let questionCounts: Record<number, number> = {};
      if (sessionIds.length > 0) {
        const qcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.sessionId, sessionIds))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of qcRows) {
          questionCounts[row.sessionId] = Number(row.cnt);
        }
      }

      // 取得解題書 PDF URL（signed）
      let pdfUrl = book.pdfUrl;
      if (book.pdfKey) {
        try {
          const { url } = await storageGet(book.pdfKey);
          pdfUrl = url;
        } catch {}
      }

      return {
        book: { ...book, pdfUrl },
        smartBook: smartBook ?? null,
        sessions: sessions.map(s => ({ ...s, questionCount: questionCounts[s.id] ?? 0 })),
      };
    }),

  /** 上傳解題書 PDF */
  upload: adminProcedure
    .input(z.object({
      bookId: z.number(),          // 關聯的教科書 ID
      title: z.string().min(1),
      year: z.number().optional(),
      pdfBase64: z.string(),
      fileName: z.string(),
      bookType: z.enum(['by_session', 'by_topic']).optional().default('by_session'),  // 書本類型
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 確認教科書存在
      const [smartBook] = await db2.select({ id: smartBooks.id }).from(smartBooks).where(eq(smartBooks.id, input.bookId));
      if (!smartBook) throw new TRPCError({ code: "NOT_FOUND", message: "關聯教科書不存在" });

      // 上傳 PDF 到 S3
      const pdfBuffer = Buffer.from(input.pdfBase64, "base64");
      const pdfKey = `smart-solve-books/${Date.now()}-${input.fileName}`;
      const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, "application/pdf");

      // 儲存暫存 PDF
      const tmpPath = path.join(os.tmpdir(), `smartsolve-upload-${Date.now()}.pdf`);
      fs.writeFileSync(tmpPath, pdfBuffer);

      // 取得頁數
      const totalPages = await getPdfPageCount(tmpPath);

      // 建立解題書記錄
      const [result] = await db2.insert(smartSolveBooks).values({
        bookId: input.bookId,
        title: input.title,
        year: input.year,
        pdfUrl,
        pdfKey,
        totalPages,
        bookType: input.bookType ?? 'by_session',
        processingStatus: "pending",
        processingStep: "等待 AI 場次偵測...",
        createdBy: ctx.user.id,
      });
      const solveBookId = (result as any).insertId;

      // 清除暫存
      try { fs.unlinkSync(tmpPath); } catch {}

      return { success: true, solveBookId };
    }),

  /** AI 自動偵測場次（考試年份/場次分割） */
  detectSessions: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      // 場次分類方式
      sessionMode: z.enum(['auto', 'chapter', 'exam_year', 'topic']).optional().default('auto'),
      // 拆解特性設定（偵測完成後套用到所有場次）
      questionTypeHint: z.enum(['multiple_choice_only', 'essay_only', 'mixed', 'auto']).optional().default('auto'),
      hasAnswer: z.boolean().optional().default(true),
      hasExplanation: z.boolean().optional().default(true),
      sourceCategory: z.enum(['university_exam', 'national_exam', 'mixed', 'unknown']).optional().default('unknown'),
      decomposeNotes: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 更新狀態
      await db2.update(smartSolveBooks).set({
        processingStatus: "detecting",
        processingStep: "正在下載 PDF...",
      }).where(eq(smartSolveBooks.id, input.solveBookId));

      // 背景執行
      setImmediate(async () => {
        let tmpPath: string | null = null;
        try {
          // 下載 PDF
          tmpPath = await downloadPdf(book.pdfUrl, `detect-${input.solveBookId}`);

          await db2.update(smartSolveBooks).set({ processingStep: "正在提取文字..." }).where(eq(smartSolveBooks.id, input.solveBookId));

          // 提取文字
          const { fullText, pageTexts } = await extractPdfText(tmpPath);
          const totalPages = pageTexts.length;

          // ===== 第一步：分析目錄格式，支援多種格式 =====
          const tocPageCount = Math.min(20, pageTexts.length);
          const tocPages = pageTexts.slice(0, tocPageCount).map(p => p.text).join("\n");

          const uniqueMatches: Array<{ title: string; startPage: number }> = [];

          // ===== 書本類型：按主題（by_topic）=====
          // 偵測「第N部分 標題」和「主題N 標題」格式
          const bookTypeField = (book as any).bookType ?? 'by_session';
          if (bookTypeField === 'by_topic' || input.sessionMode === 'topic') {
            await db2.update(smartSolveBooks).set({ processingStep: '偵測部分和主題格式...' }).where(eq(smartSolveBooks.id, input.solveBookId));

            const topicTocLines = tocPages.split('\n');
            // 用 partNum|topicNum 組合 key 避免不同部分的同名主題號衝突
            const topicMatchesFull: Array<{ partNum: number; partTitle: string; topicNum: number; title: string; pageLabel: string }> = [];
            const seenKeys = new Set<string>(); // partNum|topicNum
            const partLineRegex = /^第(\d+)部分\s+(.+?)(?:\s+\d+-\d+)?\s*$/;
            const topicLineRegex2 = /^主題(\d+)\s+([^\d].+?)\s*$/;
            // 題型行：用來找主題的起始頁碼
            // 格式1（同行）：題型N.1 ... P-M
            const qtypeWithPageRegex2 = /^題型(\d+)\.1\s+.+?\s+(\d+)\s*-\s*(\d+)\s*$/;
            // 格式2（跨行）：題型N.1 開頭，頁碼在下一行
            const qtypeStartRegex2 = /^題型(\d+)\.1\s+/;
            const pageNMRegex = /^(\d+)\s*-\s*(\d+)\s*$/; // 純頁碼行

            // 第一過：收集所有部分、主題、題型頁碼
            let currentPartNum = 0;
            let currentPartTitle = '';
            // 用 partNum|topicNum -> pageLabel 存傲首頁碼
            const topicFirstPageMap2 = new Map<string, string>();
            // lastQtypeKey: 記錄正在追蹤的題型行 key（頁碼可能在後面 1-3 行）
            let lastQtypeKey: string | null = null;
            // 也記錄一個「行內含頁碼」的 regex，用於在後續行中搜尋
            const inlinePageRegex = /(\d+)\s*-\s*(\d+)\s*$/; // 行尾的頁碼格式

            for (let ti = 0; ti < topicTocLines.length; ti++) {
              const trimmed = topicTocLines[ti].trim();
              if (!trimmed) { lastQtypeKey = null; continue; }

              // 偵測部分行（優先，避免誤匹配）
              const pm = partLineRegex.exec(trimmed);
              if (pm && !trimmed.startsWith('題型') && !trimmed.startsWith('主題')) {
                currentPartNum = parseInt(pm[1]);
                currentPartTitle = pm[2].replace(/[.\s]+$/, '').trim();
                lastQtypeKey = null;
                continue;
              }

              // 偵測題型行（同行含頁碼）
              const qmFull = qtypeWithPageRegex2.exec(trimmed);
              if (qmFull) {
                const topicNum = parseInt(qmFull[1]);
                const pageNum = parseInt(qmFull[2]);
                const pageKey = `${currentPartNum}|${topicNum}`;
                if (!topicFirstPageMap2.has(pageKey)) {
                  topicFirstPageMap2.set(pageKey, `${pageNum}-${qmFull[3]}`);
                }
                lastQtypeKey = null;
                continue;
              }

              // 偵測題型行開頭（頁碼在後面 1-3 行）
              const qmStart = qtypeStartRegex2.exec(trimmed);
              if (qmStart) {
                // 先在同一行末尾找頁碼（如 「題型3.1 ... 3-1」）
                const inlineMatch = inlinePageRegex.exec(trimmed);
                const topicNum = parseInt(qmStart[1]);
                const pageKey = `${currentPartNum}|${topicNum}`;
                if (inlineMatch && !topicFirstPageMap2.has(pageKey)) {
                  topicFirstPageMap2.set(pageKey, `${inlineMatch[1]}-${inlineMatch[2]}`);
                  lastQtypeKey = null;
                } else {
                  // 頁碼在後面的行，設置 lastQtypeKey 繼續追蹤
                  lastQtypeKey = pageKey;
                }
                continue;
              }

              // 如果正在追蹤題型行的頁碼，在當前行中搜尋頁碼
              if (lastQtypeKey !== null) {
                // 嘗試純頁碼行（如 "3-1"）
                const pnm = pageNMRegex.exec(trimmed);
                if (pnm) {
                  if (!topicFirstPageMap2.has(lastQtypeKey)) {
                    topicFirstPageMap2.set(lastQtypeKey, `${pnm[1]}-${pnm[2]}`);
                  }
                  lastQtypeKey = null;
                  continue;
                }
                // 嘗試行尾頁碼（如 "...第1題） ....  3-1"）
                const inlineMatch2 = inlinePageRegex.exec(trimmed);
                if (inlineMatch2) {
                  if (!topicFirstPageMap2.has(lastQtypeKey)) {
                    topicFirstPageMap2.set(lastQtypeKey, `${inlineMatch2[1]}-${inlineMatch2[2]}`);
                  }
                  lastQtypeKey = null;
                  continue;
                }
                // 如果是新的題型行或主題行，停止追蹤
                if (/^題型\d+\./.test(trimmed) || /^主題\d+/.test(trimmed) || /^第\d+部分/.test(trimmed)) {
                  lastQtypeKey = null;
                  // 不 continue，繼續處理這一行
                } else {
                  // 繼續追蹤（可能是跨行的題目標題）
                  continue;
                }
              }

              // 偵測主題行
              const tm = topicLineRegex2.exec(trimmed);
              if (tm && !trimmed.startsWith('題型')) {
                const topicNum = parseInt(tm[1]);
                const rawTitle = tm[2].replace(/[.\s]+$/, '').trim();
                const key = `${currentPartNum}|${topicNum}`;
                if (rawTitle && !seenKeys.has(key)) {
                  seenKeys.add(key);
                  topicMatchesFull.push({
                    partNum: currentPartNum,
                    partTitle: currentPartTitle,
                    topicNum,
                    title: `主題${topicNum} ${rawTitle}`,
                    pageLabel: ''
                  });
                }
              }
            }

            // 補上頁碼
            for (const tp of topicMatchesFull) {
              const key = `${tp.partNum}|${tp.topicNum}`;
              if (topicFirstPageMap2.has(key)) {
                tp.pageLabel = topicFirstPageMap2.get(key)!;
              }
            }
            const validTopicMatches = topicMatchesFull.filter(tp => tp.pageLabel);
            console.log(`[smartSolve] topic scan: found ${topicMatchesFull.length} topics, ${validTopicMatches.length} with page labels`);
            console.log(`[smartSolve] topicFirstPageMap2:`, JSON.stringify(Object.fromEntries(topicFirstPageMap2)));

            if (validTopicMatches.length >= 2) {
              await db2.update(smartSolveBooks).set({ processingStep: `偵測到 ${validTopicMatches.length} 個主題，揃描全書找實際頁碼...` }).where(eq(smartSolveBooks.id, input.solveBookId));
              // 動態偵測目錄頁結束位置：目錄頁的特徵是包含大量點線（....）
              // 找到第一個不是目錄格式的頁面（即正文頁）
              const isTocPage = (text: string) => {
                const dotMatches = text.match(/\.{3,}|\u2026/g) || [];
                return dotMatches.length >= 3; // 目錄頁包含 3 次以上點線
              };
              // 找到第一個非目錄頁的索引（從第 3 頁開始）
              let bodyStartIdx = 2;
              for (let bi = 2; bi < Math.min(tocPageCount + 5, pageTexts.length); bi++) {
                if (!isTocPage(pageTexts[bi].text)) {
                  bodyStartIdx = bi;
                  break;
                }
              }
              console.log(`[smartSolve] topic scan: bodyStartIdx=${bodyStartIdx}, PDF頁=${pageTexts[bodyStartIdx]?.page}`);
              const bodyPages = pageTexts.slice(bodyStartIdx);
              for (const tp of validTopicMatches) {
                const [partNumStr, pageNumStr] = tp.pageLabel.split('-');
                const partNum = parseInt(partNumStr);
                // 用 partNum-pageNum 格式在正文頁找實際 PDF 頁碼
                const labelPattern = new RegExp(`(?<!\\d)${partNum}-\\s*${pageNumStr}(?!\\d)`);
                const found = bodyPages.find(p => labelPattern.test(p.text));
                if (found) {
                  // 將部分資訊存入 title 中（格式：「[第N部分 標題] 主題M 標題」）
                  const fullTitle = tp.partTitle
                    ? `[第${tp.partNum}部分 ${tp.partTitle}] ${tp.title}`
                    : tp.title;
                  uniqueMatches.push({ title: fullTitle, startPage: found.page });
                } else {
                  console.log(`[smartSolve] topic scan: 找不到頁碼 ${tp.pageLabel} 對應的 PDF 頁（主題: ${tp.title}）`);
                }
              }
              uniqueMatches.sort((a, b) => a.startPage - b.startPage);
              console.log(`[smartSolve] detectSessions: topic scan found ${uniqueMatches.length} topics`);
            }
          }

          // --- 策略 A：章節標題掃描 ---
          // 支援三種目錄格式：
          // 格式1（單行）：「第一章    財務報導之觀念架構...........  1-1」
          // 格式2（三行）：「第X章\n\n標題...\n\nX-1」
          // 格式3（二行）：「第X章\n\n標題... 10- 1」（頁碼在標題行末尾）
          const chapterTocLines = tocPages.split('\n');
          const chapterTocMatches: Array<{ chapterNum: string; title: string; pageLabel: string }> = [];
          const seenChapterNums = new Set<string>(); // 去重：確保每個章號只出現一次
          // 單行格式 Regex：「第X章 標題... X-1」（允許空格、點線）
          const singleLineChapterRegex = /^(第[一二三四五六七八九十百千万十一十二十三十四十五十六十七十八十九二十\d]+章)\s+(.+?)\s*(\d{1,2})\s*-\s*1\s*$/;
          // 三行/二行格式：章號單獨一行
          const chapterNumRegex = /^第[一二三四五六七八九十百千万十一十二十三十四十五十六十七十八十九二十\d]+章$/;
          for (let ci = 0; ci < chapterTocLines.length; ci++) {
            const cline = chapterTocLines[ci].trim();
            // 嘗試單行格式
            const singleMatch = singleLineChapterRegex.exec(cline);
            if (singleMatch) {
              const chapterNum = singleMatch[1];
              const rawTitle = singleMatch[2].replace(/[.．。·\s]+$/, '').trim();
              const chapNumDigit = singleMatch[3];
              const pageLabel = `${chapNumDigit}-1`;
              if (rawTitle && !seenChapterNums.has(chapterNum)) {
                seenChapterNums.add(chapterNum);
                chapterTocMatches.push({ chapterNum, title: `${chapterNum} ${rawTitle}`, pageLabel });
              }
              continue;
            }
            // 嘗試三行/二行格式（章號單獨一行）
            if (chapterNumRegex.test(cline)) {
              const chapterNum = cline;
              let ti = ci + 1;
              while (ti < chapterTocLines.length && !chapterTocLines[ti].trim()) ti++;
              if (ti >= chapterTocLines.length) continue;
              const titleLine = chapterTocLines[ti].trim();
              let pageLabel: string | null = null;
              let title: string;
              const sameLineMatch = titleLine.match(/(\d{1,2})\s*-\s*1\s*$/);
              if (sameLineMatch) {
                pageLabel = sameLineMatch[0].replace(/\s/g, '');
                title = titleLine.replace(/[.．。\s]+\d{1,2}\s*-\s*1\s*$/, '').trim();
              } else {
                title = titleLine.replace(/\.{3,}.*$/, '').trim();
                let pi = ti + 1;
                while (pi < chapterTocLines.length && !chapterTocLines[pi].trim()) pi++;
                if (pi < chapterTocLines.length) {
                  const nextLine = chapterTocLines[pi].trim();
                  if (/^\d{1,2}\s*-\s*1$/.test(nextLine)) {
                    pageLabel = nextLine.replace(/\s/g, '');
                  }
                }
              }
              if (pageLabel && title && !seenChapterNums.has(chapterNum)) {
                seenChapterNums.add(chapterNum);
                chapterTocMatches.push({ chapterNum, title: `${chapterNum} ${title}`, pageLabel });
              }
            }
          }

          if (chapterTocMatches.length >= 2) {
            // 找到章節格式！需要掃描全書找到實際 PDF 頁碼
            await db2.update(smartSolveBooks).set({ processingStep: `偵測到章節格式（${chapterTocMatches.length}章），掃描全書找實際頁碼...` }).where(eq(smartSolveBooks.id, input.solveBookId));

            // 對每個章節，在 pageTexts 中找到該章節的第一頁（標記為 "X-1"）
            // 跳過前 2 頁（目錄），允許空格（如 "10- 1"），用邊界避免 "9-1" 匹配到 "19-1"
            for (const ch of chapterTocMatches) {
              // 從 pageLabel 提取章節數字（如 "10-1" → 10）
              const chapNumStr = ch.pageLabel.split('-')[0].trim();
              // 匹配 "10-1" 或 "10- 1"，前後不能緊接數字
              const labelPattern = new RegExp(`(?<!\\d)${chapNumStr}-\\s*1(?!\\d)`);
              const found = pageTexts.slice(2).find(p => labelPattern.test(p.text));
              if (found) {
                uniqueMatches.push({ title: ch.title, startPage: found.page });
              }
            }
            uniqueMatches.sort((a, b) => a.startPage - b.startPage);
            console.log(`[smartSolve] detectSessions: chapter scan found ${uniqueMatches.length} chapters`);
          }

          // --- 策略 B：年份考試標題（如：「113年臺灣大學……」）---
          // 做法：先從目錄抓出唯一標題，再全書揃尋找標題實際出現的 PDF 頁碼
          // sessionMode='chapter' 時強制用策略 A，sessionMode='exam_year' 時跳過策略 A、強制用策略 B
          // auto 模式：策略 A 已找到 ≥ 2 個章節時，不再執行策略 B
          if (input.sessionMode === 'chapter') {
            // 強制用策略 A，不再執行策略 B
            console.log(`[smartSolve] sessionMode=chapter, 強制用策略 A`);
          } else if (input.sessionMode === 'exam_year') {
            // 強制用策略 B，清除策略 A 的結果
            uniqueMatches.length = 0;
            console.log(`[smartSolve] sessionMode=exam_year, 強制用策略 B`);
          }
          // auto 模式下：策略 A 已找到足夠章節 → 跳過策略 B
          if (uniqueMatches.length < 2 && input.sessionMode !== 'chapter') {
            await db2.update(smartSolveBooks).set({ processingStep: "偵測考試來源格式，掃描全書找實際頁碼..." }).where(eq(smartSolveBooks.id, input.solveBookId));

            // 從目錄文字抓出所有「年份+考試名稱」標題（去除點線和頁碼）
            const examTitleRegex = /(\d{2,3}年[^\n]{4,60}(?:大學|研究所|學院|考試|高考|普考|初等|地特|身障|原住民|警察|關務|外交|司法|調查|移民|特考|特種考試)[^\n]{0,30})/g;
            const rawExamTitles: string[] = [];
            const seenTitles = new Set<string>();
            let em: RegExpExecArray | null;
            while ((em = examTitleRegex.exec(tocPages)) !== null) {
              // 去除末尾的點線和頁碼
              const clean = em[1].trim().replace(/[\s\.\u00b7\u2026]+\d*\s*$/, "").replace(/[（(][^）)]*[）)]$/, "").trim();
              if (clean.length >= 6 && !seenTitles.has(clean)) {
                seenTitles.add(clean);
                rawExamTitles.push(clean);
              }
            }

            if (rawExamTitles.length >= 2) {
              // 先找出目錄頁（同一頁出現 3 個以上標題的頁）
              const tocPageNums = new Set<number>();
              for (const pt of pageTexts) {
                const matchCount = rawExamTitles.filter(t => pt.text.includes(t)).length;
                if (matchCount >= 3) tocPageNums.add(pt.page);
              }

              // 對每個標題，找第一個「非目錄頁」包含該標題的 PDF 頁
              for (const title of rawExamTitles) {
                const found = pageTexts.find(pt => !tocPageNums.has(pt.page) && pt.text.includes(title));
                if (found && !uniqueMatches.find(r => r.startPage === found.page)) {
                  uniqueMatches.push({ title, startPage: found.page });
                }
              }
              uniqueMatches.sort((a, b) => a.startPage - b.startPage);
              console.log(`[smartSolve] detectSessions: exam-source scan found ${uniqueMatches.length} sessions`);
            }
          }

          console.log(`[smartSolve] detectSessions: found ${uniqueMatches.length} sessions (scanned ${tocPageCount} TOC pages)`);
          console.log(`[smartSolve] TOC text (first 2000 chars):`, tocPages.slice(0, 2000));

          let aiSessions: Array<{ title: string; examCategory: string; examSubject: string; startPage: number; endPage: number }> = [];

          if (uniqueMatches.length >= 2) {
            // Regex 成功找到場次，直接使用，不需要 AI
            // 章節模式：找出最後一章的實際結束頁（不用 totalPages）
            let lastChapterEndPage = totalPages;
            if (input.sessionMode === 'chapter' && uniqueMatches.length > 0) {
              // 最後一章的章號（如 18）
              const lastChap = uniqueMatches[uniqueMatches.length - 1];
              const lastChapNumStr = lastChap.title.match(/第(\d+|一|二|三|四|五|六|七|八|九|十|十一|十二|十三|十四|十五|十六|十七|十八|十九|二十)章/)?.[1];
              const chineseNums: Record<string, number> = { '一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'十一':11,'十二':12,'十三':13,'十四':14,'十五':15,'十六':16,'十七':17,'十八':18,'十九':19,'二十':20 };
              const parsedChapNum = lastChapNumStr ? parseInt(lastChapNumStr) : 0; const lastChapNum = lastChapNumStr ? (chineseNums[lastChapNumStr] !== undefined ? chineseNums[lastChapNumStr] : (parsedChapNum || 0)) : 0;
              if (lastChapNum > 0) {
                // 找到最後一章的最後一頁：即「包含 {lastChapNum}-」的最後一頁
                const chapPagePattern = new RegExp(`(?<!\\d)${lastChapNum}-\\s*\\d+(?!\\d)`);
                const lastChapPages = pageTexts.filter(p => p.page >= lastChap.startPage && chapPagePattern.test(p.text));
                if (lastChapPages.length > 0) {
                  lastChapterEndPage = lastChapPages[lastChapPages.length - 1].page;
                  console.log(`[smartSolve] 最後一章結束頁: ${lastChapterEndPage}`);
                }
              }
            }
            // 計算 endPage
            for (let i = 0; i < uniqueMatches.length; i++) {
              const next = uniqueMatches[i + 1];
              const endPage = next ? next.startPage - 1 : lastChapterEndPage;
              const title = uniqueMatches[i].title;
              // 從標題提取 examCategory 和 examSubject
              const subjectMatch = title.match(/[（(]([^）)]+)[）)]/);
              const examSubject = subjectMatch ? subjectMatch[1] : "";
              const examCategory = title.replace(/[（(][^）)]+[）)]/, "").replace(/\d+年/, "").trim();
              aiSessions.push({
                title,
                examCategory,
                examSubject,
                startPage: uniqueMatches[i].startPage,
                endPage,
              });
            }
            await db2.update(smartSolveBooks).set({ processingStep: `Regex 解析完成，共 ${aiSessions.length} 個場次` }).where(eq(smartSolveBooks.id, input.solveBookId));
          } else {
            // Regex 找不到，才用 AI（但嚴格限制只能用文字中出現的內容）
            await db2.update(smartSolveBooks).set({ processingStep: "AI 分析場次中..." }).where(eq(smartSolveBooks.id, input.solveBookId));
            
            // 取前 40000 字
            const tocText = fullText.slice(0, 40000);
            const pageIndex = pageTexts.slice(0, 60).map(p => `第${p.page}頁: ${p.text.slice(0, 200).replace(/\n/g, ' ')}`).join("\n");

            const response = await invokeLLM({
              messages: [
                {
                  role: "system",
                  content: `你是一個考試解題書分析專家。請從以下「實際提取的目錄文字」中識別考試場次。

【重要限制】：
- 只能使用文字中「實際出現」的考試名稱和頁碼
- 絕對不能自行推測、補充或捏造任何場次
- 如果文字中只有114年的考試，就只能回傳114年的場次
- 每個場次的 startPage 必須是文字中實際出現的數字
- 若完全找不到場次，回傳 1 個場次（整本書，startPage=1, endPage=${totalPages}）

提取欄位：
- title：文字中實際出現的完整考試名稱
- examCategory：考試類別（從 title 提取）
- examSubject：科目（從 title 括號內提取）
- startPage：文字中實際出現的頁碼數字
- endPage：下一場次 startPage - 1（最後一個 = ${totalPages}）

只回傳 JSON，不要其他文字`,
                },
                {
                  role: "user",
                  content: `解題書名稱：${book.title}\n總頁數：${totalPages}\n\n目錄文字（前40000字，請只使用此文字中的內容）：\n\n${tocText}`,
                },
              ],
              response_format: {
                type: "json_schema",
                json_schema: {
                  name: "sessions",
                  strict: true,
                  schema: {
                    type: "object",
                    properties: {
                      sessions: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            title: { type: "string" },
                            examCategory: { type: "string" },
                            examSubject: { type: "string" },
                            startPage: { type: "integer" },
                            endPage: { type: "integer" },
                          },
                          required: ["title", "examCategory", "examSubject", "startPage", "endPage"],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ["sessions"],
                    additionalProperties: false,
                  },
                },
              },
            });

            const rawContent = response?.choices?.[0]?.message?.content;
            const parsed = parseLLMJson<{ sessions: Array<{ title: string; examCategory: string; examSubject: string; startPage: number; endPage: number }> }>(rawContent);
            aiSessions = parsed?.sessions ?? [];
            
            // 驗證：過濾掉頁碼超過總頁數的場次（AI 幻覺保護）
            aiSessions = aiSessions.filter(s => s.startPage > 0 && s.startPage <= totalPages + 10);
          }

          // 清除舊場次
          await db2.delete(smartSolveSessions).where(eq(smartSolveSessions.solveBookId, input.solveBookId));

          // 插入新場次（套用拆解特性設定）
          if (aiSessions.length > 0) {
            await db2.insert(smartSolveSessions).values(
              aiSessions.map((s, idx) => ({
                solveBookId: input.solveBookId,
                bookId: book.bookId,
                title: s.title,
                examCategory: s.examCategory || null,
                examSubject: s.examSubject || null,
                startPage: s.startPage,
                endPage: s.endPage,
                sortOrder: idx,
                source: "ai_detected" as const,
                // 套用拆解特性
                questionTypeHint: input.questionTypeHint ?? 'auto',
                hasAnswer: input.hasAnswer ? 1 : 0,
                hasExplanation: input.hasExplanation ? 1 : 0,
                sourceCategory: input.sourceCategory ?? 'unknown',
                decomposeNotes: input.decomposeNotes ?? null,
              }))
            );
          }

          await db2.update(smartSolveBooks).set({
            processingStatus: "ready",
            processingStep: `偵測完成，共 ${aiSessions.length} 個場次`,
          }).where(eq(smartSolveBooks.id, input.solveBookId));

        } catch (e: any) {
          console.error("[smartSolve] detectSessions error:", e);
          await db2.update(smartSolveBooks).set({
            processingStatus: "failed",
            processingStep: `偵測失敗: ${e?.message ?? "未知錯誤"}`,
          }).where(eq(smartSolveBooks.id, input.solveBookId));
        } finally {
          if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
        }
      });

      return { success: true, message: "AI 場次偵測已開始，請稍候..." };
    }),

  /** 手動新增場次 */
  addSession: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      title: z.string().min(1),
      examCategory: z.string().optional(),
      examSubject: z.string().optional(),
      startPage: z.number().min(1),
      endPage: z.number().min(1),
      questionTypeHint: z.enum(['multiple_choice_only', 'essay_only', 'mixed', 'auto']).optional(),
      hasAnswer: z.boolean().optional(),
      hasExplanation: z.boolean().optional(),
      sourceCategory: z.enum(['university_exam', 'national_exam', 'mixed', 'unknown']).optional(),
      decomposeNotes: z.string().max(500).optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select({ bookId: smartSolveBooks.bookId }).from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 取得最大 sortOrder
      const [maxOrder] = await db2
        .select({ maxOrder: sql<number>`MAX(sort_order)` })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.solveBookId));

      const [result] = await db2.insert(smartSolveSessions).values({
        solveBookId: input.solveBookId,
        bookId: book.bookId,
        title: input.title,
        examCategory: input.examCategory ?? null,
        examSubject: input.examSubject ?? null,
        startPage: input.startPage,
        endPage: input.endPage,
        sortOrder: (maxOrder?.maxOrder ?? 0) + 1,
        source: "manual",
        questionTypeHint: input.questionTypeHint ?? 'auto',
        hasAnswer: input.hasAnswer !== undefined ? (input.hasAnswer ? 1 : 0) : 1,
        hasExplanation: input.hasExplanation !== undefined ? (input.hasExplanation ? 1 : 0) : 1,
        sourceCategory: input.sourceCategory ?? 'unknown',
        decomposeNotes: input.decomposeNotes ?? null,
      });
      return { success: true, sessionId: (result as any).insertId };
    }),

  /** 更新場次 */
  updateSession: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().min(1).optional(),
      examCategory: z.string().optional(),
      examSubject: z.string().optional(),
      startPage: z.number().min(1).optional(),
      endPage: z.number().min(1).optional(),
      questionTypeHint: z.enum(['multiple_choice_only', 'essay_only', 'mixed', 'auto']).optional(),
      hasAnswer: z.boolean().optional(),
      hasExplanation: z.boolean().optional(),
      sourceCategory: z.enum(['university_exam', 'national_exam', 'mixed', 'unknown']).optional(),
      decomposeNotes: z.string().max(500).optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...fields } = input;
      const updateData: Record<string, any> = {};
      if (fields.title !== undefined) updateData.title = fields.title;
      if (fields.examCategory !== undefined) updateData.examCategory = fields.examCategory;
      if (fields.examSubject !== undefined) updateData.examSubject = fields.examSubject;
      if (fields.startPage !== undefined) updateData.startPage = fields.startPage;
      if (fields.endPage !== undefined) updateData.endPage = fields.endPage;
      if (fields.questionTypeHint !== undefined) updateData.questionTypeHint = fields.questionTypeHint;
      if (fields.hasAnswer !== undefined) updateData.hasAnswer = fields.hasAnswer ? 1 : 0;
      if (fields.hasExplanation !== undefined) updateData.hasExplanation = fields.hasExplanation ? 1 : 0;
      if (fields.sourceCategory !== undefined) updateData.sourceCategory = fields.sourceCategory;
      if (fields.decomposeNotes !== undefined) updateData.decomposeNotes = fields.decomposeNotes;
      await db2.update(smartSolveSessions).set(updateData).where(eq(smartSolveSessions.id, id));
      return { success: true };
    }),

  /** 刪除場次（含題目） */
  deleteSession: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveQuestions).where(eq(smartSolveQuestions.sessionId, input.id));
      await db2.delete(smartSolveSessions).where(eq(smartSolveSessions.id, input.id));
      return { success: true };
    }),

  /** 批次刪除場次 */
  batchDeleteSessions: adminProcedure
    .input(z.object({ ids: z.array(z.number()) }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      if (input.ids.length === 0) return { deleted: 0 };
      await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.sessionId, input.ids));
      await db2.delete(smartSolveSessions).where(inArray(smartSolveSessions.id, input.ids));
      return { deleted: input.ids.length };
    }),

  /** AI 自動拆解場次題目（逐頁逐題拆解） */
  extractQuestions: adminProcedure
    .input(z.object({
      sessionId: z.number(),
      questionTypeHint: z.enum(['auto', 'multiple_choice_only', 'essay_only', 'mixed']).optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [session] = await db2.select().from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
      if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "場次不存在" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, session.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 背景逐頁拆解（每 3 頁一組送 AI，結果即時存入 DB）
      setImmediate(async () => {
        let tmpPath: string | null = null;
        try {
          // 先清除舊題目
          await db2.delete(smartSolveQuestions).where(eq(smartSolveQuestions.sessionId, input.sessionId));

          tmpPath = await downloadPdf(book.pdfUrl, `extract-${input.sessionId}`);
          const { pageTexts } = await extractPdfText(tmpPath);

          // 取場次頁面，分組
          // 解題書申論題一道題可能跨 4-6 頁（爭點解析+解題架構+擬答+實務怎麼說），申論題場次用較大的 chunk
          const sessionPages = pageTexts.filter(p => p.page >= (session.startPage ?? 1) && p.page <= (session.endPage ?? 9999));
          const typeHintForChunk = input.questionTypeHint ?? session.questionTypeHint ?? 'auto';
          const PAGES_PER_CHUNK = (typeHintForChunk === 'essay_only') ? 8 : 3;
          const chunks: Array<typeof sessionPages> = [];
          for (let i = 0; i < sessionPages.length; i += PAGES_PER_CHUNK) {
            chunks.push(sessionPages.slice(i, i + PAGES_PER_CHUNK));
          }

          // 拆解特性提示（前端傳入的優先，其次用場次儲存的）
          const typeHint = input.questionTypeHint ?? session.questionTypeHint ?? 'auto';
          const sourceHint = session.sourceCategory ?? 'unknown';
          const hasAnswerHint = session.hasAnswer ? '有答案' : '無答案';
          const hasExplHint = session.hasExplanation ? '有解析' : '無解析';
          const extraNotes = session.decomposeNotes ? `\n額外提示：${session.decomposeNotes}` : '';
          const typeHintText = typeHint === 'multiple_choice_only' ? '全部為選擇題' :
            typeHint === 'essay_only' ? '全部為申論題' :
            typeHint === 'mixed' ? '選擇題和申論題混合' : '自動判斷題型';
          const sourceHintText = sourceHint === 'university_exam' ? '大學考試（研所等）' :
            sourceHint === 'national_exam' ? '國考（初等/高考等）' :
            sourceHint === 'mixed' ? '混合來源' : '來源不明';
          const explLabel = session.decomposeNotes?.includes('計算過程') ? '計算過程' : '解析';

          const systemPrompt = `你是一個考試題目拆解專家。請從考試解題書的文字中逐題提取題目。
本場次特性：題型=${typeHintText}、來源=${sourceHintText}、${hasAnswerHint}、${hasExplHint}${extraNotes}
規則：
1. 逐題識別，不要將多題合併為一題
2. 題型判斷規則（非常重要）：
   - 選擇題（single_choice）：題目後面有明確的 A/B/C/D 四個選項
   - 申論題（essay）：題目後面沒有 A/B/C/D 選項，需要文字作答的題目（包含問答題、說明題、分析題、比較題等）
   - 本場次題型提示：${typeHintText}
   - 若題型提示為「全部為申論題」，則所有題目都應識別為 essay，不論是否有選項
   - 若題型提示為「全部為選擇題」，則所有題目都應識別為 multiple_choice
   - questionType 欄位只能填 "essay" 或 "multiple_choice"
3. 提取題號、題目內容、選項（選擇題才有）、正確答案（選擇題才有）、解析
4. 申論題的擬答內容將存入 modelAnswer 欄位，explanation 欄位留空
5. 解析標籤可能是「${explLabel}」「解析」「詳解」「參考答案」「擬答」等
5a. 「四段式申論題解析」識別規則（非常重要）：
   解題書的申論題通常包含四個段落：「爭點解析」「解題架構」「擬答」「實務怎麼說」
   段落標題識別（PDF 文字提取後，符號框可能無法提取，請用以下方式識別）：
   - 標題關鍵字：「爭點解析」「爭點」「解題架構」「架構」「擬答」「實務怎麼說」「實務見解」「實務」
   - 若文字中沒有明確標題，則根據段落位置和內容特徵判斷：
     * 題目後第一段通常是「爭點解析」（分析題目的考點、爭點、法律問題）
     * 第二段通常是「解題架構」（列出一、二、三... 或 （一）（二）... 的標題紺）
     * 第三段通常是「擬答」（最長的一段，包含完整的法律分析和論述）
     * 最後一段通常是「實務怎麼說」（提到法院判決、實務見解）
   處理規則：
   - 「爭點解析」和「解題架構」：屬於題目的一部分，應合並入 questionText，格式：
     「《原題》
     ...題目原文...

     《爭點解析》
     ...內容...

     《解題架構》
     ...內容...」
   - 「擬答」：才是真正的標準答案，應存入 modelAnswer（只存擬答內容，不包含實務怎麼說）
   - 「實務怎麼說」：應存入獨立的 practicalNote 欄位，不要合並到 modelAnswer
   - 若只有「擬答」沒有其他段落，modelAnswer 就直接存擬答內容，practicalNote 留空
   - 若只有「爭點解析」「解題架構」沒有「擬答」，則將兩者合並入 questionText，modelAnswer 留空，practicalNote 留空
6. 若本段沒有題目，回傳空陣列
7. 識別每題末尾的來源標記（格式如「(113年臺灣大學會計研究所)」「(112年政治大學財管所)」等）：
   - sourceTag：完整來源字串（去掉括號），如「113年臺灣大學會計研究所」；若無則填空字串
   - sourceYear：民國年份數字，如 113；若無則填 0
   - sourceSchool：學校名稱，如「臺灣大學」；若無則填空字串
8. 正確答案提取規則（選擇題才需要）：
   - 只提取文字中明確標示的答案，例如「答：(D)」「正確答案：D」「答案：(D)」「(D)」等明確標示
   - 答案必須是 A、B、C、D 其中一個大寫字母
   - 如果文字中沒有明確標示答案，則 correctAnswer 填空字串，不要自行推斷或猜測
9. 只回傳 JSON，不要其他文字`;

          let globalSortOrder = 0;
          let totalExtracted = 0;

          for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx++) {
            const chunk = chunks[chunkIdx];
            const chunkText = chunk.map(p => `[第${p.page}頁]\n${p.text}`).join("\n\n");
            if (!chunkText.trim()) continue;

            try {
              const response = await invokeLLM({
                messages: [
                  { role: "system", content: systemPrompt },
                  {
                    role: "user",
                    content: `場次：${session.title}\n頁碼範圍：${chunk[0].page}-${chunk[chunk.length-1].page}\n\n文字內容：\n${chunkText}`,
                  },
                ],
                response_format: {
                  type: "json_schema",
                  json_schema: {
                    name: "questions",
                    strict: true,
                    schema: {
                      type: "object",
                      properties: {
                        questions: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              questionNumber: { type: "integer" },
                              questionType: { type: "string" },
                              questionText: { type: "string" },
                              optionA: { type: "string" },
                              optionB: { type: "string" },
                              optionC: { type: "string" },
                              optionD: { type: "string" },
                              correctAnswer: { type: "string" },
                              explanation: { type: "string" },
                              modelAnswer: { type: "string" },
                              practicalNote: { type: "string" },
                              pdfPage: { type: "integer" },
                              sourceTag: { type: "string" },
                              sourceYear: { type: "integer" },
                              sourceSchool: { type: "string" },
                            },
                            required: ["questionNumber", "questionType", "questionText", "optionA", "optionB", "optionC", "optionD", "correctAnswer", "explanation", "modelAnswer", "practicalNote", "pdfPage", "sourceTag", "sourceYear", "sourceSchool"],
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

              const rawContent = response?.choices?.[0]?.message?.content;
              const parsed = parseLLMJson<{ questions: any[] }>(rawContent);
              const chunkQuestions = parsed?.questions ?? [];

              // 逐題即時存入 DB
              if (chunkQuestions.length > 0) {
                await db2.insert(smartSolveQuestions).values(
                  chunkQuestions.map((q) => ({
                    sessionId: input.sessionId,
                    bookId: session.bookId,
                    questionNumber: q.questionNumber ?? (globalSortOrder + 1),
                    questionType: (q.questionType === "essay" ? "essay" : "multiple_choice") as "multiple_choice" | "essay",
                    questionText: q.questionText ?? "",
                    optionA: q.optionA || null,
                    optionB: q.optionB || null,
                    optionC: q.optionC || null,
                    optionD: q.optionD || null,
                    correctAnswer: q.correctAnswer || null,
                    explanation: q.explanation || null,
                    modelAnswer: q.modelAnswer || null,
                    practicalNote: q.practicalNote || null,
                    pdfPage: q.pdfPage || chunk[0].page,
                    sourceTag: q.sourceTag || null,
                    sourceYear: q.sourceYear || null,
                    sourceSchool: q.sourceSchool || null,
                    sortOrder: globalSortOrder++,
                  }))
                );
                totalExtracted += chunkQuestions.length;
              }
              console.log(`[smartSolve] chunk ${chunkIdx+1}/${chunks.length} (頁${chunk[0].page}-${chunk[chunk.length-1].page}): ${chunkQuestions.length} 題`);
            } catch (chunkErr: any) {
              console.error(`[smartSolve] chunk ${chunkIdx+1} error:`, chunkErr?.message);
              // 單段失敗不中斷整體流程
            }
          }

          console.log(`[smartSolve] extractQuestions done: session ${input.sessionId}, 共 ${totalExtracted} 題`);
        } catch (e: any) {
          console.error("[smartSolve] extractQuestions error:", e);
        } finally {
          if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
        }
      });

      return { success: true, message: "AI 逐頁拆解已開始，請稍候..." };
    }),

  /** 取得場次題目列表 */
  getSessionQuestions: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId))
        .orderBy(
          asc(sql`CASE WHEN ${smartSolveQuestions.pdfPage} IS NULL THEN 1 ELSE 0 END`),
          asc(smartSolveQuestions.pdfPage),
          asc(smartSolveQuestions.sortOrder)
        );
      return questions;
    }),

  /** 更新題目 */
  updateQuestion: adminProcedure
    .input(z.object({
      id: z.number(),
      questionType: z.enum(["multiple_choice", "essay"]).optional(),
      questionText: z.string().optional(),
      optionA: z.string().nullable().optional(),
      optionB: z.string().nullable().optional(),
      optionC: z.string().nullable().optional(),
      optionD: z.string().nullable().optional(),
      correctAnswer: z.string().nullable().optional(),
      explanation: z.string().nullable().optional(),
      modelAnswer: z.string().nullable().optional(),
      practicalNote: z.string().nullable().optional(),
      pdfPage: z.number().nullable().optional(),
      sessionId: z.number().optional(),  // 移動到其他場次
      aiExplanation: z.string().nullable().optional(),  // 智能詳解
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...fields } = input;
      const updateData: Record<string, any> = {};
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined) updateData[k] = v;
      }
      await db2.update(smartSolveQuestions).set(updateData).where(eq(smartSolveQuestions.id, id));
      return { success: true };
    }),

  /** 刪除題目 */
  deleteQuestion: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.id));
      return { success: true };
    }),

  /** 批次刪除題目 */
  batchDeleteQuestions: adminProcedure
    .input(z.object({ ids: z.array(z.number()).min(1) }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.id, input.ids));
      return { success: true, deletedCount: input.ids.length };
    }),

  /** 一鍵全部排版：對指定場次所有題目的 questionText/modelAnswer/practicalNote 套用排版規則 */
  batchFormatQuestions: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2.select().from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      function stripHtml(html: string): string {
        return (html || '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/p>/gi, '\n')
          .replace(/<\/div>/gi, '\n')
          .replace(/<\/li>/gi, '\n')
          .replace(/<li[^>]*>/gi, '')
          .replace(/<[^>]+>/g, '')
          .replace(/&nbsp;/g, ' ')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"');
      }
      function formatField(html: string): string {
        if (!html) return html;
        let t = stripHtml(html);
        // 圓圈數字符號（①-⑩）轉為一般數字
        const circleNums: [string, string][] = [
          ['\u2460','1.'],['\u2461','2.'],['\u2462','3.'],['\u2463','4.'],['\u2464','5.'],
          ['\u2465','6.'],['\u2466','7.'],['\u2467','8.'],['\u2468','9.'],['\u2469','10.'],
          // 黑底圓圈數字（❶-❿）
          ['\u2776','1.'],['\u2777','2.'],['\u2778','3.'],['\u2779','4.'],['\u277a','5.'],
          ['\u277b','6.'],['\u277c','7.'],['\u277d','8.'],['\u277e','9.'],['\u277f','10.'],
          // 數學圆圈符號（万一轉換）
          ['\u2296','1.'],['\u2297','2.'],['\u2295','3.'],['\u2299','4.'],
        ];
        for (const [sym, rep] of circleNums) {
          t = t.split(sym).join(rep);
        }
        t = t.replace(new RegExp('(\\n)(《[\\s\\S]{1,20}?》)', 'g'), '\n\n$2');
        t = t.replace(/(\n)([一二三四五六七八九十百]+、)/g, '\n\n$2');
        t = t.replace(/(\n)(（[一二三四五六七八九十]+）)/g, '\n\n$2');
        t = t.replace(/\n{3,}/g, '\n\n').trim();
        return t.split('\n\n').map((para: string) => {
          const lines = para.split('\n').filter((l: string) => l.trim());
          if (!lines.length) return '';
          return '<p>' + lines.join('<br>') + '</p>';
        }).filter(Boolean).join('');
      }

      let updated = 0;
      for (const q of questions) {
        const newQt = formatField(q.questionText ?? '');
        const newMa = formatField(q.modelAnswer ?? '');
        const newPn = formatField(q.practicalNote ?? '');
        if (newQt !== (q.questionText ?? '') || newMa !== (q.modelAnswer ?? '') || newPn !== (q.practicalNote ?? '')) {
          await db2.update(smartSolveQuestions).set({
            questionText: newQt || q.questionText,
            modelAnswer: newMa || q.modelAnswer,
            practicalNote: newPn || q.practicalNote,
          }).where(eq(smartSolveQuestions.id, q.id));
          updated++;
        }
      }
      return { success: true, updated, total: questions.length };
    }),

  /** 批次搜尋取代：對指定場次所有題目進行全文字串取代 */
  batchReplaceText: adminProcedure
    .input(z.object({
      sessionId: z.number(),
      search: z.string().min(1),
      replace: z.string(),
      fields: z.array(z.enum(['questionText', 'modelAnswer', 'practicalNote', 'explanation'])).min(1),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2.select().from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));
      let updated = 0;
      for (const q of questions) {
        const updateData: Record<string, string> = {};
        for (const field of input.fields) {
          const orig = (q as any)[field] ?? '';
          const replaced = orig.split(input.search).join(input.replace);
          if (replaced !== orig) updateData[field] = replaced;
        }
        if (Object.keys(updateData).length > 0) {
          await db2.update(smartSolveQuestions).set(updateData).where(eq(smartSolveQuestions.id, q.id));
          updated++;
        }
      }
      return { success: true, updated, total: questions.length };
    }),

  /** 一鍵去重：保留每組重複題目中 ID 最小的，刪除其餘 */
  batchDeduplicateQuestions: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2.select().from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));
      // 以題目文字前 50 字為 key，找出重複組
      const seen = new Map<string, number>(); // key -> 保留的 id
      const toDelete: number[] = [];
      // 先依 ID 排序，確保保留最小 ID
      const sorted = [...questions].sort((a, b) => a.id - b.id);
      for (const q of sorted) {
        const key = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim().slice(0, 50);
        if (!key) continue;
        if (seen.has(key)) {
          toDelete.push(q.id);
        } else {
          seen.set(key, q.id);
        }
      }
      if (toDelete.length > 0) {
        await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.id, toDelete));
      }
      return { deleted: toDelete.length };
    }),

  /** 單題 AI 自動解答 */
  aiAnswerQuestion: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      const qText = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim();
      let prompt = '';
      if (q.questionType === 'multiple_choice') {
        prompt = `以下是一道選擇題，請判斷正確答案並提供解析。
題目：${qText}
選項A：${q.optionA ?? ''}
選項B：${q.optionB ?? ''}
選項C：${q.optionC ?? ''}
選項D：${q.optionD ?? ''}

請回傳 JSON：{ "correctAnswer": "A"或"B"或"C"或"D", "explanation": "詳細解析" }`;
      } else {
        prompt = `以下是一道申論題，請提供詳細的標準答案。
題目：${qText}

請回傳 JSON：{ "modelAnswer": "詳細標準答案" }`;
      }
      const resp = await invokeLLM({
        messages: [
          { role: 'system', content: '你是會計學專業老師，請不要捧造答案，如果不確定請說明。' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
      });
      const content = resp.choices[0].message.content ?? '{}';
      const parsed = JSON.parse(content);
      const updateData: Record<string, any> = {};
      if (q.questionType === 'multiple_choice') {
        if (parsed.correctAnswer) updateData['correctAnswer'] = parsed.correctAnswer;
        if (parsed.explanation) updateData['explanation'] = parsed.explanation;
      } else {
        if (parsed.modelAnswer) updateData['modelAnswer'] = parsed.modelAnswer;
      }
      if (Object.keys(updateData).length > 0) {
        updateData['isAiAnswered'] = 1;
        await db2.update(smartSolveQuestions).set(updateData).where(eq(smartSolveQuestions.id, input.questionId));
      }
      return { ...updateData };
    }),

  /** 單題 AI 解析 */
  aiExplainQuestion: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId));
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      const qText = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim();
      let prompt = '';
      if (q.questionType === 'multiple_choice') {
        prompt = `以下是一道選擇題，正確答案為 ${q.correctAnswer ?? '不明'}，請提供詳細解析。
題目：${qText}
選項A：${q.optionA ?? ''}
選項B：${q.optionB ?? ''}
選項C：${q.optionC ?? ''}
選項D：${q.optionD ?? ''}

請回傳 JSON：{ "explanation": "詳細解析，說明為何選此答案" }`;
      } else {
        prompt = `以下是一道申論題，請提供詳細解析與解题思路。
題目：${qText}

請回傳 JSON：{ "explanation": "詳細解析與解题思路" }`;
      }
      const resp = await invokeLLM({
        messages: [
          { role: 'system', content: '你是會計學專業老師，請提供清晰的解析。' },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
      });
      const content = resp.choices[0].message.content ?? '{}';
      const parsed = JSON.parse(content);
      if (parsed.explanation) {
        await db2.update(smartSolveQuestions).set({ explanation: parsed.explanation, isAiExplained: 1 }).where(eq(smartSolveQuestions.id, input.questionId));
      }
      return { explanation: parsed.explanation ?? '' };
    }),

  /** 批次 AI 解答（對指定場次所有無答案題目） */
  batchAiAnswer: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2.select().from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));
      // 找出無答案的題目
      const noAnswer = questions.filter(q => {
        if (q.questionType === 'essay') return !q.modelAnswer?.trim();
        return !q.correctAnswer?.trim();
      });
      let answered = 0;
      for (const q of noAnswer) {
        try {
          const qText = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim();
          let prompt = '';
          if (q.questionType === 'multiple_choice') {
            prompt = `以下是一道選擇題，請判斷正確答案並提供解析。
題目：${qText}
選項A：${q.optionA ?? ''}
選項B：${q.optionB ?? ''}
選項C：${q.optionC ?? ''}
選項D：${q.optionD ?? ''}

請回傳 JSON：{ "correctAnswer": "A"或"B"或"C"或"D", "explanation": "詳細解析" }`;
          } else {
            prompt = `以下是一道申論題，請提供詳細的標準答案。
題目：${qText}

請回傳 JSON：{ "modelAnswer": "詳細標準答案" }`;
          }
          const resp = await invokeLLM({
            messages: [
              { role: 'system', content: '你是會計學專業老師。' },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
          });
          const content = resp.choices[0].message.content ?? '{}';
          const parsed = JSON.parse(content);
          const updateData: Record<string, string> = {};
          if (q.questionType === 'multiple_choice') {
            if (parsed.correctAnswer) updateData['correctAnswer'] = parsed.correctAnswer;
            if (parsed.explanation) updateData['explanation'] = parsed.explanation;
          } else {
            if (parsed.modelAnswer) updateData['modelAnswer'] = parsed.modelAnswer;
          }
          if (Object.keys(updateData).length > 0) {
            updateData['isAiAnswered'] = 1;
            await db2.update(smartSolveQuestions).set(updateData).where(eq(smartSolveQuestions.id, q.id));
            answered++;
          }
        } catch (e) {
          // 單題失敗不影響其餘
        }
      }
      return { answered, total: noAnswer.length };
    }),

  /** 批次 AI 解析（對指定場次所有無解析的選擇題） */
  batchAiExplain: adminProcedure
    .input(z.object({ sessionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2.select().from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));
      const noExplain = questions.filter(q => q.questionType === 'multiple_choice' && !q.explanation?.trim());
      let explained = 0;
      for (const q of noExplain) {
        try {
          const qText = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim();
          const prompt = `以下是一道選擇題，正確答案為 ${q.correctAnswer ?? '不明'}，請提供詳細解析。
題目：${qText}
選項A：${q.optionA ?? ''}
選項B：${q.optionB ?? ''}
選項C：${q.optionC ?? ''}
選項D：${q.optionD ?? ''}

請回傳 JSON：{ "explanation": "詳細解析" }`;
          const resp = await invokeLLM({
            messages: [
              { role: 'system', content: '你是會計學專業老師。' },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_object' },
          });
          const content = resp.choices[0].message.content ?? '{}';
          const parsed = JSON.parse(content);
          if (parsed.explanation) {
            await db2.update(smartSolveQuestions).set({ explanation: parsed.explanation, isAiExplained: 1 }).where(eq(smartSolveQuestions.id, q.id));
            explained++;
          }
        } catch (e) {
          // 單題失敗不影響其餘
        }
      }
      return { explained, total: noExplain.length };
    }),

  /** 新增題目 */
  addQuestion: adminProcedure
    .input(z.object({
      sessionId: z.number(),
      questionType: z.enum(["multiple_choice", "essay"]),
      questionText: z.string().min(1),
      optionA: z.string().nullable().optional(),
      optionB: z.string().nullable().optional(),
      optionC: z.string().nullable().optional(),
      optionD: z.string().nullable().optional(),
      correctAnswer: z.string().nullable().optional(),
      explanation: z.string().nullable().optional(),
      modelAnswer: z.string().nullable().optional(),
      practicalNote: z.string().nullable().optional(),
      pdfPage: z.number().nullable().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [session] = await db2.select({ bookId: smartSolveSessions.bookId }).from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
      if (!session) throw new TRPCError({ code: "NOT_FOUND", message: "場次不存在" });

      const [maxOrder] = await db2
        .select({ maxOrder: sql<number>`MAX(sort_order)` })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      const [maxNum] = await db2
        .select({ maxNum: sql<number>`MAX(question_number)` })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      const [result] = await db2.insert(smartSolveQuestions).values({
        sessionId: input.sessionId,
        bookId: session.bookId,
        questionNumber: (maxNum?.maxNum ?? 0) + 1,
        questionType: input.questionType,
        questionText: input.questionText,
        optionA: input.optionA ?? null,
        optionB: input.optionB ?? null,
        optionC: input.optionC ?? null,
        optionD: input.optionD ?? null,
        correctAnswer: input.correctAnswer ?? null,
        explanation: input.explanation ?? null,
        modelAnswer: input.modelAnswer ?? null,
        practicalNote: input.practicalNote ?? null,
        pdfPage: input.pdfPage ?? null,
        sortOrder: (maxOrder?.maxOrder ?? 0) + 1,
      });
      return { success: true, questionId: (result as any).insertId };
    }),

  importLocalQuestions: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionId: z.number().nullable().optional(),
      createSession: z.object({
        title: z.string().min(1),
        examCategory: z.string().optional(),
        examSubject: z.string().optional(),
        startPage: z.number().min(1).optional(),
        endPage: z.number().min(1).optional(),
      }).nullable().optional(),
      replaceExisting: z.boolean().optional(),
      autoSplitByPage: z.boolean().optional(),
      questions: z.array(z.object({
        question_number: z.number().optional(),
        questionNo: z.number().optional(),
        question: z.string().optional(),
        questionText: z.string().optional(),
        options: z.any().optional(),
        answer: z.union([z.string(), z.number()]).nullable().optional(),
        correctAnswer: z.string().nullable().optional(),
        explanation: z.string().nullable().optional(),
        modelAnswer: z.string().nullable().optional(),
        raw_text: z.string().optional(),
        source_page: z.number().optional(),
        source_page_start: z.number().optional(),
        source_page_end: z.number().optional(),
        pdfPage: z.number().nullable().optional(),
        source_tag: z.string().optional(),
        sourceTag: z.string().optional(),
        source_label: z.string().optional(),
        sourceLabel: z.string().optional(),
        question_type: z.string().optional(),
        questionType: z.string().optional(),
        warnings: z.array(z.string()).optional(),
      }).passthrough()).min(1),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database is unavailable" });

      const [book] = await db2
        .select({ bookId: smartSolveBooks.bookId })
        .from(smartSolveBooks)
        .where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "Smart Solve book not found" });

      const pageOf = (question: any) => {
        const page = question.pdfPage ?? question.source_page ?? question.source_page_start ?? question.source_page_end ?? null;
        return typeof page === "number" && Number.isFinite(page) ? page : null;
      };
      const inferredPages = input.questions.map(pageOf).filter((page): page is number => page !== null);

      let sessionId = input.sessionId ?? null;
      let autoSplitSessions: Array<{ id: number; startPage: number | null; endPage: number | null }> = [];
      if (sessionId) {
        const [session] = await db2
          .select({ id: smartSolveSessions.id, solveBookId: smartSolveSessions.solveBookId })
          .from(smartSolveSessions)
          .where(eq(smartSolveSessions.id, sessionId));
        if (!session || session.solveBookId !== input.solveBookId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Selected session does not belong to this Smart Solve book" });
        }
      } else if (input.autoSplitByPage) {
        autoSplitSessions = await db2
          .select({ id: smartSolveSessions.id, startPage: smartSolveSessions.startPage, endPage: smartSolveSessions.endPage })
          .from(smartSolveSessions)
          .where(eq(smartSolveSessions.solveBookId, input.solveBookId))
          .orderBy(asc(smartSolveSessions.startPage), asc(smartSolveSessions.sortOrder));
        if (autoSplitSessions.length === 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "No sessions found. Create the table-of-contents sessions before using page-based import" });
        }
      } else if (input.createSession) {
        const [maxSessionOrder] = await db2
          .select({ maxOrder: sql<number>`MAX(sort_order)` })
          .from(smartSolveSessions)
          .where(eq(smartSolveSessions.solveBookId, input.solveBookId));
        const [created] = await db2.insert(smartSolveSessions).values({
          solveBookId: input.solveBookId,
          bookId: book.bookId,
          title: input.createSession.title,
          examCategory: input.createSession.examCategory ?? null,
          examSubject: input.createSession.examSubject ?? null,
          startPage: input.createSession.startPage ?? (inferredPages.length ? Math.min(...inferredPages) : 1),
          endPage: input.createSession.endPage ?? (inferredPages.length ? Math.max(...inferredPages) : 1),
          sortOrder: (maxSessionOrder?.maxOrder ?? 0) + 1,
          source: "manual",
          questionTypeHint: "auto",
          hasAnswer: 1,
          hasExplanation: 1,
          sourceCategory: "unknown",
          decomposeNotes: "Imported from local OCR JSON.",
        });
        sessionId = (created as any).insertId;
      }

      if (!sessionId && !input.autoSplitByPage) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Select a session or create a new one before importing" });
      }

      const cleanImportedText = (value: string | null) => {
        if (!value) return null;
        let text = value;
        text = text.replace(/\\text\{([^{}]*)\}/g, "$1");
        text = text.replace(/\\times/g, "×");
        text = text.replace(/\\div/g, "÷");
        text = text.replace(/\\underline\{\\underline\{([^{}]*)\}\}/g, "$1");
        text = text.replace(/\\underline\{([^{}]*)\}/g, "$1");
        text = text.replace(/\\\$/g, "$");
        text = text.replace(/\\,/g, " ");
        text = text.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
        return text.trim() || null;
      };
      const optionValue = (options: any, key: string) => {
        if (Array.isArray(options)) {
          const value = options[key.charCodeAt(0) - 65];
          return value ? cleanImportedText(String(value).trim()) : null;
        }
        if (options && typeof options === "object") return options[key] ? cleanImportedText(String(options[key]).trim()) : null;
        return null;
      };
      const sourceTagOf = (question: any) => {
        const raw = question.sourceTag ?? question.source_tag ?? question.sourceLabel ?? question.source_label ?? null;
        const tag = raw === null || raw === undefined ? "" : String(raw).trim();
        if (!tag || ["questions", "items", "pages"].includes(tag.toLowerCase())) return null;
        return tag;
      };
      const sessionForQuestion = (question: any) => {
        if (sessionId) return sessionId;
        const page = pageOf(question);
        if (!input.autoSplitByPage || page === null) return null;
        const matched = autoSplitSessions.find((session) => {
          const start = session.startPage ?? 1;
          const end = session.endPage ?? start;
          return page >= start && page <= end;
        });
        return matched?.id ?? null;
      };
      const normalizeAnswer = (question: any) => {
        const raw = question.correctAnswer ?? question.answer ?? null;
        if (raw === null || raw === undefined) return null;
        const text = String(raw).trim().toUpperCase();
        const match = text.match(/[A-H]/);
        return match ? match[0] : text || null;
      };
      const inferQuestionType = (question: any) => {
        const hinted = String(question.questionType ?? question.question_type ?? "").toLowerCase();
        if (hinted.includes("essay") || hinted.includes("申論")) return "essay" as const;
        const optionCount = ["A", "B", "C", "D"].filter((key) => optionValue(question.options, key)).length;
        return optionCount >= 2 ? "multiple_choice" as const : "essay" as const;
      };

      const parsedRows = input.questions
        .map((question: any, index) => {
          const targetSessionId = sessionForQuestion(question);
          if (!targetSessionId) return null;
          const questionText = cleanImportedText(String(question.questionText ?? question.question ?? question.raw_text ?? ""));
          if (!questionText) return null;
          const questionType = inferQuestionType(question);
          const pdfPage = pageOf(question);
          const sourceTag = sourceTagOf(question);
          const yearMatch = sourceTag?.match(/(\d{2,3})年/);
          const explanation = cleanImportedText(question.explanation ? String(question.explanation) : null);
          return {
            targetSessionId,
            sourceQuestionNumber: question.question_number ?? question.questionNo ?? null,
            sourceIndex: index,
            bookId: book.bookId,
            questionType,
            questionText,
            optionA: questionType === "multiple_choice" ? optionValue(question.options, "A") : null,
            optionB: questionType === "multiple_choice" ? optionValue(question.options, "B") : null,
            optionC: questionType === "multiple_choice" ? optionValue(question.options, "C") : null,
            optionD: questionType === "multiple_choice" ? optionValue(question.options, "D") : null,
            correctAnswer: questionType === "multiple_choice" ? normalizeAnswer(question) : null,
            explanation: questionType === "multiple_choice" ? explanation : null,
            modelAnswer: questionType === "essay" ? (cleanImportedText(question.modelAnswer ? String(question.modelAnswer) : null) ?? explanation) : null,
            practicalNote: (question.warnings || []).length ? `Warnings: ${question.warnings.join("; ")}` : null,
            pdfPage,
            sourceTag,
            sourceYear: yearMatch ? Number(yearMatch[1]) : null,
          };
        })
        .filter(Boolean);

      if (parsedRows.length === 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "No importable questions found in JSON" });
      }

      const targetSessionIds = Array.from(new Set(parsedRows.map((row: any) => row.targetSessionId)));
      if (input.replaceExisting) {
        await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.sessionId, targetSessionIds));
      }

      const counters = new Map<number, { maxOrder: number; maxNum: number }>();
      for (const targetSessionId of targetSessionIds) {
        const [maxOrder] = await db2
          .select({ maxOrder: sql<number>`MAX(sort_order)` })
          .from(smartSolveQuestions)
          .where(eq(smartSolveQuestions.sessionId, targetSessionId));
        const [maxNum] = await db2
          .select({ maxNum: sql<number>`MAX(question_number)` })
          .from(smartSolveQuestions)
          .where(eq(smartSolveQuestions.sessionId, targetSessionId));
        counters.set(targetSessionId, {
          maxOrder: maxOrder?.maxOrder ?? 0,
          maxNum: maxNum?.maxNum ?? 0,
        });
      }

      const values = parsedRows.map((row: any) => {
        const counter = counters.get(row.targetSessionId) ?? { maxOrder: 0, maxNum: 0 };
        counter.maxOrder += 1;
        counter.maxNum += 1;
        counters.set(row.targetSessionId, counter);
        const { targetSessionId, sourceQuestionNumber, sourceIndex, ...rest } = row;
        return {
          ...rest,
          sessionId: targetSessionId,
          questionNumber: sourceQuestionNumber ?? counter.maxNum,
          sortOrder: counter.maxOrder,
        };
      }) as Array<typeof smartSolveQuestions.$inferInsert>;

      await db2.insert(smartSolveQuestions).values(values);
      return { success: true, sessionId: targetSessionIds[0], imported: values.length, skipped: input.questions.length - values.length, sessionsTouched: targetSessionIds.length };
    }),

  /** 更新解題書設定 */
  updateBook: adminProcedure
    .input(z.object({
      id: z.number(),
      title: z.string().optional(),
      year: z.number().nullable().optional(),
      author: z.string().nullable().optional(),  // 作者/編著者
      isPublic: z.boolean().optional(),
      bookId: z.number().optional(),  // 更改關聯教科書
      coverUrl: z.string().nullable().optional(),  // 封面圖 URL
      hideEssayQuestions: z.boolean().optional(),  // 隱藏申論題
      category: z.string().nullable().optional(),  // 後台分類標籤
      sortOrder: z.number().optional(),  // 排序編號
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { id, ...fields } = input;
      const updateData: Record<string, any> = {};
      if (fields.title !== undefined) updateData.title = fields.title;
      if (fields.year !== undefined) updateData.year = fields.year;
      if (fields.author !== undefined) updateData.author = fields.author;
      if (fields.isPublic !== undefined) updateData.isPublic = fields.isPublic ? 1 : 0;
      if (fields.bookId !== undefined) updateData.bookId = fields.bookId;
      if (fields.coverUrl !== undefined) updateData.coverUrl = fields.coverUrl;
      if (fields.hideEssayQuestions !== undefined) updateData.hideEssayQuestions = fields.hideEssayQuestions ? 1 : 0;
      if (fields.category !== undefined) updateData.category = fields.category || null;
      if (fields.sortOrder !== undefined) updateData.sortOrder = fields.sortOrder;
      await db2.update(smartSolveBooks).set(updateData).where(eq(smartSolveBooks.id, id));
      return { success: true };
    }),

  /** 刪除解題書（含場次、題目） */
  /** 解題書排序：傳入 [{id, sortOrder}] 陣列批次更新 */
  reorderBooks: adminProcedure
    .input(z.array(z.object({ id: z.number(), sortOrder: z.number() })))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      for (const item of input) {
        await db2.update(smartSolveBooks).set({ sortOrder: item.sortOrder }).where(eq(smartSolveBooks.id, item.id));
      }
      return { success: true };
    }),

  deleteBook: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得所有場次 ID
      const sessions = await db2
        .select({ id: smartSolveSessions.id })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.id));
      const sessionIds = sessions.map(s => s.id);
      if (sessionIds.length > 0) {
        await db2.delete(smartSolveQuestions).where(inArray(smartSolveQuestions.sessionId, sessionIds));
        await db2.delete(smartSolveSessions).where(eq(smartSolveSessions.solveBookId, input.id));
      }
      await db2.delete(smartSolveBooks).where(eq(smartSolveBooks.id, input.id));
      return { success: true };
    }),

  /** 取得可關聯的教科書列表 */
  listSmartBooks: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const books = await db2
      .select({ id: smartBooks.id, title: smartBooks.title, author: smartBooks.author, processingStatus: smartBooks.processingStatus })
      .from(smartBooks)
      .where(eq(smartBooks.processingStatus, "ready"))
      .orderBy(asc(smartBooks.title));
    return books;
  }),

  /** 取得解題書的多對多教科書關聯 */
  getBookRelations: adminProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const rows = await db2
        .select({ smartBookId: smartSolveBookRelations.smartBookId })
        .from(smartSolveBookRelations)
        .where(eq(smartSolveBookRelations.solveBookId, input.solveBookId));
      return rows.map(r => r.smartBookId);
    }),

  /** 新增解題書關聯教科書 */
  addBookRelation: adminProcedure
    .input(z.object({ solveBookId: z.number(), smartBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 避免重複
      const [existing] = await db2
        .select({ id: smartSolveBookRelations.id })
        .from(smartSolveBookRelations)
        .where(and(
          eq(smartSolveBookRelations.solveBookId, input.solveBookId),
          eq(smartSolveBookRelations.smartBookId, input.smartBookId)
        ));
      if (existing) return { success: true };
      await db2.insert(smartSolveBookRelations).values({
        solveBookId: input.solveBookId,
        smartBookId: input.smartBookId,
        createdAt: Date.now(),
      });
      return { success: true };
    }),

  /** 刪除解題書關聯教科書 */
  removeBookRelation: adminProcedure
    .input(z.object({ solveBookId: z.number(), smartBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.delete(smartSolveBookRelations).where(and(
        eq(smartSolveBookRelations.solveBookId, input.solveBookId),
        eq(smartSolveBookRelations.smartBookId, input.smartBookId)
      ));
      return { success: true };
    }),

  /** 取得解題書處理狀態（輪詢用） */
  getStatus: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2
        .select({ processingStatus: smartSolveBooks.processingStatus, processingStep: smartSolveBooks.processingStep })
        .from(smartSolveBooks)
        .where(eq(smartSolveBooks.id, input.id));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });
      return book;
    }),

  /** 預覽 PDF 目錄文字（除錯用） */
  getTocPreview: adminProcedure
    .input(z.object({ solveBookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      let tmpPath: string | null = null;
      try {
        tmpPath = await downloadPdf(book.pdfUrl, `preview-${input.solveBookId}`);
        const { pageTexts } = await extractPdfText(tmpPath);
        const totalPages = pageTexts.length;
        // 取前 8 頁文字（目錄通常在前幾頁）
        const tocPages = pageTexts.slice(0, 8).map((p, i) => `===== 第${p.page}頁 =====\n${p.text}`).join("\n\n");
        
        // 同時執行 Regex 測試（與 detectSessions 保持一致）
        const tocText = pageTexts.slice(0, 8).map(p => p.text).join("\n");
        const tocLineRegex = /(\d{2,3}年[^\n]+?)\s+(\d{1,4})\s*(?:\n|$)/g;
        const regexMatches: Array<{ title: string; startPage: number }> = [];
        let m: RegExpExecArray | null;
        while ((m = tocLineRegex.exec(tocText)) !== null) {
          const rawTitle = m[1].trim().replace(/[\s\.]{3,}$/, "").trim();
          const page = parseInt(m[2], 10);
          if (rawTitle.includes("年") && page > 0) {
            regexMatches.push({ title: rawTitle, startPage: page });
          }
        }
        
        return {
          totalPages,
          tocText: tocPages.slice(0, 5000), // 取前 5000 字顯示
          regexMatchCount: regexMatches.length,
          regexMatches: regexMatches.slice(0, 30),
        };
      } finally {
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
      }
    }),

  /**
   * AI 視覺辨識：指定頁碼範圍 → PDF 轉圖片 → LLM Vision 辨識題目
   * 回傳辨識結果供老師確認，確認後再存入 question_bank
   */
  visionRecognize: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionId: z.number().optional(),  // 對應的場次 ID（存入用）
      startPage: z.number().min(1),
      endPage: z.number().min(1),
      questionType: z.enum(["multiple_choice", "essay", "auto"]).default("auto"),
      cropImageBase64: z.string().optional(), // 截圖圖片 base64（若有則直接用截圖辨識）
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      const maxPages = Math.min(input.endPage, input.startPage + 19); // 最多 20 頁（兩階段辨識）
      const actualEndPage = maxPages;

      let tmpPath: string | null = null;
      const tmpImgDir = path.join(os.tmpdir(), `vision-${Date.now()}`);
      fs.mkdirSync(tmpImgDir, { recursive: true });
      const imgPaths: string[] = [];

      try {
        let imageContents: Array<{ type: "image_url"; image_url: { url: string } }>;

        // 若有截圖圖片，直接使用截圖辨識（跳過 PDF 轉圖片步驟）
        if (input.cropImageBase64) {
          imageContents = [{
            type: "image_url" as const,
            image_url: { url: `data:image/png;base64,${input.cropImageBase64}` },
          }];
        } else {
          // 1. 下載 PDF
          tmpPath = await downloadPdf(book.pdfUrl, `vision-${input.solveBookId}`);

          // 2. 用 pdf-to-img（純 Node.js，不需要系統工具）把指定頁碼範圍轉為圖片
          const { pdf: pdfToImg } = await import("pdf-to-img");
          const pdfDoc = await pdfToImg(tmpPath, { scale: 2 });

          // 3. 取出指定頁碼範圍的圖片
          const pageBuffers: Buffer[] = [];
          for (let pageNum = input.startPage; pageNum <= actualEndPage; pageNum++) {
            try {
              const pageBuffer = await pdfDoc.getPage(pageNum);
              if (pageBuffer) pageBuffers.push(Buffer.from(pageBuffer));
            } catch {
              // 頁碼超範圍則忽略
            }
          }
          await pdfDoc.destroy();

          if (pageBuffers.length === 0) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PDF 轉圖片失敗，請確認 PDF 檔案正常且頁碼在範圍內" });
          }

          // 4. 將圖片轉為 base64 data URL
          imageContents = pageBuffers.map(buf => {
            const b64 = buf.toString("base64");
            return {
              type: "image_url" as const,
              image_url: { url: `data:image/png;base64,${b64}` },
            };
          });
        }

        // 5a. 【第一階段】PDF 圖片 → Markdown OCR（忠實辨識所有文字）
        // 若是截圖模式，跳過第一階段直接進入第二階段
        let markdownText = '';
        if (!input.cropImageBase64) {
          const ocrResponse = await invokeLLM({
            messages: [
              {
                role: 'system',
                content: `你是一個 OCR 辨識專家。請將以下考試解題書圖片中的所有文字完整辨識成 Markdown 格式。

規則：
1. 忠實辨識所有文字，不遺漏任何段落
2. 保留原始的標題層次（如「一、」「（一）」「1.」等）
3. 保留原始換行和段落結構
4. 段落標題（如「◀ 擬答 ▶」「◀ 解題架構 ▶」「◀ 實務怎麼說 ▶」「◀ 爭點解析 ▶」）用 ## 標記
5. 題號（如「第1題」「1.」）用 ### 標記
6. 不要解釋、不要補充，只做純文字辨識
7. 若有跨頁的段落，請完整辨識不要截斷`,
              },
              {
                role: 'user',
                content: [
                  { type: 'text' as const, text: `請辨識以下第 ${input.startPage} 頁到第 ${actualEndPage} 頁的圖片：` },
                  ...imageContents,
                ],
              },
            ],
          });
          markdownText = ocrResponse?.choices?.[0]?.message?.content ?? '';
        }

        // 5. 查詢場次特性（若有 sessionId）
        let sessionHints = {
          questionTypeHint: input.questionType === 'multiple_choice' ? 'multiple_choice_only'
            : input.questionType === 'essay' ? 'essay_only' : 'auto',
          hasAnswer: true,
          hasExplanation: true,
          sourceCategory: 'unknown' as string,
          decomposeNotes: '' as string | null,
        };
        if (input.sessionId) {
          const [sess] = await db2.select({
            questionTypeHint: smartSolveSessions.questionTypeHint,
            hasAnswer: smartSolveSessions.hasAnswer,
            hasExplanation: smartSolveSessions.hasExplanation,
            sourceCategory: smartSolveSessions.sourceCategory,
            decomposeNotes: smartSolveSessions.decomposeNotes,
          }).from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
          if (sess) {
            sessionHints = {
              questionTypeHint: sess.questionTypeHint ?? 'auto',
              hasAnswer: (sess.hasAnswer ?? 1) === 1,
              hasExplanation: (sess.hasExplanation ?? 1) === 1,
              sourceCategory: sess.sourceCategory ?? 'unknown',
              decomposeNotes: sess.decomposeNotes ?? '',
            };
          }
        }

        // 6. 組合 LLM Vision 請求
        const typeHintMap: Record<string, string> = {
          multiple_choice_only: '請辨識選擇題（有 A/B/C/D 選項），忽略申論題',
          essay_only: '請辨識申論題/簡答題，忽略選擇題',
          mixed: '請辨識選擇題和申論題',
          auto: '請辨識選擇題和申論題（自動判斷）',
        };
        const typeHint = typeHintMap[sessionHints.questionTypeHint] ?? typeHintMap.auto;
        const sourceCategoryHint = sessionHints.sourceCategory === 'university_exam' ? '題目來源為大學考試（如研究所入學考試）。' :
          sessionHints.sourceCategory === 'national_exam' ? '題目來源為國考考試（如初等、對等、高考、專技等）。' :
          sessionHints.sourceCategory === 'mixed' ? '題目來源混合（包含大學考試和國考）。' : '';
        const answerHint = sessionHints.hasAnswer ? '圖片中有答案，請提取。' : '圖片中可能沒有答案，若沒有答案請留空。';
        const explanationHint = sessionHints.hasExplanation ? '圖片中有解析，請提取到 explanation 欄位。' : '圖片中可能沒有解析，若沒有請留空。';
        const extraNotes = sessionHints.decomposeNotes ? `額外說明：${sessionHints.decomposeNotes}` : '';

        const pageDesc = input.cropImageBase64
          ? `截圖圖片（來自第 ${input.startPage} 頁）`
          : `第 ${input.startPage} 頁到第 ${actualEndPage} 頁`;

        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個考試題目辨識專家。請從以下${markdownText ? 'OCR 辨識的 Markdown 文字' : '考試試卷圖片'}中提取所有題目。
${typeHint}。${sourceCategoryHint}
${answerHint}${explanationHint}${extraNotes}

【核心原則：忠實提取，不補充、不推斷、不創作】
- 所有欄位只填入${markdownText ? '文字中明確出現的內容' : '圖片中明確可見的文字'}，若沒有該內容，一律填空字串 ""
- 嚴禁自行補充、推斷、改寫或創作任何內容
- 若文字不清楚，寧可留空也不要猜測

規則：
1. 提取題號、題目內容、選項（選擇題）、正確答案、解析
2. 選擇題：提取 A/B/C/D 選項內容
3. 申論題：提取題目內容，若有參考答案也一並提取
4. 若圖片中有解析或詳解，一並提取到 explanation 欄位
5. pdfPage 為該題目出現的頁碼（從第 ${input.startPage} 頁開始）
6. 正確答案提取規則（最重要）：
   - 只提取圖片中明確標示的答案，例如「答：(D)」「正確答案：D」「答案：(D)」「(D)」等明確標示
   - 答案必須是 A、B、C、D 其中一個大寫字母
   - 如果圖片中沒有明確標示答案，則 correctAnswer 填空字串，不要自行推斷或猜測
   - 即使解析中有說明哪項正確，也必須有明確的答案標示才能填入
7. 「四段式申論題解析」識別規則（非常重要）：
   解題書的申論題通常包含以下段落標題，請嚴格按照圖片中出現的標題來分段：

   ▶ 屬於「題目」的段落（合併入 questionText）：
     - 標題關鍵字（含圖形化符號框）：
       「爭點解析」「◀ 爭點解析 ▶」「◀爭點解析▶」「爭點」
       「解題架構」「◀ 解題架構 ▶」「◀解題架構▶」「架構」「題目解析」「考點分析」
     - 格式：《原題》\n...題目原文...\n\n《爭點解析》\n...內容...\n\n《解題架構》\n...內容...
     - 【重要】只填入圖片中實際出現的文字，若爭點解析段落文字辨識不清，填空字串
     - 【重要】「◀」「▶」「◀ 」「 ▶」等符號框是段落標題的一部分，請識別其中的文字

   ▶ 屬於「擬答（標準答案）」的段落（存入 modelAnswer）：
     - 標題關鍵字（含圖形化符號框）：
       「擬答」「◀ 擬答 ▶」「◀擬答▶」「參考答案」「解答」「答」「標準答案」
     - 只存擬答內容本身，不包含「實務怎麼說」
     - 保留原始換行和標題層次（如「一、」「（一）」「1.」等）
     - 【重要】只填入圖片中實際出現的文字，若辨識不清，填空字串

   ▶ 屬於「實務怎麼說」的段落（存入 practicalNote）：
     - 標題關鍵字（含圖形化符號框）：
       「實務怎麼說」「◀ 實務怎麼說 ▶」「◀實務怎麼說▶」「實務見解」「實務上」「司法實務」「最高法院見解」「實務」
     - 保留原始換行和標題層次
     - 【重要】只填入圖片中實際出現的文字，若辨識不清或圖片中沒有此段落，填空字串
     - 嚴禁將 modelAnswer 的內容複製到 practicalNote

   若只有「擬答」沒有其他段落，modelAnswer 就直接存擬答內容，practicalNote 填空字串
   若只有「爭點解析」「解題架構」沒有「擬答」，則將兩者合並入 questionText，modelAnswer 填空字串
   若圖片中同時有多個段落，必須全部識別並分別填入對應欄位，不可遺漏任何段落

8. 只回傳 JSON，不要其他文字`,
            },
            {
              role: "user",
              content: markdownText
                // 第二階段：用 Markdown 文字輸入（不再傳圖片，節省 token）
                ? `以下是第 ${input.startPage} 頁到第 ${actualEndPage} 頁的 OCR 辨識文字，請從中提取所有題目：

${markdownText}`
                // 截圖模式：直接傳圖片
                : [
                    { type: "text" as const, text: `以下是${pageDesc}的考試試卷圖片，請提取所有題目：` },
                    ...imageContents,
                  ],
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "vision_questions",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  questions: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        questionNumber: { type: "integer" },
                        questionType: { type: "string", description: "multiple_choice 或 essay" },
                        questionText: { type: "string" },
                        optionA: { type: "string" },
                        optionB: { type: "string" },
                        optionC: { type: "string" },
                        optionD: { type: "string" },
                        correctAnswer: { type: "string" },
                        explanation: { type: "string" },
                        modelAnswer: { type: "string" },
                        practicalNote: { type: "string" },
                        pdfPage: { type: "integer" },
                      },
                      required: ["questionNumber", "questionType", "questionText", "optionA", "optionB", "optionC", "optionD", "correctAnswer", "explanation", "modelAnswer", "practicalNote", "pdfPage"],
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

        const rawContent = response?.choices?.[0]?.message?.content;
        const parsed = parseLLMJson<{ questions: any[] }>(rawContent);
        const questions = parsed?.questions ?? [];

        return {
          success: true,
          questions,
          pageRange: { start: input.startPage, end: actualEndPage },
          imageCount: imgPaths.length,
        };
      } finally {
        // 清除暫存檔案
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
        for (const p of imgPaths) { try { fs.unlinkSync(p); } catch {} }
        try { fs.rmdirSync(tmpImgDir); } catch {}
      }
    }),

  /** 截圖 OCR：將貼上的截圖 base64 用 AI Vision 辨識成純文字 */
  imageOcr: adminProcedure
    .input(z.object({
      imageBase64: z.string(), // data:image/... base64，文字模式下可為空字串
      hint: z.string().optional(), // 提示（如「題目文字」「選項」等）
      textContent: z.string().optional(), // 文字模式：直接傳入文字讓 AI 整理格式
    }))
    .mutation(async ({ input }) => {
      // 文字模式：直接用文字讓 AI 整理
      if (input.textContent) {
        const response = await invokeLLM({
          messages: [
            {
              role: "system",
              content: `你是一個文字整理助手。請將輸入的文字整理格式，保留原始內容不變，只修正排版、空白、換行等格式問題。不要加任何解釋或額外文字，只輸出整理後的文字內容。`,
            },
            {
              role: "user",
              content: `請整理以下${input.hint ?? "文字"}：\n${input.textContent}`,
            },
          ],
        });
        const text = response?.choices?.[0]?.message?.content ?? "";
        return { text };
      }
      // 截圖模式：用 AI Vision 辨識圖片，輸出保留排版的 HTML
      const response = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一個專業的 OCR 文字辨識助手，專門處理會計、財務、考試題目等內容。
請將圖片中的所有文字完整辨識出來，並輸出保留原始排版的 HTML 格式。

排版規則：
1. 【表格】：若圖片中有表格（含欄位標題、數字對齊），請輸出 <table> HTML，使用 <thead>/<tbody>/<tr>/<th>/<td>，數字欄位加 style="text-align:right"，文字欄位靠左。
2. 【會計分錄】：若有會計分錄格式（借方/貳方縮排、金額靠右），請用 <table> 格式輸出，不要加表頭，縮排用空白字元或 &nbsp; 表示：
   - 借方科目（不縮排）：<tr><td>日期</td><td>科目名稱</td><td style="text-align:right">金額</td><td></td></tr>
   - 貳方科目（縮排）：<tr><td></td><td style="padding-left:2em">科目名稱</td><td></td><td style="text-align:right">金額</td></tr>
   - 表格加 style="width:100%;border-collapse:collapse;font-family:monospace"
3. 【一般段落】：用 <p> 標籤，保留換行和縮排（縮排用 style="padding-left:Xem"）。
4. 【數學/計算式】：保留原始格式，用 <p> 包裹。
5. 只輸出 HTML 內容（不含 <html>/<body> 標籤），不要加任何說明文字。
6. 【重要】會計分錄的表格不要加外框，直接輸出 <table> 內容。`,
          },
          {
            role: "user",
            content: [
              {
                type: "image_url" as const,
                image_url: { url: input.imageBase64, detail: "high" as const },
              },
              {
                type: "text" as const,
                text: input.hint ? `請辨識圖片中的文字（${input.hint}），輸出保留排版的 HTML` : "請辨識圖片中的所有文字，輸出保留排版的 HTML",
              },
            ],
          },
        ],
      });
      let text = response?.choices?.[0]?.message?.content ?? "";
      // 清理 markdown code block 包裹（若 LLM 回傳了 ```html ... ```）
      text = text.replace(/^```html\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
      return { text, isHtml: true };
    }),

  /** 單題解析來源：用 AI 從題目文字中辨識 sourceTag/sourceYear/sourceSchool */
  parseQuestionSource: adminProcedure
    .input(z.object({ questionId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId)).limit(1);
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      // 用 AI 從題目文字中辨識來源
      const response = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一個考題來源辨識助手。請從題目文字中找出考試來源標記，格式通常是（民國年份年學校名系所名），如：（113年臺灣大學會計研究所）。
請回傳 JSON 格式：
{
  "sourceTag": "完整來源標籤，如 113年臺灣大學會計研究所",
  "sourceYear": "民國年份，如 113（純數字）",
  "sourceSchool": "學校名稱，如臺灣大學"
}
如果找不到來源，回傳 null 給所有欄位。`,
          },
          {
            role: "user",
            content: `題目文字：\n${q.questionText}`,
          },
        ],
        response_format: {
          type: "json_schema" as const,
          json_schema: {
            name: "source_info",
            strict: true,
            schema: {
              type: "object",
              properties: {
                sourceTag: { type: ["string", "null"] as any },
                sourceYear: { type: ["string", "null"] as any },
                sourceSchool: { type: ["string", "null"] as any },
              },
              required: ["sourceTag", "sourceYear", "sourceSchool"],
              additionalProperties: false,
            },
          },
        },
      });
      const raw = response?.choices?.[0]?.message?.content ?? "{}";
      let parsed: any = {};
      try { parsed = JSON.parse(raw); } catch {}
      const { sourceTag, sourceYear, sourceSchool } = parsed;
      if (sourceTag) {
        await db2.update(smartSolveQuestions)
          .set({ sourceTag: sourceTag ?? null, sourceYear: sourceYear ?? null, sourceSchool: sourceSchool ?? null })
          .where(eq(smartSolveQuestions.id, input.questionId));
      }
      return { sourceTag: sourceTag ?? null, sourceYear: sourceYear ?? null, sourceSchool: sourceSchool ?? null };
    }),

  /** 截圖解析來源：用 AI Vision 從截圖中辨識來源標記，並更新到題目 */
  parseSourceFromImage: adminProcedure
    .input(z.object({
      questionId: z.number(),
      imageBase64: z.string(), // data:image/... base64
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [q] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId)).limit(1);
      if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      const response = await invokeLLM({
        messages: [
          {
            role: "system",
            content: `你是一個考題來源辨識助手。請從圖片中找出考試來源標記，格式通常是（民國年份年學校名系所名），如：（113年臺灣大學會計研究所）。
請回傳 JSON 格式：
{
  "sourceTag": "完整來源標籤，如 113年臺灣大學會計研究所",
  "sourceYear": "民國年份，如 113（純數字）",
  "sourceSchool": "學校名稱，如臺灣大學"
}
如果找不到來源，回傳 null 給所有欄位。`,
          },
          {
            role: "user",
            content: [
              {
                type: "image_url" as const,
                image_url: { url: input.imageBase64, detail: "high" as const },
              },
              {
                type: "text" as const,
                text: "請從圖片中找出考試來源標記，格式如：（113年臺灣大學會計研究所）",
              },
            ],
          },
        ],
        response_format: {
          type: "json_schema" as const,
          json_schema: {
            name: "source_info",
            strict: true,
            schema: {
              type: "object",
              properties: {
                sourceTag: { type: ["string", "null"] as any },
                sourceYear: { type: ["string", "null"] as any },
                sourceSchool: { type: ["string", "null"] as any },
              },
              required: ["sourceTag", "sourceYear", "sourceSchool"],
              additionalProperties: false,
            },
          },
        },
      });
      const raw = response?.choices?.[0]?.message?.content ?? "{}";
      let parsed: any = {};
      try { parsed = JSON.parse(raw); } catch {}
      const { sourceTag, sourceYear, sourceSchool } = parsed;
      if (sourceTag) {
        await db2.update(smartSolveQuestions)
          .set({ sourceTag: sourceTag ?? null, sourceYear: sourceYear ?? null, sourceSchool: sourceSchool ?? null })
          .where(eq(smartSolveQuestions.id, input.questionId));
      }
      return { sourceTag: sourceTag ?? null, sourceYear: sourceYear ?? null, sourceSchool: sourceSchool ?? null };
    }),

  /** 批次重新分類：將沒有選項的題目自動改為申論題 */
  batchReclassify: adminProcedure
    .input(z.object({ bookId: z.number() })) // bookId 實際是 solveBookId（解題書 ID）
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得該解題書所有場次的 ID（用 solveBookId 查詢）
      const sessions = await db2
        .select({ id: smartSolveSessions.id })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.bookId));
      if (sessions.length === 0) return { updated: 0, total: 0 };
      const sessionIds = sessions.map(s => s.id);
      // 找出所有場次中沒有選項的題目（optionA 為 null、空字串、或全是空白）
      const questions = await db2
        .select({ id: smartSolveQuestions.id, questionType: smartSolveQuestions.questionType, optionA: smartSolveQuestions.optionA })
        .from(smartSolveQuestions)
        .where(inArray(smartSolveQuestions.sessionId, sessionIds));
      const toReclassify = questions.filter(q =>
        q.questionType === "multiple_choice" && (!q.optionA || q.optionA.trim() === "")
      );
      if (toReclassify.length === 0) return { updated: 0, total: questions.length };
      const ids = toReclassify.map(q => q.id);
      await db2.update(smartSolveQuestions)
        .set({ questionType: "essay" })
        .where(inArray(smartSolveQuestions.id, ids));
            return { updated: ids.length, total: questions.length };
    }),

  /**
   * 全自動批次辨識：指定頁碼範圍，自動每批執行兩階段辨識並存入資料庫
   * 回傳每批結果（已存題數、錯誤訊息）
   */
  autoBatchVisionRecognize: adminProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionId: z.number(),
      startPage: z.number().min(1),
      endPage: z.number().min(1),
      batchSize: z.number().min(5).max(20).default(20),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const [book] = await db2.select().from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '解題書不存在' });

      const [session] = await db2.select().from(smartSolveSessions).where(eq(smartSolveSessions.id, input.sessionId));
      if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: '場次不存在' });

      const sessionHints = {
        questionTypeHint: session.questionTypeHint ?? 'auto',
        hasAnswer: (session.hasAnswer ?? 1) === 1,
        hasExplanation: (session.hasExplanation ?? 1) === 1,
        sourceCategory: session.sourceCategory ?? 'unknown',
        decomposeNotes: session.decomposeNotes ?? '',
      };

      const typeHintMap: Record<string, string> = {
        multiple_choice_only: '請辨識選擇題（有 A/B/C/D 選項），忽略申論題',
        essay_only: '請辨識申論題/簡答題，忽略選擇題',
        mixed: '請辨識選擇題和申論題',
        auto: '請辨識選擇題和申論題（自動判斷）',
      };
      const typeHint = typeHintMap[sessionHints.questionTypeHint] ?? typeHintMap.auto;
      const sourceCategoryHint = sessionHints.sourceCategory === 'university_exam' ? '題目來源為大學考試（如研究所入學考試）。' :
        sessionHints.sourceCategory === 'national_exam' ? '題目來源為國考考試（如初等、對等、高考、專技等）。' :
        sessionHints.sourceCategory === 'mixed' ? '題目來源混合（包含大學考試和國考）。' : '';
      const answerHint = sessionHints.hasAnswer ? '圖片中有答案，請提取。' : '圖片中可能沒有答案，若沒有答案請留空。';
      const explanationHint = sessionHints.hasExplanation ? '圖片中有解析，請提取到 explanation 欄位。' : '圖片中可能沒有解析，若沒有請留空。';
      const extraNotes = sessionHints.decomposeNotes ? `額外說明：${sessionHints.decomposeNotes}` : '';

      let tmpPath: string | null = null;
      try {
        tmpPath = await downloadPdf(book.pdfUrl, `auto-batch-${input.solveBookId}`);
        const { pdf: pdfToImg } = await import('pdf-to-img');
        const pdfDoc = await pdfToImg(tmpPath, { scale: 2 });

        const batchResults: Array<{ batchIndex: number; startPage: number; endPage: number; savedCount: number; error?: string }> = [];
        let totalSaved = 0;
        const batchSize = input.batchSize;
        let batchIndex = 0;

        for (let batchStart = input.startPage; batchStart <= input.endPage; batchStart += batchSize) {
          const batchEnd = Math.min(batchStart + batchSize - 1, input.endPage);
          batchIndex++;
          try {
            // 第一階段：OCR 轉 Markdown
            const pageImages: Array<{ type: 'image_url'; image_url: { url: string } }> = [];
            for (let p = batchStart; p <= batchEnd; p++) {
              try {
                const pageBuffer = await pdfDoc.getPage(p);
                if (pageBuffer) {
                  const base64 = Buffer.from(pageBuffer).toString('base64');
                  pageImages.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${base64}` } });
                }
              } catch {}
            }
            if (pageImages.length === 0) {
              batchResults.push({ batchIndex, startPage: batchStart, endPage: batchEnd, savedCount: 0, error: '無法讀取頁面' });
              continue;
            }
            const ocrResp = await invokeLLM({
              messages: [
                { role: 'system', content: '你是一個 OCR 轉檢工具。請將圖片中的所有文字忠實轉寫為 Markdown，保留所有標題、項目符號、編號、段落結構。不要整理或摘要，直接輸出原始文字。' },
                { role: 'user', content: [
                  { type: 'text', text: `請將第 ${batchStart} 頁到第 ${batchEnd} 頁的內容轉寫為 Markdown。` },
                  ...pageImages,
                ] },
              ],
            });
            const markdownText = ocrResp?.choices?.[0]?.message?.content ?? '';

            // 第二階段：從 Markdown 提取結構化題目
            const response = await invokeLLM({
              messages: [
                {
                  role: 'system',
                  content: `你是一個專業的考試題目辨識系統。請從以下 Markdown 文字中提取所有題目。
${typeHint}
${sourceCategoryHint}
${answerHint}
${explanationHint}
${extraNotes}
規則：
1. 每題必須有 questionText
2. 選擇題必須提取 A/B/C/D 選項
3. 申論題的四段式解析：「等點解析」「解題架構」屬於 questionText；「擬答」「參考答案」屬於 modelAnswer；「實務怎麼說」屬於 practicalNote
4. pdfPage 為該題目出現的頁碼
5. 只回傳 JSON，不要其他文字`,
                },
                {
                  role: 'user',
                  content: `以下是第 ${batchStart} 頁到第 ${batchEnd} 頁的 OCR 辨識文字，請從中提取所有題目：
${markdownText}`,
                },
              ],
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: 'auto_batch_questions',
                  strict: true,
                  schema: {
                    type: 'object',
                    properties: {
                      questions: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            questionNumber: { type: 'integer' },
                            questionType: { type: 'string' },
                            questionText: { type: 'string' },
                            optionA: { type: 'string' },
                            optionB: { type: 'string' },
                            optionC: { type: 'string' },
                            optionD: { type: 'string' },
                            correctAnswer: { type: 'string' },
                            explanation: { type: 'string' },
                            modelAnswer: { type: 'string' },
                            practicalNote: { type: 'string' },
                            pdfPage: { type: 'integer' },
                          },
                          required: ['questionNumber', 'questionType', 'questionText', 'optionA', 'optionB', 'optionC', 'optionD', 'correctAnswer', 'explanation', 'modelAnswer', 'practicalNote', 'pdfPage'],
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
            const rawContent = response?.choices?.[0]?.message?.content;
            const parsed = parseLLMJson<{ questions: any[] }>(rawContent);
            const questions = parsed?.questions ?? [];
            let savedCount = 0;
            for (const q of questions) {
              if (!q.questionText?.trim()) continue;
              const [maxOrder] = await db2.select({ maxOrder: sql<number>`MAX(sort_order)` }).from(smartSolveQuestions).where(eq(smartSolveQuestions.sessionId, input.sessionId));
              const [maxNum] = await db2.select({ maxNum: sql<number>`MAX(question_number)` }).from(smartSolveQuestions).where(eq(smartSolveQuestions.sessionId, input.sessionId));
              await db2.insert(smartSolveQuestions).values({
                sessionId: input.sessionId,
                bookId: session.bookId,
                questionNumber: (maxNum?.maxNum ?? 0) + 1,
                questionType: (q.questionType === 'multiple_choice' || q.questionType === 'essay') ? q.questionType : 'essay',
                questionText: q.questionText ?? '',
                optionA: q.optionA || null,
                optionB: q.optionB || null,
                optionC: q.optionC || null,
                optionD: q.optionD || null,
                correctAnswer: q.correctAnswer || null,
                explanation: q.explanation || null,
                modelAnswer: q.modelAnswer || null,
                practicalNote: q.practicalNote || null,
                pdfPage: q.pdfPage || null,
                sortOrder: (maxOrder?.maxOrder ?? 0) + 1,
              });
              savedCount++;
            }
            totalSaved += savedCount;
            batchResults.push({ batchIndex, startPage: batchStart, endPage: batchEnd, savedCount });
          } catch (batchErr: any) {
            batchResults.push({ batchIndex, startPage: batchStart, endPage: batchEnd, savedCount: 0, error: batchErr?.message ?? '未知錯誤' });
          }
        }
        await pdfDoc.destroy();
        return { success: true, totalSaved, batchResults };
      } finally {
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
      }
    }),
  /** 從 JSON 套件直接匯入解題書（ibrain.smart_book.local_package.v1 格式）
   * 不需要 AI 拆 PDF，節省大量成本
   */
  importFromJson: adminProcedure
    .input(z.object({
      bookId: z.number().optional(),  // 關聯的教科書 ID（可選）
      jsonBase64: z.string(),      // JSON 檔案的 base64 內容
      fileName: z.string(),
      // 可覆寫 metadata 的標題（若未填則使用 JSON 內的 title）
      titleOverride: z.string().optional(),
      year: z.number().optional(),
      category: z.string().optional(),
      pdfBase64: z.string().optional(),   // PDF 檔案的 base64（可選）
      pdfFileName: z.string().optional(), // PDF 檔案名
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 若有提供 bookId，確認教科書存在
      if (input.bookId) {
        const [smartBook] = await db2.select({ id: smartBooks.id }).from(smartBooks).where(eq(smartBooks.id, input.bookId));
        if (!smartBook) throw new TRPCError({ code: "NOT_FOUND", message: "關聯教科書不存在" });
      }

      // 解析 JSON
      let pkg: any;
      try {
        const jsonStr = Buffer.from(input.jsonBase64, 'base64').toString('utf-8');
        pkg = JSON.parse(jsonStr);
      } catch {
        throw new TRPCError({ code: "BAD_REQUEST", message: "JSON 格式錯誤，無法解析" });
      }

      // 驗證 schema
      if (pkg.schema !== 'ibrain.smart_book.local_package.v1') {
        throw new TRPCError({ code: "BAD_REQUEST", message: `不支援的 schema 格式: ${pkg.schema}，需要 ibrain.smart_book.local_package.v1` });
      }

      const metadata = pkg.metadata ?? {};
      const chapters: any[] = pkg.chapters ?? [];
      const pages: any[] = pkg.pages ?? [];

      const title = input.titleOverride || metadata.title || input.fileName.replace('.json', '');
      const totalPages = metadata.total_pdf_pages ?? pages.length;

      // 若有 PDF，先上傳到 S3
      let pdfUrl = '';
      let pdfKey = '';
      if (input.pdfBase64 && input.pdfFileName) {
        try {
          const pdfBuffer = Buffer.from(input.pdfBase64, 'base64');
          const safeName = input.pdfFileName.replace(/[^a-zA-Z0-9._-]/g, '_');
          pdfKey = `solve-books/${Date.now()}-${safeName}`;
          const { url } = await storagePut(pdfKey, pdfBuffer, 'application/pdf');
          pdfUrl = url;
        } catch (e) {
          console.error('[importFromJson] PDF 上傳失敗:', e);
          // PDF 上傳失敗不阻斷匯入
        }
      }

      // 建立解題書記錄
      const [result] = await db2.insert(smartSolveBooks).values({
        bookId: input.bookId ?? null,
        title,
        year: input.year,
        pdfUrl,
        pdfKey,
        totalPages,
        bookType: 'by_session',
        processingStatus: 'extracting',
        processingStep: '正在從 JSON 匯入題目...',
        category: input.category,
        createdBy: ctx.user.id,
      });
      const solveBookId = (result as any).insertId;

      // 背景執行匯入邏輯
      setImmediate(async () => {
        try {
          let totalImported = 0;

          // 建立頁碼對映： page -> markdown
          const pageMarkdownMap = new Map<number, string>();
          for (const p of pages) {
            if (p.page && p.markdown) {
              pageMarkdownMap.set(p.page, p.markdown);
            }
          }

          // 建立各場次（chapters）
          for (let ci = 0; ci < chapters.length; ci++) {
            const ch = chapters[ci];
            const sessionTitle = ch.title || `場次 ${ci + 1}`;
            const startPage = ch.startPage ?? 1;
            const endPage = ch.endPage ?? startPage;

            // 插入場次
            const [sessionResult] = await db2.insert(smartSolveSessions).values({
              solveBookId,
              bookId: input.bookId,
              title: sessionTitle,
              startPage,
              endPage,
              sortOrder: ch.sortOrder ?? ci,
              source: 'manual',
              questionTypeHint: 'auto',
              hasAnswer: 1,
              hasExplanation: 1,
              sourceCategory: 'national_exam',
            });
            const sessionId = (sessionResult as any).insertId;

            // 從對應頁碼的 markdown 解析題目
            const questions = parseQuestionsFromPages(pageMarkdownMap, startPage, endPage);

            // 插入題目
            for (let qi = 0; qi < questions.length; qi++) {
              const q = questions[qi];
              await db2.insert(smartSolveQuestions).values({
                sessionId,
                bookId: input.bookId,
                questionNumber: qi + 1,
                questionType: q.optionA ? 'multiple_choice' : 'essay',
                questionText: q.questionText,
                optionA: q.optionA || null,
                optionB: q.optionB || null,
                optionC: q.optionC || null,
                optionD: q.optionD || null,
                correctAnswer: q.correctAnswer || null,
                explanation: q.explanation || null,
                pdfPage: q.pdfPage || null,
                sortOrder: qi,
              });
              totalImported++;
            }
          }

          // 更新狀態為完成
          await db2.update(smartSolveBooks).set({
            processingStatus: 'ready',
            processingStep: `匯入完成！共 ${chapters.length} 個場次、${totalImported} 題`,
          }).where(eq(smartSolveBooks.id, solveBookId));

        } catch (err) {
          console.error('[importFromJson] 錯誤:', err);
          await db2.update(smartSolveBooks).set({
            processingStatus: 'failed',
            processingStep: `匯入失敗: ${(err as Error).message}`,
          }).where(eq(smartSolveBooks.id, solveBookId));
        }
      });

      return { success: true, solveBookId };
    }),
});
// ===== 學生端 Router =====
export const smartSolveStudentRouter = router({
  /** 依教科書 ID 取得關聯的解題書列表（同時支援舊單一關聯和新多對多關聯表） */
  getBySmartBookId: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const isAdmin = ctx.user.role === "admin";
      // 方式1：舊的 bookId 直接關聯
      const booksViaBookId = await db2
        .select()
        .from(smartSolveBooks)
        .where(isAdmin
          ? eq(smartSolveBooks.bookId, input.smartBookId)
          : and(eq(smartSolveBooks.bookId, input.smartBookId), eq(smartSolveBooks.isPublic, 1)))
        .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));
      // 方式2：新的多對多關聯表
      const relRows = await db2
        .select({ solveBookId: smartSolveBookRelations.solveBookId })
        .from(smartSolveBookRelations)
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      const relSolveBookIds = relRows.map(r => r.solveBookId);
      let booksViaRelation: typeof booksViaBookId = [];
      if (relSolveBookIds.length > 0) {
        booksViaRelation = await db2
          .select()
          .from(smartSolveBooks)
          .where(isAdmin
            ? inArray(smartSolveBooks.id, relSolveBookIds)
            : and(inArray(smartSolveBooks.id, relSolveBookIds), eq(smartSolveBooks.isPublic, 1)))
          .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));
      }
      // 合併去重
      const seenIds = new Set<number>();
      const books: typeof booksViaBookId = [];
      for (const b of [...booksViaBookId, ...booksViaRelation]) {
        if (!seenIds.has(b.id)) { seenIds.add(b.id); books.push(b); }
      }
      books.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.title.localeCompare(b.title));
      // 取得場次數量
      const bookIds = books.map(b => b.id);
      let sessionCountMap: Record<number, number> = {};
      if (bookIds.length > 0) {
        const sessionCounts = await db2
          .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
          .from(smartSolveSessions)
          .where(inArray(smartSolveSessions.solveBookId, bookIds))
          .groupBy(smartSolveSessions.solveBookId);
        for (const row of sessionCounts) {
          sessionCountMap[row.solveBookId] = Number(row.cnt);
        }
      }
      return books.map(b => ({
        id: b.id,
        bookId: b.bookId,
        title: b.title,
        year: b.year,
        processingStatus: b.processingStatus,
        sessionCount: sessionCountMap[b.id] ?? 0,
        coverUrl: b.coverUrl ?? null,
      }));
    }),
  /** 取得公開解題書列表（按教科書分組） */
  list: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const isAdmin = ctx.user.role === "admin";
    const books = await db2
      .select()
      .from(smartSolveBooks)
      .where(isAdmin ? undefined : eq(smartSolveBooks.isPublic, 1))
      .orderBy(desc(smartSolveBooks.year), asc(smartSolveBooks.title));

    // 取得關聯教科書標題
    const bookIds = [...new Set(books.map(b => b.bookId))];
    let smartBookMap: Record<number, string> = {};
    if (bookIds.length > 0) {
      const smartBookRows = await db2
        .select({ id: smartBooks.id, title: smartBooks.title, coverImageUrl: smartBooks.coverImageUrl })
        .from(smartBooks)
        .where(inArray(smartBooks.id, bookIds));
      for (const row of smartBookRows) {
        smartBookMap[row.id] = row.title;
      }
    }

    // 取得場次數量
    const sessionCounts = await db2
      .select({ solveBookId: smartSolveSessions.solveBookId, cnt: count() })
      .from(smartSolveSessions)
      .groupBy(smartSolveSessions.solveBookId);
    const sessionCountMap: Record<number, number> = {};
    for (const row of sessionCounts) {
      sessionCountMap[row.solveBookId] = Number(row.cnt);
    }

    return books.map(b => ({
      id: b.id,
      bookId: b.bookId,
      title: b.title,
      year: b.year,
      totalPages: b.totalPages,
      processingStatus: b.processingStatus,
      smartBookTitle: smartBookMap[b.bookId] ?? "（未知教科書）",
      sessionCount: sessionCountMap[b.id] ?? 0,
    }));
  }),

  /** 取得解題書詳情（含場次） */
  getDetail: protectedProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const isAdmin = ctx.user.role === "admin";
      const [book] = await db2
        .select()
        .from(smartSolveBooks)
        .where(isAdmin
          ? eq(smartSolveBooks.id, input.solveBookId)
          : and(eq(smartSolveBooks.id, input.solveBookId), eq(smartSolveBooks.isPublic, 1)));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      // 取得 PDF URL（signed）
      let pdfUrl = book.pdfUrl;
      if (book.pdfKey) {
        try {
          const { url } = await storageGet(book.pdfKey);
          pdfUrl = url;
        } catch {}
      }

      const sessions = await db2
        .select()
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.solveBookId, input.solveBookId))
        .orderBy(asc(smartSolveSessions.sortOrder));

      // 取得每個場次的題目數量
      const sessionIds = sessions.map(s => s.id);
      let questionCounts: Record<number, number> = {};
      let mcCounts: Record<number, number> = {};
      let essayCounts: Record<number, number> = {};
      if (sessionIds.length > 0) {
        const qcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.sessionId, sessionIds))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of qcRows) {
          questionCounts[row.sessionId] = Number(row.cnt);
        }
        // 選擇題數量
        const mcRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(and(inArray(smartSolveQuestions.sessionId, sessionIds), eq(smartSolveQuestions.questionType, "multiple_choice")))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of mcRows) {
          mcCounts[row.sessionId] = Number(row.cnt);
        }
        // 申論題數量
        const essayRows = await db2
          .select({ sessionId: smartSolveQuestions.sessionId, cnt: count() })
          .from(smartSolveQuestions)
          .where(and(inArray(smartSolveQuestions.sessionId, sessionIds), eq(smartSolveQuestions.questionType, "essay")))
          .groupBy(smartSolveQuestions.sessionId);
        for (const row of essayRows) {
          essayCounts[row.sessionId] = Number(row.cnt);
        }
      }

      // 取得學生的作答記錄統計（每個場次）
      let recordStats: Record<number, { total: number; correct: number }> = {};
      if (sessionIds.length > 0) {
        const records = await db2
          .select({ sessionId: smartSolveRecords.sessionId, isCorrect: smartSolveRecords.isCorrect })
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.sessionId, sessionIds),
          ));
        for (const r of records) {
          if (!recordStats[r.sessionId]) recordStats[r.sessionId] = { total: 0, correct: 0 };
          recordStats[r.sessionId].total++;
          if (r.isCorrect === 1) recordStats[r.sessionId].correct++;
        }
      }

      return {
        book: { ...book, pdfUrl },
        sessions: sessions.map(s => ({
          ...s,
          questionCount: questionCounts[s.id] ?? 0,
          mcCount: mcCounts[s.id] ?? 0,
          essayCount: essayCounts[s.id] ?? 0,
          myStats: recordStats[s.id] ?? { total: 0, correct: 0 },
        })),
      };
    }),

  /** 取得場次題目（學生作答用） */
  getSessionQuestions: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId))
        .orderBy(asc(smartSolveQuestions.sortOrder));

      // 取得學生的作答記錄
      const questionIds = questions.map(q => q.id);
      let recordMap: Record<number, { userAnswer: string | null; isCorrect: number | null; aiGrading: string | null; aiScore: number | null; isLearned: number }> = {};
      if (questionIds.length > 0) {
        const records = await db2
          .select()
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.questionId, questionIds),
          ))
          .orderBy(desc(smartSolveRecords.createdAt));
        // 取每題最新一筆
        for (const r of records) {
          if (!recordMap[r.questionId]) {
            recordMap[r.questionId] = {
              userAnswer: r.userAnswer,
              isCorrect: r.isCorrect,
              aiGrading: r.aiGrading,
              aiScore: r.aiScore,
              isLearned: r.isLearned,
            };
          }
        }
      }

      return questions.map(q => ({
        ...q,
        myRecord: recordMap[q.id] ?? null,
      }));
    }),

  /** 取得多個場次的題目（計時練習用） */
  getMultiSessionQuestions: protectedProcedure
    .input(z.object({ sessionIds: z.array(z.number()) }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      if (input.sessionIds.length === 0) return [];
      const questions = await db2
        .select()
        .from(smartSolveQuestions)
        .where(inArray(smartSolveQuestions.sessionId, input.sessionIds))
        .orderBy(asc(smartSolveQuestions.sessionId), asc(smartSolveQuestions.sortOrder));

      const questionIds = questions.map(q => q.id);
      let recordMap: Record<number, { userAnswer: string | null; isCorrect: number | null; aiGrading: string | null; aiScore: number | null; isLearned: number }> = {};
      if (questionIds.length > 0) {
        const records = await db2
          .select()
          .from(smartSolveRecords)
          .where(and(
            eq(smartSolveRecords.userId, ctx.user.id),
            inArray(smartSolveRecords.questionId, questionIds),
          ))
          .orderBy(desc(smartSolveRecords.createdAt));
        for (const r of records) {
          if (!recordMap[r.questionId]) {
            recordMap[r.questionId] = {
              userAnswer: r.userAnswer,
              isCorrect: r.isCorrect,
              aiGrading: r.aiGrading,
              aiScore: r.aiScore,
              isLearned: r.isLearned,
            };
          }
        }
      }
      return questions.map(q => ({ ...q, myRecord: recordMap[q.id] ?? null }));
    }),

  /** 提交作答（選擇題自動批改，簡答題 AI 批改） */
  submitAnswer: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      userAnswer: z.string(),
      helperImageDataUrl: z.string().optional(), // 與舊版相容（單圖）
      helperImageDataUrls: z.array(z.string()).max(5).optional(), // 新版多圖（最多5張）
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [question] = await db2.select().from(smartSolveQuestions).where(eq(smartSolveQuestions.id, input.questionId));
      if (!question) throw new TRPCError({ code: "NOT_FOUND", message: "題目不存在" });
      // 取得解題書 ID（經由 session 查詢）
      const [session] = await db2.select({ solveBookId: smartSolveSessions.solveBookId }).from(smartSolveSessions).where(eq(smartSolveSessions.id, question.sessionId));
      const solveBookId = session?.solveBookId ?? question.bookId;

      let isCorrect: number | null = null;
      let aiGrading: string | null = null;
      let aiScore: number | null = null;

      // 合併新舊多圖（選擇題也需要這個變數供 S3 上傳判斷）
      const helperImages: string[] = input.helperImageDataUrls?.length
        ? input.helperImageDataUrls
        : (input.helperImageDataUrl ? [input.helperImageDataUrl] : []);

      if (question.questionType === "multiple_choice") {
        // 選擇題：自動批改
        isCorrect = input.userAnswer.toUpperCase() === (question.correctAnswer ?? "").toUpperCase() ? 1 : 0;
      } else {
        // 簡答題：AI 批改
        const isImageAnswer = input.userAnswer.startsWith("data:image/");
        const hasHelperImage = helperImages.length > 0;
        try {
          // 圖片作答（手寫/拍照）：用視覺模型批改
          let userContent: string | Array<{ type: string; text?: string; image_url?: { url: string; detail: string } }>;
          if (isImageAnswer) {
            userContent = [
              { type: "text" as const, text: `題目：${question.questionText}\n擬答（標準答案）：${question.modelAnswer ?? "（無擬答）"}\n請批改學生的手寫作答（圖片）：` },
              { type: "image_url" as const, image_url: { url: input.userAnswer, detail: "high" as const } },
            ];
          } else if (hasHelperImage) {
            // 文字答案 + 多張輔助圖
            userContent = [
              { type: "text" as const, text: `題目：${question.questionText}\n擬答（標準答案）：${question.modelAnswer ?? "（無擬答）"}\n學生文字作答：${input.userAnswer || "（無文字）"}\n請一併參考下方學生的輔助手寫圖（共${helperImages.length}張）來批改：` },
              ...helperImages.map(url => ({ type: "image_url" as const, image_url: { url, detail: "high" as const } })),
            ];
          } else {
            userContent = `題目：${question.questionText}\n\n擬答（標準答案）：${question.modelAnswer ?? "（無擬答）"}\n\n學生答案：${input.userAnswer}`;
          }

          const response = await invokeLLM({
            messages: [
              {
                role: "system",
                content: `你是一個公務員考試閱卷老師。請批改學生的申論題答案。
評分標準：
1. 給予 0-100 分的分數
2. 指出答案的優點和缺點
3. 說明與標準答案的差異
4. 只回傳 JSON，不要其他文字`,
              },
              {
                role: "user",
                content: userContent,
              },
            ],
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "grading",
                strict: true,
                schema: {
                  type: "object",
                  properties: {
                    score: { type: "integer" },
                    feedback: { type: "string" },
                    strengths: { type: "string" },
                    weaknesses: { type: "string" },
                  },
                  required: ["score", "feedback", "strengths", "weaknesses"],
                  additionalProperties: false,
                },
              },
            },
          });
          const rawContent = response?.choices?.[0]?.message?.content;
          const parsed = parseLLMJson<{ score: number; feedback: string; strengths: string; weaknesses: string }>(rawContent);
          if (parsed) {
            aiScore = parsed.score;
            aiGrading = `**評分：${parsed.score}/100**\n\n${parsed.feedback}\n\n**優點：** ${parsed.strengths}\n\n**待改進：** ${parsed.weaknesses}`;
          }
        } catch (e) {
          console.error("[smartSolve] AI grading error:", e);
        }
      }

      // 上傳所有輔助圖到 S3（多圖支援）
      let helperImageUrl: string | null = null;
      if (helperImages.length > 0) {
        try {
          const { storagePut } = await import('../storage.js');
          const urls: string[] = [];
          for (let i = 0; i < helperImages.length; i++) {
            const imgDataUrl = helperImages[i];
            const base64Data = imgDataUrl.replace(/^data:image\/\w+;base64,/, '');
            const buffer = Buffer.from(base64Data, 'base64');
            const ext = imgDataUrl.startsWith('data:image/png') ? 'png' : 'jpg';
            const fileKey = `helper-images/${ctx.user.id}-${Date.now()}-${i}.${ext}`;
            const { url } = await storagePut(fileKey, buffer, `image/${ext}`);
            urls.push(url);
          }
          helperImageUrl = urls.join(','); // 多圖以逗號分隔儲存
        } catch (e) {
          console.error('[smartSolve] helper image upload error:', e);
        }
      }

      // 插入作答記錄（bookId 儲存解題書 ID，讓紀錄跟著使用者而非教科書）
      await db2.insert(smartSolveRecords).values({
        userId: ctx.user.id,
        questionId: input.questionId,
        sessionId: question.sessionId,
        bookId: solveBookId,
        questionType: question.questionType,
        userAnswer: input.userAnswer,
        isCorrect,
        aiGrading,
        aiScore,
        isLearned: 0,
        addedToNote: 0,
        helperImageUrl,
      });

      return {
        isCorrect,
        correctAnswer: question.correctAnswer,
        explanation: question.explanation,
        aiGrading,
        aiScore,
        helperImageUrl,
      };
    }),

  /** 取得錯題本 */
  getWrongAnswers: protectedProcedure
    .input(z.object({
      bookId: z.number().optional(),
      solveBookId: z.number().optional(),
      onlyUnlearned: z.boolean().default(false),
    }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      const conditions = [
        eq(smartSolveRecords.userId, ctx.user.id),
        eq(smartSolveRecords.isCorrect, 0),
      ];
      // bookId 字段現在儲存解題書 ID，支援舊教科書 ID 查詢（向下相容）
      if (input.solveBookId) conditions.push(eq(smartSolveRecords.bookId, input.solveBookId));
      else if (input.bookId) conditions.push(eq(smartSolveRecords.bookId, input.bookId));
      if (input.onlyUnlearned) conditions.push(eq(smartSolveRecords.isLearned, 0));

      const records = await db2
        .select()
        .from(smartSolveRecords)
        .where(and(...conditions))
        .orderBy(desc(smartSolveRecords.createdAt))
        .limit(100);

      // 取得題目詳情
      const questionIds = [...new Set(records.map(r => r.questionId))];
      let questionMap: Record<number, any> = {};
      if (questionIds.length > 0) {
        const questions = await db2
          .select()
          .from(smartSolveQuestions)
          .where(inArray(smartSolveQuestions.id, questionIds));
        for (const q of questions) {
          questionMap[q.id] = q;
        }
      }

      return records.map(r => ({
        ...r,
        question: questionMap[r.questionId] ?? null,
      }));
    }),

  /** 標記錯題為已學會 */
  markLearned: protectedProcedure
    .input(z.object({ recordId: z.number(), isLearned: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db2.update(smartSolveRecords)
        .set({ isLearned: input.isLearned ? 1 : 0 })
        .where(and(eq(smartSolveRecords.id, input.recordId), eq(smartSolveRecords.userId, ctx.user.id)));
      return { success: true };
    }),

  /** 取得學習統計 */
  getStats: protectedProcedure
    .input(z.object({ solveBookId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const [book] = await db2.select({ bookId: smartSolveBooks.bookId }).from(smartSolveBooks).where(eq(smartSolveBooks.id, input.solveBookId));
      if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "解題書不存在" });

      const records = await db2
        .select({ isCorrect: smartSolveRecords.isCorrect, questionType: smartSolveRecords.questionType })
        .from(smartSolveRecords)
        .where(and(
          eq(smartSolveRecords.userId, ctx.user.id),
          eq(smartSolveRecords.bookId, input.solveBookId), // 現在 bookId 儲存解題書 ID
        ));

      const total = records.length;
      const correct = records.filter(r => r.isCorrect === 1).length;
      const mcTotal = records.filter(r => r.questionType === "multiple_choice").length;
      const mcCorrect = records.filter(r => r.questionType === "multiple_choice" && r.isCorrect === 1).length;

      return {
        total,
        correct,
        accuracy: total > 0 ? Math.round((correct / total) * 100) : 0,
        mcTotal,
        mcCorrect,
        mcAccuracy: mcTotal > 0 ? Math.round((mcCorrect / mcTotal) * 100) : 0,
      };
    }),

  /** 智能詳解：對單一題目進行 AI 詳細解析 */
  solveQuestion: protectedProcedure
    .input(z.object({
      questionId: z.number().optional(), // 若提供，先查快取
      questionText: z.string().min(1).max(5000),
      options: z.array(z.object({ label: z.string(), text: z.string() })).optional(),
      correctAnswer: z.string().optional(),
      explanation: z.string().optional(),
      bookTitle: z.string().optional(),
      subjectName: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      // 若有 questionId，先查資料庫快取
      if (input.questionId && db2) {
        const { smartSolveQuestions } = await import("../../drizzle/schema");
        const cached = await db2.select({ aiExplanation: smartSolveQuestions.aiExplanation })
          .from(smartSolveQuestions)
          .where(eq(smartSolveQuestions.id, input.questionId))
          .limit(1);
        if (cached[0]?.aiExplanation) {
          return { explanation: cached[0].aiExplanation, fromCache: true };
        }
      }

      const optionsText = input.options && input.options.length > 0
        ? "\n選項：\n" + input.options.map(o => `${o.label}. ${o.text}`).join("\n")
        : "";
      const answerText = input.correctAnswer ? `\n正確答案：${input.correctAnswer}` : "";
      const explanationText = input.explanation ? `\n原始解析：${input.explanation}` : "";
      const contextParts = [
        input.subjectName && `科目：${input.subjectName}`,
        input.bookTitle && `書目：${input.bookTitle}`,
      ].filter(Boolean);
      const contextText = contextParts.length > 0 ? contextParts.join("、") + "\n" : "";

      const systemPrompt = `你是考試輔導老師。請用繁體中文回答，精簡扣要，不超過 5 行。
只需說明：①關鍵概念 ②正確答案的理由 ③常見陥阱（若有）。勿進行完整教學或展開後續知識點。`;

      const userPrompt = `${contextText}\n題目：${input.questionText}${optionsText}${answerText}${explanationText}\n\n精簡解析（不超過 5 行）：`;

      const response = await invokeLLM({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

            const explanation = sanitizeLLMText(response?.choices?.[0]?.message?.content ?? "AI 解析暫時無法使用，請稍後再試。");
      // 若有 questionId，將結果存入資料庫快取
      if (input.questionId && db2 && explanation) {
        const { smartSolveQuestions } = await import("../../drizzle/schema");
        await db2.update(smartSolveQuestions)
          .set({ aiExplanation: explanation, isAiExplained: 1 })
          .where(eq(smartSolveQuestions.id, input.questionId));
      }

      return { explanation, fromCache: false };
    }),

  /** 批次預生成詳解（後台使用）：寫入 aiExplanation 快取，不覆蓋原始解析 */
  preGenerateExplanations: protectedProcedure
    .input(z.object({
      sessionId: z.number(),
      bookTitle: z.string().optional(),
      subjectName: z.string().optional(),
      overwrite: z.boolean().default(false), // 是否覆蓋已有的詳解
    }))
    .mutation(async ({ input, ctx }) => {
      if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN', message: '僅管理員可使用此功能' });
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const { smartSolveQuestions } = await import("../../drizzle/schema");

      // 取得該場次所有題目
      const questions = await db2.select()
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, input.sessionId));

      const toGenerate = input.overwrite
        ? questions
        : questions.filter(q => !q.aiExplanation?.trim());

      let generated = 0;
      let failed = 0;
      const skipped = questions.length - toGenerate.length;

      for (const q of toGenerate) {
        try {
          const questionText = (q.questionText ?? '').replace(/<[^>]+>/g, '').trim();
          const options = ["A", "B", "C", "D"]
            .map(l => ({ label: l, text: (q as any)[`option${l}`] ?? "" }))
            .filter(o => o.text);
          const optionsText = options.length > 0
            ? "\n選項：\n" + options.map(o => `${o.label}. ${o.text}`).join("\n")
            : "";
          const answerText = q.correctAnswer ? `\n正確答案：${q.correctAnswer}` : "";
          const explanationText = q.explanation ? `\n原始解析：${q.explanation}` : "";
          const contextParts = [
            input.subjectName && `科目：${input.subjectName}`,
            input.bookTitle && `書目：${input.bookTitle}`,
          ].filter(Boolean);
          const contextText = contextParts.length > 0 ? contextParts.join("、") + "\n" : "";

          const systemPrompt = `你是台灣考試輔導老師，擅長會計、法科與證照題目的逐題詳解。
請用繁體中文，回答要可直接給學生閱讀。
若題目資訊不足，請明確標示「依題目資料判斷」，不要捏造缺漏數字或不存在的法條。`;
          const userPrompt = q.questionType === "essay"
            ? `${contextText}題型：申論題
題目：${questionText}${explanationText}
${q.modelAnswer ? `\n既有參考答案：${q.modelAnswer}` : ""}

請產出 Markdown 詳解，包含：
## 作答方向
## 得分重點
## 參考答案
## 常見扣分點
內容要完整但不要冗長。`
            : `${contextText}題型：選擇題
題目：${questionText}${optionsText}${answerText}${explanationText}

請產出 Markdown 詳解，包含：
## 正確答案
## 解題關鍵
## 選項解析
## 常見陷阱
選項解析請逐一說明 A、B、C、D；若選項缺漏，請只解析現有選項。`;

          const response = await invokeLLM({
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          });
          const explanation = sanitizeLLMText(response?.choices?.[0]?.message?.content ?? "").trim();
          if (explanation) {
            await db2.update(smartSolveQuestions)
              .set({ aiExplanation: explanation, isAiExplained: 1 })
              .where(eq(smartSolveQuestions.id, q.id));
            generated++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }

      return { total: toGenerate.length, generated, failed, skipped };
    }),

  /** 儲存計時練習記錄 */
  saveTimedRecord: protectedProcedure
    .input(z.object({
      solveBookId: z.number(),
      sessionIds: z.array(z.number()),
      totalMinutes: z.number(),
      limitCount: z.number().nullable(),
      totalQuestions: z.number(),
      answeredCount: z.number(),
      correctCount: z.number(),
      usedSeconds: z.number(),
      isTimeout: z.boolean(),
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { smartSolveTimedRecords } = await import("../../drizzle/schema");
      await db2.insert(smartSolveTimedRecords).values({
        userId: ctx.user.id,
        solveBookId: input.solveBookId,
        sessionIds: JSON.stringify(input.sessionIds),
        totalMinutes: input.totalMinutes,
        limitCount: input.limitCount,
        totalQuestions: input.totalQuestions,
        answeredCount: input.answeredCount,
        correctCount: input.correctCount,
        usedSeconds: input.usedSeconds,
        isTimeout: input.isTimeout ? 1 : 0,
        createdAt: Date.now(),
      });
      return { success: true };
    }),

  /** 根據書本 ID 和頁碼查詢對應的場次 */
  getSessionByPage: protectedProcedure
    .input(z.object({ smartBookId: z.number(), page: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 先找關聯的解題書
      const relations = await db2
        .select({ solveBookId: smartSolveBookRelations.solveBookId })
        .from(smartSolveBookRelations)
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      if (!relations.length) return null;
      const solveBookIds = relations.map(r => r.solveBookId);
      // 查詢頁碼在範圍內的 session
      const sessions = await db2
        .select()
        .from(smartSolveSessions)
        .where(and(
          inArray(smartSolveSessions.solveBookId, solveBookIds),
          lte(smartSolveSessions.startPage, input.page),
          gte(smartSolveSessions.endPage, input.page),
        ))
        .limit(1);
      if (!sessions.length) return null;
      const session = sessions[0];
      // 確認有題目
      const [qCount] = await db2
        .select({ cnt: count() })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.sessionId, session.id));
      return {
        sessionId: session.id,
        solveBookId: session.solveBookId,
        title: session.title,
                questionCount: Number(qCount?.cnt ?? 0),
      };
    }),

  /** 取得指定書本頁碼的考題（用於「這頁有考題嗎？」功能）
   * 兩段式搜尋：
   * 1. 章節標題比對：用頁碼找到所在章節，再用章節標題去比對 session 標題
   * 2. 備援關鍵字搜尋：若章節比對找不到，用章節標題關鍵字直接搜尋 questionText
   */
  /** 取得與指定教科書關聯的所有解題書清單 */
  getRelatedSolveBooks: protectedProcedure
    .input(z.object({ smartBookId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const relations = await db2
        .select({
          solveBookId: smartSolveBookRelations.solveBookId,
          title: smartSolveBooks.title,
          year: smartSolveBooks.year,
        })
        .from(smartSolveBookRelations)
        .innerJoin(smartSolveBooks, eq(smartSolveBooks.id, smartSolveBookRelations.solveBookId))
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      return relations.map(r => ({ solveBookId: r.solveBookId, title: r.title ?? '', year: r.year }));
    }),

  getQuestionsForPage: protectedProcedure
    .input(z.object({
      smartBookId: z.number(),
      page: z.number(),
      limit: z.number().default(3),  // 要出幾題（隨機抄取）
      countOnly: z.boolean().default(false),  // 只查總題數，不回傳題目內容
      solveBookId: z.number().optional(),  // 指定解題書（不指定則搜尋所有關聯解題書）
      searchMode: z.enum(['page', 'chapter']).default('chapter'),  // page=本頁（子章節精準）, chapter=本章（主章節廣泛）
    }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // ── 步驟 1：找關聯的解題書（同時取書名）──
      const relations = await db2
        .select({
          solveBookId: smartSolveBookRelations.solveBookId,
          title: smartSolveBooks.title,
          year: smartSolveBooks.year,
        })
        .from(smartSolveBookRelations)
        .innerJoin(smartSolveBooks, eq(smartSolveBooks.id, smartSolveBookRelations.solveBookId))
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      if (!relations.length) return { questions: [], totalCount: 0, sessionTitle: null, solveBookId: null, sessionId: null, matchMethod: null, solveBookTitle: null };
      // 如果指定了 solveBookId，就只搜尋該本解題書
      const filteredRelations = input.solveBookId
        ? relations.filter(r => r.solveBookId === input.solveBookId)
        : relations;
      if (!filteredRelations.length) return { questions: [], totalCount: 0, sessionTitle: null, solveBookId: null, sessionId: null, matchMethod: null, solveBookTitle: null };
      const solveBookIds = filteredRelations.map(r => r.solveBookId);
      const solveBookTitleMap = new Map(filteredRelations.map(r => [r.solveBookId, r.title ?? '']));

      // ── 步驟 2：用頁碼找到教科書所在章節（取所有覆蓋該頁的章節）──
      const chaptersAtPage = await db2
        .select({
          id: smartBookChapters.id,
          title: smartBookChapters.title,
          parentChapterId: smartBookChapters.parentChapterId,
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
        })
        .from(smartBookChapters)
        .where(and(
          eq(smartBookChapters.bookId, input.smartBookId),
          lte(smartBookChapters.startPage, input.page),
          gte(smartBookChapters.endPage, input.page),
          eq(smartBookChapters.isEnabled, 1),
        ))
        .orderBy(asc(smartBookChapters.startPage));

      // 取得所有層級的章節關鍵字（子章節 + 父章節）
      // 將章節標題拆成多個短關鍵字（用頓號、「及」、空白分割）
      // 這樣即使教科書和解題書用了不同連接詞（「及」 vs 「、」）也能比對
      const extractKeywords = (title: string): string[] => {
        // 先移除章節編號前置詞
        let cleaned = title
          .replace(/^第[一二三四五六七八九十百千万\d]+[章節節]\s*/, '')
          .replace(/^[第一二三四五六七八九十百千万\d]+[章節節、.\.．]\s*/, '')
          .replace(/^[\d一二三四五六七八九十]+[、.\.．]\s*/, '')
          .trim();
        if (!cleaned) return [];
        // 移除括號內容（如「(IAS 40)」、「(IFRS 5)」），避免括號干擾比對
        cleaned = cleaned.replace(/\([^)]*\)/g, '').replace(/（[^）]*）/g, '').trim();
        if (!cleaned) return [];
        // 用頓號、「及」、「與」、「和」分割成多個短關鍵字
        const parts = cleaned.split(/[、。，；]|及|與|和/).map(p => p.trim()).filter(p => p.length >= 2);
        // 如果分割後只有一個，直接用整個清理後的標題
        if (parts.length <= 1) return [cleaned];
        // 回傳分割的短關鍵字 + 整個標題（提高比對機率）
        return [...parts, cleaned];
      };

      // 依据 searchMode 決定搜尋範圍
      // page 模式：只用子章節（節）關鍵字，範圍較小但更精準
      // chapter 模式：用所有章節關鍵字（包含主章節），範圍較大
      const keywordSet = new Set<string>();
      if (input.searchMode === 'page') {
        // 只用子章節（有 parentChapterId 的）
        const subChapters = chaptersAtPage.filter(c => c.parentChapterId !== null);
        const targetChapters = subChapters.length > 0 ? subChapters : chaptersAtPage;
        for (const ch of targetChapters) {
          for (const kw of extractKeywords(ch.title)) keywordSet.add(kw);
        }
      } else {
        // chapter 模式：所有章節關鍵字（包含主章節）
        for (const ch of chaptersAtPage) {
          for (const kw of extractKeywords(ch.title)) keywordSet.add(kw);
        }
      }
      const keywords = Array.from(keywordSet);

      // 優先選子章節（有 parentChapterId），否則選主章節
      const chapterAtPage = chaptersAtPage.find(c => c.parentChapterId !== null) ?? chaptersAtPage[0] ?? null;
      const rawChapterTitle = chapterAtPage?.title ?? '';

      if (keywords.length === 0) {
        return { questions: [], totalCount: 0, sessionTitle: rawChapterTitle || null, solveBookId: null, sessionId: null, matchMethod: null, solveBookTitle: null };
      }

      // page 模式：若子章節關鍵字找不到 session，自動 fallback 到父章節關鍵字
      // （解題書可能只按主章分 session，沒有按節分）
      let effectiveKeywords = keywords;
      let effectiveChapterTitle = rawChapterTitle;

      const questionSelectFields = {
        id: smartSolveQuestions.id,
        sessionId: smartSolveQuestions.sessionId,
        questionText: smartSolveQuestions.questionText,
        optionA: smartSolveQuestions.optionA,
        optionB: smartSolveQuestions.optionB,
        optionC: smartSolveQuestions.optionC,
        optionD: smartSolveQuestions.optionD,
        correctAnswer: smartSolveQuestions.correctAnswer,
        explanation: smartSolveQuestions.explanation,
        pdfPage: smartSolveQuestions.pdfPage,
        sourceTag: smartSolveQuestions.sourceTag,
        sourceYear: smartSolveQuestions.sourceYear,
        sourceSchool: smartSolveQuestions.sourceSchool,
        questionType: smartSolveQuestions.questionType,
        sortOrder: smartSolveQuestions.sortOrder,
      };

      // ── 步驟 3：多層次搜尋（子章節 → 父章節 → 所有關鍵字 OR 搜尋）──
      // 建立 OR 條件：所有關鍵字都去比對 session 標題
      const sessionLikeConditions = keywords.map(kw => like(smartSolveSessions.title, `%${kw}%`));
      const matchedSessions = await db2
        .select({ id: smartSolveSessions.id, title: smartSolveSessions.title, solveBookId: smartSolveSessions.solveBookId })
        .from(smartSolveSessions)
        .where(and(
          inArray(smartSolveSessions.solveBookId, solveBookIds),
          or(...sessionLikeConditions),
        ))
        .limit(20);  // 最多取 20 個相關 session

      // page 模式：子章節找不到時，fallback 到父章節關鍵字
      if (matchedSessions.length === 0 && input.searchMode === 'page') {
        const mainChapters = chaptersAtPage.filter(c => c.parentChapterId === null);
        if (mainChapters.length > 0) {
          const fallbackKeywordSet = new Set<string>();
          for (const ch of mainChapters) {
            for (const kw of extractKeywords(ch.title)) fallbackKeywordSet.add(kw);
          }
          effectiveKeywords = Array.from(fallbackKeywordSet);
          effectiveChapterTitle = mainChapters[0].title;
          if (effectiveKeywords.length > 0) {
            const fallbackConditions = effectiveKeywords.map(kw => like(smartSolveSessions.title, `%${kw}%`));
            const fallbackSessions = await db2
              .select({ id: smartSolveSessions.id, title: smartSolveSessions.title, solveBookId: smartSolveSessions.solveBookId })
              .from(smartSolveSessions)
              .where(and(
                inArray(smartSolveSessions.solveBookId, solveBookIds),
                or(...fallbackConditions),
              ))
              .limit(20);
            if (fallbackSessions.length > 0) {
              matchedSessions.push(...fallbackSessions);
            }
          }
        }
      }

      if (matchedSessions.length === 0) {
        return { questions: [], totalCount: 0, sessionTitle: effectiveChapterTitle || rawChapterTitle || null, solveBookId: null, sessionId: null, matchMethod: null, solveBookTitle: null };
      }

      const sessionIds = matchedSessions.map(s => s.id);

      // ── 步驟 4：查詢所有符合的題目（取得總題數）──
      const allQuestions = await db2
        .select(questionSelectFields)
        .from(smartSolveQuestions)
        .where(and(
          inArray(smartSolveQuestions.sessionId, sessionIds),
          eq(smartSolveQuestions.questionType, 'multiple_choice'),
        ))
        .orderBy(asc(smartSolveQuestions.sortOrder))
        .limit(500);  // 最多取 500 題用於計算總數和隨機抽取

      const totalCount = allQuestions.length;

      if (totalCount === 0) {
        const s = matchedSessions[0];
        return { questions: [], totalCount: 0, sessionTitle: s.title, solveBookId: s.solveBookId, sessionId: s.id, matchMethod: 'chapter_title', solveBookTitle: solveBookTitleMap.get(s.solveBookId) ?? null };
      }

      // ── 步驟 5：隨機抽取 limit 題 ──
      const shuffled = [...allQuestions].sort(() => Math.random() - 0.5);
      const questions = shuffled.slice(0, Math.min(input.limit, totalCount));

      const s = matchedSessions[0];
      // 判斷比對方式（子章節 or 父章節）
      const subChapter = chaptersAtPage.find(c => c.parentChapterId !== null);
      const matchMethod = subChapter ? 'section_title' : 'chapter_title';

      return {
        questions,
        totalCount,
        sessionTitle: s.title,
        solveBookId: s.solveBookId,
        sessionId: s.id,
        matchMethod,
        solveBookTitle: solveBookTitleMap.get(s.solveBookId) ?? null,
      };
    }),

  /** 取得計時練習歷史記錄 */
  getTimedHistory: protectedProcedure
    .input(z.object({ solveBookId: z.number(), limit: z.number().default(20) }))
    .query(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      const { smartSolveTimedRecords } = await import("../../drizzle/schema");
      const records = await db2
        .select()
        .from(smartSolveTimedRecords)
        .where(and(
          eq(smartSolveTimedRecords.userId, ctx.user.id),
          eq(smartSolveTimedRecords.solveBookId, input.solveBookId),
        ))
        .orderBy(desc(smartSolveTimedRecords.createdAt))
        .limit(input.limit);
      return records;
    }),

  /** 從截圖提取關鍵字（AI 辨識圖片內容） */
  extractKeywordsFromImage: protectedProcedure
    .input(z.object({
      imageBase64: z.string(),  // base64 encoded image
      mimeType: z.string().default('image/png'),
    }))
    .mutation(async ({ input }) => {
      const dataUrl = `data:${input.mimeType};base64,${input.imageBase64}`;
      const response = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: '你是考試輔導助手。請從圖片中提取 2-4 個最重要的考試關鍵字（名詞或概念），用於搜尋相關考題。只回傳關鍵字，用逗號分隔，不要其他說明。例如：「存貨評價,成本流動假設」',
          },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: dataUrl, detail: 'low' } },
              { type: 'text', text: '請從這張圖片中提取 2-4 個考試關鍵字，用逗號分隔。' },
            ],
          },
        ],
      });
      const raw = (response as any)?.choices?.[0]?.message?.content ?? '';
      const keywords = raw.split(/[,，、]/).map((k: string) => k.trim()).filter((k: string) => k.length >= 2 && k.length <= 20);
      return { keywords: keywords.slice(0, 4) };
    }),

  /** 用關鍵字搜尋考題（AI 問答頁面「關鍵字找考題」功能） */
  searchQuestionsByKeyword: protectedProcedure
    .input(z.object({
      keywords: z.array(z.string().min(1)).min(1).max(10),
      smartBookId: z.number(),
      solveBookId: z.number().optional(),  // 指定解題書（不指定則搜尋所有關聯解題書）
      limit: z.number().default(3),
      countOnly: z.boolean().default(false),
    }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // ── 步驟 1：找關聯的解題書 ──
      const relations = await db2
        .select({
          solveBookId: smartSolveBookRelations.solveBookId,
          title: smartSolveBooks.title,
        })
        .from(smartSolveBookRelations)
        .innerJoin(smartSolveBooks, eq(smartSolveBooks.id, smartSolveBookRelations.solveBookId))
        .where(eq(smartSolveBookRelations.smartBookId, input.smartBookId));
      if (!relations.length) return { questions: [], totalCount: 0, sessionTitle: null, solveBookId: null, sessionId: null, solveBookTitle: null };
      const filteredRelations = input.solveBookId
        ? relations.filter(r => r.solveBookId === input.solveBookId)
        : relations;
      if (!filteredRelations.length) return { questions: [], totalCount: 0, sessionTitle: null, solveBookId: null, sessionId: null, solveBookTitle: null };
      const solveBookIds = filteredRelations.map(r => r.solveBookId);
      const solveBookTitleMap = new Map(filteredRelations.map(r => [r.solveBookId, r.title ?? '']));
      // ── 步驟 2：同時搜尋 session 標題和題目文字 ──
      const sessionLikeConditions = input.keywords.map(kw => like(smartSolveSessions.title, `%${kw}%`));
      const matchedSessions = await db2
        .select({ id: smartSolveSessions.id, title: smartSolveSessions.title, solveBookId: smartSolveSessions.solveBookId })
        .from(smartSolveSessions)
        .where(and(
          inArray(smartSolveSessions.solveBookId, solveBookIds),
          or(...sessionLikeConditions),
        ))
        .limit(30);
      // ── 步驟 2b：直接對題目文字進行關鍵字比對 ──
      const questionSelectFields = {
        id: smartSolveQuestions.id,
        sessionId: smartSolveQuestions.sessionId,
        questionText: smartSolveQuestions.questionText,
        optionA: smartSolveQuestions.optionA,
        optionB: smartSolveQuestions.optionB,
        optionC: smartSolveQuestions.optionC,
        optionD: smartSolveQuestions.optionD,
        correctAnswer: smartSolveQuestions.correctAnswer,
        explanation: smartSolveQuestions.explanation,
        pdfPage: smartSolveQuestions.pdfPage,
        sourceTag: smartSolveQuestions.sourceTag,
        sourceYear: smartSolveQuestions.sourceYear,
        sourceSchool: smartSolveQuestions.sourceSchool,
        questionType: smartSolveQuestions.questionType,
        sortOrder: smartSolveQuestions.sortOrder,
      };
      const questionLikeConditions = input.keywords.map(kw => like(smartSolveQuestions.questionText, `%${kw}%`));
      const directMatchedQuestions = await db2
        .select({ ...questionSelectFields, solveBookId: smartSolveSessions.solveBookId, sessionTitle: smartSolveSessions.title })
        .from(smartSolveQuestions)
        .innerJoin(smartSolveSessions, eq(smartSolveSessions.id, smartSolveQuestions.sessionId))
        .where(and(
          inArray(smartSolveSessions.solveBookId, solveBookIds),
          eq(smartSolveQuestions.questionType, 'multiple_choice'),
          or(...questionLikeConditions),
        ))
        .orderBy(asc(smartSolveQuestions.sortOrder))
        .limit(200);
      // 如果直接在題目文字找到匹配，優先回傳
      if (directMatchedQuestions.length > 0) {
        const totalCount = directMatchedQuestions.length;
        if (input.countOnly) {
          const firstQ = directMatchedQuestions[0];
          return { questions: [], totalCount, sessionTitle: firstQ.sessionTitle, solveBookId: firstQ.solveBookId, sessionId: firstQ.sessionId, solveBookTitle: solveBookTitleMap.get(firstQ.solveBookId) ?? null };
        }
        const shuffled = [...directMatchedQuestions].sort(() => Math.random() - 0.5);
        const questions = shuffled.slice(0, Math.min(input.limit, totalCount)).map(q => ({
          id: q.id, sessionId: q.sessionId, questionText: q.questionText,
          optionA: q.optionA, optionB: q.optionB, optionC: q.optionC, optionD: q.optionD,
          correctAnswer: q.correctAnswer, explanation: q.explanation, pdfPage: q.pdfPage,
          sourceTag: q.sourceTag, sourceYear: q.sourceYear, sourceSchool: q.sourceSchool,
          questionType: q.questionType, sortOrder: q.sortOrder,
        }));
        const firstQ = directMatchedQuestions[0];
        return { questions, totalCount, sessionTitle: firstQ.sessionTitle, solveBookId: firstQ.solveBookId, sessionId: firstQ.sessionId, solveBookTitle: solveBookTitleMap.get(firstQ.solveBookId) ?? null };
      }
      if (matchedSessions.length === 0) {
        return { questions: [], totalCount: 0, sessionTitle: null, solveBookId: null, sessionId: null, solveBookTitle: null };
      }
      const sessionIds = matchedSessions.map(s => s.id);
      // ── 步驟 3：查詢題目 ──
      const allQuestions = await db2
        .select(questionSelectFields)
        .from(smartSolveQuestions)
        .where(and(
          inArray(smartSolveQuestions.sessionId, sessionIds),
          eq(smartSolveQuestions.questionType, 'multiple_choice'),
        ))
        .orderBy(asc(smartSolveQuestions.sortOrder))
        .limit(500);
      const totalCount = allQuestions.length;
      if (input.countOnly || totalCount === 0) {
        const s = matchedSessions[0];
        return { questions: [], totalCount, sessionTitle: s.title, solveBookId: s.solveBookId, sessionId: s.id, solveBookTitle: solveBookTitleMap.get(s.solveBookId) ?? null };
      }
      // ── 步驟 4：隨機抽取 limit 題 ──
      const shuffled = [...allQuestions].sort(() => Math.random() - 0.5);
      const questions = shuffled.slice(0, Math.min(input.limit, totalCount));
      const s = matchedSessions[0];
      return {
        questions,
        totalCount,
        sessionTitle: s.title,
        solveBookId: s.solveBookId,
        sessionId: s.id,
        solveBookTitle: solveBookTitleMap.get(s.solveBookId) ?? null,
      };
    }),

  /** 分析考題對應的書本章節（用 LLM 判斷這題考的是哪個章節重點） */
  analyzeQuestionChapter: protectedProcedure
    .input(z.object({
      questionId: z.number(),
      bookId: z.number(),
      sessionId: z.number().optional(), // 場次 ID，用於取得場次標題作為比對依據
    }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 取得考題內容
      const [question] = await db2
        .select({
          id: smartSolveQuestions.id,
          questionText: smartSolveQuestions.questionText,
          optionA: smartSolveQuestions.optionA,
          optionB: smartSolveQuestions.optionB,
          optionC: smartSolveQuestions.optionC,
          optionD: smartSolveQuestions.optionD,
          explanation: smartSolveQuestions.explanation,
          pdfPage: smartSolveQuestions.pdfPage,
        })
        .from(smartSolveQuestions)
        .where(eq(smartSolveQuestions.id, input.questionId))
        .limit(1);

      if (!question) throw new TRPCError({ code: "NOT_FOUND", message: "找不到考題" });

      // 取得書本所有章節
      const chapters = await db2
        .select({
          id: smartBookChapters.id,
          title: smartBookChapters.title,
          startPage: smartBookChapters.startPage,
          endPage: smartBookChapters.endPage,
          summary: smartBookChapters.summary,
          parentChapterId: smartBookChapters.parentChapterId,
        })
        .from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1)))
        .orderBy(asc(smartBookChapters.sortOrder));

      if (chapters.length === 0) return { chapterId: null, chapterTitle: null, startPage: null };

      // 如果有 sessionId，嘗試用場次標題直接比對章節名稱
      if (input.sessionId) {
        const [session] = await db2
          .select({ title: smartSolveSessions.title })
          .from(smartSolveSessions)
          .where(eq(smartSolveSessions.id, input.sessionId))
          .limit(1);

        if (session?.title) {
          // 用場次標題比對章節名稱（如「第六章 存貨」對應「第六章」）
          const titleNormalized = session.title.replace(/\s+/g, '');
          const matched = chapters.find(ch => {
            const chNorm = ch.title.replace(/\s+/g, '');
            return titleNormalized.includes(chNorm) || chNorm.includes(titleNormalized) ||
              // 比對章節編號，如「第六章」
              (chNorm.match(/第[\u4e00-\u9fff\d]+章/) && titleNormalized.includes(chNorm.match(/第[\u4e00-\u9fff\d]+章/)![0]));
          });
          if (matched) {
            return {
              chapterId: matched.id,
              chapterTitle: matched.title,
              startPage: matched.startPage,
              reason: `場次標題「${session.title}」與此章節名稱對應`,
              matchMethod: 'session' as const,
            };
          }
        }
      }

      // 用 LLM 分析（場次標題比對失敗時）
      const sessionTitle = input.sessionId ? await db2
        .select({ title: smartSolveSessions.title })
        .from(smartSolveSessions)
        .where(eq(smartSolveSessions.id, input.sessionId))
        .limit(1)
        .then(rows => rows[0]?.title ?? '') : '';

      const chapterList = chapters.map((ch, i) => `${i + 1}. [id:${ch.id}] ${ch.title}（第${ch.startPage}-${ch.endPage}頁）${ch.summary ? '：' + ch.summary.slice(0, 80) : ''}`).join('\n');
      const questionContent = [
        sessionTitle ? `場次標題：${sessionTitle}` : '',
        `題目：${question.questionText}`,
        question.optionA ? `A. ${question.optionA}` : '',
        question.optionB ? `B. ${question.optionB}` : '',
        question.optionC ? `C. ${question.optionC}` : '',
        question.optionD ? `D. ${question.optionD}` : '',
        question.explanation ? `解析：${question.explanation.slice(0, 200)}` : '',
      ].filter(Boolean).join('\n');

      const resp = await invokeLLM({
        messages: [
          { role: 'system', content: '你是一位專業的教學助理，請根據考題內容和場次標題，判斷這道題目最可能對應書本中的哪個章節。請直接回傳 JSON，不要有其他文字。' },
          { role: 'user', content: `以下是書本章節列表：\n${chapterList}\n\n以下是考題資訊：\n${questionContent}\n\n請從章節列表中選出最符合的一個章節，回傳格式：{"chapterId": <數字id>, "reason": "<簡短理由，20字以內>"}` },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'chapter_match', strict: true, schema: { type: 'object', properties: { chapterId: { type: 'integer' }, reason: { type: 'string' } }, required: ['chapterId', 'reason'], additionalProperties: false } } },
      });

      try {
        const parsed = JSON.parse(resp.choices[0].message.content as string) as { chapterId: number; reason: string };
        const matched = chapters.find(ch => ch.id === parsed.chapterId);
        if (!matched) return { chapterId: null, chapterTitle: null, startPage: null };
        return { chapterId: matched.id, chapterTitle: matched.title, startPage: matched.startPage, reason: parsed.reason, matchMethod: 'llm' as const };
      } catch {
        return { chapterId: null, chapterTitle: null, startPage: null };
      }
    }),


  /** 重考前清除作答紀錄（清除指定場次的所有作答，讓題目回到未作答狀態） */
  resetTimedAnswers: protectedProcedure
    .input(z.object({
      sessionIds: z.array(z.number()).min(1),
    }))
    .mutation(async ({ input, ctx }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      // 取得這些場次的所有題目 ID
      const questions = await db2
        .select({ id: smartSolveQuestions.id })
        .from(smartSolveQuestions)
        .where(inArray(smartSolveQuestions.sessionId, input.sessionIds));
      if (!questions.length) return { deleted: 0 };
      const questionIds = questions.map(q => q.id);
      // 刪除該使用者在這些題目上的作答紀錄
      const { rowsAffected } = await db2
        .delete(smartSolveRecords)
        .where(and(
          eq(smartSolveRecords.userId, ctx.user.id),
          inArray(smartSolveRecords.questionId, questionIds),
        ));
      return { deleted: rowsAffected ?? 0 };
    }),

  /** 當找不到考題時，AI 根據章節標題和頁面內容生成可能考點 */
  generateExamPoints: protectedProcedure
    .input(z.object({
      chapterTitle: z.string(),
      pageContent: z.string().optional(),
      bookTitle: z.string().optional(),
    }))
    .mutation(async ({ input }) => {
      const resp = await invokeLLM({
        messages: [
          {
            role: 'system',
            content: `你是一位考試複習專家。請根據提供的章節標題和內容，列出此章節最可能出現在考試中的考點。
請直接回傳 JSON，不要其他文字。`,
          },
          {
            role: 'user',
            content: `書名：${input.bookTitle ?? '未知'}
章節標題：${input.chapterTitle}
${input.pageContent ? `
頁面內容節錄：
${input.pageContent.slice(0, 1500)}` : ''}

請列出 5-8 個此章節最常見的考點，每個考點包含：
- 考點名稱（簡潔，10字以內）
- 考點說明（一句話，說明常見出題方式）

回傳 JSON 格式：{"examPoints": [{"title": "考點名稱", "description": "考點說明"}, ...]}`,
          },
        ],
        response_format: {
          type: 'json_schema' as const,
          json_schema: {
            name: 'exam_points',
            strict: true,
            schema: {
              type: 'object',
              properties: {
                examPoints: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                    },
                    required: ['title', 'description'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['examPoints'],
              additionalProperties: false,
            },
          },
        },
      });
      try {
        const parsed = JSON.parse(resp.choices[0].message.content as string) as { examPoints: Array<{ title: string; description: string }> };
        return { examPoints: parsed.examPoints ?? [] };
      } catch {
        return { examPoints: [] };
      }
    }),

});

// ============================================================
// 解析 Markdown 題目輔助函數
// ============================================================

interface ParsedQuestion {
  questionText: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  correctAnswer?: string;  // A/B/C/D
  explanation?: string;
  pdfPage?: number;
}

/**
 * 從多頁 Markdown 內容解析題目
 * 格式：
 * 1. 題目文字 (A)
 * (A) 選項一
 * (B) 選項二
 * (C) 選項三
 * (D) 選項四。
 * * 解析說明
 */
function parseQuestionsFromPages(
  pageMarkdownMap: Map<number, string>,
  startPage: number,
  endPage: number
): ParsedQuestion[] {
  // 合併所有頁的 markdown
  let combinedText = '';
  let currentPdfPage = startPage;
  for (let p = startPage; p <= endPage; p++) {
    const md = pageMarkdownMap.get(p);
    if (md) {
      combinedText += `\n<!-- PAGE:${p} -->\n` + md;
    }
  }

  return parseQuestionsFromMarkdown(combinedText, startPage);
}

/**
 * 解析 Markdown 內容中的題目
 */
function parseQuestionsFromMarkdown(text: string, defaultPage: number): ParsedQuestion[] {
  const questions: ParsedQuestion[] = [];

  // 先建立頁碼對映（<!-- PAGE:N --> 標記）
  const pageMarkers: Array<{ pos: number; page: number }> = [];
  const pageMarkerRegex = /<!-- PAGE:(\d+) -->/g;
  let pm: RegExpExecArray | null;
  while ((pm = pageMarkerRegex.exec(text)) !== null) {
    pageMarkers.push({ pos: pm.index, page: parseInt(pm[1]) });
  }

  function getPageAtPos(pos: number): number {
    let page = defaultPage;
    for (const marker of pageMarkers) {
      if (marker.pos <= pos) page = marker.page;
      else break;
    }
    return page;
  }

  // 匹配題目開頭：數字. 或 數字。
  // 格式：^\d+[.。]\s+題目內容
  const questionStartRegex = /^(\d+)[.。]　?\s+(.+)/;
  // 選項格式：(A) 或 A. 或 （A）
  const optionRegex = /^[(（]([ABCDE])[)）]　?\s*(.+)/;
  // 答案格式：在題目結尾有 (A) 或 （A）
  const answerInTitleRegex = /[(（]([ABCDE])[)）]\s*$/;
  // 解析格式：* 或 • 開頭
  const explanationRegex = /^[*•●]\s*(.+)/;

  const lines = text.split('\n');
  let currentQuestion: ParsedQuestion | null = null;
  let currentSection: 'question' | 'options' | 'explanation' = 'question';
  let questionStartPos = 0;
  let charPos = 0;

  const flushQuestion = () => {
    if (currentQuestion && currentQuestion.questionText.trim()) {
      // 清理題目文字（移除末尾答案標記）
      currentQuestion.questionText = currentQuestion.questionText
        .replace(/\s*[(（][ABCDE][)）]\s*$/, '')
        .trim();
      if (currentQuestion.questionText) {
        questions.push(currentQuestion);
      }
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    charPos += line.length + 1;

    // 跳過空行和頁碼標記
    if (!trimmed || trimmed.startsWith('<!-- PAGE:') || trimmed.startsWith('# Page')) {
      continue;
    }

    // 匹配題目開頭
    const qMatch = questionStartRegex.exec(trimmed);
    if (qMatch) {
      flushQuestion();
      const qNum = parseInt(qMatch[1]);
      const qText = qMatch[2];
      const pdfPage = getPageAtPos(charPos - line.length - 1);

      // 從題目文字中提取答案
      const ansMatch = answerInTitleRegex.exec(qText);
      const correctAnswer = ansMatch ? ansMatch[1] : undefined;

      currentQuestion = {
        questionText: qText.replace(/\s*[(（][ABCDE][)）]\s*$/, '').trim(),
        correctAnswer,
        pdfPage,
      };
      currentSection = 'options';
      questionStartPos = charPos;
      continue;
    }

    if (!currentQuestion) continue;

    // 匹配選項
    const optMatch = optionRegex.exec(trimmed);
    if (optMatch) {
      const letter = optMatch[1].toUpperCase();
      const optText = optMatch[2].trim();
      if (letter === 'A') currentQuestion.optionA = optText;
      else if (letter === 'B') currentQuestion.optionB = optText;
      else if (letter === 'C') currentQuestion.optionC = optText;
      else if (letter === 'D') currentQuestion.optionD = optText;
      currentSection = 'options';
      continue;
    }

    // 匹配解析
    const expMatch = explanationRegex.exec(trimmed);
    if (expMatch) {
      const expText = expMatch[1].trim();
      if (currentQuestion.explanation) {
        currentQuestion.explanation += '\n' + expText;
      } else {
        currentQuestion.explanation = expText;
      }
      currentSection = 'explanation';
      continue;
    }

    // 繼續上一行的內容
    if (currentSection === 'explanation' && currentQuestion.explanation) {
      currentQuestion.explanation += '\n' + trimmed;
    } else if (currentSection === 'question') {
      currentQuestion.questionText += '\n' + trimmed;
    }
  }

  flushQuestion();
  return questions;
}
