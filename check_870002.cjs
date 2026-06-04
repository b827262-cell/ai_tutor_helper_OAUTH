const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  const [cnt] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 870002');
  console.log('870002 lesson_points count:', cnt[0].cnt);
  const [chaps] = await conn.execute('SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 870002');
  console.log('870002 chapters count:', chaps[0].cnt);
  const [status] = await conn.execute('SELECT lesson_points_status, COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 870002 GROUP BY lesson_points_status');
  console.log('870002 lessonPointsStatus:', JSON.stringify(status));
  // 查詢 870002 是否存在
  const [book] = await conn.execute('SELECT id, title, processing_status FROM smart_books WHERE id = 870002');
  console.log('870002 book:', JSON.stringify(book));
  await conn.end();
}
main().catch(console.error);
