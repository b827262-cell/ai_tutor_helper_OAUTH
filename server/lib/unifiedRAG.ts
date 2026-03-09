/**
 * 統一 RAG 查詢函數
 * 整合四個知識來源：
 * 1. 六法法條（law_articles）
 * 2. 考題庫（exam_questions + exam_subjects）
 * 3. 知識庫向量（knowledge_chunks）
 * 4. QA 快取（qa_cache）—由 qaCacheService 處理，此處不重複
 *
 * 使用方式：
 *   const result = await queryUnifiedRAG(question, { userId });
 *   // 將 result.contextBlock 注入 System Prompt
 */

import { getDb } from "../db";
import {
  lawArticles,
  examQuestions,
  examSubjects,
  knowledgeChunks,
  materialContents,
  teacherMaterials,
} from "../../drizzle/schema";
import { and, eq, like, or, inArray } from "drizzle-orm";

// ==================== 類型定義 ====================

export interface RAGSource {
  type: "law_article" | "exam_question" | "knowledge_chunk" | "lecture_material";
  title: string;
  content: string;
  score: number;
}

export interface RAGResult {
  /** 組裝好的 Context 字串，可直接注入 System Prompt */
  contextBlock: string;
  /** 來源列表，供前端顯示 */
  sources: RAGSource[];
  /** 是否找到任何相關資料 */
  hasResults: boolean;
}

// ==================== 法律名稱對照表 ====================

// 資料庫實際法律名稱（共 12 部法律）
const LAW_NAME_MAP: Record<string, string[]> = {
  // 資料庫名稱 -> [觸發搜尋的關鍵字別名]
  "中華民國憲法": ["中華民國憲法", "憲法本文"],
  "中華民國憲法增修條文": ["憲法增修條文", "增修條文"],
  "公司法": ["公司法", "公司組織"],
  "刑事訴訟法": ["刑事訴訟法", "刑訴", "刑訴法"],
  "刑法": ["刑法", "刑事法", "刑典"],
  "土地法": ["土地法"],
  "土地稅法": ["土地稅法", "土地稅"],
  "平均地權條例": ["平均地權條例", "平均地權"],
  "民事訴訟法": ["民事訴訟法", "民訴", "民訴法"],
  "民法": ["民法", "民事法", "民事"],
  "行政程序法": ["行政程序法", "行政程序"],
  "行政訴訟法": ["行政訴訟法", "行訴", "行訴法"],
};

// 憲法的統一別名（同時搜尋兩個表）
const CONSTITUTION_ALIASES = ["憲法", "中華民國憲法", "憲法增修條文"];

// 所有法律關鍵字（用於偵測問題是否涉及法條）
const ALL_LAW_KEYWORDS = Object.values(LAW_NAME_MAP).flat();

// ==================== 科目關鍵字對照表 ====================

const SUBJECT_KEYWORDS: Record<string, string[]> = {
  "民法": ["民法", "債權", "物權", "親屬", "繼承", "契約", "侵權行為", "不當得利"],
  "行政法": ["行政法", "行政處分", "行政訴訟", "行政程序", "行政罰", "公法"],
  "會計學": ["會計", "財務報表", "資產負債", "損益", "現金流量", "折舊"],
  "憲法": ["憲法", "基本權利", "人民權利", "司法院", "立法院", "行政院"],
};

// ==================== 工具函數 ====================

/**
 * 從問題中偵測涉及的法律名稱
 */
function detectLawNames(question: string): string[] {
  const detected: string[] = [];
  
  // 憲法特殊處理：偵測到「憲法」時同時搜尋兩個表
  if (CONSTITUTION_ALIASES.some(alias => question.includes(alias))) {
    detected.push("中華民國憲法");
    detected.push("中華民國憲法增修條文");
  }
  
  for (const [canonicalName, aliases] of Object.entries(LAW_NAME_MAP)) {
    // 憲法已經處理過，跳過
    if (canonicalName.includes("憲法")) continue;
    if (aliases.some(alias => question.includes(alias))) {
      detected.push(canonicalName);
    }
  }
  return [...new Set(detected)];
}

/**
 * 從問題中偵測條號（例如：第 184 條、第184條、184條）
 */
function detectArticleNumbers(question: string): string[] {
  const patterns = [
    /第\s*(\d+(?:-\d+)?)\s*條/g,  // 第 184 條、第184條、第184-1條
    /(\d+)\s*條/g,                  // 184條
  ];
  const numbers: string[] = [];
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(question)) !== null) {
      numbers.push(match[1]);
    }
  }
  return [...new Set(numbers)];
}

