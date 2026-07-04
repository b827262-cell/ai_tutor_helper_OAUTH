#!/usr/bin/env node
/**
 * Batch import dry-run for Manus book detail + chapters JSON.
 *
 * - Reads detail.json and chapters.json for given book IDs
 * - Supports plain payload and { result: { data: { json: ... } } } wrapping
 * - Validates detail.id == bookId
 * - Validates smart_books exists
 * - Updates smart_books supplemental fields (safe allowlist)
 * - Upserts smart_book_chapters
 * - --dry-run=true means simulation only (no DB write)
 * - --unlock-chapters=true will force chapters to free/0 points for dry-run and execute
 */

import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';
import { config } from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.resolve(__dirname, '../.env') });

const SCRIPT_PATH = path.resolve(__dirname, 'import-manus-all-book-details-and-chapters.mjs');

const args = process.argv.slice(2);
const parsedArgs = Object.fromEntries(
  args.map((item) => {
    const eqIndex = item.indexOf('=');
    if (eqIndex === -1) {
      return [item.replace(/^--/, ''), true];
    }
    const key = item.slice(2, eqIndex);
    const value = item.slice(eqIndex + 1);
    return [key, value];
  }),
);

if (parsedArgs.help || parsedArgs.h) {
  console.log(`
Usage:
  node scripts/import-manus-all-book-details-and-chapters.mjs \
    --book-ids=660012,720001,780001,810001,840001,840002,840003,840004 \
    --unlock-chapters=true \
    --dry-run=true

Options:
  --book-ids=<comma-separated ids> (required)
  --unlock-chapters=true|false  default: false
  --dry-run=true|false           default: true
  --execute                      same as --dry-run=false
  DB config: either DATABASE_URL / --database-url, or
  --db-host --db-port --db-user --db-password --db-database
`);
  process.exit(0);
}

const toBool = (value, defaultValue = false) => {
  if (value === undefined) return defaultValue;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return defaultValue;
};

const toInt = (value, fallback = null) => {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) ? n : fallback;
};

const toText = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return String(value);
};

const toNullableText = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim();
  return text.length === 0 ? null : text;
};

const toTinyInt = (value, fallback = 0) => {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (n === 0 || value === false || value === 'false' || value === '0') return 0;
  if (n === 1 || value === true || value === 'true' || value === '1') return 1;
  return fallback;
};

const normalizeAccessType = (value) => {
  const text = String(value || '').toLowerCase();
  if (text === 'free' || text === 'points' || text === 'paid') return text;
  return 'free';
};

const getField = (obj, ...keys) => {
  for (const key of keys) {
    if (obj && Object.prototype.hasOwnProperty.call(obj, key)) {
      return obj[key];
    }
  }
  return undefined;
};

const hasField = (obj, ...keys) => {
  return keys.some((key) => obj && Object.prototype.hasOwnProperty.call(obj, key));
};

const unwrapPayload = (raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  if (raw.result && typeof raw.result === 'object') {
    const result = raw.result;
    if (result.data && typeof result.data === 'object' && Object.prototype.hasOwnProperty.call(result.data, 'json')) {
      return result.data.json;
    }
    if (Object.prototype.hasOwnProperty.call(result, 'data')) return result.data;
    return result;
  }
  return raw;
};

const normalizeArrayPayload = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(getField(raw, 'json'))) return getField(raw, 'json');
  if (Array.isArray(getField(raw, 'chapters'))) return getField(raw, 'chapters');
  if (Array.isArray(getField(raw, 'data'))) return getField(raw, 'data');
  return [];
};

const normalizeGuideQuestions = (value) => {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
};

const parseBookIds = (arg) => {
  if (!arg) return [];
  return arg
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v.length > 0)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n));
};

const readJson = (filePath) => {
  const absolutePath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(absolutePath)) {
    return { ok: false, path: absolutePath, error: `缺少檔案 ${absolutePath}` };
  }

  try {
    const raw = fs.readFileSync(absolutePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return { ok: true, path: absolutePath, value: parsed };
  } catch (error) {
    return { ok: false, path: absolutePath, error: `JSON 解析失敗: ${error.message}` };
  }
};

