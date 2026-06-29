/**
 * iBrain Staging Export Script (ESM)
 * 唯讀查詢正式站資料庫，匯出 staging 測試所需資料
 * 資料表：smart_books, smart_book_categories, system_settings, users
 * 個資脫敏：email 遮罩、openId 替換、name 保留前一字
 */
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

const DB_URL = process.env.DATABASE_URL;
if (!DB_URL) { console.error('No DATABASE_URL'); process.exit(1); }

const urlMatch = DB_URL.match(/mysql:\/\/([^:]+):([^@]+)@([^:\/]+):?(\d+)?\/([^?]+)/);
if (!urlMatch) { console.error('Cannot parse DATABASE_URL'); process.exit(1); }
const [, user, password, host, port, database] = urlMatch;

const OUTPUT_DIR = '/home/ubuntu/staging_data';
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function q(val) {
  if (val === null || val === undefined) return 'NULL';
  if (val instanceof Date) return `'${val.toISOString().replace('T', ' ').substring(0, 19)}'`;
  return `'${String(val).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

async function main() {
  const conn = await mysql.createConnection({
    host, port: parseInt(port || '4000'), user, password, database,
    ssl: { rejectUnauthorized: false },
  });
  console.log('✅ Connected to TiDB');

  // ─── 1. 功能開關（system_settings，key 欄位）──────────────────
  console.log('\n📋 Fetching feature toggles...');
  const [toggleRows] = await conn.execute(
    "SELECT `key`, `value`, `description`, `updatedAt` FROM system_settings WHERE `key` LIKE 'feature_toggle%' ORDER BY `key`"
  );
  fs.writeFileSync(path.join(OUTPUT_DIR, 'feature_toggles.json'), JSON.stringify(toggleRows, null, 2));
  console.log(`  → ${toggleRows.length} toggles`);

  // ─── 2. 書本分類（smart_book_categories）──────────────────────
  console.log('\n📚 Fetching smart_book_categories...');
  const [catRows] = await conn.execute(
    "SELECT id, name, color, icon, sort_order, parent_id, is_handout_root, created_at FROM smart_book_categories ORDER BY sort_order, id"
  );
  fs.writeFileSync(path.join(OUTPUT_DIR, 'smart_book_categories.json'), JSON.stringify(catRows, null, 2));
  console.log(`  → ${catRows.length} categories`);

  // ─── 3. 智能書本清單（smart_books）──────────────────────────
  console.log('\n📖 Fetching smart_books...');
  const [bookRows] = await conn.execute(`
    SELECT 
      b.id,
      b.title,
      b.author,
      b.description,
      b.cover_image_url,
      b.pdf_url,
      b.pdf_key,
      b.total_pages,
      b.is_public,
      b.require_verification,
      b.verification_mode,
      b.purchase_url,
      b.processing_status,
      b.exam_type,
      b.category_id,
      c.name AS category_name,
      b.content_type,
      b.sort_order,
      b.language,
      b.tab_config,
      b.quick_button_config,
      b.created_at,
      b.updated_at
    FROM smart_books b
    LEFT JOIN smart_book_categories c ON b.category_id = c.id
    ORDER BY b.sort_order, b.id
  `);
  fs.writeFileSync(path.join(OUTPUT_DIR, 'smart_books.json'), JSON.stringify(bookRows, null, 2));
  console.log(`  → ${bookRows.length} smart books`);

  // ─── 4. 書本 vs 講義分類統計 ──────────────────────────────────
  const bookOnly = bookRows.filter(b => b.content_type !== 'handout');
  const handoutOnly = bookRows.filter(b => b.content_type === 'handout');
  fs.writeFileSync(path.join(OUTPUT_DIR, 'books_only.json'), JSON.stringify(bookOnly, null, 2));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'handouts_only.json'), JSON.stringify(handoutOnly, null, 2));
  console.log(`  → ${bookOnly.length} books, ${handoutOnly.length} handouts`);

  // ─── 5. PDF 完整清單（Codex 用）──────────────────────────────
  console.log('\n📑 Building PDF file list...');
  const pdfList = bookRows.map(b => ({
    id: b.id,
    title: b.title,
    type: b.content_type === 'handout' ? 'handout' : 'book',
    category: b.category_name || '',
    category_id: b.category_id,
    teacher: b.author || '',
    pdf_url: b.pdf_url || '',
    pdf_key: b.pdf_key || '',
    cover_image_url: b.cover_image_url || '',
    is_public: b.is_public,
    sort_order: b.sort_order,
    original_filename: b.pdf_key ? b.pdf_key.split('/').pop() : '',
    total_pages: b.total_pages || 0,
    processing_status: b.processing_status,
    require_verification: b.require_verification,
    purchase_url: b.purchase_url || '',
    language: b.language,
  }));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'pdf_file_list.json'), JSON.stringify(pdfList, null, 2));
  console.log(`  → ${pdfList.length} total PDFs`);

  // ─── 6. 脫敏使用者（只取 admin）──────────────────────────────
  console.log('\n👤 Fetching admin users (anonymized)...');
  const [rawUsers] = await conn.execute(`
    SELECT id, openId, name, email, loginMethod, role,
           subscriptionPlan, student_type, identity_type, createdAt
    FROM users
    WHERE role = 'admin'
    ORDER BY id
    LIMIT 5
  `);
  const anonUsers = rawUsers.map((u, i) => ({
    id: u.id,
    name: u.name ? u.name.substring(0, 1) + '**' : `TestAdmin${i + 1}`,
    email: u.email ? u.email.substring(0, 2) + '****@test.com' : `admin${i + 1}@test.com`,
    openId: `staging_openid_admin_${i + 1}`,
    loginMethod: u.loginMethod || 'google',
    role: u.role,
    subscriptionPlan: u.subscriptionPlan || 'free',
    studentType: u.student_type || 'general',
    identityType: u.identity_type || 'ibrain',
    createdAt: u.createdAt,
  }));
  fs.writeFileSync(path.join(OUTPUT_DIR, 'users_anonymized.json'), JSON.stringify(anonUsers, null, 2));
  console.log(`  → ${anonUsers.length} admin users (anonymized)`);

  // ─── 7. 功能開關詳細說明 ──────────────────────────────────────
  console.log('\n🔧 Building feature toggle summary...');
  const featureLabels = {
    'feature_toggle_student_portal': '智能專區整體開關',
    'feature_toggle_practice_system': '練題系統',
    'feature_toggle_learning_materials': '智能題庫',
    'feature_toggle_essay_grading': '申論批改',
    'feature_toggle_smart_classroom': '智能課堂',
    'feature_toggle_law_book': '六法全書',
    'feature_toggle_material_qa': '教材Q&A',
    'feature_toggle_auditory_hall': '知識達試聽館',
    'feature_toggle_ai_question_bank': '智能題庫練習',
    'feature_toggle_smart_books': '智能書本',
    'feature_toggle_accounting': '會計實務助手',
    'feature_toggle_video_course': '智能影音',
    'feature_toggle_ai_tutor_group': 'AI 助教群',
    'feature_toggle_ai_chat_panel': 'AI 問答面板',
    'feature_toggle_handout_sidebar': '講義章節側欄',
    'feature_toggle_high_point_exam': '高點考古題',
    'feature_toggle_study_help': '課業答疑',
  };

  const toggleSummary = {
    generated_at: new Date().toISOString(),
    note: "value '1' or 'true' = ENABLED; '0' or 'false' = DISABLED",
    toggles: toggleRows.map(r => ({
      key: r.key,
      label: featureLabels[r.key] || r.key,
      value: r.value,
      status: (r.value === '1' || r.value === 'true') ? 'ENABLED ✅' : 'DISABLED ❌',
      description: r.description || '',
      updated_at: r.updatedAt,
    }))
  };
  fs.writeFileSync(path.join(OUTPUT_DIR, 'feature_toggles_summary.json'), JSON.stringify(toggleSummary, null, 2));

  // ─── 8. 生成 SQL dump ─────────────────────────────────────────
  console.log('\n🗄️  Generating SQL dump...');
  let sql = `-- iBrain Staging SQL Dump
-- Generated: ${new Date().toISOString()}
-- Source: Production DB (read-only query, anonymized)
-- Usage: Import to STAGING database ONLY
-- WARNING: Do NOT import to production database
-- Tables: smart_book_categories, smart_books, system_settings (feature toggles), users (admin only, anonymized)

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

`;

  // smart_book_categories
  sql += `\n-- ─── Smart Book Categories ───────────────────────────────────────\n`;
  for (const row of catRows) {
    sql += `INSERT INTO smart_book_categories (id, name, color, icon, sort_order, parent_id, is_handout_root, created_at) VALUES (${row.id}, ${q(row.name)}, ${q(row.color || '#6366f1')}, ${q(row.icon || '📚')}, ${row.sort_order || 0}, ${row.parent_id ?? 'NULL'}, ${row.is_handout_root ? 1 : 0}, ${q(row.created_at)}) ON DUPLICATE KEY UPDATE name=VALUES(name), sort_order=VALUES(sort_order);\n`;
  }

  // smart_books (exclude sensitive fields like extracted_text)
  sql += `\n-- ─── Smart Books & Handouts ──────────────────────────────────────\n`;
  for (const row of bookRows) {
    sql += `INSERT INTO smart_books (id, title, author, description, cover_image_url, pdf_url, pdf_key, total_pages, is_public, require_verification, verification_mode, purchase_url, processing_status, exam_type, category_id, content_type, sort_order, language, created_at) VALUES (${row.id}, ${q(row.title)}, ${q(row.author)}, ${q(row.description)}, ${q(row.cover_image_url)}, ${q(row.pdf_url)}, ${q(row.pdf_key)}, ${row.total_pages || 0}, ${row.is_public ? 1 : 0}, ${row.require_verification ? 1 : 0}, ${q(row.verification_mode || 'both')}, ${q(row.purchase_url)}, ${q(row.processing_status || 'pending')}, ${q(row.exam_type)}, ${row.category_id ?? 'NULL'}, ${q(row.content_type || 'book')}, ${row.sort_order || 0}, ${q(row.language || 'zh')}, ${q(row.created_at)}) ON DUPLICATE KEY UPDATE title=VALUES(title), pdf_url=VALUES(pdf_url), sort_order=VALUES(sort_order);\n`;
  }

  // system_settings (feature toggles only)
  sql += `\n-- ─── Feature Toggles ─────────────────────────────────────────────\n`;
  for (const row of toggleRows) {
    sql += `INSERT INTO system_settings (\`key\`, \`value\`) VALUES (${q(row.key)}, ${q(row.value)}) ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`);\n`;
  }

  // anonymized admin users
  sql += `\n-- ─── Test Admin Users (Anonymized) ───────────────────────────────\n`;
  sql += `-- NOTE: Anonymized test users only. Do NOT use in production.\n`;
  for (const row of anonUsers) {
    sql += `INSERT IGNORE INTO users (name, email, openId, loginMethod, role, subscriptionPlan, studentType, identityType, createdAt) VALUES (${q(row.name)}, ${q(row.email)}, ${q(row.openId)}, ${q(row.loginMethod)}, ${q(row.role)}, ${q(row.subscriptionPlan)}, ${q(row.studentType)}, ${q(row.identityType)}, ${q(row.createdAt)});\n`;
  }

  sql += `\nSET FOREIGN_KEY_CHECKS = 1;\n`;
  fs.writeFileSync(path.join(OUTPUT_DIR, 'staging_seed.sql'), sql);
  console.log(`  → staging_seed.sql written`);

  await conn.end();

  // ─── 9. 輸出摘要 ────────────────────────────────────────────
  console.log('\n' + '='.repeat(60));
  console.log('✅ Export complete!');
  console.log('📁 Output directory:', OUTPUT_DIR);
  const files = fs.readdirSync(OUTPUT_DIR);
  console.log('\n📄 Files generated:');
  for (const f of files.sort()) {
    const stat = fs.statSync(path.join(OUTPUT_DIR, f));
    console.log(`   ${f.padEnd(40)} ${(stat.size / 1024).toFixed(1).padStart(8)} KB`);
  }
  console.log('\n📊 Summary:');
  console.log(`   Smart Book Categories : ${catRows.length}`);
  console.log(`   Smart Books (total)   : ${bookRows.length}`);
  console.log(`     - Books             : ${bookOnly.length}`);
  console.log(`     - Handouts          : ${handoutOnly.length}`);
  console.log(`   Feature Toggles       : ${toggleRows.length}`);
  console.log(`   Admin Users (anon)    : ${anonUsers.length}`);
}

main().catch(err => {
  console.error('❌ Export failed:', err.message);
  console.error(err.stack);
  process.exit(1);
});
