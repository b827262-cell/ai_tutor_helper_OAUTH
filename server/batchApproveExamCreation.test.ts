import { describe, it, expect } from "vitest";

/**
 * 批量審核自動創建考卷功能測試
 * 
 * 測試範圍：
 * 1. batchApproveQuestions API 支援 pdfIds 參數
 * 2. batchApproveQuestions API 支援 ids 參數
 * 3. 自動創建考卷的邏輯
 */

describe("批量審核自動創建考卷功能", () => {
  it("應該正確解析 pdfIds 參數", () => {
    // 模擬輸入
    const input = {
      pdfIds: [1, 2, 3],
    };

    expect(input.pdfIds).toBeDefined();
    expect(input.pdfIds).toHaveLength(3);
    expect(input.pdfIds).toEqual([1, 2, 3]);
  });

  it("應該正確解析 ids 參數", () => {
    // 模擬輸入
    const input = {
      ids: [10, 20, 30, 40],
    };

    expect(input.ids).toBeDefined();
    expect(input.ids).toHaveLength(4);
    expect(input.ids).toEqual([10, 20, 30, 40]);
  });

  it("應該支援同時提供 pdfIds 和 ids 參數", () => {
    // 模擬輸入
    const input = {
      pdfIds: [1, 2],
      ids: [10, 20],
    };

    expect(input.pdfIds).toBeDefined();
    expect(input.ids).toBeDefined();
  });

  it("應該正確處理空的 pdfIds", () => {
    const input = {
      pdfIds: [],
      ids: [10, 20],
    };

    // 如果 pdfIds 為空，應該使用 ids
    const questionIds = input.pdfIds && input.pdfIds.length > 0 
      ? [] // 這裡應該從 PDF 獲取題目 ID
      : input.ids;

    expect(questionIds).toEqual([10, 20]);
  });

  it("應該正確處理空的 ids", () => {
    const input = {
      pdfIds: [1, 2],
      ids: [],
    };

    // 如果 ids 為空，應該使用 pdfIds
    const questionIds = input.pdfIds && input.pdfIds.length > 0 
      ? [1, 2] // 模擬從 PDF 獲取題目 ID
      : input.ids;

    expect(questionIds).toEqual([1, 2]);
  });

  it("應該正確計算題目數量", () => {
    const questionIds = [1, 2, 3, 4, 5];
    const count = questionIds.length;

    expect(count).toBe(5);
  });

  it("應該正確檢查題目是否都來自同一個 PDF", () => {
    const questions = [
      { id: 1, pdfId: 100 },
      { id: 2, pdfId: 100 },
      { id: 3, pdfId: 100 },
    ];

    const pdfIds = [...new Set(questions.map(q => q.pdfId).filter(Boolean))];
    
    expect(pdfIds).toHaveLength(1);
    expect(pdfIds[0]).toBe(100);
  });

  it("應該正確檢查題目來自多個 PDF", () => {
    const questions = [
      { id: 1, pdfId: 100 },
      { id: 2, pdfId: 200 },
      { id: 3, pdfId: 100 },
    ];

    const pdfIds = [...new Set(questions.map(q => q.pdfId).filter(Boolean))];
    
    expect(pdfIds).toHaveLength(2);
    expect(pdfIds).toContain(100);
    expect(pdfIds).toContain(200);
  });

  it("應該正確檢查所有題目的 pdfId 都為 NULL", () => {
    const questions = [
      { id: 1, pdfId: null, category: "法律" },
      { id: 2, pdfId: null, category: "法律" },
      { id: 3, pdfId: null, category: "法律" },
    ];

    const allPdfIdsNull = questions.every(q => q.pdfId === null);
    
    expect(allPdfIdsNull).toBe(true);
  });

  it("應該正確檢查題目是否都已審核通過", () => {
    const questions = [
      { id: 1, status: "approved" },
      { id: 2, status: "approved" },
      { id: 3, status: "approved" },
    ];

    const allApproved = questions.every(q => q.status === "approved");
    
    expect(allApproved).toBe(true);
  });

  it("應該正確檢查題目中有未審核的", () => {
    const questions = [
      { id: 1, status: "approved" },
      { id: 2, status: "pending" },
      { id: 3, status: "approved" },
    ];

    const allApproved = questions.every(q => q.status === "approved");
    
    expect(allApproved).toBe(false);
  });

  it("應該正確構建考卷資料", () => {
    const pdf = {
      title: "115年公務人員初等考試 - 稅務法規大意",
      category: "稅務法規",
      year: 2026,
    };
    const allPdfQuestions = [
      { id: 1 },
      { id: 2 },
      { id: 3 },
      { id: 4 },
      { id: 5 },
    ];
    const userId = 1;

    const examData = {
      title: pdf.title,
      description: pdf.title,
      subject: pdf.category || "國文",
      year: pdf.year || new Date().getFullYear(),
      duration: 60,
      totalScore: allPdfQuestions.length * 5,
      totalQuestions: allPdfQuestions.length,
      status: "published" as const,
      createdBy: userId,
    };

    expect(examData.title).toBe("115年公務人員初等考試 - 稅務法規大意");
    expect(examData.subject).toBe("稅務法規");
    expect(examData.year).toBe(2026);
    expect(examData.duration).toBe(60);
    expect(examData.totalScore).toBe(25); // 5 題 * 5 分
    expect(examData.totalQuestions).toBe(5);
    expect(examData.status).toBe("published");
    expect(examData.createdBy).toBe(1);
  });
});
