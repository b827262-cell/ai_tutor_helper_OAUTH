/**
 * 題目解析功能測試
 */

import { describe, it, expect } from "vitest";
import { parseQuestionsFromText, parseAnswersFromText, mergeQuestionsWithAnswers } from "./questionParser";

describe("questionParser", () => {
  describe("parseQuestionsFromText", () => {
    it("應該能解析單選題", async () => {
      const text = `
1. 下列何者為正確的敘述？
A. 地球是平的
B. 地球是圓的
C. 地球是方的
D. 地球是三角形的

答案：B
      `;

      const result = await parseQuestionsFromText(text);
      
      expect(result.success).toBe(true);
      expect(result.questions.length).toBeGreaterThan(0);
      
      if (result.questions.length > 0) {
        const q = result.questions[0];
        expect(q.questionNumber).toBe(1);
        expect(q.questionType).toBe("single_choice");
        expect(q.content).toContain("下列何者為正確的敘述");
        expect(q.options).toBeDefined();
        expect(q.options?.length).toBe(4);
        expect(q.answer).toBe("B");
      }
    }, 60000);

    it("應該能識別題組結構", async () => {
      const text = `
閱讀測驗：請閱讀以下文章，並回答問題。

文章內容：
台灣是一個美麗的島嶼，位於東亞地區。台灣有豐富的自然資源和多元的文化。

21. 台灣位於哪個地區？
A. 東亞
B. 東南亞
C. 南亞
D. 西亞

22. 台灣有什麼特色？
A. 豐富的自然資源
B. 多元的文化
C. 以上皆是
D. 以上皆非
      `;

      const result = await parseQuestionsFromText(text);
      
      expect(result.success).toBe(true);
      expect(result.questions.length).toBeGreaterThan(0);
      
      // 檢查是否識別為題組
      const groupQuestion = result.questions.find(q => q.isGroupQuestion);
      if (groupQuestion) {
        expect(groupQuestion.groupStem).toContain("台灣是一個美麗的島嶼");
        expect(groupQuestion.subQuestions).toBeDefined();
        expect(groupQuestion.subQuestions!.length).toBeGreaterThanOrEqual(2);
      }
    }, 60000);

    it("應該能處理中英文混合試卷", async () => {
      const text = `
一、中文部分（第 1-25 題）

1. 下列何者正確？
A. 選項A
B. 選項B
C. 選項C
D. 選項D

2. 下列何者錯誤？
A. 選項A
B. 選項B
C. 選項C
D. 選項D

二、英文部分（第 26-50 題）

26. Which of the following is correct?
A. Option A
B. Option B
C. Option C
D. Option D

27. Which of the following is incorrect?
A. Option A
B. Option B
C. Option C
D. Option D
      `;

      const result = await parseQuestionsFromText(text);
      
      expect(result.success).toBe(true);
      expect(result.totalQuestions).toBeGreaterThanOrEqual(4);
      
      // 檢查題號延續
      const questionNumbers = result.questions.map(q => q.questionNumber);
      expect(questionNumbers).toContain(1);
      expect(questionNumbers).toContain(2);
      expect(questionNumbers).toContain(26);
      expect(questionNumbers).toContain(27);
    }, 60000);

    it("應該能識別圖片相關題目", async () => {
      const text = `
1. 如下圖所示，請問圖中的三角形面積為何？
A. 10
B. 20
C. 30
D. 40

2. 參考下圖的電路圖，請問總電阻為何？
A. 5Ω
B. 10Ω
C. 15Ω
D. 20Ω
      `;

      const result = await parseQuestionsFromText(text);
      
      expect(result.success).toBe(true);
      expect(result.questions.length).toBeGreaterThanOrEqual(2);
      
      // 檢查是否識別為有圖片的題目
      const questionsWithImages = result.questions.filter(q => q.hasImage);
      expect(questionsWithImages.length).toBeGreaterThanOrEqual(2);
      
      if (questionsWithImages.length > 0) {
        expect(questionsWithImages[0].imageDescription).toBeDefined();
      }
    }, 60000);
  });

  describe("parseAnswersFromText", () => {
    it("應該能解析答案文字", async () => {
      const text = `
參考答案：
1. B
2. A
3. C
4. D
5. B
      `;

      const result = await parseAnswersFromText(text);
      
      expect(result[1]).toBe("B");
      expect(result[2]).toBe("A");
      expect(result[3]).toBe("C");
      expect(result[4]).toBe("D");
      expect(result[5]).toBe("B");
    }, 30000);
  });

  describe("mergeQuestionsWithAnswers", () => {
    it("應該能合併題目和答案", () => {
      const questions = [
        {
          questionNumber: 1,
          questionType: "single_choice" as const,
          content: "題目1",
          options: [
            { label: "A", content: "選項A" },
            { label: "B", content: "選項B" },
          ],
        },
        {
          questionNumber: 2,
          questionType: "single_choice" as const,
          content: "題目2",
          options: [
            { label: "A", content: "選項A" },
            { label: "B", content: "選項B" },
          ],
        },
      ];

      const answers = {
        1: "A",
        2: "B",
      };

      const merged = mergeQuestionsWithAnswers(questions, answers);
      
      expect(merged[0].answer).toBe("A");
      expect(merged[1].answer).toBe("B");
    });

    it("應該能處理題組的答案合併", () => {
      const questions = [
        {
          questionNumber: 1,
          questionType: "single_choice" as const,
          content: "題組",
          isGroupQuestion: true,
          groupStem: "共用題幹",
          subQuestions: [
            {
              questionNumber: 1,
              questionType: "single_choice" as const,
              content: "子題1",
              options: [
                { label: "A", content: "選項A" },
                { label: "B", content: "選項B" },
              ],
            },
            {
              questionNumber: 2,
              questionType: "single_choice" as const,
              content: "子題2",
              options: [
                { label: "A", content: "選項A" },
                { label: "B", content: "選項B" },
              ],
            },
          ],
        },
      ];

      const answers = {
        1: "A",
        2: "B",
      };

      const merged = mergeQuestionsWithAnswers(questions, answers);
      
      expect(merged[0].isGroupQuestion).toBe(true);
      expect(merged[0].subQuestions![0].answer).toBe("A");
      expect(merged[0].subQuestions![1].answer).toBe("B");
    });
  });
});
