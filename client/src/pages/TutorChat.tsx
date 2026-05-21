import { useState, useRef, useEffect } from "react";
import { useParams, useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  Send,
  Loader2,
  BookOpen,
  FileText,
  User,
  Bot,
  ChevronDown,
} from "lucide-react";
import { Streamdown } from "streamdown";
import { toast } from "sonner";

interface Source {
  bookId: number;
  bookTitle: string;
  page: number;
  snippet: string;
  type: "book" | "exam";
}

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  createdAt?: number;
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
      {/* 頭像 */}
      <div
        className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
          isUser ? "bg-primary text-primary-foreground" : "bg-muted border border-border"
        }`}
      >
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4 text-primary" />}
      </div>
      {/* 訊息內容 */}
      <div className={`flex flex-col gap-2 max-w-[80%] ${isUser ? "items-end" : "items-start"}`}>
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
            isUser
              ? "bg-primary text-primary-foreground rounded-tr-sm"
              : "bg-card border border-border rounded-tl-sm"
          }`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose prose-sm max-w-none dark:prose-invert">
              <Streamdown>{message.content}</Streamdown>
            </div>
          )}
        </div>
        {/* 來源標籤 */}
        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1">
            <span className="text-xs text-muted-foreground">參考來源：</span>
            {message.sources.map((source, i) => (
              <SourceBadge key={i} source={source} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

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

  const bookIdNum = parseInt(bookId ?? "0");

  // 取得書本資訊
  const { data: book, isLoading: bookLoading } = trpc.tutorPublic.getBookDetail.useQuery(
    { bookId: bookIdNum },
    { enabled: !!bookIdNum && !!user }
  );

  // 精準搜尋 + AI 回答
  const askMutation = trpc.tutorChat.ask.useMutation({
    onSuccess: (data) => {
      setSessionId(data.sessionId);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer,
          sources: data.sources,
          createdAt: Date.now(),
        },
      ]);
      setIsAsking(false);
    },
    onError: (error) => {
      toast.error("提問失敗：" + error.message);
      setIsAsking(false);
      // 移除最後一個 loading 訊息
      setMessages((prev) => prev.filter((m) => m.content !== "__loading__"));
    },
  });

  // 自動捲動到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const q = input.trim();
    if (!q || isAsking) return;

    // 加入使用者訊息
    setMessages((prev) => [
      ...prev,
      { role: "user", content: q, createdAt: Date.now() },
    ]);
    setInput("");
    setIsAsking(true);

    askMutation.mutate({
      bookId: bookIdNum,
      question: q,
      sessionId,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // 快速提問建議
  const quickQuestions = [
    "這本書的重點章節有哪些？",
    "請整理這本書的核心概念",
    "歷年考試常考哪些主題？",
    "請推薦學習這本書的順序",
  ];

  if (bookLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* 頂部導覽列 */}
      <div className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="flex-shrink-0"
            onClick={() => navigate("/tutor")}
          >
            <ArrowLeft className="w-5 h-5" />
          </Button>
          {book?.coverImageUrl ? (
            <img
              src={book.coverImageUrl}
              alt={book.title ?? ""}
              className="w-8 h-10 object-cover rounded flex-shrink-0"
            />
          ) : (
            <div className="w-8 h-10 rounded bg-primary/10 flex items-center justify-center flex-shrink-0">
              <BookOpen className="w-4 h-4 text-primary" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-sm truncate">{book?.title ?? "AI 助教"}</h1>
            {book?.author && (
              <p className="text-xs text-muted-foreground truncate">{book.author}</p>
            )}
          </div>
          {book?.examType && (
            <Badge variant="secondary" className="flex-shrink-0 text-xs">
              {book.examType}
            </Badge>
          )}
        </div>
      </div>

      {/* 訊息區域 */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
          {messages.length === 0 ? (
            /* 歡迎畫面 */
            <div className="text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Bot className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">
                {book?.title ?? "AI 助教"}
              </h2>
              <p className="text-muted-foreground mb-8 max-w-md mx-auto">
                我會精準搜尋講義頁碼來回答您的問題，並對照歷年考古題，讓學習更有效率
              </p>
              {/* 快速提問 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg mx-auto">
                {quickQuestions.map((q, i) => (
                  <button
                    key={i}
                    className="text-left px-4 py-3 rounded-xl border border-border hover:border-primary/50 hover:bg-primary/5 transition-all text-sm text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setInput(q);
                      textareaRef.current?.focus();
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, i) => (
              <MessageBubble key={i} message={msg} />
            ))
          )}

          {/* AI 思考中 */}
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
        <div className="max-w-4xl mx-auto px-4 py-3">
          <div className="flex gap-2 items-end">
            <Textarea
              ref={textareaRef}
              className="flex-1 min-h-[44px] max-h-[200px] resize-none rounded-xl text-sm"
              placeholder="輸入問題，如：第幾回的內容是什麼？或：零信任架構的三大關鍵技術？（Enter 送出，Shift+Enter 換行）"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={1}
            />
            <Button
              size="icon"
              className="flex-shrink-0 h-11 w-11 rounded-xl"
              disabled={!input.trim() || isAsking}
              onClick={handleSend}
            >
              {isAsking ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground text-center mt-2">
            AI 回答基於書本講義內容，僅供學習參考
          </p>
        </div>
      </div>
    </div>
  );
}
