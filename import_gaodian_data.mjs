#!/usr/bin/env node
/**
 * 匯入高點網路書店作者和書籍資料到資料庫
 */

import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { sql, eq } from 'drizzle-orm';
import fs from 'fs';

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL 環境變數未設定');
  process.exit(1);
}

async function main() {
  console.log('開始匯入高點網路書店資料...\n');

  // 讀取 JSON 資料
  const rawData = fs.readFileSync('/home/ubuntu/gaodian_authors_books.json', 'utf-8');
  const data = JSON.parse(rawData);

  // 建立資料庫連線
  const connection = await mysql.createConnection(DATABASE_URL);
  const db = drizzle(connection);

  let teachersImported = 0;
  let resourcesImported = 0;

  try {
    // 匯入作者資料
    console.log('=== 匯入作者資料 ===');
    for (const author of data.authors) {
      try {
        // 檢查作者是否已存在
        const [existingTeacher] = await connection.query(
          'SELECT * FROM teachers WHERE name = ? LIMIT 1',
          [author.name]
        );

        if (existingTeacher.length > 0) {
          console.log(`  ⊙ ${author.name} - 已存在，跳過`);
          continue;
        }

        // 插入作者資料
        await connection.query(
          'INSERT INTO teachers (name, institution, subjects, bio, created_at) VALUES (?, ?, ?, ?, ?)',
          [
            author.name,
            author.institution,
            author.subjects.join(', '),
            author.bio || null,
            new Date()
          ]
        );

        teachersImported++;
        console.log(`  ✓ ${author.name} - 已匯入`);

        // 匯入該作者的書籍資料
        if (author.books && author.books.length > 0) {
          for (const bookTitle of author.books) {
            try {
              // 檢查書籍是否已存在
              const [existingResource] = await connection.query(
                'SELECT * FROM learning_resources WHERE title = ? LIMIT 1',
                [bookTitle]
              );

              if (existingResource.length > 0) {
                console.log(`    ⊙ 《${bookTitle}》 - 已存在，跳過`);
                continue;
              }

              await connection.query(
                'INSERT INTO learning_resources (title, type, author, subject, description, source, source_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                [
                  bookTitle,
                  'book',
                  author.name,
                  author.subjects[0] || '未分類',
                  `${author.name}著作，出版社：${author.institution}`,
                  data.source,
                  data.source_url,
                  new Date()
                ]
              );

              resourcesImported++;
              console.log(`    ✓ 《${bookTitle}》 - 已匯入`);
            } catch (error) {
              console.error(`    ✗ 《${bookTitle}》 - 匯入失敗：${error.message}`);
            }
          }
        }
      } catch (error) {
        console.error(`  ✗ ${author.name} - 匯入失敗：${error.message}`);
      }
    }

    console.log('\n=== 匯入完成 ===');
    console.log(`成功匯入 ${teachersImported} 位作者`);
    console.log(`成功匯入 ${resourcesImported} 本書籍`);

  } catch (error) {
    console.error('匯入過程發生錯誤：', error);
  } finally {
    await connection.end();
  }
}

main().catch(console.error);
