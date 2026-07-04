import { invokeLLM } from "./_core/llm";

/**
 * 批量匯入解析服務
 * 支援從純文字檔案中提取題目和答案
 */

/**
 * 題目類型
 */
export type QuestionType = "choice" | "essay" | "qa";

/**
 * 解析後的題目
 */
export interface ParsedQuestion {
  question: string;
  answer: string;
  type: QuestionType;
  options?: string[]; // 選擇題的選項
  analysis?: string; // 試題評析
  reference?: string; // 考點命中
}

/**
 * 解析結果
 */
export interface ParseResult {
  questions: ParsedQuestion[];
  totalCount: number;
  successCount: number;
  failureCount: number;
  errors: string[];
}

/**
 * 從純文字內容中提取題目和答案
 * @param text 純文字內容
 * @returns 解析結果
 */
export async function parseQuestionsFromText(text: string): Promise<ParseResult> {
  try {
    console.log("[parseQuestionsFromText] 開始解析純文字內容");
    console.log("[parseQuestionsFromText] 內容長度:", text.length);

    // 使用 LLM 提取題目和答案
    const extractionPrompt = `
你是一個專業的考題拆解助手。請從以下文字內容中提取所有題目和答案。

**重要規則：**
1. 識別題目類型：選擇題（有選項）、申論題（無選項，需要詳細作答）、問答題（簡答）
2. 對於選擇題：
   - 提取完整題目（包含選項）
   - 提取所有選項
   - 提取正確答案
3. 對於申論題和問答題：
   - 只提取題幹（不包含選項）
   - 提取完整答案
4. 如果有「試題評析」或「考點命中」，也請一併提取
5. 保持原文的完整性，不要省略或縮減內容

**輸出格式：**
請以 JSON 格式輸出，結構如下：
\`\`\`json
{
  "questions": [
    {
      "question": "題目內容",
      "answer": "答案內容",
      "type": "choice" | "essay" | "qa",
      "options": ["選項A", "選項B", "選項C", "選項D"],
      "analysis": "試題評析內容（可選）",
      "reference": "考點命中內容（可選）"
    }
  ]
}
\`\`\`

**文字內容：**
${text}
`;

    console.log("[parseQuestionsFromText] 調用 LLM 拆解問答對");
    const response = await invokeLLM({
      messages: [
        { role: "system", content: "你是一個專業的考題拆解助手。" },
        { role: "user", content: extractionPrompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "question_extraction",
          strict: true,
          schema: {
            type: "object",
            properties: {
              questions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string", description: "題目內容" },
                    answer: { type: "string", description: "答案內容" },
                    type: {
                      type: "string",
                      enum: ["choice", "essay", "qa"],
                      description: "題目類型",
                    },
                    options: {
                      type: "array",
                      items: { type: "string" },
                      description: "選擇題的選項",
                    },
                    analysis: { type: "string", description: "試題評析" },
                    reference: { type: "string", description: "考點命中" },
                  },
                  required: ["question", "answer", "type"],
                  additionalProperties: false,
                },
              },
            },
            required: ["questions"],
            additionalProperties: false,
          },
        },
      },
    });

    const content = response.choices[0].message.content;
    if (!content) {
      throw new Error("LLM 返回空內容");
    }

    console.log("[parseQuestionsFromText] 解析 LLM 返回的 JSON");
    const result = JSON.parse(content);
    const questions: ParsedQuestion[] = result.questions || [];

    console.log(`[parseQuestionsFromText] 拆解完成，共 ${questions.length} 題`);

    return {
      questions,
      totalCount: questions.length,
      successCount: questions.length,
      failureCount: 0,
      errors: [],
    };
  } catch (error) {
    console.error("[parseQuestionsFromText] 拆解失敗:", error);
    return {
      questions: [],
      totalCount: 0,
      successCount: 0,
      failureCount: 1,
      errors: [error instanceof Error ? error.message : "未知錯誤"],
    };
  }
}

/**
 * 檢測題目是否重複
 * @param question 題目內容
 * @param existingQuestions 已存在的題目列表
 * @param similarityThreshold 相似度閾值（0-1）
 * @returns 是否重複
 */
export function isDuplicateQuestion(
  question: string,
  existingQuestions: string[],
  similarityThreshold: number = 0.9
): boolean {
  for (const existing of existingQuestions) {
    const similarity = calculateTextSimilarity(question, existing);
    if (similarity >= similarityThreshold) {
      return true;
    }
  }
  return false;
}

/**
 * 計算兩個字串的相似度（使用 Levenshtein 距離）
 * @param str1 字串1
 * @param str2 字串2
 * @returns 相似度（0-1）
 */
function calculateTextSimilarity(str1: string, str2: string): number {
  const distance = levenshteinDistance(str1, str2);
  const maxLength = Math.max(str1.length, str2.length);
  return 1 - distance / maxLength;
}

/**
 * 計算 Levenshtein 距離
 */
function levenshteinDistance(str1: string, str2: string): number {
  const m = str1.length;
  const n = str2.length;
  const dp: number[][] = Array(m + 1)
    .fill(0)
    .map(() => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) {
    dp[i][0] = i;
  }
  for (let j = 0; j <= n; j++) {
    dp[0][j] = j;
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]) + 1;
      }
    }
  }

  return dp[m][n];
}

/**
 * 批量去重
 * @param questions 題目列表
 * @param similarityThreshold 相似度閾值
 * @returns 去重後的題目列表和重複題目列表
 */
export function deduplicateQuestions(
  questions: ParsedQuestion[],
  similarityThreshold: number = 0.9
): {
  uniqueQuestions: ParsedQuestion[];
  duplicates: Array<{ question: ParsedQuestion; similarTo: number }>;
} {
  const uniqueQuestions: ParsedQuestion[] = [];
  const duplicates: Array<{ question: ParsedQuestion; similarTo: number }> = [];
  const questionTexts: string[] = [];

  for (const question of questions) {
    const isDuplicate = isDuplicateQuestion(
      question.question,
      questionTexts,
      similarityThreshold
    );

    if (isDuplicate) {
      // 找到相似的題目索引
      let similarToIndex = -1;
      for (let i = 0; i < questionTexts.length; i++) {
        const similarity = calculateTextSimilarity(question.question, questionTexts[i]);
        if (similarity >= similarityThreshold) {
          similarToIndex = i;
          break;
        }
      }
      duplicates.push({ question, similarTo: similarToIndex });
    } else {
      uniqueQuestions.push(question);
      questionTexts.push(question.question);
    }
  }

  console.log(`[deduplicateQuestions] 原始題目: ${questions.length}, 去重後: ${uniqueQuestions.length}, 重複: ${duplicates.length}`);

  return { uniqueQuestions, duplicates };
}
