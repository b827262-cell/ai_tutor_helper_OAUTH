import Database from 'better-sqlite3';

const db = new Database(process.env.DATABASE_URL || './data.db');

// 插入高凱老師資料
const result = db.prepare(`
  INSERT INTO teachers (name, specialties, teachingCategories, sourceWebsite, profileUrl, createdAt, updatedAt)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(
  '高凱',
  '行政學',
  '高考三級/普考',
  '測試資料',
  '',
  Date.now(),
  Date.now()
);

console.log('✅ 成功添加高凱老師資料');
console.log('ID:', result.lastInsertRowid);
console.log('姓名: 高凱');
console.log('專長: 行政學');
console.log('教學類別: 高考三級/普考');

db.close();
