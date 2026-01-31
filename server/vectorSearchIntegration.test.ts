import { describe, it, expect, beforeAll } from "vitest";
import { generateEmbedding } from "./embeddingHelper";
import * as db from "./db";

describe("Vector Search Integration Tests", () => {
  let testUserId: number;
  let testApiKey: string;

  beforeAll(async () => {
    // 獲取測試用戶（假設 owner 是管理員）
    const users = await db.getAllUsers();
    testUserId = users[0]?.id || 1;
  });

  it("should generate embedding for a query", async () => {
    const query = "什麼是民法的無效與撤銷？";
    const embedding = await generateEmbedding(query);
    
    expect(embedding).toBeDefined();
    expect(Array.isArray(embedding)).toBe(true);
    expect(embedding.length).toBe(1536); // text-embedding-3-small 的維度
    expect(typeof embedding[0]).toBe("number");
  });

  it("should generate API key for cloud knowledge base", async () => {
    const config = await db.getActiveCloudKnowledgeBaseConfig(testUserId);
    
    if (!config) {
      // 如果沒有配置，創建一個
      const newConfig = await db.createCloudKnowledgeBaseConfig({
        userId: testUserId,
        apiKey: "test-api-key-" + Date.now(),
        isActive: true,
      });
      testApiKey = newConfig.apiKey;
    } else {
      testApiKey = config.apiKey;
    }
    
    expect(testApiKey).toBeDefined();
    expect(typeof testApiKey).toBe("string");
    expect(testApiKey.length).toBeGreaterThan(0);
  });

  it("should upload test chunks and perform vector search", async () => {
    // 準備測試數據
    const testDocumentId = "test-doc-" + Date.now();
    const testChunks = [
      {
        text: "民法的無效是指法律行為自始、確定、當然不發生效力。無效的法律行為，任何人都可以主張其無效，不受時間限制。",
        embedding: await generateEmbedding("民法的無效是指法律行為自始、確定、當然不發生效力。"),
        index: 0,
        metadata: { page: 1, chapter: "第一章" },
      },
      {
        text: "民法的撤銷是指法律行為因意思表示有瑕疵，得由當事人撤銷。撤銷權的行使有除斥期間的限制，通常為一年。",
        embedding: await generateEmbedding("民法的撤銷是指法律行為因意思表示有瑕疵，得由當事人撤銷。"),
        index: 1,
        metadata: { page: 2, chapter: "第一章" },
      },
    ];

    // 上傳 chunks
    const uploadResult = await db.uploadKnowledgeChunks({
      userId: testUserId,
      documentId: testDocumentId,
      documentTitle: "民法總則測試講義",
      documentSource: "測試來源",
      embeddingModel: "text-embedding-3-small",
      chunks: testChunks,
    });

    expect(uploadResult.success).toBe(true);
    expect(uploadResult.chunksCount).toBe(2);

    // 執行向量搜索
    const query = "無效和撤銷有什麼差別？";
    const queryEmbedding = await generateEmbedding(query);
    
    const allChunks = await db.getAllKnowledgeChunks(testUserId);
    expect(allChunks.length).toBeGreaterThanOrEqual(2);

    // 計算餘弦相似度
    const cosineSimilarity = (a: number[], b: number[]) => {
      const dotProduct = a.reduce((sum, val, i) => sum + val * b[i], 0);
      const magnitudeA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
      const magnitudeB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
      return dotProduct / (magnitudeA * magnitudeB);
    };

    const chunksWithScores = allChunks.map((chunk) => {
      const embedding = JSON.parse(chunk.embedding);
      const score = cosineSimilarity(queryEmbedding, embedding);
      return { ...chunk, score };
    });

    const topChunks = chunksWithScores
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    console.log("Top search results:");
    topChunks.forEach((chunk, i) => {
      console.log(`${i + 1}. [Score: ${chunk.score.toFixed(4)}] ${chunk.text.substring(0, 50)}...`);
    });

    expect(topChunks.length).toBeGreaterThan(0);
    expect(topChunks[0].score).toBeGreaterThan(0.5); // 相似度應該 > 0.5
  });

  it("should clean up test data", async () => {
    // 清理測試數據
    const testDocuments = await db.getAllKnowledgeChunks(testUserId);
    const testDocIds = testDocuments
      .filter((chunk) => chunk.documentId.startsWith("test-doc-"))
      .map((chunk) => chunk.documentId);

    for (const docId of testDocIds) {
      await db.deleteKnowledgeChunksByDocumentId(testUserId, docId);
    }

    console.log(`Cleaned up ${testDocIds.length} test documents`);
  });
});
