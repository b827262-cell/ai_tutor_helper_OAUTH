import { readFileSync } from 'fs';
import { createConnection } from 'mysql2/promise';
import { config } from 'dotenv';

// 載入環境變數
config({ path: '/home/ubuntu/ai_tutor_helper/.env' });

async function main() {
  // 解析DATABASE_URL
  const dbUrl = process.env.DATABASE_URL;
  const match = dbUrl.match(/mysql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^\?]+)/);
  
  if (!match) {
    console.error('無法解析DATABASE_URL');
    process.exit(1);
  }
  
  const [, user, password, host, port, database] = match;
  
  console.log('正在連接資料庫...');
  const connection = await createConnection({
    host,
    port: parseInt(port),
    user,
    password,
    database,
    multipleStatements: true,
    ssl: {
      rejectUnauthorized: true
    }
  });
  
  console.log('正在讀取SQL檔案...');
  const sql = readFileSync('/home/ubuntu/import_laws.sql', 'utf-8');
  
  console.log('正在執行SQL匯入...');
  console.log('(這可能需要幾分鐘時間,請耐心等候...)');
  
  try {
    await connection.query(sql);
    console.log('✅ 成功匯入1816條法條!');
  } catch (error) {
    console.error('❌ 匯入失敗:', error.message);
    process.exit(1);
  } finally {
    await connection.end();
  }
}

main().catch(console.error);
