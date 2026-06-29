/**
 * iBrain Staging Export Script
 * 唯讀查詢正式站資料庫，匯出 staging 測試所需資料
 * 個資脫敏：email 遮罩、openId 替換、name 保留前一字
 */
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) { console.error('No DATABASE_URL'); process.exit(1); }

// Parse TiDB URL (mysql://user:pass@host:port/db?ssl=...)
const urlMatch = DB_URL.match(/mysql:\/\/([^:]+):([^@]+)@([^:\/]+):?(\d+)?\/([^?]+)/);
if (!urlMatch) { console.error('Cannot parse DATABASE_URL'); process.exit(1); }
const [, user, password, host, port, database] = urlMatch;

const OUTPUT_DIR = '/home/ubuntu/staging_data';
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

async function main() {
  const conn = await mysql.createConnection({
    host, port: parseInt(port || '4000'), user, password, database,
    ssl: { rejectUnauthorized: false },
    multipleStatements: false,
  });

  console.log('✅ Connected to TiDB');

  // ─── 1. 功能開關 ───────────────────────────────────────────────
  console.log('\n📋 Fetching feature toggles...');
  const [toggleRows] = await conn.execute(
    "SELECT setting_key, setting_value, updated_at FROM system_settings WHERE setting_key LIKE 'feature_toggle%' ORDER BY setting_key"
  );
  fs.writeFileSync(path.join(OUTPUT_DIR, 'feature_toggles.json'), JSON.stringify(toggleRows, null, 2));
  console.log(`  → ${toggleRows.length} toggles`);

  // ─── 2. 書本分類 ───────────────────────────────────────────────
  console.log('\n📚 Fetching book categories...');
  const [catRows] = await conn.execute(
    "SELECT id, name, sort_order, is_active, created_at FROM pdf_categories ORDER BY sort_order, id"
  );
  fs.writeFileSync(path.join(OUTPUT_DIR, 'book_categories.json'), JSON.stringify(catRows, null, 2));
  console.log(`  → ${catRows.length} categories`);

  // ─── 3. 書本清單（智能書本）──────────────────────────────────
  console.log('\n📖 Fetching books...');
  const [bookRows] = await conn.execute(`
    SELECT 
      b.id, b.title, b.author AS teacher, b.category_id,
      c.name AS category,
      b.pdf_url, b.cover_image_url, b.is_public,
      b.sort_order, b.content_type, b.original_filename,
      b.total_pages, b.is_active, b.created_at
    FROM pdf_books b
    LEFT JOIN pdf_categories c ON b.category_id = c.id
    ORDER BY c.sort_order, b.sort_order, b.id
  `);
  fs.writeFileSync(path.join(OUTPUT_DIR, 'books.json'), JSON.stringify(bookRows, null, 2));
  console.log(`  → ${bookRows.length} books`);

  // ─── 4. 講義分類 ───────────────────────────────────────────────
  console.log('\n📋 Fetching handout categories...');
  let handoutCatRows = [];
  try {
    const [rows] = await conn.execute(
      "SELECT id, name, sort_order, is_active, created_at FROM handout_categories ORDER BY sort_order, id"
    );
    handoutCatRows = rows;
  } catch(e) {
    console.log('  (no handout_categories table, using content_type from books)');
    // 講義可能直接用 content_type='handout' 在 pdf_books 裡
  }
  fs.writeFileSync(path.join(OUTPUT_DIR, 'handout_categories.json'), JSON.stringify(handoutCatRows, null, 2));
  console.log(`  → ${handoutCatRows.length} handout categories`);

  // ─── 5. 講義清單 ───────────────────────────────────────────────
  console.log('\n📄 Fetching handouts...');
  const [handoutRows] = await conn.execute(`
    SELECT 
      b.id, b.title, b.author AS teacher, b.category_id,
      c.name AS category,
      b.pdf_url, b.cover_image_url, b.is_public,
      b.sort_order, b.content_type, b.original_filename,
      b.total_pages, b.is_active, b.created_at
    FROM pdf_books b
    LEFT JOIN pdf_categories c ON b.category_id = c.id
    WHERE b.content_type = 'handout'
    ORDER BY c.sort_order, b.sort_order, b.id
  `);
  fs.writeFileSync(path.join(OUTPUT_DIR, 'handouts.json'), JSON.stringify(handoutRows, null, 2));
  console.log(`  → ${handoutRows.length} handouts`);

  // ─── 6. PDF 完整清單（books + handouts）─────────────────────
  console.log('\n📑 Building PDF file list...');
  const allBooks = bookRows;
  const pdfList = allBooks.map(b => ({
    id: b.id,
    title: b.title,
    type: b.content_type === 'handout' ? 'handout' : 'book',
    category: b.category || '',
    category_id: b.category_id,
    teacher: b.teacher || '',
    pdf_url: b.pdf_url || '',
    cover_image_url: b.cover_image_url || '',
    is_public: b.is_public,
    sort_order: b.sort_order,
    original_filename: b.original_filename || '',
    total_pages: b.total_pages || 0,
    is_active: b.is_active,
  }));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'pdf_file_list.json'), JSON.stringify(pdfList, null, 2));
  console.log(`  → ${pdfList.length} total PDFs`);

  // ─── 7. 脫敏使用者（只取 admin 和測試帳號）──────────────────
  console.log('\n👤 Fetching users (anonymized)...');
  const [userRows] = await conn.execute(`
    SELECT 
      id,
      CONCAT(LEFT(name, 1), '**') AS name,
      CONCAT(LEFT(email, 2), '****@****.com') AS email,
      CONCAT('test_openid_', id) AS open_id,
      login_method,
      role,
      subscription_plan,
      student_type,
      identity_type,
      created_at
    FROM users
    WHERE role = 'admin' OR id <= 5
    ORDER BY id
    LIMIT 10
  `);
  fs.writeFileSync(path.join(OUTPUT_DIR, 'users_anonymized.json'), JSON.stringify(userRows, null, 2));
  console.log(`  → ${userRows.length} users (anonymized)`);

  // ─── 8. 生成 SQL dump（INSERT 語句）─────────────────────────
  console.log('\n🗄️  Generating SQL dump...');
  let sql = `-- iBrain Staging SQL Dump
-- Generated: ${new Date().toISOString()}
-- Source: Production DB (anonymized)
-- Usage: Import to staging database
-- NOTE: This dump is for staging/testing only. Personal data has been anonymized.

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET foreign_key_checks = 0;

`;

  // pdf_categories
  sql += `\n-- ─── Book Categories ───────────────────────────────────────────\n`;
  sql += `TRUNCATE TABLE pdf_categories;\n`;
  for (const row of catRows) {
    sql += `INSERT INTO pdf_categories (id, name, sort_order, is_active, created_at) VALUES (${row.id}, ${q(row.name)}, ${row.sort_order}, ${row.is_active}, ${q(row.created_at)});\n`;
  }

  // pdf_books
  sql += `\n-- ─── Books & Handouts ──────────────────────────────────────────\n`;
  sql += `TRUNCATE TABLE pdf_books;\n`;
  for (const row of allBooks) {
    sql += `INSERT INTO pdf_books (id, title, author, category_id, pdf_url, cover_image_url, is_public, sort_order, content_type, original_filename, total_pages, is_active, created_at) VALUES (${row.id}, ${q(row.title)}, ${q(row.teacher)}, ${row.category_id || 'NULL'}, ${q(row.pdf_url)}, ${q(row.cover_image_url)}, ${row.is_public}, ${row.sort_order}, ${q(row.content_type)}, ${q(row.original_filename)}, ${row.total_pages || 0}, ${row.is_active}, ${q(row.created_at)});\n`;
  }

  // system_settings (feature toggles only)
  sql += `\n-- ─── Feature Toggles ───────────────────────────────────────────\n`;
  for (const row of toggleRows) {
    sql += `INSERT INTO system_settings (setting_key, setting_value) VALUES (${q(row.setting_key)}, ${q(row.setting_value)}) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value);\n`;
  }

  // anonymized users
  sql += `\n-- ─── Test Users (Anonymized) ────────────────────────────────────\n`;
  sql += `-- NOTE: These are anonymized test users only\n`;
  for (const row of userRows) {
    sql += `INSERT IGNORE INTO users (id, name, email, open_id, login_method, role, subscription_plan, student_type, identity_type, created_at) VALUES (${row.id}, ${q(row.name)}, ${q(row.email)}, ${q(row.open_id)}, ${q(row.login_method)}, ${q(row.role)}, ${q(row.subscription_plan)}, ${q(row.student_type)}, ${q(row.identity_type)}, ${q(row.created_at)});\n`;
  }

  sql += `\nSET foreign_key_checks = 1;\n`;
  fs.writeFileSync(path.join(OUTPUT_DIR, 'staging_seed.sql'), sql);
  console.log(`  → staging_seed.sql written`);

  await conn.end();
  console.log('\n✅ Export complete! Files saved to:', OUTPUT_DIR);
}

function q(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'object' && val instanceof Date) {
    return `'${val.toISOString().replace('T', ' ').substring(0, 19)}'`;
  }
  return `'${String(val).replace(/'/g, "''").replace(/\\/g, '\\\\')}'`;
}

main().catch(err => {
  console.error('Export failed:', err.message);
  process.exit(1);
});
