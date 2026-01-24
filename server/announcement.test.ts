import { describe, it, expect, beforeEach } from "vitest";
import * as db from "./db";

/**
 * 公告欄系統測試
 * 測試公告的創建、查詢、標記已讀等功能
 */
describe("Announcement System", () => {
  let testAnnouncementId: number;

  /**
   * 測試創建公告
   */
  it("should create an announcement", async () => {
    const announcement = await db.createAnnouncement({
      type: "edm",
      title: "測試公告",
      content: "這是一則測試公告",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    expect(announcement).toBeDefined();
    expect(announcement.title).toBe("測試公告");
    expect(announcement.type).toBe("edm");
    expect(announcement.targetAudience).toBe("all");

    testAnnouncementId = announcement.id;
  });

  /**
   * 測試獲取公告詳情
   */
  it("should get announcement by id", async () => {
    // 先創建一個公告
    const created = await db.createAnnouncement({
      type: "exam_info",
      title: "考試通知",
      content: "下週將舉行期中考試",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 獲取公告詳情
    const announcement = await db.getAnnouncementById(created.id);

    expect(announcement).toBeDefined();
    expect(announcement?.title).toBe("考試通知");
    expect(announcement?.type).toBe("exam_info");
  });

  /**
   * 測試獲取公告列表
   */
  it("should get announcements for user", async () => {
    // 創建多個公告
    await db.createAnnouncement({
      type: "edm",
      title: "公告1",
      content: "內容1",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    await db.createAnnouncement({
      type: "reminder",
      title: "公告2",
      content: "內容2",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 獲取公告列表
    const announcements = await db.getAnnouncementsForUser({
      userId: 1,
      limit: 10,
      offset: 0,
    });

    expect(announcements).toBeDefined();
    expect(announcements.length).toBeGreaterThan(0);
  });

  /**
   * 測試標記公告為已讀
   */
  it("should mark announcement as read", async () => {
    // 創建一個公告
    const announcement = await db.createAnnouncement({
      type: "reminder",
      title: "重要提醒",
      content: "請記得完成作業",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 標記為已讀
    await db.markAnnouncementAsRead({
      announcementId: announcement.id,
      userId: 1,
    });

    // 檢查是否已讀
    const isRead = await db.isAnnouncementRead({
      announcementId: announcement.id,
      userId: 1,
    });

    expect(isRead).toBe(true);
  });

  /**
   * 測試獲取未讀數量
   */
  it("should get unread announcement count", async () => {
    // 創建一個新公告（未讀）
    await db.createAnnouncement({
      type: "recommendation",
      title: "推薦課程",
      content: "推薦您參加進階課程",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 獲取未讀數量
    const unreadCount = await db.getUnreadAnnouncementCount(1);

    expect(unreadCount).toBeGreaterThan(0);
  });

  /**
   * 測試刪除公告
   */
  it("should delete announcement", async () => {
    // 創建一個公告
    const announcement = await db.createAnnouncement({
      type: "edm",
      title: "待刪除公告",
      content: "這則公告將被刪除",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 刪除公告
    await db.deleteAnnouncement(announcement.id);

    // 嘗試獲取已刪除的公告
    const deleted = await db.getAnnouncementById(announcement.id);

    expect(deleted).toBeNull();
  });

  /**
   * 測試按類型篩選公告
   */
  it("should filter announcements by type", async () => {
    // 創建不同類型的公告
    await db.createAnnouncement({
      type: "edm",
      title: "EDM公告",
      content: "EDM內容",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    await db.createAnnouncement({
      type: "exam_info",
      title: "考情公告",
      content: "考情內容",
      targetAudience: "all",
      targetUserIds: null,
      source: "manual",
      expiresAt: null,
      createdBy: 1,
    });

    // 只獲取 EDM 類型的公告
    const edmAnnouncements = await db.getAnnouncementsForUser({
      userId: 1,
      type: "edm",
      limit: 10,
      offset: 0,
    });

    // 驗證所有返回的公告都是 EDM 類型
    edmAnnouncements.forEach((announcement) => {
      expect(announcement.type).toBe("edm");
    });
  });
});
