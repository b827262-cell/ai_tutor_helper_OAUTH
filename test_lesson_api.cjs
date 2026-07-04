const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  // 模擬 lessonPointsAdmin.list 的查詢（bookId=840003, chapterId=undefined）
  const [points] = await conn.execute(
    'SELECT id, book_id, chapter_id, explanation, options FROM lesson_points WHERE book_id = 840003 ORDER BY chapter_id, sort_order LIMIT 5'
  );
  console.log('840003 points count query:', points.length);
  for (const p of points) {
    console.log('id:', p.id, 'chapter_id:', p.chapter_id, 'options type:', typeof p.options, 'options value:', JSON.stringify(p.options).slice(0, 80));
  }
  // 確認 options 欄位是否是 JSON 字串還是已解析的物件
  const [raw] = await conn.execute(
    'SELECT id, options FROM lesson_points WHERE book_id = 840003 LIMIT 3'
  );
  for (const r of raw) {
    console.log('raw options:', typeof r.options, JSON.stringify(r.options).slice(0, 100));
  }
  await conn.end();
}
main().catch(console.error);
