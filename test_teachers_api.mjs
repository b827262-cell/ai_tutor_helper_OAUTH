#!/usr/bin/env node
/**
 * 測試 teachers.list API
 */

import mysql from 'mysql2/promise';

// 資料庫連接配置
const connection = await mysql.createConnection(process.env.DATABASE_URL);

console.log('=== 測試 teachers.list API ===\n');

try {
  // 1. 測試資料庫連接
  console.log('1. 測試資料庫連接...');
  const [rows] = await connection.execute('SELECT 1 as test');
  console.log('✓ 資料庫連接成功\n');

  // 2. 查詢 teachers 表
  console.log('2. 查詢 teachers 表...');
  const [teachers] = await connection.execute('SELECT COUNT(*) as total FROM teachers');
  console.log(`✓ teachers 表共有 ${teachers[0].total} 筆資料\n`);

  // 3. 查詢前 5 位師資
  console.log('3. 查詢前 5 位師資...');
  const [teachersList] = await connection.execute(
    'SELECT id, name, specialties, sourceWebsite FROM teachers ORDER BY createdAt DESC LIMIT 5'
  );
  console.log('✓ 前 5 位師資：');
  teachersList.forEach((teacher, index) => {
    console.log(`  ${index + 1}. ${teacher.name} - ${teacher.specialties || '無專長'} (${teacher.sourceWebsite || '無來源'})`);
  });
  console.log();

  // 4. 測試 Drizzle ORM 查詢
  console.log('4. 測試 Drizzle ORM 查詢...');
  const { drizzle } = await import('drizzle-orm/mysql2');
  const { teachers: teachersTable } = await import('./drizzle/schema.ts');
  const { desc } = await import('drizzle-orm');
  
  const db = drizzle(connection);
  const results = await db
    .select()
    .from(teachersTable)
    .orderBy(desc(teachersTable.createdAt))
    .limit(5);
  
  console.log(`✓ Drizzle ORM 查詢成功，返回 ${results.length} 筆資料`);
  results.forEach((teacher, index) => {
    console.log(`  ${index + 1}. ${teacher.name} - ${teacher.specialties || '無專長'}`);
  });
  console.log();

  console.log('=== 所有測試通過 ===');
  
} catch (error) {
  console.error('❌ 測試失敗：', error);
} finally {
  await connection.end();
}
