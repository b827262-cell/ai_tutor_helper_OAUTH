/**
 * OcrImageDialog - 貼圖 OCR 辨識對話框
 * 使用者可以貼上截圖或上傳圖片，後端用 Vision LLM 辨識文字，
 * 確認後插入到富文本編輯器。
 */
import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { ScanText, Upload, Clipboard, Loader2, CheckCircle2, XCircle } from "lucide-react";

interface OcrImageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 確認後呼叫，傳入辨識結果文字 */
  onInsert: (text: string) => void;
  /** 確認後是否同時保留圖片（預設：只插入文字，不保留圖片） */
  keepImage?: boolean;
}

export default function OcrImageDialog({
  open,
  onOpenChange,
  onInsert,
}: OcrImageDialogProps) {
  const [imagePreview, setImagePreview] = useState<string | null>(null); // base64 預覽
  const [imageUrl, setImageUrl] = useState<string | null>(null); // S3 URL
  const [ocrText, setOcrText] = useState<string>("");
  const [isUploading, setIsUploading] = useState(false);
  const [isOcring, setIsOcring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteAreaRef = useRef<HTMLDivElement>(null);

  const uploadImageMutation = trpc.storage.uploadImage.useMutation();
  const ocrMutation = trpc.storage.ocrImage.useMutation();

  // 重置狀態
  const resetState = useCallback(() => {
    setImagePreview(null);
    setImageUrl(null);
    setOcrText("");
    setError(null);
    setIsUploading(false);
    setIsOcring(false);
  }, []);

  useEffect(() => {
    if (!open) resetState();
  }, [open, resetState]);

  // 處理圖片（base64 → 上傳 S3 → OCR）
  const processImage = useCallback(async (base64WithPrefix: string, filename: string, mimeType: string) => {
    setImagePreview(base64WithPrefix);
    setOcrText("");
    setError(null);
    setIsUploading(true);

    try {
      const base64Data = base64WithPrefix.split(',')[1];
      const result = await uploadImageMutation.mutateAsync({
        filename,
        contentType: mimeType,
        base64Data,
      });
      setImageUrl(result.url);
      setIsUploading(false);

      // 自動開始 OCR
      setIsOcring(true);
      const ocr = await ocrMutation.mutateAsync({ imageUrl: result.url });
      setOcrText(ocr.text);
      setIsOcring(false);
    } catch (err: any) {
      setError(err.message || "辨識失敗，請重試");
      setIsUploading(false);
      setIsOcring(false);
    }
  }, [uploadImageMutation, ocrMutation]);

  // 對話框開啟時，在 document 層級監聴 paste 事件，並自動 focus 到貼上區域
  useEffect(() => {
    if (!open || imagePreview) return;
    // 延遲 focus 到貼上區域（等 Radix Dialog 動畫完成）
    const focusTimer = setTimeout(() => {
      pasteAreaRef.current?.focus();
    }, 150);
    const handleDocPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          e.preventDefault();
          e.stopPropagation();
          const blob = items[i].getAsFile();
          if (!blob) continue;
          const reader = new FileReader();
          reader.onload = async (event) => {
            const base64WithPrefix = event.target?.result as string;
            await processImage(base64WithPrefix, `paste-${Date.now()}.png`, items[i].type);
          };
          reader.readAsDataURL(blob);
          return;
        }
      }
    };
    // 同時在 document 和 window 上都加，確保捕捉到
    document.addEventListener('paste', handleDocPaste, true); // capture phase
    window.addEventListener('paste', handleDocPaste);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('paste', handleDocPaste, true);
      window.removeEventListener('paste', handleDocPaste);
    };
  }, [open, imagePreview, processImage]);

  // 從檔案選擇
  const handleFileSelect = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64WithPrefix = event.target?.result as string;
      await processImage(base64WithPrefix, file.name, file.type);
    };
    reader.readAsDataURL(file);
    // 重置 input，允許重複選同一檔案
    e.target.value = '';
  }, [processImage]);

  // 從剪貼簿貼上
  const handlePasteFromClipboard = useCallback(async () => {
    // 先嘗試 Clipboard API（需要 HTTPS + 權限）
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find(t => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const reader = new FileReader();
          reader.onload = async (event) => {
            const base64WithPrefix = event.target?.result as string;
            await processImage(base64WithPrefix, `paste-${Date.now()}.png`, imageType);
          };
          reader.readAsDataURL(blob);
          return;
        }
      }
      setError("剪貼簿中沒有圖片，請先複製截圖再點擊貼上");
    } catch {
      // Clipboard API 失敗（權限被拒），將 focus 移到貼上區域並提示按 Ctrl+V
      pasteAreaRef.current?.focus();
      setError("請點擊下方貼上區域，再按 Ctrl+V 貼上截圖");
    }
  }, [processImage]);

  // 監聽 Ctrl+V 貼上事件
  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        e.preventDefault();
        const blob = items[i].getAsFile();
        if (!blob) continue;
        const reader = new FileReader();
        reader.onload = async (event) => {
          const base64WithPrefix = event.target?.result as string;
          await processImage(base64WithPrefix, `paste-${Date.now()}.png`, items[i].type);
        };
        reader.readAsDataURL(blob);
        return;
      }
    }
  }, [processImage]);

  // 重新 OCR
  const handleReOcr = useCallback(async () => {
    if (!imageUrl) return;
    setIsOcring(true);
    setError(null);
    try {
      const ocr = await ocrMutation.mutateAsync({ imageUrl });
      setOcrText(ocr.text);
    } catch (err: any) {
      setError(err.message || "辨識失敗，請重試");
    }
    setIsOcring(false);
  }, [imageUrl, ocrMutation]);

  // 確認插入
  const handleInsert = useCallback(() => {
    if (!ocrText.trim()) return;
    onInsert(ocrText);
    onOpenChange(false);
  }, [ocrText, onInsert, onOpenChange]);

  const isLoading = isUploading || isOcring;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanText className="w-5 h-5 text-primary" />
            貼圖 OCR 辨識
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* 圖片輸入區 */}
          {!imagePreview ? (
            <div
              ref={pasteAreaRef}
              onPaste={handlePaste}
              tabIndex={0}
              className="border-2 border-dashed border-border rounded-xl p-8 text-center space-y-4 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 cursor-text"
              onClick={() => pasteAreaRef.current?.focus()}
            >
              <div className="text-muted-foreground text-sm">
                <p className="font-medium text-base mb-1">貼上截圖或選擇圖片</p>
                <p>點擊此區域後，直接按 <kbd className="px-1.5 py-0.5 bg-muted rounded text-xs font-mono">Ctrl+V</kbd> 貼上截圖</p>
                <p className="text-xs mt-1 text-primary">↑ 對話框開啟後已自動聞聴 Ctrl+V，直接貼即可</p>
              </div>
              <div className="flex gap-2 justify-center">
                <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handlePasteFromClipboard(); }}>
                  <Clipboard className="w-4 h-4 mr-1.5" />
                  從剪貼簿貼上
                </Button>
                <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); handleFileSelect(); }}>
                  <Upload className="w-4 h-4 mr-1.5" />
                  選擇圖片
                </Button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {/* 圖片預覽 */}
              <div className="relative border border-border rounded-xl overflow-hidden bg-muted/30">
                <img
                  src={imagePreview}
                  alt="OCR 圖片"
                  className="max-h-48 w-full object-contain"
                />
                {isLoading && (
                  <div className="absolute inset-0 bg-background/70 flex items-center justify-center">
                    <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                      <span>{isUploading ? "上傳中..." : "辨識中..."}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 換圖按鈕 */}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { resetState(); }}
                  disabled={isLoading}
                >
                  換一張圖片
                </Button>
                {imageUrl && !isLoading && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleReOcr}
                  >
                    重新辨識
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* 錯誤提示 */}
          {error && (
            <div className="flex items-start gap-2 p-3 bg-destructive/10 border border-destructive/30 rounded-lg text-sm text-destructive">
              <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* OCR 結果 */}
          {ocrText && !isLoading && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-green-700">
                <CheckCircle2 className="w-4 h-4" />
                <span className="font-medium">辨識完成，可以編輯後插入</span>
              </div>
              <Textarea
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                className="min-h-[180px] font-mono text-sm"
                placeholder="辨識結果..."
              />
              <p className="text-xs text-muted-foreground">
                可以直接編輯辨識結果，確認無誤後點擊「插入文字」
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            onClick={handleInsert}
            disabled={!ocrText.trim() || isLoading}
          >
            <ScanText className="w-4 h-4 mr-1.5" />
            插入文字
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
