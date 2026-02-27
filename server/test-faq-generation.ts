/**
 * 測試常見問題生成功能
 * 
 * 使用方法：
 * node --loader tsx server/test-faq-generation.ts
 */

import { generateFAQsForMaterial } from './utils/faqGenerator';

async function testFAQGeneration() {
  console.log('開始測試常見問題生成功能...\n');

  // 根據資料庫查詢結果，使用實際存在的教材 ID
  const materialId = 2; // 115第一回_蘇威泰
  const teacherId = 1;
  const questionCount = 5; // 測試時只生成 5 則，避免消耗太多 token

  console.log(`測試參數：`);
  console.log(`- 教材 ID: ${materialId}`);
  console.log(`- 老師 ID: ${teacherId}`);
  console.log(`- 問題數量: ${questionCount}\n`);

  try {
    const result = await generateFAQsForMaterial(materialId, teacherId, questionCount);
    
    console.log('生成結果：');
    console.log(JSON.stringify(result, null, 2));

    if (result.success) {
      console.log(`\n✅ 成功生成 ${result.count} 則常見問題！`);
    } else {
      console.log(`\n❌ 生成失敗：${result.error}`);
    }
  } catch (error) {
    console.error('\n❌ 測試過程中發生錯誤：');
    console.error(error);
  }
}

// 執行測試
testFAQGeneration().then(() => {
  console.log('\n測試完成');
  process.exit(0);
}).catch((error) => {
  console.error('測試失敗：', error);
  process.exit(1);
});
