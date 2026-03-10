import { useState, useRef, useEffect, useCallback } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RotateCcw, RotateCw, Crop, Check, X, RefreshCw } from "lucide-react";

interface ImageEditModalProps {
  file: File | null;
  open: boolean;
  onClose: () => void;
  onConfirm: (editedFile: File) => void;
}

type HandleId = "nw" | "n" | "ne" | "w" | "e" | "sw" | "s" | "se" | "move";

interface CropBox {
  x: number; // 0~1 relative to canvas
  y: number;
  w: number;
  h: number;
}

const HS = 12; // handle size px

export function ImageEditModal({ file, open, onClose, onConfirm }: ImageEditModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ handle: HandleId; sx: number; sy: number; sb: CropBox } | null>(null);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [cropBox, setCropBox] = useState<CropBox>({ x: 0, y: 0, w: 1, h: 1 });
  const [canvasSize, setCanvasSize] = useState({ w: 0, h: 0 });

  // ── Load image ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!file || !open) return;
    setImgLoaded(false);
    setRotation(0);
    setCropBox({ x: 0, y: 0, w: 1, h: 1 });
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      imgRef.current = img;
      setImgLoaded(true);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [file, open]);

  // ── Compute display size ────────────────────────────────────────────────
  const getDisplaySize = useCallback((img: HTMLImageElement, rot: number) => {
    const el = containerRef.current;
    if (!el) return { w: 0, h: 0 };
    const maxW = el.clientWidth - 4;
    const maxH = el.clientHeight - 4;
    const swapped = rot % 180 !== 0;
    const srcW = swapped ? img.naturalHeight : img.naturalWidth;
    const srcH = swapped ? img.naturalWidth : img.naturalHeight;
    const scale = Math.min(maxW / srcW, maxH / srcH, 1);
    return { w: Math.round(srcW * scale), h: Math.round(srcH * scale) };
  }, []);

  // ── Draw ────────────────────────────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgLoaded) return;
    const { w, h } = getDisplaySize(img, rotation);
    if (!w || !h) return;

    canvas.width = w;
    canvas.height = h;
    setCanvasSize({ w, h });

    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);

    // Draw rotated image
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const swapped = rotation % 180 !== 0;
    ctx.drawImage(img, -(swapped ? h : w) / 2, -(swapped ? w : h) / 2, swapped ? h : w, swapped ? w : h);
    ctx.restore();

    const { x, y, w: bw, h: bh } = cropBox;
    const cx = x * w, cy = y * h, cw = bw * w, ch = bh * h;

    // Darken outside
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, w, cy);
    ctx.fillRect(0, cy + ch, w, h - cy - ch);
    ctx.fillRect(0, cy, cx, ch);
    ctx.fillRect(cx + cw, cy, w - cx - cw, ch);

    // Border
    ctx.strokeStyle = "#3b82f6";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx, cy, cw, ch);

    // Rule of thirds
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(cx + cw * i / 3, cy); ctx.lineTo(cx + cw * i / 3, cy + ch); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx, cy + ch * i / 3); ctx.lineTo(cx + cw, cy + ch * i / 3); ctx.stroke();
    }

    // 8 handles
    const pts = [
      { x: cx,       y: cy },
      { x: cx+cw/2,  y: cy },
      { x: cx+cw,    y: cy },
      { x: cx,       y: cy+ch/2 },
      { x: cx+cw,    y: cy+ch/2 },
      { x: cx,       y: cy+ch },
      { x: cx+cw/2,  y: cy+ch },
      { x: cx+cw,    y: cy+ch },
    ];
    pts.forEach(p => {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 2;
      ctx.fillRect(p.x - HS/2, p.y - HS/2, HS, HS);
      ctx.strokeRect(p.x - HS/2, p.y - HS/2, HS, HS);
    });
  }, [imgLoaded, rotation, cropBox, getDisplaySize]);

  useEffect(() => { draw(); }, [draw]);

  // ── Hit test ────────────────────────────────────────────────────────────
  const hitHandle = (px: number, py: number): HandleId | null => {
    const { w, h } = canvasSize;
    const { x, y, w: bw, h: bh } = cropBox;
    const cx = x * w, cy = y * h, cw = bw * w, ch = bh * h;
    const tol = HS + 4;
    const pts: { x: number; y: number; id: HandleId }[] = [
      { x: cx,      y: cy,      id: "nw" },
      { x: cx+cw/2, y: cy,      id: "n"  },
      { x: cx+cw,   y: cy,      id: "ne" },
      { x: cx,      y: cy+ch/2, id: "w"  },
      { x: cx+cw,   y: cy+ch/2, id: "e"  },
      { x: cx,      y: cy+ch,   id: "sw" },
      { x: cx+cw/2, y: cy+ch,   id: "s"  },
      { x: cx+cw,   y: cy+ch,   id: "se" },
    ];
    for (const p of pts) {
      if (Math.abs(px - p.x) <= tol/2 && Math.abs(py - p.y) <= tol/2) return p.id;
    }
    if (px > cx && px < cx+cw && py > cy && py < cy+ch) return "move";
    return null;
  };

  const cursorFor = (h: HandleId | null) => {
    if (!h) return "crosshair";
    if (h === "move") return "move";
    if (h === "nw" || h === "se") return "nwse-resize";
    if (h === "ne" || h === "sw") return "nesw-resize";
    if (h === "n"  || h === "s")  return "ns-resize";
    return "ew-resize";
  };

  // ── Pointer helpers ─────────────────────────────────────────────────────
  const relPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const applyDrag = (px: number, py: number) => {
    if (!dragRef.current) return;
    const { w, h } = canvasSize;
    const { handle, sx, sy, sb } = dragRef.current;
    const dx = (px - sx) / w;
    const dy = (py - sy) / h;
    let { x: bx, y: by, w: bw, h: bh } = sb;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

    if (handle === "move") {
      bx = clamp(bx + dx, 0, 1 - bw);
      by = clamp(by + dy, 0, 1 - bh);
    } else {
      if (handle.includes("e")) bw = clamp(bw + dx, 0.02, 1 - bx);
      if (handle.includes("s")) bh = clamp(bh + dy, 0.02, 1 - by);
      if (handle.includes("w")) {
        const nx = clamp(bx + dx, 0, bx + bw - 0.02);
        bw = bw + bx - nx; bx = nx;
      }
      if (handle.includes("n")) {
        const ny = clamp(by + dy, 0, by + bh - 0.02);
        bh = bh + by - ny; by = ny;
      }
    }
    setCropBox({ x: bx, y: by, w: bw, h: bh });
  };

  const onMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { x, y } = relPos(e);
    const handle = hitHandle(x, y);
    if (handle) {
      dragRef.current = { handle, sx: x, sy: y, sb: { ...cropBox } };
    } else {
      // Draw new box
      const { w, h } = canvasSize;
      const nx = Math.max(0, Math.min(1, x / w));
      const ny = Math.max(0, Math.min(1, y / h));
      const nb: CropBox = { x: nx, y: ny, w: 0.001, h: 0.001 };
      setCropBox(nb);
      dragRef.current = { handle: "se", sx: x, sy: y, sb: nb };
    }
  };

  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = relPos(e);
    if (!dragRef.current) {
      canvasRef.current!.style.cursor = cursorFor(hitHandle(x, y));
      return;
    }
    applyDrag(x, y);
  };

  const onMouseUp = () => { dragRef.current = null; };

  // Touch support
  const touchPos = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const t = e.touches[0] || e.changedTouches[0];
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  };
  const onTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { x, y } = touchPos(e);
    const handle = hitHandle(x, y);
    if (handle) {
      dragRef.current = { handle, sx: x, sy: y, sb: { ...cropBox } };
    } else {
      const { w, h } = canvasSize;
      const nx = Math.max(0, Math.min(1, x / w));
      const ny = Math.max(0, Math.min(1, y / h));
      const nb: CropBox = { x: nx, y: ny, w: 0.001, h: 0.001 };
      setCropBox(nb);
      dragRef.current = { handle: "se", sx: x, sy: y, sb: nb };
    }
  };
  const onTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { x, y } = touchPos(e);
    applyDrag(x, y);
  };
  const onTouchEnd = () => { dragRef.current = null; };

  // ── Rotation ────────────────────────────────────────────────────────────
  const rotate = (dir: 1 | -1) => {
    setRotation(r => (r + dir * 90 + 360) % 360);
    setCropBox({ x: 0, y: 0, w: 1, h: 1 });
  };

  const reset = () => {
    setRotation(0);
    setCropBox({ x: 0, y: 0, w: 1, h: 1 });
  };

  // ── Confirm ─────────────────────────────────────────────────────────────
  const handleConfirm = () => {
    const img = imgRef.current;
    if (!img || !file) return;

    const swapped = rotation % 180 !== 0;
    const srcW = img.naturalWidth, srcH = img.naturalHeight;
    const rotW = swapped ? srcH : srcW;
    const rotH = swapped ? srcW : srcH;

    // Step 1: rotate to offscreen canvas
    const off = document.createElement("canvas");
    off.width = rotW; off.height = rotH;
    const ctx = off.getContext("2d")!;
    ctx.translate(rotW / 2, rotH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH);

    // Step 2: crop
    const cx = Math.round(cropBox.x * rotW);
    const cy = Math.round(cropBox.y * rotH);
    const cw = Math.max(1, Math.round(cropBox.w * rotW));
    const ch = Math.max(1, Math.round(cropBox.h * rotH));

    const out = document.createElement("canvas");
    out.width = cw; out.height = ch;
    out.getContext("2d")!.drawImage(off, cx, cy, cw, ch, 0, 0, cw, ch);

    out.toBlob(blob => {
      if (!blob) return;
      const editedFile = new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
      onConfirm(editedFile);
    }, "image/jpeg", 0.92);
  };

  // Crop pixel size label
  const img = imgRef.current;
  const swapped = rotation % 180 !== 0;
  const rotW = img ? (swapped ? img.naturalHeight : img.naturalWidth) : 0;
  const rotH = img ? (swapped ? img.naturalWidth : img.naturalHeight) : 0;
  const cropPxW = Math.max(1, Math.round(cropBox.w * rotW));
  const cropPxH = Math.max(1, Math.round(cropBox.h * rotH));

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent
        className="max-w-4xl w-full p-0 gap-0 overflow-hidden"
        style={{ maxHeight: "92vh" }}
        onInteractOutside={e => e.preventDefault()}
      >
        <DialogHeader className="px-5 pt-4 pb-3 border-b shrink-0">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Crop className="h-4 w-4 text-blue-500" />
            圖片裁切與旋轉
          </DialogTitle>
        </DialogHeader>

        {/* Toolbar */}
        <div className="flex items-center gap-3 px-5 py-2 border-b bg-muted/30 shrink-0 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground">旋轉：</span>
          <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={() => rotate(-1)}>
            <RotateCcw className="h-3.5 w-3.5" />逆時針 90°
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={() => rotate(1)}>
            <RotateCw className="h-3.5 w-3.5" />順時針 90°
          </Button>
          <span className="text-xs text-muted-foreground">目前旋轉：{rotation}°</span>
          <div className="flex-1" />
          {img && (
            <span className="text-xs text-blue-600 font-medium bg-blue-50 px-2 py-1 rounded border border-blue-200">
              裁切後：{cropPxW} × {cropPxH} px
            </span>
          )}
          <Button variant="ghost" size="sm" className="gap-1.5 h-8 text-muted-foreground" onClick={reset}>
            <RefreshCw className="h-3.5 w-3.5" />重置
          </Button>
        </div>

        {/* Canvas area */}
        <div
          ref={containerRef}
          className="flex items-center justify-center bg-[#1a1a2e] overflow-hidden"
          style={{ minHeight: 320, maxHeight: "calc(92vh - 175px)", padding: 2 }}
        >
          {!imgLoaded ? (
            <div className="text-white/50 text-sm">載入中...</div>
          ) : (
            <canvas
              ref={canvasRef}
              style={{ display: "block", touchAction: "none", cursor: "crosshair" }}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={onMouseUp}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
            />
          )}
        </div>

        <div className="px-5 py-1.5 text-xs text-muted-foreground bg-muted/20 border-t shrink-0">
          💡 在圖片上拖拉可畫出裁切框；拖拉白色控制點可調整大小；拖拉框內可移動位置
        </div>

        <DialogFooter className="px-5 py-3 border-t shrink-0 gap-2">
          <Button variant="outline" className="gap-1.5" onClick={onClose}>
            <X className="h-4 w-4" />取消
          </Button>
          <Button className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white" onClick={handleConfirm}>
            <Check className="h-4 w-4" />確認送出
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
