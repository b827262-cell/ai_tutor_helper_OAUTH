/**
 * PDF 預覽組件
 * 使用 react-pdf 來顯示 PDF，避免 iframe 被 Chrome 封鎖的問題
 * 透過後端代理 API 繞過 CORS 限制
 */

import { useState, useCallback, useMemo } from "react";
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
} from "lucide-react";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// 設定 PDF.js worker（使用 unpkg CDN，確保正式環境可用）
pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfViewerProps {
  url: string | null | undefined;
  className?: string;
  height?: number | string;
  showToolbar?: boolean;
  onError?: (error: Error) => void;
}

export default function PdfViewer({
  url,
  className = "",
  height = 500,
  showToolbar = true,
  onError,
}: PdfViewerProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // 使用代理 API 來載入 PDF，繞過 CORS 限制
  const proxyUrl = useMemo(() => {
    if (!url) return null;
    // 如果是本地 URL 或已經是代理 URL，直接使用
    if (url.startsWith("/") || url.includes("/api/pdf-proxy")) {
      return url;
    }
    // 使用代理 API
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
  };

  const goToNextPage = () => {
    setPageNumber((prev) => Math.min(prev + 1, numPages));
  };

  const zoomIn = () => {
    setScale((prev) => Math.min(prev + 0.2, 3.0));
  };

  const zoomOut = () => {
    setScale((prev) => Math.max(prev - 0.2, 0.5));
  };

  const openInNewTab = () => {
    if (url) {
      window.open(url, "_blank");
    }
  };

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
    <div className={`flex flex-col ${className}`}>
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

      {/* PDF 內容 */}
      <div
        className={`overflow-auto bg-muted/20 border border-border ${showToolbar ? "rounded-b-lg border-t-0" : "rounded-lg"}`}
        style={{ height }}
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
              renderAnnotationLayer={true}
              className="shadow-lg"
            />
          </Document>
        )}
      </div>
    </div>
  );
}
