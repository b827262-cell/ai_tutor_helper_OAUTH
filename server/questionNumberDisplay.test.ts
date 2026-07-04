/**
 * 測試 AI 學習助教對話框中的題號顯示邏輯
 * 
 * 確保優先顯示原始題號（questionNumberInPdf），而非練習編號（questionNumber）
 */

import { describe, it, expect } from "vitest";

describe("AI 學習助教題號顯示邏輯", () => {
  it("應該優先顯示原始題號（questionNumberInPdf）", () => {
    const question = {
      id: 1,
      questionNumber: 2, // 練習編號
      questionNumberInPdf: "5", // 原始題號
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;

    expect(displayNumber).toBe("5");
  });

  it("當沒有原始題號時，應該顯示練習編號", () => {
    const question = {
      id: 1,
      questionNumber: 2, // 練習編號
      questionNumberInPdf: null, // 沒有原始題號
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;

    expect(displayNumber).toBe(2);
  });

  it("當原始題號與練習編號不同時，應該顯示兩者", () => {
    const question = {
      id: 1,
      questionNumber: 2, // 練習編號
      questionNumberInPdf: "5", // 原始題號
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;
    const showPracticeNumber =
      question.questionNumberInPdf &&
      question.questionNumberInPdf !== question.questionNumber.toString();

    expect(displayNumber).toBe("5");
    expect(showPracticeNumber).toBe(true);
  });

  it("當原始題號與練習編號相同時，只顯示一個", () => {
    const question = {
      id: 1,
      questionNumber: 5, // 練習編號
      questionNumberInPdf: "5", // 原始題號（相同）
      questionText: "臺北市市民中抽樣 300位調查其對臺北市的施政滿意度",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;
    const showPracticeNumber =
      question.questionNumberInPdf &&
      question.questionNumberInPdf !== question.questionNumber.toString();

    expect(displayNumber).toBe("5");
    expect(showPracticeNumber).toBe(false);
  });

  it("應該處理題組題號（例如：2-1, 2-2）", () => {
    const question = {
      id: 1,
      questionNumber: 3, // 練習編號
      questionNumberInPdf: "2-1", // 原始題號（題組）
      questionText: "題組第一小題",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;

    expect(displayNumber).toBe("2-1");
  });

  it("應該處理字母題號（例如：A, B, C）", () => {
    const question = {
      id: 1,
      questionNumber: 1, // 練習編號
      questionNumberInPdf: "A", // 原始題號（字母）
      questionText: "選項 A 題目",
    };

    // 模擬前端顯示邏輯
    const displayNumber = question.questionNumberInPdf || question.questionNumber;

    expect(displayNumber).toBe("A");
  });
});
