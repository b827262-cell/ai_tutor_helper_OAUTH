// export_chapters.mjs
// 匯出 bookId=720001 的章節資料為 Excel + CSV
import { createConnection } from 'mysql2/promise';
import { writeFileSync } from 'fs';
import { dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// 讀取 DATABASE_URL
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL not set in environment');

// 解析 MySQL URL: mysql://user:pass@host:port/db
const urlMatch = DATABASE_URL.match(/mysql:\/\/([^:]+):([^@]+)@([^:\/]+):?(\d+)?\/([^?]+)/);
if (!urlMatch) throw new Error('Cannot parse DATABASE_URL: ' + DATABASE_URL.substring(0, 50));

const [, user, password, host, port, database] = urlMatch;

const BOOK_ID = 720001;

async function main() {
  const conn = await createConnection({
    host,
    port: port ? parseInt(port) : 3306,
    user,
    password,
    database,
    ssl: { rejectUnauthorized: false },
  });

  // 查詢書本資訊
  const [bookRows] = await conn.execute(
    'SELECT id, title, total_pages FROM smart_books WHERE id = ?',
    [BOOK_ID]
  );
  const book = bookRows[0];
  if (!book) throw new Error(`Book ${BOOK_ID} not found`);
  console.log(`Book: ${book.title} (${book.total_pages} pages)`);

  // 查詢章節資料
  const [chapterRows] = await conn.execute(
    `SELECT 
      id, book_id, parent_chapter_id, 
      sort_order, title, start_page, end_page, toc_code
    FROM smart_book_chapters 
    WHERE book_id = ?
    ORDER BY sort_order ASC, start_page ASC`,
    [BOOK_ID]
  );

  await conn.end();

  console.log(`Found ${chapterRows.length} chapters`);

  // 建立 id -> chapter 的 map，用來推算 level
  const chapterMap = new Map();
  for (const ch of chapterRows) chapterMap.set(ch.id, ch);

  function getLevel(ch) {
    let level = 1;
    let cur = ch;
    while (cur.parent_chapter_id) {
      const parent = chapterMap.get(cur.parent_chapter_id);
      if (!parent) break;
      level++;
      cur = parent;
    }
    return level;
  }

  // 建立資料列
  const rows = chapterRows.map(ch => ({
    bookId: ch.book_id,
    bookTitle: book.title,
    chapterId: ch.id,
    parentChapterId: ch.parent_chapter_id ?? '',
    level: getLevel(ch),
    sortOrder: ch.sort_order ?? '',
    chapterTitle: ch.title ?? '',
    startPage: ch.start_page ?? '',
    endPage: ch.end_page ?? '',
    tocText: ch.toc_code ?? '',
  }));

  // 輸出 CSV
  const headers = ['bookId','bookTitle','chapterId','parentChapterId','level','sortOrder','chapterTitle','startPage','endPage','tocText'];
  const csvLines = [
    headers.join(','),
    ...rows.map(r => headers.map(h => {
      const val = String(r[h] ?? '');
      // CSV escape: wrap in quotes if contains comma, newline, or quote
      if (val.includes(',') || val.includes('\n') || val.includes('"')) {
        return '"' + val.replace(/"/g, '""') + '"';
      }
      return val;
    }).join(','))
  ];
  const csvContent = csvLines.join('\n');
  const csvPath = `/home/ubuntu/book_720001_chapters.csv`;
  writeFileSync(csvPath, '\uFEFF' + csvContent, 'utf8'); // BOM for Excel compatibility
  console.log(`CSV saved: ${csvPath}`);

  // 輸出 JSON (for Excel generation)
  const jsonPath = `/home/ubuntu/book_720001_chapters.json`;
  writeFileSync(jsonPath, JSON.stringify({ book, rows }, null, 2), 'utf8');
  console.log(`JSON saved: ${jsonPath}`);
}

main().catch(e => { console.error(e); process.exit(1); });
