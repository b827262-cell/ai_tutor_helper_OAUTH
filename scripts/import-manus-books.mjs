#!/usr/bin/env node
/**
 * Import manus book list (idempotent) from JSON.
 *
 * Default is DRY-RUN (no DB write), use --execute to actually apply.
 */

import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';
import { config } from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.resolve(__dirname, '../.env') });

const TARGET_IDS = new Set(['660012', '720001', '780001', '810001', '840001', '840002', '840003', '840004']);

const args = process.argv.slice(2);
const opts = Object.fromEntries(
  args.map((item) => {
    const [rawKey, rawValue] = item.split('=');
    const key = rawKey.replace(/^--/, '');
    return [key, rawValue === undefined ? true : rawValue];
  }),
);

if (opts.help || opts.h) {
  console.log(`
Usage:
  node scripts/import-manus-books.mjs [--file=path] [--execute] [--dry-run=false]

Default behaviour:
  - read JSON and run in DRY-RUN mode (no DB writes)
  - use --execute to write to DB
`);
  process.exit(0);
}

const dataPath = opts.file || path.resolve(process.cwd(), 'data/import/manus_all_public_books.json');
const isDryRun = !(opts.execute === true || opts.execute === 'true' || opts.execute === '1') && opts['dry-run'] !== 'false';

function getValue(row, ...keys) {
  for (const key of keys) {
    if (row && Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined) return row[key];
  }
  return undefined;
}

function toStr(v) {
  if (v === null || v === undefined) return null;
  return String(v);
}

function toInt(v, fallback = 0) {
  const n = Number(v);
  return Number.isInteger(n) ? n : fallback;
}

function parseJsonObject(v) {
  if (v === null || v === undefined) return {};
  if (typeof v === 'object') return v;
  if (typeof v === 'string' && v.trim()) {
    try {
      const parsed = JSON.parse(v);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      // keep fallback {}
    }
  }
  return {};
}

