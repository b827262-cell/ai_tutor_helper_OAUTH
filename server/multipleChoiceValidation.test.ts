import { describe, it, expect } from "vitest";

describe("選擇題驗證邏輯測試", () => {
  it("應該正確識別選擇題（有 2 個以上選項）", () => {
    const options = {
      A: "選項 A",
      B: "選項 B",
      C: "選項 C",
      D: "選項 D",
    };
    
    const optionCount = Object.keys(options).length;
    expect(optionCount).toBeGreaterThanOrEqual(2);
  });

  it("應該正確識別非選擇題（只有 1 個選項）", () => {
    const options = {
      A: "選項 A",
    };
    
    const optionCount = Object.keys(options).length;
    expect(optionCount).toBeLessThan(2);
  });

  it("應該正確識別非選擇題（沒有選項）", () => {
    const options = {};
    
    const optionCount = Object.keys(options).length;
    expect(optionCount).toBeLessThan(2);
  });

  it("應該正確過濾掉非選擇題", () => {
    const questions = [
      {
        question: "選擇題 1",
        optionA: "A",
        optionB: "B",
        optionC: "C",
        optionD: "D",
      },
      {
        question: "申論題（沒有選項）",
        optionA: null,
        optionB: null,
        optionC: null,
        optionD: null,
      },
      {
        question: "選擇題 2",
        optionA: "A",
        optionB: "B",
      },
    ];
    
    let filteredCount = 0;
    const validQuestions = questions.filter((q) => {
      const options: Record<string, string> = {};
      if (q.optionA) options.A = q.optionA;
      if (q.optionB) options.B = q.optionB;
      if (q.optionC) options.C = q.optionC;
      if (q.optionD) options.D = q.optionD;
      
      const optionCount = Object.keys(options).length;
      if (optionCount < 2) {
        filteredCount++;
        return false;
      }
      return true;
    });
    
    expect(validQuestions.length).toBe(2);
    expect(filteredCount).toBe(1);
  });

  it("應該正確統計過濾掉的題目數量", () => {
    const questions = [
      { question: "選擇題 1", optionA: "A", optionB: "B" },
      { question: "申論題 1", optionA: null, optionB: null },
      { question: "選擇題 2", optionA: "A", optionB: "B" },
      { question: "申論題 2", optionA: null, optionB: null },
      { question: "選擇題 3", optionA: "A", optionB: "B" },
    ];
    
    let filteredCount = 0;
    questions.forEach((q) => {
      const options: Record<string, string> = {};
      if (q.optionA) options.A = q.optionA;
      if (q.optionB) options.B = q.optionB;
      
      const optionCount = Object.keys(options).length;
      if (optionCount < 2) {
        filteredCount++;
      }
    });
    
    expect(filteredCount).toBe(2);
  });
});
