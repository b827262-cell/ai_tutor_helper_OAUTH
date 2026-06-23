import React, { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import {
  Plus, Trash2, Pencil, Check, X, BookOpen, ImageIcon, CheckSquare, Square,
  Video, PlayCircle, Loader2, PenLine,
} from "lucide-react";
import { useIsTouchDevice } from "@/hooks/useMobile";
import DrawingCanvas from "@/components/DrawingCanvas";

// ─────────────────────────────────────────────
// DrawingNotesTab：手寫筆記獨立 Tab
// ─────────────────────────────────────────────
function DrawingNotesTab({ bookId, onGoToPage, onSwitchToLecture }: { bookId: number; onGoToPage?: (page: number) => void; onSwitchToLecture?: (unitId: number, timeSec: number) => void }) {
  const [, navigate] = useLocation();
  const isTouchDeviceForNotes = useIsTouchDevice(); // 偵測觸控裝置（iPad/平板）
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxTitle, setLightboxTitle] = useState<string>("");
  const [editingTitleId, setEditingTitleId] = useState<number | null>(null);
  const [editingTitleValue, setEditingTitleValue] = useState("");
  // 燈笥對應的筆記資料（用於燈笥中的編輯按鈕）
  const [lightboxNote, setLightboxNote] = useState<{ id: number; pageNumber: number; imageUrl: string; backgroundImageUrl?: string | null; drawingJson?: string | null; source?: string; unitId?: number | null; videoTimeSec?: number | null } | null>(null);
  // 繼續編輯的筆記資料
  const [editingNote, setEditingNote] = useState<{ id: number; pageNumber: number; imageUrl: string; backgroundImageUrl?: string | null; drawingJson?: string | null; source?: string; unitId?: number | null; videoTimeSec?: number | null } | null>(null);
  // 批次選取刪除
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const utils = trpc.useUtils();

  const updateTitleMutation = trpc.pdfImageNotes.updateTitle.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      setEditingTitleId(null);
    },
  });
  const { data: rawNotes, isLoading } = trpc.pdfImageNotes.listByBook.useQuery(
    { bookId },
    { enabled: bookId > 0, staleTime: 0, refetchOnMount: true }
  );
  // 最新的在前（按 createdAt 降序）
  const notes = rawNotes ? [...rawNotes].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) : rawNotes;

  const deleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      utils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId });
    },
  });

  // 批次刪除
  const batchDeleteMutation = trpc.pdfImageNotes.delete.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      utils.pdfImageNotes.getPagesWithNotes.invalidate({ bookId });
    },
  });

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`確定刪除選取的 ${selectedIds.size} 則手稿？`)) return;
    for (const id of selectedIds) {
      await batchDeleteMutation.mutateAsync({ id });
    }
    setSelectedIds(new Set());
    setSelectMode(false);
    toast.success(`已刪除 ${selectedIds.size} 則手稿`);
  };

  // 一鍵全清除
  const handleClearAll = async () => {
    if (!notes || notes.length === 0) return;
    if (!confirm(`確定清除全部 ${notes.length} 則手稿？此操作無法復原。`)) return;
    for (const note of notes) {
      await batchDeleteMutation.mutateAsync({ id: note.id });
    }
    toast.success('已清除全部手稿');
  };

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const saveMutation = trpc.pdfImageNotes.save.useMutation({
    onSuccess: () => {
      utils.pdfImageNotes.listByBook.invalidate({ bookId });
      setEditingNote(null);
      toast.success('手寫筆記已更新');
    },
    onError: (e) => { toast.error('儲存失敗：' + e.message); },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!notes || notes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <PenLine className="w-12 h-12 opacity-30" />
        <p className="text-sm">尚無手寫筆記</p>
        <p className="text-xs opacity-70">在「智能書本」Tab 中點擊「手寫筆記」按鈕開始書寫</p>
      </div>
    );
  }

  // 分兩大類：智能影音（source === 'lecture'）vs 智能書本（其他）
  const lectureNotes = (notes ?? []).filter(n => (n as any).source === 'lecture');
  const bookNotes = (notes ?? []).filter(n => (n as any).source !== 'lecture');

  // 輔助：日期格式化
  const formatDateLabel = (dateStr: string) => {
    const d = new Date(dateStr);
    const today = new Date();
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    const fmt = (dt: Date) => `${dt.getFullYear()}年${dt.getMonth()+1}月${dt.getDate()}日`;
    if (fmt(d) === fmt(today)) return `今天（${fmt(d)}）`;
    if (fmt(d) === fmt(yesterday)) return `昨天（${fmt(d)}）`;
    return fmt(d);
  };

  // 輔助：渲染一組筆記（日期為主要分組，同日期內再按頁碼小分組）
  const renderNoteGroup = (groupNotes: typeof notes) => {
    if (!groupNotes || groupNotes.length === 0) return null;

    // 第一層：日期分組（日期降序，最新在前）
    const byDate = groupNotes.reduce<Record<string, typeof groupNotes>>((acc, note) => {
      const d = new Date(note.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(note);
      return acc;
    }, {});
    const dateKeys = Object.keys(byDate).sort((a, b) => b.localeCompare(a)); // 降序

    return (
      <div className="flex flex-col gap-4">
        {dateKeys.map(dateKey => {
          const dateNotes = byDate[dateKey];
          // 第二層：同日期內按頁碼小分組（頁碼升序）
          const byPage = dateNotes.reduce<Record<number, typeof groupNotes>>((acc, note) => {
            const pg = note.pageNumber;
            if (!acc[pg]) acc[pg] = [];
            acc[pg].push(note);
            return acc;
          }, {});
          const pages = Object.keys(byPage).map(Number).sort((a, b) => a - b);
          return (
            <div key={dateKey}>
              {/* 日期標題 */}
              <div className="flex items-center gap-2 mb-2">
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-orange-50 border border-orange-200 rounded-full">
                  <svg className="w-3 h-3 text-orange-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                  <span className="text-xs font-semibold text-orange-700">{formatDateLabel(dateKey)}</span>
                  <span className="text-xs text-orange-500">{dateNotes.length} 則</span>
                </div>
                <div className="flex-1 h-px bg-border" />
              </div>
              {/* 同日期內的頁碼小分組 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start pl-1">
                {pages.map(pg => {
                  const pageNotes = byPage[pg];
                  return (
                    <div key={pg} className="border rounded-lg overflow-hidden">
                      {/* 頁碼標題列 */}
                      <div className="flex items-center gap-2 px-3 py-2 bg-muted/50 border-b">
                        <span className="text-xs font-semibold text-foreground">第 {pg} 頁</span>
                        {pageNotes[0]?.chapterName && (
                          <span className="text-xs text-primary/70 truncate max-w-[120px]" title={pageNotes[0].chapterName}>· {pageNotes[0].chapterName}</span>
                        )}
                        <span className="text-xs text-muted-foreground">{pageNotes.length} 則</span>
                        <div className="flex-1" />
                        {onGoToPage && (
                          <button
                            className="text-xs px-2 py-0.5 rounded border border-primary/30 text-primary hover:bg-primary/10"
                            onClick={() => onGoToPage(pg)}
                          >跳到此頁</button>
                        )}
                        <button
                          className="text-xs px-2 py-0.5 rounded border border-green-300 text-green-700 hover:bg-green-50 flex items-center gap-0.5"
                          onClick={() => {
                            setEditingNote({ id: -1, pageNumber: pg, imageUrl: '', backgroundImageUrl: null, drawingJson: null, source: 'book' });
                          }}
                        ><Plus className="w-3 h-3" />新增</button>
                        {selectMode && (
                          <button
                            className="text-xs px-2 py-0.5 rounded border border-orange-300 text-orange-600 hover:bg-orange-50"
                            onClick={() => {
                              const allSelected = pageNotes.every(n => selectedIds.has(n.id));
                              setSelectedIds(prev => {
                                const next = new Set(prev);
                                if (allSelected) { pageNotes.forEach(n => next.delete(n.id)); }
                                else { pageNotes.forEach(n => next.add(n.id)); }
                                return next;
                              });
                            }}
                          >{pageNotes.every(n => selectedIds.has(n.id)) ? '取消全選' : '全選此頁'}</button>
                        )}
                      </div>
                      {/* 此頁的筆記縮圖列表 */}
                      <div className="grid grid-cols-3 gap-2 p-2">
                        {pageNotes.map(note => (
                          <div
                            key={note.id}
                            className={`group relative rounded-lg overflow-hidden border bg-card transition-colors ${
                              selectMode && selectedIds.has(note.id) ? 'border-orange-500 ring-2 ring-orange-400' : 'border-border'
                            }`}
                          >
                            {/* 選取 checkbox（管理模式） */}
                            {selectMode && (
                              <div
                                className="absolute top-1.5 left-1.5 z-10 cursor-pointer"
                                onClick={() => toggleSelect(note.id)}
                              >
                                {selectedIds.has(note.id)
                                  ? <CheckSquare className="w-5 h-5 text-orange-500 drop-shadow" />
                                  : <Square className="w-5 h-5 text-white drop-shadow" />}
                              </div>
                            )}
                            {/* 縮圖 */}
                            <div
                              className="aspect-[4/3] cursor-pointer overflow-hidden bg-muted"
                              onClick={() => {
                                if (selectMode) { toggleSelect(note.id); return; }
                                setLightboxUrl(note.imageUrl);
                                setLightboxTitle(note.title ?? `第 ${note.pageNumber} 頁`);
                                setLightboxNote({ id: note.id, pageNumber: note.pageNumber, imageUrl: note.imageUrl, backgroundImageUrl: (note as any).backgroundImageUrl, drawingJson: (note as any).drawingJson, source: (note as any).source, videoTimeSec: note.videoTimeSec, unitId: note.unitId });
                              }}
                            >
                              <img
                                src={note.imageUrl}
                                alt={note.title ?? `第 ${note.pageNumber} 頁`}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            {/* 標題（可點擊編輯） */}
                            <div className="px-1.5 pt-1">
                              {editingTitleId === note.id ? (
                                <input
                                  autoFocus
                                  className="w-full text-xs border border-orange-300 rounded px-1 py-0.5 outline-none bg-orange-50"
                                  value={editingTitleValue}
                                  onChange={e => setEditingTitleValue(e.target.value)}
                                  onBlur={() => {
                                    if (editingTitleValue.trim()) {
                                      updateTitleMutation.mutate({ id: note.id, title: editingTitleValue.trim() });
                                    } else {
                                      setEditingTitleId(null);
                                    }
                                  }}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                      if (editingTitleValue.trim()) updateTitleMutation.mutate({ id: note.id, title: editingTitleValue.trim() });
                                      else setEditingTitleId(null);
                                    }
                                    if (e.key === 'Escape') setEditingTitleId(null);
                                  }}
                                />
                              ) : (
                                <p
                                  className="text-xs truncate cursor-pointer hover:text-orange-600 text-muted-foreground"
                                  title="點擊編輯標題"
                                  onClick={() => { setEditingTitleId(note.id); setEditingTitleValue(note.title ?? `第 ${note.pageNumber} 頁`); }}
                                >{note.title || `第 ${note.pageNumber} 頁`}</p>
                              )}
                            </div>
                            {/* 影片時間戳（智能影音類才顯示） */}
                            {note.videoTimeSec != null && note.videoTimeSec > 0 && !selectMode && (
                              <div className="px-1.5 pb-1">
                                <button
                                  className="w-full flex items-center gap-1 text-xs bg-amber-50 text-amber-700 hover:bg-amber-100 px-1.5 py-0.5 rounded transition-colors"
                                  title="點擊跳回影片該時間點"
                                  onClick={() => {
                                    const sec = note.videoTimeSec as number;
                                    const noteUnitId = note.unitId;
                                    if (noteUnitId && onSwitchToLecture) {
                                      onSwitchToLecture(noteUnitId, sec);
                                    } else if (noteUnitId) {
                                      navigate(`/video-course?unitId=${noteUnitId}&t=${sec}`);
                                    } else {
                                      toast.info(`截圖時間點：${formatVideoTimeColon(sec)}，請手動找到對應影片`);
                                    }
                                  }}
                                >
                                  <svg className="w-3 h-3 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path d="M2 6a2 2 0 012-2h6a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V6zm12.553 1.106A1 1 0 0014 8v4a1 1 0 00.553.894l2 1A1 1 0 0018 13V7a1 1 0 00-1.447-.894l-2 1z" /></svg>
                                  <span className="truncate">影片 {formatVideoTimeColon(note.videoTimeSec as number)}</span>
                                </button>
                              </div>
                            )}
                            {/* 操作列 */}
                            {!selectMode && (
                              <div className="px-1.5 py-1 flex items-center justify-end gap-1">
                                {onGoToPage && (
                                  <button
                                    className="p-1 rounded hover:bg-orange-100 text-orange-600"
                                    title="跳到此頁繼續手寫"
                                    onClick={() => onGoToPage(note.pageNumber)}
                                  ><Pencil className="w-3 h-3" /></button>
                                )}
                                <button
                                  className="p-1 rounded hover:bg-destructive/10 text-destructive"
                                  title="刪除筆記"
                                  onClick={() => {
                                    if (confirm(`確定刪除這則筆記？`)) {
                                      deleteMutation.mutate({ id: note.id });
                                    }
                                  }}
                                ><Trash2 className="w-3 h-3" /></button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-4 py-4">
        <div className="flex items-center gap-2 mb-4">
          <PenLine className="w-4 h-4 text-orange-400" />
          <h2 className="text-sm font-semibold">智能手稿</h2>
          <span className="text-xs text-muted-foreground">共 {notes.length} 則</span>
          {/* iPad 建議說明：僅在非觸控裝置顯示 */}
          {!isTouchDeviceForNotes && (
            <span className="ml-auto text-[11px] text-muted-foreground bg-muted/60 rounded-full px-2.5 py-1 flex items-center gap-1 flex-shrink-0">
              <svg className="w-3 h-3 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.347.05A4.98 4.98 0 0112 17a4.98 4.98 0 01-2.79-.85l-.347-.05z" /></svg>
              建議使用 iPad 搭配 Apple Pencil 以達最佳效果
            </span>
          )}
          <div className="flex-1" />
          {selectMode ? (
            <>
              {selectedIds.size > 0 && (
                <button
                  className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 font-medium"
                  onClick={handleBatchDelete}
                  disabled={batchDeleteMutation.isPending}
                >
                  <Trash2 className="w-3 h-3" />
                  刪除 {selectedIds.size} 則
                </button>
              )}
              <button
                className="text-xs px-2.5 py-1 rounded-lg border border-border hover:bg-muted"
                onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}
              >取消</button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {notes.length > 0 && (
                <button
                  className="text-xs px-2.5 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 font-medium"
                  onClick={handleClearAll}
                  disabled={batchDeleteMutation.isPending}
                >全清除</button>
              )}
              <button
                className="text-xs px-2.5 py-1 rounded-lg border border-border hover:bg-muted"
                onClick={() => setSelectMode(true)}
              >管理</button>
            </div>
          )}
        </div>

        {/* 智能手稿：所有筆記（不分影音/書本），兩欄排列 */}
        {renderNoteGroup(notes)}
      </div>

      {/* 放大燈箱 */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex flex-col"
          onClick={() => { setLightboxUrl(null); setLightboxNote(null); }}
        >
          {/* 頂部工具列：標題 + 按鈕（不被 stopPropagation） */}
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <p className="text-white text-sm font-medium">{lightboxTitle}</p>

              {lightboxNote && (
                <button
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-white font-medium transition-colors"
                  onClick={() => { setEditingNote(lightboxNote ? { ...lightboxNote } : null); setLightboxUrl(null); setLightboxNote(null); }}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  編輯
                </button>
              )}
            </div>
            {/* 關閉按鈕（右上角，永遠可見） */}
            <button
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-medium transition-colors"
              onClick={() => { setLightboxUrl(null); setLightboxNote(null); }}
            >
              <X className="w-4 h-4" />
              關閉
            </button>
          </div>
          {/* 圖片區域：可滾動 */}
          <div className="flex-1 overflow-auto flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
            <img src={lightboxUrl} alt={lightboxTitle} className="max-w-full max-h-full rounded-lg shadow-2xl object-contain" />
          </div>
        </div>
      )}

      {/* 繼續編輯覆蓋層 */}
      {editingNote && (
        <div className="fixed inset-0 z-50 bg-background flex flex-col">
          <DrawingCanvas
            noteMode={true}
            saveLabel="儲存筆記"
            backgroundFit="contain"
            hideImageTool={true}
            backgroundImage={
              // 用 backgroundImageUrl（原始 PDF 截圖）作為底圖，筆跡由 drawingJson 還原
              // 若無 backgroundImageUrl（舊筆記），才 fallback 到 imageUrl
              editingNote.backgroundImageUrl ?? undefined
            }
            initialPagesJson={editingNote.drawingJson ?? undefined}
            onSave={(imageDataUrl, pagesJson) => {
              saveMutation.mutate({
                bookId,
                pageNumber: editingNote.pageNumber,
                source: (editingNote.source as any) ?? 'book',
                imageDataUrl,
                drawingJson: pagesJson,
                ...(editingNote.id !== -1 ? { id: editingNote.id } : {}),
                backgroundImageUrl: undefined,
              });
            }}
            onCancel={() => setEditingNote(null)}
            onDeleteNote={editingNote.id !== -1 ? () => {
              if (confirm('確定刪除這則手寫筆記？')) {
                deleteMutation.mutate({ id: editingNote.id });
                setEditingNote(null);
              }
            } : undefined}
          />
        </div>
      )}
    </div>
  );
}

export { DrawingNotesTab };
