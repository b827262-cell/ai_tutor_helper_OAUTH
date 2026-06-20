const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  const [rows] = await conn.execute(
    'SELECT id, chapter_number, title, start_page, end_page, parent_chapter_id, is_enabled, sort_order FROM smart_book_chapters WHERE book_id = 720001 ORDER BY start_page, id LIMIT 30'
  );
  rows.forEach(r => console.log(JSON.stringify(r)));
  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
