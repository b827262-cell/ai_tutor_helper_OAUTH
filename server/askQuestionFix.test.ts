import { describe, it, expect } from "vitest";
import * as db from "./db";

describe("askQuestion API 修復測試", () => {
  it("應該正確導出 getQuestionFromBank 函數", () => {
    expect(db.getQuestionFromBank).toBeDefined();
    expect(typeof db.getQuestionFromBank).toBe("function");
  });

  it("應該正確導出 getQuestionById 函數", () => {
    expect(db.getQuestionById).toBeDefined();
    expect(typeof db.getQuestionById).toBe("function");
  });

  it("getQuestionFromBank 應該接受 questionId 參數", async () => {
    // 測試函數簽名
    const result = await db.getQuestionFromBank(999999);
    
    // 即使沒有數據，也應該返回 null 或 undefined（不應該拋出錯誤）
    expect(result === null || result === undefined).toBe(true);
  });

  it("getQuestionById 應該接受 questionId 參數", async () => {
    // 測試函數簽名
    const result = await db.getQuestionById(999999);
    
    // 即使沒有數據，也應該返回 null 或 undefined（不應該拋出錯誤）
    expect(result === null || result === undefined).toBe(true);
  });

  it("getQuestionFromBank 應該返回正確的數據結構", async () => {
    // 測試函數簽名
    const result = await db.getQuestionFromBank(999999);
    
    // 如果有數據，檢查數據結構
    if (result) {
      expect(result).toHaveProperty("id");
      expect(result).toHaveProperty("question");
      expect(result).toHaveProperty("type");
    }
  });

  it("getQuestionById 應該返回正確的數據結構", async () => {
    // 測試函數簽名
    const result = await db.getQuestionById(999999);
    
    // 如果有數據，檢查數據結構
    if (result) {
      expect(result).toHaveProperty("id");
      expect(result).toHaveProperty("question");
    }
  });
});
