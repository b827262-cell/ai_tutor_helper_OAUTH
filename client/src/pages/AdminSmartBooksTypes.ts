// Auto-split from AdminSmartBooks.tsx
// Types and helper functions shared across AdminSmartBooks sub-components

// ===== MD 清洗工具（inline）=====
export function cleanMarkdownForPreview(text: string): string {
  if (!text) return text;
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\|.*\|$/gm, '')
    .replace(/^\|[-:\s|]+\|$/gm, '')
    .replace(/^[-*+]\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/^[-*_]{3,}$/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n').map((line: string) => line.trim()).join('\n')
    .trim();
}

export type LocalChapterImport = {
  chapterNumber?: number;
  sectionNumber?: number;
  title?: string;
  name?: string;
  chapterTitle?: string;
  startPage?: number;
  start_page?: number;
  pageStart?: number;
  page_start?: number;
  endPage?: number;
  end_page?: number;
  pageEnd?: number;
  page_end?: number;
  sortOrder?: number;
  tocCode?: string | null;
  isEnabled?: boolean;
  sections?: LocalChapterImport[];
};

export type NormalizedChapterImport = {
  chapterNumber?: number;
  sectionNumber?: number;
  title: string;
  startPage: number;
  endPage?: number;
  sortOrder?: number;
  tocCode?: string | null;
  isEnabled?: boolean;
  sections?: NormalizedChapterImport[];
};

export type LocalPageImport = {
  page?: number;
  pageNumber?: number;
  page_number?: number;
  text?: string;
  rawText?: string;
  raw_text?: string;
  markdown?: string;
  md?: string;
};

export type NormalizedPageImport = {
  page: number;
  text: string;
  markdown: string;
};

export const LOCAL_IMPORT_PAGE_CHUNK_SIZE = 60;

export type PreparedChapterAidImport = {
  chapterNumber?: number;
  title?: string;
  startPage?: number;
  endPage?: number;
  summary?: string;
  exam_points?: string;
  common_mistakes?: string;
  source?: string;
  model?: string;
  generatedAt?: number;
};

export function readPageValue(item: LocalChapterImport, start: boolean) {
  const value = start
    ? item.startPage ?? item.start_page ?? item.pageStart ?? item.page_start
    : item.endPage ?? item.end_page ?? item.pageEnd ?? item.page_end;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function extractLocalChapters(payload: unknown): LocalChapterImport[] {
  if (Array.isArray(payload)) return payload as LocalChapterImport[];
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const candidates = [source.chapters, source.sections, source.toc_sections, source.tocSections, source.outline];
  const found = candidates.find(Array.isArray);
  return (found || []) as LocalChapterImport[];
}

export function extractLocalPages(payload: unknown): LocalPageImport[] {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const candidates = [source.pages, source.page_items, source.pageItems, source.files];
  const found = candidates.find(Array.isArray);
  return (found || []) as LocalPageImport[];
}

export function extractPreparedChapterAids(payload: unknown): PreparedChapterAidImport[] {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const found = source.preparedChapterAids ?? source.prepared_chapter_aids ?? source.chapterAids;
  return Array.isArray(found) ? found as PreparedChapterAidImport[] : [];
}

/** 從 JSON payload 中提取 preparedLessonPoints 陣列 */
export function extractPreparedLessonPoints(payload: unknown): Array<{
  chapterNumber?: number;
  title?: string;
  startPage?: number;
  points: Array<{
    explanation: string;
    question: string;
    options: string[];
    correctIndex: number;
    hint?: string | null;
    needsImage?: boolean;
    imageUrl?: string | null;
    imageHint?: string | null;
    sourcePage?: number | null;
  }>;
}> {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const found = source.preparedLessonPoints ?? source.prepared_lesson_points ?? source.lessonPoints;
  return Array.isArray(found) ? found as any[] : [];
}

export function normalizeLocalChapters(chapters: LocalChapterImport[]): NormalizedChapterImport[] {
  return chapters.map((chapter, index) => {
    const title = String(chapter.title ?? chapter.name ?? chapter.chapterTitle ?? "").trim();
    const startPage = readPageValue(chapter, true);
    if (!title || startPage == null) {
      throw new Error(`第 ${index + 1} 筆章節缺少 title 或 startPage`);
    }
    return {
      chapterNumber: chapter.chapterNumber ?? index + 1,
      title,
      startPage,
      endPage: readPageValue(chapter, false),
      sortOrder: chapter.sortOrder ?? index,
      tocCode: chapter.tocCode ?? null,
      isEnabled: chapter.isEnabled ?? true,
      sections: (chapter.sections || []).map((section, sectionIndex) => {
        const sectionTitle = String(section.title ?? section.name ?? section.chapterTitle ?? "").trim();
        if (!sectionTitle) {
          throw new Error(`「${title}」第 ${sectionIndex + 1} 個小節缺少 title`);
        }
        return {
          sectionNumber: section.sectionNumber ?? sectionIndex + 1,
          title: sectionTitle,
          startPage: readPageValue(section, true) ?? startPage,
          endPage: readPageValue(section, false),
          sortOrder: section.sortOrder ?? sectionIndex,
          tocCode: section.tocCode ?? null,
          isEnabled: section.isEnabled ?? true,
        };
      }),
    };
  });
}

export function normalizeLocalChapterDeep(chapter: LocalChapterImport, index: number, parentStartPage?: number): NormalizedChapterImport {
  const title = String(chapter.title ?? chapter.name ?? chapter.chapterTitle ?? "").trim();
  const startPage = readPageValue(chapter, true) ?? parentStartPage;
  if (!title || startPage == null) {
    throw new Error(`第 ${index + 1} 筆章節缺少 title 或 startPage`);
  }
  const normalized: NormalizedChapterImport = {
    chapterNumber: chapter.chapterNumber,
    sectionNumber: chapter.sectionNumber,
    title,
    startPage,
    endPage: readPageValue(chapter, false),
    sortOrder: chapter.sortOrder ?? index,
    tocCode: chapter.tocCode ?? null,
    isEnabled: chapter.isEnabled ?? true,
  };
  const childSections = (chapter.sections || []).map((section, sectionIndex) =>
    normalizeLocalChapterDeep(section, sectionIndex, startPage)
  );
  if (childSections.length > 0) {
    normalized.sections = childSections;
  }
  return normalized;
}

export function normalizeLocalChaptersDeep(chapters: LocalChapterImport[]): NormalizedChapterImport[] {
  return chapters.map((chapter, index) => ({
    ...normalizeLocalChapterDeep(chapter, index),
    chapterNumber: chapter.chapterNumber ?? index + 1,
  }));
}

export function normalizeLocalPages(pages: LocalPageImport[]): NormalizedPageImport[] {
  return pages.map((page, index) => {
    const pageNumber = page.page ?? page.pageNumber ?? page.page_number;
    if (!pageNumber || !Number.isFinite(pageNumber)) {
      throw new Error(`第 ${index + 1} 筆頁面缺少 page`);
    }
    return {
      page: pageNumber,
      text: String(page.text ?? page.rawText ?? page.raw_text ?? "").trim(),
      markdown: String(page.markdown ?? page.md ?? "").trim(),
    };
  }).filter(page => page.text || page.markdown);
}

