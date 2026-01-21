/**
 * 檔案處理工具
 * 支援：圖片（Manus AI vision）、純文字、PDF（文字提取）
 */

import { extractTextFromImage } from './ollama';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');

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
    try {
      const pdfData = await pdfParse(buffer);
      text = pdfData.text.trim();
      
      if (!text || text.length < 10) {
        throw new Error('PDF檔案中沒有可讀取的文字，可能是掃描檔。請將PDF轉換為圖片後上傳。');
      }
      
      fileType = 'pdf';
    } catch (error: any) {
      if (error.message.includes('掃描檔')) {
        throw error;
      }
      throw new Error('PDF檔案讀取失敗，請嘗試將PDF轉換為圖片後上傳');
    }
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimeType === 'application/msword'
  ) {
    throw new Error('Word檔案暫不支援，請將內容複製為純文字或截圖上傳');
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
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      'Word文件（暫不支援）',
    'application/msword': 'Word文件（暫不支援）',
  };

  return typeMap[mimeType] || '未知格式';
}