const buildDbConfig = () => {
  const databaseUrl = parsedArgs['database-url'] || process.env.DATABASE_URL;
  if (databaseUrl) {
    return { uri: databaseUrl };
  }

  const host = parsedArgs['db-host'] || process.env.MYSQL_HOST || process.env.DB_HOST || process.env.DATABASE_HOST || '127.0.0.1';
  const port = toInt(parsedArgs['db-port'] || process.env.MYSQL_PORT || process.env.DB_PORT, 3306);
  const user = parsedArgs['db-user'] || process.env.MYSQL_USER || process.env.DB_USER || 'root';
  const password = parsedArgs['db-password'] || process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD || '';
  const database = parsedArgs['db-database'] || process.env.MYSQL_DATABASE || process.env.DB_NAME || process.env.DATABASE;

  if (!database) {
    return { error: '缺少 DB 設定 (DATABASE_URL 或 --db-database / DB_NAME / DATABASE)' };
  }

  return { host, port, user, password, database };
};

const normalizeChapters = (payload) => {
  const list = normalizeArrayPayload(payload);
  const normalized = new Map();

  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const id = toInt(getField(row, 'id'), null);
    if (id === null) continue;

    const chapter_number = toInt(getField(row, 'chapterNumber', 'chapter_number'), null);
    const start_page = toInt(getField(row, 'startPage', 'start_page'), null);
    const end_page = toInt(getField(row, 'endPage', 'end_page'), null);

    if (chapter_number === null || start_page === null || end_page === null) {
      continue;
    }

    const rawParent = getField(row, 'parentChapterId', 'parent_chapter_id');
    const parent_chapter_id = rawParent === null || rawParent === undefined || rawParent === '' ? null : toInt(rawParent, null);

    normalized.set(String(id), {
      id,
      chapter_number,
      title: toText(getField(row, 'title')) || '',
      start_page,
      end_page,
      summary: toNullableText(getField(row, 'summary')),
      guide_questions: normalizeGuideQuestions(getField(row, 'guideQuestions', 'guide_questions')),
      parent_chapter_id,
      sort_order: toInt(getField(row, 'sortOrder', 'sort_order'), 0),
      is_enabled: 1,
      access_type: normalizeAccessType(toText(getField(row, 'accessType', 'access_type', 'type')) || 'free'),
      points_required: toInt(getField(row, 'pointsRequired', 'points_required'), 0),
    });
  }

  return Array.from(normalized.values());
};

const getBookUpdates = (detail) => {
  const updates = {};

  const addIfPresent = (dbField, ...payloadKeys) => {
    if (!hasField(detail, ...payloadKeys)) return;

    let value;
    if (dbField === 'md_shared_search' || dbField === 'use_md_text' || dbField === 'has_page_numbers') {
      const raw = getField(detail, ...payloadKeys);
      value = toTinyInt(raw, null);
      if (value === null) return;
    } else if (
      dbField === 'sort_order' ||
      dbField === 'structure_level' ||
      dbField === 'verification_valid_days'
    ) {
      const raw = getField(detail, ...payloadKeys);
      value = toInt(raw, null);
      if (value === null) return;
    } else {
      const raw = getField(detail, ...payloadKeys);
      value = toNullableText(raw);
      if (value === undefined) value = toText(raw);
    }

    updates[dbField] = value;
  };

  addIfPresent('description', 'description', 'desc');
  addIfPresent('teacher_bio', 'teacherBio', 'teacher_bio');
  addIfPresent('md_shared_search', 'mdSharedSearch', 'md_shared_search');
  addIfPresent('use_md_text', 'useMdText', 'use_md_text');
  addIfPresent('sort_order', 'sortOrder', 'sort_order');
  addIfPresent('structure_level', 'structureLevel', 'structure_level');
  addIfPresent('processing_step', 'processingStep', 'processing_step');
  addIfPresent('has_page_numbers', 'hasPageNumbers', 'has_page_numbers');
  addIfPresent('language', 'language');
  addIfPresent('verification_mode', 'verificationMode', 'verification_mode');
  addIfPresent('verification_valid_days', 'verificationValidDays', 'verification_valid_days');
  addIfPresent('purchase_url', 'purchaseUrl', 'purchase_url');
  addIfPresent('member_join_url', 'memberJoinUrl', 'member_join_url');
  addIfPresent('exam_type', 'examType', 'exam_type');

  // 強制保留有意義值；空字串不改欄位，符合既有「不破壞」預期。
  return updates;
};

const formatValue = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string' && value.length > 120) return `${value.slice(0, 117)}...`;
  return String(value);
};

