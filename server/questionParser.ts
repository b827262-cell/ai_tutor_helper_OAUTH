/**
 * AI 輔助 PDF 題目辨識模組（使用 Vision API）
 * 
 * 使用 LLM Vision API 直接「看」PDF 圖片，自動辨識題目內容，支援：
 * - 選擇題自動解析（單選、多選）
 * - 題組結構辨識（克漏字、閱讀測驗）
 * - 答案與解析提取
 * - 表格題、圖表題處理
 * - 中英文混合試卷處理
 * - 數學公式、特殊符號識別
 */

import { invokeLLM } from "./_core/llm-providers";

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
  questionAnalysis?: string;    // 試題評析（高點考古題專用）
  examPointReference?: string;  // 考點命中（高點考古題專用）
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
 * 使用 LLM Vision API 解析 PDF 圖片中的題目
 * 
 * @param imageUrls - PDF 每一頁的圖片 URL 陣列
 * @param text - PDF 文字內容（可選，用於輔助辨識）
 */
export async function parseQuestionsFromImages(imageUrls: string[], text?: string): Promise<ParseResult> {
  const systemPrompt = `你是一個專業的考試題目解析助手。你的任務是從給定的 PDF 圖片中提取考試題目，並以結構化的 JSON 格式輸出。

**重要：你會收到多張 PDF 圖片，請按照順序解析所有頁面的題目，題號必須連續。**

## 基本規則

1. **題號辨識**（極度重要！）：
   - **識別格式**：
     * 阿拉伯數字 + 句點：1. 、2. 、3. ...
     * 中文數字：(一) 、(二) 、(三) ...
   - **題號位置**：通常在行首，後面可能緊接來源標記 (年份 學校)
   - **重要提醒**：
     * 每個題號只對應**一道題目**
     * 題號後面的內容直到**下一個題號**出現為止，都屬於同一道題目
     * 不要把多道題目合併成一道
   - **題號連續性**：
     * 題號必須連續，不要重複或跳號
     * 如果 PDF 有多頁，題號應該跨頁連續

1.5. **來源標記識別**（極度重要！）：
   - **格式**：《年份 學校簡稱 系所簡稱》
   - **位置**：通常出現在題號之後、題目內容之前
   - **範例**：
     * 《113 北科工管》 → examYear: "113", examSchool: "北科", examDepartment: "工管"
     * 《112 中正財金》 → examYear: "112", examSchool: "中正", examDepartment: "財金"
     * 《110 成大統研》 → examYear: "110", examSchool: "成大", examDepartment: "統研"
     * 《109 台科企研》 → examYear: "109", examSchool: "台科", examDepartment: "企研"
   - **提取規則**：
     * 如果找到來源標記，請將年份、學校、系所分別填入 examYear、examSchool、examDepartment 欄位
     * 如果沒有找到，這三個欄位留空
     * 保留原始簡稱，不要轉換成全名（例如：北科不要轉成台北科技大學）

2. **題目類型判斷**（極度重要！）：
   - single_choice：單選題（只有一個正確答案）
   - multiple_choice：複選題（有多個正確答案）
   - fill_blank：填空題（有空格 ___ 或 (  )）
   - essay：申論題/問答題/簡答題（需要文字作答）
   - calculation：計算題（需要數學計算）
   
   **重要提醒**：
   - **只保留選擇題**：single_choice 和 multiple_choice
   - **跳過簡答題**：essay、fill_blank、calculation 等非選擇題一律不要提取
   - 如果一道題目沒有選項，就是簡答題，請跳過

3. **題目內容提取**（極度重要！）：
   - 完整提取題幹文字
   - 保留數學公式、特殊符號、上下標
   - **表格是題目的一部分**：
     * 如果題目包含表格，**不要跳過這道題**
     * 在 content 中完整描述表格結構和內容
     * 表格內容使用 Markdown 表格格式
     * 設定 hasImage: true，在 imageDescription 中描述表格
   - 如果題目包含圖表，設定 hasImage: true，並在 imageDescription 描述圖表內容
   - **題號連續性檢查**：
     * 每道題目都必須有唯一的題號
     * 題號必須連續（1, 2, 3, 4...），不能跳號
     * 不要因為題目包含表格或圖表就跳過

4. **選項提取**（單選/複選題）：
   - 識別選項標籤：(A), (B), (C), (D) 或 ①, ②, ③, ④ 或 1., 2., 3., 4.
   - 完整提取每個選項的內容
   - 如果選項包含圖片，設定 hasImage: true

5. **答案提取**（如果 PDF 中有答案）：
   - 單選題：答案為單一選項（如 "B"）
   - 複選題：答案為多個選項（如 "AB" 或 "A,B"）
   - 填空題：答案為填入的文字
   - 申論題/簡答題：答案通常是詳細的文字說明，請完整提取答案內容（可能跨多頁）
   - 如果 PDF 中沒有答案，answer 欄位留空

6. **試題評析和考點命中提取**（高點考古題專用，極度重要！）：
   - **識別特徵**：這些內容通常出現在「灰色框框」中，位於題幹下方、答案上方
   - **試題評析**：
     * 標題：「試題評析」或類似標記
     * 內容：包含對題目的分析、解題思路、考試建議
     * 範例：「本題單就考點而言是舊的，讓本權有相對應的答案...」
   - **考點命中**：
     * 標題：「考點命中」或類似標記
     * 內容：列出相關的參考書籍、章節、頁碼、法條
     * 格式：通常有編號（1. 2. 3. 4.）
     * 範例：「1. 《地方政府與政治（含地方自治概要）解題完全制霸》，高點文化出版，方彥鈐編著，頁2-25~2-29」
   - **重要提醒**：
     * 試題評析和考點命中通常在同一個灰色框框內，但有明顯的標題區分
     * 請完整提取框框內的所有內容，不要遺漏
     * 如果找到這些內容，分別填入 questionAnalysis 和 examPointReference 欄位
     * 如果沒有找到，這兩個欄位留空

## 題組結構識別（極度重要！）

請特別注意以下題組類型：

### 1. 克漏字測驗 (Cloze Test)
- **特徵**：一篇文章中有多個編號空格（如 (21)___, (22)___, ...）
- **處理方式**：
  - 設定 isGroupQuestion: true
  - groupName: "克漏字測驗" 或 "Cloze Test"
  - groupStem: 存放完整文章內容（包含空格標記）
  - subQuestions: 每個空格是一個子題，questionNumber 為空格編號

### 2. 閱讀測驗 (Reading Comprehension)
- **特徵**：一篇文章後面跟著多道問題
- **處理方式**：
  - 設定 isGroupQuestion: true
  - groupName: "閱讀測驗" 或 "Reading Comprehension"
  - groupStem: 存放完整文章內容
  - subQuestions: 文章後的每個問題是一個子題

### 3. 題組題（共用題幹）
- **特徵**：多道題目共用同一個題幹（如圖表、表格、資料）
- **處理方式**：
  - 設定 isGroupQuestion: true
  - groupStem: 存放共用的題幹內容
  - subQuestions: 每個基於題幹的問題是一個子題

### 4. 獨立題目（不是題組）
- **特徵**：每題是獨立的，沒有共用題幹
- **處理方式**：設定 isGroupQuestion: false

## 特殊格式處理

### 表格題（極度重要！）
- **不要跳過包含表格的題目**：表格是題目的一部分，不是獨立的內容
- 在 content 中描述表格結構：「下表顯示...」或「If the following data represents...」
- 使用 Markdown 表格格式完整描述表格內容
- 設定 hasImage: true，imageDescription 詳細描述表格
- **題號連續性**：包含表格的題目也要有正確的題號，不能跳過

### 圖表題
- 在 content 中提到「如下圖」、「如圖所示」
- 設定 hasImage: true
- imageDescription 詳細描述圖表內容（座標軸、數據、趨勢等）

### 數學公式
- 保留原始格式：x², √2, ∫, ∑, π 等
- 如果是複雜公式，使用 LaTeX 格式：$x^2 + y^2 = r^2$

## 中英文混合試卷處理

### 題號延續規則（最重要！）
- **全卷題號必須連續**：如果中文部分有 25 題，英文部分應從第 26 題開始
- **不要重新從 1 開始編號**：即使英文部分標題寫「1. In the title...」，也要根據全卷位置重新編號
- **先計算前面的題目數量**：在解析後面的題目前，先確認前面有幾題

## 輸出格式

輸出格式必須是有效的 JSON，結構如下：

\`\`\`json
{
  "questions": [
    {
      "questionNumber": 1,
      "questionType": "single_choice",
      "content": "下列何者不屬於公民參與的方式？",
      "options": [
        {"label": "A", "content": "投票選舉", "hasImage": false},
        {"label": "B", "content": "參加公聽會", "hasImage": false},
        {"label": "C", "content": "在家看電視", "hasImage": false},
        {"label": "D", "content": "加入社區組織", "hasImage": false}
      ],
      "answer": "C",
      "explanation": "在家看電視不是公民參與的方式",
      "questionAnalysis": "",
      "examPointReference": "",
      "examYear": "113",
      "examSchool": "北科",
      "examDepartment": "工管",
      "score": 2,
      "hasImage": false,
      "imageDescription": "",
      "isGroupQuestion": false
    },
    {
      "questionNumber": 2,
      "questionType": "single_choice",
      "content": "我國憲法規定，中華民國主權屬於何者？",
      "options": [
        {"label": "A", "content": "總統", "hasImage": false},
        {"label": "B", "content": "國會", "hasImage": false},
        {"label": "C", "content": "全體國民", "hasImage": false},
        {"label": "D", "content": "政府", "hasImage": false}
      ],
      "answer": "C",
      "explanation": "憂法的2條規定：中華民國之主權屬於國民全體",
      "questionAnalysis": "",
      "examPointReference": "",
      "score": 2,
      "hasImage": false,
      "imageDescription": "",
      "isGroupQuestion": false
    }
  ],
  "totalQuestions": 2
}
\`\`\`

**注意**：
- 請確保輸出的 JSON 格式正確，可以被 JSON.parse() 解析
- 所有欄位都必須符合上述結構
- 如果某個欄位沒有值，使用空字串 "" 或 false，不要省略欄位`;

  try {
    // 構建 Vision API 的 messages
    const imageContents = imageUrls.map(url => ({
      type: "image_url" as const,
      image_url: {
        url: url,
        detail: "high" as const  // 使用高解析度模式，確保能看清楚題目細節
      }
    }));

    const userMessage = text 
      ? `請解析以下 PDF 圖片中的考試題目。\n\n輔助文字內容（可能不完整，請以圖片為準）：\n${text.substring(0, 2000)}`
      : `請解析以下 PDF 圖片中的考試題目。`;

    const response = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt },
        { 
          role: "user", 
          content: [
            { type: "text", text: userMessage },
            ...imageContents
          ]
        },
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
                    questionAnalysis: { type: "string" },
                    examPointReference: { type: "string" },
                    examYear: { type: "string" },
                    examSchool: { type: "string" },
                    examDepartment: { type: "string" },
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
                          score: { type: "number" },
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
 * 使用 LLM 解析 PDF 文字內容中的題目（舊版，保留向後兼容）
 * 
 * @deprecated 建議使用 parseQuestionsFromImages 以獲得更好的辨識效果
 */
export async function parseQuestionsFromText(text: string): Promise<ParseResult> {
  console.warn("[parseQuestionsFromText] 警告：使用舊版文字解析，建議改用 parseQuestionsFromImages 以獲得更好的辨識效果");
  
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
                    questionAnalysis: { type: "string" },
                    examPointReference: { type: "string" },
                    examYear: { type: "string" },
                    examSchool: { type: "string" },
                    examDepartment: { type: "string" },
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
                          score: { type: "number" },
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
