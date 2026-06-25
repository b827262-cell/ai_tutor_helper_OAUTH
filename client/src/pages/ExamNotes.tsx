/**
 * 考古題筆記頁面 /exam-notes
 * 左側：標籤資料夾列表 + 搜尋框
 * 中間：筆記列表
 * 右側：筆記內容（螢光筆 + 備注）
 * 頂部 Tab：瀏覽筆記 / 貼入新筆記
 */
import { useState, useCallback, useRef } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, Search, Trash2, Save, Loader2, BookOpen, PenLine, Tag,
  FolderOpen, Folder, ChevronRight, FileText, Plus, MessageSquare, X,
  Pencil, Check, CheckSquare, Square, FolderInput,
} from "lucide-react";
import { toast } from "sonner";
import { marked } from "marked";
import { trpc } from "@/lib/trpc";
import katex from "katex";
import "katex/dist/katex.min.css";

// ─── 型別 ───────────────────────────────────────────────
type MarkType = "highlight" | "color" | "underline" | "bold";

interface Highlight {
  id: string;
  start: number;
  end: number;
  color: string;
  markType?: MarkType;
  bold?: boolean;
  annotation?: string;
  text: string;
}

// ─── 螢光筆顏色選項 ──────────────────────────────────────
const HIGHLIGHT_COLORS = [
  { label: "黃色", value: "#fef08a", text: "#713f12" },
  { label: "綠色", value: "#bbf7d0", text: "#14532d" },
  { label: "藍色", value: "#bfdbfe", text: "#1e3a8a" },
  { label: "粉色", value: "#fbcfe8", text: "#831843" },
  { label: "橘色", value: "#fed7aa", text: "#7c2d12" },
];

const TEXT_COLORS = [
  { label: "紅色", value: "#dc2626" },
  { label: "藍色", value: "#2563eb" },
  { label: "綠色", value: "#16a34a" },
  { label: "橘色", value: "#ea580c" },
  { label: "紫色", value: "#9333ea" },
];

// ─── 帶螢光筆標記的文字渲染元件 ─────────────────────────
// 把純文字偏移量轉換成 HTML 字串中的插入位置
function textOffsetToHtmlOffset(html: string, textOffset: number): number {
  let textCount = 0;
  let i = 0;
  while (i < html.length && textCount < textOffset) {
    if (html[i] === '<') {
      while (i < html.length && html[i] !== '>') i++;
      i++;
    } else if (html[i] === '&') {
      const semiIdx = html.indexOf(';', i);
      if (semiIdx !== -1 && semiIdx - i <= 10) { textCount++; i = semiIdx + 1; }
      else { textCount++; i++; }
    } else {
      textCount++; i++;
    }
  }
  return i;
}

