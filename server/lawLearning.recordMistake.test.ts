import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import { getDb } from "./db";
import { lawQuizMistakes } from "../drizzle/schema";
import { eq } from "drizzle-orm";

describe("Law Learning - Record Mistake", () => {
  const testUserId = 999999; // 使用一個測試用的用戶ID
  const testLawName = "刑法";
  const testQuestion = "測試題目：刑法第幾條規定了故意犯罪？";
  
  // 清理測試數據
  afterAll(async () => {
    const database = await getDb();
    if (!database) {
      throw new Error("Database not available");
    }
    await database
      .delete(lawQuizMistakes)
      .where(eq(lawQuizMistakes.userId, testUserId));
  });

  it("should record a mistake successfully", async () => {
    const caller = appRouter.createCaller({
      user: {
        id: testUserId,
        openId: "test-open-id",
        name: "Test User",
        email: "test@example.com",
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    const result = await caller.lawLearning.recordMistake({
      lawName: testLawName,
      difficulty: "basic",
      question: testQuestion,
      options: ["A. 第1條", "B. 第2條", "C. 第3條", "D. 第4條"],
      correctAnswer: "A",
      userAnswer: "B",
      explanation: "正確答案是A",
    });

    expect(result.success).toBe(true);
    expect(result.message).toBe("已記錄到錯題本");

    // 驗證資料庫中確實有記錄
    const database = await getDb();
    if (!database) {
      throw new Error("Database not available");
    }
    const mistakes = await database
      .select()
      .from(lawQuizMistakes)
      .where(eq(lawQuizMistakes.userId, testUserId));

    expect(mistakes.length).toBeGreaterThan(0);
    expect(mistakes[0].lawName).toBe(testLawName);
    expect(mistakes[0].question).toBe(testQuestion);
    expect(mistakes[0].correctAnswer).toBe("A");
    expect(mistakes[0].userAnswer).toBe("B");
    expect(mistakes[0].difficulty).toBe("basic");
  });

  it("should update mistake count when recording the same mistake again", async () => {
    const caller = appRouter.createCaller({
      user: {
        id: testUserId,
        openId: "test-open-id",
        name: "Test User",
        email: "test@example.com",
        role: "user",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });

    // 第一次記錄
    await caller.lawLearning.recordMistake({
      lawName: testLawName,
      difficulty: "basic",
      question: testQuestion,
      options: ["A. 第1條", "B. 第2條", "C. 第3條", "D. 第4條"],
      correctAnswer: "A",
      userAnswer: "B",
      explanation: "正確答案是A",
    });

    // 第二次記錄同一個錯題
    const result = await caller.lawLearning.recordMistake({
      lawName: testLawName,
      difficulty: "basic",
      question: testQuestion,
      options: ["A. 第1條", "B. 第2條", "C. 第3條", "D. 第4條"],
      correctAnswer: "A",
      userAnswer: "C", // 不同的錯誤答案
      explanation: "正確答案是A",
    });

    expect(result.success).toBe(true);
    expect(result.message).toBe("已更新錯題記錄");

    // 驗證錯誤次數增加了
    const database = await getDb();
    if (!database) {
      throw new Error("Database not available");
    }
    const mistakes = await database
      .select()
      .from(lawQuizMistakes)
      .where(eq(lawQuizMistakes.userId, testUserId));

    expect(mistakes.length).toBe(1); // 應該只有一條記錄
    expect(mistakes[0].mistakeCount).toBe(2); // 錯誤次數應該是2
    expect(mistakes[0].userAnswer).toBe("C"); // 最新的錯誤答案
  });
});
