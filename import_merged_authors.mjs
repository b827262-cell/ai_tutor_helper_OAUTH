import { createConnection } from 'mysql2/promise';
import fs from 'fs';

// 讀取合併後的作者資料
const authorsData = JSON.parse(
  fs.readFileSync('/home/ubuntu/gaodian_catalogue_data/all_authors_merged.json', 'utf-8')
);

// 資料庫連接
const connection = await createConnection(process.env.DATABASE_URL);

console.log('🚀 開始匯入作者資料...\n');

let insertedCount = 0;
let updatedCount = 0;
let skippedCount = 0;

for (const authorName of authorsData.authors) {
  try {
    // 檢查作者是否已存在
    const [existing] = await connection.execute(
      'SELECT id FROM teachers WHERE name = ?',
      [authorName]
    );
    
    if (existing.length > 0) {
      console.log(`⏭️  ${authorName} - 已存在，跳過`);
      skippedCount++;
      continue;
    }
    
    // 插入新作者
    await connection.execute(
      `INSERT INTO teachers (id, name, sourceWebsite, createdAt, updatedAt) 
       VALUES (?, ?, ?, NOW(), NOW())`,
      [Math.random().toString(36).substring(2, 15), authorName, '高點文化']
    );
    
    console.log(`✅ ${authorName} - 新增成功`);
    insertedCount++;
    
  } catch (error) {
    console.error(`❌ ${authorName} - 匯入失敗：${error.message}`);
  }
}

await connection.end();

console.log('\n📊 匯入統計：');
console.log(`  ✅ 新增：${insertedCount} 位`);
console.log(`  ⏭️  跳過：${skippedCount} 位`);
console.log(`  ❌ 失敗：${authorsData.authors.length - insertedCount - skippedCount} 位`);
console.log(`\n💾 總計：${authorsData.authors.length} 位作者`);
