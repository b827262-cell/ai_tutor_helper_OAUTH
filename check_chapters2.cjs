const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  // 查詢書本 720001 的所有頂層章節
  const [topChapters] = await conn.execute(
    'SELECT id, title, start_page, parent_chapter_id, sort_order FROM smart_book_chapters WHERE book_id = 720001 AND parent_chapter_id IS NULL ORDER BY sort_order, start_page'
  );
  console.log('=== 頂層章節 ===');
  topChapters.forEach(r => console.log(JSON.stringify(r)));
  
  // 查詢總章節數
  const [total] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 720001'
  );
  console.log('\n=== 總章節數 ===', total[0].cnt);
  
  // 查詢 1890xxx 系列的知識點數量
  const [lpCount] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 720001 AND chapter_id >= 1890000'
  );
  console.log('=== 1890xxx 系列知識點數 ===', lpCount[0].cnt);
  
  // 查詢 1050xxx 系列的知識點數量
  const [lpCount2] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 720001 AND chapter_id < 1890000'
  );
  console.log('=== 1050xxx 系列知識點數 ===', lpCount2[0].cnt);
  
  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
