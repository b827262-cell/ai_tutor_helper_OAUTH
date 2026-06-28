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

// dataUrl → Blob（相容所有瀏覽器，不依賴 fetch）
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] ?? 'image/png';
  const binary = atob(data);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

const PdfViewer = lazy(() => import("@/components/PdfViewer"));
const OcrSelectionBox = lazy(() => import("@/components/OcrSelectionBox"));
const ImageEditorModal = lazy(() => import("@/components/ImageEditorModal"));

// ─── 貼回筆記卡片型別（舊版，保留相容） ─────────────────────────────────────
type PasteCard = { id: string; content: string; saving: boolean; saved: boolean };

// ─── 解析 Prompt ─────────────────────────────────────────
const ANALYZE_PROMPTS = {
  brief: '你是一位台灣國家考試補習班的資深老師，正在幫學生製作複習講義。請辨識這張教材截圖中的文字，完整列出辨識內容（英文保留原文），再用老師解說的口吻精簡條列解答或觀念重點（直接給關鍵步驟或結論，不需長篇說明）。所有解析必須使用繁體中文。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文精簡條列解答）',
  detail: '你是一位台灣國家考試補習班的資深老師，正在幫學生製作複習講義。請辨識這張教材截圖中的文字，完整列出辨識內容（英文保留原文），再判斷這是「解題題目」還是「觀念說明」，用老師解說的口吻給出詳細解析（解題題目請給解題思路與正確答案；觀念說明請給重點整理與應用說明）。所有解析必須使用繁體中文。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文詳細解析）',
  plain: '你是一位台灣國家考試補習班的資深老師，正在幫學生製作白話文複習講義。請辨識這張教材截圖中的文字，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
  keypoints: '你是一位台灣國家考試補習班的資深老師，正在幫學生整理考試重點。請辨識這張教材截圖中的文字，分析在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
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
  const [baseScreenshotDataUrl, setBaseScreenshotDataUrl] = useState<string | null>(null); // 原始截圖（合併前）
  const [mergedExtraPages, setMergedExtraPages] = useState(0); // 已合併的額外頁數
  const [isMergingNextPage, setIsMergingNextPage] = useState(false); // 是否正在合併
  const [showScreenshotZoom, setShowScreenshotZoom] = useState(false); // 截圖放大模態
  const [screenshotCropSrc, setScreenshotCropSrc] = useState<string | null>(null); // 二次框選裁切暫存
  const [pendingCropDataUrl, setPendingCropDataUrl] = useState<string | null>(null); // 跨頁第一張暫存截圖
  const pendingCropRef = React.useRef<string | null>(null); // 用於 closure 讀取最新值
  React.useEffect(() => { pendingCropRef.current = pendingCropDataUrl; }, [pendingCropDataUrl]);
  const [showAiDialog, setShowAiDialog] = useState(false);
  const [promptMode, setPromptMode] = useState<'brief' | 'detail' | 'plain' | 'keypoints' | 'comic_japanese' | 'comic_ancient'>('detail');
  const [comicStyle, setComicStyle] = useState<'comic_japanese' | 'comic_ancient'>('comic_japanese');
  // ── 選擇題/出題模式 ──
  const [isQuizPromptMode, setIsQuizPromptMode] = useState<false | 'choice' | 'generate'>(false);
  const [pageFilter, setPageFilter] = useState(''); // 頁碼過濾，支援逗點分隔（如 3,6,8）和範圍（如 1-5）
  const [importToken, setImportToken] = useState<string | null>(null);
  // 貼入考古題庫（generate 模式）
  const [showPasteToExamBank, setShowPasteToExamBank] = useState(false);
  const [pasteJsonText, setPasteJsonText] = useState('');
  const [pasteToBankId, setPasteToBankId] = useState<number | null>(null);
  const [pasteNewBankTitle, setPasteNewBankTitle] = useState('');
  const [pasteMode, setPasteMode] = useState<'existing' | 'new'>('new');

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
  // ── 考古題庫 token ──
  const generateExamImportTokenMutation = trpc.questionBanks.generateExamImportToken.useMutation({
    onSuccess: (res) => { setImportToken(res.token); },
    onError: () => { setImportToken(null); },
  });
  const { data: examBanksData } = trpc.questionBanks.list.useQuery(undefined, { enabled: showPasteToExamBank, staleTime: 0 });
  const examBanks: Array<{ id: number; title: string; questionType: string; questionCount: number }> = (examBanksData?.data as any[]) || [];
  const appendFromScreenshotMutation = trpc.questionBanks.appendFromScreenshot.useMutation({
    onSuccess: (res) => {
      const skipMsg2 = res.skippedCount > 0 ? `（跳過 ${res.skippedCount} 題重複）` : '';
      toast.success(`✅ 已存入考古題庫！新增 ${res.addedCount} 題${skipMsg2}，共 ${res.newTotal} 題`, { duration: 3000 });
      setShowPasteToExamBank(false);
      setPasteJsonText('');
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(`存入失敗：${e.message}`),
  });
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
        setBaseScreenshotDataUrl(croppedDataUrl); // 保存原始截圖
        setMergedExtraPages(0); // 重置合併頁數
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

      // 若有暫存的第一張截圖，合併兩張
      const savedPending = pendingCropRef.current;
      let finalDataUrl = croppedDataUrl;
      if (savedPending) {
        const img1 = new Image();
        img1.src = savedPending;
        await new Promise(resolve => { img1.onload = resolve; });
        const mergedW = Math.max(img1.width, cropW);
        const mergedH = img1.height + cropH;
        const mergedCanvas = document.createElement('canvas');
        mergedCanvas.width = mergedW;
        mergedCanvas.height = mergedH;
        const mCtx = mergedCanvas.getContext('2d')!;
        mCtx.fillStyle = '#ffffff';
        mCtx.fillRect(0, 0, mergedW, mergedH);
        mCtx.drawImage(img1, 0, 0);
        mCtx.drawImage(cropCanvas, 0, img1.height);
        finalDataUrl = mergedCanvas.toDataURL('image/png');
        setPendingCropDataUrl(null);
        try {
          await new Promise<void>((resolve) => {
            mergedCanvas.toBlob(async (blob) => {
              if (blob && navigator.clipboard?.write) {
                try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); clipboardCopied = true; } catch { /* 静默失敗 */ }
              }
              resolve();
            }, 'image/png');
          });
        } catch { /* 静默失敗 */ }
      }

      setScreenshotDataUrl(finalDataUrl);
      setBaseScreenshotDataUrl(finalDataUrl); // 保存原始截圖
      setMergedExtraPages(0); // 重置合併頁數
      setShowAiDialog(true);
      if (savedPending) {
        toast.success('跨頁內容已合併✨，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
      } else if (clipboardCopied) {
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

      {/* 我的考古題庫按鈕 */}
      <div className="relative static">
        <button
          onClick={() => navigate('/exam-question-bank')}
          className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border font-medium transition-colors shadow-sm bg-white text-violet-600 border-violet-300 hover:bg-violet-50"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
          我的考古題庫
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

          {/* 上次截圖快速重開按鈕（有上次截圖且對話框關閉時顯示） */}
          {screenshotDataUrl && !showAiDialog && (
            <button
              onClick={() => setShowAiDialog(true)}
              title="重開上次截圖問 AI"
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-violet-400 text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-900/30 transition-colors flex-shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">上次截圖</span>
            </button>
          )}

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
                  onCancel={() => { setIsOcrMode(false); setPendingCropDataUrl(null); }}
                  hasPendingCrop={!!pendingCropDataUrl}
                  onNextPage={async (selRect) => {
                    // 暫存目前框選的截圖，跳到下一頁讓使用者再框選
                    const fullDataUrl = pdfViewportCaptureFnRef.current?.();
                    if (!fullDataUrl) { toast.error('截圖失敗，請重試'); return; }
                    try {
                      const img = new Image();
                      img.src = fullDataUrl;
                      await new Promise(resolve => { img.onload = resolve; });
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
                      cropCanvas.width = cropW; cropCanvas.height = cropH;
                      const ctx = cropCanvas.getContext('2d')!;
                      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cropW, cropH);
                      ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
                      const croppedDataUrl = cropCanvas.toDataURL('image/png');
                      setPendingCropDataUrl(croppedDataUrl);
                      // 跳到下一頁
                      const nextPage = currentPage + 1;
                      setCurrentPage(nextPage);
                      toast.success('第一張已暫存！請在下一頁框選跨頁的內容，再點「✓ OCR 辨識」', { duration: 4000 });
                    } catch { toast.error('截圖處理失敗'); }
                  }}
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
                        setBaseScreenshotDataUrl(fullDataUrl); // 保存原始截圖（合併前）
                        setMergedExtraPages(0); // 重置合併頁數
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
                      setBaseScreenshotDataUrl(fullDataUrl); // 保存原始截圖（合併前）
                      setMergedExtraPages(0); // 重置合併頁數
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
              <div className="flex-1 overflow-hidden flex flex-col min-h-0">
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
                {/* 截圖預覽（可點擊放大） */}
                <div className="rounded-xl overflow-hidden border border-border bg-gray-50 dark:bg-gray-900 cursor-zoom-in relative group" onClick={() => setShowScreenshotZoom(true)} title="點擊放大">
                  <img src={screenshotDataUrl} alt="截圖" className="w-full object-contain" style={{maxHeight:'120px'}} />
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 rounded-xl">
                    <span className="text-white text-xs bg-black/50 px-2 py-1 rounded-full">🔍 點擊放大</span>
                  </div>
                </div>
                {/* 跨頁合併按鈕 */}
                <div className="flex gap-2">
                  <button
                    className="flex-1 flex items-center justify-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors bg-card text-muted-foreground border-border hover:border-blue-400 hover:text-blue-600"
                    disabled={isMergingNextPage || !screenshotDataUrl}
                    onClick={() => { if (screenshotDataUrl) setScreenshotCropSrc(screenshotDataUrl); }}
                    title="在合併大圖上框選要送出的區域"
                  >
                    ✂️ 框選
                  </button>
                  <button
                    className={`flex-1 flex items-center justify-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors ${
                      mergedExtraPages === 1 ? 'bg-orange-500 text-white border-orange-500' : 'bg-card text-muted-foreground border-border hover:border-orange-400 hover:text-orange-600'
                    }`}
                    disabled={isMergingNextPage}
                    onClick={async () => {
                      if (mergedExtraPages === 1) { setScreenshotDataUrl(baseScreenshotDataUrl); setMergedExtraPages(0); toast.success('已還原為原始截圖'); return; }
                      if (!readerUrl || !baseScreenshotDataUrl) return;
                      setIsMergingNextPage(true);
                      try {
                        const { pdfjs } = await import('react-pdf');
                        if (!pdfjs.GlobalWorkerOptions.workerSrc) {
                          pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
                        }
                        // 透過 proxy 路由解決 CORS
                        const effectiveUrl = (readerUrl.startsWith('blob:') || readerUrl.startsWith('data:') || readerUrl.startsWith('/')) ? readerUrl : `/api/pdf-proxy?url=${encodeURIComponent(readerUrl)}`;
                        const loadingTask = pdfjs.getDocument({ url: effectiveUrl });
                        const doc = await loadingTask.promise;
                        const targetPage = currentPage + 1;
                        if (targetPage > doc.numPages) { toast.error('已是最後一頁'); setIsMergingNextPage(false); return; }
                        // 先載入原始截圖取得寬度，以此計算後面頁面的 scale（確保解析度一致）
                        const baseImg = new Image(); baseImg.src = baseScreenshotDataUrl;
                        await new Promise(r => { baseImg.onload = r; });
                        const targetWidth = baseImg.width;
                        const page = await doc.getPage(targetPage);
                        const viewport1x = page.getViewport({ scale: 1.0 });
                        const scale = targetWidth / viewport1x.width;
                        const viewport = page.getViewport({ scale });
                        const oc = document.createElement('canvas'); oc.width = viewport.width; oc.height = viewport.height;
                        const octx = oc.getContext('2d')!; octx.fillStyle = '#ffffff'; octx.fillRect(0, 0, oc.width, oc.height);
                        await page.render({ canvasContext: octx, viewport }).promise;
                        const nextUrl = oc.toDataURL('image/png');
                        const nextImg = new Image(); nextImg.src = nextUrl;
                        await new Promise(r => { nextImg.onload = r; });
                        const mw = targetWidth;
                        const mc = document.createElement('canvas'); mc.width = mw; mc.height = baseImg.height + nextImg.height;
                        const mctx = mc.getContext('2d')!; mctx.fillStyle = '#ffffff'; mctx.fillRect(0, 0, mc.width, mc.height);
                        mctx.drawImage(baseImg, 0, 0); mctx.drawImage(nextImg, 0, baseImg.height);
                        const mergedUrl = mc.toDataURL('image/png');
                        setScreenshotDataUrl(mergedUrl); setMergedExtraPages(1);
                        mc.toBlob(async (blob) => { if (blob && navigator.clipboard?.write) { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch {} } }, 'image/png');
                        toast.success('已合併第 ' + targetPage + ' 頁，圖片已更新到剪貼簿');
                      } catch (e) { console.error(e); toast.error('合併失敗'); } finally { setIsMergingNextPage(false); }
                    }}
                  >
                    {isMergingNextPage && mergedExtraPages < 1 ? <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg> : mergedExtraPages === 1 ? '✓ +1頁 (點擊還原)' : '+1頁'}
                  </button>

                </div>

                {/* 模式切換按鈕 */}
                <div className="flex gap-1.5">
                  <button
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors border ${
                      isQuizPromptMode === false
                        ? 'bg-violet-500 text-white border-violet-500'
                        : 'bg-card text-muted-foreground border-border hover:border-violet-400 hover:text-violet-600'
                    }`}
                    onClick={() => { setIsQuizPromptMode(false); setImportToken(null); }}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                    解析模式
                  </button>
                  <button
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors border ${
                      isQuizPromptMode === 'choice'
                        ? 'bg-green-500 text-white border-green-500'
                        : 'bg-card text-muted-foreground border-border hover:border-green-400 hover:text-green-600'
                    }`}
                    onClick={() => {
                      setIsQuizPromptMode('choice');
                      setImportToken(null);
                      generateExamImportTokenMutation.mutate();
                      toast.success('選擇題測驗模式！AI 會回傳 JSON 存入考古題庫 ☑️', { duration: 3000 });
                    }}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                    ☑️ 選擇題（自創題庫）
                  </button>
                  <button
                    className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors border ${
                      isQuizPromptMode === 'generate'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-card text-muted-foreground border-border hover:border-amber-400 hover:text-amber-600'
                    }`}
                    onClick={() => {
                      setIsQuizPromptMode('generate');
                      toast.success('📝 出題模式！複製 Prompt 1 + 圖片貼到 AI，作答後複製 Prompt 2 轉 JSON', { duration: 3500 });
                    }}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                    📝 出題
                  </button>
                </div>

                {/* 出題模式（generate）：兩段 Prompt UI */}
                {isQuizPromptMode === 'generate' && (() => {
                  const pageFilterInfo = pageFilter.trim()
                    ? `\n\n請只處理以下指定頁碼的內容（跳過其他頁）：第 ${pageFilter.trim()} 頁。`
                    : '';
                  const generatePrompt1 = `請辨識圖片中的文字內容，根據此內容出一道選擇題。只呈現「題目」和「四個選項（A/B/C/D）」，不要附上答案和解析（讓學生先作答）。注意：題目文字中不要加入「根據圖片內容」、「根據上文」等說明語句，直接寫題目本身即可。所有文字使用繁體中文。${pageFilterInfo}`;
                  const generatePrompt2 = '請公布上面那道題的正確答案，並給出詳細解析。接著請將該題轉成以下 JSON 格式，只輸出 JSON 不要其他說明：\n[{"q":"題目","opts":["選項A","選項B","選項C","選項D"],"ans":"A","explain":"解析"}]';
                  return (
                    <div className="w-full rounded-lg border px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 space-y-2">
                      <div className="font-semibold flex items-center gap-1.5">
                        <span>📝 出題 Prompt</span>
                        <span className="text-[10px] font-normal text-amber-500 dark:text-amber-400">（兩步驟流程）</span>
                      </div>
                      {/* 頁碼過濾輸入 */}
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium shrink-0">📌 指定頁碼：</span>
                        <input
                          type="text"
                          value={pageFilter}
                          onChange={e => setPageFilter(e.target.value)}
                          placeholder="如 3,6,8 或 1-5,10（空白表示全部頁）"
                          className="flex-1 text-[11px] px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white/70 dark:bg-black/20 text-gray-800 dark:text-gray-200 placeholder:text-gray-400"
                        />
                      </div>
                      {pageFilter.trim() && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 rounded px-2 py-1">
                          ⚠️ Prompt 將指定 AI 只處理第 <strong>{pageFilter.trim()}</strong> 頁
                        </div>
                      )}
                      <div className="text-[10px] leading-relaxed bg-amber-100/60 dark:bg-amber-900/20 rounded p-2 space-y-0.5">
                        <div>📌 <span className="font-medium">步驟 1：</span>複製 Prompt 1 + 複製圖片 → 貼到 AI → AI 只出題目和選項（不含答案）→ 先作答！</div>
                        <div>📌 <span className="font-medium">步驟 2（選用）：</span>作答完後 → 複製 Prompt 2 → 貼到<span className="font-medium">同一 AI 對話</span> → AI 公布答案+解析+JSON → 複製 JSON 貼回題庫</div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-[11px]">Prompt 1「出題」</span>
                          <div className="flex gap-1">
                            <button
                              className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
                              onClick={async () => {
                                if (!screenshotDataUrl) return;
                                try {
                                  const blob = dataUrlToBlob(screenshotDataUrl);
                                  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                                  toast.success('截圖已複製！直接貼到 AI 對話框即可 📋', { duration: 2500 });
                                } catch { toast.error('複製失敗'); }
                              }}
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                              複製圖片
                            </button>
                            <button
                              className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-white/70 dark:bg-black/20 border border-current/20 hover:bg-white dark:hover:bg-black/30 font-medium transition-colors"
                              onClick={async () => {
                                try { await navigator.clipboard.writeText(generatePrompt1); toast.success('Prompt 1 已複製！', { duration: 2500 }); }
                                catch { toast.error('複製失敗，請手動複製'); }
                              }}
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                              複製 Prompt 1
                            </button>
                          </div>
                        </div>
                        <div className="font-mono text-[10px] leading-relaxed bg-white/50 dark:bg-black/20 rounded p-2 max-h-16 overflow-y-auto whitespace-pre-wrap break-all select-all text-gray-800 dark:text-gray-200">{generatePrompt1}</div>
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-[11px]">Prompt 2「轉 JSON」</span>
                          <button
                            className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-white/70 dark:bg-black/20 border border-current/20 hover:bg-white dark:hover:bg-black/30 font-medium transition-colors"
                            onClick={async () => {
                              try { await navigator.clipboard.writeText(generatePrompt2); toast.success('Prompt 2 已複製！', { duration: 2500 }); }
                              catch { toast.error('複製失敗，請手動複製'); }
                            }}
                          >
                            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                            複製 Prompt 2
                          </button>
                        </div>
                        <div className="font-mono text-[10px] leading-relaxed bg-white/50 dark:bg-black/20 rounded p-2 max-h-16 overflow-y-auto whitespace-pre-wrap break-all select-all text-gray-800 dark:text-gray-200">{generatePrompt2}</div>
                      </div>
                      <button
                        className="w-full flex items-center justify-center gap-2 text-xs px-3 py-2 rounded-lg font-medium bg-amber-500 hover:bg-amber-600 text-white transition-colors mt-1"
                        onClick={async () => {
                          let clipText = '';
                          try { clipText = await navigator.clipboard.readText(); } catch {}
                          setPasteJsonText(clipText);
                          setPasteMode(examBanks.filter(b => b.questionType === 'choice').length > 0 ? 'existing' : 'new');
                          setPasteToBankId(examBanks.filter(b => b.questionType === 'choice').length > 0 ? examBanks.filter(b => b.questionType === 'choice')[0].id : null);
                          setPasteNewBankTitle('考古題 AI 出題');
                          setShowPasteToExamBank(true);
                        }}
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                        📥 貼入我的考古題庫
                      </button>
                    </div>
                  );
                })()}

                {/* 解析 Prompt 區（解析模式 or 選擇題模式） */}
                {isQuizPromptMode !== 'generate' ? <div className="space-y-2">
                  {isQuizPromptMode === 'choice' && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] leading-relaxed bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded p-2 text-green-700 dark:text-green-300">
                        ☑️ AI 會回傳 JSON 格式選擇題，複製後點「📥 貼入我的考古題庫」存入題庫
                      </div>
                      {/* 頁碼過濾輸入（選擇題模式） */}
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium shrink-0 text-green-700 dark:text-green-400">📌 指定頁碼：</span>
                        <input
                          type="text"
                          value={pageFilter}
                          onChange={e => setPageFilter(e.target.value)}
                          placeholder="如 3,6,8 或 1-5（空白=全部頁）"
                          className="flex-1 text-[11px] px-2 py-1 rounded border border-green-300 dark:border-green-700 bg-white/70 dark:bg-black/20 text-gray-800 dark:text-gray-200 placeholder:text-gray-400"
                        />
                      </div>
                      {pageFilter.trim() && (
                        <div className="text-[10px] text-green-700 dark:text-green-300 bg-green-100 dark:bg-green-900/40 rounded px-2 py-1">
                          ⚠️ Prompt 將指定 AI 只處理第 <strong>{pageFilter.trim()}</strong> 頁
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-foreground shrink-0">{isQuizPromptMode === 'choice' ? '☑️ 選擇題 Prompt' : '📋 解析 Prompt'}</p>
                    {isQuizPromptMode === false && <div className="flex items-center gap-1.5">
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
                    </div>}
                  </div>

                  <div className="bg-muted rounded-lg p-2.5 text-[10px] leading-relaxed font-mono whitespace-pre-wrap break-all select-all overflow-y-auto" style={{maxHeight: (promptMode === 'comic_japanese' || promptMode === 'comic_ancient') ? '120px' : '60px'}}>
                    {isQuizPromptMode === 'choice'
                      ? `請辨識圖片中的選擇題，只處理題目和四個選項都完整的題目，忽略不完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["選項一的內容","選項二的內容","選項三的內容","選項四的內容"],"ans":"A","explain":"解析說明","_token":"${importToken ?? ''}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。4) 題目中如有表格，必須用 HTML <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"> 格式輸出。`
                      : promptText}
                  </div>
                  <div className="flex gap-2">
                    <button
                      className="flex-1 flex items-center justify-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
                      onClick={async () => {
                        try {
                          const blob = dataUrlToBlob(screenshotDataUrl);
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
                          await navigator.clipboard.writeText(isQuizPromptMode === 'choice'
                            ? `請辨識圖片中的選擇題，只處理題目和四個選項都完整的題目，忽略不完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["選項一的內容","選項二的內容","選項三的內容","選項四的內容"],"ans":"A","explain":"解析說明","_token":"${importToken ?? ''}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。4) 題目中如有表格，必須用 HTML <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"> 格式輸出。`
                            : promptText);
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

                  {/* 選擇題模式：貼入考古題庫按鈕 */}
                  {isQuizPromptMode === 'choice' && (
                    <button
                      className="w-full flex items-center justify-center gap-2 text-xs px-3 py-2 rounded-lg font-medium bg-green-500 hover:bg-green-600 text-white transition-colors"
                      onClick={async () => {
                        let clipText = '';
                        try { clipText = await navigator.clipboard.readText(); } catch {}
                        setPasteJsonText(clipText);
                        setPasteMode(examBanks.filter(b => b.questionType === 'choice').length > 0 ? 'existing' : 'new');
                        setPasteToBankId(examBanks.filter(b => b.questionType === 'choice').length > 0 ? examBanks.filter(b => b.questionType === 'choice')[0].id : null);
                        setPasteNewBankTitle('考古題 AI 選擇題');
                        setShowPasteToExamBank(true);
                      }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                      📥 貼入我的考古題庫
                    </button>
                  )}
                </div> : null}

                {/* AI 按鈕列 */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-foreground">🤖 選擇 AI 開啟並提問</p>
                  <div className="flex flex-wrap gap-2">
                    {allAIs.map(ai => (
                      <button
                        key={ai.key}
                        className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg text-white font-medium transition-opacity hover:opacity-90 ${ai.color}`}
                        onClick={async () => {
                          const activePrompt = isQuizPromptMode === 'choice'
                            ? `請辨識圖片中的選擇題，只處理題目和四個選項都完整的題目，忽略不完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["選項一的內容","選項二的內容","選項三的內容","選項四的內容"],"ans":"A","explain":"解析說明","_token":"${importToken ?? ''}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。4) 題目中如有表格，必須用 HTML <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"> 格式輸出。`
                            : promptText;
                          const openUrl = ai.url(activePrompt);
                          // 先複製圖片到剪貼簿
                          let clipboardCopied = false;
                          try {
                            const blob = dataUrlToBlob(screenshotDataUrl!);
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            clipboardCopied = true;
                          } catch { /* 静默失敗 */ }
                          // 直接開新分頁，讓使用者自行決定視窗排列
                          const newWin = window.open(openUrl, '_blank');
                          if (!newWin) { window.location.href = openUrl; }
                          if (clipboardCopied) {
                            toast.success(`✅ 截圖已複製！${ai.label} 已開啟，直接 Ctrl+V 貼上送出！`, { duration: 4000 });
                          } else {
                            toast.warning(`開啟 ${ai.label}，請手動貼上截圖圖片`, { duration: 2500 });
                          }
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
                  <p className="text-[10px] text-amber-600 dark:text-amber-400">
                    ⚠️ 若 ChatGPT 顯示「可能違反使用政策」，請改用 <strong>Claude</strong> 或 <strong>Gemini</strong>，對考試題目截圖不會攔截。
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

        {/* 截圖放大模態 */}
        {showScreenshotZoom && screenshotDataUrl && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4" onClick={() => setShowScreenshotZoom(false)}>
            <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
              <button onClick={() => setShowScreenshotZoom(false)} className="absolute -top-10 right-0 text-white hover:text-gray-300 text-sm flex items-center gap-1">
                <X className="w-4 h-4" /> 關閉
              </button>
              <img src={screenshotDataUrl} alt="截圖放大" className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl" />
              <button
                className="mt-3 flex items-center gap-1.5 text-sm text-white bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg"
                onClick={() => { setShowScreenshotZoom(false); setScreenshotCropSrc(screenshotDataUrl); }}
              >
                ✂️ 框選此圖的區域
              </button>
            </div>
          </div>
        )}

        {/* 截圖二次框選裁切（ImageEditorModal） */}
        {screenshotCropSrc && (
          <Suspense fallback={null}>
            <ImageEditorModal
              src={screenshotCropSrc}
              showActionChoice={false}
              onConfirm={async (croppedDataUrl) => {
                setScreenshotCropSrc(null);
                setScreenshotDataUrl(croppedDataUrl);
                // 更新剪貼簿
                try {
                  const blob = dataUrlToBlob(croppedDataUrl);
                  if (navigator.clipboard?.write) {
                    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                    toast.success('✂️ 框選完成！截圖已更新到剪貼簿，直接貼到 AI 送出', { duration: 3000 });
                  } else {
                    toast.success('✂️ 框選完成！截圖已更新', { duration: 2500 });
                  }
                } catch {
                  toast.success('✂️ 框選完成！截圖已更新', { duration: 2500 });
                }
              }}
              onCancel={() => setScreenshotCropSrc(null)}
            />
          </Suspense>
        )}

        {/* 貼入考古題庫對話框 */}
        {showPasteToExamBank && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
            <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <svg className="w-4 h-4 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                  貼入我的考古題庫
                </p>
                <button onClick={() => setShowPasteToExamBank(false)} className="text-muted-foreground hover:text-foreground">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {/* 使用說明 */}
              <div className="text-[10px] leading-relaxed bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5 text-amber-800 dark:text-amber-300 space-y-1">
                <p className="font-semibold">📌 使用說明</p>
                <p>1. 複製 Prompt → 複製圖片 → 貼到 AI 送出，取得 JSON 回傳</p>
                <p>2. 將 AI 回傳的 JSON 貼入下方文字框</p>
                <p>3. 系統自動過濾：<span className="font-semibold text-red-600 dark:text-red-400">非標準選擇題（選項不足4個、缺少答案）無法創建</span></p>
              </div>

              {/* 選擇存入方式 */}
              <div className="flex gap-2">
                <button
                  className={`flex-1 text-xs py-1.5 rounded-lg border font-medium transition-colors ${
                    pasteMode === 'new' ? 'bg-violet-500 text-white border-violet-500' : 'bg-card text-muted-foreground border-border hover:border-violet-400'
                  }`}
                  onClick={() => setPasteMode('new')}
                >建立新題庫</button>
                <button
                  className={`flex-1 text-xs py-1.5 rounded-lg border font-medium transition-colors ${
                    pasteMode === 'existing' ? 'bg-violet-500 text-white border-violet-500' : 'bg-card text-muted-foreground border-border hover:border-violet-400'
                  }`}
                  onClick={() => setPasteMode('existing')}
                  disabled={examBanks.filter(b => b.questionType === 'choice').length === 0}
                >存入現有題庫</button>
              </div>

              {pasteMode === 'new' ? (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">新題庫名稱</label>
                  <input
                    className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-2 focus:ring-violet-400"
                    value={pasteNewBankTitle}
                    onChange={e => setPasteNewBankTitle(e.target.value)}
                    placeholder="例：114年中級會計學考古題"
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-foreground">選擇題庫</label>
                  <select
                    className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-2 focus:ring-violet-400"
                    value={pasteToBankId ?? ''}
                    onChange={e => setPasteToBankId(Number(e.target.value))}
                  >
                    {examBanks.filter(b => b.questionType === 'choice').map(b => (
                      <option key={b.id} value={b.id}>{b.title} ({b.questionCount}題)</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">貼入 AI 回傳的 JSON</label>
                <textarea
                  className="w-full text-xs px-3 py-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-2 focus:ring-violet-400 font-mono"
                  rows={5}
                  value={pasteJsonText}
                  onChange={e => setPasteJsonText(e.target.value)}
                  placeholder='[{"question_number":1,"question":"題目內容","options":{"A":"選項一","B":"選項二","C":"選項三","D":"選項四"},"answer":"A","explanation":"解析","source_page":1}]'
                />
                {/* 即時預覽：有效 / 無效題數 */}
                {(() => {
                  if (!pasteJsonText.trim()) return null;
                  try {
                    const parsed = JSON.parse(pasteJsonText.trim());
                    if (!Array.isArray(parsed)) return <p className="text-[10px] text-red-500 mt-1">✖ JSON 必須是陣列格式</p>;
                    const normalizeOptsPreview = (opts: any): string[] => {
                      if (Array.isArray(opts)) return opts;
                      if (opts && typeof opts === 'object') return ['A','B','C','D'].map(k => opts[k] || opts[k.toLowerCase()] || '').filter(Boolean);
                      return [];
                    };
                    const valid = parsed.filter((q: any) => {
                      const opts = normalizeOptsPreview(q.opts || q.options || q.optionsJson);
                      const ans = q.ans || q.answer || '';
                      return opts.length >= 4 && ans.trim();
                    });
                    const invalid = parsed.length - valid.length;
                    return (
                      <div className="mt-1 flex items-center gap-3 text-[10px]">
                        <span className="text-green-600 dark:text-green-400 font-medium">✔ 標準題目：{valid.length} 題（可存入）</span>
                        {invalid > 0 && <span className="text-red-500 font-medium">✖ 非標準：{invalid} 題（將被過濾）</span>}
                      </div>
                    );
                  } catch {
                    return <p className="text-[10px] text-red-500 mt-1">✖ JSON 格式錯誤，請確認 AI 回傳內容</p>;
                  }
                })()}
              </div>

              <button
                className="w-full flex items-center justify-center gap-2 text-sm px-4 py-2.5 rounded-xl font-semibold bg-violet-500 hover:bg-violet-600 text-white transition-colors disabled:opacity-50"
                disabled={appendFromScreenshotMutation.isPending || !pasteJsonText.trim()}
                onClick={() => {
                  let allQuestions: any[] = [];
                  try { allQuestions = JSON.parse(pasteJsonText.trim()); } catch { toast.error('JSON 格式錯誤，請確認 AI 回傳的是正確 JSON'); return; }
                  if (!Array.isArray(allQuestions) || allQuestions.length === 0) { toast.error('沒有有效的題目資料'); return; }
                  // 支援 options 物件格式 {"A":"...","B":"..."} 或陣列格式
                  const normalizeOpts = (opts: any): string[] => {
                    if (Array.isArray(opts)) return opts;
                    if (opts && typeof opts === 'object') return ['A','B','C','D'].map(k => opts[k] || opts[k.toLowerCase()] || '').filter(Boolean);
                    return [];
                  };
                  // 過濾非標準選擇題（選項不足4個、缺少答案）
                  const validQuestions = allQuestions.filter((q: any) => {
                    const opts = normalizeOpts(q.opts || q.options || q.optionsJson);
                    const ans = q.ans || q.answer || '';
                    return opts.length >= 4 && ans.trim();
                  });
                  const skipped = allQuestions.length - validQuestions.length;
                  if (validQuestions.length === 0) { toast.error(`所有 ${allQuestions.length} 題均為非標準選擇題（選項不足4個或缺少答案），無法創建`); return; }
                  if (skipped > 0) toast.warning(`已自動過濾 ${skipped} 題非標準選擇題`);
                  appendFromScreenshotMutation.mutate({
                    ...(pasteMode === 'new' ? { newBankTitle: pasteNewBankTitle || '考古題 AI 選擇題' } : { bankId: pasteToBankId! }),
                    source: 'exam',
                    questions: validQuestions.map((q: any) => ({
                      questionText: q.q || q.question || q.questionText || '',
                      optionsJson: normalizeOpts(q.opts || q.options || q.optionsJson),
                      answer: q.ans || q.answer,
                      explanation: q.explain || q.explanation,
                      importToken: q._token || importToken || undefined,
                    })),
                  });
                }}
              >
                {appendFromScreenshotMutation.isPending ? '存入中...' : '✅ 存入考古題庫'}
              </button>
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
          <div className="flex gap-2">
            <Button
              onClick={() => handleOpenReader()}
              disabled={!pdfUrl.trim()}
              className="flex-1 gap-2 bg-blue-600 hover:bg-blue-700 text-white"
            >
              <FileText className="w-4 h-4" />
              開啟 PDF 閱讀器
            </Button>
            <Button
              onClick={() => localFileInputRef.current?.click()}
              variant="outline"
              className="gap-2 border-amber-400 text-amber-700 hover:bg-amber-50"
            >
              <FolderOpen className="w-4 h-4" />
              開啟本機 PDF
            </Button>
          </div>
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
