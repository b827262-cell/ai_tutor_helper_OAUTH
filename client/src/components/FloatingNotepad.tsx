/**
 * FloatingNotepad - 全域浮動筆記視窗
 * 使用 ReactDOM.createPortal 渲染到 document.body，
 * 確保跨頁面跳轉時視窗不受影響，保持在畫面上。
 * 由 FloatingNotepadContext 控制開關與狀態。
 */
import React, { useRef, useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useFloatingNotepad } from "@/contexts/FloatingNotepadContext";
import { trpc } from "@/lib/trpc";
import DrawingCanvas from "@/components/DrawingCanvas";


// ─── 主元件 ──────────────────────────────────────────────────────────────────
function FloatingNotepadInner() {
  const { isOpen, payload, closeNotepad, updatePayload, notepadKey } = useFloatingNotepad();

  // 層級：'base'=預設(9999) | 'front'=置前(10003) | 'back'=置後(9995)
  const [layer, setLayer] = useState<'base' | 'front' | 'back'>('base');
  const zIndex = layer === 'front' ? 10003 : layer === 'back' ? 9995 : 9999;

  const [winPos, setWinPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === "undefined") return { x: 80, y: 60 };
    // iPad 安全區域：加上 status bar + Safari chrome 的高度（約 60-80px）
    if ("ontouchstart" in window) return { x: 8, y: 60 };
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
      setWinPos({ x: 8, y: 60 });
      setWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 140 });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      if ("ontouchstart" in window || navigator.maxTouchPoints > 1) {
        setTimeout(() => {
          setWinPos({ x: 8, y: 60 });
          setWinSize({ w: window.innerWidth - 16, h: window.innerHeight - 140 });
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

  return createPortal(
    <>
      <div
        className="fixed flex flex-col shadow-2xl border border-border rounded-lg overflow-hidden bg-background"
        style={{
          left: winPos.x,
          top: winPos.y,
          width: winSize.w,
          height: winSize.h,
          minWidth: 400,
          minHeight: 400,
          maxHeight: `calc(100vh - ${winPos.y}px - 10px)`,
          zIndex,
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
            {/* 置前按鈕 */}
            <button
              className={`text-xs px-2 py-0.5 rounded transition-colors ${layer === 'front' ? 'bg-blue-600 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'}`}
              title={layer === 'front' ? '已置前（點擊恢復預設）' : '置前（顯示在影片視窗上方）'}
                onClick={() => setLayer(v => v === 'front' ? 'base' : 'front')}
            >
              置前
            </button>
            {/* 置後按鈕 */}
            <button
              className={`text-xs px-2 py-0.5 rounded transition-colors ${layer === 'back' ? 'bg-zinc-500 text-white' : 'hover:bg-muted text-muted-foreground hover:text-foreground'}`}
              title={layer === 'back' ? '已置後（點擊恢復預設）' : '置後（顯示在影片視窗下方）'}
              onClick={() => setLayer(v => v === 'back' ? 'base' : 'back')}
            >
              置後
            </button>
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

        {/* 右下角調整大小把手 */}
        {/* 右下角調整大小把手（鼠標 + 觸控支援） */}
        <div
          className="absolute bottom-0 right-0 cursor-se-resize z-10 flex items-end justify-end"
          style={{ width: 36, height: 36, background: "transparent", touchAction: "none" }}
          onMouseDown={(e) => {
            e.stopPropagation();
            winResizeRef.current = { startX: e.clientX, startY: e.clientY, origW: winSize.w, origH: winSize.h };
            const onMove = (ev: MouseEvent) => {
              if (!winResizeRef.current) return;
              const dw = ev.clientX - winResizeRef.current.startX;
              const dh = ev.clientY - winResizeRef.current.startY;
              const newW = Math.max(300, winResizeRef.current.origW + dw);
              const newH = Math.max(300, Math.min(window.innerHeight - winPos.y - 10, winResizeRef.current.origH + dh));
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
          onTouchStart={(e) => {
            e.stopPropagation();
            const touch = e.touches[0];
            winResizeRef.current = { startX: touch.clientX, startY: touch.clientY, origW: winSize.w, origH: winSize.h };
            const onTouchMove = (ev: TouchEvent) => {
              ev.preventDefault();
              if (!winResizeRef.current) return;
              const t = ev.touches[0];
              const dw = t.clientX - winResizeRef.current.startX;
              const dh = t.clientY - winResizeRef.current.startY;
              const newW = Math.max(300, winResizeRef.current.origW + dw);
              const newH = Math.max(300, Math.min(window.innerHeight - winPos.y - 10, winResizeRef.current.origH + dh));
              setWinSize({ w: newW, h: newH });
            };
            const onTouchEnd = () => {
              winResizeRef.current = null;
              document.removeEventListener("touchmove", onTouchMove);
              document.removeEventListener("touchend", onTouchEnd);
            };
            document.addEventListener("touchmove", onTouchMove, { passive: false });
            document.addEventListener("touchend", onTouchEnd);
          }}
        >
          {/* 視覚提示角標 */}
          <svg width="16" height="16" viewBox="0 0 16 16" style={{ opacity: 0.4, margin: 4 }}>
            <path d="M14 2L2 14M14 8L8 14M14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </div>

        <div className="flex-1 flex flex-col" style={{ minHeight: 0, overflow: "hidden" }}>
          <DrawingCanvas
            key={notepadKey}
            saveTriggerRef={drawingSaveTriggerRef}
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
