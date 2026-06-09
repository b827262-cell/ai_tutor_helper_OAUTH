/**
 * cleanMarkdown - 清洗 Markdown 格式雜訊，輸出純文字
 * 適用於考古題題目、選項、解析等欄位的顯示前清洗
 */
export function cleanMarkdown(text: string): string {
  if (!text) return text;

  return text
    // 移除程式碼區塊（```...```）
    .replace(/```[\s\S]*?```/g, '')
    // 移除行內程式碼（`code`）
    .replace(/`([^`]*)`/g, '$1')
    // 移除數學公式區塊（$$...$$）
    .replace(/\$\$[\s\S]*?\$\$/g, '')
    // 移除行內數學公式（$...$）
    .replace(/\$([^$\n]+)\$/g, '$1')
    // 移除粗體（**text** 或 __text__）
    .replace(/\*\*(.*?)\*\*/gs, '$1')
    .replace(/__(.*?)__/gs, '$1')
    // 移除斜體（*text* 或 _text_）
    .replace(/\*(.*?)\*/gs, '$1')
    .replace(/_(.*?)_/gs, '$1')
    // 移除刪除線（~~text~~）
    .replace(/~~(.*?)~~/g, '$1')
    // 移除連結（[text](url) → text）
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // 移除圖片（![alt](url) → 移除）
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    // 移除標題符號（## 標題 → 標題）
    .replace(/^#{1,6}\s+/gm, '')
    // 移除表格行（| col | col | → 移除）
    .replace(/^\|.*\|$/gm, '')
    // 移除表格分隔行（|---|---|）
    .replace(/^\|[-:\s|]+\|$/gm, '')
    // 移除無序列表符號（- item 或 * item 或 + item → item）
    .replace(/^[-*+]\s+/gm, '')
    // 移除有序列表符號（1. item → item）
    .replace(/^\d+[.)]\s+/gm, '')
    // 移除引用符號（> text → text）
    .replace(/^>\s*/gm, '')
    // 移除水平線（--- 或 *** 或 ___）
    .replace(/^[-*_]{3,}$/gm, '')
    // 移除 HTML 標籤（<br>、<b> 等）
    .replace(/<[^>]+>/g, '')
    // 移除殘留的單個 * 符號（不成對的星號）
    .replace(/\*/g, '')
    // 移除殘留的單個 _ 符號（不成對的底線）
    .replace(/(?<![a-zA-Z0-9])_(?![a-zA-Z0-9])/g, '')
    // 移除殘留的 $ 符號
    .replace(/\$/g, '')
    // 移除 LaTeX 指令（\text{...}、\frac{...}{...} 等）
    .replace(/\\[a-zA-Z]+\{[^}]*\}/g, '')
    .replace(/\\[a-zA-Z]+/g, '')
    // 移除殘留的 { } 大括號
    .replace(/[{}]/g, '')
    // 清理多餘空白行（超過兩行的空行 → 一行）
    .replace(/\n{3,}/g, '\n\n')
    // 清理行首行尾空白
    .split('\n').map(line => line.trim()).join('\n')
    .trim();
}

/**
 * cleanMarkdownOption - 清洗選項文字
 * 額外移除選項前綴（A. B. (A) (B) 等），避免重複顯示
 */
export function cleanMarkdownOption(text: string): string {
  const cleaned = cleanMarkdown(text);
  // 移除選項前綴：A. / A、/ (A) / （A） / A) 等
  return cleaned.replace(/^[A-Da-d][.、．)）]\s*/g, '').trim();
}
