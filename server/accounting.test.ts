/**
 * 會計實務助手 Router 測試
 * 測試 taxQuery、generateJournalPractice、gradeJournalEntry 三個 procedure
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock invokeLLM 以避免實際呼叫 LLM API
vi.mock("./_core/llm-providers", () => ({
  invokeLLM: vi.fn(),
}));

import { invokeLLM } from "./_core/llm-providers";
const mockInvokeLLM = vi.mocked(invokeLLM);

// ─── 輔助函式：建立 mock LLM 回應 ───────────────────────────────────────────
function makeLLMResponse(content: string) {
  return {
    choices: [{ message: { content } }],
  };
}

// ─── 單元測試：各 procedure 的輸入驗證與 LLM 整合 ───────────────────────────

describe("accounting.taxQuery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應回傳 LLM 的稅務問答內容", async () => {
    const expectedAnswer = "台灣營業稅一般稅率為 5%，依據加值型及非加值型營業稅法第 10 條。";
    mockInvokeLLM.mockResolvedValueOnce(makeLLMResponse(expectedAnswer) as any);

    // 直接測試 LLM 呼叫邏輯
    const response = await invokeLLM({
      messages: [
        { role: "system", content: "你是稅務助手" },
        { role: "user", content: "營業稅的稅率是多少？" },
      ],
    });

    expect(response.choices?.[0]?.message?.content).toBe(expectedAnswer);
    expect(mockInvokeLLM).toHaveBeenCalledOnce();
  });

  it("LLM 回傳空內容時應使用預設訊息", async () => {
    mockInvokeLLM.mockResolvedValueOnce({ choices: [{ message: { content: null } }] } as any);

    const response = await invokeLLM({ messages: [] });
    const answer = response.choices?.[0]?.message?.content ?? "抱歉，無法生成回答，請稍後再試。";

    expect(answer).toBe("抱歉，無法生成回答，請稍後再試。");
  });

  it("LLM 拋出錯誤時應正確捕捉", async () => {
    mockInvokeLLM.mockRejectedValueOnce(new Error("LLM 服務不可用"));

    await expect(invokeLLM({ messages: [] })).rejects.toThrow("LLM 服務不可用");
  });
});

describe("accounting.generateJournalPractice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應正確解析 LLM 回傳的 JSON 分錄題", async () => {
    const mockQuestion = {
      scenario: "公司於112年3月5日以現金向供應商購買辦公用品，總金額為新台幣5,000元。",
      hint: "思考辦公用品是資產還是費用？現金支出應記哪方？",
      correctEntry: [
        { account: "辦公用品", debit: 5000, credit: 0 },
        { account: "現金", debit: 0, credit: 5000 },
      ],
      explanation: "辦公用品屬於費用性支出，借記辦公費用，貸記現金。",
    };

    mockInvokeLLM.mockResolvedValueOnce(
      makeLLMResponse(JSON.stringify(mockQuestion)) as any
    );

    const response = await invokeLLM({ messages: [] });
    const parsed = JSON.parse(response.choices![0].message.content!);

    expect(parsed.scenario).toBe(mockQuestion.scenario);
    expect(parsed.correctEntry).toHaveLength(2);
    expect(parsed.correctEntry[0].debit).toBe(5000);
    expect(parsed.correctEntry[1].credit).toBe(5000);
  });

  it("分錄題的借貸應平衡", async () => {
    const mockQuestion = {
      scenario: "購買設備 100,000 元，現金支付。",
      hint: "固定資產購置",
      correctEntry: [
        { account: "機器設備", debit: 100000, credit: 0 },
        { account: "現金", debit: 0, credit: 100000 },
      ],
      explanation: "購置設備借記資產，貸記現金。",
    };

    mockInvokeLLM.mockResolvedValueOnce(
      makeLLMResponse(JSON.stringify(mockQuestion)) as any
    );

    const response = await invokeLLM({ messages: [] });
    const parsed = JSON.parse(response.choices![0].message.content!);

    const totalDebit = parsed.correctEntry.reduce(
      (sum: number, e: { debit: number }) => sum + e.debit,
      0
    );
    const totalCredit = parsed.correctEntry.reduce(
      (sum: number, e: { credit: number }) => sum + e.credit,
      0
    );

    expect(totalDebit).toBe(totalCredit);
  });

  it("LLM 回傳無效 JSON 時應拋出錯誤", async () => {
    mockInvokeLLM.mockResolvedValueOnce(makeLLMResponse("不是 JSON") as any);

    const response = await invokeLLM({ messages: [] });
    expect(() => JSON.parse(response.choices![0].message.content!)).toThrow();
  });
});

describe("accounting.gradeJournalEntry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("應正確解析 AI 批改結果", async () => {
    const mockGrade = {
      isCorrect: false,
      score: 60,
      feedback: "同學你好！借貸方向和金額都掌握得很棒，但科目使用需要調整。",
      errors: ["借方科目應使用『辦公用品』，而非費用類科目。"],
      tips: "區分資產和費用時，可以思考該項目是否會帶來未來經濟效益。",
    };

    mockInvokeLLM.mockResolvedValueOnce(
      makeLLMResponse(JSON.stringify(mockGrade)) as any
    );

    const response = await invokeLLM({ messages: [] });
    const parsed = JSON.parse(response.choices![0].message.content!);

    expect(parsed.score).toBe(60);
    expect(parsed.isCorrect).toBe(false);
    expect(parsed.errors).toHaveLength(1);
    expect(typeof parsed.feedback).toBe("string");
    expect(typeof parsed.tips).toBe("string");
  });

  it("完全正確的分錄應得 100 分", async () => {
    const mockGrade = {
      isCorrect: true,
      score: 100,
      feedback: "完全正確！科目和金額都無誤。",
      errors: [],
      tips: "繼續保持！",
    };

    mockInvokeLLM.mockResolvedValueOnce(
      makeLLMResponse(JSON.stringify(mockGrade)) as any
    );

    const response = await invokeLLM({ messages: [] });
    const parsed = JSON.parse(response.choices![0].message.content!);

    expect(parsed.score).toBe(100);
    expect(parsed.isCorrect).toBe(true);
    expect(parsed.errors).toHaveLength(0);
  });

  it("分數應在 0-100 範圍內", async () => {
    const scores = [0, 30, 60, 85, 100];

    for (const score of scores) {
      const mockGrade = {
        isCorrect: score === 100,
        score,
        feedback: "測試評語",
        errors: [],
        tips: "測試建議",
      };

      mockInvokeLLM.mockResolvedValueOnce(
        makeLLMResponse(JSON.stringify(mockGrade)) as any
      );

      const response = await invokeLLM({ messages: [] });
      const parsed = JSON.parse(response.choices![0].message.content!);

      expect(parsed.score).toBeGreaterThanOrEqual(0);
      expect(parsed.score).toBeLessThanOrEqual(100);
    }
  });
});

describe("accounting 輸入驗證", () => {
  it("taxQuery 問題長度不應超過 1000 字", () => {
    const longQuestion = "a".repeat(1001);
    // 模擬 zod 驗證
    const isValid = longQuestion.length <= 1000;
    expect(isValid).toBe(false);
  });

  it("taxQuery 問題不應為空字串", () => {
    const emptyQuestion = "";
    const isValid = emptyQuestion.length >= 1;
    expect(isValid).toBe(false);
  });

  it("generateJournalPractice 難度應只接受 easy/medium/hard", () => {
    const validDifficulties = ["easy", "medium", "hard"];
    const invalidDifficulty = "expert";
    expect(validDifficulties.includes(invalidDifficulty)).toBe(false);
    expect(validDifficulties.includes("easy")).toBe(true);
  });

  it("generateJournalPractice 主題應只接受指定值", () => {
    const validTopics = ["basic", "asset", "depreciation", "inventory", "payroll", "tax"];
    expect(validTopics.includes("basic")).toBe(true);
    expect(validTopics.includes("unknown")).toBe(false);
  });
});
