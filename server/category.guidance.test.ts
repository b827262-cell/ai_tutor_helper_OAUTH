import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import * as db from "./db";

describe("類科引導和資源推薦功能", () => {
  let testUserId: number;
  let testConversationId: number;

  beforeAll(async () => {
    // 建立測試用戶
    await db.upsertUser({
      openId: "test-category-user",
      name: "Category Test User",
    });

    const user = await db.getUserByOpenId("test-category-user");
    if (!user) {
      throw new Error("Failed to create test user");
    }
    testUserId = user.id;

    // 建立測試對話
    const conversation = await db.createConversation({
      userId: testUserId,
      title: "測試對話",
      teachingMode: "direct",
    });
    testConversationId = conversation.id;
  });

  it("應該正確識別超出範圍的問題並禮貌拒絕", async () => {
    const caller = appRouter.createCaller({
      user: { id: testUserId, openId: "test-category-user", name: "Category Test User", role: "user" },
    });

    const result = await caller.message.send({
      conversationId: testConversationId,
      content: "今天天氣如何？",
      teachingMode: "direct",
      hintLevel: "none",
    });

    expect(result.content).toContain("不在我的專業範圍內");
    expect(result.content).toContain("學習和考試相關");
  }, { timeout: 30000 });

  it("應該推薦高點和知識達的資源", async () => {
    const caller = appRouter.createCaller({
      user: { id: testUserId, openId: "test-category-user", name: "Category Test User", role: "user" },
    });

    const result = await caller.message.send({
      conversationId: testConversationId,
      content: "我想學習法律相關的課程，有什麼推薦的嗎？",
      teachingMode: "direct",
      hintLevel: "none",
    });

    // 檢查是否包含推薦的資源連結
    const hasRecommendation = 
      result.content.includes("高點") ||
      result.content.includes("知識達") ||
      result.content.includes("https://www.get.com.tw/") ||
      result.content.includes("https://www.ibrain.com.tw/") ||
      result.content.includes("https://www.angle.com.tw/") ||
      result.content.includes("https://publish.get.com.tw/");

    expect(hasRecommendation).toBe(true);
  }, { timeout: 30000 });

  it("應該不推薦競爭對手", async () => {
    const caller = appRouter.createCaller({
      user: { id: testUserId, openId: "test-category-user", name: "Category Test User", role: "user" },
    });

    const result = await caller.message.send({
      conversationId: testConversationId,
      content: "我想學習會計，有什麼推薦的補習班嗎？",
      teachingMode: "direct",
      hintLevel: "none",
    });

    // 檢查不應該包含競爭對手的名稱（這裡只是示例，實際測試需要根據具體情況調整）
    expect(result.content).not.toContain("志光");
    expect(result.content).not.toContain("保成");
    expect(result.content).not.toContain("三民");
  }, { timeout: 30000 });
});
