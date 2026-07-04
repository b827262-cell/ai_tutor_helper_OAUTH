/**
 * 課業答疑頁面
 * 支援：貼網址開啟 PDF、開啟本機 PDF（扣 1 點）、開啟本機圖片（扣 1 點）、
 *       開啟本機 Word（mammoth.js 轉 HTML，扣 1 點）、PPT 提示先轉 PDF
 * 截圖問 AI：框選截圖 + 整頁截圖，完全免費
 * 貼回 AI 筆記：儲存到「課業答疑」資料夾
 */
import { useState, useRef, lazy, Suspense, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft, FileText, Camera, X, Loader2, FolderOpen, ImageIcon,
  BookOpen, FileType2, BookmarkPlus, RefreshCw, Clipboard,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { EXTERNAL_AIS } from "@/lib/externalAIs";
import { PasteNoteTabPanel, type PasteNoteCard } from "./TutorChatHelpers";

const PdfViewer = lazy(() => import("@/components/PdfViewer"));
const OcrSelectionBox = lazy(() => import("@/components/OcrSelectionBox"));

// ─── 解析 Prompt ─────────────────────────────────────────
const ANALYZE_PROMPTS = {
  brief: '【重要】無論題目是中文還是英文，所有解析必須使用「繁體中文」回答，絕對不可用英文解析。請先辨識圖片中的文字內容，將辨識結果完整列出（英文題目保留原文）。再精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文精簡條列解答）',
  detail: '【重要】無論題目是中文還是英文，所有解析必須使用「繁體中文」回答，絕對不可用英文解析。請先辨識圖片中的文字內容，將辨識結果完整列出（英文題目保留原文）。再判斷這是「解題題目」還是「觀念說明」，並用繁體中文給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文詳細解析）',
  plain: '請辨識圖片中的文字內容，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
  keypoints: '請辨識圖片中的文字內容，分析這段內容在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
};

type PromptMode = 'brief' | 'detail' | 'plain' | 'keypoints';

// ─── 主元件 ──────────────────────────────────────────────
export default function StudyHelp() {
  const [, navigate] = useLocation();
  const { data: featureTogglesData } = trpc.featureToggles.getAll.useQuery();
  const showAiNoteTools = featureTogglesData?.toggles?.ai_note_tools === true;

  // ── 入口頁狀態 ──
  const [pdfUrl, setPdfUrl] = useState("");
  const [readerUrl, setReaderUrl] = useState<string | null>(null);
  const [readerTitle, setReaderTitle] = useState<string>("");

  // ── 閱讀器狀態 ──
  const [currentPage, setCurrentPage] = useState(1);

  // ── 截圖問 AI 狀態 ──
  const [isOcrMode, setIsOcrMode] = useState(false);
  const [ocrBoxSize, setOcrBoxSize] = useState({ width: 0, height: 0 });
  const [pdfContentEl, setPdfContentEl] = useState<HTMLDivElement | null>(null);
  const [ocrContentOffset, setOcrContentOffset] = useState({ offsetTop: 0, offsetLeft: 0, width: 0, height: 0 });
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);
  const [showAiDialog, setShowAiDialog] = useState(false);
  const [promptMode, setPromptMode] = useState<PromptMode>('detail');

  useEffect(() => {
    if (showAiNoteTools) return;
    setIsOcrMode(false);
    setShowPastePanel(false);
    setShowAiDialog(false);
  }, [showAiNoteTools]);

  // ── 本機 PDF ──
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);

  // ── 本機圖片 ──
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(null);
  const [localImageName, setLocalImageName] = useState<string>("");
  const localImageInputRef = useRef<HTMLInputElement>(null);
  const localImageRef = useRef<HTMLImageElement>(null);

  // ── 本機 Word ──
  const [wordHtml, setWordHtml] = useState<string>("");
  const [wordName, setWordName] = useState<string>("");
  const localWordInputRef = useRef<HTMLInputElement>(null);
  const wordContainerRef = useRef<HTMLDivElement>(null);

  // ── 截圖重新上傳 ──
  const replaceScreenshotInputRef = useRef<HTMLInputElement>(null);

  // ── 顯示模式：pdf | image | word ──
  const [viewMode, setViewMode] = useState<'pdf' | 'image' | 'word'>('pdf');

  // ── 貼回 AI 筆記 ──
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteNoteCards, setPasteNoteCards] = useState<PasteNoteCard[]>([]);
  const [lastOcrText] = useState<string>("");
  const utils = trpc.useUtils();
  const pasteNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
  });

  // ── 扣點 mutation ──
  const deductCreditsMutation = trpc.credits.deductCredits.useMutation();

  // ── Refs ──
  const pdfAreaRef = useRef<HTMLDivElement>(null);
  const pdfViewportCaptureFnRef = useRef<(() => string | null) | null>(null);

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

  // ── 追蹤 pdfContentEl 相對於 pdfAreaRef 的位置 ──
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

  // ── 全域 paste 事件監聽：在閱讀器模式下支援 Ctrl+V 貼上截圖 ──
  useEffect(() => {
    if (!readerUrl) return;
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            if (dataUrl) {
              setScreenshotDataUrl(dataUrl);
              setShowAiDialog(true);
              setIsOcrMode(false);
              toast.success('剪貼板圖片已讀取！選擇 AI 開始提問 📸', { duration: 2500 });
            }
          };
          reader.readAsDataURL(blob);
          e.preventDefault();
          return;
        }
      }
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [readerUrl]);

  // ── 截圖後裁切邏輯 ──
  const handleOcrConfirm = useCallback(async (selRect: { x: number; y: number; width: number; height: number }) => {
    setIsOcrMode(false);

    // 圖片模式：直接從 img 元素裁切
    if (viewMode === 'image' && localImageRef.current) {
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

    // Word 模式：用 html2canvas 截取選取範圍
    if (viewMode === 'word' && wordContainerRef.current) {
      try {
        const html2canvas = (await import('html2canvas')).default;
        const container = wordContainerRef.current;
        const containerRect = container.getBoundingClientRect();
        // 截取可見區域（viewport）而非整個捧動區域，避免記憶體問題
        const visibleH = Math.min(container.clientHeight, window.innerHeight);
        // 清理 html2canvas 不支援的顏色屬性
        // 問題來源：
        //   1. Word HTML 有 windowtext 等 Windows 系統顏色關鍵字
        //   2. Tailwind 4 的 CSS 變數使用 oklch() 格式，html2canvas 不支援
        // 解決方案：在 onclone 後對所有元素用 getComputedStyle 讀取實際顏色値，
        //   再將 background-color / color 用 rgb() 格式寫入 inline style，覆蓋原始設定
        const cleanHtml2canvasColors = (clonedDoc: Document) => {
          // 先清理 inline style 中的 Windows 系統顏色關鍵字
          const UNSAFE_KEYWORD_RE = /\b(windowtext|activeborder|activecaption|appworkspace|buttonface|buttonhighlight|buttonshadow|buttontext|captiontext|graytext|highlight|highlighttext|inactiveborder|inactivecaption|inactivecaptiontext|infobackground|infotext|menu|menutext|scrollbar|threeddarkshadow|threedface|threedhighlight|threedlightshadow|threedshadow|window|windowframe)\b/gi;
          // 匹配 oklch()、lab()、lch()、color() 等現代顏色函數
          const MODERN_COLOR_FN_RE = /\b(oklch|oklab|lab|lch|color|color-mix|light-dark)\s*\(/gi;

          clonedDoc.querySelectorAll<HTMLElement>('*').forEach(el => {
            // 清理 inline style 中的不安全顏色關鍵字
            const inlineStyle = el.getAttribute('style');
            if (inlineStyle) {
              UNSAFE_KEYWORD_RE.lastIndex = 0;
              MODERN_COLOR_FN_RE.lastIndex = 0;
              const hasUnsafe = UNSAFE_KEYWORD_RE.test(inlineStyle) || MODERN_COLOR_FN_RE.test(inlineStyle);
              if (hasUnsafe) {
                UNSAFE_KEYWORD_RE.lastIndex = 0;
                MODERN_COLOR_FN_RE.lastIndex = 0;
                const cleaned = inlineStyle
                  .split(';')
                  .filter(decl => {
                    const t = decl.trim();
                    if (!t) return false;
                    UNSAFE_KEYWORD_RE.lastIndex = 0;
                    MODERN_COLOR_FN_RE.lastIndex = 0;
                    return !UNSAFE_KEYWORD_RE.test(t) && !MODERN_COLOR_FN_RE.test(t);
                  })
                  .join(';');
                if (cleaned) el.setAttribute('style', cleaned);
                else el.removeAttribute('style');
              }
            }

            // 用 getComputedStyle 讀取實際算出的顏色，將 oklch 等現代格式覆蓋為 rgb()
            // 只處理會影響顯示的顏色屬性
            try {
              const computed = window.getComputedStyle(el);
              const overrides: string[] = [];

              const colorProps = ['color', 'background-color', 'border-color',
                'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
                'outline-color', 'text-decoration-color'];

              for (const prop of colorProps) {
                const val = computed.getPropertyValue(prop);
                if (val && (MODERN_COLOR_FN_RE.lastIndex = 0, MODERN_COLOR_FN_RE.test(val))) {
                  // oklch 等現代顏色無法被 html2canvas 解析，改用安全預設値
                  if (prop === 'color') overrides.push('color: #000000');
                  else if (prop === 'background-color') overrides.push('background-color: transparent');
                  else overrides.push(`${prop}: transparent`);
                }
              }

              if (overrides.length > 0) {
                const existing = el.getAttribute('style') || '';
                el.setAttribute('style', existing + ';' + overrides.join(';'));
              }
            } catch { /* getComputedStyle 失敗則跳過 */ }
          });
        };
        // 策略：用 html2canvas 截整個可見區域（不用 y 偏移），再用 selRect 百分比直接裁切
        // 這樣可以避免 html2canvas y 參數的行為不確定問題
        const H2C_SCALE = 2;
        const fullCanvas = await html2canvas(container, {
          backgroundColor: '#ffffff',
          scale: H2C_SCALE,
          useCORS: true,
          allowTaint: true,
          logging: false,
          scrollX: 0,
          scrollY: 0,
          x: 0,
          y: 0,
          width: container.clientWidth,
          height: visibleH,
          windowWidth: container.clientWidth,
          windowHeight: visibleH,
          onclone: (clonedDoc: Document) => {
            // 先清理顏色
            cleanHtml2canvasColors(clonedDoc);
            // 將 clone 的容器捲動到和原容器相同的位置
            const clonedContainer = clonedDoc.querySelector('[data-word-container]') as HTMLElement | null;
            if (clonedContainer) {
              clonedContainer.scrollTop = container.scrollTop;
            }
            // 把所有外部圖片的 src 替換為後端代理 URL，繞過 CORS 限制
            clonedDoc.querySelectorAll<HTMLImageElement>('img').forEach(img => {
              const src = img.getAttribute('src');
              if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
                img.setAttribute('src', `/api/img-proxy?url=${encodeURIComponent(src)}`);
                img.setAttribute('crossorigin', 'anonymous');
              }
            });
          },
        });
        // selRect 是相對於 pdfAreaRef（OcrSelectionBox 的父容器）的百分比
        const pdfArea = pdfAreaRef.current;
        const pdfAreaRect = pdfArea?.getBoundingClientRect() ?? containerRect;
        // selRect 相對於 pdfAreaRef 的螢幕像素位置
        const selScreenX = pdfAreaRect.left + (selRect.x / 100) * pdfAreaRect.width;
        const selScreenY = pdfAreaRect.top + (selRect.y / 100) * pdfAreaRect.height;
        const selScreenW = (selRect.width / 100) * pdfAreaRect.width;
        const selScreenH = (selRect.height / 100) * pdfAreaRect.height;
        // 相對於 wordContainerRef 可見區域頂部左上角的像素位置
        const cropX = (selScreenX - containerRect.left) * H2C_SCALE;
        const cropY = (selScreenY - containerRect.top) * H2C_SCALE;
        console.log('[Word截圖 DEBUG2]', {
          selRect,
          pdfAreaRect: { top: pdfAreaRect.top, left: pdfAreaRect.left, width: pdfAreaRect.width, height: pdfAreaRect.height },
          containerRect: { top: containerRect.top, left: containerRect.left, width: containerRect.width, height: containerRect.height },
          scrollTop: container.scrollTop,
          visibleH,
          fullCanvasSize: `${fullCanvas.width}x${fullCanvas.height}`,
          selScreenX, selScreenY, selScreenW, selScreenH,
          cropX, cropY, cropW: selScreenW * H2C_SCALE, cropH: selScreenH * H2C_SCALE,
        });
        const cropW = selScreenW * H2C_SCALE;
        const cropH = selScreenH * H2C_SCALE;
        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, cropW);
        cropped.height = Math.max(1, cropH);
        const ctx = cropped.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cropped.width, cropped.height);
        ctx.drawImage(fullCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        const fullDataUrl = cropped.toDataURL('image/png');
        let clipboardCopied = false;
        await new Promise<void>((resolve) => {
          cropped.toBlob(async (blob) => {
            if (blob && navigator.clipboard?.write) {
              try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); clipboardCopied = true; } catch { /* 静默失敗 */ }
            }
            resolve();
          }, 'image/png');
        });
        setScreenshotDataUrl(fullDataUrl);
        setShowAiDialog(true);
        if (clipboardCopied) toast.success('截圖已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
        else toast.success('截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
      } catch (err) { console.error('[Word 框選截圖失敗]', err); toast.error('截圖失敗，請重試'); }
      return;
    }

    // PDF 模式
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
    } catch { toast.error('截圖處理失敗'); }
  }, [pdfContentEl, viewMode, localImageUrl]);

  // ── 整頁截圖（onFullPage） ──
  const handleFullPageScreenshot = useCallback(async () => {
    setIsOcrMode(false);

    // 圖片模式：整張圖片
    if (viewMode === 'image' && localImageRef.current) {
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

    // Word 模式：用 html2canvas 截取 Word 容器
    if (viewMode === 'word' && wordContainerRef.current) {
      try {
        const html2canvas = (await import('html2canvas')).default;
        const container2 = wordContainerRef.current;
        const visibleH2 = Math.min(container2.clientHeight, window.innerHeight);
        const cleanColors2 = (clonedDoc: Document) => {
          const UNSAFE_KW = /\b(windowtext|activeborder|activecaption|appworkspace|buttonface|buttonhighlight|buttonshadow|buttontext|captiontext|graytext|highlight|highlighttext|inactiveborder|inactivecaption|inactivecaptiontext|infobackground|infotext|menu|menutext|scrollbar|threeddarkshadow|threedface|threedhighlight|threedlightshadow|threedshadow|window|windowframe)\b/gi;
          const MODERN_FN = /\b(oklch|oklab|lab|lch|color|color-mix|light-dark)\s*\(/gi;
          clonedDoc.querySelectorAll<HTMLElement>('*').forEach(el => {
            const s = el.getAttribute('style');
            if (s) {
              UNSAFE_KW.lastIndex = 0; MODERN_FN.lastIndex = 0;
              if (UNSAFE_KW.test(s) || MODERN_FN.test(s)) {
                UNSAFE_KW.lastIndex = 0; MODERN_FN.lastIndex = 0;
                const cleaned = s.split(';').filter(p => {
                  const t = p.trim(); if (!t) return false;
                  UNSAFE_KW.lastIndex = 0; MODERN_FN.lastIndex = 0;
                  return !UNSAFE_KW.test(t) && !MODERN_FN.test(t);
                }).join(';');
                if (cleaned) el.setAttribute('style', cleaned); else el.removeAttribute('style');
              }
            }
            try {
              const computed = window.getComputedStyle(el);
              const overrides: string[] = [];
              const colorProps = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color'];
              for (const prop of colorProps) {
                const val = computed.getPropertyValue(prop);
                MODERN_FN.lastIndex = 0;
                if (val && MODERN_FN.test(val)) {
                  if (prop === 'color') overrides.push('color: #000000');
                  else overrides.push(`${prop}: transparent`);
                }
              }
              if (overrides.length > 0) {
                const ex = el.getAttribute('style') || '';
                el.setAttribute('style', ex + ';' + overrides.join(';'));
              }
            } catch { /* skip */ }
          });
        };
        const canvas = await html2canvas(container2, {
          backgroundColor: '#ffffff',
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          scrollX: -window.scrollX,
          scrollY: -window.scrollY,
          x: 0,
          y: container2.scrollTop,
          width: container2.clientWidth,
          height: visibleH2,
          windowWidth: container2.clientWidth,
          windowHeight: visibleH2,
          onclone: cleanColors2,
        });
        const fullDataUrl = canvas.toDataURL('image/png');
        let clipboardCopied = false;
        await new Promise<void>((resolve) => {
          canvas.toBlob(async (blob) => {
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
      } catch (err) { console.error('[Word 整頁截圖失敗]', err); toast.error('整頁截圖失敗，請重試'); }
      return;
    }

    // PDF 模式：viewport capture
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
  }, [viewMode]);

  // ── 進入閱讀器（貼網址 PDF） ──
  const handleOpenReader = () => {
    const target = pdfUrl.trim();
    if (!target) { toast.error("請先貼上 PDF 網址"); return; }
    if (target.toLowerCase().startsWith("file://") || /^[a-zA-Z]:[/\\]/.test(target) || target.startsWith("\\\\")) {
      toast.error("無法載入本機檔案！請使用「開啟本機 PDF」按鈕", { duration: 5000 }); return;
    }
    if (!target.toLowerCase().includes(".pdf") && !target.toLowerCase().includes("download")) {
      toast.error("請確認網址是 PDF 格式"); return;
    }
    setViewMode('pdf');
    setReaderUrl(target);
    setReaderTitle(target.split('/').pop() ?? 'PDF 文件');
    setCurrentPage(1);
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
  };

  // ── 本機 PDF ──
  const handleLocalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      toast.error('請選擇 PDF 檔案'); return;
    }
    e.target.value = "";
    try {
      await deductCreditsMutation.mutateAsync({
        amount: 1,
        type: 'exam_screenshot',
        description: `課業答疑 - 開啟本機 PDF：${file.name}`,
      });
    } catch {
      toast.error('點數不足，無法開啟本機 PDF（需要 1 點）');
      return;
    }
    if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    const blobUrl = URL.createObjectURL(file);
    setLocalBlobUrl(blobUrl);
    setViewMode('pdf');
    setReaderUrl(blobUrl);
    setReaderTitle(file.name);
    setCurrentPage(1);
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
    toast.success(`已開啟：${file.name}（扣 1 點）`);
  };

  // ── 本機圖片 ──
  const handleLocalImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('請選擇圖片檔案（jpg/png/webp 等）'); return;
    }
    e.target.value = "";
    try {
      await deductCreditsMutation.mutateAsync({
        amount: 1,
        type: 'exam_screenshot',
        description: `課業答疑 - 開啟本機圖片：${file.name}`,
      });
    } catch {
      toast.error('點數不足，無法開啟本機圖片（需要 1 點）');
      return;
    }
    if (localImageUrl) URL.revokeObjectURL(localImageUrl);
    const blobUrl = URL.createObjectURL(file);
    setLocalImageUrl(blobUrl);
    setLocalImageName(file.name);
    setViewMode('image');
    setReaderUrl(blobUrl + '#image');
    setReaderTitle(file.name);
    setCurrentPage(1);
    setIsOcrMode(false);
    setShowAiDialog(false);
    setScreenshotDataUrl(null);
    toast.success(`已開啟：${file.name}（扣 1 點）`);
  };

  // ── 貼上截圖 ──
  // 使用隱藏 contenteditable + paste 事件，不需要 clipboard.read() 權限
  const handlePasteScreenshot = () => {
    // 建立一個隱藏的 contenteditable div
    const pasteTarget = document.createElement('div');
    pasteTarget.contentEditable = 'true';
    pasteTarget.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;width:1px;height:1px;overflow:hidden;';
    document.body.appendChild(pasteTarget);

    const onPaste = async (e: ClipboardEvent) => {
      e.preventDefault();
      document.body.removeChild(pasteTarget);
      document.removeEventListener('paste', onPaste, true);

      const items = e.clipboardData?.items;
      if (!items) {
        toast.info('剪貼簿沒有圖片，請先截圖（Win+Shift+S）再點此按鈕', { duration: 4000 });
        return;
      }
      const imageItem = Array.from(items).find(item => item.type.startsWith('image/'));
      if (!imageItem) {
        toast.info('剪貼簿沒有圖片，請先截圖（Win+Shift+S）再點此按鈕', { duration: 4000 });
        return;
      }
      const blob = imageItem.getAsFile();
      if (!blob) {
        toast.error('無法讀取剪貼簿圖片');
        return;
      }
      try {
        await deductCreditsMutation.mutateAsync({
          amount: 1,
          type: 'exam_screenshot',
          description: '課業答疑 - 貼上截圖',
        });
      } catch {
        toast.error('點數不足，無法貼上截圖（需要 1 點）');
        return;
      }
      if (localImageUrl) URL.revokeObjectURL(localImageUrl);
      const blobUrl = URL.createObjectURL(blob);
      setLocalImageUrl(blobUrl);
      setLocalImageName('貼上截圖');
      setViewMode('image');
      setReaderUrl(blobUrl + '#image');
      setReaderTitle('貼上截圖');
      setCurrentPage(1);
      setIsOcrMode(false);
      setShowAiDialog(false);
      setScreenshotDataUrl(null);
      toast.success('截圖已貼上（扣 1 點）');
    };

    // 監聽 paste 事件（capture 階段，最先捕獲）
    document.addEventListener('paste', onPaste, true);
    // 讓元素獲得焦點，觸發系統剪貼簿讀取
    pasteTarget.focus();
    // 提示使用者按 Ctrl+V
    toast.info('請按 Ctrl+V 貼上截圖', { duration: 3000 });
    // 5 秒後自動清除，避免元素殘留
    setTimeout(() => {
      if (document.body.contains(pasteTarget)) {
        document.body.removeChild(pasteTarget);
        document.removeEventListener('paste', onPaste, true);
      }
    }, 5000);
  };

  // ── 本機 Word（mammoth.js） ──
  const handleLocalWordSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.docx') && !name.endsWith('.doc')) {
      toast.error('請選擇 Word 檔案（.docx 或 .doc）'); return;
    }
    e.target.value = "";
    try {
      await deductCreditsMutation.mutateAsync({
        amount: 1,
        type: 'exam_screenshot',
        description: `課業答疑 - 開啟本機 Word：${file.name}`,
      });
    } catch {
      toast.error('點數不足，無法開啟本機 Word（需要 1 點）');
      return;
    }
    try {
      const arrayBuffer = await file.arrayBuffer();
      // 先讀取檔案文字，偵測是否為 HTML 格式的偽 .doc
      const textDecoder = new TextDecoder('utf-8', { fatal: false });
      const textContent = textDecoder.decode(arrayBuffer.slice(0, 1024));
      const isHtmlDoc = /^\s*(<html|<!DOCTYPE|<HTML)/i.test(textContent.trim()) ||
                        textContent.includes('<html') || textContent.includes('<HTML');
      let htmlResult = '';
      if (isHtmlDoc) {
        // HTML 格式的 .doc（從 Word 另存網頁格式）
        const fullText = textDecoder.decode(arrayBuffer);
        const parser = new DOMParser();
        const doc = parser.parseFromString(fullText, 'text/html');
        // 移除 script/style/meta/link
        doc.querySelectorAll('script, style, meta, link').forEach(el => el.remove());
        // 移除 Word 特有的 mso-* inline style，保留基本文字樣式
        // 同時移除 html2canvas 不支援的顏色值（windowtext, currentColor, inherit 等）
        const UNSUPPORTED_COLORS = /\b(windowtext|currentcolor|inherit|initial|unset|transparent|activeborder|activecaption|appworkspace|background|buttonface|buttonhighlight|buttonshadow|buttontext|captiontext|graytext|highlight|highlighttext|inactiveborder|inactivecaption|inactivecaptiontext|infobackground|infotext|menu|menutext|scrollbar|threeddarkshadow|threedface|threedhighlight|threedlightshadow|threedshadow|window|windowframe)\b/gi;
        doc.querySelectorAll('[style]').forEach(el => {
          const style = el.getAttribute('style') || '';
          // 只保留基本樣式，移除 mso-* 和 font-family 等 Word 特有屬性
          const cleaned = style
            .split(';')
            .filter(s => {
              const trimmed = s.trim();
              if (!trimmed) return false;
              if (trimmed.startsWith('mso-')) return false;
              if (trimmed.startsWith('font-family')) return false;
              // 移除含有不支援顏色值的樣式
              if (UNSUPPORTED_COLORS.test(trimmed)) return false;
              return true;
            })
            .join(';');
          if (cleaned) el.setAttribute('style', cleaned);
          else el.removeAttribute('style');
        });
        // 移除 Word 特有的 class 屬性（如 MsoNormal 等）
        doc.querySelectorAll('[class]').forEach(el => {
          const cls = el.getAttribute('class') || '';
          if (/^Mso/i.test(cls)) el.removeAttribute('class');
        });
        htmlResult = doc.body?.innerHTML || fullText;
      } else {
        // 標準 .docx 格式，用 mammoth.js 轉換
        const mammoth = await import('mammoth');
        const result = await mammoth.convertToHtml({ arrayBuffer });
        htmlResult = result.value;
      }
      setWordHtml(htmlResult);
      setWordName(file.name);
      setViewMode('word');
      setReaderUrl(file.name + '#word');
      setReaderTitle(file.name);
      setCurrentPage(1);
      setIsOcrMode(false);
      setShowAiDialog(false);
      setScreenshotDataUrl(null);
      toast.success(`已開啟：${file.name}（扣 1 點）`);
    } catch {
      toast.error('Word 檔案轉換失敗，請確認檔案格式正確（支援 .docx 或 .doc）');
    }
  };

  // ── PPT 提示 ──
  const handlePptHint = () => {
    toast.info('PPT 請先在 PowerPoint 中另存為 PDF，再使用「開啟本機 PDF」開啟', { duration: 6000 });
  };

  const allAIs = EXTERNAL_AIS.filter(ai => !ai.hidden);
  const promptText = ANALYZE_PROMPTS[promptMode];

  // ─────────────────────────────────────────────────────────
  // 閱讀器模式
  // ─────────────────────────────────────────────────────────
  if (readerUrl) {
    return (
      <div className="flex flex-col h-screen bg-gray-100 dark:bg-gray-900 overflow-hidden">
        {/* 頂部工具列 */}
        <div className="flex items-center gap-2 px-3 py-2 bg-card border-b border-border flex-shrink-0">
          <button
            onClick={() => {
              setReaderUrl(null);
              setIsOcrMode(false);
              setShowAiDialog(false);
              setScreenshotDataUrl(null);
            }}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">返回</span>
          </button>
          <div className="w-px h-5 bg-border mx-1 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">
              {viewMode === 'pdf' ? '📄' : viewMode === 'image' ? '🖼️' : '📝'} 課業答疑
            </p>
            <p className="text-[10px] text-muted-foreground truncate">{readerTitle}</p>
          </div>

          {/* 貼上截圖按鈕 */}
          <button
            onClick={() => {
              // 提示使用者按 Ctrl+V，不需要剪貼板讀取權限
              toast(
                <div className="flex flex-col gap-1">
                  <p className="font-semibold text-sm">📸 請按 Ctrl+V 貼上截圖</p>
                  <p className="text-xs text-gray-500">先用 Win+Shift+S 截圖，再按 Ctrl+V 即可讀取</p>
                </div>,
                { duration: 3000, icon: null }
              );
            }}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex-shrink-0"
            title="用 Win+Shift+S 截圖後，點此按鈕讀取剪貼板圖片"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
            <span className="hidden sm:inline">貼上截圖</span>
          </button>

          {showAiNoteTools && (
          <>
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
                : 'text-amber-700 border-amber-300 hover:bg-amber-50'
            }`}
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>{showPastePanel ? '關閉筆記' : '貼回 AI 筆記'}</span>
          </button>
          </>
          )}
        </div>

        {/* 截圖模式提示條 */}
        {showAiNoteTools && isOcrMode && (
          <div className="bg-violet-600 text-white text-xs px-4 py-1.5 text-center flex-shrink-0">
            📐 拖拉四角選取截圖範圍，點「OCR 辨識」確認截圖；或點「整頁截圖」截取整頁
          </div>
        )}

        {/* 主體：閱讀器 + 貼回筆記面板 */}
        <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
          <div className={`flex flex-col min-h-0 min-w-0 ${showPastePanel ? 'w-1/2' : 'w-full max-w-4xl mx-auto'} overflow-hidden bg-white dark:bg-card shadow-lg relative transition-all`}>
            <div ref={pdfAreaRef} className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col relative">

              {/* 圖片模式 */}
              {viewMode === 'image' ? (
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
              ) : viewMode === 'word' ? (
                /* Word 模式 */
                <div ref={wordContainerRef} data-word-container className="flex-1 overflow-auto bg-white dark:bg-card p-6">
                  <div className="text-xs text-muted-foreground mb-3 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" />
                    {wordName}
                    <span className="text-[10px] bg-blue-100 text-blue-700 rounded px-1.5 py-0.5">Word 轉換</span>
                  </div>
                  <div
                    className="prose prose-sm max-w-none dark:prose-invert"
                    dangerouslySetInnerHTML={{ __html: wordHtml }}
                  />
                </div>
              ) : (
                /* PDF 模式 */
                <Suspense fallback={
                  <div className="flex-1 flex items-center justify-center">
                    <Loader2 className="w-8 h-8 animate-spin text-primary" />
                  </div>
                }>
                  <PdfViewer
                    url={readerUrl}
                    className="flex-1 min-h-0 min-w-0"
                    showToolbar={true}
                    allowTextSelection={true}
                    onPageChange={setCurrentPage}
                    onViewportCaptureReady={(fn) => { pdfViewportCaptureFnRef.current = fn; }}
                    onContentAreaReady={setPdfContentEl}
                  />
                </Suspense>
              )}

              {/* OcrSelectionBox 截圖選取框 */}
              <Suspense fallback={null}>
                <OcrSelectionBox
                  visible={isOcrMode}
                  containerWidth={ocrContentOffset.width || ocrBoxSize.width}
                  containerHeight={ocrContentOffset.height || ocrBoxSize.height}
                  offsetTop={ocrContentOffset.offsetTop}
                  offsetLeft={ocrContentOffset.offsetLeft}
                  onConfirm={handleOcrConfirm}
                  onCancel={() => setIsOcrMode(false)}
                  onFullPage={handleFullPageScreenshot}
                />
              </Suspense>
            </div>
          </div>

          {/* 貼回 AI 筆記面板 */}
          {showAiNoteTools && showPastePanel && (
            <div className="w-1/2 min-w-0 border-l border-border flex flex-col bg-card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
                <div>
                  <p className="text-sm font-semibold text-foreground">📚 貼回 AI 筆記</p>
                  <p className="text-xs text-muted-foreground">將 AI 解答貼入儲存到「課業答疑」</p>
                </div>
                <button onClick={() => setShowPastePanel(false)} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden flex flex-col min-h-0">
                <PasteNoteTabPanel
                  currentPage={currentPage}
                  pasteNoteCards={pasteNoteCards}
                  setPasteNoteCards={setPasteNoteCards}
                  bookId={0}
                  pasteNoteMutation={pasteNoteMutation}
                  utils={utils}
                  lastOcrText={lastOcrText}
                  folderName="課業答疑"
                />
              </div>
            </div>
          )}
        </div>

        {/* ── 截圖問 AI 對話框 ─────────────────────────────────── */}
        {showAiNoteTools && showAiDialog && screenshotDataUrl && (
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
                {/* 截圖預覽 + 重新上傳 */}
                <div className="relative rounded-xl overflow-hidden border border-border bg-gray-50 dark:bg-gray-900 group">
                  <img src={screenshotDataUrl} alt="截圖" className="w-full object-contain" style={{maxHeight:'120px'}} />
                  <button
                    onClick={() => replaceScreenshotInputRef.current?.click()}
                    className="absolute bottom-2 right-2 flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-black/60 hover:bg-black/80 text-white font-medium transition-colors"
                    title="重新上傳圖片"
                  >
                    <RefreshCw className="w-3 h-3" />
                    重新上傳
                  </button>
                  <input
                    ref={replaceScreenshotInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      e.target.value = "";
                      const reader = new FileReader();
                      reader.onload = (ev) => {
                        const dataUrl = ev.target?.result as string;
                        if (dataUrl) {
                          setScreenshotDataUrl(dataUrl);
                          toast.success('圖片已替換！');
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </div>

                {/* 解析 Prompt 區 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-foreground shrink-0">📋 解析 Prompt</p>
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
                          let clipboardCopied = false;
                          try {
                            const res = await fetch(screenshotDataUrl!);
                            const blob = await res.blob();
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
    <div className="min-h-screen bg-gradient-to-b from-blue-50 to-white" style={{overflowX:'hidden'}}>
      <div className="w-full max-w-2xl mx-auto px-4 py-8" style={{boxSizing:'border-box'}}>

        <div className="flex items-center justify-between mb-6">
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回首頁
          </button>
          <button
            onClick={() => navigate("/study-help-notes")}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-xl border font-medium transition-colors shadow-sm bg-white text-blue-600 border-blue-300 hover:bg-blue-50"
          >
            <BookOpen className="w-3.5 h-3.5" />
            課業答疑筆記
          </button>
        </div>

        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-blue-100 flex items-center justify-center mx-auto mb-4">
            <BookOpen className="w-8 h-8 text-blue-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">📚 課業答疑</h1>
          <p className="text-muted-foreground text-sm">
            開啟 PDF、圖片或 Word 文件，框選題目截圖後交給 AI 解析
          </p>
        </div>

        {/* 貼網址開啟 PDF */}
        <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-4 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-blue-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">1</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">貼上 PDF 網址開啟</h3>
              <p className="text-sm text-muted-foreground mb-3">
                將線上 PDF 的直連網址貼入下方，即可在 iBrain 內直接閱讀並截圖問 AI（免費）
              </p>
              <Input
                value={pdfUrl}
                onChange={(e) => setPdfUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleOpenReader()}
                placeholder="貼上 PDF 網址..."
                className="text-sm mb-3"
              />
              <Button
                onClick={handleOpenReader}
                disabled={!pdfUrl.trim()}
                className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <FileText className="w-4 h-4" />
                開啟 PDF 閱讀器（免費）
              </Button>
            </div>
          </div>
        </div>

        {/* 開啟本機檔案 */}
        <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-4 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-7 h-7 rounded-full bg-blue-500 text-white flex items-center justify-center text-sm font-bold flex-shrink-0 mt-0.5">2</div>
            <div className="flex-1">
              <h3 className="font-semibold text-foreground mb-1">開啟本機檔案</h3>
              <p className="text-sm text-muted-foreground mb-3">
                直接從電腦開啟 PDF 或圖片（各扣 1 點，關閉後失效）
              </p>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  onClick={() => localFileInputRef.current?.click()}
                  variant="outline"
                  className="flex flex-col items-center justify-center gap-1 border-violet-300 text-violet-700 hover:bg-violet-50 text-xs h-14 px-2"
                >
                  <div className="flex items-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>本機 PDF</span>
                  </div>
                  <span className="text-[10px] text-violet-400">-1點</span>
                </Button>
                <Button
                  onClick={() => localImageInputRef.current?.click()}
                  variant="outline"
                  className="flex flex-col items-center justify-center gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs h-14 px-2"
                >
                  <div className="flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>本機圖片</span>
                  </div>
                  <span className="text-[10px] text-emerald-400">-1點</span>
                </Button>
                <Button
                  onClick={handlePasteScreenshot}
                  variant="outline"
                  className="flex flex-col items-center justify-center gap-1 border-sky-300 text-sky-700 hover:bg-sky-50 text-xs h-14 px-2"
                >
                  <div className="flex items-center gap-1">
                    <Clipboard className="w-3.5 h-3.5" />
                    <span>貼上截圖</span>
                  </div>
                  <span className="text-[10px] text-sky-400">-1點</span>
                </Button>

              </div>
              {/* hidden file inputs */}
              <input ref={localFileInputRef} type="file" accept=".pdf" className="hidden" onChange={handleLocalFileSelect} />
              <input ref={localImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleLocalImageSelect} />
              {/* Word 上傳已停用，請同學先轉 PDF */}
            </div>
          </div>
        </div>

        {/* 功能說明 */}
        <div className="bg-gradient-to-r from-blue-50 to-violet-50 rounded-2xl border border-blue-100 p-4">
          <h3 className="font-semibold text-foreground mb-3">📖 使用說明</h3>
          <div className="space-y-2">
            <div className="flex items-start gap-2">
              <Camera className="w-4 h-4 text-violet-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">截圖問 AI（完全免費）</p>
                <p className="text-xs text-muted-foreground">開啟文件後，點「截圖問 AI」拖拉選取題目範圍，或點「整頁截圖」，彈出解析 Prompt 和 AI 按鈕列</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <FileType2 className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">Word 純前端轉換</p>
                <p className="text-xs text-muted-foreground">Word 檔案在瀏覽器本地轉換，不上傳伺服器，保護隱私</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <FileText className="w-4 h-4 text-orange-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-medium text-foreground">PPT 使用方式</p>
                <p className="text-xs text-muted-foreground">在 PowerPoint 中選「另存新檔」→「PDF」，再用「開啟本機 PDF」開啟</p>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
