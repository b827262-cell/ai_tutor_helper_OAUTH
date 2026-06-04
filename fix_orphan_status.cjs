const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  
  // 找出所有 lessonPointsStatus = 'done' 但 lesson_points 表中沒有資料的章節
  // 這些是舊版 batchAutoProcess 遺留的「假 done」狀態
  const [result] = await conn.execute(`
    UPDATE smart_book_chapters sbc
    LEFT JOIN (SELECT DISTINCT chapter_id FROM lesson_points) lp ON sbc.id = lp.chapter_id
    SET sbc.lesson_points_status = 'pending'
    WHERE sbc.lesson_points_status = 'done' AND lp.chapter_id IS NULL
  `);
  console.log('Reset orphan chapters to pending:', result.affectedRows);
  
  // 驗證各書本狀態
  const [books] = await conn.execute(`
    SELECT book_id, lesson_points_status, COUNT(*) as cnt 
    FROM smart_book_chapters 
    WHERE book_id IN (840003, 840004, 870002)
    GROUP BY book_id, lesson_points_status
    ORDER BY book_id, lesson_points_status
  `);
  console.log('Status after fix:', JSON.stringify(books));
  
  await conn.end();
}
main().catch(console.error);
