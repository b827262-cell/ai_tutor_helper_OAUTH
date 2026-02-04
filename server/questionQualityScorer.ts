/**
 * 題目品質評分系統
 * 根據題目的完整度、LaTeX 語法正確性等指標自動評分
 */

import { validateLatex } from './latexValidator';

export interface QualityScore {
  totalScore: number; // 總分 (0-100)
  breakdown: {
    completeness: number; // 完整度分數 (0-40)
    latexQuality: number; // LaTeX 語法品質 (0-30)
    contentQuality: number; // 內容品質 (0-30)
  };
  issues: string[]; // 問題列表
  suggestions: string[]; // 改進建議
  grade: 'A' | 'B' | 'C' | 'D' | 'F'; // 評級
}

interface Question {
  id: number;
  question: string;
  explanation: string | null;
  options: any;
  correctAnswer: string;
  category: string | null;
  tags: any;
  difficulty: 'easy' | 'medium' | 'hard';
  questionAnalysis: string | null;
  keyPoints: string | null;
}

/**
 * 計算完整度分數 (0-40)
 * - 題目內容：必須 (0分)
 * - 選項：10分
 * - 正確答案：必須 (0分)
 * - 解析：10分
 * - 分類：5分
 * - 標籤：5分
 * - 難度：必須 (0分)
 * - 題目分析：5分
 * - 考點命中：5分
 */
function calculateCompletenessScore(question: Question): { score: number; issues: string[]; suggestions: string[] } {
  let score = 0;
  const issues: string[] = [];
  const suggestions: string[] = [];

  // 檢查選項（10分）
  if (question.options && typeof question.options === 'object') {
    const optionCount = Object.keys(question.options).length;
    if (optionCount >= 4) {
      score += 10;
    } else if (optionCount >= 2) {
      score += 5;
      issues.push('選項數量不足（建議至少 4 個選項）');
      suggestions.push('添加更多選項以提高題目品質');
    } else {
      issues.push('選項數量嚴重不足');
      suggestions.push('添加至少 4 個選項');
    }
  } else {
    issues.push('缺少選項');
    suggestions.push('添加選項');
  }

  // 檢查解析（10分）
  if (question.explanation && question.explanation.trim().length > 0) {
    if (question.explanation.length >= 50) {
      score += 10;
    } else {
      score += 5;
      issues.push('解析內容過於簡短');
      suggestions.push('提供更詳細的解析說明');
    }
  } else {
    issues.push('缺少解析');
    suggestions.push('添加詳細的解析說明');
  }

  // 檢查分類（5分）
  if (question.category && question.category.trim().length > 0) {
    score += 5;
  } else {
    issues.push('缺少分類');
    suggestions.push('為題目添加分類');
  }

  // 檢查標籤（5分）
  if (question.tags && Array.isArray(question.tags) && question.tags.length > 0) {
    score += 5;
  } else if (question.tags && typeof question.tags === 'object' && Object.keys(question.tags).length > 0) {
    score += 5;
  } else {
    issues.push('缺少標籤');
    suggestions.push('為題目添加相關標籤');
  }

  // 檢查題目分析（5分）
  if (question.questionAnalysis && question.questionAnalysis.trim().length > 0) {
    score += 5;
  } else {
    suggestions.push('添加題目分析（試題評析）');
  }

  // 檢查考點命中（5分）
  if (question.keyPoints && question.keyPoints.trim().length > 0) {
    score += 5;
  } else {
    suggestions.push('添加考點命中資訊');
  }

  return { score, issues, suggestions };
}

/**
 * 計算 LaTeX 語法品質分數 (0-30)
 * - 無 LaTeX：30分（不扣分）
 * - 有 LaTeX 且無錯誤：30分
 * - 有 LaTeX 且有警告：20分
 * - 有 LaTeX 且有錯誤：0-10分（根據錯誤數量）
 */
