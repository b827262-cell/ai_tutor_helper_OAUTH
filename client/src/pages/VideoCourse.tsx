import { useState, useRef, useEffect, useCallback } from "react";
import { useIsTouchDevice } from "@/hooks/useMobile";
import React from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import PdfViewer, { type HighlightMark } from "@/components/PdfViewer";
import DrawingCanvas from "@/components/DrawingCanvas";
import {
  ChevronLeft,
  ChevronRight,
  MessageCircleQuestion,
  CheckCircle2,
  Clock,
  BookOpen,
  Video,
  Loader2,
  Send,
  Camera,
  X,
  ImageIcon,
  PanelLeftClose,
  PanelLeftOpen,
  BookText,
  FileText,
  Maximize2,
  Minimize2,
  BookMarked,
  ZoomIn,
  ZoomOut,
  Bot,
  MessageSquare,
  Check,
  ChevronDown,
  Highlighter,
  Pencil,
  Eraser,
  Undo2,
  Hand,
  PenLine,
  Scissors,
  NotebookPen,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { useLocation } from "wouter";
import ImageEditorModal from "@/components/ImageEditorModal";
import VideoPlayer, { type VideoPlayerHandle } from "@/components/VideoPlayer";
import FloatingVideoWindow from "@/components/FloatingVideoWindow";

type View = "courses" | "course-detail" | "unit-player";
type VideoSplitRatio = "3:7" | "1:1" | "7:3";
type PdfPanelSide = "left" | "right";
type PdfPageAlignment = "left" | "center" | "right";

const VIDEO_SPLIT_RATIOS: readonly VideoSplitRatio[] = ["3:7", "1:1", "7:3"];
const DEFAULT_VIDEO_SPLIT_RATIO: VideoSplitRatio = "3:7";
const PDF_PAGE_ALIGNMENT_KEY = "ibrain_pdf_page_alignment";

function getStoredVideoSplitRatio(): VideoSplitRatio {
  const saved = localStorage.getItem("videoCourse_splitRatio") as VideoSplitRatio | null;
  return saved && VIDEO_SPLIT_RATIOS.includes(saved) ? saved : DEFAULT_VIDEO_SPLIT_RATIO;
}

// ==================== 圖片裁切元件 ====================
function ImageCropper({
  src,
  onConfirm,
  onCancel,
}: {
  src: string;
  onConfirm: (croppedDataUrl: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 260, h: 160 });
  const [dragging, setDragging] = useState<null | { type: string; startX: number; startY: number; origCrop: typeof crop }>(null);
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      // 全螢幕模式：取得容器實際寬度，最大不超過可用寬度
      const containerW = containerRef.current?.parentElement?.clientWidth || window.innerWidth * 0.9;
      const containerH = (window.innerHeight - 200); // 減去標題列和按鈕區高度
      const scaleW = containerW / img.naturalWidth;
      const scaleH = containerH / img.naturalHeight;
      const scale = Math.min(scaleW, scaleH, 1); // 不超過原始大小
      const dispW = Math.round(img.naturalWidth * scale);
      const dispH = Math.round(img.naturalHeight * scale);
      setImgSize({ w: dispW, h: dispH });
      setCrop({ x: 0, y: 0, w: dispW, h: dispH });
    };
    img.src = src;
  }, [src]);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const getHandle = (mx: number, my: number) => {
    const { x, y, w, h } = crop;
    const r = 10;
    if (Math.abs(mx - x) < r && Math.abs(my - y) < r) return "tl";
    if (Math.abs(mx - (x + w)) < r && Math.abs(my - y) < r) return "tr";
    if (Math.abs(mx - x) < r && Math.abs(my - (y + h)) < r) return "bl";
    if (Math.abs(mx - (x + w)) < r && Math.abs(my - (y + h)) < r) return "br";
    if (mx > x && mx < x + w && my > y && my < y + h) return "move";
    return null;
  };

  // 統一取得相對座標（支援 mouse 和 touch）
  const getRelPos = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return { mx: clientX - rect.left, my: clientY - rect.top };
  };

  const startDrag = useCallback((clientX: number, clientY: number) => {
    const pos = getRelPos(clientX, clientY);
    if (!pos) return;
    const handle = getHandle(pos.mx, pos.my);
    if (handle) {
      setDragging({ type: handle, startX: pos.mx, startY: pos.my, origCrop: { ...crop } });
    }
  }, [crop]);

  const moveDrag = useCallback((clientX: number, clientY: number) => {
    if (!dragging) return;
    const pos = getRelPos(clientX, clientY);
    if (!pos) return;
    const dx = pos.mx - dragging.startX;
    const dy = pos.my - dragging.startY;
    const { x, y, w, h } = dragging.origCrop;
    const minSize = 30;
    if (dragging.type === "move") {
      setCrop({
        x: clamp(x + dx, 0, imgSize.w - w),
        y: clamp(y + dy, 0, imgSize.h - h),
        w, h,
      });
    } else if (dragging.type === "tl") {
      const nx = clamp(x + dx, 0, x + w - minSize);
      const ny = clamp(y + dy, 0, y + h - minSize);
      setCrop({ x: nx, y: ny, w: x + w - nx, h: y + h - ny });
    } else if (dragging.type === "tr") {
      const ny = clamp(y + dy, 0, y + h - minSize);
      setCrop({ x, y: ny, w: clamp(w + dx, minSize, imgSize.w - x), h: y + h - ny });
    } else if (dragging.type === "bl") {
      const nx = clamp(x + dx, 0, x + w - minSize);
      setCrop({ x: nx, y, w: x + w - nx, h: clamp(h + dy, minSize, imgSize.h - y) });
    } else if (dragging.type === "br") {
      setCrop({ x, y, w: clamp(w + dx, minSize, imgSize.w - x), h: clamp(h + dy, minSize, imgSize.h - y) });
    }
  }, [dragging, imgSize]);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    startDrag(e.clientX, e.clientY);
  }, [startDrag]);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    moveDrag(e.clientX, e.clientY);
  }, [moveDrag]);

  const onMouseUp = useCallback(() => setDragging(null), []);

  // Touch 事件（PAD 支援）
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    startDrag(t.clientX, t.clientY);
  }, [startDrag]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    moveDrag(t.clientX, t.clientY);
  }, [moveDrag]);

  const onTouchEnd = useCallback(() => setDragging(null), []);

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !imgSize.w) return;
    const scaleX = img.naturalWidth / imgSize.w;
    const scaleY = img.naturalHeight / imgSize.h;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(crop.w * scaleX);
    canvas.height = Math.round(crop.h * scaleY);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, crop.x * scaleX, crop.y * scaleY, crop.w * scaleX, crop.h * scaleY, 0, 0, canvas.width, canvas.height);
    onConfirm(canvas.toDataURL("image/png"));
  };

  const { x, y, w, h } = crop;
  const handles = [
    { id: "tl", cx: x, cy: y },
    { id: "tr", cx: x + w, cy: y },
    { id: "bl", cx: x, cy: y + h },
    { id: "br", cx: x + w, cy: y + h },
  ];

  return (
    <div className="flex flex-col items-center justify-center w-full h-full gap-3 p-4">
      <p className="text-sm text-gray-600 shrink-0">拖曳裁切框調整範圍，確認後送出</p>
      <div
        ref={containerRef}
        className="relative select-none overflow-hidden rounded-lg border border-gray-300 bg-gray-100 shrink-0"

        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={{ width: imgSize.w || "100%", height: imgSize.h || 400, cursor: dragging ? "grabbing" : "crosshair", touchAction: "none" }}
      >
        <img ref={imgRef} src={src} alt="截圖" style={{ width: "100%", height: imgSize.h, display: "block", userSelect: "none", pointerEvents: "none" }} />
        {/* 暗色遮罩 */}
        <svg
          className="absolute inset-0 pointer-events-none"
          style={{ width: imgSize.w, height: imgSize.h }}
          viewBox={`0 0 ${imgSize.w} ${imgSize.h}`}
        >
          <defs>
            <mask id="crop-mask">
              <rect width={imgSize.w} height={imgSize.h} fill="white" />
              <rect x={x} y={y} width={w} height={h} fill="black" />
            </mask>
          </defs>
          <rect width={imgSize.w} height={imgSize.h} fill="rgba(0,0,0,0.45)" mask="url(#crop-mask)" />
          <rect x={x} y={y} width={w} height={h} fill="none" stroke="#f97316" strokeWidth={2} />
          {handles.map(hd => (
            <g key={hd.id}>
              {/* 視覚控制點 */}
              <rect x={hd.cx - 8} y={hd.cy - 8} width={16} height={16} fill="#f97316" rx={3} />
              {/* 改大觸控範圍（透明） */}
              <rect x={hd.cx - 20} y={hd.cy - 20} width={40} height={40} fill="transparent" />
            </g>
          ))}
        </svg>
      </div>
      <div className="flex gap-2">
        <Button className="flex-1 bg-orange-500 hover:bg-orange-600 text-white" onClick={handleConfirm}>
          確認裁切
        </Button>
        <Button variant="outline" className="flex-1" onClick={onCancel}>
          取消
        </Button>
      </div>
    </div>
  );
}

