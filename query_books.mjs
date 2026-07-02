import { createConnection } from 'mysql2/promise';

const url = process.env.DATABASE_URL;
const match = url.match(/mysql2?:\/\/([^:]+):([^@]+)@([^:/]+):(\d+)\/([^?]+)/);
const [,user,pass,host,port,db] = match;

const conn = await createConnection({
  host, port: parseInt(port), user, password: pass, database: db,
  ssl: { rejectUnauthorized: false }
});

const [rows] = await conn.execute(
  "SELECT id, title, pdf_key FROM smart_books WHERE id IN (780001,810001,840001,1050002) ORDER BY id"
);
console.log(JSON.stringify(rows, null, 2));
await conn.end();
