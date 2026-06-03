import { createConnection } from 'mysql2/promise';
import * as dotenv from 'dotenv';
dotenv.config();

const db = await createConnection(process.env.DATABASE_URL);

// 查詢含有圓圈符號的題目
const [rows] = await db.execute(
  `SELECT id, SUBSTR(model_answer, 1, 500) as snippet FROM smart_solve_questions 
   WHERE id IN (30011, 150987) LIMIT 2`
);

for (const row of rows) {
  console.log('=== ID:', row.id, '===');
  const text = row.snippet || '';
  // 找出所有非 ASCII、非常見中文的特殊字元
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // 只顯示可疑的特殊符號（非 ASCII 且非常見中文範圍）
    if (code > 127 && !(code >= 0x4E00 && code <= 0x9FFF) && 
        !(code >= 0x3000 && code <= 0x303F) &&
        !(code >= 0xFF00 && code <= 0xFFEF) &&
        code !== 0x0A && code !== 0x0D) {
      const char = text[i];
      console.log(`  位置 ${i}: U+${code.toString(16).toUpperCase().padStart(4,'0')} = "${char}"`);
    }
  }
}

await db.end();
