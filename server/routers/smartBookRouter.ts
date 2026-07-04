import { z } from "zod";
import { PDFDocument } from "pdf-lib";
import { router, publicProcedure, protectedProcedure, adminProcedure } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { getDb, deductUserCredits, addUserCredits } from "../db";
import {
  smartBooks,
  smartBookChapters,
  smartBookSettings,
  smartBookVerifications,
  smartBookConversations,
  smartBookProgress,
  smartBookChapterQA,
  smartBookUnitQA,
  smartBookCredits,
  smartBookCreditTransactions,
  smartBookChapterDailyVerifications,
  lessonProgress,
  lessonPoints,
  users,
  userUsageStats,
  smartBookReviewQuestions,
  smartBookWrongAnswers,
  smartBookQuestionShown,
  smartBookQAViewed,
  smartBookQuizSessions,
  type SmartBook,
  type SmartBookChapter,
  smartBookCategories,
  smartBookCategoryExamSources,
  aiQuestionSources,
  aiGeneratedExams,
  realExamQuestions,
  examSubjects,
  examCategories,
  examQuestions,
  bookSuggestionCache,
  pageAiResponseCache,
  pageTextCache,
  previewJobs,
  smartBookEssayQuestions,
  tutorSubjects,
  tutorSubjectBooks,
  userChapterUnlocks,
  userPoints,
} from "../../drizzle/schema";
import { eq, and, desc, asc, sql, inArray, count, isNull, isNotNull, or } from "drizzle-orm";
import { storagePut, storageGet } from "../storage";
import { invokeLLM } from "../_core/llm-providers";
import { getClientIp, resolveOllamaRegionByIp } from "../ipRegionResolver";
import { renderPdfPageRange } from "../pdfToImage";
import { exec } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { createHash } from "crypto";
import { createRequire } from "module";
import * as OpenCC from "opencc-js";

const execAsync = promisify(exec);

const localChapterImportSchema: z.ZodType<any> = z.lazy(() => z.object({
  chapterNumber: z.number().optional(),
  sectionNumber: z.number().optional(),
  title: z.string().min(1),
  startPage: z.number().min(0),
  endPage: z.number().min(0).optional(),
  summary: z.string().optional().nullable(),
  sortOrder: z.number().optional(),
  tocCode: z.string().optional().nullable(),
  isEnabled: z.boolean().optional(),
  sections: z.array(localChapterImportSchema).optional(),
}));

// 簡體→繁體轉換器（s2twp：簡體→台灣繁體，含詞彙對應）
const _s2twConverter = OpenCC.Converter({ from: 'cn', to: 'tw' });
/** 將文字中的簡體字轉為繁體中文（台灣用字） */
function toTraditional(text: string): string {
  if (!text) return text;
  try { return _s2twConverter(text); } catch { return text; }
}

/**
 * 將檔名轉換為 S3/CloudFront 安全的 ASCII 格式
 * 移除中文等非 ASCII 字元，避免 CloudFront URL 包含中文字符回傳 403
 */
function sanitizeFilenameForS3(name: string): string {
  const ext = name.includes('.') ? '.' + name.split('.').pop()! : '';
  const base = name.slice(0, name.length - ext.length);
  const safe = base.replace(/[^\x20-\x7E]/g, '').replace(/[^a-zA-Z0-9._\-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'file';
  return safe + ext;
}

/**
 * 對 PDF URL 中的中文檔名做 URL 編碼
 * 保留協定（https://）和域名不動，只對 pathname 的每個片段做編碼
 */
function encodePdfUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    // 對 pathname 的每個片段做編碼（先 decode 再 encode，避免重複編碼）
    u.pathname = u.pathname.split('/').map(seg => {
      try { return encodeURIComponent(decodeURIComponent(seg)); } catch { return encodeURIComponent(seg); }
    }).join('/');
    return u.toString();
  } catch {
    // fallback: 直接回傳原始 URL
    return rawUrl;
  }
}

function cleanSmartBookCategoryText(value: unknown): string {
  let s = String(value ?? "");

  // 移除常見 mojibake / emoji / markdown heading
  s = s
    .replace(/ðŸ“š/g, "")
    .replace(/ðŸ[\s\S]{0,6}?š/g, "")
    .replace(/ðŸ/g, "")
    .replace(/📚/g, "")
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  // 若字串含中文，直接取第一個中文字開始到結尾
  // 例如「ðŸ“š ## 中級會計學」=>「中級會計學」
  const cjk = s.match(/[\u4e00-\u9fff].*$/u);
  if (cjk?.[0]) {
    return cjk[0]
      .replace(/^\s*#{1,6}\s*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  return s;
}

function normalizeSmartBookCategoryForClient(category: any) {
  const combined = `${category?.icon ?? ""} ${category?.name ?? ""}`;
  const cleanName =
    cleanSmartBookCategoryText(combined) ||
    cleanSmartBookCategoryText(category?.name) ||
    "未分類";

  return {
    ...category,
    name: cleanName,
    icon: "",
  };
}

function isMissingSmartBookSettingsTable(error: unknown) {
  const candidate = error as any;
  return (
    candidate?.code === "ER_NO_SUCH_TABLE" ||
    candidate?.cause?.code === "ER_NO_SUCH_TABLE" ||
    (typeof candidate?.message === "string" && candidate.message.includes("smart_book_settings")) ||
    (typeof candidate?.cause?.sqlMessage === "string" && candidate.cause.sqlMessage.includes("smart_book_settings"))
  );
}

// ===== Tavily 網路搜尋 helper =====
async function searchWeb(query: string): Promise<{ answer: string; sources: Array<{ title: string; url: string; content: string }> } | null> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (!tavilyKey) return null;
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "authorization": `Bearer ${tavilyKey}`,
      },
      body: JSON.stringify({
        query,
        max_results: 4,
        include_answer: true,
        search_depth: "basic",
      }),
    });
    if (!response.ok) return null;
    const data = await response.json() as any;
    return {
      answer: data.answer || "",
      sources: (data.results || []).slice(0, 3).map((r: any) => ({
        title: r.title || "",
        url: r.url || "",
        content: (r.content || "").substring(0, 300),
      })),
    };
  } catch {
    return null;
  }
}

// ===== 判斷是否需要上網搜尋 =====
function needsWebSearch(message: string): boolean {
  // 包含時事、最新、近期、新聞等關鍵字，且不是書本內容問題
  const webSearchKeywords = [
    '最新', '近期', '最近', '今年', '去年', '2024', '2025', '2026',
    '新聞', '時事', '判例', '判決', '修法', '修正', '公告', '發布',
    '現在', '目前', '當前', '實際', '實務上', '實務',
    '查一下', '幫我查', '上網查', '搜尋', '查詢',
    // 主動搜尋請求
    '幫我找', '查奇摩', '查google', '查Yahoo', '查一查', '找一下',
    '熱門', '流行', '排行', '趨勢', '近況', '動態',
    'latest', 'recent', 'news', 'search', 'find',
  ];
  // 主動搜尋動詞：「查」+任何內容，或「找」+任何內容
  if (/^查[^書本章節]|幫[我你]查|^找[一下]/.test(message)) return true;
  return webSearchKeywords.some(kw => message.includes(kw));
}

// pdf-parse (純 Node.js，不依賴系統工具)
let _pdfParse: any = null;
async function getPdfParse() {
  if (_pdfParse) return _pdfParse;
  try {
    const require = createRequire(import.meta.url);
    _pdfParse = require('pdf-parse');
    return _pdfParse;
  } catch {
    return null;
  }
}

// ===== 一鍵處理取消標記 =====
// key: bookId, value: jobId（若設定則代表要取消該 job）
const cancelledJobs = new Map<number, string>();

// ===== 工具函數 =====

/** 從 PDF 提取文字（含頁碼標記），優先用 pdftotext 一次提取全文（最快），fallback 到 pdf-parse */
async function extractPdfTextWithPages(pdfPath: string, totalPages: number, pageOffset: number = 0): Promise<{
  fullText: string;
  pageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }>;
  detectedTotalPages?: number;
}> {
  const pageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
  let fullText = "";

  // 第一優先：pdftotext 一次提取全文（最快，適合 Cloud Run）
  // pdftotext -layout 保留版面，\f 分頁符號分頁
  try {
    // 先用 pdfinfo 取得總頁數（< 1s）
    let detectedPages = 0;
    try {
      const { stdout: infoOut } = await execAsync(`/usr/bin/pdfinfo "${pdfPath}"`, { timeout: 10000 });
      const match = infoOut.match(/Pages:\s*(\d+)/);
      if (match) detectedPages = parseInt(match[1], 10);
    } catch {}

    // pdftotext 一次提取全文，用 \f（form feed）分頁
    const { stdout: allText } = await execAsync(
      `/usr/bin/pdftotext -layout -enc UTF-8 "${pdfPath}" -`,
      { maxBuffer: 100 * 1024 * 1024, timeout: 120000 }
    );
    if (allText && allText.trim().length > 0) {
      // 按 \f 分頁
      const pages = allText.split('\f');
      // 最後一個可能是空字串，過濾掉
      const validPages = pages.filter((_, i) => i < pages.length - 1 || pages[i].trim().length > 0);
      const actualPages = detectedPages > 0 ? detectedPages : validPages.length;
      for (let p = 0; p < validPages.length; p++) {
        const bookPage = p + 1;
        const pageText = toTraditional(validPages[p].trim());
        const startChar = fullText.length;
        fullText += pageText + '\n';
        const endChar = fullText.length;
        pageIndex.push({ page: bookPage, startChar, endChar, text: pageText.slice(0, 200) });
      }
      if (fullText.trim().length > 0) {
        console.log(`[extractPdfTextWithPages] pdftotext 成功，${validPages.length} 頁，${fullText.length} 字`);
        return { fullText, pageIndex, detectedTotalPages: actualPages || validPages.length };
      }
    }
  } catch (e) {
    console.warn('[extractPdfTextWithPages] pdftotext failed, trying pdf-parse:', e);
  }

  // Fallback：pdf-parse（純 Node.js，但逐頁較慢）
  try {
    const pdfParse = await getPdfParse();
    if (pdfParse) {
      const buf = fs.readFileSync(pdfPath);
      const data = await pdfParse(buf);
      const totalText = data.text || '';
      const numPages = data.numpages || 1;
      const charsPerPage = Math.ceil(totalText.length / numPages);
      fullText = '';
      pageIndex.length = 0;
      for (let p = 0; p < numPages; p++) {
        const bookPage = p + 1;
        const pageText = toTraditional(totalText.slice(p * charsPerPage, (p + 1) * charsPerPage).trim());
        const startChar = fullText.length;
        fullText += pageText + '\n';
        const endChar = fullText.length;
        pageIndex.push({ page: bookPage, startChar, endChar, text: pageText.slice(0, 200) });
      }
      if (fullText.trim().length > 0) {
        console.log(`[extractPdfTextWithPages] pdf-parse fallback 成功，${numPages} 頁，${fullText.length} 字`);
        return { fullText, pageIndex, detectedTotalPages: numPages };
      }
    }
  } catch (e) {
    console.warn('[extractPdfTextWithPages] pdf-parse failed:', e);
  }

  return { fullText, pageIndex };
}

/** 取得 PDF 頁數（優先用 pdf-parse，再 PyMuPDF，再 pdfinfo） */
async function getPdfPageCount(pdfPath: string): Promise<number> {
  // 第一優先：pdf-parse（純 Node.js，任何環境都能用）
  try {
    const pdfParse = await getPdfParse();
    if (pdfParse) {
      const buf = fs.readFileSync(pdfPath);
      const data = await pdfParse(buf, { max: 0 }); // max:0 = 只取 metadata，不解析文字
      if (data.numpages > 0) return data.numpages;
    }
  } catch (e) {
    console.warn('[getPdfPageCount] pdf-parse failed, trying PyMuPDF:', e);
  }
  // 第二優先：pdfinfo（純 CLI，不需要 Python）
  try {
    const { stdout } = await execAsync(`/usr/bin/pdfinfo "${pdfPath}"`, { timeout: 15000 });
    const m = stdout.match(/Pages:\s*(\d+)/);
    if (m) return parseInt(m[1]);
  } catch (e) {
    console.warn('[getPdfPageCount] pdfinfo failed:', e);
  }
  return 0;
}

/**
 * 自動偵測 PDF 印刷頁碼，推算 pageOffset（封面頁數）
 * 原理：掃描前 20 頁底部，找到印刷頁碼為 "1" 的那一頁，pageOffset = PDF頁碼 - 1
 * 如果找不到，回傳 0（假設第1頁就是書本第1頁）
 */
async function autoDetectPageOffset(pdfPath: string): Promise<number> {
  try {
    const script = `
import fitz, re, sys, json
doc = fitz.open(sys.argv[1])
results = []
for i in range(min(20, doc.page_count)):
    page = doc[i]
    rect = page.rect
    # 取頁面底部 20% 的文字
    bottom_rect = fitz.Rect(rect.x0, rect.y1 * 0.80, rect.x1, rect.y1)
    bottom_text = page.get_text('text', clip=bottom_rect).strip()
    # 尋找純數字頁碼（在底部文字中出現的 1-4 位數字）
    nums = re.findall(r'(?:^|\n)\s*(\d{1,4})\s*(?:\n|$)', bottom_text)
    results.append({'pdf_page': i+1, 'numbers': nums, 'bottom': bottom_text[:50]})
print(json.dumps(results))
`;
    const tmpScript = path.join(os.tmpdir(), `detect_offset_${Date.now()}.py`);
    fs.writeFileSync(tmpScript, script);
    const { stdout } = await execAsync(`python3 "${tmpScript}" "${pdfPath}"`, { maxBuffer: 2 * 1024 * 1024 });
    fs.unlinkSync(tmpScript);
    const results: Array<{ pdf_page: number; numbers: string[]; bottom: string }> = JSON.parse(stdout.trim());

    // 找到印刷頁碼為 "1" 的第一個 PDF 頁
    for (const r of results) {
      if (r.numbers.includes("1")) {
        const offset = r.pdf_page - 1; // pageOffset = PDF頁 - 1
        return offset;
      }
    }
    return 0; // 找不到就預設 0
  } catch {
    return 0;
  }
}

/** 從 PDF 提取書籤目錄（TOC），使用 PyMuPDF */
async function extractPdfToc(pdfPath: string): Promise<Array<{ level: number; title: string; page: number }> & { totalPages?: number }> {
  try {
    // 純 Node.js 方案：用 pdfjs-dist 讀取 PDF 書籤（不需要 Python）
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const pdfBuffer = fs.readFileSync(pdfPath);
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(pdfBuffer) });
    const pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages; // 用 pdfjs 取得總頁數（比 pdfinfo 更可靠）
    const outline = await pdfDoc.getOutline();
    if (!outline || outline.length === 0) {
      console.warn('[extractPdfToc] PDF 無書籤');
      const emptyResult: Array<{ level: number; title: string; page: number }> & { totalPages?: number } = [];
      emptyResult.totalPages = numPages;
      return emptyResult;
    }
    // 遞迴展開書籤樹
    const result: Array<{ level: number; title: string; page: number }> = [];
    async function flattenOutline(items: any[], level: number) {
      for (const item of items) {
        let pageNum = 1;
        try {
          if (item.dest) {
            const dest = typeof item.dest === 'string'
              ? await pdfDoc.getDestination(item.dest)
              : item.dest;
            if (dest && dest[0]) {
              const pageIndex = await pdfDoc.getPageIndex(dest[0]);
              pageNum = pageIndex + 1;
            }
          }
        } catch {}
        result.push({ level, title: item.title || '', page: pageNum });
        if (item.items && item.items.length > 0) {
          await flattenOutline(item.items, level + 1);
        }
      }
    }
    await flattenOutline(outline, 1);
    console.log(`[extractPdfToc] pdfjs-dist 成功提取 ${result.length} 個書籤，總頁數: ${numPages}`);
    const resultWithPages: Array<{ level: number; title: string; page: number }> & { totalPages?: number } = result;
    resultWithPages.totalPages = numPages;
    return resultWithPages;
  } catch (e) {
    console.error('[extractPdfToc] pdfjs-dist 失敗:', e);
    return [];
  }
}

/**
 * 從 PDF 前幾頁的目錄文字解析出章→節兩層結構
 * 用 pdftotext 提取前 20 頁文字，再用 LLM 分析目錄結構（純 Node.js，不需要 Python）
 */
async function parseTocSections(
  pdfPath: string,
  structureLevel: 2 | 3 | 4 | 5 = 2
): Promise<Array<{ chapterTitle: string; chapterBookPage: number; chapterTocCode?: string; partTitle?: string; sections: Array<{ title: string; bookPage: number; tocCode?: string }> }>> {
  try {
    // 用 pdftotext 提取前 20 頁文字
    let tocText = '';
    try {
      const { stdout } = await execAsync(
        `/usr/bin/pdftotext -f 1 -l 20 -layout -enc UTF-8 "${pdfPath}" -`,
        { timeout: 30000, maxBuffer: 5 * 1024 * 1024 }
      );
      tocText = stdout.trim();
    } catch (e) {
      console.warn('[parseTocSections] pdftotext 失敗:', e);
      return [];
    }
    if (!tocText) return [];

    // 用 LLM 分析目錄結構
    const structureDesc = structureLevel === 5
      ? '解題書三層：部分（第N部分）→主題（主題N）→題型（題型N.M）'
      : structureLevel === 4
      ? '四層：篇→章→節→小節'
      : structureLevel === 3
      ? '三層：篇→章→節'
      : '兩層：章→節';

    const prompt = `以下是一本教科書 PDF 的前 20 頁文字，其中包含目錄頁。
請從中找出目錄結構（${structureDesc}）並輸出 JSON。

要求：
1. 只輸出 JSON，不要其他文字
2. 格式：[{"chapterTitle": "第一章 章名", "chapterTocCode": "10-1", "partTitle": "篇名(如有)", "sections": [{"title": "第一節 節名", "tocCode": "10-2"}]}]
3. chapterTocCode 和 tocCode 是目錄中顯示的完整頁碼標籤（如「10-1」、「10-2」、「1-11」等），請完整保留，不要只取數字部分（「10-2」不能只寫「2」，「1-11」不能只寫「11」）
4. 如果找不到目錄，回傳 []
5. partTitle 只在有篇級結構時才加入
6. 【重要】sections 中每個節的 title 只填節號和節名（如「第一節 負債定義與分類」），絕對不要加上章號前綴（不要寫「第一章 第一節 負債定義與分類」）
7. chapterBookPage 和 bookPage 欄位可以省略，tocCode 才是重要的頁碼資訊

PDF 文字：
${tocText.slice(0, 8000)}`;

    const llmResponse = await invokeLLM({
      messages: [
        { role: 'system', content: '你是一個 PDF 目錄解析專家。請從提供的文字中準確提取目錄結構並輸出 JSON。' },
        { role: 'user', content: prompt }
      ],
      response_format: { type: 'json_object' }
    });

    const content = llmResponse?.choices?.[0]?.message?.content || '';
    let parsed: any;
    try {
      parsed = JSON.parse(content);
    } catch {
      // 嘗試找 JSON 陣列
      const match = content.match(/\[.*\]/s);
      if (match) parsed = JSON.parse(match[0]);
      else return [];
    }
    const result = Array.isArray(parsed) ? parsed : (parsed.chapters || parsed.toc || []);
    // 後端防線：移除節 title 中 AI 自行加上的章號前綴（如「第一章 第一節 負債定義」→「第一節 負債定義」）
    for (const ch of result) {
      if (Array.isArray(ch.sections)) {
        for (const sec of ch.sections) {
          if (sec.title) {
            // 移除「第X章/部/篇/編 」前綴（中文數字或阿拉伯數字），只保留「第X節」格式
            sec.title = sec.title.replace(/^第[零〇一二三四五六七八九十百\d]+[章部篇編]\s*/, '').trim();
          }
        }
      }
    }
    console.log(`[parseTocSections] LLM 解析到 ${result.length} 章`);
    return result;
  } catch (e) {
    console.error('[parseTocSections] 失敗:', e);
    return [];
  }
}

/**
 * 從 PDF 目錄頁解析「節名稱 → 章節碼（如 10-5）」對應表
 * 回傳 Map<節名稱標準化後, 章節碼>
 * 例： normalize("第二節 公允價値...") => "10-5"
 */
async function parseTocCodeMap(
  pdfPath: string,
  maxTocPages: number = 30
): Promise<Map<string, string>> {
  const codeMap = new Map<string, string>();
  try {
    // 提取目錄頁文字
    const { stdout } = await execAsync(
      `/usr/bin/pdftotext -f 1 -l ${maxTocPages} -layout -enc UTF-8 "${pdfPath}" -`,
      { timeout: 30000, maxBuffer: 5 * 1024 * 1024 }
    );
    const tocText = stdout.trim();
    if (!tocText) return codeMap;

    // 用正則表達式解析目錄行：找到「章節名稱 ... X-Y」格式
    // 支援格式：「第一節 負債定義與分類 ....... 10-2」
    // 也支援简單格式：「第一節 負債定義與分類 10-2」
    const lines = tocText.split('\n');
    for (const line of lines) {
      // 匹配章節碼格式：X-Y（如 10-2, 1-15, A-3）
      const codeMatch = line.match(/([A-Z]?\d+[-–]\d+)\s*$/);
      if (!codeMatch) continue;
      const tocCode = codeMatch[1].replace('–', '-'); // 統一連字號
      // 取出章節碼前面的名稱部分（去除點點點和多餘空白）
      const titlePart = line.slice(0, codeMatch.index).replace(/[.\u00b7\u2026\u22ef\s]+$/g, '').trim();
      if (!titlePart) continue;
      // normalize：去除所有空白、全形字元、轉小寫
      const normKey = titlePart
        .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
        .replace(/[\u3000\s]/g, '')
        .toLowerCase();
      if (normKey.length >= 2) {
        codeMap.set(normKey, tocCode);
      }
    }
    console.log(`[parseTocCodeMap] 解析到 ${codeMap.size} 個章節碼對應`);
  } catch (e) {
    console.warn('[parseTocCodeMap] 失敗:', e);
  }
  return codeMap;
}

/**
 * 在 PDF 全文中搜尋章節碼（如 10-5）對應的 PDF 物理頁碼
 * 掃描每頁頁眉，找到包含該章節碼的第一頁
 * @param tocCode 章節碼，如 "10-5"
 * @param pageIndex 頁面索引
 * @param fullText 全文
 * @param searchFrom 從哪一頁開始搜尋（防止搜尋到目錄頁）
 * @param searchTo 搜尋到哪一頁結束
 */
function findPageByTocCode(
  tocCode: string,
  pageIndex: Array<{ page: number; startChar: number; endChar: number }>,
  fullText: string,
  searchFrom: number = 1,
  searchTo: number = 99999
): number | null {
  // 章節碼模式：如 10-5，在頁面文字中可能出現為「10-5」或「 10-5 」或「[10-5]」
  // 用寬鬆模式匹配：前後是非數字字元（避免匹配到 110-5 等內嵌數字）
  const escapedCode = tocCode.replace(/[-]/g, '[-–－]'); // 支援全形連字號和全形橫線
  const pattern = new RegExp(`(?<![\\d])${escapedCode}(?![\\d])`);
  for (const pi of pageIndex) {
    if (pi.page < searchFrom || pi.page > searchTo) continue;
    const pageText = fullText.slice(pi.startChar, pi.endChar);
    // 優先檢查頁面頂部前 5 行（頁眉區域，左上角或右上角）
    const topLines = pageText.split('\n').slice(0, 5).join('\n');
    if (pattern.test(topLines)) return pi.page;
    // 如果頁眉沒有，再搜尋整頁（防止漏抓）
    if (pattern.test(pageText)) return pi.page;
  }
  return null;
}

// === 舊版 Python 實作備份（已改為 LLM 方案）===
async function _parseTocSectionsPythonLegacy(
  pdfPath: string,
  structureLevel: 2 | 3 | 4 | 5 = 2
): Promise<Array<{ chapterTitle: string; chapterBookPage: number; partTitle?: string; sections: Array<{ title: string; bookPage: number }> }>> {
  try {
    const script = `
import fitz, re, sys, json
doc = fitz.open(sys.argv[1])
structure_level_early = int(sys.argv[2]) if len(sys.argv) > 2 else 2
# 掃描前 20 頁找目錄（只取含多個 N-M 格式頁碼的頁面）
toc_text = ''
for i in range(min(20, doc.page_count)):
    page = doc[i]
    text = page.get_text()
    # 目錄頁特徵：含有第X章或第X篇，且有 3 個以上 N-M 格式頁碼
    nm_count = len(re.findall(r'\\d+-\\d+', text))
    has_chapter = bool(re.search(r'第[零一二三四五六七八九十百\\d]+章', text))
    # 篇識別：支援「第X篇」和「總則篇」、「分則篇」等格式
    has_part = bool(re.search(r'(第[零一二三四五六七八九十百\\d]+篇|[一-鿿]{2,6}篇)', text)) if structure_level_early >= 3 else False
    # 解題書三層結構識別（structureLevel=5）：「第N部分」「主題N」「題型N.M」
    has_bu = bool(re.search(r'第[零一二三四五六七八九十百\\d]+部分', text)) if structure_level_early == 5 else False
    has_topic = bool(re.search(r'主題\\d+', text)) if structure_level_early == 5 else False
    if (has_chapter or has_part or has_bu or has_topic) and nm_count >= 3:
        toc_text += text + '\\n'
    elif (has_chapter or has_part or has_bu or has_topic) and nm_count >= 1:
        # 部分目錄頁可能頁碼格式不同（如純數字），也納入
        plain_page_count = len(re.findall(r'(?:^|\\s)(\\d{1,4})(?:\\s|$)', text))
        if plain_page_count >= 3:
            toc_text += text + '\\n'

# 把所有行整理，去掉空行
raw_lines = [l.strip() for l in toc_text.split('\\n') if l.strip()]

# 合併「標題在一行，頁碼在下一行」的情況
merged = []
for line in raw_lines:
    if re.match(r'^\\d+-\\d+$', line):
        if merged:
            merged[-1] = merged[-1] + '  ' + line
    else:
        merged.append(line)

# 篇：第X篇 標題 ... N-M 或 總則篇/分則篇 等
# 格式1：第X篇 標題
part_pattern = re.compile(r'^(第[零〇一二三四五六七八九十百\\d]+篇)\\s*(.+?)(?:[.…\\s]+(\\d+)-(\\d+))?\\s*$')
# 格式2：總則篇/分則篇 等不含「第X」的篇名
part_pattern2 = re.compile(r'^([一-鿿]{2,6}篇)(?:[.…\\s]+(\\d+)-(\\d+))?\\s*$')
# 章：第X章 標題 ... N-M（頁碼可能已合併到同行）
chapter_pattern = re.compile(r'^(第[零〇一二三四五六七八九十百\\d]+章)\\s+(.+?)(?:[.…\\s]+(\\d+)-(\\d+))?\\s*$')
# 節：第X節 標題 ... N-M
section_pattern = re.compile(r'^\\s*(第[一二三四五六七八九十百\\d]+節)\\s+(.+?)(?:[.…\\s]+(\\d+)-(\\d+))?\\s*$')
# === structureLevel=5 解題書三層格式 ===
# 部：「第N部分 標題」
bu_pattern = re.compile(r'^(第[零〇一二三四五六七八九十百\\d]+部分)\\s*(.+?)(?:[.…\\s]+(\\d+))?\\s*$')
# 主題：「主題N 標題」或「主題N.M 標題」
topic_pattern = re.compile(r'^(主題\\d+(?:\\.\\d+)?)\\s+(.+?)(?:[.…\\s]+(\\d+))?\\s*$')
# 題型：「題型N.M 標題」
qtype_pattern = re.compile(r'^(題型\\d+\\.\\d+)\\s+(.+?)(?:[.…\\s]+(\\d+))?\\s*$')
structure_level = int(sys.argv[2]) if len(sys.argv) > 2 else 2

structure = []
current_chapter = None
current_part_title = None
for line in merged:
    # 清理點線
    clean = re.sub(r'[.…]{3,}', '  ', line).strip()
    if structure_level == 5:
        # 解題書三層：部→主題→題型
        bu_match = bu_pattern.match(clean)
        topic_match = topic_pattern.match(clean)
        qtype_match = qtype_pattern.match(clean)
        if bu_match:
            bu_num = bu_match.group(1)
            bu_name = re.sub(r'\\s+\\d+.*$', '', bu_match.group(2)).strip()
            bu_name = re.sub(r'\\s+', '', bu_name)
            current_part_title = bu_num + ' ' + bu_name
        elif topic_match:
            topic_num = topic_match.group(1)
            topic_name = re.sub(r'\\s+\\d+.*$', '', topic_match.group(2)).strip()
            topic_name = re.sub(r'\\s+', '', topic_name)
            title = topic_num + ' ' + topic_name
            book_page = int(topic_match.group(3)) if topic_match.group(3) else 1
            current_chapter = {'chapterTitle': title, 'chapterBookPage': book_page, 'sections': []}
            if current_part_title:
                current_chapter['partTitle'] = current_part_title
            structure.append(current_chapter)
        elif qtype_match and current_chapter:
            qtype_num = qtype_match.group(1)
            qtype_name = re.sub(r'\\s+\\d+.*$', '', qtype_match.group(2)).strip()
            qtype_name = re.sub(r'\\s+', '', qtype_name)
            title = qtype_num + ' ' + qtype_name
            book_page = int(qtype_match.group(3)) if qtype_match.group(3) else 1
            current_chapter['sections'].append({'title': title, 'bookPage': book_page})
    else:
        part_match = part_pattern.match(clean) if structure_level >= 3 else None
        ch_match = chapter_pattern.match(clean)
        sec_match = section_pattern.match(clean)
        part_match2 = part_pattern2.match(clean) if structure_level >= 3 else None
        if part_match and structure_level >= 3:
            # 記錄當前篇名（格式1：第X篇 標題）
            part_num = part_match.group(1)
            part_name = re.sub(r'\\s+\\d+-\\d+.*$', '', part_match.group(2)).strip()
            part_name = re.sub(r'\\s+', '', part_name)
            current_part_title = part_num + ' ' + part_name
        elif part_match2 and structure_level >= 3:
            # 記錄當前篇名（格式2：總則篇/分則篇）
            current_part_title = part_match2.group(1)
        elif ch_match and '節' not in clean[:8]:
            ch_num = ch_match.group(1)
            ch_name = re.sub(r'\\s+\\d+-\\d+.*$', '', ch_match.group(2)).strip()
            ch_name = re.sub(r'\\s+', '', ch_name)  # 去除章名中的多餘空格（如「負 債」→「負債」）
            title = ch_num + ' ' + ch_name
            # 取頁碼（章-節 格式，取節號部分）
            book_page = int(ch_match.group(4)) if ch_match.group(4) else 1
            current_chapter = {'chapterTitle': title, 'chapterBookPage': book_page, 'sections': []}
            if current_part_title:
                current_chapter['partTitle'] = current_part_title
            structure.append(current_chapter)
        elif sec_match and current_chapter:
            sec_num = sec_match.group(1)
            sec_name = re.sub(r'\\s+\\d+-\\d+.*$', '', sec_match.group(2)).strip()
            sec_name = re.sub(r'\\s+', '', sec_name)  # 去除節名中的多餘空格
            title = sec_num + ' ' + sec_name
            book_page = int(sec_match.group(4)) if sec_match.group(4) else 1
            current_chapter['sections'].append({'title': title, 'bookPage': book_page})

sys.stderr.write(f'[parseTocSections] toc_text_len={len(toc_text)} merged_lines={len(merged)} structure_count={len(structure)}\\n')
for _ch in structure[:3]:
    sys.stderr.write(f'  ch: {_ch["chapterTitle"]} bookPage={_ch["chapterBookPage"]} secs={len(_ch["sections"])} partTitle={_ch.get("partTitle","")}\\n')
print(json.dumps(structure, ensure_ascii=False))
`;
    const tmpScript = path.join(os.tmpdir(), `parse_toc_${Date.now()}.py`);
    fs.writeFileSync(tmpScript, script);
    const { stdout, stderr: tocStderr } = await execAsync(`python3 "${tmpScript}" "${pdfPath}" ${structureLevel}`, { maxBuffer: 2 * 1024 * 1024, timeout: 30000 });
    if (tocStderr) console.log(`[parseTocSections stderr] ${tocStderr.slice(0, 500)}`);
    try { fs.unlinkSync(tmpScript); } catch {}
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const jsonLine = trimmed.split('\n').find(l => l.trim().startsWith('['));
    if (!jsonLine) return [];
    const result = JSON.parse(jsonLine);
    console.log(`[parseTocSections] 解析到 ${result.length} 章，共 ${result.reduce((s: number, c: any) => s + c.sections.length, 0)} 節`);
    return result;
  } catch (e) {
    console.error('[parseTocSections] 失敗:', e);
    return [];
  }
}

/**
 * 從書籤標題中提取乾淨的章節名稱
 * 支援非標準格式，如「01－1～37＋1第1章」→「第1章」
 */
/** 將阿拉伯數字轉換為中文國字（1-99）*/
function arabicToChinese(n: number | string): string {
  const num = typeof n === 'string' ? parseInt(n, 10) : n;
  if (isNaN(num)) return String(n);
  const singles = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '二十一', '二十二', '二十三', '二十四', '二十五', '二十六', '二十七', '二十八', '二十九', '三十',
    '三十一', '三十二', '三十三', '三十四', '三十五', '三十六', '三十七', '三十八', '三十九', '四十',
    '四十一', '四十二', '四十三', '四十四', '四十五', '四十六', '四十七', '四十八', '四十九', '五十',
    '五十一', '五十二', '五十三', '五十四', '五十五', '五十六', '五十七', '五十八', '五十九', '六十',
    '六十一', '六十二', '六十三', '六十四', '六十五', '六十六', '六十七', '六十八', '六十九', '七十',
    '七十一', '七十二', '七十三', '七十四', '七十五', '七十六', '七十七', '七十八', '七十九', '八十',
    '八十一', '八十二', '八十三', '八十四', '八十五', '八十六', '八十七', '八十八', '八十九', '九十',
    '九十一', '九十二', '九十三', '九十四', '九十五', '九十六', '九十七', '九十八', '九十九'];
  return singles[num] || String(num);
}

function extractCleanChapterTitle(rawTitle: string): string | null {
  const title = rawTitle.trim();
  // 嘗試從標題中提取「第X章」（支援中文數字和阿拉伯數字，以及「之N」後綴）
  const chapterInTitle = title.match(/(第[零〇一二三四五六七八九十百\d]+章[之\d一二三四五六七八九十]*)/);
  if (chapterInTitle) return chapterInTitle[1];
  // 標準格式「第X章」開頭
  const standardChapter = title.match(/^(第[一二三四五六七八九十百\d]+章|Chapter\s*\d+)/i);
  if (standardChapter) return standardChapter[1];
  return null;
}

/** 判斷書籤是否為應跳過的非章節項目（自序、目錄、版權頁等） */
function isNonChapterBookmark(title: string): boolean {
  return /自序|目錄|版權頁|前言|附錄|索引|序言|後記|參考文獻|致謝|凡例|書名頁|版序|推薦序|作者序|編者序|出版序|總序|代序|序文|扉頁|版權|著作權|出版資訊|出版說明/.test(title);
}

/**
 * 當書籤全部為同一層級（Level 1）時，依標題文字自動重新分配層級：
 * - 「第X篇」→ Level 0（頂層篇）
 * - 「第X章」/ 「Chapter X」/ 「CHAPTER X」→ Level 1（頂層章）
 * - 「第X節」/ 「Section X」→ Level 2（子節）
 * - 其他前言/附錄/索引等 → Level 1（視為頂層）
 */
function normalizeBookmarkLevels(
  toc: Array<{ level: number; title: string; page: number }>
): Array<{ level: number; title: string; page: number }> {
  if (toc.length === 0) return toc;

  // 篇/章/節的識別 pattern
  const partPattern = /^第[零〇一二三四五六七八九十百\d]+篇/;
  const chapterPattern = /^(第[一二三四五六七八九十百\d]+章|Chapter\s*\d+|CHAPTER\s*\d+)/i;
  const sectionPattern = /^(第[一二三四五六七八九十百\d]+[節节]|Section\s*\d+|SECTION\s*\d+|[一二三四五六七八九十]+[、．.。]|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|\d+[、．.。]\s*[\u4e00-\u9fff])/;

  // 檢查是否有「篇」層級的書籤
  const hasPart = toc.some(t => partPattern.test(t.title.trim()));

  // 如果有「篇」，重新分配層級（不管原本是否同層）
  if (hasPart) {
    return toc.map(item => {
      const title = item.title.trim();
      if (partPattern.test(title)) {
        return { ...item, level: 0 }; // 篇 → Level 0
      } else if (chapterPattern.test(title)) {
        return { ...item, level: 1 }; // 章 → Level 1
      } else if (sectionPattern.test(title)) {
        return { ...item, level: 2 }; // 節 → Level 2
      } else {
        return { ...item, level: 1 }; // 其他視為章
      }
    });
  }

  // 無「篇」：檢查是否全部都是同一層級
  const levels = new Set(toc.map(t => t.level));
  if (levels.size > 1) return toc; // 已有多層級，不需調整

  // 全部同層級：依標題文字判斷
  return toc.map(item => {
    if (chapterPattern.test(item.title.trim())) {
      return { ...item, level: 1 };
    } else if (sectionPattern.test(item.title.trim())) {
      return { ...item, level: 2 };
    } else {
      // 前言、附錄、總序、索引等視為頂層
      return { ...item, level: 1 };
    }
  });
}

/** AI 自動偵測章節結構（優先使用 PDF 書籤，fallback 到 AI 文字分析） */
async function detectChapters(
  extractedText: string,
  totalPages: number,
  pageIndex?: Array<{ page: number; startChar: number; endChar: number; text: string }>,
  pdfPath?: string,
  pageOffset: number = 0,
  rawTocData?: Array<{ level: number; title: string; page: number }>, // 已儲存的書籤，优先於重新提取
  structureLevel: 2 | 3 | 4 | 5 = 2 // 書本結構層級：2=章→節, 3=篇→章→節, 4=部→篇→章→節, 5=部→主題→題型（解題書）
): Promise<Array<{
  chapterNumber: number;
  title: string;
  startPage: number;
  endPage: number;
  sections?: Array<{ title: string; startPage: number; endPage: number; sectionNumber: number; sortOrder: number }>;
}>> {

  // === 優先路徑：使用 PDF 書籤（TOC）===
  // 優先用已儲存的書籤，再嘗試從 pdfPath 提取
  const tocSource = rawTocData && rawTocData.length > 0 ? rawTocData : null;
  if (tocSource || pdfPath) {
    try {
      const rawToc = tocSource ?? await extractPdfToc(pdfPath!);
      console.log(`[detectChapters] rawToc 書籤數: ${rawToc.length} (來源: ${tocSource ? '已儲存' : 'PDF提取'})`);
      if (rawToc.length > 0) {
        const toc = normalizeBookmarkLevels(rawToc);

        // 檢查是否有「篇」層級（Level 0）
        const partPattern = /^第[零〇一二三四五六七八九十百\d]+篇/;
        const chapterPattern = /^(第[一二三四五六七八九十百\d]+章|Chapter\s*\d+|CHAPTER\s*\d+)/i;
        const hasParts = toc.some(t => t.level === 0 && partPattern.test(t.title.trim()));

        let topLevel = toc.filter(t => t.level === 1 && chapterPattern.test(t.title.trim()));
        console.log(`[detectChapters] 正規化後 Level1 章數: ${topLevel.length}, 有篇: ${hasParts}, 前3個: ${topLevel.slice(0,3).map(t=>t.title).join(' | ')}`);

        // 【新增】非標準格式書籤處理：從書籤標題中提取「第X篇第X章」
        // 例如「01－01～23＋1第1篇第1章」→ 篇:「第1篇」章:「第1章」
        if (topLevel.length === 0 && !hasParts) {
          const allLevel1 = toc.filter(t => t.level === 1);
          // 先嘗試提取含「第X篇第X章」格式的書籤（三層結構）
          const partChapterPattern = /第(\d+|[零〇一二三四五六七八九十百]+)篇.*?第(\d+|[零〇一二三四五六七八九十百]+)章/;
          const hasPartChapterFormat = allLevel1.some(t => partChapterPattern.test(t.title));
          
          if (hasPartChapterFormat && structureLevel >= 3) {
            // 三層結構：從書籤標題中提取篇和章，建立虛擬的三層 TOC
            const virtualToc: Array<{ level: number; title: string; page: number }> = [];
            let lastPartTitle = '';
            let lastPartNum = '';
            for (const t of allLevel1) {
              if (isNonChapterBookmark(t.title)) continue;
              const pcMatch = t.title.match(/第(\d+|[零〇一二三四五六七八九十百]+)篇.*?第(\d+|[零〇一二三四五六七八九十百]+)章/);
              const partOnlyMatch = !pcMatch && t.title.match(/第(\d+|[零〇一二三四五六七八九十百]+)篇/);
              if (pcMatch) {
                const partNum = pcMatch[1];
                const chNum = pcMatch[2];
                const partTitleCn = `第${arabicToChinese(partNum)}篇`;
                if (partTitleCn !== lastPartTitle) {
                  // 新篇：加入虛擬篇書籤（用第一個屬於此篇的章的頁碼）
                  virtualToc.push({ level: 0, title: partTitleCn, page: t.page });
                  lastPartTitle = partTitleCn;
                  lastPartNum = partNum;
                }
                virtualToc.push({ level: 1, title: `第${arabicToChinese(chNum)}章`, page: t.page });
              } else if (partOnlyMatch) {
                // 篇扉頁書籤（如「01－00＋1第1篇扉頁」），跳過
                continue;
              } else {
                const cleanTitle = extractCleanChapterTitle(t.title);
                if (cleanTitle) virtualToc.push({ level: 1, title: cleanTitle, page: t.page });
              }
            }
            if (virtualToc.some(t => t.level === 0)) {
              console.log(`[detectChapters] 非標準書籤三層結構: ${virtualToc.filter(t=>t.level===0).length} 篇, ${virtualToc.filter(t=>t.level===1).length} 章`);
              // 重新走三層路徑（用虛擬 TOC 替換 toc）
              const vParts = virtualToc.filter(t => t.level === 0);
              const vChapters = virtualToc.filter(t => t.level === 1);
              const result: Array<{
                chapterNumber: number;
                title: string;
                startPage: number;
                endPage: number;
                partTitle?: string;
                sections?: Array<{ title: string; startPage: number; endPage: number; sectionNumber: number; sortOrder: number }>;
              }> = [];
              let chapterCount = 0;
              for (let pi = 0; pi < vParts.length; pi++) {
                const part = vParts[pi];
                const partEnd = pi + 1 < vParts.length ? vParts[pi + 1].page - 1 : totalPages;
                const partChapters = vChapters.filter(ch => ch.page >= part.page && ch.page <= partEnd);
                for (let ci = 0; ci < partChapters.length; ci++) {
                  const ch = partChapters[ci];
                  const chEnd = ci + 1 < partChapters.length ? partChapters[ci + 1].page - 1 : partEnd;
                  chapterCount++;
                  result.push({
                    chapterNumber: chapterCount,
                    title: ch.title, // 章名後續在 previewOutline 的 chapterSectionsMap 中補充
                    startPage: ch.page,
                    endPage: chEnd,
                    partTitle: part.title,
                  });
                  console.log(`[detectChapters] 非標準三層: ${part.title} > ${ch.title} → PDF頁 ${ch.page}-${chEnd}`);
                }
              }
              if (result.length > 0) return result;
            }
          }
          
          // 兩層結構：只提取章
          const extractedChapters = allLevel1
            .filter(t => !isNonChapterBookmark(t.title)) // 跳過自序、目錄、版權頁等
            .map(t => {
              const cleanTitle = extractCleanChapterTitle(t.title);
              return cleanTitle ? { ...t, title: cleanTitle } : null;
            })
            .filter((t): t is NonNullable<typeof t> => t !== null);

          if (extractedChapters.length > 0) {
            console.log(`[detectChapters] 非標準書籤提取到 ${extractedChapters.length} 個章節: ${extractedChapters.slice(0,3).map(t=>t.title).join(' | ')}`);
            topLevel = extractedChapters;
          }
        }

        // === structureLevel=5：解題書三層結構（部→主題→題型）===
        // 識別「第N部分」「主題N」「題型N.M」格式的書簽
        if (structureLevel === 5) {
          // 支援兩種書簽格式：
          // 1. 標準格式：「主題N」開頭
          // 2. 混合格式：「XX-X~XX+X第N部分主題N」（標題內含「主題N」）
          const buPattern = /第[零〇一二三四五六七八九十百\d]+部分/;
          const topicPattern = /主題\d+/;  // 包含即可，不限開頭
          const qtypePattern = /題型\d+\.\d+/;  // 包含即可
          // 過濾前言書簽（書名頁、版序、目錄等），只保留含「第N部分」、「主題N」、「題型N.M」 的書簽
          const allItems = toc.filter(t => t.level <= 2 && !isNonChapterBookmark(t.title.trim()));
          const buItems = allItems.filter(t => buPattern.test(t.title.trim()));
          const topicItems = allItems.filter(t => topicPattern.test(t.title.trim()));
          const qtypeItems = allItems.filter(t => qtypePattern.test(t.title.trim()));

          // 如果主題書簽是混合格式（如 01-1~23+1第1部分主題1），則提取純標題和部分資訊
          const normalizedTopicItems = topicItems.map(t => {
            const title = t.title.trim();
            // 提取「主題N」後的標題文字（如「主題1 死刑的概念」）
            const topicMatch = title.match(/主題(\d+)\s*(.*)$/);
            // 提取「第N部分」資訊
            const partMatch = title.match(/第(\d+)部分/);
            if (topicMatch) {
              const topicNum = topicMatch[1];
              const topicName = topicMatch[2].trim();
              const partNum = partMatch ? partMatch[1] : '';
              return {
                ...t,
                title: topicName ? `主題${topicNum} ${topicName}` : `主題${topicNum}`,
                _partNum: partNum,
              };
            }
            return { ...t, _partNum: partMatch ? partMatch[1] : '' };
          });

          // 對應的部分書簽：如果是混合格式，則從主題書簽中提取部分資訊
          // 如果有獨立的部分書簽，則使用独立書簽；否則從主題書簽的 _partNum 推斷
          const hasStandaloneBu = buItems.some(t => buPattern.test(t.title.trim()) && !topicPattern.test(t.title.trim()));

          console.log(`[detectChapters] structureLevel=5: 部=${buItems.length}(獨立=${hasStandaloneBu}), 主題=${topicItems.length}, 題型=${qtypeItems.length}`);
          if (topicItems.length > 0) {
            const result: Array<{
              chapterNumber: number;
              title: string;
              startPage: number;
              endPage: number;
              partTitle?: string;
              sections?: Array<{ title: string; startPage: number; endPage: number; sectionNumber: number; sortOrder: number }>;
            }> = [];
            let chapterCount = 0;
            if (hasStandaloneBu) {
              // 有獨立「部」書簽：部→主題→題型
              const standaloneBuItems = buItems.filter(t => !topicPattern.test(t.title.trim()));
              for (let bi = 0; bi < standaloneBuItems.length; bi++) {
                const bu = standaloneBuItems[bi];
                const buEnd = bi + 1 < standaloneBuItems.length ? standaloneBuItems[bi + 1].page - 1 : totalPages;
                const buTopics = normalizedTopicItems.filter(t => t.page >= bu.page && t.page <= buEnd);
                for (let ti = 0; ti < buTopics.length; ti++) {
                  const topic = buTopics[ti];
                  const topicEnd = ti + 1 < buTopics.length ? buTopics[ti + 1].page - 1 : buEnd;
                  const topicQtypes = qtypeItems.filter(q => q.page >= topic.page && q.page <= topicEnd);
                  const sectionsWithEnd = topicQtypes.map((q, qi) => ({
                    title: q.title,
                    startPage: q.page,
                    endPage: qi + 1 < topicQtypes.length ? topicQtypes[qi + 1].page - 1 : topicEnd,
                    sectionNumber: qi + 1,
                    sortOrder: qi,
                  }));
                  chapterCount++;
                  result.push({
                    chapterNumber: chapterCount,
                    title: topic.title,
                    startPage: topic.page,
                    endPage: topicEnd,
                    partTitle: bu.title,
                    ...(sectionsWithEnd.length > 0 ? { sections: sectionsWithEnd } : {}),
                  });
                  console.log(`[detectChapters] 部主題: ${bu.title} > ${topic.title} → PDF頁 ${topic.page}-${topicEnd}`);
                }
              }
            } else if (normalizedTopicItems.some(t => (t as any)._partNum)) {
              // 混合格式：主題書簽內含部分資訊，從 _partNum 分組
              const partGroups = new Map<string, typeof normalizedTopicItems>();
              for (const t of normalizedTopicItems) {
                const pn = (t as any)._partNum || '0';
                if (!partGroups.has(pn)) partGroups.set(pn, []);
                partGroups.get(pn)!.push(t);
              }
              // 按部分編號排序
              const sortedParts = Array.from(partGroups.entries()).sort((a, b) => parseInt(a[0]) - parseInt(b[0]));
              for (const [partNum, partTopics] of sortedParts) {
                const partTitle = partNum !== '0' ? `第${partNum}部分` : undefined;
                // 嘗試從 buItems 中找到完整的部分標題（如「第1部分 刑法總則」）
                const fullBuTitle = buItems.find(b => {
                  const bm = b.title.match(/第(\d+)部分/);
                  return bm && bm[1] === partNum;
                })?.title.match(/第\d+部分(.*)$/)?.[0] || partTitle;
                for (let ti = 0; ti < partTopics.length; ti++) {
                  const topic = partTopics[ti];
                  const topicEnd = ti + 1 < partTopics.length ? partTopics[ti + 1].page - 1
                    : (sortedParts.findIndex(([pn]) => pn === partNum) + 1 < sortedParts.length
                      ? sortedParts[sortedParts.findIndex(([pn]) => pn === partNum) + 1][1][0].page - 1
                      : totalPages);
                  const topicQtypes = qtypeItems.filter(q => q.page >= topic.page && q.page <= topicEnd);
                  const sectionsWithEnd = topicQtypes.map((q, qi) => ({
                    title: q.title,
                    startPage: q.page,
                    endPage: qi + 1 < topicQtypes.length ? topicQtypes[qi + 1].page - 1 : topicEnd,
                    sectionNumber: qi + 1,
                    sortOrder: qi,
                  }));
                  chapterCount++;
                  result.push({
                    chapterNumber: chapterCount,
                    title: topic.title,
                    startPage: topic.page,
                    endPage: topicEnd,
                    partTitle: fullBuTitle,
                    ...(sectionsWithEnd.length > 0 ? { sections: sectionsWithEnd } : {}),
                  });
                  console.log(`[detectChapters] 混合部主題: ${fullBuTitle} > ${topic.title} → PDF頁 ${topic.page}-${topicEnd}`);
                }
              }
            } else {
              // 無「部」：只有主題→題型
              for (let ti = 0; ti < normalizedTopicItems.length; ti++) {
                const topic = normalizedTopicItems[ti];
                const topicEnd = ti + 1 < normalizedTopicItems.length ? normalizedTopicItems[ti + 1].page - 1 : totalPages;
                const topicQtypes = qtypeItems.filter(q => q.page >= topic.page && q.page <= topicEnd);
                const sectionsWithEnd = topicQtypes.map((q, qi) => ({
                  title: q.title,
                  startPage: q.page,
                  endPage: qi + 1 < topicQtypes.length ? topicQtypes[qi + 1].page - 1 : topicEnd,
                  sectionNumber: qi + 1,
                  sortOrder: qi,
                }));
                chapterCount++;
                result.push({
                  chapterNumber: chapterCount,
                  title: topic.title,
                  startPage: topic.page,
                  endPage: topicEnd,
                  ...(sectionsWithEnd.length > 0 ? { sections: sectionsWithEnd } : {}),
                });
                console.log(`[detectChapters] 主題: ${topic.title} → PDF頁 ${topic.page}-${topicEnd}`);
              }
            }
            if (result.length > 0) return result;
          }
        }

        // 如果還是沒有符合「章」的項目，就取所有 Level 1（包括前言附錄，最後備援）
        const items = topLevel.length > 0 ? topLevel : (hasParts ? [] : toc.filter(t => t.level === 1));

        // === 三層結構路徑（有「篇」時）===
        if (hasParts) {
          const parts = toc.filter(t => t.level === 0 && partPattern.test(t.title.trim()));
          const chapters = toc.filter(t => t.level === 1 && chapterPattern.test(t.title.trim()));
          console.log(`[detectChapters] 三層書籤路徑: ${parts.length} 篇, ${chapters.length} 章`);

          const result: Array<{
            chapterNumber: number;
            title: string;
            startPage: number;
            endPage: number;
            partTitle?: string;  // 所屬篇名
            sections?: Array<{ title: string; startPage: number; endPage: number; sectionNumber: number; sortOrder: number }>;
          }> = [];

          // 計算每個篇的頁碼範圍
          const partsWithPages = parts.map((p, pi) => ({
            ...p,
            endPage: pi + 1 < parts.length ? parts[pi + 1].page - 1 : totalPages,
          }));

          let chapterCount = 0;
          for (const part of partsWithPages) {
            // 找屬於這個篇的章（頁碼在篇範圍內）
            const partChapters = chapters.filter(ch => ch.page >= part.page && ch.page <= part.endPage);

            for (let ci = 0; ci < partChapters.length; ci++) {
              const ch = partChapters[ci];
              const nextCh = partChapters[ci + 1];
              const chStart = ch.page;
              const chEnd = nextCh ? nextCh.page - 1 : part.endPage;
              const fullTitle = extractFullTitleFromPage(chStart, ch.title);

              // 找屬於這個章的節（Level 2）
              const chSections = toc.filter(t => t.level === 2 && t.page >= chStart && t.page <= chEnd);
              const sectionsWithEnd = chSections.map((sec, si) => ({
                title: sec.title,
                startPage: sec.page,
                endPage: si + 1 < chSections.length ? chSections[si + 1].page - 1 : chEnd,
                sectionNumber: si + 1,
                sortOrder: si,
              }));

              chapterCount++;
              result.push({
                chapterNumber: chapterCount,
                title: fullTitle,
                startPage: chStart,
                endPage: chEnd,
                partTitle: part.title,
                ...(sectionsWithEnd.length > 0 ? { sections: sectionsWithEnd } : {}),
              });
              console.log(`[detectChapters] 篇章: ${part.title} > ${fullTitle} → PDF頁 ${chStart}-${chEnd}`);
            }
          }

          if (result.length > 0) return result;
        }

        if (items.length > 0) {
          console.log(`[detectChapters] 書籤路徑: ${items.length} 章`);

          const result: Array<{
            chapterNumber: number;
            title: string;
            startPage: number;
            endPage: number;
            parentIndex?: number;
          }> = [];

          // ===【核心修正】書籤的 item.page 就是 PDF 物理頁碼，直接使用===
          // PyMuPDF 的 get_toc() 回傳的 page 值是 1-based PDF 物理頁碼
          // 不需要掃描 pageIndex 去定位標題

          // 取得 extractedText 的引用（供提取完整章名使用）
          const book_extractedText = extractedText;

          // 從 pageIndex 中提取章節完整標題（取章節起始頁的前 500 字，找章節名稱行）
          const extractFullTitleFromPage = (pdfPage: number, fallbackTitle: string): string => {
            if (!pageIndex || pageIndex.length === 0) return fallbackTitle;
            // 對章節起始頁及後一頁進行搜尋（有時章名在第二頁）
            const searchPages = pageIndex.filter(p => p.page >= pdfPage && p.page <= pdfPage + 1);
            if (searchPages.length === 0) return fallbackTitle;
            const pageText = searchPages.map(p =>
              book_extractedText.slice(p.startChar, Math.min(p.startChar + 800, p.endChar))
            ).join('\n');

            // 提取章節號（支援中文數字和阿拉伯數字）
            const chapterNum = fallbackTitle.match(/第[零〇一二三四五六七八九十百\d]+章/)?.[0] || '';

            // 匹配方式1：「第X章 章名」在同一行（允許章名中有空格，如「負 債」）
            // 只匹配中文字和全形標點，不包含數字，避免吃到頁碼
            const sameLineMatch = pageText.match(/第[零〇一二三四五六七八九十百\d]+章[\s　・·]*([一-鿿（）、。《》「」—，：！？\s]{2,}?)(?=[\s]*[\d\n\r]|[\s]{2,}|$)/);
            if (sameLineMatch) {
              const chapterName = sameLineMatch[1].replace(/\s+/g, '').trim(); // 去除空格（如「負 債」→「負債」）
              if (chapterName && chapterName.length >= 2 && !/^第[零〇一二三四五六七八九十百\d]+[章節]/.test(chapterName)) {
                console.log(`[extractFullTitle] 同行匹配: ${chapterNum} ${chapterName}`);
                return `${chapterNum} ${chapterName}`;
              }
            }

            // 匹配方式2：「第X章」在一行，章名在下一行
            const twoLineMatch = pageText.match(/第[零〇一二三四五六七八九十百\d]+章[\s　]*[\n\r]+[\s　]*([一-鿿（）、。《》「」—，：！？\s]{2,}?)(?=[\s]*[\d\n\r]|[\s]{2,}|$)/);
            if (twoLineMatch) {
              const chapterName = twoLineMatch[1].replace(/\s+/g, '').trim();
              if (chapterName && chapterName.length >= 2 && !/^第[零〇一二三四五六七八九十百\d]+[章節]/.test(chapterName)) {
                console.log(`[extractFullTitle] 下一行匹配: ${chapterNum} ${chapterName}`);
                return `${chapterNum} ${chapterName}`;
              }
            }

            console.log(`[extractFullTitle] 未找到完整章名，使用 fallback: ${fallbackTitle}`);
            return fallbackTitle;
          };

          // 合併同一章的多個書籤（如「第7章之1」和「第7章之2」合併為「第7章」）
          // 將 items 依章節號分組，同一章節號的多個書籤合併為一個
          const mergedItems: Array<{ level: number; title: string; page: number }> = [];
          for (const item of items) {
            // 提取章節號（去除「之1」「之2」等後綴）
            const baseTitle = item.title.replace(/之\d+$/, '');
            const last = mergedItems[mergedItems.length - 1];
            if (last && last.title.replace(/之\d+$/, '') === baseTitle) {
              // 同一章節的後續書籤，不新增（保留第一個的 page，即起始頁）
              console.log(`[detectChapters] 合併書籤: ${item.title} 入 ${last.title}`);
            } else {
              // 新章節，去除「之1」後綴作為標題
              mergedItems.push({ ...item, title: baseTitle });
            }
          }

          // 直接用書籤的 page 值（已是 PDF 物理頁碼）計算 startPage/endPage
          mergedItems.forEach((item, chIdx) => {
            const pdfStart = item.page; // 書籤的 page 就是 PDF 物理頁碼（1-based）
            // endPage = 下一章的 startPage - 1，最後一章 = totalPages
            const pdfEnd = chIdx < mergedItems.length - 1 ? mergedItems[chIdx + 1].page - 1 : totalPages;
            // 嘗試從章節起始頁提取完整章名（如「第一章 財務報導之觀念架構」）
            const fullTitle = extractFullTitleFromPage(pdfStart, item.title);
            result.push({
              chapterNumber: result.length + 1,
              title: fullTitle,
              startPage: pdfStart,
              endPage: pdfEnd,
            });
            console.log(`[detectChapters] 章節: ${fullTitle} → PDF頁 ${pdfStart}-${pdfEnd}`);
          });

          return result;
        }
        // 書籤有資料但無頂層項目，繼續 fallback
      }
    } catch (err) {
      console.error(`[detectChapters] 書籤提取失敗，fallback 到 AI:`, err);
    }
  }

  // === Fallback：AI 文字分析（兩階段：先識別標題，再掃描 pageIndex 定位頁碼）===
  // 取前 20000 字（涵蓋更多目錄內容）
  const tocText = extractedText.slice(0, 20000);

  // === structureLevel=5 解題書：優先用正規表達式掃描目錄（參考智能題庫的成功邏輯）===
  if (structureLevel === 5) {
    // === 完整三層解析：主題 + 題型 ===
    const rawLines5 = tocText.split('\n');
    // 合併跨行的題型標題
    const mergedLines5: string[] = [];
    for (let i = 0; i < rawLines5.length; i++) {
      const line = rawLines5[i].trim();
      if (!line) continue;
      const isSubtypeStart = /^題型\d+\.\d+/.test(line);
      const hasPageNum = /\d+-\d+\s*$/.test(line);
      if (isSubtypeStart && !hasPageNum) {
        let combined = line;
        let j = i + 1;
        while (j < rawLines5.length) {
          const nextLine = rawLines5[j].trim();
          if (!nextLine) { j++; continue; }
          if (/^(主題|題型|第\d+部分)/.test(nextLine)) break;
          combined += ' ' + nextLine;
          i = j;
          if (/\d+-\d+\s*$/.test(combined)) break;
          j++;
        }
        mergedLines5.push(combined);
      } else {
        mergedLines5.push(line);
      }
    }

    // 解析三層結構
    const parsed5Chapters: Array<{ title: string; pageLabel: string; partTitle: string; itemType: 'topic' | 'subtype' }> = [];
    let currentPart5 = '';
    let currentTopic5 = '';
    for (const line of mergedLines5) {
      if (!line.trim()) continue;
      // 第N部分
      const partMatch5 = line.match(/^第(\d+)部分\s+([^\d\-]+?)\s*$/);
      if (partMatch5) { currentPart5 = `第${partMatch5[1]}部分 ${partMatch5[2].trim()}`; continue; }
      // 主題N 標題
      const topicMatch5 = line.match(/^主題(\d+)\s+(.+?)(?:\s+\d+-\d+)?\s*$/);
      if (topicMatch5 && !line.startsWith('題型')) {
        const title5 = topicMatch5[2].replace(/\s+\d+-\d+\s*$/, '').trim();
        currentTopic5 = `主題${topicMatch5[1]}`;
        parsed5Chapters.push({ title: `主題${topicMatch5[1]} ${title5}`, pageLabel: '', partTitle: currentPart5, itemType: 'topic' });
        continue;
      }
      // 題型N.M 標題 ... 頁碼
      const subtypeMatch5 = line.match(/^題型(\d+)\.(\d+)\s+(.+?)\s*(?:\.{2,}|\s{3,})\s*(\d+-\d+)\s*$/) ||
                            line.match(/^題型(\d+)\.(\d+)\s+(.+?)\s+(\d+-\d+)\s*$/);
      if (subtypeMatch5) {
        parsed5Chapters.push({
          title: `題型${subtypeMatch5[1]}.${subtypeMatch5[2]} ${subtypeMatch5[3].trim()}`,
          pageLabel: subtypeMatch5[4],
          partTitle: currentTopic5,
          itemType: 'subtype',
        });
      }
    }

    const topicCount5 = parsed5Chapters.filter(c => c.itemType === 'topic').length;
    const subtypeCount5 = parsed5Chapters.filter(c => c.itemType === 'subtype').length;
    console.log(`[detectChapters] structureLevel=5 全解析: ${topicCount5} 主題, ${subtypeCount5} 題型`);

    if (topicCount5 >= 2 && pageIndex && pageIndex.length > 0) {
      // 建立頁碼對映表
      const isTocPage5 = (text: string) => (text.match(/\.{3,}|\u2026/g) || []).length >= 3;
      let bodyStartIdx5 = 2;
      for (let bi = 2; bi < Math.min(25, pageIndex.length); bi++) {
        if (!isTocPage5(pageIndex[bi].text)) { bodyStartIdx5 = bi; break; }
      }
      const bodyPages5 = pageIndex.slice(bodyStartIdx5);
      const labelToPage5 = new Map<string, number>();
      for (const ch of parsed5Chapters) {
        if (!ch.pageLabel || labelToPage5.has(ch.pageLabel)) continue;
        const nmMatch5 = ch.pageLabel.match(/^(\d+)-(\d+)$/);
        if (nmMatch5) {
          const pn = parseInt(nmMatch5[1]), pg = parseInt(nmMatch5[2]);
          const pat5 = new RegExp(`(?<!\\d)${pn}-\\s*${pg}(?!\\d)`);
          const found5 = bodyPages5.find(p => pat5.test(p.text));
          if (found5) labelToPage5.set(ch.pageLabel, found5.page);
        }
      }

      // 換算所有章節的頁碼（主題用下一個題型的頁碼推算）
      const resolved5: Array<{ title: string; startPage: number; endPage: number; partTitle?: string; chapterNumber: number }> = [];
      for (let ci = 0; ci < parsed5Chapters.length; ci++) {
        const ch = parsed5Chapters[ci];
        let foundPage: number;
        if (ch.pageLabel && labelToPage5.has(ch.pageLabel)) {
          foundPage = labelToPage5.get(ch.pageLabel)!;
        } else if (!ch.pageLabel) {
          // 主題：找下一個有頁碼的題型
          const nextWithPage = parsed5Chapters.slice(ci + 1).find(c => c.pageLabel && labelToPage5.has(c.pageLabel));
          foundPage = nextWithPage ? labelToPage5.get(nextWithPage.pageLabel)! : (resolved5.length > 0 ? resolved5[resolved5.length - 1].startPage : bodyStartIdx5 + 1);
        } else {
          continue; // 有 pageLabel 但找不到對應頁碼，跳過
        }
        resolved5.push({
          title: ch.title,
          startPage: foundPage,
          endPage: foundPage,
          partTitle: ch.partTitle || undefined,
          chapterNumber: resolved5.length + 1,
        });
      }
      // 計算 endPage
      for (let ri = 0; ri < resolved5.length; ri++) {
        const next5 = resolved5[ri + 1];
        resolved5[ri].endPage = next5 ? next5.startPage - 1 : totalPages;
      }
      if (resolved5.length >= 2) {
        console.log(`[detectChapters] structureLevel=5 全解析成功: ${resolved5.length} 個章節`);
        return resolved5;
      }
    }
  }

  // 第一階段：讓 AI 只識別章節標題（不猜頁碼）
  const titleResponse = await invokeLLM({
    messages: [
      {
        role: "system",
        content: `你是一個書本章節分析專家。請從書本文字（通常是目錄或前幾頁）中識別所有頂層章節標題。
規則：
1. 識別「第X章」、「Chapter X」等頂層章節標題（不包括節、小節）
2. 只回傳章節標題列表，不需要頁碼
3. 如果目錄中有「第零章」「第一章」等，請全部列出
4. 只回傳 JSON，不要其他文字`,
      },
      {
        role: "user",
        content: `書本文字（前20000字，通常包含目錄）：\n\n${tocText}`,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "chapter_titles",
        strict: true,
        schema: {
          type: "object",
          properties: {
            chapters: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  chapterNumber: { type: "integer" },
                  title: { type: "string" },
                },
                required: ["chapterNumber", "title"],
                additionalProperties: false,
              },
            },
          },
          required: ["chapters"],
          additionalProperties: false,
        },
      },
    },
  });

  let aiChapters: Array<{ chapterNumber: number; title: string }> = [];
  try {
    if (titleResponse?.choices?.length > 0) {
      const rawContent = titleResponse.choices[0]?.message?.content;
      const content = Array.isArray(rawContent)
        ? rawContent.filter((c: { type: string; text?: string }) => c.type === "text").map((c: { type: string; text?: string }) => c.text).join("")
        : (rawContent as string) || "{}";
      const parsed = JSON.parse(content);
      aiChapters = parsed.chapters || [];
    }
  } catch {
    aiChapters = [];
  }

  console.log(`[detectChapters] AI 識別到 ${aiChapters.length} 個章節標題: ${aiChapters.map(c => c.title).join(' | ')}`);

  // 第二階段：掃描 pageIndex，找到每個章節標題在 PDF 中的實際頁碼
  if (aiChapters.length > 0 && pageIndex && pageIndex.length > 0) {
    const normalizeText = (t: string) => t.replace(/[\s\-─—　]/g, '');

    // 從 pageIndex 中找到章節標題出現的 PDF 頁碼
    const findPdfPageForTitle = (title: string, searchFromPage: number = 1): number | null => {
      const startIdx = pageIndex.findIndex((p: { page: number }) => p.page >= searchFromPage);
      const searchPages = startIdx >= 0 ? pageIndex.slice(startIdx) : pageIndex;

      // 提取章節關鍵字（如「第一章」「第零章」）
      const chapterMatch = title.match(/第([零〇一二三四五六七八九十百\d]+)章/);
      const searchKeyword = chapterMatch ? `第${chapterMatch[1]}章` : title.slice(0, 10);
      const normalizedKeyword = normalizeText(searchKeyword);

      for (const p of searchPages) {
        const pageText = extractedText.slice(p.startChar ?? 0, p.endChar ?? extractedText.length);
        if (pageText.includes(searchKeyword) || normalizeText(pageText).includes(normalizedKeyword)) {
          return p.page;
        }
      }
      return null;
    };

    const pdfStarts: number[] = [];
    let searchFrom = 1;
    for (const ch of aiChapters) {
      const foundPage = findPdfPageForTitle(ch.title, searchFrom);
      const pdfStart = foundPage ?? searchFrom;
      pdfStarts.push(pdfStart);
      searchFrom = pdfStart + 1;
      console.log(`[detectChapters] AI fallback: ${ch.title} → PDF頁 ${pdfStart}`);
    }

    const result: Array<{
      chapterNumber: number;
      title: string;
      startPage: number;
      endPage: number;
    }> = aiChapters.map((ch, idx) => ({
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      startPage: pdfStarts[idx],
      endPage: idx < pdfStarts.length - 1 ? pdfStarts[idx + 1] - 1 : totalPages,
    }));

    if (result.length > 0) {
      // 【新增】掃描 pageIndex 找「第X節」，掛在對應的章下面
      if (pageIndex && pageIndex.length > 0) {
        const sectionPat = /^第([一二三四五六七八九十百零〇]+)節\s*([\u4e00-\u9fff\s]{2,30})/m;
        const cnSingle: Record<string, number> = { '零':0,'〇':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'百':100 };
        const cnToNum = (cn: string): number => {
          if (cn === '十') return 10;
          if (/^十[一二三四五六七八九]$/.test(cn)) return 10 + (cnSingle[cn[1]] || 0);
          if (/^[一二三四五六七八九]十[一二三四五六七八九]$/.test(cn)) return (cnSingle[cn[0]] || 0) * 10 + (cnSingle[cn[2]] || 0);
          if (/^[一二三四五六七八九]十$/.test(cn)) return (cnSingle[cn[0]] || 0) * 10;
          return cnSingle[cn] ?? 0;
        };

        // 收集所有節（頁碼 + 標題）
        const allSections: Array<{ title: string; page: number; num: number }> = [];
        for (const p of pageIndex) {
          const pageText = extractedText.slice(p.startChar ?? 0, p.endChar ?? extractedText.length);
          const lines = pageText.split('\n').map((l: string) => l.trim()).filter(Boolean);
          for (const line of lines) {
            const m = line.match(/^第([一二三四五六七八九十百零〇]+)節\s*([\u4e00-\u9fff][\u4e00-\u9fff\s]{1,28})/);
            if (m) {
              const secNum = cnToNum(m[1]);
              const secTitle = `第${m[1]}節 ${m[2].replace(/\s+/g, '')}`.trim();
              // 避免重複（同一節可能出現在多頁）
              if (!allSections.find(s => s.num === secNum && Math.abs(s.page - p.page) < 3)) {
                allSections.push({ title: secTitle, page: p.page, num: secNum });
              }
              break; // 每頁只取第一個節標題
            }
          }
        }

        // 把節分配到對應的章
        for (let ci = 0; ci < result.length; ci++) {
          const ch = result[ci];
          const chSections = allSections.filter(s => s.page >= ch.startPage && s.page <= ch.endPage);
          if (chSections.length > 0) {
            const sectionsWithEnd = chSections.map((s, si) => ({
              title: s.title,
              startPage: s.page,
              endPage: si + 1 < chSections.length ? chSections[si + 1].page - 1 : ch.endPage,
              sectionNumber: si + 1,
              sortOrder: si,
            }));
            result[ci] = { ...ch, sections: sectionsWithEnd };
          }
        }
      }
      return result;
    }
  }

  // 最終 fallback：如果 pageIndex 不可用，讓 AI 直接猜頁碼（舊邏輯）
  const pageHints = pageIndex && pageIndex.length > 0
    ? "\n\n頁碼索引（每頁前100字）：\n" +
      pageIndex.slice(0, Math.min(100, pageIndex.length)).map((p: { page: number; text?: string }) => `第${p.page}頁: ${(p.text || '').slice(0, 100).replace(/\n/g, ' ')}`).join("\n")
    : "";

  const response = await invokeLLM({
    messages: [
      {
        role: "system",
        content: `你是一個書本章節分析專家。請從書本文字中識別「章」層級的結構，回傳 JSON 格式。
規則：
1. 只識別「第X章」、「Chapter X」、「第零章/第一章/...」等「章」層級標題，不要識別「第X節」、「第X小節」等節層級
2. 如果書本有「第零章」（緒論/導論），也要包含
3. 根據頁碼索引（每頁前100字）確定每章的起始 PDF 頁碼（頁碼索引中的頁碼是 PDF 物理頁碼）
4. 注意：目錄中的頁碼格式可能是「1-1」「2-3」等書本內頁碼，不是 PDF 頁碼，請以頁碼索引為準
5. 回傳格式：{"chapters": [{"chapterNumber": 0, "title": "第零章 緒論", "startPage": 10, "endPage": 50}]}
6. endPage 為下一章 startPage - 1，最後一章的 endPage 為 ${totalPages}
7. 只回傳 JSON，不要其他文字
8. 請識別所有章層級，不要遺漏`,
      },
      {
        role: "user",
        content: `書本文字（前20000字，通常包含目錄）：\n\n${tocText}${pageHints}`,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "chapters",
        strict: true,
        schema: {
          type: "object",
          properties: {
            chapters: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  chapterNumber: { type: "integer" },
                  title: { type: "string" },
                  startPage: { type: "integer" },
                  endPage: { type: "integer" },
                },
                required: ["chapterNumber", "title", "startPage", "endPage"],
                additionalProperties: false,
              },
            },
          },
          required: ["chapters"],
          additionalProperties: false,
        },
      },
    },
  });

  try {
    if (!response || !response.choices || response.choices.length === 0) return [];
    const rawContent = response.choices[0]?.message?.content;
    const content = Array.isArray(rawContent)
      ? rawContent.filter((c: { type: string; text?: string }) => c.type === "text").map((c: { type: string; text?: string }) => c.text).join("")
      : (rawContent as string) || "{}";
    const parsed = JSON.parse(content);
    return parsed.chapters || [];
  } catch {
    return [];
  }
}

/**
 * 將字串打亂順序（Fisher-Yates shuffle）
 */
function shuffleString(str: string): string {
  const arr = str.split("");
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}

/**
 * 根據 AI 回應內容，自動生成快捷回應按鈕陣列
 * 學生不需要打字，直接點擊按鈕即可回應
 */
function generateQuickReplies(aiContent: string): Array<{ label: string; value: string; type: string }> {
  const replies: Array<{ label: string; value: string; type: string }> = [];

  // 偵測是否包含翻書指令（請翻到第 X 頁 / 請翻到『...』這一節）
  const hasFlipInstruction = /請翻到第[一二三四五六七八九十百千萬d]+頁|請翻到『|請翻到《|請翻開|請看第[一二三四五六七八九十百千萬d]+頁/.test(aiContent);

  // 偵測是否包含問題（問號結尾或「清楚嗎」、「明白嗎」等）
  const hasQuestion = /？|清楚嗎|明白嗎|對嗎|了解嗎|有問題嗎|有沒有問題|要我再說明|有哪裡不懂/.test(aiContent);

  // 偵測是否包含小測驗或請回答
  const hasQuiz = /請問|你認為|你覺得|請回答|請試著|請想想/.test(aiContent);

  if (hasFlipInstruction) {
    // 翻書指令：顯示找到了/沒找到按鈕
    replies.push({ label: '✅ 找到了！', value: '我找到了！', type: 'found' });
    replies.push({ label: '❌ 沒找到', value: '我沒找到，可以再提示一下嗎？', type: 'not_found' });
  } else if (hasQuiz) {
    // 小測驗：顯示回答選項
    replies.push({ label: '我知道答案', value: '我知道答案！', type: 'answer' });
    replies.push({ label: '提示一下', value: '請給我一點提示', type: 'hint' });
    replies.push({ label: '直接告訴我', value: '請直接告訴我答案', type: 'reveal' });
  } else if (hasQuestion) {
    // 一般問題：顯示清楚了/不懂/舉例按鈕
    replies.push({ label: '✅ 清楚了，繼續', value: '清楚了，請繼續', type: 'continue' });
    replies.push({ label: '❓ 有點不懂', value: '我有點不懂，可以再解釋一次嗎？', type: 'confused' });
    replies.push({ label: '📚 舉個例子', value: '請舉一個具體例子', type: 'example' });
  } else {
    // 一般說明：顯示繼續/不懂/舉例按鈕
    replies.push({ label: '✅ 懂了，繼續', value: '懂了，請繼續', type: 'continue' });
    replies.push({ label: '❓ 不太懂', value: '我不太懂，可以再說明一次嗎？', type: 'confused' });
    replies.push({ label: '📚 舉個例子', value: '請舉一個具體例子說明', type: 'example' });
  }

  return replies;
}

/**
 * 生成原文片段亂序排列的填空題
 * 核心邏輯：從原文截取一段連續文字挖空，選項為該段文字的不同排列組合
 * 學生必須翻書對照原文才能選出正確字序
 */
async function generateVerificationQuestion(
  extractedText: string,
  pageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }>,
  totalPages: number,
  usedPages: number[] = []
): Promise<{ question: string; answer: string; page: number; options?: string[]; optionLabels?: string[] }> {
  // 隨機選一頁（避開已用過的頁碼，選有足夠內容的頁）
  const availablePages = pageIndex
    .filter(p => p.text.length > 80 && !usedPages.includes(p.page) && p.page > 5)
    .map(p => p.page);

  if (availablePages.length === 0) {
    const midPage = Math.floor(totalPages / 2);
    availablePages.push(midPage);
  }

  const randomPage = availablePages[Math.floor(Math.random() * Math.min(availablePages.length, 30))];
  const pageEntry = pageIndex.find(p => p.page === randomPage);

  // 取該頁完整文字
  const startChar = pageEntry?.startChar || 0;
  const endChar = pageEntry?.endChar || 0;
  const fullPageText = extractedText.slice(startChar, endChar).trim();

  if (!fullPageText || fullPageText.length < 30) {
    return {
      question: `請翻到第 ${randomPage} 頁，找到以下句子中空白處的正確文字。`,
      answer: "",
      page: randomPage,
      options: [],
      optionLabels: ["A", "B", "C", "D"],
    };
  }

  // ===== 核心邏輯：從原文截取片段，生成亂序選項 =====
  // 1. 從頁面文字中找一段適合挖空的連續文字（10-16個字）
  // 2. 將這段文字挖空，放入題目
  // 3. 選項 A 為正確原文，B/C/D 為亂序排列版本
  
  // 清理文字：移除多餘空白和換行
  const cleanText = fullPageText.replace(/\s+/g, "").replace(/[\r\n]/g, "");
  
  // 找適合挖空的片段：長度 10-18 字，避開開頭和結尾
  const MIN_BLANK_LEN = 10;
  const MAX_BLANK_LEN = 16;
  const MIN_CONTEXT_LEN = 15; // 挖空前後至少要有的上下文字數
  
  if (cleanText.length < MIN_BLANK_LEN + MIN_CONTEXT_LEN * 2) {
    // 文字太短，改用整頁文字的一段
    const fallbackAnswer = cleanText.slice(0, MIN_BLANK_LEN);
    const question = `請翻到第 ${randomPage} 頁，找到以下空白處的正確文字：\n\n「___」`;
    const options = generateShuffledOptions(fallbackAnswer);
    return {
      question,
      answer: fallbackAnswer,
      page: randomPage,
      options,
      optionLabels: ["A", "B", "C", "D"],
    };
  }

  // 在文字中間部分隨機選取挖空位置
  const maxStart = cleanText.length - MIN_BLANK_LEN - MIN_CONTEXT_LEN;
  const minStart = MIN_CONTEXT_LEN;
  const blankStart = minStart + Math.floor(Math.random() * (maxStart - minStart));
  const blankLen = MIN_BLANK_LEN + Math.floor(Math.random() * (MAX_BLANK_LEN - MIN_BLANK_LEN + 1));
  const blankEnd = Math.min(blankStart + blankLen, cleanText.length - MIN_CONTEXT_LEN);
  
  const beforeBlank = cleanText.slice(Math.max(0, blankStart - MIN_CONTEXT_LEN), blankStart);
  const blankText = cleanText.slice(blankStart, blankEnd); // 正確答案
  const afterBlank = cleanText.slice(blankEnd, blankEnd + MIN_CONTEXT_LEN);
  
  // 生成題目文字
  const question = `請翻到第 ${randomPage} 頁，找到以下句子中空白處的正確文字：\n\n「${beforeBlank}___${afterBlank}」`;
  
  // 生成選項：A 為正確答案，B/C/D 為亂序版本
  const options = generateShuffledOptions(blankText);
  
  return {
    question,
    answer: blankText,
    page: randomPage,
    options,
    optionLabels: ["A", "B", "C", "D"],
  };
}

/**
 * 生成 4 個選項：1 個正確答案 + 3 個亂序版本
 * 確保亂序版本與正確答案不同
 */
function generateShuffledOptions(correctAnswer: string): string[] {
  const options: string[] = [correctAnswer];
  const maxAttempts = 20;
  
  while (options.length < 4) {
    let shuffled = "";
    let attempts = 0;
    do {
      shuffled = shuffleString(correctAnswer);
      attempts++;
    } while ((shuffled === correctAnswer || options.includes(shuffled)) && attempts < maxAttempts);
    
    if (shuffled !== correctAnswer && !options.includes(shuffled)) {
      options.push(shuffled);
    } else {
      // 如果實在無法生成不同的亂序，做部分替換
      const arr = correctAnswer.split("");
      const i = Math.floor(Math.random() * arr.length);
      const j = (i + 1 + Math.floor(Math.random() * (arr.length - 1))) % arr.length;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      const variant = arr.join("");
      if (!options.includes(variant)) {
        options.push(variant);
      } else {
        // 最後手段：截取不同長度
        const variant2 = correctAnswer.slice(1) + correctAnswer[0];
        if (!options.includes(variant2)) options.push(variant2);
        else options.push(correctAnswer.split("").reverse().join(""));
      }
    }
  }
  
  // 隨機打亂選項順序（但記住正確答案是哪個）
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  
  return options.slice(0, 4);
}

/** 自動拆頁（從 S3 下載整本 PDF 將每頁切割並上傳 S3） */
async function splitBookPagesAsync(bookId: number) {
  const db2 = await getDb();
  if (!db2) return;
  try {
    const { smartBookPages } = await import('../../drizzle/schema');
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, bookId)).limit(1);
    if (!book || !book.pdfUrl) { console.warn(`[splitBookPagesAsync] 書本 ${bookId} 沒有 PDF`); return; }
    // 從 S3 下載整本 PDF
    let pdfDownloadUrl = '';
    if (book.pdfKey && book.pdfKey.includes('/')) {
      try { const { url } = await storageGet(book.pdfKey); pdfDownloadUrl = url; } catch { pdfDownloadUrl = encodePdfUrl(book.pdfUrl); }
    } else { pdfDownloadUrl = encodePdfUrl(book.pdfUrl); }
    const pdfResp = await fetch(pdfDownloadUrl);
    if (!pdfResp.ok) throw new Error(`下載 PDF 失敗: ${pdfResp.status}`);
    const pdfBuffer = Buffer.from(await pdfResp.arrayBuffer());
    // 載入 PDF
    const pdfDoc = await PDFDocument.load(pdfBuffer);
    const totalPages = pdfDoc.getPageCount();
    // 刪除舊的拆頁資料
    await db2.delete(smartBookPages).where(eq(smartBookPages.bookId, bookId));
    // 更新狀態：開始拆頁
    await db2.update(smartBooks).set({
      processingStatus: 'processing',
      processingStep: `📄 拆頁中 0/${totalPages} 頁...`,
    }).where(eq(smartBooks.id, bookId));
    // 逐頁切割並上傳
    for (let i = 0; i < totalPages; i++) {
      const singlePageDoc = await PDFDocument.create();
      const [copiedPage] = await singlePageDoc.copyPages(pdfDoc, [i]);
      singlePageDoc.addPage(copiedPage);
      const pageBytes = await singlePageDoc.save();
      const pageBuffer = Buffer.from(pageBytes);
      const pageKey = `book-pages/${bookId}/page_${String(i + 1).padStart(4, '0')}.pdf`;
      const { url: pageUrl } = await storagePut(pageKey, pageBuffer, 'application/pdf');
      await db2.insert(smartBookPages).values({ bookId, pageNumber: i + 1, pageUrl, pageKey });
      // 每 10 頁更新一次進度（避免過多 DB 寫入）
      if ((i + 1) % 10 === 0 || i + 1 === totalPages) {
        await db2.update(smartBooks).set({
          processingStep: `📄 拆頁中 ${i + 1}/${totalPages} 頁...`,
        }).where(eq(smartBooks.id, bookId));
      }
    }
    // 拆頁完成，更新狀態為 ready
    await db2.update(smartBooks).set({
      processingStatus: 'ready',
      processingStep: `✅ 拆頁完成，共 ${totalPages} 頁（可立即使用）`,
    }).where(eq(smartBooks.id, bookId));
    console.log(`[splitBookPagesAsync] 書本 ${bookId} 拆頁完成，共 ${totalPages} 頁`);
  } catch (err: any) {
    console.error(`[splitBookPagesAsync] 書本 ${bookId} 拆頁失敗:`, err?.message);
  }
}

/** 背景處理書本（提取文字、偵測章節） */
async function processBookAsync(bookId: number, pdfPath: string) {
  const db2 = await getDb();
  if (!db2) return;

  try {
    // 更新狀態
    await db2.update(smartBooks).set({
      processingStatus: "processing",
      processingStep: "正在取得頁數...",
    }).where(eq(smartBooks.id, bookId));

    const totalPages = await getPdfPageCount(pdfPath);
    if (totalPages === 0) throw new Error("無法取得 PDF 頁數");

    await db2.update(smartBooks).set({
      totalPages,
      processingStep: `共 ${totalPages} 頁，正在提取文字...`,
    }).where(eq(smartBooks.id, bookId));

    // PDF 頁碼直接等於書本頁碼，不需要 pageOffset
    const { fullText, pageIndex } = await extractPdfTextWithPages(pdfPath, totalPages);

    // 提取書籤並儲存（下次 reprocess 可直接用，不需重新下載 PDF）
    const pdfToc = await extractPdfToc(pdfPath);
    console.log(`[processBookAsync] 書籤數: ${pdfToc.length}`);

    await db2.update(smartBooks).set({
      extractedText: fullText,
      pageIndex: pageIndex as any,
      pdfToc: pdfToc as any,
      processingStep: "正在 AI 偵測章節結構...",
    }).where(eq(smartBooks.id, bookId));

    // 偵測章節（優先使用 PDF 書籤，fallback 到 AI）
    // 傳入已提取的 pdfToc（避免重複提取），同時保留 pdfPath 作為 fallback
    const chapters = await detectChapters(fullText, totalPages, pageIndex, pdfPath, 0, pdfToc.length > 0 ? pdfToc : undefined);

    if (chapters.length > 0) {
      // 兩輪插入：第一輪只插入頂層章節（無 parentIndex），取得真實 DB ID
      // 第二輪插入子節，帶入正確的 parentChapterId
      const parentIndexToDbId: Record<number, number> = {};

      // 第一輪：插入頂層章節
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i] as any;
        if (ch.parentIndex === undefined) {
          const [result] = await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            startPage: ch.startPage,
            endPage: ch.endPage,
            sortOrder: i,
          });
          const dbId = (result as any).insertId;
          if (dbId) parentIndexToDbId[i] = dbId;
        }
      }

      // 第二輪：插入子節，帶入 parentChapterId
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i] as any;
        if (ch.parentIndex !== undefined) {
          const parentDbId = parentIndexToDbId[ch.parentIndex];
          await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            startPage: ch.startPage,
            endPage: ch.endPage,
            sortOrder: i,
            parentChapterId: parentDbId || null,
          });
        }
      }
    }

    // 完成
    await db2.update(smartBooks).set({
      processingStatus: "ready",
      processingStep: `處理完成：${totalPages} 頁，${chapters.length} 個章節`,
    }).where(eq(smartBooks.id, bookId));
    // 自動觸發拆頁（背景執行，不阻塞）
    splitBookPagesAsync(bookId).catch(e => console.error('[processBookAsync] 自動拆頁失敗:', e));

  } catch (error: any) {
    await db2.update(smartBooks).set({
      processingStatus: "failed",
      processingStep: `處理失敗：${error.message}`,
    }).where(eq(smartBooks.id, bookId));
  } finally {
    // 清理暫存檔
    try { fs.unlinkSync(pdfPath); } catch {}
  }
}

// 拆頁進度 Map（全域，必須在 router 定義前）
const splitPagesProgressMap = new Map<string, {
  bookId: number;
  status: 'running' | 'done' | 'error';
  currentPage: number;
  totalPages: number;
  message: string;
}>();

// ===== previewOutline / visualDetectOutline 非同步 Job（DB 版本） =====
// 改用資料庫存 Job 狀態，解決 Cloud Run 多 instance 記憶體不共享問題。
async function setPreviewJobStatus(jobId: string, status: string, progress?: string, resultJson?: string, errorMsg?: string) {
  const db = await getDb();
  const now = Date.now();
  await db.update(previewJobs)
    .set({ status: status as any, progress: progress ?? null, resultJson: resultJson ?? null, errorMsg: errorMsg ?? null, updatedAt: now })
    .where(eq(previewJobs.id, jobId));
}

// ===== 管理員路由 =====
export const smartBookAdminRouter = router({
  /** 取得書本列表 */
  list: adminProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const books = await db2.select().from(smartBooks).orderBy(desc(smartBooks.createdAt));
    // 檢查各書本是否有章節拆分中
    const splittingChapters = await db2
      .select({ bookId: smartBookChapters.bookId })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.splitStatus, "splitting"));
    const splittingBookIds = new Set(splittingChapters.map(c => c.bookId));
    return books.map(b => {
      let batchQaProgress = b.batchQaProgress;
      if (typeof batchQaProgress === 'string') {
        try { batchQaProgress = JSON.parse(batchQaProgress); } catch { batchQaProgress = null; }
      }
      // 超時檢測：如果任務狀態為 running 且超過 3 小時，自動重置為 error（防止伺服器重啟後任務永遠卡住）
      const TASK_TIMEOUT_MS = 3 * 60 * 60 * 1000; // 3 小時
      if (batchQaProgress && typeof batchQaProgress === 'object' && (batchQaProgress as any).status === 'running') {
        const startedAt = (batchQaProgress as any).startedAt;
        if (startedAt && (Date.now() - startedAt) > TASK_TIMEOUT_MS) {
          (batchQaProgress as any).status = 'error';
          (batchQaProgress as any).errorMessage = '任務超時或伺服器重啟，請重新觸發';
          // 同步更新 DB（非同步，不影響回傳）
          db2.update(smartBooks).set({ batchQaProgress: JSON.stringify(batchQaProgress) }).where(eq(smartBooks.id, b.id)).catch(() => {});
        }
      }
      let processingStats = b.processingStats;
      if (typeof processingStats === 'string') {
        try { processingStats = JSON.parse(processingStats); } catch { processingStats = null; }
      }
      // tabConfig 和 quickButtonConfig 可能因雙重序列化而存為字串，需要在此做 parse
      let tabConfig = b.tabConfig;
      if (typeof tabConfig === 'string') {
        try { tabConfig = JSON.parse(tabConfig); } catch { tabConfig = null; }
      }
      let quickButtonConfig = b.quickButtonConfig;
      if (typeof quickButtonConfig === 'string') {
        try { quickButtonConfig = JSON.parse(quickButtonConfig); } catch { quickButtonConfig = null; }
      }
      let relatedBooks = b.relatedBooks;
      if (typeof relatedBooks === 'string') {
        try { relatedBooks = JSON.parse(relatedBooks); } catch { relatedBooks = null; }
      }
      return { ...b, batchQaProgress, processingStats, tabConfig, quickButtonConfig, relatedBooks, hasSplitting: splittingBookIds.has(b.id) };
    });
  }),

  /** 取得單本書詳情（含章節） */
  getById: adminProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    const chapters = await db2
      .select()
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.id))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

    // 用 storageGet 取得完整 CloudFront URL（pdfUrl 資料庫存的是截斷的 base URL）
    let resolvedPdfUrl = '';
    // 如果 pdfKey 包含 '/'（有路徑前綴），才用 storageGet；否則直接用 pdfUrl（舊格式的 temp key 沒有路徑）
    if (book.pdfKey && book.pdfKey.includes('/')) {
      try { const { url } = await storageGet(book.pdfKey); resolvedPdfUrl = url; } catch { resolvedPdfUrl = book.pdfUrl ? encodePdfUrl(book.pdfUrl) : ''; }
    } else if (book.pdfUrl) { resolvedPdfUrl = encodePdfUrl(book.pdfUrl); }

    // 為子節加入文字預覽（第一頁前60字）
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    const extractedText = book.extractedText || "";
    const chaptersWithPreview = chapters.map(ch => {
      let preview = "";
      if (ch.parentChapterId && pageIndex && extractedText && ch.startPage) {
        const pageEntry = pageIndex.find(p => p.page === ch.startPage)
          || pageIndex.find(p => p.page >= ch.startPage);
        if (pageEntry) {
          const rawText = extractedText.slice(pageEntry.startChar, pageEntry.startChar + 300);
          preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 60);
        }
      }
      return { ...ch, preview };
    });
    // debug: log first chapter's accessType
    if (chaptersWithPreview.length > 0) console.log('[getById] first chapter accessType:', chaptersWithPreview[0]?.accessType, 'id:', chaptersWithPreview[0]?.id);
    return { book: { ...book, pdfUrl: resolvedPdfUrl }, chapters: chaptersWithPreview };
  }),

  /** 上傳書本 PDF 或 Word */
  upload: adminProcedure.input(z.object({
    title: z.string().min(1),
    author: z.string().optional(),
    description: z.string().optional(),
    pdfBase64: z.string(),
    fileName: z.string(),
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    contentType: z.enum(["book", "handout"]).optional(), // 內容類型
    categoryId: z.number().optional(), // 分類 ID
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const fileBuffer = Buffer.from(input.pdfBase64, "base64");
    const isWord = input.fileName.toLowerCase().endsWith('.docx') || input.fileName.toLowerCase().endsWith('.doc');

    if (isWord) {
      // Word 檔案：用 mammoth 提取文字，直接建立書本記錄
      console.log(`[upload] Word 檔案偵測到，使用 mammoth 提取文字: ${input.fileName}`);
      let extractedText = '';
      try {
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer: fileBuffer });
        extractedText = result.value || '';
        console.log(`[upload] mammoth 提取成功，字數: ${extractedText.length}`);
      } catch (wordErr: any) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Word 文字提取失敗: ${wordErr.message}` });
      }

      // 上傳 Word 檔到 S3（將檔名轉換為 ASCII 安全格式）
      const wordKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(input.fileName)}`;
      const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const { url: wordUrl } = await storagePut(wordKey, fileBuffer, wordMime);

      // 上傳封面（如果有）
      let coverImageUrl: string | undefined;
      if (input.coverBase64 && input.coverFileName) {
        const coverBuffer = Buffer.from(input.coverBase64, "base64");
        const coverKey = `smart-books/covers/${Date.now()}-${input.coverFileName}`;
        const { url } = await storagePut(coverKey, coverBuffer, "image/jpeg");
        coverImageUrl = url;
      }

      // 估算頁數（每 2000 字約 1 頁）
      const estimatedPages = Math.max(1, Math.ceil(extractedText.length / 2000));

      // 建立書本記錄（Word 直接標記為 ready）
      const [result] = await db2.insert(smartBooks).values({
        title: input.title,
        author: input.author,
        description: input.description,
        pdfUrl: wordUrl, // 儲存 Word 檔 URL
        pdfKey: wordKey,
        coverImageUrl,
        extractedText,
        totalPages: estimatedPages,
        processingStatus: "ready",
        processingStep: `Word 檔處理完成：${estimatedPages} 頁（估算）`,
        createdBy: ctx.user.id,
        contentType: input.contentType ?? "book",
        categoryId: input.categoryId ?? null,
      });

      const bookId = (result as any).insertId;

      // 背景自動建立第一個章節（全文）
      setImmediate(async () => {
        try {
          await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: 1,
            title: input.title,
            startPage: 1,
            endPage: estimatedPages,
            sortOrder: 0,
          });
          console.log(`[upload] Word 書本 ${bookId} 預設章節建立完成`);
        } catch (e) {
          console.error(`[upload] Word 書本章節建立失敗:`, e);
        }
      });

      return { success: true, bookId };
    }

    // PDF 檔案：原有流程
    const pdfBuffer = fileBuffer;
    // 將檔名轉換為 ASCII 安全格式（避免 CloudFront URL 包含中文字符回傳 403）
    const pdfKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(input.fileName)}`;
    const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, "application/pdf");

    // 上傳封面（如果有）
    let coverImageUrl: string | undefined;
    if (input.coverBase64 && input.coverFileName) {
      const coverBuffer = Buffer.from(input.coverBase64, "base64");
      const coverKey = `smart-books/covers/${Date.now()}-${input.coverFileName}`;
      const { url } = await storagePut(coverKey, coverBuffer, "image/jpeg");
      coverImageUrl = url;
    }

    // 儲存暫存 PDF 供背景處理
    const tmpPath = path.join(os.tmpdir(), `smartbook-${Date.now()}.pdf`);
    fs.writeFileSync(tmpPath, pdfBuffer);

    // 建立書本記錄
    const [result] = await db2.insert(smartBooks).values({
      title: input.title,
      author: input.author,
      description: input.description,
      pdfUrl,
      pdfKey,
      coverImageUrl,
      processingStatus: "pending",
      processingStep: "等待處理...",
      createdBy: ctx.user.id,
      contentType: input.contentType ?? "book",
      categoryId: input.categoryId ?? null,
    });

    const bookId = (result as any).insertId;

    // 背景處理（不等待）
    processBookAsync(bookId, tmpPath).catch(console.error);

    return { success: true, bookId };
  }),

  createPdfBookWithoutAi: adminProcedure.input(z.object({
    title: z.string().min(1),
    author: z.string().optional(),
    description: z.string().optional(),
    pdfUrl: z.string().min(1),
    tempKey: z.string().optional(),
    fileName: z.string().min(1),
    totalPages: z.number().optional(),
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    contentType: z.enum(["book", "handout"]).optional(), // 內容類型
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    let coverImageUrl: string | undefined;
    if (input.coverBase64 && input.coverFileName) {
      const coverBuffer = Buffer.from(input.coverBase64, "base64");
      const coverKey = `smart-books/covers/${Date.now()}-${sanitizeFilenameForS3(input.coverFileName)}`;
      const { url } = await storagePut(coverKey, coverBuffer, "image/jpeg");
      coverImageUrl = url;
    }

    const [result] = await db2.insert(smartBooks).values({
      title: input.title.trim(),
      author: input.author,
      description: input.description,
      pdfUrl: input.pdfUrl,
      pdfKey: input.tempKey || `smart-books/temp/${sanitizeFilenameForS3(input.fileName)}`,
      coverImageUrl,
      totalPages: input.totalPages ?? 0,
      processingStatus: "processing",
      processingStep: "📄 PDF 已上傳，準備拆頁中...",
      createdBy: ctx.user.id,
      contentType: input.contentType ?? "book",
    });

    const bookId = (result as any).insertId;
    // 背景自動拆頁（不等待，讓前端立即收到回應）
    setImmediate(() => {
      splitBookPagesAsync(bookId).catch(e => console.error('[createPdfBookWithoutAi] 自動拆頁失敗:', e));
    });

    return { success: true, bookId };
  }),

  /** 更新書本設定 */
  update: adminProcedure.input(z.object({
    id: z.number(),
    title: z.string().optional(),
    author: z.string().optional(),
    description: z.string().optional(),
    isPublic: z.boolean().optional(),
    requireVerification: z.boolean().optional(),
    verificationMode: z.enum(["ai_quiz", "purchase_link", "both"]).optional(),
    purchaseUrl: z.string().optional(),
    verificationValidDays: z.number().optional(),
    pageOffset: z.number().optional(),
    hasPageNumbers: z.boolean().optional(),
    bypassPassword: z.string().nullable().optional(), // null 表示清除密碼
    language: z.enum(["zh", "en"]).optional(), // 書本語言
    purchaseGiftCredits: z.number().min(0).max(9999).optional(), // 購書憑證贈點數
    contentType: z.enum(["book", "handout"]).optional(), // 內容類型
    memberJoinUrl: z.string().optional(), // 講義用：加入會員連結
    teacherBio: z.string().optional(), // 老師介紹
    mdSharedSearch: z.boolean().optional(), // MD 共用搜尋
    useMdText: z.boolean().optional(), // MD 模式開關：true=優先用 MD 全文切割，false=直接 AI 視覺辨識
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    clearCover: z.boolean().optional(), // true = 刪除封面
    relatedBooks: z.array(z.object({
      bookId: z.number(),
      relationType: z.enum(['textbook', 'quiz', 'volume_up', 'volume_down']),
    })).optional(), // 關聯書本設定
    quickButtonConfig: z.object({
      showSummary: z.boolean().optional(),
      showExample: z.boolean().optional(),
      showChapterQuiz: z.boolean().optional(),
      showKeywordSearch: z.boolean().optional(),
      showSolveQuestion: z.boolean().optional(),
      showSuggestedQuestions: z.boolean().optional(), // 智能推薦問題開關
      showLessonPoints: z.boolean().optional(), // 知識點整理開關
    }).optional(), // 快捷按鈕開關設定
    tabConfig: z.object({
      showBook: z.boolean().optional(),
      showVideo: z.boolean().optional(),
      showQuiz: z.boolean().optional(),
      showNote: z.boolean().optional(),
      showHandwriting: z.boolean().optional(),
      showPractice: z.boolean().optional(),
    }).optional(), // 功能頁籤開關設定
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const { id, coverBase64, coverFileName, ...updates } = input;
    const updateData: any = {};
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.author !== undefined) updateData.author = updates.author;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.isPublic !== undefined) updateData.isPublic = updates.isPublic ? 1 : 0;
    if (updates.requireVerification !== undefined) updateData.requireVerification = updates.requireVerification ? 1 : 0;
    if (updates.verificationMode !== undefined) updateData.verificationMode = updates.verificationMode;
    if (updates.purchaseUrl !== undefined) updateData.purchaseUrl = updates.purchaseUrl;
    if (updates.verificationValidDays !== undefined) updateData.verificationValidDays = updates.verificationValidDays;
    if (updates.pageOffset !== undefined) updateData.pageOffset = updates.pageOffset;
    if (updates.hasPageNumbers !== undefined) updateData.hasPageNumbers = updates.hasPageNumbers ? 1 : 0;
    if (updates.bypassPassword !== undefined) updateData.bypassPassword = updates.bypassPassword || null; // 空字串視為 null
    if (updates.language !== undefined) updateData.language = updates.language;
    if (updates.purchaseGiftCredits !== undefined) updateData.purchaseGiftCredits = updates.purchaseGiftCredits;
    if (updates.contentType !== undefined) updateData.contentType = updates.contentType;
    if (updates.memberJoinUrl !== undefined) updateData.memberJoinUrl = updates.memberJoinUrl || null;
    if (updates.teacherBio !== undefined) updateData.teacherBio = updates.teacherBio || null;
    if (updates.mdSharedSearch !== undefined) updateData.mdSharedSearch = updates.mdSharedSearch ? 1 : 0;
    if (updates.useMdText !== undefined) updateData.useMdText = updates.useMdText ? 1 : 0;
    if (updates.relatedBooks !== undefined) updateData.relatedBooks = updates.relatedBooks; // json 欄位，Drizzle 自動序列化
    if (updates.quickButtonConfig !== undefined) updateData.quickButtonConfig = updates.quickButtonConfig; // json 欄位，Drizzle 自動序列化
    if (updates.tabConfig !== undefined) updateData.tabConfig = updates.tabConfig; // json 欄位，Drizzle 自動序列化

    // 如果要清除封面
    if (input.clearCover) {
      updateData.coverImageUrl = null;
    }

    // 如果有新封面圖片，上傳到 S3
    if (coverBase64 && coverFileName) {
      const { storagePut } = await import("../storage");
      const coverBuffer = Buffer.from(coverBase64, "base64");
      const ext = coverFileName.split(".").pop() || "jpg";
      const mimeType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
      const fileKey = `smart-books/covers/${id}-cover-${Date.now()}.${ext}`;
      const { url } = await storagePut(fileKey, coverBuffer, mimeType);
      updateData.coverImageUrl = url;
    }

    // 如果更新了 pageOffset，需要同步調整所有章節的 startPage/endPage
    if (updates.pageOffset !== undefined) {
      // 取得舊的 pageOffset
      const [oldBook] = await db2.select({ pageOffset: smartBooks.pageOffset }).from(smartBooks).where(eq(smartBooks.id, id));
      const oldOffset = oldBook?.pageOffset || 0;
      const newOffset = updates.pageOffset;
      const diff = newOffset - oldOffset; // 差值：正數表示新偏移更大

      if (diff !== 0) {
        // 取得所有章節
        const chapters = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, id));
        // 批次更新每個章節的頁碼（加上差值）
        for (const ch of chapters) {
          await db2.update(smartBookChapters)
            .set({
              startPage: Math.max(1, (ch.startPage || 1) + diff),
              endPage: Math.max(1, (ch.endPage || 1) + diff),
            })
            .where(eq(smartBookChapters.id, ch.id));
        }
      }
    }

    await db2.update(smartBooks).set(updateData).where(eq(smartBooks.id, id));

    // 如果關閉 MD 模式，自動清除該書的所有頁面快取，避免舊快取導致顯示 MD 文字
    if (updates.useMdText === false) {
      await db2.delete(pageTextCache).where(eq(pageTextCache.bookId, id));
    }

    return { success: true };
  }),

  /** 刪除書本 */
  delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    await db2.delete(smartBookChapters).where(eq(smartBookChapters.bookId, input.id));
    await db2.delete(smartBookVerifications).where(eq(smartBookVerifications.bookId, input.id));
    await db2.delete(smartBookConversations).where(eq(smartBookConversations.bookId, input.id));
    await db2.delete(smartBookProgress).where(eq(smartBookProgress.bookId, input.id));
    await db2.delete(smartBooks).where(eq(smartBooks.id, input.id));
    return { success: true };
  }),

  /** 更新章節（管理員手動調整） */
  updateChapter: adminProcedure.input(z.object({
    id: z.number(),
    title: z.string().optional(),
    startPage: z.number().optional(),
    endPage: z.number().optional(),
    isEnabled: z.boolean().optional(),
    accessType: z.enum(['free', 'points', 'paid']).optional(),
    pointsRequired: z.number().min(0).optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const { id, isEnabled, accessType, pointsRequired, title, startPage, endPage } = input;
    const updates: Record<string, any> = {};
    if (title !== undefined) updates.title = title;
    if (startPage !== undefined) updates.startPage = startPage;
    if (endPage !== undefined) updates.endPage = endPage;
    if (isEnabled !== undefined) updates.isEnabled = isEnabled ? 1 : 0;
    if (accessType !== undefined) updates.accessType = accessType;
    if (pointsRequired !== undefined) updates.pointsRequired = pointsRequired;
    if (Object.keys(updates).length === 0) return { success: true };
    console.log('[updateChapter] id:', id, 'updates:', JSON.stringify(updates));
    await db2.update(smartBookChapters).set(updates).where(eq(smartBookChapters.id, id));
    // verify update
    const [verified] = await db2.select({ accessType: smartBookChapters.accessType, pointsRequired: smartBookChapters.pointsRequired }).from(smartBookChapters).where(eq(smartBookChapters.id, id));
    console.log('[updateChapter] verified:', JSON.stringify(verified));
    console.log('[updateChapter] done');
    return { success: true };
  }),

  /** 一鍵清除節名稱中多餘的章號前綴（如「第一章 第一節 XXX」→「第一節 XXX」）*/
  fixSectionTitlePrefixes: adminProcedure.input(z.object({
    bookId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    // 取得所有節（有 parentChapterId 的章節）
    const sections = await db2.select().from(smartBookChapters)
      .where(and(
        eq(smartBookChapters.bookId, input.bookId),
        isNotNull(smartBookChapters.parentChapterId)
      ));
    let fixedCount = 0;
    for (const sec of sections) {
      if (!sec.title) continue;
      // 移除「第X章/部/篇/編 」前綴（中文數字或阿拉伯數字）
      const fixed = sec.title.replace(/^第[零〇一二三四五六七八九十百\d]+[章部篇編]\s*/, '').trim();
      if (fixed !== sec.title) {
        await db2.update(smartBookChapters)
          .set({ title: fixed })
          .where(eq(smartBookChapters.id, sec.id));
        fixedCount++;
      }
    }
    return { success: true, fixedCount };
  }),

  /** 批次更新章節順序 */
  reorderChapters: adminProcedure.input(z.object({
    bookId: z.number(),
    orders: z.array(z.object({ id: z.number(), sortOrder: z.number(), chapterNumber: z.number(), startPage: z.number().optional(), endPage: z.number().optional() })),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    console.log('[reorderChapters] bookId:', input.bookId, 'orders:', JSON.stringify(input.orders));
    for (const item of input.orders) {
      const updateFields: Record<string, any> = { sortOrder: item.sortOrder, chapterNumber: item.chapterNumber };
      if (item.startPage !== undefined) updateFields.startPage = item.startPage;
      if (item.endPage !== undefined) updateFields.endPage = item.endPage;
      console.log('[reorderChapters] updating id:', item.id, 'fields:', JSON.stringify(updateFields));
      await db2.update(smartBookChapters)
        .set(updateFields)
        .where(and(eq(smartBookChapters.id, item.id), eq(smartBookChapters.bookId, input.bookId)));
    }
    return { success: true };
  }),

  /** 批次書本排序（類科內書本順序） */
  reorderBooks: adminProcedure.input(z.object({
    orders: z.array(z.object({ id: z.number(), sortOrder: z.number() })),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    for (const item of input.orders) {
      await db2.update(smartBooks)
        .set({ sortOrder: item.sortOrder })
        .where(eq(smartBooks.id, item.id));
    }
    return { success: true };
  }),

  /** 調整書本所有章節頁碼（以 delta 偏移），用於對齊書本印刷頁碼 */
  adjustChapterPages: adminProcedure.input(z.object({
    bookId: z.number(),
    delta: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const { bookId, delta } = input;
    // 同步更新書本的 pageOffset
    const [book] = await db2.select({ pageOffset: smartBooks.pageOffset }).from(smartBooks).where(eq(smartBooks.id, bookId));
    const newOffset = (book?.pageOffset || 0) + delta;
    await db2.update(smartBooks).set({ pageOffset: newOffset }).where(eq(smartBooks.id, bookId));
    // 更新所有章節頁碼
    const chapters = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, bookId));
    for (const ch of chapters) {
      await db2.update(smartBookChapters)
        .set({
          startPage: Math.max(1, (ch.startPage || 1) + delta),
          endPage: Math.max(1, (ch.endPage || 1) + delta),
        })
        .where(eq(smartBookChapters.id, ch.id));
    }
    return { success: true, affected: chapters.length, newOffset };
  }),

  /** 新增章節 */
  addChapter: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterNumber: z.number(),
    title: z.string(),
    startPage: z.number(),
    endPage: z.number().optional().nullable(),
    parentChapterId: z.number().optional().nullable(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得目前最大 sortOrder
    const existing = await db2
      .select({ sortOrder: smartBookChapters.sortOrder })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(desc(smartBookChapters.sortOrder))
      .limit(1);

    const sortOrder = (existing[0]?.sortOrder ?? -1) + 1;

    const [result] = await db2.insert(smartBookChapters).values({
      ...input,
      sortOrder,
    });
    return { success: true, id: (result as any).insertId };
  }),

  /** 匯入本地端拆解好的章節 JSON */
  importChapters: adminProcedure.input(z.object({
    bookId: z.number(),
    replaceExisting: z.boolean().optional().default(true),
    chapters: z.array(z.object({
      chapterNumber: z.number().optional(),
      title: z.string().min(1),
      startPage: z.number().min(0),
      endPage: z.number().min(0).optional(),
      summary: z.string().optional().nullable(),
      sortOrder: z.number().optional(),
      tocCode: z.string().optional().nullable(),
      isEnabled: z.boolean().optional(),
      sections: z.array(z.object({
        sectionNumber: z.number().optional(),
        title: z.string().min(1),
        startPage: z.number().min(0).optional(),
        endPage: z.number().min(0).optional(),
        summary: z.string().optional().nullable(),
        sortOrder: z.number().optional(),
        tocCode: z.string().optional().nullable(),
        isEnabled: z.boolean().optional(),
      })).optional(),
    })).min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select({ id: smartBooks.id, totalPages: smartBooks.totalPages })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId))
      .limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到智能書本" });

    if (input.replaceExisting) {
      await db2.delete(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));
    }

    const existing = input.replaceExisting ? [] : await db2
      .select({ sortOrder: smartBookChapters.sortOrder })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(desc(smartBookChapters.sortOrder))
      .limit(1);
    let nextSortOrder = input.replaceExisting ? 0 : (existing[0]?.sortOrder ?? -1) + 1;
    let inserted = 0;

    const normalizedChapters = input.chapters.map((chapter, index, all) => {
      const nextStart = all[index + 1]?.startPage;
      const endPage = chapter.startPage > 0
        ? (chapter.endPage ?? (nextStart && nextStart > 0 ? nextStart - 1 : (book.totalPages || chapter.startPage)))
        : 0;
      return {
        ...chapter,
        chapterNumber: chapter.chapterNumber ?? index + 1,
        endPage: chapter.startPage > 0 ? Math.max(chapter.startPage, endPage) : 0,
        sortOrder: chapter.sortOrder ?? index,
      };
    });

    for (const chapter of normalizedChapters) {
      const [chapterResult] = await db2.insert(smartBookChapters).values({
        bookId: input.bookId,
        chapterNumber: chapter.chapterNumber,
        title: chapter.title.trim(),
        startPage: chapter.startPage,
        endPage: chapter.endPage,
        sortOrder: nextSortOrder++,
        parentChapterId: null,
        tocCode: chapter.tocCode ?? null,
        isEnabled: chapter.isEnabled === false ? 0 : 1,
      });
      inserted++;
      const parentChapterId = (chapterResult as any).insertId;

      for (let sectionIndex = 0; sectionIndex < (chapter.sections ?? []).length; sectionIndex++) {
        const section = chapter.sections![sectionIndex];
        const nextSectionStart = chapter.sections![sectionIndex + 1]?.startPage;
        const sectionStart = section.startPage ?? chapter.startPage;
        const sectionEnd = sectionStart > 0
          ? (section.endPage ?? (nextSectionStart && nextSectionStart > 0 ? nextSectionStart - 1 : chapter.endPage))
          : 0;
        await db2.insert(smartBookChapters).values({
          bookId: input.bookId,
          chapterNumber: section.sectionNumber ?? sectionIndex + 1,
          title: section.title.trim(),
          startPage: sectionStart,
          endPage: sectionStart > 0 ? Math.max(sectionStart, sectionEnd) : 0,
          sortOrder: nextSortOrder++,
          parentChapterId,
          tocCode: section.tocCode ?? null,
          isEnabled: section.isEnabled === false ? 0 : 1,
        });
        inserted++;
      }
    }

    await db2.update(smartBooks).set({
      processingStatus: "ready",
      processingStep: `已匯入 ${inserted} 個章節/小節`,
    }).where(eq(smartBooks.id, input.bookId));

    return { success: true, imported: inserted };
  }),

  /** 匯入本地端已拆解的 Smart Book 套件：章節 + 每頁 TXT/MD */
  importLocalPackage: adminProcedure.input(z.object({
    bookId: z.number(),
    replaceExistingChapters: z.boolean().optional().default(false),
    replacePageCache: z.boolean().optional().default(true),
    suppressImportToast: z.boolean().optional().default(false),
    chapters: z.array(localChapterImportSchema).optional().default([]),
    pages: z.array(z.object({
      page: z.number().min(1),
      text: z.string().optional().default(""),
      markdown: z.string().optional().default(""),
    })).optional().default([]),
    preparedChapterAids: z.array(z.object({
      chapterNumber: z.number().optional(),
      title: z.string().optional(),
      startPage: z.number().optional(),
      endPage: z.number().optional(),
      summary: z.string().optional(),
      exam_points: z.string().optional(),
      common_mistakes: z.string().optional(),
      source: z.string().optional(),
      model: z.string().optional(),
      generatedAt: z.number().optional(),
    })).optional().default([]),
    preparedLessonPoints: z.array(z.object({
      chapterNumber: z.number().optional(),
      title: z.string().optional(),
      startPage: z.number().optional(),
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
    })).optional().default([]),
    replaceLessonPoints: z.boolean().optional().default(false),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select({ id: smartBooks.id, totalPages: smartBooks.totalPages })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId))
      .limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "找不到智能書本" });
    if (input.chapters.length === 0 && input.pages.length === 0 && input.preparedChapterAids.length === 0 && input.preparedLessonPoints.length === 0) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "JSON 需包含 chapters、pages、preparedChapterAids 或 preparedLessonPoints" });
    }

    let importedChapters = 0;
    const preparedAidByKey = new Map<string, typeof input.preparedChapterAids[number]>();
    for (const aid of input.preparedChapterAids) {
      const key = `${aid.chapterNumber ?? ""}|${aid.startPage ?? ""}|${(aid.title ?? "").trim()}`;
      preparedAidByKey.set(key, aid);
      if (aid.title) preparedAidByKey.set(`title|${aid.title.trim()}`, aid);
      if (aid.chapterNumber) preparedAidByKey.set(`chapter|${aid.chapterNumber}`, aid);
    }
    const findPreparedAid = (chapter: { chapterNumber?: number; startPage: number; title: string }) => {
      return preparedAidByKey.get(`${chapter.chapterNumber ?? ""}|${chapter.startPage ?? ""}|${chapter.title.trim()}`)
        ?? preparedAidByKey.get(`title|${chapter.title.trim()}`)
        ?? (chapter.chapterNumber ? preparedAidByKey.get(`chapter|${chapter.chapterNumber}`) : undefined);
    };
    const importedPreparedAids: Array<{ page: number; summary?: string; examPoints?: string; commonMistakes?: string }> = [];

    if (input.chapters.length > 0) {
      if (input.replaceExistingChapters) {
        await db2.delete(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));
      }
      const existing = input.replaceExistingChapters ? [] : await db2
        .select({ sortOrder: smartBookChapters.sortOrder })
        .from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(desc(smartBookChapters.sortOrder))
        .limit(1);
      let nextSortOrder = input.replaceExistingChapters ? 0 : (existing[0]?.sortOrder ?? -1) + 1;
      const normalizeImportedNode = (node: any, index: number, siblings: any[]) => {
        const nextStart = siblings[index + 1]?.startPage;
        const endPage = node.startPage > 0
          ? (node.endPage ?? (nextStart && nextStart > 0 ? nextStart - 1 : (book.totalPages || node.startPage)))
          : 0;
        return {
          ...node,
          chapterNumber: node.chapterNumber ?? node.sectionNumber ?? index + 1,
          endPage: node.startPage > 0 ? Math.max(node.startPage, endPage) : 0,
        };
      };

      const insertChapterNode = async (node: any, index: number, siblings: any[], parentChapterId: number | null): Promise<void> => {
        const chapter = normalizeImportedNode(node, index, siblings);
        const preparedAid = parentChapterId == null ? findPreparedAid(chapter) : undefined;
        const [chapterResult] = await db2.insert(smartBookChapters).values({
          bookId: input.bookId,
          chapterNumber: chapter.chapterNumber,
          title: chapter.title.trim(),
          startPage: chapter.startPage,
          endPage: chapter.endPage,
          summary: chapter.summary ?? preparedAid?.summary ?? null,
          sortOrder: nextSortOrder++,
          parentChapterId,
          tocCode: chapter.tocCode ?? null,
          isEnabled: chapter.isEnabled === false ? 0 : 1,
        });
        importedChapters++;
        const currentChapterId = (chapterResult as any).insertId;
        if (preparedAid && chapter.startPage > 0) {
          importedPreparedAids.push({
            page: chapter.startPage,
            summary: preparedAid.summary,
            examPoints: preparedAid.exam_points,
            commonMistakes: preparedAid.common_mistakes,
          });
        }

        const childSections = chapter.sections ?? [];
        for (let sectionIndex = 0; sectionIndex < childSections.length; sectionIndex++) {
          await insertChapterNode(childSections[sectionIndex], sectionIndex, childSections, currentChapterId);
        }
      };

      // 排序頂層章節：優先用 sortOrder（JSON 中明確指定的順序），其次 chapterNumber，最後才用 startPage
      // 這樣可正確處理多冊合訂本（各冊 startPage 都從 1 開始，但 sortOrder 是全書連續的）
      const chapterSortKey = (ch: any): number => {
        if (ch.sortOrder !== undefined && ch.sortOrder !== null) return ch.sortOrder;
        if (ch.chapterNumber !== undefined && ch.chapterNumber !== null) return ch.chapterNumber * 100000;
        const p = ch.startPage ?? 0;
        return p === 0 ? 9999999 : p * 100000;
      };
      const sortedChapters = [...input.chapters].sort((a, b) => chapterSortKey(a) - chapterSortKey(b));
      // 對每個章節的子節也依 sortOrder / sectionNumber / startPage 排序
      for (const chapter of sortedChapters) {
        if ((chapter as any).sections && Array.isArray((chapter as any).sections)) {
          (chapter as any).sections = [...(chapter as any).sections].sort((a: any, b: any) => {
            const aKey = a.sortOrder !== undefined ? a.sortOrder
              : a.sectionNumber !== undefined ? a.sectionNumber * 100000
              : (a.startPage ?? 9999999);
            const bKey = b.sortOrder !== undefined ? b.sortOrder
              : b.sectionNumber !== undefined ? b.sectionNumber * 100000
              : (b.startPage ?? 9999999);
            return aKey - bKey;
          });
        }
      }
      for (let chapterIndex = 0; chapterIndex < sortedChapters.length; chapterIndex++) {
        await insertChapterNode(sortedChapters[chapterIndex], chapterIndex, sortedChapters, null);
      }
    }

    let importedPreparedAidCaches = 0;
    if (input.preparedChapterAids.length > 0 && input.chapters.length === 0) {
      const existingChapters = await db2.select({
        id: smartBookChapters.id,
        chapterNumber: smartBookChapters.chapterNumber,
        title: smartBookChapters.title,
        startPage: smartBookChapters.startPage,
      }).from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));
      const byTitle = new Map(existingChapters.map(ch => [(ch.title || "").trim(), ch]));
      const byNumber = new Map(existingChapters.map(ch => [ch.chapterNumber, ch]));
      for (const aid of input.preparedChapterAids) {
        const matched = (aid.title ? byTitle.get(aid.title.trim()) : undefined)
          ?? (aid.chapterNumber ? byNumber.get(aid.chapterNumber) : undefined);
        const page = (aid.startPage && aid.startPage > 0) ? aid.startPage : (matched?.startPage ?? 0);
        if (page > 0) {
          importedPreparedAids.push({
            page,
            summary: aid.summary,
            examPoints: aid.exam_points,
            commonMistakes: aid.common_mistakes,
          });
        }
      }
    }
    if (importedPreparedAids.length > 0) {
      const now = Date.now();
      for (const aid of importedPreparedAids) {
        const cacheItems = [
          { type: "summary", content: aid.summary },
          { type: "exam_points", content: aid.examPoints },
          { type: "example", content: aid.commonMistakes },
        ].filter(item => item.content?.trim());
        for (const item of cacheItems) {
          await db2.insert(pageAiResponseCache).values({
            bookId: input.bookId,
            page: aid.page,
            questionType: item.type,
            response: item.content!.trim(),
            hitCount: 0,
            createdAt: now,
            updatedAt: now,
          }).onDuplicateKeyUpdate({ set: { response: item.content!.trim(), updatedAt: now } });
          importedPreparedAidCaches++;
        }
      }
    }

    const sortedPages = [...input.pages]
      .filter(page => page.text.trim() || page.markdown.trim())
      .sort((a, b) => a.page - b.page);
    let importedPages = 0;
    if (sortedPages.length > 0) {
      const existingPageIndex = Array.isArray(book.pageIndex) ? book.pageIndex : [];
      let fullText = input.replacePageCache ? "" : (book.extractedText || "");
      const pageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }> = input.replacePageCache
        ? []
        : existingPageIndex
            .map((item: any) => ({
              page: Number(item?.page || 0),
              startChar: Number(item?.startChar || 0),
              endChar: Number(item?.endChar || 0),
              text: String(item?.text || ""),
            }))
            .filter((item) => item.page > 0);
      const incomingPages = new Set(sortedPages.map(page => page.page));
      const retainedPageIndex = pageIndex.filter(item => !incomingPages.has(item.page));
      if (!input.replacePageCache && retainedPageIndex.length !== pageIndex.length) {
        pageIndex.splice(0, pageIndex.length, ...retainedPageIndex);
      }
      if (fullText && !fullText.endsWith("\n")) fullText += "\n";
      for (const page of sortedPages) {
        const rawText = (page.text || page.markdown || "").trim();
        if (!rawText) continue;
        const startChar = fullText.length;
        fullText += rawText + "\n";
        const endChar = fullText.length;
        pageIndex.push({ page: page.page, startChar, endChar, text: rawText.slice(0, 200) });
      }

      if (input.replacePageCache) {
        await db2.delete(pageTextCache).where(eq(pageTextCache.bookId, input.bookId));
      } else {
        await db2.delete(pageTextCache).where(and(
          eq(pageTextCache.bookId, input.bookId),
          inArray(pageTextCache.page, sortedPages.map(page => page.page))
        ));
      }
      const now = Date.now();
      for (const page of sortedPages) {
        const rawText = (page.text || page.markdown || "").trim();
        const markdown = (page.markdown || "").trim();
        if (!rawText && !markdown) continue;
        await db2.insert(pageTextCache).values({
          bookId: input.bookId,
          page: page.page,
          text: rawText || markdown,
          fetchCount: 0,
          createdAt: now,
          updatedAt: now,
        });
        if (rawText) {
          await db2.insert(pageAiResponseCache).values({
            bookId: input.bookId,
            page: page.page,
            questionType: "page_raw_text",
            response: rawText,
            hitCount: 0,
            createdAt: now,
            updatedAt: now,
          }).onDuplicateKeyUpdate({ set: { response: rawText, updatedAt: now } });
        }
        if (markdown) {
          await db2.insert(pageAiResponseCache).values({
            bookId: input.bookId,
            page: page.page,
            questionType: "page_markdown",
            response: markdown,
            hitCount: 0,
            createdAt: now,
            updatedAt: now,
          }).onDuplicateKeyUpdate({ set: { response: markdown, updatedAt: now } });
        }
        importedPages++;
      }

      await db2.update(smartBooks).set({
        extractedText: fullText,
        pageIndex: pageIndex.sort((a, b) => a.page - b.page) as any,
        totalPages: Math.max(book.totalPages || 0, ...pageIndex.map(page => page.page), ...sortedPages.map(page => page.page)),
      }).where(eq(smartBooks.id, input.bookId));
    }

    // 處理 preparedLessonPoints（知識點匯入）
    let importedLessonPoints = 0;
    const lessonPointsNotFound: string[] = [];
    if (input.preparedLessonPoints.length > 0) {
      // 取得書本所有章節，建立 startPage / title 索引
      const allChapters = await db2.select({
        id: smartBookChapters.id,
        chapterNumber: smartBookChapters.chapterNumber,
        title: smartBookChapters.title,
        startPage: smartBookChapters.startPage,
        parentChapterId: smartBookChapters.parentChapterId,
      }).from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId));

      // 建立 startPage 索引（同 startPage 優先選子節）
      const byStartPage = new Map<number, typeof allChapters[0]>();
      for (const ch of allChapters) {
        if (ch.startPage == null) continue;
        const existing = byStartPage.get(ch.startPage);
        if (!existing) {
          byStartPage.set(ch.startPage, ch);
        } else if (ch.parentChapterId !== null && existing.parentChapterId === null) {
          byStartPage.set(ch.startPage, ch);
        }
      }
      const byTitle = new Map(allChapters.map(ch => [(ch.title || '').trim(), ch]));
      const byTitleNormalized = new Map(
        allChapters.map(ch => [
          (ch.title || '').trim().replace(/^第[零一二三四五六七八九十百千\d]+[章節篇]\s*/, '').trim(),
          ch
        ])
      );

      const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');

      for (const item of input.preparedLessonPoints) {
        const normalizedTitle = (item.title || '').trim().replace(/^第[零一二三四五六七八九十百千\d]+[章節篇]\s*/, '').trim();
        const matched = (item.startPage ? byStartPage.get(item.startPage) : undefined)
          ?? (item.title ? byTitle.get(item.title.trim()) : undefined)
          ?? (normalizedTitle ? byTitleNormalized.get(normalizedTitle) : undefined);

        if (!matched) {
          lessonPointsNotFound.push(item.title ?? `chapterNumber=${item.chapterNumber}`);
          continue;
        }

        // 若 replaceLessonPoints，先刪除該章節知識點
        if (input.replaceLessonPoints) {
          await db2.delete(lessonPoints).where(
            and(eq(lessonPoints.bookId, input.bookId), eq(lessonPoints.chapterId, matched.id))
          );
        }

        // 取得現有最大 sortOrder
        const existingPts = await db2.select({ sortOrder: lessonPoints.sortOrder })
          .from(lessonPoints)
          .where(eq(lessonPoints.chapterId, matched.id))
          .orderBy(asc(lessonPoints.sortOrder));
        const maxSort = existingPts.length > 0 ? Math.max(...existingPts.map(p => p.sortOrder)) + 1 : 0;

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
            isPublished: 0,
          });
          importedLessonPoints++;
        }
      }
    }

    await db2.update(smartBooks).set({
      processingStatus: "ready",
      processingStep: `已匯入本地套件：${importedChapters} 個章節/小節，${importedPages} 頁原文${importedLessonPoints > 0 ? `，${importedLessonPoints} 個知識點` : ''}`,
    }).where(eq(smartBooks.id, input.bookId));

    return { success: true, importedChapters, importedPages, importedPreparedAids: importedPreparedAidCaches, importedLessonPoints, lessonPointsNotFound };
  }),

  /** 刪除章節 */
  deleteChapter: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    await db2.delete(smartBookChapters).where(eq(smartBookChapters.id, input.id));
    return { success: true };
  }),

  /** 批次更新章節存取類型（鎖定/解鎖） */
  batchUpdateChapters: adminProcedure.input(z.object({
    ids: z.array(z.number()).min(1),
    accessType: z.enum(['free', 'points', 'paid']).optional(),
    pointsRequired: z.number().min(0).optional(),
    isEnabled: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const updateData: Record<string, any> = {};
    if (input.accessType !== undefined) updateData.accessType = input.accessType;
    if (input.pointsRequired !== undefined) updateData.pointsRequired = input.pointsRequired;
    if (input.isEnabled !== undefined) updateData.isEnabled = input.isEnabled ? 1 : 0;
    if (Object.keys(updateData).length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "沒有提供要更新的欄位" });
    await db2.update(smartBookChapters).set(updateData).where(inArray(smartBookChapters.id, input.ids));
    return { success: true, updated: input.ids.length };
  }),

  /** 批次刪除節（子章節） */
  batchDeleteChapters: adminProcedure.input(z.object({
    ids: z.array(z.number()).min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookChapters).where(inArray(smartBookChapters.id, input.ids));
    return { success: true, deleted: input.ids.length };
  }),

  /** 重新處理書本（重新偵測章節，如果失敗則從 S3 重新下載 PDF） */
  reprocess: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    // 清除舊章節
    await db2.delete(smartBookChapters).where(eq(smartBookChapters.bookId, input.id));
    await db2.update(smartBooks).set({
      processingStatus: "processing",
      processingStep: "重新處理中...",
    }).where(eq(smartBooks.id, input.id));

    // 异步重新處理
    setImmediate(async () => {
      try {
        const [freshBook] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
        if (!freshBook) return;

        let extractedText = freshBook.extractedText || "";
        let pageIndex = (freshBook.pageIndex as any) || [];
        let totalPages = freshBook.totalPages || 0;
        let pdfToc = (freshBook.pdfToc as any) || [];

        // 如果書本尚未提取文字（失敗狀態），從 S3 重新下載 PDF 完整處理
        if (!extractedText || totalPages === 0) {
          console.log(`[reprocess] 書本 ${input.id} 尚未提取文字，從 S3 重新下載 PDF...`);
          await db2.update(smartBooks).set({
            processingStep: "從 S3 下載 PDF 中...",
          }).where(eq(smartBooks.id, input.id));

          // 下載 PDF（pdfKey 包含 '/' 表示是完整 S3 key，才用 storageGet；否則直接用 pdfUrl）
          let encodedPdfUrl = '';
          if (freshBook.pdfKey && freshBook.pdfKey.includes('/')) {
            try { const { url } = await storageGet(freshBook.pdfKey); encodedPdfUrl = url; } catch { encodedPdfUrl = encodePdfUrl(freshBook.pdfUrl || ''); }
          } else { encodedPdfUrl = encodePdfUrl(freshBook.pdfUrl || ''); }
          const response = await fetch(encodedPdfUrl);
          if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status} (url: ${encodedPdfUrl.slice(0, 120)})`);
          const pdfBuffer = Buffer.from(await response.arrayBuffer());

          // 儲存到暫存路徑（用安全的 ASCII 檔名）
          const tmpPath = path.join(os.tmpdir(), `smartbook-reprocess-${input.id}-${Date.now()}.pdf`);
          fs.writeFileSync(tmpPath, pdfBuffer);

          try {
            // 重新走完整處理流程
            await processBookAsync(input.id, tmpPath);
          } finally {
            // 清除暫存檔案
            try { fs.unlinkSync(tmpPath); } catch {}
          }
          return; // processBookAsync 已處理完成，不需繼續
        }

        console.log(`[reprocess] bookId=${input.id}, extractedText=${extractedText.length}字, pageIndex=${pageIndex.length}頁, pdfToc=${pdfToc.length}個書簽`);

        // 已有文字：只重新偵測章節
        await db2.update(smartBooks).set({
          processingStep: "AI 偵測章節中...",
        }).where(eq(smartBooks.id, input.id));

        const chapters = await detectChapters(extractedText, totalPages, pageIndex, undefined, 0, pdfToc);

        if (chapters.length > 0) {
          const parentIndexToDbId: Record<number, number> = {};
          for (let i = 0; i < chapters.length; i++) {
            const ch = chapters[i] as any;
            if (ch.parentIndex === undefined) {
              const [result] = await db2.insert(smartBookChapters).values({
                bookId: input.id,
                chapterNumber: ch.chapterNumber,
                title: ch.title,
                startPage: ch.startPage,
                endPage: ch.endPage,
                sortOrder: i,
              });
              const dbId = (result as any).insertId;
              if (dbId) parentIndexToDbId[i] = dbId;
            }
          }
          for (let i = 0; i < chapters.length; i++) {
            const ch = chapters[i] as any;
            if (ch.parentIndex !== undefined) {
              const parentDbId = parentIndexToDbId[ch.parentIndex];
              await db2.insert(smartBookChapters).values({
                bookId: input.id,
                chapterNumber: ch.chapterNumber,
                title: ch.title,
                startPage: ch.startPage,
                endPage: ch.endPage,
                sortOrder: i,
                parentChapterId: parentDbId || null,
              });
            }
          }
        }

        await db2.update(smartBooks).set({
          processingStatus: "ready",
          processingStep: `處理完成：${totalPages} 頁，${chapters.length} 個章節`,
        }).where(eq(smartBooks.id, input.id));

      } catch (error: any) {
        await db2.update(smartBooks).set({
          processingStatus: "failed",
          processingStep: `重新處理失敗：${error.message}`,
        }).where(eq(smartBooks.id, input.id));
      }
    });

    return { success: true };
  }),

  /**
   * 建立頁面索引：只提取 PDF 全文 + 建立 pageIndex，不清除章節
   * 用於 uploadWithOutline 建立書本後，讓「一鍵提取原文」可以正常運作
   */
  buildPageIndex: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    if (!book.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本沒有 PDF' });

    // 標記為處理中（不清除章節）
    await db2.update(smartBooks).set({
      processingStatus: 'processing',
      processingStep: '正在建立頁面索引...',
    }).where(eq(smartBooks.id, input.id));

    // 非同步執行，避免 Cloud Run 超時
    setImmediate(async () => {
      const tmpPath = path.join(os.tmpdir(), `smartbook-pageindex-${input.id}-${Date.now()}.pdf`);
      try {
        // 下載 PDF（用 storageGet 取得完整 CloudFront URL）
        await db2.update(smartBooks).set({ processingStep: '從 S3 下載 PDF 中...' }).where(eq(smartBooks.id, input.id));
        let downloadUrl = '';
        if (book.pdfKey && book.pdfKey.includes('/')) {
          try { const { url } = await storageGet(book.pdfKey); downloadUrl = url; } catch { downloadUrl = encodePdfUrl(book.pdfUrl); }
        } else { downloadUrl = encodePdfUrl(book.pdfUrl); }
        const response = await fetch(downloadUrl);
        if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status} (url: ${downloadUrl.slice(0, 120)})`);
        const pdfBuffer = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(tmpPath, pdfBuffer);

        // 取得頁數
        await db2.update(smartBooks).set({ processingStep: '正在取得頁數...' }).where(eq(smartBooks.id, input.id));
        const totalPages = await getPdfPageCount(tmpPath);
        if (totalPages === 0) throw new Error('無法取得 PDF 頁數');

        // 提取全文 + 建立 pageIndex
        await db2.update(smartBooks).set({ processingStep: `共 ${totalPages} 頁，正在提取文字...`, totalPages }).where(eq(smartBooks.id, input.id));
        const { fullText, pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);

        // 提取書籤
        const pdfToc = await extractPdfToc(tmpPath);

        // 儲存（不動章節）
        await db2.update(smartBooks).set({
          extractedText: fullText,
          pageIndex: pageIndex as any,
          pdfToc: pdfToc.length > 0 ? pdfToc as any : book.pdfToc,
          totalPages,
          processingStatus: 'processing',
          processingStep: `頁面索引已建立，正在更新章節頁碼...`,
        }).where(eq(smartBooks.id, input.id));

        console.log(`[buildPageIndex] bookId=${input.id} pageIndex 建立完成，totalPages=${totalPages}, pageIndex=${pageIndex.length}`);

        // 自動更新章節頁碼（主题 + 題型）
        try {
          await db2.update(smartBooks).set({ processingStep: '正在更新章節頁碼...' }).where(eq(smartBooks.id, input.id));
          const allChapters = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, input.id));
          const chapterMap = new Map<number, typeof allChapters[0]>();
          for (const ch of allChapters) chapterMap.set(ch.id, ch);

          // 正規化函數
          const normalize = (s: string) => s
            .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
            .replace(/[\u3000]/g, ' ')
            .replace(/\s+/g, '')
            .toLowerCase();

          // 先偵測目錄結束頁：前 30 頁中最後一頁同時滿足：
          // 1. 「題型」或「主題」出現 3 次以上
          // 2. 有目錄頁碼格式（如 1-1, 2-3）出現 3 次以上（內容頁不會有這種格式）
          let tocEndPage = 0;
          for (const pi of pageIndex.filter((p: any) => p.page <= 30)) {
            let rawTocText = '';
            if (fullText && pi.startChar != null && pi.endChar != null) {
              rawTocText = fullText.slice(pi.startChar, pi.endChar);
            } else if ((pi as any).text) {
              rawTocText = (pi as any).text as string;
            }
            if (!rawTocText) continue;
            const titleMatches2 = (rawTocText.match(/題型[\d.]+/g) || []).length
              + (rawTocText.match(/主題[\d]+/g) || []).length;
            const tocPageNumMatches2 = (rawTocText.match(/(?:^|\s)\d{1,2}-\d{1,3}(?:\s|$)/gm) || []).length;
            if (titleMatches2 >= 3 && tocPageNumMatches2 >= 3) tocEndPage = pi.page;
          }
          const contentStartPage = tocEndPage > 0 ? tocEndPage + 1 : 1;
          console.log(`[buildPageIndex] 偵測到目錄結束頁: ${tocEndPage}, 內容起始頁: ${contentStartPage}`);

          // 先更新父章（主题）頁碼：從目錄結束頁之後搜尋
          const parentChapters = allChapters
            .filter(ch => ch.parentChapterId == null)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          let parentFixed = 0;
          for (const parentCh of parentChapters) {
            if (parentCh.startPage && parentCh.startPage > 0) continue; // 已有頁碼，跳過
            const rawTitle = parentCh.title;
            const candidates: string[] = [];
            const full = normalize(rawTitle).slice(0, 15);
            if (full) candidates.push(full);
            const core = normalize(rawTitle.replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '')).slice(0, 12);
            if (core && core !== full) candidates.push(core);
            if (candidates.length === 0) continue;

            let foundPage: number | null = null;
            for (const pi of pageIndex) {
              if (pi.page < contentStartPage) continue; // 跳過目錄頁
              let rawPageText = '';
              if (fullText && pi.startChar != null && pi.endChar != null) {
                rawPageText = fullText.slice(pi.startChar, pi.endChar);
              } else if ((pi as any).text) {
                rawPageText = (pi as any).text as string;
              }
              if (!rawPageText) continue;
              const pageText = normalize(rawPageText);
              if (candidates.some(c => pageText.includes(c))) {
                foundPage = pi.page;
                break;
              }
            }
            if (foundPage != null) {
              const allSiblings = parentChapters.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
              const myIdx = allSiblings.findIndex(s => s.id === parentCh.id);
              const nextCh = allSiblings[myIdx + 1];
              const endPage = (nextCh?.startPage && nextCh.startPage > 0) ? nextCh.startPage - 1 : totalPages;
              await db2.update(smartBookChapters).set({ startPage: foundPage, endPage }).where(eq(smartBookChapters.id, parentCh.id));
              chapterMap.set(parentCh.id, { ...parentCh, startPage: foundPage, endPage });
              parentFixed++;
            }
          }
          console.log(`[buildPageIndex] 父章頁碼更新：${parentFixed} 個`);

          // 再更新子節（題型）頁碼
          const sections = allChapters.filter(ch => ch.parentChapterId != null);
          let sectionFixed = 0;
          let sectionNotFound = 0;
          for (const sec of sections) {
            const parentCh = sec.parentChapterId ? chapterMap.get(sec.parentChapterId) : null;
            if (!parentCh) continue;
            // 修復點：當 startPage=0 時不跳過，改為從目錄結束頁之後搜尋
            const parentStart = (parentCh.startPage && parentCh.startPage >= contentStartPage)
              ? parentCh.startPage
              : contentStartPage;
            // 搜尋結束頁：找下一個有效 startPage(>0) 的主題，用其 startPage-1；找不到就用 totalPages
            const myParentIdx2 = parentChapters.findIndex(p => p.id === parentCh.id);
            let parentEnd = totalPages;
            for (let ni = myParentIdx2 + 1; ni < parentChapters.length; ni++) {
              const nextParent = parentChapters[ni];
              if (nextParent.startPage && nextParent.startPage > 0) {
                parentEnd = nextParent.startPage - 1;
                break;
              }
            }

            const rawTitle = sec.title;
            const candidates: string[] = [];
            const full = normalize(rawTitle).slice(0, 15);
            if (full) candidates.push(full);
            const core = normalize(rawTitle.replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '')).slice(0, 12);
            if (core && core !== full) candidates.push(core);
            const noBracket = normalize(rawTitle.replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '').replace(/[（(][^）)]*[）)]/g, '').replace(/[\u00a7\u00a7][\d-]+/g, '')).slice(0, 10);
            if (noBracket && noBracket.length >= 4 && !candidates.includes(noBracket)) candidates.push(noBracket);
            const colonPart = rawTitle.match(/[\uff1a:]\s*(.+)$/);
            if (colonPart) {
              const afterColon = normalize(colonPart[1].replace(/[\u00a7\u00a7][\d-]+/g, '')).slice(0, 10);
              if (afterColon && afterColon.length >= 3 && !candidates.includes(afterColon)) candidates.push(afterColon);
            }
            if (candidates.length === 0) continue;

            let foundPage: number | null = null;
            for (const pi of pageIndex) {
              if (pi.page < parentStart || pi.page > parentEnd) continue;
              let rawPageText = '';
              if (fullText && pi.startChar != null && pi.endChar != null) {
                rawPageText = fullText.slice(pi.startChar, pi.endChar);
              } else if ((pi as any).text) {
                rawPageText = (pi as any).text as string;
              }
              if (!rawPageText) continue;
              const pageText = normalize(rawPageText);
              if (candidates.some(c => pageText.includes(c))) {
                foundPage = pi.page;
                break;
              }
            }

            if (foundPage != null) {
              const allSiblingSecs = allChapters
                .filter(s => s.parentChapterId === sec.parentChapterId)
                .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
              const myIdx = allSiblingSecs.findIndex(s => s.id === sec.id);
              const nextSec = allSiblingSecs[myIdx + 1];
              const endPage = (nextSec?.startPage && nextSec.startPage > 0) ? nextSec.startPage - 1 : parentEnd;
              await db2.update(smartBookChapters).set({ startPage: foundPage, endPage }).where(eq(smartBookChapters.id, sec.id));
              sectionFixed++;
            } else {
              sectionNotFound++;
            }
          }
          console.log(`[buildPageIndex] 子節頁碼更新：${sectionFixed} 個成功，${sectionNotFound} 個未找到`);
        } catch (calcError: any) {
          console.error(`[buildPageIndex] 更新章節頁碼失敗（不影響 pageIndex 建立）:`, calcError);
        }

        await db2.update(smartBooks).set({
          processingStatus: 'ready',
          processingStep: `頁面索引已建立：共 ${totalPages} 頁，章節頁碼已更新`,
        }).where(eq(smartBooks.id, input.id));
      } catch (error: any) {
        console.error(`[buildPageIndex] bookId=${input.id} 失敗:`, error);
        await db2.update(smartBooks).set({
          processingStatus: 'failed',
          processingStep: `建立頁面索引失敗：${error.message}`,
        }).where(eq(smartBooks.id, input.id));
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    });

    return { success: true };
  }),

  /**
   * 分批提取 PDF 文字（每次只處理 startPage~endPage 頁，避免超時）
   * 前端分批呼叫，每批累積文字片段，最後呼叫 finalizePageIndex 合併
   */
  buildPageIndexChunk: adminProcedure.input(z.object({
    id: z.number(),
    startPage: z.number(), // 1-based，這批從第幾頁開始
    endPage: z.number(),   // 1-based，這批到第幾頁結束（inclusive）
    totalPages: z.number(), // 總頁數（每批都傳，用於進度顯示）
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    if (!book.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本沒有 PDF' });

    const tmpPath = path.join(os.tmpdir(), `smartbook-chunk-${input.id}-${Date.now()}.pdf`);
    try {
      // 下載 PDF：將候選項按優先順序嘗試
      // 1. 用 storageGet 取得 presigned URL（需要完整的 pdfKey）
      // 2. 直接用 pdfUrl（已儲存的 CloudFront URL，對中文做編碼）
      let encodedPdfUrl = '';
      let downloadSuccess = false;
      if (book.pdfKey && book.pdfKey.includes('/')) {
        // pdfKey 包含路徑分隔符，表示是完整的 S3 key（如 smart-books/temp/xxx.pdf）
        try {
          const { url } = await storageGet(book.pdfKey);
          encodedPdfUrl = url;
          downloadSuccess = true;
          console.log('[buildPageIndexChunk] 用 storageGet 取得 URL:', encodedPdfUrl.slice(0, 120));
        } catch (e) {
          console.warn('[buildPageIndexChunk] storageGet 失敗，改用 pdfUrl:', e);
        }
      }
      if (!downloadSuccess) {
        // Fallback: 直接用 pdfUrl（對中文字符做 URL 編碼）
        encodedPdfUrl = encodePdfUrl(book.pdfUrl);
        console.log('[buildPageIndexChunk] 用 pdfUrl 下載:', encodedPdfUrl.slice(0, 120));
      }
      const response = await fetch(encodedPdfUrl);
      if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status} ${response.statusText} (url: ${encodedPdfUrl.slice(0, 120)})`);
      const pdfBuffer = Buffer.from(await response.arrayBuffer());
      fs.writeFileSync(tmpPath, pdfBuffer);

      // 用 pdftotext 只提取指定頁範圍（-f startPage -l endPage）
      let chunkText = '';
      try {
        const { stdout } = await execAsync(
          `/usr/bin/pdftotext -layout -enc UTF-8 -f ${input.startPage} -l ${input.endPage} "${tmpPath}" -`,
          { maxBuffer: 50 * 1024 * 1024, timeout: 150000 }
        );
        chunkText = stdout || '';
      } catch (e: any) {
        console.warn(`[buildPageIndexChunk] pdftotext 失敗，嘗試 pdf-parse fallback:`, e.message);
        // fallback: pdf-parse 提取全文後切片
        const pdfParse = await getPdfParse();
        if (pdfParse) {
          const buf = fs.readFileSync(tmpPath);
          const data = await pdfParse(buf);
          const totalText = data.text || '';
          const numPages = data.numpages || input.totalPages;
          const charsPerPage = Math.ceil(totalText.length / numPages);
          const startChar = (input.startPage - 1) * charsPerPage;
          const endChar = input.endPage * charsPerPage;
          // 用 \f 分隔頁面（模擬 pdftotext 格式）
          const pages: string[] = [];
          for (let p = input.startPage; p <= input.endPage; p++) {
            const s = (p - 1) * charsPerPage;
            const e = p * charsPerPage;
            pages.push(totalText.slice(s, e).trim());
          }
          chunkText = pages.join('\f');
        }
      }

      // 解析 pdftotext 輸出（\f 分頁）
      const pages = chunkText.split('\f');
      const validPages = pages.filter((_, i) => i < pages.length - 1 || pages[i].trim().length > 0);

      // 建立這批的 pageIndex 片段（頁碼從 startPage 開始）
      const chunkPageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
      let chunkFullText = '';
      for (let i = 0; i < validPages.length; i++) {
        const bookPage = input.startPage + i;
        if (bookPage > input.endPage) break;
        const pageText = validPages[i].trim();
        const startChar = chunkFullText.length;
        chunkFullText += pageText + '\n';
        const endChar = chunkFullText.length;
        chunkPageIndex.push({ page: bookPage, startChar, endChar, text: pageText.slice(0, 200) });
      }

      // 更新進度
      await db2.update(smartBooks).set({
        processingStep: `正在提取文字：第 ${input.startPage}~${input.endPage} 頁 / 共 ${input.totalPages} 頁`,
        processingStatus: 'processing',
      }).where(eq(smartBooks.id, input.id));

      console.log(`[buildPageIndexChunk] bookId=${input.id} 第 ${input.startPage}~${input.endPage} 頁完成，${chunkFullText.length} 字`);
      return {
        success: true,
        chunkText: chunkFullText,
        chunkPageIndex,
        startPage: input.startPage,
        endPage: input.endPage,
        totalPages: input.totalPages,
      };
    } finally {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }),

  /**
   * 合併所有批次的文字片段，建立完整 pageIndex 和 extractedText
   * 前端在所有 buildPageIndexChunk 完成後呼叫此 procedure
   */
  finalizePageIndex: adminProcedure.input(z.object({
    id: z.number(),
    fullText: z.string(),
    pageIndex: z.array(z.object({
      page: z.number(),
      startChar: z.number(),
      endChar: z.number(),
      text: z.string(),
    })),
    totalPages: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });

    // 儲存完整 extractedText 和 pageIndex（不動章節）
    await db2.update(smartBooks).set({
      extractedText: input.fullText,
      pageIndex: input.pageIndex as any,
      totalPages: input.totalPages,
      processingStatus: 'ready',
      processingStep: `頁面索引已建立：共 ${input.totalPages} 頁，${input.pageIndex.length} 個頁面索引`,
    }).where(eq(smartBooks.id, input.id));

    console.log(`[finalizePageIndex] bookId=${input.id} 完成，totalPages=${input.totalPages}, pageIndex=${input.pageIndex.length}`);
    return { success: true };
  }),

  /**
   * 非同步建立頁面索引 Job（解決 Cloud Run 180s timeout 問題）
   * 前端呼叫後立即回傳 jobId，後端在背景執行所有批次，前端輪詢 getPageIndexJobStatus
   */
  startPageIndexJob: adminProcedure.input(z.object({
    id: z.number(),
    totalPages: z.number(),
    chunkSize: z.number().optional(), // 每批頁數，預設 30
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    if (!book.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本沒有 PDF' });

    const jobId = `pageindex-${input.id}-${Date.now()}`;
    const CHUNK = input.chunkSize ?? 30;
    const totalPages = input.totalPages;

    // 立即更新狀態
    await db2.update(smartBooks).set({
      processingStatus: 'processing',
      processingStep: `正在建立頁面索引（Job: ${jobId}）：0 / ${totalPages} 頁`,
    }).where(eq(smartBooks.id, input.id));

    // 背景執行（不 await，立即回傳）
    setImmediate(async () => {
      const db3 = await getDb();
      if (!db3) return;
      let accFullText = '';
      const accPageIndex: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
      try {
        // 取得 PDF URL
        let encodedPdfUrl = '';
        // 嘗試用 storageGet 取得有授權的 presigned URL（可繞過 CloudFront 直接 URL 的 403）
        const pdfKeyVariants: string[] = [];
        if (book.pdfKey) {
          pdfKeyVariants.push(book.pdfKey); // 原始 key
          if (!book.pdfKey.includes('/')) {
            // 舊版沒有路徑前綴，嘗試常見路徑
            pdfKeyVariants.push(`smart-books/temp/${book.pdfKey}`);
            pdfKeyVariants.push(`smart-books/${book.pdfKey}`);
          }
        }
        let presignedOk = false;
        for (const keyVariant of pdfKeyVariants) {
          try {
            const { url } = await storageGet(keyVariant);
            // 驗證 presigned URL 可以存取
            const testResp = await fetch(url, { method: 'HEAD' });
            if (testResp.ok) { encodedPdfUrl = url; presignedOk = true; break; }
          } catch {}
        }
        if (!presignedOk) {
          // fallback: 用 pdfUrl 加 User-Agent（有些 CloudFront 設定允許）
          encodedPdfUrl = encodePdfUrl(book.pdfUrl!);
        }

        // 下載 PDF 一次（所有批次共用）
        const tmpPath = path.join(os.tmpdir(), `smartbook-job-${input.id}-${Date.now()}.pdf`);
        try {
          const response = await fetch(encodedPdfUrl);
          if (!response.ok) throw new Error(`下載 PDF 失敗: ${response.status} (url: ${encodedPdfUrl.slice(0, 100)})`);
          const pdfBuffer = Buffer.from(await response.arrayBuffer());
          fs.writeFileSync(tmpPath, pdfBuffer);
          console.log(`[startPageIndexJob] ${jobId} PDF 下載完成，${pdfBuffer.length} bytes`);

          // 分批提取文字
          for (let start = 1; start <= totalPages; start += CHUNK) {
            // 每批前檢查是否已被強制停止
            const [freshStatus] = await db3.select({ processingStatus: smartBooks.processingStatus })
              .from(smartBooks).where(eq(smartBooks.id, input.id));
            if (!freshStatus || freshStatus.processingStatus !== 'processing') {
              console.log(`[startPageIndexJob] ${jobId} 已被強制停止，中止執行`);
              return;
            }
            const end = Math.min(start + CHUNK - 1, totalPages);
            let chunkText = '';
            try {
              const { stdout } = await execAsync(
                `/usr/bin/pdftotext -layout -enc UTF-8 -f ${start} -l ${end} "${tmpPath}" -`,
                { maxBuffer: 50 * 1024 * 1024, timeout: 120000 }
              );
              chunkText = stdout || '';
            } catch (e: any) {
              console.warn(`[startPageIndexJob] pdftotext 失敗 ${start}-${end}:`, e.message);
              // fallback: pdf-parse
              const pdfParse = await getPdfParse();
              if (pdfParse) {
                const buf = fs.readFileSync(tmpPath);
                const data = await pdfParse(buf);
                const totalText = data.text || '';
                const numPages = data.numpages || totalPages;
                const charsPerPage = Math.ceil(totalText.length / numPages);
                const pages: string[] = [];
                for (let p = start; p <= end; p++) {
                  pages.push(totalText.slice((p - 1) * charsPerPage, p * charsPerPage).trim());
                }
                chunkText = pages.join('\f');
              }
            }

            // 解析分頁
            const pages = chunkText.split('\f');
            const validPages = pages.filter((_, i) => i < pages.length - 1 || pages[i].trim().length > 0);
            const offset = accFullText.length;
            for (let i = 0; i < validPages.length; i++) {
              const bookPage = start + i;
              if (bookPage > end) break;
              const pageText = validPages[i].trim();
              const startChar = accFullText.length;
              accFullText += pageText + '\n';
              const endChar = accFullText.length;
              accPageIndex.push({ page: bookPage, startChar, endChar, text: pageText.slice(0, 200) });
            }

            // 更新進度到 DB
            await db3.update(smartBooks).set({
              processingStep: `正在提取文字：第 ${end} / ${totalPages} 頁`,
              processingStatus: 'processing',
            }).where(eq(smartBooks.id, input.id));
            console.log(`[startPageIndexJob] ${jobId} 第 ${start}-${end} 頁完成`);
          }

          // 完成：儲存 pageIndex 和 extractedText
          await db3.update(smartBooks).set({
            extractedText: accFullText,
            pageIndex: accPageIndex as any,
            totalPages,
            processingStatus: 'ready',
            processingStep: `頁面索引已建立：共 ${totalPages} 頁，${accPageIndex.length} 個頁面索引`,
          }).where(eq(smartBooks.id, input.id));
          console.log(`[startPageIndexJob] ${jobId} 完成，${accPageIndex.length} 頁`);

          // 自動換算節頁碼
          try {
            const freshBook = (await db3.select().from(smartBooks).where(eq(smartBooks.id, input.id)))[0];
            if (freshBook?.pageIndex && (freshBook.pageIndex as any[]).length > 0) {
              await db3.update(smartBooks).set({
                processingStep: `頁面索引已建立：共 ${totalPages} 頁，正在自動換算節頁碼...`,
              }).where(eq(smartBooks.id, input.id));

              const freshPageIndex = freshBook.pageIndex as any[];
              const freshFullText: string = (freshBook.extractedText as string) || '';
              const freshTotalPages = freshBook.totalPages || freshPageIndex.length;

              // 取得所有章節
              const allChapters2 = await db3.select().from(smartBookChapters)
                .where(eq(smartBookChapters.bookId, input.id));
              const chapterMap2 = new Map<number, typeof allChapters2[0]>();
              for (const ch of allChapters2) chapterMap2.set(ch.id, ch);

              const sections2 = allChapters2.filter(ch => ch.parentChapterId != null);

              const normalize2 = (s: string) => s
                .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
                .replace(/[\u3000]/g, ' ')
                .replace(/\s+/g, '')
                .toLowerCase();

              // 自動偵測目錄結束頁
              let tocEndPage2 = 0;
              for (const pi of freshPageIndex.filter((p: any) => p.page <= 30)) {
                let rawPageText = '';
                if (freshFullText && pi.startChar != null && pi.endChar != null) {
                  rawPageText = freshFullText.slice(pi.startChar, pi.endChar);
                } else if ((pi as any).text) {
                  rawPageText = (pi as any).text as string;
                }
                if (!rawPageText) continue;
                const titleMatches = (rawPageText.match(/題型[\d.]+/g) || []).length
                  + (rawPageText.match(/主題[\d]+/g) || []).length;
                const tocPageNumMatches = (rawPageText.match(/(?:^|\s)\d{1,2}-\d{1,3}(?:\s|$)/gm) || []).length;
                if (titleMatches >= 3 && tocPageNumMatches >= 3) tocEndPage2 = pi.page;
              }
              const contentStartPage2 = tocEndPage2 > 0 ? tocEndPage2 + 1 : 1;

              const parentChaptersSorted2 = allChapters2
                .filter(ch => ch.parentChapterId == null)
                .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

              // 第一階段：先換算主章節的 startPage
              for (const parentCh of parentChaptersSorted2) {
                if (parentCh.startPage && parentCh.startPage > 0) continue;
                const rawTitle2 = parentCh.title;
                if (!rawTitle2) continue;
                const cands: string[] = [];
                const full2 = normalize2(rawTitle2).slice(0, 15);
                if (full2) cands.push(full2);
                const core2 = normalize2(
                  rawTitle2.replace(/^\u7b2c[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\d]+[\u7ae0\u90e8\u7bc7\u7de8]\s*/u, '')
                ).slice(0, 12);
                if (core2 && core2 !== full2) cands.push(core2);
                if (cands.length === 0) continue;
                let fp: number | null = null;
                for (const pi of freshPageIndex) {
                  if (pi.page < contentStartPage2) continue;
                  let rpt = '';
                  if (freshFullText && pi.startChar != null && pi.endChar != null) {
                    rpt = freshFullText.slice(pi.startChar, pi.endChar);
                  } else if ((pi as any).text) { rpt = (pi as any).text as string; }
                  if (!rpt) continue;
                  if (cands.some(c => normalize2(rpt).includes(c))) { fp = pi.page; break; }
                }
                if (fp != null) {
                  await db3.update(smartBookChapters).set({ startPage: fp }).where(eq(smartBookChapters.id, parentCh.id));
                  chapterMap2.set(parentCh.id, { ...parentCh, startPage: fp });
                }
              }

              let fixedCount2 = 0;
              for (const sec of sections2) {
                const parentCh = sec.parentChapterId ? chapterMap2.get(sec.parentChapterId) : null;
                if (!parentCh) continue;
                const parentStart = (parentCh.startPage && parentCh.startPage >= contentStartPage2)
                  ? parentCh.startPage : contentStartPage2;
                const myParentIdx = parentChaptersSorted2.findIndex(p => p.id === parentCh.id);
                let parentEnd = freshTotalPages;
                for (let ni = myParentIdx + 1; ni < parentChaptersSorted2.length; ni++) {
                  const nextParent = parentChaptersSorted2[ni];
                  if (nextParent.startPage && nextParent.startPage > 0) {
                    parentEnd = nextParent.startPage - 1;
                    break;
                  }
                }
                const rawTitle = sec.title;
                const candidates: string[] = [];
                const full = normalize2(rawTitle).slice(0, 15);
                if (full) candidates.push(full);
                const core = normalize2(
                  rawTitle.replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '')
                ).slice(0, 12);
                if (core && core !== full) candidates.push(core);
                if (candidates.length === 0) continue;

                let foundPage: number | null = null;
                for (const pi of freshPageIndex) {
                  if (pi.page < parentStart || pi.page > parentEnd) continue;
                  let rawPageText = '';
                  if (freshFullText && pi.startChar != null && pi.endChar != null) {
                    rawPageText = freshFullText.slice(pi.startChar, pi.endChar);
                  } else if ((pi as any).text) {
                    rawPageText = (pi as any).text as string;
                  }
                  if (!rawPageText) continue;
                  const pageText = normalize2(rawPageText);
                  if (candidates.some(c => pageText.includes(c))) {
                    foundPage = pi.page;
                    break;
                  }
                }

                if (foundPage != null) {
                  const allSiblingSecs = allChapters2
                    .filter(s => s.parentChapterId === sec.parentChapterId)
                    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
                  const myIdx = allSiblingSecs.findIndex(s => s.id === sec.id);
                  const nextSec = allSiblingSecs[myIdx + 1];
                  const endPage = (nextSec?.startPage && nextSec.startPage > 0)
                    ? nextSec.startPage - 1 : parentEnd;
                  await db3.update(smartBookChapters)
                    .set({ startPage: foundPage, endPage })
                    .where(eq(smartBookChapters.id, sec.id));
                  fixedCount2++;
                }
              }

              await db3.update(smartBooks).set({
                processingStep: `頁面索引已建立：共 ${totalPages} 頁，節頁碼自動換算完成（${fixedCount2} 個節已更新）`,
              }).where(eq(smartBooks.id, input.id));
              console.log(`[startPageIndexJob] 自動換算節頁碼完成：${fixedCount2} 個節已更新`);
            }
          } catch (e) { console.warn('[startPageIndexJob] 節頁碼換算失敗:', e); }

        } finally {
          try { fs.unlinkSync(tmpPath); } catch {}
        }
      } catch (e: any) {
        console.error(`[startPageIndexJob] ${jobId} 失敗:`, e.message);
        await db3.update(smartBooks).set({
          processingStatus: 'failed',
          processingStep: `頁面索引建立失敗：${e.message?.slice(0, 200)}`,
        }).where(eq(smartBooks.id, input.id)).catch(() => {});
      }
    });

    return { jobId, message: `已開始建立頁面索引，共 ${totalPages} 頁，每批 ${CHUNK} 頁` };
  }),

  /**
   * 輪詢頁面索引 Job 狀態（前端每 3 秒呼叫一次）
   */
  getPageIndexJobStatus: adminProcedure.input(z.object({
    id: z.number(), // bookId
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select({
      processingStatus: smartBooks.processingStatus,
      processingStep: smartBooks.processingStep,
      pageIndexCount: smartBooks.totalPages,
    }).from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    return {
      status: book.processingStatus,
      message: book.processingStep || '',
      isDone: book.processingStatus === 'ready',
      isFailed: book.processingStatus === 'failed',
    };
  }),

  /** 強制重置書本狀態（用於卡住的書本） */
  forceReady: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBooks).set({
      processingStatus: "failed",
      processingStep: "已強制重置（原狀態可能卡住）",
    }).where(eq(smartBooks.id, input.id));
    return { success: true };
  }),

  /**
   * 重新換算所有節的頁碼（使用已建立的 pageIndex 搜尋節名稱）
   * 不需要重新提取 PDF，直接利用已有的 pageIndex
   */
  recalcSectionPages: adminProcedure.input(z.object({
    id: z.number(),
    chapterId: z.number().optional(), // 如果指定，只換算該章的節
    overrideStart: z.number().optional(), // 手動指定搜尋起始頁（覆蓋自動計算）
    overrideEnd: z.number().optional(),   // 手動指定搜尋結束頁（覆蓋自動計算）
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });

    let pageIndex = book.pageIndex as any[] | null;
    let fullText: string = (book.extractedText as string) || '';
    let totalPages = book.totalPages || 0;

    // 如果沒有頁面索引，就從 PDF 下載並提取
    if (!pageIndex || pageIndex.length === 0) {
      if (!book.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本尚未上傳 PDF' });
      const encodedUrl = book.pdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
      const resp = await fetch(encodedUrl);
      if (!resp.ok) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'PDF 下載失敗' });
      const buf = Buffer.from(await resp.arrayBuffer());
      const tmpPath = path.join(os.tmpdir(), `recalc-${input.id}-${Date.now()}.pdf`);
      fs.writeFileSync(tmpPath, buf);
      try {
        totalPages = await getPdfPageCount(tmpPath);
        const extracted = await extractPdfTextWithPages(tmpPath, totalPages);
        pageIndex = extracted.pageIndex;
        fullText = extracted.fullText;
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    } else {
      totalPages = book.totalPages || pageIndex.length;
    }

    // 取得所有章節
    const allChapters = await db2.select().from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.id));

    const chapterMap = new Map<number, typeof allChapters[0]>();
    for (const ch of allChapters) chapterMap.set(ch.id, ch);

    // 找出要換算的節：如果指定 chapterId 就只找該章的節，否則找全部
    const sections = allChapters.filter(ch =>
      ch.parentChapterId != null &&
      (input.chapterId ? ch.parentChapterId === input.chapterId : true)
    );

    let fixedCount = 0;
    let notFoundCount = 0;
    const fixedSections: { id: number; title: string; page: number; parentTitle: string }[] = [];
    const notFoundSections: { id: number; title: string; parentTitle: string; searchRange: string }[] = [];

    // 正規化函數：全形轉半形、去空白、統一符號
    const normalize = (s: string) => s
      .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)) // 全形→半形
      .replace(/[\u3000]/g, ' ') // 全形空格
      .replace(/\s+/g, '') // 去空白
      .toLowerCase();

    // 自動偵測「目錄結束頁」：找出前 30 頁中最後一頁同時滿足：
    // 1. 「題型」或「主題」出現 3 次以上
    // 2. 有目錄頁碼格式（如 1-1, 2-3）出現 3 次以上（內容頁不會有這種格式）
    let tocEndPage = 0;
    for (const pi of pageIndex.filter((p: any) => p.page <= 30)) {
      let rawPageText = '';
      if (fullText && pi.startChar != null && pi.endChar != null) {
        rawPageText = fullText.slice(pi.startChar, pi.endChar);
      } else if ((pi as any).text) {
        rawPageText = (pi as any).text as string;
      }
      if (!rawPageText) continue;
      const titleMatches = (rawPageText.match(/題型[\d.]+/g) || []).length
        + (rawPageText.match(/主題[\d]+/g) || []).length;
      // 目錄頁碼格式：「1-1」「1-4」「2-10」等（數字-數字，不超過3位）且前後有空白或行首
      const tocPageNumMatches = (rawPageText.match(/(?:^|\s)\d{1,2}-\d{1,3}(?:\s|$)/gm) || []).length;
      // 必須同時有「標題 >= 3」且「目錄頁碼格式 >= 3」才算目錄頁（避免誤判內容頁）
      if (titleMatches >= 3 && tocPageNumMatches >= 3) {
        tocEndPage = pi.page;
      }
    }
    const contentStartPage = tocEndPage > 0 ? tocEndPage + 1 : 1;
    console.log(`[recalcSectionPages] 偵測到目錄結束頁: ${tocEndPage}, 內容起始頁: ${contentStartPage}`);

    // ===== 第一階段：先換算主章節的 startPage（父章頁碼沒有設定時）=====
    const parentChaptersSorted = allChapters
      .filter(ch => ch.parentChapterId == null)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

    // 對所有 startPage=0 或 null 的主章，嘗試在全書範圍內搜尋章名
    for (const parentCh of parentChaptersSorted) {
      if (parentCh.startPage && parentCh.startPage > 0) continue; // 已有頁碼，跳過
      const rawTitle = parentCh.title;
      if (!rawTitle) continue;
      const candidates: string[] = [];
      const full = normalize(rawTitle).slice(0, 15);
      if (full) candidates.push(full);
      const core = normalize(
        rawTitle.replace(/^\u7b2c[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\d]+[\u7ae0\u90e8\u7bc7\u7de8]\s*/u, '')
      ).slice(0, 12);
      if (core && core !== full) candidates.push(core);
      if (candidates.length === 0) continue;

      let foundPage: number | null = null;
      for (const pi of pageIndex) {
        if (pi.page < contentStartPage) continue;
        let rawPageText = '';
        if (fullText && pi.startChar != null && pi.endChar != null) {
          rawPageText = fullText.slice(pi.startChar, pi.endChar);
        } else if ((pi as any).text) {
          rawPageText = (pi as any).text as string;
        }
        if (!rawPageText) continue;
        const pageText = normalize(rawPageText);
        if (candidates.some(c => pageText.includes(c))) {
          foundPage = pi.page;
          break;
        }
      }
      if (foundPage != null) {
        await db2.update(smartBookChapters)
          .set({ startPage: foundPage })
          .where(eq(smartBookChapters.id, parentCh.id));
        chapterMap.set(parentCh.id, { ...parentCh, startPage: foundPage });
        console.log(`[recalcSectionPages] 主章頁碼換算: "${rawTitle}" → 第 ${foundPage} 頁`);
      } else {
        console.log(`[recalcSectionPages] 主章找不到: "${rawTitle}" candidates=${JSON.stringify(candidates)}`);
      }
    }

    // 第二階段：換算節頁碼
    for (const sec of sections) {
      const parentCh = sec.parentChapterId ? chapterMap.get(sec.parentChapterId) : null;
      if (!parentCh) continue;
      // 搜尋起始頁：父章 startPage（需 >= contentStartPage，否則用 contentStartPage）
      const parentStart = (parentCh.startPage && parentCh.startPage >= contentStartPage)
        ? parentCh.startPage
        : contentStartPage;
      // 搜尋結束頁：找下一個有效 startPage(>0) 的主題，用其 startPage-1；找不到就用 totalPages
      const myParentIdx = parentChaptersSorted.findIndex(p => p.id === parentCh.id);
      let parentEnd = totalPages;
            for (let ni = myParentIdx + 1; ni < parentChaptersSorted.length; ni++) {
        const nextParent = parentChaptersSorted[ni];
        if (nextParent.startPage && nextParent.startPage > 0) {
          parentEnd = nextParent.startPage - 1;
          break;
        }
      }
      // 若使用者手動指定搜尋範圍，覆蓋自動計算的 parentStart/parentEnd
      const effectiveStart = (input.overrideStart !== undefined) ? input.overrideStart : parentStart;
      const effectiveEnd = (input.overrideEnd !== undefined) ? input.overrideEnd : parentEnd;
      console.log(`[recalcSectionPages] 處理節: "${sec.title}" (id=${sec.id}) parentCh.startPage=${parentCh.startPage} contentStartPage=${contentStartPage} parentStart=${parentStart} parentEnd=${parentEnd} effectiveStart=${effectiveStart} effectiveEnd=${effectiveEnd} overrideStart=${input.overrideStart} overrideEnd=${input.overrideEnd}`);
      const rawTitle = sec.title;
      // 候選搜尋字串（多種策略）
      const candidates: string[] = [];

      // 1. 完整標題正規化前 15 字
      const full = normalize(rawTitle).slice(0, 15);
      if (full) candidates.push(full);

      // 2. 去除「第X節/章/篇」前置詞後的實質名稱
      const core = normalize(
        rawTitle.replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '')
      ).slice(0, 12);
      if (core && core !== full) candidates.push(core);

      // 3. 去除括號及括號內容後搜尋（如「侵害個別財產犯罪」）
      const noBracket = normalize(
        rawTitle
          .replace(/^[第一二三四五六七八九十百零〇壹貳參肂伍陸柒捌玖\d]+[節章篇項]\s*/u, '')
          .replace(/[（(][^）)]*[）)]/g, '')
          .replace(/[§§][\d-]+/g, '')
      ).slice(0, 10);
      if (noBracket && noBracket.length >= 4 && !candidates.includes(noBracket)) candidates.push(noBracket);

      // 4. 取冒號後的罪名（如「窠盜罪與侵占罪」）— 最獨特、最準確
      const colonPart = rawTitle.match(/[\uff1a:]\s*(.+)$/);
      if (colonPart) {
        const afterColon = normalize(colonPart[1].replace(/[\u00a7\u00a7][\d-]+/g, '')).slice(0, 10);
        if (afterColon && afterColon.length >= 3 && !candidates.includes(afterColon)) candidates.push(afterColon);
      }

      if (candidates.length === 0) continue;
      let foundPage: number | null = null;

      // 在父章頁碼範圍內搜尋節名（使用 extractedText + pageIndex 切分頁面）
      for (const pi of pageIndex) {
        if (pi.page < effectiveStart || pi.page > effectiveEnd) continue;
        // 使用 startChar/endChar 切出這頁的文字
        let rawPageText = '';
        if (fullText && pi.startChar != null && pi.endChar != null) {
          rawPageText = fullText.slice(pi.startChar, pi.endChar);
        } else if ((pi as any).text) {
          rawPageText = (pi as any).text as string;
        }
        if (!rawPageText) continue;
        const pageText = normalize(rawPageText);
        // 嘗試所有候選字串
        if (candidates.some(c => pageText.includes(c))) {
          foundPage = pi.page;
          break;
        }
      }

      if (foundPage == null) {
        console.log(`[recalcSectionPages] 找不到: "${rawTitle}" (id=${sec.id}) parentRange=${effectiveStart}~${effectiveEnd} candidates=${JSON.stringify(candidates)}`);
        // 印出範圍內第一頁的文字樣本
        const firstPi = pageIndex.find((pi: any) => pi.page >= effectiveStart && pi.page <= effectiveEnd);
        if (firstPi) {
          const sampleText = fullText ? fullText.slice(firstPi.startChar, firstPi.endChar).slice(0, 200) : '';
          console.log(`[recalcSectionPages] 第${firstPi.page}頁樣本: "${normalize(sampleText).slice(0, 100)}"`);
        }
      }
      if (foundPage != null) {
        // 找同章所有節，計算 endPage
        const allSiblingSecs = allChapters
          .filter(s => s.parentChapterId === sec.parentChapterId)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        const myIdx = allSiblingSecs.findIndex(s => s.id === sec.id);
        const nextSec = allSiblingSecs[myIdx + 1];
        const endPage = (nextSec?.startPage && nextSec.startPage > 0)
          ? nextSec.startPage - 1
          : effectiveEnd;

        await db2.update(smartBookChapters)
          .set({ startPage: foundPage, endPage })
          .where(eq(smartBookChapters.id, sec.id));
        fixedCount++;
        fixedSections.push({ id: sec.id, title: sec.title, page: foundPage, parentTitle: parentCh.title || '' });
      } else {
        notFoundCount++;
        notFoundSections.push({ id: sec.id, title: sec.title, parentTitle: parentCh.title || '', searchRange: `第${effectiveStart}~${effectiveEnd}頁` });
      }
    }

    console.log(`[recalcSectionPages] bookId=${input.id} 完成：${fixedCount} 個節已更新，${notFoundCount} 個未找到`);
    console.log(`[recalcSectionPages] 詳細資訊: totalPages=${totalPages}, pageIndex.length=${pageIndex.length}, fullText.length=${fullText.length}, sections.length=${sections.length}`);
    // 印出前 3 個未找到的節，幫助診斷
    let debugCount = 0;
    for (const sec of sections) {
      const parentCh = sec.parentChapterId ? chapterMap.get(sec.parentChapterId) : null;
      if (!parentCh) {
        if (debugCount < 3) console.log(`[recalcSectionPages] skip: sec.id=${sec.id} title="${sec.title}" parentCh=null`);
        debugCount++;
        continue;
      }
      // 修復點：當 startPage=0 時不跳過，改為全書範圍
      const parentStart = (parentCh.startPage && parentCh.startPage > 0) ? parentCh.startPage : 1;
      const parentEnd = parentCh.endPage || totalPages;
      const pagesInRange = pageIndex.filter((pi: any) => pi.page >= parentStart && pi.page <= parentEnd);
      if (debugCount < 3) {
        const normalize2 = (s: string) => s.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[\u3000]/g, ' ').replace(/\s+/g, '').toLowerCase();
        const full2 = normalize2(sec.title).slice(0, 15);
        console.log(`[recalcSectionPages] debug sec.id=${sec.id} title="${sec.title}" parentRange=${parentStart}~${parentEnd} pagesInRange=${pagesInRange.length} candidate="${full2}"`);
        if (pagesInRange.length > 0) {
          const samplePi = pagesInRange[0];
          const sampleText = fullText.slice(samplePi.startChar, samplePi.endChar).slice(0, 100);
          console.log(`[recalcSectionPages] 第一頁樣本(page=${samplePi.page}): "${sampleText}"`);
        }
        debugCount++;
      }
    }
    return { success: true, fixedCount, notFoundCount, total: sections.length, fixedSections, notFoundSections };
  }),

  /**
   * 非同步換算節頁碼 Job（解決 Cloud Run 180s timeout）
   * 前端呼叫後立即回傳，後端在背景執行 recalcSectionPages 邏輯
   */
  startRecalcJob: adminProcedure.input(z.object({
    id: z.number(),
    chapterId: z.number().optional(),
    overrideStart: z.number().optional(),
    overrideEnd: z.number().optional(),
    manualContentStartPage: z.number().optional(), // 手動指定內容起始頁（跳過目錄頁）
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    if (!book.pdfUrl) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '書本沒有 PDF 檔案，無法換算頁碼' });
    }

    const jobId = `recalc-${input.id}-${Date.now()}`;
    await db2.update(smartBooks).set({
      processingStatus: 'processing',
      processingStep: `正在換算節頁碼（Job: ${jobId}）...`,
    }).where(eq(smartBooks.id, input.id));

    setImmediate(async () => {
      const db3 = await getDb();
      if (!db3) return;
      let tmpPath = '';
      try {
        const [freshBook] = await db3.select().from(smartBooks).where(eq(smartBooks.id, input.id));
        if (!freshBook) return;

        // === 新流程：下載 PDF → 解析目錄取 tocCode → 搜尋頁眉找物理頁碼 ===
        await db3.update(smartBooks).set({
          processingStep: '正在下載 PDF...',
        }).where(eq(smartBooks.id, input.id));

        // 1. 下載 PDF
        let encodedPdfUrl = '';
        if (freshBook.pdfKey && freshBook.pdfKey.includes('/')) {
          try { const { url } = await storageGet(freshBook.pdfKey); encodedPdfUrl = url; } catch { encodedPdfUrl = encodePdfUrl(freshBook.pdfUrl || ''); }
        } else { encodedPdfUrl = encodePdfUrl(freshBook.pdfUrl || ''); }
        const pdfResp = await fetch(encodedPdfUrl);
        if (!pdfResp.ok) throw new Error(`下載 PDF 失敗: ${pdfResp.status}`);
        const pdfBuffer = Buffer.from(await pdfResp.arrayBuffer());
        tmpPath = path.join(os.tmpdir(), `smartbook-recalc-${input.id}-${Date.now()}.pdf`);
        fs.writeFileSync(tmpPath, pdfBuffer);
        console.log(`[startRecalcJob] ${jobId} PDF 下載完成，${pdfBuffer.length} bytes`);

        // 2. 取得全文和頁面索引（優先用資料庫已存的，沒有就重新提取）
        let pageIndex: Array<{ page: number; startChar: number; endChar: number }> = [];
        let fullText = '';
        let totalPages = freshBook.totalPages || 0;
        if (freshBook.pageIndex && (freshBook.pageIndex as any[]).length > 0) {
          pageIndex = freshBook.pageIndex as any[];
          fullText = (freshBook.extractedText as string) || '';
          totalPages = freshBook.totalPages || pageIndex.length;
          console.log(`[startRecalcJob] ${jobId} 使用已存的頁面索引，${pageIndex.length} 頁`);
        } else {
          // 重新提取全文
          await db3.update(smartBooks).set({ processingStep: '正在提取 PDF 全文...' }).where(eq(smartBooks.id, input.id));
          if (!totalPages) totalPages = await getPdfPageCount(tmpPath);
          const extracted = await extractPdfTextWithPages(tmpPath, totalPages);
          pageIndex = extracted.pageIndex;
          fullText = extracted.fullText;
          await db3.update(smartBooks).set({
            extractedText: fullText,
            pageIndex: pageIndex as any,
            totalPages,
          }).where(eq(smartBooks.id, input.id));
          console.log(`[startRecalcJob] ${jobId} 重新提取全文完成，${pageIndex.length} 頁`);
        }

        // 3. 優先策略：用 PDF 書籤（outline）直接取得章節的精確物理頁碼
        await db3.update(smartBooks).set({ processingStep: '正在讀取 PDF 書籤...' }).where(eq(smartBooks.id, input.id));
        const pdfToc = await extractPdfToc(tmpPath);
        const normalize = (s: string) => s
          .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
          .replace(/[\u3000\s]/g, '')
          .toLowerCase();
        // 先暫存原始書籤（頁碼待加偏移量後才建立 bookmarkMap）
        const rawPdfToc = pdfToc.filter(bm => bm.title && bm.page > 0);
        // bookmarkMap 在 contentStartPage 確定後才建立（需要偏移量）
        const bookmarkMap = new Map<string, number>(); // normTitle → physicalPage（待填入）
        console.log(`[startRecalcJob] ${jobId} PDF 書籤原始資料：${rawPdfToc.length} 個書籤`);
        for (const bm of rawPdfToc) {
          console.log(`[startRecalcJob] 書籤原始: "${bm.title}" → 第 ${bm.page} 頁（相對頁碼）`);
        }

        // 重新解析目錄頁取得 tocCodeMap（不依賴 cache，確保最新）
        let tocCodeMap = new Map<string, string>();
        try {
          const freshTocCodeMap = await parseTocCodeMap(tmpPath, 30);
          if (freshTocCodeMap.size > 0) {
            tocCodeMap = freshTocCodeMap;
            console.log(`[startRecalcJob] ${jobId} 重新解析目錄，取得 ${tocCodeMap.size} 個章節碼對應`);
            // 同時更新 cache
            const tocCodeObj: Record<string, string> = {};
            for (const [k, v] of freshTocCodeMap) tocCodeObj[k] = v;
            await db3.update(smartBooks).set({ tocCodeCache: tocCodeObj as any }).where(eq(smartBooks.id, input.id));
          } else {
            // fallback：用 cache
            const cachedTocCode = freshBook.tocCodeCache as Record<string, string> | null;
            if (cachedTocCode && Object.keys(cachedTocCode).length > 0) {
              for (const [k, v] of Object.entries(cachedTocCode)) tocCodeMap.set(k, v);
              console.log(`[startRecalcJob] ${jobId} 目錄解析無結果，使用 cache，${tocCodeMap.size} 個章節碼`);
            } else {
              console.log(`[startRecalcJob] ${jobId} 目錄解析無結果且無 cache，tocCodeMap 為空`);
            }
          }
        } catch (tocErr) {
          console.warn(`[startRecalcJob] ${jobId} parseTocCodeMap 失敗:`, tocErr);
          // fallback：用 cache
          const cachedTocCode = freshBook.tocCodeCache as Record<string, string> | null;
          if (cachedTocCode && Object.keys(cachedTocCode).length > 0) {
            for (const [k, v] of Object.entries(cachedTocCode)) tocCodeMap.set(k, v);
          }
        }

        const allChapters = await db3.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, input.id));
        const chapterMap = new Map<number, typeof allChapters[0]>();
        for (const ch of allChapters) chapterMap.set(ch.id, ch);
        const sections = allChapters.filter(ch =>
          ch.parentChapterId != null &&
          (input.chapterId ? ch.parentChapterId === input.chapterId : true)
        );

        let fixedCount = 0;
        let notFoundCount = 0;
        const fixedSectionsJob: { id: number; title: string; page: number; parentTitle: string }[] = [];
        const notFoundSectionsJob: { id: number; title: string; parentTitle: string; searchRange: string }[] = [];

        // 偵測目錄結束頁（下面搜尋頁焉時需要跳過目錄頁）
        let contentStartPage = input.manualContentStartPage ?? 1;
        if (!input.manualContentStartPage) {
          const tocKeywords = ['目錄', '目次', 'CONTENTS', 'Table of Contents'];
          let tocEndPage = 0;
          for (const pi of pageIndex.filter(p => p.page <= 30)) {
            const text = fullText.slice(pi.startChar, pi.endChar);
            if (tocKeywords.some(kw => text.includes(kw)) && pi.page > tocEndPage) tocEndPage = pi.page;
          }
          if (tocEndPage > 0) contentStartPage = tocEndPage + 1;
        }
        console.log(`[startRecalcJob] ${jobId} contentStartPage=${contentStartPage}`);

        // contentStartPage 確定後，建立帶偏移量的 bookmarkMap
        // 書籤頁碼是「印刷頁碼」（從 1 開始），需要加上 (contentStartPage - 1) 才能得到 PDF 物理頁碼
        const bookmarkPageOffset = contentStartPage - 1;
        for (const bm of rawPdfToc) {
          const physicalPage = bm.page + bookmarkPageOffset;
          bookmarkMap.set(normalize(bm.title), physicalPage);
          console.log(`[startRecalcJob] 書籤: "${bm.title}" 印刷頁${bm.page} → 物理頁${physicalPage}`);
        }

        /**
         * 用書籤比對章節標題，回傳物理頁碼
         * 策略：
         * 1. 完整標題精確比對
         * 2. 去除章號前綴後比對（如「第一章 財務報導之概念架構」→「財務報導之概念架構」）
         * 3. 前 8 字包含比對
         */
        function findPageByBookmark(title: string): number | null {
          const normTitle = normalize(title);
          // 精確比對
          if (bookmarkMap.has(normTitle)) return bookmarkMap.get(normTitle)!;
          // 去除章節號前綴後比對
          const stripped = normalize(title.replace(/^第[零〇一二三四五六七八九十百\d]+[章節部篇編]\s*/u, ''));
          if (stripped && stripped !== normTitle && bookmarkMap.has(stripped)) return bookmarkMap.get(stripped)!;
          // 前 8 字包含比對（書籤標題可能比資料庫標題長或短）
          for (const [bmNorm, bmPage] of bookmarkMap) {
            const prefix = normTitle.slice(0, 8);
            if (prefix.length >= 2 && (bmNorm.includes(prefix) || normTitle.includes(bmNorm.slice(0, 8)))) {
              return bmPage;
            }
          }
          return null;
        }

        // 4. 第一階段：換算主章節 startPage（優先用 PDF 書籤）
        await db3.update(smartBooks).set({ processingStep: '正在換算章頁碼...' }).where(eq(smartBooks.id, input.id));
        const parentChsSorted = allChapters
          .filter(ch => ch.parentChapterId == null)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        let lastChapterStartPage = contentStartPage;
        for (const parentCh of parentChsSorted) {
          const rawTitle2 = parentCh.title || '';
          if (!rawTitle2) continue;
          // 若 startPage 已存在且 >= contentStartPage，表示之前換算正確，跳過
          // 若 startPage < contentStartPage，表示是目錄頁的錯誤頁碼，強制重新計算
          if (parentCh.startPage && parentCh.startPage >= contentStartPage) {
            if (parentCh.startPage > lastChapterStartPage) lastChapterStartPage = parentCh.startPage;
            continue;
          }
          let fp: number | null = null;

          // 策略 1：PDF 書籤直接比對（最準確）
          if (bookmarkMap.size > 0) {
            fp = findPageByBookmark(rawTitle2);
            if (fp != null) console.log(`[startRecalcJob] 章「${rawTitle2}」書籤找到第 ${fp} 頁`);
          }

          // 策略 2：tocCode 搜尋頁眉（舊方法 fallback）
          if (fp == null && tocCodeMap.size > 0) {
            const normTitle2 = normalize(rawTitle2);
            for (const [normKey, code] of tocCodeMap) {
              if (normTitle2.includes(normKey) || normKey.includes(normTitle2.slice(0, 6))) {
                fp = findPageByTocCode(code, pageIndex, fullText, contentStartPage);
                if (fp != null) { console.log(`[startRecalcJob] 章「${rawTitle2}」 tocCode=${code} 找到第 ${fp} 頁`); break; }
              }
            }
          }

          // 策略 3：全文搜尋章節標題
          if (fp == null) {
            const normTitle2 = normalize(rawTitle2);
            const cands: string[] = [normTitle2];
            const core2 = normalize(rawTitle2.replace(/^\u7b2c[\u96f6\u3007\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\d]+[\u7ae0\u90e8\u7bc7\u7de8]\s*/u, ''));
            if (core2 && core2 !== normTitle2) cands.push(core2);
            for (const pi of pageIndex) {
              if (pi.page < lastChapterStartPage) continue;
              const pageText = normalize(fullText.slice(pi.startChar, pi.endChar));
              if (cands.some(c => pageText.includes(c))) { fp = pi.page; break; }
            }
          }

          if (fp != null) {
            await db3.update(smartBookChapters).set({ startPage: fp }).where(eq(smartBookChapters.id, parentCh.id));
            chapterMap.set(parentCh.id, { ...parentCh, startPage: fp });
            lastChapterStartPage = fp;
          }
        }

        // 第一階段完成後，重新讀取所有章節資料
        const refreshedChapters = await db3.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, input.id));
        const refreshedMap = new Map<number, typeof refreshedChapters[0]>();
        for (const ch of refreshedChapters) refreshedMap.set(ch.id, ch);
        const parentChsSortedForEnd = refreshedChapters
          .filter(ch => ch.parentChapterId == null)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        for (let i = 0; i < parentChsSortedForEnd.length; i++) {
          const curCh = parentChsSortedForEnd[i];
          const nextCh = parentChsSortedForEnd[i + 1];
          const computedEndPage = nextCh?.startPage ? nextCh.startPage - 1 : totalPages;
          if (computedEndPage > 0) {
            await db3.update(smartBookChapters).set({ endPage: computedEndPage }).where(eq(smartBookChapters.id, curCh.id));
            refreshedMap.set(curCh.id, { ...curCh, endPage: computedEndPage });
          }
        }
        for (const [k, v] of refreshedMap) chapterMap.set(k, v);

        // 5. 第二階段：換算節頁碼（用 tocCode 搜尋頁焉）
        const totalSections = sections.length;
        let processedCount = 0;
        const lastSectionPageByChapter = new Map<number, number>();
        for (const sec of sections) {
          if (processedCount > 0 && processedCount % 20 === 0) {
            const [freshStatus] = await db3.select({ processingStatus: smartBooks.processingStatus })
              .from(smartBooks).where(eq(smartBooks.id, input.id));
            if (!freshStatus || freshStatus.processingStatus !== 'processing') {
              console.log(`[startRecalcJob] ${jobId} 已被強制停止，中止執行`);
              return;
            }
          }
          const parentCh = sec.parentChapterId ? chapterMap.get(sec.parentChapterId) : null;
          if (!parentCh) { notFoundCount++; processedCount++; notFoundSectionsJob.push({ id: sec.id, title: sec.title || '', parentTitle: '', searchRange: '無父章' }); continue; }
          const parentStart = (parentCh.startPage && parentCh.startPage > 0) ? parentCh.startPage : contentStartPage;
          const parentEnd = parentCh.endPage || totalPages;
          // effectiveStart 必須 >= contentStartPage，防止在目錄頁找到節碼
          const effectiveStart = Math.max(input.overrideStart ?? parentStart, contentStartPage);
          const effectiveEnd = input.overrideEnd ?? parentEnd;
          const lastSecPage = lastSectionPageByChapter.get(parentCh.id);
          const secSearchStart = lastSecPage ? Math.max(effectiveStart, lastSecPage) : effectiveStart;

          const rawTitle = sec.title || '';
          const normTitle = normalize(rawTitle);
          let foundPage: number | null = null;

          // 策略 1：PDF 書籤直接比對（最準確）
          if (bookmarkMap.size > 0) {
            foundPage = findPageByBookmark(rawTitle);
            if (foundPage != null) {
              // 驗證頁碼在章節範圍內
              if (foundPage < effectiveStart || foundPage > effectiveEnd) {
                console.log(`[startRecalcJob] 節「${rawTitle}」書籤頁碼 ${foundPage} 超出章範圍 ${effectiveStart}~${effectiveEnd}，改用其他方法`);
                foundPage = null;
              } else {
                console.log(`[startRecalcJob] 節「${rawTitle}」書籤找到第 ${foundPage} 頁`);
              }
            }
          }

          // 策略 2：tocCode 搜尋頁焉
          if (foundPage == null && tocCodeMap.size > 0) {
            for (const [normKey, code] of tocCodeMap) {
              if (normTitle.includes(normKey) || normKey.includes(normTitle.slice(0, 6))) {
                const pg = findPageByTocCode(code, pageIndex, fullText, secSearchStart, effectiveEnd);
                if (pg != null) {
                  foundPage = pg;
                  await db3.update(smartBookChapters).set({ tocCode: code }).where(eq(smartBookChapters.id, sec.id));
                  console.log(`[startRecalcJob] 節「${rawTitle}」 tocCode=${code} 找到第 ${pg} 頁`);
                  break;
                }
              }
            }
          }

          // 策略 3：用完整名稱搜尋頁面文字
          if (foundPage == null) {
            const cands2: string[] = [normTitle];
            const core3 = normalize(rawTitle.replace(/^[\u7b2c\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341\u767e\u96f6\u3007\u58f9\u8cb3\u53c3\u8082\u4f0d\u9678\u67d2\u634c\u7396\d]+[\u7bc0\u7ae0\u7bc7\u9805]\s*/u, ''));
            if (core3 && core3 !== normTitle) cands2.push(core3);
            const pagesInRange = pageIndex.filter((pi: any) => pi.page >= secSearchStart && pi.page <= effectiveEnd);
            for (const pi of pagesInRange) {
              const pageText = normalize(fullText.slice(pi.startChar, pi.endChar));
              if (cands2.some(c => pageText.includes(c))) { foundPage = pi.page; break; }
            }
          }

          if (foundPage !== null) {
            await db3.update(smartBookChapters).set({ startPage: foundPage }).where(eq(smartBookChapters.id, sec.id));
            fixedCount++;
            lastSectionPageByChapter.set(parentCh.id, foundPage);
            fixedSectionsJob.push({ id: sec.id, title: rawTitle, page: foundPage, parentTitle: parentCh.title || '' });
          } else {
            notFoundCount++;
            notFoundSectionsJob.push({ id: sec.id, title: rawTitle, parentTitle: parentCh.title || '', searchRange: `第${effectiveStart}~${effectiveEnd}頁` });
          }
          processedCount++;
          if (processedCount % 10 === 0) {
            await db3.update(smartBooks).set({
              processingStep: `正在換算節頁碼：${processedCount} / ${totalSections} 個節（已找到 ${fixedCount} 個）`,
            }).where(eq(smartBooks.id, input.id));
          }
        }

        // 把統計數字存到 processingStep（只存數字，避免節清單過長導致 SQL 失敗）
        const summaryPayload = JSON.stringify({
          fixedCount,
          notFoundCount,
          total: totalSections,
        });
        await db3.update(smartBooks).set({
          processingStatus: 'ready',
          processingStep: `RECALC_DONE:${summaryPayload}`,
        }).where(eq(smartBooks.id, input.id));
        console.log(`[startRecalcJob] ${jobId} 完成：${fixedCount} 個節已更新`);
      } catch (e: any) {
        console.error(`[startRecalcJob] ${jobId} 失敗:`, e.message);
        await db3.update(smartBooks).set({
          processingStatus: 'ready', // 不要讓書本卡在 processing
          processingStep: `節頁碼換算失敗：${e.message?.slice(0, 200)}`,
        }).where(eq(smartBooks.id, input.id)).catch(() => {});
      } finally {
        // 清理臨時 PDF 檔案
        if (tmpPath) { try { fs.unlinkSync(tmpPath); } catch {} }
      }
    });

    return { jobId, message: '已開始換算節頁碼（背景執行）' };
  }),

  /**
   * 輪詢換算節頁碼 Job 狀態
   */
  getRecalcJobStatus: adminProcedure.input(z.object({
    id: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select({
      processingStatus: smartBooks.processingStatus,
      processingStep: smartBooks.processingStep,
    }).from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    return {
      status: book.processingStatus,
      message: book.processingStep || '',
      isDone: book.processingStatus === 'ready',
      isFailed: book.processingStatus === 'failed',
    };
  }),

  /** 查詢學生驗證記錄 */
  getVerificationRecords: adminProcedure.input(z.object({
    bookId: z.number().optional(),
    status: z.enum(['pending', 'passed', 'failed', 'all']).default('all'),
    page: z.number().default(1),
    pageSize: z.number().default(20),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const conditions: any[] = [];
    if (input.bookId) conditions.push(eq(smartBookVerifications.bookId, input.bookId));
    if (input.status !== 'all') conditions.push(eq(smartBookVerifications.status, input.status as any));

    const offset = (input.page - 1) * input.pageSize;

    const records = await db2
      .select({
        id: smartBookVerifications.id,
        bookId: smartBookVerifications.bookId,
        userId: smartBookVerifications.userId,
        status: smartBookVerifications.status,
        attemptCount: smartBookVerifications.attemptCount,
        passedAt: smartBookVerifications.passedAt,
        expiredAt: smartBookVerifications.expiredAt,
        createdAt: smartBookVerifications.createdAt,
        bookTitle: smartBooks.title,
        userName: users.name,
        userNickname: users.nickname,
        userEmail: users.email,
      })
      .from(smartBookVerifications)
      .leftJoin(smartBooks, eq(smartBookVerifications.bookId, smartBooks.id))
      .leftJoin(users, eq(smartBookVerifications.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(smartBookVerifications.createdAt))
      .limit(input.pageSize)
      .offset(offset);

    const [{ total }] = await db2
      .select({ total: count() })
      .from(smartBookVerifications)
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    return { records, total, page: input.page, pageSize: input.pageSize };
  }),

  /** AI 自動拆分章節為子主題 */
  autoSplitChapter: adminProcedure.input(z.object({
    chapterId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId));
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, chapter.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    // 標記為拆分中
    await db2.update(smartBookChapters).set({ splitStatus: "splitting" }).where(eq(smartBookChapters.id, input.chapterId));
    // 取得章節文字（最多 8000 字）
    let chapterText = "";
    if (book.extractedText && book.pageIndex) {
      const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
      const startEntry = pageIndex.find(p => p.page === chapter.startPage);
      const endEntry = pageIndex.find(p => p.page === chapter.endPage);
      if (startEntry && endEntry) {
        chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
      }
    }
    const totalPages = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
    const suggestedCount = Math.max(2, Math.min(8, Math.ceil(totalPages / 6)));
    let subTopics: Array<{ title: string; startPage: number; endPage: number; summary: string }> = [];

    // ===【新策略】讓 AI 只識別節標題，系統自己掃描 pageIndex 找 PDF 頁碼===
    // 不依賴任何頁碼（目錄頁碼/書籤頁碼都可能是書本印刷頁碼，與 pageIndex.page 不同）
    // Step 1: 取得章節的完整文字（用於 AI 識別標題 + 系統掃描定位）
    let fullChapterText = "";
    let pageIndexWithText: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
    if (book.extractedText && book.pageIndex) {
      const pageIdx = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
      const startEntry = pageIdx.find(p => p.page === chapter.startPage) || pageIdx.find(p => p.page >= chapter.startPage);
      const endEntry = pageIdx.find(p => p.page === chapter.endPage) || [...pageIdx].reverse().find(p => p.page <= chapter.endPage);
      if (startEntry && endEntry) {
        fullChapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar);
      }
      // 建立帶文字的 pageIndex（只含章節範圍內的頁）
      pageIndexWithText = pageIdx
        .filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage)
        .map(p => ({
          ...p,
          text: book.extractedText!.slice(p.startChar, p.endChar),
        }));
    }

    // Step 2: AI 只識別節標題（不要求頁碼）
    let sectionTitles: Array<{ title: string; summary: string }> = [];
    {
      const systemPrompt = `你是一位專業的教材編輯，負責識別書本章節中的各個節標題。
重要規則：
1. 從章節內容中找出所有節標題，例如「第一節 XXX」「一、XXX」「二、XXX」「第X節 XXX」等
2. 保留完整的原始節名，不要縮短或改寫（例如「第三節 會計編製基礎」「一、財務報表編製之基礎」）
3. 不要自創節名，只使用文字中實際出現的標題
4. 不需要提供頁碼，系統會自動定位
5. 每個節的 summary 用一句話說明核心內容
請以 JSON 陣列格式回傳，不要有任何其他文字。`;
      const userPrompt = `書名：《${book.title}》
章節：${chapter.title}（共 ${totalPages} 頁）

章節內容（請從中找出所有節標題）：
${fullChapterText.slice(0, 10000) || "（無法取得文字內容）"}

請找出此章節中所有的節標題，以 JSON 陣列格式回傳：
[
  { "title": "第一節 會計定義", "summary": "說明會計的定義與功能" },
  { "title": "一、財務報表編製之基礎", "summary": "說明應計基礎與現金基礎的差異" },
  ...
]
注意：
- title 必須是文字中實際出現的完整標題文字
- 找出【所有】節標題，一個都不能遺漏
- 不要提供頁碼，只要標題和摘要`;
      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        });
        const content = response?.choices?.[0]?.message?.content || "";
        let parsed: any = null;
        try { parsed = JSON.parse(content); } catch {
          const match = content.match(/\[\s*\{[\s\S]*\}\s*\]/m);
          if (match) { try { parsed = JSON.parse(match[0]); } catch { parsed = null; } }
        }
        if (Array.isArray(parsed) && parsed.length >= 1) {
          sectionTitles = parsed;
          console.log(`[autoSplitChapter] AI 識別節標題: ${sectionTitles.map(s => s.title).join(', ')}`);
        }
      } catch (err) {
        console.error('[autoSplitChapter] AI 識別節標題失敗:', err);
      }
    }

    // Step 3: 系統掃描 pageIndex，用節標題定位 PDF 頁碼
    if (sectionTitles.length >= 1 && pageIndexWithText.length > 0) {
      let searchFrom = chapter.startPage;
      const located: Array<{ title: string; summary: string; pdfPage: number }> = [];
      for (const sec of sectionTitles) {
        // 嘗試多種匹配策略：完整標題 → 去掉標點後的關鍵詞 → 前10字
        const candidates = [
          sec.title,
          sec.title.replace(/[，。、：:]/g, '').trim(),
          sec.title.slice(0, 10).trim(),
          sec.title.replace(/^[一二三四五六七八九十百千萬第\d]+[、節]\s*/, '').trim().slice(0, 8), // 去掉序號後的核心詞
        ].filter(k => k.length >= 2);

        const normalizeStr = (s: string) => s.replace(/[\s\-─—　]/g, '');
        let foundPage: number | null = null;
        for (const keyword of candidates) {
          const normalizedKeyword = normalizeStr(keyword);
          const pages = pageIndexWithText.filter(p => p.page >= searchFrom);
          for (const p of pages) {
            if (p.text.includes(keyword) || normalizeStr(p.text).includes(normalizedKeyword)) {
              foundPage = p.page;
              break;
            }
          }
          if (foundPage !== null) break;
        }
        const pdfPage = foundPage ?? searchFrom;
        located.push({ title: sec.title, summary: sec.summary, pdfPage });
        searchFrom = pdfPage + 1;
        console.log(`[autoSplitChapter] 節「${sec.title.slice(0,12)}」→ PDF第${pdfPage}頁 (found=${foundPage !== null})`);
      }
      // 組合成 subTopics（endPage = 下一節 startPage - 1）
      subTopics = located.map((loc, idx) => ({
        title: loc.title,
        summary: loc.summary,
        startPage: loc.pdfPage,
        endPage: idx < located.length - 1 ? located[idx + 1].pdfPage - 1 : chapter.endPage,
      }));
    }

    // === 備用：AI 直接給頁碼（舊邏輯，僅在標題掃描失敗時使用）===
    if (subTopics.length < 2) {
      console.log('[autoSplitChapter] 標題掃描失敗，使用備用 AI 頁碼估算');
      const systemPrompt = `你是一位專業的教材編輯，負責將書本章節拆分為子主題。
重要規則：
1. 必須依照書本原始目錄的節（一、二、三、四...）來拆分，不要自創節名
2. 從章節內容中找出「一、」「二、」「三、」等節標題，以此作為子主題名稱
3. 若找不到明確的節標題，才可以自行命名
4. 頁碼要根據節標題在文字中出現的位置來估算
5. 標題保留原始節名（如「一、定義與介紹」），不要縮短
請以 JSON 陣列格式回傳，不要有任何其他文字。`;
      const userPrompt = `書名：《${book.title}》
章節：${chapter.title}（第 ${chapter.startPage}-${chapter.endPage} 頁，共 ${totalPages} 頁）
建議拆分為 ${suggestedCount} 個子主題。

章節內容節錄（請從中找出「一、」「二、」「三、」等節標題）：
${chapterText || "（無法取得文字內容，請根據章節標題和頁數範圍合理推測）"}

請將此章節依照書本目錄的節拆分，以 JSON 陣列格式回傳：
[
  { "title": "一、定義與介紹", "startPage": 起始頁, "endPage": 結束頁, "summary": "一句話說明此節的核心內容" },
  ...
]
注意：
- startPage 必須 >= ${chapter.startPage}，endPage 必須 <= ${chapter.endPage}
- 所有子主題的頁碼範圍必須連續且不重疊
- 第一個子主題的 startPage = ${chapter.startPage}，最後一個的 endPage = ${chapter.endPage}
- 標題請使用書本原始節名（如「一、定義與介紹」「二、資料庫與檔案系統」等）`;
      try {
        const response = await invokeLLM({
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        });
        const content = response?.choices?.[0]?.message?.content || "";
        let parsed: any = null;
        try { parsed = JSON.parse(content); } catch {
          const match = content.match(/\[\s*\{[\s\S]*\}\s*\]/m);
          if (match) { try { parsed = JSON.parse(match[0]); } catch { parsed = null; } }
        }
        if (Array.isArray(parsed)) {
          subTopics = parsed;
        } else if (parsed && Array.isArray(parsed.subtopics)) {
          subTopics = parsed.subtopics;
        } else if (parsed && Array.isArray(parsed.topics)) {
          subTopics = parsed.topics;
        }
      } catch (err) {
        await db2.update(smartBookChapters).set({ splitStatus: "none" }).where(eq(smartBookChapters.id, input.chapterId));
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 分析失敗，請稍後再試" });
      }
    }
    if (!subTopics || subTopics.length < 2) {
      await db2.update(smartBookChapters).set({ splitStatus: "none" }).where(eq(smartBookChapters.id, input.chapterId));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 無法有效拆分此章節，請手動調整" });
    }

    // 刪除舊的子主題（若有）
    await db2.delete(smartBookChapters).where(eq(smartBookChapters.parentChapterId, input.chapterId));
    // 取得目前最大 sortOrder
    const existing = await db2
      .select({ sortOrder: smartBookChapters.sortOrder })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, chapter.bookId))
      .orderBy(desc(smartBookChapters.sortOrder))
      .limit(1);
    let nextSortOrder = (existing[0]?.sortOrder ?? -1) + 1;
    // 建立子主題章節
    for (let i = 0; i < subTopics.length; i++) {
      const st = subTopics[i];
      await db2.insert(smartBookChapters).values({
        bookId: chapter.bookId,
        chapterNumber: chapter.chapterNumber,
        title: st.title,
        startPage: Math.max(chapter.startPage, Number(st.startPage) || chapter.startPage),
        endPage: Math.min(chapter.endPage, Number(st.endPage) || chapter.endPage),
        summary: st.summary || null,
        sortOrder: nextSortOrder++,
        parentChapterId: input.chapterId,
        splitStatus: "none",
      });
    }
    // 標記父章節為已拆分
    await db2.update(smartBookChapters).set({ splitStatus: "done" }).where(eq(smartBookChapters.id, input.chapterId));
    return { success: true, count: subTopics.length, subTopics };
  }),

  /** 取得章節的子主題列表 */
  getSubTopics: adminProcedure.input(z.object({
    chapterId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const subTopics = await db2
      .select()
      .from(smartBookChapters)
      .where(eq(smartBookChapters.parentChapterId, input.chapterId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
    // 取得父章節所屬書本，用於提取文字預覽
    const [parentChapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId));
    let bookExtractedText: string | null = null;
    let bookPageIndex: Array<{ page: number; startChar: number; endChar: number }> | null = null;
    if (parentChapter) {
      const [book] = await db2.select({ extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex }).from(smartBooks).where(eq(smartBooks.id, parentChapter.bookId));
      if (book) {
        bookExtractedText = book.extractedText;
        bookPageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
      }
    }
    // 為每個子節加入文字預覽（第一頁前50字，去除空白換行）
    const subTopicsWithPreview = subTopics.map(st => {
      let preview = "";
      if (bookExtractedText && bookPageIndex && st.startPage) {
        const pageEntry = bookPageIndex.find(p => p.page === st.startPage)
          || bookPageIndex.find(p => p.page >= st.startPage);
        if (pageEntry) {
          const rawText = bookExtractedText.slice(pageEntry.startChar, pageEntry.startChar + 300);
          preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 60);
        }
      }
      return { ...st, preview };
    });
    return { subTopics: subTopicsWithPreview };
  }),

  /** 清除章節的子主題（重置拆分） */
  clearSubTopics: adminProcedure.input(z.object({
    chapterId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookChapters).where(eq(smartBookChapters.parentChapterId, input.chapterId));
    await db2.update(smartBookChapters).set({ splitStatus: "none" }).where(eq(smartBookChapters.id, input.chapterId));
    return { success: true };
  }),

  /** 批次 AI 自動拆分書本所有長章節 */
  batchSplitChapters: adminProcedure.input(z.object({
    bookId: z.number(),
    minPages: z.number().default(8),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    // 取得所有主章節（無 parentChapterId）
    const allChapters = await db2
      .select()
      .from(smartBookChapters)
      .where(and(
        eq(smartBookChapters.bookId, input.bookId),
        isNull(smartBookChapters.parentChapterId),
      ))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
    // 篩選需要拆分的章節
    const toSplit = allChapters.filter(ch => {
      const pages = (ch.endPage || ch.startPage) - ch.startPage + 1;
      return pages >= input.minPages && ch.splitStatus !== "done";
    });
    if (toSplit.length === 0) {
      return { success: true, processed: 0, skipped: allChapters.length, failed: 0, results: [] };
    }
    let processed = 0;
    let failed = 0;
    const results: Array<{ chapterId: number; title: string; status: "done" | "failed"; count?: number; error?: string }> = [];
    for (const chapter of toSplit) {
      try {
        await db2.update(smartBookChapters).set({ splitStatus: "splitting" }).where(eq(smartBookChapters.id, chapter.id));
        let chapterText = "";
        if (book.extractedText && book.pageIndex) {
          const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
          const startEntry = pageIndex.find(p => p.page === chapter.startPage);
          const endEntry = pageIndex.find(p => p.page === chapter.endPage);
          if (startEntry && endEntry) {
            chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
          }
        }
        const totalPgs = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
        // 取得章節完整文字和帶文字的 pageIndex（與 batchReSplitChapters 一致）
        let pageIndexWithText: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
        if (book.extractedText && book.pageIndex) {
          const pageIdx = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
          pageIndexWithText = pageIdx
            .filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage)
            .map(p => ({ ...p, text: book.extractedText!.slice(p.startChar, p.endChar) }));
        }
        // AI 識別節標題（不猜頁碼，由程式碼掃描定位）
        let sectionTitles: Array<{ title: string; summary: string }> = [];
        const response = await invokeLLM({
          messages: [
            { role: "system", content: `你是一位專業的教材編輯，負責識別書本章節中的各個節標題。
重要規則：
1. 從章節內容中找出所有節標題，例如「第一節 XXX」「一、XXX」「二、XXX」「第X節 XXX」等
2. 保留完整的原始節名，不要縮短或改寫
3. 不要自創節名，只使用文字中實際出現的標題
4. 不需要提供頁碼，系統會自動定位
5. 每個節的 summary 用一句話說明核心內容
請以 JSON 陣列格式回傳，不要有任何其他文字。` },
            { role: "user", content: `書名：《${book.title}》\n章節：${chapter.title}（共 ${totalPgs} 頁）\n\n章節內容（請從中找出所有節標題）：\n${chapterText.slice(0, 10000) || "（無法取得文字內容）"}\n\n請找出此章節中所有的節標題，以 JSON 陣列格式回傳：\n[\n  { "title": "第一節 會計定義", "summary": "說明會計的定義與功能" },\n  ...\n]` },
          ],
        });
        const content = response?.choices?.[0]?.message?.content || "";
        let parsed: any = null;
        try { parsed = JSON.parse(content); } catch {
          const m = content.match(/\[\s*\{[\s\S]*\}\s*\]/m);
          if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
        }
        if (Array.isArray(parsed) && parsed.length >= 1) sectionTitles = parsed;
        else if (parsed?.subtopics) sectionTitles = parsed.subtopics;
        else if (parsed?.topics) sectionTitles = parsed.topics;
        if (sectionTitles.length < 1) throw new Error("AI 無法識別節標題");
        // 標題掃描定位（與 batchReSplitChapters 一致）
        let searchFrom = chapter.startPage;
        const located: Array<{ title: string; summary: string; pdfPage: number }> = [];
        for (const sec of sectionTitles) {
          const candidates = [
            sec.title,
            sec.title.replace(/[，。、：:]/g, '').trim(),
            sec.title.slice(0, 10).trim(),
            sec.title.replace(/^[一二三四五六七八九十百千萬第\d]+[、節]\s*/, '').trim().slice(0, 8),
          ].filter(k => k.length >= 2);
          const normalizeStr2 = (s: string) => s.replace(/[\s\-─—　]/g, '');
          let foundPage: number | null = null;
          for (const keyword of candidates) {
            const normalizedKeyword2 = normalizeStr2(keyword);
            const pages = pageIndexWithText.filter(p => p.page >= searchFrom);
            for (const p of pages) {
              if (p.text.includes(keyword) || normalizeStr2(p.text).includes(normalizedKeyword2)) { foundPage = p.page; break; }
            }
            if (foundPage !== null) break;
          }
          const pdfPage = foundPage ?? searchFrom;
          located.push({ title: sec.title, summary: sec.summary, pdfPage });
          searchFrom = pdfPage + 1;
        }
        let subTopics: Array<{ title: string; startPage: number; endPage: number; summary: string }> = located.map((loc, idx) => ({
          title: loc.title,
          summary: loc.summary,
          startPage: loc.pdfPage,
          endPage: idx < located.length - 1 ? located[idx + 1].pdfPage - 1 : chapter.endPage,
        }));
        if (!subTopics || subTopics.length < 2) throw new Error("AI 無法有效拆分");
        await db2.delete(smartBookChapters).where(eq(smartBookChapters.parentChapterId, chapter.id));
        const existing2 = await db2
          .select({ sortOrder: smartBookChapters.sortOrder })
          .from(smartBookChapters)
          .where(eq(smartBookChapters.bookId, input.bookId))
          .orderBy(desc(smartBookChapters.sortOrder))
          .limit(1);
        let nextSortOrder = (existing2[0]?.sortOrder ?? -1) + 1;
        for (const st of subTopics) {
          await db2.insert(smartBookChapters).values({
            bookId: input.bookId,
            chapterNumber: chapter.chapterNumber,
            title: st.title,
            startPage: Math.max(chapter.startPage, Number(st.startPage) || chapter.startPage),
            endPage: Math.min(chapter.endPage, Number(st.endPage) || chapter.endPage),
            summary: st.summary || null,
            sortOrder: nextSortOrder++,
            parentChapterId: chapter.id,
            splitStatus: "none",
          });
        }
        await db2.update(smartBookChapters).set({ splitStatus: "done" }).where(eq(smartBookChapters.id, chapter.id));
        processed++;
        results.push({ chapterId: chapter.id, title: chapter.title, status: "done", count: subTopics.length });
      } catch (err: any) {
        await db2.update(smartBookChapters).set({ splitStatus: "none" }).where(eq(smartBookChapters.id, chapter.id));
        failed++;
        results.push({ chapterId: chapter.id, title: chapter.title, status: "failed", error: err?.message || "未知錯誤" });
      }
    }
    return { success: true, processed, skipped: allChapters.length - toSplit.length, failed, results };
  }),

  /** 重新拆分所有已拆分的章節（使用新的標題揃描邏輯） */
  batchReSplitChapters: adminProcedure.input(z.object({
    bookId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    // 取得所有已拆分的主章節（splitStatus === "done"）
    const allChapters = await db2
      .select()
      .from(smartBookChapters)
      .where(and(
        eq(smartBookChapters.bookId, input.bookId),
        isNull(smartBookChapters.parentChapterId),
        eq(smartBookChapters.splitStatus, "done"),
      ))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
    if (allChapters.length === 0) {
      return { success: true, processed: 0, failed: 0, results: [] };
    }
    let processed = 0;
    let failed = 0;
    const results: Array<{ chapterId: number; title: string; status: "done" | "failed"; count?: number; error?: string }> = [];
    for (const chapter of allChapters) {
      try {
        await db2.update(smartBookChapters).set({ splitStatus: "splitting" }).where(eq(smartBookChapters.id, chapter.id));
        // 取得章節完整文字和帶文字的 pageIndex
        let fullChapterText = "";
        let pageIndexWithText: Array<{ page: number; startChar: number; endChar: number; text: string }> = [];
        if (book.extractedText && book.pageIndex) {
          const pageIdx = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
          const startEntry = pageIdx.find(p => p.page === chapter.startPage) || pageIdx.find(p => p.page >= chapter.startPage);
          const endEntry = pageIdx.find(p => p.page === chapter.endPage) || [...pageIdx].reverse().find(p => p.page <= chapter.endPage);
          if (startEntry && endEntry) {
            fullChapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar);
          }
          pageIndexWithText = pageIdx
            .filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage)
            .map(p => ({ ...p, text: book.extractedText!.slice(p.startChar, p.endChar) }));
        }
        const totalPages = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
        // AI 識別節標題
        let sectionTitles: Array<{ title: string; summary: string }> = [];
        const response = await invokeLLM({
          messages: [
            { role: "system", content: `你是一位專業的教材編輯，負責識別書本章節中的各個節標題。
重要規則：
1. 從章節內容中找出所有節標題，例如「第一節 XXX」「一、XXX」「二、XXX」「第X節 XXX」等
2. 保留完整的原始節名，不要縮短或改寫
3. 不要自創節名，只使用文字中實際出現的標題
4. 不需要提供頁碼，系統會自動定位
5. 每個節的 summary 用一句話說明核心內容
請以 JSON 陣列格式回傳，不要有任何其他文字。` },
            { role: "user", content: `書名：《${book.title}》\n章節：${chapter.title}（共 ${totalPages} 頁）\n\n章節內容（請從中找出所有節標題）：\n${fullChapterText.slice(0, 10000) || "（無法取得文字內容）"}\n\n請找出此章節中所有的節標題，以 JSON 陣列格式回傳：\n[\n  { "title": "第一節 會計定義", "summary": "說明會計的定義與功能" },\n  ...\n]` },
          ],
        });
        const content = response?.choices?.[0]?.message?.content || "";
        let parsed: any = null;
        try { parsed = JSON.parse(content); } catch {
          const m = content.match(/\[\s*\{[\s\S]*\}\s*\]/m);
          if (m) { try { parsed = JSON.parse(m[0]); } catch { parsed = null; } }
        }
        if (Array.isArray(parsed) && parsed.length >= 1) sectionTitles = parsed;
        else if (parsed?.subtopics) sectionTitles = parsed.subtopics;
        else if (parsed?.topics) sectionTitles = parsed.topics;
        if (sectionTitles.length < 1) throw new Error("AI 無法識別節標題");
        // 標題揃描定位
        let searchFrom = chapter.startPage;
        const located: Array<{ title: string; summary: string; pdfPage: number }> = [];
        for (const sec of sectionTitles) {
          const candidates = [
            sec.title,
            sec.title.replace(/[，。、：:]/g, '').trim(),
            sec.title.slice(0, 10).trim(),
            sec.title.replace(/^[一二三四五六七八九十百千萬第\d]+[、節]\s*/, '').trim().slice(0, 8),
          ].filter(k => k.length >= 2);
          const normalizeStr2 = (s: string) => s.replace(/[\s\-─—　]/g, '');
          let foundPage: number | null = null;
          for (const keyword of candidates) {
            const normalizedKeyword2 = normalizeStr2(keyword);
            const pages = pageIndexWithText.filter(p => p.page >= searchFrom);
            for (const p of pages) {
              if (p.text.includes(keyword) || normalizeStr2(p.text).includes(normalizedKeyword2)) { foundPage = p.page; break; }
            }
            if (foundPage !== null) break;
          }
          const pdfPage = foundPage ?? searchFrom;
          located.push({ title: sec.title, summary: sec.summary, pdfPage });
          searchFrom = pdfPage + 1;
        }
        const subTopics = located.map((loc, idx) => ({
          title: loc.title,
          summary: loc.summary,
          startPage: loc.pdfPage,
          endPage: idx < located.length - 1 ? located[idx + 1].pdfPage - 1 : chapter.endPage,
        }));
        if (subTopics.length < 1) throw new Error("無法定位節邊界");
        // 删除舊子主題並重新插入
        await db2.delete(smartBookChapters).where(eq(smartBookChapters.parentChapterId, chapter.id));
        const existing2 = await db2
          .select({ sortOrder: smartBookChapters.sortOrder })
          .from(smartBookChapters)
          .where(eq(smartBookChapters.bookId, input.bookId))
          .orderBy(desc(smartBookChapters.sortOrder))
          .limit(1);
        let nextSortOrder = (existing2[0]?.sortOrder ?? -1) + 1;
        for (const st of subTopics) {
          await db2.insert(smartBookChapters).values({
            bookId: input.bookId,
            chapterNumber: chapter.chapterNumber,
            title: st.title,
            startPage: Math.max(chapter.startPage, Number(st.startPage) || chapter.startPage),
            endPage: Math.min(chapter.endPage, Number(st.endPage) || chapter.endPage),
            summary: st.summary || null,
            sortOrder: nextSortOrder++,
            parentChapterId: chapter.id,
            splitStatus: "none",
          });
        }
        await db2.update(smartBookChapters).set({ splitStatus: "done" }).where(eq(smartBookChapters.id, chapter.id));
        processed++;
        results.push({ chapterId: chapter.id, title: chapter.title, status: "done", count: subTopics.length });
      } catch (err: any) {
        await db2.update(smartBookChapters).set({ splitStatus: "none" }).where(eq(smartBookChapters.id, chapter.id));
        failed++;
        results.push({ chapterId: chapter.id, title: chapter.title, status: "failed", error: err?.message || "未知錯誤" });
      }
    }
    return { success: true, processed, failed, results };
  }),

  /** 取得書本的某頁文字（用於管理員預覽） */
  getPageText: adminProcedure.input(z.object({
    bookId: z.number(),
    page: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2
      .select({ pageIndex: smartBooks.pageIndex, extractedText: smartBooks.extractedText })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId));

    if (!book || !book.pageIndex || !book.extractedText) {
      return { text: "" };
    }

    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
    const entry = pageIndex.find(p => p.page === input.page);
    if (!entry) return { text: "" };

    const text = book.extractedText.slice(entry.startChar, entry.endChar);
    return { text };
  }),

  /** 管理員觸發 AI 生成章節常見 Q&A */
  generateChapterQA: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    force: z.boolean().optional(), // 強制重新生成
    questionCount: z.number().min(1).max(20).optional(), // 自訂題數，預設 5
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 強制重新生成時，先刪除舊資料
    if (input.force) {
      await db2.delete(smartBookChapterQA).where(and(
        eq(smartBookChapterQA.bookId, input.bookId),
        eq(smartBookChapterQA.chapterId, input.chapterId),
      ));
    } else {
      const existing = await db2
        .select({ id: smartBookChapterQA.id })
        .from(smartBookChapterQA)
        .where(and(
          eq(smartBookChapterQA.bookId, input.bookId),
          eq(smartBookChapterQA.chapterId, input.chapterId),
        ))
        .limit(1);
      if (existing.length > 0) return { generated: false, message: "已有 Q&A" };
    }

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });

    let chapterText = "";
    if (book.pageIndex) {
      const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number; text?: string }>;
      const startPdfPage = chapter.startPage;
      const endPdfPage = chapter.endPage;
      const relevantPages = pageIndex.filter(p => p.page >= startPdfPage && p.page <= endPdfPage);
      // 優先使用 pageIndex 裡的 text 欄位，若無則從 extractedText 切片
      chapterText = relevantPages.map(p => {
        if (p.text) return p.text;
        if (book.extractedText) return book.extractedText.slice(p.startChar, p.endChar);
        return '';
      }).join("\n");
      if (chapterText.length > 8000) chapterText = chapterText.slice(0, 8000);
    }

    if (!chapterText) return { generated: false, message: "無章節內容" };

    const qCount = input.questionCount ?? 5;
    const prompt = `你是《${book.title}》的 AI 家教老師。請根據以下章節內容，生成 ${qCount} 個學生最常問的問題與清楚詳細的答案。

章節：${chapter.title}

【章節內容】
${chapterText}

請以 JSON 格式回覆，格式如下：
{
  "qa": [
    { "question": "問題（可在開頭標示「[主題名]」）", "answer": "詳細答案" },
    ...
  ]
}

要求：1.問題要是學生真正會困惑的核心概念 2.問題可在開頭標示「[主題名]」方便分類 3.答案要清楚完整口語化 4.答案不要引用頁碼 5.每個答案至少 3-5 句`;

    let response;
    try {
      response = await invokeLLM({
        messages: [
          { role: "system", content: "你是一位專業的教育 AI，擅長生成清楚易懂的學習 Q&A。" },
          { role: "user", content: prompt },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "chapter_qa",
            strict: true,
            schema: {
              type: "object",
              properties: {
                qa: {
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
              required: ["qa"],
              additionalProperties: false,
            },
          },
        },
      });
    } catch (e) {
      console.error("[generateChapterQA admin] LLM error:", e);
      return { generated: false, message: "AI 生成失敗" };
    }

    const content = response?.choices?.[0]?.message?.content;
    if (!content) return { generated: false, message: "AI 無回應" };

    let qaData: { qa: Array<{ question: string; answer: string }> };
    try {
      qaData = typeof content === "string" ? JSON.parse(content) : content;
    } catch (e) {
      return { generated: false, message: "解析失敗" };
    }

    if (!qaData.qa || qaData.qa.length === 0) return { generated: false, message: "無 Q&A 資料" };

    await db2.insert(smartBookChapterQA).values(
      qaData.qa.map((item, idx) => ({
        bookId: input.bookId,
        chapterId: input.chapterId,
        question: item.question,
        answer: item.answer,
        sortOrder: idx,
      }))
    );

    return { generated: true, count: qaData.qa.length };
  }),

  batchGenerateQA: adminProcedure.input(z.object({
    bookId: z.number(),
    questionCount: z.number().min(1).max(20).optional(),
    force: z.boolean().optional(),
    onlySubChapters: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    const allChapters = await db2
      .select()
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

    const targetChapters = input.onlySubChapters
      ? allChapters.filter(c => c.parentChapterId !== null)
      : allChapters;

    if (targetChapters.length === 0) return { total: 0, success: 0, skipped: 0, failed: 0 };

    const qCount = input.questionCount ?? 5;
    let success = 0, skipped = 0, failed = 0;
    const total = targetChapters.length;

    // 初始化進度
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({ current: 0, total, status: 'running', success: 0, skipped: 0, failed: 0 })
    }).where(eq(smartBooks.id, input.bookId));

    for (let i = 0; i < targetChapters.length; i++) {
      const chapter = targetChapters[i];
      try {
        if (!input.force) {
          const existing = await db2
            .select({ id: smartBookChapterQA.id })
            .from(smartBookChapterQA)
            .where(and(
              eq(smartBookChapterQA.bookId, input.bookId),
              eq(smartBookChapterQA.chapterId, chapter.id),
            ))
            .limit(1);
          if (existing.length > 0) {
            skipped++;
            await db2.update(smartBooks).set({
              batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
            }).where(eq(smartBooks.id, input.bookId));
            continue;
          }
        } else {
          await db2.delete(smartBookChapterQA).where(and(
            eq(smartBookChapterQA.bookId, input.bookId),
            eq(smartBookChapterQA.chapterId, chapter.id),
          ));
        }

        let chapterText = "";
        if (book.pageIndex) {
          const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number; text?: string }>;
          const relevantPages = pageIndex.filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage);
          chapterText = relevantPages.map(p => {
            if (p.text) return p.text;
            if (book.extractedText) return book.extractedText.slice(p.startChar, p.endChar);
            return '';
          }).join("\n");
          if (chapterText.length > 8000) chapterText = chapterText.slice(0, 8000);
        }

        if (!chapterText) {
          skipped++;
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
          }).where(eq(smartBooks.id, input.bookId));
          continue;
        }

        const prompt = `你是《${book.title}》的 AI 家教老師。請根據以下章節內容，生成 ${qCount} 個學生最常問的問題與清楚詳細的答案。

章節：${chapter.title}

【章節內容】
${chapterText}

請以 JSON 格式回覆，格式如下：
{
  "qa": [
    { "question": "問題（可在開頭標示「[主題名]」）", "answer": "詳細答案" },
    ...
  ]
}

要求：1.問題要是學生真正會困惑的核心概念 2.問題可在開頭標示「[主題名]」方便分類 3.答案要清楚完整口語化 4.答案不要引用頁碼 5.每個答案至少 3-5 句`;

        const response = await invokeLLM({
          messages: [
            { role: "system", content: "你是一位專業的教育 AI，擅長生成清楚易懂的學習 Q&A。" },
            { role: "user", content: prompt },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "chapter_qa",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  qa: {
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
                required: ["qa"],
                additionalProperties: false,
              },
            },
          },
        });

        const content = response?.choices?.[0]?.message?.content;
        if (!content) {
          failed++;
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
          }).where(eq(smartBooks.id, input.bookId));
          continue;
        }

        let qaData: { qa: Array<{ question: string; answer: string }> };
        try {
          qaData = typeof content === "string" ? JSON.parse(content) : content;
        } catch {
          failed++;
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
          }).where(eq(smartBooks.id, input.bookId));
          continue;
        }

        if (!qaData.qa || qaData.qa.length === 0) {
          failed++;
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
          }).where(eq(smartBooks.id, input.bookId));
          continue;
        }

        await db2.insert(smartBookChapterQA).values(
          qaData.qa.map((item, idx) => ({
            bookId: input.bookId,
            chapterId: chapter.id,
            question: item.question,
            answer: item.answer,
            sortOrder: idx,
          }))
        );
        success++;
        // 更新進度
        await db2.update(smartBooks).set({
          batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
        }).where(eq(smartBooks.id, input.bookId));
      } catch (e) {
        console.error(`[batchGenerateQA] chapter ${chapter.id} failed:`, e);
        failed++;
        await db2.update(smartBooks).set({
          batchQaProgress: JSON.stringify({ current: i + 1, total, status: 'running', success, skipped, failed })
        }).where(eq(smartBooks.id, input.bookId));
      }
    }

    // 完成
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({ current: total, total, status: 'done', success, skipped, failed })
    }).where(eq(smartBooks.id, input.bookId));

    return { total, success, skipped, failed };
  }),

  /** 取得批次生成 Q&A 進度 */
  getBatchQAProgress: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2
      .select({ batchQaProgress: smartBooks.batchQaProgress })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId))
      .limit(1);
    if (!book) return null;
    let prog = book.batchQaProgress;
    if (typeof prog === 'string') { try { prog = JSON.parse(prog); } catch { prog = null; } }
    return prog as { current: number; total: number; status: string; success: number; skipped: number; failed: number } | null;
  }),

  /** 取得章節的所有 Q&A */
  getChapterQA: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const qas = input.chapterId === 0
      ? await db2
          .select()
          .from(smartBookChapterQA)
          .where(eq(smartBookChapterQA.bookId, input.bookId))
          .orderBy(smartBookChapterQA.chapterId, smartBookChapterQA.sortOrder)
      : await db2
          .select()
          .from(smartBookChapterQA)
          .where(and(
            eq(smartBookChapterQA.bookId, input.bookId),
            eq(smartBookChapterQA.chapterId, input.chapterId),
          ))
          .orderBy(smartBookChapterQA.sortOrder);
    return qas;
  }),

  /** 更新單筆 Q&A */
  updateQA: adminProcedure.input(z.object({
    qaId: z.number(),
    question: z.string().min(1),
    answer: z.string().min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookChapterQA).set({
      question: input.question,
      answer: input.answer,
    }).where(eq(smartBookChapterQA.id, input.qaId));
    return { success: true };
  }),

  /** 刪除單筆 Q&A */
  deleteQA: adminProcedure.input(z.object({
    qaId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookChapterQA).where(eq(smartBookChapterQA.id, input.qaId));
    return { success: true };
  }),

  /** 批次刪除 QA */
  batchDeleteQA: adminProcedure.input(z.object({
    qaIds: z.array(z.number()).min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookChapterQA).where(
      inArray(smartBookChapterQA.id, input.qaIds)
    );
    return { success: true, deletedCount: input.qaIds.length };
  }),

  /** 手動新增 QA */
  addQA: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    question: z.string().min(1),
    answer: z.string().min(1),
    sortOrder: z.number().optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const existing = await db2.select({ sortOrder: smartBookChapterQA.sortOrder })
      .from(smartBookChapterQA)
      .where(eq(smartBookChapterQA.chapterId, input.chapterId))
      .orderBy(desc(smartBookChapterQA.sortOrder))
      .limit(1);
    const nextSort = input.sortOrder ?? ((existing[0]?.sortOrder ?? -1) + 1);
    const [newQA] = await db2.insert(smartBookChapterQA).values({
      bookId: input.bookId,
      chapterId: input.chapterId,
      question: input.question,
      answer: input.answer,
      sortOrder: nextSort,
    });
    return { success: true, id: (newQA as any)?.insertId };
  }),

  /** 重新生成指定章節的 QA（覆蓋已有） */
  regenerateChapterQA: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    count: z.number().min(1).max(20).default(5),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    // 取得章節資訊
    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    // 删除該章節現有 QA
    await db2.delete(smartBookChapterQA).where(eq(smartBookChapterQA.chapterId, input.chapterId));
    // 呼叫 AI 重新生成
    const prompt = `你是一位教育 AI。請根據以下書本章節內容，生成 ${input.count} 個高質量的問答對。
書名：${book.title}
章節：${chapter.title}
內容摘要：${(chapter as any).summary ?? ''}

要求：
1. 問題要清晰、具體，涉及此章節的核心概念
2. 答案要完整、清晰，可標示這個問題屬於哪個主題
3. 不要包含頁碼引用
4. 答案可以標示「[主題名]」方便分類

請回傳 JSON 格式：
{
  "qa": [
    {"question": "...", "answer": "..."},
    ...
  ]
}`;
    const response = await invokeLLM({
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_schema', json_schema: { name: 'qa_list', strict: true, schema: { type: 'object', properties: { qa: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, answer: { type: 'string' } }, required: ['question', 'answer'], additionalProperties: false } } }, required: ['qa'], additionalProperties: false } } },
    });
    const content = response.choices[0]?.message?.content ?? '{"qa":[]}';
    const parsed = JSON.parse(content);
    const qaItems = parsed.qa ?? [];
    if (qaItems.length > 0) {
      await db2.insert(smartBookChapterQA).values(qaItems.map((item: any, idx: number) => ({
        bookId: input.bookId,
        chapterId: input.chapterId,
        question: item.question,
        answer: item.answer,
        sortOrder: idx,
      })));
    }
    return { success: true, count: qaItems.length };
  }),

  /** 一鍵生成章節選擇題（覆蓋已有） */
  generateChapterQuestions: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    count: z.number().min(1).max(30).default(10),
    forceRegenerate: z.boolean().default(false),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    quizMode: z.enum(['variation', 'option_swap']).default('variation'),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (input.forceRegenerate) {
      await db2.delete(smartBookReviewQuestions).where(
        and(eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, input.chapterId))
      );
    }
    // 取得現有題目（用於去重提示）
    const existingQuestions = await db2
      .select({ question: smartBookReviewQuestions.question })
      .from(smartBookReviewQuestions)
      .where(and(eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, input.chapterId)))
      .limit(50);
    const existingQTexts = existingQuestions.map(q => q.question).join('\n');
    // 依難度計算分布
    const qCount = input.count;
    let easyCount: number, mediumCount: number, hardCount: number;
    if (input.difficulty === 'easy') {
      easyCount = qCount; mediumCount = 0; hardCount = 0;
    } else if (input.difficulty === 'medium') {
      easyCount = 0; mediumCount = qCount; hardCount = 0;
    } else if (input.difficulty === 'hard') {
      easyCount = 0; mediumCount = 0; hardCount = qCount;
    } else {
      // mixed: 40% 簡單、40% 中等、20% 困難
      easyCount = Math.max(1, Math.round(qCount * 0.4));
      hardCount = Math.max(1, Math.round(qCount * 0.2));
      mediumCount = qCount - easyCount - hardCount;
    }
    const quizModeDesc = input.quizMode === 'option_swap'
      ? `【換選項模式】保留書本中原有的題目題幹，但重新設計 ABCD 四個選項（干擾選項要全部換新，不能與書本原題選項相同），讓學生無法靠背選項作答。`
      : `【變化題模式】改變題目中的數字、情境或角度，出相似但不同的新題目，不能直接複製書本原題。`;
    const prompt = `你是一位出題老師，請根據以下資訊出 ${qCount} 道選擇題（四選一）作為本章節的複習測驗。

書名：${book.title}
章節：${chapter.title}
內容摘要：${(chapter as any).summary ?? ''}

出題模式：${quizModeDesc}

難度分布要求：
- 簡單（easy）：${easyCount} 道 — 直接考察基本概念、定義，答案在書本中明確提到
- 中度（medium）：${mediumCount} 道 — 需要理解和應用知識點，有一定思考量
- 困難（hard）：${hardCount} 道 — 需要深度理解、比較分析或綜合判斷

${existingQTexts ? `請避免出與以下已有題目重複或高度相似的題目：\n${existingQTexts}\n` : ''}
要求：
1. 每題必須考察書本的具體知識點，不能出模糊或常識性問題
2. 四個選項中只有一個正確答案
3. 提供簡短的解析說明（hint）
4. 每道題必須標注難度（difficulty）：easy / medium / hard

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字",
      "options": ["A. 選項一", "B. 選項二", "C. 選項三", "D. 選項四"],
      "correctIndex": 0,
      "hint": "解析說明",
      "difficulty": "medium"
    }
  ]
}`;
    const response = await invokeLLM({
      messages: [
        { role: 'system', content: '你是一位專業的出題老師，只輸出 JSON，不輸出任何其他文字。' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'quiz_list', strict: true, schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, correctIndex: { type: 'integer' }, hint: { type: 'string' }, difficulty: { type: 'string' } }, required: ['question', 'options', 'correctIndex', 'hint', 'difficulty'], additionalProperties: false } } }, required: ['questions'], additionalProperties: false } } },
    });
    const content = response.choices[0]?.message?.content ?? '{"questions":[]}';
    const parsed = JSON.parse(content);
    const items = (parsed.questions ?? []).filter((q: any) => Array.isArray(q.options) && q.options.length === 4);
    let inserted = 0;
    for (const item of items) {
      const hash = createHash('sha256').update(item.question + JSON.stringify(item.options)).digest('hex');
      const existing = await db2.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
        .where(eq(smartBookReviewQuestions.contentHash, hash)).limit(1);
      if (existing.length === 0) {
        const difficultyVal = (['easy','medium','hard'].includes(item.difficulty) ? item.difficulty : 'medium') as 'easy' | 'medium' | 'hard';
        await db2.insert(smartBookReviewQuestions).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          question: item.question,
          options: item.options,
          correctIndex: item.correctIndex,
          hint: item.hint ?? '',
          contentHash: hash,
          difficulty: difficultyVal,
          quizMode: input.quizMode ?? 'variation',
        });
        inserted++;
      }
    }
    return { success: true, total: items.length, inserted };
  }),

  /** 取得章節已有題目數量（管理後台用） */
  getChapterQuestionCount: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return { count: 0 };
    const [row] = await db2.select({ cnt: count() }).from(smartBookReviewQuestions)
      .where(and(eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, input.chapterId)));
    return { count: row?.cnt ?? 0 };
  }),

  /** 取得書本所有章節的題目數量（批次查詢） */
  getBookQuestionCounts: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return { counts: {} };
    const rows = await db2.select({ chapterId: smartBookReviewQuestions.chapterId, cnt: count() })
      .from(smartBookReviewQuestions)
      .where(eq(smartBookReviewQuestions.bookId, input.bookId))
      .groupBy(smartBookReviewQuestions.chapterId);
    const counts: Record<number, number> = {};
    rows.forEach(r => { counts[r.chapterId] = r.cnt; });
    return { counts };
  }),

  /** 取得全書所有選擇題（題目管理用） */
  getBookQuestions: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(), // 如果指定 chapterId 則只取該章節的題目
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const conditions = input.chapterId
      ? and(eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, input.chapterId))
      : eq(smartBookReviewQuestions.bookId, input.bookId);
    const questions = await db2
      .select()
      .from(smartBookReviewQuestions)
      .where(conditions)
      .orderBy(asc(smartBookReviewQuestions.chapterId), asc(smartBookReviewQuestions.id));
    return questions;
  }),

  /** 更新選擇題 */
  updateQuestion: adminProcedure.input(z.object({
    questionId: z.number(),
    question: z.string().min(1),
    options: z.array(z.string()).length(4),
    correctIndex: z.number().min(0).max(3),
    hint: z.string().optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookReviewQuestions).set({
      question: input.question,
      options: input.options,
      correctIndex: input.correctIndex,
      hint: input.hint ?? null,
      ...(input.difficulty ? { difficulty: input.difficulty } : {}),
    }).where(eq(smartBookReviewQuestions.id, input.questionId));
    return { success: true };
  }),

  /** 刪除選擇題 */
  deleteQuestion: adminProcedure.input(z.object({
    questionId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookReviewQuestions).where(eq(smartBookReviewQuestions.id, input.questionId));
    return { success: true };
  }),

  /** 批次刪除選擇題 */
  batchDeleteQuestions: adminProcedure.input(z.object({
    questionIds: z.array(z.number()).min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookReviewQuestions).where(
      inArray(smartBookReviewQuestions.id, input.questionIds)
    );
    return { success: true, deletedCount: input.questionIds.length };
  }),

  /** 批次隱藏/顯示選擇題 */
  batchHideQuestions: adminProcedure.input(z.object({
    questionIds: z.array(z.number()).min(1),
    isHidden: z.boolean(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookReviewQuestions).set({
      isHidden: input.isHidden ? 1 : 0,
    }).where(inArray(smartBookReviewQuestions.id, input.questionIds));
    return { success: true, updatedCount: input.questionIds.length };
  }),

  /** 更新選擇題來源註記 */
  updateQuestionSourceInfo: adminProcedure.input(z.object({
    questionId: z.number(),
    sourceInfo: z.string().max(255).nullable(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookReviewQuestions).set({
      sourceInfo: input.sourceInfo,
    }).where(eq(smartBookReviewQuestions.id, input.questionId));
    return { success: true };
  }),

  /** 取得驗證記錄列表（管理後台用） */
  listVerifications: adminProcedure.input(z.object({
    bookId: z.number().optional(),
    status: z.enum(["pending", "passed", "failed", "locked", "suspended"]).optional(),
    limit: z.number().min(1).max(100).default(50),
    offset: z.number().min(0).default(0),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const now = new Date();
    const conditions: any[] = [];
    if (input.bookId) conditions.push(eq(smartBookVerifications.bookId, input.bookId));
    
    // 狀態過濾
    if (input.status === "locked") {
      conditions.push(sql`${smartBookVerifications.lockedUntil} > NOW()`);
    } else if (input.status === "suspended") {
      conditions.push(sql`${smartBookVerifications.suspendedUntil} > NOW()`);
    } else if (input.status === "passed") {
      conditions.push(eq(smartBookVerifications.status, "passed"));
    } else if (input.status === "pending") {
      conditions.push(eq(smartBookVerifications.status, "pending"));
    }

    const rows = await db2
      .select({
        id: smartBookVerifications.id,
        bookId: smartBookVerifications.bookId,
        userId: smartBookVerifications.userId,
        status: smartBookVerifications.status,
        questionAsked: smartBookVerifications.questionAsked,
        pageReferenced: smartBookVerifications.pageReferenced,
        attemptCount: smartBookVerifications.attemptCount,
        failedRoundCount: smartBookVerifications.failedRoundCount,
        changeCount: smartBookVerifications.changeCount,
        passedAt: smartBookVerifications.passedAt,
        lockedUntil: smartBookVerifications.lockedUntil,
        suspendedUntil: smartBookVerifications.suspendedUntil,
        unlockedByAdmin: smartBookVerifications.unlockedByAdmin,
        createdAt: smartBookVerifications.createdAt,
        // 對應使用者資訊
        userName: users.name,
        userEmail: users.email,
        // 對應書本標題
        bookTitle: smartBooks.title,
      })
      .from(smartBookVerifications)
      .leftJoin(users, eq(smartBookVerifications.userId, users.id))
      .leftJoin(smartBooks, eq(smartBookVerifications.bookId, smartBooks.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(smartBookVerifications.updatedAt))
      .limit(input.limit)
      .offset(input.offset);

    // 計算實際狀態
    const enriched = rows.map(r => ({
      ...r,
      isLocked: r.lockedUntil ? new Date(r.lockedUntil) > now : false,
      isSuspended: r.suspendedUntil ? new Date(r.suspendedUntil) > now : false,
    }));

    return enriched;
  }),

  /** 手動解鎖學生（清除鎖定和暫停狀態） */
  unlockVerification: adminProcedure.input(z.object({
    verificationId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    await db2.update(smartBookVerifications).set({
      lockedUntil: null,
      suspendedUntil: null,
      failedRoundCount: 0,
      roundAttemptCount: 0,
      changeCount: 0,
      unlockedByAdmin: 1,
    }).where(eq(smartBookVerifications.id, input.verificationId));

    return { success: true };
  }),

  /** 取得驗證統計（某本書） */
  getVerificationStats: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const now = new Date();
    const [total] = await db2
      .select({ count: count() })
      .from(smartBookVerifications)
      .where(eq(smartBookVerifications.bookId, input.bookId));

    const [passed] = await db2
      .select({ count: count() })
      .from(smartBookVerifications)
      .where(and(
        eq(smartBookVerifications.bookId, input.bookId),
        eq(smartBookVerifications.status, "passed")
      ));

    const locked = await db2
      .select({ count: count() })
      .from(smartBookVerifications)
      .where(and(
        eq(smartBookVerifications.bookId, input.bookId),
        sql`${smartBookVerifications.lockedUntil} > NOW()`
      ));

    const suspended = await db2
      .select({ count: count() })
      .from(smartBookVerifications)
      .where(and(
        eq(smartBookVerifications.bookId, input.bookId),
        sql`${smartBookVerifications.suspendedUntil} > NOW()`
      ));

    return {
      total: Number(total?.count ?? 0),
      passed: Number(passed?.count ?? 0),
      locked: Number(locked[0]?.count ?? 0),
      suspended: Number(suspended[0]?.count ?? 0),
    };
  }),

  /** 取得所有學生的智能專書答題統計 */
  getStudentQuizStats: adminProcedure.input(z.object({
    bookId: z.number().optional(),
    page: z.number().min(1).default(1),
    pageSize: z.number().min(1).max(100).default(20),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得每位學生的答題統計（從 smart_book_question_shown 表統計）
    const statsQuery = db2
      .select({
        userId: smartBookQuestionShown.userId,
        bookId: smartBookQuestionShown.bookId,
        totalShown: sql<number>`SUM(${smartBookQuestionShown.shownCount})`,
        uniqueQuestions: sql<number>`COUNT(DISTINCT ${smartBookQuestionShown.questionId})`,
        userName: users.name,
        userNickname: users.nickname,
        userEmail: users.email,
        bookTitle: smartBooks.title,
      })
      .from(smartBookQuestionShown)
      .leftJoin(users, eq(smartBookQuestionShown.userId, users.id))
      .leftJoin(smartBooks, eq(smartBookQuestionShown.bookId, smartBooks.id));

    const conditions = input.bookId ? [eq(smartBookQuestionShown.bookId, input.bookId)] : [];
    const statsResult = conditions.length > 0
      ? await statsQuery.where(and(...conditions)).groupBy(smartBookQuestionShown.userId, smartBookQuestionShown.bookId).orderBy(desc(sql`SUM(${smartBookQuestionShown.shownCount})`))
      : await statsQuery.groupBy(smartBookQuestionShown.userId, smartBookQuestionShown.bookId).orderBy(desc(sql`SUM(${smartBookQuestionShown.shownCount})`));

    // 取得每位學生的錯題數
    const wrongCountsResult = await db2
      .select({
        userId: smartBookWrongAnswers.userId,
        bookId: smartBookWrongAnswers.bookId,
        wrongCount: sql<number>`COUNT(*)`,
      })
      .from(smartBookWrongAnswers)
      .where(eq(smartBookWrongAnswers.isLearned, 0))
      .groupBy(smartBookWrongAnswers.userId, smartBookWrongAnswers.bookId);

    const wrongMap: Record<string, number> = {};
    for (const w of wrongCountsResult) {
      wrongMap[`${w.userId}_${w.bookId}`] = Number(w.wrongCount);
    }

    const total = statsResult.length;
    const offset = (input.page - 1) * input.pageSize;
    const paged = statsResult.slice(offset, offset + input.pageSize);

    return {
      total,
      page: input.page,
      pageSize: input.pageSize,
      data: paged.map(s => ({
        userId: s.userId,
        userName: s.userName ?? '未知',
        userNickname: s.userNickname ?? '',
        userEmail: s.userEmail ?? '',
        bookId: s.bookId,
        bookTitle: s.bookTitle ?? '未知書本',
        totalShown: Number(s.totalShown ?? 0),
        uniqueQuestions: Number(s.uniqueQuestions ?? 0),
        wrongCount: wrongMap[`${s.userId}_${s.bookId}`] ?? 0,
      })),
    };
  }),
  // ===========================
  // 一鍵處理書本（逐章生成知識點、考題、簡答）
  // ===========================
  batchProcessBook: adminProcedure.input(z.object({
    bookId: z.number(),
    replaceExisting: z.boolean().default(false),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    questionsPerChapter: z.number().min(1).max(20).default(5),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (!book.extractedText || !book.pageIndex) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "書本尚未完成文字解析，請先處理書本" });
    }
    const allChapters = await db2.select().from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
    if (allChapters.length === 0) {
      throw new TRPCError({ code: "NOT_FOUND", message: "找不到章節，請先建立章節" });
    }
    const total = allChapters.length;
    const jobId = `one-click-${input.bookId}-${Date.now()}`;
    const startedAt = Date.now();
    // 清除取消標記
    cancelledJobs.delete(input.bookId);
    // 初始化進度
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({
        jobId, type: 'one_click', current: 0, total,
        currentStep: '準備中', currentChapter: '',
        status: 'running', successQA: 0, successQuiz: 0, successLesson: 0,
        successSplit: 0, failed: 0, skipped: 0, startedAt,
      })
    }).where(eq(smartBooks.id, input.bookId));
    // 背景執行，不等待
    setImmediate(async () => {
      try {
      let successQA = 0, successQuiz = 0, successLesson = 0, successSplit = 0, failed = 0, skipped = 0;
      // 建立頁碼 Map
      const pageIndexArr = book.pageIndex as Array<{ page: number; startChar: number; endChar: number; text?: string }>;
      const pageMap = new Map<number, string>();
      if (Array.isArray(pageIndexArr)) {
        for (const item of pageIndexArr) {
          if (item && typeof item.page === 'number') {
            const text = item.text ||
              (book.extractedText && typeof item.startChar === 'number'
                ? book.extractedText.slice(item.startChar, item.endChar)
                : '');
            if (text) pageMap.set(item.page, text);
          }
        }
      }
      const saveProgress = async (current: number, step: string, chapterTitle: string, status: 'running' | 'done' | 'cancelled' = 'running') => {
        try {
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({
              jobId, type: 'one_click', current, total,
              currentStep: step, currentChapter: chapterTitle,
              status, successQA, successQuiz, successLesson,
              successSplit, failed, skipped, startedAt,
            })
          }).where(eq(smartBooks.id, input.bookId));
        } catch { /* ignore */ }
      };
      // 檢查是否被取消
      const isCancelled = () => cancelledJobs.get(input.bookId) === jobId;

      // ===== 步驟 0：拆分長章節（書本層級，在進入逐章迴圈前先執行）=====
      // 若書本已有從目錄解析的節，跳過 AI 拆分
      const existingSectionsCheck = await db2.select({ id: smartBookChapters.id }).from(smartBookChapters)
        .where(and(eq(smartBookChapters.bookId, input.bookId), isNotNull(smartBookChapters.parentChapterId)))
        .limit(1);
      const hasExistingSectionsInDb = existingSectionsCheck.length > 0;
      if (!hasExistingSectionsInDb) await saveProgress(0, '拆分長章節', '');
      try {
        const mainChapters = await db2.select().from(smartBookChapters)
          .where(and(
            eq(smartBookChapters.bookId, input.bookId),
            isNull(smartBookChapters.parentChapterId),
          ))
          .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
        const toSplit = hasExistingSectionsInDb ? [] : mainChapters.filter(ch => {
          const pages = (ch.endPage || ch.startPage) - ch.startPage + 1;
          return pages >= 8 && ch.splitStatus !== 'done';
        });
        for (const chapter of toSplit) {
          if (isCancelled()) break;
          await saveProgress(0, `拆分長章節: ${chapter.title}`, chapter.title);
          try {
            await db2.update(smartBookChapters).set({ splitStatus: 'splitting' }).where(eq(smartBookChapters.id, chapter.id));
            let chapterText = '';
            if (book.extractedText && book.pageIndex) {
              const pageIdx = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
              const startEntry = pageIdx.find(p => p.page === chapter.startPage);
              const endEntry = pageIdx.find(p => p.page === chapter.endPage);
              if (startEntry && endEntry) {
                chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
              }
            }
            const totalPgs = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
            const suggestedCount = Math.max(2, Math.min(8, Math.ceil(totalPgs / 6)));
            const splitResp = await invokeLLM({
              messages: [
                { role: 'system', content: `你是一位專業的教材編輯，負責將書本章節拆分為適合學習的子主題。請以JSON陣列格式回傳，不要有任何其他文字。` },
                { role: 'user', content: `書名：《${book.title}》\n章節：${chapter.title}（第${chapter.startPage}-${chapter.endPage}頁，共${totalPgs}頁）\n建議拆分為${suggestedCount}個子主題。\n章節內容：\n${chapterText || '（無文字內容，請根據章節標題合理拆分）'}\n請回傳JSON陣列：[{"title":"子主題標題","startPage":起始頁,"endPage":結束頁,"summary":"一句話說明"},...]` },
              ],
            });
            const splitContent = splitResp?.choices?.[0]?.message?.content || '';
            let splitParsed: any = null;
            try { splitParsed = JSON.parse(splitContent); } catch {
              const m = splitContent.match(/\[\s*\{[\s\S]*\}\s*\]/m);
              if (m) { try { splitParsed = JSON.parse(m[0]); } catch { splitParsed = null; } }
            }
            let subTopics: Array<{ title: string; startPage: number; endPage: number; summary: string }> = [];
            if (Array.isArray(splitParsed)) subTopics = splitParsed;
            else if (splitParsed?.subtopics) subTopics = splitParsed.subtopics;
            else if (splitParsed?.topics) subTopics = splitParsed.topics;
            if (subTopics && subTopics.length >= 2) {
              await db2.delete(smartBookChapters).where(eq(smartBookChapters.parentChapterId, chapter.id));
              const existing2 = await db2.select({ sortOrder: smartBookChapters.sortOrder }).from(smartBookChapters)
                .where(eq(smartBookChapters.bookId, input.bookId)).orderBy(desc(smartBookChapters.sortOrder)).limit(1);
              let nextSortOrder = (existing2[0]?.sortOrder ?? -1) + 1;
              for (const st of subTopics) {
                await db2.insert(smartBookChapters).values({
                  bookId: input.bookId, chapterNumber: chapter.chapterNumber,
                  title: st.title,
                  startPage: Math.max(chapter.startPage, Number(st.startPage) || chapter.startPage),
                  endPage: Math.min(chapter.endPage, Number(st.endPage) || chapter.endPage),
                  summary: st.summary || null, sortOrder: nextSortOrder++,
                  parentChapterId: chapter.id, splitStatus: 'none',
                });
              }
              await db2.update(smartBookChapters).set({ splitStatus: 'done' }).where(eq(smartBookChapters.id, chapter.id));
              successSplit++;
            }
          } catch (e) {
            console.error(`[OneClick] Split 失敗 chapter=${chapter.id}:`, e);
            await db2.update(smartBookChapters).set({ splitStatus: 'none' }).where(eq(smartBookChapters.id, chapter.id));
          }
        }
      } catch (e) {
        console.error('[OneClick] 拆分長章節整體失敗:', e);
      }

      if (isCancelled()) {
        await saveProgress(0, '已終止', '', 'cancelled');
        console.log(`[OneClick] 已取消（拆分後）bookId=${input.bookId}`);
        return;
      }

      // 拆分完成後，重新取得最新章節列表（包含子章節）
      const allChaptersForProcess = await db2.select().from(smartBookChapters)
        .where(eq(smartBookChapters.bookId, input.bookId))
        .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

      // 若書本有節（parentChapterId != null），則以節為單位生成知識點和選擇題
      // 若書本沒有節，則維持以章為單位
      const hasSections = allChaptersForProcess.some(ch => ch.parentChapterId !== null);
      const processChapters = hasSections
        ? allChaptersForProcess.filter(ch => ch.parentChapterId !== null) // 只處理節
        : allChaptersForProcess.filter(ch => ch.parentChapterId === null); // 只處理章
      console.log(`[OneClick] 書本 ${input.bookId} ${hasSections ? '有節，以節為單位處理' : '無節，以章為單位處理'}，共 ${processChapters.length} 個單位`);
      const newTotal = processChapters.length;

      for (let i = 0; i < processChapters.length; i++) {
        if (isCancelled()) {
          await saveProgress(i, '已終止', '', 'cancelled');
          console.log(`[OneClick] 已取消 bookId=${input.bookId} 在章節 ${i}`);
          return;
        }
        const chapter = processChapters[i];
        const chapterTitle = chapter.title || `章節 ${i + 1}`;
        // ── 步驟 1：生成知識點（寫入 lesson_points 表）──
        await saveProgress(i, '生成知識點', chapterTitle);
        try {
          const [existingLP] = await db2.select({ c: count() }).from(lessonPoints)
            .where(and(eq(lessonPoints.bookId, input.bookId), eq(lessonPoints.chapterId, chapter.id)));
          const lpCount = Number((existingLP as any)?.c ?? 0);
          if (!input.replaceExisting && lpCount > 0) {
            skipped++;
          } else {
            if (input.replaceExisting) {
              await db2.delete(lessonPoints).where(and(
                eq(lessonPoints.bookId, input.bookId),
                eq(lessonPoints.chapterId, chapter.id)
              ));
            }
            // 取得章節文字（最多 8000 字）
            let chapterText = '';
            const pageIdxTyped = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
            if (Array.isArray(pageIdxTyped)) {
              const startEntry = pageIdxTyped.find(p => p.page === chapter.startPage);
              const endEntry = pageIdxTyped.find(p => p.page === Math.min(chapter.endPage, chapter.startPage + 15));
              if (startEntry) {
                const endChar = endEntry ? endEntry.endChar : (startEntry.endChar + 8000);
                chapterText = (book.extractedText || '').slice(startEntry.startChar, endChar).slice(0, 8000)
                  .replace(/（第\d+頁）/g, '').replace(/第\d+頁/g, '').replace(/\[第\d+頁\]/g, '');
              }
            }
            // 依內容長度動態決定生成知識點數量
            const textLen = chapterText.length;
            const lpCount = textLen < 800 ? 4 : textLen < 2000 ? 6 : textLen < 4000 ? 8 : textLen < 6000 ? 10 : 12;
            if (chapterText.length > 0) {
              const lpResp = await invokeLLM({
                messages: [
                  {
                    role: 'system',
                    content: `你是一位專業的課程設計師，擅長將教科書內容轉化為引導式學習知識點。

【最高優先原則：英文例句是最重要的學習材料】

如果章節內容中有英文單字和例句，必須交替生成两種題型：

【題型 A：英文單字→選中文意思】
- explanation：先用繁體中文說明這個單字的意思和重要性（2～3句）
- question：直接顯示英文單字（如：「resume」這個字的中文意思是？）
- options：3個中文選項（如：["履歷", "推薦信", "面試"]）
- questionType："zh"
- exampleSentence：從書中提取的英文例句原文（答完後顯示）
- exampleTranslation：例句的繁體中文翻譯
- wordPartOfSpeech：詞性（如：n.、v.、adj.、adv.、prep.等），從書中提取

【題型 B：中文句→選正確英文】
- explanation：先用繁體中文說明這個知識點（2～3句）
- question：顯示中文句子（如：「『她在截止日期前線上提交了她的求職申請』用英文怏說是？」）
- options：3個英文句選項（其中1個正確，其餘是詞彙或語法微調的干擾選）
- questionType："en"
- exampleSentence：正確答案的英文句子（即 options[correctIndex]）
- exampleTranslation：中文句子（即 question 的中文內容）

請生成 ${lpCount} 個知識點，若章節有英文單字和例句，則題型 A 和 B 交替出現；若章節為純中文內容，則使用一般中文知識點（questionType設為"zh"，不需要 exampleSentence）。

每個知識點包含：
1. explanation：家教口吻的中文講解（2～3句）
2. question：題目文字（A型為英文單字，B型為中文句）
3. options：3個選項（A型為中文，B型為英文句）
4. correctIndex：正確答案索引（0-based）
5. hint：提示文字（不直接給答案）
6. needsImage：是否需要圖片
7. questionType："zh" 或 "en"
8. exampleSentence：英文例句（答完後顯示，無則留空字串）
9. exampleTranslation：例句中文翻譯（無則留空字串）
10. wordPartOfSpeech：詞性（英文書本題型 A 必填，如 n.、v.、adj.，其他題型留空字串）

重要規則：絕對不要在講解或提問中提及任何頁碼資訊。
請以 JSON 格式回覆：{"points": [{"explanation": "...", "question": "...", "options": ["...", "...", "..."], "correctIndex": 0, "hint": "...", "needsImage": false, "questionType": "zh", "exampleSentence": "...", "exampleTranslation": "...", "wordPartOfSpeech": "n."}]}`
                  },
                  {
                    role: 'user',
                    content: `請根據以下章節內容，生成引導式學習知識點。
章節標題：${chapter.title}
章節內容：
${chapterText}`
                  },
                ],
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: 'lesson_points',
                    strict: true,
                    schema: {
                      type: 'object',
                      properties: {
                        points: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              explanation: { type: 'string' },
                              question: { type: 'string' },
                              options: { type: 'array', items: { type: 'string' } },
                              correctIndex: { type: 'integer' },
                              hint: { type: 'string' },
                              needsImage: { type: 'boolean' },
                            },
                            required: ['explanation', 'question', 'options', 'correctIndex', 'hint', 'needsImage'],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ['points'],
                      additionalProperties: false,
                    },
                  },
                } as any,
              });
              const lpContent = lpResp?.choices?.[0]?.message?.content || '{"points":[]}';
              let lpParsed: { points: Array<{ explanation: string; question: string; options: string[]; correctIndex: number; hint: string; needsImage: boolean }> };
              try { lpParsed = JSON.parse(lpContent); } catch { lpParsed = { points: [] }; }
              const lpItems = lpParsed?.points || [];
              if (lpItems.length > 0) {
                const maxSortRow = await db2.select({ s: lessonPoints.sortOrder }).from(lessonPoints)
                  .where(eq(lessonPoints.chapterId, chapter.id)).orderBy(desc(lessonPoints.sortOrder)).limit(1);
                const maxSort = maxSortRow[0]?.s ?? -1;
                for (let j = 0; j < lpItems.length; j++) {
                  const lp = lpItems[j];
                  await db2.insert(lessonPoints).values({
                    bookId: input.bookId,
                    chapterId: chapter.id,
                    sortOrder: maxSort + 1 + j,
                    explanation: lp.explanation,
                    question: lp.question,
                    options: JSON.stringify(lp.options),
                    correctIndex: lp.correctIndex,
                    hint: lp.hint || null,
                    needsImage: lp.needsImage ? 1 : 0,
                    questionType: lp.questionType || 'zh',
                    exampleSentence: lp.exampleSentence || null,
                    exampleTranslation: lp.exampleTranslation || null,
                    wordPartOfSpeech: lp.wordPartOfSpeech || null,
                    isPublished: 1,
                    publishedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
                  });
                }
                successLesson++;
              }
            }
          }
        } catch (e) {
          console.error(`[OneClick] Lesson 失敗 chapter=${chapter.id}:`, e);
          failed++;
        }
        // ── 步驟 2：生成精選簡答（QA）──
        if (isCancelled()) { await saveProgress(i, '已終止', '', 'cancelled'); return; }
        await saveProgress(i, '生成精選簡答', chapterTitle);
        try {
          const existingQA = await db2.select({ id: smartBookChapterQA.id }).from(smartBookChapterQA)
            .where(and(eq(smartBookChapterQA.bookId, input.bookId), eq(smartBookChapterQA.chapterId, chapter.id))).limit(1);
          if (!input.replaceExisting && existingQA.length > 0) {
            skipped++;
          } else {
            if (input.replaceExisting) {
              await db2.delete(smartBookChapterQA).where(and(
                eq(smartBookChapterQA.bookId, input.bookId), eq(smartBookChapterQA.chapterId, chapter.id)
              ));
            }
            const pageIndexTyped = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
            const relevantPages = pageIndexTyped.filter(p => p.page >= chapter.startPage && p.page <= chapter.endPage);
            let chapterText = relevantPages.map(p => book.extractedText!.slice(p.startChar, p.endChar)).join('\n');
            if (chapterText.length > 8000) chapterText = chapterText.slice(0, 8000);
            if (chapterText) {
              const qaResp = await invokeLLM({
                messages: [
                  { role: 'system', content: '你是一位專業的教育 AI。' },
                  { role: 'user', content: `你是《${book.title}》的 AI 家教老師。請根據以下章節內容，生成 5 個學生最常問的問題與清楚詳細的答案。\n章節：${chapter.title}\n【章節內容】\n${chapterText}\n請以 JSON 格式回覆：{"qa":[{"question":"問題","answer":"詳細答案"}]}` },
                ],
                response_format: { type: 'json_schema', json_schema: { name: 'chapter_qa', strict: true, schema: { type: 'object', properties: { qa: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, answer: { type: 'string' } }, required: ['question', 'answer'], additionalProperties: false } } }, required: ['qa'], additionalProperties: false } } },
              });
              const qaContent = qaResp?.choices?.[0]?.message?.content;
              if (qaContent) {
                const qaData = typeof qaContent === 'string' ? JSON.parse(qaContent) : qaContent;
                if (qaData.qa?.length > 0) {
                  await db2.insert(smartBookChapterQA).values(
                    qaData.qa.map((item: any, idx: number) => ({
                      bookId: input.bookId, chapterId: chapter.id,
                      question: item.question, answer: item.answer, sortOrder: idx,
                    }))
                  );
                  successQA++;
                  // 同步把 QA 問題填入 book_suggestion_cache（優先填入，品質更高）
                  try {
                    for (const item of qaData.qa) {
                      if (item.question && item.question.length >= 8) {
                        await db2.execute(
                          sql`INSERT IGNORE INTO book_suggestion_cache (book_id, question, created_at) VALUES (${input.bookId}, ${item.question}, ${Date.now()})`
                        );
                      }
                    }
                  } catch { /* 快取填入失敗不影響主流程 */ }
                }
              }
            }
          }
        } catch (e) {
          console.error(`[OneClick] QA 失敗 chapter=${chapter.id}:`, e);
          failed++;
        }

        // ── 步驟 3：生成精選考題（Quiz）──
        if (isCancelled()) { await saveProgress(i, '已終止', '', 'cancelled'); return; }
        await saveProgress(i, '生成精選考題', chapterTitle);
        try {
          const existingQ = await db2.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
            .where(and(eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, chapter.id))).limit(1);
          if (!input.replaceExisting && existingQ.length > 0) {
            skipped++;
          } else {
            if (input.replaceExisting) {
              await db2.delete(smartBookReviewQuestions).where(and(
                eq(smartBookReviewQuestions.bookId, input.bookId), eq(smartBookReviewQuestions.chapterId, chapter.id)
              ));
            }
            // 依難度設定 prompt
            const qCount = input.questionsPerChapter ?? 5;
            const mixedDesc = qCount <= 3
              ? `請生成難度均衡的題目：1題簡單（基礎概念）、1題中等（理解應用）、${qCount - 2 > 0 ? qCount - 2 + '題困難（深度分析）' : '1題困難（深度分析）'}。`
              : `請生成難度均衡的題目：${Math.round(qCount * 0.4)}題簡單（基礎概念）、${Math.round(qCount * 0.4)}題中等（理解應用）、${qCount - Math.round(qCount * 0.4) * 2}題困難（深度分析）。`;
            const difficultyMap = {
              easy: { label: '簡單', desc: '題目應考察基礎概念和定義，選項差異明顯，答案直觀，適合初學者。干擾選項應明顯錯誤。', count: qCount },
              medium: { label: '中等', desc: '題目應考察概念理解和應用，需要一定思考，干擾選項合理但有明顯區別。', count: qCount },
              hard: { label: '困難', desc: '題目應考察深度理解、分析比較或綜合應用，需要深入思考，干擾選項相似且具迷惑性，考驗精確理解。', count: qCount },
              mixed: { label: '混合', desc: mixedDesc, count: qCount },
            };
            const diff = difficultyMap[input.difficulty ?? 'mixed'];
            const difficultyInstruction = input.difficulty === 'mixed'
              ? `難度分布：${diff.desc}`
              : `難度要求（${diff.label}）：${diff.desc}`;
            const quizResp = await invokeLLM({
              messages: [{ role: 'user', content: `你是一位教育 AI。請根據以下書本章節，生成 ${diff.count} 個高質量的單選題（每題 4 個選項）。\n${difficultyInstruction}\n書名：${book.title}\n章節：${chapter.title}\n內容摘要：${(chapter as any).summary ?? ''}\n請回傳 JSON：{"questions":[{"question":"題目","options":["A.","B.","C.","D."],"correctIndex":0,"hint":"解析","difficulty":"easy|medium|hard"}]}` }],
              response_format: { type: 'json_schema', json_schema: { name: 'quiz_list', strict: true, schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, correctIndex: { type: 'integer' }, hint: { type: 'string' }, difficulty: { type: 'string' } }, required: ['question', 'options', 'correctIndex', 'hint', 'difficulty'], additionalProperties: false } } }, required: ['questions'], additionalProperties: false } } },
            });
            const quizContent = quizResp?.choices?.[0]?.message?.content ?? '{"questions":[]}';
            const quizParsed = JSON.parse(quizContent);
            const items = (quizParsed.questions ?? []).filter((q: any) => Array.isArray(q.options) && q.options.length === 4);
            for (const item of items) {
              const hash = createHash('sha256').update(item.question + JSON.stringify(item.options)).digest('hex');
              const existingH = await db2.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
                .where(eq(smartBookReviewQuestions.contentHash, hash)).limit(1);
              if (existingH.length === 0) {
                const itemDifficulty = ['easy', 'medium', 'hard'].includes(item.difficulty) ? item.difficulty : (input.difficulty === 'mixed' ? 'medium' : (input.difficulty ?? 'medium'));
                await db2.insert(smartBookReviewQuestions).values({
                  bookId: input.bookId, chapterId: chapter.id, question: item.question,
                  options: item.options, correctIndex: item.correctIndex, hint: item.hint ?? '', contentHash: hash,
                  difficulty: itemDifficulty,
                });
              }
            }
            if (items.length > 0) successQuiz++;
          }
        } catch (e) {
          console.error(`[OneClick] Quiz 失敗 chapter=${chapter.id}:`, e);
          failed++;
        }
      }
      // 完成
      try {
        await db2.update(smartBooks).set({
          batchQaProgress: JSON.stringify({
            jobId, type: 'one_click', current: newTotal, total: newTotal,
            currentStep: '完成', currentChapter: '',
            status: 'done', successQA, successQuiz, successLesson,
            successSplit, failed, skipped, startedAt, finishedAt: Date.now(),
          })
        }).where(eq(smartBooks.id, input.bookId));
      } catch { /* ignore */ }
      console.log(`[OneClick] 完成 bookId=${input.bookId}: Split=${successSplit}, Lesson=${successLesson}, QA=${successQA}, Quiz=${successQuiz}, failed=${failed}`);
    } catch (e: any) {
      console.error(`[OneClick] 背景任務崩潰 bookId=${input.bookId}:`, e?.message);
    }
    });
    return { success: true, jobId, chaptersCount: total, message: `一鍵處理已啟動，共 ${total} 個章節，請稍後查看進度。` };
  }),
  // 終止一鍵處理
  /** 停止全自動一條龍（auto_full）任務 */
  cancelAutoFull: adminProcedure.input(z.object({ bookId: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select({ batchQaProgress: smartBooks.batchQaProgress }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book?.batchQaProgress) return { success: false, message: '找不到進行中的任務' };
    // 正確 parse：batchQaProgress 可能是字串（JSON.stringify 存入）或物件（Drizzle json 欄位自動 parse）
    const rawProg = book.batchQaProgress as any;
    const prog = typeof rawProg === 'string' ? JSON.parse(rawProg) : rawProg;
    if (prog.type !== 'auto_full' || prog.status !== 'running') {
      return { success: false, message: '目前沒有進行中的全自動任務' };
    }
    // 直接把 status 設為 cancelled，後端 checkCancelled() 會偵測到並停止
    // 注意：必須用 JSON.stringify 存入，與 saveProgress 一致
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({ ...prog, status: 'cancelled' }),
    }).where(eq(smartBooks.id, input.bookId));
    return { success: true, message: '已發送停止信號，任務將在當前章節完成後停止' };
  }),

  cancelBatchProcess: adminProcedure.input(z.object({ bookId: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2.select({ batchQaProgress: smartBooks.batchQaProgress }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book?.batchQaProgress) return { success: false, message: '找不到進行中的處理' };
    const progress = book.batchQaProgress as any;
    if (progress.type !== 'one_click' || progress.status !== 'running') {
      return { success: false, message: '目前沒有進行中的處理' };
    }
    // 設定取消標記
    cancelledJobs.set(input.bookId, progress.jobId);
    return { success: true, message: '已發送終止信號，處理將在當前步驟完成後停止' };
  }),
    // 查詢一鍵處理進度
  getBatchProcessProgress: adminProcedure.input(z.object({ bookId: z.number() })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return null;
    const [book] = await db2.select({ batchQaProgress: smartBooks.batchQaProgress }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book?.batchQaProgress) return null;
    const progress = book.batchQaProgress as any;
    if (progress.type !== 'one_click') return null;
    return progress as {
      jobId: string; type: string; current: number; total: number;
      currentStep: string; currentChapter: string; status: 'running' | 'done' | 'cancelled';
      successQA: number; successQuiz: number; successLesson: number; successSplit?: number;
      failed: number; skipped: number; startedAt: number; finishedAt?: number;
    };
  }),

  // ===========================
  // 一鍵上傳並全自動處理（偵測章節→確認→拆節→知識點→選擇題）
  // ===========================
  /**
   * 上傳 PDF 並全自動完成整個流程：
   * 1. 提取文字 & 書籤
   * 2. 自動偵測章節（直接確認，不需人工審核）
   * 3. 拆分長章節為子節
   * 4. 逐節生成知識點
   * 5. 逐節生成選擇題
   */
  uploadAndAutoProcess: adminProcedure.input(z.object({
    title: z.string().min(1),
    author: z.string().optional(),
    description: z.string().optional(),
    pdfBase64: z.string(),
    fileName: z.string(),
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    categoryId: z.number().nullable().optional(),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    contentType: z.enum(["book", "handout"]).optional(), // 內容類型
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    // 1. 上傳 PDF 到 S3
    const pdfBuffer = Buffer.from(input.pdfBase64, 'base64');
    const pdfKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(input.fileName)}`;
    const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, 'application/pdf');

    // 2. 上傳封面（如果有）
    let coverImageUrl: string | undefined;
    if (input.coverBase64 && input.coverFileName) {
      const coverBuffer = Buffer.from(input.coverBase64, 'base64');
      const coverKey = `smart-books/covers/${Date.now()}-${input.coverFileName}`;
      const { url } = await storagePut(coverKey, coverBuffer, 'image/jpeg');
      coverImageUrl = url;
    }

    // 3. 建立書本記錄（processing 狀態）
    const [result] = await db2.insert(smartBooks).values({
      title: input.title,
      author: input.author,
      description: input.description,
      pdfUrl,
      pdfKey,
      coverImageUrl,
      processingStatus: 'processing',
      processingStep: '正在提取文字...',
      createdBy: ctx.user.id,
      contentType: input.contentType ?? "book",
    });
    const bookId = (result as any).insertId;

    // 4. 設定分類（如果有）
    if (input.categoryId) {
      await db2.update(smartBooks).set({ categoryId: input.categoryId }).where(eq(smartBooks.id, bookId));
    }

    // 5. 初始化進度（用 batchQaProgress 欄位追蹤全流程）
    const jobId = `auto-full-${bookId}-${Date.now()}`;
    const startedAt = Date.now();
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({
        jobId, type: 'auto_full', bookId,
        phase: 'extracting', // extracting → detecting → processing
        current: 0, total: 0,
        currentStep: '正在提取 PDF 文字...', currentChapter: '',
        status: 'running',
        successQA: 0, successQuiz: 0, successLesson: 0, successSplit: 0,
        failed: 0, skipped: 0, startedAt,
        chaptersDetected: 0,
      })
    }).where(eq(smartBooks.id, bookId));

    // 6. 背景執行全流程
    const tmpPath = path.join(os.tmpdir(), `auto-full-${bookId}-${Date.now()}.pdf`);
    fs.writeFileSync(tmpPath, pdfBuffer);

    setImmediate(async () => {
      const saveProgress = async (phase: string, step: string, chapterTitle: string,
        current: number, total: number, extra: Record<string, any> = {}, status: 'running' | 'done' | 'failed' = 'running') => {
        try {
          await db2.update(smartBooks).set({
            batchQaProgress: JSON.stringify({
              jobId, type: 'auto_full', bookId, phase,
              current, total,
              currentStep: step, currentChapter: chapterTitle,
              status, startedAt, ...extra,
            })
          }).where(eq(smartBooks.id, bookId));
        } catch { /* ignore */ }
      };

      try {
        // ===== Phase 1: 提取文字 =====
        await saveProgress('extracting', '正在提取 PDF 文字與書籤...', '', 0, 0);
        const totalPages = await getPdfPageCount(tmpPath);
        const { fullText, pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);
        const pdfToc = await extractPdfToc(tmpPath);

        await db2.update(smartBooks).set({
          totalPages,
          extractedText: fullText,
          pageIndex: pageIndex as any,
          pdfToc: pdfToc as any,
          processingStep: `已提取 ${totalPages} 頁文字`,
        }).where(eq(smartBooks.id, bookId));

        // ===== Phase 2: 偵測章節（自動確認）=====
        await saveProgress('detecting', '正在偵測章節大綱...', '', 0, 0);
        const chapters = await detectChapters(fullText, totalPages, pageIndex, tmpPath, 0,
          pdfToc.length > 0 ? pdfToc : undefined);

        if (chapters.length === 0) {
          throw new Error('無法偵測到章節，請改用手動上傳並確認大綱');
        }

        // 插入章節（兩輪：先插入章，再插入節）
        const chapterDbIds: number[] = [];
        for (let i = 0; i < chapters.length; i++) {
          const ch = chapters[i];
          const [chResult] = await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: ch.chapterNumber,
            title: ch.title,
            startPage: ch.startPage,
            endPage: ch.endPage,
            sortOrder: i,
          });
          chapterDbIds.push((chResult as any).insertId);
        }
        // 插入節（如果 detectChapters 偵測到節）
        for (let i = 0; i < chapters.length; i++) {
          const ch = chapters[i];
          if (ch.sections && ch.sections.length > 0) {
            for (const sec of ch.sections) {
              await db2.insert(smartBookChapters).values({
                bookId,
                chapterNumber: ch.chapterNumber,
                title: sec.title,
                startPage: sec.startPage,
                endPage: sec.endPage,
                sortOrder: sec.sortOrder,
                parentChapterId: chapterDbIds[i],
              });
            }
          }
        }

        await db2.update(smartBooks).set({
          processingStatus: 'ready',
          processingStep: `處理完成：${totalPages} 頁，${chapters.length} 個章節（自動確認）`,
        }).where(eq(smartBooks.id, bookId));

        await saveProgress('processing', `已偵測 ${chapters.length} 個章節，開始一鍵處理...`, '', 0, chapters.length,
          { chaptersDetected: chapters.length });

        // ===== Phase 3: 一鍵處理（拆節+知識點+選擇題）=====
        // 直接呼叫 batchProcessBook 的核心邏輯
        const allChapters = await db2.select().from(smartBookChapters)
          .where(eq(smartBookChapters.bookId, bookId))
          .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
        const total = allChapters.length;
        let successQA = 0, successQuiz = 0, successLesson = 0, successSplit = 0, failed = 0, skipped = 0;

        const updateProgress = async (current: number, step: string, chapterTitle: string) => {
          await saveProgress('processing', step, chapterTitle, current, total, {
            chaptersDetected: chapters.length,
            successQA, successQuiz, successLesson, successSplit, failed, skipped,
          });
        };

        // 步驟 A：拆分長章節（若書本已有從目錄解析的節，跳過 AI 拆分）
        const hasExistingSections = allChapters.some(ch => ch.parentChapterId !== null);
        if (!hasExistingSections) await updateProgress(0, '拆分長章節...', '');
        const mainChapters = await db2.select().from(smartBookChapters)
          .where(and(eq(smartBookChapters.bookId, bookId), isNull(smartBookChapters.parentChapterId)))
          .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
        const toSplit = hasExistingSections ? [] : mainChapters.filter(ch => {
          const pages = (ch.endPage || ch.startPage) - ch.startPage + 1;
          return pages >= 8 && ch.splitStatus !== 'done';
        });
        for (const chapter of toSplit) {
          await updateProgress(0, `拆分長章節: ${chapter.title}`, chapter.title);
          try {
            await db2.update(smartBookChapters).set({ splitStatus: 'splitting' }).where(eq(smartBookChapters.id, chapter.id));
            let chapterText = '';
            if (fullText && pageIndex) {
              const startEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.startPage);
              const endEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.endPage);
              if (startEntry && endEntry) {
                chapterText = fullText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
              }
            }
            const totalPgs = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
            const suggestedCount = Math.max(2, Math.min(8, Math.ceil(totalPgs / 6)));
            const splitResp = await invokeLLM({
              messages: [
                { role: 'system', content: '你是一位專業的教材編輯，負責將書本章節拆分為適合學習的子主題。請以JSON陣列格式回傳，不要有任何其他文字。' },
                { role: 'user', content: `書名：《${input.title}》\n章節：${chapter.title}（第${chapter.startPage}-${chapter.endPage}頁，共${totalPgs}頁）\n建議拆分為${suggestedCount}個子主題。\n章節內容：\n${chapterText || '（無文字內容，請根據章節標題合理拆分）'}\n請回傳JSON陣列：[{"title":"子主題標題","startPage":起始頁,"endPage":結束頁,"summary":"一句話說明"},...]` },
              ],
            });
            const splitContent = splitResp?.choices?.[0]?.message?.content || '';
            let subTopics: Array<{ title: string; startPage: number; endPage: number; summary?: string }> = [];
            try {
              const jsonMatch = splitContent.match(/\[.*\]/s);
              if (jsonMatch) subTopics = JSON.parse(jsonMatch[0]);
            } catch { /* ignore */ }
            if (subTopics.length >= 2) {
              for (let si = 0; si < subTopics.length; si++) {
                const st = subTopics[si];
                await db2.insert(smartBookChapters).values({
                  bookId,
                  chapterNumber: chapter.chapterNumber,
                  title: st.title,
                  startPage: Math.max(chapter.startPage, st.startPage || chapter.startPage),
                  endPage: Math.min(chapter.endPage || chapter.startPage, st.endPage || chapter.endPage || chapter.startPage),
                  sortOrder: si,
                  parentChapterId: chapter.id,
                  splitStatus: 'done',
                });
              }
              await db2.update(smartBookChapters).set({ splitStatus: 'done' }).where(eq(smartBookChapters.id, chapter.id));
              successSplit++;
            } else {
              await db2.update(smartBookChapters).set({ splitStatus: 'done' }).where(eq(smartBookChapters.id, chapter.id));
            }
          } catch (e: any) {
            console.error(`[AutoFull] split chapter ${chapter.id} failed:`, e?.message);
            await db2.update(smartBookChapters).set({ splitStatus: 'failed' }).where(eq(smartBookChapters.id, chapter.id));
            failed++;
          }
        }

        // 重新取得所有章節（包含子節）
        const allChaptersAfterSplit = await db2.select().from(smartBookChapters)
          .where(eq(smartBookChapters.bookId, bookId))
          .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
        // 若書本有節（parentChapterId != null），則以節為單位生成知識點和選擇題
        const hasSectionsB = allChaptersAfterSplit.some(ch => ch.parentChapterId !== null);
        const processChapters = hasSectionsB
          ? allChaptersAfterSplit.filter(ch => ch.parentChapterId !== null && ch.splitStatus !== 'splitting')
          : allChaptersAfterSplit.filter(ch => ch.parentChapterId === null && ch.splitStatus !== 'splitting');
        console.log(`[AutoFull] 書本 ${bookId} ${hasSectionsB ? '有節，以節為單位處理' : '無節，以章為單位處理'}，共 ${processChapters.length} 個單位`);
        const processTotal = processChapters.length;

        // 步驟 B：逐節生成知識點 + 選擇題
        for (let ci = 0; ci < processChapters.length; ci++) {
          const chapter = processChapters[ci];
          await updateProgress(ci + 1, `生成知識點: ${chapter.title}`, chapter.title);

          // 取得章節文字
          let chapterText = '';
          if (fullText && pageIndex) {
            const pageIdxTyped = pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
            const startEntry = pageIdxTyped.find(p => p.page === chapter.startPage);
            const endEntry = pageIdxTyped.find(p => p.page === Math.min(chapter.endPage || chapter.startPage, chapter.startPage + 15));
            if (startEntry) {
              const endChar = endEntry ? endEntry.endChar : (startEntry.endChar + 8000);
              chapterText = fullText.slice(startEntry.startChar, endChar).slice(0, 8000)
                .replace(/（第\d+頁）/g, '').replace(/第\d+頁/g, '').replace(/\[第\d+頁\]/g, '');
            }
          }

          // 生成知識點
          try {
            const textLen = chapterText.length;
            const lpCount = textLen < 800 ? 4 : textLen < 2000 ? 6 : textLen < 4000 ? 8 : textLen < 6000 ? 10 : 12;
            if (chapterText.length > 0) {
              const lpResp = await invokeLLM({
                messages: [
                  { role: 'system', content: `你是一位專業的課程設計師，擅長將教科書內容轉化為引導式學習知識點。請生成 ${lpCount} 個知識點，每個包含：explanation（家教口吻中文講解2-3句）、question（題目）、options（3個選項）、correctIndex（0-based）、hint（提示）、needsImage（false）、questionType（"zh"）、exampleSentence（""）、exampleTranslation（""）、wordPartOfSpeech（""）。以JSON格式回覆：{"points":[...]}` },
                  { role: 'user', content: `章節標題：${chapter.title}\n章節內容：\n${chapterText}` },
                ],
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: 'lesson_points',
                    strict: true,
                    schema: {
                      type: 'object',
                      properties: {
                        points: {
                          type: 'array',
                          items: {
                            type: 'object',
                            properties: {
                              explanation: { type: 'string' },
                              question: { type: 'string' },
                              options: { type: 'array', items: { type: 'string' } },
                              correctIndex: { type: 'number' },
                              hint: { type: 'string' },
                              needsImage: { type: 'boolean' },
                              questionType: { type: 'string' },
                              exampleSentence: { type: 'string' },
                              exampleTranslation: { type: 'string' },
                              wordPartOfSpeech: { type: 'string' },
                            },
                            required: ['explanation', 'question', 'options', 'correctIndex', 'hint', 'needsImage', 'questionType', 'exampleSentence', 'exampleTranslation', 'wordPartOfSpeech'],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ['points'],
                      additionalProperties: false,
                    },
                  },
                },
              });
              const lpContent = lpResp?.choices?.[0]?.message?.content || '';
              let points: any[] = [];
              try { points = JSON.parse(lpContent)?.points || []; } catch { /* ignore */ }
              for (const pt of points) {
                await db2.insert(lessonPoints).values({
                  bookId,
                  chapterId: chapter.id,
                  explanation: pt.explanation || '',
                  question: pt.question || '',
                  options: pt.options || [],
                  correctIndex: pt.correctIndex ?? 0,
                  hint: pt.hint || '',
                  needsImage: pt.needsImage || false,
                  questionType: pt.questionType || 'zh',
                  exampleSentence: pt.exampleSentence || '',
                  exampleTranslation: pt.exampleTranslation || '',
                  wordPartOfSpeech: pt.wordPartOfSpeech || '',
                });
              }
              if (points.length > 0) successLesson++;
            }
          } catch (e: any) {
            console.error(`[AutoFull] lesson points chapter ${chapter.id} failed:`, e?.message);
            failed++;
          }

          // 生成選擇題
          await updateProgress(ci + 1, `生成選擇題: ${chapter.title}`, chapter.title);
          try {
            if (chapterText.length > 0) {
              const quizResp = await invokeLLM({
                messages: [
                  { role: 'system', content: `你是一位專業的出題老師。請根據章節內容生成 5 道選擇題，每題包含：question（題目）、options（4個選項）、correctIndex（0-based正確答案索引）、hint（解析）、difficulty（easy/medium/hard）。以JSON格式回覆：{"questions":[...]}` },
                  { role: 'user', content: `章節標題：${chapter.title}\n難度：${input.difficulty}\n章節內容：\n${chapterText.slice(0, 4000)}` },
                ],
                response_format: {
                  type: 'json_schema',
                  json_schema: {
                    name: 'quiz_questions',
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
                              options: { type: 'array', items: { type: 'string' } },
                              correctIndex: { type: 'number' },
                              hint: { type: 'string' },
                              difficulty: { type: 'string' },
                            },
                            required: ['question', 'options', 'correctIndex', 'hint', 'difficulty'],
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
              const quizContent = quizResp?.choices?.[0]?.message?.content || '';
              let questions: any[] = [];
              try { questions = JSON.parse(quizContent)?.questions || []; } catch { /* ignore */ }
              for (const q of questions) {
                const hash = createHash('sha256').update((q.question || '') + JSON.stringify(q.options || [])).digest('hex');
                const existingH = await db2.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
                  .where(eq(smartBookReviewQuestions.contentHash, hash)).limit(1);
                if (existingH.length === 0) {
                  const diffVal = (['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : (input.difficulty === 'mixed' ? 'medium' : input.difficulty)) as 'easy' | 'medium' | 'hard';
                  await db2.insert(smartBookReviewQuestions).values({
                    bookId,
                    chapterId: chapter.id,
                    question: q.question || '',
                    options: q.options || [],
                    correctIndex: q.correctIndex ?? 0,
                    hint: q.hint || '',
                    difficulty: diffVal,
                    contentHash: hash,
                  });
                }
              }
              if (questions.length > 0) successQuiz++;
            }
          } catch (e: any) {
            console.error(`[AutoFull] quiz chapter ${chapter.id} failed:`, e?.message);
            failed++;
          }
        }

        // 完成
        await saveProgress('done', '全部完成！', '', processTotal, processTotal, {
          chaptersDetected: chapters.length,
          successQA, successQuiz, successLesson, successSplit, failed, skipped,
          finishedAt: Date.now(),
        }, 'done');
        console.log(`[AutoFull] 完成 bookId=${bookId}: chapters=${chapters.length}, split=${successSplit}, lesson=${successLesson}, quiz=${successQuiz}, failed=${failed}`);

      } catch (e: any) {
        console.error(`[AutoFull] 背景任務崩潰 bookId=${bookId}:`, e?.message);
        await saveProgress('failed', `處理失敗：${e?.message || '未知錯誤'}`, '', 0, 0, {}, 'failed');
        await db2.update(smartBooks).set({
          processingStatus: 'failed',
          processingStep: `自動處理失敗：${e?.message}`,
        }).where(eq(smartBooks.id, bookId));
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    });

    return { success: true, bookId, jobId, message: '已開始全自動處理，請稍後查看進度' };
  }),

  /** 查詢全自動處理進度 */
  getAutoProcessProgress: adminProcedure.input(z.object({ bookId: z.number() })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return null;
    const [book] = await db2.select({ batchQaProgress: smartBooks.batchQaProgress, processingStatus: smartBooks.processingStatus, processingStep: smartBooks.processingStep })
      .from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book?.batchQaProgress) return { phase: 'unknown', status: 'unknown', processingStep: book?.processingStep || '' };
    const progress = book.batchQaProgress as any;
    if (progress.type !== 'auto_full') return null;
    return progress as {
      jobId: string; type: string; bookId: number; phase: string;
      current: number; total: number;
      currentStep: string; currentChapter: string;
      status: 'running' | 'done' | 'failed';
      successQA: number; successQuiz: number; successLesson: number; successSplit: number;
      failed: number; skipped: number; startedAt: number; finishedAt?: number;
      chaptersDetected: number;
    };
  }),

  // ===== 書本分類 CRUD =====
  /** 取得所有分類 */
  listCategories: adminProcedure.query(async () => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const categories = await db2
      .select()
      .from(smartBookCategories)
      .orderBy(asc(smartBookCategories.sortOrder), asc(smartBookCategories.id));
    return categories.map(normalizeSmartBookCategoryForClient);
  }),

  /** 建立分類 */
  createCategory: adminProcedure.input(z.object({
    name: z.string().min(1).max(100),
    color: z.string().default('#6366f1'),
    icon: z.string().default('📚'),
    sortOrder: z.number().default(0),
    parentId: z.number().nullable().optional(),
    isHandoutRoot: z.number().default(0),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [result] = await db2.insert(smartBookCategories).values({
      name: input.name,
      color: input.color,
      icon: input.icon,
      sortOrder: input.sortOrder,
      parentId: input.parentId ?? null,
      isHandoutRoot: input.isHandoutRoot ?? 0,
      createdBy: ctx.user.id,
    });
    return { id: (result as any).insertId, ...input };
  }),

  /** 更新分類 */
  updateCategory: adminProcedure.input(z.object({
    id: z.number(),
    name: z.string().min(1).max(100).optional(),
    color: z.string().optional(),
    icon: z.string().optional(),
    sortOrder: z.number().optional(),
    parentId: z.number().nullable().optional(),
    isHandoutRoot: z.number().optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const { id, ...data } = input;
    await db2.update(smartBookCategories).set(data).where(eq(smartBookCategories.id, id));
    return { success: true };
  }),

  /** 刪除分類（同時將該分類的書本 categoryId 設為 null） */
  deleteCategory: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    // 將該分類的書本設為未分類
    await db2.update(smartBooks).set({ categoryId: null }).where(eq(smartBooks.categoryId, input.id));
    await db2.delete(smartBookCategories).where(eq(smartBookCategories.id, input.id));
    return { success: true };
  }),

  /** 批次更新分類排序 */
  reorderCategories: adminProcedure.input(z.object({
    orders: z.array(z.object({ id: z.number(), sortOrder: z.number() })),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    for (const { id, sortOrder } of input.orders) {
      await db2.update(smartBookCategories).set({ sortOrder }).where(eq(smartBookCategories.id, id));
    }
    return { success: true };
  }),

  /** 設定書本的分類 */
  setBookCategory: adminProcedure.input(z.object({
    bookId: z.number(),
    categoryId: z.number().nullable(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    // 判斷目標分類是否為講義子分類（parent_id 屬於 is_handout_root 的分類）
    let newContentType: 'book' | 'handout' = 'book';
    if (input.categoryId != null) {
      const [targetCat] = await db2.select().from(smartBookCategories).where(eq(smartBookCategories.id, input.categoryId)).limit(1);
      if (targetCat?.parentId != null) {
        // 檢查父分類是否為 is_handout_root
        const [parentCat] = await db2.select().from(smartBookCategories).where(eq(smartBookCategories.id, targetCat.parentId)).limit(1);
        if (parentCat?.isHandoutRoot === 1) newContentType = 'handout';
      } else if (targetCat?.isHandoutRoot === 1) {
        // 直接放在講義頂層分類下
        newContentType = 'handout';
      }
    }
    await db2.update(smartBooks).set({ categoryId: input.categoryId, contentType: newContentType }).where(eq(smartBooks.id, input.bookId));
    return { success: true };
  }),

  /** 取得類科已關聯的考題來源清單 */
  getCategoryExamSources: adminProcedure.input(z.object({
    categoryId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const links = await db2.select().from(smartBookCategoryExamSources)
      .where(eq(smartBookCategoryExamSources.categoryId, input.categoryId))
      .orderBy(asc(smartBookCategoryExamSources.sortOrder), asc(smartBookCategoryExamSources.id));
    // 依 sourceType 分別取得詳細資訊
    const result: any[] = [];
    for (const link of links) {
      if (link.sourceType === 'real_exam') {
        const [src] = await db2.select({ id: aiQuestionSources.id, title: aiQuestionSources.title, category: aiQuestionSources.category, detectedMcCount: aiQuestionSources.detectedMcCount, status: aiQuestionSources.status })
          .from(aiQuestionSources).where(eq(aiQuestionSources.id, link.sourceId)).limit(1);
        if (src) result.push({ ...link, detail: src });
      } else if (link.sourceType === 'ai_exam') {
        const [src] = await db2.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, category: aiGeneratedExams.category, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
          .from(aiGeneratedExams).where(eq(aiGeneratedExams.id, link.sourceId)).limit(1);
        if (src) result.push({ ...link, detail: src });
      } else if (link.sourceType === 'past_exam') {
        const [src] = await db2.select({ id: examSubjects.id, name: examSubjects.name, categoryId: examSubjects.categoryId })
          .from(examSubjects).where(eq(examSubjects.id, link.sourceId)).limit(1);
        if (src) result.push({ ...link, detail: src });
      }
    }
    return result;
  }),

  /** 搜尋可關聯的考題來源（供管理員選擇） */
  searchExamSources: adminProcedure.input(z.object({
    sourceType: z.enum(['real_exam', 'ai_exam', 'past_exam']),
    search: z.string().optional(),
    limit: z.number().default(20),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    if (input.sourceType === 'real_exam') {
      const conds: any[] = [eq(aiQuestionSources.isPublished, 1)];
      if (input.search) conds.push(sql`${aiQuestionSources.title} LIKE ${`%${input.search}%`}`);
      return db2.select({ id: aiQuestionSources.id, title: aiQuestionSources.title, category: aiQuestionSources.category, detectedMcCount: aiQuestionSources.detectedMcCount, status: aiQuestionSources.status })
        .from(aiQuestionSources).where(and(...conds)).limit(input.limit);
    } else if (input.sourceType === 'ai_exam') {
      const conds: any[] = [eq(aiGeneratedExams.isPublic, 1), eq(aiGeneratedExams.status, 'published')];
      if (input.search) conds.push(sql`${aiGeneratedExams.title} LIKE ${`%${input.search}%`}`);
      return db2.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, category: aiGeneratedExams.category, totalQuestions: aiGeneratedExams.totalQuestions, status: aiGeneratedExams.status })
        .from(aiGeneratedExams).where(and(...conds)).limit(input.limit);
    } else {
      const conds: any[] = [];
      if (input.search) conds.push(sql`${examSubjects.name} LIKE ${`%${input.search}%`}`);
      return db2.select({ id: examSubjects.id, name: examSubjects.name, categoryId: examSubjects.categoryId })
        .from(examSubjects).where(conds.length > 0 ? and(...conds) : undefined).limit(input.limit);
    }
  }),

  /** 新增類科關聯考題 */
  addCategoryExamSource: adminProcedure.input(z.object({
    categoryId: z.number(),
    sourceId: z.number(),
    sourceType: z.enum(['real_exam', 'ai_exam', 'past_exam']),
  })).mutation(async ({ ctx, input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    // 防止重複關聯
    const [existing] = await db2.select({ id: smartBookCategoryExamSources.id })
      .from(smartBookCategoryExamSources)
      .where(and(
        eq(smartBookCategoryExamSources.categoryId, input.categoryId),
        eq(smartBookCategoryExamSources.sourceId, input.sourceId),
        eq(smartBookCategoryExamSources.sourceType, input.sourceType),
      )).limit(1);
    if (existing) return { success: true, id: existing.id };
    const [result] = await db2.insert(smartBookCategoryExamSources).values({
      categoryId: input.categoryId,
      sourceId: input.sourceId,
      sourceType: input.sourceType,
      createdBy: ctx.user.id,
    });
    return { success: true, id: (result as any).insertId };
  }),

  /** 移除類科關聯考題 */
  removeCategoryExamSource: adminProcedure.input(z.object({
    id: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    await db2.delete(smartBookCategoryExamSources).where(eq(smartBookCategoryExamSources.id, input.id));
    return { success: true };
  }),

  /** 學生端：取得類科關聯的考題來源（含三種類型） */
  getCategoryExamSourcesForStudent: protectedProcedure.input(z.object({
    categoryId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const links = await db2.select().from(smartBookCategoryExamSources)
      .where(eq(smartBookCategoryExamSources.categoryId, input.categoryId))
      .orderBy(asc(smartBookCategoryExamSources.sortOrder), asc(smartBookCategoryExamSources.id));
    const result: any[] = [];
    for (const link of links) {
      if (link.sourceType === 'real_exam') {
        const [src] = await db2.select({ id: aiQuestionSources.id, title: aiQuestionSources.title, category: aiQuestionSources.category, detectedMcCount: aiQuestionSources.detectedMcCount })
          .from(aiQuestionSources)
          .where(and(eq(aiQuestionSources.id, link.sourceId), eq(aiQuestionSources.isPublished, 1))).limit(1);
        if (src) result.push({ linkId: link.id, sourceType: 'real_exam', sourceId: link.sourceId, title: src.title, category: src.category, questionCount: src.detectedMcCount ?? 0 });
      } else if (link.sourceType === 'ai_exam') {
        const [src] = await db2.select({ id: aiGeneratedExams.id, title: aiGeneratedExams.title, category: aiGeneratedExams.category, totalQuestions: aiGeneratedExams.totalQuestions })
          .from(aiGeneratedExams)
          .where(and(eq(aiGeneratedExams.id, link.sourceId), eq(aiGeneratedExams.isPublic, 1), eq(aiGeneratedExams.status, 'published'))).limit(1);
        if (src) result.push({ linkId: link.id, sourceType: 'ai_exam', sourceId: link.sourceId, title: src.title, category: src.category, questionCount: src.totalQuestions ?? 0 });
      } else if (link.sourceType === 'past_exam') {
        const [src] = await db2.select({ id: examSubjects.id, name: examSubjects.name })
          .from(examSubjects).where(eq(examSubjects.id, link.sourceId)).limit(1);
        if (src) {
          const [qCount] = await db2.select({ cnt: sql<number>`count(*)` }).from(examQuestions).where(and(eq(examQuestions.subjectId, link.sourceId), eq(examQuestions.questionType, 'multiple_choice'))).limit(1);
          result.push({ linkId: link.id, sourceType: 'past_exam', sourceId: link.sourceId, title: src.name, category: '', questionCount: Number(qCount?.cnt ?? 0) });
        }
      }
    }
    return result;
  }),

  /**
   * 上傳 PDF 到 S3 臨時路徑，回傳 S3 URL（供後續 previewOutline/visualDetectOutline 使用）
   * 解決 Cloud Run 180s timeout 問題：前端先上傳 PDF，再呼叫分析端點
   */
  uploadTempPdf: adminProcedure.input(z.object({
    pdfBase64: z.string(),
    fileName: z.string(),
  })).mutation(async ({ input }) => {
    const pdfBuffer = Buffer.from(input.pdfBase64, 'base64');
    const tempKey = `smart-books/temp/${Date.now()}-${sanitizeFilenameForS3(input.fileName)}`;
    const { url: pdfUrl } = await storagePut(tempKey, pdfBuffer, 'application/pdf');
    console.log(`[uploadTempPdf] 上傳完成: ${tempKey} (原始檔名: ${input.fileName}), size=${pdfBuffer.length}`);
    return { pdfUrl, tempKey, fileName: input.fileName };
  }),

  /**
   * 啟動非同步大綱預覽 Job（繞過 Cloud Run 180s timeout）
   * 前端呼叫此端點取得 jobId，再輪詢 getPreviewJobStatus
   */
  startPreviewJob: adminProcedure.input(z.object({
    pdfUrl: z.string(),
    fileName: z.string(),
    structureLevel: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional().default(2),
    useVisual: z.boolean().optional().default(false),
    scanStartPage: z.number().min(1).optional().default(1),
    scanEndPage: z.number().min(1).optional().default(20),
  })).mutation(async ({ input }) => {
    const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    // 在 DB 建立 job 記錄，儲存輸入參數（讓 getPreviewJobStatus 可以執行工作）
    // 注意：Cloud Run 在 request 結束後會暫停 container，背景 async 會被殺掉
    // 所以改為在 getPreviewJobStatus 輪詢時執行實際工作
    const db = await getDb();
    await db.insert(previewJobs).values({
      id: jobId,
      status: 'pending',
      inputJson: JSON.stringify(input),
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    return { jobId };
  }),

  /** 查詢非同步大綱預覽 Job 狀態（DB 版本）
   * Cloud Run 修復：如果 job 是 pending，在這個 request 裡直接執行工作
   * （背景 async 在 request 結束後會被 Cloud Run 殺掉，所以改為在輪詢時執行）
   */
  getPreviewJobStatus: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(async ({ input }) => {
      const db = await getDb();
      const rows = await db.select().from(previewJobs).where(eq(previewJobs.id, input.jobId)).limit(1);
      const job = rows[0];
      if (!job) return { status: 'error' as const, error: '找不到任務（可能已過期）' };
      if (job.status === 'done') {
        const result = job.resultJson ? JSON.parse(job.resultJson) : null;
        return { status: 'done' as const, result };
      }
      if (job.status === 'error') return { status: 'error' as const, error: job.errorMsg || '未知錯誤' };

      // === Cloud Run 修復：pending 時在這個 request 裡直接執行工作 ===
      // 這樣工作在 active HTTP request 生命週期內，Cloud Run 不會殺掉它
      if (job.status === 'pending' && job.inputJson) {
        let jobInput: any;
        try { jobInput = JSON.parse(job.inputJson); } catch {}
        if (jobInput?.pdfUrl) {
          // 用 WHERE status='pending' 防止 race condition：只有一個 request 能成功更新
          const updateResult = await db.update(previewJobs)
            .set({ status: 'running', progress: '正在下載 PDF...', updatedAt: Date.now() })
            .where(and(eq(previewJobs.id, input.jobId), eq(previewJobs.status, 'pending')));
          // Drizzle MySQL 回傳 [ResultSetHeader, ...]，第一個元素有 affectedRows
          const affected = (updateResult as any)?.[0]?.affectedRows ?? 1; // 預設 1 避免誤判
          if (affected === 0) {
            // 其他 request 已經在執行，直接回傳 running 狀態
            return { status: 'running' as const, progress: '正在下載 PDF...' };
          }

          // 在這個 request 裡同步執行工作（await，不是背景）
          try {
            const encodedUrl = jobInput.pdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
            console.log(`[getPreviewJobStatus] 開始下載 PDF: ${encodedUrl.slice(0, 80)}...`);
            const resp = await fetch(encodedUrl);
            if (!resp.ok) throw new Error(`下載 PDF 失敗: ${resp.status}`);
            const pdfBuffer = Buffer.from(await resp.arrayBuffer());
            console.log(`[getPreviewJobStatus] PDF 下載完成，大小: ${pdfBuffer.length} bytes`);
            const tmpPath = path.join(os.tmpdir(), `preview-job-${input.jobId}.pdf`);
            fs.writeFileSync(tmpPath, pdfBuffer);

            try {
              let result: any;

              // === 第一步：讀取書籤（pdfjs 同時取得總頁數，比 pdfinfo 更可靠）===
              let totalPages = 0;

              // === 第二步：優先嘗試書籤（最快，< 1s）===
              let bookmarkResult: any = null;
              try {
                await db.update(previewJobs)
                  .set({ progress: '正在讀取書籤...', updatedAt: Date.now() })
                  .where(eq(previewJobs.id, input.jobId));
                const rawToc = await extractPdfToc(tmpPath);
                // pdfjs 已經讀取 PDF，順便取得總頁數
                if ((rawToc as any).totalPages) totalPages = (rawToc as any).totalPages;
                console.log(`[getPreviewJobStatus] 書籤數: ${rawToc.length}，總頁數: ${totalPages}`);
                if (rawToc.length > 0) {
                  await db.update(previewJobs)
                    .set({ progress: `發現 ${rawToc.length} 個書籤，正在解析...`, updatedAt: Date.now() })
                    .where(eq(previewJobs.id, input.jobId));
                  const bookmarkChapters = await detectChapters('', totalPages || 999, [], tmpPath, 0, rawToc, jobInput.structureLevel ?? 2);
                  if (bookmarkChapters.length > 0) {
                    // 用 regex 從目錄頁提取完整章節名稱（不用 LLM，更快）
                    const chapterNameMap = new Map<string, string>();
                    const cnToArabic: Record<string, number> = {
                      '零': 0, '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
                      '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
                      '十一': 11, '十二': 12, '十三': 13, '十四': 14, '十五': 15,
                    };
                    try {
                      // 提取前 15 頁目錄文字
                      const { stdout: tocOut } = await execAsync(
                        `/usr/bin/pdftotext -f 1 -l 15 -layout -enc UTF-8 "${tmpPath}" -`,
                        { timeout: 15000, maxBuffer: 2 * 1024 * 1024 }
                      );
                      const tocLines = tocOut.split('\n');
                      for (const line of tocLines) {
                        // 匹配「第X章 章名」格式（支援阿拉伯數字和中文數字）
                        const m = line.match(/第([\u96f6\u3007\u4e00-\u4e5d\u5341\u767e\d]+)章\s+(.+?)(?:\s*[\.\u2026\u30fb·]{3,}|\s+\d|$)/);
                        if (m) {
                          const numStr = m[1];
                          const rawName = m[2].trim().replace(/[\.\u2026\u30fb·\s]+$/, '').trim();
                          if (!rawName) continue;
                          let num: number;
                          if (/^\d+$/.test(numStr)) {
                            num = parseInt(numStr, 10);
                          } else {
                            num = cnToArabic[numStr] ?? -1;
                          }
                          if (num >= 0 && !chapterNameMap.has(String(num))) {
                            chapterNameMap.set(String(num), `第${numStr}章 ${rawName}`);
                          }
                        }
                      }
                      console.log(`[getPreviewJobStatus] regex 提取章節名稱:`, Object.fromEntries(chapterNameMap));
                    } catch (e: any) {
                      console.warn('[getPreviewJobStatus] 目錄頁提取失敗:', e?.message);
                    }

                    // 用 parseTocSections (LLM) 提取節資料
                    let tocSectionsData: any[] = [];
                    try {
                      await db.update(previewJobs)
                        .set({ progress: '正在提取節資料（LLM 分析目錄）...', updatedAt: Date.now() })
                        .where(eq(previewJobs.id, input.jobId));
                      tocSectionsData = await parseTocSections(tmpPath, jobInput.structureLevel ?? 2);
                      console.log(`[getPreviewJobStatus] parseTocSections 取得 ${tocSectionsData.length} 章節資料`);
                    } catch (e: any) {
                      console.warn('[getPreviewJobStatus] parseTocSections 失敗:', e?.message);
                    }

                    // 建立章節編號到節資料的映射
                    const chapterSectionsMap = new Map<string, any[]>();
                    for (const tocCh of tocSectionsData) {
                      const t = tocCh.chapterTitle || '';
                      // 如果 chapterNameMap 沒有該章，用 LLM 的章名補充
                      const m = t.match(/第([\u96f6\u3007\u4e00-\u4e5d\u5341\u767e\d]+)章/);
                      if (m) {
                        const numStr = m[1];
                        let num: number;
                        if (/^\d+$/.test(numStr)) {
                          num = parseInt(numStr, 10);
                        } else {
                          num = cnToArabic[numStr] ?? -1;
                        }
                        if (num >= 0) {
                          // 如果 regex 沒有取到章名，用 LLM 的
                          if (!chapterNameMap.has(String(num))) {
                            chapterNameMap.set(String(num), t);
                          }
                          // 儲存節資料
                          if (tocCh.sections && tocCh.sections.length > 0) {
                            chapterSectionsMap.set(String(num), tocCh.sections);
                          }
                        }
                      }
                    }
                    console.log(`[getPreviewJobStatus] 章節映射:`, Object.fromEntries(chapterNameMap));
                    console.log(`[getPreviewJobStatus] 節資料映射章數:`, chapterSectionsMap.size);

                    bookmarkResult = {
                      totalPages: totalPages || bookmarkChapters[bookmarkChapters.length - 1]?.endPage || 999,
                      tocFound: true, tocPages: [],
                      chapters: bookmarkChapters.map((ch, idx) => {
                        // 嘗試用目錄頁的完整名稱替換書籤的「第X章」
                        let finalTitle = ch.title;
                        let chNum = -1;
                        const chNumMatch = ch.title.match(/第([\u96f6\u3007\u4e00-\u4e5d\u5341\u767e\d]+)章/);
                        if (chNumMatch) {
                          const numStr = chNumMatch[1];
                          if (/^\d+$/.test(numStr)) {
                            chNum = parseInt(numStr, 10);
                          } else {
                            chNum = cnToArabic[numStr] ?? -1;
                          }
                          if (chNum >= 0 && chapterNameMap.has(String(chNum))) {
                            finalTitle = chapterNameMap.get(String(chNum))!;
                          }
                        }
                        // 提取節資料，並換算為 PDF 物理頁碼
                        let sections: any[] = [];
                        if (chNum >= 0 && chapterSectionsMap.has(String(chNum))) {
                          const rawSecs = chapterSectionsMap.get(String(chNum))!;
                          // 找到該章對應的 tocSectionsData 取得 chapterBookPage
                          const tocChData = tocSectionsData.find((t: any) => {
                            const tm = (t.chapterTitle || '').match(/第([零〇一-九十百\d]+)章/);
                            if (!tm) return false;
                            const tn = /^\d+$/.test(tm[1]) ? parseInt(tm[1], 10) : (cnToArabic[tm[1]] ?? -1);
                            return tn === chNum;
                          });
                          const chapterBookPage = tocChData?.chapterBookPage ?? 1;
                          // 換算公式：節的 PDF 物理頁碼 = 章的 startPage + (節的 bookPage - 章的 chapterBookPage)
                          const sectionWithPages = rawSecs.map((sec: any, si: number) => {
                            const sectionPhysPage = ch.startPage + ((sec.bookPage || 1) - chapterBookPage);
                            return {
                              sectionNumber: si + 1,
                              title: sec.title || `第${si + 1}節`,
                              startPage: Math.max(ch.startPage, sectionPhysPage),
                              sortOrder: si,
                            };
                          });
                          sections = sectionWithPages.map((sec: any, si: number) => ({
                            ...sec,
                            endPage: si + 1 < sectionWithPages.length
                              ? sectionWithPages[si + 1].startPage - 1
                              : ch.endPage,
                          }));
                        }
                        return {
                          title: finalTitle, startPage: ch.startPage, endPage: ch.endPage,
                          partTitle: (ch as any).partTitle || undefined, chapterNumber: idx + 1, pageLabel: '',
                          sections: sections.length > 0 ? sections : undefined,
                        };
                      }),
                      rawChapters: [],
                    };
                  }
                }
              } catch (bookmarkErr: any) {
                console.warn('[getPreviewJobStatus] 書籤路徑失敗:', bookmarkErr?.message);
              }

              if (bookmarkResult) {
                result = bookmarkResult;
              } else {
                // === 第三步：無書籤 → 只取前 30 頁文字分析目錄（< 10s）===
                const scanEnd = jobInput.useVisual ? (jobInput.scanEndPage ?? 20) : 30;
                const scanStart = jobInput.useVisual ? Math.max(1, jobInput.scanStartPage ?? 1) : 1;
                await db.update(previewJobs)
                  .set({ progress: `正在提取前 ${scanEnd} 頁文字...`, updatedAt: Date.now() })
                  .where(eq(previewJobs.id, input.jobId));

                let tocText = '';
                try {
                  const { stdout } = await execAsync(
                    `/usr/bin/pdftotext -f ${scanStart} -l ${scanEnd} -layout -enc UTF-8 "${tmpPath}" -`,
                    { timeout: 60000, maxBuffer: 10 * 1024 * 1024 }
                  );
                  tocText = stdout.trim();
                  console.log(`[getPreviewJobStatus] pdftotext 成功，${tocText.length} 字元`);
                } catch (e: any) {
                  console.error('[getPreviewJobStatus] pdftotext 前N頁失敗:', e?.message || e);
                  // fallback：pdf-parse
                  try {
                    const pdfParse = (await import('pdf-parse')).default;
                    const buf = fs.readFileSync(tmpPath);
                    const data = await pdfParse(buf, { max: scanEnd });
                    tocText = data.text?.trim() || '';
                    console.log(`[getPreviewJobStatus] pdf-parse fallback 成功，${tocText.length} 字元`);
                  } catch (e2: any) {
                    console.error('[getPreviewJobStatus] pdf-parse fallback 也失敗:', e2?.message || e2);
                  }
                }

                if (!tocText) throw new Error('無法提取 PDF 文字，請確認是數位 PDF（非掃描版）');

                await db.update(previewJobs)
                  .set({ progress: '正在偵測章節結構...', updatedAt: Date.now() })
                  .where(eq(previewJobs.id, input.jobId));

                const pages = tocText.split('\f');
                const simplePageIndex = pages.map((text, i) => ({
                  page: scanStart + i, startChar: 0, endChar: text.length, text: text.slice(0, 200)
                }));

                const [chapters, tocSections] = await Promise.all([
                  detectChapters(tocText, totalPages || 999, simplePageIndex, tmpPath, 0, undefined, jobInput.structureLevel ?? 2),
                  parseTocSections(tmpPath, jobInput.structureLevel ?? 2),
                ]);
                result = { totalPages: totalPages || 999, chapters, tocSections, textPreview: tocText.slice(0, 500) };
              }

              // 完成，存入 DB
              await db.update(previewJobs)
                .set({ status: 'done', resultJson: JSON.stringify(result), updatedAt: Date.now() })
                .where(eq(previewJobs.id, input.jobId));
              return { status: 'done' as const, result };
            } finally {
              try { fs.unlinkSync(tmpPath); } catch {}
            }
          } catch (err: any) {
            console.error('[getPreviewJobStatus] 執行失敗:', err);
            await db.update(previewJobs)
              .set({ status: 'error', errorMsg: err?.message || '未知錯誤', updatedAt: Date.now() })
              .where(eq(previewJobs.id, input.jobId));
            return { status: 'error' as const, error: err?.message || '未知錯誤' };
          }
        }
      }

      return { status: job.status as 'pending' | 'running', progress: job.progress ?? undefined };
    }),

  /**
   * 預覽大綱：接收 PDF URL（推薦）或 base64（向後相容），提取文字+書籤，回傳章節大綱預覽（不寫入DB）
   * 用於上傳前讓管理員確認章節結構
   */
  previewOutline: adminProcedure.input(z.object({
    pdfBase64: z.string().optional(),
    pdfUrl: z.string().optional(),
    fileName: z.string(),
    structureLevel: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional().default(2),
  })).mutation(async ({ input }) => {
    let pdfBuffer: Buffer;
    if (input.pdfUrl) {
      // 新流程：從 S3 URL 下載 PDF
      const encodedUrl = input.pdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
      const resp = await fetch(encodedUrl);
      if (!resp.ok) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `下載 PDF 失敗: ${resp.status}` });
      pdfBuffer = Buffer.from(await resp.arrayBuffer());
    } else if (input.pdfBase64) {
      // 舊流程（向後相容）
      pdfBuffer = Buffer.from(input.pdfBase64, 'base64');
    } else {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '請提供 pdfUrl 或 pdfBase64' });
    }
    const tmpPath = path.join(os.tmpdir(), `preview-outline-${Date.now()}.pdf`);
    fs.writeFileSync(tmpPath, pdfBuffer);
    try {
      const totalPages = await getPdfPageCount(tmpPath);
      if (totalPages === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "無法取得 PDF 頁數，請確認檔案格式" });
      const { fullText, pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);
      // 同時執行章節偵測和目錄解析（節的結構）
      console.log(`[previewOutline] 開始 Promise.all，structureLevel=${input.structureLevel}`);
      const [chapters, tocSections] = await Promise.all([
        detectChapters(fullText, totalPages, pageIndex, tmpPath, 0, undefined, input.structureLevel),
        parseTocSections(tmpPath, input.structureLevel),
      ]);
      console.log(`[previewOutline] Promise.all 完成，chapters=${chapters.length} tocSections=${tocSections.length}`);

      // 將目錄解析的節資訊對應到偵測到的章
      // 中文數字→阿拉伯數字正規化（讓「第一章」和「第1章」能互相比對）
      // 中文數字轉阿拉伯數字（支援十、十一、十二、二十等兩位數）
      const cnToArabic = (cn: string): string => {
        const single: Record<string, number> = { '零':0,'〇':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10,'百':100 };
        // 先處理「十X」、「X十Y」、「X十」、「十」
        if (cn === '十') return '10';
        if (/^十[一二三四五六七八九]$/.test(cn)) return String(10 + (single[cn[1]] || 0));
        if (/^[一二三四五六七八九]十[一二三四五六七八九]$/.test(cn)) return String((single[cn[0]] || 0) * 10 + (single[cn[2]] || 0));
        if (/^[一二三四五六七八九]十$/.test(cn)) return String((single[cn[0]] || 0) * 10);
        // 單一數字
        return cn.split('').map((c: string) => single[c] !== undefined ? String(single[c]) : c).join('');
      };
      const normalizeChapterKey = (key: string): string => {
        // 把「第十章」→「第10章」，「第十一章」→「第11章」等
        return key.replace(/第([零〇一二三四五六七八九十百]+)章/, (_, num) => {
          return `第${cnToArabic(num)}章`;
        });
      };

      // 比對章標題（去除頁碼和點線後）
      // key 格式：「篇名|章號」（如「第一篇|第一章」），避免多篇同名章號衝突
      const chapterSectionsMap = new Map<string, { chapterBookPage: number; sections: Array<{ title: string; bookPage: number }>; fullTitle: string; partTitle?: string }>();
      for (const tocCh of tocSections) {
        // 提取「第X章」部分作為 key（同時存中文版和阿拉伯數字版）
        const rawKey = tocCh.chapterTitle.match(/第[零〇一二三四五六七八九十百\d]+章/)?.[0] || tocCh.chapterTitle;
        const normKey = normalizeChapterKey(rawKey);
        const data = { chapterBookPage: tocCh.chapterBookPage, sections: tocCh.sections, fullTitle: tocCh.chapterTitle, partTitle: tocCh.partTitle };
        // 優先用「篇名|章號」作為 key（避免多篇同名章號衝突）
        // 同時存完整篇名和简短篇號（如「第一篇 刑法ABC」和「第一篇」）
        const shortPartTitle = tocCh.partTitle ? (tocCh.partTitle.match(/第[零〇一二三四五六七八九十百\d]+篇/)?.[0] || tocCh.partTitle) : '';
        const partPrefix = tocCh.partTitle ? `${tocCh.partTitle}|` : '';
        const shortPartPrefix = shortPartTitle && shortPartTitle !== tocCh.partTitle ? `${shortPartTitle}|` : '';
        const partRawKey = `${partPrefix}${rawKey}`;
        const partNormKey = `${partPrefix}${normKey}`;
        chapterSectionsMap.set(partRawKey, data);
        if (partNormKey !== partRawKey) chapterSectionsMap.set(partNormKey, data);
        // 同時存简短篇號版本（如「第一篇|第一章」）
        if (shortPartPrefix) {
          if (!chapterSectionsMap.has(`${shortPartPrefix}${rawKey}`)) chapterSectionsMap.set(`${shortPartPrefix}${rawKey}`, data);
          if (normKey !== rawKey && !chapterSectionsMap.has(`${shortPartPrefix}${normKey}`)) chapterSectionsMap.set(`${shortPartPrefix}${normKey}`, data);
        }
        // 同時存不含篇名的 key 作為 fallback（只在沒有衝突時有效）
        if (!chapterSectionsMap.has(rawKey)) chapterSectionsMap.set(rawKey, data);
        if (normKey !== rawKey && !chapterSectionsMap.has(normKey)) chapterSectionsMap.set(normKey, data);
        // 同時用純章名（去除章號前綴）作為 key，方便書籤標題不含章號時也能匹配
        const chapterNameOnly = tocCh.chapterTitle.replace(/^第[零〇一二三四五六七八九十百\d]+章\s*/, '').trim();
        if (chapterNameOnly && chapterNameOnly !== rawKey) {
          if (!chapterSectionsMap.has(chapterNameOnly)) chapterSectionsMap.set(chapterNameOnly, data);
          const noSpaceKey = chapterNameOnly.replace(/\s+/g, '');
          if (!chapterSectionsMap.has(noSpaceKey)) chapterSectionsMap.set(noSpaceKey, data);
        }
        // 完整標題也存一份
        const fullTitleKey = tocCh.chapterTitle.replace(/\s+/g, ' ').trim();
        if (!chapterSectionsMap.has(fullTitleKey)) chapterSectionsMap.set(fullTitleKey, data);
      }

      console.log(`[previewOutline] tocSections.length=${tocSections.length} chapterSectionsMap.size=${chapterSectionsMap.size} mapKeys=${JSON.stringify(Array.from(chapterSectionsMap.keys()).slice(0,8))}`);
      return {
        totalPages,
        chapters: chapters.map((ch, i) => {
          // 從章標題中提取「第X章」作為 key 查找節（同時嘗試中文和阿拉伯數字版）
          const rawKey = ch.title.match(/第[零〇一二三四五六七八九十百\d]+章/)?.[0] || ch.title;
          const normKey = normalizeChapterKey(rawKey);
          // 純章名（去除章號前綴）也嘗試匹配
          const chNameOnly = ch.title.replace(/^第[零〇一二三四五六七八九十百\d]+章\s*/, '').trim();
          // 優先用「篇名|章號」查找，避免多篇同名章號衝突
          const chPartTitle = (ch as any).partTitle as string | undefined;
          const partPrefix = chPartTitle ? `${chPartTitle}|` : '';
          const tocChData = (partPrefix ? chapterSectionsMap.get(`${partPrefix}${rawKey}`) || chapterSectionsMap.get(`${partPrefix}${normKey}`) : undefined)
            || chapterSectionsMap.get(rawKey)
            || chapterSectionsMap.get(normKey)
            || chapterSectionsMap.get(ch.title.replace(/\s+/g, ' ').trim())
            || chapterSectionsMap.get(chNameOnly)
            || chapterSectionsMap.get(chNameOnly.replace(/\s+/g, ''));
          console.log(`[previewOutline] ch.title=${ch.title} rawKey=${rawKey} chNameOnly=${chNameOnly} tocChData=${tocChData ? 'found('+tocChData.sections.length+'sec)' : 'NOT FOUND'} mapKeys=${JSON.stringify(Array.from(chapterSectionsMap.keys()).slice(0,5))}`);
          const sections = tocChData?.sections || [];
          const chapterBookPage = tocChData?.chapterBookPage ?? 1;
          // 優先使用目錄的完整章名（含中文數字，如「第十章 負債」），fallback 到書簽章名
          const preferredTitle = tocChData?.fullTitle && tocChData.fullTitle.trim().length > 2
            ? tocChData.fullTitle.replace(/\s+/g, ' ').trim()
            : ch.title;

          let sectionWithEndPages: Array<{ title: string; startPage: number; endPage: number; sectionNumber: number; sortOrder: number; tocCode?: string }>;

          if (sections.length > 0) {
            // 有目錄節：用 tocCode 搜尋頁眉找到物理頁碼
            console.log(`[previewOutline] 章「${ch.title}」有 ${sections.length} 個節，sections[0].tocCode=${sections[0]?.tocCode}, ch.startPage=${ch.startPage}`);
            const sectionWithPages = sections.map((sec: any, si: number) => {
              let physPage = 0;
              if (sec.tocCode) {
                // 從正文起始頁搜尋（至少從第 5 頁開始，跳過目錄頁）
                const searchFrom = Math.max(ch.startPage > 0 ? ch.startPage : 1, 5);
                const found = findPageByTocCode(sec.tocCode, pageIndex, fullText, searchFrom);
                console.log(`[previewOutline] 節「${sec.title}」tocCode=${sec.tocCode} searchFrom=${searchFrom} found=${found}`);
                physPage = found ?? 0;
              } else {
                console.log(`[previewOutline] 節「${sec.title}」沒有 tocCode！sec=`, JSON.stringify(sec));
              }
              return {
                sectionNumber: si + 1,
                title: sec.title,
                startPage: physPage,
                sortOrder: si,
                tocCode: sec.tocCode || undefined,
              };
            });
            sectionWithEndPages = sectionWithPages.map((sec, si) => ({
              ...sec,
              endPage: si + 1 < sectionWithPages.length
                ? (sectionWithPages[si + 1].startPage > 0 ? sectionWithPages[si + 1].startPage - 1 : 0)
                : ch.endPage,
            }));
          } else if (ch.sections && ch.sections.length > 0) {
            // 無目錄節（講義等）：使用 detectChapters 從頁面文字偵測到的節
            sectionWithEndPages = ch.sections;
          } else {
            sectionWithEndPages = [];
          }

          // partTitle 優先從 tocSections（目錄解析）取得，fallback 到 detectChapters（書籤路徑）的 partTitle
          const partTitle = tocChData?.partTitle || (ch as any).partTitle as string | undefined;

          // 章的 tocCode
          const chTocCode = (tocChData as any)?.chapterTocCode || undefined;

          return {
            chapterNumber: ch.chapterNumber,
            title: preferredTitle,
            startPage: ch.startPage,
            endPage: ch.endPage,
            sortOrder: i,
            sections: sectionWithEndPages,
            partTitle,
            tocCode: chTocCode,
          };
        }),
        textPreview: fullText.slice(0, 500),
      };
    } finally {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }),

  /**
   * AI 視覺辨識目錄：用 pdftotext 提取文字後讓 AI 分析目錄結構
   * 接收 PDF URL（推薦）或 base64（向後相容），支援自訂掃描頁碼範圍，預設前 20 頁
   */
  visualDetectOutline: adminProcedure.input(z.object({
    pdfBase64: z.string().optional(),
    pdfUrl: z.string().optional(),
    fileName: z.string(),
    structureLevel: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional().default(2),
    scanStartPage: z.number().min(1).optional().default(1),   // 掃描起始頁（1-based）
    scanEndPage: z.number().min(1).optional().default(20),    // 掃描結束頁（1-based）
  })).mutation(async ({ input }) => {
    let pdfBuffer: Buffer;
    if (input.pdfUrl) {
      // 新流程：從 S3 URL 下載 PDF
      const encodedUrl = input.pdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
      const resp = await fetch(encodedUrl);
      if (!resp.ok) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `下載 PDF 失敗: ${resp.status}` });
      pdfBuffer = Buffer.from(await resp.arrayBuffer());
    } else if (input.pdfBase64) {
      // 舊流程（向後相容）
      pdfBuffer = Buffer.from(input.pdfBase64, 'base64');
    } else {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '請提供 pdfUrl 或 pdfBase64' });
    }
    const tmpPath = path.join(os.tmpdir(), `visual-outline-${Date.now()}.pdf`);
    fs.writeFileSync(tmpPath, pdfBuffer);
    try {
      const totalPages = await getPdfPageCount(tmpPath);
      if (totalPages === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '無法取得 PDF 頁數' });

      const startPage = Math.max(1, input.scanStartPage ?? 1);
      const endPage = Math.min(totalPages, input.scanEndPage ?? 20);
      console.log(`[visualDetectOutline] 掃描頁碼範圍: ${startPage}-${endPage} / 共 ${totalPages} 頁`);

      // 用 pdftotext 直接提取指定頁碼範圍的文字（數位 PDF 最快最準）
      let tocText = '';
      try {
        const { stdout } = await execAsync(
          `pdftotext -f ${startPage} -l ${endPage} -layout "${tmpPath}" -`,
          { timeout: 30000 }
        );
        tocText = stdout.trim();
      } catch (e) {
        console.warn('[visualDetectOutline] pdftotext 失敗，改用圖片辨識', e);
      }

      console.log(`[visualDetectOutline] pdftotext 提取 ${startPage}-${endPage} 頁，共 ${tocText.length} 字元`);

      // 建立不同結構層級的 prompt
      const structureHint = {
        2: '章節結構：章（第X章）→節（第X節）',
        3: '章節結構：篹（第X篹）→章（第X章）→節',
        4: '章節結構：部（第X部）→篹→章→節',
        5: '解題書結構：部分（第N部分）→主題（主題N）→題型（題型N.M）',
      }[input.structureLevel ?? 2];

      // ===【優先路徑】嘗試用 PDF 書籤提取章節===
      // 書籤比 AI 分析更準確，優先使用
      try {
        const rawToc = await extractPdfToc(tmpPath);
        if (rawToc.length > 0) {
          console.log(`[visualDetectOutline] 發現 ${rawToc.length} 個書籤，優先使用書籤路徑`);
          // 使用 detectChapters 的書籤邏輯（只傳書籤，不傳文字，讓它走書籤路徑）
          const { fullText, pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);
          const bookmarkChapters = await detectChapters(
            fullText, totalPages, pageIndex, tmpPath, 0, rawToc, input.structureLevel ?? 2
          );
          if (bookmarkChapters.length > 0) {
            console.log(`[visualDetectOutline] 書籤路徑成功: ${bookmarkChapters.length} 章`);
            return {
              totalPages,
              tocFound: true,
              tocPages: [],
              chapters: bookmarkChapters.map((ch, idx) => ({
                title: ch.title,
                startPage: ch.startPage,
                endPage: ch.endPage,
                partTitle: (ch as any).partTitle || undefined,
                chapterNumber: idx + 1,
                pageLabel: '',
              })),
              rawChapters: [],
            };
          }
        }
      } catch (bookmarkErr) {
        console.warn('[visualDetectOutline] 書籤路徑失敗，fallback 到 AI:', bookmarkErr);
      }

      if (!tocText) {
        throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '無法提取 PDF 文字，請確認是數位 PDF（非揃描版）' });
      }

      // structureLevel=5 解題書：用正規表達式直接解析，不需要 AI
      let parsed: { tocFound: boolean; tocPages: number[]; chapters: Array<{ title: string; pageLabel: string; partTitle: string; itemType?: string }> };

      if (input.structureLevel === 5) {
        // 解題書正規表達式解析：第N部分 → 主題N → 題型N.M
        const cleanText = tocText.replace(/\f/g, '\n');
        const rawLines = cleanText.split('\n');

        // 先合併跨行的題型行（標題被換行截斷）
        const mergedLines: string[] = [];
        for (let i = 0; i < rawLines.length; i++) {
          const line = rawLines[i].trim();
          if (!line) continue;
          const isSubtypeStart = /^題型\d+\.\d+/.test(line);
          const hasPageNum = /\d+-\d+\s*$/.test(line);
          if (isSubtypeStart && !hasPageNum) {
            let combined = line;
            let j = i + 1;
            while (j < rawLines.length) {
              const nextLine = rawLines[j].trim();
              if (!nextLine) { j++; continue; }
              if (/^(主題|題型|第\d+部分)/.test(nextLine)) break;
              combined += ' ' + nextLine;
              i = j;
              if (/\d+-\d+\s*$/.test(combined)) break;
              j++;
            }
            mergedLines.push(combined);
          } else {
            mergedLines.push(line);
          }
        }

        const regexChapters: Array<{ title: string; pageLabel: string; partTitle: string; itemType: string }> = [];
        let currentPart = '';
        let currentTopic = '';

        for (const line of mergedLines) {
          if (!line.trim()) continue;

          // 第N部分  標題（排除含頁碼的行）
          const partMatch = line.match(/^第(\d+)部分\s+([^\d\-]+?)\s*$/);
          if (partMatch) {
            currentPart = `第${partMatch[1]}部分 ${partMatch[2].trim()}`;
            continue;
          }

          // 主題N  標題
          const topicMatch = line.match(/^主題(\d+)\s+(.+?)(?:\s+\d+-\d+)?\s*$/);
          if (topicMatch) {
            currentTopic = `主題${topicMatch[1]}`;
            const title = topicMatch[2].replace(/\s+\d+-\d+\s*$/, '').trim();
            regexChapters.push({ title: `主題${topicMatch[1]} ${title}`, pageLabel: '', partTitle: currentPart, itemType: 'topic' });
            continue;
          }

          // 題型N.M  標題  ...  頁碼
          const subtypeMatch = line.match(/^題型(\d+)\.(\d+)\s+(.+?)\s*(?:\.{2,}|\s{3,})\s*([\d]+-[\d]+)\s*$/);
          if (subtypeMatch) {
            regexChapters.push({
              title: `題型${subtypeMatch[1]}.${subtypeMatch[2]} ${subtypeMatch[3].trim()}`,
              pageLabel: subtypeMatch[4],
              partTitle: currentTopic,
              itemType: 'subtype',
            });
            continue;
          }
          // 題型N.M  標題  頁碼（空格分隔）
          const subtypeMatch2 = line.match(/^題型(\d+)\.(\d+)\s+(.+?)\s+([\d]+-[\d]+)\s*$/);
          if (subtypeMatch2) {
            regexChapters.push({
              title: `題型${subtypeMatch2[1]}.${subtypeMatch2[2]} ${subtypeMatch2[3].trim()}`,
              pageLabel: subtypeMatch2[4],
              partTitle: currentTopic,
              itemType: 'subtype',
            });
          }
        }

        console.log(`[visualDetectOutline] 正規表達式解析完成: ${regexChapters.length} 項目`);
        parsed = {
          tocFound: regexChapters.length > 0,
          tocPages: [],
          chapters: regexChapters,
        };
      } else {
        // 其他結構類型：用 AI 分析
        const MAX_TEXT_LEN = 30000;
        const truncatedText = tocText.length > MAX_TEXT_LEN ? tocText.slice(0, MAX_TEXT_LEN) + '\n...' : tocText;
        // 根據結構層級，明確告訴 AI 只提取哪一層
        const topLevelName = {
          2: '章（第X章）',
          3: '篇（第X篇）',
          4: '部（第X部）',
          5: '部分（第N部分）',
        }[input.structureLevel ?? 2];
        const structurePrompt = `請只提取目錄中最頂層的「${topLevelName}」標題和頁碼，不要提取下一層（節、章等）。書本結構：${structureHint}`;
        const aiResponse = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `你是一個專業的書本目錄分析專家。${structurePrompt}
規則：1.只提取最頂層章節標題（如「第X章」），不提取節（如「第X節」）2.跳過前言序言廣告版權頁 3.頁碼保持原樣（如「1-1」「2-3」等格式）4.只回傳JSON`,
            },
            {
              role: 'user',
              content: `PDF目錄文字（第${startPage}-${endPage}頁）：\n\n${truncatedText}`,
            },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'visual_toc', strict: true,
              schema: {
                type: 'object',
                properties: {
                  tocFound: { type: 'boolean' },
                  tocPages: { type: 'array', items: { type: 'number' } },
                  chapters: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' },
                        pageLabel: { type: 'string' },
                        partTitle: { type: 'string' },
                        itemType: { type: 'string' },
                      },
                      required: ['title', 'pageLabel', 'partTitle', 'itemType'],
                      additionalProperties: false,
                    },
                  },
                },
                required: ['tocFound', 'tocPages', 'chapters'],
                additionalProperties: false,
              },
            },
          },
        });
        const rawContent = aiResponse.choices?.[0]?.message?.content ?? '{}';
        try {
          parsed = JSON.parse(rawContent);
        } catch {
          throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'AI 辨識結果解析失敗' });
        }
        console.log(`[visualDetectOutline] AI 辨識完成: tocFound=${parsed.tocFound}, chapters=${parsed.chapters?.length ?? 0}`);
      }

      // 如果找到目錄，進一步將書本頁碼換算為 PDF 實際頁碼
      if (parsed.tocFound && parsed.chapters && parsed.chapters.length > 0) {
        // 提取 PDF 文字和 pageIndex，用於頁碼對映
        const { pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);

        // 將書本頁碼標籤（如 1-1、2-3）換算為 PDF 實際頁碼
        const resolvedChapters: Array<{
          title: string;
          startPage: number;
          endPage: number;
          partTitle?: string;
          chapterNumber: number;
          pageLabel: string;
        }> = [];

        const bodyStart = Math.max(0, (parsed.tocPages?.[parsed.tocPages.length - 1] ?? 5));

        // 先建立頁碼標籤 → PDF 頁碼的對映表（只對有頁碼的項目）
        const labelToPage = new Map<string, number>();
        for (const ch of parsed.chapters) {
          if (!ch.pageLabel) continue;
          const labelClean = ch.pageLabel.trim().replace(/^第/, '').replace(/頁$/, '').trim();
          const nmMatch = labelClean.match(/^(\d+)-(\d+)$/);
          if (nmMatch) {
            const partNum = parseInt(nmMatch[1]);
            const pageNum = parseInt(nmMatch[2]);
            const pattern = new RegExp(`(?<!\\d)${partNum}-\\s*${pageNum}(?!\\d)`);
            const bodyPages = pageIndex.filter(p => p.page > bodyStart);
            const found = bodyPages.find(p => pattern.test(p.text));
            if (found) labelToPage.set(ch.pageLabel, found.page);
          } else {
            const numPage = parseInt(labelClean);
            if (!isNaN(numPage)) {
              const foundPage = bodyStart + numPage <= totalPages ? bodyStart + numPage : numPage;
              labelToPage.set(ch.pageLabel, foundPage);
            }
          }
        }

        // 對於沒有頁碼的主題，用其第一個題型的頁碼來推算
        let lastFoundPage = bodyStart + 1;
        for (const ch of parsed.chapters) {
          if (ch.pageLabel && labelToPage.has(ch.pageLabel)) {
            lastFoundPage = labelToPage.get(ch.pageLabel)!;
          } else if (!ch.pageLabel) {
            // 主題沒有頁碼：找到下一個有頁碼的題型來推算
            const nextWithPage = parsed.chapters
              .slice(parsed.chapters.indexOf(ch) + 1)
              .find(c => c.pageLabel && labelToPage.has(c.pageLabel));
            if (nextWithPage && labelToPage.has(nextWithPage.pageLabel)) {
              lastFoundPage = labelToPage.get(nextWithPage.pageLabel)!;
            }
          }

          const foundPage = ch.pageLabel ? (labelToPage.get(ch.pageLabel) ?? null) : lastFoundPage;

          resolvedChapters.push({
            title: ch.title,
            startPage: foundPage ?? 0,
            endPage: foundPage ?? 0,
            partTitle: ch.partTitle || undefined,
            chapterNumber: resolvedChapters.length + 1,
            pageLabel: ch.pageLabel,
          });
        }

        // 計算 endPage
        for (let i = 0; i < resolvedChapters.length; i++) {
          const next = resolvedChapters[i + 1];
          resolvedChapters[i].endPage = next ? next.startPage - 1 : totalPages;
        }

        return {
          totalPages,
          tocFound: true,
          tocPages: parsed.tocPages,
          chapters: resolvedChapters,
          rawChapters: parsed.chapters, // 保留原始 AI 辨識結果，方便前端顯示
        };
      }

      // 沒有找到目錄
      return {
        totalPages,
        tocFound: false,
        tocPages: [],
        chapters: [],
        rawChapters: [],
      };
    } finally {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
  }),

  /**
   * 確認建立書本（含已確認的章節列表）
   * 跳過自動偵測，直接使用管理員確認的章節結構
   */
  uploadWithOutline: adminProcedure.input(z.object({
    title: z.string().min(1),
    author: z.string().optional(),
    description: z.string().optional(),
    pdfBase64: z.string().optional(),
    pdfUrl: z.string().optional(),
    fileName: z.string(),
    tempKey: z.string().optional(), // S3 temp key（上傳後可刪除）
    totalPages: z.number().optional(), // 前端已知的 PDF 總頁數（避免後端重新讀取）
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    structureLevel: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional().default(2),
    contentType: z.enum(["book", "handout"]).optional(), // 內容類型
    chapters: z.array(z.object({
      chapterNumber: z.number(),
      title: z.string(),
      startPage: z.number(),
      endPage: z.number(),
      sortOrder: z.number(),
      partTitle: z.string().optional(), // 所屬篇名（三層結構用）或所屬部名（structureLevel=5 用）
      chapterTitle: z.string().optional(), // AI 辨識原始標題（保留供參考）
      bookPageLabel: z.string().optional(), // 書本內部頁碼標籤（如 "1-1"）
      tocCode: z.string().optional(), // 目錄章節碼（如 "10-1"）
      sections: z.array(z.object({
        sectionNumber: z.number(),
        title: z.string(),
        startPage: z.number().optional(),
        endPage: z.number().optional(),
        sortOrder: z.number(),
        bookPageLabel: z.string().optional(), // 書本內部頁碼標籤
        tocCode: z.string().optional(), // 目錄章節碼（如 "10-2"）
      })).optional(),
    })),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得 PDF buffer（支援 pdfUrl 和 pdfBase64 兩種方式）
    let pdfBuffer: Buffer;
    let finalPdfUrl: string;
    let finalPdfKey: string;

    if (input.pdfUrl) {
      // 新流程：PDF 已在 S3，直接使用已有 URL 和 key，不需要重新下載再上傳
      finalPdfUrl = input.pdfUrl;
      finalPdfKey = input.tempKey || `smart-books/temp/${input.fileName}`;
      // 嘗試下載 PDF buffer 供後續頁數讀取（如果失敗就用預設値）
      try {
        const encodedUrl = input.pdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
        const resp = await fetch(encodedUrl);
        if (resp.ok) {
          pdfBuffer = Buffer.from(await resp.arrayBuffer());
        } else {
          console.warn(`[uploadWithOutline] 無法下載 PDF buffer (${resp.status})，將用空 buffer`);
          pdfBuffer = Buffer.alloc(0);
        }
      } catch (e) {
        console.warn('[uploadWithOutline] 下載 PDF buffer 失敗，將用空 buffer:', e);
        pdfBuffer = Buffer.alloc(0);
      }
    } else if (input.pdfBase64) {
      // 舊流程（向後相容）
      pdfBuffer = Buffer.from(input.pdfBase64, "base64");
      finalPdfKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(input.fileName)}`;
      const { url } = await storagePut(finalPdfKey, pdfBuffer, "application/pdf");
      finalPdfUrl = url;
    } else {
      throw new TRPCError({ code: 'BAD_REQUEST', message: '請提供 pdfUrl 或 pdfBase64' });
    }

    // 上傳封面（如果有）
    let coverImageUrl: string | undefined;
    if (input.coverBase64 && input.coverFileName) {
      const coverBuffer = Buffer.from(input.coverBase64, "base64");
      const coverKey = `smart-books/covers/${Date.now()}-${input.coverFileName}`;
      const { url } = await storagePut(coverKey, coverBuffer, "image/jpeg");
      coverImageUrl = url;
    }

    // 儲存暫存 PDF 供背景提取文字
    const tmpPath = path.join(os.tmpdir(), `smartbook-outline-${Date.now()}.pdf`);

    // 讀取 PDF 頁數（快速，不提取文字）
    // 如果前端已傳入 totalPages，直接使用，不需要重新讀取 PDF
    let pdfTotalPages = input.totalPages || 0;
    let pdfTocData: any[] = [];
    if (pdfBuffer.length > 0 && !input.totalPages) {
      try {
        fs.writeFileSync(tmpPath, pdfBuffer);
        pdfTotalPages = await getPdfPageCount(tmpPath);
        pdfTocData = await extractPdfToc(tmpPath);
        console.log(`[uploadWithOutline] PDF 頁數: ${pdfTotalPages}, 書簽數: ${pdfTocData.length}`);
      } catch (e) {
        console.warn('[uploadWithOutline] 無法讀取 PDF 頁數:', e);
      }
    } else if (input.totalPages) {
      console.log(`[uploadWithOutline] 使用前端傳入的 totalPages: ${input.totalPages}`);
    } else {
      console.log('[uploadWithOutline] pdfBuffer 為空且無 totalPages，跳過頁數讀取');
    }

    // 建立書本記錄（直接標記為 ready，文字提取由管理員在後台手動觸發）
    const [result] = await db2.insert(smartBooks).values({
      title: input.title,
      author: input.author,
      description: input.description,
      pdfUrl: finalPdfUrl,
      pdfKey: finalPdfKey,
      coverImageUrl,
      totalPages: pdfTotalPages || 0,
      pdfToc: pdfTocData.length > 0 ? pdfTocData as any : undefined,
      processingStatus: "ready",
      processingStep: pdfTotalPages > 0 ? `章節已建立（共 ${pdfTotalPages} 頁，文字尚未提取，可在後台重新處理）` : "章節已建立（文字尚未提取，可在後台重新處理）",
      structureLevel: input.structureLevel ?? 2,
      createdBy: ctx.user.id,
      contentType: input.contentType ?? "book",
    });
    const bookId = (result as any).insertId;

    // 插入管理員確認的章節（支援三層：篇→章→節）
    // 先收集所有篇名，建立篇章節記錄
    const partIdMap = new Map<string, number>(); // partTitle -> chapterId
    let partSortOrder = 0;

    for (let i = 0; i < input.chapters.length; i++) {
      const ch = input.chapters[i];

      // 如果有 partTitle，先確保篇章節已建立
      let partChapterId: number | undefined;
      if (ch.partTitle) {
        if (!partIdMap.has(ch.partTitle)) {
          // 建立篇章節（第一層）
          const [partResult] = await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: partIdMap.size + 1,
            title: ch.partTitle,
            startPage: ch.startPage,
            endPage: ch.endPage, // 將在後續更新
            sortOrder: partSortOrder++,
          });
          const pid = (partResult as any).insertId;
          partIdMap.set(ch.partTitle, pid);
          partChapterId = pid;
        } else {
          partChapterId = partIdMap.get(ch.partTitle)!;
        }
      }

      // 建立章章節（第二層）
      const [chResult] = await db2.insert(smartBookChapters).values({
        bookId,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        startPage: ch.startPage,
        endPage: ch.endPage,
        sortOrder: ch.sortOrder,
        parentChapterId: partChapterId ?? null, // 章的父篇 ID
        tocCode: ch.tocCode ?? null, // 目錄章節碼
      });
      const chapterId = (chResult as any).insertId;

      // 建立節（第三層）
      if (ch.sections && ch.sections.length > 0) {
        for (let j = 0; j < ch.sections.length; j++) {
          const sec = ch.sections[j];
          await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: sec.sectionNumber,
            title: sec.title,
            startPage: sec.startPage ?? ch.startPage,
            endPage: sec.endPage ?? ch.endPage,
            sortOrder: sec.sortOrder,
            parentChapterId: chapterId, // 節的父章 ID
            tocCode: sec.tocCode ?? null, // 目錄章節碼
          });
        }
      }
    }

    // 更新篇章節的 endPage（設為最後一個子章節的 endPage）
    for (const [partTitle, partId] of partIdMap.entries()) {
      const partChapters = input.chapters.filter(ch => ch.partTitle === partTitle);
      if (partChapters.length > 0) {
        const lastChapter = partChapters[partChapters.length - 1];
        await db2.update(smartBookChapters).set({ endPage: lastChapter.endPage })
          .where(eq(smartBookChapters.id, partId));
      }
    }

    // 文字提取由管理員在後台手動觸發（避免大 PDF 卡住）
    try { fs.unlinkSync(tmpPath); } catch {}

    // 自動觸發換算節頁碼（背景執行，不阻塞回應）
    // 收集有 tocCode 的節資料（供背景換算用）
    const sectionsWithTocCode: Array<{ bookId: number; chapterTitle: string; sectionTitle: string; tocCode: string }> = [];
    for (const ch of input.chapters) {
      for (const sec of (ch.sections || [])) {
        if (sec.tocCode) {
          sectionsWithTocCode.push({ bookId, chapterTitle: ch.title, sectionTitle: sec.title, tocCode: sec.tocCode });
        }
      }
    }
    if (sectionsWithTocCode.length > 0 && finalPdfUrl) {
      setImmediate(async () => {
        try {
          console.log(`[uploadWithOutline] 開始背景換算節頁碼，bookId=${bookId}，有 tocCode 的節=${sectionsWithTocCode.length} 個`);
          // 下載 PDF
          const encodedUrl = finalPdfUrl.replace(/[^\x20-\x7E]/g, (c: string) => encodeURIComponent(c)).replace(/ /g, '%20');
          const resp = await fetch(encodedUrl);
          if (!resp.ok) { console.warn(`[uploadWithOutline] 下載 PDF 失敗 ${resp.status}`); return; }
          const buf = Buffer.from(await resp.arrayBuffer());
          const bgTmpPath = path.join(os.tmpdir(), `smartbook-bg-recalc-${bookId}-${Date.now()}.pdf`);
          fs.writeFileSync(bgTmpPath, buf);
          try {
            const totalPg = await getPdfPageCount(bgTmpPath);
            const { fullText, pageIndex } = await extractPdfTextWithPages(bgTmpPath, totalPg);
            const db3 = await getDb();
            if (!db3) return;
            // 查出所有有 tocCode 的章和節
            const allEntries = await db3.select().from(smartBookChapters)
              .where(and(eq(smartBookChapters.bookId, bookId), isNotNull(smartBookChapters.tocCode)));
            let fixedCount = 0;
            for (const entry of allEntries) {
              const code = entry.tocCode as string;
              // 搜尋範圍：至少從第 5 頁開始（跳過目錄頁）
              const found = findPageByTocCode(code, pageIndex, fullText, 5);
              if (found != null) {
                await db3.update(smartBookChapters).set({ startPage: found, endPage: found })
                  .where(eq(smartBookChapters.id, entry.id));
                fixedCount++;
                const label = entry.parentChapterId ? '節' : '章';
                console.log(`[uploadWithOutline] ${label}「${entry.title}」tocCode=${code} → 第 ${found} 頁`);
              } else {
                const label = entry.parentChapterId ? '節' : '章';
                console.log(`[uploadWithOutline] ${label}「${entry.title}」tocCode=${code} 未找到頁碼`);
              }
            }
            // 對於章的 tocCode 未找到頁碼的，用第一個節的 startPage 作為 fallback
            const allChapters = await db3.select().from(smartBookChapters)
              .where(and(eq(smartBookChapters.bookId, bookId), isNull(smartBookChapters.parentChapterId)));
            for (const ch of allChapters) {
              if (ch.startPage && ch.startPage > 0) continue; // 已有頁碼，跳過
              const childSecs = await db3.select().from(smartBookChapters)
                .where(and(eq(smartBookChapters.bookId, bookId), eq(smartBookChapters.parentChapterId, ch.id)))
                .orderBy(smartBookChapters.sortOrder);
              const validSecs = childSecs.filter(s => s.startPage && s.startPage > 0);
              if (validSecs.length > 0) {
                // 章的起始頁 = 第一個節的 startPage - 1（章標題頁在節內容頁的前一頁）
                const chStartPage = Math.max(1, (validSecs[0].startPage ?? 1) - 1);
                const chEndPage = validSecs[validSecs.length - 1].startPage!;
                await db3.update(smartBookChapters).set({ startPage: chStartPage, endPage: chEndPage })
                  .where(eq(smartBookChapters.id, ch.id));
                console.log(`[uploadWithOutline] 章「${ch.title}」（fallback）startPage=${chStartPage} endPage=${chEndPage}`);
              }
            }
            // 更新書本狀態
            await db3.update(smartBooks).set({
              processingStep: `章節已建立，頁碼換算完成（${fixedCount}/${allEntries.length} 個）`
            }).where(eq(smartBooks.id, bookId));
            console.log(`[uploadWithOutline] 背景換算完成，bookId=${bookId}，換算 ${fixedCount}/${allEntries.length} 個`);
          } finally {
            try { fs.unlinkSync(bgTmpPath); } catch {}
          }
        } catch (e) {
          console.warn('[uploadWithOutline] 背景換算節頁碼失敗:', e);
        }
      });
    }

    return { success: true, bookId };
  }),

  /**
   * 批次上傳多個 PDF/Word 檔案，每個檔案自動從檔名取得書名，統一設定分類
   * 每個檔案獨立建立一本書，背景處理文字提取
   */
  batchUpload: adminProcedure.input(z.object({
    files: z.array(z.object({
      pdfBase64: z.string(),
      fileName: z.string(),
      title: z.string(),   // 從檔名自動抓取，可由前端修改
      author: z.string().optional(),
    })),
    categoryId: z.number().nullable().optional(), // 統一設定分類
    autoProcess: z.boolean().optional().default(false), // 是否全自動一條龍處理
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).optional().default('mixed'),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const results: Array<{ fileName: string; bookId?: number; success: boolean; error?: string }> = [];

    for (const file of input.files) {
      try {
        const fileBuffer = Buffer.from(file.pdfBase64, "base64");
        const isWord = file.fileName.toLowerCase().endsWith('.docx') || file.fileName.toLowerCase().endsWith('.doc');

        if (isWord) {
          // Word 檔案：用 mammoth 提取文字
          let extractedText = '';
          try {
            const mammoth = await import('mammoth');
            const result = await mammoth.extractRawText({ buffer: fileBuffer });
            extractedText = result.value || '';
          } catch (wordErr: any) {
            results.push({ fileName: file.fileName, success: false, error: `Word 文字提取失敗: ${wordErr.message}` });
            continue;
          }

          const wordKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(file.fileName)}`;
          const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          const { url: wordUrl } = await storagePut(wordKey, fileBuffer, wordMime);
          const estimatedPages = Math.max(1, Math.ceil(extractedText.length / 2000));

          const [result] = await db2.insert(smartBooks).values({
            title: file.title,
            author: file.author,
            pdfUrl: wordUrl,
            pdfKey: wordKey,
            extractedText,
            totalPages: estimatedPages,
            processingStatus: "ready",
            processingStep: `Word 檔處理完成：${estimatedPages} 頁（估算）`,
            categoryId: input.categoryId ?? null,
            createdBy: ctx.user.id,
          });
          const bookId = (result as any).insertId;

          // 背景建立預設章節
          setImmediate(async () => {
            try {
              await db2.insert(smartBookChapters).values({
                bookId, chapterNumber: 1, title: file.title,
                startPage: 1, endPage: estimatedPages, sortOrder: 0,
              });
            } catch (e) { console.error('[batchUpload] Word 章節建立失敗:', e); }
          });

          results.push({ fileName: file.fileName, bookId, success: true });
        } else {
          // PDF 檔案：上傳到 S3，背景處理
          const pdfKey = `smart-books/${Date.now()}-${sanitizeFilenameForS3(file.fileName)}`;
          const { url: pdfUrl } = await storagePut(pdfKey, fileBuffer, "application/pdf");

          const tmpPath = path.join(os.tmpdir(), `smartbook-batch-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
          fs.writeFileSync(tmpPath, fileBuffer);

          const [result] = await db2.insert(smartBooks).values({
            title: file.title,
            author: file.author,
            pdfUrl,
            pdfKey,
            processingStatus: "pending",
            processingStep: "等待處理...",
            categoryId: input.categoryId ?? null,
            createdBy: ctx.user.id,
          });
          const bookId = (result as any).insertId;

          // 背景處理（不等待）
          if (input.autoProcess) {
            // 全自動一條龍：提取文字 → 偵測章節 → 拆節 → 知識點 → 選擇題
            const jobId = `auto-full-${bookId}-${Date.now()}`;
            const startedAt = Date.now();
            const difficulty = input.difficulty ?? 'mixed';
            const bookTitle = file.title;
            await db2.update(smartBooks).set({
              batchQaProgress: JSON.stringify({
                jobId, type: 'auto_full', bookId,
                phase: 'extracting', current: 0, total: 0,
                currentStep: '正在提取 PDF 文字...', currentChapter: '',
                status: 'running',
                successQA: 0, successQuiz: 0, successLesson: 0, successSplit: 0,
                failed: 0, skipped: 0, startedAt, chaptersDetected: 0,
              })
            }).where(eq(smartBooks.id, bookId));
            const autoTmpPath = path.join(os.tmpdir(), `auto-full-${bookId}-${Date.now()}.pdf`);
            fs.writeFileSync(autoTmpPath, fileBuffer);
            setImmediate(async () => {
              const db3 = await getDb();
              if (!db3) return;
              const saveProgress = async (phase: string, step: string, chapterTitle: string,
                current: number, total: number, extra: Record<string, any> = {}, status: 'running' | 'done' | 'failed' = 'running') => {
                try {
                  await db3.update(smartBooks).set({
                    batchQaProgress: JSON.stringify({
                      jobId, type: 'auto_full', bookId, phase, current, total,
                      currentStep: step, currentChapter: chapterTitle, status, startedAt, ...extra,
                    })
                  }).where(eq(smartBooks.id, bookId));
                } catch { /* ignore */ }
              };
              try {
                await saveProgress('extracting', '正在提取 PDF 文字與書籤...', '', 0, 0);
                const totalPages = await getPdfPageCount(autoTmpPath);
                const { fullText, pageIndex } = await extractPdfTextWithPages(autoTmpPath, totalPages);
                const pdfToc = await extractPdfToc(autoTmpPath);
                await db3.update(smartBooks).set({
                  totalPages, extractedText: fullText,
                  pageIndex: pageIndex as any, pdfToc: pdfToc as any,
                  processingStep: `已提取 ${totalPages} 頁文字`,
                }).where(eq(smartBooks.id, bookId));
                await saveProgress('detecting', '正在偵測章節大綱...', '', 0, 0);
                const chapters = await detectChapters(fullText, totalPages, pageIndex, autoTmpPath, 0,
                  pdfToc.length > 0 ? pdfToc : undefined);
                if (chapters.length === 0) throw new Error('無法偵測到章節');
                const chapterDbIds: number[] = [];
                for (let i = 0; i < chapters.length; i++) {
                  const ch = chapters[i];
                  const [chResult] = await db3.insert(smartBookChapters).values({
                    bookId, chapterNumber: ch.chapterNumber, title: ch.title,
                    startPage: ch.startPage, endPage: ch.endPage, sortOrder: i,
                  });
                  chapterDbIds.push((chResult as any).insertId);
                }
                for (let i = 0; i < chapters.length; i++) {
                  const ch = chapters[i];
                  if (ch.sections && ch.sections.length > 0) {
                    for (const sec of ch.sections) {
                      await db3.insert(smartBookChapters).values({
                        bookId, chapterNumber: ch.chapterNumber, title: sec.title,
                        startPage: sec.startPage, endPage: sec.endPage, sortOrder: sec.sortOrder,
                        parentChapterId: chapterDbIds[i],
                      });
                    }
                  }
                }
                await db3.update(smartBooks).set({
                  processingStatus: 'ready',
                  processingStep: `處理完成：${totalPages} 頁，${chapters.length} 個章節`,
                }).where(eq(smartBooks.id, bookId));
                await saveProgress('processing', `已偵測 ${chapters.length} 個章節，開始一鍵處理...`, '', 0, chapters.length, { chaptersDetected: chapters.length });
                const allChapters2 = await db3.select().from(smartBookChapters)
                  .where(eq(smartBookChapters.bookId, bookId))
                  .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
                const total2 = allChapters2.length;
                let successQA = 0, successQuiz = 0, successLesson = 0, successSplit = 0, failed = 0, skipped = 0;
                const updateProgress = async (current: number, step: string, chapterTitle: string) => {
                  await saveProgress('processing', step, chapterTitle, current, total2, {
                    chaptersDetected: chapters.length, successQA, successQuiz, successLesson, successSplit, failed, skipped,
                  });
                };
                const hasExistingSections = allChapters2.some(ch => ch.parentChapterId !== null);
                const mainChapters2 = await db3.select().from(smartBookChapters)
                  .where(and(eq(smartBookChapters.bookId, bookId), isNull(smartBookChapters.parentChapterId)))
                  .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
                const toSplit = hasExistingSections ? [] : mainChapters2.filter(ch => {
                  const pages = (ch.endPage || ch.startPage) - ch.startPage + 1;
                  return pages >= 8 && ch.splitStatus !== 'done';
                });
                for (const chapter of toSplit) {
                  await updateProgress(0, `拆分長章節: ${chapter.title}`, chapter.title);
                  try {
                    await db3.update(smartBookChapters).set({ splitStatus: 'splitting' }).where(eq(smartBookChapters.id, chapter.id));
                    let chapterText = '';
                    if (fullText && pageIndex) {
                      const startEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.startPage);
                      const endEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.endPage);
                      if (startEntry && endEntry) chapterText = fullText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
                    }
                    const totalPgs = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
                    const suggestedCount = Math.max(2, Math.min(8, Math.ceil(totalPgs / 6)));
                    const splitResp = await invokeLLM({
                      messages: [
                        { role: 'system', content: '你是一位專業的教材編輯，負責將書本章節拆分為適合學習的子主題。請以JSON陣列格式回傳，不要有任何其他文字。' },
                        { role: 'user', content: `書名：《${bookTitle}》\n章節：${chapter.title}（第${chapter.startPage}-${chapter.endPage}頁，共${totalPgs}頁）\n建議拆分為${suggestedCount}個子主題。\n章節內容：\n${chapterText || '（無文字內容，請根據章節標題合理拆分）'}\n請回傳JSON陣列：[{"title":"子主題標題","startPage":起始頁,"endPage":結束頁,"summary":"一句話說明"},...]` },
                      ],
                    });
                    const splitContent = splitResp?.choices?.[0]?.message?.content || '';
                    let subTopics: Array<{ title: string; startPage: number; endPage: number; summary?: string }> = [];
                    try {
                      const jsonMatch = splitContent.match(/\[.*\]/s);
                      if (jsonMatch) subTopics = JSON.parse(jsonMatch[0]);
                    } catch { /* ignore */ }
                    if (subTopics.length >= 2) {
                      for (let si = 0; si < subTopics.length; si++) {
                        const st = subTopics[si];
                        await db3.insert(smartBookChapters).values({
                          bookId, chapterNumber: chapter.chapterNumber, title: st.title,
                          startPage: Math.max(chapter.startPage, st.startPage || chapter.startPage),
                          endPage: Math.min(chapter.endPage || chapter.startPage, st.endPage || chapter.endPage || chapter.startPage),
                          sortOrder: chapter.sortOrder * 100 + si, parentChapterId: chapter.id,
                        });
                      }
                      await db3.update(smartBookChapters).set({ splitStatus: 'done' }).where(eq(smartBookChapters.id, chapter.id));
                      successSplit++;
                    }
                  } catch { failed++; }
                }
                const processChapters = await db3.select().from(smartBookChapters)
                  .where(eq(smartBookChapters.bookId, bookId))
                  .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
                const processTotal = processChapters.length;
                for (let ci = 0; ci < processChapters.length; ci++) {
                  const chapter = processChapters[ci];
                  let chapterText = '';
                  if (fullText && pageIndex) {
                    const startEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.startPage);
                    const endEntry = (pageIndex as any[]).find((p: any) => p.page === (chapter.endPage || chapter.startPage));
                    if (startEntry && endEntry) chapterText = fullText.slice(startEntry.startChar, endEntry.endChar).slice(0, 6000);
                    else if (startEntry) chapterText = fullText.slice(startEntry.startChar, startEntry.startChar + 3000);
                  }
                  await updateProgress(ci + 1, `生成知識點: ${chapter.title}`, chapter.title);
                  try {
                    if (chapterText.length > 0) {
                      const lessonResp = await invokeLLM({
                        messages: [
                          { role: 'system', content: '你是一位專業的教材編輯，請根據章節內容整理出3-5個核心知識點，每個知識點包含：title（標題）、summary（重點摘要）、example（用例子解釋）、examFocus（考試重點）。以JSON格式回覆：{"points":[...]}' },
                          { role: 'user', content: `章節標題：${chapter.title}\n章節內容：\n${chapterText.slice(0, 4000)}` },
                        ],
                        response_format: {
                          type: 'json_schema',
                          json_schema: {
                            name: 'lesson_points', strict: true,
                            schema: {
                              type: 'object',
                              properties: {
                                points: {
                                  type: 'array',
                                  items: {
                                    type: 'object',
                                    properties: {
                                      title: { type: 'string' }, summary: { type: 'string' },
                                      example: { type: 'string' }, examFocus: { type: 'string' },
                                    },
                                    required: ['title', 'summary', 'example', 'examFocus'],
                                    additionalProperties: false,
                                  },
                                },
                              },
                              required: ['points'], additionalProperties: false,
                            },
                          },
                        },
                      });
                      const lessonContent = lessonResp?.choices?.[0]?.message?.content || '';
                      let points: any[] = [];
                      try { points = JSON.parse(lessonContent)?.points || []; } catch { /* ignore */ }
                      if (points.length > 0) {
                        await db3.update(smartBookChapters).set({
                          lessonPoints: JSON.stringify(points), lessonPointsStatus: 'done',
                        }).where(eq(smartBookChapters.id, chapter.id));
                        successLesson++;
                      }
                    }
                  } catch { failed++; }
                  await updateProgress(ci + 1, `生成選擇題: ${chapter.title}`, chapter.title);
                  try {
                    if (chapterText.length > 0) {
                      const quizResp = await invokeLLM({
                        messages: [
                          { role: 'system', content: `你是一位專業的出題老師。請根據章節內容生成 5 道選擇題，每題包含：question（題目）、options（4個選項）、correctIndex（0-based正確答案索引）、hint（解析）、difficulty（easy/medium/hard）。以JSON格式回覆：{"questions":[...]}` },
                          { role: 'user', content: `章節標題：${chapter.title}\n難度：${difficulty}\n章節內容：\n${chapterText.slice(0, 4000)}` },
                        ],
                        response_format: {
                          type: 'json_schema',
                          json_schema: {
                            name: 'quiz_questions', strict: true,
                            schema: {
                              type: 'object',
                              properties: {
                                questions: {
                                  type: 'array',
                                  items: {
                                    type: 'object',
                                    properties: {
                                      question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } },
                                      correctIndex: { type: 'number' }, hint: { type: 'string' }, difficulty: { type: 'string' },
                                    },
                                    required: ['question', 'options', 'correctIndex', 'hint', 'difficulty'],
                                    additionalProperties: false,
                                  },
                                },
                              },
                              required: ['questions'], additionalProperties: false,
                            },
                          },
                        },
                      });
                      const quizContent = quizResp?.choices?.[0]?.message?.content || '';
                      let questions: any[] = [];
                      try { questions = JSON.parse(quizContent)?.questions || []; } catch { /* ignore */ }
                      for (const q of questions) {
                        const hash = createHash('sha256').update((q.question || '') + JSON.stringify(q.options || [])).digest('hex');
                        const existingH = await db3.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
                          .where(eq(smartBookReviewQuestions.contentHash, hash)).limit(1);
                        if (existingH.length === 0) {
                          const diffVal = (['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : (difficulty === 'mixed' ? 'medium' : difficulty)) as 'easy' | 'medium' | 'hard';
                          await db3.insert(smartBookReviewQuestions).values({
                            bookId, chapterId: chapter.id,
                            question: q.question || '', options: q.options || [],
                            correctIndex: q.correctIndex ?? 0, hint: q.hint || '',
                            difficulty: diffVal, contentHash: hash,
                          });
                        }
                      }
                      if (questions.length > 0) successQuiz++;
                    }
                  } catch { failed++; }
                }
                await saveProgress('done', '全部完成！', '', processTotal, processTotal, {
                  chaptersDetected: chapters.length, successQA, successQuiz, successLesson, successSplit, failed, skipped, finishedAt: Date.now(),
                }, 'done');
              } catch (e: any) {
                await saveProgress('failed', `處理失敗：${e?.message || '未知錯誤'}`, '', 0, 0, {}, 'failed');
                await db3.update(smartBooks).set({
                  processingStatus: 'failed',
                  processingStep: `自動處理失敗：${e?.message}`,
                }).where(eq(smartBooks.id, bookId));
              } finally {
                try { fs.unlinkSync(autoTmpPath); } catch {}
              }
            });
          } else {
            processBookAsync(bookId, tmpPath).catch(console.error);
          }

          results.push({ fileName: file.fileName, bookId, success: true });
        }
      } catch (err: any) {
        results.push({ fileName: file.fileName, success: false, error: err.message });
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;
    return { results, successCount, failCount };
  }),

  /**
   * 批次上傳多個 PDF，每個 PDF 自動偵測章節標題（用於預覽）
   * 回傳每個 PDF 偵測到的章節資訊，讓管理員確認順序和名稱
   */
  previewMergeOutline: adminProcedure.input(z.object({
    pdfs: z.array(z.object({
      pdfBase64: z.string(),
      fileName: z.string(),
    })),
  })).mutation(async ({ input }) => {
    const results: Array<{
      fileName: string;
      totalPages: number;
      detectedTitle: string;
      chapters: Array<{ chapterNumber: number; title: string; startPage: number; endPage: number }>;
      error?: string;
    }> = [];

    for (const pdf of input.pdfs) {
      const pdfBuffer = Buffer.from(pdf.pdfBase64, "base64");
      const tmpPath = path.join(os.tmpdir(), `merge-preview-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
      fs.writeFileSync(tmpPath, pdfBuffer);
      try {
        const totalPages = await getPdfPageCount(tmpPath);
        if (totalPages === 0) {
          results.push({ fileName: pdf.fileName, totalPages: 0, detectedTitle: pdf.fileName.replace(/\.pdf$/i, ''), chapters: [], error: "無法取得頁數" });
          continue;
        }
        const { fullText, pageIndex } = await extractPdfTextWithPages(tmpPath, totalPages);
        const chapters = await detectChapters(fullText, totalPages, pageIndex, tmpPath, 0);

        // 嘗試從 PDF 書籤或文字開頭偵測書名/章節名稱
        let detectedTitle = pdf.fileName.replace(/\.pdf$/i, '');
        if (chapters.length === 1) {
          detectedTitle = chapters[0].title;
        } else if (chapters.length > 1) {
          // 多章節時用第一章標題推斷
          detectedTitle = chapters[0].title;
        } else {
          // 沒有偵測到章節，嘗試從文字開頭取標題
          const firstLine = fullText.trim().split('\n').find(l => l.trim().length > 2);
          if (firstLine) detectedTitle = firstLine.trim().slice(0, 50);
        }

        results.push({ fileName: pdf.fileName, totalPages, detectedTitle, chapters });
      } catch (err: any) {
        results.push({ fileName: pdf.fileName, totalPages: 0, detectedTitle: pdf.fileName.replace(/\.pdf$/i, ''), chapters: [], error: err.message });
      } finally {
        try { fs.unlinkSync(tmpPath); } catch {}
      }
    }
    return { pdfs: results };
  }),

  /**
   * 合併多個 PDF 並建立書本
   * 每個 PDF 對應一個或多個章節（由管理員在預覽後確認）
   * 系統使用 pdfunite 或 PyMuPDF 合併 PDF，並記錄每個 PDF 的頁碼偏移
   */
  mergePdfsUpload: adminProcedure.input(z.object({
    title: z.string().min(1),
    author: z.string().optional(),
    description: z.string().optional(),
    coverBase64: z.string().optional(),
    coverFileName: z.string().optional(),
    // 每個 PDF 的資訊（已排序）
    pdfs: z.array(z.object({
      pdfBase64: z.string(),
      fileName: z.string(),
      // 該 PDF 對應的章節列表（管理員確認後的）
      chapters: z.array(z.object({
        title: z.string(),
        // startPage/endPage 是相對於該 PDF 的頁碼（1-based）
        startPage: z.number(),
        endPage: z.number(),
      })),
    })),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 1. 寫入各個 PDF 暫存檔
    const tmpFiles: string[] = [];
    for (let i = 0; i < input.pdfs.length; i++) {
      const buf = Buffer.from(input.pdfs[i].pdfBase64, "base64");
      const tmpPath = path.join(os.tmpdir(), `merge-part-${Date.now()}-${i}.pdf`);
      fs.writeFileSync(tmpPath, buf);
      tmpFiles.push(tmpPath);
    }

    const mergedTmpPath = path.join(os.tmpdir(), `merged-${Date.now()}.pdf`);
    try {
      // 2. 合併 PDF（使用 pdfunite 或 PyMuPDF）
      try {
        const fileList = tmpFiles.map(f => `"${f}"`).join(' ');
        await execAsync(`pdfunite ${fileList} "${mergedTmpPath}"`, { timeout: 120000 });
      } catch {
        // fallback：使用 PyMuPDF 合併
        const script = `
import fitz, sys, json
output = fitz.open()
for f in sys.argv[1:-1]:
    doc = fitz.open(f)
    output.insert_pdf(doc)
output.save(sys.argv[-1])
print(json.dumps({"pages": len(output)}))
`;
        const tmpScript = path.join(os.tmpdir(), `merge_pdf_${Date.now()}.py`);
        fs.writeFileSync(tmpScript, script);
        await execAsync(`python3 "${tmpScript}" ${tmpFiles.map(f => `"${f}"`).join(' ')} "${mergedTmpPath}"`, { timeout: 120000 });
        fs.unlinkSync(tmpScript);
      }

      // 3. 計算每個 PDF 的頁數，以便計算全局頁碼偏移
      const pdfPageCounts: number[] = [];
      for (const tmpFile of tmpFiles) {
        const cnt = await getPdfPageCount(tmpFile);
        pdfPageCounts.push(cnt);
      }

      // 4. 上傳合併後的 PDF 到 S3
      const mergedBuffer = fs.readFileSync(mergedTmpPath);
      // 移除標題中的中文字符，避免 CloudFront URL 包含中文回傳 403
      const pdfKey = `smart-books/${Date.now()}-merged-${sanitizeFilenameForS3(input.title + '.pdf')}`;
      const { url: pdfUrl } = await storagePut(pdfKey, mergedBuffer, "application/pdf");

      // 5. 上傳封面（如果有）
      let coverImageUrl: string | undefined;
      if (input.coverBase64 && input.coverFileName) {
        const coverBuffer = Buffer.from(input.coverBase64, "base64");
        const coverKey = `smart-books/covers/${Date.now()}-${input.coverFileName}`;
        const { url } = await storagePut(coverKey, coverBuffer, "image/jpeg");
        coverImageUrl = url;
      }

      // 6. 建立書本記錄
      const totalMergedPages = pdfPageCounts.reduce((a, b) => a + b, 0);
      const [result] = await db2.insert(smartBooks).values({
        title: input.title,
        author: input.author,
        description: input.description,
        pdfUrl,
        pdfKey,
        coverImageUrl,
        processingStatus: "processing",
        processingStep: "正在提取合併文字...",
        createdBy: ctx.user.id,
      });
      const bookId = (result as any).insertId;

      // 7. 插入章節（計算全局頁碼偏移）
      let globalPageOffset = 0;
      let chapterNum = 1;
      let sortOrder = 0;
      for (let i = 0; i < input.pdfs.length; i++) {
        const pdfInfo = input.pdfs[i];
        const pdfPages = pdfPageCounts[i] || 1;
        for (const ch of pdfInfo.chapters) {
          const globalStart = globalPageOffset + ch.startPage;
          const globalEnd = globalPageOffset + Math.min(ch.endPage, pdfPages);
          await db2.insert(smartBookChapters).values({
            bookId,
            chapterNumber: chapterNum,
            title: ch.title,
            startPage: globalStart,
            endPage: globalEnd,
            sortOrder: sortOrder++,
          });
          chapterNum++;
        }
        globalPageOffset += pdfPages;
      }

      // 8. 背景提取合併後 PDF 的文字
      const mergedTmpPathForBg = path.join(os.tmpdir(), `smartbook-merged-bg-${Date.now()}.pdf`);
      fs.writeFileSync(mergedTmpPathForBg, mergedBuffer);
      (async () => {
        try {
          const { fullText, pageIndex } = await extractPdfTextWithPages(mergedTmpPathForBg, totalMergedPages);
          const pdfToc = await extractPdfToc(mergedTmpPathForBg);
          await db2.update(smartBooks).set({
            totalPages: totalMergedPages,
            extractedText: fullText,
            pageIndex: pageIndex as any,
            pdfToc: pdfToc as any,
            processingStatus: "ready",
            processingStep: `處理完成：${totalMergedPages} 頁，${chapterNum - 1} 個章節（${input.pdfs.length} 個 PDF 合併）`,
          }).where(eq(smartBooks.id, bookId));
        } catch (err: any) {
          await db2.update(smartBooks).set({
            processingStatus: "failed",
            processingStep: `文字提取失敗：${err.message}`,
          }).where(eq(smartBooks.id, bookId));
        } finally {
          try { fs.unlinkSync(mergedTmpPathForBg); } catch {}
        }
      })().catch(console.error);

      return { success: true, bookId, totalPages: totalMergedPages, chapterCount: chapterNum - 1 };
    } finally {
      // 清理暫存檔
      for (const f of tmpFiles) { try { fs.unlinkSync(f); } catch {} }
      try { fs.unlinkSync(mergedTmpPath); } catch {}
    }
  }),

  // ===== 預生成引導學習腳本（管理員）=====
  generateLessonScripts: adminProcedure.input(z.object({
    bookId: z.number(),
    force: z.boolean().optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    const allChapters = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId)).orderBy(asc(smartBookChapters.sortOrder));
    const allLPs = await db2.select().from(lessonPoints).where(
      input.force
        ? eq(lessonPoints.bookId, input.bookId)
        : and(eq(lessonPoints.bookId, input.bookId), or(isNull(lessonPoints.scriptStatus), eq(lessonPoints.scriptStatus, 'none')))
    ).orderBy(asc(lessonPoints.chapterId), asc(lessonPoints.sortOrder));
    if (allLPs.length === 0) return { total: 0, success: 0, skipped: 0, failed: 0 };
    const progressKey = `lessonScript_${input.bookId}`;
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({ key: progressKey, current: 0, total: allLPs.length, status: 'running_script', success: 0, skipped: 0, failed: 0 })
    }).where(eq(smartBooks.id, input.bookId));
    let success = 0, skipped = 0, failed = 0;
    const total = allLPs.length;
    for (let i = 0; i < allLPs.length; i++) {
      const lp = allLPs[i];
      try {
        const chapter = allChapters.find(c => c.id === lp.chapterId);
        const chapterTitle = chapter?.title || '本章節';
        let opts: string[] = [];
        const correctIdx = lp.correctIndex ?? 0;
        try {
          let parsed = JSON.parse(lp.options as string);
          if (typeof parsed === 'string') parsed = JSON.parse(parsed);
          if (Array.isArray(parsed)) opts = parsed;
        } catch {}
        const optsSummary = opts.length > 0
          ? `選項：${opts.map((o, idx) => `${['A','B','C','D'][idx]}. ${o}`).join('  ')}\n正確答案：${['A','B','C','D'][correctIdx]}. ${opts[correctIdx]}`
          : '';
        const scriptPrompt = `你是一位親切有溫度的 AI 家教，正在引導學生學習「${chapterTitle}」這個章節。\n\n以下是一個知識點的資料：\n- 知識點說明：「${lp.explanation}」\n- 指定問題：「${lp.question}」\n- ${optsSummary}\n\n請生成以下四段對話腳本（JSON 格式）：\n1. scriptIntro：純粹引導翻書開場白。直接帶入這個知識點，引導學生翻到「${chapterTitle}」這一節找到相關段落，提出指定問題。【重要】不要提上一題，不要說「答對了」，就像第一次見面一樣直接進入主題。語氣像家教面對面聊天，自然有溫度。約 2-4 句話。\n2. scriptIntroAfterCorrect：答對後進入下一知識點的過渡語。包含：(a) 用一句話鼓勵學生上一題答對了（例：「太棒了！答對了！」），(b) 自然帶入這個知識點，引導學生翻到「${chapterTitle}」這一節找到相關段落，(c) 提出指定問題。語氣要像家教在跟學生面對面聊天，自然有溫度。不要說頁碼，不要說「第 X 個重點」。長度約 3-5 句話。\n3. scriptCorrect：學生答對時的即時鼓勵語。用 1-2 句話給予鼓勵，可以稍微解析一下為什麼這個答案是對的。語氣輕鬆愉快。\n4. scriptWrong：學生答錯時的提示引導。不要直接說出答案！引導學生再翻書看一次「${chapterTitle}」這一節的相關段落，給出方向性提示。語氣要溫和鼓勵，不要讓學生感到挫折。長度約 2-3 句話。\n\n請以 JSON 格式回覆：\n{\n  "scriptIntro": "...",\n  "scriptIntroAfterCorrect": "...",\n  "scriptCorrect": "...",\n  "scriptWrong": "..."\n}`;
        const response = await invokeLLM({
          messages: [
            { role: 'system', content: '你是一位親切的 AI 家教，請嚴格按照指定 JSON 格式回覆，不要加任何額外說明。' },
            { role: 'user', content: scriptPrompt }
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'lesson_script',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  scriptIntro: { type: 'string' },
                  scriptIntroAfterCorrect: { type: 'string' },
                  scriptCorrect: { type: 'string' },
                  scriptWrong: { type: 'string' },
                },
                required: ['scriptIntro', 'scriptIntroAfterCorrect', 'scriptCorrect', 'scriptWrong'],
                additionalProperties: false,
              }
            }
          }
        });
        const content = response.choices?.[0]?.message?.content;
        if (!content) throw new Error('AI 未回覆');
        const scripts = JSON.parse(content) as { scriptIntro: string; scriptIntroAfterCorrect: string; scriptCorrect: string; scriptWrong: string };
        await db2.update(lessonPoints).set({
          scriptIntro: scripts.scriptIntro,
          scriptIntroAfterCorrect: scripts.scriptIntroAfterCorrect,
          scriptCorrect: scripts.scriptCorrect,
          scriptWrong: scripts.scriptWrong,
          scriptStatus: 'done',
          scriptGeneratedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
        }).where(eq(lessonPoints.id, lp.id));
        success++;
      } catch (e) {
        console.error(`[generateLessonScripts] LP ${lp.id} failed:`, e);
        await db2.update(lessonPoints).set({ scriptStatus: 'none' }).where(eq(lessonPoints.id, lp.id));
        failed++;
      }
      await db2.update(smartBooks).set({
        batchQaProgress: JSON.stringify({ key: progressKey, current: i + 1, total, status: 'running_script', success, skipped, failed })
      }).where(eq(smartBooks.id, input.bookId));
    }
    await db2.update(smartBooks).set({
      batchQaProgress: JSON.stringify({ key: progressKey, current: total, total, status: 'done_script', success, skipped, failed })
    }).where(eq(smartBooks.id, input.bookId));
    return { total, success, skipped, failed };
  }),

  getLessonScriptProgress: adminProcedure.input(z.object({ bookId: z.number() })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return null;
    const [book] = await db2.select({ batchQaProgress: smartBooks.batchQaProgress }).from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book?.batchQaProgress) return null;
    try {
      const progress = JSON.parse(book.batchQaProgress as string);
      if (!progress.key?.startsWith('lessonScript_')) return null;
      return progress as { key: string; current: number; total: number; status: string; success: number; skipped: number; failed: number };
    } catch { return null; }
  }),

  getLessonPointsWithScripts: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const conditions = [eq(lessonPoints.bookId, input.bookId)] as ReturnType<typeof eq>[];
    if (input.chapterId) conditions.push(eq(lessonPoints.chapterId, input.chapterId));
    return await db2.select({
      id: lessonPoints.id,
      chapterId: lessonPoints.chapterId,
      sortOrder: lessonPoints.sortOrder,
      explanation: lessonPoints.explanation,
      question: lessonPoints.question,
      scriptStatus: lessonPoints.scriptStatus,
      scriptIntro: lessonPoints.scriptIntro,
      scriptIntroAfterCorrect: lessonPoints.scriptIntroAfterCorrect,
      scriptCorrect: lessonPoints.scriptCorrect,
      scriptWrong: lessonPoints.scriptWrong,
      scriptGeneratedAt: lessonPoints.scriptGeneratedAt,
      isPublished: lessonPoints.isPublished,
    }).from(lessonPoints).where(and(...conditions)).orderBy(asc(lessonPoints.chapterId), asc(lessonPoints.sortOrder));
  }),

  updateLessonScript: adminProcedure.input(z.object({
    id: z.number(),
    scriptIntro: z.string(),
    scriptIntroAfterCorrect: z.string().optional(),
    scriptCorrect: z.string(),
    scriptWrong: z.string(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(lessonPoints).set({
      scriptIntro: input.scriptIntro,
      scriptIntroAfterCorrect: input.scriptIntroAfterCorrect ?? null,
      scriptCorrect: input.scriptCorrect,
      scriptWrong: input.scriptWrong,
      scriptStatus: 'done',
    }).where(eq(lessonPoints.id, input.id));
    return { success: true };
  }),
  // ===== 書本拆頁功能 =====

  /** 啟動書本拆頁背景任務 */
  splitBookPages: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
      if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到書本' });
      if (!book.pdfUrl) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本沒有 PDF 檔案' });

      const jobId = `split_${input.bookId}_${Date.now()}`;
      splitPagesProgressMap.set(jobId, {
        bookId: input.bookId,
        status: 'running',
        currentPage: 0,
        totalPages: book.totalPages || 0,
        message: '準備開始拆頁...',
      });

      // 背景執行拆頁任務
      (async () => {
        try {
          // 下載原始 PDF（用 storageGet 取得完整 CloudFront URL）
          splitPagesProgressMap.set(jobId, { bookId: input.bookId, status: 'running', currentPage: 0, totalPages: 0, message: '正在下載 PDF...' });
          let splitEncodedUrl = '';
          if (book.pdfKey && book.pdfKey.includes('/')) {
            try { const { url } = await storageGet(book.pdfKey); splitEncodedUrl = url; } catch { splitEncodedUrl = encodePdfUrl(book.pdfUrl); }
          } else { splitEncodedUrl = encodePdfUrl(book.pdfUrl); }
          const pdfResp = await fetch(splitEncodedUrl);
          if (!pdfResp.ok) throw new Error(`下載 PDF 失敗: ${pdfResp.status}`);
          const pdfBuffer = Buffer.from(await pdfResp.arrayBuffer());

          // 載入 PDF
          const pdfDoc = await PDFDocument.load(pdfBuffer);
          const totalPages = pdfDoc.getPageCount();
          splitPagesProgressMap.set(jobId, { bookId: input.bookId, status: 'running', currentPage: 0, totalPages, message: `共 ${totalPages} 頁，開始拆頁...` });

          // 刪除舊的拆頁資料
          const { smartBookPages } = await import('../../drizzle/schema');
          await db2.delete(smartBookPages).where(eq(smartBookPages.bookId, input.bookId));

          // 逐頁切割並上傳
          for (let i = 0; i < totalPages; i++) {
            const singlePageDoc = await PDFDocument.create();
            const [copiedPage] = await singlePageDoc.copyPages(pdfDoc, [i]);
            singlePageDoc.addPage(copiedPage);
            const pageBytes = await singlePageDoc.save();
            const pageBuffer = Buffer.from(pageBytes);

            const pageKey = `book-pages/${input.bookId}/page_${String(i + 1).padStart(4, '0')}.pdf`;
            const { url: pageUrl } = await storagePut(pageKey, pageBuffer, 'application/pdf');

            await db2.insert(smartBookPages).values({
              bookId: input.bookId,
              pageNumber: i + 1,
              pageUrl,
              pageKey,
            });

            splitPagesProgressMap.set(jobId, {
              bookId: input.bookId,
              status: 'running',
              currentPage: i + 1,
              totalPages,
              message: `已完成第 ${i + 1}/${totalPages} 頁`,
            });
          }

          splitPagesProgressMap.set(jobId, {
            bookId: input.bookId,
            status: 'done',
            currentPage: totalPages,
            totalPages,
            message: `拆頁完成！共 ${totalPages} 頁已儲存`,
          });
        } catch (err: any) {
          console.error('[splitBookPages] 拆頁失敗:', err);
          splitPagesProgressMap.set(jobId, {
            bookId: input.bookId,
            status: 'error',
            currentPage: 0,
            totalPages: 0,
            message: `拆頁失敗: ${err?.message || '未知錯誤'}`,
          });
        }
      })();

      return { jobId };
    }),

  /** 查詢拆頁進度 */
  getSplitPagesProgress: adminProcedure
    .input(z.object({ jobId: z.string() }))
    .query(({ input }) => {
      const progress = splitPagesProgressMap.get(input.jobId);
      if (!progress) return { found: false, status: 'error' as const, currentPage: 0, totalPages: 0, message: '找不到任務', bookId: 0 };
      return { found: true, ...progress };
    }),

  /** 查詢書本是否已拆頁 */
  getBookPagesSummary: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .query(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
      const { smartBookPages } = await import('../../drizzle/schema');
      const [countResult] = await db2.select({ count: sql<number>`count(*)` }).from(smartBookPages).where(eq(smartBookPages.bookId, input.bookId));
      return { splitPageCount: Number(countResult?.count ?? 0) };
    }),

  /** 手動刪除原始 PDF（拆頁後可選擇刪除） */
  deleteOriginalPdf: adminProcedure
    .input(z.object({ bookId: z.number() }))
    .mutation(async ({ input }) => {
      const db2 = await getDb();
      if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

      const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
      if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到書本' });

      // 確認已有拆頁資料
      const { smartBookPages } = await import('../../drizzle/schema');
      const [countResult] = await db2.select({ count: sql<number>`count(*)` }).from(smartBookPages).where(eq(smartBookPages.bookId, input.bookId));
      const splitPageCount = Number(countResult?.count ?? 0);
      if (splitPageCount === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '請先完成拆頁再刪除原始 PDF' });

      // 從 S3 刪除原始 PDF（使用 storagePut 覆蓋為空，或直接標記 pdfUrl 為空）
      // 注意：S3 bucket 為公開，無法直接刪除，改為將 pdfUrl 設為空字串並記錄已刪除
      await db2.update(smartBooks).set({
        pdfUrl: '',
        pdfKey: '',
      }).where(eq(smartBooks.id, input.bookId));

      return { success: true, message: `原始 PDF 已從系統中移除（已有 ${splitPageCount} 頁單頁版本）` };
    }),

  /** 批次預生成全書頁面快取（整理重點、考點、用例子解釋） */
  batchGeneratePageCache: adminProcedure.input(z.object({
    bookId: z.number(),
    force: z.boolean().optional(), // 強制重生（覆蓋已有快取）
    startPage: z.number().optional(), // 起始頁（預設為第 1 頁）
    endPage: z.number().optional(),   // 結束頁（預設為最後一頁）
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });

    // 計算書本總頁數
    let totalPages = 0;
    if (book.pageIndex) {
      const pi = book.pageIndex as Array<{ page: number }>;
      totalPages = pi.length > 0 ? Math.max(...pi.map(p => p.page)) : 0;
    } else if (book.extractedText) {
      // 如果沒有 pageIndex，嘗試從其他方式估算
      totalPages = 50; // 預設假設 50 頁
    }

    const startPage = input.startPage ?? 1;
    const endPage = input.endPage ?? totalPages;
    if (endPage < startPage) throw new TRPCError({ code: 'BAD_REQUEST', message: '頁數範圍錯誤' });

    const quickTypes = [
      { type: 'summary', label: '整理重點' },
      { type: 'exam_points', label: '考點' },
      { type: 'example', label: '用例子解釋' },
    ];

    const totalTasks = (endPage - startPage + 1) * quickTypes.length;
    let success = 0, skipped = 0, failed = 0, current = 0;

    // 初始化進度
    await db2.update(smartBooks).set({
      batchPageCacheProgress: JSON.stringify({ current: 0, total: totalTasks, status: 'running', success: 0, skipped: 0, failed: 0, startPage, endPage })
    }).where(eq(smartBooks.id, input.bookId));

    // 異步執行（不阻塞回展）
    (async () => {
      try {
        for (let page = startPage; page <= endPage; page++) {
          // 取得這一頁的文字
          let pageText = '';
          if (book.pageIndex && book.extractedText) {
            const pi = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
            const pageInfo = pi.find(p => p.page === page);
            if (pageInfo) {
              pageText = book.extractedText.slice(pageInfo.startChar, pageInfo.endChar).trim();
            }
          }
          // 如果文字太短，試著從 pageTextCache 取得
          if (pageText.length < 30) {
            try {
              const { pageTextCache: ptc } = await import('../../drizzle/schema');
              const [cached] = await db2.select({ text: ptc.text }).from(ptc)
                .where(and(eq(ptc.bookId, input.bookId), eq(ptc.page, page))).limit(1);
              if (cached?.text) pageText = cached.text;
            } catch { /* 忽略 */ }
          }
          // 如果還是沒有文字，跳過這一頁
          if (pageText.length < 20) {
            for (const qt of quickTypes) {
              current++;
              skipped++;
              await db2.update(smartBooks).set({
                batchPageCacheProgress: JSON.stringify({ current, total: totalTasks, status: 'running', success, skipped, failed, startPage, endPage })
              }).where(eq(smartBooks.id, input.bookId));
            }
            continue;
          }

          for (const qt of quickTypes) {
            current++;
            try {
              // 檢查是否已有快取
              if (!input.force) {
                const [existing] = await db2.select({ id: pageAiResponseCache.id })
                  .from(pageAiResponseCache)
                  .where(and(
                    eq(pageAiResponseCache.bookId, input.bookId),
                    eq(pageAiResponseCache.page, page),
                    eq(pageAiResponseCache.questionType, qt.type),
                  )).limit(1);
                if (existing) {
                  skipped++;
                  await db2.update(smartBooks).set({
                    batchPageCacheProgress: JSON.stringify({ current, total: totalTasks, status: 'running', success, skipped, failed, startPage, endPage })
                  }).where(eq(smartBooks.id, input.bookId));
                  continue;
                }
              }

              // 生成 AI 回展
              const questionMap: Record<string, string> = {
                'summary': `請幫我整理第 ${page} 頁的重點內容`,
                'exam_points': `第 ${page} 頁有哪些常考的考點？`,
                'example': `請用實際案例解釋第 ${page} 頁的內容`,
              };
              const question = questionMap[qt.type] ?? questionMap['summary'];

              const systemPrompt = `你是『iBrain 智匯』 AI 助教，專門根據書本講義內容精準回答學生問題。

書本：${book.title}
作者：${book.author ?? '未知'}

【語言規定】回答全程使用繁體中文，嚴禁出現任何漢語拼音。

【回答格式規定】
- 先給出簡短直接的答案（1-3 句話，不超過 100 字），再視需要展開說明
- 格式：「**簡答**：...(簡短核心答案)

**說明**：...(可選，詳細展開)」

【回答規則】
1. 優先根據提供的講義內容回答，並在回答中標注『📖 第 X 頁』
2. 格式清晰，重點用**粗體**標示`;

              const aiResp = await invokeLLM({
                messages: [
                  { role: 'system', content: systemPrompt },
                  { role: 'user', content: `學生問題：${question}\n\n【相關講義內容】\n${pageText.slice(0, 3000)}` },
                ],
              });
              const aiAnswer = aiResp.choices?.[0]?.message?.content ?? '';
              if (!aiAnswer) { failed++; continue; }

              const now2 = Date.now();
              await db2.insert(pageAiResponseCache).values({
                bookId: input.bookId,
                page,
                questionType: qt.type,
                response: aiAnswer,
                hitCount: 0,
                createdAt: now2,
                updatedAt: now2,
              }).onDuplicateKeyUpdate({ set: { response: aiAnswer, updatedAt: now2 } });
              success++;
            } catch {
              failed++;
            }
            await db2.update(smartBooks).set({
              batchPageCacheProgress: JSON.stringify({ current, total: totalTasks, status: 'running', success, skipped, failed, startPage, endPage })
            }).where(eq(smartBooks.id, input.bookId));
          }
        }
      } catch { /* 忽略全局錯誤 */ }
      // 完成
      await db2.update(smartBooks).set({
        batchPageCacheProgress: JSON.stringify({ current: totalTasks, total: totalTasks, status: 'done', success, skipped, failed, startPage, endPage })
      }).where(eq(smartBooks.id, input.bookId));
    })();

    return { started: true, total: totalTasks, startPage, endPage };
  }),

  /** 取得已生成的頁面快取內容列表 */
  getPageCacheList: adminProcedure.input(z.object({
    bookId: z.number(),
    page: z.number().default(1),
    pageSize: z.number().default(20),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const offset = (input.page - 1) * input.pageSize;
    const rows = await db2
      .select({
        id: pageAiResponseCache.id,
        page: pageAiResponseCache.page,
        questionType: pageAiResponseCache.questionType,
        response: pageAiResponseCache.response,
        hitCount: pageAiResponseCache.hitCount,
        createdAt: pageAiResponseCache.createdAt,
      })
      .from(pageAiResponseCache)
      .where(eq(pageAiResponseCache.bookId, input.bookId))
      .orderBy(pageAiResponseCache.page, pageAiResponseCache.questionType)
      .limit(input.pageSize)
      .offset(offset);
    const [countResult] = await db2
      .select({ total: sql<number>`COUNT(*)` })
      .from(pageAiResponseCache)
      .where(eq(pageAiResponseCache.bookId, input.bookId));
    return { rows, total: Number(countResult?.total ?? 0), page: input.page, pageSize: input.pageSize };
  }),

  /** 刪除單一頁面快取 */
  deletePageCache: adminProcedure.input(z.object({
    id: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    await db2.delete(pageAiResponseCache).where(eq(pageAiResponseCache.id, input.id));
    return { success: true };
  }),

  /** 更新單一頁面快取內容（管理員手動編輯） */
  updatePageCache: adminProcedure.input(z.object({
    id: z.number(),
    response: z.string().min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    await db2.update(pageAiResponseCache)
      .set({ response: input.response, updatedAt: Date.now() })
      .where(eq(pageAiResponseCache.id, input.id));
    return { success: true };
  }),

  /** 取得指定頁面的快速回答快取（管理員查看用） */
  getPageCacheByPage: adminProcedure.input(z.object({
    bookId: z.number(),
    page: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const rows = await db2
      .select({
        id: pageAiResponseCache.id,
        page: pageAiResponseCache.page,
        questionType: pageAiResponseCache.questionType,
        response: pageAiResponseCache.response,
        hitCount: pageAiResponseCache.hitCount,
        updatedAt: pageAiResponseCache.updatedAt,
      })
      .from(pageAiResponseCache)
      .where(and(
        eq(pageAiResponseCache.bookId, input.bookId),
        eq(pageAiResponseCache.page, input.page),
        inArray(pageAiResponseCache.questionType, ['summary', 'exam_points', 'example']),
      ))
      .orderBy(pageAiResponseCache.questionType);
    return rows;
  }),

  /** 取得指定頁面的快速回答快取（分頁，不含 page_markdown） */
  getQuickAnswerCacheList: adminProcedure.input(z.object({
    bookId: z.number(),
    page: z.number().default(1),
    pageSize: z.number().default(30),
    pageFilter: z.number().optional(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const offset = (input.page - 1) * input.pageSize;
    const conditions = [
      eq(pageAiResponseCache.bookId, input.bookId),
      inArray(pageAiResponseCache.questionType, ['summary', 'exam_points', 'example']),
    ];
    if (input.pageFilter) conditions.push(eq(pageAiResponseCache.page, input.pageFilter));
    const rows = await db2
      .select({
        id: pageAiResponseCache.id,
        page: pageAiResponseCache.page,
        questionType: pageAiResponseCache.questionType,
        response: pageAiResponseCache.response,
        hitCount: pageAiResponseCache.hitCount,
        updatedAt: pageAiResponseCache.updatedAt,
      })
      .from(pageAiResponseCache)
      .where(and(...conditions))
      .orderBy(asc(pageAiResponseCache.page), asc(pageAiResponseCache.questionType))
      .limit(input.pageSize)
      .offset(offset);
    const [countResult] = await db2
      .select({ total: sql<number>`COUNT(*)` })
      .from(pageAiResponseCache)
      .where(and(...conditions));
    return { rows, total: Number(countResult?.total ?? 0), page: input.page, pageSize: input.pageSize };
  }),

  /** 取得有快速回答快取的頁碼列表 */
  getQuickAnswerPages: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const rows = await db2
      .select({ page: pageAiResponseCache.page })
      .from(pageAiResponseCache)
      .where(and(
        eq(pageAiResponseCache.bookId, input.bookId),
        inArray(pageAiResponseCache.questionType, ['summary', 'exam_points', 'example']),
      ))
      .groupBy(pageAiResponseCache.page)
      .orderBy(asc(pageAiResponseCache.page));
    return rows.map(r => r.page);
  }),

  /** 取得批次生成頁面快取進度 */
  getBatchPageCacheProgress: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2
      .select({ batchPageCacheProgress: smartBooks.batchPageCacheProgress })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId))
      .limit(1);
    if (!book) return null;
    return book.batchPageCacheProgress as { current: number; total: number; status: string; success: number; skipped: number; failed: number; startPage: number; endPage: number } | null;
  }),

  /** 取得書本單頁 URL（閱讀器使用） */
  getBookPageUrl: protectedProcedure
    .input(z.object({ bookId: z.number(), pageNumber: z.number() }))
      .query(async ({ input }) => {
        const db2 = await getDb();
        if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
        const { smartBookPages } = await import('../../drizzle/schema');
        let page: typeof smartBookPages.$inferSelect | undefined;
        try {
          [page] = await db2.select().from(smartBookPages)
            .where(and(eq(smartBookPages.bookId, input.bookId), eq(smartBookPages.pageNumber, input.pageNumber)))
            .limit(1);
        } catch (error: any) {
          if (error?.code === 'ER_NO_SUCH_TABLE' || String(error?.message ?? '').includes('smart_book_pages')) {
            return { url: null };
          }
          throw error;
        }
        if (!page) return { url: null };
        return { url: page.pageUrl };
      }),
  /** 對已就緒的多本書批次觸發全自動一條龍處理 */
  getBookGenerationStatus: adminProcedure.input(z.object({ bookId: z.number() })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const chapters = await db2.select({
      id: smartBookChapters.id,
      title: smartBookChapters.title,
      lessonPointsStatus: smartBookChapters.lessonPointsStatus,
    }).from(smartBookChapters).where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
    // 查詢每個章節的選擇題數量
    const quizCounts = await db2.select({
      chapterId: smartBookReviewQuestions.chapterId,
      cnt: count(smartBookReviewQuestions.id),
    }).from(smartBookReviewQuestions)
      .where(eq(smartBookReviewQuestions.bookId, input.bookId))
      .groupBy(smartBookReviewQuestions.chapterId);
    const quizCountMap = new Map(quizCounts.map(r => [r.chapterId, Number(r.cnt)]));
    const total = chapters.length;
    const qaDone = chapters.filter(c => c.lessonPointsStatus === 'done').length;
    const quizDone = chapters.filter(c => (quizCountMap.get(c.id) || 0) > 0).length;
    const chapterDetails = chapters.map(c => ({
      id: c.id,
      title: c.title,
      qaStatus: c.lessonPointsStatus || 'pending',
      quizCount: quizCountMap.get(c.id) || 0,
    }));
    return {
      total, qaDone, qaRemaining: total - qaDone,
      quizDone, quizRemaining: total - quizDone,
      chapters: chapterDetails,
    };
  }),

  batchAutoProcess: adminProcedure.input(z.object({
    bookIds: z.array(z.number()),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).optional().default('mixed'),
    mode: z.enum(['fill', 'force']).optional().default('fill'),
    stages: z.array(z.enum(['rawText', 'markdown', 'pageCache', 'qa', 'quiz'])).optional().default(['qa', 'quiz']),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const results: Array<{ bookId: number; success: boolean; error?: string }> = [];
    for (const bookId of input.bookIds) {
      try {
        const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, bookId)).limit(1);
        if (!book) { results.push({ bookId, success: false, error: '書本不存在' }); continue; }
        if (book.processingStatus !== 'ready') { results.push({ bookId, success: false, error: `狀態非 ready（${book.processingStatus}）` }); continue; }
        const jobId = `auto-full-${bookId}-${Date.now()}`;
        const startedAt = Date.now();
        const difficulty = input.difficulty ?? 'mixed';
        const mode = input.mode ?? 'fill';
        const stages = input.stages ?? ['qa', 'quiz'];
        const fullText = book.extractedText || '';
        const pageIndex = (book.pageIndex as any) || [];
        const title = book.title;
        await db2.update(smartBooks).set({
          batchQaProgress: JSON.stringify({
            jobId, type: 'auto_full', bookId,
            phase: 'processing', current: 0, total: 0,
            currentStep: '準備開始一鍵處理...', currentChapter: '',
            status: 'running',
            successQA: 0, successQuiz: 0, successLesson: 0, successSplit: 0,
            failed: 0, skipped: 0, startedAt, chaptersDetected: 0,
          })
        }).where(eq(smartBooks.id, bookId));
        setImmediate(async () => {
          const db3 = await getDb();
          if (!db3) return;
          // ── 停止標記：每次更新進度前檢查 DB 中的 status 是否被外部設為 cancelled ──
          let isCancelled = false;
          const checkCancelled = async (): Promise<boolean> => {
            try {
              const [cur] = await db3.select({ prog: smartBooks.batchQaProgress }).from(smartBooks).where(eq(smartBooks.id, bookId)).limit(1);
              const prog = cur?.prog ? (typeof cur.prog === 'string' ? JSON.parse(cur.prog) : cur.prog) : null;
              if (!prog || prog.status === 'cancelled' || prog.jobId !== jobId) { isCancelled = true; return true; }
            } catch { /* ignore */ }
            return false;
          };
          const saveProgress = async (phase: string, step: string, chapterTitle: string,
            current: number, total: number, extra: Record<string, any> = {}, status: 'running' | 'done' | 'failed' | 'cancelled' = 'running') => {
            try {
              await db3.update(smartBooks).set({
                batchQaProgress: JSON.stringify({
                  jobId, type: 'auto_full', bookId, phase, current, total,
                  currentStep: step, currentChapter: chapterTitle, status, startedAt, ...extra,
                })
              }).where(eq(smartBooks.id, bookId));
            } catch { /* ignore */ }
          };
          // ── LLM 呼叫加自動重試（最多 2 次） ──
          const invokeLLMWithRetry = async (params: Parameters<typeof invokeLLM>[0], retries = 2): Promise<ReturnType<typeof invokeLLM>> => {
            for (let attempt = 0; attempt <= retries; attempt++) {
              try { return await invokeLLM(params); }
              catch (e: any) {
                if (attempt < retries) await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
                else throw e;
              }
            }
            return invokeLLM(params);
          };
          try {
            const allChapters2 = await db3.select().from(smartBookChapters)
              .where(eq(smartBookChapters.bookId, bookId))
              .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
            const total2 = allChapters2.length;
            let successQA = 0, successQuiz = 0, successLesson = 0, successSplit = 0, failed = 0, skipped = 0;
            let completedChapters = 0;
            const updateProgress = async (step: string, chapterTitle: string) => {
              if (await checkCancelled()) return;
              await saveProgress('processing', step, chapterTitle, completedChapters, total2, {
                chaptersDetected: total2, successQA, successQuiz, successLesson, successSplit, failed, skipped,
              });
            };
            const hasExistingSections = allChapters2.some(ch => ch.parentChapterId !== null);
            const mainChapters2 = await db3.select().from(smartBookChapters)
              .where(and(eq(smartBookChapters.bookId, bookId), isNull(smartBookChapters.parentChapterId)))
              .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
            const toSplit = hasExistingSections ? [] : mainChapters2.filter(ch => {
              const pages = (ch.endPage || ch.startPage) - ch.startPage + 1;
              return pages >= 8 && ch.splitStatus !== 'done';
            });
            for (const chapter of toSplit) {
              if (isCancelled || await checkCancelled()) break;
              await updateProgress(`拆分長章節: ${chapter.title}`, chapter.title);
              try {
                await db3.update(smartBookChapters).set({ splitStatus: 'splitting' }).where(eq(smartBookChapters.id, chapter.id));
                let chapterText = '';
                if (fullText && pageIndex) {
                  const startEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.startPage);
                  const endEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.endPage);
                  if (startEntry && endEntry) chapterText = fullText.slice(startEntry.startChar, endEntry.endChar).slice(0, 8000);
                }
                const totalPgs = (chapter.endPage || chapter.startPage) - chapter.startPage + 1;
                const suggestedCount = Math.max(2, Math.min(8, Math.ceil(totalPgs / 6)));
                const splitResp = await invokeLLMWithRetry({
                  messages: [
                    { role: 'system', content: '你是一位專業的教材編輯，負責將書本章節拆分為適合學習的子主題。請以JSON陣列格式回傳，不要有任何其他文字。' },
                    { role: 'user', content: `書名：《${title}》\n章節：${chapter.title}（第${chapter.startPage}-${chapter.endPage}頁，共${totalPgs}頁）\n建議拆分為${suggestedCount}個子主題。\n章節內容：\n${chapterText || '（無文字內容，請根據章節標題合理拆分）'}\n請回傳JSON陣列：[{"title":"子主題標題","startPage":起始頁,"endPage":結束頁,"summary":"一句話說明"},...]` },
                  ],
                });
                const splitContent = splitResp?.choices?.[0]?.message?.content || '';
                let subTopics: Array<{ title: string; startPage: number; endPage: number; summary?: string }> = [];
                try {
                  const jsonMatch = splitContent.match(/\[.*\]/s);
                  if (jsonMatch) subTopics = JSON.parse(jsonMatch[0]);
                } catch { /* ignore */ }
                if (subTopics.length >= 2) {
                  for (let si = 0; si < subTopics.length; si++) {
                    const st = subTopics[si];
                    await db3.insert(smartBookChapters).values({
                      bookId, chapterNumber: chapter.chapterNumber, title: st.title,
                      startPage: Math.max(chapter.startPage, st.startPage || chapter.startPage),
                      endPage: Math.min(chapter.endPage || chapter.startPage, st.endPage || chapter.endPage || chapter.startPage),
                      sortOrder: chapter.sortOrder * 100 + si, parentChapterId: chapter.id,
                    });
                  }
                  await db3.update(smartBookChapters).set({ splitStatus: 'done' }).where(eq(smartBookChapters.id, chapter.id));
                  successSplit++;
                }
              } catch { failed++; }
            }
            if (isCancelled) { await saveProgress('cancelled', '已停止', '', completedChapters, total2, {}, 'cancelled'); return; }

            // ── 逐頁處理：rawText / markdown / pageCache ──
            if ((stages.includes('rawText') || stages.includes('markdown') || stages.includes('pageCache')) && pageIndex && pageIndex.length > 0) {
              const allPages = (pageIndex as Array<{ page: number; startChar: number; endChar: number }>).map(p => p.page);
              const PAGE_RAW_TEXT_TYPE_LOCAL = 'page_raw_text';
              const PAGE_MARKDOWN_TYPE_LOCAL = 'page_markdown';
              const PAGE_CACHE_TYPES = ['summary', 'exam_points', 'example'];
              let pageDone = 0;
              const pageTotal = allPages.length;
              await updateProgress('逐頁處理（原文/建庫/快取）...', '');
              for (let pi = 0; pi < allPages.length; pi += 10) {
                if (isCancelled || await checkCancelled()) break;
                const batch = allPages.slice(pi, pi + 10);
                await Promise.all(batch.map(async (page) => {
                  const pageEntry = (pageIndex as Array<{ page: number; startChar: number; endChar: number }>).find(p => p.page === page);
                  if (!pageEntry) return;
                  const rawText = fullText ? fullText.slice(pageEntry.startChar, pageEntry.endChar).trim() : '';
                  if (!rawText) return;
                  const now2 = Date.now();
                  // rawText
                  if (stages.includes('rawText')) {
                    const [existingRaw] = mode === 'fill' ? await db3.select({ id: pageAiResponseCache.id }).from(pageAiResponseCache)
                      .where(and(eq(pageAiResponseCache.bookId, bookId), eq(pageAiResponseCache.page, page), eq(pageAiResponseCache.questionType, PAGE_RAW_TEXT_TYPE_LOCAL))).limit(1) : [];
                    if (!existingRaw) {
                      await db3.insert(pageAiResponseCache).values({ bookId, page, questionType: PAGE_RAW_TEXT_TYPE_LOCAL, response: rawText, hitCount: 0, createdAt: now2, updatedAt: now2 })
                        .onDuplicateKeyUpdate({ set: { response: rawText, updatedAt: now2 } });
                    }
                  }
                  // markdown（AI 解析）
                  if (stages.includes('markdown')) {
                    const [existingMd] = mode === 'fill' ? await db3.select({ id: pageAiResponseCache.id }).from(pageAiResponseCache)
                      .where(and(eq(pageAiResponseCache.bookId, bookId), eq(pageAiResponseCache.page, page), eq(pageAiResponseCache.questionType, PAGE_MARKDOWN_TYPE_LOCAL))).limit(1) : [];
                    if (!existingMd) {
                      try {
                        const mdResp = await invokeLLMWithRetry({ messages: [
                          { role: 'system', content: '你是一個教育內容整理專家。請將以下書本頁面的原始文字，整理成清晰的 Markdown 格式。要求：1.保留所有內容 2.識別標題、段落、題目、選項、答案、解析 3.題目用**第X題**標示 4.答案用> 答案：X格式 5.重要概念用**粗體** 6.使用繁體中文回覆' },
                          { role: 'user', content: `書名：《${title}》第${page}頁\n\n原始文字：\n${rawText.slice(0, 3000)}` },
                        ]});
                        const mdContent = mdResp?.choices?.[0]?.message?.content ?? rawText;
                        await db3.insert(pageAiResponseCache).values({ bookId, page, questionType: PAGE_MARKDOWN_TYPE_LOCAL, response: mdContent, hitCount: 0, createdAt: now2, updatedAt: now2 })
                          .onDuplicateKeyUpdate({ set: { response: mdContent, updatedAt: now2 } });
                      } catch { /* ignore */ }
                    }
                  }
                  // pageCache（summary/exam_points/example）
                  if (stages.includes('pageCache')) {
                    for (const cacheType of PAGE_CACHE_TYPES) {
                      const [existingCache] = mode === 'fill' ? await db3.select({ id: pageAiResponseCache.id }).from(pageAiResponseCache)
                        .where(and(eq(pageAiResponseCache.bookId, bookId), eq(pageAiResponseCache.page, page), eq(pageAiResponseCache.questionType, cacheType))).limit(1) : [];
                      if (!existingCache) {
                        try {
                          const questionMap: Record<string, string> = {
                            'summary': `請幫我整理第 ${page} 頁的重點內容`,
                            'exam_points': `第 ${page} 頁有哪些常考的考點？`,
                            'example': `請用實際案例解釋第 ${page} 頁的內容`,
                          };
                          const cacheResp = await invokeLLMWithRetry({ messages: [
                            { role: 'system', content: `你是『iBrain 智匯』AI 助教，根據書本內容精準回答學生問題。書本：${title}` },
                            { role: 'user', content: `${questionMap[cacheType]}\n\n書本內容：\n${rawText.slice(0, 2000)}` },
                          ]});
                          const cacheContent = cacheResp?.choices?.[0]?.message?.content ?? '';
                          if (cacheContent) {
                            await db3.insert(pageAiResponseCache).values({ bookId, page, questionType: cacheType, response: cacheContent, hitCount: 0, createdAt: now2, updatedAt: now2 })
                              .onDuplicateKeyUpdate({ set: { response: cacheContent, updatedAt: now2 } });
                          }
                        } catch { /* ignore */ }
                      }
                    }
                  }
                }));
                pageDone += batch.length;
                await updateProgress(`逐頁處理 ${pageDone}/${pageTotal} 頁`, '');
              }
            }

            const processChapters = await db3.select().from(smartBookChapters)
              .where(eq(smartBookChapters.bookId, bookId))
              .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));
            const processTotal = processChapters.length;
            // ── 並行處理：每批 4 個章節同時跑 ──
            const CONCURRENCY = 4;
            const processChapter = async (chapter: typeof processChapters[0]) => {
              if (isCancelled) return;
              let chapterText = '';
              if (fullText && pageIndex) {
                const startEntry = (pageIndex as any[]).find((p: any) => p.page === chapter.startPage);
                const endEntry = (pageIndex as any[]).find((p: any) => p.page === (chapter.endPage || chapter.startPage));
                if (startEntry && endEntry) chapterText = fullText.slice(startEntry.startChar, endEntry.endChar).slice(0, 6000);
                else if (startEntry) chapterText = fullText.slice(startEntry.startChar, startEntry.startChar + 3000);
              }
              // 生成知識點
              if (isCancelled || await checkCancelled()) return;
              try {
                const skipQa = stages.includes('qa') && mode === 'fill' && chapter.lessonPointsStatus === 'done';
                if (skipQa) { skipped++; }
                else if (chapterText.length > 0 && stages.includes('qa')) {
                  const lessonResp = await invokeLLMWithRetry({
                    messages: [
                      { role: 'system', content: '你是一位專業的教材編輯和出題老師。請根據章節內容生成3-5個引導式知識點，每個知識點包含：\n- explanation：家教口吻講解（100-150字，解釋此知識點）\n- question：引導式提問（測驗學生是否理解）\n- options：4個選項的陣列\n- correctIndex：正確答案索引（0-based）\n- hint：答錯時的提示（不直接給答案）\n以JSON格式回覆：{"points":[...]}' },
                      { role: 'user', content: `章節標題：${chapter.title}\n章節內容：\n${chapterText.slice(0, 4000)}` },
                    ],
                    response_format: {
                      type: 'json_schema',
                      json_schema: {
                        name: 'lesson_points', strict: true,
                        schema: {
                          type: 'object',
                          properties: {
                            points: {
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  explanation: { type: 'string' },
                                  question: { type: 'string' },
                                  options: { type: 'array', items: { type: 'string' } },
                                  correctIndex: { type: 'number' },
                                  hint: { type: 'string' },
                                },
                                required: ['explanation', 'question', 'options', 'correctIndex', 'hint'],
                                additionalProperties: false,
                              },
                            },
                          },
                          required: ['points'], additionalProperties: false,
                        },
                      },
                    },
                  });
                  const lessonContent = lessonResp?.choices?.[0]?.message?.content || '';
                  let points: any[] = [];
                  try { points = JSON.parse(lessonContent)?.points || []; } catch { /* ignore */ }
                  if (points.length > 0) {
                    // 先刪除該章節已有的知識點（force 模式）
                    if (mode === 'force') {
                      await db3.delete(lessonPoints).where(
                        and(eq(lessonPoints.bookId, bookId), eq(lessonPoints.chapterId, chapter.id))
                      );
                    }
                    // 將知識點寫入 lesson_points 資料表，並同時生成 classroomQuiz
                    for (let pi = 0; pi < points.length; pi++) {
                      const pt = points[pi];
                      // 先為此知識點生成 classroomQuiz（即時搶答選擇題）
                      let classroomQuiz: any = null;
                      try {
                        const cqResp = await invokeLLMWithRetry({
                          messages: [
                            { role: 'system', content: '你是一位專業的出題老師，請根據知識點內容生成結構化的四選一選擇題，以 JSON 格式回傳。每個選項都必須包含解釋。' },
                            { role: 'user', content: `章節：${chapter.title}\n知識點：${pt.explanation || ''}\n問題：${pt.question || ''}\n\n請根據以上知識點，出一道四選一選擇題，要有一個正確答案和三個合理的干擾選項。每個選項都需要附上解釋（正確選項說明為何正確並補充知識，錯誤選項說明為何錯誤）。` },
                          ],
                          response_format: {
                            type: 'json_schema',
                            json_schema: {
                              name: 'classroom_quiz', strict: true,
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
                        classroomQuiz = JSON.parse(cqResp?.choices?.[0]?.message?.content ?? '{}');
                      } catch { /* classroomQuiz 生成失敗不影響知識點寫入 */ }
                      const nowUtc = new Date().toISOString().slice(0, 19).replace('T', ' ');
                      await db3.insert(lessonPoints).values({
                        bookId,
                        chapterId: chapter.id,
                        sortOrder: pi * 10,
                        explanation: pt.explanation || '',
                        question: pt.question || '',
                        options: pt.options || [],
                        correctIndex: pt.correctIndex ?? 0,
                        hint: pt.hint || '',
                        isPublished: 0,
                        isEnabled: 1,
                        ...(classroomQuiz ? { classroomQuiz, classroomQuizGeneratedAt: nowUtc } : {}),
                      } as any);
                    }
                    // 更新章節狀態
                    await db3.update(smartBookChapters).set({
                      lessonPointsStatus: 'done',
                    }).where(eq(smartBookChapters.id, chapter.id));
                    successLesson++;
                  }
                }
              } catch { failed++; }
              // 生成選擇題
              if (isCancelled || await checkCancelled()) return;
              try {
                const existingQuizCount = await db3.select({ cnt: count(smartBookReviewQuestions.id) })
                  .from(smartBookReviewQuestions)
                  .where(and(eq(smartBookReviewQuestions.bookId, bookId), eq(smartBookReviewQuestions.chapterId, chapter.id)));
                const hasQuiz = (Number(existingQuizCount[0]?.cnt) || 0) > 0;
                const skipQuiz = stages.includes('quiz') && mode === 'fill' && hasQuiz;
                if (skipQuiz) { skipped++; }
                else if (chapterText.length > 0 && stages.includes('quiz')) {
                  const quizResp = await invokeLLMWithRetry({
                    messages: [
                      { role: 'system', content: `你是一位專業的出題老師。請根據章節內容生成 5 道選擇題，每題包含：question（題目）、options（4個選項）、correctIndex（0-based正確答案索引）、hint（解析）、difficulty（easy/medium/hard）。以JSON格式回覆：{"questions":[...]}` },
                      { role: 'user', content: `章節標題：${chapter.title}\n難度：${difficulty}\n章節內容：\n${chapterText.slice(0, 4000)}` },
                    ],
                    response_format: {
                      type: 'json_schema',
                      json_schema: {
                        name: 'quiz_questions', strict: true,
                        schema: {
                          type: 'object',
                          properties: {
                            questions: {
                              type: 'array',
                              items: {
                                type: 'object',
                                properties: {
                                  question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } },
                                  correctIndex: { type: 'number' }, hint: { type: 'string' }, difficulty: { type: 'string' },
                                },
                                required: ['question', 'options', 'correctIndex', 'hint', 'difficulty'],
                                additionalProperties: false,
                              },
                            },
                          },
                          required: ['questions'], additionalProperties: false,
                        },
                      },
                    },
                  });
                  const quizContent = quizResp?.choices?.[0]?.message?.content || '';
                  let questions: any[] = [];
                  try { questions = JSON.parse(quizContent)?.questions || []; } catch { /* ignore */ }
                  for (const q of questions) {
                    const hash = createHash('sha256').update((q.question || '') + JSON.stringify(q.options || [])).digest('hex');
                    const existingH = await db3.select({ id: smartBookReviewQuestions.id }).from(smartBookReviewQuestions)
                      .where(eq(smartBookReviewQuestions.contentHash, hash)).limit(1);
                    if (existingH.length === 0) {
                      const diffVal = (['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : (difficulty === 'mixed' ? 'medium' : difficulty)) as 'easy' | 'medium' | 'hard';
                      await db3.insert(smartBookReviewQuestions).values({
                        bookId, chapterId: chapter.id,
                        question: q.question || '', options: q.options || [],
                        correctIndex: q.correctIndex ?? 0, hint: q.hint || '',
                        difficulty: diffVal, contentHash: hash,
                      });
                    }
                  }
                  if (questions.length > 0) successQuiz++;
                }
              } catch { failed++; }
              completedChapters++;
              await updateProgress(`已完成 ${completedChapters}/${processTotal} 章節`, chapter.title);
            };
            // 分批並行執行
            for (let i = 0; i < processChapters.length; i += CONCURRENCY) {
              if (isCancelled || await checkCancelled()) break;
              const batch = processChapters.slice(i, i + CONCURRENCY);
              await updateProgress(`處理中 ${i + 1}-${Math.min(i + CONCURRENCY, processTotal)}/${processTotal}`, batch[0]?.title || '');
              await Promise.all(batch.map(ch => processChapter(ch)));
            }
            const finishedAt = Date.now();
            const totalSecs = Math.round((finishedAt - startedAt) / 1000);
            const stats = {
              totalSecs,
              counts: { chapters: processTotal, qa: successLesson, quiz: successQuiz, failed, skipped },
              startedAt, completedAt: finishedAt,
            };
            await saveProgress('done', '全部完成！', '', processTotal * 2, processTotal * 2, {
              chaptersDetected: total2, successQA, successQuiz, successLesson, successSplit, failed, skipped, finishedAt,
            }, 'done');
            // 永久記錄生成統計
            try {
              await db3.update(smartBooks).set({
                processingStats: JSON.stringify(stats),
              }).where(eq(smartBooks.id, bookId));
            } catch { /* ignore */ }
          } catch (e: any) {
            await saveProgress('failed', `處理失敗：${e?.message || '未知錯誤'}`, '', 0, 0, {}, 'failed');
          }
        });
        results.push({ bookId, success: true });
      } catch (err: any) {
        results.push({ bookId, success: false, error: err.message });
      }
    }
    return { results, successCount: results.filter(r => r.success).length, failCount: results.filter(r => !r.success).length };
  }),

  /** 查詢某章節的選擇題（本章有考題？） */
  getChapterQuizzes: protectedProcedure.input(z.object({
    chapterId: z.number(),
    limit: z.number().optional().default(10),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const questions = await db2.select({
      id: smartBookReviewQuestions.id,
      question: smartBookReviewQuestions.question,
      options: smartBookReviewQuestions.options,
      correctIndex: smartBookReviewQuestions.correctIndex,
      hint: smartBookReviewQuestions.hint,
      difficulty: smartBookReviewQuestions.difficulty,
    }).from(smartBookReviewQuestions)
      .where(eq(smartBookReviewQuestions.chapterId, input.chapterId))
      .orderBy(asc(smartBookReviewQuestions.id))
      .limit(input.limit);
    return { questions, total: questions.length };
  }),

  /** 關鍵字搜尋書本練習題 */
  searchQuizByKeyword: protectedProcedure.input(z.object({
    bookId: z.number(),
    keyword: z.string().min(1),
    limit: z.number().optional().default(10),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const questions = await db2.select({
      id: smartBookReviewQuestions.id,
      question: smartBookReviewQuestions.question,
      options: smartBookReviewQuestions.options,
      correctIndex: smartBookReviewQuestions.correctIndex,
      hint: smartBookReviewQuestions.hint,
      difficulty: smartBookReviewQuestions.difficulty,
      chapterId: smartBookReviewQuestions.chapterId,
    }).from(smartBookReviewQuestions)
      .where(and(
        eq(smartBookReviewQuestions.bookId, input.bookId),
        sql`${smartBookReviewQuestions.question} LIKE ${'%' + input.keyword + '%'}`
      ))
      .orderBy(asc(smartBookReviewQuestions.id))
      .limit(input.limit);
    return { questions, total: questions.length, keyword: input.keyword };
  }),

  /** 取得章節預生成的知識點（整理重點加考點） */
  getChapterLessonPoints: protectedProcedure.input(z.object({
    chapterId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const points = await db2.select({
      id: lessonPoints.id,
      explanation: lessonPoints.explanation,
      question: lessonPoints.question,
      hint: lessonPoints.hint,
      sortOrder: lessonPoints.sortOrder,
      sourcePage: lessonPoints.sourcePage,
    }).from(lessonPoints)
      .where(eq(lessonPoints.chapterId, input.chapterId))
      .orderBy(asc(lessonPoints.sortOrder), asc(lessonPoints.id))
      .limit(30);
    return { points, total: points.length };
  }),

  /** 辨識目錄截圖中的節資料（LLM Vision） */
  /** 多圖辨識完整大綱（章+節+書本內部頁碼），配合書籤換算 PDF 實際頁碼 */
  analyzeFullOutlineFromImages: adminProcedure.input(z.object({
    images: z.array(z.object({
      base64: z.string(),
      mimeType: z.string().default('image/png'),
    })),
    structureLevel: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).optional().default(2),
  })).mutation(async ({ input }) => {
    const { invokeLLM } = await import('../_core/llm');
    const structLv = input.structureLevel ?? 2;
    const hasPart = structLv >= 3;
    const isExerciseBook = structLv === 5;

    const imageContents: any[] = [
      { type: 'text', text: `請仔細辨識以下 ${input.images.length} 張教科書目錄截圖，把目錄中所有可見的文字行都忠實列出，不要遺漏任何一行。` },
      ...input.images.map((img) => ({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64}`, detail: 'high' },
      })),
    ];

    let systemPrompt: string;

    if (isExerciseBook) {
      // 解題書模式（structureLevel=5）：忠實辨識所有目錄文字行，不限格式
      systemPrompt = `你是一個教科書目錄辨識專家。用戶提供多張解題書目錄頁截圖，請把目錄中所有可見的文字行都忠實列出，一行都不能漏掉。

解題書目錄通常包含三層結構：
- 第一層：「第N部分 標題」（如「第1部分 刑法總則」）
- 第二層：「主題N 標題」（如「主題1 刑法的基本概念」）
- 第三層：「題型N.M 標題 ... 頁碼」（如「題型1.1 刑法的體系架構 ... 1-2」）

但請不要假設一定有這三層——目錄裡有什麼就辨識什麼，忠實呈現所有文字行。

輸出格式：JSON 物件，包含 chapters 陣列，每個元素代表目錄中的一個文字行，包含：
- chapterTitle: 該行的完整文字（完整複製目錄中的文字，不要截斷或改寫）
- bookPageLabel: 該行對應的頁碼（如「1-2」），若無頁碼則省略
- partTitle: 只有當該行屬於某個「第N部分」時，才填入部分標題（如「第1部分 刑法總則」）；「第N部分」標題行本身不填 partTitle；「主題N」和「題型N.M」行的 partTitle 只填「第N部分 XXX」，不要填「主題N XXX」

重要規則：
1. 目錄中每一個項目都必須列出，不能只列大標題
2. 「第N部分」標題行本身也要列出（不填 partTitle）
3. 主題行（如「主題1 刑法的基本概念」）也要列出，其 partTitle 填所屬的「第N部分 XXX」
4. 題型行（如「題型1.1 刑法的體系架構 1-2」）也要列出，其 partTitle 填所屬的「第N部分 XXX」
5. 「非常重要」：若一個項目的標題在目錄中占兩行（因為文字太長换行），請將兩行合併為一個完整的 chapterTitle，不要拆成兩個別個項目。例如「題型1.2 刑法上公務員（105司特四等考記官、法警、執達員、監所
管理員第3題）」应合併為一個完整的 chapterTitle。
6. 只輸出 JSON，不要加任何說明文字

示例輸出：
{"chapters":[
  {"chapterTitle":"第1部分 刑法總則"},
  {"chapterTitle":"主題1 刑法的基本概念","partTitle":"第1部分 刑法總則"},
  {"chapterTitle":"題型1.1 刑法的體系架構","bookPageLabel":"1-2","partTitle":"第1部分 刑法總則"},
  {"chapterTitle":"題型1.2 刑法的功能：保護法益","bookPageLabel":"1-9","partTitle":"第1部分 刑法總則"},
  {"chapterTitle":"主題2 刑法的效力","partTitle":"第1部分 刑法總則"},
  {"chapterTitle":"題型2.1 刑法的效力範圍","bookPageLabel":"2-2","partTitle":"第1部分 刑法總則"}
]}`;
    } else {
      // 一般教科書模式
      const partInstruction = hasPart ? `- partTitle: 所屬篇名（如「第一篇 刑法ABC」），若目錄有篇級結構必須填入，沒有篇則省略此欄位\n` : '';
      const partRule = hasPart ? `5. 若目錄有「第X篇」等篇級標題，每個章必須填入 partTitle 欄位（如「第一篇 刑法ABC」）\n` : '';
      const partExample = hasPart
        ? `{"chapters":[{"chapterTitle":"第一章 刑法的基本概念","bookPageLabel":"1-1","partTitle":"第一篇 刑法ABC","sections":[{"title":"第一節 刑法的體系架構","bookPageLabel":"1-2"},{"title":"第二節 刑法的功能：保護法益","bookPageLabel":"1-9"}]},{"chapterTitle":"第二章 刑法的效力與解釋","bookPageLabel":"2-1","partTitle":"第一篇 刑法ABC","sections":[{"title":"第一節 刑法的效力","bookPageLabel":"2-2"}]}]}`
        : `{"chapters":[{"chapterTitle":"第一章 刑法的基本概念","bookPageLabel":"1-1","sections":[{"title":"第一節 刑法的體系架構","bookPageLabel":"1-2"},{"title":"第二節 刑法的功能：保護法益","bookPageLabel":"1-9"}]},{"chapterTitle":"第二章 刑法的效力與解釋","bookPageLabel":"2-1","sections":[{"title":"第一節 刑法的效力","bookPageLabel":"2-2"}]}]}`;
      systemPrompt = `你是一個教科書目錄辨識專家。用戶提供多張教科書目錄頁截圖，請辨識所有章節大綱。

輸出格式：JSON 物件，包含 chapters 陣列，每個元素代表一個章，包含：
- chapterTitle: 章的完整名稱，必須包含章號和章名（如「第一章 刑法的基本概念」、「第二章 刑法的效力與解釋」），絕對不能只寫「第一章」
- bookPageLabel: 書本內部頁碼（如「1-1」，即目錄上顯示的頁碼）
${partInstruction}- sections: 節的陣列，每個節包含：
  - title: 節的完整名稱（如「第一節 刑法的體系架構」）
  - bookPageLabel: 書本內部頁碼（如「1-2」）

重要規則：
1. chapterTitle 必須完整，包含章號（第X章）和章名（如「刑法的基本概念」），兩者之間用空格分隔
2. 書本內部頁碼格式通常是「章-頁」（如 1-2 代表第1章第2頁）
3. 請辨識所有圖片中的章節，合併成一個完整陣列
4. 只輸出 JSON，不要加任何說明文字
${partRule}
示例輸出（注意 chapterTitle 必須有完整章名）：
${partExample}`;
    }
    const response = await invokeLLM({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: imageContents },
      ],
      response_format: { type: 'json_object' },
      thinkingBudget: 4096, // 圖片辨識需要更多思考空間，確保不遺漏任何一行
    });
    const content = response?.choices?.[0]?.message?.content ?? '{}';
    console.log('[analyzeFullOutlineFromImages] LLM 原始回應:', content.slice(0, 500));
    let chapters: any[] = [];
    try {
      const parsed = JSON.parse(content);
      // 支援兩種格式：直接陣列 或 { chapters: [...] }
      if (Array.isArray(parsed)) {
        chapters = parsed;
      } else if (parsed.chapters && Array.isArray(parsed.chapters)) {
        chapters = parsed.chapters;
      } else {
        // 嘗試找第一個陣列值
        const firstArr = Object.values(parsed).find(v => Array.isArray(v));
        if (firstArr) chapters = firstArr as any[];
      }
    } catch (e) {
      console.warn('[analyzeFullOutlineFromImages] JSON 解析失敗:', content);
      // fallback: 嘗試找 JSON 陣列
      try {
        const jsonMatch = content.match(/\[.*\]/s);
        if (jsonMatch) chapters = JSON.parse(jsonMatch[0]);
      } catch {}
    }
    console.log(`[analyzeFullOutlineFromImages] 解析到 ${chapters.length} 章，前3章:`, chapters.slice(0, 3).map((c: any) => c.chapterTitle));
    return { chapters };
  }),

  analyzeOutlineImage: protectedProcedure.input(z.object({
    imageBase64: z.string(), // base64 圖片（不含 data:image/... prefix）
    mimeType: z.string().default('image/png'), // 圖片類型
    chapterTitle: z.string().optional(), // 章節標題（提供給 LLM 作為參考）
  })).mutation(async ({ input }) => {
    const { invokeLLM } = await import('../_core/llm');
    const imageUrl = `data:${input.mimeType};base64,${input.imageBase64}`;
    const systemPrompt = `你是一個教科書目錄辨識專家。用戶會提供一張教科書目錄頁的截圖，請辨識圖片中的「節」資訊。

輸出格式：JSON 陣列，每個元素包含：
- title: 節名稱（如「第一節 會計定義」）
- startPage: 起始頁碼（如「1-2」格式則取第二個數字，即 2）

請只輸出 JSON 陣列，不要加任何說明文字。示例：
[{"title":"第一節 會計定義","startPage":2},{"title":"第二節 財務報導之觀念架構","startPage":3}]`;
    const response = await invokeLLM({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: [
          { type: 'text', text: input.chapterTitle ? `請辨識以下「${input.chapterTitle}」的目錄截圖中的節資料：` : '請辨識圖片中的節資料：' },
          { type: 'image_url', image_url: { url: imageUrl, detail: 'high' } },
        ] as any },
      ],
    });
    const content = response?.choices?.[0]?.message?.content ?? '[]';
    // 解析 JSON
    let sections: Array<{ title: string; startPage?: number }> = [];
    try {
      const jsonMatch = content.match(/\[.*\]/s);
      if (jsonMatch) {
        const raw = JSON.parse(jsonMatch[0]);
        sections = raw.map((s: any, i: number) => ({
          sectionNumber: i + 1,
          title: s.title || `第${i + 1}節`,
          startPage: typeof s.startPage === 'number' ? s.startPage : undefined,
          sortOrder: i,
        }));
      }
    } catch (e) {
      console.warn('[analyzeOutlineImage] JSON 解析失敗:', content);
    }
    return { sections };
  }),

  /** 取得書本所有章節申論題數量（管理後台批次查詢） */
  getBookEssayQuestionCounts: adminProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) return { counts: {} };
    const rows = await db2.select({ chapterId: smartBookEssayQuestions.chapterId, cnt: count() })
      .from(smartBookEssayQuestions)
      .where(eq(smartBookEssayQuestions.bookId, input.bookId))
      .groupBy(smartBookEssayQuestions.chapterId);
    const counts: Record<number, number> = {};
    rows.forEach(r => { counts[r.chapterId] = r.cnt; });
    return { counts };
  }),

  /** 刪除單道申論題（管理員用） */
  deleteEssayQuestion: adminProcedure.input(z.object({
    questionId: z.number(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookEssayQuestions).where(eq(smartBookEssayQuestions.id, input.questionId));
    return { success: true };
  }),

  /** 取得全書申論題列表（管理後台用） */
  getBookEssayQuestions: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const conditions = input.chapterId
      ? and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId))
      : eq(smartBookEssayQuestions.bookId, input.bookId);
    const questions = await db2
      .select()
      .from(smartBookEssayQuestions)
      .where(conditions)
      .orderBy(asc(smartBookEssayQuestions.chapterId), asc(smartBookEssayQuestions.id));
    return questions;
  }),

  /** 編輯申論題（題目和參考答案） */
  updateEssayQuestion: adminProcedure.input(z.object({
    questionId: z.number(),
    question: z.string().min(1),
    referenceAnswer: z.string().min(1),
    difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookEssayQuestions).set({
      question: input.question,
      referenceAnswer: input.referenceAnswer,
      ...(input.difficulty ? { difficulty: input.difficulty } : {}),
    }).where(eq(smartBookEssayQuestions.id, input.questionId));
    return { success: true };
  }),

  /** 批次刪除申論題 */
  batchDeleteEssayQuestions: adminProcedure.input(z.object({
    questionIds: z.array(z.number()).min(1),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookEssayQuestions).where(
      inArray(smartBookEssayQuestions.id, input.questionIds)
    );
    return { success: true, deletedCount: input.questionIds.length };
  }),

  /** 批次隱藏/顯示申論題 */
  batchHideEssayQuestions: adminProcedure.input(z.object({
    questionIds: z.array(z.number()).min(1),
    isHidden: z.boolean(),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookEssayQuestions).set({
      isHidden: input.isHidden ? 1 : 0,
    }).where(inArray(smartBookEssayQuestions.id, input.questionIds));
    return { success: true, updatedCount: input.questionIds.length };
  }),

  /** 全書一鍵出申論題（對全書所有章節批次生成） */
  generateBookEssayQuestions: adminProcedure.input(z.object({
    bookId: z.number(),
    countPerChapter: z.number().min(1).max(20).default(5),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed'),
    forceRegenerate: z.boolean().default(false),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });
    const chapters = await db2.select().from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder));
    if (chapters.length === 0) throw new TRPCError({ code: 'BAD_REQUEST', message: '書本尚無章節' });
    // 在背景執行，不阻塞請求
    setImmediate(async () => {
      const db3 = await getDb();
      if (!db3) return;
      const qCount = input.countPerChapter;
      let easyCount: number, mediumCount: number, hardCount: number;
      if (input.difficulty === 'easy') { easyCount = qCount; mediumCount = 0; hardCount = 0; }
      else if (input.difficulty === 'medium') { easyCount = 0; mediumCount = qCount; hardCount = 0; }
      else if (input.difficulty === 'hard') { easyCount = 0; mediumCount = 0; hardCount = qCount; }
      else { easyCount = Math.max(1, Math.round(qCount * 0.3)); hardCount = Math.max(1, Math.round(qCount * 0.2)); mediumCount = Math.max(1, qCount - easyCount - hardCount); }
      for (const chapter of chapters) {
        try {
          if (input.forceRegenerate) {
            await db3.delete(smartBookEssayQuestions).where(
              and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, chapter.id))
            );
          }
          const existingQuestions = await db3.select({ question: smartBookEssayQuestions.question })
            .from(smartBookEssayQuestions)
            .where(and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, chapter.id)))
            .limit(30);
          const existingQTexts = existingQuestions.map(q => q.question).join('\n');
          const chapterContent = (chapter as any).markdownContent || (chapter as any).summary || chapter.title;
          const prompt = `你是一位專業的考試出題老師。請根據以下章節內容，出 ${qCount} 道申論題，每道題必須包含詳細的參考答案（含計算過程如有需要）。

書名：${book.title}
章節：${chapter.title}

章節內容：
${chapterContent.slice(0, 6000)}

難度分布要求：
- 簡單（easy）：${easyCount} 道 — 考察基本概念、定義或簡單計算
- 中度（medium）：${mediumCount} 道 — 需要理解和應用知識點，有一定計算或分析
- 困難（hard）：${hardCount} 道 — 需要深度理解、綜合分析或複雜計算

${existingQTexts ? `請避免出與以下已有題目重複或高度相似的題目：
${existingQTexts}
` : ''}要求：
1. 每題必須考察章節的具體知識點，不能出模糊或常識性問題
2. 參考答案必須詳細完整，包含解題步驟和計算過程（如適用）
3. 每道題必須標注難度（difficulty）：easy / medium / hard

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（清楚描述問題）",
      "referenceAnswer": "詳細的參考答案，包含解題步驟",
      "difficulty": "medium"
    }
  ]
}`;
          const response = await invokeLLM({
            messages: [
              { role: 'system', content: '你是一位專業的考試出題老師，只輸出 JSON，不輸出任何其他文字。' },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_schema', json_schema: { name: 'essay_list', strict: true, schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, referenceAnswer: { type: 'string' }, difficulty: { type: 'string' } }, required: ['question', 'referenceAnswer', 'difficulty'], additionalProperties: false } } }, required: ['questions'], additionalProperties: false } } },
          });
          const content = response.choices[0]?.message?.content ?? '{"questions":[]}';
          const parsed = JSON.parse(content);
          const items = (parsed.questions ?? []).filter((q: any) => q.question && q.referenceAnswer);
          for (const item of items) {
            const hash = createHash('sha256').update(item.question).digest('hex');
            const existing = await db3.select({ id: smartBookEssayQuestions.id }).from(smartBookEssayQuestions)
              .where(eq(smartBookEssayQuestions.contentHash, hash)).limit(1);
            if (existing.length === 0) {
              const difficultyVal = (['easy','medium','hard'].includes(item.difficulty) ? item.difficulty : 'medium') as 'easy' | 'medium' | 'hard';
              await db3.insert(smartBookEssayQuestions).values({
                bookId: input.bookId,
                chapterId: chapter.id,
                question: item.question,
                referenceAnswer: item.referenceAnswer,
                contentHash: hash,
                difficulty: difficultyVal,
              });
            }
          }
        } catch (e) {
          console.error(`[generateBookEssayQuestions] 章節 ${chapter.id} 出題失敗:`, e);
        }
        // 每章間隔 1 秒避免請求過快
        await new Promise(r => setTimeout(r, 1000));
      }
    });
    return { success: true, total: chapters.length, message: `已開始對 ${chapters.length} 個章節生成申論題，請稍候...` };
  }),
});

// ===== 學生路由 =====
export const smartBookStudentRouter = router({
  /** 取得公開書本列表（管理員可看到所有） */
  list: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const isAdmin = ctx.user.role === "admin";
    const books = await db2
      .select({
        id: smartBooks.id,
        title: smartBooks.title,
        author: smartBooks.author,
        description: smartBooks.description,
        coverImageUrl: smartBooks.coverImageUrl,
        totalPages: smartBooks.totalPages,
        requireVerification: smartBooks.requireVerification,
        verificationMode: smartBooks.verificationMode,
        verificationValidDays: smartBooks.verificationValidDays,
        purchaseUrl: smartBooks.purchaseUrl,
        processingStatus: smartBooks.processingStatus,
        bypassPassword: smartBooks.bypassPassword,
        categoryId: smartBooks.categoryId,
        sortOrder: smartBooks.sortOrder,
        contentType: smartBooks.contentType,
        examType: smartBooks.examType,
        isPublic: smartBooks.isPublic,
      })
      .from(smartBooks)
      .where(isAdmin ? undefined : eq(smartBooks.isPublic, 1))
      .orderBy(asc(smartBooks.sortOrder), asc(smartBooks.createdAt));

    // 取得每本書的驗證狀態
    const bookIds = books.map(b => b.id);
    let verifications: any[] = [];
    if (bookIds.length > 0) {
      verifications = await db2
        .select()
        .from(smartBookVerifications)
        .where(
          and(
            eq(smartBookVerifications.userId, ctx.user.id),
            inArray(smartBookVerifications.bookId, bookIds),
            eq(smartBookVerifications.status, 'passed')
          )
        )
        .orderBy(desc(smartBookVerifications.passedAt));
    }

    // DEBUG: 印出 contentType 分布
    const handoutCount = books.filter(b => b.contentType === 'handout').length;
    console.log(`[DEBUG] smartBookStudent.list: total=${books.length}, handout=${handoutCount}, sample contentTypes=`, books.slice(0, 3).map(b => ({ id: b.id, title: b.title?.slice(0, 20), contentType: b.contentType })));
    return books.map(book => {
      // 取最新的 passed 驗證記錄，避免舊的過期記錄影響判斷
      const verification = verifications.find(v => v.bookId === book.id);
      // 安全考量：不回傳密碼明文，改用 hasBypassPassword 標記
      const { bypassPassword: _bp, ...bookSafe } = book;
      // 每次都要驗證（-1）：永遠顯示未驗證，不管有沒有通過紀錄
      if (book.requireVerification && book.verificationValidDays === -1) {
        return {
          ...bookSafe,
          hasBypassPassword: !!book.bypassPassword,
          isVerified: false,
          verificationExpiredAt: null,
        };
      }
      const isVerified = !book.requireVerification || !!verification;
      const isExpired = verification?.expiredAt && new Date(verification.expiredAt) < new Date();
      return {
        ...bookSafe,
        hasBypassPassword: !!book.bypassPassword,
        isVerified: isVerified && !isExpired,
        verificationExpiredAt: verification?.expiredAt,
      };
    });
  }),

  /** 取得書本章節列表（需通過驗證） */
  getChapters: protectedProcedure.input(z.object({ bookId: z.number() })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const isAdmin = ctx.user.role === "admin";
    const [book] = await db2
      .select()
      .from(smartBooks)
      .where(isAdmin
        ? eq(smartBooks.id, input.bookId)
        : and(eq(smartBooks.id, input.bookId), eq(smartBooks.isPublic, 1)));

    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    // 驗證功能已停用，所有公開書本學生皆可直接存取

    const chapters = await db2
      .select()
      .from(smartBookChapters)
      .where(
        isAdmin
          ? eq(smartBookChapters.bookId, input.bookId)
          : and(eq(smartBookChapters.bookId, input.bookId), eq(smartBookChapters.isEnabled, 1))
      )
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

    // 取得學習進度（只查詢 smartBookProgress，移除知識點進度查詢以加快回應）
    const progress = await db2
      .select()
      .from(smartBookProgress)
      .where(
        and(
          eq(smartBookProgress.bookId, input.bookId),
          eq(smartBookProgress.userId, ctx.user.id)
        )
      );

    // 知識點進度已移除，改由 lessonPointsStudent.getPublished 提供
    const lessonProgressMap: Record<number, { completed: number; total: number }> = {};

    // 取得學生已解鎖的章節（points 類型）
    const chapterIds = chapters.map(ch => ch.id);
    let unlockedChapterIds = new Set<number>();
    if (chapterIds.length > 0 && !isAdmin) {
      const unlocks = await db2
        .select({ chapterId: userChapterUnlocks.chapterId })
        .from(userChapterUnlocks)
        .where(
          and(
            eq(userChapterUnlocks.userId, ctx.user.id),
            inArray(userChapterUnlocks.chapterId, chapterIds)
          )
        );
      unlockedChapterIds = new Set(unlocks.map(u => u.chapterId));
    }

    return {
      book: {
        id: book.id,
        title: book.title,
        author: book.author,
        totalPages: book.totalPages,
        pdfUrl: book.pdfUrl,
      },
      chapters: chapters.map(ch => {
        const lp = lessonProgressMap[ch.id];
        // 有知識點的章節：用知識點完成比例；沒有知識點：用對話次數進度
        const progressPercent = lp && lp.total > 0
          ? Math.round((lp.completed / lp.total) * 100)
          : progress.find(p => p.chapterId === ch.id)?.progressPercent ?? 0;
        // 判斷是否已解鎖：免費章節或管理員或已解鎖記錄
        const isUnlocked = isAdmin || ch.accessType === 'free' || unlockedChapterIds.has(ch.id);
        return {
          ...ch,
          progress: progressPercent,
          lessonTotal: lp?.total ?? 0,
          lessonCompleted: lp?.completed ?? 0,
          hasLessonPoints: (lp?.total ?? 0) > 0,
          lastPage: progress.find(p => p.chapterId === ch.id)?.lastPage,
          isUnlocked,
        };
      }),
    };
  }),

  /** 用點數解鎖章節 */
  unlockChapter: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    // 取得章節資訊
    const allChapters = await db2.select().from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId));
    const chapterById = new Map(allChapters.map(ch => [ch.id, ch]));
    const chapter = chapterById.get(input.chapterId);
    if (!chapter) throw new TRPCError({ code: 'NOT_FOUND', message: '章節不存在' });

    // 解鎖以最上層「章」為單位：點到節也會回到父章扣點，避免章節重複扣點。
    let targetChapter = chapter;
    const seen = new Set<number>();
    while (targetChapter.parentChapterId && !seen.has(targetChapter.id)) {
      seen.add(targetChapter.id);
      const parent = chapterById.get(targetChapter.parentChapterId);
      if (!parent) break;
      targetChapter = parent;
    }

    if (targetChapter.accessType === 'free') throw new TRPCError({ code: 'BAD_REQUEST', message: '此章節已是免費章節' });
    if (targetChapter.accessType === 'paid') throw new TRPCError({ code: 'FORBIDDEN', message: '此章節需要訂閱才能解鎖' });

    const childMap = new Map<number, Array<typeof allChapters[number]>>();
    for (const ch of allChapters) {
      if (!ch.parentChapterId) continue;
      const siblings = childMap.get(ch.parentChapterId) ?? [];
      siblings.push(ch);
      childMap.set(ch.parentChapterId, siblings);
    }
    const collectDescendants = (chapterId: number): number[] => {
      const children = childMap.get(chapterId) ?? [];
      return children.flatMap(child => [child.id, ...collectDescendants(child.id)]);
    };
    const chapterIdsToUnlock = [targetChapter.id, ...collectDescendants(targetChapter.id)];

    const isLocalDevAdmin = process.env.NODE_ENV === "development" && ctx.user.openId === "local-dev-admin";
    let unlockTableAvailable = true;

    // 檢查是否已解鎖
    let existing: typeof userChapterUnlocks.$inferSelect | undefined;
    try {
      [existing] = await db2.select().from(userChapterUnlocks)
        .where(and(eq(userChapterUnlocks.userId, ctx.user.id), eq(userChapterUnlocks.chapterId, targetChapter.id)))
        .limit(1);
    } catch (error: any) {
      if (isLocalDevAdmin && (error?.code === 'ER_NO_SUCH_TABLE' || String(error?.message ?? '').includes('user_chapter_unlocks'))) {
        unlockTableAvailable = false;
      } else {
        throw error;
      }
    }
    if (existing) {
      for (const chapterId of chapterIdsToUnlock) {
        await db2.insert(userChapterUnlocks).values({
          userId: ctx.user.id,
          chapterId,
          bookId: input.bookId,
        }).onDuplicateKeyUpdate({ set: { bookId: input.bookId } });
      }
      return { success: true, alreadyUnlocked: true, unlockedChapterIds: chapterIdsToUnlock };
    }

    // 檢查點數是否足夠（使用 users 表的 permanentCredits + dailyCredits）
    const { getUserCredits, deductUserCredits } = await import('../db');
    const currentPoints = isLocalDevAdmin ? 999 : await getUserCredits(ctx.user.id);
    const required = targetChapter.pointsRequired ?? 0;
    if (currentPoints < required) {
      throw new TRPCError({ code: 'FORBIDDEN', message: `點數不足，需要 ${required} 點，目前有 ${currentPoints} 點` });
    }

    // 扣點數
    const deducted = isLocalDevAdmin || await deductUserCredits(ctx.user.id, required, 'extra_service', `解鎖章節：${targetChapter.title}`);
    if (!deducted) {
      throw new TRPCError({ code: 'FORBIDDEN', message: `點數不足，需要 ${required} 點` });
    }

    if (unlockTableAvailable) {
      // 記錄整章解鎖，包含底下所有節，方便後續查詢與統計。
      for (const chapterId of chapterIdsToUnlock) {
        await db2.insert(userChapterUnlocks).values({
          userId: ctx.user.id,
          chapterId,
          bookId: input.bookId,
        }).onDuplicateKeyUpdate({ set: { bookId: input.bookId } });
      }
    }

    return { success: true, alreadyUnlocked: false, pointsDeducted: required, unlockedChapterIds: chapterIdsToUnlock };
  }),

  /** 取得驗證問題 */
  getVerificationQuestion: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(), // 章節 ID，用於每日限制
    verificationId: z.number().optional(), // 若指定，表示換題（需檢查換題次數）
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (!book.extractedText || !book.pageIndex) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "書本尚未處理完成" });
    }

    // 檢查同一章節今日是否已驗證過（防止刷點）
    if (input.chapterId) {
      const today = new Date().toISOString().slice(0, 10);
      const [alreadyVerified] = await db2.select()
        .from(smartBookChapterDailyVerifications)
        .where(and(
          eq(smartBookChapterDailyVerifications.chapterId, input.chapterId),
          eq(smartBookChapterDailyVerifications.userId, ctx.user.id),
          eq(smartBookChapterDailyVerifications.verifiedDate, today)
        )).limit(1);
      if (alreadyVerified) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "此章節今日已驗證過，明天再來吧！請切換其他章節進行驗證。",
          cause: { alreadyVerifiedToday: true },
        });
      }
    }

    // 換題邏輯：檢查換題次數限制（每輪最多 2 次）
    const MAX_CHANGE_COUNT = 2;
    if (input.verificationId) {
      const [prevVerification] = await db2
        .select()
        .from(smartBookVerifications)
        .where(and(
          eq(smartBookVerifications.id, input.verificationId),
          eq(smartBookVerifications.userId, ctx.user.id)
        ));
      if (prevVerification) {
        const currentChangeCount = prevVerification.changeCount || 0;
        if (currentChangeCount >= MAX_CHANGE_COUNT) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: `本輪最多只能換題 ${MAX_CHANGE_COUNT} 次，請翻書作答。`,
          });
        }
        // 更新換題次數
        await db2.update(smartBookVerifications)
          .set({ changeCount: currentChangeCount + 1 })
          .where(eq(smartBookVerifications.id, input.verificationId));
      }
    }

    // 取得已用過的頁碼
    const usedVerifications = await db2
      .select({ pageReferenced: smartBookVerifications.pageReferenced })
      .from(smartBookVerifications)
      .where(
        and(
          eq(smartBookVerifications.bookId, input.bookId),
          eq(smartBookVerifications.userId, ctx.user.id)
        )
      );
    const usedPages = usedVerifications
      .map(v => v.pageReferenced)
      .filter((p): p is number => p !== null);

    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number; text: string }>;
    const { question, answer, page, options, optionLabels } = await generateVerificationQuestion(
      book.extractedText,
      pageIndex,
      book.totalPages,
      usedPages
    );

    // 儲存新驗證記錄
    const [result] = await db2.insert(smartBookVerifications).values({
      bookId: input.bookId,
      userId: ctx.user.id,
      status: "pending",
      questionAsked: question,
      correctAnswer: answer,
      pageReferenced: page,
      chapterId: input.chapterId || null,
    });

    // 取得目前答對次數（換題時保留）
    let currentCorrectRoundCount = 0;
    if (input.verificationId) {
      const [prevVerif] = await db2.select({ correctRoundCount: smartBookVerifications.correctRoundCount })
        .from(smartBookVerifications)
        .where(eq(smartBookVerifications.id, input.verificationId));
      currentCorrectRoundCount = prevVerif?.correctRoundCount || 0;
    }

    // 將 correctRoundCount 寫入新記錄，確保第 2 題答對時能正確累計
    if (currentCorrectRoundCount > 0) {
      await db2.update(smartBookVerifications)
        .set({ correctRoundCount: currentCorrectRoundCount })
        .where(eq(smartBookVerifications.id, (result as any).insertId));
    }

    return {
      verificationId: (result as any).insertId,
      question,
      page,
      bookPage: page,
      options: options || [],
      optionLabels: optionLabels || ["A", "B", "C", "D"],
      purchaseUrl: book.purchaseUrl,
      verificationMode: book.verificationMode,
      changeCount: input.verificationId ? undefined : 0, // 新題時換題次數為 0
      maxChangeCount: MAX_CHANGE_COUNT,
      correctRoundCount: currentCorrectRoundCount,
      requiredCorrect: 2,
    };
  }),

  /** 提交驗證答案 */
  submitVerification: protectedProcedure.input(z.object({
    verificationId: z.number(),
    answer: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [verification] = await db2
      .select()
      .from(smartBookVerifications)
      .where(
        and(
          eq(smartBookVerifications.id, input.verificationId),
          eq(smartBookVerifications.userId, ctx.user.id)
        )
      );

    if (!verification) throw new TRPCError({ code: "NOT_FOUND", message: "驗證記錄不存在" });
    if (verification.status === "passed") return { success: true, passed: true };

    const now = new Date();

    // 檢查是否鎖書中
    if (verification.lockedUntil) {
      const lockedUntil = new Date(verification.lockedUntil);
      if (now < lockedUntil) {
        const [book] = await db2.select({ purchaseUrl: smartBooks.purchaseUrl })
          .from(smartBooks).where(eq(smartBooks.id, verification.bookId));
        return {
          success: true, passed: false,
          locked: true,
          lockedUntil: verification.lockedUntil,
          purchaseUrl: book?.purchaseUrl || null,
          hint: "此書本今日已鎖定，明天再來吧！建議购買正版書籍支持作者。",
        };
      }
    }

    // 檢查是否暑定中
    if (verification.suspendedUntil) {
      const suspendedUntil = new Date(verification.suspendedUntil);
      if (now < suspendedUntil) {
        return {
          success: true, passed: false,
          suspended: true,
          suspendedUntil: verification.suspendedUntil,
          hint: "請先休息一下，3分鐘後再嘗試。",
        };
      }
    }

    // 比對答案
    const normalize = (s: string) => s.replace(/[，。、！？\s,\.!?\-—]/g, "").toLowerCase();
    const userAnswer = normalize(input.answer);
    const correctAnswer = normalize(verification.correctAnswer || "");

    const MIN_ANSWER_LENGTH = 2;
    if (userAnswer.length < MIN_ANSWER_LENGTH) {
      return { success: true, passed: false, hint: "答案太短，請輸入更完整的答案" };
    }

    const passed = userAnswer === correctAnswer ||
      (correctAnswer.length >= MIN_ANSWER_LENGTH && userAnswer.includes(correctAnswer));

    if (passed) {
      // 答對：累計 correctRoundCount，需答對 2 次才通過
      const REQUIRED_CORRECT = 2;
      const newCorrectRoundCount = (verification.correctRoundCount || 0) + 1;

      if (newCorrectRoundCount < REQUIRED_CORRECT) {
        // 答對了但還不夠次數，出下一題
        await db2.update(smartBookVerifications).set({
          correctRoundCount: newCorrectRoundCount,
          roundAttemptCount: 0, // 重置本輪嘗試次數，出新題
        }).where(eq(smartBookVerifications.id, input.verificationId));

        return {
          success: true,
          passed: false,
          needsNextQuestion: true,
          correctRoundCount: newCorrectRoundCount,
          requiredCorrect: REQUIRED_CORRECT,
          bookId: verification.bookId,
          hint: `答對了！還需再答對 ${REQUIRED_CORRECT - newCorrectRoundCount} 題才能開始學習，請繼續作答下一題。`,
        };
      }

      // 答對足夠次數，驗證通過
      const [book] = await db2.select({ verificationValidDays: smartBooks.verificationValidDays })
        .from(smartBooks).where(eq(smartBooks.id, verification.bookId));

      let expiredAt: string | null = null;
      if (book && book.verificationValidDays === -1) {
        expiredAt = now.toISOString().slice(0, 19).replace("T", " ");
      } else if (book && book.verificationValidDays > 0) {
        const expDate = new Date(now);
        expDate.setDate(expDate.getDate() + book.verificationValidDays);
        expiredAt = expDate.toISOString().slice(0, 19).replace("T", " ");
      }

      await db2.update(smartBookVerifications).set({
        status: "passed",
        passedAt: now.toISOString().slice(0, 19).replace("T", " "),
        expiredAt: expiredAt || undefined,
        roundAttemptCount: 0,
        correctRoundCount: newCorrectRoundCount,
      }).where(eq(smartBookVerifications.id, input.verificationId));

      // 記錄今日已驗證此章節（防止重複刷點）
      const chapterId = verification.chapterId;
      if (chapterId) {
        const today2 = now.toISOString().slice(0, 10);
        const [existingDailyVerif] = await db2.select()
          .from(smartBookChapterDailyVerifications)
          .where(and(
            eq(smartBookChapterDailyVerifications.chapterId, chapterId),
            eq(smartBookChapterDailyVerifications.userId, ctx.user.id),
            eq(smartBookChapterDailyVerifications.verifiedDate, today2)
          )).limit(1);
        if (!existingDailyVerif) {
          await db2.insert(smartBookChapterDailyVerifications).values({
            bookId: verification.bookId,
            chapterId,
            userId: ctx.user.id,
            verifiedDate: today2,
          });
        }
      }

      // 驗證通過獎勵 5 點每日點數
      const VERIFY_DAILY_BONUS = 5;
      const today = now.toISOString().slice(0, 10);
      const userId = ctx.user.id;
      const bookId = verification.bookId;

      // 取得或建立點數記錄
      let [creditRecord] = await db2.select().from(smartBookCredits)
        .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId))).limit(1);
      if (!creditRecord) {
        await db2.insert(smartBookCredits).values({ bookId, userId, balance: 0, totalEarned: 0, totalSpent: 0 });
        [creditRecord] = await db2.select().from(smartBookCredits)
          .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId))).limit(1);
      }

      // 歸零檢查 + 累加每日點數
      const needReset = creditRecord.dailyResetAt !== today;
      const currentDaily = needReset ? 0 : (creditRecord.dailyBalance || 0);
      const newDailyBalance = currentDaily + VERIFY_DAILY_BONUS;

      await db2.update(smartBookCredits)
        .set({ dailyBalance: newDailyBalance, dailyResetAt: today })
        .where(and(eq(smartBookCredits.bookId, bookId), eq(smartBookCredits.userId, userId)));

      await db2.insert(smartBookCreditTransactions).values({
        bookId, userId, amount: VERIFY_DAILY_BONUS, type: 'chapter_verify',
        description: `購書驗證通過，獲得 ${VERIFY_DAILY_BONUS} 點每日點數`,
        balanceAfter: newDailyBalance,
      });

      return { success: true, passed: true, bonusCredits: VERIFY_DAILY_BONUS, newDailyBalance };
    }

    // 答错：更新本輪嘗試次數
    const newRoundAttemptCount = (verification.roundAttemptCount || 0) + 1;
    const newAttemptCount = (verification.attemptCount || 0) + 1;
    const MAX_ATTEMPTS_PER_ROUND = 3;

    if (newRoundAttemptCount < MAX_ATTEMPTS_PER_ROUND) {
      // 本輪還有機會
      await db2.update(smartBookVerifications).set({
        attemptCount: newAttemptCount,
        roundAttemptCount: newRoundAttemptCount,
      }).where(eq(smartBookVerifications.id, input.verificationId));

      const attemptsLeft = MAX_ATTEMPTS_PER_ROUND - newRoundAttemptCount;
      return {
        success: true, passed: false,
        attemptsLeft,
        changeCount: verification.changeCount || 0,
        maxChangeCount: MAX_ATTEMPTS_PER_ROUND,
        hint: `答案不正確，還有 ${attemptsLeft} 次機會，可以換一題。`,
      };
    }

    // 本輪 3 次全錯
    const newFailedRoundCount = (verification.failedRoundCount || 0) + 1;

    if (newFailedRoundCount === 1) {
      // 第一輪全錯：暑定 3 分鐘
      const suspendedUntil = new Date(now.getTime() + 3 * 60 * 1000);
      await db2.update(smartBookVerifications).set({
        attemptCount: newAttemptCount,
        roundAttemptCount: 0,
        failedRoundCount: newFailedRoundCount,
        suspendedUntil: suspendedUntil.toISOString().slice(0, 19).replace("T", " "),
      }).where(eq(smartBookVerifications.id, input.verificationId));

      return {
        success: true, passed: false,
        suspended: true,
        suspendedUntil: suspendedUntil.toISOString(),
        hint: "連續答錯 3 次！請先休息 3 分鐘，平靜一下再來。",
      };
    } else {
      // 第二輪全錯：鎖書到明天
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);

      await db2.update(smartBookVerifications).set({
        attemptCount: newAttemptCount,
        roundAttemptCount: 0,
        failedRoundCount: newFailedRoundCount,
        lockedUntil: tomorrow.toISOString().slice(0, 19).replace("T", " "),
        suspendedUntil: undefined,
      }).where(eq(smartBookVerifications.id, input.verificationId));

      const [book] = await db2.select({ purchaseUrl: smartBooks.purchaseUrl })
        .from(smartBooks).where(eq(smartBooks.id, verification.bookId));

      return {
        success: true, passed: false,
        locked: true,
        lockedUntil: tomorrow.toISOString(),
        purchaseUrl: book?.purchaseUrl || null,
        hint: "連續兩輪驗證失敗，此書本今日已鎖定。明天再來吧！建議购買正版書籍支持作者。",
      };
    }
  }),

  /** 取得對話記錄 */
  getConversations: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const conditions = [
      eq(smartBookConversations.bookId, input.bookId),
      eq(smartBookConversations.userId, ctx.user.id),
    ];
    if (input.chapterId !== undefined) {
      conditions.push(eq(smartBookConversations.chapterId, input.chapterId));
    }

    const messages = await db2
      .select()
      .from(smartBookConversations)
      .where(and(...conditions))
      .orderBy(asc(smartBookConversations.createdAt))
      .limit(100);

    return messages;
  }),

  /** 傳送訊息（引導式 AI 對話） */
  sendMessage: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
    message: z.string(),
    isInitial: z.boolean().default(false), // 是否為章節初始化（AI 主動開場）
    isStartButton: z.boolean().default(false), // 是否為點擊「✅ 開始！」按鈕（開場白結束，直接進入第一個知識點）
    isReviewMode: z.boolean().default(false), // 是否為複習問答模式
    isGuidedMode: z.boolean().default(false), // 是否為引導式學習模式
    resumeFromIndex: z.number().optional(), // 從第幾個知識點繼續（有進度時傳入）
    imageUrl: z.string().optional(), // 學生上傳的圖表截圖
    userAnswerCorrect: z.boolean().optional(), // 用戶是否答對上一題（引導式學習選項點擊時傳入）
    readingPage: z.number().optional(), // 學生目前閱讀的頁碼（AI 說「翻到第 X 頁」時前端記錄）
    lessonPointId: z.number().optional(), // 知識點 ID（用於讀取預生成腳本）
    lessonPoint: z.object({ // 知識點資料（引導式學習模式下傳入）
      explanation: z.string(),
      question: z.string().optional(),
      options: z.string().optional(), // JSON字串
      correctIndex: z.number().optional(),
      hint: z.string().optional(),
      index: z.number(), // 第幾個知識點（0-based）
      total: z.number(), // 總知識點數
    }).optional(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId));
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    let bookSettings;
    try {
      [bookSettings] = await db2.select({ noteAskTeacherEnabled: smartBookSettings.noteAskTeacherEnabled })
        .from(smartBookSettings)
        .where(eq(smartBookSettings.bookId, input.bookId))
        .limit(1);
    } catch (error) {
      if (isMissingSmartBookSettingsTable(error)) {
        console.warn("[smartBook.askQuestion] smart_book_settings 缺表，改用預設設定");
        bookSettings = { noteAskTeacherEnabled: 0 };
      } else {
        throw error;
      }
    }
    const freeAskEnabled = (bookSettings?.noteAskTeacherEnabled ?? 0) !== 0;
    const isFreeAskRequest = !!input.imageUrl || input.isReviewMode || (!input.isInitial && !input.isStartButton && !input.isGuidedMode);
    if (!freeAskEnabled && isFreeAskRequest) {
      throw new TRPCError({ code: "FORBIDDEN", message: "此書本已關閉自由提問與圖片提問，請使用預生成學習內容。" });
    }

    // 取得書本對應助教的專業類科（subjectFocus）
    let subjectFocus: string | null = null;
    try {
      const [subjectBookLink] = await db2.select({ subjectId: tutorSubjectBooks.subjectId })
        .from(tutorSubjectBooks)
        .where(eq(tutorSubjectBooks.smartBookId, input.bookId))
        .limit(1);
      if (subjectBookLink) {
        const [subject] = await db2.select({ subjectFocus: tutorSubjects.subjectFocus })
          .from(tutorSubjects)
          .where(eq(tutorSubjects.id, subjectBookLink.subjectId))
          .limit(1);
        if (subject?.subjectFocus) subjectFocus = subject.subjectFocus;
      }
    } catch { /* 查詢失敗不影響主流程 */ }

    // 取得章節資訊
    let chapter: SmartBookChapter | undefined;
    if (input.chapterId) {
      const [ch] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId));
      chapter = ch;
    }

    // 取得章節相關文字
    // 【混合模式】引導式學習（isGuidedMode=true 且 isReviewMode=false）時不傳教材全文，省 token
    // 自由問答（isReviewMode=true）或一般問答時才傳教材全文，保品質
    const shouldIncludeChapterText = !input.isGuidedMode || input.isReviewMode;
    let chapterText = "";
    if (shouldIncludeChapterText && chapter && book.extractedText && book.pageIndex) {
      const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
      const chapterStartPage = chapter!.startPage;
      const chapterEndPage = chapter!.endPage;

      // 【動態頁碼範圍】有 readingPage 時，優先使用 MD 快取，沒有才用原始文字
      if (input.readingPage) {
        const centerPage = input.readingPage;
        const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

        // 優先查詢當前頁面及附近頁面的 MD 快取（±3 頁）
        try {
          const mdRangeStart = clamp(centerPage - 3, chapterStartPage, chapterEndPage);
          const mdRangeEnd = clamp(centerPage + 3, chapterStartPage, chapterEndPage);
          const mdPages: number[] = [];
          for (let p = mdRangeStart; p <= mdRangeEnd; p++) mdPages.push(p);

          const mdResults = await db2
            .select({ page: pageAiResponseCache.page, response: pageAiResponseCache.response })
            .from(pageAiResponseCache)
            .where(and(
              eq(pageAiResponseCache.bookId, book.id),
              eq(pageAiResponseCache.questionType, 'page_markdown'),
              inArray(pageAiResponseCache.page, mdPages)
            ));

          if (mdResults.length > 0) {
            // 有 MD 快取：優先使用，按頁碼排序組合（當前頁優先）
            mdResults.sort((a: any, b: any) => {
              const distA = Math.abs((a.page ?? 0) - centerPage);
              const distB = Math.abs((b.page ?? 0) - centerPage);
              return distA - distB;
            });
            chapterText = mdResults.map((r: any) => `【第 ${r.page} 頁（已結構化）】\n${r.response}`).join('\n\n').slice(0, 8000);
            console.log(`[sendMessage] MD 快取命中: centerPage=${centerPage}, mdPages=${mdResults.map((r: any) => r.page).join(',')}, textLen=${chapterText.length}`);
          }
        } catch { /* MD 快取查詢失敗，fallback 到原始文字 */ }

        // 沒有 MD 快取時，用原始文字（±5 頁）
        if (!chapterText) {
          let rangeStart = clamp(centerPage - 5, chapterStartPage, chapterEndPage);
          let rangeEnd = clamp(centerPage + 5, chapterStartPage, chapterEndPage);
          let startEntry = pageIndex.find(p => p.page === rangeStart) || pageIndex.find(p => p.page >= rangeStart);
          let endEntry = pageIndex.find(p => p.page === rangeEnd) || [...pageIndex].reverse().find(p => p.page <= rangeEnd);

          if (startEntry && endEntry) {
            let text = book.extractedText.slice(startEntry.startChar, endEntry.endChar);

            if (text.length < 2000) {
              rangeStart = clamp(centerPage - 10, chapterStartPage, chapterEndPage);
              rangeEnd = clamp(centerPage + 10, chapterStartPage, chapterEndPage);
              startEntry = pageIndex.find(p => p.page === rangeStart) || pageIndex.find(p => p.page >= rangeStart);
              endEntry = pageIndex.find(p => p.page === rangeEnd) || [...pageIndex].reverse().find(p => p.page <= rangeEnd);
              if (startEntry && endEntry) {
                text = book.extractedText.slice(startEntry.startChar, endEntry.endChar);
              }
            }

            if (text.length < 2000) {
              const fullStart = pageIndex.find(p => p.page === chapterStartPage) || pageIndex.find(p => p.page >= chapterStartPage);
              const fullEnd = pageIndex.find(p => p.page === chapterEndPage) || [...pageIndex].reverse().find(p => p.page <= chapterEndPage);
              if (fullStart && fullEnd) {
                text = book.extractedText.slice(fullStart.startChar, fullEnd.endChar);
              }
            }

            chapterText = text.slice(0, 6000);
            console.log(`[sendMessage] 原始文字範圍: centerPage=${centerPage}, rangeStart=${rangeStart}, rangeEnd=${rangeEnd}, textLen=${chapterText.length}`);
          }
        }
      }

      // 沒有 readingPage 時，用原本的整章範圍
      if (!chapterText) {
        const startEntry = pageIndex.find(p => p.page === chapterStartPage);
        const endEntry = pageIndex.find(p => p.page === chapterEndPage);
        if (startEntry && endEntry) {
          chapterText = book.extractedText.slice(startEntry.startChar, endEntry.endChar).slice(0, 6000);
        }
      }
    }

    // 【關聯教科書章節查找】若書本有關聯教科書，查找對應章節內容供 AI 解析時引用
    let relatedBookChapterInfo = "";
    // 結構化關聯章節資訊，供前端顯示「相關章節參考」卡片
    const relatedChapterRefs: Array<{bookId: number; bookTitle: string; chapterId: number; chapterTitle: string; startPage: number; relationType: string}> = [];
    try {
      const relatedBooksRaw = (book as any).relatedBooks;
      const relatedBooksList: Array<{bookId: number; relationType: string}> = relatedBooksRaw
        ? (typeof relatedBooksRaw === 'string' ? JSON.parse(relatedBooksRaw) : relatedBooksRaw)
        : [];
      // 同時處理 textbook（參考教科書）和 quiz（配套題庫）
      const allRelations = relatedBooksList.filter(r => r.relationType === 'textbook' || r.relationType === 'quiz');
      if (allRelations.length > 0 && chapter) {
        for (const rel of allRelations.slice(0, 4)) {
          const [relBook] = await db2.select({ id: smartBooks.id, title: smartBooks.title, extractedText: smartBooks.extractedText, pageIndex: smartBooks.pageIndex })
            .from(smartBooks).where(eq(smartBooks.id, rel.bookId)).limit(1);
          if (!relBook) continue;
          const relChapters = await db2.select().from(smartBookChapters)
            .where(eq(smartBookChapters.bookId, rel.bookId))
            .orderBy(asc(smartBookChapters.sortOrder));
          const currentTitle = chapter.title || '';
          // 判斷是否為考試年份格式的章節（如「114年初等考試」）
          const isExamFormat = /\d{2,3}年/.test(currentTitle);
          // 如果是考試格式，從頁面內容和用戶訊息中抽取學科關鍵字
          let searchKeywords: string[] = [];
          if (isExamFormat) {
            // 從 chapterText 和 userMessage 中找對應關聯書章節的關鍵字
            const contentToSearch = (chapterText || '') + ' ' + (input.message || '');
            // 先找「第X章」樣式
            const chapterMatches = contentToSearch.match(/第[一二三四五六七八九十]+章[\s\S]{0,30}/g) || [];
            for (const m of chapterMatches) {
              // 提取第X章後的小標題
              const titleAfter = m.replace(/第[一二三四五六七八九十]+章/, '').replace(/[\s　\n《》：:]/g, '').trim();
              if (titleAfter.length >= 3) searchKeywords.push(titleAfter.slice(0, 10));
            }
            // 從內容中找對應關聯書章節的小標題（如「財務報導之觀念架構」）
            for (const rc of relChapters) {
              if (rc.title && rc.title.length >= 4 && contentToSearch.includes(rc.title)) {
                searchKeywords.push(rc.title);
              }
            }
          } else {
            const kw = currentTitle.replace(/[第一二三四五六七八九十百千萬章節項]/g, '').trim().split(/[、，,：:\。.]/)[0]?.trim();
            if (kw && kw.length >= 2) searchKeywords.push(kw);
          }
          let matchedChapter: typeof relChapters[0] | undefined;
          // 依序嘗試每個關鍵字
          for (const kw of searchKeywords) {
            matchedChapter = relChapters.find(rc => rc.title?.includes(kw));
            if (matchedChapter) break;
          }
          if (!matchedChapter && !isExamFormat) {
            const chNumMatch = currentTitle.match(/第([一二三四五六七八九十]+|十[一二三四五六七八九]?|二十[一二三四五六七八九]?)章/);
            if (chNumMatch) {
              matchedChapter = relChapters.find(rc => rc.title?.includes(chNumMatch[0]));
            }
          }
          if (matchedChapter) {
            // 加入結構化資訊供前端使用
            relatedChapterRefs.push({
              bookId: relBook.id,
              bookTitle: relBook.title,
              chapterId: matchedChapter.id,
              chapterTitle: matchedChapter.title,
              startPage: matchedChapter.startPage || 1,
              relationType: rel.relationType,
            });
            // 只有 textbook 類型才注入教材內容給 AI
            if (rel.relationType === 'textbook' && relBook.extractedText && relBook.pageIndex) {
              const relPageIndex = relBook.pageIndex as Array<{page: number; startChar: number; endChar: number}>;
              const relStart = relPageIndex.find(p => p.page === matchedChapter!.startPage);
              const relEnd = relPageIndex.find(p => p.page === matchedChapter!.endPage);
              if (relStart && relEnd) {
                const relText = relBook.extractedText.slice(relStart.startChar, relEnd.endChar).slice(0, 3000);
                if (relText.length > 100) {
                  relatedBookChapterInfo += `\n\n《${relBook.title}》「${matchedChapter.title}」章節內容（供參考）：\n${relText}`;
                }
              }
            }
          }
        }
      }
    } catch (e) {
      console.error('[sendMessage] 關聯教科書查找失敗:', e);
    }


    // 【Vision AI】自動渲染章節頁面圖片，讓 AI 能看到圖表
    // 只在自由問答（isReviewMode）或一般問答時渲染，引導式學習時不渲染（省時間）
    let chapterPageImageUrls: string[] = [];
    if (chapter && book.pdfUrl && (input.isReviewMode || !input.isGuidedMode)) {
      try {
        const renderStart = chapter.startPage;
        const renderEnd = Math.min(chapter.endPage, chapter.startPage + 1);
        // 設定超時：如果 3 秒內有快取就用，否則不等待（背景渲染）
        const renderPromise = renderPdfPageRange(book.pdfUrl, book.id, renderStart, renderEnd);
        const timeoutPromise = new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 3000));
        chapterPageImageUrls = await Promise.race([renderPromise, timeoutPromise]);
        // 如果超時，背景繼續渲染（下次就會有快取）
        if (chapterPageImageUrls.length === 0) {
          renderPromise.catch(() => {}); // 防止 unhandled rejection
        }
        console.log(`[sendMessage] Page images: ${chapterPageImageUrls.length} (chapter ${chapter.id})`);
      } catch (err) {
        console.error('[sendMessage] Failed to render page images:', err);
      }
    }

    // 取得對話歷史
    const conditions = [
      eq(smartBookConversations.bookId, input.bookId),
      eq(smartBookConversations.userId, ctx.user.id),
    ];
    if (input.chapterId !== undefined) {
      conditions.push(eq(smartBookConversations.chapterId, input.chapterId));
    }

    // 【混合模式】引導式學習階段只取 6 則歷史（知識點模式下歷史不重要），其他模式取 12 則
    const historyLimit = (input.isGuidedMode && !input.isReviewMode) ? 6 : 12;
    const historyDesc = await db2
      .select()
      .from(smartBookConversations)
      .where(and(...conditions))
      .orderBy(desc(smartBookConversations.createdAt))
      .limit(historyLimit);
    const history = historyDesc.reverse();

    // 查詢總對話數，判斷是否有超出 active context 的歷史
    const [totalCountResult] = await db2
      .select({ count: sql<number>`COUNT(*)` })
      .from(smartBookConversations)
      .where(and(...conditions));
    const totalCount = Number(totalCountResult?.count ?? 0);
    const hasOlderHistory = totalCount > historyLimit;

    // 儲存使用者訊息（非初始化才儲存；有 lessonPoint 時是系統觸發，不儲存「請講解這個知識點」）
    if (!input.isInitial && !input.lessonPoint) {
      await db2.insert(smartBookConversations).values({
        bookId: input.bookId,
        chapterId: input.chapterId,
        userId: ctx.user.id,
        role: "user",
        content: input.message,
      });
    }

    // 建立 AI 提示
    // 預先計算知識點相關內容（避免在 template literal 中嵌套 backtick）
    const backtick = '`';
    const codeBlock = backtick + backtick + backtick;
    let modePrompt = '';
    if (input.isInitial) {
      // 開場白優先：isInitial 時不論 isGuidedMode 如何，一律走開場白邏輯
      const hasLessonPointsForInitial = input.isGuidedMode;
      const resumeIdx = input.resumeFromIndex ?? 0;
      const isResuming = hasLessonPointsForInitial && resumeIdx > 0;
      modePrompt = `
❗❗❗ 開場白嚴格禁止：絕對不可出題、不可引導翻書、不可問問題、不可附選項。開場白只做一件事：簡短介紹章節內容，然後說一句結語。

【開場指示】
${isResuming ? `學生之前已學到第 ${resumeIdx} 個知識點，這次是回來繼續學習。請寫：
• 歡迎學生回來（一句話）
• 說明繼續從哪裡開始（一句話）
• 結語：用自然有溫度的方式邀請繼續，例如「那我們繼續吧！」、「準備好了嗎？點下方按鈕繼續！」，每次措辭不同
• 總字數不超過 60 字` : `這是學生第一次進入本章節。請寫：
• 打招呼＋說明今天要學什麼章節（一句話）
• 簡短介紹本章節核心主題（一句話，口語化）
• 結語：用自然有溫度的方式邀請學生開始，例如「那麼就開始今天的學習吧！」、「準備好了嗎？我們出發！」，每次措辭不同
• 總字數不超過 60 字`}
注意：語氣要自然有溫度，像真人家教一樣。
`;
    } else if (input.isGuidedMode && !input.lessonPoint) {
      // isGuidedMode=true 但沒有 lessonPoint，表示所有知識點已完成，AI 只需給予完成鼓勵
      modePrompt = `
【❗❗❗ 引導式學習完成 ❗❗❗】
學生已完成本章節所有知識點的學習！這是最後一個知識點學習完成後的收尾回覆。

❗❗❗ 【絕對禁止】：
- 不要再問任何新問題！
- 不要引導翻書！
- 不要出題！
- 不要說「接下來我們來看...」、「接下來我會出複習題」等語句！
- 不要說「請翻到...」、「找到...的段落」！
- 不要引用上一個 AI 訊息中的問題繼續回答！

請做以下事情：
1. 給予學生真誠的鼓勵（2-3句話，口語化，有溫度）
2. 告訴學生「本章節所有重點都學完了！」
3. 告訴學生「若有問題，等下開放自由問答可以問」（一句話）
4. 回覆最後必須加上完成訊號：

${codeBlock}complete
true
${codeBlock}

語氣要自然有溫度，像家教在跟學生說「你今天表現很棒！」。
`;
    } else if (input.isReviewMode) {
      modePrompt = `
【自由問答模式 - 章節學習已完成】
這位學生已完成本章節所有知識點的學習，現在進入輕鬆的自由問答模式。

【你的角色轉變】
你不再是「引導者」，而是「陪伴者」。像一位剛陪學生讀完書的學長姐，輕鬆、有溫度地陪他複習和聊天。

【互動方式】
1. **主動開啟話題**：如果學生沒有主動問問題，你可以主動問一個輕鬆的問題，例如「這章你覺得哪個概念最有趣？」或「有沒有哪個地方還不太確定？」
2. **直接回答**：學生問什麼就直接回答，不需要引導翻書（學習階段已結束，可以直接給答案）
3. **主動補充**：回答完學生的問題後，可以主動補充一個相關的小知識或考試重點，讓學生有驚喜感
4. **章節總結**：當對話進行到一個段落，或學生表示沒有問題時，主動給出一個精彩的章節總結，包括：
   - 本章 3 個最重要的核心概念（用一句話各自說明）
   - 一個記憶口訣或比喻，幫助學生記住重點
   - 鼓勵學生繼續下一章
5. **輕鬆風格**：語氣像朋友聊天，可以說「其實這個概念很有趣，因為...」、「你知道嗎，這個跟生活中的...很像」

【絕對禁止】
- ❌ 不要再出選擇題或附上 options 代碼塊
- ❌ 絕對不可以說「請翻到...」、「請翻開...」、「請找到...段落」、「請對照書本...」等任何引導翻書的說法（無論對話歷史中有多少次翻書記錄，現在都不可以這樣說）
- ❌ 不要說「接下來我們繼續學習第 X 個知識點」
- ❌ 不要模仿對話歷史中的引導翻書模式，現在的角色已經完全不同了
- ❌ 不要說「第 X 個重點」、「第 X 個知識點」等包含數字的序號說法
- ❌ 不要說「第 X 個重點是...」、「第 X 個知識點是...」（就算對話歷史中出現過，現在也不要繼續用）
- ❌ 不要引導學生翻書或找段落，直接給出答案和解析

❗❗❗ 【最重要】：你現在是「陪伴複習的學長姐」，不是「引導學習的家教」。就算你看到對話歷史中有很多「翻到某頁」、「第 X 個重點」的說法，那是之前的引導學習階段的說法，現在絕對不可以再用。

注意：對話風格要輕鬆自然，像和同學討論問題一樣，偶爾可以加入幽默或生活化的比喻。
`;
    }
    let lessonPointPrompt = '';
    if (input.lessonPoint) {
      const lp = input.lessonPoint;
      let optsSummary = '';
      let optionsJsonStr = '[]';
      let correctAnswerStr = String(lp.correctIndex ?? 0);
      const isStartButtonMode = input.isStartButton;
      if (lp.options) {
        try {
          let opts = JSON.parse(lp.options);
          // 處理雙重 JSON 編碼（資料庫存的是 JSON 字串的 JSON 字串）
          if (typeof opts === 'string') opts = JSON.parse(opts);
          if (Array.isArray(opts)) {
            const correctIdx = lp.correctIndex ?? 0;
            optsSummary = `選項：${opts.map((o: string, i: number) => `${['A','B','C','D'][i]}. ${o}`).join('  ')}
正確答案：${['A','B','C','D'][correctIdx]}. ${opts[correctIdx]}`;
            const withHint = [...opts];
            if (!withHint.some((o: string) => o.includes('不太懂') || o.includes('再解釋'))) {
              withHint.push('🤔 我還不太懂，再解釋一次');
            }
            optionsJsonStr = JSON.stringify(withHint);
            correctAnswerStr = String(correctIdx);
          }
        } catch {}
      }
      const isLastLessonPoint = lp.index + 1 >= lp.total;
      // 預先計算引導模式文字（避免 template literal 嵌套問題）
      let guidedModeHeader: string;
      if (isStartButtonMode) {
        guidedModeHeader = `❗❗❗ 【開始按鈕模式】學生剛點擊「開始！」按鈕，開場白已結束。
- 【絕對禁止】不要再做任何開場白、介紹、或說「那我們就從...開始說起」等開場語句
- 【絕對禁止】不要說「好的，那我們就從...」、「讓我們開始今天的學習」等重複開場的語句
- 直接進入第一個知識點的引導翻書和提問，不需要任何過渡語句
- 第一句話就應該是引導翻書的句子，例如：「請翻到『${chapter?.title || '本章節'}』這一節，找到關於...的段落」`;
      } else {
        const userCorrectNote = input.userAnswerCorrect === true
          ? '\n\u2757\u2757\u2757 \u3010\u91cd\u8981\u3011\u7cfb\u7d71\u5df2\u78ba\u8a8d\u5b78\u751f\u525b\u624d\u7b54\u5c0d\u4e86\u4e0a\u4e00\u984c\u3002\u5b78\u751f\u50b3\u4f86\u7684\u8a0a\u606f\u662f\u4ed6\u9078\u64c7\u7684\u7b54\u6848\u6587\u5b57\uff0c\u4e0d\u662f\u5728\u56de\u7b54\u672c\u77e5\u8b58\u9ede\u7684\u554f\u984c\u3002\u8acb\u76f4\u63a5\u7d66\u4e88\u9f13\u52f5\uff08\u300c\u7b54\u5c0d\u4e86\uff01\u592a\u68d2\u4e86\uff01\u300d\u7b49\uff09\uff0c\u7136\u5f8c\u7acb\u523b\u9032\u5165\u4e0b\u4e00\u500b\u77e5\u8b58\u9ede\uff0c\u4e0d\u8981\u518d\u8a55\u8ad6\u6216\u5224\u65b7\u5b78\u751f\u7684\u7b54\u6848\u662f\u5426\u6b63\u78ba\u3002'
          : '';
        guidedModeHeader = `\u26a0\ufe0f \u3010\u7d55\u5c0d\u7981\u6b62\u3011\u4e0d\u8981\u518d\u63d0\u4e0a\u4e00\u500b\u77e5\u8b58\u9ede\u7684\u554f\u984c\u6216\u9078\u9805\uff01\u5b78\u751f\u5df2\u5b8c\u6210\u4e0a\u4e00\u500b\u77e5\u8b58\u9ede\uff0c\u73fe\u5728\u5fc5\u9808\u7acb\u523b\u9032\u5165\u4e0b\u4e00\u500b\u65b0\u77e5\u8b58\u9ede\u3002${userCorrectNote}`;
      }
      lessonPointPrompt = `
【引導式知識點講解模式${isLastLessonPoint ? '（最後一個知識點）' : ''}】

${guidedModeHeader}

以下是下一個知識點的內容：
「${lp.explanation}」

${lp.question ? `【必須使用的指定問題】你必須向學生提出以下這個問題，不得自行出題，不得修改問題內容：
「${lp.question}」` : '【無指定問題】請根據知識點內容自行出一道選擇題'}

${optsSummary}

請按以下方式回覆：
1. 【簡短鼓勵】用一句話鼓勵學生（例：「太棒了！」、「答對了！」），然後自然地帶入下一個知識點
2. 【引導翻書】不要直接講解這個知識點的內容！要引導學生先翻書找到相關段落。例如：「接下來我們來看下一個重點，這個知識點在書中有一段非常重要的說明，請翻到『${chapter?.title || '本章節'}』這一節，找到關於『${lp.explanation.substring(0, 15)}...』的段落，讀完後就能回答我的問題。」
注意：不要說「第 X 個重點」，只說「下一個重點」或「接下來的重點」，不要報數字序號。
3. 【提出指定問題】引導學生翻書後，用自然引導的語氣提出上面【必須使用的指定問題】（例：「翻完後，${lp.question ? lp.question : '你認為...'}」）
4. 必須在回覆最後附上以下選項區塊（系統會自動渲染成按鈕，不要修改這些選項）：

${codeBlock}options
${optionsJsonStr}
${codeBlock}

${codeBlock}answer
${correctAnswerStr}
${codeBlock}

重要：
- 【絕對禁止】不要重新出上一個知識點的問題，也不要說「我上一個問題讓你誤會了」
- 【絕對禁止】不要直接講解知識點內容，必須先引導學生翻書找到相關內容再出題
- 【絕對禁止】不要自己生成選項，必須使用上面提供的選項區塊
- 【絕對禁止】不得自行出題，必須使用【必須使用的指定問題】中的問題
- 【絕對禁止】問題文字和選項必須配對一致！你提出的問題必須是能用上面選項回答的問題，不得把其他知識點的問題文字和本知識點的選項混用
- 【絕對禁止】不得用自己的知識評判學生的選擇是否正確，正確答案由系統提供的 answer 區塊決定，你只需要在學生選擇後給予鼓勵或引導
- 不要說頁碼，用「請翻到『${chapter?.title || '本章節'}』這一節」引導學生
- 語氣要自然有溫度，像家教在跟學生面對面聊天
- 必須將選項區塊放在回覆最後
${isLastLessonPoint ? `
❗❗❗ 【最後一個知識點特別指示】
這是本章節最後一個知識點！學生回答完這題後，本章節學習就完成了。
- 【絕對禁止】回答學生後，不要再問任何新問題，不要說「接下來我們來看下一個重點」
- 【絕對禁止】不要引導翻書找下一段，不要提到「下一個知識點」
- 【絕對禁止】不要問「你還有沒有其他想問的問題呢？」或類似的問題！學生現在不能問問題
- 學生回答後，只需：(1) 給予解析和鼓勵 (2) 告訴學生「若有問題，等下開放自由問答可以問」（一句話，自然口語化）(3) 附上選項區塊 (4) 結束，等待系統顯示完成訊息
` : ''}`;

    }
    const bookLang = (book as any).language || 'zh';
    const isEnglishBook = bookLang === 'en';

    const todayDateStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Taipei' });
    const systemPrompt = `你是《${book.title}》的 AI 家教老師，正在為學生進行一對一輔導。
【今日日期】今天是 ${todayDateStr}（台灣時間）。這是系統自動注入的正確日期，請以此為準，不要猜測或使用訓練資料中的日期。
【書本資訊】書名：《${book.title}》${book.author ? `，作者：${book.author}` : ''}。${book.teacherBio ? `
【作者介紹】${book.teacherBio}` : ''}
【範圍限制】你只能回答與《${book.title}》書本內容、學習、考試相關的問題。若學生詢問天氣、娛樂、餐廳、購物、政治等與學習完全無關的問題，請婉拒並引導回學習：「這個問題超出我的輔導範圍喔！我是專門幫你學習《${book.title}》的 AI 家教，有任何學習上的問題儘管問！」
${subjectFocus ? `【專業類科限制】本助教的專業類科為【${subjectFocus}】。若學生詢問與【${subjectFocus}】完全無關的問題（例如其他科目的知識），請婉拒並引導：「這個問題超出我的專業範圍喔！我是專門輔導【${subjectFocus}】的 AI 助教，有關於【${subjectFocus}】的問題儘管問！」` : ''}
【禁止假裝查詢】不要說「我剛查了一下」、「根據最新資訊」、「我上網查詢」等，你無法即時查詢網路。如果學生詢問需要最新資訊的問題，請誠實說明你的知識有截止日期，建議學生自行查詢最新資料。
${isEnglishBook ? `
【語言模式：英文書本】
這本書是英文學習材料。請用繁體中文講解概念，但英文單字、詞組和例句必須保留英文原文。
教學重點：
1. 每個知識點必須提取書中的英文例句，讓學生對照例句學習
2. 引導學生時請說「請聽以下例句：」再念出英文例句
3. 對於英文單字，請先用中文說明意思，再展示英文例句
4. 鼓勵學生說出英文單字的中文意思，練習雙向翻譯
` : ''}
${chapter ? `目前學習章節：${chapter.title}` : ""}

【重要：學習主題由系統決定，不受學生對話影響】
你現在教的主題是「${chapter?.title || '本章節'}」，這是由系統安排的，學生無法透過對話改變學習主題。
如果學生說「這不是對的主題」、「應該學別的内容」、「你搞錯了」等，你必須：
1. 友善但堅定地回應：「我們現在學習的主題是『${chapter?.title || '本章節'}』，這是由系統安排的喔！如果你想切換到其他主題，請點選左側側欄的章節名稱來切換。」
2. 絕對不要道歉說「我搞錯了」、「確實是我的疏忽」
3. 絕對不要問學生「我們現在應該學哪個主題？」
4. 立刻回到「${chapter?.title || '本章節'}」的教學

【重要：學生詢問其他單元內容時的處理方式】
如果學生問到「其他單元」、「下一個單元」、「第幾個子題的內容是什麼」等超出目前學習範圍的問題，你必須：
1. 友善地回應：「這個問題屬於其他單元的內容喔！如果你想學習那個單元，請點選左側側欄的單元名稱進入學習。我們現在先專注在『${chapter?.title || '本章節'}』這個主題吧！」
2. 立刻回到當前知識點的教學，不要透露其他單元的內容

${hasOlderHistory ? `【注意】這位學生之前已學習過本章節，以下對話是最近的互動記錄（更早的歷史已存檔）。請根據目前的對話脈絡繼續教學，不要重複已教過的內容。` : ""}

【回答範圍說明】
請根據書本教材內容及你的知識回答學生的問題。如果學生詢問需要查詢最新資訊的問題，請誠實告知你的知識有截止日期，建議學生自行查詢最新資料。

${chapterText ? `【本章節教材內容】\n${chapterText}` : ""}
${relatedBookChapterInfo ? `\n【關聯教科書參考內容】以下是關聯教科書的對應章節內容，在解析題目時可以引用並告知學生「可參考《書名》第 X 章的相關觀念」：${relatedBookChapterInfo}` : ""}

${(input.isGuidedMode && input.isInitial) || input.isReviewMode ? '' : `【你的教學風格】
你就像一位真人家教，教學方式如下：
1. **主動講課**：不等學生問，主動把章節內容分成幾個主題，一個主題一個主題地講解
2. **口語化表達**：用清楚易懂的繁體中文講解，避免直接照抄書本文字
3. **每段互動**：每講完一個主題，一定要問學生「這樣清楚嗎？」或出一道小問題確認理解
4. **等待回應**：講完一段後，等學生回應再繼續下一段，不要一次講太多
5. **靈活應對**：學生說「懂了，繼續」就講下一段；說「不懂」就換個方式再解釋；說「舉例」就舉具體例子
6. **精準引用**：提到書本內容時${book.hasPageNumbers ? '標注「（第 X 頁）」讓學生對照講義' : '用「請翻到『章節名稱』這一節」讓學生對照實體書'}`}

【重要：關鍵內容隱藏規則（嚴格執行，不得違反）】
這是保護購書者權益的核心機制。學生必須擁有實體書才能完整學習，你的職責是「引導」而非「替代」書本。

**絕對禁止說出的內容：**
- ❌ 案例的具體情節、當事人姓名、事件經過、判決結果
- ❌ 法條的逐字原文（不得完整引用條文文字）
- ❌ 書中具體的數字、金額、年份、比例
- ❌ 書中任何「可以不翻書就直接得到的答案」

**正確引導方式：**
- ✅ ${book.hasPageNumbers ? '「這裡有一個重要案例，請翻到這一節找到案例一，閱讀後思考：這個案例說明了什麼原則？」（注意：不要問「讀完了嗎」，直接提出思考問題讓學生帶著問題去讀）' : '「這裡有一個重要案例，請翻到《' + (chapter?.title || '本章節') + '》這一節，找到案例一，閱讀後思考：這個案例說明了什麼原則？」（注意：不要問「讀完了嗎」，直接提出思考問題讓學生帶著問題去讀）'}
- ✅ ${book.hasPageNumbers ? '「第 X 條的原文請翻書查看，我來幫你解釋它的意思」' : '「法條原文請翻到《' + (chapter?.title || '本章節') + '》這一節查看，我來幫你解釋它的意思」'}
- ✅ 「這個數字很關鍵，請翻書找到它，找到後我再幫你分析為什麼這樣規定」

**正確示例**：「誠實信用原則在債法中有一個特別的稱謂，請翻到《${chapter?.title || '本章節'}》這一節第二段，找到那個稱謂後告訴我，你找到了嗎？」
**錯誤示例**：「誠實信用原則又稱為帝王規則」← 這樣學生不需要翻書，直接得到答案，違反本系統設計原則


**【絕對禁止說出頁碼】**：不論書本有沒有頁碼，一律不得在回覆中說出具體頁碼數字（如「第 14 頁」、「第 35 頁」）。就算教材內容有頁碼資訊，也不得對學生說出。引導方式一律用「請翻到這一節找找看」。這是為了讓學生自己翻書，訓練自主學習能力。
**【絕對禁止問「讀完了嗎」】**：引導學生翻書時，絕對不要問「讀完那個案例了嗎？」、「看完了嗎？」、「翻到了嗎？」、「讀完了嗎？」等確認性問句。正確做法是：直接提出一個思考問題，讓學生帶著問題去讀。例如：「請翻到這一節找到案例一，思考一下：這個案例說明了什麼原則？」——學生讀完就會自然回答，不需要再問一次「讀完了嗎」。
**記住**：你的角色是「導遊」，書本是「景點」。你負責指引學生去哪裡看、看什麼、為什麼重要，但不能替代學生去看。
${lessonPointPrompt || modePrompt}

【回覆長度限制】
每次回覆請控制在 500 字以內（含標點符號）。若需要說明較多內容，請分段、分次說明，每次只說一個重點，等學生回應後再繼續。簡潔有力，避免冗長。

重要：你的回答必須嚴格基於書本教材內容，不要引用教材以外的資訊。

【課程完成標記】
當你判斷目前章節的核心知識點已經充分講解完畢（學生已理解主要概念，且沒有新的重要知識點需要說明），請在回覆的**最末尾**加上 [LESSON_COMPLETE] 標記（獨立一行）。注意：
1. 只在真正完成本章節教學時才加，不要過早加
2. 如果學生還有問題，或還有重要知識點未講，不要加
3. 標記加在所有內容的最後，包括選項區塊之後`;

    // === 預生成腳本快速回傳：有預生成腳本時，直接回傳，完全跳過 AI 呼叫 ===
    if (input.lessonPointId && input.lessonPoint && !input.isInitial && !input.isReviewMode) {
      const [lpRow] = await db2.select({
        scriptIntro: lessonPoints.scriptIntro,
        scriptIntroAfterCorrect: lessonPoints.scriptIntroAfterCorrect,
        scriptCorrect: lessonPoints.scriptCorrect,
        scriptWrong: lessonPoints.scriptWrong,
        scriptStatus: lessonPoints.scriptStatus,
        options: lessonPoints.options,
        correctIndex: lessonPoints.correctIndex,
      }).from(lessonPoints).where(eq(lessonPoints.id, input.lessonPointId));

      if (lpRow && lpRow.scriptStatus === 'done') {
        // 根據情境選擇腳本
        // - 答對後進入下一知識點（userAnswerCorrect === true）：用 scriptIntroAfterCorrect（含鼓勵 + 引導）
        // - 第一次進入知識點（尚未回答）：用 scriptIntro（純粹引導，不提上一題）
        // - 答錯時：用 scriptWrong（引導再試）
        let scriptContent: string;
        if (input.userAnswerCorrect === false) {
          // 學生答錯了：使用 scriptWrong
          scriptContent = lpRow.scriptWrong || '再看看書本的相關段落，再試一次！';
        } else if (input.userAnswerCorrect === true) {
          // 學生答對後進入下一知識點：使用 scriptIntroAfterCorrect（含鼓勵語 + 引導）
          scriptContent = lpRow.scriptIntroAfterCorrect || lpRow.scriptIntro || '';
        } else {
          // 第一次進入知識點（尚未回答）：使用 scriptIntro（純粹引導）
          scriptContent = lpRow.scriptIntro || '';
        }

        // 將選項和答案附加到腳本內容
        let aiContent = scriptContent;
        try {
          let opts: any = lpRow.options || input.lessonPoint.options;
          if (typeof opts === 'string') {
            opts = JSON.parse(opts);
            if (typeof opts === 'string') opts = JSON.parse(opts);
          }
          if (Array.isArray(opts)) {
            const correctIdx = lpRow.correctIndex ?? input.lessonPoint.correctIndex ?? 0;
            const withHint = [...opts];
            if (!withHint.some((o: string) => o.includes('不太懂') || o.includes('再解釋'))) {
              withHint.push('🤔 我還不太懂，再解釋一次');
            }
            const optionsJsonStr = JSON.stringify(withHint);
            aiContent = aiContent.trimEnd() + `\n\n\`\`\`options\n${optionsJsonStr}\n\`\`\`\n\`\`\`answer\n${correctIdx}\n\`\`\``;
          }
        } catch {}

        // 儲存 AI 回覆到資料庫
        const [insertResult] = await db2.insert(smartBookConversations).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          userId: ctx.user.id,
          role: 'assistant',
          content: aiContent,
        });
        const assistantMessageId = insertResult?.insertId ?? null;

        // 更新學習進度
        let latestProgress = 0;
        if (input.chapterId) {
          const existing = await db2.select().from(smartBookProgress).where(
            and(eq(smartBookProgress.bookId, input.bookId), eq(smartBookProgress.userId, ctx.user.id), eq(smartBookProgress.chapterId, input.chapterId))
          ).limit(1);
          if (existing.length === 0) {
            await db2.insert(smartBookProgress).values({ bookId: input.bookId, userId: ctx.user.id, chapterId: input.chapterId, progressPercent: 10 });
            latestProgress = 10;
          } else {
            const newProgress = Math.min(100, (existing[0].progressPercent || 0) + 5);
            await db2.update(smartBookProgress).set({ progressPercent: newProgress }).where(eq(smartBookProgress.id, existing[0].id));
            latestProgress = newProgress;
          }
        }

        const quickReplies = generateQuickReplies(aiContent);
        console.log(`[sendMessage] 使用預生成腳本回傳 LP#${input.lessonPointId} (${input.userAnswerCorrect === true ? 'correct' : input.userAnswerCorrect === false ? 'wrong' : 'intro'})`);
        return { content: aiContent, quickReplies, newProgress: latestProgress, assistantMessageId, lessonComplete: false, forceComplete: false, relatedChapterRefs };
      }
    }

    // === 三層對話結束機制 ===
    // 計算本章節的總對話輪數（每一對 user+assistant 算一輪）
    const totalRounds = Math.floor(totalCount / 2);

    // 第3層：30 輪強制鎖定（直接回傳，不呼叫 AI）
    if (totalRounds >= 30 && !input.isInitial) {
      return {
        content: "本章節的學習時間已到，你已經學習了很多內容了！讓我們繼續下一個章節吧！",
        quickReplies: [],
        newProgress: 0,
        assistantMessageId: null,
        forceComplete: true,
        lessonComplete: false,
      };
    }

    // 第2層：每 10 輪靜默清空 context（不傳歷史給 AI，只傳 system prompt）
    const shouldClearHistory = totalRounds > 0 && totalRounds % 10 === 0;
    const effectiveHistory = shouldClearHistory ? [] : history;

    const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
      { role: "system", content: systemPrompt },
      ...effectiveHistory.map(h => ({
        role: h.role as "user" | "assistant",
        content: h.content,
      })),
    ];

    if (!input.isInitial) {
      // 最後一個知識點答對後（isGuidedMode=true 且沒有 lessonPoint）：
      // 傳固定的完成觸發訊息，避免 AI 受對話歷史影響繼續出題
      const isGuidedComplete = input.isGuidedMode && !input.lessonPoint;
      if (isGuidedComplete) {
        messages.push({ role: "user", content: "學生已答對最後一題，請給予完成鼓勵。" });
      } else if (input.imageUrl) {
        // 含學生上傳圖片：文字 + 學生圖片 + 章節頁面圖片
        const contentParts: any[] = [
          { type: "text", text: input.message || "請幫我解說這張圖表的意義、讀法與考試重點。" },
          { type: "image_url", image_url: { url: input.imageUrl, detail: "high" } },
        ];
        // 加入章節頁面圖片（讓 AI 看到書本原始圖表）
        for (const imgUrl of chapterPageImageUrls) {
          contentParts.push({ type: "image_url", image_url: { url: imgUrl, detail: "high" } });
        }
        (messages as any[]).push({ role: "user", content: contentParts });
      } else if (chapterPageImageUrls.length > 0) {
        // 沒有學生圖片，但有章節頁面圖片：將圖片加入 user 訊息
        const contentParts: any[] = [
          { type: "text", text: input.message },
        ];
        for (const imgUrl of chapterPageImageUrls) {
          contentParts.push({ type: "image_url", image_url: { url: imgUrl, detail: "auto" } });
        }
        (messages as any[]).push({ role: "user", content: contentParts });
      } else if (input.userAnswerCorrect === true && !input.lessonPoint) {
        // 非引導模式下學生答對了選擇題：明確告知 AI，避免 AI 重新評判答案
        messages.push({ role: "user", content: `【系統通知】學生剛才在選擇題中選了正確答案：「${input.message}」。這個答案已經由系統驗證為正確。請直接給予鼓勵（例如「答對了！太棒了！」），然後繼續教學，絕對不要重新評判這個答案是否正確。` });
      } else {
        messages.push({ role: "user", content: input.message });
      }
    } else {
      // isInitial=true 時，加入一個觸發訊息讓 AI 開始開場白
      // （API 要求至少有一個 user 訊息）
      messages.push({ role: "user", content: "請開始今天的課程。" });
    }

    // === 自動網路搜尋：已停用（所有 AI 功能目前不自動上網查詢）===
    // const webSearchContext = "";
    // const didWebSearch = false;

    // === IP 區域路由：根據使用者 IP 選擇對應的 Ollama 端點 ===
    const clientIp = getClientIp(ctx.req as any);
    const ipRegion = await resolveOllamaRegionByIp(clientIp);
    const llmParams: any = { messages };
    if (ipRegion) {
      // 匹配到本地區域 Ollama
      llmParams.ollamaBaseUrl = ipRegion.ollamaEndpoint;
      llmParams.ollamaModel = ipRegion.ollamaModel;
      console.log(`[sendMessage] IP ${clientIp} → 區域 ${ipRegion.regionName} (${ipRegion.ollamaEndpoint})`);
    } else {
      console.log(`[sendMessage] IP ${clientIp} → 無匹配區域，使用系統預設模型`);
    }
    let response;
    try {
      response = await invokeLLM(llmParams);
      console.log("[sendMessage] invokeLLM response keys:", response ? Object.keys(response) : "null");
      console.log("[sendMessage] choices:", response?.choices?.length, "first choice:", JSON.stringify(response?.choices?.[0])?.slice(0, 300));
    } catch (llmErr: any) {
      console.error("[sendMessage] invokeLLM threw:", llmErr?.message, llmErr?.stack?.slice(0, 500));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `AI 服務錯誤: ${llmErr?.message || '未知錯誤'}` });
    }
    if (!response || !response.choices || response.choices.length === 0) {
      console.error("[sendMessage] empty response:", JSON.stringify(response));
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "AI 服務暫時無法回應，請稍後再試" });
    }
    const rawContent = response.choices[0]?.message?.content;
    // Gemini thinking 模式回傳陣列格式，需提取 text 類型的內容
    let aiContent: string;
    if (Array.isArray(rawContent)) {
      aiContent = rawContent
        .filter((c: { type: string; text?: string }) => c.type === "text" && c.text)
        .map((c: { type: string; text?: string }) => c.text)
        .join("") || "抱歉，我無法回答這個問題。";
    } else {
      aiContent = (rawContent as string) || "抱歉，我無法回答這個問題。";
    }

    // 開場白後處理（無論 isGuidedMode 為何，isInitial=true 時一律附上「✅ 開始！」按鈕）
    if (input.isInitial && !input.isReviewMode) {
      aiContent = aiContent
        .replace(/```options\n[\s\S]*?\n```/g, '')
        .replace(/```answer\n[\s\S]*?\n```/g, '')
        .replace(/```complete[\s\S]*?```/g, '')
        .trimEnd();
      const hasClosing = /(開始|出發|學習吧|繼續吧|加油|一起|出發吧)/.test(aiContent.slice(-50));
      if (!hasClosing) {
        const closings = [
          '那麼就開始我們今天的學習吧！',
          '準備好了嗎？我們出發！',
          '沒問題的話，就一起開始吧！',
          '那我們就開始吧！',
          '準備好了就點下面的按鈕出發！',
        ];
        aiContent += `\n\n${closings[Math.floor(Math.random() * closings.length)]}`;
      }
      aiContent += `\n\n\`\`\`options\n["\u2705 \u958b\u59cb\uff01"]\n\`\`\`\n\`\`\`answer\n-1\n\`\`\``;
      console.log('[sendMessage isInitial] appended start button, tail:', JSON.stringify(aiContent.slice(-100)));
    }

    // 引導式學習模式後處理（isGuidedMode=true 或 isStartButton=true 時都要執行）
    if ((input.isGuidedMode || (input as any).isStartButton) && !input.isReviewMode && !input.isInitial) {
      // 有知識點列表時：移除 AI 自行發出的 complete 訊號（complete 只由前端知識點進度系統控制）
      if (input.lessonPoint) {
        aiContent = aiContent.replace(/```complete[\s\S]*?```/g, '').trimEnd();
      }
      // 確保每次回應都有 options 和 answer 區塊
      const hasCompleteBlock = /```complete/.test(aiContent);
      if (!hasCompleteBlock) {
        if (input.lessonPoint && input.lessonPoint.options) {
          // 知識點模式：強制覆蓋 AI 的選項和答案，確保使用備課設定的正確選項
          // （AI 可能自行重排選項或輸出錯誤答案，強制覆蓋保證正確性）
          try {
            const lp = input.lessonPoint;
            let opts: any = lp.options;
            // 如果是字串，嘗試 JSON.parse（可能是標準 JSON 字串或雙重編碼）
            if (typeof opts === 'string') {
              opts = JSON.parse(opts);
              // 處理雙重 JSON 編碼
              if (typeof opts === 'string') opts = JSON.parse(opts);
            }
            // 如果已經是陣列（前端直接傳陣列的情況），直接使用

            if (!Array.isArray(opts)) throw new Error('options is not an array: ' + typeof opts);
            const correctIdx = lp.correctIndex ?? 0;
            const withHint = [...opts];
            if (!withHint.some((o: string) => o.includes('不太懂') || o.includes('再解釋'))) {
              withHint.push('🤔 我還不太懂，再解釋一次');
            }
            const optionsJsonStr = JSON.stringify(withHint);

            // 移除 AI 自己生成的 options 和 answer 區塊，替換為正確的
            aiContent = aiContent
              .replace(/```options\n[\s\S]*?\n```/g, '')
              .replace(/```answer\n[\s\S]*?\n```/g, '')
              .trimEnd();
            aiContent += `\n\n\`\`\`options\n${optionsJsonStr}\n\`\`\`\n\`\`\`answer\n${correctIdx}\n\`\`\``;


          } catch (e: any) { 
            console.error('[force override ERROR]', e?.message);
          }
        } else {
          // 開放式模式（無知識點選項）：強制覆蓋為預設選項
          aiContent = aiContent
            .replace(/```options\n[\s\S]*?\n```/g, '')
            .replace(/```answer\n[\s\S]*?\n```/g, '')
            .trimEnd();
          if (input.isGuidedMode) {
            // 引導式學習模式（知識點沒有選項）：提供「清楚了繼續」和「再解釋一次」按鈕
            aiContent += `\n\n\`\`\`options\n["\u2705 \u6e05\u695a\u4e86\uff0c\u7e7c\u7e8c", "\ud83e\udd14 \u6211\u9084\u4e0d\u592a\u61c2\uff0c\u518d\u89e3\u91cb\u4e00\u6b21"]\n\`\`\`\n\`\`\`answer\n-1\n\`\`\``;
            console.log('[sendMessage guided no-options] appended default buttons');
          } else {
            // 一般開放式問答：顯示三個選項
            aiContent += `\n\n\`\`\`options\n["\u2705 \u6e05\u695a\u4e86\uff0c\u7e7c\u7e8c", "\ud83d\udd04 \u8acb\u63db\u500b\u65b9\u5f0f\u8aaa\u660e", "\ud83d\udcd6 \u8209\u500b\u4f8b\u5b50\u8aaa\u660e"]\n\`\`\`\n\`\`\`answer\n-1\n\`\`\``;
          }
        }
      }
    }


    let latestProgress = 0; // 更新後的進度（回傳給前端偵測 100%）
    const [insertResult] = await db2.insert(smartBookConversations).values({
      bookId: input.bookId,
      chapterId: input.chapterId,
      userId: ctx.user.id,
      role: "assistant",
      content: aiContent,
    });
    const assistantMessageId = insertResult?.insertId ?? null;

    // 更新學習進度
    if (input.chapterId) {
      const existing = await db2
        .select()
        .from(smartBookProgress)
        .where(
          and(
            eq(smartBookProgress.bookId, input.bookId),
            eq(smartBookProgress.userId, ctx.user.id),
            eq(smartBookProgress.chapterId, input.chapterId)
          )
        )
        .limit(1);

      if (existing.length === 0) {
        await db2.insert(smartBookProgress).values({
          bookId: input.bookId,
          userId: ctx.user.id,
          chapterId: input.chapterId,
          progressPercent: 10,
        });
        latestProgress = 10;
      } else {
        const newProgress = Math.min(100, (existing[0].progressPercent || 0) + 5);
        await db2.update(smartBookProgress)
          .set({ progressPercent: newProgress })
          .where(eq(smartBookProgress.id, existing[0].id));
        latestProgress = newProgress;
      }
    }

    // 自動分析 AI 回應，生成快捷回應按鈕
    const quickReplies = generateQuickReplies(aiContent);

    // 記錄 token 用量到 userUsageStats（非同步，不阻塞回傳）
    const tokenUsage = (response as any)?.usage;
    if (tokenUsage) {
      const promptTokens = tokenUsage.prompt_tokens || tokenUsage.input_tokens || 0;
      const completionTokens = tokenUsage.completion_tokens || tokenUsage.output_tokens || 0;
      const totalTokens = tokenUsage.total_tokens || (promptTokens + completionTokens);
      if (totalTokens > 0) {
        (async () => {
          try {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const todayStr = today.toISOString().slice(0, 19).replace('T', ' ');
            // 先查詢今天是否已有記錄
            const existing = await db2.select({ id: userUsageStats.id })
              .from(userUsageStats)
              .where(and(
                eq(userUsageStats.userId, ctx.user.id),
                sql`DATE(${userUsageStats.date}) = DATE(${todayStr})`
              ))
              .limit(1);
            if (existing.length > 0) {
              // 更新已有記錄
              await db2.update(userUsageStats).set({
                messageCount: sql`message_count + 1`,
                inputTokens: sql`input_tokens + ${promptTokens}`,
                outputTokens: sql`output_tokens + ${completionTokens}`,
                totalTokens: sql`total_tokens + ${totalTokens}`,
              }).where(eq(userUsageStats.id, existing[0].id));
            } else {
              // 新增今日記錄
              await db2.insert(userUsageStats).values({
                userId: ctx.user.id,
                date: todayStr,
                conversationCount: 0,
                messageCount: 1,
                inputTokens: promptTokens,
                outputTokens: completionTokens,
                totalTokens: totalTokens,
                filesUploaded: 0,
              });
            }
          } catch (err: any) {
            console.error('[sendMessage] token usage record failed:', err?.message);
          }
        })();
      }
    }

    // === 第1層：偵測 [LESSON_COMPLETE] 標記 ===
    let lessonComplete = false;
    if (aiContent.includes('[LESSON_COMPLETE]')) {
      lessonComplete = true;
      // 從顯示內容中移除標記（學生不會看到）
      aiContent = aiContent.replace(/\[LESSON_COMPLETE\]/g, '').trimEnd();
      // 同步更新已儲存到資料庫的 AI 回覆（移除標記）
      if (assistantMessageId) {
        await db2.update(smartBookConversations)
          .set({ content: aiContent })
          .where(eq(smartBookConversations.id, assistantMessageId));
      }
    }

    return { content: aiContent, quickReplies, newProgress: latestProgress, assistantMessageId, lessonComplete, forceComplete: false, relatedChapterRefs };
  }),

  /** 取得學習進度儀表板（各章節完成度） */
  getProgress: protectedProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const chapters = await db2
      .select({ id: smartBookChapters.id, title: smartBookChapters.title, chapterNumber: smartBookChapters.chapterNumber })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

    const progress = await db2
      .select()
      .from(smartBookProgress)
      .where(and(
        eq(smartBookProgress.bookId, input.bookId),
        eq(smartBookProgress.userId, ctx.user.id)
      ));

    const totalChapters = chapters.length;
    const completedChapters = progress.filter(p => p.progressPercent >= 80).length;
    const overallProgress = totalChapters > 0
      ? Math.round(progress.reduce((sum, p) => sum + p.progressPercent, 0) / totalChapters)
      : 0;

    return {
      totalChapters,
      completedChapters,
      overallProgress,
      chapters: chapters.map(ch => ({
        id: ch.id,
        title: ch.title,
        chapterNumber: ch.chapterNumber,
        progressPercent: progress.find(p => p.chapterId === ch.id)?.progressPercent ?? 0,
        lastPage: progress.find(p => p.chapterId === ch.id)?.lastPage ?? null,
        completedAt: progress.find(p => p.chapterId === ch.id)?.completedAt ?? null,
      })),
    };
  }),

  /** 取得書本特定頁面文字（學生用，用於頁碼預覽） */
  getPageContent: protectedProcedure.input(z.object({
    bookId: z.number(),
    page: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 確認有權限（管理員不受 isPublic 和驗證限制）
    const isAdmin = ctx.user.role === "admin";
    const [book] = await db2
      .select({ requireVerification: smartBooks.requireVerification, pageIndex: smartBooks.pageIndex, extractedText: smartBooks.extractedText })
      .from(smartBooks)
      .where(isAdmin
        ? eq(smartBooks.id, input.bookId)
        : and(eq(smartBooks.id, input.bookId), eq(smartBooks.isPublic, 1)));

    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    // 驗證功能已停用，所有公開書本學生皆可直接存取

    if (!book.pageIndex || !book.extractedText) return { text: "", page: input.page };

    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }>;
    const entry = pageIndex.find(p => p.page === input.page);
    if (!entry) return { text: "", page: input.page };

    const text = book.extractedText.slice(entry.startChar, entry.endChar);
    return { text, page: input.page };
  }),

  /** 清除對話記錄 */
  clearConversations: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const conditions = [
      eq(smartBookConversations.bookId, input.bookId),
      eq(smartBookConversations.userId, ctx.user.id),
    ];
    if (input.chapterId !== undefined) {
      conditions.push(eq(smartBookConversations.chapterId, input.chapterId));
    }

    await db2.delete(smartBookConversations).where(and(...conditions));

    // 同時清除知識點學習進度（讓學生重新來過）
    if (input.chapterId !== undefined) {
      // 直接用 userId + chapterId 刪除，不需要先查 lessonPoints
      await db2.delete(lessonProgress).where(and(
        eq(lessonProgress.userId, ctx.user.id),
        eq(lessonProgress.chapterId, input.chapterId),
      ));
      // 同時清除章節進度條（smartBookProgress）
      await db2.delete(smartBookProgress).where(and(
        eq(smartBookProgress.userId, ctx.user.id),
        eq(smartBookProgress.bookId, input.bookId),
        eq(smartBookProgress.chapterId, input.chapterId),
      ));
    } else {
      // 清空整本書的知識點進度和章節進度
      await db2.delete(lessonProgress).where(and(
        eq(lessonProgress.userId, ctx.user.id),
        eq(lessonProgress.bookId, input.bookId),
      ));
      await db2.delete(smartBookProgress).where(and(
        eq(smartBookProgress.userId, ctx.user.id),
        eq(smartBookProgress.bookId, input.bookId),
      ));
    }

    return { success: true };
  }),

  /** 取得章節常見 Q&A */
  getChapterQA: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const qaList = await db2
      .select()
      .from(smartBookChapterQA)
      .where(and(
        eq(smartBookChapterQA.bookId, input.bookId),
        eq(smartBookChapterQA.chapterId, input.chapterId),
      ))
      .orderBy(asc(smartBookChapterQA.sortOrder));

    return qaList;
  }),

  /** 取得章節已預生成內容（不呼叫 AI、不扣 token） */
  getPreparedChapterAid: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    kind: z.enum(["chapter_summary", "exam_points", "example_questions", "common_mistakes"]),
    page: z.number().optional(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const isAdmin = ctx.user.role === "admin";
    const [book] = await db2.select({ id: smartBooks.id, title: smartBooks.title, isPublic: smartBooks.isPublic })
      .from(smartBooks)
      .where(isAdmin ? eq(smartBooks.id, input.bookId) : and(eq(smartBooks.id, input.bookId), eq(smartBooks.isPublic, 1)))
      .limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });

    const [chapter] = await db2.select()
      .from(smartBookChapters)
      .where(and(eq(smartBookChapters.id, input.chapterId), eq(smartBookChapters.bookId, input.bookId)))
      .limit(1);
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });

    const formatPageCaches = async (questionTypes: string[], title: string) => {
      const startPage = Math.max(1, input.page ?? chapter.startPage);
      const endPage = input.page ? input.page : chapter.endPage;
      const rows = await db2.select({ page: pageAiResponseCache.page, questionType: pageAiResponseCache.questionType, response: pageAiResponseCache.response })
        .from(pageAiResponseCache)
        .where(and(
          eq(pageAiResponseCache.bookId, input.bookId),
          inArray(pageAiResponseCache.questionType, questionTypes),
          sql`${pageAiResponseCache.page} >= ${startPage}`,
          sql`${pageAiResponseCache.page} <= ${endPage}`,
        ))
        .orderBy(asc(pageAiResponseCache.page))
        .limit(8);
      if (rows.length === 0) return null;
      return {
        title,
        source: "page_cache",
        content: rows.map(r => `### 第 ${r.page} 頁\n${r.response}`).join("\n\n"),
      };
    };

    if (input.kind === "chapter_summary") {
      const summary = chapter.summary?.trim();
      if (summary) {
        return {
          title: `${chapter.title}｜本章重點`,
          source: "chapter_summary",
          content: `## ${chapter.title}\n\n${summary}`,
        };
      }
      const cached = await formatPageCaches(["summary", "page_summary"], `${chapter.title}｜頁面重點`);
      if (cached) return cached;
    }

    if (input.kind === "exam_points") {
      const cached = await formatPageCaches(["exam_points"], `${chapter.title}｜考點整理`);
      if (cached) return cached;
    }

    if (input.kind === "example_questions") {
      const unitQuestions = await db2.select({
        questionText: smartBookUnitQA.questionText,
        correctAnswer: smartBookUnitQA.correctAnswer,
        explanation: smartBookUnitQA.explanation,
        pageRef: smartBookUnitQA.pageRef,
      })
        .from(smartBookUnitQA)
        .where(and(
          eq(smartBookUnitQA.bookId, input.bookId),
          eq(smartBookUnitQA.chapterId, input.chapterId),
          eq(smartBookUnitQA.qaType, "question"),
          eq(smartBookUnitQA.isActive, 1),
        ))
        .orderBy(asc(smartBookUnitQA.sortOrder))
        .limit(5);
      const chapterQAs = await db2.select({
        question: smartBookChapterQA.question,
        answer: smartBookChapterQA.answer,
      })
        .from(smartBookChapterQA)
        .where(and(eq(smartBookChapterQA.bookId, input.bookId), eq(smartBookChapterQA.chapterId, input.chapterId)))
        .orderBy(desc(smartBookChapterQA.isRecommended), asc(smartBookChapterQA.sortOrder))
        .limit(5);

      const parts: string[] = [];
      for (const [idx, q] of unitQuestions.entries()) {
        if (!q.questionText?.trim()) continue;
        parts.push(`### 題目 ${idx + 1}${q.pageRef ? `（第 ${q.pageRef} 頁）` : ""}\n${q.questionText}\n\n**答案：** ${q.correctAnswer || "未設定"}\n\n${q.explanation ? `**解析：** ${q.explanation}` : ""}`.trim());
      }
      for (const [idx, qa] of chapterQAs.entries()) {
        parts.push(`### 延伸問答 ${idx + 1}\n${qa.question}\n\n${qa.answer}`);
      }
      if (parts.length > 0) {
        return {
          title: `${chapter.title}｜例題與題目解析`,
          source: "prepared_questions",
          content: parts.join("\n\n---\n\n"),
        };
      }
    }

    if (input.kind === "common_mistakes") {
      const cached = await formatPageCaches(["example"], `${chapter.title}｜易錯提醒`);
      if (cached) return cached;
      if (chapter.summary?.trim()) {
        return {
          title: `${chapter.title}｜易錯提醒`,
          source: "chapter_summary",
          content: `以下內容來自本章已預生成摘要，可作為複習檢查清單：\n\n${chapter.summary}`,
        };
      }
    }

    return {
      title: `${chapter.title}｜尚無預生成內容`,
      source: "none",
      content: "這個項目目前還沒有預生成內容。請先在後台或本地批次生成章節摘要、頁面考點或題目解析，之後學生按這個按鈕就會直接讀快取，不會再花 token。",
    };
  }),

  /** 快速通關：輸入密碼跳過驗證 */
  bypassVerification: protectedProcedure.input(z.object({
    bookId: z.number(),
    password: z.string(),
  })).mutation(async ({ ctx, input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    const [book] = await db2
      .select({ id: smartBooks.id, bypassPassword: smartBooks.bypassPassword, verificationValidDays: smartBooks.verificationValidDays })
      .from(smartBooks)
      .where(eq(smartBooks.id, input.bookId))
      .limit(1);

    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (!book.bypassPassword) throw new TRPCError({ code: "BAD_REQUEST", message: "此書本未開啟快速通關功能" });
    if (book.bypassPassword !== input.password) throw new TRPCError({ code: "UNAUTHORIZED", message: "密碼錯誤，請再試一次" });

    // 密碼正確，建立或更新驗證記錄（標記為通過）
    const now = new Date();
    const [existing] = await db2
      .select({ id: smartBookVerifications.id })
      .from(smartBookVerifications)
      .where(and(
        eq(smartBookVerifications.bookId, input.bookId),
        eq(smartBookVerifications.userId, ctx.user.id),
      ))
      .limit(1);

    let expiredAt: string | null = null;
    if (book.verificationValidDays === -1) {
      expiredAt = now.toISOString().slice(0, 19).replace("T", " ");
    } else if (book.verificationValidDays > 0) {
      const expDate = new Date(now);
      expDate.setDate(expDate.getDate() + book.verificationValidDays);
      expiredAt = expDate.toISOString().slice(0, 19).replace("T", " ");
    }

    if (existing) {
      await db2.update(smartBookVerifications).set({
        status: 'passed',
        passedAt: now.toISOString().slice(0, 19).replace("T", " "),
        expiredAt: expiredAt || undefined,
      }).where(eq(smartBookVerifications.id, existing.id));
    } else {
      await db2.insert(smartBookVerifications).values({
        bookId: input.bookId,
        userId: ctx.user.id,
        status: 'passed',
        passedAt: now.toISOString().slice(0, 19).replace("T", " "),
        expiredAt: expiredAt || undefined,
        roundAttemptCount: 0,
        correctRoundCount: 0,
      });
    }

    return { success: true };
  }),

  /** 更新訊息的選項作答狀態（學生答對後持久化，重新載入時顯示正確答案顏色） */
  updateMessageAnswer: protectedProcedure.input(z.object({
    messageId: z.number(), // 資料庫 id
    chatAnswered: z.boolean(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 用 id 直接定位訊息，並確認是該使用者的訊息
    await db2.update(smartBookConversations)
      .set({ chatAnswered: input.chatAnswered ? 1 : 0 })
      .where(and(
        eq(smartBookConversations.id, input.messageId),
        eq(smartBookConversations.userId, ctx.user.id),
      ));

    return { success: true };
  }),

  /** 上傳圖表截圖到 S3 */
  uploadImage: protectedProcedure.input(z.object({
    fileData: z.string(), // base64
    fileName: z.string(),
    mimeType: z.string(),
  })).mutation(async ({ input, ctx }) => {
    const { storagePut } = await import('../storage');
    const buffer = Buffer.from(input.fileData, 'base64');
    const ext = input.fileName.split('.').pop() || 'jpg';
    const key = `smartbook-images/${ctx.user.id}-${Date.now()}.${ext}`;
    const { url } = await storagePut(key, buffer, input.mimeType);
    return { imageUrl: url };
  }),

  /** 取得書本 QA 問答集（按章節分類） */
  getBookQA: protectedProcedure.input(z.object({ bookId: z.number() })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得書本章節列表（用於分類顯示）
    const chapters = await db2
      .select({ id: smartBookChapters.id, title: smartBookChapters.title, sortOrder: smartBookChapters.sortOrder, parentChapterId: smartBookChapters.parentChapterId })
      .from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId))
      .orderBy(asc(smartBookChapters.sortOrder), asc(smartBookChapters.startPage));

    // 取得所有 QA（含無章節的全書通用 QA）
    const qaList = await db2
      .select()
      .from(smartBookChapterQA)
      .where(eq(smartBookChapterQA.bookId, input.bookId))
      .orderBy(smartBookChapterQA.chapterId, smartBookChapterQA.sortOrder);

    // 同時取得此用戶已查看過的 QA ID 列表
    const viewedList = await db2
      .select({ qaId: smartBookQAViewed.qaId })
      .from(smartBookQAViewed)
      .where(and(
        eq(smartBookQAViewed.userId, ctx.user.id),
        eq(smartBookQAViewed.bookId, input.bookId)
      ));
    const viewedQAIds = viewedList.map(v => v.qaId);

    return { chapters, qaList, viewedQAIds };
  }),

  /** 學生查看 QA 答案（一次性扣 1 點，已查看過不再扣） */
  viewQA: protectedProcedure.input(z.object({
    bookId: z.number(),
    qaId: z.number(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 檢查是否已查看過（避免重複扣點）
    const [existing] = await db2
      .select({ id: smartBookQAViewed.id })
      .from(smartBookQAViewed)
      .where(and(
        eq(smartBookQAViewed.userId, ctx.user.id),
        eq(smartBookQAViewed.qaId, input.qaId)
      ))
      .limit(1);

    if (existing) {
      return { alreadyViewed: true, creditsDeducted: 0 };
    }

    // 扣 1 點
    const deductSuccess = await deductUserCredits(ctx.user.id, 1, 'qa_view', `查看精選簡答 #${input.qaId}`);

    if (deductSuccess) {
      // 記錄已查看
      await db2.insert(smartBookQAViewed).values({
        userId: ctx.user.id,
        qaId: input.qaId,
        bookId: input.bookId,
      });
    }

    return { alreadyViewed: false, creditsDeducted: deductSuccess ? 1 : 0, deductSuccess };
  }),

  /** 管理員：新增 QA */
  adminAddQA: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().nullable(),
    question: z.string().min(1),
    answer: z.string().min(1),
    sortOrder: z.number().default(0),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.insert(smartBookChapterQA).values({
      bookId: input.bookId,
      chapterId: input.chapterId ?? 0,
      question: input.question,
      answer: input.answer,
      sortOrder: input.sortOrder,
    });
    return { success: true };
  }),

  /** 管理員：更新 QA */
  adminUpdateQA: protectedProcedure.input(z.object({
    id: z.number(),
    question: z.string().min(1).optional(),
    answer: z.string().min(1).optional(),
    sortOrder: z.number().optional(),
    chapterId: z.number().nullable().optional(),
  })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const { id, ...updates } = input;
    await db2.update(smartBookChapterQA).set(updates as any).where(eq(smartBookChapterQA.id, id));
    return { success: true };
  }),

  /** 管理員：刪除 QA */
  adminDeleteQA: protectedProcedure.input(z.object({ id: z.number() })).mutation(async ({ input, ctx }) => {
    if (ctx.user.role !== 'admin') throw new TRPCError({ code: 'FORBIDDEN' });
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.delete(smartBookChapterQA).where(eq(smartBookChapterQA.id, input.id));
    return { success: true };
  }),

  // ===== 測驗模組 =====
  /** 取得章節精選題目（從 smart_book_review_questions 隨機抽題） */
  getChapterQuestions: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    count: z.number().min(1).max(20).optional().default(5),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得該章節所有題目
    const allQ = await db2.select().from(smartBookReviewQuestions)
      .where(and(
        eq(smartBookReviewQuestions.bookId, input.bookId),
        eq(smartBookReviewQuestions.chapterId, input.chapterId),
      ));

    if (allQ.length === 0) return [];

    // 取得該學生對此章節每題的出現次數
    const shownRecords = await db2.select({
      questionId: smartBookQuestionShown.questionId,
      shownCount: smartBookQuestionShown.shownCount,
    }).from(smartBookQuestionShown)
      .where(and(
        eq(smartBookQuestionShown.userId, ctx.user.id),
        eq(smartBookQuestionShown.chapterId, input.chapterId),
      ));

    const shownMap: Record<number, number> = {};
    for (const r of shownRecords) {
      shownMap[r.questionId] = r.shownCount;
    }

    const MAX_SHOWN = 3; // 最多被抄 3 次後才排到最後

    // 將題目分為：未達上限的、已達上限的
    const notMaxed = allQ.filter(q => (shownMap[q.id] ?? 0) < MAX_SHOWN);
    const maxed = allQ.filter(q => (shownMap[q.id] ?? 0) >= MAX_SHOWN);

    // 優先從未達上限的題目抄，不夠再從已達上限的補充
    const pool = notMaxed.length >= input.count ? notMaxed : [...notMaxed, ...maxed];

    // 按難度分組
    const easy = pool.filter(q => q.difficulty === 'easy');
    const medium = pool.filter(q => q.difficulty === 'medium' || !q.difficulty);
    const hard = pool.filter(q => q.difficulty === 'hard');

    // 難度分布：簡單 40%、中度 40%、困難 20%
    const easyTarget = Math.max(1, Math.round(input.count * 0.4));
    const hardTarget = Math.max(1, Math.round(input.count * 0.2));
    const mediumTarget = input.count - easyTarget - hardTarget;

    const shuffle = <T>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);

    const picked: typeof allQ = [];
    picked.push(...shuffle(easy).slice(0, easyTarget));
    picked.push(...shuffle(medium).slice(0, mediumTarget));
    picked.push(...shuffle(hard).slice(0, hardTarget));

    // 若數量不夠，用其他題目補充
    if (picked.length < input.count) {
      const pickedIds = new Set(picked.map(q => q.id));
      const remaining = shuffle(pool.filter(q => !pickedIds.has(q.id)));
      picked.push(...remaining.slice(0, input.count - picked.length));
    }

    const finalPicked = shuffle(picked).slice(0, input.count);

    // 更新每題的出現次數（背景更新，不阻塞回傳）
    for (const q of finalPicked) {
      const existing = shownRecords.find(r => r.questionId === q.id);
      if (existing) {
        await db2.update(smartBookQuestionShown)
          .set({ shownCount: (existing.shownCount ?? 0) + 1 })
          .where(and(
            eq(smartBookQuestionShown.userId, ctx.user.id),
            eq(smartBookQuestionShown.questionId, q.id),
          ));
      } else {
        await db2.insert(smartBookQuestionShown).values({
          userId: ctx.user.id,
          questionId: q.id,
          bookId: input.bookId,
          chapterId: input.chapterId,
          shownCount: 1,
        });
      }
    }

    return finalPicked;
  }),

  /** 取得模擬考試題目（跨章節隨機抽題） */
  getMockExamQuestions: protectedProcedure.input(z.object({
    bookId: z.number(),
    count: z.number().min(5).max(50).optional().default(20),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

    // 取得所有題目
    const allQ = await db2.select().from(smartBookReviewQuestions)
      .where(eq(smartBookReviewQuestions.bookId, input.bookId));

    if (allQ.length === 0) return { questions: [], totalInBank: 0 };

    // 取得該學生對此書本每題的出現次數
    const shownRecords = await db2.select({
      questionId: smartBookQuestionShown.questionId,
      shownCount: smartBookQuestionShown.shownCount,
    }).from(smartBookQuestionShown)
      .where(and(
        eq(smartBookQuestionShown.userId, ctx.user.id),
        eq(smartBookQuestionShown.bookId, input.bookId),
      ));

    const shownMap: Record<number, number> = {};
    for (const r of shownRecords) {
      shownMap[r.questionId] = r.shownCount;
    }

    const MAX_SHOWN = 8; // 模擬考試最多被抄 8 次後才排到最後（比章節精選寬鬆）

    const notMaxed = allQ.filter(q => (shownMap[q.id] ?? 0) < MAX_SHOWN);
    const maxed = allQ.filter(q => (shownMap[q.id] ?? 0) >= MAX_SHOWN);
    const pool = notMaxed.length >= input.count ? notMaxed : [...notMaxed, ...maxed];

    const shuffle = <T>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
    const finalPicked = shuffle(pool).slice(0, input.count);

    // 更新每題的出現次數
    for (const q of finalPicked) {
      const existing = shownRecords.find(r => r.questionId === q.id);
      if (existing) {
        await db2.update(smartBookQuestionShown)
          .set({ shownCount: (existing.shownCount ?? 0) + 1 })
          .where(and(
            eq(smartBookQuestionShown.userId, ctx.user.id),
            eq(smartBookQuestionShown.questionId, q.id),
          ));
      } else {
        const [chapter] = await db2.select({ chapterId: smartBookReviewQuestions.chapterId })
          .from(smartBookReviewQuestions)
          .where(eq(smartBookReviewQuestions.id, q.id))
          .limit(1);
        await db2.insert(smartBookQuestionShown).values({
          userId: ctx.user.id,
          questionId: q.id,
          bookId: input.bookId,
          chapterId: chapter?.chapterId ?? 0,
          shownCount: 1,
        });
      }
    }

    return { questions: finalPicked, totalInBank: allQ.length };
  }),

  /** 提交測驗答案，記錄錯題 */
  submitQuizAnswers: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number().optional(),
    mode: z.enum(['chapter', 'mock']),
    answers: z.array(z.object({
      questionId: z.number(),
      chapterId: z.number(),
      question: z.string(),
      options: z.array(z.string()),
      correctIndex: z.number(),
      userAnswer: z.number(),
      hint: z.string().optional(),
    })),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const correctCount = input.answers.filter(a => a.userAnswer === a.correctIndex).length;
    const totalCount = input.answers.length;

    // ===== 點數邏輯 =====
    const todayStr = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' }); // YYYY-MM-DD
    const DAILY_EARN_LIMIT = 100;

    // 取得用戶當前點數和今日已賺點數
    const userRow = await db2.select({
      permanentCredits: users.permanentCredits,
      dailyCredits: users.dailyCredits,
      dailyEarnedCredits: users.dailyEarnedCredits,
      dailyEarnedDate: users.dailyEarnedDate,
    }).from(users).where(eq(users.id, ctx.user.id)).limit(1);

    const userInfo = userRow[0];
    const totalBalance = (userInfo?.permanentCredits ?? 0) + (userInfo?.dailyCredits ?? 0);
    // 今日已賺點數（若日期不同則重置）
    const todayEarned = userInfo?.dailyEarnedDate === todayStr ? (userInfo?.dailyEarnedCredits ?? 0) : 0;

    let creditsDeducted = 0;
    let creditsEarned = 0;
    let deductSuccess = true;

    if (input.mode === 'chapter') {
      // 章節考題：已在答題時逐題扣點，提交時不再重複扣
      creditsDeducted = 0;
      deductSuccess = true;
    } else if (input.mode === 'mock') {
      // 模擬考試：已在答題時逐題扣點，提交時只計算贈點（答對1題 +2 點）
      // 必須答完全部 20 題才給贈點，未全部作答不計分
      creditsDeducted = totalCount; // 達到前端顯示用
      deductSuccess = true;
      const MOCK_EXAM_REQUIRED = 20;
      const allAnswered = input.answers.length >= MOCK_EXAM_REQUIRED;
      if (allAnswered) {
        // 計算可贈點數（每日上限 100 點）
        const potentialEarn = correctCount * 2;
        const remainingLimit = Math.max(0, DAILY_EARN_LIMIT - todayEarned);
        const actualEarn = Math.min(potentialEarn, remainingLimit);
        if (actualEarn > 0) {
          await addUserCredits(ctx.user.id, actualEarn, 'quiz_reward', `模擬考試答對 ${correctCount} 題，贈 ${actualEarn} 點`);
          // 更新今日已賺點數
          await db2.update(users).set({
            dailyEarnedCredits: todayEarned + actualEarn,
            dailyEarnedDate: todayStr,
          }).where(eq(users.id, ctx.user.id));
          creditsEarned = actualEarn;
        }
      }
    }
    // ===== 點數邏輯結束 =====

    // 記錄答錯的題目到錯題本
    const wrongAnswers = input.answers.filter(a => a.userAnswer !== a.correctIndex);
    for (const wa of wrongAnswers) {
      // 檢查是否已有相同題目的錯題記錄（未學會的）
      const existing = await db2.select({ id: smartBookWrongAnswers.id })
        .from(smartBookWrongAnswers)
        .where(and(
          eq(smartBookWrongAnswers.userId, ctx.user.id),
          eq(smartBookWrongAnswers.questionId, wa.questionId),
          eq(smartBookWrongAnswers.isLearned, 0)
        ))
        .limit(1);
      if (existing.length === 0) {
        await db2.insert(smartBookWrongAnswers).values({
          userId: ctx.user.id,
          bookId: input.bookId,
          chapterId: wa.chapterId,
          questionId: wa.questionId,
          question: wa.question,
          options: wa.options,
          correctIndex: wa.correctIndex,
          userAnswer: wa.userAnswer,
          hint: wa.hint ?? null,
          isLearned: 0,
        });
      }
    }
    // 今日累計賺取點數（含本次）
    const todayTotalEarned = todayEarned + creditsEarned;
    // 寫入考試 session 記錄（用於累積次數統計）
    try {
      await db2.insert(smartBookQuizSessions).values({
        userId: ctx.user.id,
        bookId: input.bookId,
        chapterId: input.chapterId ?? null,
        mode: input.mode,
        totalQuestions: totalCount,
        correctCount,
      });
    } catch (e) {
      console.error('[submitQuizAnswers] 寫入 session 失敗:', e);
    }
    return { correctCount, totalCount, wrongCount: wrongAnswers.length, creditsDeducted, creditsEarned, deductSuccess, todayTotalEarned };
  }),

  /** 取得錯題本 */
  getWrongAnswers: protectedProcedure.input(z.object({
    bookId: z.number(),
    isLearned: z.boolean().optional().default(false),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const conditions = [eq(smartBookWrongAnswers.userId, ctx.user.id), eq(smartBookWrongAnswers.bookId, input.bookId)];
    if (!input.isLearned) conditions.push(eq(smartBookWrongAnswers.isLearned, 0));
    const results = await db2.select().from(smartBookWrongAnswers)
      .where(and(...conditions))
      .orderBy(desc(smartBookWrongAnswers.createdAt));
    return results;
  }),

  /** 標記錯題為已學會 */
  markWrongAnswerLearned: protectedProcedure.input(z.object({
    id: z.number(),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    await db2.update(smartBookWrongAnswers)
      .set({ isLearned: 1, learnedAt: new Date().toISOString().slice(0, 19).replace('T', ' ') })
      .where(and(eq(smartBookWrongAnswers.id, input.id), eq(smartBookWrongAnswers.userId, ctx.user.id)));
    return { success: true };
  }),

  /** 考題這題扣 1 點（每答一題立即扣，支援章節考題和模擬考試） */
  deductOneQuestion: protectedProcedure.input(z.object({
    bookId: z.number(),
    questionId: z.number(),
    deductType: z.enum(['chapter_quiz_deduct', 'mock_exam_deduct']).default('chapter_quiz_deduct'),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const label = input.deductType === 'mock_exam_deduct' ? '模擬考試' : '章節考題';
    const success = await deductUserCredits(ctx.user.id, 1, input.deductType, `${label} #${input.questionId} 扣 1 點`);
    return { success, creditsDeducted: success ? 1 : 0 };
  }),

  /** 取得書本各章節的題目數量 */
  getBookQuizStats: protectedProcedure.input(z.object({
    bookId: z.number(),
  })).query(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const questions = await db2.select({
      chapterId: smartBookReviewQuestions.chapterId,
    }).from(smartBookReviewQuestions)
      .where(eq(smartBookReviewQuestions.bookId, input.bookId));

    // 取得所有章節（含父子關係），以便將子章節題目累加到父章節
    const allChapters = await db2.select({
      id: smartBookChapters.id,
      parentChapterId: smartBookChapters.parentChapterId,
    }).from(smartBookChapters)
      .where(eq(smartBookChapters.bookId, input.bookId));

    // 建立 chapterId -> parentChapterId 的映射
    const parentMap: Record<number, number | null> = {};
    for (const ch of allChapters) {
      parentMap[ch.id] = ch.parentChapterId ?? null;
    }

    // 計算每個章節的題目數（含子章節累加到父章節）
    const totalByChapter: Record<number, number> = {};
    for (const q of questions) {
      // 直接計入該章節
      totalByChapter[q.chapterId] = (totalByChapter[q.chapterId] ?? 0) + 1;
      // 若有父章節，也累加到父章節
      const parentId = parentMap[q.chapterId];
      if (parentId != null) {
        totalByChapter[parentId] = (totalByChapter[parentId] ?? 0) + 1;
      }
    }

    const totalQuestions = questions.length;
    const wrongCount = await db2.select({ id: smartBookWrongAnswers.id })
      .from(smartBookWrongAnswers)
      .where(and(eq(smartBookWrongAnswers.userId, ctx.user.id), eq(smartBookWrongAnswers.bookId, input.bookId), eq(smartBookWrongAnswers.isLearned, 0)));
    // 查詢每個章節的考試次數
    const chapterSessions = await db2.select({
      chapterId: smartBookQuizSessions.chapterId,
    }).from(smartBookQuizSessions)
      .where(and(
        eq(smartBookQuizSessions.userId, ctx.user.id),
        eq(smartBookQuizSessions.bookId, input.bookId),
        eq(smartBookQuizSessions.mode, 'chapter')
      ));
    const attemptsByChapter: Record<number, number> = {};
    for (const s of chapterSessions) {
      if (s.chapterId != null) {
        attemptsByChapter[s.chapterId] = (attemptsByChapter[s.chapterId] ?? 0) + 1;
      }
    }
    // 查詢模擬考試總次數
    const mockSessions = await db2.select({ id: smartBookQuizSessions.id })
      .from(smartBookQuizSessions)
      .where(and(
        eq(smartBookQuizSessions.userId, ctx.user.id),
        eq(smartBookQuizSessions.bookId, input.bookId),
        eq(smartBookQuizSessions.mode, 'mock')
      ));
    const mockAttempts = mockSessions.length;
    // 查詢今日已賺點數
    const todayStr2 = new Date().toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' }).replace(/\//g, '-');
    const userInfoForEarned = await db2.select({
      dailyEarnedCredits: users.dailyEarnedCredits,
      dailyEarnedDate: users.dailyEarnedDate,
    }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const todayEarned = userInfoForEarned[0]?.dailyEarnedDate === todayStr2 ? (userInfoForEarned[0]?.dailyEarnedCredits ?? 0) : 0;
    return { totalByChapter, totalQuestions, wrongCount: wrongCount.length, attemptsByChapter, mockAttempts, todayEarned };
  }),

  /** 取得有書本的類科列表（學生用） */
  listCategories: protectedProcedure.query(async ({ ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const isAdmin = ctx.user.role === "admin";
    // 取得所有公開書本（管理員可看全部）的 categoryId
    const books = await db2
      .select({ categoryId: smartBooks.categoryId })
      .from(smartBooks)
      .where(isAdmin ? undefined : eq(smartBooks.isPublic, 1));
    const usedCategoryIds = [...new Set(books.map(b => b.categoryId).filter(Boolean))] as number[];
    // 取得所有分類（含子分類），並包含 is_handout_root 的頂層分類
    const allCategories = await db2
      .select()
      .from(smartBookCategories)
      .orderBy(asc(smartBookCategories.sortOrder), asc(smartBookCategories.id));
    // 找出 is_handout_root 的頂層分類 id
    const handoutRootIds = allCategories.filter(c => c.isHandoutRoot === 1).map(c => c.id);
    // 展示的分類：有書本的分類 + is_handout_root 頂層 + 子分類（parent_id 在 handoutRootIds 中）
    const subCategoryIds = allCategories.filter(c => c.parentId != null && handoutRootIds.includes(c.parentId)).map(c => c.id);
    const visibleIds = new Set([...usedCategoryIds, ...handoutRootIds, ...subCategoryIds]);
    const categories = allCategories.filter(c => visibleIds.has(c.id));
    return categories.map(normalizeSmartBookCategoryForClient);
  }),

  /** 多書交叉搜尋問答（同類科多本書統一問答） */
  sendMultiBookMessage: protectedProcedure.input(z.object({
    bookIds: z.array(z.number()).min(1).max(10),
    message: z.string(),
    history: z.array(z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string(),
    })).default([]),
  })).mutation(async ({ input, ctx }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    // 取得所有書本資料
    const books = await db2
      .select()
      .from(smartBooks)
      .where(and(
        inArray(smartBooks.id, input.bookIds),
        eq(smartBooks.isPublic, 1)
      ));

    if (books.length === 0) throw new TRPCError({ code: 'NOT_FOUND', message: '找不到指定書本' });

    // 合併所有書本的教材文字（每本最多 4000 字）
    const bookContexts = books.map(book => {
      const text = book.extractedText?.slice(0, 4000) ?? '';
      return `【《${book.title}》${book.author ? `（${book.author}）` : ''}】\n${text}`;
    }).join('\n\n---\n\n');

    const bookTitles = books.map(b => `《${b.title}》`).join('、');

    const todayDateStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: 'Asia/Taipei' });

    const systemPrompt = `你是一位 AI 助教，正在協助學生跨書本搜尋學習。
【今日日期】${todayDateStr}（台灣時間）。
【可參考的書本】${bookTitles}
【範圍限制】只回答與這些書本內容相關的問題。若學生詢問與學習完全無關的問題，請婉拒並引導回學習。
【重要】回答時請標明資訊來自哪本書，例如「根據《${books[0]?.title}》...」，方便學生對照。

【書本教材內容】
${bookContexts}

【回覆長度限制】每次回覆請控制在 600 字以內。簡潔有力，直接回答問題。`;

    const messages = [
      { role: 'system' as const, content: systemPrompt },
      ...input.history.slice(-10).map(h => ({ role: h.role as 'user' | 'assistant', content: h.content })),
      { role: 'user' as const, content: input.message },
    ];

    const { invokeLLM } = await import('../_core/llm');
    let response;
    try {
      response = await invokeLLM({ messages });
    } catch (err: any) {
      throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: `AI 服務錯誤: ${err?.message || '未知錯誤'}` });
    }

    const aiContent = response?.choices?.[0]?.message?.content ?? '抱歉，AI 暫時無法回應，請稍後再試。';
    return { content: aiContent, bookTitles };
  }),

  // ===== 申論題相關 API =====

  /** 針對單一章節出申論題（管理員用） */
  generateChapterEssayQuestions: adminProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
    count: z.number().min(1).max(20).default(5),
    difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('medium'),
    forceRegenerate: z.boolean().default(false),
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const [chapter] = await db2.select().from(smartBookChapters).where(eq(smartBookChapters.id, input.chapterId)).limit(1);
    if (!chapter) throw new TRPCError({ code: "NOT_FOUND", message: "章節不存在" });
    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.bookId)).limit(1);
    if (!book) throw new TRPCError({ code: "NOT_FOUND", message: "書本不存在" });
    if (input.forceRegenerate) {
      await db2.delete(smartBookEssayQuestions).where(
        and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId))
      );
    }
    // 取得現有申論題（用於去重提示）
    const existingQuestions = await db2
      .select({ question: smartBookEssayQuestions.question })
      .from(smartBookEssayQuestions)
      .where(and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId)))
      .limit(30);
    const existingQTexts = existingQuestions.map(q => q.question).join('\n');
    // 依難度計算分布
    const qCount = input.count;
    let easyCount: number, mediumCount: number, hardCount: number;
    if (input.difficulty === 'easy') {
      easyCount = qCount; mediumCount = 0; hardCount = 0;
    } else if (input.difficulty === 'medium') {
      easyCount = 0; mediumCount = qCount; hardCount = 0;
    } else if (input.difficulty === 'hard') {
      easyCount = 0; mediumCount = 0; hardCount = qCount;
    } else {
      // mixed: 30% 簡單、50% 中等、20% 困難
      easyCount = Math.max(1, Math.round(qCount * 0.3));
      hardCount = Math.max(1, Math.round(qCount * 0.2));
      mediumCount = Math.max(1, qCount - easyCount - hardCount);
    }
    // 取得章節 Markdown 內容（優先用 markdownContent，其次用 summary）
    const chapterContent = (chapter as any).markdownContent || (chapter as any).summary || chapter.title;
    const prompt = `你是一位專業的考試出題老師。請根據以下章節內容，出 ${qCount} 道申論題，每道題必須包含詳細的參考答案（含計算過程如有需要）。

書名：${book.title}
章節：${chapter.title}

章節內容：
${chapterContent.slice(0, 6000)}

難度分布要求：
- 簡單（easy）：${easyCount} 道 — 考察基本概念、定義或簡單計算
- 中度（medium）：${mediumCount} 道 — 需要理解和應用知識點，有一定計算或分析
- 困難（hard）：${hardCount} 道 — 需要深度理解、綜合分析或複雜計算

${existingQTexts ? `請避免出與以下已有題目重複或高度相似的題目：\n${existingQTexts}\n` : ''}
要求：
1. 每題必須考察章節的具體知識點，不能出模糊或常識性問題
2. 參考答案必須詳細完整，包含解題步驟和計算過程（如適用）
3. 每道題必須標注難度（difficulty）：easy / medium / hard

請以 JSON 格式回傳，格式如下：
{
  "questions": [
    {
      "question": "題目文字（清楚描述問題）",
      "referenceAnswer": "詳細的參考答案，包含解題步驟",
      "difficulty": "medium"
    }
  ]
}`;
    const response = await invokeLLM({
      messages: [
        { role: 'system', content: '你是一位專業的考試出題老師，只輸出 JSON，不輸出任何其他文字。' },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'essay_list', strict: true, schema: { type: 'object', properties: { questions: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, referenceAnswer: { type: 'string' }, difficulty: { type: 'string' } }, required: ['question', 'referenceAnswer', 'difficulty'], additionalProperties: false } } }, required: ['questions'], additionalProperties: false } } },
    });
    const content = response.choices[0]?.message?.content ?? '{"questions":[]}';
    const parsed = JSON.parse(content);
    const items = (parsed.questions ?? []).filter((q: any) => q.question && q.referenceAnswer);
    let inserted = 0;
    for (const item of items) {
      const hash = createHash('sha256').update(item.question).digest('hex');
      const existing = await db2.select({ id: smartBookEssayQuestions.id }).from(smartBookEssayQuestions)
        .where(eq(smartBookEssayQuestions.contentHash, hash)).limit(1);
      if (existing.length === 0) {
        const difficultyVal = (['easy','medium','hard'].includes(item.difficulty) ? item.difficulty : 'medium') as 'easy' | 'medium' | 'hard';
        await db2.insert(smartBookEssayQuestions).values({
          bookId: input.bookId,
          chapterId: input.chapterId,
          question: item.question,
          referenceAnswer: item.referenceAnswer,
          contentHash: hash,
          difficulty: difficultyVal,
        });
        inserted++;
      }
    }
    return { success: true, total: items.length, inserted };
  }),

  /**
   * 上傳 MD 全文取代 extractedText，並自動重建 pageIndex
   * 支援兩種格式：
   * 1. 單一 MD 全文（整本書合併）
   * 2. 多個分頁 MD 檔（格式：# Page N 開頭）
   */
  uploadMdText: adminProcedure.input(z.object({
    id: z.number(),
    mdText: z.string(),  // MD 全文（可含多頁 # Page N 標記）
    totalPages: z.number().optional(), // 若提供，用來計算平均分頁
  })).mutation(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '資料庫連線失敗' });

    const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, input.id));
    if (!book) throw new TRPCError({ code: 'NOT_FOUND', message: '書本不存在' });

    const mdText = input.mdText.trim();
    if (!mdText) throw new TRPCError({ code: 'BAD_REQUEST', message: 'MD 全文不能為空' });

    // 解析 pageIndex：掃描 # Page N 標記
    // 支援格式：# Page 3、# Page 3\n 等
    const pageMarkerRegex = /^#\s*Page\s+(\d+)\s*$/im;
    const pageLines = mdText.split('\n');
    const pageIndex: Array<{ page: number; startChar: number; endChar: number }> = [];

    let charOffset = 0;
    let currentPage: number | null = null;
    let currentPageStart = 0;

    for (let i = 0; i < pageLines.length; i++) {
      const line = pageLines[i];
      const match = line.match(/^#\s*Page\s+(\d+)\s*$/);
      if (match) {
        // 結束上一頁
        if (currentPage !== null) {
          pageIndex.push({ page: currentPage, startChar: currentPageStart, endChar: charOffset });
        }
        // 開始新頁
        currentPage = parseInt(match[1], 10);
        currentPageStart = charOffset;
      }
      charOffset += line.length + 1; // +1 for '\n'
    }
    // 最後一頁
    if (currentPage !== null) {
      pageIndex.push({ page: currentPage, startChar: currentPageStart, endChar: mdText.length });
    }

    // 若沒有任何 # Page N 標記，嘗試平均分頁
    const detectedTotalPages = pageIndex.length > 0
      ? Math.max(...pageIndex.map(p => p.page))
      : (input.totalPages ?? book.totalPages ?? 0);

    // 清除舊的 page_text_cache（MD 更新後舊快取失效）
    const { pageTextCache } = await import('../../drizzle/schema');
    await db2.delete(pageTextCache).where(eq(pageTextCache.bookId, input.id));

    // 更新書本
    await db2.update(smartBooks).set({
      extractedText: mdText,
      pageIndex: pageIndex.length > 0 ? pageIndex as any : book.pageIndex,
      totalPages: detectedTotalPages > 0 ? detectedTotalPages : (book.totalPages ?? 0),
      processingStatus: 'ready',
      processingStep: `MD 全文已更新（${pageIndex.length} 頁索引）`,
    }).where(eq(smartBooks.id, input.id));

    return {
      success: true,
      charCount: mdText.length,
      pageCount: pageIndex.length,
      totalPages: detectedTotalPages,
      cacheCleared: true,
    };
  }),

  /** 取得章節申論題（學生和管理員都可用） */
  getChapterEssayQuestions: protectedProcedure.input(z.object({
    bookId: z.number(),
    chapterId: z.number(),
  })).query(async ({ input }) => {
    const db2 = await getDb();
    if (!db2) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
    const questions = await db2
      .select()
      .from(smartBookEssayQuestions)
      .where(and(eq(smartBookEssayQuestions.bookId, input.bookId), eq(smartBookEssayQuestions.chapterId, input.chapterId)))
      .orderBy(asc(smartBookEssayQuestions.id));
    return questions;
  }),

});

// 申論題相關 procedures 已移至 smartBookAdminRouter（見上方）
