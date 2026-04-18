/**
 * IP 對應 Ollama 區域端點解析器
 * 根據使用者 IP 自動選擇對應的本地 Ollama 伺服器，或 fallback 到 Manus AI
 * 
 * 資料庫欄位（實際）：
 * - ollama_regions: id, name, ollama_endpoint, ollama_model, is_enabled, priority
 * - ollama_region_ip_rules: id, region_id, ip_cidr, is_enabled
 */
import { getDb } from "./db";
import { sql } from "drizzle-orm";
import IPCIDR from "ip-cidr";

export interface OllamaRegionInfo {
  regionId: number;
  regionName: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  isLocal: boolean; // true = 本地 Ollama（免費），false = Manus AI（扣點）
}

/**
 * 從 Express request 取得真實 client IP
 * 支援 X-Forwarded-For、X-Real-IP 等 proxy header
 */
export function getClientIp(req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }): string {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (forwardedFor) {
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    const firstIp = ips.split(",")[0].trim();
    if (firstIp) return firstIp;
  }
  const realIp = req.headers["x-real-ip"];
  if (realIp) {
    return Array.isArray(realIp) ? realIp[0] : realIp;
  }
  return req.socket?.remoteAddress || "127.0.0.1";
}

/**
 * 根據 IP 查詢對應的 Ollama 區域端點
 * 若無匹配規則，回傳 null（表示使用 Manus AI 雲端模型）
 */
export async function resolveOllamaRegionByIp(clientIp: string): Promise<OllamaRegionInfo | null> {
  try {
    const db = await getDb();
    if (!db) return null;

    // 查詢所有啟用的區域及其 IP 規則（按優先順序排序）
    // 使用實際資料庫欄位名稱：name, is_enabled, priority, ip_cidr
    const result = await db.execute(sql`
      SELECT r.id, r.name AS region_name, r.ollama_endpoint, r.ollama_model, r.priority,
             ip.ip_cidr
      FROM ollama_regions r
      JOIN ollama_region_ip_rules ip ON ip.region_id = r.id
      WHERE r.is_enabled = 1 AND ip.is_enabled = 1
      ORDER BY r.priority ASC, r.id ASC
    `);

    const rows = result[0] as Array<{
      id: number;
      region_name: string;
      ollama_endpoint: string;
      ollama_model: string;
      priority: number;
      ip_cidr: string;
    }>;

    // 移除 IPv6 前綴（如 ::ffff:192.168.1.1 → 192.168.1.1）
    const normalizedIp = clientIp.replace(/^::ffff:/, "");

    for (const row of rows) {
      try {
        const cidr = new IPCIDR(row.ip_cidr);
        if (cidr.isValid() && cidr.contains(normalizedIp)) {
          return {
            regionId: row.id,
            regionName: row.region_name,
            ollamaEndpoint: row.ollama_endpoint,
            ollamaModel: row.ollama_model || "gemma4:e4b",
            isLocal: true,
          };
        }
      } catch {
        // 無效的 CIDR 格式，跳過
        console.warn(`[ipRegionResolver] 無效的 CIDR 格式: ${row.ip_cidr}`);
      }
    }

    // 沒有匹配的區域
    return null;
  } catch (error) {
    console.error("[ipRegionResolver] 查詢失敗:", error);
    return null;
  }
}

/**
 * 根據 IP 決定使用哪個 Ollama 端點（含 fallback 到系統設定）
 * @param clientIp 使用者 IP
 * @param defaultOllamaEndpoint 系統預設的 Ollama 端點（來自環境變數）
 * @param defaultModel 系統預設的模型名稱
 */
export async function resolveOllamaEndpoint(
  clientIp: string,
  defaultOllamaEndpoint: string,
  defaultModel: string
): Promise<{ endpoint: string; model: string; regionName: string | null; isLocal: boolean }> {
  const region = await resolveOllamaRegionByIp(clientIp);
  if (region) {
    return {
      endpoint: region.ollamaEndpoint,
      model: region.ollamaModel,
      regionName: region.regionName,
      isLocal: true,
    };
  }
  // fallback 到系統預設
  return {
    endpoint: defaultOllamaEndpoint,
    model: defaultModel,
    regionName: null,
    isLocal: false,
  };
}
