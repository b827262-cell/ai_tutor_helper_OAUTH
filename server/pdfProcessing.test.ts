/**
 * PDF 處理整合測試
 */

import { describe, it, expect } from 'vitest';
import { processUploadedFile } from './fileProcessor';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('PDF 處理功能', () => {
  it('應該能夠提取 PDF 檔案中的文字', async () => {
    // 讀取測試 PDF 檔案
    const pdfPath = join(process.cwd(), 'test_math.pdf');
    const pdfBuffer = readFileSync(pdfPath);

    // 處理 PDF 檔案
    const result = await processUploadedFile(pdfBuffer, 'application/pdf');

    // 驗證結果
    expect(result.fileType).toBe('pdf');
    expect(result.text).toBeTruthy();
    expect(result.text.length).toBeGreaterThan(0);
    
    // 驗證文字內容包含關鍵字
    expect(result.text).toContain('Math');
    expect(result.text).toContain('Calculate');
    
    console.log('PDF 提取的文字:', result.text);
  }, 30000); // 30 秒超時

  it('應該能夠處理純文字檔案', async () => {
    const textContent = '這是一個測試文字檔案\n包含多行內容';
    const textBuffer = Buffer.from(textContent, 'utf-8');

    const result = await processUploadedFile(textBuffer, 'text/plain');

    expect(result.fileType).toBe('text');
    expect(result.text).toBe(textContent);
  });

  it('應該拒絕不支援的檔案類型', async () => {
    const buffer = Buffer.from('test', 'utf-8');

    await expect(
      processUploadedFile(buffer, 'application/zip')
    ).rejects.toThrow('不支援的檔案類型');
  });
});
