import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { appRouter } from './routers';
import fs from 'fs/promises';
import path from 'path';

describe('examDownloader.addExam', () => {
  const testYear = 2099; // 使用一個不存在的年度進行測試
  const testJsonPath = path.join(process.cwd(), `data/exam_structure_${testYear}.json`);

  // 測試前清理
  beforeEach(async () => {
    try {
      await fs.unlink(testJsonPath);
    } catch {
      // 檔案不存在，忽略錯誤
    }
  });

  // 測試後清理
  afterEach(async () => {
    try {
      await fs.unlink(testJsonPath);
    } catch {
      // 檔案不存在，忽略錯誤
    }
  });

  it('should add a new exam to a new year', async () => {
    const caller = appRouter.createCaller({
      user: { id: 1, openId: 'test', name: 'Test Admin', role: 'admin' },
    });

    const result = await caller.examDownloader.addExam({
      year: testYear,
      examCode: '999010',
      examName: '測試考試',
    });

    expect(result.success).toBe(true);
    expect(result.message).toBe('考試添加成功');

    // 驗證 JSON 檔案是否正確創建
    const content = await fs.readFile(testJsonPath, 'utf-8');
    const data = JSON.parse(content);

    expect(data.year).toBe(testYear);
    expect(data.exams).toHaveLength(1);
    expect(data.exams[0].exam_code).toBe('999010');
    expect(data.exams[0].exam_name).toBe('測試考試');
    expect(data.exams[0].categories).toEqual([]);
  });

  it('should add a new exam to an existing year', async () => {
    const caller = appRouter.createCaller({
      user: { id: 1, openId: 'test', name: 'Test Admin', role: 'admin' },
    });

    // 先添加第一個考試
    await caller.examDownloader.addExam({
      year: testYear,
      examCode: '999010',
      examName: '測試考試 1',
    });

    // 再添加第二個考試
    const result = await caller.examDownloader.addExam({
      year: testYear,
      examCode: '999020',
      examName: '測試考試 2',
    });

    expect(result.success).toBe(true);

    // 驗證 JSON 檔案包含兩個考試
    const content = await fs.readFile(testJsonPath, 'utf-8');
    const data = JSON.parse(content);

    expect(data.exams).toHaveLength(2);
    expect(data.exams[0].exam_code).toBe('999010');
    expect(data.exams[1].exam_code).toBe('999020');
  });

  it('should reject duplicate exam code', async () => {
    const caller = appRouter.createCaller({
      user: { id: 1, openId: 'test', name: 'Test Admin', role: 'admin' },
    });

    // 先添加一個考試
    await caller.examDownloader.addExam({
      year: testYear,
      examCode: '999010',
      examName: '測試考試',
    });

    // 嘗試添加相同代碼的考試
    await expect(
      caller.examDownloader.addExam({
        year: testYear,
        examCode: '999010',
        examName: '重複的測試考試',
      })
    ).rejects.toThrow('該考試代碼已存在');
  });

  it('should reject non-admin users', async () => {
    const caller = appRouter.createCaller({
      user: { id: 2, openId: 'test2', name: 'Test User', role: 'user' },
    });

    await expect(
      caller.examDownloader.addExam({
        year: testYear,
        examCode: '999010',
        examName: '測試考試',
      })
    ).rejects.toThrow('您沒有權限執行此操作');
  });
});
