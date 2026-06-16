import { jsxLocPlugin } from "@builder.io/vite-plugin-jsx-loc";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { vitePluginManusRuntime } from "vite-plugin-manus-runtime";

// =============================================================================
// Manus Debug Collector - Vite Plugin
// Writes browser logs directly to files, trimmed when exceeding size limit
// =============================================================================

const PROJECT_ROOT = import.meta.dirname;
const LOG_DIR = path.join(PROJECT_ROOT, ".manus-logs");
const MAX_LOG_SIZE_BYTES = 1 * 1024 * 1024; // 1MB per log file
const TRIM_TARGET_BYTES = Math.floor(MAX_LOG_SIZE_BYTES * 0.6); // Trim to 60% to avoid constant re-trimming

type LogSource = "browserConsole" | "networkRequests" | "sessionReplay";

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

function trimLogFile(logPath: string, maxSize: number) {
  try {
    if (!fs.existsSync(logPath) || fs.statSync(logPath).size <= maxSize) {
      return;
    }

    const lines = fs.readFileSync(logPath, "utf-8").split("\n");
    const keptLines: string[] = [];
    let keptBytes = 0;

    // Keep newest lines (from end) that fit within 60% of maxSize
    const targetSize = TRIM_TARGET_BYTES;
    for (let i = lines.length - 1; i >= 0; i--) {
      const lineBytes = Buffer.byteLength(`${lines[i]}\n`, "utf-8");
      if (keptBytes + lineBytes > targetSize) break;
      keptLines.unshift(lines[i]);
      keptBytes += lineBytes;
    }

    fs.writeFileSync(logPath, keptLines.join("\n"), "utf-8");
  } catch {
    /* ignore trim errors */
  }
}

function writeToLogFile(source: LogSource, entries: unknown[]) {
  if (entries.length === 0) return;

  ensureLogDir();
  const logPath = path.join(LOG_DIR, `${source}.log`);

  // Format entries with timestamps
  const lines = entries.map((entry) => {
    const ts = new Date().toISOString();
    return `[${ts}] ${JSON.stringify(entry)}`;
  });

  // Append to log file
  fs.appendFileSync(logPath, `${lines.join("\n")}\n`, "utf-8");

  // Trim if exceeds max size
  trimLogFile(logPath, MAX_LOG_SIZE_BYTES);
}

/**
 * Vite plugin to collect browser debug logs
 * - POST /__manus__/logs: Browser sends logs, written directly to files
 * - Files: browserConsole.log, networkRequests.log, sessionReplay.log
 * - Auto-trimmed when exceeding 1MB (keeps newest entries)
 */
function vitePluginManusDebugCollector(): Plugin {
  return {
    name: "manus-debug-collector",

    transformIndexHtml(html) {
      if (process.env.NODE_ENV === "production") {
        return html;
      }
      return {
        html,
        tags: [
          {
            tag: "script",
            attrs: {
              src: "/__manus__/debug-collector.js",
              defer: true,
            },
            injectTo: "head",
          },
        ],
      };
    },

    configureServer(server: ViteDevServer) {
      // POST /__manus__/logs: Browser sends logs (written directly to files)
      server.middlewares.use("/__manus__/logs", (req, res, next) => {
        if (req.method !== "POST") {
          return next();
        }

        const handlePayload = (payload: any) => {
          // Write logs directly to files
          if (payload.consoleLogs?.length > 0) {
            writeToLogFile("browserConsole", payload.consoleLogs);
          }
          if (payload.networkRequests?.length > 0) {
            writeToLogFile("networkRequests", payload.networkRequests);
          }
          if (payload.sessionEvents?.length > 0) {
            writeToLogFile("sessionReplay", payload.sessionEvents);
          }

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true }));
        };

        const reqBody = (req as { body?: unknown }).body;
        if (reqBody && typeof reqBody === "object") {
          try {
            handlePayload(reqBody);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
          return;
        }

        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });

        req.on("end", () => {
          try {
            const payload = JSON.parse(body);
            handlePayload(payload);
          } catch (e) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ success: false, error: String(e) }));
          }
        });
      });
    },
  };
}

const plugins = [react(), tailwindcss(), jsxLocPlugin(), vitePluginManusRuntime(), vitePluginManusDebugCollector()];

