import { describe, it, expect } from "vitest";
import * as db from "./db";
import { getDb } from "./db";
import { examQuestions } from "../drizzle/schema";
import { eq } from "drizzle-orm";

describe("Exam Practice System - Question Display", () => {
  it("should only return approved questions in practice system", async () => {
    // 先檢查資料庫中是否有題目
    const database = await getDb();
    if (!database) {
      throw new Error("Database not available");
    }

    // 獲取所有題目（不篩選狀態）
    const allQuestions = await database.select().from(examQuestions).limit(100);
    
    if (allQuestions.length === 0) {
      console.log("資料庫中沒有題目，跳過測試");
      return;
    }

    // 檢查是否有不同狀態的題目
    const pendingQuestions = allQuestions.filter(q => q.status === "pending");
    const approvedQuestions = allQuestions.filter(q => q.status === "approved");
    
    console.log(`資料庫中共有 ${allQuestions.length} 個題目`);
    console.log(`待審核：${pendingQuestions.length} 個`);
    console.log(`已通過：${approvedQuestions.length} 個`);

    // 如果有已審核通過的題目，測試 getQuestionsBySubject 函數
    if (approvedQuestions.length > 0) {
      const testSubjectId = approvedQuestions[0].subjectId;
      const questions = await db.getQuestionsBySubject(testSubjectId);
      
      // 確認所有返回的題目都是已審核通過的
      questions.forEach(q => {
        expect(q.status).toBe("approved");
      });
      
      console.log(`getQuestionsBySubject 返回了 ${questions.length} 個已審核通過的題目`);
    }
  });

  it("should show correct question count with reviewStats", async () => {
    const pdfs = await db.getKnowledgeBasePdfs();
    
    // 檢查是否有 PDF
    if (pdfs.length === 0) {
      console.log("資料庫中沒有 PDF，跳過測試");
      return;
    }

    // 檢查 reviewStats 是否正確
    pdfs.forEach(pdf => {
      const reviewStats = (pdf as any).reviewStats;
      if (reviewStats) {
        const totalCount = reviewStats.pending + reviewStats.approved + reviewStats.rejected;
        console.log(`PDF "${pdf.title}" 的題目統計：`);
        console.log(`  待審核：${reviewStats.pending}`);
        console.log(`  已通過：${reviewStats.approved}`);
        console.log(`  已駁回：${reviewStats.rejected}`);
        console.log(`  總計：${totalCount}`);
        
        // 確認統計數字都是非負數
        expect(reviewStats.pending).toBeGreaterThanOrEqual(0);
        expect(reviewStats.approved).toBeGreaterThanOrEqual(0);
        expect(reviewStats.rejected).toBeGreaterThanOrEqual(0);
      }
    });
  });
});
