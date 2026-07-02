import { createConnection } from 'mysql2/promise';

const url = process.env.DATABASE_URL;
const match = url.match(/mysql2?:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
const [,user,pass,host,port,db] = match;

const conn = await createConnection({
  host, port: parseInt(port), user, password: pass, database: db,
  ssl: { rejectUnauthorized: false }
});

// 1. 確認 extracted_text 是否有資料
const [bookRows] = await conn.execute(
  "SELECT id, title, LENGTH(extracted_text) as extracted_len, processing_status FROM smart_books WHERE id = 1050002"
);
console.log('=== Book info ===');
console.log(JSON.stringify(bookRows, null, 2));

// 2. 確認 page_ai_response_cache 有多少筆
const [cacheRows] = await conn.execute(
  "SELECT question_type, COUNT(*) as cnt FROM page_ai_response_cache WHERE book_id = 1050002 GROUP BY question_type"
);
console.log('\n=== page_ai_response_cache ===');
console.log(JSON.stringify(cacheRows, null, 2));

// 3. 確認 840001（另一本刑法解題書）的狀況
const [book2Rows] = await conn.execute(
  "SELECT id, title, LENGTH(extracted_text) as extracted_len, processing_status FROM smart_books WHERE id = 840001"
);
console.log('\n=== Book 840001 info ===');
console.log(JSON.stringify(book2Rows, null, 2));

const [cache2Rows] = await conn.execute(
  "SELECT question_type, COUNT(*) as cnt FROM page_ai_response_cache WHERE book_id = 840001 GROUP BY question_type"
);
console.log('\n=== page_ai_response_cache for 840001 ===');
console.log(JSON.stringify(cache2Rows, null, 2));

await conn.end();
