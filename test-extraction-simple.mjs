import { extractHighPointFields } from './server/textExtractor.ts';

// 模擬高點考古題的 extractedContent 格式
const testText = `
114高點・高上公職 高普考高分詳解

《地方政府與政治》

一、地方自治係指地方居民透過合法之途徑，其地方事務自己管理之，以及可以訂定自治法規（self-government）。當您作為入選該地區議會或選舉地方首長時，請說明地方自治的重要意義與價值？（25分）

**試題評析**
本題屬於考前重點複習題型，課本是有專章介紹「地方政府」，會到書籍中去看看地方自治的意義與價值，但是要從實務制定自治條例至自治條例生效之完整流程來答題，才能拿到較高分數。

**考點命中**
1.《地方政府與政治》（含地方自治概要）第一節，方彥鈞，第23-25-29、□A-18-A-21
2.《高點》◎《地方政府與政治》(含地方自治概要）第一節，方彥鈞，第23-25
3.《地方政府與政治》（含地方自治概要）Law政治，第一節，方彥鈞，第23-25

**答：**
當今公共事務更為複雜且涉及的範圍愈來愈廣，政府及公共政策之運作，讓國家需要考量那些因素並依據什麼程序來執行？在在都需要地方政府的參與作用。以我國的地方自治為例，以及可以訂定自治法規（self-government）之規範來說明：

（一）可避免過度集權：
1.地方自治之實施，可避免中央政府過度集權，造成地方政府無法因地制宜，無法針對地方特性制定政策。
2.地方自治可以讓地方政府依據地方特性，制定符合地方需求的政策，提升政策執行效率。

（二）可促進民主發展：
1.地方自治可以讓地方居民參與地方公共事務，培養民主素養，促進民主發展。
2.地方自治可以讓地方居民透過選舉，選出代表自己的地方首長與議員，實現民主自治。

二、某縣政府若希望透過開徵臨時稅課來增加縣府公庫收入，請問需要考量那些因素並依據什麼程序來執行？

**試題評析**
關於第一個問題，112年高考三級已考過類似題目，該題直接給予三個因素思考可作為回答本題的借鏡；第二個問題則是依據地方制度法與地方稅法通則之規定回答即可，但請詳細且從實務制定自治條例至自治條例生效之完整流程來答題。

**考點命中**
1.《地方政府與政治》（含地方自治概要）第三節，方彥鈞，第32-35-39
2.《高點》◎《地方政府與政治》(含地方自治概要）第三節，方彥鈞，第32-35
3.《地方政府與政治》（含地方自治概要）Law政治，第三節，方彥鈞，第32-35

**答：**
這是第二題的答案內容...

三、第三題內容...
`;

console.log('='.repeat(80));
console.log('測試純文字提取功能');
console.log('='.repeat(80));

console.log(`\n測試文字長度: ${testText.length} 字元\n`);

// 測試提取題號「一」
console.log('='.repeat(80));
console.log('測試提取題號「一」');
console.log('='.repeat(80));

const result1 = extractHighPointFields(testText, '一');

console.log(`\n✅ 試題評析長度: ${result1.questionAnalysis.length} 字元`);
if (result1.questionAnalysis) {
  console.log(`試題評析內容:\n${result1.questionAnalysis}\n`);
} else {
  console.log('❌ 試題評析為空\n');
}

console.log(`✅ 考點命中長度: ${result1.keyPoints.length} 字元`);
if (result1.keyPoints) {
  console.log(`考點命中內容:\n${result1.keyPoints}\n`);
} else {
  console.log('❌ 考點命中為空\n');
}

console.log(`✅ 參考答案長度: ${result1.explanation.length} 字元`);
if (result1.explanation) {
  console.log(`參考答案內容:\n${result1.explanation.substring(0, 300)}...\n`);
} else {
  console.log('❌ 參考答案為空\n');
}

// 測試提取題號「二」
console.log('='.repeat(80));
console.log('測試提取題號「二」');
console.log('='.repeat(80));

const result2 = extractHighPointFields(testText, '二');

console.log(`\n✅ 試題評析長度: ${result2.questionAnalysis.length} 字元`);
if (result2.questionAnalysis) {
  console.log(`試題評析內容:\n${result2.questionAnalysis}\n`);
} else {
  console.log('❌ 試題評析為空\n');
}

console.log(`✅ 考點命中長度: ${result2.keyPoints.length} 字元`);
if (result2.keyPoints) {
  console.log(`考點命中內容:\n${result2.keyPoints}\n`);
} else {
  console.log('❌ 考點命中為空\n');
}

console.log(`✅ 參考答案長度: ${result2.explanation.length} 字元`);
if (result2.explanation) {
  console.log(`參考答案內容:\n${result2.explanation}\n`);
} else {
  console.log('❌ 參考答案為空\n');
}

console.log('='.repeat(80));
console.log('✅ 測試完成');
console.log('='.repeat(80));
