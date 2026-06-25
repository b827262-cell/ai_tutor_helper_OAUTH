/**
 * 課業答疑 AI 筆記頁面 /study-help-notes
 * 與考古題筆記（ExamNotes）結構相同，但 folderName = "課業答疑"
 * 左側：標籤資料夾列表 + 搜尋框
 * 中間：筆記列表
 * 右側：筆記內容（螢光筆 + 備注）
 * 頂部 Tab：瀏覽筆記 / 貼入新筆記
 */
import { useState, useCallback, useRef } from "react";
import { useLocation } from "wouter";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft, Search, Trash2, Save, Loader2, BookOpen, Tag,
  FolderOpen, Folder, FileText, Plus, MessageSquare, X,
  Pencil, Check, CheckSquare, Square, FolderInput,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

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

// ─── Markdown 純文字解析（用於螢光筆 offset 計算）─────────────────────────
function parseMarkdownToLines(raw: string): { plainText: string; lines: { text: string; style: string; startOffset: number; inlineBolds: { start: number; end: number }[] }[] } {
  const normalized = raw.replace(/\r\n/g, '\n');
  const rawLines = normalized.split('\n');
  const lines: { text: string; style: string; startOffset: number; inlineBolds: { start: number; end: number }[] }[] = [];
  let offset = 0;
  for (const rawLine of rawLines) {
    let text = rawLine;
    let style = 'normal';
    if (/^###\s+/.test(text)) { text = text.replace(/^###\s+/, ''); style = 'h3'; }
    else if (/^##\s+/.test(text)) { text = text.replace(/^##\s+/, ''); style = 'h2'; }
    else if (/^#\s+/.test(text)) { text = text.replace(/^#\s+/, ''); style = 'h1'; }
    else if (/^[\*\-]\s+/.test(text)) { text = text.replace(/^[\*\-]\s+/, '• '); style = 'list'; }
    else if (/^\d+\.\s+/.test(text)) { style = 'list'; }
    const inlineBolds: { start: number; end: number }[] = [];
    let searchText = text;
    let searchOffset = 0;
    while (true) {
      const startIdx = searchText.indexOf('**', searchOffset);
      if (startIdx === -1) break;
      const endIdx = searchText.indexOf('**', startIdx + 2);
      if (endIdx === -1) break;
      const boldText = searchText.slice(startIdx + 2, endIdx);
      const removedBefore = (searchText.slice(0, startIdx).match(/\*\*/g) || []).length;
      const plainStart = startIdx - removedBefore * 2;
      inlineBolds.push({ start: plainStart, end: plainStart + boldText.length });
      searchOffset = endIdx + 2;
    }
    const plainText = text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1').replace(/`([^`]+)`/g, '$1');
    lines.push({ text: plainText, style, startOffset: offset, inlineBolds });
    offset += plainText.length + 1;
  }
  return { plainText: lines.map(l => l.text).join('\n'), lines };
}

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
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbar, setToolbar] = useState<{
    x: number; y: number; selectedText: string;
    startOffset: number; endOffset: number;
  } | null>(null);
  const [annotationInput, setAnnotationInput] = useState("");
  const [showAnnotation, setShowAnnotation] = useState(false);
  const [activeAnnotation, setActiveAnnotation] = useState<Highlight | null>(null);
  const [boldToggle, setBoldToggle] = useState(false);

  // 解析 Markdown 為純文字行
  const parsed = parseMarkdownToLines(content);
  const plainText = parsed.plainText;

  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !containerRef.current) return;
    const range = sel.getRangeAt(0);
    const selText = range.toString();
    if (!selText.trim()) return;
    // 計算 start offset（從 container 開頭到選取起點）
    const preRange = range.cloneRange();
    preRange.selectNodeContents(containerRef.current);
    preRange.setEnd(range.startContainer, range.startOffset);
    const start = preRange.toString().length;
    const end = start + selText.length;
    if (end <= start) return;
    const rect = range.getBoundingClientRect();
    // fixed 定位：使用視窗座標
    const toolbarX = Math.min(Math.max(rect.left + rect.width / 2 - 120, 8), window.innerWidth - 260);
    const toolbarY = Math.min(rect.bottom + 8, window.innerHeight - 120);
    setToolbar({ x: toolbarX, y: toolbarY, selectedText: selText, startOffset: start, endOffset: end });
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

  // 在純文字中渲染一段文字，套用螢光筆樣式
  const renderTextSegment = (text: string, globalStart: number, keyPrefix: string): React.JSX.Element[] => {
    if (!highlights.length) return [<span key={keyPrefix}>{text}</span>];
    const sorted = [...highlights].sort((a, b) => a.start - b.start);
    const segs: React.JSX.Element[] = [];
    let cursor = globalStart;
    const globalEnd = globalStart + text.length;
    sorted.forEach((h) => {
      const s = Math.max(h.start, cursor);
      const e = Math.min(h.end, globalEnd);
      if (s >= e || s >= globalEnd || e <= globalStart) return;
      if (cursor < s) segs.push(<span key={`${keyPrefix}-plain-${cursor}`}>{plainText.slice(cursor, s)}</span>);
      const mt = h.markType || "highlight";
      const co = HIGHLIGHT_COLORS.find(c => c.value === h.color) || HIGHLIGHT_COLORS[0];
      const ms: React.CSSProperties = {
        borderRadius: "2px", padding: "0 1px",
        cursor: h.annotation ? "pointer" : "default",
        fontWeight: h.bold ? "bold" : undefined,
        backgroundColor: "transparent",
        ...(mt === "highlight" ? { backgroundColor: h.color, color: co.text }
          : mt === "color" ? { color: h.color }
          : mt === "underline" ? { textDecoration: "underline", textDecorationColor: h.color, color: "inherit" }
          : mt === "bold" ? { fontWeight: "bold", color: "inherit" } : {}),
      };
      segs.push(
        <span key={`${keyPrefix}-h-${h.id}`} style={{ position: "relative", display: "inline" }}>
          <mark style={ms} onClick={() => {
            if (!h.annotation) return;
            setActiveAnnotation(activeAnnotation?.id === h.id ? null : h);
          }}>
            {plainText.slice(s, e)}
            {h.annotation && <MessageSquare style={{ display: "inline", width: 12, height: 12, marginLeft: 2, verticalAlign: "middle", opacity: 0.7 }} />}
          </mark>
          {activeAnnotation?.id === h.id && (
            <span style={{ position: "absolute", left: 0, top: "100%", zIndex: 50, background: "#1d4ed8", color: "#ffffff", borderRadius: 8, padding: "7px 12px", fontSize: 12, fontWeight: 600, maxWidth: 260, whiteSpace: "pre-wrap", boxShadow: "0 4px 16px rgba(29,78,216,0.5)", border: "2px solid #3b82f6", marginTop: 6 }}>
              💬 {h.annotation}
            </span>
          )}
        </span>
      );
      cursor = e;
    });
    if (cursor < globalEnd) segs.push(<span key={`${keyPrefix}-tail`}>{plainText.slice(cursor, globalEnd)}</span>);
    return segs;
  };

  // 渲染行（純文字，保留換行和標題樣式）
  const renderLines = () => (
    <div style={{ lineHeight: 1.9 }}>
      {parsed.lines.map((line, li) => {
        const { text, style, startOffset, inlineBolds } = line;
        // 套用 inline bold
        const applyBolds = (t: string, gs: number, kp: string): React.JSX.Element[] => {
          if (!inlineBolds.length) return renderTextSegment(t, gs, kp);
          const result: React.JSX.Element[] = [];
          let pos = 0;
          inlineBolds.forEach((b, bi) => {
            if (pos < b.start) result.push(...renderTextSegment(t.slice(pos, b.start), gs + pos, `${kp}-pre${bi}`));
            result.push(<strong key={`${kp}-bw${bi}`} style={{ fontWeight: 700 }}>{renderTextSegment(t.slice(b.start, b.end), gs + b.start, `${kp}-bold${bi}`)}</strong>);
            pos = b.end;
          });
          if (pos < t.length) result.push(...renderTextSegment(t.slice(pos), gs + pos, `${kp}-post`));
          return result;
        };
        const children = applyBolds(text, startOffset, `l${li}`);
        if (style === 'h1') return <h2 key={li} style={{ fontSize: 16, fontWeight: 700, marginTop: 14, marginBottom: 4, color: 'var(--foreground)', borderBottom: '2px solid var(--border)', paddingBottom: 4 }}>{children}</h2>;
        if (style === 'h2') return <h3 key={li} style={{ fontSize: 15, fontWeight: 700, marginTop: 12, marginBottom: 3, color: 'var(--foreground)' }}>{children}</h3>;
        if (style === 'h3') return <h4 key={li} style={{ fontSize: 14, fontWeight: 600, marginTop: 10, marginBottom: 2, color: 'var(--foreground)' }}>{children}</h4>;
        if (style === 'list') return <div key={li} style={{ paddingLeft: 4, marginBottom: 2, display: 'flex', alignItems: 'flex-start', gap: 4 }}><span style={{ flex: 1, minWidth: 0 }}>{children}</span></div>;
        if (!text.trim()) return <div key={li} style={{ height: 8 }} />;
        return <p key={li} style={{ marginBottom: 4 }}>{children}</p>;
      })}
    </div>
  );

  return (
    <div style={{ position: "relative" }}>
      {/* 工具列：fixed 定位，不被父容器 overflow 切掉 */}
      {toolbar && (
        <div
          ref={toolbarRef}
          style={{
            position: "fixed",
            left: toolbar.x,
            top: toolbar.y,
            zIndex: 9999,
            background: "#1e293b",
            borderRadius: 10,
            padding: "8px 10px",
            boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
            minWidth: 240,
          }}
        >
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
              title="加粗（可疊加）">B</button>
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
      {/* 內容區：純文字渲染，保留換行和標題樣式 */}
      <div
        ref={containerRef}
        onMouseUp={handleMouseUp}
        onClick={(e) => {
          if ((e.target as HTMLElement).tagName !== "MARK") setActiveAnnotation(null);
        }}
        style={{ userSelect: "text", cursor: "text", wordBreak: "break-word", fontSize: "15px" }}
      >
        {renderLines()}
      </div>
    </div>
  );
}

export default function StudyHelpNotes() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"browse" | "add">("browse");
  const [pasteContent, setPasteContent] = useState("");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteTag, setPasteTag] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const highlightSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [editingNote, setEditingNote] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [showMoveInput, setShowMoveInput] = useState(false);
  const [moveFolderName, setMoveFolderName] = useState("");

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  };
  const selectAll = () => setSelectedIds(new Set(((notes as any[]) ?? []).map((n: any) => n.id)));
  const clearSelect = () => { setSelectedIds(new Set()); setSelectMode(false); setShowMoveInput(false); setMoveFolderName(""); };

  const { data: examTags } = trpc.savedNotes.getExamTags.useQuery({ folderName: "課業答疑" });

  const { data: studyNotes, isLoading: notesLoading } = trpc.savedNotes.list.useQuery({
    folderName: "課業答疑",
    page: 1,
    pageSize: 50,
    keyword: globalSearch || undefined,
    examTag: selectedTag ?? undefined,
  });

  const { data: fullNote } = trpc.savedNotes.get.useQuery(
    { id: selectedNoteId! },
    { enabled: !!selectedNoteId }
  );

  const prevNoteIdRef = useRef<number | null>(null);
  if (fullNote && fullNote.id !== prevNoteIdRef.current) {
    prevNoteIdRef.current = fullNote.id;
    try { setHighlights(fullNote.highlights ? JSON.parse(fullNote.highlights) : []); } catch { setHighlights([]); }
    setNoteInput(fullNote.note || "");
    setEditingNote(false);
  }

  const updateMutation = trpc.savedNotes.update.useMutation({
    onSuccess: () => { utils.savedNotes.get.invalidate({ id: selectedNoteId! }); toast.success("已儲存", { duration: 1200 }); },
    onError: () => toast.error("儲存失敗"),
  });

  const deleteNoteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      setSelectedNoteId(null);
      setHighlights([]);
      setNoteInput("");
      toast.success("已刪除");
    },
    onError: () => toast.error("刪除失敗"),
  });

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
      title: pasteTitle.trim() || `課業答疑筆記 ${new Date().toLocaleDateString("zh-TW")}`,
      content: pasteContent.trim(),
      folderName: "課業答疑",
      subjectName: "課業答疑",
      examTag: pasteTag.trim() || undefined,
    } as any);
  };

  const handleAddHighlight = useCallback((h: Highlight) => {
    setHighlights((prev) => {
      const next = [...prev, h];
      if (highlightSaveTimer.current) clearTimeout(highlightSaveTimer.current);
      highlightSaveTimer.current = setTimeout(() => {
        if (selectedNoteId) updateMutation.mutate({ id: selectedNoteId, highlights: JSON.stringify(next) });
      }, 800);
      return next;
    });
    toast.success("標記已儲存", { duration: 1200 });
  }, [selectedNoteId]);

  const allTags = (examTags as any[]) ?? [];
  const notes = (studyNotes as any[]) ?? [];
  const selectedNote = notes.find((n: any) => n.id === selectedNoteId);
  const filteredTagSuggestions = allTags.filter((t: any) =>
    !pasteTag || t.examTag.toLowerCase().includes(pasteTag.toLowerCase())
  );

  return (
    <div className="h-screen flex flex-col bg-blue-50/20 overflow-hidden">
      {/* ── 頂部導覽列 ── */}
      <div className="flex-shrink-0 bg-white border-b border-blue-100 shadow-sm">
        <div className="px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => navigate("/study-help")}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            返回課業答疑
          </button>
          <div className="flex-1" />
          <h1 className="text-base font-semibold text-blue-800 flex items-center gap-2">
            <BookOpen className="w-4 h-4" />
            課業答疑筆記
          </h1>
          <div className="flex-1" />
          <div className="flex gap-1 bg-blue-50 rounded-xl p-1 border border-blue-100">
            <button
              onClick={() => setActiveTab("browse")}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === "browse" ? "bg-white text-blue-700 shadow-sm" : "text-muted-foreground hover:text-blue-600"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              瀏覽筆記
            </button>
            <button
              onClick={() => setActiveTab("add")}
              className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === "add" ? "bg-white text-blue-700 shadow-sm" : "text-muted-foreground hover:text-blue-600"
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
          {/* 左側欄：標籤資料夾 */}
          <div className="w-56 flex-shrink-0 bg-white border-r border-blue-100 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-blue-50">
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input
                  value={globalSearch}
                  onChange={e => { setGlobalSearch(e.target.value); setSelectedTag(null); }}
                  placeholder="搜尋筆記..."
                  className="pl-8 h-8 text-xs border-blue-200 focus-visible:border-blue-400"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto py-2">
              <button
                onClick={() => { setSelectedTag(null); setGlobalSearch(""); setSelectedNoteId(null); }}
                className={`w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors ${
                  selectedTag === null && !globalSearch ? "bg-blue-50 text-blue-700 font-medium" : "text-foreground hover:bg-blue-50/50"
                }`}
              >
                {selectedTag === null && !globalSearch
                  ? <FolderOpen className="w-4 h-4 text-blue-500 flex-shrink-0" />
                  : <Folder className="w-4 h-4 text-blue-400 flex-shrink-0" />
                }
                <span className="flex-1 text-left truncate">全部筆記</span>
                <span className="text-xs text-muted-foreground bg-blue-100 rounded-full px-1.5 py-0.5">
                  {notes.length}
                </span>
              </button>

              {allTags.length > 0 && (
                <>
                  <div className="px-3 py-1.5 mt-1">
                    <p className="text-[10px] text-muted-foreground/60 uppercase tracking-wider font-medium">標籤資料夾</p>
                  </div>
                  {allTags.map((t: any) => (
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
                            className="flex-1 h-6 text-xs border-blue-300"
                            autoFocus
                          />
                          <button onClick={() => renameValue.trim() && renameExamFolderMutation.mutate({ oldName: t.examTag, newName: renameValue.trim() })} className="p-0.5 text-blue-600 hover:text-blue-800"><Check className="w-3.5 h-3.5" /></button>
                          <button onClick={() => { setRenamingTag(null); setRenameValue(''); }} className="p-0.5 text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>
                        </div>
                      ) : (
                        <button
                          onClick={() => { setSelectedTag(t.examTag); setGlobalSearch(""); setSelectedNoteId(null); }}
                          className={`w-full flex items-center gap-2 px-3 py-2 text-sm transition-colors ${
                            selectedTag === t.examTag ? "bg-blue-50 text-blue-700 font-medium" : "text-foreground hover:bg-blue-50/50"
                          }`}
                        >
                          {selectedTag === t.examTag
                            ? <FolderOpen className="w-4 h-4 text-blue-500 flex-shrink-0" />
                            : <Folder className="w-4 h-4 text-blue-400 flex-shrink-0" />
                          }
                          <span className="flex-1 text-left truncate">{t.examTag}</span>
                          <span className="text-xs text-muted-foreground bg-blue-100 rounded-full px-1.5 py-0.5">{t.count}</span>
                          <button
                            onClick={e => { e.stopPropagation(); setRenamingTag(t.examTag); setRenameValue(t.examTag); }}
                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-blue-200 text-blue-500 transition-opacity"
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

              {allTags.length === 0 && (
                <div className="px-3 py-4 text-center">
                  <Tag className="w-6 h-6 text-blue-200 mx-auto mb-1.5" />
                  <p className="text-xs text-muted-foreground">還沒有標籤</p>
                  <p className="text-[10px] text-muted-foreground/60 mt-0.5">貼入筆記時加上標籤</p>
                </div>
              )}
            </div>
          </div>

          {/* 中間：筆記列表 */}
          <div className="w-64 flex-shrink-0 border-r border-blue-100 bg-blue-50/30 flex flex-col overflow-hidden">
            <div className="p-3 border-b border-blue-100 bg-white">
              {!selectMode ? (
                <p className="text-xs font-medium text-blue-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  {globalSearch ? `搜尋「${globalSearch}」` : selectedTag ? selectedTag : "全部筆記"}
                  <span className="ml-auto text-muted-foreground font-normal">{notes.length} 則</span>
                  <button onClick={() => setSelectMode(true)} className="p-1 rounded hover:bg-blue-100 text-blue-600" title="多選模式">
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                </p>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-blue-700 font-medium">已選 {selectedIds.size}</span>
                  <button onClick={selectAll} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 hover:bg-blue-200">全選</button>
                  <button onClick={clearSelect} className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 hover:bg-gray-200">取消</button>
                  <button
                    onClick={() => {
                      if (selectedIds.size === 0) { toast.error("請先勾選筆記"); return; }
                      if (!confirm(`確定刪除 ${selectedIds.size} 則筆記？`)) return;
                      Promise.all(Array.from(selectedIds).map(id => deleteNoteMutation.mutateAsync({ id }))).then(() => {
                        clearSelect();
                        toast.success("已批次刪除");
                      }).catch(() => toast.error("部分刪除失敗"));
                    }}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-600 hover:bg-red-200 ml-auto"
                  >刪除</button>
                  <button onClick={() => setShowMoveInput(!showMoveInput)} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 hover:bg-blue-200 flex items-center gap-0.5">
                    <FolderInput className="w-3 h-3" />移動
                  </button>
                </div>
              )}
              {showMoveInput && selectMode && (
                <div className="mt-2 flex gap-1.5">
                  <Input value={moveFolderName} onChange={e => setMoveFolderName(e.target.value)} placeholder="目標資料夾名稱" className="flex-1 h-7 text-xs border-blue-300" onKeyDown={e => e.key === 'Enter' && handleBatchMove()} />
                  <button onClick={() => handleBatchMove()} className="text-[10px] px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700">移動</button>
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {notesLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                </div>
              ) : notes.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <FileText className="w-8 h-8 text-blue-200 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">還沒有筆記</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">在課業答疑閱讀器中截圖後<br/>點「貼回 AI 筆記」儲存</p>
                </div>
              ) : (
                notes.map((note: any) => (
                  <div
                    key={note.id}
                    onClick={() => { if (selectMode) toggleSelect(note.id); else setSelectedNoteId(note.id); }}
                    className={`px-3 py-2.5 border-b border-blue-50 cursor-pointer transition-colors flex items-start gap-2 ${
                      selectedNoteId === note.id && !selectMode ? "bg-blue-50 border-l-2 border-l-blue-500" : "hover:bg-blue-50/50"
                    }`}
                  >
                    {selectMode && (
                      <div className="mt-0.5 flex-shrink-0">
                        {selectedIds.has(note.id)
                          ? <CheckSquare className="w-4 h-4 text-blue-600" />
                          : <Square className="w-4 h-4 text-muted-foreground" />
                        }
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">{note.title || "（無標題）"}</p>
                      <p className="text-[10px] text-muted-foreground truncate mt-0.5 line-clamp-2">{note.content?.slice(0, 60)}</p>
                      <div className="flex items-center gap-1.5 mt-1">
                        {note.examTag && (
                          <span className="text-[9px] bg-blue-100 text-blue-600 rounded-full px-1.5 py-0.5">{note.examTag}</span>
                        )}
                        <span className="text-[9px] text-muted-foreground/60 ml-auto">
                          {new Date(note.createdAt).toLocaleDateString("zh-TW")}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 右側：筆記內容 */}
          <div className="flex-1 flex flex-col overflow-hidden bg-white">
            {!selectedNote ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-8">
                <BookOpen className="w-12 h-12 text-blue-200 mb-3" />
                <p className="text-base font-medium text-muted-foreground">選擇一則筆記</p>
                <p className="text-sm text-muted-foreground/60 mt-1">從左側列表點選筆記查看內容</p>
              </div>
            ) : (
              <>
                {/* 筆記標題列 */}
                <div className="flex-shrink-0 px-5 py-3 border-b border-blue-100 bg-blue-50/30 flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground">{selectedNote.title || "（無標題）"}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {selectedNote.examTag && (
                        <span className="text-[10px] bg-blue-100 text-blue-600 rounded-full px-2 py-0.5">{selectedNote.examTag}</span>
                      )}
                      <span className="text-[10px] text-muted-foreground">{new Date(selectedNote.createdAt).toLocaleString("zh-TW")}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => { if (confirm("確定刪除這則筆記？")) deleteNoteMutation.mutate({ id: selectedNote.id }); }}
                    className="flex-shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-50 transition-colors"
                    title="刪除"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* 筆記內容（螢光筆） */}
                <div className="flex-1 overflow-y-auto px-5 py-4 text-sm leading-relaxed" style={{ position: "relative" }}>
                  {fullNote ? (
                    <HighlightedContent
                      content={fullNote.content}
                      highlights={highlights}
                      onAddHighlight={handleAddHighlight}
                    />
                  ) : (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
                    </div>
                  )}
                </div>

                {/* 備注區 */}
                <div className="flex-shrink-0 border-t border-blue-100 px-5 py-3 bg-blue-50/20">
                  <div className="flex items-center gap-2 mb-1.5">
                    <p className="text-xs font-medium text-blue-700">📝 個人備注</p>
                    {!editingNote && (
                      <button onClick={() => setEditingNote(true)} className="text-[10px] px-2 py-0.5 rounded bg-blue-100 text-blue-600 hover:bg-blue-200">編輯</button>
                    )}
                  </div>
                  {editingNote ? (
                    <div className="flex gap-2">
                      <textarea
                        value={noteInput}
                        onChange={e => setNoteInput(e.target.value)}
                        rows={2}
                        placeholder="輸入個人備注..."
                        className="flex-1 text-xs p-2 rounded-lg border border-blue-200 bg-white resize-none focus:outline-none focus:ring-1 focus:ring-blue-400/50"
                      />
                      <button
                        onClick={() => {
                          updateMutation.mutate({ id: selectedNote.id, note: noteInput });
                          setEditingNote(false);
                        }}
                        className="flex-shrink-0 flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <Save className="w-3.5 h-3.5" />
                        儲存
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap min-h-[28px]">
                      {fullNote?.note || <span className="italic opacity-50">尚無備注，點「編輯」新增</span>}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* ── 貼入新筆記 Tab ── */
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-6 space-y-4">
            <div>
              <label className="text-xs font-medium text-foreground mb-1.5 block">筆記標題</label>
              <Input
                value={pasteTitle}
                onChange={e => setPasteTitle(e.target.value)}
                placeholder={`課業答疑筆記 ${new Date().toLocaleDateString("zh-TW")}`}
                className="text-sm"
              />
            </div>
            <div className="relative">
              <label className="text-xs font-medium text-foreground mb-1.5 block">標籤（選填）</label>
              <Input
                value={pasteTag}
                onChange={e => { setPasteTag(e.target.value); setShowTagSuggestions(true); }}
                onFocus={() => setShowTagSuggestions(true)}
                onBlur={() => setTimeout(() => setShowTagSuggestions(false), 150)}
                placeholder="例如：數學、英文、物理..."
                className="text-sm"
              />
              {showTagSuggestions && filteredTagSuggestions.length > 0 && (
                <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-white border border-blue-200 rounded-lg shadow-lg overflow-hidden">
                  {filteredTagSuggestions.slice(0, 8).map((t: any) => (
                    <button
                      key={t.examTag}
                      onMouseDown={() => { setPasteTag(t.examTag); setShowTagSuggestions(false); }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center gap-2"
                    >
                      <Tag className="w-3.5 h-3.5 text-blue-400" />
                      {t.examTag}
                      <span className="ml-auto text-xs text-muted-foreground">{t.count}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-foreground mb-1.5 block">筆記內容</label>
              <textarea
                value={pasteContent}
                onChange={e => setPasteContent(e.target.value)}
                rows={12}
                placeholder="將 AI 的解答貼入這裡..."
                className="w-full text-sm p-3 rounded-lg border border-border bg-background resize-y focus:outline-none focus:ring-1 focus:ring-blue-400/50"
              />
            </div>
            <button
              onClick={handleSave}
              disabled={saveNoteMutation.isPending || !pasteContent.trim()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {saveNoteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              儲存到課業答疑筆記
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
