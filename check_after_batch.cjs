const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  // 840003 的知識點數量
  const [cnt840003] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 840003');
  console.log('840003 lesson_points count:', cnt840003[0].cnt);
  // 840003 的 lessonPointsStatus 分佈
  const [status840003] = await conn.execute('SELECT lesson_points_status, COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 840003 GROUP BY lesson_points_status');
  console.log('840003 chapter status:', JSON.stringify(status840003));
  // 840004 的知識點數量
  const [cnt840004] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 840004');
  console.log('840004 lesson_points count:', cnt840004[0].cnt);
  // 870002 的知識點數量
  const [cnt870002] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 870002');
  console.log('870002 lesson_points count:', cnt870002[0].cnt);
  // 870002 的 lessonPointsStatus 分佈
  const [status870002] = await conn.execute('SELECT lesson_points_status, COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 870002 GROUP BY lesson_points_status');
  console.log('870002 chapter status:', JSON.stringify(status870002));
  // 最新 5 筆知識點
  const [recent] = await conn.execute('SELECT id, book_id, chapter_id, created_at FROM lesson_points ORDER BY id DESC LIMIT 5');
  console.log('Recent lesson_points:', JSON.stringify(recent));
  await conn.end();
}
main().catch(console.error);
