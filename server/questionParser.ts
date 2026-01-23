/**
 * AI 輔助 PDF 題目辨識模組
 * 
 * 使用 LLM 自動辨識 PDF 中的題目內容，支援：
 * - 選擇題自動解析
 * - 題組結構辨識
 * - 答案與解析提取
 * - 中英文混合試卷處理
 */

import { invokeLLM } from "./_core/llm";

// 題目類型
export type QuestionType = "single_choice" | "multiple_choice" | "fill_blank" | "essay" | "calculation";

// 解析後的題目結構
export interface ParsedQuestion {
  questionNumber: number;
  questionType: QuestionType;
  content: string;
  options?: {
    label: string;
    content: string;
    hasImage?: boolean;  // 選項是否包含圖片
  }[];
  answer?: string;
  explanation?: string;
  score?: number;
  // 題組相關欄位
  isGroupQuestion?: boolean;    // 是否為題組
  groupName?: string;           // 題組名稱（如 "Passage A", "Article A"）
  groupStem?: string;           // 題組共用題幹（如文章內容）
  subQuestions?: ParsedQuestion[];  // 子題目
  // 圖片相關欄位
  hasImage?: boolean;           // 題目是否包含圖片
  imageDescription?: string;    // AI 對圖片內容的描述
}

// 解析結果
export interface ParseResult {
  success: boolean;
  questions: ParsedQuestion[];
  totalQuestions: number;
  errors?: string[];
  rawText?: string;
}

/**
 * 使用 LLM 解析 PDF 文字內容中的題目
 */
