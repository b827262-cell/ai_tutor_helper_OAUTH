import React, { useState, useCallback } from 'react';
import { EXTERNAL_AIS, getFavoriteAIs, setFavoriteAIs } from '@/lib/externalAIs';
import { toast } from 'sonner';

interface ExternalAIButtonsProps {
  prompt: string;
  disabled?: boolean;
  layout?: 'grid' | 'row'; // grid=2欄, row=橫排
  size?: 'sm' | 'xs';
  showAllDefault?: boolean; // 預設展開所有 AI
}

export const ExternalAIButtons: React.FC<ExternalAIButtonsProps> = ({
  prompt,
  disabled = false,
  layout = 'grid',
  size = 'xs',
  showAllDefault = false,
}) => {
  const [favorites, setFavorites] = useState<string[]>(() => getFavoriteAIs());
  const [showSettings, setShowSettings] = useState(false);
  const [showAll, setShowAll] = useState(showAllDefault);

  const handleToggleFavorite = useCallback((key: string) => {
    setFavorites(prev => {
      let next: string[];
      if (prev.includes(key)) {
        next = prev.filter(k => k !== key);
      } else {
        if (prev.length >= 4) {
          toast.error('最多選 4 個最愛 AI');
          return prev;
        }
        next = [...prev, key];
      }
      setFavoriteAIs(next);
      return next;
    });
  }, []);

  // 超過此長度就不帶 query，改用剪貼簿方式
  const MAX_QUERY_LENGTH = 500;

  const handleOpen = useCallback((ai: typeof EXTERNAL_AIS[0]) => {
    if (!prompt.trim()) return;
    const trimmed = prompt.trim();
    // 先同步開視窗（iOS Safari 要求在同步事件中執行，不能在 async 後才 window.open）
    const targetUrl = trimmed.length > MAX_QUERY_LENGTH ? ai.baseUrl : ai.url(trimmed);
    const newWin = window.open(targetUrl, '_blank');
    if (!newWin) {
      // 視窗被攔截（iOS Safari 嚴格模式），改用 location.href
      window.location.href = targetUrl;
    }
    // 再 async 複製內容到剪貼簿
    navigator.clipboard.writeText(trimmed).then(() => {
      if (trimmed.length > MAX_QUERY_LENGTH) {
        toast.info(`內容已複製到剪貼簿，請在 ${ai.label} 中直接 Ctrl+V 貼上`, { duration: 4000 });
      }
    }).catch(() => {});
  }, [prompt]);

  const visibleAIs = EXTERNAL_AIS.filter(ai => !ai.hidden);
  const favoriteAIs = visibleAIs.filter(ai => favorites.includes(ai.key));
  const otherAIs = visibleAIs.filter(ai => !favorites.includes(ai.key));

  const btnBase = size === 'xs'
    ? 'flex items-center justify-center gap-1 py-1.5 rounded-lg text-white text-[10px] font-medium disabled:opacity-50 transition-colors'
    : 'flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-white text-xs font-medium disabled:opacity-50 transition-colors whitespace-nowrap';

  return (
    <div className="space-y-1">
      {/* 標題列 */}
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground">帶題目到外部 AI 詢問</span>
        <button
          className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-0.5"
          onClick={() => setShowSettings(s => !s)}
          title="設定最愛 AI"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          最愛設定
        </button>
      </div>

      {/* 最愛設定面板 */}
      {showSettings && (
        <div className="rounded-lg border border-border bg-background p-2 space-y-1">
          <div className="text-[10px] text-muted-foreground mb-1">勾選最多 4 個常用 AI（目前 {favorites.length}/4）</div>
          <div className="grid grid-cols-3 gap-1">
            {visibleAIs.map(ai => (
              <button
                key={ai.key}
                className={`flex items-center gap-1 px-1.5 py-1 rounded text-[10px] border transition-colors ${
                  favorites.includes(ai.key)
                    ? 'border-blue-400 bg-blue-50 text-blue-700 font-medium'
                    : 'border-border bg-muted/30 text-muted-foreground'
                }`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => handleToggleFavorite(ai.key)}
              >
                <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                  <path d={ai.icon} />
                </svg>
                {ai.label}
                {favorites.includes(ai.key) && <span className="ml-auto text-blue-500">✓</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 最愛 AI 按鈕 */}
      {layout === 'grid' ? (
        <div className="grid grid-cols-2 gap-1">
          {favoriteAIs.map(ai => (
            <button
              key={ai.key}
              className={`${btnBase} ${ai.color} ${ai.hoverColor}`}
              disabled={disabled || !prompt.trim()}
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleOpen(ai)}
            >
              <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d={ai.icon} />
              </svg>
              {ai.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1">
          {favoriteAIs.map(ai => (
            <button
              key={ai.key}
              className={`${btnBase} ${ai.color} ${ai.hoverColor}`}
              disabled={disabled || !prompt.trim()}
              onMouseDown={e => e.preventDefault()}
              onClick={() => handleOpen(ai)}
            >
              <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                <path d={ai.icon} />
              </svg>
              {ai.label}
            </button>
          ))}
        </div>
      )}

      {/* 展開其他 AI */}
      {otherAIs.length > 0 && (
        <>
          <button
            className="w-full text-[10px] text-muted-foreground hover:text-foreground flex items-center justify-center gap-0.5 py-0.5"
            onClick={() => setShowAll(s => !s)}
          >
            {showAll ? '▲ 收起' : `▼ 更多 AI（${otherAIs.length}）`}
          </button>
          {showAll && (
            layout === 'grid' ? (
              <div className="grid grid-cols-2 gap-1">
                {otherAIs.map(ai => (
                  <button
                    key={ai.key}
                    className={`${btnBase} ${ai.color} ${ai.hoverColor}`}
                    disabled={disabled || !prompt.trim()}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => handleOpen(ai)}
                  >
                    <svg className="w-3 h-3 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d={ai.icon} />
                    </svg>
                    {ai.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {otherAIs.map(ai => (
                  <button
                    key={ai.key}
                    className={`${btnBase} ${ai.color} ${ai.hoverColor}`}
                    disabled={disabled || !prompt.trim()}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => handleOpen(ai)}
                  >
                    <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d={ai.icon} />
                    </svg>
                    {ai.label}
                  </button>
                ))}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
};

export default ExternalAIButtons;
