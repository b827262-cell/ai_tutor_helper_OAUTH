import { createConnection } from 'mysql2/promise';

const dbUrl = process.env.DATABASE_URL;
const url = new URL(dbUrl);

const conn = await createConnection({
  host: url.hostname,
  port: parseInt(url.port || '4000'),
  user: url.username,
  password: url.password,
  database: url.pathname.slice(1),
  ssl: { rejectUnauthorized: false },
});

const [rows] = await conn.execute(
  'SELECT id, title, pdf_key, LEFT(pdf_url, 120) as pdfUrl_preview FROM smart_books ORDER BY id DESC LIMIT 5'
);

for (const row of rows) {
  console.log(`ID: ${row.id} | ${row.title}`);
  console.log(`  pdf_key: ${row.pdf_key}`);
  console.log(`  pdfUrl: ${row.pdfUrl_preview}`);
  console.log();
}

await conn.end();
process.exit(0);
