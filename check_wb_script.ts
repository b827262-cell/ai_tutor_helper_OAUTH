import { getDb } from './server/db';
import { practiceWrongBook } from './drizzle/schema';

async function main() {
  const db = await getDb();
  if (!db) { console.log("no db"); process.exit(1); }

  const rows = await db.select({
    id: practiceWrongBook.id,
    correctAnswer: practiceWrongBook.correctAnswer,
    userAnswer: practiceWrongBook.userAnswer,
    sourceType: practiceWrongBook.sourceType,
  }).from(practiceWrongBook).limit(10);

  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
