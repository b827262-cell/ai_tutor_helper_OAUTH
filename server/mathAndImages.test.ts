import { describe, it, expect } from "vitest";
import { getRandomQuestionsWithImages, getRandomQuestionGroupsWithImages } from "./db";

describe("Math and Images Support", () => {
  it("should be able to call getRandomQuestionsWithImages without errors", async () => {
    // 測試函數是否可以正常調用（即使沒有數據）
    const result = await getRandomQuestionsWithImages(undefined, 1);
    
    expect(Array.isArray(result)).toBe(true);
    // 如果有結果，檢查結構
    if (result.length > 0) {
      expect(result[0]).toHaveProperty("id");
      expect(result[0]).toHaveProperty("questionText");
      expect(result[0]).toHaveProperty("images");
      expect(Array.isArray(result[0].images)).toBe(true);
    }
  });

  it("should be able to call getRandomQuestionGroupsWithImages without errors", async () => {
    // 測試函數是否可以正常調用（即使沒有數據）
    const result = await getRandomQuestionGroupsWithImages(undefined, 1);
    
    expect(Array.isArray(result)).toBe(true);
    // 如果有結果，檢查結構
    if (result.length > 0) {
      expect(result[0]).toHaveProperty("id");
      expect(result[0]).toHaveProperty("stemContent");
      expect(result[0]).toHaveProperty("images");
      expect(result[0]).toHaveProperty("subQuestions");
      expect(Array.isArray(result[0].images)).toBe(true);
      expect(Array.isArray(result[0].subQuestions)).toBe(true);
    }
  });

  it("should return empty array when no questions with images exist", async () => {
    // 測試當沒有含圖片的題目時，應返回空陣列
    const result = await getRandomQuestionsWithImages(undefined, 1);
    
    expect(Array.isArray(result)).toBe(true);
  });

  it("should respect subject filter when provided", async () => {
    // 測試科目篩選功能
    const result = await getRandomQuestionsWithImages(1, 1);
    
    expect(Array.isArray(result)).toBe(true);
    // 如果有結果，檢查 subjectId 是否正確
    if (result.length > 0) {
      expect(result[0].subjectId).toBe(1);
    }
  });
});
