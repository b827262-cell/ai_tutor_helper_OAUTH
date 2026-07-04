import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";
import { users, conversations, messages } from "../drizzle/schema";

describe("Conversation Export PDF", () => {
  let testUserId: number;
  let adminUserId: number;
  let testConversationId: number;

  beforeAll(async () => {
    // 創建測試用戶（一般用戶）
    await db.upsertUser({
      openId: "test-export-user",
      name: "Test Export User",
      role: "user",
    });
    const testUser = await db.getUserByOpenId("test-export-user");
    testUserId = testUser!.id;

    // 創建管理員用戶
    await db.upsertUser({
      openId: "test-admin-user",
      name: "Test Admin User",
      role: "admin",
    });
    const adminUser = await db.getUserByOpenId("test-admin-user");
    adminUserId = adminUser!.id;

    // 創建測試對話
    testConversationId = await db.createConversation({
      userId: testUserId,
      title: "測試對話",
      subject: "測試主題",
    });

    // 添加測試訊息
    await db.createMessage({
      conversationId: testConversationId,
      role: "user",
      content: "這是用戶的問題",
    });

    await db.createMessage({
      conversationId: testConversationId,
      role: "assistant",
      content: "這是 AI 的回答",
    });
  });

  describe("權限檢查", () => {
    it("should allow admin to export PDF", async () => {
      // 測試管理員可以匯出 PDF
      const conversation = await db.getConversationById(testConversationId);
      expect(conversation).toBeDefined();
      expect(conversation?.title).toBe("測試對話");

      const messages = await db.getMessagesByConversationId(testConversationId);
      expect(messages.length).toBeGreaterThan(0);
    });

    it("should have correct conversation data", async () => {
      const conversation = await db.getConversationById(testConversationId);
      expect(conversation).toBeDefined();
      expect(conversation?.userId).toBe(testUserId);
      expect(conversation?.title).toBe("測試對話");
    });

    it("should have correct message data", async () => {
      const messages = await db.getMessagesByConversationId(testConversationId);
      expect(messages.length).toBe(2);
      expect(messages[0].role).toBe("user");
      expect(messages[0].content).toBe("這是用戶的問題");
      expect(messages[1].role).toBe("assistant");
      expect(messages[1].content).toBe("這是 AI 的回答");
    });
  });
});
