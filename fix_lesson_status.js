const mysql = require('mysql2/promise');

async function main() {
  const url = process.env.DATABASE_URL;
  const conn = await mysql.createConnection(url);

  try {
    // 更新所有在 lesson_points 表中有資料的章節，設 lessonPointsStatus = 'done'
    const [r] = await conn.execute(
      `UPDATE smart_book_chapters sbc 
       INNER JOIN (SELECT DISTINCT chapter_id FROM lesson_points) lp ON sbc.id = lp.chapter_id 
       SET sbc.lesson_points_status = 'done' 
       WHERE sbc.lesson_points_status != 'done'`
    );
    console.log('Updated rows:', r.affectedRows);

    // 驗證 840003 的狀態
    const [cnt] = await conn.execute(
      `SELECT lesson_points_status, COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 840003 GROUP BY lesson_points_status`
    );
    console.log('840003 status after update:', JSON.stringify(cnt));

    // 驗證 840004 的狀態
    const [cnt2] = await conn.execute(
      `SELECT lesson_points_status, COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 840004 GROUP BY lesson_points_status`
    );
    console.log('840004 status after update:', JSON.stringify(cnt2));

  } finally {
    await conn.end();
  }
}

main().catch(console.error);
