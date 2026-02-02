import { readFileSync } from 'fs';

// 讀取 JSON 檔案
const jsonContent = readFileSync('/home/ubuntu/upload/128161_含解析_20260202_083909.json', 'utf-8');

// 動態導入 TypeScript 模組（需要先編譯）
const { parseQuestionsFromJson, isValidQuestionJson } = await import('./server/jsonQuestionParser.ts');

console.log('=== 測試 JSON 解析模組 ===\n');

// 1. 驗證 JSON 格式
console.log('1. 驗證 JSON 格式...');
const isValid = isValidQuestionJson(jsonContent);
console.log(`   結果: ${isValid ? '✅ 有效' : '❌ 無效'}\n`);

if (isValid) {
  // 2. 解析考題
  console.log('2. 解析考題...');
  try {
    const questions = parseQuestionsFromJson(jsonContent);
    console.log(`   成功解析 ${questions.length} 題\n`);
    
    // 3. 顯示第一題的詳細資訊
    if (questions.length > 0) {
      const q = questions[0];
      console.log('3. 第一題詳細資訊:');
      console.log(`   題號: ${q.questionNumber}`);
      console.log(`   科目: ${q.subject}`);
      console.log(`   題目內容長度: ${q.content.length} 字元`);
      console.log(`   試題評析: ${q.questionAnalysis ? '✅ 有' : '❌ 無'}`);
      console.log(`   考點命中: ${q.keyPoints ? '✅ 有' : '❌ 無'}`);
      console.log(`   答案: ${q.explanation ? '✅ 有' : '❌ 無'}\n`);
      
      if (q.questionAnalysis) {
        console.log('   試題評析內容:');
        console.log(`   ${q.questionAnalysis.substring(0, 100)}...\n`);
      }
      
      if (q.keyPoints) {
        console.log('   考點命中內容:');
        console.log(`   ${q.keyPoints.substring(0, 150)}...\n`);
      }
    }
  } catch (error) {
    console.error(`   ❌ 解析失敗: ${error.message}`);
  }
}
