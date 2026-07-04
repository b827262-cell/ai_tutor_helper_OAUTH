import { ChromaClient } from 'chromadb';
import OpenAI from 'openai';

// Chroma 客戶端
const chromaClient = new ChromaClient({
  path: process.env.CHROMA_URL || 'http://localhost:8000',
});

// OpenAI 客戶端（使用系統內建的 API 代理）
const openai = new OpenAI({
  apiKey: process.env.BUILT_IN_FORGE_API_KEY || process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

// 集合名稱
const COLLECTION_NAME = 'knowledge_base_pages';

/**
 * 初始化向量資料庫集合
 */
export async function initVectorDB() {
  try {
    // 嘗試獲取現有集合
    const collection = await chromaClient.getOrCreateCollection({
      name: COLLECTION_NAME,
      metadata: { 'hnsw:space': 'cosine' }, // 使用餘弦相似度
    });
    console.log('[VectorDB] Collection initialized:', COLLECTION_NAME);
    return collection;
  } catch (error) {
    console.error('[VectorDB] Failed to initialize collection:', error);
    throw error;
  }
}

/**
 * 使用 OpenAI 生成文字的 embedding
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: text,
    });
    return response.data[0].embedding;
  } catch (error) {
    console.error('[VectorDB] Failed to generate embedding:', error);
    throw error;
  }
}

/**
 * 添加文件到向量資料庫
 */
export async function addDocument(
  id: string,
  text: string,
  metadata: Record<string, any>
) {
  try {
    const collection = await initVectorDB();
    const embedding = await generateEmbedding(text);

    await collection.add({
      ids: [id],
      embeddings: [embedding],
      documents: [text],
      metadatas: [metadata],
    });

    console.log('[VectorDB] Document added:', id);
    return { success: true, id };
  } catch (error) {
    console.error('[VectorDB] Failed to add document:', error);
    throw error;
  }
}

/**
 * 批次添加文件到向量資料庫
 */
export async function addDocuments(
  documents: Array<{
    id: string;
    text: string;
    metadata: Record<string, any>;
  }>
) {
  try {
    const collection = await initVectorDB();

    // 批次生成 embeddings
    const embeddings = await Promise.all(
      documents.map((doc) => generateEmbedding(doc.text))
    );

    await collection.add({
      ids: documents.map((doc) => doc.id),
      embeddings,
      documents: documents.map((doc) => doc.text),
      metadatas: documents.map((doc) => doc.metadata),
    });

    console.log('[VectorDB] Documents added:', documents.length);
    return { success: true, count: documents.length };
  } catch (error) {
    console.error('[VectorDB] Failed to add documents:', error);
    throw error;
  }
}

/**
 * 向量搜索
 */
export async function searchDocuments(
  query: string,
  limit: number = 5
): Promise<
  Array<{
    id: string;
    text: string;
    metadata: Record<string, any>;
    distance: number;
  }>
> {
  try {
    const collection = await initVectorDB();
    const queryEmbedding = await generateEmbedding(query);

    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: limit,
    });

    // 轉換結果格式
    const documents = [];
    for (let i = 0; i < (results.ids[0]?.length || 0); i++) {
      documents.push({
        id: results.ids[0][i],
        text: results.documents[0][i] || '',
        metadata: results.metadatas[0][i] || {},
        distance: results.distances?.[0]?.[i] || 0,
      });
    }

    console.log('[VectorDB] Search results:', documents.length);
    return documents;
  } catch (error) {
    console.error('[VectorDB] Failed to search documents:', error);
    throw error;
  }
}

/**
 * 刪除文件
 */
export async function deleteDocument(id: string) {
  try {
    const collection = await initVectorDB();
    await collection.delete({
      ids: [id],
    });
    console.log('[VectorDB] Document deleted:', id);
    return { success: true };
  } catch (error) {
    console.error('[VectorDB] Failed to delete document:', error);
    throw error;
  }
}

/**
 * 清空集合
 */
export async function clearCollection() {
  try {
    await chromaClient.deleteCollection({ name: COLLECTION_NAME });
    await initVectorDB();
    console.log('[VectorDB] Collection cleared');
    return { success: true };
  } catch (error) {
    console.error('[VectorDB] Failed to clear collection:', error);
    throw error;
  }
}
