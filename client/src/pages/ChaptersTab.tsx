import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { flushSync } from 'react-dom';
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Send, Loader2, BookOpen, FileText, User, Bot,
  Camera, ImagePlus, X, Clipboard, PanelLeftOpen, PanelLeftClose, ClipboardPaste,
  Search, FolderPlus, Folder, FolderOpen, Tag, Plus, Trash2,
  Pencil, Check, ChevronRight, MessageSquare, Scan, BookMarked,
  ClipboardList, ListChecks, ChevronDown, ChevronUp, BookmarkPlus, Bookmark,
  ExternalLink, CheckSquare, Square, Eraser, ImageIcon,
  NotebookPen, Highlighter, AlertTriangle, Sparkles,
  Lock, Unlock, ChevronLeft,
  Brain, Upload, ZoomIn, ZoomOut, Zap, Undo2, Hand, PenLine,
  HelpCircle, MessageCircleQuestion, Bell, Circle, StickyNote, MousePointer2, TextCursorInput,
  Maximize2, Minimize2, AlignLeft, AlignCenter, AlignRight,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { useIsTouchDevice } from "@/hooks/useMobile";
import { toast } from "sonner";
import type { HighlightMark } from "@/components/PdfViewerTypes";
const PdfViewer = React.lazy(() => import("@/components/PdfViewer"));
const DrawingCanvas = React.lazy(() => import("@/components/DrawingCanvas"));
const ImageEditorModal = React.lazy(() => import("@/components/ImageEditorModal"));
import { useFloatingNotepad } from "@/contexts/FloatingNotepadContext";
import { cleanMarkdown, cleanMarkdownOption } from "../../../shared/cleanMarkdown";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { ExternalAIButtons } from "@/components/ExternalAIButtons";
import { HandoutCover } from "@/components/HandoutCover";
import { EXTERNAL_AIS } from "@/lib/externalAIs";
import type { Source, Message } from "./TutorChatTypes";
import { ExpandableSourceCard, QuizCardGroup, QuizCard, SourceBadge, MessageBubble, OcrConfirmDialog, LessonPointsTab, PasteNoteTabPanel } from "./TutorChatHelpers";
import OcrSelectionBox from "@/components/OcrSelectionBox";

type PdfPageAlignment = "left" | "center" | "right";
const PDF_PAGE_ALIGNMENT_KEY = "ibrain_pdf_page_alignment";

// dataUrl → Blob（相容所有瀏覽器，不依賴 fetch）
const DEFAULT_SCREENSHOT_PROMPT = '請解析下方題目或課本內容，說明重點、解題步驟、答案與常見錯誤。';
type ReadingLockState = {
  lockedAt: number;
  page: number;
  uniquePagesInMinute: number;
  reason: "rapid_page_turn";
};

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, data] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] ?? 'image/png';
  const binary = atob(data);
  const arr = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

async function mergePromptIntoScreenshot(dataUrl: string, prompt: string): Promise<{ blob: Blob; dataUrl: string }> {
  const img = new Image();
  img.src = dataUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('image load failed'));
  });

  const width = Math.max(img.width, 900);
  const ratio = width / img.width;
  const imageHeight = Math.round(img.height * ratio);
  const padding = 28;
  const bannerFont = '24px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  const canvas = document.createElement('canvas');
  const bannerHeight = 86;
  canvas.width = width;
  canvas.height = imageHeight;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, width, imageHeight);

  const bannerX = padding;
  const bannerY = 12;
  const bannerWidth = width - padding * 2;
  ctx.fillStyle = 'rgba(255, 251, 235, 0.96)';
  ctx.fillRect(bannerX, bannerY, bannerWidth, bannerHeight);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(bannerX, bannerY, bannerWidth, bannerHeight);
  ctx.fillStyle = '#92400e';
  ctx.font = bannerFont;
  ctx.textBaseline = 'middle';
  ctx.fillText(`AI 解析提示：${prompt}`, bannerX + 20, bannerY + bannerHeight / 2);

  const mergedDataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(nextBlob => nextBlob ? resolve(nextBlob) : reject(new Error('canvas export failed')), 'image/png');
  });
  return { blob, dataUrl: mergedDataUrl };
}