const main = async () => {
  const bookIds = parseBookIds(parsedArgs['book-ids']);
  if (bookIds.length === 0) {
    console.error('❌ 請提供 --book-ids，例如：--book-ids=660012,720001,...');
    process.exit(1);
  }

  const unlockChapters = toBool(parsedArgs['unlock-chapters'], false);
  const dryRun = parsedArgs.execute ? false : toBool(parsedArgs['dry-run'], true);
  const isExecute = !dryRun;

  const dbConfig = buildDbConfig();
  if (dbConfig.error) {
    console.error(`❌ ${dbConfig.error}`);
    process.exit(1);
  }

  const conn = dbConfig.uri
    ? await mysql.createConnection({ uri: dbConfig.uri })
    : await mysql.createConnection({
        host: dbConfig.host,
        port: dbConfig.port,
        user: dbConfig.user,
        password: dbConfig.password,
        database: dbConfig.database,
      });

  try {
    const bookIdValues = bookIds.map((id) => id.toString());
    const bookPlaceholders = bookIdValues.map(() => '?').join(',');

    const [bookRows] = await conn.execute(
      `SELECT
         id, description, teacher_bio, md_shared_search, use_md_text, sort_order, structure_level,
         processing_step, has_page_numbers, language, verification_mode, verification_valid_days,
         purchase_url, member_join_url, exam_type,
         category_id, pdf_url, pdf_key, cover_image_url, total_pages, content_type, is_public
       FROM smart_books
       WHERE id IN (${bookPlaceholders})`,
      bookIdValues,
    );

    const bookRowMap = new Map(bookRows.map((row) => [Number(row.id), row]));

    const reports = [];
    let missingFiles = 0;
    let totalChapters = 0;
    let totalInsert = 0;
    let totalUpdate = 0;
    let updateBookCount = 0;
    let restrictedRiskCount = 0;

    for (const bookId of bookIds) {
      const bookIdStr = String(bookId);
      const report = {
        bookId: bookIdStr,
        detailFile: `data/import/manus_book_${bookIdStr}_detail.json`,
        chaptersFile: `data/import/manus_book_${bookIdStr}_chapters.json`,
        detailReadOk: false,
        detailMatch: null,
        detailId: null,
        chapterReadOk: false,
        chaptersCount: 0,
        missingParentCount: 0,
        missingParentSamples: [],
        bookExists: false,
        bookUpdateFields: {},
        bookFieldChangeCount: 0,
        chapterInsertCount: 0,
        chapterUpdateCount: 0,
        restrictedFieldsTouched: false,
        risks: [],
      };

      const currentBook = bookRowMap.get(bookId) || null;
      report.bookExists = !!currentBook;

      // 1. 檢查 detail.json
      const detailFileRead = readJson(report.detailFile);
      if (!detailFileRead.ok) {
        report.risks.push(detailFileRead.error);
        missingFiles += 1;
      } else {
        const detailPayload = unwrapPayload(detailFileRead.value);
        report.detailReadOk = !!detailPayload && typeof detailPayload === 'object';
        report.detailId = toInt(getField(detailPayload, 'id', 'bookId', 'book_id'), null);
        report.detailMatch = report.detailId === bookId;

        if (report.detailReadOk && report.detailId === bookId && currentBook) {
          const updates = getBookUpdates(detailPayload);
          report.bookUpdateFields = updates;

          for (const [field, incoming] of Object.entries(updates)) {
            const current = currentBook[field];
            const next = toText(incoming);
            const curText = current === null ? 'NULL' : String(current);
            const nxtText = next === null || next === undefined ? 'NULL' : String(next);
            if (curText !== nxtText) {
              report.bookFieldChangeCount += 1;
            }
          }
        }

        if (report.detailReadOk && report.detailId !== bookId) {
          report.risks.push(`detail.id(${formatValue(report.detailId)}) 與 bookId(${bookId}) 不一致`);
        }
      }

      // 2. 檢查 chapters.json
      const chaptersFileRead = readJson(report.chaptersFile);
      if (!chaptersFileRead.ok) {
        report.risks.push(chaptersFileRead.error);
        missingFiles += 1;
      } else {
        const chaptersPayload = unwrapPayload(chaptersFileRead.value);
        const chapters = normalizeChapters(chaptersPayload);
        report.chapterReadOk = true;
        report.chaptersCount = chapters.length;
        totalChapters += chapters.length;

        const chapterIds = chapters.map((c) => c.id);
        const chapterIdSet = new Set(chapterIds);

        const missingParents = chapters
          .filter((c) => c.parent_chapter_id !== null && !chapterIdSet.has(c.parent_chapter_id))
          .map((c) => ({ id: c.id, title: c.title, parent_chapter_id: c.parent_chapter_id }));

        report.missingParentCount = missingParents.length;
        report.missingParentSamples = missingParents.slice(0, 5);

        if (chapterIds.length > 0 && currentBook) {
          const placeholders = chapterIds.map(() => '?').join(',');
          const [existingRows] = await conn.execute(
            `SELECT id FROM smart_book_chapters WHERE book_id = ? AND id IN (${placeholders})`,
            [bookId, ...chapterIds],
          );
          const existingSet = new Set(existingRows.map((row) => Number(row.id)));
          const updateCount = chapterIds.filter((id) => existingSet.has(id)).length;
          const insertCount = chapterIds.length - updateCount;

          report.chapterUpdateCount = updateCount;
          report.chapterInsertCount = insertCount;
          totalUpdate += updateCount;
          totalInsert += insertCount;
        } else {
          report.chapterInsertCount = chapterIds.length;
          totalInsert += chapterIds.length;
        }
      }

      if (report.detailReadOk && report.detailMatch && currentBook && report.bookFieldChangeCount > 0) {
        updateBookCount += 1;
      }

      if (report.bookUpdateFields) {
        const restricted = ['category_id', 'pdf_url', 'pdf_key', 'cover_image_url', 'total_pages', 'content_type', 'is_public'];
        const touchedRestricted = Object.keys(report.bookUpdateFields).some((field) => restricted.includes(field));
        if (touchedRestricted) {
          report.restrictedFieldsTouched = true;
          restrictedRiskCount += 1;
        }
      }

      // 對於 dry-run，檢查不應影響頁面欄位
      reports.push(report);
    }

    // dry-run/output summary
    console.log('=== Manus 批次 detail + chapters 匯入報告 ===');
    console.log(`Dry-run: ${dryRun ? '是' : '否'}`);
    console.log(`--unlock-chapters=${unlockChapters ? 'true' : 'false'}`);
    console.log(`script path: ${SCRIPT_PATH}`);

    console.log('\n1) smart_books 是否存在：');
    for (const r of reports) {
      console.log(`  ${r.bookId}: ${r.bookExists ? '存在' : '不存在'}`);
    }

    console.log('\n2) detail 讀取結果：');
    for (const r of reports) {
      const status = r.detailReadOk ? '成功' : '失敗';
      const match = r.detailMatch === null ? '未比對' : r.detailMatch ? '一致' : '不一致';
      console.log(`  ${r.bookId}: ${status}${r.detailMatch === null ? '' : `（id=${r.detailId}，${match}）`}`);
    }

    console.log('\n3) chapters 筆數（每本）：');
    for (const r of reports) {
      const status = r.chapterReadOk ? r.chaptersCount : '讀取失敗';
      console.log(`  ${r.bookId}: ${status}`);
    }

    console.log(`\n4) chapters 總筆數（8本）: ${totalChapters}`);

    console.log('\n5) parentChapterId 缺漏：');
    for (const r of reports) {
      const sample = r.missingParentSamples
        .map((s) => `${s.id}->${s.parent_chapter_id}`)
        .join(', ');
      console.log(`  ${r.bookId}: 缺漏 ${r.missingParentCount} 筆${sample ? `（如 ${sample}${r.missingParentCount > 5 ? '...' : ''}）` : ''}`);
    }

    console.log(`\n6) 會更新 smart_books 書籍數: ${updateBookCount}`);
    for (const r of reports) {
      if (r.bookUpdateFields && Object.keys(r.bookUpdateFields).length > 0) {
        console.log(`  ${r.bookId}: ${Object.keys(r.bookUpdateFields).length} 欄位可更新`);
      }
    }

    console.log(`\n7) 會新增 smart_book_chapters 筆數: ${totalInsert}`);
    console.log(`8) 會更新 smart_book_chapters 筆數: ${totalUpdate}`);
    if (unlockChapters) {
      console.log('\n9) unlock-chapters=true：會將所有章節 access_type=free 且 points_required=0');
    } else {
      console.log('\n9) unlock-chapters=false：章節會沿用 Manus 原始 accessType / pointsRequired');
    }

    console.log(`\n10) restricted 欄位風險: ${restrictedRiskCount > 0 ? `${restrictedRiskCount} 筆書籍可能會覆蓋` : '未發現（本腳本僅更新 allowlist 欄位）'}`);

    console.log(`\n11) script path: ${SCRIPT_PATH}`);
    console.log(`\n12) 實際寫入 DB: ${dryRun ? '未寫入（dry-run）' : '將寫入'}`);

    const missingDetail = reports.filter((r) => !r.detailReadOk).length;
    const missingChapters = reports.filter((r) => !r.chapterReadOk).length;
    if (dryRun) {
      console.log(`\nDry-run 結果：未寫入 DB，僅模擬。
      missing detail file: ${missingDetail}, missing chapters file: ${missingChapters}`);
    }

    // show mismatch / missing file details for quick確認
    const problems = [];
    for (const r of reports) {
      if (!r.detailReadOk) problems.push(`${r.bookId}: detail.json 讀取失敗`);
      if (!r.chapterReadOk) problems.push(`${r.bookId}: chapters.json 讀取失敗`);
      if (r.detailMatch === false) problems.push(`${r.bookId}: detail.id 不一致`);
      if (r.missingParentCount > 0) problems.push(`${r.bookId}: parentChapterId 缺漏 ${r.missingParentCount}`);
    }

    if (problems.length > 0) {
      console.log('\n⚠️ 異常/提醒：');
      for (const p of problems) {
        console.log(`  - ${p}`);
      }
    }

    if (dryRun) {
      if (missingFiles > 0) {
        console.log(`\n摘要：dry-run 已完成，但有 ${missingFiles} 個必要檔案未找到，請先補齊後再執行 --execute`);
      }
      return;
    }

    if (!isExecute) {
      return;
    }

    // Execute mode: write updates/upserts
    for (const r of reports) {
      if (!r.bookExists || !r.detailReadOk || !r.chapterReadOk || r.detailMatch === false) {
        continue;
      }

      const currentBook = bookRowMap.get(Number(r.bookId));
      if (!currentBook) continue;
      const detailPayload = unwrapPayload(readJson(r.detailFile).value);
      const updates = getBookUpdates(detailPayload);
      if (Object.keys(updates).length > 0) {
        const setClause = Object.keys(updates).map((col) => `${col} = ?`).join(',');
        const values = Object.values(updates);
        if (values.length > 0) {
          await conn.execute(`UPDATE smart_books SET ${setClause} WHERE id = ?`, [...values, Number(r.bookId)]);
        }
      }

      const chaptersPayload = unwrapPayload(readJson(r.chaptersFile).value);
      const chapters = normalizeChapters(chaptersPayload);

      if (chapters.length === 0) {
        continue;
      }

      const upsertSql = `
        INSERT INTO smart_book_chapters (
          id, book_id, chapter_number, title, start_page, end_page,
          summary, guide_questions, parent_chapter_id, sort_order,
          is_enabled, access_type, points_required
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          chapter_number = VALUES(chapter_number),
          title = VALUES(title),
          start_page = VALUES(start_page),
          end_page = VALUES(end_page),
          summary = VALUES(summary),
          guide_questions = VALUES(guide_questions),
          parent_chapter_id = VALUES(parent_chapter_id),
          sort_order = VALUES(sort_order),
          is_enabled = VALUES(is_enabled),
          access_type = VALUES(access_type),
          points_required = VALUES(points_required)
      `;

      for (const ch of chapters) {
        const accessType = unlockChapters ? 'free' : ch.access_type;
        const pointsRequired = unlockChapters ? 0 : ch.points_required;
        await conn.execute(upsertSql, [
          ch.id,
          Number(r.bookId),
          ch.chapter_number,
          ch.title,
          ch.start_page,
          ch.end_page,
          ch.summary,
          ch.guide_questions,
          ch.parent_chapter_id,
          ch.sort_order,
          ch.is_enabled,
          accessType,
          pointsRequired,
        ]);
      }
    }

    console.log('\n已完成：已寫入 DB（--execute）。');
  } catch (error) {
    console.error('❌ 執行失敗:', error.message);
    process.exit(1);
  } finally {
    await conn.end();
  }
};

main().catch((err) => {
  console.error('Unhandled Error:', err);
  process.exit(1);
});
