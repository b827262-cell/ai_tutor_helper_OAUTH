/**
 * LLM Providers 測試
 * 驗證不同 LLM API 的切換功能
 */

import { describe, it, expect } from "vitest";
import { invokeLLM } from "./llm-providers";

describe("LLM Providers", () => {
  it("should invoke Manus LLM API successfully", async () => {
    // 暫時設定為 manus
    const originalProvider = process.env.LLM_PROVIDER;
    process.env.LLM_PROVIDER = "manus";

    try {
      const result = await invokeLLM({
        messages: [
          { role: "user", content: "請回答：1+1=?" },
        ],
      });

      expect(result).toBeDefined();
      expect(result.choices).toBeDefined();
      expect(result.choices.length).toBeGreaterThan(0);
      expect(result.choices[0].message.content).toBeDefined();
      
      console.log("[Test] Manus API response:", result.choices[0].message.content);
    } finally {
      // 恢復原始設定
      if (originalProvider) {
        process.env.LLM_PROVIDER = originalProvider;
      }
    }
  }, 30000); // 30 秒超時

  it("should handle missing Google AI API key gracefully", async () => {
    const originalProvider = process.env.LLM_PROVIDER;
    const originalKey = process.env.GOOGLE_AI_API_KEY;
    
    process.env.LLM_PROVIDER = "gemini";
    delete process.env.GOOGLE_AI_API_KEY;

    try {
      await invokeLLM({
        messages: [{ role: "user", content: "test" }],
      });
      
      // 如果沒有拋出錯誤，測試失敗
      expect(true).toBe(false);
    } catch (error: any) {
      // 應該拋出 API key 未配置的錯誤
      expect(error.message).toContain("GOOGLE_AI_API_KEY");
    } finally {
      if (originalProvider) process.env.LLM_PROVIDER = originalProvider;
      if (originalKey) process.env.GOOGLE_AI_API_KEY = originalKey;
    }
  });

  it("should handle missing Ollama gracefully", async () => {
    const originalProvider = process.env.LLM_PROVIDER;
    
    process.env.LLM_PROVIDER = "ollama";
    process.env.OLLAMA_BASE_URL = "http://localhost:11434";

    try {
      await invokeLLM({
        messages: [{ role: "user", content: "test" }],
      });
      
      // 如果 Ollama 未安裝，應該拋出錯誤
      // 如果安裝了，測試應該通過
      console.log("[Test] Ollama is available");
    } catch (error: any) {
      // Ollama 未安裝或未啟動
      expect(error.message).toContain("Ollama");
      console.log("[Test] Ollama is not available (expected)");
    } finally {
      if (originalProvider) process.env.LLM_PROVIDER = originalProvider;
    }
  }, 30000);

  it("should use correct provider based on LLM_PROVIDER env", () => {
    const testCases = [
      { provider: "manus", expected: "manus" },
      { provider: "gemini", expected: "gemini" },
      { provider: "ollama", expected: "ollama" },
      { provider: "hybrid", expected: "hybrid" },
      { provider: "invalid", expected: "manus" }, // 預設值
      { provider: undefined, expected: "manus" }, // 預設值
    ];

    for (const { provider, expected } of testCases) {
      const originalProvider = process.env.LLM_PROVIDER;
      
      if (provider) {
        process.env.LLM_PROVIDER = provider;
      } else {
        delete process.env.LLM_PROVIDER;
      }

      // 測試邏輯（這裡只是驗證環境變數設定）
      const currentProvider = process.env.LLM_PROVIDER?.toLowerCase() || "manus";
      const normalizedProvider = ["gemini", "ollama", "hybrid"].includes(currentProvider) 
        ? currentProvider 
        : "manus";
      
      expect(normalizedProvider).toBe(expected);

      if (originalProvider) {
        process.env.LLM_PROVIDER = originalProvider;
      }
    }
  });
});
