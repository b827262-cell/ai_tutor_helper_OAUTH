/**
 * DrawingCanvas v4 — 全功能繪圖板
 * 新增：選取工具（形狀/圖片可點選/移動/刪除）、防 iOS 長按選單
 * 修復：筆跡平滑（getCoalescedEvents + Catmull-Rom）、橡皮擦游標
 */
import { useRef, useState, useEffect, useCallback, useLayoutEffect } from "react";
import {
  Pen, Eraser, Trash2, RotateCcw, Check, X,
  ChevronDown, ChevronUp, Type, Minus, Square,
  Circle, ArrowRight, Image as ImageIcon, Sigma,
  Redo2, MousePointer2
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface DrawingCanvasProps {
  questionText?: string;
  onSubmit: (imageDataUrl: string) => void;
  onCancel: () => void;
  noteMode?: boolean;
  submitLabel?: string;
}

// ─── 型別 ──────────────────────────────────────────────────────────────────
type ToolType = "select" | "pen" | "eraser" | "line" | "rect" | "circle" | "ellipse"
  | "arrow" | "arrow2" | "text" | "symbol" | "image";

type Point = { x: number; y: number; pressure: number };

interface Stroke {
  id: string;
  type: "pen";
  points: Point[];
  color: string;
  width: number;
}
interface EraserStroke {
  id: string;
  type: "eraser";
  points: Point[];
  width: number;
}
interface ShapeItem {
  id: string;
  type: "line" | "rect" | "circle" | "ellipse" | "arrow" | "arrow2";
  x1: number; y1: number; x2: number; y2: number;
  color: string;
  width: number;
}
interface TextItem {
  id: string;
  type: "text";
  x: number; y: number;
  text: string;
  color: string;
  fontSize: number;
}
interface ImageItem {
  id: string;
  type: "image";
  x: number; y: number;
  w: number; h: number;
  src: string;
}

type DrawItem = Stroke | EraserStroke | ShapeItem | TextItem | ImageItem;

// ─── 常數 ──────────────────────────────────────────────────────────────────
const COLORS = [
  { value: "#1a1a1a", label: "黑" },
  { value: "#1d4ed8", label: "藍" },
  { value: "#dc2626", label: "紅" },
  { value: "#16a34a", label: "綠" },
  { value: "#9333ea", label: "紫" },
  { value: "#d97706", label: "橙" },
];
const WIDTHS = [1, 2, 4, 7];
const ERASER_SIZES = [10, 20, 40, 70];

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

// ─── 繪圖輔助函式 ──────────────────────────────────────────────────────────
function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#e5e7eb";
  ctx.lineWidth = 0.5;
  for (let y = 36; y < h; y += 36) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  ctx.strokeStyle = "#fca5a5";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(48, 0); ctx.lineTo(48, h); ctx.stroke();
}

