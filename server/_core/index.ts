import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { registerGoogleDriveRoutes } from "../googleDriveRoutes";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { streamMessageHandler } from "../streamMessage";
import { handleStreamChat } from "../learningMaterialsStream";
import { handleTutorChatStream } from "../tutorChatStream";
import { serveStatic, setupVite } from "./vite";
import { initializeDefaultPdfCategories } from "../db";
import pdfProxyRouter from "../pdf-proxy";
import imgProxyRouter from "../img-proxy";
import hlsProxyRouter from "../hlsProxy";
import guiApiRouter from "../guiApiRoutes";
import { startDailyCreditsResetCron } from "../cron/dailyCreditsReset";
import { handleExternalChat } from "../routers/apiKeyRouter";
import { handleExportWord } from "../exportWord";
import { handleExportPdf } from "../exportPdf";
import multer from "multer";
import { storagePut } from "../storage";
import { uploadAndProcessFile } from "../routers/aiQuestionBankRouter";
import { handleExamExportWord, handleExamExportExcel, handleBatchExamDownload } from "../aiExamExporter";
import { handleSrtBatchAnalyze } from "../srtBatchAnalyzer";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  // 初始化預設的 PDF 類科
  await initializeDefaultPdfCategories();
  
  // 啟動每日點數重置定時任務
  startDailyCreditsResetCron();

  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads (PDF base64 can be large)
  app.use(express.json({ limit: "200mb" }));
  app.use(express.urlencoded({ limit: "200mb", extended: true }));
  // Storage proxy for /manus-storage/* paths
  registerStorageProxy(app);

  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  
  // Google Drive OAuth callback under /api/google-drive/callback
  registerGoogleDriveRoutes(app);
  
  // External API endpoint (API Key 驗證，供第三方系統呼叫)
  app.post("/api/external/chat", handleExternalChat);

  // 智能題庫下載 API
  app.get("/api/ai-exam/:examId/export-word", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: "未授權" });
      return;
    }
    await handleExamExportWord(req, res);
  });

  app.get("/api/ai-exam/:examId/export-excel", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: "未授權" });
      return;
    }
    await handleExamExportExcel(req, res);
  });

  // 智能題庫批次下載 API（ZIP）
  app.post("/api/ai-exam/batch-download", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: "未授權" });
      return;
    }
    await handleBatchExamDownload(req, res);
  });

  // 複習題庫 Word 匯出 API（題庫 >= 100 題時可匯出含答案的 Word 檔）
  app.get("/api/smart-book/export-review-questions", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "未授權" });
      return;
    }
    try {
      const { handleExportReviewQuestionsWord } = await import("../exportReviewQuestionsWord");
      await handleExportReviewQuestionsWord(req, res, ctx.user);
    } catch (e: any) {
      console.error("[export-review-questions] Error:", e);
      res.status(500).json({ error: "匯出失敗：" + e.message });
    }
  });

  // Word 匯出 API（管理者可將 AI 回答匯出為 .docx）
  app.post("/api/export-word", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "未授權" });
      return;
    }
    await handleExportWord(req, res);
  });

  // PDF 匯出 API（管理者可將 AI 回答匯出為 .pdf）
  app.post("/api/export-pdf", async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "未授權" });
      return;
    }
    await handleExportPdf(req, res);
  });

  // 音訊檔上傳 API（上傳到 S3，供 Whisper 辨識使用）
  const audioUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
    fileFilter: (_req, file, cb) => {
      const allowed = ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-m4a', 'audio/ogg', 'audio/webm', 'audio/aac'];
      if (allowed.includes(file.mimetype) || file.mimetype.startsWith('audio/')) {
        cb(null, true);
      } else {
        cb(new Error('只支援音訊檔格式'));
      }
    }
  });
  app.post('/api/upload-audio', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    audioUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const ext = req.file.originalname.split('.').pop() || 'mp3';
        const key = `audio-uploads/${ctx.user!.id}_${Date.now()}.${ext}`;
        const { url } = await storagePut(key, req.file.buffer, req.file.mimetype);
        res.json({ url, key });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // 修正 multer 中文檔名亂碼：multer 以 latin1 編碼 originalname，需轉回 UTF-8
  function fixMulterFilename(name: string): string {
    try {
      // 先嘗試 latin1 → utf8 轉換
      const decoded = Buffer.from(name, 'latin1').toString('utf8');
      // 若轉換後仍是合法 UTF-8 且包含非 ASCII 字元，代表轉換成功
      if (decoded !== name) return decoded;
      return name;
    } catch {
      return name;
    }
  }

  // 將檔名轉換為 S3/CloudFront 安全的 ASCII 格式（移除中文等非 ASCII 字元）
  // 保留副檔名，避免 CloudFront 因 URL 包含中文字符回傳 403
  function sanitizeFilenameForS3(name: string): string {
    const ext = name.includes('.') ? '.' + name.split('.').pop()! : '';
    const base = name.slice(0, name.length - ext.length);
    // 移除非 ASCII 字元（保留英數字、連字符、底線、點）
    const safe = base.replace(/[^\x20-\x7E]/g, '').replace(/[^a-zA-Z0-9._\-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'file';
    return safe + ext;
  }

  // 考古題 PDF 上傳 API（上傳到 S3，供 AI 解析使用）
  const examPdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
    fileFilter: (_req, file, cb) => {
      const name = file.originalname.toLowerCase();
      if (file.mimetype === 'application/pdf' || name.endsWith('.pdf')) {
        cb(null, true);
      } else {
        cb(new Error('只支援 PDF 檔案'));
      }
    }
  });
  app.post('/api/upload-exam-pdf', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    examPdfUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const fixedFilename = fixMulterFilename(req.file.originalname);
        const key = `exam-pdfs/${ctx.user!.id}_${Date.now()}_${fixedFilename}`;
        const { url } = await storagePut(key, req.file.buffer, 'application/pdf');
        res.json({ url, key });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // 智能書本 PDF 上傳 API（multipart/form-data，繞過 Cloud Run 32MB JSON body 限制）
  const smartBookPdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
    fileFilter: (_req, file, cb) => {
      const name = file.originalname.toLowerCase();
      if (file.mimetype === 'application/pdf' || name.endsWith('.pdf')) {
        cb(null, true);
      } else {
        cb(new Error('只支援 PDF 檔案'));
      }
    }
  });
  app.post('/api/upload-smart-book-pdf', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    smartBookPdfUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const fixedFilename = fixMulterFilename(req.file.originalname);
        // 將檔名轉換為 ASCII 安全格式（避免 CloudFront URL 包含中文字符導致 403）
        const safeFilename = sanitizeFilenameForS3(fixedFilename);
        const tempKey = `smart-books/temp/${Date.now()}-${safeFilename}`;
        const { url: pdfUrl } = await storagePut(tempKey, req.file.buffer, 'application/pdf');
        console.log(`[upload-smart-book-pdf] 上傳完成: ${tempKey} (原始檔名: ${fixedFilename}), size=${req.file.buffer.length}`);
        res.json({ pdfUrl, tempKey, fileName: fixedFilename }); // fileName 回傳原始中文檔名（供書名顯示）
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // MD ZIP 上傳 API（支援多個分頁 MD 打包成 ZIP 上傳）
  const mdZipUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 200 * 1024 * 1024 }, // 200MB
    fileFilter: (_req, file, cb) => {
      const name = file.originalname.toLowerCase();
      if (name.endsWith('.zip') || name.endsWith('.md') || name.endsWith('.txt')) {
        cb(null, true);
      } else {
        cb(new Error('只支援 ZIP、MD 或 TXT 檔案'));
      }
    }
  });
  app.post('/api/upload-md-zip', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    mdZipUpload.single('file')(req, res, async (err) => {
      if (err) { res.status(400).json({ error: err.message }); return; }
      if (!req.file) { res.status(400).json({ error: '未收到檔案' }); return; }
      const bookId = parseInt(req.body.bookId as string);
      if (!bookId) { res.status(400).json({ error: '缺少 bookId' }); return; }
      try {
        const { getDb } = await import('../db');
        const { smartBooks, pageTextCache } = await import('../../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        const db2 = await getDb();
        if (!db2) { res.status(500).json({ error: '資料庫連線失敗' }); return; }
        const [book] = await db2.select().from(smartBooks).where(eq(smartBooks.id, bookId));
        if (!book) { res.status(404).json({ error: '書本不存在' }); return; }

        let pages: Array<{ page: number; content: string }> = [];
        const filename = fixMulterFilename(req.file.originalname).toLowerCase();

        if (filename.endsWith('.zip')) {
          // 解壓縮 ZIP，讀取所有 .md / .txt 檔案
          const AdmZip = (await import('adm-zip')).default;
          const zip = new AdmZip(req.file.buffer);
          const entries = zip.getEntries();
          for (const entry of entries) {
            if (entry.isDirectory) continue;
            const entryName = entry.entryName.replace(/\\/g, '/');
            const baseName = entryName.split('/').pop() ?? '';
            const lower = baseName.toLowerCase();
            if (!lower.endsWith('.md') && !lower.endsWith('.txt')) continue;
            // 從檔名解析頁碼：page_0003.md → 3
            const pageMatch = baseName.match(/(\d+)/);
            const pageNum = pageMatch ? parseInt(pageMatch[1], 10) : null;
            if (pageNum === null) continue;
            const content = entry.getData().toString('utf8').trim();
            if (content) pages.push({ page: pageNum, content });
          }
        } else {
          // 單一 MD/TXT 檔案，嘗試從檔名解析頁碼
          const pageMatch = filename.match(/(\d+)/);
          const pageNum = pageMatch ? parseInt(pageMatch[1], 10) : 1;
          const content = req.file.buffer.toString('utf8').trim();
          if (content) pages.push({ page: pageNum, content });
        }

        if (pages.length === 0) {
          res.status(400).json({ error: '未找到有效的 MD 內容' });
          return;
        }

        // 依頁碼排序
        pages.sort((a, b) => a.page - b.page);

        // 合併成完整 extractedText，並建立 pageIndex
        let fullText = '';
        const pageIndex: Array<{ page: number; startChar: number; endChar: number }> = [];
        for (const p of pages) {
          const marker = `# Page ${p.page}\n`;
          const startChar = fullText.length;
          fullText += marker + p.content + '\n\n';
          const endChar = fullText.length;
          pageIndex.push({ page: p.page, startChar, endChar });
        }

        const totalPages = Math.max(...pages.map(p => p.page));

        // 清除舊快取
        await db2.delete(pageTextCache).where(eq(pageTextCache.bookId, bookId));

        // 更新書本
        await db2.update(smartBooks).set({
          extractedText: fullText,
          pageIndex: pageIndex as any,
          totalPages: totalPages > 0 ? totalPages : (book.totalPages ?? 0),
          processingStatus: 'ready',
          processingStep: `MD 全文已更新（${pages.length} 頁）`,
        }).where(eq(smartBooks.id, bookId));

        res.json({ success: true, pageCount: pages.length, totalPages, charCount: fullText.length });
      } catch (e: any) {
        console.error('[upload-md-zip] 錯誤:', e);
        res.status(500).json({ error: e.message });
      }
    });
  });

  // 解題書封面圖上傳 API
  const coverImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
    fileFilter: (_req, file, cb) => {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('只支援圖片檔案'));
      }
    }
  });
  app.post('/api/smart-solve/upload-cover', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    coverImageUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const ext = req.file.mimetype.split('/')[1] || 'jpg';
        const key = `solve-book-covers/${ctx.user!.id}_${Date.now()}.${ext}`;
        const { url } = await storagePut(key, req.file.buffer, req.file.mimetype);
        res.json({ url, key });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // 智能題庫素材上傳 API（PDF/Word 檔案）
  const questionSourceUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 300 * 1024 * 1024 }, // 300MB
    fileFilter: (_req, file, cb) => {
      const allowed = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/octet-stream', // Windows 有時會傳這個
        'application/zip', // docx 實際上是 zip
      ];
      const name = file.originalname.toLowerCase();
      const isValidExt = name.endsWith('.pdf') || name.endsWith('.doc') || name.endsWith('.docx');
      if (allowed.includes(file.mimetype) || isValidExt) {
        cb(null, true);
      } else {
        cb(new Error('只支援 PDF 和 Word 檔案（.pdf / .doc / .docx）'));
      }
    }
  });
  app.post('/api/ai-question-source/upload', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    questionSourceUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const { getDb } = await import('../db');
        const { aiQuestionSources } = await import('../../drizzle/schema');
        const db = await getDb();
        if (!db) throw new Error('資料庫連線失敗');
        const body = req.body;
        const fileType = req.file.mimetype === 'application/pdf' ? 'pdf' : 'word';
        // 修正中文檔名亂碼（multer 以 latin1 傳遞 originalname）
        const fixedFilename = fixMulterFilename(req.file.originalname);
        // 先建立素材記錄
        const result = await db.insert(aiQuestionSources).values({
          title: body.title || fixedFilename,
          sourceType: (body.sourceType as 'lecture' | 'exam') || 'lecture',
          category: body.category || null,
          customCategory: body.customCategory || null,
          year: body.year || null,
          examGroup: body.examGroup || null,
          teacherName: body.teacherName || null,
          fileUrl: null,
          fileKey: null,
          fileName: fixedFilename,
          fileType,
          extractedText: null,
          chapters: null,
          status: 'processing',
          uploadedBy: ctx.user!.id,
        });
        const sourceId = (result[0] as any).insertId;
        // 背景處理：上傳到 S3 並解析文字
        uploadAndProcessFile(req.file.buffer, fixedFilename, req.file.mimetype, sourceId).catch(console.error);
        res.json({ id: sourceId, success: true });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // 批次上傳素材 API
  app.post('/api/ai-question-source/batch-upload', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    questionSourceUpload.array('files', 20)(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const { getDb } = await import('../db');
        const { aiQuestionSources } = await import('../../drizzle/schema');
        const db = await getDb();
        if (!db) throw new Error('資料庫連線失敗');
        const results: Array<{ id: number; fileName: string; title: string }> = [];
        for (const file of files) {
          const fixedFilename = fixMulterFilename(file.originalname);
          const fileType = file.mimetype === 'application/pdf' ? 'pdf' : 'word';
          // 從檔名嘗試提取基本資訊
          const baseName = fixedFilename.replace(/\.(pdf|doc|docx)$/i, '');
          const result = await db.insert(aiQuestionSources).values({
            title: baseName,
            sourceType: 'lecture',
            category: null,
            customCategory: null,
            year: null,
            examGroup: null,
            fileUrl: null,
            fileKey: null,
            fileName: fixedFilename,
            fileType,
            extractedText: null,
            chapters: null,
            status: 'processing',
            uploadedBy: ctx.user!.id,
          });
          const sourceId = (result[0] as any).insertId;
          // 背景處理：上傳到 S3 並解析文字，完成後用 AI 分析欄位
          uploadAndProcessFile(file.buffer, fixedFilename, file.mimetype, sourceId)
            .then(async () => {
              // 解析完成後，用 AI 自動分析欄位
              try {
                const { invokeLLM } = await import('../_core/llm');
                const [src] = await db.select().from(aiQuestionSources)
                  .where((await import('drizzle-orm')).eq(aiQuestionSources.id, sourceId)).limit(1);
                if (!src || !src.extractedText) return;
                const preview = src.extractedText.slice(0, 2000);
                const aiResp = await invokeLLM({
                  messages: [
                    { role: 'system', content: '你是一個專業的文件分析助手，專門分析台灣公務員考試相關文件。' },
                    { role: 'user', content: `請分析以下文件內容，回傳 JSON 格式：
檔名：${fixedFilename}
內容預覽：${preview}

請回傳以下 JSON（只回傳 JSON，不要其他文字）：
{
  "title": "建議的檔案標題（繁體中文，簡潔清楚）",
  "sourceType": "lecture 或 exam（lecture=教材/講義/書本，exam=考古題/考題）",
  "category": "科目分類（如：民法、行政法、法學英文等，若不明確則留空）",
  "year": "年度（如：113年、2024，若不明確則留空）",
  "examGroup": "考試類組（如：地方特考三等、高考三級、普考、司法特考、地方特考四等，若不明確則留空）",
  "teacherName": "老師名稱（若文件中有提及授課老師或作者名稱則填入，否則留空）"
}` }
                  ],
                  response_format: {
                    type: 'json_schema',
                    json_schema: {
                      name: 'source_meta',
                      strict: true,
                      schema: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          sourceType: { type: 'string' },
                          category: { type: 'string' },
                          year: { type: 'string' },
                          examGroup: { type: 'string' },
                          teacherName: { type: 'string' },
                        },
                        required: ['title', 'sourceType', 'category', 'year', 'examGroup', 'teacherName'],
                        additionalProperties: false,
                      },
                    },
                  },
                });
                const meta = JSON.parse(aiResp.choices[0].message.content as string);
                await db.update(aiQuestionSources).set({
                  title: meta.title || baseName,
                  sourceType: (meta.sourceType === 'exam' ? 'exam' : 'lecture') as 'lecture' | 'exam',
                  category: meta.category || null,
                  year: meta.year || null,
                  examGroup: meta.examGroup || null,
                  teacherName: meta.teacherName || null,
                }).where((await import('drizzle-orm')).eq(aiQuestionSources.id, sourceId));
                console.log(`[BatchUpload] AI 分析完成 sourceId=${sourceId}: ${meta.title}`);
              } catch (aiErr) {
                console.warn(`[BatchUpload] AI 分析失敗 sourceId=${sourceId}:`, aiErr);
              }
            })
            .catch(console.error);
          results.push({ id: sourceId, fileName: fixedFilename, title: baseName });
        }
        res.json({ success: true, count: results.length, items: results });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // ─── 共用 Word 轉 PDF API （供所有上傳區域使用） ───────────────────────────────
  const wordToPdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 300 * 1024 * 1024 }, // 300MB
    fileFilter: (_req, file, cb) => {
      const allowed = [
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      if (allowed.includes(file.mimetype) ||
          file.originalname.toLowerCase().endsWith('.doc') ||
          file.originalname.toLowerCase().endsWith('.docx')) {
        cb(null, true);
      } else {
        cb(new Error('只支援 Word 檔案（.doc / .docx）'));
      }
    }
  });

  app.post('/api/convert/word-to-pdf', async (req, res) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: '未授權' });
      return;
    }
    wordToPdfUpload.single('file')(req, res, async (err) => {
      if (err) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: '未收到檔案' });
        return;
      }
      try {
        const { execFile } = await import('child_process');
        const { writeFileSync, readFileSync, unlinkSync, existsSync } = await import('fs');
        const { tmpdir } = await import('os');
        const { join } = await import('path');

        const fixedName = fixMulterFilename(req.file.originalname);
        const ext = fixedName.split('.').pop()?.toLowerCase() || 'docx';
        const baseName = `word2pdf_${Date.now()}`;
        const tmpDir = tmpdir();
        const inputPath = join(tmpDir, `${baseName}.${ext}`);
        const outputPath = join(tmpDir, `${baseName}.pdf`);

        try {
          writeFileSync(inputPath, req.file.buffer);
          await new Promise<void>((resolve, reject) => {
            execFile(
              'libreoffice',
              ['--headless', '--convert-to', 'pdf', '--outdir', tmpDir, inputPath],
              { timeout: 120_000, maxBuffer: 50 * 1024 * 1024 },
              (convErr, _stdout, stderr) => {
                if (convErr) reject(new Error(`LibreOffice 轉換失敗: ${stderr || convErr.message}`));
                else resolve();
              }
            );
          });
          if (!existsSync(outputPath)) throw new Error('LibreOffice 轉換後找不到 PDF 檔案');
          const pdfBuffer = readFileSync(outputPath);
          // 上傳到 S3
          const pdfFileName = fixedName.replace(/\.(docx?|doc)$/i, '.pdf');
          const s3Key = `word-converted/${ctx.user!.id}_${Date.now()}_${pdfFileName}`;
          const { url: pdfUrl } = await storagePut(s3Key, pdfBuffer, 'application/pdf');
          res.json({ success: true, pdfUrl, pdfFileName, fileSize: pdfBuffer.length });
        } finally {
          try { unlinkSync(inputPath); } catch {}
          try { if (existsSync(outputPath)) unlinkSync(outputPath); } catch {}
        }
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  });

  // PDF proxy endpoint（需要登入驗證，防止未登入者直接下載 PDF）
  app.use("/api/pdf-proxy", async (req, res, next) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "請先登入才能存取此資源" });
      return;
    }
    next();
  });
  app.use("/api", pdfProxyRouter);
  app.use("/api", imgProxyRouter);

  // HLS Proxy endpoint（代理 ibrain CloudFront 串流，自動加 Referer）
  app.use("/api", hlsProxyRouter);
  
  // GUI API endpoint (簡單的 REST API 給本地端 GUI 使用)
  app.use("/api/gui", guiApiRouter);
  
  // SRT 批次分析 SSE 端點（管理員專用）
  const srtUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
    fileFilter: (_req, file, cb) => {
      const name = file.originalname.toLowerCase();
      if (name.endsWith('.srt') || file.mimetype === 'application/x-subrip' || file.mimetype === 'text/plain') {
        cb(null, true);
      } else {
        cb(new Error('只支援 .srt 字幕檔'));
      }
    }
  });
  app.post("/api/srt-batch-analyze", async (req, res, next) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user || ctx.user.role !== 'admin') {
      res.status(401).json({ error: '未授權' });
      return;
    }
    next();
  }, srtUpload.array('files', 100), handleSrtBatchAnalyze);

  // Stream message endpoint for SSE (需要認證)
  app.post("/api/stream/message", async (req, res, next) => {
    // 使用 tRPC 的 createContext 來獲取用戶資訊
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    // 將用戶資訊附加到 req 對象
    (req as any).user = ctx.user;
    next();
  }, streamMessageHandler);
  
  // 智能問答 Streaming SSE 端點（讓 AI 回答邊生成邊顯示，縮短體感等待時間）
  app.post("/api/stream/tutor-chat", async (req, res, next) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    (req as any).user = ctx.user;
    next();
  }, handleTutorChatStream);

  // Learning materials stream chat endpoint for SSE (需要認證)
  app.post("/api/stream/learning-chat", async (req, res, next) => {
    const ctx = await createContext({ req, res, info: {} as any });
    if (!ctx.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    (req as any).user = ctx.user;
    next();
  }, handleStreamChat);
  // tRPC API
  app.use("/api/trpc", (req, res, next) => {
    console.log(`\n========== [tRPC REQUEST] ==========`);
    console.log(`Method: ${req.method}`);
    console.log(`URL: ${req.url}`);
    console.log(`Body size: ${JSON.stringify(req.body).length} bytes`);
    
    // Log batch requests
    if (req.body && typeof req.body === 'object') {
      const keys = Object.keys(req.body);
      if (keys.length > 0) {
        console.log(`Request keys:`, keys);
        // Log first 500 chars of each key's value
        keys.forEach(key => {
          const value = JSON.stringify(req.body[key]);
          console.log(`${key}: ${value.substring(0, 500)}${value.length > 500 ? '...' : ''}`);
        });
      }
    }
    console.log(`====================================\n`);
    
    next();
  });
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Global error handler for /api routes - ensures API errors always return JSON, not HTML
  app.use("/api", (err: any, req: any, res: any, next: any) => {
    console.error('[API Error]', err?.message || err);
    if (res.headersSent) return next(err);
    res.status(err?.status || 500).json({
      error: {
        json: {
          message: err?.message || 'Internal Server Error',
          code: -32603,
          data: { code: 'INTERNAL_SERVER_ERROR', httpStatus: err?.status || 500 },
        }
      }
    });
  });

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  // 延長 HTTP timeout，支援長時間 AI 處理任務（如字幕校正、知識點生成）
  server.timeout = 600_000; // 10 分鐘
  server.keepAliveTimeout = 620_000;
  server.headersTimeout = 630_000;

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

// 全域未捕獲 Promise rejection 處理（防止伺服器崩潰）
process.on('unhandledRejection', (reason: any) => {
  console.error('[UnhandledRejection] Unhandled promise rejection:', reason?.message || reason);
  // 不讓伺服器崩潰，只記錄錯誤
});
process.on('uncaughtException', (err: any) => {
  console.error('[UncaughtException] Uncaught exception:', err?.message || err);
  // 不讓伺服器崩潰，只記錄錯誤
});
startServer().catch(console.error);
