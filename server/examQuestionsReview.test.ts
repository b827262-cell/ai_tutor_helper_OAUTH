import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import * as db from "./db";

describe("JSON 匯入題目審核功能測試", () => {
  let testPdfId: number;
  let testQuestionIds: number[] = [];

  // 模擬 admin 用戶
  const mockAdminUser = {
    id: 999999,
    openId: "mock-admin",
    name: "Mock Admin",
    email: "mock-admin@example.com",
    role: "admin" as const,
    createdAt: new Date(),
  };

  beforeAll(async () => {
    // 創建測試 PDF（exam 分類）
    const pdfResult = await db.createKnowledgeBasePdf({
      title: "測試 JSON 導入考題",
      category: "exam",
      fileName: "test.json",
      fileUrl: "https://example.com/test.json",
      fileKey: "test/test.json",
      uploadedBy: mockAdminUser.id,
    });
    testPdfId = pdfResult.insertId;

    // 創建測試題目（使用 examQuestions 表）
    const question1 = await db.createExamQuestion({
      pdfId: testPdfId,
      questionText: "測試題目 1",
      optionA: "選項 A",
      optionB: "選項 B",
      optionC: "選項 C",
      optionD: "選項 D",
      correctAnswer: "A",
      explanation: "測試解析",
      year: 115,
      subjectId: 1,
      status: "pending",
    });
    testQuestionIds.push(question1.insertId);

    const question2 = await db.createExamQuestion({
      pdfId: testPdfId,
      questionText: "測試題目 2",
      optionA: "選項 A",
      optionB: "選項 B",
      optionC: "選項 C",
      optionD: "選項 D",
      correctAnswer: "B",
      explanation: "測試解析",
      year: 115,
      subjectId: 1,
      status: "pending",
    });
    testQuestionIds.push(question2.insertId);
  });

  afterAll(async () => {
    // 清理測試數據
    for (const questionId of testQuestionIds) {
      await db.deleteExamQuestion(questionId);
    }
    if (testPdfId) {
      await db.deleteKnowledgeBasePdf(testPdfId);
    }
  });

  it("應該能夠顯示 JSON 匯入題目的審核狀態統計", async () => {
    const caller = appRouter.createCaller({
      user: mockAdminUser,
    });

    // 獲取 PDF 列表
    const pdfs = await caller.knowledgeBase.list({});

    // 找到測試 PDF
    const testPdf = pdfs.find((pdf: any) => pdf.id === testPdfId);

    expect(testPdf).toBeDefined();
    expect(testPdf.reviewStats).toBeDefined();
    expect(testPdf.reviewStats.pending).toBe(2);
    expect(testPdf.reviewStats.approved).toBe(0);
    expect(testPdf.reviewStats.rejected).toBe(0);
  });

  it("應該能夠查看 JSON 匯入題目的詳細內容", async () => {
    // 獲取 PDF 中的所有題目
    const questions = await db.getQuestionsByPdfId(testPdfId);

    expect(questions).toBeDefined();
    expect(questions.length).toBe(2);
    expect(questions[0].questionText).toBe("測試題目 1");
    expect(questions[1].questionText).toBe("測試題目 2");
  });

  it("應該能夠批次審核通過 JSON 匯入的題目", async () => {
    const caller = appRouter.createCaller({
      user: mockAdminUser,
    });

    // 批次審核通過
    const result = await caller.knowledgeBase.batchApproveQuestions({
      pdfIds: [testPdfId],
    });

    expect(result.success).toBe(true);
    expect(result.count).toBe(2);

    // 驗證題目狀態已更新
    const questions = await db.getQuestionsByPdfId(testPdfId);
    expect(questions[0].status).toBe("approved");
    expect(questions[1].status).toBe("approved");
  });

  it("應該能夠批次駁回 JSON 匯入的題目", async () => {
    const caller = appRouter.createCaller({
      user: mockAdminUser,
    });

    // 批次駁回
    const result = await caller.knowledgeBase.batchRejectQuestions({
      pdfIds: [testPdfId],
    });

    expect(result.success).toBe(true);
    expect(result.count).toBe(2);

    // 驗證題目狀態已更新
    const questions = await db.getQuestionsByPdfId(testPdfId);
    expect(questions[0].status).toBe("rejected");
    expect(questions[1].status).toBe("rejected");
  });
});