/**
 * 從問題中提取關鍵字（用於知識庫搜尋）
 */
function extractSearchKeywords(question: string): string[] {
  // 移除標點符號
  const clean = question.replace(/[\s\?\!\。\,\，\？\！\、\；\：\「\」\『\』\（\）\(\)]/g, '');
  const keywords: string[] = [];
  // 提取 2-4 字的子字串
  for (let len = 2; len <= Math.min(4, clean.length); len++) {
    for (let i = 0; i <= clean.length - len; i++) {
      keywords.push(clean.substring(i, i + len));
    }
  }
  return [...new Set(keywords)];
}

// ==================== 法條搜尋 ====================

async function searchLawArticlesForRAG(
  question: string,
  maxResults: number = 5
): Promise<RAGSource[]> {
  const db = await getDb();
  if (!db) return [];

  const detectedLaws = detectLawNames(question);
  const articleNumbers = detectArticleNumbers(question);

  if (detectedLaws.length === 0 && articleNumbers.length === 0) {
    return [];
  }

  const results: RAGSource[] = [];

  try {
    // 策略 1：精確條號搜尋（優先）
    if (detectedLaws.length > 0 && articleNumbers.length > 0) {
      for (const lawName of detectedLaws) {
        for (const num of articleNumbers) {
          const patterns = [
            `第 ${num} 條`,
            `第${num}條`,
            `第 ${num}-1 條`,
          ];
          for (const pattern of patterns) {
            const rows = await db
              .select()
              .from(lawArticles)
              .where(
                and(
                  eq(lawArticles.lawName, lawName),
                  eq(lawArticles.articleNo, pattern)
                )
              )
              .limit(1);

            if (rows.length > 0) {
              results.push({
                type: "law_article",
                title: `${rows[0].lawName} ${rows[0].articleNo}`,
                content: rows[0].content,
                score: 1.0,
              });
            }
          }
        }
      }
    }

    // 策略 2：關鍵字語義搜尋（當沒有精確條號時）
    if (results.length < maxResults) {
      // 優先提取 3-6 字的長關鍵字，語義更清晰，命中率更高
      const cleanQ = question.replace(/[\s\?\!\。\,\，\？\！\、\；\：\「\」\『\』\（\）\(\)]/g, '');
      const longKeywords: string[] = [];
      for (let len = 6; len >= 3; len--) {
        for (let i = 0; i <= cleanQ.length - len; i++) {
          const kw = cleanQ.substring(i, i + len);
          if (/[\u4e00-\u9fff]/.test(kw)) longKeywords.push(kw);
        }
      }
      // 也加入 2 字關鍵字作為補充
      const shortKeywords = extractSearchKeywords(question)
        .filter(k => k.length >= 2 && /[\u4e00-\u9fff]/.test(k));
      const allKeywords = [...new Set([...longKeywords, ...shortKeywords])].slice(0, 8);

      if (allKeywords.length > 0 && detectedLaws.length > 0) {
        for (const lawName of detectedLaws.slice(0, 2)) {
          for (const keyword of allKeywords.slice(0, 5)) {
            const rows = await db
              .select()
              .from(lawArticles)
              .where(
                and(
                  eq(lawArticles.lawName, lawName),
                  like(lawArticles.content, `%${keyword}%`)
                )
              )
              .limit(3);

            for (const row of rows) {
              if (!results.find(r => r.title === `${row.lawName} ${row.articleNo}`)) {
                results.push({
                  type: "law_article",
                  title: `${row.lawName} ${row.articleNo}`,
                  content: row.content,
                  score: 0.7,
                });
              }
            }
            if (results.length >= maxResults) break;
          }
          if (results.length >= maxResults) break;
        }
      }
    }
  } catch (err) {
    console.error("[unifiedRAG] 法條搜尋失敗:", err);
  }

  // 按分數排序，取前 maxResults 筆
  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
}

// ==================== 考題庫搜尋 ====================

