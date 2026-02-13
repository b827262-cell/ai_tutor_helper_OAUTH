/**
 * PDF 預覽組件（支援框選截圖）
 * 使用 react-pdf 來顯示 PDF，支援在 PDF 上框選區域並截圖
 */

import { useState, useCallback, useMemo, useRef, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Loader2,
  FileText,
  AlertCircle,
  Crop,
  X,
  Check,
  Eraser,
  Undo2,
  Square,
  RotateCw,
  RotateCcw,
  FlipVertical2,
  Scissors,
  Droplets,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// 設定 PDF.js worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface SelectionRect {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

interface PdfViewerWithCropProps {
  url: string | null | undefined;
  className?: string;
  height?: number | string;
  showToolbar?: boolean;
  onError?: (error: Error) => void;
  onCropComplete?: (imageBlob: Blob) => void;
  cropMode?: boolean;
  onCropModeChange?: (enabled: boolean) => void;
  // 批次截圖模式
  batchMode?: boolean;
  onBatchModeChange?: (enabled: boolean) => void;
  onBatchCropComplete?: (imageBlobs: Blob[]) => void;
  batchTargetCount?: number; // 預設要截取的圖片數量
  // 自動截圖座標（AI 辨識的圖片位置）
  autoCropBounds?: Array<{
    questionId: string;
    pageNumber: number;
    x: number; // 百分比 0-100
    y: number;
    width: number;
    height: number;
  }>;
  onAutoCropComplete?: (results: Array<{ questionId: string; blob: Blob }>) => void;
  // 選取狀態變更 callback
  onSelectionChange?: (hasSelection: boolean) => void;
  // 外部觸發確認截圖
  confirmCropRef?: React.MutableRefObject<(() => void) | null>;
}

export default function PdfViewerWithCrop({
  url,
  className = "",
  height = 500,
  showToolbar = true,
  onError,
  onCropComplete,
  cropMode = false,
  onCropModeChange,
  batchMode = false,
  onBatchModeChange,
  onBatchCropComplete,
  batchTargetCount = 0,
  autoCropBounds,
  onAutoCropComplete,
  onSelectionChange,
  confirmCropRef,
}: PdfViewerWithCropProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.3); // 預設 130% 縮放
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  
  // 框選相關狀態
  const [isSelecting, setIsSelecting] = useState(false);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [resizeHandle, setResizeHandle] = useState<string | null>(null); // 'nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e'
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  
  // 通知外部 selection 狀態變更
  useEffect(() => {
    if (onSelectionChange) {
      onSelectionChange(selection !== null);
    }
  }, [selection, onSelectionChange]);
  
  // 截圖預覽和塗白功能狀態
  const [showPreviewDialog, setShowPreviewDialog] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewCanvas, setPreviewCanvas] = useState<HTMLCanvasElement | null>(null);
  const [isErasing, setIsErasing] = useState(false);
  const [eraserSize, setEraserSize] = useState(20);
  const [editHistory, setEditHistory] = useState<ImageData[]>([]);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  
  // 矩形塗白模式
  const [isRectErasing, setIsRectErasing] = useState(false);
  const [rectSelection, setRectSelection] = useState<SelectionRect | null>(null);
  const [isSelectingRect, setIsSelectingRect] = useState(false);
  
  // 旋轉和裁切模式
  const [isCropping, setIsCropping] = useState(false);
  const [cropSelection, setCropSelection] = useState<SelectionRect | null>(null);
  const [isSelectingCrop, setIsSelectingCrop] = useState(false);
  
  // 移除浮水印模式
  const [isRemovingWatermark, setIsRemovingWatermark] = useState(false);
  const [watermarkThreshold, setWatermarkThreshold] = useState(200); // 亮度閾值 0-255
  
  // 批次截圖模式狀態
  const [batchImages, setBatchImages] = useState<{ blob: Blob; preview: string }[]>([]);
  
  // Canvas 相對於 pageRef 的偏移量
  const [canvasOffset, setCanvasOffset] = useState({ left: 0, top: 0 });
  
  // 自動截圖相關狀態
  const [isAutoCropping, setIsAutoCropping] = useState(false);
  const [autoCropProgress, setAutoCropProgress] = useState(0);
  const [autoCropTotal, setAutoCropTotal] = useState(0);
  
  // AI 自動截圖預覽狀態
  const [autoCropPreviewQueue, setAutoCropPreviewQueue] = useState<Array<{ questionId: string; blob: Blob; canvas: HTMLCanvasElement }>>([]);
  const [currentAutoCropIndex, setCurrentAutoCropIndex] = useState(0);
  const [showAutoCropPreview, setShowAutoCropPreview] = useState(false);
  const [autoCropResults, setAutoCropResults] = useState<Array<{ questionId: string; blob: Blob }>>([]);

  // 使用代理 API 來載入 PDF，繞過 CORS 限制
  const proxyUrl = useMemo(() => {
    if (!url) return null;
    if (url.startsWith("/") || url.includes("/api/pdf-proxy")) {
      return url;
    }
    return `/api/pdf-proxy?url=${encodeURIComponent(url)}`;
  }, [url]);

  const onDocumentLoadSuccess = useCallback(
    ({ numPages }: { numPages: number }) => {
      setNumPages(numPages);
      setPageNumber(1);
      setLoading(false);
      setError(null);
    },
    []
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
    setPageNumber((prev) => Math.max(prev - 1, 1));
    setSelection(null);
  };

  const goToNextPage = () => {
    setPageNumber((prev) => Math.min(prev + 1, numPages));
    setSelection(null);
  };

  const zoomIn = () => {
    setScale((prev) => Math.min(prev + 0.2, 3.0));
    setSelection(null);
  };

  const zoomOut = () => {
    setScale((prev) => Math.max(prev - 0.2, 0.5));
    setSelection(null);
  };

  const openInNewTab = () => {
    if (url) {
      window.open(url, "_blank");
    }
  };

  // 處理滑鼠按下開始框選
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!cropMode || !pageRef.current) return;
    
    // 如果點擊的是調整控制點，不要開始新的框選
    const target = e.target as HTMLElement;
    if (target.classList.contains('resize-handle')) {
      return;
    }
    
    // 找到實際的 PDF canvas 來計算相對座標
    const pageCanvas = pageRef.current.querySelector('canvas');
    if (!pageCanvas) {
      // 如果找不到 canvas，使用容器座標作為後備
      const rect = pageRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setCanvasOffset({ left: 0, top: 0 });
      setIsSelecting(true);
      setSelection({ startX: x, startY: y, endX: x, endY: y });
      return;
    }
    
    // 計算 canvas 相對於 pageRef 的偏移量
    const pageRect = pageRef.current.getBoundingClientRect();
    const canvasRect = pageCanvas.getBoundingClientRect();
    const offsetLeft = canvasRect.left - pageRect.left;
    const offsetTop = canvasRect.top - pageRect.top;
    setCanvasOffset({ left: offsetLeft, top: offsetTop });
    
    // 使用 canvas 的位置來計算相對座標
    const x = e.clientX - canvasRect.left;
    const y = e.clientY - canvasRect.top;
    
    setIsSelecting(true);
    setSelection({
      startX: x,
      startY: y,
      endX: x,
      endY: y,
    });
  }, [cropMode]);
  
  // 處理調整中的滑鼠移動（必須在 handleMouseMove 之前定義）
  const handleResizeMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isResizing || !resizeHandle || !selection || !pageRef.current) return;
    
    const pageCanvas = pageRef.current.querySelector('canvas');
    if (!pageCanvas) return;
    
    const canvasRect = pageCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - canvasRect.left, canvasRect.width));
    const y = Math.max(0, Math.min(e.clientY - canvasRect.top, canvasRect.height));
    
    const minSize = 10;
    let newSelection = { ...selection };
    
    // 根據不同的控制點調整框選區域
    switch (resizeHandle) {
      case 'nw': // 左上角
        newSelection.startX = Math.min(x, selection.endX - minSize);
        newSelection.startY = Math.min(y, selection.endY - minSize);
        break;
      case 'ne': // 右上角
        newSelection.endX = Math.max(x, selection.startX + minSize);
        newSelection.startY = Math.min(y, selection.endY - minSize);
        break;
      case 'sw': // 左下角
        newSelection.startX = Math.min(x, selection.endX - minSize);
        newSelection.endY = Math.max(y, selection.startY + minSize);
        break;
      case 'se': // 右下角
        newSelection.endX = Math.max(x, selection.startX + minSize);
        newSelection.endY = Math.max(y, selection.startY + minSize);
        break;
      case 'n': // 上邊
        newSelection.startY = Math.min(y, selection.endY - minSize);
        break;
      case 's': // 下邊
        newSelection.endY = Math.max(y, selection.startY + minSize);
        break;
      case 'w': // 左邊
        newSelection.startX = Math.min(x, selection.endX - minSize);
        break;
      case 'e': // 右邊
        newSelection.endX = Math.max(x, selection.startX + minSize);
        break;
    }
    
    setSelection(newSelection);
  }, [isResizing, resizeHandle, selection]);

  // 處理滑鼠移動更新框選區域
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // 如果正在調整，使用調整邏輯
    if (isResizing) {
      handleResizeMove(e);
      return;
    }
    
    if (!isSelecting || !selection || !pageRef.current) return;
    
    // 找到實際的 PDF canvas
    const pageCanvas = pageRef.current.querySelector('canvas');
    if (!pageCanvas) {
      const rect = pageRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
      const y = Math.max(0, Math.min(e.clientY - rect.top, rect.height));
      setSelection(prev => prev ? { ...prev, endX: x, endY: y } : null);
      return;
    }
    
    // 使用 canvas 的位置來計算相對座標
    const canvasRect = pageCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - canvasRect.left, canvasRect.width));
    const y = Math.max(0, Math.min(e.clientY - canvasRect.top, canvasRect.height));
    
    setSelection(prev => prev ? {
      ...prev,
      endX: x,
      endY: y,
    } : null);
  }, [isSelecting, isResizing, selection, handleResizeMove]);

  // 處理滑鼠放開結束框選
  const handleMouseUp = useCallback(() => {
    setIsSelecting(false);
    setIsResizing(false);
    setResizeHandle(null);
  }, []);
  
  // 處理調整控制點按下
  const handleResizeStart = useCallback((e: React.MouseEvent, handle: string) => {
    e.stopPropagation();
    setIsResizing(true);
    setResizeHandle(handle);
  }, []);

  // 計算框選矩形的實際座標
  const getSelectionRect = useCallback(() => {
    if (!selection) return null;
    
    const left = Math.min(selection.startX, selection.endX);
    const top = Math.min(selection.startY, selection.endY);
    const width = Math.abs(selection.endX - selection.startX);
    const height = Math.abs(selection.endY - selection.startY);
    
    return { left, top, width, height };
  }, [selection]);

  // 執行截圖（顯示預覽對話框）
  const handleCropConfirm = useCallback(async () => {
    if (!selection || !pageRef.current) return;
    
    const rect = getSelectionRect();
    if (!rect || rect.width < 10 || rect.height < 10) {
      return;
    }
    
    try {
      // 找到 PDF 頁面的 canvas
      const pageCanvas = pageRef.current.querySelector('canvas');
      if (!pageCanvas) {
        console.error('找不到 PDF canvas');
        return;
      }
      
      // 創建新的 canvas 來截取選中區域
      const cropCanvas = document.createElement('canvas');
      const ctx = cropCanvas.getContext('2d');
      if (!ctx) return;
      
      // 計算實際的像素座標（考慮縮放）
      // 使用 canvas 的實際尺寸和顯示尺寸來計算縮放比例
      const canvasDisplayWidth = pageCanvas.getBoundingClientRect().width;
      const canvasDisplayHeight = pageCanvas.getBoundingClientRect().height;
      const scaleRatioX = pageCanvas.width / canvasDisplayWidth;
      const scaleRatioY = pageCanvas.height / canvasDisplayHeight;
      const cropX = rect.left * scaleRatioX;
      const cropY = rect.top * scaleRatioY;
      const cropWidth = rect.width * scaleRatioX;
      const cropHeight = rect.height * scaleRatioY;
      
      cropCanvas.width = cropWidth;
      cropCanvas.height = cropHeight;
      
      // 從原始 canvas 截取選中區域
      ctx.drawImage(
        pageCanvas,
        cropX, cropY, cropWidth, cropHeight,
        0, 0, cropWidth, cropHeight
      );
      
      // 儲存初始狀態到歷史記錄
      const initialImageData = ctx.getImageData(0, 0, cropWidth, cropHeight);
      setEditHistory([initialImageData]);
      
      // 設定預覽圖片
      setPreviewCanvas(cropCanvas);
      setPreviewImageUrl(cropCanvas.toDataURL('image/png'));
      setShowPreviewDialog(true);
      setIsErasing(false);
      
    } catch (err) {
      console.error('截圖失敗:', err);
    }
  }, [selection, getSelectionRect]);
  
  // 設置外部觸發確認截圖的 ref
  useEffect(() => {
    if (confirmCropRef) {
      confirmCropRef.current = handleCropConfirm;
    }
  }, [confirmCropRef, handleCropConfirm]);

  // 確認並提交截圖
  const handleConfirmCrop = useCallback(() => {
    if (!previewCanvasRef.current) return;
    
    previewCanvasRef.current.toBlob((blob) => {
      if (blob) {
        // AI 自動截圖模式
        if (autoCropPreviewQueue.length > 0) {
          const currentItem = autoCropPreviewQueue[currentAutoCropIndex];
          const newResults = [...autoCropResults, { questionId: currentItem.questionId, blob }];
          setAutoCropResults(newResults);
          
          // 檢查是否還有下一張
          if (currentAutoCropIndex < autoCropPreviewQueue.length - 1) {
            // 還有下一張，切換到下一張
            const nextIndex = currentAutoCropIndex + 1;
            const nextItem = autoCropPreviewQueue[nextIndex];
            setCurrentAutoCropIndex(nextIndex);
            setPreviewCanvas(nextItem.canvas);
            setPreviewImageUrl(URL.createObjectURL(nextItem.blob));
            setEditHistory([]);
          } else {
            // 所有圖片都處理完成，提交結果
            setShowPreviewDialog(false);
            setPreviewImageUrl(null);
            setPreviewCanvas(null);
            setEditHistory([]);
            setAutoCropPreviewQueue([]);
            setCurrentAutoCropIndex(0);
            
            if (onAutoCropComplete && newResults.length > 0) {
              onAutoCropComplete(newResults);
            }
            setAutoCropResults([]);
          }
        } else if (batchMode) {
          // 批次模式：添加到批次圖片列表
          const preview = previewCanvasRef.current?.toDataURL('image/png') || '';
          setBatchImages(prev => [...prev, { blob, preview }]);
          setSelection(null);
          setShowPreviewDialog(false);
          setPreviewImageUrl(null);
          setPreviewCanvas(null);
          setEditHistory([]);
          // 不關閉框選模式，繼續截圖
        } else if (onCropComplete) {
          // 單張模式：直接提交
          onCropComplete(blob);
          setSelection(null);
          setShowPreviewDialog(false);
          setPreviewImageUrl(null);
          setPreviewCanvas(null);
          setEditHistory([]);
          onCropModeChange?.(false);
        }
      }
    }, 'image/png');
  }, [onCropComplete, onCropModeChange, batchMode, autoCropPreviewQueue, currentAutoCropIndex, autoCropResults, onAutoCropComplete]);

  // 取消預覽
  const handleCancelPreview = useCallback(() => {
    setShowPreviewDialog(false);
    setPreviewImageUrl(null);
    setPreviewCanvas(null);
    setEditHistory([]);
    
    // AI 自動截圖模式：取消時清空佇列
    if (autoCropPreviewQueue.length > 0) {
      setAutoCropPreviewQueue([]);
      setCurrentAutoCropIndex(0);
      setAutoCropResults([]);
    }
  }, [autoCropPreviewQueue]);

  // 取消框選
  const handleCropCancel = useCallback(() => {
    setSelection(null);
    onCropModeChange?.(false);
  }, [onCropModeChange]);

  // 批次截圖完成
  const handleBatchComplete = useCallback(() => {
    if (batchImages.length > 0 && onBatchCropComplete) {
      onBatchCropComplete(batchImages.map(img => img.blob));
    }
    setBatchImages([]);
    setSelection(null);
    onBatchModeChange?.(false);
    onCropModeChange?.(false);
  }, [batchImages, onBatchCropComplete, onBatchModeChange, onCropModeChange]);

  // 批次截圖取消
  const handleBatchCancel = useCallback(() => {
    setBatchImages([]);
    setSelection(null);
    onBatchModeChange?.(false);
    onCropModeChange?.(false);
  }, [onBatchModeChange, onCropModeChange]);

  // 刪除批次截圖中的某張圖片
  const handleRemoveBatchImage = useCallback((index: number) => {
    setBatchImages(prev => prev.filter((_, i) => i !== index));
  }, []);

  // 塗白功能 - 滑鼠事件處理
  const handlePreviewMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isErasing || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 儲存當前狀態到歷史記錄
    const currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setEditHistory(prev => [...prev, currentImageData]);
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    // 繪製白色圓形
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(x, y, eraserSize * scaleX, 0, Math.PI * 2);
    ctx.fill();
    
    // 更新預覽圖片
    setPreviewImageUrl(canvas.toDataURL('image/png'));
  }, [isErasing, eraserSize]);

  const handlePreviewMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isErasing || e.buttons !== 1 || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    // 繪製白色圓形
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(x, y, eraserSize * scaleX, 0, Math.PI * 2);
    ctx.fill();
    
    // 更新預覽圖片
    setPreviewImageUrl(canvas.toDataURL('image/png'));
  }, [isErasing, eraserSize]);

  // 復原上一步
  const handleUndo = useCallback(() => {
    if (editHistory.length <= 1 || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 移除最後一個狀態，回到前一個
    const newHistory = editHistory.slice(0, -1);
    const previousState = newHistory[newHistory.length - 1];
    
    ctx.putImageData(previousState, 0, 0);
    setEditHistory(newHistory);
    setPreviewImageUrl(canvas.toDataURL('image/png'));
  }, [editHistory]);

  // 移除浮水印功能
  const handleRemoveWatermark = useCallback(() => {
    if (!previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 儲存當前狀態到歷史記錄
    const currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setEditHistory(prev => [...prev, currentImageData]);
    
    // 取得圖片數據
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    
    // 遍歷每個像素，將亮度高於閾值的像素變成白色
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      
      // 計算亮度（使用標準公式）
      const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
      
      // 如果亮度高於閾值，變成白色
      if (brightness > watermarkThreshold) {
        data[i] = 255;     // R
        data[i + 1] = 255; // G
        data[i + 2] = 255; // B
      }
    }
    
    // 將處理後的數據寫回 canvas
    ctx.putImageData(imageData, 0, 0);
    setPreviewImageUrl(canvas.toDataURL('image/png'));
    setIsRemovingWatermark(false);
  }, [watermarkThreshold]);
  
  // 旋轉圖片
  const handleRotate = useCallback((degrees: number) => {
    if (!previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 儲存當前狀態到歷史記錄
    const currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setEditHistory(prev => [...prev, currentImageData]);
    
    // 創建臨時 canvas 來處理旋轉
    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    if (!tempCtx) return;
    
    // 複製當前圖片
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    tempCtx.drawImage(canvas, 0, 0);
    
    // 計算旋轉後的尺寸
    const radians = (degrees * Math.PI) / 180;
    const isRightAngle = degrees === 90 || degrees === -90 || degrees === 270;
    
    if (isRightAngle) {
      canvas.width = tempCanvas.height;
      canvas.height = tempCanvas.width;
    }
    
    // 清除並旋轉
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(radians);
    ctx.drawImage(tempCanvas, -tempCanvas.width / 2, -tempCanvas.height / 2);
    ctx.restore();
    
    setPreviewImageUrl(canvas.toDataURL('image/png'));
  }, []);

  // 矩形塗白 - 滑鼠事件處理
  const handleRectMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isRectErasing || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    setIsSelectingRect(true);
    setRectSelection({
      startX: x,
      startY: y,
      endX: x,
      endY: y,
    });
  }, [isRectErasing]);

  const handleRectMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isSelectingRect || !rectSelection || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    setRectSelection(prev => prev ? {
      ...prev,
      endX: x,
      endY: y,
    } : null);
  }, [isSelectingRect, rectSelection]);

  const handleRectMouseUp = useCallback(() => {
    if (!isSelectingRect || !rectSelection || !previewCanvasRef.current) {
      setIsSelectingRect(false);
      return;
    }
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 儲存當前狀態到歷史記錄
    const currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setEditHistory(prev => [...prev, currentImageData]);
    
    // 計算矩形區域
    const left = Math.min(rectSelection.startX, rectSelection.endX);
    const top = Math.min(rectSelection.startY, rectSelection.endY);
    const width = Math.abs(rectSelection.endX - rectSelection.startX);
    const height = Math.abs(rectSelection.endY - rectSelection.startY);
    
    // 塗白矩形區域
    ctx.fillStyle = 'white';
    ctx.fillRect(left, top, width, height);
    
    setPreviewImageUrl(canvas.toDataURL('image/png'));
    setIsSelectingRect(false);
    setRectSelection(null);
  }, [isSelectingRect, rectSelection]);

  // 裁切功能 - 滑鼠事件處理
  const handleCropMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isCropping || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    setIsSelectingCrop(true);
    setCropSelection({
      startX: x,
      startY: y,
      endX: x,
      endY: y,
    });
  }, [isCropping]);

  const handleCropMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isSelectingCrop || !cropSelection || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    
    setCropSelection(prev => prev ? {
      ...prev,
      endX: x,
      endY: y,
    } : null);
  }, [isSelectingCrop, cropSelection]);

  const handleCropMouseUp = useCallback(() => {
    setIsSelectingCrop(false);
  }, []);

  // 確認裁切
  const handleConfirmCropSelection = useCallback(() => {
    if (!cropSelection || !previewCanvasRef.current) return;
    
    const canvas = previewCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // 儲存當前狀態到歷史記錄
    const currentImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setEditHistory(prev => [...prev, currentImageData]);
    
    // 計算裁切區域
    const left = Math.min(cropSelection.startX, cropSelection.endX);
    const top = Math.min(cropSelection.startY, cropSelection.endY);
    const width = Math.abs(cropSelection.endX - cropSelection.startX);
    const height = Math.abs(cropSelection.endY - cropSelection.startY);
    
    if (width < 10 || height < 10) {
      setCropSelection(null);
      return;
    }
    
    // 創建臨時 canvas 來儲存裁切區域
    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    if (!tempCtx) return;
    
    tempCanvas.width = width;
    tempCanvas.height = height;
    tempCtx.drawImage(canvas, left, top, width, height, 0, 0, width, height);
    
    // 更新主 canvas
    canvas.width = width;
    canvas.height = height;
    ctx.drawImage(tempCanvas, 0, 0);
    
    setPreviewImageUrl(canvas.toDataURL('image/png'));
    setCropSelection(null);
    setIsCropping(false);
  }, [cropSelection]);

  // 取消裁切
  const handleCancelCropSelection = useCallback(() => {
    setCropSelection(null);
    setIsCropping(false);
  }, []);

  // 統一的滑鼠事件處理
  const handleCanvasMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isRectErasing) {
      handleRectMouseDown(e);
    } else if (isCropping) {
      handleCropMouseDown(e);
    } else if (isErasing) {
      handlePreviewMouseDown(e);
    }
  }, [isRectErasing, isCropping, isErasing, handleRectMouseDown, handleCropMouseDown, handlePreviewMouseDown]);

  const handleCanvasMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isRectErasing) {
      handleRectMouseMove(e);
    } else if (isCropping) {
      handleCropMouseMove(e);
    } else if (isErasing) {
      handlePreviewMouseMove(e);
    }
  }, [isRectErasing, isCropping, isErasing, handleRectMouseMove, handleCropMouseMove, handlePreviewMouseMove]);

  const handleCanvasMouseUp = useCallback(() => {
    if (isRectErasing) {
      handleRectMouseUp();
    } else if (isCropping) {
      handleCropMouseUp();
    }
  }, [isRectErasing, isCropping, handleRectMouseUp, handleCropMouseUp]);

  // 計算矩形選取區域的顯示座標
  const getRectSelectionStyle = useCallback(() => {
    if (!rectSelection || !previewCanvasRef.current) return null;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / canvas.width;
    const scaleY = rect.height / canvas.height;
    
    const left = Math.min(rectSelection.startX, rectSelection.endX) * scaleX;
    const top = Math.min(rectSelection.startY, rectSelection.endY) * scaleY;
    const width = Math.abs(rectSelection.endX - rectSelection.startX) * scaleX;
    const height = Math.abs(rectSelection.endY - rectSelection.startY) * scaleY;
    
    return { left, top, width, height };
  }, [rectSelection]);

  const getCropSelectionStyle = useCallback(() => {
    if (!cropSelection || !previewCanvasRef.current) return null;
    
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width / canvas.width;
    const scaleY = rect.height / canvas.height;
    
    const left = Math.min(cropSelection.startX, cropSelection.endX) * scaleX;
    const top = Math.min(cropSelection.startY, cropSelection.endY) * scaleY;
    const width = Math.abs(cropSelection.endX - cropSelection.startX) * scaleX;
    const height = Math.abs(cropSelection.endY - cropSelection.startY) * scaleY;
    
    return { left, top, width, height };
  }, [cropSelection]);

  // 當預覽對話框開啟時，初始化 canvas 和 editHistory
  useEffect(() => {
    if (showPreviewDialog && previewCanvas) {
      // 使用 setTimeout 確保 DOM 已渲染
      const timer = setTimeout(() => {
        if (previewCanvasRef.current) {
          const ctx = previewCanvasRef.current.getContext('2d');
          if (ctx) {
            previewCanvasRef.current.width = previewCanvas.width;
            previewCanvasRef.current.height = previewCanvas.height;
            ctx.drawImage(previewCanvas, 0, 0);
            
            // 初始化 editHistory，確保復原功能可用
            const initialImageData = ctx.getImageData(0, 0, previewCanvasRef.current.width, previewCanvasRef.current.height);
            setEditHistory([initialImageData]);
          }
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showPreviewDialog, previewCanvas]);

  const selectionRect = useMemo(() => getSelectionRect(), [selection]);
  
  // 鍵盤左右鍵切換頁面，+/- 鍵控制縮放
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 只在沒有按下修飾鍵時處理
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPrevPage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToNextPage();
      } else if (e.key === '+' || e.key === '=') {
        // 放大（每次 10%，最大 200%）
        e.preventDefault();
        setScale(prev => Math.min(2.0, prev + 0.1));
      } else if (e.key === '-' || e.key === '_') {
        // 縮小（每次 10%，最小 50%）
        e.preventDefault();
        setScale(prev => Math.max(0.5, prev - 0.1));
      }
    };

    // 監聽鍵盤事件
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pageNumber, numPages, loading]);

  // 調試日誌：檢查確認按鈕的顯示條件
  useEffect(() => {
    if (cropMode) {
      console.log('[PdfViewerWithCrop] 框選狀態:', {
        cropMode,
        hasSelection: !!selection,
        selection: selection ? JSON.stringify(selection) : null,
        hasSelectionRect: !!selectionRect,
        selectionRect_width: selectionRect?.width,
        selectionRect_height: selectionRect?.height,
        selectionRect_full: selectionRect ? JSON.stringify(selectionRect) : null,
        width_gt_10: selectionRect ? selectionRect.width > 10 : false,
        height_gt_10: selectionRect ? selectionRect.height > 10 : false,
        isValid: selectionRect ? (selectionRect.width > 10 && selectionRect.height > 10) : false,
        shouldShowButton: !!(selection && selectionRect && selectionRect.width > 10 && selectionRect.height > 10),
      });
    }
  }, [cropMode, selection, selectionRect]);

  // 自動截圖功能 - 根據 AI 辨識的座標自動截取圖片，並開啟預覽對話框讓用戶編輯
  const handleAutoCrop = useCallback(async () => {
    if (!autoCropBounds || autoCropBounds.length === 0 || !pageRef.current) {
      return;
    }
    
    setIsAutoCropping(true);
    setAutoCropTotal(autoCropBounds.length);
    setAutoCropProgress(0);
    
    const previewQueue: Array<{ questionId: string; blob: Blob; canvas: HTMLCanvasElement }> = [];
    
    for (let i = 0; i < autoCropBounds.length; i++) {
      const bound = autoCropBounds[i];
      setAutoCropProgress(i + 1);
      
      // 切換到對應頁面
      if (bound.pageNumber !== pageNumber) {
        setPageNumber(bound.pageNumber);
        // 等待頁面渲染完成
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      
      // 找到 PDF canvas
      const pageCanvas = pageRef.current?.querySelector('canvas');
      if (!pageCanvas) {
        console.error('找不到 PDF canvas');
        continue;
      }
      
      try {
        // 將百分比座標轉換為實際像素座標
        const canvasWidth = pageCanvas.width;
        const canvasHeight = pageCanvas.height;
        
        const cropX = (bound.x / 100) * canvasWidth;
        const cropY = (bound.y / 100) * canvasHeight;
        const cropWidth = (bound.width / 100) * canvasWidth;
        const cropHeight = (bound.height / 100) * canvasHeight;
        
        // 創建新的 canvas 來截取選中區域
        const cropCanvas = document.createElement('canvas');
        const ctx = cropCanvas.getContext('2d');
        if (!ctx) continue;
        
        cropCanvas.width = cropWidth;
        cropCanvas.height = cropHeight;
        
        // 從原始 canvas 截取選中區域
        ctx.drawImage(
          pageCanvas,
          cropX, cropY, cropWidth, cropHeight,
          0, 0, cropWidth, cropHeight
        );
        
        // 轉換為 Blob
        const blob = await new Promise<Blob | null>((resolve) => {
          cropCanvas.toBlob(resolve, 'image/png');
        });
        
        if (blob) {
          previewQueue.push({ questionId: bound.questionId, blob, canvas: cropCanvas });
        }
      } catch (err) {
        console.error('自動截圖失敗:', err);
      }
    }
    
    setIsAutoCropping(false);
    
    // 如果有截圖結果，開啟預覽對話框讓用戶編輯
    if (previewQueue.length > 0) {
      setAutoCropPreviewQueue(previewQueue);
      setCurrentAutoCropIndex(0);
      setAutoCropResults([]);
      
      // 設定第一張圖片到預覽 canvas
      const firstItem = previewQueue[0];
      setPreviewCanvas(firstItem.canvas);
      setPreviewImageUrl(URL.createObjectURL(firstItem.blob));
      setEditHistory([]);
      setShowPreviewDialog(true);
    }
  }, [autoCropBounds, pageNumber]);

  if (!url) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-card/50 rounded-lg border border-border ${className}`}
        style={{ height }}
      >
        <FileText className="w-12 h-12 text-muted-foreground mb-2" />
        <p className="text-muted-foreground">尚無 PDF 檔案</p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col h-full ${className}`}>
      {/* 工具列 */}
      {showToolbar && (
        <div className="flex items-center justify-between gap-2 p-2 bg-card/50 border border-border rounded-t-lg">
          {/* 頁面導航 */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={goToPrevPage}
              disabled={pageNumber <= 1 || loading}
              className="h-8 w-8"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[80px] text-center">
              {loading ? "載入中..." : `${pageNumber} / ${numPages}`}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={goToNextPage}
              disabled={pageNumber >= numPages || loading}
              className="h-8 w-8"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* 縮放控制 */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomOut}
              disabled={scale <= 0.5 || loading}
              className="h-8 w-8"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[50px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomIn}
              disabled={scale >= 3.0 || loading}
              className="h-8 w-8"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>

          {/* 框選截圖按鈕 */}
          <div className="flex items-center gap-1">
            {(() => {
              console.log('[Render] cropMode:', cropMode, 'batchMode:', batchMode, 'selection:', selection);
              return cropMode || batchMode;
            })() ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={batchMode ? handleBatchCancel : handleCropCancel}
                  className="h-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  <X className="w-4 h-4 mr-1" />
                  取消
                </Button>
                {batchMode && batchImages.length > 0 && (
                  <span className="text-sm text-muted-foreground px-2">
                    已截取 {batchImages.length} 張
                    {batchTargetCount > 0 && ` / ${batchTargetCount}`}
                  </span>
                )}
                {!batchMode && selection && (() => {
                  const rect = getSelectionRect();
                  const hasValidSelection = rect && rect.width >= 10 && rect.height >= 10;
                  return (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleCropConfirm}
                      disabled={!hasValidSelection}
                      className="h-8 bg-green-600 hover:bg-green-700 disabled:opacity-50"
                      title={hasValidSelection ? '確認截圖' : '請框選更大的區域（至少 10x10 像素）'}
                    >
                      <Check className="w-4 h-4 mr-1" />
                      確認截圖
                    </Button>
                  );
                })()}
                {batchMode && selection && (() => {
                  const rect = getSelectionRect();
                  const hasValidSelection = rect && rect.width >= 10 && rect.height >= 10;
                  return (
                    <Button
                      variant="default"
                      size="sm"
                      onClick={handleCropConfirm}
                      disabled={!hasValidSelection}
                      className="h-8 bg-green-600 hover:bg-green-700 disabled:opacity-50"
                      title={hasValidSelection ? '添加截圖' : '請框選更大的區域（至少 10x10 像素）'}
                    >
                      <Check className="w-4 h-4 mr-1" />
                      添加
                    </Button>
                  );
                })()}
                {batchMode && batchImages.length > 0 && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={handleBatchComplete}
                    className="h-8 bg-blue-600 hover:bg-blue-700"
                  >
                    完成批次截圖
                  </Button>
                )}
              </>
            ) : (
              <>
                {showToolbar && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onCropModeChange?.(true)}
                    className="h-8"
                    title="框選截圖"
                  >
                    <Crop className="w-4 h-4 mr-1" />
                    框選截圖
                  </Button>
                )}
                {showToolbar && onBatchCropComplete && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      onBatchModeChange?.(true);
                      onCropModeChange?.(true);
                    }}
                    className="h-8"
                    title="批次截圖"
                  >
                    <Crop className="w-4 h-4 mr-1" />
                    批次截圖
                  </Button>
                )}
                {autoCropBounds && autoCropBounds.length > 0 && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={handleAutoCrop}
                    disabled={isAutoCropping}
                    className="h-8 bg-purple-600 hover:bg-purple-700"
                    title="AI 自動截圖"
                  >
                    {isAutoCropping ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                        截圖中 ({autoCropProgress}/{autoCropTotal})
                      </>
                    ) : (
                      <>
                        <Crop className="w-4 h-4 mr-1" />
                        AI 自動截圖 ({autoCropBounds.length})
                      </>
                    )}
                  </Button>
                )}
              </>
            )}
          </div>

          {/* 在新分頁開啟 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={openInNewTab}
            className="h-8 w-8"
            title="在新分頁開啟"
          >
            <ExternalLink className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* 框選模式提示 */}
      {cropMode && (
        <div className="bg-blue-50 border-b border-blue-200 px-3 py-2 text-sm text-blue-700">
          <Crop className="w-4 h-4 inline-block mr-2" />
          框選模式：在 PDF 上拖曳滑鼠框選要截取的區域
        </div>
      )}

      {/* 獨立工具列 - 當 showToolbar 為 false 時只顯示頁面導航和縮放控制 */}
      {!showToolbar && !cropMode && !batchMode && (
        <div className="flex items-center justify-between gap-2 p-2 bg-card/50 border border-border rounded-t-lg">
          {/* 左側：頁面導航 */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={goToPrevPage}
              disabled={pageNumber <= 1 || loading}
              className="h-8 w-8"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[80px] text-center">
              {loading ? "載入中..." : `${pageNumber} / ${numPages}`}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={goToNextPage}
              disabled={pageNumber >= numPages || loading}
              className="h-8 w-8"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            
            {/* 縮放控制 */}
            <div className="border-l border-border h-6 mx-2" />
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomOut}
              disabled={scale <= 0.5 || loading}
              className="h-8 w-8"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[50px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomIn}
              disabled={scale >= 3.0 || loading}
              className="h-8 w-8"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
          
          {/* 右側：在新分頁開啟 */}
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => window.open(url, "_blank")}
              disabled={!url}
              className="h-8 w-8"
              title="在新分頁開啟"
            >
              <ExternalLink className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* PDF 內容 */}
      <div
        ref={containerRef}
        className={`flex-1 overflow-auto bg-muted/20 border border-border ${showToolbar ? "rounded-b-lg border-t-0" : "rounded-lg"} ${cropMode ? "cursor-crosshair" : ""}`}
        style={{ minHeight: 0 }}
      >
        {loading && !error && (
          <div className="flex items-center justify-center h-full absolute inset-0 bg-muted/20 z-10">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
            <AlertCircle className="w-12 h-12 mb-2 text-destructive" />
            <p className="mb-2">{error}</p>
            <Button variant="outline" size="sm" onClick={openInNewTab}>
              <ExternalLink className="w-4 h-4 mr-2" />
              在新分頁開啟
            </Button>
          </div>
        )}

        {!error && (
          <div 
            ref={pageRef}
            className="relative min-w-full"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <Document
              file={proxyUrl}
              onLoadSuccess={onDocumentLoadSuccess}
              onLoadError={onDocumentLoadError}
              loading={null}
              error={null}
              className="flex flex-col items-center py-4"
            >
              <Page
                pageNumber={pageNumber}
                scale={scale}
                loading={null}
                renderTextLayer={true}
                renderAnnotationLayer={false}
                className="shadow-lg pdf-text-selectable"
              />
            </Document>
            
            {/* 框選區域顯示 */}
            {cropMode && selection && selectionRect && (
              <div
                className="absolute border-2 border-blue-500 bg-blue-500/20"
                style={{
                  left: selectionRect.left + canvasOffset.left,
                  top: selectionRect.top + canvasOffset.top,
                  width: selectionRect.width,
                  height: selectionRect.height,
                  pointerEvents: isSelecting ? 'none' : 'auto',
                }}
              >
                {/* 尺寸提示 */}
                <div className="absolute -top-6 left-0 bg-blue-500 text-white text-xs px-2 py-0.5 rounded pointer-events-none">
                  {Math.round(selectionRect.width)} x {Math.round(selectionRect.height)}
                </div>
                
                {/* 拖曳提示 */}
                {isSelecting && (
                  <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-blue-600 text-white text-sm px-3 py-1.5 rounded-lg shadow-lg pointer-events-none">
                    釋放滑鼠完成框選
                  </div>
                )}
                
                {/* 調整控制點（只在非框選狀態顯示） */}
                {!isSelecting && (
                  <>
                    {/* 四個角落控制點 */}
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nwse-resize hover:scale-125 transition-transform"
                      style={{ left: -6, top: -6 }}
                      onMouseDown={(e) => handleResizeStart(e, 'nw')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nesw-resize hover:scale-125 transition-transform"
                      style={{ right: -6, top: -6 }}
                      onMouseDown={(e) => handleResizeStart(e, 'ne')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nesw-resize hover:scale-125 transition-transform"
                      style={{ left: -6, bottom: -6 }}
                      onMouseDown={(e) => handleResizeStart(e, 'sw')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-nwse-resize hover:scale-125 transition-transform"
                      style={{ right: -6, bottom: -6 }}
                      onMouseDown={(e) => handleResizeStart(e, 'se')}
                    />
                    
                    {/* 四條邊緣控制點 */}
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-ns-resize hover:scale-125 transition-transform"
                      style={{ left: '50%', top: -6, transform: 'translateX(-50%)' }}
                      onMouseDown={(e) => handleResizeStart(e, 'n')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-ns-resize hover:scale-125 transition-transform"
                      style={{ left: '50%', bottom: -6, transform: 'translateX(-50%)' }}
                      onMouseDown={(e) => handleResizeStart(e, 's')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-ew-resize hover:scale-125 transition-transform"
                      style={{ left: -6, top: '50%', transform: 'translateY(-50%)' }}
                      onMouseDown={(e) => handleResizeStart(e, 'w')}
                    />
                    <div
                      className="resize-handle absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full cursor-ew-resize hover:scale-125 transition-transform"
                      style={{ right: -6, top: '50%', transform: 'translateY(-50%)' }}
                      onMouseDown={(e) => handleResizeStart(e, 'e')}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 截圖預覽對話框 */}
      <Dialog open={showPreviewDialog} onOpenChange={setShowPreviewDialog}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {autoCropPreviewQueue.length > 0 
                ? `AI 自動截圖 - 第 ${currentAutoCropIndex + 1} / ${autoCropPreviewQueue.length} 張`
                : '圖片預覽'}
            </DialogTitle>
            {autoCropPreviewQueue.length > 0 && (
              <p className="text-sm text-muted-foreground">
                請使用工具列編輯圖片，完成後點擊「確認並繼續」處理下一張
              </p>
            )}
          </DialogHeader>
          
          <div className="space-y-4">
            {/* 工具列 - 第一行：塗白工具 */}
            <div className="flex flex-wrap items-center gap-2 p-3 bg-muted/50 rounded-lg">
              {/* 筆刷塗白 */}
              <Button
                variant={isErasing && !isRectErasing ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setIsErasing(!isErasing || isRectErasing);
                  setIsRectErasing(false);
                  setIsCropping(false);
                  setIsRemovingWatermark(false);
                }}
                className={isErasing && !isRectErasing ? "bg-red-500 hover:bg-red-600" : ""}
              >
                <Eraser className="w-4 h-4 mr-1" />
                筆刷塗白
              </Button>
              
              {/* 矩形塗白 */}
              <Button
                variant={isRectErasing ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setIsRectErasing(!isRectErasing);
                  setIsErasing(false);
                  setIsCropping(false);
                  setIsRemovingWatermark(false);
                }}
                className={isRectErasing ? "bg-orange-500 hover:bg-orange-600" : ""}
              >
                <Square className="w-4 h-4 mr-1" />
                矩形塗白
              </Button>
              
              {/* 筆刷大小調整 */}
              {isErasing && !isRectErasing && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">筆刷:</span>
                  <Slider
                    value={[eraserSize]}
                    onValueChange={(value) => setEraserSize(value[0])}
                    min={5}
                    max={50}
                    step={5}
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground w-8">{eraserSize}px</span>
                </div>
              )}
              
              <div className="border-l border-border h-6 mx-1" />
              
              {/* 移除浮水印 */}
              <Button
                variant={isRemovingWatermark ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setIsRemovingWatermark(!isRemovingWatermark);
                  setIsErasing(false);
                  setIsRectErasing(false);
                  setIsCropping(false);
                }}
                className={isRemovingWatermark ? "bg-purple-500 hover:bg-purple-600" : ""}
              >
                <Droplets className="w-4 h-4 mr-1" />
                移除浮水印
              </Button>
              
              {/* 浮水印閾值調整 */}
              {isRemovingWatermark && (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">閾值:</span>
                  <Slider
                    value={[watermarkThreshold]}
                    onValueChange={(value) => setWatermarkThreshold(value[0])}
                    min={100}
                    max={240}
                    step={10}
                    className="w-24"
                  />
                  <span className="text-sm text-muted-foreground w-8">{watermarkThreshold}</span>
                </div>
              )}
              
              <div className="border-l border-border h-6 mx-1" />
              
              {/* 裁切工具 */}
              <Button
                variant={isCropping ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setIsCropping(!isCropping);
                  setIsErasing(false);
                  setIsRectErasing(false);
                  setIsRemovingWatermark(false);
                  setCropSelection(null);
                }}
                className={isCropping ? "bg-blue-500 hover:bg-blue-600" : ""}
              >
                <Scissors className="w-4 h-4 mr-1" />
                裁切
              </Button>
              
              <div className="border-l border-border h-6 mx-1" />
              
              {/* 旋轉工具 */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRotate(-90)}
                title="逆時針旋轉 90°"
              >
                <RotateCcw className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRotate(90)}
                title="順時針旋轉 90°"
              >
                <RotateCw className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleRotate(180)}
                title="旋轉 180°"
              >
                <FlipVertical2 className="w-4 h-4" />
              </Button>
              
              <div className="border-l border-border h-6 mx-1" />
              
              {/* 復原 */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleUndo}
                disabled={editHistory.length <= 1}
              >
                <Undo2 className="w-4 h-4 mr-1" />
                復原
              </Button>
            </div>
            
            {/* 提示文字 */}
            {isErasing && !isRectErasing && (
              <p className="text-sm text-muted-foreground text-center">
                點擊或拖曳塗白不需要的區域
              </p>
            )}
            {isRectErasing && (
              <p className="text-sm text-muted-foreground text-center">
                框選要塗白的矩形區域
              </p>
            )}
            {isCropping && !cropSelection && (
              <p className="text-sm text-muted-foreground text-center">
                框選要保留的區域
              </p>
            )}
            {isCropping && cropSelection && (
              <div className="flex items-center justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCancelCropSelection}
                >
                  <X className="w-4 h-4 mr-1" />
                  取消裁切
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleConfirmCropSelection}
                  className="bg-blue-500 hover:bg-blue-600"
                >
                  <Check className="w-4 h-4 mr-1" />
                  確認裁切
                </Button>
              </div>
            )}
            {isRemovingWatermark && (
              <div className="flex flex-col items-center gap-2">
                <p className="text-sm text-muted-foreground text-center">
                  調整閾值以移除浮水印（亮度高於閾值的像素會變成白色）
                </p>
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleRemoveWatermark}
                  className="bg-purple-500 hover:bg-purple-600"
                >
                  <Check className="w-4 h-4 mr-1" />
                  確認移除
                </Button>
              </div>
            )}
            
            {/* 圖片預覽區域 */}
            <div className="relative flex justify-center bg-muted/20 rounded-lg p-4 overflow-auto max-h-[400px]">
              <div className="relative inline-block">
                <canvas
                  ref={previewCanvasRef}
                  className={`max-w-full h-auto shadow-lg ${
                    isErasing && !isRectErasing ? 'cursor-crosshair' : 
                    isRectErasing || isCropping ? 'cursor-crosshair' : ''
                  }`}
                  onMouseDown={handleCanvasMouseDown}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={handleCanvasMouseUp}
                  onMouseLeave={handleCanvasMouseUp}
                />
                
                {/* 矩形塗白選取框 */}
                {isSelectingRect && rectSelection && getRectSelectionStyle() && (
                  <div
                    className="absolute border-2 border-dashed border-orange-500 bg-orange-500/20 pointer-events-none"
                    style={{
                      left: getRectSelectionStyle()!.left,
                      top: getRectSelectionStyle()!.top,
                      width: getRectSelectionStyle()!.width,
                      height: getRectSelectionStyle()!.height,
                    }}
                  />
                )}
                
                {/* 裁切選取框 */}
                {cropSelection && getCropSelectionStyle() && (
                  <div
                    className="absolute border-2 border-dashed border-blue-500 bg-blue-500/20 pointer-events-none"
                    style={{
                      left: getCropSelectionStyle()!.left,
                      top: getCropSelectionStyle()!.top,
                      width: getCropSelectionStyle()!.width,
                      height: getCropSelectionStyle()!.height,
                    }}
                  />
                )}
              </div>
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={handleCancelPreview}>
              {autoCropPreviewQueue.length > 0 ? '取消全部' : '取消'}
            </Button>
            <Button onClick={handleConfirmCrop} disabled={isCropping && !!cropSelection}>
              <Check className="w-4 h-4 mr-2" />
              {autoCropPreviewQueue.length > 0 
                ? (currentAutoCropIndex < autoCropPreviewQueue.length - 1 ? '確認並繼續' : '確認並完成')
                : '確認使用'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 批次截圖預覽區域 */}
      {batchMode && batchImages.length > 0 && (
        <div className="mt-2 p-3 bg-muted/50 rounded-lg">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">
              已截取的圖片 ({batchImages.length}{batchTargetCount > 0 ? ` / ${batchTargetCount}` : ''})
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setBatchImages([])}
              className="text-red-600 hover:text-red-700"
            >
              清除全部
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {batchImages.map((img, index) => (
              <div key={index} className="relative group">
                <img
                  src={img.preview}
                  alt={`截圖 ${index + 1}`}
                  className="w-20 h-20 object-cover rounded border border-border"
                />
                <div className="absolute -top-2 -left-2 w-5 h-5 bg-blue-500 text-white text-xs rounded-full flex items-center justify-center">
                  {index + 1}
                </div>
                <button
                  onClick={() => handleRemoveBatchImage(index)}
                  className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
