/**
 * FloatingNotepad - 全域浮動筆記視窗
 * 使用 ReactDOM.createPortal 渲染到 document.body，
 * 確保跨頁面跳轉時視窗不受影響，保持在畫面上。
 * 由 FloatingNotepadContext 控制開關與狀態。
 *
 * 額外功能（電腦端）：
 * - 偵測頁面上的 <video> 元素，顯示影片工具列
 * - 截圖影片：canvas 截圖 → 橙色裁切框 → 插入畫板（附帶 SRT 字幕上下文）
 * - 倍速播放：0.75x / 1x / 1.25x / 1.5x / 2x
 */
import React, { useRef, useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useFloatingNotepad } from "@/contexts/FloatingNotepadContext";
import { trpc } from "@/lib/trpc";
import DrawingCanvas from "@/components/DrawingCanvas";
import { useIsTouchDevice } from "@/hooks/useMobile";

// ─── SRT 字幕抓取輔助函數 ───────────────────────────────────────────────────
function getSrtContextAround(currentSec: number, windowSec = 30): string {
  const entries: { startSec: number; endSec: number; text: string }[] =
    (window as any).__videoSrtEntries ?? [];
  if (!entries.length) return "";
  const relevant = entries.filter(
    (e) => e.endSec >= currentSec - windowSec && e.startSec <= currentSec + windowSec
  );
  if (!relevant.length) return "";
  return relevant.map((e) => e.text).join(" ");
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

// ─── 橙色裁切框覆蓋層 ─────────────────────────────────────────────────────
interface CropOverlayProps {
  imageDataUrl: string;
  onConfirm: (croppedDataUrl: string) => void;
  onCancel: () => void;
}

function CropOverlay({ imageDataUrl, onConfirm, onCancel }: CropOverlayProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // crop rect in percentage (0-100) of displayed image
  const [crop, setCrop] = useState({ x: 5, y: 5, w: 90, h: 90 });
  const dragRef = useRef<{
    type: "move" | "tl" | "tr" | "bl" | "br";
    startX: number; startY: number;
    origCrop: typeof crop;
  } | null>(null);

  const getRelPos = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { px: 0, py: 0 };
    return {
      px: ((clientX - rect.left) / rect.width) * 100,
      py: ((clientY - rect.top) / rect.height) * 100,
    };
  };

  const startDrag = (
    e: React.MouseEvent | React.TouchEvent,
    type: "move" | "tl" | "tr" | "bl" | "br"
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    dragRef.current = { type, startX: clientX, startY: clientY, origCrop: { ...crop } };

    const onMove = (ev: MouseEvent | TouchEvent) => {
      if (!dragRef.current) return;
      const cx = "touches" in ev ? (ev as TouchEvent).touches[0].clientX : (ev as MouseEvent).clientX;
      const cy = "touches" in ev ? (ev as TouchEvent).touches[0].clientY : (ev as MouseEvent).clientY;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = ((cx - dragRef.current.startX) / rect.width) * 100;
      const dy = ((cy - dragRef.current.startY) / rect.height) * 100;
      const { origCrop, type: t } = dragRef.current;
      setCrop((prev) => {
        let { x, y, w, h } = origCrop;
        const minSize = 5;
        if (t === "move") {
          x = Math.max(0, Math.min(100 - w, x + dx));
          y = Math.max(0, Math.min(100 - h, y + dy));
        } else if (t === "tl") {
          const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
          const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
          w = w - (nx - x); h = h - (ny - y); x = nx; y = ny;
        } else if (t === "tr") {
          const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
          w = Math.max(minSize, Math.min(100 - x, w + dx));
          h = h - (ny - y); y = ny;
        } else if (t === "bl") {
          const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
          w = w - (nx - x); x = nx;
          h = Math.max(minSize, Math.min(100 - y, h + dy));
        } else if (t === "br") {
          w = Math.max(minSize, Math.min(100 - x, w + dx));
          h = Math.max(minSize, Math.min(100 - y, h + dy));
        }
        return { x, y, w, h };
      });
      void prev;
    };
    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onUp);
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img) return;
    const canvas = document.createElement("canvas");
    const naturalW = img.naturalWidth;
    const naturalH = img.naturalHeight;
    const cx = (crop.x / 100) * naturalW;
    const cy = (crop.y / 100) * naturalH;
    const cw = (crop.w / 100) * naturalW;
    const ch = (crop.h / 100) * naturalH;
    canvas.width = Math.round(cw);
    canvas.height = Math.round(ch);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, cx, cy, cw, ch, 0, 0, canvas.width, canvas.height);
    onConfirm(canvas.toDataURL("image/png"));
  };

  const cornerStyle: React.CSSProperties = {
    position: "absolute",
    width: 16,
    height: 16,
    background: "#f97316",
    borderRadius: 3,
    zIndex: 2,
  };

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(0,0,0,0.85)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <p style={{ color: "#fff", fontSize: 14, marginBottom: 12, userSelect: "none" }}>
        拖曳裁切框調整範圍，確認後送出
      </p>
      <div
        ref={containerRef}
        style={{
          position: "relative",
          maxWidth: "90vw",
          maxHeight: "75vh",
          lineHeight: 0,
          userSelect: "none",
        }}
      >
        <img
          ref={imgRef}
          src={imageDataUrl}
          alt="截圖"
          style={{ maxWidth: "90vw", maxHeight: "75vh", display: "block", objectFit: "contain" }}
          draggable={false}
        />
        {/* 暗色遮罩（裁切框外） */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `
              linear-gradient(to bottom,
                rgba(0,0,0,0.5) ${crop.y}%,
                transparent ${crop.y}%,
                transparent ${crop.y + crop.h}%,
                rgba(0,0,0,0.5) ${crop.y + crop.h}%
              ),
              linear-gradient(to right,
                rgba(0,0,0,0.5) ${crop.x}%,
                transparent ${crop.x}%,
                transparent ${crop.x + crop.w}%,
                rgba(0,0,0,0.5) ${crop.x + crop.w}%
              )
            `,
            pointerEvents: "none",
          }}
        />
        {/* 裁切框 */}
        <div
          style={{
            position: "absolute",
            left: `${crop.x}%`,
            top: `${crop.y}%`,
            width: `${crop.w}%`,
            height: `${crop.h}%`,
            border: "2px solid #f97316",
            boxSizing: "border-box",
            cursor: "move",
          }}
          onMouseDown={(e) => startDrag(e, "move")}
          onTouchStart={(e) => startDrag(e, "move")}
        >
          {/* 四個角 */}
          <div style={{ ...cornerStyle, top: -8, left: -8, cursor: "nw-resize" }}
            onMouseDown={(e) => { e.stopPropagation(); startDrag(e, "tl"); }}
            onTouchStart={(e) => { e.stopPropagation(); startDrag(e, "tl"); }} />
          <div style={{ ...cornerStyle, top: -8, right: -8, cursor: "ne-resize" }}
            onMouseDown={(e) => { e.stopPropagation(); startDrag(e, "tr"); }}
            onTouchStart={(e) => { e.stopPropagation(); startDrag(e, "tr"); }} />
          <div style={{ ...cornerStyle, bottom: -8, left: -8, cursor: "sw-resize" }}
            onMouseDown={(e) => { e.stopPropagation(); startDrag(e, "bl"); }}
            onTouchStart={(e) => { e.stopPropagation(); startDrag(e, "bl"); }} />
          <div style={{ ...cornerStyle, bottom: -8, right: -8, cursor: "se-resize" }}
            onMouseDown={(e) => { e.stopPropagation(); startDrag(e, "br"); }}
            onTouchStart={(e) => { e.stopPropagation(); startDrag(e, "br"); }} />
        </div>
      </div>
      <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
        <button
          style={{
            padding: "8px 24px",
            background: "#f97316",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
          onClick={handleConfirm}
        >
          確認裁切
        </button>
        <button
          style={{
            padding: "8px 24px",
            background: "#6b7280",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            fontWeight: 600,
            fontSize: 14,
            cursor: "pointer",
          }}
          onClick={onCancel}
        >
          取消
        </button>
      </div>
    </div>,
    document.body
  );
}

