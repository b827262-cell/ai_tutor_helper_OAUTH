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
  X, Loader2, Save, Check, Star, BookOpen, Search, Trash2, Edit2, PenLine, FolderOpen, ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { EXTERNAL_AIS } from "@/lib/externalAIs";
import { Streamdown } from "streamdown";
import { PasteNoteTabPanel, type PasteNoteCard } from "./TutorChatHelpers";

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

// ─── 貼回筆記卡片型別（舊版，保留相容） ─────────────────────────────────────
type PasteCard = { id: string; content: string; saving: boolean; saved: boolean };

// ─── 解析 Prompt ─────────────────────────────────────────
const ANALYZE_PROMPTS = {
  brief: '【重要】無論題目是中文還是英文，所有解析必須使用「繁體中文」回答，絕對不可用英文解析。請先辨識圖片中的文字內容，將辨識結果完整列出（英文題目保留原文）。再精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文精簡條列解答）',
  detail: '【重要】無論題目是中文還是英文，所有解析必須使用「繁體中文」回答，絕對不可用英文解析。請先辨識圖片中的文字內容，將辨識結果完整列出（英文題目保留原文）。再判斷這是「解題題目」還是「觀念說明」，並用繁體中文給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文詳細解析）',
  plain: '請辨識圖片中的文字內容，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
  keypoints: '請辨識圖片中的文字內容，分析這段內容在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
  comic_japanese: `請先辨識圖片中的文字內容，提取核心概念（概念名稱、條文號碼或重點編號、邏輯關係）。

接著，請生成一張日式教育連環漫畫的詳細圖像生成 Prompt（繁體中文），供使用者貼到 DALL-E 3 或 ChatGPT 圖像生成功能使用。

Prompt 規格如下：
- 輸出格式：16:9 橫式，1920×1080，禁止直式或正方形
- 版面：3格連環漫畫（若核心概念超過3個則改為上下兩排共6格），每格有白色粗外框
- 故事情節：三格為連續故事場景，角色之間有對話互動，每格有對話氣泡標注核心術語
- 每格內容：置中大卡通圖示（抽象人物，禁止暴力或敏感畫面）＋粗體概念名稱（繁體中文）＋條文或重點編號＋一句話說明（12字以內）＋對話氣泡
- 背景色：第1格淡藍(#E8F4FD)、第2格淡綠(#E8F8F0)、第3格淡橙(#FEF3E8)，超過3格依序重複
- 風格：清晰漫畫線條、日式少年漫畫風、色彩明亮活潑、繁體中文標注
- 若圖片有英文，以中英對照呈現

請直接輸出可貼入 DALL-E 3 的完整 Prompt 文字，不需要其他說明。`,
  comic_ancient: `請先辨識圖片中的文字內容，提取核心概念（概念名稱、條文號碼或重點編號、邏輯關係）。

接著，請生成一張「以古喻今」風格教育連環漫畫的詳細圖像生成 Prompt（繁體中文），供使用者貼到 DALL-E 3 或 ChatGPT 圖像生成功能使用。

Prompt 規格如下：
- 輸出格式：16:9 橫式，1920×1080，禁止直式或正方形
- 版面：3格連環漫畫（若核心概念超過3個則改為上下兩排共6格），每格有古巻風格外框
- 故事情節：用古代故事或歷史典故來比喻現代法律概念，古今對照呈現，角色为古代人物（如皇帝、官員、平民），每格有對話氣泡同時標注古代術語與現代法律用語
- 每格內容：古代場景插畫（宮廷、市井、山林等古代背景）＋古今對照標題（繁體中文）＋條文或重點編號＋一句古今對照說明＋對話氣泡
- 背景色：第1格淡黃(#FDF6E3)、第2格淡棕(#F5ECD7)、第3格淡紅(#FDE8E8)，超過3格依序重複
- 風格：水墨畫風漫畫線條、古典水墨畫風、水墨淡彩、繁體中文標注、古巻裝飾元素
- 若圖片有英文，以中英對照呈現

請直接輸出可貼入 DALL-E 3 的完整 Prompt 文字，不需要其他說明。`,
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
  // ── 多 AI 彙整比較（PasteNoteTabPanel） ──
  const [pasteNoteCards, setPasteNoteCards] = useState<PasteNoteCard[]>([]);
  const [lastOcrText, setLastOcrText] = useState<string>("");

  // ── 截圖問 AI 狀態 ──
  const [isOcrMode, setIsOcrMode] = useState(false);
  const [ocrBoxSize, setOcrBoxSize] = useState({ width: 0, height: 0 });
  // PDF 內容區元素（containerRef，不含 toolbar）
  const [pdfContentEl, setPdfContentEl] = useState<HTMLDivElement | null>(null);
  // OcrSelectionBox 實際覆蓋區域（相對於 pdfAreaRef）
  const [ocrContentOffset, setOcrContentOffset] = useState({ offsetTop: 0, offsetLeft: 0, width: 0, height: 0 });
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [showAiDialog, setShowAiDialog] = useState(false);
  const [promptMode, setPromptMode] = useState<'brief' | 'detail' | 'plain' | 'keypoints' | 'comic_japanese' | 'comic_ancient'>('detail');
  const [comicStyle, setComicStyle] = useState<'comic_japanese' | 'comic_ancient'>('comic_japanese');

  // ── 本機 PDF 讀取 ──
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [localFileName, setLocalFileName] = useState<string>("");
  const localFileInputRef = useRef<HTMLInputElement>(null);
  // ── 本機圖片讀取 ──
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [localImageName, setLocalImageName] = useState<string>("");
  const localImageInputRef = useRef<HTMLInputElement>(null);
  const localImageRef = useRef<HTMLImageElement>(null);
  // ── 扣點 mutation ──
  const deductCreditsMutation = trpc.credits.deductCredits.useMutation();
  // ── Refs ──
  const pdfAreaRef = useRef<HTMLDivElement>(null);
  const pdfViewportCaptureFnRef = useRef<(() => string | null) | null>(null);
  const favPanelRef = useRef<HTMLDivElement>(null);
  const notesPanelRef = useRef<HTMLDivElement>(null);

  // ── 貼回 AI 筆記 mutation（PasteNoteTabPanel 使用） ──
  const pasteNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
    },
  });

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

  // ── 點擊外部關閉下拉面板 ── (已改為透明遷罩層方案，不再需要 useEffect)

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

  // ── 追蹤 pdfContentEl 相對於 pdfAreaRef 的位置（用於 OcrSelectionBox 正確定位） ──
  useEffect(() => {
    if (!pdfContentEl || !pdfAreaRef.current) return;
    const updateOffset = () => {
      const area = pdfAreaRef.current;
      if (!area || !pdfContentEl) return;
      const areaRect = area.getBoundingClientRect();
      const contentRect = pdfContentEl.getBoundingClientRect();
      setOcrContentOffset({
        offsetTop: contentRect.top - areaRect.top,
        offsetLeft: contentRect.left - areaRect.left,
        width: contentRect.width,
        height: contentRect.height,
      });
    };
    updateOffset();
    const ro = new ResizeObserver(updateOffset);
    ro.observe(pdfContentEl);
    ro.observe(pdfAreaRef.current);
    return () => ro.disconnect();
  }, [pdfContentEl, readerUrl]);

  // ── 截圖後裁切邏輯 ──
  const handleOcrConfirm = useCallback(async (selRect: { x: number; y: number; width: number; height: number }) => {
    setIsOcrMode(false);

    // 圖片模式：直接從 img 元素裁切
    if (readerUrl?.endsWith('#image') && localImageRef.current) {
      const imgEl = localImageRef.current;
      try {
        const imgObj = new Image();
        imgObj.crossOrigin = 'anonymous';
        imgObj.src = imgEl.src;
        await new Promise(resolve => { imgObj.onload = resolve; imgObj.onerror = resolve; });
        const imgRect = imgEl.getBoundingClientRect();
        const container = pdfAreaRef.current;
        const containerRect = container?.getBoundingClientRect() ?? imgRect;
        const selScreenX = containerRect.left + (selRect.x / 100) * containerRect.width;
        const selScreenY = containerRect.top + (selRect.y / 100) * containerRect.height;
        const selScreenW = (selRect.width / 100) * containerRect.width;
        const selScreenH = (selRect.height / 100) * containerRect.height;
        const relX = (selScreenX - imgRect.left) / imgRect.width;
        const relY = (selScreenY - imgRect.top) / imgRect.height;
        const relW = selScreenW / imgRect.width;
        const relH = selScreenH / imgRect.height;
        let cropX = Math.round(relX * imgObj.naturalWidth);
        let cropY = Math.round(relY * imgObj.naturalHeight);
        let cropW = Math.round(relW * imgObj.naturalWidth);
        let cropH = Math.round(relH * imgObj.naturalHeight);
        cropX = Math.max(0, Math.min(cropX, imgObj.naturalWidth - 1));
        cropY = Math.max(0, Math.min(cropY, imgObj.naturalHeight - 1));
        cropW = Math.max(1, Math.min(cropW, imgObj.naturalWidth - cropX));
        cropH = Math.max(1, Math.min(cropH, imgObj.naturalHeight - cropY));
        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = cropW; cropCanvas.height = cropH;
        const ctx = cropCanvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cropW, cropH);
        ctx.drawImage(imgObj, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        const croppedDataUrl = cropCanvas.toDataURL('image/png');
        let clipboardCopied = false;
        try {
          await new Promise<void>((resolve) => {
            cropCanvas.toBlob(async (blob) => {
              if (blob && navigator.clipboard?.write) {
                try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); clipboardCopied = true; } catch { /* 静默失敗 */ }
              }
              resolve();
            }, 'image/png');
          });
        } catch { /* 静默失敗 */ }
        setScreenshotDataUrl(croppedDataUrl);
        setShowAiDialog(true);
        if (clipboardCopied) toast.success('截圖已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
        else toast.success('截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
      } catch { toast.error('圖片截圖失敗'); }
      return;
    }

    const fullDataUrl = pdfViewportCaptureFnRef.current?.();
    if (!fullDataUrl) { toast.error('截圖失敗，請重試'); return; }
    try {
      const img = new Image();
      img.src = fullDataUrl;
      await new Promise(resolve => { img.onload = resolve; });

      // 優先使用 pdfContentEl（不含 toolbar），如果沒有則回退到 pdfAreaRef
      const container = pdfContentEl ?? pdfAreaRef.current;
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
  }, [pdfContentEl, readerUrl, localImageUrl]);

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
    // 偵測本機檔案路徑（file://），伺服器無法存取
    if (target.toLowerCase().startsWith("file://") || /^[a-zA-Z]:[/\\]/.test(target) || target.startsWith("\\\\")) {
      toast.error("無法載入本機檔案！請將 PDF 上傳到雲端後再貼入網址，或直接貼上高點考古題網址", { duration: 5000 }); return;
    }
    if (!target.toLowerCase().includes(".pdf") && !target.toLowerCase().includes("download")) {
      toast.error("請確認網址是 PDF 格式"); return;
    }
    setReaderUrl(target);
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
    setPasteNoteCards([]);
    setLastOcrText("");
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
  };

  // ─── 本機圖片讀取：選圖片後直接扣 1 點開啟 ─────────────────────
  const handleLocalImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('請選擇圖片檔案（jpg/png/webp 等）'); return;
    }
    e.target.value = "";
    // 扣 1 點
    try {
      await deductCreditsMutation.mutateAsync({
        amount: 1,
        type: 'exam_screenshot',
        description: `開啟本機圖片：${file.name}`,
      });
    } catch {
      toast.error('點數不足，無法開啟本機圖片（需要 1 點）');
      return;
    }
    // 釋放舊的 blob URL
    if (localImageUrl) URL.revokeObjectURL(localImageUrl);
    const blobUrl = URL.createObjectURL(file);
    setLocalImageUrl(blobUrl);
    setLocalImageName(file.name);
    // 以圖片模式開啟閱讀器（用 img 顯示）
    setReaderUrl(blobUrl + '#image');
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
    setPasteNoteCards([]);
    setLastOcrText("");
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
    toast.success(`已開啟：${file.name}（扣 1 點，關閉後失效）`);
  };

  // ─── 本機 PDF 讀取：選檔後直接扣 1 點開啟 ─────────────────────
  const handleLocalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('請選擇 PDF 檔案'); return;
    }
    // 清空 input，方便重複選同一檔
    e.target.value = "";
    // 扣 1 點
    try {
      await deductCreditsMutation.mutateAsync({
        amount: 1,
        type: 'exam_screenshot',
        description: `開啟本機 PDF：${file.name}`,
      });
    } catch {
      toast.error('點數不足，無法開啟本機 PDF（需要 1 點）');
      return;
    }
    // 釋放舊的 blob URL
    if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    const blobUrl = URL.createObjectURL(file);
    setLocalBlobUrl(blobUrl);
    setLocalFileName(file.name);
    // 直接開啟閱讀器
    setReaderUrl(blobUrl);
    setCurrentPage(1);
    setShowPastePanel(false);
    setPasteCards([]);
    setPasteNoteCards([]);
    setLastOcrText("");
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
    toast.success(`已開啟：${file.name}（扣 1 點，關閉後失效）`);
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
          <>
          {/* 透明遷罩層：點擊面板外部才關閉 */}
          <div className="fixed inset-0 z-40" onClick={() => setShowFavPanel(false)} />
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
          </>
        )}
      </div>

      {/* 考古題筆記按鈕 — 跳轉到獨立頁面 */}
      <div className="relative static">
        <button
          onClick={() => navigate('/exam-notes')}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border font-medium transition-colors shadow-sm bg-white text-amber-600 border-amber-300 hover:bg-amber-50"
        >
          <BookOpen className="w-3.5 h-3.5" />
          考古題筆記
          {(examNotes as any)?.length > 0 && (
            <span className="ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-700">
              {(examNotes as any).length}
            </span>
          )}
        </button>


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
              {readerUrl?.endsWith('#image') ? (
                /* 圖片模式：直接顯示圖片 */
                <div className="flex-1 overflow-auto flex flex-col items-center bg-gray-50 dark:bg-gray-900 p-4">
                  <div className="text-xs text-muted-foreground mb-2">🖼️ {localImageName}</div>
                  <img
                    ref={localImageRef}
                    src={localImageUrl!}
                    alt={localImageName}
                    className="max-w-full h-auto shadow-lg rounded"
                    style={{ maxHeight: 'calc(100vh - 120px)', objectFit: 'contain' }}
                  />
                </div>
              ) : (
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              }>
                <PdfViewer
                  url={readerUrl}
                  className="flex-1"
                  showToolbar={true}
                  allowTextSelection={true}
                  onPageChange={setCurrentPage}
                  onViewportCaptureReady={(fn) => { pdfViewportCaptureFnRef.current = fn; }}
                  onContentAreaReady={setPdfContentEl}
                />
              </Suspense>
              )}
              {/* OcrSelectionBox 拖拉截圖選取框（對齊 PDF 內容區，不含 toolbar） */}
              <Suspense fallback={null}>
                <OcrSelectionBox
                  visible={isOcrMode}
                  containerWidth={ocrContentOffset.width || ocrBoxSize.width}
                  containerHeight={ocrContentOffset.height || ocrBoxSize.height}
                  offsetTop={ocrContentOffset.offsetTop}
                  offsetLeft={ocrContentOffset.offsetLeft}
                  onConfirm={handleOcrConfirm}
                  onCancel={() => setIsOcrMode(false)}
                  onFullPage={async () => {
                    setIsOcrMode(false);
                    // 圖片模式：直接用整張圖片
                    if (readerUrl?.endsWith('#image') && localImageRef.current) {
                      try {
                        const imgEl = localImageRef.current;
                        const imgObj = new Image();
                        imgObj.crossOrigin = 'anonymous';
                        imgObj.src = imgEl.src;
                        await new Promise(resolve => { imgObj.onload = resolve; imgObj.onerror = resolve; });
                        const c = document.createElement('canvas');
                        c.width = imgObj.naturalWidth; c.height = imgObj.naturalHeight;
                        const ctx = c.getContext('2d')!;
                        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
                        ctx.drawImage(imgObj, 0, 0);
                        const fullDataUrl = c.toDataURL('image/png');
                        let clipboardCopied = false;
                        await new Promise<void>((resolve) => {
                          c.toBlob(async (blob) => {
                            if (blob && navigator.clipboard?.write) {
                              try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); clipboardCopied = true; } catch { /* 静默失敗 */ }
                            }
                            resolve();
                          }, 'image/png');
                        });
                        setScreenshotDataUrl(fullDataUrl);
                        setShowAiDialog(true);
                        if (clipboardCopied) toast.success('整頁已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
                        else toast.success('整頁截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
                      } catch { toast.error('整頁截圖失敗'); }
                      return;
                    }
                    // PDF 模式：使用 viewport capture
                    const fullDataUrl = pdfViewportCaptureFnRef.current?.();
                    if (!fullDataUrl) { toast.error('截圖失敗，請重試'); return; }
                    try {
                      let clipboardCopied = false;
                      try {
                        const img2 = new Image();
                        img2.src = fullDataUrl;
                        await new Promise(resolve => { img2.onload = resolve; });
                        const c2 = document.createElement('canvas');
                        c2.width = img2.width; c2.height = img2.height;
                        const ctx2 = c2.getContext('2d')!;
                        ctx2.fillStyle = '#ffffff'; ctx2.fillRect(0, 0, c2.width, c2.height);
                        ctx2.drawImage(img2, 0, 0);
                        await new Promise<void>((resolve) => {
                          c2.toBlob(async (blob) => {
                            if (blob && navigator.clipboard?.write) {
                              try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); clipboardCopied = true; } catch { /* 静默失敗 */ }
                            }
                            resolve();
                          }, 'image/png');
                        });
                      } catch { /* 静默失敗 */ }
                      setScreenshotDataUrl(fullDataUrl);
                      setShowAiDialog(true);
                      if (clipboardCopied) toast.success('整頁已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
                      else toast.success('整頁截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
                    } catch { toast.error('整頁截圖失敗'); }
                  }}
                />
              </Suspense>
            </div>
          </div>

          {/* 貼回 AI 筆記面板 — 多 AI 彙整比較（PasteNoteTabPanel） */}
          {showPastePanel && (
            <div className="w-1/2 border-l border-border flex flex-col bg-card overflow-hidden">
              {/* 標題列 */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <div>
                  <p className="text-sm font-semibold text-foreground">📚 貼回 AI 筆記</p>
                  <p className="text-xs text-muted-foreground">將外部 AI 的解答貼入儲存到「高點考古題」</p>
                </div>
                <button onClick={() => setShowPastePanel(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {/* PasteNoteTabPanel：多 AI 彙整比較（與智能書本一致） */}
              <div className="flex-1 overflow-hidden">
                <PasteNoteTabPanel
                  currentPage={currentPage}
                  pasteNoteCards={pasteNoteCards}
                  setPasteNoteCards={setPasteNoteCards}
                  bookId={0}
                  pasteNoteMutation={pasteNoteMutation}
                  utils={utils}
                  lastOcrText={lastOcrText}
                  folderName="高點考古題"
                />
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
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-foreground shrink-0">📋 解析 Prompt</p>
                    <div className="flex items-center gap-1.5">
                      {/* 漫畫風格下拉選單（緊接在 tab 旁） */}
                      {(promptMode === 'comic_japanese' || promptMode === 'comic_ancient') && (
                        <select
                          value={comicStyle}
                          onChange={(e) => {
                            const v = e.target.value as 'comic_japanese' | 'comic_ancient';
                            setComicStyle(v);
                            setPromptMode(v);
                          }}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-border bg-muted text-foreground cursor-pointer"
                        >
                          <option value="comic_japanese">🗾 日式</option>
                          <option value="comic_ancient">📜 古今</option>
                        </select>
                      )}
                      <div className="flex rounded border border-border overflow-hidden text-xs font-medium">
                        {([
                          { key: 'brief' as const, label: '精簡' },
                          { key: 'detail' as const, label: '詳細' },
                          { key: 'plain' as const, label: '🔁 白話' },
                          { key: 'keypoints' as const, label: '🎯 考點' },
                        ]).map(opt => (
                          <button
                            key={opt.key}
                            onClick={() => setPromptMode(opt.key)}
                            className={`px-2 py-1 transition-colors border-r border-border last:border-r-0 ${
                              promptMode === opt.key ? 'bg-blue-500 text-white' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                            }`}
                          >{opt.label}</button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="bg-muted rounded-lg p-2.5 text-[10px] leading-relaxed font-mono whitespace-pre-wrap break-all select-all overflow-y-auto" style={{maxHeight: (promptMode === 'comic_japanese' || promptMode === 'comic_ancient') ? '120px' : '60px'}}>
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
                          // 先複製圖片到剪貼簿
                          let clipboardCopied = false;
                          try {
                            const res = await fetch(screenshotDataUrl!);
                            const blob = await res.blob();
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            clipboardCopied = true;
                          } catch { /* 静默失敗 */ }
                          // 計算並排視窗大小
                          const sw = window.screen.availWidth;
                          const sh = window.screen.availHeight;
                          const halfW = Math.floor(sw / 2);
                          // 嘗試把 iBrain 移到左半螢幕（Chrome 主分頁通常無法 resize，但可以嘗試）
                          try {
                            window.moveTo(0, 0);
                            window.resizeTo(halfW, sh);
                          } catch { /* 部分瀏覽器禁止 */ }
                          // 開啟 AI 視窗在右半螢幕
                          const newWin = window.open(
                            openUrl,
                            `ai_split_${ai.key}`,
                            `width=${halfW},height=${sh},left=${halfW},top=0,menubar=0,toolbar=0,location=1,status=0`
                          );
                          if (clipboardCopied) {
                            toast.success(
                              clipboardCopied
                                ? `✅ 截圖已複製！${ai.label} 已在右側開啟，直接 Ctrl+V 貼上送出！`
                                : `開啟 ${ai.label}，請手動貼上截圖圖片`,
                              { duration: 5000 }
                            );
                          } else {
                            toast.warning(`開啟 ${ai.label}，請手動貼上截圖圖片`, { duration: 2500 });
                          }
                          // 提示使用者手動調整 iBrain 視窗（Chrome 安全限制無法自動縮小主分頁）
                          setTimeout(() => {
                            toast('💡 提示：請手動將此視窗拖到左半螢幕，即可左右並排使用', {
                              duration: 5000,
                              icon: '↔️',
                            });
                          }, 1500);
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
                    onClick={() => { 
                      setShowAiDialog(false); 
                      setShowPastePanel(true);
                      // 記錄截圖的題目文字（從 promptText 中提取）
                      setLastOcrText(promptText);
                    }}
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

        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 text-amber-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">📝 高點考古題學習</h1>
          <p className="text-muted-foreground text-sm">
            從高點考古題網站取得 PDF 網址，在 iBrain 內直接閱讀並截圖問 AI
          </p>
        </div>

        {/* PDF 輸入框（置頂，方便直接貼網址） */}
        <div className="bg-white rounded-2xl border-2 border-amber-400 shadow-md p-5 mb-6">
          <p className="text-sm font-semibold text-amber-700 mb-2">🔗 已有 PDF 網址？直接貼入開啟！</p>
          <Input
            value={pdfUrl}
            onChange={(e) => setPdfUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleOpenReader()}
            placeholder="貼上 PDF 網址，例如：https://fd.get.com.tw/Paper/KP/114/128491.pdf"
            className="text-sm font-mono mb-3"
            autoFocus
          />
          <Button
            onClick={() => handleOpenReader()}
            disabled={!pdfUrl.trim()}
            className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
          >
            <FileText className="w-4 h-4" />
            開啟 PDF 閱讀器
          </Button>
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
                將複製的 PDF 網址貼入下方，點擊『開啟 PDF 閱讀器』即可在 iBrain 內直接閱讀，並使用截圖問 AI 和貼回筆記功能。
              </p>
              <Input
                value={pdfUrl}
                onChange={(e) => setPdfUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleOpenReader()}
                placeholder="貼上 PDF 網址，例如：https://fd.get.com.tw/Paper/KP/114/128491.pdf"
                className="text-sm font-mono mb-3"
              />
              <div className="flex gap-2">
                <Button
                  onClick={() => handleOpenReader()}
                  disabled={!pdfUrl.trim()}
                  className="flex-1 gap-2 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <FileText className="w-4 h-4" />
                  開啟 PDF 閱讀器
                </Button>
              </div>
              {/* hidden file inputs */}
              <input
                ref={localFileInputRef}
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={handleLocalFileSelect}
              />
              <input
                ref={localImageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleLocalImageSelect}
              />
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
