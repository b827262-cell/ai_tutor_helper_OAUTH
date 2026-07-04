/**
 * DrawingCanvas v5 — 全功能繪圖板
 * 新增：多頁支援（垂直合併送出）、縮放把手（8控制點）、畫布縮放/平移（滑鼠滾輪+雙指）
 * 保留：選取工具、防 iOS 長按、Catmull-Rom 平滑筆跡
 */
import { useRef, useState, useEffect, useCallback, useLayoutEffect } from "react";
import {
  Pen, Eraser, Trash2, RotateCcw, X,
  Type, Minus, Square, Circle, ArrowRight,
  Image as ImageIcon, Sigma, Redo2, MousePointer2,
  Plus, ZoomIn, ZoomOut, Maximize2, Highlighter, StickyNote, ChevronDown, ChevronUp
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ImageEditorModal from "@/components/ImageEditorModal";
import { useIsTouchDevice } from "@/hooks/useMobile";

export type BackgroundTemplate = 'blank' | 'lined' | 'grid' | 'dotted';

export interface DrawingCanvasProps {
  questionText?: string;
  onSubmit: (imageDataUrl: string, pagesJson?: string) => void;
  onCancel: () => void;
  noteMode?: boolean;
  submitLabel?: string;
  initialPagesJson?: string; // JSON string of PageData[] for restoring saved drawing
  backgroundImage?: string; // data URL or S3 URL — drawn as background before strokes
  backgroundFit?: 'contain' | 'fill'; // 背景圖適配模式：contain（保持比例置中，預設）或 fill（填滿畫板）
  onSave?: (imageDataUrl: string, pagesJson: string) => void; // save without closing
  saveLabel?: string; // label for the save button
  onNewNote?: () => void; // clear canvas and start fresh (new note)
  onDeleteNote?: () => void; // delete current note
  onLoadBackground?: () => void; // 重新載入本頁 PDF 背景（由父層觸發截圖）
  defaultTemplate?: BackgroundTemplate; // 預設底圖樣板（空白筆記用）
  initialScreenshot?: string | null; // 載入截圖到畫板
  appendScreenshot?: string | null; // 插入截圖到現有筆記的最後一頁（以截圖為背景新增一頁）
  onPasteOcr?: (imageBase64: string, onResult: (text: string) => void) => void; // 貼上截圖時選擇 OCR 辨識文字（由父層處理，完成後回傳文字插入畫板）
  saveTriggerRef?: React.MutableRefObject<(() => void) | null>; // 父層可透過此 ref 呼叫內部儲存
  appendScreenshotTriggerRef?: React.MutableRefObject<((dataUrl: string, srtContext?: string) => void) | null>; // 父層可透過此 ref 觸發插入截圖（影片截圖用）
  isSaving?: boolean; // 父層傳入儲存中狀態，顯示 loading
  hideImageTool?: boolean; // 隱藏「圖片」工具（純手寫模式）
  exportWithoutBackground?: boolean; // 儲存時只輸出筆跡，不把 PDF 底圖合成進預覽圖
}

// ─── 型別 ──────────────────────────────────────────────────────────────────
type ToolType = "select" | "pen" | "highlighter" | "eraser" | "line" | "rect" | "circle" | "ellipse"
  | "arrow" | "arrow2" | "text" | "symbol" | "image";

type Point = { x: number; y: number; pressure: number };

interface Stroke {
  id: string; type: "pen";
  points: Point[]; color: string; width: number;
}
interface EraserStroke {
  id: string; type: "eraser";
  points: Point[]; width: number;
}
interface HighlighterStroke {
  id: string; type: "highlighter";
  points: Point[]; color: string; width: number;
}
interface ShapeItem {
  id: string;
  type: "line" | "rect" | "circle" | "ellipse" | "arrow" | "arrow2";
  x1: number; y1: number; x2: number; y2: number;
  color: string; width: number;
}
interface TextItem {
  id: string; type: "text";
  x: number; y: number;
  text: string; color: string; fontSize: number;
}
interface ImageItem {
  id: string; type: "image";
  x: number; y: number; w: number; h: number; src: string;
}
type DrawItem = Stroke | EraserStroke | HighlighterStroke | ShapeItem | TextItem | ImageItem;

// 便利貼
interface StickyNoteItem {
  id: string;
  x: number; y: number;
  w?: number; h?: number; // 自訂大小（未設定則用預設）
  text: string;
  color: string; // 背景色
  collapsed: boolean;
}

// 每頁資料
interface PageData {
  items: DrawItem[];
  textItems: TextItem[];
  imageItems: ImageItem[];
  stickyNotes?: StickyNoteItem[];
}

// 縮放把手方向
type HandleDir = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

// ─── 常數 ──────────────────────────────────────────────────────────────────
const COLORS = [
  { value: "#dc2626", label: "紅" },
  { value: "#1a1a1a", label: "黑" },
  { value: "#1d4ed8", label: "藍" },
  { value: "#16a34a", label: "綠" },
  { value: "#9333ea", label: "紫" },
  { value: "#d97706", label: "橙" },
  { value: "#FFFF00", label: "黃" },
  { value: "#ffffff", label: "白" },
  { value: "#00BFFF", label: "天空" },
];
const MAX_PAGES = 5;
// 螢光筆專用顏色（真正的螢光色）
const HIGHLIGHT_COLORS = [
  { value: "#FFFF00", label: "螢光黃" },
  { value: "#00FF7F", label: "螢光綠" },
  { value: "#FF69B4", label: "螢光粉" },
  { value: "#00BFFF", label: "螢光藍" },
  { value: "#FF6600", label: "螢光橙" },
];
const WIDTHS = [1, 2, 4, 7];
const HANDLE_SIZE = 6;

const MATH_SYMBOLS = [
  "∫", "∬", "∭", "∮", "∂", "∇", "∑", "∏",
  "√", "∛", "∞", "π", "ε", "δ", "θ", "λ",
  "μ", "σ", "φ", "ω", "α", "β", "γ",
  "±", "×", "÷", "≤", "≥", "≠", "≈", "≡",
  "∈", "∉", "⊂", "⊃", "∪", "∩", "∀", "∃",
  "→", "←", "↔", "⇒", "⇐", "⇔",
  "¹", "²", "³", "ⁿ", "₁", "₂", "₃", "ₙ",
  "°", "′", "″", "‖", "⊥", "∠", "△", "□",
  "lim", "log", "ln", "sin", "cos", "tan",
  "dx", "dy", "dt", "Δx", "Δy",
];

// ─── 繪圖輔助 ──────────────────────────────────────────────────────────────

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, template: BackgroundTemplate = 'lined') {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  if (template === 'blank') {
    // 純白，不畫任何線
    return;
  }
  if (template === 'lined') {
    // 橫線（每 36px 一條）+ 左側紅色邊線
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 0.5;
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(48, 0); ctx.lineTo(48, h); ctx.stroke();
    return;
  }
  if (template === 'grid') {
    // 方格（每 36px 橫線 + 縱線）
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 0.5;
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = 36; x < w; x += 36) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    return;
  }
  if (template === 'dotted') {
    // 點陣（每 24px 一個點）
    ctx.fillStyle = "#d1d5db";
    for (let y = 24; y < h; y += 24) {
      for (let x = 24; x < w; x += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }
}

function drawCatmullRom(ctx: CanvasRenderingContext2D, points: Point[], color: string, baseWidth: number, isEraser: boolean, isHighlighter = false) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  if (isEraser) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.lineWidth = baseWidth;
  } else if (isHighlighter) {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = baseWidth;
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = color;
  }
  if (points.length === 2) {
    if (!isEraser) ctx.lineWidth = baseWidth * (0.5 + (points[1].pressure > 0 ? points[1].pressure : 0.5));
    ctx.beginPath(); ctx.moveTo(points[0].x, points[0].y); ctx.lineTo(points[1].x, points[1].y); ctx.stroke();
    ctx.restore(); return;
  }
  const pts = [
    { x: points[0].x * 2 - points[1].x, y: points[0].y * 2 - points[1].y, pressure: points[0].pressure },
    ...points,
    { x: points[points.length-1].x*2 - points[points.length-2].x, y: points[points.length-1].y*2 - points[points.length-2].y, pressure: points[points.length-1].pressure },
  ];

  if (isEraser || isHighlighter) {
    // 橡皮擦 / 螢光筆：線寬一致，用單一 path 一次 stroke（最快）
    ctx.beginPath(); ctx.moveTo(pts[1].x, pts[1].y);
    for (let i = 1; i < pts.length - 2; i++) {
      const p0=pts[i-1], p1=pts[i], p2=pts[i+1], p3=pts[i+2];
      const cp1x = p1.x + (p2.x - p0.x) / 6, cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6, cp2y = p2.y - (p3.y - p1.y) / 6;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
    }
    ctx.stroke();
  } else {
    // 一般筆：每段分開 stroke，讓壓力感應線寬變化正確顯示
    for (let i = 1; i < pts.length - 2; i++) {
      const p0=pts[i-1], p1=pts[i], p2=pts[i+1], p3=pts[i+2];
      const cp1x = p1.x + (p2.x - p0.x) / 6, cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6, cp2y = p2.y - (p3.y - p1.y) / 6;
      const lw = baseWidth * (0.5 + (p2.pressure > 0 ? p2.pressure : 0.5));
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawArrowHead(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, size: number) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI/6), toY - size * Math.sin(angle - Math.PI/6));
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI/6), toY - size * Math.sin(angle + Math.PI/6));
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, item: ShapeItem, selected = false) {
  ctx.save();
  ctx.strokeStyle = item.color; ctx.lineWidth = item.width;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.globalCompositeOperation = "source-over";
  if (selected) { ctx.shadowColor = "#3b82f6"; ctx.shadowBlur = 6; }
  const { x1, y1, x2, y2 } = item;
  const arrowSize = Math.max(10, item.width * 4);
  switch (item.type) {
    case "line": ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); break;
    case "rect": ctx.strokeRect(Math.min(x1,x2), Math.min(y1,y2), Math.abs(x2-x1), Math.abs(y2-y1)); break;
    case "circle": { const r=Math.sqrt((x2-x1)**2+(y2-y1)**2); ctx.beginPath(); ctx.arc(x1,y1,r,0,Math.PI*2); ctx.stroke(); break; }
    case "ellipse": { const rx=Math.abs(x2-x1)/2, ry=Math.abs(y2-y1)/2, cx=(x1+x2)/2, cy=(y1+y2)/2; ctx.beginPath(); ctx.ellipse(cx,cy,rx,ry,0,0,Math.PI*2); ctx.stroke(); break; }
    case "arrow": ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); drawArrowHead(ctx,x1,y1,x2,y2,arrowSize); break;
    case "arrow2": ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); drawArrowHead(ctx,x1,y1,x2,y2,arrowSize); drawArrowHead(ctx,x2,y2,x1,y1,arrowSize); break;
  }
  ctx.restore();
}

// 取得形狀的 bounding box
function getShapeBBox(item: ShapeItem): { lx: number; ty: number; rx: number; by: number } {
  if (item.type === "circle") {
    const r = Math.sqrt((item.x2-item.x1)**2+(item.y2-item.y1)**2);
    return { lx: item.x1-r, ty: item.y1-r, rx: item.x1+r, by: item.y1+r };
  }
  return {
    lx: Math.min(item.x1, item.x2), ty: Math.min(item.y1, item.y2),
    rx: Math.max(item.x1, item.x2), by: Math.max(item.y1, item.y2),
  };
}

// 取得 8 個縮放把手的位置
function getHandles(bbox: { lx: number; ty: number; rx: number; by: number }): Record<HandleDir, { x: number; y: number }> {
  const { lx, ty, rx, by } = bbox;
  const mx = (lx+rx)/2, my = (ty+by)/2;
  return {
    nw: {x:lx, y:ty}, n: {x:mx, y:ty}, ne: {x:rx, y:ty},
    e:  {x:rx, y:my},
    se: {x:rx, y:by}, s: {x:mx, y:by}, sw: {x:lx, y:by},
    w:  {x:lx, y:my},
  };
}

