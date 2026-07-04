/**
 * 批次審核功能測試
 */

import { describe, it, expect } from "vitest";
import { appRouter } from "./routers";
import * as db from "./db";

describe("批次審核功能測試", () => {
  // 創建測試用的 context（模擬 admin 用戶）
  const createTestContext = () => ({
    user: {
      id: 1,
      openId: "test-admin",
      name: "Test Admin",
      email: "admin@test.com",
      role: "admin" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });

  it("應該能夠批次審核通過 PDF 中的所有題目", async () => {
    const caller = appRouter.createCaller(createTestContext());

    // 創建測試 PDF
    const pdfResult = await db.createKnowledgeBasePdf({
      title: "測試考題 PDF",
      type: "exam",
      pdfType: "exam",
      source: "manual_upload_exam",
      category: "測試分類",
      fileName: "test.pdf",
      fileUrl: "https://example.com/test.pdf",
      fileKey: "test/test.pdf",
      fileSize: 1024,
      pageCount: 1,
      status: "completed",
      uploadedBy: 1,
    });
    const pdfId = pdfResult.insertId;

    // 創建測試題目（待審核狀態）
    const questionId1 = await db.saveQuestionToBank({
      pdfId,
      question: "測試題目 1",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "A",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    const questionId2 = await db.saveQuestionToBank({
      pdfId,
      question: "測試題目 2",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "B",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    // 執行批次審核通過
    const result = await caller.knowledgeBase.batchApproveQuestions({
      pdfIds: [pdfId],
    });

    // 驗證結果
    expect(result.success).toBe(true);
    expect(result.count).toBe(2);

    // 驗證題目狀態已更新
    const question1 = await db.getQuestionBankById(questionId1);
    const question2 = await db.getQuestionBankById(questionId2);

    expect(question1?.status).toBe("approved");
    expect(question2?.status).toBe("approved");

    // 清理測試數據
    await db.deleteQuestionBank(questionId1);
    await db.deleteQuestionBank(questionId2);
    await db.deleteKnowledgeBasePdf(pdfId);
  });

  it("應該能夠批次駁回 PDF 中的所有題目", async () => {
    const caller = appRouter.createCaller(createTestContext());

    // 創建測試 PDF
    const pdfResult = await db.createKnowledgeBasePdf({
      title: "測試考題 PDF 2",
      type: "exam",
      pdfType: "exam",
      source: "manual_upload_exam",
      category: "測試分類",
      fileName: "test2.pdf",
      fileUrl: "https://example.com/test2.pdf",
      fileKey: "test/test2.pdf",
      fileSize: 1024,
      pageCount: 1,
      status: "completed",
      uploadedBy: 1,
    });
    const pdfId = pdfResult.insertId;

    // 創建測試題目（待審核狀態）
    const questionId1 = await db.saveQuestionToBank({
      pdfId,
      question: "測試題目 3",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "A",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    const questionId2 = await db.saveQuestionToBank({
      pdfId,
      question: "測試題目 4",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "B",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    // 執行批次駁回
    const result = await caller.knowledgeBase.batchRejectQuestions({
      pdfIds: [pdfId],
    });

    // 驗證結果
    expect(result.success).toBe(true);
    expect(result.count).toBe(2);

    // 驗證題目狀態已更新
    const question1 = await db.getQuestionBankById(questionId1);
    const question2 = await db.getQuestionBankById(questionId2);

    expect(question1?.status).toBe("rejected");
    expect(question2?.status).toBe("rejected");
    expect(question1?.reviewNote).toBe("批次駁回");
    expect(question2?.reviewNote).toBe("批次駁回");

    // 清理測試數據
    await db.deleteQuestionBank(questionId1);
    await db.deleteQuestionBank(questionId2);
    await db.deleteKnowledgeBasePdf(pdfId);
  });

  it("應該能夠批次審核多個 PDF", async () => {
    const caller = appRouter.createCaller(createTestContext());

    // 創建測試 PDF 1
    const pdfResult1 = await db.createKnowledgeBasePdf({
      title: "測試考題 PDF 3",
      type: "exam",
      pdfType: "exam",
      source: "manual_upload_exam",
      category: "測試分類",
      fileName: "test3.pdf",
      fileUrl: "https://example.com/test3.pdf",
      fileKey: "test/test3.pdf",
      fileSize: 1024,
      pageCount: 1,
      status: "completed",
      uploadedBy: 1,
    });
    const pdfId1 = pdfResult1.insertId;

    // 創建測試 PDF 2
    const pdfResult2 = await db.createKnowledgeBasePdf({
      title: "測試考題 PDF 4",
      type: "exam",
      pdfType: "exam",
      source: "manual_upload_exam",
      category: "測試分類",
      fileName: "test4.pdf",
      fileUrl: "https://example.com/test4.pdf",
      fileKey: "test/test4.pdf",
      fileSize: 1024,
      pageCount: 1,
      status: "completed",
      uploadedBy: 1,
    });
    const pdfId2 = pdfResult2.insertId;

    // 創建測試題目
    const questionId1 = await db.saveQuestionToBank({
      pdfId: pdfId1,
      question: "測試題目 5",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "A",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    const questionId2 = await db.saveQuestionToBank({
      pdfId: pdfId2,
      question: "測試題目 6",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "B",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    // 執行批次審核通過（多個 PDF）
    const result = await caller.knowledgeBase.batchApproveQuestions({
      pdfIds: [pdfId1, pdfId2],
    });

    // 驗證結果
    expect(result.success).toBe(true);
    expect(result.count).toBe(2);

    // 驗證題目狀態已更新
    const question1 = await db.getQuestionBankById(questionId1);
    const question2 = await db.getQuestionBankById(questionId2);

    expect(question1?.status).toBe("approved");
    expect(question2?.status).toBe("approved");

    // 清理測試數據
    await db.deleteQuestionBank(questionId1);
    await db.deleteQuestionBank(questionId2);
    await db.deleteKnowledgeBasePdf(pdfId1);
    await db.deleteKnowledgeBasePdf(pdfId2);
  });

  it("應該正確返回審核狀態統計", async () => {
    const caller = appRouter.createCaller(createTestContext());

    // 創建測試 PDF
    const pdfResult = await db.createKnowledgeBasePdf({
      title: "測試考題 PDF 5",
      type: "exam",
      pdfType: "exam",
      source: "manual_upload_exam",
      category: "測試分類",
      fileName: "test5.pdf",
      fileUrl: "https://example.com/test5.pdf",
      fileKey: "test/test5.pdf",
      fileSize: 1024,
      pageCount: 1,
      status: "completed",
      uploadedBy: 1,
    });
    const pdfId = pdfResult.insertId;

    // 創建不同狀態的測試題目
    const questionId1 = await db.saveQuestionToBank({
      pdfId,
      question: "待審核題目",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "A",
      category: "測試",
      difficulty: "medium",
      status: "pending",
      createdBy: 1,
    });

    const questionId2 = await db.saveQuestionToBank({
      pdfId,
      question: "已通過題目",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "B",
      category: "測試",
      difficulty: "medium",
      status: "approved",
      createdBy: 1,
    });

    const questionId3 = await db.saveQuestionToBank({
      pdfId,
      question: "已駁回題目",
      type: "multiple_choice",
      options: ["選項 A", "選項 B", "選項 C", "選項 D"],
      correctAnswer: "C",
      category: "測試",
      difficulty: "medium",
      status: "rejected",
      createdBy: 1,
    });

    // 獲取 PDF 列表（包含審核狀態統計）
    const pdfs = await caller.knowledgeBase.list({ type: "exam" });

    // 找到測試 PDF
    const testPdf = pdfs.find((pdf: any) => pdf.id === pdfId);

    // 驗證審核狀態統計
    expect(testPdf).toBeDefined();
    expect(testPdf.reviewStats).toBeDefined();
    expect(testPdf.reviewStats.pending).toBe(1);
    expect(testPdf.reviewStats.approved).toBe(1);
    expect(testPdf.reviewStats.rejected).toBe(1);

    // 清理測試數據
    await db.deleteQuestionBank(questionId1);
    await db.deleteQuestionBank(questionId2);
    await db.deleteQuestionBank(questionId3);
    await db.deleteKnowledgeBasePdf(pdfId);
  });
});
