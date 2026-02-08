import { ENV } from "./_core/env";

/**
 * 生成文字的 embedding 向量
 * 使用 Manus 內建 Forge API
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = ENV.forgeApiKey;
  if (!apiKey) {
    throw new Error("BUILT_IN_FORGE_API_KEY not configured");
  }

  const apiUrl = ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
    ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/embeddings`
    : "https://forge.manus.im/v1/embeddings";

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "text-embedding-3-small",
      input: text,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Manus Forge API error: ${error}`);
  }

  const data = await response.json();
  return data.data[0].embedding;
}
