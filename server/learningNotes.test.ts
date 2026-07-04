/**
 * 學習筆記管理功能測試
 */

import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import type { Context } from "./_core/context";

describe("學習筆記管理 API 測試", () => {
  // 模擬用戶上下文
  const mockContext: Context = {
    user: {
      id: 1,
      openId: "test-user",
      name: "測試用戶",
      role: "user",
      createdAt: new Date(),
    },
    req: {} as any,
    res: {} as any,
  };

  const caller = appRouter.createCaller(mockContext);

  describe("learningNotes.list", () => {
    it("應該能夠查詢學習筆記列表", async () => {
      const result = await caller.learningNotes.list({ search: "" });
      
      expect(result).toBeDefined();
      expect(result.conversations).toBeDefined();
      expect(Array.isArray(result.conversations)).toBe(true);
    });

    it("應該支援搜尋功能", async () => {
      const result = await caller.learningNotes.list({ search: "測試" });
      
      expect(result).toBeDefined();
      expect(result.conversations).toBeDefined();
      expect(Array.isArray(result.conversations)).toBe(true);
    });
  });

  describe("learningNotes.getById", () => {
    it("查詢不存在的筆記應該拋出錯誤", async () => {
      await expect(
        caller.learningNotes.getById({ id: 999999 })
      ).rejects.toThrow("學習筆記不存在");
    });
  });

  describe("learningNotes.updateTitle", () => {
    it("更新不存在的筆記標題應該拋出錯誤", async () => {
      await expect(
        caller.learningNotes.updateTitle({ id: 999999, title: "新標題" })
      ).rejects.toThrow("學習筆記不存在");
    });
  });

  describe("learningNotes.delete", () => {
    it("刪除不存在的筆記應該拋出錯誤", async () => {
      await expect(
        caller.learningNotes.delete({ id: 999999 })
      ).rejects.toThrow("學習筆記不存在");
    });
  });
});

describe("學習筆記管理功能整合測試", () => {
  const mockContext: Context = {
    user: {
      id: 1,
      openId: "test-user",
      name: "測試用戶",
      role: "user",
      createdAt: new Date(),
    },
    req: {} as any,
    res: {} as any,
  };

  const caller = appRouter.createCaller(mockContext);

  it("完整流程：列表查詢 → 搜尋 → 查看詳情", async () => {
    // 1. 查詢列表
    const listResult = await caller.learningNotes.list({ search: "" });
    expect(listResult.conversations).toBeDefined();
    
    // 2. 搜尋功能
    const searchResult = await caller.learningNotes.list({ search: "測試關鍵字" });
    expect(searchResult.conversations).toBeDefined();
    
    // 3. 如果有筆記，嘗試查看詳情
    if (listResult.conversations.length > 0) {
      const firstNote = listResult.conversations[0];
      const detailResult = await caller.learningNotes.getById({ id: firstNote.id });
      expect(detailResult.conversation).toBeDefined();
      expect(detailResult.conversation.id).toBe(firstNote.id);
    }
  });
});
