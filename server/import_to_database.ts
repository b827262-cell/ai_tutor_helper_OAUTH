import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { examCategories, examSubjects, examQuestions } from '/home/ubuntu/ai_tutor_helper/drizzle/schema.ts';
import { eq, and } from 'drizzle-orm';
import fs from 'fs';

// 讀取環境變數
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL 環境變數未設定');
  process.exit(1);
}

// 解析資料庫 URL
const dbUrlMatch = DATABASE_URL.match(/mysql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)/);
if (!dbUrlMatch) {
  console.error('❌ 無效的 DATABASE_URL 格式');
  process.exit(1);
}

const [, user, password, host, port, database] = dbUrlMatch;
console.log(`連接資訊: ${host}:${port} / ${database}`);

// 建立資料庫連接
const connection = await mysql.createConnection({
  host,
  port: parseInt(port),
  user,
  password,
  database,
  ssl: {}
  // TiDB Cloud 需要 SSL
});

const db = drizzle(connection);

console.log('✅ 資料庫連接成功\n');

// 讀取解析結果
const resultsPath = '/home/ubuntu/all_parsed_results.json';
const results = JSON.parse(fs.readFileSync(resultsPath, 'utf-8'));

let totalSuccess = 0;
let totalFail = 0;
let totalSkipped = 0;

// 處理每個檔案的結果
for (const result of results) {
  if (!result.questions || result.questions.length === 0) {
    console.log(`⚠️  跳過：${result.file_name} (無題目)`);
    continue;
  }

  console.log(`\n處理：${result.file_name}`);
  console.log(`  年份：${result.year}`);
  console.log(`  科目：${result.subject}`);
  console.log(`  題目數：${result.questions.length}`);

  // 獲取或創建類別
  let categoryId;
  const categoryName = '國家考試'; // 預設類別
  const existingCategory = await db.select().from(examCategories).where(eq(examCategories.name, categoryName)).limit(1);
  
  if (existingCategory.length > 0) {
    categoryId = existingCategory[0].id;
  } else {
    const catInsert = await db.insert(examCategories).values({
      name: categoryName,
      description: '國家考試類別',
      createdAt: new Date()
    });
    categoryId = catInsert[0].insertId;
    console.log(`  已創建類別：${categoryName} (ID: ${categoryId})`);
  }

  // 獲取或創建科目
  let subjectId;
  const existingSubject = await db.select().from(examSubjects).where(eq(examSubjects.name, result.subject)).limit(1);
  
  if (existingSubject.length > 0) {
    subjectId = existingSubject[0].id;
    console.log(`  科目 ID：${subjectId} (已存在)`);
  } else {
    const insertResult = await db.insert(examSubjects).values({
      categoryId,
      name: result.subject,
      description: null,
      createdAt: new Date()
    });
    subjectId = insertResult[0].insertId;
    console.log(`  科目 ID：${subjectId} (新建)`);
  }

  // 匯入題目
  let success = 0;
  let fail = 0;
  let skipped = 0;

  for (const q of result.questions) {
    try {
      // 檢查是否已存在（根據 questionText 的前 100 字元）
      const textPrefix = q.question_text.substring(0, 100);
      const existing = await db.select().from(examQuestions).where(
        and(
          eq(examQuestions.subjectId, subjectId),
          eq(examQuestions.year, result.year)
        )
      ).limit(500); // 取得所有該科目該年度的題目
      
      // 手動檢查是否有相同的題目
      const isDuplicate = existing.some(e => e.questionText.substring(0, 100) === textPrefix);

      if (isDuplicate) {
        skipped++;
        continue;
      }

      // 判斷題型（schema 只有 multiple_choice 和 essay）
      let questionType = 'multiple_choice';

      // 插入題目
      await db.insert(examQuestions).values({
        subjectId,
        year: result.year,
        questionType,
        difficulty: 'medium',
        questionText: q.question_text,
        optionA: q.option_a,
        optionB: q.option_b,
        optionC: q.option_c,
        optionD: q.option_d,
        correctAnswer: q.correct_answer,
        explanation: q.explanation,
        sourceUrl: null,
        source: 'public',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      success++;
    } catch (error) {
      console.error(`  ❌ 題目 ${q.question_number} 匯入失敗：${error.message}`);
      fail++;
    }
  }

  console.log(`  ✅ 成功：${success} 題`);
  console.log(`  ⚠️  跳過：${skipped} 題 (已存在)`);
  console.log(`  ❌ 失敗：${fail} 題`);

  totalSuccess += success;
  totalFail += fail;
  totalSkipped += skipped;
}

console.log(`\n${'='.repeat(60)}`);
console.log(`匯入完成！`);
console.log(`總共成功匯入：${totalSuccess} 題`);
console.log(`總共跳過：${totalSkipped} 題 (已存在)`);
console.log(`總共失敗：${totalFail} 題`);
console.log(`${'='.repeat(60)}\n`);

await connection.end();
