/**
 * PDF 預覽組件
 * 使用 react-pdf 來顯示 PDF，避免 iframe 被 Chrome 封鎖的問題
 * 透過後端代理 API 繞過 CORS 限制
 * 支援容器自適應寬度、完整頁面顯示、放大縮小
 * 不提供下載、列印、另開新分頁功能
 * 支援螢光筆 canvas overlay（Apple Pencil 棕櫚拒絕）
 */

import React, { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Loader2,
  FileText,
  AlertCircle,
  Maximize2,
} from "lucide-react";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// 設定 PDF.js worker（使用 unpkg CDN，確保正式環境可用）
pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

// ===========================
// 遮罩 Overlay 層（直接疊在 PDF canvas 上，座標系與 PDF 相同）
// ===========================
function MaskOverlayLayer({
  pdfCanvasRect,
  maskOverlay,
  isMaskMode,
  isScaling,
  highlightMode,
  onMaskDrawn,
}: {
  pdfCanvasRect: { top: number; left: number; w: number; h: number };
  maskOverlay?: React.ReactNode;
  isMaskMode?: boolean;
  isScaling?: boolean;
  /** 書寫模式：整個 layer 的 pointerEvents 設為 none，避免蓋住 highlightCanvas */
  highlightMode?: boolean;
  onMaskDrawn?: (rect: { x: number; y: number; width: number; height: number }) => void;
}) {
  const drawRef = React.useRef<{ startX: number; startY: number; currentX: number; currentY: number; isDrawing: boolean } | null>(null);
  const [preview, setPreview] = React.useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const getRelativePos = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isMaskMode || !onMaskDrawn) return;
    e.preventDefault();
    const { x, y } = getRelativePos(e);
    drawRef.current = { startX: x, startY: y, currentX: x, currentY: y, isDrawing: true };
    setPreview(null);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!drawRef.current?.isDrawing) return;
    const { x, y } = getRelativePos(e);
    drawRef.current = { ...drawRef.current, currentX: x, currentY: y };
    const { startX, startY } = drawRef.current;
    setPreview({
      x: Math.min(startX, x),
      y: Math.min(startY, y),
      width: Math.abs(x - startX),
      height: Math.abs(y - startY),
    });
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!drawRef.current?.isDrawing || !onMaskDrawn) return;
    const { startX, startY, currentX, currentY } = drawRef.current;
    drawRef.current = null;
    const rect = {
      x: Math.min(startX, currentX),
      y: Math.min(startY, currentY),
      width: Math.abs(currentX - startX),
      height: Math.abs(currentY - startY),
    };
    setPreview(null);
    if (rect.width > 1 && rect.height > 1) {
      onMaskDrawn(rect);
    }
  };

  return (
    <div
      style={{
        position: 'absolute',
        top: pdfCanvasRect.top,
        left: pdfCanvasRect.left,
        width: pdfCanvasRect.w,
        height: pdfCanvasRect.h,
        zIndex: 30,
        // 外層永遠 none：避免蓋住 highlightCanvas（zIndex:20）攔截 pointer 事件
        pointerEvents: 'none',
        userSelect: 'none',
        opacity: isScaling ? 0 : 1,
        transition: isScaling ? 'none' : 'opacity 0.15s ease',
      }}
    >
      {/* 遮罩內容：外層設 none，各遮罩方塊自己設 auto。
           注意：CSS 中 pointer-events:none 的父層不會阻擋子層的 auto，這是正確行為。
           參考：https://developer.mozilla.org/en-US/docs/Web/CSS/pointer-events */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {maskOverlay}
      </div>
      {/* 框選新遮罩專用層：只在 isMaskMode 時顯示，接收 mouse 事件 */}
      {isMaskMode && (
        <div
          style={{ position: 'absolute', inset: 0, cursor: 'crosshair', pointerEvents: 'auto' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        >
          {/* 框選預覽矩形 */}
          {preview && (
            <div
              style={{
                position: 'absolute',
                left: `${preview.x}%`,
                top: `${preview.y}%`,
                width: `${preview.width}%`,
                height: `${preview.height}%`,
                border: '2px dashed #ef4444',
                background: 'rgba(239, 68, 68, 0.15)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

interface WatermarkConfig {
  isEnabled: number;
  textEnabled: number;
  textTemplate: string;
  fontSize: number;
  fontColor: string;
  imageEnabled: number;
  imageUrl: string | null | undefined;
  imageWidth: number;
  imageHeight: number;
  opacity: number;
  rotation: number;
  repeatX: number;
  repeatY: number;
}

// 從獨立 types 檔案 re-export，讓外部可以不引入整個 PdfViewer 就能使用 types
export type { AnnotationType, HighlightMark } from './PdfViewerTypes';
import type { AnnotationType, HighlightMark } from './PdfViewerTypes';
export type PdfPageAlignment = "left" | "center" | "right";

interface PdfViewerProps {
  url: string | null | undefined;
  className?: string;
  height?: number | string;
  showToolbar?: boolean;
  onError?: (error: Error) => void;
  /** 外部控制的頁碼（若提供，元件會跟著跳頁） */
  externalPage?: number;
  /** 強制跳轉用的時間戳（即使頁碼相同也會重新跳轉） */
  externalPageTs?: number;
  /** 頁碼變化時通知父層 */
  onPageChange?: (page: number) => void;
  /** 外部控制的縮放比例（若提供，元件會以此為基準） */
  scale?: number;
  /** 浮水印設定 */
  watermark?: WatermarkConfig | null;
  /** 購書憑證編號（用於替換浮水印文字中的 {voucherCode}） */
  voucherCode?: string | null;
  /** 書本 ID（用於單頁模式 & 螢光筆儲存） */
  bookId?: number;
  /** 是否啟用單頁模式（已拆頁時使用） */
  splitPageMode?: boolean;
  /** 單頁模式下的總頁數 */
  splitTotalPages?: number;
  /** 截圖回調：截取當前頁 canvas 並回傳 base64 dataURL */
  onCapture?: (dataUrl: string) => void;
  /** 觸發截圖的時間戳（每次變化時自動截圖） */
  captureTs?: number;
  /** 是否允許文字選取複製（後台編輯模式使用，預設 false） */
  allowTextSelection?: boolean;
  /** 是否啟用螢光筆模式（Apple Pencil 標記） */
  highlightMode?: boolean;
  /** 螢光筆顏色（預設黃色） */
  highlightColor?: string;
  /** 螢光筆線寬（預設 18） */
  highlightLineWidth?: number;
  /** 筆記工具模式：螢光筆/一般筆/橡皮擦（預設 highlighter） */
  annotationMode?: AnnotationType;
  /** 一般筆顏色（預設黑色） */
  penColor?: string;
  /** 一般筆線寬（預設 3） */
  penLineWidth?: number;
  /** 橡皮擦大小（預設 30） */
  eraserSize?: number;
  /** 橡皮擦顏色筛選：null = 擦除全部，字串 = 只擦該顏色 */
  eraserColor?: string | null;
  /** 當前頁的螢光筆標記（由父層管理） */
  highlights?: HighlightMark[];
  /** 螢光筆標記變更回調（由父層儲存） */
  onHighlightsChange?: (marks: HighlightMark[]) => void;
  /** Undo 撤銷回調（由父層管理 undo stack） */
  onUndo?: () => void;
  /** 拖曳模式：canvas pointer-events 設為 none，讓觸控穿透到 PDF 容器（可拖曳） */
  isPanMode?: boolean;
  /** 拖曳模式變化回調（iPad 雙指縮放自動切換） */
  onPanModeChange?: (isPan: boolean) => void;
  /** 縮放比例變化回調（雙指捏合縮放時通知父層） */
  onScaleChange?: (scale: number) => void;
  /** 截圖函數準備就緒回調（將截圖函數暴露給父層） */
  onCaptureReady?: (captureFn: () => string | null) => void;
  /** 截取目前可視區域純 PDF canvas（不含浮水印）的函數暴露給父層 */
  onViewportCaptureReady?: (captureFn: () => string | null) => void;
  /** 畫重點模式：鎖定 scale=1.0，禁止縮放/拖曳，讓使用者直接在 PDF 上畫 */
  drawingMode?: boolean;
  /** 畫重點模式下，合成 PDF canvas + 筆跡 overlay 的截圖函數暴露給父層 */
  onDrawingCaptureReady?: (captureFn: () => string | null) => void;
  /** PDF 頁面實際位置回報（相對於 PdfViewer 外層容器），用於遮罩對齊 */
  onPdfPageRect?: (rect: { left: number; top: number; width: number; height: number } | null) => void;
  /** 遮罩 overlay：直接將內容疊在 PDF canvas 上方（座標系與 PDF 相同） */
  maskOverlay?: React.ReactNode;
  /** 是否啟用遮罩框選模式（顯示十字游標） */
  isMaskMode?: boolean;
  /** 框選遮罩區域回報（座標為相對於 PDF canvas 的百分比 0-100） */
  onMaskDrawn?: (rect: { x: number; y: number; width: number; height: number }) => void;
  /** 便利貼背景色（預設黃色） */
  stickyNoteColor?: string;
  /** PDF 內容區元素準備就緒回就（暴露 containerRef 給父層，用於正確定位 OcrSelectionBox） */
  onContentAreaReady?: (el: HTMLDivElement | null) => void;
  pageAlignment?: PdfPageAlignment;
  pageMaxWidth?: number;
}

export default function PdfViewer({
  url,
  className = "",
  height,
  showToolbar = true,
  onError,
  externalPage,
  externalPageTs,
  onPageChange,
  scale: externalScale,
  watermark,
  voucherCode,
  bookId,
  splitPageMode = false,
  splitTotalPages,
  onCapture,
  captureTs,
  allowTextSelection = false,
  highlightMode = false,
  highlightColor = "#FFFF00",
  highlightLineWidth = 18,
  annotationMode = "highlighter",
  penColor = "#000000",
  penLineWidth = 3,
  eraserSize = 30,
  eraserColor = null,
  highlights = [],
  onHighlightsChange,
  onUndo,
  isPanMode = false,
  onPanModeChange,
  onScaleChange,
  onCaptureReady,
  onViewportCaptureReady,
  drawingMode = false,
  onDrawingCaptureReady,
  onPdfPageRect,
  maskOverlay,
  isMaskMode = false,
  onMaskDrawn,
  stickyNoteColor = "#FFFF99",
  onContentAreaReady,
  pageAlignment = "center",
  pageMaxWidth,
}: PdfViewerProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [internalScale, setInternalScale] = useState<number>(1.0);
  // 若外部傳入 scale，使用外部的；否則使用內部的
  const scale = externalScale ?? internalScale;
  // 用 ref 追蹤最新 scale，避免雙指縮放的 closure 讀到舊値
  const scaleRef = useRef<number>(scale);
  useEffect(() => { scaleRef.current = scale; }, [scale]);
  // highlights ref 同步：用於 RAF callback 中讀取最新的 highlights
  useEffect(() => { highlightsRef.current = highlights; }, [highlights]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  // 本機檔案覆寫：當遠端 PDF 載入失敗時，用戶可選擇本機檔案來載入
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  // 容器寬度自適應
  const containerRef = useRef<HTMLDivElement>(null);
  const pdfPageRef = useRef<HTMLDivElement>(null); // 指向 PDF Page 渲染容器

  // 螢光筆 canvas overlay（永遠顯示，不管是否在書寫模式）
  const highlightCanvasRef = useRef<HTMLCanvasElement>(null);
  // highlights ref：用於 RAF callback 中讀取最新的 highlights（避免 closure 讀到舊尺寸）
  const highlightsRef = useRef<HighlightMark[]>([]);
  // 當前正在繪製的筆劃（比例座標點序列）
  const isDrawingRef = useRef(false);
  const currentStrokeRef = useRef<{ x: number; y: number }[]>([]);
  // 當前筆劃的唯一 ID（用於重繪時分組，避免 multiply 疊加）
  const currentStrokeIdRef = useRef<string>(`stroke_${Date.now()}_${Math.random()}`);
  // RAF 節流：避免每個 pointermove 都重繪，每個動畫幀只重繪一次（iPad 流暢度關鍵）
  const drawRafRef = useRef<number | null>(null);
  // Shape 繪製起始點（直線/矩形/橢圓）
  const shapeStartRef = useRef<{ x: number; y: number } | null>(null);
  // Shape 預覽（拖曳中即時顯示）
  const [shapePreview, setShapePreview] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  // 編輯中的便利貼 ID
  const [editingStickyId, setEditingStickyId] = useState<string | null>(null);
  // PDF canvas 的實際尺寸（用於座標轉換）
  const [pdfCanvasSize, setPdfCanvasSize] = useState<{ w: number; h: number } | null>(null);
  // highlight canvas 的顯示尺寸（由 ResizeObserver 追蹤，尺寸變化時觸發重繪）
  const [canvasDisplaySize, setCanvasDisplaySize] = useState<{ w: number; h: number } | null>(null);
  // PDF.js canvas 相對於父容器（position:relative div）的精確位置，用於 overlay 對齊
  const [pdfCanvasRect, setPdfCanvasRect] = useState<{ top: number; left: number; w: number; h: number } | null>(null);
  // pdfCanvasRect 的 ref 版本（用於 RAF callback 中讀取最新尺寸，避免 closure 讀到舊尺寸）
  const pdfCanvasRectRef = useRef<{ top: number; left: number; w: number; h: number } | null>(null);
  // 父容器（position:relative div）的 ref，用於計算相對位置
  const pdfRelativeContainerRef = useRef<HTMLDivElement>(null);

  // 回報 PDF 頁面實際位置（給父層用於遮罩對齊）
  useEffect(() => {
    if (!onPdfPageRect) return;
    const container = containerRef.current;
    const pageDiv = pdfRelativeContainerRef.current;
    if (!container || !pageDiv) return;
    const reportRect = () => {
      const containerRect = container.getBoundingClientRect();
      const pageRect = pageDiv.getBoundingClientRect();
      onPdfPageRect({
        left: pageRect.left - containerRect.left + container.scrollLeft,
        top: pageRect.top - containerRect.top + container.scrollTop,
        width: pageRect.width,
        height: pageRect.height,
      });
    };
    reportRect();
    const ro = new ResizeObserver(reportRect);
    ro.observe(pageDiv);
    ro.observe(container);
    container.addEventListener('scroll', reportRect);
    return () => {
      ro.disconnect();
      container.removeEventListener('scroll', reportRect);
    };
  }, [onPdfPageRect]);

  // 輔助函式：檢查 canvas 是否為黑畫面（像素全為 0）
  const isCanvasBlack = (canvas: HTMLCanvasElement): boolean => {
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      // 取樣中間區域 20x20 像素
      const cx = Math.floor(canvas.width / 2);
      const cy = Math.floor(canvas.height / 2);
      const sampleW = Math.min(20, canvas.width);
      const sampleH = Math.min(20, canvas.height);
      const imageData = ctx.getImageData(cx - Math.floor(sampleW / 2), cy - Math.floor(sampleH / 2), sampleW, sampleH);
      const data = imageData.data;
      let totalBrightness = 0;
      for (let i = 0; i < data.length; i += 4) {
        totalBrightness += data[i] + data[i + 1] + data[i + 2];
      }
      // 若平均亮度極低（接近全黑），視為黑畫面
      const avgBrightness = totalBrightness / (data.length / 4 * 3);
      return avgBrightness < 5;
    } catch {
      return false;
    }
  };

  // 截圖函式：直接合成 PDF.js canvas + 螢光筆 overlay canvas（避免 html2canvas 跟蹤導致黑畫面）
  const captureCssSize = useCallback((targetRef: HTMLElement, callback: (dataUrl: string) => void, retryCount = 0) => {
    // 找到 PDF.js 渲染的主 canvas（面積最大的）
    const canvases = Array.from(targetRef.querySelectorAll("canvas")) as HTMLCanvasElement[];
    let mainCanvas: HTMLCanvasElement | null = null;
    let maxArea = 0;
    canvases.forEach(c => {
      // 排除 overlay canvas（我們自己的 highlightCanvasRef）
      if (c === highlightCanvasRef.current) return;
      const area = c.width * c.height;
      if (area > maxArea) { maxArea = area; mainCanvas = c; }
    });

    if (!mainCanvas) {
      // 找不到 canvas，重試
      if (retryCount < 5) {
        setTimeout(() => captureCssSize(targetRef, callback, retryCount + 1), 400);
      }
      return;
    }

    // 檢查主 canvas 是否為黑畫面（PDF.js 尚未繪製完成）
    if (isCanvasBlack(mainCanvas) && retryCount < 5) {
      setTimeout(() => captureCssSize(targetRef, callback, retryCount + 1), 400);
      return;
    }

    try {
      // 建立合成 canvas：大小跟主 canvas 相同
      const outputCanvas = document.createElement("canvas");
      outputCanvas.width = mainCanvas.width;
      outputCanvas.height = mainCanvas.height;
      const ctx = outputCanvas.getContext("2d");
      if (!ctx) { callback(mainCanvas.toDataURL("image/jpeg", 0.92)); return; }

      // 1. 先畫白底
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);

      // 2. 畫上 PDF.js 主 canvas
      ctx.drawImage(mainCanvas, 0, 0);

      // 3. 若有 overlay canvas（螢光筆/筆跡），縮放導相同大小後疊加
      const overlayCanvas = highlightCanvasRef.current;
      if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
        ctx.drawImage(overlayCanvas, 0, 0, outputCanvas.width, outputCanvas.height);
      }

      const dataUrl = outputCanvas.toDataURL("image/jpeg", 0.92);
      callback(dataUrl);
    } catch {
      // 如果合成失敗，直接回傳主 canvas
      try { callback(mainCanvas.toDataURL("image/jpeg", 0.92)); } catch { /* 無法截圖 */ }
    }
  }, [highlightCanvasRef]);

  const captureCurrentPage = useCallback(() => {
    if (!onCapture) return;
    const targetRef = pdfPageRef.current ?? containerRef.current;
    if (!targetRef) return;
    captureCssSize(targetRef, onCapture);
  }, [onCapture, captureCssSize]);

  // 暴露給父層的截圖函數（同步版，優先 canvas.toDataURL，不支援 async fallback）
  const captureForParent = useCallback((): string | null => {
    const targetRef = pdfPageRef.current ?? containerRef.current;
    if (!targetRef) return null;
    const canvases = targetRef.querySelectorAll("canvas");
    let mainCanvas: HTMLCanvasElement | null = null;
    let maxArea = 0;
    canvases.forEach(c => {
      const area = c.width * c.height;
      if (area > maxArea) { maxArea = area; mainCanvas = c; }
    });
    if (!mainCanvas) return null;
    try {
      const dataUrl = (mainCanvas as HTMLCanvasElement).toDataURL("image/png");
      if (dataUrl && dataUrl.length > 5000) return dataUrl;
      return null;
    } catch {
      return null;
    }
  }, []);

  // 將 captureForParent 暴露給父層
  useEffect(() => {
    if (onCaptureReady) {
      onCaptureReady(captureForParent);
    }
  }, [onCaptureReady, captureForParent]);

  // 截取目前可視區域純 PDF canvas（不含浮水印）
  const captureViewportOnly = useCallback((): string | null => {
    const container = containerRef.current;
    if (!container) return null;
    // 找到 PDF.js 渲染的主 canvas（面積最大的，排除 overlay canvas）
    const canvases = Array.from(container.querySelectorAll('canvas')) as HTMLCanvasElement[];
    let mainCanvas: HTMLCanvasElement | null = null;
    let maxArea = 0;
    canvases.forEach(c => {
      if (c === highlightCanvasRef.current) return; // 排除 overlay
      const area = c.width * c.height;
      if (area > maxArea) { maxArea = area; mainCanvas = c; }
    });
    if (!mainCanvas) return null;
    try {
      // 直接回傳整頁 PDF canvas（高解析度，含 DPR，不裁切可視區域）
      // 使用 PNG 格式避免 JPEG 壓縮模糊
      const out = document.createElement('canvas');
      out.width = mainCanvas.width;
      out.height = mainCanvas.height;
      const ctx = out.getContext('2d');
      if (!ctx) return mainCanvas.toDataURL('image/png');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(mainCanvas, 0, 0);
      return out.toDataURL('image/png');
    } catch {
      return null;
    }
  }, [highlightCanvasRef]);

  // 將 captureViewportOnly 暴露給父層
  useEffect(() => {
    if (onViewportCaptureReady) {
      onViewportCaptureReady(captureViewportOnly);
    }
  }, [onViewportCaptureReady, captureViewportOnly]);
  // 將 containerRef 暴露給父層（用於正確定位 OcrSelectionBox）
  useEffect(() => {
    if (onContentAreaReady) {
      onContentAreaReady(containerRef.current);
    }
    return () => {
      if (onContentAreaReady) onContentAreaReady(null);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onContentAreaReady]);

  // 畫重點模式：合成 PDF canvas + 筆跡 overlay（高解析度，不含浮水印）
  const captureWithHighlights = useCallback((): string | null => {
    const container = pdfPageRef.current ?? containerRef.current;
    if (!container) return null;
    // 找到 PDF.js 渲染的主 canvas（面積最大的，排除 overlay canvas）
    const canvases = Array.from(container.querySelectorAll('canvas')) as HTMLCanvasElement[];
    let mainCanvas: HTMLCanvasElement | null = null;
    let maxArea = 0;
    canvases.forEach(c => {
      if (c === highlightCanvasRef.current) return;
      const area = c.width * c.height;
      if (area > maxArea) { maxArea = area; mainCanvas = c; }
    });
    if (!mainCanvas) return null;
    try {
      // 建立合成 canvas（使用 PDF.js canvas 的原始像素尺寸，含 DPR）
      const outputCanvas = document.createElement('canvas');
      outputCanvas.width = mainCanvas.width;
      outputCanvas.height = mainCanvas.height;
      const ctx = outputCanvas.getContext('2d');
      if (!ctx) return mainCanvas.toDataURL('image/jpeg', 0.95);
      // 1. 白底
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
      // 2. PDF 內容
      ctx.drawImage(mainCanvas, 0, 0);
      // 3. 筆跡 overlay（縮放到相同大小）
      const overlayCanvas = highlightCanvasRef.current;
      if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
        ctx.drawImage(overlayCanvas, 0, 0, outputCanvas.width, outputCanvas.height);
      }
      return outputCanvas.toDataURL('image/png');
    } catch {
      try { return mainCanvas.toDataURL('image/png'); } catch { return null; }
    }
  }, []);

  // 將 captureWithHighlights 暴露給父層
  useEffect(() => {
    if (onDrawingCaptureReady) {
      onDrawingCaptureReady(captureWithHighlights);
    }
  }, [onDrawingCaptureReady, captureWithHighlights]);

  // 畫重點模式：強制 scale=1.0（當 drawingMode 開啟時）
  useEffect(() => {
    if (drawingMode) {
      setInternalScale(1.0);
      onScaleChange?.(1.0);
    }
  }, [drawingMode]);

  // 當 captureTs 變化時自動截圖（使用 useRef 記錄上次的値，避免元件挂載時自動觸發）
  const prevCaptureTsRef = useRef<number>(captureTs ?? 0);
  // pendingCapture: 等待 PDF 渲染完成後立即截圖（不依賴固定等待時間）
  const pendingCaptureRef = useRef<boolean>(false);
  useEffect(() => {
    // 只在値真正變化時才截圖（不是初始挂載）
    if (captureTs && captureTs > 0 && captureTs !== prevCaptureTsRef.current) {
      prevCaptureTsRef.current = captureTs;
      // 設定 pending 標記：等 PDF 渲染完成後立即截圖
      pendingCaptureRef.current = true;
      // 同時保留延遲 fallback：若 2 秒內 PDF 沒有重新渲染（同頁未變），則直接截圖
      const timer = setTimeout(() => {
        if (pendingCaptureRef.current) {
          pendingCaptureRef.current = false;
          // 若仍在縮放中，再延遲 1 秒後重試（縮放結束後再截圖）
          if (isScalingRef.current) {
            setTimeout(() => captureCurrentPage(), 1000);
          } else {
            captureCurrentPage();
          }
        }
      }, 2000);
      return () => clearTimeout(timer);
    }
    // 更新 ref（包括初始化）
    prevCaptureTsRef.current = captureTs ?? 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captureTs]);

  const [containerWidth, setContainerWidth] = useState<number>(800);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.round(entry.contentRect.width);
        if (w > 0) {
          setContainerWidth(prev => Math.abs(prev - w) > 1 ? w : prev);
        }
      }
    });
    observer.observe(el);
    setContainerWidth(Math.round(el.clientWidth) || 800);
    return () => observer.disconnect();
  }, []);

  // 頁碼輸入框的本地狀態（讓使用者輸入時不立即跳頁）
  const [pageInput, setPageInput] = useState<string>("");
  const pageJustifyContent = pageAlignment === "left"
    ? "flex-start"
    : pageAlignment === "right"
    ? "flex-end"
    : "center";
  // 同步 pageNumber 到 pageInput（外部跳頁時更新輸入框）
  useEffect(() => {
    setPageInput(String(pageNumber));
  }, [pageNumber]);

  // splitPageMode 下的有效總頁數：優先用父層傳入的 splitTotalPages，否則 fallback 到 numPages
  // 注意：splitPageMode 下每頁是獨立單頁 PDF，numPages 永遠是 1，所以必須用 splitTotalPages
  const effectiveTotalPages = splitPageMode ? (splitTotalPages ?? numPages) : numPages;

  // 頁碼輸入框：按 Enter 或 blur 時跳頁
  const commitPageInput = useCallback(() => {
    const val = parseInt(pageInput, 10);
    if (!isNaN(val) && val >= 1 && val <= effectiveTotalPages) {
      setPageNumber(val);
      onPageChange?.(val);
    } else {
      // 無效輸入：還原為當前頁碼
      setPageInput(String(pageNumber));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageInput, effectiveTotalPages, pageNumber, onPageChange]);

  // Ctrl+Z 鍵盤監聽：在 highlightMode 下撤銷最後一筆
  // 鍵盤左右鍵跳頁（避免在 input 元素內觸發）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+Z：只在 highlightMode 下撤銷
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        if (highlightMode) {
          e.preventDefault();
          onUndo?.();
        }
        return;
      }
      // 左右鍵跳頁：不在 input/textarea 內時才觸發
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = Math.max(pageNumber - 1, 1);
        setPageNumber(next);
        onPageChange?.(next);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = Math.min(pageNumber + 1, effectiveTotalPages);
        setPageNumber(next);
        onPageChange?.(next);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [highlightMode, onUndo, pageNumber, effectiveTotalPages, onPageChange]);

  // 雙指快速點擊（tap）Undo：在 highlightMode 下偵測雙指同時觸碰
  const lastTwoFingerTapRef = useRef<number>(0);

  // 縮放狀態：縮放期間隱藏 canvas overlay，避免閃爍和跑位
  const [isScaling, setIsScaling] = useState(false);
  // isScalingRef：同步追蹤縮放狀態（供截圖邏輯使用，不依賴 state 更新時機）
  const isScalingRef = useRef(false);
  const scalingEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 用 ref 追蹤最新的 redrawHighlights（避免 timer closure 讀到舊版本）
  const redrawHighlightsRef = useRef<(() => void) | null>(null);
  // onScaleChange 節流：避免 PDF.js 過於頻繁重新渲染
  const lastScaleChangeTimeRef = useRef<number>(0);
  const pendingScaleRef = useRef<number | null>(null);
  const scaleThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 外部頁碼同步（使用 ts 時間戳允許強制跳轉）
  useEffect(() => {
    if (externalPage !== undefined) {
      setPageNumber(externalPage);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPage, externalPageTs]);

  // 使用代理 API 來載入 PDF，繞過 CORS 限制
  const proxyUrl = useMemo(() => {
    // 本機檔案覆寫：當用戶選擇本機檔案後，優先使用 blob URL
    if (localBlobUrl) return localBlobUrl;
    if (!url) return null;
    // blob: / data: URL（本機檔案）直接使用，不走 proxy
    if (url.startsWith("blob:") || url.startsWith("data:")) {
      return url;
    }
    if (url.startsWith("/") || url.includes("/api/pdf-proxy")) {
      return url;
    }
    // 公開 CDN（cloudfront.net 等）直接使用原始 URL，不走後端代理
    // 這類 URL 是公開的，瀏覽器可以直接存取，不需要繞過 CORS
    const skipProxyDomains = [
      'cloudfront.net',
      'amazonaws.com',
      'storage.googleapis.com',
      'blob.core.windows.net',
    ];
    try {
      const hostname = new URL(url).hostname;
      if (skipProxyDomains.some(d => hostname.endsWith(d))) {
        return url;
      }
    } catch {}
    return `/api/pdf-proxy?url=${encodeURIComponent(url)}`;
  }, [url, localBlobUrl]);

  // 單頁模式：載入當前頁的單頁 PDF URL
  // 單頁 URL 狀態
  const [singlePageUrl, setSinglePageUrl] = useState<string | null>(null);
  const [singlePageLoading, setSinglePageLoading] = useState(false);
  // 翻頁時保留上一頁的快照，避免空白閃爍
  const [prevPageSnapshot, setPrevPageSnapshot] = useState<string | null>(null);
  const [pageLoadProgress, setPageLoadProgress] = useState(0);
  const pageLoadTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // 預載快取：pageNumber -> proxyUrl
  const pageUrlCacheRef = useRef<Map<number, string>>(new Map());
  const prefetchedPageUrlsRef = useRef<Set<string>>(new Set());
  const preloadLinkRefs = useRef<HTMLLinkElement[]>([]);

  // 取得單頁 URL 的輔助函式（帶快取）
  const fetchPageUrl = useCallback(async (pNum: number): Promise<string | null> => {
    if (!bookId) return null;
    const cached = pageUrlCacheRef.current.get(pNum);
    if (cached) return cached;
    try {
      const r = await fetch(`/api/trpc/smartBookAdmin.getBookPageUrl?input=${encodeURIComponent(JSON.stringify({ json: { bookId, pageNumber: pNum } }))}`)
      const data = await r.json();
      const pageUrl = data?.result?.data?.json?.url;
      if (pageUrl) {
        const proxyPageUrl = `/api/pdf-proxy?url=${encodeURIComponent(pageUrl)}`;
        pageUrlCacheRef.current.set(pNum, proxyPageUrl);
        return proxyPageUrl;
      }
    } catch {}
    return null;
  }, [bookId]);

  const preloadPageAsset = useCallback((pageUrl: string | null) => {
    if (!pageUrl || typeof document === "undefined" || prefetchedPageUrlsRef.current.has(pageUrl)) {
      return;
    }

    prefetchedPageUrlsRef.current.add(pageUrl);

    const link = document.createElement("link");
    link.rel = "prefetch";
    link.as = "fetch";
    link.href = pageUrl;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
    preloadLinkRefs.current.push(link);

    fetch(pageUrl, { cache: "force-cache" }).catch(() => undefined);
  }, []);

  useEffect(() => {
    return () => {
      preloadLinkRefs.current.forEach(link => link.remove());
      preloadLinkRefs.current = [];
    };
  }, []);

  // 在 splitPageMode 下，當頁碼變化時載入對應單頁 PDF
  useEffect(() => {
    if (!splitPageMode || !bookId) return;

    // 翻頁前：先抓取當前頁面的 canvas 內容作為快照
    const pdfCanvas = pdfPageRef.current?.querySelector('canvas') as HTMLCanvasElement | null;
    if (pdfCanvas) {
      try {
        const snap = pdfCanvas.toDataURL('image/jpeg', 0.7);
        setPrevPageSnapshot(snap);
      } catch { setPrevPageSnapshot(null); }
    }

    // 啟動進度條動畫：0 → 85% 在 1.5 秒內（剩下 15% 等實際載入完成）
    setPageLoadProgress(0);
    if (pageLoadTimerRef.current) clearInterval(pageLoadTimerRef.current);
    const startTime = Date.now();
    pageLoadTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(85, (elapsed / 1500) * 85);
      setPageLoadProgress(progress);
      if (progress >= 85) {
        if (pageLoadTimerRef.current) clearInterval(pageLoadTimerRef.current);
      }
    }, 50);

    setSinglePageLoading(true);
    setSinglePageUrl(null);
    fetchPageUrl(pageNumber)
      .then(url => {
        setSinglePageUrl(url);
      })
      .catch(() => setSinglePageUrl(null))
      .finally(() => setSinglePageLoading(false));

    // 背景預載前後各 1 頁，避免一次抓太多頁反而拖慢目前頁。
    const preloadPages = [pageNumber - 1, pageNumber + 1].filter(
      p => p >= 1 && (!numPages || p <= numPages)
    );
    preloadPages.forEach(p => {
      // 只預載尚未快取的頁面
      if (!pageUrlCacheRef.current.has(p)) {
        fetchPageUrl(p).then(url => {
          preloadPageAsset(url);
        });
      } else {
        preloadPageAsset(pageUrlCacheRef.current.get(p) ?? null);
      }
    });
  }, [splitPageMode, bookId, pageNumber, numPages, fetchPageUrl, preloadPageAsset]);

  const onDocumentLoadSuccess = useCallback(
    ({ numPages }: { numPages: number }) => {
      setNumPages(numPages);
      // 如果有外部指定頁碼，載入完成後跳到該頁；否則從第 1 頁開始
      if (externalPage && externalPage > 1) {
        setPageNumber(externalPage);
      } else {
        setPageNumber(1);
      }
      setLoading(false);
      setError(null);
    },
    [externalPage]
  );

  const onDocumentLoadError = useCallback(
    (error: Error) => {
      console.error("PDF 載入錯誤:", error);
      setLoading(false);
      setError("無法載入 PDF 檔案");
      onError?.(error);
    },
    [onError]
  );

  const goToPrevPage = () => {
    const next = Math.max(pageNumber - 1, 1);
    setPageNumber(next);
    onPageChange?.(next);
  };

  const goToNextPage = () => {
    const next = Math.min(pageNumber + 1, effectiveTotalPages);
    setPageNumber(next);
    onPageChange?.(next);
  };

  const MAX_SCALE = 3.0; // 最大 300%
  const MIN_SCALE = 0.5; // 最小 50%
  const triggerZoom = (next: number) => {
    setIsScaling(true);
    isScalingRef.current = true;
    setInternalScale(next);
    onScaleChange?.(next);
    // 縮放按鈕：主要由 onRenderSuccess 觸發更新，以下為 fallback（防止 onRenderSuccess 沒有觸發）
    if (scalingEndTimerRef.current) clearTimeout(scalingEndTimerRef.current);
    scalingEndTimerRef.current = setTimeout(() => {
      // 若 onRenderSuccess 已經解除 isScaling，就不需要再執行
      if (!isScalingRef.current) return;
      const delays = [0, 200, 500];
      delays.forEach(delay => setTimeout(() => updatePdfCanvasRect(0), delay));
      setTimeout(() => {
        redrawHighlightsRef.current?.();
        setIsScaling(false);
        isScalingRef.current = false;
        scalingEndTimerRef.current = null;
      }, 600);
    }, 1500);
  };
  const zoomIn = () => {
    // 用 scale（externalScale ?? internalScale）計算，避免外部調整後 internalScale 與 scale 不同步
    const next = Math.min(Math.round((scale + 0.1) * 10) / 10, MAX_SCALE);
    triggerZoom(next);
  };
  const zoomOut = () => {
    const next = Math.max(Math.round((scale - 0.1) * 10) / 10, MIN_SCALE);
    triggerZoom(next);
  };
  const resetZoom = () => {
    triggerZoom(1.0);
  };

  // 計算實際渲染寬度：容器寬度 * scale（留 8px padding 兩側）
  const pageBaseWidth = pageMaxWidth
    ? Math.min(containerWidth - 8, pageMaxWidth)
    : containerWidth - 8;
  const renderWidth = Math.max(200, pageBaseWidth * scale);

  // Touch swipe 手勢翻頁（PAD 友善）
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const pinchStartDist = useRef<number | null>(null);
  const pinchStartScale = useRef<number>(1);
  // 雙指步進縮放：記錄上次觸發步進的距離，避免連續累積
  const pinchLastStepDist = useRef<number | null>(null);
  const getTouchDist = (touches: React.TouchList) => {
    if (touches.length < 2) return null;
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      // 雙指快速點擊 Undo：兩指距離 < 60px（點擊，非縮放）且在 highlightMode 下
      if (highlightMode) {
        const dist = getTouchDist(e.touches);
        if (dist !== null && dist < 60) {
          const now = Date.now();
          // 防止連續觸發：300ms 內只觸發一次
          if (now - lastTwoFingerTapRef.current > 300) {
            lastTwoFingerTapRef.current = now;
            onUndo?.();
          }
          return;
        }
        // 雙指縮放開始：自動切換到拖曳模式（讓 canvas 不攔截觸控）
        onPanModeChange?.(true);
      }
      // 雙指縮放開始
      pinchStartDist.current = getTouchDist(e.touches);
      pinchLastStepDist.current = null; // 重置步進基準
      pinchStartScale.current = scale;
      touchStartX.current = null;
      return;
    }
    // 螢光筆模式下手指不翹頁（Apple Pencil 由 pointer events 處理）
    if (highlightMode) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDist.current !== null) {
      e.preventDefault();
      // 畫重點模式：禁止縮放
      if (drawingMode) return;
      const dist = getTouchDist(e.touches);
      if (dist === null) return;

      // 步進式縮放：以上次觸發步進的距離為基準
      // 兩指距離變化超過閾値（約 8% 的距離變化）才觸發一次 10% 步進
      const lastDist = pinchLastStepDist.current ?? pinchStartDist.current;
      const changeRatio = dist / lastDist;
      const STEP_THRESHOLD = 0.08; // 距離變化超過 8% 才觸發
      const STEP_SIZE = 0.10;      // 每步 10%

      // 用 scaleRef.current 讀取最新 scale，避免雙指縮放 closure 讀到舊値
      const currentScale = scaleRef.current;
      let newScale = currentScale;
      if (changeRatio > 1 + STEP_THRESHOLD) {
        // 兩指張開：放大 10%
        newScale = Math.min(2.0, currentScale + STEP_SIZE); // 最大 200%
        pinchLastStepDist.current = dist;
      } else if (changeRatio < 1 - STEP_THRESHOLD) {
        // 兩指小小：縮小 10%
        newScale = Math.max(0.5, currentScale - STEP_SIZE); // 最小 50%
        pinchLastStepDist.current = dist;
      } else {
        // 尚未達到閾値，不觸發縮放
        return;
      }

      if (newScale === currentScale) return; // 已經到達極限

      // 縮放期間標記 isScaling（隱藏 overlay 避免閃爍）
      setIsScaling(true);
      isScalingRef.current = true;
      // 重置縮放結束計時器
      if (scalingEndTimerRef.current) clearTimeout(scalingEndTimerRef.current);
      scalingEndTimerRef.current = setTimeout(() => {
        // 縮放結束：更新 canvas 位置後再顯示 overlay
        const delays = [100, 300, 600, 1000];
        delays.forEach(delay => setTimeout(() => updatePdfCanvasRect(0), delay));
        // 在顯示 overlay 前強制用最新尺寸重繪筆跡（避免筆跡位置不對）
        setTimeout(() => {
          redrawHighlightsRef.current?.();
          setIsScaling(false);
          isScalingRef.current = false;
          // 縮放完成後，若有 pending 截圖請求，立即執行
          if (pendingCaptureRef.current) {
            pendingCaptureRef.current = false;
            setTimeout(() => captureCurrentPage(), 150);
          }
        }, 700);
        // 1000ms 後再重繪一次（確保 PDF.js 完全渲染後筆跡正確）
        setTimeout(() => redrawHighlightsRef.current?.(), 1100);
      }, 300);

      // 更新 scale：同時更新 ref（避免下次觸發前等待 state 更新）
      scaleRef.current = newScale;
      setInternalScale(newScale);
      onScaleChange?.(newScale);
    }
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2 && pinchStartDist.current !== null) {
      pinchStartDist.current = null;
      // 縮放結束：通知父層最終 scale
      if (pendingScaleRef.current !== null) {
        onScaleChange?.(pendingScaleRef.current);
        pendingScaleRef.current = null;
      }
      if (scaleThrottleTimerRef.current) {
        clearTimeout(scaleThrottleTimerRef.current);
        scaleThrottleTimerRef.current = null;
      }
      // 縮放結束：恢復書寫模式
      if (highlightMode) onPanModeChange?.(false);
      return;
    }
    if (highlightMode || drawingMode) return;
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    const dy = e.changedTouches[0].clientY - touchStartY.current;
    // 只有水平滑動距離 > 50px 且水平位移大於垂直位移時才翹頁
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) {
        // 右滑：下一頁（Apple Pencil 往右翻頁）
        const next = Math.min(pageNumber + 1, effectiveTotalPages);
        setPageNumber(next);
        onPageChange?.(next);
      } else {
        // 左滑：上一頁
        const next = Math.max(pageNumber - 1, 1);
        setPageNumber(next);
        onPageChange?.(next);
      }
    }
    touchStartX.current = null;
    touchStartY.current = null;
  };

  // ===== 螢光筆 canvas overlay 邏輯 =====

  // 用 ResizeObserver 追蹤 PDF.js 渲染的主 canvas 的實際位置和尺寸
  // 讓 canvas overlay 可以精確對齊 PDF 頁面（不管縮放比例是多少）
  const updatePdfCanvasRect = useCallback((retryCount = 0) => {
    const container = pdfRelativeContainerRef.current;
    if (!container) return;
    const canvases = container.querySelectorAll('canvas');
    if (!canvases.length) {
      if (retryCount < 5) setTimeout(() => updatePdfCanvasRect(retryCount + 1), 100);
      return;
    }
    let mainCanvas: HTMLCanvasElement | null = null;
    let maxArea = 0;
    canvases.forEach(c => {
      // 排除 highlightCanvasRef（overlay canvas）：縮小後 overlay canvas 保留舊尺寸，會誤被当成最大 canvas
      if (c === highlightCanvasRef.current) return;
      const rect = c.getBoundingClientRect();
      const area = rect.width * rect.height;
      if (area > maxArea) { maxArea = area; mainCanvas = c; }
    });
    if (!mainCanvas) return;
    // 用 getBoundingClientRect 取得顯示尺寸（含 CSS 縮放）
    const canvasRect = mainCanvas.getBoundingClientRect();
    if (canvasRect.width === 0 || canvasRect.height === 0) {
      if (retryCount < 8) setTimeout(() => updatePdfCanvasRect(retryCount + 1), 80);
      return;
    }
    // 用 getBoundingClientRect 差值法計算 canvas 相對於 pdfPageRef 的位置
    // canvas 和 pdfPageRef 都在同一個 scroll 容器內，scroll 時兩者同步移動，差值不受 scroll 影響
    const pageRef = pdfPageRef.current;
    const pageRect = pageRef ? pageRef.getBoundingClientRect() : container.getBoundingClientRect();
    const relTop = canvasRect.top - pageRect.top;
    const relLeft = canvasRect.left - pageRect.left;
    const newRect = {
      top: relTop,
      left: relLeft,
      w: canvasRect.width,
      h: canvasRect.height,
    };
    pdfCanvasRectRef.current = newRect; // 同步更新 ref（RAF callback 可即時讀取）
    setPdfCanvasRect(newRect);
    setPdfCanvasSize({ w: canvasRect.width, h: canvasRect.height });
    setCanvasDisplaySize({ w: canvasRect.width, h: canvasRect.height });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // MutationObserver：監聴 PDF 渲染完成（canvas 新增或屬性變化時更新位置）
  useEffect(() => {
    const container = pdfRelativeContainerRef.current;
    if (!container) return;
    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      // 用 rAF 確保瀏覽器 layout 完成後再讀取位置
      rafId = requestAnimationFrame(() => {
        rafId = requestAnimationFrame(() => {
          updatePdfCanvasRect(0);
        });
      });
    };
    const mutObs = new MutationObserver(scheduleUpdate);
    mutObs.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['width', 'height', 'style'] });
    // ResizeObserver：監聴 canvas 尺寸變化（縮放時觸發）
    const resObs = new ResizeObserver(scheduleUpdate);
    resObs.observe(container);
    // 監聴容器內所有 canvas（直接追蹤 canvas 尺寸變化）
    const observeCanvases = () => {
      container.querySelectorAll('canvas').forEach(c => resObs.observe(c));
    };
    observeCanvases();
    // 初始化
    scheduleUpdate();
    return () => {
      mutObs.disconnect();
      resObs.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [updatePdfCanvasRect]);

  // 當 scale 變化時重新計算（縮放按鈕會觸發）
  // PDF.js 重新渲染需要時間，特別是縮小時舊 canvas 被移除後新 canvas 還沒有尺寸
  // 用多次延遲確保捕捉到渲染完成的狀態
  useEffect(() => {
    const timers = [
      setTimeout(() => updatePdfCanvasRect(0), 100),
      setTimeout(() => updatePdfCanvasRect(0), 300),
      setTimeout(() => updatePdfCanvasRect(0), 600),
    ];
    return () => timers.forEach(clearTimeout);
  }, [scale, updatePdfCanvasRect]);

  // IntersectionObserver：偵測 PdfViewer 元素從不可見變成可見（如 display:none 切換回來）
  // 觸發時重新計算 pdfCanvasRect，確保筆跡正確顯示
  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;
    let wasInvisible = false;
    const obs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && wasInvisible) {
          // 元素重新可見：重新計算 pdfCanvasRect 並觸發重繪
          setTimeout(() => updatePdfCanvasRect(0), 50);
          setTimeout(() => updatePdfCanvasRect(0), 200);
        }
        wasInvisible = !entry.isIntersecting;
      }
    }, { threshold: 0 });
    obs.observe(container);
    return () => obs.disconnect();
  }, [updatePdfCanvasRect]);

  // iPad 直式/橫式切換時重新計算 pdfCanvasRect
  // orientationchange 觸發後需稍延，等待瀏覽器完成 layout 再計算
  useEffect(() => {
    const handleOrientationChange = () => {
      // 旋轉後等待 300ms 讓瀏覽器完成 layout，再重計算多次確保捕捉到最終尺寸
      setTimeout(() => updatePdfCanvasRect(0), 300);
      setTimeout(() => updatePdfCanvasRect(0), 600);
      setTimeout(() => updatePdfCanvasRect(0), 1000);
    };
    const handleResize = () => {
      // resize 包含 iPad 旋轉、分割視圖變化等情況
      updatePdfCanvasRect(0);
    };
    window.addEventListener('orientationchange', handleOrientationChange);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.removeEventListener('resize', handleResize);
    };
  }, [updatePdfCanvasRect]);

  // 取得 highlight canvas 的實際顯示尺寸
  // 直接讀 overlay canvas 的 offsetWidth/offsetHeight（即時，不需等 pdfCanvasRect 更新）
  // overlay 是 width:100%; height:100% 覆蓋 PDF canvas，尺寸永遠和 PDF canvas 一致
  const getCanvasPixelSize = () => {
    const canvas = highlightCanvasRef.current;
    if (canvas && canvas.offsetWidth > 0 && canvas.offsetHeight > 0) {
      return { w: canvas.offsetWidth, h: canvas.offsetHeight };
    }
    // fallback：用 PDF.js canvas 的 getBoundingClientRect
    const pdfCanvases = pdfPageRef.current?.querySelectorAll('canvas');
    if (pdfCanvases && pdfCanvases.length > 0) {
      let mainCanvas: HTMLCanvasElement | null = null;
      let maxArea = 0;
      pdfCanvases.forEach(c => {
        const area = c.offsetWidth * c.offsetHeight;
        if (area > maxArea) { maxArea = area; mainCanvas = c; }
      });
      if (mainCanvas && mainCanvas !== canvas) {
        const rect = mainCanvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) return { w: rect.width, h: rect.height };
      }
    }
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return { w: rect.width, h: rect.height };
    }
    return null;
  };

  // 在 highlightMode 下，只對 canvas（書寫層）加入 non-passive touchstart/touchmove
  // 不加在 container 上，讓容器保持可單指滾動（放大後可上下拖曳）
  useEffect(() => {
    if (!highlightMode) return;
    const canvas = highlightCanvasRef.current;
    // 只在 canvas 上阻止預設行為（防止 iOS 選取/縮放），container 保持可滾動
    const preventDefault = (e: TouchEvent) => {
      // 雙指縮放（2 個觸控點）交給 handleTouchStart/Move 處理，不在此阻止
      if (e.touches.length === 1) e.preventDefault();
    };
    const opts = { passive: false } as AddEventListenerOptions;
    canvas?.addEventListener('touchstart', preventDefault, opts);
    canvas?.addEventListener('touchmove', preventDefault, opts);
    return () => {
      canvas?.removeEventListener('touchstart', preventDefault);
      canvas?.removeEventListener('touchmove', preventDefault);
    };
  }, [highlightMode]);

  // ─── Catmull-Rom 貝茲曲線繪製輔助（同 DrawingCanvas，讓書寫流暢圓順）
  const drawStrokeGroup = (ctx: CanvasRenderingContext2D, marks: HighlightMark[], size: { w: number; h: number }) => {
    if (marks.length === 0) return;
    const first = marks[0];
    const markType = first.type ?? "highlighter";
    // 線寬比例：以 800px 為基準（常見 iPad 寬度），讓線寬在不同縮放下相對一致
    const lw = first.lineWidth * (size.w / 800);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // 幾何圖形：直線/矩形/橢圓（只用第一個 mark 的 x0,y0,x1,y1）
    if (markType === "line" || markType === "rect" || markType === "ellipse") {
      const x0 = first.x0 * size.w, y0 = first.y0 * size.h;
      const x1 = first.x1 * size.w, y1 = first.y1 * size.h;
      ctx.globalAlpha = 1;
      ctx.strokeStyle = first.color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      if (markType === "line") {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      } else if (markType === "rect") {
        ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      } else { // ellipse
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
        if (rx > 0 && ry > 0) ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    // sticky 便利貼：不在 canvas 上繪（由 DOM overlay 處理）
    if (markType === "sticky") { ctx.restore(); return; }

    if (markType === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(0,0,0,1)";
      ctx.lineWidth = lw;
    } else if (markType === "pen") {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = first.color;
      ctx.lineWidth = lw;
    } else {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = first.color;
      ctx.lineWidth = lw;
    }
    // 收集所有點（x0,y0 of first + all x1,y1）
    const pts: { x: number; y: number }[] = [
      { x: marks[0].x0 * size.w, y: marks[0].y0 * size.h },
      ...marks.map(m => ({ x: m.x1 * size.w, y: m.y1 * size.h })),
    ];
    if (pts.length < 2) { ctx.restore(); return; }
    if (pts.length === 2) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.stroke();
      ctx.restore();
      return;
    }
    // Catmull-Rom 轉 Bezier（虛擬首尾點）
    const p = [
      { x: pts[0].x * 2 - pts[1].x, y: pts[0].y * 2 - pts[1].y },
      ...pts,
      { x: pts[pts.length-1].x * 2 - pts[pts.length-2].x, y: pts[pts.length-1].y * 2 - pts[pts.length-2].y },
    ];
    ctx.beginPath();
    ctx.moveTo(p[1].x, p[1].y);
    for (let i = 1; i < p.length - 2; i++) {
      const p0 = p[i-1], p1 = p[i], p2 = p[i+1], p3 = p[i+2];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
    }
    ctx.stroke();
    ctx.restore();
  };

  // 重繪所有已儲存的筆跡標記到 overlay canvas
  // 直接在 overlay canvas 上重繪，不需要離屏 canvas 和 PNG 圖片
  const redrawHighlights = useCallback(() => {
    const canvas = highlightCanvasRef.current;
    if (!canvas) return;
    // 優先用 pdfCanvasRect（縮放後立即反映新尺寸）
    const size = pdfCanvasRect && pdfCanvasRect.w > 0 && pdfCanvasRect.h > 0
      ? { w: pdfCanvasRect.w, h: pdfCanvasRect.h }
      : getCanvasPixelSize();
    if (!size || size.w === 0 || size.h === 0) return;
    const dpr = window.devicePixelRatio || 1;
    // 確保 canvas 像素尺寸和顯示尺寸一致
    const targetW = Math.round(size.w * dpr);
    const targetH = Math.round(size.h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    // 按 strokeId 分組，讓同一筆劃的所有線段用 Catmull-Rom 貝茲曲線畫完
    const strokeGroups = new Map<string, HighlightMark[]>();
    let fallbackId = 0;
    for (const mark of highlights) {
      const sid = mark.strokeId ?? `_solo_${fallbackId++}`;
      if (!strokeGroups.has(sid)) strokeGroups.set(sid, []);
      strokeGroups.get(sid)!.push(mark);
    }
    for (const [, marks] of strokeGroups) {
      drawStrokeGroup(ctx, marks, size);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlights, pdfCanvasRect]);

  // 用 ref 追蹤最新的 redrawHighlights（避免 timer closure 讀到舊版本）
  useEffect(() => {
    redrawHighlightsRef.current = redrawHighlights;
  }, [redrawHighlights]);

  // 當 highlights 或 pdfCanvasRect 變化時，立即重繪 canvas
  // 不需延遲：highlights 更新後立即重繪，避免抬筆後筆跡消失的空窗期
  useEffect(() => {
    redrawHighlights();
  }, [highlights, pdfCanvasRect, redrawHighlights]);

  // 取得 canvas 相對座標（比例 0-1）
  // 關鍵：除數必須使用 pdfCanvasRect.w/h（與 drawStrokeGroup 的 size.w/h 完全相同的基準）
  // 偏移量（left/top）用 overlay canvas 自身的 getBoundingClientRect（確保 pointer 事件座標正確）
  // 這樣書寫座標和繪製座標使用完全一致的尺寸基準，避免 iPad 上 CSS 像素不一致導致的偏移
  const getRelativePos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = highlightCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    // 優先用 pdfCanvasRect 的 w/h 作為除數（與 drawStrokeGroup 使用同一基準）
    // 若 pdfCanvasRect 尚未初始化，fallback 到 rect.width/height
    const sizeW = (pdfCanvasRectRef.current && pdfCanvasRectRef.current.w > 0)
      ? pdfCanvasRectRef.current.w
      : (rect.width > 0 ? rect.width : null);
    const sizeH = (pdfCanvasRectRef.current && pdfCanvasRectRef.current.h > 0)
      ? pdfCanvasRectRef.current.h
      : (rect.height > 0 ? rect.height : null);
    if (!sizeW || !sizeH) return null;
    return {
      x: (e.clientX - rect.left) / sizeW,
      y: (e.clientY - rect.top) / sizeH,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!highlightMode) return;
    e.preventDefault();
    // 允許手指（touch）、Apple Pencil（pen）、滑鼠（mouse）都能繪圖
    // 但若是 touch 且有多個觸控點（雙指縮放），不繪圖
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    currentStrokeIdRef.current = `stroke_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const pos = getRelativePos(e);
    if (!pos) return;
    // 便利貼：點擊即新增
    if (annotationMode === "sticky") {
      isDrawingRef.current = false;
      const sid = currentStrokeIdRef.current;
      const stickyMark: HighlightMark = {
        x0: pos.x, y0: pos.y, x1: pos.x + 0.18, y1: pos.y + 0.12,
        color: stickyNoteColor, lineWidth: 1,
        type: "sticky",
        strokeId: sid,
        text: "",
        stickyColor: stickyNoteColor,
        collapsed: false,
      };
      onHighlightsChange?.([...highlights, stickyMark]);
      setEditingStickyId(sid);
      return;
    }
    // 幾何圖形：記錄起始點
    if (annotationMode === "line" || annotationMode === "rect" || annotationMode === "ellipse") {
      shapeStartRef.current = pos;
      setShapePreview({ x0: pos.x, y0: pos.y, x1: pos.x, y1: pos.y });
      return;
    }
    currentStrokeRef.current = [pos];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!highlightMode) return;
    e.preventDefault();
    const pos = getRelativePos(e);
    // 幾何圖形拖曳預覽
    if ((annotationMode === "line" || annotationMode === "rect" || annotationMode === "ellipse") && shapeStartRef.current && pos) {
      setShapePreview({ x0: shapeStartRef.current.x, y0: shapeStartRef.current.y, x1: pos.x, y1: pos.y });
      return;
    }
    if (!isDrawingRef.current || !pos) return;
    const stroke = currentStrokeRef.current;
    // 最小距離過濾：避免輕微抖動產生很多極短線段看起來像點
    // 0.003 = 0.3% 的相對座標，在 800px 寬的 canvas 上約 2.4px
    const MIN_MOVE = 0.003;
    if (stroke.length > 0) {
      const last = stroke[stroke.length - 1];
      const dx = pos.x - last.x;
      const dy = pos.y - last.y;
      if (Math.sqrt(dx * dx + dy * dy) < MIN_MOVE) return;
    }
    stroke.push(pos);
    if (stroke.length < 2) return;
    // RAF 節流：避免每個 pointermove 都重繪，每個動畫幀只重繪一次（iPad 流暢度關鍵）
    if (drawRafRef.current !== null) return; // 已有待執行的 RAF，跳過
    drawRafRef.current = requestAnimationFrame(() => {
      drawRafRef.current = null;
      // 在 overlay canvas 上重繪：歷史筆跡 + 當前筆劃
      const canvas = highlightCanvasRef.current;
      if (!canvas) return;
      // 優先用 pdfCanvasRectRef（RAF callback 中可即時讀取最新尺寸）
      const size = (pdfCanvasRectRef.current && pdfCanvasRectRef.current.w > 0 && pdfCanvasRectRef.current.h > 0)
        ? { w: pdfCanvasRectRef.current.w, h: pdfCanvasRectRef.current.h }
        : getCanvasPixelSize();
      if (!size || size.w === 0) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = window.devicePixelRatio || 1;
      // 確保 overlay canvas 尺寸正確
      if (canvas.width !== Math.round(size.w * dpr) || canvas.height !== Math.round(size.h * dpr)) {
        canvas.width = Math.round(size.w * dpr);
        canvas.height = Math.round(size.h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 清空後先重繪歷史筆跡（避免筆劃與歷史筆跡重疊導致顏色加深）
      ctx.clearRect(0, 0, size.w, size.h);
      const historyGroups = new Map<string, HighlightMark[]>();
      let fallbackId = 0;
      for (const mark of highlightsRef.current) {
        const sid = mark.strokeId ?? `_solo_${fallbackId++}`;
        if (!historyGroups.has(sid)) historyGroups.set(sid, []);
        historyGroups.get(sid)!.push(mark);
      }
      for (const [, marks] of historyGroups) {
        drawStrokeGroup(ctx, marks, size);
      }
      // 繪製當前筆劃
      const currentStroke = currentStrokeRef.current;
      if (currentStroke.length < 2) return;
      const lw = annotationMode === 'eraser' ? eraserSize
        : annotationMode === 'pen' ? penLineWidth
        : highlightLineWidth;
      const fakeMarks: HighlightMark[] = currentStroke.slice(0, -1).map((pt, i) => ({
        x0: pt.x, y0: pt.y,
        x1: currentStroke[i + 1].x, y1: currentStroke[i + 1].y,
        color: annotationMode === 'pen' ? penColor : highlightColor,
        lineWidth: lw,
        type: annotationMode,
        strokeId: currentStrokeIdRef.current,
      }));
      if (fakeMarks.length > 0) drawStrokeGroup(ctx, fakeMarks, size);
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!highlightMode) return;
    // 幾何圖形完成
    if ((annotationMode === "line" || annotationMode === "rect" || annotationMode === "ellipse") && shapeStartRef.current) {
      const pos = getRelativePos(e);
      const start = shapeStartRef.current;
      shapeStartRef.current = null;
      setShapePreview(null);
      if (pos) {
        const sid = currentStrokeIdRef.current;
        const color = annotationMode === "pen" ? penColor : highlightColor;
        const lw = annotationMode === "pen" ? penLineWidth : highlightLineWidth;
        const shapeMark: HighlightMark = {
          x0: start.x, y0: start.y, x1: pos.x, y1: pos.y,
          color, lineWidth: lw, type: annotationMode, strokeId: sid,
        };
        onHighlightsChange?.([...highlights, shapeMark]);
      }
      return;
    }
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const stroke = currentStrokeRef.current;
    // stroke 只有 1 個點時：畫一個圓點（dot），避免點擊無反應
    if (stroke.length < 2) {
      if (stroke.length === 1 && annotationMode !== 'eraser') {
        const pt = stroke[0];
        const color = annotationMode === 'pen' ? penColor : highlightColor;
        const lw = annotationMode === 'pen' ? penLineWidth : highlightLineWidth;
        const sid = currentStrokeIdRef.current;
        // 用極短線段模擬圓點（x0/x1 相同，y0/y1 相同）
        const dotMark: HighlightMark = { x0: pt.x, y0: pt.y, x1: pt.x + 0.0001, y1: pt.y + 0.0001, color, lineWidth: lw, type: annotationMode, strokeId: sid };
        currentStrokeRef.current = [];
        onHighlightsChange?.([...highlights, dotMark]);
      } else {
        currentStrokeRef.current = [];
      }
      return;
    }
    // 橡皮擦模式：計算橡皮擦路徑與哪些 mark 相交，從 highlights 移除
    if (annotationMode === "eraser") {
      const eraserRadius = eraserSize / 2000; // 橡皮擦半徑（相對坐標）
      const eraserPath = stroke;
      const remaining = highlights.filter(mark => {
        // 顏色橡皮擦：若設定了 eraserColor，只擦該顏色的標記
        if (eraserColor !== null && eraserColor !== undefined) {
          // 顏色不符的直接保留
          if (mark.color !== eraserColor) return true;
        }
        // 檢查 mark 的線段是否被橡皮擦路徑中的任一點觸碘
        for (const ep of eraserPath) {
          // 點到線段的距離
          const dx = mark.x1 - mark.x0;
          const dy = mark.y1 - mark.y0;
          const len2 = dx * dx + dy * dy;
          let t = 0;
          if (len2 > 0) {
            t = Math.max(0, Math.min(1, ((ep.x - mark.x0) * dx + (ep.y - mark.y0) * dy) / len2));
          }
          const nearX = mark.x0 + t * dx;
          const nearY = mark.y0 + t * dy;
          const dist = Math.sqrt((ep.x - nearX) ** 2 + (ep.y - nearY) ** 2);
          if (dist < eraserRadius) return false; // 被橡皮擦擦到
        }
        return true;
      });
      currentStrokeRef.current = [];
      onHighlightsChange?.(remaining);
      return;
    }
    // 筆/螢光筆：將筆劃轉換為線段標記
    const newMarks: HighlightMark[] = [];
    const color = annotationMode === "pen" ? penColor : highlightColor;
    const lw = annotationMode === "pen" ? penLineWidth : highlightLineWidth;
    const sid = currentStrokeIdRef.current; // 同一筆劃的所有線段共用同一 strokeId
    for (let i = 0; i < stroke.length - 1; i++) {
      newMarks.push({
        x0: stroke[i].x, y0: stroke[i].y,
        x1: stroke[i + 1].x, y1: stroke[i + 1].y,
        color,
        lineWidth: lw,
        type: annotationMode,
        strokeId: sid,
      });
    }
    currentStrokeRef.current = [];
    // 直接呼叫 onHighlightsChange，不清空 overlay canvas
    // redrawHighlights 會在 highlights 更新後立即重繪（包含新筆跡），不會有空窗期
    onHighlightsChange?.([...highlights, ...newMarks]);
  };

  // ── 全域 pointerup 監聽：確保滑鼠在畫布外（如工具列）放開時也能清除繪製狀態 ──
  // 當使用者按住滑鼠畫矩形/螢光筆，然後移到工具列點擊切換工具，
  // pointerup 發生在畫布外，canvas 的 onPointerUp 不會觸發，isDrawingRef 不會被清除
  // 這會導致切換工具後移入畫布時產生亂筆跡
  useEffect(() => {
    const handleGlobalPointerUp = () => {
      if (!isDrawingRef.current && !shapeStartRef.current) return;
      isDrawingRef.current = false;
      currentStrokeRef.current = [];
      shapeStartRef.current = null;
      setShapePreview(null);
      if (drawRafRef.current !== null) {
        cancelAnimationFrame(drawRafRef.current);
        drawRafRef.current = null;
      }
    };
    document.addEventListener('pointerup', handleGlobalPointerUp);
    return () => document.removeEventListener('pointerup', handleGlobalPointerUp);
  }, []);

  if (!url) {

  return (
      <div
        className={`flex flex-col items-center justify-center bg-card/50 rounded-lg border border-border ${className}`}
        style={height ? { height } : { minHeight: 300 }}
      >
        <FileText className="w-12 h-12 text-muted-foreground mb-2" />
        <p className="text-muted-foreground">尚無 PDF 檔案</p>
      </div>
    );
  }


  return (
    <div
      className={`flex flex-col min-h-0 min-w-0 ${className}`}
      style={height ? { height } : undefined}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 防列印 CSS（@media print 隱藏整個元件） */}
      <style>{`@media print { .pdf-viewer-no-print { display: none !important; } }`}</style>

      {/* 工具列 */}
      {showToolbar && (
        <div className="pdf-viewer-no-print flex items-center justify-between gap-2 px-2 py-1.5 bg-card/50 border border-border rounded-t-lg flex-shrink-0">
          {/* 頁面導航 */}
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={goToPrevPage}
              disabled={pageNumber <= 1 || loading || drawingMode}
              className="h-7 w-7"
              title={drawingMode ? '畫重點模式中禁止翹頁' : ''}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            {loading ? (
              <span className="text-xs text-muted-foreground min-w-[70px] text-center">載入中...</span>
            ) : (
              <div className="flex items-center gap-1 min-w-[80px] justify-center">
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => { if (!drawingMode) setPageInput(e.target.value); }}
                  onKeyDown={(e) => {
                    if (drawingMode) { e.preventDefault(); return; }
                    if (e.key === 'Enter') { e.currentTarget.blur(); commitPageInput(); }
                    if (e.key === 'Escape') { setPageInput(String(pageNumber)); e.currentTarget.blur(); }
                  }}
                  onBlur={commitPageInput}
                  onFocus={(e) => { if (!drawingMode) e.currentTarget.select(); }}
                  className={`w-10 h-6 text-xs text-center border border-border rounded bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary ${
                    drawingMode ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                  title={drawingMode ? '畫重點模式中禁止跳頁' : '輸入頁碼後按 Enter 跳頁'}
                  disabled={loading || effectiveTotalPages === 0 || drawingMode}
                  readOnly={drawingMode}
                />
                <span className="text-xs text-muted-foreground">/ {effectiveTotalPages}</span>
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={goToNextPage}
              disabled={pageNumber >= effectiveTotalPages || loading || drawingMode}
              className="h-7 w-7"
              title={drawingMode ? '畫重點模式中禁止翹頁' : ''}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* 縮放控制 */}
          <div className="flex items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomOut}
              disabled={scale <= 0.7 || loading || drawingMode}
              className="h-7 w-7"
              title="縮小 (-25%)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            {/* 縮放百分比，點擊回到 100% */}
            <button
              onClick={resetZoom}
              className={`text-xs min-w-[44px] text-center transition-colors px-1 py-0.5 rounded ${
                Math.round(scale * 100) !== 100
                  ? 'text-primary font-semibold hover:bg-primary/10'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="點擊回到 100%"
            >
              {Math.round(scale * 100)}%
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomIn}
              disabled={scale >= 3.0 || loading || drawingMode}
              className="h-7 w-7"
              title="放大 (+25%)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
            {/* 全螢幕按鈕已隱藏 */}
          </div>
        </div>
      )}

      {/* PDF 內容區：flex-1 撐滿剩餘高度，overflow-auto 讓放大後可滾動 */}
      <div
        ref={containerRef}
        className={`pdf-viewer-no-print flex-1 min-h-0 min-w-0 bg-muted/20 border border-border relative ${drawingMode ? 'overflow-hidden' : 'overflow-auto'} ${allowTextSelection && !highlightMode ? "select-text" : "select-none"} ${showToolbar ? "rounded-b-lg border-t-0" : "rounded-lg"}`}
        style={{
          minHeight: 0,
          // 書寫模式下強制禁止文字選取（防止 iOS 選取選單）
          WebkitUserSelect: (allowTextSelection && !highlightMode) ? undefined : 'none',
          WebkitTouchCallout: 'none',
          display: 'flex',
          justifyContent: pageJustifyContent,
          alignItems: 'flex-start',
          // 拖曳模式：允許完整滾動（pan-x pan-y）
          // 書寫模式：只允許垂直滾動（pan-y），禁止水平滾動和系統縮放
          // 畫重點模式：禁止所有觸控滿動和縮放
          // 普通閱讀模式：設 pan-y 讓瀏覽器只攔截垂直滾動，水平 swipe 可觸發翻頁
          touchAction: drawingMode ? 'none' : highlightMode ? (isPanMode ? 'pan-x pan-y' : 'pan-y') : 'pan-y',
        } as React.CSSProperties}
        onContextMenu={(e) => e.preventDefault()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* 浮水印層 */}
        {watermark && watermark.isEnabled === 1 && (
          <div
            className="pdf-viewer-no-print absolute inset-0 pointer-events-none overflow-hidden"
            style={{ zIndex: 10 }}
          >
            {Array.from({ length: watermark.repeatY }).map((_, y) =>
              Array.from({ length: watermark.repeatX }).map((_, x) => {
                const displayText = watermark.textEnabled === 1
                  ? watermark.textTemplate.replace('{voucherCode}', voucherCode && voucherCode !== 'SKIP' ? voucherCode : '')
                  : '';
                return (
                  <div
                    key={`wm-${x}-${y}`}
                    style={{
                      position: 'absolute',
                      left: `${(x / watermark.repeatX) * 100 + 50 / watermark.repeatX}%`,
                      top: `${(y / watermark.repeatY) * 100 + 50 / watermark.repeatY}%`,
                      transform: `translate(-50%, -50%) rotate(${watermark.rotation}deg)`,
                      opacity: watermark.opacity / 100,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '4px',
                      userSelect: 'none',
                    }}
                  >
                    {watermark.imageEnabled === 1 && watermark.imageUrl && (
                      <img
                        src={watermark.imageUrl}
                        style={{ width: watermark.imageWidth, height: watermark.imageHeight, objectFit: 'contain' }}
                        alt=""
                        draggable={false}
                      />
                    )}
                    {displayText && (
                      <span
                        style={{
                          fontSize: watermark.fontSize,
                          color: watermark.fontColor,
                          whiteSpace: 'nowrap',
                          fontWeight: 'bold',
                          textShadow: '0 0 2px rgba(255,255,255,0.5)',
                        }}
                      >
                        {displayText}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        {/* 載入中遮罩 */}
        {loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/20 z-10">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* 錯誤狀態 */}
        {error && (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground py-12 px-4 text-center">
            <AlertCircle className="w-12 h-12 mb-2 text-destructive" />
            <p className="mb-2 font-medium">{error}</p>
            <p className="text-xs text-muted-foreground mb-4">
              此 PDF 無法透過雲端代理載入。可選擇：「在線開啟」直接在瀏覽器閱讀，或「下載 PDF」後點「開啟本機 PDF」載入。
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              {url && !url.startsWith('blob:') && !url.startsWith('data:') && !url.startsWith('/') && (
                <>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                    在線開啟
                  </a>
                  <a
                    href={url}
                    download
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 text-white text-sm font-medium hover:bg-amber-600 transition-colors"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    下載 PDF
                  </a>
                </>
              )}
              <button
                onClick={() => localFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                開啟本機 PDF
              </button>
            </div>
            <input
              ref={localFileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const blobUrl = URL.createObjectURL(file);
                setLocalBlobUrl(blobUrl);
                setError(null);
                setLoading(true);
              }}
            />
          </div>
        )}

        {/* PDF 文件 */}
        {!error && (
          <div
            ref={pdfRelativeContainerRef}
            className="relative"
            style={{
              minWidth: 'fit-content',
              // 書寫模式下全面禁止文字選取
              userSelect: highlightMode ? 'none' : undefined,
              WebkitUserSelect: highlightMode ? 'none' : undefined,
              WebkitTouchCallout: highlightMode ? 'none' : undefined,
            } as React.CSSProperties}
            onContextMenu={(e) => { if (highlightMode) e.preventDefault(); }}
          >
            {splitPageMode && singlePageUrl ? (
              // 單頁模式：每頁是獨立的單頁 PDF
              <div ref={pdfPageRef} style={{ position: 'relative' }}>
                <Document
                  file={singlePageUrl}
                  onLoadSuccess={({ numPages: n }) => { setNumPages(n); setLoading(false); setError(null); }}
                  onLoadError={onDocumentLoadError}
                  loading={null}
                  error={null}
                  className="flex flex-col items-center py-2"
                >
                  <Page
                    pageNumber={1}
                    width={renderWidth}
                    loading={null}
                    renderTextLayer={allowTextSelection}
                    renderAnnotationLayer={false}
                    className="shadow-lg"
                    onRenderSuccess={() => {
                      // 翻頁載入完成：進度條到 100%，然後清除快照
                      if (pageLoadTimerRef.current) clearInterval(pageLoadTimerRef.current);
                      setPageLoadProgress(100);
                      setTimeout(() => {
                        setPrevPageSnapshot(null);
                        setPageLoadProgress(0);
                      }, 300);
                      // PDF 渲染完成後立即更新 canvas 位置（確保縮放後遠罩對齊）
                      if (isScalingRef.current) {
                        // 縮放後渲染完成：更新 rect，再解除 isScaling
                        updatePdfCanvasRect(0);
                        setTimeout(() => {
                          updatePdfCanvasRect(0);
                          setIsScaling(false);
                          isScalingRef.current = false;
                          if (scalingEndTimerRef.current) {
                            clearTimeout(scalingEndTimerRef.current);
                            scalingEndTimerRef.current = null;
                          }
                        }, 80);
                      }
                      if (pendingCaptureRef.current) {
                        if (isScalingRef.current) return;
                        pendingCaptureRef.current = false;
                        setTimeout(() => captureCurrentPage(), 150);
                      }
                    }}
                  />
                </Document>
                {/* overlay canvas：永遠顯示（只要 pdfCanvasRect 存在），直接在上面重繪所有筆跡 */}
                {pdfCanvasRect && (
                  <canvas
                    ref={highlightCanvasRef}
                    style={{
                      position: 'absolute',
                      top: pdfCanvasRect.top,
                      left: pdfCanvasRect.left,
                      width: pdfCanvasRect.w,
                      height: pdfCanvasRect.h,
                      zIndex: 35, // 高於 MaskOverlayLayer(30)，讓螢光筆/筆跡顯示在遮罩上方
                      opacity: isScaling ? 0 : 1,
                      transition: isScaling ? 'none' : 'opacity 0.15s ease',
                      willChange: 'opacity',
                      pointerEvents: highlightMode && !isPanMode ? 'auto' : 'none',
                      cursor: !highlightMode ? 'default'
                        : isPanMode ? 'grab'
                        : annotationMode === 'eraser'
                        ? (() => {
                            const r = Math.max(8, eraserSize / 2);
                            const d = r * 2;
                            const color = eraserColor ? eraserColor.replace('#', '%23') : '%23888888';
                            const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${d}' height='${d}'><circle cx='${r}' cy='${r}' r='${r - 1}' fill='none' stroke='${color}' stroke-width='1.5' stroke-dasharray='4 2' opacity='0.8'/></svg>`;
                            return `url("data:image/svg+xml,${svg}") ${r} ${r}, crosshair`;
                          })()
                        : 'crosshair',
                      touchAction: highlightMode && !isPanMode ? 'none' : 'auto',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties}
                    onPointerDown={highlightMode && !isPanMode ? handlePointerDown : undefined}
                    onPointerMove={highlightMode && !isPanMode ? handlePointerMove : undefined}
                    onPointerUp={highlightMode && !isPanMode ? handlePointerUp : undefined}
                    onPointerCancel={highlightMode && !isPanMode ? handlePointerUp : undefined}
                    onContextMenu={e => e.preventDefault()}
                  />
                )}
                {/* 遮罩 overlay：跟 PDF canvas 完全對齊，座標系與 PDF 相同 */}
                {pdfCanvasRect && (maskOverlay || isMaskMode) && (
                  <MaskOverlayLayer
                    pdfCanvasRect={pdfCanvasRect}
                    maskOverlay={maskOverlay}
                    isMaskMode={isMaskMode}
                    isScaling={isScaling}
                    highlightMode={highlightMode}
                    onMaskDrawn={onMaskDrawn}
                  />
                )}
              </div>
            ) : splitPageMode && singlePageLoading ? (
              <div className="relative flex items-center justify-center" style={{ minHeight: 400 }}>
                {/* 上一頁快照作為背景，避免空白閃爍 */}
                {prevPageSnapshot ? (
                  <img
                    src={prevPageSnapshot}
                    alt="載入中"
                    className="shadow-lg"
                    style={{ opacity: 0.45, filter: 'blur(1px)', maxWidth: '100%', display: 'block' }}
                  />
                ) : (
                  <div style={{ height: 400 }} />
                )}
                {/* 半透明進度遠罩 */}
                <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ background: 'rgba(255,255,255,0.35)' }}>
                  <div className="flex flex-col items-center gap-3 px-6 py-4 rounded-xl" style={{ background: 'rgba(255,255,255,0.85)', boxShadow: '0 2px 12px rgba(0,0,0,0.10)' }}>
                    <Loader2 className="w-7 h-7 animate-spin" style={{ color: '#6366f1' }} />
                    <span className="text-sm font-medium" style={{ color: '#4b5563' }}>第 {pageNumber} 頁載入中...</span>
                    {/* 進度條 */}
                    <div className="w-40 h-1.5 rounded-full overflow-hidden" style={{ background: '#e5e7eb' }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pageLoadProgress}%`,
                          background: 'linear-gradient(90deg, #6366f1, #8b5cf6)',
                          transition: 'width 0.1s linear',
                        }}
                      />
                    </div>
                    <span className="text-xs" style={{ color: '#9ca3af' }}>{Math.round(pageLoadProgress)}%</span>
                  </div>
                </div>
              </div>
            ) : (!splitPageMode || (splitPageMode && !singlePageUrl && !singlePageLoading)) ? (
              // 完整 PDF 模式
              <div ref={pdfPageRef} style={{ position: 'relative' }}>
                <Document
                  file={proxyUrl}
                  onLoadSuccess={onDocumentLoadSuccess}
                  onLoadError={onDocumentLoadError}
                  loading={null}
                  error={null}
                  className="flex flex-col items-center py-2"
                >
                  <Page
                    pageNumber={pageNumber}
                    width={renderWidth}
                    loading={null}
                    renderTextLayer={allowTextSelection}
                    renderAnnotationLayer={false}
                    className="shadow-lg"
                    onRenderSuccess={() => {
                      // PDF 渲染完成後立即更新 canvas 位置（確保縮放後遮罩對齊）
                      if (isScalingRef.current) {
                        // 縮放後渲染完成：更新 rect，再解除 isScaling
                        updatePdfCanvasRect(0);
                        setTimeout(() => {
                          updatePdfCanvasRect(0);
                          setIsScaling(false);
                          isScalingRef.current = false;
                          if (scalingEndTimerRef.current) {
                            clearTimeout(scalingEndTimerRef.current);
                            scalingEndTimerRef.current = null;
                          }
                        }, 80);
                      }
                      // 若有待機截圖請求，且目前不在縮放中，立即執行
                      if (pendingCaptureRef.current) {
                        if (isScalingRef.current) return;
                        pendingCaptureRef.current = false;
                        // 稍微延遲一小段確保 canvas 已寫入完成
                        setTimeout(() => captureCurrentPage(), 150);
                      }
                    }}
                  />
                </Document>
                {/* overlay canvas：永遠顯示（只要 pdfCanvasRect 存在），直接在上面重繪所有筆跡 */}
                {pdfCanvasRect && (
                  <canvas
                    ref={highlightCanvasRef}
                    style={{
                      position: 'absolute',
                      top: pdfCanvasRect.top,
                      left: pdfCanvasRect.left,
                      width: pdfCanvasRect.w,
                      height: pdfCanvasRect.h,
                      zIndex: 35, // 高於 MaskOverlayLayer(30)，讓螢光筆/筆跡顯示在遮罩上方
                      opacity: isScaling ? 0 : 1,
                      transition: isScaling ? 'none' : 'opacity 0.15s ease',
                      willChange: 'opacity',
                      pointerEvents: highlightMode && !isPanMode ? 'auto' : 'none',
                      cursor: !highlightMode ? 'default'
                        : isPanMode ? 'grab'
                        : annotationMode === 'eraser'
                        ? (() => {
                            const r = Math.max(8, eraserSize / 2);
                            const d = r * 2;
                            const color = eraserColor ? eraserColor.replace('#', '%23') : '%23888888';
                            const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${d}' height='${d}'><circle cx='${r}' cy='${r}' r='${r - 1}' fill='none' stroke='${color}' stroke-width='1.5' stroke-dasharray='4 2' opacity='0.8'/></svg>`;
                            return `url("data:image/svg+xml,${svg}") ${r} ${r}, crosshair`;
                          })()
                        : 'crosshair',
                      touchAction: highlightMode && !isPanMode ? 'none' : 'auto',
                      userSelect: 'none',
                      WebkitUserSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties}
                    onPointerDown={highlightMode && !isPanMode ? handlePointerDown : undefined}
                    onPointerMove={highlightMode && !isPanMode ? handlePointerMove : undefined}
                    onPointerUp={highlightMode && !isPanMode ? handlePointerUp : undefined}
                    onPointerCancel={highlightMode && !isPanMode ? handlePointerUp : undefined}
                    onContextMenu={e => e.preventDefault()}
                  />
                )}
                {/* 遮罩 overlay：跟 PDF canvas 完全對齊，座標系與 PDF 相同 */}
                {pdfCanvasRect && (maskOverlay || isMaskMode) && (
                  <MaskOverlayLayer
                    pdfCanvasRect={pdfCanvasRect}
                    maskOverlay={maskOverlay}
                    isMaskMode={isMaskMode}
                    isScaling={isScaling}
                    highlightMode={highlightMode}
                    onMaskDrawn={onMaskDrawn}
                  />
                )}
                {/* 幾何圖形拖曳預覽層 */}
                {pdfCanvasRect && shapePreview && highlightMode && (
                  <div style={{ position:'absolute', top:pdfCanvasRect.top, left:pdfCanvasRect.left, width:pdfCanvasRect.w, height:pdfCanvasRect.h, zIndex:25, pointerEvents:'none', opacity: isScaling ? 0 : 1 }}>
                    {annotationMode === 'line' && (
                      <svg style={{ position:'absolute', inset:0, width:'100%', height:'100%', overflow:'visible' }}>
                        <line x1={`${shapePreview.x0*100}%`} y1={`${shapePreview.y0*100}%`} x2={`${shapePreview.x1*100}%`} y2={`${shapePreview.y1*100}%`}
                          stroke={highlightColor} strokeWidth={Math.max(1,highlightLineWidth*pdfCanvasRect.w/800)} strokeLinecap="round" opacity="0.7" />
                      </svg>
                    )}
                    {annotationMode === 'rect' && (
                      <div style={{ position:'absolute', left:`${Math.min(shapePreview.x0,shapePreview.x1)*100}%`, top:`${Math.min(shapePreview.y0,shapePreview.y1)*100}%`, width:`${Math.abs(shapePreview.x1-shapePreview.x0)*100}%`, height:`${Math.abs(shapePreview.y1-shapePreview.y0)*100}%`, border:`${Math.max(1,highlightLineWidth*pdfCanvasRect.w/800)}px solid ${highlightColor}`, opacity:0.7, boxSizing:'border-box' }} />
                    )}
                    {annotationMode === 'ellipse' && (
                      <svg style={{ position:'absolute', inset:0, width:'100%', height:'100%', overflow:'visible' }}>
                        <ellipse cx={`${(shapePreview.x0+shapePreview.x1)/2*100}%`} cy={`${(shapePreview.y0+shapePreview.y1)/2*100}%`} rx={`${Math.abs(shapePreview.x1-shapePreview.x0)/2*100}%`} ry={`${Math.abs(shapePreview.y1-shapePreview.y0)/2*100}%`}
                          fill="none" stroke={highlightColor} strokeWidth={Math.max(1,highlightLineWidth*pdfCanvasRect.w/800)} opacity="0.7" />
                      </svg>
                    )}
                  </div>
                )}
                {/* 便利貼 DOM 層 */}
                {pdfCanvasRect && highlights.filter(m=>m.type==='sticky').length > 0 && (
                  <div style={{ position:'absolute', top:pdfCanvasRect.top, left:pdfCanvasRect.left, width:pdfCanvasRect.w, height:pdfCanvasRect.h, zIndex:35, pointerEvents:'none', opacity: isScaling ? 0 : 1 }}>
                    {highlights.filter(m=>m.type==='sticky').map(sticky => {
                      const sid = sticky.strokeId ?? '';
                      const isEditing = editingStickyId === sid;
                      const bgColor = sticky.stickyColor ?? '#FFFF99';
                      const w = Math.abs(sticky.x1-sticky.x0)*pdfCanvasRect.w;
                      const h = Math.abs(sticky.y1-sticky.y0)*pdfCanvasRect.h;
                      return (
                        <div key={sid} style={{ position:'absolute', left:`${sticky.x0*100}%`, top:`${sticky.y0*100}%`, width:w, height:sticky.collapsed?28:h, background:bgColor, border:'1px solid rgba(0,0,0,0.2)', borderRadius:4, boxShadow:'2px 2px 6px rgba(0,0,0,0.18)', pointerEvents:'auto', display:'flex', flexDirection:'column', overflow:'hidden', minWidth:80, minHeight:sticky.collapsed?28:60 }}>
                          <div style={{ display:'flex', alignItems:'center', justifyContent:'flex-end', padding:'2px 4px', background:'rgba(0,0,0,0.08)', cursor:'move', gap:2, flexShrink:0 }}
                            onPointerDown={(ev) => {
                              ev.stopPropagation();
                              const startX=ev.clientX, startY=ev.clientY, origX0=sticky.x0, origY0=sticky.y0, origX1=sticky.x1, origY1=sticky.y1;
                              const onMove=(mv:PointerEvent)=>{ const dx=(mv.clientX-startX)/pdfCanvasRect.w, dy=(mv.clientY-startY)/pdfCanvasRect.h; onHighlightsChange?.(highlights.map(m=>m.strokeId===sid?{...m,x0:origX0+dx,y0:origY0+dy,x1:origX1+dx,y1:origY1+dy}:m)); };
                              const onUp=()=>{ window.removeEventListener('pointermove',onMove); window.removeEventListener('pointerup',onUp); };
                              window.addEventListener('pointermove',onMove); window.addEventListener('pointerup',onUp);
                            }}
                          >
                            <button style={{ fontSize:10, padding:'0 3px', background:'none', border:'none', cursor:'pointer', opacity:0.6 }} onPointerDown={ev=>ev.stopPropagation()} onClick={()=>onHighlightsChange?.(highlights.map(m=>m.strokeId===sid?{...m,collapsed:!m.collapsed}:m))}>{sticky.collapsed?'▼':'▲'}</button>
                            <button style={{ fontSize:10, padding:'0 3px', background:'none', border:'none', cursor:'pointer', color:'#c00', opacity:0.7 }} onPointerDown={ev=>ev.stopPropagation()} onClick={()=>{ onHighlightsChange?.(highlights.filter(m=>m.strokeId!==sid)); if(editingStickyId===sid)setEditingStickyId(null); }}>×</button>
                          </div>
                          {!sticky.collapsed && (isEditing ? (
                            <textarea autoFocus value={sticky.text??''} onChange={ev=>onHighlightsChange?.(highlights.map(m=>m.strokeId===sid?{...m,text:ev.target.value}:m))} onBlur={()=>setEditingStickyId(null)}
                              style={{ flex:1, border:'none', background:'transparent', resize:'none', padding:'4px 6px', fontSize:13, fontFamily:'inherit', outline:'none', color:'#333' }} />
                          ) : (
                            <div style={{ flex:1, padding:'4px 6px', fontSize:13, color:'#333', whiteSpace:'pre-wrap', wordBreak:'break-word', cursor:'text', minHeight:30 }} onClick={()=>setEditingStickyId(sid)}>{sticky.text||<span style={{opacity:0.4,fontSize:11}}>點擊輸入文字...</span>}</div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

          </div>
        )}
      </div>
    </div>
  );
}
