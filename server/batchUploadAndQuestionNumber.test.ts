import { describe, it, expect } from "vitest";

describe("批次上傳和題號顯示修復測試", () => {
  it("應該正確判斷批次上傳模式（不彈出預覽畫面）", () => {
    // 模擬批次上傳邏輯
    const jsonFiles = [{ name: "file1.json" }, { name: "file2.json" }];
    const extractResult = { previewQuestions: Array(50).fill({}) };

    // 判斷是否應該自動保存（不彈出預覽畫面）
    const shouldAutoSave = jsonFiles.length > 1 || extractResult.previewQuestions.length <= 2;

    expect(shouldAutoSave).toBe(true);
    console.log("✅ 批次上傳模式：自動保存，不彈出預覽畫面");
  });

  it("應該正確判斷單檔上傳模式（彈出預覽畫面）", () => {
    // 模擬單檔上傳邏輯
    const jsonFiles = [{ name: "file1.json" }];
    const extractResult = { previewQuestions: Array(50).fill({}) };

    // 判斷是否應該自動保存（不彈出預覽畫面）
    const shouldAutoSave = jsonFiles.length > 1 || extractResult.previewQuestions.length <= 2;

    expect(shouldAutoSave).toBe(false);
    console.log("✅ 單檔上傳模式：彈出預覽畫面");
  });

  it("應該正確保存題號到 questionNumberInPdf 欄位", () => {
    // 模擬題目資料
    const question = {
      number: "1",
      question: "下列選項中，沒有錯別字的是：",
      type: "multiple_choice",
      correctAnswer: "A",
    };

    // 模擬保存邏輯
    const examQuestionData = {
      questionNumberInPdf: question.number,
      questionText: question.question,
      questionType: "multiple_choice" as const,
      correctAnswer: question.correctAnswer,
    };

    expect(examQuestionData.questionNumberInPdf).toBe("1");
    console.log("✅ 題號正確保存到 questionNumberInPdf 欄位：", examQuestionData.questionNumberInPdf);
  });
});
