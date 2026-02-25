/**
 * 圖片問題快取功能測試
 * 測試 OCR 提取和快取搜尋功能
 */

import { describe, it, expect } from 'vitest';
import { extractTextFromImageBuffer } from './fileProcessor';
import { searchSimilarQuestion, saveToCache } from './qaCacheService';
import * as fs from 'fs';

describe('Image Question Cache', () => {
  it('should extract text from image and save to cache', async () => {
    // 讀取測試圖片
    const imagePath = '/home/ubuntu/upload/2026-01-23135231.png';
    
    // 檢查檔案是否存在
    if (!fs.existsSync(imagePath)) {
      console.log('[Test] 測試圖片不存在，跳過測試');
      return;
    }
    
    const imageBuffer = fs.readFileSync(imagePath);
    
    // 步驟 1：提取圖片中的文字（OCR）
    console.log('[Test] 開始提取圖片中的文字...');
    const extractedText = await extractTextFromImageBuffer(imageBuffer);
    
    console.log('[Test] 提取的文字:', extractedText);
    console.log('[Test] 文字長度:', extractedText.length);
    
    // 驗證提取的文字不為空
    expect(extractedText).toBeTruthy();
    expect(extractedText.length).toBeGreaterThan(10);
    
    // 步驟 2：將提取的文字保存到快取
    console.log('[Test] 開始保存到快取...');
    const cacheId = await saveToCache(
      extractedText,
      '這是一個測試答案：骨骼肌的收縮需要神經刺激，而心肌則不用。神經刺激是指化學、電刺激。平滑肌的收縮需要神經刺激。',
      'general',
      'general',
      undefined,
      3,
      1 // 假設用戶 ID 為 1
    );
    
    console.log('[Test] 已保存到快取，快取 ID:', cacheId);
    
    // 步驟 3：搜尋相似問題
    console.log('[Test] 開始搜尋相似問題...');
    const result = await searchSimilarQuestion(
      extractedText,
      'general',
      false,
      'general',
      undefined
    );
    
    console.log('[Test] 搜尋結果:', result);
    
    // 驗證搜尋結果
    expect(result).toBeTruthy();
    if (result) {
      expect(result.similarity).toBeGreaterThan(0.8); // 相似度應該很高
      expect(result.answer).toContain('骨骼肌');
      console.log('[Test] ✅ 圖片問題快取功能正常運作');
      console.log('[Test] 相似度:', result.similarity);
    }
  }, 60000); // 設定 60 秒超時，因為 OCR 可能需要較長時間
});
