/**
 * PDF 解析工具
 * 使用 Manus AI Vision (GPT-4o) 提取 PDF 文字內容
 */
import { invokeLLM } from './_core/llm';
import { storagePut } from './storage';

export interface PdfParseResult {
  pageCount: number;
  extractedContent: string;
  pages: Array<{
    pageNumber: number;
    text: string;
  }>;
}

/**
 * 解析 PDF 檔案，提取文字內容
 * @param pdfBuffer PDF 檔案的 Buffer
 * @returns 解析結果
 */
export async function parsePdf(pdfBuffer: Buffer): Promise<PdfParseResult> {
  try {
    // 1. 上傳 PDF 到 S3
    const randomSuffix = Math.random().toString(36).substring(7);
    const pdfKey = `temp/pdf-parse-${Date.now()}-${randomSuffix}.pdf`;
    const { url: pdfUrl } = await storagePut(pdfKey, pdfBuffer, 'application/pdf');
    
    console.log('[PDF Parser] PDF uploaded to S3:', pdfUrl);
    
    // 2. 使用 Manus AI Vision 識別 PDF 內容
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content: '你是一個專業的 PDF 文字提取助手。請仔細閱讀 PDF 文件，並提取其中的所有文字內容。保持原有的格式和結構。',
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: '請提取這個 PDF 文件中的所有文字內容：',
            },
            {
              type: 'file_url',
              file_url: {
                url: pdfUrl,
                mime_type: 'application/pdf',
              },
            },
          ],
        },
      ],
    });
    
    const extractedContent = typeof response.choices[0].message.content === 'string' 
      ? response.choices[0].message.content 
      : '';
    
    console.log('[PDF Parser] Extracted content length:', extractedContent.length);
    
    // 3. 簡單地將內容分為單頁（因為我們無法準確知道頁數）
    // 假設每 2000 個字符為一頁
    const charsPerPage = 2000;
    const estimatedPageCount = Math.max(1, Math.ceil(extractedContent.length / charsPerPage));
    
    const pages: Array<{ pageNumber: number; text: string }> = [];
    for (let i = 0; i < estimatedPageCount; i++) {
      const start = i * charsPerPage;
      const end = Math.min((i + 1) * charsPerPage, extractedContent.length);
      const pageText = extractedContent.substring(start, end);
      
      pages.push({
        pageNumber: i + 1,
        text: pageText,
      });
    }
    
    return {
      pageCount: estimatedPageCount,
      extractedContent: extractedContent.trim(),
      pages,
    };
  } catch (error) {
    console.error('PDF parsing error:', error);
    throw new Error(`PDF 解析失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
  }
}
