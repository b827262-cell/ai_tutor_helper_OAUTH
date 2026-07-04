/**
 * FloatingNotepadContext - 全域浮動筆記視窗狀態管理
 * 讓 TutorChat 可以觸發開啟筆記，視窗在跨頁時仍保留在畫面上。
 */
import React, { createContext, useContext, useState, useCallback } from "react";

export interface NotepadOpenPayload {
  bookId: number;
  pageNumber: number;
  noteId: number | null;
  drawingJson?: string;
  backgroundImageUrl?: string | null;
  initialScreenshot?: string | null;
  appendScreenshot?: string | null;
}

interface FloatingNotepadContextValue {
  isOpen: boolean;
  payload: NotepadOpenPayload | null;
  openNotepad: (payload: NotepadOpenPayload) => void;
  closeNotepad: () => void;
  updatePayload: (partial: Partial<NotepadOpenPayload>) => void;
  notepadKey: number;
  bumpKey: () => void;
}

const FloatingNotepadContext = createContext<FloatingNotepadContextValue | null>(null);

export function FloatingNotepadProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [payload, setPayload] = useState<NotepadOpenPayload | null>(null);
  const [notepadKey, setNotepadKey] = useState(0);

  const openNotepad = useCallback((p: NotepadOpenPayload) => {
    setPayload(p);
    setNotepadKey(k => k + 1);
    setIsOpen(true);
  }, []);

  const closeNotepad = useCallback(() => {
    setIsOpen(false);
    setPayload(null);
  }, []);

  const updatePayload = useCallback((partial: Partial<NotepadOpenPayload>) => {
    setPayload(prev => prev ? { ...prev, ...partial } : prev);
  }, []);

  const bumpKey = useCallback(() => setNotepadKey(k => k + 1), []);

  return (
    <FloatingNotepadContext.Provider value={{ isOpen, payload, openNotepad, closeNotepad, updatePayload, notepadKey, bumpKey }}>
      {children}
    </FloatingNotepadContext.Provider>
  );
}

export function useFloatingNotepad() {
  const ctx = useContext(FloatingNotepadContext);
  if (!ctx) throw new Error("useFloatingNotepad must be used within FloatingNotepadProvider");
  return ctx;
}
