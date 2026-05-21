import React, { useState, useRef, useEffect, useCallback } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft, Send, Loader2, BookOpen, FileText, User, Bot,
  Camera, ImagePlus, X, Clipboard, PanelLeftOpen, PanelLeftClose,
  Search, FolderPlus, Folder, FolderOpen, Tag, Plus, Trash2,
  Pencil, Check, ChevronRight, MessageSquare, Scan,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";
import ImageEditorModal from "@/components/ImageEditorModal";

interface Source {
  bookId: number;
  bookTitle: string;
  page: number;
  snippet: string;
  type: "book" | "exam" | "chapter" | "unitqa" | "chapterqa";
  // 精選考題完整資料
  questionText?: string;
  options?: Array<{ label: string; text: string; isCorrect?: boolean }>;
  correctAnswer?: string;
  explanation?: string;
  // 精選簡答完整資料
  answer?: string;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  imageUrls?: string[];
  sources?: Source[];
  createdAt?: number;
}

// 可展開的題目卡片
function ExpandableSourceCard({ source }: { source: Source }) {
  const [expanded, setExpanded] = React.useState(false);
  const [selectedAnswer, setSelectedAnswer] = React.useState<string | null>(null);
  const [showAnswer, setShowAnswer] = React.useState(false);

  const isExpandable = source.type === "unitqa" || source.type === "chapterqa";

  if (!isExpandable) return <SourceBadge source={source} />;

  const badgeColor = source.type === "unitqa"
    ? "bg-orange-100 text-orange-700 border-orange-200 hover:bg-orange-200"
    : "bg-purple-100 text-purple-700 border-purple-200 hover:bg-purple-200";
  const badgeLabel = source.type === "unitqa" ? "精選考題" : "精選簡答";
  const BadgeIcon = source.type === "unitqa" ? FileText : MessageSquare;

  return (
    <div className="inline-block">
      <button
        onClick={() => { setExpanded(!expanded); setSelectedAnswer(null); setShowAnswer(false); }}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border cursor-pointer transition-colors ${badgeColor}`}
      >
        <BadgeIcon className="w-3 h-3" />
        {badgeLabel}
        <ChevronRight className={`w-3 h-3 transition-transform ${expanded ? "rotate-90" : ""}`} />
      </button>
      {expanded && (
        <div className="mt-2 p-3 rounded-xl border border-border bg-card shadow-sm text-sm w-full max-w-lg">
          {source.type === "unitqa" && source.questionText && (
            <>
              <p className="font-medium text-foreground mb-3 leading-relaxed">{source.questionText}</p>
              {source.options && source.options.length > 0 && (
                <div className="space-y-1.5 mb-3">
                  {source.options.map((opt) => {
                    const isSelected = selectedAnswer === opt.label;
                    const isCorrect = opt.label === source.correctAnswer;
                    let btnClass = "w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ";
                    if (showAnswer) {
                      btnClass += isCorrect ? "bg-green-50 border-green-400 text-green-800 font-medium" :
                        isSelected ? "bg-red-50 border-red-300 text-red-700" :
                        "bg-muted border-border text-muted-foreground";
                    } else {
                      btnClass += isSelected ? "bg-primary/10 border-primary text-primary" : "bg-muted border-border hover:bg-accent";
                    }
                    return (
                      <button key={opt.label} className={btnClass}
                        onClick={() => { if (!showAnswer) setSelectedAnswer(opt.label); }}
                        disabled={showAnswer}
                      >
                        <span className="font-semibold mr-2">{opt.label}.</span>{opt.text}
                        {showAnswer && isCorrect && <span className="ml-2 text-green-600">✔</span>}
                        {showAnswer && isSelected && !isCorrect && <span className="ml-2 text-red-500">✖</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex gap-2">
                {!showAnswer && selectedAnswer && (
                  <button onClick={() => setShowAnswer(true)}
                    className="px-3 py-1.5 bg-primary text-primary-foreground rounded-lg text-xs font-medium hover:bg-primary/90">
                    確認答案
                  </button>
                )}
                {showAnswer && source.explanation && (
                  <div className="w-full p-2 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
                    <span className="font-semibold">💡 解析：</span>{source.explanation}
                  </div>
                )}
              </div>
              {source.page > 0 && (
                <p className="mt-2 text-xs text-muted-foreground">📖 參考頁碼：第 {source.page} 頁</p>
              )}
            </>
          )}
          {source.type === "chapterqa" && source.questionText && (
            <>
              <p className="font-medium text-foreground mb-2">❓ {source.questionText}</p>
              {source.answer && (
                <div className="p-2 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-800">
                  <span className="font-semibold">💡 答：</span>{source.answer}
                </div>
              )}
            </>
          )}
          <button onClick={() => setExpanded(false)}
            className="mt-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
            <ChevronRight className="w-3 h-3 rotate-90" />收起
          </button>
        </div>
      )}
    </div>
  );
}

function SourceBadge({ source }: { source: Source }) {
  if (source.type === "exam") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-medium border border-amber-200">
        <FileText className="w-3 h-3" />
        {source.bookTitle}
      </span>
    );
  }
  if (source.type === "chapter") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-xs font-medium border border-green-200">
        <BookOpen className="w-3 h-3" />
        {source.bookTitle}
      </span>
    );
  }
  if (source.type === "chapterqa") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-xs font-medium border border-purple-200">
        <MessageSquare className="w-3 h-3" />
        精選簡答
      </span>
    );
  }
  if (source.type === "unitqa") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-medium border border-orange-200">
        <FileText className="w-3 h-3" />
        精選考題
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-medium border border-blue-200">
      <BookOpen className="w-3 h-3" />
      {source.bookTitle} 第 {source.page} 頁
    </span>
  );
}

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${isUser ? "bg-primary text-primary-foreground" : "bg-muted border border-border"}`}>
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4 text-primary" />}
      </div>
      <div className={`flex flex-col gap-2 max-w-[80%] ${isUser ? "items-end" : "items-start"}`}>
        {isUser && message.imageUrls && message.imageUrls.length > 0 && (
          <div className="flex gap-2 flex-wrap justify-end">
            {message.imageUrls.map((url, i) => (
              <img key={i} src={url} alt={`附圖 ${i + 1}`} className="w-32 h-32 object-cover rounded-xl border border-border" />
            ))}
          </div>
        )}
        <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${isUser ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-card border border-border rounded-tl-sm"}`}>
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose prose-sm max-w-none dark:prose-invert">
              <Streamdown>{message.content}</Streamdown>
            </div>
          )}
        </div>
        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1">
            <span className="text-xs text-muted-foreground">參考來源：</span>
            {message.sources.map((source, i) => <ExpandableSourceCard key={i} source={source} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 左側歷史抽屜 ────────────────────────────────────────────────────────────
function HistorySidebar({
  bookId,
  currentSessionId,
  onSelectSession,
  onNewChat,
  isOpen,
  onClose,
}: {
  bookId: number;
  currentSessionId?: number;
  onSelectSession: (sessionId: number) => void;
  onNewChat: () => void;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<number | null | undefined>(undefined);
  const [editingFolderId, setEditingFolderId] = useState<number | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const utils = trpc.useUtils();

  const { data: sessions = [], isLoading: sessionsLoading } = trpc.tutorChat.getSessions.useQuery(
    { bookId, keyword: keyword || undefined, folderId: selectedFolderId },
    { enabled: isOpen }
  );
  const { data: folders = [] } = trpc.tutorChat.getFolders.useQuery(undefined, { enabled: isOpen });

  const createFolderMutation = trpc.tutorChat.createFolder.useMutation({
    onSuccess: () => { utils.tutorChat.getFolders.invalidate(); setNewFolderName(""); setShowNewFolder(false); },
  });
  const updateFolderMutation = trpc.tutorChat.updateFolder.useMutation({
    onSuccess: () => { utils.tutorChat.getFolders.invalidate(); setEditingFolderId(null); },
  });
  const deleteFolderMutation = trpc.tutorChat.deleteFolder.useMutation({
    onSuccess: () => { utils.tutorChat.getFolders.invalidate(); utils.tutorChat.getSessions.invalidate(); },
  });
  const deleteSessionMutation = trpc.tutorChat.deleteSession.useMutation({
    onSuccess: () => utils.tutorChat.getSessions.invalidate(),
  });
  const moveToFolderMutation = trpc.tutorChat.moveToFolder.useMutation({
    onSuccess: () => utils.tutorChat.getSessions.invalidate(),
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-30 flex">
      {/* 遮罩 */}
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      {/* 側欄 */}
      <div className="relative z-10 w-72 bg-background border-r border-border flex flex-col h-full shadow-xl">
        {/* 頂部 */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="font-semibold text-sm">對話歷史</span>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" className="h-8 px-2 text-xs gap-1" onClick={onNewChat}>
              <Plus className="w-3.5 h-3.5" /> 新對話
            </Button>
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onClose}>
              <PanelLeftClose className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* 搜尋 */}
        <div className="px-3 py-2 border-b border-border">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              className="pl-8 h-8 text-xs"
              placeholder="搜尋對話..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
        </div>

        {/* 資料夾列表 */}
        <div className="px-3 py-2 border-b border-border">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs text-muted-foreground font-medium">資料夾</span>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setShowNewFolder(true)} title="新增資料夾">
              <FolderPlus className="w-3.5 h-3.5" />
            </Button>
          </div>
          {showNewFolder && (
            <div className="flex gap-1 mb-1.5">
              <Input
                className="h-7 text-xs flex-1"
                placeholder="資料夾名稱"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && newFolderName.trim()) createFolderMutation.mutate({ name: newFolderName.trim() }); if (e.key === "Escape") setShowNewFolder(false); }}
                autoFocus
              />
              <Button size="icon" variant="ghost" className="h-7 w-7 flex-shrink-0" onClick={() => { if (newFolderName.trim()) createFolderMutation.mutate({ name: newFolderName.trim() }); }}>
                <Check className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
          {/* 全部 */}
          <button
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${selectedFolderId === undefined ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-muted-foreground"}`}
            onClick={() => setSelectedFolderId(undefined)}
          >
            <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" /> 全部對話
          </button>
          {/* 未分類 */}
          <button
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${selectedFolderId === null ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-muted-foreground"}`}
            onClick={() => setSelectedFolderId(null)}
          >
            <Folder className="w-3.5 h-3.5 flex-shrink-0" /> 未分類
          </button>
          {folders.map((f) => (
            <div key={f.id} className="group flex items-center gap-1">
              {editingFolderId === f.id ? (
                <div className="flex gap-1 flex-1 py-0.5">
                  <Input
                    className="h-6 text-xs flex-1"
                    value={editingFolderName}
                    onChange={(e) => setEditingFolderName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") updateFolderMutation.mutate({ id: f.id, name: editingFolderName }); if (e.key === "Escape") setEditingFolderId(null); }}
                    autoFocus
                  />
                  <Button size="icon" variant="ghost" className="h-6 w-6 flex-shrink-0" onClick={() => updateFolderMutation.mutate({ id: f.id, name: editingFolderName })}>
                    <Check className="w-3 h-3" />
                  </Button>
                </div>
              ) : (
                <button
                  className={`flex-1 flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${selectedFolderId === f.id ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted text-muted-foreground"}`}
                  onClick={() => setSelectedFolderId(f.id)}
                >
                  {selectedFolderId === f.id ? <FolderOpen className="w-3.5 h-3.5 flex-shrink-0" /> : <Folder className="w-3.5 h-3.5 flex-shrink-0" />}
                  <span className="truncate">{f.name}</span>
                </button>
              )}
              <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditingFolderId(f.id); setEditingFolderName(f.name); }}>
                  <Pencil className="w-3 h-3" />
                </Button>
                <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={() => { if (confirm(`刪除資料夾「${f.name}」？`)) deleteFolderMutation.mutate({ id: f.id }); }}>
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        {/* 對話列表 */}
        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          {sessionsLoading ? (
            <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">沒有對話記錄</p>
          ) : (
            sessions.map((s) => (
              <div key={s.id} className="group relative">
                <button
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors ${currentSessionId === s.id ? "bg-primary/10 text-primary" : "hover:bg-muted text-foreground"}`}
                  onClick={() => { onSelectSession(s.id); onClose(); }}
                >
                  <p className="font-medium truncate">{s.title ?? "新對話"}</p>
                  <p className="text-muted-foreground mt-0.5">{new Date(s.createdAt).toLocaleDateString("zh-TW")}</p>
                </button>
                {/* 快速移動到資料夾 */}
                {folders.length > 0 && (
                  <div className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-0.5">
                    <select
                      className="text-[10px] border border-border rounded px-1 py-0.5 bg-background cursor-pointer"
                      value={s.folderId ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        moveToFolderMutation.mutate({ sessionId: s.id, folderId: val === "" ? null : parseInt(val) });
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <option value="">未分類</option>
                      {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6 text-destructive"
                      onClick={(e) => { e.stopPropagation(); if (confirm("刪除此對話？")) deleteSessionMutation.mutate({ sessionId: s.id }); }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ─── OCR 確認對話框 ────────────────────────────────────────────────────────────
function OcrConfirmDialog({
  imageBase64,
  bookTitle,
  onConfirm,
  onCancel,
}: {
  imageBase64: string;
  bookTitle: string;
  onConfirm: (text: string) => void;
  onCancel: () => void;
}) {
  const [ocrText, setOcrText] = useState("");
  const [isOcring, setIsOcring] = useState(true);

  const ocrMutation = trpc.tutorChat.ocrImage.useMutation({
    onSuccess: (data) => { setOcrText(data.text); setIsOcring(false); },
    onError: () => { setOcrText(""); setIsOcring(false); toast.error("OCR 辨識失敗，請手動輸入問題"); },
  });

  useEffect(() => {
    ocrMutation.mutate({ imageBase64, bookTitle });
  }, []);

  return (
    <div className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-background rounded-2xl shadow-2xl w-full max-w-lg flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <Scan className="w-5 h-5 text-primary" />
          <h3 className="font-semibold text-sm">確認圖片內容</h3>
          <span className="text-xs text-muted-foreground ml-auto">確認後送出給 AI</span>
        </div>
        {/* 圖片預覽 */}
        <img src={imageBase64} alt="上傳圖片" className="w-full max-h-48 object-contain rounded-xl border border-border bg-muted" />
        {/* OCR 文字 */}
        <div>
          <label className="text-xs text-muted-foreground mb-1.5 block">
            {isOcring ? "正在辨識圖片文字..." : "辨識結果（可修改後送出）"}
          </label>
          {isOcring ? (
            <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> 辨識中...
            </div>
          ) : (
            <Textarea
              className="text-sm min-h-[80px] resize-none"
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder="請輸入您的問題..."
              autoFocus
            />
          )}
        </div>
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" size="sm" onClick={onCancel}>取消</Button>
          <Button
            size="sm"
            disabled={isOcring || !ocrText.trim()}
            onClick={() => onConfirm(ocrText.trim())}
          >
            <Send className="w-3.5 h-3.5 mr-1.5" /> 送出問題
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── 主元件 ───────────────────────────────────────────────────────────────────
export default function TutorChat() {
  const { bookId } = useParams<{ bookId: string }>();
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<number | undefined>();
  const [isAsking, setIsAsking] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // 圖片相關
  const [pendingImages, setPendingImages] = useState<string[]>([]);
  const [editingImageSrc, setEditingImageSrc] = useState<string | null>(null);
  const [editingImageIndex, setEditingImageIndex] = useState<number>(-1);
  // OCR 確認
  const [ocrPendingImage, setOcrPendingImage] = useState<string | null>(null);
  // 側欄
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const bookIdNum = parseInt(bookId ?? "0");

  const { data: book, isLoading: bookLoading } = trpc.tutorPublic.getBookDetail.useQuery(
    { bookId: bookIdNum },
    { enabled: !!bookIdNum && !!user }
  );

  const utils = trpc.useUtils();

  const askMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setSessionId(data.sessionId);
      setMessages((prev) => [...prev, { role: "assistant", content: data.answer, sources: data.sources, createdAt: Date.now() }]);
      setIsAsking(false);
      utils.tutorChat.getSessions.invalidate();
    },
    onError: (error) => {
      toast.error("提問失敗：" + error.message);
      setIsAsking(false);
    },
  });

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 貼上圖片（Ctrl+V）
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            readFileAsBase64(file, (base64) => openEditor(base64, -1));
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [pendingImages]);

  const readFileAsBase64 = (file: File, cb: (base64: string) => void) => {
    const reader = new FileReader();
    reader.onload = (e) => { if (e.target?.result) cb(e.target.result as string); };
    reader.readAsDataURL(file);
  };

  const openEditor = (src: string, index: number) => {
    setEditingImageSrc(src);
    setEditingImageIndex(index);
  };

  // 圖片編輯完成 → 開啟 OCR 確認（新圖片才 OCR，替換現有圖片直接更新）
  const handleEditorConfirm = (editedBase64: string) => {
    setEditingImageSrc(null);
    setEditingImageIndex(-1);
    if (editingImageIndex === -1) {
      // 新圖片：先 OCR 確認
      if (pendingImages.length >= 2) {
        toast.error("最多只能附上 2 張圖片");
        return;
      }
      setOcrPendingImage(editedBase64);
    } else {
      // 替換現有圖片：直接更新
      setPendingImages((prev) => {
        const next = [...prev];
        next[editingImageIndex] = editedBase64;
        return next;
      });
    }
  };

  // OCR 確認完成 → 加入圖片並填入問題文字
  const handleOcrConfirm = (text: string) => {
    if (ocrPendingImage) {
      setPendingImages((prev) => [...prev, ocrPendingImage]);
      setOcrPendingImage(null);
    }
    setInput((prev) => prev ? prev + "\n" + text : text);
    textareaRef.current?.focus();
  };

  const handleEditorCancel = () => {
    setEditingImageSrc(null);
    setEditingImageIndex(-1);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (pendingImages.length >= 2) { toast.error("最多只能附上 2 張圖片"); return; }
    readFileAsBase64(files[0], (base64) => openEditor(base64, -1));
    e.target.value = "";
  };

  const removeImage = (index: number) => setPendingImages((prev) => prev.filter((_, i) => i !== index));

  const handleSend = () => {
    const q = input.trim();
    if ((!q && pendingImages.length === 0) || isAsking) return;
    const displayContent = q || "（圖片提問）";
    setMessages((prev) => [...prev, { role: "user", content: displayContent, imageUrls: pendingImages.length > 0 ? [...pendingImages] : undefined, createdAt: Date.now() }]);
    setInput("");
    setIsAsking(true);
    const history = messages.filter((m) => m.content !== "__loading__").slice(-6).map((m) => ({ role: m.role, content: m.content }));
    askMutation.mutate({ bookId: bookIdNum, question: displayContent, sessionId, imageUrls: pendingImages.length > 0 ? [...pendingImages] : undefined, history });
    setPendingImages([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const handleSelectSession = (sid: number) => {
    setSessionId(sid);
    setMessages([]);
    toast.info("已切換對話，繼續提問即可延續此對話");
  };

  const handleNewChat = () => {
    setSessionId(undefined);
    setMessages([]);
    setPendingImages([]);
    setInput("");
  };

  const quickQuestions = [
    "這本書的重點章節有哪些？",
    "請整理這本書的核心概念",
    "歷年考試常考哪些主題？",
    "請推薦學習這本書的順序",
  ];

  if (bookLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* 圖片編輯器 Modal */}
      {editingImageSrc && (
        <ImageEditorModal src={editingImageSrc} onConfirm={handleEditorConfirm} onCancel={handleEditorCancel} />
      )}

      {/* OCR 確認對話框 */}
      {ocrPendingImage && (
        <OcrConfirmDialog
          imageBase64={ocrPendingImage}
          bookTitle={book?.title ?? ""}
          onConfirm={handleOcrConfirm}
          onCancel={() => setOcrPendingImage(null)}
        />
      )}

      {/* 左側歷史抽屜 */}
      <HistorySidebar
        bookId={bookIdNum}
        currentSessionId={sessionId}
        onSelectSession={handleSelectSession}
        onNewChat={handleNewChat}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      {/* 隱藏 file inputs */}
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />

      {/* 頂部導覽列 */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center gap-3">
          {/* 歷史側欄按鈕 */}
          <Button variant="ghost" size="icon" className="flex-shrink-0" onClick={() => setSidebarOpen(true)} title="對話歷史">
            <PanelLeftOpen className="w-5 h-5" />
          </Button>
          <Button variant="ghost" size="icon" className="flex-shrink-0" onClick={() => navigate("/tutor")}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          {book?.coverImageUrl ? (
            <img src={book.coverImageUrl} alt={book.title ?? ""} className="w-8 h-10 object-cover rounded flex-shrink-0" />
          ) : (
            <div className="w-8 h-10 rounded bg-primary/10 flex items-center justify-center flex-shrink-0">
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-sm truncate">{book?.title ?? "AI 助教"}</h1>
            {book?.author && <p className="text-xs text-muted-foreground truncate">{book.author}</p>}
          </div>
          {book?.examType && <Badge variant="secondary" className="flex-shrink-0 text-xs">{book.examType}</Badge>}
          {/* 新對話按鈕 */}
          <Button variant="ghost" size="sm" className="flex-shrink-0 text-xs gap-1" onClick={handleNewChat}>
            <Plus className="w-3.5 h-3.5" /> 新對話
          </Button>
        </div>
      </div>

      {/* 訊息區域 */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Bot className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">{book?.title ?? "AI 助教"}</h2>
              <p className="text-muted-foreground mb-8 max-w-md mx-auto">
                我會精準搜尋講義頁碼來回答您的問題，並對照歷年考古題，讓學習更有效率
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                {quickQuestions.map((q, i) => (
                  <button
                    key={i}
                    className="text-left px-4 py-3 rounded-xl border border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-sm text-muted-foreground hover:text-foreground"
                    onClick={() => { setInput(q); textareaRef.current?.focus(); }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, i) => <MessageBubble key={i} message={msg} />)
          )}

          {isAsking && (
            <div className="flex gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-muted border border-border flex items-center justify-center">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="bg-card border border-border rounded-2xl rounded-tl-sm px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>正在搜尋講義內容...</span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 輸入區域 */}
      <div className="sticky bottom-0 bg-background/95 backdrop-blur border-t border-border">
        <div className="max-w-4xl mx-auto px-4 py-3 space-y-2">
          {pendingImages.length > 0 && (
            <div className="flex gap-2 flex-wrap">
              {pendingImages.map((img, i) => (
                <div key={i} className="relative group">
                  <img
                    src={img}
                    alt={`圖片 ${i + 1}`}
                    className="w-16 h-16 object-cover rounded-lg border border-border cursor-pointer hover:opacity-80 transition-opacity"
                    onClick={() => openEditor(img, i)}
                  />
                  <button
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={() => removeImage(i)}
                  >
                    <X className="w-3 h-3" />
                  </button>
                  <div className="absolute bottom-0.5 left-0 right-0 text-center text-white text-[9px] opacity-0 group-hover:opacity-100 bg-black/50 rounded-b-lg py-0.5">
                    點擊編輯
                  </div>
                </div>
              ))}
              {pendingImages.length < 2 && (
                <div className="text-xs text-muted-foreground self-center">還可加 {2 - pendingImages.length} 張</div>
              )}
            </div>
          )}

          <div className="flex gap-2 items-end">
            <div className="flex gap-1 flex-shrink-0">
              <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="拍照" disabled={pendingImages.length >= 2} onClick={() => cameraInputRef.current?.click()}>
                <Camera className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="上傳圖片" disabled={pendingImages.length >= 2} onClick={() => fileInputRef.current?.click()}>
                <ImagePlus className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost" size="icon" className="h-11 w-9 rounded-xl text-muted-foreground hover:text-foreground" title="貼上圖片（Ctrl+V）" disabled={pendingImages.length >= 2}
                onClick={async () => {
                  try {
                    const items = await navigator.clipboard.read();
                    for (const item of items) {
                      for (const type of item.types) {
                        if (type.startsWith("image/")) {
                          const blob = await item.getType(type);
                          readFileAsBase64(new File([blob], "pasted.png", { type }), (base64) => openEditor(base64, -1));
                          return;
                        }
                      }
                    }
                    toast.info("剪貼簿中沒有圖片，請直接按 Ctrl+V 貼上");
                  } catch { toast.info("請直接按 Ctrl+V 貼上圖片"); }
                }}
              >
                <Clipboard className="w-4 h-4" />
              </Button>
            </div>

            <Textarea
              ref={textareaRef}
              className="flex-1 min-h-[44px] max-h-[200px] resize-none rounded-xl text-sm"
              placeholder={pendingImages.length > 0 ? "描述圖片中的問題，或直接送出讓 AI 分析..." : "輸入問題，或拍照上傳題目（Enter 送出，Shift+Enter 換行）"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <Button
              size="icon" className="flex-shrink-0 h-11 w-11 rounded-xl"
              disabled={(!input.trim() && pendingImages.length === 0) || isAsking}
              onClick={handleSend}
            >
              {isAsking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground text-center">AI 回答基於書本講義內容，僅供學習參考</p>
        </div>
      </div>
    </div>
  );
}
