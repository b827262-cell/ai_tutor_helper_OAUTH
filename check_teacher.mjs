import Database from 'better-sqlite3';

const db = new Database(process.env.DATABASE_URL || './data.db');

const teachers = db.prepare(`
  SELECT * FROM teachers WHERE name LIKE '%高凱%'
`).all();

console.log('搜尋結果：');
console.log(JSON.stringify(teachers, null, 2));

db.close();
