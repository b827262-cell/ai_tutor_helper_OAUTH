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
  X,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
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
              <div className="aspect-[3/4] bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center relative overflow-hidden">
                {book.coverImageUrl ? (
                  <img
                    src={book.coverImageUrl}
                    alt={book.title}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform"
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
                {book.isVerified && book.verificationValidDays !== -1 && (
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
                    book.verificationValidDays === -1 ? (
                      <span className="text-amber-600 flex items-center gap-1">
                        <Lock className="w-3 h-3" />需每次驗證
                      </span>
                    ) : book.isVerified ? (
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
  const [step, setStep] = useState<"intro" | "quiz" | "success" | "suspended" | "locked">("intro");
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState<number | null>(null);
  const [quizData, setQuizData] = useState<{ question: string; page: number; options: string[]; optionLabels: string[]; purchaseUrl?: string | null } | null>(null);
  const [error, setError] = useState("");
  const [attemptsLeft, setAttemptsLeft] = useState<number>(3);
  const [suspendedUntil, setSuspendedUntil] = useState<Date | null>(null);
  const [lockedPurchaseUrl, setLockedPurchaseUrl] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [changeCount, setChangeCount] = useState<number>(0);
  const MAX_CHANGE_COUNT = 2;

  // 暫停倒數計時
  useEffect(() => {
    if (!suspendedUntil) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((suspendedUntil.getTime() - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining <= 0) {
        setSuspendedUntil(null);
        setStep("quiz");
        setError("");
        setAttemptsLeft(3);
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [suspendedUntil]);

  const getQuiz = trpc.smartBookStudent.getVerificationQuestion.useMutation({
    onSuccess: (data) => {
      setVerificationId(data.verificationId);
      setQuizData({ question: data.question, page: data.page, options: data.options || [], optionLabels: data.optionLabels || ["A","B","C","D"], purchaseUrl: data.purchaseUrl });
      // 換題後重置換題次數（新題目）
      if (data.changeCount !== undefined) setChangeCount(data.changeCount);
      setStep("quiz");
    },
    onError: (err) => {
      // 換題次數超限時顯示提示
      toast.error(err.message);
    },
  });

  const submitAnswer = trpc.smartBookStudent.submitVerification.useMutation({
    onSuccess: (data: any) => {
      if (data.passed) {
        setStep("success");
        setTimeout(onVerified, 1500);
      } else if (data.locked) {
        setLockedPurchaseUrl(data.purchaseUrl || null);
        setStep("locked");
      } else if (data.suspended) {
        setSuspendedUntil(new Date(data.suspendedUntil));
        setStep("suspended");
      } else {
        const left = data.attemptsLeft ?? 0;
        setAttemptsLeft(left);
        setError(data.hint || "答案不正確，請再試一次。");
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
                  📖 請翻開您的書本第 {quizData.bookPage ?? quizData.page} 頁回答以下問題：
                </p>
                <p className="text-sm font-medium text-gray-800 leading-relaxed">{quizData.question}</p>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-red-600">{error}</p>
                    {attemptsLeft > 0 && (
                      <p className="text-xs text-orange-600 mt-1 font-medium">
                        ⚠️ 還有 {attemptsLeft} 次機會，答錯 3 次將暫停 3 分鐘
                      </p>
                    )}
                  </div>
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

              {/* 換題次數提示 */}
              <div className="flex items-center justify-between text-xs text-gray-400 mb-1">
                <span>換題次數：{changeCount}/{MAX_CHANGE_COUNT}</span>
                {changeCount >= MAX_CHANGE_COUNT && (
                  <span className="text-orange-500 font-medium">⚠️ 換題次數已用完，請翻書作答</span>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 text-sm"
                  onClick={() => {
                    if (changeCount >= MAX_CHANGE_COUNT) {
                      toast.error(`本輪最多只能換題 ${MAX_CHANGE_COUNT} 次，請翻書作答。`);
                      return;
                    }
                    setError("");
                    setSelectedOption(null);
                    // 傳入 verificationId 讓後端記錄換題次數
                    getQuiz.mutate({ bookId: book.id, verificationId: verificationId ?? undefined });
                    setChangeCount(prev => prev + 1);
                  }}
                  disabled={getQuiz.isPending || changeCount >= MAX_CHANGE_COUNT}
                >
                  <RefreshCw className="w-3.5 h-3.5 mr-1" />
                  換一題 ({MAX_CHANGE_COUNT - changeCount} 次剩餘)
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

          {step === "suspended" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
                <span className="text-3xl">⏸️</span>
              </div>
              <div>
                <p className="font-bold text-lg text-orange-700">請先休息一下</p>
                <p className="text-sm text-gray-500 mt-1">連續答錯 3 次，請稍待後再試</p>
              </div>
              <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
                <p className="text-3xl font-mono font-bold text-orange-600">
                  {Math.floor(countdown / 60).toString().padStart(2, '0')}:{(countdown % 60).toString().padStart(2, '0')}
                </p>
                <p className="text-xs text-orange-500 mt-1">倒數計時，時間到自動恢復</p>
              </div>
              <p className="text-xs text-gray-400">💡 趁這段時間翻閱書本，找找答案吧！</p>
            </div>
          )}

          {step === "locked" && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto">
                <Lock className="w-8 h-8 text-red-500" />
              </div>
              <div>
                <p className="font-bold text-lg text-red-700">今日驗證已鎖定</p>
                <p className="text-sm text-gray-500 mt-1">連續兩輪驗證失敗，請明天再來試試</p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-left">
                <p className="text-sm font-medium text-amber-800 mb-2">💡 溫馨提醒</p>
                <p className="text-xs text-amber-700 leading-relaxed">
                  驗證題目來自書本內容，需要實際翻閱書本才能作答。
                  建議購買正版書籍，支持作者的辛勤創作！
                </p>
              </div>
              {lockedPurchaseUrl && (
                <a
                  href={lockedPurchaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 px-4 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  <ShoppingCart className="w-4 h-4" />
                  前往購書
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <Button variant="ghost" className="w-full text-sm" onClick={onBack}>
                返回書本列表
              </Button>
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
          <ChapterList chapters={data?.chapters || []} onSelectChapter={onSelectChapter} pageOffset={book.pageOffset || 0} />
        )}
      </div>

      {/* 進度儀表板 Modal */}
      {showProgress && (
        <ProgressDashboard bookId={book.id} onClose={() => setShowProgress(false)} />
      )}
    </div>
  );
}

// ===== 章節列表元件（支援子主題展開） =====
function ChapterList({ chapters, onSelectChapter, pageOffset = 0 }: { chapters: any[]; onSelectChapter: (ch: any) => void; pageOffset?: number }) {
  const toBookPage = (page: number) => page; // startPage/endPage 已是書本印刷頁碼，不需再減 pageOffset
  const [expandedId, setExpandedId] = useState<number | null>(null);
  // 只顯示主章節（無 parentChapterId）
  const mainChapters = chapters.filter((ch: any) => !ch.parentChapterId);
  const getSubTopics = (chId: number) => chapters.filter((ch: any) => ch.parentChapterId === chId);

  return (
    <div className="space-y-2">
      {mainChapters.map((chapter: any, idx: number) => {
        const subTopics = getSubTopics(chapter.id);
        const hasSubs = subTopics.length > 0;
        const isExpanded = expandedId === chapter.id;
        return (
          <div key={chapter.id}>
            <div
              className={`w-full bg-white border rounded-xl p-4 text-left transition-all group ${
                hasSubs ? "cursor-default" : "hover:border-blue-400 hover:shadow-sm cursor-pointer"
              } ${isExpanded ? "border-blue-300 shadow-sm" : ""}`}
              onClick={() => {
                if (hasSubs) {
                  setExpandedId(isExpanded ? null : chapter.id);
                } else {
                  onSelectChapter(chapter);
                }
              }}
            >
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  hasSubs ? "bg-purple-50 group-hover:bg-purple-100" : "bg-blue-50 group-hover:bg-blue-100"
                }`}>
                  <span className={`font-bold text-sm ${hasSubs ? "text-purple-600" : "text-blue-600"}`}>{idx + 1}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`font-medium text-sm transition-colors ${
                    hasSubs ? "group-hover:text-purple-600" : "group-hover:text-blue-600"
                  }`}>{chapter.title}</p>
                  {hasSubs && (
                    <p className="text-xs text-purple-500 mt-0.5">{subTopics.length} 個子主題，點擊選擇學習內容</p>
                  )}
                  {!hasSubs && (chapter.progress ?? 0) > 0 && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <Progress value={chapter.progress ?? 0} className="h-1.5 flex-1" />
                      <span className="text-xs text-gray-400 shrink-0">{chapter.progress}%</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!hasSubs && (chapter.progress ?? 0) >= 80 && (
                    <CheckCircle className="w-4 h-4 text-green-500" />
                  )}
                  {hasSubs ? (
                    <ChevronRight className={`w-4 h-4 text-purple-400 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                  ) : (
                    <>
                      <MessageSquare className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                      <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-blue-400 transition-colors" />
                    </>
                  )}
                </div>
              </div>
            </div>
            {/* 子主題列表 */}
            {hasSubs && isExpanded && (
              <div className="ml-6 mt-1 space-y-1">
                {subTopics.map((st: any) => (
                  <button
                    key={st.id}
                    className="w-full bg-purple-50 border border-purple-200 rounded-xl p-3 text-left hover:border-purple-400 hover:bg-purple-100 hover:shadow-sm transition-all group"
                    onClick={() => onSelectChapter(st)}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-2 h-2 rounded-full bg-purple-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm text-purple-800 group-hover:text-purple-900">{st.title}</p>
                        <p className="text-xs text-gray-400 mt-0.5">第 {toBookPage(st.startPage)}-{toBookPage(st.endPage)} 頁</p>
                        {(st.progress ?? 0) > 0 && (
                          <div className="mt-1 flex items-center gap-2">
                            <Progress value={st.progress ?? 0} className="h-1 flex-1" />
                            <span className="text-xs text-gray-400 shrink-0">{st.progress}%</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {(st.progress ?? 0) >= 80 && <CheckCircle className="w-3.5 h-3.5 text-green-500" />}
                        <ChevronRight className="w-3.5 h-3.5 text-purple-300 group-hover:text-purple-500" />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ===== 移除頁碼連結（學生端不顯示 PDF，頁碼僅作純文字）=====
// 直接使用 Streamdown 渲染 Markdown，不需要 parsePageReferences

// ===== 章節學習頁面（引導式 AI 對話） =====
function ChapterLearning({
  book,
  chapter: initialChapter,
  onBack,
}: {
  book: any;
  chapter: any;
  onBack: () => void;
}) {
  const [chapter, setChapter] = useState<any>(initialChapter);
  const [messages, setMessages] = useState<Array<{
    role: "user" | "assistant";
    content: string;
    isStreaming?: boolean;
  }>>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedText, setSelectedText] = useState("");
  const [showAskBtn, setShowAskBtn] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 字級大小設定（用 localStorage 儲存）
  const FONT_SIZE_KEY = "smartbook_font_size";
  const FONT_SIZE_MIN = 12;
  const FONT_SIZE_MAX = 22;
  const FONT_SIZE_DEFAULT = 15;
  const [fontSize, setFontSize] = useState<number>(() => {
    const saved = localStorage.getItem(FONT_SIZE_KEY);
    const parsed = saved ? parseInt(saved, 10) : NaN;
    return isNaN(parsed) ? FONT_SIZE_DEFAULT : Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, parsed));
  });
  // 側欄收合狀態（預設展開）
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // 取得書本所有章節（用於側欄目錄）
  const { data: chaptersData } = trpc.smartBookStudent.getChapters.useQuery({ bookId: book.id });
  const allChapters = chaptersData?.chapters || [];
  const mainChapters = allChapters.filter((ch: any) => !ch.parentChapterId);
  const getSubTopics = (chId: number) => allChapters.filter((ch: any) => ch.parentChapterId === chId);
  const [expandedChapters, setExpandedChapters] = useState<Set<number>>(new Set());
  // Q&A 展開狀態： key = chapterId, value = Set of expanded QA index
  const [expandedQA, setExpandedQA] = useState<Record<number, Set<number>>>({});
  // 目前視圖 Q&A 的章節 ID
  const [qaChapterId, setQaChapterId] = useState<number | null>(null);
  const pageOffset = book.pageOffset || 0;

  const changeFontSize = (delta: number) => {
    setFontSize(prev => {
      const next = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, prev + delta));
      localStorage.setItem(FONT_SIZE_KEY, String(next));
      return next;
    });
  };

  // 載入歷史對話記錄
  const { data: historyData, isLoading: historyLoading } = trpc.smartBookStudent.getConversations.useQuery(
    { bookId: book.id, chapterId: chapter.id },
    { staleTime: 0 }
  );
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Q&A
  const { data: qaData, refetch: refetchQA } = trpc.smartBookStudent.getChapterQA.useQuery(
    { bookId: book.id, chapterId: qaChapterId ?? chapter.id },
    { enabled: qaChapterId !== null, staleTime: 5 * 60 * 1000 }
  );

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
      // AI 回覆完成後自動聚焦輸入框
      setTimeout(() => inputRef.current?.focus(), 100);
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

  // 初始化：載入歷史或 AI 主動開場
  useEffect(() => {
    if (historyLoading || historyLoaded) return;
    setHistoryLoaded(true);

    if (historyData && historyData.length > 0) {
      // 有歷史記錄：直接載入
      setMessages(historyData.map((m: any) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })));
    } else {
      // 無歷史：AI 主動開場
      setLoading(true);
      setMessages([{ role: "assistant", content: "", isStreaming: true }]);
      sendMessage.mutate({
        bookId: book.id,
        chapterId: chapter.id,
        message: "開始學習",
        isInitial: true,
      });
    }
  }, [historyData, historyLoading]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);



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

  // 切換章節時重置對話
  const handleSelectChapter = (ch: any) => {
    if (ch.id === chapter.id) return;
    setChapter(ch);
    setMessages([]);
    setLoading(true);
    setMessages([{ role: "assistant", content: "", isStreaming: true }]);
    sendMessage.mutate({
      bookId: book.id,
      chapterId: ch.id,
      message: "開始學習",
      isInitial: true,
    });
  };

  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      {/* 左側章節目錄側欄 */}
      <div
        className={`bg-white border-r flex flex-col shrink-0 transition-all duration-300 overflow-hidden ${
          sidebarOpen ? "w-72" : "w-0"
        }`}
      >
        {/* 側欄標題 */}
        <div className="px-4 py-3 border-b flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-blue-600" />
            <span className="font-semibold text-sm text-gray-800">章節目錄</span>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-600"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
        {/* 書名 */}
        <div className="px-4 py-2 bg-blue-50 border-b shrink-0">
          <p className="text-xs text-blue-700 font-medium truncate">{book.title}</p>
        </div>
        {/* 章節列表 */}
        <div className="flex-1 overflow-y-auto py-2">
          {mainChapters.map((ch: any, idx: number) => {
            const subTopics = getSubTopics(ch.id);
            const hasSubs = subTopics.length > 0;
            const isCurrentMain = chapter.id === ch.id;
            const isCurrentSub = subTopics.some((st: any) => st.id === chapter.id);
            const isExpanded = expandedChapters.has(ch.id) || isCurrentSub;
            const displayStart = ch.startPage || null;
            const displayEnd = ch.endPage || null;
            return (
              <div key={ch.id}>
                <button
                  className={`w-full text-left px-4 py-2.5 flex items-start gap-2.5 hover:bg-gray-50 transition-colors ${
                    isCurrentMain ? "bg-blue-50 border-r-2 border-blue-500" : ""
                  }`}
                  onClick={() => {
                    if (hasSubs) {
                      setExpandedChapters(prev => {
                        const next = new Set(prev);
                        if (next.has(ch.id)) next.delete(ch.id); else next.add(ch.id);
                        return next;
                      });
                    } else {
                      handleSelectChapter(ch);
                    }
                  }}
                >
                  <span className={`shrink-0 w-5 h-5 rounded-full text-xs flex items-center justify-center font-medium mt-0.5 ${
                    isCurrentMain || isCurrentSub ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-500"
                  }`}>{idx + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm leading-snug truncate ${
                      isCurrentMain ? "font-semibold text-blue-700" : "text-gray-700"
                    }`}>{ch.title}</p>
                    {displayStart && (
                      <p className="text-xs text-gray-400 mt-0.5">
                        第 {displayStart}{displayEnd && displayEnd !== displayStart ? `–${displayEnd}` : ""} 頁
                        {hasSubs && <span className="text-purple-500 ml-1">· {subTopics.length} 個子主題</span>}
                      </p>
                    )}
                  </div>
                  {hasSubs && (
                    <ChevronRight className={`w-3.5 h-3.5 text-gray-400 shrink-0 mt-1 transition-transform ${
                      isExpanded ? "rotate-90" : ""
                    }`} />
                  )}
                </button>
                {/* 子主題 */}
                {hasSubs && isExpanded && (
                  <div className="bg-gray-50">
                    {subTopics.map((st: any) => {
                      const isCurrent = chapter.id === st.id;
                      const stStart = st.startPage || null;
                      const stEnd = st.endPage || null;
                      const isQAOpen = qaChapterId === st.id;
                      const stQAList = (isQAOpen && qaData) ? qaData : [];
                      return (
                        <div key={st.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            className={`w-full text-left pl-10 pr-4 py-2 flex items-start gap-2 hover:bg-blue-50 transition-colors cursor-pointer ${
                              isCurrent ? "bg-blue-50 border-r-2 border-blue-400" : ""
                            }`}
                            onClick={() => handleSelectChapter(st)}
                            onKeyDown={e => e.key === 'Enter' && handleSelectChapter(st)}
                          >
                            <div className="flex-1 min-w-0">
                              <p className={`text-xs leading-snug ${
                                isCurrent ? "font-semibold text-blue-600" : "text-gray-600"
                              }`}>{st.title}</p>
                              {stStart && (
                                <p className="text-xs text-gray-400 mt-0.5">
                                  第 {stStart}{stEnd && stEnd !== stStart ? `–${stEnd}` : ""} 頁
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {isCurrent && <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />}
                              {/* Q&A 按鈕 */}
                              <button
                                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                                  isQAOpen ? "bg-amber-100 text-amber-700" : "text-gray-400 hover:text-amber-600 hover:bg-amber-50"
                                }`}
                                title="常見 Q&A"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isQAOpen) {
                                    setQaChapterId(null);
                                  } else {
                                    setQaChapterId(st.id);
                                  }
                                }}
                              >
                                Q&A
                              </button>
                            </div>
                          </div>
                          {/* Q&A 手風琴列表 */}
                          {isQAOpen && (
                            <div className="bg-amber-50 border-t border-amber-100">
                              {stQAList.length === 0 ? (
                                <div className="px-4 py-3 text-xs text-gray-400">本節尚無 Q&A 內容</div>
                              ) : (
                                stQAList.map((qa: any, qi: number) => {
                                  const isQExpanded = expandedQA[st.id]?.has(qi) ?? false;
                                  return (
                                    <div key={qa.id} className="border-b border-amber-100 last:border-0">
                                      <button
                                        className="w-full text-left px-4 py-2.5 flex items-start gap-2 hover:bg-amber-100 transition-colors"
                                        onClick={() => {
                                          setExpandedQA(prev => {
                                            const cur = new Set(prev[st.id] ?? []);
                                            if (cur.has(qi)) cur.delete(qi); else cur.add(qi);
                                            return { ...prev, [st.id]: cur };
                                          });
                                        }}
                                      >
                                        <span className="shrink-0 w-4 h-4 rounded-full bg-amber-400 text-white text-xs flex items-center justify-center font-bold mt-0.5">{qi + 1}</span>
                                        <p className="flex-1 text-xs font-medium text-gray-700 leading-snug">{qa.question}</p>
                                        <ChevronRight className={`w-3 h-3 text-amber-500 shrink-0 mt-0.5 transition-transform ${
                                          isQExpanded ? "rotate-90" : ""
                                        }`} />
                                      </button>
                                      {isQExpanded && (
                                        <div className="px-4 pb-3 pt-1 ml-6">
                                          <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">{qa.answer}</p>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 右側主區域 */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
      {/* 頂部標題 */}
      <div className="bg-white border-b px-4 py-2.5 flex items-center gap-3 shrink-0">
        {/* 側欄展開按鈕（收合時顯示） */}
        {!sidebarOpen && (
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 rounded hover:bg-gray-100 text-gray-500 shrink-0"
            title="展開章節目錄"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-1" />
          返回
        </Button>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-gray-400 truncate">{book.title}</p>
          <h2 className="font-semibold text-sm truncate text-gray-800">{chapter.title}</h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {/* 字級調整 */}
          <div className="flex items-center gap-0.5 border border-gray-200 rounded-lg overflow-hidden">
            <button
              onClick={() => changeFontSize(-1)}
              disabled={fontSize <= FONT_SIZE_MIN}
              className="px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-bold"
              title="縮小字體"
            >
              A-
            </button>
            <span className="px-1.5 text-xs text-gray-400 border-x border-gray-200 select-none min-w-[28px] text-center">{fontSize}</span>
            <button
              onClick={() => changeFontSize(1)}
              disabled={fontSize >= FONT_SIZE_MAX}
              className="px-2 py-1 text-xs text-gray-500 hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors font-bold"
              title="放大字體"
            >
              A+
            </button>
          </div>
          <div className="text-xs text-gray-400 flex items-center gap-1 ml-1">
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">搭配書本閱讀</span>
          </div>
        </div>
      </div>

      {/* 對話主體 */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-4 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              {msg.role === "assistant" && (
                <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mr-3 mt-1">
                  <BookOpen className="w-4 h-4 text-white" />
                </div>
              )}
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white rounded-br-sm"
                    : "bg-white border shadow-sm rounded-bl-sm text-gray-800"
                }`}
                style={{ fontSize: `${fontSize}px` }}
              >
                {msg.isStreaming ? (
                  <div className="flex items-center gap-2 text-gray-400">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span style={{ fontSize: `${fontSize}px` }}>AI 家教思考中...</span>
                  </div>
                ) : msg.role === "assistant" ? (
                  <div className="prose prose-sm max-w-none leading-relaxed [&_p]:mb-3 [&_ul]:mb-3 [&_ol]:mb-3 [&_li]:mb-1 [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-sm [&_strong]:font-semibold" style={{ fontSize: `${fontSize}px` }}>
                    <Streamdown>{msg.content}</Streamdown>
                  </div>
                ) : (
                  <span style={{ fontSize: `${fontSize}px` }}>{msg.content}</span>
                )}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* 輸入框 */}
      <div className="bg-white border-t px-4 py-3 shrink-0">
        <div className="max-w-4xl mx-auto flex gap-2 items-end">
          <input
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            placeholder="有問題嗎？隨時舉手發問..."
            className="flex-1 text-sm border rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-300"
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
            className="shrink-0 h-10 w-10 rounded-xl"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {/* 快速回覆按鈕 */}
      {!loading && messages.length > 0 && (
        <div className="bg-white border-b px-4 py-2 shrink-0">
          <div className="max-w-4xl mx-auto flex gap-2 overflow-x-auto">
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
        </div>
      )}
      </div>
    </div>
  );
}
// ===== 主元件 ======
export default function SmartBooks() {
  const { user } = useAuth();
  const utils = trpc.useUtils();

  const [view, setView] = useState<"list" | "verify" | "detail" | "chapter">("list");
  const [selectedBook, setSelectedBook] = useState<any>(null);
  const [selectedChapter, setSelectedChapter] = useState<any>(null);

  const handleSelectBook = (book: any) => {
    setSelectedBook(book);
    // 每次都要驗證（-1）：就算之前通過也要重新驗證
    if (book.requireVerification && (!book.isVerified || book.verificationValidDays === -1)) {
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
