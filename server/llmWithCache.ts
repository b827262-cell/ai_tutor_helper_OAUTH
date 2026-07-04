/**
 * LLM 調用的快取包裝函數
 * 自動搜尋快取並保存新問答
 */

import { invokeLLM } from "./_core/llm-providers";
import { searchSimilarQuestion, saveToCache, updateTokensSaved } from "./qaCacheService";

interface InvokeLLMWithCacheOptions {
  messages: Array<{
    role: "system" | "user" | "assistant";
    content: string | Array<{ type: string; text?: string; image_url?: any }>;
  }>;
  response_format?: any;
  category?: "exam" | "knowledge" | "learning_material" | "chapter" | "general";
  contextType?: string;
  contextId?: string;
  userId?: number;
  enableCache?: boolean; // 是否啟用快取（預設為 true）
}

/**
 * 帶快取的 LLM 調用函數
 */
export async function invokeLLMWithCache(options: InvokeLLMWithCacheOptions) {
  const {
    messages,
    response_format,
    category = "general",
    contextType,
    contextId,
    userId,
    enableCache = true,
  } = options;

  // 如果禁用快取，直接調用 LLM
  if (!enableCache) {
    return await invokeLLM({ messages, response_format });
  }

  // 提取用戶的問題（最後一條 user 訊息）
  const lastUserMessage = messages
    .slice()
    .reverse()
    .find((m) => m.role === "user");

  if (!lastUserMessage) {
    // 沒有用戶訊息，直接調用 LLM
    return await invokeLLM({ messages, response_format });
  }

  // 提取問題文字
  let questionText = "";
  if (typeof lastUserMessage.content === "string") {
    questionText = lastUserMessage.content;
  } else if (Array.isArray(lastUserMessage.content)) {
    // 如果是 multimodal 格式，提取所有 text 部分
    questionText = lastUserMessage.content
      .filter((part: any) => part.type === "text")
      .map((part: any) => part.text)
      .join(" ");
  }

  // 如果問題太短（少於 5 個字），不使用快取
  if (questionText.length < 5) {
    return await invokeLLM({ messages, response_format });
  }

  // 1. 搜尋快取
  try {
    const cacheHit = await searchSimilarQuestion(
      questionText,
      category,
      contextType,
      contextId
    );

    if (cacheHit) {
      console.log(
        `[LLM Cache] 快取命中！相似度: ${cacheHit.similarity.toFixed(4)}, 快取 ID: ${cacheHit.cacheId}`
      );

      // 估算節省的 Token（假設平均問答消耗 500 tokens）
      const estimatedTokensSaved = 500;
      await updateTokensSaved(cacheHit.cacheId, estimatedTokensSaved);

      // 返回快取答案（模擬 LLM 回應格式）
      return {
        choices: [
          {
            message: {
              role: "assistant" as const,
              content: cacheHit.answer,
            },
            finish_reason: "stop",
            index: 0,
          },
        ],
        usage: {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
        },
        model: "cache",
        created: Date.now(),
        id: `cache-${cacheHit.cacheId}`,
        object: "chat.completion",
      };
    }

    console.log(`[LLM Cache] 未找到相似問題，將調用 LLM`);
  } catch (error) {
    console.error("[LLM Cache] 快取搜尋失敗:", error);
    // 快取失敗不影響正常流程，繼續調用 LLM
  }

  // 2. 調用 LLM
  const response = await invokeLLM({ messages, response_format });

  // 3. 保存到快取（異步，不阻塞回應）
  const answerContent = response.choices[0]?.message?.content;
  if (answerContent && typeof answerContent === "string") {
    saveToCache(
      questionText,
      answerContent,
      category,
      contextType,
      contextId,
      3, // qualityScore 預設為 3（中等品質）
      userId
    ).catch((error) => {
      console.error("[LLM Cache] 保存快取失敗:", error);
      // 保存失敗不影響回應
    });
  }

  return response;
}
