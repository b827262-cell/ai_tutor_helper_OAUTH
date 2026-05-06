/**
 * 問答快取服務
 * 通過文字相似度匹配減少 LLM Token 消耗
 */

import { getDb } from "./db";
import { qaCache } from "../drizzle/schema";
import { eq, desc, and, sql, or, like } from "drizzle-orm";

// 預設相似度閘值（0-1 之間，越接近 1 表示越相似）
// 提高到 0.75 避免「民法無效撤銷」vs「民法侵權行為」這類同法科但不同主題的誤命中
const DEFAULT_SIMILARITY_THRESHOLD = 0.75;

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
 * 提取文字中的關鍵詞（改良版：支持中文滑動窗口分詞 + 停用詞過濾）
 */
const STOP_WORDS = new Set([
  '要', '怎', '樣', '怎麼', '如何', '怎樣', '怎辦', '如何', '我', '你', '他', '她', '我們', '你們',
  '請', '問', '請問', '請問一下', '請問', '就', '也', '都', '可以', '就是', '是', '的', '了',
  '在', '被', '對', '對於', '關於', '有', '沒有', '要', '能', '會', '可', '將', '有一個', '這個',
  '那個', '一個', '一些', '對于', '關於', '這', '那', '呢', '啊', '吧', '嗦', '呢', '呢', '呀', '呀', '呀',
  '先', '後', '再', '又', '也是', '還是', '或者', '並且', '因為', '所以', '不過', '但是', '然而',
  '一般', '通常', '主要', '重要', '對', '對於', '有關', '詳細', '說明', '解釋', '分析', '分析',
]);

/**
 * 常見法律/考試相關詞彙詞典（用於優先匹配）
 */
const DOMAIN_WORDS = [
  // 法律科目
  '民法', '刑法', '行政法', '民訴', '刑訴', '行訴', '民事', '刑事', '行政', '民商法', '商法',
  '憲法', '公法', '公共法', '稅法', '勞動法', '公司法', '特別法', '大法官解釋',
  '六法全書', '六法', '法律', '法規', '條文', '法条', '設立', '消滅', '時效', '時效消滅',
  // 考試相關
  '準備', '考試', '考科', '考驗', '公務員', '律師', '司法官', '法官', '檢察官', '考試院',
  '大學考試', '研究所', '考古題', '考驗題', '答題', '解題', '筆試', '口試',
  // 學習相關
  '記心', '記心', '理解', '註意', '重點', '摘要', '整理', '複習', '測驗', '考點',
  '考試重點', '考試技巧', '考試策略', '考試方法',
];

function extractKeywords(text: string): string[] {
  const keywords = new Set<string>();
  
  // 1. 優先匹配專業詞彙（確保民法、刑法等重要詞彙被正確識別）
  for (const word of DOMAIN_WORDS) {
    if (text.includes(word)) {
      keywords.add(word);
    }
  }
  
  // 2. 移除標點符號和空白
  const cleaned = text.replace(/[，。！？、；：「」『』（）《》\s]+/g, ' ');
  
  // 3. 按空格分割的詞彙
  const spaceWords = cleaned.split(' ').filter(w => w.length >= 2 && !STOP_WORDS.has(w));
  spaceWords.forEach(w => keywords.add(w));
  
  // 4. 滑動窗口分詞：僅提取 2-3 字的中文詞組（與專業詞彙匹配的才保留）
  const chineseOnly = text.replace(/[^\u4e00-\u9fff]/g, '');
  for (let len = 2; len <= 3; len++) {
    for (let i = 0; i <= chineseOnly.length - len; i++) {
      const word = chineseOnly.substring(i, i + len);
      // 只保留不在停用詞中的詞組
      if (!STOP_WORDS.has(word) && word.length >= 2) {
        keywords.add(word);
      }
    }
  }
  
  return Array.from(keywords).slice(0, 40); // 最多取 40 個關鍵詞
}

/**
 * 計算關鍵詞匹配度（改良版：使用 Jaccard 相似度）
 */
function calculateKeywordMatch(keywords1: string[], keywords2: string[]): number {
  if (keywords1.length === 0 || keywords2.length === 0) {
    return 0;
  }

  const set1 = new Set(keywords1);
  const set2 = new Set(keywords2);
  
  // 計算交集
  let intersectionCount = 0;
  for (const kw of set1) {
    // 完全匹配或包含關係
    for (const kw2 of set2) {
      if (kw === kw2 || kw.includes(kw2) || kw2.includes(kw)) {
        intersectionCount++;
        break;
      }
    }
  }
  
  // Jaccard 相似度 = 交集 / 聯集
  const unionCount = set1.size + set2.size - intersectionCount;
  return unionCount > 0 ? intersectionCount / unionCount : 0;
}

/**
 * 法科主題分組（同組的詞彙屬於同一個主題，不同組的詞彙屬於不同主題）
 * 若問題同時包含多個不同主題的關鍵詞，應跳過快取
 */
const TOPIC_GROUPS: string[][] = [
  ['民法', '民事', '民商法', '商法'],
  ['刑法', '刑事', '刑訴'],
  ['行政法', '行政', '行訴'],
  ['憲法', '公法', '公共法'],
  ['稅法'],
  ['勞動法'],
  ['公司法'],
  ['民訴'],
];

/**
 * 偵測問題是否包含多個不同主題（例如同時問民法和刑法）
 * 若是，應跳過快取直接問 LLM
 */
