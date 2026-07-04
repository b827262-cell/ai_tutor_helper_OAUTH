// 一次性遷移腳本：為所有用戶建立「AI 筆記」資料夾佔位記錄
import { createConnection } from 'mysql2/promise';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL not found');
  process.exit(1);
}

// Parse MySQL URL: mysql://user:pass@host:port/dbname
const url = new URL(DATABASE_URL);
const conn = await createConnection({
  host: url.hostname,
  port: parseInt(url.port || '3306'),
  user: url.username,
  password: url.password,
  database: url.pathname.slice(1),
  ssl: { rejectUnauthorized: false },
});

console.log('Connected to database');

// 查詢所有用戶
const [users] = await conn.execute('SELECT id FROM users');
console.log(`Found ${users.length} users`);

// 查詢已有 AI 筆記佔位記錄的用戶
const [existing] = await conn.execute(
  "SELECT DISTINCT user_id FROM smart_book_saved_messages WHERE folder_name = 'AI 筆記' AND content = '__folder_placeholder__'"
);
const existingUserIds = new Set(existing.map(r => r.user_id));
console.log(`${existingUserIds.size} users already have AI 筆記 folder`);

// 找出需要建立的用戶
const missingUsers = users.filter(u => !existingUserIds.has(u.id));
console.log(`Need to create for ${missingUsers.length} users`);

// 先查一筆現有佔位記錄，看 book_id 用什麼值
const [sample] = await conn.execute(
  "SELECT book_id FROM smart_book_saved_messages WHERE content = '__folder_placeholder__' LIMIT 1"
);
const sampleBookId = sample.length > 0 ? sample[0].book_id : 0;
console.log(`Using book_id = ${sampleBookId} for placeholder`);

// 為每個缺少的用戶建立佔位記錄
let created = 0;
for (const user of missingUsers) {
  try {
    await conn.execute(
      "INSERT INTO smart_book_saved_messages (book_id, user_id, title, content, folder_name) VALUES (?, ?, '「AI 筆記」資料夾', '__folder_placeholder__', 'AI 筆記')",
      [sampleBookId, user.id]
    );
    created++;
    console.log(`Created for user ${user.id}`);
  } catch (err) {
    console.error(`Failed for user ${user.id}:`, err.message);
  }
}

console.log(`Done! Created ${created} AI 筆記 folders`);
await conn.end();
