/**
 * PDF 解析工具
 * 使用 pdfjs-dist 提取 PDF 文字內容
 */
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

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
    // 載入 PDF 文件
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
    });
    
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;
    
    const pages: Array<{ pageNumber: number; text: string }> = [];
    let extractedContent = '';
    
    // 逐頁提取文字
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      
      // 組合文字項目
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ');
      
      pages.push({
        pageNumber: pageNum,
        text: pageText,
      });
      
      extractedContent += `\n\n--- 第 ${pageNum} 頁 ---\n${pageText}`;
    }
    
    return {
      pageCount,
      extractedContent: extractedContent.trim(),
      pages,
    };
  } catch (error) {
    console.error('PDF parsing error:', error);
    throw new Error(`PDF 解析失敗: ${error instanceof Error ? error.message : '未知錯誤'}`);
  }
}
