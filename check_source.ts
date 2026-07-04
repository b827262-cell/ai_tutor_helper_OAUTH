import { getDb } from './server/db';
import { smartSolveQuestions } from './drizzle/schema';
import { desc, isNotNull } from 'drizzle-orm';

async function main() {
  const db = await getDb();
  if (!db) { console.log('no db'); return; }
  
  // 最新 10 筆
  const rows = await db.select({
    id: smartSolveQuestions.id,
    sessionId: smartSolveQuestions.sessionId,
    questionNumber: smartSolveQuestions.questionNumber,
    sourceTag: smartSolveQuestions.sourceTag,
    sourceYear: smartSolveQuestions.sourceYear,
    sourceSchool: smartSolveQuestions.sourceSchool,
  }).from(smartSolveQuestions).orderBy(desc(smartSolveQuestions.id)).limit(10);
  
  console.log('Latest 10 questions:');
  for (const r of rows) {
    console.log(`  id=${r.id} session=${r.sessionId} q#${r.questionNumber} sourceTag=${r.sourceTag} sourceYear=${r.sourceYear} sourceSchool=${r.sourceSchool}`);
  }
  
  // 有 source_tag 的
  const withSource = await db.select({
    id: smartSolveQuestions.id,
    sourceTag: smartSolveQuestions.sourceTag,
  }).from(smartSolveQuestions).where(isNotNull(smartSolveQuestions.sourceTag)).limit(5);
  
  console.log('\nWith sourceTag count:', withSource.length);
  console.log(JSON.stringify(withSource, null, 2));
  
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
