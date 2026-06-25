import { Router } from "express";

const router = Router();

// 允許代理的圖片來源域名（Word 文件中可能包含的圖片來源）
const ALLOWED_IMG_HOSTS = [
  "ibrain.com.tw",
  "cloudfront.net",
  "amazonaws.com",
  "s3.",
  "storage.",
  "forge.manus.im",
  "manus.im",
  "fd.get.com.tw",
  "get.com.tw",
];

function isAllowedImgHost(hostname: string): boolean {
  return ALLOWED_IMG_HOSTS.some(h => hostname.includes(h));
}

/**
 * 圖片代理端點
 * 用於繞過 CORS 限制，讓 html2canvas 能截取 Word 文件中的外部圖片
 * GET /api/img-proxy?url=https://...
 */
router.get("/img-proxy", async (req, res) => {
  try {
    const { url } = req.query;

    if (!url || typeof url !== "string") {
      return res.status(400).json({ error: "Missing or invalid URL parameter" });
    }

    let targetUrl: URL;
    try {
      targetUrl = new URL(url);
    } catch {
      return res.status(400).json({ error: "Invalid URL format" });
    }

    // 只允許 HTTP/HTTPS
    if (targetUrl.protocol !== "https:" && targetUrl.protocol !== "http:") {
      return res.status(403).json({ error: "Only HTTP/HTTPS URLs are allowed" });
    }

    // 只允許已知的圖片來源域名
    if (!isAllowedImgHost(targetUrl.hostname)) {
      console.warn(`[img-proxy] Blocked host: ${targetUrl.hostname}`);
      return res.status(403).json({ error: `Host not allowed: ${targetUrl.hostname}` });
    }

    // 對路徑進行 URL 編碼，支援中文檔名
    const encodedUrl = targetUrl.origin + targetUrl.pathname.split('/').map(segment => {
      try {
        const decoded = decodeURIComponent(segment);
        return encodeURIComponent(decoded);
      } catch {
        return encodeURIComponent(segment);
      }
    }).join('/') + targetUrl.search;

    const fetchHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Accept": "image/*,*/*",
      "Referer": targetUrl.origin + "/",
    };

    const response = await fetch(encodedUrl, { headers: fetchHeaders });

    if (!response.ok) {
      console.error(`[img-proxy] Fetch failed: ${response.status} for ${url}`);
      return res.status(response.status).json({ error: `Failed to fetch image: ${response.statusText}` });
    }

    // 設置 CORS 頭，允許 html2canvas 讀取
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    // 設置內容類型
    const contentType = response.headers.get("content-type") || "image/jpeg";
    res.setHeader("Content-Type", contentType);

    // 快取 1 小時（圖片通常不會變）
    res.setHeader("Cache-Control", "public, max-age=3600");

    const buffer = await response.arrayBuffer();
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("[img-proxy] Error:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.options("/img-proxy", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).send();
});

export default router;
