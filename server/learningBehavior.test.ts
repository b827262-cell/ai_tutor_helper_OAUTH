import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import { getDb } from "./db";
import { qaCache, studentLearningSessionsTable, studentBehaviorAlertsTable } from "../drizzle/schema";
import { eq, and } from "drizzle-orm";

describe("Learning Behavior Analysis", () => {
  let testUserId: number;
  let testSessionId: string;
  let testCacheId: number;

  beforeAll(async () => {
    // 創建測試用戶（假設用戶ID為 1）
    testUserId = 1;
    testSessionId = `test-session-${Date.now()}`;

    // 創建測試快取記錄
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const [cache] = await db.insert(qaCache).values({
      question: "測試問題：什麼是資料庫正規化？",
      answer: "資料庫正規化是一種設計技術...",
      category: "general",
      userId: testUserId,
      sessionId: testSessionId,
      messageIndex: 1,
    }).returning();

    testCacheId = cache.id;
  });

  afterAll(async () => {
    // 清理測試數據
    const db = await getDb();
    if (!db) return;

    await db.delete(qaCache).where(eq(qaCache.id, testCacheId));
    await db.delete(studentLearningSessionsTable).where(eq(studentLearningSessionsTable.userId, testUserId));
    await db.delete(studentBehaviorAlertsTable).where(eq(studentBehaviorAlertsTable.userId, testUserId));
  });

  describe("Student Learning Records", () => {
    it("should get student records list", async () => {
      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getStudentRecords({
        page: 1,
        pageSize: 20,
      });

      expect(result).toBeDefined();
      expect(result.records).toBeInstanceOf(Array);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(20);
    });

    it("should get student detail", async () => {
      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getStudentDetail({
        userId: testUserId,
        page: 1,
        pageSize: 50,
      });

      expect(result).toBeDefined();
      expect(result.user).toBeDefined();
      expect(result.user.id).toBe(testUserId);
      expect(result.stats).toBeDefined();
      expect(result.questions).toBeInstanceOf(Array);
      expect(result.alerts).toBeInstanceOf(Array);
    });

    it("should get conversation by session ID", async () => {
      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getConversationBySessionId({
        sessionId: testSessionId,
      });

      expect(result).toBeDefined();
      expect(result.messages).toBeInstanceOf(Array);
      expect(result.messages.length).toBeGreaterThan(0);
      expect(result.messages[0].question).toContain("資料庫正規化");
    });
  });

  describe("Behavior Alerts", () => {
    it("should get behavior alerts list", async () => {
      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getBehaviorAlerts({
        page: 1,
        pageSize: 20,
      });

      expect(result).toBeDefined();
      expect(result.records).toBeInstanceOf(Array);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(20);
    });

    it("should get behavior stats", async () => {
      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getBehaviorStats();

      expect(result).toBeDefined();
      expect(result.alertStats).toBeInstanceOf(Array);
      expect(result.alertTypeStats).toBeInstanceOf(Array);
      expect(result.qualityStats).toBeDefined();
    });

    it("should resolve alert", async () => {
      // 先創建一個測試警告
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [alert] = await db.insert(studentBehaviorAlertsTable).values({
        userId: testUserId,
        alertType: "low_quality_questions",
        severity: "medium",
        description: "測試警告",
        sessionId: testSessionId,
      }).returning();

      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.resolveAlert({
        alertId: alert.id,
      });

      expect(result).toBeDefined();
      expect(result.success).toBe(true);

      // 驗證警告已被標記為已處理
      const [updatedAlert] = await db
        .select()
        .from(studentBehaviorAlertsTable)
        .where(eq(studentBehaviorAlertsTable.id, alert.id));

      expect(updatedAlert.isResolved).toBe(true);
      expect(updatedAlert.resolvedAt).toBeDefined();
    });
  });

  describe("QA Cache with Image and Conversation", () => {
    it("should save cache with image and conversation data", async () => {
      const testImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      const newSessionId = `test-session-with-image-${Date.now()}`;

      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const [cache] = await db.insert(qaCache).values({
        question: "測試問題（帶截圖）",
        answer: "測試答案",
        category: "general",
        userId: testUserId,
        sessionId: newSessionId,
        messageIndex: 1,
        image: testImage,
      }).returning();

      expect(cache).toBeDefined();
      expect(cache.image).toBe(testImage);
      expect(cache.sessionId).toBe(newSessionId);
      expect(cache.messageIndex).toBe(1);

      // 清理
      await db.delete(qaCache).where(eq(qaCache.id, cache.id));
    });

    it("should retrieve conversation with images", async () => {
      // 創建多個帶截圖的問答記錄
      const newSessionId = `test-conversation-${Date.now()}`;
      const testImage = "data:image/png;base64,test";

      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await db.insert(qaCache).values([
        {
          question: "問題1",
          answer: "答案1",
          category: "general",
          userId: testUserId,
          sessionId: newSessionId,
          messageIndex: 1,
          image: testImage,
        },
        {
          question: "問題2",
          answer: "答案2",
          category: "general",
          userId: testUserId,
          sessionId: newSessionId,
          messageIndex: 2,
          image: testImage,
        },
      ]);

      const caller = appRouter.createCaller({
        user: { id: testUserId, name: "Test User", role: "admin" },
      });

      const result = await caller.studentLearning.getConversationBySessionId({
        sessionId: newSessionId,
      });

      expect(result).toBeDefined();
      expect(result.messages).toBeInstanceOf(Array);
      expect(result.messages.length).toBe(2);
      expect(result.messages[0].image).toBe(testImage);
      expect(result.messages[0].messageIndex).toBe(1);
      expect(result.messages[1].messageIndex).toBe(2);

      // 清理
      await db.delete(qaCache).where(eq(qaCache.sessionId, newSessionId));
    });
  });
});
