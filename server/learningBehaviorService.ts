import { getDb } from "./db";
import { qaCache, studentLearningSessions, studentBehaviorAlerts } from "../drizzle/schema";
import { eq, and, desc, gte, lte, sql } from "drizzle-orm";

/**
 * 計算問題質量評分（0-100）
 */
export function calculateQuestionQuality(question: string, previousQuestion?: string): number {
  let score = 0;
  
  // 1. 問題長度（20分）
  const length = question.length;
  if (length < 5) {
    score += 0;
  } else if (length < 10) {
    score += 10;
  } else if (length < 20) {
    score += 15;
  } else {
    score += 20;
  }
  
  // 2. 問題完整性（30分）
  // 檢查是否包含疑問詞
  const questionWords = ['什麼', '為什麼', '如何', '怎麼', '哪些', '誰', '何時', '何地', '是否', '能否', '可以', '請問'];
  const hasQuestionWord = questionWords.some(word => question.includes(word));
  
  if (hasQuestionWord) {
    score += 30;
  } else if (length > 10) {
    // 沒有疑問詞但長度足夠，可能是陳述句形式的問題
    score += 20;
  } else {
    // 只有關鍵詞
    score += 10;
  }
  
  // 3. 問題相關性（30分）
  if (previousQuestion) {
    const similarity = calculateTextSimilarity(question, previousQuestion);
    if (similarity > 0.3) {
      // 與上一個問題相關
      score += 30;
    } else if (similarity > 0.1) {
      // 部分相關
      score += 15;
    }
  } else {
    // 第一個問題，給予基本分數
    score += 15;
  }
  
  // 4. 問題有意義（20分）
  // 檢查是否包含無意義的字符或重複字符
  const meaninglessPatterns = [
    /(.)\1{3,}/, // 重複字符（例如：aaaa）
    /^[0-9]+$/, // 純數字
    /^[a-zA-Z]+$/, // 純英文字母
    /^[\W_]+$/, // 純符號
  ];
  
  const isMeaningless = meaninglessPatterns.some(pattern => pattern.test(question));
  
  if (!isMeaningless && length > 5) {
    score += 20;
  } else if (!isMeaningless) {
    score += 10;
  }
  
  return Math.min(100, score);
}

/**
 * 計算文字相似度（使用關鍵詞匹配）
 */
function calculateTextSimilarity(text1: string, text2: string): number {
  // 提取關鍵詞（移除標點符號和空白）
  const keywords1 = extractKeywords(text1);
  const keywords2 = extractKeywords(text2);
  
  if (keywords1.length === 0 || keywords2.length === 0) {
    return 0;
  }
  
  // 計算交集
  const intersection = keywords1.filter(word => keywords2.includes(word));
  
  // 計算相似度（Jaccard 相似度）
  const union = new Set([...keywords1, ...keywords2]);
  return intersection.length / union.size;
}

/**
 * 提取關鍵詞
 */
function extractKeywords(text: string): string[] {
  // 移除標點符號和空白
  const cleaned = text.replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
  
  // 使用簡單的 n-gram 分詞（2-3 字為一組）
  const keywords: string[] = [];
  
  for (let i = 0; i < cleaned.length - 1; i++) {
    keywords.push(cleaned.substring(i, i + 2));
    if (i < cleaned.length - 2) {
      keywords.push(cleaned.substring(i, i + 3));
    }
  }
  
  return keywords;
}

/**
 * 檢測重複問題
 */
export async function detectRepeatedQuestions(
  userId: number,
  question: string,
  timeWindow: number = 3600000 // 1小時（毫秒）
): Promise<{ isRepeated: boolean; count: number; similarity: number }> {
  const oneHourAgo = new Date(Date.now() - timeWindow).toISOString().slice(0, 19).replace('T', ' ');
  
  // 查詢最近1小時內的問題
  const recentQuestions = await db
    .select()
    .from(qaCache)
    .where(
      and(
        eq(qaCache.createdBy, userId),
        gte(qaCache.createdAt, oneHourAgo)
      )
    )
    .orderBy(desc(qaCache.createdAt))
    .limit(20);
  
  let maxSimilarity = 0;
  let repeatedCount = 0;
  
  for (const record of recentQuestions) {
    const similarity = calculateTextSimilarity(question, record.question);
    
    if (similarity > maxSimilarity) {
      maxSimilarity = similarity;
    }
    
    if (similarity >= 0.9) {
      repeatedCount++;
    }
  }
  
  return {
    isRepeated: repeatedCount >= 3,
    count: repeatedCount,
    similarity: maxSimilarity,
  };
}

/**
 * 檢測問題相關性
 */
export async function detectUnrelatedQuestions(
  userId: number,
  sessionId: string
): Promise<{ isUnrelated: boolean; consecutiveUnrelated: number }> {
  // 查詢當前會話的最近5個問題
  const recentQuestions = await db
    .select()
    .from(qaCache)
    .where(
      and(
        eq(qaCache.createdBy, userId),
        eq(qaCache.sessionId, sessionId)
      )
    )
    .orderBy(desc(qaCache.createdAt))
    .limit(5);
  
  if (recentQuestions.length < 5) {
    return { isUnrelated: false, consecutiveUnrelated: 0 };
  }
  
  // 計算連續問題之間的相關性
  let consecutiveUnrelated = 0;
  
  for (let i = 0; i < recentQuestions.length - 1; i++) {
    const similarity = calculateTextSimilarity(
      recentQuestions[i].question,
      recentQuestions[i + 1].question
    );
    
    if (similarity < 0.1) {
      consecutiveUnrelated++;
    } else {
      break;
    }
  }
  
  return {
    isUnrelated: consecutiveUnrelated >= 4,
    consecutiveUnrelated,
  };
}

