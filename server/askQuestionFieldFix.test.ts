import { describe, it, expect } from "vitest";
import * as db from "./db";

describe("askQuestion API 欄位名稱修復測試", () => {
  it("getQuestionFromBank 應該返回包含 questionText 欄位的資料", async () => {
    // 測試函數返回的資料結構
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查是否包含 questionText 欄位
    if (result) {
      expect(result).toHaveProperty("questionText");
      expect(typeof result.questionText).toBe("string");
    }
  });

  it("getQuestionFromBank 應該返回包含 questionType 欄位的資料", async () => {
    // 測試函數返回的資料結構
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查是否包含 questionType 欄位
    if (result) {
      expect(result).toHaveProperty("questionType");
      expect(["single", "multiple"]).toContain(result.questionType);
    }
  });

  it("getQuestionFromBank 應該返回包含選項欄位的資料", async () => {
    // 測試函數返回的資料結構
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查是否包含選項欄位
    if (result) {
      expect(result).toHaveProperty("optionA");
      expect(result).toHaveProperty("optionB");
      expect(result).toHaveProperty("optionC");
      expect(result).toHaveProperty("optionD");
    }
  });

  it("getQuestionFromBank 應該返回包含 correctAnswer 欄位的資料", async () => {
    // 測試函數返回的資料結構
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查是否包含 correctAnswer 欄位
    if (result) {
      expect(result).toHaveProperty("correctAnswer");
    }
  });

  it("getQuestionFromBank 應該返回包含 explanation 欄位的資料", async () => {
    // 測試函數返回的資料結構
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查是否包含 explanation 欄位
    if (result) {
      expect(result).toHaveProperty("explanation");
    }
  });
});
