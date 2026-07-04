const mysql = require('mysql2/promise');
async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  // 840003 最新 5 筆知識點
  const [recent840003] = await conn.execute('SELECT id, book_id, chapter_id, created_at FROM lesson_points WHERE book_id = 840003 ORDER BY id DESC LIMIT 5');
  console.log('840003 recent:', JSON.stringify(recent840003));
  // 840003 的 batchQaProgress
  const [prog] = await conn.execute('SELECT id, title, batch_qa_progress FROM smart_books WHERE id IN (840003, 840004, 870002)');
  for (const b of prog) {
    const p = b.batch_qa_progress ? (typeof b.batch_qa_progress === 'string' ? JSON.parse(b.batch_qa_progress) : b.batch_qa_progress) : null;
    console.log(`book ${b.id} (${b.title?.slice(0,20)}): status=${p?.status}, successLesson=${p?.successLesson}, successQuiz=${p?.successQuiz}, step=${p?.currentStep?.slice(0,40)}`);
  }
  await conn.end();
}
main().catch(console.error);