function drawHandles(ctx: CanvasRenderingContext2D, bbox: { lx: number; ty: number; rx: number; by: number }) {
  const handles = getHandles(bbox);
  ctx.save();
  ctx.strokeStyle = "#3b82f6"; ctx.lineWidth = 1;
  ctx.setLineDash([4,3]);
  ctx.strokeRect(bbox.lx, bbox.ty, bbox.rx-bbox.lx, bbox.by-bbox.ty);
  ctx.setLineDash([]);
  for (const pos of Object.values(handles)) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(pos.x - HANDLE_SIZE, pos.y - HANDLE_SIZE, HANDLE_SIZE*2, HANDLE_SIZE*2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function hitTestHandle(bbox: { lx: number; ty: number; rx: number; by: number }, px: number, py: number): HandleDir | null {
  const handles = getHandles(bbox);
  for (const [dir, pos] of Object.entries(handles)) {
    if (Math.abs(px - pos.x) <= HANDLE_SIZE + 2 && Math.abs(py - pos.y) <= HANDLE_SIZE + 2) {
      return dir as HandleDir;
    }
  }
  return null;
}

function hitTestShape(item: ShapeItem, px: number, py: number): boolean {
  const tol = Math.max(8, item.width + 4);
  switch (item.type) {
    case "line": case "arrow": case "arrow2": {
      const { x1,y1,x2,y2 } = item;
      const len = Math.sqrt((x2-x1)**2+(y2-y1)**2);
      if (len < 1) return false;
      const t = Math.max(0, Math.min(1, ((px-x1)*(x2-x1)+(py-y1)*(y2-y1))/(len*len)));
      return Math.sqrt((px-(x1+t*(x2-x1)))**2+(py-(y1+t*(y2-y1)))**2) <= tol;
    }
    case "rect": {
      const lx=Math.min(item.x1,item.x2), rx=Math.max(item.x1,item.x2);
      const ty=Math.min(item.y1,item.y2), by=Math.max(item.y1,item.y2);
      return (Math.abs(px-lx)<=tol&&py>=ty-tol&&py<=by+tol)||(Math.abs(px-rx)<=tol&&py>=ty-tol&&py<=by+tol)||
             (Math.abs(py-ty)<=tol&&px>=lx-tol&&px<=rx+tol)||(Math.abs(py-by)<=tol&&px>=lx-tol&&px<=rx+tol);
    }
    case "circle": {
      const r=Math.sqrt((item.x2-item.x1)**2+(item.y2-item.y1)**2);
      return Math.abs(Math.sqrt((px-item.x1)**2+(py-item.y1)**2)-r)<=tol;
    }
    case "ellipse": {
      const rx=Math.abs(item.x2-item.x1)/2, ry=Math.abs(item.y2-item.y1)/2;
      const cx=(item.x1+item.x2)/2, cy=(item.y1+item.y2)/2;
      if (rx<1||ry<1) return false;
      return Math.abs(Math.sqrt(((px-cx)/rx)**2+((py-cy)/ry)**2)-1)<=tol/Math.min(rx,ry);
    }
  }
  return false;
}

function drawTextItem(ctx: CanvasRenderingContext2D, item: TextItem) {
  if (!item.text) return;
  ctx.save();
  ctx.font = `${item.fontSize}px "Noto Sans TC", "Helvetica Neue", sans-serif`;
  ctx.fillStyle = item.color; ctx.textBaseline = "top";
  ctx.globalCompositeOperation = "source-over";
  item.text.split("\n").forEach((line, i) => ctx.fillText(line, item.x, item.y + i*(item.fontSize*1.4)));
  ctx.restore();
}

function drawImageItem(ctx: CanvasRenderingContext2D, item: ImageItem, imgCache: Map<string, HTMLImageElement>) {
  const img = imgCache.get(item.id);
  if (!img) return;
  ctx.save(); ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(img, item.x, item.y, item.w, item.h);
  ctx.restore();
}

// ─── 主元件 ────────────────────────────────────────────────────────────────
export default function DrawingCanvas({ questionText, onSubmit, onCancel, noteMode = false, submitLabel, initialPagesJson, backgroundImage, backgroundFit = 'contain', onSave, saveLabel, onNewNote, onDeleteNote, onLoadBackground, defaultTemplate, initialScreenshot, appendScreenshot, onPasteOcr, saveTriggerRef, appendScreenshotTriggerRef, isSaving = false, hideImageTool = false, exportWithoutBackground = false }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement>(null); // 底層：只畫 PDF 背景
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null); // 外層捲動容器（有背景圖時用）
  const isTouchDevice = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertImageFromDataUrlRef = useRef<((src: string) => void) | null>(null);

  // ── 多頁狀態 ──────────────────────────────────────────────────────────────
  const [currentPage, setCurrentPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const pagesRef = useRef<PageData[]>([{ items: [], textItems: [], imageItems: [] }]);

  // ── 當前頁資料 ref ────────────────────────────────────────────────────────
  const itemsRef = useRef<DrawItem[]>([]);
  const redoRef = useRef<DrawItem[]>([]);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const currentStrokeRef = useRef<Stroke | EraserStroke | null>(null);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const currentShapeRef = useRef<ShapeItem | null>(null);
  const isDrawingRef = useRef(false);
  // RAF 節流：避免每個 pointermove 都重繪，提升書寫流暢度
  const drawRafRef = useRef<number | null>(null);

  // ── 選取狀態 ──────────────────────────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const dragSelectRef = useRef<{ id: string; offX: number; offY: number } | null>(null);
  const resizeHandleRef = useRef<{ id: string; dir: HandleDir; origShape: ShapeItem } | null>(null);

  // ── 畫布縮放/平移（已停用，固定 1:1 避免跑版）─────────────────────────────
  const panOffset = { x: 0, y: 0 };
  const zoomRef = useRef(1);
  const panOffsetRef = useRef({ x: 0, y: 0 });
  // ── 顯示縮放（CSS transform，不影響座標）───────────────────────────────────
  const isTouchDeviceInit = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 1);
  const [canvasZoom, setCanvasZoom] = useState(0.85);
  const canvasZoomRef = useRef(0.85);
  // zoom 用 canvasZoom，讓文字 overlay 位置和字體大小隨畫布縮放同步
  const zoom = canvasZoom;
  // 貼上截圖選擇選單
  const [pasteChoiceData, setPasteChoiceData] = useState<string | null>(null); // base64 data URL
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const spaceDownRef = useRef(false);
  const lastTouchDistRef = useRef<number | null>(null);
  const lastTouchCenterRef = useRef<{ x: number; y: number } | null>(null);

  // ── 橡皮擦游標 ────────────────────────────────────────────────────────────
  const [eraserPos, setEraserPos] = useState<{ x: number; y: number } | null>(null);
  const [eraserSize, setEraserSize] = useState(20);

  // ── 文字方塊 ──────────────────────────────────────────────────────────────
  const [textItems, setTextItems] = useState<TextItem[]>([]);
  const textItemsRef = useRef<TextItem[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const textDragOffRef = useRef({ x: 0, y: 0 });

  // ── 圖片項目 ──────────────────────────────────────────────────────────────
  const [imageItems, setImageItems] = useState<ImageItem[]>([]);
  const imageItemsRef = useRef<ImageItem[]>([]);
  const dragImgRef = useRef<{ id: string; offX: number; offY: number } | null>(null);
  const resizeImgRef = useRef<{ id: string; startX: number; startY: number; startW: number; startH: number; aspectRatio: number } | null>(null);
  // 圖片裁切 Modal
  const [importCropSrc, setImportCropSrc] = useState<string | null>(null);

  // ── 便利貼 ────────────────────────────────────────────────────────────────
  const [stickyNotes, setStickyNotes] = useState<StickyNoteItem[]>([]);
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null);
  const [draggingStickyId, setDraggingStickyId] = useState<string | null>(null);
  const stickyDragOffRef = useRef({ x: 0, y: 0 });
  const stickyResizeRef = useRef<{ id: string; startX: number; startY: number; origW: number; origH: number } | null>(null);

  // ── 背景圖 ────────────────────────────────────────────────────────────────
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const [bgImageLoaded, setBgImageLoaded] = useState(false);
  const [bgImageNaturalSize, setBgImageNaturalSize] = useState<{ w: number; h: number } | null>(null);
  // 多頁背景圖（每頁各自的背景圖，第 0 頁用 bgImageRef）
  const pageBgImagesRef = useRef<(HTMLImageElement | null)[]>([null]);
  // 底圖樣板（空白筆記用）
  const [bgTemplate, setBgTemplate] = useState<BackgroundTemplate>(defaultTemplate ?? 'lined');
  const bgTemplateRef = useRef<BackgroundTemplate>(defaultTemplate ?? 'lined');
  // 每頁的底圖樣板（切換頁面時恢復）
  const pageTemplatesRef = useRef<BackgroundTemplate[]>([defaultTemplate ?? 'lined']);
  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showDeletePageMenu, setShowDeletePageMenu] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false); // X 按鈕確認關閉對話框

  // ── UI 狀態 ───────────────────────────────────────────────────────────────
  const [tool, setTool] = useState<ToolType>("pen");
  const toolRef = useRef<ToolType>("pen");
  const [color, setColor] = useState("#dc2626");
  const colorRef = useRef("#dc2626");
  const [highlightColor, setHighlightColor] = useState("#FFFF00");
  const highlightColorRef = useRef("#FFFF00");
  const [width, setWidth] = useState(2);
  const [fontSize, setFontSize] = useState(18);
  const [questionCollapsed, setQuestionCollapsed] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const [hasContent, setHasContent] = useState(false);
  const [showSymbolPanel, setShowSymbolPanel] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);

  // 同步 ref
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);
  useEffect(() => { toolRef.current = tool; }, [tool]);
  // zoom/pan 固定不變，無需同步 ref
  useEffect(() => { highlightColorRef.current = highlightColor; }, [highlightColor]);
  useEffect(() => { colorRef.current = color; }, [color]);

  // ── 初始化：載入已儲存的筆跡（只在掛載時執行一次）
  useEffect(() => {
    if (!initialPagesJson) return;
    try {
      const pages: PageData[] = JSON.parse(initialPagesJson);
      if (!Array.isArray(pages) || pages.length === 0) return;
      pagesRef.current = pages;
      setTotalPages(pages.length);
      // 初始化 pageBgImagesRef 為與 pages 數量相同的 null 陣列（第 0 頁背景由 backgroundImage prop 負責）
      pageBgImagesRef.current = Array(pages.length).fill(null);
      // 初始化 pageTemplatesRef
      pageTemplatesRef.current = Array(pages.length).fill(defaultTemplate ?? 'lined');
      // 載入第一頁到當前工作區
      const firstPage = pages[0];
      itemsRef.current = [...firstPage.items];
      textItemsRef.current = [...firstPage.textItems];
      imageItemsRef.current = [...firstPage.imageItems];
      setTextItems([...firstPage.textItems]);
      setImageItems([...firstPage.imageItems]);
      // 還原 memo 貼紙
      if (firstPage.stickyNotes && firstPage.stickyNotes.length > 0) {
        setStickyNotes([...firstPage.stickyNotes]);
      }
      // 還原圖片 cache（重新載入 src 到 imgCacheRef）
      for (const item of firstPage.imageItems) {
        if (!imgCacheRef.current.has(item.id)) {
          const img = new Image();
          img.onload = () => { imgCacheRef.current.set(item.id, img); redrawAll(); };
          img.src = item.src;
        }
      }
      setCurrentPage(0);
      setHasContent(firstPage.items.length > 0 || firstPage.textItems.length > 0 || firstPage.imageItems.length > 0);
    } catch {
      // JSON 解析失敗，保持空白畫板
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // 只在掛載時執行一次

  // ── 底層 canvas 重繪（只畫 PDF 背景）
  const redrawBg = useCallback(() => {
    const bgCanvas = bgCanvasRef.current;
    if (!bgCanvas) return;
    const ctx = bgCanvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const w = canvasSize.w || bgCanvas.offsetWidth;
    const h = canvasSize.h || bgCanvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    if (bgImageRef.current) {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      const img = bgImageRef.current;
      let drawW: number, drawH: number, drawX: number, drawY: number;
      if (backgroundFit === 'fill') {
        // fill 模式：直接填滿整個畫板，不保持比例
        drawW = w; drawH = h; drawX = 0; drawY = 0;
      } else {
        // contain 模式（預設）：保持比例置中
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const canvasAspect = w / h;
        if (imgAspect > canvasAspect) {
          drawW = w; drawH = w / imgAspect;
          drawX = 0; drawY = (h - drawH) / 2;
        } else {
          drawH = h; drawW = h * imgAspect;
          drawX = (w - drawW) / 2; drawY = 0;
        }
      }
      ctx.drawImage(img, drawX, drawY, drawW, drawH);
      ctx.restore();
    } else {
      // 無背景圖時底層畫白底（使用選擇的樣板）
      drawBackground(ctx, w, h, bgTemplateRef.current);
    }
  }, [canvasSize, backgroundFit]);

  // ── 背景圖載入
  // 注意：backgroundImage prop 代表第 0 頁的 PDF 底圖。
  // 若目前不在第 0 頁（例如空白頁），不能讓此 effect 覆蓋當前頁的背景狀態，
  // 否則切換到空白頁後，第 0 頁的底圖會被誤套用到空白頁。
  const currentPageRef = useRef(0);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);
  useEffect(() => {
    if (!backgroundImage) {
      pageBgImagesRef.current[0] = null; // 清除第 0 頁的背景記錄
      // 只有在第 0 頁時才清除當前背景
      if (currentPageRef.current === 0) {
        bgImageRef.current = null;
        setBgImageLoaded(false);
        setBgImageNaturalSize(null);
      }
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      pageBgImagesRef.current[0] = img; // 同步存入第 0 頁的背景記錄
      // 只有在第 0 頁時才更新當前背景（避免空白頁被誤套用底圖）
      if (currentPageRef.current === 0) {
        bgImageRef.current = img;
        setBgImageNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
        setBgImageLoaded(true);
      }
    };
    img.onerror = () => {
      pageBgImagesRef.current[0] = null;
      if (currentPageRef.current === 0) {
        bgImageRef.current = null;
        setBgImageNaturalSize(null);
        setBgImageLoaded(false);
      }
    };
    img.src = backgroundImage;
  }, [backgroundImage]);

  // 背景圖載入完成後觸發底層重繪
  useEffect(() => { if (bgImageLoaded) { redrawBg(); redrawAll(); } }, [bgImageLoaded]);
  // bgTemplate 變化時同步 ref 並重繪底圖
  useEffect(() => { bgTemplateRef.current = bgTemplate; redrawBg(); }, [bgTemplate, redrawBg]);

  // 載入初始截圖（外部傳入）
  useEffect(() => {
    if (!initialScreenshot) return;
    // 稍微延遲確保畫板已初始化
    const timer = setTimeout(() => {
      insertImageFromDataUrl(initialScreenshot);
    }, 300);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialScreenshot]);

  // appendScreenshot 用一個 isMounted ref 避免初始挂載時觸發
  const appendScreenshotMountedRef = useRef(false);
  useEffect(() => {
    appendScreenshotMountedRef.current = false;
    // 下一個 tick 設為已挂載，往後的變化才會觸發
    const t = setTimeout(() => { appendScreenshotMountedRef.current = true; }, 0);
    return () => clearTimeout(t);
  }, []);

  // 插入截圖到現有筆記：新增 A4 空白頁，截圖貼入作為圖片物件（不作為背景底圖）
  useEffect(() => {
    if (!appendScreenshot) return;
    // 初始挂載時不觸發（避免查看筆記時複載舊截圖）
    if (!appendScreenshotMountedRef.current) return;
    const timer = setTimeout(() => {
      // 儲存目前頁
      pagesRef.current[currentPage] = {
        items: [...itemsRef.current],
        textItems: [...textItemsRef.current],
        imageItems: [...imageItemsRef.current],
        stickyNotes: stickyNotes,
      };
      pageTemplatesRef.current[currentPage] = bgTemplateRef.current;
      // 新增 A4 空白頁
      const newPageIdx = pagesRef.current.length;
      pagesRef.current.push({ items: [], textItems: [], imageItems: [], stickyNotes: [] });
      pageTemplatesRef.current.push('blank' as BackgroundTemplate);
      pageBgImagesRef.current[newPageIdx] = null; // 空白頁沒有背景底圖
      // 切換到新空白頁
      itemsRef.current = [];
      textItemsRef.current = []; setTextItems([]);
      imageItemsRef.current = []; setImageItems([]);
      setStickyNotes([]);
      bgImageRef.current = null;
      setBgImageNaturalSize(null); // A4 空白頁，不依截圖比例
      setBgImageLoaded(false);
      setBgTemplate('blank');
      bgTemplateRef.current = 'blank';
      setCurrentPage(newPageIdx);
      setTotalPages(pagesRef.current.length);
      setHasContent(false);
      setSelectedId(null); selectedIdRef.current = null;
      redrawAll();
      redrawBg();
      // 延遲貼入截圖作為圖片物件（等待畫板切換完成）
      setTimeout(() => {
        if (insertImageFromDataUrlRef.current) {
          insertImageFromDataUrlRef.current(appendScreenshot);
        }
      }, 200);
    }, 400);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appendScreenshot]);

  // ── 畫布尺寸 ──────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const update = () => {
      const c = containerRef.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      // 扣掉容器內的 padding (16px * 2 = 32px)，並限制畫布最大寬度為 800px
      const CANVAS_PADDING = 32;
      const MAX_CANVAS_W = 800;
      const availW = Math.min(r.width - CANVAS_PADDING, MAX_CANVAS_W);
      // 有背景圖時：畫布寬度固定為可用寬，高度依圖片比例計算（fill 模式，保持原始比例）
      if (bgImageNaturalSize && bgImageNaturalSize.w > 0) {
        const imgAspect = bgImageNaturalSize.h / bgImageNaturalSize.w;
        const calcH = availW * imgAspect;
        setCanvasSize({ w: availW, h: calcH });
      } else {
        // 空白畫板：寬度用可用寬，高度至少 A4 比例（寬 * 1.4142）
        const a4Height = Math.round(availW * 1.4142);
        const availH = r.height - CANVAS_PADDING;
        setCanvasSize({ w: availW, h: Math.max(availH, a4Height) });
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [questionCollapsed, bgImageNaturalSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const bgCanvas = bgCanvasRef.current;
    if (!canvas || canvasSize.w === 0) return;
    const dpr = window.devicePixelRatio || 1;
    // 上層（筆跡）canvas
    canvas.width = canvasSize.w * dpr;
    canvas.height = canvasSize.h * dpr;
    // CSS 顯示大小用 canvasZoom 縮放，內部畫布座標不變
    canvas.style.width = `${canvasSize.w * canvasZoomRef.current}px`;
    canvas.style.height = `${canvasSize.h * canvasZoomRef.current}px`;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(dpr, dpr);
    // 底層（背景）canvas
    if (bgCanvas) {
      bgCanvas.width = canvasSize.w * dpr;
      bgCanvas.height = canvasSize.h * dpr;
      bgCanvas.style.width = `${canvasSize.w * canvasZoomRef.current}px`;
      bgCanvas.style.height = `${canvasSize.h * canvasZoomRef.current}px`;
      const bgCtx = bgCanvas.getContext("2d");
      if (bgCtx) bgCtx.scale(dpr, dpr);
    }
    redrawBg();
    redrawAll();
    // iPad noteMode 時，套用初始 75% 縮放（不再自動符合寬度）
    if (noteMode && isTouchDevice && canvasSize.w > 0) {
      const initZoom = canvasZoomRef.current; // 保持現有縮放値（初始為 75%）
      const c = canvasRef.current, bg = bgCanvasRef.current;
      if (c) { c.style.width = `${canvasSize.w * initZoom}px`; c.style.height = `${canvasSize.h * initZoom}px`; }
      if (bg) { bg.style.width = `${canvasSize.w * initZoom}px`; bg.style.height = `${canvasSize.h * initZoom}px`; }
    }
  }, [canvasSize, noteMode, isTouchDevice]);

  // ── 重繪 ──────────────────────────────────────────────────────────────────
  const redrawAll = useCallback((previewShape?: ShapeItem) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvasSize.w || canvas.offsetWidth;
    const h = canvasSize.h || canvas.offsetHeight;
    const z = zoomRef.current;
    const pan = panOffsetRef.current;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(z, z);
    // 背景已由底層 bgCanvas 負責繪製，上層只畫筆跡

    const selId = selectedIdRef.current;
    for (const item of itemsRef.current) {
      const isSel = item.id === selId;
      if (item.type === "pen") drawCatmullRom(ctx, item.points, item.color, item.width, false);
      else if (item.type === "eraser") drawCatmullRom(ctx, item.points, "", item.width, true);
      else if (item.type === "highlighter") drawCatmullRom(ctx, item.points, (item as HighlighterStroke).color, (item as HighlighterStroke).width, false, true);
      else if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) {
        const s = item as ShapeItem;
        drawShape(ctx, s, isSel);
        if (isSel) {
          const bbox = getShapeBBox(s);
          drawHandles(ctx, bbox);
        }
      } else if (item.type === "text") drawTextItem(ctx, item as TextItem);
      else if (item.type === "image") {
        drawImageItem(ctx, item as ImageItem, imgCacheRef.current);
        if (isSel) {
          const img = item as ImageItem;
          ctx.save();
          ctx.strokeStyle = "#3b82f6"; ctx.lineWidth = 1.5; ctx.setLineDash([4,3]);
          ctx.strokeRect(img.x, img.y, img.w, img.h);
          ctx.setLineDash([]);
          // 右下角縮放把手
          ctx.fillStyle = "#3b82f6";
          ctx.fillRect(img.x+img.w-8, img.y+img.h-8, 12, 12);
          ctx.restore();
        }
      }
    }

    if (currentStrokeRef.current) {
      const s = currentStrokeRef.current;
      if (s.type === "pen") drawCatmullRom(ctx, s.points, s.color, s.width, false);
      else if (s.type === "eraser") drawCatmullRom(ctx, s.points, "", s.width, true);
      else if (s.type === "highlighter") drawCatmullRom(ctx, s.points, (s as HighlighterStroke).color, (s as HighlighterStroke).width, false, true);
    }
    if (previewShape) drawShape(ctx, previewShape);
    ctx.restore();
  }, [canvasSize]);

  // ── 座標轉換（螢幕→畫布） ─────────────────────────────────────────────────
  const screenToCanvas = useCallback((sx: number, sy: number): { x: number; y: number } => {
    const z = zoomRef.current, pan = panOffsetRef.current;
    return { x: (sx - pan.x) / z, y: (sy - pan.y) / z };
  }, []);

  const getPos = useCallback((e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    // 用實際顯示寬高計算比例（比 canvasZoomRef 更準確，相容 iPad devicePixelRatio 和任何縮放）
    const scaleX = r.width > 0 ? canvasSize.w / r.width : 1;
    const scaleY = r.height > 0 ? canvasSize.h / r.height : 1;
    const sx = (e.clientX - r.left) * scaleX;
    const sy = (e.clientY - r.top) * scaleY;
    const { x, y } = screenToCanvas(sx, sy);
    return { x, y, pressure: e.pressure > 0 ? e.pressure : 0.5 };
  }, [screenToCanvas, canvasSize]);

  // 滑鼠滾輪縮放已停用（避免跑版）

  // ── 空白鍵平移 ────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.target) { spaceDownRef.current = true; e.preventDefault(); }
      if ((e.key === "Delete" || e.key === "Backspace") && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        const id = selectedIdRef.current;
        if (!id) return;
        const imgUpdated = imageItemsRef.current.filter(i => i.id !== id);
        if (imgUpdated.length !== imageItemsRef.current.length) {
          imageItemsRef.current = imgUpdated; setImageItems([...imgUpdated]); imgCacheRef.current.delete(id);
        }
        itemsRef.current = itemsRef.current.filter(i => i.id !== id);
        setSelectedId(null); selectedIdRef.current = null;
        setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
        redrawAll();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === "Space") spaceDownRef.current = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => { window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp); };
  }, [redrawAll]);

  // ── iPad 雙指觸控：阻止系統手勢，但不做縮放（避免跑版）─────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onTouchStart = (e: TouchEvent) => {
      // 阻止 iOS 系統選取/長按選單；雙指觸控也阻止（不做縮放）
      e.preventDefault();
    };
    const onTouchMove = (e: TouchEvent) => {
      // 阻止頁面捲動，但不做縮放
      e.preventDefault();
    };
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  // ── 多頁：切換頁面 ────────────────────────────────────────────────────────
  const switchPage = useCallback((newPage: number) => {
    // 儲存當前頁（包含 stickyNotes）
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: [...stickyNotes],
    };
    // 載入新頁
    const page = pagesRef.current[newPage];
    itemsRef.current = [...page.items];
    textItemsRef.current = [...page.textItems];
    imageItemsRef.current = [...page.imageItems];
    setTextItems([...page.textItems]);
    setImageItems([...page.imageItems]);
    setStickyNotes([...(page.stickyNotes ?? [])]);
    // 還原圖片 cache
    for (const item of page.imageItems) {
      if (!imgCacheRef.current.has(item.id)) {
        const img = new Image();
        img.onload = () => { imgCacheRef.current.set(item.id, img); redrawAll(); };
        img.src = item.src;
      }
    }
    // 立即同步更新 currentPageRef，避免 backgroundImage useEffect 的 img.onload
    // 回調在 React 批次更新前執行時，誤判仍在第 0 頁而套用 PDF 底圖到空白頁
    currentPageRef.current = newPage;
    setCurrentPage(newPage);
    setSelectedId(null); selectedIdRef.current = null;
    setHasContent(page.items.length > 0 || page.textItems.length > 0 || page.imageItems.length > 0);
    // 切換頁面時，載入該頁的背景圖（pageBgImagesRef 儲存每頁背景）
    // 注意：不再依賴 backgroundImage prop 重新載入，避免空白頁切回第 0 頁時誤載入 PDF 背景
    const newBg = pageBgImagesRef.current[newPage] ?? null;
    if (newBg) {
      bgImageRef.current = newBg;
      setBgImageLoaded(true);
      // 更新背景圖尺寸，讓 canvasSize 依新頁背景比例調整
      setBgImageNaturalSize({ w: newBg.naturalWidth, h: newBg.naturalHeight });
    } else {
      bgImageRef.current = null;
      setBgImageLoaded(false);
      // 清除背景圖尺寸，空白頁用 A4 比例
      setBgImageNaturalSize(null);
    }
    // 恢復該頁的底圖樣板
    const newTemplate = pageTemplatesRef.current[newPage] ?? 'lined';
    bgTemplateRef.current = newTemplate;
    setBgTemplate(newTemplate);
    redrawAll();
  }, [currentPage, stickyNotes, backgroundImage, redrawAll]);

  const addPage = useCallback(() => {
    if (pagesRef.current.length >= MAX_PAGES) {
      import('sonner').then(({ toast }) => toast.error(`最多只能新增 ${MAX_PAGES} 頁`));
      return;
    }
    // 儲存當前頁（包含 stickyNotes）
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: [...stickyNotes],
    };
    // 儲存當前頁樣板
    pageTemplatesRef.current[currentPage] = bgTemplateRef.current;
    // 新增頁（若有 PDF 背景圖，複製到新頁）
    const newPageIdx = pagesRef.current.length;
    pagesRef.current.push({ items: [], textItems: [], imageItems: [], stickyNotes: [] });
    setTotalPages(pagesRef.current.length);
    // 切換到新頁
    itemsRef.current = [];
    textItemsRef.current = []; setTextItems([]);
    imageItemsRef.current = []; setImageItems([]);
    setStickyNotes([]);
    // 重要：必須在 setCurrentPage 之前同步更新 currentPageRef，
    // 避免 backgroundImage useEffect 在 React 批次更新期間誤判當前頁為第 0 頁，
    // 導致空白頁被誤套用 PDF 底圖
    currentPageRef.current = newPageIdx;
    setCurrentPage(newPageIdx);
    setHasContent(false);
    setSelectedId(null); selectedIdRef.current = null;
    // 新頁永遠是空白（不複製 PDF 背景）
    pageBgImagesRef.current[newPageIdx] = null;
    bgImageRef.current = null;
    setBgImageLoaded(false);
    // 清除背景圖尺寸，空白頁用 A4 比例
    setBgImageNaturalSize(null);
    redrawAll();
  }, [currentPage, stickyNotes, redrawAll]);

  // ── 刪除頁面 ──────────────────────────────────────────────────────────────
  const deletePage = useCallback((pageIdx: number) => {
    if (pagesRef.current.length <= 1) {
      import('sonner').then(({ toast }) => toast.error('至少保留一頁，無法刪除'));
      return;
    }
    // 先儲存當前頁
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: [...stickyNotes],
    };
    // 刪除指定頁
    pagesRef.current.splice(pageIdx, 1);
    pageBgImagesRef.current.splice(pageIdx, 1);
    pageTemplatesRef.current.splice(pageIdx, 1);
    const newTotal = pagesRef.current.length;
    setTotalPages(newTotal);
    // 決定切換到哪一頁
    const newPage = Math.min(pageIdx, newTotal - 1);
    const page = pagesRef.current[newPage];
    itemsRef.current = [...page.items];
    textItemsRef.current = [...page.textItems];
    imageItemsRef.current = [...page.imageItems];
    setTextItems([...page.textItems]);
    setImageItems([...page.imageItems]);
    setStickyNotes([...(page.stickyNotes ?? [])]);
    setCurrentPage(newPage);
    setSelectedId(null); selectedIdRef.current = null;
    setHasContent(page.items.length > 0 || page.textItems.length > 0 || page.imageItems.length > 0);
    const newBg = pageBgImagesRef.current[newPage] ?? null;
    if (newBg) { bgImageRef.current = newBg; setBgImageLoaded(true); }
    else { bgImageRef.current = null; setBgImageLoaded(false); }
    // 恢復該頁的底圖樣板
    const delTemplate = pageTemplatesRef.current[newPage] ?? 'lined';
    bgTemplateRef.current = delTemplate;
    setBgTemplate(delTemplate);
    redrawAll();
  }, [currentPage, stickyNotes, redrawAll]);

  // ── Pointer 事件 ──────────────────────────────────────────────────────────
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentTool = toolRef.current;
    // 允許 Apple Pencil（pen）、滑鼠（mouse）和手指單指（touch）書寫
    // 雙指觸控不觸發繪圖：使用 isPrimary 判斷是否為主要觸控點（單指）
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const pos = getPos(e);
    setShowSymbolPanel(false);

    // 中鍵平移已停用（避免跑版）

    // ── 選取工具 ──
    if (currentTool === "select") {
      const selId = selectedIdRef.current;
      // 先檢查是否點中縮放把手
      if (selId) {
        const selShape = itemsRef.current.find(i => i.id === selId);
        if (selShape && ["line","rect","circle","ellipse","arrow","arrow2"].includes(selShape.type)) {
          const bbox = getShapeBBox(selShape as ShapeItem);
          const dir = hitTestHandle(bbox, pos.x, pos.y);
          if (dir) {
            resizeHandleRef.current = { id: selId, dir, origShape: { ...(selShape as ShapeItem) } };
            isDrawingRef.current = true;
            return;
          }
        }
        // 圖片縮放把手（右下角）
        const selImg = imageItemsRef.current.find(i => i.id === selId);
        if (selImg) {
          const rx = selImg.x + selImg.w, by = selImg.y + selImg.h;
          if (Math.abs(pos.x - rx) <= 10 && Math.abs(pos.y - by) <= 10) {
            resizeImgRef.current = { id: selId, startX: e.clientX, startY: e.clientY, startW: selImg.w, startH: selImg.h, aspectRatio: selImg.w / selImg.h };
            isDrawingRef.current = true;
            return;
          }
        }
      }

      // 找圖片
      const imgs = [...imageItemsRef.current].reverse();
      for (const img of imgs) {
        if (pos.x >= img.x && pos.x <= img.x+img.w && pos.y >= img.y && pos.y <= img.y+img.h) {
          setSelectedId(img.id); selectedIdRef.current = img.id;
          dragSelectRef.current = { id: img.id, offX: pos.x - img.x, offY: pos.y - img.y };
          isDrawingRef.current = true; redrawAll(); return;
        }
      }
      // 找形狀
      const shapes = [...itemsRef.current].reverse();
      for (const item of shapes) {
        if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) {
          const s = item as ShapeItem;
          if (hitTestShape(s, pos.x, pos.y)) {
            setSelectedId(s.id); selectedIdRef.current = s.id;
            dragSelectRef.current = { id: s.id, offX: pos.x, offY: pos.y };
            isDrawingRef.current = true; redrawAll(); return;
          }
        }
      }
      setSelectedId(null); selectedIdRef.current = null; redrawAll(); return;
    }

    // ── 非選取工具：清除選取 ──
    setSelectedId(null); selectedIdRef.current = null; setEditingTextId(null);

    if (currentTool === "text") {
      const newItem: TextItem = { id: `t-${Date.now()}`, type: "text", x: pos.x, y: pos.y, text: "", color, fontSize };
      const updated = [...textItemsRef.current, newItem];
      textItemsRef.current = updated; setTextItems(updated);
      setEditingTextId(newItem.id); setHasContent(true); return;
    }
    if (currentTool === "symbol") return;

    if (currentTool === "pen" || currentTool === "eraser" || currentTool === "highlighter") {
      isDrawingRef.current = true; redoRef.current = [];
      if (currentTool === "pen") currentStrokeRef.current = { id: `s-${Date.now()}`, type: "pen", points: [pos], color: colorRef.current, width };
      else if (currentTool === "eraser") currentStrokeRef.current = { id: `e-${Date.now()}`, type: "eraser", points: [pos], width: eraserSize };
      else currentStrokeRef.current = { id: `h-${Date.now()}`, type: "highlighter", points: [pos], color: highlightColorRef.current, width: Math.max(width * 3, 18) };
      return;
    }

    if (["line","rect","circle","ellipse","arrow","arrow2"].includes(currentTool)) {
      isDrawingRef.current = true; redoRef.current = [];
      shapeStartRef.current = { x: pos.x, y: pos.y };
      currentShapeRef.current = { id: `sh-${Date.now()}`, type: currentTool as ShapeItem["type"], x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y, color: colorRef.current, width };
    }
  }, [getPos, width, eraserSize, fontSize, redrawAll]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentTool = toolRef.current;
    // 允許 Apple Pencil（pen）、滑鼠（mouse）和手指單指（touch）書寫
    // 雙指觸控不觸發繪圖：使用 isPrimary 判斷
    if (e.pointerType === 'touch' && !e.isPrimary) return;

    // 平移已停用

    const pos = getPos(e);

    if (currentTool === "eraser") setEraserPos({ x: pos.x, y: pos.y });
    else setEraserPos(null);

    if (!isDrawingRef.current) return;
    e.preventDefault();

    // 縮放把手拖曳
    if (resizeHandleRef.current) {
      const { id, dir, origShape } = resizeHandleRef.current;
      const updated = itemsRef.current.map(i => {
        if (i.id !== id) return i;
        const s = { ...origShape };
        // 根據方向調整 x1/y1/x2/y2
        if (dir.includes("e")) s.x2 = pos.x;
        if (dir.includes("w")) s.x1 = pos.x;
        if (dir.includes("s")) s.y2 = pos.y;
        if (dir.includes("n")) s.y1 = pos.y;
        return s;
      });
      itemsRef.current = updated;
      redrawAll(); return;
    }

    // 圖片縮放（預設等比例，按住 Shift 可自由縮放）
    if (resizeImgRef.current) {
      const { id, startX, startY, startW, startH, aspectRatio } = resizeImgRef.current;
      const dx = (e.clientX - startX) / zoomRef.current;
      const dy = (e.clientY - startY) / zoomRef.current;
      let newW: number, newH: number;
      if (e.shiftKey) {
        // 按住 Shift：自由縮放
        newW = Math.max(40, startW + dx);
        newH = Math.max(30, startH + dy);
      } else {
        // 預設：等比例縮放（以寬度變化為主）
        newW = Math.max(40, startW + dx);
        newH = newW / aspectRatio;
        if (newH < 30) { newH = 30; newW = newH * aspectRatio; }
      }
      const updated = imageItemsRef.current.map(i => i.id === id ? { ...i, w: newW, h: newH } : i);
      imageItemsRef.current = updated; setImageItems([...updated]);
      itemsRef.current = itemsRef.current.map(i => i.type === "image" && i.id === id ? { ...i, w: newW, h: newH } : i);
      redrawAll(); return;
    }

    // 選取工具拖曳
    if (currentTool === "select" && dragSelectRef.current) {
      const { id, offX, offY } = dragSelectRef.current;
      const imgIdx = imageItemsRef.current.findIndex(i => i.id === id);
      if (imgIdx >= 0) {
        const updated = imageItemsRef.current.map(i => i.id === id ? { ...i, x: pos.x - offX, y: pos.y - offY } : i);
        imageItemsRef.current = updated; setImageItems([...updated]);
        itemsRef.current = itemsRef.current.map(i => i.type === "image" && i.id === id ? { ...i, x: pos.x - offX, y: pos.y - offY } : i);
        redrawAll(); return;
      }
      const shapeIdx = itemsRef.current.findIndex(i => i.id === id);
      if (shapeIdx >= 0) {
        const dx = pos.x - offX, dy = pos.y - offY;
        itemsRef.current = itemsRef.current.map(i => {
          if (i.id !== id) return i;
          const sh = i as ShapeItem;
          return { ...sh, x1: sh.x1+dx, y1: sh.y1+dy, x2: sh.x2+dx, y2: sh.y2+dy };
        });
        dragSelectRef.current = { id, offX: pos.x, offY: pos.y };
        redrawAll(); return;
      }
      return;
    }

    if (currentTool === "pen" || currentTool === "eraser" || currentTool === "highlighter") {
      if (!currentStrokeRef.current) return;
      // 收集 coalesced events （高頻率觸控/Apple Pencil 事件）
      const events = e.nativeEvent.getCoalescedEvents ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
      const r = canvasRef.current!.getBoundingClientRect();
      const scaleX2 = r.width > 0 ? canvasSize.w / r.width : 1;
      const scaleY2 = r.height > 0 ? canvasSize.h / r.height : 1;
      for (const ev of events) {
        const { x, y } = screenToCanvas((ev.clientX - r.left) * scaleX2, (ev.clientY - r.top) * scaleY2);
        // 最小距離過濾：避免小抖動產生大量極短線段
        const pts = currentStrokeRef.current.points;
        if (pts.length > 0) {
          const last = pts[pts.length - 1];
          const dx = x - last.x, dy = y - last.y;
          if (dx * dx + dy * dy < 1) continue; // 小於 1px 跳過
        }
        currentStrokeRef.current.points.push({ x, y, pressure: ev.pressure > 0 ? ev.pressure : 0.5 });
      }
      // RAF 節流：每個動畫幀只重繪一次，避免高頻率事件導致卡頓
      if (drawRafRef.current !== null) return;
      drawRafRef.current = requestAnimationFrame(() => {
        drawRafRef.current = null;
        redrawAll();
      });
      return;
    }

    if (currentShapeRef.current && shapeStartRef.current) {
      currentShapeRef.current = { ...currentShapeRef.current, x2: pos.x, y2: pos.y };
      redrawAll(currentShapeRef.current);
    }
  }, [getPos, screenToCanvas, redrawAll]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const currentTool = toolRef.current;
    // 允許 Apple Pencil（pen）、滑鼠（mouse）和手指單指（touch）書寫
    // 雙指觸控不觸發繪圖：使用 isPrimary 判斷
    if (e.pointerType === 'touch' && !e.isPrimary) return;

    // 平移已停用
    if (resizeHandleRef.current) { resizeHandleRef.current = null; isDrawingRef.current = false; redrawAll(); return; }
    if (resizeImgRef.current) { resizeImgRef.current = null; isDrawingRef.current = false; return; }
    if (!isDrawingRef.current) return;
    e.preventDefault();
    isDrawingRef.current = false;
    dragSelectRef.current = null;

    if (currentTool === "pen" || currentTool === "eraser" || currentTool === "highlighter") {
      const s = currentStrokeRef.current;
      if (s && s.points.length >= 2) { itemsRef.current = [...itemsRef.current, s]; setHasContent(true); }
      currentStrokeRef.current = null; redrawAll(); return;
    }

    if (currentShapeRef.current) {
      const shape = currentShapeRef.current;
      if (Math.abs(shape.x2-shape.x1) > 3 || Math.abs(shape.y2-shape.y1) > 3) {
        itemsRef.current = [...itemsRef.current, shape]; setHasContent(true);
      }
      currentShapeRef.current = null; shapeStartRef.current = null; redrawAll();
    }
  }, [redrawAll]);

  const onPointerLeave = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    setEraserPos(null); onPointerUp(e);
  }, [onPointerUp]);

  // ── 全域 pointerup 監聽：確保滑鼠在畫布外（如工具列）放開時也能清除繪製狀態 ──────
  useEffect(() => {
    const handleGlobalPointerUp = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      // 若有未完成的筆劃，直接丟棄（不存入 items），避免產生亂筆跡
      currentStrokeRef.current = null;
      currentShapeRef.current = null;
      shapeStartRef.current = null;
      dragSelectRef.current = null;
      resizeHandleRef.current = null;
      resizeImgRef.current = null;
      // 取消尚未執行的 RAF，避免切換工具後產生殘留重繪
      if (drawRafRef.current !== null) {
        cancelAnimationFrame(drawRafRef.current);
        drawRafRef.current = null;
      }
    };
    document.addEventListener('pointerup', handleGlobalPointerUp);
    return () => document.removeEventListener('pointerup', handleGlobalPointerUp);
  }, []);

  // ── 插入符號 ──────────────────────────────────────────────────────────────
  const insertSymbol = (sym: string) => {
    if (editingTextId) {
      const updated = textItemsRef.current.map(t => t.id === editingTextId ? { ...t, text: t.text + sym } : t);
      textItemsRef.current = updated; setTextItems(updated);
    } else {
      const newItem: TextItem = { id: `t-${Date.now()}`, type: "text", x: (canvasSize.w||400)/2-20, y: (canvasSize.h||300)/2, text: sym, color, fontSize };
      const updated = [...textItemsRef.current, newItem];
      textItemsRef.current = updated; setTextItems(updated);
      setEditingTextId(newItem.id); setHasContent(true);
    }
  };

  // ── 匯入圖片 ──────────────────────────────────────────────────────────────
  // 將圖片 dataURL 匹入畫板（裁切後呼叫）
  const insertImageFromDataUrl = useCallback((src: string) => {
    const img = new Image();
    img.onload = () => {
      const MAX_PX = 1200;
      let cw = img.naturalWidth, ch = img.naturalHeight;
      if (cw > MAX_PX) { ch = Math.round(ch * MAX_PX / cw); cw = MAX_PX; }
      if (ch > MAX_PX) { cw = Math.round(cw * MAX_PX / ch); ch = MAX_PX; }
      const compressCanvas = document.createElement('canvas');
      compressCanvas.width = cw; compressCanvas.height = ch;
      const cctx = compressCanvas.getContext('2d')!;
      cctx.drawImage(img, 0, 0, cw, ch);
      const compressedSrc = compressCanvas.toDataURL('image/jpeg', 0.82);
      const maxW = (canvasSize.w||800)*0.6, maxH = (canvasSize.h||600)*0.6;
      let w = cw, h = ch;
      if (w > maxW) { h = h*maxW/w; w = maxW; }
      if (h > maxH) { w = w*maxH/h; h = maxH; }
      const id = `img-${Date.now()}`;
      const compressedImg = new Image();
      compressedImg.onload = () => {
        imgCacheRef.current.set(id, compressedImg);
        const newItem: ImageItem = { id, type: "image", x: ((canvasSize.w||800)-w)/2, y: ((canvasSize.h||600)-h)/2, w, h, src: compressedSrc };
        const updated = [...imageItemsRef.current, newItem];
        imageItemsRef.current = updated; setImageItems(updated);
        itemsRef.current = [...itemsRef.current, newItem];
        setHasContent(true); redrawAll();
        setSelectedId(id); selectedIdRef.current = id; setTool("select"); toolRef.current = "select";
      };
      compressedImg.src = compressedSrc;
    };
    img.src = src;
  }, [canvasSize, redrawAll]); // eslint-disable-line react-hooks/exhaustive-deps

  // 每次 insertImageFromDataUrl 更新時，同步到 ref（讓 paste listener 永遠拿到最新版）
  useEffect(() => {
    insertImageFromDataUrlRef.current = insertImageFromDataUrl;
  }, [insertImageFromDataUrl]);

  // Ctrl+V 貼上截圖到畫板（只掛一次，透過 ref 呼叫最新函式）
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            const reader = new FileReader();
            reader.onload = ev => {
              const dataUrl = ev.target?.result as string;
              if (dataUrl) {
                if (onPasteOcr) {
                  // 有 OCR 回調時，顯示選擇選單
                  setPasteChoiceData(dataUrl);
                } else {
                  // 無 OCR 回調時，直接插入圖片
                  insertImageFromDataUrlRef.current?.(dataUrl);
                }
              }
            };
            reader.readAsDataURL(file);
          }
          break;
        }
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onPasteOcr]); // 依賴 onPasteOcr

  const handleImageImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawSrc = ev.target?.result as string;
      // 先開啟 ImageEditorModal 讓用戶裁切，裁切後再匹入
      setImportCropSrc(rawSrc);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // ── 文字方塊事件 ──────────────────────────────────────────────────────────
  const onTextPointerDown = (e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (editingTextId === id) return;
    e.stopPropagation(); e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingTextId(id);
    // 選取文字項目，讓工具列可以顯示格式控制
    setSelectedId(id); selectedIdRef.current = id;
    const t = textItemsRef.current.find(x => x.id === id);
    if (t) textDragOffRef.current = { x: e.clientX - t.x * zoomRef.current - panOffsetRef.current.x, y: e.clientY - t.y * zoomRef.current - panOffsetRef.current.y };
  };
  const onTextPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingTextId) return;
    const newX = (e.clientX - textDragOffRef.current.x - panOffsetRef.current.x) / zoomRef.current;
    const newY = (e.clientY - textDragOffRef.current.y - panOffsetRef.current.y) / zoomRef.current;
    const updated = textItemsRef.current.map(t => t.id === draggingTextId ? { ...t, x: newX, y: newY } : t);
    textItemsRef.current = updated; setTextItems([...updated]);
  };
  const onTextPointerUp = () => setDraggingTextId(null);
  const updateTextContent = (id: string, text: string) => {
    const updated = textItemsRef.current.map(t => t.id === id ? { ...t, text } : t);
    textItemsRef.current = updated; setTextItems(updated); setHasContent(true);
  };
  const deleteTextItem = (id: string) => {
    const updated = textItemsRef.current.filter(t => t.id !== id);
    textItemsRef.current = updated; setTextItems(updated); setEditingTextId(null);
    setHasContent(itemsRef.current.length > 0 || updated.length > 0 || imageItemsRef.current.length > 0);
  };

  // ── 刪除選取 ──────────────────────────────────────────────────────────────
  const deleteSelected = () => {
    const id = selectedId; if (!id) return;
    const imgUpdated = imageItemsRef.current.filter(i => i.id !== id);
    if (imgUpdated.length !== imageItemsRef.current.length) {
      imageItemsRef.current = imgUpdated; setImageItems([...imgUpdated]); imgCacheRef.current.delete(id);
    }
    itemsRef.current = itemsRef.current.filter(i => i.id !== id);
    // 也刪除文字項目
    const txtUpdated = textItemsRef.current.filter(t => t.id !== id);
    if (txtUpdated.length !== textItemsRef.current.length) {
      textItemsRef.current = txtUpdated; setTextItems([...txtUpdated]);
    }
    setSelectedId(null); selectedIdRef.current = null;
    setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
    redrawAll();
  };
  // ── 更新選取的文字項目格式
  const updateSelectedTextColor = (newColor: string) => {
    const id = selectedIdRef.current; if (!id) return;
    const updated = textItemsRef.current.map(t => t.id === id ? { ...t, color: newColor } : t);
    textItemsRef.current = updated; setTextItems([...updated]); redrawAll();
  };
  const updateSelectedTextFontSize = (newSize: number) => {
    const id = selectedIdRef.current; if (!id) return;
    const updated = textItemsRef.current.map(t => t.id === id ? { ...t, fontSize: newSize } : t);
    textItemsRef.current = updated; setTextItems([...updated]); redrawAll();
  };

  // ── 復原 / 重做 / 清除 ───────────────────────────────────────────────────
  const handleUndo = () => {
    if (itemsRef.current.length > 0) {
      const last = itemsRef.current[itemsRef.current.length - 1];
      redoRef.current = [...redoRef.current, last];
      itemsRef.current = itemsRef.current.slice(0, -1);
      if (last.type === "text") { const u = textItemsRef.current.filter(t => t.id !== (last as TextItem).id); textItemsRef.current = u; setTextItems(u); }
      else if (last.type === "image") { const u = imageItemsRef.current.filter(i => i.id !== (last as ImageItem).id); imageItemsRef.current = u; setImageItems(u); }
      setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
      redrawAll();
    }
  };
  const handleRedo = () => {
    if (redoRef.current.length === 0) return;
    const item = redoRef.current[redoRef.current.length - 1];
    redoRef.current = redoRef.current.slice(0, -1);
    itemsRef.current = [...itemsRef.current, item];
    if (item.type === "text") { const u = [...textItemsRef.current, item as TextItem]; textItemsRef.current = u; setTextItems(u); }
    else if (item.type === "image") { const u = [...imageItemsRef.current, item as ImageItem]; imageItemsRef.current = u; setImageItems(u); }
    setHasContent(true); redrawAll();
  };
  const handleClear = () => {
    itemsRef.current = []; redoRef.current = [];
    textItemsRef.current = []; setTextItems([]);
    imageItemsRef.current = []; setImageItems([]);
    imgCacheRef.current.clear();
    currentStrokeRef.current = null; currentShapeRef.current = null;
    setHasContent(false); setEditingTextId(null);
    setSelectedId(null); selectedIdRef.current = null;
    redrawAll();
  };

  // ── 送出（多頁合併） ──────────────────────────────────────────────────────
  const handleSubmit = () => {
    // 儲存當前頁（包含 stickyNotes）
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: [...stickyNotes],
    };

    const PAGE_W = canvasSize.w || canvasRef.current?.offsetWidth || 800;
    const PAGE_H = canvasSize.h || canvasRef.current?.offsetHeight || 600;
    const totalPagesCount = pagesRef.current.length;
    const dpr = window.devicePixelRatio || 1;

    // 建立合併 canvas（用 DPR 高解析度，確保高清畫質）
    const mergeCanvas = document.createElement("canvas");
    mergeCanvas.width = PAGE_W * dpr;
    mergeCanvas.height = PAGE_H * totalPagesCount * dpr;
    const mctx = mergeCanvas.getContext("2d")!;
    mctx.scale(dpr, dpr);

    for (let p = 0; p < totalPagesCount; p++) {
      const page = pagesRef.current[p];
      const offsetY = p * PAGE_H;
      mctx.save();
      mctx.translate(0, offsetY);

      // 畫背景
      const pageBgImg = exportWithoutBackground ? null : (pageBgImagesRef.current[p] ?? (p === 0 ? bgImageRef.current : null));
      if (pageBgImg) {
        mctx.fillStyle = "#ffffff";
        mctx.fillRect(0, 0, PAGE_W, PAGE_H);
        const img = pageBgImg;
        let drawW: number, drawH: number, drawX: number, drawY: number;
        if (backgroundFit === 'fill') {
          drawW = PAGE_W; drawH = PAGE_H; drawX = 0; drawY = 0;
        } else {
          const imgAspect = img.naturalWidth / img.naturalHeight;
          const canvasAspect = PAGE_W / PAGE_H;
          if (imgAspect > canvasAspect) {
            drawW = PAGE_W; drawH = PAGE_W / imgAspect;
            drawX = 0; drawY = (PAGE_H - drawH) / 2;
          } else {
            drawH = PAGE_H; drawW = PAGE_H * imgAspect;
            drawX = (PAGE_W - drawW) / 2; drawY = 0;
          }
        }
        mctx.drawImage(img, drawX, drawY, drawW, drawH);
      } else {
        drawBackground(mctx, PAGE_W, PAGE_H, bgTemplateRef.current);
      }

      // 畫筆跡和形狀
      for (const item of page.items) {
        if (item.type === "pen") drawCatmullRom(mctx, item.points, item.color, item.width, false);
        else if (item.type === "eraser") drawCatmullRom(mctx, item.points, "", item.width, true);
        else if (item.type === "highlighter") drawCatmullRom(mctx, item.points, (item as HighlighterStroke).color, (item as HighlighterStroke).width, false, true);
        else if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) drawShape(mctx, item as ShapeItem);
        else if (item.type === "image") drawImageItem(mctx, item as ImageItem, imgCacheRef.current);
      }
      // 畫文字
      for (const t of page.textItems) drawTextItem(mctx, t);

      // 頁碼（多頁時顯示）
      if (totalPagesCount > 1) {
        mctx.save();
        mctx.fillStyle = "#9ca3af";
        mctx.font = "12px sans-serif";
        mctx.textAlign = "right";
        mctx.fillText(`第 ${p+1} 頁 / 共 ${totalPagesCount} 頁`, PAGE_W - 8, PAGE_H - 8);
        mctx.restore();
        // 頁面分隔線
        if (p < totalPagesCount - 1) {
          mctx.strokeStyle = "#d1d5db"; mctx.lineWidth = 1; mctx.setLineDash([6,4]);
          mctx.beginPath(); mctx.moveTo(0, PAGE_H); mctx.lineTo(PAGE_W, PAGE_H); mctx.stroke();
          mctx.setLineDash([]);
        }
      }
      mctx.restore();
    }

    // 同時傳出 pagesJson（向量資料，用於恢復繪圖板）
    const pagesJson = JSON.stringify(pagesRef.current);
    // 使用 JPEG 壓縮（貪質 0.92）減小傳輸大小
    onSubmit(mergeCanvas.toDataURL("image/jpeg", 0.92), pagesJson);
  };

  // ── 儲存（不關閉畫板） ───────────────────────────────────────────────────────────────
  const handleSave = () => {
    if (!onSave) return;
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: [...stickyNotes],
    };
    // 用 DPR 高解析度，確保高清畫質
    const PAGE_W = canvasSize.w || canvasRef.current?.offsetWidth || 800;
    const PAGE_H = canvasSize.h || canvasRef.current?.offsetHeight || 600;
    const dpr = window.devicePixelRatio || 1;
    const saveCanvas = document.createElement("canvas");
    saveCanvas.width = PAGE_W * dpr;
    saveCanvas.height = PAGE_H * dpr;
    const sctx = saveCanvas.getContext("2d")!;
    sctx.scale(dpr, dpr);
    // 背景
    const saveBgImg = exportWithoutBackground ? null : (pageBgImagesRef.current[currentPage] ?? bgImageRef.current);
    if (saveBgImg) {
      sctx.fillStyle = "#ffffff";
      sctx.fillRect(0, 0, PAGE_W, PAGE_H);
      const img = saveBgImg;
      let drawW: number, drawH: number, drawX: number, drawY: number;
      if (backgroundFit === 'fill') {
        drawW = PAGE_W; drawH = PAGE_H; drawX = 0; drawY = 0;
      } else {
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const canvasAspect = PAGE_W / PAGE_H;
        if (imgAspect > canvasAspect) {
          drawW = PAGE_W; drawH = PAGE_W / imgAspect;
          drawX = 0; drawY = (PAGE_H - drawH) / 2;
        } else {
          drawH = PAGE_H; drawW = PAGE_H * imgAspect;
          drawX = (PAGE_W - drawW) / 2; drawY = 0;
        }
      }
      sctx.drawImage(img, drawX, drawY, drawW, drawH);
    } else {
      drawBackground(sctx, PAGE_W, PAGE_H, bgTemplateRef.current);
    }
    // 筆跡和形狀
    for (const item of pagesRef.current[currentPage].items) {
      if (item.type === "pen") drawCatmullRom(sctx, item.points, item.color, item.width, false);
      else if (item.type === "eraser") drawCatmullRom(sctx, item.points, "", item.width, true);
      else if (item.type === "highlighter") drawCatmullRom(sctx, item.points, (item as HighlighterStroke).color, (item as HighlighterStroke).width, false, true);
      else if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) drawShape(sctx, item as ShapeItem);
      else if (item.type === "image") drawImageItem(sctx, item as ImageItem, imgCacheRef.current);
    }
    for (const t of pagesRef.current[currentPage].textItems) drawTextItem(sctx, t);
    // 繪製隨手貼（stickyNotes）
    const containerRect = containerRef.current?.getBoundingClientRect();
    if (containerRect) {
      for (const note of stickyNotes) {
        if (note.collapsed || !note.text.trim()) continue;
        const relX = note.x - containerRect.left;
        const relY = note.y - containerRect.top;
        const noteW = 200, noteH = Math.min(120, 20 + note.text.split('\n').length * 20);
        sctx.fillStyle = note.color;
        sctx.beginPath();
        sctx.roundRect(relX, relY, noteW, noteH, 8);
        sctx.fill();
        sctx.fillStyle = '#1a1a1a';
        sctx.font = '13px "Noto Sans TC", sans-serif';
        const lines = note.text.split('\n');
        lines.forEach((line, i) => sctx.fillText(line, relX + 8, relY + 24 + i * 20));
      }
    }
    const pagesJson = JSON.stringify(pagesRef.current);
    // 使用 JPEG 壓縮（貓質 0.92）減小傳輸大小
    onSave(saveCanvas.toDataURL("image/jpeg", 0.92), pagesJson);
  };

  // 掛載 saveTriggerRef，讓父層可觸發內部儲存（用 ref 包裝避免陷入 stale closure）
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  useEffect(() => {
    if (saveTriggerRef) saveTriggerRef.current = () => handleSaveRef.current();
    return () => { if (saveTriggerRef) saveTriggerRef.current = null; };
  }, [saveTriggerRef]);

  // 掛載 appendScreenshotTriggerRef，讓父層（FloatingNotepad）可觸發插入影片截圖（含 SRT 字幕文字）
  const appendScreenshotFnRef = useRef<((dataUrl: string, srtContext?: string) => void) | null>(null);
  // 定義插入影片截圖的函數（新增一頁并貼入截圖）
  const doAppendVideoScreenshot = useCallback((dataUrl: string, srtContext?: string) => {
    // 儲存目前頁
    pagesRef.current[currentPage] = {
      items: [...itemsRef.current],
      textItems: [...textItemsRef.current],
      imageItems: [...imageItemsRef.current],
      stickyNotes: stickyNotes,
    };
    pageTemplatesRef.current[currentPage] = bgTemplateRef.current;
    // 新增空白頁
    const newPageIdx = pagesRef.current.length;
    pagesRef.current.push({ items: [], textItems: [], imageItems: [], stickyNotes: [] });
    pageTemplatesRef.current.push('blank' as BackgroundTemplate);
    pageBgImagesRef.current[newPageIdx] = null;
    // 切換到新頁
    itemsRef.current = [];
    textItemsRef.current = []; setTextItems([]);
    imageItemsRef.current = []; setImageItems([]);
    setStickyNotes([]);
    bgImageRef.current = null;
    setBgImageNaturalSize(null);
    setBgImageLoaded(false);
    setBgTemplate('blank');
    bgTemplateRef.current = 'blank';
    setCurrentPage(newPageIdx);
    setTotalPages(pagesRef.current.length);
    setHasContent(false);
    setSelectedId(null); selectedIdRef.current = null;
    redrawAll();
    redrawBg();
    // 延遲貼入截圖
    setTimeout(() => {
      if (insertImageFromDataUrlRef.current) {
        insertImageFromDataUrlRef.current(dataUrl);
      }
      // 若有 SRT 字幕，在截圖下方插入文字注解
      if (srtContext && srtContext.trim()) {
        setTimeout(() => {
          // 將字幕内容存入一個文字物件
          const textItem: TextItem = {
            id: `srt-${Date.now()}`,
            type: 'text',
            x: 10,
            y: 10,
            text: `🎥 ${srtContext}`,
            fontSize: 13,
            color: '#1e40af',
          };
          textItemsRef.current = [...textItemsRef.current, textItem];
          setTextItems([...textItemsRef.current]);
          redrawAll();
        }, 300);
      }
    }, 200);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, stickyNotes]);
  appendScreenshotFnRef.current = doAppendVideoScreenshot;
  useEffect(() => {
    if (appendScreenshotTriggerRef) {
      appendScreenshotTriggerRef.current = (dataUrl, srtContext) => appendScreenshotFnRef.current?.(dataUrl, srtContext);
    }
    return () => { if (appendScreenshotTriggerRef) appendScreenshotTriggerRef.current = null; };
  }, [appendScreenshotTriggerRef]);

  // ── 工具按鈕配置 ──────────────────────────────────────────────────────────
  // 主要工具（常駐）
  const primaryTools = [
    { id: "select" as ToolType, icon: <MousePointer2 className="w-3.5 h-3.5" />, label: "選取" },
    { id: "pen" as ToolType, icon: <Pen className="w-3.5 h-3.5" />, label: "筆" },
    { id: "highlighter" as ToolType, icon: <Highlighter className="w-3.5 h-3.5" />, label: "螢光筆" },
    { id: "eraser" as ToolType, icon: <Eraser className="w-3.5 h-3.5" />, label: "橡皮" },
    { id: "text" as ToolType, icon: <Type className="w-3.5 h-3.5" />, label: "文字" },
    ...(!hideImageTool ? [{ id: "image" as ToolType, icon: <ImageIcon className="w-3.5 h-3.5" />, label: "圖片" }] : []),
  ];
  // 收合工具（「更多」下拉）
  const moreTools = [
    { id: "line" as ToolType, icon: <Minus className="w-3.5 h-3.5" />, label: "直線" },
    { id: "rect" as ToolType, icon: <Square className="w-3.5 h-3.5" />, label: "矩形" },
    { id: "circle" as ToolType, icon: <Circle className="w-3.5 h-3.5" />, label: "圓" },
    { id: "ellipse" as ToolType, icon: <span className="text-xs font-bold">⬭</span>, label: "橢圓" },
    { id: "arrow" as ToolType, icon: <ArrowRight className="w-3.5 h-3.5" />, label: "→" },
    { id: "arrow2" as ToolType, icon: <span className="text-xs font-bold">↔</span>, label: "↔" },
    { id: "symbol" as ToolType, icon: <Sigma className="w-3.5 h-3.5" />, label: "符號" },
  ];
  const isMoreTool = moreTools.some(t => t.id === tool);

  const getCursor = () => {
    // 平移游標已停用
    if (tool === "select") return "default";
    if (tool === "eraser") return "none";
    if (tool === "text") return "text";
    if (tool === "symbol" || tool === "image") return "default";
    return "crosshair";
  };

  // ── 文字 overlay 的螢幕座標 ───────────────────────────────────────────────
  const textScreenPos = (t: TextItem) => ({
    left: t.x * zoom + panOffset.x,
    top: t.y * zoom + panOffset.y,
  });

  return (
    <div
      className="flex flex-col w-full h-full bg-white dark:bg-zinc-900 select-none"
      style={{ WebkitUserSelect: "none", WebkitTouchCallout: "none" } as React.CSSProperties}
      onPointerMove={onTextPointerMove}
      onPointerUp={onTextPointerUp}
    >
      {/* ── 題目區 ─────────────────────────────────────────────────────────── */}
      {questionText && (
        <div className="shrink-0 border-b bg-amber-50 dark:bg-amber-950/20">
          <div className="flex items-center gap-2 px-3 py-1.5">
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">題目</span>
            <button
              className="ml-auto p-0.5 rounded hover:bg-amber-100 dark:hover:bg-amber-900/30 text-amber-600"
              onClick={() => setQuestionCollapsed(v => !v)}
            >
              {questionCollapsed ? <span className="text-xs">展開</span> : <span className="text-xs">收合</span>}
            </button>
          </div>
          {!questionCollapsed && (
            <div className="px-3 pb-2 text-xs text-gray-700 dark:text-gray-300 leading-relaxed max-h-28 overflow-y-auto">
              {questionText}
            </div>
          )}
        </div>
      )}

      {/* ── 畫布區 ─────────────────────────────────────────────────────────── */}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-auto bg-gray-200 dark:bg-zinc-700"
        style={{ touchAction: "none", padding: '16px' }}
        onContextMenu={e => e.preventDefault()}
      >
        {/* 展開容器：讓容器根據畫布大小延伸，支援滾動；縮放用 CSS width/height，保持內部畫布座標不變 */}
        <div style={{ width: canvasSize.w ? canvasSize.w * canvasZoom : '100%', height: canvasSize.h ? canvasSize.h * canvasZoom : '100%', position: 'relative', flexShrink: 0, margin: '0 auto', boxShadow: '0 2px 12px rgba(0,0,0,0.18)', border: '1.5px solid #b0b8c1', borderRadius: '2px', background: '#fff' }}>
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
        {/* 底層 canvas：只畫 PDF 背景，不接受事件 */}
        <canvas
          ref={bgCanvasRef}
          style={{ position: "absolute", top: 0, left: 0, display: "block", pointerEvents: "none" }}
        />
        {/* 上層 canvas：只畫筆跡，背景透明；螢光筆/橡皮擦模式時提高 zIndex 讓其在文字方塊上方 */}
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", top: 0, left: 0, cursor: getCursor(), display: "block", touchAction: "none", userSelect: "none", zIndex: (tool === "highlighter" || tool === "eraser" || tool === "pen") ? 15 : 5 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
          onContextMenu={e => e.preventDefault()}
        />

        {/* 橡皮擦游標 */}
        {tool === "eraser" && eraserPos && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: eraserPos.x * zoom + panOffset.x - eraserSize * zoom / 2,
              top: eraserPos.y * zoom + panOffset.y - eraserSize * zoom / 2,
              width: eraserSize * zoom,
              height: eraserSize * zoom,
            }}
          >
            {/* 外圈：實際擦除範圍 */}
            <div
              className="absolute inset-0 rounded-full"
              style={{
                border: '2px solid rgba(80,80,80,0.85)',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.7)',
                background: 'rgba(255,255,255,0.15)',
              }}
            />
            {/* 中心小點 */}
            <div
              className="absolute rounded-full bg-gray-600"
              style={{
                width: 4, height: 4,
                left: '50%', top: '50%',
                transform: 'translate(-50%, -50%)',
              }}
            />
          </div>
        )}

        {/* 文字方塊 overlay */}
        {textItems.map(tb => {
          const sp = textScreenPos(tb);
          return (
            <div
              key={tb.id}
              className="absolute"
              style={{ left: sp.left, top: sp.top, zIndex: 10, cursor: editingTextId === tb.id ? "text" : "move", userSelect: "none", WebkitUserSelect: "none",
                // 螢光筆/筆/橡皮擦模式下，文字方塊不攔截 pointer 事件，讓筆跡可畫在文字上方
                pointerEvents: (tool === "highlighter" || tool === "pen" || tool === "eraser") ? "none" : "auto"
              }}
              onPointerDown={e => onTextPointerDown(e, tb.id)}
              onDoubleClick={() => setEditingTextId(tb.id)}
            >
              {editingTextId === tb.id ? (
                <div className="relative">
                  <textarea
                    autoFocus
                    value={tb.text}
                    onChange={e => updateTextContent(tb.id, e.target.value)}
                    onBlur={() => { if (!tb.text) deleteTextItem(tb.id); else setEditingTextId(null); }}
                    className="min-w-[100px] min-h-[28px] bg-white/95 border-2 border-blue-400 rounded px-1 outline-none resize"
                    style={{ fontSize: tb.fontSize * zoom, color: tb.color, fontFamily: '"Noto Sans TC", sans-serif', lineHeight: 1.4 }}
                    placeholder="輸入文字..."
                  />
                  <button className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center" onPointerDown={e => { e.stopPropagation(); deleteTextItem(tb.id); }}>×</button>
                </div>
              ) : (
                <div className="px-1 border border-dashed border-gray-300 hover:border-blue-400 rounded whitespace-pre-wrap"
                  style={{ fontSize: tb.fontSize * zoom, color: tb.color, fontFamily: '"Noto Sans TC", sans-serif', lineHeight: 1.4, background: "rgba(255,255,255,0.7)", minWidth: 30, minHeight: 20 }}>
                  {tb.text || <span className="text-gray-300 text-sm">A</span>}
                </div>
              )}
            </div>
          );
        })}

        {/* 便利貼 overlay */}
        {stickyNotes.map(note => (
          <div
            key={note.id}
            className="absolute select-none"
            style={{ left: note.x, top: note.y, zIndex: 20, width: note.w ?? 200 }}
            onPointerDown={e => {
              if ((e.target as HTMLElement).tagName === "TEXTAREA" || (e.target as HTMLElement).tagName === "BUTTON" || (e.target as HTMLElement).dataset.resize) return;
              setDraggingStickyId(note.id);
              stickyDragOffRef.current = { x: e.clientX - note.x, y: e.clientY - note.y };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={e => {
              if (draggingStickyId !== note.id) return;
              setStickyNotes(prev => prev.map(n => n.id === note.id ? { ...n, x: e.clientX - stickyDragOffRef.current.x, y: e.clientY - stickyDragOffRef.current.y } : n));
            }}
            onPointerUp={() => setDraggingStickyId(null)}
          >
            <div className="rounded-lg shadow-lg border" style={{ backgroundColor: note.color, position: "relative" }}>
              {/* 標題列 */}
              <div className="flex items-center justify-between px-2 py-1 cursor-move" style={{ backgroundColor: note.color, borderRadius: "8px 8px 0 0", borderBottom: "1px solid rgba(0,0,0,0.1)" }}>
                <StickyNote className="w-3.5 h-3.5 opacity-60" />
                <div className="flex gap-1">
                  <button
                    className="w-5 h-5 flex items-center justify-center rounded hover:bg-black/10 text-xs"
                    onClick={() => setStickyNotes(prev => prev.map(n => n.id === note.id ? { ...n, collapsed: !n.collapsed } : n))}
                  >
                    {note.collapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                  </button>
                  <button
                    className="w-5 h-5 flex items-center justify-center rounded hover:bg-red-200 text-xs text-red-600"
                    onClick={() => setStickyNotes(prev => prev.filter(n => n.id !== note.id))}
                  >×</button>
                </div>
              </div>
              {/* 內容 */}
              {!note.collapsed && (
                <textarea
                  className="w-full p-2 text-sm bg-transparent border-none outline-none resize-none"
                  style={{ height: note.h ?? 80, color: "#1a1a1a", fontFamily: '"Noto Sans TC", sans-serif', display: "block" }}
                  value={note.text}
                  placeholder="在這裡輸入筆記..."
                  onChange={e => setStickyNotes(prev => prev.map(n => n.id === note.id ? { ...n, text: e.target.value } : n))}
                  onFocus={() => setEditingStickyId(note.id)}
                  onBlur={() => setEditingStickyId(null)}
                />
              )}
              {/* 右下角 resize 把手（鼠標 + 觸控） */}
              {!note.collapsed && (
                <div
                  data-resize="true"
                  style={{ position: "absolute", bottom: 0, right: 0, width: 28, height: 28, cursor: "se-resize", touchAction: "none", display: "flex", alignItems: "flex-end", justifyContent: "flex-end", padding: 4 }}
                  onPointerDown={e => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    stickyResizeRef.current = { id: note.id, startX: e.clientX, startY: e.clientY, origW: note.w ?? 200, origH: note.h ?? 80 };
                  }}
                  onPointerMove={e => {
                    if (!stickyResizeRef.current || stickyResizeRef.current.id !== note.id) return;
                    const dw = e.clientX - stickyResizeRef.current.startX;
                    const dh = e.clientY - stickyResizeRef.current.startY;
                    const newW = Math.max(160, stickyResizeRef.current.origW + dw);
                    const newH = Math.max(60, stickyResizeRef.current.origH + dh);
                    setStickyNotes(prev => prev.map(n => n.id === note.id ? { ...n, w: newW, h: newH } : n));
                  }}
                  onPointerUp={() => { stickyResizeRef.current = null; }}
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" style={{ opacity: 0.4 }}>
                    <path d="M10 2L2 10M10 6L6 10" stroke="#333" strokeWidth="1.5" strokeLinecap="round"/>
                  </svg>
                </div>
              )}
            </div>
          </div>
        ))}

        {/* 數學符號面板 */}
        {showSymbolPanel && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white dark:bg-zinc-800 border rounded-xl shadow-xl p-3 z-20 w-[420px] max-w-[95vw]">
            <div className="text-xs font-semibold text-gray-500 mb-2">數學符號（點擊插入）</div>
            <div className="grid grid-cols-10 gap-1">
              {MATH_SYMBOLS.map(sym => (
                <button key={sym} onClick={() => insertSymbol(sym)} className="h-8 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded border border-gray-200 dark:border-gray-600 font-mono" title={sym}>{sym}</button>
              ))}
            </div>
            <button className="mt-2 text-xs text-gray-400 hover:text-gray-600" onClick={() => setShowSymbolPanel(false)}>關閉</button>
          </div>
        )}

        {/* 選取刪除按鈕：選取工具選取形狀/圖片，或點擊文字項目時顯示 */}
        {selectedId && (tool === "select" || textItemsRef.current.some(t => t.id === selectedId)) && (
          <div className="absolute top-2 right-2 z-20">
            <button className="flex items-center gap-1 px-3 py-1.5 bg-red-500 text-white rounded-lg text-xs shadow-lg" onClick={deleteSelected}>
              <Trash2 className="w-3 h-3" />刪除
            </button>
          </div>
        )}

        {/* 縮放按鈕已移除，避免書寫時比例跑版 */}

        {!hasContent && !backgroundImage && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center">
              <Pen className="w-10 h-10 mx-auto mb-2 text-gray-200" />
              <p className="text-sm text-gray-300 select-none">在此手寫・繪圖・打字</p>
              <p className="text-xs text-gray-200 mt-1 select-none">Ctrl+滾輪縮放・雙指縮放・中鍵平移</p>
            </div>
          </div>
        )}
        </div> {/* 縮放 transform 層結束 */}
        </div> {/* 外層縮放大小容器結束 */}
      </div>

      {/* ── 底部工具列 ──────────────────────────────────────────────────────── */}
      <div className="shrink-0 border-t bg-white dark:bg-zinc-900" style={{ paddingBottom: "max(4px, env(safe-area-inset-bottom))" }}>
        <div className="max-w-5xl mx-auto px-2 py-1">
        {/* 第一行：主要工具 + 色票/線寬（筆左側） + 更多下拉 + 便利貼 + 復原/重做 */}
        <div className="flex items-center gap-1 flex-wrap mb-1">

          {/* 色票：螢光筆色票（螢光筆模式）或一般色票（其他工具），放在筆按鈕左側 */}
          {tool === "highlighter" && (
            <div className="flex items-center gap-0.5 border rounded-lg px-1.5 py-0.5 shrink-0">
              {HIGHLIGHT_COLORS.map(c => (
                <button key={c.value} onClick={() => setHighlightColor(c.value)} title={c.label}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${highlightColor === c.value ? "border-gray-800 dark:border-white scale-125" : "border-transparent"}`}
                  style={{ backgroundColor: c.value }} />
              ))}
            </div>
          )}
          {tool !== "eraser" && tool !== "highlighter" && (
            <div className="flex items-center gap-0.5 border rounded-lg px-1.5 py-0.5 shrink-0">
              {COLORS.map(c => (
                <button key={c.value} onClick={() => setColor(c.value)} title={c.label}
                  className={`w-5 h-5 rounded-full border-2 transition-all ${color === c.value ? "border-gray-800 dark:border-white scale-125" : "border-transparent"}`}
                  style={{ backgroundColor: c.value }} />
              ))}
            </div>
          )}
          {(tool === "pen" || ["line","rect","circle","ellipse","arrow","arrow2"].includes(tool)) && (
            <div className="flex items-center gap-0.5 shrink-0">
              <div className="w-px h-5 bg-border mx-0.5" />
              {WIDTHS.map(w => (
                <button key={w} onClick={() => setWidth(w)}
                  className={`flex items-center justify-center w-6 h-6 rounded transition-colors ${width === w ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"}`}
                  title={`線寬 ${w}`}>
                  <div className="rounded-full bg-foreground" style={{ width: Math.min(w*2+1,14), height: Math.min(w*2+1,14) }} />
                </button>
              ))}
            </div>
          )}
          {tool === "text" && (
            <div className="flex items-center gap-0.5 shrink-0">
              <div className="w-px h-5 bg-border mx-0.5" />
              {[14, 18, 24, 32].map(s => (
                <button key={s} onClick={() => setFontSize(s)}
                  className={`px-1.5 py-0.5 text-xs rounded transition-colors ${fontSize === s ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"}`}>{s}</button>
              ))}
            </div>
          )}
          {/* 文字項目被選取時，顯示換色和換字級控制 */}
          {selectedId && textItemsRef.current.some(t => t.id === selectedId) && (
            <>
              <div className="flex items-center gap-0.5 border rounded-lg px-1.5 py-0.5 shrink-0 bg-blue-50 dark:bg-blue-950/30">
                <span className="text-xs text-blue-600 dark:text-blue-400 mr-0.5 font-medium">A</span>
                {COLORS.map(c => (
                  <button key={c.value} onClick={() => updateSelectedTextColor(c.value)} title={c.label}
                    className={`w-5 h-5 rounded-full border-2 transition-all ${
                      textItemsRef.current.find(t => t.id === selectedId)?.color === c.value
                        ? "border-gray-800 dark:border-white scale-125" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c.value }} />
                ))}
              </div>
              <div className="flex items-center gap-0.5 border rounded-lg px-1.5 py-0.5 shrink-0 bg-blue-50 dark:bg-blue-950/30">
                <span className="text-xs text-blue-600 dark:text-blue-400 mr-0.5 font-medium">T</span>
                {[12, 14, 18, 24, 32, 42].map(s => (
                  <button key={s} onClick={() => updateSelectedTextFontSize(s)}
                    className={`px-1.5 py-0.5 text-xs rounded transition-colors ${
                      textItemsRef.current.find(t => t.id === selectedId)?.fontSize === s
                        ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"
                    }`}>{s}</button>
                ))}
              </div>
            </>
          )}
          {tool === "eraser" && (
            <div className="flex items-center gap-1 shrink-0">
              <div className="w-px h-5 bg-border mx-0.5" />
              <span className="text-xs text-muted-foreground whitespace-nowrap">{eraserSize}px</span>
              <input type="range" min={5} max={80} value={eraserSize} onChange={e => setEraserSize(Number(e.target.value))} className="w-20 h-2 accent-primary" />
            </div>
          )}

          {/* 主要工具按鈕群 */}
          <div className="flex items-center border rounded-lg overflow-hidden shrink-0">
            {primaryTools.map((t, i) => (
              <div key={t.id} className="flex">
                {i > 0 && <div className="w-px bg-border" />}
                <button
                  onClick={() => {
                    if (t.id === "image") { fileInputRef.current?.click(); return; }
                    // 切換工具時強制清除所有繪製中狀態，防止切換後產生亂筆跡
                    isDrawingRef.current = false;
                    currentStrokeRef.current = null;
                    currentShapeRef.current = null;
                    shapeStartRef.current = null;
                    setTool(t.id); toolRef.current = t.id;
                    setShowSymbolPanel(false);
                    setShowMoreTools(false);
                    if (t.id !== "select") { setSelectedId(null); selectedIdRef.current = null; redrawAll(); }
                  }}
                  className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium transition-colors ${tool === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                  title={t.label}
                >
                  {t.icon}
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              </div>
            ))}
          </div>

          {/* 更多工具下拉（直線/矩形/圓/橢圓/箭頭/符號） */}
          <div className="relative shrink-0">
            <button
              onClick={() => setShowMoreTools(v => !v)}
              className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium border rounded-lg transition-colors ${isMoreTool || showMoreTools ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted border-border"}`}
              title="更多工具"
            >
              {isMoreTool ? moreTools.find(t => t.id === tool)?.icon : <span className="text-xs">更多</span>}
              <ChevronDown className="w-3 h-3" />
            </button>
            {showMoreTools && (
              <div className="absolute bottom-full left-0 mb-1 bg-white dark:bg-zinc-900 border rounded-lg shadow-lg p-1 z-50 flex gap-0.5">
                {moreTools.map(t => (
                  <button
                    key={t.id}
                    onClick={() => {
                      if (t.id === "symbol") { setShowSymbolPanel(v => !v); setTool("symbol"); toolRef.current = "symbol"; setShowMoreTools(false); return; }
                      // 切換工具時強制清除所有繪製中狀態，防止切換後產生亂筆跡
                      isDrawingRef.current = false;
                      currentStrokeRef.current = null;
                      currentShapeRef.current = null;
                      shapeStartRef.current = null;
                      setTool(t.id); toolRef.current = t.id;
                      setShowSymbolPanel(false);
                      setShowMoreTools(false);
                      setSelectedId(null); selectedIdRef.current = null; redrawAll();
                    }}
                    className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded transition-colors ${tool === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                    title={t.label}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1" />

          {/* 縮放控制 */}
          <div className="flex items-center gap-0.5 border rounded-lg overflow-hidden shrink-0">
            <button
              onClick={() => {
                const step = isTouchDevice ? 0.05 : 0.1;
                const nz = Math.min(2.0, Math.round((canvasZoom + step) * 100) / 100);
                setCanvasZoom(nz); canvasZoomRef.current = nz;
                const c = canvasRef.current, bg = bgCanvasRef.current;
                if (c && canvasSize.w) { c.style.width = `${canvasSize.w * nz}px`; c.style.height = `${canvasSize.h * nz}px`; }
                if (bg && canvasSize.w) { bg.style.width = `${canvasSize.w * nz}px`; bg.style.height = `${canvasSize.h * nz}px`; }
              }}
              className="p-1.5 hover:bg-muted text-muted-foreground"
              title="放大"
            ><ZoomIn className="w-3.5 h-3.5" /></button>
            <span className="text-xs text-muted-foreground px-1 min-w-[36px] text-center">{Math.round(canvasZoom * 100)}%</span>
            <button
              onClick={() => {
                const step = isTouchDevice ? 0.05 : 0.1;
                const nz = Math.max(0.3, Math.round((canvasZoom - step) * 100) / 100);
                setCanvasZoom(nz); canvasZoomRef.current = nz;
                const c = canvasRef.current, bg = bgCanvasRef.current;
                if (c && canvasSize.w) { c.style.width = `${canvasSize.w * nz}px`; c.style.height = `${canvasSize.h * nz}px`; }
                if (bg && canvasSize.w) { bg.style.width = `${canvasSize.w * nz}px`; bg.style.height = `${canvasSize.h * nz}px`; }
              }}
              className="p-1.5 hover:bg-muted text-muted-foreground"
              title="縮小"
            ><ZoomOut className="w-3.5 h-3.5" /></button>
            {!isTouchDevice && (
            <button
              onClick={() => {
                const container = scrollAreaRef.current ?? containerRef.current;
                if (!container || !canvasSize.h) return;
                const containerH = container.clientHeight;
                const fitZoom = Math.round((containerH / canvasSize.h) * 10) / 10;
                const clamped = Math.max(0.3, Math.min(2.0, fitZoom));
                setCanvasZoom(clamped); canvasZoomRef.current = clamped;
                const c = canvasRef.current, bg = bgCanvasRef.current;
                if (c && canvasSize.w) { c.style.width = `${canvasSize.w * clamped}px`; c.style.height = `${canvasSize.h * clamped}px`; }
                if (bg && canvasSize.w) { bg.style.width = `${canvasSize.w * clamped}px`; bg.style.height = `${canvasSize.h * clamped}px`; }
              }}
              className="p-1.5 hover:bg-muted text-muted-foreground border-l"
              title="符合高度"
            ><Maximize2 className="w-3.5 h-3.5" /></button>
            )}
          </div>

          {/* 便利貼按鈕 */}
          <button
            onClick={() => {
              const STICKY_COLORS = ["#FFF9C4", "#C8E6C9", "#BBDEFB", "#F8BBD0", "#FFE0B2"];
              const color = STICKY_COLORS[stickyNotes.length % STICKY_COLORS.length];
              setStickyNotes(prev => [...prev, {
                id: Date.now().toString(),
                x: 80 + (stickyNotes.length % 5) * 20,
                y: 80 + (stickyNotes.length % 5) * 20,
                text: "",
                color,
                collapsed: false,
              }]);
            }}
            className="p-1.5 rounded hover:bg-yellow-50 dark:hover:bg-yellow-900/30 text-yellow-600 shrink-0"
            title="新增便利貼"
          >
            <StickyNote className="w-4 h-4" />
          </button>

          {/* 復原 / 重做 */}
          <button onClick={handleUndo} disabled={!hasContent} className="p-1.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground shrink-0" title="復原"><RotateCcw className="w-4 h-4" /></button>
          <button onClick={handleRedo} disabled={redoRef.current.length === 0} className="p-1.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground shrink-0" title="重做"><Redo2 className="w-4 h-4" /></button>
        </div>

        {/* 第二行：頁碼控制 + 操作按鈕（色票/線寬已移到第一排右側） */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* 頁碼控制：純頁碼切換（可橫向滑動，超過 5 頁不擠版） */}
          <div className="flex items-center gap-1 overflow-x-auto flex-shrink-0" style={{ maxWidth: 'min(40vw, 240px)', minWidth: '60px', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
            {Array.from({ length: totalPages }, (_, i) => (
              <button
                key={i}
                onClick={() => { if (i !== currentPage) switchPage(i); }}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors shrink-0 ${currentPage === i ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground hover:bg-muted border-border"}`}
              >
                {i + 1}
              </button>
            ))}
          </div>

          {/* 右側按鈕群組：空白頁 | 刪除頁面 | 清空 | 刪除 | 儲存並離開 */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* 刪除頁面按鈕：選擇要刪除哪一頁 */}
            {noteMode && totalPages > 1 && (
              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs border-red-400 text-red-600 hover:bg-red-50"
                  onClick={() => setShowDeletePageMenu(v => !v)}
                  title="刪除頁面"
                >
                  <svg className="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  刪除頁面
                </Button>
                {showDeletePageMenu && (
                  <div className="absolute bottom-full mb-1 right-0 bg-white dark:bg-zinc-800 border rounded-lg shadow-lg p-1 z-50 min-w-[120px]">
                    <p className="text-xs text-muted-foreground px-2 py-1 border-b mb-1">選擇要刪除的頁面</p>
                    {Array.from({ length: totalPages }, (_, i) => (
                      <button
                        key={i}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 text-xs rounded hover:bg-red-50 hover:text-red-600 transition-colors ${currentPage === i ? 'font-medium text-primary' : 'text-foreground'}`}
                        onClick={() => {
                          if (confirm(`確定刪除第 ${i + 1} 頁？`)) {
                            deletePage(i);
                          }
                          setShowDeletePageMenu(false);
                        }}
                      >
                        <span>第 {i + 1} 頁</span>
                        {currentPage === i && <span className="text-xs text-muted-foreground ml-auto">（當前）</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* 空白頁按鈕：新增一頁空白頁（含底圖樣板選擇） */}
            {noteMode && (
              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs border-green-400 text-green-700 hover:bg-green-50"
                  onClick={() => setShowTemplateMenu(v => !v)}
                  title="新增空白頁（選擇底圖樣板）"
                >
                  <svg className="w-3.5 h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                  空白頁
                  <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </Button>
                {showTemplateMenu && (
                  <div className="absolute bottom-full mb-1 right-0 bg-white dark:bg-zinc-800 border rounded-lg shadow-lg p-1 z-50 min-w-[140px]">
                    {([
                      { key: 'blank', label: '純白', icon: '□' },
                      { key: 'lined', label: '橫線', icon: '☰' },
                      { key: 'grid', label: '方格', icon: '⋯' },
                      { key: 'dotted', label: '點陣', icon: '⋱' },
                    ] as { key: BackgroundTemplate; label: string; icon: string }[]).map(t => (
                      <button
                        key={t.key}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 text-xs rounded hover:bg-muted transition-colors ${
                          bgTemplate === t.key ? 'bg-green-50 text-green-700 font-medium' : 'text-foreground'
                        }`}
                        onClick={() => {
                          if (pagesRef.current.length >= MAX_PAGES) {
                            import('sonner').then(({ toast }) => toast.error(`最多只能新增 ${MAX_PAGES} 頁`));
                            setShowTemplateMenu(false);
                            return;
                          }
                          // 先儲存當前頁內容（避免 switchPage 的 stale closure 問題）
                          pagesRef.current[currentPage] = {
                            items: [...itemsRef.current],
                            textItems: [...textItemsRef.current],
                            imageItems: [...imageItemsRef.current],
                            stickyNotes: [...stickyNotes],
                          };
                          pageTemplatesRef.current[currentPage] = bgTemplateRef.current;
                          // 新增一頁空白頁
                          const newPageIdx = pagesRef.current.length;
                          pagesRef.current.push({ items: [], textItems: [], imageItems: [], stickyNotes: [] });
                          pageBgImagesRef.current.push(null); // 空白頁沒有 PDF 背景
                          pageTemplatesRef.current.push(t.key as BackgroundTemplate);
                          // 直接設定新頁狀態（不經過 switchPage，避免 stale closure 导致載入舊頁內容）
                          itemsRef.current = [];
                          textItemsRef.current = []; setTextItems([]);
                          imageItemsRef.current = []; setImageItems([]);
                          setStickyNotes([]);
                          setCurrentPage(newPageIdx);
                          setTotalPages(pagesRef.current.length);
                          setHasContent(false);
                          setSelectedId(null); selectedIdRef.current = null;
                          bgImageRef.current = null;
                          setBgImageLoaded(false);
                          // 清除背景圖尺寸，空白頁用 A4 比例
                          setBgImageNaturalSize(null);
                          bgTemplateRef.current = t.key;
                          setBgTemplate(t.key);
                          setShowTemplateMenu(false);
                          redrawAll();
                        }}
                      >
                        <span className="text-base leading-none">{t.icon}</span>
                        {t.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {onDeleteNote && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs border-red-500 text-red-500 hover:bg-red-50"
                onClick={() => {
                  if (confirm('確定刪除這則手寫筆記？')) onDeleteNote!();
                }}
              >
                <Trash2 className="w-3.5 h-3.5 mr-1" />刪除
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={handleClear}
              disabled={!hasContent}
              title="清空當前頁所有筆跡"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />清空
            </Button>

            {noteMode && onCancel && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  if (onSave) {
                    // 有 onSave 時，彈出確認對話框讓用戶選擇是否儲存
                    setShowCloseConfirm(true);
                  } else {
                    onCancel();
                  }
                }}
                title="關閉畫板"
              >
                ✕ 關閉
              </Button>
            )}
            {!noteMode && !onSave && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-3 text-xs"
                  onClick={onCancel}
                >
                  取消
                </Button>
                <Button
                  size="sm"
                  className="h-7 px-3 text-xs bg-blue-500 hover:bg-blue-600 text-white"
                  onClick={handleSubmit}
                >
                  💾 {submitLabel || "儲存"}
                  {totalPages > 1 && <span className="ml-1 text-blue-200">({totalPages}頁)</span>}
                </Button>
              </>
            )}
          </div>
        </div>
        </div>
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageImport} />

      {/* 貼上截圖選擇選單 */}
      {pasteChoiceData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setPasteChoiceData(null)}>
          <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-xl p-5 flex flex-col gap-3 min-w-[260px]" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-semibold text-center mb-1">貼上截圖：請選擇操作</p>
            <div className="flex gap-3">
              <button
                className="flex-1 flex flex-col items-center gap-2 p-3 rounded-lg border-2 border-blue-200 hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                onClick={() => {
                  insertImageFromDataUrlRef.current?.(pasteChoiceData);
                  setPasteChoiceData(null);
                }}
              >
                <ImageIcon className="w-8 h-8 text-blue-500" />
                <span className="text-xs font-medium">插入圖片</span>
              </button>
              <button
                className="flex-1 flex flex-col items-center gap-2 p-3 rounded-lg border-2 border-green-200 hover:border-green-400 hover:bg-green-50 dark:hover:bg-green-900/30 transition-colors"
                onClick={() => {
                  const choiceData = pasteChoiceData;
                  setPasteChoiceData(null);
                  onPasteOcr?.(choiceData, (text) => {
                    // OCR 完成後，將文字插入畫板左上角（文字工具）
                    if (!text) return;
                    const x = 40;
                    const y = 60;
                    const newItem: TextItem = { id: `t-${Date.now()}`, type: 'text', x, y, text, color: colorRef.current, fontSize };
                    const updated = [...textItemsRef.current, newItem];
                    textItemsRef.current = updated;
                    setTextItems(updated);
                    setEditingTextId(newItem.id);
                    setHasContent(true);
                    import('sonner').then(({ toast }) => toast.success('辨識完成，已插入畫板'));
                  });
                }}
              >
                <Type className="w-8 h-8 text-green-500" />
                <span className="text-xs font-medium">辨識文字 (OCR)</span>
              </button>
            </div>
            <button className="text-xs text-muted-foreground hover:underline text-center" onClick={() => setPasteChoiceData(null)}>取消</button>
          </div>
        </div>
      )}

      {/* 關閉確認對話框（noteMode 下 X 按鈕觸發） */}
      {showCloseConfirm && onCancel && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40" onClick={() => setShowCloseConfirm(false)}>
          <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-xl p-5 flex flex-col gap-3 min-w-[260px] max-w-[320px]" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-semibold text-center">離開前要儲存嗎？</p>
            <p className="text-xs text-muted-foreground text-center">未儲存的筆記將會遺失</p>
            <div className="flex gap-2 mt-1">
              {onSave && (
                <button
                  className="flex-1 py-2 text-sm font-medium rounded-lg bg-blue-500 hover:bg-blue-600 text-white transition-colors"
                  onClick={() => { handleSave(); setShowCloseConfirm(false); onCancel(); }}
                >
                  💾 儲存離開
                </button>
              )}
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                onClick={() => { setShowCloseConfirm(false); onCancel(); }}
              >
                不儲存離開
              </button>
            </div>
            <button className="text-xs text-muted-foreground hover:underline text-center" onClick={() => setShowCloseConfirm(false)}>取消</button>
          </div>
        </div>
      )}

      {/* 圖片裁切 Modal */}
      {importCropSrc && (
        <ImageEditorModal
          src={importCropSrc}
          onConfirm={(croppedDataUrl) => {
            setImportCropSrc(null);
            insertImageFromDataUrl(croppedDataUrl);
          }}
          onCancel={() => setImportCropSrc(null)}
        />
      )}
    </div>
  );
}
