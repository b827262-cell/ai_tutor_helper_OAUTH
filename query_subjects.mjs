import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// Read env
import { readFileSync } from 'fs';
let dbUrl = '';
try {
  const env = readFileSync('/opt/.manus/webdev.sh.env', 'utf8');
  const match = env.match(/DATABASE_URL=["']?([^"'\n]+)/);
  if (match) dbUrl = match[1];
} catch(e) {}

if (!dbUrl) {
  console.log('Cannot find DATABASE_URL');
  process.exit(1);
}

const urlMatch = dbUrl.match(/mysql:\/\/([^:]+):([^@]+)@([^:/]+)(?::(\d+))?\/([^?]+)/);
if (!urlMatch) { console.log('Cannot parse DB URL:', dbUrl.substring(0, 30)); process.exit(1); }
const [, user, pass, host, port, db] = urlMatch;

const mysql = require('mysql2/promise');
const conn = await mysql.createConnection({
  host, port: port ? +port : 3306,
  user, password: pass, database: db,
  ssl: { rejectUnauthorized: false }
});

const [rows] = await conn.query('SELECT id, name, icon_emoji, sort_order FROM tutor_subjects ORDER BY sort_order, id LIMIT 20');
console.log('=== tutor_subjects ===');
for (const r of rows) {
  console.log(`id=${r.id} name="${r.name}" emoji="${r.icon_emoji}" sort=${r.sort_order}`);
}

const [rows2] = await conn.query(`
  SELECT ts.name as subject_name, COUNT(tsb.smart_book_id) as book_count
  FROM tutor_subjects ts
  LEFT JOIN tutor_subject_books tsb ON ts.id = tsb.subject_id
  GROUP BY ts.id, ts.name
  ORDER BY ts.sort_order, ts.id
`);
console.log('\n=== books per subject ===');
for (const r of rows2) {
  console.log(`"${r.subject_name}" => ${r.book_count} books`);
}

await conn.end();
