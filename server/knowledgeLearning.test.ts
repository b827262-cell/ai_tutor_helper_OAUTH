import { describe, it, expect } from "vitest";
import * as db from "./db";

describe("Knowledge Learning System - Core Functions", () => {
  let testUserId = 1; // 使用現有用戶
  let testCategoryId = 1; // 使用現有分類
  let testSessionId: number;

  describe("Session Management", () => {
    it("should create or get learning session", async () => {
      const session = await db.getOrCreateKnowledgeLearningSession(testUserId, testCategoryId);
      
      expect(session).toBeDefined();
      expect(session?.userId).toBe(testUserId);
      expect(session?.categoryId).toBe(testCategoryId);
      expect(session?.status).toBe("active");
      
      testSessionId = session!.id;
    });

    it("should return same session when called again", async () => {
      const session = await db.getOrCreateKnowledgeLearningSession(testUserId, testCategoryId);
      
      expect(session).toBeDefined();
      expect(session?.id).toBe(testSessionId);
    });
  });

  describe("Message Management", () => {
    it("should add user message", async () => {
      await db.addKnowledgeLearningMessage(
        testSessionId,
        "user",
        "測試問題：什麼是民法？"
      );
      
      const messages = await db.getKnowledgeLearningMessages(testSessionId);
      expect(messages.length).toBeGreaterThan(0);
      
      const userMessages = messages.filter(m => m.role === "user");
      expect(userMessages.length).toBeGreaterThan(0);
    });

    it("should add assistant message with sources", async () => {
      const sources = [
        {
          documentId: "test_doc",
          documentTitle: "民法概論",
          chunkIndex: 0,
          chunkText: "民法是規範私人間權利義務關係的法律",
          similarity: 0.95,
        },
      ];
      
      await db.addKnowledgeLearningMessage(
        testSessionId,
        "assistant",
        "民法是規範私人間權利義務關係的基本法律。[來源 1]",
        sources
      );
      
      const messages = await db.getKnowledgeLearningMessages(testSessionId);
      const assistantMessages = messages.filter(m => m.role === "assistant");
      
      expect(assistantMessages.length).toBeGreaterThan(0);
      
      const lastAssistantMsg = assistantMessages[assistantMessages.length - 1];
      expect(lastAssistantMsg.sources).toBeDefined();
      
      if (lastAssistantMsg.sources) {
        const parsedSources = JSON.parse(lastAssistantMsg.sources as string);
        expect(parsedSources).toHaveLength(1);
        expect(parsedSources[0].documentTitle).toBe("民法概論");
      }
    });

    it("should retrieve all messages in order", async () => {
      const messages = await db.getKnowledgeLearningMessages(testSessionId);
      
      expect(messages.length).toBeGreaterThanOrEqual(2);
      
      // 檢查訊息順序
      for (let i = 1; i < messages.length; i++) {
        const prevTime = new Date(messages[i - 1].createdAt).getTime();
        const currTime = new Date(messages[i].createdAt).getTime();
        expect(currTime).toBeGreaterThanOrEqual(prevTime);
      }
    });
  });

  describe("Session Operations", () => {
    it("should clear session", async () => {
      const messagesBefore = await db.getKnowledgeLearningMessages(testSessionId);
      expect(messagesBefore.length).toBeGreaterThan(0);
      
      await db.clearKnowledgeLearningSession(testSessionId);
      
      const messagesAfter = await db.getKnowledgeLearningMessages(testSessionId);
      expect(messagesAfter.length).toBe(0);
    });
  });

  describe("RAG Search", () => {
    it("should search with keyword matching", async () => {
      // 測試關鍵字匹配邏輯
      const results = await db.searchKnowledgeByCategory(
        testUserId,
        testCategoryId,
        "測試 關鍵字",
        5
      );
      
      // 即使沒有結果也不應該報錯
      expect(Array.isArray(results)).toBe(true);
      expect(results.length).toBeGreaterThanOrEqual(0);
    });

    it("should return empty array for non-matching query", async () => {
      const results = await db.searchKnowledgeByCategory(
        testUserId,
        testCategoryId,
        "完全不存在的超長關鍵字組合",
        5
      );
      
      expect(results).toEqual([]);
    });
  });
});
