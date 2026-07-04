const mysql = require("mysql2/promise");
const url = process.env.DATABASE_URL;
if (!url) { console.error("No DATABASE_URL"); process.exit(1); }

async function main() {
  const conn = await mysql.createConnection(url);
  
  // 取得書本 720001 的所有頂層章節，依 startPage 排序
  const [topChapters] = await conn.execute(
    `SELECT id, title, start_page, sort_order FROM smart_book_chapters 
     WHERE book_id = 720001 AND parent_chapter_id IS NULL
     ORDER BY start_page ASC`
  );
  
  console.log("=== 頂層章節（依 startPage 排序後的新 sortOrder）===");
  let newSortOrder = 0;
  for (const ch of topChapters) {
    console.log(`  sortOrder: ${ch.sort_order} → ${newSortOrder} | startPage=${ch.start_page} | ${ch.title}`);
    await conn.execute(
      `UPDATE smart_book_chapters SET sort_order = ? WHERE id = ?`,
      [newSortOrder, ch.id]
    );
    
    // 取得此章節的子節，依 startPage 排序
    const [subChapters] = await conn.execute(
      `SELECT id, title, start_page, sort_order FROM smart_book_chapters 
       WHERE book_id = 720001 AND parent_chapter_id = ?
       ORDER BY start_page ASC`,
      [ch.id]
    );
    
    let subSortOrder = 0;
    for (const sub of subChapters) {
      await conn.execute(
        `UPDATE smart_book_chapters SET sort_order = ? WHERE id = ?`,
        [subSortOrder, sub.id]
      );
      subSortOrder++;
    }
    
    newSortOrder++;
  }
  
  console.log("\n✅ sortOrder 修正完成！");
  
  // 驗證結果
  const [result] = await conn.execute(
    `SELECT title, start_page, sort_order FROM smart_book_chapters 
     WHERE book_id = 720001 AND parent_chapter_id IS NULL
     ORDER BY sort_order ASC`
  );
  console.log("\n=== 修正後的頂層章節順序 ===");
  for (const r of result) {
    console.log(`  sortOrder=${r.sort_order} | startPage=${r.start_page} | ${r.title}`);
  }
  
  await conn.end();
}
main().catch(console.error);
