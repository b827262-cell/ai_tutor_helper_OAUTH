/**
 * 批次修復 extracted_text 為 null 的素材
 * 直接下載 PDF 並用 pdftotext 提取文字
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
    // 下載 PDF
    const response = await fetch(fileUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Download failed: ${response.status}`);
    const buffer = await response.arrayBuffer();
    writeFileSync(tmpFile, Buffer.from(buffer));
    
    // 提取文字
    const { stdout } = await execFileAsync('pdftotext', ['-layout', tmpFile, '-'], { timeout: 30000 });
    return stdout.trim();
  } finally {
    if (existsSync(tmpFile)) unlinkSync(tmpFile);
  }
}

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL || '');
  
  // 取得所有 extracted_text 為 null 的 ready 素材
  const [sources] = await conn.execute(
    'SELECT id, title, file_url, file_type FROM ai_question_sources WHERE extracted_text IS NULL AND status = "ready" AND file_url IS NOT NULL ORDER BY id LIMIT 50'
  );
  
  console.log(`找到 ${sources.length} 份需要修復的素材`);
  
  let success = 0, failed = 0;
  
  for (const source of sources) {
    console.log(`\n處理 [${source.id}] ${source.title}`);
    console.log(`  URL: ${source.file_url}`);
    
    try {
      const text = await downloadAndExtract(source.file_url);
      if (!text || text.length < 50) {
        console.log(`  ⚠️ 提取文字過短 (${text?.length ?? 0} chars)，跳過`);
        failed++;
        continue;
      }
      
      // 更新資料庫
      await conn.execute(
        'UPDATE ai_question_sources SET extracted_text = ? WHERE id = ?',
        [text.slice(0, 50000), source.id] // 最多存 50000 字
      );
      console.log(`  ✅ 成功提取 ${text.length} 字`);
      success++;
    } catch (err) {
      console.error(`  ❌ 失敗: ${err.message}`);
      failed++;
    }
    
    // 每次請求間隔 1 秒，避免被封鎖
    await new Promise(r => setTimeout(r, 1000));
  }
  
  console.log(`\n完成！成功: ${success}，失敗: ${failed}`);
  await conn.end();
}

main().catch(console.error);
