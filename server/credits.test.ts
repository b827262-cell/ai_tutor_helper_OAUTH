/**
 * 點數系統測試
 * 測試點數的增加、扣除、交易記錄等功能
 */

import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";

describe("Credits System", () => {
  let testUserId: number;

  beforeAll(async () => {
    // 創建測試用戶
    const testUser = {
      openId: `test_credits_${Date.now()}`,
      name: "測試用戶",
      email: "test@example.com",
    };
    
    await db.upsertUser(testUser);
    
    // 獲取用戶 ID
    const user = await db.getUserByOpenId(testUser.openId);
    if (!user) {
      throw new Error("Failed to create test user");
    }
    testUserId = user.id;
  });

  it("should get user credits balance", async () => {
    const balance = await db.getUserCredits(testUserId);
    expect(balance).toBeGreaterThanOrEqual(0);
  });

  it("should add credits to user", async () => {
    const initialBalance = await db.getUserCredits(testUserId);
    
    await db.addUserCredits(testUserId, 50, "admin_add", "測試加點");
    
    const newBalance = await db.getUserCredits(testUserId);
    expect(newBalance).toBe(initialBalance + 50);
  });

  it("should deduct credits from user when balance is sufficient", async () => {
    // 先確保有足夠的點數
    await db.addUserCredits(testUserId, 100, "admin_add", "測試準備");
    
    const initialBalance = await db.getUserCredits(testUserId);
    
    const success = await db.deductUserCredits(
      testUserId,
      10,
      "image_upload",
      "測試扣點"
    );
    
    expect(success).toBe(true);
    
    const newBalance = await db.getUserCredits(testUserId);
    expect(newBalance).toBe(initialBalance - 10);
  });

  it("should fail to deduct credits when balance is insufficient", async () => {
    // 獲取當前餘額
    const currentBalance = await db.getUserCredits(testUserId);
    
    // 嘗試扣除超過餘額的點數
    const success = await db.deductUserCredits(
      testUserId,
      currentBalance + 100,
      "image_upload",
      "測試餘額不足"
    );
    
    expect(success).toBe(false);
    
    // 確認餘額未改變
    const newBalance = await db.getUserCredits(testUserId);
    expect(newBalance).toBe(currentBalance);
  });

  it("should record credit transactions", async () => {
    const initialBalance = await db.getUserCredits(testUserId);
    
    // 執行一次加點
    await db.addUserCredits(testUserId, 20, "admin_add", "測試交易記錄");
    
    // 獲取交易記錄
    const transactions = await db.getUserCreditTransactions(testUserId, 10);
    
    expect(transactions.length).toBeGreaterThan(0);
    
    // 檢查最新的交易記錄
    const latestTransaction = transactions[0];
    expect(latestTransaction.userId).toBe(testUserId);
    expect(latestTransaction.amount).toBe(20);
    expect(latestTransaction.type).toBe("admin_add");
    expect(latestTransaction.balanceBefore).toBe(initialBalance);
    expect(latestTransaction.balanceAfter).toBe(initialBalance + 20);
  });

  it("should check if user has received initial grant", async () => {
    // 創建新用戶
    const newUser = {
      openId: `test_initial_grant_${Date.now()}`,
      name: "新用戶",
    };
    
    await db.upsertUser(newUser);
    const user = await db.getUserByOpenId(newUser.openId);
    if (!user) {
      throw new Error("Failed to create new user");
    }
    
    // 檢查是否已領取首次贈點（應該是 false）
    const hasReceived = await db.hasReceivedInitialGrant(user.id);
    expect(hasReceived).toBe(false);
    
    // 發放首次贈點
    await db.addUserCredits(user.id, 100, "initial_grant", "首次登入贈送");
    
    // 再次檢查（應該是 true）
    const hasReceivedAfter = await db.hasReceivedInitialGrant(user.id);
    expect(hasReceivedAfter).toBe(true);
  });

  it("should maintain correct balance after multiple operations", { timeout: 15000 }, async () => {
    // 創建新用戶進行完整測試
    const newUser = {
      openId: `test_multiple_ops_${Date.now()}`,
      name: "多次操作測試用戶",
    };
    
    await db.upsertUser(newUser);
    const user = await db.getUserByOpenId(newUser.openId);
    if (!user) {
      throw new Error("Failed to create new user");
    }
    
    // 初始餘額應該是 0
    let balance = await db.getUserCredits(user.id);
    expect(balance).toBe(0);
    
    // 首次贈點 100
    await db.addUserCredits(user.id, 100, "initial_grant", "首次登入");
    balance = await db.getUserCredits(user.id);
    expect(balance).toBe(100);
    
    // 扣除 1 點（上傳圖片）
    await db.deductUserCredits(user.id, 1, "image_upload", "上傳圖片");
    balance = await db.getUserCredits(user.id);
    expect(balance).toBe(99);
    
    // 扣除 1 點（AI 解析）
    await db.deductUserCredits(user.id, 1, "ai_analysis", "AI 解析");
    balance = await db.getUserCredits(user.id);
    expect(balance).toBe(98);
    
    // 管理者加點 50
    await db.addUserCredits(user.id, 50, "admin_add", "管理者加點");
    balance = await db.getUserCredits(user.id);
    expect(balance).toBe(148);
    
    // 扣除 1 點（智能課堂）
    await db.deductUserCredits(user.id, 1, "classroom_upload", "智能課堂");
    balance = await db.getUserCredits(user.id);
    expect(balance).toBe(147);
  });
});
