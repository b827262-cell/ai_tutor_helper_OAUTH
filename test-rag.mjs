/**
 * RAG 知識庫搜尋測試腳本
 * 測試 knowledge_chunks 資料是否能被正確搜尋到
 */
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config();

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) {
  console.error('❌ DATABASE_URL 未設定');
  process.exit(1);
}

// 解析 mysql://user:pass@host:port/db
const match = DB_URL.match(/mysql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)/);
if (!match) {
  console.error('❌ DATABASE_URL 格式錯誤:', DB_URL);
  process.exit(1);
}
const [, user, password, host, port, database] = match;

const conn = await mysql.createConnection({ host, port: Number(port), user, password, database, ssl: { rejectUnauthorized: false } });

console.log('✅ 資料庫連線成功\n');

// ===== 1. 查詢 knowledge_chunks 總數與分類 =====
console.log('========== 1. knowledge_chunks 統計 ==========');
const [countRows] = await conn.query(`
  SELECT category, documentTitle, COUNT(*) as cnt
  FROM knowledge_chunks
  GROUP BY category, documentTitle
  ORDER BY cnt DESC
  LIMIT 20
`);
console.table(countRows);

// ===== 2. 查看前 3 筆 chunk 內容預覽 =====
console.log('\n========== 2. 前 3 筆 chunk 內容預覽 ==========');
const [previewRows] = await conn.query(`
  SELECT id, documentTitle, category, chunkIndex, LEFT(chunkText, 150) as preview
  FROM knowledge_chunks
  ORDER BY id DESC
  LIMIT 3
`);
console.table(previewRows);

// ===== 3. 模擬 RAG 關鍵字搜尋（管理學相關） =====
const testQueries = [
  '管理學的定義是什麼',
  '組織結構',
  '領導理論',
  '計畫功能',
  '管理程序',
];

console.log('\n========== 3. 模擬 RAG 關鍵字搜尋 ==========');

for (const query of testQueries) {
  // 提取 2-4 字關鍵字
  const clean = query.replace(/[\s？！。，？！、；：「」『』（）()]/g, '');
  const keywords = new Set();
  for (let len = 2; len <= Math.min(4, clean.length); len++) {
    for (let i = 0; i <= clean.length - len; i++) {
      keywords.add(clean.substring(i, i + len));
    }
  }
  const kwArray = [...keywords].filter(k => /[\u4e00-\u9fff]/.test(k)).slice(0, 8);

  // 對每個 keyword 搜尋
  let totalHits = 0;
  let bestMatch = null;
  let bestScore = 0;

  const [allChunks] = await conn.query(`
    SELECT id, documentTitle, chunkIndex, LEFT(chunkText, 200) as text
    FROM knowledge_chunks
    LIMIT 500
  `);

  for (const chunk of allChunks) {
    const textLower = chunk.text.toLowerCase();
    let matchCount = 0;
    for (const kw of kwArray) {
      if (textLower.includes(kw)) matchCount++;
    }
    const score = kwArray.length > 0 ? matchCount / kwArray.length : 0;
    if (score >= 0.25) totalHits++;
    if (score > bestScore) {
      bestScore = score;
      bestMatch = chunk;
    }
  }

  console.log(`\n🔍 查詢：「${query}」`);
  console.log(`   關鍵字：${kwArray.join(', ')}`);
  console.log(`   命中 chunks 數：${totalHits}（門檻 0.25）`);
  if (bestMatch) {
    console.log(`   最佳命中：[${bestMatch.documentTitle}] chunk#${bestMatch.chunkIndex}，分數 ${(bestScore * 100).toFixed(1)}%`);
    console.log(`   內容預覽：${bestMatch.text.substring(0, 100)}...`);
  } else {
    console.log(`   ❌ 無命中`);
  }
}

// ===== 4. 檢查 embedding 是否有存入 =====
console.log('\n========== 4. Embedding 存入狀態 ==========');
const [embRows] = await conn.query(`
  SELECT 
    documentTitle,
    COUNT(*) as total,
    SUM(CASE WHEN embedding IS NOT NULL AND embedding != '' THEN 1 ELSE 0 END) as has_embedding,
    embeddingModel
  FROM knowledge_chunks
  GROUP BY documentTitle, embeddingModel
  LIMIT 10
`);
console.table(embRows);

await conn.end();
console.log('\n✅ 測試完成');
