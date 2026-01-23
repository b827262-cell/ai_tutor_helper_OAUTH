/**
 * 文字清理和格式化工具
 */

/**
 * 清理 PDF 提取的文字內容
 * - 移除多餘的空格和換行
 * - 保留段落結構
 * - 修復常見的 OCR 錯誤
 */
export function cleanPdfText(text: string): string {
  if (!text) return '';

  let cleaned = text;

  // 1. 移除多餘的空格（但保留單個空格）
  cleaned = cleaned.replace(/\s+/g, ' ');

  // 2. 修復常見的斷行問題（中文不需要空格）
  cleaned = cleaned.replace(/([^\x00-\x7F])\s+([^\x00-\x7F])/g, '$1$2');

  // 3. 保留段落結構（連續的句號、問號、驚嘆號後面加換行）
  cleaned = cleaned.replace(/([。？！])\s*/g, '$1\n');

  // 4. 移除開頭和結尾的空白
  cleaned = cleaned.trim();

  // 5. 移除多餘的換行（最多保留兩個換行）
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  return cleaned;
}

/**
 * 識別並格式化題目內容
 * - 識別題號
 * - 識別選項（A/B/C/D）
 * - 識別答案
 */
export function formatQuestionText(text: string): string {
  if (!text) return '';

  let formatted = text;

  // 1. 識別題號並加換行
  formatted = formatted.replace(/(\d+)\s*[.、．]\s*/g, '\n\n題目 $1：');

  // 2. 識別選項並加換行（支援多種格式）
  // 格式：A. / (A) / A、 / ⑴ / ①
  formatted = formatted.replace(/\s*([A-D])[.、．)）]\s*/g, '\n選項 $1：');
  formatted = formatted.replace(/\s*[(（]([A-D])[)）]\s*/g, '\n選項 $1：');
  formatted = formatted.replace(/\s*[⑴⑵⑶⑷]\s*/g, (match) => {
    const optionMap: Record<string, string> = { '⑴': 'A', '⑵': 'B', '⑶': 'C', '⑷': 'D' };
    return `\n選項 ${optionMap[match.trim()]}：`;
  });
  formatted = formatted.replace(/\s*[①②③④]\s*/g, (match) => {
    const optionMap: Record<string, string> = { '①': 'A', '②': 'B', '③': 'C', '④': 'D' };
    return `\n選項 ${optionMap[match.trim()]}：`;
  });

  // 3. 識別答案並加換行
  formatted = formatted.replace(/\s*[答答案]\s*[:：]\s*/g, '\n答案：');

  // 4. 移除多餘的換行
  formatted = formatted.replace(/\n{3,}/g, '\n\n');

  return formatted.trim();
}

/**
 * 從格式化的題目文字中提取結構化資料
 */
export function parseQuestion(text: string): {
  questionText: string;
  options: { label: string; text: string }[];
  answer: string;
} | null {
  const lines = text.split('\n').map(l => l.trim()).filter(l => l);

  let questionText = '';
  const options: { label: string; text: string }[] = [];
  let answer = '';

  for (const line of lines) {
    if (line.startsWith('題目')) {
      questionText = line.replace(/^題目\s*\d+\s*[:：]\s*/, '');
    } else if (line.startsWith('選項')) {
      const match = line.match(/^選項\s*([A-D])\s*[:：]\s*(.+)$/);
      if (match) {
        options.push({ label: match[1], text: match[2] });
      }
    } else if (line.startsWith('答案')) {
      answer = line.replace(/^答案\s*[:：]\s*/, '');
    }
  }

  if (!questionText) return null;

  return { questionText, options, answer };
}
