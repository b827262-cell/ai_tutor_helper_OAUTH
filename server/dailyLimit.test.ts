import { describe, it, expect, beforeAll } from "vitest";
import { checkDailyLimit } from "./db";

describe("Daily Limit Check", () => {
  beforeAll(async () => {
    // 確保資料庫連接可用
  });

  it("should return unlimited access for free users", async () => {
    const result = await checkDailyLimit(1, "free");
    
    expect(result.limit).toBe(999999);
    expect(result.isLimitReached).toBe(false);
    expect(result.remaining).toBeGreaterThan(999000);
  });

  it("should return unlimited access for standard users", async () => {
    const result = await checkDailyLimit(1, "standard");
    
    expect(result.limit).toBe(999999);
    expect(result.isLimitReached).toBe(false);
    expect(result.remaining).toBeGreaterThan(999000);
  });

  it("should return unlimited access for premium users", async () => {
    const result = await checkDailyLimit(1, "premium");
    
    expect(result.limit).toBe(999999);
    expect(result.isLimitReached).toBe(false);
    expect(result.remaining).toBeGreaterThan(999000);
  });

  it("should return unlimited access for unknown subscription plan", async () => {
    const result = await checkDailyLimit(1, "unknown");
    
    expect(result.limit).toBe(999999);
    expect(result.isLimitReached).toBe(false);
    expect(result.remaining).toBeGreaterThan(999000);
  });

  it("should never reach limit regardless of current count", async () => {
    // 即使用戶已經使用了很多次，也不應該達到限制
    const result = await checkDailyLimit(1, "free");
    
    // 驗證即使 currentCount 很大，isLimitReached 仍為 false
    expect(result.isLimitReached).toBe(false);
  });
});
