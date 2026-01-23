/**
 * 題目驗證模組
 * 檢查題目內容完整性，標記需要人工審核的題目
 */

export interface QuestionValidationResult {
  isValid: boolean;
  validationStatus: "valid" | "incomplete" | "needs_review";
  issues: string[]; // 問題列表
  warnings: string[]; // 警告列表
}

export interface ExtractedQuestion {
  number: string;
  question: string;
  type: "multiple_choice" | "short_answer" | "essay";
  score: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  correctAnswer?: string;
  hasImage: boolean;
  requiresDrawing: boolean;
}

/**
 * 驗證單個題目
 * @param question 題目數據
 * @returns 驗證結果
 */
export function validateQuestion(question: ExtractedQuestion): QuestionValidationResult {
  const issues: string[] = [];
  const warnings: string[] = [];

  // 1. 檢查必填欄位
  if (!question.question || question.question.trim().length === 0) {
    issues.push("題目內容為空");
  }

  if (!question.number || question.number.trim().length === 0) {
    issues.push("題號為空");
  }

  // 2. 檢查題目長度（太短可能是識別錯誤）
  if (question.question && question.question.trim().length < 5) {
    warnings.push("題目內容過短，可能識別不完整");
  }

  // 3. 檢查選擇題的選項
  if (question.type === "multiple_choice") {
    const options = [
      question.optionA,
      question.optionB,
      question.optionC,
      question.optionD,
    ].filter(opt => opt && opt.trim().length > 0);

    if (options.length < 2) {
      issues.push("選擇題至少需要 2 個選項");
    }

    if (options.length < 4) {
      warnings.push(`只有 ${options.length} 個選項，可能識別不完整`);
    }

    // 檢查答案是否有效
    if (question.correctAnswer) {
      const validAnswers = ["A", "B", "C", "D", "a", "b", "c", "d"];
      if (!validAnswers.includes(question.correctAnswer.trim())) {
        warnings.push(`答案格式不正確：${question.correctAnswer}`);
      }

      // 檢查答案對應的選項是否存在
      const answerUpper = question.correctAnswer.trim().toUpperCase();
      const optionMap: Record<string, string | undefined> = {
        A: question.optionA,
        B: question.optionB,
        C: question.optionC,
        D: question.optionD,
      };

      if (!optionMap[answerUpper] || optionMap[answerUpper]!.trim().length === 0) {
        warnings.push(`答案 ${answerUpper} 對應的選項為空`);
      }
    }
  }

  // 4. 檢查分數格式
  if (question.score) {
    // 分數應該是數字或百分比格式
    const scorePattern = /^\d+%?$/;
    if (!scorePattern.test(question.score.trim())) {
      warnings.push(`分數格式不標準：${question.score}`);
    }
  }

  // 5. 判斷驗證狀態
  let validationStatus: "valid" | "incomplete" | "needs_review";
  let isValid: boolean;

  if (issues.length > 0) {
    validationStatus = "incomplete";
    isValid = false;
  } else if (warnings.length > 0) {
    validationStatus = "needs_review";
    isValid = true;
  } else {
    validationStatus = "valid";
    isValid = true;
  }

  return {
    isValid,
    validationStatus,
    issues,
    warnings,
  };
}

/**
 * 批次驗證題目
 * @param questions 題目列表
 * @returns 驗證結果列表
 */
export function validateQuestions(questions: ExtractedQuestion[]): QuestionValidationResult[] {
  return questions.map(q => validateQuestion(q));
}

/**
 * 統計驗證結果
 * @param validationResults 驗證結果列表
 * @returns 統計數據
 */
export function getValidationSummary(validationResults: QuestionValidationResult[]) {
  const total = validationResults.length;
  const valid = validationResults.filter(r => r.validationStatus === "valid").length;
  const incomplete = validationResults.filter(r => r.validationStatus === "incomplete").length;
  const needsReview = validationResults.filter(r => r.validationStatus === "needs_review").length;

  return {
    total,
    valid,
    incomplete,
    needsReview,
    validPercentage: total > 0 ? Math.round((valid / total) * 100) : 0,
  };
}
