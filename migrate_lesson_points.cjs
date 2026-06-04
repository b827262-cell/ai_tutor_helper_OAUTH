/**
 * 遷移腳本：把舊版 smart_book_chapters.lesson_points 欄位的資料
 * 轉換並寫入 lesson_points 資料表
 * 
 * 舊格式：{ title, summary, example, examFocus }
 * 新格式：{ explanation, question, options[], correctIndex, hint }
 */
const mysql = require('mysql2/promise');

async function main() {
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  
  // 找出所有有舊版 lessonPoints 但 lesson_points 表中沒有資料的章節
  const [chapters] = await conn.execute(`
    SELECT c.id, c.book_id, c.title, c.lesson_points, c.sort_order
    FROM smart_book_chapters c
    WHERE c.lesson_points IS NOT NULL 
      AND c.lesson_points != '' 
      AND c.lesson_points != 'null'
      AND NOT EXISTS (
        SELECT 1 FROM lesson_points lp WHERE lp.chapter_id = c.id
      )
    ORDER BY c.book_id, c.sort_order
  `);
  
  console.log(`找到 ${chapters.length} 個章節需要遷移`);
  
  let migrated = 0;
  let failed = 0;
  
  for (const ch of chapters) {
    try {
      let points = ch.lesson_points;
      if (typeof points === 'string') {
        points = JSON.parse(points);
      }
      if (!Array.isArray(points) || points.length === 0) continue;
      
      let sortOrder = 10;
      for (const pt of points) {
        // 舊格式轉新格式
        const explanation = pt.summary || pt.title || '（無說明）';
        const question = pt.examFocus 
          ? `關於「${pt.title}」，${pt.examFocus.slice(0, 50)}，以下哪個說法正確？`
          : `關於「${pt.title}」，以下哪個說法正確？`;
        
        // 用 summary 作為正確答案，生成 3 個假選項
        const correctAnswer = pt.summary?.slice(0, 60) || pt.title;
        const options = [
          correctAnswer,
          `${pt.title}與上述說明相反，實際上採用完全不同的方式處理`,
          `${pt.title}在實務上並不適用，僅為理論概念`,
          `${pt.title}的規定已被廢除，目前不再使用`,
        ];
        const hint = pt.examFocus || pt.example?.slice(0, 100) || '請再仔細思考此知識點的核心概念';
        
        await conn.execute(
          `INSERT INTO lesson_points 
           (book_id, chapter_id, sort_order, explanation, question, options, correct_index, hint, is_published, is_enabled, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, NOW(), NOW())`,
          [
            ch.book_id,
            ch.id,
            sortOrder,
            explanation,
            question,
            JSON.stringify(options),
            0, // correctIndex = 0（第一個選項是正確答案）
            hint,
          ]
        );
        sortOrder += 10;
      }
      
      // 更新章節狀態
      await conn.execute(
        "UPDATE smart_book_chapters SET lesson_points_status = 'done' WHERE id = ?",
        [ch.id]
      );
      
      migrated++;
      if (migrated % 10 === 0) {
        console.log(`已遷移 ${migrated} 章節...`);
      }
    } catch (e) {
      console.error(`章節 ${ch.id} (${ch.title?.slice(0,20)}) 遷移失敗:`, e.message);
      failed++;
    }
  }
  
  console.log(`\n遷移完成！成功: ${migrated} 章節，失敗: ${failed} 章節`);
  
  // 驗證結果
  const [cnt870001] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 870001');
  const [cnt870002] = await conn.execute('SELECT COUNT(*) as cnt FROM lesson_points WHERE book_id = 870002');
  console.log(`870001 lesson_points: ${cnt870001[0].cnt} 筆`);
  console.log(`870002 lesson_points: ${cnt870002[0].cnt} 筆`);
  
  await conn.end();
}

main().catch(console.error);
