/**
 * 檔案處理功能測試
 */

import { describe, it, expect } from 'vitest';
import { isSupportedFileType, getFileTypeName } from './fileProcessor';

describe('檔案類型檢查', () => {
  it('應該支援純文字檔案', () => {
    expect(isSupportedFileType('text/plain')).toBe(true);
  });

  it('應該支援 JPEG 圖片', () => {
    expect(isSupportedFileType('image/jpeg')).toBe(true);
  });

  it('應該支援 PNG 圖片', () => {
    expect(isSupportedFileType('image/png')).toBe(true);
  });

  it('應該支援 GIF 圖片', () => {
    expect(isSupportedFileType('image/gif')).toBe(true);
  });

  it('應該支援 WebP 圖片', () => {
    expect(isSupportedFileType('image/webp')).toBe(true);
  });

  it('應該支援 PDF 檔案', () => {
    expect(isSupportedFileType('application/pdf')).toBe(true);
  });

  it('不應該支援 Word 檔案', () => {
    expect(isSupportedFileType('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(false);
    expect(isSupportedFileType('application/msword')).toBe(false);
  });

  it('不應該支援未知檔案類型', () => {
    expect(isSupportedFileType('application/zip')).toBe(false);
    expect(isSupportedFileType('video/mp4')).toBe(false);
  });
});

describe('檔案類型名稱', () => {
  it('應該返回純文字的友善名稱', () => {
    expect(getFileTypeName('text/plain')).toBe('純文字');
  });

  it('應該返回 JPEG 圖片的友善名稱', () => {
    expect(getFileTypeName('image/jpeg')).toBe('JPEG圖片');
  });

  it('應該返回 PNG 圖片的友善名稱', () => {
    expect(getFileTypeName('image/png')).toBe('PNG圖片');
  });

  it('應該返回 PDF 的友善名稱', () => {
    expect(getFileTypeName('application/pdf')).toBe('PDF文件');
  });

  it('應該返回未知格式的友善名稱', () => {
    expect(getFileTypeName('application/unknown')).toBe('未知格式');
  });
});
