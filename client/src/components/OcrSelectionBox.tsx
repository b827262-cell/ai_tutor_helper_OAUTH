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
  /** 外層容器的左偏移（px），用於將選取框限制在特定區域（如 PDF canvas） */
  offsetLeft?: number;
  /** 外層容器的上偏移（px） */
  offsetTop?: number;
  /** 確認送出 OCR */
  onConfirm: (rect: SelectionRect) => void;
  /** 整頁擷取（不裁切，直接送整頁） */
  onFullPage?: () => void;
  /** 取消 */
  onCancel: () => void;
  /** 遷答案模式：改變提示文字和按鈕樣式 */
  maskMode?: boolean;
  /** 跨頁功能：暫存目前框選並跳到下一頁再框選（帶入目前框選的 rect） */
  onNextPage?: (rect: SelectionRect) => void;
  /** 是否已有第一張暫存截圖（顯示「+1頁」按鈕樣式變化） */
  hasPendingCrop?: boolean;
  confirmLabel?: string;
}

const HANDLE_SIZE = 32; // px，觸控控制點大小（iPad 友善）

type Handle = 'tl' | 'tr' | 'bl' | 'br' | 'move';

export default function OcrSelectionBox({
  visible,
  containerWidth,
  containerHeight,
  offsetLeft = 0,
  offsetTop = 0,
  onConfirm,
  onFullPage,
  onCancel,
  maskMode = false,
  onNextPage,
  hasPendingCrop = false,
  confirmLabel,
}: OcrSelectionBoxProps) {
  // 初始選取框：置中 60% x 40%
  const [rect, setRect] = useState<SelectionRect>({ x: 20, y: 10, width: 60, height: 40 });
  const dragging = useRef<{ handle: Handle; startX: number; startY: number; origRect: SelectionRect } | null>(null);

  // 重置選取框（每次顯示時）
  useEffect(() => {
    if (visible) {
      setRect({ x: 20, y: 10, width: 60, height: 40 });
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
      // 拖曳時阻止滾動
      if ('touches' in e) e.preventDefault();
      const { clientX, clientY } = getClientXY(e);
      // 快照 dragging.current 避免 setRect callback 執行時已被 onEnd 清空
      const snap = dragging.current;
      if (!snap) return;
      const dx = ((clientX - snap.startX) / containerWidth) * 100;
      const dy = ((clientY - snap.startY) / containerHeight) * 100;
      const o = snap.origRect;

      setRect(() => {
        // 再次確認 snap 有效（防禦性）
        if (!snap) return { x: o.x, y: o.y, width: o.width, height: o.height };
        let { x, y, width, height } = o;
        const minSize = 5; // minimum 5%

        switch (snap.handle) {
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
    // passive: false 只在拖曳時才需要，但我們在 onMove 內部判斷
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
  const accentColor = maskMode ? '#dc2626' : '#f97316';
  const handleStyle = (top: string, left: string): React.CSSProperties => ({
    position: 'absolute',
    top,
    left,
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    transform: 'translate(-50%, -50%)',
    background: 'white',
    border: `3px solid ${accentColor}`,
    borderRadius: '50%',
    cursor: 'grab',
    touchAction: 'none',
    zIndex: 52,
    boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
  });

  return (
    // 外層：pointer-events: none，讓選取框外的觸控穿透到 PDF（可以滾動）
    // 當有 offsetLeft/offsetTop 時，將外層容器限制在 PDF canvas 區域
    <div
      style={{
        position: 'absolute',
        left: offsetLeft || 0,
        top: offsetTop || 0,
        right: offsetLeft ? undefined : 0,
        bottom: offsetTop ? undefined : 0,
        width: (offsetLeft || offsetTop) ? containerWidth : undefined,
        height: (offsetLeft || offsetTop) ? containerHeight : undefined,
        zIndex: 50,
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    >
      {/* 四個暗角遮罩（用四個矩形拼出「選取框外暗色」效果，不擋觸控） */}
      {/* 上方遮罩 */}
      <div style={{
        position: 'absolute',
        left: 0, top: 0,
        width: '100%', height: `${y}%`,
        background: 'rgba(0,0,0,0.4)',
        pointerEvents: 'none',
      }} />
      {/* 下方遮罩 */}
      <div style={{
        position: 'absolute',
        left: 0, top: `${y + height}%`,
        width: '100%', height: `${100 - y - height}%`,
        background: 'rgba(0,0,0,0.4)',
        pointerEvents: 'none',
      }} />
      {/* 左方遮罩 */}
      <div style={{
        position: 'absolute',
        left: 0, top: `${y}%`,
        width: `${x}%`, height: `${height}%`,
        background: 'rgba(0,0,0,0.4)',
        pointerEvents: 'none',
      }} />
      {/* 右方遮罩 */}
      <div style={{
        position: 'absolute',
        left: `${x + width}%`, top: `${y}%`,
        width: `${100 - x - width}%`, height: `${height}%`,
        background: 'rgba(0,0,0,0.4)',
        pointerEvents: 'none',
      }} />

      {/* 選取框本身（可拖動整體移動） */}
      <div
        style={{
          position: 'absolute',
          left: `${x}%`,
          top: `${y}%`,
          width: `${width}%`,
          height: `${height}%`,
          border: `2.5px solid ${accentColor}`,
          background: 'transparent',
          cursor: 'move',
          touchAction: 'none',
          pointerEvents: 'auto', // 只有框本身攔截觸控
          zIndex: 51,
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

        {/* 確認按鈕 - 動態位置：若框靠近左邊（x < 15%）則顯示在框內右下，否則顯示在框左側 */}
        <div
          style={{
            position: 'absolute',
            top: x < 15 ? 'auto' : '50%',
            bottom: x < 15 ? 8 : undefined,
            right: x < 15 ? 8 : undefined,
            left: x < 15 ? undefined : -112,
            transform: x < 15 ? undefined : 'translateY(-50%)',
            zIndex: 53,
            pointerEvents: 'auto',
            whiteSpace: 'nowrap',
          }}
        >
          <button
            style={{
              padding: '10px 16px',
              background: maskMode ? '#dc2626' : '#f97316',
              color: 'white',
              border: 'none',
              borderRadius: 20,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
              touchAction: 'manipulation',
              display: 'block',
            }}
            onMouseDown={e => e.stopPropagation()}
            onTouchStart={e => { e.stopPropagation(); e.preventDefault(); }}
            onClick={() => onConfirm(rect)}
          >
            {maskMode ? '🚫 確認遮住' : (confirmLabel ?? '✓ OCR 辨識')}
          </button>
        </div>

        {/* 整頁擷取按鈕 + 取消按鈕 - 動態位置：若框靠近右邊（x+width > 85%）則顯示在框內左下，否則顯示在框右側 */}
        <div
          style={{
            position: 'absolute',
            top: (x + width) > 85 ? 'auto' : '50%',
            bottom: (x + width) > 85 ? 8 : undefined,
            left: (x + width) > 85 ? 8 : undefined,
            right: (x + width) > 85 ? undefined : -90,
            transform: (x + width) > 85 ? undefined : 'translateY(-50%)',
            zIndex: 53,
            pointerEvents: 'auto',
            whiteSpace: 'nowrap',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            alignItems: 'flex-start',
          }}
        >
          {!maskMode && onFullPage && (
            <button
              style={{
                padding: '10px 16px',
                background: '#2563eb',
                color: 'white',
                border: 'none',
                borderRadius: 20,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                touchAction: 'manipulation',
                display: 'block',
              }}
              onMouseDown={e => e.stopPropagation()}
              onTouchStart={e => { e.stopPropagation(); e.preventDefault(); }}
              onClick={onFullPage}
            >
              📄 整頁
            </button>
          )}
          {!maskMode && onNextPage && (
            <button
              style={{
                padding: '10px 16px',
                background: hasPendingCrop ? '#16a34a' : '#7c3aed',
                color: 'white',
                border: 'none',
                borderRadius: 20,
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                touchAction: 'manipulation',
                display: 'block',
              }}
              onMouseDown={e => e.stopPropagation()}
              onTouchStart={e => { e.stopPropagation(); e.preventDefault(); }}
              onClick={() => onNextPage(rect)}
            >
              {hasPendingCrop ? '✔ +1頁已暫存' : '+1頁跨頁'}
            </button>
          )}
          <button
            style={{
              padding: '10px 16px',
              background: 'rgba(0,0,0,0.55)',
              color: 'white',
              border: 'none',
              borderRadius: 20,
              fontSize: 14,
              cursor: 'pointer',
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
              touchAction: 'manipulation',
              display: 'block',
            }}
            onMouseDown={e => e.stopPropagation()}
            onTouchStart={e => { e.stopPropagation(); e.preventDefault(); }}
            onClick={onCancel}
          >
            ✕ 取消
          </button>
        </div>
      </div>

      {/* 頂部提示文字 */}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(0,0,0,0.65)',
          color: 'white',
          padding: '5px 14px',
          borderRadius: 20,
          fontSize: 13,
          fontWeight: 500,
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          zIndex: 54,
        }}
      >
        {maskMode ? '拖動四角調整遮罩範圍，確認後按「確認遮住」' : '拖動四角調整範圍，可滾動 PDF 後再調整'}
      </div>
    </div>
  );
}
