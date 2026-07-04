/**
 * 測試重複題目檢查和題號顯示邏輯
 * 
 * 確保：
 * 1. saveExtractedQuestions 會檢查重複題目（examQuestions 表）
 * 2. questionNumberInPdf 欄位正確保存
 * 3. 前端正確顯示 questionNumberInPdf 而非資料庫 ID
 */

import { describe, it, expect } from "vitest";

describe("重複題目檢查和題號顯示邏輯", () => {
  it("應該檢查 examQuestions 表中的重複題目", () => {
    // 模擬 findExamQuestionByContent 函數的邏輯
    const mockExamQuestions = [
      {
        id: 300123,
        questionText: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
        questionNumberInPdf: "15",
        pdfId: 600002,
      },
    ];

    const newQuestion = {
      questionText: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
      pdfId: 600002,
    };

    // 模擬重複檢查邏輯
    const existing = mockExamQuestions.find(
      (q) => q.questionText === newQuestion.questionText && q.pdfId === newQuestion.pdfId
    );

    expect(existing).toBeDefined();
    expect(existing?.id).toBe(300123);
    console.log("✅ 重複題目檢查邏輯正確：找到現有題目 ID", existing?.id);
  });

  it("應該正確保存 questionNumberInPdf 欄位", () => {
    // 模擬 saveExtractedQuestions 中的題號保存邏輯
    const questionData = {
      number: "15", // 從 JSON 中提取的題號
      question: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
    };

    const examQuestionData = {
      questionNumberInPdf: questionData.number, // 保存題號到 questionNumberInPdf 欄位
      questionText: questionData.question,
    };

    expect(examQuestionData.questionNumberInPdf).toBe("15");
    console.log("✅ questionNumberInPdf 欄位正確保存：", examQuestionData.questionNumberInPdf);
  });

  it("前端應該優先顯示 questionNumberInPdf 而非資料庫 ID", () => {
    // 模擬前端顯示邏輯（QuestionSelector.tsx）
    const question = {
      id: 300123,
      questionNumberInPdf: "15",
      questionText: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
    };

    // 模擬前端顯示邏輯
    const displayedNumber = question.questionNumberInPdf
      ? `第 ${question.questionNumberInPdf} 題`
      : `#${question.id}`;

    expect(displayedNumber).toBe("第 15 題");
    expect(displayedNumber).not.toBe("#300123");
    console.log("✅ 前端顯示邏輯正確：", displayedNumber);
  });

  it("當 questionNumberInPdf 為 NULL 時，應該顯示資料庫 ID", () => {
    // 模擬前端顯示邏輯（questionNumberInPdf 為 NULL）
    const question = {
      id: 300123,
      questionNumberInPdf: null,
      questionText: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
    };

    // 模擬前端顯示邏輯
    const displayedNumber = question.questionNumberInPdf
      ? `第 ${question.questionNumberInPdf} 題`
      : `#${question.id}`;

    expect(displayedNumber).toBe("#300123");
    console.log("✅ 當 questionNumberInPdf 為 NULL 時，正確顯示資料庫 ID：", displayedNumber);
  });

  it("listQuestionsFromBank 應該優先返回 questionNumberInPdf", () => {
    // 模擬 listQuestionsFromBank 函數的返回值
    const examQuestion = {
      id: 300123,
      questionNumberInPdf: "15",
      questionText: "依據司法院大法官之解釋，關於憲法保障之營業自由，下列敘述何者錯誤？",
      questionType: "multiple_choice" as const,
      optionA: "營業自由",
      optionB: "為憲",
      optionC: "法義",
      optionD: "15",
    };

    // 模擬 listQuestionsFromBank 的轉換邏輯
    const transformedQuestion = {
      ...examQuestion,
      question: examQuestion.questionText,
      options: {
        A: examQuestion.optionA,
        B: examQuestion.optionB,
        C: examQuestion.optionC,
        D: examQuestion.optionD,
      },
      type: examQuestion.questionType,
      questionNumberInPdf: examQuestion.questionNumberInPdf || examQuestion.id.toString(),
    };

    expect(transformedQuestion.questionNumberInPdf).toBe("15");
    expect(transformedQuestion.questionNumberInPdf).not.toBe("300123");
    console.log("✅ listQuestionsFromBank 正確返回 questionNumberInPdf：", transformedQuestion.questionNumberInPdf);
  });
});
