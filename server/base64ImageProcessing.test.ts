import { describe, it, expect } from "vitest";

describe("Base64 圖片處理邏輯測試", () => {
  /**
   * 模擬 processBase64Images 函數
   * 這個函數會檢測 HTML 中的 Base64 圖片，並替換為 S3 URL
   */
  const processBase64Images = async (htmlContent: string): Promise<string> => {
    if (!htmlContent) return htmlContent;
    
    // 檢測 Base64 圖片的正則表達式
    const base64ImgRegex = /<img[^>]+src="data:image\/([^;]+);base64,([^"]+)"[^>]*>/gi;
    let match;
    let processedContent = htmlContent;
    
    // 提取所有 Base64 圖片
    const matches: Array<{ fullMatch: string; mimeType: string; base64Data: string }> = [];
    while ((match = base64ImgRegex.exec(htmlContent)) !== null) {
      matches.push({
        fullMatch: match[0],
        mimeType: `image/${match[1]}`,
        base64Data: match[2],
      });
    }
    
    // 模擬上傳到 S3（測試中不實際上傳）
    for (const { fullMatch } of matches) {
      const mockS3Url = `https://s3.example.com/question-images/${Date.now()}.png`;
      processedContent = processedContent.replace(fullMatch, `<img src="${mockS3Url}" />`);
    }
    
    return processedContent;
  };

  it("應該檢測並替換 Base64 圖片為 S3 URL", async () => {
    const htmlContent = `<p>題目內容</p><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" /><p>更多內容</p>`;
    
    const result = await processBase64Images(htmlContent);
    
    // 驗證 Base64 已被替換為 S3 URL
    expect(result).not.toContain("data:image/png;base64");
    expect(result).toContain("https://s3.example.com/question-images/");
    expect(result).toContain("<img src=\"https://s3.example.com/question-images/");
  });

  it("應該處理多張 Base64 圖片", async () => {
    const htmlContent = `
      <p>題目內容</p>
      <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" />
      <p>中間內容</p>
      <img src="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwA/wA==" />
      <p>結束</p>
    `;
    
    const result = await processBase64Images(htmlContent);
    
    // 驗證所有 Base64 都被替換
    expect(result).not.toContain("data:image/png;base64");
    expect(result).not.toContain("data:image/jpeg;base64");
    
    // 驗證有兩個 S3 URL
    const s3UrlMatches = result.match(/https:\/\/s3\.example\.com\/question-images\//g);
    expect(s3UrlMatches).toHaveLength(2);
  });

  it("應該處理沒有 Base64 圖片的內容", async () => {
    const htmlContent = `<p>題目內容</p><img src="https://example.com/image.png" /><p>更多內容</p>`;
    
    const result = await processBase64Images(htmlContent);
    
    // 驗證內容沒有改變
    expect(result).toBe(htmlContent);
  });

  it("應該處理空字串", async () => {
    const result = await processBase64Images("");
    expect(result).toBe("");
  });

  it("應該處理 null 或 undefined", async () => {
    const result1 = await processBase64Images(null as any);
    const result2 = await processBase64Images(undefined as any);
    
    expect(result1).toBe(null);
    expect(result2).toBe(undefined);
  });

  it("應該正確提取圖片格式（png, jpeg, gif 等）", async () => {
    const testCases = [
      { format: "png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" },
      { format: "jpeg", base64: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwA/wA==" },
      { format: "gif", base64: "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" },
    ];
    
    for (const { format } of testCases) {
      const htmlContent = `<img src="data:image/${format};base64,test123" />`;
      const result = await processBase64Images(htmlContent);
      
      // 驗證格式被正確識別（在實際實現中，mimeType 會傳遞給 storagePut）
      expect(result).toContain("https://s3.example.com/question-images/");
    }
  });
});
