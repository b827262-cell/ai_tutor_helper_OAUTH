import { createRequire } from 'module';
import { readFileSync } from 'fs';

// Load env
const envFile = readFileSync('/home/ubuntu/ai_tutor_helper/.env', 'utf-8');
const envVars = {};
for (const line of envFile.split('\n')) {
  const m = line.match(/^([^=]+)=(.*)$/);
  if (m) envVars[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
}
const dbUrl = envVars['DATABASE_URL'];
console.log('DB URL prefix:', dbUrl?.substring(0, 30));

import mysql from 'mysql2/promise';
const conn = await mysql.createConnection(dbUrl);
const [rows] = await conn.execute('SELECT id, title, LEFT(pdf_url, 300) as pdf_url, content_type, processing_status FROM smart_books WHERE id = 840004 LIMIT 1');
console.log('BOOK:', JSON.stringify(rows[0]));
await conn.end();
process.exit(0);
