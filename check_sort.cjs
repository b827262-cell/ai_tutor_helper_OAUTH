const mysql = require("mysql2/promise");
const url = process.env.DATABASE_URL;
if (!url) { console.error("No DATABASE_URL"); process.exit(1); }

async function main() {
  const conn = await mysql.createConnection(url);
  const [rows] = await conn.execute(
    `SELECT id, title, chapter_number, start_page, sort_order, parent_chapter_id 
     FROM smart_book_chapters 
     WHERE book_id = 720001 AND parent_chapter_id IS NULL
     ORDER BY sort_order ASC`
  );
  console.log("=== 頂層章節（依 sort_order 排序）===");
  for (const r of rows) {
    console.log(`sortOrder=${r.sort_order} | chapterNumber=${r.chapter_number} | startPage=${r.start_page} | title=${r.title}`);
  }
  await conn.end();
}
main().catch(console.error);
