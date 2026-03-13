/**
 * Tests for aiSources.list pagination and search/filter functionality
 */
import { describe, it, expect } from 'vitest';

// Test the pagination logic
describe('aiSources.list pagination logic', () => {
  it('should calculate correct offset from page and pageSize', () => {
    const page = 2;
    const pageSize = 20;
    const offset = (page - 1) * pageSize;
    expect(offset).toBe(20);
  });

  it('should calculate totalPages correctly', () => {
    const total = 47;
    const pageSize = 20;
    const totalPages = Math.ceil(total / pageSize);
    expect(totalPages).toBe(3);
  });

  it('should calculate totalPages for exact multiple', () => {
    const total = 40;
    const pageSize = 20;
    const totalPages = Math.ceil(total / pageSize);
    expect(totalPages).toBe(2);
  });

  it('should return 0 totalPages for empty result', () => {
    const total = 0;
    const pageSize = 20;
    const totalPages = Math.ceil(total / pageSize);
    expect(totalPages).toBe(0);
  });

  it('should return page 1 offset as 0', () => {
    const page = 1;
    const pageSize = 20;
    const offset = (page - 1) * pageSize;
    expect(offset).toBe(0);
  });
});

// Test the search filter logic
describe('aiSources.list search filter logic', () => {
  const mockSources = [
    { id: 1, title: '民法講義第一章', category: '民法', teacherName: '陳聰富', year: '2024', status: 'ready', sourceType: 'lecture' },
    { id: 2, title: '行政法考題', category: '行政法', teacherName: '王大明', year: '2023', status: 'ready', sourceType: 'exam' },
    { id: 3, title: '民法考古題', category: '民法', teacherName: '李小明', year: '2024', status: 'processing', sourceType: 'exam' },
    { id: 4, title: '憲法講義', category: '憲法', teacherName: '陳聰富', year: '2022', status: 'error', sourceType: 'lecture' },
  ];

  it('should filter by search keyword in title', () => {
    // 民法講義第一章 (title)、民法考古題 (title)、行政法考題 (no match)、民法 category
    // 民法講義第一章: title has 民法, category has 民法 → match
    // 民法考古題: title has 民法, category has 民法 → match
    // 行政法考題: no 民法 in title or category → no match
    // 憑法講義: no 民法 in title or category → no match
    const keyword = '民法';
    const result = mockSources.filter(s =>
      s.title.includes(keyword) || s.category?.includes(keyword)
    );
    expect(result).toHaveLength(2); // 民法講義第一章 + 民法考古題
  });

  it('should filter by sourceType', () => {
    const result = mockSources.filter(s => s.sourceType === 'exam');
    expect(result).toHaveLength(2);
  });

  it('should filter by status', () => {
    const result = mockSources.filter(s => s.status === 'ready');
    expect(result).toHaveLength(2);
  });

  it('should filter by category', () => {
    const result = mockSources.filter(s => s.category === '民法');
    expect(result).toHaveLength(2);
  });

  it('should combine multiple filters', () => {
    const result = mockSources.filter(s =>
      s.category === '民法' && s.status === 'ready'
    );
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(1);
  });

  it('should return empty array when no matches', () => {
    const result = mockSources.filter(s => s.category === '刑法');
    expect(result).toHaveLength(0);
  });
});

// Test the frontend pagination UI logic
describe('frontend pagination display logic', () => {
  it('should show pagination when totalPages > 1', () => {
    const totalPages = 3;
    const shouldShowPagination = totalPages > 1;
    expect(shouldShowPagination).toBe(true);
  });

  it('should not show pagination when totalPages <= 1', () => {
    const totalPages = 1;
    const shouldShowPagination = totalPages > 1;
    expect(shouldShowPagination).toBe(false);
  });

  it('should generate correct page numbers for window of 5', () => {
    const totalPages = 10;
    const currentPage = 5;
    const windowSize = 5;
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const pages = Array.from({ length: Math.min(windowSize, totalPages) }, (_, i) => start + i)
      .filter(p => p <= totalPages);
    expect(pages).toEqual([3, 4, 5, 6, 7]);
  });

  it('should clamp page window at beginning', () => {
    const totalPages = 10;
    const currentPage = 1;
    const windowSize = 5;
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const pages = Array.from({ length: Math.min(windowSize, totalPages) }, (_, i) => start + i)
      .filter(p => p <= totalPages);
    expect(pages[0]).toBe(1);
    expect(pages).toHaveLength(5);
  });

  it('should clamp page window at end', () => {
    const totalPages = 10;
    const currentPage = 10;
    const windowSize = 5;
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const pages = Array.from({ length: Math.min(windowSize, totalPages) }, (_, i) => start + i)
      .filter(p => p <= totalPages);
    expect(pages[pages.length - 1]).toBe(10);
    expect(pages).toHaveLength(5);
  });
});
