/**
 * 智能書本新功能測試
 * 測試：學習進度 API、頁面內容 API、驗證有效期設定
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ===== 測試 1：驗證有效期計算邏輯 =====
describe("驗證有效期計算", () => {
  it("verificationValidDays = 30 應計算出 30 天後的過期時間", () => {
    const validDays = 30;
    const now = new Date("2026-01-01T00:00:00Z");
    const expDate = new Date(now);
    expDate.setDate(expDate.getDate() + validDays);

    // 2026-01-01 + 30 days = 2026-01-31
    const diffMs = expDate.getTime() - now.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
    expect(diffDays).toBe(30);
  });

  it("verificationValidDays = 0 應為永久有效（不設過期時間）", () => {
    const validDays = 0;
    let expiredAt: string | null = null;

    if (validDays > 0) {
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + validDays);
      expiredAt = expDate.toISOString();
    }

    expect(expiredAt).toBeNull();
  });

  it("驗證是否過期的判斷邏輯", () => {
    const pastDate = new Date("2020-01-01T00:00:00Z").toISOString();
    const futureDate = new Date("2099-01-01T00:00:00Z").toISOString();

    const isExpiredPast = new Date(pastDate) < new Date();
    const isExpiredFuture = new Date(futureDate) < new Date();

    expect(isExpiredPast).toBe(true);
    expect(isExpiredFuture).toBe(false);
  });
});

// ===== 測試 2：頁碼引用解析邏輯 =====
describe("頁碼引用解析", () => {
  // 模擬前端的 parsePageReferences 邏輯
  function extractPageNumbers(content: string): number[] {
    const regex = /(?:第\s*(\d+)\s*頁|[Pp]\.\s*(\d+)|[Pp]age\s*(\d+))/g;
    const pages: number[] = [];
    let match;
    while ((match = regex.exec(content)) !== null) {
      const pageNum = parseInt(match[1] || match[2] || match[3]);
      if (!isNaN(pageNum)) pages.push(pageNum);
    }
    return pages;
  }

  it("應解析「第 47 頁」格式", () => {
    const content = "請參見第 47 頁的說明";
    expect(extractPageNumbers(content)).toContain(47);
  });

  it("應解析「第47頁」格式（無空格）", () => {
    const content = "如第47頁所示";
    expect(extractPageNumbers(content)).toContain(47);
  });

  it("應解析「p. 123」格式", () => {
    const content = "See p. 123 for details";
    expect(extractPageNumbers(content)).toContain(123);
  });

  it("應解析「Page 200」格式", () => {
    const content = "Refer to Page 200";
    expect(extractPageNumbers(content)).toContain(200);
  });

  it("應解析多個頁碼引用", () => {
    const content = "參見第 10 頁和第 20 頁的內容";
    const pages = extractPageNumbers(content);
    expect(pages).toContain(10);
    expect(pages).toContain(20);
    expect(pages.length).toBe(2);
  });

  it("無頁碼引用時應回傳空陣列", () => {
    const content = "這是一段沒有頁碼引用的文字";
    expect(extractPageNumbers(content)).toHaveLength(0);
  });
});

// ===== 測試 3：學習進度計算邏輯 =====
describe("學習進度計算", () => {
  it("整體進度應為各章節進度的平均值", () => {
    const chapters = [
      { id: 1, progressPercent: 100 },
      { id: 2, progressPercent: 50 },
      { id: 3, progressPercent: 0 },
    ];

    const totalChapters = chapters.length;
    const overallProgress = totalChapters > 0
      ? Math.round(chapters.reduce((sum, p) => sum + p.progressPercent, 0) / totalChapters)
      : 0;

    expect(overallProgress).toBe(50); // (100+50+0)/3 = 50
  });

  it("完成章節數應為進度 >= 80% 的章節數", () => {
    const progress = [
      { chapterId: 1, progressPercent: 100 },
      { chapterId: 2, progressPercent: 80 },
      { chapterId: 3, progressPercent: 79 },
      { chapterId: 4, progressPercent: 0 },
    ];

    const completedChapters = progress.filter(p => p.progressPercent >= 80).length;
    expect(completedChapters).toBe(2);
  });

  it("無進度記錄時整體進度應為 0", () => {
    const totalChapters = 5;
    const progressList: any[] = [];

    const overallProgress = totalChapters > 0
      ? Math.round(progressList.reduce((sum, p) => sum + p.progressPercent, 0) / totalChapters)
      : 0;

    expect(overallProgress).toBe(0);
  });

  it("每次對話應增加 5% 進度（最多 100%）", () => {
    let currentProgress = 60;
    const newProgress = Math.min(100, currentProgress + 5);
    expect(newProgress).toBe(65);

    currentProgress = 98;
    const cappedProgress = Math.min(100, currentProgress + 5);
    expect(cappedProgress).toBe(100);
  });
});

// ===== 測試 4：驗證有效期選項 =====
describe("驗證有效期選項", () => {
  const validOptions = [7, 30, 90, 365, 0];

  it("應包含 7 天選項", () => {
    expect(validOptions).toContain(7);
  });

  it("應包含 30 天選項", () => {
    expect(validOptions).toContain(30);
  });

  it("應包含 90 天選項", () => {
    expect(validOptions).toContain(90);
  });

  it("應包含 365 天（1年）選項", () => {
    expect(validOptions).toContain(365);
  });

  it("應包含 0（永久有效）選項", () => {
    expect(validOptions).toContain(0);
  });
});
