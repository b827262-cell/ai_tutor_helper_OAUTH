/**
 * 學生端智能題庫頁面
 * 功能：書本列表 → 場次選擇 → 左右分割解題（PDF 對照）→ AI 批改 → 錯題本
 */
import { useState, useRef, useEffect } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
  BookMarked,
  ClipboardList,
  Trophy,
  RefreshCw,
  Eye,
  EyeOff,
  FileText,
  Sparkles,
  RotateCcw,
  Star,
  StarOff,
} from "lucide-react";
import PdfViewer from "@/components/PdfViewer";
import Navbar from "@/components/Navbar";

// ===== 型別 =====
type PageView = "list" | "sessions" | "practice" | "wrong-answers";

// ===== 工具函式 =====
/**
 * 將法律申論題擬答文字整理排版：
 * 在「一、」「（一）」「1.」「《》」等標題前自動插入空行
 */
function formatLegalText(text: string): string {
  if (!text) return text;
  // 將連續多個空行先整理成單一空行
  let result = text.replace(/\n{3,}/g, '\n\n');
  // 在中文大綱標題前加空行（一、二、三、四、五、六、七、八、九、十）
  result = result.replace(/(\n)([\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341][\u3001\uff0c])/g, '\n\n$2');
  // 在《》標題前加空行
  result = result.replace(/(\n)(《[^》]+》)/g, '\n\n$2');
  // 在（一）（二）等小標題前加空行
  result = result.replace(/(\n)(\uff08[\u4e00\u4e8c\u4e09\u56db\u4e94\u516d\u4e03\u516b\u4e5d\u5341]\uff09)/g, '\n\n$2');
  // 去除開頭多余空行
  result = result.replace(/^\n+/, '');
  return result;
}

// ===== 主頁面 =====
export default function SmartSolve() {
  const [location] = useLocation();
  // 解析 URL 參數：?bookId=123&sessionId=456&page=45
  const urlParams = new URLSearchParams(window.location.search);
  const urlBookId = urlParams.get('bookId') ? Number(urlParams.get('bookId')) : null;
  const urlSessionId = urlParams.get('sessionId') ? Number(urlParams.get('sessionId')) : null;
  const urlPage = urlParams.get('page') ? Number(urlParams.get('page')) : null;

  // 如果有 bookId+sessionId 則直接進入 practice，如果只有 bookId 則進入 sessions
  const [pageView, setPageView] = useState<PageView>(() => {
    if (urlBookId && urlSessionId) return "practice";
    if (urlBookId) return "sessions";
    return "list";
  });
  const [selectedSolveBookId, setSelectedSolveBookId] = useState<number | null>(urlBookId);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(urlSessionId);
  // 如果有 urlPage，傳給 PracticeView 供其自動跳頁
  const [initialPage, setInitialPage] = useState<number | null>(urlPage);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />
      <div className="flex-1">
        {pageView === "list" && (
          <BookListView
            onSelectBook={(id) => { setSelectedSolveBookId(id); setPageView("sessions"); }}
          />
        )}
        {pageView === "sessions" && selectedSolveBookId && (
          <SessionsView
            solveBookId={selectedSolveBookId}
            onBack={() => setPageView("list")}
            onSelectSession={(id) => { setSelectedSessionId(id); setPageView("practice"); }}
            onWrongAnswers={() => setPageView("wrong-answers")}
            initialPage={initialPage}
            onInitialPageConsumed={() => setInitialPage(null)}
          />
        )}
        {pageView === "practice" && selectedSolveBookId && selectedSessionId && (
          <PracticeView
            solveBookId={selectedSolveBookId}
            sessionId={selectedSessionId}
            onBack={() => setPageView("sessions")}
            initialPage={initialPage}
          />
        )}
        {pageView === "wrong-answers" && selectedSolveBookId && (
          <WrongAnswersView
            solveBookId={selectedSolveBookId}
            onBack={() => setPageView("sessions")}
          />
        )}
      </div>
    </div>
  );
}

