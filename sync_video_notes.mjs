import mysql from 'mysql2/promise';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const db = await mysql.createConnection(process.env.DATABASE_URL);

console.log('Connected to database');

// 查詢所有 saved_qa，JOIN 找到對應 bookId
const [rows] = await db.execute(`
  SELECT 
    sq.id,
    sq.user_id,
    sq.unit_title,
    sq.video_time_sec,
    sq.question_text,
    sq.ai_answer,
    sq.screenshot_url,
    sq.created_at,
    tsb.smart_book_id
  FROM saved_qa sq
  INNER JOIN video_units vu ON sq.unit_id = vu.id
  INNER JOIN tutor_subject_video_courses tsvc ON vu.course_id = tsvc.video_course_id
  INNER JOIN tutor_subject_books tsb ON tsvc.subject_id = tsb.subject_id
`);

console.log(`Found ${rows.length} saved_qa records`);

let inserted = 0;
let skipped = 0;

for (const row of rows) {
  // 檢查是否已存在
  const [existing] = await db.execute(
    `SELECT id FROM smart_book_saved_messages WHERE user_id = ? AND folder_name = '智能影音' AND question = ? AND book_id = ? LIMIT 1`,
    [row.user_id, row.question_text, row.smart_book_id]
  );

  if (existing.length > 0) {
    skipped++;
    continue;
  }

  // 建立標題
  const mins = String(Math.floor(row.video_time_sec / 60)).padStart(2, '0');
  const secs = String(row.video_time_sec % 60).padStart(2, '0');
  const title = `[${mins}:${secs}] ${(row.unit_title || '影片問答').substring(0, 40)}`;

  // 建立內容
  let content = '';
  if (row.screenshot_url) {
    content += `![截圖](${row.screenshot_url})\n\n`;
  }
  content += `**問：** ${row.question_text}\n\n**答：** ${row.ai_answer}`;
  // 截斷避免超過 text 欄位限制
  if (content.length > 60000) content = content.substring(0, 60000);

  await db.execute(
    `INSERT INTO smart_book_saved_messages (book_id, user_id, title, content, question, folder_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, '智能影音', ?, NOW())`,
    [row.smart_book_id, row.user_id, title, content, row.question_text, row.created_at]
  );
  inserted++;
}

console.log(`Done: inserted=${inserted}, skipped=${skipped}`);
await db.end();
