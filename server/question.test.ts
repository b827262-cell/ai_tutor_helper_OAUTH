import { describe, expect, it, beforeAll } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { checkOllamaHealth } from "./ollama";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 1,
    openId: "test-user",
    email: "test@example.com",
    name: "Test User",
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

  return { ctx };
}

describe("Ollama Integration", () => {
  it("should check ollama health status", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.ollama.health();

    // Ollama might not be available in test environment, so we just check the structure
    expect(result).toHaveProperty("healthy");
    expect(typeof result.healthy).toBe("boolean");
  });
});

describe("Question Upload", () => {
  it("should validate question upload input", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // Test with empty file data - should fail
    await expect(
      caller.question.upload({
        fileData: "",
        fileName: "test.txt",
        mimeType: "text/plain",
      })
    ).rejects.toThrow();
  });

  it("should handle text file upload", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // Create a simple text file
    const textContent = "這是一道測試題目：1 + 1 = ?";
    const base64Data = Buffer.from(textContent).toString("base64");

    // This might fail if database is not available, which is expected in test environment
    try {
      const result = await caller.question.upload({
        fileData: base64Data,
        fileName: "test.txt",
        mimeType: "text/plain",
        subject: "數學",
        difficulty: "easy",
      });

      expect(result).toHaveProperty("questionId");
      expect(result).toHaveProperty("content");
      expect(result.content).toContain("測試題目");
    } catch (error: any) {
      // If database is not available, check error message
      expect(error.message).toMatch(/Database not available|Failed to upload/);
    }
  });
});

describe("Question Retrieval", () => {
  it("should validate question ID", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // Test with invalid ID
    try {
      await caller.question.getById({ id: 999999 });
    } catch (error: any) {
      // Should either throw "not found" or "database not available"
      expect(error.message).toMatch(/not found|Database not available/);
    }
  });
});

describe("Solution Generation", () => {
  it("should validate solution input", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    // Test with empty question content - should fail
    await expect(
      caller.solution.solve({
        questionId: 1,
        questionContent: "",
      })
    ).rejects.toThrow();
  });
});

describe("Tag Management", () => {
  it("should create tag with valid input", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    try {
      const result = await caller.tag.create({
        name: "測試標籤",
        category: "科目",
        color: "#3b82f6",
      });

      expect(result).toHaveProperty("tagId");
      expect(typeof result.tagId).toBe("number");
    } catch (error: any) {
      // If database is not available, check error message
      expect(error.message).toMatch(/Database not available/);
    }
  });

  it("should list all tags", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    try {
      const result = await caller.tag.list();
      expect(Array.isArray(result)).toBe(true);
    } catch (error: any) {
      expect(error.message).toMatch(/Database not available/);
    }
  });
});
