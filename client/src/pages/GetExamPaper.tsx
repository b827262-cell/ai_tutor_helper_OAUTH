/**
 * 高點考古題學習頁面
 * 1. 入口頁：右上角「我的最愛」「考古題筆記」並排按鈕（下拉面板），步驟說明，貼入 PDF 網址
 * 2. 閱讀器頁：嵌入 PdfViewer，工具列有截圖問 AI、貼回 AI 筆記、我的最愛
 */
import { useState, useRef, lazy, Suspense, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ArrowLeft, ExternalLink, FileText, Camera, BookmarkPlus,
  X, Loader2, Save, Check, Star, BookOpen, Search, Trash2, Edit2, PenLine,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { EXTERNAL_AIS } from "@/lib/externalAIs";
import { Streamdown } from "streamdown";

// ─── 考古題我的最愛 (localStorage) ───────────────────────
const EXAM_FAVORITES_KEY = 'ibrain_exam_favorites';
type ExamFavorite = { id: string; label: string; url: string; addedAt: number };
function getExamFavorites(): ExamFavorite[] {
  try { const s = localStorage.getItem(EXAM_FAVORITES_KEY); if (s) return JSON.parse(s); } catch {}
  return [];
}
function saveExamFavorites(favs: ExamFavorite[]): void {
  localStorage.setItem(EXAM_FAVORITES_KEY, JSON.stringify(favs));
}

const PdfViewer = lazy(() => import("@/components/PdfViewer"));
const OcrSelectionBox = lazy(() => import("@/components/OcrSelectionBox"));

// ─── 貼回筆記卡片型別 ─────────────────────────────────────
type PasteCard = { id: string; content: string; saving: boolean; saved: boolean };

// ─── 解析 Prompt ─────────────────────────────────────────
const ANALYZE_PROMPTS = {
  brief: '請先辨識圖片中的文字內容，將辨識結果完整列出。再精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（精簡條列解答）',
  detail: '請先辨識圖片中的文字內容，將辨識結果完整列出。再判斷這是「解題題目」還是「觀念說明」，並給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（解題或觀念說明）',
  plain: '請辨識圖片中的文字內容，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
  keypoints: '請辨識圖片中的文字內容，分析這段內容在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
};

// ─── 主元件 ──────────────────────────────────────────────
export default function GetExamPaper() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // ── 入口頁狀態 ──
  const [pdfUrl, setPdfUrl] = useState("");
  const [readerUrl, setReaderUrl] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<ExamFavorite[]>(() => getExamFavorites());
  const [editingFavId, setEditingFavId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");
  const [favSearch, setFavSearch] = useState("");
  const [showFavPanel, setShowFavPanel] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  // ── 考古題筆記面板狀態 ──
  const [notesSearch, setNotesSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null | undefined>(undefined); // undefined=全部
  const [quickPasteContent, setQuickPasteContent] = useState("");
  const [quickPasteTag, setQuickPasteTag] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  // 儲存筆記時的標籤輸入（閱讀器內）
  const [readerNoteTag, setReaderNoteTag] = useState("");
  const [showReaderTagSuggestions, setShowReaderTagSuggestions] = useState(false);

  // ── 閱讀器狀態 ──
  const [currentPage, setCurrentPage] = useState(1);
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteCards, setPasteCards] = useState<PasteCard[]>([]);
  const [newCardContent, setNewCardContent] = useState("");

  // ── 截圖問 AI 狀態 ──
  const [isOcrMode, setIsOcrMode] = useState(false);
  const [ocrBoxSize, setOcrBoxSize] = useState({ width: 0, height: 0 });
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [showAiDialog, setShowAiDialog] = useState(false);
  const [promptMode, setPromptMode] = useState<'brief' | 'detail' | 'plain' | 'keypoints'>('detail');

  // ── Refs ──
  const pdfAreaRef = useRef<HTMLDivElement>(null);
  const pdfViewportCaptureFnRef = useRef<(() => string | null) | null>(null);
  const favPanelRef = useRef<HTMLDivElement>(null);
  const notesPanelRef = useRef<HTMLDivElement>(null);

  // ── 儲存筆記 mutation ──
  const saveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
    },
  });

  // ── 考古題筆記查詢 ──
  const [notesPage] = useState(1);
  const { data: examNotes, isLoading: notesLoading } = trpc.savedNotes.list.useQuery(
    {
      folderName: '高點考古題',
      page: notesPage,
      pageSize: 50,
      keyword: notesSearch || undefined,
      examTag: selectedTag,
    },
    { enabled: showNotesPanel || !readerUrl }
  );

  // ── 考古題標籤查詢 ──
  const { data: examTags } = trpc.savedNotes.getExamTags.useQuery(undefined, {
    enabled: showNotesPanel,
  });

  const deleteNoteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => { utils.savedNotes.list.invalidate(); utils.savedNotes.totalCount.invalidate(); },
  });

  // ── 快速貼入筆記（在面板直接貼入）──
  const quickSaveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
      setQuickPasteContent("");
      setQuickPasteTag("");
      toast.success("已儲存到「高點考古題」筆記！");
    },
    onError: () => toast.error("儲存失敗，請稍後再試"),
  });

  // ── 點擊外部關閉下拉面板 ──
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      // 檢查是否點擊到標記為面板內部的元素（包含 fixed 定位的面板）
      const isInsideFav = (e.target as Element)?.closest?.('[data-panel="fav"]');
      const isInsideNotes = (e.target as Element)?.closest?.('[data-panel="notes"]');
      if (!isInsideFav) setShowFavPanel(false);
      if (!isInsideNotes) setShowNotesPanel(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── 最愛 helper ──
  const handleRemoveFavorite = useCallback((id: string) => {
    setFavorites(prev => {
      const updated = prev.filter(f => f.id !== id);
      saveExamFavorites(updated);
      return updated;
    });
  }, []);

  // ── ResizeObserver 追蹤 pdfAreaRef 容器尺寸 ──
  useEffect(() => {
    const el = pdfAreaRef.current;
    if (!el) return;
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        setOcrBoxSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    ro.observe(el);
    setOcrBoxSize({ width: el.clientWidth, height: el.clientHeight });
    return () => ro.disconnect();
  }, [readerUrl]);

  // ── 截圖後裁切邏輯 ──
  const handleOcrConfirm = useCallback(async (selRect: { x: number; y: number; width: number; height: number }) => {
    setIsOcrMode(false);
    const fullDataUrl = pdfViewportCaptureFnRef.current?.();
    if (!fullDataUrl) { toast.error('截圖失敗，請重試'); return; }
    try {
      const img = new Image();
      img.src = fullDataUrl;
      await new Promise(resolve => { img.onload = resolve; });

      const container = pdfAreaRef.current;
      const pdfCanvas = container?.querySelector('canvas:not([style*="position: absolute"])') as HTMLCanvasElement | null
        ?? container?.querySelectorAll('canvas')[0] as HTMLCanvasElement | null;

      let cropX: number, cropY: number, cropW: number, cropH: number;

      if (pdfCanvas && container) {
        const canvasRect = pdfCanvas.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        const selScreenX = containerRect.left + (selRect.x / 100) * containerRect.width;
        const selScreenY = containerRect.top + (selRect.y / 100) * containerRect.height;
        const selScreenW = (selRect.width / 100) * containerRect.width;
        const selScreenH = (selRect.height / 100) * containerRect.height;
        const relX = (selScreenX - canvasRect.left) / canvasRect.width;
        const relY = (selScreenY - canvasRect.top) / canvasRect.height;
        const relW = selScreenW / canvasRect.width;
        const relH = selScreenH / canvasRect.height;
        cropX = Math.round(relX * img.width);
        cropY = Math.round(relY * img.height);
        cropW = Math.round(relW * img.width);
        cropH = Math.round(relH * img.height);
      } else {
        cropX = Math.round(img.width * selRect.x / 100);
        cropY = Math.round(img.height * selRect.y / 100);
        cropW = Math.round(img.width * selRect.width / 100);
        cropH = Math.round(img.height * selRect.height / 100);
      }

      cropX = Math.max(0, Math.min(cropX, img.width - 1));
      cropY = Math.max(0, Math.min(cropY, img.height - 1));
      cropW = Math.max(1, Math.min(cropW, img.width - cropX));
      cropH = Math.max(1, Math.min(cropH, img.height - cropY));

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cropW;
      cropCanvas.height = cropH;
      const ctx = cropCanvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cropW, cropH);
      ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
      const croppedDataUrl = cropCanvas.toDataURL('image/png');

      let clipboardCopied = false;
      try {
        await new Promise<void>((resolve) => {
          cropCanvas.toBlob(async (blob) => {
            if (blob && navigator.clipboard?.write) {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                clipboardCopied = true;
              } catch { /* 静默失敗 */ }
            }
            resolve();
          }, 'image/png');
        });
      } catch { /* 静默失敗 */ }

      setScreenshotDataUrl(croppedDataUrl);
      setShowAiDialog(true);
      if (clipboardCopied) {
        toast.success('截圖已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
      } else {
        toast.success('截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
      }
    } catch { toast.error('截圖處理失敗'); }
  }, []);

  // ── 新增貼回筆記卡片 ──
  const handleAddCard = async () => {
    if (!newCardContent.trim()) return;
    const content = newCardContent.trim();
    setNewCardContent("");
    const tag = readerNoteTag.trim() || undefined;
    setReaderNoteTag("");
    const id = Date.now().toString();
    setPasteCards(prev => [...prev, { id, content, saving: true, saved: false }]);
    try {
      await saveNoteMutation.mutateAsync({
        title: `高點考古題 第${currentPage}頁 ${new Date().toLocaleDateString('zh-TW')}`,
        content,
        folderName: '高點考古題',
        pdfPage: currentPage,
        examTag: tag,
      });
      setPasteCards(prev => prev.map(c => c.id === id ? { ...c, saving: false, saved: true } : c));
      toast.success("已儲存到「高點考古題」筆記！");
    } catch {
      setPasteCards(prev => prev.map(c => c.id === id ? { ...c, saving: false } : c));
      toast.error("儲存失敗，請稍後再試");
    }
  };

  // ── 在筆記面板內快速貼入儲存 ──
  const handleQuickSaveNote = () => {
    if (!quickPasteContent.trim()) return;
    quickSaveNoteMutation.mutate({
      title: `高點考古題 ${new Date().toLocaleDateString('zh-TW')}`,
      content: quickPasteContent.trim(),
      folderName: '高點考古題',
      examTag: quickPasteTag.trim() || undefined,
    });
  };

  // ── 進入閱讀器 ──
  const handleOpenReader = (url?: string) => {
    const target = (url ?? pdfUrl).trim();
    if (!target) { toast.error("請先貼上考古題 PDF 網址"); return; }
    if (!target.toLowerCase().includes(".pdf") && !target.toLowerCase().includes("download")) {
      toast.error("請確認網址是 PDF 格式"); return;
    }
    setReaderUrl(target);
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
  };

  // ─── 右上角並排按鈕（入口頁用） ───────────────────────────
  const TopRightButtons = () => (
    <div className="absolute top-4 right-4 flex items-center gap-2 z-20">
      {/* 我的最愛按鈕 */}
      <div ref={favPanelRef} data-panel="fav" className="relative">
        <button
          onClick={() => { setShowFavPanel(v => !v); setShowNotesPanel(false); }}
          className={`flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border font-medium transition-colors shadow-sm ${
            showFavPanel
              ? 'bg-yellow-500 text-white border-yellow-500'
              : 'bg-white text-yellow-600 border-yellow-300 hover:bg-yellow-50'
          }`}
        >
          <Star className="w-3.5 h-3.5" fill={showFavPanel ? 'currentColor' : 'none'} />
          我的最愛
          {favorites.length > 0 && (
            <span className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${showFavPanel ? 'bg-white/30 text-white' : 'bg-yellow-100 text-yellow-700'}`}>
              {favorites.length}
            </span>
          )}
        </button>

        {/* 我的最愛下拉面板 — 固定在頁面頂部置中 */}
        {showFavPanel && (
          <div data-panel="fav" className="fixed top-16 left-1/2 -translate-x-1/2 w-full bg-white rounded-2xl border border-yellow-200 shadow-xl z-50 overflow-hidden" style={{maxWidth:'672px'}}>
            <div className="px-4 py-3 border-b border-yellow-100 bg-yellow-50">
              <p className="text-sm font-semibold text-yellow-800 mb-2">⭐ 我的最愛考古題</p>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <input
                  value={favSearch}
                  onChange={e => setFavSearch(e.target.value)}
                  placeholder="搜尋名稱或網址..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-yellow-200 bg-white focus:outline-none focus:ring-1 focus:ring-yellow-400"
                />
              </div>
            </div>
            <div className="max-h-72 overflow-y-auto">
              {favorites.length === 0 ? (
                <div className="py-8 text-center">
                  <Star className="w-8 h-8 text-yellow-200 mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground">還沒有最愛考古題</p>
                  <p className="text-[10px] text-muted-foreground/60 mt-1">開啟 PDF 後點工具列星星加入</p>
                </div>
              ) : (() => {
                const filtered = favorites.filter(f =>
                  f.label.toLowerCase().includes(favSearch.toLowerCase()) ||
                  f.url.toLowerCase().includes(favSearch.toLowerCase())
                );
                return filtered.length === 0 ? (
                  <div className="py-6 text-center text-xs text-muted-foreground">找不到符合的結果</div>
                ) : (
                  <div className="p-2 space-y-1">
                    {filtered.map(fav => (
                      <div key={fav.id} className="flex items-center gap-1.5 p-2 rounded-xl hover:bg-yellow-50 group">
                        {editingFavId === fav.id ? (
                          <>
                            <input
                              autoFocus
                              value={editingLabel}
                              onChange={e => setEditingLabel(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  const updated = favorites.map(f => f.id === fav.id ? { ...f, label: editingLabel.trim() || f.label } : f);
                                  setFavorites(updated); saveExamFavorites(updated); setEditingFavId(null);
                                } else if (e.key === 'Escape') setEditingFavId(null);
                              }}
                              className="flex-1 text-xs border border-yellow-300 rounded-lg px-2 py-1 bg-white"
                            />
                            <button onClick={() => { const updated = favorites.map(f => f.id === fav.id ? { ...f, label: editingLabel.trim() || f.label } : f); setFavorites(updated); saveExamFavorites(updated); setEditingFavId(null); }} className="text-green-600 p-1 rounded hover:bg-green-50">✓</button>
                            <button onClick={() => setEditingFavId(null)} className="text-muted-foreground p-1 rounded hover:bg-gray-100">✕</button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => { setShowFavPanel(false); handleOpenReader(fav.url); }}
                              className="flex-1 text-left min-w-0"
                            >
                              <p className="text-xs font-medium text-foreground truncate">{fav.label}</p>
                              <p className="text-[10px] text-muted-foreground font-mono truncate">{fav.url}</p>
                            </button>
                            <button
                              onClick={() => { setEditingFavId(fav.id); setEditingLabel(fav.label); }}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-yellow-100 text-muted-foreground transition-opacity"
                              title="重新命名"
                            ><Edit2 className="w-3 h-3" /></button>
                            <button
                              onClick={() => handleRemoveFavorite(fav.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 text-red-400 transition-opacity"
                              title="移除"
                            ><Trash2 className="w-3 h-3" /></button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        )}
      </div>

      {/* 考古題筆記按鈕 */}
      <div ref={notesPanelRef} data-panel="notes" className="relative static">
        <button
          onClick={() => { setShowNotesPanel(v => !v); setShowFavPanel(false); }}
          className={`flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border font-medium transition-colors shadow-sm ${
            showNotesPanel
              ? 'bg-amber-500 text-white border-amber-500'
              : 'bg-white text-amber-600 border-amber-300 hover:bg-amber-50'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          考古題筆記
          {(examNotes as any)?.length > 0 && (
            <span className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${showNotesPanel ? 'bg-white/30 text-white' : 'bg-amber-100 text-amber-700'}`}>
              {(examNotes as any).length}
            </span>
          )}
        </button>

        {/* 考古題筆記下拉面板 — 固定在頁面頂部，與內容等寬置中，Tab 分頁 */}
        {showNotesPanel && (
          <div data-panel="notes" className="fixed top-16 left-1/2 -translate-x-1/2 w-full max-w-2xl bg-white rounded-2xl border border-amber-200 shadow-xl z-50 overflow-hidden flex flex-col" style={{maxWidth:'672px', maxHeight:'82vh'}}>
            {/* 標題列 */}
            <div className="px-4 pt-3 pb-2 border-b border-amber-100 bg-amber-50 flex-shrink-0">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-amber-800">📝 考古題筆記</p>
                <button onClick={() => setShowNotesPanel(false)} className="text-muted-foreground hover:text-foreground p-1"><X className="w-4 h-4" /></button>
              </div>
              <Tabs defaultValue="browse" className="w-full">
                <TabsList className="w-full mb-0">
                  <TabsTrigger value="browse" className="flex-1 gap-1.5 text-xs"><BookOpen className="w-3.5 h-3.5" />瀏覽筆記</TabsTrigger>
                  <TabsTrigger value="add" className="flex-1 gap-1.5 text-xs"><PenLine className="w-3.5 h-3.5" />貼入新筆記</TabsTrigger>
                </TabsList>

                {/* ── Tab 1：瀏覽筆記 ── */}
                <TabsContent value="browse" className="mt-0">
                  {/* 搜尋框 */}
                  <div className="relative mt-2">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input
                      value={notesSearch}
                      onChange={e => setNotesSearch(e.target.value)}
                      placeholder="搜尋筆記標題、內容、標籤..."
                      className="pl-8 text-xs h-8 border-amber-200 focus-visible:border-amber-400"
                    />
                  </div>
                  {/* 標籤篩選列 */}
                  {examTags && examTags.length > 0 && (
                    <div className="flex gap-1.5 mt-2 flex-wrap">
                      <button
                        onClick={() => setSelectedTag(undefined)}
                        className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                          selectedTag === undefined ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-600 border-amber-300 hover:bg-amber-50'
                        }`}
                      >全部</button>
                      {examTags.map((t: any) => (
                        <button
                          key={t.examTag}
                          onClick={() => setSelectedTag(selectedTag === t.examTag ? undefined : t.examTag)}
                          className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                            selectedTag === t.examTag ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-600 border-amber-300 hover:bg-amber-50'
                          }`}
                        >{t.examTag} <span className="opacity-60">({t.count})</span></button>
                      ))}
                    </div>
                  )}
                  {/* 筆記列表（可捲動） */}
                  <div className="overflow-y-auto" style={{maxHeight:'calc(82vh - 220px)'}}>
                    {notesLoading ? (
                      <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-amber-400" /></div>
                    ) : !examNotes || (examNotes as any[]).length === 0 ? (
                      <div className="py-8 text-center">
                        <BookOpen className="w-8 h-8 text-amber-200 mx-auto mb-2" />
                        <p className="text-xs text-muted-foreground">{notesSearch || selectedTag !== undefined ? '找不到符合條件的筆記' : '還沒有考古題筆記'}</p>
                        <p className="text-[10px] text-muted-foreground/60 mt-1">切換到「貼入新筆記」頁籤新增筆記</p>
                      </div>
                    ) : (
                      <div className="p-2 space-y-2">
                        {(examNotes as any[]).map((note: any) => (
                          <div key={note.id} className="p-3 rounded-xl bg-amber-50 border border-amber-100 group">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-xs font-medium text-foreground truncate">{note.title}</p>
                                  {note.examTag && (
                                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-700 font-medium flex-shrink-0">{note.examTag}</span>
                                  )}
                                </div>
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                  {new Date(note.createdAt).toLocaleDateString('zh-TW')}
                                </p>
                              </div>
                              <button
                                onClick={() => { if (confirm('確定刪除這則筆記？')) deleteNoteMutation.mutate({ id: note.id }); }}
                                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-50 text-red-400 transition-opacity flex-shrink-0"
                              ><Trash2 className="w-3 h-3" /></button>
                            </div>
                            <div className="text-xs text-muted-foreground mt-1.5 prose prose-xs max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-p:my-1 prose-li:my-0.5 prose-ul:my-1 prose-ol:my-1">
                              <Streamdown>{note.content}</Streamdown>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ── Tab 2：貼入新筆記 ── */}
                <TabsContent value="add" className="mt-0 pb-3">
                  <div className="flex flex-col gap-2 mt-2">
                    <Textarea
                      value={quickPasteContent}
                      onChange={e => setQuickPasteContent(e.target.value)}
                      placeholder="將 AI 解答貼入此處..."
                      className="text-xs resize-none bg-white"
                      style={{ height: '200px', overflowY: 'auto' }}
                    />
                    {/* 標籤輸入 */}
                    <div className="relative">
                      <Input
                        value={quickPasteTag}
                        onChange={e => { setQuickPasteTag(e.target.value); setShowTagSuggestions(true); }}
                        onFocus={() => setShowTagSuggestions(true)}
                        onBlur={() => setTimeout(() => setShowTagSuggestions(false), 150)}
                        placeholder="分類標籤（如：台大115年、115年會計）—可不填"
                        className="text-xs h-8 border-amber-200"
                      />
                      {/* 標籤建議下拉 */}
                      {showTagSuggestions && examTags && examTags.length > 0 && (
                        <div className="absolute bottom-full left-0 right-0 mb-1 bg-white border border-amber-200 rounded-lg shadow-lg z-10 max-h-32 overflow-y-auto">
                          {examTags
                            .filter((t: any) => !quickPasteTag || t.examTag.includes(quickPasteTag))
                            .map((t: any) => (
                              <button
                                key={t.examTag}
                                onMouseDown={() => { setQuickPasteTag(t.examTag); setShowTagSuggestions(false); }}
                                className="w-full text-left px-3 py-1.5 text-xs hover:bg-amber-50 flex items-center justify-between"
                              >
                                <span>{t.examTag}</span>
                                <span className="text-[10px] text-muted-foreground">{t.count} 則</span>
                              </button>
                            ))
                          }
                        </div>
                      )}
                    </div>
                    <Button
                      onClick={handleQuickSaveNote}
                      disabled={!quickPasteContent.trim() || quickSaveNoteMutation.isPending}
                      size="sm"
                      className="w-full gap-1.5"
                    >
                      {quickSaveNoteMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      儲存筆記
                    </Button>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────
  // 閱讀器模式
  // ─────────────────────────────────────────────────────────
  if (readerUrl) {
    const allAIs = EXTERNAL_AIS.filter(ai => !ai.hidden);
    const isCurrentFav = favorites.some(f => f.url === readerUrl);

    const handleAddFavorite = () => {
      const label = prompt('請輸入這份考古題的名稱（例如：114年中級會計學）：', '');
      if (!label || !label.trim()) return;
      const newFav: ExamFavorite = { id: Date.now().toString(), label: label.trim(), url: readerUrl!, addedAt: Date.now() };
      const updated = [newFav, ...favorites];
      setFavorites(updated);
      saveExamFavorites(updated);
      toast.success(`已加入我的最愛：${label.trim()}`);
    };

    const promptText = ANALYZE_PROMPTS[promptMode];

    return (
      <div className="flex flex-col h-screen bg-gray-100 dark:bg-gray-900 overflow-hidden">
        {/* 頂部工具列 */}
        <div className="flex items-center gap-2 px-3 py-2 bg-card border-b border-border flex-shrink-0">
          <button
            onClick={() => { setReaderUrl(null); setShowPastePanel(false); setPasteCards([]); setIsOcrMode(false); setShowAiDialog(false); setScreenshotDataUrl(null); }}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">返回</span>
          </button>
          <div className="w-px h-5 bg-border mx-1 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">📄 高點考古題</p>
            <p className="text-[10px] text-muted-foreground truncate">{readerUrl}</p>
          </div>

          {/* 加入最愛按鈕 */}
          <button
            onClick={isCurrentFav ? undefined : handleAddFavorite}
            title={isCurrentFav ? '已在我的最愛' : '加入我的最愛'}
            className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
              isCurrentFav
                ? 'bg-yellow-100 text-yellow-600 border-yellow-300 cursor-default'
                : 'text-yellow-600 border-yellow-300 hover:bg-yellow-50'
            }`}
          >
            <Star className="w-3.5 h-3.5" fill={isCurrentFav ? 'currentColor' : 'none'} />
            <span className="hidden sm:inline">{isCurrentFav ? '已加入' : '加入最愛'}</span>
          </button>

          {/* 截圖問 AI 按鈕 */}
          <button
            onClick={() => { setIsOcrMode(v => !v); setShowAiDialog(false); }}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition-colors flex-shrink-0 ${
              isOcrMode
                ? 'bg-violet-700 text-white'
                : 'bg-violet-600 text-white hover:bg-violet-700'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{isOcrMode ? '取消截圖' : '截圖問 AI'}</span>
          </button>

          {/* 貼回 AI 筆記按鈕 */}
          <button
            onClick={() => setShowPastePanel(v => !v)}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
              showPastePanel
                ? 'bg-amber-500 text-white border-amber-500'
                : 'text-amber-700 border-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950'
            }`}
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>{showPastePanel ? '關閉筆記' : '貼回 AI 筆記'}</span>
          </button>
        </div>

        {/* 截圖模式提示條 */}
        {isOcrMode && (
          <div className="bg-violet-600 text-white text-xs px-4 py-1.5 text-center flex-shrink-0">
            📐 拖拉四角選取截圖範圍，點「OCR 辨識」確認截圖
          </div>
        )}

        {/* 主體：PDF 閱讀器 + 貼回筆記面板 */}
        <div className="flex flex-1 overflow-hidden justify-center">
          {/* PDF 閱讀器 */}
          <div className={`flex flex-col ${showPastePanel ? 'w-1/2' : 'w-full max-w-4xl'} overflow-hidden transition-all bg-white dark:bg-card shadow-lg relative`}>
            <div ref={pdfAreaRef} className="flex-1 overflow-hidden flex flex-col relative">
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              }>
                <PdfViewer
                  url={readerUrl}
                  className="flex-1"
                  showToolbar={true}
                  onPageChange={setCurrentPage}
                  onViewportCaptureReady={(fn) => { pdfViewportCaptureFnRef.current = fn; }}
                />
              </Suspense>

              {/* OcrSelectionBox 拖拉截圖選取框 */}
              <Suspense fallback={null}>
                <OcrSelectionBox
                  visible={isOcrMode}
                  containerWidth={ocrBoxSize.width}
                  containerHeight={ocrBoxSize.height}
                  onConfirm={handleOcrConfirm}
                  onCancel={() => setIsOcrMode(false)}
                />
              </Suspense>
            </div>
          </div>

          {/* 貼回 AI 筆記面板 — 固定三段 flex-col，按鈕永遠可見 */}
          {showPastePanel && (
            <div className="w-1/2 border-l border-border flex flex-col bg-card overflow-hidden">
              {/* 標題（固定） */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <div>
                  <p className="text-sm font-semibold text-foreground">📚 貼回 AI 筆記</p>
                  <p className="text-xs text-muted-foreground">將外部 AI 的解答貼入儲存到「高點考古題」</p>
                </div>
                <button onClick={() => setShowPastePanel(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 輸入區（固定高度，不隨內容撐開） */}
              <div className="px-4 pt-3 pb-3 border-b border-border flex-shrink-0 flex flex-col gap-2">
                <p className="text-xs text-muted-foreground">
                  在外部 AI（ChatGPT、Gemini 等）取得解答後，複製貼入下方：
                </p>
                <Textarea
                  value={newCardContent}
                  onChange={e => setNewCardContent(e.target.value)}
                  placeholder="貼入 AI 回答內容..."
                  className="text-sm resize-none"
                  style={{ height: '120px', overflowY: 'auto' }}
                />
                {/* 標籤輸入（閱讀器內） */}
                <div className="relative">
                  <Input
                    value={readerNoteTag}
                    onChange={e => { setReaderNoteTag(e.target.value); setShowReaderTagSuggestions(true); }}
                    onFocus={() => setShowReaderTagSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowReaderTagSuggestions(false), 150)}
                    placeholder="分類標籤（如：台大115年）—可不填"
                    className="text-xs h-8 border-border"
                  />
                  {/* 標籤建議下拉 */}
                  {showReaderTagSuggestions && examTags && examTags.length > 0 && (
                    <div className="absolute bottom-full left-0 right-0 mb-1 bg-white border border-amber-200 rounded-lg shadow-lg z-10 max-h-28 overflow-y-auto">
                      {examTags
                        .filter((t: any) => !readerNoteTag || t.examTag.includes(readerNoteTag))
                        .map((t: any) => (
                          <button
                            key={t.examTag}
                            onMouseDown={() => { setReaderNoteTag(t.examTag); setShowReaderTagSuggestions(false); }}
                            className="w-full text-left px-3 py-1.5 text-xs hover:bg-amber-50 flex items-center justify-between"
                          >
                            <span>{t.examTag}</span>
                            <span className="text-[10px] text-muted-foreground">{t.count} 則</span>
                          </button>
                        ))
                      }
                    </div>
                  )}
                </div>
                <Button
                  onClick={handleAddCard}
                  disabled={!newCardContent.trim()}
                  size="sm"
                  className="w-full gap-1.5 flex-shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  加入並儲存到筆記
                </Button>
              </div>

              {/* 已儲存卡片列表（可捲動） */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {pasteCards.length === 0 ? (
                  <div className="text-center py-8">
                    <BookmarkPlus className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                    <p className="text-sm text-muted-foreground">還沒有筆記</p>
                    <p className="text-xs text-muted-foreground/60 mt-1">貼入 AI 回答後點「加入並儲存」</p>
                  </div>
                ) : (
                  pasteCards.map(card => (
                    <div key={card.id} className="bg-background rounded-xl border border-border p-3">
                      <p className="text-xs text-muted-foreground mb-1">第 {currentPage} 頁 · 高點考古題</p>
                      <p className="text-sm whitespace-pre-wrap line-clamp-4">{card.content}</p>
                      <div className="flex items-center justify-between mt-2">
                        {card.saving ? (
                          <span className="flex items-center gap-1 text-xs text-amber-600">
                            <Loader2 className="w-3 h-3 animate-spin" />儲存中...
                          </span>
                        ) : card.saved ? (
                          <span className="flex items-center gap-1 text-xs text-green-600">
                            <Check className="w-3.5 h-3.5" />已儲存到筆記
                          </span>
                        ) : null}
                        <button
                          onClick={() => setPasteCards(prev => prev.filter(c => c.id !== card.id))}
                          className="text-muted-foreground hover:text-destructive ml-auto"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── 截圖問 AI 對話框 ─────────────────────────────────── */}
        {showAiDialog && screenshotDataUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-card rounded-2xl shadow-2xl w-full max-w-lg flex flex-col" style={{maxHeight:'90vh'}}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-violet-600" />
                  截圖問 AI
                </p>
                <button onClick={() => setShowAiDialog(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto flex-1">
                {/* 截圖預覽 */}
                <div className="rounded-xl overflow-hidden border border-border bg-gray-50 dark:bg-gray-900">
                  <img src={screenshotDataUrl} alt="截圖" className="w-full object-contain" style={{maxHeight:'120px'}} />
                </div>

                {/* 解析 Prompt 區 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-foreground">📋 解析 Prompt</p>
                    <div className="flex rounded border border-border overflow-hidden text-xs font-medium">
                      {([
                        { key: 'brief' as const, label: '精簡' },
                        { key: 'detail' as const, label: '詳細' },
                        { key: 'plain' as const, label: '🔁 白話文' },
                        { key: 'keypoints' as const, label: '🎯 考點' },
                      ]).map(opt => (
                        <button
                          key={opt.key}
                          onClick={() => setPromptMode(opt.key)}
                          className={`px-2.5 py-1 transition-colors border-r border-border last:border-r-0 ${
                            promptMode === opt.key ? 'bg-blue-500 text-white' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-muted rounded-lg p-2.5 text-[10px] leading-relaxed font-mono whitespace-pre-wrap break-all select-all overflow-y-auto" style={{maxHeight:'60px'}}>
                    {promptText}
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="flex-1 flex items-center justify-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
                      onClick={async () => {
                        try {
                          const res = await fetch(screenshotDataUrl);
                          const blob = await res.blob();
                          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                          toast.success('截圖已複製！直接貼到 AI 對話框即可 📋', { duration: 2500 });
                        } catch {
                          toast.error('複製失敗，請改用下方 AI 按鈕開新視窗');
                        }
                      }}
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                      複製圖片
                    </button>
                    <button
                      className="flex-1 flex items-center justify-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-black/20 border border-border hover:bg-gray-50 dark:hover:bg-black/30 font-medium transition-colors"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(promptText);
                          toast.success('Prompt 已複製！貼到 AI 輸入框後，再貼上圖片送出 ✅', { duration: 2500 });
                        } catch {
                          toast.error('複製失敗，請手動複製');
                        }
                      }}
                    >
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                      複製 Prompt
                    </button>
                  </div>
                </div>

                {/* AI 按鈕列 */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-foreground">🤖 選擇 AI 開啟並提問</p>
                  <div className="flex flex-wrap gap-2">
                    {allAIs.map(ai => (
                      <button
                        key={ai.key}
                        className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-white font-medium transition-opacity hover:opacity-90 ${ai.color}`}
                        onClick={async () => {
                          const openUrl = ai.url(promptText);
                          const newWin = window.open(openUrl, '_blank');
                          try {
                            const res = await fetch(screenshotDataUrl!);
                            const blob = await res.blob();
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            toast.success(`截圖已複製！在 ${ai.label} 貼上圖片後送出！`, { duration: 3000 });
                          } catch {
                            toast.warning(`開啟 ${ai.label}，請手動貼上截圖圖片`, { duration: 2500 });
                          }
                          if (!newWin) { window.location.href = openUrl; }
                        }}
                      >
                        <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                          <path d={ai.icon} />
                        </svg>
                        {ai.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    📸 先「複製 Prompt」貼到 AI 輸入框，再「複製圖片」貼到 AI 對話框一起送出。
                  </p>
                </div>

                {/* 貼回筆記快捷 */}
                <div className="border-t border-border pt-3">
                  <button
                    onClick={() => { setShowAiDialog(false); setShowPastePanel(true); }}
                    className="w-full flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950 transition-colors"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    取得 AI 解答後，點這裡貼回 AI 筆記
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────
  // 入口頁模式
  // ─────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gradient-to-b from-amber-50 to-white relative">
      {/* 右上角並排按鈕 */}
      <TopRightButtons />

      <div className="max-w-2xl mx-auto px-4 py-8">

        <button
          onClick={() => navigate("/")}
          className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          返回首頁
        </button>

        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 text-amber-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">📝 高點考古題學習</h1>
          <p className="text-muted-foreground text-sm">
            從高點考古題網站取得 PDF 網址，在 iBrain 內直接閱讀並截圖問 AI
          </p>
        </div>

        {/* 步驟一 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">1</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">前往高點考古題網站</h3>
              <p className="text-sm text-muted-foreground mb-3">
                點擊下方按鈕，在新視窗開啟高點考古題網站。選擇您需要的考試類組、科目和年度，找到想要的考古題。
              </p>
              <Button
                onClick={() => window.open("https://www.get.com.tw/getroot/exam/", "_blank")}
                className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
              >
                <ExternalLink className="w-4 h-4" />
                開啟高點考古題網站
              </Button>
              <p className="text-xs text-muted-foreground mt-2">
                🔗 <span className="font-mono text-xs">www.get.com.tw/getroot/exam/</span>（另開新視窗）
              </p>
            </div>
          </div>
        </div>

        {/* 步驟二 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">2</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">複製 PDF 網址</h3>
              <p className="text-sm text-muted-foreground mb-2">
                在高點網站找到想要的考古題後，<strong>右鍵點擊下載連結</strong> → 選擇「複製連結網址」，即可取得 PDF 直連網址。
              </p>
              <div className="bg-amber-50 rounded-xl p-3 text-xs text-amber-800 border border-amber-100">
                <p className="font-medium mb-1">💡 範例網址格式：</p>
                <p className="font-mono break-all">https://fd.get.com.tw/Paper/KP/114/128491.pdf</p>
              </div>
            </div>
          </div>
        </div>

        {/* 步驟三 */}
        <div className="bg-white rounded-2xl border border-amber-200 shadow-sm p-5 mb-6">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">3</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">貼上網址，在 iBrain 內閱讀</h3>
              <p className="text-sm text-muted-foreground mb-3">
                將複製的 PDF 網址貼入下方，點擊「開啟 PDF 閱讀器」即可在 iBrain 內直接閱讀，並使用截圖問 AI 和貼回筆記功能。
              </p>
              <Input
                value={pdfUrl}
                onChange={(e) => setPdfUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleOpenReader()}
                placeholder="貼上 PDF 網址，例如：https://fd.get.com.tw/Paper/KP/114/128491.pdf"
                className="text-sm font-mono mb-3"
              />
              <Button
                onClick={() => handleOpenReader()}
                disabled={!pdfUrl.trim()}
                className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <FileText className="w-4 h-4" />
                開啟 PDF 閱讀器（含截圖問 AI）
              </Button>
            </div>
          </div>
        </div>

        {/* 功能說明 */}
        <div className="bg-gradient-to-r from-violet-50 to-amber-50 rounded-2xl border border-violet-100 p-5">
          <h3 className="font-semibold text-foreground mb-3">📖 閱讀器功能說明</h3>
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <Camera className="w-4 h-4 text-violet-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">截圖問 AI（拖拉選取）</p>
                <p className="text-xs text-muted-foreground">點擊後出現拖拉選取框，選取題目範圍後截圖，彈出解析 Prompt 和 AI 按鈕列（精簡/詳細/白話文/考點）</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <BookmarkPlus className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">貼回 AI 筆記</p>
                <p className="text-xs text-muted-foreground">在外部 AI（ChatGPT、Gemini 等）取得解答後，貼回儲存到「高點考古題」筆記資料夾</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Star className="w-4 h-4 text-yellow-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">我的最愛 + 考古題筆記</p>
                <p className="text-xs text-muted-foreground">右上角可快速存取常用考古題，以及查看所有已儲存的 AI 解答筆記</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
