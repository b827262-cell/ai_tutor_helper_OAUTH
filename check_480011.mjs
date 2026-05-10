import mysql from 'mysql2/promise';
import { config } from 'dotenv';
config();

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  const [rows] = await conn.execute('SELECT extracted_questions FROM learning_materials WHERE id = 480011 LIMIT 1');
  const raw = rows[0].extracted_questions;
  let q;
  if (typeof raw === 'string') {
    q = JSON.parse(raw);
  } else if (Buffer.isBuffer(raw)) {
    q = JSON.parse(raw.toString('utf8'));
  } else {
    q = raw;
  }
  const arr = Array.isArray(q) ? q : [];
  if (arr.length > 0) {
    console.log('第一題 keys:', Object.keys(arr[0]));
    console.log('第一題 solutionImages:', arr[0].solutionImages);
    console.log('第一題 teacherSolution (前500字):', (arr[0].teacherSolution || '').substring(0, 500));
    console.log('第一題 questionImages:', arr[0].questionImages);
  }
  await conn.end();
}
main().catch(console.error);