async function searchExamQuestionsForRAG(
  question: string,
  maxResults: number = 3
): Promise<RAGSource[]> {
  const db = await getDb();
  if (!db) return [];

  // 偵測問題中的科目關鍵字
  const matchedSubjectNames: string[] = [];
  for (const [subjectName, keywords] of Object.entries(SUBJECT_KEYWORDS)) {
    if (keywords.some(kw => question.includes(kw))) {
      matchedSubjectNames.push(subjectName);
    }
  }

  if (matchedSubjectNames.length === 0) return [];

  const results: RAGSource[] = [];

  try {
    // 查詢對應科目的 ID
    const subjectRows = await db
      .select({ id: examSubjects.id, name: examSubjects.name })
      .from(examSubjects)
      .where(
        inArray(examSubjects.name, matchedSubjectNames)
      );

    if (subjectRows.length === 0) return [];

    const subjectIds = subjectRows.map(s => s.id);
    const keywords = extractSearchKeywords(question);
    const meaningfulKeywords = keywords
      .filter(k => k.length >= 2 && /[\u4e00-\u9fff]/.test(k))
      .slice(0, 5);

    if (meaningfulKeywords.length === 0) return [];

      // 搜尋相關考題（選擇題 + 申論題）
    for (const keyword of meaningfulKeywords.slice(0, 3)) {
      const rows = await db
        .select({
          id: examQuestions.id,
          questionType: examQuestions.questionType,
          questionText: examQuestions.questionText,
          optionA: examQuestions.optionA,
          optionB: examQuestions.optionB,
          optionC: examQuestions.optionC,
          optionD: examQuestions.optionD,
          correctAnswer: examQuestions.correctAnswer,
          explanation: examQuestions.explanation,
          detailedAnswer: examQuestions.detailedAnswer,
          questionAnalysis: examQuestions.questionAnalysis,
          examPointReference: examQuestions.examPointReference,
          year: examQuestions.year,
          subjectId: examQuestions.subjectId,
        })
        .from(examQuestions)
        .where(
          and(
            inArray(examQuestions.subjectId, subjectIds),
            eq(examQuestions.status, "approved"),
            like(examQuestions.questionText, `%${keyword}%`)
          )
        )
        .limit(3);

      for (const row of rows) {
        if (results.find(r => r.title.includes(`#${row.id}`))) continue;

        const subjectName = subjectRows.find(s => s.id === row.subjectId)?.name || "未知科目";
        const isEssay = row.questionType === 'essay';
        const typeLabel = isEssay ? '申論題' : '選擇題';
        let content = `【${subjectName} ${row.year} 年${typeLabel}】
${row.questionText}`;

        if (!isEssay) {
          // 選擇題：顯示選項和答案
          if (row.optionA) content += `
(A) ${row.optionA}`;
          if (row.optionB) content += `
(B) ${row.optionB}`;
          if (row.optionC) content += `
(C) ${row.optionC}`;
          if (row.optionD) content += `
(D) ${row.optionD}`;
          if (row.correctAnswer) content += `
答案：${row.correctAnswer}`;
          if (row.explanation) content += `
解析：${row.explanation.substring(0, 200)}`;
        } else {
          // 申論題：顯示參考答案和考點
          if (row.detailedAnswer) content += `
參考答案：${row.detailedAnswer.substring(0, 400)}`;
          if (row.questionAnalysis) content += `
試題評析：${row.questionAnalysis.substring(0, 200)}`;
          if (row.examPointReference) content += `
考點：${row.examPointReference}`;
        }

        results.push({
          type: "exam_question",
          title: `${subjectName} ${typeLabel} #${row.id}`,
          content,
          score: isEssay ? 0.75 : 0.8, // 申論題略低分數，優先顯示選擇題
        });
      }
    }
  } catch (err) {
    console.error("[unifiedRAG] 考題搜尋失敗:", err);
  }

  return results.slice(0, maxResults);
}

// ==================== 知識庫搜尋 ====================

