import { describe, it, expect } from 'vitest';
import { searchLawArticles } from './db';

describe('跨法搜尋功能測試', () => {
  it('選擇「全部法規」時應該返回多個不同法規的條文', async () => {
    // 搜尋關鍵字「1」
    const results = await searchLawArticles('全部法規', '1', 50);
    
    // 檢查是否有結果
    expect(results.length).toBeGreaterThan(0);
    
    // 提取所有法規名稱
    const lawNames = new Set(results.map(r => r.lawName));
    
    // 應該包含多個不同的法規（至少 3 個）
    expect(lawNames.size).toBeGreaterThanOrEqual(3);
    
    // 檢查是否包含預期的法規
    const lawNamesArray = Array.from(lawNames);
    console.log('搜尋到的法規：', lawNamesArray);
    
    // 應該包含中華民國憲法、公司法、刑事訴訟法等
    expect(lawNamesArray.some(name => name.includes('中華民國憲法'))).toBe(true);
  });

  it('每個法規最多返回 5 條結果', async () => {
    // 搜尋關鍵字「1」
    const results = await searchLawArticles('全部法規', '1', 50);
    
    // 統計每個法規的條文數量
    const lawCounts = new Map<string, number>();
    results.forEach(r => {
      lawCounts.set(r.lawName, (lawCounts.get(r.lawName) || 0) + 1);
    });
    
    // 每個法規最多 5 條
    lawCounts.forEach((count, lawName) => {
      expect(count).toBeLessThanOrEqual(5);
      console.log(`${lawName}: ${count} 條`);
    });
  });

  it('搜尋特定法規時只返回該法規的條文', async () => {
    // 搜尋「民法」中包含「1」的條文
    const results = await searchLawArticles('民法', '1', 10);
    
    // 檢查是否有結果
    expect(results.length).toBeGreaterThan(0);
    
    // 所有結果都應該是民法
    results.forEach(r => {
      expect(r.lawName).toBe('民法');
    });
  });

  it('搜尋結果應該按法規名稱和條號排序', async () => {
    // 搜尋關鍵字「1」
    const results = await searchLawArticles('全部法規', '1', 50);
    
    // 檢查排序
    for (let i = 1; i < results.length; i++) {
      const prev = results[i - 1];
      const curr = results[i];
      
      // 如果法規名稱相同，條號應該遞增
      if (prev.lawName === curr.lawName) {
        expect(prev.articleNo.localeCompare(curr.articleNo)).toBeLessThanOrEqual(0);
      } else {
        // 否則法規名稱應該遞增
        expect(prev.lawName.localeCompare(curr.lawName)).toBeLessThan(0);
      }
    }
  });
});
