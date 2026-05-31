/**
 * ImageEditorModal - 全螢幕圖片裁切編輯器
 * 採用自製裁切框（四角把手），框永遠存在，點選框外不消失
 * 支援：旋轉、裁切、雙功能選擇（匯入手寫筆記 / 貼到AI問答）
 */
import { useState, useRef, useEffect, useCallback } from "react";
import { RotateCcw, RotateCw, NotebookPen, MessageSquare, X } from "lucide-react";

export type ScreenshotAction = "note" | "ask";

interface ImageEditorModalProps {
  src: string;
  onConfirm: (editedBase64: string, action?: ScreenshotAction) => void;
  onCancel: () => void;
  /** 是否顯示雙功能選擇（預設 false，向後相容） */
  showActionChoice?: boolean;
}

interface CropBox {
  x: number; // 0~1 relative to display image
  y: number;
  w: number;
  h: number;
}

const HANDLE_R = 14; // 四角控制點半徑 px（手機觸控友善）
const MIN_CROP = 0.05;
type DragMode = "move" | "nw" | "ne" | "sw" | "se" | null;

export default function ImageEditorModal({ src, onConfirm, onCancel, showActionChoice = false }: ImageEditorModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [displaySize, setDisplaySize] = useState({ w: 0, h: 0 });
  const [imgOffset, setImgOffset] = useState({ left: 0, top: 0 });
  const [crop, setCrop] = useState<CropBox>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });

  // 雙功能選擇：先產生 base64，再讓使用者選擇動作
  const [pendingBase64, setPendingBase64] = useState<string | null>(null);

  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropBox;
  } | null>(null);

  // 載入圖片
  useEffect(() => {
    if (!src) return;
    setImgLoaded(false);
    setRotation(0);
    setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
    setPendingBase64(null);
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = src;
  }, [src]);

  // 計算顯示尺寸
  const computeDisplaySize = useCallback(() => {
    const el = containerRef.current;
    const img = imgRef.current;
    if (!el || !img) return;
    const maxW = el.clientWidth - 8;
    const maxH = el.clientHeight - 8;
    const swapped = rotation % 180 !== 0;
    const srcW = swapped ? img.naturalHeight : img.naturalWidth;
    const srcH = swapped ? img.naturalWidth : img.naturalHeight;
    const scale = Math.min(maxW / srcW, maxH / srcH, 1);
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    setDisplaySize({ w, h });
    setImgOffset({
      left: Math.round((el.clientWidth - w) / 2),
      top: Math.round((el.clientHeight - h) / 2),
    });
  }, [rotation]);

  useEffect(() => {
    if (imgLoaded) setTimeout(computeDisplaySize, 50);
  }, [imgLoaded, computeDisplaySize]);

  useEffect(() => {
    window.addEventListener("resize", computeDisplaySize);
    return () => window.removeEventListener("resize", computeDisplaySize);
  }, [computeDisplaySize]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (imgLoaded) computeDisplaySize(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [imgLoaded, computeDisplaySize]);

  // 取得相對於圖片的座標（比例）
  const getPropPos = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el || !displaySize.w) return null;
    const rect = el.getBoundingClientRect();
    const x = (clientX - rect.left - imgOffset.left) / displaySize.w;
    const y = (clientY - rect.top - imgOffset.top) / displaySize.h;
    return { x, y };
  }, [displaySize, imgOffset]);

  const getHitMode = useCallback((px: number, py: number): DragMode => {
    const { x, y, w, h } = crop;
    const hr = HANDLE_R / displaySize.w;
    const hry = HANDLE_R / displaySize.h;
    if (Math.abs(px - x) < hr * 2 && Math.abs(py - y) < hry * 2) return "nw";
    if (Math.abs(px - (x + w)) < hr * 2 && Math.abs(py - y) < hry * 2) return "ne";
    if (Math.abs(px - x) < hr * 2 && Math.abs(py - (y + h)) < hry * 2) return "sw";
    if (Math.abs(px - (x + w)) < hr * 2 && Math.abs(py - (y + h)) < hry * 2) return "se";
    if (px > x && px < x + w && py > y && py < y + h) return "move";
    return null;
  }, [crop, displaySize]);

  const handlePointerDown = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const pos = getPropPos(clientX, clientY);
    if (!pos) return;
    const mode = getHitMode(pos.x, pos.y);
    if (!mode) return; // 點選框外：不做事，框保持不變
    dragRef.current = { mode, startX: pos.x, startY: pos.y, startCrop: { ...crop } };
  }, [getPropPos, getHitMode, crop]);

  const handlePointerMove = useCallback((e: MouseEvent | TouchEvent) => {
    if (!dragRef.current) return;
    e.preventDefault();
    const clientX = "touches" in e ? (e as TouchEvent).touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = "touches" in e ? (e as TouchEvent).touches[0].clientY : (e as MouseEvent).clientY;
    const pos = getPropPos(clientX, clientY);
    if (!pos) return;

    const dx = pos.x - dragRef.current.startX;
    const dy = pos.y - dragRef.current.startY;
    const sc = dragRef.current.startCrop;
    const mode = dragRef.current.mode;

    setCrop(() => {
      let nx = sc.x, ny = sc.y, nw = sc.w, nh = sc.h;
      if (mode === "move") {
        nx = Math.max(0, Math.min(1 - sc.w, sc.x + dx));
        ny = Math.max(0, Math.min(1 - sc.h, sc.y + dy));
      } else if (mode === "nw") {
        nx = Math.max(0, Math.min(sc.x + sc.w - MIN_CROP, sc.x + dx));
        ny = Math.max(0, Math.min(sc.y + sc.h - MIN_CROP, sc.y + dy));
        nw = sc.x + sc.w - nx;
        nh = sc.y + sc.h - ny;
      } else if (mode === "ne") {
        ny = Math.max(0, Math.min(sc.y + sc.h - MIN_CROP, sc.y + dy));
        nw = Math.max(MIN_CROP, Math.min(1 - sc.x, sc.w + dx));
        nh = sc.y + sc.h - ny;
      } else if (mode === "sw") {
        nx = Math.max(0, Math.min(sc.x + sc.w - MIN_CROP, sc.x + dx));
        nw = sc.x + sc.w - nx;
        nh = Math.max(MIN_CROP, Math.min(1 - sc.y, sc.h + dy));
      } else if (mode === "se") {
        nw = Math.max(MIN_CROP, Math.min(1 - sc.x, sc.w + dx));
        nh = Math.max(MIN_CROP, Math.min(1 - sc.y, sc.h + dy));
      }
      return { x: nx, y: ny, w: nw, h: nh };
    });
  }, [getPropPos]);

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener("mousemove", handlePointerMove);
    window.addEventListener("mouseup", handlePointerUp);
    window.addEventListener("touchmove", handlePointerMove, { passive: false });
    window.addEventListener("touchend", handlePointerUp);
    return () => {
      window.removeEventListener("mousemove", handlePointerMove);
      window.removeEventListener("mouseup", handlePointerUp);
      window.removeEventListener("touchmove", handlePointerMove);
      window.removeEventListener("touchend", handlePointerUp);
    };
  }, [handlePointerMove, handlePointerUp]);

  // 游標樣式
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const pos = getPropPos(e.clientX, e.clientY);
    if (!pos || !containerRef.current) return;
    const mode = getHitMode(pos.x, pos.y);
    const cursors: Record<string, string> = {
      move: "move", nw: "nw-resize", ne: "ne-resize", sw: "sw-resize", se: "se-resize"
    };
    containerRef.current.style.cursor = mode ? (cursors[mode] || "default") : "default";
  }, [getPropPos, getHitMode]);

  // 產生裁切後 base64
  const buildBase64 = useCallback((): string | null => {
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return null;

    const swapped = rotation % 180 !== 0;
    const srcW = swapped ? img.naturalHeight : img.naturalWidth;
    const srcH = swapped ? img.naturalWidth : img.naturalHeight;

    // 先旋轉整張圖
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = srcW;
    tempCanvas.height = srcH;
    const tempCtx = tempCanvas.getContext("2d")!;
    tempCtx.save();
    tempCtx.translate(srcW / 2, srcH / 2);
    tempCtx.rotate((rotation * Math.PI) / 180);
    if (rotation % 180 === 0) {
      tempCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    } else {
      tempCtx.drawImage(img, -img.naturalHeight / 2, -img.naturalWidth / 2);
    }
    tempCtx.restore();

    // 裁切
    const cropX = Math.round(crop.x * srcW);
    const cropY = Math.round(crop.y * srcH);
    const cropW = Math.round(crop.w * srcW);
    const cropH = Math.round(crop.h * srcH);
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(tempCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

    // 自動壓縮：限制最大邊長 1920px
    const MAX_PX = 1920;
    if (cropW > MAX_PX || cropH > MAX_PX) {
      const scale = MAX_PX / Math.max(cropW, cropH);
      const compCanvas = document.createElement("canvas");
      compCanvas.width = Math.round(cropW * scale);
      compCanvas.height = Math.round(cropH * scale);
      const compCtx = compCanvas.getContext("2d")!;
      compCtx.drawImage(canvas, 0, 0, compCanvas.width, compCanvas.height);
      return compCanvas.toDataURL("image/jpeg", 0.85);
    }
    return canvas.toDataURL("image/jpeg", 0.88);
  }, [crop, rotation]);

  const applyAndConfirm = useCallback(() => {
    const base64 = buildBase64();
    if (!base64) return;
    if (showActionChoice) {
      setPendingBase64(base64);
    } else {
      onConfirm(base64);
    }
  }, [buildBase64, showActionChoice, onConfirm]);

  const handleAction = (action: ScreenshotAction) => {
    if (!pendingBase64) return;
    onConfirm(pendingBase64, action);
    setPendingBase64(null);
  };

  const dw = displaySize.w;
  const dh = displaySize.h;

  // ── 雙功能選擇畫面 ──
  if (pendingBase64) {
    return (
      <div
        className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-black/90"
        style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {/* 預覽圖 */}
        <div className="mb-6 px-4 w-full flex justify-center">
          <img
            src={pendingBase64}
            alt="截圖預覽"
            className="max-w-full rounded-xl border border-white/20 shadow-xl"
            style={{ maxHeight: "40vh", objectFit: "contain" }}
          />
        </div>
        <p className="text-white text-base font-semibold mb-2">截圖要用在哪裡？</p>
        <p className="text-white/50 text-xs mb-6">請選擇截圖的用途</p>
        <div className="flex gap-4 px-6 w-full max-w-sm">
          {/* 匯入手寫筆記 */}
          <button
            onClick={() => handleAction("note")}
            className="flex-1 flex flex-col items-center gap-2 py-5 rounded-2xl bg-blue-600 active:bg-blue-700 shadow-lg"
          >
            <NotebookPen className="w-8 h-8 text-white" />
            <span className="text-white text-sm font-semibold">匯入手寫筆記</span>
            <span className="text-blue-200 text-xs text-center">貼到畫板當背景</span>
          </button>
          {/* 貼到AI問答 */}
          <button
            onClick={() => handleAction("ask")}
            className="flex-1 flex flex-col items-center gap-2 py-5 rounded-2xl bg-green-600 active:bg-green-700 shadow-lg"
          >
            <MessageSquare className="w-8 h-8 text-white" />
            <span className="text-white text-sm font-semibold">貼到AI問答</span>
            <span className="text-green-200 text-xs text-center">讓AI幫你解析</span>
          </button>
        </div>
        <button
          onClick={() => setPendingBase64(null)}
          className="mt-6 text-white/40 text-sm hover:text-white/70"
        >
          ← 返回編輯
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col bg-black"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* ── 頂部：標題 + 取消 ── */}
      <div className="flex items-center justify-between px-4 py-3 bg-black border-b border-white/10 flex-shrink-0">
        <span className="text-white font-semibold text-base">圖片裁切</span>
        <button
          onClick={onCancel}
          className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 active:bg-white/20"
        >
          <X className="w-5 h-5 text-white" />
        </button>
      </div>

      {/* ── 旋轉工具列 ── */}
      <div className="flex items-center gap-3 px-4 py-2 border-b border-white/10 flex-shrink-0">
        <button
          onClick={() => { setRotation(r => (r - 90 + 360) % 360); setTimeout(computeDisplaySize, 50); }}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 active:bg-white/20 text-white text-xs"
        >
          <RotateCcw className="w-4 h-4" />逆時針
        </button>
        <button
          onClick={() => { setRotation(r => (r + 90) % 360); setTimeout(computeDisplaySize, 50); }}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 active:bg-white/20 text-white text-xs"
        >
          <RotateCw className="w-4 h-4" />順時針
        </button>
        <span className="text-white/40 text-xs">{rotation}°</span>
        <button
          onClick={() => setCrop({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 })}
          className="ml-auto text-white/50 text-xs hover:text-white/80"
        >
          重置框
        </button>
      </div>

      {/* ── 提示文字 ── */}
      <p className="text-white/50 text-xs text-center py-2 flex-shrink-0">
        拖曳裁切框調整範圍，確認後送出
      </p>

      {/* ── 圖片裁切區 ── */}
      <div
        ref={containerRef}
        className="flex-1 relative bg-neutral-900 select-none overflow-hidden"
        style={{ minHeight: 0 }}
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => { if (containerRef.current) containerRef.current.style.cursor = "default"; }}
      >
        {imgLoaded && src && dw > 0 ? (
          <>
            {/* 圖片 */}
            <img
              src={src}
              alt="裁切預覽"
              style={{
                position: "absolute",
                left: imgOffset.left,
                top: imgOffset.top,
                width: dw,
                height: dh,
                transform: `rotate(${rotation}deg)`,
                objectFit: "contain",
                userSelect: "none",
                pointerEvents: "none",
                display: "block",
              }}
              draggable={false}
            />

            {/* SVG 遮罩 + 裁切框 */}
            <svg
              style={{
                position: "absolute",
                left: imgOffset.left,
                top: imgOffset.top,
                width: dw,
                height: dh,
                pointerEvents: "none",
                overflow: "visible",
              }}
            >
              {/* 暗色遮罩四塊 */}
              <rect x={0} y={0} width={dw} height={crop.y * dh} fill="rgba(0,0,0,0.6)" />
              <rect x={0} y={(crop.y + crop.h) * dh} width={dw} height={(1 - crop.y - crop.h) * dh} fill="rgba(0,0,0,0.6)" />
              <rect x={0} y={crop.y * dh} width={crop.x * dw} height={crop.h * dh} fill="rgba(0,0,0,0.6)" />
              <rect x={(crop.x + crop.w) * dw} y={crop.y * dh} width={(1 - crop.x - crop.w) * dw} height={crop.h * dh} fill="rgba(0,0,0,0.6)" />

              {/* 裁切框邊框（橘色） */}
              <rect
                x={crop.x * dw} y={crop.y * dh}
                width={crop.w * dw} height={crop.h * dh}
                fill="none" stroke="#f97316" strokeWidth={2}
              />

              {/* 三等分輔助線 */}
              {[1/3, 2/3].map((t, i) => (
                <g key={i}>
                  <line
                    x1={crop.x * dw + crop.w * dw * t} y1={crop.y * dh}
                    x2={crop.x * dw + crop.w * dw * t} y2={(crop.y + crop.h) * dh}
                    stroke="rgba(255,255,255,0.2)" strokeWidth={0.8}
                  />
                  <line
                    x1={crop.x * dw} y1={crop.y * dh + crop.h * dh * t}
                    x2={(crop.x + crop.w) * dw} y2={crop.y * dh + crop.h * dh * t}
                    stroke="rgba(255,255,255,0.2)" strokeWidth={0.8}
                  />
                </g>
              ))}

              {/* 四角控制點（橘色圓形） */}
              {[
                { cx: crop.x * dw, cy: crop.y * dh },
                { cx: (crop.x + crop.w) * dw, cy: crop.y * dh },
                { cx: crop.x * dw, cy: (crop.y + crop.h) * dh },
                { cx: (crop.x + crop.w) * dw, cy: (crop.y + crop.h) * dh },
              ].map((pt, i) => (
                <circle key={i} cx={pt.cx} cy={pt.cy} r={HANDLE_R} fill="#f97316" stroke="white" strokeWidth={2} />
              ))}
            </svg>

            {/* 裁切尺寸提示 */}
            <div className="absolute bottom-2 left-2 bg-black/60 text-white text-xs px-2 py-0.5 rounded pointer-events-none">
              {Math.round(crop.w * (imgRef.current?.naturalWidth || 0))} × {Math.round(crop.h * (imgRef.current?.naturalHeight || 0))} px
            </div>
          </>
        ) : (
          <div className="flex items-center justify-center h-full text-white/40 text-sm">載入圖片中...</div>
        )}
      </div>

      {/* 隱藏 canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {/* ── 底部按鈕 ── */}
      <div className="flex items-center gap-3 px-4 py-4 border-t border-white/10 flex-shrink-0">
        <button
          onClick={onCancel}
          className="flex-1 py-3 rounded-xl bg-white/10 text-white text-sm font-medium active:bg-white/20"
        >
          取消
        </button>
        <button
          onClick={applyAndConfirm}
          disabled={!imgLoaded}
          className="flex-2 px-8 py-3 rounded-xl bg-orange-500 text-white text-sm font-semibold active:bg-orange-600 disabled:opacity-40"
          style={{ flex: 2 }}
        >
          確認裁切
        </button>
      </div>
    </div>
  );
}
