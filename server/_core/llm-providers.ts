/**
 * LLM Providers - 統一的 LLM 抽象層
 * 支援在 Manus API、Google Gemini、本地 Ollama 之間切換
 */

import { ENV } from "./env";
import type { InvokeParams, InvokeResult, Message, MessageContent } from "./llm";
import { invokeLLM as invokeManusLLM, invokeLLMStream as invokeManusLLMStream } from "./llm";

// LLM Provider 類型
export type LLMProvider = "manus" | "gemini" | "ollama" | "hybrid";

// 從環境變數獲取當前 provider
function getCurrentProvider(): LLMProvider {
  const provider = process.env.LLM_PROVIDER?.toLowerCase();
  if (provider === "gemini" || provider === "ollama" || provider === "hybrid") {
    return provider;
  }
  return "manus"; // 預設使用 Manus API
}

// ============================================================================
// Google Gemini Provider
// ============================================================================

async function invokeGemini(params: InvokeParams): Promise<InvokeResult> {
  const apiKey = process.env.GOOGLE_AI_API_KEY;
  if (!apiKey) {
    throw new Error("GOOGLE_AI_API_KEY is not configured");
  }

  // 動態導入 Google AI SDK
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(apiKey);
  
  // 使用 Gemini 2.5 Flash（最新免費版）
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

  // 轉換訊息格式
  const contents = convertMessagesToGeminiFormat(params.messages);
  
  try {
    const result = await model.generateContent(contents);
    const response = result.response;
    const text = response.text();

    // 轉換為統一的 InvokeResult 格式
    return {
      id: `gemini-${Date.now()}`,
      created: Math.floor(Date.now() / 1000),
      model: "gemini-2.0-flash-exp",
      choices: [{
        index: 0,
        message: {
          role: "assistant",
          content: text,
        },
        finish_reason: "stop",
      }],
      usage: {
        prompt_tokens: 0, // Gemini API 不提供詳細 token 統計
        completion_tokens: 0,
        total_tokens: 0,
      },
    };
  } catch (error: any) {
    throw new Error(`Gemini API error: ${error.message}`);
  }
}

async function* invokeGeminiStream(params: InvokeParams): AsyncGenerator<string, void, unknown> {
  const apiKey = process.env.GOOGLE_AI_API_KEY;
  if (!apiKey) {
    throw new Error("GOOGLE_AI_API_KEY is not configured");
  }

  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash-exp" });

  const contents = convertMessagesToGeminiFormat(params.messages);
  
  try {
    const result = await model.generateContentStream(contents);
    
    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) {
        yield text;
      }
    }
  } catch (error: any) {
    throw new Error(`Gemini stream error: ${error.message}`);
  }
}

// 轉換訊息格式為 Gemini 格式
function convertMessagesToGeminiFormat(messages: Message[]): any {
  const contents: any[] = [];
  
  for (const msg of messages) {
    if (msg.role === "system") {
      // Gemini 沒有 system role，轉換為 user message
      contents.push({
        role: "user",
        parts: [{ text: `[System]: ${extractText(msg.content)}` }],
      });
    } else if (msg.role === "user" || msg.role === "assistant") {
      const content = Array.isArray(msg.content) ? msg.content : [msg.content];
      const geminiParts: any[] = [];
      
      for (const part of content) {
        if (typeof part === "string") {
          geminiParts.push({ text: part });
        } else if (part.type === "text") {
          geminiParts.push({ text: part.text });
        } else if (part.type === "image_url") {
          // 處理圖片（base64 或 URL）
          const imageUrl = part.image_url.url;
          if (imageUrl.startsWith("data:")) {
            // Base64 圖片
            const base64Data = imageUrl.split(",")[1];
            const mimeType = imageUrl.match(/data:([^;]+);/)?.[1] || "image/jpeg";
            geminiParts.push({
              inlineData: {
                mimeType,
                data: base64Data,
              },
            });
          } else {
            // URL 圖片（Gemini 不支援，需要先下載）
            geminiParts.push({ text: `[Image: ${imageUrl}]` });
          }
        }
      }
      
      contents.push({
        role: msg.role === "user" ? "user" : "model",
        parts: geminiParts,
      });
    }
  }
  
  // Gemini API 期望的格式是 { contents: [...] }
  return { contents };
}

// ============================================================================
// Ollama Provider
// ============================================================================

