import { describe, it, expect, vi } from "vitest";
import { storagePut } from "./storage";
import * as db from "./db";

// Mock storage and db
vi.mock("./storage", () => ({
  storagePut: vi.fn().mockResolvedValue({ url: "https://example.com/test.md" }),
}));

vi.mock("./db", () => ({
  createKnowledgeBasePdf: vi.fn().mockResolvedValue(123),
}));

describe("knowledge.uploadDocument", () => {
  it("should upload a markdown document successfully", async () => {
    // 模擬已登入的用戶 context
    const mockContext: Context = {
      user: {
        id: 1,
        openId: "test-user",
        name: "Test User",
        role: "user",
        subscriptionPlan: "free",
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      },
      req: {} as any,
      res: {} as any,
    };

    const caller = appRouter.createCaller(mockContext);

    // 測試上傳 Markdown 文件
    const result = await caller.knowledgeBase.uploadDocument({
      title: "測試文件",
      content: "# 測試標題\n\n這是測試內容",
      format: "markdown",
      category: "法律",
      subject: "民法",
      metadata: {
        sourceFile: "test.pdf",
        pageCount: 5,
        processingTime: 10.5,
      },
    });

    expect(result.success).toBe(true);
    expect(result.pdfId).toBeDefined();
    expect(result.fileUrl).toBeDefined();
  });

  it("should upload a JSON document successfully", async () => {
    const mockContext: Context = {
      user: {
        id: 1,
        openId: "test-user",
        name: "Test User",
        role: "user",
        subscriptionPlan: "free",
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      },
      req: {} as any,
      res: {} as any,
    };

    const caller = appRouter.createCaller(mockContext);

    const jsonContent = JSON.stringify({
      title: "測試考題",
      questions: [
        { id: 1, text: "問題1", answer: "答案1" },
        { id: 2, text: "問題2", answer: "答案2" },
      ],
    }, null, 2);

    const result = await caller.knowledgeBase.uploadDocument({
      title: "測試JSON文件",
      content: jsonContent,
      format: "json",
      category: "會計",
      metadata: {
        sourceFile: "questions.json",
      },
    });

    expect(result.success).toBe(true);
    expect(result.pdfId).toBeDefined();
  });
});
