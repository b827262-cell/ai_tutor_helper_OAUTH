/**
 * 智能題庫 Tab 元件
 * 嵌入在 TutorChat.tsx 的「智能題庫」Tab 中
 * 功能：依教科書 ID 查詢關聯解題書 → 場次選擇 → 左右分割解題（PDF 對照）→ AI 批改 → 錯題本
 * 新增：鍵盤左右鍵翻題、PDF 大型上下頁按鈕（PAD 友善）、截圖裁切貼入、收藏筆記、問AI
 */
import React, { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { trpc } from "@/lib/trpc";
import { compressImage } from "@/lib/compressImage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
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
  Timer,
  Play,
  RotateCcw,
  Clock,
  Hash,
  PenLine,
  ImagePlus,
  X,
  MapPin,
  Shuffle,
  Search,
  BookmarkPlus,
  Plus,
  StickyNote,
} from "lucide-react";
const PdfViewer = React.lazy(() => import("@/components/PdfViewer"));
import ImageEditorModal from "@/components/ImageEditorModal";
import DrawingCanvas from "@/components/DrawingCanvas";
import html2canvas from "html2canvas";
import { Streamdown } from "streamdown";
import { RichTextRenderer } from "@/components/RichTextRenderer";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { ExternalAIButtons } from "@/components/ExternalAIButtons";
import { EXTERNAL_AIS } from "@/lib/externalAIs";

type SubView = "books" | "sessions" | "practice" | "wrong-answers" | "timed-setup" | "timed-practice";

export function SmartSolveTab({
  smartBookId,
  onAskAI,
  bookId,
  subjectName,
  initialSessionId,
  initialSolveBookId,
  initialQuestionId,
  onSwitchToChapters,
}: {
  smartBookId: number;
  onAskAI?: (q: string) => void;
  bookId?: number;
  subjectName?: string;
  initialSessionId?: number | null;
  initialSolveBookId?: number | null;
  initialQuestionId?: number | null;
  onSwitchToChapters?: (page: number) => void;
}) {
  const [subView, setSubView] = useState<SubView>(
    initialSessionId && initialSolveBookId ? "practice" : "books"
  );
  const [selectedSolveBookId, setSelectedSolveBookId] = useState<number | null>(initialSolveBookId ?? null);
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(initialSessionId ?? null);
  const [timedSessionIds, setTimedSessionIds] = useState<number[]>([]);
  const [timedMinutes, setTimedMinutes] = useState<number>(30);
  const [timedLimitCount, setTimedLimitCount] = useState<number | null>(null);
  const [timedKey, setTimedKey] = useState(0); // 重考時遞增，讓 TimedPracticeView 重新掛載
  const [practiceTypeFilter, setPracticeTypeFilter] = useState<"all" | "multiple_choice" | "essay">("all");

  // 查詢關聯解題書
  const { data: books, isLoading } = trpc.smartSolveStudent.getBySmartBookId.useQuery(
    { smartBookId },
    { enabled: !!smartBookId }
  );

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
            onSelectSession={(id, typeFilter) => { setSelectedSessionId(id); setPracticeTypeFilter(typeFilter ?? "all"); setSubView("practice"); }}
            onWrongAnswers={() => setSubView("wrong-answers")}
            onTimedPractice={() => setSubView("timed-setup")}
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
          typeFilter={practiceTypeFilter}
          initialQuestionId={initialQuestionId}
          onSwitchToChapters={onSwitchToChapters}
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
      {subView === "timed-setup" && selectedSolveBookId && (
        <div className="flex-1 overflow-y-auto min-h-0">
          <TimedPracticeSetupView
            solveBookId={selectedSolveBookId}
            onBack={() => setSubView("sessions")}
            onStart={(sessionIds, minutes, limitCount) => {
              setTimedSessionIds(sessionIds);
              setTimedMinutes(minutes);
              setTimedLimitCount(limitCount);
              setSubView("timed-practice");
            }}
          />
        </div>
      )}
      {subView === "timed-practice" && selectedSolveBookId && (
        <TimedPracticeView
          key={timedKey}
          solveBookId={selectedSolveBookId}
          sessionIds={timedSessionIds}
          totalMinutes={timedMinutes}
          limitCount={timedLimitCount}
          onBack={() => setSubView("sessions")}
          onRetake={() => setTimedKey(k => k + 1)}
          onAskAI={onAskAI}
          bookId={bookId}
          subjectName={subjectName}
        />
      )}
    </div>
  );
}

