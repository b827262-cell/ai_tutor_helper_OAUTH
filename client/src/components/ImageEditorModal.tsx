/**
 * ImageEditorModal
 * 全螢幕圖片編輯器：裁切 + 旋轉
 * 使用 react-image-crop 做裁切，canvas 做旋轉
 */
import { useState, useRef, useCallback, useEffect } from "react";
import ReactCrop, { type Crop, type PixelCrop, centerCrop, makeAspectCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { Button } from "@/components/ui/button";
import { RotateCcw, RotateCw, Crop as CropIcon, Check, X, ZoomIn, ZoomOut } from "lucide-react";

interface ImageEditorModalProps {
  src: string; // base64 or object URL
  onConfirm: (editedBase64: string) => void;
  onCancel: () => void;
}

function centerAspectCrop(mediaWidth: number, mediaHeight: number): Crop {
  return centerCrop(
    makeAspectCrop({ unit: "%", width: 90 }, mediaWidth / mediaHeight, mediaWidth, mediaHeight),
    mediaWidth,
    mediaHeight
  );
}

export default function ImageEditorModal({ src, onConfirm, onCancel }: ImageEditorModalProps) {
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [isCropMode, setIsCropMode] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // 初始化裁切框
  const onImageLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { width, height } = e.currentTarget;
    setCrop(centerAspectCrop(width, height));
  }, []);

  const rotate = (delta: number) => {
    setRotation((prev) => (prev + delta + 360) % 360);
    // 旋轉後重置裁切框
    setCrop(undefined);
    setCompletedCrop(undefined);
  };

  // 將旋轉 + 裁切套用到 canvas，輸出 base64
  const applyAndConfirm = useCallback(() => {
    const image = imgRef.current;
    if (!image) return;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;

    // 計算旋轉後的尺寸
    const rad = (rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const rotW = image.naturalWidth * cos + image.naturalHeight * sin;
    const rotH = image.naturalWidth * sin + image.naturalHeight * cos;

    // 先建立旋轉後的完整圖
    const rotCanvas = document.createElement("canvas");
    rotCanvas.width = rotW;
    rotCanvas.height = rotH;
    const rotCtx = rotCanvas.getContext("2d");
    if (!rotCtx) return;
    rotCtx.translate(rotW / 2, rotH / 2);
    rotCtx.rotate(rad);
    rotCtx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

    // 如果有裁切，套用裁切
    if (completedCrop && isCropMode) {
      // 裁切座標是在顯示尺寸上的，需要換算到旋轉後的自然尺寸
      // 旋轉後的顯示尺寸
      const displayRotW = image.width * cos + image.height * sin;
      const displayRotH = image.width * sin + image.height * cos;
      const rotScaleX = rotW / displayRotW;
      const rotScaleY = rotH / displayRotH;

      const cropX = completedCrop.x * rotScaleX;
      const cropY = completedCrop.y * rotScaleY;
      const cropWidth = completedCrop.width * rotScaleX;
      const cropHeight = completedCrop.height * rotScaleY;

      canvas.width = cropWidth;
      canvas.height = cropHeight;
      ctx.drawImage(rotCanvas, cropX, cropY, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    } else {
      canvas.width = rotW;
      canvas.height = rotH;
      ctx.drawImage(rotCanvas, 0, 0);
    }

    const base64 = canvas.toDataURL("image/jpeg", 0.9);
    onConfirm(base64);
  }, [completedCrop, rotation, isCropMode, onConfirm]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95">
      {/* 頂部工具列 */}
      <div className="flex items-center justify-between px-4 py-3 bg-black/80 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="text-white font-medium text-sm">圖片編輯</span>
          <span className="text-white/40 text-xs">（可裁切、旋轉後送出）</span>
        </div>
        <div className="flex items-center gap-2">
          {/* 旋轉 */}
          <Button
            variant="ghost"
            size="sm"
            className="text-white hover:bg-white/10 gap-1.5"
            onClick={() => rotate(-90)}
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-xs hidden sm:inline">向左旋轉</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-white hover:bg-white/10 gap-1.5"
            onClick={() => rotate(90)}
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-xs hidden sm:inline">向右旋轉</span>
          </Button>
          {/* 裁切模式切換 */}
          <Button
            variant={isCropMode ? "default" : "ghost"}
            size="sm"
            className={isCropMode ? "gap-1.5" : "text-white hover:bg-white/10 gap-1.5"}
            onClick={() => setIsCropMode(!isCropMode)}
          >
            <CropIcon className="w-4 h-4" />
            <span className="text-xs hidden sm:inline">{isCropMode ? "取消裁切" : "裁切"}</span>
          </Button>
          {/* 分隔線 */}
          <div className="w-px h-6 bg-white/20 mx-1" />
          {/* 取消 */}
          <Button
            variant="ghost"
            size="sm"
            className="text-white/70 hover:bg-white/10 gap-1.5"
            onClick={onCancel}
          >
            <X className="w-4 h-4" />
            <span className="text-xs hidden sm:inline">取消</span>
          </Button>
          {/* 確認 */}
          <Button
            size="sm"
            className="bg-primary text-primary-foreground gap-1.5"
            onClick={applyAndConfirm}
          >
            <Check className="w-4 h-4" />
            <span className="text-xs">確認使用</span>
          </Button>
        </div>
      </div>

      {/* 圖片區域 */}
      <div className="flex-1 overflow-auto flex items-center justify-center p-4">
        {isCropMode ? (
          <ReactCrop
            crop={crop}
            onChange={(c) => setCrop(c)}
            onComplete={(c) => setCompletedCrop(c)}
            className="max-w-full max-h-full"
          >
            <img
              ref={imgRef}
              src={src}
              alt="編輯圖片"
              onLoad={onImageLoad}
              style={{
                transform: `rotate(${rotation}deg)`,
                maxWidth: "min(90vw, 900px)",
                maxHeight: "70vh",
                objectFit: "contain",
                transition: "transform 0.2s ease",
              }}
            />
          </ReactCrop>
        ) : (
          <img
            ref={imgRef}
            src={src}
            alt="編輯圖片"
            style={{
              transform: `rotate(${rotation}deg)`,
              maxWidth: "min(90vw, 900px)",
              maxHeight: "70vh",
              objectFit: "contain",
              transition: "transform 0.2s ease",
            }}
          />
        )}
      </div>

      {/* 底部提示 */}
      <div className="px-4 py-2 bg-black/80 border-t border-white/10 text-center">
        <p className="text-white/40 text-xs">
          {isCropMode
            ? "拖曳選取要保留的區域，完成後點「確認使用」"
            : "點「裁切」可選取區域，點「向左/右旋轉」調整方向，完成後點「確認使用」"}
        </p>
      </div>
    </div>
  );
}
