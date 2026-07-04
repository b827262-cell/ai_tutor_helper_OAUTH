import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { knowledgeBasePdfs, examQuestions } from './drizzle/schema.ts';
import { eq, sql, and, desc } from 'drizzle-orm';

const connection = await mysql.createConnection(process.env.DATABASE_URL);
const db = drizzle(connection);

// 查詢最近創建的 PDF 記錄
const pdfs = await db
  .select()
  .from(knowledgeBasePdfs)
  .where(sql`${knowledgeBasePdfs.createdAt} > '2026-02-06 00:00:00'`)
  .orderBy(desc(knowledgeBasePdfs.createdAt))
  .limit(10);

console.log('\n=== 最近創建的 PDF 記錄 ===');
for (const pdf of pdfs) {
  // 查詢對應的題目數
  const [result] = await db
    .select({ count: sql`count(*)` })
    .from(examQuestions)
    .where(eq(examQuestions.pdfId, pdf.id));
  
  console.log(`\nID: ${pdf.id}`);
  console.log(`標題: ${pdf.title}`);
  console.log(`分類: ${pdf.category}`);
  console.log(`題目數: ${result.count}`);
  console.log(`創建時間: ${pdf.createdAt}`);
}

await connection.end();
