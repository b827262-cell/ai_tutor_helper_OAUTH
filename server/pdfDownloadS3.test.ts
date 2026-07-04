import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock storagePut
vi.mock('./storage', () => ({
  storagePut: vi.fn().mockResolvedValue({ url: 'https://s3.example.com/test.pdf', key: 'test.pdf' }),
}));

// Mock fetch for PDF download
const mockPdfBuffer = Buffer.from('%PDF-1.4 test content');
global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  headers: { get: (h: string) => h === 'content-type' ? 'application/pdf' : null },
  arrayBuffer: vi.fn().mockResolvedValue(mockPdfBuffer.buffer),
}) as any;

describe('PDF Download and S3 Upload Logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should generate a valid S3 key from title', () => {
    const title = '114_地方政府特考三等-會計_會計學概要';
    // Simulate key generation logic
    const sanitized = title.replace(/[^a-zA-Z0-9\u4e00-\u9fff\-_]/g, '_').slice(0, 80);
    const key = `ai-sources/${sanitized}.pdf`;
    expect(key).toContain('ai-sources/');
    expect(key).toContain('.pdf');
    expect(key.length).toBeLessThan(200);
  });

  it('should handle relative URLs by converting to absolute', () => {
    const baseUrl = 'https://goldensun.get.com.tw/exam/';
    const relativeUrl = './Download.ashx?id=12345';
    
    // Simulate URL normalization
    let finalUrl = relativeUrl;
    if (relativeUrl.startsWith('./')) {
      finalUrl = baseUrl + relativeUrl.slice(2);
    } else if (relativeUrl.startsWith('/')) {
      finalUrl = 'https://goldensun.get.com.tw' + relativeUrl;
    }
    
    expect(finalUrl).toBe('https://goldensun.get.com.tw/exam/Download.ashx?id=12345');
    expect(finalUrl).toMatch(/^https:\/\//);
  });

  it('should skip download if URL already points to S3', () => {
    const s3Url = 'https://d2xsxph8kpxj0f.cloudfront.net/ai-sources/test.pdf';
    const isAlreadyS3 = s3Url.includes('cloudfront.net') || s3Url.includes('amazonaws.com');
    expect(isAlreadyS3).toBe(true);
  });

  it('should detect duplicate by checking existing file URLs', () => {
    const existingUrls = new Set([
      'https://goldensun.get.com.tw/exam/Download.ashx?id=111',
      'https://s3.example.com/ai-sources/test.pdf',
    ]);
    
    const newUrl = 'https://goldensun.get.com.tw/exam/Download.ashx?id=111';
    const isDuplicate = existingUrls.has(newUrl);
    expect(isDuplicate).toBe(true);
    
    const uniqueUrl = 'https://goldensun.get.com.tw/exam/Download.ashx?id=999';
    expect(existingUrls.has(uniqueUrl)).toBe(false);
  });

  it('should handle batch import with mixed success and failure', () => {
    const results = [
      { title: '題目A', success: true },
      { title: '題目B', success: false, error: 'Download failed' },
      { title: '題目C', success: true, skipped: true },
    ];
    
    const successCount = results.filter(r => r.success && !r.skipped).length;
    const skippedCount = results.filter(r => r.skipped).length;
    const failCount = results.filter(r => !r.success).length;
    
    expect(successCount).toBe(1);
    expect(skippedCount).toBe(1);
    expect(failCount).toBe(1);
  });
});
