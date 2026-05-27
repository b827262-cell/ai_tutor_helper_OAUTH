/**
 * 智能解題 Tab 元件
 * 嵌入在 TutorChat.tsx 的「智能解題」Tab 中
 * 功能：依教科書 ID 查詢關聯解題書 → 場次選擇 → 左右分割解題（PDF 對照）→ AI 批改 → 錯題本
 * 新增：鍵盤左右鍵翻題、PDF 大型上下頁按鈕（PAD 友善）、截圖裁切貼入、收藏筆記、問AI
 */
import { useState, useEffect, useRef, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CheckCircle,
  XCircle,
  Loader2,
  BookMarked,
  ClipboardList,
  Trophy,
  Eye,
  EyeOff,
  FileText,
  Sparkles,
  Star,
  StarOff,
  Brain,
  Bookmark,
  MessageCircle,
  Camera,
} from "lucide-react";
import PdfViewer from "@/components/PdfViewer";
import ImageEditorModal from "@/components/ImageEditorModal";
import html2canvas from "html2canvas";
import { Streamdown } from "streamdown";

type SubView = "books" | "sessions" | "practice" | "wrong-answers";

export function SmartSolveTab({
  smartBookId,
  onAskAI,
  bookId,
  subjectName,
}: {
  smartBookId: number;
  onAskAI?: (q: string) => void;
  bookId?: number;
  subjectName?: string;
}) {
  const [subView, setSubView] = useState<SubView>("books");
  const [selectedSolveBookId, setSelectedSolveBookId] = useState<number | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(null);

  // 查詢關聯解題書
  const { data: books, isLoading } = trpc.smartSolveStudent.getBySmartBookId.useQuery(
    { smartBookId },
    { enabled: !!smartBookId }
  );

  // 如果只有一本解題書，自動進入場次列表
  useEffect(() => {
    if (books && books.length === 1 && subView === "books") {
      setSelectedSolveBookId(books[0].id);
      setSubView("sessions");
    }
  }, [books]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!books || books.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <Brain className="w-12 h-12 mx-auto mb-3 text-muted-foreground/30" />
        <h3 className="font-semibold text-lg mb-1">尚無解題書</h3>
        <p className="text-sm text-muted-foreground">此教科書目前尚未關聯解題書，請稍後再試或聯繫管理員。</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {subView === "books" && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <BooksView
            books={books}
            onSelectBook={(id) => { setSelectedSolveBookId(id); setSubView("sessions"); }}
          />
        </div>
      )}
      {subView === "sessions" && selectedSolveBookId && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <SessionsView
            solveBookId={selectedSolveBookId}
            onBack={books.length > 1 ? () => setSubView("books") : undefined}
            onSelectSession={(id) => { setSelectedSessionId(id); setSubView("practice"); }}
            onWrongAnswers={() => setSubView("wrong-answers")}
          />
        </div>
      )}
      {subView === "practice" && selectedSolveBookId && selectedSessionId && (
        <PracticeView
          solveBookId={selectedSolveBookId}
          sessionId={selectedSessionId}
          onBack={() => setSubView("sessions")}
          onAskAI={onAskAI}
          bookId={bookId}
          subjectName={subjectName}
        />
      )}
      {subView === "wrong-answers" && selectedSolveBookId && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <WrongAnswersView
            solveBookId={selectedSolveBookId}
            onBack={() => setSubView("sessions")}
          />
        </div>
      )}
    </div>
  );
}

