import { describe, it, expect } from "vitest";
import { batchDeleteUsers } from "./db";
import { getDb } from "./db";

describe("批次刪除用戶功能測試", () => {
  it("應該能成功批次刪除測試用戶", async () => {
    // 測試刪除用戶 ID 570061 (Title Test User) 和 570070 (Category Test User)
    const userIds = [570061, 570070];
    
    try {
      await batchDeleteUsers(userIds);
      console.log("批次刪除成功!");
      
      // 驗證用戶是否被刪除
      const database = await getDb();
      if (!database) {
        throw new Error("資料庫連線失敗");
      }
      
      const { user } = await import("../drizzle/schema");
      const { inArray } = await import("drizzle-orm");
      
      const remainingUsers = await database
        .select()
        .from(user)
        .where(inArray(user.id, userIds));
      
      expect(remainingUsers.length).toBe(0);
    } catch (error) {
      console.error("批次刪除失敗:", error);
      throw error;
    }
  });
});
