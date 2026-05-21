/**
 * Embedding helper - 使用 OpenAI text-embedding-3-small 產生文字向量
 * 用於語意相似度搜尋（章節、知識點等）
 */

import { ENV } from "./env";

const EMBEDDING_MODEL = "text-embedding-3-small";
const EMBEDDING_DIM = 1536;

/**
 * 產生單一文字的 embedding 向量
 */
export async function createEmbedding(text: string): Promise<number[]> {
  const apiKey = ENV.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY not set");

  // 截斷過長文字（最多 8000 字元）
  const truncated = text.slice(0, 8000);

  const resp = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: truncated,
      encoding_format: "float",
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Embedding API error: ${resp.status} ${err}`);
  }

  const data = await resp.json() as { data: Array<{ embedding: number[] }> };
  return data.data[0].embedding;
}

/**
 * 批次產生多個文字的 embedding 向量（最多 100 個）
 */
export async function createEmbeddings(texts: string[]): Promise<number[][]> {
  const apiKey = ENV.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY not set");

  const truncated = texts.map(t => t.slice(0, 8000));

  const resp = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: truncated,
      encoding_format: "float",
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Embedding API error: ${resp.status} ${err}`);
  }

  const data = await resp.json() as { data: Array<{ index: number; embedding: number[] }> };
  // 確保按 index 排序
  return data.data.sort((a, b) => a.index - b.index).map(d => d.embedding);
}

/**
 * 計算兩個向量的餘弦相似度（-1 到 1，越高越相似）
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
