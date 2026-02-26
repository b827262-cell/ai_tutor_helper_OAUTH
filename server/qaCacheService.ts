/**
 * 問答快取服務
 * 通過文字相似度匹配減少 LLM Token 消耗
 */

import { getDb } from "./db";
import { qaCache } from "../drizzle/schema";
import { eq, desc, and, sql, or, like } from "drizzle-orm";

// 預設相似度閘值（0-1 之間，越接近 1 表示越相似）
const DEFAULT_SIMILARITY_THRESHOLD = 0.6;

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
      if (!isNaN(threshold) && threshold >= 0.5 && threshold <= 0.95) {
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
 * 計算兩個字串的 Levenshtein 距離（編輯距離）
 */
function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  // 初始化矩陣
  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  // 計算編輯距離
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // 刪除
        matrix[i][j - 1] + 1, // 插入
        matrix[i - 1][j - 1] + cost // 替換
      );
    }
  }

  return matrix[len1][len2];
}

/**
 * 計算兩個字串的相似度（0-1 之間）
 * 使用 Levenshtein 距離計算
 */
function calculateTextSimilarity(text1: string, text2: string): number {
  // 正規化文字：移除空白、轉小寫
  const normalized1 = text1.replace(/\s+/g, "").toLowerCase();
  const normalized2 = text2.replace(/\s+/g, "").toLowerCase();

  // 如果兩個字串完全相同，相似度為 1
  if (normalized1 === normalized2) {
    return 1.0;
  }

  // 計算編輯距離
  const distance = levenshteinDistance(normalized1, normalized2);
  const maxLength = Math.max(normalized1.length, normalized2.length);

  // 相似度 = 1 - (編輯距離 / 最大長度)
  return 1 - distance / maxLength;
}

/**
 * 提取文字中的關鍵詞（簡單實作）
 */
function extractKeywords(text: string): string[] {
  // 移除標點符號和空白
  const cleaned = text.replace(/[，。！？、；：「」『』（）《》\s]+/g, " ");
  
  // 分詞（簡單按空格分割）
  const words = cleaned.split(" ").filter((w) => w.length > 1);
  
  // 返回前 10 個詞
  return words.slice(0, 10);
}

/**
 * 計算關鍵詞匹配度
 */
function calculateKeywordMatch(keywords1: string[], keywords2: string[]): number {
  if (keywords1.length === 0 || keywords2.length === 0) {
    return 0;
  }

  let matchCount = 0;
  for (const kw1 of keywords1) {
    for (const kw2 of keywords2) {
      if (kw1.includes(kw2) || kw2.includes(kw1)) {
        matchCount++;
        break;
      }
    }
  }

  return matchCount / Math.max(keywords1.length, keywords2.length);
}

/**
 * 搜尋相似問題
 */
