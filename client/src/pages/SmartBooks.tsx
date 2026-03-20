import React, { useState, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  BarChart3,
  FileText,
  X,
  Highlighter,
  GripVertical,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Streamdown } from "streamdown";

// ===== 頁碼預覽 Modal =====
function PagePreviewModal({
  bookId,
  page,
  onClose,
}: {
  bookId: number;
  page: number;
  onClose: () => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getPageContent.useQuery(
    { bookId, page },
    { enabled: !!bookId && !!page }
  );

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            第 {page} 頁內容
          </DialogTitle>
        </DialogHeader>
        <div className="mt-2">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : data?.text ? (
            <div className="bg-gray-50 rounded-lg p-4 max-h-80 overflow-y-auto">
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{data.text}</p>
            </div>
          ) : (
            <div className="text-center py-10 text-gray-400">
              <FileText className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">此頁面無文字內容（可能為圖片頁）</p>
            </div>
          )}
          <p className="text-xs text-gray-400 mt-3 text-right">
            來源：書本第 {page} 頁
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===== 學習進度儀表板 =====
function ProgressDashboard({
  bookId,
  onClose,
}: {
  bookId: number;
  onClose: () => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getProgress.useQuery({ bookId });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />
            學習進度儀表板
          </DialogTitle>
        </DialogHeader>
        <div className="mt-2 space-y-4">
          {isLoading ? (
            <div className="flex items-center justify-center h-40">
              <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
            </div>
          ) : data ? (
            <>
              {/* 整體進度 */}
              <div className="bg-blue-50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium text-blue-800">整體學習進度</span>
                  <span className="text-lg font-bold text-blue-600">{data.overallProgress}%</span>
                </div>
                <Progress value={data.overallProgress} className="h-3" />
                <p className="text-xs text-blue-600 mt-2">
                  已完成 {data.completedChapters} / {data.totalChapters} 個章節（完成度 ≥ 80%）
                </p>
              </div>

              {/* 各章節進度 */}
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {data.chapters.map((ch) => (
                  <div key={ch.id} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-700 truncate max-w-[70%]">
                        Ch.{ch.chapterNumber} {ch.title}
                      </span>
                      <span className="text-xs text-gray-500 shrink-0 ml-2">
                        {ch.progressPercent}%
                        {ch.progressPercent >= 80 && (
                          <CheckCircle className="w-3 h-3 text-green-500 inline ml-1" />
                        )}
                      </span>
                    </div>
                    <Progress
                      value={ch.progressPercent}
                      className="h-2"
                    />
                    {ch.lastPage && (
                      <p className="text-xs text-gray-400">上次讀到第 {ch.lastPage} 頁</p>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-10 text-gray-400">
              <BarChart3 className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">尚無學習記錄</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ===== 書本列表頁 =====
function BookList({ onSelectBook }: { onSelectBook: (book: any) => void }) {
  const { data: books, isLoading } = trpc.smartBookStudent.list.useQuery();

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
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState<number | null>(null);
  const [quizData, setQuizData] = useState<{ question: string; page: number; options: string[]; optionLabels: string[]; purchaseUrl?: string | null } | null>(null);
  const [error, setError] = useState("");

  const getQuiz = trpc.smartBookStudent.getVerificationQuestion.useMutation({
    onSuccess: (data) => {
      setVerificationId(data.verificationId);
      setQuizData({ question: data.question, page: data.page, options: data.options || [], optionLabels: data.optionLabels || ["A","B","C","D"], purchaseUrl: data.purchaseUrl });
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
        setError("答案不正確，請再試一次。" + (data.hint || ""));
        setSelectedOption(null);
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
                <p className="text-xs text-blue-600 font-medium mb-2">
                  📖 請翻開您的書本第 {quizData.page} 頁回答以下問題：
                </p>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">{quizData.question}</p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <p className="text-xs text-red-600">{error}</p>
                </div>
              )}

              {/* ABCD 選項按鈕 */}
              {quizData.options && quizData.options.length > 0 ? (
                <div className="space-y-2">
                  {quizData.options.map((opt, idx) => {
                    const label = quizData.optionLabels?.[idx] || String.fromCharCode(65 + idx);
                    const isSelected = selectedOption === opt;
                    return (
                      <button
                        key={idx}
                        onClick={() => setSelectedOption(opt)}
                        className={`w-full text-left px-4 py-3 rounded-lg border-2 text-sm transition-all ${
                          isSelected
                            ? "border-blue-500 bg-blue-50 text-blue-800 font-medium"
                            : "border-gray-200 bg-white text-gray-700 hover:border-blue-300 hover:bg-blue-50"
                        }`}
                      >
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mr-2 ${
                          isSelected ? "bg-blue-500 text-white" : "bg-gray-100 text-gray-600"
                        }`}>{label}</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <Input
                  value={selectedOption || ""}
                  onChange={e => setSelectedOption(e.target.value)}
                  placeholder="請輸入您的答案..."
                  className="text-sm"
                />
              )}

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 text-sm"
                  onClick={() => {
                    setError("");
                    setSelectedOption(null);
                    getQuiz.mutate({ bookId: book.id });
                  }}
                  disabled={getQuiz.isPending}
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  換一題
                </Button>
                <Button
                  className="flex-1 text-sm"
                  onClick={() => verificationId && selectedOption && submitAnswer.mutate({ verificationId, answer: selectedOption })}
                  disabled={!selectedOption || submitAnswer.isPending || !verificationId}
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

// ===== 書本詳情頁（章節列表 + 進度儀表板） =====
function BookDetail({
  book,
  onBack,
  onSelectChapter,
}: {
  book: any;
  onBack: () => void;
  onSelectChapter: (chapter: any) => void;
}) {
  const { data, isLoading } = trpc.smartBookStudent.getChapters.useQuery({ bookId: book.id });
  const [showProgress, setShowProgress] = useState(false);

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
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold mb-1">{book.title}</h1>
              {book.author && <p className="text-white/70 text-sm mb-2">{book.author}</p>}
              {book.description && <p className="text-white/80 text-sm line-clamp-3">{book.description}</p>}
              <p className="text-white/60 text-xs mt-2">{book.totalPages} 頁</p>
              {/* 進度按鈕 */}
              <Button
                size="sm"
                variant="outline"
                className="mt-3 text-white border-white/40 hover:bg-white/20 hover:text-white bg-transparent text-xs"
                onClick={() => setShowProgress(true)}
              >
                <BarChart3 className="w-3.5 h-3.5 mr-1.5" />
                查看學習進度
              </Button>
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
                    <span className="text-blue-600 font-bold text-sm">{idx + 1}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm group-hover:text-blue-600 transition-colors">{chapter.title}</p>

                    {/* 進度條 */}
                    {(chapter.progress ?? 0) > 0 && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <Progress value={chapter.progress ?? 0} className="h-1.5 flex-1" />
                        <span className="text-xs text-gray-400 shrink-0">{chapter.progress}%</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(chapter.progress ?? 0) >= 80 && (
                      <CheckCircle className="w-4 h-4 text-green-500" />
                    )}
                    <MessageSquare className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                    <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 進度儀表板 Modal */}
      {showProgress && (
        <ProgressDashboard bookId={book.id} onClose={() => setShowProgress(false)} />
      )}
    </div>
  );
}

// ===== 解析 AI 回覆中的頁碼引用 =====
function parsePageReferences(content: string, onPageClick: (page: number) => void) {
  // 匹配「第 X 頁」「第X頁」「p. X」「參見第 X 頁」等格式
  const regex = /(?:第\s*(\d+)\s*頁|[Pp]\.\s*(\d+)|[Pp]age\s*(\d+))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(content)) !== null) {
    const pageNum = parseInt(match[1] || match[2] || match[3]);
    if (isNaN(pageNum)) continue;

    // 加入前面的純文字
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }

    // 加入可點擊的頁碼
    parts.push(
      <button
        key={`page-${match.index}`}
        className="inline-flex items-center gap-0.5 text-blue-600 underline underline-offset-2 hover:text-blue-800 font-medium"
        onClick={() => onPageClick(pageNum)}
        title={`點擊查看第 ${pageNum} 頁內容`}
      >
        {match[0]}
        <FileText className="w-3 h-3" />
      </button>
    );

    lastIndex = match.index + match[0].length;
  }

  // 加入剩餘文字
  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [content];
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
  const [selectedText, setSelectedText] = useState("");
  const [showAskBtn, setShowAskBtn] = useState(false);
  const [askBtnPos, setAskBtnPos] = useState({ x: 0, y: 0 });
  const [pdfSplitRatio, setPdfSplitRatio] = useState(55); // 左側 PDF 佔比 %
  const [isDragging, setIsDragging] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // PDF 起始頁（章節 startPage 對應 PDF 頁碼 = startPage + 1，因為封面佔第 1 頁）
  const pdfStartPage = (chapter.startPage ?? 1) + 1;
  const pdfUrl = book.pdfUrl
    ? `${book.pdfUrl}#toolbar=0&navpanes=0&scrollbar=0&page=${pdfStartPage}`
    : null;

  const sendMessage = trpc.smartBookStudent.sendMessage.useMutation({
    onSuccess: (data) => {
      setMessages(prev => {
        const newMsgs = [...prev];
        const lastIdx = newMsgs.findLastIndex(m => m.isStreaming);
        if (lastIdx >= 0) newMsgs.splice(lastIdx, 1);
        newMsgs.push({ role: "assistant", content: data.content });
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
      toast.error("發生錯誤：" + err.message);
      setLoading(false);
    },
  });

  // 初始化：AI 主動開場講課
  useEffect(() => {
    if (messages.length === 0) {
      setLoading(true);
      setMessages([{ role: "assistant", content: "", isStreaming: true }]);
      sendMessage.mutate({
        bookId: book.id,
        chapterId: chapter.id,
        message: "開始學習",
        isInitial: true,
      });
    }
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // 拖曳分割線
  const handleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const ratio = Math.min(Math.max(((e.clientX - rect.left) / rect.width) * 100, 25), 75);
      setPdfSplitRatio(ratio);
    };
    const onUp = () => setIsDragging(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isDragging]);

  // 偵測 PDF iframe 內的文字選取（透過 message 事件）
  useEffect(() => {
    const handleSelection = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (text.length > 5) {
        const range = sel!.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        setSelectedText(text);
        setAskBtnPos({ x: rect.left + rect.width / 2, y: rect.top - 10 });
        setShowAskBtn(true);
      } else {
        setShowAskBtn(false);
      }
    };
    document.addEventListener("mouseup", handleSelection);
    return () => document.removeEventListener("mouseup", handleSelection);
  }, []);

  const handleSend = (msg?: string) => {
    const text = msg || input.trim();
    if (!text || loading) return;
    setInput("");
    setLoading(true);
    setShowAskBtn(false);

    const userMsg = { role: "user" as const, content: text };
    setMessages(prev => [
      ...prev.filter(m => !m.isStreaming),
      userMsg,
      { role: "assistant", content: "", isStreaming: true },
    ]);

    sendMessage.mutate({
      bookId: book.id,
      chapterId: chapter.id,
      message: text,
      isInitial: false,
    });
  };

  const handleAskSelected = () => {
    const question = `請解釋這段內容：「${selectedText}」`;
    setInput(question);
    setShowAskBtn(false);
    inputRef.current?.focus();
  };

  // 快速回覆按鈕
  const quickReplies = [
    { label: "✅ 懂了，繼續", msg: "我懂了，請繼續講下一個主題" },
    { label: "❓ 再解釋一次", msg: "我不太懂，請再解釋一次，用更簡單的方式" },
    { label: "💡 舉個例子", msg: "請舉一個具體的例子說明" },
    { label: "📝 出題考我", msg: "請出一道題目考考我，測試我的理解" },
    { label: "📋 章節摘要", msg: "請給我這個章節的重點摘要" },
  ];

  return (
    <div className="flex flex-col h-screen bg-gray-50" style={{ userSelect: isDragging ? "none" : "auto" }}>
      {/* 頂部標題 */}
      <div className="bg-white border-b px-4 py-2.5 flex items-center gap-3 shrink-0">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-400 truncate">{book.title}</p>
          <h2 className="font-semibold text-sm truncate text-gray-800">{chapter.title}</h2>
        </div>
        <div className="text-xs text-gray-400 shrink-0">選取講義文字可向 AI 提問</div>
      </div>

      {/* 分割主體 */}
      <div ref={splitContainerRef} className="flex flex-1 overflow-hidden">
        {/* 左側 PDF */}
        <div
          className="flex flex-col overflow-hidden border-r bg-gray-100"
          style={{ width: `${pdfSplitRatio}%` }}
          onContextMenu={e => e.preventDefault()}
        >
          {pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-full border-0"
              title="講義"
              sandbox="allow-scripts allow-same-origin"
            />
          ) : (
            <div className="flex items-center justify-center h-full text-gray-400 text-sm">
              <div className="text-center">
                <FileText className="w-12 h-12 mx-auto mb-2 opacity-30" />
                <p>PDF 載入中...</p>
              </div>
            </div>
          )}
        </div>

        {/* 分割線（可拖曳） */}
        <div
          className="w-1.5 bg-gray-200 hover:bg-blue-400 cursor-col-resize flex items-center justify-center shrink-0 group"
          onMouseDown={handleDragStart}
        >
          <GripVertical className="w-3 h-3 text-gray-400 group-hover:text-blue-500" />
        </div>

        {/* 右側 AI 家教 */}
        <div className="flex flex-col flex-1 overflow-hidden bg-white">
          {/* 對話區 */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "assistant" && (
                  <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mr-2 mt-1">
                    <BookOpen className="w-3.5 h-3.5 text-white" />
                  </div>
                )}
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white rounded-br-sm"
                      : "bg-gray-50 border shadow-sm rounded-bl-sm text-gray-800"
                  }`}
                >
                  {msg.isStreaming ? (
                    <div className="flex items-center gap-2 text-gray-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span className="text-xs">AI 家教思考中...</span>
                    </div>
                  ) : msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none text-sm leading-relaxed">
                      {parsePageReferences(msg.content, () => {})}
                    </div>
                  ) : (
                    msg.content
                  )}
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {/* 快速回覆按鈕 */}
          {!loading && messages.length > 0 && (
            <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto shrink-0">
              {quickReplies.map(r => (
                <button
                  key={r.label}
                  className="shrink-0 text-xs bg-blue-50 border border-blue-200 rounded-full px-3 py-1.5 text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap"
                  onClick={() => handleSend(r.msg)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {/* 輸入框 */}
          <div className="bg-white border-t p-3 shrink-0">
            <div className="flex gap-2 items-end">
              <input
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="輸入問題，或選取左側講義文字提問..."
                className="flex-1 text-sm border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300"
                disabled={loading}
                onKeyDown={e => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />
              <Button
                size="icon"
                onClick={() => handleSend()}
                disabled={!input.trim() || loading}
                className="shrink-0 h-9 w-9"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 選取文字後的浮動「詢問 AI」按鈕 */}
      {showAskBtn && (
        <div
          className="fixed z-50 transform -translate-x-1/2 -translate-y-full"
          style={{ left: askBtnPos.x, top: askBtnPos.y }}
        >
          <button
            className="flex items-center gap-1.5 bg-blue-600 text-white text-xs px-3 py-1.5 rounded-full shadow-lg hover:bg-blue-700"
            onClick={handleAskSelected}
          >
            <Highlighter className="w-3 h-3" />
            詢問 AI
          </button>
        </div>
      )}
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
    utils.smartBookStudent.list.invalidate();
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
