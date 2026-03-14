/**
 * 慢速批次修復 extracted_text 為 null 的素材
 * 每次請求間隔 8 秒，避免觸發 goldensun 網站的 429 速率限制
 */
import mysql from 'mysql2/promise';
import { execFile } from 'child_process';
import { writeFileSync, unlinkSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

async function downloadAndExtract(fileUrl) {
  const tmpFile = join(tmpdir(), `exam_${Date.now()}.pdf`);
  try {
    const response = await fetch(fileUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/pdf,*/*',
        'Referer': 'https://goldensun.get.com.tw/',
      },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Download failed: ${response.status}`);
    const buffer = await response.arrayBuffer();
    writeFileSync(tmpFile, Buffer.from(buffer));
    
    const { stdout } = await execFileAsync('pdftotext', ['-layout', tmpFile, '-'], { timeout: 30000 });
    return stdout.trim();
  } finally {
    if (existsSync(tmpFile)) unlinkSync(tmpFile);
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL || '');
  
  // 只取 extracted_text 仍為 null 的素材
  const [sources] = await conn.execute(
    'SELECT id, title, file_url FROM ai_question_sources WHERE extracted_text IS NULL AND status = "ready" AND file_url IS NOT NULL ORDER BY id'
  );
  
  console.log(`找到 ${sources.length} 份需要修復的素材（慢速模式，每次間隔 8 秒）`);
  
  let success = 0, failed = 0;
  
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    console.log(`\n[${i + 1}/${sources.length}] 處理 [${source.id}] ${source.title}`);
    
    try {
      const text = await downloadAndExtract(source.file_url);
      if (!text || text.length < 50) {
        console.log(`  ⚠️ 提取文字過短 (${text?.length ?? 0} chars)，跳過`);
        failed++;
      } else {
        await conn.execute(
          'UPDATE ai_question_sources SET extracted_text = ? WHERE id = ?',
          [text.slice(0, 50000), source.id]
        );
        console.log(`  ✅ 成功提取 ${text.length} 字`);
        success++;
      }
    } catch (err) {
      console.error(`  ❌ 失敗: ${err.message}`);
      failed++;
    }
    
    // 每次請求後等待 8 秒（最後一筆不等）
    if (i < sources.length - 1) {
      console.log(`  ⏳ 等待 8 秒...`);
      await sleep(8000);
    }
  }
  
  console.log(`\n========== 完成！==========`);
  console.log(`成功: ${success}，失敗: ${failed}`);
  
  // 顯示還有多少 null
  const [remaining] = await conn.execute(
    'SELECT COUNT(*) as cnt FROM ai_question_sources WHERE extracted_text IS NULL AND status = "ready"'
  );
  console.log(`剩餘未修復: ${remaining[0].cnt} 份`);
  
  await conn.end();
}

main().catch(console.error);
