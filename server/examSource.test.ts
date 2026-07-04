import { describe, it, expect } from "vitest";

// 測試 Fisher-Yates shuffle 邏輯（與 examSourceRouter 中的邏輯相同）
function shuffleOptions(options: string[], correctIndex: number): { options: string[]; correctIndex: number } {
  if (!Array.isArray(options) || options.length === 0) return { options, correctIndex };
  const correctAnswer = options[correctIndex];
  const arr = [...options];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const newCorrectIndex = arr.indexOf(correctAnswer);
  return { options: arr, correctIndex: newCorrectIndex };
}

describe("examSource - 活題練習選項打亂邏輯", () => {
  it("打亂後正確答案文字不變", () => {
    const options = ["融資租賃出租的影印機", "投資性不動產", "牧場所飼養生產牛奶的乳牛", "果園中的葡萄樹"];
    const correctIndex = 3; // 果園中的葡萄樹
    const correctAnswer = options[correctIndex];

    const result = shuffleOptions(options, correctIndex);

    // 正確答案文字不變
    expect(result.options[result.correctIndex]).toBe(correctAnswer);
    // 選項數量不變
    expect(result.options.length).toBe(options.length);
    // 所有選項都還在
    expect(result.options.sort()).toEqual(options.sort());
  });

  it("打亂後 correctIndex 指向正確答案", () => {
    const options = ["A選項", "B選項", "C選項", "D選項"];
    for (let i = 0; i < options.length; i++) {
      const result = shuffleOptions(options, i);
      expect(result.options[result.correctIndex]).toBe(options[i]);
    }
  });

  it("空選項不崩潰", () => {
    const result = shuffleOptions([], 0);
    expect(result.options).toEqual([]);
  });

  it("單一選項不崩潰", () => {
    const result = shuffleOptions(["只有一個"], 0);
    expect(result.options[result.correctIndex]).toBe("只有一個");
  });

  it("多次打亂後正確答案始終正確", () => {
    const options = ["A", "B", "C", "D"];
    for (let trial = 0; trial < 20; trial++) {
      const correctIndex = Math.floor(Math.random() * options.length);
      const result = shuffleOptions(options, correctIndex);
      expect(result.options[result.correctIndex]).toBe(options[correctIndex]);
    }
  });
});

describe("examSource - 解析考古題格式", () => {
  it("選項一字不漏保留原文", () => {
    const originalOptions = [
      "融資租賃出租的影印機",
      "投資性不動產",
      "牧場所飼養生產牛奶的乳牛",
      "果園中的葡萄樹",
    ];
    const correctIndex = 3;

    const result = shuffleOptions(originalOptions, correctIndex);

    // 每個原始選項都應出現在結果中（一字不漏）
    for (const opt of originalOptions) {
      expect(result.options).toContain(opt);
    }
  });
});