// ─── 主元件 ──────────────────────────────────────────────────────────────────
function FloatingNotepadInner() {
  const { isOpen, payload, closeNotepad, updatePayload, notepadKey } = useFloatingNotepad();
  const isTouchDevice = useIsTouchDevice();
  // 用螢幕寬度判斷是否為電腦版（避免 maxTouchPoints 誤判觸控螢幕筆電）
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 768);
  useEffect(() => {
    const handler = () => setIsDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  const [winPos, setWinPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === "undefined") return { x: 80, y: 60 };
    if ("ontouchstart" in window) return { x: 8, y: 8 };
    return { x: Math.max(20, Math.min(window.innerWidth - 640, 80)), y: Math.max(20, Math.min(window.innerHeight - 500, 60)) };
  });
  const [winSize, setWinSize] = useState<{ w: number; h: number }>(() => {
    if (typeof window === "undefined") return { w: 620, h: 880 };
    if ("ontouchstart" in window) return { w: window.innerWidth - 16, h: window.innerHeight - 80 };
    const maxH = Math.max(400, window.innerHeight - 80);
    return { w: 620, h: Math.min(880, maxH) };
  });

  const winDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const winResizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  const drawingSaveTriggerRef = useRef<(() => void) | null>(null);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  // ── 影片工具列 state ──────────────────────────────────────────────────────
  const [hasVideo, setHasVideo] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [cropImageDataUrl, setCropImageDataUrl] = useState<string | null>(null); // 裁切前的截圖
  const appendScreenshotRef = useRef<((dataUrl: string, srtContext?: string) => void) | null>(null);

  // 偵測頁面上是否有 video 元素（在 isOpen 變化時也重新偵測）
  useEffect(() => {
    const check = () => {
      const video = document.querySelector("video");
      setHasVideo(!!video);
      if (video) {
        setPlaybackRate(video.playbackRate);
      }
    };
    check();
    // 用 interval 持續偵測（處理路由切換後 video 出現的情況）
    const interval = setInterval(check, 1000);
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); clearInterval(interval); };
  }, [isOpen]);

  // 倍速控制
  const handleSetPlaybackRate = useCallback((rate: number) => {
    const video = document.querySelector("video");
    if (video) {
      video.playbackRate = rate;
      setPlaybackRate(rate);
    }
  }, []);

  // 截圖影片
  const handleCaptureVideo = useCallback(() => {
    const video = document.querySelector("video") as HTMLVideoElement | null;
    if (!video || video.readyState < 2) {
      toast.error("找不到影片或影片尚未載入");
      return;
    }
    // 暫停影片
    video.pause();
    try {
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) { toast.error("截圖失敗"); return; }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/png");
      setCropImageDataUrl(dataUrl);
    } catch {
      toast.error("截圖失敗，影片可能有跨域限制");
    }
  }, []);

  // 裁切確認後插入畫板
  const handleCropConfirm = useCallback((croppedDataUrl: string) => {
    setCropImageDataUrl(null);
    const currentSec: number = (window as any).__videoCurrentSec ?? 0;
    const srtContext = getSrtContextAround(currentSec);
    const timeLabel = formatSec(currentSec);
    // 透過 appendScreenshotRef 把截圖插入 DrawingCanvas
    if (appendScreenshotRef.current) {
      appendScreenshotRef.current(croppedDataUrl, srtContext ? `[影片 ${timeLabel}] ${srtContext}` : `[影片 ${timeLabel}]`);
      toast.success(`已插入截圖（${timeLabel}）${srtContext ? "，附帶字幕內容" : ""}`);
    }
  }, []);

  const utils = trpc.useUtils();

  const saveMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: (data) => {
      updatePayload({ noteId: data.id });
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      utils.pdfImageNotes.listByBook.invalidate();
      toast.success("筆記已儲存到智能筆記");
    },
    onError: () => toast.error("儲存失敗，請稍後再試"),
  });

  const deleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.getPagesWithNotes.invalidate();
      utils.pdfImageNotes.getByPage.invalidate();
      toast.success("筆記已刪除");
    },
    onError: () => toast.error("刪除失敗，請稍後再試"),
  });

  const ocrMutation = trpc.tutorChat.ocrImage.useMutation({
    onError: () => toast.error("OCR 辨識失敗"),
  });

  useEffect(() => {
    if (isOpen && ("ontouchstart" in window || navigator.maxTouchPoints > 1)) {
      setWinPos({ x: 8, y: 8 });
      setWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      if ("ontouchstart" in window || navigator.maxTouchPoints > 1) {
        setTimeout(() => {
          setWinPos({ x: 8, y: 8 });
          setWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 80 });
        }, 300);
      }
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
    };
  }, [isOpen]);

  const handleSave = useCallback(
    (imageDataUrl: string, pagesJson: string) => {
      if (!payload?.bookId) return;
      saveMutation.mutate({
        bookId: payload.bookId,
        pageNumber: payload.pageNumber,
        imageDataUrl,
        drawingJson: pagesJson,
        overwriteId: payload.noteId ?? undefined,
        ...(payload.backgroundImageUrl
          ? payload.backgroundImageUrl.startsWith("data:")
            ? { backgroundImageDataUrl: payload.backgroundImageUrl }
            : { backgroundImageUrl: payload.backgroundImageUrl }
          : {}),
      });
      updatePayload({ drawingJson: pagesJson });
    },
    [payload, saveMutation, updatePayload]
  );

  const handleSubmit = useCallback(
    (imageDataUrl: string, pagesJson: string) => {
      if (!payload?.bookId) { closeNotepad(); return; }
      saveMutation.mutate(
        {
          bookId: payload.bookId,
          pageNumber: payload.pageNumber,
          imageDataUrl,
          drawingJson: pagesJson,
          overwriteId: payload.noteId ?? undefined,
          ...(payload.backgroundImageUrl
            ? payload.backgroundImageUrl.startsWith("data:")
              ? { backgroundImageDataUrl: payload.backgroundImageUrl }
              : { backgroundImageUrl: payload.backgroundImageUrl }
            : {}),
        },
        { onSettled: () => closeNotepad() }
      );
      updatePayload({ drawingJson: pagesJson });
    },
    [payload, saveMutation, closeNotepad, updatePayload]
  );

  const handleClose = useCallback(() => {
    closeNotepad();
    setShowCloseConfirm(false);
    utils.pdfImageNotes.getPagesWithNotes.invalidate();
  }, [closeNotepad, utils]);

  if (!isOpen || !payload) return null;

  const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

  return createPortal(
    <>
      {/* 裁切框覆蓋層 */}
      {cropImageDataUrl && (
        <CropOverlay
          imageDataUrl={cropImageDataUrl}
          onConfirm={handleCropConfirm}
          onCancel={() => setCropImageDataUrl(null)}
        />
      )}

      <div
        className="fixed z-[9999] flex flex-col shadow-2xl border border-border rounded-lg overflow-hidden bg-background"
        style={{
          left: winPos.x,
          top: winPos.y,
          width: winSize.w,
          height: winSize.h,
          minWidth: 400,
          minHeight: 400,
          maxHeight: `calc(100vh - ${winPos.y}px - 10px)`,
        }}
      >
        {/* 標題列 */}
        <div
          className="flex items-center gap-2 px-3 py-2 bg-muted/60 border-b border-border cursor-move select-none flex-shrink-0"
          onMouseDown={(e) => {
            winDragRef.current = { startX: e.clientX, startY: e.clientY, origX: winPos.x, origY: winPos.y };
            const onMove = (ev: MouseEvent) => {
              if (!winDragRef.current) return;
              const dx = ev.clientX - winDragRef.current.startX;
              const dy = ev.clientY - winDragRef.current.startY;
              const newX = Math.max(0, Math.min(window.innerWidth - winSize.w, winDragRef.current.origX + dx));
              const newY = Math.max(0, Math.min(window.innerHeight - 60, winDragRef.current.origY + dy));
              setWinPos({ x: newX, y: newY });
            };
            const onUp = () => {
              winDragRef.current = null;
              document.removeEventListener("mousemove", onMove);
              document.removeEventListener("mouseup", onUp);
              document.body.style.userSelect = "";
            };
            document.body.style.userSelect = "none";
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
          }}
          onTouchStart={(e) => {
            e.stopPropagation();
            const touch = e.touches[0];
            winDragRef.current = { startX: touch.clientX, startY: touch.clientY, origX: winPos.x, origY: winPos.y };
            const onTouchMove = (ev: TouchEvent) => {
              ev.preventDefault();
              ev.stopPropagation();
              if (!winDragRef.current) return;
              const t = ev.touches[0];
              const dx = t.clientX - winDragRef.current.startX;
              const dy = t.clientY - winDragRef.current.startY;
              const newX = Math.max(0, Math.min(window.innerWidth - winSize.w, winDragRef.current.origX + dx));
              const newY = Math.max(0, Math.min(window.innerHeight - 60, winDragRef.current.origY + dy));
              setWinPos({ x: newX, y: newY });
            };
            const onTouchEnd = () => {
              winDragRef.current = null;
              document.removeEventListener("touchmove", onTouchMove);
              document.removeEventListener("touchend", onTouchEnd);
            };
            document.addEventListener("touchmove", onTouchMove, { passive: false });
            document.addEventListener("touchend", onTouchEnd);
          }}
        >
          <span className="text-xs font-semibold text-foreground">
            ✏️ 筆記畫板 — 第 {payload.pageNumber} 頁
          </span>
          <div className="ml-auto flex items-center gap-1">
            {isDesktop && (
              <button
                className="text-xs px-2 py-0.5 rounded hover:bg-muted text-muted-foreground"
                title="預設大小"
                onClick={() => {
                  const maxH = Math.max(400, window.innerHeight - winPos.y - 10);
                  setWinSize({ w: 620, h: Math.min(880, maxH) });
                }}
              >
                ↺ 預設大小
              </button>
            )}
            <button
              className="w-9 h-9 flex items-center justify-center rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
              style={{ touchAction: "manipulation" }}
              title="關閉"
              onClick={() => setShowCloseConfirm(true)}
            >
              ×
            </button>
          </div>
        </div>

        {/* 影片工具列（偵測到 video 元素時顯示） */}
        {isDesktop && hasVideo && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900 border-b border-zinc-700 flex-shrink-0 flex-wrap">
            {/* 截圖影片按鈕 */}
            <button
              className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-orange-500 hover:bg-orange-600 text-white transition-colors"
              title="截圖目前影片畫面並插入筆記（含字幕上下文）"
              onClick={handleCaptureVideo}
            >
              📷 截圖影片
            </button>

            {/* 分隔線 */}
            <div className="w-px h-4 bg-zinc-600" />

            {/* 倍速控制 */}
            <span className="text-xs text-zinc-400">倍速：</span>
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                  playbackRate === rate
                    ? "bg-blue-500 text-white"
                    : "bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
                }`}
                onClick={() => handleSetPlaybackRate(rate)}
              >
                {rate}x
              </button>
            ))}
          </div>
        )}

        {/* 右下角調整大小把手 */}
        <div
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-10"
          style={{ background: "transparent" }}
          onMouseDown={(e) => {
            e.stopPropagation();
            winResizeRef.current = { startX: e.clientX, startY: e.clientY, origW: winSize.w, origH: winSize.h };
            const onMove = (ev: MouseEvent) => {
              if (!winResizeRef.current) return;
              const dw = ev.clientX - winResizeRef.current.startX;
              const dh = ev.clientY - winResizeRef.current.startY;
              const newW = Math.max(400, winResizeRef.current.origW + dw);
              const newH = Math.max(400, Math.min(window.innerHeight - winPos.y - 10, winResizeRef.current.origH + dh));
              setWinSize({ w: newW, h: newH });
            };
            const onUp = () => {
              winResizeRef.current = null;
              document.removeEventListener("mousemove", onMove);
              document.removeEventListener("mouseup", onUp);
              document.body.style.userSelect = "";
            };
            document.body.style.userSelect = "none";
            document.addEventListener("mousemove", onMove);
            document.addEventListener("mouseup", onUp);
          }}
        />

        <div className="flex-1 flex flex-col" style={{ minHeight: 0, overflow: "hidden" }}>
          <DrawingCanvas
            key={notepadKey}
            saveTriggerRef={drawingSaveTriggerRef}
            appendScreenshotTriggerRef={appendScreenshotRef}
            backgroundImage={payload.backgroundImageUrl ?? undefined}
            backgroundFit="contain"
            initialPagesJson={payload.drawingJson}
            initialScreenshot={payload.initialScreenshot ?? undefined}
            appendScreenshot={payload.appendScreenshot ?? undefined}
            noteMode={true}
            submitLabel="完成並關閉"
            saveLabel="儲存筆記"
            isSaving={saveMutation.isPending}
            onSave={handleSave}
            onSubmit={handleSubmit}
            onCancel={() => setShowCloseConfirm(true)}
            onPasteOcr={(base64, onResult) => {
              ocrMutation.mutate(
                { imageBase64: base64 },
                { onSuccess: (data) => { if (data.text) onResult(data.text); } }
              );
            }}
            onNewNote={() => updatePayload({ noteId: null, drawingJson: undefined })}
            onDeleteNote={
              payload.noteId
                ? () => {
                    deleteMutation.mutate(
                      { id: payload.noteId! },
                      { onSettled: () => closeNotepad() }
                    );
                  }
                : undefined
            }
          />
        </div>
      </div>

      {showCloseConfirm && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40"
          onClick={() => setShowCloseConfirm(false)}
        >
          <div
            className="bg-white dark:bg-zinc-800 rounded-xl shadow-xl p-5 flex flex-col gap-3 min-w-[260px] max-w-[320px]"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-semibold text-center">離開前要儲存嗎？</p>
            <p className="text-xs text-muted-foreground text-center">未儲存的筆記將會遺失</p>
            <div className="flex gap-2 mt-1">
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg bg-blue-500 hover:bg-blue-600 text-white transition-colors"
                onClick={() => {
                  setShowCloseConfirm(false);
                  if (drawingSaveTriggerRef.current) {
                    drawingSaveTriggerRef.current();
                    setTimeout(() => closeNotepad(), 500);
                  } else {
                    closeNotepad();
                  }
                }}
              >
                儲存並關閉
              </button>
              <button
                className="flex-1 py-2 text-sm font-medium rounded-lg bg-destructive hover:bg-destructive/90 text-white transition-colors"
                onClick={handleClose}
              >
                不儲存，直接關閉
              </button>
            </div>
            <button
              className="text-xs text-muted-foreground hover:text-foreground text-center"
              onClick={() => setShowCloseConfirm(false)}
            >
              取消
            </button>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}

export function FloatingNotepad() {
  const { isOpen } = useFloatingNotepad();
  if (!isOpen) return null;
  return <FloatingNotepadInner />;
}
