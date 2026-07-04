#!/usr/bin/env node
/**
 * Import supplemental data for Manus book 720001 (dry-run by default).
 *
 * - updates selected smart_books fields
 * - upserts smart_book_chapters
 * - does not write page_0001.pdf nor page_0001 text data
 */
import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'url';
import { config } from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
config({ path: path.resolve(__dirname, '../.env') });

const BOOK_ID = 720001;

const args = process.argv.slice(2);
const parsedArgs = Object.fromEntries(
  args.map((item) => {
    const eqIdx = item.indexOf('=');
    if (eqIdx === -1) {
      return [item.replace(/^--/, ''), true];
    }
    const key = item.slice(2, eqIdx);
    const value = item.slice(eqIdx + 1);
    return [key, value];
  }),
);

if (parsedArgs.help || parsedArgs.h) {
  console.log(`
Usage:
  node scripts/import-manus-book-720001-details.mjs \
    [--detail-file=path] \
    [--chapters-file=path] \
    [--page-url-file=path] \
    [--page-text-file=path] \
    [--unlock-chapters=true|false] \
    [--execute] \
    [--database-url=mysql://user:pass@host:3306/db] \
    [--db-host=127.0.0.1 --db-port=3306 --db-user=... --db-password=... --db-database=...]

Default:
  - DRY-RUN only (no write)
  - --execute -> 寫入 smart_books / smart_book_chapters
  - --unlock-chapters=true -> 所有章節 access_type=free, points_required=0
`);
  process.exit(0);
}

const resolvePath = (value, fallback) => {
  const p = value || fallback;
  if (!p) throw new Error(`缺少路徑參數，且 fallback 為空: ${fallback}`);
  return path.resolve(process.cwd(), p);
};

const toBool = (value, defaultValue = false) => {
  if (value === undefined) return defaultValue;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return defaultValue;
};

const toInt = (value, fallback = null) => {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  return Number.isInteger(num) ? num : fallback;
};

const toText = (value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return String(value);
};

const toNullableText = (value) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text.length === 0 ? null : text;
};

const toBoolForDb = (value, fallback = 0) => {
  const num = Number(value);
  if (num === 0) return 0;
  if (num === 1) return 1;
  return fallback;
};

const normalizeJson = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.result?.data?.json)) return value.result.data.json;
  if (Array.isArray(value?.result?.data)) return value.result.data;
  if (Array.isArray(value?.result)) return value.result;
  if (Array.isArray(value?.data)) return value.data;
  return [];
};

const extractPayload = (value) => {
  if (!value) return null;
  if (value.result?.data?.json) return value.result.data.json;
  return value;
};

const getField = (obj, ...keys) => {
  for (const key of keys) {
    if (obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined) {
      return obj[key];
    }
  }
  return undefined;
};

const normalizeAccessType = (value) => {
  if (value === 'free' || value === 'points' || value === 'paid') return value;
  return 'free';
};

function formatValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'string') {
    const s = value.replace(/\n/g, '\\n');
    return s.length > 80 ? `${s.slice(0, 77)}...` : s;
  }
  return String(value);
}

const bookId = BOOK_ID;
const databaseUrlArg = parsedArgs['database-url'];
const dbHostArg = parsedArgs['db-host'];
const dbPortArg = parsedArgs['db-port'];
const dbUserArg = parsedArgs['db-user'];
const dbPasswordArg = parsedArgs['db-password'];
const dbDatabaseArg = parsedArgs['db-database'];

const buildDbConfig = () => {
  if (databaseUrlArg) {
    return { uri: databaseUrlArg };
  }

  if (process.env.DATABASE_URL) {
    return { uri: process.env.DATABASE_URL };
  }

  const user = dbUserArg || process.env.MYSQL_USER || process.env.DB_USER || 'root';
  const password = dbPasswordArg || process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD || '';
  const database = dbDatabaseArg || process.env.MYSQL_DATABASE || process.env.DATABASE || process.env.DB_NAME;
  const host = dbHostArg || process.env.MYSQL_HOST || process.env.DB_HOST || process.env.DATABASE_HOST || '127.0.0.1';
  const port = Number(dbPortArg || process.env.MYSQL_PORT || process.env.DB_PORT || 3306);

  return {
    host,
    port,
    user,
    password,
    database: database || 'ai_tutor',
  };
};

