import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { appRouter } from './routers';
import { createContext } from './_core/context';
import type { inferProcedureInput } from '@trpc/server';
import type { AppRouter } from './routers';
import * as db from './db';

describe('Cloud Knowledge Base API', () => {
  let testUserId: number;
  let testApiKey: string;
  let testConfigId: number;

  beforeAll(async () => {
    // 創建測試用戶
    testUserId = 1; // 假設測試用戶 ID 為 1
  });

  afterAll(async () => {
    // 清理測試數據
    if (testConfigId) {
      await db.getDb().delete(db.cloudKnowledgeBaseConfig).where(db.eq(db.cloudKnowledgeBaseConfig.id, testConfigId));
    }
  });

  describe('generateApiKey', () => {
    it('should generate API key for authenticated user', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      // Mock authenticated user
      (ctx as any).user = { id: testUserId, role: 'admin' };

      const caller = appRouter.createCaller(ctx);
      const result = await caller.cloudKnowledgeBase.generateApiKey();

      expect(result).toHaveProperty('apiKey');
      expect(result).toHaveProperty('apiEndpoint');
      expect(result.apiKey).toHaveLength(64); // 32 bytes = 64 hex chars
      expect(result.apiEndpoint).toContain('/api/trpc/cloudKnowledgeBase.uploadChunks');

      testApiKey = result.apiKey;
      testConfigId = result.configId;
    });

    it('should fail without authentication', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      const caller = appRouter.createCaller(ctx);

      await expect(
        caller.cloudKnowledgeBase.generateApiKey()
      ).rejects.toThrow();
    });
  });

  describe('getConfig', () => {
    it('should return config for authenticated user', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      (ctx as any).user = { id: testUserId, role: 'admin' };

      const caller = appRouter.createCaller(ctx);
      const result = await caller.cloudKnowledgeBase.getConfig();

      expect(result).toHaveProperty('config');
      if (result.config) {
        expect(result.config).toHaveProperty('apiKey');
        expect(result.config).toHaveProperty('totalUploads');
        expect(result.config).toHaveProperty('totalChunks');
      }
    });
  });

  describe('uploadChunks', () => {
    it('should upload chunks with valid API key', async () => {
      // First generate an API key
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      (ctx as any).user = { id: testUserId, role: 'admin' };
      const caller = appRouter.createCaller(ctx);
      const { apiKey } = await caller.cloudKnowledgeBase.generateApiKey();

      // Now upload chunks
      const publicCtx = await createContext({ req: { headers: {} } as any, res: {} as any });
      const publicCaller = appRouter.createCaller(publicCtx);

      const testData = {
        apiKey,
        documentId: 'test-doc-001',
        documentTitle: '測試文檔',
        documentSource: 'test',
        embeddingModel: 'text-embedding-3-small',
        chunks: [
          {
            text: '這是測試文本',
            embedding: Array(1536).fill(0.1),
            index: 0,
            metadata: { page: 1 }
          }
        ]
      };

      const result = await publicCaller.cloudKnowledgeBase.uploadChunks(testData);

      expect(result).toHaveProperty('success', true);
      expect(result).toHaveProperty('chunkCount', 1);
      expect(result).toHaveProperty('uploadId');
    });

    it('should fail with invalid API key', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      const caller = appRouter.createCaller(ctx);

      const testData = {
        apiKey: 'invalid-api-key',
        documentId: 'test-doc-001',
        documentTitle: '測試文檔',
        documentSource: 'test',
        embeddingModel: 'text-embedding-3-small',
        chunks: [
          {
            text: '這是測試文本',
            embedding: Array(1536).fill(0.1),
            index: 0,
            metadata: { page: 1 }
          }
        ]
      };

      await expect(
        caller.cloudKnowledgeBase.uploadChunks(testData)
      ).rejects.toThrow('Invalid API key');
    });

    it('should fail with empty chunks array', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      (ctx as any).user = { id: testUserId, role: 'admin' };
      const caller = appRouter.createCaller(ctx);
      const { apiKey } = await caller.cloudKnowledgeBase.generateApiKey();

      const publicCtx = await createContext({ req: { headers: {} } as any, res: {} as any });
      const publicCaller = appRouter.createCaller(publicCtx);

      const testData = {
        apiKey,
        documentId: 'test-doc-001',
        documentTitle: '測試文檔',
        documentSource: 'test',
        embeddingModel: 'text-embedding-3-small',
        chunks: []
      };

      await expect(
        publicCaller.cloudKnowledgeBase.uploadChunks(testData)
      ).rejects.toThrow();
    });
  });

  describe('searchChunks', () => {
    it('should search chunks with query embedding', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      (ctx as any).user = { id: testUserId, role: 'admin' };

      const caller = appRouter.createCaller(ctx);

      const result = await caller.cloudKnowledgeBase.searchChunks({
        queryEmbedding: Array(1536).fill(0.1),
        topK: 5
      });

      expect(result).toHaveProperty('chunks');
      expect(Array.isArray(result.chunks)).toBe(true);
    });

    it('should fail without authentication', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      const caller = appRouter.createCaller(ctx);

      await expect(
        caller.cloudKnowledgeBase.searchChunks({
          queryEmbedding: Array(1536).fill(0.1),
          topK: 5
        })
      ).rejects.toThrow();
    });
  });

  describe('getUploadHistory', () => {
    it('should return upload history for authenticated user', async () => {
      const ctx = await createContext({ req: { headers: {} } as any, res: {} as any });
      (ctx as any).user = { id: testUserId, role: 'admin' };

      const caller = appRouter.createCaller(ctx);

      const result = await caller.cloudKnowledgeBase.getUploadHistory({
        limit: 10,
        offset: 0
      });

      expect(result).toHaveProperty('history');
      expect(result).toHaveProperty('total');
      expect(Array.isArray(result.history)).toBe(true);
    });
  });
});
