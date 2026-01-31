import { createConnection } from 'mysql2/promise';
import { extractHighPointFields } from './server/textExtractor.ts';

const connection = await createConnection({
  host: process.env.DATABASE_HOST || 'gateway01.us-west-2.prod.aws.tidbcloud.com',
  port: process.env.DATABASE_PORT || 4000,
  user: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
  ssl: { rejectUnauthorized: true }
});

console.log('✅ 資料庫連接成功');

// 查詢最新上傳的 PDF
const [pdfs] = await connection.execute(`
  SELECT id, title, extractedContent 
  FROM knowledge_base_pdfs 
  WHERE title LIKE '%114高點%' OR title LIKE '%地方政府與政治%'
  ORDER BY createdAt DESC 
  LIMIT 1
`);

if (pdfs.length === 0) {
  console.log('❌ 未找到高點考古題 PDF');
  process.exit(1);
}

const pdf = pdfs[0];
console.log(`\n📄 找到 PDF: ${pdf.title}`);
console.log(`📝 extractedContent 長度: ${pdf.extractedContent.length} 字元`);
console.log(`📝 extractedContent 前 500 字元:\n${pdf.extractedContent.substring(0, 500)}\n`);

// 測試提取題號「一」
console.log('='.repeat(80));
console.log('測試提取題號「一」');
console.log('='.repeat(80));

const result = extractHighPointFields(pdf.extractedContent, '一');

console.log(`\n✅ 試題評析長度: ${result.questionAnalysis.length} 字元`);
if (result.questionAnalysis) {
  console.log(`試題評析內容:\n${result.questionAnalysis.substring(0, 200)}...\n`);
}

console.log(`✅ 考點命中長度: ${result.keyPoints.length} 字元`);
if (result.keyPoints) {
  console.log(`考點命中內容:\n${result.keyPoints.substring(0, 200)}...\n`);
}

console.log(`✅ 參考答案長度: ${result.explanation.length} 字元`);
if (result.explanation) {
  console.log(`參考答案內容:\n${result.explanation.substring(0, 200)}...\n`);
}

await connection.end();
console.log('\n✅ 測試完成');
