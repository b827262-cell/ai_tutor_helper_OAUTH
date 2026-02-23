function cleanMarkdown(content) {
  if (!content) return content;

  let cleaned = content;

  // 1. 移除單獨一行的標題符號（沒有內容的標題）
  cleaned = cleaned.replace(/^#{1,6}\s*[\*\-_]*\s*$/gm, '');

  // 2. 移除單獨一行的分隔線符號（格式錯誤的分隔線）
  cleaned = cleaned.replace(/^[\-\*_]{1,}\s+#{1,6}.*$/gm, '');
  cleaned = cleaned.replace(/^[\-\*_]{1,2}\s*$/gm, '');

  // 3. 移除標題符號後面直接接星號的情況
  cleaned = cleaned.replace(/^(#{1,6})\s*[\*]{3,}\s*$/gm, '');

  // 4. 移除多餘的連續空行（保留最多2個連續空行）
  cleaned = cleaned.replace(/\n{4,}/g, '\n\n\n');

  // 5. 移除行首的多餘星號（不是列表項的星號）
  cleaned = cleaned.replace(/^\*{3,}\s*$/gm, '');

  // 6. 移除單獨的 ### 或 #### 等標題符號（沒有內容）
  cleaned = cleaned.replace(/^#{1,6}\s*$/gm, '');

  // 7. 移除標題行尾部的多餘標題符號
  cleaned = cleaned.replace(/^(#{1,6}\s+.+?)\s+#{1,6}\s*$/gm, '$1');

  // 8. 清理開頭和結尾的空白
  cleaned = cleaned.trim();

  return cleaned;
}

const input = `--- ### 詳細分析與延伸知識

這道題目問的是電腦系統中負責「通用運算」的主要元件。

#### 正確答案：A. CPU

* 全稱： Central Processing Unit (中央處理器)

#### 是最聰明的服務。 ####`;

console.log('=== 原始內容 ===');
console.log(input);
console.log('\n=== 清理後內容 ===');
const result = cleanMarkdown(input);
console.log(result);
console.log('\n=== 檢查是否還有錯誤符號 ===');
console.log('包含 "--- ###":', result.includes('--- ###'));
console.log('包含 "#### ####":', result.includes('#### ####'));
console.log('包含行尾的 "####":', /####\s*$/.test(result));
