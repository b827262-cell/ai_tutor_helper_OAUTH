const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  // 先查詢數量確認
  const [before] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 720001'
  );
  console.log('刪除前章節數:', before[0].cnt);

  // 刪除所有章節（子節會因為 parent_chapter_id 外鍵一起被刪，或先刪子節再刪主章節）
  // 先刪子節（有 parent_chapter_id 的）
  const [r1] = await conn.execute(
    'DELETE FROM smart_book_chapters WHERE book_id = 720001 AND parent_chapter_id IS NOT NULL'
  );
  console.log('刪除子節數:', r1.affectedRows);

  // 再刪主章節
  const [r2] = await conn.execute(
    'DELETE FROM smart_book_chapters WHERE book_id = 720001 AND parent_chapter_id IS NULL'
  );
  console.log('刪除主章節數:', r2.affectedRows);

  const [after] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM smart_book_chapters WHERE book_id = 720001'
  );
  console.log('刪除後章節數:', after[0].cnt);

  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
