/**
 * 考古題筆記頁面 /exam-notes
 * 左側：標籤資料夾列表 + 搜尋框
 * 右側：選中資料夾的筆記列表（點擊展開完整內容）
 * 頂部 Tab：瀏覽筆記 / 貼入新筆記
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowLeft, Search, Trash2, Save, Loader2, BookOpen, PenLine, Tag,
  FolderOpen, Folder, ChevronRight, FileText, Plus,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Streamdown } from "streamdown";

export default function ExamNotes() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // ── 左側欄狀態 ──
  const [globalSearch, setGlobalSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null); // null = 全部未分類
  const [selectedNoteId, setSelectedNoteId] = useState<number | null>(null);

  // ── 貼入新筆記狀態 ──
  const [activeTab, setActiveTab] = useState<"browse" | "add">("browse");
  const [pasteContent, setPasteContent] = useState("");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteTag, setPasteTag] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);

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

  // ── 刪除筆記 ──
  const deleteNoteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
      utils.savedNotes.getExamTags.invalidate();
      setSelectedNoteId(null);
      toast.success("已刪除");
    },
    onError: () => toast.error("刪除失敗"),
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
            {/* 搜尋框 */}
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

            {/* 資料夾列表 */}
            <div className="flex-1 overflow-y-auto py-2">
              {/* 全部 */}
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

              {/* 各標籤資料夾 */}
              {tags.length > 0 && (
                <>
                  <div className="px-3 py-1.5 mt-1">
                    <p className="text-[10px] text-muted-foreground/60 uppercase tracking-wider font-medium">標籤資料夾</p>
                  </div>
                  {tags.map((t: any) => (
                    <button
                      key={t.examTag}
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
                      <span className="text-xs text-muted-foreground bg-amber-100 rounded-full px-1.5 py-0.5">
                        {t.count}
                      </span>
                    </button>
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
              <p className="text-xs font-medium text-amber-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                {globalSearch
                  ? `搜尋「${globalSearch}」`
                  : selectedTag
                    ? selectedTag
                    : "全部筆記"
                }
                <span className="ml-auto text-muted-foreground font-normal">{notes.length} 則</span>
              </p>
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
                    <button
                      key={note.id}
                      onClick={() => setSelectedNoteId(note.id)}
                      className={`w-full text-left px-3 py-2.5 border-b border-amber-100/50 transition-colors ${
                        selectedNoteId === note.id
                          ? "bg-amber-100 border-l-2 border-l-amber-500"
                          : "hover:bg-amber-50"
                      }`}
                    >
                      <div className="flex items-start gap-1.5">
                        <ChevronRight className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 transition-colors ${
                          selectedNoteId === note.id ? "text-amber-500" : "text-muted-foreground/40"
                        }`} />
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
                    </button>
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
                <div className="flex-shrink-0 px-6 py-4 border-b border-amber-100 bg-amber-50/30 flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">{selectedNote.title}</h2>
                    <div className="flex items-center gap-2 mt-1">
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
                  <button
                    onClick={() => {
                      if (confirm("確定刪除這則筆記？")) {
                        deleteNoteMutation.mutate({ id: selectedNote.id });
                      }
                    }}
                    className="flex-shrink-0 p-2 rounded-lg hover:bg-red-50 text-red-400 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                {/* 筆記內容（Markdown 渲染，可捲動）*/}
                <div className="flex-1 overflow-y-auto px-6 py-5">
                  <div className="prose prose-sm max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-p:my-2 prose-li:my-0.5 prose-ul:my-2 prose-ol:my-2 prose-a:text-amber-600">
                    <Streamdown>{selectedNote.content}</Streamdown>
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
                {/* 歷史標籤建議 */}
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
