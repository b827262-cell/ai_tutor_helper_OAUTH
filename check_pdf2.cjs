const mysql = require('mysql2/promise');
const url = process.env.DATABASE_URL;
if (!url) { console.log('No DATABASE_URL'); process.exit(1); }
mysql.createConnection(url).then(async conn => {
  const [rows] = await conn.execute(
    'SELECT id, title, pdf_url, pdf_key, total_pages, processing_status, processing_step FROM smart_books WHERE id = 720001'
  );
  if (rows.length === 0) { console.log('找不到書本 720001'); }
  else {
    const r = rows[0];
    console.log('id:', r.id);
    console.log('title:', r.title);
    console.log('pdf_url:', r.pdf_url ? r.pdf_url.substring(0, 100) : '(空)');
    console.log('pdf_key:', r.pdf_key ? r.pdf_key.substring(0, 100) : '(空)');
    console.log('total_pages:', r.total_pages);
    console.log('processing_status:', r.processing_status);
    console.log('processing_step:', r.processing_step);
  }
  await conn.end();
}).catch(e => { console.error(e.message); process.exit(1); });
