import { createConnection } from 'mysql2/promise';
import { readFileSync } from 'fs';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

// 讀取環境變數（從 .env 或直接從環境）
const DATABASE_URL = process.env.DATABASE_URL;
const BUILT_IN_FORGE_API_URL = process.env.BUILT_IN_FORGE_API_URL;
const BUILT_IN_FORGE_API_KEY = process.env.BUILT_IN_FORGE_API_KEY;

function ensureTrailingSlash(v) { return v.endsWith('/') ? v : v + '/'; }
function normalizeKey(k) { return k.replace(/^\/+/, ''); }

// 使用 storagePut 的方式：透過 Forge API 上傳（path 作為 query param）
async function uploadToStorage(fileKey, fileBuffer, contentType) {
  const key = normalizeKey(fileKey);
  const baseUrl = ensureTrailingSlash(BUILT_IN_FORGE_API_URL);
  const uploadUrl = new URL('v1/storage/upload', baseUrl);
  uploadUrl.searchParams.set('path', key);

  const blob = new Blob([fileBuffer], { type: contentType });
  const formData = new FormData();
  formData.append('file', blob, key.split('/').pop() ?? key);

  const response = await fetch(uploadUrl.toString(), {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${BUILT_IN_FORGE_API_KEY}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Upload failed: ${response.status} ${text}`);
  }

  const result = await response.json();
  console.log('Upload result:', JSON.stringify(result).substring(0, 200));
  return result;
}

const pdfs = [
  {
    localPath: '/home/ubuntu/upload/20251114102824924_151KK530AP082AA01資料庫應用（一）.pdf',
    bookId: 270002,
    title: '資料庫應用（一）',
    storageKey: 'smart-books/1776398605104-20251114102824924_151KK530AP082AA01 資料庫應用（一）.pdf',
  },
  {
    localPath: '/home/ubuntu/upload/20251205095318776_151KK530AP082AA02資料庫應用（二）.pdf',
    bookId: 300003,
    title: '資料庫應用（二）',
    storageKey: 'smart-books/1776439757210-20251205095318776_151KK530AP082AA02 資料庫應用（二）.pdf',
  },
  {
    localPath: '/home/ubuntu/upload/20251223140901224_151KK530AP082AA03資料庫應用（三）.pdf',
    bookId: 330001,
    title: '資料庫應用（三）',
    storageKey: 'smart-books/1776441004400-20251223140901224_151KK530AP082AA03 資料庫應用（三）.pdf',
  },
];

async function main() {
  const conn = await createConnection(DATABASE_URL);

  for (const pdf of pdfs) {
    console.log(`\n處理: ${pdf.title}`);
    const fileBuffer = readFileSync(pdf.localPath);
    console.log(`  檔案大小: ${(fileBuffer.length / 1024 / 1024).toFixed(2)} MB`);

    try {
      const result = await uploadToStorage(pdf.storageKey, fileBuffer, 'application/pdf');
      const pdfUrl = result.url || result.data?.url;
      if (!pdfUrl) {
        console.error('  ❌ 無法取得 URL:', JSON.stringify(result));
        continue;
      }
      console.log(`  ✅ 上傳成功: ${pdfUrl.substring(0, 80)}...`);

      // 更新資料庫
      await conn.execute(
        'UPDATE smart_books SET pdf_url = ?, pdf_key = ? WHERE id = ?',
        [pdfUrl, pdf.storageKey, pdf.bookId]
      );
      console.log(`  ✅ 資料庫已更新 (bookId=${pdf.bookId})`);
    } catch (err) {
      console.error(`  ❌ 錯誤:`, err.message);
    }
  }

  await conn.end();
  console.log('\n完成！');
}

main().catch(console.error);
