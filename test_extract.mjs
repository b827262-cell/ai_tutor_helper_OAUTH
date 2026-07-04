import { invokeLLM } from "./server/_core/llm-providers.ts";
import fs from "fs";

const text = fs.readFileSync("/home/ubuntu/upload/128161_含解析_utf8.txt", "utf-8").substring(0, 5000);

console.log("文字長度:", text.length);
console.log("前 500 字:", text.substring(0, 500));

const extractionPrompt = `
你是一個專業的申論題拆解助手。請從以下文字內容中提取所有申論題的題目和答案。

**文字內容格式說明：**
- 每題申論題通常以「一、」、「二、」、「三、」等開頭
- 題目後面可能有「（XX分）」標記
- 題目和答案之間可能有「試題評析」、「考點命中」等說明
- 答案內容通常很長，包含多個段落和小標題（例如「(一)」、「1.」等）
- 下一題的開頭（例如「二、」）表示前一題的結束

**重要規則：**
1. 只提取申論題（問答題），不要提取選擇題
2. 每一題必須包含完整的題目和答案
3. 題目只包含問題本身，不要包含「試題評析」、「考點命中」
4. 答案包含從題目之後到下一題之前的所有內容（包括「試題評析」、「考點命中」和實際答案）
5. 保持原文的完整性，不要省略或縮減內容
6. 如果無法確定題目的邊界，請儘量包含完整的內容

**輸出格式：**
請以 JSON 格式輸出，結構如下：
\`\`\`json
{
  "questions": [
    {
      "question": "題目內容（不包含試題評析和考點命中）",
      "answer": "答案內容（包含試題評析、考點命中和實際答案）"
    }
  ]
}
\`\`\`

**文字內容：**
${text}
`;

try {
  console.log("\n調用 LLM...");
  const response = await invokeLLM({
    messages: [
      { role: "system", content: "你是一個專業的申論題拆解助手。" },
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
                },
                required: ["question", "answer"],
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
  console.log("\nLLM 返回:", content);
  
  const result = JSON.parse(content);
  console.log("\n解析成功，共", result.questions.length, "題");
  console.log("\n第一題:", JSON.stringify(result.questions[0], null, 2));
} catch (error) {
  console.error("\n錯誤:", error);
}
