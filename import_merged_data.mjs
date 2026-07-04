#!/usr/bin/env node
/**
 * 將合併後的作者和資源資料匯入到資料庫
 */

import fs from 'fs';
import mysql from 'mysql2/promise';

// 讀取合併後的資料
const mergedData = JSON.parse(fs.readFileSync('/home/ubuntu/gaodian_merged_data.json', 'utf-8'));

// 資料庫連接配置
const connection = await mysql.createConnection(process.env.DATABASE_URL);

console.log('=== 開始匯入資料 ===');

let authorCount = 0;
let resourceCount = 0;

try {
  for (const authorData of mergedData.authors) {
    const { name, institution, subjects, resources } = authorData;
    
    // 檢查作者是否已存在
    const [existingAuthors] = await connection.execute(
      'SELECT id FROM teachers WHERE name = ?',
      [name]
    );
    
    let authorId;
    
    if (existingAuthors.length > 0) {
      // 作者已存在，更新資訊
      authorId = existingAuthors[0].id;
      await connection.execute(
        'UPDATE teachers SET specialties = ?, sourceWebsite = ?, updatedAt = NOW() WHERE id = ?',
        [subjects.join(', '), institution, authorId]
      );
      console.log(`更新作者：${name}`);
    } else {
      // 新增作者（使用 nanoid 生成 ID）
      const { nanoid } = await import('nanoid');
      authorId = nanoid();
      await connection.execute(
        'INSERT INTO teachers (id, name, specialties, sourceWebsite, createdAt, updatedAt) VALUES (?, ?, ?, ?, NOW(), NOW())',
        [authorId, name, subjects.join(', '), institution]
      );
      authorCount++;
      console.log(`新增作者：${name} (ID: ${authorId})`);
    }
    
    // 匯入資源
    for (const resource of resources) {
      const { type, name: resourceName } = resource;
      
      // 檢查資源是否已存在
      const [existingResources] = await connection.execute(
        'SELECT id FROM books WHERE title = ? AND author = ?',
        [resourceName, name]
      );
      
      if (existingResources.length === 0) {
        // 新增資源（使用 nanoid 生成 ID）
        const { nanoid } = await import('nanoid');
        const bookId = nanoid();
        await connection.execute(
          'INSERT INTO books (id, title, author, category, sourceWebsite, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, NOW(), NOW())',
          [bookId, resourceName, name, type, institution]
        );
        resourceCount++;
        console.log(`  - 新增資源：${resourceName} (${type})`);
      } else {
        console.log(`  - 資源已存在：${resourceName}`);
      }
    }
  }
  
  console.log('\n=== 匯入完成 ===');
  console.log(`新增作者數：${authorCount}`);
  console.log(`新增資源數：${resourceCount}`);
  
} catch (error) {
  console.error('匯入失敗：', error);
} finally {
  await connection.end();
}
