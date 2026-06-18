import React, { useState, useRef, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import {
  BookOpen,
  Upload,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Settings,
  Eye,
  EyeOff,
  Link,
  CheckCircle,
  XCircle,
  Loader2,
  FileText,
  FileJson,
  Lock,
  Unlock,
  GripVertical,
  Scissors,
  Sparkles,
  ChevronDown,
  MessageSquare,
  BookOpenCheck,
  Pencil,
  FolderOpen,
  Tag,
  Palette,
  Languages,
  ArrowUp,
  ArrowDown,
  Zap,
  Camera,
  X,
  Search,
  MapPin,
  Eraser,
  ArrowUpDown,
  Copy,
} from "lucide-react";
import { stripOptionPrefix } from "@/lib/stripOptionPrefix";
import ImageEditDialog from "@/components/ImageEditDialog";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

// ===== MD 清洗工具（inline）=====
function cleanMarkdownForPreview(text: string): string {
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

type LocalChapterImport = {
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

type NormalizedChapterImport = {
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

type LocalPageImport = {
  page?: number;
  pageNumber?: number;
  page_number?: number;
  text?: string;
  rawText?: string;
  raw_text?: string;
  markdown?: string;
  md?: string;
};

type NormalizedPageImport = {
  page: number;
  text: string;
  markdown: string;
};

const LOCAL_IMPORT_PAGE_CHUNK_SIZE = 60;

type PreparedChapterAidImport = {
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

type PreparedLessonPointImport = {
  question: string;
  explanation: string;
  options?: string[];
  correctIndex?: number;
  hint?: string;
  needsImage?: boolean;
  sourcePage?: number;
};

type PreparedLessonPointsImport = {
  chapterNumber?: number;
  title?: string;
  startPage?: number;
  endPage?: number;
  points?: PreparedLessonPointImport[];
  source?: string;
  model?: string;
  generatedAt?: number;
};

function readPageValue(item: LocalChapterImport, start: boolean) {
  const value = start
    ? item.startPage ?? item.start_page ?? item.pageStart ?? item.page_start
    : item.endPage ?? item.end_page ?? item.pageEnd ?? item.page_end;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function extractLocalChapters(payload: unknown): LocalChapterImport[] {
  if (Array.isArray(payload)) return payload as LocalChapterImport[];
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const candidates = [source.chapters, source.sections, source.toc_sections, source.tocSections, source.outline];
  const found = candidates.find(Array.isArray);
  return (found || []) as LocalChapterImport[];
}

function extractLocalPages(payload: unknown): LocalPageImport[] {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const candidates = [source.pages, source.page_items, source.pageItems, source.files];
  const found = candidates.find(Array.isArray);
  return (found || []) as LocalPageImport[];
}

function extractPreparedChapterAids(payload: unknown): PreparedChapterAidImport[] {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const found = source.preparedChapterAids ?? source.prepared_chapter_aids ?? source.chapterAids;
  return Array.isArray(found) ? found as PreparedChapterAidImport[] : [];
}

function extractPreparedLessonPoints(payload: unknown): PreparedLessonPointsImport[] {
  if (!payload || typeof payload !== "object") return [];
  const source = payload as Record<string, unknown>;
  const found = source.preparedLessonPoints ?? source.prepared_lesson_points ?? source.lessonPoints;
  return Array.isArray(found) ? found as PreparedLessonPointsImport[] : [];
}

function normalizeLocalChapters(chapters: LocalChapterImport[]): NormalizedChapterImport[] {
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

function normalizeLocalChapterDeep(chapter: LocalChapterImport, index: number, parentStartPage?: number): NormalizedChapterImport {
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

function normalizeLocalChaptersDeep(chapters: LocalChapterImport[]): NormalizedChapterImport[] {
  return chapters.map((chapter, index) => ({
    ...normalizeLocalChapterDeep(chapter, index),
    chapterNumber: chapter.chapterNumber ?? index + 1,
  }));
}

function normalizeLocalPages(pages: LocalPageImport[]): NormalizedPageImport[] {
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

function ChapterJsonImportDialog({
  open,
  isPending,
  onClose,
  onImport,
}: {
  open: boolean;
  isPending: boolean;
  onClose: () => void;
  onImport: (chapters: NormalizedChapterImport[], pages: NormalizedPageImport[], preparedChapterAids: PreparedChapterAidImport[], preparedLessonPoints: PreparedLessonPointsImport[], replaceExisting: boolean) => void | Promise<void>;
}) {
  const [chapters, setChapters] = useState<NormalizedChapterImport[]>([]);
  const [pages, setPages] = useState<NormalizedPageImport[]>([]);
  const [preparedChapterAids, setPreparedChapterAids] = useState<PreparedChapterAidImport[]>([]);
  const [preparedLessonPoints, setPreparedLessonPoints] = useState<PreparedLessonPointsImport[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [fileName, setFileName] = useState("");

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      const normalized = normalizeLocalChaptersDeep(extractLocalChapters(payload));
      const normalizedPages = normalizeLocalPages(extractLocalPages(payload));
      const prepared = extractPreparedChapterAids(payload);
      const lessonPrepared = extractPreparedLessonPoints(payload);
      if (normalized.length === 0 && normalizedPages.length === 0 && prepared.length === 0 && lessonPrepared.length === 0) throw new Error("JSON 裡沒有 chapters、pages、preparedChapterAids 或 preparedLessonPoints 陣列");
      setChapters(normalized);
      setPages(normalizedPages);
      setPreparedChapterAids(prepared);
      setPreparedLessonPoints(lessonPrepared);
      setFileName(file.name);
      toast.success(`已讀取 ${normalized.length} 個主章節、${normalizedPages.length} 頁內容、${prepared.length} 章預生成內容、${lessonPrepared.reduce((sum, item) => sum + (item.points?.length || 0), 0)} 個知識點`);
    } catch (error) {
      setChapters([]);
      setPages([]);
      setPreparedChapterAids([]);
      setPreparedLessonPoints([]);
      toast.error(error instanceof Error ? error.message : "JSON 格式無法解析");
    }
  };

  const totalItems = chapters.reduce((sum, chapter) => sum + 1 + (chapter.sections?.length || 0), 0);
  const mdPages = pages.filter(page => page.markdown).length;
  const textPages = pages.filter(page => page.text).length;
  const preparedLessonPointCount = preparedLessonPoints.reduce((sum, item) => sum + (item.points?.length || 0), 0);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="w-5 h-5 text-sky-600" />
            匯入章節/原文 JSON
          </DialogTitle>
          <DialogDescription>
            上傳本地端拆解好的目錄與頁面內容 JSON，系統會建立章節、頁碼、原文與 Markdown 快取。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Input type="file" accept=".json,application/json" onChange={(event) => handleFile(event.target.files?.[0])} />
          {fileName && (
            <div className="rounded-md border bg-slate-50 p-3 text-sm text-slate-700">
              <div className="font-medium">{fileName}</div>
              <div className="mt-1 text-xs text-slate-500">
                {chapters.length} 個主章節，合計 {totalItems} 個章節/小節；{pages.length} 頁內容（TXT {textPages} / MD {mdPages}）；{preparedChapterAids.length} 章預生成內容；{preparedLessonPointCount} 個知識點
              </div>
            </div>
          )}
          {chapters.length > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-md border">
              {chapters.slice(0, 8).map((chapter, index) => (
                <div key={`${chapter.title}-${index}`} className="border-b px-3 py-2 last:border-b-0">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800">{chapter.title}</span>
                    <Badge variant="outline" className="shrink-0">
                      {chapter.tocCode
                        ? `${chapter.tocCode}（PDF ${chapter.startPage}${chapter.endPage ? `-${chapter.endPage}` : ""}）`
                        : (chapter.startPage > 0 ? `${chapter.startPage}${chapter.endPage ? `-${chapter.endPage}` : ""}` : "待換算")}
                    </Badge>
                  </div>
                  {(chapter.sections?.length || 0) > 0 && (
                    <div className="mt-1 text-xs text-slate-500">
                      {chapter.sections!.length} 個小節：{chapter.sections!.slice(0, 3).map(section => section.title).join("、")}
                    </div>
                  )}
                </div>
              ))}
              {chapters.length > 8 && (
                <div className="px-3 py-2 text-xs text-slate-500">還有 {chapters.length - 8} 個主章節未顯示</div>
              )}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={replaceExisting} onCheckedChange={(checked) => setReplaceExisting(checked === true)} />
            匯入前先清空此書目前章節
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>取消</Button>
          <Button onClick={() => void onImport(chapters, pages, preparedChapterAids, preparedLessonPoints, replaceExisting)} disabled={(chapters.length === 0 && pages.length === 0 && preparedChapterAids.length === 0 && preparedLessonPointCount === 0) || isPending}>
            {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            匯入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== PDF 預覽元件 =====
// pdfjs-dist 使用動態載入，避免 Vite build 時 OOM
let pdfjsLibCache: any = null;
async function getPdfjsLib() {
  if (!pdfjsLibCache) {
    pdfjsLibCache = await import('pdfjs-dist');
    pdfjsLibCache.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLibCache.version}/build/pdf.worker.min.mjs`;
  }
  return pdfjsLibCache;
}
function PdfViewer({
  pdfUrl,
  currentPage,
  onPageChange,
  totalPages,
  pageOffset = 0,
  onAdjustPages,
  splitPageMode = false,
  bookId,
}: {
  pdfUrl: string;
  currentPage: number;
  onPageChange: (page: number) => void;
  totalPages: number;
  pageOffset?: number;
  onAdjustPages?: (delta: number) => void;
  splitPageMode?: boolean;
  bookId?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [scale, setScale] = useState(1.2);
  const renderTaskRef = useRef<any>(null);

  const goTo = (page: number) => {
    const p = Math.max(1, Math.min(totalPages, page));
    onPageChange(p);
  };

  // 鍵盤控制：左右鍵翻頁、+/-鍵縮放
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 避免在輸入框中觸發
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        goTo(currentPage - 1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        goTo(currentPage + 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setScale(s => Math.min(3, parseFloat((s + 0.2).toFixed(1))));
      } else if (e.key === '-') {
        e.preventDefault();
        setScale(s => Math.max(0.5, parseFloat((s - 0.2).toFixed(1))));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentPage, totalPages]);

  useEffect(() => {
    // 單頁模式：不載入完整 PDF
    if (splitPageMode) return;
    let cancelled = false;
    setLoading(true);
    // 透過後端代理載入 PDF，繞過 CORS 限制
    const proxiedUrl = pdfUrl.startsWith('/') || pdfUrl.includes('/api/pdf-proxy')
      ? pdfUrl
      : `/api/pdf-proxy?url=${encodeURIComponent(pdfUrl)}`;
    getPdfjsLib().then(lib => {
      lib.getDocument(proxiedUrl).promise.then((doc: any) => {
        if (!cancelled) {
          setPdfDoc(doc);
          setLoading(false);
        }
      }).catch(() => {
        if (!cancelled) setLoading(false);
      });
    });
    return () => { cancelled = true; };
  }, [pdfUrl, splitPageMode]);

  // 單頁模式：當頁碼變化時載入對應單頁 PDF
  useEffect(() => {
    if (!splitPageMode || !bookId) return;
    let cancelled = false;
    setLoading(true);
    setPdfDoc(null);
    fetch(`/api/trpc/smartBookAdmin.getBookPageUrl?input=${encodeURIComponent(JSON.stringify({ json: { bookId, pageNumber: currentPage } }))}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        const pageUrl = data?.result?.data?.json?.url;
        if (pageUrl) {
          const proxiedUrl = `/api/pdf-proxy?url=${encodeURIComponent(pageUrl)}`;
          getPdfjsLib().then(lib => {
            lib.getDocument(proxiedUrl).promise.then((doc: any) => {
              if (!cancelled) { setPdfDoc(doc); setLoading(false); }
            }).catch(() => { if (!cancelled) setLoading(false); });
          });
        } else {
          setLoading(false);
        }
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [splitPageMode, bookId, currentPage]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const renderPage = async () => {
      // 取消上一個渲染任務
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }

      // 單頁模式下，單頁 PDF 只有第 1 頁
      const pageIndex = splitPageMode ? 1 : currentPage;
      const page = await pdfDoc.getPage(pageIndex);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current!;
      const context = canvas.getContext("2d")!;
      canvas.height = viewport.height;
      canvas.width = viewport.width;

      const renderTask = page.render({ canvasContext: context, viewport });
      renderTaskRef.current = renderTask;
      try {
        await renderTask.promise;
      } catch (e: any) {
        if (e?.name !== "RenderingCancelledException") console.error(e);
      }

      // 渲染文字層（讓使用者可以框選文字）
      if (textLayerRef.current && !cancelled) {
        const textLayerDiv = textLayerRef.current;
        textLayerDiv.innerHTML = '';
        const textContent = await page.getTextContent();
        if (!cancelled) {
          const { TextLayer } = await import('pdfjs-dist');
          const textLayer = new TextLayer({
            textContentSource: textContent,
            container: textLayerDiv,
            viewport,
          });
          await textLayer.render();
        }
      }
    };

    renderPage();
    return () => { cancelled = true; };
  }, [pdfDoc, currentPage, scale, loading]);

  // 驗證頁碼轉換：展示頁碼 = PDF 頁碼 - pageOffset
  const displayPage = currentPage - pageOffset;
  const displayTotal = totalPages - pageOffset;
  // 輸入展示頁碼時轉回 PDF 頁碼
  const goToDisplay = (displayP: number) => {
    const pdfPage = displayP + pageOffset;
    goTo(pdfPage);
  };

  return (
    <div className="flex flex-col h-full bg-gray-100">
      {/* 工具列 */}
      <div className="flex items-center gap-2 p-2 bg-white border-b text-sm">
        <Button variant="ghost" size="icon" onClick={() => goTo(currentPage - 1)} disabled={currentPage <= 1 + pageOffset}>
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <div className="flex items-center gap-1">
          <Input
            type="number"
            value={displayPage > 0 ? displayPage : ""}
            onChange={e => goToDisplay(parseInt(e.target.value) || 1)}
            className="w-16 h-7 text-center text-sm"
            min={1}
            max={displayTotal}
          />
          <span className="text-gray-500">/ {displayTotal > 0 ? displayTotal : totalPages}</span>
        </div>
        <Button variant="ghost" size="icon" onClick={() => goTo(currentPage + 1)} disabled={currentPage >= totalPages}>
          <ChevronRight className="w-4 h-4" />
        </Button>
        {onAdjustPages && (
          <button
            className="flex items-center gap-1 ml-2 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 text-xs text-amber-700 hover:bg-amber-100 whitespace-nowrap"
            onClick={() => {
              // 目前 PDF 頁碼設為書本第 1 頁
              // 新 pageOffset = currentPage - 1
              const newOffset = currentPage - 1;
              const delta = newOffset - pageOffset;
              if (delta !== 0) onAdjustPages(delta);
            }}
            title={`將 PDF 第 ${currentPage} 頁設為書本第 1 頁`}
          >
            📌 以此頁作為第1頁
          </button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-lg font-bold" onClick={() => setScale(s => Math.max(0.5, parseFloat((s - 0.2).toFixed(1))))}>-</Button>
          <span className="text-xs text-gray-500 min-w-[40px] text-center">{Math.round(scale * 100)}%</span>
          <Button variant="ghost" size="sm" className="w-8 h-8 p-0 text-lg font-bold" onClick={() => setScale(s => Math.min(3, parseFloat((s + 0.2).toFixed(1))))}>+</Button>
        </div>
      </div>

      {/* PDF 畫布 - overflow-auto 確保縮放後可滾動 */}
      <div className="flex-1 overflow-auto">
        <div className="flex justify-center p-4 min-h-full relative">
          {loading && (
            <div className="flex items-center gap-2 text-gray-500 mt-20">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>載入 PDF 中...</span>
            </div>
          )}
          {/* canvas 始終存在於 DOM，避免條件渲染導致 ref 在 useEffect 後才 mount */}
          <div style={{ position: 'relative', display: loading ? 'none' : 'inline-block' }}>
            <canvas ref={canvasRef} className="shadow-lg" />
            {/* 文字層：疊加在 canvas 上方，透明但可選取（使用 pdfjs 官方 CSS） */}
            <div
              ref={textLayerRef}
              className="textLayer"
              style={{ position: 'absolute', top: 0, left: 0 }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== 章節編輯面板 =====
function ChapterEditor({
  bookId,
  totalPages,
  currentPdfPage,
  pageOffset,
  onJumpToPage,
  onRefresh,
  isPollingPageCache,
  pageCacheProgress,
  setShowPageCacheDialog,
  onShowCleanPreview,
}: {
  bookId: number;
  totalPages: number;
  currentPdfPage: number;
  pageOffset: number;
  onJumpToPage: (page: number) => void;
  onRefresh: () => void;
  isPollingPageCache: boolean;
  pageCacheProgress: { current: number; total: number; success: number; skipped: number; failed: number; status: string } | undefined;
  setShowPageCacheDialog: (open: boolean) => void;
  onShowCleanPreview?: () => void;
}) {
  // ===== 頁面快取內容預覽 =====
  const [showCacheListDialog, setShowCacheListDialog] = useState(false);
  const [showChapterImportDialog, setShowChapterImportDialog] = useState(false);
  const [cacheListPage, setCacheListPage] = useState(1);
  const [expandedCacheId, setExpandedCacheId] = useState<number | null>(null);
  const cachePageSize = 15;
  const { data: cacheListData, refetch: refetchCacheList } = trpc.smartBookAdmin.getPageCacheList.useQuery(
    { bookId, page: cacheListPage, pageSize: cachePageSize },
    { enabled: showCacheListDialog }
  );
  const deletePageCacheMutation = trpc.smartBookAdmin.deletePageCache.useMutation({
    onSuccess: () => { refetchCacheList(); },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });
  const updatePageCacheMutation = trpc.smartBookAdmin.updatePageCache.useMutation({
    onSuccess: () => { refetchCacheList(); setEditingCacheId(null); setEditingCacheText(''); toast.success('已儲存編輯內容'); },
    onError: (err) => toast.error('儲存失敗：' + err.message),
  });
  const [editingCacheId, setEditingCacheId] = useState<number | null>(null);
  const [editingCacheText, setEditingCacheText] = useState('');
  const typeLabel: Record<string, string> = {
    summary: '整理重點',
    exam_points: '考點',
    example: '用例子解釋',
  };
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.smartBookAdmin.getById.useQuery({ id: bookId });
  const updateChapter = trpc.smartBookAdmin.updateChapter.useMutation({
    onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); },
  });
  const addChapter = trpc.smartBookAdmin.addChapter.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success("章節已新增");
    },
  });
  const deleteChapter = trpc.smartBookAdmin.deleteChapter.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success("章節已刪除");
    },
  });
  const importLocalPackage = trpc.smartBookAdmin.importLocalPackage.useMutation({
    onSuccess: (result, variables) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      if (variables.suppressImportToast) return;
      setShowChapterImportDialog(false);
      toast.success(`已匯入 ${result.importedChapters} 個章節/小節、${result.importedPages} 頁原文、${result.importedPreparedAids ?? 0} 筆預生成快取`);
    },
    onError: (err) => toast.error(`匯入失敗：${err.message}`),
  });
  const reorderChapters = trpc.smartBookAdmin.reorderChapters.useMutation({
    onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); },
    onError: (err) => toast.error('更新順序失敗：' + err.message),
  });

  const startRecalcJobMutation = trpc.smartBookAdmin.startRecalcJob.useMutation({
    onError: (err) => toast.error('換算節頁碼失敗：' + err.message),
  });
  const [recalcJobRunning, setRecalcJobRunning] = useState(false);
  const recalcJobStatus = trpc.smartBookAdmin.getRecalcJobStatus.useQuery(
    { id: bookId },
    { enabled: recalcJobRunning, refetchInterval: recalcJobRunning ? 3000 : false }
  );
  useEffect(() => {
    if (!recalcJobRunning || !recalcJobStatus.data) return;
    const { isDone, isFailed, message } = recalcJobStatus.data;
    // 每次輪詢都更新書本詳情（顯示進度）
    utils.smartBookAdmin.getById.invalidate({ id: bookId });
    if (isDone || isFailed) {
      setRecalcJobRunning(false);
      if (isDone) {
        if (message.startsWith('RECALC_DONE:')) {
          try {
            const parsed = JSON.parse(message.slice('RECALC_DONE:'.length));
            toast.success(`節頁碼換算完成！成功 ${parsed.fixedCount} 個，未找到 ${parsed.notFoundCount} 個`);
          } catch { toast.success('節頁碼換算完成！'); }
        } else {
          toast.success(`節頁碼換算完成！${message}`);
        }
      } else toast.error(`換算節頁碼失敗：${message}`);
    }
  }, [recalcJobStatus.data, recalcJobRunning]);
  // 相容舊版呼叫方式（保留同名以減少其他地方的修改）
  const recalcSectionPages = {
    isPending: recalcJobRunning || startRecalcJobMutation.isPending,
    mutate: (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number }) => {
      startRecalcJobMutation.mutate(input, {
        onSuccess: () => {
          setRecalcJobRunning(true);
          toast.info('已開始換算節頁碼（背景執行），請稍候...');
        },
      });
    },
    mutateAsync: async (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number }) => {
      await startRecalcJobMutation.mutateAsync(input);
      setRecalcJobRunning(true);
      return { fixedCount: 0, notFoundCount: 0, total: 0 }; // 非同步，結果由輪詢處理
    },
  };
  // 搜尋節頁碼對話框 state
  const [searchRangeDialog, setSearchRangeDialog] = useState<{
    open: boolean;
    chapterId?: number;
    defaultStart?: number;
    defaultEnd?: number;
  }>({ open: false });
  const [searchRangeStart, setSearchRangeStart] = useState<string>('');
  const [searchRangeEnd, setSearchRangeEnd] = useState<string>('');

  const autoSplitChapter = trpc.smartBookAdmin.autoSplitChapter.useMutation({
    onSuccess: (result, vars) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success(`AI 已成功拆分為 ${result.count} 個子主題！`);
      setSplittingId(null);
      setExpandedId(vars.chapterId);
    },
    onError: (err) => {
      toast.error(err.message || "AI 拆分失敗");
      setSplittingId(null);
    },
  });
  const generateQA = trpc.smartBookAdmin.generateChapterQA.useMutation({
    onSuccess: (data, vars) => {
      if (data.generated) {
        utils.smartBookAdmin.getById.invalidate({ id: bookId });
      }
    },
  });
  const [generatingQAId, setGeneratingQAId] = useState<number | null>(null);
  // AI 自動出題（選擇題）
  const [generatingQuizId, setGeneratingQuizId] = useState<number | null>(null);
  const [batchGeneratingQuiz, setBatchGeneratingQuiz] = useState(false);
  const [quizGenJobId, setQuizGenJobId] = useState<string | null>(null);
  const [quizGenProgress, setQuizGenProgress] = useState<{ current: number; total: number } | null>(null);
  const [isPollingQuizProgress, setIsPollingQuizProgress] = useState(false);
  const { data: quizAutoGenData, refetch: refetchQuizAutoGenProgress } = trpc.smartBookLearningAdmin.getAutoGenProgress.useQuery(
    { bookId },
    { enabled: isPollingQuizProgress, refetchInterval: isPollingQuizProgress ? 2000 : false }
  );
  // 全書一鍵出題進度輪詢
  const { data: quizAutoGenProgressData } = trpc.smartBookLearningAdmin.getQuizAutoGenProgress.useQuery(
    { bookId },
    { enabled: isPollingQuizProgress, refetchInterval: isPollingQuizProgress ? 2000 : false }
  );
  const autoGenerateQuiz = trpc.smartBookLearningAdmin.autoGenerateAllChaptersQuiz.useMutation({
    onMutate: () => { setIsPollingQuizProgress(true); setBatchGeneratingQuiz(true); },
    onSuccess: (data) => {
      setGeneratingQuizId(null);
      // 不要在這裡關閉 isPollingQuizProgress，由進度輪詢來控制
      // setBatchGeneratingQuiz 保持 true 直到進度完成
      if (data.jobId) {
        setQuizAutoGenJobId(data.jobId);
        setQuizAutoGenReport(null);
      }
    },
    onError: (err) => {
      setGeneratingQuizId(null);
      setBatchGeneratingQuiz(false);
      setIsPollingQuizProgress(false);
      setQuizGenProgress(null);
      toast.error('出題失敗：' + err.message);
    },
  });
  // 監聽進度完成，關閉輪詢
  useEffect(() => {
    if (quizAutoGenProgressData?.status === 'done') {
      setIsPollingQuizProgress(false);
      setBatchGeneratingQuiz(false);
      setQuizGenProgress(null);
      refetchQuizCounts();
      refetchReviewQuizCounts();
      if (quizAutoGenProgressData.totalGenerated > 0) {
        toast.success(`AI 出題完成！共新生成 ${quizAutoGenProgressData.totalGenerated} 道題目！`);
      } else {
        toast.success('出題完成！所有章節題目已是最新，無需重新生成。如需重新出題請勾選「取代現有題目」');
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizAutoGenProgressData?.status]);

  // 取得各章節題目數量（學習腳本）
  const { data: quizCountsData, refetch: refetchQuizCounts } = trpc.smartBookLearningAdmin.getChapterQuizCounts.useQuery(
    { bookId },
    { staleTime: 30 * 1000 }
  );
  // 考古題出題報告（提前宣告，避免 TDZ 錯誤）
  const [quizAutoGenJobId, setQuizAutoGenJobId] = useState<string | null>(null);
  // 考古題出題報告輪詢
  const { data: quizAutoGenReportData } = trpc.smartBookLearningAdmin.getQuizAutoGenReport.useQuery(
    { jobId: quizAutoGenJobId ?? '' },
    {
      enabled: !!quizAutoGenJobId,
      refetchInterval: (data: any) => {
        if (data?.done) return false;
        return 3000;
      },
      onSuccess: (data: any) => {
        if (data?.done) {
          setQuizAutoGenReport(data);
          setQuizAutoGenJobId(null);
          setShowQuizReportDialog(true);
          refetchQuizCounts();
          refetchReviewQuizCounts();
        }
      },
    }
  );
  // 取得各章節選擇題數量（含子章節累計，與學生端一致）
  const { data: reviewQuizCountsData, refetch: refetchReviewQuizCounts } = trpc.smartBookLearningAdmin.getChapterReviewQuizCounts.useQuery(
    { bookId },
    { staleTime: 30 * 1000 }
  );
  // 單個 Q&A 自訂題數
  const [showQACountPicker, setShowQACountPicker] = useState<number | null>(null); // chapterId
  const [singleQACount, setSingleQACount] = useState(5);
  // 一鍵生成選擇題
  const [generatingQuestionsId, setGeneratingQuestionsId] = useState<number | null>(null);
  // ===== 申論題相關 =====
  const [showSingleChapterEssayDialog, setShowSingleChapterEssayDialog] = useState<{ chapterId: number; title: string } | null>(null);
  const [singleChapterEssayCount, setSingleChapterEssayCount] = useState<number>(() => {
    return parseInt(localStorage.getItem('singleChapterEssayCount') || '3', 10);
  });
  const [singleChapterEssayDifficulty, setSingleChapterEssayDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() => {
    return (localStorage.getItem('singleChapterEssayDifficulty') as any) || 'medium';
  });
  const [generatingEssayId, setGeneratingEssayId] = useState<number | null>(null);
  // 全書一鍵出申論題
  const [showBookEssayDialog, setShowBookEssayDialog] = useState(false);
  const [bookEssayCountPerChapter, setBookEssayCountPerChapter] = useState<number>(() =>
    parseInt(localStorage.getItem('bookEssayCountPerChapter') || '3', 10)
  );
  const [bookEssayDifficulty, setBookEssayDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() =>
    (localStorage.getItem('bookEssayDifficulty') as any) || 'mixed'
  );
  const [batchGeneratingEssay, setBatchGeneratingEssay] = useState(false);
  const generateBookEssayQuestions = trpc.smartBookAdmin.generateBookEssayQuestions.useMutation({
    onSuccess: (data) => {
      // setBatchGeneratingEssay 已在 Dialog 確認時設定，這裡不需重複設定
      toast.info(`已開始對 ${data.total} 個章節生成申論題（背景執行），請稍候...`);
      // 每 5 秒 refetch 一次題數，持續 3 分鐘
      let count = 0;
      const interval = setInterval(() => {
        refetchEssayCounts();
        count++;
        if (count >= 36) { clearInterval(interval); setBatchGeneratingEssay(false); toast.success('全書申論題生成完成！'); }
      }, 5000);
    },
    onError: (err) => { setBatchGeneratingEssay(false); toast.error('全書申論題生成失敗：' + err.message); },
  });
  const generateChapterEssayQuestions = trpc.smartBookAdmin.generateChapterEssayQuestions.useMutation({
    onSuccess: (data, vars) => {
      setGeneratingEssayId(null);
      refetchEssayCounts();
      toast.success(`申論題生成完成！新增 ${data.inserted} 題（共 ${data.total} 題）`);
    },
    onError: (err) => { setGeneratingEssayId(null); toast.error('申論題生成失敗：' + err.message); },
  });
  const { data: essayCountsData, refetch: refetchEssayCounts } = trpc.smartBookAdmin.getBookEssayQuestionCounts.useQuery(
    { bookId },
    { staleTime: 30 * 1000 }
  );

  const generateChapterQuestions = trpc.smartBookAdmin.generateChapterQuestions.useMutation({
    onSuccess: (data, vars) => {
      setGeneratingQuestionsId(null);
      refetchQuestionCounts();
      refetchReviewQuizCounts();
      toast.success(`生成完成！新增 ${data.inserted} 題（共 ${data.total} 題）`);
    },
    onError: (err) => { setGeneratingQuestionsId(null); toast.error('生成失敗：' + err.message); },
  });
  const { data: questionCountsData, refetch: refetchQuestionCounts } = trpc.smartBookAdmin.getBookQuestionCounts.useQuery(
    { bookId },
    { staleTime: 30 * 1000 }
  );
  // 全書出題每章節題數（與一鍵全書處理共用 localStorage key）
  const [questionsPerChapter, setQuestionsPerChapter] = useState<number>(() => {
    return parseInt(localStorage.getItem('batchQuestionsPerChapter') || '5', 10);
  });
  // 全書一鍵出題難度選擇（記住上次選擇）
  const [quizDifficulty, setQuizDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() => {
    return (localStorage.getItem('quizDifficulty') as any) || 'mixed';
  });
  const [showQuizDiffDialog, setShowQuizDiffDialog] = useState(false);
  // 全書一鍵出題模式（變化題/換選項/兩者都出）
  const [batchQuizMode, setBatchQuizMode] = useState<'variation' | 'option_swap' | 'both'>(() => {
    return (localStorage.getItem('batchQuizMode') as any) || 'variation';
  });
  const [showQuizReportDialog, setShowQuizReportDialog] = useState(false);
  const [quizAutoGenReport, setQuizAutoGenReport] = useState<{
    done: boolean;
    totalGenerated: number;
    chapterReports: Array<{
      chapterId: number;
      chapterTitle: string;
      examSourceCount: number;
      generated: number;
      skipped: number;
      status: 'done' | 'skipped' | 'error';
    }>;
    completedAt: number;
    error?: string;
  } | null>(null);
  // 全書一鍵出題類型勾選
  const [batchReplaceExisting, setBatchReplaceExisting] = useState<boolean>(false);
  const [batchQuizTypes, setBatchQuizTypes] = useState<{ multiple: boolean; essay: boolean }>(() => {
    const saved = localStorage.getItem('batchQuizTypes');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return { multiple: true, essay: true };
  });
  // 單章節出題難度+題數選擇 Dialog
  const [showSingleChapterQuizDialog, setShowSingleChapterQuizDialog] = useState<{ chapterId: number; title: string } | null>(null);
  const [singleChapterQuizCount, setSingleChapterQuizCount] = useState<number>(() => {
    return parseInt(localStorage.getItem('singleChapterQuizCount') || '5', 10);
  });
  const [singleChapterQuizDifficulty, setSingleChapterQuizDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() => {
    return (localStorage.getItem('singleChapterQuizDifficulty') as any) || 'mixed';
  });
  // 章節快速預覽 Modal（點擊 N題 標籤）
  const [chapterQuizPreview, setChapterQuizPreview] = useState<{ chapterId: number; title: string } | null>(null);
  const { data: chapterPreviewData, isLoading: chapterPreviewLoading } = trpc.smartBookAdmin.getBookQuestions.useQuery(
    { bookId, chapterId: chapterQuizPreview?.chapterId },
    { enabled: !!chapterQuizPreview }
  );
  // 題目管理 Modal
  const [showQuizManager, setShowQuizManager] = useState(false);
  const [quizManagerSearch, setQuizManagerSearch] = useState('');
  const [quizManagerEditId, setQuizManagerEditId] = useState<number | null>(null);
  const [quizManagerEditData, setQuizManagerEditData] = useState<any>(null);
  const { data: allQuestionsData, refetch: refetchAllQuestions } = trpc.smartBookAdmin.getBookQuestions.useQuery(
    { bookId },
    { enabled: showQuizManager }
  );
  const updateQuestion = trpc.smartBookAdmin.updateQuestion.useMutation({
    onSuccess: () => { refetchAllQuestions(); setQuizManagerEditId(null); toast.success('已更新'); },
    onError: (err) => toast.error('更新失敗：' + err.message),
  });
  const deleteQuestion = trpc.smartBookAdmin.deleteQuestion.useMutation({
    onSuccess: () => { refetchAllQuestions(); toast.success('已刪除'); },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });
  // Q&A 管理介面
  const [showQAManager, setShowQAManager] = useState<{ chapterId: number; title: string } | null>(null);
  const { data: qaList, refetch: refetchQA } = trpc.smartBookAdmin.getChapterQA.useQuery(
    { bookId, chapterId: showQAManager?.chapterId ?? 0 },
    { enabled: !!showQAManager }
  );
  const updateQA = trpc.smartBookAdmin.updateQA.useMutation({
    onSuccess: () => { refetchQA(); toast.success("已更新"); setEditingQAId(null); },
    onError: (err) => toast.error("更新失敗：" + err.message),
  });
  const deleteQA = trpc.smartBookAdmin.deleteQA.useMutation({
    onSuccess: () => { refetchQA(); toast.success("已刪除"); },
    onError: (err) => toast.error("刪除失敗：" + err.message),
  });
  const [editingQAId, setEditingQAId] = useState<number | null>(null);
  const [editQAQuestion, setEditQAQuestion] = useState("");
  const [editQAAnswer, setEditQAAnswer] = useState("");
  const [showAddQAForm, setShowAddQAForm] = useState(false);
  const [newQAQuestion, setNewQAQuestion] = useState("");
  const [newQAAnswer, setNewQAAnswer] = useState("");
  const addQA = trpc.smartBookAdmin.addQA.useMutation({
    onSuccess: () => { refetchQA(); toast.success("已新增 QA"); setShowAddQAForm(false); setNewQAQuestion(""); setNewQAAnswer(""); },
    onError: (err) => toast.error("新增失敗：" + err.message),
  });
  const regenerateChapterQA = trpc.smartBookAdmin.regenerateChapterQA.useMutation({
    onSuccess: (data) => { refetchQA(); toast.success(`重新生成完成，共 ${data.count} 題`); },
    onError: (err) => toast.error("重新生成失敗：" + err.message),
  });

  const clearSubTopics = trpc.smartBookAdmin.clearSubTopics.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success("已清除子主題");
    },
  });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editStart, setEditStart] = useState(1);
  const [editEnd, setEditEnd] = useState(1);
  // 主章節起始頁快速編輯
  const [editingStartPageId, setEditingStartPageId] = useState<number | null>(null);
  const [editingStartPageValue, setEditingStartPageValue] = useState(1);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newStart, setNewStart] = useState(1);
  const [newEnd, setNewEnd] = useState(10);
  const [newChapterNum, setNewChapterNum] = useState(1);
  const [splittingId, setSplittingId] = useState<number | null>(null);
  // 預設展開第一個有子節的章節
  const [expandedId, setExpandedId] = useState<number | null>(() => {
    return null; // 初始為 null，待資料載入後在 useEffect 中設定
  });
  const [clearConfirmId, setClearConfirmId] = useState<number | null>(null);
  // 子節頁碼 inline 編輯
  const [editingSubPageId, setEditingSubPageId] = useState<number | null>(null);
  const [editingSubStart, setEditingSubStart] = useState(1);
  const [editingSubEnd, setEditingSubEnd] = useState(1);
  const [editingSubTitleId, setEditingSubTitleId] = useState<number | null>(null);
  const [editingSubTitleValue, setEditingSubTitleValue] = useState('');
  const [selectedSubIds, setSelectedSubIds] = useState<Set<number>>(new Set());
  const [batchDeleteChapterId, setBatchDeleteChapterId] = useState<number | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const ocrImageMutation = trpc.smartBookMarkdown.ocrImage.useMutation();
  const [ocrPageLoading, setOcrPageLoading] = useState(false);
  const [ocrPageResult, setOcrPageResult] = useState<{ pageNumber: number; sectionTitle: string; match: boolean | null } | null>(null);
  const ocrPageNumberMutation = trpc.smartBookMarkdown.ocrPageNumber.useMutation();
  const ocrSectionTitlesMutation = trpc.smartBookMarkdown.ocrSectionTitles.useMutation();
  // 批次貼圖辨識節標題對話框
  const [batchOcrDialog, setBatchOcrDialog] = useState<{ open: boolean; stId: number; stTitle: string; sections: any[] } | null>(null);
  const [batchOcrLoading, setBatchOcrLoading] = useState(false);
  const [batchOcrResult, setBatchOcrResult] = useState<Array<{ index: number; title: string }>>([]);
  const [batchOcrEdits, setBatchOcrEdits] = useState<Record<number, string>>({});
  // 第三層節標題 inline 編輯
  const [editingSecTitleId, setEditingSecTitleId] = useState<number | null>(null);
  const [editingSecTitleValue, setEditingSecTitleValue] = useState('');
  const [ocrSecTitleLoading, setOcrSecTitleLoading] = useState(false);
  // 新增子節：記錄哪個章節正在顯示「新增子節」表單
  const [addSubForChapterId, setAddSubForChapterId] = useState<number | null>(null);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubStart, setNewSubStart] = useState(1);
  const [newSubEnd, setNewSubEnd] = useState(1);

  const batchDeleteChapters = trpc.smartBookAdmin.batchDeleteChapters.useMutation({
    onSuccess: () => {
      setSelectedSubIds(new Set());
      setBatchDeleteChapterId(null);
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
    }
  });

  const chapters = data?.chapters || [];
  // 只顯示主章節（無 parentChapterId）
  const mainChapters = chapters.filter((ch: any) => !ch.parentChapterId);
  // 取得某章節的子節
  const getSubTopics = (chId: number) => chapters.filter((ch: any) => ch.parentChapterId === chId);

  // structureLevel 感知標籤（解題書模式 level=5 使用「主題/題型」，其他使用「章/節」）
  const bookStructureLevel = (data?.book as any)?.structureLevel ?? 2;
  const isQuizBook = bookStructureLevel === 5;
  const chapterLabel = isQuizBook ? '主題' : '章';
  const sectionLabel = isQuizBook ? '題型' : '節';
  const addChapterLabel = isQuizBook ? '新增主題' : '新增章節';
  const addSectionLabel = isQuizBook ? '新增題型' : '新增子節';
  const chapterPlaceholder = isQuizBook ? '主題標題（如：主題1 死刑的概念）' : '章節標題';
  const sectionPlaceholder = isQuizBook ? '題型標題（如：題型1.1 死刑的定義）' : '節標題';

  // 資料載入後，自動展開第一個有節的章節
  useEffect(() => {
    if (chapters.length > 0 && expandedId === null) {
      const firstWithSubs = mainChapters.find((ch: any) => chapters.some((c: any) => c.parentChapterId === ch.id));
      if (firstWithSubs) setExpandedId(firstWithSubs.id);
    }
  }, [chapters.length]);

  // 書本印刷頁碼 = PDF頁碼 - pageOffset
  const displayPage = currentPdfPage - pageOffset;

  // 找出目前頁碼所在的章節（startPage/endPage 已是書本印刷頁碼）
  const currentChapter = chapters.find(
    ch => displayPage >= ch.startPage && displayPage <= ch.endPage
  );
  const formatChapterPageLabel = (chapter: any, pageCount?: number) => {
    const pdfRange = chapter.endPage && chapter.endPage !== chapter.startPage
      ? `PDF ${chapter.startPage}-${chapter.endPage}`
      : `PDF ${chapter.startPage || '?'}`;
    if (chapter.tocCode) {
      return `${chapter.tocCode}（${pdfRange}${pageCount ? `，${pageCount}頁` : ""}）`;
    }
    return `第 ${chapter.startPage || '?'}-${chapter.endPage} 頁${pageCount ? `（${pageCount}頁）` : ""}`;
  };

  // ===== 共用：計算標題最終顯示格式（與節顯示邏輯保持一致）=====
  /**
   * 計算標題最終顯示格式
   * @param title 輸入的標題文字
   * @param chapterNumber 章號（主章節用）
   * @param isSection 是否為節（子章節）
   */
  const getDisplayTitle = (title: string, chapterNumber?: number, isSection = false): string => {
    if (!title.trim()) return '';
    // 解題書模式：直接顯示
    if (isQuizBook) return title;
    if (isSection) {
      // 節：如果已有章/節/部/篇/編等前綴，直接顯示
      if (/第[零〇一二三四五六七八九十百\d]+[章節部篇編]/.test(title)) return title;
      // 如果以「附錄」、「附件」開頭，直接顯示
      if (/^附[錄件]/.test(title)) return title;
      // 否則原樣顯示（節名稱不自動加章號）
      return title;
    } else {
      // 主章節：直接顯示原始標題（章號由 chapterNumber 欄位決定，不在 title 中合成）
      return title;
    }
  };

  const startEdit = (ch: any) => {
    setEditingId(ch.id);
    setEditTitle(ch.title);
    setEditStart(ch.startPage);
    setEditEnd(ch.endPage);
  };

  const saveEdit = () => {
    if (!editingId) return;
    updateChapter.mutate({
      id: editingId,
      title: editTitle,
      startPage: editStart,
      endPage: editEnd,
    });
    setEditingId(null);
  };

  const moveChapter = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= mainChapters.length) return;
    const newOrder = [...mainChapters];
    [newOrder[idx], newOrder[target]] = [newOrder[target], newOrder[idx]];
    const orders = newOrder.map((ch: any, i: number) => ({ id: ch.id, sortOrder: i, chapterNumber: i + 1 }));
    reorderChapters.mutate({ bookId, orders });
  };

  const moveSectionOrder = (parentChapterId: number, sectionId: number, dir: -1 | 1) => {
    const subs = getSubTopics(parentChapterId);
    const idx = subs.findIndex((s: any) => s.id === sectionId);
    const target = idx + dir;
    if (target < 0 || target >= subs.length) return;
    // 建立新順序（交換兩個元素）
    const newOrder = [...subs];
    [newOrder[idx], newOrder[target]] = [newOrder[target], newOrder[idx]];
    // 只更新 sortOrder，不動 startPage/endPage
    const orders = newOrder.map((s: any, i: number) => ({
      id: s.id,
      sortOrder: i,
      chapterNumber: i + 1,
    }));
    reorderChapters.mutate({ bookId, orders });
  };

  const handleAdd = () => {
    addChapter.mutate({
      bookId,
      chapterNumber: newChapterNum,
      title: newTitle,
      startPage: newStart,
      endPage: newEnd,
    });
    setShowAddForm(false);
    setNewTitle("");
  };

  const handleAddSubSection = (parentChapterId: number) => {
    if (!newSubTitle.trim()) return;
    addChapter.mutate({
      bookId,
      chapterNumber: 0,
      title: newSubTitle,
      startPage: newSubStart,
      endPage: newSubEnd,
      parentChapterId,
    }, {
      onSuccess: () => {
        setAddSubForChapterId(null);
        setNewSubTitle('');
        setNewSubStart(1);
        setNewSubEnd(1);
        // 自動展開該章節
        setExpandedId(parentChapterId);
      }
    });
  };

  const importChapterJsonPackage = async (
    chaptersToImport: NormalizedChapterImport[],
    pagesToImport: NormalizedPageImport[],
    preparedChapterAids: PreparedChapterAidImport[],
    preparedLessonPoints: PreparedLessonPointsImport[],
    replaceExisting: boolean
  ) => {
    if (pagesToImport.length <= LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
      importLocalPackage.mutate({
        bookId,
        chapters: chaptersToImport,
        pages: pagesToImport,
        preparedChapterAids,
        preparedLessonPoints,
        replaceExistingChapters: replaceExisting,
        replacePageCache: true,
      });
      return;
    }

    try {
      let importedChapters = 0;
      let importedPages = 0;
      let importedPreparedAids = 0;
      let importedLessonPoints = 0;
      if (chaptersToImport.length > 0 || preparedChapterAids.length > 0 || preparedLessonPoints.length > 0) {
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: chaptersToImport,
          pages: [],
          preparedChapterAids,
          preparedLessonPoints,
          replaceExistingChapters: replaceExisting,
          replacePageCache: true,
          suppressImportToast: true,
        });
        importedChapters += result.importedChapters;
        importedPages += result.importedPages;
        importedPreparedAids += result.importedPreparedAids ?? 0;
        importedLessonPoints += result.importedLessonPoints ?? 0;
      }

      for (let index = 0; index < pagesToImport.length; index += LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
        const chunk = pagesToImport.slice(index, index + LOCAL_IMPORT_PAGE_CHUNK_SIZE);
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: [],
          pages: chunk,
          preparedChapterAids: [],
          preparedLessonPoints: [],
          replaceExistingChapters: false,
          replacePageCache: index === 0,
          suppressImportToast: true,
        });
        importedPages += result.importedPages;
      }

      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      setShowChapterImportDialog(false);
      toast.success(`匯入完成：${importedChapters} 個章節/小節、${importedPages} 頁原文、${importedPreparedAids} 章預生成內容、${importedLessonPoints} 個知識點`);
    } catch (error) {
      console.error(error);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <ChapterJsonImportDialog
        open={showChapterImportDialog}
        isPending={importLocalPackage.isPending}
        onClose={() => setShowChapterImportDialog(false)}
        onImport={importChapterJsonPackage}
      />
      {/* 目前頁碼提示 */}
      <div className="p-3 bg-blue-50 border-b text-sm">
        <div className="flex items-center justify-between">
          <span className="text-blue-700 font-medium">
            目前頁碼：第 {displayPage > 0 ? displayPage : 1} 頁
          </span>
          {currentChapter && (
            <Badge variant="secondary" className="text-xs">
              {currentChapter.title}
            </Badge>
          )}
        </div>
        {!currentChapter && (
          <p className="text-orange-600 text-xs mt-1">⚠️ 此頁尚未分配到任何章節</p>
        )}
      </div>

      {/* 章節列表 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {/* 全書一鍵批次出題 */}
        {chapters.length > 0 && (
          <>
          <div className="bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-green-700 font-medium">AI 自動出題</span>
              <div className="flex items-center gap-1.5">
                {/* 每章節題數選擇器 */}
                <div className="flex items-center gap-1">
                  <span className="text-xs text-green-600">每章</span>
                  <select
                    value={questionsPerChapter}
                    onChange={e => { const n = Number(e.target.value); setQuestionsPerChapter(n); localStorage.setItem('batchQuestionsPerChapter', String(n)); }}
                    className="h-7 text-xs border border-green-300 rounded px-1 bg-white text-green-700 focus:outline-none"
                    disabled={batchGeneratingQuiz || autoGenerateQuiz.isPending}
                  >
                    {[3, 5, 8, 10, 15, 20].map(n => (
                      <option key={n} value={n}>{n}題</option>
                    ))}
                  </select>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-sky-700 border-sky-300 hover:bg-sky-50"
                  onClick={() => setShowChapterImportDialog(true)}
                  title="匯入本地端拆解好的章節、頁碼、原文與 Markdown JSON"
                >
                  <FileJson className="w-3 h-3 mr-1" />匯入章節/原文 JSON
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-green-700 border-green-400 hover:bg-green-100"
                  disabled={(batchGeneratingQuiz && batchQuizTypes.multiple) || (batchGeneratingEssay && batchQuizTypes.essay)}
                  onClick={() => setShowQuizDiffDialog(true)}
                >
                  {(batchGeneratingQuiz || batchGeneratingEssay)
                    ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />生成中...</>
                    : <><BookOpenCheck className="w-3 h-3 mr-1" />全書一鍵出題</>}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-blue-700 border-blue-300 hover:bg-blue-50"
                  onClick={() => navigate(`/admin/smart-books/${bookId}/quiz`)}
                  title="查看和管理全書題目"
                >
                  <Pencil className="w-3 h-3 mr-1" />題目管理
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-amber-700 border-amber-300 hover:bg-amber-50"
                  onClick={() => navigate(`/admin/smart-books/${bookId}/exam-source`)}
                  title="管理考古題原題（活題練習用）"
                >
                  <BookOpen className="w-3 h-3 mr-1" />考古題管理
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-purple-700 border-purple-300 hover:bg-purple-50"
                  onClick={() => onShowCleanPreview?.()}
                  title="預覽考古題 MD 格式清洗效果，確認後再套用"
                >
                  <Eraser className="w-3 h-3 mr-1" />預覽清洗
                </Button>
              </div>
            </div>
            {isPollingQuizProgress && (
              <div className="space-y-1.5 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                <div className="flex justify-between text-xs text-green-700 font-medium">
                  <span className="flex items-center gap-1"><Loader2 className="w-3 h-3 animate-spin" />AI 出題進行中</span>
                  <span>{quizAutoGenProgressData?.current ?? 0} / {quizAutoGenProgressData?.total ?? chapters.length} 章節</span>
                </div>
                {quizAutoGenProgressData?.currentChapterTitle && (
                  <p className="text-xs text-green-600 truncate">目前：{quizAutoGenProgressData.currentChapterTitle}</p>
                )}
                <div className="w-full bg-green-200 rounded-full h-2">
                  <div
                    className="bg-green-500 h-2 rounded-full transition-all duration-500"
                    style={{ width: (quizAutoGenProgressData?.total ?? 0) > 0 ? `${Math.round((quizAutoGenProgressData!.current / quizAutoGenProgressData!.total) * 100)}%` : '5%' }}
                  />
                </div>
                <p className="text-xs text-green-500">已生成 {quizAutoGenProgressData?.totalGenerated ?? 0} 道題目，完成後自動顯示報告</p>
              </div>
            )}
            {batchGeneratingEssay && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-blue-600">
                  <span>申論題生成中</span>
                  <span className="font-medium">背景執行中...</span>
                </div>
                <div className="w-full bg-blue-200 rounded-full h-1.5">
                  <div className="bg-blue-500 h-1.5 rounded-full animate-pulse" style={{ width: '60%' }} />
                </div>
                <p className="text-xs text-blue-500">申論題背景生成中，請稍候...</p>
              </div>
            )}
          </div>

          {/* 批次預生成頁面快取 */}
          <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-orange-700 font-medium">頁面快取（整理重點 / 考點 / 用例子解釋）</span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-blue-600 border-blue-300 hover:bg-blue-50"
                  onClick={() => { setShowCacheListDialog(true); setCacheListPage(1); }}
                >
                  <Eye className="w-3 h-3 mr-1" />查看內容
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-orange-700 border-orange-400 hover:bg-orange-100"
                  disabled={isPollingPageCache}
                  onClick={() => setShowPageCacheDialog(true)}
                >
                  {isPollingPageCache
                    ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />生成中...</>
                    : <><Zap className="w-3 h-3 mr-1" />批次預生快取</>}
                </Button>
              </div>
            </div>
            {pageCacheProgress && (pageCacheProgress.status === 'running' || pageCacheProgress.status === 'done') && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-orange-600">
                  <span className="flex items-center gap-1">
                    {pageCacheProgress.status === 'running' && <Loader2 className="w-3 h-3 animate-spin" />}
                    生成進度
                    {pageCacheProgress.status === 'done' && <span className="text-green-600 font-medium">✔ 完成</span>}
                  </span>
                  <span className="font-medium">
                    {/* 每頁生 3 種，顯示頁數進度 */}
                    {pageCacheProgress.total > 0
                      ? `${Math.ceil(pageCacheProgress.current / 3)} / ${Math.ceil(pageCacheProgress.total / 3)} 頁`
                      : '--'}
                  </span>
                </div>
                <div className="w-full bg-orange-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full transition-all duration-500 ${pageCacheProgress.status === 'done' ? 'bg-green-500' : 'bg-orange-500'}`}
                    style={{ width: pageCacheProgress.total > 0 ? `${Math.round(pageCacheProgress.current / pageCacheProgress.total * 100)}%` : '0%' }}
                  />
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-green-600">✓ 成功 {Math.floor(pageCacheProgress.success / 3)} 頁</span>
                  <span className="text-gray-400">跳過 {Math.floor(pageCacheProgress.skipped / 3)} 頁</span>
                  {pageCacheProgress.failed > 0 && <span className="text-red-500">✗ 失敗 {pageCacheProgress.failed} 筆</span>}
                </div>
                {pageCacheProgress.status === 'running' && pageCacheProgress.total > 0 && (
                  <p className="text-xs text-orange-400">
                    剩餘約 {Math.ceil((pageCacheProgress.total - pageCacheProgress.current) / 3 * 4)} 秒
                  </p>
                )}
              </div>
            )}
          </div>
          </>
        )}
        {isLoading ? (
          <div className="flex items-center gap-2 text-gray-400 text-sm p-4">
            <Loader2 className="w-4 h-4 animate-spin" />載入中...
          </div>
        ) : chapters.length === 0 ? (
          <div className="text-center text-gray-400 text-sm p-8">
            <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p>尚未偵測到章節</p>
            <p className="text-xs mt-1">可手動新增或重新處理書本</p>
          </div>
        ) : (
          mainChapters.map((ch: any) => {
            const subTopics = getSubTopics(ch.id);
            const hasSubs = subTopics.length > 0;
            const isExpanded = expandedId === ch.id;
            const isSplitting = splittingId === ch.id;
            const chPages = (ch.endPage || ch.startPage) - ch.startPage + 1;
            return (
              <div key={ch.id}>
                <div
                  className={`border rounded-lg p-3 transition-colors ${
                    currentChapter?.id === ch.id ? "border-blue-400 bg-blue-50" : "border-gray-200 bg-white"
                  }`}
                >
                  {editingId === ch.id ? (
                    <div className="space-y-2">
                      <Input
                        value={editTitle}
                        onChange={e => setEditTitle(e.target.value)}
                        placeholder="章節標題"
                        className="text-sm h-8"
                      />
                      {editTitle.trim() && (
                        <div className="flex items-center gap-1.5 px-2 py-1 bg-blue-50 border border-blue-200 rounded text-xs">
                          <span className="text-blue-400 shrink-0">預覽：</span>
                          <span className="text-blue-700 font-medium truncate">{getDisplayTitle(editTitle, ch.chapterNumber, false)}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-gray-500 whitespace-nowrap">起始頁</span>
                        <Input
                          type="number"
                          value={editStart}
                          onChange={e => setEditStart(parseInt(e.target.value) || 1)}
                          className="h-7 w-20 text-sm"
                          min={1}
                          max={totalPages}
                        />
                        <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={() => setEditStart(currentPdfPage - pageOffset)}>
                          ← 當前({currentPdfPage - pageOffset})頁
                        </Button>
                      </div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-gray-500 whitespace-nowrap">結束頁</span>
                        <Input
                          type="number"
                          value={editEnd}
                          onChange={e => setEditEnd(parseInt(e.target.value) || 1)}
                          className="h-7 w-20 text-sm"
                          min={1}
                          max={totalPages}
                        />
                        <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={() => setEditEnd(currentPdfPage - pageOffset)}>
                          ← 當前({currentPdfPage - pageOffset})頁
                        </Button>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" className="h-7 text-xs" onClick={saveEdit}>儲存</Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setEditingId(null)}>取消</Button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          {editingId === ch.id ? null : (
                            <div className="flex items-center gap-1 group/title">
                              <button
                                className={`font-medium text-sm text-left flex-1 min-w-0 hover:text-blue-600 transition-colors ${ch.isEnabled === 0 ? 'text-gray-400 line-through' : ''}`}
                                onClick={() => onJumpToPage(ch.startPage)}
                                onDoubleClick={() => startEdit(ch)}
                                title="點擊跳到此章節 | 雙擊編輯標題"
                              >
                                {ch.title}
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-2 mt-1">
                            {editingStartPageId === ch.id ? (
                              <form className="flex items-center gap-1" onSubmit={e => { e.preventDefault(); updateChapter.mutate({ id: ch.id, title: ch.title, startPage: editingStartPageValue, endPage: ch.endPage }); setEditingStartPageId(null); }}>
                                <span className="text-xs text-gray-400">第</span>
                                <input autoFocus type="number" min={1} value={editingStartPageValue} onChange={e => setEditingStartPageValue(Number(e.target.value))} onBlur={() => { updateChapter.mutate({ id: ch.id, title: ch.title, startPage: editingStartPageValue, endPage: ch.endPage }); setEditingStartPageId(null); }} onKeyDown={e => e.key === 'Escape' && setEditingStartPageId(null)} className="w-14 text-xs border border-violet-300 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-violet-400" />
                                <span className="text-xs text-gray-400">-{ch.endPage} 頁 ({chPages}頁)</span>
                              </form>
                            ) : (
                              <button type="button" className="text-xs text-gray-400 hover:text-violet-600 hover:underline cursor-pointer transition-colors" title="點擊手動設定起始頁" onClick={() => { setEditingStartPageId(ch.id); setEditingStartPageValue(ch.startPage || 1); }}>
                                {formatChapterPageLabel(ch, chPages)}
                              </button>
                            )}
                            {editingStartPageId !== ch.id && displayPage > 0 && (
                              <button
                                type="button"
                                title={`套用 PDF 當前頁碼（第 ${displayPage} 頁）到此章節`}
                                className="text-gray-300 hover:text-violet-500 transition-colors"
                                onClick={() => updateChapter.mutate({ id: ch.id, title: ch.title, startPage: displayPage, endPage: ch.endPage }, {
                                  onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); toast.success(`已將「${ch.title}」設為第 ${displayPage} 頁`); }
                                })}
                              >
                                <MapPin className="w-3 h-3" />
                              </button>
                            )}
                            {ch.isEnabled === 0 && (
                              <Badge variant="outline" className="text-xs h-4 px-1 text-gray-400 border-gray-300">
                                已關閉
                              </Badge>
                            )}
                            {hasSubs && (
                              <Badge variant="secondary" className="text-xs h-4 px-1">
                                {subTopics.length} {sectionLabel}
                              </Badge>
                            )}
                            {ch.splitStatus === 'splitting' && (
                              <span className="text-xs text-orange-500 flex items-center gap-1">
                                <Loader2 className="w-3 h-3 animate-spin" />拆分中
                              </span>
                            )}
                            {/* 選擇題題庫數量標籤（含子章節累計，可點擊預覽） */}
                            {reviewQuizCountsData?.counts[ch.id] != null && reviewQuizCountsData.counts[ch.id] > 0 && (
                              <button
                                className={`text-xs px-1.5 py-0.5 rounded shrink-0 cursor-pointer transition-colors ${
                                  reviewQuizCountsData.counts[ch.id] >= 10
                                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                    : 'bg-orange-100 text-orange-700 hover:bg-orange-200'
                                }`}
                                onClick={() => setChapterQuizPreview({ chapterId: ch.id, title: ch.title })}
                                title="點擊預覽選擇題"
                              >
                                {reviewQuizCountsData.counts[ch.id]}題
                              </button>
                            )}
                            {/* 申論題數量標籤 */}
                            {essayCountsData?.counts[ch.id] != null && essayCountsData.counts[ch.id] > 0 && (
                              <span
                                className="text-xs px-1.5 py-0.5 rounded shrink-0 bg-blue-100 text-blue-700"
                                title="申論題數量"
                              >
                                申{essayCountsData.counts[ch.id]}題
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {hasSubs && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-blue-500"
                              onClick={() => setExpandedId(isExpanded ? null : ch.id)}
                              title={isExpanded ? `收起${sectionLabel}` : `展開${sectionLabel}`}
                            >
                              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                            </Button>
                          )}
                          {chPages >= 3 && ch.splitStatus !== 'done' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-purple-500 hover:text-purple-700"
                              onClick={() => {
                                setSplittingId(ch.id);
                                autoSplitChapter.mutate({ chapterId: ch.id });
                              }}
                              disabled={isSplitting}
                              title={`AI 自動拆分此章節 (${chPages}頁)`}
                            >
                              {isSplitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                            </Button>
                          )}
                          {ch.splitStatus === 'done' && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-orange-400 hover:text-orange-600"
                              onClick={() => setClearConfirmId(ch.id)}
                              title="清除子主題，重新拆分"
                            >
                              <Scissors className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          {/* AI 自動出選擇題（章節完成測驗用） */}
                          {!hasSubs && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-emerald-500 hover:text-emerald-700"
                              onClick={() => {
                                setShowSingleChapterQuizDialog({ chapterId: ch.id, title: ch.title });
                              }}
                              disabled={generatingQuestionsId === ch.id}
                              title="AI 出選擇題（可選難度與題數）"
                            >
                              {generatingQuestionsId === ch.id
                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                : <BookOpenCheck className="w-3.5 h-3.5" />}
                            </Button>
                          )}
                          {/* AI 出申論題按鈕 */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-blue-500 hover:text-blue-700"
                            onClick={() => setShowSingleChapterEssayDialog({ chapterId: ch.id, title: ch.title })}
                            disabled={generatingEssayId === ch.id}
                            title="AI 出申論題（可選難度與題數）"
                          >
                            {generatingEssayId === ch.id
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <FileText className="w-3.5 h-3.5" />}
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="h-7 w-7 text-gray-400 hover:text-gray-600"
                            disabled={mainChapters.indexOf(ch) === 0 || reorderChapters.isPending}
                            onClick={() => moveChapter(mainChapters.indexOf(ch), -1)}
                            title="上移章節"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="h-7 w-7 text-gray-400 hover:text-gray-600"
                            disabled={mainChapters.indexOf(ch) === mainChapters.length - 1 || reorderChapters.isPending}
                            onClick={() => moveChapter(mainChapters.indexOf(ch), 1)}
                            title="下移章節"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={`h-7 w-7 ${ch.isEnabled !== 0 ? 'text-green-500 hover:text-green-700' : 'text-gray-300 hover:text-gray-500'}`}
                            onClick={() => updateChapter.mutate({ id: ch.id, isEnabled: ch.isEnabled === 0 })}
                            title={ch.isEnabled !== 0 ? '點擊關閉（學生看不到）' : '點擊開放（學生可看）'}
                          >
                            {ch.isEnabled !== 0 ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </Button>
                          {/* 搜尋節頁碼按鈕：有子節且書本有 pdfUrl 才顯示 */}
                          {subTopics.length > 0 && data?.book?.pdfUrl && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-teal-500 hover:text-teal-700 shrink-0"
                              onClick={() => {
                                setSearchRangeDialog({
                                  open: true,
                                  chapterId: ch.id,
                                  defaultStart: ch.startPage || undefined,
                                  defaultEnd: ch.endPage || undefined,
                                });
                                setSearchRangeStart(ch.startPage ? String(ch.startPage) : '');
                                setSearchRangeEnd(ch.endPage ? String(ch.endPage) : '');
                              }}
                              disabled={recalcSectionPages.isPending}
                              title={`搜尋「${ch.title}」底下各節的頁碼`}
                            >
                              {recalcSectionPages.isPending
                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                : <Search className="w-3.5 h-3.5" />}
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(ch)}>
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          {/* 新增子節按鈕 */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-purple-500 hover:text-purple-700"
                            title={addSectionLabel}
                            onClick={() => {
                              setAddSubForChapterId(addSubForChapterId === ch.id ? null : ch.id);
                              setNewSubTitle('');
                              setNewSubStart(currentPdfPage || 1);
                              setNewSubEnd(currentPdfPage || 1);
                              setExpandedId(ch.id);
                            }}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </Button>

                          {/* 按頁數排序子節按鈕 */}
                          {subTopics.length > 1 && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-indigo-500 hover:text-indigo-700"
                              title="按頁數排序（小→大）"
                              disabled={reorderChapters.isPending}
                              onClick={() => {
                                const sorted = [...subTopics].sort((a: any, b: any) => (a.startPage || 0) - (b.startPage || 0));
                                const orders = sorted.map((s: any, i: number) => ({ id: s.id, sortOrder: i, chapterNumber: i + 1 }));
                                reorderChapters.mutate({ bookId, orders }, {
                                  onSuccess: () => toast.success('已按頁數排序完成'),
                                });
                              }}
                            >
                              <ArrowUpDown className="w-3.5 h-3.5" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-500 hover:text-red-600"
                            onClick={() => deleteChapter.mutate({ id: ch.id })}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {/* 節列表 */}
                {(hasSubs && isExpanded || addSubForChapterId === ch.id) && (
                  <div className="ml-4 mt-1 space-y-1">
                    {/* 批次操作工具列 */}
                    <div className="flex items-center gap-2 px-1 py-0.5">
                      <input
                        type="checkbox"
                        className="w-3.5 h-3.5 cursor-pointer"
                        checked={subTopics.length > 0 && subTopics.every((st: any) => selectedSubIds.has(st.id))}
                        ref={el => { if (el) el.indeterminate = selectedSubIds.size > 0 && batchDeleteChapterId === ch.id && !subTopics.every((st: any) => selectedSubIds.has(st.id)); }}
                        onChange={e => {
                          if (e.target.checked) {
                            setSelectedSubIds(new Set(subTopics.map((st: any) => st.id)));
                            setBatchDeleteChapterId(ch.id);
                          } else {
                            setSelectedSubIds(new Set());
                            setBatchDeleteChapterId(null);
                          }
                        }}
                        title="全選/取消全選"
                      />
                      <span className="text-xs text-gray-400">
                        {selectedSubIds.size > 0 && batchDeleteChapterId === ch.id ? `已選 ${selectedSubIds.size} ${sectionLabel}` : '全選'}
                      </span>
                      {selectedSubIds.size > 0 && batchDeleteChapterId === ch.id && (
                        <button
                          className="text-xs text-red-500 hover:text-red-700 font-medium px-2 py-0.5 border border-red-300 rounded hover:bg-red-50"
                          onClick={() => {
                            if (confirm(`確定要刪除選取的 ${selectedSubIds.size} 個${sectionLabel}嗎？此操作無法復原。`)) {
                              batchDeleteChapters.mutate({ ids: Array.from(selectedSubIds) });
                            }
                          }}
                          disabled={batchDeleteChapters.isPending}
                        >
                          {batchDeleteChapters.isPending ? '刪除中...' : `刪除 ${selectedSubIds.size} ${sectionLabel}`}
                        </button>
                      )}
                    </div>
                    {/* 新增子節 inline 表單 */}
                    {addSubForChapterId === ch.id && (
                      <div className="border border-purple-300 rounded-lg p-2 bg-purple-50 space-y-1.5 mb-1">
                        <p className="text-xs font-medium text-purple-700">{addSectionLabel}</p>
                        <Input
                          autoFocus
                          value={newSubTitle}
                          onChange={e => setNewSubTitle(e.target.value)}
                          placeholder={sectionPlaceholder}
                          className="h-7 text-xs"
                          onKeyDown={e => { if (e.key === 'Enter') handleAddSubSection(ch.id); else if (e.key === 'Escape') setAddSubForChapterId(null); }}
                        />
                        {newSubTitle.trim() && (
                          <div className="flex items-center gap-1.5 px-2 py-0.5 bg-white border border-purple-200 rounded text-xs">
                            <span className="text-purple-400 shrink-0">預覽：</span>
                            <span className="text-purple-700 font-medium truncate">{getDisplayTitle(newSubTitle, undefined, true)}</span>
                          </div>
                        )}
                        <div className="flex gap-1 items-center text-xs">
                          <span className="text-gray-500">起</span>
                          <Input type="number" value={newSubStart} onChange={e => setNewSubStart(parseInt(e.target.value) || 1)} className="h-6 w-16 text-xs" />
                          <Button variant="outline" size="sm" className="h-6 text-xs px-1.5" onClick={() => setNewSubStart(currentPdfPage || 1)}>←當前</Button>
                          <span className="text-gray-500">辺</span>
                          <Input type="number" value={newSubEnd} onChange={e => setNewSubEnd(parseInt(e.target.value) || 1)} className="h-6 w-16 text-xs" />
                          <Button variant="outline" size="sm" className="h-6 text-xs px-1.5" onClick={() => setNewSubEnd(currentPdfPage || 1)}>←當前</Button>
                        </div>
                        <div className="flex gap-1">
                          <Button size="sm" className="h-6 text-xs px-2 bg-purple-600 hover:bg-purple-700" onClick={() => handleAddSubSection(ch.id)} disabled={!newSubTitle.trim() || addChapter.isPending}>
                            {addChapter.isPending ? '新增中...' : '新增'}
                          </Button>
                          <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setAddSubForChapterId(null)}>取消</Button>
                        </div>
                      </div>
                    )}
                    {subTopics.map((st: any, si: number) => {
                      // 第三層：節（st 是章，st 的子節是節）
                      const stSubSections = getSubTopics(st.id);
                      return (
                      <div key={st.id} className="space-y-0.5">
                      <div
                        className={`border border-dashed rounded-lg p-2 flex items-center justify-between gap-2 ${selectedSubIds.has(st.id) ? 'border-red-300 bg-red-50' : 'border-purple-200 bg-purple-50'}`}
                      >
                        <input
                          type="checkbox"
                          className="w-3.5 h-3.5 shrink-0 cursor-pointer"
                          checked={selectedSubIds.has(st.id)}
                          onChange={e => {
                            const next = new Set(selectedSubIds);
                            if (e.target.checked) { next.add(st.id); setBatchDeleteChapterId(ch.id); }
                            else { next.delete(st.id); if (next.size === 0) setBatchDeleteChapterId(null); }
                            setSelectedSubIds(next);
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1">
                            {editingSubTitleId === st.id ? (
                              <div className="flex flex-col gap-1 w-full min-w-0">
                              <div className="flex items-center gap-1 w-full min-w-0">
                                <input
                                  autoFocus
                                  className="text-xs font-medium border border-purple-400 rounded px-1 py-0.5 text-purple-800 bg-white flex-1 min-w-0"
                                  value={ocrLoading ? '辨識中...' : editingSubTitleValue}
                                  disabled={ocrLoading}
                                  onChange={e => setEditingSubTitleValue(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      updateChapter.mutate({ id: st.id, title: editingSubTitleValue }, {
                                        onSuccess: () => { setEditingSubTitleId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                      });
                                    } else if (e.key === 'Escape') setEditingSubTitleId(null);
                                  }}
                                  onBlur={() => {
                                    if (ocrLoading) return;
                                    if (editingSubTitleValue.trim() && editingSubTitleValue !== st.title) {
                                      updateChapter.mutate({ id: st.id, title: editingSubTitleValue }, {
                                        onSuccess: () => { setEditingSubTitleId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                      });
                                    } else setEditingSubTitleId(null);
                                  }}
                                  onPaste={async (e) => {
                                    const items = e.clipboardData?.items;
                                    if (!items) return;
                                    for (const item of Array.from(items)) {
                                      if (item.type.startsWith('image/')) {
                                        e.preventDefault();
                                        const file = item.getAsFile();
                                        if (!file) continue;
                                        compressImage(file, 1920, 0.8).then(async (compressed) => {
                                          setOcrLoading(true);
                                          try {
                                            const result = await ocrImageMutation.mutateAsync({ base64Image: compressed });
                                            setEditingSubTitleValue(result.text);
                                          } catch (err) {
                                            toast.error('OCR 辨識失敗，請重試');
                                          } finally {
                                            setOcrLoading(false);
                                          }
                                        }).catch(() => {
                                          const reader = new FileReader();
                                          reader.onload = async (ev) => {
                                            const base64 = ev.target?.result as string;
                                            setOcrLoading(true);
                                            try {
                                              const result = await ocrImageMutation.mutateAsync({ base64Image: base64 });
                                            } catch {}
                                            finally { setOcrLoading(false); }
                                          };
                                          reader.readAsDataURL(file);
                                        });
                                        break;
                                      }
                                    }
                                  }}
                                  title="貼上截圖可自動 OCR 辨識文字"
                                />
                                {ocrLoading && (
                                  <Loader2 className="w-3 h-3 animate-spin text-purple-500 shrink-0" />
                                )}
                              </div>
                              {!ocrLoading && editingSubTitleValue.trim() && (
                                <div className="flex items-center gap-1.5 px-2 py-0.5 bg-purple-50 border border-purple-200 rounded text-xs">
                                  <span className="text-purple-400 shrink-0">預覽：</span>
                                  <span className="text-purple-700 font-medium truncate">{getDisplayTitle(editingSubTitleValue, undefined, true)}</span>
                                </div>
                              )}
                              </div>
                            ) : (
                              <button
                                className="text-xs font-medium text-left hover:text-purple-700 text-purple-800 truncate"
                                onClick={() => onJumpToPage(st.startPage)}
                                onDoubleClick={() => { setEditingSubTitleId(st.id); setEditingSubTitleValue(st.title); }}
                                title="點擊跳到此節 | 雙擊編輯標題"
                              >
{getDisplayTitle(st.title, st.chapterNumber, true)}
                              </button>
                            )}
                            {reviewQuizCountsData?.counts[st.id] != null && reviewQuizCountsData.counts[st.id] > 0 && (
                              <button
                                className={`text-xs px-1 py-0.5 rounded shrink-0 cursor-pointer hover:opacity-80 transition-opacity ${
                                  reviewQuizCountsData.counts[st.id] >= 10
                                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                    : 'bg-orange-100 text-orange-700 hover:bg-orange-200'
                                }`}
                                onClick={() => setChapterQuizPreview({ chapterId: st.id, title: st.title })}
                                title="點擊預覽選擇題"
                              >
                                {reviewQuizCountsData.counts[st.id]}題
                              </button>
                            )}
                            {/* 申論題數量標籤 */}
                            {essayCountsData?.counts[st.id] != null && essayCountsData.counts[st.id] > 0 && (
                              <span
                                className="text-xs px-1 py-0.5 rounded shrink-0 bg-blue-100 text-blue-700"
                                title="申論題數量"
                              >
                                申{essayCountsData.counts[st.id]}題
                              </span>
                            )}
                          </div>
                          {/* 頁碼顯示（可 inline 編輯） */}
                          {editingSubPageId === st.id ? (
                            <div className="flex flex-col gap-0.5 mt-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-gray-400">第</span>
                                <input
                                  type="number"
                                  className="w-14 h-5 text-xs border border-purple-300 rounded px-1 text-center"
                                  value={ocrPageLoading ? '' : editingSubStart}
                                  disabled={ocrPageLoading}
                                  placeholder={ocrPageLoading ? '辨識...' : ''}
                                  onChange={e => setEditingSubStart(parseInt(e.target.value) || 1)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      updateChapter.mutate({ id: st.id, startPage: editingSubStart, endPage: editingSubStart }, {
                                        onSuccess: () => { setEditingSubPageId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                      });
                                    } else if (e.key === 'Escape') setEditingSubPageId(null);
                                  }}
                                  onPaste={async (e) => {
                                    const items = e.clipboardData?.items;
                                    if (!items) return;
                                    for (const item of Array.from(items)) {
                                      if (item.type.startsWith('image/')) {
                                        e.preventDefault();
                                        const file = item.getAsFile();
                                        if (!file) continue;
                                        compressImage(file, 1920, 0.8).then(async (compressed) => {
                                          setOcrPageLoading(true);
                                          setOcrPageResult(null);
                                          try {
                                            const result = await ocrPageNumberMutation.mutateAsync({ base64Image: compressed, sectionTitle: st.title });
                                            if (result.pageNumber > 0) {
                                              setEditingSubStart(result.pageNumber);
                                              toast.success(`辨識到頁碼: 第 ${result.pageNumber} 頁`);
                                            } else {
                                              toast.error('找不到頁碼，請手動輸入');
                                            }
                                            setOcrPageResult(result);
                                          } catch {
                                            toast.error('辨識失敗，請重試');
                                          } finally {
                                            setOcrPageLoading(false);
                                          }
                                        }).catch(() => { toast.error('圖片處理失敗'); });
                                        break;
                                      }
                                    }
                                  }}
                                  title="輸入頁碼，或貼上 PDF 截圖自動辨識頁碼"
                                />
                                <span className="text-xs text-gray-400">頁</span>
                                {ocrPageLoading && <span className="text-xs text-purple-500 animate-pulse">辨識中...</span>}
                                <button
                                  className="text-xs text-green-600 hover:text-green-800 px-1"
                                  onClick={() => {
                                    updateChapter.mutate({ id: st.id, startPage: editingSubStart, endPage: editingSubStart }, {
                                      onSuccess: () => { setEditingSubPageId(null); setOcrPageResult(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                    });
                                  }}
                                >✓</button>
                                <button className="text-xs text-gray-400 hover:text-gray-600" onClick={() => { setEditingSubPageId(null); setOcrPageResult(null); }}>×</button>
                              </div>
                              {ocrPageResult && (
                                <div className="text-xs text-gray-500 bg-gray-50 rounded px-1.5 py-0.5 max-w-[220px]">
                                  {ocrPageResult.sectionTitle && <div className="truncate" title={ocrPageResult.sectionTitle}>📌 {ocrPageResult.sectionTitle}</div>}
                                  {ocrPageResult.match === true && <div className="text-green-600">✅ 內容符合此節</div>}
                                  {ocrPageResult.match === false && <div className="text-red-500">⚠️ 內容不符，請確認頁碼</div>}
                                </div>
                              )}
                              {!ocrPageLoading && !ocrPageResult && <div className="text-xs text-gray-400">📸 可貼上 PDF 截圖自動辨識頁碼</div>}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                className="text-xs text-gray-400 hover:text-purple-600 hover:underline cursor-pointer text-left"
                                title="點擊編輯頁碼"
                                onClick={() => { setEditingSubPageId(st.id); setEditingSubStart(st.startPage); }}
                              >
                                {formatChapterPageLabel(st)}
                              </button>
                              {displayPage > 0 && (
                                <button
                                  className="text-xs text-gray-300 hover:text-blue-500 shrink-0 px-0.5"
                                  title={`套用 PDF 當前頁碼（第 ${displayPage} 頁）到此節`}
                                  onClick={() => {
                                    updateChapter.mutate({ id: st.id, startPage: displayPage, endPage: displayPage }, {
                                      onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); toast.success(`已將「${st.title}」設為第 ${displayPage} 頁`); }
                                    });
                                  }}
                                >
                                  <MapPin className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          )}
                          {/* 文字預覽 */}
                          {st.preview && (
                            <p className="text-xs text-gray-400 mt-0.5 truncate" title={st.preview}>
                              「{st.preview}」
                            </p>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-amber-500 hover:text-amber-700 shrink-0"
                          onClick={() => { setShowQACountPicker(st.id); setSingleQACount(5); }}
                          disabled={generatingQAId === st.id}
                          title="生成知識點 Q&A"
                        >
                          {generatingQAId === st.id
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : <MessageSquare className="w-3 h-3" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-green-500 hover:text-green-700 shrink-0"
                          onClick={() => {
                            setShowSingleChapterQuizDialog({ chapterId: st.id, title: st.title });
                          }}
                          disabled={generatingQuestionsId === st.id}
                          title="AI 出選擇題（可選難度與題數）"
                        >
                          {generatingQuestionsId === st.id
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : <BookOpenCheck className="w-3 h-3" />}
                        </Button>
                        {/* AI 出申論題按鈕 */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-blue-500 hover:text-blue-700 shrink-0"
                          onClick={() => setShowSingleChapterEssayDialog({ chapterId: st.id, title: st.title })}
                          disabled={generatingEssayId === st.id}
                          title="AI 出申論題（可選難度與題數）"
                        >
                          {generatingEssayId === st.id
                            ? <Loader2 className="w-3 h-3 animate-spin" />
                            : <FileText className="w-3 h-3" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-blue-400 hover:text-blue-600 shrink-0"
                          onClick={() => setShowQAManager({ chapterId: st.id, title: st.title })}
                          title="查看/管理 Q&A"
                        >
                          <Eye className="w-3 h-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-gray-400 hover:text-gray-600 shrink-0"
                          disabled={si === 0 || reorderChapters.isPending}
                          onClick={() => moveSectionOrder(ch.id, st.id, -1)}
                          title="上移節"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-gray-400 hover:text-gray-600 shrink-0"
                          disabled={si === subTopics.length - 1 || reorderChapters.isPending}
                          onClick={() => moveSectionOrder(ch.id, st.id, 1)}
                          title="下移節"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </Button>
                        {/* 搜尋節頁碼按鈕：有子節且書本有 pdfUrl 才顯示 */}
                        {stSubSections.length > 0 && data?.book?.pdfUrl && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-teal-500 hover:text-teal-700 shrink-0"
                            onClick={() => {
                              setSearchRangeDialog({
                                open: true,
                                chapterId: st.id,
                                defaultStart: st.startPage || undefined,
                                defaultEnd: st.endPage || undefined,
                              });
                              setSearchRangeStart(st.startPage ? String(st.startPage) : '');
                              setSearchRangeEnd(st.endPage ? String(st.endPage) : '');
                            }}
                            disabled={recalcSectionPages.isPending}
                            title={`手動指定搜尋節圍，搜尋節頁碼`}
                          >
                            {recalcSectionPages.isPending
                              ? <Loader2 className="w-3 h-3 animate-spin" />
                              : <Search className="w-3 h-3" />}
                          </Button>
                        )}
                        {/* 批次貼圖辨識節標題：有子節才顯示 */}
                        {stSubSections.length > 0 && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-orange-400 hover:text-orange-600 shrink-0"
                            onClick={() => {
                              setBatchOcrDialog({ open: true, stId: st.id, stTitle: st.title, sections: stSubSections });
                              setBatchOcrResult([]);
                              setBatchOcrEdits({});
                            }}
                            title="貼圖辨識所有節標題（批次更新）"
                          >
                            <Camera className="w-3 h-3" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-red-400 hover:text-red-600 shrink-0"
                          onClick={() => deleteChapter.mutate({ id: st.id })}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                      {/* 第三層：節（如果有） */}
                      {stSubSections.length > 0 && (
                        <div className="ml-4 space-y-0.5">
                          {stSubSections.map((sec: any) => (
                            <div key={sec.id} className="border border-dashed rounded px-2 py-1 flex items-center justify-between gap-2 border-green-200 bg-green-50">
                              {/* 標題：可點擊編輯，支援貼圖辨識 */}
                              {editingSecTitleId === sec.id ? (
                                <div className="flex items-center gap-1 flex-1 min-w-0">
                                  <input
                                    autoFocus
                                    className={`flex-1 min-w-0 h-5 text-xs border border-green-400 rounded px-1 ${ocrSecTitleLoading ? 'bg-gray-100 text-gray-400' : 'bg-white'}`}
                                    value={ocrSecTitleLoading ? '辨識中...' : editingSecTitleValue}
                                    disabled={ocrSecTitleLoading}
                                    onChange={e => setEditingSecTitleValue(e.target.value)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter' && editingSecTitleValue.trim()) {
                                        updateChapter.mutate({ id: sec.id, title: editingSecTitleValue.trim() }, {
                                          onSuccess: () => { setEditingSecTitleId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                        });
                                      } else if (e.key === 'Escape') setEditingSecTitleId(null);
                                    }}
                                    onPaste={async (e) => {
                                      const items = e.clipboardData?.items;
                                      if (!items) return;
                                      for (const item of Array.from(items)) {
                                        if (item.type.startsWith('image/')) {
                                          e.preventDefault();
                                          const file = item.getAsFile();
                                          if (!file) continue;
                                          compressImage(file, 1920, 0.8).then(async (compressed) => {
                                            setOcrSecTitleLoading(true);
                                            try {
                                              const result = await ocrImageMutation.mutateAsync({ base64Image: compressed });
                                              if (result.text) {
                                                setEditingSecTitleValue(result.text.trim());
                                                toast.success('辨識完成，請確認後按 Enter 儲存');
                                              } else {
                                                toast.error('辨識不到文字');
                                              }
                                            } catch {
                                              toast.error('辨識失敗');
                                            } finally {
                                              setOcrSecTitleLoading(false);
                                            }
                                          }).catch(() => { toast.error('圖片處理失敗'); });
                                          break;
                                        }
                                      }
                                    }}
                                    placeholder="輸入標題或貼圖辨識..."
                                    title="輸入標題或 Ctrl+V 貼圖自動辨識"
                                  />
                                  {ocrSecTitleLoading && <Loader2 className="w-3 h-3 animate-spin text-green-500 shrink-0" />}
                                  <button className="text-xs text-green-600 hover:text-green-800 px-1 shrink-0" onClick={() => {
                                    if (editingSecTitleValue.trim()) {
                                      updateChapter.mutate({ id: sec.id, title: editingSecTitleValue.trim() }, {
                                        onSuccess: () => { setEditingSecTitleId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                      });
                                    }
                                  }}>✓</button>
                                  <button className="text-xs text-gray-400 hover:text-gray-600 shrink-0" onClick={() => setEditingSecTitleId(null)}>×</button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1 flex-1 min-w-0">
                                  <button
                                    className="text-xs text-green-800 font-medium text-left hover:text-green-600 flex-1 truncate"
                                    onClick={() => onJumpToPage(sec.startPage)}
                                    title="點擊跳到此節"
                                  >
                                    {sec.title}
                                  </button>
                                  <button
                                    className="text-xs text-gray-300 hover:text-green-600 shrink-0 px-0.5"
                                    title="點擊編輯標題（支援貼圖辨識）"
                                    onClick={() => { setEditingSecTitleId(sec.id); setEditingSecTitleValue(sec.title); }}
                                  >
                                    <Pencil className="w-2.5 h-2.5" />
                                  </button>
                                  {displayPage > 0 && (
                                    <button
                                      className="text-xs text-gray-300 hover:text-blue-600 shrink-0 px-0.5"
                                      title={`套用目前頁碼（第 ${displayPage} 頁）到此節`}
                                      onClick={() => {
                                        updateChapter.mutate({ id: sec.id, startPage: displayPage, endPage: displayPage }, {
                                          onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); toast.success(`已將「${sec.title}」設為第 ${displayPage} 頁`); }
                                        });
                                      }}
                                    >
                                      <MapPin className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                              {editingSubPageId === sec.id ? (
                                <div className="flex items-center gap-1 shrink-0">
                                  <span className="text-xs text-gray-400">第</span>
                                  <input
                                    type="number"
                                    className="w-14 h-5 text-xs border border-purple-300 rounded px-1 text-center"
                                    value={editingSubStart}
                                    autoFocus
                                    onChange={e => setEditingSubStart(parseInt(e.target.value) || 1)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') {
                                        updateChapter.mutate({ id: sec.id, startPage: editingSubStart, endPage: editingSubStart }, {
                                          onSuccess: () => { setEditingSubPageId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                        });
                                      } else if (e.key === 'Escape') setEditingSubPageId(null);
                                    }}
                                  />
                                  <span className="text-xs text-gray-400">頁</span>
                                  <button className="text-xs text-green-600 hover:text-green-800 px-1" onClick={() => {
                                    updateChapter.mutate({ id: sec.id, startPage: editingSubStart, endPage: editingSubStart }, {
                                      onSuccess: () => { setEditingSubPageId(null); utils.smartBookAdmin.getById.invalidate({ id: bookId }); }
                                    });
                                  }}>✓</button>
                                  <button className="text-xs text-gray-400 hover:text-gray-600" onClick={() => setEditingSubPageId(null)}>×</button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-0.5">
                                  <button
                                    className="text-xs text-gray-400 hover:text-purple-600 hover:underline cursor-pointer shrink-0"
                                    title="點擊編輯頁碼"
                                    onClick={() => { setEditingSubPageId(sec.id); setEditingSubStart(sec.startPage); }}
                                  >
                                    {formatChapterPageLabel(sec)}
                                  </button>
                                  {displayPage > 0 && (
                                    <button
                                      className="text-xs text-gray-300 hover:text-blue-500 shrink-0 px-0.5"
                                      title={`套用 PDF 當前頁碼（第 ${displayPage} 頁）到此節`}
                                      onClick={() => {
                                        updateChapter.mutate({ id: sec.id, startPage: displayPage, endPage: displayPage }, {
                                          onSuccess: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); toast.success(`已將「${sec.title}」設為第 ${displayPage} 頁`); }
                                        });
                                      }}
                                    >
                                      <MapPin className="w-2.5 h-2.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                              <Button variant="ghost" size="icon" className="h-5 w-5 text-red-400 hover:text-red-600 shrink-0" onClick={() => deleteChapter.mutate({ id: sec.id })}>
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 新增章節表單 */}
      {showAddForm && (
        <div className="border-t p-3 bg-gray-50 space-y-2">
          <p className="text-sm font-medium text-gray-700">{addChapterLabel}</p>
          <div className="flex gap-2">
            <Input
              type="number"
              value={newChapterNum}
              onChange={e => setNewChapterNum(parseInt(e.target.value) || 1)}
              placeholder={isQuizBook ? '主題號' : '章號'}
              className="h-8 w-16 text-sm"
            />
            <Input
              value={newTitle}
              onChange={e => setNewTitle(e.target.value)}
              placeholder={chapterPlaceholder}
              className="h-8 text-sm flex-1"
            />
          </div>
          {newTitle.trim() && (
            <div className="flex items-center gap-1.5 px-2 py-1 bg-blue-50 border border-blue-200 rounded text-xs">
              <span className="text-blue-400 shrink-0">預覽：</span>
              <span className="text-blue-700 font-medium truncate">{getDisplayTitle(newTitle, newChapterNum, false)}</span>
            </div>
          )}
          <div className="flex gap-2 text-sm items-center">
            <span className="text-gray-500 text-xs">起始</span>
            <Input type="number" value={newStart} onChange={e => setNewStart(parseInt(e.target.value) || 1)} className="h-7 w-20 text-sm" />
            <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={() => setNewStart(currentPdfPage)}>← 當前</Button>
            <span className="text-gray-500 text-xs">結束</span>
            <Input type="number" value={newEnd} onChange={e => setNewEnd(parseInt(e.target.value) || 1)} className="h-7 w-20 text-sm" />
            <Button variant="outline" size="sm" className="h-7 text-xs px-2" onClick={() => setNewEnd(currentPdfPage)}>← 當前</Button>
          </div>
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-xs" onClick={handleAdd} disabled={!newTitle}>新增</Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowAddForm(false)}>取消</Button>
          </div>
        </div>
      )}

      {/* 底部操作列 */}
      <div className="border-t p-3 flex gap-2">
        <Button
          variant="outline"
          size="sm"
          className="flex-1 text-xs"
          onClick={() => setShowAddForm(true)}
        >
          <Plus className="w-3.5 h-3.5 mr-1" />
          {addChapterLabel}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="text-xs"
          onClick={onRefresh}
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* 單個 Q&A 題數選擇 Dialog */}
      {showQACountPicker !== null && (
        <Dialog open onOpenChange={() => setShowQACountPicker(null)}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle className="text-sm">選擇生成題數</DialogTitle>
            </DialogHeader>
            <div className="flex gap-2 mt-2">
              {[3, 5, 10].map(n => (
                <button
                  key={n}
                  onClick={() => setSingleQACount(n)}
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    singleQACount === n
                      ? "bg-amber-500 text-white border-amber-500"
                      : "bg-white text-gray-600 border-gray-200 hover:border-amber-300"
                  }`}
                >
                  {n} 題
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-1">自訂：
              <input
                type="number" min={1} max={20} value={singleQACount}
                onChange={e => setSingleQACount(Math.min(20, Math.max(1, parseInt(e.target.value) || 5)))}
                className="ml-1 w-12 border rounded px-1 text-center text-xs"
              />
            </p>
            <DialogFooter className="mt-3">
              <Button variant="outline" size="sm" onClick={() => setShowQACountPicker(null)}>取消</Button>
              <Button
                size="sm"
                className="bg-amber-500 hover:bg-amber-600 text-white"
                onClick={() => {
                  const chId = showQACountPicker;
                  setShowQACountPicker(null);
                  setGeneratingQAId(chId);
                  generateQA.mutate(
                    { bookId, chapterId: chId, questionCount: singleQACount },
                    { onSettled: () => setGeneratingQAId(null) }
                  );
                }}
              >
                開始生成
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Q&A 管理 Dialog */}
      {showQAManager && (
        <Dialog open onOpenChange={() => { setShowQAManager(null); setEditingQAId(null); }}>
          <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm">
                <Eye className="w-4 h-4 text-blue-500" />
                Q&A 管理：{showQAManager.title}
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto space-y-3 mt-2 pr-1">
              {!qaList || qaList.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-8">尚未生成 Q&A，請點擊左側 💬 按鈕生成</p>
              ) : (
                qaList.map((qa: any) => (
                  <div key={qa.id} className="border rounded-lg p-3 space-y-2">
                    {editingQAId === qa.id ? (
                      <>
                        <div>
                          <Label className="text-xs text-gray-500">問題</Label>
                          <Textarea
                            value={editQAQuestion}
                            onChange={e => setEditQAQuestion(e.target.value)}
                            className="mt-1 text-sm min-h-[60px]"
                          />
                        </div>
                        <div>
                          <Label className="text-xs text-gray-500">答案</Label>
                          <Textarea
                            value={editQAAnswer}
                            onChange={e => setEditQAAnswer(e.target.value)}
                            className="mt-1 text-sm min-h-[100px]"
                          />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <Button size="sm" variant="outline" onClick={() => setEditingQAId(null)}>取消</Button>
                          <Button
                            size="sm"
                            onClick={() => updateQA.mutate({ qaId: qa.id, question: editQAQuestion, answer: editQAAnswer })}
                            disabled={updateQA.isPending}
                          >
                            {updateQA.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "儲存"}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-gray-800 flex-1">Q: {qa.question}</p>
                          <div className="flex gap-1 shrink-0">
                            <Button
                              size="icon" variant="ghost"
                              className="h-6 w-6 text-gray-400 hover:text-blue-500"
                              onClick={() => { setEditingQAId(qa.id); setEditQAQuestion(qa.question); setEditQAAnswer(qa.answer); }}
                            >
                              <Edit2 className="w-3 h-3" />
                            </Button>
                            <Button
                              size="icon" variant="ghost"
                              className="h-6 w-6 text-gray-400 hover:text-red-500"
                              onClick={() => deleteQA.mutate({ qaId: qa.id })}
                              disabled={deleteQA.isPending}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                        <p className="text-xs text-gray-600 bg-gray-50 rounded p-2">A: {qa.answer}</p>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
            {/* 新增 QA 表單 */}
            {showAddQAForm ? (
              <div className="border-t pt-3 mt-2 space-y-2">
                <p className="text-xs font-medium text-gray-600">新增問答</p>
                <div>
                  <Label className="text-xs text-gray-500">問題</Label>
                  <Textarea value={newQAQuestion} onChange={e => setNewQAQuestion(e.target.value)} className="mt-1 text-sm min-h-[50px]" placeholder="請輸入問題..." />
                </div>
                <div>
                  <Label className="text-xs text-gray-500">答案</Label>
                  <Textarea value={newQAAnswer} onChange={e => setNewQAAnswer(e.target.value)} className="mt-1 text-sm min-h-[80px]" placeholder="請輸入答案..." />
                </div>
                <div className="flex gap-2 justify-end">
                  <Button size="sm" variant="outline" onClick={() => { setShowAddQAForm(false); setNewQAQuestion(''); setNewQAAnswer(''); }}>取消</Button>
                  <Button
                    size="sm"
                    onClick={() => addQA.mutate({ bookId, chapterId: showQAManager.chapterId, question: newQAQuestion, answer: newQAAnswer })}
                    disabled={addQA.isPending || !newQAQuestion.trim() || !newQAAnswer.trim()}
                  >
                    {addQA.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '儲存'}
                  </Button>
                </div>
              </div>
            ) : null}
            <DialogFooter className="mt-3 flex-wrap gap-2">
              <p className="text-xs text-gray-400 mr-auto">共 {qaList?.length ?? 0} 題</p>
              <Button
                size="sm" variant="outline"
                onClick={() => setShowAddQAForm(v => !v)}
                className="text-green-600 border-green-300 hover:bg-green-50"
              >
                + 新增 QA
              </Button>
              <Button
                size="sm" variant="outline"
                onClick={() => regenerateChapterQA.mutate({ bookId, chapterId: showQAManager.chapterId, count: questionsPerChapter })}
                disabled={regenerateChapterQA.isPending}
                className="text-orange-600 border-orange-300 hover:bg-orange-50"
              >
                {regenerateChapterQA.isPending ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                重新生成
              </Button>
              <Button variant="outline" onClick={() => { setShowQAManager(null); setEditingQAId(null); setShowAddQAForm(false); }}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 全書一鍵出題 難度選擇 Dialog */}
      {showQuizDiffDialog && (
        <Dialog open onOpenChange={() => setShowQuizDiffDialog(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpenCheck className="w-5 h-5 text-green-600" />
                全書一鍵出題
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-5 mt-2">

              {/* 出題類型勾選 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">出題類型（可多選）</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...batchQuizTypes, multiple: !batchQuizTypes.multiple };
                      setBatchQuizTypes(next);
                      localStorage.setItem('batchQuizTypes', JSON.stringify(next));
                    }}
                    className={`flex-1 flex items-center gap-2 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                      batchQuizTypes.multiple
                        ? 'bg-green-50 border-green-500 text-green-700'
                        : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}
                  >
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                      batchQuizTypes.multiple ? 'bg-green-500 border-green-500' : 'border-gray-300'
                    }`}>
                      {batchQuizTypes.multiple && <span className="text-white text-[10px] font-bold">✓</span>}
                    </div>
                    <BookOpenCheck className="w-4 h-4" />
                    <div className="text-left">
                      <div className="font-semibold">選擇題</div>
                      <div className="text-xs opacity-70">每章 {questionsPerChapter} 題</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...batchQuizTypes, essay: !batchQuizTypes.essay };
                      setBatchQuizTypes(next);
                      localStorage.setItem('batchQuizTypes', JSON.stringify(next));
                    }}
                    className={`flex-1 flex items-center gap-2 px-4 py-3 rounded-lg border-2 text-sm font-medium transition-all ${
                      batchQuizTypes.essay
                        ? 'bg-blue-50 border-blue-500 text-blue-700'
                        : 'bg-gray-50 border-gray-200 text-gray-400'
                    }`}
                  >
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                      batchQuizTypes.essay ? 'bg-blue-500 border-blue-500' : 'border-gray-300'
                    }`}>
                      {batchQuizTypes.essay && <span className="text-white text-[10px] font-bold">✓</span>}
                    </div>
                    <FileText className="w-4 h-4" />
                    <div className="text-left">
                      <div className="font-semibold">申論題</div>
                      <div className="text-xs opacity-70">每章 {bookEssayCountPerChapter} 題</div>
                    </div>
                  </button>
                </div>
                {!batchQuizTypes.multiple && !batchQuizTypes.essay && (
                  <p className="text-xs text-red-500">請至少勾選一種題型</p>
                )}
              </div>

              {/* 選擇題設定 */}
              {batchQuizTypes.multiple && (
                <div className="space-y-3 p-3 bg-green-50 rounded-lg border border-green-200">
                  <p className="text-xs font-semibold text-green-700 flex items-center gap-1">
                    <BookOpenCheck className="w-3.5 h-3.5" />選擇題設定
                  </p>
                  {/* 出題模式 */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 w-16 shrink-0">出題模式</span>
                    <div className="flex gap-1.5 flex-wrap">
                      {([
                        { value: 'variation' as const, label: '變化題', desc: '改變數字或情境' },
                        { value: 'option_swap' as const, label: '換選項', desc: '保留題幹換選項' },
                        { value: 'both' as const, label: '兩者都出', desc: '各出一半題數' },
                      ]).map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => { setBatchQuizMode(opt.value); localStorage.setItem('batchQuizMode', opt.value); }}
                          title={opt.desc}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                            batchQuizMode === opt.value ? 'bg-green-500 text-white border-green-500' : 'bg-white border-green-300 text-green-700'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                  </div>
                  {['variation', 'option_swap', 'both'].includes(batchQuizMode) ? (
                  <div className="flex items-center gap-2 opacity-50 pointer-events-none">
                    <span className="text-xs text-gray-500 w-16 shrink-0">每章題數</span>
                    <span className="text-xs text-gray-400 italic">自動依考古題數量（1 對 1）</span>
                  </div>
                  ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 w-16 shrink-0">每章題數</span>
                    <div className="flex gap-1.5 flex-wrap">
                      {[3, 5, 8, 10, 15, 20].map(n => (
                        <button key={n} type="button"
                          onClick={() => { setQuestionsPerChapter(n); localStorage.setItem('batchQuestionsPerChapter', String(n)); }}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                            questionsPerChapter === n ? 'bg-green-500 text-white border-green-500' : 'bg-white border-green-300 text-green-700'
                          }`}
                        >{n}題</button>
                      ))}
                    </div>
                  </div>
                  )}
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 w-16 shrink-0">難度</span>
                    <div className="flex gap-1.5">
                      {([
                        { value: 'easy' as const, label: '簡單' },
                        { value: 'medium' as const, label: '中等' },
                        { value: 'hard' as const, label: '困難' },
                        { value: 'mixed' as const, label: '混合' },
                      ]).map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => { setQuizDifficulty(opt.value); localStorage.setItem('quizDifficulty', opt.value); }}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                            quizDifficulty === opt.value ? 'bg-green-500 text-white border-green-500' : 'bg-white border-green-300 text-green-700'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-gray-500">
                    {batchQuizMode === 'variation' ? '變化題：每道考古題各對應 1 道變化題，題數由考古題數量決定' :
                     batchQuizMode === 'option_swap' ? '換選項：每道考古題各對應 1 道換選項題，題數由考古題數量決定' :
                     '兩者都出：每道考古題各出 2 道（變化題 + 換選項），題數為考古題數量 × 2'}
                  </p>
                </div>
              )}

              {/* 申論題設定 */}
              {batchQuizTypes.essay && (
                <div className="space-y-3 p-3 bg-blue-50 rounded-lg border border-blue-200">
                  <p className="text-xs font-semibold text-blue-700 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />申論題設定
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 w-16 shrink-0">每章題數</span>
                    <div className="flex gap-1.5 flex-wrap">
                      {[2, 3, 5, 8, 10].map(n => (
                        <button key={n} type="button"
                          onClick={() => { setBookEssayCountPerChapter(n); localStorage.setItem('bookEssayCountPerChapter', String(n)); }}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                            bookEssayCountPerChapter === n ? 'bg-blue-500 text-white border-blue-500' : 'bg-white border-blue-300 text-blue-700'
                          }`}
                        >{n}題</button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600 w-16 shrink-0">難度</span>
                    <div className="flex gap-1.5">
                      {([
                        { value: 'easy' as const, label: '簡單' },
                        { value: 'medium' as const, label: '中等' },
                        { value: 'hard' as const, label: '困難' },
                        { value: 'mixed' as const, label: '混合' },
                      ]).map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => { setBookEssayDifficulty(opt.value); localStorage.setItem('bookEssayDifficulty', opt.value); }}
                          className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all ${
                            bookEssayDifficulty === opt.value ? 'bg-blue-500 text-white border-blue-500' : 'bg-white border-blue-300 text-blue-700'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 取代現有題目選項 */}
              <div className="flex items-center gap-3 p-3 bg-orange-50 rounded-lg border border-orange-200">
                <button
                  type="button"
                  onClick={() => setBatchReplaceExisting(!batchReplaceExisting)}
                  className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-all ${
                    batchReplaceExisting ? 'bg-orange-500 border-orange-500' : 'border-gray-300 bg-white'
                  }`}
                >
                  {batchReplaceExisting && <span className="text-white text-[10px] font-bold">✓</span>}
                </button>
                <div>
                  <p className="text-sm font-medium text-orange-700">取代現有題目</p>
                  <p className="text-xs text-orange-500">勾選後會先刪除各章節現有題目再重新生成，適合想更新題目時使用</p>
                </div>
              </div>
              <p className="text-xs text-gray-500">• 設定會自動記住，下次開啟時自動帶入</p>
              <p className="text-xs text-gray-500">• 未勾選「取代現有題目」時，已有題目的章節會自動跳過</p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowQuizDiffDialog(false)}>取消</Button>
              <Button
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={!batchQuizTypes.multiple && !batchQuizTypes.essay}
                onClick={() => {
                  setShowQuizDiffDialog(false);
                  if (batchQuizTypes.multiple) {
                    setBatchGeneratingQuiz(true);
                    autoGenerateQuiz.mutate({ bookId, replaceExisting: batchReplaceExisting, questionsPerChapter, difficulty: quizDifficulty, quizMode: batchQuizMode });
                  }
                  if (batchQuizTypes.essay) {
                    setBatchGeneratingEssay(true);
                    generateBookEssayQuestions.mutate({ bookId, countPerChapter: bookEssayCountPerChapter, difficulty: bookEssayDifficulty });
                  }
                }}
              >
                確定開始
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* 考古題出題報告 Dialog */}
      {showQuizReportDialog && quizAutoGenReport && (
        <Dialog open onOpenChange={() => setShowQuizReportDialog(false)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpenCheck className="w-5 h-5 text-emerald-600" />
                出題完成報告
              </DialogTitle>
              <DialogDescription>
                共生成 {quizAutoGenReport.totalGenerated} 道題目
                {quizAutoGenReport.error && <span className="text-red-500 ml-2">（錯誤：{quizAutoGenReport.error}）</span>}
              </DialogDescription>
            </DialogHeader>
            <div className="mt-2">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="text-left px-3 py-2 border border-gray-200">章節</th>
                    <th className="text-center px-3 py-2 border border-gray-200">考古題數</th>
                    <th className="text-center px-3 py-2 border border-gray-200">已出題</th>
                    <th className="text-center px-3 py-2 border border-gray-200">跳過重複</th>
                    <th className="text-center px-3 py-2 border border-gray-200">狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {quizAutoGenReport.chapterReports.map((r) => (
                    <tr key={r.chapterId} className={r.status === 'skipped' ? 'bg-gray-50 text-gray-400' : r.status === 'error' ? 'bg-red-50' : ''}>
                      <td className="px-3 py-2 border border-gray-200 max-w-[200px] truncate" title={r.chapterTitle}>{r.chapterTitle}</td>
                      <td className="text-center px-3 py-2 border border-gray-200">{r.examSourceCount}</td>
                      <td className="text-center px-3 py-2 border border-gray-200 font-semibold text-emerald-600">{r.generated}</td>
                      <td className="text-center px-3 py-2 border border-gray-200 text-gray-400">{r.skipped}</td>
                      <td className="text-center px-3 py-2 border border-gray-200">
                        {r.status === 'done' && <span className="text-emerald-600">✅ 完成</span>}
                        {r.status === 'skipped' && <span className="text-gray-400">⏭️ 跳過</span>}
                        {r.status === 'error' && <span className="text-red-500">❌ 錯誤</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DialogFooter>
              <Button onClick={() => setShowQuizReportDialog(false)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* 單章節出題 難度+題數選擇 Dialog */}
      {showSingleChapterQuizDialog && (
        <Dialog open onOpenChange={() => setShowSingleChapterQuizDialog(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpenCheck className="w-5 h-5 text-emerald-600" />
                <span className="truncate">{showSingleChapterQuizDialog.title}</span>
              </DialogTitle>
              <p className="text-xs text-gray-500 mt-1">AI 出選擇題</p>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              {/* 題數選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">出題數量</p>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5 flex-wrap">
                    {[3, 5, 8, 10, 15, 20].map(n => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => { setSingleChapterQuizCount(n); localStorage.setItem('singleChapterQuizCount', String(n)); }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-all ${
                          singleChapterQuizCount === n
                            ? 'bg-emerald-500 text-white border-emerald-500'
                            : 'bg-white text-gray-600 border-gray-200 hover:border-emerald-300'
                        }`}
                      >
                        {n} 題
                      </button>
                    ))}
                  </div>
                  <input
                    type="number" min={1} max={30} value={singleChapterQuizCount}
                    onChange={e => { const v = Math.min(30, Math.max(1, parseInt(e.target.value) || 5)); setSingleChapterQuizCount(v); localStorage.setItem('singleChapterQuizCount', String(v)); }}
                    className="ml-1 w-12 border rounded px-1 text-center text-xs h-7"
                  />
                </div>
              </div>
              {/* 難度選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">考題難度</p>
                <div className="grid grid-cols-4 gap-2">
                  {([
                    { value: 'easy' as const, label: '簡單', activeClass: 'bg-green-500 text-white border-green-500', inactiveClass: 'bg-green-50 border-green-300 text-green-700', desc: '基礎概念' },
                    { value: 'medium' as const, label: '中等', activeClass: 'bg-yellow-500 text-white border-yellow-500', inactiveClass: 'bg-yellow-50 border-yellow-300 text-yellow-700', desc: '理解應用' },
                    { value: 'hard' as const, label: '困難', activeClass: 'bg-red-500 text-white border-red-500', inactiveClass: 'bg-red-50 border-red-300 text-red-700', desc: '深度分析' },
                    { value: 'mixed' as const, label: '混合', activeClass: 'bg-purple-500 text-white border-purple-500', inactiveClass: 'bg-purple-50 border-purple-300 text-purple-700', desc: '易中難均衡' },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setSingleChapterQuizDifficulty(opt.value); localStorage.setItem('singleChapterQuizDifficulty', opt.value); }}
                      className={`flex flex-col items-center py-2 px-1 rounded-lg border-2 text-xs font-medium transition-all ${
                        singleChapterQuizDifficulty === opt.value ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      <span className="font-bold">{opt.label}</span>
                      <span className="text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              {/* 出題模式 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">出題模式</p>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'variation' as const, label: '變化題', desc: '改變數字或情境', activeClass: 'bg-blue-500 text-white border-blue-500', inactiveClass: 'bg-blue-50 border-blue-300 text-blue-700' },
                    { value: 'option_swap' as const, label: '換選項', desc: '保留題幹換選項', activeClass: 'bg-indigo-500 text-white border-indigo-500', inactiveClass: 'bg-indigo-50 border-indigo-300 text-indigo-700' },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setSingleChapterQuizMode(opt.value); localStorage.setItem('singleChapterQuizMode', opt.value); }}
                      className={`flex flex-col items-center py-2 px-1 rounded-lg border-2 text-xs font-medium transition-all ${
                        singleChapterQuizMode === opt.value ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      <span className="font-bold">{opt.label}</span>
                      <span className="text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-gray-500">• 選擇會自動記住，下次開啟時自動帶入</p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowSingleChapterQuizDialog(null)}>取消</Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={generateChapterQuestions.isPending}
                onClick={() => {
                  const { chapterId } = showSingleChapterQuizDialog!;
                  setShowSingleChapterQuizDialog(null);
                  setGeneratingQuestionsId(chapterId);
                  generateChapterQuestions.mutate({
                    bookId,
                    chapterId,
                    count: singleChapterQuizCount,
                    difficulty: singleChapterQuizDifficulty,
                    forceRegenerate: false,
                  });
                }}
              >
                {generateChapterQuestions.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />生成中...</> : '確定開始'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* 申論題出題 Dialog */}
      {showSingleChapterEssayDialog && (
        <Dialog open onOpenChange={() => setShowSingleChapterEssayDialog(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-blue-600" />
                <span className="truncate">{showSingleChapterEssayDialog.title}</span>
              </DialogTitle>
              <p className="text-xs text-gray-500 mt-1">AI 出申論題</p>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              {/* 題數選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">出題數量</p>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1.5 flex-wrap">
                    {[2, 3, 5, 8, 10].map(n => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => { setSingleChapterEssayCount(n); localStorage.setItem('singleChapterEssayCount', String(n)); }}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-medium transition-all ${
                          singleChapterEssayCount === n
                            ? 'bg-blue-500 text-white border-blue-500'
                            : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300'
                        }`}
                      >
                        {n} 題
                      </button>
                    ))}
                  </div>
                  <input
                    type="number" min={1} max={20} value={singleChapterEssayCount}
                    onChange={e => { const v = Math.min(20, Math.max(1, parseInt(e.target.value) || 3)); setSingleChapterEssayCount(v); localStorage.setItem('singleChapterEssayCount', String(v)); }}
                    className="ml-1 w-12 border rounded px-1 text-center text-xs h-7"
                  />
                </div>
              </div>
              {/* 難度選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">考題難度</p>
                <div className="grid grid-cols-4 gap-2">
                  {([
                    { value: 'easy' as const, label: '簡單', activeClass: 'bg-green-500 text-white border-green-500', inactiveClass: 'bg-green-50 border-green-300 text-green-700', desc: '基礎概念' },
                    { value: 'medium' as const, label: '中等', activeClass: 'bg-yellow-500 text-white border-yellow-500', inactiveClass: 'bg-yellow-50 border-yellow-300 text-yellow-700', desc: '理解應用' },
                    { value: 'hard' as const, label: '困難', activeClass: 'bg-red-500 text-white border-red-500', inactiveClass: 'bg-red-50 border-red-300 text-red-700', desc: '深度分析' },
                    { value: 'mixed' as const, label: '混合', activeClass: 'bg-purple-500 text-white border-purple-500', inactiveClass: 'bg-purple-50 border-purple-300 text-purple-700', desc: '易中難均衡' },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setSingleChapterEssayDifficulty(opt.value); localStorage.setItem('singleChapterEssayDifficulty', opt.value); }}
                      className={`flex flex-col items-center py-2 px-1 rounded-lg border-2 text-xs font-medium transition-all ${
                        singleChapterEssayDifficulty === opt.value ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      <span className="font-bold">{opt.label}</span>
                      <span className="text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-gray-500">• 申論題含詳細參考答案，學生可自行展開查看</p>
              <p className="text-xs text-gray-500">• 選擇會自動記住，下次開啟時自動帶入</p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowSingleChapterEssayDialog(null)}>取消</Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700 text-white"
                disabled={generateChapterEssayQuestions.isPending}
                onClick={() => {
                  const { chapterId } = showSingleChapterEssayDialog!;
                  setShowSingleChapterEssayDialog(null);
                  setGeneratingEssayId(chapterId);
                  generateChapterEssayQuestions.mutate({
                    bookId,
                    chapterId,
                    count: singleChapterEssayCount,
                    difficulty: singleChapterEssayDifficulty,
                    forceRegenerate: false,
                  });
                }}
              >
                {generateChapterEssayQuestions.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />生成中...</> : '確定開始'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 題目管理 Modal */}
      {showQuizManager && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowQuizManager(false); setQuizManagerEditId(null); } }}>
          <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpenCheck className="w-5 h-5 text-blue-600" />
                全書選擇題管理
              </DialogTitle>
            </DialogHeader>
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                placeholder="搜尋題目..."
                value={quizManagerSearch}
                onChange={e => setQuizManagerSearch(e.target.value)}
                className="flex-1 border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              />
              <Button size="sm" variant="outline" onClick={() => refetchAllQuestions()} className="text-blue-600 border-blue-200">
                <RefreshCw className="w-4 h-4 mr-1" />重新整理
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto mt-2 space-y-2 pr-1">
              {!allQuestionsData ? (
                <div className="text-center py-8 text-gray-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />載入中...
                </div>
              ) : allQuestionsData.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <BookOpenCheck className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>尚無選擇題，請先使用「全書一鍵出題」</p>
                </div>
              ) : (() => {
                const filtered = allQuestionsData.filter(q =>
                  !quizManagerSearch ||
                  q.question.toLowerCase().includes(quizManagerSearch.toLowerCase()) ||
                  (q.options as string[]).some(o => o.toLowerCase().includes(quizManagerSearch.toLowerCase()))
                );
                const grouped = filtered.reduce((acc: Record<number, typeof filtered>, q) => {
                  if (!acc[q.chapterId]) acc[q.chapterId] = [];
                  acc[q.chapterId].push(q);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([chIdStr, qs]) => {
                  const chId = parseInt(chIdStr);
                  const chapter = chapters.find((c: any) => c.id === chId);
                  return (
                    <div key={chId} className="border rounded-lg overflow-hidden">
                      <div className="bg-blue-50 px-3 py-2 flex items-center justify-between">
                        <span className="text-sm font-medium text-blue-800">{chapter ? chapter.title : `章節 #${chId}`}</span>
                        <span className="text-xs text-blue-500">{qs.length} 題</span>
                      </div>
                      <div className="divide-y">
                        {qs.map((q, idx) => (
                          <div key={q.id} className="p-3">
                            {quizManagerEditId === q.id ? (
                              <div className="space-y-2">
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">題目</label>
                                  <textarea
                                    value={quizManagerEditData?.question ?? ''}
                                    onChange={e => setQuizManagerEditData((d: any) => ({ ...d, question: e.target.value }))}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-300"
                                    rows={2}
                                  />
                                </div>
                                {[0,1,2,3].map(i => (
                                  <div key={i} className="flex items-center gap-2">
                                    <button
                                      onClick={() => setQuizManagerEditData((d: any) => ({ ...d, correctIndex: i }))}
                                      className={`w-5 h-5 rounded-full border-2 flex-shrink-0 transition-colors ${
                                        quizManagerEditData?.correctIndex === i ? 'border-green-500 bg-green-500' : 'border-gray-300'
                                      }`}
                                      title="設為正確答案"
                                    />
                                    <input
                                      value={(quizManagerEditData?.options as string[])?.[i] ?? ''}
                                      onChange={e => setQuizManagerEditData((d: any) => {
                                        const opts = [...(d.options as string[])];
                                        opts[i] = e.target.value;
                                        return { ...d, options: opts };
                                      })}
                                      className="flex-1 border rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-blue-300"
                                      placeholder={`選項 ${String.fromCharCode(65+i)}`}
                                    />
                                  </div>
                                ))}
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">解析提示（可空）</label>
                                  <textarea
                                    value={quizManagerEditData?.hint ?? ''}
                                    onChange={e => setQuizManagerEditData((d: any) => ({ ...d, hint: e.target.value }))}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-300"
                                    rows={2}
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-blue-600 hover:bg-blue-700 text-white"
                                    onClick={() => updateQuestion.mutate({
                                      questionId: q.id,
                                      question: quizManagerEditData.question,
                                      options: quizManagerEditData.options,
                                      correctIndex: quizManagerEditData.correctIndex,
                                      hint: quizManagerEditData.hint,
                                    })}
                                    disabled={updateQuestion.isPending}
                                  >
                                    {updateQuestion.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '儲存'}
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => setQuizManagerEditId(null)}>取消</Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex gap-2">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-start gap-2 mb-1">
                                    <p className="text-sm font-medium text-gray-800 flex-1">{idx+1}. {q.question}</p>
                                    {q.difficulty && (
                                      <span className={`text-xs px-1.5 py-0.5 rounded shrink-0 font-medium ${
                                        q.difficulty === 'easy' ? 'bg-green-100 text-green-700' :
                                        q.difficulty === 'hard' ? 'bg-red-100 text-red-700' :
                                        'bg-yellow-100 text-yellow-700'
                                      }`}>
                                        {q.difficulty === 'easy' ? '簡單' : q.difficulty === 'hard' ? '困難' : '中度'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="space-y-0.5">
                                    {(q.options as string[]).map((opt, i) => (
                                        <p key={i} className={`text-xs px-2 py-0.5 rounded ${
                                        i === q.correctIndex ? 'bg-green-100 text-green-700 font-medium' : 'text-gray-500'
                                      }`}>
                                        {String.fromCharCode(65+i)}. {stripOptionPrefix(opt)}
                                      </p>
                                    ))}
                                  </div>
                                  {q.hint && <p className="text-xs text-blue-500 mt-1">解析：{q.hint}</p>}
                                </div>
                                <div className="flex flex-col gap-1 flex-shrink-0">
                                  <button
                                    onClick={() => { setQuizManagerEditId(q.id); setQuizManagerEditData({ question: q.question, options: q.options, correctIndex: q.correctIndex, hint: q.hint ?? '' }); }}
                                    className="p-1 text-gray-400 hover:text-blue-600 rounded"
                                    title="編輯"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => { if (confirm('確定刪除此題？')) deleteQuestion.mutate({ questionId: q.id }); }}
                                    className="p-1 text-gray-400 hover:text-red-500 rounded"
                                    title="刪除"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
            <DialogFooter className="mt-4 border-t pt-3">
              <div className="flex items-center gap-2 text-xs text-gray-500 mr-auto">
                共 {allQuestionsData?.length ?? 0} 題選擇題
              </div>
              <Button variant="outline" onClick={() => setShowQuizManager(false)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 章節題目快速預覽 Modal */}
      {chapterQuizPreview && (
        <Dialog open onOpenChange={(open) => { if (!open) setChapterQuizPreview(null); }}>
          <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <BookOpenCheck className="w-4 h-4 text-blue-600" />
                {chapterQuizPreview.title}
                <span className="text-sm font-normal text-gray-500 ml-1">題目預覽</span>
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto mt-2 space-y-3 pr-1">
              {chapterPreviewLoading ? (
                <div className="text-center py-8 text-gray-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />載入中...
                </div>
              ) : !chapterPreviewData || chapterPreviewData.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <BookOpenCheck className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>尚無選擇題，請先出題</p>
                </div>
              ) : (
                chapterPreviewData.map((q, idx) => (
                  <div key={q.id} className="border rounded-lg p-3 bg-gray-50">
                    <div className="flex items-start gap-2 mb-2">
                      <p className="text-sm font-medium text-gray-800 flex-1">{idx+1}. {q.question}</p>
                      {q.difficulty && (
                        <span className={`text-xs px-1.5 py-0.5 rounded shrink-0 font-medium ${
                          q.difficulty === 'easy' ? 'bg-green-100 text-green-700' :
                          q.difficulty === 'hard' ? 'bg-red-100 text-red-700' :
                          'bg-yellow-100 text-yellow-700'
                        }`}>
                          {q.difficulty === 'easy' ? '簡單' : q.difficulty === 'hard' ? '困難' : '中度'}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 mb-2">
                      {(q.options as string[]).map((opt, i) => (
                        <p key={i} className={`text-xs px-2 py-0.5 rounded ${
                          i === q.correctIndex ? 'bg-green-100 text-green-700 font-medium' : 'text-gray-500'
                        }`}>
                          {String.fromCharCode(65+i)}. {opt.replace(/^[A-D][.)．）]s*/,'')}
                        </p>
                      ))}
                    </div>
                    {q.hint && <p className="text-xs text-blue-500">解析：{q.hint}</p>}
                  </div>
                ))
              )}
            </div>
            <DialogFooter className="mt-3 border-t pt-3">
              <div className="text-xs text-gray-500 mr-auto">
                共 {chapterPreviewData?.length ?? 0} 題選擇題
                {chapterPreviewData && chapterPreviewData.length > 0 && (
                  <span className="ml-2">
                    簡單 {chapterPreviewData.filter(q => q.difficulty === 'easy').length} /
                    中度 {chapterPreviewData.filter(q => !q.difficulty || q.difficulty === 'medium').length} /
                    困難 {chapterPreviewData.filter(q => q.difficulty === 'hard').length}
                  </span>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => { setChapterQuizPreview(null); navigate(`/admin/smart-books/${bookId}/quiz`); }}>
                全書管理
              </Button>
              <Button variant="outline" onClick={() => setChapterQuizPreview(null)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 清除子主題確認 */}
      <AlertDialog open={!!clearConfirmId} onOpenChange={() => setClearConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認清除子主題？</AlertDialogTitle>
            <AlertDialogDescription>
              清除後，此章節的所有子主題將被刪除（包含對應的知識點與學習進度），且無法復原。確定要清除並重新拆分嗎？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-orange-500 hover:bg-orange-600"
              onClick={() => {
                if (clearConfirmId) clearSubTopics.mutate({ chapterId: clearConfirmId });
                setClearConfirmId(null);
              }}
            >
              確認清除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 頁面快取內容預覽 Dialog */}
      {showCacheListDialog && (
        <Dialog open onOpenChange={() => setShowCacheListDialog(false)}>
          <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-blue-600" />
                頁面快取內容預覽
                {cacheListData && (
                  <span className="text-sm font-normal text-gray-500">（共 {cacheListData.total} 筆記錄）</span>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto mt-2 space-y-2">
              {!cacheListData ? (
                <div className="flex items-center justify-center py-8 text-gray-400">
                  <Loader2 className="w-5 h-5 animate-spin mr-2" />載入中...
                </div>
              ) : cacheListData.rows.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <p>尚未生成任何快取內容</p>
                  <p className="text-xs mt-1">請先點擊「批次預生快取」來生成</p>
                </div>
              ) : (
                cacheListData.rows.map((row) => (
                  <div key={row.id} className="border border-gray-200 rounded-lg overflow-hidden">
                    <div
                      className="flex items-center justify-between px-3 py-2 bg-gray-50 cursor-pointer hover:bg-gray-100"
                      onClick={() => setExpandedCacheId(expandedCacheId === row.id ? null : row.id)}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-gray-700">第 {row.page} 頁</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                          row.questionType === 'summary' ? 'bg-blue-100 text-blue-700' :
                          row.questionType === 'exam_points' ? 'bg-green-100 text-green-700' :
                          'bg-purple-100 text-purple-700'
                        }`}>
                          {typeLabel[row.questionType] ?? row.questionType}
                        </span>
                        <span className="text-xs text-gray-400">被呼叫 {row.hitCount} 次</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          className="p-1 text-red-400 hover:text-red-600 hover:bg-red-50 rounded"
                          onClick={(e) => { e.stopPropagation(); if (confirm('確定刪除這筆快取？')) deletePageCacheMutation.mutate({ id: row.id }); }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        {expandedCacheId === row.id ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
                      </div>
                    </div>
                    {expandedCacheId === row.id && (
                      <div className="px-3 py-3 bg-white border-t border-gray-100">
                        {editingCacheId === row.id ? (
                          <div className="space-y-2">
                            <textarea
                              className="w-full min-h-[160px] text-sm border border-blue-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-400 resize-y font-mono"
                              value={editingCacheText}
                              onChange={e => setEditingCacheText(e.target.value)}
                              autoFocus
                            />
                            <div className="flex items-center gap-2 justify-end">
                              <button
                                className="text-xs px-3 py-1 rounded border border-gray-300 hover:bg-gray-50 text-gray-600"
                                onClick={() => { setEditingCacheId(null); setEditingCacheText(''); }}
                              >取消</button>
                              <button
                                className="text-xs px-3 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                                disabled={updatePageCacheMutation.isPending || !editingCacheText.trim()}
                                onClick={() => updatePageCacheMutation.mutate({ id: row.id, response: editingCacheText })}
                              >{updatePageCacheMutation.isPending ? '儲存中...' : '儲存'}</button>
                            </div>
                          </div>
                        ) : (
                          <div className="relative group">
                            <div className="text-sm text-gray-700 max-h-60 overflow-y-auto">
                              <MarkdownRenderer content={row.response} />
                            </div>
                            <button
                              className="mt-2 text-xs px-2.5 py-1 rounded border border-blue-300 text-blue-600 hover:bg-blue-50 flex items-center gap-1"
                              onClick={() => { setEditingCacheId(row.id); setEditingCacheText(row.response); }}
                            >✏️ 編輯內容</button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
            {cacheListData && cacheListData.total > cachePageSize && (
              <div className="flex items-center justify-between pt-3 border-t border-gray-100 mt-2">
                <span className="text-xs text-gray-500">第 {cacheListPage} 頁 / 共 {Math.ceil(cacheListData.total / cachePageSize)} 頁</span>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={cacheListPage <= 1} onClick={() => setCacheListPage(p => p - 1)}>
                    <ChevronLeft className="w-3 h-3" />上一頁
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" disabled={cacheListPage >= Math.ceil(cacheListData.total / cachePageSize)} onClick={() => setCacheListPage(p => p + 1)}>
                    下一頁<ChevronRight className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            )}
                    </DialogContent>
        </Dialog>
      )}

      {/* 搜尋節頁碼對話框 */}
      <Dialog open={searchRangeDialog.open} onOpenChange={(open) => setSearchRangeDialog(prev => ({ ...prev, open }))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Search className="w-4 h-4 text-teal-500" />
              搜尋節頁碼
            </DialogTitle>
            <DialogDescription>
              輸入搜尋範圍，系統將在此範圍內搜尋各節的頁碼。若留空則自動使用父章範圍。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="search-start" className="text-sm">起始頁</Label>
                <Input
                  id="search-start"
                  type="number"
                  placeholder="自動"
                  value={searchRangeStart}
                  onChange={(e) => setSearchRangeStart(e.target.value)}
                  min={1}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="search-end" className="text-sm">結束頁</Label>
                <Input
                  id="search-end"
                  type="number"
                  placeholder="自動"
                  value={searchRangeEnd}
                  onChange={(e) => setSearchRangeEnd(e.target.value)}
                  min={1}
                />
              </div>
            </div>
            <p className="text-xs text-gray-500">
              目前節範圍：{searchRangeDialog.defaultStart ?? '?'} – {searchRangeDialog.defaultEnd ?? '?'} 頁
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setSearchRangeDialog({ open: false })}>取消</Button>
            <Button
              className="bg-teal-600 hover:bg-teal-700 text-white"
              disabled={recalcSectionPages.isPending}
              onClick={() => {
                const startVal = searchRangeStart ? parseInt(searchRangeStart) : undefined;
                const endVal = searchRangeEnd ? parseInt(searchRangeEnd) : undefined;
                recalcSectionPages.mutate({
                  id: bookId,
                  chapterId: searchRangeDialog.chapterId,
                  overrideStart: startVal,
                  overrideEnd: endVal,
                });
                setSearchRangeDialog({ open: false });
              }}
            >
              {recalcSectionPages.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              開始搜尋
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 批次貼圖辨識節標題對話框 */}
      {batchOcrDialog?.open && (
        <Dialog open={true} onOpenChange={(open) => { if (!open) setBatchOcrDialog(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>📷 貼圖辨識節標題</DialogTitle>
              <DialogDescription>
                貼上「{batchOcrDialog.stTitle}」的目錄截圖，AI 將自動辨識所有節標題並一次更新。
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              {/* 貼圖區域 */}
              {batchOcrResult.length === 0 && !batchOcrLoading && (
                <div
                  className="border-2 border-dashed border-orange-300 rounded-lg p-6 text-center bg-orange-50 cursor-pointer hover:bg-orange-100 transition-colors"
                  onPaste={async (e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    for (const item of Array.from(items)) {
                      if (item.type.startsWith('image/')) {
                        e.preventDefault();
                        const file = item.getAsFile();
                        if (!file) continue;
                                        compressImage(file, 1920, 0.8).then(async (compressed) => {
                                          setBatchOcrLoading(true);
                                          try {
                                            const result = await ocrSectionTitlesMutation.mutateAsync({
                                              base64Image: compressed,
                                              existingTitles: batchOcrDialog.sections.map((s: any) => s.title),
                                            });
                                            setBatchOcrResult(result.titles);
                                            const edits: Record<number, string> = {};
                                            result.titles.forEach((t, i) => {
                                              const sec = batchOcrDialog.sections[i];
                                              if (sec) edits[sec.id] = t.title;
                                            });
                                            setBatchOcrEdits(edits);
                                            if (result.titles.length === 0) toast.error('辨識不到任何節標題，請重試');
                                            else toast.success(`辨識到 ${result.titles.length} 個節標題`);
                                          } catch {
                                            toast.error('辨識失敗，請重試');
                                          } finally {
                                            setBatchOcrLoading(false);
                                          }
                                        }).catch(() => { toast.error('圖片處理失敗'); });
                        break;
                      }
                    }
                  }}
                  tabIndex={0}
                  onFocus={e => e.currentTarget.focus()}
                >
                  {batchOcrLoading ? (
                    <div className="flex items-center justify-center gap-2 text-orange-600">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>辨識中...</span>
                    </div>
                  ) : (
                    <>
                      <Camera className="w-8 h-8 text-orange-400 mx-auto mb-2" />
                      <p className="text-sm text-orange-700 font-medium">點擊此處後按 Ctrl+V 貼上目錄截圖</p>
                      <p className="text-xs text-orange-500 mt-1">支援 PNG、JPG 等圖片格式</p>
                    </>
                  )}
                </div>
              )}
              {batchOcrLoading && batchOcrResult.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-4 text-orange-600">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>辨識中...</span>
                </div>
              )}
              {/* 辨識結果預覽與編輯 */}
              {batchOcrResult.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs text-gray-500">辨識到 {batchOcrResult.length} 個節標題，可手動修改後再按「確認更新」：</p>
                  <div className="max-h-64 overflow-y-auto space-y-1">
                    {batchOcrDialog.sections.map((sec: any, i: number) => (
                      <div key={sec.id} className="flex items-center gap-2">
                        <span className="text-xs text-gray-400 w-5 shrink-0">{i + 1}.</span>
                        <input
                          className="flex-1 h-6 text-xs border border-green-300 rounded px-1.5 bg-white"
                          value={batchOcrEdits[sec.id] ?? ''}
                          onChange={e => setBatchOcrEdits(prev => ({ ...prev, [sec.id]: e.target.value }))}
                          placeholder={`節 ${i + 1} 標題`}
                        />
                        <span className="text-xs text-gray-300 shrink-0 truncate max-w-[80px]" title={sec.title}>{sec.title}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    className="text-xs text-orange-500 hover:text-orange-700 underline"
                    onClick={() => { setBatchOcrResult([]); setBatchOcrEdits({}); }}
                  >重新貼圖</button>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBatchOcrDialog(null)}>取消</Button>
              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                disabled={Object.keys(batchOcrEdits).length === 0 || batchOcrLoading}
                onClick={async () => {
                  const entries = Object.entries(batchOcrEdits).filter(([, v]) => v.trim());
                  if (entries.length === 0) return;
                  try {
                    await Promise.all(entries.map(([id, title]) =>
                      updateChapter.mutateAsync({ id: parseInt(id), title: title.trim() })
                    ));
                    utils.smartBookAdmin.getById.invalidate({ id: bookId });
                    toast.success(`已更新 ${entries.length} 個節標題`);
                    setBatchOcrDialog(null);
                  } catch {
                    toast.error('更新失敗，請重試');
                  }
                }}
              >
                確認更新 {Object.keys(batchOcrEdits).length > 0 ? `(${Object.keys(batchOcrEdits).length}個)` : ''}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
// ===== 書本設定對話框 =====
function BookSettingsDialog({
  book,
  open,
  onClose,
  onSaved,
}: {
  book: any;
  open: boolean;
  onClose: () => void;
  onSaved?: (updatedBook: any) => void;
}) {
  const utils = trpc.useUtils();
  const updateBook = trpc.smartBookAdmin.update.useMutation({
    onMutate: async (variables) => {
      // Optimistic update: 直接更新 tRPC cache 中的 books 列表，避免 list invalidate 後覆蓋問題
      await utils.smartBookAdmin.list.cancel();
      const previousBooks = utils.smartBookAdmin.list.getData();
      utils.smartBookAdmin.list.setData(undefined, (old) => {
        if (!old) return old;
        return old.map(b => {
          if (b.id !== variables.id) return b;
          return {
            ...b,
            ...variables,
            relatedBooks: variables.relatedBooks !== undefined ? variables.relatedBooks : b.relatedBooks,
            quickButtonConfig: variables.quickButtonConfig !== undefined ? variables.quickButtonConfig : b.quickButtonConfig,
            tabConfig: variables.tabConfig !== undefined ? variables.tabConfig : b.tabConfig,
          };
        });
      });
      return { previousBooks };
    },
    onError: (_err, _variables, context) => {
      // 失敗時回滞
      if (context?.previousBooks) utils.smartBookAdmin.list.setData(undefined, context.previousBooks);
    },
    onSuccess: (_data, variables) => {
      utils.smartBookAdmin.list.invalidate();
      // 書本 tabConfig 更新後，同步讓前台 featureToggles 快取失效，確保前台立即反映新設定
      utils.featureToggles.getTutorTabToggles.invalidate();
      toast.success("設定已儲存");
      // 先關閉對話框，再更新 settingsBook（避免 onClose 把 settingsBook 設為 null 覆蓋 onSaved 的更新）
      onClose();
      if (onSaved) {
        setTimeout(() => {
          onSaved({
            ...book,
            ...variables,
            relatedBooks: JSON.stringify(variables.relatedBooks ?? []),
            quickButtonConfig: JSON.stringify(variables.quickButtonConfig ?? {}),
            tabConfig: JSON.stringify(variables.tabConfig ?? {}),
          });
        }, 0);
      }
    },
  });

  const [title, setTitle] = useState(book?.title || "");
  const [author, setAuthor] = useState(book?.author || "");
  const [isPublic, setIsPublic] = useState(!!book?.isPublic);
  const [purchaseUrl, setPurchaseUrl] = useState(book?.purchaseUrl || "");
  const [pageOffset, setPageOffset] = useState(book?.pageOffset || 0);
  const [hasPageNumbers, setHasPageNumbers] = useState(book?.hasPageNumbers !== 0);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(book?.coverImageUrl || null);
  const [clearCover, setClearCover] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [unlockCredits, setUnlockCredits] = useState<string>(""); // 空字串 = 沖用全域預設
  const [unlockValidDays, setUnlockValidDays] = useState<string>(""); // 空字串 = 永久有效
  const [bookLanguage, setBookLanguage] = useState<"zh" | "en">((book as any)?.language || "zh");
  const [purchaseGiftCredits, setPurchaseGiftCredits] = useState<string>(String((book as any)?.purchaseGiftCredits ?? 0));
  const [contentType, setContentType] = useState<"book" | "handout">((book as any)?.contentType || "book");
  const [memberJoinUrl, setMemberJoinUrl] = useState<string>((book as any)?.memberJoinUrl || "");
  const [bookDescription, setBookDescription] = useState<string>((book as any)?.description || "");
  const [teacherBio, setTeacherBio] = useState<string>((book as any)?.teacherBio || "");
  const [mdSharedSearch, setMdSharedSearch] = useState<boolean>(!!(book as any)?.mdSharedSearch);
  const [relatedBooks, setRelatedBooks] = useState<Array<{bookId: number; relationType: 'textbook'|'quiz'|'volume_up'|'volume_down'}>>(() => {
    const rb = (book as any)?.relatedBooks;
    try { return typeof rb === 'string' ? (JSON.parse(rb) || []) : (Array.isArray(rb) ? rb : []); } catch { return []; }
  });
  const [quickButtonConfig, setQuickButtonConfig] = useState<{showSummary?: boolean; showExample?: boolean; showChapterQuiz?: boolean; showKeywordSearch?: boolean; showSolveQuestion?: boolean}>(() => {
    const qbc = (book as any)?.quickButtonConfig;
    try { return typeof qbc === 'string' ? (JSON.parse(qbc) || {}) : (qbc && typeof qbc === 'object' ? qbc : {}); } catch { return {}; }
  });
  const [tabConfig, setTabConfig] = useState<{showBook?: boolean; showVideo?: boolean; showQuiz?: boolean; showNote?: boolean; showHandwriting?: boolean; showPractice?: boolean}>(() => {
    const tc = (book as any)?.tabConfig;
    try { return typeof tc === 'string' ? (JSON.parse(tc) || {}) : (tc && typeof tc === 'object' ? tc : {}); } catch { return {}; }
  });
  // 智能練題子頁籤開關（從 smartBookSettings 讀取）
  const [practiceBookEnabled, setPracticeBookEnabled] = useState(true);
  const [practiceMockEnabled, setPracticeMockEnabled] = useState(true);
  const [practiceWrongbookEnabled, setPracticeWrongbookEnabled] = useState(true);
  const [practiceEssayEnabled, setPracticeEssayEnabled] = useState(true);
  const [practiceLinkedExamEnabled, setPracticeLinkedExamEnabled] = useState(true);

  // (practice state 已在上方宣告)
  // 智能筆記子功能開關
  const [noteAskTeacherEnabled, setNoteAskTeacherEnabled] = useState(true);
  // PDF 遮答案功能開關
  const [enableAnswerMask, setEnableAnswerMask] = useState(false);
  // 整理整章重點按鈕開關
  const [enableChapterSummaryBtn, setEnableChapterSummaryBtn] = useState(false);

  // ===== 自訂快捷按鈕 =====
  const [customBtnDialogOpen, setCustomBtnDialogOpen] = React.useState(false);
  const [editingCustomBtn, setEditingCustomBtn] = React.useState<any>(null);
  const [cbLabel, setCbLabel] = React.useState('');
  const [cbInputType, setCbInputType] = React.useState<'none'|'abcd'|'text'>('abcd');
  const [cbPromptTemplate, setCbPromptTemplate] = React.useState('');
  const [cbAbcdLabel, setCbAbcdLabel] = React.useState('');
  const [cbTextLabel, setCbTextLabel] = React.useState('');
  const [cbGenerating, setCbGenerating] = React.useState(false);
  const [cbEnableCache, setCbEnableCache] = React.useState(false);

  const customBtnsQuery = trpc.quickButtonsAdmin.list.useQuery(
    { bookId: book?.id ?? 0 },
    { enabled: !!book?.id }
  );
  const createCustomBtn = trpc.quickButtonsAdmin.create.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); setCustomBtnDialogOpen(false); toast.success('已新增按鈕'); }
  });
  const updateCustomBtn = trpc.quickButtonsAdmin.update.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); setCustomBtnDialogOpen(false); toast.success('已更新按鈕'); }
  });
  const deleteCustomBtn = trpc.quickButtonsAdmin.delete.useMutation({
    onSuccess: () => { customBtnsQuery.refetch(); toast.success('已刪除按鈕'); }
  });
  const generatePromptMutation = trpc.quickButtonsAdmin.generatePrompt.useMutation();
  const applyToBooksMutation = trpc.quickButtonsAdmin.applyToBooks.useMutation({
    onSuccess: (data) => { toast.success(`已對 ${data.copiedTo} 本書新增 ${data.totalAdded} 個按鈕（重複的已跳過）`); setApplyBooksDialogOpen(false); setSelectedApplyBookIds([]); },
    onError: (e) => toast.error('套用失敗：' + e.message),
  });
  const [applyBooksDialogOpen, setApplyBooksDialogOpen] = useState(false);
  const [selectedApplyBookIds, setSelectedApplyBookIds] = useState<number[]>([]);
  // 取得所有書本列表（用於選擇套用目標）
  const allBooksQuery = trpc.smartBookAdmin.list.useQuery(undefined, { enabled: applyBooksDialogOpen });

  function openNewCustomBtn() {
    setEditingCustomBtn(null);
    setCbLabel('');
    setCbInputType('abcd');
    setCbPromptTemplate('');
    setCbAbcdLabel('請選擇正確答案並輸入題號');
    setCbTextLabel('');
    setCbEnableCache(false);
    setCustomBtnDialogOpen(true);
  }
  function openEditCustomBtn(btn: any) {
    setEditingCustomBtn(btn);
    setCbLabel(btn.label);
    setCbInputType(btn.inputType);
    setCbPromptTemplate(btn.promptTemplate);
    setCbAbcdLabel(btn.abcdLabel || '');
    setCbTextLabel(btn.textLabel || '');
    setCbEnableCache(btn.enableCache === 1);
    setCustomBtnDialogOpen(true);
  }
  async function handleGeneratePrompt() {
    if (!cbLabel) return;
    setCbGenerating(true);
    try {
      const res = await generatePromptMutation.mutateAsync({ label: cbLabel, inputType: cbInputType });
      setCbPromptTemplate(res.promptTemplate);
    } catch { toast.error('AI 生成失敗'); }
    finally { setCbGenerating(false); }
  }
  async function handleSaveCustomBtn() {
    if (!cbLabel || !cbPromptTemplate) { toast.error('請填寫按鈕文字和 prompt 模板'); return; }
    if (editingCustomBtn) {
      await updateCustomBtn.mutateAsync({ id: editingCustomBtn.id, label: cbLabel, inputType: cbInputType, promptTemplate: cbPromptTemplate, abcdLabel: cbAbcdLabel || null, textLabel: cbTextLabel || null, enableCache: cbEnableCache });
    } else {
      await createCustomBtn.mutateAsync({ bookId: book!.id, label: cbLabel, inputType: cbInputType, promptTemplate: cbPromptTemplate, abcdLabel: cbAbcdLabel || null, textLabel: cbTextLabel || null, enableCache: cbEnableCache });
    }
  }

  // 讀取書本點數設定
  const settingsQuery = trpc.smartBookLearningAdmin.getSettings.useQuery(
    { bookId: book?.id },
    { enabled: !!book?.id }
  );
  const updateSettingsMutation = trpc.smartBookLearningAdmin.updateSettings.useMutation();

  useEffect(() => {
    if (book) {
      setTitle(book.title || "");
      setAuthor(book.author || "");
      setIsPublic(!!book.isPublic);
      setPurchaseUrl(book.purchaseUrl || "");
      setPageOffset(book.pageOffset || 0);
      setHasPageNumbers(book.hasPageNumbers !== 0);
      setCoverPreview(book.coverImageUrl || null);
      setCoverFile(null);
      setClearCover(false);
      setBookLanguage((book as any).language || "zh");
      setPurchaseGiftCredits(String((book as any)?.purchaseGiftCredits ?? 0));
      setContentType((book as any)?.contentType || "book");
      setMemberJoinUrl((book as any)?.memberJoinUrl || "");
      setBookDescription((book as any)?.description || "");
      setTeacherBio((book as any)?.teacherBio || "");
      setMdSharedSearch(!!(book as any)?.mdSharedSearch);
      // 支援兩種格式：字串（從 DB）和陣列/物件（從 optimistic update）
      const rb = (book as any)?.relatedBooks;
      try { setRelatedBooks(typeof rb === 'string' ? (JSON.parse(rb) || []) : (Array.isArray(rb) ? rb : [])); } catch { setRelatedBooks([]); }
      const qbc = (book as any)?.quickButtonConfig;
      try { setQuickButtonConfig(typeof qbc === 'string' ? (JSON.parse(qbc) || {}) : (qbc && typeof qbc === 'object' ? qbc : {})); } catch { setQuickButtonConfig({}); }
      const tc = (book as any)?.tabConfig;
      try { setTabConfig(typeof tc === 'string' ? (JSON.parse(tc) || {}) : (tc && typeof tc === 'object' ? tc : {})); } catch { setTabConfig({}); }
    }
  }, [book]);

  useEffect(() => {
    if (settingsQuery.data) {
      const s = settingsQuery.data as any;
      const uc = s.unlockCredits;
      setUnlockCredits(uc !== null && uc !== undefined ? String(uc) : "");
      const uvd = s.unlockValidDays;
      setUnlockValidDays(uvd !== null && uvd !== undefined ? String(uvd) : "");
      // 初始化練題子頁籤開關（預設全開）
      setPracticeBookEnabled(s.practiceBookEnabled !== 0);
      setPracticeMockEnabled(s.practiceMockEnabled !== 0);
      setPracticeWrongbookEnabled(s.practiceWrongbookEnabled !== 0);
      setPracticeEssayEnabled(s.essayEnabled !== 0);
      setPracticeLinkedExamEnabled(s.practiceLinkedExamEnabled !== 0);
      setNoteAskTeacherEnabled(s.noteAskTeacherEnabled !== 0);
      setEnableAnswerMask(s.enableAnswerMask !== 0);
      setEnableChapterSummaryBtn(s.enableChapterSummaryBtn !== 0);
    }
  }, [settingsQuery.data]);

  const handleCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCoverFile(file);
    try {
      const compressed = await compressImage(file, 1920, 0.8);
      setCoverPreview(compressed);
    } catch {
      const reader = new FileReader();
      reader.onload = (ev) => setCoverPreview(ev.target?.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    // book.id 必須存在
    if (!book?.id) {
      toast.error("書本資料異常，請重新打開設定。");
      return;
    }
    // 作者必填驗證
    if (!author.trim()) {
      toast.error("請填入作者名稱！AI 問答時需要此資訊才能正確介紹本書作者。");
      return;
    }
    setUploadingCover(true);
    try {
      let coverBase64: string | undefined;
      let coverFileName: string | undefined;
      if (coverFile) {
        const buffer = await coverFile.arrayBuffer();
        coverBase64 = btoa(new Uint8Array(buffer).reduce((d, b) => d + String.fromCharCode(b), ""));
        coverFileName = coverFile.name;
      }
      // 同時更新書本點數設定
      const unlockCreditsNum = unlockCredits.trim() === "" ? null : parseInt(unlockCredits);
      const unlockValidDaysNum = unlockValidDays.trim() === "" ? null : parseInt(unlockValidDays);
      const settingsPayload: any = { bookId: book.id };
      if (unlockCreditsNum !== null && !isNaN(unlockCreditsNum)) settingsPayload.unlockCredits = unlockCreditsNum;
      else settingsPayload.unlockCredits = null;
      if (unlockValidDaysNum !== null && !isNaN(unlockValidDaysNum)) settingsPayload.unlockValidDays = unlockValidDaysNum;
      else settingsPayload.unlockValidDays = null;
      // 練題子頁籤開關
      settingsPayload.practiceBookEnabled = practiceBookEnabled;
      settingsPayload.practiceMockEnabled = practiceMockEnabled;
      settingsPayload.practiceWrongbookEnabled = practiceWrongbookEnabled;
      settingsPayload.essayEnabled = practiceEssayEnabled;
      settingsPayload.practiceLinkedExamEnabled = practiceLinkedExamEnabled;
      settingsPayload.noteAskTeacherEnabled = noteAskTeacherEnabled;
      settingsPayload.enableAnswerMask = enableAnswerMask;
      settingsPayload.enableChapterSummaryBtn = enableChapterSummaryBtn;
      updateSettingsMutation.mutate(settingsPayload);
      updateBook.mutate({
        id: book.id,
        title: title.trim() || undefined,
        author: author.trim() || undefined,
        isPublic,
        purchaseUrl,
        pageOffset,
        hasPageNumbers,
        coverBase64,
        coverFileName,
        clearCover: clearCover && !coverFile ? true : undefined,
        language: bookLanguage,
        purchaseGiftCredits: parseInt(purchaseGiftCredits) || 0,
        contentType,
        memberJoinUrl: memberJoinUrl.trim() || undefined,
        description: bookDescription.trim() || undefined,
        teacherBio: teacherBio.trim() || undefined,
        mdSharedSearch,
        relatedBooks,
        quickButtonConfig,
        tabConfig,
      });
    } finally {
      setUploadingCover(false);
    }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!v && !customBtnDialogOpen) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle>書本設定 — {book?.title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2 overflow-y-auto flex-1 pr-1">
          {/* 書名 */}
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-700">書名</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
              placeholder="輸入書名"
            />
          </div>
          {/* 作者名 */}
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-700">作者名 <span className="text-red-500">*</span></label>
            <input
              type="text"
              value={author}
              onChange={e => setAuthor(e.target.value)}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300 ${!author.trim() ? 'border-red-300 bg-red-50' : ''}`}
              placeholder="輸入作者名（必填，AI 問答會介紹此作者）"
            />
            {!author.trim() && <p className="text-xs text-red-500 mt-1">❗ 作者名為必填欄位，空白時 AI 可能回答錯誤的作者名稱</p>}
          </div>
          {/* 公開開關 */}
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-sm">公開書本</p>
              <p className="text-xs text-gray-500">開啟後學生可在智能書本頁面看到此書</p>
            </div>
            <Switch checked={isPublic} onCheckedChange={setIsPublic} />
          </div>



          {/* 封面圖片 */}
          <div>
            <Label className="text-sm font-medium">封面圖片</Label>
            <div className="mt-2 flex items-start gap-3">
              {/* 預覽 */}
              <div className="w-20 h-28 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center border border-gray-200 flex-shrink-0">
                {coverPreview ? (
                  <img src={coverPreview} alt="封面預覽" className="w-full h-full object-cover" />
                ) : (
                  <BookOpen className="w-8 h-8 text-gray-300" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs"
                  onClick={() => document.getElementById(`settings-cover-${book?.id}`)?.click()}
                >
                  <Upload className="w-3 h-3 mr-1" />
                  {coverFile ? "更換圖片" : "上傳封面"}
                </Button>
                {coverPreview && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-red-500"
                    onClick={() => { setCoverFile(null); setCoverPreview(null); setClearCover(true); }}
                  >
                    移除封面
                  </Button>
                )}
                {coverFile && (
                  <p className="text-xs text-gray-500 truncate max-w-[140px]">{coverFile.name}</p>
                )}
                <input
                  id={`settings-cover-${book?.id}`}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleCoverChange}
                />
              </div>
            </div>
          </div>

          {/* 是否有頁碼 */}
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium text-sm">書本有印刷頁碼</p>
              <p className="text-xs text-gray-500">關閉則 AI 改用「請翻到『章節名稱』」引導學生翻書</p>
            </div>
            <Switch checked={hasPageNumbers} onCheckedChange={setHasPageNumbers} />
          </div>

          {/* 頁碼偏移 */}
          <div>
            <Label className="text-sm font-medium">頁碼偏移</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                value={pageOffset}
                onChange={e => setPageOffset(parseInt(e.target.value) || 0)}
                className="w-24 text-sm"
                min={0}
                max={20}
              />
              <span className="text-xs text-gray-500">頁（封面/目錄不計頁碼時設為 1 或 2）</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">例：封面佔 1 頁，書本第 1 頁實際是 PDF 第 2 頁，設為 1</p>
          </div>

          {/* 內容類型 */}
          <div>
            <Label className="text-sm font-medium">內容類型</Label>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => setContentType("book")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  contentType === "book"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                📚 書本
              </button>
              <button
                type="button"
                onClick={() => setContentType("handout")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  contentType === "handout"
                    ? "bg-purple-600 text-white border-purple-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                📋 講義
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              {contentType === "book" ? "書本：學生需輸入購書憑證才能使用" : "講義：學生需輸入學員編號才能使用"}
            </p>
          </div>

          {/* 書本語言 */}
          <div>
            <Label className="text-sm font-medium">書本語言</Label>
            <div className="flex gap-2 mt-1">
              <button
                type="button"
                onClick={() => setBookLanguage("zh")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  bookLanguage === "zh"
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                🇨🇳 中文書本
              </button>
              <button
                type="button"
                onClick={() => setBookLanguage("en")}
                className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  bookLanguage === "en"
                    ? "bg-green-600 text-white border-green-600"
                    : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                }`}
              >
                🇺🇸 英文書本
              </button>
            </div>
            {bookLanguage === "en" && (
              <p className="text-xs text-green-600 mt-1">✅ AI 將用中文講解英文單字，並以英文語音朜讀例句</p>
            )}
          </div>

          {/* 購書憑證贈點數 */}
          <div>
            <Label className="text-sm font-medium">購書憑證贈點數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="9999"
                value={purchaseGiftCredits}
                onChange={e => setPurchaseGiftCredits(e.target.value)}
                placeholder="0"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">點</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">學生輸入購書憑證後贈送的點數（設為 0 則不贈點，每人每本只能兌換一次）</p>
          </div>

          {/* 購書連結（書本用） */}
          {contentType === "book" && (
          <div>
            <Label className="text-sm font-medium">購書連結</Label>
            <Input
              value={purchaseUrl}
              onChange={e => setPurchaseUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">提供給學生的購書連結（可不填）</p>
          </div>
          )}

          {/* 加入會員連結（講義用） */}
          {contentType === "handout" && (
          <div>
            <Label className="text-sm font-medium">加入會員連結</Label>
            <Input
              value={memberJoinUrl}
              onChange={e => setMemberJoinUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 text-sm"
            />
            <p className="text-xs text-gray-500 mt-1">學生點擊後可前往加入公司會員系統取得學員編號（可不填）</p>
          </div>
          )}

          {/* 書本介紹 */}
          <div>
            <Label className="text-sm font-medium">📚 書本介紹</Label>
            <Textarea
              value={bookDescription}
              onChange={e => setBookDescription(e.target.value)}
              placeholder="輸入書本簡介，供學生了解書本內容范圍..."
              className="mt-1 text-sm"
              rows={3}
            />
            <p className="text-xs text-gray-500 mt-1">AI 問答會參考此介紹，可不填</p>
          </div>

          {/* 老師介紹 */}
          <div>
            <Label className="text-sm font-medium">👨‍🏫 老師介紹</Label>
            <Textarea
              value={teacherBio}
              onChange={e => setTeacherBio(e.target.value)}
              placeholder="輸入老師簡介，供 AI 問答時使用（如：學歷、經歷、專長領域）..."
              className="mt-1 text-sm"
              rows={3}
            />
            <p className="text-xs text-gray-500 mt-1">當學生詢問「老師是誰」時，AI 會引用此介紹回答</p>
          </div>

          {/* 關聯書本設定 */}
          <div className="rounded-lg border border-orange-100 bg-orange-50 px-4 py-3 space-y-3">
            <div>
              <Label className="text-sm font-medium text-orange-900">🔗 關聯書本</Label>
              <p className="text-xs text-orange-600 mt-0.5">AI 解析時會自動引用關聯書本的對應章節內容作為參考</p>
            </div>
            {relatedBooks.map((rb, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <select
                  value={rb.relationType}
                  onChange={e => {
                    const updated = [...relatedBooks];
                    updated[idx] = { ...rb, relationType: e.target.value as any };
                    setRelatedBooks(updated);
                  }}
                  className="border rounded px-2 py-1 text-xs bg-white"
                >
                  <option value="textbook">📚 參考教科書</option>
                  <option value="quiz">📝 配套題庫</option>
                  <option value="volume_up">📖 上冊</option>
                  <option value="volume_down">📖 下冊</option>
                </select>
                <select
                  value={rb.bookId}
                  onChange={e => {
                    const updated = [...relatedBooks];
                    updated[idx] = { ...rb, bookId: Number(e.target.value) };
                    setRelatedBooks(updated);
                  }}
                  className="flex-1 border rounded px-2 py-1 text-xs bg-white"
                >
                  <option value={0}>— 選擇書本 —</option>
                  {(window as any).__adminBooksList?.filter((b2: any) => b2.id !== book?.id).map((b2: any) => (
                    <option key={b2.id} value={b2.id}>{b2.title}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setRelatedBooks(relatedBooks.filter((_, i) => i !== idx))}
                  className="text-red-400 hover:text-red-600 text-xs px-1"
                >✕</button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRelatedBooks([...relatedBooks, { bookId: 0, relationType: 'textbook' }])}
              className="text-xs text-orange-700 hover:text-orange-900 border border-orange-300 rounded px-2 py-1 bg-white"
            >+ 新增關聯書本</button>
          </div>

          {/* 快捷按鈕開關設定 */}
          <div className="rounded-lg border border-purple-100 bg-purple-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-purple-900">⚡ 快捷按鈕設定</Label>
            <p className="text-xs text-purple-600">選擇要顯示給學生看到的快捷按鈕</p>
            {[
              { key: 'showSummary', label: '📝 整理這頁重點', defaultOn: true },
              { key: 'showExample', label: '💡 用例子解釋', defaultOn: true },
              { key: 'showChapterQuiz', label: '📚 本章有考題？', defaultOn: true },
              { key: 'showKeywordSearch', label: '🔍 關鍵字找考題', defaultOn: true },
              { key: 'showSolveQuestion', label: '🧩 解析第＿題', defaultOn: false },
            ].map(({ key, label, defaultOn }) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-sm text-purple-800">{label}</span>
                <Switch
                  checked={quickButtonConfig[key as keyof typeof quickButtonConfig] ?? defaultOn}
                  onCheckedChange={v => setQuickButtonConfig(prev => ({ ...prev, [key]: v }))}
                />
              </div>
            ))}
          </div>

          {/* 自訂快捷按鈕管理 */}
          <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-4 py-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm font-medium text-indigo-900">✨ 自訂快捷按鈕</Label>
                <p className="text-xs text-indigo-600">新增學生按下後可互動填空的快捷按鈕</p>
              </div>
              <div className="flex gap-1">
                {(customBtnsQuery.data ?? []).length > 0 && (
                  <Button size="sm" variant="outline" className="text-purple-700 border-purple-300 bg-white hover:bg-purple-100 text-xs" onClick={() => setApplyBooksDialogOpen(true)}>
                    <Copy className="w-3 h-3 mr-1" />套用到其他書
                  </Button>
                )}
                <Button size="sm" variant="outline" className="text-indigo-700 border-indigo-300 bg-white hover:bg-indigo-100" onClick={openNewCustomBtn}>
                  <Plus className="w-3 h-3 mr-1" />新增
                </Button>
              </div>
            </div>
            {customBtnsQuery.isLoading && <p className="text-xs text-indigo-400">載入中...</p>}
            {(customBtnsQuery.data ?? []).length === 0 && !customBtnsQuery.isLoading && (
              <p className="text-xs text-indigo-400">尚未設定自訂按鈕</p>
            )}
            {(customBtnsQuery.data ?? []).map((btn: any) => (
              <div key={btn.id} className="flex items-center justify-between bg-white rounded-lg px-3 py-2 border border-indigo-100">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-medium text-indigo-800 truncate">{btn.label}</span>
                  <span className="text-xs text-indigo-400">{btn.inputType === 'abcd' ? '🗒 選項+題號' : btn.inputType === 'text' ? '✏️ 文字輸入' : '⚡ 直接發送'}</span>
                  {btn.inputType === 'none' && btn.enableCache === 1 && <span className="text-xs text-indigo-600 bg-indigo-100 px-1 rounded">💾 快取</span>}
                  {btn.isEnabled === 0 && <span className="text-xs text-gray-400">（已停用）</span>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-gray-400">排序</span>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      defaultValue={btn.sortOrder ?? 0}
                      onBlur={e => {
                        const val = parseInt(e.target.value, 10);
                        if (!isNaN(val) && val !== btn.sortOrder) {
                          updateCustomBtn.mutate({ id: btn.id, sortOrder: val });
                        }
                      }}
                      className="w-12 text-xs text-center border border-indigo-200 rounded px-1 py-0.5 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <Switch
                    checked={btn.isEnabled !== 0}
                    onCheckedChange={v => updateCustomBtn.mutate({ id: btn.id, isEnabled: v })}
                    className="scale-75 origin-right"
                  />
                  <button type="button" className="text-indigo-500 hover:text-indigo-700 p-1" onClick={() => openEditCustomBtn(btn)}>
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" className="text-red-400 hover:text-red-600 p-1" onClick={() => { if (confirm('確定刪除這個按鈕？')) deleteCustomBtn.mutate({ id: btn.id }); }}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* 功能頁簽開關設定 */}
          <div className="rounded-lg border border-green-100 bg-green-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-green-900">📱 功能頁籤設定</Label>
            <p className="text-xs text-green-600">選擇要顯示給學生的功能頁籤（隔藏未使用的功能）</p>
            {[
              { key: 'showBook', label: '📔 智能書本', defaultOn: true },
              { key: 'showVideo', label: '🎥 智能影音', defaultOn: true },
              { key: 'showQuiz', label: '🏆 智能題庫', defaultOn: true },
              { key: 'showNote', label: '📓 智能筆記', defaultOn: true },
              { key: 'showHandwriting', label: '✏️ 智能手稿', defaultOn: true },
              { key: 'showPractice', label: '🎯 智能練題', defaultOn: true },
            ].map(({ key, label, defaultOn }) => (
              <div key={key}>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-green-800">{label}</span>
                  <Switch
                    checked={tabConfig[key as keyof typeof tabConfig] ?? defaultOn}
                    onCheckedChange={v => setTabConfig(prev => ({ ...prev, [key]: v }))}
                  />
                </div>
                {/* 智能筆記子功能開關 */}
                {key === 'showNote' && (tabConfig['showNote'] ?? true) && (
                  <div className="ml-4 mt-1 space-y-1 border-l-2 border-green-200 pl-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs text-green-700">💬 自由提問 / 圖片提問</span>
                        <p className="text-[11px] text-green-600 mt-0.5">關閉後學生只能使用預生成內容按鈕，不能自行輸入問題或上傳圖片</p>
                      </div>
                      <Switch
                        checked={noteAskTeacherEnabled}
                        onCheckedChange={setNoteAskTeacherEnabled}
                        className="scale-75 origin-right"
                      />
                    </div>
                  </div>
                )}
                {/* 智能練題子頁籤開關 */}
                {key === 'showPractice' && (tabConfig['showPractice'] ?? true) && (
                  <div className="ml-4 mt-1 space-y-1 border-l-2 border-green-200 pl-3">
                    {[
                      { label: '📚 書本練題', value: practiceBookEnabled, setter: setPracticeBookEnabled },
                      { label: '⏱️ 模擬考', value: practiceMockEnabled, setter: setPracticeMockEnabled },
                      { label: '📌 我的错題本', value: practiceWrongbookEnabled, setter: setPracticeWrongbookEnabled },
                      { label: '✍️ 申論題', value: practiceEssayEnabled, setter: setPracticeEssayEnabled },
                      { label: '🗂️ 考古題練習', value: practiceLinkedExamEnabled, setter: setPracticeLinkedExamEnabled },
                    ].map(({ label, value, setter }) => (
                      <div key={label} className="flex items-center justify-between">
                        <span className="text-xs text-green-700">{label}</span>
                        <Switch
                          checked={value}
                          onCheckedChange={setter}
                          className="scale-75 origin-right"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* PDF 遮答案 + 整理整章重點按鈕 */}
          <div className="rounded-lg border border-orange-100 bg-orange-50 px-4 py-3 space-y-2">
            <Label className="text-sm font-medium text-orange-900">📚 PDF 學習功能</Label>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm text-orange-800">🚫 遮答案功能</span>
                <p className="text-xs text-orange-600 mt-0.5">開啟後學生可在 PDF 上框選要遮住的答案區域，每頁獨立記憶</p>
              </div>
              <Switch checked={enableAnswerMask} onCheckedChange={setEnableAnswerMask} />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-sm text-orange-800">📝 整理整章重點按鈕</span>
                <p className="text-xs text-orange-600 mt-0.5">開啟後學生可在筆記頁點擊「整理整章重點」，展開/收合章節重點整理</p>
              </div>
              <Switch checked={enableChapterSummaryBtn} onCheckedChange={setEnableChapterSummaryBtn} />
            </div>
          </div>

          {/* MD 共用搜尋 */}
          <div className="flex items-center justify-between rounded-lg border border-blue-100 bg-blue-50 px-4 py-3">
            <div>
              <Label className="text-sm font-medium text-blue-900">🔍 MD 共用搜尋</Label>
              <p className="text-xs text-blue-600 mt-0.5">開啟後，六位 AI 助教（親切、嚴格、幽默學長姊）回答問題時，都可搜尋此書的 MD 建庫內容</p>
            </div>
            <Switch checked={mdSharedSearch} onCheckedChange={setMdSharedSearch} />
          </div>

          {/* 首次解鎖贈點數 */}
          <div>
            <Label className="text-sm font-medium">首次解鎖贈點數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="9999"
                value={unlockCredits}
                onChange={e => setUnlockCredits(e.target.value)}
                placeholder="留空 = 沿用全域預設"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">點</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">學生首次進入此書時自動贈送。留空表示沖用系統全域預設（50 點），設為 0 則不贈點</p>
          </div>
          {/* 贈點有效天數 */}
          <div>
            <Label className="text-sm font-medium">贈點有效天數</Label>
            <div className="flex items-center gap-2 mt-1">
              <Input
                type="number"
                min="0"
                max="365"
                value={unlockValidDays}
                onChange={e => setUnlockValidDays(e.target.value)}
                placeholder="留空 = 永久有效"
                className="w-40 text-sm"
              />
              <span className="text-xs text-gray-500">天</span>
            </div>
            <p className="text-xs text-gray-400 mt-1">贈點從首次解鎖起算，超過有效天數後自動歸零。留空表示永久有效</p>
          </div>
        </div>
        <DialogFooter className="shrink-0 border-t pt-3 mt-0">
          <Button variant="ghost" onClick={onClose}>取消</Button>
          <Button onClick={handleSave} disabled={updateBook.isPending || uploadingCover}>
            {(updateBook.isPending || uploadingCover) ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            儲存設定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 套用到其他書本 Dialog */}
    <Dialog open={applyBooksDialogOpen} onOpenChange={v => !v && setApplyBooksDialogOpen(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>套用到其他書本</DialogTitle>
          <DialogDescription>選擇要將目前自訂按鈕複製到哪些書本（會覆蓋目標書本的自訂按鈕）</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 max-h-64 overflow-y-auto py-2">
          {allBooksQuery.isLoading && <p className="text-sm text-gray-400">載入中...</p>}
          {(allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).map((b: any) => (
            <label key={b.id} className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 rounded px-2 py-1">
              <Checkbox
                checked={selectedApplyBookIds.includes(b.id)}
                onCheckedChange={v => setSelectedApplyBookIds(prev =>
                  v ? [...prev, b.id] : prev.filter(id => id !== b.id)
                )}
              />
              <span className="text-sm truncate">{b.title}</span>
            </label>
          ))}
          {!allBooksQuery.isLoading && (allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).length === 0 && (
            <p className="text-sm text-gray-400">沒有其他書本</p>
          )}
        </div>
        <div className="flex items-center gap-2 border-t pt-2">
          <Button size="sm" variant="ghost" className="text-xs" onClick={() => {
            const others = (allBooksQuery.data ?? []).filter((b: any) => b.id !== book?.id).map((b: any) => b.id);
            setSelectedApplyBookIds(others);
          }}>全選</Button>
          <Button size="sm" variant="ghost" className="text-xs" onClick={() => setSelectedApplyBookIds([])}>取消全選</Button>
          <span className="text-xs text-gray-400 ml-auto">已選 {selectedApplyBookIds.length} 本</span>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setApplyBooksDialogOpen(false)}>取消</Button>
          <Button
            onClick={() => applyToBooksMutation.mutate({ bookId: book!.id, targetBookIds: selectedApplyBookIds })}
            disabled={selectedApplyBookIds.length === 0 || applyToBooksMutation.isPending}
          >
            {applyToBooksMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            套用到 {selectedApplyBookIds.length} 本書
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* 自訂快捷按鈕新增/編輯 Dialog */}
    <Dialog open={customBtnDialogOpen} onOpenChange={v => !v && setCustomBtnDialogOpen(false)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editingCustomBtn ? '編輯自訂按鈕' : '新增自訂按鈕'}</DialogTitle>
          <DialogDescription>設定學生將看到的快捷按鈕內容</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* 按鈕文字 */}
          <div>
            <Label className="text-sm font-medium">按鈕文字</Label>
            <Input value={cbLabel} onChange={e => setCbLabel(e.target.value)} placeholder="如：我對答案有病問" className="mt-1" />
          </div>
          {/* 輸入類型 */}
          <div>
            <Label className="text-sm font-medium">互動類型</Label>
            <Select value={cbInputType} onValueChange={v => setCbInputType(v as any)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="abcd">🗒 ABCD 選項 + 題號（學生選正確答案並輸入題號）</SelectItem>
                <SelectItem value="text">✏️ 文字輸入（學生自行填寫內容）</SelectItem>
                <SelectItem value="none">⚡ 直接發送（按下即直接送給 AI）</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {/* ABCD 說明文字 */}
          {cbInputType === 'abcd' && (
            <div>
              <Label className="text-sm font-medium">對話框說明文字</Label>
              <Input value={cbAbcdLabel} onChange={e => setCbAbcdLabel(e.target.value)} placeholder="請選擇正確答案並輸入題號" className="mt-1" />
            </div>
          )}
          {/* 文字輸入說明 */}
          {cbInputType === 'text' && (
            <div>
              <Label className="text-sm font-medium">輸入框說明文字</Label>
              <Input value={cbTextLabel} onChange={e => setCbTextLabel(e.target.value)} placeholder="請輸入您的問題" className="mt-1" />
            </div>
          )}
          {/* Prompt 模板 */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <Label className="text-sm font-medium">Prompt 模板</Label>
              <button
                type="button"
                className="text-xs text-indigo-600 hover:text-indigo-800 flex items-center gap-1 disabled:opacity-50"
                onClick={handleGeneratePrompt}
                disabled={!cbLabel || cbGenerating}
              >
                {cbGenerating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                AI 自動生成
              </button>
            </div>
            <Textarea
              value={cbPromptTemplate}
              onChange={e => setCbPromptTemplate(e.target.value)}
              placeholder={cbInputType === 'abcd' ? '如：請問第 {questionNum} 題答案為何是 {answer}？以及為何其他選項是錯的？' : cbInputType === 'text' ? '如：{userInput}' : '如：請整理這頁的重點內容'}
              className="text-sm min-h-[80px]"
            />
            {cbInputType === 'abcd' && (
              <p className="text-xs text-gray-400 mt-1">可用佔位符：<code>&#123;questionNum&#125;</code>（題號）、<code>&#123;answer&#125;</code>（正確答案）</p>
            )}
            {cbInputType === 'text' && (
              <p className="text-xs text-gray-400 mt-1">可用佔位符：<code>&#123;userInput&#125;</code>（學生輸入的文字）</p>
            )}
          </div>
          {/* 快取开關（只在直接發送類型顯示） */}
          {cbInputType === 'none' && (
            <div className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2">
              <div>
                <p className="text-sm font-medium text-indigo-800">💾 快取結果到資料庫</p>
                <p className="text-xs text-indigo-500 mt-0.5">開啟後，同一頁再次按下此按鈕時直接讀快取，不重複消耗 token。删除按鈕後快取仍保留。</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={cbEnableCache}
                onClick={() => setCbEnableCache(v => !v)}
                className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  cbEnableCache ? 'bg-indigo-600' : 'bg-gray-200'
                }`}
              >
                <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition-transform ${
                  cbEnableCache ? 'translate-x-4' : 'translate-x-0'
                }`} />
              </button>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setCustomBtnDialogOpen(false)}>取消</Button>
          <Button
            onClick={handleSaveCustomBtn}
            disabled={createCustomBtn.isPending || updateCustomBtn.isPending}
          >
            {(createCustomBtn.isPending || updateCustomBtn.isPending) ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
            {editingCustomBtn ? '更新' : '新增'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

// ===== 上傳新書本：多圖貼上辨識目錄大綱元件 =====
function TocImagePasteSection({
  tocImages, setTocImages, analyzingToc, setAnalyzingToc,
  tocAnalyzed, setTocAnalyzed, structureLevel, onOutlineReady
}: {
  tocImages: Array<{ dataUrl: string; mimeType: string }>;
  setTocImages: React.Dispatch<React.SetStateAction<Array<{ dataUrl: string; mimeType: string }>>>;
  analyzingToc: boolean;
  setAnalyzingToc: React.Dispatch<React.SetStateAction<boolean>>;
  tocAnalyzed: boolean;
  setTocAnalyzed: React.Dispatch<React.SetStateAction<boolean>>;
  structureLevel: 2 | 3 | 4 | 5;
  onOutlineReady: (chapters: any[]) => void;
}) {
  const analyzeFullOutline = trpc.smartBookAdmin.analyzeFullOutlineFromImages.useMutation();
  const [expanded, setExpanded] = React.useState(false);
  const [analyzeProgress, setAnalyzeProgress] = React.useState<{ current: number; total: number } | null>(null);

  // 監聽 Ctrl+V 貼圖（只在展開時有效）
  React.useEffect(() => {
    if (!expanded) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const mimeType = item.type;
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setTocImages(prev => [...prev, { dataUrl, mimeType }]);
            setTocAnalyzed(false);
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => {
              const dataUrl = ev.target?.result as string;
              setTocImages(prev => [...prev, { dataUrl, mimeType }]);
              setTocAnalyzed(false);
            };
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [expanded, setTocImages, setTocAnalyzed]);

  const handleAnalyze = async () => {
    if (tocImages.length === 0) return;
    setAnalyzingToc(true);
    setAnalyzeProgress({ current: 1, total: 1 });
    try {
      // 全部圖片一起送給 AI 辨識（AI 可看到完整目錄結構，辨識效果更好）
      const allChapters: any[] = [];
      const result = await analyzeFullOutline.mutateAsync({
        images: tocImages.map(img => ({ base64: img.dataUrl.split(',')[1] || '', mimeType: img.mimeType })),
        structureLevel,
      });
      if (result.chapters && result.chapters.length > 0) {
        allChapters.push(...result.chapters);
      }
      if (allChapters.length > 0) {
        // 將 AI 辨識結果轉換為 previewChapters 格式，重新編號
        const chapters = allChapters.map((ch: any, i: number) => ({
          chapterNumber: i + 1,
          title: ch.chapterTitle || `第${i + 1}章`,
          startPage: 0, // 待 PDF 書籤換算
          endPage: 0,   // 待 PDF 書籤換算
          sortOrder: i,
          bookPageLabel: ch.bookPageLabel || '',
          sections: (ch.sections || []).map((sec: any, si: number) => ({
            sectionNumber: si + 1,
            title: sec.title || `第${si + 1}節`,
            startPage: 0, // 待換算
            sortOrder: si,
            bookPageLabel: sec.bookPageLabel || '',
          })),
        }));
        setTocAnalyzed(true);
        onOutlineReady(chapters);
        toast.success(`✓ 辨識完成！共 ${chapters.length} 章，${chapters.reduce((acc: number, ch: any) => acc + (ch.sections?.length || 0), 0)} 節`);
      } else {
        toast.error('未辨識到章節資料，請確認截圖內容包含目錄資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzingToc(false);
      setAnalyzeProgress(null);
    }
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        type="button"
        className="w-full flex items-center justify-between px-3 py-2 bg-purple-50 hover:bg-purple-100 transition-colors text-left"
        onClick={() => setExpanded(v => !v)}
      >
        <div className="flex items-center gap-2">
          <span className="text-purple-700 font-medium text-sm">📷 貼上目錄截圖（可選）</span>
          {tocImages.length > 0 && (
            <span className="text-xs bg-purple-200 text-purple-800 px-1.5 py-0.5 rounded-full">{tocImages.length} 張</span>
          )}
          {tocAnalyzed && (
            <span className="text-xs bg-green-200 text-green-800 px-1.5 py-0.5 rounded-full">✓ 已辨識</span>
          )}
        </div>
        <span className="text-purple-500 text-xs">{expanded ? '▲ 收起' : '▼ 展開'}</span>
      </button>
      {expanded && (
        <div className="p-3 space-y-2 bg-white">
          <p className="text-xs text-gray-500">截圖目錄頁後按 <kbd className="bg-gray-100 px-1 rounded">Ctrl+V</kbd> 貼上，可貼多張。AI 辨識章節名稱和節，上傳 PDF 後自動換算實際頁碼。</p>
          {/* 截圖縮圖列表 */}
          {tocImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {tocImages.map((img, i) => (
                <div key={i} className="relative group">
                  <img src={img.dataUrl} alt={`目錄截圖 ${i + 1}`}
                    className="h-20 w-auto rounded border object-contain bg-gray-50" />
                  <button
                    onClick={() => { setTocImages(prev => prev.filter((_, j) => j !== i)); setTocAnalyzed(false); }}
                    className="absolute -top-1 -right-1 bg-red-500 text-white rounded-full w-4 h-4 text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >✕</button>
                  <span className="absolute bottom-0 left-0 right-0 text-center text-xs bg-black/50 text-white rounded-b">{i + 1}</span>
                </div>
              ))}
              <div
                className="h-20 w-16 border-2 border-dashed border-purple-300 rounded flex items-center justify-center text-purple-400 text-xs cursor-pointer hover:border-purple-500 hover:text-purple-600 transition-colors"
                title="繼續貼圖（Ctrl+V）"
              >
                +貼圖
              </div>
            </div>
          )}
          {tocImages.length === 0 && (
            <div className="border-2 border-dashed border-purple-200 rounded-lg py-6 text-center text-xs text-purple-400">
              截圖目錄頁後按 Ctrl+V 貼上
            </div>
          )}
          {tocImages.length > 0 && (
            <div className="flex gap-2">
              <Button
                size="sm" className="flex-1 bg-purple-600 hover:bg-purple-700 text-white"
                onClick={handleAnalyze} disabled={analyzingToc}
              >
                {analyzingToc
                  ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />{analyzeProgress ? `辨識第 ${analyzeProgress.current}/${analyzeProgress.total} 張...` : 'AI 辨識中...'}</>
                  : `✨ AI 辨識大綱（${tocImages.length} 張圖）`
                }
              </Button>
              <Button variant="ghost" size="sm" className="text-xs"
                onClick={() => { setTocImages([]); setTocAnalyzed(false); }}>
                清除
              </Button>
            </div>
          )}
          {tocAnalyzed && (
            <p className="text-xs text-green-600">✓ 大綱已辨識，上傳 PDF 後系統將自動配合書籤換算實際頁碼</p>
          )}
        </div>
      )}
    </div>
  );
}

// ===== 貼圖辨識章元件 =====
function ChapterImagePasteZone({
  onClose, onChapters
}: {
  onClose: () => void;
  onChapters: (chapters: any[]) => void;
}) {
  const [pastedImage, setPastedImage] = React.useState<string | null>(null);
  const [mimeType, setMimeType] = React.useState('image/png');
  const [analyzing, setAnalyzing] = React.useState(false);
  const analyzeImage = trpc.smartBookAdmin.analyzeOutlineImage.useMutation();

  React.useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          setMimeType(item.type);
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setPastedImage(dataUrl);
            setMimeType('image/jpeg');
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => setPastedImage(ev.target?.result as string);
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const handleAnalyze = async () => {
    if (!pastedImage) return;
    setAnalyzing(true);
    try {
      const base64 = pastedImage.split(',')[1] || '';
      // 用特別 prompt 辨識章
      const result = await analyzeImage.mutateAsync({
        imageBase64: base64,
        mimeType,
        chapterTitle: '__CHAPTERS__', // 特殊標記，讓後端知道要辨識章
      });
      if (result.sections && result.sections.length > 0) {
        // 將節資料轉換為章資料
        const chapters = result.sections.map((s: any, i: number) => ({
          chapterNumber: i + 1,
          title: s.title || `第${i + 1}章`,
          startPage: typeof s.startPage === 'number' ? s.startPage : 1,
          endPage: typeof s.startPage === 'number' ? s.startPage : 1,
          sortOrder: i,
          sections: [],
        }));
        onChapters(chapters);
      } else {
        toast.error('未辨識到章資料，請確認截圖內容包含目錄章資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="mt-2 border border-purple-200 bg-purple-50 rounded-lg px-3 py-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-purple-700 font-medium">📷 貼上目錄截圖（Ctrl+V）自動辨識章</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
      </div>
      {!pastedImage ? (
        <div className="border-2 border-dashed border-purple-300 rounded text-center py-3 text-xs text-purple-400">
          請截圖目錄頁（章的部分），然後按 Ctrl+V 貼上
        </div>
      ) : (
        <div className="space-y-1">
          <img src={pastedImage} alt="目錄截圖" className="max-h-32 rounded border object-contain w-full" />
          <div className="flex gap-1">
            <Button size="sm" className="flex-1 h-6 text-xs bg-purple-600 hover:bg-purple-700 text-white"
              onClick={handleAnalyze} disabled={analyzing}>
              {analyzing ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />辨識中...</> : '✨ AI 辨識章'}
            </Button>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setPastedImage(null)}>重貼</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== 貼圖辨識節元件 =====
function OutlineImagePasteZone({
  chapterTitle, chapterIdx, onClose, onSections
}: {
  chapterTitle: string;
  chapterIdx: number;
  onClose: () => void;
  onSections: (secs: any[]) => void;
}) {
  const [pastedImage, setPastedImage] = React.useState<string | null>(null);
  const [mimeType, setMimeType] = React.useState('image/png');
  const [analyzing, setAnalyzing] = React.useState(false);
  const zoneRef = React.useRef<HTMLDivElement>(null);
  const analyzeImage = trpc.smartBookAdmin.analyzeOutlineImage.useMutation();

  // 監聽貼上事件
  React.useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          setMimeType(item.type);
          compressImage(blob, 1920, 0.8).then((dataUrl) => {
            setPastedImage(dataUrl);
            setMimeType('image/jpeg');
          }).catch(() => {
            const reader = new FileReader();
            reader.onload = (ev) => setPastedImage(ev.target?.result as string);
            reader.readAsDataURL(blob);
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  const handleAnalyze = async () => {
    if (!pastedImage) return;
    setAnalyzing(true);
    try {
      // 取得 base64 部分（去掉 data:image/...;base64, 前置）
      const base64 = pastedImage.split(',')[1] || '';
      const result = await analyzeImage.mutateAsync({
        imageBase64: base64,
        mimeType,
        chapterTitle,
      });
      if (result.sections && result.sections.length > 0) {
        onSections(result.sections);
        toast.success(`辨識到 ${result.sections.length} 個節`);
      } else {
        toast.error('未辨識到節資料，請確認截圖內容包含目錄節資訊');
      }
    } catch (e: any) {
      toast.error('辨識失敗：' + (e?.message || '未知錯誤'));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div ref={zoneRef} className="border-t border-purple-200 bg-purple-50 px-3 py-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-purple-700 font-medium">📷 貼上目錄截圖（Ctrl+V）自動辨識節</span>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
      </div>
      {!pastedImage ? (
        <div className="border-2 border-dashed border-purple-300 rounded text-center py-3 text-xs text-purple-400">
          請截圖目錄頁，然後按 Ctrl+V 貼上
        </div>
      ) : (
        <div className="space-y-1">
          <img src={pastedImage} alt="目錄截圖" className="max-h-32 rounded border object-contain w-full" />
          <div className="flex gap-1">
            <Button size="sm" className="flex-1 h-6 text-xs bg-purple-600 hover:bg-purple-700 text-white"
              onClick={handleAnalyze} disabled={analyzing}>
              {analyzing ? <><Loader2 className="w-3 h-3 mr-1 animate-spin" />辨識中...</> : '✨ AI 辨識節'}
            </Button>
            <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={() => setPastedImage(null)}>重貼</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ===== 上傳書本對話框（含大綱預覽步驟）=====
type OutlineSection = {
  sectionNumber: number;
  title: string;
  startPage?: number;
  endPage?: number;
  sortOrder: number;
  bookPageLabel?: string;
  tocCode?: string;
};

type OutlineChapter = {
  chapterNumber: number;
  title: string;
  startPage: number;
  endPage: number;
  sortOrder: number;
  sections?: OutlineSection[];
  partTitle?: string; // 所屬篇名（三層結構用）或所屬部名（structureLevel=5 用）
  chapterTitle?: string; // 中間層章名（篇→章→節 結構中，手動填入的章標題）
  bookPageLabel?: string;
  tocCode?: string;
};

async function fileToBase64(file: File): Promise<{ base64: string; fileName: string }> {
  const isWordFile = file.name.toLowerCase().endsWith('.doc') || file.name.toLowerCase().endsWith('.docx');
  if (isWordFile) {
    const formData = new FormData();
    formData.append('file', file);
    const convRes = await fetch('/api/convert/word-to-pdf', { method: 'POST', body: formData, credentials: 'include' });
    if (!convRes.ok) {
      const err = await convRes.json().catch(() => ({ error: '轉換失敗' }));
      throw new Error(err.error || 'Word 轉 PDF 失敗');
    }
    const convData = await convRes.json();
    const pdfRes = await fetch(convData.pdfUrl);
    const pdfBlob = await pdfRes.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // dataURL format: "data:application/pdf;base64,XXXX"
        resolve(result.split(',')[1] || '');
      };
      reader.onerror = () => reject(new Error('FileReader 失敗'));
      reader.readAsDataURL(pdfBlob);
    });
    return { base64, fileName: convData.pdfFileName };
  }
  // 使用 FileReader 處理大型 PDF（避免 btoa + reduce 的堆疊溢位問題）
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // dataURL format: "data:application/pdf;base64,XXXX"
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = () => reject(new Error('FileReader 失敗'));
    reader.readAsDataURL(file);
  });
  return { base64, fileName: file.name };
}

function UploadBookDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [confirmPdfOnlyUpload, setConfirmPdfOnlyUpload] = useState(false);
  const [cachedPdfBase64, setCachedPdfBase64] = useState('');
  const [cachedFileName, setCachedFileName] = useState('');
  // 新流程：S3 URL 快取（取代 base64 傳輸，解決 Cloud Run 超時問題）
  const [cachedPdfUrl, setCachedPdfUrl] = useState('');
  const [cachedTempKey, setCachedTempKey] = useState(''); // S3 key（包含完整路徑，如 smart-books/temp/xxx.pdf）
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [previewChapters, setPreviewChapters] = useState<OutlineChapter[]>([]);
  const [previewTotalPages, setPreviewTotalPages] = useState(0);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState(0);
  const [editEnd, setEditEnd] = useState(0);
  // 節編輯狀態：[chapterIdx, sectionIdx]
  const [editingSec, setEditingSec] = useState<[number, number] | null>(null);
  const [editSecTitle, setEditSecTitle] = useState('');
  const [editSecStart, setEditSecStart] = useState(0);
  const [editSecEnd, setEditSecEnd] = useState(0);
  // 快速產生節：每個章節的輸入數字 Map
  const [quickSecCount, setQuickSecCount] = useState<Record<number, string>>({});
  // 貼圖辨識章的顯示狀態
  const [showChapterPaste, setShowChapterPaste] = useState(false);

  const [autoProcess, setAutoProcess] = useState(false); // 固定為分階段確認流程，不再使用全自動跳過確認
  // 非同步 Job 模式（繞過 Cloud Run 180s timeout）
  const [previewJobId, setPreviewJobId] = useState<string | null>(null);
  const [structureLevel, setStructureLevel] = useState<2|3|4|5>(2); // 書本結構層級：2=章→節, 3=篇→章→節, 4=部→篇→章→節, 5=部→主題→題型
  const [autoDifficulty, setAutoDifficulty] = useState<'easy'|'medium'|'hard'|'mixed'>('mixed');
  const [autoBookId, setAutoBookId] = useState<number | null>(null);
  // 確認大綱後自動處理選項
  const [confirmAndAutoProcess, setConfirmAndAutoProcess] = useState(false);
  const [confirmDifficulty, setConfirmDifficulty] = useState<'easy'|'medium'|'hard'|'mixed'>(() => (localStorage.getItem('batchDifficulty') as any) || 'mixed');
  const [confirmQuestionsPerChapter, setConfirmQuestionsPerChapter] = useState<number>(() => parseInt(localStorage.getItem('batchQuestionsPerChapter') || '5', 10));
  const [pendingAutoBookId, setPendingAutoBookId] = useState<number | null>(null);
  // 解題書模式：父層標記 state（Set of chapter indices that are parent/主題 level）
  const [parentMarkers, setParentMarkers] = useState<Set<number>>(new Set());

  // 自動偵測同格式的標題（如「主題X」、「篇X」、「第X章」等）
  const detectSameFormatPattern = (title: string): RegExp | null => {
    // 主題X 格式
    if (/^主題\s*\d+/.test(title)) return /^主題\s*\d+/;
    // 篇X 格式
    if (/^第[一二三四五六七八九十百\d]+篇/.test(title)) return /^第[一二三四五六七八九十百\d]+篇/;
    // 部X 格式
    if (/^第[一二三四五六七八九十百\d]+部/.test(title)) return /^第[一二三四五六七八九十百\d]+部/;
    // 第X部分 格式
    if (/^第[一二三四五六七八九十百\d]+部分/.test(title)) return /^第[一二三四五六七八九十百\d]+部分/;
    // 第X章 格式
    if (/^第[一二三四五六七八九十百\d]+章/.test(title)) return /^第[一二三四五六七八九十百\d]+章/;
    // 數字.X 格式（如「1. 刑法ABC」）
    if (/^\d+\.\s/.test(title)) return /^\d+\.\s/;
    return null;
  };

  const toggleParentMarker = (idx: number) => {
    const title = previewChapters[idx]?.title || '';
    const pattern = detectSameFormatPattern(title);
    setParentMarkers(prev => {
      const next = new Set(prev);
      if (next.has(idx)) {
        // 取消勾選：只取消這一個
        next.delete(idx);
      } else {
        // 勾選：自動偵測同格式的所有項目一起勾選
        next.add(idx);
        if (pattern) {
          previewChapters.forEach((ch, i) => {
            if (pattern.test(ch.title || '')) next.add(i);
          });
        }
      }
      return next;
    });
  };

  // AI 視覺辨識相關 state
  const [useVisualDetect, setUseVisualDetect] = useState(false);
  const [visualScanStart, setVisualScanStart] = useState(1);
  const [visualScanEnd, setVisualScanEnd] = useState(20);
  // 目錄截圖（多張）：用戶 Ctrl+V 貼上，AI 辨識完整大綱
  const [tocImages, setTocImages] = React.useState<Array<{ dataUrl: string; mimeType: string }>>([]);
  const [analyzingToc, setAnalyzingToc] = React.useState(false);
  const [tocAnalyzed, setTocAnalyzed] = React.useState(false);

  const uploadAndAutoProcess = trpc.smartBookAdmin.uploadAndAutoProcess.useMutation({
    onSuccess: (data) => {
      setAutoBookId(data.bookId);
      utils.smartBookAdmin.list.invalidate();
      toast.success('已開始全自動處理！請稍候，可在書本列表查看進度');
      handleClose();
    },
    onError: (err) => toast.error('全自動處理失敗：' + err.message),
  });

  // AI 視覺辨識：直接呼叫 analyzeFullOutlineFromImages
  const analyzeFullOutlineForVisual = trpc.smartBookAdmin.analyzeFullOutlineFromImages.useMutation();

  // 非同步 Job：啟動大綱分析
  const startPreviewJobMutation = trpc.smartBookAdmin.startPreviewJob.useMutation({
    onError: (err) => {
      toast.error('啟動分析失敗：' + err.message);
      setConverting(false);
      setUploadProgress('');
    },
  });
  // 非同步 Job：輪詢狀態（每 3 秒，直到完成或失敗）
  const previewJobStatus = trpc.smartBookAdmin.getPreviewJobStatus.useQuery(
    { jobId: previewJobId ?? '' },
    {
      enabled: !!previewJobId,
      refetchInterval: (query) => {
        const d = query.state.data;
        if (!d) return 3000;
        if (d.status === 'done' || d.status === 'error') return false;
        return 3000;
      },
    }
  );
  // 監聽 job 狀態變化
  React.useEffect(() => {
    if (!previewJobStatus.data) return;
    const d = previewJobStatus.data;
    if (d.status === 'running') {
      setUploadProgress((d as any).progress || 'AI 分析中...');
    } else if (d.status === 'done') {
      const result = (d as any).result;
      setPreviewJobId(null);
      setConverting(false);
      setUploadProgress('');
      if (result) {
        setPreviewTotalPages(result.totalPages);
        if (result.chapters && result.chapters.length > 0) {
          // 如果已有貼圖辨識的大綱（tocAnalyzed=true），用書籤頁碼更新貼圖辨識的章名，保留貼圖辨識的完整章名
          setPreviewChapters(prev => {
            const bookmarkChapters = result.chapters as any[];
            if (tocAnalyzed && prev.length > 0) {
              // 已有貼圖辨識結果：將書籤頁碼對戠到貼圖辨識的章（依章號順序對戠）
              return prev.map((ch, i) => {
                const bm = bookmarkChapters[i];
                if (bm) {
                  // 如果書籤結果有節頁碼，用書籤節頁碼更新貼圖辨識的節名稱
                  let mergedSections = ch.sections;
                  if (bm.sections && bm.sections.length > 0 && ch.sections && ch.sections.length > 0) {
                    // 依節號順序對戠：保留貼圖辨識的節名，用書籤的頁碼
                    mergedSections = ch.sections.map((sec, si) => {
                      const bmSec = bm.sections[si];
                      if (bmSec) {
                        return {
                          ...sec,
                          startPage: bmSec.startPage ?? sec.startPage,
                          endPage: bmSec.endPage ?? sec.endPage,
                          // 保留貼圖辨識的節名，不覆蓋
                        };
                      }
                      return sec;
                    });
                  } else if (bm.sections && bm.sections.length > 0 && (!ch.sections || ch.sections.length === 0)) {
                    // 貼圖辨識沒有節，用書籤的節
                    mergedSections = bm.sections;
                  }
                  return {
                    ...ch,
                    startPage: bm.startPage ?? ch.startPage,
                    endPage: bm.endPage ?? ch.endPage,
                    sections: mergedSections,
                    // 保留貼圖辨識的完整章名，不覆蓋
                  };
                }
                return ch;
              });
            }
            // 沒有貼圖辨識，直接用書籤結果（正規化 chapterTitle → title）
            return bookmarkChapters.map((ch: any, i: number) => ({
              ...ch,
              title: ch.title || ch.chapterTitle || `第${i + 1}章`,
              sortOrder: i,
              sections: (ch.sections || []).map((sec: any, si: number) => ({
                ...sec,
                sectionNumber: sec.sectionNumber ?? si + 1,
                title: sec.title || `第${si + 1}節`,
                startPage: sec.startPage ?? 0,
                endPage: sec.endPage ?? 0,
                sortOrder: sec.sortOrder ?? si,
              })),
            }));
          });
          if (result.tocFound === false && result.chapters.length === 0) {
            toast.error('AI 視覺辨識未找到目錄，請調整揃描頁碼範圍後重試');
            return;
          }
          if (result.tocFound !== undefined) {
            toast.success(`AI 視覺辨識完成！共辨識到 ${result.chapters.length} 個章節`);
          }
          setStep('preview');
        } else {
          toast.error('未偵測到章節結構，請嘗試調整層級設定');
        }
      }
    } else if (d.status === 'error') {
      setPreviewJobId(null);
      setConverting(false);
      setUploadProgress('');
      toast.error('大綱偵測失敗：' + ((d as any).error || '未知錯誤'));
    }
  }, [previewJobStatus.data, tocAnalyzed]);

  const previewOutline = trpc.smartBookAdmin.previewOutline.useMutation({
    onSuccess: (data) => {
      setPreviewTotalPages(data.totalPages);
      setPreviewChapters(data.chapters.map((ch, i) => ({ ...ch, sortOrder: i })));
      setStep('preview');
    },
    onError: (err) => toast.error('大綱偵測失敗：' + err.message),
  });
  const visualDetectOutline = trpc.smartBookAdmin.visualDetectOutline.useMutation({
    onSuccess: (data) => {
      setPreviewTotalPages(data.totalPages);
      if (!data.tocFound || data.chapters.length === 0) {
        toast.error('AI 視覺辨識未找到目錄，請調整掃描頁碼範圍後重試');
        return;
      }
      setPreviewChapters(data.chapters.map((ch, i) => ({ ...ch, sortOrder: i })));
      toast.success(`AI 視覺辨識完成！共辨識到 ${data.chapters.length} 個章節`);
      setStep('preview');
    },
    onError: (err) => toast.error('AI 視覺辨識失敗：' + err.message),
  });
  const batchProcessAfterConfirm = trpc.smartBookAdmin.batchProcessBook.useMutation({
    onSuccess: () => toast.info('已開始全自動處理！請進入書本詳情頁查看進度'),
    onError: (err) => toast.error('自動處理啟動失敗：' + err.message),
  });
  const uploadTempPdf = trpc.smartBookAdmin.uploadTempPdf.useMutation();

  const uploadWithOutline = trpc.smartBookAdmin.uploadWithOutline.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      if (confirmAndAutoProcess && data.bookId) {
        // 建立書本後，記錄 bookId，等待文字提取完成再觸發全自動處理
        setPendingAutoBookId(data.bookId);
        toast.success('書本建立成功！章節已建立，可在後台點「重新處理」提取全文後開始全自動處理...');
      } else {
        toast.success('書本建立成功！可在後台點「重新處理」提取全文。');
      }
      handleClose();
    },
    onError: (err) => toast.error('建立失敗：' + err.message),
  });

  // 中間層相關 state
  const createPdfBookWithoutAi = trpc.smartBookAdmin.createPdfBookWithoutAi.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.list.invalidate();
      toast.success('已建立 PDF 書本，未執行 AI 偵測；請進入書本管理匯入本地 JSON。');
      handleClose();
    },
    onError: (err) => toast.error('建立書本失敗：' + err.message),
    onSettled: () => {
      setConverting(false);
      setUploadProgress('');
    },
  });

  const [showAddChapterLayer, setShowAddChapterLayer] = useState(false);
  const [chapterLayerName, setChapterLayerName] = useState('章');
  const [hasChapterLayer, setHasChapterLayer] = useState(false);

  const handleClose = () => {
    setStep('form');
    setTitle(''); setAuthor(''); setDescription('');
    setPdfFile(null); setCoverFile(null);
    setCachedPdfBase64(''); setCachedFileName('');
    setCachedPdfUrl(''); setCachedTempKey(''); setUploadProgress('');
    setPreviewChapters([]); setPreviewTotalPages(0);
    setEditingIdx(null);
    setConfirmPdfOnlyUpload(false);
    setTocImages([]); setAnalyzingToc(false); setTocAnalyzed(false);
    setParentMarkers(new Set());
    setHasChapterLayer(false);
    setChapterLayerName('章');
    onClose();
  };

  const handleCreatePdfOnlyBook = async () => {
    if (!pdfFile || !title.trim()) {
      toast.error('請先選 PDF 並輸入書名');
      return;
    }
    if (!pdfFile.name.toLowerCase().endsWith('.pdf')) {
      toast.error('略過 AI 偵測模式請選 PDF 檔');
      return;
    }

    setConverting(true);
    setUploadProgress('正在上傳 PDF...');
    try {
      const formData = new FormData();
      formData.append('file', pdfFile, pdfFile.name);
      const uploadRes = await fetch('/api/upload-smart-book-pdf', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({ error: '上傳失敗' }));
        throw new Error(errData.error || '上傳 PDF 失敗');
      }

      const tempResult = await uploadRes.json() as { pdfUrl: string; tempKey: string; fileName: string; totalPages?: number };
      let coverBase64: string | undefined;
      let coverFileName: string | undefined;
      if (coverFile) {
        const buf = await coverFile.arrayBuffer();
        coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
        coverFileName = coverFile.name;
      }

      setUploadProgress('正在建立書本...');
      createPdfBookWithoutAi.mutate({
        title: title.trim(),
        author,
        description,
        pdfUrl: tempResult.pdfUrl,
        tempKey: tempResult.tempKey,
        fileName: tempResult.fileName,
        totalPages: tempResult.totalPages,
        coverBase64,
        coverFileName,
      });
    } catch (err: any) {
      toast.error('建立書本失敗：' + (err?.message || '未知錯誤'));
      setConverting(false);
      setUploadProgress('');
    }
  };

  const handlePreview = async () => {
    if (!pdfFile || !title) return;
    setConverting(true);
    try {
      // 分階段確認流程：先用 multipart/form-data 上傳 PDF 到 S3
      // 繞過 Cloud Run 32MB JSON body 限制（base64 會膨脹33%，16MB PDF = 22MB JSON）
      setUploadProgress('正在上傳 PDF...');

      // 如果是 Word 檔，先轉換為 PDF
      let uploadFile: File = pdfFile;
      let fileName = pdfFile.name;
      const isWordFile = pdfFile.name.toLowerCase().endsWith('.doc') || pdfFile.name.toLowerCase().endsWith('.docx');
      if (isWordFile) {
        const wordFormData = new FormData();
        wordFormData.append('file', pdfFile);
        const convRes = await fetch('/api/convert/word-to-pdf', { method: 'POST', body: wordFormData, credentials: 'include' });
        if (!convRes.ok) {
          const err = await convRes.json().catch(() => ({ error: 'Word 轉換失敗' }));
          throw new Error(err.error || 'Word 轉 PDF 失敗');
        }
        const convData = await convRes.json();
        const pdfRes = await fetch(convData.pdfUrl);
        const pdfBlob = await pdfRes.blob();
        uploadFile = new File([pdfBlob], convData.pdfFileName, { type: 'application/pdf' });
        fileName = convData.pdfFileName;
      }

      // 用 multipart/form-data 上傳 PDF（不需要 base64 編碼）
      const formData = new FormData();
      formData.append('file', uploadFile, fileName);
      const uploadRes = await fetch('/api/upload-smart-book-pdf', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!uploadRes.ok) {
        const errData = await uploadRes.json().catch(() => ({ error: '上傳失敗' }));
        throw new Error(errData.error || '上傳 PDF 失敗');
      }
      const tempResult = await uploadRes.json() as { pdfUrl: string; tempKey: string; fileName: string };
      setCachedPdfUrl(tempResult.pdfUrl);
      setCachedTempKey(tempResult.tempKey); // 保存完整 S3 key（包含 smart-books/temp/ 前綴）
      setCachedPdfBase64('');
      setCachedFileName(tempResult.fileName);

      if (useVisualDetect) {
        // === AI 視覺辨識模式：前端自動用 pdfjs-dist 渲染目錄頁為圖片 ===
        setUploadProgress(`正在渲染 PDF 目錄頁（第 ${visualScanStart}-${visualScanEnd} 頁）...`);
        try {
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
          const arrayBuffer = await uploadFile.arrayBuffer();
          const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const totalPdfPages = pdf.numPages;
          const startP = Math.max(1, visualScanStart);
          const endP = Math.min(totalPdfPages, visualScanEnd);
          const renderedImages: Array<{ base64: string; mimeType: string }> = [];
          for (let pageNum = startP; pageNum <= endP; pageNum++) {
            setUploadProgress(`渲染目錄頁 ${pageNum}/${endP}...`);
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d')!;
            await page.render({ canvasContext: ctx, viewport }).promise;
            const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
            renderedImages.push({ base64: dataUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
          }
          setUploadProgress(`AI 視覺辨識中（共 ${renderedImages.length} 頁圖）...`);
          const result = await analyzeFullOutlineForVisual.mutateAsync({
            images: renderedImages,
            structureLevel,
          });
          setConverting(false);
          setUploadProgress('');
          if (result.chapters && result.chapters.length > 0) {
            setPreviewTotalPages(result.totalPages || totalPdfPages);
            // structureLevel=5：過濾掉「第N部分」標題行和前言類文字（版序、know how 等）
            const isExerciseBookMode = structureLevel === 5;
            const isBuTitle = (t: string) => /^第\d+部分/.test(t.trim());
            const isNonContent = (t: string) => /版序|版本序|know\s*how|使用本書|前言|序言|目錄|凡例|出版|編者|作者序/i.test(t.trim());
            // 解題書模式：對題型標題截掉括號內的考題來源（如「105政大轉學考第1題」）
            const trimExamSource = (t: string): string => {
              if (!isExerciseBookMode) return t;
              // 題型行：截掉第N.M 標題名稱後的第一個括號（包含括號內容）
              // 例：「題型1.1 刑法的體系架構（105政大轉學考第1題）」 → 「題型1.1 刑法的體系架構」
              return t
                .replace(/（.*$/, '')   // 截掉全形左括號後的所有內容
                .replace(/\(.*$/, '')    // 截掉半形左括號後的所有內容
                .replace(/·{3,}.*$/, '') // 截掉點點點後的頁碼
                .trim();
            };
            const filteredChapters = isExerciseBookMode
              ? result.chapters.filter((ch: any) => {
                  const t = (ch.chapterTitle || ch.title || '').trim();
                  return !isBuTitle(t) && !isNonContent(t);
                }).map((ch: any) => ({
                  ...ch,
                  chapterTitle: trimExamSource(ch.chapterTitle || ch.title || ''),
                }))
              : result.chapters;
            setPreviewChapters(filteredChapters.map((ch: any, i: number) => ({
              ...ch,
              // 正規化：AI 辨識回傳 chapterTitle，需轉換為 title
              title: ch.title || ch.chapterTitle || `第${i + 1}章`,
              sortOrder: i,
              sections: (ch.sections || []).map((sec: any, si: number) => ({
                ...sec,
                sectionNumber: sec.sectionNumber ?? si + 1,
                title: sec.title || `第${si + 1}節`,
                startPage: sec.startPage ?? 0,
                endPage: sec.endPage ?? 0,
                sortOrder: sec.sortOrder ?? si,
              })),
            })));
            setTocAnalyzed(true);
            toast.success(`AI 視覺辨識完成！共辨識到 ${filteredChapters.length} 個章節`);
            setStep('preview');
          } else {
            toast.error('AI 視覺辨識未找到目錄，請調整描揃頁碼範圍後重試');
          }
          return;
        } catch (vErr: any) {
          console.error('[visualDetect] 視覺辨識失敗:', vErr);
          toast.error('AI 視覺辨識失敗：' + vErr.message);
          setConverting(false);
          setUploadProgress('');
          return;
        }
      }

      setUploadProgress('PDF 上傳完成，正在啟動 AI 分析...');
      // 啟動非同步 Job（繞過 Cloud Run 180s timeout）
      const jobRes = await startPreviewJobMutation.mutateAsync({
        pdfUrl: tempResult.pdfUrl,
        fileName: tempResult.fileName,
        structureLevel,
        useVisual: false,
        scanStartPage: visualScanStart,
        scanEndPage: visualScanEnd,
      });
      setPreviewJobId(jobRes.jobId);
      setUploadProgress('AI 分析中，請稍候...');
    } catch (err: any) {
      toast.error('上傳失敗：' + err.message);
      setUploadProgress('');
      setConverting(false);
    }
    // converting 會在 job polling 完成後才設為 false
  };

  // 自動對應篇：根據章名中的「第一章」重複出現判斷篇的範圍
  const autoAssignParts = () => {
    if (!existingParts.length) {
      toast.error('請先建立篇（在上方篇管理區新增篇）');
      return;
    }
    // 偵測「第一章」模式（包含中文數字和阿拉伯數字）
    const firstChapterPattern = /^第[一1]章/;
    let currentPartIdx = 0;
    let partSwitchCount = -1;
    const updated = previewChapters.map((ch) => {
      const chTitle = ch.chapterTitle || ch.title || '';
      if (firstChapterPattern.test(chTitle)) {
        partSwitchCount++;
        currentPartIdx = partSwitchCount;
      }
      const assignedPart = existingParts[Math.min(currentPartIdx, existingParts.length - 1)];
      return { ...ch, partTitle: assignedPart };
    });
    setPreviewChapters(updated);
    toast.success('已自動對應篇！請檢查是否正確');
  };

  const handleConfirm = async () => {
    let coverBase64: string | undefined;
    let coverFileName: string | undefined;
    if (coverFile) {
      const buf = await coverFile.arrayBuffer();
      coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
      coverFileName = coverFile.name;
    }
    if (!title.trim()) {
      toast.error('請先輸入書名');
      return;
    }

    // 解題書模式：如果有 parentMarkers，將平鋪項目重組為父層（主題）+ 子層（題型）
    let chaptersToProcess = previewChapters;
    if (structureLevel === 5 && parentMarkers.size > 0) {
      const restructured: OutlineChapter[] = [];
      let currentParent: OutlineChapter | null = null;
      previewChapters.forEach((ch, idx) => {
        if (parentMarkers.has(idx)) {
          // 這個是父層（主題）
          currentParent = { ...ch, sections: [] };
          restructured.push(currentParent);
        } else {
          // 這個是子層（題型）
          if (currentParent) {
            const sec: OutlineSection = {
              sectionNumber: (currentParent.sections?.length ?? 0) + 1,
              title: ch.title,
              startPage: ch.startPage ?? 0,
              endPage: ch.endPage ?? 0,
              sortOrder: currentParent.sections?.length ?? 0,
            };
            currentParent.sections = [...(currentParent.sections || []), sec];
          } else {
            // 沒有父層就直接加入
            restructured.push(ch);
          }
        }
      });
      chaptersToProcess = restructured.map((ch, ci) => ({ ...ch, chapterNumber: ci + 1, sortOrder: ci }));
    }

    // 自動証全章節的所有必要欄位
    const normalizedChapters = chaptersToProcess.map((ch, ci) => ({
      chapterNumber: ch.chapterNumber ?? ci + 1,
      title: ch.title || `第${ci + 1}章`,
      startPage: ch.startPage ?? 0,
      endPage: ch.endPage ?? 0,
      sortOrder: ch.sortOrder ?? ci,
      ...(ch.partTitle != null ? { partTitle: ch.partTitle } : {}),
      ...(ch.chapterTitle != null ? { chapterTitle: ch.chapterTitle } : {}),
      // bookPageLabel（如 10-1）即是章的 tocCode，若 tocCode 未設定則用 bookPageLabel
      ...(ch.tocCode != null ? { tocCode: ch.tocCode } : (ch.bookPageLabel ? { tocCode: ch.bookPageLabel } : {})),
      sections: (ch.sections || []).map((sec, si) => ({
        sectionNumber: sec.sectionNumber ?? si + 1,
        title: sec.title || `第${si + 1}節`,
        startPage: sec.startPage ?? 0,
        endPage: sec.endPage ?? 0,
        sortOrder: sec.sortOrder ?? si,
        ...(sec.bookPageLabel != null ? { bookPageLabel: sec.bookPageLabel } : {}),
        // bookPageLabel（如 10-2）即是 tocCode，若 tocCode 未設定則用 bookPageLabel
        ...(sec.tocCode != null ? { tocCode: sec.tocCode } : (sec.bookPageLabel ? { tocCode: sec.bookPageLabel } : {})),
      })),
    }));

    uploadWithOutline.mutate({
      title: title.trim(), author, description,
      // 優先使用 S3 URL（新流程），fallback 到 base64（舊流程向後相容）
      ...(cachedPdfUrl ? { pdfUrl: cachedPdfUrl } : { pdfBase64: cachedPdfBase64 }),
      fileName: cachedFileName,
      // 使用完整的 S3 key（包含 smart-books/temp/ 前綴），避免只取檔名導致 storageGet 找不到檔案
      ...(cachedPdfUrl ? { tempKey: cachedTempKey || cachedPdfUrl.split('/').pop()?.split('?')[0] } : {}),
      totalPages: previewTotalPages || undefined, // 前端已知的總頁數
      coverBase64, coverFileName,
      structureLevel: structureLevel as 2 | 3 | 4 | 5,
      chapters: normalizedChapters,
    });
  };

  const saveEdit = () => {
    if (editingIdx === null) return;
    setPreviewChapters(prev => prev.map((ch, i) => i === editingIdx ? { ...ch, title: editTitle, startPage: editStart, endPage: editEnd } : ch));
    setEditingIdx(null);
  };

  const saveSecEdit = () => {
    if (!editingSec) return;
    const [ci, si] = editingSec;
    setPreviewChapters(prev => prev.map((ch, i) => {
      if (i !== ci) return ch;
      const newSections = (ch.sections || []).map((sec, j) =>
        j === si ? { ...sec, title: editSecTitle, startPage: editSecStart, endPage: editSecEnd } : sec
      );
      return { ...ch, sections: newSections };
    }));
    setEditingSec(null);
  };

  const addChapter = () => {
    const lastEnd = previewChapters.length > 0 ? previewChapters[previewChapters.length - 1].endPage : 0;
    const hasParts = previewChapters.some(ch => ch.partTitle);
    const lastPartTitle = hasParts ? (previewChapters[previewChapters.length - 1]?.partTitle || undefined) : undefined;
    setPreviewChapters(prev => [...prev, {
      chapterNumber: prev.length + 1,
      title: `第${prev.length + 1}章`,
      startPage: lastEnd + 1,
      endPage: previewTotalPages,
      sortOrder: prev.length,
      partTitle: lastPartTitle,
    }]);
  };

  // 篇管理：先建立篇，再勾選章節歸屬
  const [editPartIdx, setEditPartIdx] = useState<string | null>(null); // 當前正在編輯的篇名（string）
  const [editPartTitle, setEditPartTitle] = useState('');
  // 篇列表（獨立 state，讓新增篇能持久存在）
  const [parts, setParts] = useState<string[]>([]);
  // 新增篇的 state
  const [showAddPart, setShowAddPart] = useState(false);
  const [newPartName, setNewPartName] = useState('');
  // OCR 相關 state（截圖貼上篇名）
  const [ocrEditImage, setOcrEditImage] = useState<string | null>(null); // 待編輯的截圖 data URL
  const [ocrTargetField, setOcrTargetField] = useState<'newPart' | string | null>(null); // 目標欄位
  const ocrMutation = trpc.smartBookMarkdown.ocrImage.useMutation();

  const savePartTitle = (idx: number) => {
    setPreviewChapters(prev => prev.map((ch, i) => i === idx ? { ...ch, partTitle: editPartTitle.trim() || undefined } : ch));
    setEditPartIdx(null);
  };

  // 從剪貼簿讀取圖片並觸發 OCR 流程
  const handlePartNamePaste = (e: React.ClipboardEvent<HTMLInputElement>, targetField: 'newPart' | string) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        e.preventDefault();
        const blob = items[i].getAsFile();
        if (!blob) return;
        compressImage(blob, 1920, 0.8).then((dataUrl) => {
          setOcrEditImage(dataUrl);
          setOcrTargetField(targetField);
        }).catch(() => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            setOcrEditImage(ev.target?.result as string);
            setOcrTargetField(targetField);
          };
          reader.readAsDataURL(blob);
        });
        return;
      }
    }
  };

  // OCR 完成後填入篇名
  const handleOcrConfirm = async (editedImageDataUrl: string) => {
    setOcrEditImage(null);
    try {
      const result = await ocrMutation.mutateAsync({ base64Image: editedImageDataUrl });
      const text = result.text.trim();
      if (ocrTargetField === 'newPart') {
        setNewPartName(text);
      } else if (ocrTargetField) {
        setEditPartTitle(text);
      }
    } catch {
      toast.error('OCR 識別失敗，請手動輸入');
    }
    setOcrTargetField(null);
  };

  // 取得所有已有的篇名列表（合併 parts state + previewChapters 的 partTitle）
  const existingParts = Array.from(new Set([
    ...parts,
    ...previewChapters.map(ch => ch.partTitle).filter(Boolean) as string[]
  ]));

  const removeChapter = (idx: number) => {
    setPreviewChapters(prev => prev.filter((_, i) => i !== idx).map((ch, i) => ({ ...ch, chapterNumber: i + 1, sortOrder: i })));
  };
  const moveChapter = (idx: number, dir: -1 | 1) => {
    setPreviewChapters(prev => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next.map((ch, i) => ({ ...ch, chapterNumber: i + 1, sortOrder: i }));
    });
  };

  const isLoading = converting || previewOutline.isPending || visualDetectOutline.isPending || startPreviewJobMutation.isPending || createPdfBookWithoutAi.isPending || !!previewJobId; // uploadTempPdf 已改用 /api/upload-smart-book-pdf REST endpoint；previewJobId 表示非同步 job 進行中

  // 輪詢書本狀態，等待文字提取完成後自動觸發 batchProcessBook
  const pendingBookQuery = trpc.smartBookAdmin.getById.useQuery(
    { id: pendingAutoBookId! },
    {
      enabled: !!pendingAutoBookId,
      refetchInterval: (query) => {
        const status = query.state.data?.book?.processingStatus;
        return (status === 'processing' || status === 'pending') ? 5000 : false;
      },
    }
  );
  useEffect(() => {
    if (!pendingAutoBookId) return;
    const status = pendingBookQuery.data?.book?.processingStatus;
    if (status === 'ready') {
      batchProcessAfterConfirm.mutate({
        bookId: pendingAutoBookId,
        difficulty: confirmDifficulty,
        questionsPerChapter: confirmQuestionsPerChapter,
      });
      setPendingAutoBookId(null);
    } else if (status === 'failed') {
      toast.error('文字提取失敗，無法自動處理');
      setPendingAutoBookId(null);
    }
  }, [pendingBookQuery.data?.book?.processingStatus, pendingAutoBookId]);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className={step === 'preview' ? 'max-w-2xl w-[calc(100vw-2rem)] max-h-[90vh] flex flex-col overflow-hidden' : 'max-w-lg max-h-[90vh] flex flex-col overflow-hidden'}>
        <DialogHeader>
          <DialogTitle>
            {step === 'form' ? '上傳新書本' : `確認大綱—「${title}」（共 ${previewTotalPages} 頁）`}
          </DialogTitle>
        </DialogHeader>

        {step === 'form' && (
          <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
            <div>
              <Label className="text-sm">書名 *</Label>
              <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">作者</Label>
              <Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="輸入作者" className="mt-1" />
            </div>
            <div>
              <Label className="text-sm">簡介</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="書本簡介..." className="mt-1 text-sm" rows={2} />
            </div>
            <div>
              <Label className="text-sm">PDF / Word 檔案 *</Label>
              <div className="mt-1 border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
                onClick={() => document.getElementById('pdf-upload-single')?.click()}>
                {pdfFile ? (
                  <div className="flex items-center justify-center gap-2 text-sm text-gray-700">
                    <FileText className="w-5 h-5 text-blue-500" />
                    <span>{pdfFile.name}</span>
                    <span className="text-gray-400">({(pdfFile.size / 1024 / 1024).toFixed(1)} MB)</span>
                  </div>
                ) : (
                  <div className="text-gray-400 text-sm">
                    <Upload className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p>點擊選擇 PDF 或 Word 檔案</p>
                    <p className="text-xs mt-1">.pdf / .doc / .docx，Word 會自動轉換為 PDF</p>
                  </div>
                )}
              </div>
              <input id="pdf-upload-single" type="file" accept=".pdf,.doc,.docx" className="hidden"
                onChange={e => setPdfFile(e.target.files?.[0] || null)} />
            </div>
            {/* 目錄截圖貼上區域 */}
            <TocImagePasteSection
              tocImages={tocImages}
              setTocImages={setTocImages}
              analyzingToc={analyzingToc}
              setAnalyzingToc={setAnalyzingToc}
              tocAnalyzed={tocAnalyzed}
              setTocAnalyzed={setTocAnalyzed}
              structureLevel={structureLevel}
              onOutlineReady={(chapters) => {
                // 自動從 chapters 的 partTitle 建立篇列表
                const detectedParts: string[] = [];
                for (const ch of chapters) {
                  const pt = (ch as any).partTitle;
                  if (pt && !detectedParts.includes(pt)) detectedParts.push(pt);
                }
                if (detectedParts.length > 0) setParts(detectedParts);

                // 如果 PDF 已上傳（cachedPdfUrl 有值），只更新章名，保留書籤頁碼
                setPreviewChapters(prev => {
                  if (cachedPdfUrl && prev.length > 0) {
                    // PDF 已上傳：只更新章名和節名，保留書籤頁碼
                    return prev.map((ch, i) => {
                      const toc = chapters[i];
                      if (!toc) return ch;
                      return {
                        ...ch,
                        title: toc.title || ch.title,
                        sections: ch.sections && ch.sections.length > 0
                          ? ch.sections.map((sec, si) => {
                              const tocSec = toc.sections?.[si];
                              return tocSec ? { ...sec, title: tocSec.title || sec.title } : sec;
                            })
                          : toc.sections || ch.sections,
                      };
                    });
                  }
                  // PDF 尚未上傳：直接用辨識結果
                  return chapters;
                });

                if (cachedPdfUrl) {
                  toast.success(`✓ 已用貼圖辨識更新章名！共 ${chapters.length} 章`);
                } else if (detectedParts.length > 0) {
                  toast.success(`AI 已辨識 ${chapters.length} 章、${detectedParts.length} 篇，上傳 PDF 後將自動配合書籤換算頁碼`);
                } else {
                  toast.success(`AI 已辨識 ${chapters.length} 個章節大綱，上傳 PDF 後將自動配合書籤換算頁碼`);
                }
              }}
            />
            <div>
              <Label className="text-sm">封面圖片（選填）</Label>
              <div className="mt-1 flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => document.getElementById('cover-upload-single')?.click()}>
                  {coverFile ? coverFile.name : '選擇封面圖片'}
                </Button>
                {coverFile && <Button variant="ghost" size="sm" onClick={() => setCoverFile(null)}>移除</Button>}
              </div>
              <input id="cover-upload-single" type="file" accept="image/*" className="hidden"
                onChange={e => setCoverFile(e.target.files?.[0] || null)} />
            </div>

            {/* 分階段確認流程設定 */}
            <div className="border rounded-lg p-3 bg-blue-50 border-blue-200">
              <div className="mb-2">
                <p className="text-sm font-medium text-blue-800">📚 書本章節結構層級</p>
                <p className="text-xs text-blue-600 mt-0.5">AI 會自動偵測大綱，請先選擇結構層級供 AI 參考</p>
              </div>
              <div className="flex gap-2">
                {([2, 3, 4, 5] as const).map(level => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setStructureLevel(level)}
                    className={`flex-1 text-xs px-2 py-1.5 rounded border transition-colors text-left ${
                      structureLevel === level
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-blue-700 border-blue-300 hover:bg-blue-50'
                    }`}
                  >
                    <div className="font-bold">{level === 5 ? '解題書' : `${level} 層`}</div>
                    <div className="opacity-80 mt-0.5">
                      {level === 2 ? '章 → 節' : level === 3 ? '篇 → 章 → 節' : level === 4 ? '部 → 篇 → 章 → 節' : '部 → 主題 → 題型'}
                    </div>
                  </button>
                ))}
              </div>
              {/* AI 視覺辨識目錄選項 */}
              <div className="mt-3 border-t border-blue-200 pt-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-blue-800">👁️ AI 視覺辨識目錄</p>
                    <p className="text-xs text-blue-600 mt-0.5">截圖目錄頁讓 AI 直接「看」，不受書籤格式限制</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUseVisualDetect(v => !v)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      useVisualDetect ? 'bg-blue-600' : 'bg-gray-300'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      useVisualDetect ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
                {useVisualDetect && (
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-blue-700">掃描頁碼範圍：</span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-500">第</span>
                      <input
                        type="number"
                        min={1}
                        value={visualScanStart}
                        onChange={e => setVisualScanStart(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-14 text-xs border rounded px-1.5 py-0.5 text-center"
                      />
                      <span className="text-xs text-gray-500">頁 到 第</span>
                      <input
                        type="number"
                        min={1}
                        value={visualScanEnd}
                        onChange={e => setVisualScanEnd(Math.max(1, parseInt(e.target.value) || 20))}
                        className="w-14 text-xs border rounded px-1.5 py-0.5 text-center"
                      />
                      <span className="text-xs text-gray-500">頁</span>
                    </div>
                    <span className="text-xs text-gray-400">（預設前 20 頁，可依目錄位置調整）</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 'preview' && (
          <div className="flex-1 overflow-y-auto py-2 min-w-0 overflow-x-hidden">
            {/* 書名輸入（如果為空則顯示） */}
            {!title && (
              <div className="mb-3">
                <Label className="text-sm text-red-600">書名 *（必填）</Label>
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1 border-red-300" />
              </div>
            )}
            {tocAnalyzed && !cachedPdfUrl ? (
              <div className="text-sm mb-2 p-2 bg-blue-50 border border-blue-200 rounded">
                <p className="text-blue-800 font-medium">✓ AI 已辨識大綱，請確認章名和節是否正確。</p>
                <p className="text-blue-600 text-xs mt-0.5">頁碼尚未換算，返回修改後上傳 PDF 即可自動配對頁碼。</p>
              </div>
            ) : (
              <p className="text-sm text-gray-500 mb-2">AI 已偵測到以下章節結構，可直接修改標題和頁碼後確認建立。</p>
            )}
            {/* === 篇/部管理區（展開式，只在 structureLevel >= 3 時顯示） === */}
            {structureLevel >= 3 && (
              <div className={`mb-2 border rounded-lg p-2 ${structureLevel === 5 ? 'bg-orange-50 border-orange-200' : 'bg-indigo-50 border-indigo-200'}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-bold ${structureLevel === 5 ? 'text-orange-700' : 'text-indigo-700'}`}>
                    {structureLevel === 5 ? '部管理（第N部分）' : '篇管理'}
                  </span>
                  <Button variant="ghost" size="sm" className={`h-6 text-xs px-2 ${structureLevel === 5 ? 'text-orange-600' : 'text-indigo-600'}`}
                    onClick={() => { setShowAddPart(true); setNewPartName(''); }}>
                    <Plus className="w-3 h-3 mr-1" />{structureLevel === 5 ? '新增部' : '新增篇'}
                  </Button>
                </div>
                {/* 已有篇/部列表 */}
                <div className="flex flex-wrap gap-1 mb-1">
                  {existingParts.map(pt => (
                    <div key={pt} className={`flex items-center gap-0.5 ${structureLevel === 5 ? 'bg-orange-100 border-orange-300' : 'bg-indigo-100 border-indigo-300'} border rounded px-2 py-0.5`}>
                      {editPartIdx === pt ? (
                        <>
                          <input
                            className="text-xs border rounded px-1 h-5 w-24"
                            value={editPartTitle}
                            onChange={e => setEditPartTitle(e.target.value)}
                            onPaste={e => handlePartNamePaste(e, pt)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') {
                                const newPt = editPartTitle.trim();
                                if (newPt && newPt !== pt) {
                                  setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: newPt } : ch));
                                  setParts(prev => prev.map(p => p === pt ? newPt : p));
                                }
                                setEditPartIdx(null);
                              }
                              if (e.key === 'Escape') setEditPartIdx(null);
                            }}
                            autoFocus
                          />
                          <button className={`${structureLevel === 5 ? 'text-orange-500 hover:text-orange-700' : 'text-indigo-500 hover:text-indigo-700'}`} onClick={() => {
                            const newPt = editPartTitle.trim();
                            if (newPt && newPt !== pt) {
                              setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: newPt } : ch));
                              setParts(prev => prev.map(p => p === pt ? newPt : p));
                            }
                            setEditPartIdx(null);
                          }}><CheckCircle className="w-3 h-3" /></button>
                        </>
                      ) : (
                        <>
                          <span className={`text-xs font-medium ${structureLevel === 5 ? 'text-orange-700' : 'text-indigo-700'}`}>{pt}</span>
                          <button className={`${structureLevel === 5 ? 'text-orange-400 hover:text-orange-600' : 'text-indigo-400 hover:text-indigo-600'} ml-0.5`} onClick={() => { setEditPartIdx(pt); setEditPartTitle(pt); }}><Pencil className="w-2.5 h-2.5" /></button>
                          <button className="text-red-400 hover:text-red-600 ml-0.5" onClick={() => {
                            setPreviewChapters(prev => prev.map(ch => ch.partTitle === pt ? { ...ch, partTitle: undefined } : ch));
                            setParts(prev => prev.filter(p => p !== pt));
                          }}><X className="w-2.5 h-2.5" /></button>
                        </>
                      )}
                    </div>
                  ))}
                  {existingParts.length === 0 && <span className={`text-xs ${structureLevel === 5 ? 'text-orange-400' : 'text-indigo-400'}`}>{structureLevel === 5 ? '尚未建立任何部，請點擊「新增部」' : '尚未建立任何篇，請點擊「新增篇」'}</span>}
                </div>
                {/* 新增篇輸入框 */}
                {showAddPart && (
                  <div className="flex items-center gap-1 mt-1">
                    <div className="relative flex-1">
                      <input
                        className="w-full text-xs border rounded px-2 py-1 h-7 pr-7"
                        value={newPartName}
                        onChange={e => setNewPartName(e.target.value)}
                        placeholder={structureLevel === 5 ? '輸入部名（如：第一部分 刑法總則），或 Ctrl+V 貼上截圖 OCR' : '輸入篇名，或 Ctrl+V 貼上截圖 OCR'}
                        onPaste={e => handlePartNamePaste(e, 'newPart')}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            const pt = newPartName.trim();
                            if (pt && !existingParts.includes(pt)) {
                              setParts(prev => [...prev, pt]);
                              toast.success(structureLevel === 5 ? `已建立部「${pt}」，請在下方主題中選擇歸屬部` : `已建立篇「${pt}」，請在下方章節中選擇歸屬篇`);
                            } else if (pt && existingParts.includes(pt)) {
                              toast.error(structureLevel === 5 ? `部「${pt}」已存在` : `篇「${pt}」已存在`);
                              return;
                            }
                            setShowAddPart(false);
                            setNewPartName('');
                          }
                          if (e.key === 'Escape') { setShowAddPart(false); setNewPartName(''); }
                        }}
                        autoFocus
                      />
                      {ocrMutation.isPending && ocrTargetField === 'newPart' && (
                        <Loader2 className={`absolute right-2 top-1.5 w-3 h-3 animate-spin ${structureLevel === 5 ? 'text-orange-400' : 'text-indigo-400'}`} />
                      )}
                    </div>
                    <Button size="sm" className="h-7 text-xs px-2" onClick={() => {
                      const pt = newPartName.trim();
                      if (pt && !existingParts.includes(pt)) {
                        setParts(prev => [...prev, pt]);
                        toast.success(structureLevel === 5 ? `已建立部「${pt}」，請在下方主題中選擇歸屬部` : `已建立篇「${pt}」，請在下方章節中選擇歸屬篇`);
                      } else if (pt && existingParts.includes(pt)) {
                        toast.error(structureLevel === 5 ? `部「${pt}」已存在` : `篇「${pt}」已存在`);
                        return;
                      }
                      setShowAddPart(false);
                      setNewPartName('');
                    }}>建立</Button>
                    <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => { setShowAddPart(false); setNewPartName(''); }}>取消</Button>
                  </div>
                )}
              </div>
            )}
            {/* 解題書模式：勾選父層說明 */}
            {structureLevel === 5 && (
              <div className="mb-2 p-2 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-700">
                ✔ 勾選「主題」项目，系統將自動將同格式的項目全部勾選為父層（主題），未勾選的為子層（題型）
                {parentMarkers.size > 0 && <span className="ml-2 font-bold text-orange-600">已勾選 {parentMarkers.size} 個主題</span>}
              </div>
            )}
            {/* 新增中間層功能（篇→章→節 結構用） */}
            {structureLevel >= 3 && structureLevel < 5 && (
              <div className="mb-2 flex items-center gap-2">
                {!hasChapterLayer ? (
                  <Button variant="outline" size="sm" className="text-xs h-7 text-green-700 border-green-300 hover:bg-green-50"
                    onClick={() => setShowAddChapterLayer(true)}>
                    + 新增中間層（章）
                  </Button>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-green-700 font-medium">中間層：{chapterLayerName}</span>
                    <Button variant="outline" size="sm" className="text-xs h-7 text-blue-600 border-blue-300 hover:bg-blue-50"
                      onClick={autoAssignParts}>
                      ✨ 自動對應篇
                    </Button>
                    <Button variant="ghost" size="sm" className="text-xs h-7 text-gray-400"
                      onClick={() => { setHasChapterLayer(false); setPreviewChapters(prev => prev.map(ch => ({ ...ch, chapterTitle: undefined }))); }}>
                      移除中間層
                    </Button>
                  </div>
                )}
                {showAddChapterLayer && (
                  <div className="flex items-center gap-1 flex-1">
                    <span className="text-xs text-gray-500 shrink-0">層名稱：</span>
                    <input
                      className="flex-1 border rounded px-2 py-1 text-xs h-7"
                      placeholder="如：章、主題、大項..."
                      value={chapterLayerName}
                      onChange={e => setChapterLayerName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          setHasChapterLayer(true);
                          setShowAddChapterLayer(false);
                          toast.success(`已新增「${chapterLayerName}」層，請在每個卡片填入${chapterLayerName}名`);
                        }
                        if (e.key === 'Escape') setShowAddChapterLayer(false);
                      }}
                      autoFocus
                    />
                    <Button size="sm" className="h-7 text-xs px-2" onClick={() => {
                      setHasChapterLayer(true);
                      setShowAddChapterLayer(false);
                      toast.success(`已新增「${chapterLayerName}」層，請在每個卡片填入${chapterLayerName}名`);
                    }}>OK</Button>
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setShowAddChapterLayer(false)}>取消</Button>
                  </div>
                )}
              </div>
            )}
            <div className="max-h-96 overflow-y-auto overflow-x-hidden space-y-1 border rounded-lg p-2 bg-gray-50">
              {/* 解題書模式（structureLevel===5）：單一平鋪列表，每行都有勾選框 */}
              {structureLevel === 5 && (
                <div className="space-y-0.5">
                  {previewChapters.map((ch, i) => (
                    <div key={i}
                      className={`flex items-center gap-1.5 rounded px-2 py-1 cursor-pointer select-none ${
                        parentMarkers.has(i)
                          ? 'bg-orange-50 border border-orange-200'
                          : 'bg-white border border-transparent hover:bg-gray-50 pl-7'
                      }`}
                      onClick={() => toggleParentMarker(i)}
                    >
                      {parentMarkers.has(i) ? (
                        <span className="shrink-0 text-orange-500 text-base leading-none">☑</span>
                      ) : (
                        <span className="shrink-0 text-gray-300 text-base leading-none">☐</span>
                      )}
                      <span className={`flex-1 text-sm truncate min-w-0 ${
                        parentMarkers.has(i) ? 'font-bold text-orange-700' : 'text-gray-600'
                      }`}>{ch.title}</span>
                      <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-gray-400" onClick={e => { e.stopPropagation(); setEditingIdx(i); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}><Pencil className="w-2.5 h-2.5" /></Button>
                      <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-red-300" onClick={e => { e.stopPropagation(); removeChapter(i); }}><Trash2 className="w-2.5 h-2.5" /></Button>
                    </div>
                  ))}
                </div>
              )}
              {/* 章節列表：統一顯示，每個章節可選擇歸屬篇 */}
              {structureLevel !== 5 && previewChapters.map((ch, i) => (
                <div key={i} className="bg-white rounded border">
                  <div className="px-3 py-2">
                    {editingIdx === i ? (
                      <div className="space-y-2">
                        <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="text-sm h-7" placeholder="章節標題" />
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-gray-500">起始頁</span>
                          <Input type="number" value={editStart} onChange={e => setEditStart(Number(e.target.value))} className="w-20 h-6 text-xs" />
                          <span className="text-gray-500">結束頁</span>
                          <Input type="number" value={editEnd} onChange={e => setEditEnd(Number(e.target.value))} className="w-20 h-6 text-xs" />
                          <Button size="sm" className="h-6 text-xs px-2" onClick={saveEdit}>儲存</Button>
                          <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setEditingIdx(null)}>取消</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                      {structureLevel !== 5 && (
                      <div className="flex items-center gap-1 min-w-0 overflow-hidden">
                        <span className="shrink-0 text-xs text-blue-600 font-bold w-5">{ch.chapterNumber}.</span>
                        <span className="flex-1 text-sm font-semibold truncate text-blue-800 min-w-0">{ch.title}</span>
                        {ch.sections && ch.sections.length > 0 && (
                          <span className="shrink-0 text-xs text-blue-400">{ch.sections.length}{structureLevel === 5 ? '題型' : '節'}</span>
                        )}
                        {ch.bookPageLabel ? (
                          <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1 rounded whitespace-nowrap" title="目錄章節碼">{ch.bookPageLabel}</span>
                        ) : ch.startPage > 0 ? (
                          <span className="shrink-0 text-xs text-gray-400 whitespace-nowrap">p.{ch.startPage}–{ch.endPage}</span>
                        ) : (
                          <span className="shrink-0 text-xs text-amber-500 whitespace-nowrap">待換算</span>
                        )}
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-gray-400" disabled={i === 0} onClick={() => moveChapter(i, -1)} title="上移"><ArrowUp className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-gray-400" disabled={i === previewChapters.length - 1} onClick={() => moveChapter(i, 1)} title="下移"><ArrowDown className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6" onClick={() => { setEditingIdx(i); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}><Pencil className="w-3 h-3" /></Button>
                        <Button variant="ghost" size="icon" className="shrink-0 w-6 h-6 text-red-400" onClick={() => removeChapter(i)}><Trash2 className="w-3 h-3" /></Button>
                      </div>
                      )}
                      {/* 中間層章名欄位（有 hasChapterLayer 時顯示） */}
                      {hasChapterLayer && structureLevel !== 5 && (
                        <div className="flex items-center gap-1 mt-1">
                          <span className="text-xs text-green-600 shrink-0">{chapterLayerName}：</span>
                          <input
                            className="flex-1 border rounded px-2 py-0.5 text-xs h-6 min-w-0"
                            placeholder={`輸入${chapterLayerName}名稱...`}
                            value={ch.chapterTitle || ''}
                            onChange={e => setPreviewChapters(prev => prev.map((c, ci) => ci === i ? { ...c, chapterTitle: e.target.value } : c))}
                          />
                        </div>
                      )}
                      </div>
                    )}
                  </div>
                  {/* 歸屬篇/部選擇（只在 structureLevel >= 3 且有已建立篇/部時顯示） */}
                  {structureLevel >= 3 && existingParts.length > 0 && (
                    <div className="px-3 pb-2 flex items-center gap-1">
                      <span className="text-xs text-gray-400 shrink-0">{structureLevel === 5 ? '歸屬部：' : '歸屬篇：'}</span>
                      <Select
                        value={ch.partTitle || '__none__'}
                        onValueChange={val => {
                          setPreviewChapters(prev => prev.map((c, ci) => ci === i ? { ...c, partTitle: val === '__none__' ? undefined : val } : c));
                        }}
                      >
                        <SelectTrigger className="h-6 text-xs flex-1 min-w-0">
                          <SelectValue placeholder={structureLevel === 5 ? '未分部' : '未分篇'} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">{structureLevel === 5 ? '未分部' : '未分篇'}</SelectItem>
                          {existingParts.map(pt => (
                            <SelectItem key={pt} value={pt}>{pt}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  {/* 節列表（有節時顯示） */}
                  {ch.sections && ch.sections.length > 0 && (
                    <div className="border-t bg-blue-50 px-3 py-1 space-y-0.5">
                      {ch.sections.map((sec, si) => (
                        <div key={si} className="py-0.5">
                          {editingSec && editingSec[0] === i && editingSec[1] === si ? (
                            <div className="space-y-1 py-1">
                              <Input value={editSecTitle} onChange={e => setEditSecTitle(e.target.value)} className="text-xs h-6" placeholder="節名稱" />
                              <div className="flex items-center gap-1 text-xs">
                                <span className="text-gray-500 shrink-0">起始頁</span>
                                <Input type="number" value={editSecStart} onChange={e => setEditSecStart(Number(e.target.value))} className="w-16 h-6 text-xs" />
                                <span className="text-gray-500 shrink-0">結束頁</span>
                                <Input type="number" value={editSecEnd} onChange={e => setEditSecEnd(Number(e.target.value))} className="w-16 h-6 text-xs" />
                                <Button size="sm" className="h-6 text-xs px-2" onClick={saveSecEdit}>儲存</Button>
                                <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => setEditingSec(null)}>取消</Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 overflow-hidden">
                              <span className="shrink-0 w-3" />
                              <span className="shrink-0 text-xs text-gray-400 w-5 text-right">{sec.sectionNumber}.</span>
                              <span className="flex-1 text-xs text-gray-700 truncate min-w-0">{sec.title}</span>
                              {(sec as any).bookPageLabel && <span className="shrink-0 text-xs bg-blue-100 text-blue-700 px-1 rounded whitespace-nowrap" title="目錄章節碼">{(sec as any).bookPageLabel}</span>}
                              {sec.startPage ? <span className="shrink-0 text-xs text-gray-400 whitespace-nowrap">p.{sec.startPage}{sec.endPage ? `–${sec.endPage}` : ''}</span> : <span className="shrink-0 text-xs text-amber-500 whitespace-nowrap">待換算</span>}
                              <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-gray-400 hover:text-blue-500"
                                onClick={() => { setEditingSec([i, si]); setEditSecTitle(sec.title); setEditSecStart(sec.startPage ?? 0); setEditSecEnd(sec.endPage ?? 0); }}>
                                <Pencil className="w-2.5 h-2.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="shrink-0 w-5 h-5 text-red-400 hover:text-red-600"
                                onClick={() => {
                                  setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                                    ...c,
                                    sections: (c.sections || []).filter((_, ssi) => ssi !== si).map((s, ni) => ({ ...s, sectionNumber: ni + 1 }))
                                  }));
                                }}>
                                <Trash2 className="w-2.5 h-2.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                      {/* 新增節 + 貼圖辨識按鈕 */}
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-blue-500 hover:text-blue-700 hover:bg-blue-100"
                          onClick={() => {
                            const newSec: OutlineSection = {
                              sectionNumber: (ch.sections?.length ?? 0) + 1,
                              title: `第${(ch.sections?.length ?? 0) + 1}節`,
                              startPage: undefined, endPage: undefined, sortOrder: (ch.sections?.length ?? 0)
                            };
                            setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                              ...c, sections: [...(c.sections || []), newSec]
                            }));
                            setEditingSec([i, (ch.sections?.length ?? 0)]);
                            setEditSecTitle(`第${(ch.sections?.length ?? 0) + 1}節`);
                            setEditSecStart(0); setEditSecEnd(0);
                          }}>
                          <Plus className="w-3 h-3 mr-1" />新增節
                        </Button>
                        <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-purple-500 hover:text-purple-700 hover:bg-purple-50"
                          onClick={() => setQuickSecCount(prev => ({ ...prev, [i]: 'paste' }))}>
                          📷 貼圖辨識
                        </Button>
                      </div>
                    </div>
                  )}
                  {/* 節列表為空時，顯示「新增節 + 貼圖辨識」按鈕 */}
                  {(!ch.sections || ch.sections.length === 0) && (
                    <div className="border-t px-3 py-1 flex gap-1">
                      <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-gray-400 hover:text-blue-500 hover:bg-blue-50"
                        onClick={() => {
                          const newSec: OutlineSection = {
                            sectionNumber: 1, title: '第一節',
                            startPage: undefined, endPage: undefined, sortOrder: 0
                          };
                          setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : {
                            ...c, sections: [newSec]
                          }));
                          setEditingSec([i, 0]);
                          setEditSecTitle('第一節');
                          setEditSecStart(0); setEditSecEnd(0);
                        }}>
                        <Plus className="w-3 h-3 mr-1" />新增節
                      </Button>
                      <Button variant="ghost" size="sm" className="flex-1 h-6 text-xs text-purple-500 hover:text-purple-700 hover:bg-purple-50"
                        onClick={() => setQuickSecCount(prev => ({ ...prev, [i]: 'paste' }))}>
                        📷 貼圖辨識
                      </Button>
                    </div>
                  )}
                  {/* 貼圖辨識區塊 */}
                  {quickSecCount[i] === 'paste' && (
                    <OutlineImagePasteZone
                      chapterTitle={ch.title}
                      chapterIdx={i}
                      onClose={() => setQuickSecCount(prev => { const n = {...prev}; delete n[i]; return n; })}
                      onSections={(secs) => {
                        setPreviewChapters(prev => prev.map((c, ci) => ci !== i ? c : { ...c, sections: secs }));
                        setQuickSecCount(prev => { const n = {...prev}; delete n[i]; return n; });
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-2">
              <Button variant="outline" size="sm" className="flex-1" onClick={addChapter}>
                <Plus className="w-3 h-3 mr-1" />新增章節
              </Button>
              <Button variant="outline" size="sm" className="flex-1 text-purple-600 border-purple-300 hover:bg-purple-50"
                onClick={() => setShowChapterPaste(v => !v)}>
                📷 貼圖辨識章
              </Button>
            </div>
            {/* 貼圖辨識章區塊 */}
            {showChapterPaste && (
              <ChapterImagePasteZone
                onClose={() => setShowChapterPaste(false)}
                onChapters={(chapters) => {
                  setPreviewChapters(chapters);
                  setShowChapterPaste(false);
                  toast.success(`辨識到 ${chapters.length} 個章節`);
                }}
              />
            )}
            {/* 確認大綱後自動處理選項（已移至後台操作） */}
          </div>
        )}

        {/* OCR 截圖編輯對話框 */}
        {ocrEditImage && (
          <ImageEditDialog
            open={!!ocrEditImage}
            onOpenChange={(open) => { if (!open) setOcrEditImage(null); }}
            imageUrl={ocrEditImage}
            pageNumber={1}
            onConfirm={handleOcrConfirm}
          />
        )}
        <DialogFooter>
          {step === 'form' ? (
            <>
              <Button variant="ghost" onClick={handleClose}>取消</Button>
              {/* 如果已貼圖辨識，可直接預覽大綱（不需先上傳 PDF，有無 PDF 都可預覽） */}
              {tocAnalyzed && (
                <Button variant="outline" onClick={() => {
                  if (!title) { toast.error('請先輸入書名'); return; }
                  setStep('preview');
                }} disabled={!title}>
                  <><CheckCircle className="w-4 h-4 mr-1" />預覽辨識結果（{previewChapters.length} 章）</>
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => setConfirmPdfOnlyUpload(true)}
                disabled={!pdfFile || !title || isLoading || uploadAndAutoProcess.isPending}
              >
                {(converting || createPdfBookWithoutAi.isPending) ? (
                  <><Loader2 className="w-4 h-4 animate-spin mr-1" />{uploadProgress || '正在建立書本...'}</>
                ) : (
                  <><Upload className="w-4 h-4 mr-1" />只上傳 PDF（不跑 AI）</>
                )}
              </Button>
              <Button onClick={handlePreview} disabled={!pdfFile || !title || isLoading || uploadAndAutoProcess.isPending}>
                {(isLoading || uploadAndAutoProcess.isPending) ? (
                  <><Loader2 className="w-4 h-4 animate-spin mr-1" />{converting ? (uploadProgress || 'Word 轉換中...') : uploadProgress || (useVisualDetect ? 'AI 視覺辨識中...' : 'AI 偵測大綱中...')}</>
                ) : tocAnalyzed ? (
                  <><Sparkles className="w-4 h-4 mr-1" />上傳 PDF 換算頁碼</>
                ) : useVisualDetect ? (
                  <><span className="mr-1">👁️</span>AI 視覺辨識目錄→確認大綱</>
                ) : (
                  <><Sparkles className="w-4 h-4 mr-1" />下一步：AI 偵測大綱</>
                )}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStep('form')}>返回修改</Button>
              {/* 貼圖辨識且尚未上傳PDF時，顯示「返回上傳PDF」按鈕 */}
              {tocAnalyzed && !cachedPdfUrl && (
                <Button variant="outline" className="text-blue-600 border-blue-300 hover:bg-blue-50"
                  onClick={() => setStep('form')}>
                  <><Sparkles className="w-4 h-4 mr-1" />返回上傳 PDF 換算頁碼</>
                </Button>
              )}
              <Button
                onClick={handleConfirm}
                disabled={previewChapters.length === 0 || uploadWithOutline.isPending || !title.trim()}
              >
                {uploadWithOutline.isPending
                  ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />建立中...</>
                  : <><CheckCircle className="w-4 h-4 mr-1" />確認建立（{previewChapters.length} 個章節）</>}
              </Button>
            </>
          )}
        </DialogFooter>
        <AlertDialog open={confirmPdfOnlyUpload} onOpenChange={setConfirmPdfOnlyUpload}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>只建立 PDF 書本？</AlertDialogTitle>
              <AlertDialogDescription>
                這會立刻上傳 PDF 並建立書本，但不會執行 AI 偵測大綱。建立後請進入書本頁，使用「匯入 JSON」上傳本地產生的 smart_book_package.json。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={converting || createPdfBookWithoutAi.isPending}>取消</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmPdfOnlyUpload(false);
                  handleCreatePdfOnlyBook();
                }}
                disabled={converting || createPdfBookWithoutAi.isPending}
              >
                確認上傳 PDF
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

// ===== 合併多 PDF 對話框 =====
function MergePdfsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  type PdfItem = {
    file: File;
    chapters: OutlineChapter[];
    totalPages: number;
    detectedTitle: string;
    error?: string;
    loading: boolean;
  };

  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [description, setDescription] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [pdfItems, setPdfItems] = useState<PdfItem[]>([]);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [editingPdfIdx, setEditingPdfIdx] = useState<number | null>(null);
  const [editingChIdx, setEditingChIdx] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState(0);
  const [editEnd, setEditEnd] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  const previewMerge = trpc.smartBookAdmin.previewMergeOutline.useMutation({
    onSuccess: (data) => {
      setPdfItems(prev => prev.map((item, i) => {
        const info = data.pdfs[i];
        if (!info) return item;
        return {
          ...item,
          totalPages: info.totalPages,
          detectedTitle: info.detectedTitle,
          chapters: info.chapters.map((ch, ci) => ({ ...ch, sortOrder: ci })),
          error: info.error,
          loading: false,
        };
      }));
      setStep('preview');
      setPreviewLoading(false);
    },
    onError: (err) => { toast.error('大綱偵測失敗：' + err.message); setPreviewLoading(false); },
  });

  const mergePdfsUpload = trpc.smartBookAdmin.mergePdfsUpload.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(`合併建立成功！共 ${data.totalPages} 頁，${data.chapterCount} 個章節。`);
      handleClose();
    },
    onError: (err) => toast.error('建立失敗：' + err.message),
  });

  const handleClose = () => {
    setStep('upload'); setTitle(''); setAuthor(''); setDescription('');
    setCoverFile(null); setPdfItems([]); setEditingPdfIdx(null); setEditingChIdx(null);
    onClose();
  };

  const handleFilesAdded = (files: FileList | null) => {
    if (!files) return;
    const newItems: PdfItem[] = Array.from(files).map(f => ({
      file: f, chapters: [], totalPages: 0, detectedTitle: f.name.replace(/\.pdf$/i, ''), loading: false,
    }));
    setPdfItems(prev => [...prev, ...newItems]);
  };

  const handlePreview = async () => {
    if (pdfItems.length === 0 || !title) return;
    setPreviewLoading(true);
    try {
      const pdfs = await Promise.all(pdfItems.map(async (item) => {
        const { base64, fileName } = await fileToBase64(item.file);
        return { pdfBase64: base64, fileName };
      }));
      previewMerge.mutate({ pdfs });
    } catch (err: any) {
      toast.error('轉換失敗：' + err.message);
      setPreviewLoading(false);
    }
  };

  const handleConfirm = async () => {
    let coverBase64: string | undefined;
    let coverFileName: string | undefined;
    if (coverFile) {
      const buf = await coverFile.arrayBuffer();
      coverBase64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
      coverFileName = coverFile.name;
    }
    const pdfs = await Promise.all(pdfItems.map(async (item) => {
      const { base64, fileName } = await fileToBase64(item.file);
      return {
        pdfBase64: base64, fileName,
        chapters: item.chapters.map(ch => ({ title: ch.title, startPage: ch.startPage, endPage: ch.endPage })),
      };
    }));
    mergePdfsUpload.mutate({ title, author, description, coverBase64, coverFileName, pdfs });
  };

  // 拖拉排序
  const handleDragStart = (e: React.DragEvent, idx: number) => { e.dataTransfer.setData('text/plain', String(idx)); };
  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    const srcIdx = parseInt(e.dataTransfer.getData('text/plain'));
    if (srcIdx === targetIdx) return;
    setPdfItems(prev => {
      const arr = [...prev];
      const [moved] = arr.splice(srcIdx, 1);
      arr.splice(targetIdx, 0, moved);
      return arr;
    });
    setDragOverIdx(null);
  };

  const saveChEdit = (pdfIdx: number, chIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: item.chapters.map((ch, ci) => ci !== chIdx ? ch : { ...ch, title: editTitle, startPage: editStart, endPage: editEnd }),
    }));
    setEditingPdfIdx(null); setEditingChIdx(null);
  };

  const addChapterToPdf = (pdfIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: [...item.chapters, {
        chapterNumber: item.chapters.length + 1,
        title: `第${item.chapters.length + 1}章`,
        startPage: item.chapters.length > 0 ? item.chapters[item.chapters.length - 1].endPage + 1 : 1,
        endPage: item.totalPages || 1,
        sortOrder: item.chapters.length,
      }],
    }));
  };

  const removeChapterFromPdf = (pdfIdx: number, chIdx: number) => {
    setPdfItems(prev => prev.map((item, pi) => pi !== pdfIdx ? item : {
      ...item,
      chapters: item.chapters.filter((_, ci) => ci !== chIdx).map((ch, ci) => ({ ...ch, chapterNumber: ci + 1, sortOrder: ci })),
    }));
  };

  const totalChapters = pdfItems.reduce((s, item) => s + item.chapters.length, 0);

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {step === 'upload' ? '合併多個 PDF 成一本書' : `確認大綱—「${title}」`}
          </DialogTitle>
        </DialogHeader>

        {step === 'upload' && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-sm">書名 *</Label>
                <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="輸入書名" className="mt-1" />
              </div>
              <div>
                <Label className="text-sm">作者</Label>
                <Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="輸入作者" className="mt-1" />
              </div>
            </div>
            <div>
              <Label className="text-sm">簡介</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="書本簡介..." className="mt-1 text-sm" rows={2} />
            </div>
            <div>
              <Label className="text-sm">封面圖片（選填）</Label>
              <div className="mt-1 flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => document.getElementById('cover-upload-merge')?.click()}>
                  {coverFile ? coverFile.name : '選擇封面'}
                </Button>
                {coverFile && <Button variant="ghost" size="sm" onClick={() => setCoverFile(null)}>移除</Button>}
              </div>
              <input id="cover-upload-merge" type="file" accept="image/*" className="hidden" onChange={e => setCoverFile(e.target.files?.[0] || null)} />
            </div>
            <div>
              <Label className="text-sm">PDF / Word 檔案（可多選）</Label>
              <div className="mt-1 border-2 border-dashed border-blue-200 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 bg-blue-50/30"
                onClick={() => document.getElementById('pdf-upload-merge')?.click()}>
                <Upload className="w-8 h-8 mx-auto mb-1 text-blue-400" />
                <p className="text-sm text-blue-600">點擊選擇多個 PDF / Word 檔案</p>
                <p className="text-xs text-gray-400 mt-1">每個檔案將自動偵測章節，可後續拖拉排序</p>
              </div>
              <input id="pdf-upload-merge" type="file" accept=".pdf,.doc,.docx" multiple className="hidden"
                onChange={e => handleFilesAdded(e.target.files)} />
            </div>
            {pdfItems.length > 0 && (
              <div className="space-y-1 max-h-48 overflow-y-auto">
                <p className="text-xs text-gray-500 mb-1">已選擇 {pdfItems.length} 個檔案（可拖拉排序）：</p>
                {pdfItems.map((item, i) => (
                  <div key={i}
                    draggable
                    onDragStart={e => handleDragStart(e, i)}
                    onDragOver={e => { e.preventDefault(); setDragOverIdx(i); }}
                    onDrop={e => handleDrop(e, i)}
                    onDragLeave={() => setDragOverIdx(null)}
                    className={`flex items-center gap-2 bg-white border rounded px-3 py-2 cursor-grab ${dragOverIdx === i ? 'border-blue-400 bg-blue-50' : ''}`}>
                    <GripVertical className="w-4 h-4 text-gray-300" />
                    <span className="text-xs text-gray-400 w-5">{i + 1}.</span>
                    <FileText className="w-4 h-4 text-blue-400" />
                    <span className="flex-1 text-sm truncate">{item.file.name}</span>
                    <span className="text-xs text-gray-400">{(item.file.size / 1024 / 1024).toFixed(1)} MB</span>
                    <Button variant="ghost" size="icon" className="w-6 h-6 text-red-400" onClick={() => setPdfItems(prev => prev.filter((_, pi) => pi !== i))}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'preview' && (
          <div className="py-2">
            <p className="text-sm text-gray-500 mb-3">AI 已偵測每個 PDF 的章節，可修改標題和頁碼。拖拉檔案列表可調整順序。</p>
            <div className="max-h-96 overflow-y-auto space-y-3">
              {pdfItems.map((item, pi) => (
                <div key={pi} className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex items-center gap-2 mb-2">
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span className="text-sm font-medium flex-1 truncate">{item.file.name}</span>
                    <span className="text-xs text-gray-400">{item.totalPages} 頁</span>
                    {item.error && <span className="text-xs text-red-500">偵測失敗</span>}
                  </div>
                  <div className="space-y-1 pl-2">
                    {item.chapters.map((ch, ci) => (
                      <div key={ci} className="bg-white rounded border px-2 py-1.5">
                        {editingPdfIdx === pi && editingChIdx === ci ? (
                          <div className="space-y-1">
                            <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="text-sm h-7" />
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-gray-500">起</span>
                              <Input type="number" value={editStart} onChange={e => setEditStart(Number(e.target.value))} className="w-16 h-6 text-xs" />
                              <span className="text-gray-500">結</span>
                              <Input type="number" value={editEnd} onChange={e => setEditEnd(Number(e.target.value))} className="w-16 h-6 text-xs" />
                              <Button size="sm" className="h-6 text-xs px-2" onClick={() => saveChEdit(pi, ci)}>儲存</Button>
                              <Button variant="ghost" size="sm" className="h-6 text-xs px-2" onClick={() => { setEditingPdfIdx(null); setEditingChIdx(null); }}>取消</Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-gray-400 w-5">{ch.chapterNumber}.</span>
                            <span className="flex-1 text-sm truncate">{ch.title}</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">
                              {ch.tocCode ? `${ch.tocCode}（PDF ${ch.startPage}–${ch.endPage}）` : `p.${ch.startPage}–${ch.endPage}`}
                            </span>
                            <Button variant="ghost" size="icon" className="w-6 h-6" onClick={() => { setEditingPdfIdx(pi); setEditingChIdx(ci); setEditTitle(ch.title); setEditStart(ch.startPage); setEditEnd(ch.endPage); }}>
                              <Pencil className="w-3 h-3" />
                            </Button>
                            <Button variant="ghost" size="icon" className="w-6 h-6 text-red-400" onClick={() => removeChapterFromPdf(pi, ci)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                    <Button variant="outline" size="sm" className="w-full h-7 text-xs mt-1" onClick={() => addChapterToPdf(pi)}>
                      <Plus className="w-3 h-3 mr-1" />新增章節
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter>
          {step === 'upload' ? (
            <>
              <Button variant="ghost" onClick={handleClose}>取消</Button>
              <Button onClick={handlePreview} disabled={pdfItems.length === 0 || !title || previewLoading || previewMerge.isPending}>
                {(previewLoading || previewMerge.isPending) ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />AI 偵測中...</> : <><Sparkles className="w-4 h-4 mr-1" />AI 偵測大綱（{pdfItems.length} 個檔案）</>}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStep('upload')}>返回修改</Button>
              <Button onClick={handleConfirm} disabled={totalChapters === 0 || mergePdfsUpload.isPending}>
                {mergePdfsUpload.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />合併建立中...</> : <><CheckCircle className="w-4 h-4 mr-1" />確認合併（{totalChapters} 個章節）</>}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 書本編輯器（分割畫面） =====
function BookEditor({ bookId, onBack }: { bookId: number; onBack: () => void }) {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const { data, isLoading, refetch } = trpc.smartBookAdmin.getById.useQuery({ id: bookId });
  const [showChapterImportDialog, setShowChapterImportDialog] = useState(false);
  const importLocalPackage = trpc.smartBookAdmin.importLocalPackage.useMutation({
    onSuccess: (result, variables) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      utils.smartBookAdmin.list.invalidate();
      refetch();
      if (variables.suppressImportToast) return;
      setShowChapterImportDialog(false);
      toast.success(`已匯入 ${result.importedChapters} 個章節/小節、${result.importedPages} 頁原文、${result.importedPreparedAids ?? 0} 個預生成重點`);
    },
    onError: (err) => toast.error(`匯入失敗：${err.message}`),
  });
  const reprocess = trpc.smartBookAdmin.reprocess.useMutation({
    onSuccess: () => {
      toast.success("已重新處理，請稍後重新整理");
      setTimeout(() => refetch(), 5000);
    },
  });
  const buildPageIndex = trpc.smartBookAdmin.buildPageIndex.useMutation({
    onSuccess: () => {
      toast.success('已開始建立頁面索引，PDF 較大時需幾分鐘，完成後可使用「一鍵提取原文」');
      setTimeout(() => refetch(), 3000);
    },
    onError: (err) => toast.error('建立頁面索引失敗：' + err.message),
  });
  const startRecalcJobMutation2 = trpc.smartBookAdmin.startRecalcJob.useMutation({
    onError: (err) => toast.error('換算節頁碼失敗：' + err.message),
  });
  const fixSectionTitlePrefixes = trpc.smartBookAdmin.fixSectionTitlePrefixes.useMutation({
    onSuccess: (r) => {
      if (r.fixedCount > 0) {
        toast.success(`清除完成：${r.fixedCount} 個節名稱已移除章號前綴`);
        refetch();
      } else {
        toast.info('沒有發現需要清除的章號前綴');
      }
    },
    onError: (err) => toast.error('清除失敗：' + err.message),
  });
  const [recalcJobRunning2, setRecalcJobRunning2] = useState(false);
  const [recalcResult, setRecalcResult] = useState<{ fixedCount: number; notFoundCount: number; total: number } | null>(null);
  const [showRecalcResult, setShowRecalcResult] = useState(false);
  const [showRecalcDialog, setShowRecalcDialog] = useState(false); // 換算前詢問起始頁對話框
  const [recalcContentStartPage, setRecalcContentStartPage] = useState<string>(''); // 手動輸入內容起始頁
  const recalcJobStatus2 = trpc.smartBookAdmin.getRecalcJobStatus.useQuery(
    { id: bookId },
    { enabled: recalcJobRunning2, refetchInterval: recalcJobRunning2 ? 3000 : false }
  );
  useEffect(() => {
    if (!recalcJobRunning2 || !recalcJobStatus2.data) return;
    const { isDone, isFailed, message } = recalcJobStatus2.data;
    utils.smartBookAdmin.getById.invalidate({ id: bookId });
    if (isDone || isFailed) {
      setRecalcJobRunning2(false);
      if (isDone) {
        // 解析 RECALC_DONE: 結果
        if (message.startsWith('RECALC_DONE:')) {
          try {
            const parsed = JSON.parse(message.slice('RECALC_DONE:'.length));
            setRecalcResult(parsed);
            setShowRecalcResult(true);
            toast.success(`節頁碼換算完成！成功 ${parsed.fixedCount} 個，未找到 ${parsed.notFoundCount} 個`);
          } catch {
            toast.success('節頁碼換算完成！');
          }
        } else {
          toast.success(`節頁碼換算完成！${message}`);
        }
      } else {
        toast.error(`換算節頁碼失敗：${message}`);
      }
    }
  }, [recalcJobStatus2.data, recalcJobRunning2]);
  const recalcSectionPages = {
    isPending: recalcJobRunning2 || startRecalcJobMutation2.isPending,
    mutate: (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number; manualContentStartPage?: number }) => {
      startRecalcJobMutation2.mutate(input, {
        onSuccess: () => { setRecalcJobRunning2(true); toast.info('已開始換算節頁碼（背景執行），請稍候...'); },
      });
    },
    mutateAsync: async (input: { id: number; chapterId?: number; overrideStart?: number; overrideEnd?: number; manualContentStartPage?: number }) => {
      await startRecalcJobMutation2.mutateAsync(input);
      setRecalcJobRunning2(true);
      return { fixedCount: 0, notFoundCount: 0, total: 0 };
    },
  };
  const [batchResult, setBatchResult] = useState<{ processed: number; skipped: number; failed: number; results: any[] } | null>(null);
  const [showBatchResult, setShowBatchResult] = useState(false);
  const batchReSplit = trpc.smartBookAdmin.batchReSplitChapters.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      if (result.processed > 0) {
        toast.success(`重新拆分完成！成功 ${result.processed} 個章節${result.failed > 0 ? `，${result.failed} 個失敗` : ""}`);
      } else {
        toast.info("沒有已拆分的章節需要重新處理");
      }
    },
    onError: (err) => toast.error("重新拆分失敗：" + err.message),
  });
  const batchSplit = trpc.smartBookAdmin.batchSplitChapters.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      setBatchResult(result);
      setShowBatchResult(true);
      if (result.processed > 0) {
        toast.success(`批次拆分完成！成功 ${result.processed} 個章節${
          result.failed > 0 ? `，${result.failed} 個失敗` : ""
        }`);
      } else {
        toast.info("所有章節已拆分完成，無需重複處理");
      }
    },
    onError: (err) => toast.error("批次拆分失敗：" + err.message),
  });
  const adjustChapterPages = trpc.smartBookAdmin.adjustChapterPages.useMutation({
    onSuccess: (result) => {
      const newOffset = result.newOffset ?? 0;
      const pdfPage1 = 1 - newOffset;
      toast.success(`頁碼已設定：PDF第1頁 = 書本第${pdfPage1}頁（${result.affected} 個章節）`);
      refetch();
    },
    onError: () => toast.error("調整失敗"),
  });

  // 批次生成 Q&A
  const [showBatchQADialog, setShowBatchQADialog] = useState(false);
  const [showBookQAManager, setShowBookQAManager] = useState(false);
  const [qaManagerSearch, setQAManagerSearch] = useState('');
  const [qaManagerEditId, setQAManagerEditId] = useState<number | null>(null);
  const [qaManagerEditQ, setQAManagerEditQ] = useState('');
  const [qaManagerEditA, setQAManagerEditA] = useState('');
  const { data: allBookQAData, refetch: refetchAllBookQA } = trpc.smartBookAdmin.getChapterQA.useQuery(
    { bookId, chapterId: 0 },
    { enabled: showBookQAManager }
  );
  const updateQA = trpc.smartBookAdmin.updateQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const deleteQAItem = trpc.smartBookAdmin.deleteQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const addQAItem = trpc.smartBookAdmin.addQA.useMutation({ onSuccess: () => refetchAllBookQA() });
  const [newQAQ, setNewQAQ] = useState('');
  const [newQAA, setNewQAA] = useState('');
  const [newQAChapterId, setNewQAChapterId] = useState<number | null>(null);
  const [batchQACount, setBatchQACount] = useState(5);
  const [batchQAForce, setBatchQAForce] = useState(false);
  const [batchQAOnlySubChapters, setBatchQAOnlySubChapters] = useState(true);
  const [showBatchQAResult, setShowBatchQAResult] = useState(false);
  const [batchQAResult, setBatchQAResult] = useState<{ total: number; success: number; skipped: number; failed: number } | null>(null);
  // 一鍵全書處理
  const [showOneClickDialog, setShowOneClickDialog] = useState(false);
  // 難度選擇（記住上次選擇）
  const [batchDifficulty, setBatchDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() => {
    return (localStorage.getItem('batchDifficulty') as any) || 'mixed';
  });
  const [batchQuestionsPerChapter, setBatchQuestionsPerChapter] = useState<number>(() => {
    return parseInt(localStorage.getItem('batchQuestionsPerChapter') || '5', 10);
  });

  // 本地標記：剛點擊啟動時設 true，頁面重載後會重置為 false
  const [localRunning, setLocalRunning] = useState(false);
  // 常態查詢進度：頁面載入即查一次，running 時每 3 秒輪詢
  const { data: oneClickProgress, isLoading: isProgressLoading, refetch: refetchOneClickProgress } = trpc.smartBookAdmin.getBatchProcessProgress.useQuery(
    { bookId },
    {
      // 頁面載入即執行一次查詢（enabled 預設 true）
      // running 時每 3 秒輪詢；其他狀態不輪詢
      refetchInterval: (query) => (query.state.data?.status === 'running' ? 3000 : false)
    }
  );
  const isPollingOneClick = localRunning || oneClickProgress?.status === 'running';
  // 顯示浮窗條件：
  // 1. 後端確認 running 狀態
  // 2. 本地剛啟動（等待第一次查詢回來）
  // 3. 頁面載入中（还沒確認是否有任務）且曾經有過 running 記錄→ 用 isProgressLoading 處理
  const showProgressFloat = localRunning || oneClickProgress?.status === 'running';
  useEffect(() => {
    if (oneClickProgress?.status === 'done') {
      setLocalRunning(false);
      toast.success(`一鍵處理完成！拆分 ${oneClickProgress.successSplit ?? 0} 章、知識點 ${oneClickProgress.successLesson} 章、簡答 ${oneClickProgress.successQA} 章、考題 ${oneClickProgress.successQuiz} 章`);
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
    } else if (oneClickProgress?.status === 'cancelled') {
      setLocalRunning(false);
      toast.warning('一鍵處理已終止');
    }
  }, [oneClickProgress?.status]);
  const batchProcessBook = trpc.smartBookAdmin.batchProcessBook.useMutation({
    onSuccess: (data) => {
      setShowOneClickDialog(false);
      setLocalRunning(true);
      refetchOneClickProgress();
      toast.info(data.message);
    },
    onError: (err) => toast.error('一鍵處理失敗：' + err.message),
  });
  const cancelAutoFull = trpc.smartBookAdmin.cancelAutoFull.useMutation({
    onError: (err) => toast.error('停止失敗：' + err.message),
  });
  const cancelBatchProcess = trpc.smartBookAdmin.cancelBatchProcess.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.warning('已發送終止信號，處理將在當前步驟完成後停止');
        refetchOneClickProgress();
      } else {
        toast.error(data.message);
      }
    },
    onError: (err) => toast.error('終止失敗：' + err.message),
  });

  // 進度輯詢
  const [isPollingProgress, setIsPollingProgress] = useState(false);
  const { data: progressData } = trpc.smartBookAdmin.getBatchQAProgress.useQuery(
    { bookId },
    { enabled: isPollingProgress, refetchInterval: isPollingProgress ? 2000 : false }
  );
  const batchGenerateQA = trpc.smartBookAdmin.batchGenerateQA.useMutation({
    onMutate: () => setIsPollingProgress(true),
    onSuccess: (data) => {
      setIsPollingProgress(false);
      setBatchQAResult(data);
      setShowBatchQADialog(false);
      setShowBatchQAResult(true);
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success(`批次生成完成！成功 ${data.success} 個，跳過 ${data.skipped} 個`);
    },
    onError: (err) => { setIsPollingProgress(false); toast.error("批次生成失敗：" + err.message); },
  });

  // ===== 批次預生成頁面快取 =====
  const [showPageCacheDialog, setShowPageCacheDialog] = useState(false);
  const [pageCacheForce, setPageCacheForce] = useState(false);
  const [pageCacheStartPage, setPageCacheStartPage] = useState(1);
  const [pageCacheEndPage, setPageCacheEndPage] = useState(0); // 0 = 全書
  // 頁面載入即查一次進度；running 時每 2 秒輪詢
  const { data: pageCacheProgress } = trpc.smartBookAdmin.getBatchPageCacheProgress.useQuery(
    { bookId },
    { refetchInterval: (query) => (query.state.data?.status === 'running' ? 2000 : false) }
  );
  const isPollingPageCache = pageCacheProgress?.status === 'running';
  const [_prevPageCacheStatus, setPrevPageCacheStatus] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (pageCacheProgress?.status === 'done' && _prevPageCacheStatus === 'running') {
      toast.success(`頁面快取生成完成！成功 ${pageCacheProgress.success} 頁，跳過 ${pageCacheProgress.skipped} 頁`);
    }
    setPrevPageCacheStatus(pageCacheProgress?.status);
  }, [pageCacheProgress?.status]);
  const batchGeneratePageCache = trpc.smartBookAdmin.batchGeneratePageCache.useMutation({
    onSuccess: () => {
      setShowPageCacheDialog(false);
      toast.info('頁面快取生成已啟動，背景執行中...');
    },
    onError: (err) => toast.error('頁面快取生成失敗：' + err.message),
  });

  // ===== 書本拆頁功能 =====
  const [splitJobId, setSplitJobId] = useState<string | null>(null);
  const [showDeletePdfConfirm, setShowDeletePdfConfirm] = useState(false);
  const { data: bookPagesSummary, refetch: refetchPagesSummary } = trpc.smartBookAdmin.getBookPagesSummary.useQuery({ bookId });
  const { data: splitProgress } = trpc.smartBookAdmin.getSplitPagesProgress.useQuery(
    { jobId: splitJobId ?? '' },
    { enabled: !!splitJobId, refetchInterval: (query) => (query.state.data?.status === 'running' ? 2000 : false) }
  );
  useEffect(() => {
    if (splitProgress?.status === 'done') {
      setSplitJobId(null);
      refetchPagesSummary();
      toast.success(`拆頁完成！共 ${splitProgress.totalPages} 頁已儲存`);
    } else if (splitProgress?.status === 'error') {
      setSplitJobId(null);
      toast.error('拆頁失敗：' + splitProgress.message);
    }
  }, [splitProgress?.status]);
  const splitBookPagesMutation = trpc.smartBookAdmin.splitBookPages.useMutation({
    onSuccess: (data) => {
      setSplitJobId(data.jobId);
      toast.info('拆頁任務已啟動，請稍候...');
    },
    onError: (err) => toast.error('拆頁失敗：' + err.message),
  });
  const deleteOriginalPdfMutation = trpc.smartBookAdmin.deleteOriginalPdf.useMutation({
    onSuccess: (data) => {
      setShowDeletePdfConfirm(false);
      refetch();
      toast.success(data.message);
    },
    onError: (err) => toast.error('刪除失敗：' + err.message),
  });

  // ===== 一鍵全書流程（提取 → 建庫 → 出題）=====
  const [showPipelineDialog, setShowPipelineDialog] = useState(false);
  const [pipelineRunning, setPipelineRunning] = useState(false);
  const [pipelineAbort, setPipelineAbort] = useState(false);
  const pipelineAbortRef = React.useRef(false);
  // 三個步驟的計時
  const [pipelineStepTimes, setPipelineStepTimes] = useState<{ raw: number | null; md: number | null; quiz: number | null }>({ raw: null, md: null, quiz: null });
  const [pipelineTotalTime, setPipelineTotalTime] = useState<number | null>(null);
  // 各步驟進度
  const [pipelineStep, setPipelineStep] = useState<'idle' | 'raw' | 'md' | 'quiz' | 'done'>('idle');
  const [pipelineRawCurrent, setPipelineRawCurrent] = useState(0);
  const [pipelineRawTotal, setPipelineRawTotal] = useState(0);
  const [pipelineMdCurrent, setPipelineMdCurrent] = useState(0);
  const [pipelineMdTotal, setPipelineMdTotal] = useState(0);
  const [pipelineQuizCurrent, setPipelineQuizCurrent] = useState(0);
  const [pipelineQuizTotal, setPipelineQuizTotal] = useState(0);
  const [pipelineQuizChapter, setPipelineQuizChapter] = useState('');
  const [pipelineQuizGenerated, setPipelineQuizGenerated] = useState(0);
  // 即時計時器（秒）
  const [pipelineElapsed, setPipelineElapsed] = useState(0);
  const [pipelineStepElapsed, setPipelineStepElapsed] = useState(0);
  const pipelineStartRef = React.useRef<number>(0);
  const pipelineStepStartRef = React.useRef<number>(0);
  const pipelineTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // 啟動計時器
  function startPipelineTimer(stepStart = true) {
    const now = Date.now();
    if (stepStart) pipelineStepStartRef.current = now;
    if (pipelineTimerRef.current) clearInterval(pipelineTimerRef.current);
    pipelineTimerRef.current = setInterval(() => {
      setPipelineElapsed(Math.floor((Date.now() - pipelineStartRef.current) / 1000));
      setPipelineStepElapsed(Math.floor((Date.now() - pipelineStepStartRef.current) / 1000));
    }, 1000);
  }
  function stopPipelineTimer() {
    if (pipelineTimerRef.current) { clearInterval(pipelineTimerRef.current); pipelineTimerRef.current = null; }
  }
  function formatSec(s: number) {
    const m = Math.floor(s / 60); const sec = s % 60;
    return m > 0 ? `${m}分${sec}秒` : `${sec}秒`;
  }

  // 一鍵全書流程出題設定
  const [pipelineQuizMode, setPipelineQuizMode] = useState<'option_swap' | 'variation' | 'both'>('variation');
  const [pipelineDifficulty, setPipelineDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const [pipelineQuestionsPerChapter, setPipelineQuestionsPerChapter] = useState<number>(5);
  // 一鍵全書流程出題類型
  const [pipelineQuizTypes, setPipelineQuizTypes] = useState<{ multiple: boolean; essay: boolean }>(() => {
    const saved = localStorage.getItem('pipelineQuizTypes');
    if (saved) { try { return JSON.parse(saved); } catch {} }
    return { multiple: true, essay: true };
  });
  const [pipelineEssayCountPerChapter, setPipelineEssayCountPerChapter] = useState<number>(() =>
    parseInt(localStorage.getItem('pipelineEssayCountPerChapter') || '3', 10)
  );
  const [pipelineEssayDifficulty, setPipelineEssayDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>(() =>
    (localStorage.getItem('pipelineEssayDifficulty') as any) || 'mixed'
  );

  const autoGenerateQuizFromMarkdown = trpc.smartBookLearningAdmin.autoGenerateQuizFromMarkdown.useMutation();
  const { data: quizMdProgress, refetch: refetchQuizMdProgress } = trpc.smartBookLearningAdmin.getQuizGenFromMarkdownProgress.useQuery(
    { bookId },
    { enabled: pipelineStep === 'quiz', refetchInterval: pipelineStep === 'quiz' ? 2000 : false }
  );

  // 監聽出題進度
  useEffect(() => {
    if (pipelineStep !== 'quiz' || !quizMdProgress) return;
    setPipelineQuizCurrent(quizMdProgress.current ?? 0);
    setPipelineQuizTotal(quizMdProgress.total ?? 0);
    setPipelineQuizChapter((quizMdProgress as any).currentChapterTitle ?? '');
    setPipelineQuizGenerated((quizMdProgress as any).totalGenerated ?? 0);
    if (quizMdProgress.status === 'done') {
      const stepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, quiz: stepSec }));
      const totalSec = Math.round((Date.now() - pipelineStartRef.current) / 1000);
      setPipelineTotalTime(totalSec);
      stopPipelineTimer();
      setPipelineStep('done');
      setPipelineRunning(false);
      utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
    }
  }, [quizMdProgress, pipelineStep]);

  async function startFullPipeline() {
    const bookData = data?.book;
    if (!bookData) return;
    const pageIndex = bookData.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (bookData.totalPages && bookData.totalPages > 0) {
      allPages = Array.from({ length: bookData.totalPages }, (_, i) => i + 1);
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }

    pipelineAbortRef.current = false;
    setPipelineAbort(false);
    setPipelineRunning(true);
    setPipelineStep('raw');
    setPipelineStepTimes({ raw: null, md: null, quiz: null });
    setPipelineTotalTime(null);
    setPipelineElapsed(0);
    setPipelineStepElapsed(0);
    pipelineStartRef.current = Date.now();
    pipelineStepStartRef.current = Date.now();
    startPipelineTimer();

    // ===== 步驟1：提取原文 =====
    try {
      const rawResult = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
      const rawDoneSet = new Set<number>(rawResult?.donePageSet ?? []);
      const rawAlreadyDone = rawDoneSet.size;
      setPipelineRawTotal(allPages.length);
      setPipelineRawCurrent(rawAlreadyDone);
      const book2 = data?.book;
      const hasExtractedText = !!(book2 as any)?.extractedText;
      if (rawAlreadyDone < allPages.length) {
        if (!hasExtractedText) {
          // 沒有 extractedText：根據剩餘頁數決定提取方式
          const rawPendingPages = allPages.filter(p => !rawDoneSet.has(p));
          const BATCH_THRESHOLD = 20; // 剩餘頁數超過此閾値才用批次提取，否則逐頁提取

          if (rawPendingPages.length > BATCH_THRESHOLD) {
            // 剩餘頁數多：用批次提取（一次下載 PDF，背景執行）
            setPipelineRawCurrent(rawAlreadyDone);
            let batchFailed = false;
            try {
              await batchExtractRawText.mutateAsync({ bookId });
            } catch {
              batchFailed = true;
            }
            if (!batchFailed) {
              // 輪詢進度直到完成
              let idleCount = 0;
              while (true) {
                if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
                await new Promise(r => setTimeout(r, 2000));
                const prog = await utils.smartBookMarkdown.getBatchExtractProgress.fetch({ bookId });
                const displayProgress = prog.processed && prog.processed > 0 ? rawAlreadyDone + prog.processed : rawAlreadyDone;
                setPipelineRawCurrent(displayProgress);
                if (prog.status === 'done') { setPipelineRawCurrent(allPages.length); break; }
                if (prog.status === 'error') {
                  console.warn('[pipeline] 批次提取失敗，降級到逐頁提取模式');
                  batchFailed = true;
                  break;
                }
                if (prog.status === 'idle') {
                  idleCount++;
                  if (idleCount >= 3) { setPipelineRawCurrent(allPages.length); break; }
                }
              }
            }
            if (batchFailed) {
              // 降級到逐頁提取
              console.warn('[pipeline] 批次失敗，逐頁 fallback');
              const rawResult2 = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
              const rawDoneSet2 = new Set<number>(rawResult2?.donePageSet ?? []);
              const rawPending2 = allPages.filter(p => !rawDoneSet2.has(p));
              let rawDone2 = rawDoneSet2.size;
              setPipelineRawCurrent(rawDone2);
              const RAW_BATCH2 = 10;
              for (let i = 0; i < rawPending2.length; i += RAW_BATCH2) {
                if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
                const batch = rawPending2.slice(i, i + RAW_BATCH2);
                await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
                rawDone2 += batch.length;
                setPipelineRawCurrent(rawDone2);
              }
            }
          } else {
            // 剩餘頁數少（≤ 20 頁）：直接逐頁提取，避免重新解析整個 PDF
            console.log(`[pipeline] 剩餘 ${rawPendingPages.length} 頁，直接逐頁提取`);
            let rawDone3 = rawAlreadyDone;
            setPipelineRawCurrent(rawDone3);
            const RAW_BATCH3 = 5;
            for (let i = 0; i < rawPendingPages.length; i += RAW_BATCH3) {
              if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
              const batch = rawPendingPages.slice(i, i + RAW_BATCH3);
              await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
              rawDone3 += batch.length;
              setPipelineRawCurrent(rawDone3);
            }
          }
        } else {
          // 有 extractedText：逐頁切割（速度快）
          const rawPending = allPages.filter(p => !rawDoneSet.has(p));
          let rawDone = rawAlreadyDone;
          const RAW_BATCH = 20;
          for (let i = 0; i < rawPending.length; i += RAW_BATCH) {
            if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
            const batch = rawPending.slice(i, i + RAW_BATCH);
            await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
            rawDone += batch.length;
            setPipelineRawCurrent(rawDone);
          }
        }
      }
      const rawStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, raw: rawStepSec }));
    } catch (e) {
      toast.error('提取原文失敗，流程中止');
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return;
    }

    if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }

    // ===== 步驟2：建庫 Markdown =====
    setPipelineStep('md');
    pipelineStepStartRef.current = Date.now();
    setPipelineStepElapsed(0);
    try {
      const mdResult = await utils.smartBookMarkdown.getProgress.fetch({ bookId });
      const mdDoneSet = new Set<number>(mdResult?.donePageSet ?? []);
      const mdPending = allPages.filter(p => !mdDoneSet.has(p));
      const mdAlreadyDone = mdDoneSet.size;
      setPipelineMdTotal(allPages.length);
      setPipelineMdCurrent(mdAlreadyDone);
      let mdDone = mdAlreadyDone;
      for (const page of mdPending) {
        if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }
        try { await buildPageMd.mutateAsync({ bookId, page }); } catch { /* 單頁失敗不中斷 */ }
        mdDone++;
        setPipelineMdCurrent(mdDone);
      }
      const mdStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, md: mdStepSec }));
    } catch (e) {
      toast.error('建庫失敗，流程中止');
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return;
    }

    if (pipelineAbortRef.current) { stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle'); return; }

    // ===== 步驟3：出題（後端背景執行，前端主動輪詢等待完成）=====
    setPipelineStep('quiz');
    pipelineStepStartRef.current = Date.now();
    setPipelineStepElapsed(0);
    try {
      // DEBUG: 先查詢章節頁碼與 cache 對應
      try {
        const debugInfo = await utils.smartBookLearningAdmin.debugChapterPages.fetch({ bookId });
        console.log('[DEBUG] bookId:', debugInfo.bookId);
        console.log('[DEBUG] chapters (first 3):', JSON.stringify(debugInfo.chapters.slice(0,3)));
        console.log('[DEBUG] cachePages (first 10):', JSON.stringify(debugInfo.cachePages.slice(0,10)));
        console.log('[DEBUG] allMdBookIds:', JSON.stringify(debugInfo.allMdBookIds));
      } catch (e) { console.log('[DEBUG] error:', e); }

      // 根據出題類型决定要出哪種題
      if (pipelineQuizTypes.multiple) {
        if (pipelineQuizMode === 'both') {
          // 兩者都出：先出變化題，再出換選項，題數各一半
          const halfCount = Math.max(1, Math.floor(pipelineQuestionsPerChapter / 2));
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: halfCount, replaceExisting: false, quizMode: 'variation', difficulty: pipelineDifficulty });
          // 第二次呼叫換選項
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: halfCount, replaceExisting: false, quizMode: 'option_swap', difficulty: pipelineDifficulty });
        } else {
          await autoGenerateQuizFromMarkdown.mutateAsync({ bookId, questionsPerChapter: pipelineQuestionsPerChapter, replaceExisting: false, quizMode: pipelineQuizMode, difficulty: pipelineDifficulty });
        }
      }
      if (pipelineQuizTypes.essay) {
        // 申論題是背景執行，不需要輪詢
        generateBookEssayQuestions.mutate({ bookId, countPerChapter: pipelineEssayCountPerChapter, difficulty: pipelineEssayDifficulty });
      }
      if (!pipelineQuizTypes.multiple) {
        // 如果只出申論題，跳過選擇題輪詢，直接完成
        const quizStepSec2 = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
        setPipelineStepTimes(prev => ({ ...prev, quiz: quizStepSec2 }));
        const totalSec2 = Math.round((Date.now() - pipelineStartRef.current) / 1000);
        setPipelineTotalTime(totalSec2);
        stopPipelineTimer();
        setPipelineStep('done');
        setPipelineRunning(false);
        utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
        return;
      }
      // 後端已啟動背景出題，開始主動輪詢等待完成
      let quizDone = false;
      let pollCount = 0;
      while (!quizDone && !pipelineAbortRef.current && pollCount < 300) {
        await new Promise(r => setTimeout(r, 2000));
        pollCount++;
        try {
          const prog = await utils.smartBookLearningAdmin.getQuizGenFromMarkdownProgress.fetch({ bookId });
          setPipelineQuizCurrent(prog.current ?? 0);
          setPipelineQuizTotal(prog.total ?? 0);
          setPipelineQuizChapter((prog as any).currentChapterTitle ?? '');
          setPipelineQuizGenerated((prog as any).totalGenerated ?? 0);
          if (prog.status === 'done') {
            quizDone = true;
          }
        } catch { /* 單次輪詢失敗不中斷 */ }
      }
      const quizStepSec = Math.round((Date.now() - pipelineStepStartRef.current) / 1000);
      setPipelineStepTimes(prev => ({ ...prev, quiz: quizStepSec }));
      const totalSec = Math.round((Date.now() - pipelineStartRef.current) / 1000);
      setPipelineTotalTime(totalSec);
      stopPipelineTimer();
      setPipelineStep('done');
      setPipelineRunning(false);
      utils.smartBookLearningAdmin.getChapterReviewQuizCounts.invalidate({ bookId });
    } catch (e: any) {
      toast.error('出題失敗：' + e.message);
      stopPipelineTimer(); setPipelineRunning(false); setPipelineStep('idle');
    }
  }

  // ===== 一鍵建庫（逐頁解析成 MD）=====
  const [mdBuildRunning, setMdBuildRunning] = useState(false);
  const [mdBuildCurrent, setMdBuildCurrent] = useState(0);
  const [mdBuildTotal, setMdBuildTotal] = useState(0);
  const [mdBuildAbort, setMdBuildAbort] = useState(false);
  const { data: mdProgressData, refetch: refetchMdProgress } = trpc.smartBookMarkdown.getProgress.useQuery(
    { bookId },
    { refetchInterval: mdBuildRunning ? 3000 : false }
  );
  const buildPageMd = trpc.smartBookMarkdown.buildPage.useMutation();
  // MD 預覽 Dialog
  const [showMdPreview, setShowMdPreview] = useState(false);
  const [mdViewMode, setMdViewMode] = useState<'rendered' | 'raw' | 'clean'>('rendered');
  const [mdPreviewPage, setMdPreviewPage] = useState<number | null>(null);
  const { data: mdPreviewData, isLoading: mdPreviewLoading } = trpc.smartBookMarkdown.getPageMarkdown.useQuery(
    { bookId, page: mdPreviewPage ?? 0 },
    { enabled: !!mdPreviewPage && showMdPreview }
  );

  // ===== MD 清洗預覽 =====
  const [showCleanPreview, setShowCleanPreview] = useState(false);
  const [cleanPreviewLimit, setCleanPreviewLimit] = useState(20);
  const { data: cleanPreviewData, isLoading: cleanPreviewLoading, refetch: refetchCleanPreview } = trpc.examSourceAdmin.previewClean.useQuery(
    { bookId, limit: cleanPreviewLimit },
    { enabled: showCleanPreview }
  );
  const applyCleanMutation = trpc.examSourceAdmin.applyClean.useMutation({
    onSuccess: (res) => {
      toast.success(`清洗完成！共更新 ${res.updated} / ${res.total} 題`);
      setShowCleanPreview(false);
    },
    onError: (err) => toast.error(`清洗失敗：${err.message}`),
  });

  // ===== 分批建立頁面索引 =====
  const [pageIndexBuilding, setPageIndexBuilding] = useState(false);
  const [pageIndexCurrent, setPageIndexCurrent] = useState(0);
  const [pageIndexTotal, setPageIndexTotal] = useState(0);
  const [pageIndexJobId, setPageIndexJobId] = useState<string | null>(null);
  const startPageIndexJob = trpc.smartBookAdmin.startPageIndexJob.useMutation();
  const getPageIndexJobStatus = trpc.smartBookAdmin.getPageIndexJobStatus.useQuery(
    { id: bookId },
    { enabled: pageIndexBuilding, refetchInterval: pageIndexBuilding ? 3000 : false }
  );

  // 輪詢進度更新
  useEffect(() => {
    if (!pageIndexBuilding || !getPageIndexJobStatus.data) return;
    const { isDone, isFailed, message } = getPageIndexJobStatus.data;
    // 從 processingStep 解析進度（格式：「正在提取文字：第 X / Y 頁」）
    const match = message?.match(/(\d+)\s*\/\s*(\d+)/);
    if (match) {
      setPageIndexCurrent(parseInt(match[1]));
      setPageIndexTotal(parseInt(match[2]));
    }
    if (isDone) {
      setPageIndexBuilding(false);
      setPageIndexJobId(null);
      toast.success(`頁面索引建立完成！${message}`);
      // 先 refetch 確保 book.pageIndex 已更新，再換算節頁碼（避免 race condition）
      refetch().then(() => {
        recalcSectionPages.mutateAsync({ id: bookId }).then(r => {
          if (r.fixedCount > 0) toast.success(`節頁碼換算完成：${r.fixedCount} 個節已更新`);
        }).catch(() => {});
      });
    } else if (isFailed) {
      setPageIndexBuilding(false);
      setPageIndexJobId(null);
      toast.error(`建立頁面索引失敗：${message}`);
    }
  }, [getPageIndexJobStatus.data, pageIndexBuilding]);

  async function startBuildPageIndex() {
    if (!book) return;
    const totalPages = book.totalPages;
    if (!totalPages || totalPages === 0) {
      toast.error('書本尚未取得總頁數，請確認 PDF 已上傳並重新整理');
      return;
    }
    try {
      setPageIndexBuilding(true);
      setPageIndexTotal(totalPages);
      setPageIndexCurrent(0);
      const result = await startPageIndexJob.mutateAsync({ id: bookId, totalPages, chunkSize: 30 });
      setPageIndexJobId(result.jobId);
      toast.info(`已開始建立頁面索引（背景執行），共 ${totalPages} 頁，每批 30 頁。請稍候，進度將自動更新...`);
    } catch (e: any) {
      setPageIndexBuilding(false);
      toast.error('建立頁面索引失敗：' + e.message);
    }
  }

  // ===== 一鍵提取原文（直接從 extractedText 切割，不呼叫 AI）=====
  const [rawBuildRunning, setRawBuildRunning] = useState(false);
  const [rawBuildCurrent, setRawBuildCurrent] = useState(0);
  const [rawBuildTotal, setRawBuildTotal] = useState(0);
  const [rawBuildAbort, setRawBuildAbort] = useState(false);
  const { data: rawProgressData, refetch: refetchRawProgress } = trpc.smartBookMarkdown.getRawTextProgress.useQuery(
    { bookId },
    { refetchInterval: rawBuildRunning ? 2000 : false }
  );
  const buildPageRaw = trpc.smartBookMarkdown.buildPageRawText.useMutation();
  const batchExtractRawText = trpc.smartBookMarkdown.batchExtractRawText.useMutation();

  async function startRawBuild() {
    if (!book) return;
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    // 如果已有 pageIndex，用它的頁碼列表；否則用 totalPages 產生 1~N 的頁碼列表
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (book.totalPages && book.totalPages > 0) {
      allPages = Array.from({ length: book.totalPages }, (_, i) => i + 1);
      // 尚未建立頁面索引，直接提取全部頁面（不需要索引）
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }
    const progressResult = await utils.smartBookMarkdown.getRawTextProgress.fetch({ bookId });
    const doneSet = new Set<number>(progressResult?.donePageSet ?? []);
    const pendingPages = allPages.filter((p: number) => !doneSet.has(p));
    const alreadyDone = doneSet.size;
    setRawBuildTotal(allPages.length);
    setRawBuildCurrent(alreadyDone);
    setRawBuildRunning(true);
    setRawBuildAbort(false);
    if (alreadyDone > 0) toast.info(`從上次中斷處繼續，已完成 ${alreadyDone} 頁，剩餘 ${pendingPages.length} 頁待提取`);
    let done = alreadyDone;
    // 批次處理（每次 20 頁並行，加快速度）
    const BATCH = 20;
    for (let i = 0; i < pendingPages.length; i += BATCH) {
      if (rawBuildAbort) break;
      const batch = pendingPages.slice(i, i + BATCH);
      await Promise.all(batch.map(page => buildPageRaw.mutateAsync({ bookId, page }).catch(() => {})));
      done += batch.length;
      setRawBuildCurrent(done);
    }
    setRawBuildRunning(false);
    refetchRawProgress();
    toast.success(`原文提取完成！共處理 ${done} 頁`);
  }

  const book = data?.book;

  async function startMdBuild() {
    if (!book) return;
    const pageIndex = book.pageIndex as Array<{ page: number; startChar: number; endChar: number }> | null;
    // 如果已有 pageIndex，用它的頁碼列表；否則用 totalPages 產生 1~N 的頁碼列表
    let allPages: number[];
    if (pageIndex && pageIndex.length > 0) {
      allPages = pageIndex.map((p: any) => p.page);
    } else if (book.totalPages && book.totalPages > 0) {
      allPages = Array.from({ length: book.totalPages }, (_, i) => i + 1);
    } else {
      toast.error('此書本尚未取得頁數，請先確認 PDF 已上傳');
      return;
    }
    // 先查詢已建完成的頁碼，支援斷點續建
    const progressResult = await utils.smartBookMarkdown.getProgress.fetch({ bookId });
    const doneSet = new Set<number>(progressResult?.donePageSet ?? []);
    const pendingPages = allPages.filter((p: number) => !doneSet.has(p));
    const alreadyDone = doneSet.size;
    setMdBuildTotal(allPages.length);
    setMdBuildCurrent(alreadyDone);
    setMdBuildRunning(true);
    setMdBuildAbort(false);
    if (alreadyDone > 0) toast.info(`從上次中斷處繼續，已完成 ${alreadyDone} 頁，剩餘 ${pendingPages.length} 頁待建`);
    let done = alreadyDone;
    for (const page of pendingPages) {
      if (mdBuildAbort) break;
      try {
        await buildPageMd.mutateAsync({ bookId, page });
      } catch { /* 單頁失敗不中斷 */ }
      done++;
      setMdBuildCurrent(done);
    }
    setMdBuildRunning(false);
    refetchMdProgress();
    toast.success(`建庫完成！共處理 ${done} 頁`);
  }

  const importChapterJsonPackage = async (
    chaptersToImport: NormalizedChapterImport[],
    pagesToImport: NormalizedPageImport[],
    preparedChapterAids: PreparedChapterAidImport[],
    preparedLessonPoints: PreparedLessonPointsImport[],
    replaceExisting: boolean
  ) => {
    if (pagesToImport.length <= LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
      importLocalPackage.mutate({
        bookId,
        chapters: chaptersToImport,
        pages: pagesToImport,
        preparedChapterAids,
        preparedLessonPoints,
        replaceExistingChapters: replaceExisting,
        replacePageCache: true,
      });
      return;
    }

    try {
      let importedChapters = 0;
      let importedPages = 0;
      let importedPreparedAids = 0;
      let importedLessonPoints = 0;
      if (chaptersToImport.length > 0 || preparedChapterAids.length > 0 || preparedLessonPoints.length > 0) {
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: chaptersToImport,
          pages: [],
          preparedChapterAids,
          preparedLessonPoints,
          replaceExistingChapters: replaceExisting,
          replacePageCache: true,
          suppressImportToast: true,
        });
        importedChapters += result.importedChapters;
        importedPages += result.importedPages;
        importedPreparedAids += result.importedPreparedAids ?? 0;
        importedLessonPoints += result.importedLessonPoints ?? 0;
      }

      for (let index = 0; index < pagesToImport.length; index += LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
        const chunk = pagesToImport.slice(index, index + LOCAL_IMPORT_PAGE_CHUNK_SIZE);
        const result = await importLocalPackage.mutateAsync({
          bookId,
          chapters: [],
          pages: chunk,
          preparedChapterAids: [],
          preparedLessonPoints: [],
          replaceExistingChapters: false,
          replacePageCache: index === 0,
          suppressImportToast: true,
        });
        importedPages += result.importedPages;
      }

      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      utils.smartBookAdmin.list.invalidate();
      refetch();
      setShowChapterImportDialog(false);
      toast.success(`匯入完成：${importedChapters} 個章節/小節、${importedPages} 頁原文、${importedPreparedAids} 章預生成內容、${importedLessonPoints} 個知識點`);
    } catch (error) {
      console.error(error);
    }
  };

  const effectivePageOffset = book?.pageOffset || 0;
  // currentPage 是 PDF 頁碼，初始値應從書本第 1 頁開始（= 1 + pageOffset）
  const [currentPage, setCurrentPage] = useState(() => 1 + (book?.pageOffset || 0));
  // 懶加載：預設不顯示 PDF，點擊按鈕才載入
  const [pdfVisible, setPdfVisible] = useState(false);
  // 當 pageOffset 更新時，同步跳到書本第 1 頁
  useEffect(() => {
    setCurrentPage(1 + effectivePageOffset);
  }, [effectivePageOffset]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!book) return null;

  return (
    <div className="flex flex-col fixed inset-0 z-50 bg-white">
      <ChapterJsonImportDialog
        open={showChapterImportDialog}
        isPending={importLocalPackage.isPending}
        onClose={() => setShowChapterImportDialog(false)}
        onImport={importChapterJsonPackage}
      />
      {/* 頂部標題列 */}
      <div className="flex items-center gap-3 p-3 bg-white border-b">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-sm truncate">{book.title}</h2>
          <p className="text-xs text-gray-500">
            {book.author ? <span className="mr-1 text-blue-600 font-medium">✍ {book.author} 老師</span> : <span className="mr-1 text-red-500">⚠ 作者未填</span>} ·
            {book.totalPages} 頁 ·
            <span className={`ml-1 ${
              book.processingStatus === "ready" ? "text-green-600" :
              book.processingStatus === "processing" ? "text-blue-600" :
              book.processingStatus === "failed" ? "text-red-600" : "text-gray-500"
            }`}>
              {book.processingStatus === "ready" ? "✓ 處理完成" :
               book.processingStatus === "processing" ? "⟳ 處理中..." :
               book.processingStatus === "failed" ? "✗ 處理失敗" : "等待處理"}
            </span>
            {book.processingStep && (
              <span className="ml-1 text-gray-400">— {book.processingStep}</span>
            )}
          </p>
        </div>
        {/* ① 建立頁面索引（已隱藏，tocCode 換算不需要索引）*/}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-orange-600 border-orange-200 hover:bg-orange-50 hover:text-orange-700"
          onClick={startBuildPageIndex}
          disabled={pageIndexBuilding}
          title="分批提取 PDF 文字並建立頁面索引（每批 50 頁，避免超時），不清除章節。建立後自動換算節頁碼"
        >
          {pageIndexBuilding ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />建立索引中 {pageIndexCurrent}/{pageIndexTotal}...</>
          ) : (
            <><span className="mr-1 font-bold text-orange-500">①</span><RefreshCw className="w-4 h-4 mr-1" />{book.pageIndex && (book.pageIndex as any[]).length > 0 ? '重建頁面索引' : '建立頁面索引'}</>
          )}
        </Button>
        )}
        {/* ⚡ 一鍵全書流程（提取→建庫→出題） */}
        <Button
          variant="outline"
          size="sm"
          className="text-sky-700 border-sky-300 bg-sky-50 hover:bg-sky-100 hover:text-sky-800 font-semibold"
          onClick={() => setShowChapterImportDialog(true)}
          disabled={importLocalPackage.isPending}
          title="匯入本地端產生的 smart_book_package.json，包含章節、頁碼、TXT、MD 與預生成重點"
        >
          {importLocalPackage.isPending ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />匯入中...</>
          ) : (
            <><FileJson className="w-4 h-4 mr-1" />匯入 JSON</>
          )}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="text-purple-700 border-purple-300 bg-purple-50 hover:bg-purple-100 hover:text-purple-800 font-semibold"
          onClick={() => { setShowPipelineDialog(true); }}
          disabled={pipelineRunning}
          title="自動依序執行：提取原文 → 建庫 Markdown → AI 出題，全程自動完成"
        >
          {pipelineRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />流程執行中...</>
          ) : (
            <><Zap className="w-4 h-4 mr-1" />⚡ 一鍵全書流程</>
          )}
        </Button>
        {/* ② 一鍵提取原文 */}
        <Button
          variant="outline"
          size="sm"
          className="text-blue-600 border-blue-200 hover:bg-blue-50 hover:text-blue-700"
          onClick={() => {
            if (rawBuildRunning) {
              setRawBuildAbort(true);
              toast.warning('正在終止原文提取...');
            } else {
              startRawBuild();
            }
          }}
          title={`直接從 PDF 提取每頁原始文字存入資料庫，不呼叫 AI，速度極快。已完成：${rawProgressData?.donePages ?? 0}/${rawProgressData?.totalPages ?? 0} 頁`}
        >
          {rawBuildRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />提取中 {rawBuildCurrent}/{rawBuildTotal}... (點擊停止)</>
          ) : (
            <><span className="mr-1 font-bold text-blue-500">②</span><FileText className="w-4 h-4 mr-1" />一鍵提取原文 {rawProgressData?.totalPages ? `(${rawProgressData.donePages ?? 0}/${rawProgressData.totalPages})` : ''}</>
          )}
        </Button>
        {/* ③ 一鍵建庫 */}
        <Button
          variant="outline"
          size="sm"
          className="text-teal-600 border-teal-200 hover:bg-teal-50 hover:text-teal-700"
          onClick={() => {
            if (mdBuildRunning) {
              setMdBuildAbort(true);
              toast.warning('正在終止建庫...');
            } else {
              startMdBuild();
            }
          }}
          title={`逐頁解析全書內容成結構化 Markdown 存入資料庫，智能問答將優先讀取 MD 避免幻覺。已完成：${mdProgressData?.donePages ?? 0}/${mdProgressData?.totalPages ?? 0} 頁`}
        >
          {mdBuildRunning ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />建庫中 {mdBuildCurrent}/{mdBuildTotal}... (點擊停止)</>
          ) : (
            <><span className="mr-1 font-bold text-teal-500">③</span><FileText className="w-4 h-4 mr-1" />一鍵建庫 {mdProgressData?.totalPages ? `(${mdProgressData.donePages ?? 0}/${mdProgressData.totalPages})` : ''}</>
          )}
        </Button>
        {/* 一鍵清除章號前綴（已隱藏）*/}
        {false && (
        <Button
          variant="outline"
          size="sm"
          className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          onClick={() => fixSectionTitlePrefixes.mutate({ bookId })}
          disabled={fixSectionTitlePrefixes.isPending}
          title="自動溃描所有節名稱，移除多餘的章號前綴（如「第一章 第一節 XXX」→「第一節 XXX」）"
        >
          {fixSectionTitlePrefixes.isPending ? (
            <><Loader2 className="w-4 h-4 mr-1 animate-spin" />清除中...</>
          ) : (
            <><Eraser className="w-4 h-4 mr-1" />清除章號前綴</>
          )}
        </Button>
        )}
        {/* ④ 換算節頁碼 */}
        {book.pdfUrl && (
          <Button variant="outline" size="sm" className="text-violet-600 border-violet-200 hover:bg-violet-50 hover:text-violet-700"
            onClick={() => {
              setRecalcContentStartPage('');
              setShowRecalcDialog(true);
            }}
            disabled={recalcSectionPages.isPending}
            title="使用已建立的頁面索引，搜尋節名稱自動換算頁碼，不重新提取 PDF。修改節名稱後可單獨執行此步驟">
            {recalcSectionPages.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />換算中...</> : <><RefreshCw className="w-4 h-4 mr-1" /><span className="mr-1 font-bold text-violet-500">⑤</span>換算節頁碼</>}
          </Button>
        )}
        {/* 以下按鈕暫時隱藏 */}
        {false && (
          <>
        {/* 查看 MD 內容按鈕（隱藏） */}
        {(mdProgressData?.donePages ?? 0) > 0 && (
          <Button variant="outline" size="sm" className="text-teal-700 border-teal-300 hover:bg-teal-50"
            onClick={() => { const firstDone = mdProgressData?.donePageSet?.[0]; setMdPreviewPage(firstDone ?? null); setShowMdPreview(true); }}
            title="查看已建庫的 Markdown 內容"><Eye className="w-4 h-4 mr-1" />查看 MD</Button>
        )}
        {/* 舊版重新換算節頁碼（隱藏，已移至上方獨立按鈕）*/}
        {false && (
          <Button variant="outline" size="sm" className="text-teal-600 border-teal-200 hover:bg-teal-50 hover:text-teal-700"
            onClick={() => recalcSectionPages.mutate({ id: bookId })} disabled={recalcSectionPages.isPending}
            title="使用已建立的頁面索引，搜尋節名稱自動換算頁碼，不重新提取 PDF">
            {recalcSectionPages.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />換算中...</> : <><RefreshCw className="w-4 h-4 mr-1" />重新換算節頁碼</>}
          </Button>
        )}
        {/* 一鍵拆分長章節（隱藏） */}
        <Button variant="outline" size="sm" className="text-purple-600 border-purple-200 hover:bg-purple-50 hover:text-purple-700"
          onClick={() => batchSplit.mutate({ bookId })} disabled={batchSplit.isPending} title="自動對所有超過 8 頁的章節進行 AI 拆分">
          {batchSplit.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />拆分中...</> : <><Sparkles className="w-4 h-4 mr-1" />一鍵拆分長章節</>}
        </Button>
        {/* 重新拆分所有章節（隱藏） */}
        <Button variant="outline" size="sm" className="text-indigo-600 border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
          onClick={() => batchReSplit.mutate({ bookId })} disabled={batchReSplit.isPending} title="重新拆分所有已拆分的章節">
          {batchReSplit.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />重新拆分中...</> : <><RefreshCw className="w-4 h-4 mr-1" />重新拆分所有章節</>}
        </Button>
        {/* 一鍵生成 Q&A（隱藏） */}
        <Button variant="outline" size="sm" className="text-amber-600 border-amber-200 hover:bg-amber-50 hover:text-amber-700"
          onClick={() => setShowBatchQADialog(true)} disabled={batchGenerateQA.isPending} title="批次對所有子主題生成 Q&A">
          {batchGenerateQA.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />{progressData ? `生成中 ${progressData.current}/${progressData.total}` : "生成中..."}</> : <><MessageSquare className="w-4 h-4 mr-1" />一鍵生成 Q&A</>}
        </Button>
        {/* QA 管理（隱藏） */}
        <Button variant="outline" size="sm" className="text-purple-600 border-purple-200 hover:bg-purple-50 hover:text-purple-700"
          onClick={() => navigate(`/admin/smart-books/${bookId}/qa`)} title="查看和管理全書 Q&A 問答集">
          <BookOpen className="w-4 h-4 mr-1" />QA 管理
        </Button>
        {/* 重新處理（隱藏） */}
        <Button variant="outline" size="sm" onClick={() => reprocess.mutate({ id: bookId })} disabled={reprocess.isPending || book.processingStatus === "processing"}>
          <RefreshCw className={`w-4 h-4 mr-1 ${reprocess.isPending ? "animate-spin" : ""}`} />重新處理
        </Button>
        {/* 拆頁（隱藏） */}
        {book.pdfUrl ? (
          <Button variant="outline" size="sm" className="text-blue-600 border-blue-200 hover:bg-blue-50"
            onClick={() => splitBookPagesMutation.mutate({ bookId })} disabled={splitBookPagesMutation.isPending || !!splitJobId} title="將書本 PDF 拆成單頁儲存，提升安全性">
            {splitJobId ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />拆頁中 {splitProgress?.currentPage ?? 0}/{splitProgress?.totalPages ?? 0}</> : <><FileText className="w-4 h-4 mr-1" />拆頁{bookPagesSummary?.splitPageCount ? `（已完成 ${bookPagesSummary.splitPageCount} 頁）` : ''}</>}
          </Button>
        ) : null}
        {/* 刪除原始 PDF（隱藏） */}
        {book.pdfUrl && (bookPagesSummary?.splitPageCount ?? 0) > 0 ? (
          <Button variant="outline" size="sm" className="text-red-600 border-red-200 hover:bg-red-50" onClick={() => setShowDeletePdfConfirm(true)}
            title="拆頁完成後可刪除原始完整 PDF，提升資料安全"
          >
            <Trash2 className="w-4 h-4 mr-1" />刪除原始 PDF
          </Button>
        ) : null}
        {/* 拆頁進度浮窗（隱藏區塊內） */}
        {splitJobId && splitProgress?.status === 'running' && (
          <div className="fixed bottom-4 right-4 bg-blue-600 text-white px-4 py-3 rounded-lg shadow-lg z-50 flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin" />
            <div>
              <div className="font-medium text-sm">書本拆頁中...</div>
              <div className="text-xs opacity-80">{splitProgress.message}</div>
              <div className="w-48 bg-blue-400 rounded-full h-1.5 mt-1">
                <div className="bg-white rounded-full h-1.5 transition-all"
                  style={{ width: splitProgress.totalPages > 0 ? `${(splitProgress.currentPage / splitProgress.totalPages) * 100}%` : '10%' }} />
              </div>
            </div>
          </div>
        )}
        {/* 刪除原始 PDF 確認對話框（隱藏區塊內） */}
        {showDeletePdfConfirm && (
          <Dialog open onOpenChange={() => setShowDeletePdfConfirm(false)}>
            <DialogContent className="max-w-sm">
              <DialogHeader><DialogTitle className="text-red-600">確認刪除原始 PDF</DialogTitle></DialogHeader>
              <div className="py-3 space-y-2">
                <p className="text-sm">確定要刪除「{book.title}」的原始 PDF 檔案嗎？</p>
                <p className="text-xs text-gray-500">刪除後系統將改用已拆存的 {bookPagesSummary?.splitPageCount} 頁單頁版本提供閱讀。此操作不可復原。</p>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" onClick={() => setShowDeletePdfConfirm(false)}>取消</Button>
                <Button variant="destructive" size="sm" onClick={() => deleteOriginalPdfMutation.mutate({ bookId })} disabled={deleteOriginalPdfMutation.isPending}>
                  {deleteOriginalPdfMutation.isPending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : null}確定刪除
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )}
          </>
        )}
        {/* ④ 備課設計（已隱藏） */}
        {false && (
        <a
          href={`/admin/smart-book-unit-qa/${bookId}?from=bookEditor`}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-sm border border-green-200 text-green-700 rounded-md hover:bg-green-50 transition-colors font-medium"
        >
          <span className="mr-1 font-bold text-green-500">④</span><BookOpenCheck className="w-4 h-4" />備課設計
        </a>
        )}
      </div>
      {/* 一鍵全書流程 Dialog */}
      {showPipelineDialog && (
        <Dialog open onOpenChange={(open) => {
          if (!open && !pipelineRunning) setShowPipelineDialog(false);
        }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-purple-600" />
                一鍵全書流程
                {pipelineRunning && (
                  <span className="ml-auto text-sm font-normal text-gray-500">總計時：{formatSec(pipelineElapsed)}</span>
                )}
                {pipelineStep === 'done' && pipelineTotalTime !== null && (
                  <span className="ml-auto text-sm font-normal text-green-600">總耗時：{formatSec(pipelineTotalTime)}</span>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              {pipelineStep === 'idle' && !pipelineRunning && pipelineStep !== 'done' ? (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600">
                    自動依序執行以下三個步驟，全程不需手動介入：
                  </p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-bold flex-shrink-0">1</span>
                      <div>
                        <p className="text-sm font-medium text-blue-800">提取原文</p>
                        <p className="text-xs text-blue-600">從 PDF 提取每頁原始文字（已完成頁面自動跳過）</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-teal-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-teal-100 text-teal-700 flex items-center justify-center text-sm font-bold flex-shrink-0">2</span>
                      <div>
                        <p className="text-sm font-medium text-teal-800">建庫 Markdown</p>
                        <p className="text-xs text-teal-600">AI 將原文整理成結構化 Markdown（已建庫頁面自動跳過）</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-lg">
                      <span className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-sm font-bold flex-shrink-0">3</span>
                      <div>
                        <p className="text-sm font-medium text-amber-800">AI 出題</p>
                        <p className="text-xs text-amber-600">依據 Markdown 內容對每個章節自動出題（不依賴知識點）</p>
                      </div>
                    </div>
                  </div>
                  {/* 出題設定 */}
                  <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-3">
                    <p className="text-xs font-semibold text-amber-800">步驟 3 「AI 出題」設定</p>

                    {/* 出題類型勾選 */}
                    <div>
                      <label className="text-xs text-gray-600 block mb-1.5">出題類型（可多選）</label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => { const n = { ...pipelineQuizTypes, multiple: !pipelineQuizTypes.multiple }; setPipelineQuizTypes(n); localStorage.setItem('pipelineQuizTypes', JSON.stringify(n)); }}
                          className={`flex-1 flex items-center gap-1.5 px-3 py-2 rounded-lg border-2 text-xs font-medium transition-all ${
                            pipelineQuizTypes.multiple ? 'bg-green-50 border-green-500 text-green-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                          }`}
                        >
                          <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                            pipelineQuizTypes.multiple ? 'bg-green-500 border-green-500' : 'border-gray-300'
                          }`}>{pipelineQuizTypes.multiple && <span className="text-white text-[9px] font-bold">✓</span>}</div>
                          <BookOpenCheck className="w-3.5 h-3.5" />選擇題
                        </button>
                        <button
                          type="button"
                          onClick={() => { const n = { ...pipelineQuizTypes, essay: !pipelineQuizTypes.essay }; setPipelineQuizTypes(n); localStorage.setItem('pipelineQuizTypes', JSON.stringify(n)); }}
                          className={`flex-1 flex items-center gap-1.5 px-3 py-2 rounded-lg border-2 text-xs font-medium transition-all ${
                            pipelineQuizTypes.essay ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-gray-50 border-gray-200 text-gray-400'
                          }`}
                        >
                          <div className={`w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 ${
                            pipelineQuizTypes.essay ? 'bg-blue-500 border-blue-500' : 'border-gray-300'
                          }`}>{pipelineQuizTypes.essay && <span className="text-white text-[9px] font-bold">✓</span>}</div>
                          <FileText className="w-3.5 h-3.5" />申論題
                        </button>
                      </div>
                      {!pipelineQuizTypes.multiple && !pipelineQuizTypes.essay && (
                        <p className="text-xs text-red-500 mt-1">請至少勾選一種題型</p>
                      )}
                    </div>

                    {/* 選擇題設定 */}
                    {pipelineQuizTypes.multiple && (
                      <div className="space-y-2 pt-1 border-t border-amber-200">
                        <p className="text-xs text-green-700 font-medium pt-1">選擇題設定</p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">出題模式</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineQuizMode}
                              onChange={e => setPipelineQuizMode(e.target.value as 'option_swap' | 'variation' | 'both')}
                            >
                              <option value="variation">變化題</option>
                              <option value="option_swap">換選項</option>
                              <option value="both">兩者都出</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">難易度</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineDifficulty}
                              onChange={e => setPipelineDifficulty(e.target.value as 'easy' | 'medium' | 'hard' | 'mixed')}
                            >
                              <option value="easy">簡單</option>
                              <option value="medium">中等</option>
                              <option value="hard">困難</option>
                              <option value="mixed">混合</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">每章題數</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineQuestionsPerChapter}
                              onChange={e => setPipelineQuestionsPerChapter(Number(e.target.value))}
                            >
                              {[3, 5, 8, 10, 15, 20].map(n => (
                                <option key={n} value={n}>{n} 題</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <p className="text-xs text-amber-600">
                          {pipelineQuizMode === 'variation' ? '變化題：改變題目中的數字或情境，出相似但不同的新題目' : pipelineQuizMode === 'option_swap' ? '換選項：保留原題題帹，重新設計 ABCD 選項' : '兩者都出：同時生成變化題和換選項，題數各一半'}
                        </p>
                      </div>
                    )}

                    {/* 申論題設定 */}
                    {pipelineQuizTypes.essay && (
                      <div className="space-y-2 pt-1 border-t border-amber-200">
                        <p className="text-xs text-blue-700 font-medium pt-1">申論題設定</p>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">每章題數</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineEssayCountPerChapter}
                              onChange={e => { const n = Number(e.target.value); setPipelineEssayCountPerChapter(n); localStorage.setItem('pipelineEssayCountPerChapter', String(n)); }}
                            >
                              {[2, 3, 5, 8, 10].map(n => (
                                <option key={n} value={n}>{n} 題</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600 block mb-1">難易度</label>
                            <select
                              className="w-full text-xs border border-gray-300 rounded px-2 py-1 bg-white"
                              value={pipelineEssayDifficulty}
                              onChange={e => { setPipelineEssayDifficulty(e.target.value as any); localStorage.setItem('pipelineEssayDifficulty', e.target.value); }}
                            >
                              <option value="easy">簡單</option>
                              <option value="medium">中等</option>
                              <option value="hard">困難</option>
                              <option value="mixed">混合</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="outline" size="sm" onClick={() => setShowPipelineDialog(false)}>取消</Button>
                    <Button size="sm" className="bg-purple-600 hover:bg-purple-700 text-white" disabled={!pipelineQuizTypes.multiple && !pipelineQuizTypes.essay} onClick={() => startFullPipeline()}>
                      <Zap className="w-4 h-4 mr-1" />開始執行
                    </Button>
                  </div>
                </div>
              ) : pipelineStep === 'done' ? (
                /* 完成畫面 */
                <div className="space-y-4">
                  <div className="text-center py-3">
                    <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle className="w-8 h-8 text-green-600" />
                    </div>
                    <p className="text-lg font-bold text-green-700">全書流程完成！</p>
                    {pipelineTotalTime !== null && (
                      <p className="text-sm text-gray-500 mt-1">總耗時：<span className="font-semibold text-gray-700">{formatSec(pipelineTotalTime)}</span></p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="bg-blue-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-blue-600 font-medium mb-1">提取原文</p>
                      <p className="text-lg font-bold text-blue-700">{pipelineStepTimes.raw !== null ? formatSec(pipelineStepTimes.raw) : '-'}</p>
                    </div>
                    <div className="bg-teal-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-teal-600 font-medium mb-1">建庫 Markdown</p>
                      <p className="text-lg font-bold text-teal-700">{pipelineStepTimes.md !== null ? formatSec(pipelineStepTimes.md) : '-'}</p>
                    </div>
                    <div className="bg-amber-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-amber-600 font-medium mb-1">AI 出題</p>
                      <p className="text-lg font-bold text-amber-700">{pipelineStepTimes.quiz !== null ? formatSec(pipelineStepTimes.quiz) : '-'}</p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 text-center">
                    {pipelineQuizTypes.multiple && `選擇題共生成 ${pipelineQuizGenerated} 題`}
                    {pipelineQuizTypes.multiple && pipelineQuizTypes.essay && ' · '}
                    {pipelineQuizTypes.essay && '申論題背景生成中'}
                  </p>
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => { setShowPipelineDialog(false); setPipelineStep('idle'); }}>關閉</Button>
                  </div>
                </div>
              ) : (
                /* 執行中畫面 */
                <div className="space-y-4">
                  {/* 步驟1：提取原文 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'raw' ? 'border-blue-300 bg-blue-50' :
                    pipelineStepTimes.raw !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.raw !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'raw' ? (
                        <Loader2 className="w-5 h-5 text-blue-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 1：提取原文</p>
                          {pipelineStep === 'raw' && <span className="text-xs text-blue-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.raw !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.raw)}</span>}
                        </div>
                        {pipelineStep === 'raw' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: pipelineRawCurrent < 0 ? '5%' : pipelineRawTotal > 0 ? `${Math.round((pipelineRawCurrent / pipelineRawTotal) * 100)}%` : '0%' }} />
                            </div>
                            <p className="text-xs text-blue-600 mt-1">
                              {pipelineRawCurrent < 0 ? '解析 PDF 中...' : `${pipelineRawCurrent}/${pipelineRawTotal} 頁`}
                            </p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 步驟2：建庫 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'md' ? 'border-teal-300 bg-teal-50' :
                    pipelineStepTimes.md !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.md !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'md' ? (
                        <Loader2 className="w-5 h-5 text-teal-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 2：建庫 Markdown</p>
                          {pipelineStep === 'md' && <span className="text-xs text-teal-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.md !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.md)}</span>}
                        </div>
                        {pipelineStep === 'md' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-teal-500 rounded-full transition-all" style={{ width: pipelineMdTotal > 0 ? `${Math.round((pipelineMdCurrent / pipelineMdTotal) * 100)}%` : '0%' }} />
                            </div>
                            <p className="text-xs text-teal-600 mt-1">{pipelineMdCurrent}/{pipelineMdTotal} 頁</p>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 步驟3：出題 */}
                  <div className={`p-3 rounded-lg border transition-all ${
                    pipelineStep === 'quiz' ? 'border-amber-300 bg-amber-50' :
                    pipelineStepTimes.quiz !== null ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'
                  }`}>
                    <div className="flex items-center gap-2">
                      {pipelineStepTimes.quiz !== null ? (
                        <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
                      ) : pipelineStep === 'quiz' ? (
                        <Loader2 className="w-5 h-5 text-amber-600 animate-spin flex-shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full border-2 border-gray-300 flex-shrink-0" />
                      )}
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">步驟 3：AI 出題</p>
                          {pipelineStep === 'quiz' && <span className="text-xs text-amber-600">{formatSec(pipelineStepElapsed)}</span>}
                          {pipelineStepTimes.quiz !== null && <span className="text-xs text-green-600">{formatSec(pipelineStepTimes.quiz)}</span>}
                        </div>
                        {pipelineStep === 'quiz' && (
                          <>
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1.5">
                              <div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: pipelineQuizTotal > 0 ? `${Math.round((pipelineQuizCurrent / pipelineQuizTotal) * 100)}%` : '5%' }} />
                            </div>
                            <p className="text-xs text-amber-600 mt-1">
                              {pipelineQuizTotal > 0 ? `${pipelineQuizCurrent}/${pipelineQuizTotal} 章節` : '準備中...'}
                              {pipelineQuizChapter && <span className="ml-1 text-gray-500 truncate">— {pipelineQuizChapter}</span>}
                            </p>
                            {pipelineQuizGenerated > 0 && <p className="text-xs text-amber-700">已生成 {pipelineQuizGenerated} 題</p>}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* 總計時 */}
                  <div className="flex items-center justify-between text-xs text-gray-500 pt-1">
                    <span>總計時：<span className="font-semibold text-gray-700">{formatSec(pipelineElapsed)}</span></span>
                    <button
                      className="text-red-500 hover:text-red-700 underline text-xs"
                      onClick={() => {
                        pipelineAbortRef.current = true;
                        setPipelineAbort(true);
                        toast.warning('正在中止流程...');
                      }}
                    >中止流程</button>
                  </div>
                  <p className="text-xs text-amber-600 text-center">請勿關閉此視窗，否則流程會中斷</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {/* 批次拆分結果 Dialog */}
      {showBatchResult && batchResult && (
        <Dialog open onOpenChange={() => setShowBatchResult(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-600" />
                批次拆分完成
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{batchResult.processed}</p>
                  <p className="text-xs text-green-700 mt-1">成功拆分</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-gray-500">{batchResult.skipped}</p>
                  <p className="text-xs text-gray-600 mt-1">跳過（已拆分）</p>
                </div>
                <div className="bg-red-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-red-500">{batchResult.failed}</p>
                  <p className="text-xs text-red-600 mt-1">失敗</p>
                </div>
              </div>
              {batchResult.results.length > 0 && (
                <div className="max-h-60 overflow-y-auto space-y-1">
                  {batchResult.results.map((r: any) => (
                    <div key={r.chapterId} className={`flex items-center justify-between text-sm px-3 py-2 rounded-lg ${
                      r.status === "done" ? "bg-green-50" : "bg-red-50"
                    }`}>
                      <span className="truncate flex-1 mr-2">{r.title}</span>
                      {r.status === "done" ? (
                        <span className="text-green-600 text-xs shrink-0">✓ {r.count} 個子主題</span>
                      ) : (
                        <span className="text-red-500 text-xs shrink-0">✗ {r.error}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setShowBatchResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 換算節頁碼：起始頁輸入對話框 */}
      {showRecalcDialog && (
        <Dialog open onOpenChange={() => setShowRecalcDialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-violet-600" />
                換算節頁碼
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <p className="text-sm text-gray-600">
                請輸入 PDF 正文的起始頁碼（即目錄結束後第一頁內容的頁碼），系統將從此頁開始搜尋節名稱。
              </p>
              <p className="text-xs text-gray-400">
                若留空，系統將自動偵測目錄結束頁。若自動偵測失敗（節頁碼顯示為目錄頁），請手動輸入正確的起始頁。
              </p>
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700 whitespace-nowrap">正文起始頁：</label>
                <input
                  type="number"
                  min={1}
                  placeholder="例如：8"
                  value={recalcContentStartPage}
                  onChange={e => setRecalcContentStartPage(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      setShowRecalcDialog(false);
                      const startPage = recalcContentStartPage ? parseInt(recalcContentStartPage) : undefined;
                      recalcSectionPages.mutate({ id: bookId, manualContentStartPage: startPage });
                    }
                  }}
                  className="border border-gray-300 rounded px-3 py-1.5 text-sm w-28 focus:outline-none focus:ring-2 focus:ring-violet-300"
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setShowRecalcDialog(false)}>取消</Button>
              <Button
                className="bg-violet-600 hover:bg-violet-700 text-white"
                onClick={() => {
                  setShowRecalcDialog(false);
                  const startPage = recalcContentStartPage ? parseInt(recalcContentStartPage) : undefined;
                  recalcSectionPages.mutate({ id: bookId, manualContentStartPage: startPage });
                }}
              >
                開始換算
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 換算節頁碼詳細結果對話框 */}
      {showRecalcResult && recalcResult && (
        <Dialog open onOpenChange={() => setShowRecalcResult(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-violet-600" />
                節頁碼換算結果
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-violet-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-violet-600">{recalcResult.total}</p>
                  <p className="text-xs text-violet-700 mt-1">總節數</p>
                </div>
                <div className="bg-green-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-green-600">{recalcResult.fixedCount}</p>
                  <p className="text-xs text-green-700 mt-1">成功換算</p>
                </div>
                <div className="bg-red-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold text-red-500">{recalcResult.notFoundCount}</p>
                  <p className="text-xs text-red-600 mt-1">未找到頁碼</p>
                </div>
              </div>
              {recalcResult.fixedCount > 0 && (
                <p className="text-sm text-green-700 bg-green-50 rounded p-2">✅ 已成功換算 {recalcResult.fixedCount} 個節的頁碼，請刷新頁面查看結果。</p>
              )}
              {recalcResult.notFoundCount > 0 && (
                <p className="text-xs text-gray-500 bg-amber-50 border border-amber-200 rounded p-2">
                  ⚠️ {recalcResult.notFoundCount} 個節未找到頁碼，可點擊章旁的放大鏡按鈕指定搜尋範圍，或在節頁碼數字上手動輸入。
                </p>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => setShowRecalcResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 一鍵全書處理 Dialog */}
      {showOneClickDialog && (
        <Dialog open onOpenChange={() => setShowOneClickDialog(false)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-orange-500" />
                一鍵全書處理
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 text-sm text-orange-800 space-y-2">
                <p className="font-medium">自動逐章完成以下內容：</p>
                <ul className="space-y-1 text-xs list-none">
                  <li>📚 知識點導引學習（導引式對話）</li>
                  <li>❓ 精選考題（每章 {batchQuestionsPerChapter} 題選擇題）</li>
                  <li>💬 精選簡答（Q&A 問答集）</li>
                </ul>
                <p className="text-xs text-orange-600 mt-2">• 失敗的章節會自動跳過，不中斷整體流程</p>
                <p className="text-xs text-orange-600">• 對話進行中可關閉此頁面，處理會在後台繼續</p>
                <p className="text-xs text-orange-600">• 預計時間：依章節數量，大約 5~15 分鐘</p>
              </div>
              {/* 每章題數選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">每章題目數量</p>
                <div className="flex gap-2">
                  {[3, 5, 8, 10, 15].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => { setBatchQuestionsPerChapter(n); localStorage.setItem('batchQuestionsPerChapter', String(n)); }}
                      className={`flex-1 py-2 rounded-lg border-2 text-sm font-bold transition-all ${
                        batchQuestionsPerChapter === n
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                      }`}
                    >
                      {n}題
                    </button>
                  ))}
                </div>
              </div>
              {/* 難度選擇 */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-gray-700">考題難度</p>
                <div className="grid grid-cols-4 gap-2">
                  {([
                    { value: 'easy' as const, label: '簡單', activeClass: 'bg-green-500 text-white border-green-500', inactiveClass: 'bg-green-50 border-green-300 text-green-700', desc: '基礎概念' },
                    { value: 'medium' as const, label: '中等', activeClass: 'bg-yellow-500 text-white border-yellow-500', inactiveClass: 'bg-yellow-50 border-yellow-300 text-yellow-700', desc: '理解應用' },
                    { value: 'hard' as const, label: '困難', activeClass: 'bg-red-500 text-white border-red-500', inactiveClass: 'bg-red-50 border-red-300 text-red-700', desc: '深度分析' },
                    { value: 'mixed' as const, label: '混合', activeClass: 'bg-purple-500 text-white border-purple-500', inactiveClass: 'bg-purple-50 border-purple-300 text-purple-700', desc: '易中難均衡' },
                  ]).map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => { setBatchDifficulty(opt.value); localStorage.setItem('batchDifficulty', opt.value); }}
                      className={`flex flex-col items-center py-2 px-1 rounded-lg border-2 text-xs font-medium transition-all ${
                        batchDifficulty === opt.value ? opt.activeClass : opt.inactiveClass
                      }`}
                    >
                      <span className="font-bold">{opt.label}</span>
                      <span className="text-[10px] opacity-80 mt-0.5">{opt.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowOneClickDialog(false)}>取消</Button>
              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                onClick={() => batchProcessBook.mutate({ bookId, difficulty: batchDifficulty, questionsPerChapter: batchQuestionsPerChapter })}
                disabled={batchProcessBook.isPending}
              >
                {batchProcessBook.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />起動中...</> : '確定開始'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 一鍵全書處理 進度顯示區塊 */}
      {/* 查詢中的載入狀態：頁面初載時顯示小指示 */}
      {isProgressLoading && !oneClickProgress && (
        <div className="fixed bottom-4 right-4 z-50 bg-white border border-orange-200 rounded-xl shadow-lg px-4 py-3 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-orange-400" />
          <span className="text-xs text-orange-600">檢查處理進度...</span>
        </div>
      )}
      {showProgressFloat && oneClickProgress && (
        <div className="fixed bottom-4 right-4 z-50 bg-white border border-orange-200 rounded-xl shadow-lg p-4 w-80">
          <div className="flex items-center gap-2 mb-2">
            {oneClickProgress.status === 'running' ? (
              <Loader2 className="w-4 h-4 animate-spin text-orange-500 flex-shrink-0" />
            ) : (
              <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
            )}
            <span className="text-sm font-medium text-orange-700 flex-1 truncate">
              {oneClickProgress.currentStep || '一鍵全書處理中...'}
            </span>
            <span className="text-xs text-gray-400 flex-shrink-0">{oneClickProgress.current}/{oneClickProgress.total}</span>
          </div>
          {oneClickProgress.currentChapter && (
            <p className="text-xs text-gray-500 mb-2 truncate">章節：{oneClickProgress.currentChapter}</p>
          )}
          <div className="w-full bg-orange-100 rounded-full h-1.5 mb-2">
            <div
              className="bg-orange-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: oneClickProgress.total > 0 ? `${Math.round(oneClickProgress.current / oneClickProgress.total * 100)}%` : '0%' }}
            />
          </div>
          <div className="flex gap-2 text-xs text-gray-500 mb-3 flex-wrap">
            {(oneClickProgress.successSplit ?? 0) > 0 && <span className="text-purple-600">拆分 ✓{oneClickProgress.successSplit}</span>}
            <span>知識點 ✓{oneClickProgress.successLesson}</span>
            <span>簡答 ✓{oneClickProgress.successQA}</span>
            <span>考題 ✓{oneClickProgress.successQuiz}</span>
            {oneClickProgress.failed > 0 && <span className="text-red-500">失敗 {oneClickProgress.failed}</span>}
          </div>
          {oneClickProgress.status === 'running' && (
            <div className="flex gap-2">
              <button
                onClick={() => cancelBatchProcess.mutate({ bookId })}
                disabled={cancelBatchProcess.isPending}
                className="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 transition-colors"
              >
                {cancelBatchProcess.isPending ? '終止中...' : '⏹ 終止處理'}
              </button>
              <button
                onClick={() => {
                  cancelBatchProcess.mutate({ bookId }, {
                    onSuccess: () => {
                      setTimeout(() => {
                        batchProcessBook.mutate({ bookId, replaceExisting: true });
                      }, 1500);
                    }
                  });
                }}
                disabled={cancelBatchProcess.isPending || batchProcessBook.isPending}
                className="flex-1 py-1.5 px-3 rounded-lg text-xs font-medium bg-orange-50 text-orange-600 border border-orange-200 hover:bg-orange-100 disabled:opacity-50 transition-colors"
              >
                🔄 全部重來
              </button>
            </div>
          )}
        </div>
      )}

      {/* 批次生成 Q&A 設定 Dialog */}
      {showBatchQADialog && (
        <Dialog open onOpenChange={() => setShowBatchQADialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-amber-600" />
                一鍵批次生成 Q&A
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <div>
                <Label className="text-sm font-medium">每節生成題數</Label>
                <div className="flex items-center gap-2 mt-2">
                  {[3, 5, 8, 10].map(n => (
                    <button
                      key={n}
                      onClick={() => setBatchQACount(n)}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                        batchQACount === n
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-white text-gray-600 border-gray-200 hover:border-amber-300"
                      }`}
                    >
                      {n} 題
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-400 mt-1">也可自輸數字：
                  <input
                    type="number" min={1} max={20} value={batchQACount}
                    onChange={e => setBatchQACount(Math.min(20, Math.max(1, parseInt(e.target.value) || 5)))}
                    className="ml-1 w-12 border rounded px-1 text-center text-xs"
                  />
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="onlySubChapters"
                    checked={batchQAOnlySubChapters}
                    onChange={e => setBatchQAOnlySubChapters(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="onlySubChapters" className="text-sm text-gray-700">只對子主題（節）生成，跳過主章</label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="forceRegenerate"
                    checked={batchQAForce}
                    onChange={e => setBatchQAForce(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="forceRegenerate" className="text-sm text-gray-700">強制重新生成（覆蓋已有 Q&A）</label>
                </div>
              </div>
              {batchGenerateQA.isPending && progressData && (
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-gray-600">
                    <span>生成進度</span>
                    <span className="font-medium">{progressData.current} / {progressData.total}</span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-amber-500 h-2 rounded-full transition-all duration-500"
                      style={{ width: progressData.total > 0 ? `${Math.round(progressData.current / progressData.total * 100)}%` : '0%' }}
                    />
                  </div>
                  {progressData.currentTitle && (
                    <p className="text-xs text-gray-400 truncate">正在處理：{progressData.currentTitle}</p>
                  )}
                </div>
              )}
              <div className="bg-amber-50 rounded-lg p-3 text-xs text-amber-700">
                ⚠️ 每個章節需要呼叫 AI，內容較多時可能需要幾分鐘。請耐心等待。
              </div>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setShowBatchQADialog(false)}>取消</Button>
              <Button
                className="bg-amber-500 hover:bg-amber-600 text-white"
                onClick={() => batchGenerateQA.mutate({
                  bookId,
                  questionCount: batchQACount,
                  force: batchQAForce,
                  onlySubChapters: batchQAOnlySubChapters,
                })}
                disabled={batchGenerateQA.isPending}
              >
                {batchGenerateQA.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />生成中...</> : "開始生成"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 批次生成 Q&A 結果 Dialog */}
      {showBatchQAResult && batchQAResult && (
        <Dialog open onOpenChange={() => setShowBatchQAResult(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-amber-600" />
                批次生成 Q&A 完成
              </DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-3 gap-3 mt-2">
              <div className="bg-green-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-green-600">{batchQAResult.success}</p>
                <p className="text-xs text-green-700 mt-1">成功生成</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-gray-500">{batchQAResult.skipped}</p>
                <p className="text-xs text-gray-600 mt-1">跳過（已有）</p>
              </div>
              <div className="bg-red-50 rounded-lg p-3 text-center">
                <p className="text-2xl font-bold text-red-500">{batchQAResult.failed}</p>
                <p className="text-xs text-red-600 mt-1">失敗</p>
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-3 text-center">共處理 {batchQAResult.total} 個章節</p>
            <DialogFooter className="mt-4">
              <Button onClick={() => setShowBatchQAResult(false)}>確認</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 批次預生成頁面快取 Dialog */}
      {showPageCacheDialog && (
        <Dialog open onOpenChange={() => setShowPageCacheDialog(false)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-orange-600" />
                批次預生成頁面快取
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-2">
              <p className="text-sm text-gray-600">
                為全書每一頁預先生成「整理重點」、「考點」、「用例子解釋」三種 AI 回應，加速學生閱讀時的回應速度。
              </p>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox" id="pageCacheForce"
                    checked={pageCacheForce}
                    onChange={e => setPageCacheForce(e.target.checked)}
                    className="rounded"
                  />
                  <label htmlFor="pageCacheForce" className="text-sm text-gray-700">強制重新生成（覆蓋已有快取）</label>
                </div>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 text-xs text-orange-700">
                ⚠️ 每頁需呼叫 AI 3 次（整理重點、考點、用例子解釋），全書生成可能需要較長時間。生成在背景執行，可關閉此視窗。
              </div>
            </div>
            <DialogFooter className="mt-4">
              <Button variant="outline" onClick={() => setShowPageCacheDialog(false)}>取消</Button>
              <Button
                className="bg-orange-500 hover:bg-orange-600 text-white"
                onClick={() => batchGeneratePageCache.mutate({
                  bookId,
                  force: pageCacheForce,
                })}
                disabled={batchGeneratePageCache.isPending}
              >
                {batchGeneratePageCache.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />啟動中...</> : '開始生成'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 全書 QA 管理 Modal */}
      {showBookQAManager && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowBookQAManager(false); setQAManagerEditId(null); } }}>
          <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-purple-600" />
                全書 Q&A 管理 — {book.title}
              </DialogTitle>
            </DialogHeader>
            <div className="flex items-center gap-2 mt-2">
              <input
                type="text"
                placeholder="搜尋問題或答案..."
                value={qaManagerSearch}
                onChange={e => setQAManagerSearch(e.target.value)}
                className="flex-1 border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => { refetchAllBookQA(); }}
                className="text-purple-600 border-purple-200"
              >
                <RefreshCw className="w-4 h-4 mr-1" />重新整理
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto mt-2 space-y-2 pr-1">
              {!allBookQAData ? (
                <div className="text-center py-8 text-gray-400">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                  載入中...
                </div>
              ) : allBookQAData.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <MessageSquare className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p>尚無 Q&A，請先使用「一鍵生成 Q&A」</p>
                </div>
              ) : (() => {
                const chapters = data?.chapters || [];
                const filtered = allBookQAData.filter(qa =>
                  !qaManagerSearch ||
                  qa.question.toLowerCase().includes(qaManagerSearch.toLowerCase()) ||
                  qa.answer.toLowerCase().includes(qaManagerSearch.toLowerCase())
                );
                // 按章節分組
                const grouped = filtered.reduce((acc: Record<number, typeof filtered>, qa) => {
                  if (!acc[qa.chapterId]) acc[qa.chapterId] = [];
                  acc[qa.chapterId].push(qa);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([chIdStr, qas]) => {
                  const chId = parseInt(chIdStr);
                  const chapter = chapters.find((c: any) => c.id === chId);
                  return (
                    <div key={chId} className="border rounded-lg overflow-hidden">
                      <div className="bg-purple-50 px-3 py-2 flex items-center justify-between">
                        <span className="text-sm font-medium text-purple-800">
                          {chapter ? chapter.title : `章節 #${chId}`}
                        </span>
                        <span className="text-xs text-purple-500">{qas.length} 題</span>
                      </div>
                      <div className="divide-y">
                        {qas.map(qa => (
                          <div key={qa.id} className="p-3">
                            {qaManagerEditId === qa.id ? (
                              <div className="space-y-2">
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">問題</label>
                                  <textarea
                                    value={qaManagerEditQ}
                                    onChange={e => setQAManagerEditQ(e.target.value)}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-purple-300"
                                    rows={2}
                                  />
                                </div>
                                <div>
                                  <label className="text-xs text-gray-500 mb-1 block">答案</label>
                                  <textarea
                                    value={qaManagerEditA}
                                    onChange={e => setQAManagerEditA(e.target.value)}
                                    className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-purple-300"
                                    rows={3}
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-purple-600 hover:bg-purple-700 text-white"
                                    onClick={() => updateQA.mutate({ qaId: qa.id, question: qaManagerEditQ, answer: qaManagerEditA }, {
                                      onSuccess: () => { setQAManagerEditId(null); toast.success('已更新'); }
                                    })}
                                    disabled={updateQA.isPending}
                                  >
                                    {updateQA.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '儲存'}
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => setQAManagerEditId(null)}>取消</Button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex gap-2">
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-gray-800 mb-1">Q: {qa.question}</p>
                                  <p className="text-sm text-gray-600">A: {qa.answer}</p>
                                </div>
                                <div className="flex flex-col gap-1 flex-shrink-0">
                                  <button
                                    onClick={() => { setQAManagerEditId(qa.id); setQAManagerEditQ(qa.question); setQAManagerEditA(qa.answer); }}
                                    className="p-1 text-gray-400 hover:text-purple-600 rounded"
                                    title="編輯"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => { if (confirm('確定刪除此 Q&A？')) deleteQAItem.mutate({ qaId: qa.id }, { onSuccess: () => toast.success('已刪除') }); }}
                                    className="p-1 text-gray-400 hover:text-red-500 rounded"
                                    title="刪除"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                        {/* 新增 QA */}
                        {newQAChapterId === chId ? (
                          <div className="p-3 bg-green-50 space-y-2">
                            <div>
                              <label className="text-xs text-gray-500 mb-1 block">新問題</label>
                              <textarea
                                value={newQAQ}
                                onChange={e => setNewQAQ(e.target.value)}
                                placeholder="輸入問題..."
                                className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-green-300"
                                rows={2}
                              />
                            </div>
                            <div>
                              <label className="text-xs text-gray-500 mb-1 block">新答案</label>
                              <textarea
                                value={newQAA}
                                onChange={e => setNewQAA(e.target.value)}
                                placeholder="輸入答案..."
                                className="w-full border rounded px-2 py-1 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-green-300"
                                rows={3}
                              />
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                className="bg-green-600 hover:bg-green-700 text-white"
                                onClick={() => addQAItem.mutate({ bookId, chapterId: chId, question: newQAQ, answer: newQAA }, {
                                  onSuccess: () => { setNewQAChapterId(null); setNewQAQ(''); setNewQAA(''); toast.success('已新增'); }
                                })}
                                disabled={!newQAQ.trim() || !newQAA.trim() || addQAItem.isPending}
                              >
                                {addQAItem.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : '新增'}
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => { setNewQAChapterId(null); setNewQAQ(''); setNewQAA(''); }}>取消</Button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2">
                            <button
                              onClick={() => { setNewQAChapterId(chId); setNewQAQ(''); setNewQAA(''); }}
                              className="w-full text-xs text-green-600 hover:text-green-700 border border-dashed border-green-300 hover:border-green-400 rounded py-1.5 transition-colors"
                            >
                              + 新增 Q&A
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
            <DialogFooter className="mt-4 border-t pt-3">
              <div className="flex items-center gap-2 text-xs text-gray-500 mr-auto">
                共 {allBookQAData?.length ?? 0} 題 Q&A
              </div>
              <Button variant="outline" onClick={() => setShowBookQAManager(false)}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MD 預覽 Dialog */}
      {showMdPreview && (
        <Dialog open onOpenChange={(open) => { if (!open) { setShowMdPreview(false); setMdViewMode('rendered'); } }}>
          <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-teal-600" />
                第 {mdPreviewPage} 頁 MD 內容預覽
              </DialogTitle>
            </DialogHeader>
            {/* 模式切換 + 頁碼切換列 */}
            <div className="flex items-center gap-2 border-b pb-2">
              <div className="flex rounded border overflow-hidden text-xs">
                <button
                  onClick={() => setMdViewMode('rendered')}
                  className={`px-3 py-1 transition-colors ${
                    mdViewMode === 'rendered' ? 'bg-teal-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >渲染預覽</button>
                <button
                  onClick={() => setMdViewMode('raw')}
                  className={`px-3 py-1 transition-colors border-l ${
                    mdViewMode === 'raw' ? 'bg-gray-700 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >原始 MD</button>
                <button
                  onClick={() => setMdViewMode('clean')}
                  className={`px-3 py-1 transition-colors border-l ${
                    mdViewMode === 'clean' ? 'bg-purple-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >清洗對比</button>
              </div>
              <div className="flex gap-1 flex-wrap flex-1">
                {(mdProgressData?.donePageSet ?? []).slice(0, 30).map((p) => (
                  <button
                    key={`md-page-${p}`}
                    onClick={() => setMdPreviewPage(p)}
                    className={`px-2 py-0.5 text-xs rounded border transition-colors ${
                      mdPreviewPage === p
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-teal-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
                {(mdProgressData?.donePageSet?.length ?? 0) > 30 && (
                  <span className="text-xs text-gray-400 self-center">… 共 {mdProgressData?.donePageSet?.length} 頁</span>
                )}
              </div>
            </div>
            {/* 內容區 */}
            <div className="flex-1 overflow-y-auto">
              {mdPreviewLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
                  <span className="ml-2 text-gray-500">載入中...</span>
                </div>
              ) : mdPreviewData ? (
                <>
                  {/* 渲染預覽模式 */}
                  {mdViewMode === 'rendered' && (
                    <div className="prose max-w-none p-2">
                      <MarkdownRenderer>{mdPreviewData.markdown ?? ''}</MarkdownRenderer>
                      <p className="text-xs text-gray-400 mt-4 border-t pt-2">
                        建庫時間：{mdPreviewData.updatedAt ? new Date(mdPreviewData.updatedAt).toLocaleString() : '-'}
                      </p>
                    </div>
                  )}
                  {/* 原始 MD 模式 */}
                  {mdViewMode === 'raw' && (
                    <pre className="text-xs bg-gray-50 p-3 rounded whitespace-pre-wrap break-words font-mono h-full">{mdPreviewData.markdown ?? ''}</pre>
                  )}
                  {/* 清洗對比模式 */}
                  {mdViewMode === 'clean' && (
                    <div className="grid grid-cols-2 divide-x h-full">
                      <div className="p-3">
                        <div className="text-xs font-semibold text-red-600 mb-2">✖ 原始（含 MD 格式）</div>
                        <pre className="text-xs bg-red-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{mdPreviewData.markdown ?? ''}</pre>
                      </div>
                      <div className="p-3">
                        <div className="text-xs font-semibold text-green-600 mb-2">✔ 清洗後（純文字）</div>
                        <pre className="text-xs bg-green-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{cleanMarkdownForPreview(mdPreviewData.markdown ?? '')}</pre>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-32 text-gray-400">
                  <p>此頁尚未建庫</p>
                </div>
              )}
            </div>
            <DialogFooter className="mt-2 border-t pt-2">
              <Button variant="outline" onClick={() => { setShowMdPreview(false); setMdViewMode('rendered'); }}>關閉</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MD 清洗預覽 Dialog */}
      {showCleanPreview && (
        <Dialog open onOpenChange={(open) => { if (!open) setShowCleanPreview(false); }}>
          <DialogContent className="max-w-5xl max-h-[90vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Eraser className="w-5 h-5 text-purple-600" />
                考古題 MD 清洗預覽
              </DialogTitle>
              <DialogDescription>
                左欄為原始 MD 格式，右欄為清洗後純文字。確認清洗效果後，點「套用清洗」將更新資料庫中的題目。
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center gap-3 border-b pb-2">
              <span className="text-sm text-gray-600">預覽題數：</span>
              <select
                className="text-sm border rounded px-2 py-1"
                value={cleanPreviewLimit}
                onChange={(e) => setCleanPreviewLimit(Number(e.target.value))}
              >
                {[10, 20, 50, 100].map(n => <option key={n} value={n}>{n} 題</option>)}
              </select>
              <Button size="sm" variant="outline" onClick={() => refetchCleanPreview()} disabled={cleanPreviewLoading}>
                {cleanPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span className="ml-1">重新載入</span>
              </Button>
              {cleanPreviewData && (
                <span className="text-xs text-gray-500 ml-auto">共 {cleanPreviewData.total} 題，預覽 {cleanPreviewData.items.length} 題</span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {cleanPreviewLoading ? (
                <div className="flex items-center justify-center h-32">
                  <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
                  <span className="ml-2 text-gray-500">載入中...</span>
                </div>
              ) : cleanPreviewData?.items.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-gray-400">
                  <p>此書本尚無考古題</p>
                </div>
              ) : (
                <div className="space-y-4 p-2">
                  {cleanPreviewData?.items.map((item, idx) => (
                    <div key={item.id} className="border rounded-lg overflow-hidden">
                      <div className="bg-gray-100 px-3 py-1 text-xs text-gray-600 font-medium">
                        #{idx + 1} 題目 ID: {item.id}
                      </div>
                      <div className="grid grid-cols-2 divide-x">
                        {/* 左欄：原始 */}
                        <div className="p-3">
                          <div className="text-xs font-semibold text-red-600 mb-2">✖ 原始（含 MD 格式）</div>
                          <div className="text-xs text-gray-700 mb-1 font-medium">題目：</div>
                          <pre className="text-xs bg-red-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{item.original.question}</pre>
                          {item.original.options.length > 0 && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">選項：</div>
                              {item.original.options.map((opt, i) => (
                                <pre key={i} className="text-xs bg-red-50 p-1 rounded whitespace-pre-wrap break-words font-mono mb-1">{opt}</pre>
                              ))}
                            </>
                          )}
                        </div>
                        {/* 右欄：清洗後 */}
                        <div className="p-3">
                          <div className="text-xs font-semibold text-green-600 mb-2">✔ 清洗後（純文字）</div>
                          <div className="text-xs text-gray-700 mb-1 font-medium">題目：</div>
                          <pre className="text-xs bg-green-50 p-2 rounded whitespace-pre-wrap break-words font-mono">{item.cleaned.question}</pre>
                          {item.cleaned.options.length > 0 && (
                            <>
                              <div className="text-xs text-gray-700 mt-2 mb-1 font-medium">選項：</div>
                              {item.cleaned.options.map((opt, i) => (
                                <pre key={i} className="text-xs bg-green-50 p-1 rounded whitespace-pre-wrap break-words font-mono mb-1">{opt}</pre>
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <DialogFooter className="mt-2 border-t pt-2 flex items-center gap-2">
              <Button variant="outline" onClick={() => setShowCleanPreview(false)}>關閉</Button>
              <Button
                className="bg-purple-600 hover:bg-purple-700 text-white"
                onClick={() => {
                  if (window.confirm(`確定要將此書本所有考古題套用 MD 清洗？此操作不可還原。`))
                    applyCleanMutation.mutate({ bookId });
                }}
                disabled={applyCleanMutation.isPending}
              >
                {applyCleanMutation.isPending ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" />清洗中...</> : <><Eraser className="w-4 h-4 mr-1" />套用清洗（更新資料庫）</>}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* 分割畫面 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左側：PDF 預覽（懶加載） */}
        <div className="w-3/5 border-r overflow-hidden flex flex-col">
          {pdfVisible ? (
            <PdfViewer
              pdfUrl={book.pdfUrl}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              totalPages={book.totalPages}
              pageOffset={effectivePageOffset}
              onAdjustPages={(delta) => adjustChapterPages.mutate({ bookId, delta })}
              splitPageMode={(bookPagesSummary?.splitPageCount ?? 0) > 0}
              bookId={bookId}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full bg-gray-50 gap-4">
              <FileText className="w-16 h-16 text-gray-300" />
              <div className="text-center">
                <p className="text-gray-500 font-medium mb-1">PDF 預覽（未載入）</p>
                <p className="text-xs text-gray-400 mb-4">預設不載入 PDF，可加快頁面開啟速度</p>
                <Button
                  onClick={() => setPdfVisible(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Eye className="w-4 h-4 mr-2" />
                  載入 PDF 預覽
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* 右側：章節編輯 */}
        <div className="w-2/5 flex flex-col overflow-hidden">
          <ChapterEditor
            bookId={bookId}
            totalPages={book.totalPages}
            currentPdfPage={currentPage}
            pageOffset={effectivePageOffset}
            onJumpToPage={(page) => { setPdfVisible(true); setCurrentPage(page + effectivePageOffset); }}
            onRefresh={() => refetch()}
            isPollingPageCache={isPollingPageCache}
            pageCacheProgress={pageCacheProgress}
            setShowPageCacheDialog={setShowPageCacheDialog}
            onShowCleanPreview={() => setShowCleanPreview(true)}
          />
        </div>
      </div>
    </div>
  );
}

// ===== 批次上傳對話框 =====
function BatchUploadDialog({ open, onClose, onAutoProcessStarted }: { open: boolean; onClose: () => void; onAutoProcessStarted?: () => void }) {
  const utils = trpc.useUtils();
  const { data: categories } = trpc.smartBookAdmin.listCategories.useQuery();
    const [files, setFiles] = useState<Array<{ file: File; title: string; id: string }>>([]);
  const [categoryId, setCategoryId] = useState<string>('none');
  const [uploading, setUploading] = useState(false);
  const [results, setResults] = useState<Array<{ fileName: string; success: boolean; error?: string }> | null>(null);
  const [autoProcess, setAutoProcess] = useState(true);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard' | 'mixed'>('mixed');
  const batchUpload = trpc.smartBookAdmin.batchUpload.useMutation({
    onSuccess: (data) => {
      utils.smartBookAdmin.list.invalidate();
      setResults(data.results);
      setUploading(false);
      if (autoProcess && data.successCount > 0) {
        onAutoProcessStarted?.(); // 通知主元件開始輪詢
        toast.success(`批次上傳完成！共 ${data.successCount} 本書本正在全自動處理中 🚀 書本卡片即時顯示進度`);
      } else if (data.failCount === 0) {
        toast.success(`批次上傳完成！共 ${data.successCount} 本書本建立中`);
      } else {
        toast.warning(`完成 ${data.successCount} 本，${data.failCount} 本失敗`);
      }
    },
    onError: (err) => { toast.error('上傳失敗：' + err.message); setUploading(false); },
  });
  const handleClose = () => {
    setFiles([]);
    setCategoryId('none');
    setResults(null);
    setUploading(false);
    onClose();
  };

  // 檔名轉書名：去除副檔名、特殊字元、多餘空白
  const fileNameToTitle = (name: string) => {
    return name
      .replace(/\.(pdf|docx?|PDF|DOCX?)$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
  };

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList) return;
    const newFiles = Array.from(fileList)
      .filter(f => /\.(pdf|docx?)$/i.test(f.name))
      .map(f => ({ file: f, title: fileNameToTitle(f.name), id: Math.random().toString(36).slice(2) }));
    setFiles(prev => [...prev, ...newFiles]);
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const filePayloads = await Promise.all(files.map(async ({ file, title }) => {
        const buf = await file.arrayBuffer();
        const base64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''));
        return { pdfBase64: base64, fileName: file.name, title };
      }));
      const catId = categoryId !== 'none' ? parseInt(categoryId) : null;
      batchUpload.mutate({ files: filePayloads, categoryId: catId, autoProcess, difficulty });
    } catch (err: any) {
      toast.error('轉換失敗：' + err.message);
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-500" />
            批次上傳書本
          </DialogTitle>
        </DialogHeader>

        {results ? (
          // 上傳結果
          <div className="flex-1 overflow-y-auto space-y-2 py-2">
            {autoProcess && results.some(r => r.success) && (
              <div className="flex items-center gap-2 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2 mb-2">
                <span className="text-base">⚡</span>
                <div>
                  <p className="text-sm font-medium text-indigo-700">全自動一條龍處理中...</p>
                  <p className="text-xs text-indigo-500">後台正在自動提取文字、偵測章節、整理重點、生成選擇題，請稍候。可關閉此視窗，在書本卡片上查看進度。</p>
                </div>
              </div>
            )}
            <p className="text-sm text-gray-500 mb-3">
              共 {results.filter(r => r.success).length} 本建立成功，{results.filter(r => !r.success).length} 本失敗
            </p>
            {results.map((r, i) => (
              <div key={i} className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm ${
                r.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'
              }`}>
                {r.success
                  ? <CheckCircle className="w-4 h-4 text-green-500 shrink-0" />
                  : <XCircle className="w-4 h-4 text-red-500 shrink-0" />}
                <span className="flex-1 truncate">{r.fileName}</span>
                {r.error && <span className="text-red-500 text-xs">{r.error}</span>}
              </div>
            ))}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto space-y-4 py-2">
            {/* 全自動一條龍開關 */}
            <div className="flex items-center gap-3 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl px-4 py-3 border border-indigo-200">
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <span className="text-sm font-semibold text-indigo-700">全自動一條龍模式</span>
                  <span className="text-xs bg-indigo-100 text-indigo-600 px-2 py-0.5 rounded-full">推薦</span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">上傳後自動：提取文字 → 偵測章節 → 拆節 → 整理重點/考點/例子 → 生成選擇題</p>
              </div>
              <button
                onClick={() => setAutoProcess(v => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  autoProcess ? 'bg-indigo-600' : 'bg-gray-300'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  autoProcess ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </div>
            {/* 難度設定（全自動模式才顯示） */}
            {autoProcess && (
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-gray-700 shrink-0">出題難度</label>
                <div className="flex gap-2">
                  {(['easy', 'medium', 'hard', 'mixed'] as const).map(d => (
                    <button
                      key={d}
                      onClick={() => setDifficulty(d)}
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                        difficulty === d
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-gray-600 border-gray-300 hover:border-indigo-400'
                      }`}
                    >
                      {{ easy: '簡單', medium: '中等', hard: '困難', mixed: '混合' }[d]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* 分類選擇 */}
            <div className="flex items-center gap-3">
              <label className="text-sm font-medium text-gray-700 shrink-0">統一分類</label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="選擇分類（可不選）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">不設定分類</SelectItem>
                  {categories?.map(cat => (
                    <SelectItem key={cat.id} value={String(cat.id)}>
                      {cat.icon} {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 檔案托放區 */}
            <div
              className="border-2 border-dashed border-blue-300 rounded-xl p-6 text-center cursor-pointer hover:bg-blue-50 transition-colors"
              onClick={() => document.getElementById('batch-upload-input')?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); handleFilesAdded(e.dataTransfer.files); }}
            >
              <Upload className="w-8 h-8 mx-auto mb-2 text-blue-400" />
              <p className="text-sm text-blue-600 font-medium">點擊或拖曳多個檔案</p>
              <p className="text-xs text-gray-400 mt-1">支援 .pdf / .doc / .docx，可一次選多個</p>
              <input
                id="batch-upload-input"
                type="file"
                accept=".pdf,.doc,.docx"
                multiple
                className="hidden"
                onChange={(e) => handleFilesAdded(e.target.files)}
              />
            </div>

            {/* 檔案列表 */}
            {files.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-gray-700">已選擇 {files.length} 個檔案</p>
                  <button
                    className="text-xs text-red-500 hover:underline"
                    onClick={() => setFiles([])}
                  >全部清除</button>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                  {files.map((item) => (
                    <div key={item.id} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2 border">
                      <FileText className="w-4 h-4 text-gray-400 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <input
                          className="w-full text-sm bg-transparent border-b border-transparent hover:border-gray-300 focus:border-blue-400 focus:outline-none py-0.5 truncate"
                          value={item.title}
                          onChange={(e) => setFiles(prev => prev.map(f => f.id === item.id ? { ...f, title: e.target.value } : f))}
                          placeholder="書名"
                        />
                        <p className="text-xs text-gray-400 truncate">{item.file.name}</p>
                      </div>
                      <button
                        className="text-gray-400 hover:text-red-500 shrink-0"
                        onClick={() => setFiles(prev => prev.filter(f => f.id !== item.id))}
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="border-t pt-3">
          {results ? (
            <Button onClick={handleClose}>關閉</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={handleClose} disabled={uploading}>取消</Button>
              <Button
                onClick={handleUpload}
                disabled={files.length === 0 || uploading}
              >
                {uploading
                  ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />{autoProcess ? `全自動處理中（${files.length} 本）...` : `上傳中（${files.length} 本）...`}</>
                  : <><Upload className="w-4 h-4 mr-1" />{autoProcess ? `⚡ 全自動一條龍（${files.length} 本）` : `開始上傳（${files.length} 本）`}</>}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ===== 主頁面 =====
// ===== 分類管理對話框 =====
function CategoryManagerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: categories, isLoading } = trpc.smartBookAdmin.listCategories.useQuery();
  const createCategory = trpc.smartBookAdmin.createCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已建立'); setNewName(''); setNewColor('#6366f1'); setNewIcon('📚'); },
    onError: (e) => toast.error('建立失敗：' + e.message),
  });
  const updateCategory = trpc.smartBookAdmin.updateCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已更新'); setEditingId(null); },
    onError: (e) => toast.error('更新失敗：' + e.message),
  });
  const reorderMutation = trpc.smartBookAdmin.reorderCategories.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); },
    onError: (e) => toast.error('排序失敗：' + e.message),
  });
  const moveCategory = (idx: number, dir: -1 | 1) => {
    if (!categories) return;
    const sorted = [...categories].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const newSorted = [...sorted];
    [newSorted[idx], newSorted[targetIdx]] = [newSorted[targetIdx], newSorted[idx]];
    const orders = newSorted.map((cat, i) => ({ id: cat.id, sortOrder: i * 10 }));
    reorderMutation.mutate({ orders });
  };
  const deleteCategory = trpc.smartBookAdmin.deleteCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.listCategories.invalidate(); toast.success('分類已刪除'); },
    onError: (e) => toast.error('刪除失敗：' + e.message),
  });
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#6366f1');
  const [newIcon, setNewIcon] = useState('📚');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editIcon, setEditIcon] = useState('');
  const PRESET_COLORS = ['#6366f1','#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#ec4899','#14b8a6','#f97316','#6b7280'];
  const PRESET_ICONS = ['📚','📖','📝','🎓','💡','🔬','📐','🌍','💻','🎨','📊','🏛️','⚗️','🧮','📜'];
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><FolderOpen className="w-5 h-5 text-indigo-500" />書本分類管理</DialogTitle></DialogHeader>
        <div className="space-y-4 max-h-96 overflow-y-auto">
          {isLoading ? <div className="text-center py-4"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></div> : (
            <>
              {[...(categories ?? [])].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)).map((cat, idx, arr) => (
                <div key={cat.id} className="flex items-center gap-2 p-2 rounded-lg border">
                  {editingId === cat.id ? (
                    <>
                      <input value={editIcon} onChange={e => setEditIcon(e.target.value)} className="w-10 text-center border rounded p-1" />
                      <Input value={editName} onChange={e => setEditName(e.target.value)} className="flex-1 h-8 text-sm" />
                      <input type="color" value={editColor} onChange={e => setEditColor(e.target.value)} className="w-8 h-8 rounded cursor-pointer" />
                      <Button size="sm" className="h-7 text-xs" onClick={() => updateCategory.mutate({ id: cat.id, name: editName, color: editColor, icon: editIcon })} disabled={updateCategory.isPending}>儲存</Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingId(null)}>取消</Button>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-col gap-0.5">
                        <button className={`h-6 w-6 flex items-center justify-center rounded text-xs transition-colors ${idx === 0 ? 'text-gray-300 cursor-not-allowed' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 cursor-pointer'}`} disabled={idx === 0} onClick={() => moveCategory(idx, -1)} title="上移">▲</button>
                        <button className={`h-6 w-6 flex items-center justify-center rounded text-xs transition-colors ${idx === arr.length - 1 ? 'text-gray-300 cursor-not-allowed' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800 cursor-pointer'}`} disabled={idx === arr.length - 1} onClick={() => moveCategory(idx, 1)} title="下移">▼</button>
                      </div>
                      <span className="text-lg w-8 text-center">{cat.icon}</span>
                      <span className="flex-1 font-medium text-sm">{cat.name}</span>
                      <div className="w-4 h-4 rounded-full border" style={{ backgroundColor: cat.color }} />
                      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setEditingId(cat.id); setEditName(cat.name); setEditColor(cat.color); setEditIcon(cat.icon); }}><Pencil className="w-3 h-3" /></Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs text-red-500" onClick={() => deleteCategory.mutate({ id: cat.id })} disabled={deleteCategory.isPending}><Trash2 className="w-3 h-3" /></Button>
                    </>
                  )}
                </div>
              ))}
              {(!categories || categories.length === 0) && <p className="text-sm text-gray-400 text-center py-2">尚無分類，請新增</p>}
            </>
          )}
        </div>
        <div className="border-t pt-4 space-y-3">
          <p className="text-sm font-medium">新增分類</p>
          <div className="flex gap-2">
            <input value={newIcon} onChange={e => setNewIcon(e.target.value)} placeholder="圖示" className="w-12 text-center border rounded p-1 text-lg" />
            <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="分類名稱（如：資料庫）" className="flex-1" />
            <input type="color" value={newColor} onChange={e => setNewColor(e.target.value)} className="w-10 h-10 rounded cursor-pointer border" title="選擇顏色" />
          </div>
          <div className="flex gap-1 flex-wrap">
            {PRESET_ICONS.map(ic => <button key={ic} onClick={() => setNewIcon(ic)} className={`text-lg p-1 rounded hover:bg-gray-100 ${newIcon === ic ? 'bg-indigo-100 ring-1 ring-indigo-400' : ''}`}>{ic}</button>)}
          </div>
          <div className="flex gap-1 flex-wrap">
            {PRESET_COLORS.map(c => <button key={c} onClick={() => setNewColor(c)} className={`w-6 h-6 rounded-full border-2 ${newColor === c ? 'border-gray-800 scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />)}
          </div>
          <Button className="w-full" onClick={() => createCategory.mutate({ name: newName, color: newColor, icon: newIcon })} disabled={!newName.trim() || createCategory.isPending}>
            <Plus className="w-4 h-4 mr-1" />建立分類
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminSmartBooks() {
  const utils = trpc.useUtils();
  // 支援從備課頁返回時自動開啟 BookEditor
  const [location] = typeof window !== 'undefined' ? [window.location.href] : [''];
  const _urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const _editBookIdFromUrl = parseInt(_urlParams.get('editBookId') || '0') || null;
  // 支援從 URL path /admin/smart-books/:bookId 自動開啟書本設定
  const _pathBookId = typeof window !== 'undefined' ? (() => {
    const m = window.location.pathname.match(/^\/admin\/smart-books\/(\d+)$/);
    return m ? parseInt(m[1]) : null;
  })() : null;
  const [isAutoProcessing, setIsAutoProcessing] = useState(false);
  // 生成狀態確認對話框
  const [genStatusDialog, setGenStatusDialog] = useState<{ open: boolean; bookIds: number[]; mode: 'single' | 'batch' } | null>(null);
  const [genStages, setGenStages] = useState<{ rawText: boolean; markdown: boolean; pageCache: boolean; qa: boolean; quiz: boolean }>({ rawText: false, markdown: false, pageCache: false, qa: true, quiz: true });
  const [genMode, setGenMode] = useState<'fill' | 'force'>('fill');
  const [genStatusBookId, setGenStatusBookId] = useState<number | null>(null);
  const { data: genStatusData, isLoading: genStatusLoading } = trpc.smartBookAdmin.getBookGenerationStatus.useQuery(
    { bookId: genStatusBookId! },
    { enabled: !!genStatusBookId && !!genStatusDialog?.open }
  );
  const { data: books, isLoading, refetch } = trpc.smartBookAdmin.list.useQuery(undefined, {
    refetchInterval: (query) => {
      // 如果有書本在處理中，或剛觸發一條龍，每 3 秒刷新一次
      if (isAutoProcessing) return 3000;
      const data = query.state.data;
      const hasProcessing = Array.isArray(data) && data.some((b: any) =>
        b.processingStatus === "processing" || b.processingStatus === "pending" || b.hasSplitting ||
        (b.batchQaProgress && typeof b.batchQaProgress === 'object' && b.batchQaProgress.status === 'running')
      );
      if (!hasProcessing && isAutoProcessing) setIsAutoProcessing(false);
      return hasProcessing ? 3000 : false;
    },
  });
  // 將書本列表共享給 BookSettingsDialog 使用（關聯書本選擇器）
  useEffect(() => { if (books) (window as any).__adminBooksList = books; }, [books]);
  const deleteBook = trpc.smartBookAdmin.delete.useMutation({
    onSuccess: () => {
      utils.smartBookAdmin.list.invalidate();
      toast.success("書本已刪除");
    },
  });
  const togglePublicMutation = trpc.smartBookAdmin.update.useMutation({
    onSuccess: (_data, variables) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(variables.isPublic ? "書本已公開，學生可見" : "書本已關閉，學生不可見");
    },
    onError: (err) => toast.error("切換失敗：" + err.message),
  });
  const reprocessBook = trpc.smartBookAdmin.reprocess.useMutation({
    onSuccess: () => {
      toast.success("已重新處理，請稍後重新整理");
      setTimeout(() => refetch(), 5000);
    },
    onError: (err) => toast.error("重新處理失敗：" + err.message),
  });

  const resetAllProgressMutation = trpc.lessonPointsAdmin.resetMyProgress.useMutation({
    onSuccess: (data: any) => {
      toast.success(`已清空所有書本的學習進度（共 ${data.cleared} 筆），現在可重新測試學生視角！`);
    },
    onError: (e) => toast.error("清空進度失敗：" + e.message),
  });
  const [showUpload, setShowUpload] = useState(false);
  const [showMerge, setShowMerge] = useState(false);
  const [showBatchUpload, setShowBatchUpload] = useState(false);
  // _pathBookId 優先（從 /admin/smart-books/:bookId 路由進入），其次是 URL query param
  const [editingBookId, setEditingBookId] = useState<number | null>(_pathBookId ?? _editBookIdFromUrl);
  const [settingsBook, setSettingsBook] = useState<any>(null);
  const [settingsBookId, setSettingsBookId] = useState<number | null>(null);
  // 書本設定對話框開關（必須在 useEffect 之前宣告，避免 temporal dead zone）
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  // 當 books 列表更新時，同步更新 settingsBook（但對話框開著時不覆蓋，避免覆蓋已儲存的設定）
  useEffect(() => {
    if (settingsBookId && books && !isSettingsOpen) {
      const updated = books.find(b => b.id === settingsBookId);
      if (updated) setSettingsBook(updated);
    }
  }, [books, settingsBookId, isSettingsOpen]);
  // 注：_pathBookId 已經透過 useState 初始化 editingBookId，不需要額外 useEffect
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [filterCategoryId, setFilterCategoryId] = useState<number | 'all' | 'uncategorized'>('all');
  const [setCategoryBookId, setSetCategoryBookId] = useState<number | null>(null);
  const [convertConfirmId, setConvertConfirmId] = useState<number | null>(null);
  const convertToTraditional = trpc.convertChinese.convertBookToTraditional.useMutation({
    onSuccess: (result) => {
      utils.smartBookAdmin.list.invalidate();
      toast.success(`簡轉繁完成！共轉換 ${result.chaptersConverted} 個章節`);
      setConvertConfirmId(null);
    },
    onError: (err) => {
      toast.error('簡轉繁失敗：' + err.message);
      setConvertConfirmId(null);
    },
  });
  const { data: categories } = trpc.smartBookAdmin.listCategories.useQuery();
  const batchAutoProcess = trpc.smartBookAdmin.batchAutoProcess.useMutation({
    onSuccess: (data) => {
      setIsAutoProcessing(true); // 立即開始輪詢，讓進度即時顯示
      utils.smartBookAdmin.list.invalidate();
      toast.success(`已啟動 ${data.successCount} 本書本的全自動一條龍處理 ⚡，書本卡片即時顯示進度`);
    },
    onError: (err) => toast.error('啟動失敗：' + err.message),
  });
  const cancelAutoFull = trpc.smartBookAdmin.cancelAutoFull.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.warning('已發送停止信號，任務將在當前章節完成後停止');
        utils.smartBookAdmin.list.invalidate();
      } else {
        toast.error(data.message);
      }
    },
    onError: (err) => toast.error('停止失敗：' + err.message),
  });
  const setBookCategory = trpc.smartBookAdmin.setBookCategory.useMutation({
    onSuccess: () => { utils.smartBookAdmin.list.invalidate(); toast.success('分類已設定'); setSetCategoryBookId(null); },
    onError: (e) => toast.error('設定分類失敗：' + e.message),
  });

  // 書本排序模式
  const [isSortMode, setIsSortMode] = useState(false);
  const [sortedBookIds, setSortedBookIds] = useState<number[]>([]);
  const [dragSortIdx, setDragSortIdx] = useState<number | null>(null);
  const reorderBooksMutation = trpc.smartBookAdmin.reorderBooks.useMutation({
    onSuccess: () => { utils.smartBookAdmin.list.invalidate(); toast.success('排序已儲存'); setIsSortMode(false); },
    onError: (e) => toast.error('排序失敗：' + e.message),
  });

  // 如果在編輯模式，顯示分割畫面
  if (editingBookId) {
    return <BookEditor bookId={editingBookId} onBack={() => {
      setEditingBookId(null);
      // 如果是從 /admin/smart-books/:bookId 路由進入，返回時導向書本列表
      if (_pathBookId) {
        window.history.pushState({}, '', '/admin/smart-books');
      }
    }} />;
  }

  const statusColor = (status: string) => {
    switch (status) {
      case "ready": return "bg-green-100 text-green-700";
      case "processing": return "bg-blue-100 text-blue-700";
      case "failed": return "bg-red-100 text-red-700";
      default: return "bg-gray-100 text-gray-600";
    }
  };

  const statusLabel = (status: string) => {
    switch (status) {
      case "ready": return "✓ 就緒";
      case "processing": return "⟳ 處理中";
      case "failed": return "✗ 失敗";
      default: return "等待";
    }
  };

  // 分類筛選邏輯
  const filteredBooks = books?.filter(book => {
    if (filterCategoryId === 'all') return true;
    if (filterCategoryId === 'uncategorized') return !(book as any).categoryId;
    return (book as any).categoryId === filterCategoryId;
  })?.sort((a, b) => ((a as any).sortOrder ?? 0) - ((b as any).sortOrder ?? 0));

  // 排序模式下的書本順序
  const sortDisplayBooks = isSortMode && sortedBookIds.length > 0
    ? sortedBookIds.map(id => filteredBooks?.find(b => b.id === id)).filter(Boolean) as typeof filteredBooks
    : filteredBooks;

  const handleSortDragStart = (e: React.DragEvent, idx: number) => {
    e.dataTransfer.setData('text/plain', String(idx));
    setDragSortIdx(idx);
  };
  const handleSortDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (dragSortIdx === null || dragSortIdx === idx) return;
    setSortedBookIds(prev => {
      const next = [...prev];
      const [moved] = next.splice(dragSortIdx, 1);
      next.splice(idx, 0, moved);
      setDragSortIdx(idx);
      return next;
    });
  };
  const handleSortDragEnd = () => setDragSortIdx(null);
  const handleEnterSortMode = () => {
    setSortedBookIds((filteredBooks ?? []).map(b => b.id));
    setIsSortMode(true);
  };
  const handleSaveSort = () => {
    const orders = sortedBookIds.map((id, i) => ({ id, sortOrder: i }));
    reorderBooksMutation.mutate({ orders });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* 頁面標題 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-blue-600" />
            智能書本管理
          </h1>
          <p className="text-gray-500 text-sm mt-1">上傳書本 PDF，AI 自動解析章節，提供學生引導式學習</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setShowCategoryManager(true)}>
            <FolderOpen className="w-4 h-4 mr-1" />
            分類管理
          </Button>
          <Button variant="outline" onClick={() => setShowMerge(true)}>
            <Plus className="w-4 h-4 mr-1" />
            合併多 PDF
          </Button>
          <Button variant="outline" onClick={() => setShowBatchUpload(true)}>
            <Upload className="w-4 h-4 mr-1" />
            批次上傳
          </Button>
          {/* 批次全自動一條龍按鈕：對所有就緒書本觸發全流程 */}
          {books && books.some(b => b.processingStatus === 'ready' && !(b as any).batchQaProgress?.status?.includes('running')) && (
            <Button
              variant="outline"
              className="text-indigo-600 border-indigo-300 hover:bg-indigo-50"
              onClick={() => {
                const readyIds = (books || []).filter(b => b.processingStatus === 'ready').map(b => b.id);
                if (readyIds.length === 0) { toast.error('沒有就緒的書本'); return; }
                setGenStatusBookId(readyIds[0]);
                setGenStages({ qa: true, quiz: true });
                setGenMode('fill');
                setGenStatusDialog({ open: true, bookIds: readyIds, mode: 'batch' });
              }}
              disabled={batchAutoProcess.isPending}
            >
              <Zap className="w-4 h-4 mr-1" />
              批次全自動（{(books || []).filter(b => b.processingStatus === 'ready').length}本）
            </Button>
          )}
          <Button onClick={() => setShowUpload(true)}>
            <Plus className="w-4 h-4 mr-1" />
            上傳書本
          </Button>
        </div>
      </div>

      {/* 分類筛選 Tab */}
      <div className="flex gap-2 mb-4 flex-wrap">
        <button
          onClick={() => setFilterCategoryId('all')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            filterCategoryId === 'all' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          全部（{books?.length || 0}）
        </button>
        {categories?.map(cat => (
          <button
            key={cat.id}
            onClick={() => setFilterCategoryId(cat.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1 ${
              filterCategoryId === cat.id ? 'text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
            style={filterCategoryId === cat.id ? { backgroundColor: cat.color } : {}}
          >
            <span>{cat.icon}</span>
            <span>{cat.name}（{books?.filter(b => (b as any).categoryId === cat.id).length || 0}）</span>
          </button>
        ))}
        <button
          onClick={() => setFilterCategoryId('uncategorized')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            filterCategoryId === 'uncategorized' ? 'bg-gray-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          未分類（{books?.filter(b => !(b as any).categoryId).length || 0}）
        </button>
      </div>

      {/* 排序模式工具列 */}
      {!isSortMode && filterCategoryId !== 'all' && (filteredBooks?.length ?? 0) > 1 && (
        <div className="flex justify-end mb-3">
          <Button variant="outline" size="sm" onClick={handleEnterSortMode}>
            <span className="mr-1">↕️</span>調整書本順序
          </Button>
        </div>
      )}
      {isSortMode && (
        <div className="flex items-center justify-between mb-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2">
          <span className="text-sm text-amber-700">拖拉書本卡片調整順序</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsSortMode(false)}>取消</Button>
            <Button size="sm" onClick={handleSaveSort} disabled={reorderBooksMutation.isPending}>
              {reorderBooksMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : '儲存順序'}
            </Button>
          </div>
        </div>
      )}

      {/* 書本列表 */}
      {isLoading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : filteredBooks?.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">{filterCategoryId === 'all' ? '尚未上傳任何書本' : '此分類尚無書本'}</p>
          <p className="text-sm mt-1">點擊右上角「上傳書本」開始</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(isSortMode ? sortDisplayBooks : filteredBooks)?.map((book, sortIdx) => (
            <div
              key={book.id}
              className={`bg-white border rounded-xl overflow-hidden shadow-sm transition-shadow ${isSortMode ? 'cursor-grab hover:shadow-lg border-amber-300' : 'hover:shadow-md'} ${dragSortIdx === sortIdx ? 'opacity-50' : ''}`}
              draggable={isSortMode}
              onDragStart={isSortMode ? (e) => handleSortDragStart(e, sortIdx) : undefined}
              onDragOver={isSortMode ? (e) => handleSortDragOver(e, sortIdx) : undefined}
              onDragEnd={isSortMode ? handleSortDragEnd : undefined}
            >
              {/* 封面 */}
              <div className="bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center relative" style={{ minHeight: '160px' }}>
                {book.coverImageUrl ? (
                  <img src={book.coverImageUrl} alt={book.title} className="w-full object-contain" style={{ maxHeight: '240px' }} />
                ) : (
                  <BookOpen className="w-16 h-16 text-blue-300" />
                )}
                {/* 狀態徽章 */}
                <div className={`absolute top-2 right-2 text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(book.processingStatus)}`}>
                  {statusLabel(book.processingStatus)}
                </div>
                {/* 公開/私有 快速開關 */}
                <div
                  className="absolute top-2 left-2"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePublicMutation.mutate({ id: book.id, isPublic: !book.isPublic });
                  }}
                  title={book.isPublic ? '點擊關閉（學生不可見）' : '點擊公開（學生可見）'}
                >
                  {togglePublicMutation.isPending && (togglePublicMutation.variables as any)?.id === book.id ? (
                    <Badge className="bg-gray-400 text-white text-xs cursor-wait gap-1">
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />處理中
                    </Badge>
                  ) : book.isPublic ? (
                    <Badge className="bg-green-500 text-white text-xs cursor-pointer hover:bg-green-600 transition-colors">公開 ●</Badge>
                  ) : (
                    <Badge variant="secondary" className="text-xs cursor-pointer hover:bg-gray-300 transition-colors">未公開 ○</Badge>
                  )}
                </div>
              </div>

                {/* 書本資訊 */}
              <div className="p-4">
                {/* 分類標籤 */}
                {(() => {
                  const cat = categories?.find(c => c.id === (book as any).categoryId);
                  return cat ? (
                    <div className="flex items-center gap-1 mb-2">
                      <span className="text-xs px-2 py-0.5 rounded-full text-white flex items-center gap-1" style={{ backgroundColor: cat.color }}>
                        <span>{cat.icon}</span>
                        <span>{cat.name}</span>
                      </span>
                    </div>
                  ) : null;
                })()}
                <h3 className="font-semibold text-sm line-clamp-2 mb-1">{book.title}</h3>
                {book.author
                  ? <p className="text-xs text-blue-600 font-medium mb-2">✍ {book.author} 老師</p>
                  : <p className="text-xs text-red-500 mb-2">⚠ 作者未填，AI 可能亂答</p>
                }
                <div className="flex items-center gap-3 text-xs text-gray-400 mb-3">
                  {book.processingStatus === 'failed' ? (
                    <span className="text-red-500 font-medium">✗ 處理失敗</span>
                  ) : (
                    <span>{book.totalPages || "?"} 頁</span>
                  )}

                </div>
                {book.processingStatus === "processing" && book.processingStep && (
                  <div className="flex items-center gap-2 mb-3">
                    <p className="text-xs text-blue-600 truncate flex-1">{book.processingStep}</p>
                    <button
                      className="text-xs text-red-500 hover:text-red-700 border border-red-200 hover:bg-red-50 rounded px-1.5 py-0.5 shrink-0"
                      title="強制停止正在執行的 Job"
                      onClick={async (e) => {
                        e.stopPropagation();
                        try {
                          await fetch('/api/trpc/smartBookAdmin.forceReady', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ json: { id: book.id } }),
                          });
                          utils.smartBookAdmin.list.invalidate();
                          toast.warning('已強制停止，Job 將在下一批次前中止');
                        } catch (err) {
                          toast.error('停止失敗');
                        }
                      }}
                    >⏹ 停止</button>
                  </div>
                )}
                {/* 全自動處理進度顯示 */}
                {(() => {
                  const prog = (book as any).batchQaProgress;
                  if (!prog || typeof prog !== 'object') return null;
                  if (prog.type !== 'auto_full') return null;
                  if (prog.status === 'error') {
                    return (
                      <div className="flex items-center gap-1.5 text-xs text-red-600 mb-3 bg-red-50 rounded-lg px-2 py-1.5">
                        <span className="shrink-0">⚠</span>
                        <span className="truncate">{prog.errorMessage || '生成任務中斷，請重新觸發'}</span>
                      </div>
                    );
                  }
                  if (prog.status === 'cancelled') {
                    return (
                      <div className="flex items-center gap-1.5 text-xs text-orange-600 mb-3 bg-orange-50 rounded-lg px-2 py-1.5">
                        <span className="shrink-0">⏹</span>
                        <span className="truncate">已停止（已完成 {prog.current}/{prog.total} 章節）</span>
                      </div>
                    );
                  }
                  if (prog.status !== 'running') return null;
                  const phaseLabel: Record<string, string> = {
                    extracting: '提取文字中',
                    detecting: '偵測章節中',
                    processing: '生成內容中',
                  };
                  return (
                    <div className="flex items-center gap-1.5 text-xs text-blue-600 mb-3 bg-blue-50 rounded-lg px-2 py-1.5">
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                      <span className="truncate flex-1">⚡ {phaseLabel[prog.phase] || '全自動處理中'}—{prog.currentStep}</span>
                      {prog.total > 0 && <span className="shrink-0 text-gray-400">{prog.current}/{prog.total}</span>}
                      <button
                        onClick={() => cancelAutoFull.mutate({ bookId: book.id }, {
                          onSuccess: () => { toast.warning('已發送停止信號'); utils.smartBookAdmin.list.invalidate(); }
                        })}
                        disabled={cancelAutoFull.isPending}
                        className="shrink-0 ml-1 px-1.5 py-0.5 bg-red-100 text-red-600 rounded text-xs hover:bg-red-200"
                      >
                        {cancelAutoFull.isPending ? '...' : '⏹ 停止'}
                      </button>
                    </div>
                  );
                })()}
                {(book as any).hasSplitting && (
                  <div className="flex items-center gap-1.5 text-xs text-purple-600 mb-3 bg-purple-50 rounded-lg px-2 py-1.5">
                    <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    <span>AI 拆分章節中，請稍候...</span>
                  </div>
                )}
                {/* 永久統計：完成後顯示耗時 */}
                {(() => {
                  const stats = (book as any).processingStats as { totalSecs?: number; counts?: { chapters?: number; qa?: number; quiz?: number }; completedAt?: number } | null;
                  if (!stats || !stats.totalSecs) return null;
                  const mins = Math.floor(stats.totalSecs / 60);
                  const secs = stats.totalSecs % 60;
                  const timeStr = mins > 0 ? `${mins} 分 ${secs} 秒` : `${secs} 秒`;
                  return (
                    <div className="text-xs text-gray-400 mb-2 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>⏱ 耗時 {timeStr}</span>
                      {stats.counts?.chapters ? <span>📚 {stats.counts.chapters} 章</span> : null}
                      {stats.counts?.qa ? <span>💡 {stats.counts.qa} 知識點</span> : null}
                      {stats.counts?.quiz ? <span>📝 {stats.counts.quiz} 章選擇題</span> : null}
                    </div>
                  );
                })()}

                {/* 操作按鈕 */}
                <div className="flex gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    title="設定分類"
                    onClick={() => setSetCategoryBookId(book.id)}
                  >
                    <Tag className="w-3.5 h-3.5" />
                  </Button>
                  {book.processingStatus === 'failed' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 text-xs text-amber-600 border-amber-200 hover:bg-amber-50"
                      onClick={() => reprocessBook.mutate({ id: book.id })}
                      disabled={reprocessBook.isPending}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1 ${reprocessBook.isPending ? 'animate-spin' : ''}`} />
                      重新處理
                    </Button>
                  )}
                  {/* 全自動一條龍按鈕：就緒且沒有在跑時顯示 */}
                  {book.processingStatus === 'ready' && (() => {
                    const prog = (book as any).batchQaProgress;
                    const isRunning = prog && typeof prog === 'object' && prog.status === 'running';
                    const isDone = prog && typeof prog === 'object' && prog.status === 'done';
                    if (isRunning) return null;
                    return (
                      <Button
                        variant="outline"
                        size="sm"
                        className={`text-xs ${isDone ? 'text-green-600 border-green-300 hover:bg-green-50' : 'text-indigo-600 border-indigo-300 hover:bg-indigo-50'}`}
                        title="全自動一條龍：拆節+知識點+選擇題"
                        onClick={() => {
                          setGenStatusBookId(book.id);
                          setGenStages({ qa: true, quiz: true });
                          setGenMode('fill');
                          setGenStatusDialog({ open: true, bookIds: [book.id], mode: 'single' });
                        }}
                        disabled={batchAutoProcess.isPending}
                      >
                        {isDone ? <CheckCircle className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
                      </Button>
                    );
                  })()}
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1 text-xs"
                    onClick={() => setEditingBookId(book.id)}
                  >
                    <Edit2 className="w-3.5 h-3.5 mr-1" />
                    編輯章節
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => { setSettingsBook(book); setSettingsBookId(book.id); setIsSettingsOpen(true); }}
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-orange-500 hover:text-orange-600 border-orange-200 hover:bg-orange-50"
                    title="簡體轉繁體"
                    onClick={() => setConvertConfirmId(book.id)}
                  >
                    <Languages className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs text-red-500 hover:text-red-600"
                    onClick={() => setDeleteConfirmId(book.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 上傳對話框 */}
      <UploadBookDialog open={showUpload} onClose={() => setShowUpload(false)} />
      <MergePdfsDialog open={showMerge} onClose={() => setShowMerge(false)} />
      <BatchUploadDialog open={showBatchUpload} onClose={() => setShowBatchUpload(false)} onAutoProcessStarted={() => setIsAutoProcessing(true)} />

      {/* 分類管理對話框 */}
      <CategoryManagerDialog open={showCategoryManager} onClose={() => setShowCategoryManager(false)} />

      {/* 設定書本分類對話框 */}
      <Dialog open={!!setCategoryBookId} onOpenChange={() => setSetCategoryBookId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Tag className="w-5 h-5 text-indigo-500" />設定書本分類</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <button
              onClick={() => setBookCategory.mutate({ bookId: setCategoryBookId!, categoryId: null })}
              className={`w-full text-left px-3 py-2 rounded-lg border text-sm hover:bg-gray-50 ${
                !books?.find(b => b.id === setCategoryBookId)?.categoryId ? 'border-indigo-400 bg-indigo-50' : ''
              }`}
            >
              📂 未分類
            </button>
            {categories?.map(cat => (
              <button
                key={cat.id}
                onClick={() => setBookCategory.mutate({ bookId: setCategoryBookId!, categoryId: cat.id })}
                className={`w-full text-left px-3 py-2 rounded-lg border text-sm hover:bg-gray-50 flex items-center gap-2 ${
                  books?.find(b => b.id === setCategoryBookId)?.categoryId === cat.id ? 'border-indigo-400 bg-indigo-50' : ''
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.name}</span>
                <div className="w-3 h-3 rounded-full ml-auto" style={{ backgroundColor: cat.color }} />
              </button>
            ))}
            {(!categories || categories.length === 0) && (
              <p className="text-sm text-gray-400 text-center py-4">尚無分類，請先建立分類</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 設定對話框 */}
      {settingsBook && (
        <BookSettingsDialog
          book={settingsBook}
          open={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          onSaved={(updatedBook) => setSettingsBook(updatedBook)}
        />
      )}

      {/* 簡繁轉換確認 */}
      <AlertDialog open={!!convertConfirmId} onOpenChange={() => setConvertConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Languages className="w-5 h-5 text-orange-500" />
              確認簡體轉繁體
            </AlertDialogTitle>
            <AlertDialogDescription>
              將書本標題、描述、全文及所有章節內容從簡體中文轉換為繁體中文（台灣用語）。
              <br />
              <strong className="text-orange-600">此操作不可逆，轉換後無法還原為簡體。</strong>
              <br />
              內容較多時可能需要數秒，請耐心等待。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-orange-500 hover:bg-orange-600"
              onClick={() => {
                if (convertConfirmId) convertToTraditional.mutate({ bookId: convertConfirmId });
              }}
              disabled={convertToTraditional.isPending}
            >
              {convertToTraditional.isPending ? (
                <><Loader2 className="w-4 h-4 mr-1 animate-spin" />轉換中...</>
              ) : '確認轉換'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 一條龍生成狀態確認對話框 */}
      <Dialog open={!!genStatusDialog?.open} onOpenChange={(open) => { if (!open) { setGenStatusDialog(null); setGenStatusBookId(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-indigo-500" />
              全自動一條龍生成確認
            </DialogTitle>
            <DialogDescription>
              {genStatusDialog?.mode === 'batch'
                ? `共 ${genStatusDialog.bookIds.length} 本書本，請確認生成設定`
                : '請確認生成設定'}
            </DialogDescription>
          </DialogHeader>

          {/* 生成狀態摘要 */}
          {genStatusLoading ? (
            <div className="flex items-center justify-center py-6 text-gray-500">
              <Loader2 className="w-5 h-5 animate-spin mr-2" />載入狀態中...
            </div>
          ) : genStatusData ? (
            <div className="bg-gray-50 rounded-lg p-4 space-y-2 text-sm">
              <div className="font-medium text-gray-700 mb-2">📊 目前完成狀況</div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-md p-3 border">
                  <div className="text-xs text-gray-500 mb-1">📝 知識點生成</div>
                  <div className="flex items-center gap-2">
                    <span className="text-green-600 font-semibold">{(genStatusData as any).qaDone}</span>
                    <span className="text-gray-400">/</span>
                    <span className="text-gray-600">{(genStatusData as any).total} 章</span>
                    {(genStatusData as any).qaDone === (genStatusData as any).total && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                  </div>
                  {(genStatusData as any).qaRemaining > 0 && (
                    <div className="text-xs text-orange-500 mt-1">尚有 {(genStatusData as any).qaRemaining} 章未完成</div>
                  )}
                </div>
                <div className="bg-white rounded-md p-3 border">
                  <div className="text-xs text-gray-500 mb-1">🎯 選擇題生成</div>
                  <div className="flex items-center gap-2">
                    <span className="text-green-600 font-semibold">{(genStatusData as any).quizDone}</span>
                    <span className="text-gray-400">/</span>
                    <span className="text-gray-600">{(genStatusData as any).total} 章</span>
                    {(genStatusData as any).quizDone === (genStatusData as any).total && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                  </div>
                  {(genStatusData as any).quizRemaining > 0 && (
                    <div className="text-xs text-orange-500 mt-1">尚有 {(genStatusData as any).quizRemaining} 章未完成</div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* 生成階段選擇 */}
          <div className="space-y-3">
            <div className="font-medium text-sm text-gray-700">✅ 選擇要生成的階段</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.rawText}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, rawText: !!v }))}
                />
                <span className="text-sm">📄 一鍵提取原文</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.markdown}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, markdown: !!v }))}
                />
                <span className="text-sm">📚 一鍵建庫（Markdown）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.pageCache}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, pageCache: !!v }))}
                />
                <span className="text-sm">⚡ 頁面快取（重點/考點/用例）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.qa}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, qa: !!v }))}
                />
                <span className="text-sm">📝 知識點（Q&A）</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox
                  checked={genStages.quiz}
                  onCheckedChange={(v) => setGenStages(s => ({ ...s, quiz: !!v }))}
                />
                <span className="text-sm">🎯 選擇題</span>
              </label>
            </div>
          </div>

          {/* 生成模式選擇 */}
          <div className="space-y-3">
            <div className="font-medium text-sm text-gray-700">⚙️ 生成模式</div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setGenMode('fill')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  genMode === 'fill' ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">🔄 補齊模式</div>
                <div className="text-xs text-gray-500 mt-1">跳過已完成的章節，只補未完成的</div>
              </button>
              <button
                onClick={() => setGenMode('force')}
                className={`p-3 rounded-lg border-2 text-left transition-colors ${
                  genMode === 'force' ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="font-medium text-sm">🔁 強制重生成</div>
                <div className="text-xs text-gray-500 mt-1">清除舊資料，全部重新生成</div>
              </button>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setGenStatusDialog(null); setGenStatusBookId(null); }}>取消</Button>
            <Button
              disabled={!genStages.rawText && !genStages.markdown && !genStages.pageCache && !genStages.qa && !genStages.quiz}
              className="bg-indigo-600 hover:bg-indigo-700"
              onClick={() => {
                if (!genStatusDialog) return;
                setIsAutoProcessing(true);
                batchAutoProcess.mutate({
                  bookIds: genStatusDialog.bookIds,
                  difficulty: 'mixed',
                  mode: genMode,
                  stages: (Object.entries(genStages) as [string, boolean][]).filter(([, v]) => v).map(([k]) => k) as ('rawText' | 'markdown' | 'pageCache' | 'qa' | 'quiz')[],
                });
                setGenStatusDialog(null);
                setGenStatusBookId(null);
              }}
            >
              <Zap className="w-4 h-4 mr-1" />
              開始生成
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 刪除確認 */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>確認刪除</AlertDialogTitle>
            <AlertDialogDescription>
              刪除後無法復原，包含所有章節、對話記錄和學習進度。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 hover:bg-red-600"
              onClick={() => {
                if (deleteConfirmId) deleteBook.mutate({ id: deleteConfirmId });
                setDeleteConfirmId(null);
              }}
            >
              確認刪除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