export function ChaptersTab({ bookId: initialBookId, pdfUrl: initialPdfUrl, onAskAboutChapter, fontSize = 14, externalMessages, onMessagesChange, externalSessionId, onSessionIdChange, subjectId, externalJumpPage, onJumpConsumed, onSwitchToSolveTab }: {
  bookId: number;
  pdfUrl?: string | null;
  onAskAboutChapter: (chapterId: number, chapterTitle: string) => void;
  fontSize?: number;
  externalMessages?: Message[];
  onMessagesChange?: (msgs: Message[] | ((prev: Message[]) => Message[])) => void;
  externalSessionId?: number;
  onSessionIdChange?: (id: number | undefined) => void;
  subjectId?: number;
  externalJumpPage?: number;
  onJumpConsumed?: () => void;
  onSwitchToSolveTab?: (sessionId: number, solveBookId: number, questionId?: number) => void;
}) {
  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const { openNotepad, isOpen: isNotepadOpen, payload: notepadPayload } = useFloatingNotepad();
  // 書本選擇器：若有 subjectId 則只取該類科的公開書本，否則取得所有公開書本
  const { data: allBooks = [], isLoading: booksLoading } = trpc.tutorPublic.getAllPublicBooks.useQuery(
    subjectId ? { subjectId } : undefined
  );
  // 目前選中的書本（預設為父層傳入的 bookId）
  const [selectedBookId, setSelectedBookId] = useState<number>(initialBookId);
  const [showBookPicker, setShowBookPicker] = useState(false);
  // 取得選中書本的詳細資料（pdfUrl）
  const selectedBook = allBooks.find(b => b.id === selectedBookId);
  const bookId = selectedBookId;
  const pdfUrl = selectedBook?.pdfUrl ?? initialPdfUrl;
  const readingLockKey = useMemo(() => `ibrain_reading_lock_${bookId}`, [bookId]);
  // 判斷是否為講義書本
  const isHandout = (selectedBook as any)?.contentType === 'handout';
  // 講義章節側欄開關（從後台讀取）
  const { data: handoutSidebarData } = trpc.featureToggles.getHandoutSidebar.useQuery();
  const handoutSidebarEnabled = handoutSidebarData?.enabled ?? false;
  const { data: featureTogglesData } = trpc.featureToggles.getAll.useQuery();
  const showAiNoteTools = featureTogglesData?.toggles?.ai_note_tools === true;
  // 講義書本且開關關閉時，隱藏側欄
  const shouldHideSidebar = isHandout && !handoutSidebarEnabled;

  const [currentPage, setCurrentPage] = useState(1);
  const [pageInputValue, setPageInputValue] = useState("1"); // 頁碼輸入框的顯示値（分離變數與顯示）
  const [showSidebar, setShowSidebar] = useState(false); // 預設收合
  const [readingLock, setReadingLock] = useState<ReadingLockState | null>(null);
  const [rapidPageAlert, setRapidPageAlert] = useState<{ uniquePages: number; pageSpan: number } | null>(null);
  // 電腦版預設開啟 AI 問答面板，iPad/觸控裝置預設關閉
  const [showChat, setShowChat] = useState(() => {
    // 知識點面板預設關閉（知識點功能已隱藏，避免空白面板佔版面）
    return false;
  });
  // 右側面板模式：'knowledge'（知識點）| 'chat'（AI 問答）| 'pasteNote'（貼回AI筆記）
  const [rightPanelMode, setRightPanelMode] = useState<'knowledge' | 'chat' | 'pasteNote'>('knowledge');
  // 貼回AI筆記：多卡片狀態（依書本+頁面區分）
  type PasteNoteCard = { id: string; title: string; aiKey: string; content: string; saving: boolean; saved: boolean; };
  const getPasteCardsKey = (page: number) => `ibrain_paste_cards_${initialBookId}_p${page}`;
  const [pasteNoteCards, setPasteNoteCardsRaw] = useState<PasteNoteCard[]>(() => {
    try {
      const stored = localStorage.getItem(getPasteCardsKey(1));
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  });
  const setPasteNoteCards: React.Dispatch<React.SetStateAction<PasteNoteCard[]>> = (action) => {
    setPasteNoteCardsRaw(prev => {
      const next = typeof action === 'function' ? (action as (p: PasteNoteCard[]) => PasteNoteCard[])(prev) : action;
      try { localStorage.setItem(getPasteCardsKey(currentPage), JSON.stringify(next)); } catch {}
      return next;
    });
  };
  // 當切換頁面時，重新載入對應頁面的貼回筆記（同一頁保留，不同頁清空）
  const prevPageRef = useRef<number>(1);
  useEffect(() => {
    if (prevPageRef.current !== currentPage) {
      prevPageRef.current = currentPage;
      // 換頁時從 localStorage 讀取該頁的卡片（若無則清空）
      try {
        const stored = localStorage.getItem(getPasteCardsKey(currentPage));
        setPasteNoteCardsRaw(stored ? JSON.parse(stored) : []);
      } catch {
        setPasteNoteCardsRaw([]);
      }
    }
  }, [currentPage]);
  // 貼回AI筆記分割視圖模式：'split'（左右對照）| 'pdf'（只看PDF）| 'notes'（只看筆記）
  const [pasteNoteSplitView, setPasteNoteSplitView] = useState<'split' | 'pdf' | 'notes'>('split');
  // 比例模式: '1:1' | '3:7' | '7:3'
  const [splitRatio, setSplitRatio] = useState<'1:1' | '3:7' | '7:3' | '0:1'>('1:1');
  // 若父層傳入外部 messages，使用外部（切換 Tab 不清空）；否則退回本地 state
  const [localChatMessages, setLocalChatMessages] = useState<Message[]>([]);
  const chatMessages = externalMessages ?? localChatMessages;
  const setChatMessages = (onMessagesChange ?? setLocalChatMessages) as React.Dispatch<React.SetStateAction<Message[]>>;
  const [chatInput, setChatInput] = useState("");
  const [localChatSessionId, setLocalChatSessionId] = useState<number | undefined>();
  const chatSessionId = externalSessionId ?? localChatSessionId;
  const setChatSessionId = (val: number | undefined) => {
    if (onSessionIdChange) onSessionIdChange(val);
    else setLocalChatSessionId(val);
  };
  const [isAsking, setIsAsking] = useState(false);
  // isAskingRef 用於同步防止 Android 觸控重複觸發（state 更新是非同步的）
  const isAskingRef = useRef(false);
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>();
  const [selectedChapterTitle, setSelectedChapterTitle] = useState<string | undefined>();
  const [splitPendingImages, setSplitPendingImages] = useState<string[]>([]);
  const [pageFullText, setPageFullText] = useState<string | null>(null);
  const [isFetchingPageText, setIsFetchingPageText] = useState(false);
  const [showPageTextDialog, setShowPageTextDialog] = useState(false);
  const [editedPageText, setEditedPageText] = useState<string>(''); // 擷取本頁文字彈出視窗的可編輯內容
  const [pageTextNextPageAdded, setPageTextNextPageAdded] = useState(false); // 是否已加入下一頁
  const [isFetchingNextPage, setIsFetchingNextPage] = useState(false); // 是否正在擷取下一頁
  const [pdfScale, setPdfScale] = useState<number>(1.0);
  const [pdfPageAlignment, setPdfPageAlignment] = useState<PdfPageAlignment>(() => {
    const saved = localStorage.getItem(PDF_PAGE_ALIGNMENT_KEY);
    return saved === "left" || saved === "center" || saved === "right" ? saved : "center";
  });
  const handlePdfPageAlignment = (alignment: PdfPageAlignment) => {
    setPdfPageAlignment(alignment);
    localStorage.setItem(PDF_PAGE_ALIGNMENT_KEY, alignment);
  };
  const pdfToolbarAlignmentClass =
    pdfPageAlignment === "right" ? "items-end" : pdfPageAlignment === "left" ? "items-start" : "items-center";
  const pdfToolbarMaxWidth = Math.round(860 * pdfScale);
  // 螢光筆
  const [highlightMode, setHighlightMode] = useState(false);
  const [isPanMode, setIsPanMode] = useState(false); // 拖曳模式：canvas 穿透，可拖曳 PDF
  const [highlightColor, setHighlightColor] = useState("#FFFF00");
  const [annotationMode, setAnnotationMode] = useState<"highlighter" | "pen" | "eraser" | "line" | "rect" | "ellipse" | "sticky">("highlighter");
  const [stickyNoteColor, setStickyNoteColor] = useState("#FFFF99");
  const [showExtraTools, setShowExtraTools] = useState(false);
  const [penColor, setPenColor] = useState("#FF0000");
  const [penLineWidth, setPenLineWidth] = useState<number>(() => {
    const saved = localStorage.getItem('ibrain_pen_line_width');
    return saved ? parseFloat(saved) : 2.5; // 預設標準
  });
  const [eraserSize, setEraserSize] = useState(30);
  // 顏色橡皮擦：null = 擦除全部，字串 = 只擦該顏色
  const [eraserColor, setEraserColor] = useState<string | null>(null);
  // 文字框選模式（關閉所有書寫工具，開啟 PDF 文字層選取）
  const [textSelectMode, setTextSelectMode] = useState(false);
  // PDF 全螢幕模式
  const [isPdfFullscreen, setIsPdfFullscreen] = useState(false);
  // Undo stack：儲存每次筆劃前的 highlights 快照
  const undoStackRef = React.useRef<Record<number, HighlightMark[]>[]>([]);
  // undoCount 跟蹤 stack 長度（用於觸發重新渲染）
  const [undoCount, setUndoCount] = useState(0);
  const [highlightLineWidth, setHighlightLineWidth] = useState<number>(() => {
    const saved = localStorage.getItem('ibrain_highlight_line_width');
    return saved ? parseFloat(saved) : 20; // 預設標準（20px）
  });
  const [isSavingHighlights, setIsSavingHighlights] = useState(false);

  // ChaptersTab 自己的 tutorTabToggles（不能使用父層的 isTabVisible）
  const { data: chaptersTabToggles } = trpc.featureToggles.getTutorTabToggles.useQuery(
    { bookId: bookId || undefined },
    { enabled: !!bookId, staleTime: 0, refetchOnMount: 'always' }
  );
  const isTabVisible = (key: string): boolean => chaptersTabToggles?.toggles?.[key] ?? true;

  // AI 問答面板開關（後台可設定）
  const { data: aiChatPanelData } = trpc.featureToggles.getAiChatPanel.useQuery(
    undefined,
    { staleTime: 30000 }
  );
  const aiChatPanelEnabled = aiChatPanelData?.enabled ?? true;

  // 智能問答：預生成的 4 個推薦問題（存在資料庫）
  const sessionKey = typeof window !== 'undefined' ? `shown_q_book_${bookId}` : '';
  const getShownQs = React.useCallback(() => { try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? '[]'); } catch { return []; } }, [sessionKey]);
  const addShownQs = React.useCallback((qs: string[]) => { try { sessionStorage.setItem(sessionKey, JSON.stringify([...getShownQs(), ...qs].slice(-20))); } catch {} }, [sessionKey, getShownQs]);
  const excludeQs = React.useMemo(() => {
    const all: string[] = getShownQs();
    return all.slice(-5).map((q: string) => q.slice(0, 20));
  }, [bookId]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: suggestedQuestions, refetch: refetchSuggestions } = trpc.tutorPublic.getDynamicSuggestions.useQuery(
    { bookIds: bookId ? [bookId] : [], excludeQuestions: excludeQs, chapterId: selectedChapterId ?? undefined },
    { enabled: !!bookId, staleTime: 0, gcTime: 0, retry: 1 }
  );
  React.useEffect(() => {
    if (suggestedQuestions && suggestedQuestions.length > 0) {
      addShownQs(suggestedQuestions.map((s: any) => (typeof s === 'string' ? s : s.question ?? '')));
    }
  }, [suggestedQuestions]); // eslint-disable-line react-hooks/exhaustive-deps
  // 章節切換時自動重新取推薦問題
  const prevChapterIdRef = React.useRef<number | undefined>(undefined);
  React.useEffect(() => {
    if (selectedChapterId !== prevChapterIdRef.current) {
      prevChapterIdRef.current = selectedChapterId;
      if (selectedChapterId) refetchSuggestions();
    }
  }, [selectedChapterId]); // eslint-disable-line react-hooks/exhaustive-deps

  // PDF 遮答案功能
  const [isMaskMode, setIsMaskMode] = useState(false); // 是否進入遮罩框選模式（舊版拖拉，桌面版保留）
  const [isMaskBoxMode, setIsMaskBoxMode] = useState(false); // 是否進入遮罩四角拖拉框模式（iPad 友善）
  // OCR 截圖框選模式
  const [isOcrMode, setIsOcrMode] = useState(false); // 是否進入 OCR 框選截圖模式
  const [isOcrLoading, setIsOcrLoading] = useState(false); // OCR 辨識中
  const [isOcrScreenshot, setIsOcrScreenshot] = useState(false); // 截圖模式（圖片已複製到剪貼簿）
  const [showScreenshotAdvanced, setShowScreenshotAdvanced] = useState(false);
  const [isTextSelectDialog, setIsTextSelectDialog] = useState(false); // 框選文字問 AI 模式（隱藏截圖專用功能）
  const [ocrScreenshotDataUrl, setOcrScreenshotDataUrl] = useState<string>(''); // 截圖 dataUrl
  const [mergedPromptScreenshotDataUrl, setMergedPromptScreenshotDataUrl] = useState<string>('');
  const [isQuizPromptMode, setIsQuizPromptMode] = useState<false | 'choice' | 'essay' | 'draw' | 'mindmap' | 'generate'>(false); // false=解析模式, 'choice'=選擇題測驗, 'essay'=申論題文字辨識, 'draw'=畫圖模式, 'generate'=出選擇題
  const [analyzePromptDetail, setAnalyzePromptDetail] = useState<'brief' | 'detail' | 'plain' | 'keypoints' | 'mnemonic' | 'manga' | 'cute' | 'illustration' | 'realistic' | 'sketch' | 'mindmap_manga' | 'mindmap_cute' | 'mindmap_illustration' | 'mindmap_realistic' | 'mindmap_sketch'>('detail'); // 解析模式：精簡 or 詳細；畫圖模式：風格選擇
  React.useEffect(() => {
    let cancelled = false;
    if (!isOcrScreenshot || !ocrScreenshotDataUrl) {
      setMergedPromptScreenshotDataUrl('');
      return;
    }
    mergePromptIntoScreenshot(ocrScreenshotDataUrl, DEFAULT_SCREENSHOT_PROMPT)
      .then(({ dataUrl }) => {
        if (!cancelled) setMergedPromptScreenshotDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setMergedPromptScreenshotDataUrl('');
      });
    return () => { cancelled = true; };
  }, [isOcrScreenshot, ocrScreenshotDataUrl]);
  const [showEssayPromptPanel, setShowEssayPromptPanel] = useState(false); // 申論題：顯示 Prompt 複製面板
  const [importToken, setImportToken] = useState<string | null>(null); // 一次性匯入驗證碼
  const generateImportTokenMutation = trpc.questionBanks.generateImportToken.useMutation({
    onSuccess: (res) => { setImportToken(res.token); },
    onError: () => { setImportToken(null); },
  });
  // 貼入我的題庫（generate 模式）
  const [showPasteToBank, setShowPasteToBank] = useState(false); // 是否顯示「貼入我的題庫」對話框
  const [pasteJsonText, setPasteJsonText] = useState(''); // 剪貼簿 JSON 文字
  const [pasteToBankId, setPasteToBankId] = useState<number | null>(null); // 選擇的題庫 ID
  const [pasteNewBankTitle, setPasteNewBankTitle] = useState(''); // 新建題庫標題
  const [pasteMode, setPasteMode] = useState<'existing' | 'new'>('new'); // 選擇現有 or 新建
  const { data: myBanksData } = trpc.questionBanks.list.useQuery(undefined, { enabled: showPasteToBank, staleTime: 0 });
  const myBanks: Array<{ id: number; title: string; questionType: string; questionCount: number }> = (myBanksData?.data as any[]) || [];
  const appendFromScreenshotMutation = trpc.questionBanks.appendFromScreenshot.useMutation({
    onSuccess: (res) => {
      toast.success(`✅ 已存入題庫！共 ${res.newTotal} 題`, { duration: 3000 });
      setShowPasteToBank(false);
      setPasteJsonText('');
      // 立即更新題庫列表
      utils.questionBanks.list.invalidate();
    },
    onError: (e) => toast.error(`存入失敗：${e.message}`),
  });
  const [lastOcrText, setLastOcrText] = useState<string>(''); // 上次截圖辨識的文字（跨對話框保留）
  // AI 工具箱
  const [showToolbox, setShowToolbox] = useState(false); // 是否展開 AI 工具箱
  const [toolboxTool, setToolboxTool] = useState<string | null>(null); // 目前選擇的工具
  const [toolboxInputA, setToolboxInputA] = useState(''); // 工具輸入框 A（概念/關鍵字）
  const [toolboxInputB, setToolboxInputB] = useState(''); // 工具輸入框 B（概念 PK 用）
  const [lastOcrScreenshotDataUrl, setLastOcrScreenshotDataUrl] = useState<string>(''); // 上次截圖的圖片（跨對話框保留）
  const [isMergingNextPage, setIsMergingNextPage] = useState(false); // 是否正在合併下一頁
  const [mergedExtraPages, setMergedExtraPages] = useState(0); // 已合併的額外頁數（0=只有截圖, 1=+1頁, 2=+2頁）
  const [baseOcrScreenshotDataUrl, setBaseOcrScreenshotDataUrl] = useState<string>(''); // 原始截圖（合併前）
  const [showChapterScreenshotZoom, setShowChapterScreenshotZoom] = useState(false); // 截圖放大模態
  const [screenshotCropSrc, setScreenshotCropSrc] = useState<string | null>(null); // 二次框選裁切暫存
  const [pendingCropDataUrl, setPendingCropDataUrl] = useState<string | null>(null); // 跨頁第一張暫存截圖
  const pendingCropRef = React.useRef<string | null>(null); // 用於 closure 讀取最新的 pendingCropDataUrl
  React.useEffect(() => { pendingCropRef.current = pendingCropDataUrl; }, [pendingCropDataUrl]);
  const [showOcrChoiceMenu, setShowOcrChoiceMenu] = useState(false); // 是否顯示「使用上次截圖 / 重新框選」提示框
  const ocrChoiceBtnRef = React.useRef<HTMLButtonElement | null>(null); // 截圖問 AI 按鈕的 ref（用於定位提示框）
  const pdfViewportCaptureFnRef = React.useRef<(() => string | null) | null>(null); // PdfViewer 暴露的整頁截圖函數
  const [ocrBoxSize, setOcrBoxSize] = useState({ width: 0, height: 0 }); // OcrSelectionBox 容器尺寸
  const [pageMasks, setPageMasks] = useState<Record<number, Array<{id: string; x: number; y: number; width: number; height: number}>>>({}); // 每頁的遮罩列表
  const [revealedMasks, setRevealedMasks] = useState<Set<string>>(new Set()); // 暫時揭開的遮罩 id
  // maskDrawingRef 和 pdfContainerRef 已移至 PdfViewer 內部的 MaskOverlayLayer 處理
  // 整理整章重點開關
  const [isChapterSummaryOpen, setIsChapterSummaryOpen] = useState(false);
  const [chapterSummaryContent, setChapterSummaryContent] = useState<string>('');
  const [isLoadingChapterSummary, setIsLoadingChapterSummary] = useState(false);

  // Google AI (Gemini) 浮動視窗
  const [showGeminiPanel, setShowGeminiPanel] = useState(false);
  const [geminiPanelSize, setGeminiPanelSize] = useState({ width: 420, height: 560 });
  const [geminiPanelPos, setGeminiPanelPos] = useState<{ x: number; y: number } | null>(null);
  const geminiDragRef = useRef<{ startX: number; startY: number; startPosX: number; startPosY: number } | null>(null);

  // 右側 AI 問答區字體大小（12-16px，預設 14px）
  const [localFontSize, setLocalFontSize] = useState<number>(() => {
    const saved = localStorage.getItem("bookChatFontSize");
    return saved ? Math.min(18, Math.max(12, parseInt(saved))) : 14;
  });
  const handleFontSizeChange = (delta: number) => {
    setLocalFontSize(prev => {
      const next = Math.min(18, Math.max(12, prev + delta));
      localStorage.setItem("bookChatFontSize", String(next));
      return next;
    });
  };

  // ── PDF 圖片筆記（截圖畫板） ───────────────────────────────────────────────────────────────
  const utils = trpc.useUtils();

  // ── 記住上次閱讀頁數 ──────────────────────────────────────────────────────────────────────────
  const saveLastPageMutation = trpc.tutorChat.saveLastPage.useMutation();
  const recordReadingEventMutation = trpc.readingAnalytics.record.useMutation();
  const { data: lastPageData } = trpc.tutorChat.getLastPage.useQuery(
    { bookId: bookId! },
    { enabled: !!bookId, staleTime: Infinity }
  );
  // 初次載入書本時，跳到上次閱讀頁數
  const lastPageRestoredRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (lastPageData?.lastPage && lastPageData.lastPage > 1 && lastPageRestoredRef.current !== bookId) {
      lastPageRestoredRef.current = bookId ?? null;
      const totalPages = selectedBook?.totalPages;
      const safePage = totalPages ? Math.min(lastPageData.lastPage, totalPages) : lastPageData.lastPage;
      setCurrentPage(safePage);
      setPageInputValue(String(safePage));
    }
  }, [lastPageData, bookId, selectedBook?.totalPages]);
  // 換頁時儲存（防抖 2 秒）
  const saveLastPageTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (!bookId || currentPage < 1) return;
    if (saveLastPageTimerRef.current) clearTimeout(saveLastPageTimerRef.current);
    saveLastPageTimerRef.current = setTimeout(() => {
      saveLastPageMutation.mutate({ bookId, page: currentPage });
    }, 2000);
    return () => { if (saveLastPageTimerRef.current) clearTimeout(saveLastPageTimerRef.current); };
  }, [currentPage, bookId]);

  // ── 「這頁有考題嗎？」功能 ─────────────────────────────────────────────────────────────────────────────────────
  const readingOpenTrackedRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!bookId || readingOpenTrackedRef.current === bookId) return;
    readingOpenTrackedRef.current = bookId;
    recordReadingEventMutation.mutate({ bookId, eventType: "open" });
  }, [bookId]);

  const pageViewTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (!bookId || currentPage < 1) return;
    if (pageViewTimerRef.current) clearTimeout(pageViewTimerRef.current);
    const startedAt = Date.now();
    pageViewTimerRef.current = setTimeout(() => {
      recordReadingEventMutation.mutate({
        bookId,
        eventType: "page_view",
        pageNumber: currentPage,
        durationSeconds: Math.max(3, Math.round((Date.now() - startedAt) / 1000)),
      });
    }, 3000);
    return () => { if (pageViewTimerRef.current) clearTimeout(pageViewTimerRef.current); };
  }, [bookId, currentPage]);

  const rapidPageWarningRef = React.useRef<{ events: Array<{ page: number; at: number }>; lastWarnedAt: number; warningEvents: number[] }>({
    events: [],
    lastWarnedAt: 0,
    warningEvents: [],
  });
  React.useEffect(() => {
    if (!bookId || currentPage < 1) return;
    if (readingLock) return;
    const now = Date.now();
    const state = rapidPageWarningRef.current;
    state.events = [...state.events.filter((event) => now - event.at <= 60_000), { page: currentPage, at: now }];

    const uniquePagesInMinute = new Set(state.events.map((event) => event.page)).size;
    const recentEvents = state.events.filter((event) => now - event.at <= 20_000);
    const uniquePagesIn20Sec = new Set(recentEvents.map((event) => event.page)).size;
    const pageSpanIn20Sec = recentEvents.length >= 2
      ? Math.max(...recentEvents.map((event) => event.page)) - Math.min(...recentEvents.map((event) => event.page))
      : 0;

    const shouldWarn =
      uniquePagesInMinute >= 30 ||
      uniquePagesIn20Sec >= 15 ||
      (recentEvents.length >= 8 && pageSpanIn20Sec >= 20);

    state.warningEvents = state.warningEvents.filter((warnedAt) => now - warnedAt <= 300_000);
    const repeatedAfterWarning = shouldWarn && state.warningEvents.length >= 1 && now - state.lastWarnedAt > 45_000;
    const shouldLock =
      repeatedAfterWarning ||
      uniquePagesInMinute >= 45 ||
      uniquePagesIn20Sec >= 24 ||
      (recentEvents.length >= 14 && pageSpanIn20Sec >= 35);

    if (shouldLock) {
      const nextLock: ReadingLockState = {
        lockedAt: now,
        page: currentPage,
        uniquePagesInMinute,
        reason: "rapid_page_turn",
      };
      setReadingLock(nextLock);
      setRapidPageAlert(null);
      try { localStorage.setItem(readingLockKey, JSON.stringify(nextLock)); } catch {}
      toast.error("閱讀已暫時鎖定，請洽管理員解鎖。", {
        duration: 12000,
      });
      return;
    }

    if (shouldWarn && now - state.lastWarnedAt > 45_000) {
      state.lastWarnedAt = now;
      state.warningEvents = [...state.warningEvents, now];
      setRapidPageAlert({ uniquePages: uniquePagesInMinute, pageSpan: pageSpanIn20Sec });
      toast.warning("翻頁速度異常。若持續快速翻頁，系統會暫時鎖定閱讀。", {
        duration: 10000,
      });
    }
  }, [bookId, currentPage, readingLock, readingLockKey]);

  React.useEffect(() => {
    rapidPageWarningRef.current = { events: [], lastWarnedAt: 0, warningEvents: [] };
    try {
      const stored = localStorage.getItem(readingLockKey);
      setReadingLock(stored ? JSON.parse(stored) : null);
    } catch {
      setReadingLock(null);
    }
  }, [readingLockKey]);

  React.useEffect(() => {
    if (!rapidPageAlert) return;
    const timer = setTimeout(() => setRapidPageAlert(null), 12000);
    return () => clearTimeout(timer);
  }, [rapidPageAlert]);

  const clearReadingLockForLocalTest = React.useCallback(() => {
    try { localStorage.removeItem(readingLockKey); } catch {}
    rapidPageWarningRef.current = { events: [], lastWarnedAt: 0, warningEvents: [] };
    setReadingLock(null);
    setRapidPageAlert(null);
    toast.success("已解除本機測試鎖定");
  }, [readingLockKey]);

  const [isLoadingQuiz, setIsLoadingQuiz] = React.useState(false);
  const [isLoadingChapterQuiz, setIsLoadingChapterQuiz] = React.useState(false);
  const generateExamPointsMutation = trpc.smartSolveStudent.generateExamPoints.useMutation();

  // 書本練習題格式轉換（smartBookReviewQuestions → QuizCard 格式）
  const convertBookQuizToQuizCard = (q: { id: number; question: string; options: unknown; correctIndex: number; hint: string | null; difficulty?: string | null; chapterId?: number }) => {
    const opts = Array.isArray(q.options) ? q.options as string[] : [];
    const letters = ['A', 'B', 'C', 'D'] as const;
    return {
      id: q.id,
      sessionId: null,
      questionText: q.question,
      optionA: opts[0] ?? null,
      optionB: opts[1] ?? null,
      optionC: opts[2] ?? null,
      optionD: opts[3] ?? null,
      correctAnswer: letters[q.correctIndex] ?? null,
      explanation: q.hint ?? null,
      pdfPage: null,
      sourceTag: '書本練習題',
      sourceYear: null,
      sourceSchool: null,
      questionType: null,
      sortOrder: null,
    };
  };

  // 「本章有考題？」優先查書本練習題
  const handleFetchBookChapterQuiz = async () => {
    if (!bookId || !selectedChapterId || isLoadingChapterQuiz) return;
    setIsLoadingChapterQuiz(true);
    const userMsg = `本章有考題嗎？`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      const result = await utils.smartBookAdmin.getChapterQuizzes.fetch({ chapterId: selectedChapterId, limit: 20 });
      if (result.total > 0) {
        const converted = result.questions.map(convertBookQuizToQuizCard);
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到本章「${selectedChapterTitle || ''}」的書本練習題，共 ${result.total} 道，直接作答！`,
          quizData: {
            questions: converted,
            totalCount: result.total,
            sessionTitle: selectedChapterTitle ?? null,
            solveBookId: null,
            sessionId: null,
            matchMethod: 'chapter',
            solveBookTitle: '書本練習題',
          },
          createdAt: Date.now(),
        }));
      } else {
        // 書本練習題沒有，fallback 到原本的解題書邏輯
        setIsLoadingChapterQuiz(false);
        handleFetchPageQuiz('chapter');
        return;
      }
    } catch {
      // 查詢失敗，fallback 到原本邏輯
      setIsLoadingChapterQuiz(false);
      handleFetchPageQuiz('chapter');
      return;
    } finally {
      setIsLoadingChapterQuiz(false);
    }
  };

  // 「關鍵字找考題」優先查書本練習題
  const handleBookKeywordSearch = async (keywords: string[]) => {
    if (!bookId) return;
    try {
      const result = await utils.smartBookAdmin.searchQuizByKeyword.fetch({
        bookId,
        keyword: keywords[0] ?? '',
        limit: 20,
      });
      if (result.total > 0) {
        const converted = result.questions.map(convertBookQuizToQuizCard);
        return { found: true, questions: converted, total: result.total };
      }
    } catch { /* fallback */ }
    return { found: false, questions: [], total: 0 };
  };

  const handleFetchPageQuiz = async (mode: 'page' | 'chapter' = 'page') => {
    if (!bookId) return;
    if (mode === 'page' && isLoadingQuiz) return;
    if (mode === 'chapter' && isLoadingChapterQuiz) return;
    if (mode === 'page') setIsLoadingQuiz(true);
    else setIsLoadingChapterQuiz(true);
    const userMsg = mode === 'page'
      ? `這頁（第 ${currentPage} 頁）有考題嗎？`
      : `本章有考題嗎？`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      // 第一步：先查總題數
      const countResult = await utils.smartSolveStudent.getQuestionsForPage.fetch({
        smartBookId: bookId,
        page: currentPage,
        limit: 1,
        searchMode: mode,
      });
      if (countResult.totalCount === 0) {
        // 找不到考題：先顯示資訊訊息，再後台呼叫 AI 生成考點
        const noQuizTitle = countResult.sessionTitle
          ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，正在為你分析可能考點…`
          : `這頁目前尚無關聯考題，正在為你分析可能考點…`;
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: noQuizTitle,
          quizData: { ...countResult, questions: [], searchMode: mode },
          createdAt: Date.now(),
        }));
        // 後台呼叫 AI 生成考點
        try {
          const chapterTitle = selectedChapterTitle ?? countResult.sessionTitle ?? '';
          const examPointsResult = await generateExamPointsMutation.mutateAsync({
            chapterTitle,
            pageContent: pageFullText ?? undefined,
            bookTitle: selectedBook?.title ?? undefined,
          });
          if (examPointsResult.examPoints.length > 0) {
            setChatMessages(prev => prev.map(m =>
              m.content === noQuizTitle
                ? {
                    ...m,
                    content: countResult.sessionTitle
                      ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，以下是可能的考點：`
                      : `這頁目前尚無關聯考題，以下是可能的考點：`,
                    quizData: { ...countResult, questions: [], searchMode: mode, examPoints: examPointsResult.examPoints },
                  }
                : m
            ));
          } else {
            setChatMessages(prev => prev.map(m =>
              m.content === noQuizTitle
                ? { ...m, content: countResult.sessionTitle ? `「${countResult.sessionTitle}」這章節目前尚無關聯考題，可先學習本頁重點內容。` : `這頁目前尚無關聯考題，可先學習本頁重點內容。` }
                : m
            ));
          }
        } catch {
          // AI 生成考點失敗，保持原訊息不變
        }
      } else {
        const rangeLabel = mode === 'page' ? '這頁內容' : '本章內容';
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${countResult.sessionTitle || rangeLabel}」相關的考題，共 ${countResult.totalCount} 道。要出幾題？`,
          quizData: { ...countResult, questions: [], pendingLimit: true, searchMode: mode },
          createdAt: Date.now(),
        }));
      }
    } catch (e) {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('載入考題失敗，請稍後再試');
    } finally {
      if (mode === 'page') setIsLoadingQuiz(false);
      else setIsLoadingChapterQuiz(false);
    }
  };

  // ===== 自訂快捷按鈕 =====
  // 解析快捷按鈕開關（從 quickButtonConfig 讀取）
  const qbc = React.useMemo(() => {
    const raw = (selectedBook as any)?.quickButtonConfig;
    try { return typeof raw === 'string' ? (JSON.parse(raw) || {}) : (raw && typeof raw === 'object' ? raw : {}); } catch { return {}; }
  }, [selectedBook]);
  const isQuickBtnVisible = (key: string, defaultOn: boolean) => qbc[key] ?? defaultOn;

  // 自訂按鈕查詢
  const customBtnsQuery = trpc.quickButtons.list.useQuery(
    { bookId: bookId },
    { enabled: bookId > 0 }
  );
  const customQuickButtons = (customBtnsQuery.data ?? []).filter((b: any) => b.isEnabled !== 0);

  // ABCD 互動對話框 state
  const [abcdDialogBtn, setAbcdDialogBtn] = React.useState<any>(null); // 目前對話中的按鈕
  const [abcdQuestionNum, setAbcdQuestionNum] = React.useState('');
  const [abcdAnswer, setAbcdAnswer] = React.useState('');
  const [abcdQuestionContent, setAbcdQuestionContent] = React.useState(''); // 學生貼入的題目內容
  const [abcdOcrLoading, setAbcdOcrLoading] = React.useState(false); // OCR 辨識中
  // 文字輸入對話框 state
  const [textDialogBtn, setTextDialogBtn] = React.useState<any>(null);
  const [textDialogInput, setTextDialogInput] = React.useState('');

  function handleCustomBtnClick(btn: any) {
    if (btn.inputType === 'abcd') {
      setAbcdDialogBtn(btn);
      setAbcdQuestionNum('');
      setAbcdAnswer('');
      setAbcdQuestionContent('');
    } else if (btn.inputType === 'text') {
      setTextDialogBtn(btn);
      setTextDialogInput('');
    } else {
      // 直接發送（傳遞 customBtnId 以支援快取）
      sendCustomBtnPrompt(btn.promptTemplate, btn.id);
    }
  }

  function buildAbcdPrompt(template: string, questionNum: string, answer: string, questionContent?: string): string {
    // 其他選項：排除正確答案後的其他選項
    const allOptions = ['A', 'B', 'C', 'D'];
    const wrongOpts = allOptions.filter(o => o !== answer.toUpperCase());
    const wrongOptionsText = wrongOpts.length > 0 ? `以及為何 ${wrongOpts.join('、')} 是錯的？` : '';
    const base = template
      .replace(/\{questionNum\}/g, questionNum)
      .replace(/\{answer\}/g, answer)
      .replace(/\{wrongOptions\}/g, wrongOptionsText);
    // 如果有題目內容，前置題目內容讓 AI 瞭解題目
    if (questionContent?.trim()) {
      return `【題目內容】
${questionContent.trim()}

【問題】
${base}`;
    }
    return base;
  }

  function buildTextPrompt(template: string, userInput: string): string {
    return template.replace(/\{userInput\}/g, userInput);
  }

  function sendCustomBtnPrompt(prompt: string, customBtnId?: number) {
    if (!prompt.trim()) return;
    setChatMessages(prev => [...prev,
      { role: 'user', content: prompt, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
    splitAskMutation.mutate({
      bookId,
      chapterId: selectedChapterId ?? undefined,
      question: prompt,
      history,
      currentPage,
      customBtnId,
    });
  }

  function handleAbcdConfirm() {
    if (!abcdQuestionNum || !abcdAnswer || !abcdDialogBtn) return;
    const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
    setAbcdDialogBtn(null);
    sendCustomBtnPrompt(prompt);
  }

  function handleTextInputConfirm() {
    if (!textDialogInput.trim() || !textDialogBtn) return;
    const prompt = buildTextPrompt(textDialogBtn.promptTemplate, textDialogInput.trim());
    setTextDialogBtn(null);
    sendCustomBtnPrompt(prompt);
  }

  // 解析第＿題功能
  const [isSolveQuestionOpen, setIsSolveQuestionOpen] = React.useState(false);
  const [solveQuestionNumber, setSolveQuestionNumber] = React.useState('');
  const [isSolvingQuestion, setIsSolvingQuestion] = React.useState(false);

  // 關鍵字找考題功能
  const [isKeywordSearchOpen, setIsKeywordSearchOpen] = React.useState(false);
  const [keywordInput, setKeywordInput] = React.useState('');
  const [keywordImage, setKeywordImage] = React.useState<string | null>(null);  // base64
  const [keywordImageMime, setKeywordImageMime] = React.useState<string>('image/png');
  const [isExtractingKeywords, setIsExtractingKeywords] = React.useState(false);
  const [isLoadingKeywordQuiz, setIsLoadingKeywordQuiz] = React.useState(false);
  const keywordInputRef = React.useRef<HTMLInputElement>(null);

  const extractKeywordsFromImageMutation = trpc.smartSolveStudent.extractKeywordsFromImage.useMutation({
    onSuccess: (data) => {
      setIsExtractingKeywords(false);
      if (data.keywords.length > 0) {
        setKeywordInput(data.keywords.join('，'));
        toast.success(`AI 提取到 ${data.keywords.length} 個關鍵字：${data.keywords.join('、')}`);
      } else {
        toast.error('未能從圖片提取關鍵字，請手動輸入');
      }
    },
    onError: () => { setIsExtractingKeywords(false); toast.error('AI 提取關鍵字失敗'); },
  });

  const handleKeywordImagePaste = React.useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        compressImage(file, 1920, 0.8).then((dataUrl) => {
          const base64 = dataUrl.split(',')[1];
          setKeywordImage(dataUrl);
          setKeywordImageMime('image/jpeg');
          setIsExtractingKeywords(true);
          extractKeywordsFromImageMutation.mutate({ imageBase64: base64, mimeType: 'image/jpeg' });
        }).catch(() => {
          const reader = new FileReader();
          reader.onload = (ev) => {
            const dataUrl = ev.target?.result as string;
            const base64 = dataUrl.split(',')[1];
            setKeywordImage(dataUrl);
            setKeywordImageMime(item.type);
            setIsExtractingKeywords(true);
            extractKeywordsFromImageMutation.mutate({ imageBase64: base64, mimeType: item.type });
          };
          reader.readAsDataURL(file);
        });
        e.preventDefault();
        return;
      }
    }
  }, [extractKeywordsFromImageMutation]);

  const handleKeywordSearch = async () => {
    if (!bookId) return;
    const rawKeywords = keywordInput.trim();
    if (!rawKeywords) { toast.error('請輸入關鍵字'); return; }
    // 輸入超過 15 字且沒有逗號分隔，視為題目文字直接搜尋
    let keywords: string[];
    if (rawKeywords.length > 15 && !/[，、,]/.test(rawKeywords)) {
      // 長文字：直接用整段文字搜尋（server 端會比對題目文字）
      keywords = [rawKeywords];
    } else {
      keywords = rawKeywords.split(/[，、,]/).map(k => k.trim()).filter(k => k.length >= 2);
    }
    if (keywords.length === 0) { toast.error('關鍵字長度至少 2 個字'); return; }
    setIsLoadingKeywordQuiz(true);
    setIsKeywordSearchOpen(false);
    const userMsg = `🔍 關鍵字找考題：${keywords.join('、')}`;
    setChatMessages(prev => [...prev,
      { role: 'user', content: userMsg, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    try {
      // 優先查書本練習題
      const bookResult = await handleBookKeywordSearch(keywords);
      if (bookResult?.found && bookResult.questions.length > 0) {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${keywords.join('、')}」相關的書本練習題，共 ${bookResult.total} 道，直接作答！`,
          quizData: {
            questions: bookResult.questions,
            totalCount: bookResult.total,
            sessionTitle: null,
            solveBookId: null,
            sessionId: null,
            matchMethod: 'keyword',
            solveBookTitle: '書本練習題',
            keywordSearch: true,
            searchKeywords: keywords,
          },
          createdAt: Date.now(),
        }));
        return;
      }
      // fallback 到解題書邏輯
      const countResult = await utils.smartSolveStudent.searchQuestionsByKeyword.fetch({
        keywords,
        smartBookId: bookId,
        countOnly: true,
        limit: 1,
      });
      if (countResult.totalCount === 0) {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `關鍵字「${keywords.join('、')}」目前尚無關聯考題。`,
          quizData: { ...countResult, questions: [], keywordSearch: true, searchKeywords: keywords },
          createdAt: Date.now(),
        }));
      } else {
        setChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
          role: 'assistant',
          content: `找到與「${keywords.join('、')}」相關的考題，共 ${countResult.totalCount} 道。要出幾題？`,
          quizData: { ...countResult, questions: [], pendingLimit: true, keywordSearch: true, searchKeywords: keywords },
          createdAt: Date.now(),
        }));
      }
    } catch (e) {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('搜尋考題失敗，請稍後再試');
    } finally {
      setIsLoadingKeywordQuiz(false);
      setKeywordInput('');
      setKeywordImage(null);
    }
  };

  // 選擇出題數後，實際取得隨機考題
  const handleSelectQuizLimit = async (msgIdx: number, limit: number) => {
    if (!bookId) return;
    const targetMsg = chatMessages[msgIdx];
    if (!targetMsg?.quizData) return;
    // 更新該訊息為 loading 狀態
    setChatMessages(prev => prev.map((m, i) => i === msgIdx
      ? { ...m, content: `正在隨機抽取 ${limit} 道考題…`, quizData: { ...m.quizData!, pendingLimit: false, questions: [] } }
      : m
    ));
    try {
      const isKeyword = (targetMsg.quizData as any)?.keywordSearch;
      const searchKeywords = (targetMsg.quizData as any)?.searchKeywords as string[] | undefined;
      let result;
      if (isKeyword && searchKeywords && searchKeywords.length > 0) {
        // 關鍵字搜尋模式
        result = await utils.smartSolveStudent.searchQuestionsByKeyword.fetch({
          keywords: searchKeywords,
          smartBookId: bookId,
          limit,
        });
      } else {
        // 頁碼/章節搜尋模式
        const searchMode = (targetMsg.quizData as any)?.searchMode ?? 'chapter';
        result = await utils.smartSolveStudent.getQuestionsForPage.fetch({ smartBookId: bookId, page: currentPage, limit, searchMode });
      }
      setChatMessages(prev => prev.map((m, i) => i === msgIdx
        ? {
            ...m,
            content: result.questions.length > 0
              ? `我幫你從「${result.solveBookTitle || '解題書'}」隨機抽取了 ${result.questions.length} 道考題，可以直接作答！`
              : '載入考題失敗，請稍後再試。',
            quizData: { ...result, pendingLimit: false, keywordSearch: isKeyword, searchKeywords },
          }
        : m
      ));
    } catch (e) {
      setChatMessages(prev => prev.map((m, i) => i === msgIdx
        ? { ...m, content: '載入考題失敗，請稍後再試。', quizData: { ...m.quizData!, pendingLimit: false } }
        : m
      ));
      toast.error('載入考題失敗');
    }
  };
  const [pdfDrawingOpen, setPdfDrawingOpen] = useState(false); // 畫板覆蓋層是否開啟
  const [showDrawingCloseConfirm, setShowDrawingCloseConfirm] = useState(false); // X 按鈕確認關閉對話框
  const drawingSaveTriggerRef = React.useRef<(() => void) | null>(null); // 觸發 DrawingCanvas 內部儲存
  const pdfDrawingSavedRef = React.useRef(false); // 追蹤是否已儲存過（儲存後關閉不再彈確認）
  const [pdfDrawingKey, setPdfDrawingKey] = useState(0); // 每次開啟畫板時遞增，強制重新掛載
  const [pdfDrawingBg, setPdfDrawingBg] = useState<string | null>(null); // 畫板背景（PDF 底圖，非截圖）
  const [pdfDrawingInitialScreenshot, setPdfDrawingInitialScreenshot] = useState<string | null>(null); // 截圖貼入圖片物件（不作為背景底圖）
  const [pdfDrawingNoteId, setPdfDrawingNoteId] = useState<number | null>(null); // 當前編輯的筆記 ID（null = 新增）
  const [pdfDrawingJson, setPdfDrawingJson] = useState<string | undefined>(undefined); // 當前編輯的向量資料
  const [pdfDrawingPage, setPdfDrawingPage] = useState<number>(1); // 畫板對應的頁碼
  const [noteWinPos, setNoteWinPos] = useState<{ x: number; y: number }>(() => {
    const isTouchInit = 'ontouchstart' in window;
    if (isTouchInit) return { x: 8, y: 8 }; // iPad 浮動視窗，留邊距
    return { x: Math.max(20, Math.min(window.innerWidth - 640, 80)), y: Math.max(20, Math.min(window.innerHeight - 500, 60)) };
  });
  const [noteWinSize, setNoteWinSize] = useState<{ w: number; h: number }>(() => {
    const isTouchInit = 'ontouchstart' in window;
    if (isTouchInit) return { w: window.innerWidth - 16, h: window.innerHeight - 80 }; // iPad 浮動視窗，留空間給工具列
    const maxH = Math.max(400, window.innerHeight - 80);
    return { w: 620, h: Math.min(880, maxH) };
  }); // A4 比例（約 1:1.414）
  const noteWinDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const noteWinResizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  // iPad 筆記視窗層級：'base'=預設(9999) | 'front'=置前(10003) | 'back'=置後(9995)
  const [noteLayer, setNoteLayer] = useState<'base' | 'front' | 'back'>('base');
  const noteLayerZ = noteLayer === 'front' ? 10003 : noteLayer === 'back' ? 9995 : 9999;
  const pdfCanvasCaptureFnRef = React.useRef<(() => string | null) | null>(null); // PdfViewer 暴露的截圖函數
  const drawingCaptureFnRef = React.useRef<(() => string | null) | null>(null); // PdfViewer 暴露的「PDF+筆跡合併截圖」函數
  // 存到手稿對話框狀態
  const [saveToManuscriptDialog, setSaveToManuscriptDialog] = React.useState<{
    open: boolean;
    dataUrl: string;
    existingNotes: Array<{ id: number; title: string; pageNumber: number }>;
  } | null>(null);
  const [saveToManuscriptLoading, setSaveToManuscriptLoading] = React.useState(false);
  const [pdfDrawingAppendScreenshot, setPdfDrawingAppendScreenshot] = useState<string | null>(null); // 插入截圖到現有筆記最後一頁
  // 頁數已滿對話框狀態
  const [pageFullDialog, setPageFullDialog] = useState<{ open: boolean; screenshotUrl: string; existingNoteId: number } | null>(null);
  // 貼圖筆記浮動視窗（電腦端）
  const [pasteNoteOpen, setPasteNoteOpen] = useState(false);
  const [pasteNoteImages, setPasteNoteImages] = useState<string[]>([]); // base64 data URLs
  const [pasteNoteSaving, setPasteNoteSaving] = useState(false);
  const pasteNoteRef = React.useRef<HTMLDivElement>(null);
  const [pasteNotePos, setPasteNotePos] = React.useState({ x: 0, y: 64 }); // 浮動視窗位置
  const pasteNoteDragRef = React.useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // 取得某書本所有有筆記的頁碼
  const { data: pdfNotePages = [], refetch: refetchPdfNotePages } = trpc.pdfImageNotes.getPagesWithNotes.useQuery(
    { bookId: bookId! },
    { enabled: !!bookId, staleTime: 0, refetchOnWindowFocus: true, refetchOnMount: true } // 刪除/儲存後立即重新查詢，確保浮動按鈕即時更新
  );

  // 取得當前頁的筆記列表
  const { data: pdfPageNotes = [], refetch: refetchPageNotes } = trpc.pdfImageNotes.getByPage.useQuery(
    { bookId: bookId!, pageNumber: currentPage },
    { enabled: !!bookId && pdfDrawingOpen, staleTime: 0 }
  );

  // 儲存圖片筆記 mutation
  const savePdfImageNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: (data) => {
      setPdfDrawingNoteId(data.id);
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      utils.pdfImageNotes.listByBook.invalidate(); // 確保手寫筆記即時更新
      toast.success('筆記已儲存到我的筆記');
    },
    onError: () => toast.error('儲存失敗，請稍後再試'),
  });

  // 刪除圖片筆記 mutation
  const deletePdfImageNoteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      // 不帶 input 的 invalidate，確保所有 getPagesWithNotes 查詢都被清除
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      toast.success('筆記已刪除');
    },
    onError: () => toast.error('刪除失敗，請稍後再試'),
  });
  // 存到手稿：截取 PDF+筆跡合併圖，查詢是否已有同頁手稿，彈出覆蓋/另存對話框
  const handleSaveAnnotationToManuscript = React.useCallback(async () => {
    const numBid = parseInt(bookId ?? '0');
    if (!numBid) return;
    // 截取 PDF + 筆跡合併圖
    const dataUrl = drawingCaptureFnRef.current?.();
    if (!dataUrl) { toast.error('截圖失敗，請稍後再試'); return; }
    setSaveToManuscriptLoading(true);
    try {
      // 查詢目前頁已有的手稿
      const existing = await utils.pdfImageNotes.getByPage.fetch({ bookId: numBid, pageNumber: currentPage, source: 'book' });
      const annotationNotes = existing.filter((n: any) => !n.drawingJson); // 筆跡截圖存的手稿（無 drawingJson）
      setSaveToManuscriptDialog({
        open: true,
        dataUrl,
        existingNotes: annotationNotes.map((n: any) => ({ id: n.id, title: n.title ?? `第 ${n.pageNumber} 頁 手稿`, pageNumber: n.pageNumber })),
      });
    } catch {
      toast.error('查詢失敗，請稍後再試');
    } finally {
      setSaveToManuscriptLoading(false);
    }
  }, [bookId, currentPage, utils]);

  // OCR 辨識 mutation（貼上截圖選擇 OCR 時使用）
  // 注意：成功後的處理由 per-call onSuccess 負責（插入畫板），這裡只處理錯誤
  const ocrImageMutation = trpc.tutorChat.ocrImage.useMutation({
    onError: () => toast.error('OCR 辨識失敗'),
  });
  // 截圖並開啟畫板
  const openPdfDrawingCanvas = React.useCallback((capturedDataUrl: string) => {
    const numBid = parseInt(bookId ?? '0');
    if (!isTouchDevice && numBid) {
      // 電腦端：使用全域浮動筆記視窗
      if (isNotepadOpen && notepadPayload?.bookId === numBid && notepadPayload?.pageNumber === currentPage) {
        // 已開啟同一頁，插入新截圖到新頁
        openNotepad({
          bookId: numBid,
          pageNumber: currentPage,
          noteId: notepadPayload?.noteId ?? null,
          drawingJson: notepadPayload?.drawingJson,
          backgroundImageUrl: notepadPayload?.backgroundImageUrl,
          appendScreenshot: capturedDataUrl,
        });
        toast.success('第二張截圖已插入新頁！');
        return;
      }
      openNotepad({
        bookId: numBid,
        pageNumber: currentPage,
        noteId: null,
        initialScreenshot: capturedDataUrl,
      });
      return;
    }
    // iPad 端：保留原有本地畫板邏輯
    if (pdfDrawingOpen && pdfDrawingPage === currentPage) {
      setPdfDrawingAppendScreenshot(capturedDataUrl);
      toast.success('第二張截圖已插入新頁！');
      return;
    }
    pdfDrawingSavedRef.current = false; // 開啟新畫板時重置儲存狀態
    setPdfDrawingBg(null);
    setPdfDrawingInitialScreenshot(capturedDataUrl);
    setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
    setPdfDrawingPage(currentPage);
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
    setPdfDrawingAppendScreenshot(null);
  }, [bookId, currentPage, isTouchDevice, isNotepadOpen, notepadPayload, openNotepad, pdfDrawingOpen, pdfDrawingPage]);

  // 儲存畫板內容（不關閉）
  const handlePdfDrawingSave = React.useCallback((imageDataUrl: string, pagesJson: string) => {
    if (!bookId) return;
    savePdfImageNoteMutation.mutate({
      bookId,
      pageNumber: pdfDrawingPage,
      imageDataUrl,
      drawingJson: pagesJson,
      overwriteId: pdfDrawingNoteId ?? undefined,
      chapterName: selectedChapterTitle ?? undefined,
      // 傳入原始 PDF 底圖：若是 data URL 則下傳 backgroundImageDataUrl（後端上傳 S3），若已是 S3 URL 則傳 backgroundImageUrl
      ...(pdfDrawingBg
        ? pdfDrawingBg.startsWith('data:')
          ? { backgroundImageDataUrl: pdfDrawingBg }
          : { backgroundImageUrl: pdfDrawingBg }
        : {}),
    });
    setPdfDrawingJson(pagesJson);
    pdfDrawingSavedRef.current = true; // 標記已儲存，關閉時不再彈確認視窗
  }, [bookId, pdfDrawingPage, pdfDrawingNoteId, pdfDrawingBg, savePdfImageNoteMutation, selectedChapterTitle]);

  // 完成並關閉畫板
  const handlePdfDrawingClose = React.useCallback(() => {
    pdfDrawingSavedRef.current = false; // 重置儲存狀態
    setPdfDrawingOpen(false);
    setPdfDrawingBg(null);
    setPdfDrawingInitialScreenshot(null); // 清空截圖圖片物件
    setPdfDrawingAppendScreenshot(null); // 清空 appendScreenshot，避免下次開啟時重複觸發
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
    // 強制重新取得有筆記的頁碼列表，確保按鈕狀態即時更新
    setTimeout(() => refetchPdfNotePages(), 300);
  }, [refetchPdfNotePages]);

  // iPad 開啟畫板時重置適合尺寸（非全螢幕，留邊距）
  React.useEffect(() => {
    if (pdfDrawingOpen && ('ontouchstart' in window || navigator.maxTouchPoints > 1)) {
      setNoteWinPos({ x: 8, y: 8 });
      setNoteWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
    }
  }, [pdfDrawingOpen]);

  // iPad 螢幕旋轉時自動重設畫板尺寸
  React.useEffect(() => {
    if (!pdfDrawingOpen) return;
    const handleOrientationResize = () => {
      if ('ontouchstart' in window || navigator.maxTouchPoints > 1) {
        // 延遲 300ms 等待瀏覽器完成旋轉後再取得正確尺寸
        setTimeout(() => {
          setNoteWinPos({ x: 8, y: 8 });
          setNoteWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
        }, 300);
      }
    };
    window.addEventListener('resize', handleOrientationResize);
    window.addEventListener('orientationchange', handleOrientationResize);
    return () => {
      window.removeEventListener('resize', handleOrientationResize);
      window.removeEventListener('orientationchange', handleOrientationResize);
    };
  }, [pdfDrawingOpen]);

  // 清空筆記（保留背景圖，只重置筆記 ID 為新增模式）
  const handlePdfDrawingNewNote = React.useCallback(() => {
    // 不重新截圖，保留現有背景圖，只將筆記 ID 設為 null（下次儲存會新增一筆記）
    setPdfDrawingNoteId(null);
    setPdfDrawingJson(undefined);
    pdfDrawingSavedRef.current = false; // 新增筆記後重置儲存狀態
  }, []);

  // 換頁時自動儲存畫板
  const prevPdfDrawingPageRef = React.useRef<number>(1);
  React.useEffect(() => {
    if (prevPdfDrawingPageRef.current !== currentPage) {
      prevPdfDrawingPageRef.current = currentPage;
      if (pdfDrawingOpen && pdfDrawingBg) {
        // 自動儲存當前頁筆記（由 handlePdfDrawingSave 处理）
        // 對於換頁，就關閉畫板，等待新頁的自動開啟邏輯
        setPdfDrawingOpen(false);
      }
    }
  }, [currentPage, pdfDrawingOpen, pdfDrawingBg]);

  // 注意：移除「回到有筆記頁面自動開啟畫板」的逻輯，改為由使用者主動點擊手寫筆記按鈕才開啟
  const PEN_COLORS = [
    { value: '#000000', label: '黑色' },
    { value: '#1a56db', label: '藍色' },
    { value: '#e02424', label: '紅色' },
    { value: '#057a55', label: '綠色' },
    { value: '#7e3af2', label: '紫色' },
  ];
  const [pageHighlights, setPageHighlights] = useState<Record<number, HighlightMark[]>>({});
  const saveHighlightsMutation = trpc.pdfHighlights.saveHighlights.useMutation();
  const clearHighlightsMutation = trpc.pdfHighlights.clearHighlights.useMutation();
  const clearAllHighlightsMutation = trpc.pdfHighlights.clearAllHighlights.useMutation();
  // PDF 遮答案 mutations
  const saveMaskMutation = trpc.smartBookLearning.saveMask.useMutation();
  const deleteMaskMutation = trpc.smartBookLearning.deleteMask.useMutation();
  const { data: bookMasksData, refetch: refetchBookMasks } = trpc.smartBookLearning.getBookMasks.useQuery(
    { bookId: parseInt(bookId ?? '0') },
    { enabled: !!bookId && isTabVisible('enable_answer_mask'), staleTime: Infinity }
  );
  const { data: savedHighlights } = trpc.pdfHighlights.getHighlights.useQuery(
    { bookId: bookId ?? 0 },
    { enabled: !!bookId, staleTime: Infinity } // Infinity: 只在 bookId 變化時重新查詢，避免 mutation 後自動重查覆蓋已畫的標記
  );

  // savedHighlights 載入時完全覆寫 pageHighlights（包含 bookId 切換時的清空處理）
  const lastBookIdRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (savedHighlights !== undefined) {
      // savedHighlights 有資料：展開到 pageHighlights
      const grouped: Record<number, HighlightMark[]> = {};
      for (const h of savedHighlights) {
        if (!grouped[h.pageNumber]) grouped[h.pageNumber] = [];
        // DB 儲的 paths 欄位是線段陣列（新版格式），直接展開到頁面的 marks 陣列
        const marks = h.paths as HighlightMark[];
        if (Array.isArray(marks)) {
          grouped[h.pageNumber].push(...marks);
        }
      }
      setPageHighlights(grouped);
      lastBookIdRef.current = bookId ?? null;
    } else if (bookId !== lastBookIdRef.current) {
      // bookId 切換且尚未載入新資料：先清空避免殘留舊書標記
      setPageHighlights({});
    }
  }, [savedHighlights, bookId]);

  // bookMasksData 載入時更新 pageMasks
  React.useEffect(() => {
    if (bookMasksData?.masksByPage) {
      setPageMasks(bookMasksData.masksByPage);
    }
  }, [bookMasksData]);

  const handleHighlightsChange = React.useCallback((marks: HighlightMark[], skipUndo = false) => {
    // 推入 undo stack：儲存變更前的快照（限制 50 層防止記憶體溢出）
    if (!skipUndo) {
      undoStackRef.current = [
        ...undoStackRef.current.slice(-49),
        { ...undoStackRef.current[undoStackRef.current.length - 1] } // 將在下方 setPageHighlights 前先快照
      ];
      // 實際快照當前頁的標記（在 setPageHighlights 前記錄）
      setPageHighlights(prev => {
        undoStackRef.current[undoStackRef.current.length - 1] = { ...prev };
        setUndoCount(undoStackRef.current.length);
        return { ...prev, [currentPage]: marks };
      });
    } else {
      setPageHighlights(prev => ({ ...prev, [currentPage]: marks }));
    }
    if (bookId) {
      setIsSavingHighlights(true);
      saveHighlightsMutation.mutate(
        { bookId, pageNumber: currentPage, marks },
        { onSettled: () => setTimeout(() => setIsSavingHighlights(false), 800) }
      );
    }
  }, [bookId, currentPage, saveHighlightsMutation]);

  const handleUndo = React.useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prev = undoStackRef.current.pop()!;
    setUndoCount(undoStackRef.current.length);
    // 將整個 pageHighlights 回復到快照狀態
    setPageHighlights(prev);
    // 將當前頁的標記同步儲存到伺服器
    const prevPageMarks = prev[currentPage] ?? [];
    if (bookId) {
      setIsSavingHighlights(true);
      saveHighlightsMutation.mutate(
        { bookId, pageNumber: currentPage, marks: prevPageMarks },
        { onSettled: () => setTimeout(() => setIsSavingHighlights(false), 800) }
      );
    }
  }, [bookId, currentPage, saveHighlightsMutation]);
  const HIGHLIGHT_COLORS = [
    { value: '#FFFF00', label: '黃色' },
    { value: '#90EE90', label: '綠色' },
    { value: '#87CEEB', label: '藍色' },
    { value: '#FFB6C1', label: '粉紅' },
    { value: '#FFA500', label: '橙色' },
  ];
  // 截圖
  const [bookCaptureTs, setBookCaptureTs] = useState<number>(0);
  const [bookScreenshotSrc, setBookScreenshotSrc] = useState<string | null>(null);
  // 手寫筆記截圖模式：用 captureTs 觸發，在 onCapture 回調中開啟畫板
  const [pendingDrawingCapture, setPendingDrawingCapture] = useState(false);
  // 「查看筆記」截圖模式：截圖完成後載入既有筆記
  const [pendingViewNoteCapture, setPendingViewNoteCapture] = useState<{ noteId: number; drawingJson?: string; backgroundImageUrl?: string | null } | null>(null);
  // 截圖問 AI 模式：記錄截圖前的 UI 狀態，截圖完成後還原
  const [pendingScreenshotRestore, setPendingScreenshotRestore] = useState<{ chat: boolean; sidebar: boolean; scale: number } | null>(null);
  // 截圖貼頁面筆記模式：截圖完成後開啟 pasteNote 浮動視窗
  const [pendingPasteNoteCapture, setPendingPasteNoteCapture] = useState(false);
  // 截圖直接問 AI 模式：截圖→裁切→直接送到 AI 問答（不顯示選擇視窗）
  const [pendingAskCapture, setPendingAskCapture] = useState(false);
  // 截圖直接問 AI 的暫存截圖（等待 ImageEditorModal 裁切）
  const [bookAskScreenshotSrc, setBookAskScreenshotSrc] = useState<string | null>(null);
  // 截圖前暫存的縮放比例（截完後還原）
  const pendingScaleRestoreRef = React.useRef<number | null>(null);
  const handleBookCapture = (dataUrl: string) => {
    // 還原縮放比例（若有暫存）
    if (pendingScaleRestoreRef.current !== null) {
      setPdfScale(pendingScaleRestoreRef.current);
      pendingScaleRestoreRef.current = null;
    }
    if (pendingViewNoteCapture) {
      const { noteId, drawingJson, backgroundImageUrl } = pendingViewNoteCapture;
      setPendingViewNoteCapture(null);
      // 若有儲存的 PDF 底圖（S3 URL），直接使用，不用新截圖
      setPdfDrawingBg(backgroundImageUrl ?? dataUrl);
      setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
      setPdfDrawingPage(currentPage);
      setPdfDrawingNoteId(noteId);
      setPdfDrawingJson(drawingJson);
    } else if (pendingDrawingCapture) {
      setPendingDrawingCapture(false);
      openPdfDrawingCanvas(dataUrl);
    } else if (pendingPasteNoteCapture) {
      setPendingPasteNoteCapture(false);
      // 還原 UI 狀態
      if (pendingScreenshotRestore) {
        const { chat, sidebar } = pendingScreenshotRestore;
        setPendingScreenshotRestore(null);
        if (chat) setShowChat(true);
        if (sidebar) setShowSidebar(true);
      }
      setPasteNoteImages([dataUrl]);
      setPasteNoteOpen(true);
    } else if (pendingAskCapture) {
      setPendingAskCapture(false);
      setBookAskScreenshotSrc(dataUrl);
      // 截圖完成後還原 UI 狀態
      if (pendingScreenshotRestore) {
        const { chat, sidebar } = pendingScreenshotRestore;
        setPendingScreenshotRestore(null);
        if (chat) setShowChat(true);
        if (sidebar) setShowSidebar(true);
      }
    } else {
      setBookScreenshotSrc(dataUrl);
      // 截圖完成後還原 UI 狀態
      if (pendingScreenshotRestore) {
        const { chat, sidebar } = pendingScreenshotRestore;
        setPendingScreenshotRestore(null);
        if (chat) setShowChat(true);
        if (sidebar) setShowSidebar(true);
      }
    }
  };
  // 統一截圖前處理：重置縮放到 100%，關閉側欄，等待渲染後截圖
  const triggerCapture = React.useCallback((opts?: { drawingMode?: boolean; viewNote?: { noteId: number; drawingJson?: string }; chatWasOpen?: boolean; sidebarWasOpen?: boolean; pasteNoteMode?: boolean; askMode?: boolean }) => {
    const chatWasOpen = opts?.chatWasOpen ?? showChat;
    const sidebarWasOpen = opts?.sidebarWasOpen ?? showSidebar;
    const scaleWas = pdfScale;
    const needScaleReset = Math.round(scaleWas * 100) !== 100;
    const needLayoutChange = chatWasOpen || sidebarWasOpen;
    // 記錄還原資訊
    if (needScaleReset) pendingScaleRestoreRef.current = scaleWas;
    if (opts?.drawingMode) setPendingDrawingCapture(true);
    if (opts?.viewNote) setPendingViewNoteCapture(opts.viewNote);
    if (opts?.pasteNoteMode) {
      setPendingPasteNoteCapture(true);
      // pasteNote 模式也需要還原 UI
      setPendingScreenshotRestore({ chat: chatWasOpen, sidebar: sidebarWasOpen, scale: scaleWas });
    }
    if (opts?.askMode) {
      setPendingAskCapture(true);
      setPendingScreenshotRestore({ chat: chatWasOpen, sidebar: sidebarWasOpen, scale: scaleWas });
    }
    if (!opts?.drawingMode && !opts?.viewNote && !opts?.pasteNoteMode && !opts?.askMode) {
      setPendingScreenshotRestore({ chat: chatWasOpen, sidebar: sidebarWasOpen, scale: scaleWas });
    }
    if (needLayoutChange) { setShowChat(false); setShowSidebar(false); }
    if (needScaleReset) setPdfScale(1.0);
    // 若有任何變化需等待重新渲染，否則直接截圖
    const delay = (needScaleReset || needLayoutChange) ? 350 : 0;
    setTimeout(() => setBookCaptureTs(Date.now()), delay);
  }, [showChat, showSidebar, pdfScale]);

  // 購書憑證
  const [voucherDialogOpen, setVoucherDialogOpen] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherCode, setVoucherCode] = useState<string | null>(null); // 已兌換的憑證編號
  const [voucherSuccess, setVoucherSuccess] = useState<{ message: string; credits: number } | null>(null);
  // 取得浮水印設定
  const { data: watermarkSettings } = trpc.watermarkPublic.getPublicSettings.useQuery();
  // 取得學員唯一浮水印碼（系統自動產生）
  const { data: myWatermarkData } = trpc.watermarkPublic.getMyWatermarkCode.useQuery();
  // 檢查是否已兌換過
  const { data: voucherStatus } = trpc.bookVoucher.checkRedeemed.useQuery(
    { bookId },
    { enabled: !!bookId }
  );
  // 兌換購書憑證
  const redeemVoucherMutation = trpc.bookVoucher.redeemVoucher.useMutation({
    onSuccess: (data) => {
      if (data.alreadyRedeemed) {
        toast.info(data.message);
        setVoucherCode(voucherInput);
        setVoucherDialogOpen(false);
      } else {
        setVoucherCode(voucherInput);
        setVoucherSuccess({ message: data.message, credits: data.creditsGranted });
        setVoucherDialogOpen(false);
      }
    },
    onError: (err) => toast.error("兌換失敗：" + err.message),
  });
  // 浮水印碼：優先使用學員唯一碼，不再依賴購書憑證碼
  const studentWatermarkCode = myWatermarkData?.code ?? null;

  // 若已兌換過，直接設定 voucherCode（保留相容性，但浮水印已改用學員碼）
  React.useEffect(() => {
    if (voucherStatus?.redeemed && voucherStatus.record?.voucherCode) {
      setVoucherCode(voucherStatus.record.voucherCode);
    }
  }, [voucherStatus]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const splitFileInputRef = useRef<HTMLInputElement>(null);
  // AI 問答框貼圖 OCR 面板
  const [chatOcrImage, setChatOcrImage] = useState<string | null>(null); // 貼入的圖片 base64
  const [chatOcrText, setChatOcrText] = useState<string>(''); // OCR 辨識結果
  const [chatOcrLoading, setChatOcrLoading] = useState(false); // OCR 辨識中
  const chatTextareaRef = useRef<HTMLTextAreaElement>(null);
  const pdfAreaRef = useRef<HTMLDivElement>(null);
  // 儲存 PDF canvas 實際位置（相對於 pdfAreaRef 容器）
  const pdfCanvasRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  // 儲存 PDF canvas 相對於 pdfAreaRef 的位置（用於 OcrSelectionBox offsetLeft/offsetTop）
  // 用 useRef 避免 setState 觸發無限 render
  const pdfCanvasInAreaRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  // 用於觸發 OcrSelectionBox 重新計算位置的計數器
  const [pdfCanvasRectVersion, setPdfCanvasRectVersion] = React.useState(0);
  // 穩定的 onPdfPageRect 回呗，避免在 JSX 裡建立新函數觸發無限迴圈
  const handlePdfPageRect = React.useCallback((rect: { left: number; top: number; width: number; height: number } | null) => {
    pdfCanvasRectRef.current = rect;
    const pdfArea = pdfAreaRef.current;
    if (pdfArea && rect) {
      const areaRect = pdfArea.getBoundingClientRect();
      const canvas = pdfArea.querySelector('canvas');
      if (canvas) {
        const canvasRect = canvas.getBoundingClientRect();
        const newRect = {
          left: canvasRect.left - areaRect.left,
          top: canvasRect.top - areaRect.top,
          width: canvasRect.width,
          height: canvasRect.height,
        };
        const prev = pdfCanvasInAreaRectRef.current;
        if (!prev || Math.abs(prev.left - newRect.left) > 0.5 || Math.abs(prev.top - newRect.top) > 0.5 ||
            Math.abs(prev.width - newRect.width) > 0.5 || Math.abs(prev.height - newRect.height) > 0.5) {
          pdfCanvasInAreaRectRef.current = newRect;
          setPdfCanvasRectVersion(v => v + 1);
        }
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 用 ResizeObserver 追蹤 pdfAreaRef 容器尺寸，確保 OcrSelectionBox 拿到正確寬高
  React.useEffect(() => {
    const el = pdfAreaRef.current;
    if (!el) return;
    const updateSize = () => setOcrBoxSize({ width: el.clientWidth, height: el.clientHeight });
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        setOcrBoxSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    ro.observe(el);
    updateSize();
    const raf = window.requestAnimationFrame(updateSize);
    const timer = window.setTimeout(updateSize, 300);
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      ro.disconnect();
    };
  }, [isOcrMode, selectedBook?.id, rightPanelMode, showChat, showSidebar, isPdfFullscreen, pdfScale]);
  // PDF 框選文字→問 AI popup
  const [pdfSelectionPopup, setPdfSelectionPopup] = useState<{ x: number; y: number; text: string } | null>(null);
  // 貼回筆記：展開輸入框
  const [pasteNoteMode, setPasteNoteMode] = useState(false);
  const [pasteNoteText, setPasteNoteText] = useState("");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [pasteNoteAiSource, setPasteNoteAiSource] = useState<'chatgpt' | 'google_ai' | 'claude' | 'perplexity' | 'other' | null>(null);
  const [pasteNoteToolbarOpen, setPasteNoteToolbarOpen] = useState(false); // 工具列貼回筆記面板
  const pasteNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const toolbarPasteNoteTextareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (showAiNoteTools) return;
    setIsOcrMode(false);
    setShowOcrChoiceMenu(false);
    setPasteNoteOpen(false);
    setPasteNoteToolbarOpen(false);
    setPasteNoteMode(false);
    setTextSelectMode(false);
    setIsTextSelectDialog(false);
    setPdfSelectionPopup(null);
    if (rightPanelMode === 'pasteNote') {
      setRightPanelMode('knowledge');
      setShowChat(false);
    }
  }, [showAiNoteTools, rightPanelMode]);
  const pasteNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      toast.success('已儲存到我的筆記！', { duration: 2500 });
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      setPasteNoteMode(false);
      setPasteNoteText("");
      setPasteNoteAiSource(null);
      setPasteNoteToolbarOpen(false);
      setPdfSelectionPopup(null);
      setIsSavingNote(false);
    },
    onError: () => { toast.error('儲存失敗，請稍後再試'); setIsSavingNote(false); },
  });
  const handlePdfMouseUp = React.useCallback(() => {
    if ((highlightMode && !textSelectMode) || isMaskMode || isMaskBoxMode) return;
    setTimeout(() => {
      const sel = window.getSelection();
      const rawText = sel?.toString().trim() ?? '';
      // 清理 PDF 文字層的排版問題：(A)(B)(C)(D) 選項前後的多餘空格
      const text = rawText
        .replace(/\s{2,}/g, ' ')  // 多個連續空格合併成一個
        .replace(/\s+([（(][A-Da-d][)）])/g, '$1')  // 選項前的空格移除
        .replace(/([（(][A-Da-d][)）])\s+/g, '$1')  // 選項後的空格移除
        .trim();
      if (!text || text.length < 2) { setPdfSelectionPopup(null); return; }
      if (!pdfAreaRef.current) return;
      const range = sel?.getRangeAt(0);
      if (!range) return;
      const rect = range.getBoundingClientRect();
      const containerRect = pdfAreaRef.current.getBoundingClientRect();
      if (rect.bottom < containerRect.top || rect.top > containerRect.bottom) return;
      setPdfSelectionPopup({ x: rect.left + rect.width / 2, y: rect.top - 8, text });
    }, 10);
  }, [highlightMode, textSelectMode, isMaskMode, isMaskBoxMode]);

  // 比例對應的 flex 數値
  const ratioMap: Record<string, [number, number]> = { '1:1': [1, 1], '3:7': [3, 7], '7:3': [7, 3], '0:1': [0, 1] };
  const [pdfFlex, chatFlex] = ratioMap[splitRatio];

  const { data: chapters = [], isLoading, refetch: refetchChapters } = trpc.tutorChat.getChapters.useQuery({ bookId });
  const topChapters = chapters.filter((c) => !c.parentChapterId);

  // 章節解鎖
  const [unlockDialog, setUnlockDialog] = React.useState<{ open: boolean; chapterId: number; chapterTitle: string; pointsRequired: number; accessType: string } | null>(null);
  // 樂觀解鎖 ids：解鎖成功後立即標記，避免 refetch 完成前重複彈出解鎖對話框
  const [localUnlockedIds, setLocalUnlockedIds] = React.useState<Set<number>>(new Set());
  const unlockChapterMutation = trpc.smartBookStudent.unlockChapter.useMutation({
    onSuccess: (data, variables) => {
      if (data.alreadyUnlocked) {
        toast.success('此章節已解鎖！');
      } else {
        toast.success(`解鎖成功！扣除 ${data.pointsDeducted} 點`);
      }
      // 樂觀更新：立即標記整章為已解鎖，不等 refetch
      setLocalUnlockedIds(prev => {
        const next = new Set(prev);
        next.add(variables.chapterId);
        data.unlockedChapterIds?.forEach((id: number) => next.add(id));
        return next;
      });
      setUnlockDialog(null);
      refetchChapters();
    },
    onError: (err) => toast.error(err.message || '解鎖失敗'),
  });

  const [savedBookMsgIds, setSavedBookMsgIds] = React.useState<Set<number>>(new Set());
  const [expandedMsgs, setExpandedMsgs] = React.useState<Set<number>>(new Set());
  const saveBookNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: (_data, variables) => {
      const idx = (variables as any)._msgIdx ?? -1;
      setSavedBookMsgIds(prev => { const next = new Set(prev); next.add(idx); return next; });
      toast.success('已收藏到「智能書本」筆記！');
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
    },
    onError: () => toast.error('收藏失敗，請稍後再試'),
  });

  const getPageFullTextMutation = trpc.tutorPublic.getPageFullText.useMutation({
    onSuccess: (data) => {
      // 静默儲存快取，不顯示全文給學生
      setPageFullText(data.text);
      setIsFetchingPageText(false);
    },
    onError: () => {
      setIsFetchingPageText(false);
    },
  });

  const handleFetchPageFullText = () => {
    if (!bookId || !currentPage) return;
    setIsFetchingPageText(true);
    setPageFullText(null);
    getPageFullTextMutation.mutate({ bookId, page: currentPage });
  };

  const extractCurrentPageTextFromLayer = React.useCallback(() => {
    const root = pdfAreaRef.current;
    if (!root) return "";

    const spans = Array.from(
      root.querySelectorAll(".react-pdf__Page__textContent span")
    ) as HTMLElement[];

    const items = spans
      .map((span) => {
        const text = span.textContent?.trim() ?? "";
        const rect = span.getBoundingClientRect();
        return { text, top: rect.top, left: rect.left, right: rect.right };
      })
      .filter(item => item.text && Number.isFinite(item.top) && Number.isFinite(item.left));

    if (items.length === 0) return "";

    items.sort((a, b) => (a.top - b.top) || (a.left - b.left));

    const lines: Array<typeof items> = [];
    for (const item of items) {
      const line = lines.find(group => Math.abs(group[0].top - item.top) < 4);
      if (line) {
        line.push(item);
      } else {
        lines.push([item]);
      }
    }

    return lines
      .map(line => {
        line.sort((a, b) => a.left - b.left);
        return line.reduce((text, item, idx) => {
          if (idx === 0) return item.text;
          const prev = line[idx - 1];
          const gap = item.left - prev.right;
          return `${text}${gap > 3 ? " " : ""}${item.text}`;
        }, "");
      })
      .join("\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }, []);

  const openFullPageTextAi = React.useCallback(async () => {
    if (!bookId || !currentPage) return;
    setTextSelectMode(false);
    setIsOcrMode(false);
    setShowOcrChoiceMenu(false);
    setIsOcrScreenshot(false);
    setOcrScreenshotDataUrl('');
    setIsTextSelectDialog(true);
    setIsQuizPromptMode(false);
    setPageTextNextPageAdded(false);
    setEditedPageText('');
    setIsFetchingPageText(true);

    setTextSelectMode(true);
    await new Promise(resolve => setTimeout(resolve, 700));
    let text = extractCurrentPageTextFromLayer();
    if (!text) {
      await new Promise(resolve => setTimeout(resolve, 700));
      text = extractCurrentPageTextFromLayer();
    }

    if (text) {
      setEditedPageText(text);
      setPageFullText(text);
      setShowPageTextDialog(true);
      setIsFetchingPageText(false);
      return;
    }

    getPageFullTextMutation.mutate(
      { bookId, page: currentPage },
      {
        onSuccess: (data) => {
          setEditedPageText(data.text);
          setPageFullText(data.text);
          setShowPageTextDialog(true);
          setIsFetchingPageText(false);
        },
        onError: () => {
          setIsFetchingPageText(false);
          toast.error('整頁文字擷取失敗，請稍後再試');
        },
      }
    );
  }, [bookId, currentPage, extractCurrentPageTextFromLayer, getPageFullTextMutation]);

  const buildTextSelectionPrompt = React.useCallback((text: string) => {
    return `請用繁體中文解析下方文字。

請務必遵守：
1. 只能根據「文字內容」作答，不要使用外部資料補充。
2. 不要推測作者、老師、人名、書名、學校或身分；原文沒有明確寫出，就回答「原文未明確提供」。
3. 不要把推測內容寫成事實，也不要自行補完整姓名。
4. 如果這不是正式考題，而是序文、說明文或教材介紹，請直接說明它的性質。

請輸出：
1. 這段內容的重點
2. 如果是題目，請給出解題步驟與答案
3. 常見錯誤或容易混淆的地方

文字內容：
${text}`;
  }, []);

  const splitAskMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setChatSessionId(data.sessionId);
      setChatMessages((prev) => prev.filter(m => m.content !== '__loading__').concat({
        role: 'assistant',
        content: data.answer,
        sources: data.sources,
        createdAt: Date.now(),
        followUpQuestions: (data as any).followUpQuestions ?? [],
      }));
      setIsAsking(false);
      isAskingRef.current = false;
    },
    onError: (error) => {
      setChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('提問失敗：' + error.message);
      setIsAsking(false);
      isAskingRef.current = false;
    },
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const handleSplitSend = () => {
    const q = chatInput.trim();
    if ((!q && splitPendingImages.length === 0) || isAskingRef.current) return;
    isAskingRef.current = true; // 同步設定，防止 Android 觸控重複觸發
    const displayContent = q || '（圖片提問）';
    setChatMessages(prev => [...prev,
      { role: 'user', content: displayContent, imageUrls: splitPendingImages.length > 0 ? [...splitPendingImages] : undefined, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    setChatInput("");
    setIsAsking(true);
    const imgs = [...splitPendingImages];
    setSplitPendingImages([]);
    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
    splitAskMutation.mutate({ bookId, question: displayContent, sessionId: chatSessionId, history, chapterId: selectedChapterId, imageUrls: imgs.length > 0 ? imgs : undefined, currentPage });
  };


  const readFileAsBase64Split = async (file: File, cb: (b64: string) => void) => {
    try {
      const dataUrl = await compressImage(file, 1920, 0.8);
      cb(dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = (e) => {
        if (e.target?.result) {
          let dataUrl = e.target.result as string;
          if (dataUrl.startsWith('data:') && !dataUrl.startsWith('data:image/')) {
            dataUrl = dataUrl.replace(/^data:[^;]*;base64,/, 'data:image/png;base64,');
          }
          cb(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSplitFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (splitPendingImages.length >= 2) { toast.error('最多只能附上 2 張圖片'); return; }
    readFileAsBase64Split(files[0], (b64) => setSplitPendingImages(prev => [...prev, b64]));
    e.target.value = '';
  };

  const handleSplitPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          if (splitPendingImages.length >= 2) { toast.error('最多只能附上 2 張圖片'); return; }
          readFileAsBase64Split(file, (b64) => setSplitPendingImages(prev => [...prev, b64]));
        }
      }
    }
  };

  const jumpToPage = (page: number) => {
    if (readingLock) {
      toast.error("閱讀已暫時鎖定，請洽管理員解鎖。", { duration: 8000 });
      return;
    }
    setCurrentPage(page);
    setPageInputValue(String(page));
  };

  // 帶鎖定檢查的跳頁（用於所有翻頁操作）
  const navigateToPage = React.useCallback((page: number) => {
    if (readingLock) {
      toast.error("閱讀已暫時鎖定，請洽管理員解鎖。", { duration: 8000 });
      return;
    }
    // 只檢查頂層章節（parentChapterId 為 null），節的鎖定不影響翻頁
    // 依 startPage 最近原則：找 startPage <= 目標頁碼的最後一個頂層章節，判斷是否鎖定
    const topChapters = chapters
      .filter(ch => !ch.parentChapterId && (ch.startPage ?? 0) > 0 && (ch.startPage ?? 0) <= page)
      .sort((a, b) => (b.startPage ?? 0) - (a.startPage ?? 0));
    const owningChapter = topChapters[0];
    const lockedChapter = owningChapter && owningChapter.accessType !== 'free' && !owningChapter.isUnlocked && !localUnlockedIds.has(owningChapter.id)
      ? owningChapter : null;
    if (lockedChapter) {
      console.log('[navigateToPage] page', page, 'blocked by chapter:', lockedChapter.id, lockedChapter.title, 'start:', lockedChapter.startPage, 'parent:', lockedChapter.parentChapterId, 'accessType:', lockedChapter.accessType);
      setUnlockDialog({ open: true, chapterId: lockedChapter.id, chapterTitle: lockedChapter.title, pointsRequired: lockedChapter.pointsRequired ?? 0, accessType: lockedChapter.accessType ?? 'points' });
      return;
    }
    jumpToPage(page);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, localUnlockedIds, readingLock]);

  // 外部跳頁（手寫筆記點「書本」按鈕時觸發）
  useEffect(() => {
    if (externalJumpPage && externalJumpPage > 0) {
      if (readingLock) {
        toast.error("閱讀已暫時鎖定，請洽管理員解鎖。", { duration: 8000 });
        onJumpConsumed?.();
        return;
      }
      // 檢查目標頁碼是否在鎖定章節內
      const targetPage = externalJumpPage;
      // 只檢查頂層章節（parentChapterId 為 null），節的鎖定不影響翻頁
      // 依 startPage 最近原則：找 startPage <= 目標頁碼的最後一個頂層章節，判斷是否鎖定
      const topChs = chapters
        .filter(ch => !ch.parentChapterId && (ch.startPage ?? 0) > 0 && (ch.startPage ?? 0) <= targetPage)
        .sort((a, b) => (b.startPage ?? 0) - (a.startPage ?? 0));
      const owningCh = topChs[0];
      const lockedChapter = owningCh && owningCh.accessType !== 'free' && !owningCh.isUnlocked && !localUnlockedIds.has(owningCh.id)
        ? owningCh : null;
      if (lockedChapter) {
        setUnlockDialog({ open: true, chapterId: lockedChapter.id, chapterTitle: lockedChapter.title, pointsRequired: lockedChapter.pointsRequired ?? 0, accessType: lockedChapter.accessType ?? 'points' });
        onJumpConsumed?.();
        return;
      }
      jumpToPage(externalJumpPage);
      onJumpConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalJumpPage, chapters, readingLock]);

  // 頁碼變化時同步輸入框顯示値（鍵盤翹頁、外部跳頁等）
  useEffect(() => { setPageInputValue(String(currentPage)); }, [currentPage]);

  // 頁碼變化時自動偵測對應章節（子章節優先，再找主章節）
  const autoChapterDetectRef = React.useRef(true); // 是否允許自動偵測（手動點擊後暫停 3 秒）
  const autoChapterTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!chapters || chapters.length === 0 || !currentPage) return;
    if (!autoChapterDetectRef.current) return;
    // 優先找子章節（parentChapterId 不為 null）
    const subChapters = chapters.filter(c => c.parentChapterId != null);
    const matchedSub = subChapters.find(c => {
      const s = c.startPage ?? 1;
      const e = c.endPage ?? s;
      return currentPage >= s && currentPage <= e;
    });
    if (matchedSub) {
      if (matchedSub.id !== selectedChapterId) {
        setSelectedChapterId(matchedSub.id);
        setSelectedChapterTitle(matchedSub.title);
      }
      return;
    }
    // 再找主章節
    const topChs = chapters.filter(c => c.parentChapterId == null);
    const matchedTop = topChs.find(c => {
      const s = c.startPage ?? 1;
      const e = c.endPage ?? s;
      return currentPage >= s && currentPage <= e;
    });
    if (matchedTop && matchedTop.id !== selectedChapterId) {
      setSelectedChapterId(matchedTop.id);
      setSelectedChapterTitle(matchedTop.title);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, chapters]);

  // 頁碼變化時自動靈默預擷取前後頁快取
  useEffect(() => {
    if (!bookId || !currentPage) return;
    // 延遲 300ms 避免快速翻頁時連續觸發大量請求
    const timer = setTimeout(() => {
      const pagesToPrefetch = [currentPage - 1, currentPage, currentPage + 1].filter(p => p > 0);
      pagesToPrefetch.forEach(p => {
        getPageFullTextMutation.mutate({ bookId, page: p });
      });
    }, 300);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, bookId]);

  // 鍵盤左右方向鍵翻頁、+/- 縮放 PDF
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 若目前 focus 在輸入框（textarea, input）內則不觸發
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentPage > 1) navigateToPage(currentPage - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateToPage(currentPage + 1);
      } else if (e.key === '+' || e.key === '=') {
        // + 或 = 鍵放大（= 是未按 Shift 的 + 鍵）
        e.preventDefault();
        setPdfScale(s => Math.min(3.0, Math.round((s + 0.1) * 10) / 10));
      } else if (e.key === '-') {
        // - 鍵縮小
        e.preventDefault();
        setPdfScale(s => Math.max(0.5, Math.round((s - 0.1) * 10) / 10));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, navigateToPage, setPdfScale]);

  // 書本選擇器 UI
  const bookPickerUI = (
    <div className="relative">
      <button
        onClick={() => setShowBookPicker(!showBookPicker)}
        className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted transition-colors w-full max-w-full"
        title="切換書本"
      >
        <BookOpen className="w-3.5 h-3.5 text-primary flex-shrink-0" />
        <span className="truncate text-foreground font-medium">
          {booksLoading ? '載入中...' : (selectedBook?.title ?? '選擇書本')}
        </span>
        <ChevronDown className="w-3 h-3 text-muted-foreground flex-shrink-0" />
      </button>
      {showBookPicker && (
        <div className="absolute top-full left-0 mt-1 w-72 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="p-2 border-b border-border">
            <p className="text-xs font-semibold text-muted-foreground px-1">選擇要閱讀的書本</p>
          </div>
          <div className="max-h-64 overflow-y-auto">
            {booksLoading ? (
              <div className="flex justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : allBooks.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground">目前沒有公開的書本</div>
            ) : (
              allBooks.map(b => (
                <button
                  key={b.id}
                  onClick={() => { setSelectedBookId(b.id); setShowBookPicker(false); setCurrentPage(1); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 transition-colors ${
                    b.id === selectedBookId ? 'bg-primary/10' : ''
                  }`}
                >
                  {b.coverImageUrl ? (
                    <img src={b.coverImageUrl} alt="" className="w-8 h-10 object-cover rounded flex-shrink-0 border border-border" />
                  ) : (b as any).contentType === "handout" ? (
                    <div className="w-8 h-10 overflow-hidden rounded flex-shrink-0 border border-border">
                      <HandoutCover title={b.title} author={b.author} totalPages={(b as any).totalPages} compact className="rounded" />
                    </div>
                  ) : (
                    <div className="w-8 h-10 rounded flex-shrink-0 border border-border bg-muted flex items-center justify-center">
                      <BookOpen className="w-4 h-4 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-medium truncate ${b.id === selectedBookId ? 'text-primary' : 'text-foreground'}`}>{b.title}</p>
                    {b.author && <p className="text-[10px] text-muted-foreground truncate">{b.author}</p>}
                    <p className="text-[10px] text-muted-foreground">{b.totalPages} 頁</p>
                  </div>
                  {b.id === selectedBookId && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (!pdfUrl) return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4">
      <div className="text-center text-muted-foreground">
        <BookMarked className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>此書尚未上傳 PDF</p>
        <p className="text-xs mt-1">請選擇其他書本</p>
      </div>
      {bookPickerUI}
    </div>
  );

  const pdfSrc = `${pdfUrl}#page=${currentPage}&toolbar=0&navpanes=0&scrollbar=0`;

  return (
    <div className="flex flex-1 overflow-hidden" style={{ minHeight: 0 }}>
      {/* 隱藏的 file input */}
      <input ref={splitFileInputRef} type="file" accept="image/*" className="hidden" onChange={handleSplitFileSelect} />

      {rapidPageAlert && !readingLock && (
        <div className="fixed inset-x-4 top-24 z-[80] mx-auto max-w-xl rounded-2xl border-2 border-amber-400 bg-amber-50 p-5 text-amber-950 shadow-2xl">
          <div className="flex gap-3">
            <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-amber-200">
              <AlertTriangle className="h-7 w-7 text-amber-700" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-bold">翻頁速度異常，請停止快速翻頁</div>
              <p className="mt-1 text-sm leading-relaxed">
                系統偵測到短時間大量翻頁。教材閱讀行為會被記錄；若持續快速翻頁，閱讀功能會暫時鎖定，需洽管理員解鎖。
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-amber-800">
                <span className="rounded-full bg-white/70 px-2.5 py-1">近 1 分鐘約 {rapidPageAlert.uniquePages} 頁</span>
                <span className="rounded-full bg-white/70 px-2.5 py-1">快速跳頁跨度 {rapidPageAlert.pageSpan} 頁</span>
              </div>
            </div>
            <button
              type="button"
              className="h-8 w-8 rounded-full text-amber-700 hover:bg-amber-200"
              onClick={() => setRapidPageAlert(null)}
              aria-label="關閉警告"
            >
              <X className="mx-auto h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {readingLock && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-background p-6 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
              <Lock className="h-8 w-8 text-red-600" />
            </div>
            <h2 className="text-xl font-bold text-foreground">閱讀已暫時鎖定</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              系統偵測到持續快速翻頁，為保護教材內容，已暫停本書閱讀。請停止操作並洽管理員解鎖。
            </p>
            <div className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-left text-xs leading-relaxed text-red-700">
              <div>鎖定頁面：第 {readingLock.page} 頁</div>
              <div>近 1 分鐘翻閱：約 {readingLock.uniquePagesInMinute} 頁</div>
            </div>
            {(typeof window !== "undefined") && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") && (
              <Button variant="outline" className="mt-5 w-full" onClick={clearReadingLockForLocalTest}>
                本機測試解除鎖定
              </Button>
            )}
          </div>
        </div>
      )}

      {/* 章節解鎖 Dialog */}
      {unlockDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mb-3">
                <Lock className="w-7 h-7 text-amber-500" />
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">解鎖章節</h2>
              <p className="text-sm text-muted-foreground mb-1">{unlockDialog.chapterTitle}</p>
              {unlockDialog.accessType === 'points' ? (
                <p className="text-sm text-amber-600 font-medium">需要 {unlockDialog.pointsRequired} 點數才能閱讀此章節</p>
              ) : (
                <p className="text-sm text-red-600 font-medium">此章節需要訂閱方案才能閱讀</p>
              )}
            </div>
            <div className="flex gap-3">
              <button
                className="flex-1 py-2.5 rounded-xl border border-border text-sm text-muted-foreground hover:bg-muted transition-colors"
                onClick={() => setUnlockDialog(null)}
              >取消</button>
              {unlockDialog.accessType === 'points' && (
                <button
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 transition-colors disabled:opacity-50"
                  disabled={unlockChapterMutation.isPending}
                  onClick={() => unlockChapterMutation.mutate({ bookId, chapterId: unlockDialog.chapterId })}
                >
                  {unlockChapterMutation.isPending ? '解鎖中...' : `用 ${unlockDialog.pointsRequired} 點解鎖`}
                </button>
              )}
              {unlockDialog.accessType === 'paid' && (
                <button
                  className="flex-1 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-colors"
                  onClick={() => setUnlockDialog(null)}
                >了解訂閱方案</button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 購書憑證對話框 */}
      {voucherDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-3">
                <BookOpen className="w-7 h-7 text-primary" />
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">
                {isHandout ? '學員編號驗證' : '購書憑證驗證'}
              </h2>
              <p className="text-sm text-muted-foreground">
                {isHandout
                  ? '請輸入您的學員編號以解鎖閱讀'
                  : (watermarkSettings?.voucherPrompt || '請輸入您的購書憑證編號以解鎖閱讀')}
              </p>
            </div>
            <Input
              value={voucherInput}
              onChange={e => setVoucherInput(e.target.value)}
              placeholder={isHandout ? '請輸入學員編號' : '請輸入憑證編號'}
              className="mb-3"
              onKeyDown={e => {
                if (e.key === 'Enter' && voucherInput.trim()) {
                  redeemVoucherMutation.mutate({ bookId, voucherCode: voucherInput.trim() });
                }
              }}
              autoFocus
            />
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setVoucherDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                className="flex-1"
                disabled={!voucherInput.trim() || redeemVoucherMutation.isPending}
                onClick={() => redeemVoucherMutation.mutate({ bookId, voucherCode: voucherInput.trim() })}
              >
                {redeemVoucherMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                {isHandout ? '確認編號' : '確認憑證'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 購書成功感謝動畫 */}
      {voucherSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-8 w-full max-w-sm mx-4 text-center">
            <div className="w-20 h-20 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center mx-auto mb-4">
              <span className="text-4xl">🎉</span>
            </div>
            <h2 className="text-xl font-bold text-foreground mb-2">購書成功！</h2>
            <p className="text-sm text-muted-foreground mb-3">{voucherSuccess.message}</p>
            {voucherSuccess.credits > 0 && (
              <div className="bg-primary/10 rounded-xl py-3 px-4 mb-4">
                <p className="text-2xl font-bold text-primary">+{voucherSuccess.credits} 點</p>
                <p className="text-xs text-muted-foreground mt-0.5">已存入您的帳戶</p>
              </div>
            )}
            <Button className="w-full" onClick={() => setVoucherSuccess(null)}>開始閱讀</Button>
          </div>
        </div>
      )}

      {/* 左側章節列表 */}
      {showSidebar && !isPdfFullscreen && !shouldHideSidebar && (
        <div className="w-52 flex-shrink-0 border-r border-border overflow-y-auto bg-muted/20" style={{ fontSize: `${Math.max(11, fontSize - 2)}px` }}>
          <div className="p-3">
            <p className="font-semibold text-muted-foreground mb-1 uppercase tracking-wide" style={{ fontSize: `${Math.max(9, fontSize - 5)}px` }}>{topChapters.length > 0 ? '章節目錄' : '頁碼跳頁'}</p>
            {isLoading ? (
              <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
            ) : topChapters.length === 0 && (selectedBook?.totalPages ?? 0) > 0 ? (
              // 無章節時：顯示頁碼按鈕列表
              <div className="grid grid-cols-4 gap-1">
                {Array.from({ length: selectedBook!.totalPages }, (_, i) => i + 1).map(pg => (
                  <button
                    key={pg}
                    className={`text-center py-1 rounded text-xs transition-colors ${
                      currentPage === pg
                        ? 'bg-primary text-primary-foreground font-bold'
                        : 'hover:bg-primary/10 hover:text-primary text-muted-foreground'
                    }`}
                    onClick={() => jumpToPage(pg)}
                  >{pg}</button>
                ))}
              </div>
            ) : (
              <div className="space-y-1.5">
                {topChapters.map((chapter) => {
                  // 計算此章節範圍內有螢光筆標記的頁數
                  const chStart = chapter.startPage ?? 1;
                  const chEnd = chapter.endPage ?? chStart;
                  const markedPages = Object.entries(pageHighlights).filter(([pg, marks]) => {
                    const p = Number(pg);
                    return p >= chStart && p <= chEnd && marks.length > 0;
                  }).length;
                  // 頂層章節依自己的 accessType 判斷是否鎖定
                  const chapterLocked = chapter.accessType !== 'free' && !chapter.isUnlocked && !localUnlockedIds.has(chapter.id);
                  return (
                  <div key={chapter.id}>
                    <button
                      className={`w-full text-left px-2 py-2 rounded-md transition-colors ${
                        chapterLocked
                          ? 'text-muted-foreground/70 hover:bg-amber-50 hover:text-amber-700'
                          : `hover:bg-primary/10 hover:text-primary ${
                            (currentPage >= (chapter.startPage ?? 1) && currentPage <= (chapter.endPage ?? chapter.startPage ?? 1)) ? 'bg-primary/10 text-primary font-semibold' : ''
                          }`
                      }`}
                      onClick={() => {
                        if (chapterLocked) {
                          setUnlockDialog({ open: true, chapterId: chapter.id, chapterTitle: chapter.title, pointsRequired: chapter.pointsRequired ?? 0, accessType: chapter.accessType ?? 'points' });
                          return;
                        }
                        if (chapter.startPage) jumpToPage(chapter.startPage);
                        setSelectedChapterId(chapter.id);
                        setSelectedChapterTitle(chapter.title);
                        // 手動點擊後暫停自動偵測 3 秒，避免跳頁後被覆蓋
                        autoChapterDetectRef.current = false;
                        if (autoChapterTimerRef.current) clearTimeout(autoChapterTimerRef.current);
                        autoChapterTimerRef.current = setTimeout(() => { autoChapterDetectRef.current = true; }, 3000);
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={`block break-words whitespace-normal leading-relaxed flex-1 font-semibold flex items-center gap-1 ${chapterLocked ? 'text-muted-foreground/70' : 'text-primary'}`} style={{ fontSize: `${Math.max(11, fontSize - 2)}px` }}>
                          {chapterLocked && <Lock className="w-3 h-3 flex-shrink-0 text-amber-500" />}
                          {chapter.title}
                        </span>
                        {markedPages > 0 && !chapterLocked && (
                          <span className="flex-shrink-0 bg-yellow-400 text-yellow-900 text-[9px] font-bold px-1 py-0.5 rounded-full leading-none" title={`${markedPages} 頁有螢光筆標記`}>{markedPages}</span>
                        )}
                        {chapterLocked && chapter.accessType === 'points' && (
                          <span className="flex-shrink-0 text-[9px] text-amber-600 bg-amber-100/70 px-1 rounded">{chapter.pointsRequired}點</span>
                        )}
                        {chapterLocked && chapter.accessType === 'paid' && (
                          <span className="flex-shrink-0 text-[9px] text-red-600 bg-red-100 px-1 rounded">訂閱</span>
                        )}
                      </div>
                      {chapter.startPage && (
                        <span className={`text-[10px] font-medium ${chapterLocked ? 'text-amber-400' : 'text-orange-500 dark:text-orange-400'}`}>p.{chapter.startPage}</span>
                      )}
                    </button>
                    {chapters.filter(c => c.parentChapterId === chapter.id).map(sub => {
                      const sections = chapters.filter(c => c.parentChapterId === sub.id);
                      const hasSections = sections.length > 0;
                      // 子節跟隨父章鎖定，不獨立扣點，避免章節重複收費。
                      const subLocked = chapterLocked;
                      const subUnlockTarget = chapterLocked
                        ? { chapterId: chapter.id, chapterTitle: chapter.title, pointsRequired: chapter.pointsRequired ?? 0, accessType: chapter.accessType ?? 'points' }
                        : { chapterId: sub.id, chapterTitle: sub.title, pointsRequired: sub.pointsRequired ?? 0, accessType: sub.accessType ?? 'points' };
                      return (
                        <div key={sub.id}>
                          <button
                            className={`w-full text-left pl-4 pr-2 py-1.5 rounded-md transition-colors ${
                              subLocked
                                ? 'text-muted-foreground/55 hover:bg-amber-50 hover:text-amber-700'
                                : `hover:text-primary hover:bg-primary/5 ${
                                  (currentPage >= (sub.startPage ?? 1) && currentPage <= (sub.endPage ?? sub.startPage ?? 1)) ? 'text-primary font-medium' : 'text-muted-foreground'
                                }`
                            }`}
                            onClick={() => {
                              if (subLocked) {
                                setUnlockDialog({ open: true, ...subUnlockTarget });
                                return;
                              }
                              if (sub.startPage) jumpToPage(sub.startPage);
                              setSelectedChapterId(sub.id);
                              setSelectedChapterTitle(sub.title);
                              autoChapterDetectRef.current = false;
                              if (autoChapterTimerRef.current) clearTimeout(autoChapterTimerRef.current);
                              autoChapterTimerRef.current = setTimeout(() => { autoChapterDetectRef.current = true; }, 3000);
                            }}
                          >
                            <span className="flex items-center gap-1 break-words whitespace-normal leading-relaxed" style={{ fontSize: `${Math.max(10, fontSize - 3)}px` }}>
                              {subLocked
                                ? <Lock className="w-3 h-3 flex-shrink-0 text-amber-500" />
                                : <span className="text-[0.6em]">▸</span>}
                              {sub.title}
                            </span>
                          </button>
                          {/* 節（第三層） */}
                          {hasSections && !subLocked && sections.map(sec => {
                            const secLocked = false;
                            return (
                              <button
                                key={sec.id}
                                className={`w-full text-left pl-7 pr-2 py-1 rounded-md transition-colors ${
                                  secLocked
                                    ? 'text-muted-foreground/45 hover:bg-amber-50 hover:text-amber-700'
                                    : `hover:text-primary hover:bg-primary/5 ${
                                      (currentPage >= (sec.startPage ?? 1) && currentPage <= (sec.endPage ?? sec.startPage ?? 1)) ? 'text-primary font-medium' : 'text-muted-foreground/70'
                                    }`
                                }`}
                                onClick={() => {
                                  if (secLocked) {
                                    setUnlockDialog({ open: true, chapterId: sec.id, chapterTitle: sec.title, pointsRequired: sec.pointsRequired ?? 0, accessType: sec.accessType ?? 'points' });
                                    return;
                                  }
                                  if (sec.startPage) jumpToPage(sec.startPage);
                                  setSelectedChapterId(sec.id);
                                  setSelectedChapterTitle(sec.title);
                                  autoChapterDetectRef.current = false;
                                  if (autoChapterTimerRef.current) clearTimeout(autoChapterTimerRef.current);
                                  autoChapterTimerRef.current = setTimeout(() => { autoChapterDetectRef.current = true; }, 3000);
                                }}
                              >
                                <span className="flex items-center gap-1 break-words whitespace-normal leading-relaxed" style={{ fontSize: `${Math.max(9, fontSize - 4)}px` }}>
                                  {secLocked ? <Lock className="w-2.5 h-2.5 flex-shrink-0 text-amber-500" /> : <span className="text-[0.6em]">–</span>}
                                  {sec.title}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 中間 PDF 區 */}
      <div className="flex flex-col overflow-hidden" style={{
        // pasteNote 模式：只看筆記時隱藏 PDF；0:1 模式：隱藏 PDF 只看知識點或筆記
        display: (rightPanelMode === 'pasteNote' && pasteNoteSplitView === 'notes') ? 'none'
          : (rightPanelMode === 'pasteNote' && splitRatio === '0:1') ? 'none'
          : (rightPanelMode === 'knowledge' && splitRatio === '0:1') ? 'none' : undefined,
        flex: isPdfFullscreen ? 1 : (rightPanelMode === 'pasteNote'
          ? (pasteNoteSplitView === 'pdf' ? 1 : 1)
          : ((!showChat || !isQuickBtnVisible('showLessonPoints', false)) ? 1 : pdfFlex)),
        minWidth: 0,
        minHeight: 0,
        maxWidth: undefined,
      }}>
        {/* 工具列：兩排設計，PAD 友善 */}
        <div className={`flex flex-col border-b border-border bg-background flex-shrink-0 select-none ${pdfToolbarAlignmentClass}`} style={{ WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
          {/* 第一排：目錄 + 書本選擇 + 頁碼 + 縮放 + 截圖 + AI問答開關 */}
          <div className="flex items-center gap-1.5 px-3 pt-2 pb-1 min-w-0 flex-wrap select-none w-full" style={{ WebkitUserSelect: 'none', userSelect: 'none', maxWidth: pdfToolbarMaxWidth }}>
            {!shouldHideSidebar && (
            <button
              className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg hover:bg-muted transition-colors flex-shrink-0 text-muted-foreground"
              onClick={() => setShowSidebar(!showSidebar)}
              title={showSidebar ? '收起目錄' : '展開目錄'}
            >
              <BookMarked className="w-3.5 h-3.5" />
              <span>{showSidebar ? '收合章節' : '展開章節'}</span>
            </button>
            )}
            <div className="flex-1 min-w-0 overflow-hidden" style={{ minWidth: 80 }}>{bookPickerUI}</div>
            {/* 頁碼控制 */}
            <div className="flex items-center gap-1 bg-muted/60 rounded-lg px-1.5 py-1 flex-shrink-0">
              <button
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                onClick={() => { if (currentPage > 1) navigateToPage(currentPage - 1); }}
                disabled={currentPage <= 1}
                title="上一頁"
              ><ChevronLeft className="w-3.5 h-3.5" /></button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={pageInputValue}
                onChange={e => setPageInputValue(e.target.value)}
                onFocus={e => e.target.select()}
                onBlur={() => {
                  const maxPage = selectedBook?.totalPages ?? 9999;
                  const v = parseInt(pageInputValue);
                  if (!isNaN(v) && v >= 1 && v <= maxPage) { navigateToPage(v); }
                  else { setPageInputValue(String(currentPage)); }
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    const maxPage = selectedBook?.totalPages ?? 9999;
                    const v = parseInt(pageInputValue);
                    if (!isNaN(v) && v >= 1 && v <= maxPage) { navigateToPage(v); }
                    else setPageInputValue(String(currentPage));
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="w-10 h-6 text-xs text-center border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50"
                title={`目前頁碼（可手動輸入跳頁，最大 ${selectedBook?.totalPages ?? ''} 頁）`}
              />
              <span className="text-xs text-muted-foreground">/ {selectedBook?.totalPages ?? ''} 頁</span>
              <button
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                onClick={() => { const maxPage = selectedBook?.totalPages ?? 9999; navigateToPage(Math.min(currentPage + 1, maxPage)); }}
                disabled={!!selectedBook?.totalPages && currentPage >= selectedBook.totalPages}
                title="下一頁"
              ><ChevronRight className="w-3.5 h-3.5" /></button>
            </div>
            {/* 全螢幕按鈕 */}
            <button
              onClick={() => setIsPdfFullscreen(v => !v)}
              className={`flex items-center justify-center w-7 h-7 rounded-lg border transition-colors flex-shrink-0 ${
                isPdfFullscreen
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted border-border'
              }`}
              title={isPdfFullscreen ? '退出全螢幕' : 'PDF 全螢幕（隱藏側欄和右側面板）'}
            >
              {isPdfFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            {/* 縮放按鈕 */}
            <div className="flex items-center gap-0.5 border border-border rounded-lg overflow-hidden flex-shrink-0">
              <button
                onClick={() => setPdfScale(s => Math.max(0.5, Math.round((s - 0.1) * 10) / 10))}
                disabled={pdfScale <= 0.5}
                className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
                title="縮小 (-10%)"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPdfScale(1.0)}
                className="px-1.5 py-1 text-xs text-muted-foreground hover:text-foreground min-w-[40px] text-center"
                title="點擊回到 100%"
              >
                {Math.round(pdfScale * 100)}%
              </button>
              <button
                onClick={() => setPdfScale(s => Math.min(3.0, Math.round((s + 0.1) * 10) / 10))}
                disabled={pdfScale >= 3.0}
                className="p-1.5 hover:bg-muted disabled:opacity-30 text-muted-foreground"
                title="放大 (+10%)"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 筆記按鈕：iPad 顯示「手寫筆記」，電腦顯示「貼圖筆記」（浮動視窗，可跨頁）— 暫時隱藏電腦端按鈕 */}
            <div className="flex items-center gap-0.5 border border-border rounded-lg overflow-hidden flex-shrink-0">
              {([
                { value: "left" as const, icon: <AlignLeft className="w-3.5 h-3.5" />, title: "PDF align left" },
                { value: "center" as const, icon: <AlignCenter className="w-3.5 h-3.5" />, title: "PDF align center" },
                { value: "right" as const, icon: <AlignRight className="w-3.5 h-3.5" />, title: "PDF align right" },
              ]).map(item => (
                <button
                  key={item.value}
                  onClick={() => handlePdfPageAlignment(item.value)}
                  className={`p-1.5 transition-colors ${
                    pdfPageAlignment === item.value
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                  title={item.title}
                >
                  {item.icon}
                </button>
              ))}
            </div>

            {false && !isTouchDevice && (
              <button
                className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                  bookId && pdfNotePages.includes(currentPage)
                    ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-400'
                    : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20 border-amber-300'
                }`}
                onClick={async () => {
                  const numBid = parseInt(bookId ?? '0');
                  if (!numBid) return;
                  // 若已開啟同一頁筆記，不重複開啟
                  if (isNotepadOpen && notepadPayload?.bookId === numBid && notepadPayload?.pageNumber === currentPage) return;
                  try {
                    const notes = await utils.pdfImageNotes.getByPage.fetch({ bookId: numBid, pageNumber: currentPage });
                    if (notes.length > 0) {
                      const latest = notes[0];
                      openNotepad({
                        bookId: numBid,
                        pageNumber: currentPage,
                        noteId: latest.id,
                        drawingJson: latest.drawingJson ?? undefined,
                        backgroundImageUrl: (latest as any).backgroundImageUrl ?? null,
                      });
                      return;
                    }
                  } catch {}
                  openNotepad({
                    bookId: numBid,
                    pageNumber: currentPage,
                    noteId: null,
                  });
                }}
                title={bookId && pdfNotePages.includes(currentPage) ? '查看此頁筆記（浮動視窗，可跨頁）' : '開啟筆記畫板（可貼截圖）'}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>{bookId && pdfNotePages.includes(currentPage) ? '查看筆記' : '貼圖筆記'}</span>
              </button>
            )}
            {isTouchDevice && (
              <button
                className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                  bookId && pdfNotePages.includes(currentPage)
                    ? 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-400'
                    : 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20 border-amber-300'
                }`}
                onClick={() => {
                  // 始終新增一筆新筆記（不自動載入舊筆記，避免覆蓋）
                  // 用戶要編輯舊筆記請到「手寫筆記」頁面點鉛筆按鈕
                  flushSync(() => { setPdfDrawingInitialScreenshot(null); setPdfDrawingAppendScreenshot(null); });
                  setPdfDrawingBg(null);
                  setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
                  setPdfDrawingPage(currentPage);
                  setPdfDrawingNoteId(null);
                  setPdfDrawingJson(undefined);
                }}
                title={bookId && pdfNotePages.includes(currentPage) ? '查看此頁手寫筆記' : '開啟手寫筆記（空白畫板）'}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                <span>{bookId && pdfNotePages.includes(currentPage) ? '查看筆記' : '手寫筆記'}</span>
              </button>
            )}

            {/* 貼回筆記按鈕（工具列，進入分割對照模式） */}
            {showAiNoteTools && (
              <div className="relative flex-shrink-0">
                <button
                  className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors ${
                    rightPanelMode === 'pasteNote'
                      ? 'bg-emerald-500 text-white border-emerald-500'
                      : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-400'
                  }`}
                  onClick={() => {
                    if (rightPanelMode === 'pasteNote' && pasteNoteSplitView !== 'pdf') {
                      // 已在筆記模式且有顯示：這時按鈕表示關閉，回到只剩 PDF 的畫面
                      setRightPanelMode('knowledge');
                      setShowChat(false);
                      localStorage.setItem('ibrain_show_chat_panel', 'false');
                    } else {
                      // 不在 pasteNote，或目前是 pdf 模式（面板隱藏中）：展開筆記
                      setRightPanelMode('pasteNote');
                      setShowChat(true);
                      localStorage.setItem('ibrain_show_chat_panel', 'true');
                      // 若目前是 pdf 視圖，切回 split/notes
                      if (pasteNoteSplitView === 'pdf') {
                        setPasteNoteSplitView(isTouchDevice ? 'notes' : 'split');
                      }
                      if (pasteNoteCards.length === 0) {
                        setPasteNoteCards([{ id: Date.now().toString(), title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
                      }
                    }
                  }}
                  title="將外部 AI 回答貼回儲存為筆記"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                  <span>{rightPanelMode === 'pasteNote' && pasteNoteSplitView !== 'pdf' ? '關閉AI筆記' : '貼回AI筆記'}</span>
                </button>
                {/* 舊的下拉面板已移除，改為右側分割對照模式 */}
              </div>
            )}

            {/* 擷取本頁文字按鈕（已由截圖問 AI 取代，暫時隱藏） */}
            <button
              className="hidden flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/20 border-violet-400"
              onClick={() => {
                setShowPageTextDialog(true);
                setPageTextNextPageAdded(false);
                setIsFetchingNextPage(false);
                // 不自動擷取，顯示提示讓學生主動點「重新擷取」
                setEditedPageText('');
              }}
              title="擷取本頁文字，複製後問 AI"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
              <span>擷取本頁文字</span>
            </button>

            {/* 截圖辨識文字按鈕 */}
            {showAiNoteTools && (
            <div className="relative flex-shrink-0">
              <button
                ref={ocrChoiceBtnRef}
                className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors ${
                  isOcrMode
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/20 border-orange-400'
                }`}
                onClick={() => {
                  if (isOcrMode) { setIsOcrMode(false); setShowOcrChoiceMenu(false); return; }
                  setIsMaskBoxMode(false);
                  if (lastOcrText || lastOcrScreenshotDataUrl) {
                    // 有上次截圖文字或截圖圖片，先顯示選擇提示框
                    setShowOcrChoiceMenu(v => !v);
                  } else {
                    // 第一次使用，直接進入框選模式
                    setIsOcrMode(true);
                  }
                }}
                title="框選截圖區域，AI 直接看圖解析題目並回答答案（圖片同時複製到剪貼簿）"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                <span>{isOcrMode ? '取消截圖' : '截圖問 AI'}</span>
              </button>
              {/* 選擇提示框：使用上次截圖 / 重新框選 */}
              {showOcrChoiceMenu && (
                <div className="absolute top-full right-0 mt-1 z-[300] bg-background border border-border rounded-xl shadow-xl p-2 min-w-[180px] flex flex-col gap-1">
                  <button
                    className="flex items-center gap-2 text-xs px-3 py-2.5 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-950/20 text-orange-700 font-medium text-left"
                    onClick={() => {
                      setShowOcrChoiceMenu(false);
                      if (lastOcrScreenshotDataUrl) {
                        // 有上次截圖圖片：恢復截圖模式
                        setOcrScreenshotDataUrl(lastOcrScreenshotDataUrl);
                        setIsOcrScreenshot(true);
                        setShowScreenshotAdvanced(false);
                        setEditedPageText('');
                        setPageTextNextPageAdded(false);
                        setShowPageTextDialog(true);
                      } else {
                        // 只有文字：恢復文字模式
                        setEditedPageText(lastOcrText);
                        setPageTextNextPageAdded(false);
                        setShowPageTextDialog(true);
                      }
                    }}
                  >
                    <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    {lastOcrScreenshotDataUrl ? '📸 使用上次截圖' : '使用上次截圖'}
                  </button>
                  <button
                    className="flex items-center gap-2 text-xs px-3 py-2.5 rounded-lg hover:bg-muted text-foreground font-medium text-left"
                    onClick={() => {
                      setShowOcrChoiceMenu(false);
                      setIsOcrMode(true);
                    }}
                  >
                    <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 010 2H6.414l6.293 6.293a1 1 0 01-1.414 1.414L5 7.414V9a1 1 0 01-2 0V5z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 19a1 1 0 01-1 1h-4a1 1 0 010-2h2.586l-6.293-6.293a1 1 0 011.414-1.414L19 16.586V15a1 1 0 012 0v4z" /></svg>
                    重新框選
                  </button>
                </div>
              )}
            </div>
            )}

            {/* 分割比例按鈕（右側面板開啟時即顯示） */}
            {showChat && isQuickBtnVisible('showLessonPoints', false) && (
              <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5 flex-shrink-0">
                {(['7:3', '1:1', '3:7', '0:1'] as const).map(ratio => (
                  <button
                    key={ratio}
                    onClick={() => setSplitRatio(ratio)}
                    className={`text-[10px] px-2 py-1 rounded-md font-medium transition-colors ${
                      splitRatio === ratio
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title={ratio === '7:3' ? 'PDF 大' : ratio === '1:1' ? '各半' : ratio === '3:7' ? 'AI 大' : '只看右側面板（隱藏 PDF）'}
                  >{ratio}</button>
                ))}
              </div>
            )}
            {/* 遮答案按鈕（只在 enable_answer_mask 開啟時顯示） */}
            {isTabVisible('enable_answer_mask') && (
              <>
                <button
                  className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                    isMaskBoxMode
                      ? 'bg-red-500 text-white border-red-500'
                      : 'text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 border-red-300'
                  }`}
                  onClick={() => {
                    const next = !isMaskBoxMode;
                    setIsMaskBoxMode(next);
                    setIsMaskMode(false); // 關閉舊版拖拉模式
                    setHighlightMode(false);
                    setIsOcrMode(false);
                  }}
                  title={isMaskBoxMode ? '退出遮答案模式' : '進入遮答案模式（拖拉四角調整遮罩區域）'}
                >
                  <span>🚫 遮答案</span>
                </button>
                {/* 一鍵清除按鈕：清除當前頁的所有遮罩 */}
                {(pageMasks[currentPage] ?? []).length > 0 && (
                  <button
                    className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 text-orange-600 hover:bg-orange-50 dark:hover:bg-orange-950/20 border-orange-300"
                    onClick={() => {
                      const bookIdNum = parseInt(bookId ?? '0');
                      setPageMasks(prev => ({ ...prev, [currentPage]: [] }));
                      saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: [] });
                    }}
                    title="清除此頁所有遮罩"
                    disabled={saveMaskMutation.isPending}
                  >
                    <span>🧹 一鍵清除</span>
                  </button>
                )}
              </>
            )}
            {/* 知識點整理按鈕暫時隱藏 */}
          </div>
          {/* 第二排：筆記工具列 */}
          <div className="flex flex-col gap-0 px-3 pb-2 select-none w-full" style={{ WebkitUserSelect: 'none', userSelect: 'none', maxWidth: pdfToolbarMaxWidth }}>
          <div className="flex items-center gap-1 flex-wrap bg-muted/60 rounded-lg px-1.5 py-1">
              {/* 拖曳模式按鈕（螢光筆開啟時顯示） */}
              {highlightMode && (
                <button
                  onClick={() => setIsPanMode(p => !p)}
                  className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                    isPanMode
                      ? 'bg-blue-500 text-white shadow-sm'
                      : 'text-muted-foreground hover:text-foreground hover:bg-background'
                  }`}
                  title={isPanMode ? '拖曳模式（點擊切回書寫）' : '切換拖曳模式'}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{isPanMode ? '拖曳' : '拖曳'}</span>
                </button>
              )}
              {/* 框選文字按鈕 */}
              {showAiNoteTools && (
                <>
              <button
                onClick={() => {
                  if (textSelectMode) {
                    setTextSelectMode(false);
                  } else {
                    setTextSelectMode(true);
                    setHighlightMode(false);
                    setIsPanMode(false);
                  }
                }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  textSelectMode
                    ? 'bg-blue-500 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="框選文字（可複製 PDF 文字）"
              >
                <TextCursorInput className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">框選文字</span>
              </button>
              <button
                onClick={openFullPageTextAi}
                disabled={isFetchingPageText}
                className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/20 disabled:opacity-50"
                title="擷取目前整頁文字並開啟框選文字問 AI"
              >
                {isFetchingPageText ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">整頁文字</span>
              </button>
              {/* 螢光筆按鈕 */}
                </>
              )}
              <button
                onClick={() => { setTextSelectMode(false); setHighlightMode(true); setAnnotationMode("highlighter"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "highlighter"
                    ? 'bg-yellow-400 text-yellow-900 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="螢光筆"
              >
                <Highlighter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">螢光筆</span>
              </button>
              {/* 一般筆按鈕 */}
              <button
                onClick={() => { setTextSelectMode(false); setHighlightMode(true); setAnnotationMode("pen"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "pen"
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="一般筆"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">筆</span>
              </button>
              {/* 更多工具按鈕（展開/收合直線/矩形/圓形/便利貼） */}
              <button
                onClick={() => setShowExtraTools(v => !v)}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  showExtraTools || ['line','rect','ellipse','sticky'].includes(annotationMode)
                    ? 'bg-blue-100 text-blue-700 shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="更多工具（直線/矩形/圓形/便利貼）"
              >
                <span className="text-xs">⊞</span>
                <span className="hidden sm:inline">更多</span>
              </button>
              {/* 展開後的特殊工具 */}
              {(showExtraTools || ['line','rect','ellipse','sticky'].includes(annotationMode)) && (
                <>
                  {/* 直線按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("line"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "line"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="直線"
                  >
                    <span className="text-xs font-bold">/</span>
                    <span className="hidden sm:inline">直線</span>
                  </button>
                  {/* 矩形按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("rect"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "rect"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="矩形"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">矩形</span>
                  </button>
                  {/* 橢圓按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("ellipse"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "ellipse"
                        ? 'bg-blue-500 text-white shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="圓形/橢圓"
                  >
                    <Circle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">圓形</span>
                  </button>
                  {/* 便利貼按鈕 */}
                  <button
                    onClick={() => { setHighlightMode(true); setAnnotationMode("sticky"); setIsPanMode(false); }}
                    className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                      highlightMode && annotationMode === "sticky"
                        ? 'bg-yellow-300 text-yellow-900 shadow-sm'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background'
                    }`}
                    title="便利貼"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">便利貼</span>
                  </button>
                </>
              )}
              {/* 橡皮擦按鈕 */}
              <button
                onClick={() => { setTextSelectMode(false); setHighlightMode(true); setAnnotationMode("eraser"); setIsPanMode(false); }}
                className={`flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors ${
                  highlightMode && annotationMode === "eraser"
                    ? 'bg-gray-400 text-white shadow-sm'
                    : 'text-muted-foreground hover:text-foreground hover:bg-background'
                }`}
                title="橡皮擦"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">橡皮擦</span>
              </button>
              {/* Undo 撤銷按鈕（有筆劃历史時顯示） */}
              {highlightMode && undoCount > 0 && (
                <button
                  onClick={handleUndo}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors text-muted-foreground hover:text-foreground hover:bg-background"
                  title="撤銷上一筆（Ctrl+Z）"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">撤銷</span>
                </button>
              )}
              {/* 恢復滑鼠按鈕（在任何筆記模式下都顯示） */}
              {highlightMode && (
                <button
                  onClick={() => { setHighlightMode(false); setIsPanMode(false); }}
                  className="flex items-center gap-1 text-xs px-2 py-1 rounded-md font-medium transition-colors text-muted-foreground hover:text-foreground hover:bg-background"
                  title="恢復滑鼠（關閉筆記模式，可正常點擊 PDF）"
                >
                  <MousePointer2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">恢復滑鼠</span>
                </button>
              )}
              {/* 關閉筆記模式（X 按鈕保留作為緊湊版） */}
              {/* 螢光筆粗細選擇 */}
              {highlightMode && annotationMode === "highlighter" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 12, label: '細' }, { size: 20, label: '標準' }, { size: 32, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => { setHighlightLineWidth(s.size); localStorage.setItem('ibrain_highlight_line_width', String(s.size)); }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        highlightLineWidth === s.size
                          ? 'bg-yellow-400 text-yellow-900'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`螢光筆${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 儲存中提示：用 fixed 定位，不佔排版空間，不影響寫字操作 */}
              {isSavingHighlights && (
                <span className="fixed bottom-4 right-4 z-50 text-[11px] text-muted-foreground bg-background/90 border border-border rounded px-2 py-1 shadow-sm animate-pulse pointer-events-none">
                  ✓ 儲存中...
                </span>
              )}
              {/* 螢光筆顏色選擇 */}
              {highlightMode && annotationMode === "highlighter" && HIGHLIGHT_COLORS.map(c => (
                <button
                  key={c.value}
                  onClick={() => setHighlightColor(c.value)}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${
                    highlightColor === c.value
                      ? 'border-foreground scale-110'
                      : 'border-transparent hover:border-muted-foreground'
                  }`}
                  style={{ background: c.value }}
                  title={c.label}
                />
              ))}
              {/* 橡皮擦大小選擇：細/標準/粗 */}
              {highlightMode && annotationMode === "eraser" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 15, label: '細' }, { size: 30, label: '標準' }, { size: 55, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => setEraserSize(s.size)}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        eraserSize === s.size
                          ? 'bg-gray-400 text-white'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`橡皮擦${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 橡皮擦顏色選擇：可選擇只擦特定顏色 */}
              {highlightMode && annotationMode === "eraser" && (
                <div className="flex items-center gap-0.5 ml-1">
                  <span className="text-[10px] text-muted-foreground mr-0.5">擦：</span>
                  {/* 全部 */}
                  <button
                    onClick={() => setEraserColor(null)}
                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors border ${
                      eraserColor === null
                        ? 'bg-gray-400 text-white border-gray-500'
                        : 'text-muted-foreground hover:text-foreground hover:bg-background border-transparent'
                    }`}
                    title="擦除全部顏色"
                  >全部</button>
                  {/* 各螢光筆顏色 */}
                  {HIGHLIGHT_COLORS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setEraserColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        eraserColor === c.value
                          ? 'border-foreground scale-110'
                          : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={`只擦${c.label}`}
                    />
                  ))}
                  {/* 一般筆顏色 */}
                  {PEN_COLORS.map(c => (
                    <button
                      key={c.value}
                      onClick={() => setEraserColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        eraserColor === c.value
                          ? 'border-foreground scale-110'
                          : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={`只擦${c.label}`}
                    />
                  ))}
                </div>
              )}
              {/* 一般筆粗細選擇 */}
              {highlightMode && annotationMode === "pen" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[{ size: 1, label: '細' }, { size: 2.5, label: '標準' }, { size: 5, label: '粗' }].map(s => (
                    <button
                      key={s.size}
                      onClick={() => { setPenLineWidth(s.size); localStorage.setItem('ibrain_pen_line_width', String(s.size)); }}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                        penLineWidth === s.size
                          ? 'bg-gray-700 text-white'
                          : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title={`筆${s.label}（${s.size}px）`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
              {/* 一般筆顏色選擇 */}
              {highlightMode && annotationMode === "pen" && PEN_COLORS.map(c => (
                <button
                  key={c.value}
                  onClick={() => setPenColor(c.value)}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${
                    penColor === c.value
                      ? 'border-foreground scale-110'
                      : 'border-transparent hover:border-muted-foreground'
                  }`}
                  style={{ background: c.value }}
                  title={c.label}
                />
              ))}
              {/* 幾何圖形顏色選擇（直線/矩形/橢圓） */}
              {highlightMode && (annotationMode === "line" || annotationMode === "rect" || annotationMode === "ellipse") && (
                <div className="flex items-center gap-0.5 ml-1">
                  {HIGHLIGHT_COLORS.concat(PEN_COLORS).map(c => (
                    <button
                      key={c.value}
                      onClick={() => setHighlightColor(c.value)}
                      className={`w-5 h-5 rounded-full border-2 transition-all ${
                        highlightColor === c.value ? 'border-foreground scale-110' : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={c.label}
                    />
                  ))}
                  <div className="flex items-center gap-0.5 ml-1">
                    {[{ size: 1.5, label: '細' }, { size: 3, label: '標準' }, { size: 6, label: '粗' }].map(s => (
                      <button
                        key={s.size}
                        onClick={() => setHighlightLineWidth(s.size)}
                        className={`text-[10px] px-1.5 py-0.5 rounded font-medium transition-colors ${
                          highlightLineWidth === s.size ? 'bg-blue-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-background'
                        }`}
                      >{s.label}</button>
                    ))}
                  </div>
                </div>
              )}
              {/* 便利貼顏色選擇 */}
              {highlightMode && annotationMode === "sticky" && (
                <div className="flex items-center gap-0.5 ml-1">
                  {[
                    { value: '#FFFF99', label: '黃色' },
                    { value: '#FFD1DC', label: '粉色' },
                    { value: '#B5EAD7', label: '綠色' },
                    { value: '#C7CEEA', label: '藍色' },
                    { value: '#FFDAC1', label: '橙色' },
                  ].map(c => (
                    <button
                      key={c.value}
                      onClick={() => setStickyNoteColor(c.value)}
                      className={`w-5 h-5 rounded border-2 transition-all ${
                        stickyNoteColor === c.value ? 'border-foreground scale-110' : 'border-transparent hover:border-muted-foreground'
                      }`}
                      style={{ background: c.value }}
                      title={c.label}
                    />
                  ))}
                </div>
              )}
              {/* 清除本頁標記 */}
              {highlightMode && (pageHighlights[currentPage]?.length ?? 0) > 0 && (
                <button
                  onClick={() => {
                    if (confirm('清除本頁所有筆記標記？')) {
                      handleHighlightsChange([]);
                      if (bookId) clearHighlightsMutation.mutate({ bookId, pageNumber: currentPage });
                    }
                  }}
                  className="text-[10px] text-red-500 hover:text-red-700 px-1 whitespace-nowrap"
                  title="清除本頁標記"
                >
                  清除
                </button>
              )}
              {/* 清除本書所有標記（用於清除舊版格式資料） */}
              {highlightMode && bookId && Object.values(pageHighlights).some(m => m.length > 0) && (
                <button
                  onClick={() => {
                    if (confirm('清除本書所有頁的螢光筆和筆跡？此操作不可復原。')) {
                      setPageHighlights({});
                      clearAllHighlightsMutation.mutate({ bookId });
                    }
                  }}
                  className="text-[10px] text-red-600 hover:text-red-800 px-1 whitespace-nowrap border border-red-300 rounded"
                  title="清除本書所有頁的螢光筆和筆跡"
                >
                  清除全書
                </button>
              )}
              {/* 存到手稿按鈕：截取 PDF+筆跡合併圖存入手寫筆記 */}
              {highlightMode && (
                <button
                  onClick={handleSaveAnnotationToManuscript}
                  disabled={saveToManuscriptLoading}
                  className="flex items-center gap-1 text-[10px] px-2 py-1 rounded-md font-medium transition-colors text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 border border-emerald-300 whitespace-nowrap"
                  title="截取目前 PDF 頁面（含筆跡）存入手寫筆記"
                >
                  {saveToManuscriptLoading ? (
                    <span className="animate-pulse">存入中...</span>
                  ) : (
                    <>
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" /></svg>
                      <span>存到手稿</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
         <div ref={pdfAreaRef} className="flex-1 overflow-hidden flex flex-col relative" style={{ minHeight: 0 }} onMouseUp={handlePdfMouseUp} onTouchEnd={handlePdfMouseUp} onClick={(e) => { if (pdfSelectionPopup && !(e.target as HTMLElement).closest('[data-pdf-popup]')) setPdfSelectionPopup(null); }}>
           {/* PDF 框選文字→問 AI popup */}
           {pdfSelectionPopup && (
              <div
                data-pdf-popup="true"
                className="fixed z-[9999] flex flex-col items-center pointer-events-auto"
                style={{ left: pdfSelectionPopup.x, top: pdfSelectionPopup.y, transform: 'translate(-50%, -100%)' }}
              >
                <div className="flex items-center gap-1 bg-white dark:bg-gray-900 rounded-full shadow-xl border border-border px-1 py-1">

                  {/* 問 AI 按鈕 */}
                  <button
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 text-xs font-medium rounded-full hover:bg-orange-100 dark:hover:bg-orange-800/40 active:scale-95 transition-all whitespace-nowrap border border-orange-200 dark:border-orange-700"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => {
                      const text = pdfSelectionPopup.text;
                      setPdfSelectionPopup(null);
                      window.getSelection()?.removeAllRanges();
                      // 開啟截圖問 AI 視窗（文字模式）
                      setEditedPageText(text);
                      setIsOcrScreenshot(false);
                      setIsTextSelectDialog(true);
                      setIsQuizPromptMode(false);
                      setPageTextNextPageAdded(false);
                      setShowPageTextDialog(true);
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    問 AI
                  </button>

                  {/* 複製文字 */}
                  <button
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 text-xs font-medium rounded-full hover:bg-green-100 dark:hover:bg-green-800/40 active:scale-95 transition-all whitespace-nowrap border border-green-200 dark:border-green-700"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => {
                      const text = pdfSelectionPopup.text;
                      navigator.clipboard.writeText(text).then(() => {
                        toast.success('已複製文字！', { duration: 2000 });
                      }).catch(() => {
                        // fallback：建立暫時 textarea 複製
                        const ta = document.createElement('textarea');
                        ta.value = text;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand('copy');
                        document.body.removeChild(ta);
                        toast.success('已複製文字！', { duration: 2000 });
                      });
                      setPdfSelectionPopup(null);
                      window.getSelection()?.removeAllRanges();
                    }}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                    複製
                  </button>

                </div>
                <div className="w-2 h-2 bg-white dark:bg-gray-900 border-b border-r border-border rotate-45 -mt-1" />
              </div>
           )}
            <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
            <PdfViewer
             url={pdfUrl}
            className="flex-1"
            showToolbar={false}
            bookId={bookId}
            splitPageMode={true}
            splitTotalPages={selectedBook?.totalPages}
            externalPage={currentPage}
            onPageChange={(page) => setCurrentPage(page)}
            scale={pdfScale}
            pageAlignment={pdfPageAlignment}
            pageMaxWidth={860}
            watermark={watermarkSettings}
            voucherCode={studentWatermarkCode}
            captureTs={bookCaptureTs}
            onCapture={handleBookCapture}
            allowTextSelection={textSelectMode}
            highlightMode={highlightMode && !textSelectMode}
            highlightColor={highlightColor}
            highlightLineWidth={highlightLineWidth}
            annotationMode={annotationMode}
            penColor={penColor}
            penLineWidth={penLineWidth}
             eraserSize={eraserSize}
             eraserColor={eraserColor}
             highlights={pageHighlights[currentPage] ?? []}
            onHighlightsChange={handleHighlightsChange}
            onUndo={handleUndo}
            isPanMode={isPanMode}
            onPanModeChange={setIsPanMode}
            stickyNoteColor={stickyNoteColor}
            onScaleChange={setPdfScale}
            onCaptureReady={(fn) => { pdfCanvasCaptureFnRef.current = fn; }}
            onViewportCaptureReady={(fn) => { pdfViewportCaptureFnRef.current = fn; }}
            onDrawingCaptureReady={(fn) => { drawingCaptureFnRef.current = fn; }}
            onPdfPageRect={handlePdfPageRect}
            isMaskMode={isMaskMode && isTabVisible('enable_answer_mask')}
            onMaskDrawn={async (rect) => {
              // OCR 框選截圖模式
              if (isOcrMode) {
                setIsOcrMode(false);
                setIsOcrLoading(true);
                setShowPageTextDialog(true);
                setPageTextNextPageAdded(false);
                setEditedPageText('');
                const fullDataUrl = pdfViewportCaptureFnRef.current?.();
                if (!fullDataUrl) { setIsOcrLoading(false); toast.error('截圖失敗，請重試'); return; }
                try {
                  const img = new Image();
                  img.src = fullDataUrl;
                  await new Promise(resolve => { img.onload = resolve; });
                  const cropCanvas = document.createElement('canvas');
                  const cw = Math.round(img.width * rect.width / 100);
                  const ch = Math.round(img.height * rect.height / 100);
                  cropCanvas.width = Math.max(1, cw);
                  cropCanvas.height = Math.max(1, ch);
                  const ctx = cropCanvas.getContext('2d')!;
                  ctx.drawImage(img, Math.round(img.width * rect.x / 100), Math.round(img.height * rect.y / 100), cw, ch, 0, 0, cw, ch);
                  const croppedDataUrl = cropCanvas.toDataURL('image/png');
                  ocrImageMutation.mutate({ imageBase64: croppedDataUrl }, {
                    onSuccess: (data) => { setEditedPageText(data.text); setLastOcrText(data.text); setIsOcrLoading(false); },
                    onError: () => { setIsOcrLoading(false); toast.error('OCR 辨識失敗，請重試'); },
                  });
                } catch { setIsOcrLoading(false); toast.error('截圖處理失敗'); }
                return;
              }
              if (!isTabVisible('enable_answer_mask')) return;
              const newMask = { id: `mask_${Date.now()}_${Math.random().toString(36).slice(2)}`, ...rect };
              const bookIdNum = parseInt(bookId ?? '0');
              const newMasks = [...(pageMasks[currentPage] ?? []), newMask];
              setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
              saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
            }}
            maskOverlay={
              isTabVisible('enable_answer_mask') ? (
                <>
                  {(pageMasks[currentPage] ?? []).map(mask => (
                    <div
                      key={mask.id}
                      style={{
                        position: 'absolute',
                        left: `${mask.x}%`,
                        top: `${mask.y}%`,
                        width: `${mask.width}%`,
                        height: `${mask.height}%`,
                        backgroundColor: revealedMasks.has(mask.id) ? 'transparent' : 'rgba(255,255,255,1)',
                        border: revealedMasks.has(mask.id) ? '2px dotted rgba(120,120,120,0.6)' : '2px dotted rgba(150,150,150,0.7)',
                        borderRadius: '2px',
                        cursor: 'pointer',
                        transition: 'background-color 0.2s',
                        boxSizing: 'border-box',
                        // 永遠 auto：點擊切換揭開/收回
                        pointerEvents: 'auto',
                      }}
                      onClick={() => {
                        setRevealedMasks(prev => {
                          const next = new Set(prev);
                          if (next.has(mask.id)) next.delete(mask.id);
                          else next.add(mask.id);
                          return next;
                        });
                      }}
                      title={revealedMasks.has(mask.id) ? '點擊收回遮住（或按 ✕ 移除）' : '點擊暫時揭開答案'}
                    >
                      {/* 揭開後顯示 ✕ 刪除按鈕 */}
                      {revealedMasks.has(mask.id) && (
                        <button
                          style={{
                            position: 'absolute',
                            top: '-12px',
                            right: '-12px',
                            width: '24px',
                            height: '24px',
                            background: '#6b7280',
                            color: 'white',
                            border: 'none',
                            borderRadius: '50%',
                            fontSize: '14px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            lineHeight: 1,
                            pointerEvents: 'auto',
                            zIndex: 2,
                            boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            const bookIdNum = parseInt(bookId ?? '0');
                            const newMasks = (pageMasks[currentPage] ?? []).filter(m => m.id !== mask.id);
                            setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
                            saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
                          }}
                          title="移除遮罩"
                        >×</button>
                      )}
                      {/* 進入遮罩編輯模式時顯示 ✕ 刪除按鈕 */}
                      {!revealedMasks.has(mask.id) && (isMaskMode || isMaskBoxMode) && (
                      <button
                        style={{
                          position: 'absolute',
                          top: '-10px',
                          right: '-10px',
                          width: '22px',
                          height: '22px',
                          background: '#6b7280',
                          color: 'white',
                          border: 'none',
                          borderRadius: '50%',
                          fontSize: '13px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          lineHeight: 1,
                          pointerEvents: 'auto',
                          zIndex: 1,
                          boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          const bookIdNum = parseInt(bookId ?? '0');
                          const newMasks = (pageMasks[currentPage] ?? []).filter(m => m.id !== mask.id);
                          setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
                          saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
                        }}
                        title="移除遮罩"
                      >×</button>
                      )}
                    </div>
                  ))}
                </>
              ) : undefined
            }
          />
          </React.Suspense>

          {/* 底部浮動「查看筆記」按鈕已移除，改由頂部工具列統一處理 */}

          {/* OCR 四角拖拉選取框 */}
          <OcrSelectionBox
            visible={isOcrMode}
            containerWidth={ocrBoxSize.width}
            containerHeight={ocrBoxSize.height}
            confirmLabel="✓ 完成截圖"
            hasPendingCrop={!!pendingCropDataUrl}
            onNextPage={async (selRect) => {
              // 暫存目前框選的截圖，跳到下一頁讓使用者再框選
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
                setPendingCropDataUrl(croppedDataUrl);
                // 跳到下一頁
                const maxPage = selectedBook?.totalPages ?? 9999;
                const nextPage = Math.min(currentPage + 1, maxPage);
                navigateToPage(nextPage);
                toast.success('第一張已暫存！請在下一頁框選跨頁的內容，再點「✓ OCR 辨識」', { duration: 4000 });
              } catch { toast.error('截圖處理失敗'); }
            }}
            onFullPage={async () => {
              setIsOcrMode(false);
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
                  ctx2.fillStyle = '#ffffff';
                  ctx2.fillRect(0, 0, c2.width, c2.height);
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
                setOcrScreenshotDataUrl(fullDataUrl);
                setLastOcrScreenshotDataUrl(fullDataUrl);
                setBaseOcrScreenshotDataUrl(fullDataUrl); // 保存原始截圖（合併前）
                setMergedExtraPages(0); // 重置合併頁數
                setIsOcrScreenshot(true);
                setShowScreenshotAdvanced(false);
                setEditedPageText('');
                setPageTextNextPageAdded(false);
                setShowPageTextDialog(true);
                if (clipboardCopied) {
                  toast.success('整頁已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
                } else {
                  toast.success('整頁截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
                }
              } catch { toast.error('整頁截圖失敗'); }
            }}
            onConfirm={async (selRect) => {
              setIsOcrMode(false);
              const fullDataUrl = pdfViewportCaptureFnRef.current?.();
              if (!fullDataUrl) { toast.error('截圖失敗，請重試'); return; }
              try {
                const img = new Image();
                img.src = fullDataUrl;
                await new Promise(resolve => { img.onload = resolve; });

                // 找到 PDF canvas 在螢幕上的實際位置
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

                // 1. 嘗試複製圖片到剪貼簿（方便貼到外部 AI）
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

                // 2. 若有暫存的第一張截圖，合併兩張
                let finalDataUrl = croppedDataUrl;
                let finalCanvas = cropCanvas;
                const savedPending = pendingCropRef.current; // 用 ref 確保讀到最新值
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
                  finalCanvas = mergedCanvas;
                  setPendingCropDataUrl(null); // 清除暫存
                  // 重新複製合併後的圖片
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

                // 3. 開啟截圖模式的選 AI 介面（跳過 OCR）
                setOcrScreenshotDataUrl(finalDataUrl);
                setLastOcrScreenshotDataUrl(finalDataUrl); // 保存上次截圖
                setBaseOcrScreenshotDataUrl(finalDataUrl); // 保存原始截圖（合併前）
                setMergedExtraPages(0); // 重置合併頁數
                setIsOcrScreenshot(true);
                setShowScreenshotAdvanced(false);
                setEditedPageText('');
                setPageTextNextPageAdded(false);
                setShowPageTextDialog(true);
                if (savedPending) {
                  toast.success('跨頁內容已合併✨，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
                } else if (clipboardCopied) {
                  toast.success('截圖已複製到剪貼簿 ✂️，選擇 AI 後直接貼上圖片提問！', { duration: 3000 });
                } else {
                  toast.success('截圖完成！選擇 AI 後手動貼上圖片提問', { duration: 3000 });
                }
              } catch { toast.error('截圖處理失敗'); }
            }}
            onCancel={() => { setIsOcrMode(false); setPendingCropDataUrl(null); }}
          />

          {/* 遮答案四角拖拉選取框：直接覆蓋在 PDF canvas 上，座標天然對齊 */}
          {/* pdfCanvasRectVersion 用於觸發重新讀取 pdfCanvasInAreaRectRef */}
          <OcrSelectionBox
            visible={isMaskBoxMode && isTabVisible('enable_answer_mask')}
            containerWidth={pdfCanvasInAreaRectRef.current?.width ?? ocrBoxSize.width}
            containerHeight={pdfCanvasInAreaRectRef.current?.height ?? ocrBoxSize.height}
            offsetLeft={pdfCanvasInAreaRectRef.current?.left ?? 0}
            offsetTop={pdfCanvasInAreaRectRef.current?.top ?? 0}
            key={pdfCanvasRectVersion}
            maskMode
            onConfirm={(selRect) => {
              setIsMaskBoxMode(false);
              if (!isTabVisible('enable_answer_mask')) return;
              // selRect 已經是相對於 PDF canvas 的百分比，直接儲存
              const newMask = { id: `mask_${Date.now()}_${Math.random().toString(36).slice(2)}`, ...selRect };
              const bookIdNum = parseInt(bookId ?? '0');
              const newMasks = [...(pageMasks[currentPage] ?? []), newMask];
              setPageMasks(prev => ({ ...prev, [currentPage]: newMasks }));
              saveMaskMutation.mutate({ bookId: bookIdNum, page: currentPage, masks: newMasks });
            }}
            onCancel={() => setIsMaskBoxMode(false)}
          />
        </div>
      </div>

      {/* PDF 圖片筆記浮動視窗畫板（僅 iPad 端使用，電腦端改用全域 FloatingNotepad） */}
      {pdfDrawingOpen && isTouchDevice && (
        <div
          className="fixed flex flex-col shadow-2xl border border-border rounded-lg overflow-hidden bg-background"
          style={{ left: noteWinPos.x, top: noteWinPos.y, width: noteWinSize.w, height: noteWinSize.h, minWidth: 400, minHeight: 400, maxHeight: 'calc(100vh - ' + noteWinPos.y + 'px - 10px)', zIndex: noteLayerZ }}
        >
          {/* 浮動視窗標題列（拖曳手柄） */}
          <div
            className="flex items-center gap-2 px-3 py-2 bg-muted/60 border-b border-border cursor-move select-none flex-shrink-0"
            onMouseDown={(e) => {
              noteWinDragRef.current = { startX: e.clientX, startY: e.clientY, origX: noteWinPos.x, origY: noteWinPos.y };
              const onMove = (ev: MouseEvent) => {
                if (!noteWinDragRef.current) return;
                const dx = ev.clientX - noteWinDragRef.current.startX;
                const dy = ev.clientY - noteWinDragRef.current.startY;
                const newX = noteWinDragRef.current.origX + dx;
                const newY = noteWinDragRef.current.origY + dy;
                // 限制不能拖出視窗外
                const clampedX = Math.max(0, Math.min(window.innerWidth - noteWinSize.w, newX));
                const clampedY = Math.max(0, Math.min(window.innerHeight - 60, newY));
                setNoteWinPos({ x: clampedX, y: clampedY });
              };
              const onUp = () => { noteWinDragRef.current = null; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); document.body.style.userSelect = ''; };
              document.body.style.userSelect = 'none';
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
            }}
            onTouchStart={(e) => {
              // iPad 觸控拖曳：只在標題列上處理，不 stopPropagation 避免干擾畫板 pointer capture
              const touch = e.touches[0];
              noteWinDragRef.current = { startX: touch.clientX, startY: touch.clientY, origX: noteWinPos.x, origY: noteWinPos.y };
              const onTouchMove = (ev: TouchEvent) => {
                ev.preventDefault(); // 阻止頁面滾動
                ev.stopPropagation();
                if (!noteWinDragRef.current) return;
                const t = ev.touches[0];
                const dx = t.clientX - noteWinDragRef.current.startX;
                const dy = t.clientY - noteWinDragRef.current.startY;
                const newX = noteWinDragRef.current.origX + dx;
                const newY = noteWinDragRef.current.origY + dy;
                const clampedX = Math.max(0, Math.min(window.innerWidth - noteWinSize.w, newX));
                const clampedY = Math.max(0, Math.min(window.innerHeight - 60, newY));
                setNoteWinPos({ x: clampedX, y: clampedY });
              };
              const onTouchEnd = () => {
                noteWinDragRef.current = null;
                document.removeEventListener('touchmove', onTouchMove);
                document.removeEventListener('touchend', onTouchEnd);
              };
              document.addEventListener('touchmove', onTouchMove, { passive: false });
              document.addEventListener('touchend', onTouchEnd);
            }}
          >
            <span className="text-xs font-semibold text-foreground">✏️ 筆記畫板 — 第 {pdfDrawingPage} 頁</span>
            <div className="ml-auto flex items-center gap-1">
              {/* 置前/置後按鈕 */}
              <button
                className={`text-xs px-2 py-0.5 rounded transition-colors ${
                  noteLayer === 'front' ? 'bg-blue-600 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                }`}
                title={noteLayer === 'front' ? '已置前（點擊恢復預設）' : '置前（顯示在影片視窗上方）'}
                onClick={() => setNoteLayer(v => v === 'front' ? 'base' : 'front')}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); setNoteLayer(v => v === 'front' ? 'base' : 'front'); }}
              >置前</button>
              <button
                className={`text-xs px-2 py-0.5 rounded transition-colors ${
                  noteLayer === 'back' ? 'bg-zinc-500 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                }`}
                title={noteLayer === 'back' ? '已置後（點擊恢復預設）' : '置後（顯示在影片視窗下方）'}
                onClick={() => setNoteLayer(v => v === 'back' ? 'base' : 'back')}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); setNoteLayer(v => v === 'back' ? 'base' : 'back'); }}
              >置後</button>
              {!isTouchDevice && (
              <button
                className="text-xs px-2 py-0.5 rounded hover:bg-muted text-muted-foreground"
                title="預設大小"
                onClick={() => { const maxH = Math.max(400, window.innerHeight - noteWinPos.y - 10); setNoteWinSize({ w: 620, h: Math.min(880, maxH) }); }}
              >↺ 預設大小</button>
              )}
              <button
                className="w-9 h-9 flex items-center justify-center rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                style={{ touchAction: 'manipulation' }}
                title="關閉"
                onClick={() => { if (pdfDrawingSavedRef.current) { handlePdfDrawingClose(); } else { setShowDrawingCloseConfirm(true); } }}
                onTouchEnd={(e) => { e.preventDefault(); e.stopPropagation(); if (pdfDrawingSavedRef.current) { handlePdfDrawingClose(); } else { setShowDrawingCloseConfirm(true); } }}
              >×</button>
            </div>
          </div>
          {/* 右下角大小拖曳 */}
          <div
            className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-10"
            style={{ background: 'transparent' }}
            onMouseDown={(e) => {
              e.stopPropagation();
              noteWinResizeRef.current = { startX: e.clientX, startY: e.clientY, origW: noteWinSize.w, origH: noteWinSize.h };
              const onMove = (ev: MouseEvent) => {
                if (!noteWinResizeRef.current) return;
                const dw = ev.clientX - noteWinResizeRef.current.startX;
                const dh = ev.clientY - noteWinResizeRef.current.startY;
                const newW = Math.max(400, noteWinResizeRef.current.origW + dw);
                const newH = Math.max(400, Math.min(window.innerHeight - noteWinPos.y - 10, noteWinResizeRef.current.origH + dh));
                setNoteWinSize({ w: newW, h: newH });
              };
              const onUp = () => { noteWinResizeRef.current = null; document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); document.body.style.userSelect = ''; };
              document.body.style.userSelect = 'none';
              document.addEventListener('mousemove', onMove);
              document.addEventListener('mouseup', onUp);
            }}
          />
          <div className="flex-1 flex flex-col" style={{ minHeight: 0, overflow: 'hidden' }}>
           <React.Suspense fallback={<div className="flex-1 flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>}>
           <DrawingCanvas
             key={pdfDrawingKey}
             saveTriggerRef={drawingSaveTriggerRef}
            backgroundImage={pdfDrawingBg ?? undefined}
            backgroundFit="contain"
            initialPagesJson={pdfDrawingJson}
            initialScreenshot={pdfDrawingInitialScreenshot ?? undefined}
            appendScreenshot={pdfDrawingAppendScreenshot}
            noteMode={true}
            submitLabel="完成並關閉"
            saveLabel="儲存筆記"
            isSaving={savePdfImageNoteMutation.isPending}
            onSave={(imageDataUrl, pagesJson) => handlePdfDrawingSave(imageDataUrl, pagesJson)}
            onSubmit={(imageDataUrl, pagesJson) => {
              // 先儲存，等 mutation 完成再關閉（避免元件被卸載導致中斷）
              if (!bookId) { handlePdfDrawingClose(); return; }
              savePdfImageNoteMutation.mutate(
                {
                  bookId,
                  pageNumber: pdfDrawingPage,
                  imageDataUrl,
                  drawingJson: pagesJson,
                  overwriteId: pdfDrawingNoteId ?? undefined,
                  chapterName: selectedChapterTitle ?? undefined,
                  ...(pdfDrawingBg
                    ? pdfDrawingBg.startsWith('data:')
                      ? { backgroundImageDataUrl: pdfDrawingBg }
                      : { backgroundImageUrl: pdfDrawingBg }
                    : {}),
                },
                { onSettled: () => handlePdfDrawingClose() }
              );
              setPdfDrawingJson(pagesJson);
            }}
            onCancel={handlePdfDrawingClose}
            onPasteOcr={(base64, onResult) => {
              // 貼上截圖選擇 OCR：辨識文字带插入畫板（不是問答框）
              ocrImageMutation.mutate(
                { imageBase64: base64, bookTitle: selectedBook?.title },
                { onSuccess: (data) => { if (data.text) onResult(data.text); } }
              );
            }}
            onNewNote={handlePdfDrawingNewNote}
            onDeleteNote={pdfDrawingNoteId ? () => {
              deletePdfImageNoteMutation.mutate(
                { id: pdfDrawingNoteId },
                { onSettled: () => handlePdfDrawingClose() }
              );
            } : undefined}
             onLoadBackground={() => {
               // 重新截取當前 PDF 頁面作為背景
               // 策略：若縮放不是 100%，先重置縮放，再透過 captureTs 觸發（等待 onRenderSuccess）
               // 若已是 100%，直接觸發截圖
               setPendingDrawingCapture(true);
               const scaleWas = pdfScale;
               const needScaleReset = Math.round(scaleWas * 100) !== 100;
               if (needScaleReset) {
                 // 縮放重置後，PdfViewer 會重新渲染，onRenderSuccess 會觸發 pendingCapture
                 pendingScaleRestoreRef.current = null; // 不需要還原（載入背景後不用還原縮放）
                 setPdfScale(1.0);
                 // 給 React 一個 tick 更新 scale prop，再觸發截圖（PdfViewer 的 pendingCaptureRef 會等 onRenderSuccess）
                 setTimeout(() => setBookCaptureTs(Date.now()), 50);
               } else {
                 // 已是 100%，直接截圖
                 setBookCaptureTs(Date.now());
               }
             }}
           />
           </React.Suspense>
           </div>
        </div>
      )}

      {/* 筆記畫板關閉確認對話框（僅 iPad 端） */}
      {showDrawingCloseConfirm && isTouchDevice && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40" onClick={() => setShowDrawingCloseConfirm(false)}>
          <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-xl p-5 flex flex-col gap-3 min-w-[260px] max-w-[320px]" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-semibold text-center">離開前要儲存嗎？</p>
            <p className="text-xs text-muted-foreground text-center">未儲存的筆記將會遺失</p>
            <div className="flex gap-2 mt-1">
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg bg-blue-500 hover:bg-blue-600 text-white transition-colors"
                onClick={() => {
                  setShowDrawingCloseConfirm(false);
                  if (drawingSaveTriggerRef.current) {
                    drawingSaveTriggerRef.current();
                  }
                  handlePdfDrawingClose();
                }}
              >
                💾 儲存離開
              </button>
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                onClick={() => { setShowDrawingCloseConfirm(false); handlePdfDrawingClose(); }}
              >
                不儲存離開
              </button>
            </div>
            <button className="text-xs text-muted-foreground hover:underline text-center" onClick={() => setShowDrawingCloseConfirm(false)}>取消</button>
          </div>
        </div>
      )}

      {/* 右側面板（知識點 / AI 問答）：showLessonPoints 關閉時完全不顯示；pasteNote 模式例外 */}
      {!isPdfFullscreen && ((showChat && isQuickBtnVisible('showLessonPoints', false)) || (showAiNoteTools && rightPanelMode === 'pasteNote')) && (
        <>
          <div className="border-l border-border flex flex-col bg-background" style={{
              flex: rightPanelMode === 'pasteNote' ? 1 : chatFlex,
              minWidth: 0,
              minHeight: 0,
              display: (rightPanelMode === 'pasteNote' && pasteNoteSplitView === 'pdf') ? 'none' : undefined,
            }}>
            {/* 面板標頭：tab 切換 */}
            <div className="px-3 py-2 border-b border-border bg-muted/30 flex-shrink-0">
              <div className="flex items-center gap-1">
                {/* 0:1 模式：返回按鈕放在左側 */}
                {splitRatio === '0:1' && (
                  <button
                    onClick={() => setSplitRatio('1:1')}
                    className="text-[10px] px-2 py-0.5 rounded-lg bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors flex items-center gap-0.5 flex-shrink-0"
                    title="切回左右對照模式"
                  >◄ 返回</button>
                )}
                {/* tab 切換 */}
                {/* 📚 知識點 tab 暫時隱藏 */}
                {aiChatPanelEnabled && (
                  <button
                    className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${
                      rightPanelMode === 'chat' ? 'bg-primary text-white' : 'text-muted-foreground hover:bg-muted'
                    }`}
                    onClick={() => setRightPanelMode('chat')}
                  >🤖 AI 問答</button>
                )}
                {false && <button
                  className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    rightPanelMode === 'pasteNote' ? 'bg-emerald-500 text-white' : 'text-muted-foreground hover:bg-muted'
                  }`}
                  onClick={() => {
                    setRightPanelMode('pasteNote');
                    if (pasteNoteSplitView === 'pdf') {
                      setPasteNoteSplitView(isTouchDevice ? 'notes' : 'split');
                    }
                      if (pasteNoteCards.length === 0) {
                      setPasteNoteCards([{ id: Date.now().toString(), title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
                    }
                  }}
                >📝 貼回筆記</button>}
                {false && selectedChapterTitle && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-primary/10 text-primary rounded-full truncate max-w-[80px] ml-1" title={selectedChapterTitle}>{selectedChapterTitle}</span>
                )}
                <div className="ml-auto flex items-center gap-1">
                  {rightPanelMode === 'chat' && (
                    <>
                      <button onClick={() => handleFontSizeChange(-1)} disabled={localFontSize <= 12} className="text-[10px] px-1 py-0.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground hover:text-foreground" title="縮小字體">A-</button>
                      <span className="text-[10px] text-muted-foreground w-4 text-center">{localFontSize}</span>
                      <button onClick={() => handleFontSizeChange(1)} disabled={localFontSize >= 18} className="text-[10px] px-1 py-0.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground hover:text-foreground" title="放大字體">A+</button>
                      {chatMessages.length > 0 && (
                        <button className="text-[10px] text-muted-foreground hover:text-destructive ml-1" onClick={() => { setChatMessages([]); setChatSessionId(undefined); }}>清空</button>
                      )}
                    </>
                  )}
                  <button
                    className="text-[10px] text-muted-foreground hover:text-foreground ml-1"
                    onClick={() => {
                      if (rightPanelMode === 'pasteNote') {
                        setRightPanelMode('knowledge');
                      } else {
                        setShowChat(false);
                        localStorage.setItem('ibrain_show_chat_panel', 'false');
                      }
                    }}
                    title="關閉面板"
                  >✕</button>
                </div>
              </div>
              {rightPanelMode === 'chat' && !selectedChapterTitle && (
                <p className="text-[10px] text-muted-foreground mt-1">點擊左側章節可限定提問範圍</p>
              )}
            </div>

            {/* 知識點模式 */}
            {rightPanelMode === 'knowledge' && (
              <div className="flex-1 overflow-y-auto">
                <LessonPointsTab
                  bookId={bookId}
                  chapterId={selectedChapterId ?? undefined}
                  subjectName={(selectedBook as any)?.title}
                  onAskAI={(q) => {
                    if (aiChatPanelEnabled) {
                      setRightPanelMode('chat');
                      setChatInput(q);
                      setTimeout(() => {
                        if (!q.trim() || isAskingRef.current) return;
                        isAskingRef.current = true;
                        setChatMessages(prev => [...prev,
                          { role: 'user', content: q, createdAt: Date.now() },
                          { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                        ]);
                        setChatInput('');
                        setIsAsking(true);
                        const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                        splitAskMutation.mutate({ bookId, question: q, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage });
                      }, 100);
                    }
                  }}
                />
              </div>
            )}

            {/* AI 問答模式 */}
            {rightPanelMode === 'chat' && (
            <>
            {/* 訊息區 */}
            <div className="flex-1 overflow-y-auto p-3 space-y-3" style={{ fontSize: `${localFontSize}px` }}>
              {chatMessages.length === 0 && (
                <div className="py-4 text-muted-foreground">
                  <div className="text-center mb-4">
                    <Bot className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-xs">邊看 PDF 邊問 AI</p>
                    <p className="text-[10px] mt-1 text-muted-foreground/70">可複製文字、貼上圖片後提問</p>
                  </div>
                  {/* 智能問答：預生推薦問題（受書本設定開關控制） */}
                  {isQuickBtnVisible('showSuggestedQuestions', false) && suggestedQuestions && suggestedQuestions.length > 0 && (
                    <div className="px-1">
                      <p className="text-[10px] text-muted-foreground/60 mb-2 text-center">✨ 智能推薦問題</p>
                      <div className="flex flex-col gap-2">
                        {suggestedQuestions.slice(0, 4).map((q: any, i: number) => {
                          const qText = typeof q === 'string' ? q : (q.question ?? '');
                          return (
                            <button
                              key={i}
                              className="text-left text-xs px-3 py-2 rounded-xl bg-primary/8 hover:bg-primary/15 text-foreground border border-primary/15 transition-colors leading-relaxed"
                              onClick={() => {
                                setChatInput(qText);
                                setTimeout(() => {
                                  // 直接發送
                                  const q2 = qText.trim();
                                  if (!q2 || isAskingRef.current) return;
                                  isAskingRef.current = true;
                                  setChatMessages(prev => [...prev,
                                    { role: 'user', content: q2, createdAt: Date.now() },
                                    { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                                  ]);
                                  setChatInput('');
                                  setIsAsking(true);
                                  const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                                  splitAskMutation.mutate({ bookId, question: q2, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage });
                                }, 0);
                              }}
                            >
                              {qText}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        className="mt-3 w-full text-[10px] text-muted-foreground/60 hover:text-primary transition-colors flex items-center justify-center gap-1"
                        onClick={() => refetchSuggestions()}
                      >
                        ↻ 換一批問題
                      </button>
                    </div>
                  )}
                </div>
              )}
              {chatMessages.map((msg, idx) => (
                <div key={idx} className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  {msg.role === 'assistant' && <Bot className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />}
                  <div className="flex flex-col gap-1 max-w-[85%]">
                    <div className={`rounded-2xl px-3 py-2 leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-primary text-white rounded-br-sm'
                        : 'bg-muted text-foreground rounded-bl-sm'
                    }`}>
                      {msg.content === '__loading__'
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : msg.role === 'assistant'
                          ? (() => {
                              // 簡答/詳解切換：計算简答（前 3 行或 200 字）
                              const lines = msg.content.split('\n');
                              const shortLines = lines.slice(0, 3);
                              const shortText = shortLines.join('\n');
                              const isLong = msg.content.length > 200 || lines.length > 3;
                              const isExpanded = expandedMsgs.has(idx);
                              return (
                                <>
                                  <Streamdown>{isLong && !isExpanded ? shortText + '...' : msg.content}</Streamdown>
                                  {isLong && (
                                    <button
                                      className="mt-1 text-[10px] text-primary hover:underline flex items-center gap-0.5"
                                      onClick={() => setExpandedMsgs(prev => {
                                        const next = new Set(prev);
                                        if (next.has(idx)) next.delete(idx); else next.add(idx);
                                        return next;
                                      })}
                                    >
                                      {isExpanded ? '▲ 收起詳解' : '▼ 展開詳解'}
                                    </button>
                                  )}
                                </>
                              );
                            })()
                          : <>
                              {msg.imageUrls && msg.imageUrls.length > 0 && (
                                <div className="flex gap-1 mb-1 flex-wrap">
                                  {msg.imageUrls.map((url, i) => (
                                    <img key={i} src={url} alt="" className="h-16 rounded-lg object-contain border border-white/20" />
                                  ))}
                                </div>
                              )}
                              <Streamdown>{msg.content}</Streamdown>
                            </>
                      }
                    </div>
                    {msg.role === 'assistant' && msg.content !== '__loading__' && (
                      <button
                        className={`self-start flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                          savedBookMsgIds.has(idx)
                            ? 'border-primary/30 text-primary bg-primary/5 cursor-default'
                            : 'border-border text-muted-foreground hover:text-primary hover:border-primary/50'
                        }`}
                        disabled={savedBookMsgIds.has(idx) || saveBookNoteMutation.isPending}
                        onClick={() => {
                          const question = idx > 0 ? chatMessages[idx - 1]?.content : undefined;
                          saveBookNoteMutation.mutate({
                            bookId,
                            chapterId: selectedChapterId ?? null,
                            title: question?.slice(0, 30) ?? '智能書本筆記',
                            question: question,
                            content: msg.content,
                            folderName: '智能書本',
                            _msgIdx: idx,
                          } as any);
                        }}
                      >
                        {savedBookMsgIds.has(idx) ? '✓ 已收藏' : '+ 收藏到筆記'}
                      </button>
                    )}
                    {/* 考題卡片（「這頁有考題嗎？」） */}
                    {msg.role === 'assistant' && msg.quizData && (
                      <div className="mt-1 w-full">
                        {/* 等待選擇出題數：顯示 3/5/10 選項 */}
                        {msg.quizData.pendingLimit ? (
                          <div className="p-3 border border-border rounded-xl bg-card space-y-2">
                            <p className="text-sm font-medium">
                              共 {msg.quizData.totalCount} 道相關考題
                              {msg.quizData.sessionTitle ? `（${msg.quizData.sessionTitle}）` : ''}
                              ，要出幾題？
                            </p>
                            <div className="flex gap-2">
                              {[3, 5, 10].filter(n => n <= msg.quizData!.totalCount).map(n => (
                                <button
                                  key={n}
                                  onClick={() => handleSelectQuizLimit(idx, n)}
                                  className="flex-1 py-2 rounded-lg text-sm font-medium border border-primary text-primary hover:bg-primary/10"
                                >
                                  {n} 題
                                </button>
                              ))}
                              {/* 如果題數少於 3，直接顯示全部 */}
                              {msg.quizData.totalCount < 3 && (
                                <button
                                  onClick={() => handleSelectQuizLimit(idx, msg.quizData!.totalCount)}
                                  className="flex-1 py-2 rounded-lg text-sm font-medium border border-primary text-primary hover:bg-primary/10"
                                >
                                  全部 {msg.quizData.totalCount} 題
                                </button>
                              )}
                            </div>
                          </div>
                        ) : msg.quizData.questions.length === 0 ? (
                          <div className="text-xs px-1 space-y-2">
                            <p className="text-muted-foreground">{msg.content}</p>
                            {msg.quizData.examPoints && msg.quizData.examPoints.length > 0 && (
                              <div className="mt-2 space-y-1.5">
                                {msg.quizData.examPoints.map((pt, idx) => (
                                  <div key={idx} className="flex gap-2 items-start bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                                    <span className="shrink-0 w-5 h-5 rounded-full bg-amber-400 text-white text-[10px] font-bold flex items-center justify-center mt-0.5">{idx + 1}</span>
                                    <div>
                                      <p className="font-semibold text-amber-800 dark:text-amber-300">{pt.title}</p>
                                      <p className="text-muted-foreground text-[11px] mt-0.5">{pt.description}</p>
                                    </div>
                                  </div>
                                ))}
                                <p className="text-[11px] text-muted-foreground pt-1">💡 以上為 AI 根據章節內容推測的可能考點，供複習參考。</p>
                              </div>
                            )}
                          </div>
                        ) : (
                          <QuizCardGroup
                            questions={msg.quizData.questions}
                            solveBookId={msg.quizData.solveBookId}
                            solveBookTitle={msg.quizData.solveBookTitle}
                            sessionTitle={msg.quizData.sessionTitle}
                            matchMethod={msg.quizData.matchMethod}
                            bookId={bookId}
                            chapterId={selectedChapterId ?? undefined}
                            onViewInSolveTab={(sessionId, solveBookId, questionId) => { onSwitchToSolveTab?.(sessionId, solveBookId, questionId); }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* 快捷按鈕 */}
            <div className="px-3 pt-2 pb-1 flex gap-1.5 flex-wrap flex-shrink-0">
              {[
                { label: '整理這頁重點', q: `請幫我整理第 ${currentPage} 頁的重點內容`, quickType: 'summary', configKey: 'showSummary', defaultOn: false },
                { label: '用例子解釋', q: `請用實際案例解釋第 ${currentPage} 頁的內容`, quickType: 'example', configKey: 'showExample', defaultOn: false },
              ].filter(({ configKey, defaultOn }) => isQuickBtnVisible(configKey, defaultOn)).map(({ label, q, quickType }) => (
                <button
                  key={label}
                  className="text-xs px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors disabled:opacity-40 whitespace-nowrap font-medium"
                  disabled={isAsking}
                  onClick={async () => {
                    setChatInput("");
                    const displayContent = q;
                    setChatMessages(prev => [...prev,
                      { role: 'user', content: displayContent, createdAt: Date.now() },
                      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                    ]);
                    setIsAsking(true);
                    const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                    // 靜默預擷取前後頁快取（不顯示結果，就存資料庫）
                    const pagesToPrefetch = [currentPage - 1, currentPage, currentPage + 1].filter(p => p > 0);
                    pagesToPrefetch.forEach(p => {
                      getPageFullTextMutation.mutate({ bookId, page: p });
                    });
                    // 如果是「整理這頁重點」，同時從預生成 lessonPoints 讀取考點
                    if (quickType === 'summary' && selectedChapterId) {
                      try {
                        const lpResult = await utils.smartBookAdmin.getChapterLessonPoints.fetch({ chapterId: selectedChapterId });
                        if (lpResult.total > 0) {
                          // 將考點附加到問題內容中，讓 AI 可以參考
                          const examHints = lpResult.points.map((p, i) => `${i + 1}. ${p.explanation}${p.hint ? `（提示：${p.hint}）` : ''}`).join('\n');
                          const enhancedQ = `${q}\n\n【本章預生成考點供參考】\n${examHints}`;
                          splitAskMutation.mutate({ bookId, question: enhancedQ, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType });
                          return;
                        }
                      } catch { /* 讀取失敗不影響主要功能 */ }
                    }
                    splitAskMutation.mutate({ bookId, question: displayContent, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType });
                  }}
                >{label}</button>
              ))}
              {/* 整理整章重點按鈕（只在 enable_chapter_summary_btn 開啟時顯示） */}
              {isTabVisible('enable_chapter_summary_btn') && selectedChapterId && (
                <button
                  className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                    isChapterSummaryOpen
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-300'
                  }`}
                  disabled={isLoadingChapterSummary}
                  onClick={async () => {
                    if (isChapterSummaryOpen) {
                      setIsChapterSummaryOpen(false);
                      return;
                    }
                    setIsLoadingChapterSummary(true);
                    try {
                      const history = chatMessages.filter(m => m.content !== '__loading__').slice(-4).map(m => ({ role: m.role, content: m.content }));
                      const q = `請幫我整理這一章節的所有重點，包含重要概念、公式、定義和考試重點，請用清晰的標題和条列方式呈現`;
                      setChatMessages(prev => [...prev,
                        { role: 'user', content: q, createdAt: Date.now() },
                        { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                      ]);
                      setIsAsking(true);
                      splitAskMutation.mutate({ bookId, question: q, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType: 'chapter_summary' });
                    } finally {
                      setIsLoadingChapterSummary(false);
                    }
                  }}
                >
                  {isLoadingChapterSummary ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📝 '}
                  整理整章重點
                </button>
              )}

              {/* 本章有考題？按鈕 */}
              {isQuickBtnVisible('showChapterQuiz', false) && (
              <button
                className="text-xs px-2.5 py-1 rounded-lg bg-purple-100 text-purple-700 hover:bg-purple-200 transition-colors disabled:opacity-40 whitespace-nowrap font-medium border border-purple-200"
                disabled={isAsking || isLoadingQuiz || isLoadingChapterQuiz}
                onClick={() => selectedChapterId ? handleFetchBookChapterQuiz() : handleFetchPageQuiz('chapter')}
              >
                {isLoadingChapterQuiz ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📖 '}
                本章有考題？
              </button>
              )}
              {/* 📝 解析第＿題按鈕 */}
              {isQuickBtnVisible('showSolveQuestion', false) && (
              <button
                className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                  isSolveQuestionOpen
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'bg-orange-50 text-orange-700 hover:bg-orange-100 border-orange-200'
                }`}
                disabled={isAsking || isSolvingQuestion}
                onClick={() => {
                  setIsSolveQuestionOpen(v => !v);
                  if (isKeywordSearchOpen) setIsKeywordSearchOpen(false);
                  setSolveQuestionNumber('');
                }}
              >
                {isSolvingQuestion ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '📝 '}
                解析第＿題
              </button>
              )}
              {/* 🔍 關鍵字找考題按鈕 */}
              {isQuickBtnVisible('showKeywordSearch', false) && (
              <button
                className={`text-xs px-2.5 py-1 rounded-lg transition-colors disabled:opacity-40 whitespace-nowrap font-medium border ${
                  isKeywordSearchOpen
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-teal-50 text-teal-700 hover:bg-teal-100 border-teal-200'
                }`}
                disabled={isAsking || isLoadingKeywordQuiz}
                onClick={() => {
                  setIsKeywordSearchOpen(v => !v);
                  if (!isKeywordSearchOpen) setTimeout(() => keywordInputRef.current?.focus(), 100);
                }}
              >
                {isLoadingKeywordQuiz ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : '🔍 '}
                關鍵字找考題
              </button>
              )}
              {/* 自訂快捷按鈕 */}
              {customQuickButtons.map((btn: any) => (
                <button
                  key={btn.id}
                  className="text-xs px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors disabled:opacity-40 whitespace-nowrap font-medium border border-indigo-200"
                  disabled={isAsking}
                  onClick={() => handleCustomBtnClick(btn)}
                >{btn.label}</button>
              ))}
            </div>
            {/* 解析第＿題數字鍵盤 */}
            {isSolveQuestionOpen && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-2.5 space-y-2">
                  <div className="text-xs text-orange-700 font-medium">📝 解析第幾題？請輸入題號</div>
                  {/* 顯示目前輸入的題號 */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 text-center text-2xl font-bold text-orange-700 bg-white rounded-lg border border-orange-200 py-2 min-h-[44px]">
                      {solveQuestionNumber || <span className="text-orange-300 text-base">---</span>}
                    </div>
                    <button
                      className="text-xs text-muted-foreground hover:text-destructive px-2 py-1"
                      onClick={() => setSolveQuestionNumber(prev => prev.slice(0, -1))}
                    >← 刪除</button>
                  </div>
                  {/* 數字鍵盤 */}
                  <div className="grid grid-cols-3 gap-1">
                    {['1','2','3','4','5','6','7','8','9','empty','0','del'].map((num, idx) => (
                      num === 'empty' ? (
                        <div key={`numpad-empty`} />
                      ) : num === 'del' ? (
                        <button
                          key={`numpad-del`}
                          className="py-1.5 rounded-lg bg-orange-100 text-orange-700 text-xs font-medium hover:bg-orange-200 transition-colors"
                          onClick={() => setSolveQuestionNumber(prev => prev.slice(0, -1))}
                        >←</button>
                      ) : (
                        <button
                          key={`numpad-${num}`}
                          className="py-1.5 rounded-lg bg-white border border-orange-200 text-orange-800 font-bold text-sm hover:bg-orange-50 transition-colors"
                          onClick={() => setSolveQuestionNumber(prev => prev.length < 3 ? prev + num : prev)}
                        >{num}</button>
                      )
                    ))}
                  </div>
                  {/* 確認按鈕 */}
                  <button
                    className="w-full py-2 rounded-lg bg-orange-500 text-white font-medium text-sm hover:bg-orange-600 transition-colors disabled:opacity-40"
                    disabled={!solveQuestionNumber || isSolvingQuestion || isAsking}
                    onClick={() => {
                      if (!solveQuestionNumber) return;
                      const qNum = parseInt(solveQuestionNumber, 10);
                      const userMsg = `請幫我解析第 ${qNum} 題`;
                      setIsSolveQuestionOpen(false);
                      setSolveQuestionNumber('');
                      setChatMessages(prev => [...prev,
                        { role: 'user', content: userMsg, createdAt: Date.now() },
                        { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                      ]);
                      setIsAsking(true);
                      setIsSolvingQuestion(true);
                      const history = chatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                      splitAskMutation.mutate(
                        { bookId, question: userMsg, sessionId: chatSessionId, history, chapterId: selectedChapterId, currentPage, quickType: 'solve_question' },
                        { onSettled: () => setIsSolvingQuestion(false) }
                      );
                    }}
                  >
                    {isSolvingQuestion ? <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> : null}
                    解析第 {solveQuestionNumber || '?'} 題
                  </button>
                </div>
              </div>
            )}
            {/* 關鍵字搜尋輸入框 */}
            {isKeywordSearchOpen && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-2.5 space-y-2">
                  <div className="text-xs text-teal-700 font-medium">🔍 關鍵字找考題（支援貼上截圖）</div>
                  {/* 截圖預覽 */}
                  {keywordImage && (
                    <div className="flex items-center gap-2">
                      <img src={keywordImage} alt="截圖" className="h-12 rounded-lg object-contain border border-teal-200" />
                      {isExtractingKeywords && (
                        <span className="text-xs text-teal-600 flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> AI 提取關鍵字中…
                        </span>
                      )}
                      <button
                        className="text-xs text-muted-foreground hover:text-destructive"
                        onClick={() => { setKeywordImage(null); }}
                      >× 移除</button>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      ref={keywordInputRef}
                      type="text"
                      className="flex-1 text-xs rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-400/30"
                      placeholder="輸入關鍵字（用逗號分隔）或貼上截圖..."
                      value={keywordInput}
                      onChange={e => setKeywordInput(e.target.value)}
                      onPaste={handleKeywordImagePaste}
                      onKeyDown={e => { if (e.key === 'Enter') handleKeywordSearch(); }}
                      disabled={isExtractingKeywords}
                    />
                    <button
                      className="px-3 py-1.5 bg-teal-600 text-white rounded-lg text-xs font-medium hover:bg-teal-700 disabled:opacity-50 whitespace-nowrap"
                      onClick={handleKeywordSearch}
                      disabled={isExtractingKeywords || !keywordInput.trim()}
                    >搜尋</button>
                    <button
                      className="px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => { setIsKeywordSearchOpen(false); setKeywordInput(''); setKeywordImage(null); }}
                    >關閉</button>
                  </div>
                  <div className="text-[10px] text-teal-500">提示：可直接貼上截圖，AI 自動提取關鍵字</div>
                </div>
              </div>
            )}
            {/* ABCD 互動對話框 */}
            {abcdDialogBtn && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-indigo-700 font-medium">{abcdDialogBtn.abcdLabel || '請選擇正確答案並輸入題號'}</div>
                    <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setAbcdDialogBtn(null)}>關閉</button>
                  </div>
                  {/* 題號輸入 */}
                  <div>
                    <div className="text-xs text-indigo-600 mb-1">第幾題？</div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 text-center text-2xl font-bold text-indigo-700 bg-white rounded-lg border border-indigo-200 py-2 min-h-[44px]">
                        {abcdQuestionNum || <span className="text-indigo-300 text-base">---</span>}
                      </div>
                      <button className="text-xs text-muted-foreground hover:text-destructive px-2 py-1" onClick={() => setAbcdQuestionNum('')}>清除</button>
                    </div>
                    <div className="grid grid-cols-5 gap-1 mt-1">
                      {['1','2','3','4','5','6','7','8','9','0'].map(n => (
                        <button key={n} className="py-2 rounded-lg bg-white border border-indigo-200 text-sm font-medium text-indigo-700 hover:bg-indigo-100 active:bg-indigo-200"
                          onClick={() => setAbcdQuestionNum(prev => prev.length < 3 ? prev + n : prev)}>{n}</button>
                      ))}
                    </div>
                  </div>
                  {/* ABCD 選項 */}
                  <div>
                    <div className="text-xs text-indigo-600 mb-1">正確答案？</div>
                    <div className="flex gap-2">
                      {['A','B','C','D'].map(opt => (
                        <button key={opt}
                          className={`flex-1 py-2 rounded-lg text-sm font-bold border transition-colors ${
                            abcdAnswer === opt
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                          }`}
                          onClick={() => setAbcdAnswer(opt)}>{opt}</button>
                      ))}
                    </div>
                  </div>
                  {/* 題目內容（可選） */}
                  <div>
                    <div className="text-xs text-indigo-600 mb-1 flex items-center justify-between">
                      <span>題目內容（可選）</span>
                      {abcdOcrLoading && <span className="text-[10px] text-indigo-400 animate-pulse">✨ OCR 辨識中...</span>}
                    </div>
                    <textarea
                      value={abcdQuestionContent}
                      onChange={e => setAbcdQuestionContent(e.target.value)}
                      placeholder="貼入题目文字，或截圖後 Ctrl+V 貼圖自動 OCR 辨識..."
                      className="w-full h-20 text-xs p-2 rounded-lg border border-indigo-200 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-indigo-300"
                      onPaste={e => {
                        const items = Array.from(e.clipboardData?.items ?? []);
                        const imgItem = items.find(i => i.type.startsWith('image/'));
                        if (imgItem) {
                          e.preventDefault();
                          const file = imgItem.getAsFile();
                          if (!file) return;
                          setAbcdOcrLoading(true);
                          compressImage(file, 1920, 0.8).then(dataUrl => {
                            const base64 = dataUrl.split(',')[1];
                            ocrImageMutation.mutate(
                              { imageBase64: base64, bookTitle: selectedBook?.title },
                              {
                                onSuccess: (data) => {
                                  if (data.text) setAbcdQuestionContent(data.text);
                                  setAbcdOcrLoading(false);
                                  toast.success('題目內容已自動辨識！');
                                },
                                onError: () => { setAbcdOcrLoading(false); }
                              }
                            );
                          }).catch(() => setAbcdOcrLoading(false));
                        }
                      }}
                    />
                    <div className="text-[10px] text-indigo-400 mt-0.5">支援直接貼入文字，或截圖後 Ctrl+V 貼圖自動 OCR 辨識為文字</div>
                  </div>
                  <button
                    className="w-full py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    disabled={!abcdQuestionNum || !abcdAnswer}
                    onClick={handleAbcdConfirm}
                  >發送給 AI 解析</button>
                  {/* 帶題目+答案開啟外部 AI */}
                  {abcdQuestionNum && abcdAnswer && (
                    <div className="space-y-1">
                      <div className="text-[10px] text-indigo-400 text-center">或帶題目到外部 AI 詢問</div>
                      <div className="grid grid-cols-2 gap-1">
                        {/* ChatGPT */}
                        <button
                          className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#10a37f] text-white text-[10px] font-medium hover:bg-[#0d8a6d]"
                          onClick={() => {
                            const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
                            navigator.clipboard.writeText(prompt).catch(() => {});
                            window.open(`https://chat.openai.com/?q=${encodeURIComponent(prompt)}`, '_blank');
                          }}
                        >
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.843-3.372L15.115 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.403-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"/></svg>
                          ChatGPT
                        </button>
                        {/* Gemini */}
                        <button
                          className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#4285f4] text-white text-[10px] font-medium hover:bg-[#3367d6]"
                          onClick={() => {
                            const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
                            navigator.clipboard.writeText(prompt).catch(() => {});
                            window.open(`https://gemini.google.com/app?q=${encodeURIComponent(prompt)}`, '_blank');
                          }}
                        >
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#fff"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#fff"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#fff"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#fff"/></svg>
                          Gemini
                        </button>
                        {/* Claude */}
                        <button
                          className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#d97757] text-white text-[10px] font-medium hover:bg-[#c4633f]"
                          onClick={() => {
                            const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
                            navigator.clipboard.writeText(prompt).catch(() => {});
                            window.open(`https://claude.ai/new?q=${encodeURIComponent(prompt)}`, '_blank');
                          }}
                        >
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-1.89-.17-.703-.194-.63-.485-.243-.703.17-.606.436-.388.461-.17.776.17 1.068.387 1.552.461 1.841.388 1.695.242h.34l.073-.17-.097-.194-.897-1.744-1.068-1.987-1.019-2.011-.824-1.889-.267-.8-.073-.752.17-.63.534-.485.752-.146.63.146.461.388.436.606.897 1.647.994 1.841 1.019 1.889.945 1.647.146.34.194-.024.073-.17V9.2l-.146-2.014-.097-2.11-.049-1.816.049-1.068.267-.873.582-.558.703-.146.776.17.509.485.34.727.049 1.019-.049 1.092-.146 2.014-.146 2.11v.34l.17.073.146-.097.994-1.647 1.068-1.841 1.019-1.744.897-1.38.679-.946.703-.461.8-.097.703.267.461.606.073.727-.17.703-.582.994-.897 1.55-1.019 1.816-.994 1.744-.146.388.073.146h.267l1.647-.267 1.914-.315 1.744-.194 1.068.024.8.243.558.485.194.703-.17.703-.461.509-.752.267-1.019.073-1.647-.024-2.11-.097h-.413l-.049.194.097.146 1.019 1.019 1.55 1.55 1.38 1.453.994 1.165.388.727.049.703-.267.606-.582.388-.703.049-.727-.267-.873-.703-1.38-1.38-1.55-1.647-1.165-1.26-.146-.194-.194.049-.073.17.388 1.938.315 2.014.17 1.647-.049 1.019-.267.8-.558.509-.727.146-.703-.194-.509-.509-.267-.8.049-1.019.315-2.014.267-1.938v-.267l-.17-.097-.146.097-2.647 4.72-.897 1.307-.8.727-.873.267-.776-.194-.582-.558-.146-.776.194-.727.461-.606z"/></svg>
                          Claude
                        </button>
                        {/* Perplexity */}
                        <button
                          className="flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#1a1a2e] text-white text-[10px] font-medium hover:bg-[#16213e]"
                          onClick={() => {
                            const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
                            navigator.clipboard.writeText(prompt).catch(() => {});
                            window.open(`https://www.perplexity.ai/search?q=${encodeURIComponent(prompt)}`, '_blank');
                          }}
                        >
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M22 12c0 5.523-4.477 10-10 10S2 17.523 2 12 6.477 2 12 2s10 4.477 10 10zm-10-7v4.586l-3.293-3.293-1.414 1.414L11 11.414V17h2v-5.586l3.707-3.707-1.414-1.414L12 9.586V5h-2z"/></svg>
                          Perplexity
                        </button>
                      </div>
                      {/* 複製到剪貼簿 */}
                      <button
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-indigo-200 bg-white text-indigo-600 text-[10px] font-medium hover:bg-indigo-50"
                        onClick={() => {
                          const prompt = buildAbcdPrompt(abcdDialogBtn.promptTemplate, abcdQuestionNum, abcdAnswer, abcdQuestionContent);
                          navigator.clipboard.writeText(prompt).then(() => {
                            toast.success('已複製到剪貼簿，可貼到任何 AI！');
}).catch(() => {
                             toast.success('已複製到剪貼簿！');
                           });
                        }}
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                        複製提示詞（貼到任何 AI）
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {/* 文字輸入對話框 */}
            {textDialogBtn && (
              <div className="px-3 pb-2 flex-shrink-0">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="text-xs text-indigo-700 font-medium">{textDialogBtn.textLabel || '請輸入內容'}</div>
                    <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setTextDialogBtn(null)}>關閉</button>
                  </div>
                  <input
                    type="text"
                    className="w-full text-xs rounded-lg border border-indigo-200 bg-white px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400/30"
                    placeholder="請輸入..."
                    value={textDialogInput}
                    onChange={e => setTextDialogInput(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') handleTextInputConfirm(); }}
                    autoFocus
                  />
                  <button
                    className="w-full py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                    disabled={!textDialogInput.trim()}
                    onClick={handleTextInputConfirm}
                  >發送給 AI</button>
                </div>
              </div>
            )}
            {/* 輸入區 */}
            <div className="p-3 border-t border-border flex-shrink-0">
              {/* OCR 題目面板：貼圖後顯示辨識結果 + 外部 AI 按鈕 */}
              {chatOcrImage && (
                <div className="mb-2 rounded-xl border border-blue-200 bg-blue-50/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-blue-700 flex items-center gap-1">
                      {chatOcrLoading ? (
                        <><Loader2 className="w-3 h-3 animate-spin" /> OCR 辨識中...</>
                      ) : (
                        <><svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg> 題目已辨識，帶去外部 AI 詢問</>
                      )}
                    </span>
                    <button
                      className="text-[10px] text-blue-400 hover:text-blue-700"
                      onClick={() => { setChatOcrImage(null); setChatOcrText(''); }}
                    >✕ 關閉</button>
                  </div>
                  {/* 圖片預覽 */}
                  <img src={chatOcrImage} alt="截圖" className="w-full max-h-32 object-contain rounded-lg border border-blue-200" />
                  {/* 辨識文字（可編輯） */}
                  {!chatOcrLoading && (
                    <>
                      <textarea
                        className="w-full h-20 text-xs p-2 rounded-lg border border-blue-200 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-blue-300"
                        placeholder="OCR 辨識結果（可修改）..."
                        value={chatOcrText}
                        onChange={e => setChatOcrText(e.target.value)}
                      />
                      {/* 外部 AI 按鈕（最愛 + 展開） */}
                      <ExternalAIButtons
                        prompt={chatOcrText}
                        layout="grid"
                        size="xs"
                      />
                      {/* 複製到剪貼簿 */}
                      <button
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-blue-200 bg-white text-blue-600 text-[10px] font-medium hover:bg-blue-50 disabled:opacity-50"
                        disabled={!chatOcrText.trim()}
                        onClick={() => {
                          navigator.clipboard.writeText(chatOcrText.trim()).then(() => {
                            toast.success('已複製到剪貼簿，可貼到任何 AI！');
                          }).catch(() => toast.error('複製失敗'));
                        }}
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                        複製題目文字（貼到任何 AI）
                      </button>
                    </>
                  )}
                </div>
              )}
              {/* 待傳圖片預覽（緊貼輸入框上方） */}
              {splitPendingImages.length > 0 && (
                <div className="mb-2 flex gap-2 flex-wrap">
                  {splitPendingImages.map((img, i) => (
                    <div key={i} className="relative">
                      <img src={img} alt="" className="h-16 rounded-lg object-contain border border-border" />
                      <button
                        className="absolute -top-1 -right-1 w-4 h-4 bg-destructive text-white rounded-full text-[10px] flex items-center justify-center"
                        onClick={() => setSplitPendingImages(prev => prev.filter((_, idx) => idx !== i))}
                      >×</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-2 items-end">
                <textarea
                  ref={chatTextareaRef}
                  className="flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                  rows={2}
                  placeholder="問 AI 問題...（可直接框選 PDF 文字，或截圖後 Ctrl+V 貼圖）"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSplitSend(); } }}
                  disabled={isAsking}
                  onPaste={e => {
                    const items = Array.from(e.clipboardData?.items ?? []);
                    const imgItem = items.find(i => i.type.startsWith('image/'));
                    if (imgItem) {
                      e.preventDefault();
                      const file = imgItem.getAsFile();
                      if (!file) return;
                      // 貼圖後先 OCR 辨識，再整理成題目式
                      compressImage(file, 1920, 0.8).then(dataUrl => {
                        setChatOcrImage(dataUrl);
                        setChatOcrText('');
                        setChatOcrLoading(true);
                        const base64 = dataUrl.split(',')[1];
                        ocrImageMutation.mutate(
                          { imageBase64: base64, bookTitle: selectedBook?.title },
                          {
                            onSuccess: (data) => {
                              setChatOcrText(data.text ?? '');
                              setChatOcrLoading(false);
                            },
                            onError: () => {
                              setChatOcrLoading(false);
                              toast.error('OCR 辨識失敗');
                            }
                          }
                        );
                      }).catch(() => {
                        // 壓縮失敗，用原始檔案
                        const reader = new FileReader();
                        reader.onload = ev => {
                          const dataUrl = ev.target?.result as string;
                          if (!dataUrl) return;
                          setChatOcrImage(dataUrl);
                          setChatOcrText('');
                          setChatOcrLoading(true);
                          const base64 = dataUrl.split(',')[1];
                          ocrImageMutation.mutate(
                            { imageBase64: base64, bookTitle: selectedBook?.title },
                            {
                              onSuccess: (data) => { setChatOcrText(data.text ?? ''); setChatOcrLoading(false); },
                              onError: () => { setChatOcrLoading(false); toast.error('OCR 辨識失敗'); }
                            }
                          );
                        };
                        reader.readAsDataURL(file);
                      });
                    }
                  }}
                />
                {/* 貼圖按鈕（觸控裝置用） */}
                <button
                  className="flex-shrink-0 w-8 h-8 rounded-xl border border-border text-muted-foreground flex items-center justify-center hover:bg-muted/50 disabled:opacity-50"
                  title="上傳截圖（截圖後也可直接 Ctrl+V 貼入）"
                  disabled={isAsking || splitPendingImages.length >= 2}
                  onClick={() => splitFileInputRef.current?.click()}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                </button>
                <button
                  className="flex-shrink-0 w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center disabled:opacity-50"
                  onTouchEnd={(e) => { e.preventDefault(); handleSplitSend(); }}
                  onClick={handleSplitSend}
                  disabled={isAsking || (!chatInput.trim() && splitPendingImages.length === 0)}
                >
                  {isAsking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            </>
            )}

            {/* ===== 貼回AI筆記模式（多卡片分割對照）===== */}
            {showAiNoteTools && rightPanelMode === 'pasteNote' && (
              <PasteNoteTabPanel
                currentPage={currentPage}
                pasteNoteCards={pasteNoteCards}
                setPasteNoteCards={setPasteNoteCards}
                bookId={bookId}
                selectedChapterId={selectedChapterId ?? undefined}
                pasteNoteMutation={pasteNoteMutation}
                utils={utils}
                lastOcrText={lastOcrText}
              />
            )}

          </div>
        </>
      )}

            {/* 擷取全文快取已静默存入資料庫，不顯示給學生 */}

      {bookScreenshotSrc && (
        <React.Suspense fallback={null}>
        <ImageEditorModal
          src={bookScreenshotSrc}
          showActionChoice={false}
          onConfirm={async (editedDataUrl) => {
            setBookScreenshotSrc(null);
            if (true) {
              // 匠入手寫筆記：檢查該頁是否已有筆記
              if (bookId && pdfNotePages.includes(currentPage)) {
                // 有既有筆記：查詢筆記資料
                try {
                  const notes = await utils.pdfImageNotes.getByPage.fetch({ bookId, pageNumber: currentPage });
                  if (notes.length > 0) {
                    const latest = notes[0];
                    // 解析現有筆記頁數
                    let existingPageCount = 1;
                    try {
                      if (latest.drawingJson) {
                        const pages = JSON.parse(latest.drawingJson);
                        if (Array.isArray(pages)) existingPageCount = pages.length;
                      }
                    } catch { /* 解析失敗，預設 1 頁 */ }

                    if (existingPageCount < 5) {
                      // 未滿 5 頁：插入截圖到現有筆記最後一頁
                      const bgUrl = (latest as any).backgroundImageUrl;
                      if (pdfDrawingOpen && pdfDrawingPage === currentPage) {
                        // 畫板已開啟且是同一頁：直接 appendScreenshot，不重新挂載
                        setPdfDrawingAppendScreenshot(editedDataUrl);
                      } else {
                        // 畫板未開啟：先開啟並載入 JSON，再延遲 appendScreenshot
                        flushSync(() => { setPdfDrawingInitialScreenshot(null); setPdfDrawingAppendScreenshot(null); });
                        setPdfDrawingBg(bgUrl ?? null);
                        setPdfDrawingKey(k => k + 1);
                        setPdfDrawingOpen(true);
                        setPdfDrawingPage(currentPage);
                        setPdfDrawingNoteId(latest.id);
                        setPdfDrawingJson(latest.drawingJson ?? undefined);
                        // 延遲設定 appendScreenshot，等元件挂載完成且 isMounted=true
                        setTimeout(() => setPdfDrawingAppendScreenshot(editedDataUrl), 100);
                      }
                      toast.success(`截圖已插入筆記第 ${existingPageCount + 1} 頁！`);
                    } else {
                      // 已滿 5 頁：彈出對話框詢問同學
                      setPageFullDialog({ open: true, screenshotUrl: editedDataUrl, existingNoteId: latest.id });
                    }
                    return;
                  }
                } catch { /* 查詢失敗，建立新筆記 */ }
              }
              // 沒有筆記（或查詢失敗）：直接開新筆記，以截圖為背景
              setPdfDrawingBg(editedDataUrl);
              setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
              setPdfDrawingPage(currentPage);
              setPdfDrawingNoteId(null);
              setPdfDrawingJson(undefined);
              setPdfDrawingAppendScreenshot(null);
              toast.success('截圖已載入手寫筆記！');
            }
          }}
          onCancel={() => setBookScreenshotSrc(null)}
        />
        </React.Suspense>
      )}

      {/* 貼圖筆記浮動視窗（電腦端） */}
      {pasteNoteOpen && !isTouchDevice && (
        <div
          className="fixed z-[60] bg-background border border-border rounded-2xl shadow-2xl flex flex-col"
          style={{
            top: pasteNotePos.y,
            ...(pasteNotePos.x === 0 ? { right: 16 } : { left: pasteNotePos.x }),
            width: 560,
            minHeight: 480,
            maxHeight: 'calc(100vh - 80px)'
          }}
          ref={pasteNoteRef}
        >
          {/* 標題列（可拖曳） */}
          <div
            className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0 cursor-grab active:cursor-grabbing select-none"
            onMouseDown={e => {
              const rect = pasteNoteRef.current?.getBoundingClientRect();
              if (!rect) return;
              pasteNoteDragRef.current = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
              const onMove = (me: MouseEvent) => {
                if (!pasteNoteDragRef.current) return;
                const dx = me.clientX - pasteNoteDragRef.current.startX;
                const dy = me.clientY - pasteNoteDragRef.current.startY;
                setPasteNotePos({ x: pasteNoteDragRef.current.origX + dx, y: pasteNoteDragRef.current.origY + dy });
              };
              const onUp = () => { pasteNoteDragRef.current = null; window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
          >
            <div className="flex items-center gap-2">
              <ClipboardPaste className="w-4 h-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">貼圖筆記</span>
              <span className="text-xs text-muted-foreground">第 {currentPage} 頁</span>
              <span className="text-xs text-muted-foreground/50">（可拖曳移動）</span>
            </div>
            <button
              className="p-1 rounded-lg hover:bg-muted text-muted-foreground"
              onClick={() => { setPasteNoteOpen(false); setPasteNoteImages([]); }}
            ><X className="w-4 h-4" /></button>
          </div>
          {/* 貼圖區域 */}
          <div
            className="flex-1 overflow-y-auto p-4 flex flex-col gap-3"
            onPaste={e => {
              const items = Array.from(e.clipboardData?.items ?? []);
              const imgItem = items.find(i => i.type.startsWith('image/'));
              if (imgItem) {
                const file = imgItem.getAsFile();
                if (file) {
                  compressImage(file, 1920, 0.8).then((dataUrl) => {
                    setPasteNoteImages(prev => [...prev, dataUrl]);
                  }).catch(() => {
                    const reader = new FileReader();
                    reader.onload = ev => {
                      const dataUrl = ev.target?.result as string;
                      if (dataUrl) setPasteNoteImages(prev => [...prev, dataUrl]);
                    };
                    reader.readAsDataURL(file);
                  });
                }
              }
            }}
            tabIndex={0}
          >
            {pasteNoteImages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 py-8 text-center border-2 border-dashed border-border rounded-xl">
                <ClipboardPaste className="w-10 h-10 text-muted-foreground/40" />
                <div>
                  <p className="text-sm font-medium text-foreground">請貼上截圖</p>
                  <p className="text-xs text-muted-foreground mt-1">先用截圖工具截圖，再點這裡按 Ctrl+V</p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {pasteNoteImages.map((img, i) => (
                  <div key={i} className="relative group">
                    <img
                      src={img}
                      alt={`筆記圖片 ${i + 1}`}
                      className="w-full rounded-lg border border-border object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                    <button
                      className="absolute top-1 right-1 w-6 h-6 bg-destructive/90 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => setPasteNoteImages(prev => prev.filter((_, idx) => idx !== i))}
                    >×</button>
                  </div>
                ))}
                <div
                  className="flex items-center justify-center gap-2 py-3 border-2 border-dashed border-border rounded-xl text-xs text-muted-foreground cursor-pointer hover:border-primary/50 hover:text-primary transition-colors"
                  onPaste={e => {
                    const items = Array.from(e.clipboardData?.items ?? []);
                    const imgItem = items.find(i => i.type.startsWith('image/'));
                    if (imgItem) {
                      const file = imgItem.getAsFile();
                      if (file) {
                        compressImage(file, 1920, 0.8).then((dataUrl) => {
                          setPasteNoteImages(prev => [...prev, dataUrl]);
                        }).catch(() => {
                          const reader = new FileReader();
                          reader.onload = ev => {
                            const dataUrl = ev.target?.result as string;
                            if (dataUrl) setPasteNoteImages(prev => [...prev, dataUrl]);
                          };
                          reader.readAsDataURL(file);
                        });
                      }
                    }
                  }}
                  tabIndex={0}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  再貼一張圖片 (Ctrl+V)
                </div>
              </div>
            )}
          </div>
          {/* 底部按鈕 */}
          <div className="px-4 py-3 border-t border-border flex gap-2 flex-shrink-0">
            <button
              className="flex-1 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors"
              onClick={() => { setPasteNoteOpen(false); setPasteNoteImages([]); }}
            >取消</button>
            <button
              disabled={pasteNoteImages.length === 0 || pasteNoteSaving || !bookId}
              className="flex-1 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-primary/90 disabled:opacity-40 transition-colors"
              onClick={async () => {
                if (!bookId || pasteNoteImages.length === 0) return;
                setPasteNoteSaving(true);
                try {
                  // 將多張圖片合併為一張大圖（縱向排列）
                  let finalDataUrl: string;
                  if (pasteNoteImages.length === 1) {
                    finalDataUrl = pasteNoteImages[0];
                  } else {
                    // 將多張圖片縱向拼接
                    const imgs = await Promise.all(pasteNoteImages.map(src => new Promise<HTMLImageElement>((res, rej) => {
                      const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src;
                    })));
                    const totalHeight = imgs.reduce((sum, img) => sum + img.naturalHeight, 0);
                    const maxWidth = Math.max(...imgs.map(img => img.naturalWidth));
                    const canvas = document.createElement('canvas');
                    canvas.width = maxWidth; canvas.height = totalHeight;
                    const ctx2d = canvas.getContext('2d')!;
                    let y = 0;
                    for (const img of imgs) { ctx2d.drawImage(img, 0, y); y += img.naturalHeight; }
                    finalDataUrl = canvas.toDataURL('image/png');
                  }
                  await savePdfImageNoteMutation.mutateAsync({
                    bookId,
                    pageNumber: currentPage,
                    imageDataUrl: finalDataUrl,
                    source: 'book',
                    title: `第 ${currentPage} 頁 貼圖筆記`,
                  });
                  setPasteNoteOpen(false);
                  setPasteNoteImages([]);
                } catch {
                  toast.error('儲存失敗，請稍後再試');
                } finally {
                  setPasteNoteSaving(false);
                }
              }}
            >{pasteNoteSaving ? '儲存中...' : `儲存到第 ${currentPage} 頁筆記`}</button>
          </div>
        </div>
      )}
      {/* 頁數已滿對話框 */}
      {pageFullDialog?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex flex-col items-center text-center mb-5">
              <div className="w-14 h-14 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mb-3">
                <span className="text-2xl">📝</span>
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">筆記已達 5 頁上限</h2>
              <p className="text-sm text-muted-foreground">
                現有筆記已有 5 頁，無法再插入。<br />
                舊筆記不會被刪除，可在「手寫筆記」查看完整紀錄。
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button
                className="w-full"
                onClick={() => {
                  const { screenshotUrl } = pageFullDialog;
                  setPageFullDialog(null);
                  // 不刪除，直接開新筆記
                  setPdfDrawingBg(screenshotUrl);
                  setPdfDrawingKey(k => k + 1); setPdfDrawingOpen(true);
                  setPdfDrawingPage(currentPage);
                  setPdfDrawingNoteId(null);
                  setPdfDrawingJson(undefined);
                  setPdfDrawingAppendScreenshot(null);
                  toast.success('已開新筆記');
                }}
              >
                ➕ 直接開新筆記
              </Button>
              <Button
                variant="ghost"
                className="w-full text-muted-foreground"
                onClick={() => setPageFullDialog(null)}
              >
                取消
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* 存到手稿：覆蓋/另存對話框 */}
      {saveToManuscriptDialog?.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-md mx-4">
            <div className="flex flex-col items-center text-center mb-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mb-3">
                <span className="text-2xl">📋</span>
              </div>
              <h2 className="text-lg font-bold text-foreground mb-1">存到手寫筆記</h2>
              <p className="text-sm text-muted-foreground">將目前 PDF 頁面（含筆跡）截圖存入手寫筆記</p>
            </div>
            {/* 預覽圖 */}
            <div className="mb-4 rounded-lg overflow-hidden border border-border">
              <img src={saveToManuscriptDialog.dataUrl} alt="預覽" className="w-full max-h-48 object-contain bg-white" />
            </div>
            <div className="flex flex-col gap-2">
              {/* 如有同頁已存手稿，顯示覆蓋選項 */}
              {saveToManuscriptDialog.existingNotes.map(note => (
                <Button
                  key={note.id}
                  variant="outline"
                  className="w-full text-sm"
                  disabled={saveToManuscriptLoading}
                  onClick={async () => {
                    setSaveToManuscriptLoading(true);
                    try {
                      await savePdfImageNoteMutation.mutateAsync({
                        id: note.id,
                        bookId: parseInt(bookId ?? '0'),
                        pageNumber: currentPage,
                        title: note.title,
                        imageDataUrl: saveToManuscriptDialog.dataUrl,
                        source: 'book',
                      });
                      setSaveToManuscriptDialog(null);
                    } catch { toast.error('儲存失敗'); }
                    finally { setSaveToManuscriptLoading(false); }
                  }}
                >
                  🔄 覆蓋「{note.title}」
                </Button>
              ))}
              {/* 另存新手稿 */}
              <Button
                className="w-full"
                disabled={saveToManuscriptLoading}
                onClick={async () => {
                  setSaveToManuscriptLoading(true);
                  try {
                    await savePdfImageNoteMutation.mutateAsync({
                      bookId: parseInt(bookId ?? '0'),
                      pageNumber: currentPage,
                      title: `第 ${currentPage} 頁 筆記`,
                      imageDataUrl: saveToManuscriptDialog.dataUrl,
                      source: 'book',
                    });
                    setSaveToManuscriptDialog(null);
                  } catch { toast.error('儲存失敗'); }
                  finally { setSaveToManuscriptLoading(false); }
                }}
              >
                ➕ 另存新手稿
              </Button>
              <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setSaveToManuscriptDialog(null)}>
                取消
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 擷取本頁文字彈出視窗 */}
      {showPageTextDialog && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50" onClick={() => { if (editedPageText) setLastOcrText(editedPageText); setShowPageTextDialog(false); }}>
          <div className="bg-background rounded-xl shadow-2xl w-full max-w-2xl mx-4 flex flex-col" style={{ maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
            {/* 標題列 */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-violet-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isOcrScreenshot ? "M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z M15 13a3 3 0 11-6 0 3 3 0 016 0z" : isTextSelectDialog ? "M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" : "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"} /></svg>
                <span className="font-medium text-sm">{isOcrScreenshot ? '截圖問 AI' : isTextSelectDialog ? '框選文字問 AI' : isOcrLoading ? 'OCR 截圖辨識' : `第 ${currentPage} 頁文字擷取`}</span>
                {(isFetchingPageText || isOcrLoading) && <span className="text-xs text-muted-foreground animate-pulse">{isOcrLoading ? 'AI 辨識中...' : '擷取中...'}</span>}
              </div>
              <div className="flex items-center gap-2">
                {!isOcrScreenshot && !isTextSelectDialog && <button
                  className="text-xs px-3 py-1.5 rounded-lg bg-violet-500 text-white hover:bg-violet-600 font-medium flex items-center gap-1"
                  onClick={() => {
                    const prevText = editedPageText; // 保留原本文字
                    setIsFetchingPageText(true);
                    getPageFullTextMutation.mutate(
                      { bookId, page: currentPage, force: true },
                      {
                        onSuccess: (data) => { setEditedPageText(data.text); setPageFullText(data.text); setIsFetchingPageText(false); },
                        onError: () => {
                          setEditedPageText(prevText); // 失敗時恢復原本文字
                          setIsFetchingPageText(false);
                          toast.error('擷取失敗，請稍後再試');
                        },
                      }
                    );
                  }}
                  disabled={isFetchingPageText}
                  title="強制重新擷取（跳過快取）"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                  重新擷取
                </button>}
                <button className="text-muted-foreground hover:text-foreground" onClick={() => { if (editedPageText && !isTextSelectDialog) setLastOcrText(editedPageText); setShowPageTextDialog(false); setIsOcrScreenshot(false); setShowScreenshotAdvanced(false); setOcrScreenshotDataUrl(''); setIsQuizPromptMode(false); setIsTextSelectDialog(false); }}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            </div>

            {/* 可編輯文字區 */}
            <div className="flex-1 overflow-y-auto p-4">
              {(isOcrScreenshot || isTextSelectDialog) ? (
                <div className="flex flex-col items-center gap-3">
                  {isTextSelectDialog && (
                    <div className="w-full rounded-lg border border-violet-200 bg-violet-50/70 p-3 dark:border-violet-800 dark:bg-violet-950/20">
                      <textarea
                        className="w-full h-40 text-sm p-3 rounded-lg border border-violet-200 bg-white resize-none focus:outline-none focus:ring-2 focus:ring-violet-400/50 dark:border-violet-800 dark:bg-background font-mono leading-relaxed"
                        value={editedPageText}
                        onChange={e => setEditedPageText(e.target.value)}
                        placeholder="可編輯要送給 AI 的文字..."
                      />
                      <div className="mt-3 space-y-2">
                        <button
                          className="w-full flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
                          onClick={async () => {
                            const selectedText = editedPageText.trim();
                            if (!selectedText) {
                              toast.error('沒有可送出的文字');
                              return;
                            }
                            const prompt = buildTextSelectionPrompt(selectedText);
                            const googleAi = EXTERNAL_AIS.find(ai => ai.key === 'google_ai');
                            const openUrl = googleAi?.url(prompt) ?? `https://www.google.com/search?q=${encodeURIComponent(prompt)}&udm=50`;
                            try {
                              await navigator.clipboard.writeText(prompt);
                              toast.success('已複製 Prompt，並自動帶入 Google AI');
                            } catch {
                              toast.warning('剪貼簿未更新，但已自動帶入 Google AI');
                            }
                            const newWin = window.open(openUrl, '_blank');
                            if (!newWin) window.location.href = openUrl;
                          }}
                        >
                          <ExternalLink className="h-4 w-4" />
                          自動送到 Google AI
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            className="flex items-center justify-center gap-2 rounded-lg border border-violet-200 bg-white px-4 py-2.5 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-50 dark:border-violet-800 dark:bg-background dark:text-violet-300 dark:hover:bg-violet-950/30"
                            onClick={async () => {
                              const selectedText = editedPageText.trim();
                              if (!selectedText) {
                                toast.error('沒有可複製的文字');
                                return;
                              }
                              await navigator.clipboard.writeText(buildTextSelectionPrompt(selectedText));
                              toast.success('Prompt 已複製');
                            }}
                          >
                            <Clipboard className="h-4 w-4" />
                            複製 Prompt
                          </button>
                          {showAiNoteTools && (
                          <button
                            className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-emerald-700 transition-colors hover:bg-emerald-50 dark:border-emerald-800 dark:bg-background dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                            onClick={() => {
                              setShowPageTextDialog(false);
                              setIsTextSelectDialog(false);
                              setRightPanelMode('pasteNote');
                              setShowChat(true);
                              localStorage.setItem('ibrain_show_chat_panel', 'true');
                              if (pasteNoteSplitView === 'pdf') {
                                setPasteNoteSplitView(isTouchDevice ? 'notes' : 'split');
                              }
                              if (pasteNoteCards.length === 0) {
                                setPasteNoteCards([{ id: Date.now().toString(), title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
                              }
                            }}
                          >
                            <ClipboardPaste className="h-4 w-4" />
                            貼回 AI 筆記
                          </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-violet-700 dark:text-violet-300">會先更新剪貼簿，再自動帶入 Google AI；若 Google 對長文字未完整帶入，可改用「複製 Prompt」手動貼上。</p>
                    </div>
                  )}
                  {isOcrScreenshot && <div className="relative group cursor-zoom-in w-full" onClick={() => setShowChapterScreenshotZoom(true)} title="點擊放大">
                    <img src={mergedPromptScreenshotDataUrl || ocrScreenshotDataUrl} alt="截圖預覽" className="max-w-full max-h-48 rounded-lg border border-border object-contain w-full" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 rounded-lg">
                      <span className="text-white text-xs bg-black/50 px-2 py-1 rounded-full">🔍 點擊放大</span>
                    </div>
                  </div>}
                  {isOcrScreenshot && (
                    <div className="w-full rounded-lg border border-violet-200 bg-violet-50/70 p-3 dark:border-violet-800 dark:bg-violet-950/20">
                      <button
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
                        onClick={async () => {
                          const googleAi = EXTERNAL_AIS.find(ai => ai.key === 'google_ai');
                          const openUrl = googleAi?.baseUrl ?? 'https://www.google.com/search?udm=50';
                          const newWin = window.open(openUrl, '_blank');
                          try {
                            const { blob, dataUrl } = await mergePromptIntoScreenshot(ocrScreenshotDataUrl, DEFAULT_SCREENSHOT_PROMPT);
                            setMergedPromptScreenshotDataUrl(dataUrl);
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            toast.success('含解析提示的截圖已複製，開啟 Google AI 後直接貼上送出');
                          } catch {
                            toast.warning('已開啟 Google AI；若合成截圖失敗，請用下方「更多工具」複製原圖');
                          }
                          if (!newWin) {
                            toast.info('瀏覽器封鎖了新分頁，請允許彈出視窗後再試一次');
                          }
                        }}
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" /></svg>
                        複製含提示的截圖並開啟 Google AI
                      </button>
                      <button
                        className="mt-2 w-full flex items-center justify-center gap-2 rounded-lg border border-violet-200 bg-white px-4 py-2.5 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-50 dark:border-violet-800 dark:bg-background dark:text-violet-300 dark:hover:bg-violet-950/30"
                        onClick={async () => {
                          try {
                            const { blob, dataUrl } = await mergePromptIntoScreenshot(ocrScreenshotDataUrl, DEFAULT_SCREENSHOT_PROMPT);
                            setMergedPromptScreenshotDataUrl(dataUrl);
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                            toast.success('圖片已重新複製，可回到 Google AI 貼上');
                          } catch {
                            toast.error('複製圖片失敗，請再試一次或使用更多工具');
                          }
                        }}
                      >
                        <Clipboard className="h-4 w-4" />
                        複製圖片
                      </button>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="text-xs text-violet-700 dark:text-violet-300">圖片上方已含解析提示，開啟後貼上圖片即可送出。</p>
                        <button
                          className="shrink-0 text-xs font-medium text-violet-700 underline-offset-2 hover:underline dark:text-violet-300"
                          onClick={() => setShowScreenshotAdvanced(v => !v)}
                        >
                          {showScreenshotAdvanced ? '收起工具' : '更多工具'}
                        </button>
                      </div>
                    </div>
                  )}
                  {/* 跨頁合併按鈕（已移至 OcrSelectionBox，此處不再需要） */}
                  {false && isOcrScreenshot && <div className="flex gap-2 w-full">
                    <button
                      className={`flex-1 flex items-center justify-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors ${
                        mergedExtraPages === 1
                          ? 'bg-orange-500 text-white border-orange-500'
                          : 'bg-card text-muted-foreground border-border hover:border-orange-400 hover:text-orange-600'
                      }`}
                      disabled={isMergingNextPage}
                      onClick={async () => {
                        if (mergedExtraPages === 1) {
                          // 已是 +1頁，還原為原始截圖
                          setOcrScreenshotDataUrl(baseOcrScreenshotDataUrl);
                          setMergedExtraPages(0);
                          toast.success('已還原為原始截圖');
                          return;
                        }
                        if (!pdfUrl || !baseOcrScreenshotDataUrl) return;
                        const targetPage = currentPage + 1;
                        if (targetPage > (selectedBook?.totalPages ?? 9999)) { toast.error('已是最後一頁'); return; }
                        setIsMergingNextPage(true);
                        try {
                          const { pdfjs } = await import('react-pdf');
                          if (!pdfjs.GlobalWorkerOptions.workerSrc) {
                            pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
                          }
                          const proxyPdfUrl = pdfUrl.startsWith('/') || pdfUrl.includes('/api/pdf-proxy') ? pdfUrl : `/api/pdf-proxy?url=${encodeURIComponent(pdfUrl)}`;
                          const loadingTask = pdfjs.getDocument({ url: proxyPdfUrl });
                          const doc = await loadingTask.promise;
                          // 先載入原始截圖取得寬度，以此計算後面頁面的 scale（確保解析度一致）
                          const baseImg = new Image(); baseImg.src = baseOcrScreenshotDataUrl;
                          await new Promise(r => { baseImg.onload = r; });
                          const targetWidth = baseImg.width;
                          const page = await doc.getPage(targetPage);
                          const viewport1x = page.getViewport({ scale: 1.0 });
                          const sc = targetWidth / viewport1x.width;
                          const viewport = page.getViewport({ scale: sc });
                          const offCanvas = document.createElement('canvas');
                          offCanvas.width = viewport.width;
                          offCanvas.height = viewport.height;
                          const offCtx = offCanvas.getContext('2d')!;
                          offCtx.fillStyle = '#ffffff';
                          offCtx.fillRect(0, 0, offCanvas.width, offCanvas.height);
                          await page.render({ canvasContext: offCtx, viewport }).promise;
                          const nextPageDataUrl = offCanvas.toDataURL('image/png');
                          // 合併原始截圖 + 下一頁
                          const nextImg = new Image(); nextImg.src = nextPageDataUrl;
                          await new Promise(r => { nextImg.onload = r; });
                          const mergeW = targetWidth;
                          const mergeH = baseImg.height + nextImg.height;
                          const mergeCanvas = document.createElement('canvas');
                          mergeCanvas.width = mergeW; mergeCanvas.height = mergeH;
                          const mCtx = mergeCanvas.getContext('2d')!;
                          mCtx.fillStyle = '#ffffff'; mCtx.fillRect(0, 0, mergeW, mergeH);
                          mCtx.drawImage(baseImg, 0, 0);
                          mCtx.drawImage(nextImg, 0, baseImg.height);
                          const mergedUrl = mergeCanvas.toDataURL('image/png');
                          setOcrScreenshotDataUrl(mergedUrl);
                          setMergedExtraPages(1);
                          // 更新剪貼簿
                          mergeCanvas.toBlob(async (blob) => {
                            if (blob && navigator.clipboard?.write) {
                              try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch {}
                            }
                          }, 'image/png');
                          toast.success('已合併第 ' + targetPage + ' 頁，圖片已更新到剪貼簿');
                        } catch (e) { toast.error('合併失敗，請重試'); }
                        finally { setIsMergingNextPage(false); }
                      }}
                    >
                      {isMergingNextPage && mergedExtraPages < 1 ? (
                        <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                      ) : mergedExtraPages === 1 ? '✓ +1頁 (點擊還原)' : '+1頁'}
                    </button>
                    <button
                      className="flex-1 flex items-center justify-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors bg-card text-muted-foreground border-border hover:border-blue-400 hover:text-blue-600"
                      disabled={isMergingNextPage || !ocrScreenshotDataUrl}
                      onClick={() => {
                        if (ocrScreenshotDataUrl) setScreenshotCropSrc(ocrScreenshotDataUrl);
                      }}
                      title="在合併大圖上框選要送出的區域"
                    >
                      ✂️ 框選
                    </button>

                  </div>}
                  {isOcrScreenshot && showScreenshotAdvanced && <p className="text-xs text-muted-foreground text-center">
                    {mergedExtraPages > 0 ? `✅ 已合併 ${mergedExtraPages} 頁，圖片已更新到剪貼簿` : '📸 點任一 AI 按鈕，圖片自動複製到剪貼簿並開啟 AI，貼上圖片後送出即可！'}
                  </p>}
                  {isOcrScreenshot && showScreenshotAdvanced && <div className="w-full rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-3 py-2 text-xs text-blue-700 dark:text-blue-300 flex items-start gap-2">
                    <span className="text-base leading-none mt-0.5">💡</span>
                    <span><strong>小技巧：</strong>建議使用瀏覽器的<strong>分割畫面功能</strong>，左邊開 iBrain 學習，右邊開 AI 問答，截圖後點「複製圖片」直接貼到右邊 AI，不需要切換視窗！</span>
                  </div>}
                  {/* Prompt 模式切換按鈕 */}
                  {Boolean(!isTextSelectDialog) && (!isOcrScreenshot || showScreenshotAdvanced) && <div className="flex gap-2 w-full">
                    <button
                      className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium transition-colors border ${
                        isQuizPromptMode === false
                          ? 'bg-violet-500 text-white border-violet-500'
                          : 'bg-card text-muted-foreground border-border hover:border-violet-400 hover:text-violet-600'
                      }`}
                      onClick={() => setIsQuizPromptMode(false)}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                      📖 解析模式
                    </button>
                    <button
                      className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium transition-colors border ${
                        isQuizPromptMode === 'choice'
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-card text-muted-foreground border-border hover:border-emerald-400 hover:text-emerald-600'
                      }`}
                      onClick={() => {
                        setIsQuizPromptMode('choice');
                        setImportToken(null);
                        if (bookId) generateImportTokenMutation.mutate({ bookId });
                        toast.success('選擇題測驗模式！AI 會回傳 JSON 存入選擇題題庫 ☑️', { duration: 3000 });
                      }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                      ☑️ 選擇題（自創題庫）
                    </button>
                    <button
                      className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium transition-colors border ${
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
                    {/* 申論題按鈕暫時移除 */}
                    <button
                      className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium transition-colors border ${
                        isQuizPromptMode === 'draw'
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-card text-muted-foreground border-border hover:border-blue-400 hover:text-blue-600'
                      }`}
                      onClick={() => {
                        setIsQuizPromptMode('draw');
                        setAnalyzePromptDetail('illustration');
                        toast.success('🎨 畫圖模式！選擇風格後點 AI 按鈕，自動複製 Prompt + 截圖', { duration: 2500 });
                      }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                      🎨 畫圖
                    </button>
                    <button
                      className={`flex-1 flex items-center justify-center gap-1.5 text-xs px-3 py-2 rounded border transition-colors ${
                        isQuizPromptMode === 'mindmap'
                          ? 'bg-teal-500 text-white border-teal-500'
                          : 'bg-card text-muted-foreground border-border hover:border-teal-400 hover:text-teal-600'
                      }`}
                      onClick={() => {
                        setIsQuizPromptMode('mindmap');
                        setAnalyzePromptDetail('mindmap_manga');
                        toast.success('🧠 心智圖模式！選擇風格後點 AI 按鈕，複製 Prompt 貼到外部 AI 生成心智圖', { duration: 2500 });
                      }}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" strokeWidth={2}/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v3m0 12v3M3 12h3m12 0h3m-3.5-6.5-2 2m-7 7-2 2m0-11 2 2m7 7 2 2" /></svg>
                      🧠 心智圖
                    </button>
                  </div>}
                  {/* 目前模式說明 + Prompt 複製 */}
                  {Boolean(!isTextSelectDialog) && (!isOcrScreenshot || showScreenshotAdvanced) && (() => {
                    const tokenStr = importToken ?? '';
                    const promptText = isQuizPromptMode === 'choice'
                      ? `請辨識圖片中的選擇題，只處理題目和四個選項都完整的題目，忽略不完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["\u9078\u9805\u4e00\u7684\u5167\u5bb9","\u9078\u9805\u4e8c\u7684\u5167\u5bb9","\u9078\u9805\u4e09\u7684\u5167\u5bb9","\u9078\u9805\u56db\u7684\u5167\u5bb9"],"ans":"A","explain":"解析說明","_token":"${tokenStr}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。4) 題目中如有表格，必須用 HTML <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"> 格式輸出，禁止用空格模擬對齊。`
                      : isQuizPromptMode === 'essay'
                      ? '請將圖片中的所有文字與表格完整辨識，規則如下：\n1. 【純文字段落】：完整保留原文，不増刪任何文字。\n2. 【表格】：必須使用 HTML 格式輸出，格式如下：\n<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;">\n  <thead><tr style="background:#f0f0f0;"><th>欄位一</th><th>欄位二</th></tr></thead>\n  <tbody><tr><td>資料</td><td>資料</td></tr></tbody>\n</table>\n3. 禁止用空格或 Tab 模擬表格對齊，所有表格一律用 HTML <table> 輸出。\n4. 只輸出辨識後的文字與 HTML 表格，不要加任何說明、標題或前言。'
                      : isQuizPromptMode === 'draw'
                      ? (() => {
                          const drawPrompts: Record<string, string> = {
                            manga: '請以教育漫畫方式呈現，禁止描繪任何暴力或敏感畫面，所有人物以抽象圖示或卡通形式呈現。\n\n請先辨識圖片中的文字內容，提取核心概念（概念名稱、重點術語、邏輯關係），再用日式漫畫風格重新詮釋。版面結構：橫向三格漫畫分格（16:9 橫式），每格對應一個核心概念；若概念超過三個，改用上下兩排各三格（共六格）。每格內容：大圖示（置中）加概念名稱（粗體）加重點術語加一句話說明加對話氣泡標注關鍵術語，每格之間有連貫的故事情節對話。風格：清晰漫畫線條、日式少年漫畫風、每格不同背景色（淡藍/淡綠/淡橙）、繁體中文標注、白色外框。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。輸出格式：16:9 橫式，1920x1080 以上，禁止直式或正方形構圖。',
                            ancient: '請以「以古喻今」教育漫畫方式呈現，禁止描繪任何暴力或敏感畫面，所有人物以抽象圖示或卡通形式呈現。\n\n請先辨識圖片中的文字內容，提取核心概念（概念名稱、條文號碼或重點術語、邏輯關係），再用古代場景（宮廷、市井、書院等）比喻現代概念。版面結構：橫向三格漫畫分格（16:9 橫式），每格對應一個核心概念；若概念超過三個，改用上下兩排各三格（共六格）。每格內容：古代場景大圖示（置中）加概念名稱（粗體）加古今對照說明加對話氣泡（古人說古語、旁白解釋現代意義），每格之間有連貫的古代故事情節。風格：水墨畫風融合卡通線條、每格不同背景色（米黃/淡青/淡橙）、繁體中文標注、白色外框。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。輸出格式：16:9 橫式，1920x1080 以上，禁止直式或正方形構圖。',
                            cute: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用可愛風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            illustration: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用插畫風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            realistic: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用寫實風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            sketch: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用簡筆風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                          };
                          return drawPrompts[analyzePromptDetail] ?? drawPrompts['illustration'];
                        })()
                      : isQuizPromptMode === 'mindmap'
                      ? (() => {
                          const mindmapPrompts: Record<string, string> = {
                            mindmap_manga: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用漫畫風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            mindmap_cute: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用可愛風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            mindmap_illustration: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用插畫風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            mindmap_realistic: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用寫實風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                            mindmap_sketch: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用簡筆風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                          };
                          return mindmapPrompts[analyzePromptDetail] ?? mindmapPrompts['mindmap_manga'];
                        })()
                      : analyzePromptDetail === 'brief'
                      ? '你是一位台灣國家考試補習班的資深老師，正在幫學生製作複習講義。請辨識這張教材截圖中的文字，完整列出辨識內容，再用老師解說的口吻精簡條列解答或觀念重點（直接給關鍵步驟或結論，不需長篇說明）。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（精簡條列解答）'
                      : analyzePromptDetail === 'plain'
                      ? '你是一位台灣國家考試補習班的資深老師，正在幫學生製作白話文複習講義。請辨識這張教材截圖中的文字，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。'
                      : analyzePromptDetail === 'keypoints'
                      ? '你是一位台灣國家考試補習班的資深老師，正在幫學生整理考試重點。請辨識這張教材截圖中的文字，分析在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。'
                      : analyzePromptDetail === 'mnemonic'
                      ? '你是一位資深老師，擅長幫學生整理讀書筆記。請辨識這張教材截圖中的文字，然後用條列式整理出內容摘要，格式如下：《辨識文字》：（完整列出圖片文字）《內容摘要》：（條列式列出核心觀念與重點，每點一行，用「▸」開頭，純粹整理內容本身，不提考試、不預測題型）《註意事項》：（列出內容中容易混淆或需要特別注意的地方）所有文字必須使用繁體中文。'
                      : '你是一位台灣國家考試補習班的資深老師，正在幫學生製作複習講義。請辨識這張教材截圖中的文字，完整列出辨識內容（英文保留原文），再判斷這是「解題題目」還是「觀念說明」，用老師解說的口吻給出詳細解析（解題題目請給解題思路與正確答案；觀念說明請給重點整理與應用說明）。所有解析必須使用繁體中文。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（繁體中文詳細解析）';
                    const modeColor = isQuizPromptMode === 'choice'
                      ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : isQuizPromptMode === 'essay'
                      ? 'bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800 text-orange-700 dark:text-orange-300'
                      : isQuizPromptMode === 'draw'
                      ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                      : isQuizPromptMode === 'mindmap'
                      ? 'bg-teal-50 dark:bg-teal-950/30 border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300'
                      : isQuizPromptMode === 'generate'
                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                      : 'bg-violet-50 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800 text-violet-700 dark:text-violet-300';
                    const modeLabel = isQuizPromptMode === 'choice' ? '選擇題 Prompt' : isQuizPromptMode === 'essay' ? '申論題 Prompt' : isQuizPromptMode === 'draw' ? '畫圖 Prompt' : isQuizPromptMode === 'mindmap' ? '心智圖 Prompt' : isQuizPromptMode === 'generate' ? '出題 Prompt' : '解析 Prompt';
                    // generate 模式：特殊的兩段 Prompt UI
                    if (isQuizPromptMode === 'generate') {
                      const generatePrompt1 = '請辨識圖片中的文字內容，根據此內容出一道選擇題。只呈現「題目」和「四個選項（A/B/C/D）」，不要附上答案和解析（讓學生先作答）。注意：題目文字中不要加入「根據圖片內容」、「根據上文」、「根據以上」等說明語句，直接寫題目本身即可。所有文字使用繁體中文。';
                      const generatePrompt2 = '請公布上面那道題的正確答案，並給出詳細解析。接著請將該題轉成以下 JSON 格式，只輸出 JSON 不要其他說明：\n[{"q":"題目","opts":["選項A","選項B","選項C","選項D"],"ans":"A","explain":"解析"}]';
                      return (
                        <div className="w-full rounded-lg border px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 space-y-2">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span>📝 出題 Prompt</span>
                            <span className="text-[10px] font-normal text-amber-500 dark:text-amber-400">（兩步驟流程）</span>
                          </div>
                          {/* 步驟說明 */}
                          <div className="text-[10px] leading-relaxed bg-amber-100/60 dark:bg-amber-900/20 rounded p-2 space-y-0.5">
                            <div>📌 <span className="font-medium">步驟 1：</span>複製 Prompt 1 + 複製圖片 → 貼到 AI → AI 只出題目和選項（不含答案）→ 先作答！</div>
                            <div>📌 <span className="font-medium">步驟 2（選用）：</span>作答完後 → 複製 Prompt 2 → 貼到<span className="font-medium">同一 AI 對話</span> → AI 公布答案+解析+JSON → 複製 JSON 貼回題庫</div>
                          </div>
                          {/* Prompt 1 */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-medium text-[11px]">Prompt 1「出題」</span>
                              <div className="flex gap-1">
                                <button
                                  className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
                                  onClick={async () => {
                                    if (!ocrScreenshotDataUrl) return;
                                    try {
                                      const blob = dataUrlToBlob(ocrScreenshotDataUrl);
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
                                  className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-white/70 dark:bg-black/20 border border-current/20 hover:bg-white dark:hover:bg-black/30 font-medium transition-colors"
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(generatePrompt1);
                                      toast.success('Prompt 1 已複製！貼到 AI 輸入框後，再貼上圖片送出 ✅', { duration: 2500 });
                                    } catch {
                                      toast.success('Prompt 1 已複製！貼到 AI 輸入框後，再貼上圖片送出 ✅', { duration: 2500 });
                                    }
                                  }}
                                >
                                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                                  複製 Prompt 1
                                </button>
                              </div>
                            </div>
                            <div className="font-mono text-[10px] leading-relaxed bg-white/50 dark:bg-black/20 rounded p-2 max-h-16 overflow-y-auto whitespace-pre-wrap break-all select-all text-gray-800 dark:text-gray-200">{generatePrompt1}</div>
                          </div>
                          {/* Prompt 2 */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-medium text-[11px]">Prompt 2「轉 JSON」</span>
                              <button
                                className="flex items-center gap-1 text-[11px] px-2 py-1 rounded bg-white/70 dark:bg-black/20 border border-current/20 hover:bg-white dark:hover:bg-black/30 font-medium transition-colors"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(generatePrompt2);
                                    toast.success('Prompt 2 已複製！貼到同一 AI 對話取得 JSON ✅', { duration: 2500 });
                                  } catch {
                                    toast.success('Prompt 2 已複製！貼到同一 AI 對話取得 JSON ✅', { duration: 2500 });
                                  }
                                }}
                              >
                                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                                複製 Prompt 2
                              </button>
                            </div>
                            <div className="font-mono text-[10px] leading-relaxed bg-white/50 dark:bg-black/20 rounded p-2 max-h-16 overflow-y-auto whitespace-pre-wrap break-all select-all text-gray-800 dark:text-gray-200">{generatePrompt2}</div>
                          </div>
                          {/* 貼入我的題庫按鈕 */}
                          <button
                            className="w-full flex items-center justify-center gap-2 text-xs px-3 py-2 rounded-lg font-medium bg-amber-500 hover:bg-amber-600 text-white transition-colors mt-1"
                            onClick={async () => {
                              // 嘗試自動讀取剪貼簿
                              let clipText = '';
                              try {
                                clipText = await navigator.clipboard.readText();
                              } catch {}
                              setPasteJsonText(clipText);
                              setPasteMode(myBanks.length > 0 ? 'existing' : 'new');
                              setPasteToBankId(myBanks.length > 0 ? myBanks[0].id : null);
                              const defaultTitle = selectedBook?.title
                                ? `${selectedBook.title}${selectedChapterTitle ? ` - ${selectedChapterTitle}` : ''} AI 出題`
                                : 'AI 截圖出題';
                              setPasteNewBankTitle(defaultTitle);
                              setShowPasteToBank(true);
                            }}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                            📥 貼入我的題庫
                          </button>
                        </div>
                      );
                    }
                    return (
                      <div className={`w-full rounded-lg border px-3 py-2 text-xs ${modeColor}`}>
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold">{isQuizPromptMode === 'choice' ? '☑️' : isQuizPromptMode === 'essay' ? '📝' : isQuizPromptMode === 'draw' ? '🎨' : isQuizPromptMode === 'mindmap' ? '🧠' : '📖'} {modeLabel}</span>
                            {/* 解析模式才顯示精簡/詳細切換；畫圖模式顯示重繪/概念圖切換 */}
                            {isQuizPromptMode === 'draw' && (
                              <div className="flex flex-wrap gap-1">
                                {([
                                  { key: 'manga', label: '🗾 日式漫畫' },
                                  { key: 'ancient', label: '📜 以古喻今' },
                                  { key: 'cute', label: '🌸 可愛' },
                                  { key: 'illustration', label: '🖼️ 插畫' },
                                  { key: 'realistic', label: '📸 寫實' },
                                  { key: 'sketch', label: '✏️ 簡筆' },
                                ] as const).map(style => (
                                  <button
                                    key={style.key}
                                    onClick={() => setAnalyzePromptDetail(style.key)}
                                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors border ${
                                      analyzePromptDetail === style.key
                                        ? 'bg-blue-500 text-white border-blue-500'
                                        : 'bg-muted text-muted-foreground border-border hover:border-blue-400 hover:text-blue-600'
                                    }`}
                                  >{style.label}</button>
                                ))}
                              </div>
                            )}
                            {isQuizPromptMode === 'mindmap' && (
                              <div className="flex flex-wrap gap-1">
                                {([
                                  { key: 'mindmap_manga', label: '🎭 漫畫' },
                                  { key: 'mindmap_cute', label: '🌸 可愛' },
                                  { key: 'mindmap_illustration', label: '🖼️ 插畫' },
                                  { key: 'mindmap_realistic', label: '📸 寫實' },
                                  { key: 'mindmap_sketch', label: '✏️ 簡筆' },
                                ] as const).map(style => (
                                  <button
                                    key={style.key}
                                    onClick={() => setAnalyzePromptDetail(style.key)}
                                    className={`px-2.5 py-1 rounded text-xs font-medium transition-colors border ${
                                      analyzePromptDetail === style.key
                                        ? 'bg-teal-500 text-white border-teal-500'
                                        : 'bg-muted text-muted-foreground border-border hover:border-teal-400 hover:text-teal-600'
                                    }`}
                                  >{style.label}</button>
                                ))}
                              </div>
                            )}
                            {isQuizPromptMode === false && (
                              <div className="flex rounded border border-border overflow-hidden text-xs font-medium">
                                {([
                                  { key: 'brief', label: '精簡' },
                                  { key: 'detail', label: '詳細' },
                                  { key: 'plain', label: '🔁 白話文' },
                                  { key: 'keypoints', label: '🎯 考點' },
                                  { key: 'mnemonic', label: '📋 摘要重點' },
                                ] as const).map(opt => (
                                  <button
                                    key={opt.key}
                                    onClick={() => setAnalyzePromptDetail(opt.key)}
                                    className={`px-2.5 py-1 transition-colors border-r border-border last:border-r-0 ${
                                      analyzePromptDetail === opt.key ? 'bg-blue-500 text-white' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                                    }`}
                                  >{opt.label}</button>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-1.5">
                            {/* 第一行：貼回AI筆記（全寬） */}
                            {showAiNoteTools && (
                            <button
                              className={`flex items-center justify-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-colors w-full ${
                                rightPanelMode === 'pasteNote'
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-800/40 border border-emerald-400'
                              }`}
                              onClick={() => {
                                setShowPageTextDialog(false);
                                setIsTextSelectDialog(false);
                                setRightPanelMode('pasteNote');
                                setShowChat(true);
                                localStorage.setItem('ibrain_show_chat_panel', 'true');
                                if (pasteNoteSplitView === 'pdf') {
                                  setPasteNoteSplitView(isTouchDevice ? 'notes' : 'split');
                                }
                                if (pasteNoteCards.length === 0) {
                                  setPasteNoteCards([{ id: Date.now().toString(), title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
                                }
                              }}
                              title="關閉視窗並開啟貼回AI筆記面板"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>
                              📝 貼回AI筆記
                            </button>
                            )}
                            {/* 第二行：複製圖片 + 複製 Prompt 並排 */}
                            <div className="flex gap-1.5">
                            {!isTextSelectDialog && (
                            <button
                              className="flex-1 flex items-center justify-center gap-1 text-[11px] px-2 py-1 rounded bg-blue-500 hover:bg-blue-600 text-white font-medium transition-colors"
                              onClick={async () => {
                                if (!ocrScreenshotDataUrl) return;
                                try {
                                  const blob = dataUrlToBlob(ocrScreenshotDataUrl);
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
                            )}
                            <button
                              className="flex-1 flex items-center justify-center gap-1 text-[11px] px-2 py-1 rounded bg-white/70 dark:bg-black/20 border border-current/20 hover:bg-white dark:hover:bg-black/30 font-medium transition-colors"
                              onClick={async () => {
                                try {
                                  const copyText = isTextSelectDialog ? (() => {
                                    const tokenStr2 = importToken ? importToken : '';
                                    const sel = editedPageText.trim();
                                    return isQuizPromptMode === 'choice'
                                      ? `請根據以下文字出選擇題，只處理題目和四個選項都完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["選項一的內容","選項二的內容","選項三的內容","選項四的內容"],"ans":"A","explain":"解析說明","_token":"${tokenStr2}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。\n\n文字內容：\n${sel}`
                                      : isQuizPromptMode === 'generate'
                                      ? `請根據以下文字出一道選擇題。只呈現「題目」和「四個選項（A/B/C/D）」，不要附上答案和解析（讓學生先作答）。所有文字使用繁體中文。\n\n文字內容：\n${sel}`
                                      : isQuizPromptMode === 'draw' || isQuizPromptMode === 'mindmap'
                                      ? (() => { const styleMap: Record<string,string>={manga:'漫畫',cute:'可愛',illustration:'插畫',realistic:'寫實',sketch:'簡筆',mindmap_manga:'漫畫心智圖',mindmap_cute:'可愛心智圖',mindmap_illustration:'插畫心智圖',mindmap_realistic:'寫實心智圖',mindmap_sketch:'簡筆心智圖'}; const style=styleMap[analyzePromptDetail]??'插畫'; return `本內容為教育學術教材，嚴禁生成任何暴力、色情或敏感內容。請根據以下文字，提取核心概念與層級關係，用${style}風格生成一張視覺化${isQuizPromptMode==='mindmap'?'心智圖':'資訊圖表'}，圖片比例 16:9 橫式。所有文字必須使用繁體中文。\n\n文字內容：\n${sel}`; })()
                                      : analyzePromptDetail === 'brief'
                                      ? `請精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《解析》：（精簡條列解答）\n\n文字內容：\n${sel}`
                                      : analyzePromptDetail === 'plain'
                                      ? `請用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。所有文字必須使用繁體中文。\n\n文字內容：\n${sel}`
                                      : analyzePromptDetail === 'keypoints'
                                      ? `請分析這段內容在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。所有文字必須使用繁體中文。\n\n文字內容：\n${sel}`
                                      : analyzePromptDetail === 'mnemonic'
                                      ? `請用條列式整理出以下內容的摘要，格式如下：《內容摘要》：（條列式列出核心觀念與重點，每點一行，用「▸」開頭，純粹整理內容本身，不提考試、不預測題型）《註意事項》：（列出內容中容易混淆或需要特別注意的地方）所有文字必須使用繁體中文。\n\n文字內容：\n${sel}`
                                      : `請判斷這是「解題題目」還是「觀念說明」，並給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。所有文字使用繁體中文。\n\n文字內容：\n${sel}`;
                                  })() : promptText;
                                  await navigator.clipboard.writeText(copyText);
                                  toast.success(isTextSelectDialog ? 'Prompt 已複製！貼到 AI 輸入框即可 ✅' : 'Prompt 已複製！貼到 AI 輸入框後，再貼上圖片送出 ✅', { duration: 2500 });
                                } catch {
                                  toast.success(isTextSelectDialog ? 'Prompt 已複製！貼到 AI 輸入框即可 ✅' : 'Prompt 已複製！貼到 AI 輸入框後，再貼上圖片送出 ✅', { duration: 2500 });
                                }
                              }}
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg>
                              複製 Prompt
                            </button>
                            </div>{/* end 複製圖片+複製Prompt row */}
                          </div>{/* end flex-col */}
                        </div>
                        <div className="font-mono text-[10px] leading-relaxed bg-white/50 dark:bg-black/20 rounded p-2 max-h-20 overflow-y-auto whitespace-pre-wrap break-all select-all">{promptText}</div>
                        {/* 選擇題模式：貼入我的題庫按鈕 */}
                        {isQuizPromptMode === 'choice' && (
                          <button
                            className="mt-2 w-full flex items-center justify-center gap-2 text-xs px-3 py-2 rounded-lg font-medium bg-emerald-500 hover:bg-emerald-600 text-white transition-colors"
                            onClick={async () => {
                              let clipText = '';
                              try { clipText = await navigator.clipboard.readText(); } catch {}
                              setPasteJsonText(clipText);
                              setPasteMode(myBanks.filter(b => b.questionType === 'choice').length > 0 ? 'existing' : 'new');
                              const firstChoiceBank = myBanks.find(b => b.questionType === 'choice');
                              setPasteToBankId(firstChoiceBank ? firstChoiceBank.id : null);
                              const defaultTitle = selectedBook?.title
                                ? `${selectedBook.title}${selectedChapterTitle ? ` - ${selectedChapterTitle}` : ''} 選擇題`
                                : 'AI 截圖選擇題';
                              setPasteNewBankTitle(defaultTitle);
                              setShowPasteToBank(true);
                            }}
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>
                            📥 貼入我的題庫
                          </button>
                        )}
                      </div>
                    );
                  })()}

                  {/* 框選文字模式：顯示可編輯的文字內容 */}
                  {false && isTextSelectDialog && (
                    <textarea
                      className="w-full h-32 text-sm p-3 rounded-lg border border-border bg-muted/30 resize-none focus:outline-none focus:ring-2 focus:ring-violet-400/50 font-mono leading-relaxed"
                      value={editedPageText}
                      onChange={e => setEditedPageText(e.target.value)}
                      placeholder="框選的文字內容..."
                    />
                  )}

                </div>
              ) : (isFetchingPageText || isOcrLoading) ? (
                <div className="flex items-center justify-center h-40 text-muted-foreground text-sm">
                  <svg className="w-5 h-5 animate-spin mr-2" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                  {isOcrLoading ? 'AI 正在辨識截圖文字...' : '正在擷取文字...'}
                </div>
              ) : !editedPageText && !isOcrScreenshot ? (
                <div className="flex flex-col items-center justify-center h-40 text-muted-foreground text-sm gap-3">
                  <svg className="w-10 h-10 opacity-20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                  <p className="text-center">請點選右上角「<span className="text-violet-600 font-medium">重新擷取</span>」來取得本頁文字內容</p>
                </div>
              ) : !isOcrScreenshot ? (
                <textarea
                  className="w-full h-64 text-sm p-3 rounded-lg border border-border bg-muted/30 resize-none focus:outline-none focus:ring-2 focus:ring-violet-400/50 font-mono leading-relaxed"
                  value={editedPageText}
                  onChange={e => setEditedPageText(e.target.value)}
                  placeholder="文字擷取後會顯示在這裡，可以編輯或刪除不需要的部分..."
                />
              ) : null}
            </div>

            {/* 加入下一頁按鈕 */}
            {!isOcrScreenshot && !isTextSelectDialog && <div className="px-4 pb-2 flex-shrink-0">
              <button
                className={`text-xs px-3 py-1.5 rounded-lg font-medium flex items-center gap-1 transition-colors ${
                  pageTextNextPageAdded || isFetchingNextPage
                    ? 'bg-muted text-muted-foreground cursor-not-allowed'
                    : 'bg-blue-500 text-white hover:bg-blue-600'
                }`}
                disabled={pageTextNextPageAdded || isFetchingNextPage || isFetchingPageText}
                onClick={() => {
                  if (pageTextNextPageAdded) return;
                  setIsFetchingNextPage(true);
                  getPageFullTextMutation.mutate(
                    { bookId, page: currentPage + 1 },
                    {
                      onSuccess: (data) => {
                        setEditedPageText(prev => prev + '\n\n--- 第 ' + (currentPage + 1) + ' 頁 ---\n\n' + data.text);
                        setPageTextNextPageAdded(true);
                        setIsFetchingNextPage(false);
                      },
                      onError: () => {
                        toast.error('下一頁擷取失敗');
                        setIsFetchingNextPage(false);
                      },
                    }
                  );
                }}
              >
                {isFetchingNextPage ? (
                  <><svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>擷取中...</>
                ) : pageTextNextPageAdded ? (
                  <><svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>已加入第 {currentPage + 1} 頁（最多兩頁）</>
                ) : (
                  <><svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>加入下一頁（第 {currentPage + 1} 頁）</>
                )}
              </button>
            </div>}

            {/* AI 按鈕列 */}
            <div className={`px-4 pb-4 flex-shrink-0 ${(isTextSelectDialog || (isOcrScreenshot && !showScreenshotAdvanced)) ? 'hidden' : ''}`}>
              {isOcrScreenshot && isQuizPromptMode === 'essay' && (
                <div className="text-[10px] text-amber-600 dark:text-amber-400 mb-1.5 flex items-center gap-1">
                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd"/></svg>
                  ⭐ 申論題表格支援最佳：Grok &gt; Claude &gt; ChatGPT
                </div>
              )}
              {isQuizPromptMode === 'draw' && (
                <div className="text-[10px] text-blue-600 dark:text-blue-400 mb-1.5 flex items-center gap-1">
                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd"/></svg>
                  🎨 選風格 → 點 AI 按鈕，自動複製 Prompt+截圖貼到外部 AI 即可生成！ChatGPT 效果最好，Gemini 免費無限
                </div>
              )}
              <div className="text-[10px] text-muted-foreground mb-2">點任一 AI 按鈕，自動複製文字並開啟該 AI</div>
              <div className="flex flex-wrap gap-2">
                {EXTERNAL_AIS.filter(ai => {
                  if (!ai.hidden) {
                    // 畫圖模式：只顯示 Google、Gemini、ChatGPT
                    if (isQuizPromptMode === 'draw') {
                      return ['google_ai', 'gemini', 'chatgpt'].includes(ai.key);
                    }
                    // 申論題截圖模式：只顯示 Grok、Claude、ChatGPT
                    if (isOcrScreenshot && isQuizPromptMode === 'essay') {
                      return ['grok', 'claude', 'chatgpt'].includes(ai.key);
                    }
                    return true;
                  }
                  return false;
                }).sort((a, b) => {
                  // 畫圖模式：依 Google > Gemini > ChatGPT 排序
                  if (isQuizPromptMode === 'draw') {
                    const order = ['google_ai', 'gemini', 'chatgpt'];
                    return order.indexOf(a.key) - order.indexOf(b.key);
                  }
                  // 申論題模式：依 Grok > Claude > ChatGPT 排序
                  if (isOcrScreenshot && isQuizPromptMode === 'essay') {
                    const order = ['grok', 'claude', 'chatgpt'];
                    return order.indexOf(a.key) - order.indexOf(b.key);
                  }
                  return 0;
                }).map(ai => (
                  <button
                    key={ai.key}
                    className={`flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg font-medium text-white ${ai.color} ${ai.hoverColor} transition-colors`}
                    onClick={async () => {
                      if (isOcrScreenshot && ocrScreenshotDataUrl) {
                        // 截圖模式：先同步開啟視窗（iOS Safari 要求在同步事件中執行），再 async 複製圖片
                        const tokenStr = importToken ? importToken : '';
                        const ocrPrompt = isQuizPromptMode === 'choice'
                          ? `請辨識圖片中的選擇題，只處理題目和四個選項都完整的題目，忽略不完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["\u9078\u9805\u4e00\u7684\u5167\u5bb9","\u9078\u9805\u4e8c\u7684\u5167\u5bb9","\u9078\u9805\u4e09\u7684\u5167\u5bb9","\u9078\u9805\u56db\u7684\u5167\u5bb9"],"ans":"A","explain":"解析說明","_token":"${tokenStr}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。4) 題目中如有表格，必須用 HTML <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;"> 格式輸出，禁止用空格模擬對齊。`
                          : isQuizPromptMode === 'essay'
                          ? '請將圖片中的所有文字與表格完整辨識，規則如下：\n1. 【純文字段落】：完整保留原文，不増刪任何文字。\n2. 【表格】：必須使用 HTML 格式輸出，格式如下：\n<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;">\n  <thead><tr style="background:#f0f0f0;"><th>欄位一</th><th>欄位二</th></tr></thead>\n  <tbody><tr><td>資料</td><td>資料</td></tr></tbody>\n</table>\n3. 禁止用空格或 Tab 模擬表格對齊，所有表格一律用 HTML <table> 輸出。\n4. 只輸出辨識後的文字與 HTML 表格，不要加任何說明、標題或前言。'
                          : isQuizPromptMode === 'mindmap'
                          ? (() => {
                              const mindmapPrompts: Record<string, string> = {
                                mindmap_manga: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用漫畫風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                                mindmap_cute: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用可愛風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                                mindmap_illustration: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用插畫風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                                mindmap_realistic: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用寫實風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                                mindmap_sketch: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用簡筆風格生成一張視覺化心智圖圖片，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                              };
                              return mindmapPrompts[analyzePromptDetail] ?? mindmapPrompts['mindmap_manga'];
                            })()
                          : isQuizPromptMode === 'draw'
                          ? (() => {
              const drawPrompts: Record<string, string> = {
                manga: '請以教育漫畫方式呈現，禁止描繪任何暴力或敏感畫面，所有人物以抽象圖示或卡通形式呈現。\n\n請先辨識圖片中的文字內容，提取核心概念（概念名稱、重點術語、邏輯關係），再用日式漫畫風格重新詮釋。版面結構：橫向三格漫畫分格（16:9 橫式），每格對應一個核心概念；若概念超過三個，改用上下兩排各三格（共六格）。每格內容：大圖示（置中）加概念名稱（粗體）加重點術語加一句話說明加對話氣泡標注關鍵術語。風格：清晰漫畫線條、每格不同背景色（淡藍/淡綠/淡橙）、繁體中文標注、白色外框。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。輸出格式：16:9 橫式，1920x1080 以上，禁止直式或正方形構圖。',
                cute: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用可愛風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                illustration: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用插畫風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                realistic: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用寫實風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                sketch: '本圖片為教育學術教材，嚴禁生成任何暴力、色情或敏感內容，所有人物以抽象圖示呈現。請辨識圖片中的文字內容，提取核心概念與層級關係，用簡筆風格生成一張視覺化資訊圖表，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
              };
              return drawPrompts[analyzePromptDetail] ?? drawPrompts['illustration'];
                            })()
                          : analyzePromptDetail === 'brief'
                          ? '請先辨識圖片中的文字內容，將辨識結果完整列出。再精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（精簡條列解答）'
                          : analyzePromptDetail === 'plain'
                          ? '你是一位台灣國家考試補習班的資深老師，正在幫學生製作白話文複習講義。請辨識這張教材截圖中的文字，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。'
                          : analyzePromptDetail === 'keypoints'
                          ? '你是一位台灣國家考試補習班的資深老師，正在幫學生整理考試重點。請辨識這張教材截圖中的文字，分析在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。'
                          : isQuizPromptMode === 'generate'
                          ? '請辨識圖片中的文字內容，根據此內容出一道選擇題。只呈現「題目」和「四個選項（A/B/C/D）」，不要附上答案和解析（讓學生先作答）。所有文字使用繁體中文。'
                          : '請先辨識圖片中的文字內容，將辨識結果完整列出。再判斷這是「解題題目」還是「觀念說明」，並給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。回答格式：《辨識文字》：（完整列出圖片文字）《解析》：（解題或觀念說明）';
                        // draw/mindmap 模式用 baseUrl（不帶 ?q=，不自動送出），其他模式用 url(ocrPrompt)
                        const openUrl = (isQuizPromptMode === 'draw' || isQuizPromptMode === 'mindmap') ? ai.baseUrl : ai.url(ocrPrompt);
                        // 先同步開視窗（iOS Safari 不攔截）
                        const newWin = window.open(openUrl, '_blank');
                        // 再 async 複製截圖到剪貼簿
                        try {
                          const blob = dataUrlToBlob(ocrScreenshotDataUrl);
                          if (isQuizPromptMode === 'draw') {
                            // draw 模式：先複製圖片到剪貼簿（讓使用者貼圖後再手動貼 Prompt）
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                          } else {
                            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                          }
                          toast.success(
                            isQuizPromptMode === 'choice'
                              ? `截圖已複製！在 ${ai.label} 貼上圖片，AI 回傳 JSON 後複製存入選擇題題庫 ☑️`
                              : isQuizPromptMode === 'essay'
                              ? `截圖已複製！在 ${ai.label} 貼上圖片，AI 辨識文字後複製貼入申論題庫 📝`
                              : isQuizPromptMode === 'draw'
                              ? ai.key === 'gemini'
                                ? `Prompt 已複製！請在 Gemini 輸入框點選「🖐 生成」tag，再貼上 Prompt 生成「${{ manga: '🎭漫畫', cute: '🌸可愛', illustration: '🖼️插畫', realistic: '📸寫實', sketch: '✏️簡筆' }[analyzePromptDetail] ?? '插畫'}」風格圖 🎨`
                                : ai.key === 'google_ai'
                                ? `Prompt 已複製！請在 Google AI 搜尋框貼上 Prompt，點「生成圖片」即可 🎨`
                                : `截圖 + Prompt 已複製！在 ${ai.label} 貼上圖片即可生成「${{ manga: '🎭漫畫', cute: '🌸可愛', illustration: '🖼️插畫', realistic: '📸寫實', sketch: '✏️簡筆' }[analyzePromptDetail] ?? '插畫'}」風格圖 🎨`
                              : isQuizPromptMode === 'generate'
                              ? `截圖已複製！在 ${ai.label} 貼上圖片 + Prompt 1，AI 出題後再用 Prompt 2 轉 JSON 📝`
                              : `截圖已複製！在 ${ai.label} 貼上圖片後送出！`,
                            { duration: 3000 }
                          );
                        } catch {
                          toast.warning(`開啟 ${ai.label}，請手動貼上截圖圖片`, { duration: 2500 });
                        }
                        if (!newWin) {
                          // 視窗被攔截（例如 iOS Safari 嚴格模式），改用 location.href
                          window.location.href = openUrl;
                        }
                        // 截圖模式：不關閉視窗，讓使用者可繼續複製 prompt 或選其他 AI
                        return;
                      }
                      // 框選文字模式：用 Prompt 模式建構文字 Prompt
                      const selectedText = editedPageText.trim();
                      if (!selectedText) { toast.error('沒有文字可複製'); return; }
                      const tokenStr2 = importToken ? importToken : '';
                      const textPrompt = isQuizPromptMode === 'choice'
                        ? `請根據以下文字出選擇題，只處理題目和四個選項都完整的題目。請回傳 JSON 陣列格式（不要有其他說明文字）：\n[{"q":"題目文字（不含選項），如有表格用 HTML <table> 輸出","opts":["選項一的內容","選項二的內容","選項三的內容","選項四的內容"],"ans":"A","explain":"解析說明","_token":"${tokenStr2}"}]\n注意：1) opts 陣列中每個選項只寫選項內容，不要包含 A. B. C. D. 前綴。 2) ans 只填選項字母（A/B/C/D），explain 請給出詳細解析。3) 每一題都必須包含 _token 欄位，內容不變。\n\n文字內容：\n${selectedText}`
                        : isQuizPromptMode === 'generate'
                        ? `請根據以下文字出一道選擇題。只呈現「題目」和「四個選項（A/B/C/D）」，不要附上答案和解析（讓學生先作答）。所有文字使用繁體中文。\n\n文字內容：\n${selectedText}`
                        : isQuizPromptMode === 'draw' || isQuizPromptMode === 'mindmap'
                        ? (() => {
                            const styleMap: Record<string, string> = {
                              manga: '漫畫', cute: '可愛', illustration: '插畫', realistic: '寫實', sketch: '簡筆',
                              mindmap_manga: '漫畫心智圖', mindmap_cute: '可愛心智圖', mindmap_illustration: '插畫心智圖',
                              mindmap_realistic: '寫實心智圖', mindmap_sketch: '簡筆心智圖',
                            };
                            const style = styleMap[analyzePromptDetail] ?? '插畫';
                            return `本內容為教育學術教材，嚴禁生成任何暴力、色情或敏感內容。請根據以下文字，提取核心概念與層級關係，用${style}風格生成一張視覺化${isQuizPromptMode === 'mindmap' ? '心智圖' : '資訊圖表'}，圖片比例 16:9 橫式。所有文字必須使用繁體中文。\n\n文字內容：\n${selectedText}`;
                          })()
                        : analyzePromptDetail === 'brief'
                        ? `請精簡給出解答或觀念重點，不需要長篇說明，直接條列關鍵步驟或結論。回答格式：《解析》：（精簡條列解答）\n\n文字內容：\n${selectedText}`
                        : analyzePromptDetail === 'plain'
                        ? `請用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。所有文字必須使用繁體中文。\n\n文字內容：\n${selectedText}`
                        : analyzePromptDetail === 'keypoints'
                        ? `請分析這段內容在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。所有文字必須使用繁體中文。\n\n文字內容：\n${selectedText}`
                        : `請判斷這是「解題題目」還是「觀念說明」，並給出對應的詳細解析（解題題目請給出解題思路與正確答案；觀念說明請給出重點整理與應用說明）。所有文字使用繁體中文。\n\n文字內容：\n${selectedText}`;
                      // draw/mindmap 模式用 baseUrl，其他用 url(textPrompt)
                      const openUrlText = (isQuizPromptMode === 'draw' || isQuizPromptMode === 'mindmap') ? ai.baseUrl : ai.url(textPrompt);
                      const newWin = window.open(openUrlText, '_blank');
                      try {
                        await navigator.clipboard.writeText(textPrompt);
                        toast.success(`Prompt 已複製！開啟 ${ai.label}，貼上即可 ✅`, { duration: 2500 });
                      } catch {
                        toast.success(`Prompt 已複製！開啟 ${ai.label}，貼上即可 ✅`, { duration: 2500 });
                      }
                      if (!newWin) {
                        window.location.href = openUrlText;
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
              {isOcrScreenshot && isQuizPromptMode !== 'draw' && (
                <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1">
                  ⚠️ 若 ChatGPT 顯示「可能違反使用政策」，請改用 <strong>Claude</strong> 或 <strong>Gemini</strong>，對考試題目截圖不會攔截。
                </p>
              )}
              <p className="text-[10px] text-muted-foreground mt-2">{isOcrScreenshot ? isQuizPromptMode === 'draw' ? <>🎨 <b>Gemini</b>：輸入框點「🖐 生成」tag 再貼 Prompt｜<b>ChatGPT</b>：貼 Prompt 後再貼圖片一起送出</> : <>📸 先「複製 Prompt」貼到 AI 輸入框，再「複製圖片」貼到 AI 對話框一起送出。選擇題回傳 JSON 後複製，到「我的題庫」貼入儲存！</> : isTextSelectDialog ? <>📝 點 AI 按鈕，自動複製 Prompt 並開啟 AI，貼上即可！選擇題回傳 JSON 後複製，到「我的題庫」貼入儲存！</> : <>ℹ️ 文字已複製到剪貼簿，在 AI 話框直接貼上（Ctrl+V / 長按貼上）即可。</>}</p>

              {/* ── AI 工具箱 ─────────────────────────────────────── */}
              {false && <div className="mt-3 border-t border-border pt-3">
                <button
                  className="w-full flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => { setShowToolbox(v => !v); setToolboxTool(null); setToolboxInputA(''); setToolboxInputB(''); }}
                >
                  <span className="flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                    ✨ AI 工具箱
                  </span>
                  <svg className={`w-3.5 h-3.5 transition-transform ${showToolbox ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </button>

                {showToolbox && (
                  <div className="mt-2 space-y-2">
                    {/* 截圖類工具（需要截圖） */}
                    {isOcrScreenshot && (
                      <div>
                        <p className="text-[10px] text-muted-foreground mb-1.5 font-medium">📸 截圖工具（需先截圖）</p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { key: 'compare', icon: '🗂️', label: '比較表' },
                            { key: 'timeline', icon: '📊', label: '時間軸' },
                            { key: 'keypoints', icon: '🎯', label: '考點整理' },
                            { key: 'rephrase', icon: '🔁', label: '換個說法' },
                          ].map(tool => (
                            <button
                              key={tool.key}
                              className={`flex flex-col items-center gap-1 py-2 px-1 rounded-lg text-[10px] font-medium border transition-colors ${
                                toolboxTool === tool.key
                                  ? 'bg-orange-500 text-white border-orange-500'
                                  : 'bg-card text-muted-foreground border-border hover:border-orange-400 hover:text-orange-600'
                              }`}
                              onClick={() => setToolboxTool(toolboxTool === tool.key ? null : tool.key)}
                            >
                              <span className="text-base leading-none">{tool.icon}</span>
                              {tool.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 文字輸入類工具 */}
                    <div>
                      <p className="text-[10px] text-muted-foreground mb-1.5 font-medium">💬 文字工具（直接輸入）</p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { key: 'quiz', icon: '🧪', label: '出題練習' },
                          { key: 'essay', icon: '📝', label: '申論架構' },
                          { key: 'statute', icon: '🔍', label: '條文速查' },
                          { key: 'pk', icon: '⚔️', label: '概念 PK' },
                        ].map(tool => (
                          <button
                            key={tool.key}
                            className={`flex flex-col items-center gap-1 py-2 px-1 rounded-lg text-[10px] font-medium border transition-colors ${
                              toolboxTool === tool.key
                                ? 'bg-indigo-500 text-white border-indigo-500'
                                : 'bg-card text-muted-foreground border-border hover:border-indigo-400 hover:text-indigo-600'
                            }`}
                            onClick={() => { setToolboxTool(toolboxTool === tool.key ? null : tool.key); setToolboxInputA(''); setToolboxInputB(''); }}
                          >
                            <span className="text-base leading-none">{tool.icon}</span>
                            {tool.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 工具詳細面板 */}
                    {toolboxTool && (() => {
                      // 截圖類 Prompt
                      const screenshotPrompts: Record<string, string> = {
                        compare: '請辨識圖片中的文字內容，提取所有核心概念，用表格形式做深度比較分析（包含定義、構成要件、重點要點、常見考點），圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                        timeline: '請辨識圖片中的文字內容，提取時間順序或程序步驟，生成一張橫式時間軸或流程圖，圖片比例 16:9 橫式，若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                        keypoints: '你是一位台灣國家考試補習班的資深老師，正在幫學生整理考試重點。請辨識這張教材截圖中的文字，分析在考試中最可能出現的考點，列出：1.高頻考點 2.常見題型 3.答題關鍵字 4.易混淆概念提醒。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                        rephrase: '你是一位台灣國家考試補習班的資深老師，正在幫學生製作白話文複習講義。請辨識這張教材截圖中的文字，用白話文重新解釋每個概念，讓初學者也能理解，並舉一個生活中的實際例子說明。若有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。',
                      };

                      // 文字輸入類 Prompt 生成
                      const getTextPrompt = () => {
                        const a = toolboxInputA.trim();
                        const b = toolboxInputB.trim();
                        if (toolboxTool === 'quiz') {
                          return a ? `請針對「${a}」這個概念，出 3 道國家考試風格的選擇題，每題附上四個選項（A/B/C/D）、正確答案及詳細解析。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。` : '';
                        }
                        if (toolboxTool === 'essay') {
                          return a ? `請針對以下申論題，提供完整的答題架構框架：

題目：${a}

請給出：1.破題方向 2.答題架構（各段落標題與重點）3.關鍵法條引用 4.結論寫法。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。` : '';
                        }
                        if (toolboxTool === 'statute') {
                          return a ? `請解釋「${a}」的內容，包含：1.條文原文 2.白話解釋 3.立法目的 4.實際案例 5.相關考點與易混淆條文。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。` : '';
                        }
                        if (toolboxTool === 'pk') {
                          return (a && b) ? `請深度比較「${a}」與「${b}」的異同，包含：1.定義 2.構成要件 3.法律效果 4.條文依據 5.常見考點 6.最後用表格整理異同。若圖片中有英文文字，請以中英對照方式呈現（英文原文 + 繁體中文翻譯）。所有文字必須使用繁體中文。` : '';
                        }
                        return '';
                      };

                      const isScreenshotTool = ['compare', 'timeline', 'keypoints', 'rephrase'].includes(toolboxTool);
                      const isTextTool = ['quiz', 'essay', 'statute', 'pk'].includes(toolboxTool);
                      const toolPrompt = isScreenshotTool ? screenshotPrompts[toolboxTool] : getTextPrompt();
                      const canSend = isScreenshotTool ? true : toolPrompt.length > 0;

                      const toolLabels: Record<string, string> = {
                        compare: '🗂️ 比較表', timeline: '📊 時間軸', keypoints: '🎯 考點整理', rephrase: '🔁 換個說法',
                        quiz: '🧪 出題練習', essay: '📝 申論架構', statute: '🔍 條文速查', pk: '⚔️ 概念 PK',
                      };

                      const aiList = EXTERNAL_AIS.filter(ai => !ai.hidden && ['chatgpt', 'gemini', 'google_ai', 'claude', 'grok'].includes(ai.key));

                      return (
                        <div className="bg-muted/40 rounded-lg p-3 space-y-2">
                          <p className="text-xs font-semibold text-foreground">{toolLabels[toolboxTool]}</p>

                          {/* 文字輸入類：顯示輸入框 */}
                          {isTextTool && (
                            <div className="space-y-1.5">
                              <input
                                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                placeholder={
                                  toolboxTool === 'pk' ? '概念 A（例：正當防衛）' :
                                  toolboxTool === 'quiz' ? '輸入概念名稱（例：正當防衛）' :
                                  toolboxTool === 'essay' ? '輸入申論題題目' :
                                  '輸入條文號碼或名稱（例：刑法第23條）'
                                }
                                value={toolboxInputA}
                                onChange={e => setToolboxInputA(e.target.value)}
                              />
                              {toolboxTool === 'pk' && (
                                <input
                                  className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                  placeholder="概念 B（例：緊急避難）"
                                  value={toolboxInputB}
                                  onChange={e => setToolboxInputB(e.target.value)}
                                />
                              )}
                            </div>
                          )}

                          {/* 截圖類：顯示 Prompt 預覽 */}
                          {isScreenshotTool && (
                            <p className="text-[10px] text-muted-foreground bg-background rounded p-2 border border-border leading-relaxed line-clamp-3">{toolPrompt}</p>
                          )}

                          {/* AI 按鈕 */}
                          <div className="flex flex-wrap gap-1.5">
                            {aiList.map(ai => (
                              <button
                                key={ai.key}
                                disabled={!canSend}
                                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-white text-[10px] font-medium disabled:opacity-40 transition-colors"
                                style={{ backgroundColor: ai.color }}
                                onClick={() => {
                                  if (!canSend) return;
                                  if (isScreenshotTool) {
                                    // 截圖類：複製圖片 + Prompt，開啟 AI
                                    navigator.clipboard.writeText(toolPrompt).catch(() => {});
                                    if (ocrScreenshotDataUrl) {
                                      try {
                                        const blob = dataUrlToBlob(ocrScreenshotDataUrl);
                                        navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {});
                                      } catch {}
                                    }
                                    window.open(ai.baseUrl, '_blank');
                                    toast.success(`Prompt 已複製！在 ${ai.label} 貼上圖片後再貼 Prompt 送出 📸`, { duration: 3000 });
                                  } else {
                                    // 文字類：複製 Prompt，開啟 AI
                                    const url = toolPrompt.length > 500 ? ai.baseUrl : ai.url(toolPrompt);
                                    window.open(url, '_blank');
                                    navigator.clipboard.writeText(toolPrompt).catch(() => {});
                                    if (toolPrompt.length > 500) {
                                      toast.success(`Prompt 已複製！在 ${ai.label} 貼上即可 💬`, { duration: 3000 });
                                    }
                                  }
                                }}
                              >
                                <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor"><path d={ai.icon} /></svg>
                                {ai.label}
                              </button>
                            ))}
                          </div>
                          {isScreenshotTool && <p className="text-[10px] text-muted-foreground">📸 點 AI 按鈕 → 自動複製 Prompt+截圖 → 貼上圖片即可生成！</p>}
                          {isTextTool && !canSend && <p className="text-[10px] text-orange-500">請先填入{toolboxTool === 'pk' ? '兩個概念' : '內容'}後再點 AI 按鈕</p>}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>}
            </div>
          </div>
        </div>
      )}

      {/* 截圖放大模態（智能書本） */}
      {showChapterScreenshotZoom && ocrScreenshotDataUrl && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4" onClick={() => setShowChapterScreenshotZoom(false)}>
          <div className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center" onClick={e => e.stopPropagation()}>
            <button onClick={() => setShowChapterScreenshotZoom(false)} className="absolute -top-10 right-0 text-white hover:text-gray-300 text-sm flex items-center gap-1">
              ✕ 關閉
            </button>
            <img src={ocrScreenshotDataUrl} alt="截圖放大" className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl" />
            <button
              className="mt-3 flex items-center gap-1.5 text-sm text-white bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg"
              onClick={() => { setShowChapterScreenshotZoom(false); setScreenshotCropSrc(ocrScreenshotDataUrl); }}
            >
              ✂️ 框選此圖的區域
            </button>
          </div>
        </div>
      )}

      {/* 截圖二次框選裁切（ImageEditorModal） */}
      {screenshotCropSrc && (
        <React.Suspense fallback={null}>
          <ImageEditorModal
            src={screenshotCropSrc}
            showActionChoice={false}
            onConfirm={async (croppedDataUrl) => {
              setScreenshotCropSrc(null);
              setOcrScreenshotDataUrl(croppedDataUrl);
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
        </React.Suspense>
      )}

      {/* 貼入我的題庫對話框 */}
      {showPasteToBank && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4" onClick={() => setShowPasteToBank(false)}>
          <div className="bg-background border border-border rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div>
                <h3 className="font-semibold text-foreground">📥 貼入我的題庫</h3>
                {selectedBook?.title && (
                  <p className="text-xs text-muted-foreground mt-0.5">來源：{selectedBook.title}{selectedChapterTitle ? ` - ${selectedChapterTitle}` : ''}</p>
                )}
              </div>
              <button onClick={() => setShowPasteToBank(false)} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 存入方式切換 */}
              <div className="flex gap-2">
                <button
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    pasteMode === 'new' ? 'bg-amber-500 text-white border-amber-500' : 'bg-card text-muted-foreground border-border hover:border-amber-400'
                  }`}
                  onClick={() => setPasteMode('new')}
                >新建題庫</button>
                <button
                  className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    pasteMode === 'existing' ? 'bg-amber-500 text-white border-amber-500' : 'bg-card text-muted-foreground border-border hover:border-amber-400'
                  }`}
                  onClick={() => setPasteMode('existing')}
                  disabled={myBanks.filter(b => b.questionType === 'choice').length === 0}
                >存入現有{myBanks.filter(b => b.questionType === 'choice').length === 0 ? '（無）' : ''}</button>
              </div>

              {/* 新建題庫 */}
              {pasteMode === 'new' && (
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">題庫標題</label>
                  <input
                    className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                    value={pasteNewBankTitle}
                    onChange={e => setPasteNewBankTitle(e.target.value)}
                    placeholder="請輸入題庫標題"
                  />
                </div>
              )}

              {/* 選擇現有題庫 */}
              {pasteMode === 'existing' && (
                <div>
                  <label className="text-sm font-medium text-foreground mb-1.5 block">選擇題庫</label>
                  <select
                    className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-muted focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                    value={pasteToBankId ?? ''}
                    onChange={e => setPasteToBankId(Number(e.target.value))}
                  >
                    {myBanks.filter(b => b.questionType === 'choice').map(b => (
                      <option key={b.id} value={b.id}>{b.title}（{b.questionCount} 題）</option>
                    ))}
                  </select>
                </div>
              )}

              {/* JSON 輸入框 */}
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">貼入 AI 回傳的 JSON</label>
                <textarea
                  className="w-full h-40 bg-muted border border-border rounded-xl p-3 text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-amber-400/40"
                  placeholder={'[{"question_number":1,"question":"題目內容","options":{"A":"選項一","B":"選項二","C":"選項三","D":"選項四"},"answer":"A","explanation":"解析","source_page":1}]'}
                  value={pasteJsonText}
                  onChange={e => setPasteJsonText(e.target.value)}
                />
                <button
                  className="mt-1 text-xs text-amber-600 hover:text-amber-700 underline"
                  onClick={async () => {
                    try {
                      const text = await navigator.clipboard.readText();
                      setPasteJsonText(text);
                    } catch {
                      toast.error('無法讀取剪貼簿，請手動貼入');
                    }
                  }}
                >📋 從剪貼簿讀取</button>
              </div>

              {/* 確認按鈕 */}
              <button
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-medium text-sm disabled:opacity-50 transition-colors"
                disabled={appendFromScreenshotMutation.isPending || !pasteJsonText.trim() || (pasteMode === 'new' && !pasteNewBankTitle.trim()) || (pasteMode === 'existing' && !pasteToBankId)}
                onClick={() => {
                  try {
                    // 解析 JSON
                    const rawParsed = JSON.parse(pasteJsonText.trim());
                    if (!Array.isArray(rawParsed) || rawParsed.length === 0) throw new Error('JSON 必須是陣列');
                    const stripOptPrefix = (s: string) => s.replace(/^\s*[A-Da-d][.)\uff09]\s*/, '').trim();
                    const normalizeOptions = (opts: any): string[] => {
                      if (Array.isArray(opts)) return opts.map(stripOptPrefix);
                      if (opts && typeof opts === 'object') {
                        return ['A','B','C','D'].map(k => opts[k] || opts[k.toLowerCase()] || '').filter(Boolean);
                      }
                      return [];
                    };
                    const questions = rawParsed.map((item: any, i: number) => ({
                      questionText: item.q || item.question || item.questionText || `第 ${i + 1} 題`,
                      optionsJson: normalizeOptions(item.opts || item.options || item.choices),
                      answer: item.ans || item.answer || '',
                      explanation: item.explain || item.explanation || item.analysis || '',
                    }));
                    appendFromScreenshotMutation.mutate({
                      bankId: pasteMode === 'existing' ? (pasteToBankId ?? undefined) : undefined,
                      newBankTitle: pasteMode === 'new' ? pasteNewBankTitle.trim() : undefined,
                      bookId: bookId || undefined,
                      chapterId: selectedChapterId ?? undefined,
                      chapterTitle: selectedChapterTitle ?? undefined,
                      bookTitle: selectedBook?.title ?? undefined,
                      questions,
                    });
                  } catch (e: any) {
                    toast.error(`JSON 格式錯誤：${e.message}`);
                  }
                }}
              >
                {appendFromScreenshotMutation.isPending ? '存入中...' : `✅ 存入題庫`}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
// ─── 點數顯示元件 ─────────────────────────────────────────────────────────────────────────────────
