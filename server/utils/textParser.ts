/**
 * 文字解析工具：用於解析純文字檔案的章節結構
 */

export interface Chapter {
  level: number; // 章節層級：1=主章節, 2=子章節, 3=小節
  title: string; // 章節標題
  content: string; // 章節內容
  startLine: number; // 起始行號
  endLine?: number; // 結束行號
  parentChapter?: string; // 父章節標題
}

/**
 * 清理文字內容
 * - 清除版權聲明
 * - 清除重複頁首
 * - 合併多餘空行
 */
export function cleanContent(content: string): string {
  return content
    .replace(/版權所有，重製必究/g, '') // 清除版權聲明
    .replace(/NICK MANAGEMENT/g, '') // 清除重複頁首
    .replace(/NICK SU蘇威泰管理學/g, '') // 清除作者名
    .replace(/蘇威泰管理學/g, '') // 清除作者名
    .replace(/\.點研究所/g, '') // 清除機構名
    .replace(/高點研究所/g, '') // 清除機構名
    .replace(/\n{3,}/g, '\n\n') // 合併多餘空行（3個以上空行改為2個）
    .trim();
}

/**
 * 解析章節結構
 * - 主章節：Chapter－16、Chapter-16
 * - 子章節：一、二、三、四、五
 * - 小節：(一)、(二)、(三)
 */
export function parseChapters(content: string): Chapter[] {
  const lines = content.split('\n');
  const chapters: Chapter[] = [];
  let currentMainChapter: Chapter | null = null;
  let currentSubChapter: Chapter | null = null;
  let currentContent: string[] = [];

  // 中文數字對應表
  const chineseNumbers = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // 主章節：Chapter－16、Chapter-16
    if (line.match(/^Chapter[－-]\d+/)) {
      // 保存前一個章節的內容
      if (currentSubChapter) {
        currentSubChapter.content = currentContent.join('\n').trim();
        currentSubChapter.endLine = i - 1;
        currentContent = [];
      } else if (currentMainChapter) {
        currentMainChapter.content = currentContent.join('\n').trim();
        currentMainChapter.endLine = i - 1;
        currentContent = [];
      }

      // 創建新的主章節
      currentMainChapter = {
        level: 1,
        title: line,
        content: '',
        startLine: i
      };
      chapters.push(currentMainChapter);
      currentSubChapter = null;
    }
    // 子章節：一、二、三、四、五
    else if (line.match(/^[一二三四五六七八九十]+、/)) {
      // 保存前一個子章節的內容
      if (currentSubChapter) {
        currentSubChapter.content = currentContent.join('\n').trim();
        currentSubChapter.endLine = i - 1;
        currentContent = [];
      } else if (currentMainChapter) {
        currentMainChapter.content = currentContent.join('\n').trim();
        currentMainChapter.endLine = i - 1;
        currentContent = [];
      }

      // 創建新的子章節
      currentSubChapter = {
        level: 2,
        title: line,
        content: '',
        startLine: i,
        parentChapter: currentMainChapter?.title
      };
      chapters.push(currentSubChapter);
    }
    // 小節：(一)、(二)、(三)
    else if (line.match(/^\([一二三四五六七八九十]+\)/)) {
      // 保存前一個小節的內容
      if (currentContent.length > 0) {
        const lastChapter = chapters[chapters.length - 1];
        if (lastChapter && lastChapter.level === 3) {
          lastChapter.content = currentContent.join('\n').trim();
          lastChapter.endLine = i - 1;
          currentContent = [];
        }
      }

      // 創建新的小節
      const subSection: Chapter = {
        level: 3,
        title: line,
        content: '',
        startLine: i,
        parentChapter: currentSubChapter?.title || currentMainChapter?.title
      };
      chapters.push(subSection);
    }
    // 普通內容行
    else {
      currentContent.push(line);
    }
  }

  // 保存最後一個章節的內容
  if (currentContent.length > 0) {
    const lastChapter = chapters[chapters.length - 1];
    if (lastChapter) {
      lastChapter.content = currentContent.join('\n').trim();
      lastChapter.endLine = lines.length - 1;
    }
  }

  return chapters;
}

/**
 * 將章節內容分段（按字數限制）
 * - 每段最多 maxChars 字
 * - 儘量在段落邊界分段
 */
export function splitChapterContent(content: string, maxChars: number = 2000): string[] {
  const paragraphs = content.split('\n\n');
  const chunks: string[] = [];
  let currentChunk = '';

  for (const paragraph of paragraphs) {
    // 如果當前段落加上新段落超過限制，先保存當前段落
    if (currentChunk.length + paragraph.length > maxChars && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      currentChunk = '';
    }

    // 如果單個段落超過限制，強制分段
    if (paragraph.length > maxChars) {
      if (currentChunk.length > 0) {
        chunks.push(currentChunk.trim());
        currentChunk = '';
      }
      // 將超長段落按字數分段
      for (let i = 0; i < paragraph.length; i += maxChars) {
        chunks.push(paragraph.substring(i, i + maxChars).trim());
      }
    } else {
      currentChunk += (currentChunk.length > 0 ? '\n\n' : '') + paragraph;
    }
  }

  // 保存最後一段
  if (currentChunk.length > 0) {
    chunks.push(currentChunk.trim());
  }

  return chunks;
}

/**
 * 提取章節摘要（前 200 字）
 */
export function extractSummary(content: string, maxLength: number = 200): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) {
    return cleaned;
  }
  return cleaned.substring(0, maxLength) + '...';
}
