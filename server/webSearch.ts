/**
 * webSearch.ts
 * 多搜尋引擎自動切換機制
 * 優先順序（依免費額度）：Serper (2500/月) → Tavily (1000/月) → Bing (1000/月) → Google (100/天)
 * 當某個 API 回傳錯誤（429 超額、401 無效 Key 等）時，自動切換到下一個
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string; // 來源引擎名稱
}

export interface WebSearchResponse {
  results: SearchResult[];
  engine: string; // 實際使用的引擎
  query: string;
}

// ─── Serper ───────────────────────────────────────────────────────────────────
async function searchWithSerper(query: string, numResults = 5): Promise<SearchResult[]> {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) throw new Error("SERPER_API_KEY not set");

  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "X-API-KEY": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ q: query, num: numResults, gl: "tw", hl: "zh-tw" }),
  });

  if (res.status === 429) throw new Error("SERPER_QUOTA_EXCEEDED");
  if (!res.ok) throw new Error(`Serper error: ${res.status}`);

  const data = await res.json() as any;
  const organic: any[] = data.organic || [];

  return organic.slice(0, numResults).map((item: any) => ({
    title: item.title || "",
    url: item.link || "",
    snippet: item.snippet || "",
    source: "Serper",
  }));
}

// ─── Tavily ───────────────────────────────────────────────────────────────────
async function searchWithTavily(query: string, numResults = 5): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) throw new Error("TAVILY_API_KEY not set");

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      max_results: numResults,
      search_depth: "basic",
      include_answer: false,
    }),
  });

  if (res.status === 429) throw new Error("TAVILY_QUOTA_EXCEEDED");
  if (!res.ok) throw new Error(`Tavily error: ${res.status}`);

  const data = await res.json() as any;
  const results: any[] = data.results || [];

  return results.slice(0, numResults).map((item: any) => ({
    title: item.title || "",
    url: item.url || "",
    snippet: item.content || "",
    source: "Tavily",
  }));
}

// ─── Bing ─────────────────────────────────────────────────────────────────────
async function searchWithBing(query: string, numResults = 5): Promise<SearchResult[]> {
  const apiKey = process.env.BING_SEARCH_API_KEY;
  if (!apiKey) throw new Error("BING_SEARCH_API_KEY not set");

  const params = new URLSearchParams({
    q: query,
    count: String(numResults),
    mkt: "zh-TW",
  });

  const res = await fetch(`https://api.bing.microsoft.com/v7.0/search?${params}`, {
    headers: { "Ocp-Apim-Subscription-Key": apiKey },
  });

  if (res.status === 429) throw new Error("BING_QUOTA_EXCEEDED");
  if (!res.ok) throw new Error(`Bing error: ${res.status}`);

  const data = await res.json() as any;
  const webPages: any[] = data.webPages?.value || [];

  return webPages.slice(0, numResults).map((item: any) => ({
    title: item.name || "",
    url: item.url || "",
    snippet: item.snippet || "",
    source: "Bing",
  }));
}

// ─── Google Custom Search ─────────────────────────────────────────────────────
async function searchWithGoogle(query: string, numResults = 5): Promise<SearchResult[]> {
  const apiKey = process.env.GOOGLE_SEARCH_API_KEY;
  const cx = process.env.GOOGLE_SEARCH_CX; // Custom Search Engine ID
  if (!apiKey || !cx) throw new Error("GOOGLE_SEARCH_API_KEY or GOOGLE_SEARCH_CX not set");

  const params = new URLSearchParams({
    key: apiKey,
    cx,
    q: query,
    num: String(Math.min(numResults, 10)),
    lr: "lang_zh-TW",
  });

  const res = await fetch(`https://www.googleapis.com/customsearch/v1?${params}`);

  if (res.status === 429) throw new Error("GOOGLE_QUOTA_EXCEEDED");
  if (!res.ok) throw new Error(`Google error: ${res.status}`);

  const data = await res.json() as any;
  const items: any[] = data.items || [];

  return items.slice(0, numResults).map((item: any) => ({
    title: item.title || "",
    url: item.link || "",
    snippet: item.snippet || "",
    source: "Google",
  }));
}

// ─── 主函數：自動 Fallback ────────────────────────────────────────────────────
const ENGINES = [
  { name: "Serper", fn: searchWithSerper },
  { name: "Tavily", fn: searchWithTavily },
  { name: "Bing", fn: searchWithBing },
  { name: "Google", fn: searchWithGoogle },
];

/**
 * 執行網路搜尋，依優先順序自動切換引擎
 * @param query 搜尋關鍵字
 * @param numResults 最多回傳幾筆結果（預設 5）
 * @param options 選項（userId, isAdmin 用於記錄用量）
 * @returns WebSearchResponse 或 null（所有引擎都失敗時）
 */
export async function webSearch(
  query: string,
  numResults = 5,
  options?: { userId?: number; isAdmin?: boolean }
): Promise<WebSearchResponse | null> {
  for (const engine of ENGINES) {
    try {
      console.log(`[webSearch] Trying ${engine.name} for query: "${query}"`);
      const results = await engine.fn(query, numResults);
      if (results.length > 0) {
        console.log(`[webSearch] ${engine.name} returned ${results.length} results`);
        // 記錄搜尋用量到資料庫
        if (options?.userId) {
          try {
            const { getDb } = await import('./db');
            const db = getDb();
            await db.execute(
              `INSERT INTO web_search_logs (user_id, engine, query, result_count, success, is_admin) VALUES (?, ?, ?, ?, 1, ?)`,
              [options.userId, engine.name, query.slice(0, 500), results.length, options.isAdmin ? 1 : 0]
            );
          } catch (logErr) {
            console.warn('[webSearch] 記錄搜尋用量失敗:', logErr);
          }
        }
        return { results, engine: engine.name, query };
      }
      console.log(`[webSearch] ${engine.name} returned 0 results, trying next...`);
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes("not set")) {
        // API Key 未設定，跳過這個引擎
        console.log(`[webSearch] ${engine.name} skipped (API key not configured)`);
      } else if (msg.includes("QUOTA_EXCEEDED")) {
        console.log(`[webSearch] ${engine.name} quota exceeded, switching to next engine`);
      } else {
        console.warn(`[webSearch] ${engine.name} failed: ${msg}`);
      }
    }
  }

  console.warn("[webSearch] All search engines failed or returned no results");
  return null;
}

/**
 * 將搜尋結果格式化為 LLM 可讀的文字
 */
export function formatSearchResultsForLLM(response: WebSearchResponse): string {
  const lines = [
    `=== 以下是網路搜尋到的參考資料（搜尋引擎：${response.engine}，關鍵字：「${response.query}」）===`,
    "",
  ];

  response.results.forEach((r) => {
    lines.push(`標題：${r.title}`);
    lines.push(`摘要：${r.snippet}`);
    lines.push("");
  });

  lines.push(`=== 參考資料結束 ===`);
  lines.push(`【重要指示】請根據以上參考資料回答學生問題。回答時直接說明內容即可，不要在回答中加入任何引用編號（如[1][2][3]）。若需要提示資訊來源，可在回答最後用一句話說明「以上資訊參考自網路搜尋結果」即可。`);

  return lines.join("\n");
}
