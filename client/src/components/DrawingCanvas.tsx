/**
 * DrawingCanvas — 全螢幕手寫繪圖板
 * 設計原則：
 * - 全螢幕蓋板（fixed inset-0 z-50），最大化書寫空間
 * - 頂部：題目摘要（可折疊）
 * - 底部：工具列（筆/橡皮、顏色、線寬、復原、清除）+ 送出按鈕
 * - 棕櫚拒絕：只接受 Apple Pencil (pointerType="pen") 和滑鼠，忽略手掌觸碰
 * - 壓感：Apple Pencil pressure → 動態線寬
 * - 橫線背景：像筆記本，幫助對齊
 */
import { useRef, useState, useEffect, useCallback, useLayoutEffect } from "react";
import { Pen, Eraser, Trash2, RotateCcw, Check, X, ChevronDown, ChevronUp, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";

interface DrawingCanvasProps {
  /** 題目文字（顯示在頂部摘要列） */
  questionText?: string;
  /** 完成後回傳 base64 PNG，並關閉 */
  onSubmit: (imageDataUrl: string) => void;
  /** 取消/關閉 */
  onCancel: () => void;
}

const COLORS = [
  { value: "#1a1a1a", label: "黑" },
  { value: "#1d4ed8", label: "藍" },
  { value: "#dc2626", label: "紅" },
  { value: "#16a34a", label: "綠" },
  { value: "#9333ea", label: "紫" },
];

const WIDTHS = [1, 2, 4, 7];

type Point = { x: number; y: number; pressure: number };
type Stroke = { points: Point[]; color: string; width: number; isEraser: boolean };

export default function DrawingCanvas({ questionText, onSubmit, onCancel }: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redoStack, setRedoStack] = useState<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [color, setColor] = useState("#1a1a1a");
  const [width, setWidth] = useState(2);
  const [questionCollapsed, setQuestionCollapsed] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

  // ── 畫布尺寸初始化 ──────────────────────────────────────────
  useLayoutEffect(() => {
    const updateSize = () => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      setCanvasSize({ w: rect.width, h: rect.height });
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, [questionCollapsed]);

  // ── 設定 canvas 實際像素尺寸（DPR 適配）──────────────────────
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
    redrawAll(strokes, null);
  }, [canvasSize]);

  // ── 重繪所有筆畫 ──────────────────────────────────────────────
  const redrawAll = useCallback((allStrokes: Stroke[], active: Stroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvasSize.w || canvas.offsetWidth;
    const h = canvasSize.h || canvas.offsetHeight;

    ctx.clearRect(0, 0, w, h);

    // 白色背景
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    // 橫線背景（筆記本風格）
    ctx.strokeStyle = "#e5e7eb";
    ctx.lineWidth = 0.5;
    for (let y = 36; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // 左側紅色邊線（像筆記本）
    ctx.strokeStyle = "#fca5a5";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(48, 0);
    ctx.lineTo(48, h);
    ctx.stroke();

    const drawStroke = (stroke: Stroke) => {
      if (stroke.points.length < 2) return;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (stroke.isEraser) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "rgba(0,0,0,1)";
        ctx.lineWidth = stroke.width * 5;
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length; i++) {
          const p0 = stroke.points[i - 1];
          const p1 = stroke.points[i];
          ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
        }
        ctx.stroke();
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = stroke.color;
        // 逐段繪製，支援壓感動態線寬
        for (let i = 1; i < stroke.points.length; i++) {
          const p0 = stroke.points[i - 1];
          const p1 = stroke.points[i];
          const pressure = p1.pressure > 0 ? p1.pressure : 0.5;
          ctx.lineWidth = stroke.width * (0.4 + pressure * 1.2);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.quadraticCurveTo(p0.x, p0.y, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    allStrokes.forEach(drawStroke);
    if (active) drawStroke(active);
  }, [canvasSize]);

  // strokes 變化時重繪
  useEffect(() => {
    redrawAll(strokes, currentStrokeRef.current);
  }, [strokes, redrawAll]);

  // ── Pointer 事件（棕櫚拒絕）────────────────────────────────────
  const getPos = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      pressure: e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // 棕櫚拒絕：只接受 pen（Apple Pencil）和 mouse，忽略 touch（手掌/手指）
    if (e.pointerType === "touch") return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pos = getPos(e);
    const stroke: Stroke = {
      points: [pos],
      color,
      width,
      isEraser: tool === "eraser",
    };
    currentStrokeRef.current = stroke;
    setRedoStack([]); // 新筆畫清空 redo
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    if (e.pointerType === "touch") return;
    e.preventDefault();
    const pos = getPos(e);
    currentStrokeRef.current = {
      ...currentStrokeRef.current,
      points: [...currentStrokeRef.current.points, pos],
    };
    redrawAll(strokes, currentStrokeRef.current);
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    if (e.pointerType === "touch") return;
    e.preventDefault();
    isDrawingRef.current = false;
    const finished = currentStrokeRef.current;
    if (finished && finished.points.length > 1) {
      setStrokes(prev => [...prev, finished]);
    }
    currentStrokeRef.current = null;
  };

  // ── 工具操作 ────────────────────────────────────────────────────
  const handleUndo = () => {
    if (strokes.length === 0) return;
    const last = strokes[strokes.length - 1];
    setStrokes(prev => prev.slice(0, -1));
    setRedoStack(prev => [...prev, last]);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const last = redoStack[redoStack.length - 1];
    setRedoStack(prev => prev.slice(0, -1));
    setStrokes(prev => [...prev, last]);
  };

  const handleClear = () => {
    setStrokes([]);
    setRedoStack([]);
    currentStrokeRef.current = null;
    redrawAll([], null);
  };

  const handleSubmit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    redrawAll(strokes, null);
    const dataUrl = canvas.toDataURL("image/png");
    onSubmit(dataUrl);
  };

  const isEmpty = strokes.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-zinc-900" style={{ touchAction: "none" }}>
      {/* ── 頂部：題目摘要列 ─────────────────────────────────────── */}
      <div className="shrink-0 border-b bg-amber-50 dark:bg-amber-950/30">
        <button
          className="w-full flex items-center gap-2 px-4 py-2.5 text-left"
          onClick={() => setQuestionCollapsed(v => !v)}
        >
          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0">題目</span>
          <span
            className={`flex-1 text-xs text-amber-800 dark:text-amber-300 leading-relaxed line-clamp-${questionCollapsed ? "1" : "3"}`}
            dangerouslySetInnerHTML={{ __html: questionText ?? "" }}
          />
          {questionCollapsed
            ? <ChevronDown className="w-4 h-4 text-amber-500 shrink-0" />
            : <ChevronUp className="w-4 h-4 text-amber-500 shrink-0" />
          }
        </button>
      </div>

      {/* ── 中間：畫布區域（佔滿剩餘空間）──────────────────────────── */}
      <div
        ref={containerRef}
        className="flex-1 relative overflow-hidden"
        style={{ touchAction: "none" }}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 cursor-crosshair"
          style={{ touchAction: "none" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        {isEmpty && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="text-center">
              <Pen className="w-10 h-10 mx-auto mb-2 text-gray-200" />
              <p className="text-sm text-gray-300 select-none">在此手寫作答</p>
              <p className="text-xs text-gray-200 mt-1 select-none">支援 Apple Pencil（手掌放在螢幕上不會誤觸）</p>
            </div>
          </div>
        )}
      </div>

      {/* ── 底部：工具列 ─────────────────────────────────────────── */}
      <div
        className="shrink-0 border-t bg-white dark:bg-zinc-900 px-3 py-2 space-y-2"
        style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom))" }}
      >
        {/* 第一行：工具 + 顏色 + 線寬 + 復原/清除 */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* 筆 / 橡皮擦 */}
          <div className="flex items-center border rounded-lg overflow-hidden">
            <button
              onClick={() => setTool("pen")}
              className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium transition-colors ${tool === "pen" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Pen className="w-3.5 h-3.5" />筆
            </button>
            <div className="w-px bg-border" />
            <button
              onClick={() => setTool("eraser")}
              className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium transition-colors ${tool === "eraser" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              <Eraser className="w-3.5 h-3.5" />橡皮
            </button>
          </div>

          {/* 顏色選擇 */}
          <div className="flex items-center gap-1.5">
            {COLORS.map(c => (
              <button
                key={c.value}
                onClick={() => { setColor(c.value); setTool("pen"); }}
                title={c.label}
                className={`w-6 h-6 rounded-full border-2 transition-all ${color === c.value && tool === "pen" ? "border-gray-800 dark:border-white scale-125" : "border-transparent scale-100"}`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          {/* 線寬 */}
          <div className="flex items-center gap-1">
            {WIDTHS.map(w => (
              <button
                key={w}
                onClick={() => { setWidth(w); setTool("pen"); }}
                className={`flex items-center justify-center w-7 h-7 rounded transition-colors ${width === w && tool === "pen" ? "bg-primary/20 ring-1 ring-primary" : "hover:bg-muted"}`}
                title={`線寬 ${w}`}
              >
                <div
                  className="rounded-full bg-foreground"
                  style={{ width: Math.min(w * 2 + 2, 16), height: Math.min(w * 2 + 2, 16) }}
                />
              </button>
            ))}
          </div>

          <div className="flex-1" />

          {/* 復原 / 重做 / 清除 */}
          <button
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="p-1.5 rounded hover:bg-muted disabled:opacity-30 text-muted-foreground"
            title="復原"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            onClick={handleClear}
            disabled={isEmpty}
            className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-30 text-red-500"
            title="清除全部"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        {/* 第二行：取消 + 送出 */}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={onCancel}>
            <X className="w-4 h-4 mr-1" />取消
          </Button>
          <Button
            size="sm"
            className="flex-2 bg-orange-500 hover:bg-orange-600 text-white px-6"
            onClick={handleSubmit}
            disabled={isEmpty}
          >
            <Check className="w-4 h-4 mr-1" />完成並送出 AI 批改
          </Button>
        </div>
      </div>
    </div>
  );
}
