/**
 * 考題種子資料腳本
 * 用於添加測試用的考試類型、科目和題目
 * 
 * 執行方式：node scripts/seed-exam-data.mjs
 */

import { drizzle } from "drizzle-orm/mysql2";
import { examCategories, examSubjects, examQuestions } from "../drizzle/schema.js";

const db = drizzle(process.env.DATABASE_URL);

async function seedExamData() {
  console.log("開始添加考題種子資料...\n");

  try {
    // 1. 創建考試類型
    console.log("1. 創建考試類型...");
    const [category1] = await db.insert(examCategories).values({
      name: "公務人員高等考試三級考試",
      description: "高考三級，相當於大學畢業程度",
    });
    const [category2] = await db.insert(examCategories).values({
      name: "公務人員普通考試",
      description: "普考，相當於高中職畢業程度",
    });
    const [category3] = await db.insert(examCategories).values({
      name: "公務人員初等考試",
      description: "初等考試，不限學歷",
    });
    console.log("✓ 已創建 3 個考試類型\n");

    // 2. 創建科目
    console.log("2. 創建科目...");
    const [subject1] = await db.insert(examSubjects).values({
      categoryId: category1.insertId,
      name: "民法",
      description: "民法總則、債編、物權、親屬、繼承",
    });
    const [subject2] = await db.insert(examSubjects).values({
      categoryId: category1.insertId,
      name: "行政法",
      description: "行政法總論、行政程序法、行政訴訟法",
    });
    const [subject3] = await db.insert(examSubjects).values({
      categoryId: category1.insertId,
      name: "會計學",
      description: "中級會計學、財務報表分析",
    });
    const [subject4] = await db.insert(examSubjects).values({
      categoryId: category1.insertId,
      name: "憲法",
      description: "憲法本文、增修條文、大法官解釋",
    });
    console.log("✓ 已創建 4 個科目\n");

    // 3. 創建題目
    console.log("3. 創建題目...");
    
    // 民法題目
    await db.insert(examQuestions).values([
      {
        subjectId: subject1.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "medium",
        questionText: "下列何者為民法上的自然人？",
        optionA: "公司",
        optionB: "政府機關",
        optionC: "未成年人",
        optionD: "財團法人",
        correctAnswer: "C",
        explanation: "民法上的自然人是指有生命的個人，包括未成年人。公司、政府機關、財團法人都是法人，不是自然人。",
      },
      {
        subjectId: subject1.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "easy",
        questionText: "民法規定，完全行為能力人的年齡為？",
        optionA: "滿16歲",
        optionB: "滿18歲",
        optionC: "滿20歲",
        optionD: "滿22歲",
        correctAnswer: "C",
        explanation: "根據民法第12條，滿20歲為成年，即為完全行為能力人。",
      },
      {
        subjectId: subject1.insertId,
        year: 115,
        questionType: "multiple_choice",
        difficulty: "hard",
        questionText: "甲向乙借款100萬元，約定年利率20%，此約定之效力為何？",
        optionA: "完全有效",
        optionB: "完全無效",
        optionC: "超過法定利率部分無效",
        optionD: "需經法院核准才有效",
        correctAnswer: "C",
        explanation: "民法第205條規定，約定利率超過週年20%者，債權人對於超過部分之利息，無請求權。因此超過法定利率部分無效。",
      },
    ]);
    console.log("✓ 已創建 3 題民法題目");

    // 行政法題目
    await db.insert(examQuestions).values([
      {
        subjectId: subject2.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "medium",
        questionText: "行政處分之撤銷，原則上應由何機關為之？",
        optionA: "原處分機關",
        optionB: "上級機關",
        optionC: "監察院",
        optionD: "司法院",
        correctAnswer: "A",
        explanation: "行政程序法第117條規定，違法行政處分之撤銷，原則上由原處分機關為之。",
      },
      {
        subjectId: subject2.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "easy",
        questionText: "行政處分之送達，應向何人為之？",
        optionA: "相對人",
        optionB: "利害關係人",
        optionC: "代理人",
        optionD: "以上皆是",
        correctAnswer: "A",
        explanation: "行政程序法第67條規定，送達應向應受送達人為之，即相對人。",
      },
      {
        subjectId: subject2.insertId,
        year: 115,
        questionType: "multiple_choice",
        difficulty: "hard",
        questionText: "行政機關作成限制人民權利之行政處分時，應遵守何種原則？",
        optionA: "比例原則",
        optionB: "信賴保護原則",
        optionC: "平等原則",
        optionD: "以上皆是",
        correctAnswer: "D",
        explanation: "行政機關作成行政處分時，應遵守比例原則、信賴保護原則、平等原則等行政法基本原則。",
      },
    ]);
    console.log("✓ 已創建 3 題行政法題目");

    // 會計學題目
    await db.insert(examQuestions).values([
      {
        subjectId: subject3.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "medium",
        questionText: "下列何者屬於流動資產？",
        optionA: "現金",
        optionB: "應收帳款",
        optionC: "存貨",
        optionD: "以上皆是",
        correctAnswer: "D",
        explanation: "流動資產是指預期在一年內或一個營業週期內變現或耗用的資產，包括現金、應收帳款、存貨等。",
      },
      {
        subjectId: subject3.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "easy",
        questionText: "會計恆等式為？",
        optionA: "資產 = 負債 + 權益",
        optionB: "資產 = 負債 - 權益",
        optionC: "資產 + 負債 = 權益",
        optionD: "資產 - 負債 = 權益",
        correctAnswer: "A",
        explanation: "會計恆等式為：資產 = 負債 + 權益，這是會計學的基本原理。",
      },
      {
        subjectId: subject3.insertId,
        year: 115,
        questionType: "multiple_choice",
        difficulty: "hard",
        questionText: "公司以成本100萬元購入設備，估計耐用年限10年，殘值10萬元，採直線法提列折舊，第一年折舊費用為？",
        optionA: "9萬元",
        optionB: "10萬元",
        optionC: "11萬元",
        optionD: "12萬元",
        correctAnswer: "A",
        explanation: "直線法折舊 = (成本 - 殘值) / 耐用年限 = (100 - 10) / 10 = 9萬元",
      },
    ]);
    console.log("✓ 已創建 3 題會計學題目");

    // 憲法題目
    await db.insert(examQuestions).values([
      {
        subjectId: subject4.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "medium",
        questionText: "我國憲法規定，總統任期為幾年？",
        optionA: "3年",
        optionB: "4年",
        optionC: "5年",
        optionD: "6年",
        correctAnswer: "B",
        explanation: "憲法增修條文第2條規定，總統任期為4年，連選得連任一次。",
      },
      {
        subjectId: subject4.insertId,
        year: 114,
        questionType: "multiple_choice",
        difficulty: "easy",
        questionText: "我國憲法規定，人民有言論自由，此屬於何種權利？",
        optionA: "自由權",
        optionB: "平等權",
        optionC: "受益權",
        optionD: "參政權",
        correctAnswer: "A",
        explanation: "言論自由屬於自由權的一種，憲法第11條規定：人民有言論、講學、著作及出版之自由。",
      },
      {
        subjectId: subject4.insertId,
        year: 115,
        questionType: "multiple_choice",
        difficulty: "hard",
        questionText: "依司法院大法官解釋，下列何者不屬於憲法第8條人身自由之保障範圍？",
        optionA: "身體自由",
        optionB: "行動自由",
        optionC: "居住自由",
        optionD: "財產自由",
        correctAnswer: "D",
        explanation: "憲法第8條保障人身自由，包括身體自由、行動自由、居住自由等，但財產自由屬於憲法第15條財產權之保障範圍。",
      },
    ]);
    console.log("✓ 已創建 3 題憲法題目");

    console.log("\n✅ 種子資料添加完成！");
    console.log("總計：3 個考試類型、4 個科目、12 題題目");
    
  } catch (error) {
    console.error("❌ 添加種子資料失敗：", error);
    process.exit(1);
  }
  
  process.exit(0);
}

// 執行腳本
seedExamData();
