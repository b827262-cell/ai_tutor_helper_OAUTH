/**
 * PDF 標題提取工具
 * 從 PDF 第一頁提取標題
 */

import { invokeLLM } from './_core/llm-providers';

export interface TitleExtractionResult {
  title: string;
  confidence: 'high' | 'medium' | 'low';
  method: 'llm' | 'fallback';
}

/**
 * 從 PDF 第一頁文字內容提取標題
 * @param firstPageText 第一頁的文字內容
 * @returns 標題提取結果
 */
export async function extractTitleFromFirstPage(
  firstPageText: string
): Promise<TitleExtractionResult> {
  try {
    // 使用 LLM 提取標題
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content: `你是一個專業的文檔標題提取助手。你的任務是從PDF第一頁的文字內容中提取標題。

**提取規則：**
1. 標題通常出現在第一頁的最上方或最顯眼的位置
2. 標題通常是最大字體或加粗的文字
3. 標題應該簡潔明瞭，通常不超過100個字
4. 如果是學術論文，標題通常在摘要之前
5. 如果是期刊論文，標題通常在作者名稱之前
6. 忽略頁眉、頁腳、頁碼等無關資訊

**輸出格式：**
請以 JSON 格式回應，包含以下欄位：
- title: 提取的標題（string）
- confidence: 信心度（"high" | "medium" | "low"）

範例：
{
  "title": "人工智慧在教育領域的應用研究",
  "confidence": "high"
}`,
        },
        {
          role: 'user',
          content: `請從以下PDF第一頁文字內容中提取標題：\n\n${firstPageText.slice(0, 2000)}`,
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'title_extraction',
          strict: true,
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: '提取的標題',
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
                description: '信心度',
              },
            },
            required: ['title', 'confidence'],
            additionalProperties: false,
          },
        },
      },
    });

    const result = JSON.parse(response.choices[0].message.content || '{}');

    return {
      title: result.title || '未命名文檔',
      confidence: result.confidence || 'low',
      method: 'llm',
    };
  } catch (error) {
    console.error('[PDF Title Extractor] LLM extraction failed:', error);

    // 備用方案：使用簡單的啟發式規則提取標題
    return extractTitleWithFallback(firstPageText);
  }
}

/**
 * 備用方案：使用簡單的啟發式規則提取標題
 */
function extractTitleWithFallback(text: string): TitleExtractionResult {
  // 移除空白行
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return {
      title: '未命名文檔',
      confidence: 'low',
      method: 'fallback',
    };
  }

  // 取第一行作為標題（通常標題在最上方）
  let title = lines[0];

  // 如果第一行太短（可能是頁眉或頁碼），取第二行
  if (title.length < 10 && lines.length > 1) {
    title = lines[1];
  }

  // 限制標題長度
  if (title.length > 100) {
    title = title.slice(0, 100) + '...';
  }

  return {
    title,
    confidence: 'medium',
    method: 'fallback',
  };
}
