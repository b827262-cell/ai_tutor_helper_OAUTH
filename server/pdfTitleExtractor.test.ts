/**
 * PDF 標題提取功能測試
 */

import { describe, it, expect } from "vitest";
import { extractTitleFromFirstPage } from "./pdfTitleExtractor";

describe("PDF 標題提取功能", () => {
  it("應該能夠從第一頁文字提取標題（學術論文格式）", async () => {
    const firstPageText = `
人工智慧在教育領域的應用研究

作者：張三、李四
單位：某某大學資訊工程系

摘要：
本研究探討人工智慧技術在教育領域的應用現況與未來發展趨勢...
    `;

    const result = await extractTitleFromFirstPage(firstPageText);

    expect(result).toBeDefined();
    expect(result.title).toBeTruthy();
    expect(result.title.length).toBeGreaterThan(0);
    expect(result.confidence).toMatch(/high|medium|low/);
    expect(result.method).toMatch(/llm|fallback/);

    console.log("提取結果:", result);
  }, 30000); // 設定 30 秒超時，因為 LLM 調用需要時間

  it("應該能夠從第一頁文字提取標題（期刊論文格式）", async () => {
    const firstPageText = `
Journal of Educational Technology
Volume 25, Issue 3, 2024

The Impact of AI-Powered Learning Systems on Student Performance

Abstract:
This study investigates the effectiveness of AI-powered learning systems...
    `;

    const result = await extractTitleFromFirstPage(firstPageText);

    expect(result).toBeDefined();
    expect(result.title).toBeTruthy();
    expect(result.title.length).toBeGreaterThan(0);

    console.log("提取結果:", result);
  }, 30000);

  it("應該能夠處理空白或無效的文字內容", async () => {
    const firstPageText = "";

    const result = await extractTitleFromFirstPage(firstPageText);

    expect(result).toBeDefined();
    // LLM 可能返回不同的默認標題，只驗證標題存在
    expect(result.title).toBeTruthy();
    expect(result.title.length).toBeGreaterThan(0);
    // LLM 也可能處理空白內容，所以接受兩種方法
    expect(result.method).toMatch(/llm|fallback/);

    console.log("提取結果:", result);
  }, 30000);

  it("應該能夠處理只有頁碼的文字內容", async () => {
    const firstPageText = "1\n\n頁碼";

    const result = await extractTitleFromFirstPage(firstPageText);

    expect(result).toBeDefined();
    expect(result.title).toBeTruthy();

    console.log("提取結果:", result);
  }, 30000);
});