async function invokeOllama(params: InvokeParams & { ollamaBaseUrl?: string; ollamaModel?: string }): Promise<InvokeResult> {
  const baseUrl = params.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  const model = params.ollamaModel || process.env.OLLAMA_MODEL || "llama3.2-vision";

  // 轉換訊息格式
  const messages = convertMessagesToOllamaFormat(params.messages);
  
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama API error: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    
    // 轉換為統一的 InvokeResult 格式
    return {
      id: `ollama-${Date.now()}`,
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{
        index: 0,
        message: {
          role: "assistant",
          content: data.message.content,
        },
        finish_reason: "stop",
      }],
      usage: {
        prompt_tokens: data.prompt_eval_count || 0,
        completion_tokens: data.eval_count || 0,
        total_tokens: (data.prompt_eval_count || 0) + (data.eval_count || 0),
      },
    };
  } catch (error: any) {
    throw new Error(`Ollama error: ${error.message}`);
  }
}

async function* invokeOllamaStream(params: InvokeParams & { ollamaBaseUrl?: string; ollamaModel?: string }): AsyncGenerator<string, void, unknown> {
  const baseUrl = params.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  const model = params.ollamaModel || process.env.OLLAMA_MODEL || "llama3.2-vision";

  const messages = convertMessagesToOllamaFormat(params.messages);
  
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Ollama stream error: ${response.status} ${errorText}`);
    }

    if (!response.body) {
      throw new Error("Response body is null");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const text = decoder.decode(value);
        const lines = text.split("\n").filter(line => line.trim());
        
        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.message?.content) {
              yield data.message.content;
            }
          } catch (e) {
            // Skip invalid JSON
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  } catch (error: any) {
    throw new Error(`Ollama stream error: ${error.message}`);
  }
}

// 轉換訊息格式為 Ollama 格式
function convertMessagesToOllamaFormat(messages: Message[]): any[] {
  return messages.map(msg => {
    const content = extractText(msg.content);
    const images = extractImages(msg.content);
    
    return {
      role: msg.role === "assistant" ? "assistant" : "user",
      content,
      ...(images.length > 0 && { images }),
    };
  });
}

// ============================================================================
// 混合模式（智能路由）
// ============================================================================

/**
 * 分析問題複雜度
 * - simple: 簡單問答，使用 Ollama（免費）
 * - medium: 中等複雜度，使用 Gemini（便宜）
 * - complex: 高複雜度，使用 Manus API（效能保證）
 */
function analyzeComplexity(messages: Message[]): "simple" | "medium" | "complex" {
  const lastMessage = messages[messages.length - 1];
  if (!lastMessage) return "simple";
  
  const text = extractText(lastMessage.content);
  const hasImages = extractImages(lastMessage.content).length > 0;
  
  // 有圖片 = 中等複雜度
  if (hasImages) return "medium";
  
  // 文字長度判斷
  if (text.length < 50) return "simple";
  if (text.length < 200) return "medium";
  
  // 包含數學、程式碼等關鍵字 = 高複雜度
  const complexKeywords = ["證明", "推導", "計算", "程式", "code", "proof", "derive"];
  if (complexKeywords.some(kw => text.includes(kw))) {
    return "complex";
  }
  
  return "medium";
}

async function invokeHybrid(params: InvokeParams): Promise<InvokeResult> {
  const complexity = analyzeComplexity(params.messages);
  
  console.log(`[Hybrid Mode] Complexity: ${complexity}`);
  
  // 根據複雜度選擇 API
  if (complexity === "simple" && process.env.OLLAMA_BASE_URL) {
    try {
      return await invokeOllama(params);
    } catch (error) {
      console.warn("[Hybrid Mode] Ollama failed, fallback to Gemini");
    }
  }
  
  if (complexity === "medium" && process.env.GOOGLE_AI_API_KEY) {
    try {
      return await invokeGemini(params);
    } catch (error) {
      console.warn("[Hybrid Mode] Gemini failed, fallback to Manus");
    }
  }
  
  // 預設或 fallback 使用 Manus API
  return await invokeManusLLM(params);
}

async function* invokeHybridStream(params: InvokeParams): AsyncGenerator<string, void, unknown> {
  const complexity = analyzeComplexity(params.messages);
  
  console.log(`[Hybrid Mode Stream] Complexity: ${complexity}`);
  
  if (complexity === "simple" && process.env.OLLAMA_BASE_URL) {
    try {
      yield* invokeOllamaStream(params);
      return;
    } catch (error) {
      console.warn("[Hybrid Mode] Ollama stream failed, fallback to Gemini");
    }
  }
  
  if (complexity === "medium" && process.env.GOOGLE_AI_API_KEY) {
    try {
      yield* invokeGeminiStream(params);
      return;
    } catch (error) {
      console.warn("[Hybrid Mode] Gemini stream failed, fallback to Manus");
    }
  }
  
  yield* invokeManusLLMStream(params);
}

// ============================================================================
// 統一介面
// ============================================================================

/**
 * 統一的 LLM 調用介面
 * 根據環境變數 LLM_PROVIDER 自動選擇 API
 */
export async function invokeLLM(params: InvokeParams & { ollamaBaseUrl?: string; ollamaModel?: string; forceOllama?: boolean; forceManus?: boolean }): Promise<InvokeResult> {
  // IP 區域路由：若指定了 ollamaBaseUrl 或 forceOllama，強制使用該 Ollama 端點
  if (params.forceOllama || params.ollamaBaseUrl) {
    console.log(`[LLM Provider] IP routing → Ollama: ${params.ollamaBaseUrl || 'default'}`);
    return await invokeOllama(params);
  }
  // forceManus：強制使用 Manus AI（雲端）
  if (params.forceManus) {
    console.log(`[LLM Provider] Forced Manus AI`);
    return await invokeManusLLM(params);
  }
  const provider = getCurrentProvider();
  
  console.log(`[LLM Provider] Using: ${provider}`);

  // 自動重試機制（最多 3 次，指數退避）
  const maxRetries = 3;
  let lastError: Error | unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      switch (provider) {
        case "gemini":
          return await invokeGemini(params);
        case "ollama":
          return await invokeOllama(params);
        case "hybrid":
          return await invokeHybrid(params);
        case "manus":
        default:
          return await invokeManusLLM(params);
      }
    } catch (error: any) {
      lastError = error;
      const isRetryable = error?.message?.includes('500') || error?.message?.includes('502') || error?.message?.includes('503') || error?.message?.includes('upstream') || error?.message?.includes('timeout');
      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }
      const delay = attempt * 2000; // 2s, 4s
      console.warn(`[LLM Provider] Attempt ${attempt} failed (${error?.message}), retrying in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

/**
 * 統一的 LLM 流式調用介面
 */
export async function* invokeLLMStream(params: InvokeParams & { ollamaBaseUrl?: string; ollamaModel?: string; forceOllama?: boolean; forceManus?: boolean }): AsyncGenerator<string, void, unknown> {
  // IP 區域路由：若指定了 ollamaBaseUrl 或 forceOllama，強制使用該 Ollama 端點
  if (params.forceOllama || params.ollamaBaseUrl) {
    console.log(`[LLM Provider Stream] IP routing → Ollama: ${params.ollamaBaseUrl || 'default'}`);
    yield* invokeOllamaStream(params);
    return;
  }
  // forceManus：強制使用 Manus AI（雲端）
  if (params.forceManus) {
    console.log(`[LLM Provider Stream] Forced Manus AI`);
    yield* invokeManusLLMStream(params);
    return;
  }
  const provider = getCurrentProvider();
  
  console.log(`[LLM Provider Stream] Using: ${provider}`);
  
  switch (provider) {
    case "gemini":
      yield* invokeGeminiStream(params);
      break;
    case "ollama":
      yield* invokeOllamaStream(params);
      break;
    case "hybrid":
      yield* invokeHybridStream(params);
      break;
    case "manus":
    default:
      yield* invokeManusLLMStream(params);
      break;
  }
}

// ============================================================================
// 輔助函數
// ============================================================================

function extractText(content: MessageContent | MessageContent[]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) {
    if (content.type === "text") return content.text;
    return "";
  }
  
  return content
    .filter(part => typeof part === "string" || part.type === "text")
    .map(part => typeof part === "string" ? part : part.text)
    .join(" ");
}

function extractImages(content: MessageContent | MessageContent[]): string[] {
  if (!Array.isArray(content)) return [];
  
  return content
    .filter(part => typeof part !== "string" && part.type === "image_url")
    .map(part => {
      if (part.type === "image_url") {
        const url = part.image_url.url;
        // 如果是 base64，提取 data
        if (url.startsWith("data:")) {
          return url.split(",")[1];
        }
        return url;
      }
      return "";
    })
    .filter(Boolean);
}