async function main() {
  const detailPath = resolvePath(parsedArgs['detail-file'], 'data/import/manus_book_720001_detail.json');
  const chaptersPath = resolvePath(parsedArgs['chapters-file'], 'data/import/manus_book_720001_chapters.json');
  const pageUrlPath = resolvePath(parsedArgs['page-url-file'], 'data/import/manus_book_720001_page_0001_url.json');
  const pageTextPath = resolvePath(parsedArgs['page-text-file'], 'data/import/manus_book_720001_page_0001_text.json');

  const unlockChapters = toBool(parsedArgs['unlock-chapters'], false);
  const isDryRun = !toBool(parsedArgs.execute, false);

  if (!fs.existsSync(detailPath)) {
    console.error(`❌ 找不到 detail json: ${detailPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(chaptersPath)) {
    console.error(`❌ 找不到 chapters json: ${chaptersPath}`);
    process.exit(1);
  }

  const detailRaw = JSON.parse(fs.readFileSync(detailPath, 'utf-8'));
  const detail = extractPayload(detailRaw);
  if (!detail) {
    console.error(`❌ detail json 格式不符: ${detailPath}`);
    process.exit(1);
  }

  const detailId = toInt(getField(detail, 'id'), null);
  if (detailId !== bookId) {
    console.error(`❌ detail json 的 id(${detailId ?? 'undefined'}) 非 ${bookId}`);
    process.exit(1);
  }

  const requestedBookUpdates = {
    description: toNullableText(getField(detail, 'description', 'desc')),
    teacher_bio: toNullableText(getField(detail, 'teacherBio', 'teacher_bio')),
    md_shared_search: toBoolForDb(getField(detail, 'mdSharedSearch', 'md_shared_search'), 0),
    use_md_text: toBoolForDb(getField(detail, 'useMdText', 'use_md_text'), 1),
    sort_order: toInt(getField(detail, 'sortOrder', 'sort_order'), 0),
    structure_level: toInt(getField(detail, 'structureLevel', 'structure_level'), 2),
    processing_step: toNullableText(getField(detail, 'processingStep', 'processing_step')),
    has_page_numbers: toBoolForDb(getField(detail, 'hasPageNumbers', 'has_page_numbers'), 1),
    language: toText(getField(detail, 'language', 'lang')) || 'zh',
    verification_mode: toText(getField(detail, 'verificationMode', 'verification_mode')) || 'both',
    verification_valid_days: toInt(getField(detail, 'verificationValidDays', 'verification_valid_days'), 30),
    purchase_url: toNullableText(getField(detail, 'purchaseUrl', 'purchase_url')),
    member_join_url: toNullableText(getField(detail, 'memberJoinUrl', 'member_join_url')),
    exam_type: toNullableText(getField(detail, 'examType', 'exam_type')),
  };

  const chaptersRaw = JSON.parse(fs.readFileSync(chaptersPath, 'utf-8'));
  const chapters = normalizeJson(chaptersRaw);
  const normalizedChapters = [...new Map(chapters.filter(Boolean).map((row) => [String(getField(row, 'id') ?? ''), row])).values()]
    .map((row) => {
      const id = toInt(getField(row, 'id'), null);
      return {
        id,
        chapter_number: toInt(getField(row, 'chapterNumber', 'chapter_number'), null),
        title: toText(getField(row, 'title')) || '',
        start_page: toInt(getField(row, 'startPage', 'start_page'), null),
        end_page: toInt(getField(row, 'endPage', 'end_page'), null),
        summary: toNullableText(getField(row, 'summary')),
        guide_questions: getField(row, 'guideQuestions', 'guide_questions') ?? null,
        parent_chapter_id: toInt(getField(row, 'parentChapterId', 'parent_chapter_id'), null),
        sort_order: toInt(getField(row, 'sortOrder', 'sort_order'), 0),
        access_type: normalizeAccessType(String(toText(getField(row, 'accessType', 'access_type') || 'free').toLowerCase())),
        points_required: toInt(getField(row, 'pointsRequired', 'points_required'), 0),
      };
    })
    .filter((row) => row.id !== null && row.chapter_number !== null && row.start_page !== null && row.end_page !== null);

  const chapterIdSet = new Set(normalizedChapters.map((row) => row.id));
  const chapterList = normalizedChapters.filter((row) => !Number.isNaN(row.id));

  const missingParents = chapterList
    .filter((row) => row.parent_chapter_id !== null && !chapterIdSet.has(row.parent_chapter_id))
    .map((row) => ({
      id: row.id,
      title: row.title,
      parent_chapter_id: row.parent_chapter_id,
    }));

  const chapterJsonCount = chapterList.length;

  const pageUrlFileExists = fs.existsSync(pageUrlPath);
  const pageTextFileExists = fs.existsSync(pageTextPath);
  const pageUrlRaw = pageUrlFileExists ? JSON.parse(fs.readFileSync(pageUrlPath, 'utf-8')) : null;
  const pageUrl = extractPayload(pageUrlRaw)?.url || extractPayload(pageUrlRaw)?.data?.url;
  const pageTextRaw = pageTextFileExists ? JSON.parse(fs.readFileSync(pageTextPath, 'utf-8')) : null;
  const hasPageTextPayload = !!extractPayload(pageTextRaw);

  const dbConfig = buildDbConfig();
  if (!dbConfig || (dbConfig.uri ? false : !dbConfig.host || !dbConfig.user || !dbConfig.database)) {
    console.error('❌ DB 設定不足');
    process.exit(1);
  }

  const conn = dbConfig.uri
    ? await mysql.createConnection({ uri: dbConfig.uri })
    : await mysql.createConnection(dbConfig);

  try {
    const [bookRows] = await conn.execute(
      `SELECT id, description, teacher_bio, md_shared_search, use_md_text, sort_order, structure_level,
              processing_step, has_page_numbers, language, verification_mode, verification_valid_days,
              purchase_url, member_join_url, exam_type, category_id, pdf_url, pdf_key, cover_image_url,
              total_pages, content_type, is_public
         FROM smart_books
        WHERE id = ?
        LIMIT 1`,
      [bookId],
    );

    const bookExists = Array.isArray(bookRows) && bookRows.length > 0;
    const currentBook = bookExists ? bookRows[0] : null;

    const updateableFields = Object.keys(requestedBookUpdates);
    const toUpdate = [];
    for (const key of updateableFields) {
      const requested = requestedBookUpdates[key];
      const current = currentBook?.[key] ?? null;
      const changed = bookExists
        ? String(current ?? '') !== String(requested ?? '')
        : true;
      if (changed) {
        toUpdate.push({
          key,
          current: formatValue(current),
          incoming: formatValue(requested),
        });
      }
    }

    const ids = chapterList.map((row) => row.id);
    let existingChapterIds = new Set();
    if (ids.length > 0) {
      const placeholder = ids.map(() => '?').join(',');
      const [existingRows] = await conn.execute(
        `SELECT id FROM smart_book_chapters WHERE book_id = ? AND id IN (${placeholder})`,
        [bookId, ...ids],
      );
      existingChapterIds = new Set(existingRows.map((row) => row.id));
    }

    const updateCount = existingChapterIds.size;
    const insertCount = chapterList.length - updateCount;

    const [cacheTables] = await conn.execute(
      `SELECT TABLE_NAME
         FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME IN ('page_text_cache', 'page_ai_response_cache', 'smart_book_ai_cache')`,
    );
    const cacheTableSet = new Set(cacheTables.map((row) => row.TABLE_NAME));

    const [chapterAnyRows] = await conn.execute(
      'SELECT COUNT(*) AS cnt FROM smart_book_chapters WHERE book_id = ? LIMIT 1',
      [bookId],
    );
    const existingBookChapterCount = Number(chapterAnyRows?.[0]?.cnt || 0);

    console.log('=== Manus 720001 補充資料 dry-run 報告 ===');
    console.log(`1. smart_books id=${bookId} 是否存在: ${bookExists ? '是' : '否'}`);
    if (currentBook) {
      console.log(`   保留欄位（不覆蓋）: category_id=${currentBook.category_id}, pdf_url=${currentBook.pdf_url}, pdf_key=${currentBook.pdf_key}, cover_image_url=${currentBook.cover_image_url}, total_pages=${currentBook.total_pages}, content_type=${currentBook.content_type}, is_public=${currentBook.is_public}`);
    }

    console.log(`2. 會更新 smart_books 欄位: ${bookExists ? toUpdate.length : '無法預估（書本不存在）'}`);
    if (bookExists) {
      for (const item of toUpdate) {
        console.log(`   - ${item.key}: ${item.current} -> ${item.incoming}`);
      }
    }

    console.log(`3. 章節 JSON 共 ${chapterJsonCount} 筆`);
    if (missingParents.length === 0) {
      console.log('4. parentChapterId 對應完整：是');
    } else {
      console.log(`4. parentChapterId 對應完整：否（${missingParents.length} 筆缺漏）`);
      for (const miss of missingParents.slice(0, 10)) {
        console.log(`   - chapter_id=${miss.id}（${miss.title}）parentChapterId=${miss.parent_chapter_id}`);
      }
      if (missingParents.length > 10) {
        console.log(`   - ... 另 ${missingParents.length - 10} 筆缺漏`);
      }
    }

    console.log(`5. 會新增 smart_book_chapters: ${insertCount}`);
    console.log(`6. 會更新 smart_book_chapters: ${updateCount}`);
    console.log(`   - 目前 smart_book_chapters 已有 ${existingBookChapterCount} 筆（book_id=${bookId}）`);

    console.log('7. 本地是否有 page text/page cache 相關表：');
    ['page_text_cache', 'page_ai_response_cache', 'smart_book_ai_cache'].forEach((name) => {
      console.log(`   - ${name}: ${cacheTableSet.has(name) ? '存在' : '不存在'}`);
    });

    console.log(`8. page_0001.pdf 僅作 page-level 參考：${pageUrl ? '是' : '否（未提供）'}`);
    if (pageUrl) {
      console.log(`   - page_0001.pdf 來源: ${pageUrl}`);
    }

    console.log('9. page_0001 text 目前僅檢查 payload 檔存在性，不匯入 DB');
    console.log(`   - page_0001_url 檔案存在: ${pageUrlFileExists ? '是' : '否'}; payload 可解析: ${pageUrl ? '是' : '否'}`);
    console.log(`   - page_0001_text 檔案存在: ${pageTextFileExists ? '是' : '否'}; payload 可解析: ${hasPageTextPayload ? '是' : '否'}`);
    console.log(`   - 智慧解析規則: page cache 相關表存在即可，待未來匯入頁面時再判斷`);

    console.log(`10. script 路徑: ${path.resolve(__dirname, 'import-manus-book-720001-details.mjs')}`);
    console.log(`   - --unlock-chapters=${unlockChapters ? 'true' : 'false'}（${unlockChapters ? '章節改為 free/0' : '保留 Manus 原始 accessType / pointsRequired'})`);

    console.log('11. smart_books 目標欄位限制：category_id/pdfs/cover/總頁數/content_type/is_public 均不變更（保留本地既有匯入結果）。');
    console.log(`12. 本次為 dry-run，未寫入 DB；請確認無誤後再以 --execute 執行。`);

    if (!isDryRun && !bookExists) {
      console.error(`❌ --execute 需要 smart_books.id=${bookId} 已存在。請先建立此書本後再重新執行。`);
      process.exit(1);
    }

    if (!isDryRun && bookExists) {
      console.log('--- 開始正式寫入 ---');

      await conn.beginTransaction();
      try {
        const updateSql = `
          UPDATE smart_books
             SET description = ?,
                 teacher_bio = ?,
                 md_shared_search = ?,
                 use_md_text = ?,
                 sort_order = ?,
                 structure_level = ?,
                 processing_step = ?,
                 has_page_numbers = ?,
                 language = ?,
                 verification_mode = ?,
                 verification_valid_days = ?,
                 purchase_url = ?,
                 member_join_url = ?,
                 exam_type = ?
           WHERE id = ?
        `;

        if (toUpdate.length > 0) {
          await conn.execute(updateSql, [
            requestedBookUpdates.description,
            requestedBookUpdates.teacher_bio,
            requestedBookUpdates.md_shared_search,
            requestedBookUpdates.use_md_text,
            requestedBookUpdates.sort_order,
            requestedBookUpdates.structure_level,
            requestedBookUpdates.processing_step,
            requestedBookUpdates.has_page_numbers,
            requestedBookUpdates.language,
            requestedBookUpdates.verification_mode,
            requestedBookUpdates.verification_valid_days,
            requestedBookUpdates.purchase_url,
            requestedBookUpdates.member_join_url,
            requestedBookUpdates.exam_type,
            bookId,
          ]);
        }

        const upsertSql = `
          INSERT INTO smart_book_chapters (
            id, book_id, chapter_number, title, start_page, end_page,
            summary, guide_questions, parent_chapter_id, sort_order, access_type, points_required
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            chapter_number = VALUES(chapter_number),
            title = VALUES(title),
            start_page = VALUES(start_page),
            end_page = VALUES(end_page),
            summary = VALUES(summary),
            guide_questions = VALUES(guide_questions),
            sort_order = VALUES(sort_order),
            parent_chapter_id = VALUES(parent_chapter_id),
            access_type = VALUES(access_type),
            points_required = VALUES(points_required)
        `;

        for (const row of chapterList) {
          const accessType = unlockChapters ? 'free' : row.access_type;
          const pointsRequired = unlockChapters ? 0 : row.points_required;
          const guideQuestionsJson =
            row.guide_questions == null
              ? null
              : typeof row.guide_questions === 'string'
                ? row.guide_questions
                : JSON.stringify(row.guide_questions);

          await conn.execute(upsertSql, [
            row.id,
            bookId,
            row.chapter_number,
            row.title,
            row.start_page,
            row.end_page,
            row.summary,
            guideQuestionsJson,
            row.parent_chapter_id,
            row.sort_order,
            accessType,
            pointsRequired,
          ]);
        }

        await conn.commit();
        console.log('✅ 寫入完成（已 commit）');
      } catch (err) {
        await conn.rollback();
        console.error(`❌ 寫入失敗，已 rollback: ${err.message}`);
        process.exit(1);
      }
    }
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error('Unhandled Error:', error);
  process.exit(1);
});
