/**
 * HLS Proxy — 代理 ibrain CloudFront 串流請求
 *
 * 問題：ibrain 的 CloudFront 設定了 Referer 白名單，
 * 只允許來自 https://www.ibrain.com.tw/ 的請求存取 chunklist.m3u8 和 .ts 片段。
 * 直接從瀏覽器請求會因 Referer 不符而 403。
 *
 * 解法：後端代理所有 HLS 請求，自動加上正確的 Referer，
 * 並將 m3u8 內容中的相對路徑改寫為 proxy URL。
 */

import { Router, Request, Response } from "express";
import https from "https";
import http from "http";

const hlsProxyRouter = Router();

// 允許代理的網域白名單（安全限制）
const ALLOWED_DOMAINS = [
  "cloudfront.net",
  "ibrain.com.tw",
];

function isAllowedUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return ALLOWED_DOMAINS.some(domain => parsed.hostname.endsWith(domain));
  } catch {
    return false;
  }
}

function fetchWithReferer(targetUrl: string): Promise<{ data: Buffer; contentType: string; statusCode: number }> {
  return new Promise((resolve, reject) => {
    const lib = targetUrl.startsWith("https") ? https : http;
    const req = (lib as typeof https).get(
      targetUrl,
      {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Referer": "https://www.ibrain.com.tw/",
          "Origin": "https://www.ibrain.com.tw",
        },
      },
      (res) => {
        // 處理重導向
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          fetchWithReferer(res.headers.location).then(resolve).catch(reject);
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            data: Buffer.concat(chunks),
            contentType: res.headers["content-type"] || "application/octet-stream",
            statusCode: res.statusCode || 200,
          });
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("Timeout")); });
  });
}

/**
 * GET /api/hls-proxy?url=<encoded_url>
 * 代理 HLS m3u8 和 TS 片段請求
 */
hlsProxyRouter.get("/hls-proxy", async (req: Request, res: Response) => {
  const targetUrl = req.query.url as string;

  if (!targetUrl) {
    res.status(400).json({ error: "缺少 url 參數" });
    return;
  }

  let decodedUrl: string;
  try {
    decodedUrl = decodeURIComponent(targetUrl);
  } catch {
    res.status(400).json({ error: "無效的 URL 格式" });
    return;
  }

  if (!isAllowedUrl(decodedUrl)) {
    res.status(403).json({ error: "不允許代理此網域" });
    return;
  }

  try {
    const { data, contentType, statusCode } = await fetchWithReferer(decodedUrl);

    // 設定 CORS 標頭，允許前端存取
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range");
    res.setHeader("Cache-Control", "public, max-age=300");

    // 如果是 m3u8 文件，需要改寫相對路徑為 proxy URL
    if (contentType.includes("mpegurl") || decodedUrl.endsWith(".m3u8")) {
      let m3u8Content = data.toString("utf8");

      // 取得 base URL（去掉最後的檔名）
      const baseUrl = decodedUrl.substring(0, decodedUrl.lastIndexOf("/") + 1);

      // 改寫 m3u8 中的相對路徑為 proxy URL（非 # 開頭的行）
      m3u8Content = m3u8Content.replace(/^(?!#)([^:\s][^\s]*)$/gm, (match) => {
        if (match.startsWith("http://") || match.startsWith("https://")) {
          return `/api/hls-proxy?url=${encodeURIComponent(match)}`;
        } else {
          const absoluteUrl = baseUrl + match;
          return `/api/hls-proxy?url=${encodeURIComponent(absoluteUrl)}`;
        }
      });

      // 改寫 #EXT-X-KEY 中的 URI="..."（AES-128 加密金鑰 URL）
      m3u8Content = m3u8Content.replace(
        /#EXT-X-KEY:([^\n]*URI=")([^"]+)("[^\n]*)/g,
        (_match, before, keyUri, after) => {
          let proxyKeyUri: string;
          if (keyUri.startsWith("http://") || keyUri.startsWith("https://")) {
            proxyKeyUri = `/api/hls-proxy?url=${encodeURIComponent(keyUri)}`;
          } else {
            proxyKeyUri = `/api/hls-proxy?url=${encodeURIComponent(baseUrl + keyUri)}`;
          }
          return `#EXT-X-KEY:${before}${proxyKeyUri}${after}`;
        }
      );

      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.status(statusCode).send(m3u8Content);
    } else {
      // 其他資源（TS 片段等）直接代理
      res.setHeader("Content-Type", contentType);
      res.status(statusCode).send(data);
    }
  } catch (err: any) {
    console.error("[HLS Proxy] Error:", err.message);
    res.status(500).json({ error: `代理請求失敗：${err.message}` });
  }
});

export default hlsProxyRouter;