// ===== 解題書列表（多本時顯示書封卡片） =====
function BooksView({
  books,
  onSelectBook,
}: {
  books: Array<{ id: number; title: string; year: number | null; sessionCount: number; processingStatus: string; coverUrl?: string | null }>;
  onSelectBook: (id: number) => void;
}) {
  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <h3 className="font-semibold text-lg mb-1">選擇解題書</h3>
      <p className="text-sm text-muted-foreground mb-5">點選書封進入考題練習</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {books.map(book => (
          <button
            key={book.id}
            onClick={() => onSelectBook(book.id)}
            className="group text-left rounded-2xl overflow-hidden border hover:border-primary/60 hover:shadow-md transition-all bg-card"
          >
            {/* 書封圖 */}
            <div className="relative w-full aspect-[3/4] bg-muted overflow-hidden">
              {book.coverUrl ? (
                <img
                  src={book.coverUrl}
                  alt={book.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/10 to-primary/5">
                  <BookOpen className="w-10 h-10 text-primary/40" />
                  {book.year && (
                    <span className="text-2xl font-bold text-primary/60">{book.year}</span>
                  )}
                </div>
              )}
              {book.year && (
                <div className="absolute top-2 left-2">
                  <Badge className="text-xs px-1.5 py-0.5">{book.year}年</Badge>
                </div>
              )}
            </div>
            {/* 書名 */}
            <div className="p-3">
              <p className="font-medium text-sm leading-snug group-hover:text-primary transition-colors line-clamp-2">{book.title}</p>
              <p className="text-xs text-muted-foreground mt-1">{book.sessionCount} 個場次</p>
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
  onTimedPractice,
}: {
  solveBookId: number;
  onBack?: () => void;
  onSelectSession: (id: number, typeFilter?: "all" | "multiple_choice" | "essay") => void;
  onWrongAnswers: () => void;
  onTimedPractice?: () => void;
}) {
  const { data, isLoading } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: stats } = trpc.smartSolveStudent.getStats.useQuery({ solveBookId });
  const [searchKeyword, setSearchKeyword] = useState("");
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  // 重考確認對話框狀態
  const [retakeDialog, setRetakeDialog] = useState<{ sessionId: number; sessionTitle: string; typeFilter: "all" | "multiple_choice" | "essay" } | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const resetTimedAnswers = trpc.smartSolveStudent.resetTimedAnswers.useMutation();
  const utils = trpc.useUtils();

  const filteredSessions = data?.sessions.filter(s =>
    !searchKeyword || s.title.toLowerCase().includes(searchKeyword.toLowerCase())
  ) ?? [];

  // 選擇場次時，若有作答紀錄則彈出確認對話框
  const handleSelectSession = (sessionId: number, typeFilter: "all" | "multiple_choice" | "essay" = "all") => {
    const session = data?.sessions.find(s => s.id === sessionId);
    if (!session) return;
    // 若有作答紀錄（myStats.total > 0），彈出確認對話框
    const answeredCount = (session as any).myStats?.total ?? 0;
    if (answeredCount > 0) {
      setRetakeDialog({ sessionId, sessionTitle: session.title, typeFilter });
    } else {
      onSelectSession(sessionId, typeFilter);
    }
  };

  const handleRetake = async () => {
    if (!retakeDialog) return;
    setIsResetting(true);
    try {
      await resetTimedAnswers.mutateAsync({ sessionIds: [retakeDialog.sessionId] });
      await utils.smartSolveStudent.getDetail.invalidate({ solveBookId });
      await utils.smartSolveStudent.getStats.invalidate({ solveBookId });
      toast.success("作答紀錄已清除，開始重考！");
      onSelectSession(retakeDialog.sessionId, retakeDialog.typeFilter);
    } catch {
      toast.error("清除失敗，請稍後再試");
    } finally {
      setIsResetting(false);
      setRetakeDialog(null);
    }
  };

  const handleRandomPractice = () => {
    if (!data || data.sessions.length === 0) return;
    const eligibleSessions = data.sessions.filter(s => s.questionCount > 0);
    if (eligibleSessions.length === 0) { toast.info("目前沒有可練習的題目"); return; }
    const randomSession = eligibleSessions[Math.floor(Math.random() * eligibleSessions.length)];
    const typeFilter = (data.book as any).hideEssayQuestions ? "multiple_choice" : "all";
    toast.success(`隨機選到：${randomSession.title}`);
    handleSelectSession(randomSession.id, typeFilter);
  };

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
            <div className="flex items-center gap-2">
              {onTimedPractice && (
                <Button variant="outline" size="sm" onClick={onTimedPractice} className="text-orange-600 border-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/20">
                  <Timer className="w-4 h-4 mr-1" />計時練習
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={onWrongAnswers}>
                <XCircle className="w-4 h-4 mr-1 text-red-500" />錯題本
              </Button>
            </div>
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

          {/* 搜尋 + 下拉選擇 + 隨機出題 */}
          <div className="flex gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                value={searchKeyword}
                onChange={e => setSearchKeyword(e.target.value)}
                placeholder="搜尋場次名稱..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Select
              value={selectedSessionId}
              onValueChange={(v) => {
                setSelectedSessionId(v);
                const session = data.sessions.find(s => String(s.id) === v);
                if (session) {
                  const typeFilter = (data.book as any).hideEssayQuestions ? "multiple_choice" : "all";
                  handleSelectSession(session.id, typeFilter);
                }
              }}
            >
              <SelectTrigger className="h-8 text-xs w-36 shrink-0">
                <SelectValue placeholder="跳至場次" />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {data.sessions.map((s, idx) => (
                  <SelectItem key={s.id} value={String(s.id)} className="text-xs">#{idx + 1} {s.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-8 text-xs shrink-0 text-purple-600 border-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/20" onClick={handleRandomPractice}>
              <Shuffle className="w-3.5 h-3.5 mr-1" />隨機出題
            </Button>
          </div>

          {filteredSessions.length === 0 && searchKeyword && (
            <p className="text-center text-sm text-muted-foreground py-8">找不到符合「{searchKeyword}」的場次</p>
          )}

        </>
      ) : null}

      {/* 重考確認對話框 */}
      <Dialog open={!!retakeDialog} onOpenChange={(open) => { if (!open) setRetakeDialog(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-orange-500" />
              發現作答紀錄
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <p className="text-sm text-muted-foreground mb-1">場次：<span className="font-medium text-foreground">{retakeDialog?.sessionTitle}</span></p>
            <p className="text-sm text-muted-foreground">此場次已有作答紀錄，請選擇：</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                if (retakeDialog) {
                  onSelectSession(retakeDialog.sessionId, retakeDialog.typeFilter);
                  setRetakeDialog(null);
                }
              }}
            >
              繼續作答（保留紀錄）
            </Button>
            <Button
              className="w-full bg-orange-500 hover:bg-orange-600 text-white"
              onClick={handleRetake}
              disabled={isResetting}
            >
              {isResetting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />清除中...</> : <><RotateCcw className="w-4 h-4 mr-2" />重新開始（清除紀錄）</>}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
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
  typeFilter = "all",
  initialQuestionId,
  onSwitchToChapters,
}: {
  solveBookId: number;
  sessionId: number;
  onBack: () => void;
  onAskAI?: (q: string) => void;
  bookId?: number;
  subjectName?: string;
  typeFilter?: "all" | "multiple_choice" | "essay";
  initialQuestionId?: number | null;
  onSwitchToChapters?: (page: number) => void;
}) {
  const { data: bookDetail } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const { data: questions, isLoading, refetch } = trpc.smartSolveStudent.getSessionQuestions.useQuery({ sessionId });
  const [currentIdx, setCurrentIdx] = useState(0);
  const [initialQuestionApplied, setInitialQuestionApplied] = useState(false);
  const [chapterAnalyzed, setChapterAnalyzed] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false); // 預設不顯示解析，作答後再顯示
  const [essayAnswer, setEssayAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<{
    isCorrect: number | null;
    correctAnswer: string | null;
    explanation: string | null;
    aiGrading: string | null;
    aiScore: number | null;
    helperImageUrl?: string | null;
  } | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageForce, setPdfPageForce] = useState<{ page: number; ts: number }>({ page: 1, ts: 0 }); // 強制跳轉用
  const [showPdf, setShowPdf] = useState(false); // 預設隱藏 PDF
  const [optimisticAnswer, setOptimisticAnswer] = useState<string | null>(null); // 樂觀更新
  // 截圖編輯器
  const [screenshotSrc, setScreenshotSrc] = useState<string | null>(null);
  const [screenshotTarget, setScreenshotTarget] = useState<"essay" | "ask">("essay");
  // 截圖匹入手寫筆記
  const [importToNoteScreenshot, setImportToNoteScreenshot] = useState<string | null>(null);
  // pdfContainerRef 已不需要，改用 PdfViewer 的 onCapture prop

  const practiceUtils = trpc.useUtils();

  const saveNote = trpc.savedNotes.save.useMutation({
    onSuccess: () => toast.success("已收藏到智能筆記「智能題庫」資料夾"),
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

  // 根據題型篩選
  const filteredQuestions = typeFilter === "all"
    ? questions
    : questions?.filter(q => q.questionType === typeFilter);
  const currentQuestion = filteredQuestions?.[currentIdx];
  const pdfUrl = bookDetail?.book?.pdfUrl;

  // 分析考題對應的書本章節（只有在 bookId 存在且 onSwitchToChapters 存在時才啟用）
  const { data: chapterAnalysis, isFetching: chapterAnalyzing } = trpc.smartSolveStudent.analyzeQuestionChapter.useQuery(
    { questionId: currentQuestion?.id ?? 0, bookId: bookId ?? 0, sessionId: sessionId },
    { enabled: !!currentQuestion && !!bookId && !!onSwitchToChapters, staleTime: 5 * 60 * 1000 }
  );

  // 題目載入後，若有 initialQuestionId 則跳到對應題目（只執行一次）
  useEffect(() => {
    if (!initialQuestionApplied && initialQuestionId && filteredQuestions && filteredQuestions.length > 0) {
      const idx = filteredQuestions.findIndex(q => q.id === initialQuestionId);
      if (idx >= 0) {
        setCurrentIdx(idx);
      }
      setInitialQuestionApplied(true);
    }
  }, [filteredQuestions, initialQuestionId, initialQuestionApplied]);

  useEffect(() => {
    // 已作答過的題目自動顯示解析，未作答的題目隱藏解析
    setShowAnswer(!!currentQuestion?.myRecord);
    setEssayAnswer("");
    setLastResult(null);
    setOptimisticAnswer(null); // 切換題目時清除樂觀更新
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
        setCurrentIdx(prev => Math.min(prev + 1, (filteredQuestions?.length ?? 1) - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [filteredQuestions?.length]);

  const handleSelectAnswer = (option: string) => {
    if (showAnswer || submitting) return;
    setSubmitting(true);
    setOptimisticAnswer(option); // 樂觀更新：立即顯示選中狀態
    submitAnswer.mutate({ questionId: currentQuestion!.id, userAnswer: option });
  };

  const handleSubmitEssay = (helperImageDataUrls?: string[]) => {
    // 有輔助圖時，文字答案可為空；純文字時必須有內容
    const hasImages = helperImageDataUrls && helperImageDataUrls.length > 0;
    if (!hasImages && !essayAnswer.trim()) return toast.error("請輸入答案");
    if (showAnswer || submitting) return;
    setSubmitting(true);
    submitAnswer.mutate({
      questionId: currentQuestion!.id,
      userAnswer: essayAnswer.trim() || "（含輔助圖）",
      helperImageDataUrls: hasImages ? helperImageDataUrls : undefined,
    });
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
  const handleScreenshotConfirm = useCallback((editedBase64: string, action?: "note" | "ask") => {
    setScreenshotSrc(null);
    if (action === "note") {
      // 匹入手寫筆記
      setImportToNoteScreenshot(editedBase64);
      setShowDrawingCanvas(true);
      toast.success("截圖已載入手寫筆記");
    } else if (action === "ask" && onAskAI) {
      const q = currentQuestion?.questionText
        ? `關於這題：${currentQuestion.questionText.slice(0, 80)}...\n[已附加截圖]`
        : "[已附加截圖，請協助解析]";
      onAskAI(q);
      toast.success("已切換到問答，截圖已附加");
    } else if (!action) {
      // 舊逻輯相容
      if (screenshotTarget === "essay") {
        setEssayAnswer(prev => prev ? prev + "\n[截圖已附加]" : "[截圖已附加]");
        toast.success("截圖已附加到答案");
      } else if (screenshotTarget === "ask" && onAskAI) {
        const q = currentQuestion?.questionText
          ? `關於這題：${currentQuestion.questionText.slice(0, 80)}...\n[已附加截圖]`
          : "[已附加截圖，請協助解析]";
        onAskAI(q);
        toast.success("已切換到問答，截圖已附加");
      }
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
      folderName: "智能題庫",
    });
  }, [currentQuestion, bookId, subjectName, lastResult, saveNote]);

  // 預先定義 solveQuestion mutation
  const solveQuestion = trpc.smartSolveStudent.solveQuestion.useMutation();

  // 智能詳解（直接顯示在卡片下方）
  const [inlineAiContent, setInlineAiContent] = useState<string | null>(null);
  const [inlineAiLoading, setInlineAiLoading] = useState(false);

  const handleOpenDetailModal = useCallback(async () => {
    if (!currentQuestion) return;
    // 如果已有內容就不重複呼叫
    if (inlineAiContent) return;
    setInlineAiContent(null);
    setInlineAiLoading(true);
    try {
      const options = ["A", "B", "C", "D"]
        .map(l => ({ label: l, text: currentQuestion[`option${l}`] ?? "" }))
        .filter(o => o.text);
      const result = await solveQuestion.mutateAsync({
        questionId: currentQuestion.id,
        questionText: currentQuestion.questionText,
        options: options.length > 0 ? options : undefined,
        correctAnswer: currentQuestion.correctAnswer ?? undefined,
        explanation: currentQuestion.explanation ?? undefined,
        bookTitle: bookDetail?.title ?? undefined,
        subjectName: subjectName ?? undefined,
      });
      setInlineAiContent(result.explanation);
    } catch {
      toast.error("AI 解析失敗，請稍後再試");
    } finally {
      setInlineAiLoading(false);
    }
  }, [currentQuestion, bookDetail, subjectName, solveQuestion, inlineAiContent]);

  // 切換題目時清除 AI 詳解
  useEffect(() => { setInlineAiContent(null); setInlineAiLoading(false); }, [currentIdx]);

  const aiExplanation = inlineAiContent;
  const aiExplaining = inlineAiLoading;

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
  const totalQuestions = filteredQuestions?.length ?? 0;
  const answeredCount = filteredQuestions?.filter(q => q.myRecord).length ?? 0;
  const correctCount = filteredQuestions?.filter(q => q.myRecord?.isCorrect === 1).length ?? 0;
  const typeFilterLabel = typeFilter === "multiple_choice" ? "選擇題" : typeFilter === "essay" ? "申論題" : null;

  return (
    <div className="flex flex-col" style={{ height: '100%', minHeight: 0 }}>
      {/* 截圖編輯器 */}
      {screenshotSrc && (
        <ImageEditorModal
          src={screenshotSrc}
          onConfirm={handleScreenshotConfirm}
          onCancel={() => setScreenshotSrc(null)}
          showActionChoice={true}
        />
      )}

      {/* 頂部工具列 */}
      <div className="border-b px-4 py-2 flex items-center gap-3 bg-background shrink-0">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />返回
        </button>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium truncate">{session?.title ?? "練習"}</span>
          {typeFilterLabel && (
            <span className="text-xs px-1.5 py-0.5 rounded-full bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 shrink-0">{typeFilterLabel}</span>
          )}
          <span className="text-xs text-muted-foreground ml-1">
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
        {/* 左側：PDF 檢視（左右滑動手勢翻頁） */}
        {showPdf && pdfUrl && (
          <div className="w-1/2 border-r flex flex-col overflow-hidden relative">
            {/* 截圖按鈕已隱藏 */}
            <div className="flex-1 overflow-hidden">
              <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
                <PdfViewer
                  url={pdfUrl}
                  externalPage={pdfPageForce.page}
                  externalPageTs={pdfPageForce.ts}
                  onPageChange={setPdfPage}
                  captureTs={pdfCaptureTs}
                  onCapture={handlePdfCapture}
                  className="h-full"
                />
              </Suspense>
            </div>
          </div>
        )}

        {/* 右側：題目作答 */}
        <div className={`${showPdf ? "w-1/2" : "w-full"} flex flex-col overflow-hidden`}>
          {/* 題目導覽 */}
          <div className="border-b px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {(filteredQuestions ?? []).map((q, idx) => {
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
            <div className={showPdf ? "" : "max-w-3xl mx-auto"}>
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
                aiExplaining={aiExplaining}
                isSavingNote={saveNote.isPending}
                optimisticAnswer={optimisticAnswer}
                chapterTitle={chapterAnalysis?.chapterTitle ?? null}
                chapterStartPage={chapterAnalysis?.startPage ?? null}
                chapterReason={chapterAnalysis?.reason ?? null}
                chapterMatchMethod={chapterAnalysis?.matchMethod ?? null}
                chapterAnalyzing={chapterAnalyzing}
                onSwitchToChapters={onSwitchToChapters}
                bookId={bookId}
                utils={practiceUtils}
              />
            )}
            </div>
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
  optimisticAnswer,
  chapterTitle,
  chapterStartPage,
  chapterReason,
  chapterMatchMethod,
  chapterAnalyzing,
  onSwitchToChapters,
  bookId,
  utils,
}: {
  question: any;
  showAnswer: boolean;
  lastResult: any;
  essayAnswer: string;
  onEssayChange: (v: string) => void;
  onSelectAnswer: (option: string) => void;
  onSubmitEssay: (helperImageDataUrls?: string[]) => void;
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
  optimisticAnswer?: string | null;
  chapterTitle?: string | null;
  chapterStartPage?: number | null;
  chapterReason?: string | null;
  chapterMatchMethod?: 'page' | 'session' | 'llm' | null;
  chapterAnalyzing?: boolean;
  onSwitchToChapters?: (page: number) => void;
  bookId?: number;
  utils?: any;
}) {
  const record = question.myRecord;
  const hasAnswered = !!record;
  const [showAiPopup, setShowAiPopup] = useState(false);
  const [aiPopupText, setAiPopupText] = useState('');

  // 組合題目文字的輔助函式
  const buildAiPopupText = useCallback(() => {
    const plainText = (question.questionText ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    const optionsText = ['A','B','C','D'].map((o: string) => {
      const t = (question[`option${o}`] ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
      return t ? `(${o})${t}` : null;
    }).filter(Boolean).join('  ');
    return [plainText, optionsText].filter(Boolean).join('\n');
  }, [question.questionText, question.optionA, question.optionB, question.optionC, question.optionD]);

  // 切換題目時關閉問 AI 面板（已在上下一題按鈕的 onClick 中處理）

  // ===== 貼回筆記 state（多卡片模式）=====
  type PNCard = { id: string; title: string; aiKey: string; content: string; saving: boolean; saved: boolean; };
  const [showPasteNote, setShowPasteNote] = useState(false);
  const [pnCards, setPnCards] = useState<PNCard[]>(() => [{ id: '1', title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
  const [pnActiveId, setPnActiveId] = useState<string>('1');
  const pnGroupIdRef = React.useRef<string | null>(null);
  const getOrCreatePnGroupId = () => {
    if (pnGroupIdRef.current) return pnGroupIdRef.current;
    const newId = `pn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    pnGroupIdRef.current = newId;
    return newId;
  };
  const resetPnGroupId = () => { pnGroupIdRef.current = null; };
  const [pnShowCompare, setPnShowCompare] = useState(false);
  const [pnCompareResult, setPnCompareResult] = useState<string | null>(null);
  const [pnCompareLoading, setPnCompareLoading] = useState(false);
  const [pnCompareSaved, setPnCompareSaved] = useState(false);
  const [pnCompareQuestionText, setPnCompareQuestionText] = useState('');
  const [pnEditingQuestion, setPnEditingQuestion] = useState(false);
  const pnActiveCard = pnCards.find(c => c.id === pnActiveId) ?? pnCards[0] ?? null;
  const compareAiMutation = trpc.tutorChat.compareAiAnswers.useMutation();
  const pasteNoteMutation = trpc.savedNotes.save.useMutation({
    onError: () => toast.error('儲存失敗，請稍後再試'),
  });
  const handleSavePnCard = (card: PNCard) => {
    if (!card.content.trim() || !bookId) return;
    setPnCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: true } : c));
    const aiLabel = EXTERNAL_AIS.find(a => a.key === card.aiKey)?.label ?? card.aiKey;
    const title = card.title.trim() || `AI 筆記（${aiLabel}）：${new Date().toLocaleDateString('zh-TW')}`;
    const groupId = getOrCreatePnGroupId();
    pasteNoteMutation.mutate({
      bookId,
      title,
      question: question.questionText?.slice(0, 200) ?? undefined,
      content: card.content.trim(),
      aiSource: card.aiKey as any,
      folderName: 'AI 筆記',
      // noteType: undefined → 單獨儲存時不標記為 ai_answer，讓筆記正常出現在「AI 筆記」資料夾
      groupId,
    }, {
      onSuccess: () => {
        setPnCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false, saved: true } : c));
        toast.success(`「${title.slice(0, 20)}」已儲存！`, { duration: 2000 });
        utils?.savedNotes?.list?.invalidate?.();
        utils?.savedNotes?.totalCount?.invalidate?.();
      },
      onError: () => setPnCards(prev => prev.map(c => c.id === card.id ? { ...c, saving: false } : c)),
    });
  };
  const handlePnCompare = async () => {
    const cardsWithContent = pnCards.filter(c => c.content.trim());
    if (cardsWithContent.length < 2) { toast.error('請至少貼入 2 個 AI 的回答才能比較'); return; }
    setPnCompareLoading(true); setPnShowCompare(true); setPnCompareResult(null); setPnCompareSaved(false);
    try {
      const prompt = cardsWithContent.map(c => {
        const aiLabel = EXTERNAL_AIS.find(a => a.key === c.aiKey)?.label ?? c.aiKey;
        return `《${aiLabel}》\n${c.content.trim()}`;
      }).join('\n\n---\n\n');
      const result = await compareAiMutation.mutateAsync({
        answers: prompt,
        questionText: pnCompareQuestionText.slice(0, 500) || question.questionText?.slice(0, 500) || undefined,
        standardAnswer: question.correctAnswer ?? undefined,
      });
      setPnCompareResult(result);
    } catch { setPnCompareResult('比較分析失敗，請稍後再試。'); }
    finally { setPnCompareLoading(false); }
  };
  const handleSavePnCompare = async () => {
    if (!pnCompareResult || !bookId) return;
    setPnCompareSaved(true);
    const dateStr = new Date().toLocaleDateString('zh-TW');
    const groupId = getOrCreatePnGroupId();
    const cardsWithContent = pnCards.filter(c => c.content.trim());
    try {
      // 先儲存各 AI 個別回答（同一 groupId，folderName: 比較分析）
      for (const card of cardsWithContent) {
        const aiLabel = EXTERNAL_AIS.find(a => a.key === card.aiKey)?.label ?? card.aiKey;
        const cardTitle = card.title.trim() || `${aiLabel}：${dateStr}`;
        await new Promise<void>((resolve, reject) => {
          pasteNoteMutation.mutate({
            bookId,
            title: cardTitle,
            question: question.questionText?.slice(0, 200) ?? undefined,
            content: card.content.trim(),
            aiSource: card.aiKey as any,
            folderName: '比較分析',
            noteType: 'ai_answer',
            groupId,
          }, { onSuccess: () => resolve(), onError: () => reject() });
        });
      }
      // 再儲存比較分析結果
      await new Promise<void>((resolve, reject) => {
        pasteNoteMutation.mutate({
          bookId,
          title: `比較分析：${dateStr}`,
          question: question.questionText?.slice(0, 200) ?? undefined,
          content: pnCompareResult,
          aiSource: null,
          folderName: '比較分析',
          noteType: 'compare',
          groupId,
        }, { onSuccess: () => resolve(), onError: () => reject() });
      });
      toast.success('比較分析已儲存！', { duration: 2000 });
      utils?.savedNotes?.list?.invalidate?.();
      utils?.savedNotes?.totalCount?.invalidate?.();
      // 儲存完成後重置 groupId，下次比較分析會產生新的 groupId
      resetPnGroupId();
    } catch {
      setPnCompareSaved(false);
      toast.error('儲存失敗，請稍後再試');
    }
  };

  // 申論題作答模式：text | drawing | photo
  // 申論題：文字為主，可附加繪圖/拍照輔助
  const [showDrawingCanvas, setShowDrawingCanvas] = useState(false);
  const [essayAttachImages, setEssayAttachImages] = useState<string[]>([]); // 最多5張輔助圖
  const MAX_IMAGES = 5;
  const [pasteEditorSrc, setPasteEditorSrc] = useState<string | null>(null); // 貼上截圖編輯器

  // 壓縮圖片到指定最大寬高和品質
  const compressImage = (dataUrl: string, maxWidth = 1200, quality = 0.75): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;
        if (width > maxWidth) { height = Math.round(height * maxWidth / width); width = maxWidth; }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    });
  };

  const addImage = async (dataUrl: string) => {
    if (essayAttachImages.length >= MAX_IMAGES) { toast.error(`最多只能附加 ${MAX_IMAGES} 張圖`); return; }
    const compressed = await compressImage(dataUrl);
    setEssayAttachImages(prev => [...prev, compressed]);
  };

  const removeImage = (idx: number) => {
    setEssayAttachImages(prev => prev.filter((_, i) => i !== idx));
  };
  const photoInputRef = useRef<HTMLInputElement>(null);

  // 全域 Ctrl+V 監聽：申論題未作答時可直接貼上截圖到輔助圖
  useEffect(() => {
    if (hasAnswered) return; // 已作答則不監聽
    if (question.questionType !== 'essay') return; // 選擇題不需要
    const handlePaste = (e: ClipboardEvent) => {
      // 如果貼上目標是文字輸入框，跳過
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            const reader = new FileReader();
            compressImage(file, 1920, 0.8).then(compressed => {
              setPasteEditorSrc(compressed);
            }).catch(() => {
              const reader = new FileReader();
              reader.onload = ev => { if (ev.target?.result) setPasteEditorSrc(ev.target.result as string); };
              reader.readAsDataURL(file);
            });
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [hasAnswered, question.questionType]);
  const isCorrect = record?.isCorrect === 1;
  const displayResult = lastResult ?? (hasAnswered ? {
    isCorrect: record.isCorrect,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    aiGrading: record.aiGrading,
    aiScore: record.aiScore,
    helperImageUrl: record.helperImageUrl,
  } : null);

  return (
    <div className="space-y-3">
      {/* 貼上截圖編輯器 */}
      {pasteEditorSrc && (
        <ImageEditorModal
          src={pasteEditorSrc}
          onConfirm={(edited) => {
            addImage(edited);
            setPasteEditorSrc(null);
            toast.success('截圖已加入輔助圖');
          }}
          onCancel={() => setPasteEditorSrc(null)}
        />
      )}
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
      <div
        className="text-sm leading-relaxed bg-muted/20 rounded-lg p-3 prose prose-sm max-w-none dark:prose-invert"
        dangerouslySetInnerHTML={{ __html: question.questionText ?? "" }}
      />

      {/* 選擇題選項 */}
      {question.questionType === "multiple_choice" && (
        <div className="space-y-1.5">
          {["A", "B", "C", "D"].map(opt => {
            const optText = question[`option${opt}`];
            if (!optText) return null;
            const isSelected = (record?.userAnswer?.toUpperCase() === opt) || (!hasAnswered && optimisticAnswer === opt);
            const isCorrectOpt = displayResult?.correctAnswer?.toUpperCase() === opt;
            let optClass = "border rounded-lg p-2.5 text-sm cursor-pointer transition-all w-full text-left flex items-start gap-1 ";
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
                <span className="font-medium mr-2 shrink-0">{opt}.</span>
                <span
                  className="flex-1 text-left prose prose-sm max-w-none dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: optText }}
                />
                {showAnswer && isCorrectOpt && <CheckCircle className="w-3.5 h-3.5 text-green-600 inline ml-2 shrink-0" />}
                {showAnswer && isSelected && !isCorrectOpt && <XCircle className="w-3.5 h-3.5 text-red-500 inline ml-2 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
      {/* 申論題輸入：文字為主，繪圖/拍照為輔助附件 */}
      {question.questionType === "essay" && !hasAnswered && (
        <div className="space-y-2">
          {/* 文字輸入框（主要作答） */}
          <Textarea
            value={essayAnswer}
            onChange={e => onEssayChange(e.target.value)}
            placeholder="請輸入您的答案...（可附加手寫圖或拍照作為輔助）"
            rows={5}
            className="text-sm"
            onPaste={e => {
              // 支援 Ctrl+V 貼上圖片
              const items = e.clipboardData?.items;
              if (!items) return;
              for (let i = 0; i < items.length; i++) {
                if (items[i].type.startsWith('image/')) {
                  e.preventDefault();
                  const file = items[i].getAsFile();
                  if (!file) continue;
                  const reader = new FileReader();
                  reader.onload = ev => setEssayAttachImage(ev.target?.result as string);
                  reader.readAsDataURL(file);
                  return;
                }
              }
            }}
          />

          {/* 輔助圖區域：繪圖板 / 拍照 */}
          <div className="border rounded-lg p-2 bg-muted/20">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs text-muted-foreground font-medium">輔助圖（選用，最多{MAX_IMAGES}張）{essayAttachImages.length > 0 && <span className="ml-1 text-primary font-semibold">{essayAttachImages.length}/{MAX_IMAGES}</span>}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowDrawingCanvas(true)}
                  disabled={essayAttachImages.length >= MAX_IMAGES}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    essayAttachImages.length >= MAX_IMAGES ? "opacity-40 cursor-not-allowed bg-muted text-muted-foreground" : "bg-muted text-muted-foreground hover:bg-orange-50 hover:text-orange-600 dark:hover:bg-orange-950/20"
                  }`}
                >
                  <PenLine className="w-3 h-3" />手寫繪圖
                </button>
                <button
                  onClick={() => photoInputRef.current?.click()}
                  disabled={essayAttachImages.length >= MAX_IMAGES}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    essayAttachImages.length >= MAX_IMAGES ? "opacity-40 cursor-not-allowed bg-muted text-muted-foreground" : "bg-muted text-muted-foreground hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-950/20"
                  }`}
                >
                  <ImagePlus className="w-3 h-3" />拍照上傳
                </button>
                <button
                  onClick={async () => {
                    if (essayAttachImages.length >= MAX_IMAGES) { toast.error(`最多只能附加 ${MAX_IMAGES} 張圖`); return; }
                    try {
                      const items = await navigator.clipboard.read();
                      for (const item of items) {
                        const imageType = item.types.find(t => t.startsWith('image/'));
                        if (imageType) {
                          const blob = await item.getType(imageType);
                          const f = new File([blob], 'paste.jpg', { type: blob.type || 'image/jpeg' });
                          compressImage(f, 1920, 0.8).then(compressed => {
                            setPasteEditorSrc(compressed);
                          }).catch(() => {
                            const reader = new FileReader();
                            reader.onload = ev => { if (ev.target?.result) setPasteEditorSrc(ev.target.result as string); };
                            reader.readAsDataURL(blob);
                          });
                          return;
                        }
                      }
                      alert('請先將圖片複製（如截圖後），再點此按鈕貼上。或直接在上方答案框內按 Ctrl+V 貼上。');
                    } catch {
                      alert('請將圖片複製後，在上方答案框內按 Ctrl+V 貼上。');
                    }
                  }}
                  disabled={essayAttachImages.length >= MAX_IMAGES}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    essayAttachImages.length >= MAX_IMAGES ? "opacity-40 cursor-not-allowed bg-muted text-muted-foreground" : "bg-muted text-muted-foreground hover:bg-green-50 hover:text-green-600 dark:hover:bg-green-950/20"
                  }`}
                >
                  <ImagePlus className="w-3 h-3" />貼上截圖
                </button>
              </div>
            </div>

            {/* 輔助圖預覽（多圖） */}
            {essayAttachImages.length > 0 ? (
              <div className="flex flex-wrap gap-2 mt-1">
                {essayAttachImages.map((img, idx) => (
                  <div key={idx} className="relative group">
                    <img
                      src={img}
                      alt={`輔助圖 ${idx + 1}`}
                      className="h-28 w-auto rounded border border-border object-contain bg-muted/20"
                    />
                    <button
                      onClick={() => removeImage(idx)}
                      className="absolute top-0.5 right-0.5 bg-red-500 text-white rounded-full w-4 h-4 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                      title={`移除第 ${idx + 1} 張圖`}
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                    <span className="absolute bottom-0.5 left-0.5 bg-black/50 text-white text-xs rounded px-1">{idx + 1}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground/60 text-center py-2">
                可附加手寫圖表、計算過程或拍照（最多5張），輔助 AI 更準確批改
              </p>
            )}
          </div>

          {/* 隱藏的拍照輸入 */}
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const compressed = await compressImage(file, 1920, 0.8);
                addImage(compressed);
              } catch {
                const reader = new FileReader();
                reader.onload = ev => { if (ev.target?.result) addImage(ev.target.result as string); };
                reader.readAsDataURL(file);
              }
              e.target.value = "";
            }}
          />

          {/* 送出按鈕：文字或輔助圖任一有內容即可送出 */}
          {(essayAnswer.trim() || essayAttachImages.length > 0) && (
            <Button
              onClick={() => {
                if (essayAttachImages.length > 0) {
                  onSubmitEssay(essayAttachImages);
                } else {
                  onSubmitEssay();
                }
              }}
              disabled={submitting}
              className="w-full"
              size="sm"
            >
              {submitting
                ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />AI 批改中...</>
                : <><Sparkles className="w-4 h-4 mr-2" />送出並 AI 批改
                    {essayAttachImages.length > 0 && <span className="ml-1 text-xs opacity-80">(含{essayAttachImages.length}張輔助圖)</span>}
                  </>
              }
            </Button>
          )}

          {/* 全螢幕繪圖板 — fixed overlay */}
          {showDrawingCanvas && (
            <div className="fixed inset-0 z-[200] bg-white dark:bg-zinc-900 flex flex-col">
              <DrawingCanvas
                questionText={question.questionText}
                initialScreenshot={importToNoteScreenshot}
                onSubmit={(dataUrl) => {
                  addImage(dataUrl);
                  setShowDrawingCanvas(false);
                  setImportToNoteScreenshot(null);
                }}
                onCancel={() => {
                  setShowDrawingCanvas(false);
                  setImportToNoteScreenshot(null);
                }}
              />
            </div>
          )}
        </div>
      )}
      {(showAnswer || hasAnswered) && displayResult && (
        <div className="space-y-2 border-t pt-3">
          {/* 解析（選擇題/申論題通用） */}
          {displayResult.explanation && (
            <div className="bg-amber-50 dark:bg-amber-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400 mb-1 flex items-center gap-1">
                <BookOpen className="w-3 h-3" />解析
              </p>
              <div className="text-sm text-foreground leading-relaxed [&_*]:text-sm [&_p]:my-0.5">
                <RichTextRenderer content={displayResult.explanation} />
              </div>
            </div>
          )}
          {question.questionType === "essay" && (displayResult.aiGrading || record?.aiGrading) && (
            <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3">
              <p className="text-xs font-medium text-purple-700 dark:text-purple-400 mb-1 flex items-center gap-1">
                <Sparkles className="w-3 h-3" />AI 批改結果
                {(displayResult.helperImageUrl || record?.helperImageUrl) && (
                  <span className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300">
                    🖼️ 含輔助圖批改
                  </span>
                )}
              </p>
              <div className="text-sm text-purple-800 dark:text-purple-300 prose prose-sm max-w-none prose-p:my-1 prose-p:text-purple-800 dark:prose-p:text-purple-300 prose-strong:text-purple-900 dark:prose-strong:text-purple-200 prose-li:text-purple-800 dark:prose-li:text-purple-300">
                <Streamdown>{displayResult.aiGrading ?? record?.aiGrading ?? ''}</Streamdown>
              </div>
            </div>
          )}
          {question.questionType === "essay" && question.modelAnswer && (
            <div className="bg-white dark:bg-zinc-900 border border-border rounded-lg p-3">
              <p className="text-xs font-medium text-foreground/70 mb-2">參考答案</p>
              <div className="text-sm text-foreground prose prose-sm max-w-none dark:prose-invert prose-p:my-1.5 prose-table:text-xs prose-td:px-2 prose-td:py-1 prose-th:px-2 prose-th:py-1 prose-table:border-collapse [&_table]:w-full [&_table]:border [&_table]:border-border [&_td]:border [&_td]:border-border [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_p]:leading-relaxed [&_img]:max-w-full [&_img]:rounded [&_img]:my-2">
                <RichTextRenderer content={question.modelAnswer} />
              </div>
            </div>
          )}
        </div>
      )}



{/* 回書本查看按鈕已隱藏 */}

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
        {/* 問 AI 按鈕：必須先作答後才能使用 */}
        <div className="flex-1" title={!hasAnswered ? '請先作答再問 AI' : '帶題目到外部 AI 詢問'}>
          <Button
            variant="outline"
            size="sm"
            className="w-full text-blue-600 border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/20 disabled:opacity-40 disabled:cursor-not-allowed"
            disabled={!hasAnswered}
            onClick={() => {
              setAiPopupText(buildAiPopupText());
              setShowAiPopup(prev => !prev);
            }}
          >
            🤖 問 AI
          </Button>
        </div>
      </div>
      {/* 上下一題按鈕 */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          variant="outline"
          size="sm"
          onClick={() => { setShowAiPopup(false); setAiPopupText(''); setShowPasteNote(false); setPnCards([{ id: '1', title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]); setPnActiveId('1'); setPnShowCompare(false); setPnCompareResult(null); resetPnGroupId(); onPrev(); }}
          disabled={isFirst}
          className="flex-1 gap-1"
        >
          <ChevronLeft className="w-4 h-4" />上一題
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => { setShowAiPopup(false); setAiPopupText(''); setShowPasteNote(false); setPnCards([{ id: '1', title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]); setPnActiveId('1'); setPnShowCompare(false); setPnCompareResult(null); resetPnGroupId(); onNext(); }}
          disabled={isLast}
          className="flex-1 gap-1"
        >
          下一題<ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {/* 問 AI 彈出框（可編輯題目文字） */}
      {showAiPopup && (
        <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">🤖 問 AI — 可修改待發送內容：</p>
            <button className="text-xs text-muted-foreground hover:text-foreground px-1" onClick={() => setShowAiPopup(false)}>✕</button>
          </div>
          <textarea
            className="w-full text-xs border border-blue-200 dark:border-blue-700 rounded-lg p-2 bg-white dark:bg-blue-950/50 text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
            rows={5}
            value={aiPopupText}
            onChange={e => setAiPopupText(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <button
              className="text-xs px-2 py-1 rounded border border-blue-300 text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 whitespace-nowrap"
              onClick={() => {
                navigator.clipboard.writeText(aiPopupText).catch(() => {
                  const ta = document.createElement('textarea');
                  ta.value = aiPopupText;
                  document.body.appendChild(ta);
                  ta.select();
                  document.execCommand('copy');
                  document.body.removeChild(ta);
                });
                toast.success('已複製！');
              }}
            >📋 複製</button>
            <div className="flex-1">
              <ExternalAIButtons prompt={aiPopupText} layout="row" size="xs" showAllDefault={true} />
            </div>
          </div>
          {/* 貼回筆記按鈕 */}
          {bookId && (
            <button
              className={`w-full text-xs py-1.5 rounded-lg border font-medium transition-colors ${
                showPasteNote
                  ? 'bg-emerald-500 text-white border-emerald-500'
                  : 'border-emerald-400 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20'
              }`}
              onClick={() => setShowPasteNote(prev => !prev)}
            >
              📝 貼回筆記
            </button>
          )}
        </div>
      )}

      {/* 貼回筆記面板（多卡片模式） */}
      {showAiPopup && showPasteNote && bookId && (
        <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 space-y-2.5">
          {/* 標題列 */}
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">📝 貼回 AI 筆記</p>
            <button className="text-xs text-muted-foreground hover:text-foreground px-1" onClick={() => setShowPasteNote(false)}>✕</button>
          </div>

          {/* 卡片 Tab 列 */}
          {!pnShowCompare && (
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {pnCards.map(card => (
                <button
                  key={card.id}
                  onClick={() => setPnActiveId(card.id)}
                  className={`flex items-center gap-1 text-[10px] px-2 py-1 rounded-t-lg whitespace-nowrap flex-shrink-0 border-b-2 transition-colors ${
                    pnActiveId === card.id
                      ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300 font-medium'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                  {EXTERNAL_AIS.find(a => a.key === card.aiKey)?.label ?? card.aiKey}
                  {pnCards.length > 1 && (
                    <span
                      className="ml-0.5 text-muted-foreground hover:text-red-500 cursor-pointer"
                      onClick={e => { e.stopPropagation(); const newCards = pnCards.filter(c => c.id !== card.id); setPnCards(newCards); if (pnActiveId === card.id) setPnActiveId(newCards[0]?.id ?? ''); }}
                    >×</span>
                  )}
                </button>
              ))}
              {/* 新增按鈕 */}
              <button
                onClick={() => {
                  const newId = Date.now().toString();
                  setPnCards(prev => [...prev, { id: newId, title: '', aiKey: 'google_ai', content: '', saving: false, saved: false }]);
                  setPnActiveId(newId);
                }}
                className="flex items-center gap-0.5 text-[10px] px-2 py-1 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 rounded-lg flex-shrink-0"
              >+ 新增</button>
              {/* 比較分析按鈕 */}
              {pnCards.filter(c => c.content.trim()).length >= 2 && (
                <button
                  onClick={() => {
                    // 帶入題目文字 + 選項（同 buildAiPopupText 邏輯）
                    const plainText = (question.questionText ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
                    const optionsText = ['A','B','C','D'].map((o: string) => {
                      const t = ((question as any)[`option${o}`] ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
                      return t ? `(${o}) ${t}` : null;
                    }).filter(Boolean).join('\n');
                    const fullText = [plainText, optionsText].filter(Boolean).join('\n');
                    setPnShowCompare(true);
                    setPnCompareQuestionText(fullText);
                    setPnCompareResult(null);
                    setPnCompareSaved(false);
                  }}
                  className="flex items-center gap-0.5 text-[10px] px-2 py-1 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/20 rounded-lg flex-shrink-0"
                >✨ 比較分析</button>
              )}
            </div>
          )}

          {/* 比較分析標題列 */}
          {pnShowCompare && (
            <div className="flex items-center gap-2">
              <button onClick={() => setPnShowCompare(false)} className="text-[10px] text-muted-foreground hover:text-foreground">← 返回</button>
              <span className="text-xs font-medium text-purple-700 dark:text-purple-300">✨ AI 比較分析</span>
            </div>
          )}

          {/* 卡片內容 */}
          {!pnShowCompare && pnActiveCard && (
            <div className="space-y-2">
              <input
                type="text"
                value={pnActiveCard.title}
                onChange={e => setPnCards(prev => prev.map(c => c.id === pnActiveCard.id ? { ...c, title: e.target.value } : c))}
                placeholder="筆記標題（如：照1題、重點觀念...）"
                className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-emerald-950/40 text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-400"
              />
              <div>
                <div className="text-[10px] text-muted-foreground mb-1">來源 AI</div>
                <div className="flex flex-wrap gap-1">
                  {EXTERNAL_AIS.filter(a => a.key !== 'google_search' && !a.hidden).map(ai => (
                    <button key={ai.key}
                      className={`text-[10px] px-2 py-0.5 rounded-full font-medium transition-colors border ${
                        pnActiveCard.aiKey === ai.key ? `${ai.color} text-white border-transparent` : 'bg-muted text-muted-foreground border-transparent hover:border-border'
                      }`}
                      onClick={() => setPnCards(prev => prev.map(c => c.id === pnActiveCard.id ? { ...c, aiKey: ai.key } : c))}
                    >{ai.label}</button>
                  ))}
                  <button
                    className={`text-[10px] px-2 py-0.5 rounded-full font-medium transition-colors border ${
                      pnActiveCard.aiKey === 'other' ? 'bg-gray-500 text-white border-transparent' : 'bg-muted text-muted-foreground border-transparent hover:border-border'
                    }`}
                    onClick={() => setPnCards(prev => prev.map(c => c.id === pnActiveCard.id ? { ...c, aiKey: 'other' } : c))}
                  >其他</button>
                </div>
              </div>
              <textarea
                value={pnActiveCard.content}
                onChange={e => setPnCards(prev => prev.map(c => c.id === pnActiveCard.id ? { ...c, content: e.target.value } : c))}
                placeholder="將 AI 回答貼入這裡..."
                className="w-full text-xs p-2 rounded-lg border border-emerald-200 dark:border-emerald-700 bg-white dark:bg-emerald-950/40 text-foreground resize-y focus:outline-none focus:ring-1 focus:ring-emerald-400"
                style={{ minHeight: '120px' }}
              />
              {/* 單獨儲存按鈕 */}
              <button
                onClick={() => handleSavePnCard(pnActiveCard)}
                disabled={!pnActiveCard.content.trim() || pnActiveCard.saving || pnActiveCard.saved}
                className={`w-full py-2 text-xs rounded-lg font-medium transition-colors ${
                  pnActiveCard.saved
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : pnActiveCard.content.trim()
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                    : 'bg-muted text-muted-foreground cursor-not-allowed'
                }`}
              >
                {pnActiveCard.saving ? '儲存中...' : pnActiveCard.saved ? '✓ 已儲存到智能筆記' : '💾 儲存此筆記'}
              </button>
            </div>
          )}

          {/* 比較分析內容 */}
          {pnShowCompare && (
            <div className="space-y-2">
              {/* 題目文字（自動帶入） */}
              {question.questionText && (
                <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/30 p-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] text-muted-foreground">≡ 題目文字</span>
                    <button
                      className="text-[10px] text-purple-500 hover:text-purple-700"
                      onClick={() => setPnEditingQuestion(prev => !prev)}
                    >{pnEditingQuestion ? '完成編輯' : '編輯'}</button>
                  </div>
                  {pnEditingQuestion ? (
                    <textarea
                      value={pnCompareQuestionText}
                      onChange={e => setPnCompareQuestionText(e.target.value)}
                      className="w-full text-xs p-2 rounded border border-gray-200 dark:border-gray-700 bg-transparent text-foreground resize-y focus:outline-none focus:ring-1 focus:ring-purple-400"
                      style={{ minHeight: '80px' }}
                    />
                  ) : (
                  <div className="text-xs text-foreground leading-relaxed">
                    <MarkdownRenderer>{pnCompareQuestionText}</MarkdownRenderer>
                  </div>
                  )}
                </div>
              )}
              {/* 正確答案（自動帶入） */}
              {question.correctAnswer && (
                <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800">
                  <span className="text-[10px] text-green-700 dark:text-green-400 font-medium">✓ 正確答案：</span>
                  <span className="text-xs font-bold text-green-700 dark:text-green-300">{question.correctAnswer}</span>
                </div>
              )}
              {pnCompareLoading && (
                <div className="flex items-center gap-2 py-3 text-muted-foreground text-xs">
                  <Loader2 className="w-4 h-4 animate-spin" />比較分析中...
                </div>
              )}
              {pnCompareResult && !pnCompareLoading && (
                <div className="rounded-lg border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/20 p-3">
                  <div className="text-xs text-purple-700 dark:text-purple-300 leading-relaxed">
                    <MarkdownRenderer>{pnCompareResult}</MarkdownRenderer>
                  </div>
                </div>
              )}
              {!pnCompareResult && !pnCompareLoading && (
                <div className="text-center py-4">
                  <button
                    onClick={handlePnCompare}
                    className="text-sm px-4 py-2 rounded-lg bg-purple-500 text-white hover:bg-purple-600 font-medium"
                  >✨ 開始比較分析</button>
                </div>
              )}
              {pnCompareResult && !pnCompareLoading && (
                <div className="flex gap-2">
                  <button
                    onClick={handleSavePnCompare}
                    disabled={pnCompareSaved}
                    className={`flex-1 py-2 text-sm rounded-lg font-medium transition-colors ${
                      pnCompareSaved ? 'bg-emerald-100 text-emerald-700' : 'bg-emerald-500 text-white hover:bg-emerald-600'
                    }`}
                  >{pnCompareSaved ? '✓ 已儲存' : '儲存比較分析'}</button>
                  <button
                    onClick={handlePnCompare}
                    className="px-3 py-2 text-sm rounded-lg border border-purple-300 text-purple-600 hover:bg-purple-50"
                  >重新分析</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AI 詳解內容：按「智能詳解」後直接顯示在卡片下方 */}
      {(aiExplaining || aiExplanation) && (hasAnswered || showAnswer) && (
        <div className="bg-purple-50 dark:bg-purple-950/30 rounded-lg p-3 border border-purple-100 dark:border-purple-900">
          <div className="flex items-center gap-1.5 mb-2">
            <Sparkles className="w-4 h-4 text-purple-500" />
            <span className="text-xs font-medium text-purple-700 dark:text-purple-400">AI 詳解</span>
          </div>
          {aiExplaining ? (
            <div className="flex items-center gap-2 py-2 text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="text-sm">AI 正在生成詳解中...</span>
            </div>
          ) : (
            <div className="text-sm text-purple-800 dark:text-purple-200 leading-relaxed prose prose-sm dark:prose-invert max-w-none">
              <Streamdown>{aiExplanation!}</Streamdown>
            </div>
          )}
        </div>
      )}

    </div>
  );
}

// ===== 計時練習設定頁 =====
interface TimedPracticeSetupViewProps {
  solveBookId: number;
  onBack: () => void;
  onStart: (sessionIds: number[], minutes: number, limitCount: number | null) => void;
}
function TimedPracticeSetupView({ solveBookId, onBack, onStart }: TimedPracticeSetupViewProps) {
  const { data, isLoading } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [minutes, setMinutes] = useState(30);
  const [limitCount, setLimitCount] = useState<number | null>(null); // null = 不限制

  const sessions = data?.sessions ?? [];
  const readySessions = sessions.filter(s => s.questionCount > 0);

  const toggleSession = (id: number) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const selectAll = () => setSelectedIds(readySessions.map(s => s.id));
  const clearAll = () => setSelectedIds([]);

  const totalQuestions = readySessions
    .filter(s => selectedIds.includes(s.id))
    .reduce((sum, s) => sum + s.questionCount, 0);
  const actualCount = limitCount !== null ? Math.min(limitCount, totalQuestions) : totalQuestions;

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
        <ChevronLeft className="w-4 h-4" />返回
      </button>

      <div className="mb-5">
        <h3 className="font-semibold text-lg flex items-center gap-2">
          <Timer className="w-5 h-5 text-orange-500" />計時練習設定
        </h3>
        <p className="text-sm text-muted-foreground mt-1">選擇要練習的場次，設定作答時間後開始計時</p>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          {/* 時間設定 */}
          <div className="bg-muted/30 rounded-xl p-4 mb-5">
            <p className="text-sm font-medium mb-3 flex items-center gap-2">
              <Clock className="w-4 h-4 text-orange-500" />作答時間設定
            </p>
            <div className="flex flex-wrap gap-2">
              {[15, 20, 30, 45, 60, 90, 120].map(m => (
                <button
                  key={m}
                  onClick={() => setMinutes(m)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                    minutes === m
                      ? "bg-orange-500 text-white border-orange-500"
                      : "border-border hover:border-orange-400 hover:text-orange-600"
                  }`}
                >
                  {m} 分鐘
                </button>
              ))}
            </div>
          </div>

          {/* 場次選擇 */}
          <div className="mb-5">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-medium">選擇場次</p>
              <div className="flex gap-2">
                <button onClick={selectAll} className="text-xs text-primary hover:underline">全選</button>
                <span className="text-xs text-muted-foreground">·</span>
                <button onClick={clearAll} className="text-xs text-muted-foreground hover:underline">清除</button>
              </div>
            </div>
            <div className="grid gap-2">
              {readySessions.map((session, idx) => {
                const isSelected = selectedIds.includes(session.id);
                return (
                  <button
                    key={session.id}
                    onClick={() => toggleSession(session.id)}
                    className={`text-left border rounded-xl p-3 transition-all ${
                      isSelected
                        ? "border-orange-400 bg-orange-50 dark:bg-orange-950/20"
                        : "border-border hover:border-orange-300"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-all ${
                        isSelected ? "border-orange-500 bg-orange-500" : "border-muted-foreground/40"
                      }`}>
                        {isSelected && <CheckCircle className="w-3.5 h-3.5 text-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">#{idx + 1}</span>
                          <span className="font-medium text-sm">{session.title}</span>
                          {session.examCategory && <Badge variant="outline" className="text-xs">{session.examCategory}</Badge>}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">{session.questionCount} 題</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 限制題數 */}
          <div className="bg-muted/30 rounded-xl p-4 mb-5">
            <p className="text-sm font-medium mb-3 flex items-center gap-2">
              <Hash className="w-4 h-4 text-orange-500" />限制題數（隨機抗）
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setLimitCount(null)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                  limitCount === null
                    ? "bg-orange-500 text-white border-orange-500"
                    : "border-border hover:border-orange-400 hover:text-orange-600"
                }`}
              >
                不限制
              </button>
              {[10, 20, 30, 40, 50].map(n => (
                <button
                  key={n}
                  onClick={() => setLimitCount(n)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                    limitCount === n
                      ? "bg-orange-500 text-white border-orange-500"
                      : "border-border hover:border-orange-400 hover:text-orange-600"
                  }`}
                >
                  {n} 題
                </button>
              ))}
            </div>
            {limitCount !== null && totalQuestions > 0 && (
              <p className="text-xs text-muted-foreground mt-2">
                將從 {totalQuestions} 題中隨機抗取 {actualCount} 題
              </p>
            )}
          </div>

          {/* 開始按鈕 */}
          <div className="bg-muted/20 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">
                已選 {selectedIds.length} 個場次，將作答 {actualCount} 題
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">作答時間：{minutes} 分鐘</p>
            </div>
            <Button
              onClick={() => onStart(selectedIds, minutes, limitCount)}
              disabled={selectedIds.length === 0}
              className="bg-orange-500 hover:bg-orange-600 text-white"
            >
              <Play className="w-4 h-4 mr-2" />開始計時
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ===== 計時練習模式 =====
function TimedPracticeView({
  solveBookId,
  sessionIds,
  totalMinutes,
  limitCount,
  onBack,
  onRetake,
  onAskAI,
  bookId,
  subjectName,
}: {
  solveBookId: number;
  sessionIds: number[];
  totalMinutes: number;
  limitCount: number | null;
  onBack: () => void;
  onRetake?: () => void;
  onAskAI?: (q: string) => void;
  bookId?: number;
  subjectName?: string;
}) {
  const { data: bookDetail } = trpc.smartSolveStudent.getDetail.useQuery({ solveBookId });
  // 取得所有選中場次的題目（合併）
  const { data: multiQuestions, isLoading } = trpc.smartSolveStudent.getMultiSessionQuestions.useQuery(
    { sessionIds },
    { enabled: sessionIds.length > 0 }
  );

  // 隨機排序 + 限制題數（只在資料第一次載入時處理一次）
  const [shuffledQuestions, setShuffledQuestions] = useState<typeof multiQuestions>([]);
  useEffect(() => {
    if (multiQuestions && multiQuestions.length > 0 && shuffledQuestions.length === 0) {
      const arr = [...multiQuestions];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      // 限制題數：如果設定了 limitCount，只取前 N 題
      const limited = limitCount !== null ? arr.slice(0, limitCount) : arr;
      setShuffledQuestions(limited);
    }
  }, [multiQuestions]);
  const allQuestions = shuffledQuestions.length > 0 ? shuffledQuestions : (multiQuestions ?? []);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [essayAnswer, setEssayAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState<any>(null);
  const [timeLeft, setTimeLeft] = useState(totalMinutes * 60); // 秒
  const [isFinished, setIsFinished] = useState(false);
  const [showPdf, setShowPdf] = useState(false); // 預設隱藏 PDF
  const [optimisticAnswer2, setOptimisticAnswer2] = useState<string | null>(null); // 樂觀更新
  const [pdfPageForce, setPdfPageForce] = useState<{ page: number; ts: number }>({ page: 1, ts: 0 });

  const submitAnswer = trpc.smartSolveStudent.submitAnswer.useMutation({
    onSuccess: (data) => {
      setLastResult(data);
      setShowAnswer(true);
      setSubmitting(false);
    },
    onError: (e) => { toast.error(e.message); setSubmitting(false); },
  });

  const saveTimedRecord = trpc.smartSolveStudent.saveTimedRecord.useMutation();
  const [recordSaved, setRecordSaved] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const resetTimedAnswers = trpc.smartSolveStudent.resetTimedAnswers.useMutation();

  const handleRetake = async () => {
    setIsResetting(true);
    try {
      await resetTimedAnswers.mutateAsync({ sessionIds });
    } catch (e) {
      // 即使清除失敗也繼續重考
    }
    setIsResetting(false);
    onRetake?.();
  };

  // 倒數計時
  useEffect(() => {
    if (isFinished) return;
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsFinished(true);
          toast.warning("時間到！計時練習結束");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isFinished]);

  // 切換題目時重置狀態
  useEffect(() => {
    const q = allQuestions[currentIdx];
    setShowAnswer(!!q?.myRecord);
    setEssayAnswer("");
    setLastResult(null);
    setOptimisticAnswer2(null); // 切換題目時清除樂觀更新
    if (q?.pdfPage) setPdfPageForce({ page: q.pdfPage, ts: Date.now() });
  }, [currentIdx]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const answeredCount = allQuestions.filter(q => q.myRecord).length;
  const correctCount = allQuestions.filter(q => q.myRecord?.isCorrect === 1).length;
  const pdfUrl = bookDetail?.book?.pdfUrl;
  const currentQuestion = allQuestions[currentIdx];
  const totalQuestions = allQuestions.length;
  const timePercent = (timeLeft / (totalMinutes * 60)) * 100;
  const isUrgent = timeLeft < 300; // 5 分鐘以下顯示紅色

  // 自動儲存計時練習記錄（只儲存一次）— 必須在所有 return 之前呼叫
  const isCompleted = isFinished || (totalQuestions > 0 && answeredCount === totalQuestions);
  useEffect(() => {
    if (isCompleted && !recordSaved && allQuestions.length > 0) {
      setRecordSaved(true);
      saveTimedRecord.mutate({
        solveBookId,
        sessionIds,
        totalMinutes,
        limitCount: limitCount ?? null,
        totalQuestions: allQuestions.length,
        answeredCount,
        correctCount,
        usedSeconds: totalMinutes * 60 - timeLeft,
        isTimeout: isFinished,
      });
    }
  }, [isCompleted]);

  if (isLoading) {
    return <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  if (isCompleted) {
    const accuracy = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    const usedSeconds = totalMinutes * 60 - timeLeft;

    // 各場次分項成績
    const sessionBreakdown = bookDetail?.sessions
      .filter(s => sessionIds.includes(s.id))
      .map(s => {
        const qs = allQuestions.filter(q => q.sessionId === s.id);
        const answered = qs.filter(q => q.myRecord).length;
        const correct = qs.filter(q => q.myRecord?.isCorrect === 1).length;
        return { title: s.title, total: qs.length, answered, correct };
      })
      .filter(s => s.total > 0) ?? [];

    return (
      <div className="max-w-lg mx-auto px-4 py-10 overflow-y-auto">
        <div className="text-center mb-6">
          <Trophy className="w-14 h-14 mx-auto mb-3 text-yellow-500" />
          <h3 className="text-2xl font-bold mb-1">{isFinished ? "時間到！" : "完成！"}</h3>
          <p className="text-muted-foreground text-sm">計時練習結束</p>
        </div>

        {/* 總成績 */}
        <div className="grid grid-cols-3 gap-3 mb-6 bg-muted/30 rounded-xl p-4">
          <div className="text-center">
            <p className="text-2xl font-bold text-primary">{answeredCount}</p>
            <p className="text-xs text-muted-foreground">作答題數</p>
          </div>
          <div className="text-center">
            <p className={`text-2xl font-bold ${accuracy >= 70 ? "text-green-600" : accuracy >= 50 ? "text-yellow-600" : "text-red-600"}`}>{accuracy}%</p>
            <p className="text-xs text-muted-foreground">正確率</p>
          </div>
          <div className="text-center">
            <p className="text-2xl font-bold text-orange-500">{formatTime(usedSeconds)}</p>
            <p className="text-xs text-muted-foreground">使用時間</p>
          </div>
        </div>

        {/* 各場次分項成績 */}
        {sessionBreakdown.length > 1 && (
          <div className="mb-6">
            <p className="text-sm font-medium mb-3">各場次分項成績</p>
            <div className="grid gap-2">
              {sessionBreakdown.map((s, i) => {
                const acc = s.answered > 0 ? Math.round((s.correct / s.answered) * 100) : 0;
                const barColor = acc >= 70 ? "bg-green-500" : acc >= 50 ? "bg-yellow-500" : "bg-red-500";
                return (
                  <div key={i} className="border rounded-xl p-3">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-sm font-medium truncate flex-1 mr-2">{s.title}</span>
                      <span className={`text-sm font-bold ${
                        acc >= 70 ? "text-green-600" : acc >= 50 ? "text-yellow-600" : "text-red-600"
                      }`}>{acc}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                        <div className={`h-full ${barColor} rounded-full`} style={{ width: `${acc}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">{s.correct}/{s.answered} 題</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" onClick={onBack} className="w-full">
            <ChevronLeft className="w-4 h-4 mr-2" />返回場次
          </Button>
          <Button onClick={handleRetake} disabled={isResetting} className="w-full bg-orange-500 hover:bg-orange-600 text-white">
            {isResetting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />重設中...</> : <><RotateCcw className="w-4 h-4 mr-2" />重考</>}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ height: "100%", minHeight: 0 }}>
      {/* 頂部工具列（含計時器） */}
      <div className="border-b px-4 py-2 flex items-center gap-3 bg-background shrink-0">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />結束
        </button>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium">計時練習</span>
          <span className="text-xs text-muted-foreground ml-2">{answeredCount}/{totalQuestions} 題</span>
        </div>
        {/* 倒數計時器 */}
        <div className={`flex items-center gap-2 px-3 py-1 rounded-lg font-mono text-sm font-bold ${
          isUrgent ? "bg-red-100 text-red-600 dark:bg-red-950/30" : "bg-orange-100 text-orange-600 dark:bg-orange-950/30"
        }`}>
          <Timer className="w-4 h-4" />
          {formatTime(timeLeft)}
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowPdf(v => !v)}>
          <FileText className="w-4 h-4 mr-1" />
          {showPdf ? "隱藏 PDF" : "顯示 PDF"}
        </Button>
      </div>

      {/* 進度條（時間） */}
      <div className="h-1 bg-muted shrink-0">
        <div
          className={`h-full transition-all duration-1000 ${
            isUrgent ? "bg-red-500" : "bg-orange-500"
          }`}
          style={{ width: `${timePercent}%` }}
        />
      </div>

      {/* 主內容（左右分割） */}
      <div className={`flex-1 flex overflow-hidden ${showPdf ? "flex-row" : "flex-col"}`}>
        {/* 左側 PDF */}
        {showPdf && pdfUrl && (
          <div className="w-1/2 border-r flex flex-col overflow-hidden">
            <div className="flex-1 overflow-hidden">
              <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>}>
                <PdfViewer
                  url={pdfUrl}
                  externalPage={pdfPageForce.page}
                  externalPageTs={pdfPageForce.ts}
                  onPageChange={() => {}}
                  className="h-full"
                />
              </Suspense>
            </div>
          </div>
        )}

        {/* 右側題目 */}
        <div className={`${showPdf ? "w-1/2" : "w-full"} flex flex-col overflow-hidden`}>
          {/* 題目導覽 */}
          <div className="border-b px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {allQuestions.map((q, idx) => {
              const record = q.myRecord;
              const isCorrect = record?.isCorrect === 1;
              const isWrong = record?.isCorrect === 0;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIdx(idx)}
                  className={`w-7 h-7 rounded-full text-xs font-medium shrink-0 transition-all border
                    ${isCurrent ? "border-orange-500 bg-orange-500 text-white" :
                      isCorrect ? "border-green-500 bg-green-50 text-green-700 dark:bg-green-950/30" :
                      isWrong ? "border-red-400 bg-red-50 text-red-700 dark:bg-red-950/30" :
                      "border-border bg-background text-muted-foreground hover:border-orange-400"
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
                onSelectAnswer={(opt) => {
                  if (showAnswer || submitting) return;
                  setSubmitting(true);
                  setOptimisticAnswer2(opt); // 樂觀更新
                  submitAnswer.mutate({ questionId: currentQuestion.id, userAnswer: opt });
                }}
                onSubmitEssay={() => {
                  if (!essayAnswer.trim()) return toast.error("請輸入答案");
                  if (showAnswer || submitting) return;
                  setSubmitting(true);
                  submitAnswer.mutate({ questionId: currentQuestion.id, userAnswer: essayAnswer });
                }}
                submitting={submitting}
                onNext={() => { if (currentIdx < totalQuestions - 1) setCurrentIdx(currentIdx + 1); }}
                onPrev={() => { if (currentIdx > 0) setCurrentIdx(currentIdx - 1); }}
                isFirst={currentIdx === 0}
                isLast={currentIdx === totalQuestions - 1}
                onJumpToPdfPage={(page) => setPdfPageForce({ page, ts: Date.now() })}
                onSaveNote={() => toast.info("計時模式下請完成後再收藏")}
                onAskAI={undefined}
                aiExplanation={null}
                aiExplaining={false}
                isSavingNote={false}
                optimisticAnswer={optimisticAnswer2}
              />
            )}
          </div>
        </div>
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
  // 輔助圖燈筱狀態
  const [helperImageDialogUrl, setHelperImageDialogUrl] = useState<string | null>(null);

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
                    <span>我的答案：{record.userAnswer?.startsWith('data:image/') ? '［手寫圖片］' : record.userAnswer?.replace(/\[IMAGE:data:image\/[^\]]+\]/g, '［輔助圖］').trim()}</span>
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
                <div className="flex flex-col gap-1.5 shrink-0">
                  {record.helperImageUrl && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setHelperImageDialogUrl(record.helperImageUrl!)}
                      className="text-xs text-orange-600 border-orange-300 hover:bg-orange-50 dark:hover:bg-orange-950/30"
                    >
                      🖼️ 查看輔助圖
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => markLearned.mutate({ recordId: record.id, isLearned: !record.isLearned })}
                    disabled={markLearned.isPending}
                    className="text-xs"
                  >
                    {record.isLearned ? <><StarOff className="w-3.5 h-3.5 mr-1" />取消</> : <><Star className="w-3.5 h-3.5 mr-1" />已學會</>}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 輔助圖燈筱 Dialog */}
      {helperImageDialogUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70"
          onClick={() => setHelperImageDialogUrl(null)}
        >
          <div className="relative max-w-[90vw] max-h-[90vh]" onClick={e => e.stopPropagation()}>
            <button
              onClick={() => setHelperImageDialogUrl(null)}
              className="absolute -top-3 -right-3 z-10 w-8 h-8 rounded-full bg-white dark:bg-gray-800 border shadow flex items-center justify-center text-gray-600 hover:text-gray-900"
            >×</button>
            <p className="text-center text-white text-xs mb-2">輔助手寫圖（點擊外部關閉）</p>
            <img
              src={helperImageDialogUrl}
              alt="輔助圖"
              className="max-w-full max-h-[80vh] rounded-lg shadow-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
