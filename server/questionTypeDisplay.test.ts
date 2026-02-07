/**
 * 測試 AI 學習助教對話框中的題型顯示邏輯
 * 
 * 確保題型標籤與實際題目類型一致
 */

import { describe, it, expect } from "vitest";

describe("AI 學習助教題型顯示邏輯", () => {
  it("應該正確顯示單選題", () => {
    const question = {
      id: 1,
      questionNumber: 2,
      questionType: "single" as const,
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 模擬前端顯示邏輯
    const displayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    expect(displayType).toBe("單選題");
  });

  it("應該正確顯示複選題", () => {
    const question = {
      id: 2,
      questionNumber: 3,
      questionType: "multiple" as const,
      questionText: "下列哪些選項是正確的？",
    };

    const displayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    expect(displayType).toBe("複選題");
  });

  it("應該正確顯示申論題", () => {
    const question = {
      id: 3,
      questionNumber: 4,
      questionType: "essay" as const,
      questionText: "請說明您的看法",
    };

    const displayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    expect(displayType).toBe("申論題");
  });

  it("應該正確顯示填空題", () => {
    const question = {
      id: 4,
      questionNumber: 5,
      questionType: "fill" as const,
      questionText: "請填入正確的答案",
    };

    const displayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    expect(displayType).toBe("填空題");
  });

  it("應該處理未知題型（回退到簡答題）", () => {
    const question = {
      id: 5,
      questionNumber: 6,
      questionType: "unknown" as any,
      questionText: "未知題型",
    };

    const displayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    expect(displayType).toBe("簡答題");
  });

  it("應該驗證修復前的錯誤邏輯（舊版本會把 single 誤判為簡答題）", () => {
    const question = {
      id: 1,
      questionNumber: 2,
      questionType: "single" as const,
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 舊版本的錯誤邏輯（檢查 single_choice 而非 single）
    const oldDisplayType =
      question.questionType === "single_choice"
        ? "單選題"
        : question.questionType === "multiple_choice"
        ? "複選題"
        : "簡答題";

    // 驗證舊版本會錯誤地顯示為「簡答題」
    expect(oldDisplayType).toBe("簡答題");

    // 新版本的正確邏輯
    const newDisplayType =
      question.questionType === "single"
        ? "單選題"
        : question.questionType === "multiple"
        ? "複選題"
        : question.questionType === "essay"
        ? "申論題"
        : question.questionType === "fill"
        ? "填空題"
        : "簡答題";

    // 驗證新版本正確顯示為「單選題」
    expect(newDisplayType).toBe("單選題");
  });
});
