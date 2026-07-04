const mysql = require('/home/ubuntu/ai_tutor_helper/node_modules/.pnpm/mysql2@3.15.1/node_modules/mysql2/promise.js');

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  const bookId = 330001;
  const [books] = await conn.execute('SELECT id, title, page_index, extracted_text FROM smart_books WHERE id = ?', [bookId]);
  const book = books[0];
  if (!book) { console.log('Book not found'); process.exit(1); }

  const piRaw = book.page_index;
  const piStr = Buffer.isBuffer(piRaw) ? piRaw.toString('utf8') : (typeof piRaw === 'string' ? piRaw : JSON.stringify(piRaw));
  const pageIndex = JSON.parse(piStr || '[]');
  console.log('Total pages in index:', pageIndex.length);

  // 取前3頁文字
  const tocPages = pageIndex.filter(p => p.page <= 3);
  const etRaw = book.extracted_text;
  const extractedText = Buffer.isBuffer(etRaw) ? etRaw.toString('utf8') : (etRaw || '');
  const tocText = tocPages.map(p => extractedText.slice(p.startChar, p.endChar)).join('\n');
  console.log('TOC text length:', tocText.length);
  console.log('TOC text (first 4000 chars):');
  console.log(tocText.slice(0, 4000));

  // 找資料庫管理章節的頁碼範圍 (97-103)
  const chapterPages = pageIndex.filter(p => p.page >= 97 && p.page <= 103);
  console.log('\nChapter pages (97-103) count:', chapterPages.length);
  if (chapterPages.length > 0) {
    const startChar = chapterPages[0].startChar;
    const endChar = chapterPages[chapterPages.length - 1].endChar;
    const chapterText = extractedText.slice(startChar, endChar);
    console.log('\nChapter text (資料庫管理, first 2000 chars):');
    console.log(chapterText.slice(0, 2000));
  }

  await conn.end();
}
main().catch(console.error);
