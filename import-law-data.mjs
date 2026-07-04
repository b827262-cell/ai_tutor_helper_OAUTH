#!/usr/bin/env node
/**
 * 將民法資料導入到資料庫
 */

import { readFileSync } from 'fs';
import mysql from 'mysql2/promise';
import 'dotenv/config';

async function importLawArticles() {
  // 讀取 JSON 資料
  const jsonData = readFileSync('/home/ubuntu/civil_law_articles.json', 'utf-8');
  const articles = JSON.parse(jsonData);
  
  console.log(`讀取到 ${articles.length} 條法條`);
  
  // 連接資料庫
  const connection = await mysql.createConnection(process.env.DATABASE_URL);
  
  try {
    // 清空現有資料（如果需要）
    await connection.execute("DELETE FROM law_articles WHERE lawName = '民法'");
    console.log('✅ 清空現有民法資料');
    
    // 插入新資料
    const insertQuery = `
      INSERT INTO law_articles (lawName, book, chapter, section, articleNo, content)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    
    let insertedCount = 0;
    for (const article of articles) {
      try {
        await connection.execute(insertQuery, [
          article.law_name,
          article.book,
          article.chapter,
          article.section,
          article.article_no,
          article.content
        ]);
        insertedCount++;
        
        if (insertedCount % 100 === 0) {
          console.log(`已插入 ${insertedCount} 條法條...`);
        }
      } catch (error) {
        console.error(`❌ 插入失敗：${article.article_no} - ${error.message}`);
      }
    }
    
    console.log(`\n✅ 成功導入 ${insertedCount} 條法條到資料庫！`);
    
    // 驗證資料
    const [rows] = await connection.execute("SELECT COUNT(*) as count FROM law_articles WHERE lawName = '民法'");
    console.log(`✅ 資料庫中現有 ${rows[0].count} 條民法法條`);
    
  } catch (error) {
    console.error(`❌ 資料庫錯誤：${error.message}`);
  } finally {
    await connection.end();
    console.log('✅ 資料庫連接已關閉');
  }
}

importLawArticles().catch(console.error);