export async function parseQuestionsFromText(text: string): Promise<ParseResult> {
  const systemPrompt = `你是一個專業的考試題目解析助手。你的任務是從給定的文字中提取考試題目，並以結構化的 JSON 格式輸出。

請遵循以下規則：

## 基本規則
1. 識別每一道題目的題號、題目內容、選項（如果有）、答案（如果有）
2. 判斷題目類型：single_choice（單選題）、multiple_choice（複選題）、fill_blank（填空題）、essay（申論題/問答題/簡答題）、calculation（計算題）
3. 保持原始格式，包括數學公式、特殊符號等
4. 如果無法確定答案，answer 欄位留空

## 中英文混合試卷處理（極度重要！）
試卷可能包含中文和英文兩部分，請特別注意：

### 題號延續規則（最重要！）
- **全卷題號必須連續**：如果中文部分有 25 題，英文部分應從第 26 題開始
- **不要重新從 1 開始編號**：即使英文部分標題寫「1. In the title...」，也要根據全卷位置重新編號
- **先計算中文題目數量**：在解析英文部分前，先確認中文部分有幾題

### 題組結構識別（重要！）
請特別注意以下題組類型：

1. **克漏字測驗 (Cloze Test)**
   - 特徵：一篇文章中有多個編號空格（如 (21)___, (22)___, ...)
   - 處理方式：設定 isGroupQuestion: true，groupStem 存放完整文章內容

2. **閱讀測驗 (Reading Comprehension)**
   - 特徵：一篇文章後面跟著多道問題
   - 處理方式：設定 isGroupQuestion: true，groupStem 存放完整文章內容

3. **字彙填空 (Vocabulary)**
   - 特徵：每題是一個句子，有一個空格 ___
   - 處理方式：這些是獨立題目，不是題組，設定 isGroupQuestion: false

## 圖片識別
如果題目文字中提到「如下圖」、「如圖所示」、「參考下圖」、「見圖」、「圖示」、「圖A」、「圖B」等，設定 hasImage: true，並在 imageDescription 欄位描述圖片內容。

輸出格式必須是有效的 JSON，結構如下：
{
  "questions": [
    {
      "questionNumber": 1,
      "questionType": "single_choice",
      "content": "題目內容",
      "options": [
        {"label": "A", "content": "選項A內容", "hasImage": false},
        {"label": "B", "content": "選項B內容", "hasImage": false}
      ],
      "answer": "B",
      "explanation": "解析內容（如果有）",
      "score": 2,
      "hasImage": false,
      "imageDescription": ""
    }
  ],
  "totalQuestions": 50
}`;

  try {
    const response = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `請解析以下考試題目文字：\n\n${text}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "exam_questions",
          strict: true,
          schema: {
            type: "object",
            properties: {
              questions: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    questionNumber: { type: "integer" },
                    questionType: { 
                      type: "string",
                      enum: ["single_choice", "multiple_choice", "fill_blank", "essay", "calculation"]
                    },
                    content: { type: "string" },
                    options: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          label: { type: "string" },
                          content: { type: "string" },
                          hasImage: { type: "boolean" }
                        },
                        required: ["label", "content"],
                        additionalProperties: false
                      }
                    },
                    answer: { type: "string" },
                    explanation: { type: "string" },
                    score: { type: "number" },
                    hasImage: { type: "boolean" },
                    imageDescription: { type: "string" },
                    isGroupQuestion: { type: "boolean" },
                    groupName: { type: "string" },
                    groupStem: { type: "string" },
                    subQuestions: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          questionNumber: { type: "integer" },
                          questionType: { 
                            type: "string",
                            enum: ["single_choice", "multiple_choice", "fill_blank", "essay", "calculation"]
                          },
                          content: { type: "string" },
                          options: {
                            type: "array",
                            items: {
                              type: "object",
                              properties: {
                                label: { type: "string" },
                                content: { type: "string" },
                                hasImage: { type: "boolean" }
                              },
                              required: ["label", "content"],
                              additionalProperties: false
                            }
                          },
                          answer: { type: "string" },
                          explanation: { type: "string" },
                          hasImage: { type: "boolean" },
                          imageDescription: { type: "string" }
                        },
                        required: ["questionNumber", "questionType", "content"],
                        additionalProperties: false
                      }
                    }
                  },
                  required: ["questionNumber", "questionType", "content"],
                  additionalProperties: false
                }
              },
              totalQuestions: { type: "integer" }
            },
            required: ["questions", "totalQuestions"],
            additionalProperties: false
          }
        }
      }
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      return {
        success: false,
        questions: [],
        totalQuestions: 0,
        errors: ["LLM 回應為空"]
      };
    }

    const parsed = JSON.parse(content as string);
    return {
      success: true,
      questions: parsed.questions,
      totalQuestions: parsed.totalQuestions,
      rawText: text
    };
  } catch (error) {
    console.error("解析題目失敗:", error);
    return {
      success: false,
      questions: [],
      totalQuestions: 0,
      errors: [error instanceof Error ? error.message : "未知錯誤"]
    };
  }
}

/**
 * 解析答案 PDF 文字內容
 */
export async function parseAnswersFromText(text: string): Promise<Record<number, string>> {
  const systemPrompt = `你是一個專業的考試答案解析助手。從給定的文字中提取每道題目的答案。

輸出格式必須是有效的 JSON，結構如下：
{
  "answers": {
    "1": "B",
    "2": "A",
    "3": "C"
  }
}

只提取題號和對應的答案，不需要其他資訊。`;

  try {
    const response = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: `請解析以下答案文字：\n\n${text}` },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "exam_answers",
          strict: true,
          schema: {
            type: "object",
            properties: {
              answers: {
                type: "object",
                additionalProperties: { type: "string" }
              }
            },
            required: ["answers"],
            additionalProperties: false
          }
        }
      }
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      return {};
    }

    const parsed = JSON.parse(content as string);
    const result: Record<number, string> = {};
    for (const [key, value] of Object.entries(parsed.answers)) {
      result[parseInt(key)] = value as string;
    }
    return result;
  } catch (error) {
    console.error("解析答案失敗:", error);
    return {};
  }
}

/**
 * 合併題目和答案
 */
export function mergeQuestionsWithAnswers(
  questions: ParsedQuestion[],
  answers: Record<number, string>
): ParsedQuestion[] {
  return questions.map(q => {
    if (q.isGroupQuestion && q.subQuestions) {
      return {
        ...q,
        subQuestions: q.subQuestions.map(sq => ({
          ...sq,
          answer: answers[sq.questionNumber] || sq.answer
        }))
      };
    }
    return {
      ...q,
      answer: answers[q.questionNumber] || q.answer
    };
  });
}
