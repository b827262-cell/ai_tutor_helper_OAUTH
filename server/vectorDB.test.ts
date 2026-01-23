import { describe, it, expect } from 'vitest';
import { generateEmbedding } from './vectorDB';

describe('VectorDB - OpenAI Embedding', () => {
  it('should generate embedding using OpenAI API', async () => {
    // 測試生成 embedding
    const text = '這是一個測試文字';
    const embedding = await generateEmbedding(text);

    // 驗證 embedding 格式
    expect(Array.isArray(embedding)).toBe(true);
    expect(embedding.length).toBeGreaterThan(0);
    expect(typeof embedding[0]).toBe('number');

    // text-embedding-3-small 的維度是 1536
    expect(embedding.length).toBe(1536);
  });

  it('should generate different embeddings for different texts', async () => {
    const text1 = '這是第一個測試文字';
    const text2 = '這是第二個測試文字';

    const embedding1 = await generateEmbedding(text1);
    const embedding2 = await generateEmbedding(text2);

    // 驗證兩個 embedding 不同
    expect(embedding1).not.toEqual(embedding2);
  });
});
