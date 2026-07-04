import { getDb } from './server/db.ts';
import { smartBookChapters, smartBooks } from './drizzle/schema.ts';
import { eq } from 'drizzle-orm';

const db = await getDb();

// 找書本（透明的刑法解題書1）
const books = await db.select({ id: smartBooks.id, title: smartBooks.title, totalPages: smartBooks.totalPages }).from(smartBooks).limit(50);
console.log('=== 書本列表 ===');
for (const b of books) {
  console.log(`  id=${b.id} title="${b.title}" totalPages=${b.totalPages}`);
}

// 查詢「透明的刑法解題書」
const targetBook = books.find(b => b.title.includes('透明的刑法解題書1')) || books.find(b => b.title.includes('透明')) || books[0];
const bookId = targetBook?.id;
if (!bookId) { console.log('No books found'); process.exit(0); }

const chapters = await db.select({
  id: smartBookChapters.id,
  title: smartBookChapters.title,
  parentId: smartBookChapters.parentChapterId,
  startPage: smartBookChapters.startPage,
  endPage: smartBookChapters.endPage,
  sortOrder: smartBookChapters.sortOrder,
}).from(smartBookChapters).where(eq(smartBookChapters.bookId, bookId));

const parents = chapters.filter(c => c.parentId === null);
console.log(`\n=== 書本 id=${bookId} 章節 (${chapters.length} 個) ===`);
// 找主题1刑法ABC
const topic1 = chapters.find(c => c.title.includes('主题1') || c.title.includes('刑法ABC'));
console.log('\n=== 主题1 ===', topic1);
if (topic1) {
  const subtopics = chapters.filter(c => c.parentId === topic1.id);
  console.log('主题1底下的節 (' + subtopics.length + '個):');
  for (const s of subtopics) {
    console.log(`  id=${s.id} "${s.title}" start=${s.startPage} end=${s.endPage}`);
    // 查看第三層
    const subsubs = chapters.filter(c => c.parentId === s.id);
    for (const ss of subsubs.slice(0, 5)) {
      console.log(`    id=${ss.id} "${ss.title}" start=${ss.startPage} end=${ss.endPage}`);
    }
  }
}

for (const p of parents.slice(0, 5)) {
  console.log(`  父章 id=${p.id} "${p.title}" start=${p.startPage} end=${p.endPage}`);
  const subs = chapters.filter(c => c.parentId === p.id).slice(0, 8);
  for (const s of subs) {
    console.log(`    節 id=${s.id} "${s.title}" start=${s.startPage} end=${s.endPage}`);
  }
}

process.exit(0);
