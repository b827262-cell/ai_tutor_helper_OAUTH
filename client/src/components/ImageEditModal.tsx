import { useState, useRef, useEffect, useCallback } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RotateCcw, RotateCw, Crop, Check, X } from "lucide-react";

interface ImageEditModalProps {
  file: File | null;
  open: boolean;
  onClose: () => void;
  onConfirm: (editedFile: File) => void;
}

export function ImageEditModal({ file, open, onClose, onConfirm }: ImageEditModalProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [rotation, setRotation] = useState(0);
  const [cropTop, setCropTop] = useState(0);
  const [cropBottom, setCropBottom] = useState(0);
  const [cropLeft, setCropLeft] = useState(0);
  const [cropRight, setCropRight] = useState(0);
  const [imgSize, setImgSize] = useState({ width: 0, height: 0 });
  const [imageLoaded, setImageLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // 載入圖片
  useEffect(() => {
    if (!file || !open) return;
    setRotation(0);
    setCropTop(0);
    setCropBottom(0);
    setCropLeft(0);
    setCropRight(0);
    setImageLoaded(false);

    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      imgRef.current = img;
      setImgSize({ width: img.naturalWidth, height: img.naturalHeight });
      setImageLoaded(true);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [file, open]);

  // 計算旋轉後尺寸
  const getRotatedSize = useCallback((w: number, h: number, deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    return {
      rotW: w * cos + h * sin,
      rotH: w * sin + h * cos,
    };
  }, []);

  // 繪製預覽
  const drawPreview = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imageLoaded) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { rotW, rotH } = getRotatedSize(img.naturalWidth, img.naturalHeight, rotation);
    const rad = (rotation * Math.PI) / 180;

    // 裁切後的尺寸
    const cropW = Math.max(1, rotW - cropLeft - cropRight);
    const cropH = Math.max(1, rotH - cropTop - cropBottom);

    // 預覽最大尺寸
    const maxPreview = 480;
    const scale = Math.min(maxPreview / cropW, maxPreview / cropH, 1);
    canvas.width = Math.round(cropW * scale);
    canvas.height = Math.round(cropH * scale);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-cropLeft, -cropTop);
    ctx.translate(rotW / 2, rotH / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  }, [rotation, cropTop, cropBottom, cropLeft, cropRight, imageLoaded, getRotatedSize]);

  useEffect(() => {
    drawPreview();
  }, [drawPreview]);

  const { rotW, rotH } = getRotatedSize(imgSize.width, imgSize.height, rotation);

  const maxTop = Math.max(0, Math.floor(rotH - cropBottom - 1));
  const maxBottom = Math.max(0, Math.floor(rotH - cropTop - 1));
  const maxLeft = Math.max(0, Math.floor(rotW - cropRight - 1));
  const maxRight = Math.max(0, Math.floor(rotW - cropLeft - 1));

  const handleRotate = (deg: number) => {
    setRotation(prev => (prev + deg + 360) % 360);
    // 旋轉時重置裁切
    setCropTop(0);
    setCropBottom(0);
    setCropLeft(0);
    setCropRight(0);
  };

  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !file) return;

    const { rotW, rotH } = getRotatedSize(img.naturalWidth, img.naturalHeight, rotation);
    const rad = (rotation * Math.PI) / 180;

    const cropW = Math.max(1, rotW - cropLeft - cropRight);
    const cropH = Math.max(1, rotH - cropTop - cropBottom);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cropW);
    canvas.height = Math.round(cropH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(-cropLeft, -cropTop);
    ctx.translate(rotW / 2, rotH / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const editedFile = new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
        onConfirm(editedFile);
      },
      "image/jpeg",
      0.92
    );
  };

  const handleReset = () => {
    setRotation(0);
    setCropTop(0);
    setCropBottom(0);
    setCropLeft(0);
    setCropRight(0);
  };

  const NumInput = ({
    label,
    value,
    setter,
    max,
  }: {
    label: string;
    value: number;
    setter: (v: number) => void;
    max: number;
  }) => (
    <div className="flex flex-col items-center gap-1">
      <Label className="text-xs text-muted-foreground whitespace-nowrap">{label}</Label>
      <Input
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={e => {
          const v = Math.max(0, Math.min(max, Number(e.target.value) || 0));
          setter(v);
        }}
        className="h-8 w-20 text-sm text-center"
      />
      <span className="text-xs text-muted-foreground">px</span>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-2xl w-full">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crop className="h-5 w-5" />
            圖片裁切與旋轉
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {/* 預覽區 */}
          <div className="flex items-center justify-center bg-muted/30 rounded-lg min-h-[180px] max-h-[380px] overflow-hidden p-2">
            {imageLoaded ? (
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[360px] object-contain rounded shadow"
                style={{ imageRendering: "auto" }}
              />
            ) : (
              <div className="text-muted-foreground text-sm">載入圖片中...</div>
            )}
          </div>

          {/* 旋轉控制 */}
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm font-medium w-12">旋轉</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleRotate(-90)}
              className="gap-1"
            >
              <RotateCcw className="h-4 w-4" />
              逆時針 90°
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleRotate(90)}
              className="gap-1"
            >
              <RotateCw className="h-4 w-4" />
              順時針 90°
            </Button>
            <span className="text-sm text-muted-foreground ml-auto">
              目前旋轉：{rotation}°
            </span>
          </div>

          {/* 裁切控制 */}
          <div className="border rounded-lg p-4 bg-muted/10">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-medium flex items-center gap-2">
                <Crop className="h-4 w-4" />
                精準裁切（輸入各邊要裁掉的像素數）
              </div>
              {imageLoaded && (
                <span className="text-xs text-muted-foreground">
                  旋轉後：{Math.round(rotW)} × {Math.round(rotH)} px
                </span>
              )}
            </div>

            {/* 上 */}
            <div className="flex justify-center mb-2">
              <NumInput label="上邊距" value={cropTop} setter={setCropTop} max={maxTop} />
            </div>

            {/* 左 中間說明 右 */}
            <div className="flex items-center justify-between gap-2">
              <NumInput label="左邊距" value={cropLeft} setter={setCropLeft} max={maxLeft} />

              {/* 中間顯示裁切後尺寸 */}
              <div className="flex-1 flex items-center justify-center">
                <div className="border-2 border-dashed border-primary/40 rounded p-3 text-center min-w-[100px]">
                  {imageLoaded && (
                    <>
                      <div className="text-xs text-muted-foreground">裁切後</div>
                      <div className="text-sm font-mono font-medium text-primary">
                        {Math.max(1, Math.round(rotW - cropLeft - cropRight))}
                        <span className="text-muted-foreground"> × </span>
                        {Math.max(1, Math.round(rotH - cropTop - cropBottom))}
                      </div>
                      <div className="text-xs text-muted-foreground">px</div>
                    </>
                  )}
                </div>
              </div>

              <NumInput label="右邊距" value={cropRight} setter={setCropRight} max={maxRight} />
            </div>

            {/* 下 */}
            <div className="flex justify-center mt-2">
              <NumInput label="下邊距" value={cropBottom} setter={setCropBottom} max={maxBottom} />
            </div>
          </div>

          {/* 操作按鈕 */}
          <div className="flex justify-between items-center">
            <Button variant="ghost" size="sm" onClick={handleReset} className="text-muted-foreground">
              重置全部
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} className="gap-1">
                <X className="h-4 w-4" />
                取消
              </Button>
              <Button onClick={handleConfirm} className="gap-1">
                <Check className="h-4 w-4" />
                確認送出
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