async function searchKnowledgeChunksForRAG(
  question: string,
  userId?: number,
  maxResults: number = 3
): Promise<RAGSource[]> {
  const db = await getDb();
  if (!db) return [];

  const keywords = extractSearchKeywords(question);
  const meaningfulKeywords = keywords
    .filter(k => k.length >= 2 && /[\u4e00-\u9fff]/.test(k))
    .slice(0, 8);

  if (meaningfulKeywords.length === 0) return [];

  try {
    // 查詢所有 chunks（限制數量避免過慢）
    const whereConditions = userId
      ? [eq(knowledgeChunks.userId, userId)]
      : [];

    const chunks = await db
      .select({
        id: knowledgeChunks.id,
        chunkText: knowledgeChunks.chunkText,
        documentTitle: knowledgeChunks.documentTitle,
        chunkIndex: knowledgeChunks.chunkIndex,
        category: knowledgeChunks.category,
      })
      .from(knowledgeChunks)
      .where(whereConditions.length > 0 ? and(...whereConditions) : undefined)
      .limit(500);

    if (chunks.length === 0) return [];

    // 計算每個 chunk 的相似度
    const scored = chunks.map(chunk => {
      const textLower = chunk.chunkText.toLowerCase();
      let matchCount = 0;
      for (const kw of meaningfulKeywords) {
        if (textLower.includes(kw)) matchCount++;
      }
      const score = matchCount / meaningfulKeywords.length;
      return { chunk, score };
    });

    const THRESHOLD = 0.25;
    const topChunks = scored
      .filter(s => s.score >= THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxResults);

    return topChunks.map(({ chunk, score }) => ({
      type: "knowledge_chunk" as const,
      title: `${chunk.documentTitle || "教材"} (片段 ${chunk.chunkIndex + 1})`,
      content: chunk.chunkText.substring(0, 400),
      score,
    }));
  } catch (err) {
    console.error("[unifiedRAG] 知識庫搜尋失敗:", err);
    return [];
  }
}

// ==================== 講義知識庫搜尋 ====================

async function searchLectureMaterialsForRAG(
  question: string,
  maxResults: number = 3
): Promise<RAGSource[]> {
  const db = await getDb();
  if (!db) return [];

  const keywords = extractSearchKeywords(question);
  const meaningfulKeywords = keywords
    .filter(k => k.length >= 2 && /[\u4e00-\u9fff]/.test(k))
    .slice(0, 8);

  if (meaningfulKeywords.length === 0) return [];

  try {
    // 從 material_contents 搜尋相關章節
    const contents = await db
      .select({
        id: materialContents.id,
        materialId: materialContents.materialId,
        chapterTitle: materialContents.chapterTitle,
        content: materialContents.content,
        chunkIndex: materialContents.chunkIndex,
      })
      .from(materialContents)
      .limit(300);

    if (contents.length === 0) return [];

    // 計算每個 chunk 的關鍵字命中分數
    const scored = contents.map(c => {
      const textLower = c.content.toLowerCase();
      let matchCount = 0;
      for (const kw of meaningfulKeywords) {
        if (textLower.includes(kw)) matchCount++;
      }
      const score = matchCount / meaningfulKeywords.length;
      return { c, score };
    });

    const THRESHOLD = 0.25;
    const topContents = scored
      .filter(s => s.score >= THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, maxResults);

    if (topContents.length === 0) return [];

    // 取得教材標題
    const materialIds = [...new Set(topContents.map(t => t.c.materialId))];
    const materials = await db
      .select({ id: teacherMaterials.id, title: teacherMaterials.title })
      .from(teacherMaterials)
      .where(inArray(teacherMaterials.id, materialIds));

    const materialMap = new Map(materials.map(m => [m.id, m.title]));

    return topContents.map(({ c, score }) => ({
      type: "lecture_material" as const,
      title: `${materialMap.get(c.materialId) || '講義'}${c.chapterTitle ? ` - ${c.chapterTitle}` : ''}`,
      content: c.content.substring(0, 500),
      score,
    }));
  } catch (err) {
    console.error("[unifiedRAG] 講義知識庫搜尋失敗:", err);
    return [];
  }
}

// ==================== 申論題批改偵測 ====================

/**
 * 偵測是否為「提交申論題作答要求批改」的意圖
 * 例如：「請批改我的作答」、「我的答案是...」、「幫我評分」等
 */
export function detectEssayGradingIntent(question: string): boolean {
  const gradingPatterns = [
    /批改|評分|評改|評閱|幫我改|幫我看|給我評/,
    /我的作答|我的答案|我的回答|我寫的|我的申論/,
    /以下是我的(作答|答案|回答)/,
    /請(幫我)?(批改|評分|評改|評閱)/,
    /這樣(寫|答|回答)(對嗎|正確嗎|可以嗎|如何)/,
    /我的(申論題|申論)作答/,
  ];
  return gradingPatterns.some(p => p.test(question));
}

/**
 * 從問題中提取申論題題目（用於搜尋標準答案）
 * 支援格式：「題目：XXX 我的作答：YYY」或直接包含題目關鍵字
 */
function extractEssayQuestionFromInput(input: string): string {
  // 嘗試提取「題目：」後的內容
  const questionMatch = input.match(/題目[：:](.*?)(?:我的作答|我的答案|作答|答案)[：:]/s);
  if (questionMatch) return questionMatch[1].trim();
  
  // 嘗試提取「請批改」之前的題目內容
  const beforeGrading = input.replace(/請(幫我)?(批改|評分|評改|評閱).*$/s, '').trim();
  if (beforeGrading.length > 10) return beforeGrading;
  
  return input;
}

