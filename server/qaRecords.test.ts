import { describe, it, expect, beforeAll } from 'vitest';
import { appRouter } from './routers';
import * as db from './db';
import type { TrpcContext } from './_core/context';

describe('qaRecords router', () => {
  let caller: ReturnType<typeof appRouter.createCaller>;
  let testUserId: number;
  let adminUserId: number;

  beforeAll(async () => {
    // 創建測試用戶（普通用戶）
    await db.upsertUser({
      openId: 'test-qa-records-user',
      name: 'Test QA Records User',
      role: 'user',
    });
    const testUser = await db.getUserByOpenId('test-qa-records-user');
    if (!testUser) throw new Error('Failed to create test user');
    testUserId = testUser.id;

    // 創建測試管理員
    await db.upsertUser({
      openId: 'test-qa-records-admin',
      name: 'Test QA Records Admin',
      role: 'admin',
    });
    const adminUser = await db.getUserByOpenId('test-qa-records-admin');
    if (!adminUser) throw new Error('Failed to create admin user');
    adminUserId = adminUser.id;
  });

  describe('list', () => {
    it('管理員可以查看所有問答記錄', async () => {
      const ctx: TrpcContext = {
        user: { 
          id: adminUserId, 
          openId: 'test-qa-records-admin', 
          name: 'Test QA Records Admin', 
          role: 'admin',
          email: 'admin@test.com',
          loginMethod: 'manus',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        },
        req: { protocol: 'https', headers: {} } as any,
        res: {} as any,
      };
      caller = appRouter.createCaller(ctx);

      const result = await caller.qaRecords.list({
        page: 1,
        pageSize: 20,
      });

      expect(result.success).toBe(true);
      expect(result.records).toBeDefined();
      expect(Array.isArray(result.records)).toBe(true);
      expect(result.total).toBeGreaterThanOrEqual(0);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(20);
    });

    it('普通用戶只能查看自己的問答記錄', async () => {
      const ctx: TrpcContext = {
        user: { 
          id: testUserId, 
          openId: 'test-qa-records-user', 
          name: 'Test QA Records User', 
          role: 'user',
          email: 'user@test.com',
          loginMethod: 'manus',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        },
        req: { protocol: 'https', headers: {} } as any,
        res: {} as any,
      };
      caller = appRouter.createCaller(ctx);

      const result = await caller.qaRecords.list({
        page: 1,
        pageSize: 20,
        userId: testUserId,
      });

      expect(result.success).toBe(true);
      expect(result.records).toBeDefined();
      expect(result.records.every((r: any) => r.userId === testUserId || r.userId === null)).toBe(true);
    });

    it('普通用戶無法查看其他用戶的記錄', async () => {
      const ctx: TrpcContext = {
        user: { 
          id: testUserId, 
          openId: 'test-qa-records-user', 
          name: 'Test QA Records User', 
          role: 'user',
          email: 'user@test.com',
          loginMethod: 'manus',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        },
        req: { protocol: 'https', headers: {} } as any,
        res: {} as any,
      };
      caller = appRouter.createCaller(ctx);

      await expect(
        caller.qaRecords.list({
          page: 1,
          pageSize: 20,
          userId: adminUserId, // 嘗試查看管理員的記錄
        })
      ).rejects.toThrow('只有管理者可以查看所有記錄');
    });
  });

  describe('getStats', () => {
    it('管理員可以查看統計數據', async () => {
      const ctx: TrpcContext = {
        user: { 
          id: adminUserId, 
          openId: 'test-qa-records-admin', 
          name: 'Test QA Records Admin', 
          role: 'admin',
          email: 'admin@test.com',
          loginMethod: 'manus',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        },
        req: { protocol: 'https', headers: {} } as any,
        res: {} as any,
      };
      caller = appRouter.createCaller(ctx);

      const result = await caller.qaRecords.getStats();

      expect(result.success).toBe(true);
      expect(result.stats).toBeDefined();
      expect(result.stats.total).toBeGreaterThanOrEqual(0);
      expect(result.stats.bySource).toBeDefined();
      expect(Array.isArray(result.stats.bySource)).toBe(true);
      expect(result.stats.accurateRate).toBeDefined();
      expect(result.stats.totalTokens).toBeGreaterThanOrEqual(0);
    });

    it('普通用戶無法查看統計數據', async () => {
      const ctx: TrpcContext = {
        user: { 
          id: testUserId, 
          openId: 'test-qa-records-user', 
          name: 'Test QA Records User', 
          role: 'user',
          email: 'user@test.com',
          loginMethod: 'manus',
          createdAt: new Date(),
          updatedAt: new Date(),
          lastSignedIn: new Date(),
        },
        req: { protocol: 'https', headers: {} } as any,
        res: {} as any,
      };
      caller = appRouter.createCaller(ctx);

      await expect(caller.qaRecords.getStats()).rejects.toThrow('只有管理者可以查看統計');
    });
  });
});