export default defineConfig({
  plugins,
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  envDir: path.resolve(import.meta.dirname),
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "client", "public"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // React core
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
            return 'react-vendor';
          }
          // TanStack Query
          if (id.includes('@tanstack/react-query') || id.includes('@trpc/react-query')) {
            return 'query-vendor';
          }
          // UI icons
          if (id.includes('lucide-react') || id.includes('streamdown')) {
            return 'ui-vendor';
          }
          // PDF.js related
          if (id.includes('pdfjs-dist') || id.includes('react-pdf')) {
            return 'pdf-vendor';
          }
          // Large page components - force separate chunks
          if (id.includes('/pages/TutorChat')) return 'page-tutor-chat';
          if (id.includes('/pages/ChaptersTab')) return 'page-chapters-tab';
          if (id.includes('/pages/TutorChatHelpers')) return 'page-tutor-helpers';
          if (id.includes('/pages/AIClassroomTab')) return 'page-ai-classroom';
          if (id.includes('/pages/InlineNotesTab')) return 'page-inline-notes';
          if (id.includes('/pages/DrawingNotesTab')) return 'page-drawing-notes';
          if (id.includes('/components/PdfViewer')) return 'comp-pdf-viewer';
          if (id.includes('/components/SmartSolveTab')) return 'comp-smart-solve';
          if (id.includes('/components/DrawingCanvas')) return 'comp-drawing-canvas';
          if (id.includes('/components/ImageEditorModal')) return 'comp-image-editor';
          if (id.includes('/pages/AdminSmartBooksBookEditor')) return 'page-admin-sb-book-editor';
          if (id.includes('/pages/AdminSmartBooksChapterEditor')) return 'page-admin-sb-chapter-editor';
          if (id.includes('/pages/AdminSmartBooksDialogs')) return 'page-admin-sb-dialogs';
          if (id.includes('/pages/AdminSmartBooks')) return 'page-admin-smart-books';
          if (id.includes('/pages/SmartBooksChapterLearning')) return 'page-sb-chapter-learning';
          if (id.includes('/pages/SmartBooksBookTabs')) return 'page-sb-book-tabs';
          if (id.includes('/pages/SmartBooksBookDetail')) return 'page-sb-book-detail';
          if (id.includes('/pages/SmartBooks')) return 'page-smart-books';
          if (id.includes('/pages/AdminAiQuestionBank')) return 'page-admin-ai-qbank';
          if (id.includes('/pages/Chat')) return 'page-chat';
          if (id.includes('/pages/AdminSmartSolve')) return 'page-admin-smart-solve';
          if (id.includes('/pages/VideoCourse')) return 'page-video-course';
          if (id.includes('/pages/AiQuestionPractice')) return 'page-ai-question-practice';
          if (id.includes('/pages/AdminSmartBookUnitQA')) return 'page-admin-unit-qa';
          if (id.includes('/pages/ExamQuestions')) return 'page-exam-questions';
          if (id.includes('/pages/LectureMaterialsManagement')) return 'page-lecture-materials';
          if (id.includes('/pages/AdminVideoCourse')) return 'page-admin-video-course';
          if (id.includes('/pages/ExamPractice')) return 'page-exam-practice';
          if (id.includes('/pages/TeacherLearningZone')) return 'page-teacher-zone';
          if (id.includes('/pages/AdminAuditoryHall')) return 'page-admin-auditory';
          if (id.includes('/pages/AdminQuestionManagement')) return 'page-admin-qm';
          if (id.includes('/pages/QuestionEditor')) return 'page-question-editor';
        },
      },
      // 限制並行處理數量，降低記憶體峰值
      maxParallelFileOps: 1,
    },
    chunkSizeWarningLimit: 2000,
  },
  server: {
    host: true,
    allowedHosts: [
      ".manuspre.computer",
      ".manus.computer",
      ".manus-asia.computer",
      ".manuscomputer.ai",
      ".manusvm.computer",
      "localhost",
      "127.0.0.1",
    ],
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
    watch: {
      // 減少檔案監聽數量，避免 EMFILE 錯誤
      ignored: [
        "**/.git/**",
        "**/node_modules/**",
        "**/dist/**",
        "**/.manus-logs/**",
        "**/coverage/**",
        "**/.turbo/**",
        "**/.next/**",
      ],
      // 使用輪詢而不是原生監聽，減少系統資源使用
      usePolling: false,
    },
  },
  // 優化開發伺服器效能
  optimizeDeps: {
    // 預打包常用依賴，減少啟動時間
    include: [
      "react",
      "react-dom",
      "react-router-dom",
      "@tanstack/react-query",
    ],
  },
});
