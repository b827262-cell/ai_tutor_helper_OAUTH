/**
 * 考試資訊提取模組
 * 
 * 從 PDF 文字內容中自動識別考試名稱、類科名稱、科目名稱
 */

import { invokeLLM } from './_core/llm-providers';

export interface ExamInfo {
  examName: string;        // 考試名稱（例如：112年公務人員高等考試三級考試）
  department: string;      // 類科名稱（例如：土木工程）
  subject: string;         // 科目名稱（例如：結構學）
  confidence: 'high' | 'medium' | 'low';  // 信心度
  rawText?: string;        // 原始識別文字（用於除錯）
}

/**
 * 從 PDF 文字內容中提取考試資訊
 * @param pdfText PDF 的文字內容（通常是第一頁）
 * @returns 提取的考試資訊
 */
export async function extractExamInfo(pdfText: string): Promise<ExamInfo> {
  console.log('[Exam Info Extractor] Starting extraction...');
  console.log('[Exam Info Extractor] Input text length:', pdfText.length);
  
  // 只取前 2000 個字符（通常考試資訊在第一頁的開頭）
  const truncatedText = pdfText.substring(0, 2000);
  
  try {
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content: `你是一個專業的考試資訊識別助手，擅長從考卷文字中提取關鍵資訊。

請從提供的考卷文字中識別以下資訊：
1. **考試名稱**：完整的考試名稱（例如：112年公務人員高等考試三級考試、113年律師考試第一試、114學年度碩士班招生考試、114高點·高上公職）
2. **類科名稱**：考試的類科或系所（例如：土木工程、法律、資訊工程學系碩士班、高考三級）
3. **科目名稱**：考試科目（例如：結構學、民法、資料結構與演算法、國文（作文與測驗）、民法）

特殊格式識別規則：
- 如果文字開頭包含「114高點」、「高上公職」等補習班名稱，將其作為考試名稱的一部分
- 如果看到「高考三級」、「地方特考」等考試類型，將其作為類科名稱
- 科目名稱可能包含括號說明（例如：國文（作文與測驗）），請保留完整格式
- 如果文字中包含「第X章」、「章節」等字樣，但沒有明確的考試名稱，請從周圍文字推斷考試類型
- 如果只有科目名稱而沒有考試名稱，請將科目名稱作為考試名稱，並設置 confidence 為 medium

注意事項：
- 如果找不到某個欄位，請填寫「未知」
- 考試名稱通常包含年度、考試類型、等級
- 類科名稱可能是「類科」、「組別」、「系所」等
- 科目名稱通常在考卷標題的最後一行或大標題中
- 請保持原始格式，不要簡化或改寫
- 即使資訊不完整，也要盡可能提取可用的部分

請以 JSON 格式回應，包含以下欄位：
{
  "examName": "考試名稱",
  "department": "類科名稱",
  "subject": "科目名稱",
  "confidence": "high/medium/low"
}`,
        },
        {
          role: 'user',
          content: `請從以下考卷文字中提取考試資訊：

${truncatedText}`,
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'exam_info',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              examName: {
                type: 'string',
                description: '考試名稱（例如：112年公務人員高等考試三級考試）',
              },
              department: {
                type: 'string',
                description: '類科名稱（例如：土木工程）',
              },
              subject: {
                type: 'string',
                description: '科目名稱（例如：結構學）',
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: '信心度',
              },
            },
            required: ['examName', 'department', 'subject', 'confidence'],
            additionalProperties: false,
          },
        },
      },
    });
    
    const content = response.choices[0].message.content;
    if (!content || typeof content !== 'string') {
      throw new Error('LLM 回應格式錯誤');
    }
    
    const result = JSON.parse(content) as ExamInfo;
    result.rawText = truncatedText;
    
    console.log('[Exam Info Extractor] Extraction completed:', result);
    
    return result;
  } catch (error) {
    console.error('[Exam Info Extractor] Extraction failed:', error);
    
    // 返回預設值
    return {
      examName: '未知',
      department: '未知',
      subject: '未知',
      confidence: 'low',
      rawText: truncatedText,
    };
  }
}

/**
 * 組合標題（格式：{考試名稱} - {科目名稱}）
 */
export function composeTitle(examInfo: ExamInfo): string {
  // 如果只有科目名稱，使用科目名稱作為標題
  if (examInfo.examName === '未知' && examInfo.subject !== '未知') {
    return examInfo.subject;
  }
  
  // 如果只有考試名稱，使用考試名稱作為標題
  if (examInfo.examName !== '未知' && examInfo.subject === '未知') {
    return examInfo.examName;
  }
  
  // 如果兩者都是未知，返回預設標題
  if (examInfo.examName === '未知' || examInfo.subject === '未知') {
    return '未命名考題';
  }
  
  return `${examInfo.examName} - ${examInfo.subject}`;
}

/**
 * 組合分類（格式：{類科名稱}）
 */
export function composeCategory(examInfo: ExamInfo): string {
  if (examInfo.department === '未知') {
    return '未分類';
  }
  
  return examInfo.department;
}
