/**
 * 測試 HTML 清理和圖片提取功能
 */

import { describe, it, expect } from "vitest";

// 模擬前端的 cleanHtmlAndExtractImages 函數
const cleanHtmlAndExtractImages = (html: string): { text: string; images: string[] } => {
  if (!html) return { text: '', images: [] };
  
  // 提取圖片 URL
  const images: string[] = [];
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = imgRegex.exec(html)) !== null) {
    images.push(match[1]);
  }
  
  // 移除所有 HTML 標籤
  const text = html
    .replace(/<[^>]+>/g, '') // 移除所有 HTML 標籤
    .replace(/&nbsp;/g, ' ') // 替換非斷空格
    .replace(/&lt;/g, '<') // 解碼 HTML 實體
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .trim();
  
  return { text, images };
};

describe("HTML 清理和圖片提取功能", () => {
  it("應該能夠清理簡單的 HTML 標籤", () => {
    const html = "<p>這是一個測試題目</p>";
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("這是一個測試題目");
    expect(result.images).toHaveLength(0);
  });

  it("應該能夠清理多個 HTML 標籤", () => {
    const html = "<p>這是一個<strong>測試</strong>題目</p>";
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("這是一個測試題目");
    expect(result.images).toHaveLength(0);
  });

  it("應該能夠提取圖片 URL", () => {
    const html = '<p>題目文字</p><img src="https://example.com/image.png" alt="圖片">';
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("題目文字");
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toBe("https://example.com/image.png");
  });

  it("應該能夠提取多個圖片 URL", () => {
    const html = '<img src="https://example.com/image1.png"><p>題目文字</p><img src="https://example.com/image2.png">';
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("題目文字");
    expect(result.images).toHaveLength(2);
    expect(result.images[0]).toBe("https://example.com/image1.png");
    expect(result.images[1]).toBe("https://example.com/image2.png");
  });

  it("應該能夠解碼 HTML 實體", () => {
    const html = "<p>A&nbsp;&lt;&nbsp;B&nbsp;&amp;&nbsp;C&nbsp;&gt;&nbsp;D</p>";
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("A < B & C > D");
    expect(result.images).toHaveLength(0);
  });

  it("應該能夠處理空字串", () => {
    const html = "";
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("");
    expect(result.images).toHaveLength(0);
  });

  it("應該能夠處理只包含圖片的 HTML", () => {
    const html = '<img src="https://example.com/image.png">';
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toBe("");
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toBe("https://example.com/image.png");
  });

  it("應該能夠處理複雜的題目格式（包含文字、圖片、選項）", () => {
    const html = `
      <p>下列何者正確？</p>
      <img src="https://example.com/question.png">
      <p>(A) 選項 A</p>
      <p>(B) 選項 B</p>
    `;
    const result = cleanHtmlAndExtractImages(html);
    
    expect(result.text).toContain("下列何者正確？");
    expect(result.text).toContain("(A) 選項 A");
    expect(result.text).toContain("(B) 選項 B");
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toBe("https://example.com/question.png");
  });
});
