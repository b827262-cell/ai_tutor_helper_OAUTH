import { Router } from "express";

const router = Router();

// 允許的 PDF 來源域名
const ALLOWED_HOSTS = [
  "cloudfront.net",
  "forge.manus.im",
  "manus.im",
  "amazonaws.com",
  "s3.",
  "storage.",
  "fd.get.com.tw",
  "get.com.tw",
];

function isAllowedHost(hostname: string): boolean {
  return ALLOWED_HOSTS.some(h => hostname.includes(h));
}

/**
 * PDF 代理端點
 * 用於繞過 CORS 限制，從 S3/CloudFront 載入 PDF 檔案
 * 支援 Manus S3 presigned URL 和 CloudFront URL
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

    // 只允許 HTTPS
    if (targetUrl.protocol !== "https:") {
      return res.status(403).json({ error: "Only HTTPS URLs are allowed" });
    }

    // 允許已知的 PDF 來源域名
    if (!isAllowedHost(targetUrl.hostname)) {
      console.warn(`[pdf-proxy] Blocked host: ${targetUrl.hostname}`);
      return res.status(403).json({ error: `Host not allowed: ${targetUrl.hostname}` });
    }

    // 對 URL 路徑進行 URL 編碼，支援中文檔名
    const encodedUrl = targetUrl.origin + targetUrl.pathname.split('/').map(segment => {
      try {
        const decoded = decodeURIComponent(segment);
        return encodeURIComponent(decoded);
      } catch {
        return encodeURIComponent(segment);
      }
    }).join('/') + targetUrl.search;

    // 從來源取得 PDF（加入 Referer 和 User-Agent 避免 403）
    const fetchHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "application/pdf,*/*",
    };
    // 若是 get.com.tw 的 PDF，加上 Referer
    if (targetUrl.hostname.includes("get.com.tw")) {
      fetchHeaders["Referer"] = "https://www.get.com.tw/";
    }
    const response = await fetch(encodedUrl, { headers: fetchHeaders });

    if (!response.ok) {
      console.error(`[pdf-proxy] Fetch failed: ${response.status} ${response.statusText} for ${targetUrl.hostname}`);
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

    // presigned URL 有時效性，不要長時間快取
    if (targetUrl.search.includes("X-Amz-Signature") || targetUrl.search.includes("Signature")) {
      res.setHeader("Cache-Control", "private, max-age=300"); // 5 分鐘
    } else {
      res.setHeader("Cache-Control", "public, max-age=31536000");
    }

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
