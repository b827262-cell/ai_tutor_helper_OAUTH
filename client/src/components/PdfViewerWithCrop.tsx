/**
 * PDF 閱讀器組件
 * 功能：PDF 載入、頁面導航、縮放控制
 */

import { useState, useEffect, useRef, useMemo } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Loader2,
} from "lucide-react";

// 設置 PDF.js worker（使用 unpkg CDN，確保正式環境可用）
pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfViewerProps {
  url: string;
  height?: string;
  showToolbar?: boolean;
  pageNumber?: number;
  onPageChange?: (page: number) => void;
  onNumPagesChange?: (numPages: number) => void;
  scale?: number;
  onScaleChange?: (scale: number) => void;
}

export default function PdfViewerWithCrop({
  url,
  height = "600px",
  showToolbar = true,
  pageNumber: externalPageNumber,
  onPageChange,
  onNumPagesChange,
  scale: externalScale,
  onScaleChange,
}: PdfViewerProps) {
  const [numPages, setNumPages] = useState<number>(0);
  const [internalPageNumber, setInternalPageNumber] = useState<number>(1);
  const [internalScale, setInternalScale] = useState<number>(1.3);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const localFileInputRef = useRef<HTMLInputElement>(null);
  
  // Use external pageNumber if provided, otherwise use internal state
  const pageNumber = externalPageNumber !== undefined ? externalPageNumber : internalPageNumber;
  const setPageNumber = onPageChange || setInternalPageNumber;
  
  // Use external scale if provided, otherwise use internal state
  const scale = externalScale !== undefined ? externalScale : internalScale;
  const setScale = onScaleChange || setInternalScale;
  const containerRef = useRef<HTMLDivElement>(null);

  // 鍵盤快速鍵：左右鍵翻頁，+/- 鍵縮放
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // 若焦點在輸入框/textarea/contenteditable 內，不攔截
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      const isEditable = tag === 'input' || tag === 'textarea' || (e.target as HTMLElement)?.isContentEditable;
      if (isEditable) return;

      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setPageNumber((prev) => Math.max(prev - 1, 1));
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setPageNumber((prev) => Math.min(prev + 1, numPages));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setScale((prev) => Math.min(prev + 0.1, 3.0));
      } else if (e.key === '-') {
        e.preventDefault();
        setScale((prev) => Math.max(prev - 0.1, 0.5));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [numPages, setPageNumber, setScale]);

  // 使用 useMemo 穩定 file prop 的引用
  // 透過後端代理載入 PDF，繞過 CORS 限制
  // base64 data URI 不走代理（避免 414 URI Too Long）
  const proxiedUrl = useMemo(() => {
    if (localBlobUrl) return localBlobUrl; // 本機檔案覆寫
    if (!url) return url;
    if (url.startsWith('data:')) return url; // base64 直接使用
    if (url.startsWith('blob:')) return url; // blob URL 直接使用
    if (url.startsWith('/') || url.includes('/api/pdf-proxy')) return url;
    // 公開 CDN（cloudfront.net 等）直接使用原始 URL，不走後端代理
    // 這類 URL 是公開的，瀏覽器可以直接存取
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
  const fileConfig = useMemo(() => ({
    url: proxiedUrl,
    withCredentials: false,
  }), [proxiedUrl]);

  // PDF.js options（必須在頂層呼叫 useMemo，不能放在 JSX 屬性中）
  const pdfOptions = useMemo(() => ({
    cMapUrl: `https://unpkg.com/pdfjs-dist@${pdfjs.version}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `https://unpkg.com/pdfjs-dist@${pdfjs.version}/standard_fonts/`,
  }), []);

  // PDF 載入成功
  function onDocumentLoadSuccess({ numPages }: { numPages: number }) {
    setNumPages(numPages);
    if (onNumPagesChange) {
      onNumPagesChange(numPages);
    }
    setLoading(false);
    setError(null);
  }

  // PDF 載入失敗
  function onDocumentLoadError(error: Error) {
    console.error("PDF 載入失敗:", error);
    console.error("PDF URL:", url);
    setError(`PDF 載入失敗：${error.message}`);
    setLoading(false);
  }

  // 頁面導航
  function goToPrevPage() {
    setPageNumber((prev) => Math.max(prev - 1, 1));
  }

  function goToNextPage() {
    setPageNumber((prev) => Math.min(prev + 1, numPages));
  }

  // 縮放控制
  function zoomIn() {
    setScale((prev) => Math.min(prev + 0.1, 3.0));
  }

  function zoomOut() {
    setScale((prev) => Math.max(prev - 0.1, 0.5));
  }

  return (
    <div className="flex flex-col h-full bg-background">
      {/* 工具列 */}
      {showToolbar && (
        <div className="flex items-center justify-between gap-2 p-3 bg-card border-b border-border">
          {/* 左側：頁面導航 */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={goToPrevPage}
              disabled={pageNumber <= 1 || loading}
              className="h-9 w-9"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[100px] text-center">
              {loading ? "載入中..." : `${pageNumber} / ${numPages}`}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={goToNextPage}
              disabled={pageNumber >= numPages || loading}
              className="h-9 w-9"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>

          {/* 中間：縮放控制 */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomOut}
              disabled={scale <= 0.5 || loading}
              className="h-9 w-9"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-[60px] text-center">
              {Math.round(scale * 100)}%
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={zoomIn}
              disabled={scale >= 3.0 || loading}
              className="h-9 w-9"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>

          {/* 右側：在新分頁開啟 */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => window.open(url, "_blank")}
              disabled={!url}
              className="h-9 w-9"
              title="在新分頁開啟"
            >
              <ExternalLink className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* 獨立工具列 - 當 showToolbar 為 false 時顯示頁面導航和縮放控制 */}
      {!showToolbar && (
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
        className={`flex-1 overflow-auto bg-muted/20 border border-border ${showToolbar ? "rounded-b-lg border-t-0" : "rounded-lg"}`}
        style={{ minHeight: 0 }}
      >
        {loading && !error && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-primary" />
              <p className="text-sm text-muted-foreground">載入 PDF 中...</p>
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center px-4">
              <p className="text-sm text-destructive mb-2">{error}</p>
              <p className="text-xs text-muted-foreground mb-4">
                此 PDF 無法透過雲端代理載入。可選擇：「在線開啟」直接在瀏覽器閱讀，或「下載 PDF」後點「開啟本機 PDF」載入。
              </p>
              <div className="flex flex-col sm:flex-row gap-2 justify-center">
                {url && !url.startsWith('blob:') && !url.startsWith('data:') && !url.startsWith('/') && (
                  <>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors"
                    >
                      <ExternalLink className="w-4 h-4" />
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
          </div>
        )}

        {!error && (
          <div className="flex justify-center p-4">
            <Document
              file={fileConfig}
              onLoadSuccess={onDocumentLoadSuccess}
              onLoadError={onDocumentLoadError}
              loading={
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              }
              options={pdfOptions}
            >
              <Page
                pageNumber={pageNumber}
                scale={scale}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                className="shadow-lg"
              />
            </Document>
          </div>
        )}
      </div>
    </div>
  );
}
