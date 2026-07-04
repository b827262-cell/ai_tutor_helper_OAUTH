import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as db from "./db";

/**
 * Banner 功能測試
 * 測試 Banner CRUD 操作和權限控制
 */

// 模擬管理員用戶
const mockAdminContext: TrpcContext = {
  req: {} as any,
  res: {} as any,
  user: {
    id: 1,
    openId: "test-admin",
    name: "Test Admin",
    email: "admin@test.com",
    role: "admin",
    nickname: "Admin",
    subscriptionPlan: "free",
    createdAt: new Date(),
    lastLoginAt: new Date(),
  },
};

// 模擬學生用戶
const mockStudentContext: TrpcContext = {
  req: {} as any,
  res: {} as any,
  user: {
    id: 2,
    openId: "test-student",
    name: "Test Student",
    email: "student@test.com",
    role: "user",
    nickname: "Student",
    subscriptionPlan: "free",
    createdAt: new Date(),
    lastLoginAt: new Date(),
  },
};

// 模擬未登入用戶
const mockGuestContext: TrpcContext = {
  req: {} as any,
  res: {} as any,
  user: null,
};

describe("Banner 功能測試", () => {
  let createdBannerId: number | null = null;

  // 測試創建 Banner（管理員）
  it("管理員可以創建 Banner", async () => {
    const caller = appRouter.createCaller(mockAdminContext);
    const result = await caller.banner.createBanner({
      title: "測試 Banner",
      description: "這是一個測試 Banner",
      imageUrl: "https://example.com/image.png",
      imageKey: "test-image-key",
      linkUrl: "https://example.com",
      displayOrder: 1,
      isActive: true,
      targetAudience: "all",
    });

    expect(result).toBeDefined();
    expect(result.title).toBe("測試 Banner");
    expect(result.description).toBe("這是一個測試 Banner");
    expect(result.linkUrl).toBe("https://example.com");
    expect(result.isActive).toBe(1);
    
    createdBannerId = result.id;
  });

  // 測試學生無法創建 Banner
  it("學生無法創建 Banner", async () => {
    const caller = appRouter.createCaller(mockStudentContext);
    
    await expect(
      caller.banner.createBanner({
        title: "學生測試 Banner",
        imageUrl: "https://example.com/image.png",
        imageKey: "test-image-key",
      })
    ).rejects.toThrow("只有管理員可以創建 Banner");
  });

  // 測試獲取所有 Banner（管理員）
  it("管理員可以獲取所有 Banner", async () => {
    const caller = appRouter.createCaller(mockAdminContext);
    const banners = await caller.banner.getAllBanners();

    expect(Array.isArray(banners)).toBe(true);
    expect(banners.length).toBeGreaterThan(0);
    expect(banners[0]).toHaveProperty("title");
    expect(banners[0]).toHaveProperty("isActive");
  });

  // 測試學生無法獲取所有 Banner
  it("學生無法獲取所有 Banner", async () => {
    const caller = appRouter.createCaller(mockStudentContext);
    
    await expect(
      caller.banner.getAllBanners()
    ).rejects.toThrow("只有管理員可以查看所有 Banner");
  });

  // 測試獲取啟用的 Banner（公開）
  it("任何人都可以獲取啟用的 Banner", async () => {
    const guestCaller = appRouter.createCaller(mockGuestContext);
    const banners = await guestCaller.banner.getActiveBanners({
      targetAudience: "all",
    });

    expect(Array.isArray(banners)).toBe(true);
    // 所有返回的 Banner 都應該是啟用的
    banners.forEach((banner) => {
      expect(banner.isActive).toBe(1);
    });
  });

  // 測試更新 Banner（管理員）
  it("管理員可以更新 Banner", async () => {
    if (!createdBannerId) {
      throw new Error("No banner created for testing");
    }

    const caller = appRouter.createCaller(mockAdminContext);
    const result = await caller.banner.updateBanner({
      id: createdBannerId,
      title: "更新後的 Banner",
      description: "這是更新後的描述",
    });

    expect(result).toBeDefined();
    expect(result.title).toBe("更新後的 Banner");
    expect(result.description).toBe("這是更新後的描述");
  });

  // 測試學生無法更新 Banner
  it("學生無法更新 Banner", async () => {
    if (!createdBannerId) {
      throw new Error("No banner created for testing");
    }

    const caller = appRouter.createCaller(mockStudentContext);
    
    await expect(
      caller.banner.updateBanner({
        id: createdBannerId,
        title: "學生嘗試更新",
      })
    ).rejects.toThrow("只有管理員可以更新 Banner");
  });

  // 測試切換 Banner 狀態（管理員）
  it("管理員可以切換 Banner 狀態", async () => {
    if (!createdBannerId) {
      throw new Error("No banner created for testing");
    }

    const caller = appRouter.createCaller(mockAdminContext);
    
    // 第一次切換（啟用 -> 停用）
    const result1 = await caller.banner.toggleBannerStatus({
      id: createdBannerId,
    });
    expect(result1.isActive).toBe(0);

    // 第二次切換（停用 -> 啟用）
    const result2 = await caller.banner.toggleBannerStatus({
      id: createdBannerId,
    });
    expect(result2.isActive).toBe(1);
  });

  // 測試刪除 Banner（管理員）
  it("管理員可以刪除 Banner", async () => {
    if (!createdBannerId) {
      throw new Error("No banner created for testing");
    }

    const caller = appRouter.createCaller(mockAdminContext);
    await caller.banner.deleteBanner({ id: createdBannerId });

    // 驗證 Banner 已被刪除（嘗試獲取應該失敗或返回空）
    const banners = await caller.banner.getAllBanners();
    const deletedBanner = banners.find((b) => b.id === createdBannerId);
    expect(deletedBanner).toBeUndefined();
  });

  // 測試學生無法刪除 Banner
  it("學生無法刪除 Banner", async () => {
    // 先創建一個測試 Banner
    const adminCaller = appRouter.createCaller(mockAdminContext);
    const banner = await adminCaller.banner.createBanner({
      title: "待刪除的 Banner",
      imageUrl: "https://example.com/image.png",
      imageKey: "test-image-key",
    });

    const studentCaller = appRouter.createCaller(mockStudentContext);
    
    await expect(
      studentCaller.banner.deleteBanner({ id: banner.id })
    ).rejects.toThrow("只有管理員可以刪除 Banner");

    // 清理：刪除測試 Banner
    await adminCaller.banner.deleteBanner({ id: banner.id });
  });
});
