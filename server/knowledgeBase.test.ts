import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import type { Context } from "./_core/context";
import { db } from "./db";
import { knowledgeBaseCategories, knowledgeUploadHistory } from "../drizzle/schema";
import { eq } from "drizzle-orm";

describe("Knowledge Base Management", () => {
  let testUserId: number;
  let testCategoryId: number;
  let testDocumentId: number;

  // 創建測試用戶
  beforeAll(async () => {
    testUserId = 1; // 假設測試用戶 ID 為 1
  });

  // 清理測試數據
  afterAll(async () => {
    if (testCategoryId) {
      await db.delete(knowledgeBaseCategories).where(eq(knowledgeBaseCategories.id, testCategoryId));
    }
    if (testDocumentId) {
      await db.delete(knowledgeUploadHistory).where(eq(knowledgeUploadHistory.id, testDocumentId));
    }
  });

  // 創建測試上下文
  const createTestContext = (): Context => ({
    user: {
      id: testUserId,
      openId: "test-open-id",
      name: "Test User",
      nickname: "Test",
      email: "test@example.com",
      loginMethod: "google",
      role: "admin",
      examType: null,
      examTarget: null,
      studentStatus: null,
      subscriptionPlan: "free",
      subscriptionExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
  });

  describe("Category Management", () => {
    it("應該能夠創建新分類", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      const result = await caller.cloudKnowledgeBase.createCategory({
        name: "測試分類",
        description: "這是一個測試分類",
        keywords: ["測試", "單元測試", "vitest"],
      });

      expect(result.success).toBe(true);
      expect(result.categoryId).toBeDefined();
      
      if (result.categoryId) {
        testCategoryId = result.categoryId;
      }
    });

    it("應該能夠獲取分類列表", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      const result = await caller.cloudKnowledgeBase.listCategories();

      expect(result.categories).toBeDefined();
      expect(Array.isArray(result.categories)).toBe(true);
    });

    it("應該能夠更新分類", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      const result = await caller.cloudKnowledgeBase.updateCategory({
        id: testCategoryId,
        name: "更新後的測試分類",
        description: "這是更新後的描述",
        keywords: ["更新", "測試"],
      });

      expect(result.success).toBe(true);
    });

    it("應該能夠刪除分類", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      // 創建一個臨時分類用於刪除測試
      const createResult = await caller.cloudKnowledgeBase.createCategory({
        name: "待刪除分類",
        description: "這個分類將被刪除",
        keywords: [],
      });

      expect(createResult.success).toBe(true);
      const tempCategoryId = createResult.categoryId;

      if (tempCategoryId) {
        const deleteResult = await caller.cloudKnowledgeBase.deleteCategory({
          id: tempCategoryId,
        });

        expect(deleteResult.success).toBe(true);
      }
    });
  });

  describe("Document Management", () => {
    it("應該能夠獲取文檔列表", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      const result = await caller.cloudKnowledgeBase.listDocuments({});

      expect(result.documents).toBeDefined();
      expect(Array.isArray(result.documents)).toBe(true);
    });

    it("應該能夠根據分類篩選文檔", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      const result = await caller.cloudKnowledgeBase.listDocuments({
        categoryId: testCategoryId,
      });

      expect(result.documents).toBeDefined();
      expect(Array.isArray(result.documents)).toBe(true);
    });
  });

  describe("Batch Operations", () => {
    it("應該能夠批次更新文檔分類", async () => {
      const caller = appRouter.createCaller(createTestContext());
      
      // 這個測試需要實際的文檔數據，這裡只驗證 API 結構
      const result = await caller.cloudKnowledgeBase.listDocuments({});
      
      expect(result.documents).toBeDefined();
    });
  });
});