/**
 * 申論題批改模式：搜尋最相關的申論題標準答案
 */
async function searchEssayStandardAnswers(
  question: string,
  maxResults: number = 2
): Promise<RAGSource[]> {
  const db = await getDb();
  if (!db) return [];

  const results: RAGSource[] = [];

  try {
    const keywords = extractSearchKeywords(question);
    const meaningfulKeywords = keywords
      .filter(k => k.length >= 2 && /[\u4e00-\u9fff]/.test(k))
      .slice(0, 8);

    if (meaningfulKeywords.length === 0) return [];

    // 搜尋申論題（questionType = 'essay'）
    for (const keyword of meaningfulKeywords.slice(0, 5)) {
      const rows = await db
        .select({
          id: examQuestions.id,
          questionType: examQuestions.questionType,
          questionText: examQuestions.questionText,
          detailedAnswer: examQuestions.detailedAnswer,
          questionAnalysis: examQuestions.questionAnalysis,
          examPointReference: examQuestions.examPointReference,
          year: examQuestions.year,
          subjectId: examQuestions.subjectId,
        })
        .from(examQuestions)
        .where(
          and(
            eq(examQuestions.questionType, 'essay'),
            eq(examQuestions.status, 'approved'),
            like(examQuestions.questionText, `%${keyword}%`)
          )
        )
        .limit(2);

      for (const row of rows) {
        if (results.find(r => r.title.includes(`#${row.id}`))) continue;
        if (!row.detailedAnswer) continue;

        let content = `【申論題題目】\n${row.questionText}\n\n【標準參考答案】\n${row.detailedAnswer}`;
        if (row.questionAnalysis) content += `\n\n【試題評析】\n${row.questionAnalysis.substring(0, 300)}`;
        if (row.examPointReference) content += `\n\n【考點命中】\n${row.examPointReference}`;

        results.push({
          type: 'exam_question',
          title: `申論題標準答案 #${row.id}（${row.year || ''}年）`,
          content,
          score: 0.9,
        });

        if (results.length >= maxResults) break;
      }
      if (results.length >= maxResults) break;
    }
  } catch (err) {
    console.error('[unifiedRAG] 申論題標準答案搜尋失敗:', err);
  }

  return results.slice(0, maxResults);
}

// ==================== 主函數 ====================

/**
 * 統一 RAG 查詢
 * @param question 使用者問題
 * @param options 查詢選項
 * @returns RAGResult
 */
