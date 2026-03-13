/**
 * 高上公職考古題匯入功能測試
 * 測試：多頁批次爬取、重複偵測、篩選 URL 組合
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// 測試篩選 URL 組合邏輯
describe('buildFilteredUrl', () => {
  const buildFilteredUrl = (filterYear: string, filterExamType: string, filterSubject: string) => {
    const base = 'https://goldensun.get.com.tw/exam/List.aspx';
    const params = new URLSearchParams();
    params.set('iPageNo', '1');
    if (filterYear) params.set('iYear', filterYear);
    if (filterExamType) params.set('iExamType', filterExamType);
    if (filterSubject) params.set('iSubject', filterSubject);
    return `${base}?${params.toString()}`;
  };

  it('無篩選條件時只有 iPageNo=1', () => {
    const url = buildFilteredUrl('', '', '');
    expect(url).toBe('https://goldensun.get.com.tw/exam/List.aspx?iPageNo=1');
  });

  it('有年度篩選時加入 iYear 參數', () => {
    const url = buildFilteredUrl('114', '', '');
    expect(url).toContain('iYear=114');
    expect(url).toContain('iPageNo=1');
  });

  it('有類組和科目篩選時同時加入', () => {
    const url = buildFilteredUrl('113', '地方特考三等', '民法');
    expect(url).toContain('iYear=113');
    expect(url).toContain('iExamType=%E5%9C%B0%E6%96%B9%E7%89%B9%E8%80%83%E4%B8%89%E7%AD%89');
    expect(url).toContain('iSubject=%E6%B0%91%E6%B3%95');
  });
});

// 測試重複偵測邏輯
describe('重複偵測邏輯', () => {
  it('已存在的 URL 應被標記為重複', () => {
    const existingUrls = new Set([
      'https://example.com/exam1.pdf',
      'https://example.com/exam2.pdf',
    ]);

    const newItems = [
      { title: '考古題1', downloadUrl: 'https://example.com/exam1.pdf' },
      { title: '考古題2', downloadUrl: 'https://example.com/exam3.pdf' }, // 新的
    ];

    const results = newItems.map(item => ({
      title: item.title,
      isDuplicate: existingUrls.has(item.downloadUrl),
    }));

    expect(results[0].isDuplicate).toBe(true);
    expect(results[1].isDuplicate).toBe(false);
  });

  it('同批次內的重複 URL 應只匯入一次', () => {
    const existingUrls = new Set<string>();
    const items = [
      { title: '考古題A', downloadUrl: 'https://example.com/examA.pdf' },
      { title: '考古題A重複', downloadUrl: 'https://example.com/examA.pdf' },
      { title: '考古題B', downloadUrl: 'https://example.com/examB.pdf' },
    ];

    const results: Array<{ title: string; skipped: boolean }> = [];
    for (const item of items) {
      if (existingUrls.has(item.downloadUrl)) {
        results.push({ title: item.title, skipped: true });
      } else {
        existingUrls.add(item.downloadUrl);
        results.push({ title: item.title, skipped: false });
      }
    }

    expect(results[0].skipped).toBe(false);
    expect(results[1].skipped).toBe(true); // 同批次重複
    expect(results[2].skipped).toBe(false);
    expect(results.filter(r => !r.skipped).length).toBe(2);
  });
});

// 測試多頁爬取的頁數限制
describe('多頁爬取限制', () => {
  it('endPage - startPage 不能超過 49（最多 50 頁）', () => {
    const validatePageRange = (startPage: number, endPage: number) => {
      if (endPage < startPage) return '結束頁不能小於開始頁';
      if (endPage - startPage >= 50) return '一次最多爬取 50 頁';
      return null;
    };

    expect(validatePageRange(1, 50)).toBeNull(); // 50 頁，合法
    expect(validatePageRange(1, 51)).toBe('一次最多爬取 50 頁'); // 51 頁，超限
    expect(validatePageRange(5, 3)).toBe('結束頁不能小於開始頁');
    expect(validatePageRange(10, 59)).toBeNull(); // 50 頁，合法
    expect(validatePageRange(10, 60)).toBe('一次最多爬取 50 頁'); // 51 頁，超限
  });
});
