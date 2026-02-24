/**
 * 問答快取服務
 * 通過語義搜尋減少 LLM Token 消耗
 */

import { getDb } from "./db";
import { qaCache } from "../drizzle/schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { invokeLLM } from "./_core/llm";

// Embedding 向量維度（OpenAI text-embedding-3-small 的維度是 1536）
const EMBEDDING_DIMENSION = 1536;

// 預設相似度閘值（0-1 之間，越接近 1 表示越相似）
const DEFAULT_SIMILARITY_THRESHOLD = 0.85;

/**
 * 從資料庫獲取當前的相似度閘值設定
 */
async function getSimilarityThreshold(): Promise<number> {
  try {
    const database = await getDb();
    if (!database) {
      return DEFAULT_SIMILARITY_THRESHOLD;
    }

    const { systemSettings } = await import("../drizzle/schema");
    const { eq } = await import("drizzle-orm");

    const [setting] = await database
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, "qa_cache_similarity_threshold"));

    if (setting && setting.value) {
      const threshold = parseFloat(setting.value);
      if (!isNaN(threshold) && threshold >= 0.7 && threshold <= 0.95) {
        return threshold;
      }
    }

    return DEFAULT_SIMILARITY_THRESHOLD;
  } catch (error) {
    console.error("[getSimilarityThreshold] 獲取閘值設定失敗:", error);
    return DEFAULT_SIMILARITY_THRESHOLD;
  }
}

/**
 * 生成問題的 Embedding 向量
 */
async function generateEmbedding(text: string): Promise<number[]> {
  try {
    // 使用 OpenAI Embedding API
    const response = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY || process.env.BUILT_IN_FORGE_API_KEY}`,
      },
      body: JSON.stringify({
        model: "text-embedding-3-small",
        input: text,
      }),
    });

    if (!response.ok) {
      throw new Error(`Embedding API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data.data[0].embedding;
  } catch (error) {
    console.error("Failed to generate embedding:", error);
    throw error;
  }
}

/**
 * 計算兩個向量的餘弦相似度
 */
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) {
    throw new Error("Vectors must have the same length");
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 搜尋相似的問題並返回快取答案
 */
export async function searchSimilarQuestion(
  question: string,
  category: "exam" | "knowledge" | "learning_material" | "chapter" | "general",
  contextType?: string,
  contextId?: string
): Promise<{ answer: string; similarity: number; cacheId: number; hitCount: number; userId: number; createdAt: string } | null> {
  try {
    // 1. 生成問題的 Embedding 向量
    const questionEmbedding = await generateEmbedding(question);

    // 2. 獲取資料庫實例
    const database = await getDb();
    if (!database) {
      console.error("[searchSimilarQuestion] 資料庫連線失敗");
      return null;
    }

    // 3. 從資料庫中查詢相同分類的所有快取
    const cacheRecords = await database
      .select()
      .from(qaCache)
      .where(
        and(
          eq(qaCache.category, category),
          contextType ? eq(qaCache.contextType, contextType) : undefined,
          contextId ? eq(qaCache.contextId, contextId) : undefined
        )
      )
      .orderBy(desc(qaCache.hitCount)); // 優先返回命中次數多的

    if (cacheRecords.length === 0) {
      return null;
    }

    // 3. 獲取當前閘值設定（只查詢一次）
    const threshold = await getSimilarityThreshold();

    // 4. 計算相似度並找到最相似的問題
    let bestMatch: { answer: string; similarity: number; cacheId: number; hitCount: number; userId: number; createdAt: string } | null = null;
    let maxSimilarity = 0;

    for (const record of cacheRecords) {
      if (!record.questionEmbedding) {
        continue;
      }

      const cachedEmbedding = record.questionEmbedding as number[];
      const similarity = cosineSimilarity(questionEmbedding, cachedEmbedding);

      if (similarity > maxSimilarity && similarity >= threshold) {
        maxSimilarity = similarity;
        bestMatch = {
          answer: record.answer,
          similarity,
          cacheId: record.id,
          hitCount: record.hitCount || 0, // 當前命中次數
          userId: record.userId, // 原始提問用戶 ID
          createdAt: record.createdAt, // 原始提問時間
        };
      }
    }

    // 5. 如果找到相似的問題，更新命中統計
    if (bestMatch) {
      await database
        .update(qaCache)
        .set({
          hitCount: sql`${qaCache.hitCount} + 1`,
          lastHitAt: new Date().toISOString(),
        })
        .where(eq(qaCache.id, bestMatch.cacheId));
    }

    return bestMatch;
  } catch (error) {
    console.error("Failed to search similar question:", error);
    return null;
  }
}

/**
 * 保存新的問答到快取
 */
export async function saveToCache(
  question: string,
  answer: string,
  category: "exam" | "knowledge" | "learning_material" | "chapter" | "general",
  contextType?: string,
  contextId?: string,
  qualityScore: number = 3,
  createdBy?: number
): Promise<number> {
  try {
    // 1. 生成問題的 Embedding 向量
    const questionEmbedding = await generateEmbedding(question);

    // 2. 獲取資料庫實例
    const database = await getDb();
    if (!database) {
      throw new Error("資料庫連線失敗");
    }

    // 3. 保存到資料庫
    const result = await database.insert(qaCache).values({
      question,
      questionEmbedding: questionEmbedding as any,
      answer,
      category,
      contextType,
      contextId,
      qualityScore,
      createdBy,
    });

    return result[0].insertId;
  } catch (error) {
    console.error("Failed to save to cache:", error);
    throw error;
  }
}

/**
 * 更新快取的 Token 節省統計
 */
export async function updateTokensSaved(cacheId: number, tokensSaved: number): Promise<void> {
  try {
    const database = await getDb();
    if (!database) {
      console.error("[updateTokensSaved] 資料庫連線失敗");
      return;
    }

    await database
      .update(qaCache)
      .set({
        tokensSaved: sql`${qaCache.tokensSaved} + ${tokensSaved}`,
      })
      .where(eq(qaCache.id, cacheId));
  } catch (error) {
    console.error("Failed to update tokens saved:", error);
  }
}

/**
 * 獲取快取統計資訊
 */
export async function getCacheStats(): Promise<{
  totalCached: number;
  totalHits: number;
  totalTokensSaved: number;
  hitRate: number;
}> {
  try {
    const database = await getDb();
    if (!database) {
      console.error("[getCacheStats] 資料庫連線失敗");
      return {
        totalCached: 0,
        totalHits: 0,
        totalTokensSaved: 0,
        hitRate: 0,
      };
    }

    const stats = await database
      .select({
        totalCached: sql<number>`COUNT(*)`,
        totalHits: sql<number>`SUM(${qaCache.hitCount})`,
        totalTokensSaved: sql<number>`SUM(${qaCache.tokensSaved})`,
      })
      .from(qaCache);

    const totalCached = stats[0]?.totalCached || 0;
    const totalHits = stats[0]?.totalHits || 0;
    const totalTokensSaved = stats[0]?.totalTokensSaved || 0;

    // 計算命中率（假設每個快取至少被調用一次）
    const hitRate = totalCached > 0 ? (totalHits / (totalCached + totalHits)) * 100 : 0;

    return {
      totalCached,
      totalHits,
      totalTokensSaved,
      hitRate,
    };
  } catch (error) {
    console.error("Failed to get cache stats:", error);
    return {
      totalCached: 0,
      totalHits: 0,
      totalTokensSaved: 0,
      hitRate: 0,
    };
  }
}
