import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(userId: number = 1): TrpcContext {
  const user: AuthenticatedUser = {
    id: userId,
    openId: `test-user-${userId}`,
    email: `test${userId}@example.com`,
    name: `Test User ${userId}`,
    loginMethod: "manus",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: () => {},
    } as TrpcContext["res"],
  };

  return ctx;
}

describe("conversation", () => {
  it("should create a new conversation", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.conversation.create({ subject: "數學" });

    expect(result).toHaveProperty("conversationId");
    expect(typeof result.conversationId).toBe("number");
  });

  it("should list conversations for a user", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立一個對話
    await caller.conversation.create({ subject: "物理" });

    // 列出對話
    const conversations = await caller.conversation.list({ limit: 10 });

    expect(Array.isArray(conversations)).toBe(true);
    expect(conversations.length).toBeGreaterThan(0);
  });

  it("should get conversation by id", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立對話
    const { conversationId } = await caller.conversation.create({ subject: "化學" });

    // 獲取對話
    const conversation = await caller.conversation.getById({ id: conversationId });

    expect(conversation).toBeDefined();
    expect(conversation.id).toBe(conversationId);
    expect(conversation.userId).toBe(ctx.user!.id);
  });

  it("should update conversation title", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立對話
    const { conversationId } = await caller.conversation.create({});

    // 更新標題
    const newTitle = "二次方程式解題";
    await caller.conversation.updateTitle({
      id: conversationId,
      title: newTitle,
    });

    // 驗證更新
    const conversation = await caller.conversation.getById({ id: conversationId });
    expect(conversation.title).toBe(newTitle);
  });

  it("should search conversations by title", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立幾個對話
    const { conversationId: id1 } = await caller.conversation.create({});
    await caller.conversation.updateTitle({ id: id1, title: "數學題目討論" });

    const { conversationId: id2 } = await caller.conversation.create({});
    await caller.conversation.updateTitle({ id: id2, title: "物理實驗報告" });

    // 搜尋
    const results = await caller.conversation.search({ query: "數學" });

    expect(results.length).toBeGreaterThan(0);
    expect(results.some((c) => c.title?.includes("數學"))).toBe(true);
  });
});

describe("message", () => {
  it("should send a message and get AI response (Manus AI)", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立對話
    const { conversationId } = await caller.conversation.create({});

    // 發送訊息
    const result = await caller.message.send({
      conversationId,
      content: "1+1等於多少？",
      aiModel: "manus",
    });

    expect(result).toHaveProperty("userMessageId");
    expect(result).toHaveProperty("assistantMessageId");
    expect(result).toHaveProperty("aiResponse");
    expect(result.modelName).toBe("gpt-4o");
    expect(typeof result.aiResponse).toBe("string");
    expect(result.aiResponse.length).toBeGreaterThan(0);
  }, 30000); // 30秒超時

  it("should list messages in a conversation", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立對話並發送訊息
    const { conversationId } = await caller.conversation.create({});
    await caller.message.send({
      conversationId,
      content: "測試訊息",
      aiModel: "manus",
    });

    // 列出訊息
    const messages = await caller.message.list({ conversationId });

    expect(Array.isArray(messages)).toBe(true);
    expect(messages.length).toBe(2); // 1個user訊息 + 1個assistant訊息
    expect(messages[0].role).toBe("user");
    expect(messages[1].role).toBe("assistant");
  }, 30000);
});

describe("tag", () => {
  it("should create a tag", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.tag.create({
      name: "數學",
      category: "科目",
      color: "#3b82f6",
    });

    expect(result).toHaveProperty("tagId");
    expect(typeof result.tagId).toBe("number");
  });

  it("should list all tags", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立標籤
    await caller.tag.create({ name: "物理", category: "科目" });

    // 列出標籤
    const tags = await caller.tag.list();

    expect(Array.isArray(tags)).toBe(true);
    expect(tags.length).toBeGreaterThan(0);
  });

  it("should add tag to conversation", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // 建立對話和標籤
    const { conversationId } = await caller.conversation.create({});
    const { tagId } = await caller.tag.create({ name: "化學" });

    // 添加標籤到對話
    const result = await caller.tag.addToConversation({ conversationId, tagId });

    expect(result.success).toBe(true);

    // 驗證標籤已添加
    const tags = await caller.tag.getByConversation({ conversationId });
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.some((t) => t.id === tagId)).toBe(true);
  });
});
