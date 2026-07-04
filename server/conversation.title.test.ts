import { describe, it, expect, beforeAll } from "vitest";
import { appRouter } from "./routers";
import * as db from "./db";

/**
 * 測試：自動生成對話標題功能
 * 
 * 測試場景：
 * 1. 建立新對話
 * 2. 發送第一條訊息
 * 3. 驗證標題是否自動生成
 */

describe("Conversation Title Auto-Generation", () => {
  let testUserId: number;
  let conversationId: number;

  beforeAll(async () => {
    // 建立測試使用者
    await db.upsertUser({
      openId: "test-title-user",
      name: "Title Test User",
    });

    const user = await db.getUserByOpenId("test-title-user");
    if (!user) {
      throw new Error("Failed to create test user");
    }
    testUserId = user.id;
  });

  it("should auto-generate title after first message", { timeout: 30000 }, async () => {
    // 建立測試 context
    const ctx = {
      user: { id: testUserId, openId: "test-title-user", name: "Title Test User", role: "user" as const },
      req: {} as any,
      res: {} as any,
    };

    const caller = appRouter.createCaller(ctx);

    // 1. 建立新對話
    const createResult = await caller.conversation.create({});
    conversationId = createResult.conversationId;

    // 驗證初始標題為「新對話」
    const initialConversation = await db.getConversationById(conversationId);
    expect(initialConversation?.title).toBe("新對話");

    // 2. 發送第一條訊息（數學題目）
    await caller.message.send({
      conversationId,
      content: "請問二元一次方程式 2x + 3y = 12 和 x - y = 1 怎麼解？",
      aiModel: "manus",
      teachingMode: "socratic",
    });

    // 3. 等待標題生成（稍微延遲以確保資料庫更新）
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // 4. 驗證標題已自動生成
    const updatedConversation = await db.getConversationById(conversationId);
    
    // 標題應該不再是「新對話」
    expect(updatedConversation?.title).not.toBe("新對話");
    
    // 標題應該包含相關關鍵字（如「方程式」、「二元」等）
    const title = updatedConversation?.title || "";
    const hasRelevantKeyword = 
      title.includes("方程式") || 
      title.includes("二元") || 
      title.includes("數學") ||
      title.includes("解題");
    
    expect(hasRelevantKeyword).toBe(true);
    
    // 標題長度應該合理（不超過 30 字）
    expect(title.length).toBeLessThanOrEqual(30);
    
    console.log(`✅ Auto-generated title: "${title}"`);
  });

  it("should not regenerate title for existing conversations", { timeout: 15000 }, async () => {
    // 建立測試 context
    const ctx = {
      user: { id: testUserId, openId: "test-title-user", name: "Title Test User", role: "user" as const },
      req: {} as any,
      res: {} as any,
    };

    const caller = appRouter.createCaller(ctx);

    // 獲取當前標題
    const beforeConversation = await db.getConversationById(conversationId);
    const titleBefore = beforeConversation?.title;

    // 發送第二條訊息
    await caller.message.send({
      conversationId,
      content: "謝謝你的幫助！",
      aiModel: "manus",
      teachingMode: "socratic",
    });

    // 等待處理完成
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // 驗證標題沒有改變
    const afterConversation = await db.getConversationById(conversationId);
    expect(afterConversation?.title).toBe(titleBefore);
    
    console.log(`✅ Title unchanged: "${titleBefore}"`);
  });
});
