#!/usr/bin/env node
/**
 * Extract and split Manus HAR response JSON payloads.
 *
 * 目标:
 *  - 讀取 data/import/*.har (numeric 檔名)
 *  - 從 trpc response.content.text 取出 JSON
 *  - 依 API 輸出為對應的 JSON 檔
 *  - 預設為 dry-run，只做掃描，不寫檔
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = process.cwd();
const DEFAULT_IMPORT_DIR = path.resolve(ROOT_DIR, 'data', 'import');

const DEFAULT_TARGET_IDS = ['660012', '780001', '810001', '840001', '840002', '840003', '840004'];

const TARGET_ROUTES = {
  detail: 'tutorPublic.getBookDetail',
  chapters: 'tutorChat.getChapters',
  pageUrl: 'smartBookAdmin.getBookPageUrl',
  pageText: 'tutorPublic.getPageFullText',
  pagesContext: 'pdfManage.getPagesWithContext',
};

const SENSITIVE_KEYS = new Set(['headers', 'cookie', 'authorization', 'app_session_id']);

const args = Object.fromEntries(
  process.argv.slice(2).map((item) => {
    const eq = item.indexOf('=');
    if (eq === -1) {
      return [item.replace(/^--/, ''), true];
    }
    return [item.slice(2, eq), item.slice(eq + 1)];
  }),
);

const toBool = (v, fallback = false) => {
  if (v === undefined) return fallback;
  if (v === true || v === 'true' || v === '1') return true;
  if (v === false || v === 'false' || v === '0') return false;
  return fallback;
};

const parseBookIds = (raw) => {
  if (!raw) return [...DEFAULT_TARGET_IDS];
  return raw
    .split(',')
    .map((v) => String(v).trim())
    .filter(Boolean);
};

const getArg = (v, fallback) => (v === undefined || v === null || v === '' ? fallback : v);

if (args.help || args.h) {
  console.log(`
Usage:
  node scripts/extract-manus-book-har.mjs [--har-dir=data/import] [--import-dir=data/import] [--output-dir=data/import] \
    [--book-ids=660012,780001,810001,840001,840002,840003,840004] [--all] [--write]

Default:
  - DRY-RUN (no write)
  - parse only .har with numeric filename in import-dir / har-dir
  - default book ids: ${DEFAULT_TARGET_IDS.join(', ')}
  - use --all to include all numeric HAR files
`);
  process.exit(0);
}

const defaultDataImportDir = path.relative(ROOT_DIR, DEFAULT_IMPORT_DIR) || 'data/import';
const resolvedHarDirArg = getArg(args['har-dir'], getArg(args['import-dir'], defaultDataImportDir));
const importDir = path.resolve(resolvedHarDirArg);
const outputDir = path.resolve(getArg(args['output-dir'], path.relative(ROOT_DIR, importDir) || defaultDataImportDir));
const targetIds = new Set(parseBookIds(getArg(args['book-ids'], DEFAULT_TARGET_IDS.join(','))));
const includeAll = toBool(args.all, false);
const writeMode = toBool(args.write, false);
const dryRun = !writeMode;
const verbose = toBool(args.verbose, false);

const isNumericHar = (name) => /^\d+\.har$/i.test(name);

const listHarFiles = () => {
  if (!fs.existsSync(importDir)) {
    console.error(`❌ 找不到 import-dir: ${importDir}`);
    process.exit(1);
  }
  return fs.readdirSync(importDir).filter(isNumericHar).sort();
};

const readHarEntries = (filePath) => {
  const text = fs.readFileSync(filePath, 'utf-8');
  const har = JSON.parse(text);
  return har?.log?.entries || [];
};

const parseResponseText = (entry) => {
  const content = entry?.response?.content || {};
  const raw = content.text;
  if (typeof raw !== 'string') return '';
  if (content.encoding === 'base64') {
    try {
      return Buffer.from(raw, 'base64').toString('utf-8');
    } catch {
      return '';
    }
  }
  return raw;
};

const unwrapPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return payload;

  if (payload.result && typeof payload.result === 'object') {
    const result = payload.result;
    if (result.data && typeof result.data === 'object' && Object.prototype.hasOwnProperty.call(result.data, 'json')) {
      return result.data.json;
    }
    if (Object.prototype.hasOwnProperty.call(result, 'data')) return result.data;
    if (Object.prototype.hasOwnProperty.call(result, 'json')) return result.json;
  }

  if (payload.data && typeof payload.data === 'object' && Object.prototype.hasOwnProperty.call(payload.data, 'json')) {
    return payload.data.json;
  }

  if (Object.prototype.hasOwnProperty.call(payload, 'json')) return payload.json;

  return payload;
};

const stripSensitive = (obj, report) => {
  if (obj === null || typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => stripSensitive(item, report));
  }

  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowered = String(key).toLowerCase();
    if (SENSITIVE_KEYS.has(lowered)) {
      if (lowered === 'cookie' || lowered === 'authorization') {
        report.sensitive = true;
      }
      if (lowered === 'app_session_id') {
        report.sensitive = true;
      }
      if (lowered === 'headers') {
        report.sensitive = true;
      }
      continue;
    }
    out[key] = stripSensitive(value, report);
  }
  return out;
};

const pickBest = (list) => {
  if (!Array.isArray(list) || list.length === 0) return null;
  let best = null;

  for (const item of list) {
    if (!best) {
      best = item;
      continue;
    }
    if (item.startedAt > best.startedAt) {
      best = item;
      continue;
    }
    if (item.startedAt === best.startedAt && item.size > best.size) {
      best = item;
    }
  }

  return best;
};

const parseBookIdInput = (input) => {
  if (!input || typeof input !== 'object') return '';
  if (input.bookId !== undefined) return String(input.bookId);
  if (input.book_id !== undefined) return String(input.book_id);
  if (input.id !== undefined) return String(input.id);
  if (input.json && typeof input.json === 'object') {
    const nested = input.json;
    if (nested.bookId !== undefined) return String(nested.bookId);
    if (nested.book_id !== undefined) return String(nested.book_id);
    if (nested.id !== undefined) return String(nested.id);
  }
  return '';
};

const parsePageNo = (input) => {
  if (!input || typeof input !== 'object') return undefined;
  if (input.pageNumber !== undefined) return String(input.pageNumber);
  if (input.page_number !== undefined) return String(input.page_number);
  if (input.page !== undefined) return String(input.page);
  if (input.pageNo !== undefined) return String(input.pageNo);
  if (input.page_no !== undefined) return String(input.page_no);
  if (input.json && typeof input.json === 'object') {
    const nested = input.json;
    if (nested.pageNumber !== undefined) return String(nested.pageNumber);
    if (nested.page_number !== undefined) return String(nested.page_number);
    if (nested.page !== undefined) return String(nested.page);
    if (nested.pageNo !== undefined) return String(nested.pageNo);
    if (nested.page_no !== undefined) return String(nested.page_no);
  }
  return undefined;
};

const extractInput = (entry) => {
  const req = entry?.request || {};
  const candidates = [];

  try {
    const params = new URL(req.url || '').searchParams;
    const v = params.get('input');
    if (v) candidates.push(v);
  } catch {
    // ignore
  }

  if (Array.isArray(req.queryString)) {
    for (const q of req.queryString) {
      if (q?.name === 'input' && q.value !== undefined) candidates.push(q.value);
    }
  }

  if (req?.postData?.text) {
    candidates.push(req.postData.text);
  }

  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.input !== undefined) return parsed.input;
        if (parsed.json !== undefined) return parsed.json;
        return parsed;
      }
    } catch {
      try {
        const decoded = decodeURIComponent(raw);
        const parsed = JSON.parse(decoded);
        if (parsed && typeof parsed === 'object') {
          if (parsed.input !== undefined) return parsed.input;
          if (parsed.json !== undefined) return parsed.json;
          return parsed;
        }
      } catch {
        // ignore
      }
    }
  }

  return {};
};

const detectRoute = (entry) => {
  const url = entry?.request?.url || '';
  const marker = '/api/trpc/';
  const idx = url.indexOf(marker);
  if (idx < 0) return '';
  return url.slice(idx + marker.length).split('?')[0];
};

const run = () => {
  const allHar = listHarFiles();
  const harSet = new Set(allHar);

  console.log(`找到 HAR 檔：${allHar.length} 個`);

  const targetHar = includeAll ? allHar : allHar.filter((name) => targetIds.has(name.replace(/\.har$/i, '')));
  console.log(`目標書籍數：${includeAll ? targetHar.length : targetIds.size} 本`);

  const summaryPerBook = {};
  const globalMissing = new Set();
  const producedOutputs = new Set();
  let hasSensitive = false;

  for (const name of (includeAll ? allHar : [...targetIds].map((id) => `${id}.har`).filter((n) => harSet.has(n)))) {
    const bookId = name.replace(/\.har$/i, '');
    const harPath = path.join(importDir, name);
    const bookSummary = {
      bookId,
      harPath,
      hasBookDetail: false,
      hasChapters: false,
      chaptersCount: 0,
      hasPageUrl: false,
      hasPageText: false,
      hasPagesContext: false,
      missingApis: [],
      output: [],
    };

    const buckets = {
      detail: [],
      chapters: [],
      pageUrl: [],
      pageText: [],
      pagesContext: [],
    };

    const pageUrlMap = new Map(); // pageNo => candidate
    const pageTextMap = new Map();

    const entries = readHarEntries(harPath);

    for (const entry of entries) {
      const route = detectRoute(entry);

      if (!Object.values(TARGET_ROUTES).includes(route)) {
        continue;
      }

      const responseText = parseResponseText(entry);
      if (!responseText) {
        continue;
      }

      let parsed;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        continue;
      }

      const reqInput = extractInput(entry);
      const entryBookId = parseBookIdInput(reqInput);
      if (entryBookId && entryBookId !== bookId) {
        continue;
      }

      const response = unwrapPayload(parsed);
      const report = { sensitive: false };
      const clean = stripSensitive(response, report);
      if (report.sensitive) hasSensitive = true;

      const candidate = {
        payload: clean,
        startedAt: Date.parse(entry.startedDateTime || '') || 0,
        size: responseText.length,
      };

      if (route === TARGET_ROUTES.detail) {
        buckets.detail.push(candidate);
      } else if (route === TARGET_ROUTES.chapters) {
        buckets.chapters.push(candidate);
      } else if (route === TARGET_ROUTES.pageUrl) {
        const pageNo = parsePageNo(reqInput);
        if (String(pageNo || '') === '1') {
          const prev = pageUrlMap.get('1');
          if (!prev || candidate.startedAt > prev.startedAt || (candidate.startedAt === prev.startedAt && candidate.size > prev.size)) {
            pageUrlMap.set('1', candidate);
          }
        }
      } else if (route === TARGET_ROUTES.pageText) {
        const pageNo = parsePageNo(reqInput);
        if (String(pageNo || '') === '1') {
          const prev = pageTextMap.get('1');
          if (!prev || candidate.startedAt > prev.startedAt || (candidate.startedAt === prev.startedAt && candidate.size > prev.size)) {
            pageTextMap.set('1', candidate);
          }
        }
      } else if (route === TARGET_ROUTES.pagesContext) {
        buckets.pagesContext.push(candidate);
      }

      const allHeaders = entry?.response?.headers || [];
      const hasCookie = allHeaders.some((h) => String(h?.name || '').toLowerCase() === 'cookie');
      const hasAuth = allHeaders.some((h) => {
        const n = String(h?.name || '').toLowerCase();
        return n === 'authorization' || n === 'set-cookie';
      });
      if (hasCookie || hasAuth) hasSensitive = true;
    }

    const bookPageUrl = pageUrlMap.get('1');
    const bookPageText = pageTextMap.get('1');

    const detailBest = pickBest(buckets.detail);
    if (detailBest) {
      bookSummary.hasBookDetail = true;
      bookSummary.output.push(path.join(outputDir, `manus_book_${bookId}_detail.json`));
      if (writeMode) {
        fs.writeFileSync(path.join(outputDir, `manus_book_${bookId}_detail.json`), `${JSON.stringify(detailBest.payload, null, 2)}\n`, 'utf-8');
      }
    } else {
      bookSummary.missingApis.push(TARGET_ROUTES.detail);
      globalMissing.add(`${bookId}: ${TARGET_ROUTES.detail}`);
    }

    const chaptersBest = pickBest(buckets.chapters);
    if (chaptersBest) {
      bookSummary.hasChapters = true;
      const chapterPayload = chaptersBest.payload;
      if (Array.isArray(chapterPayload)) {
        bookSummary.chaptersCount = chapterPayload.length;
      } else if (chapterPayload && Array.isArray(chapterPayload.json)) {
        bookSummary.chaptersCount = chapterPayload.json.length;
      } else if (chapterPayload && Array.isArray(chapterPayload.chapters)) {
        bookSummary.chaptersCount = chapterPayload.chapters.length;
      }
      bookSummary.output.push(path.join(outputDir, `manus_book_${bookId}_chapters.json`));
      if (writeMode) {
        fs.writeFileSync(path.join(outputDir, `manus_book_${bookId}_chapters.json`), `${JSON.stringify(chaptersBest.payload, null, 2)}\n`, 'utf-8');
      }
    } else {
      bookSummary.missingApis.push(TARGET_ROUTES.chapters);
      globalMissing.add(`${bookId}: ${TARGET_ROUTES.chapters}`);
    }

    if (bookPageUrl) {
      bookSummary.hasPageUrl = true;
      bookSummary.output.push(path.join(outputDir, `manus_book_${bookId}_page_0001_url.json`));
      if (writeMode) {
        fs.writeFileSync(path.join(outputDir, `manus_book_${bookId}_page_0001_url.json`), `${JSON.stringify(bookPageUrl.payload, null, 2)}\n`, 'utf-8');
      }
    } else {
      bookSummary.missingApis.push(TARGET_ROUTES.pageUrl);
      globalMissing.add(`${bookId}: ${TARGET_ROUTES.pageUrl}`);
    }

    if (bookPageText) {
      bookSummary.hasPageText = true;
      bookSummary.output.push(path.join(outputDir, `manus_book_${bookId}_page_0001_text.json`));
      if (writeMode) {
        fs.writeFileSync(path.join(outputDir, `manus_book_${bookId}_page_0001_text.json`), `${JSON.stringify(bookPageText.payload, null, 2)}\n`, 'utf-8');
      }
    } else {
      bookSummary.missingApis.push(TARGET_ROUTES.pageText);
      globalMissing.add(`${bookId}: ${TARGET_ROUTES.pageText}`);
    }

    const pagesContextBest = pickBest(buckets.pagesContext);
    if (pagesContextBest) {
      bookSummary.hasPagesContext = true;
      bookSummary.output.push(path.join(outputDir, `manus_book_${bookId}_pages_context.json`));
      if (writeMode) {
        fs.writeFileSync(path.join(outputDir, `manus_book_${bookId}_pages_context.json`), `${JSON.stringify(pagesContextBest.payload, null, 2)}\n`, 'utf-8');
      }
    } else {
      bookSummary.missingApis.push(TARGET_ROUTES.pagesContext);
      globalMissing.add(`${bookId}: ${TARGET_ROUTES.pagesContext}`);
    }

    for (const f of bookSummary.output) {
      producedOutputs.add(f);
    }

    summaryPerBook[bookId] = bookSummary;
  }

  if (includeAll) {
    for (const target of targetIds) {
      const fileName = `${target}.har`;
      if (!harSet.has(fileName)) {
        globalMissing.add(`${target}: 未找到 HAR 檔`);
      }
    }
  } else {
    for (const target of targetIds) {
      const fileName = `${target}.har`;
      if (!harSet.has(fileName)) {
        globalMissing.add(`${target}: 未找到 HAR 檔`);
      }
    }
  }

  console.log('\n每本書 API 掃描結果');
  for (const [bookId, s] of Object.entries(summaryPerBook)) {
    console.log(`\nbookId: ${bookId}`);
    console.log(`  HAR: ${path.basename(s.harPath)}`);
    console.log(`  1) tutorPublic.getBookDetail: ${s.hasBookDetail ? '有' : '無'}`);
    console.log(`  2) tutorChat.getChapters: ${s.hasChapters ? '有' : '無'}${s.chaptersCount ? ` (count=${s.chaptersCount})` : ''}`);
    console.log(`  3) page_0001_url: ${s.hasPageUrl ? '有' : '無'}`);
    console.log(`  4) page_0001_text: ${s.hasPageText ? '有' : '無'}`);
    console.log(`  5) pages_context: ${s.hasPagesContext ? '有' : '無'}`);
  }

  console.log('\n缺少 API/檔案：');
  if (globalMissing.size === 0) {
    console.log('- 無');
  } else {
    for (const item of Array.from(globalMissing).sort()) {
      console.log(`- ${item}`);
    }
  }

  console.log('\n將輸出(或已輸出) JSON 檔案清單:');
  if (producedOutputs.size === 0) {
    console.log('- 無');
  } else {
    for (const f of Array.from(producedOutputs).sort()) {
      console.log(`- ${f}`);
    }
  }

  if (hasSensitive) {
    console.log('\n已略過敏感 headers');
  }

  if (dryRun) {
    console.log('\nDRY-RUN：未寫入檔案');
  } else {
    console.log(`\n已寫入：${outputDir}`);
  }

  if (verbose) {
    console.log(`\n掃描目錄: ${importDir}`);
    console.log(`輸出目錄: ${outputDir}`);
  }
};

run();
