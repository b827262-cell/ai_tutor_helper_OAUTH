import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  insertQuestionGroup,
  getQuestionGroupById,
  getQuestionsByGroupId,
  updateQuestionGroup,
  deleteQuestionGroup,
  insertQuestionImage,
  getImagesByGroupId,
  deleteQuestionImage,
} from "./db";
import { getDb } from "./db";
import { examQuestions, questionGroups, questionImages } from "../drizzle/schema";
import { eq } from "drizzle-orm";

describe("Question Groups Database Operations", () => {
  let testGroupId: number;
  let testQuestionId: number;
  let testImageId: number;

  beforeAll(async () => {
    // 確保資料庫連接可用
    const db = await getDb();
    if (!db) {
      throw new Error("Database not available for testing");
    }
  });

  afterAll(async () => {
    // 清理測試資料
    const db = await getDb();
    if (!db) return;

    try {
      if (testGroupId) {
        await deleteQuestionGroup(testGroupId);
      }
    } catch (error) {
      console.error("Failed to clean up test data:", error);
    }
  });

  it("should create a question group", async () => {
    const groupData = {
      categoryId: 1,
      subjectId: 1,
      year: 2024,
      stemContent: "<p>根據以下資料，回答問題 1-3：</p><p>某公司 2023 年營收為 1000 萬元。</p>",
      stemImages: ["https://example.com/chart.png"],
    };

    testGroupId = await insertQuestionGroup(groupData);
    expect(testGroupId).toBeGreaterThan(0);
  });

  it("should retrieve a question group by ID", async () => {
    const group = await getQuestionGroupById(testGroupId);
    expect(group).not.toBeNull();
    expect(group?.categoryId).toBe(1);
    expect(group?.subjectId).toBe(1);
    expect(group?.year).toBe(2024);
    expect(group?.stemContent).toContain("根據以下資料");
  });

  it("should update a question group", async () => {
    await updateQuestionGroup(testGroupId, {
      stemContent: "<p>更新後的題幹內容</p>",
    });

    const updatedGroup = await getQuestionGroupById(testGroupId);
    expect(updatedGroup?.stemContent).toBe("<p>更新後的題幹內容</p>");
  });

  it("should add a sub-question to the group", async () => {
    const db = await getDb();
    if (!db) throw new Error("Database not available");

    const result = await db.insert(examQuestions).values({
      subjectId: 1,
      year: 2024,
      questionType: "multiple_choice",
      difficulty: "medium",
      groupId: testGroupId,
      subQuestionNumber: 1,
      questionText: "該公司 2023 年營收為何？",
      optionA: "500 萬元",
      optionB: "1000 萬元",
      optionC: "1500 萬元",
      optionD: "2000 萬元",
      correctAnswer: "B",
      explanation: "根據題幹資料，2023 年營收為 1000 萬元。",
    });

    testQuestionId = result[0].insertId;
    expect(testQuestionId).toBeGreaterThan(0);
  });

  it("should retrieve sub-questions by group ID", async () => {
    const questions = await getQuestionsByGroupId(testGroupId);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions[0].groupId).toBe(testGroupId);
    expect(questions[0].subQuestionNumber).toBe(1);
  });

  it("should add an image to the group", async () => {
    testImageId = await insertQuestionImage({
      groupId: testGroupId,
      questionId: null,
      imageUrl: "https://example.com/test-image.png",
      imageKey: "test-images/test-image.png",
      displayOrder: 0,
    });

    expect(testImageId).toBeGreaterThan(0);
  });

  it("should retrieve images by group ID", async () => {
    const images = await getImagesByGroupId(testGroupId);
    expect(images.length).toBeGreaterThan(0);
    expect(images[0].groupId).toBe(testGroupId);
    expect(images[0].imageUrl).toBe("https://example.com/test-image.png");
  });

  it("should delete a question group and cascade delete related data", async () => {
    await deleteQuestionGroup(testGroupId);

    // 驗證題組已刪除
    const group = await getQuestionGroupById(testGroupId);
    expect(group).toBeNull();

    // 驗證相關的小題已刪除
    const questions = await getQuestionsByGroupId(testGroupId);
    expect(questions.length).toBe(0);

    // 驗證相關的圖片已刪除
    const images = await getImagesByGroupId(testGroupId);
    expect(images.length).toBe(0);

    // 清空 testGroupId 避免重複刪除
    testGroupId = 0;
  });
});
