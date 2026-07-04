import * as db from "./db";

/**
 * 手動創建 115 年公務人員初等考試的考卷
 */
async function createExamsFor115() {
  console.log("開始創建 115 年公務人員初等考試的考卷...");

  // 1. 查詢所有 115 年公務人員初等考試的 PDF
  const allPdfs = await db.getKnowledgeBasePdfs({ type: "exam" });
  const target115Pdfs = allPdfs.filter(pdf => 
    pdf.title.includes("115年公務人員初等考試")
  );

  console.log(`找到 ${target115Pdfs.length} 個 PDF`);

  for (const pdf of target115Pdfs) {
    console.log(`\n處理 PDF: ${pdf.title} (ID: ${pdf.id})`);

    // 2. 獲取該 PDF 的所有已審核題目
    const questions = await db.getQuestionsByPdfId(pdf.id);
    const approvedQuestions = questions.filter(q => q.status === "approved");

    if (approvedQuestions.length === 0) {
      console.log(`  ⚠️  沒有已審核的題目，跳過`);
      continue;
    }

    console.log(`  找到 ${approvedQuestions.length} 個已審核題目`);

    // 3. 簡化考卷標題
    const simplifiedTitle = simplifyExamTitle(pdf.title);
    console.log(`  簡化標題: ${simplifiedTitle}`);

    // 4. 檢查是否已經存在考卷
    const existingExams = await db.getPracticeExams();
    const existingExam = existingExams.find(exam => 
      exam.title === simplifiedTitle || exam.title === pdf.title
    );

    if (existingExam) {
      console.log(`  ✓ 考卷已存在 (ID: ${existingExam.id})`);
      continue;
    }

    // 5. 創建考卷
    const examData = {
      title: simplifiedTitle,
      subject: extractSubject(pdf.title),
      totalQuestions: approvedQuestions.length,
      status: "published" as const,
    };

    const newExamId = await db.createPracticeExam(examData);
    console.log(`  ✓ 考卷已創建 (ID: ${newExamId})`);

    // 6. 關聯題目到考卷
    for (let i = 0; i < approvedQuestions.length; i++) {
      await db.addQuestionToPracticeExam({
        practiceExamId: newExamId,
        questionId: approvedQuestions[i].id,
        questionNumber: i + 1,
        score: 1,
      });
    }
    console.log(`  ✓ 已關聯 ${approvedQuestions.length} 個題目`);
  }

  console.log("\n✅ 所有考卷創建完成！");
}

/**
 * 簡化考卷標題
 * 例如：「115年公務人員初等考試 - 稅務法規大意」→「115 年初等考試 - 稅務法規大意」
 */
function simplifyExamTitle(title: string): string {
  // 移除「公務人員」
  let simplified = title.replace(/公務人員/g, "");
  
  // 移除多餘的空格
  simplified = simplified.replace(/\s+/g, " ").trim();
  
  // 確保年份後面有空格
  simplified = simplified.replace(/(\d+年)([^\s])/g, "$1 $2");
  
  return simplified;
}

/**
 * 從標題中提取科目
 * 例如：「115年公務人員初等考試 - 稅務法規大意」→「稅務法規大意」
 */
function extractSubject(title: string): string {
  // 提取「-」後面的部分
  const parts = title.split("-");
  if (parts.length > 1) {
    return parts[parts.length - 1].trim();
  }
  
  // 如果沒有「-」，嘗試提取最後一個「考試」後面的部分
  const match = title.match(/考試\s*(.+)$/);
  if (match) {
    return match[1].trim();
  }
  
  return "未分類";
}

// 執行腳本
createExamsFor115()
  .then(() => {
    console.log("\n腳本執行完成");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n❌ 腳本執行失敗:", error);
    process.exit(1);
  });
