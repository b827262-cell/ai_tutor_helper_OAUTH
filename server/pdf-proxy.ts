import { Router } from "express";

const router = Router();

/**
 * PDF 代理端點
 * 用於繞過 CORS 限制，從 CloudFront 載入 PDF 檔案
 */
router.get("/pdf-proxy", async (req, res) => {
  try {
    const { url } = req.query;

    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Missing or invalid URL parameter" });
    }

    // 驗證 URL 格式
    let targetUrl: URL;
    try {
      targetUrl = new URL(url);
    } catch (error) {
      return res.status(400).json({ error: "Invalid URL format" });
    }

    // 只允許從 CloudFront 載入 PDF
    if (!targetUrl.hostname.includes("cloudfront.net")) {
      return res.status(403).json({ error: "Only CloudFront URLs are allowed" });
    }

    // 對 URL 路徑進行 URL 編碼，支援中文檔名
    const encodedUrl = targetUrl.origin + targetUrl.pathname.split('/').map(segment => {
      // 如果已經編碼則不重複編碼
      try {
        const decoded = decodeURIComponent(segment);
        return encodeURIComponent(decoded);
      } catch {
        return encodeURIComponent(segment);
      }
    }).join('/') + targetUrl.search;
    
    // 從 CloudFront 獲取 PDF
    const response = await fetch(encodedUrl);

    if (!response.ok) {
      return res.status(response.status).json({
        error: `Failed to fetch PDF: ${response.statusText}`,
      });
    }

    // 設置 CORS 頭
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    // 設置內容類型
    const contentType = response.headers.get("content-type") || "application/pdf";
    res.setHeader("Content-Type", contentType);

    // 設置緩存頭（PDF 通常不會變動）
    res.setHeader("Cache-Control", "public, max-age=31536000");

    // 串流 PDF 內容
    const buffer = await response.arrayBuffer();
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("PDF proxy error:", error);
    res.status(500).json({
      error: "Internal server error",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

// 處理 OPTIONS 請求（CORS preflight）
router.options("/pdf-proxy", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).send();
});

export default router;
