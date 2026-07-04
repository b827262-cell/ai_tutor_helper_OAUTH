/**
 * FloatingVideoWindow - 自製可拖曳影片浮動視窗
 * 取代瀏覽器原生 PiP，支援截圖裁切（含SRT字幕）和倍速控制
 * 支援 Mouse 和 Touch（iPad/手機）拖曳
 */
import React, { useRef, useState, useCallback, useEffect } from "react";
import { createPortal } from "react-dom";
import VideoPlayer, { type VideoPlayerHandle } from "@/components/VideoPlayer";
import { X, Minimize2, Maximize2, Camera, MoreVertical, Layers } from "lucide-react";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
const SIZE_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;
type FloatingWindowScale = typeof SIZE_OPTIONS[number];

const FLOATING_WINDOW_SCALE_KEY = "videoCourse_floatingWindowScale";
const BASE_WINDOW_SIZE = { w: 480, h: 320 };

function getStoredWindowScale(): FloatingWindowScale {
  const saved = Number(localStorage.getItem(FLOATING_WINDOW_SCALE_KEY));
  return SIZE_OPTIONS.includes(saved as FloatingWindowScale) ? (saved as FloatingWindowScale) : 1;
}

function getWindowSize(scale: FloatingWindowScale) {
  return {
    w: Math.round(BASE_WINDOW_SIZE.w * scale),
    h: Math.round(BASE_WINDOW_SIZE.h * scale),
  };
}

function clampPosition(pos: { x: number; y: number }, size: { w: number; h: number }) {
  if (typeof window === "undefined") return pos;
  return {
    x: Math.max(0, Math.min(window.innerWidth - size.w, pos.x)),
    y: Math.max(0, Math.min(window.innerHeight - 60, pos.y)),
  };
}

// 基礎 z-index：影片視窗預設 9998，筆記視窗預設 9999
// 置前：+2，置後：-2（讓兩個視窗可以互相切換）
const Z_BASE = 9998;
const Z_FRONT = 10002;
const Z_BACK = 9994;

interface FloatingVideoWindowProps {
  /** 影片 URL */
  videoUrl: string;
  /** 影片標題 */
  title?: string;
  /** 跳轉秒數 */
  seekTo?: { sec: number; ts: number };
  /** 播放時間更新 */
  onTimeUpdate?: (sec: number) => void;
  /** 截圖後的 callback（傳回裁切前的 dataUrl） */
  onScreenshot?: (dataUrl: string) => void;
  /** 關閉浮動視窗 */
  onClose: () => void;
}

