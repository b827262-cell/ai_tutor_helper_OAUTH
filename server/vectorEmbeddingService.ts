/**
 * 向量 Embedding 服務
 * 使用 Transformers.js 生成文本的向量表示
 */

import { pipeline, env } from '@xenova/transformers';

// 禁用本地模型緩存（使用遠程模型）
env.allowLocalModels = false;

let embeddingPipeline: any = null;

/**
 * 初始化 embedding pipeline
 */
async function initEmbeddingPipeline() {
  if (!embeddingPipeline) {
    console.log('[VectorEmbedding] 初始化 embedding pipeline...');
    // 使用與本地端相同的模型
    embeddingPipeline = await pipeline(
      'feature-extraction',
      'Xenova/paraphrase-multilingual-MiniLM-L12-v2'
    );
    console.log('[VectorEmbedding] Embedding pipeline 初始化完成');
  }
  return embeddingPipeline;
}

/**
 * 生成文本的 embedding 向量
 * @param text 輸入文本
 * @returns 384 維的向量數組
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const pipeline = await initEmbeddingPipeline();
    
    // 生成 embedding
    const output = await pipeline(text, {
      pooling: 'mean',
      normalize: true,
    });
    
    // 轉換為普通數組
    const embedding = Array.from(output.data);
    
    return embedding as number[];
  } catch (error) {
    console.error('[VectorEmbedding] 生成 embedding 失敗:', error);
    throw error;
  }
}

/**
 * 計算兩個向量之間的餘弦相似度
 * @param vecA 向量 A
 * @param vecB 向量 B
 * @returns 相似度分數（0-1）
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length !== vecB.length) {
    throw new Error('向量維度不匹配');
  }
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  
  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);
  
  if (normA === 0 || normB === 0) {
    return 0;
  }
  
  return dotProduct / (normA * normB);
}
