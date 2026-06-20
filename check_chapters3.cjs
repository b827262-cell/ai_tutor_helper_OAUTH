const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  const [total] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 720001'
  );
  console.log('總章節數:', total[0].cnt);

  const [top] = await conn.execute(
    'SELECT id, title, start_page FROM smart_book_chapters WHERE book_id = 720001 AND parent_chapter_id IS NULL ORDER BY sort_order, start_page'
  );
  console.log('頂層章節:');
  top.forEach(r => console.log(' ', JSON.stringify(r)));
  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
