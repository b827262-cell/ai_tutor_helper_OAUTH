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
    
    // 2. 使用 Manus AI Vision 識別 PDF 內容（優化的提示詞）
    const response = await invokeLLM({
      messages: [
        {
          role: 'system',
          content: `你是一個專業的 PDF 文字提取助手，擅長處理各種複雜內容。

請仔細閱讀 PDF 文件，並提取其中的所有文字內容，特別注意以下點：

1. **數學公式**：
   - 使用 LaTeX 格式表示數學公式，例如：$x^2 + y^2 = z^2$
   - 保持公式的完整性和準確性
   - 區分行內公式（$...$）和獨立公式（$$...$$）

2. **表格**：
   - 使用 Markdown 表格格式
   - 保持表格的結構和對齊
   - 清楚標記表頭和數據列

3. **列表和編號**：
   - 保持原有的列表結構（有序、無序）
   - 保持編號的連續性

4. **段落和格式**：
   - 保持原有的段落分隔
   - 保持標題的階層結構
   - 保持粗體、斜體等格式

5. **特殊內容**：
   - 圖表標題和編號
   - 參考文獻和腳註
   - 代碼塊（使用代碼塊格式）

請確保提取的內容完整、準確、易於閱讀。`,
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: '請按照上述要求，提取這個 PDF 文件中的所有文字內容：',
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