// ===== 書本列表 =====
function BookListView({ onSelectBook }: { onSelectBook: (id: number) => void }) {
  const { data: books, isLoading } = trpc.smartSolveStudent.list.useQuery();

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">智能題庫</h1>
        <p className="text-muted-foreground mt-2">選擇解題書，搭配 PDF 原文練習歷屆試題</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (books?.length ?? 0) === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <BookMarked className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p>目前尚無解題書，請稍後再試</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {books?.map(book => (
            <button
              key={book.id}
              onClick={() => onSelectBook(book.id)}
              className="text-left border rounded-xl p-5 hover:bg-muted/40 hover:border-primary/50 transition-all group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h3 className="font-semibold group-hover:text-primary transition-colors">{book.title}</h3>
                    {book.year && <Badge variant="outline">{book.year}年</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">{book.smartBookTitle}</p>
                  <p className="text-sm text-muted-foreground mt-2">{book.sessionCount} 個考試場次</p>
                </div>
                <BookOpen className="w-8 h-8 text-muted-foreground/40 group-hover:text-primary/50 transition-colors shrink-0" />
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ===== 場次列表 =====
function SessionsView({
  solveBookId,
  onBack,
  onSelectSession,
  onWrongAnswers,
  initialPage,
  onInitialPageConsumed,
}: {
  solveBookId: number;
  onBack: () => void;
  onSelectSession: (id: number) => void;
  onWrongAnswers: () => void;
  initialPage?: number | null;
  onInitialPageConsumed?: () => void;
}) {
  const { data, isLoading } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: stats } = trpc.smartSolveStudent.getStats.useQuery({ solveBookId });

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* 返回 */}
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
        <ChevronLeft className="w-4 h-4" />返回書本列表
      </button>

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : data ? (
        <>
          {/* 書本標題 */}
          <div className="mb-6">
            <h1 className="text-2xl font-bold">{data.book.title}</h1>
            {data.book.year && <Badge variant="outline" className="mt-1">{data.book.year}年</Badge>}
          </div>

          {/* 學習統計 */}
          {stats && stats.total > 0 && (
            <div className="bg-muted/30 rounded-xl p-4 mb-6 grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold text-primary">{stats.total}</p>
                <p className="text-xs text-muted-foreground">作答總題數</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-green-600">{stats.accuracy}%</p>
                <p className="text-xs text-muted-foreground">整體正確率</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-blue-600">{stats.mcAccuracy}%</p>
                <p className="text-xs text-muted-foreground">選擇題正確率</p>
              </div>
            </div>
          )}

          {/* 錯題本入口 */}
          <div className="flex justify-end mb-4">
            <Button variant="outline" onClick={onWrongAnswers}>
              <XCircle className="w-4 h-4 mr-2 text-red-500" />錯題本
            </Button>
          </div>

          {/* 場次列表 */}
          <div className="grid gap-3">
            {data.sessions.map((session, idx) => {
              const accuracy = session.myStats.total > 0
                ? Math.round((session.myStats.correct / session.myStats.total) * 100)
                : null;
              return (
                <button
                  key={session.id}
                  onClick={() => onSelectSession(session.id)}
                  className="text-left border rounded-xl p-4 hover:bg-muted/40 hover:border-primary/50 transition-all group"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-xs text-muted-foreground">#{idx + 1}</span>
                        <h4 className="font-medium group-hover:text-primary transition-colors">{session.title}</h4>
                        {session.examCategory && <Badge variant="outline" className="text-xs">{session.examCategory}</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">{session.questionCount} 題</p>
                      {session.myStats.total > 0 && (
                        <div className="mt-2">
                          <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                            <span>已作答 {session.myStats.total}/{session.questionCount} 題</span>
                            <span className={accuracy !== null && accuracy >= 60 ? "text-green-600" : "text-red-500"}>
                              正確率 {accuracy}%
                            </span>
                          </div>
                          <Progress value={session.questionCount > 0 ? (session.myStats.total / session.questionCount) * 100 : 0} className="h-1.5" />
                        </div>
                      )}
                    </div>
                    <ChevronRight className="w-5 h-5 text-muted-foreground/40 group-hover:text-primary/50 transition-colors shrink-0 mt-1" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}

// ===== 練習模式（左右分割） =====
function PracticeView({
  solveBookId,
  sessionId,
  onBack,
  initialPage,
}: {
  solveBookId: number;
  sessionId: number;
  onBack: () => void;
  initialPage?: number | null;
}) {
  const { data: bookDetail } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: questions, isLoading, refetch } = trpc.smartSolveStudent.getSessionQuestions.useQuery({ sessionId });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [essayAnswer, setEssayAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<{
    isCorrect: number | null;
    correctAnswer: string | null;
    explanation: string | null;
    aiGrading: string | null;
    aiScore: number | null;
  } | null>(null);
  const [pdfPage, setPdfPage] = useState(initialPage ?? 1);
  const [pdfPageTs, setPdfPageTs] = useState(0);
  const [showPdf, setShowPdf] = useState(true);
  // 記錄 initialPage 是否已生效一次（避免被第一道題的 pdfPage 覆蓋）
  const initialPageApplied = useRef(false);

  // 挂載後如果有 initialPage，強制觸發一次跳頁
  useEffect(() => {
    if (initialPage && initialPage > 1) {
      // 延遲一小段時間等 PDF 載入完成
      const timer = setTimeout(() => {
        setPdfPageTs(Date.now());
      }, 800);
      return () => clearTimeout(timer);
    }
  }, []);

  const submitAnswer = trpc.smartSolveStudent.submitAnswer.useMutation({
    onSuccess: (data) => {
      setLastResult(data);
      setShowAnswer(true);
      setSubmitting(false);
      refetch();
    },
    onError: (e) => { toast.error(e.message); setSubmitting(false); },
  });

  const currentQuestion = questions?.[currentIdx];
  const pdfUrl = bookDetail?.book?.pdfUrl;

  // 切換題目時重置狀態
  useEffect(() => {
    setShowAnswer(false);
    setEssayAnswer("");
    setLastResult(null);
    // 跳到題目對應的 PDF 頁碼
    // 如果 initialPage 尚未生效（第一次進入），保留 initialPage 不覆蓋
    if (initialPage && !initialPageApplied.current) {
      initialPageApplied.current = true;
      // 保留 initialPage，不覆蓋
      return;
    }
    if (currentQuestion?.pdfPage) {
      setPdfPage(currentQuestion.pdfPage);
    }
  }, [currentIdx, currentQuestion?.id]);

  const handleSelectAnswer = (option: string) => {
    if (showAnswer || submitting) return;
    setSubmitting(true);
    submitAnswer.mutate({ questionId: currentQuestion!.id, userAnswer: option });
  };

  const handleSubmitEssay = () => {
    if (!essayAnswer.trim()) return toast.error("請輸入答案");
    if (showAnswer || submitting) return;
    setSubmitting(true);
    submitAnswer.mutate({ questionId: currentQuestion!.id, userAnswer: essayAnswer });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[80vh]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!questions || questions.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center text-muted-foreground">
        <ClipboardList className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>此場次尚無題目</p>
        <Button variant="outline" className="mt-4" onClick={onBack}>返回</Button>
      </div>
    );
  }

  const session = bookDetail?.sessions?.find(s => s.id === sessionId);
  const totalQuestions = questions.length;
  const answeredCount = questions.filter(q => q.myRecord).length;
  const correctCount = questions.filter(q => q.myRecord?.isCorrect === 1).length;

  return (
    <div className="flex flex-col h-[calc(100vh-64px)]">
      {/* 頂部工具列 */}
      <div className="border-b px-4 py-2 flex items-center gap-3 bg-background shrink-0">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />返回
        </button>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate">{session?.title ?? "練習"}</span>
          <span className="text-xs text-muted-foreground ml-2">
            {answeredCount}/{totalQuestions} 題 ｜ 正確 {correctCount} 題
          </span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowPdf(v => !v)}
        >
          <FileText className="w-4 h-4 mr-1" />
          {showPdf ? "隱藏 PDF" : "顯示 PDF"}
        </Button>
      </div>

      {/* 主內容區（左右分割） */}
      <div className={`flex-1 flex overflow-hidden ${showPdf ? "flex-row" : "flex-col"}`}>
        {/* 左側：PDF 檢視 */}
        {showPdf && pdfUrl && (
          <div className="w-1/2 border-r flex flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              <PdfViewer url={pdfUrl} height="100%" externalPage={pdfPage} externalPageTs={pdfPageTs} onPageChange={setPdfPage} />
            </div>
          </div>
        )}

        {/* 右側：題目作答 */}
        <div className={`${showPdf ? "w-1/2" : "w-full"} flex flex-col overflow-hidden`}>
          {/* 題目導覽 */}
          <div className="border-b px-4 py-2 flex items-center gap-2 overflow-x-auto shrink-0">
            {questions.map((q, idx) => {
              const record = q.myRecord;
              const isCorrect = record?.isCorrect === 1;
              const isWrong = record?.isCorrect === 0;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIdx(idx)}
                  className={`w-8 h-8 rounded-full text-xs font-medium shrink-0 transition-all border
                    ${isCurrent ? "border-primary bg-primary text-primary-foreground" :
                      isCorrect ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-950/30" :
                      isWrong ? "border-red-400 bg-red-50 text-red-700 dark:bg-red-950/30" :
                      "border-border bg-background text-muted-foreground hover:border-primary/50"
                    }
                  `}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* 題目內容 */}
          <div className="flex-1 overflow-y-auto p-4">
            {currentQuestion && (
              <QuestionCard
                question={currentQuestion}
                showAnswer={showAnswer}
                lastResult={lastResult}
                essayAnswer={essayAnswer}
                onEssayChange={setEssayAnswer}
                onSelectAnswer={handleSelectAnswer}
                onSubmitEssay={handleSubmitEssay}
                submitting={submitting}
                onToggleAnswer={() => setShowAnswer(v => !v)}
                onNext={() => {
                  if (currentIdx < totalQuestions - 1) {
                    setCurrentIdx(currentIdx + 1);
                  }
                }}
                onPrev={() => {
                  if (currentIdx > 0) {
                    setCurrentIdx(currentIdx - 1);
                  }
                }}
                isFirst={currentIdx === 0}
                isLast={currentIdx === totalQuestions - 1}
                pdfPage={pdfPage}
                onJumpToPdfPage={(page) => setPdfPage(page)}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ===== 題目卡片 =====
function QuestionCard({
  question,
  showAnswer,
  lastResult,
  essayAnswer,
  onEssayChange,
  onSelectAnswer,
  onSubmitEssay,
  submitting,
  onToggleAnswer,
  onNext,
  onPrev,
  isFirst,
  isLast,
  pdfPage,
  onJumpToPdfPage,
}: {
  question: any;
  showAnswer: boolean;
  lastResult: any;
  essayAnswer: string;
  onEssayChange: (v: string) => void;
  onSelectAnswer: (option: string) => void;
  onSubmitEssay: () => void;
  submitting: boolean;
  onToggleAnswer: () => void;
  onNext: () => void;
  onPrev: () => void;
  isFirst: boolean;
  isLast: boolean;
  pdfPage: number;
  onJumpToPdfPage: (page: number) => void;
}) {
  const record = question.myRecord;
  const hasAnswered = !!record;
  const isCorrect = record?.isCorrect === 1;
  const isWrong = record?.isCorrect === 0;

  // 顯示的結果（優先用最新提交的 lastResult，否則用 record）
  const displayResult = lastResult ?? (hasAnswered ? {
    isCorrect: record.isCorrect,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    aiGrading: record.aiGrading,
    aiScore: record.aiScore,
  } : null);

  return (
    <div className="space-y-4">
      {/* 題號和類型 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge variant={question.questionType === "multiple_choice" ? "default" : "secondary"}>
            {question.questionType === "multiple_choice" ? "選擇題" : "申論題"}
          </Badge>
          {question.pdfPage && (
            <button
              onClick={() => onJumpToPdfPage(question.pdfPage)}
              className="text-xs text-blue-500 hover:text-blue-700 underline"
            >
              PDF 第 {question.pdfPage} 頁
            </button>
          )}
        </div>
        {hasAnswered && (
          isCorrect ? (
            <div className="flex items-center gap-1 text-green-600 text-sm">
              <CheckCircle className="w-4 h-4" />正確
            </div>
          ) : (
            <div className="flex items-center gap-1 text-red-500 text-sm">
              <XCircle className="w-4 h-4" />
              {question.questionType === "multiple_choice" ? "錯誤" : `AI 評分：${record.aiScore ?? "?"}/100`}
            </div>
          )
        )}
      </div>

      {/* 題目文字 */}
      <div className="text-sm leading-relaxed whitespace-pre-wrap bg-muted/20 rounded-lg p-4">
        {question.questionText}
      </div>

      {/* 選擇題選項 */}
      {question.questionType === "multiple_choice" && (
        <div className="space-y-2">
          {["A", "B", "C", "D"].map(opt => {
            const optText = question[`option${opt}`];
            if (!optText) return null;
            const isSelected = record?.userAnswer?.toUpperCase() === opt;
            const isCorrectOpt = displayResult?.correctAnswer?.toUpperCase() === opt;
            let optClass = "border rounded-lg p-3 text-sm cursor-pointer transition-all ";
            if (showAnswer && displayResult) {
              if (isCorrectOpt) optClass += "border-green-500 bg-green-50 dark:bg-green-950/30 text-green-800 dark:text-green-300";
              else if (isSelected && !isCorrectOpt) optClass += "border-red-400 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300";
              else optClass += "border-border text-muted-foreground";
            } else if (isSelected) {
              optClass += "border-primary bg-primary/10";
            } else {
              optClass += "border-border hover:border-primary/50 hover:bg-muted/30";
            }
            return (
              <button
                key={opt}
                className={optClass + " w-full text-left"}
                onClick={() => !hasAnswered && onSelectAnswer(opt)}
                disabled={hasAnswered || submitting}
              >
                <span className="font-medium mr-2">{opt}.</span>{optText}
                {showAnswer && isCorrectOpt && <CheckCircle className="w-4 h-4 text-green-600 inline ml-2" />}
                {showAnswer && isSelected && !isCorrectOpt && <XCircle className="w-4 h-4 text-red-500 inline ml-2" />}
              </button>
            );
          })}
        </div>
      )}

      {/* 申論題輸入 */}
      {question.questionType === "essay" && !hasAnswered && (
        <div className="space-y-2">
          <Textarea
            value={essayAnswer}
            onChange={e => onEssayChange(e.target.value)}
            placeholder="請輸入您的答案..."
            rows={6}
            className="text-sm"
          />
          <Button onClick={onSubmitEssay} disabled={submitting || !essayAnswer.trim()} className="w-full">
            {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />AI 批改中...</> : <><Sparkles className="w-4 h-4 mr-2" />送出並 AI 批改</>}
          </Button>
        </div>
      )}

      {/* 已作答的申論題 */}
      {question.questionType === "essay" && hasAnswered && (
        <div className="space-y-3">
          <div className="bg-muted/20 rounded-lg p-3">
            <p className="text-xs text-muted-foreground mb-1">我的答案</p>
            <p className="text-sm whitespace-pre-wrap">{record.userAnswer}</p>
          </div>
        </div>
      )}

      {/* 解答區域 */}
      {(showAnswer || hasAnswered) && displayResult && (
        <div className="space-y-3 border-t pt-3">
          {/* 選擇題解析 */}
          {question.questionType === "multiple_choice" && displayResult.explanation && (
            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">解析</p>
              <p className="text-sm text-blue-800 dark:text-blue-300 whitespace-pre-wrap">{displayResult.explanation}</p>
            </div>
          )}

          {/* AI 批改結果 */}
          {question.questionType === "essay" && (displayResult.aiGrading || record?.aiGrading) && (
            <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-purple-700 dark:text-purple-400 mb-1 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />AI 批改結果
              </p>
              <div className="text-sm text-purple-800 dark:text-purple-300 whitespace-pre-wrap">
                {displayResult.aiGrading ?? record?.aiGrading}
              </div>
            </div>
          )}

          {/* 標準答案（申論題） */}
          {question.questionType === "essay" && question.modelAnswer && (
            <div className="bg-green-50 dark:bg-green-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-green-700 dark:text-green-400 mb-2">擬答（參考答案）</p>
              <p className="text-sm text-green-800 dark:text-green-300 whitespace-pre-wrap leading-relaxed">{formatLegalText(question.modelAnswer)}</p>
            </div>
          )}
          {/* 實務怎麼說 */}
          {question.questionType === "essay" && (question as any).practicalNote && (
            <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-2">實務怎麼說</p>
              <p className="text-sm text-amber-800 dark:text-amber-300 whitespace-pre-wrap leading-relaxed">{formatLegalText((question as any).practicalNote)}</p>
            </div>
          )}
        </div>
      )}

      {/* 選擇題：顯示/隱藏解答 */}
      {question.questionType === "multiple_choice" && hasAnswered && (
        <Button variant="outline" size="sm" onClick={onToggleAnswer} className="w-full">
          {showAnswer ? <><EyeOff className="w-4 h-4 mr-2" />隱藏解析</> : <><Eye className="w-4 h-4 mr-2" />查看解析</>}
        </Button>
      )}

      {/* 上一題 / 下一題 */}
      <div className="flex gap-2 pt-2">
        <Button variant="outline" onClick={onPrev} disabled={isFirst} className="flex-1">
          <ChevronLeft className="w-4 h-4 mr-1" />上一題
        </Button>
        <Button variant="outline" onClick={onNext} disabled={isLast} className="flex-1">
          下一題<ChevronRight className="w-4 h-4 ml-1" />
        </Button>
      </div>
    </div>
  );
}

// ===== 錯題本 =====
function WrongAnswersView({
  solveBookId,
  onBack,
}: {
  solveBookId: number;
  onBack: () => void;
}) {
  const { data: bookDetail } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: wrongAnswers, isLoading, refetch } = trpc.smartSolveStudent.getWrongAnswers.useQuery({
    solveBookId: solveBookId,
    onlyUnlearned: false,
  });

  const markLearned = trpc.smartSolveStudent.markLearned.useMutation({
    onSuccess: () => refetch(),
    onError: (e) => toast.error(e.message),
  });

  const unlearnedCount = wrongAnswers?.filter(r => r.isLearned === 0).length ?? 0;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors">
        <ChevronLeft className="w-4 h-4" />返回場次列表
      </button>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold">錯題本</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {bookDetail?.book?.title} ｜ {unlearnedCount} 題待複習
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : (wrongAnswers?.length ?? 0) === 0 ? (
        <div className="text-center py-20 text-muted-foreground">
          <Trophy className="w-12 h-12 mx-auto mb-3 text-yellow-500 opacity-60" />
          <p className="font-medium">太棒了！目前沒有錯題</p>
          <p className="text-sm mt-1">繼續練習，保持佳績！</p>
        </div>
      ) : (
        <div className="space-y-4">
          {wrongAnswers?.map(record => (
            <div key={record.id} className={`border rounded-xl p-4 ${record.isLearned ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge variant={record.questionType === "multiple_choice" ? "default" : "secondary"}>
                      {record.questionType === "multiple_choice" ? "選擇題" : "申論題"}
                    </Badge>
                    {record.isLearned ? (
                      <span className="text-xs text-green-600 flex items-center gap-1"><CheckCircle className="w-3 h-3" />已學會</span>
                    ) : (
                      <span className="text-xs text-red-500 flex items-center gap-1"><XCircle className="w-3 h-3" />待複習</span>
                    )}
                  </div>
                  <p className="text-sm font-medium line-clamp-2">{record.question?.questionText}</p>
                  <div className="mt-2 text-xs text-muted-foreground">
                    <span>我的答案：{record.userAnswer}</span>
                    {record.questionType === "multiple_choice" && record.question?.correctAnswer && (
                      <span className="ml-3 text-green-600">正確答案：{record.question.correctAnswer}</span>
                    )}
                    {record.questionType === "essay" && record.aiScore !== null && (
                      <span className="ml-3 text-purple-600">AI 評分：{record.aiScore}/100</span>
                    )}
                  </div>
                  {record.question?.explanation && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">解析：{record.question.explanation}</p>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => markLearned.mutate({ recordId: record.id, isLearned: !record.isLearned })}
                  disabled={markLearned.isPending}
                  className="shrink-0"
                >
                  {record.isLearned ? <><StarOff className="w-4 h-4 mr-1" />取消</> : <><Star className="w-4 h-4 mr-1" />已學會</>}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
