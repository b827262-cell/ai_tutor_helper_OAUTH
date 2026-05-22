import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft, Search, Bookmark, Trash2, Pencil, Check, X,
  BookOpen, Calendar, FileText, NotebookPen,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";

// 台灣時間格式化（+8）
function formatTW(dateStr: string) {
  const d = new Date(dateStr + "Z"); // 假設 DB 存 UTC
  // 若 DB 存台灣時間則不加 Z
  return d.toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MyNotes() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [keyword, setKeyword] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [editingNote, setEditingNote] = useState(false);
  const utils = trpc.useUtils();

  const { data: notes = [], isLoading } = trpc.savedNotes.list.useQuery(
    { keyword: keyword || undefined, pageSize: 50 },
    { enabled: !!user }
  );

  const { data: selectedNote, isLoading: noteLoading } = trpc.savedNotes.get.useQuery(
    { id: selectedId! },
    { enabled: !!selectedId }
  );

  const updateMutation = trpc.savedNotes.update.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      utils.savedNotes.get.invalidate({ id: selectedId! });
      setEditingTitle(false);
      setEditingNote(false);
      toast.success("已儲存");
    },
  });

  const deleteMutation = trpc.savedNotes.delete.useMutation({
    onSuccess: () => {
      utils.savedNotes.list.invalidate();
      setSelectedId(null);
      toast.success("已刪除");
    },
  });

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">請先登入</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="border-b border-border bg-card px-4 py-3 flex items-center gap-3">
        <button onClick={() => navigate("/")} className="p-1.5 rounded-lg hover:bg-muted transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <NotebookPen className="w-5 h-5 text-primary" />
        <h1 className="font-semibold text-base">學習筆記本</h1>
        <Badge variant="secondary" className="ml-auto">{notes.length} 則筆記</Badge>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* 左側列表 */}
        <div className="w-full md:w-80 border-r border-border flex flex-col bg-card">
          {/* 搜尋 */}
          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") setKeyword(searchInput); }}
                placeholder="搜尋標題、問題、筆記..."
                className="pl-9 text-sm"
              />
              {keyword && (
                <button onClick={() => { setKeyword(""); setSearchInput(""); }} className="absolute right-2 top-1/2 -translate-y-1/2">
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              )}
            </div>
          </div>

          {/* 筆記列表 */}
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="p-4 text-center text-muted-foreground text-sm">載入中...</div>
            ) : notes.length === 0 ? (
              <div className="p-8 text-center">
                <Bookmark className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  {keyword ? "找不到符合的筆記" : "還沒有收藏的筆記"}
                </p>
                {!keyword && (
                  <p className="text-xs text-muted-foreground/60 mt-1">
                    在 AI 問答中點擊「收藏筆記」即可儲存
                  </p>
                )}
              </div>
            ) : (
              notes.map((note) => (
                <button
                  key={note.id}
                  onClick={() => setSelectedId(note.id)}
                  className={`w-full text-left px-4 py-3 border-b border-border hover:bg-muted/50 transition-colors ${selectedId === note.id ? "bg-primary/5 border-l-2 border-l-primary" : ""}`}
                >
                  <div className="flex items-start gap-2">
                    <Bookmark className={`w-4 h-4 mt-0.5 flex-shrink-0 ${selectedId === note.id ? "text-primary fill-primary/20" : "text-amber-500"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{note.title || "（無標題）"}</p>
                      {note.subjectName && (
                        <p className="text-xs text-primary/70 truncate">{note.subjectName}</p>
                      )}
                      {note.question && (
                        <p className="text-xs text-muted-foreground truncate mt-0.5">Q: {note.question}</p>
                      )}
                      <div className="flex items-center gap-1 mt-1">
                        <Calendar className="w-3 h-3 text-muted-foreground/60" />
                        <span className="text-xs text-muted-foreground/60">{formatTW(note.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* 右側詳情 */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {!selectedId ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <FileText className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground">選擇左側筆記查看內容</p>
              </div>
            </div>
          ) : noteLoading ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-muted-foreground text-sm">載入中...</div>
            </div>
          ) : selectedNote ? (
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* 標題列 */}
              <div className="flex items-start gap-3">
                <div className="flex-1">
                  {editingTitle ? (
                    <div className="flex gap-2">
                      <Input
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                        className="text-lg font-semibold"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") updateMutation.mutate({ id: selectedNote.id, title: titleInput });
                          if (e.key === "Escape") setEditingTitle(false);
                        }}
                      />
                      <Button size="sm" onClick={() => updateMutation.mutate({ id: selectedNote.id, title: titleInput })}>
                        <Check className="w-4 h-4" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingTitle(false)}>
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-semibold">{selectedNote.title || "（無標題）"}</h2>
                      <button
                        onClick={() => { setTitleInput(selectedNote.title || ""); setEditingTitle(true); }}
                        className="p-1 rounded hover:bg-muted text-muted-foreground"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-3 mt-1">
                    {selectedNote.subjectName && (
                      <Badge variant="secondary" className="text-xs">
                        <BookOpen className="w-3 h-3 mr-1" />
                        {selectedNote.subjectName}
                      </Badge>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatTW(selectedNote.createdAt)}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => {
                    if (confirm("確定要刪除這則筆記嗎？")) {
                      deleteMutation.mutate({ id: selectedNote.id });
                    }
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>

              {/* 原始問題 */}
              {selectedNote.question && (
                <div className="bg-primary/5 border border-primary/20 rounded-xl p-4">
                  <p className="text-xs font-medium text-primary mb-1">原始問題</p>
                  <p className="text-sm text-foreground">{selectedNote.question}</p>
                </div>
              )}

              {/* AI 回覆內容 */}
              <div className="bg-card border border-border rounded-xl p-4">
                <p className="text-xs font-medium text-muted-foreground mb-3 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" />
                  AI 回覆內容
                </p>
                <div className="prose prose-sm max-w-none dark:prose-invert">
                  <Streamdown>{selectedNote.content}</Streamdown>
                </div>
              </div>

              {/* 個人筆記 */}
              <div className="border border-border rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                    <NotebookPen className="w-3.5 h-3.5" />
                    我的筆記
                  </p>
                  {!editingNote && (
                    <button
                      onClick={() => { setNoteInput(selectedNote.note || ""); setEditingNote(true); }}
                      className="text-xs text-primary hover:underline flex items-center gap-1"
                    >
                      <Pencil className="w-3 h-3" />
                      {selectedNote.note ? "編輯" : "新增筆記"}
                    </button>
                  )}
                </div>
                {editingNote ? (
                  <div className="space-y-2">
                    <Textarea
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="在這裡寫下你的筆記、重點整理或心得..."
                      className="min-h-[120px] text-sm resize-none"
                      autoFocus
                    />
                    <div className="flex gap-2 justify-end">
                      <Button size="sm" variant="ghost" onClick={() => setEditingNote(false)}>取消</Button>
                      <Button
                        size="sm"
                        onClick={() => updateMutation.mutate({ id: selectedNote.id, note: noteInput })}
                        disabled={updateMutation.isPending}
                      >
                        {updateMutation.isPending ? "儲存中..." : "儲存"}
                      </Button>
                    </div>
                  </div>
                ) : selectedNote.note ? (
                  <p className="text-sm text-foreground whitespace-pre-wrap">{selectedNote.note}</p>
                ) : (
                  <p className="text-sm text-muted-foreground/60 italic">尚未新增筆記</p>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
