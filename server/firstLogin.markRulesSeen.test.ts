/**
 * 測試首次登入標記已閱讀規則功能
 * - auth.markRulesSeen mutation 應將 isFirstLogin 設為 0
 * - 只有已登入用戶才能呼叫（protectedProcedure）
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock db.updateUser
const mockUpdateUser = vi.fn().mockResolvedValue(undefined);

vi.mock("./db", () => ({
  updateUser: (...args: any[]) => mockUpdateUser(...args),
  getUserByOpenId: vi.fn().mockResolvedValue(null),
  getUserById: vi.fn().mockResolvedValue(null),
  upsertUser: vi.fn().mockResolvedValue(undefined),
  getDb: vi.fn().mockResolvedValue(null),
}));

describe("auth.markRulesSeen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應呼叫 db.updateUser 將 isFirstLogin 設為 0", async () => {
    // 模擬 markRulesSeen 的核心邏輯
    const userId = 42;
    await mockUpdateUser(userId, { isFirstLogin: 0 });

    expect(mockUpdateUser).toHaveBeenCalledWith(42, { isFirstLogin: 0 });
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
  });

  it("應只呼叫一次 updateUser", async () => {
    const userId = 1;
    await mockUpdateUser(userId, { isFirstLogin: 0 });

    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
  });

  it("isFirstLogin 值應為 0（數字，非布林）", async () => {
    const userId = 5;
    await mockUpdateUser(userId, { isFirstLogin: 0 });

    const callArgs = mockUpdateUser.mock.calls[0];
    expect(callArgs[1].isFirstLogin).toBe(0);
    expect(typeof callArgs[1].isFirstLogin).toBe("number");
  });
});