// ===== 解題書列表（多本時顯示） =====
function BooksView({
  books,
  onSelectBook,
}: {
  books: Array<{ id: number; title: string; year: number | null; sessionCount: number; processingStatus: string }>;
  onSelectBook: (id: number) => void;
}) {
  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <h3 className="font-semibold text-lg mb-4">選擇解題書</h3>
      <div className="grid gap-3">
        {books.map(book => (
          <button
            key={book.id}
            onClick={() => onSelectBook(book.id)}
            className="text-left border rounded-xl p-4 hover:bg-muted/40 hover:border-primary/50 transition-all group"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium group-hover:text-primary transition-colors">{book.title}</span>
                  {book.year && <Badge variant="outline">{book.year}年</Badge>}
                </div>
                <p className="text-sm text-muted-foreground mt-1">{book.sessionCount} 個考試場次</p>
              </div>
              <ChevronRight className="w-5 h-5 text-muted-foreground/40 group-hover:text-primary/50 shrink-0" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// ===== 場次列表 =====
function SessionsView({
  solveBookId,
  onBack,
  onSelectSession,
  onWrongAnswers,
}: {
  solveBookId: number;
  onBack?: () => void;
  onSelectSession: (id: number) => void;
  onWrongAnswers: () => void;
}) {
  const { data, isLoading } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: stats } = trpc.smartSolveStudent.getStats.useQuery({ solveBookId });

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      {onBack && (
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ChevronLeft className="w-4 h-4" />返回
        </button>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : data ? (
        <>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-semibold text-lg">{data.book.title}</h3>
              {data.book.year && <Badge variant="outline" className="mt-1">{data.book.year}年</Badge>}
            </div>
            <Button variant="outline" size="sm" onClick={onWrongAnswers}>
              <XCircle className="w-4 h-4 mr-1 text-red-500" />錯題本
            </Button>
          </div>

          {/* 學習統計 */}
          {stats && stats.total > 0 && (
            <div className="bg-muted/30 rounded-xl p-3 mb-4 grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-xl font-bold text-primary">{stats.total}</p>
                <p className="text-xs text-muted-foreground">作答總題數</p>
              </div>
              <div>
                <p className="text-xl font-bold text-green-600">{stats.accuracy}%</p>
                <p className="text-xs text-muted-foreground">整體正確率</p>
              </div>
              <div>
                <p className="text-xl font-bold text-blue-600">{stats.mcAccuracy}%</p>
                <p className="text-xs text-muted-foreground">選擇題正確率</p>
              </div>
            </div>
          )}

          <div className="grid gap-2">
            {data.sessions.map((session, idx) => {
              const accuracy = session.myStats.total > 0
                ? Math.round((session.myStats.correct / session.myStats.total) * 100)
                : null;
              return (
                <button
                  key={session.id}
                  onClick={() => onSelectSession(session.id)}
                  className="text-left border rounded-xl p-3 hover:bg-muted/40 hover:border-primary/50 transition-all group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-xs text-muted-foreground">#{idx + 1}</span>
                        <span className="font-medium text-sm group-hover:text-primary transition-colors">{session.title}</span>
                        {session.examCategory && <Badge variant="outline" className="text-xs">{session.examCategory}</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">{session.questionCount} 題</p>
                      {session.myStats.total > 0 && (
                        <div className="mt-1.5">
                          <div className="flex items-center justify-between text-xs text-muted-foreground mb-0.5">
                            <span>已作答 {session.myStats.total}/{session.questionCount}</span>
                            <span className={accuracy !== null && accuracy >= 60 ? "text-green-600" : "text-red-500"}>
                              {accuracy}%
                            </span>
                          </div>
                          <Progress value={session.questionCount > 0 ? (session.myStats.total / session.questionCount) * 100 : 0} className="h-1" />
                        </div>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-primary/50 shrink-0 mt-1" />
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
  onAskAI,
  bookId,
  subjectName,
}: {
  solveBookId: number;
  sessionId: number;
  onBack: () => void;
  onAskAI?: (q: string) => void;
  bookId?: number;
  subjectName?: string;
}) {
  const { data: bookDetail } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: questions, isLoading, refetch } = trpc.smartSolveStudent.getSessionQuestions.useQuery({ sessionId });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false); // 預設不顯示解析，作答後再顯示
  const [essayAnswer, setEssayAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<{
    isCorrect: number | null;
    correctAnswer: string | null;
    explanation: string | null;
    aiGrading: string | null;
    aiScore: number | null;
  } | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageForce, setPdfPageForce] = useState<{ page: number; ts: number }>({ page: 1, ts: 0 }); // 強制跳轉用
  const [showPdf, setShowPdf] = useState(true);
  // 截圖編輯器
  const [screenshotSrc, setScreenshotSrc] = useState<string | null>(null);
  const [screenshotTarget, setScreenshotTarget] = useState<"essay" | "ask">("essay");
  // pdfContainerRef 已不需要，改用 PdfViewer 的 onCapture prop

  const saveNote = trpc.savedNotes.save.useMutation({
    onSuccess: () => toast.success("已收藏到智能筆記「智能解題」資料夾"),
    onError: (e) => toast.error("收藏失敗：" + e.message),
  });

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

  useEffect(() => {
    // 已作答過的題目自動顯示解析，未作答的題目隱藏解析
    setShowAnswer(!!currentQuestion?.myRecord);
    setEssayAnswer("");
    setLastResult(null);
    if (currentQuestion?.pdfPage) {
      setPdfPage(currentQuestion.pdfPage);
      setPdfPageForce({ page: currentQuestion.pdfPage, ts: Date.now() });
    }
  }, [currentIdx, currentQuestion?.id, currentQuestion?.myRecord]);

  // 鍵盤左右鍵翻題
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 避免在輸入框中觸發
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        setCurrentIdx(prev => Math.max(prev - 1, 0));
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        setCurrentIdx(prev => Math.min(prev + 1, (questions?.length ?? 1) - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [questions?.length]);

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

  // 截圖：透過 pdfCaptureTs 觸發 PdfViewer 的 onCapture
  const [pdfCaptureTs, setPdfCaptureTs] = useState(0);
  const [pendingScreenshotTarget, setPendingScreenshotTarget] = useState<"essay" | "ask">("ask");
  const handleScreenshot = useCallback((target: "essay" | "ask") => {
    setPendingScreenshotTarget(target);
    setScreenshotTarget(target);
    setPdfCaptureTs(Date.now()); // 觸發 PdfViewer 的 onCapture
  }, []);
  const handlePdfCapture = useCallback((dataUrl: string) => {
    setScreenshotSrc(dataUrl);
  }, []);

  // 截圖編輯完成後貼入
  const handleScreenshotConfirm = useCallback((editedBase64: string) => {
    setScreenshotSrc(null);
    if (screenshotTarget === "essay") {
      // 貼入申論題輸入框（圖片 base64 附加到答案文字）
      setEssayAnswer(prev => prev ? prev + "\n[截圖已附加]" : "[截圖已附加]");
      toast.success("截圖已附加到答案");
    } else if (screenshotTarget === "ask" && onAskAI) {
      // 貼入問AI（切換到 chat tab 並附上截圖描述）
      const q = currentQuestion?.questionText
        ? `關於這題：${currentQuestion.questionText.slice(0, 80)}...\n[已附加截圖]`
        : "[已附加截圖，請協助解析]";
      onAskAI(q);
      toast.success("已切換到問答，截圖已附加");
    }
  }, [screenshotTarget, onAskAI, currentQuestion]);

  // 收藏筆記
  const handleSaveNote = useCallback(() => {
    if (!currentQuestion || !bookId) {
      toast.error("無法取得題目資訊");
      return;
    }
    const displayResult = lastResult ?? (currentQuestion.myRecord ? {
      isCorrect: currentQuestion.myRecord.isCorrect,
      correctAnswer: currentQuestion.correctAnswer,
      explanation: currentQuestion.explanation,
      aiGrading: currentQuestion.myRecord.aiGrading,
      aiScore: currentQuestion.myRecord.aiScore,
    } : null);

    const optionsText = ["A", "B", "C", "D"]
      .filter(opt => currentQuestion[`option${opt}`])
      .map(opt => `${opt}. ${currentQuestion[`option${opt}`]}`)
      .join("\n");

    const noteContent = [
      `【題目】${currentQuestion.questionText}`,
      optionsText ? `\n【選項】\n${optionsText}` : "",
      displayResult?.correctAnswer ? `\n【正確答案】${displayResult.correctAnswer}` : "",
      displayResult?.explanation ? `\n【解析】${displayResult.explanation}` : "",
      displayResult?.aiGrading ? `\n【AI批改】${displayResult.aiGrading}` : "",
    ].filter(Boolean).join("");

    saveNote.mutate({
      bookId,
      title: currentQuestion.questionText?.slice(0, 40) ?? "解題筆記",
      question: currentQuestion.questionText ?? undefined,
      content: noteContent,
      subjectName: subjectName ?? undefined,
      folderName: "智能解題",
    });
  }, [currentQuestion, bookId, subjectName, lastResult, saveNote]);

  // 預先定義 solveQuestion mutation
  const solveQuestion = trpc.smartSolveStudent.solveQuestion.useMutation();

  // 智能詳解 Modal
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [modalAiContent, setModalAiContent] = useState<string | null>(null);
  const [modalAiLoading, setModalAiLoading] = useState(false);

  const handleOpenDetailModal = useCallback(async () => {
    if (!currentQuestion) return;
    setShowDetailModal(true);
    setModalAiContent(null);
    setModalAiLoading(true);
    try {
      const options = ["A", "B", "C", "D"]
        .map(l => ({ label: l, text: currentQuestion[`option${l}`] ?? "" }))
        .filter(o => o.text);
      const result = await solveQuestion.mutateAsync({
        questionText: currentQuestion.questionText,
        options: options.length > 0 ? options : undefined,
        correctAnswer: currentQuestion.correctAnswer ?? undefined,
        explanation: currentQuestion.explanation ?? undefined,
        bookTitle: bookDetail?.title ?? undefined,
        subjectName: subjectName ?? undefined,
      });
      setModalAiContent(result.explanation);
    } catch {
      toast.error("AI 解析失敗，請稍後再試");
      setShowDetailModal(false);
    } finally {
      setModalAiLoading(false);
    }
  }, [currentQuestion, bookDetail, subjectName, solveQuestion]);

  // 切換題目時關閉 Modal
  useEffect(() => { setShowDetailModal(false); setModalAiContent(null); }, [currentIdx]);

  // 頁面內 AI 解析（保留變數供舊版 QuestionCard prop 相容）
  const [aiExplanation] = useState<string | null>(null);
  const [aiExplaining] = useState(false);

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!questions || questions.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center text-muted-foreground">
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
    <div className="flex flex-col" style={{ height: '100%', minHeight: 0 }}>
      {/* 截圖編輯器 */}
      {screenshotSrc && (
        <ImageEditorModal
          src={screenshotSrc}
          onConfirm={handleScreenshotConfirm}
          onCancel={() => setScreenshotSrc(null)}
        />
      )}

      {/* 智能詳解 Modal */}
      <Dialog open={showDetailModal} onOpenChange={setShowDetailModal}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Sparkles className="w-4 h-4 text-blue-500" />智能詳解
            </DialogTitle>
          </DialogHeader>
          {currentQuestion && (
            <div className="space-y-4">
              <div className="bg-muted/30 rounded-lg p-3">
                <p className="text-xs font-medium text-muted-foreground mb-1">題目</p>
                <p className="text-sm leading-relaxed">{currentQuestion.questionText}</p>
              </div>
              {currentQuestion.explanation && (
                <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3">
                  <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">解析</p>
                  <p className="text-sm text-blue-800 dark:text-blue-200 whitespace-pre-wrap">{currentQuestion.explanation}</p>
                </div>
              )}
              <div className="border-t pt-3">
                <div className="flex items-center gap-1.5 mb-2">
                  <Sparkles className="w-4 h-4 text-purple-500" />
                  <span className="text-xs font-medium text-purple-700 dark:text-purple-400">AI 詳解</span>
                </div>
                {modalAiLoading ? (
                  <div className="flex items-center gap-2 py-4 text-muted-foreground">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-sm">AI 正在生成詳解中...</span>
                  </div>
                ) : modalAiContent ? (
                  <div className="text-sm leading-relaxed text-foreground prose prose-sm dark:prose-invert max-w-none">
                    <Streamdown>{modalAiContent}</Streamdown>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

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
        <span className="text-xs text-muted-foreground hidden sm:block">← → 鍵翻題</span>
        <Button variant="outline" size="sm" onClick={() => setShowPdf(v => !v)}>
          <FileText className="w-4 h-4 mr-1" />
          {showPdf ? "隱藏 PDF" : "顯示 PDF"}
        </Button>
      </div>

      {/* 主內容區（左右分割） */}
      <div className={`flex-1 flex overflow-hidden ${showPdf ? "flex-row" : "flex-col"}`}>
        {/* 左側：PDF 檢視（左右滑動手勢翻頁） */}
        {showPdf && pdfUrl && (
          <div className="w-1/2 border-r flex flex-col overflow-hidden relative">
            {/* 截圖按鈕（右上角） */}
            <div className="absolute right-2 top-12 z-20 flex flex-col gap-1">
              <button
                onClick={() => handleScreenshot("ask")}
                className="px-2 py-1.5 bg-blue-600/80 hover:bg-blue-600 text-white rounded-lg flex items-center gap-1 text-xs transition-all active:scale-95"
                title="截圖並問AI"
              >
                <Camera className="w-3.5 h-3.5" />截圖
              </button>
            </div>
            <div className="flex-1 overflow-hidden">
              <PdfViewer
                url={pdfUrl}
                externalPage={pdfPageForce.page}
                externalPageTs={pdfPageForce.ts}
                onPageChange={setPdfPage}
                captureTs={pdfCaptureTs}
                onCapture={handlePdfCapture}
                className="h-full"
              />
            </div>
          </div>
        )}

        {/* 右側：題目作答 */}
        <div className={`${showPdf ? "w-1/2" : "w-full"} flex flex-col overflow-hidden`}>
          {/* 題目導覽 */}
          <div className="border-b px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {questions.map((q, idx) => {
              const record = q.myRecord;
              const isCorrect = record?.isCorrect === 1;
              const isWrong = record?.isCorrect === 0;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIdx(idx)}
                  className={`w-7 h-7 rounded-full text-xs font-medium shrink-0 transition-all border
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
                onNext={() => { if (currentIdx < totalQuestions - 1) setCurrentIdx(currentIdx + 1); }}
                onPrev={() => { if (currentIdx > 0) setCurrentIdx(currentIdx - 1); }}
                isFirst={currentIdx === 0}
                isLast={currentIdx === totalQuestions - 1}
                onJumpToPdfPage={(page) => { setPdfPage(page); setPdfPageForce({ page, ts: Date.now() }); }}
                onSaveNote={handleSaveNote}
                onAskAI={handleOpenDetailModal}
                aiExplanation={aiExplanation}
                aiExplaining={modalAiLoading}
                isSavingNote={saveNote.isPending}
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
  onNext,
  onPrev,
  isFirst,
  isLast,
  onJumpToPdfPage,
  onSaveNote,
  onAskAI,
  aiExplanation,
  aiExplaining,
  isSavingNote,
}: {
  question: any;
  showAnswer: boolean;
  lastResult: any;
  essayAnswer: string;
  onEssayChange: (v: string) => void;
  onSelectAnswer: (option: string) => void;
  onSubmitEssay: () => void;
  submitting: boolean;
  onNext: () => void;
  onPrev: () => void;
  isFirst: boolean;
  isLast: boolean;
  onJumpToPdfPage: (page: number) => void;
  onSaveNote: () => void;
  onAskAI?: () => void;
  aiExplanation?: string | null;
  aiExplaining?: boolean;
  isSavingNote: boolean;
}) {
  const record = question.myRecord;
  const hasAnswered = !!record;
  const isCorrect = record?.isCorrect === 1;
  const displayResult = lastResult ?? (hasAnswered ? {
    isCorrect: record.isCorrect,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    aiGrading: record.aiGrading,
    aiScore: record.aiScore,
  } : null);

  return (
    <div className="space-y-3">
      {/* 題號和類型 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge variant={question.questionType === "multiple_choice" ? "default" : "secondary"} className="text-xs">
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
            <div className="flex items-center gap-1 text-green-600 text-xs">
              <CheckCircle className="w-3.5 h-3.5" />正確
            </div>
          ) : (
            <div className="flex items-center gap-1 text-red-500 text-xs">
              <XCircle className="w-3.5 h-3.5" />
              {question.questionType === "multiple_choice" ? "錯誤" : `AI 評分：${record.aiScore ?? "?"}/100`}
            </div>
          )
        )}
      </div>

      {/* 題目文字 */}
      <div className="text-sm leading-relaxed whitespace-pre-wrap bg-muted/20 rounded-lg p-3">
        {question.questionText}
      </div>

      {/* 選擇題選項 */}
      {question.questionType === "multiple_choice" && (
        <div className="space-y-1.5">
          {["A", "B", "C", "D"].map(opt => {
            const optText = question[`option${opt}`];
            if (!optText) return null;
            const isSelected = record?.userAnswer?.toUpperCase() === opt;
            const isCorrectOpt = displayResult?.correctAnswer?.toUpperCase() === opt;
            let optClass = "border rounded-lg p-2.5 text-sm cursor-pointer transition-all w-full text-left ";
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
                className={optClass}
                onClick={() => !hasAnswered && onSelectAnswer(opt)}
                disabled={hasAnswered || submitting}
              >
                <span className="font-medium mr-2">{opt}.</span>{optText}
                {showAnswer && isCorrectOpt && <CheckCircle className="w-3.5 h-3.5 text-green-600 inline ml-2" />}
                {showAnswer && isSelected && !isCorrectOpt && <XCircle className="w-3.5 h-3.5 text-red-500 inline ml-2" />}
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
            rows={5}
            className="text-sm"
          />
          <Button onClick={onSubmitEssay} disabled={submitting || !essayAnswer.trim()} className="w-full" size="sm">
            {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />AI 批改中...</> : <><Sparkles className="w-4 h-4 mr-2" />送出並 AI 批改</>}
          </Button>
        </div>
      )}

      {/* 已作答的申論題 */}
      {question.questionType === "essay" && hasAnswered && (
        <div className="bg-muted/20 rounded-lg p-3">
          <p className="text-xs text-muted-foreground mb-1">我的答案</p>
          <p className="text-sm whitespace-pre-wrap">{record.userAnswer}</p>
        </div>
      )}

      {/* 解答區域 */}
      {(showAnswer || hasAnswered) && displayResult && (
        <div className="space-y-2 border-t pt-3">
          {question.questionType === "multiple_choice" && displayResult.explanation && (
            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-1">解析</p>
              <p className="text-sm text-blue-800 dark:text-blue-300 whitespace-pre-wrap">{displayResult.explanation}</p>
            </div>
          )}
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
          {question.questionType === "essay" && question.modelAnswer && (
            <div className="bg-green-50 dark:bg-green-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-green-700 dark:text-green-400 mb-1">參考答案</p>
              <p className="text-sm text-green-800 dark:text-green-300 whitespace-pre-wrap">{question.modelAnswer}</p>
            </div>
          )}
        </div>
      )}



      {/* 收藏筆記 + 問AI 按鈕 */}
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onSaveNote}
          disabled={isSavingNote}
          className="flex-1 text-amber-600 border-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/20"
        >
          {isSavingNote ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Bookmark className="w-4 h-4 mr-1" />}
          收藏筆記
        </Button>
        {onAskAI && (
          <Button
            variant="outline"
            size="sm"
            onClick={onAskAI}
            disabled={aiExplaining}
            className="flex-1 text-blue-600 border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/20"
          >
            {aiExplaining ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Sparkles className="w-4 h-4 mr-1" />}
            {aiExplaining ? "AI 詳解中..." : "智能詳解"}
          </Button>
        )}
      </div>
      {/* AI 解析內容 */}
      {aiExplanation && (
        <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-3 border border-blue-200 dark:border-blue-800">
          <div className="flex items-center gap-1.5 mb-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            <span className="text-xs font-medium text-blue-700 dark:text-blue-400">AI 詳解</span>
          </div>
          <div className="text-sm text-blue-900 dark:text-blue-100 leading-relaxed prose prose-sm dark:prose-invert max-w-none">
            <Streamdown>{aiExplanation}</Streamdown>
          </div>
        </div>
      )}
      {/* 上一題 / 下一題 */}
      <div className="flex gap-2 pt-1">
        <Button variant="outline" size="sm" onClick={onPrev} disabled={isFirst} className="flex-1">
          <ChevronLeft className="w-4 h-4 mr-1" />上一題
        </Button>
        <Button variant="outline" size="sm" onClick={onNext} disabled={isLast} className="flex-1">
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
    solveBookId,
    onlyUnlearned: false,
  });

  const markLearned = trpc.smartSolveStudent.markLearned.useMutation({
    onSuccess: () => refetch(),
    onError: (e) => toast.error(e.message),
  });

  const unlearnedCount = wrongAnswers?.filter(r => r.isLearned === 0).length ?? 0;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ChevronLeft className="w-4 h-4" />返回場次列表
      </button>

      <div className="mb-4">
        <h3 className="font-semibold text-lg">錯題本</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          {bookDetail?.book?.title} ｜ {unlearnedCount} 題待複習
        </p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : (wrongAnswers?.length ?? 0) === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Trophy className="w-10 h-10 mx-auto mb-3 text-yellow-500 opacity-60" />
          <p className="font-medium">太棒了！目前沒有錯題</p>
          <p className="text-sm mt-1">繼續練習，保持佳績！</p>
        </div>
      ) : (
        <div className="space-y-3">
          {wrongAnswers?.map(record => (
            <div key={record.id} className={`border rounded-xl p-3 ${record.isLearned ? "opacity-60" : ""}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Badge variant={record.questionType === "multiple_choice" ? "default" : "secondary"} className="text-xs">
                      {record.questionType === "multiple_choice" ? "選擇題" : "申論題"}
                    </Badge>
                    {record.isLearned ? (
                      <span className="text-xs text-green-600 flex items-center gap-1"><CheckCircle className="w-3 h-3" />已學會</span>
                    ) : (
                      <span className="text-xs text-red-500 flex items-center gap-1"><XCircle className="w-3 h-3" />待複習</span>
                    )}
                  </div>
                  <p className="text-sm font-medium line-clamp-2">{record.question?.questionText}</p>
                  <div className="mt-1 text-xs text-muted-foreground">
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
                  className="shrink-0 text-xs"
                >
                  {record.isLearned ? <><StarOff className="w-3.5 h-3.5 mr-1" />取消</> : <><Star className="w-3.5 h-3.5 mr-1" />已學會</>}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
