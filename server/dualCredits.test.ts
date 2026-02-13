import { describe, it, expect, beforeAll } from 'vitest';
import * as db from './db';
import { getDb } from './db';
import { users } from '../drizzle/schema';

describe('雙點u6578系u7d71測u8a66', () => {
  let testUserId: number;

  beforeAll(async () => {
    // 創建u6e2cu8a66用戶
    const database = await getDb();
    const result = await database.insert(users).values({
      openId: `test-dual-credits-${Date.now()}`,
      name: '測u8a66用戶',
      email: `test-dual-credits-${Date.now()}@example.com`,
      role: 'user',
      permanentCredits: 50,
      dailyCredits: 10,
    });
    testUserId = Number(result[0].insertId);
  });

  it('應該正確計算總點數（永久點數 + 每日點數）', async () => {
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(60); // 50 + 10
  });

  it('應該優先扣除每日點數', async () => {
    // 扣除 5 點（應該從每日點數扣除）
    const success = await db.deductUserCredits(
      testUserId,
      5,
      'image_upload',
      '測試扣除每日點數'
    );
    expect(success).toBe(true);

    // 驗證餘額：永久點數 50，每日點數 5
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(55); // 50 + 5
  });

  it('當每日點數不足時，應該扣除永久點數', async () => {
    // 再扣除 10 點（每日點數只剩 5，需要扣除永久點數 5）
    const success = await db.deductUserCredits(
      testUserId,
      10,
      'ai_analysis',
      '測試扣除永久點數'
    );
    expect(success).toBe(true);

    // 驗證餘額：永久點數 45，每日點數 0
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(45); // 45 + 0
  });

  it('應該將加點加到永久點數', async () => {
    await db.addUserCredits(
      testUserId,
      20,
      'admin_add',
      '測試加點'
    );

    // 驗證餘額：永久點數 65，每日點數 0
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(65); // 65 + 0
  });

  it('應該正確重置所有用戶的每日點數', async () => {
    const affectedRows = await db.resetDailyCreditsForAllUsers();
    expect(affectedRows).toBeGreaterThan(0);

    // 驗證測試用戶的每日點數已重置為 10
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(75); // 65 + 10
  });

  it('當總點數不足時，應該拒絕扣點', async () => {
    const success = await db.deductUserCredits(
      testUserId,
      100,
      'learning_screenshot',
      '測試餘額不足'
    );
    expect(success).toBe(false);

    // 驗證餘額未變：永久點數 65，每日點數 10
    const totalCredits = await db.getUserCredits(testUserId);
    expect(totalCredits).toBe(75);
  });
});
