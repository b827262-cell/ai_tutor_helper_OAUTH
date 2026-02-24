/**
 * 簡化版 PDF 解析工具
 * 只使用 pdfjs-dist 提取文字，不依賴 S3 或 Vision API
 */

export interface SimplePdfParseResult {
  text: string;
  pageCount: number;
}

/**
 * 簡化版 PDF 解析函數
 * @param pdfBuffer PDF 檔案的 Buffer
 * @returns 解析結果
 */
export async function parseSimplePdf(pdfBuffer: Buffer): Promise<SimplePdfParseResult> {
  try {
    console.log('[Simple PDF Parser] Starting PDF parsing');
    
    // 使用 pdfjs-dist 提取文字
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
    });
    
    const pdfDocument = await loadingTask.promise;
    const pageCount = pdfDocument.numPages;
    
    console.log(`[Simple PDF Parser] PDF has ${pageCount} pages`);
    
    let fullText = '';
    
    // 提取每一頁的文字
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdfDocument.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(' ')
        .trim();
      
      if (pageText) {
        fullText += `\n\n${pageText}`;
      }
    }
    
    fullText = fullText.trim();
    
    console.log(`[Simple PDF Parser] Extracted ${fullText.length} characters`);
    
    if (!fullText || fullText.length < 50) {
      throw new Error('PDF 內容過短或為空，可能是掃描版 PDF（圖片格式）。請使用包含文字層的 PDF 檔案。');
    }
    
    return {
      text: fullText,
      pageCount,
    };
  } catch (error) {
    console.error('[Simple PDF Parser] Error:', error);
    
    if (error instanceof Error && error.message.includes('PDF 內容過短')) {
      throw error;
    }
    
    throw new Error(
      `PDF 解析失敗: ${error instanceof Error ? error.message : '未知錯誤'}\n\n` +
      `可能原因：\n` +
      `1. PDF 檔案損壞或格式不支援\n` +
      `2. PDF 是掃描版（圖片格式），沒有文字層\n` +
      `3. PDF 內容被加密或受保護\n\n` +
      `建議：\n` +
      `- 確認 PDF 檔案完整且未損壞\n` +
      `- 如果是掃描版，請使用 OCR 工具轉換後再上傳\n` +
      `- 如果是加密 PDF，請先解除保護`
    );
  }
}
