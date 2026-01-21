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
  } else if (mimeType === 'text/plain') {
    text = buffer.toString('utf-8');
    fileType = 'text';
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
      
      // 提取所有頁面的文字
      const textParts: string[] = [];
      for (let i = 1; i <= pdfDocument.numPages; i++) {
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
      
      console.log('[FileProcessor] Word text extracted successfully, length:', text.length);
    } catch (error: any) {
      console.error('[FileProcessor] Word extraction error:', error);
      throw new Error(`Word檔案讀取失敗: ${error.message}。請確認檔案格式正確。`);
    }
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
