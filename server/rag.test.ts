import { describe, it, expect, beforeAll } from "vitest";
import * as db from "./db";

describe("RAG 功能測試", () => {
  let testPdfId: number;

  beforeAll(async () => {
    // 獲取第一個 PDF 用於測試
    const pdfs = await db.getKnowledgeBasePdfs({});
    if (pdfs.length === 0) {
      throw new Error("資料庫中沒有 PDF，請先上傳 PDF");
    }
    testPdfId = pdfs[0].id;
    console.log(`使用 PDF ID ${testPdfId} 進行測試: ${pdfs[0].title}`);
  });

  it("應該能夠獲取 PDF 列表", async () => {
    const pdfs = await db.getKnowledgeBasePdfs({});
    expect(pdfs).toBeDefined();
    expect(pdfs.length).toBeGreaterThan(0);
  });

  it("應該能夠獲取 PDF 詳情", async () => {
    const pdf = await db.getKnowledgeBasePdfById(testPdfId);
    expect(pdf).toBeDefined();
    expect(pdf?.id).toBe(testPdfId);
    expect(pdf?.title).toBeDefined();
  });

  it("應該能夠創建分頁記錄", async () => {
    // 先刪除舊的分頁記錄（如果有）
    await db.deleteKnowledgeBasePagesByPdfId(testPdfId);

    // 創建測試分頁
    const pageId = await db.createKnowledgeBasePage({
      pdfId: testPdfId,
      pageNumber: 1,
      pageContent: "這是第一頁的測試內容，包含計算機概論的相關知識點。",
      characterCount: 25,
    });

    expect(pageId).toBeDefined();
    expect(pageId).toBeGreaterThan(0);
  });

  it("應該能夠獲取 PDF 的所有分頁", async () => {
    const pages = await db.getKnowledgeBasePagesByPdfId(testPdfId);
    expect(pages).toBeDefined();
    expect(pages.length).toBeGreaterThan(0);
  });

  it("應該能夠搜索分頁內容", async () => {
    // 搜索「計算機」關鍵字
    const results = await db.searchKnowledgeBasePages("計算機", 5);
    expect(results).toBeDefined();
    expect(Array.isArray(results)).toBe(true);
    
    if (results.length > 0) {
      const firstResult = results[0];
      expect(firstResult.pdfId).toBeDefined();
      expect(firstResult.pageNumber).toBeDefined();
      expect(firstResult.pdfTitle).toBeDefined();
      expect(firstResult.pdfCategory).toBeDefined();
      expect(firstResult.snippet).toBeDefined();
      
      console.log(`找到 ${results.length} 個匹配的分頁`);
      console.log(`第一個結果: ${firstResult.pdfTitle} 第 ${firstResult.pageNumber} 頁`);
      console.log(`摘錄: ${firstResult.snippet}`);
    }
  });

  it("應該能夠獲取特定頁", async () => {
    const page = await db.getKnowledgeBasePage(testPdfId, 1);
    expect(page).toBeDefined();
    expect(page?.pageNumber).toBe(1);
  });
});