function hasMultipleTopics(question: string): boolean {
  const matchedGroups = new Set<number>();
  for (let i = 0; i < TOPIC_GROUPS.length; i++) {
    for (const word of TOPIC_GROUPS[i]) {
      if (question.includes(word)) {
        matchedGroups.add(i);
        break;
      }
    }
  }
  // 若問題命中 2 個以上不同主題群組，視為多主題問題
  return matchedGroups.size >= 2;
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

    // 偵測多主題問題：若問題同時包含多個不同法科／主題，跳過快取直接問 LLM
    if (hasMultipleTopics(question)) {
      console.log("[QA Cache] ❗ 偵測到多主題問題，跳過快取直接問 LLM");
      return null;
    }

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
      // 計算文字相似度（Levenshtein）
      const textSimilarity = calculateTextSimilarity(question, record.question);
      
      // 計算關鍵詞匹配度（Jaccard）
      const recordKeywords = extractKeywords(record.question);
      const keywordMatch = calculateKeywordMatch(queryKeywords, recordKeywords);
      
      // 綜合相似度 = 文字相似度 * 0.4 + 關鍵詞匹配度 * 0.6
      let similarity = textSimilarity * 0.4 + keywordMatch * 0.6;
      
      // 專業詞彙保護機制（只做減分，不做加分）：
      // 若兩題的核心法科詞彙不同（如「民法」vs「刑法」），強制降低相似度，避免跨法科誤命中
      // 注意：不做加分，避免「民法無效」vs「民法侵權行為」這種同法科但不同主題的誤判
      const queryDomainWords = queryKeywords.filter(k => DOMAIN_WORDS.includes(k));
      const recordDomainWords = recordKeywords.filter(k => DOMAIN_WORDS.includes(k));
      if (queryDomainWords.length > 0 && recordDomainWords.length > 0) {
        const domainIntersection = queryDomainWords.filter(k => recordDomainWords.includes(k));
        const domainUnion = new Set([...queryDomainWords, ...recordDomainWords]);
        const domainJaccard = domainIntersection.length / domainUnion.size;
        
        if (domainJaccard < 0.5) {
          // 核心法科詞彙不匹配（如「民法」vs「刑法」）：強制減分
          similarity = Math.max(0, similarity - 0.3);
        }
        // 注意：不做加分！只有文字和關鍵字本身夠相似才能命中
      }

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

    // 截斷過長的內容，避免超過 TEXT 欄位的 65535 字元限制
    const MAX_TEXT_LENGTH = 60000;
    const safeQuestion = question.length > MAX_TEXT_LENGTH ? question.substring(0, MAX_TEXT_LENGTH) : question;
    const safeAnswer = answer.length > MAX_TEXT_LENGTH ? answer.substring(0, MAX_TEXT_LENGTH) : answer;
    if (question.length > MAX_TEXT_LENGTH) {
      console.warn(`[saveToCache] question 截斷: ${question.length} -> ${MAX_TEXT_LENGTH}`);
    }
    if (answer.length > MAX_TEXT_LENGTH) {
      console.warn(`[saveToCache] answer 截斷: ${answer.length} -> ${MAX_TEXT_LENGTH}`);
    }

    // 保存到快取
    const result = await database.insert(qaCache).values({
      question: safeQuestion,
      answer: safeAnswer,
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
  search?: string;
  sortBy?: "hitCount" | "createdAt" | "updatedAt";
  sortOrder?: "asc" | "desc";
}): Promise<any[]> {
  try {
    const database = await getDb();
    if (!database) {
      return [];
    }

    const { category, limit = 20, offset = 0, searchQuery, search, sortBy = "createdAt", sortOrder = "desc" } = options || {};
    const effectiveSearch = search || searchQuery;

    // 構建查詢條件
    const conditions = [];
    if (category) {
      conditions.push(eq(qaCache.category, category));
    }
    if (effectiveSearch) {
      conditions.push(
        or(
          like(qaCache.question, `%${effectiveSearch}%`),
          like(qaCache.answer, `%${effectiveSearch}%`)
        )
      );
    }

    // 排序邏輯
    const { asc } = await import("drizzle-orm");
    let orderClause;
    if (sortBy === "hitCount") {
      orderClause = sortOrder === "asc" ? asc(qaCache.hitCount) : desc(qaCache.hitCount);
    } else if (sortBy === "updatedAt") {
      orderClause = sortOrder === "asc" ? asc(qaCache.updatedAt) : desc(qaCache.updatedAt);
    } else {
      orderClause = sortOrder === "asc" ? asc(qaCache.createdAt) : desc(qaCache.createdAt);
    }

    // 獲取記錄
    const records = await database
      .select()
      .from(qaCache)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(orderClause)
      .limit(limit)
      .offset(offset);

    return records;
  } catch (error) {
    console.error("[getAllCache] 獲取失敗:", error);
    return [];
  }
}

/**
 * 計算快取記錄總數
 */
export async function countCache(options?: {
  category?: string;
  search?: string;
}): Promise<number> {
  try {
    const database = await getDb();
    if (!database) return 0;

    const { category, search } = options || {};
    const conditions = [];
    if (category) {
      conditions.push(eq(qaCache.category, category));
    }
    if (search) {
      conditions.push(
        or(
          like(qaCache.question, `%${search}%`),
          like(qaCache.answer, `%${search}%`)
        )
      );
    }

    const [result] = await database
      .select({ count: sql<number>`count(*)` })
      .from(qaCache)
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    return Number(result?.count ?? 0);
  } catch (error) {
    console.error("[countCache] 計算失敗:", error);
    return 0;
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
        and(
          eq(qaCache.category, 'exam'),
          sql`${qaCache.year} IS NOT NULL`
        )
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
        and(
          eq(qaCache.category, 'exam'),
          sql`${qaCache.subject} IS NOT NULL`
        )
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
