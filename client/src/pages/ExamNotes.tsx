/**
 * 考古題筆記頁面 /exam-notes
 * 獨立頁面，管理所有從考古題 PDF 截圖問 AI 後貼回的筆記
 * 功能：瀏覽、搜尋、標籤篩選、貼入新筆記、刪除
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ArrowLeft, Search, Trash2, Save, Loader2, BookOpen, PenLine, Tag,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Streamdown } from "streamdown";

export default function ExamNotes() {
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // ── 瀏覽 Tab 狀態 ──
  const [notesSearch, setNotesSearch] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | undefined>(undefined);

  // ── 貼入新筆記 Tab 狀態 ──
  const [pasteContent, setPasteContent] = useState("");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteTag, setPasteTag] = useState("");
  const [showTagSuggestions, setShowTagSuggestions] = useState(false);

  // ── 查詢筆記 ──
  const { data: examNotes, isLoading: notesLoading } = trpc.savedNotes.list.useQuery({
    folderName: "高點考古題",
    page: 1,
    pageSize: 100,
    keyword: notesSearch || undefined,
    examTag: selectedTag,
  });

  // ── 查詢標籤 ──
  const { data: examTags } = trpc.savedNotes.getExamTags.useQuery(undefined);

  // ── 刪除筆記 ──
  const deleteNoteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.totalCount.invalidate();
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
      toast.success("已儲存到「高點考古題」筆記！");
    },
    onError: () => toast.error("儲存失敗，請稍後再試"),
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

  const filteredTags = examTags
    ? (examTags as any[]).filter((t: any) =>
        !pasteTag || t.examTag.toLowerCase().includes(pasteTag.toLowerCase())
      )
    : [];

  return (
    <div className="min-h-screen bg-amber-50/30">
      {/* 頂部導覽列 */}
      <div className="sticky top-0 z-10 bg-white border-b border-amber-100 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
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
          <span className="text-xs text-muted-foreground">
            {(examNotes as any[])?.length ?? 0} 則筆記
          </span>
        </div>
      </div>

      {/* 主內容 */}
      <div className="max-w-3xl mx-auto px-4 py-6">
        <Tabs defaultValue="browse" className="w-full">
          <TabsList className="w-full mb-6 bg-white border border-amber-100 shadow-sm">
            <TabsTrigger value="browse" className="flex-1 gap-2">
              <BookOpen className="w-4 h-4" />
              瀏覽筆記
            </TabsTrigger>
            <TabsTrigger value="add" className="flex-1 gap-2">
              <PenLine className="w-4 h-4" />
              貼入新筆記
            </TabsTrigger>
          </TabsList>

          {/* ── Tab 1：瀏覽筆記 ── */}
          <TabsContent value="browse" className="mt-0 space-y-4">
            {/* 搜尋框 */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={notesSearch}
                onChange={e => setNotesSearch(e.target.value)}
                placeholder="搜尋筆記標題、內容、標籤..."
                className="pl-9 bg-white border-amber-200 focus-visible:border-amber-400"
              />
            </div>

            {/* 標籤篩選列 */}
            {examTags && (examTags as any[]).length > 0 && (
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => setSelectedTag(undefined)}
                  className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                    selectedTag === undefined
                      ? "bg-amber-500 text-white border-amber-500"
                      : "bg-white text-amber-600 border-amber-300 hover:bg-amber-50"
                  }`}
                >
                  全部
                </button>
                {(examTags as any[]).map((t: any) => (
                  <button
                    key={t.examTag}
                    onClick={() => setSelectedTag(selectedTag === t.examTag ? undefined : t.examTag)}
                    className={`text-xs px-3 py-1 rounded-full border transition-colors flex items-center gap-1 ${
                      selectedTag === t.examTag
                        ? "bg-amber-500 text-white border-amber-500"
                        : "bg-white text-amber-600 border-amber-300 hover:bg-amber-50"
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    {t.examTag}
                    <span className="opacity-70">({t.count})</span>
                  </button>
                ))}
              </div>
            )}

            {/* 筆記列表 */}
            {notesLoading ? (
              <div className="py-16 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
              </div>
            ) : !examNotes || (examNotes as any[]).length === 0 ? (
              <div className="py-16 text-center">
                <BookOpen className="w-12 h-12 text-amber-200 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  {notesSearch || selectedTag !== undefined ? "找不到符合條件的筆記" : "還沒有考古題筆記"}
                </p>
                <p className="text-xs text-muted-foreground/60 mt-1">
                  切換到「貼入新筆記」頁籤新增筆記
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {(examNotes as any[]).map((note: any) => (
                  <div
                    key={note.id}
                    className="bg-white rounded-2xl border border-amber-100 shadow-sm p-4 group"
                  >
                    {/* 筆記標頭 */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground">{note.title}</p>
                        <div className="flex items-center gap-2 mt-1 flex-wrap">
                          <span className="text-xs text-muted-foreground">
                            {new Date(note.createdAt).toLocaleDateString("zh-TW")}
                          </span>
                          {note.examTag && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium flex items-center gap-1">
                              <Tag className="w-3 h-3" />
                              {note.examTag}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          if (confirm("確定刪除這則筆記？")) {
                            deleteNoteMutation.mutate({ id: note.id });
                          }
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-all flex-shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {/* 筆記內容（Markdown 渲染） */}
                    <div className="text-sm text-foreground prose prose-sm max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-p:my-1.5 prose-li:my-0.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-a:text-amber-600">
                      <Streamdown>{note.content}</Streamdown>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Tab 2：貼入新筆記 ── */}
          <TabsContent value="add" className="mt-0">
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
                {showTagSuggestions && filteredTags.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-amber-200 rounded-xl shadow-lg z-10 max-h-40 overflow-y-auto">
                    <p className="px-3 py-1.5 text-[10px] text-muted-foreground border-b border-amber-50">
                      已使用的標籤（點擊快速填入）
                    </p>
                    {filteredTags.map((t: any) => (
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
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