export async function searchSimilarQuestion(
  question: string,
  category?: string,
  searchAllCategories: boolean = false,
  contextType?: string,
  contextId?: string
): Promise<{ question: string; answer: string; similarity: number; cacheId: number; hitCount: number; userId: number | null; createdAt: Date } | null> {
  try {
    const database = await getDb();
    if (!database) {
      console.error("[searchSimilarQuestion] 資料庫連接失敗");
      return null;
    }

    console.log("[QA Cache] 開始搜尋相似問題...");
    console.log("[QA Cache] 問題:", question);
    console.log("[QA Cache] 類別:", category);
    console.log("[QA Cache] 搜尋所有類別:", searchAllCategories);

    // 構建查詢條件
    const conditions = [];
    if (category && !searchAllCategories) {
      conditions.push(eq(qaCache.category, category));
    }

    // 獲取所有快取記錄
    const cacheRecords = await database
      .select()
      .from(qaCache)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(qaCache.createdAt))
      .limit(100); // 限制最多比對 100 筆

    console.log(`[QA Cache] 找到 ${cacheRecords.length} 筆快取記錄`);

    if (cacheRecords.length === 0) {
      console.log("[QA Cache] 沒有找到快取記錄");
      return null;
    }

    // 計算相似度
    const threshold = await getSimilarityThreshold();
    console.log(`[QA Cache] 相似度閾值: ${threshold}`);

    let bestMatch: { question: string; answer: string; similarity: number; cacheId: number; hitCount: number; userId: number | null; createdAt: Date } | null = null;
    let maxSimilarity = 0;

    // 提取查詢問題的關鍵詞
    const queryKeywords = extractKeywords(question);

    for (const record of cacheRecords) {
      // 計算文字相似度
      const textSimilarity = calculateTextSimilarity(question, record.question);
      
      // 計算關鍵詞匹配度
      const recordKeywords = extractKeywords(record.question);
      const keywordMatch = calculateKeywordMatch(queryKeywords, recordKeywords);
      
      // 綜合相似度 = 文字相似度 * 0.7 + 關鍵詞匹配度 * 0.3
      const similarity = textSimilarity * 0.7 + keywordMatch * 0.3;

      console.log(`[QA Cache] 比對: "${record.question.substring(0, 30)}..." 相似度: ${similarity.toFixed(3)}`);

      if (similarity > maxSimilarity) {
        maxSimilarity = similarity;
        
        // 調試日誌：檢查 createdBy 欄位
        console.log(`[QA Cache Debug] record.id=${record.id}, record.createdBy=${record.createdBy}, type=${typeof record.createdBy}`);
        
        bestMatch = {
          question: record.question,
          answer: record.answer,
          similarity,
          cacheId: record.id,
          hitCount: record.hitCount || 0,
          userId: record.createdBy || null,
          createdAt: typeof record.createdAt === 'string' ? new Date(record.createdAt) : record.createdAt,
        };
        
        console.log(`[QA Cache Debug] bestMatch.userId=${bestMatch.userId}`);
      }
    }

    if (bestMatch && maxSimilarity >= threshold) {
      console.log(`[QA Cache] ✅ 快取命中！相似度: ${maxSimilarity.toFixed(3)}`);
      console.log(`[QA Cache] 匹配問題: "${bestMatch.question.substring(0, 50)}..."`);
      return bestMatch;
    }

    console.log(`[QA Cache] ❌ 未找到相似度超過閾值的問題（最高相似度: ${maxSimilarity.toFixed(3)}）`);
    return null;
  } catch (error) {
    console.error("[searchSimilarQuestion] 搜尋失敗:", error);
    return null;
  }
}

/**
 * 保存問答到快取
 */
