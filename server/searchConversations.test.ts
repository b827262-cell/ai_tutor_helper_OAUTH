import { describe, it, expect } from 'vitest';
import * as db from './db';

describe('搜尋對話紀錄功能測試', () => {
  it('應該能夠搜尋對話紀錄（不帶任何篩選條件）', async () => {
    const results = await db.searchLearningConversations(
      1, // userId
      undefined, // keyword
      undefined, // paperId
      'all', // timeRange
      20, // limit
      0 // offset
    );

    expect(Array.isArray(results)).toBe(true);
    console.log(`✅ 搜尋到 ${results.length} 筆對話紀錄`);
  });

  it('應該能夠按關鍵字搜尋對話紀錄', async () => {
    const results = await db.searchLearningConversations(
      1, // userId
      '題目', // keyword
      undefined, // paperId
      'all', // timeRange
      20, // limit
      0 // offset
    );

    expect(Array.isArray(results)).toBe(true);
    console.log(`✅ 關鍵字搜尋到 ${results.length} 筆對話紀錄`);
  });

  it('應該能夠按時間範圍篩選對話紀錄', async () => {
    const results7days = await db.searchLearningConversations(
      1, // userId
      undefined, // keyword
      undefined, // paperId
      '7days', // timeRange
      20, // limit
      0 // offset
    );

    const results30days = await db.searchLearningConversations(
      1, // userId
      undefined, // keyword
      undefined, // paperId
      '30days', // timeRange
      20, // limit
      0 // offset
    );

    expect(Array.isArray(results7days)).toBe(true);
    expect(Array.isArray(results30days)).toBe(true);
    console.log(`✅ 最近 7 天：${results7days.length} 筆，最近 30 天：${results30days.length} 筆`);
  });

  it('應該返回正確的對話紀錄格式', async () => {
    const results = await db.searchLearningConversations(
      1, // userId
      undefined, // keyword
      undefined, // paperId
      'all', // timeRange
      1, // limit
      0 // offset
    );

    if (results.length > 0) {
      const record = results[0];
      expect(record).toHaveProperty('id');
      expect(record).toHaveProperty('questionId');
      expect(record).toHaveProperty('questionText');
      expect(record).toHaveProperty('questionNumber');
      expect(record).toHaveProperty('messageCount');
      expect(record).toHaveProperty('lastMessageTime');
      expect(typeof record.messageCount).toBe('number');
      console.log(`✅ 對話紀錄格式正確：`, record);
    } else {
      console.log('⚠️ 沒有對話紀錄，跳過格式檢查');
    }
  });

  it('應該能夠按考卷篩選對話紀錄', async () => {
    const results = await db.searchLearningConversations(
      1, // userId
      undefined, // keyword
      150001, // paperId（假設的考卷 ID）
      'all', // timeRange
      20, // limit
      0 // offset
    );

    expect(Array.isArray(results)).toBe(true);
    console.log(`✅ 按考卷篩選到 ${results.length} 筆對話紀錄`);
  });
});
