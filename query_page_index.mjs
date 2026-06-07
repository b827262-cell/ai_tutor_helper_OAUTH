import mysql from 'mysql2/promise';

const dbUrl = process.env.DATABASE_URL;
const conn = await mysql.createConnection(dbUrl);

// 查詢有 pageIndex 的書本
const [books] = await conn.execute(
  `SELECT id, title, LEFT(page_index, 2000) as sample FROM smart_books WHERE page_index IS NOT NULL AND page_index != '' LIMIT 3`
);

for (const book of books) {
  console.log(`\n=== 書本 ID: ${book.id}, 標題: ${book.title} ===`);
  try {
    const parsed = JSON.parse(book.sample);
    // 顯示前 5 頁的內容
    const pages = Array.isArray(parsed) ? parsed.slice(0, 5) : [];
    for (const p of pages) {
      console.log(`  頁 ${p.page}: [${p.startChar}-${p.endChar}] text前100字: ${(p.text || '').substring(0, 100)}`);
    }
  } catch(e) {
    console.log('  raw sample:', book.sample?.substring(0, 500));
  }
}

// 也查一下章節資料
const [chapters] = await conn.execute(
  `SELECT id, title, parent_chapter_id, start_page, end_page FROM smart_book_chapters WHERE book_id = (SELECT id FROM smart_books WHERE page_index IS NOT NULL AND page_index != '' LIMIT 1) ORDER BY sort_order LIMIT 20`
);
console.log('\n=== 章節資料（前20筆）===');
for (const ch of chapters) {
  const type = ch.parent_chapter_id ? '  節' : '章';
  console.log(`  ${type} [${ch.id}] "${ch.title}" startPage=${ch.start_page} endPage=${ch.end_page}`);
}

await conn.end();