export async function saveToCache(
  question: string,
  answer: string,
  category: string = "general",
  contextType?: string,
  contextId?: string,
  qualityScore?: number,
  createdBy?: number,
  source?: string,
  year?: string,
  subject?: string,
  standardAnswer?: string,
  image?: string, // 截圖（Base64格式）
  conversationId?: number, // 對話串ID
  sessionId?: string, // 會話ID（UUID）
  messageIndex?: number, // 在對話中的順序
  metadata?: Record<string, unknown>
): Promise<number | boolean> {
  try {
    const database = await getDb();
    if (!database) {
      console.error("[saveToCache] 資料庫連接失敗");
      return false;
    }

    // 檢查是否已存在相同問題
    const existing = await database
      .select()
      .from(qaCache)
      .where(
        and(
          eq(qaCache.question, question),
          eq(qaCache.category, category)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      console.log("[QA Cache] 問題已存在於快取中，跳過保存");
      return true;
    }

    // 保存到快取
    const result = await database.insert(qaCache).values({
      question,
      answer,
      category: category as any,
      contextType,
      contextId,
      qualityScore: qualityScore || 3,
      hitCount: 0,
      tokensSaved: 0,
      source: source as any,
      year,
      subject,
      standardAnswer,
      image, // 截圖
      conversationId, // 對話串ID
      sessionId, // 會話ID
      messageIndex: messageIndex || 0, // 在對話中的順序
      createdBy,
      createdAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
      updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });

    console.log("[QA Cache] ✅ 成功保存到快取");
    return result.insertId ? Number(result.insertId) : true;
  } catch (error) {
    console.error("[saveToCache] 保存失敗:", error);
    return false;
  }
}

/**
 * 更新快取命中次數
 */
export async function updateCacheHitCount(question: string, category: string): Promise<void> {
  try {
    const database = await getDb();
    if (!database) {
      return;
    }

    await database
      .update(qaCache)
      .set({
        hitCount: sql`${qaCache.hitCount} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(qaCache.question, question),
          eq(qaCache.category, category)
        )
      );

    console.log("[QA Cache] 更新命中次數");
  } catch (error) {
    console.error("[updateCacheHitCount] 更新失敗:", error);
  }
}

/**
 * 清理舊的快取記錄（保留最近 1000 筆）
 */
export async function cleanOldCache(): Promise<void> {
  try {
    const database = await getDb();
    if (!database) {
      return;
    }

    // 獲取第 1000 筆記錄的 ID
    const records = await database
      .select({ id: qaCache.id })
      .from(qaCache)
      .orderBy(desc(qaCache.createdAt))
      .limit(1)
      .offset(999);

    if (records.length === 0) {
      return;
    }

    const cutoffId = records[0].id;

    // 刪除 ID 小於 cutoffId 的記錄
    await database
      .delete(qaCache)
      .where(sql`${qaCache.id} < ${cutoffId}`);

    console.log("[QA Cache] 清理舊快取完成");
  } catch (error) {
    console.error("[cleanOldCache] 清理失敗:", error);
  }
}

/**
 * 更新快取節省的 Token 數量
 */
export async function updateTokensSaved(cacheId: number, tokensSaved: number): Promise<void> {
  try {
    const database = await getDb();
    if (!database) {
      return;
    }

    await database
      .update(qaCache)
      .set({
        tokensSaved: sql`COALESCE(${qaCache.tokensSaved}, 0) + ${tokensSaved}`,
        updatedAt: new Date(),
      })
      .where(eq(qaCache.id, cacheId));

    console.log(`[QA Cache] 更新節省 Token 數量: ${tokensSaved}`);
  } catch (error) {
    console.error("[updateTokensSaved] 更新失敗:", error);
  }
}

/**
 * 獲取所有快取記錄（分頁）
 */
export async function getAllCache(options?: {
  category?: string;
  limit?: number;
  offset?: number;
  searchQuery?: string;
}): Promise<any[]> {
  try {
    const database = await getDb();
    if (!database) {
      return [];
    }

    const { category, limit = 20, offset = 0, searchQuery } = options || {};

    // 構建查詢條件
    const conditions = [];
    if (category) {
      conditions.push(eq(qaCache.category, category));
    }
    if (searchQuery) {
      conditions.push(
        or(
          like(qaCache.question, `%${searchQuery}%`),
          like(qaCache.answer, `%${searchQuery}%`)
        )
      );
    }

    // 獲取記錄
    const records = await database
      .select()
      .from(qaCache)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(qaCache.createdAt))
      .limit(limit)
      .offset(offset);

    return records;
  } catch (error) {
    console.error("[getAllCache] 獲取失敗:", error);
    return [];
  }
}

/**
 * 根據 ID 獲取快取記錄
 */
export async function getCacheById(id: number): Promise<any | null> {
  try {
    const database = await getDb();
    if (!database) {
      return null;
    }

    const [record] = await database
      .select()
      .from(qaCache)
      .where(eq(qaCache.id, id))
      .limit(1);

    return record || null;
  } catch (error) {
    console.error("[getCacheById] 獲取失敗:", error);
    return null;
  }
}

/**
 * 更新快取記錄
 */
export async function updateCache(
  id: number,
  updates: {
    question?: string;
    answer?: string;
    category?: string;
    metadata?: Record<string, unknown>;
    source?: string;
    year?: string;
    subject?: string;
  }
): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) {
      return false;
    }

    const updateData: any = {
      ...updates,
      updatedAt: new Date(),
    };

    if (updates.metadata) {
      updateData.metadata = JSON.stringify(updates.metadata);
    }

    await database
      .update(qaCache)
      .set(updateData)
      .where(eq(qaCache.id, id));

    console.log(`[QA Cache] 更新快取記錄 ID: ${id}`);
    return true;
  } catch (error) {
    console.error("[updateCache] 更新失敗:", error);
    return false;
  }
}

/**
 * 刪除快取記錄
 */
export async function deleteCache(id: number): Promise<boolean> {
  try {
    const database = await getDb();
    if (!database) {
      return false;
    }

    await database.delete(qaCache).where(eq(qaCache.id, id));

    console.log(`[QA Cache] 刪除快取記錄 ID: ${id}`);
    return true;
  } catch (error) {
    console.error("[deleteCache] 刪除失敗:", error);
    return false;
  }
}

/**
 * 獲取快取統計資訊
 */
export async function getCacheStats(): Promise<{
  totalCount: number;
  categoryStats: Array<{ category: string; count: number }>;
  recentHits: number;
  totalTokensSaved: number;
}> {
  try {
    const database = await getDb();
    if (!database) {
      return {
        totalCount: 0,
        categoryStats: [],
        recentHits: 0,
        totalTokensSaved: 0,
      };
    }

    // 總數
    const [totalResult] = await database
      .select({ count: sql`COUNT(*)` })
      .from(qaCache);
    const totalCount = Number(totalResult.count);

    // 按類別統計
    const categoryResults = await database
      .select({
        category: qaCache.category,
        count: sql`COUNT(*)`,
      })
      .from(qaCache)
      .groupBy(qaCache.category);

    const categoryStats = categoryResults.map((r) => ({
      category: r.category || "general",
      count: Number(r.count),
    }));

    // 總節省 Token
    const [tokenResult] = await database
      .select({ total: sql`SUM(COALESCE(${qaCache.tokensSaved}, 0))` })
      .from(qaCache);
    const totalTokensSaved = Number(tokenResult.total) || 0;

    // 最近命中數（假設有 hitCount 欄位，如果沒有則返回 0）
    const recentHits = 0;

    return {
      totalCount,
      categoryStats,
      recentHits,
      totalTokensSaved,
    };
  } catch (error) {
    console.error("[getCacheStats] 獲取失敗:", error);
    return {
      totalCount: 0,
      categoryStats: [],
      recentHits: 0,
      totalTokensSaved: 0,
    };
  }
}

/**
 * 獲取熱門問題（按 tokensSaved 排序）
 */
export async function getTopQuestions(limit: number = 10): Promise<any[]> {
  try {
    const database = await getDb();
    if (!database) {
      return [];
    }

    const records = await database
      .select()
      .from(qaCache)
      .orderBy(desc(qaCache.tokensSaved))
      .limit(limit);

    return records;
  } catch (error) {
    console.error("[getTopQuestions] 獲取失敗:", error);
    return [];
  }
}

/**
 * 批量刪除快取記錄
 */
export async function batchDeleteCache(ids: number[]): Promise<void> {
  try {
    const database = await getDb();
    if (!database) {
      return;
    }

    for (const id of ids) {
      await database.delete(qaCache).where(eq(qaCache.id, id));
    }

    console.log(`[QA Cache] 批量刪除快取記錄，數量: ${ids.length}`);
  } catch (error) {
    console.error("[batchDeleteCache] 刪除失敗:", error);
    throw error;
  }
}


/**
 * 獲取申論題列表（支援多條件篩選）
 */
export async function getEssayQuestions(options?: {
  source?: 'past_exam' | 'featured' | 'teacher';
  year?: string;
  subject?: string;
  searchQuery?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  questions: any[];
  total: number;
}> {
  try {
    const database = await getDb();
    if (!database) {
      return { questions: [], total: 0 };
    }

    const {
      source,
      year,
      subject,
      searchQuery,
      limit = 20,
      offset = 0,
    } = options || {};

    // 構建篩選條件
    const conditions: any[] = [];
    
    // 只查詢 category = "exam" 的題目（申論題）
    conditions.push(eq(qaCache.category, "exam"));

    if (source) {
      conditions.push(eq(qaCache.source, source));
    }

    if (year) {
      conditions.push(eq(qaCache.year, year));
    }

    if (subject) {
      conditions.push(eq(qaCache.subject, subject));
    }

    if (searchQuery) {
      conditions.push(like(qaCache.question, `%${searchQuery}%`));
    }

    // 查詢總數
    let countQuery = database
      .select({ count: sql<number>`count(*)` })
      .from(qaCache);
    
    if (conditions.length > 0) {
      countQuery = countQuery.where(and(...conditions)) as any;
    }
    
    const [countResult] = await countQuery;

    const total = Number(countResult?.count || 0);

    // 查詢列表
    let listQuery = database
      .select()
      .from(qaCache);
    
    if (conditions.length > 0) {
      listQuery = listQuery.where(and(...conditions)) as any;
    }
    
    const questions = await listQuery
      .orderBy(desc(qaCache.createdAt))
      .limit(limit)
      .offset(offset);

    console.log(`[getEssayQuestions] 找到 ${questions.length} 筆申論題，總共 ${total} 筆`);

    return { questions, total };
  } catch (error) {
    console.error("[getEssayQuestions] 獲取申論題列表失敗:", error);
    return { questions: [], total: 0 };
  }
}

/**
 * 獲取申論題的年份列表
 */
export async function getEssayYears(): Promise<string[]> {
  try {
    const database = await getDb();
    if (!database) {
      return [];
    }

    const results = await database
      .selectDistinct({ year: qaCache.year })
      .from(qaCache)
      .where(
        sql`${qaCache.year} IS NOT NULL`
      )
      .orderBy(desc(qaCache.year));

    return results.map(r => r.year).filter(Boolean) as string[];
  } catch (error) {
    console.error("[getEssayYears] 獲取年份列表失敗:", error);
    return [];
  }
}

/**
 * 獲取申論題的考科列表
 */
export async function getEssaySubjects(): Promise<string[]> {
  try {
    const database = await getDb();
    if (!database) {
      return [];
    }

    const results = await database
      .selectDistinct({ subject: qaCache.subject })
      .from(qaCache)
      .where(
        sql`${qaCache.subject} IS NOT NULL`
      )
      .orderBy(qaCache.subject);

    return results.map(r => r.subject).filter(Boolean) as string[];
  } catch (error) {
    console.error("[getEssaySubjects] 獲取考科列表失敗:", error);
    return [];
  }
}

/**
 * 隨機獲取一筆申論題
 */
export async function getRandomEssayQuestion(options?: {
  source?: 'past_exam' | 'featured' | 'teacher';
  year?: string;
  subject?: string;
}): Promise<any | null> {
  try {
    const database = await getDb();
    if (!database) {
      return null;
    }

    const { source, year, subject } = options || {};

    // 構建篩選條件
    const conditions: any[] = [];
    
    // 只查詢 category = "exam" 的題目（申論題）
    conditions.push(eq(qaCache.category, "exam"));

    if (source) {
      conditions.push(eq(qaCache.source, source));
    }

    if (year) {
      conditions.push(eq(qaCache.year, year));
    }

    if (subject) {
      conditions.push(eq(qaCache.subject, subject));
    }

    // 隨機獲取一筆
    let query = database
      .select()
      .from(qaCache);
    
    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }
    
    const [question] = await query
      .orderBy(sql`RAND()`)
      .limit(1);

    return question || null;
  } catch (error) {
    console.error("[getRandomEssayQuestion] 隨機獲取申論題失敗:", error);
    return null;
  }
}