/**
 * 檢測學習頻率異常
 */
export async function detectAbnormalFrequency(
  userId: number
): Promise<{ isAbnormal: boolean; type: 'too_frequent' | 'too_infrequent' | null; count: number }> {
  const oneHourAgo = new Date(Date.now() - 3600000).toISOString().slice(0, 19).replace('T', ' ');
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  
  // 檢查1小時內的問題數
  const recentCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(qaCache)
    .where(
      and(
        eq(qaCache.createdBy, userId),
        gte(qaCache.createdAt, oneHourAgo)
      )
    );
  
  const hourlyCount = Number(recentCount[0]?.count || 0);
  
  if (hourlyCount > 20) {
    return {
      isAbnormal: true,
      type: 'too_frequent',
      count: hourlyCount,
    };
  }
  
  // 檢查7天內的問題數
  const weeklyCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(qaCache)
    .where(
      and(
        eq(qaCache.createdBy, userId),
        gte(qaCache.createdAt, sevenDaysAgo)
      )
    );
  
  const weekCount = Number(weeklyCount[0]?.count || 0);
  
  if (weekCount === 0) {
    return {
      isAbnormal: true,
      type: 'too_infrequent',
      count: 0,
    };
  }
  
  return {
    isAbnormal: false,
    type: null,
    count: hourlyCount,
  };
}

/**
 * 創建異常警告
 */
export async function createBehaviorAlert(
  userId: number,
  sessionId: string | null,
  alertType: 'low_quality_questions' | 'repeated_questions' | 'unrelated_questions' | 'abnormal_frequency' | 'suspicious_behavior',
  severity: 'low' | 'medium' | 'high' | 'critical',
  description: string,
  evidence: any
): Promise<void> {
  await db.insert(studentBehaviorAlerts).values({
    userId,
    sessionId,
    alertType,
    severity,
    description,
    evidence: JSON.stringify(evidence),
    isResolved: 0,
  });
}

/**
 * 分析學員學習行為
 */
export async function analyzeLearningBehavior(
  userId: number,
  question: string,
  sessionId: string,
  previousQuestion?: string
): Promise<{
  qualityScore: number;
  alerts: Array<{
    type: string;
    severity: string;
    description: string;
  }>;
}> {
  const alerts: Array<{ type: string; severity: string; description: string }> = [];
  
  // 1. 計算問題質量
  const qualityScore = calculateQuestionQuality(question, previousQuestion);
  
  // 2. 檢測重複問題
  const repeatedCheck = await detectRepeatedQuestions(userId, question);
  if (repeatedCheck.isRepeated) {
    const description = `檢測到您在1小時內重複問了 ${repeatedCheck.count} 次相似的問題（相似度：${(repeatedCheck.similarity * 100).toFixed(1)}%）。建議您查看之前的回答。`;
    alerts.push({
      type: 'repeated_questions',
      severity: 'low',
      description,
    });
    
    await createBehaviorAlert(
      userId,
      sessionId,
      'repeated_questions',
      'low',
      description,
      {
        count: repeatedCheck.count,
        similarity: repeatedCheck.similarity,
        question,
      }
    );
  }
  
  // 3. 檢測問題相關性
  const unrelatedCheck = await detectUnrelatedQuestions(userId, sessionId);
  if (unrelatedCheck.isUnrelated) {
    const description = `檢測到您連續 ${unrelatedCheck.consecutiveUnrelated} 個問題完全不相關。建議您專注於一個主題進行深入學習。`;
    alerts.push({
      type: 'unrelated_questions',
      severity: 'medium',
      description,
    });
    
    await createBehaviorAlert(
      userId,
      sessionId,
      'unrelated_questions',
      'medium',
      description,
      {
        consecutiveUnrelated: unrelatedCheck.consecutiveUnrelated,
      }
    );
  }
  
  // 4. 檢測學習頻率異常
  const frequencyCheck = await detectAbnormalFrequency(userId);
  if (frequencyCheck.isAbnormal) {
    let description = '';
    let severity: 'low' | 'medium' = 'low';
    
    if (frequencyCheck.type === 'too_frequent') {
      description = `檢測到您在1小時內提問了 ${frequencyCheck.count} 個問題。建議您合理安排學習時間，避免過度疲勞。`;
    } else {
      description = `檢測到您已經超過7天沒有學習。建議您保持規律的學習習慣。`;
    }
    
    alerts.push({
      type: 'abnormal_frequency',
      severity,
      description,
    });
    
    await createBehaviorAlert(
      userId,
      sessionId,
      'abnormal_frequency',
      severity,
      description,
      {
        type: frequencyCheck.type,
        count: frequencyCheck.count,
      }
    );
  }
  
  // 5. 檢測可疑行為
  if (qualityScore < 30 && question.length < 5) {
    const description = `檢測到您的問題質量較低（評分：${qualityScore}/100）。建議您提出更具體、更完整的問題。`;
    alerts.push({
      type: 'suspicious_behavior',
      severity: 'high',
      description,
    });
    
    await createBehaviorAlert(
      userId,
      sessionId,
      'suspicious_behavior',
      'high',
      description,
      {
        qualityScore,
        question,
      }
    );
  }
  
  return {
    qualityScore,
    alerts,
  };
}