export async function queryUnifiedRAG(
  question: string,
  options: {
    userId?: number;
    includeLaw?: boolean;       // 是否搜尋法條（預設：自動偵測）
    includeExam?: boolean;      // 是否搜尋考題（預設：自動偵測）
    includeKnowledge?: boolean; // 是否搜尋知識庫（預設：true）
    maxLawResults?: number;
    maxExamResults?: number;
    maxKnowledgeResults?: number;
  } = {}
): Promise<RAGResult> {
  const {
    userId,
    includeLaw = true,
    includeExam = true,
    includeKnowledge = true,
    maxLawResults = 5,
    maxExamResults = 3,
    maxKnowledgeResults = 3,
  } = options;

  const allSources: RAGSource[] = [];

  // 偵測是否為申論題批改模式
  const isGradingMode = detectEssayGradingIntent(question);

  if (isGradingMode) {
    // 申論題批改模式：專門搜尋申論題標準答案
    const essayQuestion = extractEssayQuestionFromInput(question);
    const essayStandardSources = await searchEssayStandardAnswers(essayQuestion, 2);
    allSources.push(...essayStandardSources);

    // 同時也搜尋相關法條（申論題常涉及法條適用）
    const lawSources = await searchLawArticlesForRAG(essayQuestion, 3);
    allSources.push(...lawSources);

    if (allSources.length === 0) {
      // 找不到相關申論題，提供通用批改指引
      const gradingGuideBlock = `\n\n【申論題批改模式】\n資料庫中未找到相同題目的標準答案。請依據以下原則進行批改：\n1. 論點完整性：是否涵蓋主要法律概念與構成要件\n2. 法條適用：是否正確引用相關法條\n3. 論述結構：是否有清晰的三段論述結構\n4. 實務應用：是否能將法律原則適用於具體事實`;
      return {
        contextBlock: gradingGuideBlock,
        sources: [],
        hasResults: true,
        isGradingMode: true,
      } as any;
    }

    const parts: string[] = [];
    const essaySources = allSources.filter(s => s.title.includes('申論題'));
    const lawSourcesFiltered = allSources.filter(s => s.type === 'law_article');

    if (essaySources.length > 0) {
      parts.push("【資料庫找到的相關申論題標準答案】");
      for (const src of essaySources) {
        parts.push(`▶ ${src.title}\n${src.content}`);
      }
    }
    if (lawSourcesFiltered.length > 0) {
      parts.push("\n【相關法條參考】");
      for (const src of lawSourcesFiltered) {
        parts.push(`▶ ${src.title}\n${src.content}`);
      }
    }

    const gradingContextBlock = `\n\n【申論題批改模式】請依據以下資料，對照標準答案批改學生的作答，給出：①分數評估（满分 100 分）②已涵蓋的考點③缺少的考點④具體改進建議：\n\n${parts.join("\n\n")}`;

    console.log(`[unifiedRAG] 申論批改模式：找到 ${essaySources.length} 筆標準答案，${lawSourcesFiltered.length} 筆法條`);

    return {
      contextBlock: gradingContextBlock,
      sources: allSources,
      hasResults: true,
    };
  }

  // 一般模式：並行搜尋四個來源
  const [lawSources, examSources, knowledgeSources, lectureSources] = await Promise.all([
    includeLaw ? searchLawArticlesForRAG(question, maxLawResults) : Promise.resolve([]),
    includeExam ? searchExamQuestionsForRAG(question, maxExamResults) : Promise.resolve([]),
    includeKnowledge ? searchKnowledgeChunksForRAG(question, userId, maxKnowledgeResults) : Promise.resolve([]),
    searchLectureMaterialsForRAG(question, 3),
  ]);

  allSources.push(...lawSources, ...examSources, ...knowledgeSources, ...lectureSources);

  if (allSources.length === 0) {
    return { contextBlock: "", sources: [], hasResults: false };
  }

  // 組裝 Context Block
  const parts: string[] = [];

  if (lawSources.length > 0) {
    parts.push("【相關法條】");
    for (const src of lawSources) {
      parts.push(`▶ ${src.title}\n${src.content}`);
    }
  }

  if (examSources.length > 0) {
    const essaySources = examSources.filter(s => s.title.includes('申論題'));
    const mcSources = examSources.filter(s => !s.title.includes('申論題'));
    
    if (mcSources.length > 0) {
      parts.push("\n【相關選擇考題】");
      for (const src of mcSources) {
        parts.push(`▶ ${src.title}\n${src.content}`);
      }
    }
    if (essaySources.length > 0) {
      parts.push("\n【相關申論考題（參考答題方向）】");
      for (const src of essaySources) {
        parts.push(`▶ ${src.title}\n${src.content}`);
      }
    }
  }

  if (knowledgeSources.length > 0) {
    parts.push("\n【相關教材內容】");
    for (const src of knowledgeSources) {
      parts.push(`▶ ${src.title}\n${src.content}`);
    }
  }

  if (lectureSources.length > 0) {
    parts.push("\n【講義知識庫】");
    for (const src of lectureSources) {
      parts.push(`▶ ${src.title}\n${src.content}`);
    }
  }

  const contextBlock = `\n\n以下是系統自動檢索到的相關資料，請優先依據這些資料回答，若資料不足再補充你的知識：\n\n${parts.join("\n\n")}`;

  console.log(`[unifiedRAG] 查詢完成：法條 ${lawSources.length} 筆，考題 ${examSources.length} 筆，知識庫 ${knowledgeSources.length} 筆，講義 ${lectureSources.length} 筆`);

  return {
    contextBlock,
    sources: allSources,
    hasResults: true,
  };
}

/**
 * 將 RAG 來源格式化為前端可顯示的標籤字串
 */
export function formatSourcesForDisplay(sources: RAGSource[]): string {
  if (sources.length === 0) return "";

  const labels = sources.map(src => {
    switch (src.type) {
      case "law_article": return `📜 ${src.title}`;
      case "exam_question": return `📝 ${src.title}`;
      case "knowledge_chunk": return `📚 ${src.title}`;
      case "lecture_material": return `📖 ${src.title}`;
    }
  });

  return `\n\n---\n**參考來源：** ${labels.join("　|　")}`;
}
