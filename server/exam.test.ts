import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appRouter } from "./routers";
import * as db from "./db";

describe("考題功能測試", () => {
  let testUserId: number;
  let testCategoryId: number;
  let testSubjectId: number;
  let testQuestionId: number;

  beforeAll(async () => {
    // 創建測試用戶
    await db.upsertUser({
      openId: "test-exam-user",
      name: "測試用戶",
      email: "test@example.com",
      role: "user",
    });
    const user = await db.getUserByOpenId("test-exam-user");
    testUserId = user!.id;

    // 創建測試考試類型
    const category = await db.createExamCategory({
      name: "測試考試類型",
      description: "用於測試的考試類型",
    });
    testCategoryId = category.id;

    // 創建測試科目
    const subject = await db.createExamSubject({
      categoryId: testCategoryId,
      name: "測試科目",
      description: "用於測試的科目",
    });
    testSubjectId = subject.id;

    // 創建測試題目
    const question = await db.createExamQuestion({
      subjectId: testSubjectId,
      year: 114,
      questionType: "multiple_choice",
      difficulty: "medium",
      questionText: "測試題目：1+1=?",
      optionA: "1",
      optionB: "2",
      optionC: "3",
      optionD: "4",
      correctAnswer: "B",
      explanation: "1+1=2",
    });
    testQuestionId = question.id;
  });

  it("應該能獲取所有考試類型", async () => {
    const caller = appRouter.createCaller({ user: null, req: {} as any, res: {} as any });
    const categories = await caller.exam.getCategories();
    
    expect(categories).toBeDefined();
    expect(Array.isArray(categories)).toBe(true);
    expect(categories.length).toBeGreaterThan(0);
  });

  it("應該能獲取所有科目", async () => {
    const caller = appRouter.createCaller({ user: null, req: {} as any, res: {} as any });
    const subjects = await caller.exam.getSubjects();
    
    expect(subjects).toBeDefined();
    expect(Array.isArray(subjects)).toBe(true);
    expect(subjects.length).toBeGreaterThan(0);
  });

  it("應該能獲取指定類型的科目", async () => {
    const caller = appRouter.createCaller({ user: null, req: {} as any, res: {} as any });
    const subjects = await caller.exam.getSubjectsByCategory({ categoryId: testCategoryId });
    
    expect(subjects).toBeDefined();
    expect(Array.isArray(subjects)).toBe(true);
    expect(subjects.length).toBeGreaterThan(0);
    expect(subjects[0].categoryId).toBe(testCategoryId);
  });

  it("應該能獲取題目列表", async () => {
    const caller = appRouter.createCaller({ user: null, req: {} as any, res: {} as any });
    const questions = await caller.exam.getQuestions({
      subjectId: testSubjectId,
      limit: 10,
      offset: 0,
    });
    
    expect(questions).toBeDefined();
    expect(Array.isArray(questions)).toBe(true);
    expect(questions.length).toBeGreaterThan(0);
  });

  it("應該能獲取題目詳情", async () => {
    const caller = appRouter.createCaller({ user: null, req: {} as any, res: {} as any });
    const question = await caller.exam.getQuestionById({ id: testQuestionId });
    
    expect(question).toBeDefined();
    expect(question?.id).toBe(testQuestionId);
    expect(question?.questionText).toBe("測試題目：1+1=?");
  });

  it("應該能提交答案並獲得正確的結果", async () => {
    const user = await db.getUserByOpenId("test-exam-user");
    const caller = appRouter.createCaller({
      user: { id: user!.id, openId: user!.openId, name: user!.name, role: user!.role },
      req: {} as any,
      res: {} as any,
    });

    const result = await caller.exam.submitAnswer({
      questionId: testQuestionId,
      userAnswer: "B",
      timeSpent: 10,
    });
    
    expect(result).toBeDefined();
    expect(result.isCorrect).toBe(true);
    expect(result.correctAnswer).toBe("B");
    expect(result.explanation).toBe("1+1=2");
  });

  it("應該能獲取用戶答題統計", async () => {
    const user = await db.getUserByOpenId("test-exam-user");
    const caller = appRouter.createCaller({
      user: { id: user!.id, openId: user!.openId, name: user!.name, role: user!.role },
      req: {} as any,
      res: {} as any,
    });

    const stats = await caller.exam.getMyStats();
    
    expect(stats).toBeDefined();
    expect(Array.isArray(stats)).toBe(true);
    expect(stats.length).toBeGreaterThan(0);
    expect(stats[0].userId).toBe(user!.id);
  });

  it("應該能獲取 AI 推薦題目", async () => {
    const user = await db.getUserByOpenId("test-exam-user");
    const caller = appRouter.createCaller({
      user: { id: user!.id, openId: user!.openId, name: user!.name, role: user!.role },
      req: {} as any,
      res: {} as any,
    });

    const recommendations = await caller.exam.getRecommendations({ limit: 5 });
    
    expect(recommendations).toBeDefined();
    expect(Array.isArray(recommendations)).toBe(true);
  });

  it("管理員應該能創建考試類型", async () => {
    // 創建管理員用戶
    await db.upsertUser({
      openId: "test-admin-user",
      name: "測試管理員",
      email: "admin@example.com",
      role: "admin",
    });
    const adminUser = await db.getUserByOpenId("test-admin-user");

    const caller = appRouter.createCaller({
      user: { id: adminUser!.id, openId: adminUser!.openId, name: adminUser!.name, role: adminUser!.role },
      req: {} as any,
      res: {} as any,
    });

    const category = await caller.exam.createCategory({
      name: "新考試類型",
      description: "管理員創建的考試類型",
    });
    
    expect(category).toBeDefined();
    expect(category.name).toBe("新考試類型");
  });

  it("非管理員不應該能創建考試類型", async () => {
    const user = await db.getUserByOpenId("test-exam-user");
    const caller = appRouter.createCaller({
      user: { id: user!.id, openId: user!.openId, name: user!.name, role: user!.role },
      req: {} as any,
      res: {} as any,
    });

    await expect(
      caller.exam.createCategory({
        name: "非法考試類型",
        description: "普通用戶不應該能創建",
      })
    ).rejects.toThrow("Unauthorized: Admin only");
  });
});
