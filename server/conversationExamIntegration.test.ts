import { describe, it, expect } from "vitest";
import * as db from "./db";

describe("保存對話紀錄 = 收藏考卷功能測試", () => {
  it("應該正確導出 getDiscussedExams 函數", () => {
    expect(db.getDiscussedExams).toBeDefined();
    expect(typeof db.getDiscussedExams).toBe("function");
  });

  it("應該正確導出 getExamConversations 函數", () => {
    expect(db.getExamConversations).toBeDefined();
    expect(typeof db.getExamConversations).toBe("function");
  });

  it("getDiscussedExams 應該接受 userId 參數", async () => {
    // 測試函數簽名
    const result = await db.getDiscussedExams(999999);
    expect(Array.isArray(result)).toBe(true);
  });

  it("getExamConversations 應該接受 userId 和 examId 參數", async () => {
    // 測試函數簽名
    const result = await db.getExamConversations(999999, 999999);
    expect(Array.isArray(result)).toBe(true);
  });

  it("getDiscussedExams 應該返回正確的數據結構", async () => {
    const result = await db.getDiscussedExams(999999);
    
    // 即使沒有數據，也應該返回空陣列
    expect(Array.isArray(result)).toBe(true);
    
    // 如果有數據，檢查數據結構
    if (result.length > 0) {
      const exam = result[0];
      expect(exam).toHaveProperty("examId");
      expect(exam).toHaveProperty("examTitle");
      expect(exam).toHaveProperty("examSubject");
      expect(exam).toHaveProperty("questionCount");
      expect(exam).toHaveProperty("lastDiscussedAt");
    }
  });

  it("getExamConversations 應該返回正確的數據結構", async () => {
    const result = await db.getExamConversations(999999, 999999);
    
    // 即使沒有數據，也應該返回空陣列
    expect(Array.isArray(result)).toBe(true);
    
    // 如果有數據，檢查數據結構
    if (result.length > 0) {
      const conv = result[0];
      expect(conv).toHaveProperty("id");
      expect(conv).toHaveProperty("questionId");
      expect(conv).toHaveProperty("questionText");
      expect(conv).toHaveProperty("questionNumber");
      expect(conv).toHaveProperty("messageCount");
      expect(conv).toHaveProperty("lastMessageTime");
    }
  });
});