function drawCatmullRom(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  baseWidth: number,
  isEraser: boolean
) {
  if (points.length < 2) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (isEraser) {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "rgba(0,0,0,1)";
    ctx.lineWidth = baseWidth;
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = color;
  }
  if (points.length === 2) {
    const p = isEraser ? 0.5 : (points[1].pressure > 0 ? points[1].pressure : 0.5);
    if (!isEraser) ctx.lineWidth = baseWidth * (0.5 + p);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    ctx.restore(); return;
  }
  const pts = [
    { x: points[0].x * 2 - points[1].x, y: points[0].y * 2 - points[1].y, pressure: points[0].pressure },
    ...points,
    { x: points[points.length - 1].x * 2 - points[points.length - 2].x, y: points[points.length - 1].y * 2 - points[points.length - 2].y, pressure: points[points.length - 1].pressure },
  ];
  ctx.beginPath();
  ctx.moveTo(pts[1].x, pts[1].y);
  for (let i = 1; i < pts.length - 2; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    if (!isEraser) {
      const pr = p2.pressure > 0 ? p2.pressure : 0.5;
      ctx.lineWidth = baseWidth * (0.5 + pr);
    }
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawArrowHead(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, size: number) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.stroke();
}

function drawShape(ctx: CanvasRenderingContext2D, item: ShapeItem, highlight = false) {
  ctx.save();
  ctx.strokeStyle = item.color;
  ctx.lineWidth = item.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalCompositeOperation = "source-over";
  if (highlight) {
    ctx.shadowColor = "#3b82f6";
    ctx.shadowBlur = 8;
  }
  const { x1, y1, x2, y2 } = item;
  const arrowSize = Math.max(10, item.width * 4);
  switch (item.type) {
    case "line":
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      break;
    case "rect":
      ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      break;
    case "circle": {
      const r = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
      ctx.beginPath(); ctx.arc(x1, y1, r, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case "ellipse": {
      const rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case "arrow":
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      drawArrowHead(ctx, x1, y1, x2, y2, arrowSize);
      break;
    case "arrow2":
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      drawArrowHead(ctx, x1, y1, x2, y2, arrowSize);
      drawArrowHead(ctx, x2, y2, x1, y1, arrowSize);
      break;
  }
  ctx.restore();
}

function drawTextItem(ctx: CanvasRenderingContext2D, item: TextItem) {
  if (!item.text) return;
  ctx.save();
  ctx.font = `${item.fontSize}px "Noto Sans TC", "Helvetica Neue", sans-serif`;
  ctx.fillStyle = item.color;
  ctx.textBaseline = "top";
  ctx.globalCompositeOperation = "source-over";
  const lines = item.text.split("\n");
  lines.forEach((line, i) => {
    ctx.fillText(line, item.x, item.y + i * (item.fontSize * 1.4));
  });
  ctx.restore();
}

function drawImageItem(ctx: CanvasRenderingContext2D, item: ImageItem, imgCache: Map<string, HTMLImageElement>) {
  const img = imgCache.get(item.id);
  if (!img) return;
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(img, item.x, item.y, item.w, item.h);
  ctx.restore();
}

// ─── 選取命中測試 ──────────────────────────────────────────────────────────
function hitTestShape(item: ShapeItem, px: number, py: number): boolean {
  const tol = Math.max(8, item.width + 4);
  switch (item.type) {
    case "line":
    case "arrow":
    case "arrow2": {
      const { x1, y1, x2, y2 } = item;
      const len = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
      if (len < 1) return false;
      const t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / (len * len);
      const tc = Math.max(0, Math.min(1, t));
      const dx = px - (x1 + tc * (x2 - x1));
      const dy = py - (y1 + tc * (y2 - y1));
      return Math.sqrt(dx * dx + dy * dy) <= tol;
    }
    case "rect": {
      const lx = Math.min(item.x1, item.x2), rx = Math.max(item.x1, item.x2);
      const ty2 = Math.min(item.y1, item.y2), by = Math.max(item.y1, item.y2);
      const onLeft = Math.abs(px - lx) <= tol && py >= ty2 - tol && py <= by + tol;
      const onRight = Math.abs(px - rx) <= tol && py >= ty2 - tol && py <= by + tol;
      const onTop = Math.abs(py - ty2) <= tol && px >= lx - tol && px <= rx + tol;
      const onBot = Math.abs(py - by) <= tol && px >= lx - tol && px <= rx + tol;
      return onLeft || onRight || onTop || onBot;
    }
    case "circle": {
      const r = Math.sqrt((item.x2 - item.x1) ** 2 + (item.y2 - item.y1) ** 2);
      const dist = Math.sqrt((px - item.x1) ** 2 + (py - item.y1) ** 2);
      return Math.abs(dist - r) <= tol;
    }
    case "ellipse": {
      const rx = Math.abs(item.x2 - item.x1) / 2, ry = Math.abs(item.y2 - item.y1) / 2;
      const cx = (item.x1 + item.x2) / 2, cy = (item.y1 + item.y2) / 2;
      if (rx < 1 || ry < 1) return false;
      const nx = (px - cx) / rx, ny = (py - cy) / ry;
      const val = Math.sqrt(nx * nx + ny * ny);
      return Math.abs(val - 1) <= tol / Math.min(rx, ry);
    }
  }
  return false;
}

// ─── 主元件 ────────────────────────────────────────────────────────────────
export default function DrawingCanvas({
  questionText, onSubmit, onCancel, noteMode = false, submitLabel
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const itemsRef = useRef<DrawItem[]>([]);
  const redoRef = useRef<DrawItem[]>([]);
  const imgCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const currentStrokeRef = useRef<Stroke | EraserStroke | null>(null);
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  const currentShapeRef = useRef<ShapeItem | null>(null);
  const isDrawingRef = useRef(false);

  // 選取狀態
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const dragSelectRef = useRef<{ id: string; offX: number; offY: number } | null>(null);

  // 橡皮擦游標
  const [eraserPos, setEraserPos] = useState<{ x: number; y: number } | null>(null);

  // 文字方塊
  const [textItems, setTextItems] = useState<TextItem[]>([]);
  const textItemsRef = useRef<TextItem[]>([]);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // 圖片項目
  const [imageItems, setImageItems] = useState<ImageItem[]>([]);
  const imageItemsRef = useRef<ImageItem[]>([]);
  const dragImgRef = useRef<{ id: string; offX: number; offY: number } | null>(null);
  const resizeImgRef = useRef<{ id: string; startX: number; startY: number; startW: number; startH: number } | null>(null);

  // UI 狀態
  const [tool, setTool] = useState<ToolType>("pen");
  const [color, setColor] = useState("#1a1a1a");
  const [width, setWidth] = useState(2);
  const [eraserSize, setEraserSize] = useState(20);
  const [fontSize, setFontSize] = useState(18);
  const [questionCollapsed, setQuestionCollapsed] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });
  const [hasContent, setHasContent] = useState(false);
  const [showSymbolPanel, setShowSymbolPanel] = useState(false);
  const [showEraserSizes, setShowEraserSizes] = useState(false);

  // 同步 selectedId 到 ref
  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);

  // ── 畫布尺寸 ──────────────────────────────────────────────────────────────
  useLayoutEffect(() => {
    const update = () => {
      const c = containerRef.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      setCanvasSize({ w: r.width, h: r.height });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [questionCollapsed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvasSize.w === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvasSize.w * dpr;
    canvas.height = canvasSize.h * dpr;
    canvas.style.width = `${canvasSize.w}px`;
    canvas.style.height = `${canvasSize.h}px`;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(dpr, dpr);
    redrawAll();
  }, [canvasSize]);

  // ── 重繪 ──────────────────────────────────────────────────────────────────
  const redrawAll = useCallback((previewShape?: ShapeItem) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvasSize.w || canvas.offsetWidth;
    const h = canvasSize.h || canvas.offsetHeight;
    ctx.clearRect(0, 0, w, h);
    drawBackground(ctx, w, h);

    const selId = selectedIdRef.current;

    for (const item of itemsRef.current) {
      const isSelected = item.id === selId;
      if (item.type === "pen") {
        drawCatmullRom(ctx, item.points, item.color, item.width, false);
      } else if (item.type === "eraser") {
        drawCatmullRom(ctx, item.points, "", item.width, true);
      } else if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) {
        drawShape(ctx, item as ShapeItem, isSelected);
        // 選取時畫控制點
        if (isSelected) {
          const s = item as ShapeItem;
          ctx.save();
          ctx.fillStyle = "#3b82f6";
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 1.5;
          [[s.x1, s.y1], [s.x2, s.y2], [(s.x1+s.x2)/2, (s.y1+s.y2)/2]].forEach(([cx, cy]) => {
            ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
            ctx.fill(); ctx.stroke();
          });
          ctx.restore();
        }
      } else if (item.type === "text") {
        drawTextItem(ctx, item as TextItem);
      } else if (item.type === "image") {
        drawImageItem(ctx, item as ImageItem, imgCacheRef.current);
      }
    }

    if (currentStrokeRef.current) {
      const s = currentStrokeRef.current;
      if (s.type === "pen") drawCatmullRom(ctx, s.points, s.color, s.width, false);
      else if (s.type === "eraser") drawCatmullRom(ctx, s.points, "", s.width, true);
    }
    if (previewShape) drawShape(ctx, previewShape);
  }, [canvasSize]);

  // ── Pointer 事件 ──────────────────────────────────────────────────────────
  const getPos = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, pressure: e.pressure > 0 ? e.pressure : 0.5 };
  };

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    // 只接受 pen 或 mouse，touch 由 touchAction:none 阻擋滾動但仍需處理
    if (e.pointerType === "touch" && tool !== "select") return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const pos = getPos(e);
    setShowSymbolPanel(false);
    setShowEraserSizes(false);

    // ── 選取工具 ──
    if (tool === "select") {
      // 先找圖片
      const imgs = [...imageItemsRef.current].reverse();
      for (const img of imgs) {
        if (pos.x >= img.x && pos.x <= img.x + img.w && pos.y >= img.y && pos.y <= img.y + img.h) {
          setSelectedId(img.id);
          selectedIdRef.current = img.id;
          dragSelectRef.current = { id: img.id, offX: pos.x - img.x, offY: pos.y - img.y };
          isDrawingRef.current = true;
          redrawAll();
          return;
        }
      }
      // 再找形狀（從最後畫的開始）
      const shapes = [...itemsRef.current].reverse();
      for (const item of shapes) {
        if (["line","rect","circle","ellipse","arrow","arrow2"].includes(item.type)) {
          const s = item as ShapeItem;
          if (hitTestShape(s, pos.x, pos.y)) {
            setSelectedId(s.id);
            selectedIdRef.current = s.id;
            dragSelectRef.current = { id: s.id, offX: pos.x, offY: pos.y };
            isDrawingRef.current = true;
            redrawAll();
            return;
          }
        }
      }
      // 點空白處取消選取
      setSelectedId(null);
      selectedIdRef.current = null;
      redrawAll();
      return;
    }

    // ── 非選取工具：清除選取 ──
    setSelectedId(null);
    selectedIdRef.current = null;
    setEditingTextId(null);

    if (tool === "text") {
      const newItem: TextItem = {
        id: `t-${Date.now()}`,
        type: "text",
        x: pos.x, y: pos.y, text: "", color, fontSize,
      };
      const updated = [...textItemsRef.current, newItem];
      textItemsRef.current = updated;
      setTextItems(updated);
      setEditingTextId(newItem.id);
      setHasContent(true);
      return;
    }

    if (tool === "symbol") return;

    if (tool === "pen" || tool === "eraser") {
      isDrawingRef.current = true;
      redoRef.current = [];
      currentStrokeRef.current = tool === "pen"
        ? { id: `s-${Date.now()}`, type: "pen", points: [pos], color, width }
        : { id: `e-${Date.now()}`, type: "eraser", points: [pos], width: eraserSize };
      return;
    }

    if (["line","rect","circle","ellipse","arrow","arrow2"].includes(tool)) {
      isDrawingRef.current = true;
      redoRef.current = [];
      shapeStartRef.current = { x: pos.x, y: pos.y };
      currentShapeRef.current = {
        id: `sh-${Date.now()}`,
        type: tool as ShapeItem["type"],
        x1: pos.x, y1: pos.y, x2: pos.x, y2: pos.y,
        color, width,
      };
    }
  }, [tool, color, width, eraserSize, fontSize, redrawAll]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && tool !== "select") return;
    const pos = getPos(e);

    if (tool === "eraser") {
      setEraserPos({ x: pos.x, y: pos.y });
    } else {
      setEraserPos(null);
    }

    if (!isDrawingRef.current) return;
    e.preventDefault();

    // ── 選取工具拖曳 ──
    if (tool === "select" && dragSelectRef.current) {
      const { id, offX, offY } = dragSelectRef.current;
      // 圖片移動
      const imgIdx = imageItemsRef.current.findIndex(i => i.id === id);
      if (imgIdx >= 0) {
        const newX = pos.x - offX, newY = pos.y - offY;
        const updated = imageItemsRef.current.map(i => i.id === id ? { ...i, x: newX, y: newY } : i);
        imageItemsRef.current = updated;
        setImageItems([...updated]);
        itemsRef.current = itemsRef.current.map(i => i.type === "image" && i.id === id ? { ...i, x: newX, y: newY } : i);
        redrawAll();
        return;
      }
      // 形狀移動
      const shapeIdx = itemsRef.current.findIndex(i => i.id === id);
      if (shapeIdx >= 0) {
        const s = itemsRef.current[shapeIdx] as ShapeItem;
        const dx = pos.x - offX, dy = pos.y - offY;
        const updated = itemsRef.current.map(i => {
          if (i.id !== id) return i;
          const sh = i as ShapeItem;
          return { ...sh, x1: sh.x1 + dx, y1: sh.y1 + dy, x2: sh.x2 + dx, y2: sh.y2 + dy };
        });
        itemsRef.current = updated;
        dragSelectRef.current = { id, offX: pos.x, offY: pos.y };
        redrawAll();
        return;
      }
      return;
    }

    if (tool === "pen" || tool === "eraser") {
      if (!currentStrokeRef.current) return;
      const events = e.nativeEvent.getCoalescedEvents
        ? e.nativeEvent.getCoalescedEvents() : [e.nativeEvent];
      const r = canvasRef.current!.getBoundingClientRect();
      for (const ev of events) {
        currentStrokeRef.current.points.push({
          x: ev.clientX - r.left, y: ev.clientY - r.top,
          pressure: ev.pressure > 0 ? ev.pressure : 0.5,
        });
      }
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const s = currentStrokeRef.current;
      const pts = s.points;
      if (pts.length >= 4) {
        drawCatmullRom(ctx, pts.slice(-4), s.type === "pen" ? (s as Stroke).color : "", s.width, s.type === "eraser");
      } else if (pts.length >= 2) {
        drawCatmullRom(ctx, pts, s.type === "pen" ? (s as Stroke).color : "", s.width, s.type === "eraser");
      }
      return;
    }

    if (currentShapeRef.current && shapeStartRef.current) {
      currentShapeRef.current = { ...currentShapeRef.current, x2: pos.x, y2: pos.y };
      redrawAll(currentShapeRef.current);
    }
  }, [tool, redrawAll]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch" && tool !== "select") return;
    if (!isDrawingRef.current) return;
    e.preventDefault();
    isDrawingRef.current = false;
    dragSelectRef.current = null;

    if (tool === "pen" || tool === "eraser") {
      const s = currentStrokeRef.current;
      if (s && s.points.length >= 2) {
        itemsRef.current = [...itemsRef.current, s];
        setHasContent(true);
      }
      currentStrokeRef.current = null;
      redrawAll();
      return;
    }

    if (currentShapeRef.current) {
      const shape = currentShapeRef.current;
      const dx = Math.abs(shape.x2 - shape.x1), dy = Math.abs(shape.y2 - shape.y1);
      if (dx > 3 || dy > 3) {
        itemsRef.current = [...itemsRef.current, shape];
        setHasContent(true);
      }
      currentShapeRef.current = null;
      shapeStartRef.current = null;
      redrawAll();
    }
  }, [tool, redrawAll]);

  const onPointerLeave = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    setEraserPos(null);
    onPointerUp(e);
  }, [onPointerUp]);

  // ── 鍵盤刪除選取物件 ──────────────────────────────────────────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        const id = selectedIdRef.current;
        if (!id) return;
        // 刪除圖片
        const imgUpdated = imageItemsRef.current.filter(i => i.id !== id);
        if (imgUpdated.length !== imageItemsRef.current.length) {
          imageItemsRef.current = imgUpdated;
          setImageItems([...imgUpdated]);
          imgCacheRef.current.delete(id);
        }
        // 刪除形狀/筆畫
        itemsRef.current = itemsRef.current.filter(i => i.id !== id);
        setSelectedId(null);
        selectedIdRef.current = null;
        setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
        redrawAll();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [redrawAll]);

  // ── 插入符號 ──────────────────────────────────────────────────────────────
  const insertSymbol = (sym: string) => {
    if (editingTextId) {
      const updated = textItemsRef.current.map(t =>
        t.id === editingTextId ? { ...t, text: t.text + sym } : t
      );
      textItemsRef.current = updated;
      setTextItems(updated);
    } else {
      const w = canvasSize.w || 400;
      const h = canvasSize.h || 300;
      const newItem: TextItem = {
        id: `t-${Date.now()}`,
        type: "text",
        x: w / 2 - 20, y: h / 2,
        text: sym, color, fontSize,
      };
      const updated = [...textItemsRef.current, newItem];
      textItemsRef.current = updated;
      setTextItems(updated);
      setEditingTextId(newItem.id);
      setHasContent(true);
    }
  };

  // ── 匯入圖片 ──────────────────────────────────────────────────────────────
  const handleImageImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const maxW = (canvasSize.w || 800) * 0.6;
        const maxH = (canvasSize.h || 600) * 0.6;
        let w = img.naturalWidth, h = img.naturalHeight;
        if (w > maxW) { h = h * maxW / w; w = maxW; }
        if (h > maxH) { w = w * maxH / h; h = maxH; }
        const id = `img-${Date.now()}`;
        imgCacheRef.current.set(id, img);
        const newItem: ImageItem = {
          id, type: "image",
          x: ((canvasSize.w || 800) - w) / 2,
          y: ((canvasSize.h || 600) - h) / 2,
          w, h, src,
        };
        const updated = [...imageItemsRef.current, newItem];
        imageItemsRef.current = updated;
        setImageItems(updated);
        itemsRef.current = [...itemsRef.current, newItem];
        setHasContent(true);
        redrawAll();
        setSelectedId(id);
        selectedIdRef.current = id;
        setTool("select");
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // ── 圖片拖曳（選取工具以外的舊有邏輯，保留給 DOM overlay）──────────────
  const onImgPointerDown = (e: React.PointerEvent<HTMLDivElement>, id: string, isResize = false) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const item = imageItemsRef.current.find(i => i.id === id);
    if (!item) return;
    if (isResize) {
      resizeImgRef.current = { id, startX: e.clientX, startY: e.clientY, startW: item.w, startH: item.h };
    } else {
      dragImgRef.current = { id, offX: e.clientX - item.x, offY: e.clientY - item.y };
    }
    setSelectedId(id);
    selectedIdRef.current = id;
  };

  const onImgPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragImgRef.current) {
      const { id, offX, offY } = dragImgRef.current;
      const newX = e.clientX - offX, newY = e.clientY - offY;
      const updated = imageItemsRef.current.map(i => i.id === id ? { ...i, x: newX, y: newY } : i);
      imageItemsRef.current = updated;
      setImageItems([...updated]);
      itemsRef.current = itemsRef.current.map(i => i.type === "image" && i.id === id ? { ...i, x: newX, y: newY } : i);
      redrawAll();
    }
    if (resizeImgRef.current) {
      const { id, startX, startY, startW, startH } = resizeImgRef.current;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      const newW = Math.max(40, startW + dx), newH = Math.max(30, startH + dy);
      const updated = imageItemsRef.current.map(i => i.id === id ? { ...i, w: newW, h: newH } : i);
      imageItemsRef.current = updated;
      setImageItems([...updated]);
      itemsRef.current = itemsRef.current.map(i => i.type === "image" && i.id === id ? { ...i, w: newW, h: newH } : i);
      redrawAll();
    }
  };

  const onImgPointerUp = () => { dragImgRef.current = null; resizeImgRef.current = null; };

  // ── 文字方塊拖曳 ──────────────────────────────────────────────────────────
  const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
  const textDragOffRef = useRef({ x: 0, y: 0 });

  const onTextPointerDown = (e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (editingTextId === id) return;
    e.stopPropagation(); e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDraggingTextId(id);
    const t = textItemsRef.current.find(x => x.id === id);
    if (t) textDragOffRef.current = { x: e.clientX - t.x, y: e.clientY - t.y };
  };

  const onTextPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingTextId) return;
    const newX = e.clientX - textDragOffRef.current.x;
    const newY = e.clientY - textDragOffRef.current.y;
    const updated = textItemsRef.current.map(t => t.id === draggingTextId ? { ...t, x: newX, y: newY } : t);
    textItemsRef.current = updated;
    setTextItems([...updated]);
  };

  const onTextPointerUp = () => setDraggingTextId(null);

  const updateTextContent = (id: string, text: string) => {
    const updated = textItemsRef.current.map(t => t.id === id ? { ...t, text } : t);
    textItemsRef.current = updated;
    setTextItems(updated);
    setHasContent(true);
  };

  const deleteTextItem = (id: string) => {
    const updated = textItemsRef.current.filter(t => t.id !== id);
    textItemsRef.current = updated;
    setTextItems(updated);
    setEditingTextId(null);
    setHasContent(itemsRef.current.length > 0 || updated.length > 0 || imageItemsRef.current.length > 0);
  };

  // ── 刪除選取的形狀/圖片 ───────────────────────────────────────────────────
  const deleteSelected = () => {
    const id = selectedId;
    if (!id) return;
    const imgUpdated = imageItemsRef.current.filter(i => i.id !== id);
    if (imgUpdated.length !== imageItemsRef.current.length) {
      imageItemsRef.current = imgUpdated;
      setImageItems([...imgUpdated]);
      imgCacheRef.current.delete(id);
    }
    itemsRef.current = itemsRef.current.filter(i => i.id !== id);
    setSelectedId(null);
    selectedIdRef.current = null;
    setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
    redrawAll();
  };

  // ── 復原 / 重做 / 清除 ───────────────────────────────────────────────────
  const handleUndo = () => {
    if (itemsRef.current.length > 0) {
      const last = itemsRef.current[itemsRef.current.length - 1];
      redoRef.current = [...redoRef.current, last];
      itemsRef.current = itemsRef.current.slice(0, -1);
      if (last.type === "text") {
        const updated = textItemsRef.current.filter(t => t.id !== (last as TextItem).id);
        textItemsRef.current = updated; setTextItems(updated);
      } else if (last.type === "image") {
        const updated = imageItemsRef.current.filter(i => i.id !== (last as ImageItem).id);
        imageItemsRef.current = updated; setImageItems(updated);
      }
      setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || imageItemsRef.current.length > 0);
      redrawAll();
    } else if (textItemsRef.current.length > 0) {
      const updated = textItemsRef.current.slice(0, -1);
      textItemsRef.current = updated; setTextItems(updated);
      setHasContent(updated.length > 0);
    }
  };

  const handleRedo = () => {
    if (redoRef.current.length === 0) return;
    const item = redoRef.current[redoRef.current.length - 1];
    redoRef.current = redoRef.current.slice(0, -1);
    itemsRef.current = [...itemsRef.current, item];
    if (item.type === "text") {
      const updated = [...textItemsRef.current, item as TextItem];
      textItemsRef.current = updated; setTextItems(updated);
    } else if (item.type === "image") {
      const updated = [...imageItemsRef.current, item as ImageItem];
      imageItemsRef.current = updated; setImageItems(updated);
    }
    setHasContent(true);
    redrawAll();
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

  // ── 送出 ──────────────────────────────────────────────────────────────────
  const handleSubmit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      for (const t of textItemsRef.current) drawTextItem(ctx, t);
    }
    onSubmit(canvas.toDataURL("image/png"));
  };

  // ── 工具按鈕配置 ──────────────────────────────────────────────────────────
  const toolGroups = [
    {
      label: "操作",
      tools: [
        { id: "select" as ToolType, icon: <MousePointer2 className="w-3.5 h-3.5" />, label: "選取" },
      ]
    },
    {
      label: "繪圖",
      tools: [
        { id: "pen" as ToolType, icon: <Pen className="w-3.5 h-3.5" />, label: "筆" },
        { id: "eraser" as ToolType, icon: <Eraser className="w-3.5 h-3.5" />, label: "橡皮" },
      ]
    },
    {
      label: "形狀",
      tools: [
        { id: "line" as ToolType, icon: <Minus className="w-3.5 h-3.5" />, label: "直線" },
        { id: "rect" as ToolType, icon: <Square className="w-3.5 h-3.5" />, label: "矩形" },
        { id: "circle" as ToolType, icon: <Circle className="w-3.5 h-3.5" />, label: "圓" },
        { id: "ellipse" as ToolType, icon: <span className="text-xs font-bold">⬭</span>, label: "橢圓" },
      ]
    },
    {
      label: "箭頭",
      tools: [
        { id: "arrow" as ToolType, icon: <ArrowRight className="w-3.5 h-3.5" />, label: "→" },
        { id: "arrow2" as ToolType, icon: <span className="text-xs font-bold">↔</span>, label: "↔" },
      ]
    },
    {
      label: "其他",
      tools: [
        { id: "text" as ToolType, icon: <Type className="w-3.5 h-3.5" />, label: "文字" },
        { id: "symbol" as ToolType, icon: <Sigma className="w-3.5 h-3.5" />, label: "符號" },
        { id: "image" as ToolType, icon: <ImageIcon className="w-3.5 h-3.5" />, label: "圖片" },
      ]
    },
  ];

  const getCursor = () => {
    if (tool === "select") return "default";
    if (tool === "eraser") return "none";
    if (tool === "text") return "text";
    if (tool === "symbol" || tool === "image") return "default";
    return "crosshair";
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-900"
      style={{
        touchAction: "none",
        userSelect: "none",
        WebkitUserSelect: "none",
        // @ts-ignore
        WebkitTouchCallout: "none",
      }}
      onPointerMove={e => { onImgPointerMove(e as any); onTextPointerMove(e as any); }}
      onPointerUp={() => { onImgPointerUp(); onTextPointerUp(); }}
      onContextMenu={e => e.preventDefault()}
    >
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageImport} />

      {/* ── 頂部：題目列 ──────────────────────────────────────────────── */}
      {!noteMode && questionText && (
        <div className="shrink-0 border-b bg-amber-50 dark:bg-amber-950/30">
          <button
            className="w-full flex items-center gap-2 px-4 py-2 text-left"
            onClick={() => setQuestionCollapsed(v => !v)}
          >
            <span className="text-xs font-semibold text-amber-700 shrink-0">題目</span>
            <span
              className={`flex-1 text-xs text-amber-800 leading-relaxed ${questionCollapsed ? "line-clamp-1" : "line-clamp-4"}`}
              dangerouslySetInnerHTML={{ __html: questionText }}
            />
            {questionCollapsed
              ? <ChevronDown className="w-4 h-4 text-amber-500 shrink-0" />
              : <ChevronUp className="w-4 h-4 text-amber-500 shrink-0" />}
          </button>
        </div>
      )}

      {/* ── 中間：畫布 ──────────────────────────────────────────────── */}
      <div ref={containerRef} className="flex-1 relative overflow-hidden" style={{ touchAction: "none" }}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0"
          style={{ touchAction: "none", cursor: getCursor() }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerLeave}
          onPointerCancel={onPointerLeave}
          onContextMenu={e => e.preventDefault()}
        />

        {/* 橡皮擦游標圓圈 */}
        {tool === "eraser" && eraserPos && (
          <div
            className="absolute pointer-events-none border-2 border-gray-500 rounded-full"
            style={{
              left: eraserPos.x - eraserSize / 2,
              top: eraserPos.y - eraserSize / 2,
              width: eraserSize, height: eraserSize,
              background: "rgba(200,200,200,0.3)",
            }}
          />
        )}

        {/* 選取工具：選取的圖片顯示 DOM overlay */}
        {tool === "select" && imageItems.map(img => img.id === selectedId && (
          <div
            key={img.id}
            className="absolute border-2 border-blue-500 pointer-events-none"
            style={{ left: img.x, top: img.y, width: img.w, height: img.h, zIndex: 11 }}
          >
            <button
              className="absolute -top-3 -right-3 w-6 h-6 bg-red-500 text-white rounded-full text-xs flex items-center justify-center pointer-events-auto"
              onPointerDown={e => { e.stopPropagation(); deleteSelected(); }}
            >×</button>
          </div>
        ))}

        {/* 非選取工具：圖片可直接拖曳 */}
        {tool !== "select" && imageItems.map(img => (
          <div
            key={img.id}
            className="absolute"
            style={{ left: img.x, top: img.y, width: img.w, height: img.h, zIndex: 11, cursor: "move" }}
            onPointerDown={e => onImgPointerDown(e, img.id)}
          >
            {selectedId === img.id && (
              <>
                <div className="absolute inset-0 border-2 border-blue-500 pointer-events-none" />
                <div
                  className="absolute bottom-0 right-0 w-4 h-4 bg-blue-500 cursor-se-resize"
                  onPointerDown={e => { e.stopPropagation(); onImgPointerDown(e, img.id, true); }}
                />
                <button
                  className="absolute -top-3 -right-3 w-6 h-6 bg-red-500 text-white rounded-full text-xs flex items-center justify-center"
                  onPointerDown={e => {
                    e.stopPropagation();
                    const updated = imageItemsRef.current.filter(i => i.id !== img.id);
                    imageItemsRef.current = updated; setImageItems(updated);
                    itemsRef.current = itemsRef.current.filter(i => !(i.type === "image" && (i as ImageItem).id === img.id));
                    imgCacheRef.current.delete(img.id);
                    setSelectedId(null); selectedIdRef.current = null;
                    setHasContent(itemsRef.current.length > 0 || textItemsRef.current.length > 0 || updated.length > 0);
                    redrawAll();
                  }}
                >×</button>
              </>
            )}
          </div>
        ))}

        {/* 文字方塊 overlay */}
        {textItems.map(tb => (
          <div
            key={tb.id}
            className="absolute"
            style={{
              left: tb.x, top: tb.y, zIndex: 10,
              cursor: editingTextId === tb.id ? "text" : "move",
              userSelect: "none", WebkitUserSelect: "none",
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
                  style={{ fontSize: tb.fontSize, color: tb.color, fontFamily: '"Noto Sans TC", sans-serif', lineHeight: 1.4 }}
                  placeholder="輸入文字..."
                />
                <button
                  className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center"
                  onPointerDown={e => { e.stopPropagation(); deleteTextItem(tb.id); }}
                >×</button>
              </div>
            ) : (
              <div
                className="px-1 border border-dashed border-gray-300 hover:border-blue-400 rounded whitespace-pre-wrap"
                style={{ fontSize: tb.fontSize, color: tb.color, fontFamily: '"Noto Sans TC", sans-serif', lineHeight: 1.4, background: "rgba(255,255,255,0.7)", minWidth: 30, minHeight: 20 }}
              >
                {tb.text || <span className="text-gray-300 text-sm">A</span>}
              </div>
            )}
          </div>
        ))}

        {/* 數學符號面板 */}
        {showSymbolPanel && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-white dark:bg-zinc-800 border rounded-xl shadow-xl p-3 z-20 w-[420px] max-w-[95vw]">
            <div className="text-xs font-semibold text-gray-500 mb-2">數學符號（點擊插入）</div>
            <div className="grid grid-cols-10 gap-1">
              {MATH_SYMBOLS.map(sym => (
                <button
                  key={sym}
                  onClick={() => insertSymbol(sym)}
                  className="h-8 text-sm hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded border border-gray-200 dark:border-gray-600 font-mono"
                  title={sym}
                >{sym}</button>
              ))}
            </div>
            <button className="mt-2 text-xs text-gray-400 hover:text-gray-600" onClick={() => setShowSymbolPanel(false)}>關閉</button>
          </div>
        )}

        {/* 選取工具提示：選取後顯示刪除按鈕 */}
        {tool === "select" && selectedId && !imageItems.find(i => i.id === selectedId) && (
          <div
            className="absolute top-2 right-2 z-20"
          >
            <button
              className="flex items-center gap-1 px-3 py-1.5 bg-red-500 text-white rounded-lg text-xs shadow-lg"
              onClick={deleteSelected}
            >
              <Trash2 className="w-3 h-3" />刪除
            </button>
          </div>
        )}

        {!hasContent && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center">
              <Pen className="w-10 h-10 mx-auto mb-2 text-gray-200" />
              <p className="text-sm text-gray-300 select-none">在此手寫・繪圖・打字</p>
              <p className="text-xs text-gray-200 mt-1 select-none">支援 Apple Pencil・形狀・箭頭・數學符號・匯入圖片</p>
            </div>
          </div>
        )}
      </div>

      {/* ── 底部工具列 ──────────────────────────────────────────────── */}
      <div
        className="shrink-0 border-t bg-white dark:bg-zinc-900 px-2 py-1.5"
        style={{ paddingBottom: "max(6px, env(safe-area-inset-bottom))" }}
      >
        {/* 第一行：工具群組 */}
        <div className="flex items-center gap-1 flex-wrap mb-1.5">
          {toolGroups.map(group => (
            <div key={group.label} className="flex items-center border rounded-lg overflow-hidden">
              {group.tools.map((t, i) => (
                <div key={t.id} className="flex">
                  {i > 0 && <div className="w-px bg-border" />}
                  <button
                    onClick={() => {
                      if (t.id === "image") { fileInputRef.current?.click(); return; }
                      if (t.id === "symbol") { setShowSymbolPanel(v => !v); setTool("symbol"); return; }
                      if (t.id === "eraser") { setShowEraserSizes(v => !v); }
                      setTool(t.id);
                      setShowSymbolPanel(false);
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
          ))}

          <div className="flex-1" />

          {/* 復原 / 重做 / 清除 */}
          <button onClick={handleUndo} disabled={!hasContent} className="p-1.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground" title="復原">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button onClick={handleRedo} disabled={redoRef.current.length === 0} className="p-1.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground" title="重做">
            <Redo2 className="w-4 h-4" />
          </button>
          <button onClick={handleClear} disabled={!hasContent} className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30 text-red-500" title="清除全部">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* 第二行：顏色 + 線寬 + 字體大小 */}
        <div className="flex items-center gap-2 flex-wrap mb-1.5">
          <div className="flex items-center gap-1">
            {COLORS.map(c => (
              <button
                key={c.value}
                onClick={() => setColor(c.value)}
                title={c.label}
                className={`w-5 h-5 rounded-full border-2 transition-all ${color === c.value ? "border-gray-800 dark:border-white scale-125" : "border-transparent"}`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          {(tool === "pen" || ["line","rect","circle","ellipse","arrow","arrow2"].includes(tool)) && (
            <div className="flex items-center gap-1">
              {WIDTHS.map(w => (
                <button
                  key={w}
                  onClick={() => setWidth(w)}
                  className={`flex items-center justify-center w-6 h-6 rounded transition-colors ${width === w ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"}`}
                  title={`線寬 ${w}`}
                >
                  <div className="rounded-full bg-foreground" style={{ width: Math.min(w * 2 + 1, 14), height: Math.min(w * 2 + 1, 14) }} />
                </button>
              ))}
            </div>
          )}

          {tool === "text" && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">字體:</span>
              {[14, 18, 24, 32].map(s => (
                <button
                  key={s}
                  onClick={() => setFontSize(s)}
                  className={`px-1.5 py-0.5 text-xs rounded transition-colors ${fontSize === s ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"}`}
                >{s}</button>
              ))}
            </div>
          )}

          {tool === "eraser" && (
            <div className="flex items-center gap-1">
              <span className="text-xs text-muted-foreground">橡皮大小: {eraserSize}px</span>
              <input
                type="range" min={5} max={80} value={eraserSize}
                onChange={e => setEraserSize(Number(e.target.value))}
                className="w-24 h-2 accent-primary"
              />
            </div>
          )}
        </div>

        {/* 第三行：取消 + 送出 */}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={onCancel}>
            <X className="w-4 h-4 mr-1" />取消
          </Button>
          <Button
            size="sm"
            className="flex-2 bg-orange-500 hover:bg-orange-600 text-white px-6"
            onClick={handleSubmit}
            disabled={!hasContent}
          >
            <Check className="w-4 h-4 mr-1" />
            {submitLabel ?? (noteMode ? "儲存筆記" : "完成並送出 AI 批改")}
          </Button>
        </div>
      </div>
    </div>
  );
}