function secToDisplay(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function parseSRT(srtContent: string) {
  const blocks = srtContent.trim().replace(/\r\n/g, "\n").split(/\n\n+/);
  const entries: { startSec: number; endSec: number; text: string }[] = [];
  for (const block of blocks) {
    const lines = block.trim().split("\n");
    if (lines.length < 3) continue;
    const timeLine = lines[1];
    const match = timeLine.match(
      /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/
    );
    if (!match) continue;
    const startSec = parseInt(match[1]) * 3600 + parseInt(match[2]) * 60 + parseInt(match[3]);
    const endSec = parseInt(match[5]) * 3600 + parseInt(match[6]) * 60 + parseInt(match[7]);
    const text = lines.slice(2).join(" ").trim();
    entries.push({ startSec, endSec, text });
  }
  return entries;
}

// ==================== 知識點卡片（含 QA 展開）====================
function KnowledgePointCard({
  kp, idx, isActive, isCompleted, qaList, onSeek
}: {
  kp: { id: number; title: string; summary?: string | null; startSec: number; endSec: number };
  idx: number;
  isActive: boolean;
  isCompleted: boolean;
  qaList: { id: number; questionText: string; referenceAnswer?: string | null }[];
  onSeek: () => void;
}) {
  const [expandedQA, setExpandedQA] = useState<number | null>(null);
  const [showQA, setShowQA] = useState(false);
  return (
    <div className={`rounded-xl border transition-all ${
      isActive ? 'bg-blue-50 border-blue-300 shadow-sm' : 'bg-gray-50 border-gray-200'
    }`}>
      <button
        onClick={onSeek}
        className="w-full text-left p-3"
      >
        <div className="flex items-start gap-2">
          <div className={`flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold shrink-0 mt-0.5 ${
            isActive ? 'bg-blue-500 text-white' : isCompleted ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-600'
          }`}>
            {isCompleted ? <CheckCircle2 className="w-3 h-3" /> : idx + 1}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <p className={`font-medium text-xs leading-snug ${isActive ? 'text-blue-700' : 'text-gray-800'}`}>
                {kp.title}
              </p>
              {isActive && (
                <Badge className="bg-blue-100 text-blue-700 border-blue-200 shrink-0 text-xs px-1 py-0 ml-auto">▶</Badge>
              )}
            </div>
            {kp.summary && (
              <p className="text-xs text-gray-500 mt-0.5 line-clamp-3 leading-relaxed">{kp.summary}</p>
            )}
            <div className="flex items-center gap-1 mt-1 text-xs text-gray-400">
              <Clock className="w-3 h-3" />
              <span>{secToDisplay(kp.startSec)} — {secToDisplay(kp.endSec)}</span>
            </div>
          </div>
        </div>
      </button>
      {/* QA 按鈕 + 展開列表 */}
      {qaList.length > 0 && (
        <div className="border-t border-gray-200">
          <button
            onClick={e => { e.stopPropagation(); setShowQA(!showQA); setExpandedQA(null); }}
            className="w-full flex items-center justify-between px-3 py-1.5 bg-amber-50 hover:bg-amber-100 transition-colors"
          >
            <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <span className="bg-amber-500 text-white rounded px-1 py-0.5 text-xs font-bold">Q&amp;A</span>
            </span>
            <span className="text-amber-500 text-xs">{showQA ? '▲' : '▼'}</span>
          </button>
          {showQA && (
            <div className="px-3 pb-2 pt-1 space-y-1 bg-amber-50/50">
              {qaList.map((qa, qIdx) => (
                <div key={qa.id} className="rounded-lg overflow-hidden border border-amber-100">
                  <button
                    onClick={e => { e.stopPropagation(); setExpandedQA(expandedQA === qa.id ? null : qa.id); }}
                    className="w-full text-left flex items-start gap-1.5 py-1.5 px-2 hover:bg-amber-50 transition-colors"
                  >
                    <span className="bg-orange-500 text-white font-bold text-xs shrink-0 rounded px-1 py-0.5 mt-0.5">Q{qIdx + 1}</span>
                    <span className="text-xs text-gray-700 leading-snug flex-1">{qa.questionText}</span>
                    <span className="text-amber-400 text-xs shrink-0 mt-0.5">{expandedQA === qa.id ? '▲' : '▼'}</span>
                  </button>
                  {expandedQA === qa.id && qa.referenceAnswer && (
                    <div className="mx-2 mb-1.5 px-2 py-1.5 bg-blue-50 rounded-lg border border-blue-200">
                      <span className="bg-blue-500 text-white font-bold text-xs rounded px-1 py-0.5">A</span>
                      <span className="text-xs text-gray-700 ml-1.5 leading-relaxed">{qa.referenceAnswer}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ==================== 影片播放器元件 ====================
function UnitPlayer({ unitId, subjectId, onBack, onNextUnit, initialTimeSec, onOpenHandwriting }: { unitId: number; subjectId?: number; onBack: () => void; onNextUnit?: () => void; initialTimeSec?: number; onOpenHandwriting?: (bgImage?: string, pdfPage?: number) => void }) {
  const { data: unit } = trpc.videoCourseStudent.getUnit.useQuery({ unitId });
  const saveProgress = trpc.videoCourseStudent.saveProgress.useMutation();
  const askQuestion = trpc.videoCourseStudent.askQuestion.useMutation();
  const uploadImageMutation = trpc.storage.uploadImage.useMutation();
  const saveQAMutation = trpc.videoCourseStudent.saveQA.useMutation();
  const uploadQAImageMutation = trpc.videoCourseStudent.uploadQAImage.useMutation();
  const { data: savedQAList, refetch: refetchSavedQA } = trpc.videoCourseStudent.listSavedQA.useQuery({ unitId }, { enabled: !!unitId });
  const deleteSavedQAMutation = trpc.videoCourseStudent.deleteSavedQA.useMutation();
  const { data: randomQuizData, refetch: refetchQuiz } = trpc.videoCourseQuestion.getRandomQuiz.useQuery(
    { unitId, count: 5 },
    { enabled: false } // 只在點擊小測驗時手動觸發
  );
  // 取得類科關聯書本列表（PDF 分割畫面用）
  // 優先使用 props 傳入的 subjectId，fallback 到 unit 資料中的 subjectId（透過 courseId 查詢）
  const effectiveSubjectId = subjectId ?? (unit as any)?.subjectId ?? null;
  const { data: subjectBooks } = trpc.videoCourseStudent.getSubjectBooks.useQuery(
    { subjectId: effectiveSubjectId! },
    { enabled: !!effectiveSubjectId }
  );

  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const [currentSec, setCurrentSec] = useState(0);
  const [showQuestion, setShowQuestion] = useState(false);
  const [questionMode, setQuestionMode] = useState<"text" | "screenshot">("text"); // 區分兩種模式
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [pastedImage, setPastedImage] = useState<{ dataUrl: string; file: File } | null>(null);
  const [croppingImage, setCroppingImage] = useState<string | null>(null); // 待裁切的原始圖
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null); // 截圖模式：裁切後的截圖（始終保留）
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [subtitleFontSize, setSubtitleFontSize] = useState(16); // px
  const [isSaved, setIsSaved] = useState(false); // 是否已收藏
  const [lastImageUrl, setLastImageUrl] = useState<string | undefined>(undefined); // 最後一次問題的截圖 URL
  const [lastQuestion, setLastQuestion] = useState(""); // 最後一次送出的問題文字
  const [showSavedQA, setShowSavedQA] = useState(false); // 收藏查詢面板
  // 左右分欄寬度比例 (知識點側欄 : 影片區)
  const [splitRatio, setSplitRatio] = useState<VideoSplitRatio>(() => getStoredVideoSplitRatio());
  const handleSplitRatio = (r: VideoSplitRatio) => {
    setSplitRatio(r);
    localStorage.setItem('videoCourse_splitRatio', r);
  };
  const playerRef = useRef<HTMLIFrameElement>(null);
  const videoPlayerRef = useRef<VideoPlayerHandle>(null);
  const rightPanelRef = useRef<HTMLDivElement>(null);
  const progressSaved = useRef(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // VideoPlayer seekTo state（用 { sec, ts } 確保重複跳轉同一秒數時也能觸發）
  const [videoSeekTo, setVideoSeekTo] = useState<{ sec: number; ts: number } | undefined>(undefined);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(
    () => parseFloat(localStorage.getItem('videoCourse_playbackRate') || '1')
  );
  const [showEndDialog, setShowEndDialog] = useState(false);
  const [showFloatingVideo, setShowFloatingVideo] = useState(false);
  // 懸浮視窗啟動時暫停原影片，關閉時恢復
  const openFloatingVideo = useCallback(() => {
    videoPlayerRef.current?.pause();
    setShowFloatingVideo(true);
  }, []);
  const closeFloatingVideo = useCallback(() => {
    // 先關閉懸浮視窗（unmount 會自動暫停影片），稍後再恢復主播放器
    setShowFloatingVideo(false);
    // 延遲 100ms 等待 FloatingVideoWindow unmount 完成後再播放主播放器
    videoPlayerRef.current?.pause();
  }, []);
  const [showResumeDialog, setShowResumeDialog] = useState(false); // 繼續播放詢問
  const [resumePositionSec, setResumePositionSec] = useState(0); // 上次播放位置
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // 知識點收起/展開
  const [kpCollapsed, setKpCollapsed] = useState(false);

  // PDF 分割畫面 — 用 subjectId 記憶書籍選擇，用 unitId 記憶版面
  // 優先用 props subjectId，fallback 到 effectiveSubjectId（從 unit 資料異步取得）
  const lsBookKey = effectiveSubjectId ? `vc_book_${effectiveSubjectId}` : null;
  const lsLayoutKey = `vc_layout_${unitId}`;
  const [selectedBookId, setSelectedBookId] = useState<number | null>(() => {
    // 初始化時先用 subjectId（props），若沒有則等 useEffect 從 effectiveSubjectId 讀取
    const initKey = subjectId ? `vc_book_${subjectId}` : null;
    if (!initKey) return null;
    const saved = localStorage.getItem(initKey);
    if (!saved) return null;
    try { const p = JSON.parse(saved); return typeof p.bookId === 'number' ? p.bookId : null; } catch { return null; }
  });
  const [pdfMode, setPdfMode] = useState<"video-only" | "split" | "pdf-only">(() => {
    const initKey = subjectId ? `vc_book_${subjectId}` : null;
    if (!initKey) return 'video-only';
    const saved = localStorage.getItem(initKey);
    if (!saved) return 'video-only';
    try { const p = JSON.parse(saved); return p.pdfMode ?? 'video-only'; } catch { return 'video-only'; }
  });
  // 當 effectiveSubjectId 從 unit 資料取得時（props subjectId 為 undefined 的情況），從 localStorage 恢復書籍選擇
  const bookRestoredRef = React.useRef(false);
  React.useEffect(() => {
    if (!effectiveSubjectId || subjectId || bookRestoredRef.current) return;
    bookRestoredRef.current = true;
    const key = `vc_book_${effectiveSubjectId}`;
    const saved = localStorage.getItem(key);
    if (!saved) return;
    try {
      const p = JSON.parse(saved);
      if (typeof p.bookId === 'number') setSelectedBookId(p.bookId);
      if (p.pdfMode) setPdfMode(p.pdfMode);
    } catch { /* ignore */ }
  }, [effectiveSubjectId]);
  const selectedBook = subjectBooks?.find(b => b.id === selectedBookId) ?? null;

  // PDF 智能書本功能（章節目錄、縮放、購書憑證）
  const [pdfCurrentPage, setPdfCurrentPage] = useState(1);
  const [pdfScale, setPdfScale] = useState(1.0);
  const [pdfPageAlignment, setPdfPageAlignment] = useState<PdfPageAlignment>(() => {
    const saved = localStorage.getItem(PDF_PAGE_ALIGNMENT_KEY);
    return saved === "left" || saved === "center" || saved === "right" ? saved : "center";
  });
  const handlePdfPageAlignment = (alignment: PdfPageAlignment) => {
    setPdfPageAlignment(alignment);
    localStorage.setItem(PDF_PAGE_ALIGNMENT_KEY, alignment);
  };
  // PDF 截圖
  const [pdfCaptureTs, setPdfCaptureTs] = useState<number>(0);
  const [pdfScreenshotSrc, setPdfScreenshotSrc] = useState<string | null>(null);
  // 儲存 PdfViewer 暴露的同步截圖函數（用於手寫筆記背景）
  const pdfCaptureFnRef = useRef<(() => string | null) | null>(null);
  // 截取可視區域純 PDF canvas（不含浮水印）的函數
  const pdfViewportCaptureFnRef = useRef<(() => string | null) | null>(null);
  // 畫重點模式：合成 PDF canvas + 筆跡 overlay 的截圖函數
  const pdfDrawingCaptureFnRef = useRef<(() => string | null) | null>(null);
  // 畫重點模式 state
  const [pdfDrawingMode, setPdfDrawingMode] = useState(false); // 是否開啟畫重點模式
  const [pdfDrawingTimeSec, setPdfDrawingTimeSec] = useState<number>(0); // 開啟畫重點模式時的影片秒數
  const [isSavingDrawing, setIsSavingDrawing] = useState(false); // 儲存中
  // 畫重點模式下的臨時筆跡（儲存後清除）
  const [pdfDrawingHighlights, setPdfDrawingHighlights] = useState<HighlightMark[]>([]);
  // 畫重點模式工具列狀態
  const [pdfDrawingAnnotationMode, setPdfDrawingAnnotationMode] = useState<'highlighter' | 'pen' | 'eraser'>('highlighter');
  const [pdfDrawingHighlightColor, setPdfDrawingHighlightColor] = useState('#FFFF00');
  const [pdfDrawingPenColor, setPdfDrawingPenColor] = useState('#FF0000');
  const [pdfDrawingHighlightWidth, setPdfDrawingHighlightWidth] = useState(20);
  const [pdfDrawingPenWidth, setPdfDrawingPenWidth] = useState(3);
  // 截圖畫板相關 state（舊模式，保留備用）
  const [pdfSnapshotOpen, setPdfSnapshotOpen] = useState(false); // 畫板是否開啟
  const [pdfSnapshotBg, setPdfSnapshotBg] = useState<string | null>(null); // 截圖底圖
  const [pdfSnapshotTimeSec, setPdfSnapshotTimeSec] = useState<number>(0); // 截圖時影片秒數
  const [pdfSnapshotKey, setPdfSnapshotKey] = useState(0); // 強制重新挂載畫板
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  // ── 智能影音截圖手稿（比照智能書本）──────────────────────────────────────────
  const [lectureScreenshotSrc, setLectureScreenshotSrc] = useState<string | null>(null); // 截圖後的 ImageEditorModal
  const [pendingLectureDrawingCapture, setPendingLectureDrawingCapture] = useState(false); // 截圖→開畫板
  const [pendingLectureViewNote, setPendingLectureViewNote] = useState<{ noteId: number; drawingJson?: string; backgroundImageUrl?: string | null } | null>(null); // 查看筆記截圖模式
  const pendingLectureScaleRestoreRef = React.useRef<number | null>(null);
  const [lectureDrawingOpen, setLectureDrawingOpen] = useState(false);
  const [lectureDrawingKey, setLectureDrawingKey] = useState(0);
  const [lectureDrawingBg, setLectureDrawingBg] = useState<string | null>(null);
  const [lectureDrawingNoteId, setLectureDrawingNoteId] = useState<number | null>(null);
  const [lectureDrawingJson, setLectureDrawingJson] = useState<string | undefined>(undefined);
  const [lectureDrawingTimeSec, setLectureDrawingTimeSec] = useState<number>(0);
  const [isSavingLectureNote, setIsSavingLectureNote] = useState(false);
  const [showPdfSidebar, setShowPdfSidebar] = useState<boolean>(() => {
    try { const p = JSON.parse(localStorage.getItem(lsLayoutKey) || '{}'); return p.showPdfSidebar !== false; } catch { return true; }
  });
  // showPdfChat 已停用：AI 問答統一由右下角發問
  const [showPdfChat] = useState(false);
  const [pdfSplitRatio, setPdfSplitRatio] = useState<'1:1' | '3:7' | '7:3'>(() => {
    try { const p = JSON.parse(localStorage.getItem(lsLayoutKey) || '{}'); return (p.pdfSplitRatio as '1:1' | '3:7' | '7:3') ?? '1:1'; } catch { return '1:1'; }
  });
  const [pdfPanelSide, setPdfPanelSide] = useState<PdfPanelSide>(() => {
    try {
      const p = JSON.parse(localStorage.getItem(lsLayoutKey) || '{}');
      return p.pdfPanelSide === 'right' ? 'right' : 'left';
    } catch {
      return 'left';
    }
  });
  const handlePdfPanelSide = (side: PdfPanelSide) => {
    setPdfPanelSide(side);
    try {
      const prev = JSON.parse(localStorage.getItem(lsLayoutKey) || '{}');
      localStorage.setItem(lsLayoutKey, JSON.stringify({ ...prev, pdfPanelSide: side }));
    } catch {}
  };
  const [selectedChapterId, setSelectedChapterId] = useState<number | undefined>();
  const [selectedChapterTitle, setSelectedChapterTitle] = useState<string | undefined>();
  const [voucherDialogOpen, setVoucherDialogOpen] = useState(false);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucherCode, setVoucherCode] = useState<string | null>(null);
  const [voucherSuccess, setVoucherSuccess] = useState<{ message: string; credits: number } | null>(null);
  const [pdfChatInput, setPdfChatInput] = useState("");
  const [pdfChatMessages, setPdfChatMessages] = useState<Array<{ role: 'user' | 'assistant'; content: string; createdAt: number }>>([]);
  const [isPdfChatAsking, setIsPdfChatAsking] = useState(false);
  const [pdfChatSessionId, setPdfChatSessionId] = useState<number | undefined>();
  const [savedPdfMsgIds, setSavedPdfMsgIds] = React.useState<Set<number>>(new Set());
  const [expandedPdfMsgs, setExpandedPdfMsgs] = React.useState<Set<number>>(new Set());
  const [showBookPicker, setShowBookPicker] = useState(false);
  const pdfChatEndRef = useRef<HTMLDivElement>(null);

  // ── 螢光筆相關 state ──────────────────────────────────────────────────────
  const LECTURE_HIGHLIGHT_COLORS = [
    { value: '#FFFF00', label: '黃色' },
    { value: '#90EE90', label: '綠色' },
    { value: '#87CEEB', label: '藍色' },
    { value: '#FFB6C1', label: '粉紅' },
    { value: '#FFA500', label: '橙色' },
  ];
  const LECTURE_PEN_COLORS = [
    { value: '#000000', label: '黑色' },
    { value: '#1a56db', label: '藍色' },
    { value: '#e02424', label: '紅色' },
    { value: '#057a55', label: '綠色' },
    { value: '#7e3af2', label: '紫色' },
  ];
  const [pdfHighlightMode, setPdfHighlightMode] = useState(false);
  const [pdfIsPanMode, setPdfIsPanMode] = useState(false);
  const [pdfPenLineWidth, setPdfPenLineWidth] = useState(1); // 預設細字
  const [pdfHighlightColor, setPdfHighlightColor] = useState('#FFFF00');
  const [pdfAnnotationMode, setPdfAnnotationMode] = useState<'highlighter' | 'pen' | 'eraser'>('highlighter');
  const [pdfPenColor, setPdfPenColor] = useState('#000000');
  const [pdfEraserSize, setPdfEraserSize] = useState(30);
  const [pdfEraserColor, setPdfEraserColor] = useState<string | null>(null);
  const [pdfHighlightLineWidth, setPdfHighlightLineWidth] = useState(20);
  const [pdfPageHighlights, setPdfPageHighlights] = useState<Record<number, HighlightMark[]>>({});
  const [isSavingPdfHighlights, setIsSavingPdfHighlights] = useState(false);
  const pdfUndoStackRef = React.useRef<Record<number, HighlightMark[]>[]>([]);
  const [pdfUndoCount, setPdfUndoCount] = useState(0);
  const savePdfHighlightsMutation = trpc.pdfHighlights.saveHighlights.useMutation();
  const clearPdfHighlightsMutation = trpc.pdfHighlights.clearHighlights.useMutation();
  const clearAllPdfHighlightsMutation = trpc.pdfHighlights.clearAllHighlights.useMutation();
  const { data: savedPdfHighlights } = trpc.pdfHighlights.getHighlights.useQuery(
    { bookId: selectedBookId ?? 0 },
    { enabled: !!selectedBookId, staleTime: Infinity }
  );
  const lastHighlightBookIdRef = React.useRef<number | null>(null);
  // 當 subjectBooks 載入後，驗證 localStorage 中的 bookId 是否有效
  const bookValidatedRef = React.useRef(false);
  React.useEffect(() => {
    if (!subjectBooks || bookValidatedRef.current) return;
    bookValidatedRef.current = true;
    if (selectedBookId) {
      const exists = subjectBooks.some(b => b.id === selectedBookId);
      if (!exists) {
        // 書本已不存在，清除記憶
        setSelectedBookId(null);
        setPdfMode('video-only');
        if (lsBookKey) localStorage.removeItem(lsBookKey);
      }
      // 書本存在，pdfMode 已從 localStorage 初始化，無需額外處理
    }
  }, [subjectBooks]);
  React.useEffect(() => {
    if (savedPdfHighlights !== undefined) {
      const grouped: Record<number, HighlightMark[]> = {};
      for (const h of savedPdfHighlights) {
        if (!grouped[h.pageNumber]) grouped[h.pageNumber] = [];
        const marks = h.paths as HighlightMark[];
        if (Array.isArray(marks)) grouped[h.pageNumber].push(...marks);
      }
      setPdfPageHighlights(grouped);
      lastHighlightBookIdRef.current = selectedBookId ?? null;
    } else if (selectedBookId !== lastHighlightBookIdRef.current) {
      setPdfPageHighlights({});
    }
  }, [savedPdfHighlights, selectedBookId]);
  const handlePdfHighlightsChange = React.useCallback((marks: HighlightMark[], skipUndo = false) => {
    if (!skipUndo) {
      pdfUndoStackRef.current = [...pdfUndoStackRef.current.slice(-49), {}];
      setPdfPageHighlights(prev => {
        pdfUndoStackRef.current[pdfUndoStackRef.current.length - 1] = { ...prev };
        setPdfUndoCount(pdfUndoStackRef.current.length);
        return { ...prev, [pdfCurrentPage]: marks };
      });
    } else {
      setPdfPageHighlights(prev => ({ ...prev, [pdfCurrentPage]: marks }));
    }
    if (selectedBookId) {
      setIsSavingPdfHighlights(true);
      savePdfHighlightsMutation.mutate(
        { bookId: selectedBookId, pageNumber: pdfCurrentPage, marks },
        { onSettled: () => setTimeout(() => setIsSavingPdfHighlights(false), 800) }
      );
    }
  }, [selectedBookId, pdfCurrentPage, savePdfHighlightsMutation]);
  const handlePdfUndo = React.useCallback(() => {
    if (pdfUndoStackRef.current.length === 0) return;
    const prev = pdfUndoStackRef.current.pop()!;
    setPdfUndoCount(pdfUndoStackRef.current.length);
    setPdfPageHighlights(prev);
    const prevPageMarks = prev[pdfCurrentPage] ?? [];
    if (selectedBookId) {
      setIsSavingPdfHighlights(true);
      savePdfHighlightsMutation.mutate(
        { bookId: selectedBookId, pageNumber: pdfCurrentPage, marks: prevPageMarks },
        { onSettled: () => setTimeout(() => setIsSavingPdfHighlights(false), 800) }
      );
    }
  }, [selectedBookId, pdfCurrentPage, savePdfHighlightsMutation]);

  // PDF 書本相關 queries
  const { data: watermarkSettings } = trpc.watermarkPublic.getPublicSettings.useQuery();
  // 學員唯一浮水印碼（系統自動產生，不含個人資料）
  const { data: myWatermarkData } = trpc.watermarkPublic.getMyWatermarkCode.useQuery();
  const myWatermarkCode = myWatermarkData?.code ?? null;
  const { data: voucherStatus } = trpc.bookVoucher.checkRedeemed.useQuery(
    { bookId: selectedBookId! },
    { enabled: !!selectedBookId }
  );
  const { data: pdfChapters = [], isLoading: chaptersLoading } = trpc.tutorChat.getChapters.useQuery(
    { bookId: selectedBookId! },
    { enabled: !!selectedBookId }
  );
  const pdfTopChapters = pdfChapters.filter(c => !c.parentChapterId);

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

  const pdfAskMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setPdfChatSessionId(data.sessionId);
      setPdfChatMessages(prev => prev.filter(m => m.content !== '__loading__').concat({
        role: 'assistant',
        content: data.answer,
        createdAt: Date.now(),
      }));
      setIsPdfChatAsking(false);
    },
    onError: (error) => {
      setPdfChatMessages(prev => prev.filter(m => m.content !== '__loading__'));
      toast.error('提問失敗：' + error.message);
      setIsPdfChatAsking(false);
    },
  });

  const savePdfNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: (_data, _variables, context: any) => {
      const idx = context?.msgIdx ?? -1;
      setSavedPdfMsgIds(prev => { const next = new Set(prev); next.add(idx); return next; });
      toast.success('已收藏到「智能書本」筆記！');
    },
    onError: () => toast.error('收藏失敗，請稍後再試'),
  });

  const getPageFullTextMutation = trpc.tutorPublic.getPageFullText.useMutation();
  const trpcUtils = trpc.useUtils();

  // 畫重點模式：儲存合成截圖到智能手稿
  const saveDrawingNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      setIsSavingDrawing(false);
      setPdfDrawingMode(false);
      setPdfDrawingHighlights([]);
      trpcUtils.pdfImageNotes.listAll.invalidate();
      if (selectedBookId) trpcUtils.pdfImageNotes.listByBook.invalidate({ bookId: selectedBookId });
      toast.success('畫重點已存入智能手稿！');
    },
    onError: () => { setIsSavingDrawing(false); toast.error('儲存失敗，請稍後再試'); },
  });

  const saveSnapshotNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      setIsSavingSnapshot(false);
      setPdfSnapshotOpen(false);
      setPdfSnapshotBg(null);
      trpcUtils.pdfImageNotes.listAll.invalidate();
      if (selectedBookId) trpcUtils.pdfImageNotes.listByBook.invalidate({ bookId: selectedBookId });
      toast.success('畫板重點已存入智能手稿！');
    },
    onError: () => { setIsSavingSnapshot(false); toast.error('儲存失敗，請稍後再試'); },
  });

  // 智能影音截圖手稿：儲存筆記
  const saveLectureNoteMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: (data) => {
      setIsSavingLectureNote(false);
      setLectureDrawingNoteId(data.id);
      trpcUtils.pdfImageNotes.listAll.invalidate();
      if (selectedBookId) {
        trpcUtils.pdfImageNotes.listByBook.invalidate({ bookId: selectedBookId });
        trpcUtils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId: selectedBookId });
        trpcUtils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId: selectedBookId, source: 'lecture' });
        trpcUtils.pdfImageNotes.getByPage.invalidate({ bookId: selectedBookId, pageNumber: pdfCurrentPage });
      }
      toast.success('影音手稿已儲存！');
    },
    onError: () => { setIsSavingLectureNote(false); toast.error('儲存失敗，請稍後再試'); },
  });

  // 智能影音手稿：取得有影音筆記的頁碼
  const { data: lectureNotePages = [] } = trpc.pdfImageNotes.getPagesWithNotes.useQuery(
    { bookId: selectedBookId!, source: 'lecture' },
    { enabled: !!selectedBookId, staleTime: 0 }
  );
  const lectureUtils = trpc.useUtils();

  // 智能影音截圖手稿：截圖回調（比照 handleBookCapture）
  const handleLectureCapture = React.useCallback((dataUrl: string) => {
    if (pendingLectureScaleRestoreRef.current !== null) {
      setPdfScale(pendingLectureScaleRestoreRef.current);
      pendingLectureScaleRestoreRef.current = null;
    }
    if (pendingLectureViewNote) {
      const { noteId, drawingJson, backgroundImageUrl } = pendingLectureViewNote;
      setPendingLectureViewNote(null);
      setLectureDrawingBg(backgroundImageUrl ?? dataUrl);
      setLectureDrawingKey(k => k + 1);
      setLectureDrawingOpen(true);
      setLectureDrawingNoteId(noteId);
      setLectureDrawingJson(drawingJson);
    } else if (pendingLectureDrawingCapture) {
      setPendingLectureDrawingCapture(false);
      setLectureDrawingBg(dataUrl);
      setLectureDrawingKey(k => k + 1);
      setLectureDrawingOpen(true);
      setLectureDrawingNoteId(null);
      setLectureDrawingJson(undefined);
    } else {
      setLectureScreenshotSrc(dataUrl);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingLectureViewNote, pendingLectureDrawingCapture]);

  // 智能影音截圖手稿：觸發截圖（比照 triggerCapture）
  const triggerLectureCapture = React.useCallback((opts?: { drawingMode?: boolean; viewNote?: { noteId: number; drawingJson?: string; backgroundImageUrl?: string | null } }) => {
    const scaleWas = pdfScale;
    const needScaleReset = Math.round(scaleWas * 100) !== 100;
    if (needScaleReset) pendingLectureScaleRestoreRef.current = scaleWas;
    if (opts?.drawingMode) setPendingLectureDrawingCapture(true);
    if (opts?.viewNote) setPendingLectureViewNote(opts.viewNote);
    if (needScaleReset) setPdfScale(1.0);
    const delay = needScaleReset ? 350 : 0;
    setTimeout(() => setPdfCaptureTs(Date.now()), delay);
  }, [pdfScale]);

  // 若已兌換過，直接設定 voucherCode
  React.useEffect(() => {
    if (voucherStatus?.redeemed && voucherStatus.record?.voucherCode) {
      setVoucherCode(voucherStatus.record.voucherCode);
    }
  }, [voucherStatus]);

  // 切換書本時重置頁碼
  React.useEffect(() => {
    setPdfCurrentPage(1);
    setSelectedChapterId(undefined);
    setSelectedChapterTitle(undefined);
    setPdfChatMessages([]);
    setPdfChatSessionId(undefined);
  }, [selectedBookId]);

  // PDF 鍵盤翻頁（分割模式時）
  React.useEffect(() => {
    if (pdfMode === 'video-only') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'textarea' || tag === 'input') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); setPdfCurrentPage(p => Math.max(1, p - 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setPdfCurrentPage(p => p + 1); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfMode]);

  // PDF 頁碼變化時預擷取前後頁快取
  React.useEffect(() => {
    if (!selectedBookId || !pdfCurrentPage || pdfMode === 'video-only') return;
    const timer = setTimeout(() => {
      const pagesToPrefetch = [pdfCurrentPage - 1, pdfCurrentPage, pdfCurrentPage + 1].filter(p => p > 0);
      pagesToPrefetch.forEach(p => {
        getPageFullTextMutation.mutate({ bookId: selectedBookId, page: p });
      });
    }, 300);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfCurrentPage, selectedBookId]);

  // PDF 問答送出
  const handlePdfChatSend = () => {
    const q = pdfChatInput.trim();
    if (!q || isPdfChatAsking || !selectedBookId) return;
    setPdfChatMessages(prev => [...prev,
      { role: 'user', content: q, createdAt: Date.now() },
      { role: 'assistant', content: '__loading__', createdAt: Date.now() }
    ]);
    setPdfChatInput("");
    setIsPdfChatAsking(true);
    const history = pdfChatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
    pdfAskMutation.mutate({ bookId: selectedBookId, question: q, sessionId: pdfChatSessionId, history, chapterId: selectedChapterId, currentPage: pdfCurrentPage });
  };

  React.useEffect(() => {
    pdfChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [pdfChatMessages]);

  // 影片下方常駐 AI 問答
  const [inlineQuestion, setInlineQuestion] = useState("");
  const [inlineAnswer, setInlineAnswer] = useState("");
  const [inlineHistory, setInlineHistory] = useState<Array<{ q: string; a: string; imageUrl?: string; bookId?: number; bookTitle?: string; savedId?: number }>>([]);
  const [inlinePastedImage, setInlinePastedImage] = useState<{ dataUrl: string; file: File } | null>(null);
  const [isInlineSaving, setIsInlineSaving] = useState<Record<number, boolean>>({});
  const inlineChatRef = useRef<HTMLDivElement>(null);

  // 常駐 AI 問答：送出問題
  const submitInlineQuestion = async () => {
    if (!inlineQuestion.trim() && !inlinePastedImage) return;
    const questionText = inlineQuestion.trim() || "請幫我解釋這張圖片";
    let imageUrl: string | undefined;
    if (inlinePastedImage) {
      setIsUploadingImage(true);
      try {
        const base64Data = inlinePastedImage.dataUrl.split(",")[1];
        const contentType = inlinePastedImage.dataUrl.split(";")[0].replace("data:", "");
        const result = await uploadImageMutation.mutateAsync({
          filename: `inline-img-${Date.now()}.png`,
          contentType,
          base64Data,
        });
        imageUrl = result.url;
      } catch {
        imageUrl = inlinePastedImage.dataUrl;
      } finally {
        setIsUploadingImage(false);
      }
    }
    setInlineQuestion("");
    setInlinePastedImage(null);
    const resp = await askQuestion.mutateAsync({
      unitId,
      currentSec,
      question: questionText,
      imageUrl,
      ...(selectedBook ? {
        bookId: selectedBook.id,
        bookTitle: selectedBook.title,
        bookPdfUrl: selectedBook.pdfUrl ?? undefined,
      } : {}),
    });
    const answerText = typeof resp.answer === 'string' ? resp.answer : String(resp.answer);
    const newEntry: { q: string; a: string; imageUrl?: string; bookId?: number; bookTitle?: string; savedId?: number } = { q: questionText, a: answerText, imageUrl, bookId: selectedBook?.id, bookTitle: selectedBook?.title };
    setInlineHistory(prev => [...prev, newEntry]);
    setTimeout(() => {
      inlineChatRef.current?.scrollTo({ top: inlineChatRef.current.scrollHeight, behavior: 'smooth' });
    }, 100);
  };

  // 常駐 AI 問答：收藏到筆記
  const saveInlineQA = async (idx: number) => {
    const entry = inlineHistory[idx];
    if (!entry || isInlineSaving[idx]) return;
    setIsInlineSaving(prev => ({ ...prev, [idx]: true }));
    try {
      const result = await saveQAMutation.mutateAsync({
        unitId,
        unitTitle: unit?.title,
        videoTimeSec: currentSec,
        questionText: entry.q,
        aiAnswer: entry.a,
        screenshotUrl: entry.imageUrl,
        bookId: selectedBookId ?? undefined,
      });
      setInlineHistory(prev => prev.map((e, i) => i === idx ? { ...e, savedId: (result as any)?.id ?? -1 } : e));
      toast.success("已收藏到筆記");
    } catch {
      toast.error("收藏失敗");
    } finally {
      setIsInlineSaving(prev => ({ ...prev, [idx]: false }));
    }
  };

  // 自訂全螢幕（讓右側影片+字幕一起全螢幕）
  const toggleFullscreen = useCallback(() => {
    const el = rightPanelRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  // 監聽全螢幕變化
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // 解析字幕（subtitlesEnabled === 0 時不顯示）
  const subtitlesEnabled = unit?.subtitlesEnabled !== 0; // 預設開啟（null/undefined/1 都視為開啟）
  const subtitles = (subtitlesEnabled && unit?.correctedSrt) ? parseSRT(unit.correctedSrt) : [];
  const currentSubtitle = subtitles.find(s => currentSec >= s.startSec && currentSec <= s.endSec);

  // 暴露影片時間點與 SRT 到 window，供浮動筆記視窗截圖時取用
  useEffect(() => {
    (window as any).__videoCurrentSec = currentSec;
  }, [currentSec]);
  useEffect(() => {
    if (unit?.correctedSrt) {
      (window as any).__videoSrtEntries = parseSRT(unit.correctedSrt);
    } else {
      (window as any).__videoSrtEntries = [];
    }
    return () => {
      delete (window as any).__videoCurrentSec;
      delete (window as any).__videoSrtEntries;
    };
  }, [unit?.correctedSrt]);

  // 跳轉到知識點時間（通用，支援 YouTube / HLS / MP4）
  const seekTo = useCallback((sec: number) => {
    setVideoSeekTo({ sec, ts: Date.now() });
  }, []);

  // 初始跳轉（從智能筆記點擊時間點跳轉過來）
  useEffect(() => {
    if (initialTimeSec !== undefined && unit) {
      const timer = setTimeout(() => {
        seekTo(initialTimeSec);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [unit?.id, initialTimeSec]);

  // 進入影片時，若有上次播放進度（且非從筆記跳轉），詢問是否繼續
  const resumeChecked = useRef(false);
  useEffect(() => {
    if (unit && !resumeChecked.current && initialTimeSec === undefined) {
      resumeChecked.current = true;
      const pos = unit.lastPositionSec ?? 0;
      if (pos > 10) { // 超過 10 秒才詢問，避免剛開始就問
        setResumePositionSec(pos);
        setShowResumeDialog(true);
      }
    }
  }, [unit?.id]);

  // 暫停影片
  const pauseVideo = useCallback(() => {
    videoPlayerRef.current?.pause();
  }, []);

  // 儲存進度（離開時）
  useEffect(() => {
    return () => {
      if (unit && currentSec > 0 && !progressSaved.current) {
        saveProgress.mutate({ unitId, lastPositionSec: currentSec });
      }
    };
  }, [unit, currentSec, unitId]);

  // 我有問題（文字 + 可選圖片）
  const handleAskQuestion = () => {
    pauseVideo();
    setQuestionMode("text");
    setShowQuestion(true);
    setAnswer("");
    setPastedImage(null);
    setCroppingImage(null);
    setScreenshotDataUrl(null);
  };

  // 截圖發問（自動擷取影片畫面）
  const handleScreenshotQuestion = () => {
    pauseVideo();
    setQuestionMode("screenshot");
    setShowQuestion(true);
    setAnswer("");
    setPastedImage(null);
    setCroppingImage(null);
    setScreenshotDataUrl(null);
    // 嘗試自動擷取當前影片畫面
    setTimeout(() => {
      const dataUrl = videoPlayerRef.current?.captureFrame();
      if (dataUrl) {
        setCroppingImage(dataUrl); // 直接進入裁切模式
      }
    }, 100); // 等影片暫停後再截圖
  };

  // 處理貼上圖片（Ctrl+V）
  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = ev.target?.result as string;
          if (questionMode === "screenshot") {
            // 截圖模式：貼上的圖進裁切流程
            setCroppingImage(dataUrl);
          } else {
            // 文字模式：貼上的圖直接當附圖
            const byteString = atob(dataUrl.split(",")[1]);
            const ab = new ArrayBuffer(byteString.length);
            const ia = new Uint8Array(ab);
            for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
            const f = new File([ab], `paste-${Date.now()}.png`, { type: "image/png" });
            setPastedImage({ dataUrl, file: f });
          }
        };
        reader.readAsDataURL(file);
        e.preventDefault();
        break;
      }
    }
  }, [questionMode]);

  // 送出問題
  const submitQuestion = async () => {
    // 截圖模式：需有截圖（問題文字可選填）
    // 文字模式：需有問題文字（圖片可選）
    if (questionMode === "screenshot") {
      if (!screenshotDataUrl) return;
    } else {
      if (!question.trim() && !pastedImage) return;
    }

    let imageUrl: string | undefined;

    if (questionMode === "screenshot" && screenshotDataUrl) {
      // 截圖模式：直接用 base64 dataUrl，不上傳 S3
      imageUrl = screenshotDataUrl;
    } else if (questionMode === "text" && pastedImage) {
      // 文字模式有附圖：上傳到 S3
      setIsUploadingImage(true);
      try {
        const base64Data = pastedImage.dataUrl.split(",")[1];
        const contentType = pastedImage.dataUrl.split(";")[0].replace("data:", "");
        const result = await uploadImageMutation.mutateAsync({
          filename: `question-img-${Date.now()}.png`,
          contentType,
          base64Data,
        });
        imageUrl = result.url;
      } catch {
        imageUrl = pastedImage.dataUrl;
      } finally {
        setIsUploadingImage(false);
      }
    }

    const questionText = question.trim() || (questionMode === "screenshot" ? "請看這張截圖，幫我解釋圖中的內容" : "");

    try {
      const resp = await askQuestion.mutateAsync({
        unitId,
        currentSec,
        question: questionText,
        imageUrl,
      });
      setAnswer(typeof resp.answer === 'string' ? resp.answer : String(resp.answer));
      // 截圖模式：lastImageUrl 存 screenshotDataUrl（不存 S3 url，縮圖用 dataUrl）
      setLastImageUrl(questionMode === "screenshot" ? screenshotDataUrl ?? undefined : imageUrl);
      setLastQuestion(questionText);
      setQuestion("");
      // 截圖模式不清除 screenshotDataUrl，讓截圖保留在上方
      if (questionMode === "text") setPastedImage(null);
    } finally {
      // 追問後無論成功或失敗，都重置收藏狀態，讓使用者可以再次收藏新的問答
      setIsSaved(false);
    }
  };

  if (!unit) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 0', minHeight: 0, background: '#030712', overflow: 'hidden' }}>
      {/* 頂部導覽 */}
      <div className="flex items-center gap-2 px-4 py-2 bg-gray-900 border-b border-gray-800 flex-wrap">
        <Button variant="ghost" size="sm" className="text-gray-300 hover:text-white" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回
        </Button>
        <h1 className="text-white font-semibold text-sm flex-1 truncate min-w-0">{unit.title}</h1>

        {/* PDF 書本選擇（暫時隱藏，統一在智能書本貼圖筆記） */}
        {false && (subjectBooks?.length ?? 0) > 0 && (
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={selectedBookId ?? ""}
              onChange={e => {
                const val = e.target.value;
                if (!val) {
                  setSelectedBookId(null);
                  setPdfMode("video-only");
                  if (lsBookKey) localStorage.setItem(lsBookKey, JSON.stringify({ bookId: null, pdfMode: 'video-only' }));
                } else {
                  const newBookId = Number(val);
                  setSelectedBookId(newBookId);
                  setPdfMode("split");
                  if (lsBookKey) localStorage.setItem(lsBookKey, JSON.stringify({ bookId: newBookId, pdfMode: 'split' }));
                }
              }}
              className="text-xs bg-gray-700 text-gray-200 border border-gray-600 rounded px-2 py-1 cursor-pointer"
            >
              <option value="">📖 選擇書本/講義</option>
              {subjectBooks?.map(b => (
                <option key={b.id} value={b.id}>{b.title}</option>
              ))}
            </select>
            {/* PDF 模式切換（有選書本時顯示） */}
            {selectedBookId && (
              <div className="flex items-center gap-0.5 bg-gray-800 rounded p-0.5">
                <button
                  onClick={() => { setPdfMode("video-only"); if (lsBookKey) { const prev = JSON.parse(localStorage.getItem(lsBookKey)||'{}'); localStorage.setItem(lsBookKey, JSON.stringify({...prev, pdfMode:'video-only'})); } }}
                  title="純影片"
                  className={`px-1.5 py-0.5 rounded text-xs transition-colors ${
                    pdfMode === "video-only" ? "bg-blue-500 text-white" : "text-gray-400 hover:text-gray-200"
                  }`}
                ><Video className="w-3 h-3" /></button>
                <button
                  onClick={() => { setPdfMode("split"); if (lsBookKey) { const prev = JSON.parse(localStorage.getItem(lsBookKey)||'{}'); localStorage.setItem(lsBookKey, JSON.stringify({...prev, pdfMode:'split'})); } }}
                  title="分割（PDF + 影片）"
                  className={`px-1.5 py-0.5 rounded text-xs transition-colors ${
                    pdfMode === "split" ? "bg-blue-500 text-white" : "text-gray-400 hover:text-gray-200"
                  }`}
                ><FileText className="w-3 h-3" /></button>
                <button
                  onClick={() => { setPdfMode("pdf-only"); if (lsBookKey) { const prev = JSON.parse(localStorage.getItem(lsBookKey)||'{}'); localStorage.setItem(lsBookKey, JSON.stringify({...prev, pdfMode:'pdf-only'})); } }}
                  title="純 PDF（影片用聽的）"
                  className={`px-1.5 py-0.5 rounded text-xs transition-colors ${
                    pdfMode === "pdf-only" ? "bg-blue-500 text-white" : "text-gray-400 hover:text-gray-200"
                  }`}
                ><BookText className="w-3 h-3" /></button>
              </div>
            )}
          </div>
        )}

        {/* 左右分欄比例切換（純影片模式才顯示） */}
        {pdfMode === "video-only" && (
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-gray-500 text-xs">版面</span>
            {(["3:7", "1:1", "7:3"] as const).map(r => (
              <button
                key={r}
                onClick={() => handleSplitRatio(r)}
                title={r === "3:7" ? "知識點較寬" : r === "1:1" ? "均等" : "影片較寬"}
                className={`px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                  splitRatio === r
                    ? "bg-blue-500 text-white"
                    : "bg-gray-700 text-gray-300 hover:bg-gray-600"
                }`}
              >{r}</button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {/* 懸浮視窗按鈕（移至頂部工具列，更明顯） */}
          <Button
            size="sm"
            variant="outline"
            className="bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500 font-medium"
            onClick={openFloatingVideo}
            title="將影片變成懸浮小視窗（可邊看書邊看影片）"
          >
            ⧉ 懸浮視窗
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="bg-gray-700 border-gray-600 text-gray-200 hover:bg-gray-600"
            onClick={handleScreenshotQuestion}
          >
            <Camera className="w-4 h-4 mr-1" /> 截圖發問
          </Button>
        </div>
      </div>

      {/* 主體：左右分欄（左欄知識點獨立，中間 PDF，右側影片+AI問答） */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'row',
          overflow: 'hidden'
        }}
      >

        {/* 左側知識點側欄（可收起） */}
        <div
          style={{
            flexShrink: 0,
            width: kpCollapsed ? '36px' : (pdfMode === 'video-only' ? (splitRatio === "3:7" ? "30%" : splitRatio === "1:1" ? "50%" : "70%") : '220px'),
            transition: 'width 0.2s ease',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            background: '#fff',
            borderRight: '1px solid #e5e7eb',
            position: 'relative'
          }}
        >
          <div className="px-3 pt-3 pb-2 border-b border-gray-100 flex items-center gap-2" style={{ flexShrink: 0 }}>
            {!kpCollapsed && (
              <>
                <BookOpen className="w-4 h-4 text-blue-500 shrink-0" />
                <h2 className="font-semibold text-gray-800 text-sm flex-1">知識點</h2>
                {unit.knowledgePoints?.length ? (
                  <span className="text-xs text-gray-400 font-normal shrink-0">{unit.knowledgePoints.length} 個</span>
                ) : null}
              </>
            )}
            <button
              onClick={() => setKpCollapsed(c => !c)}
              className="ml-auto p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-700 shrink-0"
              title={kpCollapsed ? "展開知識點" : "收起知識點"}
            >
              {kpCollapsed ? <ChevronRight className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px', paddingBottom: '24px' }}>
          {!unit.knowledgePoints?.length ? (
            <p className="text-gray-400 text-sm text-center py-6">尚未生成知識點</p>
          ) : (
            <div className="space-y-2">
              {(() => {
                const kps = unit.knowledgePoints!;
                let activeIdx = -1;
                let minDist = Infinity;
                kps.forEach((kp, i) => {
                  if (currentSec >= kp.startSec && currentSec <= kp.endSec) {
                    const dist = Math.abs(currentSec - kp.startSec);
                    if (dist < minDist) { minDist = dist; activeIdx = i; }
                  }
                });
                if (activeIdx === -1) {
                  for (let i = kps.length - 1; i >= 0; i--) {
                    if (kps[i].startSec <= currentSec) { activeIdx = i; break; }
                  }
                }
                // 取得此單元的 QA 列表
                const qaList = (unit as any).qaList ?? [];
                const kpCount = kps.length;
                return kps.map((kp, idx) => {
                  const isActive = idx === activeIdx;
                  const isCompleted = unit.completedPointIds?.includes(kp.id);
                  // 每個知識點都顯示全部 QA
                  const kpQAs = qaList;
                  return (
                    <KnowledgePointCard
                      key={kp.id}
                      kp={kp}
                      idx={idx}
                      isActive={isActive}
                      isCompleted={isCompleted}
                      qaList={kpQAs}
                      onSeek={() => { seekTo(kp.startSec); setCurrentSec(kp.startSec); }}
                    />
                  );
                });
              })()}
            </div>
          )}
          </div>
        </div>

        {/* 右側：影片 + 字幕（垂直 flex，影片 flex-1，字幕固定 56px） */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: pdfMode === 'pdf-only' ? 'none' : 'flex',
            flexDirection: 'column',
            overflow: 'visible'
          }}
        >

        {/* 影片播放器（占滿右側，字幕疊加在影片底部） */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            background: '#000',
            overflow: 'visible',
            position: 'relative',
            paddingBottom: '44px'  /* 為 video controls 進度條預留空間，避免被容器截斷 */
          }}
        >
          {unit.videoUrl ? (
            <div style={{ width: '100%', height: '100%', visibility: showFloatingVideo ? 'hidden' : 'visible' }}>
            <VideoPlayer
              ref={videoPlayerRef}
              url={unit.videoUrl}
              seekTo={videoSeekTo}
              onTimeUpdate={setCurrentSec}
              playbackRate={playbackRate}
              onEnded={() => setShowEndDialog(true)}
              className="w-full h-full"
            />
            </div>
          ) : (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Video className="w-12 h-12 text-gray-500" />
            </div>
          )}

          {/* 字幕疊加層（影片底部 YT 工具列上方） */}
          <div
            style={{
              position: 'absolute',
              bottom: '56px',   /* 往上移，避開 video controls 進度條拖曳區域 */
              left: 0,
              right: 0,
              background: 'rgba(0,0,0,0.72)',
              padding: '6px 48px 6px 16px',
              display: 'flex',
              alignItems: 'center',
              pointerEvents: 'none',
              zIndex: 10
            }}
          >
            <div
              style={{
                flex: 1,
                color: '#fff',
                textAlign: 'center',
                fontSize: `${subtitleFontSize}px`,
                lineHeight: 1.6,
                textShadow: '0 1px 3px rgba(0,0,0,0.9)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all'
              }}
            >
              {currentSubtitle?.text ?? ""}
            </div>
          </div>

          {/* 倍速切換按鈕（右下角，字幕大小按鈕上方） */}
          <div
            style={{
              position: 'absolute',
              bottom: '136px',   /* 字幕大小按鈕 bottom:100px + 按鈕高度約30px + 間距6px */
              right: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              zIndex: 11,
              pointerEvents: 'auto'
            }}
          >
            <span style={{ color: '#9ca3af', fontSize: 10, marginRight: 2 }}>速度</span>
            {([0.75, 1, 1.25, 1.5, 2] as const).map(rate => (
              <button
                key={rate}
                onClick={() => {
                  setPlaybackRate(rate);
                  localStorage.setItem('videoCourse_playbackRate', String(rate));
                  videoPlayerRef.current?.setPlaybackRate(rate);
                }}
                style={{
                  padding: '2px 6px',
                  borderRadius: 4,
                  fontSize: 11,
                  fontFamily: 'monospace',
                  border: 'none',
                  cursor: 'pointer',
                  background: playbackRate === rate ? '#f97316' : 'rgba(55,65,81,0.85)',
                  color: playbackRate === rate ? '#fff' : '#d1d5db',
                  fontWeight: playbackRate === rate ? 700 : 400,
                }}
              >{rate}x</button>
            ))}
          </div>

          {/* 字幕大小調整按鈕（右下角，影片底部工具列上方） */}
          <div
            style={{
              position: 'absolute',
              bottom: '100px',   /* 往上移，避開 video controls 進度條拖曳區域 */
              right: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              zIndex: 11,
              pointerEvents: 'auto'
            }}
          >
            <button
              onClick={() => setSubtitleFontSize(s => Math.max(10, s - 2))}
              style={{ width: 22, height: 22, borderRadius: 4, background: 'rgba(55,65,81,0.85)', color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
            >－</button>
            <span style={{ color: '#d1d5db', fontSize: 11, width: 28, textAlign: 'center' }}>{subtitleFontSize}</span>
            <button
              onClick={() => setSubtitleFontSize(s => Math.min(32, s + 2))}
              style={{ width: 22, height: 22, borderRadius: 4, background: 'rgba(55,65,81,0.85)', color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', cursor: 'pointer' }}
            >＋</button>
          </div>

          {/* Picture-in-Picture 懸浮視窗按鈕已移至頂部工具列 */}
        </div>

          {/* 影片下方常駐 AI 問答區域 */}
          <div style={{ background: '#111827', borderTop: '1px solid #1f2937', flexShrink: 0 }}>
            {/* 對話歷史 */}
            {inlineHistory.length > 0 && (
              <div
                ref={inlineChatRef}
                style={{ maxHeight: '220px', overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}
              >
                {inlineHistory.map((entry, idx) => (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {/* 問題 */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div style={{ background: '#2563eb', color: '#fff', borderRadius: '12px 12px 2px 12px', padding: '6px 12px', maxWidth: '75%', fontSize: 13 }}>
                        {entry.imageUrl && <img src={entry.imageUrl} alt="" style={{ maxWidth: 120, maxHeight: 80, borderRadius: 6, marginBottom: 4, display: 'block' }} />}
                        {entry.q}
                        {entry.bookTitle && <span style={{ display: 'block', fontSize: 10, opacity: 0.7, marginTop: 2 }}>📚 {entry.bookTitle}</span>}
                      </div>
                    </div>
                    {/* 回答 */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                      <div style={{ background: '#1f2937', color: '#e5e7eb', borderRadius: '2px 12px 12px 12px', padding: '6px 12px', maxWidth: '80%', fontSize: 13, flex: 1 }}>
                        <Streamdown>{entry.a}</Streamdown>
                      </div>
                      <button
                        onClick={() => saveInlineQA(idx)}
                        disabled={!!entry.savedId || isInlineSaving[idx]}
                        title="收藏到筆記"
                        style={{
                          padding: '4px 6px', borderRadius: 6, border: 'none', cursor: entry.savedId ? 'default' : 'pointer',
                          background: entry.savedId ? '#065f46' : '#374151',
                          color: entry.savedId ? '#6ee7b7' : '#9ca3af',
                          fontSize: 11, flexShrink: 0, marginTop: 2
                        }}
                      >
                        {isInlineSaving[idx] ? <Loader2 className="w-3 h-3 animate-spin" /> : entry.savedId ? '✓已收藏' : '📌收藏'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* 輸入框 */}
            <div style={{ padding: '8px 12px', display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {inlinePastedImage && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 8px', background: '#1f2937', borderRadius: 6 }}>
                    <img src={inlinePastedImage.dataUrl} alt="" style={{ height: 40, borderRadius: 4 }} />
                    <button onClick={() => setInlinePastedImage(null)} style={{ color: '#9ca3af', background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}><X className="w-3 h-3" /></button>
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#1f2937', borderRadius: 8, padding: '6px 10px' }}>
                  <input
                    type="text"
                    value={inlineQuestion}
                    onChange={e => setInlineQuestion(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !askQuestion.isPending) { e.preventDefault(); submitInlineQuestion(); } }}
                    onPaste={e => {
                      const items = e.clipboardData?.items;
                      if (!items) return;
                      for (const item of Array.from(items)) {
                        if (item.type.startsWith('image/')) {
                          const file = item.getAsFile();
                          if (!file) continue;
                          const reader = new FileReader();
                          reader.onload = ev => {
                            const dataUrl = ev.target?.result as string;
                            const byteString = atob(dataUrl.split(',')[1]);
                            const ab = new ArrayBuffer(byteString.length);
                            const ia = new Uint8Array(ab);
                            for (let i = 0; i < byteString.length; i++) ia[i] = byteString.charCodeAt(i);
                            const f = new File([ab], `paste-${Date.now()}.png`, { type: 'image/png' });
                            setInlinePastedImage({ dataUrl, file: f });
                          };
                          reader.readAsDataURL(file);
                          e.preventDefault();
                          break;
                        }
                      }
                    }}
                    placeholder={selectedBook ? `問 ${selectedBook.title}…` : '問 AI問題（可貼圖）…'}
                    style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: '#e5e7eb', fontSize: 13 }}
                  />
                  <label style={{ cursor: 'pointer', color: '#6b7280', display: 'flex', alignItems: 'center' }} title="上傳圖片">
                    <ImageIcon className="w-4 h-4" />
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = ev => {
                        const dataUrl = ev.target?.result as string;
                        setInlinePastedImage({ dataUrl, file });
                      };
                      reader.readAsDataURL(file);
                      e.currentTarget.value = '';
                    }} />
                  </label>
                </div>
              </div>
              <button
                onClick={submitInlineQuestion}
                disabled={askQuestion.isPending || (!inlineQuestion.trim() && !inlinePastedImage)}
                style={{
                  padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: askQuestion.isPending ? '#374151' : '#2563eb',
                  color: '#fff', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, flexShrink: 0
                }}
              >
                {askQuestion.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>

        </div>{/* 右側影片+AI問答結束 */}

        {/* 中間 PDF 欄（分割模式時顯示，完整智能書本功能） */}
        {(pdfMode === 'split' || pdfMode === 'pdf-only') && selectedBook && (
          <div
            style={{
              order: pdfMode === 'pdf-only' ? 0 : (pdfPanelSide === 'left' ? -1 : 1),
              flex: pdfMode === 'pdf-only' ? 1 : '0 0 45%',
              minWidth: 0,
              display: 'flex',
              flexDirection: 'row',
              background: 'var(--background)',
              borderLeft: pdfPanelSide === 'right' ? '1px solid var(--border)' : undefined,
              borderRight: pdfPanelSide === 'left' ? '1px solid var(--border)' : undefined,
              overflow: 'hidden',
            }}
          >
            {/* 購書憑證對話框 */}
            {voucherDialogOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
                <div className="bg-background border border-border rounded-2xl shadow-2xl p-6 w-full max-w-sm mx-4">
                  <div className="flex flex-col items-center text-center mb-5">
                    <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mb-3">
                      <BookOpen className="w-7 h-7 text-primary" />
                    </div>
                    <h2 className="text-lg font-bold text-foreground mb-1">
                      {(selectedBook as any)?.contentType === 'handout' ? '學員編號驗證' : '購書憑證驗證'}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {(selectedBook as any)?.contentType === 'handout'
                        ? '請輸入您的學員編號以解鎖閱讀'
                        : (watermarkSettings?.voucherPrompt || '請輸入您的購書憑證編號以解鎖閱讀')}
                    </p>
                  </div>
                  <Input
                    value={voucherInput}
                    onChange={e => setVoucherInput(e.target.value)}
                    placeholder={(selectedBook as any)?.contentType === 'handout' ? '請輸入學員編號' : '請輸入憑證編號'}
                    className="mb-3"
                    onKeyDown={e => {
                      if (e.key === 'Enter' && voucherInput.trim() && selectedBookId) {
                        redeemVoucherMutation.mutate({ bookId: selectedBookId, voucherCode: voucherInput.trim() });
                      }
                    }}
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button variant="outline" className="flex-1" onClick={() => setVoucherDialogOpen(false)}>取消</Button>
                    <Button
                      className="flex-1"
                      disabled={!voucherInput.trim() || redeemVoucherMutation.isPending || !selectedBookId}
                      onClick={() => selectedBookId && redeemVoucherMutation.mutate({ bookId: selectedBookId, voucherCode: voucherInput.trim() })}
                    >
                      {redeemVoucherMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                      {(selectedBook as any)?.contentType === 'handout' ? '確認編號' : '確認憑證'}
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

            {/* 左側章節目錄 */}
            {showPdfSidebar && (
              <div className="w-48 flex-shrink-0 border-r border-border overflow-y-auto bg-muted/20">
                <div className="p-3">
                  <p className="font-semibold text-muted-foreground mb-1 uppercase tracking-wide text-[10px]">章節目錄</p>
                  {chaptersLoading ? (
                    <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
                  ) : pdfTopChapters.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">尚未設定章節</p>
                  ) : (
                    <div className="space-y-1.5">
                      {pdfTopChapters.map((chapter) => (
                        <div key={chapter.id}>
                          <button
                            className={`w-full text-left px-2 py-1.5 rounded-md transition-colors hover:bg-primary/10 hover:text-primary ${
                              pdfCurrentPage === (chapter.startPage ?? 1) ? 'bg-primary/10 text-primary font-semibold' : ''
                            }`}
                            onClick={() => {
                              if (chapter.startPage) setPdfCurrentPage(chapter.startPage);
                              setSelectedChapterId(chapter.id);
                              setSelectedChapterTitle(chapter.title);
                            }}
                          >
                            <span className="block break-words whitespace-normal leading-snug font-semibold text-primary" style={{ fontSize: '12px' }}>{chapter.title}</span>
                            {chapter.startPage && (
                              <span className="text-orange-500 text-[10px] font-medium">p.{chapter.startPage}</span>
                            )}
                          </button>
                          {pdfChapters.filter(c => c.parentChapterId === chapter.id).map(sub => (
                            <button
                              key={sub.id}
                              className="w-full text-left pl-3 pr-2 py-1 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/5 transition-colors"
                              onClick={() => { if (sub.startPage) setPdfCurrentPage(sub.startPage); setSelectedChapterId(sub.id); setSelectedChapterTitle(sub.title); }}
                            >
                              <span className="block break-words whitespace-normal leading-snug" style={{ fontSize: '11px' }}>▸ {sub.title}</span>
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PDF 主區域 */}
            <div className="flex flex-col overflow-hidden" style={{ flex: showPdfChat ? (pdfSplitRatio === '7:3' ? 7 : pdfSplitRatio === '3:7' ? 3 : 1) : 1, minWidth: 0, minHeight: 0 }}>
              {/* PDF 工具列 */}
              <div className="flex flex-col border-b border-border bg-background flex-shrink-0">
                {/* 第一排：目錄 + 書本選擇 + 比例 */}
                <div className="flex items-center gap-2 px-3 py-1.5">
                <button
                  className="p-1.5 rounded-lg hover:bg-muted transition-colors"
                  onClick={() => { const next = !showPdfSidebar; setShowPdfSidebar(next); try { const prev = JSON.parse(localStorage.getItem(lsLayoutKey)||'{}'); localStorage.setItem(lsLayoutKey, JSON.stringify({...prev, showPdfSidebar: next})); } catch {} }}
                  title={showPdfSidebar ? '收起目錄' : '展開目錄'}
                >
                  <BookMarked className="w-4 h-4 text-muted-foreground" />
                </button>

                {/* 書本選擇器 */}
                <div className="relative flex-1 min-w-0">
                  <button
                    onClick={() => setShowBookPicker(!showBookPicker)}
                    className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted transition-colors w-full max-w-[200px]"
                    title="切換書本"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                    <span className="truncate text-foreground font-medium">{selectedBook?.title ?? '選擇書本'}</span>
                    <ChevronDown className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                  </button>
                  {showBookPicker && (
                    <div className="absolute top-full left-0 mt-1 w-72 bg-background border border-border rounded-xl shadow-lg z-50 overflow-hidden">
                      <div className="p-2 border-b border-border">
                        <p className="text-xs font-semibold text-muted-foreground px-1">選擇要閱讀的書本</p>
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {/* 關閉書本面板選項 */}
                        {selectedBookId && (
                          <button
                            onClick={() => {
                              setSelectedBookId(null);
                              setPdfMode('video-only');
                              setShowBookPicker(false);
                              if (lsBookKey) {
                                try { localStorage.setItem(lsBookKey, JSON.stringify({ bookId: null, pdfMode: 'video-only' })); } catch {}
                              }
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors text-red-500"
                          >
                            <div className="w-8 h-10 rounded flex-shrink-0 border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 flex items-center justify-center">
                              <X className="w-4 h-4 text-red-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium">關閉書本面板</p>
                            </div>
                          </button>
                        )}
                        {subjectBooks?.map(b => (
                          <button
                            key={b.id}
                            onClick={() => { setSelectedBookId(b.id); setShowBookPicker(false); }}
                            className={`w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 transition-colors ${
                              b.id === selectedBookId ? 'bg-primary/10' : ''
                            }`}
                          >
                            {b.coverImageUrl ? (
                              <img src={b.coverImageUrl} alt="" className="w-8 h-10 object-cover rounded flex-shrink-0 border border-border" />
                            ) : (
                              <div className="w-8 h-10 rounded flex-shrink-0 border border-border bg-muted flex items-center justify-center">
                                <BookOpen className="w-4 h-4 text-muted-foreground" />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <p className={`text-xs font-medium truncate ${b.id === selectedBookId ? 'text-primary' : 'text-foreground'}`}>{b.title}</p>
                            </div>
                            {b.id === selectedBookId && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* PDF:AI 比例按鈕 */}
                {showPdfChat && (
                  <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5 ml-1">
                    {(['7:3', '1:1', '3:7'] as const).map(ratio => (
                      <button
                        key={ratio}
                        onClick={() => { setPdfSplitRatio(ratio); try { const prev = JSON.parse(localStorage.getItem(lsLayoutKey)||'{}'); localStorage.setItem(lsLayoutKey, JSON.stringify({...prev, pdfSplitRatio: ratio})); } catch {} }}
                        className={`text-[10px] px-2 py-1 rounded-md font-medium transition-colors ${
                          pdfSplitRatio === ratio ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-background'
                        }`}
                        title={ratio === '7:3' ? 'PDF 大' : ratio === '1:1' ? '各半' : 'AI 大'}
                      >{ratio}</button>
                    ))}
                  </div>
                )}

                {pdfMode === 'split' && (
                  <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5 ml-1">
                    <button
                      onClick={() => handlePdfPanelSide('left')}
                      className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
                        pdfPanelSide === 'left' ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title="PDF 靠左"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handlePdfPanelSide('right')}
                      className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors ${
                        pdfPanelSide === 'right' ? 'bg-primary text-white shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-background'
                      }`}
                      title="PDF 靠右"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                </div>{/* 第一排結束 */}

                                {/* 第三排：手寫筆記 + 頁碼 + 縮放 + 截圖 + AI提示 */}
                <div className="flex items-center gap-2 px-3 py-1.5 border-t border-border/50 flex-wrap">
{/* 手寫筆記按鈕已隱藏 */}
                  {/* 頁碼控制 */}
                  <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg px-1.5 py-1">
                    <button
                      onClick={() => { if (pdfCurrentPage > 1) setPdfCurrentPage(p => p - 1); }}
                      disabled={pdfCurrentPage <= 1}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                      title="上一頁"
                    ><ChevronLeft className="w-4 h-4" /></button>
                    <input
                      type="number"
                      min={1}
                      value={pdfCurrentPage}
                      onChange={e => { const v = parseInt(e.target.value); if (!isNaN(v) && v >= 1) setPdfCurrentPage(v); }}
                      className="w-12 h-7 text-sm text-center border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <span className="text-xs text-muted-foreground">頁</span>
                    <button
                      onClick={() => setPdfCurrentPage(p => p + 1)}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                      title="下一頁"
                    ><ChevronRight className="w-4 h-4" /></button>
                  </div>

                  {/* 縮放控制（畫重點模式下鎖定 100%） */}
                  <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5">
                    <button
                      onClick={() => setPdfScale(s => Math.max(+(s - 0.10).toFixed(2), 0.70))}
                      disabled={pdfScale <= 0.70 || pdfDrawingMode}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                      title="縮小 (-25%)"
                    ><ZoomOut className="w-4 h-4" /></button>
                    {/* 百分比點擊回到 100% */}
                    <button
                      onClick={() => setPdfScale(1.0)}
                      className={`text-xs min-w-[38px] text-center transition-colors ${pdfScale !== 1.0 ? 'font-bold text-primary hover:text-primary/80' : 'text-muted-foreground hover:text-foreground'}`}
                      title="點擊回到 100%"
                    >{Math.round(pdfScale * 100)}%</button>
                    <button
                      onClick={() => setPdfScale(s => Math.min(+(s + 0.10).toFixed(2), 1.50))}
                      disabled={pdfScale >= 1.50 || pdfDrawingMode}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-background text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                      title="放大 (+25%)"
                    ><ZoomIn className="w-4 h-4" /></button>
                  </div>

                  <div className="flex items-center gap-0.5 bg-muted/60 rounded-lg p-0.5">
                    {([
                      { value: "left" as const, icon: <AlignLeft className="w-4 h-4" />, title: "PDF align left" },
                      { value: "center" as const, icon: <AlignCenter className="w-4 h-4" />, title: "PDF align center" },
                      { value: "right" as const, icon: <AlignRight className="w-4 h-4" />, title: "PDF align right" },
                    ]).map(item => (
                      <button
                        key={item.value}
                        onClick={() => handlePdfPageAlignment(item.value)}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${
                          pdfPageAlignment === item.value
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-muted-foreground hover:text-foreground hover:bg-background'
                        }`}
                        title={item.title}
                      >
                        {item.icon}
                      </button>
                    ))}
                  </div>

                  <div className="flex-1" />

                  {/* 截圖和手寫筆記按鈕：僅在觸控裝置（iPad/平板）顯示 */}
                  {isTouchDevice && selectedBook?.pdfUrl && !lectureDrawingOpen && (
                    <button
                      className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg text-purple-600 hover:bg-purple-50 border border-purple-300 transition-colors flex-shrink-0"
                      onClick={() => triggerLectureCapture()}
                      title="截取當前 PDF 頁面"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>截圖</span>
                    </button>
                  )}
                  {/* 查看筆記 / 手寫筆記（合併按鈕：有筆記→查看，無筆記→新增）：僅在觸控裝置顯示 */}
                  {isTouchDevice && selectedBook?.pdfUrl && !lectureDrawingOpen && (
                    <button
                      className={`flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg border transition-colors flex-shrink-0 ${
                        lectureNotePages.includes(pdfCurrentPage)
                          ? 'text-emerald-600 hover:bg-emerald-50 border-emerald-400'
                          : 'text-amber-600 hover:bg-amber-50 border-amber-300'
                      }`}
                      onClick={async () => {
                        if (selectedBookId && lectureNotePages.includes(pdfCurrentPage)) {
                          // 有筆記：查看既有筆記
                          try {
                            const notes = await lectureUtils.pdfImageNotes.getByPage.fetch({ bookId: selectedBookId, pageNumber: pdfCurrentPage, source: 'lecture' });
                            if (notes.length > 0) {
                              const latest = notes[0];
                              const bgUrl = (latest as any).backgroundImageUrl;
                              if (bgUrl) {
                                setLectureDrawingBg(bgUrl);
                                setLectureDrawingKey(k => k + 1);
                                setLectureDrawingOpen(true);
                                setLectureDrawingNoteId(latest.id);
                                setLectureDrawingJson(latest.drawingJson ?? undefined);
                              } else {
                                triggerLectureCapture({ viewNote: { noteId: latest.id, drawingJson: latest.drawingJson ?? undefined, backgroundImageUrl: null } });
                              }
                              return;
                            }
                          } catch {}
                        }
                        // 無筆記：截圖後開啟畫板
                        triggerLectureCapture({ drawingMode: true });
                      }}
                      title={lectureNotePages.includes(pdfCurrentPage) ? '查看此頁影音手稿' : '截圖開啟手寫筆記'}
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                      <span>{lectureNotePages.includes(pdfCurrentPage) ? '查看筆記' : '手寫筆記'}</span>
                    </button>
                  )}

{/* 截圖問AI按鈕已隱藏 */}

                  {/* 儲存中提示：緊接在截圖按鈕後，用 fixed 定位不佔排版空間 */}
                  {isSavingPdfHighlights && (
                    <span className="fixed bottom-4 right-4 z-50 text-[11px] text-muted-foreground bg-background/90 border border-border rounded px-2 py-1 shadow-sm animate-pulse pointer-events-none">
                      ✓ 儲存中...
                    </span>
                  )}

                  {pdfMode === 'pdf-only' && (
                    <span className="text-[10px] text-gray-500 bg-gray-100 px-2 py-1 rounded-full">🔊 影片播放中</span>
                  )}
                </div>{/* 第二排結束 */}
              </div>

              {/* PDF 內容區 */}
              <div className="flex-1 overflow-hidden flex flex-col relative" style={{ minHeight: 0 }}>
                {/* 畫重點模式提示橫幅 */}
                {pdfDrawingMode && (
                  <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-center gap-2 bg-amber-500/90 text-white text-xs py-1 pointer-events-none">
                    <NotebookPen className="w-3.5 h-3.5" />
                    <span>畫重點模式：目前頁面已鎖定 100%，請直接在 PDF 上畫筆跡</span>
                  </div>
                )}
                {!selectedBook?.pdfUrl ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-4">
                    <div className="text-center text-muted-foreground">
                      <BookMarked className="w-12 h-12 mx-auto mb-3 opacity-30" />
                      <p>此書尚未上傳 PDF</p>
                    </div>
                  </div>
                ) : (
                  <PdfViewer
                    url={selectedBook.pdfUrl}
                    className="flex-1"
                    showToolbar={false}
                    externalPage={pdfCurrentPage}
                    onPageChange={(page) => setPdfCurrentPage(page)}
                    scale={pdfScale}
                    pageAlignment={pdfPageAlignment}
                    pageMaxWidth={860}
                    watermark={watermarkSettings}
                    voucherCode={myWatermarkCode}
                    captureTs={pdfCaptureTs}
                    onCapture={(dataUrl) => { if (pendingLectureDrawingCapture || pendingLectureViewNote) { handleLectureCapture(dataUrl); } else { setPdfScreenshotSrc(dataUrl); } }}
                    highlightMode={pdfHighlightMode || pdfDrawingMode}
                    annotationMode={pdfDrawingMode ? pdfDrawingAnnotationMode : pdfAnnotationMode}
                    highlightColor={pdfDrawingMode ? pdfDrawingHighlightColor : pdfHighlightColor}
                    penColor={pdfDrawingMode ? pdfDrawingPenColor : pdfPenColor}
                    eraserSize={pdfEraserSize}
                    eraserColor={pdfEraserColor}
                    highlightLineWidth={pdfDrawingMode ? pdfDrawingHighlightWidth : pdfHighlightLineWidth}
                    penLineWidth={pdfDrawingMode ? pdfDrawingPenWidth : pdfPenLineWidth}
                    highlights={pdfDrawingMode ? pdfDrawingHighlights : (pdfPageHighlights[pdfCurrentPage] ?? [])}
                    onHighlightsChange={pdfDrawingMode ? (marks) => setPdfDrawingHighlights(marks) : handlePdfHighlightsChange}
                    isPanMode={pdfIsPanMode}
                    onPanModeChange={setPdfIsPanMode}
                    onScaleChange={setPdfScale}
                    onCaptureReady={(fn) => { pdfCaptureFnRef.current = fn; }}
                    onViewportCaptureReady={(fn) => { pdfViewportCaptureFnRef.current = fn; }}
                    drawingMode={pdfDrawingMode}
                    onDrawingCaptureReady={(fn) => { pdfDrawingCaptureFnRef.current = fn; }}
                  />
                )}

                {/* 截圖畫板 overlay：覆蓋在 PDF 上方，右側影片繼續播放 */}
                {pdfSnapshotOpen && pdfSnapshotBg && selectedBookId && (
                  <div className="absolute inset-0 z-40 bg-background flex flex-col">
                    {/* 畫板標題列 */}
                    <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/50 flex-shrink-0">
                      <NotebookPen className="w-4 h-4 text-amber-600" />
                      <span className="text-sm font-semibold text-foreground">畫重點</span>
                      <span className="text-xs text-muted-foreground">第 {pdfCurrentPage} 頁</span>
                      {pdfSnapshotTimeSec > 0 && (
                        <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
                          ▶ {secToDisplay(pdfSnapshotTimeSec)}
                        </span>
                      )}
                      <div className="flex-1" />
                      <button
                        onClick={() => { setPdfSnapshotOpen(false); setPdfSnapshotBg(null); }}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="關閉畫板"
                      ><X className="w-4 h-4" /></button>
                    </div>
                    {/* DrawingCanvas 使用截圖為背景 */}
                    <div className="flex-1 overflow-hidden">
                      <DrawingCanvas
                        key={pdfSnapshotKey}
                        backgroundImage={pdfSnapshotBg}
                        backgroundFit={isTouchDevice ? 'fill' : 'contain'}
                        submitLabel="存入智能手稿"
                        onSubmit={(imageDataUrl) => {
                          if (!selectedBookId || isSavingSnapshot) return;
                          setIsSavingSnapshot(true);
                          const timeLabel = pdfSnapshotTimeSec > 0 ? ` @ ${secToDisplay(pdfSnapshotTimeSec)}` : '';
                          saveSnapshotNoteMutation.mutate({
                            bookId: selectedBookId,
                            pageNumber: pdfCurrentPage,
                            source: 'lecture',
                            imageDataUrl,
                            backgroundImageDataUrl: pdfSnapshotBg,
                            title: `第 ${pdfCurrentPage} 頁${timeLabel}`,
                            videoTimeSec: pdfSnapshotTimeSec > 0 ? pdfSnapshotTimeSec : undefined,
                            unitId: unitId ? Number(unitId) : undefined,
                          });
                        }}
                        onCancel={() => { setPdfSnapshotOpen(false); setPdfSnapshotBg(null); }}
                        onSave={(imageDataUrl) => {
                          if (!selectedBookId || isSavingSnapshot) return;
                          setIsSavingSnapshot(true);
                          const timeLabel = pdfSnapshotTimeSec > 0 ? ` @ ${secToDisplay(pdfSnapshotTimeSec)}` : '';
                          saveSnapshotNoteMutation.mutate({
                            bookId: selectedBookId,
                            pageNumber: pdfCurrentPage,
                            source: 'lecture',
                            imageDataUrl,
                            backgroundImageDataUrl: pdfSnapshotBg,
                            title: `第 ${pdfCurrentPage} 頁${timeLabel}`,
                            videoTimeSec: pdfSnapshotTimeSec > 0 ? pdfSnapshotTimeSec : undefined,
                            unitId: unitId ? Number(unitId) : undefined,
                          });
                        }}
                        saveLabel="存入手稿"
                      />
                    </div>
                  </div>
                )}

                {/* 智能影音截圖手稿畫板 overlay（比照智能書本） */}
                {lectureDrawingOpen && selectedBookId && (
                  <div className="absolute inset-0 z-40 bg-background flex flex-col">
                    {/* 畫板標題列 */}
                    <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/50 flex-shrink-0">
                      <NotebookPen className="w-4 h-4 text-emerald-600" />
                      <span className="text-sm font-semibold text-foreground">影音手稿</span>
                      <span className="text-xs text-muted-foreground">第 {pdfCurrentPage} 頁</span>
                      {lectureDrawingTimeSec > 0 && (
                        <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-medium">
                          ▶ {secToDisplay(lectureDrawingTimeSec)}
                        </span>
                      )}
                      <div className="flex-1" />
                      <button
                        onClick={() => { setLectureDrawingOpen(false); setLectureDrawingBg(null); setLectureDrawingNoteId(null); setLectureDrawingJson(undefined); }}
                        className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="關閉畫板"
                      ><X className="w-4 h-4" /></button>
                    </div>
                    {/* DrawingCanvas 使用截圖為背景 */}
                    <div className="flex-1 overflow-hidden">
                      <DrawingCanvas
                        key={lectureDrawingKey}
                        backgroundImage={lectureDrawingBg ?? undefined}
                        backgroundFit={isTouchDevice ? 'fill' : 'contain'}
                        exportWithoutBackground
                        hideImageTool={true}
                        submitLabel="存入影音手稿"
                        initialPagesJson={lectureDrawingJson}
                        onSubmit={(imageDataUrl, drawingJson) => {
                          if (!selectedBookId || isSavingLectureNote) return;
                          setIsSavingLectureNote(true);
                          const timeSec = currentSec > 0 ? currentSec : lectureDrawingTimeSec;
                          const timeLabel = timeSec > 0 ? ` @ ${secToDisplay(timeSec)}` : '';
                          saveLectureNoteMutation.mutate({
                            bookId: selectedBookId,
                            pageNumber: pdfCurrentPage,
                            source: 'lecture',
                            imageDataUrl,
                            drawingJson,
                            clearBackgroundImage: true,
                            title: `第 ${pdfCurrentPage} 頁${timeLabel}`,
                            videoTimeSec: timeSec > 0 ? timeSec : undefined,
                            unitId: unitId ? Number(unitId) : undefined,
                            ...(lectureDrawingNoteId ? { id: lectureDrawingNoteId } : {}),
                          });
                        }}
                        onCancel={() => { setLectureDrawingOpen(false); setLectureDrawingBg(null); setLectureDrawingNoteId(null); setLectureDrawingJson(undefined); }}
                        onSave={(imageDataUrl, drawingJson) => {
                          if (!selectedBookId || isSavingLectureNote) return;
                          setIsSavingLectureNote(true);
                          const timeSec = currentSec > 0 ? currentSec : lectureDrawingTimeSec;
                          const timeLabel = timeSec > 0 ? ` @ ${secToDisplay(timeSec)}` : '';
                          saveLectureNoteMutation.mutate({
                            bookId: selectedBookId,
                            pageNumber: pdfCurrentPage,
                            source: 'lecture',
                            imageDataUrl,
                            drawingJson,
                            clearBackgroundImage: true,
                            title: `第 ${pdfCurrentPage} 頁${timeLabel}`,
                            videoTimeSec: timeSec > 0 ? timeSec : undefined,
                            unitId: unitId ? Number(unitId) : undefined,
                            ...(lectureDrawingNoteId ? { id: lectureDrawingNoteId } : {}),
                          });
                        }}
                        saveLabel="存入手稿"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 右側 AI 問答面板 */}
            {showPdfChat && (
              <div
                className="border-l border-border flex flex-col bg-background"
                style={{ flex: pdfSplitRatio === '7:3' ? 3 : pdfSplitRatio === '3:7' ? 7 : 1, minWidth: 0, minHeight: 0 }}
              >
                {/* 問答標頭 */}
                <div className="px-3 py-2 border-b border-border bg-muted/30 flex-shrink-0">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-primary" />
                    <span className="text-xs font-semibold text-foreground">AI 問答</span>
                    {selectedChapterTitle && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-primary/10 text-primary rounded-full truncate max-w-[80px]" title={selectedChapterTitle}>{selectedChapterTitle}</span>
                    )}
                    <div className="flex items-center gap-0.5 ml-auto">
                      <button
                        className="w-5 h-5 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                        onClick={() => { if (pdfCurrentPage > 1) setPdfCurrentPage(p => p - 1); }}
                        disabled={pdfCurrentPage <= 1}
                        title="上一頁"
                      ><ChevronLeft className="w-3 h-3" /></button>
                      <span className="text-[10px] text-muted-foreground">第</span>
                      <input
                        type="number"
                        min={1}
                        value={pdfCurrentPage}
                        onChange={e => { const v = parseInt(e.target.value); if (!isNaN(v) && v >= 1) setPdfCurrentPage(v); }}
                        className="w-10 h-5 text-[10px] text-center border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="text-[10px] text-muted-foreground">頁</span>
                      <button
                        className="w-5 h-5 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        onClick={() => setPdfCurrentPage(p => p + 1)}
                        title="下一頁"
                      ><ChevronRight className="w-3 h-3" /></button>
                    </div>
                    {pdfChatMessages.length > 0 && (
                      <button className="text-[10px] text-muted-foreground hover:text-destructive" onClick={() => { setPdfChatMessages([]); setPdfChatSessionId(undefined); }}>清空</button>
                    )}
                  </div>
                  {!selectedChapterTitle && (
                    <p className="text-[10px] text-muted-foreground mt-1">點擊左側章節可限定提問範圍</p>
                  )}
                </div>

                {/* 訊息區 */}
                <div className="flex-1 overflow-y-auto p-3 space-y-3">
                  {pdfChatMessages.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <Bot className="w-8 h-8 mx-auto mb-2 opacity-30" />
                      <p className="text-xs">邊看 PDF 邊問 AI</p>
                    </div>
                  )}
                  {pdfChatMessages.map((msg, idx) => (
                    <div key={idx} className={`flex gap-2 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      {msg.role === 'assistant' && <Bot className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />}
                      <div className="flex flex-col gap-1 max-w-[85%]">
                        <div className={`rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-primary text-white rounded-br-sm'
                            : 'bg-muted text-foreground rounded-bl-sm'
                        }`}>
                          {msg.content === '__loading__'
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : msg.role === 'assistant'
                              ? (() => {
                                  const lines = msg.content.split('\n');
                                  const shortLines = lines.slice(0, 3);
                                  const shortText = shortLines.join('\n');
                                  const isLong = msg.content.length > 200 || lines.length > 3;
                                  const isExpanded = expandedPdfMsgs.has(idx);
                                  return (
                                    <>
                                      <Streamdown>{isLong && !isExpanded ? shortText + '...' : msg.content}</Streamdown>
                                      {isLong && (
                                        <button
                                          className="mt-1 text-[10px] text-primary hover:underline flex items-center gap-0.5"
                                          onClick={() => setExpandedPdfMsgs(prev => {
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
                              : <Streamdown>{msg.content}</Streamdown>
                          }
                        </div>
                        {msg.role === 'assistant' && msg.content !== '__loading__' && selectedBookId && (
                          <button
                            className={`self-start flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                              savedPdfMsgIds.has(idx)
                                ? 'border-primary/30 text-primary bg-primary/5 cursor-default'
                                : 'border-border text-muted-foreground hover:text-primary hover:border-primary/50'
                            }`}
                            disabled={savedPdfMsgIds.has(idx) || savePdfNoteMutation.isPending}
                            onClick={() => {
                              const question = idx > 0 ? pdfChatMessages[idx - 1]?.content : undefined;
                              savePdfNoteMutation.mutate({
                                bookId: selectedBookId,
                                chapterId: selectedChapterId ?? null,
                                title: question?.slice(0, 30) ?? '智能書本筆記',
                                question: question,
                                content: msg.content,
                                folderName: '智能書本',
                              }, { onSuccess: () => setSavedPdfMsgIds(prev => { const next = new Set(prev); next.add(idx); return next; }) });
                            }}
                          >
                            {savedPdfMsgIds.has(idx) ? '✓ 已收藏' : '+ 收藏到筆記'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={pdfChatEndRef} />
                </div>

                {/* 快捷按鈕 */}
                <div className="px-3 pt-2 pb-1 flex gap-1.5 flex-wrap flex-shrink-0">
                  {[
                    { label: '整理這頁重點', q: `請幫我整理第 ${pdfCurrentPage} 頁的重點內容`, quickType: 'summary' },
                    { label: '這頁考點是什麼', q: `第 ${pdfCurrentPage} 頁有哪些常考的考點？`, quickType: 'exam_points' },
                    { label: '用例子解釋', q: `請用實際案例解釋第 ${pdfCurrentPage} 頁的內容`, quickType: 'example' },
                  ].map(({ label, q, quickType }) => (
                    <button
                      key={label}
                      className="text-[10px] px-2 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors disabled:opacity-40 whitespace-nowrap"
                      disabled={isPdfChatAsking || !selectedBookId}
                      onClick={() => {
                        if (!selectedBookId) return;
                        setPdfChatInput("");
                        setPdfChatMessages(prev => [...prev,
                          { role: 'user', content: q, createdAt: Date.now() },
                          { role: 'assistant', content: '__loading__', createdAt: Date.now() }
                        ]);
                        setIsPdfChatAsking(true);
                        const history = pdfChatMessages.filter(m => m.content !== '__loading__').slice(-6).map(m => ({ role: m.role, content: m.content }));
                        pdfAskMutation.mutate({ bookId: selectedBookId, question: q, sessionId: pdfChatSessionId, history, chapterId: selectedChapterId, currentPage: pdfCurrentPage, quickType });
                      }}
                    >{label}</button>
                  ))}
                </div>

                {/* 輸入區 */}
                <div className="p-3 border-t border-border flex-shrink-0">
                  <div className="flex gap-2 items-end">
                    <textarea
                      className="flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/30"
                      rows={2}
                      placeholder="問 AI 問題（選擇左側章節可限定範圍）..."
                      value={pdfChatInput}
                      onChange={e => setPdfChatInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handlePdfChatSend(); } }}
                      disabled={isPdfChatAsking}
                    />
                    <button
                      className="flex-shrink-0 w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center disabled:opacity-50"
                      onClick={handlePdfChatSend}
                      disabled={isPdfChatAsking || !pdfChatInput.trim()}
                    >
                      {isPdfChatAsking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      </div>{/* 主體左右分欄結束 */}

      {/* 舊的知識點列表佔位（已移至左側欄，此處保留空 div 以維持 DOM 結構） */}
      <div className="hidden">
        <div className="p-4">
          <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-blue-500" />
            知識點
          </h2>
          {!unit.knowledgePoints?.length ? (
            <p className="text-gray-400 text-sm text-center py-6">尚未生成知識點</p>
          ) : (
            <div className="space-y-2">
              {(() => {
                // 只選出最接近當前時間的單一知識點作為播放中
                const kps = unit.knowledgePoints!;
                let activeIdx = -1;
                let minDist = Infinity;
                kps.forEach((kp, i) => {
                  if (currentSec >= kp.startSec && currentSec <= kp.endSec) {
                    const dist = Math.abs(currentSec - kp.startSec);
                    if (dist < minDist) { minDist = dist; activeIdx = i; }
                  }
                });
                // 若沒有包含當前時間的知識點，找最後一個 startSec <= currentSec 的
                if (activeIdx === -1) {
                  for (let i = kps.length - 1; i >= 0; i--) {
                    if (kps[i].startSec <= currentSec) { activeIdx = i; break; }
                  }
                }
                return kps.map((kp, idx) => {
                const isActive = idx === activeIdx;
                const isCompleted = unit.completedPointIds?.includes(kp.id);
                return (
                  <button
                    key={kp.id}
                    onClick={() => { seekTo(kp.startSec); setCurrentSec(kp.startSec); }}
                    className={`w-full text-left rounded-xl p-3 transition-all border ${
                      isActive
                        ? "bg-blue-50 border-blue-300 shadow-sm"
                        : "bg-gray-50 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold shrink-0 mt-0.5 ${
                        isActive ? "bg-blue-500 text-white" : isCompleted ? "bg-green-500 text-white" : "bg-gray-200 text-gray-600"
                      }`}>
                        {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`font-medium text-sm ${isActive ? "text-blue-700" : "text-gray-800"}`}>
                          {kp.title}
                        </p>
                        {kp.summary && (
                          <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{kp.summary}</p>
                        )}
                        <div className="flex items-center gap-1 mt-1 text-xs text-gray-400">
                          <Clock className="w-3 h-3" />
                          <span>{secToDisplay(kp.startSec)} — {secToDisplay(kp.endSec)}</span>
                        </div>
                      </div>
                      {isActive && (
                        <Badge className="bg-blue-100 text-blue-700 border-blue-200 shrink-0 text-xs">播放中</Badge>
                      )}
                    </div>
                  </button>
                );
              });
              })()}
            </div>
          )}
        </div>
      </div>

      {/* 問答 Dialog */}
      <Dialog open={showQuestion} onOpenChange={(open) => {
        setShowQuestion(open);
        if (!open) {
          setAnswer("");
          setPastedImage(null);
          setCroppingImage(null);
          setScreenshotDataUrl(null);
          setIsSaved(false);
          setLastImageUrl(undefined);
          setLastQuestion("");
          setQuestion("");
          // 關閉 Dialog 後：若懸浮視窗仍開著，不恢復主播放器
          if (!showFloatingVideo) videoPlayerRef.current?.play();
        }
      }}>
        <DialogContent
          className="rounded-none p-0 flex flex-col border-0"
          showCloseButton={false}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100vw',
            height: '100dvh',
            maxWidth: '100vw',
            maxHeight: '100dvh',
            transform: 'none',
            translate: 'none',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            zIndex: 10000,
          }}
          onPaste={handlePaste}
        >
          <DialogTitle className="sr-only">{questionMode === "screenshot" ? "截圖發問" : "我有問題"}</DialogTitle>
          {/* 全螢幕標題列 */}
          <div className="flex items-center justify-between px-6 py-3 border-b border-gray-200 bg-white shrink-0">
            <div className="flex items-center gap-2">
              <MessageCircleQuestion className="w-5 h-5 text-orange-500" />
              <span className="font-semibold text-gray-800">{questionMode === "screenshot" ? "截圖發問" : "我有問題"}</span>
              <span className="text-xs text-orange-600 bg-orange-50 rounded px-2 py-0.5 ml-1">
                影片暫停於 {secToDisplay(currentSec)}
              </span>
            </div>
            {/* 自訂關閉按鈕，同時支援 onClick 和 onPointerDown（Apple Pencil 相容） */}
            <button
              style={{
                width: 36, height: 36, borderRadius: 8, border: 'none',
                background: 'transparent', cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: '#6b7280', touchAction: 'manipulation'
              }}
              onPointerDown={(e) => { e.preventDefault(); setShowQuestion(false); if (!showFloatingVideo) videoPlayerRef.current?.play(); }}
              onClick={() => { setShowQuestion(false); if (!showFloatingVideo) videoPlayerRef.current?.play(); }}
              aria-label="關閉"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 全螢幕主體 */}
          <div className="flex flex-1 min-h-0 overflow-hidden">

            {/* ===== 截圖模式：左右並排 ===== */}
            {questionMode === "screenshot" && (
              <>
                {/* 裁切中：全寬顯示 */}
                {croppingImage && (
                  <div className="flex-1 flex items-center justify-center w-full h-full">
                    <ImageCropper
                      src={croppingImage}
                      onConfirm={(cropped) => {
                        setScreenshotDataUrl(cropped);
                        setCroppingImage(null);
                        // 裁切完成後不自動播放，讓用戶繼續填寫問題
                      }}
                      onCancel={() => {
                        setCroppingImage(null);
                        setShowQuestion(false);
                        setScreenshotDataUrl(null);
                        setAnswer("");
                        setQuestion("");
                        // 取消裁切後：若懸浮視窗仍開啟，不恢復主播放器（由關閉懸浮視窗時恢復）
                        if (!showFloatingVideo) {
                          videoPlayerRef.current?.play();
                        }
                      }}
                    />
                  </div>
                )}

                {/* 截圖載入中 */}
                {!croppingImage && !screenshotDataUrl && (
                  <div className="flex-1 flex items-center justify-center">
                    <div
                      className="border-2 border-dashed border-orange-200 rounded-xl p-10 text-center text-gray-400 text-sm cursor-pointer hover:border-orange-400 hover:text-orange-500 transition-colors max-w-md"
                      onClick={() => toast.info("請截圖後按 Ctrl+V 貼上，或等待自動截圖載入")}
                    >
                      <Camera className="w-12 h-12 mx-auto mb-3 opacity-40" />
                      <p className="font-medium text-gray-500 text-base">影片截圖載入中...</p>
                      <p className="text-xs mt-2 text-gray-300">或手動截圖後按 <kbd className="bg-gray-100 border border-gray-300 rounded px-1 text-xs">Ctrl+V</kbd> 貼上</p>
                    </div>
                  </div>
                )}

                {/* 左側：截圖預覽 ＋ 輸入框 */}
                {!croppingImage && screenshotDataUrl && (
                  <div className="w-1/2 flex flex-col border-r border-gray-200 bg-gray-50">
                    <div className="flex-1 flex items-center justify-center p-4 overflow-hidden">
                      <div className="relative w-full h-full flex items-center justify-center">
                        <img
                          src={screenshotDataUrl}
                          alt="截圖"
                          className="max-w-full max-h-full object-contain rounded-lg shadow-md"
                        />
                        <button
                          onClick={() => { setCroppingImage(screenshotDataUrl); setScreenshotDataUrl(null); setAnswer(""); }}
                          className="absolute top-2 right-2 bg-orange-500/80 text-white rounded-full px-2 py-0.5 text-xs hover:bg-orange-600"
                        >
                          重新裁切
                        </button>
                      </div>
                    </div>
                    {/* 輸入框固定在左側底部 */}
                    <div className="p-4 border-t border-gray-200 bg-white shrink-0">
                      <Textarea
                      value={question}
                      onChange={e => setQuestion(e.target.value)}
                      style={{ touchAction: 'manipulation' }}
                      placeholder={answer ? "繼續針對此截圖追問..." : "可補充說明（選填），或直接送出讓 AI 解釋截圖..."}
                        rows={3}
                        className="resize-none text-sm"
                        onKeyDown={e => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            submitQuestion();
                          }
                        }}
                      />
                      <Button
                        className="w-full mt-2"
                        onClick={submitQuestion}
                        onPointerDown={(e) => { if (!askQuestion.isPending) { e.preventDefault(); submitQuestion(); } }}
                        disabled={askQuestion.isPending}
                        style={{ touchAction: 'manipulation' }}
                      >
                        {askQuestion.isPending ? (
                          <><Loader2 className="w-4 h-4 animate-spin mr-2" /> AI 思考中...</>
                        ) : (
                          <><Send className="w-4 h-4 mr-2" /> {answer ? "繼續追問" : "送出問題"}</>
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {/* 右側：AI 回答 */}
                {!croppingImage && screenshotDataUrl && (
                  <div className="w-1/2 flex flex-col bg-white">
                    <div className="flex-1 overflow-y-auto p-6">
                      {answer ? (
                        <>
                          <div className="flex items-center justify-between mb-3">
                            <p className="text-sm font-semibold text-blue-700">AI 回答：</p>
                            <button
                              onClick={async () => {
                                if (isSaved) return;
                                // 若截圖是 base64 dataUrl，先上傳到 S3 取得真正 URL
                                let finalScreenshotUrl = lastImageUrl;
                                if (lastImageUrl && lastImageUrl.startsWith('data:')) {
                                  try {
                                    const base64Data = lastImageUrl.replace(/^data:\w+\/\w+;base64,/, '');
                                    const ext = lastImageUrl.match(/data:image\/(\w+);/)?.[1] || 'jpg';
                                    const uploadResult = await uploadQAImageMutation.mutateAsync({
                                      filename: `screenshot.${ext}`,
                                      contentType: `image/${ext}`,
                                      base64Data,
                                    });
                                    finalScreenshotUrl = uploadResult.url;
                                  } catch (e) {
                                    // 上傳失敗就不存截圖 URL
                                    finalScreenshotUrl = undefined;
                                  }
                                }
                                await saveQAMutation.mutateAsync({
                                  unitId,
                                  unitTitle: unit?.title ?? "",
                                  videoTimeSec: currentSec,
                                  questionText: lastQuestion || "截圖問答",
                                  aiAnswer: answer,
                                  screenshotUrl: finalScreenshotUrl,
                                  bookId: selectedBookId ?? undefined,
                                });
                                setIsSaved(true);
                                refetchSavedQA();
                                toast.success("已收藏此問答！");
                              }}
                              disabled={isSaved || saveQAMutation.isPending}
                              style={{
                                display: 'flex', alignItems: 'center', gap: 4,
                                padding: '4px 10px', borderRadius: 6, fontSize: 12, cursor: isSaved ? 'default' : 'pointer',
                                background: isSaved ? '#d1fae5' : '#eff6ff',
                                color: isSaved ? '#065f46' : '#1d4ed8',
                                border: `1px solid ${isSaved ? '#6ee7b7' : '#93c5fd'}`,
                                fontWeight: 500
                              }}
                            >
                              {isSaved ? '★ 已收藏' : '☆ 收藏此問答'}
                            </button>
                          </div>
                          <div className="text-sm text-gray-800 leading-relaxed">
                            <Streamdown>{answer}</Streamdown>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400">
                          <MessageCircleQuestion className="w-12 h-12 mb-3 opacity-30" />
                          <p className="text-sm">送出問題後，AI 回答將顯示在這裡</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ===== 文字模式（我有問題）===== */}
            {questionMode === "text" && (
              <div className="flex-1 flex flex-col max-w-2xl mx-auto w-full p-6 overflow-y-auto">
                {/* 附圖預覽 */}
                {pastedImage && (
                  <div className="relative rounded-xl overflow-hidden border border-gray-200 mb-4">
                    <img src={pastedImage.dataUrl} alt="附圖" className="w-full max-h-48 object-contain bg-gray-50" />
                    <button
                      onClick={() => setPastedImage(null)}
                      className="absolute top-2 right-2 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center hover:bg-black/80"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {answer ? (
                  <div className="bg-blue-50 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm font-medium text-blue-700">AI 回答：</p>
                      <button
                        onClick={async () => {
                          if (isSaved) return;
                          // 若截圖是 base64 dataUrl，先上傳到 S3 取得真正 URL
                          let finalScreenshotUrl2 = lastImageUrl;
                          if (lastImageUrl && lastImageUrl.startsWith('data:')) {
                            try {
                              const base64Data2 = lastImageUrl.replace(/^data:\w+\/\w+;base64,/, '');
                              const ext2 = lastImageUrl.match(/data:image\/(\w+);/)?.[1] || 'jpg';
                              const uploadResult2 = await uploadQAImageMutation.mutateAsync({
                                filename: `screenshot.${ext2}`,
                                contentType: `image/${ext2}`,
                                base64Data: base64Data2,
                              });
                              finalScreenshotUrl2 = uploadResult2.url;
                            } catch (e) {
                              finalScreenshotUrl2 = undefined;
                            }
                          }
                          await saveQAMutation.mutateAsync({
                            unitId,
                            unitTitle: unit?.title ?? "",
                            videoTimeSec: currentSec,
                            questionText: lastQuestion || question || "問答記錄",
                            aiAnswer: answer,
                            screenshotUrl: finalScreenshotUrl2,
                            bookId: selectedBookId ?? undefined,
                          });
                          setIsSaved(true);
                          refetchSavedQA();
                          toast.success("已收藏此問答！");
                        }}
                        disabled={isSaved || saveQAMutation.isPending}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 4,
                          padding: '4px 10px', borderRadius: 6, fontSize: 12, cursor: isSaved ? 'default' : 'pointer',
                          background: isSaved ? '#d1fae5' : '#eff6ff',
                          color: isSaved ? '#065f46' : '#1d4ed8',
                          border: `1px solid ${isSaved ? '#6ee7b7' : '#93c5fd'}`,
                          fontWeight: 500
                        }}
                      >
                        {isSaved ? '★ 已收藏' : '☆ 收藏此問答'}
                      </button>
                    </div>
                    <div className="text-sm text-gray-800 leading-relaxed overflow-y-auto" style={{ maxHeight: "340px" }}>
                      <Streamdown>{answer}</Streamdown>
                    </div>
                  </div>
                ) : (
                  <div>
                    {/* 上傳圖片按鈕 + 輸入框 */}
                    <div className="flex items-center gap-2 mb-2">
                      <label className="flex items-center gap-1 text-xs text-gray-500 cursor-pointer hover:text-orange-500 transition-colors">
                        <ImageIcon className="w-4 h-4" />
                        上傳圖片
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = (ev) => {
                              setPastedImage({ dataUrl: ev.target?.result as string, file });
                            };
                            reader.readAsDataURL(file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <span className="text-xs text-gray-300">或 Ctrl+V 貼上圖片</span>
                    </div>
                    <Textarea
                      value={question}
                      onChange={e => setQuestion(e.target.value)}
                      style={{ touchAction: 'manipulation' }}
                      placeholder={pastedImage ? "可補充說明（選填），或直接送出讓 AI 解釋圖片..." : "請輸入你的問題..."}
                      rows={3}
                      className="resize-none"
                      onKeyDown={e => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          submitQuestion();
                        }
                      }}
                    />
                    <Button
                      className="w-full mt-3"
                      onClick={submitQuestion}
                      onPointerDown={(e) => { if (!askQuestion.isPending && !isUploadingImage && (question.trim() || pastedImage)) { e.preventDefault(); submitQuestion(); } }}
                      disabled={(!question.trim() && !pastedImage) || askQuestion.isPending || isUploadingImage}
                      style={{ touchAction: 'manipulation' }}
                    >
                      {askQuestion.isPending || isUploadingImage ? (
                        <><Loader2 className="w-4 h-4 animate-spin mr-2" /> {isUploadingImage ? "上傳圖片中..." : "AI 思考中..."}</>
                      ) : (
                        <><Send className="w-4 h-4 mr-2" /> 送出問題</>
                      )}
                    </Button>
                  </div>
                )}
                {answer && (
                  <Button variant="outline" className="w-full mt-3" onClick={() => { setAnswer(""); setPastedImage(null); setIsSaved(false); setLastImageUrl(undefined); setLastQuestion(""); }}>
                    再問一個問題
                  </Button>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 收藏問答 Dialog */}
      <Dialog open={showSavedQA} onOpenChange={setShowSavedQA}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              📑 收藏的問答
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {!savedQAList || savedQAList.length === 0 ? (
              <p className="text-center text-gray-400 py-8">還沒有收藏任何問答</p>
            ) : (
              savedQAList.map((item) => (
                <div key={item.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => {
                        setShowSavedQA(false);
                        seekTo(item.videoTimeSec);
                        setCurrentSec(item.videoTimeSec);
                        toast.success(`已跳轉到 ${secToDisplay(item.videoTimeSec)}`);
                      }}
                      className="text-xs text-orange-600 font-medium bg-orange-50 hover:bg-orange-100 px-2 py-0.5 rounded cursor-pointer transition-colors"
                      title="點擊跳轉到此時間點"
                    >
                      ▶ {secToDisplay(item.videoTimeSec)}
                    </button>
                    <button
                      onClick={async () => {
                        await deleteSavedQAMutation.mutateAsync({ id: item.id });
                        refetchSavedQA();
                        toast.success("已刪除收藏");
                      }}
                      className="text-xs text-red-400 hover:text-red-600"
                    >
                      刪除
                    </button>
                  </div>
                  {/* 截圖縮圖（若有）*/}
                  {item.screenshotUrl && (
                    <div className="mt-1 mb-1">
                      <img
                        src={item.screenshotUrl}
                        alt="問題截圖"
                        className="rounded-lg border border-gray-200 object-contain bg-gray-50 cursor-pointer hover:opacity-90 transition-opacity"
                        style={{ maxHeight: 120, maxWidth: '100%' }}
                        onClick={() => window.open(item.screenshotUrl!, '_blank')}
                        title="點擊查看原圖"
                      />
                    </div>
                  )}
                  <p className="text-sm font-medium text-gray-800">🙋 {item.questionText}</p>
                  <div className="text-sm text-gray-600 bg-blue-50 rounded-lg p-3 max-h-48 overflow-y-auto">
                    <Streamdown>{item.aiAnswer}</Streamdown>
                  </div>
                  <p className="text-xs text-gray-400">{new Date(item.createdAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 繼續播放詢問 Dialog */}
      <Dialog open={showResumeDialog} onOpenChange={setShowResumeDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-blue-600">
              ▶ 繼續上次播放
            </DialogTitle>
          </DialogHeader>
          <p className="text-gray-600 text-sm">
            上次看到{" "}
            <span className="font-semibold text-blue-600">
              {String(Math.floor(resumePositionSec / 60)).padStart(2, '0')}:{String(Math.floor(resumePositionSec % 60)).padStart(2, '0')}
            </span>
            ，是否從上次繼續？
          </p>
          <div className="flex flex-col gap-3 mt-2">
            <Button
              className="w-full bg-blue-500 hover:bg-blue-600 text-white"
              onClick={() => {
                setShowResumeDialog(false);
                setTimeout(() => {
                  seekTo(resumePositionSec);
                }, 300);
              }}
            >
              繼續播放
            </Button>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => setShowResumeDialog(false)}
            >
              從頭開始
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 播放完成 Dialog */}
      <Dialog open={showEndDialog} onOpenChange={setShowEndDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-600">
              ✅ 完成此單元！
            </DialogTitle>
          </DialogHeader>
          <p className="text-gray-600 text-sm">恭喜你看完「{unit?.title}」，接下來要做什麼？</p>
          <div className="flex flex-col gap-3 mt-2">
            {onNextUnit && (
              <Button
                className="w-full bg-blue-500 hover:bg-blue-600 text-white"
                onClick={() => { setShowEndDialog(false); onNextUnit(); }}
              >
                ▶ 繼續看下一個影片
              </Button>
            )}
            <Button
              variant="outline"
              className="w-full border-orange-300 text-orange-600 hover:bg-orange-50"
              onClick={async () => {
                setShowEndDialog(false);
                setQuizAnswers({});
                setQuizSubmitted(false);
                setQuizQuestions([]);
                const result = await refetchQuiz();
                const qs = result.data ?? [];
                if (qs.length === 0) {
                  toast.info('此單元尚未出選擇題，請先請老師出題！');
                  return;
                }
                setQuizQuestions(qs);
                setShowQuiz(true);
              }}
            >
              📝 來個選擇題小測驗（5 題）
            </Button>
            <Button
              variant="ghost"
              className="w-full text-gray-500"
              onClick={() => { setShowEndDialog(false); onBack(); }}
            >
              返回單元列表
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===== 選擇題小測驗 Dialog ===== */}
      <Dialog open={showQuiz} onOpenChange={(open) => {
        if (!open) { setShowQuiz(false); setQuizSubmitted(false); }
      }}>
        <DialogContent className="max-w-2xl w-[95vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-orange-600">
              📝 選擇題小測驗
            </DialogTitle>
          </DialogHeader>
          {quizSubmitted ? (
            // 成績頁
            <div className="space-y-4">
              <div className="text-center py-4">
                <div className="text-4xl font-bold text-orange-500">
                  {quizQuestions.filter((q, i) => quizAnswers[i] === q.correctAnswer).length} / {quizQuestions.length}
                </div>
                <p className="text-gray-500 mt-1">答對題數</p>
              </div>
              {quizQuestions.map((q, i) => {
                const isCorrect = quizAnswers[i] === q.correctAnswer;
                return (
                  <div key={q.id} className={`rounded-lg p-4 border-2 ${isCorrect ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50'}`}>
                    <p className="font-medium text-sm mb-2">{i + 1}. {q.questionText}</p>
                    {['A', 'B', 'C', 'D'].map(opt => {
                      const val = q[`option${opt}` as keyof typeof q] as string | null;
                      if (!val) return null;
                      const isMyAnswer = quizAnswers[i] === opt;
                      const isAnswer = q.correctAnswer === opt;
                      return (
                        <div key={opt} className={`text-sm px-3 py-1 rounded mt-1 ${
                          isAnswer ? 'bg-green-200 font-semibold' : isMyAnswer ? 'bg-red-200' : 'bg-white'
                        }`}>
                          {opt}. {val} {isAnswer ? '✅' : isMyAnswer ? '❌' : ''}
                        </div>
                      );
                    })}
                    {q.explanation && <p className="text-xs text-gray-600 mt-2 border-t pt-2">解析：{q.explanation}</p>}
                  </div>
                );
              })}
              <div className="flex gap-3 pt-2">
                <Button className="flex-1" onClick={() => { setQuizAnswers({}); setQuizSubmitted(false); }}>再做一次</Button>
                <Button variant="outline" className="flex-1" onClick={() => setShowQuiz(false)}>關閉</Button>
              </div>
            </div>
          ) : (
            // 作答頁
            <div className="space-y-5">
              {quizQuestions.map((q, i) => (
                <div key={q.id} className="border rounded-lg p-4">
                  <p className="font-medium text-sm mb-3">{i + 1}. {q.questionText}</p>
                  <div className="space-y-2">
                    {(['A', 'B', 'C', 'D'] as const).map(opt => {
                      const val = q[`option${opt}` as keyof typeof q] as string | null;
                      if (!val) return null;
                      return (
                        <label key={opt} className={`flex items-center gap-2 cursor-pointer rounded-lg px-3 py-2 border transition-colors ${
                          quizAnswers[i] === opt ? 'border-orange-400 bg-orange-50' : 'border-gray-200 hover:bg-gray-50'
                        }`}>
                          <input
                            type="radio"
                            name={`q-${i}`}
                            value={opt}
                            checked={quizAnswers[i] === opt}
                            onChange={() => setQuizAnswers(prev => ({ ...prev, [i]: opt }))}
                            className="accent-orange-500"
                          />
                          <span className="text-sm">{opt}. {val}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="flex gap-3 pt-2">
                <Button
                  className="flex-1 bg-orange-500 hover:bg-orange-600 text-white"
                  disabled={Object.keys(quizAnswers).length < quizQuestions.length}
                  onClick={() => setQuizSubmitted(true)}
                >
                  {Object.keys(quizAnswers).length < quizQuestions.length
                    ? `還有 ${quizQuestions.length - Object.keys(quizAnswers).length} 題未作答`
                    : '提交答案'}
                </Button>
                <Button variant="outline" className="flex-1" onClick={() => setShowQuiz(false)}>取消</Button>
              </div>
            </div>
          )}
                </DialogContent>
      </Dialog>
      {/* PDF 截圖裁切強式視窗 */}
      {pdfScreenshotSrc && (
        <Dialog open={true} onOpenChange={() => setPdfScreenshotSrc(null)}>
          <DialogContent className="max-w-4xl w-full h-[90vh] flex flex-col p-0">
            <DialogHeader className="px-4 py-3 border-b flex-shrink-0">
              <DialogTitle>截圖裁切</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-hidden">
              <ImageCropper
                src={pdfScreenshotSrc}
                onConfirm={(croppedDataUrl) => {
                  setScreenshotDataUrl(croppedDataUrl);
                  setQuestionMode('screenshot');
                  setShowQuestion(true);
                  setPdfScreenshotSrc(null);
                  toast.success('截圖已貼入，可直接發問！');
                }}
                onCancel={() => setPdfScreenshotSrc(null)}
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* 智能影音截圖手稿：ImageEditorModal（比照智能書本） */}
      {lectureScreenshotSrc && (
        <ImageEditorModal
          src={lectureScreenshotSrc}
          showActionChoice={true}
          onConfirm={async (editedDataUrl, action) => {
            setLectureScreenshotSrc(null);
            if (action === 'note') {
              // 存入手稿：截圖作為背景開啟畫板
              const timeSec = currentSec;
              setLectureDrawingTimeSec(timeSec);
              setLectureDrawingBg(editedDataUrl);
              setLectureDrawingKey(k => k + 1);
              setLectureDrawingOpen(true);
              setLectureDrawingNoteId(null);
              setLectureDrawingJson(undefined);
              toast.success('截圖已載入影音手稿！');
            } else {
              // 貼到 AI 問答
              setScreenshotDataUrl(editedDataUrl);
              setQuestionMode('screenshot');
              setShowQuestion(true);
              toast.success('截圖已貼入問答框！');
            }
          }}
          onCancel={() => setLectureScreenshotSrc(null)}
        />
      )}

      {/* 自製影片浮動視窗 */}
      {showFloatingVideo && unit?.videoUrl && (
        <FloatingVideoWindow
          videoUrl={unit.videoUrl}
          title={unit.title}
          seekTo={videoSeekTo}
          onTimeUpdate={setCurrentSec}
          onScreenshot={(dataUrl) => {
            // 截圖後進入裁切流程（懸浮視窗已暫停，不需再暫停主播放器）
            setQuestionMode("screenshot");
            setShowQuestion(true);
            setAnswer("");
            setPastedImage(null);
            setScreenshotDataUrl(null);
            setCroppingImage(dataUrl);
          }}
          onClose={closeFloatingVideo}
        />
      )}
    </div>
  );
}
// ==================== 課程詳情（單元列表）====================
function CourseDetail({
  courseId,
  onBack,
  onSelectUnit,
}: {
  courseId: number;
  onBack: () => void;
  onSelectUnit: (unitId: number, unitIds: number[]) => void;
}) {
  const { data: course } = trpc.videoCourseStudent.getCourse.useQuery({ courseId });

  if (!course) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" /> 返回
        </Button>
        <div>
          <h1 className="text-xl font-bold text-gray-900">{course.title}</h1>
          {course.description && <p className="text-gray-500 text-sm">{course.description}</p>}
        </div>
      </div>

      {!course.units?.length ? (
        <div className="text-center py-16 text-gray-400">
          <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>此課程尚未加入任何單元</p>
        </div>
      ) : (
        <div className="space-y-3">
          {course.units.map((unit, idx) => {
            const totalPoints = unit.knowledgePoints?.length ?? 0;
            const completedPoints = unit.completedPointIds?.length ?? 0;
            const progress = totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : 0;
            return (
              <button
                key={unit.id}
                onClick={() => onSelectUnit(unit.id, course.units!.map((u: any) => u.id))}
                className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start gap-3">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-blue-50 text-blue-600 font-bold text-sm shrink-0">
                    {idx + 1}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900">{unit.title}</p>
                    {totalPoints > 0 && (
                      <div className="mt-2">
                        <div className="flex justify-between text-xs text-gray-500 mb-1">
                          <span>{completedPoints}/{totalPoints} 知識點</span>
                          <span>{progress}%</span>
                        </div>
                        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-500 rounded-full transition-all"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <ChevronLeft className="w-4 h-4 text-gray-400 rotate-180 shrink-0 mt-1" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==================== 可嵌入版本（用於 TutorChat 分頁）====================
export function VideoCourseEmbedded({ subjectId, bookId, jumpTo, onJumpConsumed, onOpenHandwriting }: { subjectId?: number; bookId?: number; jumpTo?: { unitId: number; timeSec: number } | null; onJumpConsumed?: () => void; onOpenHandwriting?: (bgImage?: string, pdfPage?: number) => void }) {
  const { data: courses, isLoading } = trpc.videoCourseStudent.listCourses.useQuery(
    bookId ? { bookId } : subjectId ? { subjectId } : undefined
  );
  const [view, setView] = useState<View>("courses");
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [courseUnitIds, setCourseUnitIds] = useState<number[]>([]);
  const [jumpTimeSec, setJumpTimeSec] = useState<number | undefined>(undefined);

  // 當 jumpTo 改變時，自動切換到播放 view
  useEffect(() => {
    if (jumpTo) {
      setSelectedUnitId(jumpTo.unitId);
      setJumpTimeSec(jumpTo.timeSec);
      setView('unit-player');
      // 跳轉完成後通知父元件清除 jumpTo
      if (onJumpConsumed) onJumpConsumed();
    }
  }, [jumpTo?.unitId, jumpTo?.timeSec]);

  const handleSelectUnit = (unitId: number, unitIds: number[]) => {
    setSelectedUnitId(unitId);
    setCourseUnitIds(unitIds);
    setView("unit-player");
  };

  const handleNextUnit = () => {
    if (!selectedUnitId || !courseUnitIds.length) return;
    const idx = courseUnitIds.indexOf(selectedUnitId);
    if (idx >= 0 && idx < courseUnitIds.length - 1) {
      setSelectedUnitId(courseUnitIds[idx + 1]);
    }
  };

  const hasNextUnit = selectedUnitId && courseUnitIds.length > 0
    ? courseUnitIds.indexOf(selectedUnitId) < courseUnitIds.length - 1
    : false;

  if (view === "unit-player" && selectedUnitId) {
    return (
      <UnitPlayer
        unitId={selectedUnitId}
        subjectId={subjectId}
        onBack={() => { setView("course-detail"); setJumpTimeSec(undefined); }}
        onNextUnit={hasNextUnit ? handleNextUnit : undefined}
        initialTimeSec={jumpTimeSec}
        onOpenHandwriting={onOpenHandwriting}
      />
    );
  }

  if (view === "course-detail" && selectedCourseId) {
    return (
      <CourseDetail
        courseId={selectedCourseId}
        onBack={() => setView("courses")}
        onSelectUnit={(unitId, unitIds) => handleSelectUnit(unitId, unitIds)}
      />
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-gray-50">
      <div className="p-4 max-w-2xl mx-auto">
        <h1 className="text-xl font-bold text-gray-900 mb-1">智能影音</h1>
        <p className="text-gray-500 text-sm mb-4">AI 輔助影音課程，邊看邊學</p>

        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
          </div>
        ) : !courses?.length ? (
          <div className="text-center py-20 text-gray-400">
            <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
            <p>目前沒有可用的課程</p>
          </div>
        ) : (
          <div className="space-y-3">
            {courses.map((course) => (
              <button
                key={course.id}
                onClick={() => { setSelectedCourseId(course.id); setView("course-detail"); }}
                className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                    <Video className="w-5 h-5 text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-gray-900">{course.title}</p>
                    {course.description && <p className="text-sm text-gray-500 truncate">{course.description}</p>}
                    <p className="text-xs text-gray-400 mt-0.5">{course.unitCount ?? 0} 個單元</p>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-gray-400 rotate-180 shrink-0" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== 課程列表 ====================
export default function VideoCourse() {
  const { data: courses, isLoading } = trpc.videoCourseStudent.listCourses.useQuery();
  // 解析 URL 參數（從智能手稿點擊跳回影片用）
  const urlParams = new URLSearchParams(window.location.search);
  const urlUnitId = urlParams.get('unitId') ? Number(urlParams.get('unitId')) : null;
  const urlTimeSec = urlParams.get('t') ? Number(urlParams.get('t')) : undefined;
  const [view, setView] = useState<View>(() => urlUnitId ? 'unit-player' : 'courses');
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(urlUnitId);
  const [initialTimeSec] = useState<number | undefined>(urlTimeSec);
  const [courseUnitIds, setCourseUnitIds] = useState<number[]>([]);
  const [, navigate] = useLocation();

  const handleSelectUnit = (unitId: number, unitIds: number[]) => {
    setSelectedUnitId(unitId);
    setCourseUnitIds(unitIds);
    setView("unit-player");
  };

  const handleNextUnit = () => {
    if (!selectedUnitId || !courseUnitIds.length) return;
    const idx = courseUnitIds.indexOf(selectedUnitId);
    if (idx >= 0 && idx < courseUnitIds.length - 1) {
      setSelectedUnitId(courseUnitIds[idx + 1]);
    }
  };

  const hasNextUnit = selectedUnitId && courseUnitIds.length > 0
    ? courseUnitIds.indexOf(selectedUnitId) < courseUnitIds.length - 1
    : false;

  if (view === "unit-player" && selectedUnitId) {
    return (
      <UnitPlayer
        unitId={selectedUnitId}
        onBack={() => { setView("course-detail"); }}
        onNextUnit={hasNextUnit ? handleNextUnit : undefined}
        initialTimeSec={initialTimeSec}
      />
    );
  }

  if (view === "course-detail" && selectedCourseId) {
    return (
      <CourseDetail
        courseId={selectedCourseId}
        onBack={() => setView("courses")}
        onSelectUnit={(unitId, unitIds) => handleSelectUnit(unitId, unitIds)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="p-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">智能影音</h1>
      <p className="text-gray-500 text-sm mb-6">AI 輔助影音課程，邊看邊學</p>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        </div>
      ) : !courses?.length ? (
        <div className="text-center py-20 text-gray-400">
          <Video className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>目前沒有可用的課程</p>
        </div>
      ) : (
        <div className="space-y-3">
          {courses.map((course) => (
            <button
              key={course.id}
              onClick={() => { setSelectedCourseId(course.id); setView("course-detail"); }}
              className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
                  <Video className="w-5 h-5 text-blue-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{course.title}</p>
                  {course.description && <p className="text-sm text-gray-500 truncate">{course.description}</p>}
                  <p className="text-xs text-gray-400 mt-0.5">{course.unitCount ?? 0} 個單元</p>
                </div>
                <ChevronLeft className="w-4 h-4 text-gray-400 rotate-180 shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