function calculateLatexQualityScore(question: Question): { score: number; issues: string[]; suggestions: string[] } {
  const issues: string[] = [];
  const suggestions: string[] = [];

  // 檢測題目、解析、選項中的 LaTeX
  const fieldsToCheck = [
    { name: '題目', content: question.question },
    { name: '解析', content: question.explanation || '' },
  ];

  // 添加選項
  if (question.options && typeof question.options === 'object') {
    for (const [key, value] of Object.entries(question.options)) {
      if (typeof value === 'string') {
        fieldsToCheck.push({ name: `選項 ${key}`, content: value });
      }
    }
  }

  let totalErrors = 0;
  let totalWarnings = 0;
  let hasLatex = false;

  for (const field of fieldsToCheck) {
    if (field.content.includes('\\')) {
      hasLatex = true;
      const result = validateLatex(field.content);
      if (result.issues.length > 0) {
        totalErrors += result.issues.length;
        issues.push(`${field.name}中有 ${result.issues.length} 個 LaTeX 語法錯誤`);
      }
      if (result.warnings.length > 0) {
        totalWarnings += result.warnings.length;
      }
    }
  }

  let score = 30;

  if (!hasLatex) {
    // 沒有 LaTeX，不扣分
    score = 30;
  } else if (totalErrors === 0 && totalWarnings === 0) {
    // 有 LaTeX 且無錯誤無警告
    score = 30;
  } else if (totalErrors === 0 && totalWarnings > 0) {
    // 有 LaTeX 且只有警告
    score = 20;
    suggestions.push('修正 LaTeX 語法警告（如將圓括號改為花括號）');
  } else {
    // 有 LaTeX 且有錯誤
    score = Math.max(0, 10 - totalErrors * 2);
    suggestions.push('修正 LaTeX 語法錯誤');
  }

  return { score, issues, suggestions };
}

/**
 * 計算內容品質分數 (0-30)
 * - 題目長度：10分
 * - 解析長度：10分
 * - 內容豐富度：10分
 */
function calculateContentQualityScore(question: Question): { score: number; issues: string[]; suggestions: string[] } {
  let score = 0;
  const issues: string[] = [];
  const suggestions: string[] = [];

  // 檢查題目長度（10分）
  const questionLength = question.question.replace(/<[^>]*>/g, '').trim().length;
  if (questionLength >= 50) {
    score += 10;
  } else if (questionLength >= 20) {
    score += 5;
    issues.push('題目內容較短');
    suggestions.push('提供更詳細的題目描述');
  } else {
    issues.push('題目內容過短');
    suggestions.push('擴充題目內容');
  }

  // 檢查解析長度（10分）
  if (question.explanation) {
    const explanationLength = question.explanation.replace(/<[^>]*>/g, '').trim().length;
    if (explanationLength >= 100) {
      score += 10;
    } else if (explanationLength >= 50) {
      score += 5;
      suggestions.push('提供更詳細的解析說明');
    } else {
      suggestions.push('擴充解析內容');
    }
  }

  // 檢查內容豐富度（10分）
  let richnessScore = 0;

  // 是否包含圖片
  if (question.question.includes('<img') || (question.explanation && question.explanation.includes('<img'))) {
    richnessScore += 3;
  }

  // 是否包含數學公式
  if (question.question.includes('\\') || (question.explanation && question.explanation.includes('\\'))) {
    richnessScore += 3;
  }

  // 是否有題目分析
  if (question.questionAnalysis && question.questionAnalysis.trim().length > 0) {
    richnessScore += 2;
  }

  // 是否有考點命中
  if (question.keyPoints && question.keyPoints.trim().length > 0) {
    richnessScore += 2;
  }

  score += richnessScore;

  if (richnessScore < 5) {
    suggestions.push('添加圖片、數學公式或其他豐富內容');
  }

  return { score, issues, suggestions };
}

/**
 * 計算題目品質分數
 */
export function calculateQuestionQuality(question: Question): QualityScore {
  const completeness = calculateCompletenessScore(question);
  const latexQuality = calculateLatexQualityScore(question);
  const contentQuality = calculateContentQualityScore(question);

  const totalScore = completeness.score + latexQuality.score + contentQuality.score;

  const issues = [
    ...completeness.issues,
    ...latexQuality.issues,
    ...contentQuality.issues,
  ];

  const suggestions = [
    ...completeness.suggestions,
    ...latexQuality.suggestions,
    ...contentQuality.suggestions,
  ];

  // 評級
  let grade: 'A' | 'B' | 'C' | 'D' | 'F';
  if (totalScore >= 90) {
    grade = 'A';
  } else if (totalScore >= 80) {
    grade = 'B';
  } else if (totalScore >= 70) {
    grade = 'C';
  } else if (totalScore >= 60) {
    grade = 'D';
  } else {
    grade = 'F';
  }

  return {
    totalScore,
    breakdown: {
      completeness: completeness.score,
      latexQuality: latexQuality.score,
      contentQuality: contentQuality.score,
    },
    issues,
    suggestions,
    grade,
  };
}
