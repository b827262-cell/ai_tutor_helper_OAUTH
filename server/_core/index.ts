import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerGoogleDriveRoutes } from "../googleDriveRoutes";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { streamMessageHandler } from "../streamMessage";
import { handleStreamChat } from "../learningMaterialsStream";
import { serveStatic, setupVite } from "./vite";
import { initializeDefaultPdfCategories } from "../db";
import pdfProxyRouter from "../pdf-proxy";
import guiApiRouter from "../guiApiRoutes";
import { startDailyCreditsResetCron } from "../cron/dailyCreditsReset";
import { handleExternalChat } from "../routers/apiKeyRouter";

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
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);
  
  // Google Drive OAuth callback under /api/google-drive/callback
  registerGoogleDriveRoutes(app);
  
  // External API endpoint (API Key 驗證，供第三方系統呼叫)
  app.post("/api/external/chat", handleExternalChat);

  // PDF proxy endpoint
  app.use("/api", pdfProxyRouter);
  
  // GUI API endpoint (簡單的 REST API 給本地端 GUI 使用)
  app.use("/api/gui", guiApiRouter);
  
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

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
