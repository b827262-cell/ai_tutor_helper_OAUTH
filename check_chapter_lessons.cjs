const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  // 查看 870001 章節的 lessonPoints 欄位
  const [chapters] = await conn.execute(
    "SELECT id, title, lesson_points_status, lesson_points FROM smart_book_chapters WHERE book_id = 870001 AND lesson_points IS NOT NULL AND lesson_points != '' AND lesson_points != 'null' LIMIT 5"
  );
  console.log('870001 chapters with lessonPoints:', chapters.length);
  if (chapters.length > 0) {
    const ch = chapters[0];
    const lp = typeof ch.lesson_points === 'string' ? JSON.parse(ch.lesson_points) : ch.lesson_points;
    console.log('Sample chapter:', ch.id, ch.title?.slice(0, 30));
    console.log('lessonPoints type:', typeof lp, Array.isArray(lp) ? 'array' : 'object');
    console.log('lessonPoints sample:', JSON.stringify(lp)?.slice(0, 500));
  }
  // 查看有 lessonPoints 的章節數量
  const [cnt] = await conn.execute(
    "SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 870001 AND lesson_points IS NOT NULL AND lesson_points != '' AND lesson_points != 'null'"
  );
  console.log('870001 chapters with lessonPoints:', cnt[0].cnt);
  // 查看 lesson_points 表的欄位
  const [cols] = await conn.execute('DESCRIBE lesson_points');
  console.log('lesson_points columns:', cols.map(c => c.Field).join(', '));
  await conn.end();
}
main().catch(console.error);