function extractPdfKey(pdfUrl) {
  if (!pdfUrl) return '';
  const raw = String(pdfUrl);
  const direct = raw.match(/smart-books\/.+\.pdf/i);
  if (direct) return direct[0];

  try {
    const parsed = new URL(raw);
    const idx = parsed.pathname.indexOf('/smart-books/');
    if (idx >= 0) {
      const suffix = parsed.pathname.substring(idx + 1);
      if (suffix.startsWith('smart-books/')) return suffix;
    }
  } catch {
    const idx = raw.indexOf('smart-books/');
    if (idx >= 0) {
      const suffix = raw.slice(idx);
      const trimmed = suffix.split(/[?#]/)[0];
      if (trimmed.endsWith('.pdf')) return trimmed;
    }
  }

  return '';
}

function classifySubject(title, author) {
  if ((title && title.includes('中級會計')) || author === '鄭泓') return '中級會計學';
  if ((title && title.includes('刑法')) || author === '張鏡榮') return '刑法';
  return null;
}

function normalizeRows(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (raw.result?.data?.json && Array.isArray(raw.result.data.json)) return raw.result.data.json;
  if (raw.result?.data && Array.isArray(raw.result.data)) return raw.result.data;
  if (raw.result && Array.isArray(raw.result)) return raw.result;
  if (raw.data && Array.isArray(raw.data)) return raw.data;
  return [];
}

function sqlValue(v) {
  if (v === null) return 'NULL';
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  const text = String(v)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''");
  return `'${text}'`;
}

function buildDryRunSql(targetRows) {
  const now = Date.now();
  const sql = [];
  const touchedSubjects = [...new Set(targetRows.map((r) => r.subject))];

  for (const subject of touchedSubjects) {
    const qSubject = sqlValue(subject);
    sql.push('-- Ensure category by subject name');
    sql.push(`INSERT INTO smart_book_categories (name)
  SELECT ${qSubject}
  WHERE NOT EXISTS (
    SELECT 1 FROM smart_book_categories WHERE name = ${qSubject}
  );`);
    sql.push('-- Ensure subject by subject name');
    sql.push(
      `INSERT INTO tutor_subjects (name, show_linked_books, is_enabled, created_at, updated_at)
       SELECT ${qSubject}, 1, 1, ${now}, ${now}
       WHERE NOT EXISTS (
         SELECT 1 FROM tutor_subjects WHERE name = ${qSubject}
       );`,
    );
    sql.push('');
  }

  for (const row of targetRows) {
    const qb = sqlValue(row.subject);
    const quickCfg = sqlValue(JSON.stringify(row.quickButtonConfig || {}));
    const categoryExpr = `(SELECT id FROM smart_book_categories WHERE name = ${qb} LIMIT 1)`;

    sql.push(`INSERT INTO smart_books (
  id, title, author, cover_image_url, pdf_url, pdf_key, total_pages, page_offset,
  processing_status, content_type, is_public, require_verification, category_id,
  quick_button_config, purchase_url, purchase_gift_credits, member_join_url, exam_type
) VALUES (
  ${sqlValue(row.id)},
  ${sqlValue(row.title)},
  ${sqlValue(row.author)},
  ${sqlValue(row.coverImageUrl)},
  ${sqlValue(row.pdfUrl)},
  ${sqlValue(row.pdfKey)},
  ${sqlValue(row.totalPages)},
  ${sqlValue(row.pageOffset)},
  'ready',
  'book',
  1,
  0,
  ${categoryExpr},
  ${quickCfg},
  ${sqlValue(row.purchaseUrl || '')},
  ${sqlValue(row.purchaseGiftCredits)},
  ${row.memberJoinUrl === null ? 'NULL' : sqlValue(toStr(row.memberJoinUrl))},
  ${row.examType === null || row.examType === undefined ? 'NULL' : sqlValue(row.examType)}
)
ON DUPLICATE KEY UPDATE
  title = VALUES(title),
  author = VALUES(author),
  cover_image_url = VALUES(cover_image_url),
  pdf_url = VALUES(pdf_url),
  pdf_key = VALUES(pdf_key),
  total_pages = VALUES(total_pages),
  page_offset = VALUES(page_offset),
  processing_status = VALUES(processing_status),
  content_type = VALUES(content_type),
  is_public = VALUES(is_public),
  require_verification = VALUES(require_verification),
  category_id = VALUES(category_id),
  quick_button_config = VALUES(quick_button_config),
  purchase_url = VALUES(purchase_url),
  purchase_gift_credits = VALUES(purchase_gift_credits),
  member_join_url = VALUES(member_join_url),
  exam_type = VALUES(exam_type);
`);

    sql.push(`INSERT INTO tutor_subject_books (subject_id, smart_book_id, sort_order, created_at, updated_at)
SELECT
  (SELECT id FROM tutor_subjects WHERE name = ${qb} LIMIT 1) AS subject_id,
  ${sqlValue(row.id)} AS smart_book_id,
  ${sqlValue(row.sortOrder)},
  ${now},
  ${now}
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM tutor_subject_books
  WHERE subject_id = (SELECT id FROM tutor_subjects WHERE name = ${qb} LIMIT 1)
    AND smart_book_id = ${sqlValue(row.id)}
);
`);
  }

  return sql;
}

async function main() {
  const importDir = path.dirname(dataPath);
  if (!fs.existsSync(importDir)) fs.mkdirSync(importDir, { recursive: true });

  if (!fs.existsSync(dataPath)) {
    console.error(`❌ 找不到 JSON 檔：${dataPath}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));
  const rows = normalizeRows(raw);

  const totalCount = rows.length;
  const bookRecords = rows.filter((r) => toStr(getValue(r, 'contentType', 'content_type', 'type')).toLowerCase() === 'book');
  const handoutRecords = rows.filter((r) => toStr(getValue(r, 'contentType', 'content_type', 'type')).toLowerCase() === 'handout');

  const picked = bookRecords.filter((r) => TARGET_IDS.has(toStr(getValue(r, 'id'))));

  const targetRows = picked
    .map((r) => {
      const title = toStr(getValue(r, 'title', 'bookTitle', 'name')) || '';
      const author = toStr(getValue(r, 'author', 'writer', 'authorName')) || '';
      const subject = classifySubject(title, author);
      const pdfUrl = toStr(getValue(r, 'pdfUrl', 'pdf_url'));
      const totalPages = toInt(getValue(r, 'totalPages', 'total_pages'), 0);
      const pageOffset = toInt(getValue(r, 'pageOffset', 'page_offset'), 0);
      const id = toInt(getValue(r, 'id'), 0);

      return {
        id,
        title,
        author,
        subject,
        contentType: toStr(getValue(r, 'contentType', 'content_type', 'type')),
        coverImageUrl: toStr(getValue(r, 'coverImageUrl', 'cover_image_url')),
        pdfUrl,
        pdfKey: extractPdfKey(pdfUrl),
        totalPages,
        pageOffset,
        quickButtonConfig: parseJsonObject(getValue(r, 'quickButtonConfig', 'quick_button_config')),
        purchaseUrl: toStr(getValue(r, 'purchaseUrl', 'purchase_url')) || '',
        purchaseGiftCredits: toInt(getValue(r, 'purchaseGiftCredits', 'purchase_gift_credits'), 0),
        memberJoinUrl: getValue(r, 'memberJoinUrl', 'member_join_url'),
        examType: toStr(getValue(r, 'examType', 'exam_type')),
      };
    })
    .filter((r) => !!r.subject && !!r.id);

  if (targetRows.length !== 8) {
    const missing = [...TARGET_IDS].filter((id) => !targetRows.find((r) => String(r.id) === id));
    if (missing.length) {
      console.warn(`⚠️ Warning: 本次篩選到的目標書本不足 8 本，缺少: ${missing.join(', ')}`);
    }
  }

  const countBySubject = {};
  for (const r of targetRows) {
    countBySubject[r.subject] = (countBySubject[r.subject] || 0) + 1;
  }

  const bookBySubject = targetRows.reduce((acc, r) => {
    if (!acc[r.subject]) acc[r.subject] = [];
    acc[r.subject].push(r);
    return acc;
  }, {});

  // assign sort_order (1..N inside each subject)
  const sortedRows = Object.values(bookBySubject).flatMap((arr) => {
    const subjectSorted = [...arr].sort((a, b) => a.id - b.id);
    return subjectSorted.map((r, idx) => ({
      ...r,
      sortOrder: idx + 1,
    }));
  });

  console.log('JSON path:', dataPath);
  console.log(`讀到 JSON 共幾筆: ${totalCount}`);
  console.log(`contentType=book 幾筆: ${bookRecords.length}`);
  console.log(`contentType=handout 幾筆: ${handoutRecords.length}`);
  console.log('將匯入 8 本正式書：');
  for (const r of sortedRows) console.log(`- ${r.id} ${r.title}`);
  console.log('分類會建立：');
  Object.entries(countBySubject).forEach(([k, v]) => console.log(`- ${k} (${v})`));
  console.log('tutor_subjects 會建立：');
  Object.entries(countBySubject).forEach(([k]) => console.log(`- ${k}`));
  console.log('每本書解析的 pdf_key：');
  sortedRows.forEach((r) => console.log(`- ${r.id} ${r.pdfKey}`));

  // 先補 subject 資訊，供 dry-run SQL 與執行模式使用
  const subjectToCategory = {};
  for (const subject of Object.keys(countBySubject)) {
    subjectToCategory[subject] = null;
  }

  if (isDryRun) {
    // dry-run: print SQL preview only
    // 先拿 id mapping（實際上 dry-run 不打 DB，所以 category_id 先用 0 佔位）
    const previewRows = sortedRows.map((r) => ({
      ...r,
      categoryId: 0,
      quickButtonConfig: r.quickButtonConfig,
    }));
    console.log('\n--- Dry-run SQL Preview ---');
    console.log(buildDryRunSql(previewRows).join('\n'));
    console.log('[DRY-RUN] 不執行 insert/update。\n');
    return;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('❌ 缺少 DATABASE_URL');
    process.exit(1);
  }

  const conn = await mysql.createConnection(databaseUrl);
  try {
    await conn.beginTransaction();

    const now = Date.now();

    for (const subject of Object.keys(countBySubject)) {
      const [catRows] = await conn.execute('SELECT id FROM smart_book_categories WHERE name = ? LIMIT 1', [subject]);
      let categoryId;
      if (catRows.length > 0) {
        categoryId = catRows[0].id;
      } else {
        const [catResult] = await conn.execute('INSERT INTO smart_book_categories (name) VALUES (?)', [subject]);
        categoryId = catResult.insertId;
      }

      const [subRows] = await conn.execute('SELECT id FROM tutor_subjects WHERE name = ? LIMIT 1', [subject]);
      let subjectId;
      if (subRows.length > 0) {
        subjectId = subRows[0].id;
        await conn.execute(
          'UPDATE tutor_subjects SET show_linked_books = 1, is_enabled = 1, updated_at = ? WHERE id = ?',
          [now, subjectId],
        );
      } else {
        const [subResult] = await conn.execute(
          'INSERT INTO tutor_subjects (name, show_linked_books, is_enabled, created_at, updated_at) VALUES (?, 1, 1, ?, ?)',
          [subject, now, now],
        );
        subjectId = subResult.insertId;
      }
      subjectToCategory[subject] = { categoryId, subjectId };
    }

    for (const row of sortedRows) {
      const map = subjectToCategory[row.subject];
      const categoryId = map?.categoryId || 0;
      const subjectId = map?.subjectId;

      await conn.execute(
        `INSERT INTO smart_books (
          id, title, author, cover_image_url, pdf_url, pdf_key,
          total_pages, page_offset, processing_status, content_type,
          is_public, require_verification, category_id,
          quick_button_config, purchase_url, purchase_gift_credits,
          member_join_url, exam_type
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          title = VALUES(title),
          author = VALUES(author),
          cover_image_url = VALUES(cover_image_url),
          pdf_url = VALUES(pdf_url),
          pdf_key = VALUES(pdf_key),
          total_pages = VALUES(total_pages),
          page_offset = VALUES(page_offset),
          processing_status = VALUES(processing_status),
          content_type = VALUES(content_type),
          is_public = VALUES(is_public),
          require_verification = VALUES(require_verification),
          category_id = VALUES(category_id),
          quick_button_config = VALUES(quick_button_config),
          purchase_url = VALUES(purchase_url),
          purchase_gift_credits = VALUES(purchase_gift_credits),
          member_join_url = VALUES(member_join_url),
          exam_type = VALUES(exam_type)
        `,
        [
          row.id,
          row.title,
          row.author,
          row.coverImageUrl,
          row.pdfUrl,
          row.pdfKey,
          row.totalPages,
          row.pageOffset,
          'ready',
          'book',
          1,
          0,
          categoryId,
          JSON.stringify(row.quickButtonConfig || {}),
          row.purchaseUrl || '',
          row.purchaseGiftCredits,
          row.memberJoinUrl ?? null,
          row.examType,
        ],
      );

      const [existsRows] = await conn.execute(
        'SELECT id FROM tutor_subject_books WHERE subject_id = ? AND smart_book_id = ? LIMIT 1',
        [subjectId, row.id],
      );
      if (existsRows.length === 0) {
        await conn.execute(
          'INSERT INTO tutor_subject_books (subject_id, smart_book_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [subjectId, row.id, row.sortOrder, now, now],
        );
      }
    }

    await conn.commit();
    console.log('✅ 匯入完成（已寫入 DB）');
  } catch (error) {
    await conn.rollback();
    console.error('❌ 匯入失敗，已 rollback：', error.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Unhandled Error:', err);
  process.exit(1);
});
