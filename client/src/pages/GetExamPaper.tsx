/**
 * 高點考古題學習頁面
 * 1. 入口頁：讓學生開啟高點網站取得 PDF 網址，貼入後進入閱讀器
 * 2. 閱讀器頁：嵌入 PdfViewer，上方有「截圖問 AI」（拖拉選取）和「貼回 AI 筆記」按鈕
 */
import { useState, useRef, lazy, Suspense, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, ExternalLink, FileText, Camera, BookmarkPlus,
  X, Loader2, Save, Check,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { EXTERNAL_AIS } from "@/lib/externalAIs";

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

  // ── 儲存筆記 mutation ──
  const saveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
  });

  // ── 最愛 helper （共用） ──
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

      // 嘗試複製圖片到剪貼簿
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
  const handleAddCard = () => {
    if (!newCardContent.trim()) return;
    const id = Date.now().toString();
    setPasteCards(prev => [...prev, { id, content: newCardContent.trim(), saving: false, saved: false }]);
    setNewCardContent("");
  };

  // ── 儲存貼回筆記 ──
  const handleSaveCard = async (card: PasteCard) => {
    if (!card.content.trim()) return;
    setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: true } : c));
    try {
      await saveNoteMutation.mutateAsync({
        title: `高點考古題 第${currentPage}頁 ${new Date().toLocaleDateString('zh-TW')}`,
        content: card.content.trim(),
        folderName: '高點考古題',
        pdfPage: currentPage,
      });
      setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false, saved: true } : c));
      toast.success("已儲存到「高點考古題」筆記！");
    } catch {
      setPasteCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false } : c));
      toast.error("儲存失敗，請稍後再試");
    }
  };

  // ── 進入閱讀器 ──
  const handleOpenReader = () => {
    const url = pdfUrl.trim();
    if (!url) { toast.error("請先貼上考古題 PDF 網址"); return; }
    if (!url.toLowerCase().includes(".pdf") && !url.toLowerCase().includes("download")) {
      toast.error("請確認網址是 PDF 格式"); return;
    }
    setReaderUrl(url);
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
  };

  // ─────────────────────────────────────────────────────────
  // 閱讀器模式
  // ─────────────────────────────────────────────────────────
  if (readerUrl) {
    const allAIs = EXTERNAL_AIS.filter(ai => !ai.hidden);

    // ── 加入最愛 helper ──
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
    // handleRemoveFavorite 已定義在元件共用層
    const promptText = ANALYZE_PROMPTS[promptMode];

    return (
      <div className="flex flex-col h-screen bg-gray-100 dark:bg-gray-900 overflow-hidden">
        {/* 頂部工具列 */}
        <div className="flex items-center gap-2 px-3 py-2 bg-card border-b border-border flex-shrink-0">
          <button
            onClick={() => { setReaderUrl(null); setShowPastePanel(false); setPasteCards([]); setIsOcrMode(false); setShowAiDialog(false); }}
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
            <svg className="w-3.5 h-3.5" fill={isCurrentFav ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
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
            <span>{showPastePanel ? '關閉筆記' : '貼回AI筆記'}</span>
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

          {/* 貼回 AI 筆記面板 */}
          {showPastePanel && (
            <div className="w-1/2 border-l border-border flex flex-col bg-card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <div>
                  <p className="text-sm font-semibold text-foreground">📚 貼回 AI 筆記</p>
                  <p className="text-xs text-muted-foreground">將外部 AI 的解答貼入儲存到「高點考古題」資料夾</p>
                </div>
                <button onClick={() => setShowPastePanel(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 border-b border-border flex-shrink-0">
                <p className="text-xs text-muted-foreground mb-2">
                  在左側 PDF 截圖問外部 AI（ChatGPT、Gemini 等）→ 複製 AI 回答貼入下方：
                </p>
                <Textarea
                  value={newCardContent}
                  onChange={e => setNewCardContent(e.target.value)}
                  placeholder="貼入 AI 回答內容..."
                  className="text-sm min-h-[100px] resize-none"
                />
                <Button
                  onClick={handleAddCard}
                  disabled={!newCardContent.trim()}
                  size="sm"
                  className="mt-2 w-full gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  加入並儲存到筆記
                </Button>
              </div>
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
                        {card.saved ? (
                          <span className="flex items-center gap-1 text-xs text-green-600">
                            <Check className="w-3.5 h-3.5" />已儲存到筆記
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSaveCard(card)}
                            disabled={card.saving}
                            className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            {card.saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                            {card.saving ? '儲存中...' : '儲存到筆記'}
                          </button>
                        )}
                        <button
                          onClick={() => setPasteCards(prev => prev.filter(c => c.id !== card.id))}
                          className="text-muted-foreground hover:text-destructive"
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
              {/* 標題列 */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border">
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

                  {/* Prompt 文字 + 複製按鈕 */}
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
    <div className="min-h-screen bg-gradient-to-b from-amber-50 to-white">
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
                onClick={handleOpenReader}
                disabled={!pdfUrl.trim()}
                className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <FileText className="w-4 h-4" />
                開啟 PDF 閱讀器（含截圖問 AI）
              </Button>
            </div>
          </div>
        </div>

        {/* 我的最愛列表 */}
        {favorites.length > 0 && (
          <div className="bg-white rounded-2xl border border-yellow-200 shadow-sm p-5 mb-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <svg className="w-4 h-4 text-yellow-500" fill="currentColor" viewBox="0 0 24 24"><path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" /></svg>
                我的最愛考古題
              </h3>
              <span className="text-xs text-muted-foreground">{favorites.length} 份</span>
            </div>
            <div className="space-y-2">
              {favorites.map(fav => (
                <div key={fav.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-yellow-50 border border-yellow-100 group">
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
                        className="flex-1 text-sm border border-yellow-300 rounded-lg px-2 py-1 bg-white"
                      />
                      <button onClick={() => { const updated = favorites.map(f => f.id === fav.id ? { ...f, label: editingLabel.trim() || f.label } : f); setFavorites(updated); saveExamFavorites(updated); setEditingFavId(null); }} className="text-xs text-green-600 px-2 py-1 rounded hover:bg-green-50">✓</button>
                      <button onClick={() => setEditingFavId(null)} className="text-xs text-muted-foreground px-2 py-1 rounded hover:bg-gray-100">✕</button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => { setPdfUrl(fav.url); setReaderUrl(fav.url); }}
                        className="flex-1 text-left"
                      >
                        <p className="text-sm font-medium text-foreground">{fav.label}</p>
                        <p className="text-xs text-muted-foreground font-mono truncate">{fav.url}</p>
                      </button>
                      <button
                        onClick={() => { setEditingFavId(fav.id); setEditingLabel(fav.label); }}
                        className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100 px-1.5 py-1 rounded hover:bg-yellow-100 transition-opacity"
                        title="重新命名"
                      >✏️</button>
                      <button
                        onClick={() => handleRemoveFavorite(fav.id)}
                        className="text-xs text-red-400 opacity-0 group-hover:opacity-100 px-1.5 py-1 rounded hover:bg-red-50 transition-opacity"
                        title="移除最愛"
                      >✕</button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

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
          </div>
        </div>

      </div>
    </div>
  );
}
