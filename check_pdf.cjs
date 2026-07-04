const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  const [rows] = await conn.execute(
    'SELECT id, title, pdf_url, pdf_key, total_pages, processing_status FROM smart_books WHERE id = 720001'
  );
  console.log(JSON.stringify(rows[0], null, 2));
  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
