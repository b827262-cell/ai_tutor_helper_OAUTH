/**
 * 快取功能測試
 * 測試對話區的快取搜尋和保存功能
 */

import { describe, it, expect } from 'vitest';
import { searchSimilarQuestion, saveToCache } from './qaCacheService';

describe('QA Cache Service', () => {
  it('should return userId, createdAt, and hitCount when cache hit', async () => {
    // 測試 searchSimilarQuestion 函數是否返回正確的欄位
    
    // 先保存一個測試問題到快取
    const testQuestion = '什麼是民法第 184 條？測試問題 ' + Date.now();
    const testAnswer = '民法第 184 條規定：因故意或過失，不法侵害他人之權利者，負損害賠償責任。';
    
    const cacheId = await saveToCache(
      testQuestion,
      testAnswer,
      'general',
      'general',
      undefined,
      3,
      1 // 假設用戶 ID 為 1
    );
    
    console.log('[Test] 已保存測試問題到快取，快取 ID:', cacheId);
    
    // 搜尋相似問題
    const result = await searchSimilarQuestion(
      testQuestion,
      'general',
      false,
      'general',
      undefined
    );
    
    console.log('[Test] 搜尋結果:', result);
    
    // 驗證返回值包含必要欄位
    expect(result).toBeTruthy();
    if (result) {
      expect(result).toHaveProperty('question');
      expect(result).toHaveProperty('answer');
      expect(result).toHaveProperty('similarity');
      expect(result).toHaveProperty('cacheId');
      expect(result).toHaveProperty('hitCount');
      expect(result).toHaveProperty('userId');
      expect(result).toHaveProperty('createdAt');
      
      // 驗證欄位類型
      expect(typeof result.hitCount).toBe('number');
      expect(result.userId === null || typeof result.userId === 'number').toBe(true);
      expect(result.createdAt instanceof Date).toBe(true);
      
      console.log('[Test] ✅ 所有欄位都存在且類型正確');
      console.log('[Test] hitCount:', result.hitCount);
      console.log('[Test] userId:', result.userId);
      console.log('[Test] createdAt:', result.createdAt);
    }
  });
  
  it('should save cache with createdBy field', async () => {
    // 測試 saveToCache 函數是否正確保存 createdBy 欄位
    
    const testQuestion = '什麼是行政程序法？測試問題 ' + Date.now();
    const testAnswer = '行政程序法是規範行政機關行使公權力的程序法。';
    const testUserId = 999;
    
    const cacheId = await saveToCache(
      testQuestion,
      testAnswer,
      'general',
      'general',
      undefined,
      3,
      testUserId
    );
    
    console.log('[Test] 已保存測試問題到快取，快取 ID:', cacheId);
    
    // 搜尋剛才保存的問題
    const result = await searchSimilarQuestion(
      testQuestion,
      'general',
      false,
      'general',
      undefined
    );
    
    console.log('[Test] 搜尋結果:', result);
    
    // 驗證 userId 是否正確保存
    expect(result).toBeTruthy();
    if (result) {
      expect(result.userId).toBe(testUserId);
      console.log('[Test] ✅ createdBy 欄位已正確保存為 userId:', result.userId);
    }
  });
});
