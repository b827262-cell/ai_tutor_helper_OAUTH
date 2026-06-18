import React, { useRef, useState, useCallback, useEffect } from 'react';

interface SelectionRect {
  x: number; // % of container width
  y: number; // % of container height
  width: number;
  height: number;
}

interface OcrSelectionBoxProps {
  /** 是否顯示選取框 */
  visible: boolean;
  /** 容器寬高（px），用來計算百分比 */
  containerWidth: number;
  containerHeight: number;
  /** 確認送出 OCR */
  onConfirm: (rect: SelectionRect) => void;
  /** 取消 */
  onCancel: () => void;
}

const HANDLE_SIZE = 28; // px，觸控控制點大小

type Handle = 'tl' | 'tr' | 'bl' | 'br' | 'move';

export default function OcrSelectionBox({
  visible,
  containerWidth,
  containerHeight,
  onConfirm,
  onCancel,
}: OcrSelectionBoxProps) {
  // 初始選取框：置中 60% x 40%
  const [rect, setRect] = useState<SelectionRect>({ x: 20, y: 30, width: 60, height: 40 });
  const dragging = useRef<{ handle: Handle; startX: number; startY: number; origRect: SelectionRect } | null>(null);

  // 重置選取框（每次顯示時）
  useEffect(() => {
    if (visible) {
      setRect({ x: 20, y: 30, width: 60, height: 40 });
    }
  }, [visible]);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const getClientXY = (e: MouseEvent | TouchEvent): { clientX: number; clientY: number } => {
    if ('touches' in e && e.touches.length > 0) {
      return { clientX: e.touches[0].clientX, clientY: e.touches[0].clientY };
    }
    if ('changedTouches' in e && e.changedTouches.length > 0) {
      return { clientX: e.changedTouches[0].clientX, clientY: e.changedTouches[0].clientY };
    }
    return { clientX: (e as MouseEvent).clientX, clientY: (e as MouseEvent).clientY };
  };

  const startDrag = useCallback((handle: Handle, clientX: number, clientY: number) => {
    dragging.current = { handle, startX: clientX, startY: clientY, origRect: { ...rect } };
  }, [rect]);

  useEffect(() => {
    if (!visible) return;

    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging.current) return;
      const { clientX, clientY } = getClientXY(e);
      const dx = ((clientX - dragging.current.startX) / containerWidth) * 100;
      const dy = ((clientY - dragging.current.startY) / containerHeight) * 100;
      const o = dragging.current.origRect;

      setRect(prev => {
        let { x, y, width, height } = o;
        const minSize = 5; // minimum 5%

        switch (dragging.current!.handle) {
          case 'move':
            x = clamp(o.x + dx, 0, 100 - o.width);
            y = clamp(o.y + dy, 0, 100 - o.height);
            break;
          case 'tl':
            x = clamp(o.x + dx, 0, o.x + o.width - minSize);
            y = clamp(o.y + dy, 0, o.y + o.height - minSize);
            width = o.x + o.width - x;
            height = o.y + o.height - y;
            break;
          case 'tr':
            y = clamp(o.y + dy, 0, o.y + o.height - minSize);
            width = clamp(o.width + dx, minSize, 100 - o.x);
            height = o.y + o.height - y;
            break;
          case 'bl':
            x = clamp(o.x + dx, 0, o.x + o.width - minSize);
            width = o.x + o.width - x;
            height = clamp(o.height + dy, minSize, 100 - o.y);
            break;
          case 'br':
            width = clamp(o.width + dx, minSize, 100 - o.x);
            height = clamp(o.height + dy, minSize, 100 - o.y);
            break;
        }
        return { x, y, width, height };
      });
    };

    const onEnd = () => {
      dragging.current = null;
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);

    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, [visible, containerWidth, containerHeight]);

  if (!visible || containerWidth === 0) return null;

  const { x, y, width, height } = rect;

  // 控制點樣式
  const handleStyle = (top: string, left: string): React.CSSProperties => ({
    position: 'absolute',
    top,
    left,
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    transform: 'translate(-50%, -50%)',
    background: 'white',
    border: '2.5px solid #f97316',
    borderRadius: '50%',
    cursor: 'grab',
    touchAction: 'none',
    zIndex: 2,
    boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
  });

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 40,
        pointerEvents: 'auto',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      {/* 半透明遮罩（選取框外的區域） */}
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.35)', pointerEvents: 'none' }} />
      {/* 選取框（清除遮罩） */}
      <div
        style={{
          position: 'absolute',
          left: `${x}%`,
          top: `${y}%`,
          width: `${width}%`,
          height: `${height}%`,
          boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)',
          border: '2.5px solid #f97316',
          background: 'transparent',
          cursor: 'move',
          touchAction: 'none',
        }}
        onMouseDown={e => { e.stopPropagation(); startDrag('move', e.clientX, e.clientY); }}
        onTouchStart={e => { e.stopPropagation(); e.preventDefault(); startDrag('move', e.touches[0].clientX, e.touches[0].clientY); }}
      >
        {/* 四個角控制點 */}
        {(['tl', 'tr', 'bl', 'br'] as const).map(h => (
          <div
            key={h}
            style={handleStyle(
              h.startsWith('t') ? '0%' : '100%',
              h.endsWith('l') ? '0%' : '100%'
            )}
            onMouseDown={e => { e.stopPropagation(); startDrag(h, e.clientX, e.clientY); }}
            onTouchStart={e => { e.stopPropagation(); e.preventDefault(); startDrag(h, e.touches[0].clientX, e.touches[0].clientY); }}
          />
        ))}

        {/* 確認/取消按鈕 */}
        <div
          style={{
            position: 'absolute',
            bottom: -44,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            gap: 8,
            zIndex: 3,
            pointerEvents: 'auto',
          }}
        >
          <button
            style={{
              padding: '6px 18px',
              background: '#f97316',
              color: 'white',
              border: 'none',
              borderRadius: 20,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              touchAction: 'manipulation',
              whiteSpace: 'nowrap',
            }}
            onMouseDown={e => e.stopPropagation()}
            onTouchStart={e => e.stopPropagation()}
            onClick={() => onConfirm(rect)}
          >
            ✓ OCR 辨識
          </button>
          <button
            style={{
              padding: '6px 14px',
              background: 'rgba(0,0,0,0.5)',
              color: 'white',
              border: 'none',
              borderRadius: 20,
              fontSize: 14,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              touchAction: 'manipulation',
            }}
            onMouseDown={e => e.stopPropagation()}
            onTouchStart={e => e.stopPropagation()}
            onClick={onCancel}
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
