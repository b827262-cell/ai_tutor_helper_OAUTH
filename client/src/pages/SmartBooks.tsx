import { useState, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  BookOpen,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
  Send,
  Loader2,
  ShoppingCart,
  CheckCircle,
  MessageSquare,
  BookMarked,
  RefreshCw,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Streamdown } from "streamdown";

// ===== 書本列表頁 =====
function BookList({ onSelectBook }: { onSelectBook: (book: any) => void }) {
  const { data: books, isLoading } = trpc.smartBookStudent.listPublic.useQuery();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BookOpen className="w-7 h-7 text-blue-600" />
          智能書本
        </h1>
        <p className="text-gray-500 text-sm mt-1">選擇書本，開始 AI 引導式學習</p>
      </div>

      {books?.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <BookOpen className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="text-lg">目前沒有可用的書本</p>
          <p className="text-sm mt-1">請稍後再來查看</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {books?.map(book => (
            <div
              key={book.id}
              className="bg-white border rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-all cursor-pointer group"
              onClick={() => onSelectBook(book)}
            >
              {/* 封面 */}
              <div className="h-48 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center relative overflow-hidden">
                {book.coverImageUrl ? (
                  <img
                    src={book.coverImageUrl}
                    alt={book.title}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <BookOpen className="w-20 h-20 text-blue-200 group-hover:text-blue-300 transition-colors" />
                )}
                {book.requireVerification && !book.isVerified && (
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                    <div className="bg-white/90 rounded-full p-3">
                      <Lock className="w-6 h-6 text-gray-600" />
                    </div>
                  </div>
                )}
                {book.isVerified && (
                  <div className="absolute top-2 right-2">
                    <div className="bg-green-500 rounded-full p-1">
                      <CheckCircle className="w-4 h-4 text-white" />
                    </div>
                  </div>
                )}
              </div>

              {/* 書本資訊 */}
              <div className="p-4">
                <h3 className="font-semibold text-sm line-clamp-2 mb-1 group-hover:text-blue-600 transition-colors">
                  {book.title}
                </h3>
                {book.author && (
                  <p className="text-xs text-gray-500 mb-2">{book.author}</p>
                )}
                <div className="flex items-center justify-between text-xs text-gray-400">
                  <span>{book.totalPages || "?"} 頁</span>
                  {book.requireVerification ? (
                    book.isVerified ? (
                      <span className="text-green-600 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />已驗證
                      </span>
                    ) : (
                      <span className="text-orange-500 flex items-center gap-1">
                        <Lock className="w-3 h-3" />需購書驗證
                      </span>
                    )
                  ) : (
                    <span className="text-blue-500 flex items-center gap-1">
                      <Unlock className="w-3 h-3" />免費閱讀
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ===== 購書驗證關卡 =====
function PurchaseVerification({
  book,
  onVerified,
  onBack,
}: {
  book: any;
  onVerified: () => void;
  onBack: () => void;
}) {
  const [step, setStep] = useState<"intro" | "quiz" | "success">("intro");
  const [answer, setAnswer] = useState("");
  const [quizData, setQuizData] = useState<{ question: string; hint: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const getQuiz = trpc.smartBookStudent.getVerificationQuiz.useMutation({
    onSuccess: (data) => {
      setQuizData(data);
      setStep("quiz");
    },
    onError: (err) => {
      toast.error("無法取得驗證題目：" + err.message);
    },
  });

  const submitAnswer = trpc.smartBookStudent.submitVerification.useMutation({
    onSuccess: (data) => {
      if (data.passed) {
        setStep("success");
        setTimeout(onVerified, 1500);
      } else {
        setError("答案不正確，請再試一次。提示：" + (data.hint || "請仔細翻閱書本"));
        setAnswer("");
      }
    },
    onError: (err) => {
      setError(err.message);
    },
  });

  const showPurchaseLink = book.verificationMode === "purchase_link" || book.verificationMode === "both";
  const showAiQuiz = book.verificationMode === "ai_quiz" || book.verificationMode === "both";

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-lg max-w-md w-full overflow-hidden">
        {/* 書本封面 */}
        <div className="h-32 bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center relative">
          {book.coverImageUrl ? (
            <img src={book.coverImageUrl} alt={book.title} className="h-full w-full object-cover opacity-50" />
          ) : null}
          <div className="absolute inset-0 flex items-center justify-center">
            <BookOpen className="w-12 h-12 text-white opacity-80" />
          </div>
        </div>

        <div className="p-6">
          <h2 className="font-bold text-lg mb-1">{book.title}</h2>
          {book.author && <p className="text-sm text-gray-500 mb-4">{book.author}</p>}

          {step === "intro" && (
            <div className="space-y-4">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
                <div className="flex items-start gap-3">
                  <Lock className="w-5 h-5 text-orange-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium text-sm text-orange-800">此書本需要購書驗證</p>
                    <p className="text-xs text-orange-600 mt-1">
                      為了確認您已購買此書，請完成以下驗證步驟。
                    </p>
                  </div>
                </div>
              </div>

              {showPurchaseLink && book.purchaseUrl && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">尚未購書？</p>
                  <a
                    href={book.purchaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    前往購書
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {showAiQuiz && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">
                    {showPurchaseLink ? "已購書？進行驗證：" : "請完成驗證："}
                  </p>
                  <Button
                    className="w-full"
                    onClick={() => getQuiz.mutate({ bookId: book.id })}
                    disabled={getQuiz.isPending}
                  >
                    {getQuiz.isPending ? (
                      <><Loader2 className="w-4 h-4 animate-spin mr-2" />準備驗證題目...</>
                    ) : (
                      <><CheckCircle className="w-4 h-4 mr-2" />開始購書驗證</>
                    )}
                  </Button>
                </div>
              )}

              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
            </div>
          )}

          {step === "quiz" && quizData && (
            <div className="space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                <p className="text-xs text-blue-600 font-medium mb-2">📖 請翻開您的書本回答以下問題：</p>
                <p className="text-sm font-medium text-gray-800">{quizData.question}</p>
                {quizData.hint && (
                  <p className="text-xs text-gray-500 mt-2">提示：{quizData.hint}</p>
                )}
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-red-600">{error}</p>
                </div>
              )}

              <div>
                <Input
                  value={answer}
                  onChange={e => setAnswer(e.target.value)}
                  placeholder="請輸入您的答案..."
                  className="text-sm"
                  onKeyDown={e => {
                    if (e.key === "Enter" && answer.trim()) {
                      submitAnswer.mutate({ bookId: book.id, answer: answer.trim() });
                    }
                  }}
                />
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 text-sm"
                  onClick={() => {
                    setStep("intro");
                    setError("");
                    setAnswer("");
                  }}
                >
                  換一題
                </Button>
                <Button
                  className="flex-1 text-sm"
                  onClick={() => submitAnswer.mutate({ bookId: book.id, answer: answer.trim() })}
                  disabled={!answer.trim() || submitAnswer.isPending}
                >
                  {submitAnswer.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : "提交答案"}
                </Button>
              </div>
            </div>
          )}

          {step === "success" && (
            <div className="text-center py-4 space-y-3">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-10 h-10 text-green-500" />
              </div>
              <p className="font-bold text-lg text-green-700">驗證成功！</p>
              <p className="text-sm text-gray-500">正在進入書本...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== 章節學習頁面（引導式 AI 對話） =====
function ChapterLearning({
  book,
  chapter,
  onBack,
}: {
  book: any;
  chapter: any;
  onBack: () => void;
}) {
  const [messages, setMessages] = useState<Array<{
    role: "user" | "assistant";
    content: string;
    isStreaming?: boolean;
  }>>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionId] = useState(() => `${book.id}-${chapter.id}-${Date.now()}`);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const chat = trpc.smartBookStudent.chat.useMutation({
    onSuccess: (data) => {
      setMessages(prev => {
        const newMsgs = [...prev];
        // 移除最後一個 streaming 訊息
        const lastIdx = newMsgs.findLastIndex(m => m.isStreaming);
        if (lastIdx >= 0) newMsgs.splice(lastIdx, 1);
        newMsgs.push({ role: "assistant", content: data.response });
        return newMsgs;
      });
      setLoading(false);
    },
    onError: (err) => {
      setMessages(prev => {
        const newMsgs = [...prev];
        const lastIdx = newMsgs.findLastIndex(m => m.isStreaming);
        if (lastIdx >= 0) newMsgs.splice(lastIdx, 1);
        return newMsgs;
      });
      toast({ title: "發生錯誤", description: err.message, variant: "destructive" });
      setLoading(false);
    },
  });

  // 初始化：AI 主動開場
  useEffect(() => {
    if (messages.length === 0) {
      setLoading(true);
      setMessages([{ role: "assistant", content: "", isStreaming: true }]);
      chat.mutate({
        bookId: book.id,
        chapterId: chapter.id,
        sessionId,
        message: "__INIT__",
        history: [],
      });
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = (msg?: string) => {
    const text = msg || input.trim();
    if (!text || loading) return;
    setInput("");
    setLoading(true);

    const userMsg = { role: "user" as const, content: text };
    const history = messages.filter(m => !m.isStreaming).map(m => ({
      role: m.role,
      content: m.content,
    }));

    setMessages(prev => [
      ...prev.filter(m => !m.isStreaming),
      userMsg,
      { role: "assistant", content: "", isStreaming: true },
    ]);

    chat.mutate({
      bookId: book.id,
      chapterId: chapter.id,
      sessionId,
      message: text,
      history,
    });
  };

  // 快速回覆按鈕
  const quickReplies = [
    "我不太懂，請再解釋一次",
    "請舉個例子",
    "這個概念有哪些重點？",
    "繼續下一個主題",
  ];

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* 頂部標題 */}
      <div className="bg-white border-b px-4 py-3 flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-500 truncate">{book.title}</p>
          <h2 className="font-semibold text-sm truncate">{chapter.title}</h2>
        </div>
        <div className="text-xs text-gray-400">
          第 {chapter.startPage}–{chapter.endPage} 頁
        </div>
      </div>

      {/* 對話區 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mr-2 mt-1">
                <BookOpen className="w-4 h-4 text-white" />
              </div>
            )}
            <div
              className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                msg.role === "user"
                  ? "bg-blue-600 text-white rounded-br-sm"
                  : "bg-white border shadow-sm rounded-bl-sm text-gray-800"
              }`}
            >
              {msg.isStreaming ? (
                <div className="flex items-center gap-2 text-gray-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>思考中...</span>
                </div>
              ) : msg.role === "assistant" ? (
                <div className="prose prose-sm max-w-none">
                  <Streamdown content={msg.content} />
                </div>
              ) : (
                msg.content
              )}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* 快速回覆 */}
      {!loading && messages.length > 0 && (
        <div className="px-4 pb-2 flex gap-2 overflow-x-auto">
          {quickReplies.map(reply => (
            <button
              key={reply}
              className="shrink-0 text-xs bg-white border rounded-full px-3 py-1.5 text-gray-600 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-600 transition-colors"
              onClick={() => sendMessage(reply)}
            >
              {reply}
            </button>
          ))}
        </div>
      )}

      {/* 輸入框 */}
      <div className="bg-white border-t p-3">
        <div className="flex gap-2 items-end">
          <Input
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="輸入問題，或點擊上方快速回覆..."
            className="text-sm"
            disabled={loading}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
          />
          <Button
            size="icon"
            onClick={() => sendMessage()}
            disabled={!input.trim() || loading}
            className="shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ===== 書本詳情頁（章節列表） =====
function BookDetail({
  book,
  onBack,
  onSelectChapter,
}: {
  book: any;
  onBack: () => void;
  onSelectChapter: (chapter: any) => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getBookDetail.useQuery({ id: book.id });

  return (
    <div className="min-h-screen bg-gray-50">
      {/* 書本封面橫幅 */}
      <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white">
        <div className="max-w-3xl mx-auto px-4 py-8">
          <Button variant="ghost" className="text-white/80 hover:text-white mb-4 -ml-2" onClick={onBack}>
            <ChevronLeft className="w-4 h-4 mr-1" />
            返回書單
          </Button>
          <div className="flex gap-6 items-start">
            <div className="w-24 h-32 bg-white/20 rounded-lg flex items-center justify-center shrink-0">
              {book.coverImageUrl ? (
                <img src={book.coverImageUrl} alt={book.title} className="w-full h-full object-cover rounded-lg" />
              ) : (
                <BookOpen className="w-10 h-10 text-white/60" />
              )}
            </div>
            <div>
              <h1 className="text-xl font-bold mb-1">{book.title}</h1>
              {book.author && <p className="text-white/70 text-sm mb-2">{book.author}</p>}
              {book.description && <p className="text-white/80 text-sm line-clamp-3">{book.description}</p>}
              <p className="text-white/60 text-xs mt-2">{book.totalPages} 頁</p>
            </div>
          </div>
        </div>
      </div>

      {/* 章節列表 */}
      <div className="max-w-3xl mx-auto px-4 py-6">
        <h2 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
          <BookMarked className="w-5 h-5 text-blue-600" />
          章節目錄
        </h2>

        {isLoading ? (
          <div className="flex items-center justify-center h-40">
            <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
          </div>
        ) : data?.chapters?.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p>此書本尚未設定章節</p>
          </div>
        ) : (
          <div className="space-y-2">
            {data?.chapters?.map((chapter, idx) => (
              <button
                key={chapter.id}
                className="w-full bg-white border rounded-xl p-4 text-left hover:border-blue-400 hover:shadow-sm transition-all group"
                onClick={() => onSelectChapter(chapter)}
              >
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center shrink-0 group-hover:bg-blue-100 transition-colors">
                    <span className="text-blue-600 font-bold text-sm">{chapter.chapterNumber}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm group-hover:text-blue-600 transition-colors">{chapter.title}</p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      第 {chapter.startPage}–{chapter.endPage} 頁（{chapter.endPage - chapter.startPage + 1} 頁）
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MessageSquare className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ===== 主元件 =====
export default function SmartBooks() {
  const { user } = useAuth();
  const utils = trpc.useUtils();

  const [view, setView] = useState<"list" | "verify" | "detail" | "chapter">("list");
  const [selectedBook, setSelectedBook] = useState<any>(null);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);

  const handleSelectBook = (book: any) => {
    setSelectedBook(book);
    if (book.requireVerification && !book.isVerified) {
      setView("verify");
    } else {
      setView("detail");
    }
  };

  const handleVerified = () => {
    // 刷新書本列表（更新驗證狀態）
    utils.smartBookStudent.listPublic.invalidate();
    setView("detail");
  };

  if (view === "verify" && selectedBook) {
    return (
      <PurchaseVerification
        book={selectedBook}
        onVerified={handleVerified}
        onBack={() => setView("list")}
      />
    );
  }

  if (view === "chapter" && selectedBook && selectedChapter) {
    return (
      <ChapterLearning
        book={selectedBook}
        chapter={selectedChapter}
        onBack={() => setView("detail")}
      />
    );
  }

  if (view === "detail" && selectedBook) {
    return (
      <BookDetail
        book={selectedBook}
        onBack={() => setView("list")}
        onSelectChapter={(chapter) => {
          setSelectedChapter(chapter);
          setView("chapter");
        }}
      />
    );
  }

  return <BookList onSelectBook={handleSelectBook} />;
}
