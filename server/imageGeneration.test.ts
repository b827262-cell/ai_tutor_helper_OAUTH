import { describe, it, expect } from "vitest";

describe("Image Generation Feature", () => {
  it("should detect GENERATE_IMAGE pattern", () => {
    const aiResponse = "這是一個例子 (GENERATE_IMAGE: 一個顯示二次函數的座標圖) 繼續說明";
    const pattern = /\(GENERATE_IMAGE:\s*([^)]+)\)/g;
    const matches = [...aiResponse.matchAll(pattern)];
    
    expect(matches.length).toBe(1);
    expect(matches[0][1].trim()).toBe("一個顯示二次函數的座標圖");
  });

  it("should detect multiple GENERATE_IMAGE patterns", () => {
    const aiResponse = "第一個圖 (GENERATE_IMAGE: 圖1) 和第二個圖 (GENERATE_IMAGE: 圖2)";
    const pattern = /\(GENERATE_IMAGE:\s*([^)]+)\)/g;
    const matches = [...aiResponse.matchAll(pattern)];
    
    expect(matches.length).toBe(2);
    expect(matches[0][1].trim()).toBe("圖1");
    expect(matches[1][1].trim()).toBe("圖2");
  });

  it("should replace GENERATE_IMAGE with markdown image syntax", () => {
    let aiResponse = "這是一個例子 (GENERATE_IMAGE: 測試圖片) 繼續說明";
    const placeholder = "(GENERATE_IMAGE: 測試圖片)";
    const imageUrl = "https://example.com/image.png";
    
    aiResponse = aiResponse.replace(placeholder, `![Generated Image](${imageUrl})`);
    
    expect(aiResponse).toBe("這是一個例子 ![Generated Image](https://example.com/image.png) 繼續說明");
  });

  it("should handle image generation failure gracefully", () => {
    let aiResponse = "這是一個例子 (GENERATE_IMAGE: 測試圖片) 繼續說明";
    const placeholder = "(GENERATE_IMAGE: 測試圖片)";
    const imageUrl = "";
    
    if (imageUrl) {
      aiResponse = aiResponse.replace(placeholder, `![Generated Image](${imageUrl})`);
    } else {
      aiResponse = aiResponse.replace(placeholder, "[圖片生成失敗]");
    }
    
    expect(aiResponse).toBe("這是一個例子 [圖片生成失敗] 繼續說明");
  });
});