// 把 marked HTML 的 innerText 偏移量轉換成原始 Markdown 的偏移量
// 原理：marked 把 Markdown 轉成 HTML 後，innerText 和原始 content 的字元順序相同，
// 但 marked 會把 \n 轉成 <p>\n</p> 等，innerText 中的換行數量可能不同。
// 最簡單的方案：直接用 DOM 的 Range API 計算偏移量，不依賴 innerText。
function HighlightedContent({
  content,
  highlights,
  onAddHighlight,
}: {
  content: string;
  highlights: Highlight[];
  onAddHighlight: (h: Highlight) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] = useState<{
    x: number; y: number; selectedText: string;
    startOffset: number; endOffset: number;
    showBelow?: boolean;
    fixedX: number; fixedY: number;
  } | null>(null);
  const [annotationInput, setAnnotationInput] = useState("");
  const [showAnnotation, setShowAnnotation] = useState(false);
  const [activeAnnotation, setActiveAnnotation] = useState<{ id: string; annotation: string } | null>(null);
  const [boldToggle, setBoldToggle] = useState(false);

  // 永遠用 marked 渲染，確保 innerText 偏移量和 HTML 偏移量計算一致
  // 將 LaTeX 公式轉換為 KaTeX HTML
  const renderLatex = (text: string): string => {
    let result = text;
    result = result.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
      try { return katex.renderToString(math.trim(), { displayMode: true, throwOnError: false }); }
      catch { return `<span class="text-red-500">[LaTeX Error]</span>`; }
    });
    result = result.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => {
      try { return katex.renderToString(math.trim(), { displayMode: true, throwOnError: false }); }
      catch { return `<span class="text-red-500">[LaTeX Error]</span>`; }
    });
    result = result.replace(/\\\(([\s\S]+?)\\\)/g, (_, math) => {
      try { return katex.renderToString(math.trim(), { displayMode: false, throwOnError: false }); }
      catch { return `<span class="text-red-500">[LaTeX Error]</span>`; }
    });
    result = result.replace(/\$([^$\n]+?)\$/g, (_, math) => {
      try { return katex.renderToString(math.trim(), { displayMode: false, throwOnError: false }); }
      catch { return `$${math}$`; }
    });
    return result;
  };
  const rawHtml = marked.parse(renderLatex(content), { async: false }) as string;

  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !containerRef.current) return;
    const range = sel.getRangeAt(0);
    // 確認選取範圍在容器內
    if (!containerRef.current.contains(range.commonAncestorContainer)) return;
    const preRange = range.cloneRange();
    preRange.selectNodeContents(containerRef.current);
    preRange.setEnd(range.startContainer, range.startOffset);
    const start = preRange.toString().length;
    const selectedText = range.toString();
    const end = start + selectedText.length;
    if (end <= start || selectedText.trim() === '') return;

    const rect = range.getBoundingClientRect();
    const containerRect = containerRef.current.getBoundingClientRect();
    const relativeTop = rect.top - containerRect.top;
    const relativeBottom = rect.bottom - containerRect.top;
    const showBelow = relativeTop < 100;
    const fixedX = rect.left + rect.width / 2;
    const fixedY = showBelow ? rect.bottom + 8 : rect.top - 8;
    setToolbar({
      x: rect.left - containerRect.left + rect.width / 2,
      y: showBelow ? relativeBottom + 8 : relativeTop - 8,
      selectedText,
      startOffset: start,
      endOffset: end,
      showBelow,
      fixedX,
      fixedY,
    });
    setAnnotationInput("");
    setShowAnnotation(false);
  }, []);

  const applyMark = (markType: MarkType, color: string) => {
    if (!toolbar) return;
    const h: Highlight = {
      id: Date.now().toString(),
      start: toolbar.startOffset,
      end: toolbar.endOffset,
      color,
      markType,
      bold: boldToggle || undefined,
      text: toolbar.selectedText,
      annotation: annotationInput.trim() || undefined,
    };
    onAddHighlight(h);
    setToolbar(null);
    setBoldToggle(false);
    window.getSelection()?.removeAllRanges();
  };

  const buildHtmlWithMarks = () => {
    if (!highlights.length) return rawHtml;
    const sorted = [...highlights]
      .filter(h => h.start < h.end)
      .sort((a, b) => b.start - a.start);
    let html = rawHtml;
    sorted.forEach((h) => {
      const markType = h.markType || "highlight";
      const colorObj = HIGHLIGHT_COLORS.find(c => c.value === h.color) || HIGHLIGHT_COLORS[0];
      let styleStr = `border-radius:2px;padding:0 1px;`;
      if (h.bold) styleStr += `font-weight:bold;`;
      if (h.annotation) styleStr += `cursor:pointer;`;
      if (markType === "highlight") styleStr += `background-color:${h.color};color:${colorObj.text};`;
      else if (markType === "color") styleStr += `color:${h.color};background-color:transparent;`;
      else if (markType === "underline") styleStr += `text-decoration:underline;text-decoration-color:${h.color};background-color:transparent;color:inherit;`;
      else styleStr += `font-weight:bold;background-color:transparent;color:inherit;`;
      const annotationAttr = h.annotation ? ` data-annotation="${h.annotation.replace(/"/g, '&quot;')}" data-id="${h.id}"` : '';
      const openTag = `<mark style="${styleStr}"${annotationAttr}>`;
      const closeTag = h.annotation ? `<span style="display:inline;font-size:10px;opacity:0.7;margin-left:2px;">💬</span></mark>` : `</mark>`;
      const startHtml = textOffsetToHtmlOffset(html, h.start);
      const endHtml = textOffsetToHtmlOffset(html, h.end);
      if (startHtml >= endHtml) return;
      html = html.slice(0, startHtml) + openTag + html.slice(startHtml, endHtml) + closeTag + html.slice(endHtml);
    });
    return html;
  };

  const renderSegments = () => (
    <div
      className="prose prose-sm max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-headings:mt-4 prose-headings:mb-2 prose-p:my-2 prose-p:leading-relaxed prose-li:my-1 prose-ul:my-2 prose-ol:my-2 prose-strong:text-foreground prose-strong:font-semibold prose-blockquote:border-l-4 prose-blockquote:border-blue-400 prose-blockquote:bg-blue-50 prose-blockquote:py-1 prose-blockquote:px-3 prose-blockquote:rounded-r prose-code:bg-muted prose-code:px-1 prose-code:rounded prose-code:text-xs text-sm leading-relaxed [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex]:text-base"
      dangerouslySetInnerHTML={{ __html: buildHtmlWithMarks() }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        const markEl = target.tagName === 'MARK' ? target : target.closest('mark') as HTMLElement | null;
        if (markEl) {
          const id = markEl.getAttribute('data-id');
          const annotation = markEl.getAttribute('data-annotation');
          if (id && annotation) {
            setActiveAnnotation(prev => prev?.id === id ? null : { id, annotation });
            return;
          }
        }
        setActiveAnnotation(null);
      }}
    />
  );

  return (
    <div style={{ position: "relative" }}>
      {/* 螢光筆工具列 */}
      {toolbar && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          style={{
          position: "fixed",
          left: Math.max(8, toolbar.fixedX - 140),
          top: toolbar.showBelow ? toolbar.fixedY : toolbar.fixedY - 90,
          zIndex: 9999,
          background: "#1e293b",
          borderRadius: 10,
          padding: "8px 10px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
          minWidth: 280,
        }}>
          <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", marginBottom: showAnnotation ? 8 : 0 }}>
            <span style={{ color: "#94a3b8", fontSize: 10, minWidth: 28 }}>螢光筆</span>
            {HIGHLIGHT_COLORS.map((c) => (
              <button key={c.value} onClick={() => applyMark("highlight", c.value)}
                style={{ width: 18, height: 18, borderRadius: "50%", background: c.value, border: "2px solid rgba(255,255,255,0.3)", cursor: "pointer", flexShrink: 0 }}
                title={`螢光筆—${c.label}`} />
            ))}
            <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
            <span style={{ color: "#94a3b8", fontSize: 10, minWidth: 28 }}>變色</span>
            {TEXT_COLORS.map((c) => (
              <button key={c.value} onClick={() => applyMark("color", c.value)}
                style={{ width: 18, height: 18, borderRadius: "50%", background: c.value, border: "2px solid rgba(255,255,255,0.3)", cursor: "pointer", flexShrink: 0 }}
                title={`文字變色—${c.label}`} />
            ))}
            <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
            <button onClick={() => applyMark("underline", "#60a5fa")}
              style={{ color: "#94a3b8", background: "none", border: "1px solid #475569", borderRadius: 4, cursor: "pointer", fontSize: 12, padding: "1px 6px", textDecoration: "underline", fontWeight: 600 }}
              title="底線">U</button>
            <button onClick={() => setBoldToggle(b => !b)}
              style={{ color: boldToggle ? "#f8fafc" : "#94a3b8", background: boldToggle ? "#3b82f6" : "none", border: "1px solid " + (boldToggle ? "#3b82f6" : "#475569"), borderRadius: 4, cursor: "pointer", fontSize: 12, padding: "1px 6px", fontWeight: 700 }}
              title="加粗">B</button>
            <span style={{ width: 1, height: 16, background: "#475569", margin: "0 2px" }} />
            <button onClick={() => setShowAnnotation(!showAnnotation)}
              style={{ color: showAnnotation ? "#60a5fa" : "#94a3b8", background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", gap: 2 }}
              title="加旁注">
              <MessageSquare size={13} />
              <span style={{ fontSize: 10 }}>旁注</span>
            </button>
            <button onClick={() => setToolbar(null)}
              style={{ marginLeft: "auto", color: "#94a3b8", background: "none", border: "none", cursor: "pointer" }}>
              <X size={14} />
            </button>
          </div>
          {showAnnotation && (
            <div style={{ display: "flex", gap: 6 }}>
              <input autoFocus value={annotationInput} onChange={(e) => setAnnotationInput(e.target.value)}
                placeholder="輸入補充說明..."
                style={{ flex: 1, background: "#334155", border: "1px solid #475569", borderRadius: 6, padding: "4px 8px", color: "#f1f5f9", fontSize: 12 }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyMark("highlight", HIGHLIGHT_COLORS[0].value);
                  if (e.key === "Escape") setToolbar(null);
                }} />
              <button onClick={() => applyMark("highlight", HIGHLIGHT_COLORS[0].value)}
                style={{ background: "#3b82f6", color: "white", border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer", fontSize: 12 }}>確認</button>
            </div>
          )}
        </div>
      )}

      {/* 內容區：永遠用 marked 渲染，確保螢光筆偏移量計算一致 */}
      <div ref={containerRef} onMouseUp={handleMouseUp}
        style={{ lineHeight: 1.8, userSelect: "text", cursor: "text" }}>
        {renderSegments()}
      </div>
      {/* 旁注浮層（用於 dangerouslySetInnerHTML 模式下顯示旁注） */}
      {activeAnnotation?.annotation && (
        <div style={{
          position: "fixed", zIndex: 200,
          background: "#1d4ed8", color: "#ffffff", borderRadius: 8,
          padding: "7px 12px", fontSize: 12, fontWeight: 600,
          maxWidth: 260, whiteSpace: "pre-wrap",
          boxShadow: "0 4px 16px rgba(29,78,216,0.5)",
          border: "2px solid #3b82f6",
          top: "50%", left: "50%", transform: "translate(-50%, -50%)",
        }}>
          💬 {activeAnnotation.annotation}
          <button onClick={() => setActiveAnnotation(null)}
            style={{ marginLeft: 8, color: "#93c5fd", background: "none", border: "none", cursor: "pointer", fontSize: 12 }}>✕</button>
        </div>
      )}
    </div>
  );
}

// ─── 主頁面 ──────────────────────────────────────────────
export default function ExamNotes() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // ── 左側欄狀態 ──
  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<number | null>(null);

  // ── 貼入新筆記狀態 ──
  const [activeTab, setActiveTab] = useState<"browse" | "add">("browse");
  const [pasteContent, setPasteContent] = useState("");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteTag, setPasteTag] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);

  // ── 螢光筆狀態 ──
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const highlightSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── 備注狀態 ──
  const [noteInput, setNoteInput] = useState("");
  const [editingNote, setEditingNote] = useState(false);

  // ── 多選模式 ──
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showMoveInput, setShowMoveInput] = useState(false);
  const [moveFolderName, setMoveFolderName] = useState("");

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const selectAll = () => setSelectedIds(new Set(((examNotes as any[]) ?? []).map((n: any) => n.id)));
  const clearSelect = () => { setSelectedIds(new Set()); setSelectMode(false); setShowMoveInput(false); setMoveFolderName(""); };

  // ── 查詢標籤（資料夾）──
  const { data: examTags } = trpc.savedNotes.getExamTags.useQuery(undefined);

  // ── 查詢筆記（依選中標籤）──
  const { data: examNotes, isLoading: notesLoading } = trpc.savedNotes.list.useQuery({
    folderName: "高點考古題",
    page: 1,
    pageSize: 50,
    keyword: globalSearch || undefined,
    examTag: selectedTag ?? undefined,
  });

  // ── 取得單筆完整筆記（含 highlights、note）──
  const { data: fullNote } = trpc.savedNotes.get.useQuery(
    { id: selectedNoteId! },
    { enabled: !!selectedNoteId }
  );

  // 當選中筆記變更時，載入 highlights 和 note
  const prevNoteIdRef = useRef<number | null>(null);
  if (fullNote && fullNote.id !== prevNoteIdRef.current) {
    prevNoteIdRef.current = fullNote.id;
    try {
      setHighlights(fullNote.highlights ? JSON.parse(fullNote.highlights) : []);
    } catch { setHighlights([]); }
    setNoteInput(fullNote.note || "");
    setEditingNote(false);
  }

  // ── 更新筆記 mutation ──
  const updateMutation = trpc.savedNotes.update.useMutation({
    onSuccess: () => {
      utils.savedNotes.get.invalidate({ id: selectedNoteId! });
      toast.success("已儲存", { duration: 1200 });
    },
    onError: () => toast.error("儲存失敗"),
  });

  // ── 刪除筆記 ──
  const deleteNoteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
      setSelectedNoteId(null);
      setHighlights([]);
      setNoteInput("");
      toast.success("已刪除");
    },
    onError: () => toast.error("刪除失敗"),
  });

  // ── 批次移動資料夾 ──
  const batchMoveToFolderMutation = trpc.savedNotes.batchMoveToFolder.useMutation({
    onSuccess: (data, variables) => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.getExamTags.invalidate();
      utils.savedNotes.getFolders.invalidate();
      clearSelect();
      toast.success(`已將 ${data.count} 則筆記移入「${variables.folderName}」`);
    },
    onError: () => toast.error("移動失敗"),
  });

  const handleBatchMove = (targetFolder?: string) => {
    const name = (targetFolder ?? moveFolderName).trim();
    if (!name) { toast.error("請輸入資料夾名稱"); return; }
    if (selectedIds.size === 0) { toast.error("請先勾選筆記"); return; }
    batchMoveToFolderMutation.mutate({ ids: Array.from(selectedIds), folderName: name });
  };

  // ── 資料夾改名 ──
  const [renamingTag, setRenamingTag] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameExamFolderMutation = trpc.savedNotes.renameExamFolder.useMutation({
    onSuccess: (_data, variables) => {
      utils.savedNotes.getExamTags.invalidate();
      utils.savedNotes.list.invalidate();
      if (selectedTag === variables.oldName) setSelectedTag(variables.newName);
      setRenamingTag(null);
      setRenameValue("");
      toast.success(`已將「${variables.oldName}」改名為「${variables.newName}」`);
    },
    onError: () => toast.error("改名失敗"),
  });

  // ── 儲存新筆記 ──
  const saveNoteMutation = trpc.savedNotes.save.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
      setPasteContent("");
      setPasteTitle("");
      setPasteTag("");
      setActiveTab("browse");
      toast.success("已儲存！");
    },
    onError: () => toast.error("儲存失敗"),
  });

  const handleSave = () => {
    if (!pasteContent.trim()) { toast.error("請輸入筆記內容"); return; }
    saveNoteMutation.mutate({
      title: pasteTitle.trim() || `考古題筆記 ${new Date().toLocaleDateString("zh-TW")}`,
      content: pasteContent.trim(),
      folderName: "高點考古題",
      subjectName: "考古題",
      examTag: pasteTag.trim() || undefined,
    } as any);
  };

  // ── 螢光筆：自動儲存 ──
  const handleAddHighlight = useCallback((h: Highlight) => {
    setHighlights((prev) => {
      const next = [...prev, h];
      if (highlightSaveTimer.current) clearTimeout(highlightSaveTimer.current);
      highlightSaveTimer.current = setTimeout(() => {
        if (selectedNoteId) {
          updateMutation.mutate({ id: selectedNoteId, highlights: JSON.stringify(next) });
        }
      }, 800);
      return next;
    });
    toast.success("標記已儲存", { duration: 1200 });
  }, [selectedNoteId]);

  const tags = (examTags as any[]) ?? [];
  const notes = (examNotes as any[]) ?? [];
  const selectedNote = notes.find((n: any) => n.id === selectedNoteId);

  const filteredTagSuggestions = tags.filter((t: any) =>
    !pasteTag || t.examTag.toLowerCase().includes(pasteTag.toLowerCase())
  );

  return (
    <div className="h-screen flex flex-col bg-amber-50/20 overflow-hidden">
      {/* ── 頂部導覽列 ── */}
      <div className="flex-shrink-0 bg-white border-b border-amber-100 shadow-sm">
        <div className="px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => navigate("/exam-paper")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回考古題
          </button>
          <div className="flex-1" />
          <h1 className="text-base font-semibold text-amber-800 flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            考古題筆記
          </h1>
          <div className="flex-1" />
          {/* Tab 切換 */}
          <div className="flex gap-1 bg-amber-50 rounded-xl p-1 border border-amber-100">
            <button
              onClick={() => setActiveTab("browse")}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === "browse"
                  ? "bg-white text-amber-700 shadow-sm"
                  : "text-muted-foreground hover:text-amber-600"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              瀏覽筆記
            </button>
            <button
              onClick={() => setActiveTab("add")}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === "add"
                  ? "bg-white text-amber-700 shadow-sm"
                  : "text-muted-foreground hover:text-amber-600"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              貼入新筆記
            </button>
          </div>
        </div>
      </div>

      {/* ── 主體 ── */}
      {activeTab === "browse" ? (
        <div className="flex-1 flex overflow-hidden">
          {/* ── 左側欄：標籤資料夾 ── */}
          <div className="w-56 flex-shrink-0 bg-white border-r border-amber-100 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-amber-50">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  value={globalSearch}
                  onChange={e => { setGlobalSearch(e.target.value); setSelectedTag(null); }}
                  placeholder="搜尋筆記..."
                  className="pl-8 h-8 text-xs border-amber-200 focus-visible:border-amber-400"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              <button
                onClick={() => { setSelectedTag(null); setGlobalSearch(""); setSelectedNoteId(null); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors ${
                  selectedTag === null && !globalSearch
                    ? "bg-amber-50 text-amber-700 font-medium"
                    : "text-foreground hover:bg-amber-50/50"
                }`}
              >
                {selectedTag === null && !globalSearch
                  ? <FolderOpen className="w-4 h-4 text-amber-500 flex-shrink-0" />
                  : <Folder className="w-4 h-4 text-amber-400 flex-shrink-0" />
                }
                <span className="flex-1 text-left truncate">全部筆記</span>
                <span className="text-xs text-muted-foreground bg-amber-100 rounded-full px-1.5 py-0.5">
                  {tags.reduce((sum: number, t: any) => sum + t.count, 0)}
                </span>
              </button>

              {tags.length > 0 && (
                <>
                  <div className="px-3 py-1.5 mt-1">
                    <p className="text-[10px] text-muted-foreground/60 uppercase tracking-wider font-medium">標籤資料夾</p>
                  </div>
                  {tags.map((t: any) => (
                    <div key={t.examTag} className="group relative">
                      {renamingTag === t.examTag ? (
                        <div className="flex items-center gap-1 px-2 py-1.5">
                          <Input
                            value={renameValue}
                            onChange={e => setRenameValue(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && renameValue.trim()) renameExamFolderMutation.mutate({ oldName: t.examTag, newName: renameValue.trim() });
                              if (e.key === 'Escape') { setRenamingTag(null); setRenameValue(''); }
                            }}
                            className="flex-1 h-6 text-xs border-amber-300"
                            autoFocus
                          />
                          <button onClick={() => renameValue.trim() && renameExamFolderMutation.mutate({ oldName: t.examTag, newName: renameValue.trim() })} className="p-0.5 text-amber-600 hover:text-amber-800">
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => { setRenamingTag(null); setRenameValue(''); }} className="p-0.5 text-muted-foreground hover:text-foreground">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setSelectedTag(t.examTag); setGlobalSearch(""); setSelectedNoteId(null); }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors ${
                            selectedTag === t.examTag
                              ? "bg-amber-50 text-amber-700 font-medium"
                              : "text-foreground hover:bg-amber-50/50"
                          }`}
                        >
                          {selectedTag === t.examTag
                            ? <FolderOpen className="w-4 h-4 text-amber-500 flex-shrink-0" />
                            : <Folder className="w-4 h-4 text-amber-400 flex-shrink-0" />
                          }
                          <span className="flex-1 text-left truncate">{t.examTag}</span>
                          <span className="text-xs text-muted-foreground bg-amber-100 rounded-full px-1.5 py-0.5">{t.count}</span>
                          <button
                            onClick={e => { e.stopPropagation(); setRenamingTag(t.examTag); setRenameValue(t.examTag); }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-amber-200 text-amber-500 transition-opacity"
                            title="改名"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </button>
                      )}
                    </div>
                  ))}
                </>
              )}

              {tags.length === 0 && (
                <div className="px-3 py-4 text-center">
                  <Tag className="w-6 h-6 text-amber-200 mx-auto mb-1.5" />
                  <p className="text-xs text-muted-foreground">還沒有標籤</p>
                  <p className="text-[10px] text-muted-foreground/60 mt-0.5">貼入筆記時加上標籤</p>
                </div>
              )}
            </div>
          </div>

          {/* ── 中間：筆記列表 ── */}
          <div className="w-64 flex-shrink-0 border-r border-amber-100 bg-amber-50/30 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-amber-100 bg-white">
              {!selectMode ? (
                <p className="text-xs font-medium text-amber-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  {globalSearch ? `搜尋「${globalSearch}」` : selectedTag ? selectedTag : "全部筆記"}
                  <span className="ml-auto text-muted-foreground font-normal">{notes.length} 則</span>
                  <button onClick={() => setSelectMode(true)} className="p-1 rounded hover:bg-amber-100 text-amber-600" title="多選模式">
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5 text-amber-600" />
                    <span className="text-xs font-medium text-amber-700 flex-1">已勾選 {selectedIds.size} 則</span>
                    <button onClick={selectAll} className="text-[10px] text-amber-600 hover:underline">全選</button>
                    <button onClick={clearSelect} className="p-0.5 rounded hover:bg-amber-100 text-muted-foreground">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {!showMoveInput ? (
                    <button
                      onClick={() => setShowMoveInput(true)}
                      disabled={selectedIds.size === 0}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded text-xs bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <FolderInput className="w-3.5 h-3.5" />
                      移入資料夾
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      {/* 現有資料夾快選 */}
                      {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {tags.map((t: any) => (
                            <button
                              key={t.examTag}
                              onClick={() => handleBatchMove(t.examTag)}
                              disabled={batchMoveToFolderMutation.isPending}
                              className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 hover:bg-amber-200 border border-amber-200 transition-colors disabled:opacity-40"
                            >
                              {t.examTag}
                            </button>
                          ))}
                        </div>
                      )}
                      {/* 新建資料夾輸入 */}
                      <div className="flex gap-1">
                        <Input
                          value={moveFolderName}
                          onChange={e => setMoveFolderName(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') handleBatchMove(); if (e.key === 'Escape') { setShowMoveInput(false); setMoveFolderName(''); } }}
                          placeholder="新資料夾名稱..."
                          className="flex-1 h-7 text-xs border-amber-300"
                          autoFocus
                        />
                        <button
                          onClick={() => handleBatchMove()}
                          disabled={batchMoveToFolderMutation.isPending || !moveFolderName.trim()}
                          className="px-2 rounded bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-40 transition-colors"
                        >
                          {batchMoveToFolderMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {notesLoading ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                </div>
              ) : notes.length === 0 ? (
                <div className="py-8 text-center px-4">
                  <FileText className="w-8 h-8 text-amber-200 mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground">
                    {globalSearch ? "找不到符合的筆記" : "這個資料夾還沒有筆記"}
                  </p>
                </div>
              ) : (
                <div className="py-1">
                  {notes.map((note: any) => (
                    <div
                      key={note.id}
                      onClick={() => { if (selectMode) toggleSelect(note.id); else setSelectedNoteId(note.id); }}
                      className={`w-full text-left px-3 py-2.5 border-b border-amber-100/50 transition-colors cursor-pointer ${
                        selectMode
                          ? selectedIds.has(note.id) ? "bg-amber-100 border-l-2 border-l-amber-500" : "hover:bg-amber-50"
                          : selectedNoteId === note.id ? "bg-amber-100 border-l-2 border-l-amber-500" : "hover:bg-amber-50"
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        {selectMode ? (
                          <div className="mt-0.5 flex-shrink-0">
                            {selectedIds.has(note.id)
                              ? <CheckSquare className="w-3.5 h-3.5 text-amber-500" />
                              : <Square className="w-3.5 h-3.5 text-muted-foreground/40" />}
                          </div>
                        ) : (
                          <ChevronRight className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 transition-colors ${
                            selectedNoteId === note.id ? "text-amber-500" : "text-muted-foreground/40"
                          }`} />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">{note.title}</p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-[10px] text-muted-foreground">
                              {new Date(note.createdAt).toLocaleDateString("zh-TW")}
                            </span>
                            {note.examTag && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-200 text-amber-700 font-medium">
                                {note.examTag}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── 右側：筆記內容 ── */}
          <div className="flex-1 flex flex-col overflow-hidden bg-white">
            {selectedNote ? (
              <>
                {/* 內容標頭 */}
                <div className="flex-shrink-0 px-6 py-3 border-b border-amber-100 bg-amber-50/30 flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <h2 className="text-sm font-semibold text-foreground truncate">{selectedNote.title}</h2>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-muted-foreground">
                        {new Date(selectedNote.createdAt).toLocaleDateString("zh-TW")}
                      </span>
                      {selectedNote.examTag && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium flex items-center gap-1">
                          <Tag className="w-3 h-3" />
                          {selectedNote.examTag}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <span className="text-[10px] text-muted-foreground/60 mr-1">框選文字可標記螢光筆</span>
                    {highlights.length > 0 && (
                      <button
                        onClick={() => {
                          if (confirm("清除所有螢光筆標記？")) {
                            setHighlights([]);
                            updateMutation.mutate({ id: selectedNote.id, highlights: "[]" });
                          }
                        }}
                        className="text-xs text-muted-foreground hover:text-red-500 transition-colors px-2 py-1 rounded"
                      >
                        清除標記
                      </button>
                    )}
                    <button
                      onClick={() => {
                        if (confirm("確定刪除這則筆記？")) {
                          deleteNoteMutation.mutate({ id: selectedNote.id });
                        }
                      }}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* AI 回覆內容（螢光筆區）*/}
                <div className="flex-1 overflow-y-auto px-6 py-4">
                  <div className="prose prose-sm max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-headings:mt-4 prose-headings:mb-2 prose-p:my-2 prose-p:leading-relaxed prose-li:my-1 prose-ul:my-2 prose-ol:my-2 prose-strong:text-foreground prose-strong:font-semibold prose-blockquote:border-l-4 prose-blockquote:border-blue-400 prose-blockquote:bg-blue-50 prose-blockquote:py-1 prose-blockquote:px-3 prose-code:bg-muted prose-code:px-1 prose-code:rounded prose-code:text-xs prose-a:text-amber-600 text-sm leading-relaxed [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex]:text-base">
                    <HighlightedContent
                      content={selectedNote.content || ""}
                      highlights={highlights}
                      onAddHighlight={handleAddHighlight}
                    />
                  </div>

                  {/* 個人備注區 */}
                  <div className="mt-6 pt-4 border-t border-amber-100">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-medium text-amber-700 flex items-center gap-1.5">
                        <PenLine className="w-3.5 h-3.5" />
                        我的備注
                      </p>
                      {!editingNote && (
                        <button
                          onClick={() => setEditingNote(true)}
                          className="text-xs text-muted-foreground hover:text-amber-600 flex items-center gap-1 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          {fullNote?.note ? "編輯" : "新增備注"}
                        </button>
                      )}
                    </div>

                    {editingNote ? (
                      <div className="space-y-2">
                        <Textarea
                          value={noteInput}
                          onChange={(e) => setNoteInput(e.target.value)}
                          placeholder="在這裡寫下心得、重點整理或補充說明..."
                          className="min-h-[120px] text-sm resize-none border-amber-200 focus-visible:border-amber-400"
                          autoFocus
                        />
                        <div className="flex gap-2 justify-end">
                          <Button size="sm" variant="ghost" onClick={() => { setEditingNote(false); setNoteInput(fullNote?.note || ""); }}>
                            取消
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              updateMutation.mutate({ id: selectedNote.id, note: noteInput });
                              setEditingNote(false);
                            }}
                            disabled={updateMutation.isPending}
                            className="bg-amber-500 hover:bg-amber-600 text-white"
                          >
                            {updateMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                            儲存
                          </Button>
                        </div>
                      </div>
                    ) : fullNote?.note ? (
                      <div className="text-sm text-foreground bg-amber-50/50 rounded-lg p-3 border border-amber-100">
                        <Streamdown>{fullNote.note}</Streamdown>
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground/60 italic py-2">尚未新增備注，點擊「新增備注」開始記錄</p>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center">
                <div className="text-center">
                  <BookOpen className="w-16 h-16 text-amber-100 mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground">從左側選擇一則筆記</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">點擊筆記標題即可查看完整內容</p>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ── 貼入新筆記 Tab ── */
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-6">
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5 space-y-4">
              <h2 className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                <PenLine className="w-4 h-4" />
                貼入新考古題筆記
              </h2>

              {/* 標題輸入 */}
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">筆記標題（可不填，預設為日期）</label>
                <Input
                  value={pasteTitle}
                  onChange={e => setPasteTitle(e.target.value)}
                  placeholder="例：台大115年第1頁解析"
                  className="border-amber-200 focus-visible:border-amber-400"
                />
              </div>

              {/* 標籤輸入 */}
              <div className="relative">
                <label className="text-xs text-muted-foreground mb-1.5 block">分類標籤（可不填）</label>
                <div className="relative">
                  <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    value={pasteTag}
                    onChange={e => { setPasteTag(e.target.value); setShowTagSuggestions(true); }}
                    onFocus={() => setShowTagSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowTagSuggestions(false), 150)}
                    placeholder="例：台大115年、115年會計"
                    className="pl-9 border-amber-200 focus-visible:border-amber-400"
                  />
                </div>
                {showTagSuggestions && filteredTagSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-amber-200 rounded-xl shadow-lg z-10 max-h-40 overflow-y-auto">
                    <p className="px-3 py-1.5 text-[10px] text-muted-foreground border-b border-amber-50">
                      已使用的標籤（點擊快速填入）
                    </p>
                    {filteredTagSuggestions.map((t: any) => (
                      <button
                        key={t.examTag}
                        onMouseDown={() => { setPasteTag(t.examTag); setShowTagSuggestions(false); }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50 flex items-center justify-between"
                      >
                        <span className="flex items-center gap-2">
                          <Tag className="w-3.5 h-3.5 text-amber-400" />
                          {t.examTag}
                        </span>
                        <span className="text-xs text-muted-foreground">{t.count} 則</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 筆記內容 */}
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">筆記內容（貼上 AI 解答）</label>
                <Textarea
                  value={pasteContent}
                  onChange={e => setPasteContent(e.target.value)}
                  placeholder="將 AI 解答貼入此處..."
                  className="border-amber-200 focus-visible:border-amber-400 resize-none"
                  style={{ minHeight: "300px" }}
                />
              </div>

              <Button
                onClick={handleSave}
                disabled={!pasteContent.trim() || saveNoteMutation.isPending}
                className="w-full gap-2 bg-amber-500 hover:bg-amber-600 text-white"
                size="lg"
              >
                {saveNoteMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                儲存筆記
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

