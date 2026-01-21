/**
 * 檔案處理工具
 * 支援：圖片（Manus AI vision）、純文字、PDF（文字提取）
 */

import { extractTextFromImage } from './ollama';

export interface ExtractedContent {
  text: string;
  type: 'text' | 'image' | 'unsupported';
}

/**
 * Extract text from image buffer using Ollama vision
 */
export async function extractTextFromImageBuffer(buffer: Buffer): Promise<string> {
  try {
    const base64Image = buffer.toString('base64');
    return await extractTextFromImage(base64Image);
  } catch (error) {
    console.error('[FileProcessor] Image extraction error:', error);
    throw new Error('Failed to extract text from image');
  }
}

/**
 * Process uploaded file based on its type
 */
export async function processUploadedFile(
  buffer: Buffer,
  mimeType: string
): Promise<{ text: string; fileType: string }> {
  let text = '';
  let fileType = 'unknown';

  if (mimeType.startsWith('image/')) {
    text = await extractTextFromImageBuffer(buffer);
    fileType = 'image';
  } else if (mimeType === 'application/pdf') {
    // PDF 使用 pdfjs-dist 提取文字
    console.log('[FileProcessor] Processing PDF with pdfjs-dist, buffer size:', buffer.length);
    try {
      // 使用 legacy build for Node.js
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      // 加載 PDF 文件
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
      });
      const pdfDocument = await loadingTask.promise;
      const totalPages = pdfDocument.numPages;
      
      // 檢查頁數限制
      if (totalPages > 10) {
        throw new Error(`PDF 有 ${totalPages} 頁，超過 10 頁限制。請使用線上工具分割：\n- iLovePDF: https://www.ilovepdf.com/zh-tw/split_pdf\n- Smallpdf: https://smallpdf.com/tw/split-pdf\n或者，請只截圖/拍照您要問的那幾頁上傳。`);
      }
      
      // 提取所有頁面的文字
      const textParts: string[] = [];
      for (let i = 1; i <= totalPages; i++) {
        const page = await pdfDocument.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(' ');
        if (pageText.trim()) {
          textParts.push(`--- 第 ${i} 頁 ---\n${pageText}`);
        }
      }
      
      text = textParts.join('\n\n');
      fileType = 'pdf';
      
      // 如果超過 2 頁，添加提示
      if (totalPages > 2) {
        text = `[此 PDF 有 ${totalPages} 頁，建議您明確指定要討論的頁數，例如：「請解釋第 3-4 頁的內容」]\n\n` + text;
      }
      
      if (!text.trim()) {
        throw new Error('PDF中沒有可識別的文字，可能是掃描檔');
      }
      
      console.log('[FileProcessor] PDF text extracted successfully, length:', text.length);
    } catch (error: any) {
      console.error('[FileProcessor] PDF extraction error:', error);
      throw new Error(`PDF檔案讀取失敗: ${error.message}。如果是掃描檔PDF，請轉換為圖片後上傳。`);
    }
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    // Word 檔案處理：使用 mammoth 提取文字
    console.log('[FileProcessor] Processing Word document with mammoth, buffer size:', buffer.length);
    try {
      const mammoth = await import('mammoth');
      const result = await mammoth.extractRawText({ buffer });
      text = result.value;
      fileType = 'word';
      
      if (!text.trim()) {
        throw new Error('Word文件中沒有可讀取的文字內容');
      }
      
      // 檢查字數限制（2000 字）
      const wordCount = text.length;
      if (wordCount > 2000) {
        throw new Error(`Word 文件有 ${wordCount} 字，超過 2000 字限制。請只上傳包含問題的相關段落，或截圖/拍照上傳。`);
      }
      
      console.log('[FileProcessor] Word text extracted successfully, length:', text.length);
    } catch (error: any) {
      console.error('[FileProcessor] Word extraction error:', error);
      throw new Error(`Word檔案讀取失敗: ${error.message}。請確認檔案格式正確。`);
    }
  } else if (mimeType === 'text/plain') {
    // 純文字檔案處理
    console.log('[FileProcessor] Processing text file, buffer size:', buffer.length);
    text = buffer.toString('utf-8');
    fileType = 'text';
    
    if (!text.trim()) {
      throw new Error('文字檔案中沒有內容');
    }
    
    // 檢查字數限制（2000 字）
    const wordCount = text.length;
    if (wordCount > 2000) {
      throw new Error(`文字檔案有 ${wordCount} 字，超過 2000 字限制。請只上傳包含問題的相關段落。`);
    }
    
    console.log('[FileProcessor] Text file processed successfully, length:', text.length);
  } else {
    throw new Error(`不支援的檔案類型: ${mimeType}`);
  }

  return { text, fileType };
}

/**
 * Convert image buffer to base64 for storage/display
 */
export function imageBufferToBase64(buffer: Buffer, mimeType: string): string {
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}

/**
 * 檢查檔案類型是否支援
 */
export function isSupportedFileType(mimeType: string): boolean {
  const supported = [
    'text/plain',
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ];

  return supported.includes(mimeType);
}

/**
 * 取得檔案類型的友善名稱
 */
export function getFileTypeName(mimeType: string): string {
  const typeMap: Record<string, string> = {
    'text/plain': '純文字',
    'image/jpeg': 'JPEG圖片',
    'image/png': 'PNG圖片',
    'image/gif': 'GIF圖片',
    'image/webp': 'WebP圖片',
    'application/pdf': 'PDF文件',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word文件',
    'application/msword': 'Word文件',
  };

  return typeMap[mimeType] || '未知格式';
}
