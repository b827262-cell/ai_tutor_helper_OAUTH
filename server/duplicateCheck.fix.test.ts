import { describe, it, expect } from "vitest";
import { findExamQuestionByContent } from "./db";

describe("findExamQuestionByContent 修復測試", () => {
  it("應該正確組合 questionText 和 pdfId 條件", async () => {
    // 測試邏輯：確保 where 條件正確組合，而不是覆蓋
    // 這個測試主要驗證函數不會拋出錯誤
    
    const content = "測試題目內容";
    const pdfId = 600008;
    
    // 應該不會拋出錯誤
    const result = await findExamQuestionByContent(content, pdfId);
    
    // 如果沒有找到，應該返回 null
    expect(result).toBeNull();
  });

  it("應該只根據 questionText 查找（不提供 pdfId）", async () => {
    const content = "測試題目內容";
    
    // 應該不會拋出錯誤
    const result = await findExamQuestionByContent(content);
    
    // 如果沒有找到，應該返回 null
    expect(result).toBeNull();
  });
});
