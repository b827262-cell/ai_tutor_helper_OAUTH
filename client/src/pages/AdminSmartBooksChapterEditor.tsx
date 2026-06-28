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

import {
  LOCAL_IMPORT_PAGE_CHUNK_SIZE,
  normalizeLocalChaptersDeep,
  normalizeLocalPages,
  extractLocalChapters,
  extractLocalPages,
  extractPreparedChapterAids,
  extractPreparedLessonPoints,
} from "./AdminSmartBooksTypes";
import type {
  NormalizedChapterImport,
  NormalizedPageImport,
  PreparedChapterAidImport,
} from "./AdminSmartBooksTypes";

export function ChapterJsonImportDialog({
  open,
  isPending,
  onClose,
  onImport,
}: {
  open: boolean;
  isPending: boolean;
  onClose: () => void;
  onImport: (chapters: NormalizedChapterImport[], pages: NormalizedPageImport[], preparedChapterAids: PreparedChapterAidImport[], replaceExisting: boolean, preparedLessonPoints: ReturnType<typeof extractPreparedLessonPoints>, replaceLessonPoints: boolean) => void | Promise<void>;
}) {
  const [chapters, setChapters] = useState<NormalizedChapterImport[]>([]);
  const [pages, setPages] = useState<NormalizedPageImport[]>([]);
  const [preparedChapterAids, setPreparedChapterAids] = useState<PreparedChapterAidImport[]>([]);
  const [preparedLessonPoints, setPreparedLessonPoints] = useState<ReturnType<typeof extractPreparedLessonPoints>>([]);
  const [replaceExisting, setReplaceExisting] = useState(true);
  const [replaceLessonPoints, setReplaceLessonPoints] = useState(true);
  const [fileName, setFileName] = useState("");

  const handleFile = async (file?: File) => {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      const normalized = normalizeLocalChaptersDeep(extractLocalChapters(payload));
      const normalizedPages = normalizeLocalPages(extractLocalPages(payload));
      const prepared = extractPreparedChapterAids(payload);
      const lessonPts = extractPreparedLessonPoints(payload);
      if (normalized.length === 0 && normalizedPages.length === 0 && prepared.length === 0 && lessonPts.length === 0) throw new Error("JSON 裡沒有 chapters、pages、preparedChapterAids 或 preparedLessonPoints 陣列");
      setChapters(normalized);
      setPages(normalizedPages);
      setPreparedChapterAids(prepared);
      setPreparedLessonPoints(lessonPts);
      setFileName(file.name);
      const totalLessonPts = lessonPts.reduce((sum, item) => sum + item.points.length, 0);
      toast.success(`已讀取 ${normalized.length} 個主章節、${normalizedPages.length} 頁內容、${prepared.length} 章預生成內容${lessonPts.length > 0 ? `、${lessonPts.length} 節知識點（共 ${totalLessonPts} 題）` : ''}`);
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
  const totalLessonPoints = preparedLessonPoints.reduce((sum, item) => sum + item.points.length, 0);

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
                {chapters.length} 個主章節，合計 {totalItems} 個章節/小節；{pages.length} 頁內容（TXT {textPages} / MD {mdPages}）；{preparedChapterAids.length} 章預生成內容
                {preparedLessonPoints.length > 0 && (
                  <span className="ml-1 text-amber-600 font-medium">；{preparedLessonPoints.length} 節知識點（共 {totalLessonPoints} 題）</span>
                )}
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
          {preparedLessonPoints.length > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={replaceLessonPoints} onCheckedChange={(checked) => setReplaceLessonPoints(checked === true)} />
              匯入知識點前先清空此書現有知識點（取代模式）
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>取消</Button>
          <Button onClick={() => void onImport(chapters, pages, preparedChapterAids, replaceExisting, preparedLessonPoints, replaceLessonPoints)} disabled={(chapters.length === 0 && pages.length === 0 && preparedChapterAids.length === 0 && preparedLessonPoints.length === 0) || isPending}>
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
export function ChapterEditor({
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
    onMutate: async (vars) => {
      await utils.smartBookAdmin.getById.cancel({ id: bookId });
      const prev = utils.smartBookAdmin.getById.getData({ id: bookId });
      utils.smartBookAdmin.getById.setData({ id: bookId }, (old: any) => {
        if (!old) return old;
        return {
          ...old,
          chapters: old.chapters.map((c: any) =>
            c.id === vars.id ? { ...c, ...vars } : c
          ),
        };
      });
      return { prev };
    },
    onError: (err, _vars, ctx: any) => {
      if (ctx?.prev) utils.smartBookAdmin.getById.setData({ id: bookId }, ctx.prev);
      toast.error(`更新失敗：${err.message}`);
    },
    onSettled: () => { utils.smartBookAdmin.getById.invalidate({ id: bookId }); },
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

  // ===== 單章重新生成知識點 =====
  const [regenLessonChapterId, setRegenLessonChapterId] = useState<number | null>(null);
  const regenSingleChapterLesson = trpc.lessonPointsAdmin.generateByAI.useMutation({
    onSuccess: (data: any) => {
      setRegenLessonChapterId(null);
      toast.success(`知識點重新生成完成！共生成 ${data.generated} 個`);
    },
    onError: (e) => { setRegenLessonChapterId(null); toast.error('重新生成失敗：' + e.message); },
  });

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
  // 主章節順序快速編輯
  const [editingOrderId, setEditingOrderId] = useState<number | null>(null);
  const [editingOrderValue, setEditingOrderValue] = useState(1);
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
  // 主章節批次鎖定狀態
  const [selectedMainIds, setSelectedMainIds] = useState<Set<number>>(new Set());
  const [batchLockPointsInput, setBatchLockPointsInput] = useState(50);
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

  const batchUpdateChapters = trpc.smartBookAdmin.batchUpdateChapters.useMutation({
    onSuccess: (data) => {
      setSelectedMainIds(new Set());
      utils.smartBookAdmin.getById.invalidate({ id: bookId });
      toast.success(`已更新 ${data.updated} 個章節`);
    },
    onError: (err) => toast.error(err.message),
  });

  const chapters = data?.chapters || [];
  // 只顯示主章節（無 parentChapterId）
  const mainChapters = chapters.filter((ch: any) => !ch.parentChapterId);
  // 取得某章節的子節
  const getSubTopics = (chId: number) => chapters.filter((ch: any) => Number(ch.parentChapterId) === Number(chId));
  // 遞迴收集某章節的所有後代 id（不含自己）
  const getAllDescendantIds = (parentId: number): number[] => {
    const children = chapters.filter((c: any) => Number(c.parentChapterId) === Number(parentId));
    return children.flatMap((child: any) => [child.id, ...getAllDescendantIds(child.id)]);
  };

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

  const moveChapterToPosition = (fromIdx: number, toPosition: number) => {
    // toPosition 是 1-based 目標位置
    const toIdx = Math.max(0, Math.min(mainChapters.length - 1, toPosition - 1));
    if (toIdx === fromIdx) return;
    const newOrder = [...mainChapters];
    const [removed] = newOrder.splice(fromIdx, 1);
    newOrder.splice(toIdx, 0, removed);
    const orders = newOrder.map((ch: any, i: number) => ({ id: ch.id, sortOrder: i, chapterNumber: i + 1 }));
    reorderChapters.mutate({ bookId, orders });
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
    replaceExisting: boolean,
    preparedLessonPoints: ReturnType<typeof extractPreparedLessonPoints> = [],
    replaceLessonPoints: boolean = false
  ) => {
    if (pagesToImport.length <= LOCAL_IMPORT_PAGE_CHUNK_SIZE) {
      importLocalPackage.mutate({
        bookId,
        chapters: chaptersToImport,
        pages: pagesToImport,
        preparedChapterAids,
        preparedLessonPoints,
        replaceLessonPoints,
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
          replaceLessonPoints,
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
      toast.success(`匯入完成：${importedChapters} 個章節/小節、${importedPages} 頁原文、${importedPreparedAids} 章預生成內容${importedLessonPoints > 0 ? `、${importedLessonPoints} 個知識點` : ''}`);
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
          <div className="hidden bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-2 space-y-2">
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
          <div className="hidden bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 mb-2 space-y-2">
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
          <>
          {/* 主章節批次操作工具列 */}
          <div className="flex items-center gap-2 px-1 py-1 border-b border-gray-100 mb-1">
            <input
              type="checkbox"
              className="w-3.5 h-3.5 cursor-pointer"
              checked={mainChapters.length > 0 && mainChapters.every((ch: any) => selectedMainIds.has(ch.id))}
              ref={el => { if (el) el.indeterminate = selectedMainIds.size > 0 && !mainChapters.every((ch: any) => selectedMainIds.has(ch.id)); }}
              onChange={e => {
                if (e.target.checked) setSelectedMainIds(new Set(mainChapters.map((ch: any) => ch.id)));
                else setSelectedMainIds(new Set());
              }}
              title="全選/取消全選"
            />
            <span className="text-xs text-gray-400">
              {selectedMainIds.size > 0 ? (() => { const selectedIds = Array.from(selectedMainIds); const allIds = selectedIds.flatMap(id => [id, ...getAllDescendantIds(id)]); const descCount = allIds.length - selectedIds.length; return `已選 ${selectedMainIds.size} 個${chapterLabel}${descCount > 0 ? `（含 ${descCount} 節，共 ${allIds.length} 個）` : ''}`; })() : `全選`}
            </span>
            {selectedMainIds.size > 0 && (
              <>
                <button
                  className="text-xs text-green-600 hover:text-green-800 font-medium px-2 py-0.5 border border-green-300 rounded hover:bg-green-50 disabled:opacity-50"
                  disabled={batchUpdateChapters.isPending}
                  onClick={() => {
                    const selectedIds = Array.from(selectedMainIds);
                    const allIds = selectedIds.flatMap(id => [id, ...getAllDescendantIds(id)]);
                    batchUpdateChapters.mutate({ ids: allIds, accessType: 'free', pointsRequired: 0 });
                  }}
                >
                  🔓 全部免費
                </button>
                <button
                  className="text-xs text-amber-600 hover:text-amber-800 font-medium px-2 py-0.5 border border-amber-300 rounded hover:bg-amber-50 disabled:opacity-50"
                  disabled={batchUpdateChapters.isPending}
                  onClick={() => {
                    const selectedIds = Array.from(selectedMainIds);
                    const allIds = selectedIds.flatMap(id => [id, ...getAllDescendantIds(id)]);
                    batchUpdateChapters.mutate({ ids: allIds, accessType: 'points', pointsRequired: batchLockPointsInput });
                  }}
                >
                  🔒 點數解鎖
                </button>
                <input
                  type="number"
                  min={1}
                  value={batchLockPointsInput}
                  onChange={e => setBatchLockPointsInput(Number(e.target.value) || 50)}
                  className="w-14 text-xs border border-amber-300 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-amber-400"
                  title="點數解鎖所需點數"
                />
                <button
                  className="text-xs text-red-600 hover:text-red-800 font-medium px-2 py-0.5 border border-red-300 rounded hover:bg-red-50 disabled:opacity-50"
                  disabled={batchUpdateChapters.isPending}
                  onClick={() => {
                    const selectedIds = Array.from(selectedMainIds);
                    const allIds = selectedIds.flatMap(id => [id, ...getAllDescendantIds(id)]);
                    batchUpdateChapters.mutate({ ids: allIds, accessType: 'paid' });
                  }}
                >
                  🔒 附費訂閱
                </button>
                <button
                  className="text-xs text-gray-400 hover:text-gray-600 ml-auto"
                  onClick={() => setSelectedMainIds(new Set())}
                >取消選取</button>
              </>
            )}
          </div>
          {mainChapters.map((ch: any) => {
            const subTopics = getSubTopics(ch.id);
            const hasSubs = subTopics.length > 0;
            const isExpanded = expandedId === ch.id;
            const isSplitting = splittingId === ch.id;
            const chPages = (ch.endPage || ch.startPage) - ch.startPage + 1;
            return (
              <div key={ch.id}>
                <div
                  className={`border rounded-lg p-3 transition-colors ${
                    selectedMainIds.has(ch.id) ? "border-amber-300 bg-amber-50" :
                    currentChapter?.id === ch.id ? "border-blue-400 bg-blue-50" : "border-gray-200 bg-white"
                  }`}
                >
                  {editingId === ch.id ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1">
                        <Input
                          value={ocrLoading ? '辨識中...' : editTitle}
                          onChange={e => setEditTitle(e.target.value)}
                          placeholder="章節標題（可貼上截圖自動 OCR）"
                          className="text-sm h-8 flex-1"
                          disabled={ocrLoading}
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
                                    setEditTitle(result.text);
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
                                      setEditTitle(result.text);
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
                        {ocrLoading && <Loader2 className="w-4 h-4 animate-spin text-blue-500 shrink-0" />}
                      </div>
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
                        <input
                          type="checkbox"
                          className="w-3.5 h-3.5 shrink-0 mt-1 cursor-pointer"
                          checked={selectedMainIds.has(ch.id)}
                          onChange={e => {
                            const next = new Set(selectedMainIds);
                            if (e.target.checked) next.add(ch.id);
                            else next.delete(ch.id);
                            setSelectedMainIds(next);
                          }}
                          onClick={e => e.stopPropagation()}
                        />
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
                          <Button
                            variant="ghost"
                            size="icon"
                            className={`h-7 w-7 ${ch.isEnabled !== 0 ? 'text-green-500 hover:text-green-700' : 'text-gray-300 hover:text-gray-500'}`}
                            onClick={() => updateChapter.mutate({ id: ch.id, isEnabled: ch.isEnabled === 0 })}
                            title={ch.isEnabled !== 0 ? '點擊關閉（學生看不到）' : '點擊開放（學生可看）'}
                          >
                            {ch.isEnabled !== 0 ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </Button>
                          {/* 鎖定設定按鈕 */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className={`h-7 w-7 ${
                              ch.accessType === 'free' ? 'text-gray-400 hover:text-gray-600'
                              : ch.accessType === 'points' ? 'text-amber-500 hover:text-amber-700'
                              : 'text-red-500 hover:text-red-700'
                            }`}
                            title={`存取：${ch.accessType === 'free' ? '免費' : ch.accessType === 'points' ? `點數解鎖(${ch.pointsRequired}點)` : '附費訂閱'} — 點擊切換`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const cur = ch.accessType || 'free';
                              const next = cur === 'free' ? 'points' : cur === 'points' ? 'paid' : 'free';
                              const pts = next === 'points' ? (ch.pointsRequired > 0 ? ch.pointsRequired : 50) : 0;
                              // 遞迴收集所有後代 id（章 + 節）
                              const allChildIds = getAllDescendantIds(ch.id);
                              // 把自己也加入批次更新，一次 API 呼叫更新所有層級
                              const allIds = [ch.id, ...allChildIds];
                              console.log('[ch lock] ch.id:', ch.id, 'allChildIds:', allChildIds, 'allIds:', allIds, 'next:', next);
                              batchUpdateChapters.mutate({ ids: allIds, accessType: next, pointsRequired: pts });
                            }}
                          >
                            {ch.accessType === 'free'
                              ? <Unlock className="w-3.5 h-3.5" />
                              : <Lock className="w-3.5 h-3.5" />}
                          </Button>
                          {/* 點數解鎖時顯示點數輸入 */}
                          {ch.accessType === 'points' && (
                            <input
                              type="number"
                              min={1}
                              value={ch.pointsRequired}
                              className="w-12 text-xs border border-amber-300 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-amber-400"
                              onClick={e => e.stopPropagation()}
                              onChange={e => {
                                const val = Number(e.target.value);
                                if (val > 0) updateChapter.mutate({ id: ch.id, pointsRequired: val });
                              }}
                              title="解鎖所需點數"
                            />
                          )}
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
                          {editingOrderId === ch.id ? (
                            <input
                              autoFocus
                              type="number"
                              min={1}
                              max={mainChapters.length}
                              value={editingOrderValue}
                              onChange={e => setEditingOrderValue(Number(e.target.value))}
                              onBlur={() => {
                                moveChapterToPosition(mainChapters.indexOf(ch), editingOrderValue);
                                setEditingOrderId(null);
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  moveChapterToPosition(mainChapters.indexOf(ch), editingOrderValue);
                                  setEditingOrderId(null);
                                } else if (e.key === 'Escape') {
                                  setEditingOrderId(null);
                                }
                              }}
                              className="w-10 h-7 text-xs border border-violet-300 rounded px-1 text-center focus:outline-none focus:ring-1 focus:ring-violet-400"
                            />
                          ) : (
                            <button
                              type="button"
                              className="w-7 h-7 text-xs text-gray-400 hover:text-violet-600 hover:bg-violet-50 rounded transition-colors"
                              title="點擊直接輸入目標順序"
                              onClick={() => { setEditingOrderId(ch.id); setEditingOrderValue(mainChapters.indexOf(ch) + 1); }}
                            >
                              {mainChapters.indexOf(ch) + 1}
                            </button>
                          )}
                          <Button
                            variant="ghost" size="icon"
                            className="h-7 w-7 text-gray-400 hover:text-gray-600"
                            disabled={mainChapters.indexOf(ch) === mainChapters.length - 1 || reorderChapters.isPending}
                            onClick={() => moveChapter(mainChapters.indexOf(ch), 1)}
                            title="下移章節"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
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
                          {/* 🧠 單章重新生成知識點 */}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-amber-500 hover:text-amber-700"
                            title="清除此章舊知識點，重新生成概念理解型知識點"
                            disabled={regenLessonChapterId === ch.id}
                            onClick={() => {
                              if (!window.confirm(`確定清除「${ch.title}」的舊知識點並重新生成？`)) return;
                              setRegenLessonChapterId(ch.id);
                              regenSingleChapterLesson.mutate({
                                bookId,
                                chapterId: ch.id,
                                count: 8,
                                replaceExisting: true,
                              });
                            }}
                          >
                            {regenLessonChapterId === ch.id
                              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              : <Sparkles className="w-3.5 h-3.5" />}
                          </Button>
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
                        {/* 鎖定設定按鈕 */}
                        <Button
                          variant="ghost"
                          size="icon"
                           className={`h-6 w-6 shrink-0 ${
                             st.accessType === 'free' ? 'text-gray-400 hover:text-gray-600'
                            : st.accessType === 'points' ? 'text-amber-500 hover:text-amber-700'
                            : 'text-red-500 hover:text-red-700'
                          }`}
                          title={`存取：${st.accessType === 'free' ? '免費' : st.accessType === 'points' ? `點數解鎖(${st.pointsRequired}點)` : '附費訂閱'} — 點擊切換`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const cur = st.accessType || 'free';
                            const next = cur === 'free' ? 'points' : cur === 'points' ? 'paid' : 'free';
                            const pts = next === 'points' ? (st.pointsRequired > 0 ? st.pointsRequired : 50) : 0;
                            // 遞迴收集所有後代 id（節）
                            const allChildIds = getAllDescendantIds(st.id);
                            const allIds = [st.id, ...allChildIds];
                            batchUpdateChapters.mutate({ ids: allIds, accessType: next, pointsRequired: pts });
                          }}
                        >
                          {st.accessType === 'free'
                            ? <Unlock className="w-3 h-3" />
                            : <Lock className="w-3 h-3" />}
                        </Button>
                        {/* 點數解鎖時顯示點數輸入 */}
                        {st.accessType === 'points' && (
                          <input
                            type="number"
                            min={1}
                            value={st.pointsRequired}
                            className="w-10 text-xs border border-amber-300 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-amber-400 shrink-0"
                            onClick={e => e.stopPropagation()}
                            onChange={e => {
                              const val = Number(e.target.value);
                              if (val > 0) updateChapter.mutate({ id: st.id, pointsRequired: val });
                            }}
                            title="解鎖所需點數"
                          />
                        )}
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
                              {/* 鎖定設定按鈕 */}
                              <Button
                                variant="ghost"
                                size="icon"
                                 className={`h-5 w-5 shrink-0 ${
                                   sec.accessType === 'free' ? 'text-gray-400 hover:text-gray-600'
                                  : sec.accessType === 'points' ? 'text-amber-500 hover:text-amber-700'
                                  : 'text-red-500 hover:text-red-700'
                                }`}
                                title={`存取：${sec.accessType === 'free' ? '免費' : sec.accessType === 'points' ? `點數解鎖(${sec.pointsRequired}點)` : '附費訂閱'} — 點擊切換`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const cur = sec.accessType || 'free';
                                  const next = cur === 'free' ? 'points' : cur === 'points' ? 'paid' : 'free';
                                  const pts = next === 'points' ? (sec.pointsRequired > 0 ? sec.pointsRequired : 50) : 0;
                                  updateChapter.mutate({ id: sec.id, accessType: next, pointsRequired: pts });
                                }}
                              >
                                {sec.accessType === 'free'
                                  ? <Unlock className="w-2.5 h-2.5" />
                                  : <Lock className="w-2.5 h-2.5" />}
                              </Button>
                              {/* 點數解鎖時顯示點數輸入 */}
                              {sec.accessType === 'points' && (
                                <input
                                  type="number"
                                  min={1}
                                  value={sec.pointsRequired}
                                  className="w-9 text-xs border border-amber-300 rounded px-1 py-0.5 text-center focus:outline-none focus:ring-1 focus:ring-amber-400 shrink-0"
                                  onClick={e => e.stopPropagation()}
                                  onChange={e => {
                                    const val = Number(e.target.value);
                                    if (val > 0) updateChapter.mutate({ id: sec.id, pointsRequired: val });
                                  }}
                                  title="解鎖所需點數"
                                />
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
        }
        </>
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
