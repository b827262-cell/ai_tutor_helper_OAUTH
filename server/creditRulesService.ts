/**
 * 扣點規則服務
 * 從資料庫讀取扣點規則，並提供快取機制（60秒 TTL）
 */
import { getDb } from "./db";
import { creditRules } from "../drizzle/schema";
import { eq } from "drizzle-orm";

export interface CreditRule {
  ruleKey: string;
  ruleName: string;
  description: string | null;
  pointCost: number;
  isEnabled: boolean;
  conversationLimit: number | null;
}

// 快取：避免每次請求都查資料庫
let rulesCache: Map<string, CreditRule> | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 60 * 1000; // 60 秒

export async function getCreditRules(): Promise<Map<string, CreditRule>> {
  const now = Date.now();
  if (rulesCache && now < cacheExpiry) {
    return rulesCache;
  }

  const db = await getDb();
  if (!db) return new Map();
  const rows = await db.select().from(creditRules);

  const map = new Map<string, CreditRule>();
  for (const row of rows) {
    map.set(row.ruleKey, {
      ruleKey: row.ruleKey,
      ruleName: row.ruleName,
      description: row.description ?? null,
      pointCost: row.pointCost,
      isEnabled: row.isEnabled === 1,
      conversationLimit: row.conversationLimit ?? null,
    });
  }

  rulesCache = map;
  cacheExpiry = now + CACHE_TTL_MS;
  return map;
}

export async function getCreditRule(ruleKey: string): Promise<CreditRule | null> {
  const rules = await getCreditRules();
  return rules.get(ruleKey) ?? null;
}

/** 取得某規則的扣點數（若未啟用或不存在，回傳 0） */
export async function getRuleCost(ruleKey: string): Promise<number> {
  const rule = await getCreditRule(ruleKey);
  if (!rule || !rule.isEnabled) return 0;
  return rule.pointCost;
}

/** 取得對話則數上限 */
export async function getConversationLimit(): Promise<number> {
  const rule = await getCreditRule("new_conversation");
  return rule?.conversationLimit ?? 10;
}

/** 清除快取（管理員更新規則後呼叫） */
export function invalidateCreditRulesCache() {
  rulesCache = null;
  cacheExpiry = 0;
}
