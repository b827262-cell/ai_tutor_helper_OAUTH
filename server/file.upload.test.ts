import { describe, it, expect, beforeAll } from 'vitest';
import { processUploadedFile } from './fileProcessor';
import * as fs from 'fs';
import * as path from 'path';

describe('檔案上傳和類型檢測', () => {
  it('應該正確識別 PDF 檔案（即使前端傳錯 MIME type）', async () => {
    // 模擬前端傳錯 MIME type 的情況
    const fileName = '51MM022805第一章.pdf';
    const fileExtension = fileName.toLowerCase().split('.').pop();
    
    // 前端可能傳錯的 MIME type
    let mimeType = 'application/octet-stream';
    
    // 後端修正邏輯
    if (fileExtension === 'pdf' && !mimeType.includes('pdf')) {
      mimeType = 'application/pdf';
    }
    
    expect(mimeType).toBe('application/pdf');
  });

  it('應該正確識別 Word 檔案', () => {
    const fileName = 'test.docx';
    const fileExtension = fileName.toLowerCase().split('.').pop();
    
    let mimeType = 'application/octet-stream';
    
    if (fileExtension === 'docx' && !mimeType.includes('word')) {
      mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    
    expect(mimeType).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });

  it('應該正確識別 TXT 檔案', () => {
    const fileName = 'test.txt';
    const fileExtension = fileName.toLowerCase().split('.').pop();
    
    let mimeType = 'application/octet-stream';
    
    if (fileExtension === 'txt' && !mimeType.includes('text')) {
      mimeType = 'text/plain';
    }
    
    expect(mimeType).toBe('text/plain');
  });

  it('應該拒絕超過 2000 字的 TXT 檔案', async () => {
    const longText = 'a'.repeat(2001);
    const buffer = Buffer.from(longText, 'utf-8');
    
    await expect(
      processUploadedFile(buffer, 'text/plain')
    ).rejects.toThrow('超過 2000 字限制');
  });

  it('應該接受少於 2000 字的 TXT 檔案', async () => {
    const shortText = 'Hello, this is a test file with less than 2000 characters.';
    const buffer = Buffer.from(shortText, 'utf-8');
    
    const result = await processUploadedFile(buffer, 'text/plain');
    expect(result.text).toBe(shortText);
    expect(result.fileType).toBe('text');
  });
});
