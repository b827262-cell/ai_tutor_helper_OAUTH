/**
 * 用戶管理 API 測試
 * 測試 credits.getAllUsers 和 credits.adminAddCredits API
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { appRouter } from './routers';
import type { TrpcContext } from './_core/context';
import * as db from './db';

type AuthenticatedUser = NonNullable<TrpcContext['user']>;

describe('用戶管理 API 測試', () => {
  let adminCaller: ReturnType<typeof appRouter.createCaller>;
  let regularUserCaller: ReturnType<typeof appRouter.createCaller>;
  let testUserId: number;

  beforeAll(async () => {
    // 創建管理員上下文
    const adminUser: AuthenticatedUser = {
      id: 1,
      openId: 'test-admin',
      name: '測試管理員',
      email: 'admin@test.com',
      role: 'admin',
      loginMethod: 'manus',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    };

    const adminCtx: TrpcContext = {
      user: adminUser,
      req: {
        protocol: 'https',
        headers: {},
      } as TrpcContext['req'],
      res: {
        clearCookie: () => {},
      } as TrpcContext['res'],
    };

    adminCaller = appRouter.createCaller(adminCtx);

    // 創建普通用戶上下文
    const regularUser: AuthenticatedUser = {
      id: 2,
      openId: 'test-user',
      name: '測試用戶',
      email: 'user@test.com',
      role: 'user',
      loginMethod: 'manus',
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    };

    const regularUserCtx: TrpcContext = {
      user: regularUser,
      req: {
        protocol: 'https',
        headers: {},
      } as TrpcContext['req'],
      res: {
        clearCookie: () => {},
      } as TrpcContext['res'],
    };

    regularUserCaller = appRouter.createCaller(regularUserCtx);

    // 獲取測試用戶 ID
    const users = await db.getAllUsers();
    if (users.length > 0) {
      testUserId = users[0].id;
    }
  });

  describe('credits.getAllUsers', () => {
    it('管理員應該能夠獲取所有用戶列表', async () => {
      const result = await adminCaller.credits.getAllUsers();
      
      expect(result).toBeDefined();
      expect(result.success).toBe(true);
      expect(Array.isArray(result.users)).toBe(true);
      
      // 檢查用戶資料結構
      if (result.users.length > 0) {
        const user = result.users[0];
        expect(user).toHaveProperty('id');
        expect(user).toHaveProperty('name');
        expect(user).toHaveProperty('email');
        expect(user).toHaveProperty('role');
        expect(user).toHaveProperty('totalCredits');
        expect(user).toHaveProperty('permanentCredits');
        expect(user).toHaveProperty('dailyCredits');
        expect(user).toHaveProperty('createdAt');
      }
    });

    it('普通用戶不應該能夠獲取所有用戶列表', async () => {
      await expect(
        regularUserCaller.credits.getAllUsers()
      ).rejects.toThrow(/只有管理者可以執行此操作|FORBIDDEN/);
    });
  });

  describe('credits.adminAddCredits', () => {
    it('管理員應該能夠為用戶增加點數', async () => {
      if (!testUserId) {
        console.log('跳過測試：沒有可用的測試用戶');
        return;
      }

      // 獲取用戶當前點數
      const beforeCredits = await db.getUserCredits(testUserId);
      
      // 增加 10 點
      const result = await adminCaller.credits.adminAddCredits({
        userId: testUserId,
        amount: 10,
        description: '測試加點',
      });
      
      expect(result).toBeDefined();
      expect(result.success).toBe(true);
      expect(result.balance).toBe(beforeCredits + 10);
      
      // 驗證點數確實增加了
      const afterCredits = await db.getUserCredits(testUserId);
      expect(afterCredits).toBe(beforeCredits + 10);
    });

    it('普通用戶不應該能夠為其他用戶增加點數', async () => {
      if (!testUserId) {
        console.log('跳過測試：沒有可用的測試用戶');
        return;
      }

      await expect(
        regularUserCaller.credits.adminAddCredits({
          userId: testUserId,
          amount: 10,
          description: '測試加點',
        })
      ).rejects.toThrow(/只有管理者可以執行此操作|FORBIDDEN/);
    });

    it('應該拒絕無效的點數數量', async () => {
      if (!testUserId) {
        console.log('跳過測試：沒有可用的測試用戶');
        return;
      }

      await expect(
        adminCaller.credits.adminAddCredits({
          userId: testUserId,
          amount: 0,
          description: '測試無效點數',
        })
      ).rejects.toThrow();

      await expect(
        adminCaller.credits.adminAddCredits({
          userId: testUserId,
          amount: -10,
          description: '測試負數點數',
        })
      ).rejects.toThrow();
    });
  });

  describe('用戶點數詳情', () => {
    it('應該正確返回用戶的點數詳情', async () => {
      const users = await adminCaller.credits.getAllUsers();
      
      if (users.users.length > 0) {
        const user = users.users[0];
        
        // 驗證點數欄位的類型
        expect(typeof user.totalCredits).toBe('number');
        expect(typeof user.permanentCredits).toBe('number');
        expect(typeof user.dailyCredits).toBe('number');
        
        // 驗證點數的邏輯關係
        expect(user.totalCredits).toBeGreaterThanOrEqual(0);
        expect(user.permanentCredits).toBeGreaterThanOrEqual(0);
        expect(user.dailyCredits).toBeGreaterThanOrEqual(0);
      }
    });
  });
});
