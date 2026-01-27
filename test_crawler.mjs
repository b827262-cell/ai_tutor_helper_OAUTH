import { fetchMoexExamData } from './server/moexCrawler.ts';

console.log('Testing MOEX Crawler...\n');

try {
  const result = await fetchMoexExamData(2023); // 測試 112 年
  console.log('Success!');
  console.log('Year:', result.year);
  console.log('Exams count:', result.exams.length);
  
  if (result.exams.length > 0) {
    console.log('\nFirst exam:');
    console.log('  Code:', result.exams[0].exam_code);
    console.log('  Name:', result.exams[0].exam_name);
    console.log('  Categories:', result.exams[0].categories.length);
  }
} catch (error) {
  console.error('Error:', error.message);
}
