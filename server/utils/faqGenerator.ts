import { invokeLLM } from "../_core/llm";
import { getDb } from "../db";
import { qaCache, materialContents, teacherMaterials, lectureTeachers } from "../../drizzle/schema";
import { eq } from "drizzle-orm";

/**
 * 為教材生成常見問題並存入資料庫
 * @param materialId 教材 ID
 * @param teacherId 老師 ID
 * @param questionCount 要生成的問題數量（預設 30）
 */
export async function generateFAQsForMaterial(
  materialId: number,
  teacherId: number,
  questionCount: number = 30
): Promise<{ success: boolean; count: number; error?: string }> {
  try {
    const db = await getDb();
    if (!db) {
      return { success: false, count: 0, error: '資料庫連線失敗' };
    }

    // 1. 獲取教材資訊
    const [material] = await db
      .select()
      .from(teacherMaterials)
      .where(eq(teacherMaterials.id, materialId))
      .limit(1);

    if (!material) {
      return { success: false, count: 0, error: '找不到教材' };
    }

    // 2. 獲取老師資訊（用於模仿教學風格）
    const [teacher] = await db
      .select()
      .from(lectureTeachers)
      .where(eq(lectureTeachers.id, teacherId))
      .limit(1);

    // 3. 獲取教材內容（取前 10 個章節，避免內容過長）
    const contents = await db
      .select()
      .from(materialContents)
      .where(eq(materialContents.materialId, materialId))
      .orderBy(materialContents.chunkIndex)
      .limit(10);

    if (contents.length === 0) {
      return { success: false, count: 0, error: '教材內容為空' };
    }

    // 4. 組合教材內容
    const materialText = contents
      .map(c => `## ${c.chapterTitle}\n${c.content}`)
      .join('\n\n');

    // 5. 構建 LLM 提示詞
    const systemPrompt = `你是一位專業的教育助教，負責為學生創建常見問題和答案。

任務：基於提供的教材內容，生成 ${questionCount} 則常見問題和詳細答案。

**問題格式要求（非常重要）：**
- 問題必須是簡短、直接的知識性問題
- 使用學生向老師請教的口吃語氣，例如：「民法中『物』的概念包含哪些核心要素？」
- 絕對不要加入開場白、問候語、「請問教授」、「請問老師」等称呼
- 絕對不要加入「各位同學」、「大家好」等群體語
- 直接從問題本身開始，不加任何前置語

其他要求：
1. 問題應該涵蓋教材的核心概念、理論、定義和應用
2. 問題難度適中，適合初學者理解
3. 答案要詳細、專業，引用教材中的關鍵概念
4. 使用繁體中文${teacher?.styleContent ? `\n5. 模仿以下教學風格：${teacher.styleContent}` : ''}

輸出格式：JSON 陣列，每個元素包含 question 和 answer 兩個欄位。

正確範例：
[
  {
    "question": "民法中『物』的概念主要包含哪些核心要素？",
    "answer": "民法上的『物』包含兩大核心要素..."
  }
]

錯誤範例（絕對不要這樣寫）：
[
  {
    "question": "請問教授，民法中『物』的概念是什麼？",
    "answer": "..."
  }
]`;

    const userPrompt = `教材標題：${material.title}

教材內容：
${materialText.substring(0, 15000)} 

請生成 ${questionCount} 則常見問題和答案（JSON 格式）：`;

    // 6. 調用 LLM 生成問題
    const response = await invokeLLM({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "faq_list",
          strict: true,
          schema: {
            type: "object",
            properties: {
              faqs: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    question: { type: "string" },
                    answer: { type: "string" }
                  },
                  required: ["question", "answer"],
                  additionalProperties: false
                }
              }
            },
            required: ["faqs"],
            additionalProperties: false
          }
        }
      }
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      return { success: false, count: 0, error: 'LLM 未返回內容' };
    }

    const result = JSON.parse(content);
    const faqs = result.faqs || [];

    if (faqs.length === 0) {
      return { success: false, count: 0, error: '生成的問題數量為 0' };
    }

    // 7. 先檢查是否已經生成過
    const existing = await db
      .select()
      .from(qaCache)
      .where(eq(qaCache.contextType, 'material_id'))
      .where(eq(qaCache.contextId, String(materialId)))
      .limit(1);

    if (existing.length > 0) {
      return { success: false, count: 0, error: '該教材已經生成過常見問題' };
    }

    // 8. 將問題存入資料庫（同時關聯 teacher_id 和 material_id）
    const insertValues = faqs.map((faq: { question: string; answer: string }) => ({
      category: 'learning_material' as const,
      contextType: 'material_id',
      contextId: String(materialId),
      question: faq.question,
      answer: faq.answer,
      hitCount: 0,
      qualityScore: 3,
      tokensSaved: 0,
    }));

    await db.insert(qaCache).values(insertValues);

    return { success: true, count: faqs.length };
  } catch (error) {
    console.error('生成常見問題失敗:', error);
    return { 
      success: false, 
      count: 0, 
      error: error instanceof Error ? error.message : '未知錯誤' 
    };
  }
}