export default function FloatingVideoWindow({
  videoUrl,
  title,
  seekTo,
  onTimeUpdate,
  onScreenshot,
  onClose,
}: FloatingVideoWindowProps) {
  const videoRef = useRef<VideoPlayerHandle>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    const saved = localStorage.getItem("videoCourse_playbackRate");
    return saved ? parseFloat(saved) : 1;
  });
  const [minimized, setMinimized] = useState(false);
  const [windowScale, setWindowScale] = useState<FloatingWindowScale | null>(() => getStoredWindowScale());
  // 層級：'base' | 'front' | 'back'
  const [layer, setLayer] = useState<'base' | 'front' | 'back'>('base');
  // 更多選單（置前/置後）
  const [showLayerMenu, setShowLayerMenu] = useState(false);

  const zIndex = layer === 'front' ? Z_FRONT : layer === 'back' ? Z_BACK : Z_BASE;

  // 視窗位置與大小
  const [winPos, setWinPos] = useState(() => {
    const w = typeof window !== "undefined" ? window.innerWidth : 1200;
    const h = typeof window !== "undefined" ? window.innerHeight : 800;
    const size = getWindowSize(windowScale ?? 1);
    return { x: Math.max(20, w - size.w - 40), y: Math.max(20, h - size.h - 60) };
  });
  const [winSize, setWinSize] = useState(() => getWindowSize(windowScale ?? 1));

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);

  // 截圖（截圖後保持暫停，不自動恢復）
  const handleCapture = useCallback(() => {
    videoRef.current?.pause();
    const dataUrl = videoRef.current?.captureFrame();
    if (!dataUrl) return;
    onScreenshot?.(dataUrl);
    // 截圖後確保影片維持暫停（避免 VideoPlayer 內部自動恢復）
    setTimeout(() => videoRef.current?.pause(), 50);
  }, [onScreenshot]);

  // unmount 時停止懸浮視窗影片，避免關閉後聲音殘留
  useEffect(() => {
    return () => {
      videoRef.current?.pause();
    };
  }, []);

  // 點擊外部關閉層級選單
  useEffect(() => {
    if (!showLayerMenu) return;
    const handler = () => setShowLayerMenu(false);
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [showLayerMenu]);

  // 倍速
  const handleSetRate = useCallback((rate: number) => {
    setPlaybackRate(rate);
    localStorage.setItem("videoCourse_playbackRate", String(rate));
    videoRef.current?.setPlaybackRate(rate);
  }, []);

  const handleSetWindowScale = useCallback((scale: FloatingWindowScale) => {
    const nextSize = getWindowSize(scale);
    setWindowScale(scale);
    setWinSize(nextSize);
    setWinPos(prev => clampPosition(prev, nextSize));
    localStorage.setItem(FLOATING_WINDOW_SCALE_KEY, String(scale));
  }, []);

  // ── 拖曳標題列（Mouse） ──
  const handleTitleMouseDown = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: winPos.x, origY: winPos.y };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      setWinPos({
        x: Math.max(0, Math.min(window.innerWidth - winSize.w, dragRef.current.origX + dx)),
        y: Math.max(0, Math.min(window.innerHeight - 60, dragRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [winPos, winSize.w]);

  // ── 拖曳標題列（Touch，iPad 支援） ──
  const handleTitleTouchStart = useCallback((e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const touch = e.touches[0];
    dragRef.current = { startX: touch.clientX, startY: touch.clientY, origX: winPos.x, origY: winPos.y };
    const onMove = (ev: TouchEvent) => {
      if (!dragRef.current) return;
      ev.preventDefault(); // 防止頁面滾動
      const t = ev.touches[0];
      const dx = t.clientX - dragRef.current.startX;
      const dy = t.clientY - dragRef.current.startY;
      setWinPos({
        x: Math.max(0, Math.min(window.innerWidth - winSize.w, dragRef.current.origX + dx)),
        y: Math.max(0, Math.min(window.innerHeight - 60, dragRef.current.origY + dy)),
      });
    };
    const onEnd = () => {
      dragRef.current = null;
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
    };
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
  }, [winPos, winSize.w]);

  // ── 調整大小（Mouse） ──
  const handleResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setWindowScale(null);
    resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: winSize.w, origH: winSize.h };
    const onMove = (ev: MouseEvent) => {
      if (!resizeRef.current) return;
      const dw = ev.clientX - resizeRef.current.startX;
      const dh = ev.clientY - resizeRef.current.startY;
      setWinSize({
        w: Math.max(320, resizeRef.current.origW + dw),
        h: Math.max(220, Math.min(window.innerHeight - winPos.y - 10, resizeRef.current.origH + dh)),
      });
    };
    const onUp = () => {
      resizeRef.current = null;
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.userSelect = "";
    };
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [winSize, winPos.y]);

  // ── 調整大小（Touch，iPad 支援） ──
  const handleResizeTouchStart = useCallback((e: React.TouchEvent) => {
    e.stopPropagation();
    setWindowScale(null);
    const touch = e.touches[0];
    resizeRef.current = { startX: touch.clientX, startY: touch.clientY, origW: winSize.w, origH: winSize.h };
    const onMove = (ev: TouchEvent) => {
      if (!resizeRef.current) return;
      ev.preventDefault();
      const t = ev.touches[0];
      const dw = t.clientX - resizeRef.current.startX;
      const dh = t.clientY - resizeRef.current.startY;
      setWinSize({
        w: Math.max(320, resizeRef.current.origW + dw),
        h: Math.max(220, Math.min(window.innerHeight - winPos.y - 10, resizeRef.current.origH + dh)),
      });
    };
    const onEnd = () => {
      resizeRef.current = null;
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
    };
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
  }, [winSize, winPos.y]);

  return createPortal(
    <div
      className="fixed flex flex-col shadow-2xl border border-zinc-700 rounded-lg overflow-hidden bg-zinc-900"
      style={{
        left: winPos.x,
        top: winPos.y,
        width: winSize.w,
        height: minimized ? "auto" : winSize.h,
        minWidth: 320,
        minHeight: minimized ? "auto" : 220,
        zIndex,
      }}
    >
      {/* 標題列（可拖曳，支援 Mouse + Touch） */}
      <div
        className="flex items-center gap-1.5 px-2 py-1.5 bg-zinc-800 border-b border-zinc-700 cursor-move select-none flex-shrink-0"
        onMouseDown={handleTitleMouseDown}
        onTouchStart={handleTitleTouchStart}
      >
        {/* 影片圖示 */}
        <span className="text-xs text-zinc-400 mr-1">🎬</span>
        <span className="text-xs text-zinc-200 flex-1 truncate">{title || "影片"}</span>

        {/* 截圖按鈕 */}
        <button
          className="flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-orange-500 hover:bg-orange-600 text-white transition-colors flex-shrink-0"
          title="截圖目前畫面（含字幕上下文）"
          onClick={handleCapture}
        >
          <Camera className="w-3 h-3" />
          <span className="hidden sm:inline">截圖</span>
        </button>

        {/* 置前/置後：合併為下拉選單，節省空間 */}
        <div className="relative flex-shrink-0">
          <button
            className={`p-1 rounded transition-colors ${layer !== 'base' ? 'bg-blue-600 text-white' : 'hover:bg-zinc-700 text-zinc-400 hover:text-white'}`}
            title="層級設定（置前/置後）"
            onClick={(e) => { e.stopPropagation(); setShowLayerMenu(v => !v); }}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
          {showLayerMenu && (
            <div
              className="absolute right-0 top-full mt-1 bg-zinc-800 border border-zinc-600 rounded shadow-lg z-50 min-w-[80px]"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${layer === 'front' ? 'bg-blue-600 text-white' : 'text-zinc-200 hover:bg-zinc-700'}`}
                onClick={() => { setLayer(v => v === 'front' ? 'base' : 'front'); setShowLayerMenu(false); }}
              >
                {layer === 'front' ? '✓ 置前' : '置前'}
              </button>
              <button
                className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${layer === 'back' ? 'bg-zinc-500 text-white' : 'text-zinc-200 hover:bg-zinc-700'}`}
                onClick={() => { setLayer(v => v === 'back' ? 'base' : 'back'); setShowLayerMenu(false); }}
              >
                {layer === 'back' ? '✓ 置後' : '置後'}
              </button>
              {layer !== 'base' && (
                <button
                  className="w-full text-left px-3 py-1.5 text-xs text-zinc-400 hover:bg-zinc-700 transition-colors border-t border-zinc-600"
                  onClick={() => { setLayer('base'); setShowLayerMenu(false); }}
                >
                  恢復預設
                </button>
              )}
            </div>
          )}
        </div>

        {/* 最小化/還原 */}
        <button
          className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
          title={minimized ? "還原" : "最小化"}
          onClick={() => setMinimized(v => !v)}
        >
          {minimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
        </button>

        {/* 關閉 */}
        <button
          className="p-1 rounded hover:bg-red-600 text-zinc-400 hover:text-white transition-colors"
          title="關閉"
          onClick={onClose}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 倍速工具列 */}
      {!minimized && (
        <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 bg-zinc-800 border-b border-zinc-700 flex-shrink-0">
          <span className="text-xs text-zinc-400">倍速：</span>
          {SPEED_OPTIONS.map(rate => (
            <button
              key={rate}
              className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                playbackRate === rate
                  ? "bg-orange-500 text-white"
                  : "bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
              }`}
              onClick={() => handleSetRate(rate)}
            >
              {rate}x
            </button>
          ))}
          <span className="ml-2 text-xs text-zinc-400">大小:</span>
          {SIZE_OPTIONS.map(scale => (
            <button
              key={scale}
              className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                windowScale === scale
                  ? "bg-blue-600 text-white"
                  : "bg-zinc-700 hover:bg-zinc-600 text-zinc-200"
              }`}
              onClick={() => handleSetWindowScale(scale)}
            >
              {scale}x
            </button>
          ))}
        </div>
      )}

      {/* 影片播放區 */}
      {!minimized && (
        <div className="flex-1 relative bg-black" style={{ minHeight: 0 }}>
          <VideoPlayer
            ref={videoRef}
            url={videoUrl}
            seekTo={seekTo}
            onTimeUpdate={onTimeUpdate}
            playbackRate={playbackRate}
            className="w-full h-full"
          />
        </div>
      )}

      {/* 右下角調整大小把手（支援 Mouse + Touch） */}
      {!minimized && (
        <div
          className="absolute bottom-0 right-0 w-6 h-6 cursor-se-resize z-10 flex items-end justify-end pb-0.5 pr-0.5"
          style={{ background: "transparent" }}
          onMouseDown={handleResizeMouseDown}
          onTouchStart={handleResizeTouchStart}
        >
          {/* 視覺提示：右下角三角形 */}
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path d="M10 0 L10 10 L0 10 Z" fill="rgba(255,255,255,0.2)" />
          </svg>
        </div>
      )}
    </div>,
    document.body
  );
}
